import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import type { ToolDTO } from "@chat-local/shared";
import { useAuth } from "../auth/AuthContext";
import { ToolsSidebar } from "../components/ToolsSidebar";
import { useModelStatus } from "../hooks/useModelStatus";
import { RequestError } from "../api";
import { toolsApi } from "../tools-api";
import { toolIdFromPath, usePathname } from "../router";
import { ToolListView } from "./tools/ToolListView";
import { ToolDetailView } from "./tools/ToolDetailView";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/** Message français d'une erreur de requête (sinon message par défaut). */
function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/**
 * Page outils : `/outils` = **liste** des outils activés (une carte par
 * outil), `/outils/<id>` = **page dédiée** à un outil. Coque identique aux
 * modes chat et role play (barre latérale, tiroir sous 768 px). Seuls les
 * outils **activés** par l'admin (`GET /api/tools`) apparaissent — un outil
 * désactivé est invisible, « comme s'il n'existait pas ».
 */
export function ToolsPage() {
  const { user, logout } = useAuth();
  const modelOnline = useModelStatus();
  const pathname = usePathname();
  const toolId = toolIdFromPath(pathname);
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
        activeToolId={toolId}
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
            {error !== null ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : toolId !== null ? (
              <ToolDetailView toolId={toolId} tools={tools} />
            ) : (
              <ToolListView tools={tools} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}