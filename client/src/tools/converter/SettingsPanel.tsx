/**
 * Panneau de réglages du convertisseur (phase 14) : panneau unique pour tout
 * le lot — format, qualité/compression, sans perte, redimensionnement,
 * métadonnées, fond d'aplatissement. Style DESIGN.md : labels mono terminés
 * par « / », contrôles sobres, aucune lueur.
 */

import type { ImageOutputFormat } from "@chat-local/shared";
import {
  OUTPUT_FORMATS,
  hasLosslessControl,
  hasQualityControl,
  qualityLabel,
  type ConverterSettings,
} from "./logic";

const FORMAT_LABELS: Record<ImageOutputFormat, string> = {
  jpeg: "JPEG",
  png: "PNG",
  webp: "WebP",
  avif: "AVIF",
  gif: "GIF",
  tiff: "TIFF",
  bmp: "BMP",
  ico: "ICO",
};

const fieldLabel = "font-mono text-xs text-muted";
const inputClass =
  "w-full rounded-[3px] border border-border bg-raised px-2 py-1 text-sm text-text " +
  "focus:outline focus:outline-1 focus:outline-accent";

interface SettingsPanelProps {
  settings: ConverterSettings;
  onChange: (patch: Partial<ConverterSettings>) => void;
}

export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  const quality = hasQualityControl(settings.format);
  const lossless = hasLosslessControl(settings.format);
  const qualityEnabled = quality && !settings.lossless;

  return (
    <section className="flex flex-col gap-4 rounded-[3px] border border-border bg-panel p-4">
      <p className="font-mono text-xs text-muted">réglages/</p>

      <div className="flex flex-col gap-1">
        <label htmlFor="converter-format" className={fieldLabel}>
          format/
        </label>
        <select
          id="converter-format"
          value={settings.format}
          onChange={(event) =>
            onChange({ format: event.target.value as ImageOutputFormat })
          }
          className={inputClass}
        >
          {OUTPUT_FORMATS.map((format) => (
            <option key={format} value={format}>
              {FORMAT_LABELS[format]}
            </option>
          ))}
        </select>
        <p className="font-mono text-[11px] text-muted">
          └── modifiable fichier par fichier dans la liste
        </p>
      </div>

      {quality ? (
        <div className="flex flex-col gap-1">
          <label htmlFor="converter-quality" className={fieldLabel}>
            {qualityLabel(settings.format)}/{" "}
            <span className="text-text">{settings.quality}</span>
          </label>
          <input
            id="converter-quality"
            type="range"
            min={1}
            max={100}
            value={settings.quality}
            disabled={!qualityEnabled}
            onChange={(event) => onChange({ quality: Number(event.target.value) })}
            className="w-full accent-[var(--accent)] disabled:opacity-40"
          />
          {settings.lossless ? (
            <p className="font-mono text-[11px] text-muted">
              └── ignorée (sans perte coché)
            </p>
          ) : (
            settings.format === "png" && (
              <p className="font-mono text-[11px] text-muted">
                └── plus le niveau est élevé, plus le fichier est compressé
              </p>
            )
          )}
        </div>
      ) : (
        <p className="font-mono text-[11px] text-muted">
          ce format n'a pas de réglage de qualité
        </p>
      )}

      {lossless && (
        <label className="flex items-center gap-2 text-sm text-text">
          <input
            type="checkbox"
            checked={settings.lossless}
            onChange={(event) => onChange({ lossless: event.target.checked })}
            className="accent-[var(--accent)]"
          />
          sans perte
        </label>
      )}

      <div className="flex flex-col gap-1">
        <span className={fieldLabel}>redimensionnement (facultatif)/</span>
        <div className="flex gap-2">
          <input
            type="number"
            min={1}
            placeholder="largeur max"
            aria-label="Largeur maximale en pixels"
            value={settings.maxWidth ?? ""}
            onChange={(event) =>
              onChange({
                maxWidth:
                  event.target.value === "" ? null : Number(event.target.value),
              })
            }
            className={inputClass}
          />
          <input
            type="number"
            min={1}
            placeholder="hauteur max"
            aria-label="Hauteur maximale en pixels"
            value={settings.maxHeight ?? ""}
            onChange={(event) =>
              onChange({
                maxHeight:
                  event.target.value === "" ? null : Number(event.target.value),
              })
            }
            className={inputClass}
          />
        </div>
        <p className="font-mono text-[11px] text-muted">
          └── proportions conservées, vide = pas de borne
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm text-text">
        <input
          type="checkbox"
          checked={settings.stripMetadata}
          onChange={(event) =>
            onChange({ stripMetadata: event.target.checked })
          }
          className="accent-[var(--accent)]"
        />
        supprimer les métadonnées (EXIF)
      </label>

      <div className="flex items-center gap-2">
        <label htmlFor="converter-background" className={fieldLabel}>
          fond d'aplatissement/
        </label>
        <input
          id="converter-background"
          type="color"
          value={settings.background}
          onChange={(event) => onChange({ background: event.target.value })}
          className="h-7 w-9 cursor-pointer rounded-[3px] border border-border bg-raised"
          title="Couleur de fond pour aplatir la transparence (JPEG, BMP)"
        />
        <span className="font-mono text-xs text-muted">{settings.background}</span>
      </div>
      <p className="font-mono text-[11px] text-muted">
        └── transparence aplatie sur ce fond (JPEG, BMP)
      </p>
    </section>
  );
}