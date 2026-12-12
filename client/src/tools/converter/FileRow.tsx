/**
 * Ligne d'un fichier dans la liste du convertisseur (phase 14) : miniature,
 * nom, format/dimensions d'origine, poids avant → après (estimé puis réel),
 * statut, format forcé par fichier, et actions (Convertir, Télécharger —
 * actif seulement si converti et à jour, Retirer).
 */

import { useState } from "react";
import { Download, Image as ImageIcon, LoaderCircle, Trash2 } from "lucide-react";
import type { ImageOutputFormat } from "@chat-local/shared";
import {
  FORMAT_EXTENSIONS,
  OUTPUT_FORMATS,
  formatBytes,
  formatDelta,
} from "./logic";
import type { ConverterFile } from "./types";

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

const smallButton =
  "flex items-center gap-1 rounded-[3px] bg-raised px-2 py-1 font-mono text-xs " +
  "text-text hover:text-accent disabled:opacity-40 disabled:hover:text-text";

interface FileRowProps {
  entry: ConverterFile;
  /** Format choisi pour le lot (valeur par défaut de la ligne). */
  batchFormat: ImageOutputFormat;
  /** Signature des options résolues pour cette ligne, à l'instant T. */
  currentSignature: string;
  onConvert: () => void;
  onDownload: () => void;
  onRemove: () => void;
  onFormatChange: (format: ImageOutputFormat | null) => void;
}

export function FileRow({
  entry,
  batchFormat,
  currentSignature,
  onConvert,
  onDownload,
  onRemove,
  onFormatChange,
}: FileRowProps) {
  const [previewFailed, setPreviewFailed] = useState(false);

  const stale = entry.status === "done" && entry.convertedSignature !== currentSignature;
  const canDownload =
    entry.status === "done" && !stale && entry.resultBlob !== null && entry.outputName !== null;

  const dot = entry.file.name.lastIndexOf(".");
  const originalFormat =
    dot > 0 ? entry.file.name.slice(dot + 1).toUpperCase() : FORMAT_EXTENSIONS[batchFormat].toUpperCase();
  const dimensions =
    entry.width !== null && entry.height !== null
      ? ` · ${entry.width}×${entry.height}`
      : "";

  const afterBytes = entry.status === "done" ? entry.resultBytes : entry.estimatedBytes;
  let weightLine: string;
  if (afterBytes !== null && afterBytes !== undefined) {
    weightLine = `${formatBytes(entry.file.size)} → ${formatBytes(afterBytes)} (${formatDelta(entry.file.size, afterBytes)})`;
  } else if (entry.estimating) {
    weightLine = `${formatBytes(entry.file.size)} → calcul…`;
  } else {
    weightLine = formatBytes(entry.file.size);
  }

  let statusLine: string;
  let statusColor = "text-muted";
  if (entry.status === "converting") {
    statusLine = "conversion…";
  } else if (entry.status === "error") {
    statusLine = `erreur : ${entry.error ?? "message inconnu"}`;
    statusColor = "text-danger";
  } else if (entry.status === "done") {
    statusLine = stale ? "terminé · à reconvertir" : "terminé";
    statusColor = stale ? "text-muted" : "text-accent";
  } else if (entry.estimating) {
    statusLine = "calcul…";
  } else {
    statusLine = "en attente";
  }

  return (
    <li className="flex flex-wrap items-center gap-3 rounded-[3px] border border-border bg-panel px-3 py-2">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[3px] border border-border bg-bg">
        {previewFailed ? (
          <ImageIcon size={16} aria-hidden className="text-muted" />
        ) : (
          <img
            src={entry.previewUrl}
            alt=""
            className="h-full w-full object-contain"
            onError={() => setPreviewFailed(true)}
          />
        )}
      </div>

      <div className="min-w-[180px] flex-1">
        <p className="truncate text-sm text-text" title={entry.file.name}>
          {entry.file.name}
        </p>
        <p className="font-mono text-[11px] text-muted">
          {originalFormat}
          {dimensions} · {weightLine}
        </p>
        <p className={`flex items-center gap-1 font-mono text-[11px] ${statusColor}`}>
          {entry.status === "converting" && (
            <LoaderCircle size={11} aria-hidden className="animate-spin" />
          )}
          {statusLine}
        </p>
      </div>

      <select
        value={entry.formatOverride ?? ""}
        onChange={(event) =>
          onFormatChange(event.target.value === "" ? null : (event.target.value as ImageOutputFormat))
        }
        aria-label={`Format de sortie pour ${entry.file.name}`}
        className="rounded-[3px] border border-border bg-raised px-1 py-1 font-mono text-xs text-text focus:outline focus:outline-1 focus:outline-accent"
      >
        <option value="">lot ({FORMAT_LABELS[batchFormat]})</option>
        {OUTPUT_FORMATS.map((format) => (
          <option key={format} value={format}>
            {FORMAT_LABELS[format]}
          </option>
        ))}
      </select>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onConvert}
          disabled={entry.status === "converting"}
          className={smallButton}
        >
          {entry.status === "converting" ? "conversion…" : stale ? "Reconvertir" : "Convertir"}
        </button>
        <button
          type="button"
          onClick={onDownload}
          disabled={!canDownload}
          title={canDownload ? "Télécharger" : "Disponible après conversion à jour"}
          className={smallButton}
        >
          <Download size={13} aria-hidden /> Télécharger
        </button>
        <button
          type="button"
          onClick={onRemove}
          title="Retirer"
          aria-label={`Retirer ${entry.file.name}`}
          className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-danger"
        >
          <Trash2 size={13} aria-hidden />
        </button>
      </div>
    </li>
  );
}