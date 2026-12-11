import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import type { PersonaDTO } from "@chat-local/shared";
import { api, uploadImage, RequestError } from "../api";
import { Avatar } from "./Avatar";

interface PersonaEditorProps {
  /** Persona à modifier ; `null` = création. */
  persona: PersonaDTO | null;
  onClose: () => void;
  /** Après création ou modification (rechargement de la liste côté parent). */
  onSaved: () => void;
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
 * Éditeur de persona (modal, phase 10) : nom, description et avatar (upload
 * via `POST /api/uploads`, aperçu rond, bouton retirer). Création et
 * modification dans le même modal. Le choix du persona par défaut se fait
 * depuis la liste (bouton « définir par défaut »), pas ici.
 */
export function PersonaEditor({ persona, onClose, onSaved }: PersonaEditorProps) {
  const [name, setName] = useState(persona?.name ?? "");
  const [description, setDescription] = useState(persona?.description ?? "");
  const [avatarId, setAvatarId] = useState<string | null>(persona?.avatar_id ?? null);
  const [avatarChanged, setAvatarChanged] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Échap ferme le modal (sauf pendant une soumission).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function onPickAvatar(): Promise<void> {
    const file = fileRef.current?.files?.[0];
    if (file === undefined) return;
    setUploading(true);
    setError(null);
    try {
      const upload = await uploadImage(file);
      setAvatarId(upload.id);
      setAvatarChanged(true);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedDescription = description.trim();
    if (trimmedName === "" || trimmedDescription === "") {
      setError("Le nom et la description sont obligatoires.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (persona === null) {
        await api.createPersona({
          name: trimmedName,
          description: trimmedDescription,
          ...(avatarId !== null ? { avatarId } : {}),
        });
      } else {
        await api.updatePersona(persona.id, {
          name: trimmedName,
          description: trimmedDescription,
          ...(avatarChanged ? { avatarId } : {}),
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={persona === null ? "Nouveau persona" : `Modifier ${persona.name}`}
    >
      <div className="my-8 w-full max-w-[440px] rounded-[3px] border border-border bg-panel">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-mono text-xs text-muted">
            {persona === null ? "nouveau persona/" : `modifier ${persona.name}/`}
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
          {/* Avatar : aperçu rond + upload + retirer. */}
          <div className="flex items-center gap-3">
            <Avatar avatarId={avatarId} name={name === "" ? "?" : name} size={56} className="border border-border" />
            <div className="flex flex-col gap-1.5">
              <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-[3px] bg-raised px-3 py-1.5 text-sm text-text hover:text-accent">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={() => void onPickAvatar()}
                />
                {uploading ? "envoi…" : avatarId === null ? "avatar…" : "changer l'avatar"}
              </label>
              {avatarId !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarId(null);
                    setAvatarChanged(true);
                  }}
                  className="w-fit font-mono text-xs text-muted hover:text-danger"
                >
                  └── retirer l'avatar
                </button>
              )}
            </div>
          </div>

          <label htmlFor="persona-name" className={labelClass}>
            nom/
          </label>
          <input
            id="persona-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
            className={inputClass}
          />

          <label htmlFor="persona-description" className={labelClass}>
            description/ (qui tu es dans le RP)
          </label>
          <textarea
            id="persona-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2_000}
            required
            rows={4}
            className={inputClass}
          />

          {error && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || uploading}
            className="mt-6 w-full rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi disabled:opacity-60"
          >
            {busy ? "…" : persona === null ? "créer le persona" : "enregistrer"}
          </button>
        </form>
      </div>
    </div>
  );
}