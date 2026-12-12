/**
 * Réglages du document PDF (phase 16) : format de page, orientation, marges,
 * couleur de fond, groupe « alléger/ » (résolution maximale + qualité JPEG +
 * préréglages un clic, comme le panneau qualité du convertisseur d'images)
 * et nom du fichier. Style DESIGN.md : labels mono terminés par « / ».
 */

import type {
  PdfDocumentSettings,
  PdfMaxResolution,
  PdfOrientation,
  PdfPageSize,
} from "@chat-local/shared";
import {
  LIGHTEN_PRESETS,
  MARGIN_PRESETS,
  ORIENTATION_LABELS,
  PAGE_SIZE_LABELS,
  RESOLUTION_OPTIONS,
  uniformMargins,
} from "../settings";

const fieldLabel = "font-mono text-xs text-muted";
const inputClass =
  "w-full rounded-[3px] border border-border bg-raised px-2 py-1 text-sm text-text " +
  "focus:outline focus:outline-1 focus:outline-accent";
const selectClass = inputClass;

interface SettingsPanelProps {
  settings: PdfDocumentSettings;
  onChange: (patch: Partial<PdfDocumentSettings>) => void;
}

export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  const marginValue = settings.margins.top === settings.margins.right &&
    settings.margins.top === settings.margins.bottom &&
    settings.margins.top === settings.margins.left
    ? settings.margins.top
    : null;

  const applyPreset = (dpi: 300 | 150 | 72, quality: number): void => {
    onChange({ maxResolution: dpi, jpegQuality: quality });
  };

  return (
    <section className="flex flex-col gap-4 rounded-[3px] border border-border bg-panel p-4">
      <p className="font-mono text-xs text-muted">réglages/</p>

      <div className="flex flex-col gap-1">
        <label htmlFor="pdf-page-size" className={fieldLabel}>
          format de page/
        </label>
        <select
          id="pdf-page-size"
          value={settings.pageSize}
          onChange={(event) =>
            onChange({ pageSize: event.target.value as PdfPageSize })
          }
          className={selectClass}
        >
          {(Object.keys(PAGE_SIZE_LABELS) as PdfPageSize[]).map((size) => (
            <option key={size} value={size}>
              {PAGE_SIZE_LABELS[size]}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="pdf-orientation" className={fieldLabel}>
          orientation/
        </label>
        <select
          id="pdf-orientation"
          value={settings.orientation}
          onChange={(event) =>
            onChange({ orientation: event.target.value as PdfOrientation })
          }
          className={selectClass}
        >
          {(Object.keys(ORIENTATION_LABELS) as PdfOrientation[]).map((value) => (
            <option key={value} value={value}>
              {ORIENTATION_LABELS[value]}
            </option>
          ))}
        </select>
        <p className="font-mono text-[11px] text-muted">
          └── automatique : selon le ratio de chaque image
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <span className={fieldLabel}>marges/</span>
        <div className="flex flex-wrap gap-1">
          {MARGIN_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChange({ margins: uniformMargins(preset.mm) })}
              className={`rounded-[3px] border px-2 py-1 font-mono text-[11px] ${
                marginValue === preset.mm
                  ? "border-accent text-accent"
                  : "border-border text-muted hover:text-text"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {(["top", "right", "bottom", "left"] as const).map((side) => (
            <label key={side} className="flex items-center gap-1">
              <span className="font-mono text-[11px] text-muted">{side}</span>
              <input
                type="number"
                min={0}
                max={100}
                aria-label={`Marge ${side} en millimètres`}
                value={settings.margins[side]}
                onChange={(event) =>
                  onChange({
                    margins: {
                      ...settings.margins,
                      [side]: Math.max(0, Number(event.target.value)),
                    },
                  })
                }
                className={inputClass}
              />
            </label>
          ))}
        </div>
        <p className="font-mono text-[11px] text-muted">└── en millimètres</p>
      </div>

      <div className="flex items-center gap-2">
        <label htmlFor="pdf-background" className={fieldLabel}>
          fond de page/
        </label>
        <input
          id="pdf-background"
          type="color"
          value={settings.backgroundColor}
          onChange={(event) => onChange({ backgroundColor: event.target.value })}
          className="h-7 w-9 cursor-pointer rounded-[3px] border border-border bg-raised"
        />
        <span className="font-mono text-xs text-muted">
          {settings.backgroundColor}
        </span>
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <p className={fieldLabel}>alléger le pdf/</p>
        <div className="flex flex-wrap gap-1">
          {LIGHTEN_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.dpi, preset.quality)}
              title={`${preset.dpi} dpi, qualité ${preset.quality}`}
              className="rounded-[3px] border border-border px-2 py-1 font-mono text-[11px] text-muted hover:border-accent hover:text-accent"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="pdf-resolution" className={fieldLabel}>
            résolution maximale/
          </label>
          <select
            id="pdf-resolution"
            value={String(settings.maxResolution)}
            onChange={(event) =>
              onChange({
                maxResolution:
                  event.target.value === "original"
                    ? "original"
                    : (Number(event.target.value) as PdfMaxResolution),
              })
            }
            className={selectClass}
          >
            {RESOLUTION_OPTIONS.map((option) => (
              <option key={option.label} value={String(option.value)}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="pdf-quality" className={fieldLabel}>
            qualité jpeg/ <span className="text-text">{settings.jpegQuality}</span>
          </label>
          <input
            id="pdf-quality"
            type="range"
            min={1}
            max={100}
            value={settings.jpegQuality}
            onChange={(event) => onChange({ jpegQuality: Number(event.target.value) })}
            className="w-full accent-[var(--accent)]"
          />
          <p className="font-mono text-[11px] text-muted">
            └── images réencodées avant intégration — le poids estimé suit
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <label htmlFor="pdf-file-name" className={fieldLabel}>
          nom du fichier/
        </label>
        <input
          id="pdf-file-name"
          type="text"
          value={settings.fileName}
          onChange={(event) => onChange({ fileName: event.target.value })}
          className={inputClass}
        />
        <p className="font-mono text-[11px] text-muted">└── sera complété par « .pdf »</p>
      </div>
    </section>
  );
}