/** Types et utilitaires du convertisseur d'image (phase 14). */

import type { ImageOutputFormat } from "@chat-local/shared";
import { RequestError } from "../../api";

/** Statut d'une ligne ; le marquage « à reconvertir » est dérivé. */
export type ConverterFileStatus = "waiting" | "converting" | "done" | "error";

/** Une ligne du lot : fichier, prévisualisation, estimation, résultat. */
export interface ConverterFile {
  id: string;
  file: File;
  /** URL de prévisualisation (révoquée au retrait). */
  previewUrl: string;
  width: number | null;
  height: number | null;
  /** Format forcé pour cette ligne (`null` = choix du lot). */
  formatOverride: ImageOutputFormat | null;
  status: ConverterFileStatus;
  estimating: boolean;
  estimatedBytes: number | null;
  estimatedSignature: string | null;
  resultBlob: Blob | null;
  resultBytes: number | null;
  outputName: string | null;
  convertedSignature: string | null;
  error: string | null;
}

/** Message français d'une erreur de conversion (jamais le nom du fichier). */
export function errorMessage(error: unknown): string {
  if (error instanceof RequestError) return error.message;
  return "Une erreur est survenue. Réessayez.";
}