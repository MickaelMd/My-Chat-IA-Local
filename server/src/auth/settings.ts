import type { FastifyInstance } from "fastify";
import type { Database } from "better-sqlite3";
import { compare, hash } from "bcryptjs";
import { z } from "zod";
import type { ApiError, ChangePasswordBody, DeleteAccountBody } from "@chat-local/shared";
import { deleteUser, findUserById, updatePasswordHash } from "../db/users.js";
import { attachmentPathsForUser } from "../db/attachments.js";
import { deleteUploadFiles } from "../uploads/files.js";
import { BCRYPT_ROUNDS } from "./routes.js";

const passwordSchema: z.ZodType<ChangePasswordBody> = z.object({
  currentPassword: z.string().min(1, "Saisissez votre mot de passe actuel."),
  newPassword: z.string().min(8, "Le nouveau mot de passe doit contenir au moins 8 caractères."),
});

const accountSchema: z.ZodType<DeleteAccountBody> = z.object({
  password: z.string().min(1, "Saisissez votre mot de passe pour confirmer."),
});

/** Valide un corps JSON ; renvoie le premier message d'erreur français sinon. */
function parseBody<T>(schema: z.ZodType<T>, body: unknown): { ok: true; data: T } | { ok: false; error: string } {
  const result = schema.safeParse(body);
  if (!result.success) {
    return { ok: false, error: result.error.issues[0].message };
  }
  return { ok: true, data: result.data };
}

/** Ligne utilisateur garantie par le hook d'authentification ; sinon `null`. */
function currentUserRow(db: Database, userId: number | undefined) {
  return userId === undefined ? undefined : findUserById(db, userId);
}

/**
 * Pages paramètres (route protégée par le hook d'authentification) :
 * - `POST /api/settings/password` : change le mot de passe après vérification
 *   de l'actuel (les autres sessions restent ouvertes) ;
 * - `DELETE /api/settings/account` : supprime le compte après vérification du
 *   mot de passe — tout part en cascade SQLite et les images sur disque sont
 *   retirées, puis la session courante est fermée.
 */
export async function registerSettingsRoutes(
  app: FastifyInstance,
  deps: { db: Database; dataDir: string },
): Promise<void> {
  app.post("/api/settings/password", async (request, reply) => {
    const user = currentUserRow(deps.db, request.user?.id);
    if (!user) {
      return reply.code(401).send({ error: "Session expirée ou invalide." } satisfies ApiError);
    }

    const parsed = parseBody(passwordSchema, request.body);
    if (!parsed.ok) {
      return reply.code(400).send({ error: parsed.error } satisfies ApiError);
    }
    const { currentPassword, newPassword } = parsed.data;

    const valid = await compare(currentPassword, user.password_hash);
    if (!valid) {
      return reply
        .code(403)
        .send({ error: "Mot de passe actuel incorrect." } satisfies ApiError);
    }

    const passwordHash = await hash(newPassword, BCRYPT_ROUNDS);
    updatePasswordHash(deps.db, user.id, passwordHash);
    return reply.send({ ok: true });
  });

  app.delete("/api/settings/account", async (request, reply) => {
    const user = currentUserRow(deps.db, request.user?.id);
    if (!user) {
      return reply.code(401).send({ error: "Session expirée ou invalide." } satisfies ApiError);
    }

    const parsed = parseBody(accountSchema, request.body);
    if (!parsed.ok) {
      return reply.code(400).send({ error: parsed.error } satisfies ApiError);
    }

    const valid = await compare(parsed.data.password, user.password_hash);
    if (!valid) {
      return reply
        .code(403)
        .send({ error: "Mot de passe incorrect." } satisfies ApiError);
    }

    // Fichiers d'images d'abord (la ligne en base part en cascade ensuite).
    const filePaths = attachmentPathsForUser(deps.db, user.id);
    deleteUser(deps.db, user.id);
    deleteUploadFiles(filePaths);

    // La session vient d'être supprimée en cascade ; on efface le cookie.
    void reply.clearCookie("sid", { httpOnly: true, sameSite: "lax", secure: false, path: "/" });
    return reply.send({ ok: true });
  });
}