import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import type { ApiError, UserDTO } from "@chat-local/shared";
import { findSession } from "../db/sessions.js";
import { findUserById, toUserDTO, touchUserLastSeen, type UserRow } from "../db/users.js";

declare module "fastify" {
  interface FastifyRequest {
    /** Utilisateur connecté, rempli par le hook d'authentification. */
    user?: UserDTO;
  }
}

export const UNAUTHORIZED: ApiError = {
  error: "Session expirée ou invalide. Veuillez vous reconnecter.",
};

/**
 * Message français si le compte est banni pour l'instant, sinon `null`. Un ban
 * expiré (horodatage passé) ne bloque plus. Utilisé par le hook d'authentification
 * et par la connexion.
 */
export function banMessageFor(row: UserRow, now: number = Date.now()): string | null {
  if (row.banned_until === null || row.banned_until <= now) return null;
  const date = new Date(row.banned_until).toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  });
  return `Compte banni jusqu'au ${date}.`;
}

/**
 * Attache `request.user` quand le cookie `sid` porte une session valide.
 * Les routes `/api/auth/*` et `/api/health` restent accessibles sans session ;
 * toutes les autres routes `/api/*` exigent une session (401 sinon).
 */
export function registerAuthGuard(app: FastifyInstance, deps: { db: Database }): void {
  app.addHook("preHandler", async (request, reply) => {
    const url = request.url.split("?")[0];
    if (!url.startsWith("/api/")) return;

    const sid = request.cookies.sid;
    const session = sid ? findSession(deps.db, sid) : undefined;
    const row =
      session && session.expires_at > Date.now()
        ? findUserById(deps.db, session.user_id)
        : undefined;

    // Dernière activité : notée au plus une fois par minute (voir
    // `touchUserLastSeen`), y compris pour `/api/auth/me` (chargement de la
    // page = visite). Les comptes bannis ne comptent pas comme « utilisation ».
    if (row !== undefined && banMessageFor(row) === null) touchUserLastSeen(deps.db, row);

    if (url.startsWith("/api/auth/") || url === "/api/health") {
      if (row) request.user = toUserDTO(row);
      return;
    }

    if (!row) {
      // Corps non consommé (typiquement un multipart) : on le draine, sinon le
      // serveur attendrait des octets d'une requête à moitié parsée et la
      // connexion resterait ouverte jusqu'au délai d'en-têtes.
      request.raw.resume();
      return reply.code(401).send(UNAUTHORIZED);
    }

    // Compte banni : session valide mais accès refusé (403), jusqu'à l'échéance
    // du ban (la garde s'appliquera de nouveau automatiquement après).
    const ban = banMessageFor(row);
    if (ban !== null) {
      request.raw.resume();
      return reply.code(403).send({ error: ban } satisfies ApiError);
    }

    request.user = toUserDTO(row);
  });
}