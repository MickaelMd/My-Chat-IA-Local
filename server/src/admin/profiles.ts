import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError } from "@chat-local/shared";
import {
  createProfile,
  deleteProfile,
  findProfileById,
  listProfiles,
  toConnectionProfileDTO,
  updateProfile,
} from "../db/connection-profiles.js";
import { probeModels } from "./probe.js";

const PROFILE_NOT_FOUND: ApiError = { error: "Profil de connexion introuvable." };

/** URL de base : http(s) uniquement ; les `/` finales sont retirées à l'enregistrement. */
const baseUrlSchema = z
  .string({ message: "L'URL de base est requise." })
  .trim()
  .min(1, "L'URL de base est requise.")
  .refine((value) => /^https?:\/\//i.test(value), {
    message: "L'URL doit commencer par http:// ou https://.",
  })
  .transform((value) => value.replace(/\/+$/, ""));

const apiTypeSchema = z.enum(["llamacpp", "ollama"], {
  message: "Type d'API invalide : « llamacpp » ou « ollama ».",
});

const createSchema = z.object({
  name: z
    .string({ message: "Le nom du profil est requis." })
    .trim()
    .min(1, "Le nom du profil est requis.")
    .max(100, "Le nom doit contenir au plus 100 caractères."),
  apiType: apiTypeSchema,
  baseUrl: baseUrlSchema,
  /** Clé facultative : vide ou absente = aucune clé. */
  apiKey: z.string().max(500).optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  apiType: apiTypeSchema.optional(),
  baseUrl: baseUrlSchema.optional(),
  /** Omis ou vide = clé inchangée (le champ ne se pré-remplit jamais). */
  apiKey: z.string().max(500).optional(),
});

/**
 * Routes admin — profils de connexion (phase 12) : CRUD, « tester la
 * connexion » et « détecter les modèles ». La garde admin (401/403) est un
 * hook `preHandler` enregistré par `registerAdminRoutes` ; la clé API n'est
 * jamais renvoyée au client.
 */
export async function registerProfileRoutes(
  app: FastifyInstance,
  deps: { db: Database },
): Promise<void> {
  const { db } = deps;

  app.get("/api/admin/profiles", async (_request, reply) => {
    return reply.send(listProfiles(db));
  });

  app.post("/api/admin/profiles", async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }
    const profile = createProfile(db, parsed.data);
    return reply.code(201).send(profile);
  });

  app.patch<{ Params: { id: string } }>("/api/admin/profiles/:id", async (request, reply) => {
    const existing = findProfileById(db, request.params.id);
    if (existing === undefined) return reply.code(404).send(PROFILE_NOT_FOUND);

    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }
    updateProfile(db, request.params.id, parsed.data);
    const row = findProfileById(db, request.params.id);
    if (row === undefined) return reply.code(404).send(PROFILE_NOT_FOUND);
    return reply.send(toConnectionProfileDTO(row));
  });

  app.delete<{ Params: { id: string } }>("/api/admin/profiles/:id", async (request, reply) => {
    const existing = findProfileById(db, request.params.id);
    if (existing === undefined) return reply.code(404).send(PROFILE_NOT_FOUND);
    // Si le profil était actif, `llm_selection.profile_id` passe à NULL
    // (ON DELETE SET NULL) : repli automatique sur le .env.
    deleteProfile(db, request.params.id);
    return reply.send({ ok: true });
  });

  // « Tester la connexion » : ne renvoie jamais d'erreur HTTP, seulement le
  // résultat (`{ok:true}` ou `{ok:false, error}` en français).
  app.post<{ Params: { id: string } }>("/api/admin/profiles/:id/test", async (request, reply) => {
    const profile = findProfileById(db, request.params.id);
    if (profile === undefined) return reply.code(404).send(PROFILE_NOT_FOUND);

    const outcome = await probeModels(profile.base_url, profile.api_key ?? undefined);
    if (outcome.ok) return reply.send({ ok: true });
    return reply.send({ ok: false, error: outcome.error });
  });

  // « Détecter les modèles » : ids des modèles annoncés par `{baseUrl}/models`.
  app.get<{ Params: { id: string } }>("/api/admin/profiles/:id/models", async (request, reply) => {
    const profile = findProfileById(db, request.params.id);
    if (profile === undefined) return reply.code(404).send(PROFILE_NOT_FOUND);

    const outcome = await probeModels(profile.base_url, profile.api_key ?? undefined);
    if (!outcome.ok) {
      return reply.code(502).send({ error: outcome.error } satisfies ApiError);
    }
    return reply.send({ models: outcome.models });
  });
}