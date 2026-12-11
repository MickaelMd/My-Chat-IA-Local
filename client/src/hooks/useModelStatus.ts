import { useEffect, useState } from "react";
import { api } from "../api";

/** Intervalle de vérification du modèle (ms). */
const POLL_MS = 20_000;

/**
 * Statut du modèle pour l'indicateur « modèle/ » de la barre latérale :
 * `null` pendant la première vérification, puis `true` / `false`. Le serveur
 * interroge `{LLM_BASE_URL}/models` (le navigateur ne parle jamais directement
 * au modèle) ; une erreur de requête vaut « hors ligne ».
 */
export function useModelStatus(): boolean | null {
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = (): void => {
      api
        .getModelStatus()
        .then((status) => {
          if (!cancelled) setOnline(status.online);
        })
        .catch(() => {
          if (!cancelled) setOnline(false);
        });
    };
    check();
    const timer = window.setInterval(check, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return online;
}