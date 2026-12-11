import { randomUUID } from "node:crypto";
import type { OutgoingHttpHeaders } from "node:http";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import type { Database as DatabaseInstance } from "better-sqlite3";
import { describe, expect, it } from "vitest";
import type { ConversationDTO, ConversationDetailDTO, ContextUsage } from "@chat-local/shared";
import { registerAuthGuard } from "../auth/guard.js";
import { registerAuthRoutes } from "../auth/routes.js";
import { registerConversationRoutes } from "./routes.js";
import { migrate } from "../db/index.js";

interface TestApp {
  app: FastifyInstance;
  db: DatabaseInstance;
}

async function buildApp(systemPrompt = ""): Promise<TestApp> {
  const app = Fastify();
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  migrate(db);

  await app.register(cookie);
  registerAuthGuard(app, { db });
  await registerAuthRoutes(app, { db, allowRegister: true });
  await registerConversationRoutes(app, { db, systemPrompt });

  await app.ready();
  return { app, db };
}

function setCookieHeaders(headers: OutgoingHttpHeaders): string[] {
  const header = headers["set-cookie"];
  if (header === undefined) return [];
  if (Array.isArray(header)) return header.map(String);
  return [String(header)];
}

function cookieOf(headers: OutgoingHttpHeaders): string {
  const [raw] = setCookieHeaders(headers);
  if (!raw) throw new Error("Aucun cookie set-cookie renvoyé");
  return raw.split(";")[0];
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

async function createConversation(
  app: FastifyInstance,
  sid: string,
): Promise<ConversationDTO> {
  const response = await app.inject({
    method: "POST",
    url: "/api/conversations",
    headers: { cookie: sid },
  });
  expect(response.statusCode).toBe(201);
  return response.json() as ConversationDTO;
}

describe("POST /api/conversations", () => {
  it("crée une conversation vide et renvoie son identifiant", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);
    expect(conversation.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(conversation.title).toBeNull();
    await app.close();
  });

  it("refuse sans cookie de session", async () => {
    const { app } = await buildApp();
    const response = await app.inject({ method: "POST", url: "/api/conversations" });
    expect(response.statusCode).toBe(401);
    await app.close();
  });
});

describe("GET /api/conversations", () => {
  it("ne liste que ses propres conversations, les plus récentes d'abord", async () => {
    const { app, db } = await buildApp();
    const alice = await registerUser(app, "alice");
    const bob = await registerUser(app, "bob");

    const a1 = await createConversation(app, alice);
    const b1 = await createConversation(app, bob);
    const a2 = await createConversation(app, alice);

    // On force des horodatages distincts pour tester l'ordre.
    db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(1000, a1.id);
    db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(2000, a2.id);

    const response = await app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: alice },
    });
    expect(response.statusCode).toBe(200);
    const list = response.json() as ConversationDTO[];
    expect(list.map((item) => item.id)).toEqual([a2.id, a1.id]);
    expect(list.some((item) => item.id === b1.id)).toBe(false);
    await app.close();
  });

  it("renvoie une liste vide pour un nouveau compte", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const response = await app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
    await app.close();
  });
});

/** Insère un message directement en base (pour tester la recherche). Renvoie son identifiant. */
function insertMessage(
  db: DatabaseInstance,
  conversationId: string,
  content: string,
): string {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO messages (id, conversation_id, parent_id, role, content, reasoning, status, created_at)
     VALUES (?, ?, NULL, 'user', ?, NULL, 'complete', ?)`,
  ).run(id, conversationId, content, Date.now());
  return id;
}

describe("GET /api/conversations?q=", () => {
  it("retrouve une conversation par son titre (insensible à la casse)", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const a1 = await createConversation(app, sid);
    await createConversation(app, sid);
    const renamed = await app.inject({
      method: "PATCH",
      url: `/api/conversations/${a1.id}`,
      headers: { cookie: sid },
      payload: { title: "Recette de tarte aux pommes" },
    });
    expect(renamed.statusCode).toBe(200);

    const response = await app.inject({
      method: "GET",
      url: "/api/conversations?q=TARTE",
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const list = response.json() as ConversationDTO[];
    expect(list.map((item) => item.id)).toEqual([a1.id]);
    await app.close();
  });

  it("retrouve une conversation par le contenu d'un de ses messages", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const withMatch = await createConversation(app, sid);
    const withoutMatch = await createConversation(app, sid);
    insertMessage(db, withMatch.id, "Explique-moi l'architecture d'un serveur Fastify.");
    insertMessage(db, withoutMatch.id, "Parle-moi de la cuisine italienne.");

    const response = await app.inject({
      method: "GET",
      url: "/api/conversations?q=fastify",
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const list = response.json() as ConversationDTO[];
    expect(list.map((item) => item.id)).toEqual([withMatch.id]);
    await app.close();
  });

  it("ne renvoie que ses propres conversations", async () => {
    const { app, db } = await buildApp();
    const alice = await registerUser(app, "alice");
    const bob = await registerUser(app, "bob");
    const a1 = await createConversation(app, alice);
    const b1 = await createConversation(app, bob);
    insertMessage(db, b1.id, "secret familial sur Fastify");

    const response = await app.inject({
      method: "GET",
      url: "/api/conversations?q=familial",
      headers: { cookie: alice },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
    expect(a1.id).toBeTruthy();
    await app.close();
  });

  it("traite % et _ comme des caractères littéraux", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const literal = await createConversation(app, sid);
    const wildcard = await createConversation(app, sid);
    insertMessage(db, literal.id, "ratio 50% de cacao");
    insertMessage(db, wildcard.id, "ratio 50 pour cent de cacao");

    const response = await app.inject({
      method: "GET",
      url: `/api/conversations?q=${encodeURIComponent("50%")}`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const list = response.json() as ConversationDTO[];
    expect(list.map((item) => item.id)).toEqual([literal.id]);
    expect(wildcard.id).toBeTruthy();
    await app.close();
  });

  it("renvoie une liste vide si rien ne correspond", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    await createConversation(app, sid);
    const response = await app.inject({
      method: "GET",
      url: "/api/conversations?q=introuvable-xyz",
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
    await app.close();
  });

  it("refuse un terme de recherche trop long", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const response = await app.inject({
      method: "GET",
      url: `/api/conversations?q=${"a".repeat(101)}`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

describe("PATCH /api/conversations/:id", () => {
  it("renomme la conversation", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);

    const response = await app.inject({
      method: "PATCH",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: sid },
      payload: { title: "Mon projet" },
    });
    expect(response.statusCode).toBe(200);
    expect((response.json() as ConversationDTO).title).toBe("Mon projet");
    await app.close();
  });

  it("refuse un titre vide ou trop long", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);

    const vide = await app.inject({
      method: "PATCH",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: sid },
      payload: { title: "   " },
    });
    expect(vide.statusCode).toBe(400);
    expect((vide.json() as { error: string }).error).toContain("vide");

    const long = await app.inject({
      method: "PATCH",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: sid },
      payload: { title: "x".repeat(201) },
    });
    expect(long.statusCode).toBe(400);
    expect((long.json() as { error: string }).error).toContain("200 caractères");
    await app.close();
  });

  it("renvoie 404 sur une conversation inexistante", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const response = await app.inject({
      method: "PATCH",
      url: "/api/conversations/inexistant",
      headers: { cookie: sid },
      payload: { title: "X" },
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });
});

describe("DELETE /api/conversations/:id", () => {
  it("supprime la conversation et ses messages", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);
    db.prepare(
      `INSERT INTO messages (id, conversation_id, parent_id, role, content, status, created_at)
       VALUES (?, ?, NULL, 'user', 'bonjour', 'complete', ?)`,
    ).run("msg-1", conversation.id, Date.now());

    const response = await app.inject({
      method: "DELETE",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);

    const restant = db
      .prepare("SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ?")
      .get(conversation.id) as { n: number };
    expect(restant.n).toBe(0);

    const apres = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: sid },
    });
    expect(apres.statusCode).toBe(404);
    await app.close();
  });
});

describe("GET /api/conversations/:id", () => {
  it("renvoie la conversation avec tous ses messages dans l'ordre", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);

    const inserer = db.prepare(
      `INSERT INTO messages (id, conversation_id, parent_id, role, content, reasoning, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    inserer.run("m1", conversation.id, null, "user", "salut", null, "complete", 100);
    inserer.run("m2", conversation.id, "m1", "assistant", "bonjour !", null, "complete", 200);
    inserer.run("m3", conversation.id, "m2", "user", " Comment ça va ?", null, "complete", 300);

    const response = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const detail = response.json() as ConversationDetailDTO;
    expect(detail.conversation.id).toBe(conversation.id);
    expect(detail.messages.map((message) => message.id)).toEqual(["m1", "m2", "m3"]);
    expect(detail.messages[1].parent_id).toBe("m1");
    // Aucun persona choisi explicitement : `persona_id` brut reste `null`.
    expect(detail.persona_id).toBeNull();
    await app.close();
  });

  it("renvoie le persona_id brut même quand le persona choisi est le persona par défaut", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);

    // Persona « par défaut » explicitement choisi sur la discussion : le bug
    // d'affichage venait de là — le sélecteur doit afficher le nom du persona,
    // pas « par défaut », donc `persona_id` doit exposer l'identifiant brut.
    db.prepare(
      `INSERT INTO personas (id, user_id, name, description, is_default, created_at, updated_at)
       VALUES ('p1', (SELECT id FROM users WHERE username = 'alice'), 'Nya', '', 1, 100, 100)`,
    ).run();
    db.prepare("UPDATE conversations SET persona_id = 'p1' WHERE id = ?").run(conversation.id);

    const response = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const detail = response.json() as ConversationDetailDTO;
    expect(detail.persona_id).toBe("p1");
    expect(detail.persona?.id).toBe("p1");
    expect(detail.persona?.is_default).toBe(true);
    await app.close();
  });

  it("renvoie 404 pour une conversation inexistante", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const response = await app.inject({
      method: "GET",
      url: "/api/conversations/inexistant",
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(404);
    expect((response.json() as { error: string }).error).toBe("Conversation introuvable.");
    await app.close();
  });
});

describe("isolation entre utilisateurs", () => {
  it("un autre utilisateur reçoit 404 et ne voit pas la conversation", async () => {
    const { app } = await buildApp();
    const alice = await registerUser(app, "alice");
    const bob = await registerUser(app, "bob");
    const conversation = await createConversation(app, alice);

    const lecture = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: bob },
    });
    expect(lecture.statusCode).toBe(404);

    const renommage = await app.inject({
      method: "PATCH",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: bob },
      payload: { title: "piraté" },
    });
    expect(renommage.statusCode).toBe(404);

    const suppression = await app.inject({
      method: "DELETE",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: bob },
    });
    expect(suppression.statusCode).toBe(404);

    const listeBob = await app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: bob },
    });
    expect(listeBob.json()).toEqual([]);

    // La conversation d'alice est intacte.
    const intacte = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}`,
      headers: { cookie: alice },
    });
    expect(intacte.statusCode).toBe(200);
    await app.close();
  });
});

describe("GET /api/conversations/:id/context", () => {
  it("renvoie 0 token pour une conversation vide sans prompt système", async () => {
    const { app } = await buildApp();
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);
    const response = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}/context`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ tokens: 0, limit: 100_000 });
    await app.close();
  });

  it("inclut le prompt système dans l'estimation", async () => {
    const { app } = await buildApp("Sois utile.");
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);
    const response = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}/context`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const usage = response.json() as ContextUsage;
    // « Sois utile. » = 11 caractères → 11 / 4 ≈ 3 tokens.
    expect(usage.tokens).toBe(Math.round("Sois utile.".length / 4));
    expect(usage.limit).toBe(100_000);
    await app.close();
  });

  it("estime les tokens des messages du chemin affiché", async () => {
    const { app, db } = await buildApp();
    const sid = await registerUser(app, "alice");
    const conversation = await createConversation(app, sid);
    const content = "a".repeat(400);
    const messageId = insertMessage(db, conversation.id, content);
    // La feuille courante détermine le chemin envoyé au modèle.
    db.prepare("UPDATE conversations SET current_leaf_id = ? WHERE id = ?").run(
      messageId,
      conversation.id,
    );

    const response = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}/context`,
      headers: { cookie: sid },
    });
    expect(response.statusCode).toBe(200);
    const usage = response.json() as ContextUsage;
    expect(usage.tokens).toBe(400 / 4);
    await app.close();
  });

  it("refuse sans session et pour la conversation d'un autre", async () => {
    const { app } = await buildApp();
    const alice = await registerUser(app, "alice");
    const bob = await registerUser(app, "bob");
    const conversation = await createConversation(app, alice);

    const sansSession = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}/context`,
    });
    expect(sansSession.statusCode).toBe(401);

    const deBobby = await app.inject({
      method: "GET",
      url: `/api/conversations/${conversation.id}/context`,
      headers: { cookie: bob },
    });
    expect(deBobby.statusCode).toBe(404);
    await app.close();
  });
});