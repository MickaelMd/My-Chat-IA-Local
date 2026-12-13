/**
 * Tests des erreurs du convertisseur d'image (phase 13) : session (401),
 * requête invalide (400), taille (413), format non reconnu (415), image
 * illisible (500) — tous les messages sont français et ne citent jamais le
 * nom du fichier. Plus le test de confidentialité : aucune écriture (dossier
 * `data/`, `os.tmpdir()`).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Env } from "../../conversations/test-utils.js";
import { buildEnv, registerUser, teardown } from "../../conversations/test-utils.js";
import { REPO_ROOT } from "../../config.js";
import {
  MISSING_OPTIONS_MESSAGE,
  MULTIPLE_FILES_MESSAGE,
  NO_FILE_MESSAGE,
  TOO_LARGE_MESSAGE,
  UNREADABLE_MESSAGE,
} from "./convert.js";
import { UNSUPPORTED_INPUT_MESSAGE } from "./formats.js";
import { DEFAULT_OPTIONS, converterRequest, makePng } from "./test-helpers.js";

/** Environnement de test avec un utilisateur connecté (`alice`). */
async function withUser(run: (env: Env, sid: string) => Promise<void>): Promise<void> {
  const env = await buildEnv({});
  try {
    const sid = await registerUser(env.app, "alice");
    await run(env, sid);
  } finally {
    await teardown(env);
  }
}

/** Liste récursive des fichiers d'un dossier (chemins relatifs triés). */
function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (current: string, prefix: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      // Dossier système illisible (EPERM/EACCES) : ignoré, on ne peut pas le
      // comparer de toute façon.
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) walk(path.join(current, entry.name), `${prefix}${entry.name}/`);
      else out.push(`${prefix}${entry.name}`);
    }
  };
  walk(dir, "");
  return out.sort();
}

describe("POST /api/tools/image-converter — erreurs", () => {
  it("exige une session (401), même avec un corps multipart complet", async () => {
    await withUser(async (env) => {
      const png = await makePng();
      for (const kind of ["estimate", "convert"] as const) {
        const empty = await fetch(`${env.baseUrl}/api/tools/image-converter/${kind}`, {
          method: "POST",
        });
        expect(empty.status).toBe(401);

        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(png)]), "photo.png");
        form.append("options", JSON.stringify(DEFAULT_OPTIONS));
        const full = await fetch(`${env.baseUrl}/api/tools/image-converter/${kind}`, {
          method: "POST",
          body: form,
        });
        expect(full.status).toBe(401);
      }
    });
  });

  it("refuse une requête sans fichier (400 français)", async () => {
    await withUser(async (env, sid) => {
      const response = await converterRequest(env, sid, "convert", { options: DEFAULT_OPTIONS });
      expect(response.status).toBe(400);
      expect((await response.json()) as { error: string }).toEqual({ error: NO_FILE_MESSAGE });
    });
  });

  it("refuse plusieurs fichiers dans la même requête (400)", async () => {
    await withUser(async (env, sid) => {
      const a = await makePng(4, 4);
      const b = await makePng(6, 6);
      const response = await converterRequest(env, sid, "convert", {
        files: [
          { name: "a.png", bytes: a },
          { name: "b.png", bytes: b },
        ],
        options: DEFAULT_OPTIONS,
      });
      expect(response.status).toBe(400);
      expect((await response.json()) as { error: string }).toEqual({ error: MULTIPLE_FILES_MESSAGE });
    });
  });

  it("refuse l'absence du champ options (400)", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng();
      const response = await converterRequest(env, sid, "convert", {
        files: [{ name: "photo.png", bytes: png }],
      });
      expect(response.status).toBe(400);
      expect((await response.json()) as { error: string }).toEqual({ error: MISSING_OPTIONS_MESSAGE });
    });
  });

  it("refuse des options invalides : JSON cassé, format inconnu, qualité, couleur", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng();
      const file = { name: "photo.png", bytes: png };

      const broken = await converterRequest(env, sid, "convert", {
        files: [file],
        options: "ceci-n-est-pas-du-json",
      });
      expect(broken.status).toBe(400);
      expect((await broken.json()) as { error: string }).toEqual({ error: "Options de conversion invalides." });

      const badFormat = await converterRequest(env, sid, "convert", {
        files: [file],
        options: { ...DEFAULT_OPTIONS, format: "pdf" },
      });
      expect(badFormat.status).toBe(400);
      expect((await badFormat.json()) as { error: string }).toEqual({ error: "Format de sortie inconnu." });

      for (const quality of [0, 101, 8.5]) {
        const badQuality = await converterRequest(env, sid, "estimate", {
          files: [file],
          options: { ...DEFAULT_OPTIONS, quality },
        });
        expect(badQuality.status).toBe(400);
      }

      const badColor = await converterRequest(env, sid, "convert", {
        files: [file],
        options: { ...DEFAULT_OPTIONS, format: "jpeg", background: "rouge" },
      });
      expect(badColor.status).toBe(400);
      expect((await badColor.json()) as { error: string }).toEqual({ error: "Couleur de fond invalide (format #rrggbb)." });
    });
  });

  it("refuse une requête non multipart (400 « Aucun fichier reçu. »)", async () => {
    await withUser(async (env, sid) => {
      const response = await fetch(`${env.baseUrl}/api/tools/image-converter/convert`, {
        method: "POST",
        headers: { cookie: sid, "Content-Type": "application/json" },
        body: JSON.stringify({ format: "png" }),
      });
      expect(response.status).toBe(400);
      expect((await response.json()) as { error: string }).toEqual({ error: NO_FILE_MESSAGE });
    });
  });

  it("refuse un fichier au-delà de 25 Mo (413 français)", async () => {
    await withUser(async (env, sid) => {
      const huge = Buffer.alloc(26 * 1024 * 1024, 0x41);
      const response = await converterRequest(env, sid, "convert", {
        files: [{ name: "énorme.png", bytes: huge }],
        options: DEFAULT_OPTIONS,
      });
      expect(response.status).toBe(413);
      expect((await response.json()) as { error: string }).toEqual({ error: TOO_LARGE_MESSAGE });
    });
  });

  it("refuse un format d'entrée non reconnu (415 français)", async () => {
    await withUser(async (env, sid) => {
      const response = await converterRequest(env, sid, "convert", {
        files: [{ name: "notes.txt", bytes: Buffer.from("du texte pas une image", "utf8") }],
        options: DEFAULT_OPTIONS,
      });
      expect(response.status).toBe(415);
      expect((await response.json()) as { error: string }).toEqual({ error: UNSUPPORTED_INPUT_MESSAGE });
    });
  });

  it("renvoie 500 sur une image corrompue (PNG et BMP)", async () => {
    await withUser(async (env, sid) => {
      const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const corruptPng = Buffer.concat([pngMagic, Buffer.alloc(64, 0xab)]);
      const corruptPngResponse = await converterRequest(env, sid, "convert", {
        files: [{ name: "corrompu.png", bytes: corruptPng }],
        options: DEFAULT_OPTIONS,
      });
      expect(corruptPngResponse.status).toBe(500);
      expect((await corruptPngResponse.json()) as { error: string }).toEqual({ error: UNREADABLE_MESSAGE });

      const corruptBmp = Buffer.from("BMxxxx");
      const corruptBmpResponse = await converterRequest(env, sid, "convert", {
        files: [{ name: "corrompu.bmp", bytes: corruptBmp }],
        options: DEFAULT_OPTIONS,
      });
      expect(corruptBmpResponse.status).toBe(500);
      expect((await corruptBmpResponse.json()) as { error: string }).toEqual({ error: "Fichier BMP illisible." });
    });
  });

  it("ne conserve aucune image : dossier data/ inchangé, aucun fichier neuf dans os.tmpdir()", async () => {
    await withUser(async (env, sid) => {
      const png = await makePng();
      const dataDir = path.join(REPO_ROOT, "data");
      const tmpDir = os.tmpdir();
      // Les dossiers `chat-local-test-*` / `chat-local-rp-test-*` appartiennent
      // aux autres suites de tests (créés/supprimés en parallèle par leurs
      // workers) : on les ignore pour ne comparer que ce que le convertisseur
      // pourrait écrire.
      const stable = (files: readonly string[]): string[] =>
        files.filter(
          (file) =>
            !file.startsWith("chat-local-test-") &&
            !file.startsWith("chat-local-rp-test-"),
        );
      const dataBefore = listFiles(dataDir);
      const tmpBefore = stable(listFiles(tmpDir));

      const estimated = await converterRequest(env, sid, "estimate", {
        files: [{ name: "confidentielle.png", bytes: png }],
        options: DEFAULT_OPTIONS,
      });
      expect(estimated.status).toBe(200);
      const converted = await converterRequest(env, sid, "convert", {
        files: [{ name: "confidentielle.png", bytes: png }],
        options: { ...DEFAULT_OPTIONS, format: "jpeg" },
      });
      expect(converted.status).toBe(200);

      expect(listFiles(dataDir)).toEqual(dataBefore);
      expect(stable(listFiles(tmpDir))).toEqual(tmpBefore);
    });
  });
});