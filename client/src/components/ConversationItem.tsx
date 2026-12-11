import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import type { ConversationDTO } from "@chat-local/shared";

interface ConversationItemProps {
  conversation: ConversationDTO;
  active: boolean;
  onSelect: () => void;
  /** Renvoie un message d'erreur français, ou `null` en cas de succès. */
  onRename: (title: string) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}

const actionButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/**
 * Ligne de la barre latérale : titre façon arborescence `└──`, renommage en
 * place (Entrée valide, Échap annule) et suppression avec confirmation dans
 * l'interface (aucun `confirm()` natif).
 */
export function ConversationItem({
  conversation,
  active,
  onSelect,
  onRename,
  onDelete,
}: ConversationItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  function startEditing(): void {
    setDraft(conversation.title ?? "");
    setError(null);
    setEditing(true);
  }

  async function submitRename(event: FormEvent): Promise<void> {
    event.preventDefault();
    const title = draft.trim();
    if (!title) {
      setError("Le titre ne peut pas être vide.");
      return;
    }
    const problem = await onRename(title);
    if (problem) {
      setError(problem);
      return;
    }
    setEditing(false);
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      setEditing(false);
      setError(null);
    }
  }

  async function confirmDelete(): Promise<void> {
    const problem = await onDelete();
    if (problem) {
      setError(problem);
      setConfirming(false);
    }
  }

  const titleClass = active ? "text-text" : "text-muted group-hover:text-text";

  return (
    <li className="group relative">
      {editing ? (
        <form onSubmit={(event) => void submitRename(event)} className="py-0.5">
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onInputKeyDown}
            maxLength={200}
            aria-label="Nouveau titre"
            className="w-full rounded-[3px] border border-border bg-bubble px-2 py-1 text-sm text-text"
          />
          {error && (
            <p className="mt-1 text-xs text-danger" role="alert">
              {error}
            </p>
          )}
          <p className="mt-1 font-mono text-[11px] text-muted">
            Entrée pour valider · Échap pour annuler
          </p>
        </form>
      ) : confirming ? (
        <div className="flex items-center justify-between gap-2 py-1">
          <span className="truncate font-mono text-xs text-danger">supprimer ?</span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => void confirmDelete()}
              aria-label="Confirmer la suppression"
              title="Confirmer la suppression"
              className={`${actionButton} hover:text-danger`}
            >
              <Check size={16} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                setError(null);
              }}
              aria-label="Annuler la suppression"
              title="Annuler"
              className={actionButton}
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={onSelect}
            className="flex w-full items-baseline gap-2 rounded-[3px] py-1 pr-16 text-left"
          >
            <span aria-hidden className="shrink-0 font-mono text-xs text-muted">
              └──
            </span>
            <span className={`truncate text-sm ${titleClass}`}>
              {conversation.title ?? <span className="italic">sans titre</span>}
            </span>
          </button>
          <div className="absolute right-0 top-1/2 flex -translate-y-1/2 gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
            <button
              type="button"
              onClick={startEditing}
              aria-label="Renommer"
              title="Renommer"
              className={actionButton}
            >
              <Pencil size={16} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setConfirming(true);
              }}
              aria-label="Supprimer"
              title="Supprimer"
              className={`${actionButton} hover:text-danger`}
            >
              <Trash2 size={16} aria-hidden />
            </button>
          </div>
        </>
      )}
      {error && !editing && !confirming && (
        <p className="pb-1 text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}