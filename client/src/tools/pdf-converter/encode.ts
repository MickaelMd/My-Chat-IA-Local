/**
 * Réencodage des images avant intégration au PDF (phase 16) :
 * - JPEG/PNG déjà à la bonne taille → octets d'origine (intégrés tels quels) ;
 * - sinon (autre format, ou rééchantillonnage demanded) → canvas :
 *   pixels cibles calculés par la fonction pure shared, JPEG à la qualité
 *   réglée, ou PNG si l'image a de la transparence.
 * Tout est **mémoire** : aucun fichier n'est écrit, rien n'est envoyé.
 */

import { loadImageElement } from "./images";

/** Résultat d'un encodage : octets + mime pour pdf-lib. */
export interface EncodedImage {
  bytes: Uint8Array;
  mime: "image/jpeg" | "image/png";
}

/** Le mime source est-il déjà intégrable tel quel (JPEG/PNG) ? */
export function isDirectlyEmbeddable(mime: string): boolean {
  return mime === "image/jpeg" || mime === "image/png";
}

/** Octets d'origine (JPEG/PNG intégrés tels quels). */
export async function originalBytes(file: File): Promise<EncodedImage> {
  const buffer = await file.arrayBuffer();
  return {
    bytes: new Uint8Array(buffer),
    mime: file.type === "image/png" ? "image/png" : "image/jpeg",
  };
}

/**
 * Réencode via canvas aux pixels cibles (`targetWidth` × `targetHeight`).
 * La transparence est détectée (échantillonnage du canal alpha) : PNG si
 * transparente, JPEG sinon (qualité 1–100).
 */
export async function encodeViaCanvas(
  previewUrl: string,
  targetWidth: number,
  targetHeight: number,
  jpegQuality: number,
): Promise<EncodedImage | null> {
  const image = await loadImageElement(previewUrl);
  if (image === null) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(targetWidth));
  canvas.height = Math.max(1, Math.round(targetHeight));
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const mime = hasTransparency(context, canvas.width, canvas.height)
    ? "image/png"
    : "image/jpeg";
  const blob = await canvasToBlob(canvas, mime, jpegQuality / 100);
  if (blob === null) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, mime };
}

/** L'image dessinée contient-elle des pixels transparents ? */
function hasTransparency(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  // Échantillonnage (1 pixel sur 4 en largeur) : suffisant et rapide.
  const stride = Math.max(4, Math.floor(width / 256) * 4);
  const data = context.getImageData(0, 0, width, height).data;
  for (let i = 3; i < data.length; i += stride) {
    if (data[i] < 255) return true;
  }
  return false;
}

/** `canvas.toBlob` promis, sinon `null`. */
function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, mime, quality);
  });
}