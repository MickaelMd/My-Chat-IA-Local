import { LogOut, Shield, X } from "lucide-react";
import type { ToolDTO, UserDTO } from "@chat-local/shared";
import { ModeTabs } from "./ModeTabs";
import { navigate } from "../router";

interface ToolsSidebarProps {
  user: UserDTO;
  /** Outils activés (`null` = chargement en cours). */
  tools: ToolDTO[] | null;
  /** Statut du modèle (`null` = première vérification en cours). */
  modelOnline: boolean | null;
  /** Tiroir ouvert (uniquement pertinent sous 768 px). */
  open: boolean;
  onClose: () => void;
  onLogout: () => void;
}

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/**
 * Barre latérale du mode outils : même coque que les barres de chat et de
 * role play (tiroir sous 768 px, statut du modèle, utilisateur/déconnexion),
 * avec le sélecteur `chat/` `roleplay/` `outils/` et le label `outils/`.
 * Liste des outils **activés** : chaque entrée fait défiler la page vers la
 * section de l'outil correspondant.
 */
export function ToolsSidebar({ user, tools, modelOnline, open, onClose, onLogout }: ToolsSidebarProps) {
  /** Défilement vers la section d'un outil (puis fermeture du tiroir). */
  const goToTool = (id: string): void => {
    document
      .getElementById(`outil-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
    onClose();
  };

  return (
    <>
      {/* Fond assombri derrière le tiroir, sous 768 px uniquement. */}
      {open && (
        <div
          className="fixed inset-0 z-30 cursor-pointer bg-black/60 md:hidden"
          onClick={onClose}
          aria-hidden
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[280px] shrink-0 flex-col border-r border-border bg-panel transition-transform duration-200 md:static md:z-auto md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Outils"
      >
        <div className="border-b border-border px-3 py-2">
          {/* Sélecteur de mode : `outils/` actif ici. */}
          <ModeTabs active="outils" />
          <div className="mt-2 flex items-center justify-between">
            <h2 className="font-mono text-xs text-muted">outils/</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le menu"
              title="Fermer le menu"
              className={`${iconButton} md:hidden`}
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {tools === null ? (
            <p className="font-mono text-xs text-muted">chargement…</p>
          ) : tools.length === 0 ? (
            <p className="font-mono text-xs text-muted">
              └── aucun outil pour l'instant
            </p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {tools.map((tool) => (
                <li key={tool.id}>
                  <button
                    type="button"
                    onClick={() => goToTool(tool.id)}
                    title={tool.description}
                    className="w-full truncate rounded-[3px] px-2 py-1.5 text-left font-mono text-xs text-muted hover:bg-raised hover:text-accent"
                  >
                    └── {tool.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>

        <div className="border-t border-border px-3 py-2">
          <p
            className={`flex items-center gap-2 font-mono text-xs ${
              modelOnline === false ? "text-danger" : "text-muted"
            }`}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                modelOnline === null
                  ? "bg-muted"
                  : modelOnline
                    ? "bg-accent"
                    : "bg-danger"
              }`}
            />
            modèle/ {modelOnline === null ? "vérification…" : modelOnline ? "en ligne" : "hors ligne"}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
          <span className="truncate font-mono text-xs text-muted">{user.username}</span>
          <div className="flex items-center gap-1.5">
            {/* Page admin (phase 12) : visible uniquement pour le compte admin. */}
            {user.isAdmin && (
              <button
                type="button"
                onClick={() => navigate("/admin")}
                aria-label="Administration"
                title="Administration"
                className={iconButton}
              >
                <Shield size={16} aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              aria-label="Déconnexion"
              title="Déconnexion"
              className={iconButton}
            >
              <LogOut size={16} aria-hidden />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}