import type { Database } from "better-sqlite3";
import { DEFAULT_RP_INSTRUCTIONS } from "@chat-local/shared";

/**
 * Instructions globales de role play par défaut (`DEFAULT_RP_INSTRUCTIONS`,
 * voir `shared`) : appliquées tant que l'utilisateur n'en a pas enregistré de
 * propres. Les variables `{{char}}` et `{{user}}` sont remplacées au moment
 * d'envoyer le contexte au modèle (voir phase 09). La constante vit dans
 * `shared` pour que le client puisse aussi l'afficher (« rétablir le texte par
 * défaut », phase 10) — on la ré-exporte ici pour les imports existants.
 */
export { DEFAULT_RP_INSTRUCTIONS };

/**
 * Instructions de role play de l'utilisateur : celles qu'il a enregistrées,
 * ou le texte par défaut s'il n'en a aucune.
 */
export function getRpInstructions(db: Database, userId: number): string {
  const row = db
    .prepare("SELECT instructions FROM rp_settings WHERE user_id = ?")
    .get(userId) as { instructions: string } | undefined;
  return row?.instructions ?? DEFAULT_RP_INSTRUCTIONS;
}

/** Enregistre (ou remplace) les instructions de role play de l'utilisateur. */
export function setRpInstructions(db: Database, userId: number, instructions: string): void {
  db.prepare(
    `INSERT INTO rp_settings (user_id, instructions, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE
       SET instructions = excluded.instructions, updated_at = excluded.updated_at`,
  ).run(userId, instructions, Date.now());
}