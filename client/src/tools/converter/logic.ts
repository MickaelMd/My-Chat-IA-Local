/**
 * Logique pure du convertisseur d'image (phase 14) : réglages, options
 * envoyées au serveur, signatures (détection « à reconvertir »), noms de
 * sortie sans doublons et variations de poids. Testable sans DOM.
 */

import type { ConvertOptions, ImageOutputFormat } from "@chat-local/shared";

/**
 * Identifiant unique pour les lignes du lot. `crypto.randomUUID` n'existe
 * que dans les **contextes sécurisés** (HTTPS ou localhost) : sur un accès
 * HTTP via l'IP du réseau local il faut un repli (`getRandomValues`, puis
 * `Math.random` en dernier recours).
 */
export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Les 8 formats de sortie, dans l'ordre du sélecteur. */
export const OUTPUT_FORMATS: readonly ImageOutputFormat[] = [
  "jpeg",
  "png",
  "webp",
  "avif",
  "gif",
  "tiff",
  "bmp",
  "ico",
];

/** Extension du fichier de sortie par format. */
export const FORMAT_EXTENSIONS: Record<ImageOutputFormat, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  avif: "avif",
  gif: "gif",
  tiff: "tiff",
  bmp: "bmp",
  ico: "ico",
};

/** Formats avec un réglage de qualité (JPEG/WebP/AVIF) ou de compression (PNG). */
const QUALITY_FORMATS: ReadonlySet<ImageOutputFormat> = new Set([
  "jpeg",
  "webp",
  "avif",
  "png",
]);

/** Formats acceptant le mode sans perte (WebP, AVIF). */
const LOSSLESS_FORMATS: ReadonlySet<ImageOutputFormat> = new Set(["webp", "avif"]);

/** Le curseur de qualité/compression s'applique à ce format ? */
export function hasQualityControl(format: ImageOutputFormat): boolean {
  return QUALITY_FORMATS.has(format);
}

/** Le mode sans perte est proposé pour ce format ? */
export function hasLosslessControl(format: ImageOutputFormat): boolean {
  return LOSSLESS_FORMATS.has(format);
}

/** Libellé du curseur : « niveau de compression » pour PNG, « qualité » sinon. */
export function qualityLabel(format: ImageOutputFormat): string {
  return format === "png" ? "niveau de compression" : "qualité";
}

/** Réglages du lot (panneau unique) ; `null` = pas de borne. */
export interface ConverterSettings {
  format: ImageOutputFormat;
  quality: number;
  lossless: boolean;
  maxWidth: number | null;
  maxHeight: number | null;
  stripMetadata: boolean;
  background: string;
}

export const DEFAULT_SETTINGS: ConverterSettings = {
  format: "jpeg",
  quality: 90,
  lossless: false,
  maxWidth: null,
  maxHeight: null,
  stripMetadata: true,
  background: "#ffffff",
};

/** Options envoyées au serveur : réglages du lot + format propre au fichier. */
export function resolveOptions(
  settings: ConverterSettings,
  formatOverride: ImageOutputFormat | null,
): ConvertOptions {
  const format = formatOverride ?? settings.format;
  return {
    format,
    quality: settings.quality,
    lossless: settings.lossless && LOSSLESS_FORMATS.has(format),
    ...(settings.maxWidth !== null ? { maxWidth: settings.maxWidth } : {}),
    ...(settings.maxHeight !== null ? { maxHeight: settings.maxHeight } : {}),
    stripMetadata: settings.stripMetadata,
    background: settings.background,
  };
}

/** Signature stable des options (détection « à reconvertir » et cache d'estimation). */
export function optionsSignature(options: ConvertOptions): string {
  return JSON.stringify(options);
}

/** Éléments d'une ligne enough pour la règle de marquage « à reconvertir ». */
export interface ReconvertCheck {
  status: string;
  convertedSignature: string | null;
}

/**
 * Une ligne convertie devient « à reconvertir » dès que les options
 * resolues diffèrent de celles de la dernière conversion (réglage ou format
 * du fichier changé depuis).
 */
export function needsReconversion(file: ReconvertCheck, signature: string): boolean {
  return file.status === "converted" && file.convertedSignature !== signature;
}

/** Variation de poids : « −12 % », « +5 % » ou « ±0 % ». */
export function formatDelta(originalBytes: number, newBytes: number): string {
  if (originalBytes <= 0) return "";
  const percent = Math.round(((newBytes - originalBytes) / originalBytes) * 100);
  if (percent === 0) return "±0 %";
  return percent < 0 ? `−${Math.abs(percent)} %` : `+${percent} %`;
}

/** Poids lisible : « 1 024 o », « 12,3 Ko », « 1,5 Mo » (séparateur français). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

/**
 * Nom de sortie : nom d'origine sans son extension + nouvelle extension,
 * sans doublon dans le lot (`photo.png` → `photo.jpg` ; deux `photo.png` →
 * `photo-2.jpg`, puis `photo-3.jpg`…). `taken` contient les noms déjà
 * réservés (en minuscules).
 */
export function uniqueOutputName(
  fileName: string,
  format: ImageOutputFormat,
  taken: ReadonlySet<string>,
): string {
  const extension = FORMAT_EXTENSIONS[format];
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  let candidate = `${base}.${extension}`;
  let counter = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${base}-${counter}.${extension}`;
    counter += 1;
  }
  return candidate;
}