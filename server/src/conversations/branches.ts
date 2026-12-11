import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError, SetLeafResponse } from "@chat-local/shared";
import { deepestLatestLeaf, leafAfterDeletion, subtreeIds } from "../tree.js";
import { findConversation, listMessages } from "../db/conversations.js";
import { attachmentPathsForMessages } from "../db/attachments.js";
import { deleteUploadFiles } from "../uploads/files.js";
import {
  deleteMessagesByIds,
  findOwnedMessage,
  insertMessage,
  setConversationLeaf,
} from "../db/messages.js";
import { CONVERSATION_NOT_FOUND, MESSAGE_NOT_FOUND, currentUser } from "./routes.js";
import { streamAssistantReply } from "./stream.js";
import type { MessageRoutesConfig } from "./messages.js";

const leafSchema = z.object({
  messageId: z.string().min(1, "Identifiant de message requis."),
});

export interface BranchRoutesDeps {
  db: Database;
  config: MessageRoutesConfig;
}

/**
 * Opinions de branche (phase 05) : changer de feuille, régénérer une réponse
 * (nouveau frère), répondre à un message utilisateur (nouvel enfant assistant,
 * pour ne pas laisser de message sans réponse), supprimer un sous-arbre. La
 * propriété est appliquée en SQL (`findOwnedMessage` joint la conversation et
 * filtre par `user_id`) : 404 uniforme, jamais 403.
 */
export async function registerBranchRoutes(
  app: FastifyInstance,
  deps: BranchRoutesDeps,
): Promise<void> {
  const { db, config } = deps;

  // Changement de branche : la feuille devient `messageId`, puis descente vers
  // l'enfant le plus récent jusqu'à une feuille.
  app.put<{ Params: { id: string } }>("/api/conversations/:id/leaf", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const conversation = findConversation(db, userId, request.params.id);
    if (!conversation) {
      return reply.code(404).send(CONVERSATION_NOT_FOUND);
    }

    const parsed = leafSchema.safeParse(request.body);
    if (!parsed.success) {
      const error: ApiError = { error: parsed.error.issues[0].message };
      return reply.code(400).send(error);
    }

    const messages = listMessages(db, conversation.id);
    const target = messages.find((message) => message.id === parsed.data.messageId);
    if (!target) {
      return reply.code(404).send(MESSAGE_NOT_FOUND);
    }

    const leaf = deepestLatestLeaf(messages, target.id);
    setConversationLeaf(db, conversation.id, leaf.id);
    const response: SetLeafResponse = { current_leaf_id: leaf.id };
    return reply.send(response);
  });

  // Régénération : nouveau message assistant **frère** de la réponse visée
  // (même `parent_id`), puis flux SSE identique à l'envoi.
  app.post<{ Params: { id: string } }>("/api/messages/:id/regenerate", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const message = findOwnedMessage(db, userId, request.params.id);
    if (!message) {
      return reply.code(404).send(MESSAGE_NOT_FOUND);
    }
    if (message.role !== "assistant") {
      const error: ApiError = { error: "Seule une réponse du modèle peut être régénérée." };
      return reply.code(400).send(error);
    }

    const assistantRow = insertMessage(db, {
      conversationId: message.conversation_id,
      parentId: message.parent_id,
      role: "assistant",
      content: "",
      status: "streaming",
    });
    setConversationLeaf(db, message.conversation_id, assistantRow.id);

    await streamAssistantReply({
      db,
      config,
      conversationId: message.conversation_id,
      assistant: assistantRow,
      reply,
      log: request.log,
    });
  });

  // Réponse automatique : nouveau message assistant **enfant** d'un message
  // utilisateur. Utilisé quand une réponse est supprimée sans frère : le fil
  // se termine alors sur le message utilisateur, on régénère sa réponse.
  app.post<{ Params: { id: string } }>("/api/messages/:id/reply", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const message = findOwnedMessage(db, userId, request.params.id);
    if (!message) {
      return reply.code(404).send(MESSAGE_NOT_FOUND);
    }
    if (message.role !== "user") {
      const error: ApiError = {
        error: "Seul un message de l'utilisateur peut recevoir une réponse.",
      };
      return reply.code(400).send(error);
    }

    const assistantRow = insertMessage(db, {
      conversationId: message.conversation_id,
      parentId: message.id,
      role: "assistant",
      content: "",
      status: "streaming",
    });
    setConversationLeaf(db, message.conversation_id, assistantRow.id);

    await streamAssistantReply({
      db,
      config,
      conversationId: message.conversation_id,
      assistant: assistantRow,
      reply,
      log: request.log,
    });
  });

  // Suppression : tout le sous-arbre part ; la feuille courante suit
  // `leafAfterDeletion` (frère le plus récent puis descente, sinon parent,
  // inchangée si elle pointe hors du sous-arbre supprimé). Les fichiers des
  // images jointes sont supprimés sur disque avant la cascade SQLite.
  app.delete<{ Params: { id: string } }>("/api/messages/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const message = findOwnedMessage(db, userId, request.params.id);
    if (!message) {
      return reply.code(404).send(MESSAGE_NOT_FOUND);
    }

    const messages = listMessages(db, message.conversation_id);
    const removed = subtreeIds(messages, message.id);
    deleteUploadFiles(attachmentPathsForMessages(db, removed));
    deleteMessagesByIds(db, removed);

    const newLeaf = leafAfterDeletion(messages, message.id, leafOf(db, message.conversation_id));
    setConversationLeaf(db, message.conversation_id, newLeaf);
    return reply.send({ ok: true });
  });
}

/** Feuille courante d'une conversation (`null` si absente). */
function leafOf(db: Database, conversationId: string): string | null {
  const row = db
    .prepare("SELECT current_leaf_id FROM conversations WHERE id = ?")
    .get(conversationId) as { current_leaf_id: string | null } | undefined;
  return row?.current_leaf_id ?? null;
}