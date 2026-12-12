import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import type { HealthResponse } from "@chat-local/shared";
import { registerAuthGuard } from "./auth/guard.js";
import { registerAuthRoutes } from "./auth/routes.js";
import { registerSettingsRoutes } from "./auth/settings.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db/index.js";
import { deleteExpiredSessions } from "./db/sessions.js";
import { registerConversationRoutes } from "./conversations/routes.js";
import { registerMessageRoutes } from "./conversations/messages.js";
import { registerBranchRoutes } from "./conversations/branches.js";
import { registerUploadRoutes } from "./uploads/routes.js";
import { UPLOAD_MAX_BYTES } from "./uploads/files.js";
import { registerCharacterRoutes } from "./rp/characters.js";
import { registerDiscussionRoutes } from "./rp/discussions.js";
import { registerInstructionRoutes } from "./rp/instructions.js";
import { registerPersonaRoutes } from "./rp/personas.js";
import { registerModelStatusRoute } from "./model-status.js";
import { registerAdminRoutes } from "./admin/routes.js";
import { registerToolRoutes } from "./tools/routes.js";
import { registerConverterRoutes } from "./tools/converter/routes.js";
import { KNOWN_TOOLS } from "./tools/registry.js";
import { parseAdminUsernames, syncAdminUsers } from "./db/users.js";

const config = loadConfig();
const db = openDatabase(config.dbPath);
deleteExpiredSessions(db, Date.now());

// Phase 12 : ADMIN_USERNAMES est un **semis** des comptes admin au démarrage
// (il promeut les noms listés, il ne rétrograde personne) ; depuis la page
// administration (`/api/admin/users`), la base est la source de vérité.
const adminUsernames = parseAdminUsernames(config.ADMIN_USERNAMES);
syncAdminUsers(db, adminUsernames);

const here = path.dirname(fileURLToPath(import.meta.url));
// `src` et `dist` sont tous deux à un niveau sous `server` : même calcul des deux côtés.
const clientDir = path.resolve(here, "..", "..", "client", "dist");

const app = Fastify({ logger: true });

await app.register(cookie);
// Les images sont bornées à 10 Mo (phase 06). `throwFileSizeLimit: false` :
// c'est la route qui détecte le dépassement (`file.truncated` + comptage) et
// renvoie une erreur française claire (413), pas une erreur technique.
await app.register(multipart, {
  limits: { fileSize: UPLOAD_MAX_BYTES },
  throwFileSizeLimit: false,
});

registerAuthGuard(app, { db });
await registerAuthRoutes(app, { db, allowRegister: config.ALLOW_REGISTER, adminUsernames });
await registerSettingsRoutes(app, { db, dataDir: config.dataDir });
await registerConversationRoutes(app, { db, systemPrompt: config.SYSTEM_PROMPT });
await registerMessageRoutes(app, { db, config });
await registerBranchRoutes(app, { db, config });
await registerUploadRoutes(app, { db, dataDir: config.dataDir });
await registerCharacterRoutes(app, { db });
await registerDiscussionRoutes(app, { db });
await registerPersonaRoutes(app, { db });
await registerInstructionRoutes(app, { db });
await registerAdminRoutes(app, { db });
// Socle outils : `GET /api/tools` ne renvoie que les outils activés par
// l'admin (registre `KNOWN_TOOLS`).
await registerToolRoutes(app, { db, tools: KNOWN_TOOLS });
// Convertisseur d'image (phase 13) : conversion entièrement locale, sans
// état — aucune image n'est conservée (voir `tools/converter/`).
await registerConverterRoutes(app);
registerModelStatusRoute(app, {
  db,
  fallback: { baseUrl: config.LLM_BASE_URL, model: config.LLM_MODEL },
});

app.get("/api/health", async (): Promise<HealthResponse> => ({ ok: true }));

// En production (`npm start`), Fastify sert aussi le client compilé.
if (fs.existsSync(path.join(clientDir, "index.html"))) {
  await app.register(fastifyStatic, { root: clientDir });
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({ error: "Route introuvable" });
    }
    return reply.type("text/html").sendFile("index.html");
  });
}

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, "Arrêt en cours…");
  await app.close();
  db.close();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));