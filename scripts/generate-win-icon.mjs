#!/usr/bin/env node
/**
 * Generates multi-resolution Windows .ico (16x16, 32x32, 48x48, 256x256 PNG-in-ICO)
 * matching the Career OS coral-orange (#FF7A45 -> #EA580C) emblem in public/favicon.svg.
 * Zero external image dependencies (pure Node.js zlib PNG encoding).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgba(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderCareerOsIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const margin = size * 0.05;
  const halfBox = size / 2 - margin;
  const cornerR = size * 0.22;

  const outerR = size * 0.30;
  const innerR = size * 0.165;
  const dotCx = size * 0.65;
  const dotCy = size * 0.50;
  const dotR = size * 0.068;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Signed distance to rounded rectangle
      const dx = Math.abs(x - cx) - (halfBox - cornerR);
      const dy = Math.abs(y - cy) - (halfBox - cornerR);
      const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - cornerR;

      let alpha = Math.max(0, Math.min(1, 0.7 - outside));
      if (alpha <= 0) continue;

      // Diagonal coral gradient: #FF8243 -> #EA580C -> #C2410C
      const t = (x + y) / (2 * size);
      let r = Math.round(255 * (1 - t) + 225 * t);
      let g = Math.round(132 * (1 - t) + 84 * t);
      let b = Math.round(72 * (1 - t) + 18 * t);

      // Subtle inner highlight border at top
      if (outside > -size * 0.03 && outside < 0 && y < size * 0.45) {
        r = Math.min(255, r + 18);
        g = Math.min(255, g + 18);
        b = Math.min(255, b + 12);
      }

      // White crisp geometric 'C' arc + accent career node dot
      const px = x - cx + size * 0.02;
      const py = y - cy;
      const dist = Math.hypot(px, py);
      const angle = Math.atan2(py, px); // radians -PI..PI, 0 is +X
      const inArcGap = Math.abs(angle) < 0.68; // ~39 deg opening on right
      const inC = dist <= outerR && dist >= innerR && !inArcGap;
      const inDot = Math.hypot(x - dotCx, y - dotCy) <= dotR;

      if (inC || inDot) {
        r = 255;
        g = 255;
        b = 255;
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = Math.round(alpha * 255);
    }
  }
  return rgba;
}

function buildIcoFromPngs(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICONDIR type = 1 (.ico)
  header.writeUInt16LE(count, 4);

  let offset = 6 + count * 16;
  const dirEntries = [];
  const blobs = [];

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // palette count
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    blobs.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...blobs]);
}

const sizes = [16, 32, 48, 256];
const pngEntries = sizes.map((size) => ({
  size,
  png: encodePngRgba(size, renderCareerOsIconRgba(size)),
}));

const outPath = path.resolve(process.cwd(), 'deploy', 'windows', 'career-os.ico');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, buildIcoFromPngs(pngEntries));
console.log(`Generated multi-resolution Windows icon (${sizes.join('px, ')}px) at ${outPath}`);
