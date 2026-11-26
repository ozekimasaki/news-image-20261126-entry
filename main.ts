// news-image-20261126 entry (Node 22+, standard library only).
//
// The poster for Thursday 26 November 2026 sits beside this file as
// entry.png: a 1024x1024 front page, five lead stories plus ten more
// headlines, all text drawn as HTML type over generated illustrations.
// This program proves the PNG is whole and inside the bounty limits,
// then copies it to the output directory and checks the copy matches.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_BYTES = 1024 * 1024; // 1 MiB
const MAX_EDGE = 1024;

// CRC-32 table for the IEEE polynomial, built once at startup.
const table = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let value = i;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  table[i] = value >>> 0;
}

function crc32(chunk: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of chunk) {
    crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface PosterSize {
  width: number;
  height: number;
}

// Walk the PNG chunk by chunk. Every chunk's stored CRC must match the
// CRC computed over its type and data, the first chunk must be IHDR,
// at least one IDAT must appear, and IEND must close the file.
function validatePoster(png: Buffer): PosterSize {
  const magic = Buffer.from(SIGNATURE);
  if (png.length < 8 || !png.subarray(0, 8).equals(magic)) {
    throw new Error("entry.png does not start with the PNG signature");
  }
  let cursor = 8;
  let size: PosterSize | null = null;
  let sawData = false;
  let lastType = "";
  let first = true;
  while (cursor + 8 <= png.length) {
    const length = png.readUInt32BE(cursor);
    const type = png.toString("latin1", cursor + 4, cursor + 8);
    if (first && type !== "IHDR") {
      throw new Error(`first chunk is ${type}, expected IHDR`);
    }
    first = false;
    const bodyStart = cursor + 8;
    const bodyEnd = bodyStart + length;
    if (bodyEnd + 4 > png.length) {
      throw new Error(`chunk ${type} overruns the end of entry.png`);
    }
    const expected = crc32(
      Buffer.concat([png.subarray(cursor + 4, cursor + 8), png.subarray(bodyStart, bodyEnd)]),
    );
    if (png.readUInt32BE(bodyEnd) !== expected) {
      throw new Error(`chunk ${type} has a bad CRC-32`);
    }
    if (type === "IHDR") {
      size = { width: png.readUInt32BE(bodyStart), height: png.readUInt32BE(bodyStart + 4) };
      const bitDepth = png.readUInt8(bodyStart + 8);
      const colorType = png.readUInt8(bodyStart + 9);
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
        throw new Error(
          `IHDR expects 8-bit RGB or RGBA, found depth ${bitDepth} color type ${colorType}`,
        );
      }
    } else if (type === "IDAT") {
      sawData = true;
    }
    lastType = type;
    cursor = bodyEnd + 4;
  }
  if (cursor !== png.length) {
    throw new Error("bytes follow the final chunk");
  }
  if (lastType !== "IEND") {
    throw new Error("entry.png does not end with an IEND chunk");
  }
  if (size === null) {
    throw new Error("no IHDR chunk found in entry.png");
  }
  if (!sawData) {
    throw new Error("no IDAT chunk found in entry.png");
  }
  return size;
}

const poster = readFileSync(new URL("./entry.png", import.meta.url));
if (poster.length > MAX_BYTES) {
  throw new Error(`entry.png is ${poster.length} bytes, over the 1 MiB limit`);
}
const size = validatePoster(poster);
if (size.width > MAX_EDGE || size.height > MAX_EDGE) {
  throw new Error(`entry.png is ${size.width}x${size.height}, over the 1024x1024 limit`);
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
const destination = join(outDir, "entry.png");
copyFileSync(new URL("./entry.png", import.meta.url), destination);
const written = readFileSync(destination);
if (!written.equals(poster)) {
  throw new Error("the copied entry.png differs from the poster");
}
console.log(`poster OK: ${size.width}x${size.height}, ${poster.length} bytes`);
console.log(`wrote ${destination}, verified byte-for-byte`);
