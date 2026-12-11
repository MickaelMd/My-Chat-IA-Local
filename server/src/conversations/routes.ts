import type { FastifyInstance, FastifyReply } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type {
  ApiError,
  ConversationDetailDTO,
} from "@chat-local/shared";
import { UNAUTHORIZED } from "../auth/guard.js";
import {
  createConversation,
  deleteConversation,
  findConversation,
  listConversations,
  listMessages,
  renameConversation,
  searchConversations,
  setConversationPersona,
  toConversationDTO,
} from "../db/conversations.js";
import { findCharacter, toCharacterDTO } from "../db/characters.js";
import { findDefaultPersona, findPersona, toPersonaDTO } from "../db/personas.js";
import { attachmentPathsForConversation } from "../db/attachments.js";
import { deleteUploadFiles } from "../uploads/files.js";
import { contextUsage } from "./stream.js";
import { systemPromptForConversation } from "../rp/context.js";

const CONVERSATION_NOT_FOUND: ApiError = { error: "Conversation introuvable." };
export { CONVERSATION_NOT_FOUND };

const MESSAGE_NOT_FOUND: ApiError = { error: "Message introuvable." };
export { MESSAGE_NOT_FOUND };

const PERSONA_NOT_FOUND: ApiError = { error: "Persona introuvable." };

const patchSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Le titre ne peut pas être vide.")
      .max(200, "Le titre doit contenir au plus 200 caractères."),
    /** Discussion RP uniquement : changer le persona (`null` = persona par défaut). */
    personaId: z.string().nullable(),
  })
  .partial()
  .refine((body) => body.title !== undefined || body.personaId !== undefined, {
    message: "Aucun champ à modifier.",
  });

/** Terme de recherche optionnel de la liste des conversations (`?q=`). */
const listQuerySchema = z.object({
  q: z.string().trim().max(100, "La recherche doit contenir au plus 100 caractères.").optional(),
});

/** Utilisateur connecté garanti par le hook d'authentification ; sinon 401. */
export function currentUser(reply: FastifyReply, userId: number | undefined): number | null {
  if (userId === undefined) {
    void reply.code(401).send(UNAUTHORIZED);
    return null;
  }
  return userId;
}

export interface ConversationRoutesDeps {
  db: Database;
  /** Prompt système configuré : inclus dans l'estimation de la jauge de contexte. */
  systemPrompt: string;
}

export async function registerConversationRoutes(
  app: FastifyInstance,
  deps: ConversationRoutesDeps,
): Promise<void> {
  const { db, systemPrompt } = deps;

  app.get<{ Querystring: { q?: string } }>("/api/conversations", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;
    const parsed = listQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      const error: ApiError = { error: parsed.error.issues[0].message };
      return reply.code(400).send(error);
    }
    // `?q=` : recherche dans les titres et le contenu des messages ; sinon liste complète.
    const query = parsed.data.q;
    if (query !== undefined && query.length > 0) {
      return searchConversations(db, userId, query);
    }
    return listConversations(db, userId);
  });

  app.post("/api/conversations", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;
    const conversation = createConversation(db, userId);
    return reply.code(201).send(conversation);
  });

  app.patch<{ Params: { id: string } }>("/api/conversations/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const parsed = patchSchema.safeParse(request.body);
    if (!parsed.success) {
      const error: ApiError = { error: parsed.error.issues[0].message };
      return reply.code(400).send(error);
    }

    const owned = findConversation(db, userId, request.params.id);
    if (!owned) {
      return reply.code(404).send(CONVERSATION_NOT_FOUND);
    }

    // Changer le persona d'une discussion RP : réservé aux conversations avec
    // un personnage ; `null` revient au persona par défaut.
    if (parsed.data.personaId !== undefined) {
      if (owned.character_id === null) {
        const error: ApiError = {
          error: "Cette conversation n'est pas une discussion de role play.",
        };
        return reply.code(400).send(error);
      }
      if (
        parsed.data.personaId !== null &&
        findPersona(db, userId, parsed.data.personaId) === undefined
      ) {
        return reply.code(404).send(PERSONA_NOT_FOUND);
      }
      setConversationPersona(db, userId, request.params.id, parsed.data.personaId);
    }

    if (parsed.data.title !== undefined) {
      renameConversation(db, userId, request.params.id, parsed.data.title);
    }

    const row = findConversation(db, userId, request.params.id);
    if (!row) {
      return reply.code(404).send(CONVERSATION_NOT_FOUND);
    }
    return reply.send(toConversationDTO(row));
  });

  app.delete<{ Params: { id: string } }>("/api/conversations/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    // Vérification de la propriété d'abord : on ne touche qu'aux siens.
    const owned = findConversation(db, userId, request.params.id);
    if (!owned) {
      return reply.code(404).send(CONVERSATION_NOT_FOUND);
    }
    // Les fichiers des images jointes partent avant la cascade SQLite.
    deleteUploadFiles(attachmentPathsForConversation(db, request.params.id));
    deleteConversation(db, userId, request.params.id);
    return reply.send({ ok: true });
  });

  app.get<{ Params: { id: string } }>("/api/conversations/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const row = findConversation(db, userId, request.params.id);
    if (!row) {
      return reply.code(404).send(CONVERSATION_NOT_FOUND);
    }
    // Discussion RP : le personnage et le persona résolu (celui de la
    // conversation, sinon le défaut) accompagnent le détail — le client a
    // ainsi le nom et l'avatar pour les bulles et le sélecteur.
    const characterRow =
      row.character_id === null
        ? undefined
        : findCharacter(db, userId, row.character_id);
    const personaRow =
      row.persona_id === null
        ? findDefaultPersona(db, userId)
        : (findPersona(db, userId, row.persona_id) ?? findDefaultPersona(db, userId));
    const detail: ConversationDetailDTO = {
      conversation: toConversationDTO(row),
      current_leaf_id: row.current_leaf_id,
      messages: listMessages(db, row.id),
      character: characterRow === undefined ? null : toCharacterDTO(characterRow),
      persona: personaRow === undefined ? null : toPersonaDTO(personaRow),
      // Persona explicitement choisi (`null` = « par défaut ») : le sélecteur
      // l'affiche par son nom même s'il s'agit du persona par défaut.
      persona_id: row.persona_id,
    };
    return reply.send(detail);
  });

  // Jauge de contexte : tokens estimés du contexte envoyé au modèle pour la
  // feuille courante (prompt système effectif — global ou RP — + chemin
  // jusqu'à la racine, troncature comprise, exactement ce qui serait envoyé).
  app.get<{ Params: { id: string } }>("/api/conversations/:id/context", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const row = findConversation(db, userId, request.params.id);
    if (!row) {
      return reply.code(404).send(CONVERSATION_NOT_FOUND);
    }
    const effective = systemPromptForConversation(db, row.id, systemPrompt);
    return reply.send(contextUsage(db, row.current_leaf_id, effective));
  });
}