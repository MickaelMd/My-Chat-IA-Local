/**
 * Décodage des images ajoutées (phases 16 → 17) : `createImageBitmap` lit
 * tout ce que le navigateur comprend (JPEG, PNG, WebP, AVIF, GIF, BMP,
 * SVG…). Un format illisible (HEIC par exemple) renvoie un refus → message
 * clair par fichier, sans bloquer les autres. **Aucun envoi réseau** : tout
 * se passe dans le navigateur.
 */

import { newId } from "../converter/logic";
import { validateIncoming } from "../converter/add-files";
import type { PdfImage } from "./types";

/** Dimensions natives d'une image décodable, sinon `null`. */
export interface DecodedSize {
  width: number;
  height: number;
}

/** Décode un fichier pour lire ses dimensions ; `null` si illisible. */
export async function decodeImageSize(file: File): Promise<DecodedSize | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    if (size.width === 0 || size.height === 0) return null;
    return size;
  } catch {
    return null;
  }
}

/**
 * Charge une image depuis son URL de prévisualisation (élément `<img>`,
 * méthode la plus large pour les canvas — certains navigateurs refusent
 * `createImageBitmap` sur les SVG via fetch). `null` si échec.
 */
export function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = (): void => resolve(image);
    image.onerror = (): void => resolve(null);
    image.src = url;
  });
}

/** Résultat du décodage d'un lot : images lisibles + raisons de refus. */
export interface DecodedFiles {
  images: PdfImage[];
  /** Un message français par fichier refusé. */
  failures: string[];
}

/**
 * Valide puis décode un lot de fichiers (collage, dépôt, sélecteur) : une
 * `PdfImage` par fichier lisible, avec un placement initial (mode « ajuster »,
 * centré, proportions verrouillées). Chaque refus est signalé sans bloquer
 * les autres fichiers du lot.
 */
export async function decodeFiles(
  files: readonly File[],
): Promise<DecodedFiles> {
  const validation = validateIncoming(files, 0, new Set());
  const failures: string[] = validation.rejected.map(
    (item) => `${item.name} (${item.reason})`,
  );
  const images: PdfImage[] = [];

  for (const file of validation.accepted) {
    const size = await decodeImageSize(file);
    if (size === null) {
      failures.push(`${file.name} (format illisible par le navigateur)`);
      continue;
    }
    images.push({
      id: newId(),
      file,
      previewUrl: URL.createObjectURL(file),
      sourceWidth: size.width,
      sourceHeight: size.height,
      lockAspect: true,
      placement: {
        sourceWidth: size.width,
        sourceHeight: size.height,
        fitMode: "fit",
        customWidth: null,
        customHeight: null,
        offsetX: 0,
        offsetY: 0,
        rotation: 0,
      },
    });
  }
  return { images, failures };
}