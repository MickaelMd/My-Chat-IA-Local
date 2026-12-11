import { randomUUID } from "node:crypto";
import type { Database } from "better-sqlite3";
import type { AttachmentDTO, ConversationDTO, MessageDTO } from "@chat-local/shared";
import { listAttachmentsForMessages, toAttachmentDTO } from "./attachments.js";

export interface ConversationRow {
  id: string;
  user_id: number;
  title: string | null;
  current_leaf_id: string | null;
  created_at: number;
  updated_at: number;
  /** Renseigné uniquement pour les discussions de role play. */
  character_id: string | null;
  /** `NULL` = « utiliser le persona par défaut » (résolu à l'appel au modèle). */
  persona_id: string | null;
}

const SELECT_CONVERSATION = `id, user_id, title, current_leaf_id, created_at, updated_at,
                              character_id, persona_id`;

export interface MessageRow {
  id: string;
  conversation_id: string;
  parent_id: string | null;
  role: string;
  content: string;
  reasoning: string | null;
  status: string;
  created_at: number;
}

export function toConversationDTO(row: ConversationRow): ConversationDTO {
  return {
    id: row.id,
    title: row.title,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function toMessageDTO(row: MessageRow, attachments: AttachmentDTO[] = []): MessageDTO {
  return {
    id: row.id,
    conversation_id: row.conversation_id,
    parent_id: row.parent_id,
    role: row.role as MessageDTO["role"],
    content: row.content,
    reasoning: row.reasoning,
    status: row.status as MessageDTO["status"],
    created_at: row.created_at,
    attachments,
  };
}

/**
 * Conversations du mode chat de l'utilisateur (les discussions RP, qui ont un
 * `character_id`, sont exclues — elles vivent dans la section role play), les
 * plus récentes d'abord.
 */
export function listConversations(db: Database, userId: number): ConversationDTO[] {
  const rows = db
    .prepare(
      `SELECT ${SELECT_CONVERSATION}
       FROM conversations WHERE user_id = ? AND character_id IS NULL
       ORDER BY updated_at DESC, rowid DESC`,
    )
    .all(userId) as ConversationRow[];
  return rows.map(toConversationDTO);
}

/** Échappe les caractères spéciaux de `LIKE` (`\`, `%`, `_`) pour une recherche littérale. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Conversations de l'utilisateur dont le titre **ou** au moins un message
 * contient la recherche (insensible à la casse, correspondance littérale).
 * Les plus récentes d'abord, comme la liste complète.
 */
export function searchConversations(
  db: Database,
  userId: number,
  query: string,
): ConversationDTO[] {
  const pattern = `%${escapeLike(query)}%`;
  const rows = db
    .prepare(
      `SELECT ${SELECT_CONVERSATION}
       FROM conversations
       WHERE user_id = ? AND character_id IS NULL
         AND (LOWER(title) LIKE ? ESCAPE '\\'
              OR EXISTS (SELECT 1 FROM messages
                         WHERE messages.conversation_id = conversations.id
                           AND LOWER(messages.content) LIKE ? ESCAPE '\\'))
       ORDER BY updated_at DESC, rowid DESC`,
    )
    .all(userId, pattern, pattern) as ConversationRow[];
  return rows.map(toConversationDTO);
}

export function createConversation(db: Database, userId: number): ConversationDTO {
  const now = Date.now();
  const id = randomUUID();
  db.prepare(
    `INSERT INTO conversations (id, user_id, title, current_leaf_id, created_at, updated_at)
     VALUES (?, ?, NULL, NULL, ?, ?)`,
  ).run(id, userId, now, now);
  return { id, title: null, created_at: now, updated_at: now };
}

/**
 * Conversation appartenant à l'utilisateur ; `undefined` si absente ou
 * si elle appartient à quelqu'un d'autre (les routes renvoient alors 404).
 */
export function findConversation(
  db: Database,
  userId: number,
  id: string,
): ConversationRow | undefined {
  return db
    .prepare(
      `SELECT ${SELECT_CONVERSATION}
       FROM conversations WHERE id = ? AND user_id = ?`,
    )
    .get(id, userId) as ConversationRow | undefined;
}

/** Renomme la conversation et rafraîchit `updated_at` ; `false` si pas la sienne. */
export function renameConversation(
  db: Database,
  userId: number,
  id: string,
  title: string,
): boolean {
  const result = db
    .prepare(
      "UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    )
    .run(title, Date.now(), id, userId);
  return result.changes > 0;
}

/** Supprime la conversation (les messages partent en cascade) ; `false` si pas la sienne. */
export function deleteConversation(db: Database, userId: number, id: string): boolean {
  const result = db
    .prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?")
    .run(id, userId);
  return result.changes > 0;
}

/** Tous les messages d'une conversation, dans l'ordre de création, avec leurs images. */
export function listMessages(db: Database, conversationId: string): MessageDTO[] {
  const rows = db
    .prepare(
      `SELECT id, conversation_id, parent_id, role, content, reasoning, status, created_at
       FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC`,
    )
    .all(conversationId) as MessageRow[];

  const byMessage = new Map<string, AttachmentDTO[]>();
  for (const attachment of listAttachmentsForMessages(
    db,
    rows.map((row) => row.id),
  )) {
    const list = byMessage.get(attachment.message_id ?? "") ?? [];
    list.push(toAttachmentDTO(attachment));
    byMessage.set(attachment.message_id ?? "", list);
  }

  return rows.map((row) => toMessageDTO(row, byMessage.get(row.id) ?? []));
}

/**
 * Crée une discussion de role play : conversation avec `character_id`
 * renseigné et `persona_id` NULL (« utiliser le persona par défaut »). Le
 * premier message du personnage est ajouté par la route (voir `rp/discussions.ts`).
 */
export function createRpConversation(
  db: Database,
  userId: number,
  characterId: string,
): ConversationDTO {
  const now = Date.now();
  const id = randomUUID();
  db.prepare(
    `INSERT INTO conversations (id, user_id, title, current_leaf_id, created_at, updated_at,
                                character_id, persona_id)
     VALUES (?, ?, NULL, NULL, ?, ?, ?, NULL)`,
  ).run(id, userId, now, now, characterId);
  return { id, title: null, created_at: now, updated_at: now };
}

/** Discussions RP d'un personnage (liste légère), les plus récentes d'abord. */
export function listCharacterDiscussions(
  db: Database,
  userId: number,
  characterId: string,
): ConversationDTO[] {
  const rows = db
    .prepare(
      `SELECT ${SELECT_CONVERSATION}
       FROM conversations
       WHERE user_id = ? AND character_id = ?
       ORDER BY updated_at DESC, rowid DESC`,
    )
    .all(userId, characterId) as ConversationRow[];
  return rows.map(toConversationDTO);
}

/**
 * Change le persona d'une discussion RP (`null` = retour au persona par défaut) ;
 * rafraîchit `updated_at`. `false` si la conversation n'est pas de l'utilisateur.
 */
export function setConversationPersona(
  db: Database,
  userId: number,
  id: string,
  personaId: string | null,
): boolean {
  const result = db
    .prepare("UPDATE conversations SET persona_id = ?, updated_at = ? WHERE id = ? AND user_id = ?")
    .run(personaId, Date.now(), id, userId);
  return result.changes > 0;
}