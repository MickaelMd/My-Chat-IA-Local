/**
 * Cibles et données du glisser-déposer (dnd-kit) du convertisseur PDF
 * (phase 16) : les feuilles sont droppables sous `page:<id>`, les miniatures
 * triables sous `<id>` brut, et le bouton « nouvelle page » sous une cible
 * dédiée (déposer une image dessus crée une page qui la contient).
 */

/** Identifiant de la cible de dépôt « nouvelle page ». */
export const NEW_PAGE_DROP_ID = "new-page-drop";

/** Données portées par les éléments draggables. */
export interface DragData {
  kind?: string;
  imageId?: string;
  pageId?: string;
}

/**
 * Identifiant de page d'un dépôt, sinon `null` (cible « nouvelle page ») :
 * `page:<id>` → `<id>` ; un id brut est celui d'une miniature triable.
 */
export function pageIdOfDrop(overId: string): string | null {
  if (overId === NEW_PAGE_DROP_ID) return null;
  if (overId.startsWith("page:")) return overId.slice("page:".length);
  return overId;
}