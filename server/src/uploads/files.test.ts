import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALLOWED_MIMES,
  TOO_LARGE_ERROR,
  UNSUPPORTED_TYPE_ERROR,
  UPLOAD_MAX_BYTES,
  deleteUploadFiles,
  extensionForMime,
  randomFileName,
  uploadPath,
} from "./files.js";

describe("extensionForMime", () => {
  it("accepte png, jpeg et webp", () => {
    expect(extensionForMime("image/png")).toBe(".png");
    expect(extensionForMime("image/jpeg")).toBe(".jpg");
    expect(extensionForMime("image/webp")).toBe(".webp");
  });

  it("refuse tout autre type", () => {
    expect(extensionForMime("image/gif")).toBeNull();
    expect(extensionForMime("application/pdf")).toBeNull();
    expect(extensionForMime("")).toBeNull();
    // Proximity trompeuse : seul le mime exact compte.
    expect(extensionForMime("IMAGE/PNG")).toBeNull();
  });

  it("couvre tous les mimes autorisés", () => {
    for (const mime of Object.keys(ALLOWED_MIMES)) {
      expect(extensionForMime(mime)).not.toBeNull();
    }
  });
});

describe("randomFileName", () => {
  it("produit un nom unique terminé par l'extension", () => {
    const first = randomFileName(".png");
    const second = randomFileName(".png");
    expect(first).not.toBe(second);
    expect(first.endsWith(".png")).toBe(true);
    expect(first).toMatch(/^[0-9a-f-]{36}\.png$/);
  });
});

describe("uploadPath", () => {
  it("place le fichier dans DATA_DIR/uploads", () => {
    expect(uploadPath("/data", "abc.png")).toBe(path.join("/data", "uploads", "abc.png"));
  });
});

describe("deleteUploadFiles", () => {
  it("ne lève pas sur un fichier absent", () => {
    expect(() => deleteUploadFiles([path.join(path.sep, "n", "e", "x", "iste.png")])).not.toThrow();
  });
});

describe("constantes", () => {
  it("borne à 10 Mo", () => {
    expect(UPLOAD_MAX_BYTES).toBe(10 * 1024 * 1024);
    expect(TOO_LARGE_ERROR).toContain("10 Mo");
    expect(UNSUPPORTED_TYPE_ERROR).toContain("PNG");
  });
});