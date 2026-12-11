import { LogOut, Plus, Search, Settings, Shield, X } from "lucide-react";
import type { ConversationDTO, UserDTO } from "@chat-local/shared";
import { ConversationItem } from "./ConversationItem";
import { ModeTabs } from "./ModeTabs";
import { navigate } from "../router";

interface SidebarProps {
  conversations: ConversationDTO[];
  loading: boolean;
  error: string | null;
  activeId: string | null;
  user: UserDTO;
  /** Terme de recherche actif ("" = pas de recherche). */
  searchQuery: string;
  onSearchChange: (query: string) => void;
  /** Statut du modèle (`null` = première vérification en cours). */
  modelOnline: boolean | null;
  /** Tiroir ouvert (uniquement pertinent sous 768 px). */
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onOpenSettings: () => void;
  onLogout: () => void;
}

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/**
 * Barre latérale façon DESIGN.md : fond `--panel`, 280 px, label mono
 * `conversations/`, liste en arborescence `└──`. Sous 768 px elle devient un
 * tiroir superposé (ouvert par le bouton menu de la zone principale).
 */
export function Sidebar({
  conversations,
  loading,
  error,
  activeId,
  user,
  searchQuery,
  onSearchChange,
  modelOnline,
  open,
  onClose,
  onSelect,
  onNew,
  onRename,
  onDelete,
  onOpenSettings,
  onLogout,
}: SidebarProps) {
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
        aria-label="Conversations"
      >
        <div className="border-b border-border px-3 py-2">
          {/* Sélecteur de mode : `chat/` actif ici. */}
          <ModeTabs active="chat" />
          <div className="mt-2 flex items-center justify-between">
            <h2 className="font-mono text-xs text-muted">conversations/</h2>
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
            onClick={onNew}
            className="flex w-full items-center gap-2 rounded-[3px] bg-raised px-3 py-2 text-sm text-text hover:text-accent"
          >
            <Plus size={16} aria-hidden />
            nouvelle conversation
          </button>

          {/* Recherche dans les titres et le contenu des messages. */}
          <div className="relative mt-2">
            <label htmlFor="conversation-search" className="sr-only">
              Rechercher dans les conversations
            </label>
            <Search
              size={14}
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              id="conversation-search"
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="rechercher…"
              autoComplete="off"
              className="w-full rounded-[3px] border border-border bg-bubble py-1.5 pl-8 pr-2 font-mono text-xs text-text placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {loading ? (
            <p className="font-mono text-xs text-muted">chargement…</p>
          ) : error ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : conversations.length === 0 ? (
            <p className="font-mono text-xs text-muted">
              {searchQuery
                ? `└── aucun résultat pour « ${searchQuery} »`
                : "└── aucune conversation pour l'instant"}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {conversations.map((conversation) => (
                <ConversationItem
                  key={conversation.id}
                  conversation={conversation}
                  active={conversation.id === activeId}
                  onSelect={() => onSelect(conversation.id)}
                  onRename={(title) => onRename(conversation.id, title)}
                  onDelete={() => onDelete(conversation.id)}
                />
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
              aria-label="Paramètres"
              title="Paramètres"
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