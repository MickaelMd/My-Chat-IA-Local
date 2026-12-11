import type { Database } from "better-sqlite3";

/** Ligne de sélection globale (table `llm_selection`, une seule ligne, id = 1). */
export interface LlmSelectionRow {
  profile_id: string | null;
  model: string | null;
  updated_at: number;
}

/**
 * Sélection globale courante (`undefined` si aucune ligne — premier démarrage).
 * Relue à chaque appel au modèle, sans cache : le changement de l'admin
 * s'applique immédiatement, partout, y compris aux conversations existantes.
 */
export function getSelection(db: Database): LlmSelectionRow | undefined {
  return db
    .prepare("SELECT profile_id, model, updated_at FROM llm_selection WHERE id = 1")
    .get() as LlmSelectionRow | undefined;
}

/**
 * Écrit la sélection (upsert de la ligne unique). `profileId: null` efface le
 * choix : repli sur `LLM_BASE_URL` / `LLM_MODEL` du `.env`.
 */
export function setSelection(
  db: Database,
  profileId: string | null,
  model: string | null,
): void {
  db.prepare(
    `INSERT INTO llm_selection (id, profile_id, model, updated_at) VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       profile_id = excluded.profile_id,
       model = excluded.model,
       updated_at = excluded.updated_at`,
  ).run(profileId, model, Date.now());
}