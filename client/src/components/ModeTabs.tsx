import { navigate } from "../router";

/**
 * Sélecteur de mode en haut de la barre latérale : trois onglets mono `chat/`,
 * `roleplay/` et `outils/`, pilotés par la route (`/` = chat, `/roleplay…` =
 * role play, `/outils…` = outils). L'onglet actif est en `--text` avec un
 * soulignement 1 px `--accent`, les autres en `--muted` (style DESIGN.md,
 * aucune pillule).
 */
export function ModeTabs({ active }: { active: "chat" | "roleplay" | "outils" }) {
  const tabClass = (isActive: boolean): string =>
    `border-b px-1 pb-1 font-mono text-xs transition-colors ${
      isActive
        ? "border-accent text-text"
        : "border-transparent text-muted hover:text-text"
    }`;

  return (
    <div role="tablist" aria-label="Mode de l'application" className="flex gap-3">
      <button
        type="button"
        role="tab"
        aria-selected={active === "chat"}
        onClick={() => navigate("/")}
        className={tabClass(active === "chat")}
      >
        chat/
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={active === "roleplay"}
        onClick={() => navigate("/roleplay")}
        className={tabClass(active === "roleplay")}
      >
        roleplay/
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={active === "outils"}
        onClick={() => navigate("/outils")}
        className={tabClass(active === "outils")}
      >
        outils/
      </button>
    </div>
  );
}