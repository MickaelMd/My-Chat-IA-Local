/**
 * Tests de la mise en page PDF (`computeImageLayout` et helpers) : la même
 * fonction pure sert à la prévisualisation et au PDF final, d'où ces tests
 * (précédent établi : `tree.test.ts`).
 */

import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE,
  MM_TO_PT,
  PDF_PAGE_SIZES,
  PX_TO_PT,
  computeImageLayout,
  pdfFileName,
  normalizeRotation,
  resolvePdfPageSize,
  rotateImageBy,
  rotatedBounds,
  rotatedNativeSize,
  type ImagePlacement,
  type PdfDocumentSettings,
} from "@chat-local/shared";

/** Réglages par défaut des tests : A4 portrait, marges 10 mm. */
function settings(
  overrides: Partial<PdfDocumentSettings> = {},
): PdfDocumentSettings {
  return {
    pageSize: "a4",
    orientation: "portrait",
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    backgroundColor: "#ffffff",
    maxResolution: "original",
    jpegQuality: 85,
    fileName: "document",
    ...overrides,
  };
}

/** Image de test : 960×540 px (ratio 16:9), mode ajuster, sans rotation. */
function placement(overrides: Partial<ImagePlacement> = {}): ImagePlacement {
  return {
    sourceWidth: 960,
    sourceHeight: 540,
    fitMode: "fit",
    customWidth: null,
    customHeight: null,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    ...overrides,
  };
}

describe("resolvePdfPageSize", () => {
  it("renvoie le format standard en portrait", () => {
    const size = resolvePdfPageSize(settings(), null);
    expect(size).toEqual(PDF_PAGE_SIZES.a4);
  });

  it("passe en paysage quand orientation = landscape", () => {
    const size = resolvePdfPageSize(
      settings({ orientation: "landscape" }),
      null,
    );
    expect(size.width).toBeGreaterThan(size.height);
    expect(size.height).toBeCloseTo(PDF_PAGE_SIZES.a4.width);
  });

  it("orientation auto suit le ratio de l'image", () => {
    const landscapeImage = placement();
    const portrait = resolvePdfPageSize(
      settings({ orientation: "auto" }),
      landscapeImage,
    );
    expect(portrait.width).toBeGreaterThan(portrait.height);
    const portraitImage = placement({ sourceWidth: 540, sourceHeight: 960 });
    const auto = resolvePdfPageSize(
      settings({ orientation: "auto" }),
      portraitImage,
    );
    expect(auto.height).toBeGreaterThan(auto.width);
  });

  it("format « taille de l'image » : page = dimensions de l'image à 96 dpi", () => {
    const size = resolvePdfPageSize(
      settings({ pageSize: "image", orientation: "auto" }),
      placement(),
    );
    expect(size.width).toBeCloseTo(960 * PX_TO_PT);
    expect(size.height).toBeCloseTo(540 * PX_TO_PT);
  });

  it("format « taille de l'image » sans image : repli A4", () => {
    const size = resolvePdfPageSize(settings({ pageSize: "image" }), null);
    expect(size).toEqual(DEFAULT_PAGE);
  });
});

describe("computeImageLayout — modes de taille", () => {
  it("ajuster : image entière, proportions gardées, centrée", () => {
    const layout = computeImageLayout(placement(), settings());
    const { page, rect } = layout;
    // Zone de contenu : A4 moins les marges (10 mm de chaque côté).
    const contentWidth = page.width - 2 * 10 * MM_TO_PT;
    const contentHeight = page.height - 2 * 10 * MM_TO_PT;
    const scale = Math.min(
      contentWidth / (960 * PX_TO_PT),
      contentHeight / (540 * PX_TO_PT),
    );
    expect(rect.width).toBeCloseTo(960 * PX_TO_PT * scale);
    expect(rect.height).toBeCloseTo(540 * PX_TO_PT * scale);
    // Centrée dans la zone de contenu.
    expect(rect.x).toBeCloseTo(10 * MM_TO_PT + (contentWidth - rect.width) / 2);
    expect(rect.y).toBeCloseTo(10 * MM_TO_PT + (contentHeight - rect.height) / 2);
  });

  it("remplir : couvre la zone de contenu (déborde d'un des côtés)", () => {
    const layout = computeImageLayout(
      placement({ fitMode: "fill" }),
      settings(),
    );
    const { page, rect } = layout;
    const contentWidth = page.width - 2 * 10 * MM_TO_PT;
    const contentHeight = page.height - 2 * 10 * MM_TO_PT;
    // L'image 16:9 dans une zone de contenu plus haute que large : elle
    // couvre la zone (égalité approximative, flottants) et déborde d'un côté.
    expect(rect.width).toBeGreaterThanOrEqual(contentWidth - 0.01);
    expect(rect.height).toBeGreaterThanOrEqual(contentHeight - 0.01);
    const scale = Math.max(
      contentWidth / (960 * PX_TO_PT),
      contentHeight / (540 * PX_TO_PT),
    );
    expect(rect.width).toBeCloseTo(960 * PX_TO_PT * scale);
  });

  it("taille réelle : pixels → points à 96 dpi", () => {
    const layout = computeImageLayout(
      placement({ fitMode: "actual" }),
      settings(),
    );
    expect(layout.rect.width).toBeCloseTo(960 * PX_TO_PT);
    expect(layout.rect.height).toBeCloseTo(540 * PX_TO_PT);
  });

  it("personnalisée : dimensions saisies en points", () => {
    const layout = computeImageLayout(
      placement({ fitMode: "custom", customWidth: 300, customHeight: 200 }),
      settings(),
    );
    expect(layout.rect.width).toBeCloseTo(300);
    expect(layout.rect.height).toBeCloseTo(200);
  });

  it("personnalisée avec une seule dimension : proportions gardées", () => {
    const layout = computeImageLayout(
      placement({ fitMode: "custom", customWidth: 480, customHeight: null }),
      settings(),
    );
    expect(layout.rect.width).toBeCloseTo(480);
    expect(layout.rect.height).toBeCloseTo(480 * (540 / 960));
  });

  it("le décalage utilisateur s'applique à la position centrée", () => {
    const base = computeImageLayout(placement(), settings());
    const moved = computeImageLayout(
      placement({ offsetX: 15, offsetY: -8 }),
      settings(),
    );
    expect(moved.rect.x).toBeCloseTo(base.rect.x + 15);
    expect(moved.rect.y).toBeCloseTo(base.rect.y - 8);
    expect(moved.rect.width).toBeCloseTo(base.rect.width);
  });
});

describe("computeImageLayout — pixels cibles de réencodage", () => {
  it("« original » : dimensions natives", () => {
    const layout = computeImageLayout(placement(), settings());
    expect(layout.targetWidth).toBe(960);
    expect(layout.targetHeight).toBe(540);
  });

  it("300 dpi : les pixels nécessaires à la taille affichée", () => {
    const layout = computeImageLayout(
      placement({ fitMode: "fit" }),
      settings({ maxResolution: 300 }),
    );
    // Rect en points → pouces × 300 dpi ; jamais au-delà du natif.
    const neededWidth = Math.round((layout.rect.width / 72) * 300);
    const neededHeight = Math.round((layout.rect.height / 72) * 300);
    expect(layout.targetWidth).toBeLessThanOrEqual(960);
    expect(layout.targetHeight).toBeLessThanOrEqual(540);
    expect(layout.targetWidth).toBeCloseTo(Math.min(960, neededWidth), 0);
    expect(layout.targetHeight).toBeCloseTo(Math.min(540, neededHeight), 0);
  });

  it("72 dpi : rééchantillonne fortement une grande image", () => {
    const layout = computeImageLayout(
      placement({ fitMode: "fit" }),
      settings({ maxResolution: 72 }),
    );
    expect(layout.targetWidth).toBeLessThan(960);
    expect(layout.targetWidth).toBeGreaterThanOrEqual(1);
  });

  it("jamais d'agrandissement : image déjà petite reste native", () => {
    const small = placement({ sourceWidth: 100, sourceHeight: 50 });
    const layout = computeImageLayout(
      small,
      settings({ maxResolution: 300 }),
    );
    expect(layout.targetWidth).toBe(100);
    expect(layout.targetHeight).toBe(50);
  });
});

describe("rotation d'image (angle libre)", () => {
  it("rotateImageBy : cycle horaire 0 → 90 → 180 → 270 → 0", () => {
    expect(rotateImageBy(0, 90)).toBe(90);
    expect(rotateImageBy(90, 90)).toBe(180);
    expect(rotateImageBy(180, 90)).toBe(270);
    expect(rotateImageBy(270, 90)).toBe(0);
  });

  it("rotateImageBy : cycle antihoraire 0 → 270 → 180 → 90 → 0", () => {
    expect(rotateImageBy(0, -90)).toBe(270);
    expect(rotateImageBy(270, -90)).toBe(180);
    expect(rotateImageBy(180, -90)).toBe(90);
    expect(rotateImageBy(90, -90)).toBe(0);
  });

  it("rotateImageBy : angle libre conservé (45° + 90° = 135°, bornes [0, 360))", () => {
    expect(rotateImageBy(45, 90)).toBe(135);
    expect(rotateImageBy(45, -90)).toBe(315);
    expect(rotateImageBy(350, 90)).toBe(80);
    expect(rotateImageBy(-10, 90)).toBe(80);
  });

  it("normalizeRotation : ramène dans [0, 360)", () => {
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(360)).toBe(0);
    expect(normalizeRotation(720)).toBe(0);
    expect(normalizeRotation(45.5)).toBeCloseTo(45.5);
  });

  it("rotatedNativeSize : 90°/270° permutent les dimensions natives", () => {
    expect(rotatedNativeSize(placement({ rotation: 0 }))).toEqual({
      width: 960 * PX_TO_PT,
      height: 540 * PX_TO_PT,
    });
    expect(rotatedNativeSize(placement({ rotation: 90 }))).toEqual({
      width: 540 * PX_TO_PT,
      height: 960 * PX_TO_PT,
    });
    expect(rotatedNativeSize(placement({ rotation: 180 }))).toEqual({
      width: 960 * PX_TO_PT,
      height: 540 * PX_TO_PT,
    });
    expect(rotatedNativeSize(placement({ rotation: 270 }))).toEqual({
      width: 540 * PX_TO_PT,
      height: 960 * PX_TO_PT,
    });
  });

  it("rotatedNativeSize : 45° donne une boîte englobante carrée", () => {
    const size = rotatedNativeSize(placement({ rotation: 45 }));
    // (960 + 540) px × cos 45° dans les deux dimensions.
    const attendu = (960 + 540) * PX_TO_PT * Math.cos(Math.PI / 4);
    expect(size.width).toBeCloseTo(attendu);
    expect(size.height).toBeCloseTo(attendu);
  });

  it("ajuster : l'image tournée entière tient dans la zone, rectangle centré", () => {
    const droit = computeImageLayout(placement(), settings());
    const tourne = computeImageLayout(placement({ rotation: 90 }), settings());
    const contentWidth = droit.page.width - 2 * 10 * MM_TO_PT;
    const contentHeight = droit.page.height - 2 * 10 * MM_TO_PT;
    // Le rectangle dessiné reste non tourné (ratio source 16:9)…
    expect(tourne.rect.width / tourne.rect.height).toBeCloseTo(
      (960 * PX_TO_PT) / (540 * PX_TO_PT),
    );
    // …et sa boîte englobante tournée (permutée à 90°) tient dans la zone de
    // contenu, en touchant un de ses bords.
    const bounds = rotatedBounds(tourne.rect.width, tourne.rect.height, 90);
    expect(bounds.width).toBeLessThanOrEqual(contentWidth + 0.01);
    expect(bounds.height).toBeLessThanOrEqual(contentHeight + 0.01);
    expect(
      Math.min(
        Math.abs(bounds.width - contentWidth),
        Math.abs(bounds.height - contentHeight),
      ),
    ).toBeLessThan(0.01);
    // Les deux rectangles restent centrés dans la zone de contenu.
    expect(tourne.rect.x + tourne.rect.width / 2).toBeCloseTo(
      droit.rect.x + droit.rect.width / 2,
    );
    expect(tourne.rect.y + tourne.rect.height / 2).toBeCloseTo(
      droit.rect.y + droit.rect.height / 2,
    );
  });

  it("taille réelle : le rectangle dessiné est les dimensions natives non tournées", () => {
    const layout = computeImageLayout(
      placement({ fitMode: "actual", rotation: 90 }),
      settings(),
    );
    expect(layout.rect.width).toBeCloseTo(960 * PX_TO_PT);
    expect(layout.rect.height).toBeCloseTo(540 * PX_TO_PT);
    // La boîte englobante tournée est bien permutée.
    const bounds = rotatedBounds(layout.rect.width, layout.rect.height, 90);
    expect(bounds.width).toBeCloseTo(540 * PX_TO_PT);
    expect(bounds.height).toBeCloseTo(960 * PX_TO_PT);
  });

  it("personnalisée avec une seule dimension : proportions non tournées", () => {
    const layout = computeImageLayout(
      placement({
        fitMode: "custom",
        customWidth: 480,
        customHeight: null,
        rotation: 90,
      }),
      settings(),
    );
    // La hauteur suit le ratio source (non tourné) : 480 × (540/960).
    expect(layout.rect.width).toBeCloseTo(480);
    expect(layout.rect.height).toBeCloseTo(480 * (540 / 960));
  });

  it("« original » : les pixels cibles couvrent la boîte tournée", () => {
    const layout = computeImageLayout(placement({ rotation: 90 }), settings());
    // À 90°, la boîte tournée est permutée : pixels cibles = 540×960.
    expect(layout.targetWidth).toBe(540);
    expect(layout.targetHeight).toBe(960);
  });

  it("45° : pixels cibles carrés couvrant la boîte englobante tournée", () => {
    const layout = computeImageLayout(placement({ rotation: 45 }), settings());
    const bounds = rotatedBounds(layout.rect.width, layout.rect.height, 45);
    expect(layout.targetWidth).toBeCloseTo(layout.targetHeight, 0);
    // Densité affichée (jamais au-delà des pixels sources) × boîte tournée.
    const density = Math.min(
      960 / layout.rect.width,
      540 / layout.rect.height,
    );
    expect(layout.targetWidth).toBeCloseTo(bounds.width * density, 0);
  });

  it("300 dpi : jamais d'agrandissement au-delà des pixels sources", () => {
    const layout = computeImageLayout(
      placement({ rotation: 90 }),
      settings({ maxResolution: 300 }),
    );
    expect(layout.targetWidth).toBeLessThanOrEqual(540);
    expect(layout.targetHeight).toBeLessThanOrEqual(960);
  });

  it("300 dpi : image dessinée petite → rééchantillonnée à la résolution", () => {
    const layout = computeImageLayout(
      placement({ fitMode: "custom", customWidth: 100, customHeight: 56.25 }),
      settings({ maxResolution: 300 }),
    );
    // 100 × 56.25 pt à 300 dpi → ≈ 417×234 px (sous les 960×540 sources).
    expect(layout.targetWidth).toBeCloseTo(Math.round((100 / 72) * 300), 0);
    expect(layout.targetHeight).toBeCloseTo(Math.round((56.25 / 72) * 300), 0);
  });

  it("format « taille de l'image » : la page suit les dimensions tournées", () => {
    const size = resolvePdfPageSize(
      settings({ pageSize: "image", orientation: "auto" }),
      placement({ rotation: 90 }),
    );
    expect(size.width).toBeCloseTo(540 * PX_TO_PT);
    expect(size.height).toBeCloseTo(960 * PX_TO_PT);
  });

  it("orientation auto : une image paysage tournée 90° donne une page portrait", () => {
    const size = resolvePdfPageSize(
      settings({ orientation: "auto" }),
      placement({ rotation: 90 }),
    );
    expect(size.height).toBeGreaterThan(size.width);
  });
});

describe("pdfFileName", () => {
  it("ajoute l'extension", () => {
    expect(pdfFileName("mes photos")).toBe("mes photos.pdf");
  });

  it("n'ajoute pas « .pdf » deux fois (extension normalisée)", () => {
    expect(pdfFileName("export.pdf")).toBe("export.pdf");
    expect(pdfFileName("export.PDF")).toBe("export.pdf");
  });

  it("vide → « document.pdf »", () => {
    expect(pdfFileName("   ")).toBe("document.pdf");
  });
});