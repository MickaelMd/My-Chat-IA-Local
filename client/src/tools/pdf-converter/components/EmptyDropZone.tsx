/**
 * Zone de dépôt à vide (phases 16 → 17) : affiché quand le document n'a
 * aucune page — clic pour choisir des fichiers (le collage et le glisser-déposer
 * dans la fenêtre marchent aussi).
 */

interface EmptyDropZoneProps {
  onPick: () => void;
}

export function EmptyDropZone({ onPick }: EmptyDropZoneProps) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex w-full flex-col items-center gap-1 rounded-[3px] border border-dashed border-border bg-panel px-4 py-16 text-center hover:border-accent"
    >
      <span className="font-mono text-xs text-muted">glisser-déposer/</span>
      <span className="font-mono text-[11px] text-muted">
        └── ou cliquer pour choisir, ou coller (Ctrl/Cmd+V) — chaque image crée
        sa page
      </span>
    </button>
  );
}