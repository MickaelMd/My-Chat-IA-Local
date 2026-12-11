import type { Database } from "better-sqlite3";

export interface SessionRow {
  id: string;
  user_id: number;
  expires_at: number;
}

export function createSession(db: Database, id: string, userId: number, expiresAt: number): void {
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)").run(
    id,
    userId,
    expiresAt,
  );
}

export function findSession(db: Database, id: string): SessionRow | undefined {
  return db.prepare("SELECT id, user_id, expires_at FROM sessions WHERE id = ?").get(id) as
    | SessionRow
    | undefined;
}

export function deleteSession(db: Database, id: string): void {
  db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
}

/** Supprime les sessions échues (appelé au démarrage). Renvoie le nombre purgé. */
export function deleteExpiredSessions(db: Database, now: number): number {
  const result = db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
  return result.changes;
}