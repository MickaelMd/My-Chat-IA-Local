import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import {
  siblingsOf,
  subtreeIds,
  type ConversationDTO,
  type MessageDTO,
  type PersonaDTO,
  type TreeNode,
} from "@chat-local/shared";
import { useAuth } from "../auth/AuthContext";
import { api, reuploadImages } from "../api";
import { Composer } from "../components/Composer";
import { ContextGauge } from "../components/ContextGauge";
import { MessageBubble } from "../components/MessageBubble";
import { PersonaSelect } from "../components/PersonaSelect";
import { RpDiscussionSidebar } from "../components/RpDiscussionSidebar";
import { Sidebar } from "../components/Sidebar";
import { useChat } from "../hooks/useChat";
import { useConversations } from "../hooks/useConversations";
import { useContextUsage } from "../hooks/useContextUsage";
import { useModelStatus } from "../hooks/useModelStatus";
import { errorMessage } from "../hooks/sse-turn";
import { conversationIdFromPath, navigate, usePathname } from "../router";

const iconButton =
  "flex h-7 w-7 items-center justify-center rounded-[3px] bg-raised text-muted hover:text-accent";

/**
 * Zone principale : barre latérale + fil de discussion de la conversation
 * courante. Le fil est le chemin depuis la feuille courante (`useChat`), la
 * saisie est la barre de DESIGN.md avec bouton envoyer/stop pendant le streaming.
 */
export function ChatPage() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const conversationId = conversationIdFromPath(pathname);
  const { conversations, loading, error, query, setQuery, refresh, create, rename, remove } =
    useConversations();
  const { usage: contextUsage, refresh: refreshContextUsage } =
    useContextUsage(conversationId);
  // RP : discussions du personnage (barre latérale) et personas (sélecteur).
  // `discussionsTick` force un rechargement (fin de génération, nouvelle discussion).
  const [discussions, setDiscussions] = useState<ConversationDTO[]>([]);
  const [discussionsLoading, setDiscussionsLoading] = useState(false);
  const [discussionsTick, setDiscussionsTick] = useState(0);
  const [personas, setPersonas] = useState<PersonaDTO[]>([]);

  // Fin de génération : recharger la liste (titre automatique…), la jauge et
  // les discussions du personnage (titres à jour).
  const handleSettled = useCallback((): void => {
    void refresh();
    void refreshContextUsage();
    setDiscussionsTick((tick) => tick + 1);
  }, [refresh, refreshContextUsage]);
  const chat = useChat({ conversationId, onSettled: handleSettled });
  const modelOnline = useModelStatus();

  // Mode role play : la conversation courante porte un personnage.
  const character = chat.character;
  const characterId = character?.id ?? null;

  useEffect(() => {
    if (characterId === null) {
      setDiscussions([]);
      setDiscussionsLoading(false);
      return;
    }
    let cancelled = false;
    setDiscussionsLoading(true);
    api
      .listCharacterDiscussions(characterId)
      .then((list) => {
        if (!cancelled) setDiscussions(list);
      })
      .catch(() => {
        // Échec de chargement : la liste reste vide, sans bloquer la discussion.
      })
      .finally(() => {
        if (!cancelled) setDiscussionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [characterId, discussionsTick]);

  useEffect(() => {
    if (characterId === null) {
      setPersonas([]);
      return;
    }
    let cancelled = false;
    api
      .listPersonas()
      .then((list) => {
        if (!cancelled) setPersonas(list);
      })
      .catch(() => {
        // Sans personas, le sélecteur n'offre que « par défaut ».
      });
    return () => {
      cancelled = true;
    };
  }, [characterId]);

  // Changement de branche (ou de conversation) : la jauge suit la feuille courante.
  useEffect(() => {
    void refreshContextUsage();
  }, [chat.leafId, refreshContextUsage]);

  const [drawerOpen, setDrawerOpen] = useState(false);

  // Défilement automatique : on reste collé en bas sauf si l'utilisateur est remonté.
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  const handleScroll = useCallback((): void => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickRef.current = distance < 80;
  }, []);

  const handleNew = useCallback(async (): Promise<void> => {
    // En mode RP : nouvelle discussion du personnage courant.
    if (characterId !== null) {
      try {
        const detail = await api.createDiscussion(characterId);
        setDrawerOpen(false);
        setDiscussionsTick((tick) => tick + 1);
        navigate(`/c/${detail.conversation.id}`);
      } catch (err) {
        chat.reportError(errorMessage(err));
      }
      return;
    }
    const id = await create();
    if (id) {
      setDrawerOpen(false);
      navigate(`/c/${id}`);
    }
  }, [create, characterId, chat.reportError]);

  // Raccourcis clavier globaux + navigation des branches :
  // - Ctrl/Cmd+K : nouvelle conversation ;
  // - Échap : fermer le tiroir mobile, sinon arrêter la génération (l'aperçu
  //   d'image gère son propre Échap en phase capture, il intercepte avant) ;
  // - ←/→ : naviguer les frères du message « actif » (dernier survolé ou
  //   contenant le focus). L'ancre est un indice dans le fil affiché : après un
  //   changement de branche, le message à la même position est le frère atteint,
  //   donc on peut ré-appuyer sans re-cibler.
  const threadRef = useRef<MessageDTO[]>([]);
  const flatRef = useRef<MessageDTO[]>([]);
  const activeIndexRef = useRef<number | null>(null);

  useEffect(() => {
    threadRef.current = chat.thread;
    flatRef.current = chat.flat;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); // évite le focus de la barre d'adresse du navigateur
        void handleNew();
        return;
      }
      if (event.key === "Escape") {
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        if (chat.streaming) chat.stop();
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return; // saisie en cours : les flèches gardent leur comportement natif
      }
      if (chat.streaming) return;

      const index = activeIndexRef.current;
      const message = index === null ? undefined : threadRef.current[index];
      if (message === undefined) return;

      let siblings: TreeNode[];
      try {
        siblings = siblingsOf(flatRef.current, message.id);
      } catch {
        return; // message absent de la liste plate
      }
      const position = siblings.findIndex((node) => node.id === message.id);
      if (position === -1) return;

      if (event.key === "ArrowLeft") {
        if (position > 0) {
          event.preventDefault();
          chat.switchLeaf(siblings[position - 1].id);
        }
      } else if (position < siblings.length - 1) {
        event.preventDefault();
        chat.switchLeaf(siblings[position + 1].id);
      } else if (message.role === "assistant") {
        // Dernière branche : générer une nouvelle réponse (comme « Régénérer »).
        event.preventDefault();
        chat.regenerate(message.id);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // Les listes sont lues via les refs (synchronisées après chaque rendu).
  }, [chat.streaming, chat.switchLeaf, chat.regenerate, chat.stop, drawerOpen, handleNew]);

  // Nouveau contenu (delta ou message) : on descend si on était déjà en bas.
  useEffect(() => {
    const el = scrollRef.current;
    if (el !== null && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [chat.thread]);

  // Changement de conversation : on repart collé en bas et on oublie le message
  // actif (l'ancienne position n'a plus de sens).
  useEffect(() => {
    stickRef.current = true;
    activeIndexRef.current = null;
  }, [conversationId]);

  const handleSelect = useCallback((id: string): void => {
    setDrawerOpen(false);
    navigate(`/c/${id}`);
  }, []);

  const handleRename = useCallback(
    (id: string, title: string): Promise<string | null> => rename(id, title),
    [rename],
  );

  const handleDelete = useCallback(
    async (id: string): Promise<string | null> => {
      const problem = await remove(id);
      if (problem) return problem;
      if (conversationId === id) {
        // En mode RP, retour à la page du personnage ; sinon aux conversations.
        navigate(
          characterId !== null
            ? `/roleplay/personnages/${encodeURIComponent(characterId)}`
            : "/",
        );
      }
      return null;
    },
    [remove, conversationId, characterId],
  );

  if (!user) return null; // la page d'authentification est gérée par <App>.

  // Titre à jour depuis la liste (renommage et titre automatique la mettent à jour).
  const activeTitle =
    conversations.find((item) => item.id === conversationId)?.title ?? chat.title ?? null;

  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      {/* Barre latérale : mode chat inconnu (chargement du détail) = simple
          placeholder ; RP = discussions du personnage ; sinon conversations. */}
      {chat.loading && character === null ? (
        <aside
          aria-label="chargement"
          className="hidden w-[280px] shrink-0 flex-col border-r border-border bg-panel md:flex"
        >
          <p className="p-3 font-mono text-xs text-muted">chargement…</p>
        </aside>
      ) : character !== null ? (
        <RpDiscussionSidebar
          character={character}
          discussions={discussions}
          loading={discussionsLoading}
          activeId={conversationId}
          user={user}
          modelOnline={modelOnline}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onSelect={handleSelect}
          onNewDiscussion={() => void handleNew()}
          onOpenSettings={() => {
            setDrawerOpen(false);
            navigate("/roleplay/reglages");
          }}
          onLogout={() => void logout()}
        />
      ) : (
        <Sidebar
          conversations={conversations}
          loading={loading}
          error={error}
          activeId={conversationId}
          user={user}
          searchQuery={query}
          onSearchChange={setQuery}
          modelOnline={modelOnline}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onSelect={handleSelect}
          onNew={() => void handleNew()}
          onRename={handleRename}
          onDelete={(id) => handleDelete(id)}
          onOpenSettings={() => {
            setDrawerOpen(false);
            navigate("/parametres");
          }}
          onLogout={() => void logout()}
        />
      )}

      <main className="relative flex min-w-0 flex-1 flex-col">
        {/* Jauge de contexte : petit rond en haut à droite (sous l'en-tête
            mobile, collé en haut à droite sur écran large). En mode RP, la
            jauge vit dans l'en-tête RP (à côté du sélecteur de persona) pour
            ne pas le recouvrir. */}
        {character === null && conversationId !== null && contextUsage !== null && (
          <div className="pointer-events-none absolute right-[27px] top-12 z-10 md:top-3">
            <div className="pointer-events-auto">
              <ContextGauge usage={contextUsage} />
            </div>
          </div>
        )}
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
          <span className="truncate font-mono text-xs text-muted">
            └── {activeTitle ?? character?.name ?? "chat-local"}
          </span>
        </header>

        {conversationId === null ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="font-mono text-2xl text-muted">chat-local/</p>
            <p className="font-mono text-xs text-muted">
              └── sélectionne ou crée une conversation
            </p>
            <button
              type="button"
              onClick={() => void handleNew()}
              className="mt-2 rounded-[3px] bg-accent px-4 py-2 text-white hover:bg-accent-hi"
            >
              nouvelle conversation
            </button>
          </div>
        ) : chat.loading ? (
          <p className="flex-1 p-6 font-mono text-sm text-muted">chargement…</p>
        ) : chat.loadError !== null ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
            <p className="text-sm text-danger" role="alert">
              {chat.loadError}
            </p>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="rounded-[3px] bg-raised px-4 py-2 font-mono text-xs text-muted hover:text-accent"
            >
              └── retour aux conversations
            </button>
          </div>
        ) : (
          <>
            {/* En-tête RP : nom du personnage + accroche discrets, jauge de
                contexte et sélecteur de persona de la discussion (phase 11). */}
            {character !== null && (
              <div className="border-b border-border bg-panel px-4 py-2">
                <div className="mx-auto flex max-w-[760px] flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm text-text">{character.name}</p>
                    <p className="truncate font-mono text-xs text-muted">
                      └── {character.tagline}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {contextUsage !== null && <ContextGauge usage={contextUsage} />}
                    <PersonaSelect
                      personas={personas}
                      selectedId={chat.personaId}
                      onChange={chat.changePersona}
                    />
                  </div>
                </div>
              </div>
            )}
            <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
              <div className="mx-auto flex min-h-full max-w-[760px] flex-col gap-5 px-4 py-6">
                {chat.thread.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2">
                    <p className="font-mono text-xl text-muted">chat-local/</p>
                    <p className="font-mono text-xs text-muted">
                      └── écris le premier message
                    </p>
                  </div>
                ) : (
                  chat.thread.map((message, index) => {
                    const info = branchInfoOf(chat.flat, message);
                    return (
                      <div
                        key={message.id}
                        onMouseEnter={() => {
                          activeIndexRef.current = index;
                        }}
                        onFocus={() => {
                          activeIndexRef.current = index;
                        }}
                      >
                        <MessageBubble
                          message={message}
                          branch={info.branch}
                          deleteCount={info.count}
                          busy={chat.streaming}
                          rp={character !== null}
                          characterAvatar={
                            character !== null
                              ? { avatarId: character.avatar_id, name: character.name }
                              : null
                          }
                          personaAvatar={
                            character !== null
                              ? chat.persona !== null
                                ? {
                                    avatarId: chat.persona.avatar_id,
                                    name: chat.persona.name,
                                  }
                                : { avatarId: null, name: user.username }
                              : null
                          }
                          onEdit={(content, keptIds) => {
                            if (character !== null && message.role === "assistant") {
                              // Message de l'assistant d'une discussion RP :
                              // édition en place (cette discussion seulement),
                              // sans nouvelle réponse. En mode chat, le crayon
                              // n'est pas affiché (régénération uniquement).
                              chat.editMessage(message.id, content);
                              return;
                            }
                            // Les images conservées sont recopiées (nouveau frère =
                            // nouvelles copies, branches indépendantes).
                            const kept = message.attachments.filter((attachment) =>
                              keptIds.includes(attachment.id),
                            );
                            reuploadImages(kept)
                              .then((ids) => chat.send(content, message.parent_id, ids))
                              .catch((err: unknown) => chat.reportError(errorMessage(err)));
                          }}
                          onRegenerate={() => chat.regenerate(message.id)}
                          onDelete={() => chat.removeMessage(message.id)}
                          onBranch={(step) => {
                            try {
                              const siblings = siblingsOf(chat.flat, message.id);
                              const siblingIndex = siblings.findIndex(
                                (node) => node.id === message.id,
                              );
                              const target = siblings[siblingIndex + step];
                              if (target !== undefined) chat.switchLeaf(target.id);
                            } catch {
                              // Message absent de la liste : sans effet.
                            }
                          }}
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {chat.sendError !== null && (
              <div className="border-t border-border bg-panel px-4 py-2">
                <div className="mx-auto flex max-w-[760px] items-center justify-between gap-3">
                  <p className="text-sm text-danger" role="alert">
                    {chat.sendError}
                  </p>
                  <button
                    type="button"
                    onClick={chat.clearSendError}
                    aria-label="Masquer l'erreur"
                    title="Masquer l'erreur"
                    className={iconButton}
                  >
                    <X size={14} aria-hidden />
                  </button>
                </div>
              </div>
            )}

            <Composer
              streaming={chat.streaming}
              allowEmpty={character !== null}
              onSend={(content, attachmentIds) => chat.send(content, undefined, attachmentIds)}
              onStop={chat.stop}
            />
          </>
        )}
      </main>
    </div>
  );
}

interface BranchInfo {
  /** Position parmi les frères (1-based) et total ; null s'il n'y a qu'une branche. */
  branch: { index: number; total: number } | null;
  /** Nombre de messages supprimés avec ce message (sous-arbre inclus). */
  count: number;
}

/** Position de branche et taille du sous-arbre, robustes aux messages inconnus. */
function branchInfoOf(flat: MessageDTO[], message: MessageDTO): BranchInfo {
  try {
    const siblings = siblingsOf(flat, message.id);
    const index = siblings.findIndex((node) => node.id === message.id);
    return {
      branch: siblings.length > 1 ? { index: index + 1, total: siblings.length } : null,
      count: subtreeIds(flat, message.id).length,
    };
  } catch {
    return { branch: null, count: 0 };
  }
}