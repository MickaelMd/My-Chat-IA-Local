import { randomUUID } from "node:crypto";
import type { Database } from "better-sqlite3";
import type { MessageDTO } from "@chat-local/shared";
import type { MessageRow } from "./conversations.js";

/** Message d'une conversation ; `undefined` s'il appartient à une autre conversation. */
export function findMessage(
  db: Database,
  conversationId: string,
  messageId: string,
): MessageRow | undefined {
  return db
    .prepare(
      `SELECT id, conversation_id, parent_id, role, content, reasoning, status, created_at
       FROM messages WHERE id = ? AND conversation_id = ?`,
    )
    .get(messageId, conversationId) as MessageRow | undefined;
}

/** Identifiant de la conversation d'un message (« '' » s'il est introuvable). */
export function conversationIdOfMessage(db: Database, messageId: string): string {
  const row = db.prepare("SELECT conversation_id FROM messages WHERE id = ?").get(messageId) as
    | { conversation_id: string }
    | undefined;
  return row?.conversation_id ?? "";
}

/**
 * Message appartenant à l'utilisateur (jointure avec la conversation) ;
 * `undefined` s'il est introuvable ou si la conversation est d'un autre
 * (les routes renvoient alors 404 — pas de fuite d'existence).
 */
export function findOwnedMessage(
  db: Database,
  userId: number,
  messageId: string,
): MessageRow | undefined {
  return db
    .prepare(
      `SELECT m.id, m.conversation_id, m.parent_id, m.role, m.content, m.reasoning, m.status, m.created_at
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = ? AND c.user_id = ?`,
    )
    .get(messageId, userId) as MessageRow | undefined;
}

/** Supprime plusieurs messages d'un coup (sous-arbre) ; sans effet si la liste est vide. */
export function deleteMessagesByIds(db: Database, ids: string[]): void {
  if (ids.length === 0) return;
  const placeholders = ids.map(() => "?").join(", ");
  db.prepare(`DELETE FROM messages WHERE id IN (${placeholders})`).run(...ids);
}

export interface InsertMessageInput {
  conversationId: string;
  parentId: string | null;
  role: "user" | "assistant";
  content: string;
  status: MessageDTO["status"];
}

/** Insère un message et renvoie sa ligne complète. */
export function insertMessage(db: Database, input: InsertMessageInput): MessageRow {
  const id = randomUUID();
  const now = Date.now();
  db.prepare(
    `INSERT INTO messages (id, conversation_id, parent_id, role, content, reasoning, status, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(id, input.conversationId, input.parentId, input.role, input.content, input.status, now);
  return {
    id,
    conversation_id: input.conversationId,
    parent_id: input.parentId,
    role: input.role,
    content: input.content,
    reasoning: null,
    status: input.status,
    created_at: now,
  };
}

/** Enregistre le résultat final d'un message assistant (texte, réflexion, statut). */
export function finishMessage(
  db: Database,
  messageId: string,
  result: { content: string; reasoning: string | null; status: MessageDTO["status"] },
): void {
  db.prepare("UPDATE messages SET content = ?, reasoning = ?, status = ? WHERE id = ?").run(
    result.content,
    result.reasoning,
    result.status,
    messageId,
  );
}

/**
 * Remplace le contenu d'un message **en place** (édition d'un message de
 * l'assistant — route `PATCH /api/messages/:id`) et rafraîchit `updated_at`
 * de la conversation. Renvoie la nouvelle ligne, `undefined` si le message
 * est introuvable.
 */
export function updateMessageContent(
  db: Database,
  messageId: string,
  content: string,
): MessageRow | undefined {
  const conversationId = conversationIdOfMessage(db, messageId);
  if (conversationId === "") return undefined;
  db.prepare("UPDATE messages SET content = ? WHERE id = ?").run(content, messageId);
  touchConversation(db, conversationId);
  return findMessage(db, conversationId, messageId);
}

/** La conversation affiche désormais `leafId` (ou plus rien si `null`) ; met `updated_at` à jour. */
export function setConversationLeaf(
  db: Database,
  conversationId: string,
  leafId: string | null,
): void {
  db.prepare("UPDATE conversations SET current_leaf_id = ?, updated_at = ? WHERE id = ?").run(
    leafId,
    Date.now(),
    conversationId,
  );
}

/** Rafraîchit `updated_at` sans autre changement (fin de flux, réponse enregistrée). */
export function touchConversation(db: Database, conversationId: string): void {
  db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(
    Date.now(),
    conversationId,
  );
}

/**
 * Titre automatique après la première réponse : n'écrit que si la conversation
 * n'a pas encore été renommée (`WHERE title IS NULL`), donc jamais par-dessus
 * un choix de l'utilisateur. Renvoie `true` si le titre a été posé.
 */
export function setGeneratedTitle(
  db: Database,
  conversationId: string,
  title: string,
): boolean {
  const result = db
    .prepare("UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND title IS NULL")
    .run(title, Date.now(), conversationId);
  return result.changes > 0;
}