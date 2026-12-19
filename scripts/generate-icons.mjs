import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(process.cwd());
const OUT_DIR = path.join(ROOT, 'public', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min = 0, max = 1) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function roundedBoxSDF(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function mixColor(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const tiles = [
    { qx: 0, qy: 0, base: [242, 62, 52], light: [255, 130, 118], dark: [176, 26, 22] },   // Red
    { qx: 1, qy: 0, base: [44, 152, 255], light: [122, 204, 255], dark: [20, 86, 196] },  // Blue
    { qx: 0, qy: 1, base: [255, 204, 28], light: [255, 240, 135], dark: [206, 136, 0] },  // Yellow
    { qx: 1, qy: 1, base: [56, 208, 72], light: [134, 244, 142], dark: [24, 138, 38] },   // Green
  ];

  const pad = 0.08;
  const gap = 0.028;
  const tileSize = (1 - pad * 2 - gap) / 2;
  const half = tileSize / 2;
  const cornerR = tileSize * 0.22;
  const studR = tileSize * 0.285;
  const aa = 1.6 / size;

  for (let y = 0; y < size; y++) {
    const py = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) / size;

      // Deep royal blue radial background matching app theme
      const distCenter = Math.hypot(px - 0.5, py - 0.42);
      const bgT = clamp(distCenter * 1.35);
      let col = mixColor([48, 66, 178], [20, 27, 94], bgT);

      for (const t of tiles) {
        const cx = pad + half + t.qx * (tileSize + gap);
        const cy = pad + half + t.qy * (tileSize + gap);

        // Soft drop shadow beneath brick
        const sdShadow = roundedBoxSDF(px, py - 0.022, cx, cy, half, half, cornerR);
        if (sdShadow < 0.025) {
          const sAlpha = (1 - smoothstep(-0.005, 0.025, sdShadow)) * 0.42;
          col = mixColor(col, [8, 12, 42], sAlpha);
        }

        // Main brick body
        const sd = roundedBoxSDF(px, py, cx, cy, half, half, cornerR);
        const mask = 1 - smoothstep(-aa, aa, sd);
        if (mask > 0.001) {
          const lx = (px - cx) / half; // -1..1
          const ly = (py - cy) / half; // -1..1

          // Vertical shading + bevel rim
          const bevel = clamp(-sd / (tileSize * 0.14));
          let bCol = mixColor(t.light, t.base, smoothstep(-0.9, 0.35, ly));
          bCol = mixColor(bCol, t.dark, smoothstep(0.35, 1.0, ly) * 0.85);

          // Glossy rim highlight along top/left, shadow along bottom/right
          const topLeftGlow = clamp((-ly * 0.7 - lx * 0.3) * 0.55 + 0.15) * (1 - bevel) * 0.75;
          bCol = mixColor(bCol, [255, 255, 255], topLeftGlow);
          const bottomDark = clamp((ly * 0.8 + lx * 0.2) * 0.65) * (1 - bevel) * 0.55;
          bCol = mixColor(bCol, t.dark, bottomDark);

          // Bottom lip crease
          const lip = smoothstep(0.72, 0.86, ly);
          bCol = mixColor(bCol, t.dark, lip * 0.5);

          // Stud cast shadow
          const sdStudShadow = Math.hypot(px - (cx + 0.012), py - (cy + 0.02)) - studR;
          const studShadowA = (1 - smoothstep(-aa, studR * 0.28, sdStudShadow)) * 0.42;
          bCol = mixColor(bCol, t.dark, studShadowA);

          // Raised circular stud
          const sdStud = Math.hypot(px - cx, py - cy) - studR;
          const studMask = 1 - smoothstep(-aa, aa, sdStud);
          if (studMask > 0.001) {
            const sx = (px - cx) / studR;
            const sy = (py - cy) / studR;
            const sr = Math.hypot(sx, sy);

            let sCol = mixColor(t.light, t.base, smoothstep(-0.85, 0.75, sy * 0.8 + sx * 0.2));
            sCol = mixColor(sCol, t.dark, smoothstep(0.45, 1.0, sy) * 0.45);

            // Outer stud edge ring
            const edgeRing = smoothstep(0.74, 0.96, sr);
            sCol = mixColor(sCol, mixColor(t.light, t.dark, smoothstep(-0.3, 0.5, sy)), edgeRing * 0.65);

            // Specular glossy highlight dot
            const specDist = Math.hypot(sx + 0.34, sy + 0.36);
            const spec = Math.exp(-specDist * specDist * 11) * 0.88;
            sCol = mixColor(sCol, [255, 255, 255], spec);

            bCol = mixColor(bCol, sCol, studMask);
          }

          col = mixColor(col, bCol, mask);
        }
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(clamp(col[0] / 255) * 255);
      rgba[idx + 1] = Math.round(clamp(col[1] / 255) * 255);
      rgba[idx + 2] = Math.round(clamp(col[2] / 255) * 255);
      rgba[idx + 3] = 255;
    }
  }

  return encodePNG(size, size, rgba);
}

const targets = [
  { name: 'apple-touch-icon.png', size: 180 },
  { name: 'icon-192.png', size: 192 },
  { name: 'icon-512.png', size: 512 },
  { name: 'favicon.png', size: 64 },
];

for (const t of targets) {
  const out = path.join(OUT_DIR, t.name);
  fs.writeFileSync(out, renderIcon(t.size));
}
console.log(`Generated ${targets.length} Block Blaster PNG icons in public/icons/`);
