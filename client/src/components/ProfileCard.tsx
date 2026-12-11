import { useState } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import type { ConnectionProfileDTO } from "@chat-local/shared";
import { adminApi } from "../admin-api";
import { RequestError } from "../api";

interface ProfileCardProps {
  profile: ConnectionProfileDTO;
  /** `true` si c'est le profil actif de la sélection globale. */
  active: boolean;
  onEdit: () => void;
  /** Après suppression (rechargement de la liste et de la sélection). */
  onDeleted: () => void;
}

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/** Résultat de « tester la connexion » pour ce profil. */
type TestState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok" }
  | { status: "ko"; error: string };

/** Modèles détectés pour ce profil (`null` = pas encore détecté). */
type ModelsState = { status: "idle" } | { status: "loading" } | { status: "ok"; models: string[]; error: string | null };

/** Message français d'une erreur de requête (sinon message par défaut). */
function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/**
 * Carte d'un profil de connexion (phase 12) : nom, badge du type
 * (`ollama/` ou `llama.cpp/`), URL, marqueur `actif/`, et ses actions —
 * « tester la connexion » (résultat `└── en ligne` / `└── injoignable : …`),
 * « détecter les modèles » (liste sous le profil), modifier et supprimer
 * (confirmation dans l'interface, ✓/✗).
 */
export function ProfileCard({ profile, active, onEdit, onDeleted }: ProfileCardProps) {
  const [test, setTest] = useState<TestState>({ status: "idle" });
  const [models, setModels] = useState<ModelsState>({ status: "idle" });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onTest(): Promise<void> {
    setTest({ status: "loading" });
    try {
      const result = await adminApi.testProfile(profile.id);
      if (result.ok) {
        setTest({ status: "ok" });
      } else {
        setTest({ status: "ko", error: result.error });
      }
    } catch (error) {
      setTest({ status: "ko", error: messageOf(error) });
    }
  }

  async function onDetect(): Promise<void> {
    setModels({ status: "loading" });
    try {
      const response = await adminApi.listProfileModels(profile.id);
      setModels({ status: "ok", models: response.models, error: null });
    } catch (error) {
      setModels({ status: "ok", models: [], error: messageOf(error) });
    }
  }

  async function onDelete(): Promise<void> {
    setBusy(true);
    try {
      await adminApi.deleteProfile(profile.id);
      onDeleted();
    } catch {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <li className="rounded-[3px] border border-border bg-panel px-3 py-2">
      <div className="flex items-center gap-2">
        <span aria-hidden className="shrink-0 font-mono text-xs text-muted">
          └──
        </span>
        <span className="truncate text-sm text-text">{profile.name}</span>
        <span className="shrink-0 rounded-[3px] bg-raised px-1.5 py-0.5 font-mono text-xs text-muted">
          {profile.apiType === "ollama" ? "ollama/" : "llama.cpp/"}
        </span>
        {active && (
          <span className="shrink-0 font-mono text-xs text-accent" title="Profil actif">
            actif/
          </span>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Modifier ${profile.name}`}
          title="Modifier le profil"
          className={iconButton}
        >
          <Pencil size={14} aria-hidden />
        </button>
        {confirming ? (
          <span className="flex items-center gap-1.5">
            <span className="font-mono text-xs text-danger">supprimer ?</span>
            <button
              type="button"
              onClick={() => void onDelete()}
              disabled={busy}
              aria-label="Confirmer la suppression"
              title="Confirmer la suppression"
              className={iconButton}
            >
              <Check size={14} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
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
            onClick={() => setConfirming(true)}
            aria-label={`Supprimer ${profile.name}`}
            title="Supprimer le profil"
            className={`${iconButton} hover:text-danger`}
          >
            <Trash2 size={14} aria-hidden />
          </button>
        )}
      </div>

      <p className="mt-1 truncate pl-5 font-mono text-xs text-muted" title={profile.baseUrl}>
        {profile.baseUrl}
        {profile.hasApiKey && " · clé définie"}
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-5">
        <button
          type="button"
          onClick={() => void onTest()}
          disabled={test.status === "loading"}
          className="rounded-[3px] bg-raised px-2 py-1 font-mono text-xs text-muted hover:text-accent disabled:opacity-60"
        >
          {test.status === "loading" ? "test…" : "tester la connexion"}
        </button>
        <button
          type="button"
          onClick={() => void onDetect()}
          disabled={models.status === "loading"}
          className="rounded-[3px] bg-raised px-2 py-1 font-mono text-xs text-muted hover:text-accent disabled:opacity-60"
        >
          {models.status === "loading" ? "détection…" : "détecter les modèles"}
        </button>
      </div>

      {test.status === "ok" && (
        <p className="mt-1 pl-5 font-mono text-xs text-accent">└── en ligne</p>
      )}
      {test.status === "ko" && (
        <p className="mt-1 pl-5 font-mono text-xs text-danger" role="alert">
          └── injoignable : {test.error}
        </p>
      )}
      {models.status === "ok" && models.error !== null && (
        <p className="mt-1 pl-5 font-mono text-xs text-danger" role="alert">
          └── {models.error}
        </p>
      )}
      {models.status === "ok" && models.models.length > 0 && (
        <ul className="mt-1 pl-5">
          {models.models.map((model) => (
            <li key={model} className="font-mono text-xs text-muted">
              └── {model}
            </li>
          ))}
        </ul>
      )}
      {models.status === "ok" && models.error === null && models.models.length === 0 && (
        <p className="mt-1 pl-5 font-mono text-xs text-muted">└── aucun modèle annoncé</p>
      )}
    </li>
  );
}