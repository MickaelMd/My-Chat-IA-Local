/**
 * Génération du PDF avec `pdf-lib` (phase 16) : **même code** pour le poids
 * estimé (génération en mémoire, sans téléchargement) et pour le
 * téléchargement au clic. La mise en page vient exclusivement de la fonction
 * pure shared (`computeImageLayout`) : l'aperçu correspond au PDF final.
 */

import { PDFDocument, rgb, type PDFImage, type RGB } from "pdf-lib";
import {
  computeImageLayout,
  resolvePdfPageSize,
  rotatedBounds,
  type ImageLayout,
  type PdfDocumentSettings,
} from "@chat-local/shared";
import { encodeViaCanvas, isDirectlyEmbeddable, originalBytes } from "./encode";
import { settingsForPage } from "./document-actions";
import type { PdfDocument, PdfImage } from "./types";

/** Cache d'images intégrées (même image + mêmes pixels cibles = une seule fois). */
type EmbedCache = Map<string, PDFImage>;

/**
 * Construit le PDF en mémoire et renvoie un Blob. Les images sont intégrées
 * telles quelles (JPEG/PNG à la résolution d'origine) ou réencodées via
 * canvas (pixels cibles de la mise en page, qualité JPEG réglée). Une image
 * indécodable est ignorée (le reste du document continue).
 */
export async function buildPdf(
  doc: PdfDocument,
  settings: PdfDocumentSettings,
): Promise<Blob> {
  const pdf = await PDFDocument.create();
  const cache: EmbedCache = new Map();

  for (const page of doc.pages) {
    // Orientation par page : surcharge locale sinon réglage global.
    const pageSettings = settingsForPage(settings, page);
    const first =
      page.imageIds.length > 0 ? findImage(doc, page.imageIds[0]) : null;
    // Dimensions de l'image après rotation (format « taille de l'image »,
    // orientation « auto ») : le placement porte la rotation.
    const size = resolvePdfPageSize(
      pageSettings,
      first === null ? null : first.placement,
    );
    const pdfPage = pdf.addPage([size.width, size.height]);
    pdfPage.drawRectangle({
      x: 0,
      y: 0,
      width: size.width,
      height: size.height,
      color: parseHexColor(settings.backgroundColor),
    });

    for (const imageId of page.imageIds) {
      const image = findImage(doc, imageId);
      if (image === null) continue;
      const layout = computeImageLayout(image.placement, pageSettings);
      const embedded = await embedImage(pdf, image, layout, settings, cache);
      if (embedded === null) continue;
      // L'image intégrée couvre la boîte englobante **tournée**, centrée sur
      // le rectangle dessiné (non tourné) : même centre que l'aperçu.
      const bounds = rotatedBounds(
        layout.rect.width,
        layout.rect.height,
        image.placement.rotation,
      );
      const x = layout.rect.x + (layout.rect.width - bounds.width) / 2;
      const yTop = layout.rect.y + (layout.rect.height - bounds.height) / 2;
      // pdf-lib : origine en bas-gauche ; la mise en page est en haut-gauche.
      pdfPage.drawImage(embedded, {
        x,
        y: size.height - (yTop + bounds.height),
        width: bounds.width,
        height: bounds.height,
      });
    }
  }

  const bytes = await pdf.save();
  return new Blob([bytes as unknown as ArrayBuffer], {
    type: "application/pdf",
  });
}

/** Image du document par id, sinon `null`. */
function findImage(doc: PdfDocument, id: string): PdfImage | null {
  return doc.images.find((image) => image.id === id) ?? null;
}

/**
 * Intègre une image (avec cache) : JPEG/PNG d'origine intégrés tels quels
 * quand aucune réduction n'est imposée **et qu'aucune rotation ne s'applique**
 * (la rotation est intégrée aux pixels via le canvas) ; sinon réencodage
 * canvas aux pixels cibles (rotation comprise). `null` si l'image n'a pas pu
 * être préparée.
 */
async function embedImage(
  pdf: PDFDocument,
  image: PdfImage,
  layout: ImageLayout,
  settings: PdfDocumentSettings,
  cache: EmbedCache,
): Promise<PDFImage | null> {
  const rotation = image.placement.rotation;
  const direct =
    rotation === 0 &&
    isDirectlyEmbeddable(image.file.type) &&
    settings.maxResolution === "original";
  const key = direct
    ? `source:${image.id}`
    : `canvas:${image.id}:${rotation}:${settings.maxResolution}:${settings.jpegQuality}:${layout.targetWidth}x${layout.targetHeight}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  let mime: "image/jpeg" | "image/png";
  let bytes: Uint8Array;
  if (direct) {
    const encoded = await originalBytes(image.file);
    mime = encoded.mime;
    bytes = encoded.bytes;
  } else {
    const encoded = await encodeViaCanvas(
      image.previewUrl,
      image,
      layout,
      settings.jpegQuality,
    );
    if (encoded === null) return null;
    mime = encoded.mime;
    bytes = encoded.bytes;
  }

  const embedded =
    mime === "image/png" ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  cache.set(key, embedded);
  return embedded;
}

/** « #rrggbb » → couleur pdf-lib ; repli sur le blanc si invalide. */
function parseHexColor(hex: string): RGB {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (match === null) return rgb(1, 1, 1);
  const value = Number.parseInt(match[1], 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}