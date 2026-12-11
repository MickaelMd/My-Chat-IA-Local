import type { FastifyInstance } from "fastify";
import type { ApiError } from "@chat-local/shared";
import { UNAUTHORIZED } from "../auth/guard.js";

export const ADMIN_FORBIDDEN: ApiError = {
  error: "Accès réservé à l'administrateur.",
};

/**
 * Garde admin (phase 12) : hook `preHandler` sur toutes les routes
 * `/api/admin/*` — session requise (401 ; déjà couvert par le hook global,
 * revérifié ici par sécurité) **et** `isAdmin` (403 « Accès réservé à
 * l'administrateur. »). Enregistré après le hook d'authentification pour en
 * hériter l'ordre d'exécution.
 */
export function registerAdminGuard(app: FastifyInstance): void {
  app.addHook("preHandler", async (request, reply) => {
    const url = request.url.split("?")[0];
    if (!url.startsWith("/api/admin/")) return;

    if (request.user === undefined) {
      return reply.code(401).send(UNAUTHORIZED);
    }
    if (request.user.isAdmin !== true) {
      return reply.code(403).send(ADMIN_FORBIDDEN);
    }
  });
}