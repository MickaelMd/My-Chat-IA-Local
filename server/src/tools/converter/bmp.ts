/**
 * Pont vers `bmp-js` (phase 13) : sharp ne sait ni lire ni écrire le BMP.
 * Conversion en mémoire uniquement (aucun fichier, aucun disque).
 */

import * as bmpJs from "bmp-js";

import { ConverterError } from "./ico.js";
import type { SharpPipeline } from "./sharp-types.js";

/** Image RGBA décodée en mémoire, prête pour `sharp({ raw: … })`. */
export interface RawImage {
  data: Buffer;
  width: number;
  height: number;
}

/**
 * Décode un BMP en RGBA pour sharp. Les BMP sont stockés en ABGR ; si le
 * BMP est en 24 bits, `bmp-js` met l'octet alpha à 0 : il faut l'ignorer
 * en recopiant les 3 octets couleur avec alpha = 255.
 */
export async function decodeBmpForSharp(bytes: Buffer): Promise<RawImage> {
  let decoded: ReturnType<typeof bmpJs.decode>;
  try {
    decoded = bmpJs.decode(bytes);
  } catch {
    throw new ConverterError(500, "Fichier BMP illisible.");
  }
  const { data, width, height } = decoded;
  const rgba = Buffer.allocUnsafe(width * height * 4);
  const hasAlpha = decoded.bitPP >= 32;
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = data[i + 3]; // R (stockage ABGR)
    rgba[i + 1] = data[i + 2]; // G
    rgba[i + 2] = data[i + 1]; // B
    rgba[i + 3] = hasAlpha ? data[i] : 255; // A
  }
  return { data: rgba, width, height };
}

/**
 * Encode une pipeline sharp (déjà aplatit si besoin) en BMP 24 bits via
 * `bmp-js`. `bmp-js` attend un layout ABGR comme sa sortie de décodage ;
 * son encodeur 24 bits ignore l'octet alpha (mis à 255).
 */
export async function encodeBmpFromSharp(source: SharpPipeline): Promise<Buffer> {
  let data: Buffer;
  let width: number;
  let height: number;
  try {
    const raw = await source.removeAlpha().raw().toBuffer({ resolveWithObject: true });
    data = raw.data;
    width = raw.info.width;
    height = raw.info.height;
    if (raw.info.channels !== 3) {
      throw new ConverterError(500, "Image non convertissable en BMP.");
    }
  } catch (error) {
    if (error instanceof ConverterError) throw error;
    throw new ConverterError(500, "Image non convertissable en BMP.");
  }
  // `data` est en RGB (3 octets/pixel), la sortie en ABGR (4 octets/pixel) :
  // les pas diffèrent, d'où deux compteurs.
  const abgr = Buffer.allocUnsafe(width * height * 4);
  const pixelCount = width * height;
  for (let p = 0; p < pixelCount; p++) {
    const src = p * 3; // RGB
    const dst = p * 4; // ABGR
    abgr[dst] = 255; // A (ignoré par l'encodeur 24 bits)
    abgr[dst + 1] = data[src + 2]; // B
    abgr[dst + 2] = data[src + 1]; // G
    abgr[dst + 3] = data[src]; // R
  }
  try {
    const encoded = bmpJs.encode({ data: abgr, width, height });
    return encoded.data;
  } catch {
    throw new ConverterError(500, "Image non convertissable en BMP.");
  }
}