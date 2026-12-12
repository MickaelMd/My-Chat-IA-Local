/**
 * Formats du convertisseur d'image (phase 13) : détection du format d'entrée
 * par octets magiques (la déclaration du navigateur n'est jamais fait), et
 * matrice des formats de sortie (mime + extension).
 */

/** Formats d'image acceptés en entrée. */
export type InputFormat =
  | "jpeg"
  | "png"
  | "webp"
  | "avif"
  | "gif"
  | "tiff"
  | "bmp"
  | "ico"
  | "svg"
  | "heic";

/** Marqueurs d'un fichier PNG (signature complète). */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Grandes marques ISO-BMFF du conteneur HEIF/AVIF. */
const AVIF_BRANDS = new Set(["avif", "avis"]);
const HEIC_BRANDS = new Set([
  "heic",
  "heix",
  "heim",
  "heis",
  "hevc",
  "hevx",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);

function startsWith(bytes: Buffer, signature: Buffer, offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return bytes.subarray(offset, offset + signature.length).equals(signature);
}

/** Marque ISO-BMFF aux octets 4–8 (`ftyp`). */
function isIsoBmff(bytes: Buffer): boolean {
  return startsWith(bytes, Buffer.from("ftyp"), 4);
}

/** Détecte le format d'une image ; `null` si non reconnu (erreur 415). */
export function sniffInputFormat(bytes: Buffer): InputFormat | null {
  if (bytes.length < 12) return sniffShortFormats(bytes);

  if (startsWith(bytes, Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
  if (startsWith(bytes, PNG_SIGNATURE)) return "png";
  if (startsWith(bytes, Buffer.from("GIF87a")) || startsWith(bytes, Buffer.from("GIF89a"))) {
    return "gif";
  }
  if (startsWith(bytes, Buffer.from("BM"))) return "bmp";
  // ICO : reserved = 0, type = 1 (icône) ou 2 (curseur), en LE.
  if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) return "ico";
  if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 2 && bytes[3] === 0) return "ico";
  // WEBP : « RIFF » .... « WEBP ».
  if (startsWith(bytes, Buffer.from("RIFF")) && startsWith(bytes, Buffer.from("WEBP"), 8)) {
    return "webp";
  }
  // TIFF : « II*\0 » (little endian) ou « MM\0* » (big endian).
  if (
    (startsWith(bytes, Buffer.from([0x49, 0x49, 0x2a, 0x00])) ||
      startsWith(bytes, Buffer.from([0x4d, 0x4d, 0x00, 0x2a])))
  ) {
    return "tiff";
  }
  // AVIF / HEIC : conteneur ISO-BMFF, marque aux octets 8–12.
  if (isIsoBmff(bytes)) {
    const brand = bytes.subarray(8, 12).toString("ascii").toLowerCase();
    if (AVIF_BRANDS.has(brand)) return "avif";
    if (HEIC_BRANDS.has(brand)) return "heic";
  }
  return sniffTextualFormats(bytes);
}

/** Formats courts ou textuels à part : SVG et fichiers trop petits. */
function sniffShortFormats(bytes: Buffer): InputFormat | null {
  if (startsWith(bytes, PNG_SIGNATURE)) return "png";
  if (startsWith(bytes, Buffer.from("BM")) && bytes.length >= 2) return "bmp";
  if (bytes.length >= 6) {
    if (startsWith(bytes, Buffer.from("GIF87a")) || startsWith(bytes, Buffer.from("GIF89a"))) {
      return "gif";
    }
  }
  return sniffTextualFormats(bytes);
}

/** SVG : texte commençant par « <?xml » ou « <svg » (espaces/BOM ignorés). */
function sniffTextualFormats(bytes: Buffer): InputFormat | null {
  const head = bytes
    .subarray(0, 256)
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (head.startsWith("<?xml") || head.startsWith("<svg")) return "svg";
  return null;
}

/** Informations de sortie d'un format : mime et extension. */
export interface OutputFormatInfo {
  mime: string;
  extension: string;
}

/** Matrice des formats de sortie pris en charge. */
export const OUTPUT_FORMATS: Record<string, OutputFormatInfo> = {
  jpeg: { mime: "image/jpeg", extension: "jpg" },
  png: { mime: "image/png", extension: "png" },
  webp: { mime: "image/webp", extension: "webp" },
  avif: { mime: "image/avif", extension: "avif" },
  gif: { mime: "image/gif", extension: "gif" },
  tiff: { mime: "image/tiff", extension: "tiff" },
  bmp: { mime: "image/bmp", extension: "bmp" },
  ico: { mime: "image/x-icon", extension: "ico" },
};

/** Formats de sortie sans transparence : aplatissement sur fond coloré. */
export const OPAQUE_OUTPUT_FORMATS = new Set(["jpeg", "bmp"]);

/** Formats dont la qualité se règle (JPEG, WebP, AVIF, PNG). */
export const QUALITY_OUTPUT_FORMATS = new Set(["jpeg", "webp", "avif", "png"]);

/** Formats prenant en charge le mode sans perte (WebP, AVIF). */
export const LOSSLESS_OUTPUT_FORMATS = new Set(["webp", "avif"]);

/** Message français pour un format d'entrée non reconnu. */
export const UNSUPPORTED_INPUT_MESSAGE =
  "Format d'image non pris en charge. Formats acceptés : JPEG, PNG, WebP, AVIF, GIF, TIFF, BMP, ICO, SVG, HEIC/HEIF.";