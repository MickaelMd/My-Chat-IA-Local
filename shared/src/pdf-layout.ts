/**
 * Mise en page des images dans le PDF (phases 16 → 17) : **fonction pure
 * unique** (`computeImageLayout`) servant à la fois à la prévisualisation et
 * à la génération du PDF (pdf-lib), pour que l'aperçu corresponde au PDF
 * final. Testée par le workspace serveur (`server/src/pdf-layout.test.ts`,
 * précédent établi avec `tree.ts`). Les types de page et les réglages
 * vivent dans `./pdf-page`.
 *
 * Unités : tout en **points PDF** (1 pt = 1/72 pouce) ; pixels → points à
 * 96 dpi (convention navigateur).
 */

import {
  MM_TO_PT,
  rotatedNativeSize,
  resolvePdfPageSize,
  type PageSizePt,
  type PdfDocumentSettings,
} from "./pdf-page.js";

/**
 * Mode de taille d'une image sur la page :
 * - `fit` : entière, proportions gardées (ajustée à la zone de contenu) ;
 * - `fill` : couvre la zone de contenu, rognée au bord de page ;
 * - `actual` : taille réelle (pixels → points à 96 dpi) ;
 * - `custom` : taille personnalisée (saisie en points).
 */
export type ImageFitMode = "fit" | "fill" | "actual" | "custom";

/** Rotation d'une image, en degrés dans le sens horaire (quarts de tour). */
export type ImageRotation = 0 | 90 | 180 | 270;

/**
 * Entrée « image placée » : uniquement des saisies utilisateur (dimensions
 * natives en pixels, mode de taille, rotation, décalage). Tout le reste
 * (rectangles, pixels cibles) est dérivé par `computeImageLayout`.
 */
export interface ImagePlacement {
  /** Largeur native en pixels. */
  sourceWidth: number;
  /** Hauteur native en pixels. */
  sourceHeight: number;
  fitMode: ImageFitMode;
  /** Largeur personnalisée en points (mode `custom`, sinon ignorée). */
  customWidth: number | null;
  /** Hauteur personnalisée en points (mode `custom`, sinon ignorée). */
  customHeight: number | null;
  /** Décalage horizontal en points vs la position par défaut du mode. */
  offsetX: number;
  /** Décalage vertical en points vs la position par défaut du mode. */
  offsetY: number;
  /**
   * Rotation en degrés (quarts de tour, sens horaire). Appliquée partout —
   * aperçu, pixels cibles de réencodage et PDF — par la fonction pure :
   * l'aperçu correspond toujours au PDF final.
   */
  rotation: ImageRotation;
}

/** Rectangle dessiné en points (repère : coin haut-gauche de la page). */
export interface RectPt {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Résultat de la mise en page d'une image sur sa page. */
export interface ImageLayout {
  /** Dimensions de la page (après orientation). */
  page: PageSizePt;
  /** Rectangle dessiné, en points, repère coin haut-gauche. */
  rect: RectPt;
  /** Pixels cibles de réencodage, **image tournée comprise** (rééchantillonnage
   * selon la résolution max ; le canvas intègre la rotation). */
  targetWidth: number;
  targetHeight: number;
}

/** Rotations disponibles, dans l'ordre du cycle horaire. */
const IMAGE_ROTATIONS: readonly ImageRotation[] = [0, 90, 180, 270];

/**
 * Rotation suivante d'une image : `degrees` = 90 (sens horaire) ou -90 (sens
 * antihoraire). Cycle horaire : 0 → 90 → 180 → 270 → 0.
 */
export function rotateImageBy(
  rotation: ImageRotation,
  degrees: 90 | -90,
): ImageRotation {
  const index = IMAGE_ROTATIONS.indexOf(rotation);
  const delta = degrees === 90 ? 1 : -1;
  return IMAGE_ROTATIONS[
    (index + delta + IMAGE_ROTATIONS.length) % IMAGE_ROTATIONS.length
  ];
}

/**
 * Mise en page d'une image : dimensions de page, rectangle dessiné (points)
 * et pixels cibles de réencodage. **Seule source de vérité** pour la
 * prévisualisation et le PDF. La rotation (quarts de tour) permute les
 * dimensions natives : le rectangle dessiné est toujours celui de l'image
 * **tournée**.
 */
export function computeImageLayout(
  image: ImagePlacement,
  settings: PdfDocumentSettings,
): ImageLayout {
  const page = resolvePdfPageSize(settings, image);
  const marginX = settings.margins.left * MM_TO_PT;
  const marginY = settings.margins.top * MM_TO_PT;
  const contentX = marginX;
  const contentY = marginY;
  const contentWidth = Math.max(
    1,
    page.width - marginX - settings.margins.right * MM_TO_PT,
  );
  const contentHeight = Math.max(
    1,
    page.height - marginY - settings.margins.bottom * MM_TO_PT,
  );

  // Dimensions natives après rotation (90°/270° : permutées).
  const native = rotatedNativeSize(image);
  const { width: drawWidth, height: drawHeight } = drawRect(
    image,
    native.width,
    native.height,
    contentWidth,
    contentHeight,
  );

  // Position centrée dans la zone de contenu, puis décalage utilisateur.
  const x = contentX + (contentWidth - drawWidth) / 2 + image.offsetX;
  const y = contentY + (contentHeight - drawHeight) / 2 + image.offsetY;

  // Pixels cibles : au-delà de ce qu'exige la taille affichée, on
  // rééchantillonne (jamais d'agrandissement au-delà du natif). Source =
  // dimensions **tournées** (le canvas intègre la rotation : les pixels
  // cibles sont ceux de l'image telle qu'elle sera intégrée).
  const sourceWidth =
    image.rotation % 180 === 0 ? image.sourceWidth : image.sourceHeight;
  const sourceHeight =
    image.rotation % 180 === 0 ? image.sourceHeight : image.sourceWidth;
  let targetWidth: number;
  let targetHeight: number;
  if (settings.maxResolution === "original") {
    targetWidth = sourceWidth;
    targetHeight = sourceHeight;
  } else {
    const needed = settings.maxResolution / 72; // points requis par pixel
    const scale = Math.min(
      1,
      (drawWidth * needed) / sourceWidth,
      (drawHeight * needed) / sourceHeight,
    );
    targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    targetHeight = Math.max(1, Math.round(sourceHeight * scale));
  }

  return {
    page,
    rect: { x, y, width: drawWidth, height: drawHeight },
    targetWidth,
    targetHeight,
  };
}

/** Rectangle dessiné selon le mode de taille, avant décalage. Les
 * dimensions natives reçues sont déjà celles de l'image **tournée**. */
function drawRect(
  image: ImagePlacement,
  nativeWidth: number,
  nativeHeight: number,
  contentWidth: number,
  contentHeight: number,
): { width: number; height: number } {
  const fitScale = Math.min(
    contentWidth / nativeWidth,
    contentHeight / nativeHeight,
  );
  switch (image.fitMode) {
    case "fit":
      return { width: nativeWidth * fitScale, height: nativeHeight * fitScale };
    case "fill": {
      const fillScale = Math.max(
        contentWidth / nativeWidth,
        contentHeight / nativeHeight,
      );
      return {
        width: nativeWidth * fillScale,
        height: nativeHeight * fillScale,
      };
    }
    case "actual":
      return { width: nativeWidth, height: nativeHeight };
    case "custom": {
      const { customWidth, customHeight } = image;
      if (customWidth !== null && customHeight !== null) {
        return { width: customWidth, height: customHeight };
      }
      if (customWidth !== null) {
        return { width: customWidth, height: (customWidth * nativeHeight) / nativeWidth };
      }
      if (customHeight !== null) {
        return { width: (customHeight * nativeWidth) / nativeHeight, height: customHeight };
      }
      return { width: nativeWidth * fitScale, height: nativeHeight * fitScale };
    }
  }
}