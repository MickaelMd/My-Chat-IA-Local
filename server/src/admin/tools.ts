import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError, ToolDTO } from "@chat-local/shared";
import { listToolDTOs, setToolEnabled, toToolDTO } from "../tools/db.js";
import { findTool, type ToolDefinition } from "../tools/registry.js";

const TOOL_NOT_FOUND: ApiError = { error: "Outil introuvable." };

const setEnabledSchema = z.object({
  enabled: z.boolean({ message: "« enabled » (booléen) est requis." }),
});

/**
 * Routes admin — outils (socle) : liste de tous les outils du registre avec
 * leur état, et activation/désactivation. Un outil désactivé disparaît de
 * `GET /api/tools` (page `/outils`) pour tous les comptes. Garde admin
 * héritée de `registerAdminGuard` (401/403).
 */
export async function registerAdminToolRoutes(
  app: FastifyInstance,
  deps: { db: Database; tools: readonly ToolDefinition[] },
): Promise<void> {
  const { db, tools } = deps;

  app.get("/api/admin/tools", async (_request, reply) => {
    return reply.send(listToolDTOs(db, tools));
  });

  app.put<{ Params: { id: string } }>("/api/admin/tools/:id", async (request, reply) => {
    const parsed = setEnabledSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }

    const tool = findTool(tools, request.params.id);
    if (tool === undefined) return reply.code(404).send(TOOL_NOT_FOUND);

    setToolEnabled(db, tool.id, parsed.data.enabled);
    const dto: ToolDTO = toToolDTO(db, tool);
    return reply.send(dto);
  });
}