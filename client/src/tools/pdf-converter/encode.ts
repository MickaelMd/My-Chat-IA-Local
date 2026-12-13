/**
 * Réencodage des images avant intégration au PDF (phase 16) :
 * - JPEG/PNG déjà à la bonne taille → octets d'origine (intégrés tels quels) ;
 * - sinon (autre format, ou rééchantillonnage demanded) → canvas :
 *   pixels cibles calculés par la fonction pure shared, JPEG à la qualité
 *   réglée, ou PNG si l'image a de la transparence. La **rotation** est
 *   intégrée aux pixels (canvas tourné) : le PDF reçoit l'image tournée,
 *   exactement comme l'aperçu.
 * Tout est **mémoire** : aucun fichier n'est écrit, rien n'est envoyé.
 */

import { rotatedBounds, type ImageLayout } from "@chat-local/shared";
import { loadImageElement } from "./images";
import type { PdfImage } from "./types";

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
 * Réencode via canvas aux pixels cibles de la mise en page (`targetWidth` ×
 * `targetHeight` = boîte englobante **tournée**), avec la rotation **intégrée
 * aux pixels** : l'image non tournée (dimensions dessinées du rectangle,
 * mises à l'échelle du canvas) est dessinée tourné autour du centre, ce qui
 * remplit exactement la boîte englobante. La transparence est détectée
 * (échantillonnage du canal alpha) : PNG si transparente, JPEG sinon
 * (qualité 1–100).
 */
export async function encodeViaCanvas(
  previewUrl: string,
  image: PdfImage,
  layout: ImageLayout,
  jpegQuality: number,
): Promise<EncodedImage | null> {
  const element = await loadImageElement(previewUrl);
  if (element === null) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(layout.targetWidth));
  canvas.height = Math.max(1, Math.round(layout.targetHeight));
  const context = canvas.getContext("2d");
  if (context === null) return null;
  // Pixels par point de l'image intégrée : le canvas couvre la boîte
  // englobante tournée, l'image y est dessinée à ses dimensions non tournées.
  const bounds = rotatedBounds(
    layout.rect.width,
    layout.rect.height,
    image.placement.rotation,
  );
  const pxPerPt = canvas.width / bounds.width;
  const drawWidth = layout.rect.width * pxPerPt;
  const drawHeight = layout.rect.height * pxPerPt;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((image.placement.rotation * Math.PI) / 180);
  context.drawImage(element, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);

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