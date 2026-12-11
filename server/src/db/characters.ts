import { randomUUID } from "node:crypto";
import type { Database } from "better-sqlite3";
import type { CharacterDTO } from "@chat-local/shared";

export interface CharacterRow {
  id: string;
  user_id: number;
  name: string;
  tagline: string;
  description: string;
  example_dialogs: string;
  first_message: string;
  avatar_id: string | null;
  created_at: number;
  updated_at: number;
}

const COLUMNS = `id, user_id, name, tagline, description, example_dialogs,
                 first_message, avatar_id, created_at, updated_at`;

export function toCharacterDTO(row: CharacterRow): CharacterDTO {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    example_dialogs: row.example_dialogs,
    first_message: row.first_message,
    avatar_id: row.avatar_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Champs modifiables par `PATCH /api/rp/characters/:id`. */
export interface CharacterFields {
  name?: string | undefined;
  tagline?: string | undefined;
  description?: string | undefined;
  example_dialogs?: string | undefined;
  first_message?: string | undefined;
  avatar_id?: string | null | undefined;
}

/** Personnages de l'utilisateur, les plus récemment modifiés d'abord. */
export function listCharacters(db: Database, userId: number): CharacterDTO[] {
  const rows = db
    .prepare(
      `SELECT ${COLUMNS} FROM characters
       WHERE user_id = ? ORDER BY updated_at DESC, rowid DESC`,
    )
    .all(userId) as CharacterRow[];
  return rows.map(toCharacterDTO);
}

/** Personnage appartenant à l'utilisateur ; `undefined` si absent ou d'un autre. */
export function findCharacter(
  db: Database,
  userId: number,
  id: string,
): CharacterRow | undefined {
  return db
    .prepare(`SELECT ${COLUMNS} FROM characters WHERE id = ? AND user_id = ?`)
    .get(id, userId) as CharacterRow | undefined;
}

export function createCharacter(
  db: Database,
  userId: number,
  input: {
    name: string;
    tagline: string;
    description: string;
    exampleDialogs: string;
    firstMessage: string;
    avatarId?: string | undefined;
  },
): CharacterDTO {
  const id = randomUUID();
  const now = Date.now();
  db.prepare(
    `INSERT INTO characters (id, user_id, name, tagline, description, example_dialogs,
                             first_message, avatar_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    userId,
    input.name,
    input.tagline,
    input.description,
    input.exampleDialogs,
    input.firstMessage,
    input.avatarId ?? null,
    now,
    now,
  );
  const row = findCharacter(db, userId, id);
  if (row === undefined) throw new Error("Personnage introuvable après création");
  return toCharacterDTO(row);
}

/**
 * Met à jour les champs fournis et rafraîchit `updated_at` ; `false` si le
 * personnage n'est pas celui de l'utilisateur.
 */
export function updateCharacter(
  db: Database,
  userId: number,
  id: string,
  fields: CharacterFields,
): boolean {
  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  for (const [column, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(value);
  }
  if (sets.length === 0) return findCharacter(db, userId, id) !== undefined;
  sets.push("updated_at = ?");
  values.push(Date.now(), id, userId);
  const result = db
    .prepare(`UPDATE characters SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`)
    .run(...values);
  return result.changes > 0;
}

/** Supprime le personnage ; ses discussions partent en cascade SQL. */
export function deleteCharacter(db: Database, userId: number, id: string): boolean {
  const result = db
    .prepare("DELETE FROM characters WHERE id = ? AND user_id = ?")
    .run(id, userId);
  return result.changes > 0;
}

/** Identifiants des discussions (conversations) d'un personnage. */
export function conversationIdsForCharacter(db: Database, characterId: string): string[] {
  const rows = db
    .prepare("SELECT id FROM conversations WHERE character_id = ?")
    .all(characterId) as { id: string }[];
  return rows.map((row) => row.id);
}

/**
 * L'avatar est-il référencé comme avatar d'un personnage ou d'un persona ?
 * Sert à savoir si le fichier peut être supprimé quand son
 * personnage/persona est supprimé ; `exclude` ignoré les références venant
 * de l'entité en cours de suppression.
 */
export function isAvatarReferenced(
  db: Database,
  avatarId: string,
  exclude: { characterId?: string; personaId?: string } = {},
): boolean {
  const characterHit =
    exclude.characterId !== undefined
      ? db
          .prepare(
            "SELECT 1 AS hit FROM characters WHERE avatar_id = ? AND id != ? LIMIT 1",
          )
          .get(avatarId, exclude.characterId)
      : db
          .prepare("SELECT 1 AS hit FROM characters WHERE avatar_id = ? LIMIT 1")
          .get(avatarId);
  if (characterHit !== undefined) return true;
  const personaHit =
    exclude.personaId !== undefined
      ? db
          .prepare("SELECT 1 AS hit FROM personas WHERE avatar_id = ? AND id != ? LIMIT 1")
          .get(avatarId, exclude.personaId)
      : db.prepare("SELECT 1 AS hit FROM personas WHERE avatar_id = ? LIMIT 1").get(avatarId);
  return personaHit !== undefined;
}