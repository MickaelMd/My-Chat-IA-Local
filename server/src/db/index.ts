import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import type { Database as DatabaseType } from "better-sqlite3";

/**
 * Ouvre (et crée si besoin) la base SQLite, applique les migrations en attente
 * et rend la base prête. Les migrations sont des fichiers `.sql` numérotés,
 * appliqués une seule fois dans l'ordre lexicographique de leur nom.
 */
export function openDatabase(dbPath: string): DatabaseType {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  migrate(db);
  return db;
}

/** Dossier des migrations : à côté de ce fichier, en source comme en `dist`. */
function migrationsDir(): string {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");
}

export function migrate(db: DatabaseType): void {
  db.exec(
    "CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
  );

  const rows = db.prepare("SELECT name FROM _migrations").all() as { name: string }[];
  const applied = new Set(rows.map((row) => row.name));

  const dir = migrationsDir();
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const name of files) {
    if (applied.has(name)) continue;
    const sql = fs.readFileSync(path.join(dir, name), "utf8");
    db.exec("BEGIN");
    try {
      db.exec(sql);
      db.prepare("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)").run(
        name,
        Date.now(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}