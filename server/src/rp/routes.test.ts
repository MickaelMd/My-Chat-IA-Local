import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { OutgoingHttpHeaders } from "node:http";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import type { Database as DatabaseInstance } from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import type { CharacterDTO, PersonaDTO } from "@chat-local/shared";
import { registerAuthGuard } from "../auth/guard.js";
import { registerAuthRoutes } from "../auth/routes.js";
import { registerSettingsRoutes } from "../auth/settings.js";
import { migrate } from "../db/index.js";
import { insertAttachment, findAvailableAttachments } from "../db/attachments.js";
import { DEFAULT_RP_INSTRUCTIONS } from "../db/rp-settings.js";
import { registerCharacterRoutes } from "./characters.js";
import { registerInstructionRoutes } from "./instructions.js";
import { registerPersonaRoutes } from "./personas.js";

interface TestApp {
  app: FastifyInstance;
  db: DatabaseInstance;
  dataDir: string;
}

const openApps: TestApp[] = [];

async function buildApp(): Promise<TestApp> {
  const app = Fastify();
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  migrate(db);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat-local-rp-test-"));

  await app.register(cookie);
  registerAuthGuard(app, { db });
  await registerAuthRoutes(app, { db, allowRegister: true });
  await registerSettingsRoutes(app, { db, dataDir });
  await registerCharacterRoutes(app, { db });
  await registerPersonaRoutes(app, { db });
  await registerInstructionRoutes(app, { db });

  await app.ready();
  const env: TestApp = { app, db, dataDir };
  openApps.push(env);
  return env;
}

afterEach(async () => {
  while (openApps.length > 0) {
    const env = openApps.pop();
    if (!env) break;
    await env.app.close();
    env.db.close();
    fs.rmSync(env.dataDir, { recursive: true, force: true });
  }
});

function cookieOf(headers: OutgoingHttpHeaders): string {
  const header = headers["set-cookie"];
  const raw = Array.isArray(header) ? header[0] : header;
  if (raw === undefined) throw new Error("Aucun cookie set-cookie renvoyé");
  return String(raw).split(";")[0];
}

/** Crée un utilisateur connecté et renvoie son cookie de session. */
async function registerUser(app: FastifyInstance, username: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { username, password: "motdepasse123" },
  });
  expect(response.statusCode).toBe(201);
  return cookieOf(response.headers);
}

/** Corps minimal d'un personnage valide. */
function characterBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "Aria",
    tagline: "Détective du futur.",
    description: "Détective lucide et bienveillante.",
    firstMessage: "Bonjour ! Que puis-je faire pour toi ?",
    ...overrides,
  };
}

async function createCharacter(
  app: FastifyInstance,
  sid: string,
  overrides: Record<string, unknown> = {},
): Promise<CharacterDTO> {
  const response = await app.inject({
    method: "POST",
    url: "/api/rp/characters",
    headers: { cookie: sid },
    payload: characterBody(overrides),
  });
  expect(response.statusCode).toBe(201);
  return response.json() as CharacterDTO;
}

/** Insère une discussion RP + son premier message directement en base. */
function insertRpDiscussion(db: DatabaseInstance, userId: number, characterId: string): string {
  const conversationId = randomUUID();
  const messageId = randomUUID();
  const now = Date.now();
  // La conversation d'abord (feuille NULL), puis le message, puis on fixe la
  // feuille : `current_leaf_id` référence `messages`, l'inverse aussi.
  db.prepare(
    `INSERT INTO conversations (id, user_id, title, current_leaf_id, created_at, updated_at, character_id)
     VALUES (?, ?, NULL, NULL, ?, ?, ?)`,
  ).run(conversationId, userId, now, now, characterId);
  db.prepare(
    `INSERT INTO messages (id, conversation_id, parent_id, role, content, reasoning, status, created_at)
     VALUES (?, ?, NULL, 'assistant', 'Premier message.', NULL, 'complete', ?)`,
  ).run(messageId, conversationId, now);
  db.prepare("UPDATE conversations SET current_leaf_id = ? WHERE id = ?").run(
    messageId,
    conversationId,
  );
  return conversationId;
}

describe("POST /api/rp/characters", () => {
  it("crée un personnage avec tous ses champs", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const response = await app.inject({
      method: "POST",
      url: "/api/rp/characters",
      headers: { cookie: sid },
      payload: characterBody({ exampleDialogs: "Aria : Bonjour !\n{{user}} : Salut !" }),
    });
    expect(response.statusCode).toBe(201);
    const character = response.json() as CharacterDTO;
    expect(character.name).toBe("Aria");
    expect(character.tagline).toBe("Détective du futur.");
    expect(character.example_dialogs).toBe("Aria : Bonjour !\n{{user}} : Salut !");
    expect(character.first_message).toBe("Bonjour ! Que puis-je faire pour toi ?");
    expect(character.avatar_id).toBeNull();
    expect(character.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it("refuse les champs vides ou trop longs", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const invalids = [
      characterBody({ name: "" }),
      characterBody({ name: "a".repeat(101) }),
      characterBody({ tagline: "" }),
      characterBody({ tagline: "a".repeat(201) }),
      characterBody({ description: "" }),
      characterBody({ firstMessage: "" }),
      characterBody({ exampleDialogs: "a".repeat(5_001) }),
    ];
    for (const payload of invalids) {
      const response = await app.inject({
        method: "POST",
        url: "/api/rp/characters",
        headers: { cookie: sid },
        payload,
      });
      expect(response.statusCode).toBe(400);
    }
  });

  it("refuse un avatar introuvable ou déjà rattaché à un message", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");

    const inconnu = await app.inject({
      method: "POST",
      url: "/api/rp/characters",
      headers: { cookie: sid },
      payload: characterBody({ avatarId: randomUUID() }),
    });
    expect(inconnu.statusCode).toBe(400);

    // Image déjà rattachée à un message : impossible de la récupérer comme avatar.
    const attachment = insertAttachment(db, {
      userId: 1,
      filename: "photo.png",
      mime: "image/png",
      size: 10,
      path: path.join("x", "photo.png"),
    });
    const now = Date.now();
    const conversationId = randomUUID();
    const messageId = randomUUID();
    db.prepare(
      `INSERT INTO conversations (id, user_id, title, current_leaf_id, created_at, updated_at)
       VALUES (?, ?, NULL, NULL, ?, ?)`,
    ).run(conversationId, 1, now, now);
    db.prepare(
      `INSERT INTO messages (id, conversation_id, parent_id, role, content, reasoning, status, created_at)
       VALUES (?, ?, NULL, 'user', 'Coucou', NULL, 'complete', ?)`,
    ).run(messageId, conversationId, now);
    db.prepare("UPDATE attachments SET message_id = ? WHERE id = ?").run(
      messageId,
      attachment.id,
    );
    const dejaUtilisee = await app.inject({
      method: "POST",
      url: "/api/rp/characters",
      headers: { cookie: sid },
      payload: characterBody({ avatarId: attachment.id }),
    });
    expect(dejaUtilisee.statusCode).toBe(400);
  });

  it("refuse sans session", async () => {
    const { app } = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/rp/characters",
      payload: characterBody(),
    });
    expect(response.statusCode).toBe(401);
  });
});

describe("GET /api/rp/characters", () => {
  it("ne liste que ses personnages, les plus récents d'abord", async () => {
    const { app } = await buildApp();
    const alice = await registerUser(app, "alice");
    const bob = await registerUser(app, "bob");

    const premier = await createCharacter(app, alice, { name: "Premier" });
    const second = await createCharacter(app, alice, { name: "Second" });
    await createCharacter(app, bob, { name: "De Bob" });

    const response = await app.inject({
      method: "GET",
      url: "/api/rp/characters",
      headers: { cookie: alice },
    });
    expect(response.statusCode).toBe(200);
    const liste = response.json() as CharacterDTO[];
    expect(liste.map((character) => character.id)).toEqual([second.id, premier.id]);
  });
});

describe("PATCH /api/rp/characters/:id", () => {
  it("modifie les champs fournis et rafraîchit updated_at", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const character = await createCharacter(app, sid);

    const response = await app.inject({
      method: "PATCH",
      url: `/api/rp/characters/${character.id}`,
      headers: { cookie: sid },
      payload: { name: "Aria V2", exampleDialogs: "Nouveaux exemples." },
    });
    expect(response.statusCode).toBe(200);
    const modifie = response.json() as CharacterDTO;
    expect(modifie.name).toBe("Aria V2");
    expect(modifie.example_dialogs).toBe("Nouveaux exemples.");
    expect(modifie.tagline).toBe(character.tagline);
    expect(modifie.updated_at).toBeGreaterThanOrEqual(character.updated_at);
  });

  it("retire l'avatar avec avatarId null", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const userId = 1;
    const attachment = insertAttachment(db, {
      userId,
      filename: "avatar.png",
      mime: "image/png",
      size: 10,
      path: path.join("x", "avatar.png"),
    });
    const character = await createCharacter(app, sid, { avatarId: attachment.id });
    expect(character.avatar_id).toBe(attachment.id);

    const sansAvatar = await app.inject({
      method: "PATCH",
      url: `/api/rp/characters/${character.id}`,
      headers: { cookie: sid },
      payload: { avatarId: null },
    });
    expect(sansAvatar.statusCode).toBe(200);
    expect((sansAvatar.json() as CharacterDTO).avatar_id).toBeNull();
  });

  it("refuse un corps vide et renvoie 404 pour autrui", async () => {
    const { app } = await buildApp();
    const alice = await registerUser(app, "alice");
    const bob = await registerUser(app, "bob");
    const character = await createCharacter(app, alice);

    const vide = await app.inject({
      method: "PATCH",
      url: `/api/rp/characters/${character.id}`,
      headers: { cookie: alice },
      payload: {},
    });
    expect(vide.statusCode).toBe(400);

    const deBobby = await app.inject({
      method: "PATCH",
      url: `/api/rp/characters/${character.id}`,
      headers: { cookie: bob },
      payload: { name: "Piraté" },
    });
    expect(deBobby.statusCode).toBe(404);
  });
});

describe("DELETE /api/rp/characters/:id", () => {
  it("supprime le personnage et ses discussions en cascade", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const character = await createCharacter(app, sid);
    const discussion = insertRpDiscussion(db, 1, character.id);

    const response = await app.inject({
      method: "DELETE",
      url: `/api/rp/characters/${character.id}`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);

    const conversation = db
      .prepare("SELECT id FROM conversations WHERE id = ?")
      .get(discussion);
    expect(conversation).toBeUndefined();
    const message = db
      .prepare("SELECT id FROM messages WHERE conversation_id = ?")
      .all(discussion);
    expect(message).toHaveLength(0);
  });

  it("renvoie 404 pour le personnage d'un autre", async () => {
    const { app } = await buildApp();
    const alice = await registerUser(app, "alice");
    const bob = await registerUser(app, "bob");
    const character = await createCharacter(app, alice);

    const response = await app.inject({
      method: "DELETE",
      url: `/api/rp/characters/${character.id}`,
      headers: { cookie: bob },
    });
    expect(response.statusCode).toBe(404);
  });
});

describe("avatar en tant qu'avatar de personnage", () => {
  it("exclut l'avatar des images disponibles pour un message", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const userId = 1;
    const avatar = insertAttachment(db, {
      userId,
      filename: "avatar.png",
      mime: "image/png",
      size: 10,
      path: path.join("x", "avatar.png"),
    });
    await createCharacter(app, sid, { avatarId: avatar.id });

    // La garde SQL de `findAvailableAttachments` : l'avatar n'est plus
    // disponible comme image de message.
    expect(findAvailableAttachments(db, userId, [avatar.id])).toHaveLength(0);
  });
});

describe("personas", () => {
  it("le premier persona créé est par défaut, les suivants non", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");

    const premier = await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Mickael", description: "Développeur." },
    });
    expect(premier.statusCode).toBe(201);
    expect((premier.json() as PersonaDTO).is_default).toBe(true);

    const second = await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Invité", description: "Simple curieux." },
    });
    expect(second.statusCode).toBe(201);
    expect((second.json() as PersonaDTO).is_default).toBe(false);
  });

  it("la liste met le persona par défaut en tête", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Premier", description: "Un." },
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Second", description: "Deux." },
    });
    const secondId = (second.json() as PersonaDTO).id;

    await app.inject({
      method: "PATCH",
      url: `/api/rp/personas/${secondId}`,
      headers: { cookie: sid },
      payload: { isDefault: true },
    });

    const liste = await app.inject({
      method: "GET",
      url: "/api/rp/personas",
      headers: { cookie: sid },
    });
    expect(liste.statusCode).toBe(200);
    const personas = liste.json() as PersonaDTO[];
    expect(personas).toHaveLength(2);
    expect(personas[0].id).toBe(secondId);
    expect(personas[0].is_default).toBe(true);
    expect(personas[1].is_default).toBe(false);
  });

  it("définir un persona par défaut retire le défaut aux autres", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Premier", description: "Un." },
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Second", description: "Deux." },
    });

    await app.inject({
      method: "PATCH",
      url: `/api/rp/personas/${(second.json() as PersonaDTO).id}`,
      headers: { cookie: sid },
      payload: { isDefault: true },
    });

    const count = db
      .prepare("SELECT COUNT(*) AS count FROM personas WHERE is_default = 1")
      .get() as { count: number };
    expect(count.count).toBe(1);
  });

  it("supprimer le persona par défaut en promeut un autre", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const premier = await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Premier", description: "Un." },
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Second", description: "Deux." },
    });

    await app.inject({
      method: "DELETE",
      url: `/api/rp/personas/${(premier.json() as PersonaDTO).id}`,
      headers: { cookie: sid },
    });

    const reste = db
      .prepare("SELECT id, is_default FROM personas")
      .all() as { id: string; is_default: number }[];
    expect(reste).toHaveLength(1);
    expect(reste[0].id).toBe((second.json() as PersonaDTO).id);
    expect(reste[0].is_default).toBe(1);
  });

  it("refuse les champs vides et renvoie 404 pour autrui", async () => {
    const { app } = await buildApp();
    const alice = await registerUser(app, "alice");
    const bob = await registerUser(app, "bob");

    const vide = await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: alice },
      payload: { name: "", description: "Un." },
    });
    expect(vide.statusCode).toBe(400);

    const persona = await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: alice },
      payload: { name: "Mickael", description: "Développeur." },
    });
    const deBobby = await app.inject({
      method: "DELETE",
      url: `/api/rp/personas/${(persona.json() as PersonaDTO).id}`,
      headers: { cookie: bob },
    });
    expect(deBobby.statusCode).toBe(404);
  });
});

describe("instructions", () => {
  it("renvoie le texte par défaut tant que rien n'est enregistré", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const response = await app.inject({
      method: "GET",
      url: "/api/rp/instructions",
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ instructions: DEFAULT_RP_INSTRUCTIONS });
    expect(DEFAULT_RP_INSTRUCTIONS).toContain("{{char}}");
    expect(DEFAULT_RP_INSTRUCTIONS).toContain("{{user}}");
  });

  it("enregistre puis relit les instructions modifiées", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");

    const maj = await app.inject({
      method: "PUT",
      url: "/api/rp/instructions",
      headers: { cookie: sid },
      payload: { instructions: "Mes règles : {{char}} répond en vers." },
    });
    expect(maj.statusCode).toBe(200);

    const lu = await app.inject({
      method: "GET",
      url: "/api/rp/instructions",
      headers: { cookie: sid },
    });
    expect(lu.json()).toEqual({ instructions: "Mes règles : {{char}} répond en vers." });
  });

  it("refuse des instructions vides", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const response = await app.inject({
      method: "PUT",
      url: "/api/rp/instructions",
      headers: { cookie: sid },
      payload: { instructions: "   " },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe("suppression de compte", () => {
  it("emporte personnages, personas et instructions en cascade", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    await createCharacter(app, sid);
    await app.inject({
      method: "POST",
      url: "/api/rp/personas",
      headers: { cookie: sid },
      payload: { name: "Mickael", description: "Développeur." },
    });
    await app.inject({
      method: "PUT",
      url: "/api/rp/instructions",
      headers: { cookie: sid },
      payload: { instructions: "Règles maison." },
    });

    const supprimee = await app.inject({
      method: "DELETE",
      url: "/api/settings/account",
      headers: { cookie: sid },
      payload: { password: "motdepasse123" },
    });
    expect(supprimee.statusCode).toBe(200);

    expect(db.prepare("SELECT COUNT(*) AS c FROM characters").get()).toEqual({ c: 0 });
    expect(db.prepare("SELECT COUNT(*) AS c FROM personas").get()).toEqual({ c: 0 });
    expect(db.prepare("SELECT COUNT(*) AS c FROM rp_settings").get()).toEqual({ c: 0 });
  });
});