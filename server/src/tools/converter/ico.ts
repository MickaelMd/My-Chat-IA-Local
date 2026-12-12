/**
 * Conteneur ICO (phase 13) — lecture et écriture, sans dépendance.
 *
 * Lecture : un fichier ICO = en-tête ICONDIR (6 o) + tables ICONDIRENTRY
 * (16 o chacun) + payloads. On choisit l'entrée de plus grande surface ; son
 * payload est un PNG (Vista+) ou un DIB (BITMAPINFOHEADER de 40 o, hauteur =
 * 2 × hauteur image car la partie AND mask est incluse). Le DIB est
 * encapsulé dans un en-tête BMPFileHeader pour `bmp-js`.
 *
 * Écriture : ICONDIR + une entrée pointant vers un PNG (la sortie sharp).
 * Au-delà de 256 × 256, l'image est réduite pour tenir (limite pratique du
 * format).
 */

import type { InputFormat } from "./formats.js";

/** Payload d'un fichier ICO : PNG direct, ou DIB à décoder via BMP. */
export type IcoPayload =
  | { kind: "png"; data: Buffer }
  | { kind: "dib"; data: Buffer };

/** Erreur porteuse du statut HTTP et du message français (outil convertisseur). */
export class ConverterError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const ICO_HEADER_SIZE = 6;
const ICO_ENTRY_SIZE = 16;
const DIB_HEADER_SIZE = 40;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ICO_MAX_DIMENSION = 256;

/**
 * Extrait le payload de plus grande surface d'un fichier ICO.
 * Lève une `ConverterError` (500) si le conteneur est invalide.
 */
export function parseIcoPayload(bytes: Buffer): IcoPayload {
  if (bytes.length < ICO_HEADER_SIZE + ICO_ENTRY_SIZE) {
    throw new ConverterError(500, "Fichier ICO invalide.");
  }
  const reserved = bytes.readUInt16LE(0);
  const type = bytes.readUInt16LE(2);
  const count = bytes.readUInt16LE(4);
  if (reserved !== 0 || (type !== 1 && type !== 2) || count < 1) {
    throw new ConverterError(500, "Fichier ICO invalide.");
  }

  let best: { area: number; offset: number; size: number } | null = null;
  for (let i = 0; i < count; i++) {
    const entry = ICO_HEADER_SIZE + i * ICO_ENTRY_SIZE;
    if (entry + ICO_ENTRY_SIZE > bytes.length) break;
    const width = bytes[entry] === 0 ? 256 : bytes[entry];
    const height = bytes[entry + 1] === 0 ? 256 : bytes[entry + 1];
    const size = bytes.readUInt32LE(entry + 8);
    const offset = bytes.readUInt32LE(entry + 12);
    if (size === 0 || offset + size > bytes.length) continue;
    if (best === null || width * height > best.area) {
      best = { area: width * height, offset, size };
    }
  }
  if (best === null) throw new ConverterError(500, "Fichier ICO invalide.");

  const payload = bytes.subarray(best.offset, best.offset + best.size);
  if (startsWithPng(payload)) return { kind: "png", data: payload };
  return { kind: "dib", data: payload };
}

function startsWithPng(bytes: Buffer): boolean {
  return bytes.length >= PNG_SIGNATURE.length && bytes.subarray(0, 8).equals(PNG_SIGNATURE);
}

/**
 * Encapsule un DIB d'ICO dans un BMP complet (`BM` + en-tête de fichier) et
 * ramène la hauteur à une seule image (le DIB d'ICO inclut la partie AND
 * mask : sa hauteur vaut 2 × la hauteur image). Seuls les DIB
 * BITMAPINFOHEADER (40 o) sont acceptés.
 */
export function wrapIcoDibAsBmp(dib: Buffer): Buffer {
  if (dib.length < DIB_HEADER_SIZE) {
    throw new ConverterError(500, "Fichier ICO invalide (payload non pris en charge).");
  }
  const headerSize = dib.readUInt32LE(0);
  if (headerSize !== DIB_HEADER_SIZE) {
    throw new ConverterError(500, "Fichier ICO invalide (en-tête non pris en charge).");
  }
  const imageHeight = Math.abs(dib.readInt32LE(8)) / 2;

  const fixed = Buffer.from(dib);
  fixed.writeInt32LE(Math.round(imageHeight), 8);

  // BMPFileHeader (14 o) : « BM » (2 o), taille totale (4 o à l'offset 2),
  // réservé (4 o), décalage des pixels = 54 (4 o à l'offset 10).
  const fileHeader = Buffer.alloc(14);
  fileHeader.write("BM", 0, 2);
  fileHeader.writeUInt32LE(14 + fixed.length, 2);
  fileHeader.writeUInt32LE(54, 10);
  return Buffer.concat([fileHeader, fixed]);
}

/** Format d'entrée déduit d'un payload ICO (pour le message d'erreur). */
export function icoPayloadFormat(payload: IcoPayload): InputFormat {
  return payload.kind === "png" ? "png" : "bmp";
}

/**
 * Construit un fichier ICO autour d'un PNG : en-tête ICONDIR + une entrée +
 * le PNG. `width`/`height` sont les dimensions réelles de l'image (256 se
 * stocke à 0).
 */
export function writeIco(png: Buffer, width: number, height: number): Buffer {
  const header = Buffer.alloc(ICO_HEADER_SIZE + ICO_ENTRY_SIZE);
  header.writeUInt16LE(0, 0); // réservé
  header.writeUInt16LE(1, 2); // type : icône
  header.writeUInt16LE(1, 4); // une entrée
  header[6] = width >= 256 ? 0 : width;
  header[7] = height >= 256 ? 0 : height;
  header[8] = 0; // nombre de couleurs (PNG : 0)
  header[9] = 0; // réservé
  header.writeUInt16LE(1, 10); // plans
  header.writeUInt16LE(32, 12); // bits par pixel (PNG 32 bits)
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(ICO_HEADER_SIZE + ICO_ENTRY_SIZE, 18);
  return Buffer.concat([header, png]);
}

/** Dimension maximale usée par le conteneur ICO (réduction si dépassement). */
export const ICO_MAX_SIZE = ICO_MAX_DIMENSION;