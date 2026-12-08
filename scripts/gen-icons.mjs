import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT = path.resolve('icons');
fs.mkdirSync(OUT, { recursive: true });

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = crcTable[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const body = Buffer.concat([name, data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function inTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

const starPoints = (() => {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? 38 : 16;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  return pts;
})();

function inPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const ornaments = [
  [188, 246, 7, [255, 205, 110]],
  [318, 274, 6, [255, 96, 86]],
  [236, 330, 6.5, [244, 239, 226]],
  [318, 386, 7, [84, 214, 180]],
  [168, 392, 6, [255, 205, 110]],
  [258, 428, 6.5, [255, 96, 86]],
  [352, 452, 6, [244, 239, 226]],
];

const snowDots = [];
let seed = 7;
function nextRand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
for (let i = 0; i < 46; i += 1) {
  snowDots.push([nextRand() * 512, nextRand() * 512, 1 + nextRand() * 2.2]);
}

function sample(x, y, pad) {
  const scale = (1 - pad) * (512 / 512);
  const px = (x - 256) / scale + 256;
  const py = (y - 256) / scale + 256;

  const r = Math.hypot(px - 256, py - 300);
  const glow = Math.max(0, 1 - r / 300);
  let col = [
    4 + glow * 10 + Math.max(0, 1 - Math.hypot(px - 256, py - 120) / 260) * 16,
    10 + glow * 24 + Math.max(0, 1 - Math.hypot(px - 256, py - 120) / 260) * 30,
    18 + glow * 34,
  ];

  const ringD = Math.abs(Math.hypot(px - 256, py - 262) - 214);
  if (ringD < 1.6) col = [196, 154, 86];

  const nearStar = Math.hypot(px - 256, py - 116);
  if (nearStar < 96) {
    const g = Math.pow(Math.max(0, 1 - nearStar / 96), 2) * 0.75;
    col = [col[0] + 255 * g, col[1] + 205 * g, col[2] + 110 * g];
  }

  const triangles = [
    [256, 128, 178, 258, 334, 258],
    [256, 212, 148, 350, 364, 350],
    [256, 300, 112, 448, 400, 448],
  ];
  for (let i = 0; i < triangles.length; i += 1) {
    const [ax, ay, bx, by, cx2, cy2] = triangles[i];
    if (inTriangle(px, py, ax, ay, bx, by, cx2, cy2)) {
      const grad = Math.max(0, Math.min(1, (py - ay) / (cy2 - ay)));
      col = [
        20 + (1 - grad) * 34 + i * 3,
        84 + (1 - grad) * 74 + i * 4,
        58 + (1 - grad) * 42,
      ];
    }
  }

  if (px > 238 && px < 274 && py > 446 && py < 486) col = [92, 58, 30];

  for (const [ox, oy, radius, color] of ornaments) {
    if (Math.hypot(px - ox, py - oy) < radius) {
      const shade = 0.72 + 0.28 * Math.max(0, 1 - Math.hypot(px - ox + 1.6, py - oy + 2) / radius);
      col = [color[0] * shade, color[1] * shade, color[2] * shade];
    }
  }

  const local = [px - 256, py - 116];
  if (inPolygon(local[0], local[1], starPoints)) col = [255, 240, 178];

  for (const [sx, sy, radius] of snowDots) {
    if (Math.hypot(px - sx, py - sy) < radius) col = [232, 244, 255];
  }

  const edge = Math.hypot(px - 256, py - 256);
  const vignette = Math.max(0, Math.min(1, (edge - 190) / 90));
  col = col.map((v) => v * (1 - vignette * 0.35));

  return col;
}

function drawIcon(size, pad = 0) {
  const data = Buffer.alloc(size * size * 4);
  const ss = 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const [cr, cg, cb] = sample(
            ((x + (sx + 0.5) / ss) / size) * 512,
            ((y + (sy + 0.5) / ss) / size) * 512,
            pad
          );
          r += cr;
          g += cg;
          b += cb;
        }
      }
      const n = ss * ss;
      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, Math.round(r / n)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(g / n)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(b / n)));
      data[i + 3] = 255;
    }
  }
  return encodePng(size, size, data);
}

fs.writeFileSync(path.join(OUT, 'icon-192.png'), drawIcon(192));
fs.writeFileSync(path.join(OUT, 'icon-512.png'), drawIcon(512));
fs.writeFileSync(path.join(OUT, 'icon-maskable-512.png'), drawIcon(512, 0.12));
fs.writeFileSync(path.join(OUT, 'apple-touch-icon.png'), drawIcon(180));

console.log('icons written to', OUT);
