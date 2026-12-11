import type { Database } from "better-sqlite3";
import { completeOnce, resolveLlmTarget } from "../llm.js";
import { setGeneratedTitle } from "../db/messages.js";
import type { MessageRoutesConfig } from "./messages.js";

/**
 * Budget de tokens de l'appel de titre. La phase prévoyait 30, mais avec un
 * modèle de raisonnement tout ce budget est consommé par `reasoning_content`
 * et `content` reste vide (`finish_reason: "length"`). On donne donc la place
 * au raisonnement + à la réponse courte ; c'est une borne (le modèle s'arrête
 * à sa token de fin), et en cas d'échec le titre est simplement ignoré.
 */
const TITLE_MAX_TOKENS = 512;

/**
 * Titre automatique après la première réponse : appel non streamé, puis
 * écriture seulement si la conversation n'a pas été renommée entre-temps
 * (`setGeneratedTitle` ne fait qu'« UPDATE ... WHERE title IS NULL »).
 * Silencieux en cas d'échec : ce n'est jamais bloquant.
 */
export async function generateTitle(
  db: Database,
  config: MessageRoutesConfig,
  conversationId: string,
  firstUserContent: string,
): Promise<void> {
  try {
    // Même cible résolue que l'appel principal (phase 12) : profil admin actif.
    const text = await completeOnce(
      resolveLlmTarget(db, {
        baseUrl: config.LLM_BASE_URL,
        model: config.LLM_MODEL,
      }),
      [
        {
          role: "system",
          content:
            "Génère un titre de 6 mots maximum qui résume la conversation. " +
            "Réponds uniquement par le titre, sans guillemets ni ponctuation finale.",
        },
        { role: "user", content: firstUserContent.slice(0, 500) },
      ],
      TITLE_MAX_TOKENS,
      AbortSignal.timeout(15_000),
    );
    const title = text.trim().replace(/^["'«»\s]+|["'«»\s]+$/g, "").slice(0, 200);
    if (title !== "") setGeneratedTitle(db, conversationId, title);
  } catch {
    // Pas de titre : sans conséquence pour la conversation.
  }
}