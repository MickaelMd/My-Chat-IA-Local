/**
 * Aperçu de glisser d'une image (phase 16) : rendu dans le `DragOverlay`
 * de dnd-kit, à la taille écran courante de l'image (rect en points × échelle
 * de la feuille), avec le même `objectFit` et la même **rotation** que la
 * feuille, pour que l'image **suive le curseur en direct** pendant qu'on la
 * replace. Même mise en page que la feuille et le PDF (fonction pure shared).
 */

import { computeImageLayout, type PdfDocumentSettings } from "@chat-local/shared";
import { settingsForPage } from "../document-actions";
import type { PdfDocument } from "../types";

interface DragPreviewProps {
  doc: PdfDocument;
  settings: PdfDocumentSettings;
  imageId: string;
  /** Échelle points → pixels de la feuille contenant l'image. */
  getScale: (pageId: string) => number;
}

export function DragPreview({ doc, settings, imageId, getScale }: DragPreviewProps) {
  const image = doc.images.find((item) => item.id === imageId);
  if (image === undefined) return null;
  const page = doc.pages.find((item) => item.imageIds.includes(imageId));
  const scale = page === undefined ? 1 : getScale(page.id);
  const layout = computeImageLayout(
    image.placement,
    page === undefined ? settings : settingsForPage(settings, page),
  );
  const objectFit =
    image.placement.fitMode === "fill"
      ? "cover"
      : image.placement.fitMode === "custom"
        ? "fill"
        : "contain";
  // Rotation : même technique que la feuille (boîte non tournée permutée,
  // centrée, puis rotation CSS autour du centre).
  const rotation = image.placement.rotation;
  const swapped = rotation % 180 !== 0;
  const width = layout.rect.width * scale;
  const height = layout.rect.height * scale;

  return (
    <div
      className="relative overflow-hidden rounded-[2px] shadow-2xl"
      style={{
        width,
        height,
        opacity: 0.9,
        outline: "2px solid var(--accent)",
      }}
    >
      <img
        src={image.previewUrl}
        alt=""
        draggable={false}
        className="select-none"
        style={{
          position: "absolute",
          // `max-width: 100%` (preflight) écraserait la boîte permutée :
          // on lève les bornes pour que la rotation fonctionne.
          maxWidth: "none",
          maxHeight: "none",
          left: swapped ? (width - height) / 2 : 0,
          top: swapped ? (height - width) / 2 : 0,
          width: swapped ? height : width,
          height: swapped ? width : height,
          transform: `rotate(${rotation}deg)`,
          objectFit,
        }}
      />
    </div>
  );
}