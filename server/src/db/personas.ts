import { randomUUID } from "node:crypto";
import type { Database } from "better-sqlite3";
import type { PersonaDTO } from "@chat-local/shared";

export interface PersonaRow {
  id: string;
  user_id: number;
  name: string;
  description: string;
  /** 0 ou 1 en base (un seul persona par défaut par utilisateur). */
  is_default: number;
  avatar_id: string | null;
  created_at: number;
  updated_at: number;
}

const COLUMNS = `id, user_id, name, description, is_default, avatar_id,
                 created_at, updated_at`;

export function toPersonaDTO(row: PersonaRow): PersonaDTO {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    is_default: row.is_default === 1,
    avatar_id: row.avatar_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Champs modifiables par `PATCH /api/rp/personas/:id`. */
export interface PersonaFields {
  name?: string | undefined;
  description?: string | undefined;
  avatar_id?: string | null | undefined;
}

/** Personas de l'utilisateur : le défaut d'abord, puis les plus récents. */
export function listPersonas(db: Database, userId: number): PersonaDTO[] {
  const rows = db
    .prepare(
      `SELECT ${COLUMNS} FROM personas
       WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC, rowid DESC`,
    )
    .all(userId) as PersonaRow[];
  return rows.map(toPersonaDTO);
}

/** Persona appartenant à l'utilisateur ; `undefined` si absent ou d'un autre. */
export function findPersona(
  db: Database,
  userId: number,
  id: string,
): PersonaRow | undefined {
  return db
    .prepare(`SELECT ${COLUMNS} FROM personas WHERE id = ? AND user_id = ?`)
    .get(id, userId) as PersonaRow | undefined;
}

/** Persona par défaut de l'utilisateur ; `undefined` s'il n'en a aucun. */
export function findDefaultPersona(
  db: Database,
  userId: number,
): PersonaRow | undefined {
  return db
    .prepare(`SELECT ${COLUMNS} FROM personas WHERE user_id = ? AND is_default = 1`)
    .get(userId) as PersonaRow | undefined;
}

/**
 * Crée un persona. Le premier de l'utilisateur devient automatiquement le
 * persona par défaut ; les suivants ne le sont pas.
 */
export function createPersona(
  db: Database,
  userId: number,
  input: { name: string; description: string; avatarId?: string | undefined },
): PersonaDTO {
  const id = randomUUID();
  const now = Date.now();
  const existing = db
    .prepare("SELECT COUNT(*) AS count FROM personas WHERE user_id = ?")
    .get(userId) as { count: number };
  const isDefault = existing.count === 0 ? 1 : 0;
  db.prepare(
    `INSERT INTO personas (id, user_id, name, description, is_default, avatar_id,
                            created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, userId, input.name, input.description, isDefault, input.avatarId ?? null, now, now);
  const row = findPersona(db, userId, id);
  if (row === undefined) throw new Error("Persona introuvable après création");
  return toPersonaDTO(row);
}

/**
 * Met à jour les champs fournis ; `isDefault: true` fait de ce persona le
 * persona par défaut et retire le défaut aux autres (transaction). `false` si
 * le persona n'est pas celui de l'utilisateur.
 */
export function updatePersona(
  db: Database,
  userId: number,
  id: string,
  fields: PersonaFields & { isDefault?: boolean | undefined },
): boolean {
  const owned = findPersona(db, userId, id);
  if (owned === undefined) return false;

  if (fields.isDefault === true) {
    const apply = db.transaction(() => {
      db.prepare("UPDATE personas SET is_default = 0 WHERE user_id = ?").run(userId);
      db.prepare(
        "UPDATE personas SET is_default = 1, updated_at = ? WHERE id = ? AND user_id = ?",
      ).run(Date.now(), id, userId);
    });
    apply();
    return true;
  }

  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  if (fields.name !== undefined) {
    sets.push("name = ?");
    values.push(fields.name);
  }
  if (fields.description !== undefined) {
    sets.push("description = ?");
    values.push(fields.description);
  }
  if (fields.avatar_id !== undefined) {
    sets.push("avatar_id = ?");
    values.push(fields.avatar_id);
  }
  if (sets.length === 0) return true;
  sets.push("updated_at = ?");
  values.push(Date.now(), id, userId);
  db.prepare(`UPDATE personas SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`).run(
    ...values,
  );
  return true;
}

/**
 * Supprime le persona. Si c'était le persona par défaut, un autre (le plus
 * récemment modifié) prend le relais ; s'il n'en reste aucun, l'utilisateur
 * n'a plus de persona par défaut. `false` si pas le sien.
 */
export function deletePersona(db: Database, userId: number, id: string): boolean {
  const row = findPersona(db, userId, id);
  if (row === undefined) return false;
  const apply = db.transaction(() => {
    db.prepare("DELETE FROM personas WHERE id = ? AND user_id = ?").run(id, userId);
    if (row.is_default === 1) {
      db.prepare(
        `UPDATE personas SET is_default = 1 WHERE id = (
           SELECT id FROM personas WHERE user_id = ?
           ORDER BY updated_at DESC, rowid DESC LIMIT 1
         )`,
      ).run(userId);
    }
  });
  apply();
  return true;
}