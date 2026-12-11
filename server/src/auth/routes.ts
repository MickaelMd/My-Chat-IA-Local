import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Database } from "better-sqlite3";
import { compare, hash } from "bcryptjs";
import { z } from "zod";
import type { ApiError, UserDTO } from "@chat-local/shared";
import { createUser, findUserByUsername, toUserDTO, touchUserLastSeen } from "../db/users.js";
import { createSession, deleteSession } from "../db/sessions.js";
import { banMessageFor, UNAUTHORIZED } from "./guard.js";

export const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours
export const BCRYPT_ROUNDS = 10;

const credentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Le nom d'utilisateur doit contenir au moins 3 caractères.")
    .max(32, "Le nom d'utilisateur doit contenir au plus 32 caractères."),
  password: z.string().min(8, "Le mot de passe doit contenir au moins 8 caractères."),
});

type Credentials = z.infer<typeof credentialsSchema>;

/** Valide le corps d'une requête d'authentification ; message français sinon. */
function parseCredentials(body: unknown): { ok: true; data: Credentials } | { ok: false; error: string } {
  const result = credentialsSchema.safeParse(body);
  if (!result.success) {
    return { ok: false, error: result.error.issues[0].message };
  }
  return { ok: true, data: result.data };
}

/** Crée une session en base et pose le cookie `sid` (httpOnly, sameSite=lax, 30 jours). */
function startSession(db: Database, reply: FastifyReply, userId: number): void {
  const id = randomUUID();
  createSession(db, id, userId, Date.now() + SESSION_DURATION_MS);
  void reply.setCookie("sid", id, {
    httpOnly: true,
    sameSite: "lax",
    secure: false, // site servi en HTTP sur le réseau local
    path: "/",
    maxAge: SESSION_DURATION_MS / 1000,
  });
}

export interface AuthRoutesDeps {
  db: Database;
  allowRegister: boolean;
  /**
   * Comptes administrateurs attendus (phase 12, `ADMIN_USERNAMES`) : un
   * nouveau compte dont le nom figure dans la liste est créé admin.
   */
  adminUsernames?: readonly string[];
}

export async function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): Promise<void> {
  app.post("/api/auth/register", async (request, reply) => {
    if (!deps.allowRegister) {
      const error: ApiError = { error: "L'inscription est désactivée sur cette instance." };
      return reply.code(403).send(error);
    }

    const parsed = parseCredentials(request.body);
    if (!parsed.ok) {
      const error: ApiError = { error: parsed.error };
      return reply.code(400).send(error);
    }
    const { username, password } = parsed.data;

    if (findUserByUsername(deps.db, username)) {
      const error: ApiError = { error: "Ce nom d'utilisateur est déjà pris." };
      return reply.code(409).send(error);
    }

    const passwordHash = await hash(password, BCRYPT_ROUNDS);
    // Nom listé dans ADMIN_USERNAMES : le compte naît administrateur (phase 12).
    const isAdmin = (deps.adminUsernames ?? []).includes(username);
    let user;
    try {
      user = createUser(deps.db, username, passwordHash, isAdmin);
    } catch {
      // Course entre deux inscriptions simultanées : contrainte UNIQUE violée.
      const error: ApiError = { error: "Ce nom d'utilisateur est déjà pris." };
      return reply.code(409).send(error);
    }

    startSession(deps.db, reply, user.id);
    const dto: UserDTO = toUserDTO(user);
    return reply.code(201).send(dto);
  });

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = parseCredentials(request.body);
    if (!parsed.ok) {
      const error: ApiError = { error: parsed.error };
      return reply.code(400).send(error);
    }
    const { username, password } = parsed.data;

    const row = findUserByUsername(deps.db, username);
    const valid = row ? await compare(password, row.password_hash) : false;
    if (!row || !valid) {
      // Même message qu'un utilisateur inexistant : pas d'énumération de comptes.
      const error: ApiError = { error: "Identifiants invalides." };
      return reply.code(401).send(error);
    }

    // Compte banni : identifiants valides mais connexion refusée, message
    // français avec la date d'échéance (pas d'énumération : les identifiants
    // ont déjà été vérifiés).
    const ban = banMessageFor(row);
    if (ban !== null) {
      const error: ApiError = { error: ban };
      return reply.code(403).send(error);
    }

    startSession(deps.db, reply, row.id);
    // La connexion compte comme une utilisation du site (anti-spam 60 s inclus).
    touchUserLastSeen(deps.db, row);
    const dto: UserDTO = toUserDTO(row);
    return reply.send(dto);
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const sid = request.cookies.sid;
    if (sid) {
      deleteSession(deps.db, sid);
    }
    void reply.clearCookie("sid", { httpOnly: true, sameSite: "lax", secure: false, path: "/" });
    return reply.send({ ok: true });
  });

  app.get("/api/auth/me", async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send(UNAUTHORIZED);
    }
    return request.user;
  });
}