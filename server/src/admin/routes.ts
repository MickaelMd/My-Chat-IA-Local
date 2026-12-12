import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { registerAdminGuard } from "./guard.js";
import { registerProfileRoutes } from "./profiles.js";
import { registerSelectionRoutes } from "./selection.js";
import { registerAdminUserRoutes } from "./users.js";
import { registerAdminToolRoutes } from "./tools.js";
import { KNOWN_TOOLS, type ToolDefinition } from "../tools/registry.js";

export interface AdminRoutesDeps {
  db: Database;
  /**
   * Registre des outils activables (socle outils). Absent : `KNOWN_TOOLS`
   * (vide pour l'instant). Les tests injectent leur propre registre.
   */
  tools?: readonly ToolDefinition[];
}

/**
 * Routes `/api/admin/*` (phase 12) : profils de connexion, sélection globale
 * du modèle, comptes administrateurs et activation des outils. Le hook
 * d'authentification global exige déjà une session (401) ;
 * `registerAdminGuard` ajoute la garde admin (403 « Accès réservé à
 * l'administrateur. ») sur toutes ces routes.
 */
export async function registerAdminRoutes(
  app: FastifyInstance,
  deps: AdminRoutesDeps,
): Promise<void> {
  const tools = deps.tools ?? KNOWN_TOOLS;
  registerAdminGuard(app);
  await registerProfileRoutes(app, deps);
  await registerSelectionRoutes(app, deps);
  await registerAdminUserRoutes(app, deps);
  await registerAdminToolRoutes(app, { db: deps.db, tools });
}