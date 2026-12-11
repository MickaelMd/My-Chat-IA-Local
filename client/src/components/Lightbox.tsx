import { useEffect } from "react";
import { X } from "lucide-react";

export interface LightboxProps {
  /** URL de l'image à afficher en grand. */
  url: string;
  /** Nom du fichier (affiché en mono sous l'image). */
  filename: string;
  onClose: () => void;
}

/**
 * Aperçu en grand d'une image (phase 06) : voile sombre par-dessus la page,
 * image centrée dans ses limites, nom du fichier en mono. Fermeture par clic
 * sur le voile, la croix ou la touche Échap.
 */
export function Lightbox({ url, filename, onClose }: LightboxProps) {
  // Échap ferme l'aperçu ; on empêche aussi la navigation clavier des branches
  // (←/→) de réagir derrière le voile.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/85 p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Aperçu de ${filename}`}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer l'aperçu"
        title="Fermer l'aperçu"
        className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent"
      >
        <X size={18} aria-hidden />
      </button>
      <img
        src={url}
        alt={filename}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[80vh] max-w-[90vw] rounded-[3px] border border-border object-contain"
      />
      <p className="font-mono text-xs text-muted">{filename}</p>
    </div>
  );
}