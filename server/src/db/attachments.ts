import { randomUUID } from "node:crypto";
import type { Database } from "better-sqlite3";
import type { AttachmentDTO } from "@chat-local/shared";

export interface AttachmentRow {
  id: string;
  user_id: number;
  message_id: string | null;
  filename: string;
  mime: string;
  size: number;
  path: string;
  created_at: number;
}

const COLUMNS = `id, user_id, message_id, filename, mime, size, path, created_at`;

export function toAttachmentDTO(row: AttachmentRow): AttachmentDTO {
  return {
    id: row.id,
    filename: row.filename,
    mime: row.mime,
    size: row.size,
    url: `/api/uploads/${row.id}`,
  };
}

/** Enregistre une image envoyée (encore rattachée à aucun message). */
export function insertAttachment(
  db: Database,
  input: { userId: number; filename: string; mime: string; size: number; path: string },
): AttachmentRow {
  const id = randomUUID();
  const now = Date.now();
  db.prepare(
    `INSERT INTO attachments (id, user_id, message_id, filename, mime, size, path, created_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
  ).run(id, input.userId, input.filename, input.mime, input.size, input.path, now);
  return {
    id,
    user_id: input.userId,
    message_id: null,
    filename: input.filename,
    mime: input.mime,
    size: input.size,
    path: input.path,
    created_at: now,
  };
}

/** Image appartenant à l'utilisateur ; `undefined` si absente ou d'un autre. */
export function findOwnedAttachment(
  db: Database,
  userId: number,
  id: string,
): AttachmentRow | undefined {
  return db
    .prepare(`SELECT ${COLUMNS} FROM attachments WHERE id = ? AND user_id = ?`)
    .get(id, userId) as AttachmentRow | undefined;
}

/** Images rattachées à plusieurs messages d'un coup (une seule requête). */
export function listAttachmentsForMessages(
  db: Database,
  messageIds: string[],
): AttachmentRow[] {
  if (messageIds.length === 0) return [];
  const placeholders = messageIds.map(() => "?").join(", ");
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM attachments
       WHERE message_id IN (${placeholders}) ORDER BY created_at ASC, rowid ASC`,
    )
    .all(...messageIds) as AttachmentRow[];
}

/**
 * Images disponibles pour un rattachement : les identifiants demandés qui
 * existent, appartient à l'utilisateur, ne sont rattachés à aucun message et
 * ne servent pas d'avatar (personnage ou persona — phase 08). Sert à valider
 * `attachmentIds` avant l'envoi (sinon 400).
 */
export function findAvailableAttachments(
  db: Database,
  userId: number,
  ids: string[],
): AttachmentRow[] {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(", ");
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM attachments
       WHERE id IN (${placeholders}) AND user_id = ? AND message_id IS NULL
         AND id NOT IN (SELECT avatar_id FROM characters WHERE avatar_id IS NOT NULL)
         AND id NOT IN (SELECT avatar_id FROM personas WHERE avatar_id IS NOT NULL)`,
    )
    .all(...ids, userId) as AttachmentRow[];
}

/** Rattache les images disponibles (propriétaire, non rattachées) à `messageId`. */
export function attachAttachmentsToMessage(
  db: Database,
  userId: number,
  ids: string[],
  messageId: string,
): AttachmentRow[] {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(", ");
  db.prepare(
    `UPDATE attachments SET message_id = ?
     WHERE id IN (${placeholders}) AND user_id = ? AND message_id IS NULL`,
  ).run(messageId, ...ids, userId);
  return listAttachmentsForMessages(db, [messageId]);
}

/** Chemins des images d'un sous-ensemble de messages (pour supprimer les fichiers). */
export function attachmentPathsForMessages(db: Database, messageIds: string[]): string[] {
  if (messageIds.length === 0) return [];
  const placeholders = messageIds.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT path FROM attachments WHERE message_id IN (${placeholders})`)
    .all(...messageIds) as { path: string }[];
  return rows.map((row) => row.path);
}

/** Chemins des images de tous les messages d'une conversation. */
export function attachmentPathsForConversation(db: Database, conversationId: string): string[] {
  const rows = db
    .prepare(
      `SELECT a.path FROM attachments a
       JOIN messages m ON m.id = a.message_id
       WHERE m.conversation_id = ?`,
    )
    .all(conversationId) as { path: string }[];
  return rows.map((row) => row.path);
}

/** Chemin du fichier d'une image par identifiant ; `undefined` si absente. */
export function attachmentPathById(db: Database, id: string): string | undefined {
  const row = db
    .prepare("SELECT path FROM attachments WHERE id = ?")
    .get(id) as { path: string } | undefined;
  return row?.path;
}

/** Supprime la ligne d'une image (le fichier sur disque est retiré à part). */
export function deleteAttachmentById(db: Database, id: string): void {
  db.prepare("DELETE FROM attachments WHERE id = ?").run(id);
}

/** Chemins de toutes les images d'un utilisateur (suppression de compte). */
export function attachmentPathsForUser(db: Database, userId: number): string[] {
  const rows = db
    .prepare("SELECT path FROM attachments WHERE user_id = ?")
    .all(userId) as { path: string | null }[];
  return rows.map((row) => row.path).filter((p): p is string => p !== null);
}