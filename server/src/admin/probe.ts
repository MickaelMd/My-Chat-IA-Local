/**
 * Sonde d'un serveur de modèles compatible OpenAI (`GET {baseUrl}/models`),
 * utilisée par « tester la connexion » et « détecter les modèles » de la page
 * admin (phase 12). Les deux types de profil (llama.cpp, Ollama) parlent cette
 * API ; la clé éventuelle voyage en en-tête `Authorization: Bearer` et n'est
 * jamais loguée ni renvoyée au client.
 */

export type ProbeOutcome =
  | { ok: true; models: string[] }
  | { ok: false; error: string };

/** Délai maximum par défaut (ms) : le bouton « tester » annonce ~5 s. */
export const PROBE_TIMEOUT_MS = 5_000;

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

/**
 * Interroge `{baseUrl}/models` et renvoie les identifiants de modèles détectés.
 * Ne jette jamais : chaque panne devient un message d'erreur français lisible.
 */
export async function probeModels(
  baseUrl: string,
  apiKey: string | undefined,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<ProbeOutcome> {
  const headers: Record<string, string> = {};
  if (apiKey !== undefined && apiKey !== "") {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  let reply: Response;
  try {
    reply = await fetch(`${baseUrl}/models`, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (isTimeout(error)) {
      return { ok: false, error: "Délai dépassé : le serveur ne répond pas." };
    }
    return {
      ok: false,
      error: "Connexion impossible. Vérifiez l'URL et que le serveur est démarré.",
    };
  }

  if (!reply.ok) {
    return { ok: false, error: `Réponse inattendue du serveur (HTTP ${reply.status}).` };
  }

  let body: unknown;
  try {
    body = await reply.json();
  } catch {
    return { ok: false, error: "Réponse illisible : le serveur n'a pas renvoyé du JSON." };
  }

  const data = (body as { data?: unknown }).data;
  if (!Array.isArray(data)) {
    return { ok: false, error: "Réponse inattendue : liste de modèles absente." };
  }
  const models = data
    .map((entry) => (entry as { id?: unknown }).id)
    .filter((id): id is string => typeof id === "string" && id !== "");
  return { ok: true, models };
}