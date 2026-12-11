import { useCallback, useEffect, useState } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import type { PersonaDTO } from "@chat-local/shared";
import { api, RequestError } from "../api";
import { Avatar } from "./Avatar";
import { PersonaEditor } from "./PersonaEditor";

function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

const actionButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/**
 * Carte « personas/ » des réglages RP (phase 10) : liste de mes personas
 * (ligne `└──` : avatar, nom, description courte, badge `défaut/`), création
 * et édition via modal, choix du persona par défaut, suppression avec
 * confirmation dans l'interface.
 */
export function RpPersonas() {
  const [personas, setPersonas] = useState<PersonaDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Éditeur : « none » = fermé, sinon le persona à modifier (« new » = création).
  const [editor, setEditor] = useState<{ mode: "new" | "edit"; persona: PersonaDTO | null }>({
    mode: "new",
    persona: null,
  });
  const [editorOpen, setEditorOpen] = useState(false);
  // Suppression : identifiant du persona en cours de confirmation.
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setPersonas(await api.listPersonas());
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function setDefault(persona: PersonaDTO): Promise<void> {
    setError(null);
    try {
      await api.updatePersona(persona.id, { isDefault: true });
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function remove(persona: PersonaDTO): Promise<void> {
    setError(null);
    try {
      await api.deletePersona(persona.id);
      setConfirmingId(null);
      await refresh();
    } catch (err) {
      setError(messageOf(err));
      setConfirmingId(null);
    }
  }

  return (
    <section className="mt-6 rounded-[3px] border border-border bg-panel p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-mono text-xs text-muted">personas/</h2>
        <button
          type="button"
          onClick={() => {
            setEditor({ mode: "new", persona: null });
            setEditorOpen(true);
          }}
          className="rounded-[3px] bg-raised px-3 py-1.5 text-sm text-text hover:text-accent"
        >
          nouveau persona
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">
        Qui tu es dans le role play : nom et description envoyés au modèle à ta place.
      </p>

      {error !== null && personas === null && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}

      {personas === null ? (
        <p className="mt-3 font-mono text-xs text-muted">chargement…</p>
      ) : personas.length === 0 ? (
        <p className="mt-3 font-mono text-xs text-muted">
          └── aucun persona pour l'instant — à défaut, ton nom d'utilisateur sera utilisé
        </p>
      ) : (
        <ul className="mt-2 space-y-1">
          {personas.map((persona) => (
            <li key={persona.id} className="relative flex items-center gap-2 py-1">
              <span aria-hidden className="shrink-0 font-mono text-xs text-muted">
                └──
              </span>
              <Avatar avatarId={persona.avatar_id} name={persona.name} size={24} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-text">
                  {persona.name}
                  {persona.is_default && (
                    <span className="ml-2 font-mono text-[11px] text-accent">défaut/</span>
                  )}
                </span>
                <span className="block truncate font-mono text-xs text-muted">
                  {persona.description}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {!persona.is_default && (
                  <button
                    type="button"
                    onClick={() => void setDefault(persona)}
                    aria-label={`Définir ${persona.name} par défaut`}
                    title="Définir par défaut"
                    className={actionButton}
                  >
                    <Check size={16} aria-hidden />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditor({ mode: "edit", persona });
                    setEditorOpen(true);
                  }}
                  aria-label={`Modifier ${persona.name}`}
                  title="Modifier"
                  className={actionButton}
                >
                  <Pencil size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingId(persona.id)}
                  aria-label={`Supprimer ${persona.name}`}
                  title="Supprimer"
                  className={`${actionButton} hover:text-danger`}
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </span>

              {confirmingId === persona.id && (
                <span className="absolute right-0 top-1/2 flex -translate-y-1/2 items-center gap-1 rounded-[3px] bg-panel px-1">
                  <span className="font-mono text-xs text-danger">supprimer ?</span>
                  <button
                    type="button"
                    onClick={() => void remove(persona)}
                    aria-label="Confirmer la suppression"
                    title="Confirmer la suppression"
                    className={`${actionButton} hover:text-danger`}
                  >
                    <Check size={16} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    aria-label="Annuler la suppression"
                    title="Annuler"
                    className={actionButton}
                  >
                    <X size={16} aria-hidden />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {error !== null && personas !== null && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}

      {editorOpen && (
        <PersonaEditor
          persona={editor.persona}
          onClose={() => setEditorOpen(false)}
          onSaved={() => void refresh()}
        />
      )}
    </section>
  );
}