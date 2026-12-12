/**
 * Déclarations de types locales pour les dépendances sans types embarqués
 * (`bmp-js`, `heic-convert`). Pas de paquet `@types` : ces deux bibliothèques
 * sont stables et leur API est minimale.
 */

declare module "bmp-js" {
  /** Résultat du décodage : pixels **ABGR** (octet 0 = alpha, 1 = bleu,
   * 2 = vert, 3 = rouge). `bitPP < 32` : alpha toujours à 0. */
  interface BmpDecodeResult {
    data: Buffer;
    width: number;
    height: number;
    /** Profondeur en bits par pixel (1, 4, 8, 15, 16, 24 ou 32). */
    bitPP: number;
  }

  export function decode(buffer: Buffer): BmpDecodeResult;

  /** Encode en BMP **24 bits** (sans alpha) ; `data` attendu en ABGR comme
   *  en sortie de `decode` (l'octet alpha, premier, est ignoré). */
  export function encode(img: {
    data: Buffer;
    width: number;
    height: number;
  }): { data: Buffer; width: number; height: number };
}

declare module "heic-convert" {
  interface HeicConvertOptions {
    buffer: Buffer;
    /** Format de sortie : `PNG` (préserve la transparence) ou `JPEG`. */
    format: "PNG" | "JPEG";
    /** Qualité JPEG (0–1), ignorée pour `PNG`. */
    quality?: number;
  }

  /** Décode une image HEIC/HEIF (libheif WASM) en PNG ou JPEG en mémoire. */
  const heicConvert: (options: HeicConvertOptions) => Promise<Buffer>;
  export default heicConvert;
}