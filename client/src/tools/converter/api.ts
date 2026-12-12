/**
 * Appels au convertisseur d'image (phase 14) : `estimate` et `convert`,
 * en multipart (`file` + champ `options` JSON), **une requête = un fichier**.
 *
 * Confidentialité côté client : le fichier et le résultat restent en mémoire ;
 * rien n'est écrit, rien ne se télécharge tout seul.
 */

import type { ConvertOptions, EstimateResponse } from "@chat-local/shared";
import { RequestError } from "../../api";

/** Extrait l'erreur française d'une réponse non OK. */
async function errorFrom(response: Response): Promise<RequestError> {
  let message = "Une erreur est survenue. Réessayez.";
  try {
    const data: unknown = await response.json();
    if (typeof data === "object" && data !== null && "error" in data) {
      const { error } = data as { error: unknown };
      if (typeof error === "string") message = error;
    }
  } catch {
    // Corps vide : message par défaut.
  }
  return new RequestError(response.status, message);
}

/** POST multipart vers l'une des deux routes du convertisseur. */
async function converterRequest(
  kind: "estimate" | "convert",
  file: File,
  options: ConvertOptions,
): Promise<Response> {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("options", JSON.stringify(options));
  return fetch(`/api/tools/image-converter/${kind}`, { method: "POST", body: form });
}

/** Poids estimé de la conversion (octets) ; lève une `RequestError`. */
export async function estimateImage(
  file: File,
  options: ConvertOptions,
): Promise<number> {
  const response = await converterRequest("estimate", file, options);
  if (!response.ok) throw await errorFrom(response);
  const data = (await response.json()) as EstimateResponse;
  return data.bytes;
}

/** Image convertie en Blob (mémoire uniquement) ; lève une `RequestError`. */
export async function convertImage(file: File, options: ConvertOptions): Promise<Blob> {
  const response = await converterRequest("convert", file, options);
  if (!response.ok) throw await errorFrom(response);
  return response.blob();
}