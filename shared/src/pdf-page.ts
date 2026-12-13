/**
 * Page et réglages du document PDF (phases 16 → 17) : formats, orientations,
 * marges, résolution maximale et résolution de la taille de page. La mise en
 * page des images (`computeImageLayout`) vit dans `./pdf-layout` ; les deux
 * modules servent l'aperçu **et** le PDF final (aperçu = PDF).
 *
 * Unités : tout en **points PDF** (1 pt = 1/72 pouce, unité native de
 * pdf-lib) ; les marges sont saisies en millimètres et converties ici.
 * Pixels → points à 96 dpi (convention navigateur) pour « taille réelle »
 * et le format « taille de l'image ».
 */

import type { ImagePlacement } from "./pdf-layout.js";

/** Format de page : formats standards ou « taille de l'image ». */
export type PdfPageSize = "a3" | "a4" | "a5" | "letter" | "legal" | "image";

/** Orientation de page ; « auto » suit le ratio de chaque image. */
export type PdfOrientation = "portrait" | "landscape" | "auto";

/** Résolution maximale de rééchantillonnage (dpi) ou pixels d'origine. */
export type PdfMaxResolution = 72 | 150 | 300 | "original";

/** Marges de page en millimètres. */
export interface PdfMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Réglages du document PDF (tout l'état « document », hors images). */
export interface PdfDocumentSettings {
  pageSize: PdfPageSize;
  orientation: PdfOrientation;
  /** Marges en mm. */
  margins: PdfMargins;
  /** Couleur de fond de page (« #rrggbb »). */
  backgroundColor: string;
  /** Résolution maximale (dpi) ; « original » = pas de rééchantillonnage. */
  maxResolution: PdfMaxResolution;
  /** Qualité JPEG du réencodage (1–100). */
  jpegQuality: number;
  /** Nom du fichier (sans l'extension, ajoutée au téléchargement). */
  fileName: string;
}

/** Dimensions d'une page en points. */
export interface PageSizePt {
  width: number;
  height: number;
}

/** Formats de page standards, en points, orientation portrait. */
export const PDF_PAGE_SIZES: Readonly<
  Record<Exclude<PdfPageSize, "image">, PageSizePt>
> = {
  a3: { width: 841.89, height: 1190.55 },
  a4: { width: 595.28, height: 841.89 },
  a5: { width: 419.53, height: 595.28 },
  letter: { width: 612, height: 792 },
  legal: { width: 612, height: 1008 },
};

/** Millimètres → points PDF. */
export const MM_TO_PT = 72 / 25.4;

/** Pixels → points PDF à 96 dpi (« taille réelle », « taille de l'image »). */
export const PX_TO_PT = 72 / 96;

/** Page par défaut (points) quand le format est « taille de l'image » sans image. */
export const DEFAULT_PAGE: PageSizePt = PDF_PAGE_SIZES.a4;

/**
 * Boîte englobante axis-aligned d'un rectangle de `width` × `height` points
 * tourné de `degrees` (sens horaire) : w·|cos| + h·|sin| × w·|sin| + h·|cos|.
 * À 90°/270° les dimensions sont permutées ; à 45° la boîte est un carré.
 */
export function rotatedBounds(
  width: number,
  height: number,
  degrees: number,
): PageSizePt {
  const normalized = ((degrees % 360) + 360) % 360;
  const snapped = Math.round(normalized / 90) * 90;
  if (Math.abs(normalized - snapped) < 1e-9) {
    // Quart de tour exact : permutation sans bruit flottant (la trigonométrie
    // de cos(π/2) laisserait des résidus ~1e-14 dans les dimensions de page).
    return snapped % 180 === 0
      ? { width, height }
      : { width: height, height: width };
  }
  const rad = (normalized * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    width: width * c + height * s,
    height: width * s + height * c,
  };
}

/**
 * Dimensions natives de l'image en points, **après rotation** (boîte
 * englobante de l'image tournée). Sert au format « taille de l'image », à
 * l'orientation « auto » et aux modes de taille de `computeImageLayout`.
 */
export function rotatedNativeSize(
  image: Pick<ImagePlacement, "sourceWidth" | "sourceHeight" | "rotation">,
): PageSizePt {
  return rotatedBounds(
    image.sourceWidth * PX_TO_PT,
    image.sourceHeight * PX_TO_PT,
    image.rotation,
  );
}

/**
 * Dimensions de page (points) pour un format et une orientation donnés.
 * L'image (si présente) pilote le format « taille de l'image » et
 * l'orientation « auto », **dimensions comprises après rotation**.
 */
export function resolvePdfPageSize(
  settings: Pick<PdfDocumentSettings, "pageSize" | "orientation">,
  image: Pick<ImagePlacement, "sourceWidth" | "sourceHeight" | "rotation"> | null,
): PageSizePt {
  const native = image === null ? null : rotatedNativeSize(image);
  let base: PageSizePt;
  if (settings.pageSize === "image") {
    base = native ?? DEFAULT_PAGE;
  } else {
    base = PDF_PAGE_SIZES[settings.pageSize];
  }
  const landscape =
    settings.orientation === "landscape" ||
    (settings.orientation === "auto" &&
      native !== null &&
      native.width > native.height);
  if (landscape && base.width <= base.height) {
    return { width: base.height, height: base.width };
  }
  if (!landscape && base.width > base.height) {
    return { width: base.height, height: base.width };
  }
  return base;
}

/**
 * Nom du fichier PDF : « .pdf » (une seule fois), espaces de bord retirés,
 * repli sur « document » si vide.
 */
export function pdfFileName(raw: string): string {
  const trimmed = raw.trim().replace(/\.pdf$/i, "");
  return `${trimmed === "" ? "document" : trimmed}.pdf`;
}