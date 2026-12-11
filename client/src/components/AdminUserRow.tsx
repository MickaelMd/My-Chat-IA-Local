import { Ban, Check, Trash2, X } from "lucide-react";
import type { UserDTO } from "@chat-local/shared";
import { AdminBanPicker } from "./AdminBanPicker";
import { formatDate, iconButton, smallButton } from "./admin-user-styles";

/** Action ouverte pour un compte : confirmation (rétrogradation/suppression) ou choix de durée de ban. */
export interface RowAction {
  id: number;
  kind: "demote" | "delete" | "ban";
}

interface AdminUserRowProps {
  account: UserDTO;
  /** Le compte connecté (pas de ban ni de suppression sur soi-même). */
  isSelf: boolean;
  /** Dernier administrateur actif : ni rétrogradation, ni ban, ni suppression. */
  soleAdmin: boolean;
  /** Une requête concerne ce compte. */
  busy: boolean;
  /** Une autre ligne est en cours de traitement : boutons désactivés. */
  locked: boolean;
  /** Action ouverte pour cette ligne (`null` = aucune). */
  action: RowAction | null;
  onAction: (action: RowAction | null) => void;
  onSetAdmin: (isAdmin: boolean) => void;
  onBan: (minutes: number) => void;
  onUnban: () => void;
  onDelete: () => void;
}

/**
 * Ligne « un compte » de la section administrateurs/ : nom, badges (`admin/`,
 * `banni/`), dates de création et de dernière activité, et actions —
 * promouvoir, retirer (✓/✗), bannir (voir `AdminBanPicker`), lever le ban,
 * supprimer (✓/✗).
 */
export function AdminUserRow({
  account,
  isSelf,
  soleAdmin,
  busy,
  locked,
  action,
  onAction,
  onSetAdmin,
  onBan,
  onUnban,
  onDelete,
}: AdminUserRowProps) {
  const banned = account.bannedUntil !== null && account.bannedUntil > Date.now();
  const kind = action?.id === account.id ? action.kind : null;
  const disabled = busy || locked;

  return (
    <li className="rounded-[3px] border border-border bg-panel px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="shrink-0 font-mono text-xs text-muted">
          └──
        </span>
        <span className="truncate text-sm text-text">{account.username}</span>
        {isSelf && <span className="shrink-0 font-mono text-xs text-muted">(vous)</span>}
        {account.isAdmin && (
          <span className="shrink-0 font-mono text-xs text-accent" title="Compte administrateur">
            admin/
          </span>
        )}
        {banned && account.bannedUntil !== null && (
          <span
            className="shrink-0 font-mono text-xs text-danger"
            title={`Banni jusqu'au ${formatDate(account.bannedUntil)}`}
          >
            banni/
          </span>
        )}
        <span className="flex-1" />

        {!account.isAdmin ? (
          <button
            type="button"
            onClick={() => onSetAdmin(true)}
            disabled={disabled}
            aria-label={`Promouvoir ${account.username} administrateur`}
            title="Promouvoir administrateur"
            className={smallButton}
          >
            {busy ? "…" : "promouvoir"}
          </button>
        ) : kind === "demote" ? (
          <span className="flex items-center gap-1.5">
            <span className="font-mono text-xs text-danger">retirer ?</span>
            <button
              type="button"
              onClick={() => onSetAdmin(false)}
              disabled={busy}
              aria-label="Confirmer le retrait du droit admin"
              title="Confirmer le retrait"
              className={iconButton}
            >
              <Check size={14} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => onAction(null)}
              disabled={busy}
              aria-label="Annuler le retrait"
              title="Annuler"
              className={iconButton}
            >
              <X size={14} aria-hidden />
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onAction({ id: account.id, kind: "demote" })}
            disabled={disabled || soleAdmin}
            aria-label={`Retirer le droit admin à ${account.username}`}
            title={
              soleAdmin
                ? "Dernier administrateur : ne peut pas être retiré"
                : "Retirer le droit admin"
            }
            className={`${iconButton} hover:text-danger disabled:opacity-40`}
          >
            <X size={14} aria-hidden />
          </button>
        )}

        {/* Ban : lever si déjà banni, sinon ouvrir le choix de durée. */}
        {!isSelf &&
          (banned ? (
            <button
              type="button"
              onClick={onUnban}
              disabled={disabled}
              aria-label={`Lever le ban de ${account.username}`}
              title="Lever le ban"
              className={smallButton}
            >
              {busy ? "…" : "lever le ban"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onAction({ id: account.id, kind: "ban" })}
              disabled={disabled || soleAdmin}
              aria-label={`Bannir ${account.username}`}
              title={soleAdmin ? "Dernier administrateur : ne peut pas être banni" : "Bannir"}
              className={`${iconButton} hover:text-danger disabled:opacity-40`}
            >
              <Ban size={14} aria-hidden />
            </button>
          ))}

        {/* Suppression (jamais sur soi-même). */}
        {!isSelf &&
          (kind === "delete" ? (
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-xs text-danger">supprimer ?</span>
              <button
                type="button"
                onClick={onDelete}
                disabled={busy}
                aria-label={`Confirmer la suppression du compte ${account.username}`}
                title="Confirmer la suppression"
                className={iconButton}
              >
                <Check size={14} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onAction(null)}
                disabled={busy}
                aria-label="Annuler la suppression"
                title="Annuler"
                className={iconButton}
              >
                <X size={14} aria-hidden />
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onAction({ id: account.id, kind: "delete" })}
              disabled={disabled || soleAdmin}
              aria-label={`Supprimer le compte ${account.username}`}
              title={
                soleAdmin
                  ? "Dernier administrateur : ne peut pas être supprimé"
                  : "Supprimer le compte"
              }
              className={`${iconButton} hover:text-danger disabled:opacity-40`}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          ))}
      </div>

      {/* Dates : création du compte et dernière activité (jamais vu sinon). */}
      <p className="mt-1 pl-6 font-mono text-xs text-muted">
        créé le {formatDate(account.createdAt)} ·{" "}
        {account.lastSeenAt === null ? "jamais vu" : `vu le ${formatDate(account.lastSeenAt)}`}
      </p>

      {/* Choix de la durée du ban (deuxième ligne, sous la ligne du compte). */}
      {kind === "ban" && <AdminBanPicker username={account.username} busy={busy} onBan={onBan} onCancel={() => onAction(null)} />}
    </li>
  );
}