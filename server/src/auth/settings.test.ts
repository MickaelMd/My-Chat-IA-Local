import fs from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import {
  buildEnv,
  registerUser,
  teardown,
  uploadImage,
  type Env,
} from "../conversations/test-utils.js";

/** Identifiant de l'utilisateur « alice » (inscrite avec « motdepasse123 »). */
function userIdOf(env: Env, username: string): number {
  const row = env.db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(username) as { id: number } | undefined;
  if (!row) throw new Error(`Utilisateur « ${username} » introuvable`);
  return row.id;
}

describe("POST /api/settings/password", () => {
  let env: Env | null = null;

  afterEach(async () => {
    if (env !== null) {
      await teardown(env);
      env = null;
    }
  });

  it("change le mot de passe : l'ancien ne marche plus, le nouveau oui", async () => {
    env = await buildEnv({});
    const sid = await registerUser(env.app, "alice");

    const response = await fetch(`${env.baseUrl}/api/settings/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: sid },
      body: JSON.stringify({ currentPassword: "motdepasse123", newPassword: "nouveauMdp456" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });

    const ancien = await fetch(`${env.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "motdepasse123" }),
    });
    expect(ancien.status).toBe(401);

    const nouveau = await fetch(`${env.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "nouveauMdp456" }),
    });
    expect(nouveau.status).toBe(200);
  });

  it("refuse si le mot de passe actuel est incorrect (403)", async () => {
    env = await buildEnv({});
    const sid = await registerUser(env.app, "alice");

    const response = await fetch(`${env.baseUrl}/api/settings/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: sid },
      body: JSON.stringify({ currentPassword: "mauvaisMdp", newPassword: "nouveauMdp456" }),
    });
    expect(response.status).toBe(403);
    expect((await response.json()).error).toContain("actuel");
  });

  it("refuse un nouveau mot de passe trop court (400)", async () => {
    env = await buildEnv({});
    const sid = await registerUser(env.app, "alice");

    const response = await fetch(`${env.baseUrl}/api/settings/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: sid },
      body: JSON.stringify({ currentPassword: "motdepasse123", newPassword: "court" }),
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("8 caractères");
  });

  it("exige une session (401 sans cookie)", async () => {
    env = await buildEnv({});
    const response = await fetch(`${env.baseUrl}/api/settings/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: "motdepasse123", newPassword: "nouveauMdp456" }),
    });
    expect(response.status).toBe(401);
  });
});

describe("DELETE /api/settings/account", () => {
  let env: Env | null = null;

  afterEach(async () => {
    if (env !== null) {
      await teardown(env);
      env = null;
    }
  });

  it("refuse si le mot de passe est incorrect (403) et laisse le compte", async () => {
    env = await buildEnv({});
    const sid = await registerUser(env.app, "alice");

    const response = await fetch(`${env.baseUrl}/api/settings/account`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", cookie: sid },
      body: JSON.stringify({ password: "mauvaisMdp" }),
    });
    expect(response.status).toBe(403);
    expect((await response.json()).error).toContain("incorrect");

    // Le compte et la session existent toujours.
    const me = await fetch(`${env.baseUrl}/api/auth/me`, { headers: { cookie: sid } });
    expect(me.status).toBe(200);
  });

  it("supprime le compte, ses sessions, ses conversations et ses images", async () => {
    env = await buildEnv({});
    const sid = await registerUser(env.app, "alice");
    const userId = userIdOf(env, "alice");

    // Une conversation avec un message et une image jointe.
    const conversation = await fetch(`${env.baseUrl}/api/conversations`, {
      method: "POST",
      headers: { cookie: sid },
    });
    expect(conversation.status).toBe(201);
    const { id: conversationId } = (await conversation.json()) as { id: string };

    const upload = await uploadImage(env, sid);
    expect(upload.status).toBe(201);
    const { id: attachmentId } = (await upload.json()) as { id: string };
    const imageRow = env.db
      .prepare("SELECT path FROM attachments WHERE id = ?")
      .get(attachmentId) as { path: string };
    expect(fs.existsSync(imageRow.path)).toBe(true);

    const response = await fetch(`${env.baseUrl}/api/settings/account`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", cookie: sid },
      body: JSON.stringify({ password: "motdepasse123" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    // Le cookie `sid` est effacé.
    expect(response.headers.getSetCookie().join(";")).toContain("sid=;");

    // Compte, sessions et conversation supprimés en cascade.
    const currentEnv = env;
    expect(() => userIdOf(currentEnv, "alice")).toThrow();
    const conversations = env.db
      .prepare("SELECT COUNT(*) AS n FROM conversations WHERE user_id = ?")
      .get(userId) as { n: number };
    expect(conversations.n).toBe(0);
    const attachments = env.db
      .prepare("SELECT COUNT(*) AS n FROM attachments WHERE user_id = ?")
      .get(userId) as { n: number };
    expect(attachments.n).toBe(0);

    // L'image sur disque a été retirée.
    expect(fs.existsSync(imageRow.path)).toBe(false);

    // L'ancienne session ne fonctionne plus.
    const me = await fetch(`${env.baseUrl}/api/auth/me`, { headers: { cookie: sid } });
    expect(me.status).toBe(401);

    // La conversation référencée n'existe plus.
    const detail = await fetch(
      `${env.baseUrl}/api/conversations/${encodeURIComponent(conversationId)}`,
      { headers: { cookie: sid } },
    );
    expect(detail.status).toBe(401);
  });

  it("exige une session (401 sans cookie)", async () => {
    env = await buildEnv({});
    const response = await fetch(`${env.baseUrl}/api/settings/account`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "motdepasse123" }),
    });
    expect(response.status).toBe(401);
  });
});