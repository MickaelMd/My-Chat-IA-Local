import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronRight, Menu, MessageSquare, Pencil } from "lucide-react";
import type { ConversationDTO } from "@chat-local/shared";
import { api, RequestError } from "../api";
import { useAuth } from "../auth/AuthContext";
import { Avatar } from "../components/Avatar";
import { CharacterEditor } from "../components/CharacterEditor";
import { RoleplaySidebar } from "../components/RoleplaySidebar";
import { useCharacters } from "../hooks/useCharacters";
import { useModelStatus } from "../hooks/useModelStatus";
import { characterIdFromPath, navigate, usePathname } from "../router";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

function messageOf(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}

/** Section repliable façon DESIGN.md (label mono `--muted`, contenu texte). */
function Collapsible({
  label,
  content,
  defaultOpen = false,
}: {
  label: string;
  content: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="mt-4">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex items-center gap-1.5 font-mono text-xs text-muted hover:text-text"
      >
        {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        {label}/
      </button>
      {open && (
        <p className="mt-2 whitespace-pre-wrap rounded-[3px] border border-border bg-panel p-3 text-sm text-text">
          {content}
        </p>
      )}
    </section>
  );
}

/**
 * Page d'un personnage (route `/roleplay/personnages/:id`, phase 10) :
 * en-tête (avatar, nom, accroche, description et exemples repliables),
 * bouton « nouvelle discussion », historique de ses discussions en
 * arborescence `└──`, édition/suppression via le modal.
 */
export function CharacterPage() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const characterId = characterIdFromPath(pathname);
  const { characters, loading, error, refresh } = useCharacters();
  const modelOnline = useModelStatus();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Éditeur : « none » = fermé, « new » = création, « edit » = modification.
  const [editorMode, setEditorMode] = useState<"none" | "new" | "edit">("none");

  // Historique des discussions du personnage (rechargé à l'ouverture).
  const [discussions, setDiscussions] = useState<ConversationDTO[] | null>(null);
  const [discussionsError, setDiscussionsError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const loadDiscussions = useCallback(async (): Promise<void> => {
    if (characterId === null) return;
    try {
      setDiscussions(await api.listCharacterDiscussions(characterId));
      setDiscussionsError(null);
    } catch (err) {
      setDiscussionsError(messageOf(err));
    }
  }, [characterId]);

  useEffect(() => {
    void loadDiscussions();
  }, [loadDiscussions]);

  const character =
    characterId === null ? undefined : characters.find((item) => item.id === characterId);

  const startDiscussion = useCallback(async (): Promise<void> => {
    if (characterId === null || starting) return;
    setStarting(true);
    setStartError(null);
    try {
      const detail = await api.createDiscussion(characterId);
      navigate(`/c/${detail.conversation.id}`);
    } catch (err) {
      setStartError(messageOf(err));
      setStarting(false);
    }
  }, [characterId, starting]);

  if (!user) return null; // la page d'authentification est gérée par <App>.

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      <RoleplaySidebar
        characters={characters}
        loading={loading}
        error={error}
        activeId={characterId}
        user={user}
        modelOnline={modelOnline}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSelect={(id) => {
          setDrawerOpen(false);
          navigate(`/roleplay/personnages/${encodeURIComponent(id)}`);
        }}
        onNewCharacter={() => {
          setDrawerOpen(false);
          setEditorMode("new");
        }}
        onOpenSettings={() => {
          setDrawerOpen(false);
          navigate("/roleplay/reglages");
        }}
        onLogout={() => void logout()}
      />

      <main className="flex min-w-0 flex-1 flex-col">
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
          <span className="truncate font-mono text-xs text-muted">
            └── {character?.name ?? "personnage"}
          </span>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[760px] px-4 py-6">
            <button
              type="button"
              onClick={() => navigate("/roleplay")}
              aria-label="Retour à la galerie"
              title="Retour à la galerie"
              className={iconButton}
            >
              <ArrowLeft size={16} aria-hidden />
            </button>

            {loading ? (
              <p className="mt-8 font-mono text-sm text-muted">chargement…</p>
            ) : character === undefined ? (
              <div className="mt-16 flex flex-col items-center gap-3 text-center">
                <p className="font-mono text-xl text-muted">roleplay/personnages/</p>
                <p className="font-mono text-xs text-muted">
                  └── personnage introuvable
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/roleplay")}
                  className="mt-2 rounded-[3px] bg-raised px-4 py-2 font-mono text-xs text-muted hover:text-accent"
                >
                  └── retour à la galerie
                </button>
              </div>
            ) : (
              <>
                {/* En-tête : avatar, nom, accroche, actions. */}
                <div className="mt-4 flex items-start gap-4">
                  <Avatar avatarId={character.avatar_id} name={character.name} size={56} />
                  <div className="min-w-0 flex-1">
                    <h1 className="truncate text-lg text-text">{character.name}</h1>
                    <p className="truncate font-mono text-xs text-muted">{character.tagline}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditorMode("edit")}
                      aria-label="Modifier le personnage"
                      title="Modifier le personnage"
                      className={iconButton}
                    >
                      <Pencil size={16} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => void startDiscussion()}
                      disabled={starting}
                      className="flex items-center gap-2 rounded-[3px] bg-accent px-4 py-2 text-sm text-white hover:bg-accent-hi disabled:opacity-60"
                    >
                      <MessageSquare size={16} aria-hidden />
                      {starting ? "…" : "nouvelle discussion"}
                    </button>
                  </div>
                </div>

                {startError !== null && (
                  <p role="alert" className="mt-3 text-sm text-danger">
                    {startError}
                  </p>
                )}

                <Collapsible label="description" content={character.description} defaultOpen />
                {character.example_dialogs !== "" && (
                  <Collapsible
                    label="exemples de dialogues"
                    content={character.example_dialogs}
                  />
                )}

                {/* Historique des discussions du personnage. */}
                <section className="mt-6">
                  <h2 className="font-mono text-xs text-muted">discussions/</h2>
                  {discussionsError !== null ? (
                    <p role="alert" className="mt-2 text-sm text-danger">
                      {discussionsError}
                    </p>
                  ) : discussions === null ? (
                    <p className="mt-2 font-mono text-xs text-muted">chargement…</p>
                  ) : discussions.length === 0 ? (
                    <p className="mt-2 font-mono text-xs text-muted">
                      └── aucune discussion pour l'instant
                    </p>
                  ) : (
                    <ul className="mt-1 space-y-0.5">
                      {discussions.map((discussion) => (
                        <li key={discussion.id}>
                          <button
                            type="button"
                            onClick={() => navigate(`/c/${discussion.id}`)}
                            className="flex w-full items-baseline gap-2 rounded-[3px] py-1 text-left text-muted hover:text-text"
                          >
                            <span aria-hidden className="shrink-0 font-mono text-xs text-muted">
                              └──
                            </span>
                            <span className="truncate font-mono text-xs">
                              {discussion.title ?? "sans titre"}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      </main>

      {editorMode === "edit" && character !== undefined && (
        <CharacterEditor
          character={character}
          onClose={() => setEditorMode("none")}
          onSaved={() => void refresh()}
          onDeleted={() => {
            void refresh();
            navigate("/roleplay");
          }}
        />
      )}
      {editorMode === "new" && (
        <CharacterEditor
          character={null}
          onClose={() => setEditorMode("none")}
          onSaved={() => void refresh()}
          onDeleted={() => void refresh()}
        />
      )}
    </div>
  );
}