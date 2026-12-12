/**
 * Pipeline de conversion du convertisseur d'image (phase 13).
 *
 * **Confidentialité** : tout se passe en mémoire — le fichier arrive en
 * `Buffer`, est converti par `sharp` (et `bmp-js` / `heic-convert` pour les
 * formats que sharp ne gère pas), le résultat repart dans la réponse. Aucun
 * fichier n'est écrit (même pas `os.tmpdir()`), aucune base, aucun cache.
 *
 * Une requête = un fichier : le client orchestre les conversions en parallèle
 * et les erreurs sont isolées par fichier (`ConverterError` avec statut et
 * message français).
 */

import sharp from "sharp";
import heicConvert from "heic-convert";
import type { ConvertOptions } from "@chat-local/shared";

import {
  OPAQUE_OUTPUT_FORMATS,
  OUTPUT_FORMATS,
  UNSUPPORTED_INPUT_MESSAGE,
  sniffInputFormat,
} from "./formats.js";
import { ConverterError, ICO_MAX_SIZE, parseIcoPayload, wrapIcoDibAsBmp, writeIco } from "./ico.js";
import { decodeBmpForSharp, encodeBmpFromSharp } from "./bmp.js";
import type { SharpPipeline } from "./sharp-types.js";

/** Taille maximale d'un fichier d'entrée : 25 Mo (borne par requête). */
export const CONVERTER_MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Message français : fichier trop volumineux (413). */
export const TOO_LARGE_MESSAGE = "Fichier trop volumineux. Taille maximale : 25 Mo.";

/** Message français : aucun fichier reçu (400). */
export const NO_FILE_MESSAGE = "Aucun fichier reçu.";

/** Message français : plusieurs fichiers dans la même requête (400). */
export const MULTIPLE_FILES_MESSAGE = "Une seule image par requête.";

/** Message français : champ `options` absent (400). */
export const MISSING_OPTIONS_MESSAGE = "Options de conversion manquantes.";

/** Message français : échec de décodage de l'image (500). */
export const UNREADABLE_MESSAGE = "Image illisible ou corrompue.";

/** Image convertie en mémoire, prête à partir dans la réponse. */
export interface ConvertedImage {
  buffer: Buffer;
  mime: string;
  extension: string;
}

/**
 * Convertit une image en mémoire selon les réglages demandés.
 *
 * Étapes : détection du format d'entrée (octets magiques), décodage
 * (HEIC → PNG via `heic-convert`, BMP/ICO-DIB → RGBA via `bmp-js`, le reste
 * par sharp), orientation EXIF appliquée, reduction facultative
 * (`fit: "inside"`, sans agrandissement), métadonnées conservées ou
 * supprimées, aplatissage sur fond coloré pour JPEG/BMP, encodage final.
 *
 * Lève une `ConverterError` (400/413/415/500) avec un message français —
 * jamais le nom du fichier.
 */
export async function convertImage(
  input: Buffer,
  options: ConvertOptions,
): Promise<ConvertedImage> {
  const formatInfo = OUTPUT_FORMATS[options.format];
  if (formatInfo === undefined) {
    throw new ConverterError(400, "Format de sortie inconnu.");
  }
  if (input.length === 0) {
    throw new ConverterError(400, "Fichier vide.");
  }
  if (input.length > CONVERTER_MAX_FILE_BYTES) {
    throw new ConverterError(413, TOO_LARGE_MESSAGE);
  }

  const source = await decodeSource(input);
  const pipeline = applyTransforms(source, options, options.format);
  const { buffer, mime, extension } = await encode(pipeline, options, options.format);
  return { buffer, mime, extension };
}

/**
 * Estime la taille de l'encodage demandé : la conversion réelle est refaite
 * (mêmes réglages), seule la longueur du résultat est renvoyée. Garantit que
 * l'estimation correspond exactement à la conversion — rien n'est conservé.
 */
export async function estimateImage(
  input: Buffer,
  options: ConvertOptions,
): Promise<number> {
  const converted = await convertImage(input, options);
  return converted.buffer.length;
}

/** Décode l'entrée (octets magiques) en une source sharp exploitable. */
async function decodeSource(input: Buffer): Promise<SharpPipeline> {
  const format = sniffInputFormat(input);
  if (format === null) {
    throw new ConverterError(415, UNSUPPORTED_INPUT_MESSAGE);
  }
  switch (format) {
    case "heic": {
      // libheif (WASM) décode le HEIC/HEIF en PNG ; sharp reprend la main.
      let png: Buffer;
      try {
        png = await heicConvert({ buffer: input, format: "PNG" });
      } catch {
        throw new ConverterError(500, "Fichier HEIC illisible.");
      }
      return sharp(png);
    }
    case "bmp": {
      const raw = await decodeBmpForSharp(input);
      return rawToSharp(raw);
    }
    case "ico": {
      const payload = parseIcoPayload(input);
      if (payload.kind === "png") return sharp(payload.data);
      const bmp = wrapIcoDibAsBmp(payload.data);
      const raw = await decodeBmpForSharp(bmp);
      return rawToSharp(raw);
    }
    default:
      // jpeg, png, webp, avif, gif (première frame), tiff, svg : sharp.
      return sharp(input);
  }
}

/** Image RGBA décodée → source sharp. */
function rawToSharp(raw: { data: Buffer; width: number; height: number }): SharpPipeline {
  return sharp(raw.data, {
    raw: { width: raw.width, height: raw.height, channels: 4 },
  });
}

/** Applique orientation, reduction, métadonnées et aplatissage. */
function applyTransforms(
  source: SharpPipeline,
  options: ConvertOptions,
  format: string,
): SharpPipeline {
  // sharp n'applique pas l'orientation EXIF par défaut : on la grave dans les
  // pixels puis on retire la balise (sinon l'image s'afficherait deux fois
  // tournée chez certains viewers).
  let pipeline = source.autoOrient();

  // Reduction : proportions conservées, jamais d'agrandissement. Pour l'ICO,
  // on borne aussi à 256 × 256 (limite pratique du conteneur).
  let targetWidth = options.maxWidth;
  let targetHeight = options.maxHeight;
  if (format === "ico") {
    targetWidth = Math.min(targetWidth ?? ICO_MAX_SIZE, ICO_MAX_SIZE);
    targetHeight = Math.min(targetHeight ?? ICO_MAX_SIZE, ICO_MAX_SIZE);
  }
  if (targetWidth !== undefined || targetHeight !== undefined) {
    pipeline = pipeline.resize({
      fit: "inside",
      withoutEnlargement: true,
      ...(targetWidth !== undefined ? { width: targetWidth } : {}),
      ...(targetHeight !== undefined ? { height: targetHeight } : {}),
    });
  }

  // Métadonnées : supprimées par défaut (sharp ne conserve rien) ; sinon
  // conservées avec l'orientation figée à 1 (les pixels sont déjà orientés).
  if (!options.stripMetadata) {
    pipeline = pipeline.withMetadata({ orientation: 1 });
  }

  // JPEG/BMP n'ont pas de transparence : aplatissage sur fond coloré
  // (blanc par défaut). `flatten` est sans effet si l'image est déjà opaque.
  if (OPAQUE_OUTPUT_FORMATS.has(format)) {
    pipeline = pipeline.flatten({ background: options.background ?? "#ffffff" });
  }

  return pipeline;
}

/** Encode la pipeline au format demandé ; renvoie binaire + mime + extension. */
async function encode(
  pipeline: SharpPipeline,
  options: ConvertOptions,
  format: string,
): Promise<ConvertedImage> {
  const info = OUTPUT_FORMATS[format];
  try {
    if (format === "bmp") {
      // sharp ne sait pas écrire le BMP : pixels bruts → `bmp-js` (24 bits).
      const buffer = await encodeBmpFromSharp(pipeline);
      return { buffer, mime: info.mime, extension: info.extension };
    }
    if (format === "ico") {
      // Conteneur maison : PNG encapsulé dans ICONDIR + ICONDIRENTRY.
      const { data, info: raw } = await pipeline.png().toBuffer({ resolveWithObject: true });
      const buffer = writeIco(data, raw.width, raw.height);
      return { buffer, mime: info.mime, extension: info.extension };
    }

    const configured = configureFormat(pipeline, options, format);
    const { data } = await configured.toBuffer({ resolveWithObject: true });
    return { buffer: data, mime: info.mime, extension: info.extension };
  } catch (error) {
    if (error instanceof ConverterError) throw error;
    throw new ConverterError(500, UNREADABLE_MESSAGE);
  }
}

/** Réglages de qualité/compression par format (PNG : niveau zlib). */
function configureFormat(
  pipeline: SharpPipeline,
  options: ConvertOptions,
  format: string,
): SharpPipeline {
  switch (format) {
    case "jpeg":
      return pipeline.jpeg({ quality: options.quality });
    case "webp":
      return options.lossless ? pipeline.webp({ lossless: true }) : pipeline.webp({ quality: options.quality });
    case "avif":
      return options.lossless ? pipeline.avif({ lossless: true }) : pipeline.avif({ quality: options.quality });
    case "png":
      // Curseur 1–100 mappé sur la compression zlib de sharp (0 = aucune,
      // 9 = maximale) : qualité 100 → compression 0, qualité 1 → 9.
      return pipeline.png({ compressionLevel: pngCompressionLevel(options.quality) });
    case "gif":
      return pipeline.gif();
    case "tiff":
      return pipeline.tiff();
    default:
      throw new ConverterError(400, "Format de sortie inconnu.");
  }
}

/** Quality (1–100) → niveau de compression zlib PNG (0–9). */
function pngCompressionLevel(quality: number): number {
  const level = Math.round(((100 - quality) / 100) * 9);
  return Math.min(9, Math.max(0, level));
}