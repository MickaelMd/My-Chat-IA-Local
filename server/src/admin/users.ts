import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import type { ApiError } from "@chat-local/shared";
import {
  clearUserBan,
  countActiveAdminUsers,
  deleteUser,
  findUserById,
  listUsers,
  setUserAdmin,
  setUserBan,
  toUserDTO,
} from "../db/users.js";

const USER_NOT_FOUND: ApiError = { error: "Utilisateur introuvable." };
const LAST_ADMIN: ApiError = { error: "Impossible de retirer le dernier administrateur." };
const LAST_ADMIN_DELETE: ApiError = {
  error: "Impossible de supprimer le dernier administrateur.",
};
const LAST_ADMIN_BAN: ApiError = { error: "Impossible de bannir le dernier administrateur." };
const DELETE_SELF: ApiError = { error: "Impossible de supprimer votre propre compte." };
const BAN_SELF: ApiError = { error: "Impossible de bannir votre propre compte." };

const setAdminSchema = z.object({
  isAdmin: z.boolean({ message: "« isAdmin » (booléen) est requis." }),
});

/** Durée maximale d'un ban : un an, en minutes. */
const BAN_MAX_MINUTES = 60 * 24 * 365;

const banSchema = z.object({
  minutes: z
    .number({ message: "« minutes » (entier) est requis." })
    .int("« minutes » doit être un entier.")
    .min(1, "« minutes » doit valoir au moins 1.")
    .max(BAN_MAX_MINUTES, "« minutes » : 525 600 maximum (un an)."),
});

/**
 * Routes admin — comptes (phase 12) : liste, droit administrateur, bans
 * temporaires et suppression depuis la page administration. `ADMIN_USERNAMES`
 * du `.env` n'est qu'un **semis** au démarrage (il promeut, il ne rétrograde
 * plus) : la base est la source de vérité. Garde-fous : le dernier
 * administrateur actif ne peut être ni rétrogradé, ni banni, ni supprimé
 * (400), et personne ne peut se supprimer ni se bannir lui-même.
 */
export async function registerAdminUserRoutes(
  app: FastifyInstance,
  deps: { db: Database },
): Promise<void> {
  const { db } = deps;

  app.get("/api/admin/users", async (_request, reply) => {
    return reply.send(listUsers(db).map(toUserDTO));
  });

  app.patch<{ Params: { id: string } }>("/api/admin/users/:id", async (request, reply) => {
    const parsed = setAdminSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }

    const userId = Number(request.params.id);
    const existing = Number.isInteger(userId) ? findUserById(db, userId) : undefined;
    if (existing === undefined) return reply.code(404).send(USER_NOT_FOUND);

    // Jamais zéro administrateur actif : le dernier ne peut pas se faire
    // rétrograder (les comptes bannis ne comptent pas : ils ne peuvent rien faire).
    if (!parsed.data.isAdmin && existing.is_admin === 1 && countActiveAdminUsers(db, Date.now()) <= 1) {
      return reply.code(400).send(LAST_ADMIN);
    }

    setUserAdmin(db, userId, parsed.data.isAdmin);
    const updated = findUserById(db, userId);
    if (updated === undefined) return reply.code(404).send(USER_NOT_FOUND);
    return reply.send(toUserDTO(updated));
  });

  /** Suppression du compte : tout part en cascade SQLite (sessions, conversations…). */
  app.delete<{ Params: { id: string } }>("/api/admin/users/:id", async (request, reply) => {
    const userId = Number(request.params.id);
    const existing = Number.isInteger(userId) ? findUserById(db, userId) : undefined;
    if (existing === undefined) return reply.code(404).send(USER_NOT_FOUND);

    if (request.user?.id === userId) return reply.code(400).send(DELETE_SELF);
    if (existing.is_admin === 1 && countActiveAdminUsers(db, Date.now()) <= 1) {
      return reply.code(400).send(LAST_ADMIN_DELETE);
    }

    deleteUser(db, userId);
    return reply.send({ ok: true } as const);
  });

  /** Ban temporaire : le compte est refusé (403) jusqu'à l'échéance, puis revient. */
  app.post<{ Params: { id: string } }>("/api/admin/users/:id/ban", async (request, reply) => {
    const parsed = banSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0].message } satisfies ApiError);
    }

    const userId = Number(request.params.id);
    const existing = Number.isInteger(userId) ? findUserById(db, userId) : undefined;
    if (existing === undefined) return reply.code(404).send(USER_NOT_FOUND);

    if (request.user?.id === userId) return reply.code(400).send(BAN_SELF);
    if (existing.is_admin === 1 && countActiveAdminUsers(db, Date.now()) <= 1) {
      return reply.code(400).send(LAST_ADMIN_BAN);
    }

    setUserBan(db, userId, Date.now() + parsed.data.minutes * 60_000);
    const updated = findUserById(db, userId);
    if (updated === undefined) return reply.code(404).send(USER_NOT_FOUND);
    return reply.send(toUserDTO(updated));
  });

  /** Lève le ban éventuel (idempotent : pas d'erreur si le compte n'est pas banni). */
  app.delete<{ Params: { id: string } }>("/api/admin/users/:id/ban", async (request, reply) => {
    const userId = Number(request.params.id);
    const existing = Number.isInteger(userId) ? findUserById(db, userId) : undefined;
    if (existing === undefined) return reply.code(404).send(USER_NOT_FOUND);

    clearUserBan(db, userId);
    const updated = findUserById(db, userId);
    if (updated === undefined) return reply.code(404).send(USER_NOT_FOUND);
    return reply.send(toUserDTO(updated));
  });
}