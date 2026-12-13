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
  PX_TO_PT,
  rotatedBounds,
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

/**
 * Rotation d'une image : **angle libre en degrés, sens horaire**, normalisé
 * dans [0, 360) (`normalizeRotation`). Les boutons « ±90° » ajoutent simplement
 * un quart de tour à l'angle courant ; la poignée de rotation le règle librement.
 */
export type ImageRotation = number;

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
   * Rotation en degrés (angle libre, sens horaire, [0, 360)). Appliquée
   * partout — aperçu, pixels cibles de réencodage et PDF — par la fonction
   * pure : l'aperçu correspond toujours au PDF final. Le rectangle dessiné
   * (`ImageLayout.rect`) est la boîte **non tournée** ; la boîte englobante
   * tournée sert à la page (« taille de l'image », orientation « auto ») et
   * aux pixels cibles.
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

/** Normalise un angle (degrés) dans [0, 360) — tolère négatifs et > 360. */
export function normalizeRotation(degrees: number): ImageRotation {
  return ((degrees % 360) + 360) % 360;
}

/**
 * Rotation d'un quart de tour : `degrees` = 90 (sens horaire) ou -90 (sens
 * antihoraire), ajoutés à l'angle courant puis normalisés. Les quarts de tour
 * restent alignés sur l'angle de départ (45° + 90° = 135°).
 */
export function rotateImageBy(
  rotation: ImageRotation,
  degrees: 90 | -90,
): ImageRotation {
  return normalizeRotation(rotation + degrees);
}

/**
 * Mise en page d'une image : dimensions de page, rectangle dessiné (points)
 * et pixels cibles de réencodage. **Seule source de vérité** pour la
 * prévisualisation et le PDF.
 *
 * Le rectangle dessiné est la boîte **non tournée** (l'aperçu la dessine puis
 * lui applique une rotation CSS autour de son centre ; le PDF intègre une
 * image réencodée « boîte englobante tournée », centrée sur le même centre).
 * Les pixels cibles couvrent la boîte englobante **tournée** (`rotatedBounds`)
 * à la densité affichée, bornée par la résolution maximale (jamais
 * d'agrandissement au-delà des pixels sources).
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

  // Dimensions natives **non tournées** en points : le rectangle dessiné est
  // celui de l'image non tournée (la rotation pivot autour de son centre).
  const nativeWidth = image.sourceWidth * PX_TO_PT;
  const nativeHeight = image.sourceHeight * PX_TO_PT;
  const { width: drawWidth, height: drawHeight } = drawRect(
    image,
    nativeWidth,
    nativeHeight,
    contentWidth,
    contentHeight,
  );

  // Position centrée dans la zone de contenu, puis décalage utilisateur.
  const x = contentX + (contentWidth - drawWidth) / 2 + image.offsetX;
  const y = contentY + (contentHeight - drawHeight) / 2 + image.offsetY;

  // Pixels cibles : boîte englobante tournée, à la densité affichée
  // (pixels sources par point dessinés — à 0°/90°/180°/270° cela redonne
  // exactement les pixels sources, jamais au-delà), bornée par la
  // résolution maximale.
  const bounds = rotatedBounds(drawWidth, drawHeight, image.rotation);
  const needed =
    settings.maxResolution === "original"
      ? Number.POSITIVE_INFINITY
      : settings.maxResolution / 72;
  const density = Math.min(
    image.sourceWidth / Math.max(1, drawWidth),
    image.sourceHeight / Math.max(1, drawHeight),
    needed,
  );
  const targetWidth = Math.max(1, Math.round(bounds.width * density));
  const targetHeight = Math.max(1, Math.round(bounds.height * density));

  return {
    page,
    rect: { x, y, width: drawWidth, height: drawHeight },
    targetWidth,
    targetHeight,
  };
}

/** Rectangle dessiné selon le mode de taille, avant décalage. Dimensions
 * natives **non tournées** (la rotation pivot autour du centre, elle ne
 * modifie pas les dimensions dessinées). « ajuster » et « remplir » échellent
 * sur la **boîte englobante tournée** : l'image tournée entière tient dans la
 * zone (respectivement la couvre), quel que soit l'angle. */
function drawRect(
  image: ImagePlacement,
  nativeWidth: number,
  nativeHeight: number,
  contentWidth: number,
  contentHeight: number,
): { width: number; height: number } {
  const bounds = rotatedBounds(nativeWidth, nativeHeight, image.rotation);
  const fitScale = Math.min(
    contentWidth / bounds.width,
    contentHeight / bounds.height,
  );
  switch (image.fitMode) {
    case "fit":
      return { width: nativeWidth * fitScale, height: nativeHeight * fitScale };
    case "fill": {
      const fillScale = Math.max(
        contentWidth / bounds.width,
        contentHeight / bounds.height,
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