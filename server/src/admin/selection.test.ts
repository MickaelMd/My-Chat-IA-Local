import { describe, expect, it } from "vitest";
import type { ConnectionProfileDTO, LlmSelectionDTO } from "@chat-local/shared";
import {
  buildEnv,
  createConversation,
  registerUser,
  sendMessage,
  teardown,
  type Env,
} from "../conversations/test-utils.js";
import { readSseEvents, startMockModel } from "../conversations/mock-model.js";

/**
 * Phase 12 — sélection globale du modèle : un profil actif et un modèle choisis
 * par l'admin s'appliquent **immédiatement et partout** (tous les utilisateurs,
 * toutes les conversations, y compris existantes) ; la suppression du profil
 * actif fait retomber la sélection sur le `.env`.
 */

async function putSelection(env: Env, sid: string, body: Record<string, unknown>) {
  return env.app.inject({
    method: "PUT",
    url: "/api/admin/selection",
    headers: { cookie: sid },
    payload: body,
  });
}

async function createProfile(env: Env, sid: string, body: Record<string, unknown>) {
  const response = await env.app.inject({
    method: "POST",
    url: "/api/admin/profiles",
    headers: { cookie: sid },
    payload: body,
  });
  expect(response.statusCode).toBe(201);
  return response.json() as ConnectionProfileDTO;
}

describe("sélection globale", () => {
  it("sans choix : repli sur les valeurs du .env", async () => {
    const env = await buildEnv({ deltas: [{ content: "bonjour" }] }, "", { adminUsernames: ["alice"] });
    const sid = await registerUser(env.app, "alice");

    const selection = await env.app.inject({
      method: "GET",
      url: "/api/admin/selection",
      headers: { cookie: sid },
    });
    expect(selection.json()).toEqual({ profile: null, model: null } satisfies LlmSelectionDTO);

    // Le message part bien vers le faux modèle du .env, avec son modèle
    // (le titre automatique ajoute un second appel non streamé).
    const conversation = await createConversation(env.app, sid);
    const response = await sendMessage(env, sid, conversation.id, "Salut");
    await readSseEvents(response);
    const chats = env.mock.requests.filter((request) => request.stream);
    expect(chats).toHaveLength(1);
    expect(chats[0].model).toBe("modele-test");
    expect(chats[0].authorization).toBeUndefined();
    await teardown(env);
  });

  it("refuse un profil inconnu (404) et un modèle manquant (400)", async () => {
    const env = await buildEnv({ deltas: [{ content: "x" }] }, "", { adminUsernames: ["alice"] });
    const sid = await registerUser(env.app, "alice");

    const inconnu = await putSelection(env, sid, { profileId: "pas-un-profil", model: "m" });
    expect(inconnu.statusCode).toBe(404);

    const profile = await createProfile(env, sid, {
      name: "local",
      apiType: "llamacpp",
      baseUrl: env.mock.baseUrl,
    });
    const sansModele = await putSelection(env, sid, { profileId: profile.id });
    expect(sansModele.statusCode).toBe(400);
    expect(sansModele.json().error).toContain("modèle");
    await teardown(env);
  });

  it("un profil actif redirige immédiatement tous les appels (modèle + clé)", async () => {
    const second = await startMockModel({ deltas: [{ content: "deuxième serveur" }] });
    const env = await buildEnv({ deltas: [{ content: "premier serveur" }] }, "", { adminUsernames: ["alice"] });
    try {
      const sid = await registerUser(env.app, "alice");
      const profile = await createProfile(env, sid, {
        name: "secondaire",
        apiType: "ollama",
        baseUrl: second.baseUrl,
        apiKey: "cle-de-test",
      });

      const selection = await putSelection(env, sid, {
        profileId: profile.id,
        model: "modele-alt",
      });
      expect(selection.statusCode).toBe(200);
      expect((selection.json() as LlmSelectionDTO).model).toBe("modele-alt");
      expect((selection.json() as LlmSelectionDTO).profile?.id).toBe(profile.id);

      // Conversation « ancienne » créée avant le changement : elle suit aussi.
      const conversation = await createConversation(env.app, sid);
      const response = await sendMessage(env, sid, conversation.id, "Salut");
      const events = await readSseEvents(response);
      expect(events.at(-1)).toMatchObject({ type: "done" });

      // Le faux modèle du .env n'a rien reçu ; le second a bien le modèle et la clé.
      expect(env.mock.requests).toHaveLength(0);
      const chats = second.requests.filter((request) => request.stream);
      expect(chats).toHaveLength(1);
      expect(chats[0].model).toBe("modele-alt");
      expect(chats[0].authorization).toBe("Bearer cle-de-test");
    } finally {
      await teardown(env);
      await second.close();
    }
  });

  it("supprimer le profil actif retombe sur le .env, sans coupure", async () => {
    const second = await startMockModel({ deltas: [{ content: "deux" }] });
    const env = await buildEnv({ deltas: [{ content: "un" }] }, "", { adminUsernames: ["alice"] });
    try {
      const sid = await registerUser(env.app, "alice");
      const profile = await createProfile(env, sid, {
        name: "actif",
        apiType: "llamacpp",
        baseUrl: second.baseUrl,
      });
      await putSelection(env, sid, { profileId: profile.id, model: "modele-alt" });

      // Suppression du profil actif : `llm_selection.profile_id` → NULL.
      await env.app.inject({
        method: "DELETE",
        url: `/api/admin/profiles/${profile.id}`,
        headers: { cookie: sid },
      });
      const selection = await env.app.inject({
        method: "GET",
        url: "/api/admin/selection",
        headers: { cookie: sid },
      });
      expect(selection.json()).toEqual({ profile: null, model: null });

      // Le prochain message repart vers le modèle du .env.
      const conversation = await createConversation(env.app, sid);
      const response = await sendMessage(env, sid, conversation.id, "Salut");
      await readSseEvents(response);
      expect(env.mock.requests.some((request) => request.stream)).toBe(true);
      expect(env.mock.requests.find((request) => request.stream)?.model).toBe("modele-test");
      expect(second.requests.filter((request) => request.stream)).toHaveLength(0);
    } finally {
      await teardown(env);
      await second.close();
    }
  });

  it("PUT avec profileId null efface le choix", async () => {
    const env = await buildEnv({ deltas: [{ content: "x" }] }, "", { adminUsernames: ["alice"] });
    const sid = await registerUser(env.app, "alice");
    const profile = await createProfile(env, sid, {
      name: "local",
      apiType: "llamacpp",
      baseUrl: env.mock.baseUrl,
    });
    await putSelection(env, sid, { profileId: profile.id, model: "modele-alt" });

    const effacee = await putSelection(env, sid, { profileId: null });
    expect(effacee.statusCode).toBe(200);
    expect(effacee.json()).toEqual({ profile: null, model: null });
    await teardown(env);
  });
});