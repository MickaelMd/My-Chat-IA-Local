/**
 * Barre d'outils de l'image sélectionnée (phases 16 → 17) : modes de taille,
 * boutons d'alignement, **rotation par quarts de tour** (sens horaire /
 * antihoraire — l'angle libre se règle à la souris, poignées de coin),
 * **superposition** (premier plan / arrière-plan dans la page), curseur de
 * taille en pourcentage, case « verrouiller les proportions » et suppression.
 * Les décalages d'alignement sont calculés depuis la mise en page courante
 * (même fonction pure que le PDF) ; le pourcentage porte sur les dimensions
 * natives **non tournées** (le rectangle dessiné est la boîte non tournée).
 */

import {
  MM_TO_PT,
  PX_TO_PT,
  rotateImageBy,
  type ImageFitMode,
  type ImageLayout,
  type ImagePlacement,
  type PdfDocumentSettings,
} from "@chat-local/shared";
import {
  BringToFront,
  RotateCcw,
  RotateCw,
  SendToBack,
  Trash2,
} from "lucide-react";
import { FIT_MODE_LABELS } from "../settings";
import type { PdfImage } from "../types";

const FIT_MODES: readonly ImageFitMode[] = ["fit", "fill", "actual", "custom"];

interface ImageToolbarProps {
  image: PdfImage;
  layout: ImageLayout;
  settings: PdfDocumentSettings;
  onPlacementChange: (patch: Partial<ImagePlacement>) => void;
  onToggleLock: (locked: boolean) => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onRemove: () => void;
}

export function ImageToolbar({
  image,
  layout,
  settings,
  onPlacementChange,
  onToggleLock,
  onBringToFront,
  onSendToBack,
  onRemove,
}: ImageToolbarProps) {
  const { rect, page } = layout;
  const contentWidth =
    page.width - (settings.margins.left + settings.margins.right) * MM_TO_PT;
  const contentHeight =
    page.height - (settings.margins.top + settings.margins.bottom) * MM_TO_PT;
  // Dimensions natives non tournées : le pourcentage de « taille réelle »
  // porte sur la largeur effectivement dessinée (boîte non tournée).
  const nativeWidth = image.placement.sourceWidth * PX_TO_PT;
  const nativeHeight = image.placement.sourceHeight * PX_TO_PT;
  const percent = Math.round((rect.width / nativeWidth) * 100);

  const align = (axis: "center" | "top" | "bottom" | "left" | "right"): void => {
    if (axis === "center") onPlacementChange({ offsetX: 0, offsetY: 0 });
    else if (axis === "top") onPlacementChange({ offsetY: -(contentHeight - rect.height) / 2 });
    else if (axis === "bottom") onPlacementChange({ offsetY: (contentHeight - rect.height) / 2 });
    else if (axis === "left") onPlacementChange({ offsetX: -(contentWidth - rect.width) / 2 });
    else onPlacementChange({ offsetX: (contentWidth - rect.width) / 2 });
  };

  const setPercent = (value: number): void => {
    const width = (nativeWidth * value) / 100;
    const height = image.lockAspect
      ? (width * nativeHeight) / nativeWidth
      : (rect.height * width) / rect.width;
    onPlacementChange({ fitMode: "custom", customWidth: width, customHeight: height });
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[3px] border border-border bg-panel px-3 py-2">
      <div className="flex items-center gap-1">
        <span className="font-mono text-[11px] text-muted">taille/</span>
        {FIT_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() =>
              onPlacementChange(
                mode === "custom"
                  ? { fitMode: "custom", customWidth: rect.width, customHeight: rect.height }
                  : { fitMode: mode },
              )
            }
            className={`rounded-[3px] border px-2 py-1 font-mono text-[11px] ${
              image.placement.fitMode === mode
                ? "border-accent text-accent"
                : "border-border text-muted hover:text-text"
            }`}
          >
            {FIT_MODE_LABELS[mode]}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1">
        <span className="font-mono text-[11px] text-muted">aligner/</span>
        {(
          [
            ["gauche", "left"],
            ["centrer", "center"],
            ["droite", "right"],
            ["haut", "top"],
            ["bas", "bottom"],
          ] as const
        ).map(([label, axis]) => (
          <button
            key={axis}
            type="button"
            onClick={() => align(axis)}
            className="rounded-[3px] border border-border px-2 py-1 font-mono text-[11px] text-muted hover:text-accent"
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1">
        <span className="font-mono text-[11px] text-muted">tourner/</span>
        <button
          type="button"
          onClick={() =>
            onPlacementChange({
              rotation: rotateImageBy(image.placement.rotation, -90),
            })
          }
          title="Pivoter de 90° (sens antihoraire)"
          aria-label="Pivoter de 90° (sens antihoraire)"
          className="rounded-[3px] border border-border px-2 py-1 text-muted hover:text-accent"
        >
          <RotateCcw size={12} aria-hidden />
        </button>
        <button
          type="button"
          onClick={() =>
            onPlacementChange({
              rotation: rotateImageBy(image.placement.rotation, 90),
            })
          }
          title="Pivoter de 90° (sens horaire)"
          aria-label="Pivoter de 90° (sens horaire)"
          className="rounded-[3px] border border-border px-2 py-1 text-muted hover:text-accent"
        >
          <RotateCw size={12} aria-hidden />
        </button>
        <span
          className="font-mono text-[11px] text-muted"
          title="Angle courant (rotation libre à la souris, poignées de coin)"
        >
          {Math.round(image.placement.rotation)}°
        </span>
      </div>

      <div className="flex items-center gap-1">
        <span className="font-mono text-[11px] text-muted">superposer/</span>
        <button
          type="button"
          onClick={onSendToBack}
          title="Passer à l'arrière-plan de la page"
          aria-label="Passer à l'arrière-plan de la page"
          className="rounded-[3px] border border-border px-2 py-1 text-muted hover:text-accent"
        >
          <SendToBack size={12} aria-hidden />
        </button>
        <button
          type="button"
          onClick={onBringToFront}
          title="Passer au premier plan de la page"
          aria-label="Passer au premier plan de la page"
          className="rounded-[3px] border border-border px-2 py-1 text-muted hover:text-accent"
        >
          <BringToFront size={12} aria-hidden />
        </button>
      </div>

      <div className="flex min-w-40 flex-1 items-center gap-2">
        <label htmlFor="image-size-percent" className="font-mono text-[11px] text-muted">
          {percent}%
        </label>
        <input
          id="image-size-percent"
          type="range"
          min={5}
          max={300}
          value={Math.min(300, Math.max(5, percent))}
          onChange={(event) => setPercent(Number(event.target.value))}
          className="w-full accent-[var(--accent)]"
          title="Taille en pourcentage de la taille réelle"
        />
      </div>

      <label className="flex items-center gap-2 text-xs text-text">
        <input
          type="checkbox"
          checked={image.lockAspect}
          onChange={(event) => onToggleLock(event.target.checked)}
          className="accent-[var(--accent)]"
        />
        verrouiller les proportions
      </label>

      <button
        type="button"
        onClick={onRemove}
        title="Supprimer cette image de sa page"
        className="flex items-center gap-1 rounded-[3px] bg-raised px-2 py-1 font-mono text-[11px] text-muted hover:text-danger"
      >
        <Trash2 size={12} aria-hidden /> supprimer
      </button>
    </div>
  );
}