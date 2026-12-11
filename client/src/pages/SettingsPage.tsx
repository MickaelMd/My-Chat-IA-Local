import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { api, RequestError } from "../api";
import { useAuth } from "../auth/AuthContext";
import { navigate } from "../router";

const inputClass =
  "mt-1 w-full rounded-[3px] border border-border bg-bubble px-3 py-2 text-text placeholder:text-muted";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/** Message français d'une erreur de requête (sinon message par défaut). */
function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/**
 * Page paramètres (route `/parametres`) : changement de mot de passe et
 * suppression du compte (zone dangereuse, mot de passe exigé). Façon DESIGN.md :
 * cartes `--panel`, labels mono en « / », boutons carrés.
 */
export function SettingsPage() {
  const { user, logout } = useAuth();

  // Formulaire mot de passe.
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordDone, setPasswordDone] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Suppression du compte.
  const [confirming, setConfirming] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  if (!user) return null; // la page d'authentification est gérée par <App>.

  async function onSubmitPassword(event: FormEvent): Promise<void> {
    event.preventDefault();
    setPasswordDone(false);
    if (newPassword !== confirmation) {
      setPasswordError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setPasswordBusy(true);
    setPasswordError(null);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      setPasswordDone(true);
    } catch (error) {
      setPasswordError(messageOf(error));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function onSubmitDelete(event: FormEvent): Promise<void> {
    event.preventDefault();
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deleteAccount({ password: deletePassword });
      // Compte supprimé : session fermée, <App> renvoie vers la connexion.
      await logout();
    } catch (error) {
      setDeleteError(messageOf(error));
      setDeleteBusy(false);
    }
  }

  function cancelDelete(): void {
    setConfirming(false);
    setDeletePassword("");
    setDeleteError(null);
  }

  return (
    <main className="flex min-h-screen items-start justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-[440px]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/")}
            aria-label="Retour aux conversations"
            title="Retour aux conversations"
            className={iconButton}
          >
            <ArrowLeft size={16} aria-hidden />
          </button>
          <div>
            <h1 className="font-mono text-xl text-muted">paramètres/</h1>
            <p className="font-mono text-xs text-muted">└── compte de {user.username}</p>
          </div>
        </div>

        {/* Changement de mot de passe. */}
        <form
          onSubmit={(event) => void onSubmitPassword(event)}
          className="mt-6 rounded-[3px] border border-border bg-panel p-6"
        >
          <h2 className="font-mono text-xs text-muted">mot de passe/</h2>

          <label htmlFor="current-password" className="mt-4 block font-mono text-xs text-muted">
            mot de passe actuel/
          </label>
          <input
            id="current-password"
            name="current-password"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className={inputClass}
          />

          <label htmlFor="new-password" className="mt-4 block font-mono text-xs text-muted">
            nouveau mot de passe/
          </label>
          <input
            id="new-password"
            name="new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className={inputClass}
          />

          <label htmlFor="confirmation" className="mt-4 block font-mono text-xs text-muted">
            confirmation/
          </label>
          <input
            id="confirmation"
            name="confirmation"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className={inputClass}
          />

          {passwordError && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {passwordError}
            </p>
          )}
          {passwordDone && (
            <p role="status" className="mt-4 font-mono text-xs text-accent">
              └── mot de passe mis à jour
            </p>
          )}

          <button
            type="submit"
            disabled={passwordBusy}
            className="mt-6 w-full rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi disabled:opacity-60"
          >
            {passwordBusy ? "…" : "changer le mot de passe"}
          </button>
        </form>

        {/* Zone dangereuse : suppression du compte. */}
        <section className="mt-6 rounded-[3px] border border-border bg-panel p-6">
          <h2 className="font-mono text-xs text-danger">supprimer le compte/</h2>
          <p className="mt-2 text-sm text-muted">
            Supprime définitivement votre compte, vos conversations et vos images. Cette action est
            irréversible.
          </p>

          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="mt-4 rounded-[3px] border border-danger px-4 py-2 text-sm text-danger hover:bg-danger/10"
            >
              supprimer mon compte
            </button>
          ) : (
            <form onSubmit={(event) => void onSubmitDelete(event)} className="mt-4">
              <label htmlFor="delete-password" className="block font-mono text-xs text-muted">
                votre mot de passe/
              </label>
              <input
                id="delete-password"
                name="delete-password"
                type="password"
                autoComplete="current-password"
                required
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
                className={inputClass}
              />

              {deleteError && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {deleteError}
                </p>
              )}

              <div className="mt-4 flex gap-3">
                <button
                  type="submit"
                  disabled={deleteBusy}
                  className="rounded-[3px] bg-danger px-4 py-2 text-sm text-white hover:opacity-90 disabled:opacity-60"
                >
                  {deleteBusy ? "…" : "confirmer la suppression"}
                </button>
                <button
                  type="button"
                  onClick={cancelDelete}
                  disabled={deleteBusy}
                  className="rounded-[3px] bg-raised px-4 py-2 text-sm text-muted hover:text-accent disabled:opacity-60"
                >
                  annuler
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}