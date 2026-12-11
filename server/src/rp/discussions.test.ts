import fs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CharacterDTO,
  ConversationDTO,
  ConversationDetailDTO,
  ContextUsage,
} from "@chat-local/shared";
import {
  buildEnv,
  createConversation,
  registerUser,
  sendMessage,
  teardown,
  uploadImage,
  type Env,
} from "../conversations/test-utils.js";
import { attachmentPathById } from "../db/attachments.js";

const envs: Env[] = [];

/** Environnement de test complet avec faux modèle (réponses + titre auto). */
async function newEnv(): Promise<Env> {
  const env = await buildEnv(
    { deltas: [{ content: "Réponse du modèle." }], plainText: "Titre auto" },
    "PROMPT GLOBAL DU CHAT",
  );
  envs.push(env);
  return env;
}

afterEach(async () => {
  while (envs.length > 0) {
    const env = envs.pop();
    if (env) await teardown(env);
  }
});

/** Crée un personnage via l'API. */
async function createCharacter(
  env: Env,
  sid: string,
  overrides: Record<string, unknown> = {},
): Promise<CharacterDTO> {
  const response = await env.app.inject({
    method: "POST",
    url: "/api/rp/characters",
    headers: { cookie: sid },
    payload: {
      name: "Aria",
      tagline: "Détective du futur.",
      description: "Détective lucide et bienveillante.",
      firstMessage: "Bonjour !",
      ...overrides,
    },
  });
  expect(response.statusCode).toBe(201);
  return response.json() as CharacterDTO;
}

/** Crée une discussion RP via l'API et renvoie son détail complet. */
async function createDiscussion(
  env: Env,
  sid: string,
  characterId: string,
): Promise<ConversationDetailDTO> {
  const response = await env.app.inject({
    method: "POST",
    url: `/api/rp/characters/${characterId}/discussions`,
    headers: { cookie: sid },
  });
  expect(response.statusCode).toBe(201);
  return response.json() as ConversationDetailDTO;
}

/** Crée un persona via l'API. */
async function createPersona(
  env: Env,
  sid: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const response = await env.app.inject({
    method: "POST",
    url: "/api/rp/personas",
    headers: { cookie: sid },
    payload: { name: "Mickael", description: "Développeur.", ...overrides },
  });
  expect(response.statusCode).toBe(201);
  return (response.json() as { id: string }).id;
}

/** Dernière requête streaming reçue par le faux modèle. */
function lastStreamRequest(env: Env): { role: string; content: unknown }[] {
  const streams = env.mock.requests.filter((request) => request.stream);
  return streams[streams.length - 1]?.messages ?? [];
}

function systemContentOf(env: Env): string {
  const messages = lastStreamRequest(env);
  const system = messages[0];
  expect(system?.role).toBe("system");
  return system?.content as string;
}

describe("POST /api/rp/characters/:id/discussions", () => {
  it("crée la discussion avec le premier message du personnage substitué", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const character = await createCharacter(env, sid, {
      firstMessage: "Salut {{user}}, moi c'est {{char}} !",
    });

    const detail = await createDiscussion(env, sid, character.id);

    expect(detail.conversation.id).toBeDefined();
    expect(detail.character?.id).toBe(character.id);
    expect(detail.persona).toBeNull(); // aucun persona : repli sur le nom d'utilisateur
    expect(detail.current_leaf_id).toBe(detail.messages[0].id);
    expect(detail.messages).toHaveLength(1);
    const first = detail.messages[0];
    expect(first.role).toBe("assistant");
    expect(first.parent_id).toBeNull();
    expect(first.status).toBe("complete");
    expect(first.content).toBe("Salut alice, moi c'est Aria !");
  });

  it("renvoie 404 pour le personnage d'un autre", async () => {
    const env = await newEnv();
    const alice = await registerUser(env.app, "alice");
    const bob = await registerUser(env.app, "bob");
    const character = await createCharacter(env, alice);

    const response = await env.app.inject({
      method: "POST",
      url: `/api/rp/characters/${character.id}/discussions`,
      headers: { cookie: bob },
    });
    expect(response.statusCode).toBe(404);
  });

  it("renvoie 401 sans session", async () => {
    const env = await newEnv();
    const response = await env.app.inject({
      method: "POST",
      url: "/api/rp/characters/quelconque/discussions",
    });
    expect(response.statusCode).toBe(401);
  });
});

describe("contexte envoyé au modèle sur une discussion RP", () => {
  it("assemble instructions + personnage + exemples + persona, sans le SYSTEM_PROMPT", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const character = await createCharacter(env, sid, {
      description: "Détective lucide.",
      exampleDialogs: "{{char}} : Bonjour {{user}} !",
      firstMessage: "Bonjour {{user}}.",
    });
    const detail = await createDiscussion(env, sid, character.id);

    const response = await sendMessage(env, sid, detail.conversation.id, "Salut !");
    expect(response.status).toBe(200);
    await response.text();

    const system = systemContentOf(env);
    // Instructions par défaut avec substitutions.
    expect(system).toContain("Incarn");
    expect(system).toContain("Aria");
    expect(system).toContain("alice");
    // Bloc personnage + description.
    expect(system).toContain("Personnage : Aria");
    expect(system).toContain("Détective lucide.");
    // Exemples de dialogues substitués.
    expect(system).toContain("Exemples de dialogues :");
    expect(system).toContain("Aria : Bonjour alice !");
    // Bloc utilisateur (nom d'utilisateur, pas de persona).
    expect(system).toContain("Utilisateur : alice");
    // Aucune variable restante, et pas le prompt global du chat.
    expect(system).not.toContain("{{");
    expect(system).not.toContain("PROMPT GLOBAL DU CHAT");
    // Le fil : premier message du personnage puis le message envoyé.
    const messages = lastStreamRequest(env);
    expect(messages[1]).toEqual({ role: "assistant", content: "Bonjour alice." });
    expect(messages[2]).toEqual({ role: "user", content: "Salut !" });
  });

  it("le premier message créé après un persona par défaut utilise son nom", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    await env.app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Mickael", description: "Développeur." },
    });
    const character = await createCharacter(env, sid, {
      firstMessage: "Enchanté {{user}}.",
    });

    const detail = await createDiscussion(env, sid, character.id);
    expect(detail.messages[0].content).toBe("Enchanté Mickael.");
    expect(detail.persona?.name).toBe("Mickael");
  });

  it("changer le persona de la discussion change le contexte", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    await createPersona(env, sid, { name: "Premier", description: "Un." });
    const invote = await createPersona(env, sid, {
      name: "Invité",
      description: "Simple curieux.",
    });
    const character = await createCharacter(env, sid);
    const detail = await createDiscussion(env, sid, character.id);

    const patch = await env.app.inject({
      method: "PATCH",
      url: `/api/conversations/${detail.conversation.id}`,
      headers: { cookie: sid },
      payload: { personaId: invote },
    });
    expect(patch.statusCode).toBe(200);

    const response = await sendMessage(env, sid, detail.conversation.id, "Coucou");
    expect(response.status).toBe(200);
    await response.text();
    const system = systemContentOf(env);
    expect(system).toContain("Utilisateur : Invité");
    expect(system).toContain("Simple curieux.");
    expect(system).not.toContain("Utilisateur : Premier");
  });

  it("personaId null revient au persona par défaut", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const defaut = await createPersona(env, sid, { name: "Defaut", description: "Par défaut." });
    const autre = await createPersona(env, sid, { name: "Autre", description: "Second." });
    const character = await createCharacter(env, sid);
    const detail = await createDiscussion(env, sid, character.id);

    await env.app.inject({
      method: "PATCH",
      url: `/api/conversations/${detail.conversation.id}`,
      headers: { cookie: sid },
      payload: { personaId: autre },
    });
    const retour = await env.app.inject({
      method: "PATCH",
      url: `/api/conversations/${detail.conversation.id}`,
      headers: { cookie: sid },
      payload: { personaId: null },
    });
    expect(retour.statusCode).toBe(200);

    const row = env.db
      .prepare("SELECT persona_id FROM conversations WHERE id = ?")
      .get(detail.conversation.id) as { persona_id: string | null };
    expect(row.persona_id).toBeNull();
    expect(defaut).toBeDefined();
  });

  it("refuse personaId sur une conversation du chat et un persona introuvable", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const persona = await createPersona(env, sid);
    const chat = await createConversation(env.app, sid);

    const surChat = await env.app.inject({
      method: "PATCH",
      url: `/api/conversations/${chat.id}`,
      headers: { cookie: sid },
      payload: { personaId: persona },
    });
    expect(surChat.statusCode).toBe(400);

    const character = await createCharacter(env, sid);
    const detail = await createDiscussion(env, sid, character.id);
    const inconnu = await env.app.inject({
      method: "PATCH",
      url: `/api/conversations/${detail.conversation.id}`,
      headers: { cookie: sid },
      payload: { personaId: "id-inexistant" },
    });
    expect(inconnu.statusCode).toBe(404);
  });
});

describe("liste du chat vs discussions RP", () => {
  it("exclut les discussions RP de la liste et de la recherche", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const chat = await createConversation(env.app, sid);
    const character = await createCharacter(env, sid, { firstMessage: "Premier message." });
    const rp = await createDiscussion(env, sid, character.id);
    await sendMessage(env, sid, rp.conversation.id, "MotsecretRP");

    const liste = await env.app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: sid },
    });
    expect(liste.statusCode).toBe(200);
    const conversations = liste.json() as ConversationDTO[];
    expect(conversations.map((item) => item.id)).toEqual([chat.id]);

    // La recherche trouve le contenu RP mais ne le renvoie pas dans le chat.
    const recherche = await env.app.inject({
      method: "GET",
      url: "/api/conversations?q=MotsecretRP",
      headers: { cookie: sid },
    });
    expect(recherche.statusCode).toBe(200);
    expect(recherche.json()).toEqual([]);
  });

  it("le détail d'une conversation RP inclut personnage et persona résolus", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const persona = await createPersona(env, sid, { name: "Moi", description: "Ma description." });
    const character = await createCharacter(env, sid);
    const rp = await createDiscussion(env, sid, character.id);

    const response = await env.app.inject({
      method: "GET",
      url: `/api/conversations/${rp.conversation.id}`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const detail = response.json() as ConversationDetailDTO;
    expect(detail.character?.id).toBe(character.id);
    expect(detail.persona?.id).toBe(persona);
  });
});

describe("historique par personnage", () => {
  it("ne liste que les discussions du personnage, les plus récentes d'abord", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const aria = await createCharacter(env, sid, { name: "Aria" });
    const bob = await createCharacter(env, sid, { name: "Bob" });
    const une = await createDiscussion(env, sid, aria.id);
    const deux = await createDiscussion(env, sid, aria.id);
    await createDiscussion(env, sid, bob.id);

    const response = await env.app.inject({
      method: "GET",
      url: `/api/rp/characters/${aria.id}/discussions`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const liste = response.json() as ConversationDTO[];
    expect(liste.map((item) => item.id)).toEqual([deux.conversation.id, une.conversation.id]);

    // 404 pour le personnage d'un autre.
    const dautre = await env.app.inject({
      method: "GET",
      url: `/api/rp/characters/${aria.id}/discussions`,
      headers: { cookie: await registerUser(env.app, "bob2") },
    });
    expect(dautre.statusCode).toBe(404);
  });
});

describe("fonctions du chat réutilisées sur une discussion RP", () => {
  it("la régénération envoie le contexte RP", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const character = await createCharacter(env, sid);
    const detail = await createDiscussion(env, sid, character.id);

    const envoi = await sendMessage(env, sid, detail.conversation.id, "Salut");
    expect(envoi.status).toBe(200);
    await envoi.text();

    // Identifier la dernière réponse assistant de la discussion.
    const assistant = env.db
      .prepare(
        `SELECT id FROM messages WHERE conversation_id = ? AND role = 'assistant'
         ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      )
      .get(detail.conversation.id) as { id: string };

    const regenere = await fetch(
      `${env.baseUrl}/api/messages/${assistant.id}/regenerate`,
      { method: "POST", headers: { cookie: sid } },
    );
    expect(regenere.status).toBe(200);
    await regenere.text();

    const system = systemContentOf(env);
    expect(system).toContain("Personnage : Aria");
    expect(system).not.toContain("PROMPT GLOBAL DU CHAT");
  });

  it("la jauge de contexte compte le contexte RP", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const character = await createCharacter(env, sid);
    const detail = await createDiscussion(env, sid, character.id);

    const response = await env.app.inject({
      method: "GET",
      url: `/api/conversations/${detail.conversation.id}/context`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const usage = response.json() as ContextUsage;
    expect(usage.limit).toBe(100_000);
    expect(usage.tokens).toBeGreaterThan(0);
  });
});

describe("suppression d'un personnage avec ses discussions", () => {
  it("emporte les discussions, messages et fichiers d'images", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const character = await createCharacter(env, sid);
    const detail = await createDiscussion(env, sid, character.id);

    // Image envoyée dans la discussion (fichier réel sur disque).
    const upload = await uploadImage(env, sid);
    expect(upload.status).toBe(201);
    const { id: imageId } = (await upload.json()) as { id: string };
    const envoi = await sendMessage(env, sid, detail.conversation.id, "Regarde ça", undefined, {
      attachmentIds: [imageId],
    });
    expect(envoi.status).toBe(200);
    await envoi.text();

    const imagePath = attachmentPathById(env.db, imageId);
    expect(imagePath).toBeDefined();
    expect(fs.existsSync(imagePath as string)).toBe(true);

    const supprimee = await env.app.inject({
      method: "DELETE",
      url: `/api/rp/characters/${character.id}`,
      headers: { cookie: sid },
    });
    expect(supprimee.statusCode).toBe(200);

    const conversation = env.db
      .prepare("SELECT id FROM conversations WHERE id = ?")
      .get(detail.conversation.id);
    expect(conversation).toBeUndefined();
    expect(fs.existsSync(imagePath as string)).toBe(false);
  });
});

describe("suppression du persona par défaut", () => {
  it("les discussions retombent sur le nouveau défaut", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    const defaut = await createPersona(env, sid, { name: "Defaut", description: "Un." });
    const second = await createPersona(env, sid, { name: "Second", description: "Deux." });
    const character = await createCharacter(env, sid, { firstMessage: "Salut {{user}}." });
    const detail = await createDiscussion(env, sid, character.id);
    expect(detail.persona?.id).toBe(defaut);

    await env.app.inject({
      method: "DELETE",
      url: `/api/rp/personas/${defaut}`,
      headers: { cookie: sid },
    });

    const apres = await env.app.inject({
      method: "GET",
      url: `/api/conversations/${detail.conversation.id}`,
      headers: { cookie: sid },
    });
    const detailApres = apres.json() as ConversationDetailDTO;
    expect(detailApres.persona?.id).toBe(second);

    // Le modèle voit désormais le nouveau persona.
    const envoi = await sendMessage(env, sid, detail.conversation.id, "Coucou");
    expect(envoi.status).toBe(200);
    await envoi.text();
    expect(systemContentOf(env)).toContain("Utilisateur : Second");
  });

  it("persona explicite supprimé : la discussion retombe sur le défaut", async () => {
    const env = await newEnv();
    const sid = await registerUser(env.app, "alice");
    await createPersona(env, sid, { name: "Defaut", description: "Un." });
    const choisie = await createPersona(env, sid, { name: "Choisie", description: "Deux." });
    const character = await createCharacter(env, sid);
    const detail = await createDiscussion(env, sid, character.id);
    await env.app.inject({
      method: "PATCH",
      url: `/api/conversations/${detail.conversation.id}`,
      headers: { cookie: sid },
      payload: { personaId: choisie },
    });

    await env.app.inject({
      method: "DELETE",
      url: `/api/rp/personas/${choisie}`,
      headers: { cookie: sid },
    });

    // La colonne repasse à NULL (SET NULL de la clé étrangère)…
    const row = env.db
      .prepare("SELECT persona_id FROM conversations WHERE id = ?")
      .get(detail.conversation.id) as { persona_id: string | null };
    expect(row.persona_id).toBeNull();
    // …et la résolution retombe sur le persona par défaut.
    const apres = await env.app.inject({
      method: "GET",
      url: `/api/conversations/${detail.conversation.id}`,
      headers: { cookie: sid },
    });
    const detailApres = apres.json() as ConversationDetailDTO;
    expect(detailApres.persona?.name).toBe("Defaut");
  });
});