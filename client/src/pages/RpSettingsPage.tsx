import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { DEFAULT_RP_INSTRUCTIONS } from "@chat-local/shared";
import { api, RequestError } from "../api";
import { RpPersonas } from "../components/RpPersonas";
import { navigate } from "../router";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/**
 * Paramètres du role play (route `/roleplay/reglages`, phase 10) : carte
 * « personas/ » (gérer mes personas) et carte « instructions/ » (instructions
 * globales envoyées au modèle, avec rétablissement du texte par défaut).
 * Page dédiée façon `/parametres`, accès depuis la galerie et la barre
 * latérale RP.
 */
export function RpSettingsPage() {
  // Instructions globales.
  const [instructions, setInstructions] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .getRpInstructions()
      .then((response) => {
        if (cancelled) return;
        setInstructions(response.instructions);
        setDraft(response.instructions);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(messageOf(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSave(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (draft.trim() === "") {
      setError("Les instructions ne peuvent pas être vides.");
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api.saveRpInstructions({ instructions: draft });
      setInstructions(draft);
      setSaved(true);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-start justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-[640px]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/roleplay")}
            aria-label="Retour au role play"
            title="Retour au role play"
            className={iconButton}
          >
            <ArrowLeft size={16} aria-hidden />
          </button>
          <div>
            <h1 className="font-mono text-xl text-muted">roleplay/reglages/</h1>
            <p className="font-mono text-xs text-muted">
              └── personas et instructions du jeu de rôle
            </p>
          </div>
        </div>

        <RpPersonas />

        {/* Instructions globales envoyées au modèle dans chaque discussion. */}
        <form
          onSubmit={(event) => void onSave(event)}
          className="mt-6 rounded-[3px] border border-border bg-panel p-6"
        >
          <h2 className="font-mono text-xs text-muted">instructions/</h2>
          <p className="mt-2 text-sm text-muted">
            Ajoutées à chaque discussion, avant la description du personnage. Les variables{" "}
            <code className="font-mono text-xs text-accent">{"{{char}}"}</code> (nom du
            personnage) et <code className="font-mono text-xs text-accent">{"{{user}}"}</code>{" "}
            (nom de ton persona) sont remplacées automatiquement.
          </p>

          {instructions === null ? (
            error !== null ? (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            ) : (
              <p className="mt-3 font-mono text-xs text-muted">chargement…</p>
            )
          ) : (
            <>
              <label htmlFor="rp-instructions" className="sr-only">
                Instructions de role play
              </label>
              <textarea
                id="rp-instructions"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={20_000}
                rows={12}
                className="mt-3 w-full rounded-[3px] border border-border bg-bubble px-3 py-2 font-mono text-xs text-text placeholder:text-muted focus:border-accent focus:outline-none"
              />

              {error !== null && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {error}
                </p>
              )}
              {saved && (
                <p role="status" className="mt-3 font-mono text-xs text-accent">
                  └── instructions enregistrées
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi disabled:opacity-60"
                >
                  {busy ? "…" : "enregistrer"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDraft(DEFAULT_RP_INSTRUCTIONS)}
                  className="rounded-[3px] bg-raised px-4 py-2 text-sm text-muted hover:text-accent disabled:opacity-60"
                >
                  rétablir le texte par défaut
                </button>
                {draft !== instructions && (
                  <span className="font-mono text-xs text-muted">modifications non enregistrées</span>
                )}
              </div>
            </>
          )}
        </form>
      </div>
    </main>
  );
}