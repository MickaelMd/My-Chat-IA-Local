import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError, PersonaDTO } from "@chat-local/shared";
import { currentUser } from "../conversations/routes.js";
import {
  createPersona,
  deletePersona,
  findPersona,
  listPersonas,
  toPersonaDTO,
  updatePersona,
} from "../db/personas.js";
import { isAvatarReferenced } from "../db/characters.js";
import { attachmentPathById, deleteAttachmentById, findOwnedAttachment } from "../db/attachments.js";
import { deleteUploadFiles } from "../uploads/files.js";

const PERSONA_NOT_FOUND: ApiError = { error: "Persona introuvable." };
const AVATAR_INVALID: ApiError = { error: "Avatar introuvable ou déjà utilisé." };

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Le nom ne peut pas être vide.")
    .max(100, "Le nom doit contenir au plus 100 caractères."),
  description: z
    .string()
    .trim()
    .min(1, "La description ne peut pas être vide.")
    .max(2_000, "La description doit contenir au plus 2 000 caractères."),
  avatarId: z.string().optional(),
});

const updateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Le nom ne peut pas être vide.")
      .max(100, "Le nom doit contenir au plus 100 caractères.")
      .optional(),
    description: z
      .string()
      .trim()
      .min(1, "La description ne peut pas être vide.")
      .max(2_000, "La description doit contenir au plus 2 000 caractères.")
      .optional(),
    avatarId: z.string().nullable().optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "Aucun champ à modifier." });

/** Avatar demandé : doit exister, appartenir à l'utilisateur, non rattaché. */
function resolveAvatarId(
  db: Database,
  userId: number,
  avatarId: string | null | undefined,
): { ok: true; value: string | null } | { ok: false } {
  if (avatarId === undefined || avatarId === null) return { ok: true, value: null };
  const attachment = findOwnedAttachment(db, userId, avatarId);
  if (attachment === undefined || attachment.message_id !== null) {
    return { ok: false };
  }
  return { ok: true, value: avatarId };
}

/**
 * Routes role play — personas (phase 08) : plusieurs personas par
 * utilisateur, un seul par défaut. La suppression du persona par défaut fait
 * passer le défaut à un autre (le plus récemment modifié) ; les discussions
 * qui l'utilisaient retombent sur le nouveau défaut (`persona_id` NULL).
 */
export async function registerPersonaRoutes(
  app: FastifyInstance,
  deps: { db: Database },
): Promise<void> {
  const { db } = deps;

  app.get("/api/rp/personas", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;
    return reply.send(listPersonas(db, userId));
  });

  app.post("/api/rp/personas", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }

    const avatar = resolveAvatarId(db, userId, parsed.data.avatarId);
    if (!avatar.ok) {
      return reply.code(400).send(AVATAR_INVALID);
    }

    const persona: PersonaDTO = createPersona(db, userId, {
      name: parsed.data.name,
      description: parsed.data.description,
      avatarId: avatar.value ?? undefined,
    });
    return reply.code(201).send(persona);
  });

  app.patch<{ Params: { id: string } }>("/api/rp/personas/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const owned = findPersona(db, userId, request.params.id);
    if (owned === undefined) {
      return reply.code(404).send(PERSONA_NOT_FOUND);
    }

    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }

    let avatarId: string | null | undefined;
    if (parsed.data.avatarId !== undefined) {
      const avatar = resolveAvatarId(db, userId, parsed.data.avatarId);
      if (!avatar.ok) {
        return reply.code(400).send(AVATAR_INVALID);
      }
      avatarId = avatar.value;
    }

    updatePersona(db, userId, request.params.id, {
      name: parsed.data.name,
      description: parsed.data.description,
      avatar_id: avatarId,
      isDefault: parsed.data.isDefault,
    });
    const row = findPersona(db, userId, request.params.id);
    if (row === undefined) {
      return reply.code(404).send(PERSONA_NOT_FOUND);
    }
    return reply.send(toPersonaDTO(row));
  });

  app.delete<{ Params: { id: string } }>("/api/rp/personas/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const owned = findPersona(db, userId, request.params.id);
    if (owned === undefined) {
      return reply.code(404).send(PERSONA_NOT_FOUND);
    }

    // L'avatar du persona ne part en cascade nulle part ailleurs : on retire
    // le fichier s'il n'est référencé par aucun autre personnage/persona.
    const avatarGone =
      owned.avatar_id !== null &&
      !isAvatarReferenced(db, owned.avatar_id, { personaId: request.params.id });
    const avatarPath = owned.avatar_id !== null ? attachmentPathById(db, owned.avatar_id) : undefined;

    deletePersona(db, userId, request.params.id);
    if (owned.avatar_id !== null && avatarGone) {
      deleteAttachmentById(db, owned.avatar_id);
      if (avatarPath !== undefined) deleteUploadFiles([avatarPath]);
    }
    return reply.send({ ok: true });
  });
}