import { useEffect, useState } from "react";
import { Menu, Wrench } from "lucide-react";
import type { ToolDTO } from "@chat-local/shared";
import { useAuth } from "../auth/AuthContext";
import { ToolsSidebar } from "../components/ToolsSidebar";
import { useModelStatus } from "../hooks/useModelStatus";
import { RequestError } from "../api";
import { toolsApi } from "../tools-api";
import { toolComponent } from "../tools/registry";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/** Message français d'une erreur de requête (sinon message par défaut). */
function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/**
 * Page outils (route `/outils`) : coque identique aux modes chat et role play
 * (barre latérale, tiroir sous 768 px). Affiche uniquement les outils
 * **activés** par l'admin (`GET /api/tools`) — un outil désactivé est
 * invisible, « comme s'il n'existait pas ». Chaque outil activé dont le
 * registre client (`tools/registry.tsx`) fournit un composant le monte ; les
 * autres affichent une carte « bientôt disponible ». Registre vide ou aucun
 * outil activé = état vide existant.
 */
export function ToolsPage() {
  const { user, logout } = useAuth();
  const modelOnline = useModelStatus();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tools, setTools] = useState<ToolDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async (): Promise<void> => {
      try {
        const enabled = await toolsApi.listEnabled();
        if (!cancelled) setTools(enabled);
      } catch (err) {
        if (!cancelled) setError(messageOf(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user) return null; // la page d'authentification est gérée par <App>.

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      <ToolsSidebar
        user={user}
        tools={tools}
        modelOnline={modelOnline}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onLogout={() => void logout()}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {/* Sous 768 px, la barre latérale est un tiroir ouvert par ce bouton. */}
        <header className="flex items-center gap-3 border-b border-border bg-panel px-3 py-2 md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Ouvrir le menu"
            title="Ouvrir le menu"
            className={iconButton}
          >
            <Menu size={16} aria-hidden />
          </button>
          <span className="truncate font-mono text-xs text-muted">└── outils/</span>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1100px] px-4 py-6">
            <h1 className="font-mono text-xl text-muted">outils/</h1>
            <p className="font-mono text-xs text-muted">
              └── outils pratiques (convertisseur d'image, etc.)
            </p>

            {error !== null ? (
              <p role="alert" className="mt-8 text-sm text-danger">
                {error}
              </p>
            ) : tools === null ? (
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
              <div className="mt-6 flex flex-col gap-6">
                {tools.map((tool) => {
                  const Component = toolComponent(tool.id);
                  return (
                    // Ancre `outil-<id>` : la barre latérale y défile.
                    <div key={tool.id} id={`outil-${tool.id}`} className="scroll-mt-4">
                      {Component === null ? (
                        <div className="rounded-[3px] border border-border bg-panel p-4">
                          <p className="font-mono text-sm text-text">{tool.label}</p>
                          <p className="mt-1 font-mono text-xs text-muted">
                            └── {tool.description}
                          </p>
                          <p className="mt-2 font-mono text-[11px] text-muted">
                            bientôt disponible
                          </p>
                        </div>
                      ) : (
                        <Component />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}