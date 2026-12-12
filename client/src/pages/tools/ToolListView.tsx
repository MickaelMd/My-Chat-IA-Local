import { ChevronRight, Wrench } from "lucide-react";
import type { ToolDTO } from "@chat-local/shared";
import { navigate } from "../../router";
import { toolComponent } from "../../tools/registry";

interface ToolListViewProps {
  /** Outils activés (`null` = chargement en cours). */
  tools: ToolDTO[] | null;
}

/**
 * Liste des outils (route `/outils`) : une carte par outil activé, menant à
 * sa page dédiée (`/outils/<id>`). Un outil sans composant client affiche
 * la mention « bientôt disponible ».
 */
export function ToolListView({ tools }: ToolListViewProps) {
  return (
    <div>
      <h1 className="font-mono text-xl text-muted">outils/</h1>
      <p className="font-mono text-xs text-muted">
        └── outils pratiques (convertisseur d'image, etc.)
      </p>

      {tools === null ? (
        <p className="mt-8 font-mono text-sm text-muted">chargement…</p>
      ) : tools.length === 0 ? (
        <div className="mt-16 flex flex-col items-center gap-3 text-center">
          <Wrench size={28} aria-hidden className="text-muted" />
          <p className="font-mono text-2xl text-muted">outils/</p>
          <p className="font-mono text-xs text-muted">
            └── aucun outil pour l'instant
          </p>
          <p className="max-w-sm text-xs text-muted">
            Cette page accueillera bientôt des outils pratiques :
            convertisseur d'image, etc.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {tools.map((tool) => {
            const hasInterface = toolComponent(tool.id) !== null;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => navigate(`/outils/${tool.id}`)}
                className="group flex flex-col gap-1.5 rounded-[3px] border border-border bg-panel p-4 text-left hover:border-accent"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm text-text">
                    {tool.label}
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden
                    className="shrink-0 text-muted group-hover:text-accent"
                  />
                </span>
                <span className="font-mono text-xs text-muted">
                  └── {tool.description}
                </span>
                {!hasInterface && (
                  <span className="font-mono text-[11px] text-muted">
                    bientôt disponible
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}