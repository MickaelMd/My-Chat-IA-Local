/**
 * Couche image sur une page (phase 16) : positionnée d'après la fonction pure
 * shared (`computeImageLayout`, calculée par la feuille), **déplaçable en
 * direct** (dnd-kit : l'image suit le curseur via le DragOverlay ; même page →
 * décalage, autre page → déplacement), sélectionnée au clic, **tournee par
 * quarts de tour** (rotation CSS dans la boîte dessinée : 90°/270° permutent
 * la boîte non tournée, centrée) et redimensionnable par ses quatre poignées
 * (redimensionner hors mode « personnalisée » bascule en mode personnalisé ;
 * proportions verrouillées par défaut). Les poignées sont des frères du corps
 * draggable : leur `pointerdown` ne déclenche jamais un glisser dnd-kit.
 */

import { useRef } from "react";
import { useDraggable } from "@dnd-kit/core";
import type { ImageLayout, ImagePlacement } from "@chat-local/shared";
import type { PdfImage } from "../types";

/** Poignée : coin de l'image et signe du décalage horizontal/vertical. */
interface Corner {
  name: string;
  hx: 1 | -1;
  hy: 1 | -1;
  className: string;
  cursor: string;
}

const CORNERS: readonly Corner[] = [
  { name: "nw", hx: -1, hy: -1, className: "left-0 top-0 -translate-x-1/2 -translate-y-1/2", cursor: "nwse-resize" },
  { name: "ne", hx: 1, hy: -1, className: "right-0 top-0 translate-x-1/2 -translate-y-1/2", cursor: "nesw-resize" },
  { name: "sw", hx: -1, hy: 1, className: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2", cursor: "nesw-resize" },
  { name: "se", hx: 1, hy: 1, className: "bottom-0 right-0 translate-x-1/2 translate-y-1/2", cursor: "nwse-resize" },
];

/** Taille minimale dessinée (points), comme dans les éditeurs. */
const MIN_PT = 10;

interface ImageLayerProps {
  image: PdfImage;
  /** Mise en page calculée par la feuille (fonction pure shared). */
  layout: ImageLayout;
  /** Facteur points → pixels de la feuille (poignées et décalages). */
  scale: number;
  selected: boolean;
  onSelect: () => void;
  onPlacementChange: (patch: Partial<ImagePlacement>) => void;
}

export function ImageLayer({
  image,
  layout,
  scale,
  selected,
  onSelect,
  onPlacementChange,
}: ImageLayerProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `image:${image.id}`,
    data: { kind: "image", imageId: image.id },
  });
  const resizeRef = useRef<{
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    placement: ImagePlacement;
    corner: Corner;
  } | null>(null);

  const objectFit =
    image.placement.fitMode === "fill"
      ? "cover"
      : image.placement.fitMode === "custom"
        ? "fill"
        : "contain";

  const startResize = (event: React.PointerEvent, corner: Corner): void => {
    event.stopPropagation();
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    resizeRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startWidth: layout.rect.width,
      startHeight: layout.rect.height,
      placement: image.placement,
      corner,
    };
  };

  const moveResize = (event: React.PointerEvent): void => {
    const state = resizeRef.current;
    if (state === null) return;
    const { corner } = state;
    const dxPt = (event.clientX - state.startX) / scale;
    const dyPt = (event.clientY - state.startY) / scale;
    let width = Math.max(MIN_PT, state.startWidth + corner.hx * dxPt);
    let height = Math.max(MIN_PT, state.startHeight + corner.hy * dyPt);
    if (image.lockAspect) {
      height = Math.max(MIN_PT, (width * state.startHeight) / state.startWidth);
    }
    // Le coin opposé reste fixe : le centre se décale de la moitié du gain.
    onPlacementChange({
      fitMode: "custom",
      customWidth: width,
      customHeight: height,
      offsetX: state.placement.offsetX + (corner.hx * (width - state.startWidth)) / 2,
      offsetY: state.placement.offsetY + (corner.hy * (height - state.startHeight)) / 2,
    });
  };

  const endResize = (event: React.PointerEvent): void => {
    resizeRef.current = null;
    (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
  };

  const { rect } = layout;
  const rotation = image.placement.rotation;
  // 90°/270° : la boîte non tournée a les dimensions permutées et son centre
  // reste celui du rectangle dessiné (rotation autour du centre).
  const swapped = rotation % 180 !== 0;
  const width = rect.width * scale;
  const height = rect.height * scale;
  return (
    <div
      className="absolute"
      style={{
        left: rect.x * scale,
        top: rect.y * scale,
        width,
        height,
      }}
    >
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        onClick={onSelect}
        className="relative h-full w-full touch-none overflow-hidden"
        style={{
          cursor: "move",
          opacity: isDragging ? 0.35 : 1,
          outline: selected ? "2px solid var(--accent)" : undefined,
          outlineOffset: selected ? 1 : undefined,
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
      {selected &&
        !isDragging &&
        CORNERS.map((corner) => (
          <span
            key={corner.name}
            role="presentation"
            onPointerDown={(event) => startResize(event, corner)}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            className={`absolute z-10 h-2.5 w-2.5 rounded-[1px] border border-accent bg-panel ${corner.className}`}
            style={{ cursor: corner.cursor, touchAction: "none" }}
          />
        ))}
    </div>
  );
}