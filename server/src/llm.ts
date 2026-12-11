import type { Database } from "better-sqlite3";
import { findProfileById } from "./db/connection-profiles.js";
import { getSelection } from "./db/llm-selection.js";

/**
 * Paramètres du modèle utilisés par l'appel : URL de base compatible OpenAI,
 * nom du modèle (toujours envoyé dans le corps de la requête — avec llama.cpp
 * lancé en mode routeur `--models-dir`, ce champ choisit le GGUF à la volée,
 * comme Ollama) et clé API facultative (profils admin, phase 12).
 */
export interface LlmConfig {
  baseUrl: string;
  model: string;
  apiKey?: string | undefined;
}

/** Une part de contenu : texte brut ou tableau de parties (texte / image). */
export type LlmContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: LlmContent;
}

/** Événements reçus pendant le streaming d'une réponse. */
export interface StreamEvents {
  onDelta(content: string): void;
  onReasoning(content: string): void;
}

/** Erreur portant un message français destiné à être affiché tel quel. */
export class LlmError extends Error {}

/**
 * Longueur texte d'un contenu (pour l'estimation du contexte). Les images
 * comptent pour la longueur de leur data URL : c'est ce qui est réellement
 * sérialisé et envoyé au modèle.
 */
function contentLength(content: LlmContent): number {
  if (typeof content === "string") return content.length;
  let total = 0;
  for (const part of content) {
    if (part.type === "text") total += part.text.length;
    else total += part.image_url.url.length;
  }
  return total;
}

/**
 * Budget de tokens au-delà duquel les plus anciens messages sont retirés du
 * contexte (estimation grossière : caractères / 4). Partagé entre la
 * troncature et la jauge de contexte.
 */
export const TOKEN_BUDGET = 100_000;

/**
 * Estimation grossière du nombre de tokens : longueur en caractères / 4.
 * C'est la même base que la troncature (`trimToTokenBudget`) et que la jauge
 * de contexte affichée dans l'interface.
 */
export function estimateTokens(messages: LlmMessage[]): number {
  return messages.reduce((total, message) => total + contentLength(message.content), 0) / 4;
}

/**
 * Retire les plus anciens messages du contexte tant que l'estimation
 * (caractères / 4) dépasse le budget — en conservant un prompt système en tête
 * et au moins un message.
 */
export function trimToTokenBudget(
  messages: LlmMessage[],
  maxTokens: number = TOKEN_BUDGET,
): LlmMessage[] {
  let current = messages;
  while (estimateTokens(current) > maxTokens && current.length > 1) {
    const keepSystem = current[0]?.role === "system" ? 1 : 0;
    current = current.slice(keepSystem + 1);
  }
  return current;
}

async function readError(reply: Response): Promise<LlmError> {
  let detail = "";
  try {
    const body = (await reply.json()) as { error?: { message?: unknown } };
    if (typeof body?.error?.message === "string") detail = body.error.message;
  } catch {
    // Corps illisible : on se contente du statut.
  }
  return new LlmError(
    detail === ""
      ? `Le modèle a répondu « ${reply.status} ». Réessayez.`
      : `Le modèle a répondu « ${reply.status} » : ${detail}`,
  );
}

function postChat(
  config: LlmConfig,
  body: Record<string, unknown>,
  signal: AbortSignal,
): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  // Clé API (profils admin) : en-tête uniquement si une clé est renseignée.
  // Elle n'est jamais loguée ni renvoyée au client.
  if (config.apiKey !== undefined && config.apiKey !== "") {
    headers["Authorization"] = `Bearer ${config.apiKey}`;
  }
  return fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    // Le nom du modèle est TOUJOURS envoyé : c'est lui qui choisit le GGUF en
    // mode routeur llama.cpp (`--models-dir`) ou le modèle Ollama.
    body: JSON.stringify({ model: config.model, ...body }),
    signal,
  }).catch((error: unknown) => {
    // Annulation volontaire : laisser remonter l'AbortError, c'est le client
    // qui a coupé le flux (bouton stop ou fermeture de la page).
    if (signal.aborted) throw error;
    throw new LlmError("Le modèle est injoignable. Vérifiez que le serveur est démarré.");
  });
}

/**
 * Cible d'appel au modèle effective, résolue à **chaque requête** (envoi,
 * régénération, réponse auto, titre automatique, statut du modèle) : profil
 * actif choisi par l'admin (phase 12) sinon repli sur les valeurs du `.env`.
 * Aucun cache — le changement de l'admin s'applique immédiatement, partout,
 * y compris aux conversations existantes.
 */
export function resolveLlmTarget(db: Database, fallback: LlmConfig): LlmConfig {
  const selection = getSelection(db);
  if (selection === undefined || selection.profile_id === null) return fallback;
  const profile = findProfileById(db, selection.profile_id);
  if (profile === undefined) return fallback;

  const target: LlmConfig = {
    baseUrl: profile.base_url,
    model: selection.model ?? fallback.model,
  };
  if (profile.api_key !== null && profile.api_key !== "") {
    target.apiKey = profile.api_key;
  }
  return target;
}

/**
 * Appel streaming : relaie `content` et `reasoning_content` au fil de l'eau.
 * Se termine quand le flux amont se ferme ou renvoie `[DONE]`. Une annulation
 * (`signal`) provoque une erreur `AbortError`, laissée remonter.
 */
export async function streamChatCompletion(
  config: LlmConfig,
  messages: LlmMessage[],
  signal: AbortSignal,
  events: StreamEvents,
): Promise<void> {
  const reply = await postChat(config, { messages, stream: true }, signal);
  if (!reply.ok) throw await readError(reply);
  if (reply.body === null) throw new LlmError("Le modèle n'a renvoyé aucun flux.");

  const reader = reply.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");

      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") return;
      if (payload === "") continue;

      let parsed: unknown;
      try {
        parsed = JSON.parse(payload);
      } catch {
        continue; // ligne partielle ou parasite : on ignore.
      }
      const delta = (parsed as { choices?: Array<{ delta?: Record<string, unknown> }> })
        .choices?.[0]?.delta;
      if (typeof delta?.content === "string" && delta.content !== "") {
        events.onDelta(delta.content);
      }
      if (typeof delta?.reasoning_content === "string" && delta.reasoning_content !== "") {
        events.onReasoning(delta.reasoning_content);
      }
    }
  }
}

/**
 * Appel non streamé (titre automatique…) : renvoie le texte de la réponse.
 * `maxTokens` borne la génération ; `signal` permet l'annulation.
 */
export async function completeOnce(
  config: LlmConfig,
  messages: LlmMessage[],
  maxTokens: number,
  signal: AbortSignal,
): Promise<string> {
  const reply = await postChat(config, { messages, stream: false, max_tokens: maxTokens }, signal);
  if (!reply.ok) throw await readError(reply);

  const body = (await reply.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = body.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}