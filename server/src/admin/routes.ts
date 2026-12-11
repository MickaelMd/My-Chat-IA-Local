import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { registerAdminGuard } from "./guard.js";
import { registerProfileRoutes } from "./profiles.js";
import { registerSelectionRoutes } from "./selection.js";
import { registerAdminUserRoutes } from "./users.js";

export interface AdminRoutesDeps {
  db: Database;
}

/**
 * Routes `/api/admin/*` (phase 12) : profils de connexion, sélection globale
 * du modèle et comptes administrateurs. Le hook d'authentification global
 * exige déjà une session (401) ; `registerAdminGuard` ajoute la garde admin
 * (403 « Accès réservé à l'administrateur. ») sur toutes ces routes.
 */
export async function registerAdminRoutes(
  app: FastifyInstance,
  deps: AdminRoutesDeps,
): Promise<void> {
  registerAdminGuard(app);
  await registerProfileRoutes(app, deps);
  await registerSelectionRoutes(app, deps);
  await registerAdminUserRoutes(app, deps);
}