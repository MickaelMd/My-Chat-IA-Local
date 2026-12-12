import { useEffect, useState } from "react";

/**
 * Routeur minimal : pas de dépendance supplémentaire autorisée (AGENTS.md).
 * L'état de navigation vit dans l'URL ; `navigate` pousse une entrée et
 * notifie les écouteurs `popstate` pour que `usePathname` se mette à jour.
 */

/** Chemin courant (ex. `/`, `/c/<id>`), mis à jour au changement d'historique. */
export function usePathname(): string {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = (): void => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return pathname;
}

/** Navigue vers `to` sans rechargement complet de la page. */
export function navigate(to: string): void {
  if (window.location.pathname === to) return;
  window.history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Extrait l'identifiant de conversation d'un chemin `/c/:id`, sinon `null`. */
export function conversationIdFromPath(pathname: string): string | null {
  const match = /^\/c\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/** Vrai pour tous les chemins du mode role play (`/roleplay…`). */
export function isRoleplayPath(pathname: string): boolean {
  return pathname === "/roleplay" || pathname.startsWith("/roleplay/");
}

/** Extrait l'identifiant de personnage d'un chemin `/roleplay/personnages/:id`. */
export function characterIdFromPath(pathname: string): string | null {
  const match = /^\/roleplay\/personnages\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/** Extrait l'identifiant d'outil d'un chemin `/outils/:id`, sinon `null`
 * (`/outils` seul = liste des outils). */
export function toolIdFromPath(pathname: string): string | null {
  const match = /^\/outils\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}