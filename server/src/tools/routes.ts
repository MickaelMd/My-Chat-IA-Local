import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { listEnabledToolDTOs } from "./db.js";
import type { ToolDefinition } from "./registry.js";

export interface ToolRoutesDeps {
  db: Database;
  /** Registre des outils connus (vide = aucun outil visible). */
  tools: readonly ToolDefinition[];
}

/**
 * Routes `/api/tools` (socle outils) : les outils **activés** par l'admin
 * uniquement — un outil désactivé est invisible, « comme s'il n'existait
 * pas ». La session est exigée par le hook d'authentification global.
 */
export async function registerToolRoutes(
  app: FastifyInstance,
  deps: ToolRoutesDeps,
): Promise<void> {
  const { db, tools } = deps;

  app.get("/api/tools", async (_request, reply) => {
    return reply.send(listEnabledToolDTOs(db, tools));
  });
}