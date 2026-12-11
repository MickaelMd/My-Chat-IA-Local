import { useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { MessageDTO } from "@chat-local/shared";

/** Bouton icône DESIGN.md : carré 28×28, fond `--raised`, rayon 3 px. */
const actionButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

export interface MessageActionsProps {
  /** Message dont on copie le texte brut. */
  message: MessageDTO;
  /** Position parmi les frères (1-based) ; null s'il n'y a qu'une branche. */
  branch: { index: number; total: number } | null;
  /** Nombre de messages supprimés avec ce message (sous-arbre inclus). */
  deleteCount: number;
  /**
   * Mode role play : le crayon d'édition s'affiche aussi sur les messages de
   * l'assistant (édition en place réservée aux discussions RP) ; en mode chat,
   * une réponse se corrige par la régénération.
   */
  rp?: boolean;
  onEdit: () => void;
  onRegenerate: () => void;
  onDelete: () => void;
  /** Branche précédente (-1) ou suivante (+1). */
  onBranch: (step: -1 | 1) => void;
}

/**
 * Ligne sous une bulle (DESIGN.md) : compteur de branches `‹ n/total ›`
 * **toujours visible** dès qu'il y a plusieurs versions ; les actions (copier,
 * éditer, régénérer, supprimer) restent discrètes — visibles au survol,
 * toujours sur mobile. Le crayon d'édition est présent pour tous les messages
 * utilisateur, et pour les messages de l'assistant **en mode role play**
 * (édition en place réservée aux discussions RP ; en mode chat, une réponse se
 * corrige par la régénération). La suppression demande confirmation et
 * indique le nombre de messages du sous-arbre.
 */
export function MessageActions({
  message,
  branch,
  deleteCount,
  rp = false,
  onEdit,
  onRegenerate,
  onDelete,
  onBranch,
}: MessageActionsProps) {
  const isUser = message.role === "user";
  // Message utilisateur : édition toujours possible (nouveau frère). Message de
  // l'assistant : édition en place réservée au mode role play (en mode chat,
  // une réponse se corrige par la régénération).
  const canEdit = isUser || rp;
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // À la dernière branche, la flèche « suivante » génère une nouvelle réponse
  // (comme « Régénérer ») au lieu d'être bloquée ; les messages utilisateur ne
  // se régénèrent pas, leur flèche reste désactivée.
  const isLastBranch = branch !== null && branch.index >= branch.total;
  const regenerateOnNext = isLastBranch && !isUser;

  const copy = (): void => {
    void navigator.clipboard.writeText(message.content).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => {
        // Presse-papiers indisponible (permissions) : on ignore.
      },
    );
  };

  return (
    <div className="mt-1 flex items-center gap-1">
      {/* Compteur de branches : toujours visible dès qu'il y a plusieurs
          versions ; les autres actions restent discrètes (au survol). */}
      {branch !== null && (
        <div
          className="mr-1 flex items-center font-mono text-xs text-muted"
          role="group"
          aria-label="Branches de ce message"
          tabIndex={0}
        >
          <button
            type="button"
            aria-label="Version précédente"
            title="Version précédente"
            disabled={branch.index <= 1}
            onClick={() => onBranch(-1)}
            className="p-0.5 hover:text-accent disabled:opacity-40"
          >
            <ChevronLeft size={14} aria-hidden />
          </button>
          <span>
            {branch.index}/{branch.total}
          </span>
          <button
            type="button"
            aria-label={regenerateOnNext ? "Générer une nouvelle version" : "Version suivante"}
            title={regenerateOnNext ? "Générer une nouvelle version" : "Version suivante"}
            disabled={!regenerateOnNext && isLastBranch}
            onClick={() => (regenerateOnNext ? onRegenerate() : onBranch(1))}
            className="p-0.5 hover:text-accent disabled:opacity-40"
          >
            <ChevronRight size={14} aria-hidden />
          </button>
        </div>
      )}

      <div className="flex items-center gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
        {confirming ? (
          <>
            <span className="mr-1 font-mono text-xs text-muted">
              supprimer {deleteCount} message{deleteCount > 1 ? "s" : ""} ?
            </span>
            <button
              type="button"
              aria-label="Annuler la suppression"
              title="Annuler"
              onClick={() => setConfirming(false)}
              className={actionButton}
            >
              <X size={16} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Confirmer la suppression"
              title="Confirmer la suppression"
              onClick={onDelete}
              className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-danger hover:text-accent"
            >
              <Trash2 size={16} aria-hidden />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              aria-label="Copier le message"
              title="Copier le message"
              onClick={copy}
              className={actionButton}
            >
              {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            </button>
            {canEdit && (
              <button
                type="button"
                aria-label="Éditer le message"
                title="Éditer le message"
                onClick={onEdit}
                className={actionButton}
              >
                <Pencil size={16} aria-hidden />
              </button>
            )}
            {!isUser && (
              <button
                type="button"
                aria-label="Régénérer la réponse"
                title="Régénérer la réponse"
                onClick={onRegenerate}
                className={actionButton}
              >
                <RefreshCw size={16} aria-hidden />
              </button>
            )}
            <button
              type="button"
              aria-label="Supprimer le message"
              title="Supprimer le message"
              onClick={() => setConfirming(true)}
              className={actionButton}
            >
              <Trash2 size={16} aria-hidden />
            </button>
          </>
        )}
      </div>
    </div>
  );
}