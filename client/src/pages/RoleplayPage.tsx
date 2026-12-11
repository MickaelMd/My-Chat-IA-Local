import { useCallback, useState } from "react";
import { Menu, Settings } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { CharacterCard } from "../components/CharacterCard";
import { CharacterEditor } from "../components/CharacterEditor";
import { RoleplaySidebar } from "../components/RoleplaySidebar";
import { useCharacters } from "../hooks/useCharacters";
import { useModelStatus } from "../hooks/useModelStatus";
import { navigate } from "../router";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/**
 * Galerie role play (route `/roleplay`, phase 10) : grille responsive
 * (1 → 2 → 3 colonnes) de cartes personnage, bouton « nouveau personnage »
 * et état vide façon DESIGN.md. Barre latérale role play (liste des
 * personnages), tiroir sous 768 px comme le chat.
 */
export function RoleplayPage() {
  const { user, logout } = useAuth();
  const { characters, loading, error, refresh } = useCharacters();
  const modelOnline = useModelStatus();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);

  const handleNewCharacter = useCallback((): void => {
    setDrawerOpen(false);
    setEditorOpen(true);
  }, []);

  if (!user) return null; // la page d'authentification est gérée par <App>.

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      <RoleplaySidebar
        characters={characters}
        loading={loading}
        error={error}
        activeId={null}
        user={user}
        modelOnline={modelOnline}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSelect={(id) => {
          setDrawerOpen(false);
          navigate(`/roleplay/personnages/${encodeURIComponent(id)}`);
        }}
        onNewCharacter={handleNewCharacter}
        onOpenSettings={() => {
          setDrawerOpen(false);
          navigate("/roleplay/reglages");
        }}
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
          <span className="truncate font-mono text-xs text-muted">└── roleplay/</span>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1100px] px-4 py-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="font-mono text-xl text-muted">roleplay/</h1>
                <p className="font-mono text-xs text-muted">
                  └── discute avec des personnages
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigate("/roleplay/reglages")}
                  aria-label="Paramètres du role play"
                  title="Paramètres du role play (personas, instructions)"
                  className={iconButton}
                >
                  <Settings size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={handleNewCharacter}
                  className="rounded-[3px] bg-accent px-4 py-2 text-sm text-white hover:bg-accent-hi"
                >
                  nouveau personnage
                </button>
              </div>
            </div>

            {loading ? (
              <p className="mt-8 font-mono text-sm text-muted">chargement…</p>
            ) : error !== null ? (
              <p className="mt-8 text-sm text-danger" role="alert">
                {error}
              </p>
            ) : characters.length === 0 ? (
              <div className="mt-16 flex flex-col items-center gap-3 text-center">
                <p className="font-mono text-2xl text-muted">roleplay/</p>
                <p className="font-mono text-xs text-muted">
                  └── aucun personnage pour l'instant
                </p>
                <button
                  type="button"
                  onClick={handleNewCharacter}
                  className="mt-2 rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi"
                >
                  nouveau personnage
                </button>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {characters.map((character) => (
                  <CharacterCard
                    key={character.id}
                    character={character}
                    onOpen={() =>
                      navigate(`/roleplay/personnages/${encodeURIComponent(character.id)}`)
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {editorOpen && (
        <CharacterEditor
          character={null}
          onClose={() => setEditorOpen(false)}
          onSaved={() => void refresh()}
          onDeleted={() => void refresh()}
        />
      )}
    </div>
  );
}