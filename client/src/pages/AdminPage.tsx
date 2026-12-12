import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import type { ConnectionProfileDTO, LlmSelectionDTO } from "@chat-local/shared";
import { adminApi } from "../admin-api";
import { RequestError } from "../api";
import { AdminTools } from "../components/AdminTools";
import { AdminUsers } from "../components/AdminUsers";
import { ProfileCard } from "../components/ProfileCard";
import { ProfileEditor } from "../components/ProfileEditor";
import { navigate } from "../router";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/** Message français d'une erreur de requête (sinon message par défaut). */
function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/** Modèles détectés pour le profil en cours de choix dans la carte « modèle/ ». */
type DetectedState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; models: string[]; error: string | null };

/**
 * Page administration (route `/admin`, phase 12) : profils de connexion,
 * sélection globale du modèle, comptes administrateurs et activation des
 * outils pratiques. Le choix actif s'applique immédiatement à tous les
 * utilisateurs et toutes les conversations. Réservée à `user.isAdmin` (la
 * redirection est gérée dans `App.tsx`).
 */
export function AdminPage() {
  const [profiles, setProfiles] = useState<ConnectionProfileDTO[] | null>(null);
  const [selection, setSelection] = useState<LlmSelectionDTO | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Brouillon de la carte « modèle/ » : profil choisi + modèle (liste ou libre).
  const [draftProfileId, setDraftProfileId] = useState("");
  const [draftModel, setDraftModel] = useState("");
  const [detected, setDetected] = useState<DetectedState>({ status: "idle" });
  const [activating, setActivating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Éditeur de profil : `undefined` = fermé, `null` = création.
  const [editor, setEditor] = useState<ConnectionProfileDTO | null | undefined>(undefined);

  const reload = useCallback(async (): Promise<void> => {
    setLoadError(null);
    try {
      const [nextProfiles, nextSelection] = await Promise.all([
        adminApi.listProfiles(),
        adminApi.getSelection(),
      ]);
      setProfiles(nextProfiles);
      setSelection(nextSelection);
      // Le brouillon suit la sélection tant qu'aucun choix local n'a été fait ;
      // un profil brouillon supprimé entre-temps réinitialise le choix.
      setDraftProfileId((current) => {
        if (current !== "" && !nextProfiles.some((profile) => profile.id === current)) return "";
        return current === "" ? (nextSelection.profile?.id ?? "") : current;
      });
      setDraftModel((current) => (current === "" ? (nextSelection.model ?? "") : current));
    } catch (error) {
      setLoadError(messageOf(error));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Changer de profil réinitialise le choix de modèle (re-détection nécessaire). */
  function onDraftProfileChange(profileId: string): void {
    setDraftProfileId(profileId);
    setDraftModel("");
    setDetected({ status: "idle" });
    setActionError(null);
  }

  async function onDetectDraft(): Promise<void> {
    if (draftProfileId === "") return;
    setDetected({ status: "loading" });
    setActionError(null);
    try {
      const response = await adminApi.listProfileModels(draftProfileId);
      setDetected({ status: "ok", models: response.models, error: null });
    } catch (error) {
      setDetected({ status: "ok", models: [], error: messageOf(error) });
    }
  }

  async function onActivate(): Promise<void> {
    setActivating(true);
    setActionError(null);
    try {
      if (draftProfileId === "") {
        // Aucun profil choisi : repli sur les valeurs du .env.
        setSelection(await adminApi.setSelection({ profileId: null }));
      } else {
        const model = draftModel.trim();
        if (model === "") {
          setActionError("Choisissez un modèle pour ce profil.");
          return;
        }
        setSelection(await adminApi.setSelection({ profileId: draftProfileId, model }));
      }
    } catch (error) {
      setActionError(messageOf(error));
    } finally {
      setActivating(false);
    }
  }

  async function onClearSelection(): Promise<void> {
    setActivating(true);
    setActionError(null);
    try {
      setSelection(await adminApi.setSelection({ profileId: null }));
      onDraftProfileChange("");
    } catch (error) {
      setActionError(messageOf(error));
    } finally {
      setActivating(false);
    }
  }

  const activeProfileId = selection?.profile?.id ?? null;

  return (
    <main className="flex min-h-screen items-start justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-[640px]">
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
            <h1 className="font-mono text-xl text-muted">admin/</h1>
            <p className="font-mono text-xs text-muted">└── modèle, connexions, comptes et outils</p>
          </div>
        </div>

        {loadError !== null && (
          <p role="alert" className="mt-6 text-sm text-danger">
            {loadError}
          </p>
        )}

        {/* Carte « modèle/ » : sélection globale (profil + modèle actifs). */}
        <section
          aria-label="Sélection globale du modèle"
          className="mt-6 rounded-[3px] border border-border bg-panel p-4"
        >
          <h2 className="font-mono text-xs text-muted">modèle/</h2>
          <p className="mt-2 font-mono text-xs text-muted">
            {selection === null
              ? "chargement…"
              : selection.profile === null || selection.model === null
                ? "└── repli sur le .env (LLM_BASE_URL / LLM_MODEL)"
                : `└── ${selection.profile.name} · ${selection.model}`}
          </p>

          <label htmlFor="admin-profile" className="mt-4 block font-mono text-xs text-muted">
            profil/
          </label>
          <select
            id="admin-profile"
            value={draftProfileId}
            onChange={(event) => onDraftProfileChange(event.target.value)}
            className="mt-1 w-full rounded-[3px] border border-border bg-bubble px-3 py-2 text-text focus:border-accent focus:outline-none"
          >
            <option value="">valeurs du .env</option>
            {(profiles ?? []).map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name} ({profile.apiType === "ollama" ? "ollama" : "llama.cpp"})
              </option>
            ))}
          </select>

          {draftProfileId !== "" && (
            <>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onDetectDraft()}
                  disabled={detected.status === "loading"}
                  className="rounded-[3px] bg-raised px-2 py-1 font-mono text-xs text-muted hover:text-accent disabled:opacity-60"
                >
                  {detected.status === "loading" ? "détection…" : "détecter les modèles"}
                </button>
              </div>

              {detected.status === "ok" && detected.error !== null && (
                <p role="alert" className="mt-2 font-mono text-xs text-danger">
                  └── {detected.error} — saisie libre possible ci-dessous
                </p>
              )}
              {detected.status === "ok" && detected.models.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {detected.models.map((model) => (
                    <li key={model}>
                      <button
                        type="button"
                        onClick={() => setDraftModel(model)}
                        title={`Choisir ${model}`}
                        className={`rounded-[3px] px-2 py-1 font-mono text-xs ${
                          draftModel === model
                            ? "bg-accent text-white"
                            : "bg-raised text-muted hover:text-accent"
                        }`}
                      >
                        {model}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <label htmlFor="admin-model" className="mt-3 block font-mono text-xs text-muted">
                modèle/ (liste détectée ou saisie libre)
              </label>
              <input
                id="admin-model"
                value={draftModel}
                onChange={(event) => setDraftModel(event.target.value)}
                maxLength={200}
                placeholder="ex. qwen4-35b-a3b"
                className="mt-1 w-full rounded-[3px] border border-border bg-bubble px-3 py-2 font-mono text-xs text-text placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </>
          )}

          {actionError !== null && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {actionError}
            </p>
          )}

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onActivate()}
              disabled={activating || profiles === null}
              className="rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi disabled:opacity-60"
            >
              {activating ? "…" : "activer"}
            </button>
            {selection !== null && selection.profile !== null && (
              <button
                type="button"
                onClick={() => void onClearSelection()}
                disabled={activating}
                className="rounded-[3px] bg-raised px-4 py-2 font-mono text-xs text-muted hover:text-danger disabled:opacity-60"
              >
                retirer (repli .env)
              </button>
            )}
          </div>
          <p className="mt-2 font-mono text-xs text-muted">
            └── le choix s'applique immédiatement, à tous les utilisateurs
          </p>
        </section>

        {/* Liste des profils de connexion. */}
        <section aria-label="Profils de connexion" className="mt-6">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs text-muted">profils de connexion/</h2>
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="flex items-center gap-2 rounded-[3px] bg-raised px-3 py-1.5 text-sm text-text hover:text-accent"
            >
              <Plus size={14} aria-hidden />
              nouveau profil
            </button>
          </div>

          {profiles === null ? (
            <p className="mt-3 font-mono text-xs text-muted">chargement…</p>
          ) : profiles.length === 0 ? (
            <p className="mt-3 font-mono text-xs text-muted">
              └── aucun profil : l'app utilise les valeurs du .env
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {profiles.map((profile) => (
                <ProfileCard
                  key={profile.id}
                  profile={profile}
                  active={profile.id === activeProfileId}
                  onEdit={() => setEditor(profile)}
                  onDeleted={() => void reload()}
                />
              ))}
            </ul>
          )}
        </section>

        {/* Comptes et droit administrateur (promotion/rétrogradation). */}
        <AdminUsers />

        {/* Activation des outils pratiques (page `/outils`). */}
        <AdminTools />
      </div>

      {editor !== undefined && (
        <ProfileEditor
          profile={editor}
          onClose={() => setEditor(undefined)}
          onSaved={() => void reload()}
          onDeleted={() => void reload()}
        />
      )}
    </main>
  );
}