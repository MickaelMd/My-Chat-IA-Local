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
  resolvePdfPageSize,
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

/** Image de test : 960×540 px (ratio 16:9), mode ajuster. */
function placement(overrides: Partial<ImagePlacement> = {}): ImagePlacement {
  return {
    sourceWidth: 960,
    sourceHeight: 540,
    fitMode: "fit",
    customWidth: null,
    customHeight: null,
    offsetX: 0,
    offsetY: 0,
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