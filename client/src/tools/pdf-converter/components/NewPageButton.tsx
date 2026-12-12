/**
 * Bouton « Nouvelle page » (phase 16) : ajoute une page vide au clic et
 * sert aussi de cible de dépôt — déposer une image dessus crée une page
 * qui la contient (dnd-kit).
 */

import { useDroppable } from "@dnd-kit/core";
import { FilePlus2 } from "lucide-react";
import { NEW_PAGE_DROP_ID } from "../dnd";

const ghostButton =
  "flex items-center gap-2 rounded-[3px] border border-border bg-panel px-4 py-2 text-sm text-text enabled:hover:text-accent disabled:opacity-60";

interface NewPageButtonProps {
  onAdd: () => void;
}

export function NewPageButton({ onAdd }: NewPageButtonProps) {
  const { setNodeRef, isOver } = useDroppable({ id: NEW_PAGE_DROP_ID });
  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onAdd}
      className={`${ghostButton} ${isOver ? "border-accent text-accent" : ""}`}
      title="Ajouter une page vide — ou déposer une image dessus"
    >
      <FilePlus2 size={14} aria-hidden /> Nouvelle page
    </button>
  );
}