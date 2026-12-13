/**
 * Feuille de page (phases 16 → 17) : rendu de la page au bon format (ratio
 * CSS), avec ses images positionnées d'après la fonction pure shared — le
 * même calcul que `pdf-build.ts`, donc aperçu = PDF final. Cible de dépôt
 * pour les images glissées (dnd-kit) **et** pour les fichiers (dépôt HTML5 :
 * ils s'empilent tous sur la page), et mesure sa largeur pour fournir le
 * facteur d'échelle points → pixels.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  computeImageLayout,
  resolvePdfPageSize,
  type ImagePlacement,
  type PdfDocumentSettings,
  type PdfOrientation,
  type PageSizePt,
} from "@chat-local/shared";
import { Copy, RectangleHorizontal, RectangleVertical, Trash2 } from "lucide-react";
import { settingsForPage } from "../document-actions";
import { ImageLayer } from "./ImageLayer";
import type { PdfImage, PdfPage } from "../types";

interface PageSheetProps {
  page: PdfPage;
  /** Images de la page, dans l'ordre de superposition (fond → premier plan). */
  images: readonly PdfImage[];
  settings: PdfDocumentSettings;
  selectedImageId: string | null;
  /** Un fichier glissé survole cette feuille (surlignage + indication). */
  fileDragOver: boolean;
  /** Survol d'un fichier par cette feuille (son id) ou sortie (null). */
  onFileDragChange: (pageId: string | null) => void;
  onSelectImage: (imageId: string | null) => void;
  onPlacementChange: (imageId: string, patch: Partial<ImagePlacement>) => void;
  onScaleChange: (pageId: string, scale: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  /** Cycle l'orientation de cette page (global → portrait → paysage). */
  onCycleOrientation: () => void;
}

/** Largeur maximale de la feuille en pixels (les pages s'adaptent en dessous). */
const MAX_SHEET_WIDTH = 480;

export function PageSheet({
  page,
  images,
  settings,
  selectedImageId,
  fileDragOver,
  onFileDragChange,
  onSelectImage,
  onPlacementChange,
  onScaleChange,
  onDuplicate,
  onRemove,
  onCycleOrientation,
}: PageSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `page:${page.id}`,
    data: { kind: "page", pageId: page.id },
  });
  const firstImage = images[0] ?? null;
  // Orientation par page : surcharge locale sinon réglage global. Le format
  // « taille de l'image » et l'orientation « auto » suivent les dimensions de
  // la première image **après rotation** (son placement).
  const pageSettings = settingsForPage(settings, page);
  const pageSize = resolvePdfPageSize(
    pageSettings,
    firstImage === null ? null : firstImage.placement,
  );

  // Mesure de la largeur rendue → facteur d'échelle points → pixels
  // (signalé au parent pour la conversion des décalages au déposage).
  const measure = useCallback(() => {
    const element = sheetRef.current;
    if (element === null) return;
    const width = element.getBoundingClientRect().width;
    if (width > 0) {
      setScale(width / pageSize.width);
      onScaleChange(page.id, width / pageSize.width);
    }
  }, [onScaleChange, page.id, pageSize.width]);

  useEffect(() => {
    measure();
    const element = sheetRef.current;
    if (element === null) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  const assignRef = (node: HTMLDivElement | null): void => {
    sheetRef.current = node;
    setDropRef(node);
  };

  return (
    // Collée à gauche (juste après la miniature), jamais centrée : la paire
    // miniature + feuille reste visuellement alignée.
    <div
      className="flex w-full min-w-0 flex-col gap-1"
      style={{ maxWidth: MAX_SHEET_WIDTH }}
      id={`page-sheet-${page.id}`}
    >
      <div className="flex items-center justify-between px-0.5">
        <span className="font-mono text-[11px] text-muted">page/</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCycleOrientation}
            title={orientationTitle(pageSize, page.orientation)}
            aria-label={orientationTitle(pageSize, page.orientation)}
            className={
              page.orientation === null
                ? "rounded-[3px] bg-raised p-1 text-muted hover:text-accent"
                : "rounded-[3px] bg-raised p-1 text-accent"
            }
          >
            {pageSize.width > pageSize.height ? (
              <RectangleHorizontal size={12} aria-hidden />
            ) : (
              <RectangleVertical size={12} aria-hidden />
            )}
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="Dupliquer cette page"
            aria-label="Dupliquer cette page"
            className="rounded-[3px] bg-raised p-1 text-muted hover:text-accent"
          >
            <Copy size={12} aria-hidden />
          </button>
          <button
            type="button"
            onClick={onRemove}
            title="Supprimer cette page"
            aria-label="Supprimer cette page"
            className="rounded-[3px] bg-raised p-1 text-muted hover:text-danger"
          >
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      </div>
      <div
        ref={assignRef}
        onClick={(event) => {
          // Désélection uniquement sur le fond de la page (pas sur une image).
          if (event.target === event.currentTarget) onSelectImage(null);
        }}
        onDragEnter={(event) => {
          // Fichier glissé (HTML5) : il sera empilé sur cette page au dépôt.
          event.preventDefault();
          onFileDragChange(page.id);
        }}
        onDragLeave={(event) => {
          // Ignorer les passages d'un enfant à l'autre de la feuille.
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          ) {
            return;
          }
          onFileDragChange(null);
        }}
        className="relative w-full overflow-hidden border"
        style={{
          aspectRatio: `${pageSize.width} / ${pageSize.height}`,
          backgroundColor: settings.backgroundColor,
          borderColor:
            isOver || fileDragOver ? "var(--accent)" : "var(--border)",
        }}
      >
        {images.map((image) => (
          <ImageLayer
            key={image.id}
            image={image}
            layout={computeImageLayout(image.placement, pageSettings)}
            scale={scale}
            selected={selectedImageId === image.id}
            onSelect={() => onSelectImage(image.id)}
            onPlacementChange={(patch) => onPlacementChange(image.id, patch)}
          />
        ))}
        {fileDragOver && (
          <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-bg/50 font-mono text-xs text-accent">
            déposer sur la page/ — les images s'empileront
          </span>
        )}
      </div>
    </div>
  );
}

/** Infobulle du bouton d'orientation par page (état courant + prochaine). */
function orientationTitle(
  pageSize: PageSizePt,
  orientation: PdfOrientation | null,
): string {
  const effective = pageSize.width > pageSize.height ? "paysage" : "portrait";
  if (orientation === null) {
    return `Orientation : réglage global (${effective}) — cliquer : portrait`;
  }
  if (orientation === "portrait") {
    return "Orientation : portrait (cette page) — cliquer : paysage";
  }
  return "Orientation : paysage (cette page) — cliquer : réglage global";
}