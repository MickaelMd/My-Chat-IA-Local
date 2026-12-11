import { LogOut, Plus, Settings, Shield, X } from "lucide-react";
import type { CharacterDTO, UserDTO } from "@chat-local/shared";
import { ModeTabs } from "./ModeTabs";
import { navigate } from "../router";

interface RoleplaySidebarProps {
  characters: CharacterDTO[];
  loading: boolean;
  error: string | null;
  /** Personnage actuellement ouvert (page `/roleplay/personnages/:id`). */
  activeId: string | null;
  user: UserDTO;
  /** Statut du modèle (`null` = première vérification en cours). */
  modelOnline: boolean | null;
  /** Tiroir ouvert (uniquement pertinent sous 768 px). */
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNewCharacter: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/**
 * Barre latérale du mode role play (phase 10) : même coque que la barre de
 * chat (tiroir sous 768 px, statut du modèle, utilisateur/déconnexion), avec
 * le sélecteur `chat/` `roleplay/`, le label `personnages/`, la liste des
 * personnages en arborescence `└──` et le bouton « nouveau personnage ».
 */
export function RoleplaySidebar({
  characters,
  loading,
  error,
  activeId,
  user,
  modelOnline,
  open,
  onClose,
  onSelect,
  onNewCharacter,
  onOpenSettings,
  onLogout,
}: RoleplaySidebarProps) {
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
        aria-label="Role play"
      >
        <div className="border-b border-border px-3 py-2">
          {/* Sélecteur de mode : `roleplay/` actif ici. */}
          <ModeTabs active="roleplay" />
          <div className="mt-2 flex items-center justify-between">
            <h2 className="font-mono text-xs text-muted">personnages/</h2>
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

        <div className="p-3">
          <button
            type="button"
            onClick={onNewCharacter}
            className="flex w-full items-center gap-2 rounded-[3px] bg-raised px-3 py-2 text-sm text-text hover:text-accent"
          >
            <Plus size={16} aria-hidden />
            nouveau personnage
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {loading ? (
            <p className="font-mono text-xs text-muted">chargement…</p>
          ) : error !== null ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : characters.length === 0 ? (
            <p className="font-mono text-xs text-muted">
              └── aucun personnage pour l'instant
            </p>
          ) : (
            <ul className="space-y-0.5">
              {characters.map((character) => (
                <li key={character.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(character.id)}
                    className={`flex w-full items-baseline gap-2 rounded-[3px] py-1 text-left ${
                      character.id === activeId ? "text-text" : "text-muted hover:text-text"
                    }`}
                  >
                    <span aria-hidden className="shrink-0 font-mono text-xs text-muted">
                      └──
                    </span>
                    <span className="truncate text-sm">{character.name}</span>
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
              onClick={onOpenSettings}
              aria-label="Paramètres du role play"
              title="Paramètres du role play (personas, instructions)"
              className={iconButton}
            >
              <Settings size={16} aria-hidden />
            </button>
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