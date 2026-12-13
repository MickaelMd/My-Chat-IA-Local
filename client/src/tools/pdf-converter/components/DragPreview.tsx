/**
 * Aperçu de glisser d'une image (phase 16) : rendu dans le `DragOverlay`
 * de dnd-kit, à la taille écran courante de l'image (rect en points × échelle
 * de la feuille) et avec le même `objectFit`, pour que l'image **suive le
 * curseur en direct** pendant qu'on la replace. Même mise en page que la
 * feuille et le PDF (fonction pure shared).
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

  return (
    <div
      className="overflow-hidden rounded-[2px] shadow-2xl"
      style={{
        width: layout.rect.width * scale,
        height: layout.rect.height * scale,
        opacity: 0.9,
        outline: "2px solid var(--accent)",
      }}
    >
      <img
        src={image.previewUrl}
        alt=""
        draggable={false}
        className="h-full w-full select-none"
        style={{ objectFit }}
      />
    </div>
  );
}