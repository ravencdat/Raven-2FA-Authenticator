// Draws the app icons as PNG files with no dependencies (Node 18+).
// Usage: node scripts/make-icons.mjs
// Writes icons/icon-192.png, icons/icon-512.png, icons/icon-maskable-512.png
// and assets/icon-only.png (1024 px, used for the Windows and Android icons).
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const BG = [22, 23, 26], WHITE = [255, 255, 255], ACCENT = [124, 156, 255];

// Shield outline and check mark, in a 64×64 design space (same as icons/icon.svg).
const shield = [[32, 12], [47, 18], [47, 29]];
for (let i = 1; i <= 10; i++) { const t = i / 10; shield.push([47 - 15 * t, 29 + 21 * Math.sin(t * Math.PI / 2)]); }
for (let i = 1; i <= 10; i++) { const t = i / 10; shield.push([32 - 15 * t, 50 - 21 * (1 - Math.cos(t * Math.PI / 2))]); }
shield.push([17, 18], [32, 12]);
const check = [[25, 31.5], [30, 36.5], [39, 26.5]];

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function lineDist(px, py, pts) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(px, py, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  return d;
}
function inRoundedSquare(x, y, size, r) {
  const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r);
  return Math.hypot(x - cx, y - cy) <= r;
}

function draw(size, maskable) {
  const k = maskable ? 0.72 : 1;              // maskable icons keep the art inside the safe zone
  const half = 3.5 / 2;                        // stroke half-width in design units
  const SS = 3;                                // 3×3 supersampling for smooth edges
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = x + (sx + 0.5) / SS, fy = y + (sy + 0.5) / SS;
          if (!maskable && !inRoundedSquare(fx, fy, size, size * 0.25)) continue;
          // pixel -> design space
          const ux = 32 + (fx - size / 2) / size * 64 / k, uy = 32 + (fy - size / 2) / size * 64 / k;
          const c = lineDist(ux, uy, check) <= half ? ACCENT : lineDist(ux, uy, shield) <= half ? WHITE : BG;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = SS * SS, i = (y * size + x) * 4, cov = a / 255;
      if (cov) { px[i] = Math.round(r / cov); px[i + 1] = Math.round(g / cov); px[i + 2] = Math.round(b / cov); }
      px[i + 3] = Math.round(a / n);
    }
  }
  return px;
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(size, rgba) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync(root + "icons", { recursive: true });
mkdirSync(root + "assets", { recursive: true });
for (const [file, size, maskable] of [
  ["icons/icon-192.png", 192, false],
  ["icons/icon-512.png", 512, false],
  ["icons/icon-maskable-512.png", 512, true],
  ["assets/icon-only.png", 1024, true],
]) {
  writeFileSync(root + file, png(size, draw(size, maskable)));
  console.log("wrote", file);
}
