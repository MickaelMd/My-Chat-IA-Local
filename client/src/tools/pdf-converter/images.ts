/**
 * Décodage des images ajoutées (phase 16) : `createImageBitmap` lit tout ce
 * que le navigateur comprend (JPEG, PNG, WebP, AVIF, GIF, BMP, SVG…). Un
 * format illisible (HEIC par exemple) renvoie `null` → message clair par
 * fichier, sans bloquer les autres. **Aucun envoi réseau** : tout se passe
 * dans le navigateur.
 */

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