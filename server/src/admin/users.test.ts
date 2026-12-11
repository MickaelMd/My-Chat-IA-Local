import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import type { Database as DatabaseInstance } from "better-sqlite3";
import type { UserDTO } from "@chat-local/shared";
import { buildEnv, registerUser, teardown } from "../conversations/test-utils.js";
import { migrate } from "../db/index.js";
import { createUser, findUserByUsername, setUserBan, syncAdminUsers, toUserDTO, type UserRow } from "../db/users.js";

/**
 * Phase 12 — gestion des comptes depuis la page administration : liste,
 * promotion/rétrogradation, bans temporaires (avec expiration), suppression,
 * garde-fou du dernier administrateur actif, et semis `ADMIN_USERNAMES`
 * (il promeut, il ne rétrograde plus).
 */

async function adminEnv(adminUsernames = ["alice"]) {
  return buildEnv({}, "", { adminUsernames });
}

/** Compte attendu en base (échec du test si absent). */
function userOf(db: DatabaseInstance, username: string): UserRow {
  const user = findUserByUsername(db, username);
  if (user === undefined) throw new Error(`Compte introuvable : ${username}`);
  return user;
}

async function patchAdmin(env: Awaited<ReturnType<typeof adminEnv>>, sid: string, id: number, isAdmin: boolean) {
  return env.app.inject({
    method: "PATCH",
    url: `/api/admin/users/${id}`,
    headers: { cookie: sid },
    payload: { isAdmin },
  });
}

describe("liste des comptes", () => {
  it("exige une session (401) puis le droit admin (403)", async () => {
    const env = await adminEnv();
    const anonymous = await env.app.inject({ method: "GET", url: "/api/admin/users" });
    expect(anonymous.statusCode).toBe(401);

    const sid = await registerUser(env.app, "bob");
    const forbidden = await env.app.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { cookie: sid },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json()).toEqual({ error: "Accès réservé à l'administrateur." });
    await teardown(env);
  });

  it("renvoie tous les comptes avec leur droit admin", async () => {
    const env = await adminEnv(["alice"]);
    const alice = await registerUser(env.app, "alice");
    await registerUser(env.app, "bob");

    const response = await env.app.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { cookie: alice },
    });
    expect(response.statusCode).toBe(200);
    const users = response.json() as UserDTO[];
    expect(users).toEqual([
      {
        id: users[0].id,
        username: "alice",
        isAdmin: true,
        bannedUntil: null,
        createdAt: expect.any(Number),
        // Alice a fait des requêtes avec sa session : dernière activité notée.
        lastSeenAt: expect.any(Number),
      },
      {
        id: users[1].id,
        username: "bob",
        isAdmin: false,
        bannedUntil: null,
        createdAt: expect.any(Number),
        lastSeenAt: null, // inscrit mais jamais revenu avec sa session
      },
    ]);
    // Jamais le hash du mot de passe.
    expect(response.body).not.toContain("password_hash");
    await teardown(env);
  });
});

describe("promotion et rétrogradation", () => {
  it("promeut un compte, qui accède ensuite aux routes admin", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");
    await registerUser(env.app, "bob");
    const bob = userOf(env.db, "bob");
    expect(bob.is_admin).toBe(0);

    const promoted = await patchAdmin(env, alice, bob.id, true);
    expect(promoted.statusCode).toBe(200);
    expect(promoted.json()).toMatchObject({ username: "bob", isAdmin: true });

    const nowAdmin = await env.app.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { cookie: await loginBob(env) },
    });
    expect(nowAdmin.statusCode).toBe(200);
    await teardown(env);
  });

  it("rétrograde un administrateur quand il y en a un autre", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");
    await registerUser(env.app, "bob");
    const bob = userOf(env.db, "bob");
    await patchAdmin(env, alice, bob.id, true);

    const demoted = await patchAdmin(env, alice, bob.id, false);
    expect(demoted.statusCode).toBe(200);
    expect(demoted.json()).toMatchObject({ username: "bob", isAdmin: false });

    const forbidden = await env.app.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { cookie: await loginBob(env) },
    });
    expect(forbidden.statusCode).toBe(403);
    await teardown(env);
  });

  it("refuse de retirer le dernier administrateur", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");
    const self = userOf(env.db, "alice");

    const response = await patchAdmin(env, alice, self.id, false);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Impossible de retirer le dernier administrateur." });

    // Toujours admin en base.
    expect(userOf(env.db, "alice").is_admin).toBe(1);
    await teardown(env);
  });

  it("renvoie 404 pour un compte inconnu et 400 pour un corps invalide", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");

    const introuvable = await env.app.inject({
      method: "PATCH",
      url: "/api/admin/users/9999",
      headers: { cookie: alice },
      payload: { isAdmin: true },
    });
    expect(introuvable.statusCode).toBe(404);
    expect(introuvable.json()).toEqual({ error: "Utilisateur introuvable." });

    const sansChamp = await env.app.inject({
      method: "PATCH",
      url: "/api/admin/users/1",
      headers: { cookie: alice },
      payload: {},
    });
    expect(sansChamp.statusCode).toBe(400);
    expect(sansChamp.json().error).toContain("isAdmin");

    const mauvaisType = await env.app.inject({
      method: "PATCH",
      url: "/api/admin/users/1",
      headers: { cookie: alice },
      payload: { isAdmin: "oui" },
    });
    expect(mauvaisType.statusCode).toBe(400);
    await teardown(env);
  });
});

describe("suppression de compte", () => {
  it("supprime le compte et sa session (cascade)", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");
    const bobSid = await registerUser(env.app, "bob");
    const bob = userOf(env.db, "bob");

    const response = await env.app.inject({
      method: "DELETE",
      url: `/api/admin/users/${bob.id}`,
      headers: { cookie: alice },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });

    // Compte et session disparus ; ancienne session refusée, connexion impossible.
    expect(findUserByUsername(env.db, "bob")).toBeUndefined();
    const oldSession = await env.app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: bobSid },
    });
    expect(oldSession.statusCode).toBe(401);
    const login = await env.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "bob", password: "motdepasse123" },
    });
    expect(login.statusCode).toBe(401);
    await teardown(env);
  });

  it("refuse de supprimer son propre compte et renvoie 404 sinon", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");
    const self = userOf(env.db, "alice");

    const soi = await env.app.inject({
      method: "DELETE",
      url: `/api/admin/users/${self.id}`,
      headers: { cookie: alice },
    });
    expect(soi.statusCode).toBe(400);
    expect(soi.json()).toEqual({ error: "Impossible de supprimer votre propre compte." });

    const introuvable = await env.app.inject({
      method: "DELETE",
      url: "/api/admin/users/9999",
      headers: { cookie: alice },
    });
    expect(introuvable.statusCode).toBe(404);
    expect(introuvable.json()).toEqual({ error: "Utilisateur introuvable." });
    await teardown(env);
  });
});

describe("ban et lever de ban", () => {
  /** `POST /api/admin/users/:id/ban` avec la durée demandée. */
  function banUser(
    env: Awaited<ReturnType<typeof adminEnv>>,
    sid: string,
    id: number,
    payload: Record<string, unknown>,
  ) {
    return env.app.inject({
      method: "POST",
      url: `/api/admin/users/${id}/ban`,
      headers: { cookie: sid },
      payload,
    });
  }

  it("bannit un compte : accès refusé (403) et connexion refusée", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");
    const bobSid = await registerUser(env.app, "bob");
    const bob = userOf(env.db, "bob");
    const avant = Date.now();

    const banned = await banUser(env, alice, bob.id, { minutes: 60 });
    expect(banned.statusCode).toBe(200);
    const dto = banned.json() as UserDTO;
    // L'horodatage serveur est compris entre `avant` et `apres`.
    const apres = Date.now();
    expect(dto.bannedUntil).toBeGreaterThan(avant);
    expect(dto.bannedUntil).toBeLessThanOrEqual(apres + 60 * 60_000);

    // Session en cours : accès refusé tant que le ban dure (message français).
    const refuse = await env.app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: bobSid },
    });
    expect(refuse.statusCode).toBe(403);
    expect(refuse.json().error).toMatch(/^Compte banni jusqu'au /);

    // Connexion refusée elle aussi (identifiants vérifiés d'abord).
    const login = await env.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "bob", password: "motdepasse123" },
    });
    expect(login.statusCode).toBe(403);
    expect(login.json().error).toMatch(/^Compte banni jusqu'au /);
    await teardown(env);
  });

  it("un ban expiré ne bloque plus le compte", async () => {
    const env = await adminEnv();
    await registerUser(env.app, "alice");
    const bobSid = await registerUser(env.app, "bob");
    const bob = userOf(env.db, "bob");
    setUserBan(env.db, bob.id, Date.now() - 1000); // ban déjà échu

    const ok = await env.app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: bobSid },
    });
    expect(ok.statusCode).toBe(200);
    await teardown(env);
  });

  it("lève le ban ; le compte revient (idempotent)", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");
    const bobSid = await registerUser(env.app, "bob");
    const bob = userOf(env.db, "bob");
    await banUser(env, alice, bob.id, { minutes: 60 });

    const lever = () =>
      env.app.inject({
        method: "DELETE",
        url: `/api/admin/users/${bob.id}/ban`,
        headers: { cookie: alice },
      });

    const unbanned = await lever();
    expect(unbanned.statusCode).toBe(200);
    expect((unbanned.json() as UserDTO).bannedUntil).toBeNull();

    const ok = await env.app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: bobSid },
    });
    expect(ok.statusCode).toBe(200);

    // Idempotent : lever un ban inexistent reste un succès.
    const again = await lever();
    expect(again.statusCode).toBe(200);
    await teardown(env);
  });

  it("refuse de se bannir soi-même, un compte inconnu et un corps invalide", async () => {
    const env = await adminEnv();
    const alice = await registerUser(env.app, "alice");
    const self = userOf(env.db, "alice");
    await registerUser(env.app, "bob");
    const bob = userOf(env.db, "bob");

    const soi = await banUser(env, alice, self.id, { minutes: 60 });
    expect(soi.statusCode).toBe(400);
    expect(soi.json()).toEqual({ error: "Impossible de bannir votre propre compte." });

    const introuvable = await banUser(env, alice, 9999, { minutes: 60 });
    expect(introuvable.statusCode).toBe(404);
    expect(introuvable.json()).toEqual({ error: "Utilisateur introuvable." });

    const corpsInvalides: Array<Record<string, unknown>> = [
      {},
      { minutes: 0 },
      { minutes: -5 },
      { minutes: 1.5 },
      { minutes: "60" },
      { minutes: 525601 }, // plus d'un an
    ];
    for (const payload of corpsInvalides) {
      const bad = await banUser(env, alice, bob.id, payload);
      expect(bad.statusCode).toBe(400);
      expect(bad.json().error).toContain("minutes");
    }
    await teardown(env);
  });
});

describe("dernière utilisation du compte", () => {
  it("note la dernière activité à la première requête avec session", async () => {
    const env = await adminEnv();
    const bobSid = await registerUser(env.app, "bob");
    expect(userOf(env.db, "bob").last_seen_at).toBeNull();

    const avant = Date.now();
    const visite = await env.app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: bobSid },
    });
    expect(visite.statusCode).toBe(200);

    const apres = userOf(env.db, "bob");
    expect(apres.last_seen_at).toBeGreaterThanOrEqual(avant);
    expect(apres.last_seen_at).toBeLessThanOrEqual(Date.now());
    await teardown(env);
  });

  it("n'écrit pas plus d'une fois par minute (anti-spam)", async () => {
    const env = await adminEnv();
    const bobSid = await registerUser(env.app, "bob");
    const ilYADemiMinute = Date.now() - 30_000;
    env.db.prepare("UPDATE users SET last_seen_at = ? WHERE username = 'bob'").run(ilYADemiMinute);

    const visite = await env.app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: bobSid },
    });
    expect(visite.statusCode).toBe(200);
    // Trace de moins de 60 s : conservée telle quelle, pas de réécriture.
    expect(userOf(env.db, "bob").last_seen_at).toBe(ilYADemiMinute);
    await teardown(env);
  });

  it("la connexion note la dernière activité", async () => {
    const env = await adminEnv();
    await registerUser(env.app, "bob");
    const login = await env.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "bob", password: "motdepasse123" },
    });
    expect(login.statusCode).toBe(200);
    expect(userOf(env.db, "bob").last_seen_at).not.toBeNull();
    await teardown(env);
  });

  it("un compte banni ne compte pas comme « utilisation »", async () => {
    const env = await adminEnv();
    await registerUser(env.app, "alice");
    const bobSid = await registerUser(env.app, "bob");
    const bob = userOf(env.db, "bob");
    setUserBan(env.db, bob.id, Date.now() + 60 * 60_000);

    const refuse = await env.app.inject({
      method: "GET",
      url: "/api/conversations",
      headers: { cookie: bobSid },
    });
    expect(refuse.statusCode).toBe(403);
    expect(userOf(env.db, "bob").last_seen_at).toBeNull();
    await teardown(env);
  });
});

describe("semis ADMIN_USERNAMES au démarrage", () => {
  it("promeut les noms listés sans jamais rétrograder les admins existants", () => {
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    migrate(db);
    // Alice est déjà admin (promue via la page administration) ; Bob ne l'est pas.
    createUser(db, "alice", "hash", true);
    createUser(db, "bob", "hash", false);

    syncAdminUsers(db, ["bob"]);
    expect(toUserDTO(userOf(db, "alice")).isAdmin).toBe(true);
    expect(toUserDTO(userOf(db, "bob")).isAdmin).toBe(true);

    // Liste vide ou absente : aucune modification.
    syncAdminUsers(db, []);
    expect(toUserDTO(userOf(db, "alice")).isAdmin).toBe(true);
    db.close();
  });
});

/** Connexion de bob (après sa promotion) pour vérifier l'accès effectif. */
async function loginBob(env: Awaited<ReturnType<typeof adminEnv>>): Promise<string> {
  const response = await env.app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { username: "bob", password: "motdepasse123" },
  });
  expect(response.statusCode).toBe(200);
  const header = response.headers["set-cookie"];
  const raw = Array.isArray(header) ? header[0] : header;
  return String(raw).split(";")[0];
}