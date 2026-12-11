import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import type { ModelStatusResponse } from "@chat-local/shared";
import { resolveLlmTarget, type LlmConfig } from "./llm.js";

/** Délai maximum attendu pour `GET {baseUrl}/models`. */
const STATUS_TIMEOUT_MS = 3000;

/**
 * `GET /api/model-status` : indique si le modèle est joignable, pour
 * l'indicateur « modèle/ en ligne » de la barre latérale. Le navigateur ne
 * parle jamais directement au modèle : c'est le serveur qui interroge
 * `{baseUrl}/models` avec un délai court. Cette route ne renvoie jamais
 * d'erreur : en cas de panne ou de délai dépassé, `online: false`.
 *
 * La cible est résolue à chaque appel (phase 12) : profil actif choisi par
 * l'admin sinon les valeurs du `.env`.
 */
export function registerModelStatusRoute(
  app: FastifyInstance,
  deps: { db: Database; fallback: LlmConfig },
): void {
  app.get("/api/model-status", async (): Promise<ModelStatusResponse> => {
    const target = resolveLlmTarget(deps.db, deps.fallback);
    const headers: Record<string, string> = {};
    if (target.apiKey !== undefined && target.apiKey !== "") {
      headers["Authorization"] = `Bearer ${target.apiKey}`;
    }
    try {
      const reply = await fetch(`${target.baseUrl}/models`, {
        headers,
        signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
      });
      return { online: reply.ok, model: target.model };
    } catch {
      return { online: false, model: target.model };
    }
  });
}