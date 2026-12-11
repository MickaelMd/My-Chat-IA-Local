import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError, LlmSelectionDTO } from "@chat-local/shared";
import { findProfileById, toConnectionProfileDTO } from "../db/connection-profiles.js";
import { getSelection, setSelection } from "../db/llm-selection.js";

const selectionSchema = z.object({
  profileId: z.string().min(1, "Profil de connexion introuvable.").nullable(),
  /** Requis (non vide) uniquement quand `profileId` est renseigné. */
  model: z.string().trim().max(200).optional(),
});

/** Sélection courante sous forme DTO ; `profile: null` = repli sur le .env. */
function currentSelection(db: Database): LlmSelectionDTO {
  const row = getSelection(db);
  if (row === undefined || row.profile_id === null) {
    return { profile: null, model: null };
  }
  const profile = findProfileById(db, row.profile_id);
  if (profile === undefined) return { profile: null, model: null };
  return { profile: toConnectionProfileDTO(profile), model: row.model };
}

/**
 * Routes admin — sélection globale du modèle (phase 12) : `GET` renvoie le
 * profil actif et le modèle choisi (`null`/`null` = valeurs du `.env`) ;
 * `PUT` les change pour **tous** les utilisateurs, immédiatement (la sélection
 * est relue à chaque appel au modèle, sans cache). La garde admin (401/403)
 * est un hook `preHandler` enregistré par `registerAdminRoutes`.
 */
export async function registerSelectionRoutes(
  app: FastifyInstance,
  deps: { db: Database },
): Promise<void> {
  const { db } = deps;

  app.get("/api/admin/selection", async (_request, reply) => {
    return reply.send(currentSelection(db));
  });

  app.put("/api/admin/selection", async (request, reply) => {
    const parsed = selectionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }
    const { profileId, model } = parsed.data;

    if (profileId === null) {
      // Repli complet sur LLM_BASE_URL / LLM_MODEL du .env.
      setSelection(db, null, null);
      return reply.send(currentSelection(db));
    }
    if (findProfileById(db, profileId) === undefined) {
      return reply.code(404).send({ error: "Profil de connexion introuvable." } satisfies ApiError);
    }
    if (model === undefined || model === "") {
      return reply
        .code(400)
        .send({ error: "Choisissez un modèle pour ce profil." } satisfies ApiError);
    }
    setSelection(db, profileId, model);
    return reply.send(currentSelection(db));
  });
}