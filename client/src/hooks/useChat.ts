import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type CharacterDTO,
  type ConversationDetailDTO,
  type MessageDTO,
  type PersonaDTO,
  type SendMessageBody,
  type SseEvent,
} from "@chat-local/shared";
import {
  api,
  regenerateMessageStream,
  replyToMessageStream,
  sendMessageStream,
  type StreamOptions,
} from "../api";
import { applySseEvent, errorMessage, isAbortError, orphanUserMessage, threadOf } from "./sse-turn";

interface UseChatOptions {
  conversationId: string | null;
  /** Appelée quand un envoi se termine (succès, erreur ou stop) : recharger la liste. */
  onSettled: () => void;
}

interface UseChatResult {
  /** Fil affiché, dans l'ordre chronologique (chemin depuis la feuille courante). */
  thread: MessageDTO[];
  /** Tous les messages de la conversation, toutes branches confondues (compteurs). */
  flat: MessageDTO[];
  /** Titre de la conversation courante (mis à jour après rechargement). */
  title: string | null;
  /** Personnage si la conversation est une discussion RP ; sinon `null`. */
  character: CharacterDTO | null;
  /** Persona résolu pour la discussion RP (conversation → défaut → `null`). */
  persona: PersonaDTO | null;
  /** Persona explicitement choisi pour la discussion (`null` = « par défaut »). */
  personaId: string | null;
  /** Feuille courante (dernier message du fil affiché) ; sert à rafraîchir la jauge de contexte. */
  leafId: string | null;
  streaming: boolean;
  /** Erreur de chargement de la conversation (null si OK). */
  loadError: string | null;
  loading: boolean;
  /** Erreur survenue pendant l'envoi/streaming (null si OK). */
  sendError: string | null;
  /**
   * Envoie un message ; `parentId` = parent du message édité (nouveau frère),
   * `attachmentIds` = images déjà envoyées via `POST /api/uploads`. En mode
   * role play, un contenu vide déclenche une réponse « continue » : la
   * continuation part de la feuille courante, sans message utilisateur.
   */
  send: (content: string, parentId?: string | null, attachmentIds?: string[]) => void;
  /** Signale une erreur (hors flux SSE) dans la barre d'erreur de la page. */
  reportError: (message: string) => void;
  stop: () => void;
  clearSendError: () => void;
  /** Change de branche : la feuille descend du message visé jusqu'à une feuille. */
  switchLeaf: (messageId: string) => void;
  /** Régénère une réponse assistant : nouveau frère, même flux SSE que l'envoi. */
  regenerate: (messageId: string) => void;
  /** Supprime un message et son sous-arbre ; le fil affiché suit le serveur. */
  removeMessage: (messageId: string) => void;
  /** Change le persona de la discussion RP (`null` = persona par défaut). */
  changePersona: (personaId: string | null) => void;
  /**
   * Édite en place un message de l'assistant d'une **discussion RP** (y compris
   * le premier message) : la modification ne concerne que cette discussion,
   * sans nouvelle réponse. En mode chat, les réponses se corrigent par la
   * régénération.
   */
  editMessage: (messageId: string, content: string) => void;
}

/**
 * Logique du chat d'une conversation : chargement du détail, envoi avec
 * streaming SSE, stop, et calcul du fil affiché via `pathToRoot` (logique
 * partagée avec le serveur). Les messages optimistes vivent dans `flat` ;
 * à la fin de chaque envoi on recharge le détail depuis le serveur.
 */
export function useChat({ conversationId, onSettled }: UseChatOptions): UseChatResult {
  const [flat, setFlat] = useState<MessageDTO[]>([]);
  const [leafId, setLeafId] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [character, setCharacter] = useState<CharacterDTO | null>(null);
  const [persona, setPersona] = useState<PersonaDTO | null>(null);
  const [personaId, setPersonaId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const streamingRef = useRef(false);
  const activeIdRef = useRef<string | null>(null);

  // (Re)charge le détail à chaque changement de conversation ; coupe un flux en cours.
  useEffect(() => {
    activeIdRef.current = conversationId;
    streamingRef.current = false;
    setStreaming(false);
    setSendError(null);
    // On vide l'affichage avant de charger : pas de messages obsolètes pendant le chargement.
    setFlat([]);
    setLeafId(null);
    setTitle(null);
    setCharacter(null);
    setPersona(null);
    setPersonaId(null);
    setLoadError(null);

    if (conversationId === null) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    api
      .getConversation(conversationId)
      .then((data) => {
        if (cancelled || activeIdRef.current !== conversationId) return;
        setFlat(data.messages);
        setLeafId(data.current_leaf_id);
        setTitle(data.conversation.title);
        setCharacter(data.character);
        setPersona(data.persona);
        setPersonaId(data.persona_id);
      })
      .catch((err: unknown) => {
        if (cancelled || activeIdRef.current !== conversationId) return;
        setFlat([]);
        setLeafId(null);
        setTitle(null);
        setCharacter(null);
        setPersona(null);
        setPersonaId(null);
        setLoadError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled && activeIdRef.current === conversationId) setLoading(false);
      });

    return () => {
      cancelled = true;
      // Changement de conversation ou démontage : on coupe la génération en cours.
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [conversationId]);

  // Recharge le détail : vérité du serveur (feuille, titre, statuts), en
  // ignorant les réponses devenues obsolètes (changement de conversation).
  // Renvoie les données fraîches (ou null si obsolètes / échec).
  const reload = useCallback(
    async (id: string): Promise<ConversationDetailDTO | null> => {
      try {
        const data = await api.getConversation(id);
        if (activeIdRef.current !== id) return null;
        setFlat(data.messages);
        setLeafId(data.current_leaf_id);
        setTitle(data.conversation.title);
        setCharacter(data.character);
        setPersona(data.persona);
        setPersonaId(data.persona_id);
        return data;
      } catch {
        // Échec de rechargement : on garde l'affichage local.
        return null;
      }
    },
    [],
  );

  /**
   * Pilote un tour de réponse assistant (envoi ou régénération) : garde
   * streaming, application des événements SSE, stop, puis rechargement.
   * `start` ouvre le flux approprié (même protocole pour les deux routes).
   */
  const runTurn = useCallback(
    (start: (options: StreamOptions) => Promise<void>): void => {
      const id = conversationId;
      if (id === null || streamingRef.current) return;
      streamingRef.current = true;
      setStreaming(true);
      setSendError(null);

      const abort = new AbortController();
      abortRef.current = abort;
      let assistantId: string | null = null;

      // Effets de bord à part (feuille, erreur) ; le fil est mis à jour par
      // `applySseEvent` (logique pure, testable).
      const handle = (event: SseEvent): void => {
        if (event.type === "error") setSendError(event.error);
        if (event.type === "assistant_start") {
          assistantId = event.message.id;
          setLeafId(event.message.id);
        }
        setFlat((current) => applySseEvent(current, event, assistantId));
      };

      start({ signal: abort.signal, onEvent: handle })
        .catch((err: unknown) => {
          if (isAbortError(err)) return; // stop : le texte déjà reçu reste affiché
          if (activeIdRef.current !== id) return;
          setSendError(errorMessage(err));
        })
        .finally(() => {
          abortRef.current = null;
          streamingRef.current = false;
          setStreaming(false);
          if (activeIdRef.current === id) void reload(id);
          onSettled();
        });
    },
    [conversationId, onSettled, reload],
  );

  /** Envoie un message ; `parentId` = parent du message édité (nouveau frère). */
  const send = useCallback(
    (content: string, parentId?: string | null, attachmentIds?: string[]): void => {
      const id = conversationId;
      if (id === null) return;
      // `null` est significatif : édition du message racine (frère de niveau racine).
      const body: SendMessageBody = parentId === undefined ? { content } : { content, parentId };
      if (attachmentIds !== undefined && attachmentIds.length > 0) {
        body.attachmentIds = attachmentIds;
      }
      runTurn((options) => sendMessageStream(id, body, options));
    },
    [conversationId, runTurn],
  );

  /** Régénère une réponse assistant : nouveau frère, même flux que l'envoi. */
  const regenerate = useCallback(
    (messageId: string): void => {
      runTurn((options) => regenerateMessageStream(messageId, options));
    },
    [runTurn],
  );

  /** Change de branche : la feuille devient la descendance du message visé. */
  const switchLeaf = useCallback(
    (messageId: string): void => {
      const id = conversationId;
      if (id === null || streamingRef.current) return;
      api
        .setLeaf(id, messageId)
        .then(() => reload(id))
        .catch((err: unknown) => {
          if (activeIdRef.current === id) setSendError(errorMessage(err));
        });
    },
    [conversationId, reload],
  );

  /**
   * Supprime un message et son sous-arbre ; le fil affiché suit le serveur.
   * Si le fil se termine alors sur un message utilisateur **sans réponse**
   * (réponse supprimée sans frère), on régénère sa réponse automatiquement —
   * un message de l'utilisateur ne doit jamais rester sans réponse.
   */
  const removeMessage = useCallback(
    (messageId: string): void => {
      const id = conversationId;
      if (id === null || streamingRef.current) return;
      api
        .deleteMessage(messageId)
        .then(async () => {
          const data = await reload(id);
          if (data === null) return; // conversation changée ou rechargement échoué
          const orphan = orphanUserMessage(data.messages, data.current_leaf_id);
          if (orphan === null) return;
          runTurn((options) => replyToMessageStream(orphan.id, options));
        })
        .catch((err: unknown) => {
          if (activeIdRef.current === id) setSendError(errorMessage(err));
        });
    },
    [conversationId, reload, runTurn],
  );

  const stop = useCallback((): void => {
    abortRef.current?.abort();
  }, []);

  const clearSendError = useCallback((): void => setSendError(null), []);
  const reportError = useCallback((message: string): void => setSendError(message), []);

  /**
   * Change le persona de la discussion RP (`PATCH /api/conversations/:id` avec
   * `personaId`, `null` = persona par défaut), puis recharge le détail pour que
   * l'avatar/bulles suivent le nouveau persona résolu.
   */
  const changePersona = useCallback(
    (personaId: string | null): void => {
      const id = conversationId;
      if (id === null) return;
      api
        .setConversationPersona(id, personaId)
        .then(() => reload(id))
        .catch((err: unknown) => {
          if (activeIdRef.current === id) setSendError(errorMessage(err));
        });
    },
    [conversationId, reload],
  );

  /**
   * Édite en place un message de l'assistant d'une **discussion RP** (y compris
   * le premier message) : `PATCH /api/messages/:id`, sans nouvelle réponse du
   * modèle — la modification ne concerne que cette discussion. Puis
   * rechargement + rafraîchissement des listes (la discussion remonte dans
   * l'historique).
   */
  const editMessage = useCallback(
    (messageId: string, content: string): void => {
      const id = conversationId;
      if (id === null) return;
      api
        .updateMessageContent(messageId, content)
        .then(async () => {
          await reload(id);
          onSettled();
        })
        .catch((err: unknown) => {
          if (activeIdRef.current === id) setSendError(errorMessage(err));
        });
    },
    [conversationId, reload, onSettled],
  );

  // Fil affiché : chemin de la feuille courante jusqu'à la racine (logique pure).
  const thread = useMemo(() => threadOf(flat, leafId), [flat, leafId]);

  return {
    thread,
    flat,
    title,
    character,
    persona,
    personaId,
    leafId,
    streaming,
    loadError,
    loading,
    sendError,
    send,
    reportError,
    stop,
    clearSendError,
    switchLeaf,
    regenerate,
    removeMessage,
    changePersona,
    editMessage,
  };
}