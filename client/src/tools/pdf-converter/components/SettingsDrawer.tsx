/**
 * Tiroir de réglages (phase 16) : sous 768/1024 px, le panneau de réglages
 * du document passe dans un tiroir latéral (overlay + panneau), ouvert par
 * le bouton « Réglages » de l'en-tête.
 */

import type { PdfDocumentSettings } from "@chat-local/shared";
import { SettingsPanel } from "./SettingsPanel";

interface SettingsDrawerProps {
  open: boolean;
  settings: PdfDocumentSettings;
  onChange: (patch: Partial<PdfDocumentSettings>) => void;
  onClose: () => void;
}

export function SettingsDrawer({
  open,
  settings,
  onChange,
  onClose,
}: SettingsDrawerProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-30 lg:hidden">
      <div
        className="absolute inset-0 bg-bg/70"
        onClick={onClose}
        aria-hidden
      />
      <div className="absolute inset-y-0 right-0 w-80 overflow-y-auto border-l border-border bg-bg p-3">
        <button
          type="button"
          onClick={onClose}
          className="mb-2 font-mono text-xs text-muted hover:text-danger"
        >
          ✕ fermer
        </button>
        <SettingsPanel settings={settings} onChange={onChange} />
      </div>
    </div>
  );
}