import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Check, Trash2, X } from "lucide-react";
import type { CharacterDTO } from "@chat-local/shared";
import { api, uploadImage, RequestError } from "../api";
import { Avatar } from "./Avatar";

interface CharacterEditorProps {
  /** Personnage à modifier ; `null` = création. */
  character: CharacterDTO | null;
  onClose: () => void;
  /** Après création ou modification (rechargement de la liste côté parent). */
  onSaved: () => void;
  /** Après suppression (le personnage a disparu). */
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
 * Éditeur de personnage (modal, phase 10) : nom, phrase d'accroche,
 * description, exemples de dialogues (facultatifs), premier message et avatar
 * (upload via `POST /api/uploads`, aperçu rond, bouton retirer). Création et
 * modification dans le même modal ; suppression avec confirmation dans
 * l'interface (aucun `confirm()` natif).
 */
export function CharacterEditor({ character, onClose, onSaved, onDeleted }: CharacterEditorProps) {
  const [name, setName] = useState(character?.name ?? "");
  const [tagline, setTagline] = useState(character?.tagline ?? "");
  const [description, setDescription] = useState(character?.description ?? "");
  const [exampleDialogs, setExampleDialogs] = useState(character?.example_dialogs ?? "");
  const [firstMessage, setFirstMessage] = useState(character?.first_message ?? "");
  const [avatarId, setAvatarId] = useState<string | null>(character?.avatar_id ?? null);
  const [avatarChanged, setAvatarChanged] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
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

  function removeAvatar(): void {
    setAvatarId(null);
    setAvatarChanged(true);
  }

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedTagline = tagline.trim();
    const trimmedDescription = description.trim();
    const trimmedFirst = firstMessage.trim();
    if (trimmedName === "" || trimmedTagline === "" || trimmedDescription === "" || trimmedFirst === "") {
      setError("Le nom, l'accroche, la description et le premier message sont obligatoires.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (character === null) {
        await api.createCharacter({
          name: trimmedName,
          tagline: trimmedTagline,
          description: trimmedDescription,
          firstMessage: trimmedFirst,
          ...(exampleDialogs.trim() !== "" ? { exampleDialogs } : {}),
          ...(avatarId !== null ? { avatarId } : {}),
        });
      } else {
        // Avatar : envoyé seulement s'il a changé (`null` = retirer).
        await api.updateCharacter(character.id, {
          name: trimmedName,
          tagline: trimmedTagline,
          description: trimmedDescription,
          exampleDialogs,
          firstMessage: trimmedFirst,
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

  async function onDelete(): Promise<void> {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteCharacter(character.id);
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
      aria-label={character === null ? "Nouveau personnage" : `Modifier ${character.name}`}
    >
      <div className="my-8 w-full max-w-[560px] rounded-[3px] border border-border bg-panel">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-mono text-xs text-muted">
            {character === null ? "nouveau personnage/" : `modifier ${character.name}/`}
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
                  onClick={removeAvatar}
                  className="w-fit font-mono text-xs text-muted hover:text-danger"
                >
                  └── retirer l'avatar
                </button>
              )}
            </div>
          </div>

          <label htmlFor="character-name" className={labelClass}>
            nom/
          </label>
          <input
            id="character-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
            className={inputClass}
          />

          <label htmlFor="character-tagline" className={labelClass}>
            phrase d'accroche/
          </label>
          <input
            id="character-tagline"
            value={tagline}
            onChange={(event) => setTagline(event.target.value)}
            maxLength={200}
            required
            className={inputClass}
          />

          <label htmlFor="character-description" className={labelClass}>
            description / personnalité/
          </label>
          <textarea
            id="character-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={10_000}
            required
            rows={5}
            className={inputClass}
          />

          <label htmlFor="character-examples" className={labelClass}>
            exemples de dialogues/ (facultatif, guide le style du RP)
          </label>
          <textarea
            id="character-examples"
            value={exampleDialogs}
            onChange={(event) => setExampleDialogs(event.target.value)}
            maxLength={5_000}
            rows={4}
            placeholder="Exemple : {{char}} : Bonjour {{user}} !"
            className={`${inputClass} font-mono text-xs`}
          />

          <label htmlFor="character-first-message" className={labelClass}>
            premier message/
          </label>
          <textarea
            id="character-first-message"
            value={firstMessage}
            onChange={(event) => setFirstMessage(event.target.value)}
            maxLength={10_000}
            required
            rows={4}
            placeholder="Le message joué à l'ouverture d'une discussion. {{char}} et {{user}} sont remplacés."
            className={inputClass}
          />

          {error && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {error}
            </p>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            {character !== null ? (
              confirming ? (
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-danger">supprimer ?</span>
                  <button
                    type="button"
                    onClick={() => void onDelete()}
                    disabled={busy}
                    aria-label="Confirmer la suppression"
                    title="Confirmer la suppression (les discussions partent avec)"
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
                  aria-label="Supprimer le personnage"
                  title="Supprimer le personnage (ses discussions sont supprimées aussi)"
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
              disabled={busy || uploading}
              className="rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi disabled:opacity-60"
            >
              {busy ? "…" : character === null ? "créer le personnage" : "enregistrer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}