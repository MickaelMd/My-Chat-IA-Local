import { LogOut, Plus, Settings, Shield, X } from "lucide-react";
import type { CharacterDTO, ConversationDTO, UserDTO } from "@chat-local/shared";
import { ModeTabs } from "./ModeTabs";
import { navigate } from "../router";

interface RpDiscussionSidebarProps {
  /** Personnage de la discussion ouverte. */
  character: CharacterDTO;
  /** Discussions du personnage (de la plus récente à la plus ancienne). */
  discussions: ConversationDTO[];
  loading: boolean;
  /** Discussion actuellement ouverte (`/c/:id`). */
  activeId: string | null;
  user: UserDTO;
  /** Statut du modèle (`null` = première vérification en cours). */
  modelOnline: boolean | null;
  /** Tiroir ouvert (uniquement pertinent sous 768 px). */
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNewDiscussion: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/**
 * Barre latérale d'une discussion RP (phase 11) : même coque que la barre de
 * chat, avec le sélecteur `chat/` `roleplay/`, le fil d'ariane
 * `personnages/ → <personnage> → discussions/` (personnages et personnage
 * cliquables pour remonter), la liste des discussions du personnage et le
 * bouton « nouvelle discussion ».
 */
export function RpDiscussionSidebar({
  character,
  discussions,
  loading,
  activeId,
  user,
  modelOnline,
  open,
  onClose,
  onSelect,
  onNewDiscussion,
  onOpenSettings,
  onLogout,
}: RpDiscussionSidebarProps) {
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
        aria-label="Discussion de role play"
      >
        <div className="border-b border-border px-3 py-2">
          {/* Sélecteur de mode : `roleplay/` actif ici. */}
          <ModeTabs active="roleplay" />
          {/* Fil d'ariane : personnages/ → personnage → discussions/. */}
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="min-w-0 font-mono text-xs text-muted">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate("/roleplay");
                }}
                className="hover:text-text"
                title="Retour à la galerie"
              >
                └── personnages/
              </button>{" "}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(`/roleplay/personnages/${encodeURIComponent(character.id)}`);
                }}
                className="truncate align-bottom hover:text-text"
                title={`Retour à ${character.name}`}
              >
                └── {character.name}
              </button>
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le menu"
              title="Fermer le menu"
              className={`${iconButton} shrink-0 md:hidden`}
            >
              <X size={16} aria-hidden />
            </button>
          </div>
          <h2 className="mt-1 font-mono text-xs text-muted">discussions/</h2>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={onNewDiscussion}
            className="flex w-full items-center gap-2 rounded-[3px] bg-raised px-3 py-2 text-sm text-text hover:text-accent"
          >
            <Plus size={16} aria-hidden />
            nouvelle discussion
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {loading ? (
            <p className="font-mono text-xs text-muted">chargement…</p>
          ) : discussions.length === 0 ? (
            <p className="font-mono text-xs text-muted">
              └── aucune discussion pour l'instant
            </p>
          ) : (
            <ul className="space-y-0.5">
              {discussions.map((discussion) => (
                <li key={discussion.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(discussion.id)}
                    className={`flex w-full items-baseline gap-2 rounded-[3px] py-1 text-left ${
                      discussion.id === activeId
                        ? "text-text"
                        : "text-muted hover:text-text"
                    }`}
                  >
                    <span aria-hidden className="shrink-0 font-mono text-xs text-muted">
                      └──
                    </span>
                    <span className="truncate font-mono text-xs">
                      {discussion.title ?? "sans titre"}
                    </span>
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