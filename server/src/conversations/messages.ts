import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError, MessageDTO } from "@chat-local/shared";
import type { Config } from "../config.js";
import { findConversation, toMessageDTO } from "../db/conversations.js";
import {
  attachAttachmentsToMessage,
  findAvailableAttachments,
  toAttachmentDTO,
} from "../db/attachments.js";
import {
  findOwnedMessage,
  insertMessage,
  setConversationLeaf,
  updateMessageContent,
} from "../db/messages.js";
import { CONVERSATION_NOT_FOUND, MESSAGE_NOT_FOUND, currentUser } from "./routes.js";
import { streamAssistantReply } from "./stream.js";
import { generateTitle } from "./title.js";

export type MessageRoutesConfig = Pick<
  Config,
  "LLM_BASE_URL" | "LLM_MODEL" | "SYSTEM_PROMPT"
>;

export interface MessageRoutesDeps {
  db: Database;
  config: MessageRoutesConfig;
}

const bodySchema = z.object({
  parentId: z.string().nullish(),
  content: z
    .string()
    .trim()
    .max(100_000, "Le message est trop long (100 000 caractères maximum)."),
  attachmentIds: z
    .array(z.string().min(1))
    .max(8, "Au plus 8 images par message.")
    .optional(),
});

const editBodySchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Le message ne peut pas être vide.")
    .max(100_000, "Le message est trop long (100 000 caractères maximum)."),
});

/**
 * Envoi d'un message : nouveau message user (enfant de `parentId`, défaut la
 * feuille courante), puis réponse assistant en streaming SSE. L'édition passe
 * par ici avec `parentId` = parent du message édité (nouveau frère).
 *
 * En **mode role play**, un contenu vide (sans image) déclenche une réponse
 * « continue » : la continuation part de la feuille courante, sans message
 * utilisateur inséré — l'histoire continue là où elle s'est arrêtée.
 *
 * Les **messages de l'assistant** des discussions RP s'éditent en place via
 * `PATCH /api/messages/:id` : la modification ne concerne que cette
 * discussion et ne déclenche aucune réponse.
 */
export async function registerMessageRoutes(
  app: FastifyInstance,
  deps: MessageRoutesDeps,
): Promise<void> {
  const { db, config } = deps;

  app.post<{ Params: { id: string } }>("/api/conversations/:id/messages", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const conversation = findConversation(db, userId, request.params.id);
    if (!conversation) {
      return reply.code(404).send(CONVERSATION_NOT_FOUND);
    }

    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) {
      const error: ApiError = { error: parsed.error.issues[0].message };
      return reply.code(400).send(error);
    }

    // Contenu vide sans image : refusé en mode chat ; en mode role play, c'est
    // un « continue » — la réponse part de la feuille courante, sans message
    // utilisateur inséré (l'histoire continue là où elle s'est arrêtée).
    if (parsed.data.content === "" && (parsed.data.attachmentIds?.length ?? 0) === 0) {
      if (conversation.character_id === null) {
        const error: ApiError = { error: "Le message ne peut pas être vide." };
        return reply.code(400).send(error);
      }
      const leaf = conversation.current_leaf_id;
      if (leaf === null) {
        const error: ApiError = { error: "Aucun message à continuer dans cette discussion." };
        return reply.code(400).send(error);
      }
      const assistantRow = insertMessage(db, {
        conversationId: conversation.id,
        parentId: leaf,
        role: "assistant",
        content: "",
        status: "streaming",
      });
      setConversationLeaf(db, conversation.id, assistantRow.id);
      await streamAssistantReply({
        db,
        config,
        conversationId: conversation.id,
        assistant: assistantRow,
        reply,
        log: request.log,
      });
      return;
    }

    // `parentId` absent = enfant de la feuille courante ; `null` = édition du
    // message racine (nouveau frère de niveau racine) ; sinon il doit appartenir
    // à la conversation.
    const parentId =
      parsed.data.parentId === undefined ? conversation.current_leaf_id : parsed.data.parentId;
    const parent =
      parentId === null
        ? null
        : db
            .prepare("SELECT id FROM messages WHERE id = ? AND conversation_id = ?")
            .get(parentId, conversation.id);
    if (parentId !== null && !parent) {
      const error: ApiError = { error: "Message parent introuvable." };
      return reply.code(400).send(error);
    }

    // Images demandées : elles doivent exister, appartenir à l'utilisateur et
    // ne être rattachées à aucun message (envoyées puis non utilisées).
    const attachmentIds = parsed.data.attachmentIds ?? [];
    if (attachmentIds.length > 0) {
      const available = findAvailableAttachments(db, userId, attachmentIds);
      if (available.length !== attachmentIds.length) {
        const error: ApiError = { error: "Image introuvable ou déjà utilisée." };
        return reply.code(400).send(error);
      }
    }

    // Message user (enfant de la feuille courante), puis assistant « streaming ».
    const userRow = insertMessage(db, {
      conversationId: conversation.id,
      parentId,
      role: "user",
      content: parsed.data.content,
      status: "complete",
    });
    const attached = attachAttachmentsToMessage(db, userId, attachmentIds, userRow.id);
    const assistantRow = insertMessage(db, {
      conversationId: conversation.id,
      parentId: userRow.id,
      role: "assistant",
      content: "",
      status: "streaming",
    });
    setConversationLeaf(db, conversation.id, assistantRow.id);

    const userMessage: MessageDTO = {
      id: userRow.id,
      conversation_id: conversation.id,
      parent_id: userRow.parent_id,
      role: "user",
      content: userRow.content,
      reasoning: null,
      status: "complete",
      created_at: userRow.created_at,
      attachments: attached.map(toAttachmentDTO),
    };

    await streamAssistantReply({
      db,
      config,
      conversationId: conversation.id,
      assistant: assistantRow,
      userMessage,
      reply,
      log: request.log,
      // Titre automatique : seulement si la conversation n'en a pas encore et
      // que le message aporta du texte (un envoi uniquement images n'en a pas).
      onComplete: async () => {
        if (conversation.title === null && userRow.content !== "") {
          await generateTitle(db, config, conversation.id, userRow.content);
        }
      },
    });
  });

  // Messages de l'assistant d'une **discussion RP** (y compris son premier
  // message, assistant racine) : édition **en place** — la modification ne
  // concerne que cette discussion (le premier message global du personnage,
  // `characters.first_message`, n'est pas touché) et ne déclenche aucune
  // réponse ; les messages suivants restent en place. En mode chat, une
  // réponse se corrige par la régénération ; les messages utilisateur gardent
  // leur édition existante (nouveau frère via `POST /messages`).
  app.patch<{ Params: { id: string } }>("/api/messages/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const message = findOwnedMessage(db, userId, request.params.id);
    if (!message) {
      return reply.code(404).send(MESSAGE_NOT_FOUND);
    }
    if (message.role !== "assistant") {
      const error: ApiError = {
        error: "Seuls les messages de l'assistant peuvent être modifiés ici.",
      };
      return reply.code(400).send(error);
    }
    const conversation = findConversation(db, userId, message.conversation_id);
    if (conversation === undefined || conversation.character_id === null) {
      const error: ApiError = {
        error: "L'édition en place est réservée aux discussions de role play.",
      };
      return reply.code(400).send(error);
    }

    const parsed = editBodySchema.safeParse(request.body);
    if (!parsed.success) {
      const error: ApiError = { error: parsed.error.issues[0].message };
      return reply.code(400).send(error);
    }

    const row = updateMessageContent(db, message.id, parsed.data.content);
    if (row === undefined) {
      return reply.code(404).send(MESSAGE_NOT_FOUND);
    }
    return reply.send(toMessageDTO(row));
  });
}