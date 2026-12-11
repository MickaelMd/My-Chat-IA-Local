import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Check, Trash2, X } from "lucide-react";
import type { ConnectionApiType, ConnectionProfileDTO } from "@chat-local/shared";
import { adminApi } from "../admin-api";
import { RequestError } from "../api";

interface ProfileEditorProps {
  /** Profil à modifier ; `null` = création. */
  profile: ConnectionProfileDTO | null;
  onClose: () => void;
  /** Après création ou modification (rechargement de la liste côté parent). */
  onSaved: () => void;
  /** Après suppression (le profil a disparu). */
  onDeleted: () => void;
}

const inputClass =
  "mt-1 w-full rounded-[3px] border border-border bg-bubble px-3 py-2 text-text placeholder:text-muted focus:border-accent focus:outline-none";
const labelClass = "mt-4 block font-mono text-xs text-muted";

/** Message français d'une erreur de requête (sinon message par défaut). */
function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/**
 * Éditeur de profil de connexion (modal, phase 12) : nom, type d'API
 * (`ollama` / `llama.cpp`), URL de base et clé API facultative. La clé n'est
 * **jamais** pré-remplie (placeholder « ••• définie » si une clé existe) ;
 * un champ vide à la modification la conserve. Suppression avec confirmation
 * dans l'interface (aucun `confirm()` natif).
 */
export function ProfileEditor({ profile, onClose, onSaved, onDeleted }: ProfileEditorProps) {
  const [name, setName] = useState(profile?.name ?? "");
  const [apiType, setApiType] = useState<ConnectionApiType>(profile?.apiType ?? "llamacpp");
  const [baseUrl, setBaseUrl] = useState(profile?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // Échap ferme le modal (sauf pendant une soumission).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedUrl = baseUrl.trim();
    if (trimmedName === "" || trimmedUrl === "") {
      setError("Le nom et l'URL de base sont obligatoires.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (profile === null) {
        await adminApi.createProfile({
          name: trimmedName,
          apiType,
          baseUrl: trimmedUrl,
          ...(apiKey !== "" ? { apiKey } : {}),
        });
      } else {
        // Clé vide ou omis = conservée côté serveur.
        await adminApi.updateProfile(profile.id, {
          name: trimmedName,
          apiType,
          baseUrl: trimmedUrl,
          ...(apiKey !== "" ? { apiKey } : {}),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(): Promise<void> {
    if (profile === null) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.deleteProfile(profile.id);
      onDeleted();
      onClose();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={profile === null ? "Nouveau profil de connexion" : `Modifier ${profile.name}`}
    >
      <div className="my-8 w-full max-w-[560px] rounded-[3px] border border-border bg-panel">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-mono text-xs text-muted">
            {profile === null ? "nouveau profil/" : `modifier ${profile.name}/`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Fermer"
            title="Fermer"
            className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent disabled:opacity-60"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <form onSubmit={(event) => void onSubmit(event)} className="px-4 py-4">
          <label htmlFor="profile-name" className={labelClass}>
            nom/
          </label>
          <input
            id="profile-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
            className={inputClass}
          />

          <label htmlFor="profile-api-type" className={labelClass}>
            type d'api/
          </label>
          <select
            id="profile-api-type"
            value={apiType}
            onChange={(event) => setApiType(event.target.value as ConnectionApiType)}
            className={inputClass}
          >
            <option value="llamacpp">llama.cpp</option>
            <option value="ollama">ollama</option>
          </select>

          <label htmlFor="profile-base-url" className={labelClass}>
            url de base/ (compatible OpenAI, ex. http://127.0.0.1:8080/v1)
          </label>
          <input
            id="profile-base-url"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="http://127.0.0.1:11434/v1"
            required
            className={`${inputClass} font-mono text-xs`}
          />

          <label htmlFor="profile-api-key" className={labelClass}>
            clé api/ (facultative)
          </label>
          <input
            id="profile-api-key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            autoComplete="off"
            placeholder={profile !== null && profile.hasApiKey ? "••• définie" : "aucune clé"}
            className={inputClass}
          />
          {profile !== null && profile.hasApiKey && (
            <p className="mt-1 font-mono text-xs text-muted">
              └── laisser vide pour conserver la clé existante
            </p>
          )}

          {error && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {error}
            </p>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            {profile !== null ? (
              confirming ? (
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-danger">supprimer ?</span>
                  <button
                    type="button"
                    onClick={() => void onDelete()}
                    disabled={busy}
                    aria-label="Confirmer la suppression"
                    title="Confirmer la suppression"
                    className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-danger disabled:opacity-60"
                  >
                    <Check size={16} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    disabled={busy}
                    aria-label="Annuler la suppression"
                    title="Annuler"
                    className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent disabled:opacity-60"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={busy}
                  aria-label="Supprimer le profil"
                  title="Supprimer le profil"
                  className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-danger disabled:opacity-60"
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              )
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={busy}
              className="rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi disabled:opacity-60"
            >
              {busy ? "…" : profile === null ? "créer le profil" : "enregistrer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}