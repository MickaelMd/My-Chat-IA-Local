import type { Database } from "better-sqlite3";
import { findCharacter, type CharacterRow } from "../db/characters.js";
import { findDefaultPersona, findPersona, type PersonaRow } from "../db/personas.js";
import { getRpInstructions } from "../db/rp-settings.js";
import { findUserById } from "../db/users.js";

/** Persona résolu pour le contexte : nom + description envoyés au modèle. */
export interface RpPersona {
  name: string;
  description: string;
}

/**
 * Remplace les variables `{{char}}` (nom du personnage) et `{{user}}` (nom du
 * persona) dans un texte libre (instructions, exemples de dialogues, premier
 * message du personnage).
 */
export function substituteRpVariables(text: string, charName: string, userName: string): string {
  return text.replaceAll("{{char}}", charName).replaceAll("{{user}}", userName);
}

/**
 * Résout le persona d'une discussion RP : le persona de la conversation, sinon
 * le persona par défaut de l'utilisateur, sinon le nom d'utilisateur avec une
 * description vide (repli final — voir AGENTS.md).
 */
export function resolveRpPersona(
  db: Database,
  userId: number,
  personaId: string | null,
): RpPersona {
  const row: PersonaRow | undefined =
    (personaId !== null ? findPersona(db, userId, personaId) : undefined) ??
    findDefaultPersona(db, userId);
  if (row !== undefined) {
    return { name: row.name, description: row.description };
  }
  const user = findUserById(db, userId);
  return { name: user?.username ?? "Utilisateur", description: "" };
}

/**
 * Assemble le message système unique du role play :
 * 1. les instructions globales (enregistrées ou texte par défaut) ;
 * 2. un bloc « Personnage : <nom> » avec sa description ;
 * 3. les exemples de dialogues s'ils sont renseignés ;
 * 4. un bloc « Utilisateur : <nom> » avec sa description (si description).
 * `{{char}}`/`{{user}}` sont remplacés partout. Le `SYSTEM_PROMPT` global ne
 * s'y applique pas.
 */
export function buildRpSystemPrompt(
  character: CharacterRow,
  persona: RpPersona,
  instructions: string,
): string {
  const charName = character.name;
  const userName = persona.name;
  const parts: string[] = [
    substituteRpVariables(instructions, charName, userName),
    `Personnage : ${charName}\n${character.description}`,
  ];
  if (character.example_dialogs.trim() !== "") {
    parts.push(
      `Exemples de dialogues :\n${substituteRpVariables(character.example_dialogs, charName, userName)}`,
    );
  }
  const userBlock =
    persona.description === ""
      ? `Utilisateur : ${userName}`
      : `Utilisateur : ${userName}\n${persona.description}`;
  parts.push(userBlock);
  return parts.join("\n\n");
}

/**
 * Prompt système effectif d'une conversation : le texte RP assemblé si la
 * conversation a un personnage (instructions + personnage + exemples +
 * persona, variables remplacées), sinon le `fallback` (prompt global du mode
 * chat). Renvoyé tel quel quand la conversation ou le personnage est introuvable
 * (la cascade SQL ne devrait jamais arriver là).
 */
export function systemPromptForConversation(
  db: Database,
  conversationId: string,
  fallback: string,
): string {
  const conversation = db
    .prepare("SELECT user_id, character_id, persona_id FROM conversations WHERE id = ?")
    .get(conversationId) as
    | { user_id: number; character_id: string | null; persona_id: string | null }
    | undefined;
  if (conversation === undefined || conversation.character_id === null) return fallback;
  const character = findCharacter(db, conversation.user_id, conversation.character_id);
  if (character === undefined) return fallback;
  const persona = resolveRpPersona(db, conversation.user_id, conversation.persona_id);
  const instructions = getRpInstructions(db, conversation.user_id);
  return buildRpSystemPrompt(character, persona, instructions);
}