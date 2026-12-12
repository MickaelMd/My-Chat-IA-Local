/**
 * Réglages par défaut et préréglages du convertisseur images → PDF
 * (phase 16). Le type `PdfDocumentSettings` vient de `@chat-local/shared`.
 */

import type {
  ImageFitMode,
  PdfDocumentSettings,
  PdfMargins,
  PdfPageSize,
} from "@chat-local/shared";

/** Réglages initiaux : A4 portrait, marges 10 mm, pixels d'origine. */
export const DEFAULT_PDF_SETTINGS: PdfDocumentSettings = {
  pageSize: "a4",
  orientation: "auto",
  margins: { top: 10, right: 10, bottom: 10, left: 10 },
  backgroundColor: "#ffffff",
  maxResolution: "original",
  jpegQuality: 85,
  fileName: "document",
};

/** Libellés des formats de page. */
export const PAGE_SIZE_LABELS: Readonly<Record<PdfPageSize, string>> = {
  a3: "A3",
  a4: "A4",
  a5: "A5",
  letter: "Letter",
  legal: "Legal",
  image: "taille de l'image",
};

/** Libellés des orientations. */
export const ORIENTATION_LABELS: Readonly<
  Record<PdfDocumentSettings["orientation"], string>
> = {
  portrait: "portrait",
  landscape: "paysage",
  auto: "automatique",
};

/** Libellés des modes de taille d'image. */
export const FIT_MODE_LABELS: Readonly<Record<ImageFitMode, string>> = {
  fit: "ajuster",
  fill: "remplir",
  actual: "réelle",
  custom: "personnalisée",
};

/** Préréglages de marges (mm, les quatre côtés). */
export const MARGIN_PRESETS: ReadonlyArray<{ label: string; mm: number }> = [
  { label: "aucune", mm: 0 },
  { label: "étroite", mm: 5 },
  { label: "normale", mm: 10 },
  { label: "large", mm: 20 },
];

/** Options de résolution maximale (dpi ou originale). */
export const RESOLUTION_OPTIONS: ReadonlyArray<{
  label: string;
  value: PdfDocumentSettings["maxResolution"];
}> = [
  { label: "originale", value: "original" },
  { label: "72 dpi", value: 72 },
  { label: "150 dpi", value: 150 },
  { label: "300 dpi", value: 300 },
];

/**
 * Préréglages « alléger le PDF » (comme le panneau qualité du convertisseur
 * d'images) : résolution + qualité JPEG en un clic.
 */
export interface LightenPreset {
  id: "impression" | "equilibre" | "allege";
  label: string;
  dpi: 300 | 150 | 72;
  quality: number;
}

export const LIGHTEN_PRESETS: readonly LightenPreset[] = [
  { id: "impression", label: "impression", dpi: 300, quality: 90 },
  { id: "equilibre", label: "équilibré", dpi: 150, quality: 80 },
  { id: "allege", label: "allégé", dpi: 72, quality: 60 },
];

/** Marges symétriques en mm. */
export function uniformMargins(mm: number): PdfMargins {
  return { top: mm, right: mm, bottom: mm, left: mm };
}