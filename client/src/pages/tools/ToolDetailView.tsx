import { ArrowLeft } from "lucide-react";
import type { ToolDTO } from "@chat-local/shared";
import { navigate } from "../../router";
import { toolComponent } from "../../tools/registry";

interface ToolDetailViewProps {
  /** Identifiant d'outil (depuis `/outils/<id>`). */
  toolId: string;
  /** Outils activés (`null` = chargement en cours). */
  tools: ToolDTO[] | null;
}

/** Lien de retour vers la liste des outils. */
function BackLink() {
  return (
    <button
      type="button"
      onClick={() => navigate("/outils")}
      className="flex items-center gap-1 font-mono text-xs text-muted hover:text-accent"
    >
      <ArrowLeft size={14} aria-hidden />
      outils/
    </button>
  );
}

/**
 * Page d'un outil (route `/outils/<id>`) : lien de retour vers la liste,
 * puis le composant de l'outil (chacun affiche son propre titre — pas de
 * titre dupliqué ici). Un outil désactivé ou inconnu est « comme s'il
 * n'existait pas » ; un outil sans composant client affiche une carte
 * « bientôt disponible ».
 */
export function ToolDetailView({ toolId, tools }: ToolDetailViewProps) {
  if (tools === null) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <p className="font-mono text-sm text-muted">chargement…</p>
      </div>
    );
  }

  const tool = tools.find((candidate) => candidate.id === toolId);
  if (tool === undefined) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <div className="mt-8 flex flex-col items-center gap-3 text-center">
          <p className="font-mono text-sm text-muted">outil introuvable</p>
          <p className="max-w-sm text-xs text-muted">
            Cet outil est désactivé ou n'existe pas.
          </p>
        </div>
      </div>
    );
  }

  const Component = toolComponent(tool.id);
  return (
    <div className="flex flex-col gap-4">
      {/* Pas de titre ici : chaque outil affiche le sien (en-tête propre). */}
      <BackLink />

      {Component === null ? (
        <div className="rounded-[3px] border border-border bg-panel p-4">
          <p className="font-mono text-sm text-text">{tool.label}</p>
          <p className="mt-2 font-mono text-[11px] text-muted">
            bientôt disponible
          </p>
        </div>
      ) : (
        <Component />
      )}
    </div>
  );
}