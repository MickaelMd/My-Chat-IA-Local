/**
 * Mise en page du convertisseur images → PDF (phases 16 → 17) : **fonction
 * pure unique** (`computeImageLayout`) servant à la fois à la prévisualisation
 * et à la génération du PDF (pdf-lib), pour que l'aperçu corresponde au PDF
 * final. Testée par le workspace serveur (`server/src/pdf-layout.test.ts`,
 * précédent établi avec `tree.ts`).
 *
 * Unités : tout en **points PDF** (1 pt = 1/72 pouce, unité native de
 * pdf-lib) ; les marges sont saisies en millimètres et converties ici.
 * Pixels → points à 96 dpi (convention navigateur) pour « taille réelle »
 * et le format « taille de l'image ».
 */

/** Format de page : formats standards ou « taille de l'image ». */
export type PdfPageSize = "a3" | "a4" | "a5" | "letter" | "legal" | "image";

/** Orientation de page ; « auto » suit le ratio de chaque image. */
export type PdfOrientation = "portrait" | "landscape" | "auto";

/**
 * Mode de taille d'une image sur la page :
 * - `fit` : entière, proportions gardées (ajustée à la zone de contenu) ;
 * - `fill` : couvre la zone de contenu, rognée au bord de page ;
 * - `actual` : taille réelle (pixels → points à 96 dpi) ;
 * - `custom` : taille personnalisée (saisie en points).
 */
export type ImageFitMode = "fit" | "fill" | "actual" | "custom";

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

/**
 * Entrée « image placée » : uniquement des saisies utilisateur (dimensions
 * natives en pixels, mode de taille, décalage). Tout le reste (rectangles,
 * pixels cibles) est dérivé par `computeImageLayout`.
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
}

/** Dimensions d'une page en points. */
export interface PageSizePt {
  width: number;
  height: number;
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
  /** Pixels cibles de réencodage (rééchantillonnage selon résolution max). */
  targetWidth: number;
  targetHeight: number;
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

/** Dimensions de page (points) pour un format et une orientation donnés. */
export function resolvePdfPageSize(
  settings: Pick<PdfDocumentSettings, "pageSize" | "orientation">,
  image: Pick<ImagePlacement, "sourceWidth" | "sourceHeight"> | null,
): PageSizePt {
  let base: PageSizePt;
  if (settings.pageSize === "image") {
    base =
      image === null
        ? DEFAULT_PAGE
        : {
            width: image.sourceWidth * PX_TO_PT,
            height: image.sourceHeight * PX_TO_PT,
          };
  } else {
    base = PDF_PAGE_SIZES[settings.pageSize];
  }
  const landscape =
    settings.orientation === "landscape" ||
    (settings.orientation === "auto" &&
      image !== null &&
      image.sourceWidth > image.sourceHeight);
  if (landscape && base.width <= base.height) {
    return { width: base.height, height: base.width };
  }
  if (!landscape && base.width > base.height) {
    return { width: base.height, height: base.width };
  }
  return base;
}

/**
 * Mise en page d'une image : dimensions de page, rectangle dessiné (points)
 * et pixels cibles de réencodage. **Seule source de vérité** pour la
 * prévisualisation et le PDF.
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

  // Pixels cibles : au-delà de ce qu'exige la taille affichée, on
  // rééchantillonne (jamais d'agrandissement au-delà du natif).
  let targetWidth: number;
  let targetHeight: number;
  if (settings.maxResolution === "original") {
    targetWidth = image.sourceWidth;
    targetHeight = image.sourceHeight;
  } else {
    const needed = settings.maxResolution / 72; // points requis par pixel
    const scale = Math.min(
      1,
      (drawWidth * needed) / image.sourceWidth,
      (drawHeight * needed) / image.sourceHeight,
    );
    targetWidth = Math.max(1, Math.round(image.sourceWidth * scale));
    targetHeight = Math.max(1, Math.round(image.sourceHeight * scale));
  }

  return {
    page,
    rect: { x, y, width: drawWidth, height: drawHeight },
    targetWidth,
    targetHeight,
  };
}

/** Rectangle dessiné selon le mode de taille, avant décalage. */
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

/**
 * Nom du fichier PDF : « .pdf » (une seule fois), espaces de bord retirés,
 * repli sur « document » si vide.
 */
export function pdfFileName(raw: string): string {
  const trimmed = raw.trim().replace(/\.pdf$/i, "");
  return `${trimmed === "" ? "document" : trimmed}.pdf`;
}