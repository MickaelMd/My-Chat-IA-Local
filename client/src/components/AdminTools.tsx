import { useCallback, useEffect, useState } from "react";
import type { ToolDTO } from "@chat-local/shared";
import { adminApi } from "../admin-api";
import { RequestError } from "../api";

/** Message français d'une erreur de requête (sinon message par défaut). */
function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/** Interrupteur activé/désactivé (style DESIGN.md : mono, coins à 3 px). */
function ToolSwitch({
  enabled,
  busy,
  label,
  onToggle,
}: {
  enabled: boolean;
  busy: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={enabled ? `Désactiver ${label}` : `Activer ${label}`}
      title={enabled ? "Désactiver l'outil" : "Activer l'outil"}
      disabled={busy}
      onClick={onToggle}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors disabled:opacity-60 ${
        enabled ? "border-accent bg-accent" : "border-border bg-bubble"
      }`}
    >
      {/* `left-0` explicite : sans lui, la position statique du span dans le
          bouton (centrage du navigateur) déplace le rond selon l'état.
          Bordure présente dans les deux états : géométrie identique. */}
      <span
        aria-hidden
        className={`absolute left-0 top-[2px] h-3.5 w-3.5 rounded-full transition-transform ${
          enabled ? "translate-x-[18px] bg-white" : "translate-x-[2px] bg-muted"
        }`}
      />
    </button>
  );
}

/**
 * Section « outils/ » de la page admin (socle outils) : liste des outils du
 * registre avec un interrupteur par outil. Un outil désactivé disparaît de la
 * page `/outils` pour tous les comptes (« comme s'il n'existait pas »). Le
 * registre est vide pour l'instant : les futurs outils (convertisseur
 * d'image, etc.) y apparaîtront automatiquement.
 */
export function AdminTools() {
  const [tools, setTools] = useState<ToolDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      setTools(await adminApi.listTools());
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function onToggle(tool: ToolDTO, enabled: boolean): Promise<void> {
    setBusyId(tool.id);
    setError(null);
    try {
      const updated = await adminApi.setToolEnabled(tool.id, { enabled });
      setTools((current) =>
        current?.map((t) => (t.id === updated.id ? updated : t)) ?? null,
      );
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label="Outils" className="mt-6">
      <h2 className="font-mono text-xs text-muted">outils/</h2>
      <p className="mt-1 font-mono text-xs text-muted">
        └── activez les outils visibles sur la page `/outils` ; un outil désactivé est
        invisible pour tous les comptes
      </p>

      {error !== null && (
        <p role="alert" className="mt-2 font-mono text-xs text-danger">
          └── {error}
        </p>
      )}

      {tools === null ? (
        <p className="mt-3 font-mono text-xs text-muted">chargement…</p>
      ) : tools.length === 0 ? (
        <p className="mt-3 font-mono text-xs text-muted">
          └── aucun outil défini pour l'instant
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {tools.map((tool) => (
            <li
              key={tool.id}
              className="flex items-center justify-between gap-3 rounded-[3px] border border-border bg-panel px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-text">{tool.label}</p>
                <p className="truncate font-mono text-xs text-muted">{tool.description}</p>
              </div>
              <ToolSwitch
                enabled={tool.enabled}
                busy={busyId === tool.id}
                label={tool.label}
                onToggle={() => void onToggle(tool, !tool.enabled)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}