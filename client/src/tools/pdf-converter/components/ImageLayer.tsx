/**
 * Couche image sur une page (phase 16) : positionnée d'après la fonction pure
 * shared (`computeImageLayout`, calculée par la feuille), **déplaçable en
 * direct** (dnd-kit : l'image suit le curseur via le DragOverlay ; même page →
 * décalage, autre page → déplacement), sélectionnée au clic, **tournable à la
 * souris** (poignées de rotation hors des quatre coins, curseur de rotation
 * fléchée façon Photoshop : angle libre autour du centre, aimantation aux
 * quarts de tour à moins de 4°)
 * ou par les boutons
 * ±90° de la barre d'outils, et redimensionnable par ses poignées de coin
 * (hors mode « personnalisée » → bascule en mode personnalisé ; proportions
 * verrouillées par défaut ; deltas projetés dans les axes de l'image tournée).
 * Les poignées sont des frères du corps draggable : leur `pointerdown` ne
 * déclenche jamais un glisser dnd-kit.
 */

import { useRef } from "react";
import { useDraggable } from "@dnd-kit/core";
import {
  normalizeRotation,
  type ImageLayout,
  type ImagePlacement,
} from "@chat-local/shared";
import { ROTATE_CURSOR } from "../cursors";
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

/** Décalage (px) des poignées de rotation hors des coins. */
const ROTATE_HANDLE_OFFSET = 16;

/** Aimantation : un quart de tour à moins de 4° est visé exactement. */
const SNAP_DEGREES = 4;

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
  const boxRef = useRef<HTMLDivElement | null>(null);
  const resizeRef = useRef<{
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    placement: ImagePlacement;
    corner: Corner;
  } | null>(null);
  const rotateRef = useRef<{
    startAngle: number;
    startRotation: number;
    cx: number;
    cy: number;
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
    // Deltas écran projetés dans les axes de l'image (tournée de θ, sens
    // horaire) : sinon le redimensionnement glisse quand l'image est tournée.
    const rad = (image.placement.rotation * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const dxPt = (event.clientX - state.startX) / scale;
    const dyPt = (event.clientY - state.startY) / scale;
    let width = Math.max(
      MIN_PT,
      state.startWidth + corner.hx * (dxPt * c + dyPt * s),
    );
    let height = Math.max(
      MIN_PT,
      state.startHeight + corner.hy * (-dxPt * s + dyPt * c),
    );
    if (image.lockAspect) {
      height = Math.max(MIN_PT, (width * state.startHeight) / state.startWidth);
    }
    // Le coin opposé reste fixe : le centre se décale de la moitié du gain
    // (axes image, recomposé dans les axes de la page).
    const lx = (corner.hx * (width - state.startWidth)) / 2;
    const ly = (corner.hy * (height - state.startHeight)) / 2;
    onPlacementChange({
      fitMode: "custom",
      customWidth: width,
      customHeight: height,
      offsetX: state.placement.offsetX + lx * c - ly * s,
      offsetY: state.placement.offsetY + lx * s + ly * c,
    });
  };

  const endResize = (event: React.PointerEvent): void => {
    resizeRef.current = null;
    (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
  };

  const startRotate = (event: React.PointerEvent): void => {
    event.stopPropagation();
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const box = boxRef.current?.getBoundingClientRect();
    const cx = box === undefined ? event.clientX : box.x + box.width / 2;
    const cy = box === undefined ? event.clientY : box.y + box.height / 2;
    rotateRef.current = {
      startAngle:
        (Math.atan2(event.clientY - cy, event.clientX - cx) * 180) / Math.PI,
      startRotation: image.placement.rotation,
      cx,
      cy,
    };
  };

  const moveRotate = (event: React.PointerEvent): void => {
    const state = rotateRef.current;
    if (state === null) return;
    const angle =
      (Math.atan2(event.clientY - state.cy, event.clientX - state.cx) * 180) /
      Math.PI;
    let rotation = state.startRotation + (angle - state.startAngle);
    const snapped = Math.round(rotation / 90) * 90;
    if (Math.abs(rotation - snapped) <= SNAP_DEGREES) rotation = snapped;
    onPlacementChange({ rotation: normalizeRotation(rotation) });
  };

  const endRotate = (event: React.PointerEvent): void => {
    rotateRef.current = null;
    (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
  };

  const { rect } = layout;
  const rotation = image.placement.rotation;
  const width = rect.width * scale;
  const height = rect.height * scale;
  return (
    <div
      ref={boxRef}
      className="absolute"
      style={{
        left: rect.x * scale,
        top: rect.y * scale,
        width,
        height,
        // Rotation autour du centre : poignées et corps tournent ensemble.
        transform: `rotate(${rotation}deg)`,
      }}
    >
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        onClick={onSelect}
        className="relative h-full w-full touch-none"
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
            inset: 0,
            width: "100%",
            height: "100%",
            maxWidth: "none",
            maxHeight: "none",
            objectFit,
          }}
        />
      </div>
      {selected &&
        !isDragging &&
        CORNERS.map((corner) => (
          <span key={corner.name}>
            <span
              role="presentation"
              onPointerDown={(event) => startResize(event, corner)}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              className={`absolute z-10 h-2.5 w-2.5 rounded-[1px] border border-accent bg-panel ${corner.className}`}
              style={{ cursor: corner.cursor, touchAction: "none" }}
            />
            <span
              role="presentation"
              onPointerDown={startRotate}
              onPointerMove={moveRotate}
              onPointerUp={endRotate}
              title="Faire pivoter l'image (angle libre)"
              className="absolute z-10 h-2.5 w-2.5 rounded-full border border-accent bg-panel"
              style={{
                left: corner.hx === -1 ? -ROTATE_HANDLE_OFFSET : undefined,
                right: corner.hx === 1 ? -ROTATE_HANDLE_OFFSET : undefined,
                top: corner.hy === -1 ? -ROTATE_HANDLE_OFFSET : undefined,
                bottom: corner.hy === 1 ? -ROTATE_HANDLE_OFFSET : undefined,
                cursor: ROTATE_CURSOR,
                touchAction: "none",
              }}
            />
          </span>
        ))}
    </div>
  );
}