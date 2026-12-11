import type { Database } from "better-sqlite3";
import type { UserDTO } from "@chat-local/shared";

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  created_at: number;
  is_admin: number;
  /** Ban jusqu'à cet horodatage Unix (ms) ; `null` = pas banni. */
  banned_until: number | null;
  /** Dernière activité (horodatage Unix ms) ; `null` = jamais vu. */
  last_seen_at: number | null;
}

const SELECT_USER =
  "SELECT id, username, password_hash, created_at, is_admin, banned_until, last_seen_at FROM users";

export function toUserDTO(row: UserRow): UserDTO {
  return {
    id: row.id,
    username: row.username,
    isAdmin: row.is_admin === 1,
    bannedUntil: row.banned_until,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}

export function createUser(
  db: Database,
  username: string,
  passwordHash: string,
  isAdmin = false,
): UserRow {
  const now = Date.now();
  const result = db
    .prepare(
      "INSERT INTO users (username, password_hash, created_at, is_admin) VALUES (?, ?, ?, ?)",
    )
    .run(username, passwordHash, now, isAdmin ? 1 : 0);
  return {
    id: Number(result.lastInsertRowid),
    username,
    password_hash: passwordHash,
    created_at: now,
    is_admin: isAdmin ? 1 : 0,
    banned_until: null,
    last_seen_at: null,
  };
}

export function findUserByUsername(db: Database, username: string): UserRow | undefined {
  return db.prepare(`${SELECT_USER} WHERE username = ?`).get(username) as
    | UserRow
    | undefined;
}

export function findUserById(db: Database, id: number): UserRow | undefined {
  return db.prepare(`${SELECT_USER} WHERE id = ?`).get(id) as UserRow | undefined;
}

/** Remplace le hash du mot de passe (page paramètres). */
export function updatePasswordHash(db: Database, userId: number, passwordHash: string): void {
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, userId);
}

/** Supprime le compte ; tout part en cascade SQLite (sessions, conversations…). */
export function deleteUser(db: Database, userId: number): void {
  db.prepare("DELETE FROM users WHERE id = ?").run(userId);
}

/** Tous les comptes, par nom d'utilisateur (page administration). */
export function listUsers(db: Database): UserRow[] {
  return db.prepare(`${SELECT_USER} ORDER BY username`).all() as UserRow[];
}

/** Accorde ou retire le droit administrateur (page administration). */
export function setUserAdmin(db: Database, userId: number, isAdmin: boolean): void {
  db.prepare("UPDATE users SET is_admin = ? WHERE id = ?").run(isAdmin ? 1 : 0, userId);
}

/** Bannit le compte jusqu'à `until` (horodatage Unix en millisecondes). */
export function setUserBan(db: Database, userId: number, until: number): void {
  db.prepare("UPDATE users SET banned_until = ? WHERE id = ?").run(until, userId);
}

/** Lève le ban éventuel du compte (idempotent). */
export function clearUserBan(db: Database, userId: number): void {
  db.prepare("UPDATE users SET banned_until = NULL WHERE id = ?").run(userId);
}

/** Intervalle minimal entre deux écritures de `last_seen_at` (60 s). */
const LAST_SEEN_INTERVAL_MS = 60_000;

/**
 * Note la dernière activité du compte. L'écriture est évitée si la trace
 * courante a moins de 60 s : sinon chaque requête (y compris le polling du
 * client) ferait une écriture SQLite inutile. La « dernière utilisation »
 * affichée côté admin est donc précise à la minute.
 */
export function touchUserLastSeen(db: Database, row: UserRow, now: number = Date.now()): void {
  if (row.last_seen_at !== null && now - row.last_seen_at < LAST_SEEN_INTERVAL_MS) return;
  db.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").run(now, row.id);
  // La ligne en mémoire suit l'écriture : le DTO renvoyé par la requête
  // (connexion, `/api/auth/me`) reflète la valeur immédiatement écrite.
  row.last_seen_at = now;
}

/**
 * Nombre d'administrateurs pouvant réellement se servir de leur accès : non
 * bannis (un ban expiré compte de nouveau). Garde-fou des opérations « dernier
 * administrateur » (rétrogradation, suppression, ban).
 */
export function countActiveAdminUsers(db: Database, now: number): number {
  const row = db
    .prepare(
      "SELECT COUNT(*) AS total FROM users WHERE is_admin = 1 AND (banned_until IS NULL OR banned_until <= ?)",
    )
    .get(now) as { total: number } | undefined;
  return row?.total ?? 0;
}

/**
 * Amorce `users.is_admin` avec `ADMIN_USERNAMES` au démarrage (phase 12) :
 * les utilisateurs listés deviennent admin (semis — utile au premier lancement
 * ou pour un compte démis par erreur). **Aucune rétrogradation automatique** :
 * depuis la page administration (`PATCH /api/admin/users/:id`), la base est la
 * source de vérité ; retirer un nom de la liste ne démet plus personne. Liste
 * vide ou variable absente : la colonne est laissée telle quelle.
 */
export function syncAdminUsers(db: Database, usernames: readonly string[]): void {
  if (usernames.length === 0) return;
  const promote = db.prepare("UPDATE users SET is_admin = 1 WHERE username = ?");
  for (const username of usernames) promote.run(username);
}

/** Découpe `ADMIN_USERNAMES` (séparé par des virgules) en liste propre. */
export function parseAdminUsernames(raw: string): string[] {
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value !== "");
}