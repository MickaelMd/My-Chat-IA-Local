/**
 * Routes du convertisseur d'image (phase 13) :
 *
 * - `POST /api/tools/image-converter/estimate` : taille exacte de
 *   l'encodage demandé (`{ bytes }`), rien d'autre.
 * - `POST /api/tools/image-converter/convert` : le fichier converti en
 *   binaire (`Content-Type: image/<ext>`), pas de JSON.
 *
 * **Confidentialité** : aucune écriture (disque, base, cache), aucun log de
 * nom ou de contenu de fichier — seul le log de requête par défaut (route,
 * statut, durée). Une requête = un fichier ; le client orchestre les
 * conversions en parallèle et les erreurs sont isolées par fichier.
 *
 * Limite multipart par requête : 25 Mo par fichier (`request.parts({ limits })`
 * prime sur la limite du plugin, 10 Mo) ; `/api/uploads` garde sa borne
 * propre de 10 Mo (non-régression).
 */

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiError, ConvertOptions, EstimateResponse } from "@chat-local/shared";
import { currentUser } from "../../conversations/routes.js";
import {
  CONVERTER_MAX_FILE_BYTES,
  MISSING_OPTIONS_MESSAGE,
  MULTIPLE_FILES_MESSAGE,
  NO_FILE_MESSAGE,
  TOO_LARGE_MESSAGE,
  convertImage,
  estimateImage,
} from "./convert.js";
import { ConverterError } from "./ico.js";

/** Réglages de conversion attendus dans le champ multipart `options` (JSON). */
const optionsSchema = z.object({
  format: z.enum(
    ["jpeg", "png", "webp", "avif", "gif", "tiff", "bmp", "ico"],
    { message: "Format de sortie inconnu." },
  ),
  quality: z
    .number({ message: "La qualité doit être un nombre." })
    .int({ message: "La qualité doit être un entier." })
    .min(1, { message: "La qualité doit être comprise entre 1 et 100." })
    .max(100, { message: "La qualité doit être comprise entre 1 et 100." }),
  lossless: z.boolean({ message: "Le mode sans perte doit être vrai ou faux." }),
  maxWidth: z
    .number({ message: "La largeur maximale doit être un nombre." })
    .int({ message: "La largeur maximale doit être un entier." })
    .min(1, { message: "La largeur maximale doit être positive." })
    .max(20000, { message: "La largeur maximale est de 20 000 px." })
    .optional(),
  maxHeight: z
    .number({ message: "La hauteur maximale doit être un nombre." })
    .int({ message: "La hauteur maximale doit être un entier." })
    .min(1, { message: "La hauteur maximale doit être positive." })
    .max(20000, { message: "La hauteur maximale est de 20 000 px." })
    .optional(),
  stripMetadata: z.boolean({ message: "La suppression des métadonnées doit être vrai ou faux." }),
  background: z
    .string({ message: "La couleur de fond doit être un texte." })
    .regex(/^#[0-9a-fA-F]{6}$/, { message: "Couleur de fond invalide (format #rrggbb)." })
    .optional(),
});

interface ConverterInput {
  /** Octets de l'image d'entrée (en mémoire uniquement). */
  file: Buffer;
  options: ConvertOptions;
}

/**
 * Lit la requête multipart : une partie fichier `file` + un champ texte
 * `options` (JSON `ConvertOptions`), dans n'importe quel ordre. Tous les
 * corps sont drainés intégralement (même en cas d'erreur) pour ne pas laisser
 * de connexion à moitié parsée. Lève une `ConverterError` française.
 */
async function readConverterInput(request: FastifyRequest): Promise<ConverterInput> {
  let file: Buffer | null = null;
  let fileCount = 0;
  let optionsJson: string | null = null;
  let tooLarge = false;

  try {
    for await (const part of request.parts({
      limits: { fileSize: CONVERTER_MAX_FILE_BYTES },
    })) {
      if (part.type === "file") {
        fileCount += 1;
        const chunks: Buffer[] = [];
        let total = 0;
        // Le flux s'arrête à la limite (25 Mo) ; on continue de le lire pour
        // drainer le corps de la requête, en jetant les octets excédentaires.
        for await (const chunk of part.file) {
          total += (chunk as Buffer).length;
          if (total <= CONVERTER_MAX_FILE_BYTES) chunks.push(chunk as Buffer);
          else tooLarge = true;
        }
        if (part.file.truncated) tooLarge = true;
        if (fileCount === 1 && !tooLarge) file = Buffer.concat(chunks);
      } else if (part.fieldname === "options" && optionsJson === null) {
        optionsJson = typeof part.value === "string" ? part.value : String(part.value);
      }
    }
  } catch {
    // Requête non multipart (erreur technique du plugin) : même message clair
    // que « aucun fichier », comme la route d'uploads.
    throw new ConverterError(400, NO_FILE_MESSAGE);
  }

  if (fileCount === 0) {
    throw new ConverterError(400, NO_FILE_MESSAGE);
  }
  if (fileCount > 1) {
    throw new ConverterError(400, MULTIPLE_FILES_MESSAGE);
  }
  if (tooLarge || file === null) {
    // Fichier au-delà de la limite : le flux s'est arrêté à 25 Mo, `file`
    // n'est pas rempli — 413 plutôt que « aucun fichier ».
    throw new ConverterError(413, TOO_LARGE_MESSAGE);
  }
  if (optionsJson === null) {
    throw new ConverterError(400, MISSING_OPTIONS_MESSAGE);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(optionsJson);
  } catch {
    throw new ConverterError(400, "Options de conversion invalides.");
  }
  const parsed = optionsSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new ConverterError(400, parsed.error.issues[0].message);
  }
  return { file, options: parsed.data };
}

/** Envoie l'erreur française portée par la `ConverterError` (sinon 500 générique). */
function sendConverterError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ConverterError) {
    return reply.code(error.status).send({ error: error.message } satisfies ApiError);
  }
  return reply.code(500).send({ error: "Échec de la conversion." } satisfies ApiError);
}

/**
 * Convertit la requête : lecture multipart + conversion, en renvoyant
 * l'estimation (`{ bytes }`) ou le fichier binaire selon `kind`.
 */
async function handleConversion(
  request: FastifyRequest,
  reply: FastifyReply,
  kind: "estimate" | "convert",
): Promise<FastifyReply> {
  let input: ConverterInput;
  try {
    input = await readConverterInput(request);
  } catch (error) {
    return sendConverterError(reply, error);
  }

  try {
    if (kind === "estimate") {
      const bytes = await estimateImage(input.file, input.options);
      return reply.send({ bytes } satisfies EstimateResponse);
    }
    const converted = await convertImage(input.file, input.options);
    // Nom générique : le nom d'origine du client ne voyage jamais (confidentialité).
    return reply
      .type(converted.mime)
      .header("Content-Disposition", `attachment; filename="converted.${converted.extension}"`)
      .send(converted.buffer);
  } catch (error) {
    return sendConverterError(reply, error);
  }
}

/**
 * Routes `/api/tools/image-converter/*` : protégées par la session comme tout
 * `/api/*` (hook d'authentification global). Le registre d'outils ne conditionne
 * pas l'accès : un outil désactivé est masqué côté client (`GET /api/tools`),
 * mais les routes restent serveurs-side protégées par session.
 */
export async function registerConverterRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/tools/image-converter/estimate", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;
    return handleConversion(request, reply, "estimate");
  });

  app.post("/api/tools/image-converter/convert", async (request, reply) => {
    const userId = currentUser(reply, request.user?.id);
    if (userId === null) return;
    return handleConversion(request, reply, "convert");
  });
}