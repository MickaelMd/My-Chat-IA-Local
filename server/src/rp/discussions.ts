import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import type { ConversationDetailDTO } from "@chat-local/shared";
import { currentUser } from "../conversations/routes.js";
import {
  createRpConversation,
  findConversation,
  listCharacterDiscussions,
  listMessages,
  toConversationDTO,
} from "../db/conversations.js";
import { findCharacter, toCharacterDTO } from "../db/characters.js";
import { findDefaultPersona, toPersonaDTO } from "../db/personas.js";
import { insertMessage, setConversationLeaf } from "../db/messages.js";
import {
  resolveRpPersona,
  substituteRpVariables,
} from "./context.js";

/**
 * Routes role play — discussions (phase 09) : une discussion est une
 * conversation avec `character_id` renseigné. Création avec le premier message
 * du personnage (assistant racine, `{{char}}`/`{{user}}` déjà remplacés) et
 * historique par personnage. Tous les endpoints de messages existants
 * (envoi, régénération, branches…) s'appliquent tels quels.
 */
export async function registerDiscussionRoutes(
  app: FastifyInstance,
  deps: { db: Database },
): Promise<void> {
  const { db } = deps;

  // Nouvelle discussion : conversation RP + premier message du personnage.
  app.post<{ Params: { id: string } }>(
    "/api/rp/characters/:id/discussions",
    async (request, reply) => {
      const userId = currentUser(reply, request.user?.id);
      if (userId === null) return;

      const character = findCharacter(db, userId, request.params.id);
      if (character === undefined) {
        return reply.code(404).send({ error: "Personnage introuvable." });
      }

      // Persona résolu à la création (celui de la discussion est NULL → défaut,
      // sinon nom d'utilisateur) : sert aux substitutions du premier message.
      const persona = resolveRpPersona(db, userId, null);
      const conversation = createRpConversation(db, userId, character.id);
      const firstMessage = insertMessage(db, {
        conversationId: conversation.id,
        parentId: null,
        role: "assistant",
        content: substituteRpVariables(
          character.first_message,
          character.name,
          persona.name,
        ),
        status: "complete",
      });
      setConversationLeaf(db, conversation.id, firstMessage.id);

      // Détail complet, comme `GET /api/conversations/:id` : le client ouvre
      // directement la discussion avec son personnage et son persona.
      const row = findConversation(db, userId, conversation.id);
      if (row === undefined) {
        return reply.code(500).send({ error: "Discussion introuvable après création." });
      }
      const personaRow = findDefaultPersona(db, userId);
      const detail: ConversationDetailDTO = {
        conversation: toConversationDTO(row),
        current_leaf_id: row.current_leaf_id,
        messages: listMessages(db, row.id),
        character: toCharacterDTO(character),
        persona: personaRow === undefined ? null : toPersonaDTO(personaRow),
        // Nouvelle discussion : aucun persona choisi explicitement (« par défaut »).
        persona_id: null,
      };
      return reply.code(201).send(detail);
    },
  );

  // Historique des discussions d'un personnage, les plus récentes d'abord.
  app.get<{ Params: { id: string } }>(
    "/api/rp/characters/:id/discussions",
    async (request, reply) => {
      const userId = currentUser(reply, request.user?.id);
      if (userId === null) return;

      const character = findCharacter(db, userId, request.params.id);
      if (character === undefined) {
        return reply.code(404).send({ error: "Personnage introuvable." });
      }
      return reply.send(listCharacterDiscussions(db, userId, character.id));
    },
  );
}