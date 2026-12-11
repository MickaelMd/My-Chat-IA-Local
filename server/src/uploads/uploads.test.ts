import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { UploadResponse } from "@chat-local/shared";
import { readSseEvents } from "../conversations/mock-model.js";
import {
  buildEnv,
  createConversation,
  registerUser,
  sendMessage,
  teardown,
  uploadImage,
  type Env,
} from "../conversations/test-utils.js";
import { TOO_LARGE_ERROR, UNSUPPORTED_TYPE_ERROR, UPLOAD_MAX_BYTES } from "./files.js";

interface AttachmentRow {
  id: string;
  message_id: string | null;
  filename: string;
  mime: string;
  path: string;
}

function attachmentRows(env: Env): AttachmentRow[] {
  return env.db
    .prepare("SELECT id, message_id, filename, mime, path FROM attachments")
    .all() as AttachmentRow[];
}

describe("POST /api/uploads", () => {
  it("enregistre une image sous un nom aléatoire et la sert à son propriétaire", async () => {
    const env = await buildEnv({});
    try {
      const sid = await registerUser(env.app, "alice");
      const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
      const form = new FormData();
      form.append("file", new Blob([bytes], { type: "image/png" }), "capture d'écran.png");
      const response = await fetch(`${env.baseUrl}/api/uploads`, {
        method: "POST",
        headers: { cookie: sid },
        body: form,
      });

      expect(response.status).toBe(201);
      const body = (await response.json()) as UploadResponse;
      expect(body.mime).toBe("image/png");
      expect(body.filename).toBe("capture d'écran.png");
      expect(body.size).toBe(bytes.length);
      expect(body.url).toBe(`/api/uploads/${body.id}`);

      // Le fichier sur disque porte un nom aléatoire dans `dataDir/uploads`.
      const rows = attachmentRows(env);
      expect(rows).toHaveLength(1);
      expect(rows[0].filename).toBe("capture d'écran.png");
      expect(path.dirname(rows[0].path)).toBe(path.join(env.dataDir, "uploads"));
      expect(path.basename(rows[0].path)).not.toContain("capture");
      expect(fs.readFileSync(rows[0].path)).toEqual(Buffer.from(bytes));

      // Le propriétaire relit son image avec son type.
      const file = await fetch(`${env.baseUrl}${body.url}`, { headers: { cookie: sid } });
      expect(file.status).toBe(200);
      expect(file.headers.get("content-type")).toContain("image/png");
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
    } finally {
      await teardown(env);
    }
  });

  it("refuse un type non autorisé avec un message clair", async () => {
    const env = await buildEnv({});
    try {
      const sid = await registerUser(env.app, "alice");
      const response = await uploadImage(env, sid, { mime: "image/gif" });
      expect(response.status).toBe(400);
      const body = (await response.json()) as { error: string };
      expect(body.error).toBe(UNSUPPORTED_TYPE_ERROR);
      expect(attachmentRows(env)).toHaveLength(0);
    } finally {
      await teardown(env);
    }
  });

  it("refuse un fichier trop gros (10 Mo max) avec un message clair", async () => {
    const env = await buildEnv({});
    try {
      const sid = await registerUser(env.app, "alice");
      const response = await uploadImage(env, sid, { sizeBytes: UPLOAD_MAX_BYTES + 1 });
      expect(response.status).toBe(413);
      const body = (await response.json()) as { error: string };
      expect(body.error).toBe(TOO_LARGE_ERROR);
      expect(attachmentRows(env)).toHaveLength(0);
    } finally {
      await teardown(env);
    }
  });

  it("refuse sans fichier et sans session", async () => {
    const env = await buildEnv({});
    try {
      const sid = await registerUser(env.app, "alice");
      const empty = await fetch(`${env.baseUrl}/api/uploads`, {
        method: "POST",
        headers: { cookie: sid },
        body: new FormData(),
      });
      expect(empty.status).toBe(400);

      // Requête non multipart : message clair, pas d'erreur technique.
      const json = await fetch(`${env.baseUrl}/api/uploads`, {
        method: "POST",
        headers: { cookie: sid, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(json.status).toBe(400);

      const anonymous = await uploadImage(env, "", {});
      expect(anonymous.status).toBe(401);
    } finally {
      await teardown(env);
    }
  });
});

describe("GET /api/uploads/:id", () => {
  it("est réservé au propriétaire (404 sinon, 401 sans session)", async () => {
    const env = await buildEnv({});
    try {
      const alice = await registerUser(env.app, "alice");
      const bob = await registerUser(env.app, "bob");
      const uploaded = (await (await uploadImage(env, alice)).json()) as UploadResponse;

      const owner = await fetch(`${env.baseUrl}${uploaded.url}`, { headers: { cookie: alice } });
      expect(owner.status).toBe(200);

      const intruder = await fetch(`${env.baseUrl}${uploaded.url}`, { headers: { cookie: bob } });
      expect(intruder.status).toBe(404);

      const anonymous = await fetch(`${env.baseUrl}${uploaded.url}`);
      expect(anonymous.status).toBe(401);
    } finally {
      await teardown(env);
    }
  });
});

describe("images dans les messages", () => {
  it("envoie l'image au modèle en data URL et la rattache au message", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }] });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);
      const uploaded = (await (await uploadImage(env, sid)).json()) as UploadResponse;

      const events = await readSseEvents(
        await sendMessage(env, sid, conversation.id, "que vois-tu ?", undefined, {
          attachmentIds: [uploaded.id],
        }),
      );
      expect(events[0].type).toBe("user_message");

      // Le modèle a reçu l'image en data URL dans le message utilisateur.
      const sent = env.mock.requests[0].messages.at(-1);
      expect(sent?.role).toBe("user");
      const parts = Array.isArray(sent?.content) ? sent.content : [];
      const image = parts.find((part) => part.type === "image_url");
      expect(image?.type).toBe("image_url");
      if (image?.type !== "image_url") throw new Error("image absente");
      expect(image.image_url.url.startsWith("data:image/png;base64,")).toBe(true);

      // Le message renvoyé au client porte la pièce jointe.
      const detail = await env.app.inject({
        method: "GET",
        url: `/api/conversations/${conversation.id}`,
        headers: { cookie: sid },
      });
      const body = (await detail.json()) as {
        messages: Array<{ role: string; content: string; attachments: UploadResponse[] }>;
      };
      const userMessage = body.messages.find((message) => message.role === "user");
      expect(userMessage?.attachments).toHaveLength(1);
      expect(userMessage?.attachments[0].id).toBe(uploaded.id);
      expect(userMessage?.attachments[0].url).toBe(uploaded.url);

      // La pièce jointe est rattachée au message en base.
      const rows = attachmentRows(env);
      expect(rows[0].message_id).not.toBeNull();
    } finally {
      await teardown(env);
    }
  });

  it("accepte un message uniquement images (contenu vide)", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }] });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);
      const uploaded = (await (await uploadImage(env, sid)).json()) as UploadResponse;

      const response = await sendMessage(env, sid, conversation.id, "", undefined, {
        attachmentIds: [uploaded.id],
      });
      const events = await readSseEvents(response);
      expect(events[0].type).toBe("user_message");

      const sent = env.mock.requests[0].messages.at(-1);
      const parts = Array.isArray(sent?.content) ? sent.content : [];
      expect(parts.some((part) => part.type === "image_url")).toBe(true);
    } finally {
      await teardown(env);
    }
  });

  it("refuse une pièce jointe inconnue, déjà utilisée ou d'un autre", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }] });
    try {
      const alice = await registerUser(env.app, "alice");
      const bob = await registerUser(env.app, "bob");
      const conversation = await createConversation(env.app, alice);
      const uploaded = (await (await uploadImage(env, alice)).json()) as UploadResponse;
      const bobImage = (await (await uploadImage(env, bob)).json()) as UploadResponse;

      // Image de quelqu'un d'autre.
      const foreign = await sendMessage(env, alice, conversation.id, "salut", undefined, {
        attachmentIds: [bobImage.id],
      });
      expect(foreign.status).toBe(400);

      // Identifiant inconnu.
      const unknown = await sendMessage(env, alice, conversation.id, "salut", undefined, {
        attachmentIds: ["00000000-0000-4000-8000-000000000000"],
      });
      expect(unknown.status).toBe(400);

      // Image déjà rattachée à un message.
      await readSseEvents(
        await sendMessage(env, alice, conversation.id, "avec image", undefined, {
          attachmentIds: [uploaded.id],
        }),
      );
      const reused = await sendMessage(env, alice, conversation.id, "encore", undefined, {
        attachmentIds: [uploaded.id],
      });
      expect(reused.status).toBe(400);
    } finally {
      await teardown(env);
    }
  });
});

describe("suppression des fichiers", () => {
  it("supprime le fichier quand on supprime le message", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }] });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);
      const uploaded = (await (await uploadImage(env, sid)).json()) as UploadResponse;
      const row = attachmentRows(env)[0];
      expect(fs.existsSync(row.path)).toBe(true);

      await readSseEvents(
        await sendMessage(env, sid, conversation.id, "regarde", undefined, {
          attachmentIds: [uploaded.id],
        }),
      );
      const messageId = attachmentRows(env)[0].message_id;
      expect(messageId).not.toBeNull();

      const deleted = await env.app.inject({
        method: "DELETE",
        url: `/api/messages/${messageId}`,
        headers: { cookie: sid },
      });
      expect(deleted.statusCode).toBe(200);
      expect(fs.existsSync(row.path)).toBe(false);
      expect(attachmentRows(env)).toHaveLength(0);
    } finally {
      await teardown(env);
    }
  });

  it("supprime les fichiers quand on supprime la conversation", async () => {
    const env = await buildEnv({ deltas: [{ content: "ok" }] });
    try {
      const sid = await registerUser(env.app, "alice");
      const conversation = await createConversation(env.app, sid);
      const uploaded = (await (await uploadImage(env, sid)).json()) as UploadResponse;
      const row = attachmentRows(env)[0];

      await readSseEvents(
        await sendMessage(env, sid, conversation.id, "regarde", undefined, {
          attachmentIds: [uploaded.id],
        }),
      );
      expect(fs.existsSync(row.path)).toBe(true);

      const deleted = await env.app.inject({
        method: "DELETE",
        url: `/api/conversations/${conversation.id}`,
        headers: { cookie: sid },
      });
      expect(deleted.statusCode).toBe(200);
      expect(fs.existsSync(row.path)).toBe(false);
      expect(attachmentRows(env)).toHaveLength(0);
    } finally {
      await teardown(env);
    }
  });
});