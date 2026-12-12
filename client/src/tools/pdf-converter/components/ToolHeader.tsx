/**
 * En-tête de l'outil (phase 16) : titre mono, ajout de fichiers, nouvelle
 * page (aussi cible de dépôt), bouton réglages (mobile), poids estimé et
 * « Télécharger le PDF » — **uniquement au clic**.
 */

import { Download, FolderOpen, SlidersHorizontal } from "lucide-react";
import { formatBytes } from "../../converter/logic";
import { NewPageButton } from "./NewPageButton";

const ghostButton =
  "flex items-center gap-2 rounded-[3px] border border-border bg-panel px-4 py-2 text-sm text-text enabled:hover:text-accent disabled:opacity-60";
const primaryButton =
  "flex items-center gap-2 rounded-[3px] bg-accent px-4 py-2 text-sm text-white hover:bg-accent-hi disabled:opacity-60";

interface ToolHeaderProps {
  imageCount: number;
  downloading: boolean;
  estimateBytes: number | null;
  estimating: boolean;
  onPickFiles: () => void;
  onAddPage: () => void;
  onOpenSettings: () => void;
  onDownload: () => void;
}

export function ToolHeader({
  imageCount,
  downloading,
  estimateBytes,
  estimating,
  onPickFiles,
  onAddPage,
  onOpenSettings,
  onDownload,
}: ToolHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="font-mono text-sm text-text">convertisseur images → pdf/</p>
        <p className="font-mono text-[11px] text-muted">
          └── 100 % navigateur — aucune image n'est envoyée au serveur
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onPickFiles} className={ghostButton}>
          <FolderOpen size={14} aria-hidden /> Choisir des fichiers
        </button>
        <NewPageButton onAdd={onAddPage} />
        <button
          type="button"
          onClick={onOpenSettings}
          className={`${ghostButton} lg:hidden`}
        >
          <SlidersHorizontal size={14} aria-hidden /> Réglages
        </button>
        <span className="font-mono text-[11px] text-muted" aria-live="polite">
          {estimating
            ? "calcul…"
            : estimateBytes !== null
              ? `≈ ${formatBytes(estimateBytes)}`
              : ""}
        </span>
        <button
          type="button"
          onClick={onDownload}
          disabled={imageCount === 0 || downloading}
          className={primaryButton}
          title="Télécharger le PDF (uniquement sur clic)"
        >
          <Download size={14} aria-hidden />
          {downloading ? "génération…" : "Télécharger le PDF"}
        </button>
      </div>
    </div>
  );
}