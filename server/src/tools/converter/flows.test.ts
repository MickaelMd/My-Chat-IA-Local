/**
 * Tests des conversions du convertisseur d'image (phase 13) : chaque format
 * de sortie est re-décodé (sharp ou `bmp-js`) pour vérifier le résultat —
 * format, dimensions, aplatissement, orientation EXIF, réduction, contours
 * ICO/BMP, exactitude de l'estimation et nom de fichier générique.
 */

import { describe, expect, it } from "vitest";
import sharp from "sharp";
import * as bmpJs from "bmp-js";
import type { ConvertOptions } from "@chat-local/shared";
import type { Env } from "../../conversations/test-utils.js";
import { buildEnv, registerUser, teardown } from "../../conversations/test-utils.js";
import { DEFAULT_OPTIONS, SMALL_SVG, converterRequest, makeAnimatedGif, makeOrientedJpeg, makePng } from "./test-helpers.js";

async function withUser(run: (env: Env, sid: string) => Promise<void>): Promise<void> {
  const env = await buildEnv({});
  try {
    const sid = await registerUser(env.app, "alice");
    await run(env, sid);
  } finally {
    await teardown(env);
  }
}

/** Convertit et renvoie le corps binaire (échec = erreur du test). */
async function convertBytes(
  env: Env,
  sid: string,
  file: { name: string; bytes: Buffer; type?: string },
  options: ConvertOptions,
): Promise<Buffer> {
  const response = await converterRequest(env, sid, "convert", { files: [file], options });
  expect(response.status).toBe(200);
  return Buffer.from(await response.arrayBuffer());
}

describe("POST /api/tools/image-converter/convert — formats", () => {
  it("convertit PNG → JPEG, WebP, AVIF, TIFF, GIF (re-décodés et vérifiés)", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng(12, 8);
      const file = { name: "image.png", bytes: png };

      const jpeg = await convertBytes(env, sid, file, { ...DEFAULT_OPTIONS, format: "jpeg" });
      const jpegInfo = await sharp(jpeg).metadata();
      expect(jpegInfo.format).toBe("jpeg");
      expect(jpegInfo.width).toBe(12);
      expect(jpegInfo.height).toBe(8);

      const webp = await convertBytes(env, sid, file, { ...DEFAULT_OPTIONS, format: "webp" });
      expect((await sharp(webp).metadata()).format).toBe("webp");

      // sharp étiquette le conteneur AVIF « heif » (même famille ISO-BMFF).
      const avif = await convertBytes(env, sid, file, { ...DEFAULT_OPTIONS, format: "avif" });
      expect((await sharp(avif).metadata()).format).toBe("heif");

      const tiff = await convertBytes(env, sid, file, { ...DEFAULT_OPTIONS, format: "tiff" });
      expect((await sharp(tiff).metadata()).format).toBe("tiff");

      const gif = await convertBytes(env, sid, file, { ...DEFAULT_OPTIONS, format: "gif" });
      expect((await sharp(gif).metadata()).format).toBe("gif");
    });
  });

  it("WebP sans perte et AVIF sans perte restent des images valides", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng(10, 10);
      const file = { name: "image.png", bytes: png };
      const webp = await convertBytes(env, sid, file, {
        ...DEFAULT_OPTIONS,
        format: "webp",
        lossless: true,
      });
      expect((await sharp(webp).metadata()).format).toBe("webp");
      const avif = await convertBytes(env, sid, file, {
        ...DEFAULT_OPTIONS,
        format: "avif",
        lossless: true,
      });
      expect((await sharp(avif).metadata()).format).toBe("heif");
    });
  });

  it("convertit un GIF animé en PNG simple (première frame)", async () => {
    await withUser(async (env, sid) => {
      const animated = await makeAnimatedGif();
      const png = await convertBytes(env, sid, { name: "anim.gif", bytes: animated }, DEFAULT_OPTIONS);
      const info = await sharp(png).metadata();
      expect(info.format).toBe("png");
      expect(info.pages).toBeUndefined();
      expect(info.width).toBe(4);
      expect(info.height).toBe(4);
    });
  });

  it("convertit SVG → PNG (rendu par sharp)", async () => {
    await withUser(async (env, sid) => {
      const png = await convertBytes(env, sid, { name: "dessin.svg", bytes: SMALL_SVG }, DEFAULT_OPTIONS);
      const info = await sharp(png).metadata();
      expect(info.format).toBe("png");
      expect(info.width).toBe(10);
      const pixel = await sharp(png).raw().toBuffer();
      expect([pixel[0], pixel[1], pixel[2]]).toEqual([255, 0, 0]);
    });
  });

  it("aller-retour BMP : PNG → BMP (bmp-js) → PNG", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng(16, 9);
      const bmp = await convertBytes(env, sid, { name: "image.png", bytes: png }, {
        ...DEFAULT_OPTIONS,
        format: "bmp",
      });
      expect(bmp.subarray(0, 2).toString("ascii")).toBe("BM");
      const decoded = bmpJs.decode(bmp);
      expect(decoded.width).toBe(16);
      expect(decoded.height).toBe(9);

      const back = await convertBytes(env, sid, { name: "image.bmp", bytes: bmp }, DEFAULT_OPTIONS);
      const info = await sharp(back).metadata();
      expect(info.format).toBe("png");
      expect(info.width).toBe(16);
      expect(info.height).toBe(9);
    });
  });

  it("aller-retour ICO : PNG → ICO (en-tête ICONDIR) → PNG, borné à 256 px", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng(32, 32);
      const ico = await convertBytes(env, sid, { name: "image.png", bytes: png }, {
        ...DEFAULT_OPTIONS,
        format: "ico",
      });
      // En-tête ICONDIR : réservé 0, type 1 (icône), une entrée.
      expect(ico.readUInt16LE(0)).toBe(0);
      expect(ico.readUInt16LE(2)).toBe(1);
      expect(ico.readUInt16LE(4)).toBe(1);
      expect(ico.subarray(22, 22 + 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);

      const back = await convertBytes(env, sid, { name: "icone.ico", bytes: ico }, DEFAULT_OPTIONS);
      const info = await sharp(back).metadata();
      expect(info.format).toBe("png");
      expect(info.width).toBe(32);
      expect(info.height).toBe(32);

      // 512 × 512 → ICO réduit à 256 × 256 (limite du conteneur).
      const big = await makePng(512, 512);
      const bigIco = await convertBytes(env, sid, { name: "big.png", bytes: big }, {
        ...DEFAULT_OPTIONS,
        format: "ico",
      });
      expect(bigIco[6]).toBe(0); // largeur stockée à 0 = 256
      const bigBack = await convertBytes(env, sid, { name: "big.ico", bytes: bigIco }, DEFAULT_OPTIONS);
      const bigInfo = await sharp(bigBack).metadata();
      expect(bigInfo.width).toBe(256);
      expect(bigInfo.height).toBe(256);
    });
  });

  it("réduit selon maxWidth/maxHeight sans jamais agrandir", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng(100, 50);
      const file = { name: "image.png", bytes: png };

      const shrunk = await convertBytes(env, sid, file, { ...DEFAULT_OPTIONS, maxWidth: 50 });
      const shrunkInfo = await sharp(shrunk).metadata();
      expect(shrunkInfo.width).toBe(50);
      expect(shrunkInfo.height).toBe(25);

      const tiny = await makePng(20, 10);
      const kept = await convertBytes(env, sid, { name: "tiny.png", bytes: tiny }, {
        ...DEFAULT_OPTIONS,
        maxWidth: 100,
      });
      const keptInfo = await sharp(kept).metadata();
      expect(keptInfo.width).toBe(20);
      expect(keptInfo.height).toBe(10);
    });
  });

  it("aplatit la transparence sur fond coloré (JPEG) — blanc par défaut", async () => {
    await withUser(async (env, sid) => {
      const transparent = await makePng(8, 8, { alpha: 0 });
      const file = { name: "trans.png", bytes: transparent };

      const red = await convertBytes(env, sid, file, {
        ...DEFAULT_OPTIONS,
        format: "jpeg",
        background: "#ff0000",
      });
      const redPixel = await sharp(red).raw().toBuffer();
      expect(redPixel[0]).toBeGreaterThan(200);
      expect(redPixel[1]).toBeLessThan(60);
      expect(redPixel[2]).toBeLessThan(60);

      const white = await convertBytes(env, sid, file, { ...DEFAULT_OPTIONS, format: "jpeg" });
      const whitePixel = await sharp(white).raw().toBuffer();
      expect(whitePixel[0]).toBeGreaterThan(200);
      expect(whitePixel[1]).toBeGreaterThan(200);
      expect(whitePixel[2]).toBeGreaterThan(200);
    });
  });

  it("grave l'orientation EXIF dans les pixels ; métadonnées supprimées ou conservées", async () => {
    await withUser(async (env, sid) => {
      // JPEG 100 × 50 avec orientation 6 (rotation 90°) : les pixels orientés
      // font 50 × 100.
      const jpeg = await makeOrientedJpeg(100, 50, 6);
      const file = { name: "orientation.jpg", bytes: jpeg };

      const stripped = await convertBytes(env, sid, file, { ...DEFAULT_OPTIONS, format: "png" });
      const strippedInfo = await sharp(stripped).metadata();
      expect(strippedInfo.width).toBe(50);
      expect(strippedInfo.height).toBe(100);
      expect(strippedInfo.orientation).toBeUndefined();

      const kept = await convertBytes(env, sid, file, {
        ...DEFAULT_OPTIONS,
        format: "png",
        stripMetadata: false,
      });
      const keptInfo = await sharp(kept).metadata();
      expect(keptInfo.width).toBe(50);
      expect(keptInfo.height).toBe(100);
      expect(keptInfo.orientation).toBe(1);
    });
  });

  it("l'estimation correspond exactement à la conversion", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng(24, 24);
      const file = { name: "image.png", bytes: png };
      const options: ConvertOptions = { ...DEFAULT_OPTIONS, format: "jpeg", quality: 60 };

      const estimated = await converterRequest(env, sid, "estimate", { files: [file], options });
      expect(estimated.status).toBe(200);
      const { bytes } = (await estimated.json()) as { bytes: number };

      const converted = await convertBytes(env, sid, file, options);
      expect(converted.length).toBe(bytes);
    });
  });

  it("nom de fichier générique dans Content-Disposition (jamais le nom d'origine)", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng(8, 8);
      const response = await converterRequest(env, sid, "convert", {
        files: [{ name: "vacances-secrete.png", bytes: png }],
        options: { ...DEFAULT_OPTIONS, format: "webp" },
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/webp");
      const disposition = response.headers.get("content-disposition") ?? "";
      expect(disposition).toContain("converted.webp");
      expect(disposition).not.toContain("vacances");
      expect(disposition).not.toContain("secrete");
    });
  });
});