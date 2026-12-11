import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError } from "@chat-local/shared";
import { currentUser } from "../conversations/routes.js";
import { getRpInstructions, setRpInstructions } from "../db/rp-settings.js";

const MAX_INSTRUCTIONS = 20_000;

const instructionsSchema = z.object({
  instructions: z
    .string()
    .trim()
    .min(1, "Les instructions ne peuvent pas être vides.")
    .max(
      MAX_INSTRUCTIONS,
      `Les instructions doivent contenir au plus ${MAX_INSTRUCTIONS.toLocaleString("fr-FR")} caractères.`,
    ),
});

/**
 * Routes role play — instructions globales (phase 08) : `GET` renvoie les
 * instructions enregistrées ou le texte par défaut ; `PUT` les remplace.
 */
export async function registerInstructionRoutes(
  app: FastifyInstance,
  deps: { db: Database },
): Promise<void> {
  const { db } = deps;

  app.get("/api/rp/instructions", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;
    return reply.send({ instructions: getRpInstructions(db, userId) });
  });

  app.put("/api/rp/instructions", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const parsed = instructionsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }
    setRpInstructions(db, userId, parsed.data.instructions);
    return reply.send({ ok: true });
  });
}