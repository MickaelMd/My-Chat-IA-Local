import { randomUUID } from "node:crypto";
import type { Database } from "better-sqlite3";
import type { ConnectionApiType, ConnectionProfileDTO } from "@chat-local/shared";

/** Profil de connexion tel que stocké (la clé n'est jamais exposée au client). */
export interface ConnectionProfileRow {
  id: string;
  name: string;
  api_type: ConnectionApiType;
  base_url: string;
  api_key: string | null;
  created_at: number;
  updated_at: number;
}

const SELECT_PROFILE =
  "SELECT id, name, api_type, base_url, api_key, created_at, updated_at FROM connection_profiles";

/** DTO sans la clé : seul `hasApiKey` indique sa présence. */
export function toConnectionProfileDTO(row: ConnectionProfileRow): ConnectionProfileDTO {
  return {
    id: row.id,
    name: row.name,
    apiType: row.api_type,
    baseUrl: row.base_url,
    hasApiKey: row.api_key !== null && row.api_key !== "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listProfiles(db: Database): ConnectionProfileDTO[] {
  const rows = db
    .prepare(`${SELECT_PROFILE} ORDER BY created_at ASC, id ASC`)
    .all() as ConnectionProfileRow[];
  return rows.map(toConnectionProfileDTO);
}

export function findProfileById(db: Database, id: string): ConnectionProfileRow | undefined {
  return db.prepare(`${SELECT_PROFILE} WHERE id = ?`).get(id) as
    | ConnectionProfileRow
    | undefined;
}

export interface NewConnectionProfile {
  name: string;
  apiType: ConnectionApiType;
  baseUrl: string;
  apiKey?: string | undefined;
}

export function createProfile(db: Database, profile: NewConnectionProfile): ConnectionProfileDTO {
  const id = randomUUID();
  const now = Date.now();
  db.prepare(
    `INSERT INTO connection_profiles (id, name, api_type, base_url, api_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    profile.name,
    profile.apiType,
    profile.baseUrl,
    profile.apiKey === undefined || profile.apiKey === "" ? null : profile.apiKey,
    now,
    now,
  );
  const row = findProfileById(db, id);
  if (row === undefined) throw new Error("Profil créé introuvable");
  return toConnectionProfileDTO(row);
}

/** Champs fournis uniquement ; `apiKey` omis ou vide = clé inchangée. */
export function updateProfile(
  db: Database,
  id: string,
  fields: {
    name?: string | undefined;
    apiType?: ConnectionApiType | undefined;
    baseUrl?: string | undefined;
    apiKey?: string | undefined;
  },
): void {
  const current = findProfileById(db, id);
  if (current === undefined) return;
  const apiKey =
    fields.apiKey === undefined || fields.apiKey === "" ? current.api_key : fields.apiKey;
  db.prepare(
    `UPDATE connection_profiles
     SET name = ?, api_type = ?, base_url = ?, api_key = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    fields.name ?? current.name,
    fields.apiType ?? current.api_type,
    fields.baseUrl ?? current.base_url,
    apiKey,
    Date.now(),
    id,
  );
}

export function deleteProfile(db: Database, id: string): void {
  // `llm_selection.profile_id` est en ON DELETE SET NULL : supprimer le profil
  // actif fait retomber la sélection sur le .env automatiquement.
  db.prepare("DELETE FROM connection_profiles WHERE id = ?").run(id);
}