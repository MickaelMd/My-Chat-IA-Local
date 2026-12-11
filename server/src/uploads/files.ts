import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Taille maximale d'une image : 10 Mo (critère d'acceptation de la phase 06). */
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

/** Formats acceptés : mime → extension du fichier sur disque. */
export const ALLOWED_MIMES: Readonly<Record<string, string>> = Object.freeze({
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
});

/** Message d'erreur français pour un type de fichier non autorisé. */
export const UNSUPPORTED_TYPE_ERROR =
  "Type de fichier non autorisé. Formats acceptés : PNG, JPEG, WebP.";

/** Message d'erreur français pour un fichier trop volumineux. */
export const TOO_LARGE_ERROR = "Fichier trop volumineux. Taille maximale : 10 Mo.";

/** Extension du fichier à enregistrer selon le mime ; `null` si non autorisé. */
export function extensionForMime(mime: string): string | null {
  return Object.hasOwn(ALLOWED_MIMES, mime) ? ALLOWED_MIMES[mime] : null;
}

/** Nom de fichier aléatoire sur disque : `<uuid><extension>` (jamais le nom client). */
export function randomFileName(extension: string): string {
  return `${randomUUID()}${extension}`;
}

/** Chemin absolu d'un fichier d'upload dans `DATA_DIR/uploads`. */
export function uploadPath(dataDir: string, fileName: string): string {
  return path.join(dataDir, "uploads", fileName);
}

/**
 * Supprime des fichiers d'images sur disque (suppression d'un message ou
 * d'une conversation). Les fichiers déjà absents ou inaccessible sont ignorés :
 * la ligne en base part de toute façon en cascade SQLite.
 */
export function deleteUploadFiles(filePaths: string[]): void {
  for (const filePath of filePaths) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Ignoré : le fichier n'existe plus.
    }
  }
}