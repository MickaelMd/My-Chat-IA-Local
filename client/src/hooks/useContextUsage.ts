import { useCallback, useEffect, useState } from "react";
import type { ContextUsage } from "@chat-local/shared";
import { api } from "../api";

interface UseContextUsageResult {
  /** Occupation estimée du contexte (`null` = pas encore chargé ou sans conversation). */
  usage: ContextUsage | null;
  /** Recharge l'usage (après un message, un changement de branche…). */
  refresh: () => Promise<void>;
}

/**
 * Jauge de contexte : tokens estimés du contexte envoyé au modèle pour la
 * conversation courante (`GET /api/conversations/:id/context`). Rechargée à
 * chaque changement de conversation et à la demande (`refresh`, appelée après
 * une réponse terminée). Une erreur de requête laisse la jauge vide — elle est
 * informative, jamais bloquante.
 */
export function useContextUsage(conversationId: string | null): UseContextUsageResult {
  const [usage, setUsage] = useState<ContextUsage | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    if (conversationId === null) {
      setUsage(null);
      return;
    }
    try {
      setUsage(await api.getContextUsage(conversationId));
    } catch {
      // Jauge informative : en cas d'échec, on garde la valeur précédente.
    }
  }, [conversationId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { usage, refresh };
}