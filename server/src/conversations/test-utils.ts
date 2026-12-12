import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { OutgoingHttpHeaders } from "node:http";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import type { Database as DatabaseInstance } from "better-sqlite3";
import { expect } from "vitest";
import type { ConversationDTO } from "@chat-local/shared";
import { registerAuthGuard } from "../auth/guard.js";
import { registerAuthRoutes } from "../auth/routes.js";
import { registerSettingsRoutes } from "../auth/settings.js";
import { migrate } from "../db/index.js";
import { registerBranchRoutes } from "./branches.js";
import { registerConversationRoutes } from "./routes.js";
import { registerMessageRoutes, type MessageRoutesConfig } from "./messages.js";
import { registerUploadRoutes } from "../uploads/routes.js";
import { UPLOAD_MAX_BYTES } from "../uploads/files.js";
import { registerCharacterRoutes } from "../rp/characters.js";
import { registerDiscussionRoutes } from "../rp/discussions.js";
import { registerInstructionRoutes } from "../rp/instructions.js";
import { registerPersonaRoutes } from "../rp/personas.js";
import { registerModelStatusRoute } from "../model-status.js";
import { registerAdminRoutes } from "../admin/routes.js";
import { registerToolRoutes } from "../tools/routes.js";
import { registerConverterRoutes } from "../tools/converter/routes.js";
import { KNOWN_TOOLS, type ToolDefinition } from "../tools/registry.js";
import { startMockModel, type MockBehavior, type MockModel } from "./mock-model.js";

export interface Env {
  app: FastifyInstance;
  db: DatabaseInstance;
  mock: MockModel;
  baseUrl: string;
  config: MessageRoutesConfig;
  /** Dossier temporaire des images uploadées pendant les tests. */
  dataDir: string;
}

/** Environnement de test : faux modèle + application complète en base mémoire. */
export async function buildEnv(
  behavior: MockBehavior,
  systemPrompt = "",
  options: { adminUsernames?: string[]; tools?: readonly ToolDefinition[] } = {},
): Promise<Env> {
  const mock = await startMockModel(behavior);
  const config: MessageRoutesConfig = {
    LLM_BASE_URL: mock.baseUrl,
    LLM_MODEL: "modele-test",
    SYSTEM_PROMPT: systemPrompt,
  };
  const app = Fastify({
    // Fermeture immédiate des connexions keep-alive au `close()` des tests :
    // sinon `app.close()` attend la fin des connexions inactives (plusieurs
    // secondes par test).
    forceCloseConnections: true,
  });
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  migrate(db);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat-local-test-"));

  await app.register(cookie);
  await app.register(multipart, {
    limits: { fileSize: UPLOAD_MAX_BYTES },
    throwFileSizeLimit: false,
  });
  registerAuthGuard(app, { db });
  await registerAuthRoutes(app, {
    db,
    allowRegister: true,
    adminUsernames: options.adminUsernames ?? [],
  });
  await registerSettingsRoutes(app, { db, dataDir });
  await registerConversationRoutes(app, { db, systemPrompt });
  await registerMessageRoutes(app, { db, config });
  await registerBranchRoutes(app, { db, config });
  await registerUploadRoutes(app, { db, dataDir });
  await registerCharacterRoutes(app, { db });
  await registerDiscussionRoutes(app, { db });
  await registerPersonaRoutes(app, { db });
  await registerInstructionRoutes(app, { db });
  await registerAdminRoutes(app, { db, tools: options.tools ?? KNOWN_TOOLS });
  await registerToolRoutes(app, { db, tools: options.tools ?? KNOWN_TOOLS });
  // Convertisseur d'image (phase 13) : toujours enregistré (les routes sont
  // protégées par la session ; le registre ne pilote que la visibilité).
  await registerConverterRoutes(app);
  registerModelStatusRoute(app, {
    db,
    fallback: { baseUrl: config.LLM_BASE_URL, model: config.LLM_MODEL },
  });

  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return { app, db, mock, baseUrl: `http://127.0.0.1:${port}`, config, dataDir };
}

export async function teardown(env: Env): Promise<void> {
  await env.app.close();
  await env.mock.close();
  env.db.close();
  fs.rmSync(env.dataDir, { recursive: true, force: true });
}

export function cookieOf(headers: OutgoingHttpHeaders): string {
  const header = headers["set-cookie"];
  const raw = Array.isArray(header) ? header[0] : header;
  if (raw === undefined) throw new Error("Aucun cookie set-cookie renvoyé");
  return String(raw).split(";")[0];
}

export async function registerUser(app: FastifyInstance, username: string): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { username, password: "motdepasse123" },
  });
  expect(response.statusCode).toBe(201);
  return cookieOf(response.headers);
}

export async function createConversation(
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

export async function sendMessage(
  env: Env,
  sid: string,
  conversationId: string,
  content: string,
  init?: RequestInit,
  extraBody?: { attachmentIds?: string[] },
): Promise<Response> {
  return fetch(`${env.baseUrl}/api/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: sid },
    body: JSON.stringify({ content, ...extraBody }),
    ...init,
  });
}

/** Envoie une image par `POST /api/uploads` (multipart) ; renvoie la réponse brute. */
export async function uploadImage(
  env: Env,
  sid: string,
  options: { mime?: string; sizeBytes?: number; filename?: string } = {},
): Promise<Response> {
  const mime = options.mime ?? "image/png";
  const bytes = new Uint8Array(options.sizeBytes ?? 64);
  const form = new FormData();
  form.append(
    "file",
    new Blob([bytes], { type: mime }),
    options.filename ?? "capture.png",
  );
  return fetch(`${env.baseUrl}/api/uploads`, {
    method: "POST",
    headers: { cookie: sid },
    body: form,
  });
}

export function messageRow(
  env: Env,
  messageId: string,
): { status: string; content: string; reasoning: string | null; parent_id: string | null } {
  return env.db
    .prepare("SELECT status, content, reasoning, parent_id FROM messages WHERE id = ?")
    .get(messageId) as {
    status: string;
    content: string;
    reasoning: string | null;
    parent_id: string | null;
  };
}

export function conversationRow(
  env: Env,
  id: string,
): { title: string | null; current_leaf_id: string | null } {
  return env.db
    .prepare("SELECT title, current_leaf_id FROM conversations WHERE id = ?")
    .get(id) as { title: string | null; current_leaf_id: string | null };
}