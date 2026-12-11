import { useCallback, useEffect, useState } from "react";
import type { CharacterDTO } from "@chat-local/shared";
import { api, RequestError } from "../api";

function errorMessage(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Connexion au serveur impossible. Réessayez.";
}

interface UseCharactersResult {
  characters: CharacterDTO[];
  loading: boolean;
  error: string | null;
  /** Recharge la liste depuis le serveur (après création, modification, suppression). */
  refresh: () => Promise<void>;
}

/** Liste des personnages de role play de l'utilisateur connecté. */
export function useCharacters(): UseCharactersResult {
  const [characters, setCharacters] = useState<CharacterDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const list = await api.listCharacters();
      setCharacters(list);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { characters, loading, error, refresh };
}