import fs from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { MultipartFile } from "@fastify/multipart";
import type { Database } from "better-sqlite3";
import type { ApiError, UploadResponse } from "@chat-local/shared";
import { findOwnedAttachment, insertAttachment } from "../db/attachments.js";
import { currentUser } from "../conversations/routes.js";
import {
  TOO_LARGE_ERROR,
  UNSUPPORTED_TYPE_ERROR,
  UPLOAD_MAX_BYTES,
  extensionForMime,
  randomFileName,
  uploadPath,
} from "./files.js";

export interface UploadRoutesDeps {
  db: Database;
  /** Dossier de données (les images vivent dans `<dataDir>/uploads`). */
  dataDir: string;
}

const FILE_NOT_FOUND: ApiError = { error: "Fichier introuvable." };
const NO_FILE_ERROR: ApiError = { error: "Aucun fichier reçu." };

/** Lit le fichier multipart en bornant la taille à 10 Mo ; `null` si trop gros. */
async function readBounded(file: NodeJS.ReadableStream): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of file) {
    total += (chunk as Buffer).length;
    if (total > UPLOAD_MAX_BYTES) return null;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

/**
 * Envoi et lecture d'images (phase 06).
 *
 * `POST /api/uploads` : une image png/jpeg/webp de 10 Mo maximum, enregistrée
 * sous un nom aléatoire dans `DATA_DIR/uploads` ; le nom d'origine n'est conservé
 * qu'en base (affichage). `GET /api/uploads/:id` : réservée au propriétaire
 * (404 uniforme sinon — pas de fuite d'existence, comme le reste de l'API).
 */
export async function registerUploadRoutes(
  app: FastifyInstance,
  deps: UploadRoutesDeps,
): Promise<void> {
  const { db, dataDir } = deps;
  const uploadsDir = path.join(dataDir, "uploads");

  app.post("/api/uploads", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    // Requête non multipart (ou flux illisible) : même message clair que
    // « aucun fichier », plutôt que l'erreur technique de @fastify/multipart.
    let file: MultipartFile | undefined;
    try {
      file = await request.file();
    } catch {
      return reply.code(400).send(NO_FILE_ERROR);
    }
    if (file === undefined) {
      return reply.code(400).send(NO_FILE_ERROR);
    }

    const extension = extensionForMime(file.mimetype);
    if (extension === null) {
      return reply.code(400).send({ error: UNSUPPORTED_TYPE_ERROR } satisfies ApiError);
    }

    const buffer = await readBounded(file.file);
    if (buffer === null || file.file.truncated) {
      return reply.code(413).send({ error: TOO_LARGE_ERROR } satisfies ApiError);
    }

    const fileName = randomFileName(extension);
    const filePath = uploadPath(dataDir, fileName);
    await fs.mkdir(uploadsDir, { recursive: true });
    await fs.writeFile(filePath, buffer);

    const row = insertAttachment(db, {
      userId,
      filename: file.filename,
      mime: file.mimetype,
      size: buffer.length,
      path: filePath,
    });
    const response: UploadResponse = {
      id: row.id,
      url: `/api/uploads/${row.id}`,
      filename: row.filename,
      mime: row.mime,
      size: row.size,
    };
    return reply.code(201).send(response);
  });

  app.get<{ Params: { id: string } }>("/api/uploads/:id", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;

    const row = findOwnedAttachment(db, userId, request.params.id);
    if (row === undefined) {
      return reply.code(404).send(FILE_NOT_FOUND);
    }

    let content: Buffer;
    try {
      content = await fs.readFile(row.path);
    } catch {
      // Ligne en base mais fichier absent : on ne trahit pas l'existence.
      return reply.code(404).send(FILE_NOT_FOUND);
    }
    return reply.type(row.mime).send(content);
  });
}