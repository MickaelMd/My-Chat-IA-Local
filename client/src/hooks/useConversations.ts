import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversationDTO } from "@chat-local/shared";
import { api, RequestError } from "../api";

interface UseConversationsResult {
  conversations: ConversationDTO[];
  loading: boolean;
  error: string | null;
  /** Terme de recherche appliqué à la liste ("" = pas de recherche). */
  query: string;
  /** Change le terme de recherche (rechargement débounçé ~250 ms). */
  setQuery: (query: string) => void;
  /** Recharge la liste depuis le serveur (ex. après un titre automatique). */
  refresh: () => Promise<void>;
  /** Crée une conversation et renvoie son identifiant. */
  create: () => Promise<string | null>;
  /** Renomme une conversation ; renvoie un message d'erreur français sinon `null`. */
  rename: (id: string, title: string) => Promise<string | null>;
  /** Supprime une conversation ; renvoie un message d'erreur français sinon `null`. */
  remove: (id: string) => Promise<string | null>;
}

function errorMessage(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Connexion au serveur impossible. Réessayez.";
}

/**
 * Liste des conversations de l'utilisateur connecté + mutations (créer,
 * renommer, supprimer) et recherche serveur (titre + contenu des messages)
 * via `GET /api/conversations?q=`.
 */
export function useConversations(): UseConversationsResult {
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  // Terme réellement appliqué à la dernière requête (pour `refresh`).
  const appliedQuery = useRef("");

  // Débounce du terme de recherche : une requête ~250 ms après la dernière frappe.
  useEffect(() => {
    const timer = setTimeout(() => {
      appliedQuery.current = query;
      setDebouncedQuery(query);
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const list = await api.listConversations(
        appliedQuery.current.length > 0 ? appliedQuery.current : undefined,
      );
      setConversations(list);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  // (Re)charge la liste au démarrage et à chaque changement de terme débounçé.
  useEffect(() => {
    void refresh();
  }, [debouncedQuery, refresh]);

  const create = useCallback(async (): Promise<string | null> => {
    try {
      const conversation = await api.createConversation();
      setConversations((current) => [conversation, ...current]);
      return conversation.id;
    } catch (err) {
      setError(errorMessage(err));
      return null;
    }
  }, []);

  const rename = useCallback(
    async (id: string, title: string): Promise<string | null> => {
      try {
        const updated = await api.renameConversation(id, title);
        setConversations((current) =>
          current.map((item) => (item.id === id ? updated : item)),
        );
        return null;
      } catch (err) {
        return errorMessage(err);
      }
    },
    [],
  );

  const remove = useCallback(async (id: string): Promise<string | null> => {
    try {
      await api.deleteConversation(id);
      setConversations((current) => current.filter((item) => item.id !== id));
      return null;
    } catch (err) {
      return errorMessage(err);
    }
  }, []);

  return {
    conversations,
    loading,
    error,
    query,
    setQuery,
    refresh,
    create,
    rename,
    remove,
  };
}