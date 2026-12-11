/** Styles partagés des boutons de la liste des comptes (page administration). */

export const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

export const smallButton =
  "rounded-[3px] bg-raised px-2 py-1 font-mono text-xs text-muted hover:text-accent disabled:opacity-60";

/** Format « 12/12/2026 14:30 » d'un horodatage Unix (ms). */
export function formatDate(ms: number): string {
  return new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}