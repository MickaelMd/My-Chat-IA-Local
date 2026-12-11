import fs from "node:fs";
import type { FastifyBaseLogger, FastifyReply } from "fastify";
import type { Database } from "better-sqlite3";
import type { MessageDTO, SseEvent } from "@chat-local/shared";
import type { MessageRow } from "../db/conversations.js";
import { listMessages } from "../db/conversations.js";
import { listAttachmentsForMessages } from "../db/attachments.js";
import {
  conversationIdOfMessage,
  finishMessage,
  touchConversation,
} from "../db/messages.js";
import { pathToRoot } from "../tree.js";
import { systemPromptForConversation } from "../rp/context.js";
import {
  estimateTokens,
  LlmError,
  resolveLlmTarget,
  streamChatCompletion,
  TOKEN_BUDGET,
  trimToTokenBudget,
  type LlmConfig,
  type LlmContent,
  type LlmMessage,
} from "../llm.js";
import type { ContextUsage } from "@chat-local/shared";
import type { MessageRoutesConfig } from "./messages.js";

/** Écrit un événement SSE ; aucune écriture si le client a déjà fermé le flux. */
function sendEvent(reply: FastifyReply, event: SseEvent): void {
  if (reply.raw.writableEnded || reply.raw.destroyed) return;
  reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
}

/** Ferme le flux sans planter si le client est déjà parti. */
function endStream(reply: FastifyReply): void {
  if (reply.raw.writableEnded || reply.raw.destroyed) return;
  reply.raw.end();
}

/**
 * Contenu d'un message pour le modèle : texte brut, complété des images
 * jointes relues sur disque et encodées en data URL
 * (`{type:"image_url", image_url:{url:"data:<mime>;base64,..."}}`). Une image
 * illisible sur disque est ignorée (jamais bloquant).
 */
function messageContent(db: Database, messageId: string, content: string): LlmContent {
  const attachments = listAttachmentsForMessages(db, [messageId]);
  if (attachments.length === 0) return content;

  const parts: Array<
    { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
  > = [{ type: "text", text: content }];
  for (const attachment of attachments) {
    try {
      const bytes = fs.readFileSync(attachment.path);
      parts.push({
        type: "image_url",
        image_url: { url: `data:${attachment.mime};base64,${bytes.toString("base64")}` },
      });
    } catch {
      // Fichier absent : on envoie le texte sans cette image.
    }
  }
  return parts;
}

/**
 * Construit le contexte envoyé au modèle : chemin de `contextRootId` jusqu'à
 * la racine (remis en ordre chronologique), prompt système inclus. Les images
 * des messages du chemin voyagent en data URL (voir AGENTS.md).
 */
function buildContext(
  db: Database,
  contextRootId: string | null,
  systemPrompt: string,
): LlmMessage[] {
  const messages: LlmMessage[] = [];
  if (systemPrompt !== "") messages.push({ role: "system", content: systemPrompt });
  if (contextRootId === null) return trimToTokenBudget(messages);

  const rows = listMessages(db, conversationIdOfMessage(db, contextRootId));
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const node of pathToRoot(rows, contextRootId)) {
    const row = byId.get(node.id);
    if (row) {
      messages.push({
        role: row.role as "user" | "assistant",
        content: messageContent(db, row.id, row.content),
      });
    }
  }
  return trimToTokenBudget(messages);
}

/**
 * Occupation estimée du contexte envoyé au modèle pour la feuille donnée
 * (même calcul que l'appel réel : prompt système + chemin jusqu'à la racine,
 * images comprises, après troncature). Sert à la jauge de contexte.
 */
export function contextUsage(
  db: Database,
  contextRootId: string | null,
  systemPrompt: string,
): ContextUsage {
  const messages = buildContext(db, contextRootId, systemPrompt);
  return { tokens: Math.round(estimateTokens(messages)), limit: TOKEN_BUDGET };
}

export interface StreamTurnInput {
  db: Database;
  config: MessageRoutesConfig;
  conversationId: string;
  /** Message assistant déjà inséré (`status: "streaming"`), frère de la réponse régénérée le cas échéant. */
  assistant: MessageRow;
  /** Événement `user_message` émis avant `assistant_start` (route d'envoi uniquement). */
  userMessage?: MessageDTO;
  reply: FastifyReply;
  log: FastifyBaseLogger;
  /** Awaité avant la fermeture du flux, après une réponse complète (titre automatique). */
  onComplete?: () => Promise<void>;
}

/**
 * Pilote une réponse assistant en streaming : en-têtes SSE, relais des deltas
 * (`content` et `reasoning_content`), enregistrement final. Détecte la
 * fermeture du flux côté client (`reply.raw` émet « close » tant que
 * `writableEnded` est faux) et annule alors l'appel au modèle — la réponse
 * partielle est conservée `stopped`. Renvoie le statut final.
 */
export async function streamAssistantReply(input: StreamTurnInput): Promise<MessageDTO["status"]> {
  const { db, config, conversationId, assistant, userMessage, reply, log } = input;

  reply.hijack();
  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const abort = new AbortController();
  let clientGone = false;
  reply.raw.on("close", () => {
    if (!reply.raw.writableEnded) {
      clientGone = true;
      abort.abort();
    }
  });

  const start: MessageDTO = {
    id: assistant.id,
    conversation_id: assistant.conversation_id,
    parent_id: assistant.parent_id,
    role: "assistant",
    content: "",
    reasoning: null,
    status: "streaming",
    created_at: assistant.created_at,
    attachments: [],
  };
  if (userMessage !== undefined) {
    sendEvent(reply, { type: "user_message", message: userMessage });
  }
  sendEvent(reply, { type: "assistant_start", message: start });

  let content = "";
  let reasoning = "";
  try {
    // Prompt système effectif : prompt global en mode chat, contexte RP
    // assemblé (instructions + personnage + exemples + persona) sur une
    // discussion de role play.
    const systemPrompt = systemPromptForConversation(db, conversationId, config.SYSTEM_PROMPT);
    // Cible résolue à CHAQUE requête (phase 12) : profil actif de l'admin sinon
    // les valeurs du .env — changement immédiat, y compris conversations anciennes.
    const target: LlmConfig = resolveLlmTarget(db, {
      baseUrl: config.LLM_BASE_URL,
      model: config.LLM_MODEL,
    });
    await streamChatCompletion(
      target,
      buildContext(db, assistant.parent_id, systemPrompt),
      abort.signal,
      {
        onDelta: (chunk) => {
          content += chunk;
          sendEvent(reply, { type: "delta", content: chunk });
        },
        onReasoning: (chunk) => {
          reasoning += chunk;
          sendEvent(reply, { type: "reasoning", content: chunk });
        },
      },
    );
  } catch (error) {
    if (clientGone || abort.signal.aborted) {
      // Stop : la réponse partielle est conservée telle quelle.
      finishMessage(db, assistant.id, {
        content,
        reasoning: reasoning === "" ? null : reasoning,
        status: "stopped",
      });
      touchConversation(db, conversationId);
      endStream(reply);
      return "stopped";
    }
    const problem =
      error instanceof LlmError
        ? error.message
        : "Une erreur inattendue est survenue. Réessayez.";
    finishMessage(db, assistant.id, {
      content,
      reasoning: reasoning === "" ? null : reasoning,
      status: "error",
    });
    touchConversation(db, conversationId);
    log.error({ error }, "Échec de l'appel au modèle");
    sendEvent(reply, { type: "error", error: problem });
    endStream(reply);
    return "error";
  }

  finishMessage(db, assistant.id, {
    content,
    reasoning: reasoning === "" ? null : reasoning,
    status: "complete",
  });
  touchConversation(db, conversationId);
  sendEvent(reply, {
    type: "done",
    message: {
      ...start,
      content,
      reasoning: reasoning === "" ? null : reasoning,
      status: "complete",
    },
  });

  if (input.onComplete !== undefined) await input.onComplete();
  endStream(reply);
  return "complete";
}