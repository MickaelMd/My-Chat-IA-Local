import { describe, expect, it } from "vitest";
import type { ConnectionProfileDTO, TestProfileResult } from "@chat-local/shared";
import { buildEnv, registerUser, teardown } from "../conversations/test-utils.js";
import { deadModelUrl } from "../conversations/mock-model.js";

/**
 * Phase 12 — routes admin : garde (401/403), CRUD des profils de connexion
 * (sans fuite de la clé), « tester la connexion » et « détecter les modèles ».
 */

async function adminEnv(adminUsernames = ["alice"]) {
  const env = await buildEnv({}, "", { adminUsernames });
  return env;
}

async function createProfile(
  env: Awaited<ReturnType<typeof adminEnv>>,
  sid: string,
  body: Record<string, unknown>,
) {
  return env.app.inject({
    method: "POST",
    url: "/api/admin/profiles",
    headers: { cookie: sid },
    payload: body,
  });
}

describe("garde admin", () => {
  it("exige une session (401) puis le droit admin (403 en français)", async () => {
    const env = await adminEnv();
    const anonymous = await env.app.inject({ method: "GET", url: "/api/admin/profiles" });
    expect(anonymous.statusCode).toBe(401);

    const sid = await registerUser(env.app, "bob");
    const forbidden = await env.app.inject({
      method: "GET",
      url: "/api/admin/profiles",
      headers: { cookie: sid },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json()).toEqual({ error: "Accès réservé à l'administrateur." });

    // Sélection et sous-routes également gardées.
    const selection = await env.app.inject({
      method: "GET",
      url: "/api/admin/selection",
      headers: { cookie: sid },
    });
    expect(selection.statusCode).toBe(403);
    await teardown(env);
  });

  it("laisse passer le compte administrateur", async () => {
    const env = await adminEnv();
    const sid = await registerUser(env.app, "alice");
    const ok = await env.app.inject({
      method: "GET",
      url: "/api/admin/profiles",
      headers: { cookie: sid },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual([]);
    await teardown(env);
  });

  it("créé admin si son nom figure dans ADMIN_USERNAMES, pas sinon", async () => {
    const env = await adminEnv(["alice"]);
    const admin = await env.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", password: "motdepasse123" },
    });
    expect(admin.json().isAdmin).toBe(true);
    const normal = await env.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "bob", password: "motdepasse123" },
    });
    expect(normal.json().isAdmin).toBe(false);
    await teardown(env);
  });
});

describe("CRUD des profils de connexion", () => {
  it("crée sans jamais renvoyer la clé (seul hasApiKey)", async () => {
    const env = await adminEnv();
    const sid = await registerUser(env.app, "alice");
    const response = await createProfile(env, sid, {
      name: "llama.cpp local",
      apiType: "llamacpp",
      baseUrl: "http://127.0.0.1:8080/v1",
      apiKey: "cle-secrete",
    });
    expect(response.statusCode).toBe(201);
    const dto = response.json() as ConnectionProfileDTO;
    expect(dto).toMatchObject({
      name: "llama.cpp local",
      apiType: "llamacpp",
      baseUrl: "http://127.0.0.1:8080/v1",
      hasApiKey: true,
    });
    expect(response.body).not.toContain("cle-secrete");
    expect("apiKey" in dto).toBe(false);

    const list = await env.app.inject({
      method: "GET",
      url: "/api/admin/profiles",
      headers: { cookie: sid },
    });
    expect(list.body).not.toContain("cle-secrete");
    await teardown(env);
  });

  it("refuse un corps invalide avec des messages français", async () => {
    const env = await adminEnv();
    const sid = await registerUser(env.app, "alice");

    const sansNom = await createProfile(env, sid, {
      apiType: "ollama",
      baseUrl: "http://127.0.0.1:11434/v1",
    });
    expect(sansNom.statusCode).toBe(400);
    expect(sansNom.json().error).toContain("nom du profil");

    const mauvaisType = await createProfile(env, sid, {
      name: "x",
      apiType: "openai",
      baseUrl: "http://127.0.0.1:11434/v1",
    });
    expect(mauvaisType.statusCode).toBe(400);
    expect(mauvaisType.json().error).toContain("llamacpp");

    const mauvaiseUrl = await createProfile(env, sid, {
      name: "x",
      apiType: "ollama",
      baseUrl: "ftp://serveur",
    });
    expect(mauvaiseUrl.statusCode).toBe(400);
    expect(mauvaiseUrl.json().error).toContain("http");
    await teardown(env);
  });

  it("modifie les champs fournis ; une clé vide ou absente la préserve", async () => {
    const env = await adminEnv();
    const sid = await registerUser(env.app, "alice");
    const created = (await createProfile(env, sid, {
      name: "ancien",
      apiType: "llamacpp",
      baseUrl: "http://127.0.0.1:8080/v1",
      apiKey: "cle-originale",
    })).json() as ConnectionProfileDTO;

    // Renommage + clé absente du corps : la clé est conservée.
    const patch = await env.app.inject({
      method: "PATCH",
      url: `/api/admin/profiles/${created.id}`,
      headers: { cookie: sid },
      payload: { name: "nouveau" },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().name).toBe("nouveau");
    expect(patch.json().hasApiKey).toBe(true);
    expect(patch.body).not.toContain("cle-originale");

    // Clé explicitement vide : toujours conservée.
    const vide = await env.app.inject({
      method: "PATCH",
      url: `/api/admin/profiles/${created.id}`,
      headers: { cookie: sid },
      payload: { apiKey: "" },
    });
    expect(vide.json().hasApiKey).toBe(true);

    // Nouvelle clé : remplacée.
    const remplacee = await env.app.inject({
      method: "PATCH",
      url: `/api/admin/profiles/${created.id}`,
      headers: { cookie: sid },
      payload: { apiKey: "cle-neuve" },
    });
    expect(remplacee.json().hasApiKey).toBe(true);

    const introuvable = await env.app.inject({
      method: "PATCH",
      url: "/api/admin/profiles/inexistant",
      headers: { cookie: sid },
      payload: { name: "x" },
    });
    expect(introuvable.statusCode).toBe(404);
    await teardown(env);
  });

  it("supprime un profil (404 ensuite)", async () => {
    const env = await adminEnv();
    const sid = await registerUser(env.app, "alice");
    const created = (await createProfile(env, sid, {
      name: "a-supprimer",
      apiType: "ollama",
      baseUrl: "http://127.0.0.1:11434/v1",
    })).json() as ConnectionProfileDTO;

    const deleted = await env.app.inject({
      method: "DELETE",
      url: `/api/admin/profiles/${created.id}`,
      headers: { cookie: sid },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ ok: true });

    const again = await env.app.inject({
      method: "DELETE",
      url: `/api/admin/profiles/${created.id}`,
      headers: { cookie: sid },
    });
    expect(again.statusCode).toBe(404);
    await teardown(env);
  });
});

describe("tester la connexion et détecter les modèles", () => {
  it("un profil joignable répond {ok:true} et la liste des modèles", async () => {
    const env = await adminEnv();
    const sid = await registerUser(env.app, "alice");
    const created = (await createProfile(env, sid, {
      name: "local",
      apiType: "llamacpp",
      baseUrl: env.mock.baseUrl,
    })).json() as ConnectionProfileDTO;

    const test = await env.app.inject({
      method: "POST",
      url: `/api/admin/profiles/${created.id}/test`,
      headers: { cookie: sid },
    });
    expect(test.statusCode).toBe(200);
    expect(test.json()).toEqual({ ok: true } satisfies TestProfileResult);

    const models = await env.app.inject({
      method: "GET",
      url: `/api/admin/profiles/${created.id}/models`,
      headers: { cookie: sid },
    });
    expect(models.statusCode).toBe(200);
    expect(models.json()).toEqual({ models: ["modele-test"] });
    await teardown(env);
  });

  it("un profil injoignable échoue proprement (jamais d'exception)", async () => {
    const env = await adminEnv();
    const sid = await registerUser(env.app, "alice");
    const urlMorte = await deadModelUrl();
    const created = (await createProfile(env, sid, {
      name: "morte",
      apiType: "llamacpp",
      baseUrl: urlMorte,
    })).json() as ConnectionProfileDTO;

    const test = await env.app.inject({
      method: "POST",
      url: `/api/admin/profiles/${created.id}/test`,
      headers: { cookie: sid },
    });
    expect(test.statusCode).toBe(200);
    const result = test.json() as TestProfileResult;
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Connexion impossible");

    const models = await env.app.inject({
      method: "GET",
      url: `/api/admin/profiles/${created.id}/models`,
      headers: { cookie: sid },
    });
    expect(models.statusCode).toBe(502);
    expect(models.json().error).toContain("Connexion impossible");
    await teardown(env);
  });
});