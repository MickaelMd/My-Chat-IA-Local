import { describe, expect, it } from "vitest";
import type { CharacterDTO, ConversationDetailDTO, SseEvent } from "@chat-local/shared";
import { deadModelUrl, readSseEvents, waitFor } from "./mock-model.js";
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

const FULL_TEXT = "Bonjour ! Comment puis-je aider ?";

/** Crée un personnage via l'API (premier message « Bonjour ! » par défaut). */
async function createCharacter(env: Env, sid: string): Promise<CharacterDTO> {
  const response = await env.app.inject({
    method: "POST",
    url: "/api/rp/characters",
    headers: { cookie: sid },
    payload: {
      name: "Aria",
      tagline: "Détective du futur.",
      description: "Détective lucide et bienveillante.",
      firstMessage: "Bonjour !",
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

describe("POST /api/conversations/:id/messages", () => {
  it("relaie les événements SSE et enregistre les deux messages", async () => {
    const env = await buildEnv({
      deltas: [
        { reasoning_content: "Je réfléchis…" },
        { content: "Bonjour ! " },
        { content: "Comment puis-je aider ?" },
      ],
    });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);

      const response = await sendMessage(env, sid, conversation.id, "Salut");
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/event-stream");

      const events = await readSseEvents(response);
      const types = events.map((event) => event.type);
      expect(types).toEqual(["user_message", "assistant_start", "reasoning", "delta", "delta", "done"]);

      const userEvent = events[0];
      const doneEvent = events[events.length - 1];
      if (userEvent.type !== "user_message" || doneEvent.type !== "done") throw new Error("inattendu");
      expect(userEvent.message.role).toBe("user");
      expect(userEvent.message.content).toBe("Salut");
      expect(userEvent.message.status).toBe("complete");
      expect(doneEvent.message.role).toBe("assistant");
      expect(doneEvent.message.content).toBe(FULL_TEXT);
      expect(doneEvent.message.reasoning).toBe("Je réfléchis…");
      expect(doneEvent.message.status).toBe("complete");
      expect(doneEvent.message.parent_id).toBe(userEvent.message.id);

      // En base : la conversation pointe vers la réponse, les messages sont complets.
      const row = conversationRow(env, conversation.id);
      expect(row.current_leaf_id).toBe(doneEvent.message.id);
      expect(messageRow(env, doneEvent.message.id).status).toBe("complete");

      // L'appel non streamé du titre automatique a bien eu lieu.
      expect(env.mock.requests.some((request) => !request.stream)).toBe(true);
    } finally {
      await teardown(env);
    }
  });

  it("envoie au modèle le prompt système puis le chemin des messages", async () => {
    const env = await buildEnv(
      { deltas: [{ content: "réponse" }], plainText: "Titre" },
      "Tu es un test.",
    );
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);

      await readSseEvents(await sendMessage(env, sid, conversation.id, "premier message"));
      await readSseEvents(await sendMessage(env, sid, conversation.id, "deuxième message"));

      const streams = env.mock.requests.filter((request) => request.stream);
      expect(streams).toHaveLength(2);
      expect(streams[1].messages).toEqual([
        { role: "system", content: "Tu es un test." },
        { role: "user", content: "premier message" },
        { role: "assistant", content: "réponse" },
        { role: "user", content: "deuxième message" },
      ]);
    } finally {
      await teardown(env);
    }
  });

  it("accepte un parentId explicite (édition = nouveau frère)", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }], plainText: "Titre" });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);

      const first = await readSseEvents(await sendMessage(env, sid, conversation.id, "un"));
      const userOne = first[0];
      if (userOne.type !== "user_message") throw new Error("inattendu");

      const response = await fetch(
        `${env.baseUrl}/api/conversations/${conversation.id}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: sid },
          body: JSON.stringify({ parentId: userOne.message.id, content: "deux" }),
        },
      );
      await readSseEvents(response);

      const second = env.db
        .prepare("SELECT id, parent_id FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY created_at DESC, rowid DESC LIMIT 1")
        .get(conversation.id) as { id: string; parent_id: string | null };
      expect(second.parent_id).toBe(userOne.message.id);
    } finally {
      await teardown(env);
    }
  });

  it("modèle éteint : événement error, statut error et serveur intact", async () => {
    const env = await buildEnv({ deltas: [] });
    await env.mock.close(); // le faux modèle est hors service
    env.config.LLM_BASE_URL = await deadModelUrl();
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);

      const response = await sendMessage(env, sid, conversation.id, "Salut");
      const events = await readSseEvents(response);
      const last = events[events.length - 1];
      expect(last.type).toBe("error");
      if (last.type !== "error") throw new Error("inattendu");
      expect(last.error).toContain("injoignable");

      const done = events.find((event) => event.type === "assistant_start");
      if (done?.type !== "assistant_start") throw new Error("inattendu");
      expect(messageRow(env, done.message.id).status).toBe("error");

      // Le serveur répond toujours.
      const health = await env.app.inject({ method: "GET", url: "/api/conversations", headers: { cookie: sid } });
      expect(health.statusCode).toBe(200);
    } finally {
      await teardown(env);
    }
  });

  it("modèle en panne (500) : message d'erreur lisible", async () => {
    const env = await buildEnv({ status: 500 });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);

      const events = await readSseEvents(await sendMessage(env, sid, conversation.id, "Salut"));
      const last = events[events.length - 1];
      expect(last.type).toBe("error");
      if (last.type !== "error") throw new Error("inattendu");
      expect(last.error).toContain("500");
      expect(last.error).toContain("panne simulée");
    } finally {
      await teardown(env);
    }
  });

  it("stop : la réponse partielle est enregistrée en stopped", async () => {
    const env = await buildEnv({
      deltas: Array.from({ length: 20 }, () => ({ content: "mot " })),
      delayMs: 40,
    });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);

      const abort = new AbortController();
      const response = await sendMessage(env, sid, conversation.id, "Salut", { signal: abort.signal });
      const reader = response.body?.getReader();
      if (!reader) throw new Error("pas de flux");

      // On attend le premier fragment, puis on coupe.
      const decoder = new TextDecoder();
      let buffer = "";
      while (!buffer.includes("delta")) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      abort.abort();

      await waitFor(() => {
        const row = conversationRow(env, conversation.id);
        if (row.current_leaf_id === null) return false;
        return messageRow(env, row.current_leaf_id).status === "stopped";
      });

      const row = conversationRow(env, conversation.id);
      if (row.current_leaf_id === null) throw new Error("feuille absente");
      const assistant = messageRow(env, row.current_leaf_id);
      expect(assistant.content.startsWith("mot ")).toBe(true);
      expect(assistant.content.length).toBeLessThan(20 * "mot ".length);
    } finally {
      await teardown(env);
    }
  });

  it("titre automatique après la première réponse, nettoyé", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }], plainText: '  « Titre généré »  ' });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);

      await readSseEvents(await sendMessage(env, sid, conversation.id, "Parle-moi de Paris"));
      await waitFor(() => conversationRow(env, conversation.id).title !== null);
      expect(conversationRow(env, conversation.id).title).toBe("Titre généré");
    } finally {
      await teardown(env);
    }
  });

  it("ne pose pas de titre si la conversation a déjà été renommée", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }], plainText: "Titre pirate" });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);
      await env.app.inject({
        method: "PATCH",
        url: `/api/conversations/${conversation.id}`,
        headers: { cookie: sid },
        payload: { title: "Mon titre" },
      });

      await readSseEvents(await sendMessage(env, sid, conversation.id, "Salut"));
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(conversationRow(env, conversation.id).title).toBe("Mon titre");
      expect(env.mock.requests.every((request) => request.stream)).toBe(true);
    } finally {
      await teardown(env);
    }
  });

  it("validation : contenu vide, parentId inconnu, conversation d'un autre", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const bob = await registerUser(env.app, "bob");
      const conversation = await createConversation(env.app, alice);

      const vide = await sendMessage(env, alice, conversation.id, "   ");
      expect(vide.status).toBe(400);

      const inconnu = await fetch(`${env.baseUrl}/api/conversations/${conversation.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: alice },
        body: JSON.stringify({ parentId: "message-inexistant", content: "salut" }),
      });
      expect(inconnu.status).toBe(400);
      expect(((await inconnu.json()) as { error: string }).error).toBe("Message parent introuvable.");

      const pirate = await sendMessage(env, bob, conversation.id, "salut");
      expect(pirate.status).toBe(404);
    } finally {
      await teardown(env);
    }
  });

  it("en mode RP, un contenu vide continue l'histoire sans message utilisateur", async () => {
    const env = await buildEnv({ deltas: [{ content: "Suite…" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const character = await createCharacter(env, alice);
      const detail = await createDiscussion(env, alice, character.id);
      const firstId = detail.messages[0].id;

      const response = await fetch(
        `${env.baseUrl}/api/conversations/${detail.conversation.id}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: alice },
          body: JSON.stringify({ content: "" }),
        },
      );
      expect(response.status).toBe(200);
      const events = await readSseEvents(response);
      // Pas d'événement `user_message` : aucun message utilisateur n'est créé.
      expect(events.map((event) => event.type)).toEqual(["assistant_start", "delta", "done"]);

      const start = events[0];
      const done = events[events.length - 1];
      if (start.type !== "assistant_start" || done.type !== "done") throw new Error("inattendu");
      expect(start.message.parent_id).toBe(firstId); // continuation de la feuille
      expect(done.message.content).toBe("Suite…");

      // En base : la continuation est enfant du premier message, plus de message user.
      const counts = env.db
        .prepare(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN role = 'user' THEN 1 ELSE 0 END) AS users
           FROM messages WHERE conversation_id = ?`,
        )
        .get(detail.conversation.id) as { total: number; users: number };
      expect(counts).toEqual({ total: 2, users: 0 });
      expect(conversationRow(env, detail.conversation.id).current_leaf_id).toBe(done.message.id);

      // Le modèle a reçu le contexte existant (premier message), sans nouveau message user.
      const streams = env.mock.requests.filter((request) => request.stream);
      expect(streams).toHaveLength(1);
      const sent = streams[0].messages;
      expect(sent[sent.length - 1]).toEqual({ role: "assistant", content: "Bonjour !" });
      // Pas de titre automatique : uniquement des requêtes streaming.
      expect(env.mock.requests.every((request) => request.stream)).toBe(true);
    } finally {
      await teardown(env);
    }
  });
});

describe("PATCH /api/messages/:id (messages de l'assistant en discussion RP)", () => {
  const USER_ERROR = "Seuls les messages de l'assistant peuvent être modifiés ici.";
  const NOT_RP_ERROR = "L'édition en place est réservée aux discussions de role play.";

  function updatedAtOf(env: Env, conversationId: string): number {
    const row = env.db
      .prepare("SELECT updated_at FROM conversations WHERE id = ?")
      .get(conversationId) as { updated_at: number };
    return row.updated_at;
  }

  function patchMessage(
    env: Env,
    sid: string,
    messageId: string,
    body: unknown,
  ): Promise<Response> {
    return fetch(`${env.baseUrl}/api/messages/${encodeURIComponent(messageId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie: sid },
      body: JSON.stringify(body),
    });
  }

  it("édite en place le premier message, sans déclencher de réponse", async () => {
    const env = await buildEnv({ deltas: [] });
    try {
      const alice = await registerUser(env.app, "alice");
      const character = await createCharacter(env, alice);
      const detail = await createDiscussion(env, alice, character.id);
      const rootId = detail.messages[0].id;
      // Ancien horodatage : preuve que le PATCH rafraîchit `updated_at`.
      const old = Date.now() - 60_000;
      env.db
        .prepare("UPDATE conversations SET updated_at = ? WHERE id = ?")
        .run(old, detail.conversation.id);

      const response = await patchMessage(env, alice, rootId, { content: "Salut à toi !" });
      expect(response.status).toBe(200);
      const dto = (await response.json()) as {
        id: string;
        role: string;
        content: string;
      };
      expect(dto).toMatchObject({ id: rootId, role: "assistant", content: "Salut à toi !" });

      expect(messageRow(env, rootId).content).toBe("Salut à toi !");
      // Aucune réponse déclenchée : le premier message reste le seul message.
      const count = env.db
        .prepare("SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ?")
        .get(detail.conversation.id) as { n: number };
      expect(count.n).toBe(1);
      expect(updatedAtOf(env, detail.conversation.id)).toBeGreaterThan(old);
    } finally {
      await teardown(env);
    }
  });

  it("édite en place une réponse intermédiaire, la suite est conservée", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }], plainText: "Titre" });
    try {
      const alice = await registerUser(env.app, "alice");
      const character = await createCharacter(env, alice);
      const detail = await createDiscussion(env, alice, character.id);
      // Deux tours : premier message → user1 → assistant1 → user2 → assistant2.
      const tour1 = await sendMessage(env, alice, detail.conversation.id, "Salut");
      expect(tour1.status).toBe(200);
      await tour1.text(); // vide le flux (titre automatique inclus) avant de continuer
      const second = await sendMessage(env, alice, detail.conversation.id, "Autre chose");
      expect(second.status).toBe(200);
      await second.text();

      const byRole = (role: "user" | "assistant"): { id: string; parent_id: string | null }[] =>
        env.db
          .prepare(
            "SELECT id, parent_id FROM messages WHERE conversation_id = ? AND role = ? ORDER BY created_at",
          )
          .all(detail.conversation.id, role) as { id: string; parent_id: string | null }[];
      const assistants = byRole("assistant");
      const users = byRole("user");
      const premier = assistants[0];
      const assistant1 = assistants[1];
      const assistant2 = assistants[2];
      const user1 = users[0];
      const user2 = users[1];
      expect(user1.parent_id).toBe(premier.id);
      expect(user2.parent_id).toBe(assistant1.id);

      const response = await patchMessage(env, alice, assistant1.id, {
        content: "Réponse corrigée !",
      });
      expect(response.status).toBe(200);
      expect(((await response.json()) as { content: string }).content).toBe(
        "Réponse corrigée !",
      );

      // La réponse est modifiée en place, la suite du fil est intacte.
      expect(messageRow(env, assistant1.id).content).toBe("Réponse corrigée !");
      expect(messageRow(env, assistant2.id).content).toBe("ok");
      expect(messageRow(env, user2.id).content).toBe("Autre chose");
      expect(user2.parent_id).toBe(assistant1.id);
      const count = env.db
        .prepare("SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ?")
        .get(detail.conversation.id) as { n: number };
      expect(count.n).toBe(5);
      // Aucune réponse déclenchée : la feuille courante n'a pas bougé.
      expect(conversationRow(env, detail.conversation.id).current_leaf_id).toBe(assistant2.id);
    } finally {
      await teardown(env);
    }
  });

  it("refuse un message utilisateur (400 en français)", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, alice);
      const sent = await sendMessage(env, alice, conversation.id, "Salut");
      expect(sent.status).toBe(200);

      const userMessage = env.db
        .prepare(
          "SELECT id FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY created_at",
        )
        .all(conversation.id) as { id: string }[];

      const onUser = await patchMessage(env, alice, userMessage[0].id, { content: "édité" });
      expect(onUser.status).toBe(400);
      expect(((await onUser.json()) as { error: string }).error).toBe(USER_ERROR);

      // Contenu inchangé.
      expect(messageRow(env, userMessage[0].id).content).toBe("Salut");
    } finally {
      await teardown(env);
    }
  });

  it("refuse l'édition en place en mode chat (400 en français)", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, alice);
      const sent = await sendMessage(env, alice, conversation.id, "Salut");
      expect(sent.status).toBe(200);
      await sent.text(); // vide le flux (réponse « ok » terminée) avant de vérifier

      const reply = env.db
        .prepare(
          "SELECT id FROM messages WHERE conversation_id = ? AND role = 'assistant' ORDER BY created_at",
        )
        .all(conversation.id) as { id: string }[];

      const response = await patchMessage(env, alice, reply[0].id, { content: "édité" });
      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBe(NOT_RP_ERROR);

      // Contenu inchangé.
      expect(messageRow(env, reply[0].id).content).toBe("ok");
    } finally {
      await teardown(env);
    }
  });

  it("validation : contenu vide (400), message introuvable ou d'un autre (404)", async () => {
    const env = await buildEnv({ deltas: [] });
    try {
      const alice = await registerUser(env.app, "alice");
      const bob = await registerUser(env.app, "bob");
      const character = await createCharacter(env, alice);
      const detail = await createDiscussion(env, alice, character.id);
      const rootId = detail.messages[0].id;

      const vide = await patchMessage(env, alice, rootId, { content: "   " });
      expect(vide.status).toBe(400);
      expect(((await vide.json()) as { error: string }).error).toBe(
        "Le message ne peut pas être vide.",
      );

      const inconnu = await patchMessage(env, alice, "message-inexistant", { content: "x" });
      expect(inconnu.status).toBe(404);
      expect(((await inconnu.json()) as { error: string }).error).toBe("Message introuvable.");

      const pirate = await patchMessage(env, bob, rootId, { content: "x" });
      expect(pirate.status).toBe(404);

      // Le contenu initial n'a pas bougé.
      expect(messageRow(env, rootId).content).toBe("Bonjour !");
    } finally {
      await teardown(env);
    }
  });
});

/** Garde-fou : le type SseEvent reste utilisable tel quel dans les tests. */
export type { SseEvent };