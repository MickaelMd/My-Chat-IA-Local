import { pathToRoot, type MessageDTO, type SseEvent } from "@chat-local/shared";
import { RequestError } from "../api";

/** Vrai si l'erreur vient d'un fetch annulé volontairement (stop). */
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** Message français d'une erreur API, sinon message générique. */
export function errorMessage(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Connexion au serveur impossible. Réessayez.";
}

/** Remplace partiellement le message `id` dans la liste plate. */
function patchMessage(
  list: MessageDTO[],
  id: string,
  patch: Partial<MessageDTO>,
): MessageDTO[] {
  return list.map((message) => (message.id === id ? { ...message, ...patch } : message));
}

/**
 * Applique un événement SSE au fil optimiste du tour en cours (envoi ou
 * régénération) : ajout (`user_message`, `assistant_start`), accumulation
 * (`delta`, `reasoning`), remplacement (`done`), marquage en échec (`error`).
 * `assistantId` = identifiant du message assistant créé par `assistant_start`
 * (`null` avant). Les effets de bord (feuille, message d'erreur) restent à la
 * charge de l'appelant.
 */
export function applySseEvent(
  flat: MessageDTO[],
  event: SseEvent,
  assistantId: string | null,
): MessageDTO[] {
  switch (event.type) {
    case "user_message":
    case "assistant_start":
      return [...flat, event.message];
    case "delta": {
      if (assistantId === null) return flat;
      const message = flat.find((item) => item.id === assistantId);
      return patchMessage(flat, assistantId, {
        content: (message?.content ?? "") + event.content,
      });
    }
    case "reasoning": {
      if (assistantId === null) return flat;
      const message = flat.find((item) => item.id === assistantId);
      return patchMessage(flat, assistantId, {
        reasoning: (message?.reasoning ?? "") + event.content,
      });
    }
    case "done":
      return patchMessage(flat, event.message.id, event.message);
    case "error": {
      if (assistantId === null) return flat;
      return patchMessage(flat, assistantId, { status: "error" });
    }
  }
}

/** Fil affiché : chemin de la feuille courante jusqu'à la racine, en ordre chronologique. */
export function threadOf(flat: MessageDTO[], leafId: string | null): MessageDTO[] {
  if (leafId === null) return [];
  try {
    const byId = new Map(flat.map((message) => [message.id, message]));
    return pathToRoot(flat, leafId)
      .map((node) => byId.get(node.id))
      .filter((message): message is MessageDTO => message !== undefined);
  } catch {
    return [];
  }
}

/**
 * Message utilisateur resté **sans réponse** (feuille du fil affiché) : le
 * renvoie, sinon `null`. Cas typique après suppression d'une réponse assistant
 * sans frère — la feuille remonte au message utilisateur parent.
 */
export function orphanUserMessage(
  messages: MessageDTO[],
  leafId: string | null,
): MessageDTO | null {
  const leaf = messages.find((message) => message.id === leafId);
  if (leaf === undefined || leaf.role !== "user") return null;
  const hasReply = messages.some((message) => message.parent_id === leaf.id);
  return hasReply ? null : leaf;
}