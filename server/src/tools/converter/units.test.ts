/**
 * Tests unitaires du convertisseur d'image (phase 13) : détection du format
 * d'entrée (octets magiques), conteneur ICO (lecture/écriture) et pont BMP
 * (`bmp-js` ↔ sharp), sans passer par les routes HTTP.
 */

import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  OUTPUT_FORMATS,
  sniffInputFormat,
} from "./formats.js";
import {
  ConverterError,
  ICO_MAX_SIZE,
  parseIcoPayload,
  wrapIcoDibAsBmp,
  writeIco,
} from "./ico.js";
import { decodeBmpForSharp, encodeBmpFromSharp } from "./bmp.js";

/** Octets « ftyp » d'un conteneur ISO-BMFF avec la marque donnée. */
function isoBmff(brand: string): Buffer {
  return Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftyp"), Buffer.from(brand, "ascii")]);
}

describe("sniffInputFormat (octets magiques)", () => {
  it("reconnaît les formats binaires courants", () => {
    expect(sniffInputFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3, 4, 5]))).toBe("jpeg");
    expect(sniffInputFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe("png");
    expect(sniffInputFormat(Buffer.from("GIF89a……"))).toBe("gif");
    expect(sniffInputFormat(Buffer.from("GIF87a……"))).toBe("gif");
    expect(sniffInputFormat(Buffer.from("BM……"))).toBe("bmp");
    expect(sniffInputFormat(Buffer.from("RIFFxxxxWEBPxxxx"))).toBe("webp");
    expect(sniffInputFormat(Buffer.from([0x49, 0x49, 0x2a, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("tiff");
    expect(sniffInputFormat(Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("tiff");
  });

  it("reconnaît ICO (type 1 et 2) et les marques AVIF/HEIC", () => {
    expect(sniffInputFormat(Buffer.from([0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0]))).toBe("ico");
    expect(sniffInputFormat(Buffer.from([0, 0, 2, 0, 1, 0, 0, 0, 0, 0, 0, 0]))).toBe("ico");
    expect(sniffInputFormat(isoBmff("avif"))).toBe("avif");
    expect(sniffInputFormat(isoBmff("mif1"))).toBe("heic");
    expect(sniffInputFormat(isoBmff("heic"))).toBe("heic");
  });

  it("reconnaît SVG (déclaration XML, balise, BOM) et refuse le reste", () => {
    expect(sniffInputFormat(Buffer.from('<?xml version="1.0"?>\n<svg xmlns="..."/>'))).toBe("svg");
    expect(sniffInputFormat(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBe("svg");
    expect(sniffInputFormat(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("<svg></svg>")])))
      .toBe("svg");
    expect(sniffInputFormat(Buffer.from("du texte simple", "utf8"))).toBeNull();
    expect(sniffInputFormat(Buffer.from([0, 1, 2, 3]))).toBeNull();
  });

  it("la matrice de sortie contient les 8 formats avec mime et extension", () => {
    expect(Object.keys(OUTPUT_FORMATS).sort()).toEqual(
      ["avif", "bmp", "gif", "ico", "jpeg", "png", "tiff", "webp"].sort(),
    );
    expect(OUTPUT_FORMATS.jpeg.mime).toBe("image/jpeg");
    expect(OUTPUT_FORMATS.ico.extension).toBe("ico");
  });
});

describe("conteneur ICO", () => {
  it("writeIco pose un en-tête ICONDIR + une entrée PNG (256 stocké à 0)", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const ico = writeIco(png, 300, 256);
    expect(ico.readUInt16LE(0)).toBe(0); // réservé
    expect(ico.readUInt16LE(2)).toBe(1); // type : icône
    expect(ico.readUInt16LE(4)).toBe(1); // une entrée
    expect(ico[6]).toBe(0); // 300 > 256 → 0 (256)
    expect(ico[7]).toBe(0); // 256 → 0
    expect(ico[8]).toBe(0); // nombre de couleurs
    expect(ico.readUInt16LE(10)).toBe(1); // plans
    expect(ico.readUInt16LE(12)).toBe(32); // bits par pixel
    expect(ico.readUInt32LE(14)).toBe(png.length); // taille du payload
    expect(ico.readUInt32LE(18)).toBe(22); // décalage du payload
    expect(ico.subarray(22).equals(png)).toBe(true);
  });

  it("parseIcoPayload choisit l'entrée de plus grande surface (PNG ou DIB)", () => {
    // Deux entrées : un petit DIB (4 × 4) et un grand PNG (8 × 8).
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const dib = Buffer.alloc(40 + 16);
    dib.writeUInt32LE(40, 0);
    dib.writeInt32LE(4, 4);
    dib.writeInt32LE(8, 8); // 2 × 2 image (AND mask inclus)
    dib.writeUInt16LE(1, 12);
    dib.writeUInt16LE(32, 14);
    // ICONDIR = 6 o, puis 2 entrées de 16 o : les payloads démarrent à 38.
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(2, 4); // deux entrées
    const entry1 = Buffer.alloc(16); // DIB 4 × 4
    entry1[0] = 4;
    entry1[1] = 4;
    entry1.writeUInt32LE(dib.length, 8);
    entry1.writeUInt32LE(6 + 32, 12);
    const entry2 = Buffer.alloc(16); // PNG 8 × 8
    entry2[0] = 8;
    entry2[1] = 8;
    entry2.writeUInt32LE(png.length, 8);
    entry2.writeUInt32LE(6 + 32 + dib.length, 12);
    const ico = Buffer.concat([header, entry1, entry2, dib, png]);

    const payload = parseIcoPayload(ico);
    expect(payload.kind).toBe("png");
    expect(payload.data.equals(png)).toBe(true);
  });

  it("refuse un ICO invalide (500) et encapsule un DIB en BMP (hauteur ÷ 2)", () => {
    expect(() => parseIcoPayload(Buffer.alloc(10))).toThrow(ConverterError);
    expect(() => parseIcoPayload(Buffer.from([1, 0, 1, 0, 1, 0]))).toThrow(ConverterError);

    const dib = Buffer.alloc(40 + 8);
    dib.writeUInt32LE(40, 0);
    dib.writeInt32LE(2, 4);
    dib.writeInt32LE(4, 8); // 2 × 2 image
    const bmp = wrapIcoDibAsBmp(dib);
    expect(bmp.subarray(0, 2).toString("ascii")).toBe("BM");
    expect(bmp.readUInt32LE(2)).toBe(bmp.length); // taille totale
    expect(bmp.readUInt32LE(10)).toBe(54); // décalage des pixels
    expect(bmp.readInt32LE(14 + 8)).toBe(2); // hauteur ramenée à l'image
    expect(() => wrapIcoDibAsBmp(Buffer.alloc(20))).toThrow(ConverterError);
  });

  it("ICO_MAX_SIZE borne la réduction à 256", () => {
    expect(ICO_MAX_SIZE).toBe(256);
  });
});

describe("pont BMP (bmp-js ↔ sharp)", () => {
  it("encode puis décode une image sans perte de couleur", async () => {
    // 2 × 1 : rouge puis vert en RGBA → BMP 24 bits → RGBA décodé.
    const rgba = Buffer.from([255, 0, 0, 255, 0, 255, 0, 255]);
    const encoded = await encodeBmpFromSharp(
      sharp(rgba, { raw: { width: 2, height: 1, channels: 4 } }),
    );
    expect(encoded.subarray(0, 2).toString("ascii")).toBe("BM");

    const decoded = await decodeBmpForSharp(encoded);
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(1);
    expect([...decoded.data.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...decoded.data.subarray(4, 8)]).toEqual([0, 255, 0, 255]);
  });

  it("refuse un BMP illisible (500)", async () => {
    await expect(decodeBmpForSharp(Buffer.from("BMxxxx"))).rejects.toThrow(ConverterError);
  });
});