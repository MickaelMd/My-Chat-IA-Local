/**
 * Helpers des tests du convertisseur d'image (phase 13) : images de test
 * générées en mémoire (sharp) et requêtes multipart vers les routes.
 */

import sharp from "sharp";
import type { ConvertOptions } from "@chat-local/shared";
import type { Env } from "../../conversations/test-utils.js";

/** PNG uni coloré, avec ou sans canal alpha (`alpha` en 0–1). */
export async function makePng(
  width = 8,
  height = 8,
  opts: { alpha?: number; background?: { r: number; g: number; b: number } } = {},
): Promise<Buffer> {
  const background = opts.background ?? { r: 30, g: 120, b: 220 };
  const create =
    opts.alpha === undefined
      ? { width, height, channels: 3 as const, background }
      : { width, height, channels: 4 as const, background: { ...background, alpha: opts.alpha } };
  return sharp({ create }).png().toBuffer();
}

/** JPEG avec balise EXIF d'orientation (pour tester `autoOrient`). */
export async function makeOrientedJpeg(
  width = 100,
  height = 50,
  orientation = 6,
): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .jpeg()
    .withMetadata({ orientation })
    .toBuffer();
}

/** SVG minimal : rectangle rouge 10 × 10. */
export const SMALL_SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#ff0000"/></svg>',
);

/** GIF animé 2 frames (4 × 4) : rouge puis bleu. */
export async function makeAnimatedGif(): Promise<Buffer> {
  const frame = (r: number, g: number, b: number) =>
    sharp({ create: { width: 4, height: 4, channels: 3, background: { r, g, b } } })
      .png()
      .toBuffer();
  return sharp([await frame(255, 0, 0), await frame(0, 0, 255)], {
    join: { animated: true },
  })
    .gif()
    .toBuffer();
}

/** Réglages par défaut des tests de conversion. */
export const DEFAULT_OPTIONS: ConvertOptions = {
  format: "png",
  quality: 90,
  lossless: false,
  stripMetadata: true,
};

interface TestFile {
  name: string;
  bytes: Buffer;
  type?: string;
}

/** POST multipart vers estimate/convert ; renvoie la réponse brute (fetch). */
export async function converterRequest(
  env: Env,
  sid: string,
  kind: "estimate" | "convert",
  init: { files?: TestFile[]; options?: unknown } = {},
): Promise<Response> {
  const form = new FormData();
  for (const file of init.files ?? []) {
    form.append(
      "file",
      new Blob([new Uint8Array(file.bytes)], { type: file.type ?? "application/octet-stream" }),
      file.name,
    );
  }
  if (init.options !== undefined) {
    form.append("options", typeof init.options === "string" ? init.options : JSON.stringify(init.options));
  }
  return fetch(`${env.baseUrl}/api/tools/image-converter/${kind}`, {
    method: "POST",
    headers: { cookie: sid },
    body: form,
  });
}