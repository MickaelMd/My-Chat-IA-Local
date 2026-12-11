import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError, CharacterDTO } from "@chat-local/shared";
import { currentUser } from "../conversations/routes.js";
import {
  conversationIdsForCharacter,
  createCharacter,
  deleteCharacter,
  findCharacter,
  isAvatarReferenced,
  listCharacters,
  toCharacterDTO,
  updateCharacter,
} from "../db/characters.js";
import {
  attachmentPathById,
  attachmentPathsForConversation,
  deleteAttachmentById,
  findOwnedAttachment,
} from "../db/attachments.js";
import { deleteUploadFiles } from "../uploads/files.js";

const CHARACTER_NOT_FOUND: ApiError = { error: "Personnage introuvable." };
const AVATAR_INVALID: ApiError = { error: "Avatar introuvable ou déjà utilisé." };

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Le nom ne peut pas être vide.")
    .max(100, "Le nom doit contenir au plus 100 caractères."),
  tagline: z
    .string()
    .trim()
    .min(1, "La phrase d'accroche ne peut pas être vide.")
    .max(200, "La phrase d'accroche doit contenir au plus 200 caractères."),
  description: z
    .string()
    .trim()
    .min(1, "La description ne peut pas être vide.")
    .max(10_000, "La description doit contenir au plus 10 000 caractères."),
  exampleDialogs: z
    .string()
    .max(5_000, "Les exemples de dialogues doivent contenir au plus 5 000 caractères.")
    .optional(),
  firstMessage: z
    .string()
    .trim()
    .min(1, "Le premier message ne peut pas être vide.")
    .max(10_000, "Le premier message doit contenir au plus 10 000 caractères."),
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
    tagline: z
      .string()
      .trim()
      .min(1, "La phrase d'accroche ne peut pas être vide.")
      .max(200, "La phrase d'accroche doit contenir au plus 200 caractères.")
      .optional(),
    description: z
      .string()
      .trim()
      .min(1, "La description ne peut pas être vide.")
      .max(10_000, "La description doit contenir au plus 10 000 caractères.")
      .optional(),
    exampleDialogs: z
      .string()
      .max(5_000, "Les exemples de dialogues doivent contenir au plus 5 000 caractères.")
      .optional(),
    firstMessage: z
      .string()
      .trim()
      .min(1, "Le premier message ne peut pas être vide.")
      .max(10_000, "Le premier message doit contenir au plus 10 000 caractères.")
      .optional(),
    avatarId: z.string().nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "Aucun champ à modifier." });

/**
 * Avatar demandé par le corps de création/modification : il doit exister,
 * appartenir à l'utilisateur et ne pas être rattaché à un message (il serait
 * alors déjà utilisé). `undefined` = pas d'avatar demandé ; `null` (mise à
 * jour seulement) = retirer l'avatar.
 */
function resolveAvatarId(
  db: Database,
  userId: number,
  avatarId: string | null | undefined,
): { ok: true; value: string | null } | { ok: false } {
  if (avatarId === undefined) return { ok: true, value: null };
  if (avatarId === null) return { ok: true, value: null };
  const attachment = findOwnedAttachment(db, userId, avatarId);
  if (attachment === undefined || attachment.message_id !== null) {
    return { ok: false };
  }
  return { ok: true, value: avatarId };
}

/**
 * Routes role play — personnages (phase 08), protégées par le hook
 * d'authentification comme tout `/api/*`. La suppression d'un personnage
 * emporte ses discussions en cascade SQL ; les fichiers des images (messages
 * des discussions + avatar plus référencé) sont retirés du disque.
 */
export async function registerCharacterRoutes(
  app: FastifyInstance,
  deps: { db: Database },
): Promise<void> {
  const { db } = deps;

  app.get("/api/rp/characters", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;
    return reply.send(listCharacters(db, userId));
  });

  app.post("/api/rp/characters", async (request, reply) => {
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

    const character: CharacterDTO = createCharacter(db, userId, {
      name: parsed.data.name,
      tagline: parsed.data.tagline,
      description: parsed.data.description,
      exampleDialogs: parsed.data.exampleDialogs ?? "",
      firstMessage: parsed.data.firstMessage,
      avatarId: avatar.value ?? undefined,
    });
    return reply.code(201).send(character);
  });

  app.patch<{ Params: { id: string } }>("/api/rp/characters/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const owned = findCharacter(db, userId, request.params.id);
    if (owned === undefined) {
      return reply.code(404).send(CHARACTER_NOT_FOUND);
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

    updateCharacter(db, userId, request.params.id, {
      name: parsed.data.name,
      tagline: parsed.data.tagline,
      description: parsed.data.description,
      example_dialogs: parsed.data.exampleDialogs,
      first_message: parsed.data.firstMessage,
      avatar_id: avatarId,
    });
    const row = findCharacter(db, userId, request.params.id);
    if (row === undefined) {
      return reply.code(404).send(CHARACTER_NOT_FOUND);
    }
    return reply.send(toCharacterDTO(row));
  });

  app.delete<{ Params: { id: string } }>("/api/rp/characters/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const owned = findCharacter(db, userId, request.params.id);
    if (owned === undefined) {
      return reply.code(404).send(CHARACTER_NOT_FOUND);
    }

    // Fichiers d'images d'abord : images des discussions (la cascade SQLite
    // suivra), puis l'avatar s'il n'est plus référencé ailleurs.
    const filePaths = conversationIdsForCharacter(db, request.params.id).flatMap((id) =>
      attachmentPathsForConversation(db, id),
    );
    const avatarGone =
      owned.avatar_id !== null &&
      !isAvatarReferenced(db, owned.avatar_id, { characterId: request.params.id });
    if (owned.avatar_id !== null && avatarGone) {
      const path = attachmentPathById(db, owned.avatar_id);
      if (path !== undefined) filePaths.push(path);
    }

    deleteCharacter(db, userId, request.params.id);
    if (owned.avatar_id !== null && avatarGone) {
      deleteAttachmentById(db, owned.avatar_id);
    }
    deleteUploadFiles(filePaths);
    return reply.send({ ok: true });
  });
}