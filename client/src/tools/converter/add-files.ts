/**
 * Validation et dédoublonnage à l'ajout d'images (phase 14).
 *
 * Limites du cahier des charges : **50 fichiers par lot**, **25 Mo par
 * fichier**, types image uniquement. Le refus est **par fichier** : les
 * autres passent. Un doublon (même nom et même taille qu'un fichier déjà
 * présent) est ignoré en silence.
 */

/** Nombre maximum de fichiers dans le lot. */
export const MAX_FILES_PER_BATCH = 50;

/** Taille maximale par fichier : 25 Mo (borne du serveur). */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Extensions image acceptées quand le navigateur ne donne pas de type. */
const IMAGE_EXTENSION = /\.(png|jpe?g|webp|avif|gif|tiff?|bmp|ico|svg|heic|heif)$/i;

/** Le fichier est-il une image (type MIME ou extension connue) ? */
export function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  return IMAGE_EXTENSION.test(file.name);
}

/** Fichier refusé à l'ajout, avec la raison en français. */
export interface RejectedFile {
  name: string;
  reason: string;
}

export interface AddValidation {
  accepted: File[];
  rejected: RejectedFile[];
}

/** Clé de dédoublonnage : nom + taille. */
export function fileKey(file: File): string {
  return `${file.name}:${file.size}`;
}

/**
 * Valide des fichiers entrants (collage, dépôt, sélecteur) : type image,
 * 25 Mo maximum, 50 fichiers maximum dans le lot (les excédents sont
 * refusés, un par un), doublons ignorés.
 */
export function validateIncoming(
  incoming: readonly File[],
  currentCount: number,
  existingKeys: ReadonlySet<string>,
): AddValidation {
  const accepted: File[] = [];
  const rejected: RejectedFile[] = [];
  const acceptedKeys = new Set(existingKeys);
  let slots = MAX_FILES_PER_BATCH - currentCount;

  for (const file of incoming) {
    if (!isImageFile(file)) {
      rejected.push({ name: file.name, reason: "ce n'est pas une image" });
      continue;
    }
    if (file.size > MAX_FILE_BYTES) {
      rejected.push({ name: file.name, reason: "trop volumineux (25 Mo maximum)" });
      continue;
    }
    const key = fileKey(file);
    if (acceptedKeys.has(key)) continue; // doublon déjà dans le lot
    if (slots <= 0) {
      rejected.push({ name: file.name, reason: "limite de 50 fichiers atteinte" });
      continue;
    }
    accepted.push(file);
    acceptedKeys.add(key);
    slots -= 1;
  }
  return { accepted, rejected };
}

/**
 * Regroupe des refus en messages français pour la bannière :
 * « 2 fichiers refusés : photo.png (trop volumineux…), notes.txt (ce
 * n'est pas une image). »
 */
export function rejectionMessage(rejected: readonly RejectedFile[]): string {
  const count = rejected.length;
  const details = rejected.map((item) => `${item.name} (${item.reason})`).join(", ");
  return count === 1
    ? `1 fichier refusé : ${details}.`
    : `${count} fichiers refusés : ${details}.`;
}