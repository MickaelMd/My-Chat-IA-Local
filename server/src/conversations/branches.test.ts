import { describe, expect, it } from "vitest";
import type { SetLeafResponse, SseEvent } from "@chat-local/shared";
import { readSseEvents } from "./mock-model.js";
import {
  buildEnv,
  conversationRow,
  createConversation,
  messageRow,
  registerUser,
  sendMessage,
  teardown,
  type Env,
} from "./test-utils.js";

interface FlatMessage {
  id: string;
  parent_id: string | null;
  role: "user" | "assistant";
  content: string;
}

interface ConversationDetail {
  current_leaf_id: string | null;
  messages: FlatMessage[];
}

interface Turn {
  user: FlatMessage;
  assistant: FlatMessage;
}

async function getConversation(env: Env, sid: string, id: string): Promise<ConversationDetail> {
  const response = await env.app.inject({
    method: "GET",
    url: `/api/conversations/${id}`,
    headers: { cookie: sid },
  });
  expect(response.statusCode).toBe(200);
  return response.json() as ConversationDetail;
}

/** Conversation de 6 messages (3 tours « u1/a1, u2/a2, u3/a3 »), triés par tour. */
async function sixTurns(env: Env, sid: string): Promise<{ conversationId: string; byTurn: Turn[] }> {
  const conversation = await createConversation(env.app, sid);
  for (const content of ["u1", "u2", "u3"]) {
    await readSseEvents(await sendMessage(env, sid, conversation.id, content));
  }
  const detail = await getConversation(env, sid, conversation.id);
  const byTurn = ["u1", "u2", "u3"].map((content) => {
    const user = detail.messages.find((m) => m.role === "user" && m.content === content);
    if (!user) throw new Error(`tour introuvable : ${content}`);
    const assistant = detail.messages.find((m) => m.role === "assistant" && m.parent_id === user.id);
    if (!assistant) throw new Error(`réponse introuvable : ${content}`);
    return { user, assistant };
  });
  return { conversationId: conversation.id, byTurn };
}

/** Édition : POST /messages avec `parentId` = parent du message édité (frère) ; `null` = racine. */
async function editMessage(
  env: Env,
  sid: string,
  conversationId: string,
  parentId: string | null,
  content = "édité",
): Promise<string> {
  const response = await fetch(`${env.baseUrl}/api/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: sid },
    body: JSON.stringify({ parentId, content }),
  });
  const events = await readSseEvents(response);
  const first = events[0];
  if (first.type !== "user_message") throw new Error("inattendu");
  return first.message.id;
}

async function regenerate(env: Env, sid: string, messageId: string): Promise<SseEvent[]> {
  const response = await fetch(`${env.baseUrl}/api/messages/${messageId}/regenerate`, {
    method: "POST",
    headers: { cookie: sid },
  });
  expect(response.status).toBe(200);
  return readSseEvents(response);
}

async function reply(env: Env, sid: string, messageId: string): Promise<SseEvent[]> {
  const response = await fetch(`${env.baseUrl}/api/messages/${messageId}/reply`, {
    method: "POST",
    headers: { cookie: sid },
  });
  expect(response.status).toBe(200);
  return readSseEvents(response);
}

async function putLeaf(
  env: Env,
  sid: string,
  conversationId: string,
  messageId: string,
): Promise<{ statusCode: number; body: SetLeafResponse | { error: string } }> {
  const response = await env.app.inject({
    method: "PUT",
    url: `/api/conversations/${conversationId}/leaf`,
    headers: { cookie: sid },
    payload: { messageId },
  });
  return { statusCode: response.statusCode, body: response.json() as SetLeafResponse };
}

describe("PUT /api/conversations/:id/leaf", () => {
  it("descend depuis le message visé jusqu'à l'enfant le plus récent", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }] });
    try {
      const sid = await registerUser(env.app, "alice");
      const { conversationId, byTurn } = await sixTurns(env, sid);

      const result = await putLeaf(env, sid, conversationId, byTurn[1].user.id);
      expect(result.statusCode).toBe(200);
      expect(result.body).toEqual({ current_leaf_id: byTurn[2].assistant.id });
      expect(conversationRow(env, conversationId).current_leaf_id).toBe(byTurn[2].assistant.id);
    } finally {
      await teardown(env);
    }
  });

  it("message inconnu : 404 ; conversation d'un autre : 404 ; sans messageId : 400", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const bob = await registerUser(env.app, "bob");
      const { conversationId, byTurn } = await sixTurns(env, alice);

      const inconnu = await putLeaf(env, alice, conversationId, "fantome");
      expect(inconnu.statusCode).toBe(404);

      const pirate = await putLeaf(env, bob, conversationId, byTurn[0].user.id);
      expect(pirate.statusCode).toBe(404);

      const vide = await env.app.inject({
        method: "PUT",
        url: `/api/conversations/${conversationId}/leaf`,
        headers: { cookie: alice },
        payload: {},
      });
      expect(vide.statusCode).toBe(400);
    } finally {
      await teardown(env);
    }
  });
});

describe("POST /api/messages/:id/regenerate", () => {
  it("nouveau frère assistant, contexte limité à son chemin, ancienne réponse intacte", async () => {
    const env = await buildEnv({ deltas: [{ content: "encore" }] }, "prompt système");
    try {
      const sid = await registerUser(env.app, "alice");
      const { conversationId, byTurn } = await sixTurns(env, sid);
      const tour2 = byTurn[1];

      const events = await regenerate(env, sid, tour2.assistant.id);
      expect(events.map((event) => event.type)).toEqual(["assistant_start", "delta", "done"]);
      const done = events[events.length - 1];
      if (done.type !== "done") throw new Error("inattendu");
      expect(done.message.id).not.toBe(tour2.assistant.id);
      expect(done.message.parent_id).toBe(tour2.user.id);
      expect(done.message.content).toBe("encore");

      // Contexte = chemin jusqu'au message qui a déclenché la réponse régénérée.
      const streams = env.mock.requests.filter((request) => request.stream);
      expect(streams[streams.length - 1].messages).toEqual([
        { role: "system", content: "prompt système" },
        { role: "user", content: "u1" },
        { role: "assistant", content: "encore" },
        { role: "user", content: "u2" },
      ]);

      // La feuille suit la nouvelle réponse ; l'ancienne reste complète.
      expect(conversationRow(env, conversationId).current_leaf_id).toBe(done.message.id);
      expect(messageRow(env, tour2.assistant.id).status).toBe("complete");
      const detail = await getConversation(env, sid, conversationId);
      expect(detail.messages).toHaveLength(7);
    } finally {
      await teardown(env);
    }
  });

  it("régénérer 3 fois : 4 frères, chacun atteignable via PUT leaf", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }] });
    try {
      const sid = await registerUser(env.app, "alice");
      const { conversationId, byTurn } = await sixTurns(env, sid);
      const tour2 = byTurn[1];
      const tour3 = byTurn[2];

      for (let i = 0; i < 3; i++) await regenerate(env, sid, tour2.assistant.id);

      const detail = await getConversation(env, sid, conversationId);
      const freres = detail.messages.filter(
        (m) => m.role === "assistant" && m.parent_id === tour2.user.id,
      );
      expect(freres).toHaveLength(4);
      for (const frere of freres) {
        const result = await putLeaf(env, sid, conversationId, frere.id);
        expect(result.statusCode).toBe(200);
        // La réponse d'origine a une descendance (u3/a3) : la descente s'y arrête.
        const attendu = frere.id === tour2.assistant.id ? tour3.assistant.id : frere.id;
        expect(result.body).toEqual({ current_leaf_id: attendu });
      }
    } finally {
      await teardown(env);
    }
  });

  it("régénérer un message user : 400 ; message d'un autre : 404", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const bob = await registerUser(env.app, "bob");
      const { byTurn } = await sixTurns(env, alice);

      const user = await fetch(`${env.baseUrl}/api/messages/${byTurn[0].user.id}/regenerate`, {
        method: "POST",
        headers: { cookie: alice },
      });
      expect(user.status).toBe(400);

      const pirate = await fetch(`${env.baseUrl}/api/messages/${byTurn[0].assistant.id}/regenerate`, {
        method: "POST",
        headers: { cookie: bob },
      });
      expect(pirate.status).toBe(404);
    } finally {
      await teardown(env);
    }
  });
});

describe("POST /api/messages/:id/reply", () => {
  it("répond à un message utilisateur sans réponse : nouvel enfant assistant, la feuille suit", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }] });
    try {
      const sid = await registerUser(env.app, "alice");
      const { conversationId, byTurn } = await sixTurns(env, sid);

      // Suppression de la réponse du 2e tour : son sous-arbre (u3/a3) part,
      // la feuille remonte à u2 — message utilisateur sans réponse.
      const suppr = await env.app.inject({
        method: "DELETE",
        url: `/api/messages/${byTurn[1].assistant.id}`,
        headers: { cookie: sid },
      });
      expect(suppr.statusCode).toBe(200);
      expect(conversationRow(env, conversationId).current_leaf_id).toBe(byTurn[1].user.id);

      const events = await reply(env, sid, byTurn[1].user.id);
      expect(events.map((event) => event.type)).toEqual(["assistant_start", "delta", "done"]);
      const done = events[events.length - 1];
      if (done.type !== "done") throw new Error("inattendu");
      expect(done.message.parent_id).toBe(byTurn[1].user.id);
      expect(done.message.role).toBe("assistant");
      expect(conversationRow(env, conversationId).current_leaf_id).toBe(done.message.id);

      // u1, a1, u2, nouvelle réponse : le sous-arbre supprimé ne revient pas.
      const detail = await getConversation(env, sid, conversationId);
      expect(detail.messages).toHaveLength(4);
      expect(detail.current_leaf_id).toBe(done.message.id);

      // Contexte = chemin jusqu'au message répondu (u1, a1, u2).
      const streams = env.mock.requests.filter((request) => request.stream);
      expect(streams[streams.length - 1].messages).toEqual([
        { role: "user", content: "u1" },
        { role: "assistant", content: "réponse" },
        { role: "user", content: "u2" },
      ]);
    } finally {
      await teardown(env);
    }
  });

  it("répondre à une réponse assistant : 400 ; message d'un autre : 404", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const bob = await registerUser(env.app, "bob");
      const { byTurn } = await sixTurns(env, alice);

      const onAssistant = await fetch(`${env.baseUrl}/api/messages/${byTurn[0].assistant.id}/reply`, {
        method: "POST",
        headers: { cookie: alice },
      });
      expect(onAssistant.status).toBe(400);

      const pirate = await fetch(`${env.baseUrl}/api/messages/${byTurn[0].user.id}/reply`, {
        method: "POST",
        headers: { cookie: bob },
      });
      expect(pirate.status).toBe(404);
    } finally {
      await teardown(env);
    }
  });
});

describe("DELETE /api/messages/:id", () => {
  it("supprimer une branche latérale : la feuille affichée ne change pas", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }], plainText: "Titre" });
    try {
      const sid = await registerUser(env.app, "alice");
      const { conversationId, byTurn } = await sixTurns(env, sid);

      // Édition → u2bis + a2bis ; la feuille est a2bis (sous-arbre de u2bis).
      await editMessage(env, sid, conversationId, byTurn[0].user.id);
      const avant = await getConversation(env, sid, conversationId);
      expect(avant.messages).toHaveLength(8);

      // Suppression de u2 (latéral) : la feuille doit rester inchangée.
      const res = await env.app.inject({
        method: "DELETE",
        url: `/api/messages/${byTurn[1].user.id}`,
        headers: { cookie: sid },
      });
      expect(res.statusCode).toBe(200);
      expect(conversationRow(env, conversationId).current_leaf_id).toBe(avant.current_leaf_id);

      const detail = await getConversation(env, sid, conversationId);
      expect(detail.messages).toHaveLength(4); // u1, a1, u2bis, a2bis
    } finally {
      await teardown(env);
    }
  });

  it("supprimer sans frère : la feuille remonte au parent ; racine : plus de fil", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }] });
    try {
      const sid = await registerUser(env.app, "alice");
      const { conversationId, byTurn } = await sixTurns(env, sid);

      // Suppression de la dernière réponse (aucun frère) → feuille = u3.
      let res = await env.app.inject({
        method: "DELETE",
        url: `/api/messages/${byTurn[2].assistant.id}`,
        headers: { cookie: sid },
      });
      expect(res.statusCode).toBe(200);
      expect(conversationRow(env, conversationId).current_leaf_id).toBe(byTurn[2].user.id);

      // Suppression de la racine → plus de fil affiché.
      res = await env.app.inject({
        method: "DELETE",
        url: `/api/messages/${byTurn[0].user.id}`,
        headers: { cookie: sid },
      });
      expect(res.statusCode).toBe(200);
      expect(conversationRow(env, conversationId).current_leaf_id).toBeNull();
    } finally {
      await teardown(env);
    }
  });

  it("message d'un autre : 404 et rien ne bouge", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const bob = await registerUser(env.app, "bob");
      const { conversationId, byTurn } = await sixTurns(env, alice);

      const res = await env.app.inject({
        method: "DELETE",
        url: `/api/messages/${byTurn[0].user.id}`,
        headers: { cookie: bob },
      });
      expect(res.statusCode).toBe(404);
      expect(conversationRow(env, conversationId).current_leaf_id).toBe(byTurn[2].assistant.id);
    } finally {
      await teardown(env);
    }
  });
});

describe("scénario d'acceptation : édition du 2e message", () => {
  it("nouvelle branche 2/2, suite régénérée, ancienne suite intacte en 1/2", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }], plainText: "Titre" });
    try {
      const sid = await registerUser(env.app, "alice");
      const { conversationId, byTurn } = await sixTurns(env, sid);
      const [, tour2, tour3] = byTurn;

      // Édition de u2 (parentId = u1) : nouveau frère u2bis + réponse a2bis.
      const u2bis = await editMessage(env, sid, conversationId, byTurn[0].user.id);
      const detail = await getConversation(env, sid, conversationId);
      expect(detail.messages).toHaveLength(8);

      // u2bis est bien le frère de u2 ; l'ancienne suite est intacte sous u2.
      const u2bisRow = detail.messages.find((m) => m.id === u2bis);
      expect(u2bisRow?.parent_id).toBe(byTurn[0].user.id);
      const freres = detail.messages.filter((m) => m.parent_id === byTurn[0].user.id);
      expect(freres).toHaveLength(2);
      expect(detail.messages.find((m) => m.id === tour2.assistant.id)?.parent_id).toBe(tour2.user.id);
      expect(detail.messages.find((m) => m.id === tour3.user.id)?.parent_id).toBe(tour2.assistant.id);

      // La feuille est la nouvelle réponse ; on peut revenir à l'ancienne branche.
      expect(detail.current_leaf_id).not.toBeNull();
      const leaf = detail.messages.find((m) => m.id === detail.current_leaf_id);
      expect(leaf?.role).toBe("assistant");
      expect(leaf?.parent_id).toBe(u2bis);

      const retour = await putLeaf(env, sid, conversationId, tour2.user.id);
      expect(retour.body).toEqual({ current_leaf_id: tour3.assistant.id });
    } finally {
      await teardown(env);
    }
  });

  it("éditer le premier message : nouveau frère de niveau racine (parentId null)", async () => {
    const env = await buildEnv({ deltas: [{ content: "réponse" }], plainText: "Titre" });
    try {
      const sid = await registerUser(env.app, "alice");
      const { conversationId, byTurn } = await sixTurns(env, sid);

      // Édition de u1 (racine) : `parentId: null` → nouveau frère de niveau racine.
      const u1bis = await editMessage(env, sid, conversationId, null, "u1bis");
      const detail = await getConversation(env, sid, conversationId);
      expect(detail.messages).toHaveLength(8);

      const u1bisRow = detail.messages.find((m) => m.id === u1bis);
      expect(u1bisRow?.parent_id).toBeNull();
      const racines = detail.messages.filter((m) => m.parent_id === null);
      expect(racines).toHaveLength(2);

      // L'ancien fil est intact sous u1 ; la feuille est la nouvelle réponse.
      expect(
        detail.messages.find((m) => m.id === byTurn[0].assistant.id)?.parent_id,
      ).toBe(byTurn[0].user.id);
      const leaf = detail.messages.find((m) => m.id === detail.current_leaf_id);
      expect(leaf?.role).toBe("assistant");
      expect(leaf?.parent_id).toBe(u1bis);
    } finally {
      await teardown(env);
    }
  });
});