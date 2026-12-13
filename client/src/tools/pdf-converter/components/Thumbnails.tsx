/**
 * Miniature d'une page (phases 16 → 17) : navigation par clic (défilement
 * vers la feuille) et réordonnancement des pages par glisser-déposer
 * (dnd-kit). Elle reproduit la page (ratio, fond, rectangles d'images) —
 * mêmes calculs que la feuille et le PDF. Posée dans la colonne gauche de
 * la ligne de sa page, elle reste alignée avec la feuille correspondante.
 */

import { useSortable } from "@dnd-kit/sortable";
import {
  computeImageLayout,
  resolvePdfPageSize,
  type PdfDocumentSettings,
} from "@chat-local/shared";
import { settingsForPage } from "../document-actions";
import type { PdfDocument } from "../types";

interface PageThumbnailProps {
  pageId: string;
  index: number;
  doc: PdfDocument;
  settings: PdfDocumentSettings;
  onNavigate: (pageId: string) => void;
}

/** Miniature triable d'une page (colonne gauche de la ligne de la page). */
export function PageThumbnail({
  pageId,
  index,
  doc,
  settings,
  onNavigate,
}: PageThumbnailProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: pageId, data: { kind: "page", pageId } });
  const page = doc.pages.find((item) => item.id === pageId);
  if (page === undefined) return null;
  const images = page.imageIds
    .map((id) => doc.images.find((image) => image.id === id))
    .filter((image): image is NonNullable<typeof image> => image !== undefined);
  // Dimensions de page : le placement de la première image (rotation
  // comprise) pilote le format « taille de l'image » et l'orientation « auto ».
  const pageSize = resolvePdfPageSize(
    settingsForPage(settings, page),
    images.length > 0 ? images[0].placement : null,
  );
  const thumbWidth = 72;
  const scale = thumbWidth / pageSize.width;

  return (
    <div
      ref={setNodeRef}
      style={{
        // Transformation du glisser (équivalent de CSS.Transform.toString).
        transform:
          transform === null
            ? undefined
            : `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      {...attributes}
      {...listeners}
    >
      <button
        type="button"
        onClick={() => onNavigate(pageId)}
        title={`Aller à la page ${index + 1}`}
        className="flex w-full flex-col items-center gap-0.5 rounded-[3px] border border-border bg-panel p-1 hover:border-accent"
      >
        <span
          className="relative block overflow-hidden border border-border"
          style={{
            width: thumbWidth,
            height: pageSize.height * scale,
            backgroundColor: settings.backgroundColor,
          }}
        >
          {images.map((image) => {
            const layout = computeImageLayout(
              image.placement,
              settingsForPage(settings, page),
            );
            // Rotation : boîte dessinée à sa position sur la page ; à
            // l'intérieur, boîte non tournée (dimensions permutées pour
            // 90°/270°), centrée, puis rotation CSS autour du centre.
            const rotation = image.placement.rotation;
            const swapped = rotation % 180 !== 0;
            const rectWidth = layout.rect.width * scale;
            const rectHeight = layout.rect.height * scale;
            return (
              <span
                key={image.id}
                className="absolute block"
                style={{
                  left: layout.rect.x * scale,
                  top: layout.rect.y * scale,
                  width: rectWidth,
                  height: rectHeight,
                }}
              >
                <span
                  className="absolute block"
                  style={{
                    left: swapped ? (rectWidth - rectHeight) / 2 : 0,
                    top: swapped ? (rectHeight - rectWidth) / 2 : 0,
                    width: swapped ? rectHeight : rectWidth,
                    height: swapped ? rectWidth : rectHeight,
                    transform: `rotate(${rotation}deg)`,
                    backgroundImage: `url(${image.previewUrl})`,
                    backgroundSize: "100% 100%",
                  }}
                />
              </span>
            );
          })}
        </span>
        <span className="font-mono text-[10px] text-muted">{index + 1}</span>
      </button>
    </div>
  );
}