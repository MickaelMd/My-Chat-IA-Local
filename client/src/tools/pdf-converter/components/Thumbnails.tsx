/**
 * Colonne de miniatures (phase 16) : navigation par clic (défilement vers la
 * feuille) et réordonnancement des pages par glisser-déposer (dnd-kit).
 * Chaque miniature reproduit la page (ratio, fond, rectangles d'images) —
 * mêmes calculs que la feuille et le PDF.
 */

import { useSortable } from "@dnd-kit/sortable";
import {
  computeImageLayout,
  resolvePdfPageSize,
  type PdfDocumentSettings,
} from "@chat-local/shared";
import type { PdfDocument } from "../types";

interface ThumbnailsProps {
  doc: PdfDocument;
  settings: PdfDocumentSettings;
  onNavigate: (pageId: string) => void;
}

export function Thumbnails({ doc, settings, onNavigate }: ThumbnailsProps) {
  return (
    <ul className="flex flex-col gap-2">
      {doc.pages.map((page, index) => (
        <ThumbnailItem
          key={page.id}
          pageId={page.id}
          index={index}
          doc={doc}
          settings={settings}
          onNavigate={onNavigate}
        />
      ))}
    </ul>
  );
}

interface ThumbnailItemProps {
  pageId: string;
  index: number;
  doc: PdfDocument;
  settings: PdfDocumentSettings;
  onNavigate: (pageId: string) => void;
}

function ThumbnailItem({
  pageId,
  index,
  doc,
  settings,
  onNavigate,
}: ThumbnailItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: pageId, data: { kind: "page", pageId } });
  const page = doc.pages.find((item) => item.id === pageId);
  if (page === undefined) return null;
  const images = page.imageIds
    .map((id) => doc.images.find((image) => image.id === id))
    .filter((image): image is NonNullable<typeof image> => image !== undefined);
  const pageSize = resolvePdfPageSize(settings, images[0] ?? null);
  const thumbWidth = 72;
  const scale = thumbWidth / pageSize.width;

  return (
    <li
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
            const layout = computeImageLayout(image.placement, settings);
            return (
              <span
                key={image.id}
                className="absolute block"
                style={{
                  left: layout.rect.x * scale,
                  top: layout.rect.y * scale,
                  width: layout.rect.width * scale,
                  height: layout.rect.height * scale,
                  backgroundImage: `url(${image.previewUrl})`,
                  backgroundSize: "100% 100%",
                }}
              />
            );
          })}
        </span>
        <span className="font-mono text-[10px] text-muted">{index + 1}</span>
      </button>
    </li>
  );
}