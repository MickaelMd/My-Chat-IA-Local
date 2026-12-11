import type { OutgoingHttpHeaders } from "node:http";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { registerAuthGuard } from "./guard.js";
import { registerAuthRoutes } from "./routes.js";
import { migrate } from "../db/index.js";

async function buildApp(options?: { allowRegister?: boolean }): Promise<FastifyInstance> {
  const app = Fastify();
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  migrate(db);

  await app.register(cookie);
  registerAuthGuard(app, { db });
  await registerAuthRoutes(app, { db, allowRegister: options?.allowRegister ?? true });

  // Route témoin pour vérifier la protection du hook.
  app.get("/api/protected", async (request) => ({ user: request.user }));
  app.get("/api/health", async () => ({ ok: true }));

  await app.ready();
  return app;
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

describe("POST /api/auth/register", () => {
  it("crée le compte, pose le cookie et renvoie l'utilisateur sans le mot de passe", async () => {
    const app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "motdepasse123" },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      id: 1,
      username: "alice",
      isAdmin: false,
      bannedUntil: null,
      createdAt: expect.any(Number),
      lastSeenAt: null, // aucune requête avec session avant l'inscription
    });
    expect(response.body).not.toContain("motdepasse123");
    expect(cookieOf(response.headers)).toMatch(/^sid=/);
    await app.close();
  });

  it("refuse un nom d'utilisateur déjà pris", async () => {
    const app = await buildApp();
    await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "motdepasse123" },
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "autreMotDePasse" },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toContain("déjà pris");
    await app.close();
  });

  it("refuse un mot de passe trop court avec un message français", async () => {
    const app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "court" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toContain("8 caractères");
    await app.close();
  });

  it("refuse l'inscription quand ALLOW_REGISTER=false", async () => {
    const app = await buildApp({ allowRegister: false });
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "motdepasse123" },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error).toContain("désactivée");
    await app.close();
  });
});

describe("POST /api/auth/login", () => {
  it("accepte des identifiants valides et pose un cookie", async () => {
    const app = await buildApp();
    await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "motdepasse123" },
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "alice", password: "motdepasse123" },
    });
    expect(response.statusCode).toBe(200);
    // La connexion note la dernière activité du compte.
    expect(response.json()).toMatchObject({
      id: 1,
      username: "alice",
      isAdmin: false,
      bannedUntil: null,
      createdAt: expect.any(Number),
      lastSeenAt: expect.any(Number),
    });
    expect(cookieOf(response.headers)).toMatch(/^sid=/);
    await app.close();
  });

  it("refuse un mauvais mot de passe sans révéler si le compte existe", async () => {
    const app = await buildApp();
    await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "motdepasse123" },
    });
    const mauvais = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "alice", password: "mauvaisMdp" },
    });
    const inconnu = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "bob", password: "mauvaisMdp" },
    });
    expect(mauvais.statusCode).toBe(401);
    expect(inconnu.statusCode).toBe(401);
    expect(mauvais.json()).toEqual(inconnu.json());
    expect(mauvais.json().error).toBe("Identifiants invalides.");
    await app.close();
  });
});

describe("session et routes protégées", () => {
  it("garde la session après rechargement et la détruit à la déconnexion", async () => {
    const app = await buildApp();
    const register = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "motdepasse123" },
    });
    const sidCookie = cookieOf(register.headers);

    const me = await app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie: sidCookie } });
    expect(me.statusCode).toBe(200);
    // `/api/auth/me` avec une session valide note la dernière activité.
    expect(me.json()).toMatchObject({
      id: 1,
      username: "alice",
      isAdmin: false,
      bannedUntil: null,
      createdAt: expect.any(Number),
      lastSeenAt: expect.any(Number),
    });

    const protectedWith = await app.inject({
      method: "GET",
      url: "/api/protected",
      headers: { cookie: sidCookie },
    });
    expect(protectedWith.statusCode).toBe(200);

    const logout = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { cookie: sidCookie },
    });
    expect(logout.statusCode).toBe(200);
    expect(setCookieHeaders(logout.headers).join(";")).toContain("sid=;");

    const meAfter = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: sidCookie },
    });
    expect(meAfter.statusCode).toBe(401);
    await app.close();
  });

  it("/api/health reste public et une route protégée renvoie 401 sans cookie", async () => {
    const app = await buildApp();
    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ ok: true });

    const protectedWithout = await app.inject({ method: "GET", url: "/api/protected" });
    expect(protectedWithout.statusCode).toBe(401);
    expect(protectedWithout.json().error).toContain("reconnecter");

    const meWithout = await app.inject({ method: "GET", url: "/api/auth/me" });
    expect(meWithout.statusCode).toBe(401);
    await app.close();
  });

  it("refuse un cookie de session inconnu", async () => {
    const app = await buildApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/protected",
      headers: { cookie: "sid=inexistant" },
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });
});