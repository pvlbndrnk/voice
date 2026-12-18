// Generates the PWA icons (sound-wave bars on a sage background) without external tools.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x4f, 0x7a, 0x5c];
const FG = [0xf6, 0xf4, 0xef];
const BARS = [0.33, 0.6, 1, 0.66, 0.2]; // relative heights, mirrors the in-app logo

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x + 0.5, y + 0.5);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const clamp = (v) => Math.max(0, Math.min(1, v));

function roundRectCoverage(x, y, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x1 - r, x));
  const cy = Math.max(y0 + r, Math.min(y1 - r, y));
  const d = Math.hypot(x - cx, y - cy);
  return clamp(r - d + 0.5);
}

function draw(size, { full, artScale }) {
  const corner = full ? 0 : size * 0.22;
  const art = size * artScale;
  const barW = art * 0.12;
  const gap = (art - barW * BARS.length) / (BARS.length - 1);
  const left = (size - art) / 2;
  return png(size, (x, y) => {
    const bgCov = full ? 1 : roundRectCoverage(x, y, 0, 0, size, size, corner);
    let fg = 0;
    BARS.forEach((h, i) => {
      const bh = art * h;
      const bx0 = left + i * (barW + gap);
      const by0 = size / 2 - bh / 2;
      fg = Math.max(fg, roundRectCoverage(x, y, bx0, by0, bx0 + barW, by0 + bh, barW / 2));
    });
    const mix = (c) => Math.round(BG[c] * (1 - fg) + FG[c] * fg);
    return [mix(0), mix(1), mix(2), Math.round(255 * bgCov)];
  });
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', draw(192, { full: false, artScale: 0.56 }));
writeFileSync('public/icons/icon-512.png', draw(512, { full: false, artScale: 0.56 }));
writeFileSync('public/icons/icon-maskable-512.png', draw(512, { full: true, artScale: 0.46 }));
writeFileSync('public/icons/apple-touch-icon.png', draw(180, { full: true, artScale: 0.52 }));
console.log('icons written');
