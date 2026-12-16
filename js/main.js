import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const css = (hex, alpha = 1) => {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;
};

const MOBILE = window.matchMedia('(pointer: coarse)').matches || innerWidth < 760;
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const PHOTO_LIMIT = 24;
const PHOTO_RADIUS = 2.86;
const PHOTO_MIN_Y = 0.62;
const PHOTO_MAX_Y = 3.92;

const DEFAULT_CONFIG = Object.freeze({
  recipient: '小邓姐姐',
  title: '献给小邓姐姐的圣诞树',
  subtitle: '愿这棵树，替我把祝福慢慢说给你听',
  message: '圣诞快乐，小邓姐姐。',
  signature: 'To 小邓姐姐',
  fileName: '给小邓姐姐的圣诞树',
  theme: 0,
  intro: true,
  photos: [],
});

function readGiftConfig() {
  try {
    const el = document.querySelector('#gift-config');
    if (!el) return {};
    const parsed = JSON.parse(el.textContent || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function autoPhotoPosition(index, count) {
  if (count <= 6) {
    const spread = count === 1 ? 0 : Math.min(2.55, 0.55 * (count - 1) + 1.1);
    const angle = (count === 1 ? 0 : -spread / 2 + (spread * index) / (count - 1)) - 0.12;
    const anchorY = 1.62 + (index % 2 ? 0.14 : 0) + Math.sin(index * 2.1) * 0.06;
    return {
      angle: clamp((angle * 180) / Math.PI, -180, 180),
      height: clamp(((anchorY - PHOTO_MIN_Y) / (PHOTO_MAX_Y - PHOTO_MIN_Y)) * 100, 0, 100),
    };
  }

  const tiers = count <= 12 ? 2 : 3;
  const perRow = Math.ceil(count / tiers);
  const row = Math.floor(index / perRow);
  const rowCount = Math.min(perRow, count - row * perRow);
  const rowIndex = index - row * perRow;
  const span = count <= 12 ? 136 : 144;
  const baseHeights = count <= 12 ? [27, 71] : [16, 50, 82];
  const angle = rowCount === 1 ? 0 : -span / 2 + (span * rowIndex) / (rowCount - 1);
  return {
    angle,
    height: clamp(baseHeights[row] + Math.sin(index * 2.1) * 1.5, 0, 100),
  };
}

function photoWidthForCount(count) {
  if (count <= 6) {
    const spread = count === 1 ? 0 : Math.min(2.55, 0.55 * (count - 1) + 1.1);
    return clamp(((PHOTO_RADIUS * spread) / Math.max(count, 1)) * 0.82, 0.78, 1.18);
  }
  const tiers = count <= 12 ? 2 : 3;
  const perRow = Math.ceil(count / tiers);
  const span = ((count <= 12 ? 136 : 144) * Math.PI) / 180;
  const spacing = (PHOTO_RADIUS * span) / Math.max(perRow, 1);
  const density = count <= 12 ? 0.82 : count <= 18 ? 0.5 : 0.58;
  return clamp(spacing * density, 0.5, 1.02);
}

function configHash(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

const RAW_CONFIG = readGiftConfig();
const CONFIGURED = Object.keys(RAW_CONFIG).length > 0;
const CONFIG = { ...DEFAULT_CONFIG, ...RAW_CONFIG };

CONFIG.recipient = cleanText(CONFIG.recipient, 16) || DEFAULT_CONFIG.recipient;
CONFIG.title = cleanText(CONFIG.title, 40) || `献给${CONFIG.recipient}的圣诞树`;
CONFIG.subtitle = cleanText(CONFIG.subtitle, 60);
CONFIG.message = cleanText(CONFIG.message, 80);
CONFIG.signature = cleanText(CONFIG.signature, 24);
CONFIG.fileName =
  cleanText(CONFIG.fileName, 40).replace(/[\\/:*?"<>|]/g, '') || `送给${CONFIG.recipient}的圣诞树`;
CONFIG.intro = RAW_CONFIG.intro !== false;
CONFIG.photos = Array.isArray(RAW_CONFIG.photos)
  ? RAW_CONFIG.photos
      .filter((item) => item && typeof item.src === 'string' && /^data:image\//i.test(item.src))
      .slice(0, PHOTO_LIMIT)
      .map((item) => ({
        src: item.src,
        caption: cleanText(item.caption, 40),
        angle:
          typeof item.angle === 'number' && Number.isFinite(item.angle)
            ? clamp(item.angle, -180, 180)
            : null,
        height:
          typeof item.height === 'number' && Number.isFinite(item.height)
            ? clamp(item.height, 0, 100)
            : null,
      }))
  : [];

const STORE_SUFFIX = CONFIGURED ? `:${configHash(`${CONFIG.recipient}|${CONFIG.title}`)}` : '';
const STORE = {
  intro: `xd-tree-first-open-v1${STORE_SUFFIX}`,
  theme: `xd-tree-theme-v1${STORE_SUFFIX}`,
  sound: 'xd-tree-sound-v1',
};

const THEMES = [
  {
    name: '暖金',
    foliage: [0x123f2d, 0x2b7f58, 0x74d295, 0xd8b878],
    garland: [0xffd07a, 0xff6f54],
    ornaments: [0xffcf6b, 0xff5f56, 0xf6efe2, 0x54d6b4, 0xc28bff],
    star: 0xffe2a0,
    glow: 0xffa64d,
    bg: ['#040b14', '#0a1f2d', '#04090f'],
    fog: 0x04090f,
    ground: 0x07131a,
    snow: 0xdff1ff,
    light: 0xffc37a,
  },
  {
    name: '冰蓝',
    foliage: [0x0f3f50, 0x2f8fa6, 0x86dbe8, 0xd0edf5],
    garland: [0xc4f1ff, 0x7f9dff],
    ornaments: [0xcfefff, 0x8fb8ff, 0xffffff, 0x7ce8d4, 0xb79cff],
    star: 0xe8f8ff,
    glow: 0x69c6ff,
    bg: ['#020610', '#081c2f', '#02060c'],
    fog: 0x02060c,
    ground: 0x050f18,
    snow: 0xf2fbff,
    light: 0x94d4ff,
  },
  {
    name: '莓果',
    foliage: [0x17453a, 0x4a8449, 0xa8cc78, 0xefb3c4],
    garland: [0xffa9c2, 0xffd166],
    ornaments: [0xff8fb1, 0xffd166, 0xfff3e0, 0x9be0c0, 0xff6b6b],
    star: 0xffd8e6,
    glow: 0xff7fa8,
    bg: ['#0a0410', '#281129', '#07040b'],
    fog: 0x07040b,
    ground: 0x120814,
    snow: 0xffeaf3,
    light: 0xffa8c8,
  },
];

function normalizeTheme(index) {
  return ((index % THEMES.length) + THEMES.length) % THEMES.length;
}

function readThemeIndex(fallback = null) {
  try {
    const raw = localStorage.getItem(STORE.theme);
    if (raw == null) return fallback;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? normalizeTheme(n) : fallback;
  } catch {
    return fallback;
  }
}

const storedTheme = readThemeIndex();
const configuredTheme = Number(RAW_CONFIG.theme);
let themeIndex =
  storedTheme ?? (Number.isFinite(configuredTheme) ? normalizeTheme(configuredTheme) : 0);
let theme = THEMES[themeIndex];

document.title = CONFIG.title;
const heroTitleEl = document.querySelector('.hero h1');
const heroSubEl = document.querySelector('.hero-sub');
if (heroTitleEl) heroTitleEl.textContent = CONFIG.title;
if (heroSubEl) {
  heroSubEl.textContent = CONFIG.subtitle;
  heroSubEl.hidden = !CONFIG.subtitle;
}
const descriptionEl = document.querySelector('meta[name="description"]');
if (descriptionEl && CONFIG.subtitle) descriptionEl.setAttribute('content', CONFIG.subtitle);

/* ---------------------------------- 基础 ---------------------------------- */

const canvas = document.querySelector('#scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
} catch (error) {
  document.body.innerHTML =
    '<div style="display:grid;place-items:center;height:100%;padding:32px;text-align:center;font-family:sans-serif;color:#f0d9ae">' +
    '这个浏览器暂时打不开 3D 场景。<br />换成 Chrome、Safari 或 Edge 再试试吧。</div>';
  throw error;
}

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(theme.fog, 26, 64);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 120);
const portrait = innerWidth / innerHeight < 0.8;
const photoFit = CONFIG.photos.length > 12 ? 1.6 : CONFIG.photos.length > 6 ? 0.8 : 0;
const baseRadius = (portrait ? 20.6 : 18.2) + photoFit;
const view = {
  target: new THREE.Vector3(0, 1.18, 0),
  theta: 0.18,
  phi: 1.26,
  radius: baseRadius + 2.4,
  goalRadius: baseRadius,
};
const quality = {
  param: new URLSearchParams(location.search).get('quality'),
  native: window.devicePixelRatio || 1,
  max: 1,
  min: 1,
  current: 1,
  adaptive: true,
};
quality.max =
  quality.param === 'low'
    ? 1.5
    : Math.min(3, Math.max(quality.native, MOBILE ? 1 : 1.5));
quality.min = quality.param === 'max' ? quality.max : Math.min(quality.max, 2.25);
quality.current = quality.param === 'low' ? quality.min : quality.max;
quality.adaptive = quality.param !== 'max' && quality.param !== 'low';

renderer.setPixelRatio(quality.current);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const hdrTarget = new THREE.WebGLRenderTarget(1, 1, {
  type: THREE.HalfFloatType,
  samples: 4,
  depthBuffer: true,
  stencilBuffer: false,
});
const composer = new EffectComposer(renderer, hdrTarget);
composer.setPixelRatio(quality.current);
composer.setSize(innerWidth, innerHeight);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.4, 0.55);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

function applyRenderDpr(dpr) {
  const next = clamp(dpr, quality.min, quality.max);
  if (Math.abs(next - quality.current) < 0.01) return;
  quality.current = next;
  renderer.setPixelRatio(next);
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(next);
  composer.setSize(innerWidth, innerHeight);
}

/* ---------------------------------- 纹理 ---------------------------------- */

function makeDotTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.26, 'rgba(255,255,255,0.96)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.74, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeNeedleTexture() {
  const W = 1024;
  const H = 512;
  const DENSITY = 2;
  const c = document.createElement('canvas');
  c.width = W * DENSITY;
  c.height = H * DENSITY;
  const ctx = c.getContext('2d');
  ctx.scale(DENSITY, DENSITY);
  ctx.clearRect(0, 0, W, H);

  let seed = 20261225;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const stemY = (x) => H * 0.5 + Math.sin(x * 0.0055) * 18;

  ctx.lineCap = 'round';
  const stem = ctx.createLinearGradient(0, 0, W, 0);
  stem.addColorStop(0, 'rgba(64, 82, 56, 0.98)');
  stem.addColorStop(0.55, 'rgba(84, 100, 70, 0.96)');
  stem.addColorStop(1, 'rgba(106, 120, 84, 0.9)');
  ctx.strokeStyle = stem;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(8, stemY(8));
  for (let x = 40; x <= W; x += 32) ctx.lineTo(x, stemY(x));
  ctx.stroke();

  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = 'rgba(34, 52, 36, 1)';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(14, stemY(14));
  for (let x = 40; x <= W; x += 32) ctx.lineTo(x, stemY(x));
  ctx.stroke();
  ctx.globalAlpha = 1;

  function needle(x, y, angle, len, thickness, alpha, bright) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const bend = (rnd() - 0.5) * len * 0.24;
    const cx = x + dx * len * 0.5 - dy * bend;
    const cy = y + dy * len * 0.5 + dx * bend;
    const tx = x + dx * len;
    const ty = y + dy * len;
    const shade = (bright ? 210 : 182) + Math.floor(rnd() * 38);
    const green = (bright ? 236 : 212) + Math.floor(rnd() * 18);
    ctx.strokeStyle = `rgba(${shade - 18}, ${green}, ${shade - 30}, ${alpha})`;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(cx, cy, tx, ty);
    ctx.stroke();
  }

  for (let s = 0; s < 9; s += 1) {
    const bx = 52 + s * 108 + rand(-14, 14);
    const by = stemY(bx);
    const side = s % 2 === 0 ? 1 : -1;
    const angle = side * (0.4 + rnd() * 0.38);
    const stemLen = 230 + rnd() * 150;
    const ex = bx + Math.cos(angle) * stemLen;
    const ey = by + Math.sin(angle) * stemLen;
    const grad = ctx.createLinearGradient(bx, by, ex, ey);
    grad.addColorStop(0, 'rgba(58, 76, 50, 0.95)');
    grad.addColorStop(1, 'rgba(96, 112, 76, 0.8)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    for (let u = 0.05; u <= 1.001; u += 0.026) {
      const sx = bx + (ex - bx) * u;
      const sy = by + (ey - by) * u;
      for (let k = 0; k < 4; k += 1) {
        const s2 = k < 2 ? -1 : 1;
        const a = angle + s2 * (0.7 + rnd() * 0.55) - 0.22;
        const len = (20 + rnd() * 38) * (1 - u * 0.3);
        needle(sx, sy, a, len, 0.9 + rnd() * 1.3, 0.68 + rnd() * 0.32, rnd() > 0.5);
      }
    }
  }

  for (let i = 0; i < 1700; i += 1) {
    const x = 18 + Math.pow(rnd(), 0.9) * (W - 46);
    const t = x / W;
    const y = stemY(x);
    const side = rnd() < 0.5 ? -1 : 1;
    const a = side * (0.34 + rnd() * 0.8);
    const len = (30 + rnd() * 54) * (1 - t * 0.35);
    needle(x, y, a, len, 1.0 + rnd() * 1.5, 0.66 + rnd() * 0.32, rnd() > 0.45);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function makeShadowTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.35, 'rgba(0,0,0,0.4)');
  g.addColorStop(0.7, 'rgba(0,0,0,0.12)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function makeTreeSkirtTexture() {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2;

  const base = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  base.addColorStop(0, '#7e1b25');
  base.addColorStop(0.48, '#65111c');
  base.addColorStop(0.82, '#4d0b14');
  base.addColorStop(1, '#390810');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 28; i += 1) {
    const a0 = (i / 28) * Math.PI * 2;
    const a1 = ((i + 1) / 28) * Math.PI * 2;
    const light = i % 2 === 0;
    const fold = ctx.createRadialGradient(0, 0, radius * 0.08, 0, 0, radius);
    fold.addColorStop(0, light ? 'rgba(255, 115, 125, 0.08)' : 'rgba(20, 0, 4, 0.08)');
    fold.addColorStop(0.72, light ? 'rgba(255, 138, 145, 0.13)' : 'rgba(16, 0, 4, 0.15)');
    fold.addColorStop(1, light ? 'rgba(255, 165, 155, 0.04)' : 'rgba(8, 0, 2, 0.11)');
    ctx.fillStyle = fold;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, a0, a1);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255, 214, 137, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.69, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
    const r = radius * 0.69;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255, 220, 151, 0.2)';
    ctx.beginPath();
    for (let k = 0; k < 8; k += 1) {
      const rr = k % 2 === 0 ? 7 : 2.4;
      const ang = -Math.PI / 2 + (k * Math.PI) / 4;
      const px = Math.cos(ang) * rr;
      const py = Math.sin(ang) * rr;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const rim = ctx.createLinearGradient(0, cy - radius, 0, cy + radius);
  rim.addColorStop(0, 'rgba(255, 237, 188, 0.86)');
  rim.addColorStop(0.48, 'rgba(219, 166, 76, 0.94)');
  rim.addColorStop(1, 'rgba(129, 82, 28, 0.9)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 224, 157, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 24, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeGroundMaskTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,1)');
  g.addColorStop(0.82, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function makeNoiseTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i += 1) {
    const v = 150 + Math.random() * 105;
    image.data[i * 4] = v;
    image.data[i * 4 + 1] = v;
    image.data[i * 4 + 2] = v;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = 4;
  return tex;
}

function makeGlowTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.48, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStarTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, size / 2);
  halo.addColorStop(0, 'rgba(255,246,214,0.95)');
  halo.addColorStop(0.16, 'rgba(255,228,158,0.55)');
  halo.addColorStop(0.42, 'rgba(255,196,98,0.13)');
  halo.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? 64 : 26;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const body = ctx.createLinearGradient(0, -64, 0, 64);
  body.addColorStop(0, 'rgba(255,255,248,1)');
  body.addColorStop(0.5, 'rgba(255,233,168,1)');
  body.addColorStop(1, 'rgba(255,194,96,1)');
  ctx.fillStyle = body;
  ctx.shadowColor = 'rgba(255,215,130,0.9)';
  ctx.shadowBlur = 26;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const dotTexture = makeDotTexture();
const glowTexture = makeGlowTexture();
const starTexture = makeStarTexture();
const needleTexture = makeNeedleTexture();
const shadowTexture = makeShadowTexture();
const treeSkirtTexture = makeTreeSkirtTexture();
const groundMaskTexture = makeGroundMaskTexture();
const noiseTexture = makeNoiseTexture();

function makeBackgroundTexture(palette) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');

  const base = ctx.createLinearGradient(0, 0, 0, size);
  base.addColorStop(0, palette.bg[0]);
  base.addColorStop(0.56, palette.bg[1]);
  base.addColorStop(1, palette.bg[2]);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  const cool = ctx.createRadialGradient(size * 0.76, size * 0.16, 0, size * 0.76, size * 0.16, size * 0.52);
  cool.addColorStop(0, css(0x9fc8ff, 0.1));
  cool.addColorStop(0.5, css(0x5f88c8, 0.035));
  cool.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = cool;
  ctx.fillRect(0, 0, size, size);

  const warm = ctx.createRadialGradient(size * 0.5, size * 0.6, 0, size * 0.5, size * 0.6, size * 0.55);
  warm.addColorStop(0, css(palette.glow, 0.05));
  warm.addColorStop(0.45, css(palette.glow, 0.018));
  warm.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, size, size);

  const vignette = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.22, size * 0.5, size * 0.5, size * 0.74);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(0.72, 'rgba(0,0,0,0.2)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.7)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let backgroundTexture = makeBackgroundTexture(theme);
scene.background = backgroundTexture;

/* ---------------------------------- 灯光 ---------------------------------- */

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const envCache = new Map();

function makeEnvironment(palette, key) {
  if (envCache.has(key)) return envCache.get(key);
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, palette.bg[0]);
  sky.addColorStop(0.46, palette.bg[1]);
  sky.addColorStop(0.52, palette.bg[2]);
  sky.addColorStop(0.56, css(palette.fog, 1));
  sky.addColorStop(1, css(palette.ground, 1));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  const warm = ctx.createRadialGradient(W * 0.68, H * 0.4, 0, W * 0.68, H * 0.4, W * 0.17);
  warm.addColorStop(0, 'rgba(255, 244, 216, 0.95)');
  warm.addColorStop(0.18, css(palette.light, 0.55));
  warm.addColorStop(0.6, css(palette.glow, 0.14));
  warm.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, W, H);

  const cool = ctx.createRadialGradient(W * 0.16, H * 0.34, 0, W * 0.16, H * 0.34, W * 0.2);
  cool.addColorStop(0, 'rgba(186, 216, 255, 0.55)');
  cool.addColorStop(0.5, 'rgba(110, 160, 235, 0.12)');
  cool.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = cool;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 90; i += 1) {
    const x = Math.random() * W;
    const y = Math.random() * H * 0.42;
    const r = 0.6 + Math.random() * 1.5;
    ctx.fillStyle = `rgba(226, 238, 255, ${0.25 + Math.random() * 0.45})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const target = pmrem.fromEquirectangular(tex);
  tex.dispose();
  envCache.set(key, target.texture);
  return target.texture;
}

let environmentTexture = makeEnvironment(theme, themeIndex);
scene.environment = environmentTexture;
scene.environmentIntensity = 0.55;

scene.add(new THREE.HemisphereLight(0x9fc4e8, 0x0a1512, 0.34));

const keyLight = new THREE.DirectionalLight(0xffe2b8, 1.55);
keyLight.position.set(7.5, 12, 7.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -8;
keyLight.shadow.camera.right = 8;
keyLight.shadow.camera.top = 9;
keyLight.shadow.camera.bottom = -6;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 40;
keyLight.shadow.bias = -0.0006;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x9fc2ff, 1.65);
rimLight.position.set(-8, 6, -7);
scene.add(rimLight);

const fillLight = new THREE.PointLight(0xffd9a8, 14, 18, 2);
fillLight.position.set(0, 1.8, 7.5);
scene.add(fillLight);

const coolFill = new THREE.PointLight(0x7fb4ff, 12, 20, 2);
coolFill.position.set(6.5, 3.5, -5.5);
scene.add(coolFill);

const frontSpot = new THREE.SpotLight(0xffd8ae, 18, 30, 0.62, 0.92, 2);
frontSpot.position.set(0.5, 7.5, 9);
frontSpot.target.position.set(0, 1.4, 0);
scene.add(frontSpot);
scene.add(frontSpot.target);

/* ---------------------------------- 圣诞树 ---------------------------------- */

const GROUND = -3.25;
const TREE_BASE = -2.66;
const TREE_TOP = 5.4;
const TREE_HEIGHT = TREE_TOP - TREE_BASE;
const TREE_RADIUS = 3.12;
const radiusAt = (t) => TREE_RADIUS * Math.pow(1 - t, 1.02);

const treeGroup = new THREE.Group();
scene.add(treeGroup);

function treeProfile(t) {
  const taper = Math.pow(clamp(1 - t, 0, 1), 1.02);
  return TREE_RADIUS * taper * (1 + Math.sin(t * Math.PI) * 0.045);
}

function outerRadiusAt(y, angle = 0) {
  const t = clamp((y - TREE_BASE) / TREE_HEIGHT, 0, 1);
  return treeProfile(t) * (1 + Math.sin(angle * 5 + t * 16) * 0.014);
}

const corePoints = [new THREE.Vector2(0.001, TREE_BASE)];
for (let i = 0; i <= 26; i += 1) {
  const t = i / 26;
  const r = Math.max(0.012, treeProfile(t) * 0.24);
  corePoints.push(new THREE.Vector2(r, TREE_BASE + t * TREE_HEIGHT));
}
const coreGeo = new THREE.LatheGeometry(corePoints, 64);
const coreMat = new THREE.MeshStandardMaterial({
  color: theme.foliage[0],
  roughness: 0.96,
  metalness: 0,
  side: THREE.DoubleSide,
  envMapIntensity: 0.2,
});
const coreMesh = new THREE.Mesh(coreGeo, coreMat);
coreMesh.castShadow = true;
treeGroup.add(coreMesh);

const trunk = new THREE.Mesh(
  new THREE.CylinderGeometry(0.16, 0.24, 1.0, 18, 1),
  new THREE.MeshStandardMaterial({ color: 0x332014, roughness: 0.92, metalness: 0 })
);
trunk.position.y = GROUND + 0.58;
treeGroup.add(trunk);

function makeSprigGeometry() {
  const positions = [];
  const uvs = [];
  const normals = [];
  const indices = [];

  const addQuad = (tilt, halfWidth) => {
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const base = positions.length / 3;
    const corners = [
      [0, -halfWidth],
      [1, -halfWidth],
      [1, halfWidth],
      [0, halfWidth],
    ].map(([x, z]) => new THREE.Vector3(x, -z * sin, z * cos));
    const edgeA = corners[1].clone().sub(corners[0]);
    const edgeB = corners[3].clone().sub(corners[0]);
    const normal = edgeA.cross(edgeB).normalize();
    const flip = normal.y < 0;
    for (let i = 0; i < 4; i += 1) {
      positions.push(corners[i].x, corners[i].y, corners[i].z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(i === 1 || i === 2 ? 1 : 0, i < 2 ? 0 : 1);
    }
    const tris = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const index of tris) indices.push(base + index);
    if (flip) {
      for (let i = base; i < base + 4; i += 1) {
        normals[i * 3] *= -1;
        normals[i * 3 + 1] *= -1;
        normals[i * 3 + 2] *= -1;
      }
    }
  };

  addQuad(0, 0.36);
  addQuad(0.92, 0.32);
  addQuad(-0.92, 0.32);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

const sprigGeo = makeSprigGeometry();
const needleBump = noiseTexture.clone();
needleBump.repeat.set(3, 3);
needleBump.needsUpdate = true;
const sprigMat = new THREE.MeshStandardMaterial({
  map: needleTexture,
  bumpMap: needleBump,
  bumpScale: 0.12,
  color: 0xffffff,
  alphaTest: 0.28,
  alphaToCoverage: true,
  side: THREE.DoubleSide,
  roughness: 0.6,
  metalness: 0.025,
  envMapIntensity: 0.8,
});

const sprigData = [];
const sprigDummy = new THREE.Object3D();
const WHORLS = 33;

function pushSprig({ x, y, z, angle, size, tilt, roll, depth = 0.5 }) {
  sprigData.push({
    x,
    y,
    z,
    angle,
    size,
    tilt,
    roll,
    depth,
    t: clamp((y - TREE_BASE) / TREE_HEIGHT, 0, 1),
    rnd: Math.random(),
    accent: Math.random(),
  });
}

for (let w = 0; w < WHORLS; w += 1) {
  const f = (w + 0.35) / WHORLS;
  const t = 0.018 + Math.pow(f, 0.97) * 0.972;
  const y = TREE_BASE + t * TREE_HEIGHT + rand(-0.05, 0.05);
  const envR = treeProfile(t);
  const branchCount = Math.round(12.8 - t * 5.2 + rand(-0.8, 0.8));
  const baseAngle = w * 2.399963 + rand(-0.12, 0.12);
  const layer = w % 2 === 0 ? 1.04 : 0.92;
  const isTier = w % 4 === 1;

  for (let b = 0; b < branchCount; b += 1) {
    const angle = baseAngle + (b / branchCount) * Math.PI * 2 + rand(-0.12, 0.12);
    const length = envR * (isTier ? rand(1.04, 1.14) : layer * rand(0.86, 1.02));
    const droop = rand(0.035, 0.11) + (1 - t) * 0.03;
    const fanCount = t < 0.2 ? 11 : t < 0.62 ? 9 : 7;
    for (let k = 0; k < fanCount; k += 1) {
      const s = clamp(0.1 + (k / (fanCount - 1)) * 0.89 + rand(-0.02, 0.02), 0.08, 1.01);
      const reach = s * length;
      const size = clamp(length * 0.47, 0.17, 0.8) * (1.08 - s * 0.23) * rand(0.86, 1.14);
      const fanAngle = angle + rand(-0.06, 0.06);
      pushSprig({
        x: Math.cos(fanAngle) * (0.06 + reach),
        y: y - Math.pow(s, 1.72) * length * droop + rand(-0.022, 0.022),
        z: Math.sin(fanAngle) * (0.06 + reach),
        angle: fanAngle,
        size,
        tilt: isTier ? rand(0.015, 0.08) : 0.055 + droop * 0.9 + rand(-0.04, 0.1),
        roll: rand(-0.42, 0.42),
        depth: clamp(reach / Math.max(envR, 0.001), 0, 1),
      });
    }
  }
}

for (let i = 0; i < 900; i += 1) {
  const t = rand(0.07, 0.95);
  const y = TREE_BASE + t * TREE_HEIGHT;
  const envR = treeProfile(t);
  const angle = rand(0, Math.PI * 2);
  const reach = rand(0.18, 0.9) * envR;
  pushSprig({
    x: Math.cos(angle) * reach,
    y,
    z: Math.sin(angle) * reach,
    angle,
    size: clamp(envR * 0.3, 0.17, 0.5) * rand(0.82, 1.14),
    tilt: rand(0.04, 0.36),
    roll: rand(-0.55, 0.55),
    depth: clamp(reach / Math.max(envR, 0.001), 0, 1),
  });
}

for (let i = 0; i < 650; i += 1) {
  const t = rand(0.08, 0.97);
  const y = TREE_BASE + t * TREE_HEIGHT;
  const envR = treeProfile(t);
  const angle = rand(0, Math.PI * 2);
  const reach = rand(0.5, 1.02) * envR;
  pushSprig({
    x: Math.cos(angle) * reach,
    y: y + rand(-0.12, 0.12),
    z: Math.sin(angle) * reach,
    angle,
    size: rand(0.15, 0.34),
    tilt: rand(0.06, 0.46),
    roll: rand(-0.75, 0.75),
    depth: clamp(reach / Math.max(envR, 0.001), 0, 1),
  });
}

for (let i = 0; i < 900; i += 1) {
  const t = rand(0.035, 0.92);
  const y = TREE_BASE + t * TREE_HEIGHT;
  const envR = treeProfile(t);
  const angle = rand(0, Math.PI * 2);
  const reach = rand(0.06, 0.62) * envR;
  pushSprig({
    x: Math.cos(angle) * reach,
    y: y + rand(-0.16, 0.16),
    z: Math.sin(angle) * reach,
    angle,
    size: rand(0.2, 0.46),
    tilt: rand(0.06, 0.62),
    roll: rand(-0.9, 0.9),
    depth: rand(0.02, 0.45),
  });
}

const sprigMesh = new THREE.InstancedMesh(sprigGeo, sprigMat, sprigData.length);
sprigMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
sprigMesh.frustumCulled = false;
sprigMesh.castShadow = false;
sprigMesh.receiveShadow = false;
for (let i = 0; i < sprigData.length; i += 1) {
  const item = sprigData[i];
  sprigDummy.position.set(item.x, item.y, item.z);
  sprigDummy.quaternion
    .setFromAxisAngle(new THREE.Vector3(0, 1, 0), -item.angle)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -item.tilt))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.roll * 0.4))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), item.roll));
  sprigDummy.scale.set(item.size, item.size * 0.85, item.size * 0.78);
  sprigDummy.updateMatrix();
  sprigMesh.setMatrixAt(i, sprigDummy.matrix);
}
sprigMesh.instanceMatrix.needsUpdate = true;
treeGroup.add(sprigMesh);

const foliageCount = MOBILE ? 6500 : 10000;
const foliageMeta = new Float32Array(foliageCount * 3);
const foliageGeo = new THREE.BufferGeometry();
const foliagePos = new Float32Array(foliageCount * 3);
const foliageCol = new Float32Array(foliageCount * 3);
const foliageTarget = new Float32Array(foliageCount * 3);

for (let i = 0; i < foliageCount; i += 1) {
  const t = 1 - Math.sqrt(1 - Math.random());
  const angle = Math.random() * Math.PI * 2;
  const y = TREE_BASE + t * TREE_HEIGHT;
  const r = treeProfile(t) * rand(0.3, 1.01) + 0.01;
  foliagePos[i * 3] = Math.cos(angle) * r;
  foliagePos[i * 3 + 1] = y + rand(-0.05, 0.05);
  foliagePos[i * 3 + 2] = Math.sin(angle) * r;
  foliageMeta[i * 3] = t;
  foliageMeta[i * 3 + 1] = Math.random();
  foliageMeta[i * 3 + 2] = Math.random();
}

function computeFoliageColors() {
  const deep = new THREE.Color(theme.foliage[0]);
  const mid = new THREE.Color(theme.foliage[1]);
  const bright = new THREE.Color(theme.foliage[2]);
  const accent = new THREE.Color(theme.foliage[3]);
  const c = new THREE.Color();
  for (let i = 0; i < foliageCount; i += 1) {
    const t = foliageMeta[i * 3];
    const r1 = foliageMeta[i * 3 + 1];
    const r2 = foliageMeta[i * 3 + 2];
    c.copy(deep).lerp(mid, 0.2 + Math.pow(t, 0.7) * 0.7);
    if (r1 > 0.55) c.lerp(bright, (r1 - 0.55) * 1.5 * (0.3 + t * 0.7));
    if (r2 > 0.96) c.lerp(accent, (r2 - 0.96) * 10);
    c.multiplyScalar(0.72 + r2 * 0.36);
    foliageTarget[i * 3] = c.r;
    foliageTarget[i * 3 + 1] = c.g;
    foliageTarget[i * 3 + 2] = c.b;
  }

  for (let i = 0; i < sprigData.length; i += 1) {
    const item = sprigData[i];
    c.copy(deep).lerp(mid, 0.28 + item.depth * 0.46 + item.t * 0.12);
    if (item.rnd > 0.45) {
      c.lerp(bright, (item.rnd - 0.45) * 1.05 * (0.25 + item.depth * 0.75));
    }
    if (item.accent > 0.955) c.lerp(accent, (item.accent - 0.955) * 9);
    c.multiplyScalar(0.64 + item.depth * 0.32 + item.rnd * 0.14);
    sprigMesh.setColorAt(i, c);
  }
  if (sprigMesh.instanceColor) sprigMesh.instanceColor.needsUpdate = true;
  coreMat.color.copy(deep);
  coreMat.emissive.copy(deep).multiplyScalar(0.16);
}

foliageCol.set(foliageTarget);
foliageGeo.setAttribute('position', new THREE.BufferAttribute(foliagePos, 3));
foliageGeo.setAttribute('color', new THREE.BufferAttribute(foliageCol, 3));

const foliageMat = new THREE.PointsMaterial({
  size: MOBILE ? 0.05 : 0.045,
  map: dotTexture,
  vertexColors: true,
  transparent: true,
  opacity: 0.9,
  alphaTest: 0.02,
  depthWrite: false,
  sizeAttenuation: true,
  blending: THREE.NormalBlending,
});
const foliage = new THREE.Points(foliageGeo, foliageMat);
foliage.frustumCulled = false;
treeGroup.add(foliage);

computeFoliageColors();

/* 灯串 */
const garlandCount = MOBILE ? 180 : 240;
const garlandMeta = new Float32Array(garlandCount * 2);
const garlandPos = new Float32Array(garlandCount * 3);
const garlandCol = new Float32Array(garlandCount * 3);
const garlandTarget = new Float32Array(garlandCount * 3);
const garlandGeo = new THREE.BufferGeometry();
const garlandCurve = new THREE.CatmullRomCurve3(
  Array.from({ length: 420 }, (_, i) => {
    const t = 0.012 + (i / 419) * 0.968;
    const angle = t * 4.7 * Math.PI * 2 + 0.9;
    const y = TREE_BASE + t * TREE_HEIGHT + Math.sin(angle * 3) * 0.015;
    const r = outerRadiusAt(y, angle) + 0.075;
    return new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
  }),
  false,
  'catmullrom',
  0.4
);

const garlandTubeMat = new THREE.MeshStandardMaterial({
  color: theme.garland[0],
  metalness: 0.9,
  roughness: 0.24,
  emissive: new THREE.Color(theme.garland[0]),
  emissiveIntensity: 0.35,
});
const garlandTube = new THREE.Mesh(
  new THREE.TubeGeometry(garlandCurve, 900, 0.0085, 5, false),
  garlandTubeMat
);
garlandTube.frustumCulled = false;
treeGroup.add(garlandTube);

for (let i = 0; i < garlandCount; i += 1) {
  const u = 0.006 + (i / (garlandCount - 1)) * 0.988;
  const p = garlandCurve.getPointAt(u);
  garlandPos[i * 3] = p.x;
  garlandPos[i * 3 + 1] = p.y;
  garlandPos[i * 3 + 2] = p.z;
  garlandMeta[i * 2] = Math.random();
  garlandMeta[i * 2 + 1] = Math.random() < 0.26 ? 1 : 0;
}

const bulbGeo = new THREE.SphereGeometry(1, 14, 10);
const bulbMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  metalness: 0.05,
  roughness: 0.16,
  emissive: new THREE.Color(theme.garland[0]),
  emissiveIntensity: 1.8,
  toneMapped: false,
});
const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, garlandCount);
const bulbDummy = new THREE.Object3D();
const bulbColor = new THREE.Color();
for (let i = 0; i < garlandCount; i += 1) {
  const scale = rand(0.022, 0.034);
  bulbDummy.position.set(garlandPos[i * 3], garlandPos[i * 3 + 1], garlandPos[i * 3 + 2]);
  bulbDummy.scale.setScalar(scale);
  bulbDummy.updateMatrix();
  bulbs.setMatrixAt(i, bulbDummy.matrix);
  bulbColor.set(theme.garland[garlandMeta[i * 2 + 1] > 0.5 ? 1 : 0]).lerp(new THREE.Color(0xffffff), 0.35);
  bulbs.setColorAt(i, bulbColor);
}
bulbs.instanceMatrix.needsUpdate = true;
bulbs.instanceColor.needsUpdate = true;
treeGroup.add(bulbs);

const garlandLights = [];
for (let i = 0; i < 5; i += 1) {
  const p = garlandCurve.getPointAt(0.09 + i * 0.205);
  const light = new THREE.PointLight(theme.garland[0], 5.5, 3.4, 2);
  light.position.copy(p);
  treeGroup.add(light);
  garlandLights.push(light);
}

function computeGarlandColors() {
  const primary = new THREE.Color(theme.garland[0]);
  const secondary = new THREE.Color(theme.garland[1]);
  const c = new THREE.Color();
  for (let i = 0; i < garlandCount; i += 1) {
    const warm = garlandMeta[i * 2];
    const alt = garlandMeta[i * 2 + 1];
    c.copy(alt > 0.5 ? secondary : primary);
    c.multiplyScalar(0.55 + warm * 0.4);
    garlandTarget[i * 3] = c.r;
    garlandTarget[i * 3 + 1] = c.g;
    garlandTarget[i * 3 + 2] = c.b;

    bulbColor.set(alt > 0.5 ? secondary : primary).lerp(new THREE.Color(0xffffff), 0.32);
    bulbs.setColorAt(i, bulbColor);
  }
  bulbs.instanceColor.needsUpdate = true;
  garlandTubeMat.color.set(theme.garland[0]);
  garlandTubeMat.emissive.set(theme.garland[0]);
  bulbMat.emissive.set(theme.garland[0]);
  for (const light of garlandLights) light.color.set(theme.garland[0]);
}

computeGarlandColors();
garlandCol.set(garlandTarget);
garlandGeo.setAttribute('position', new THREE.BufferAttribute(garlandPos, 3));
garlandGeo.setAttribute('color', new THREE.BufferAttribute(garlandCol, 3));

const garlandMat = new THREE.PointsMaterial({
  size: MOBILE ? 0.115 : 0.1,
  map: dotTexture,
  vertexColors: true,
  transparent: true,
  opacity: 0.58,
  alphaTest: 0.01,
  depthWrite: false,
  sizeAttenuation: true,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});
const garland = new THREE.Points(garlandGeo, garlandMat);
garland.frustumCulled = false;
treeGroup.add(garland);

/* ---------------------------------- 装饰球 ---------------------------------- */

const ornamentCount = MOBILE ? 44 : 56;
const ornamentsGeo = new THREE.SphereGeometry(1, 32, 24);
const ornamentsMat = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  roughness: 0.09,
  metalness: 0.28,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
  envMapIntensity: 1.35,
  specularIntensity: 1,
});
const ornaments = new THREE.InstancedMesh(ornamentsGeo, ornamentsMat, ornamentCount);
ornaments.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
ornaments.frustumCulled = false;
ornaments.castShadow = true;

const capGeo = new THREE.CylinderGeometry(0.3, 0.36, 0.28, 12);
const capMat = new THREE.MeshStandardMaterial({
  color: 0xd8b26c,
  metalness: 1,
  roughness: 0.24,
  envMapIntensity: 1.2,
});
const ornamentCaps = new THREE.InstancedMesh(capGeo, capMat, ornamentCount);
ornamentCaps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
ornamentCaps.frustumCulled = false;

const ornamentData = [];
const ornamentColor = new Float32Array(ornamentCount * 3);
const ornamentTarget = new Float32Array(ornamentCount * 3);
const ornamentDummy = new THREE.Object3D();
const ornamentGlowGroup = new THREE.Group();
treeGroup.add(ornaments);
treeGroup.add(ornamentCaps);
treeGroup.add(ornamentGlowGroup);

for (let i = 0; i < ornamentCount; i += 1) {
  const t = 1 - Math.pow(Math.random(), 0.72);
  const angle = rand(0, Math.PI * 2);
  const y = TREE_BASE + TREE_HEIGHT * (0.14 + t * 0.79);
  const r = outerRadiusAt(y, angle) * rand(1.03, 1.09) + 0.08;
  const item = {
    t,
    angle,
    x: Math.cos(angle) * r,
    y,
    z: Math.sin(angle) * r,
    scale: rand(0.09, 0.15),
    phase: rand(0, Math.PI * 2),
    pulse: 0,
    colorIndex: i % 5,
  };
  ornamentData.push(item);

  const glowMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: theme.ornaments[item.colorIndex],
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(item.x, item.y, item.z);
  glow.scale.setScalar(item.scale * 2.9);
  glow.userData.ornamentIndex = i;
  ornamentGlowGroup.add(glow);
  item.glow = glow;
}

function computeOrnamentColors() {
  const c = new THREE.Color();
  for (let i = 0; i < ornamentCount; i += 1) {
    c.set(theme.ornaments[ornamentData[i].colorIndex]);
    c.multiplyScalar(1.0);
    ornamentTarget[i * 3] = c.r;
    ornamentTarget[i * 3 + 1] = c.g;
    ornamentTarget[i * 3 + 2] = c.b;
  }
}

function applyOrnamentColorsInstantly() {
  const c = new THREE.Color();
  for (let i = 0; i < ornamentCount; i += 1) {
    c.setRGB(ornamentTarget[i * 3], ornamentTarget[i * 3 + 1], ornamentTarget[i * 3 + 2]);
    ornaments.setColorAt(i, c);
  }
  ornaments.instanceColor.needsUpdate = true;
  ornamentColor.set(ornamentTarget);
}

computeOrnamentColors();
applyOrnamentColorsInstantly();

/* ---------------------------------- 树顶星 ---------------------------------- */

const starGroup = new THREE.Group();
starGroup.position.set(0, TREE_TOP + 0.52, 0);
treeGroup.add(starGroup);

const starGlow = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: glowTexture,
    color: theme.star,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
);
starGlow.scale.setScalar(1.45);
starGroup.add(starGlow);

function makeStarGeometry() {
  const outline = [];
  const outer = 0.64;
  const inner = 0.267;
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    outline.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }

  const positions = [];
  const front = [0, 0, 0.19];
  const back = [0, 0, -0.145];
  const tri = (a, b, c) => positions.push(...a, ...b, ...c);
  for (let i = 0; i < 10; i += 1) {
    const p = outline[i];
    const q = outline[(i + 1) % 10];
    const pf = [p[0], p[1], 0];
    const qf = [q[0], q[1], 0];
    const pb = [p[0], p[1], -0.025];
    const qb = [q[0], q[1], -0.025];
    tri(front, qf, pf);
    tri(back, pb, qb);
    tri(pf, qf, qb);
    tri(pf, qb, pb);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

const starSurfaceColor = () =>
  new THREE.Color(theme.star).lerp(new THREE.Color(0xffffff), 0.48);

const starMat = new THREE.MeshPhysicalMaterial({
  color: starSurfaceColor(),
  metalness: 0.72,
  roughness: 0.2,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
  iridescence: 0.28,
  iridescenceIOR: 1.36,
  iridescenceThicknessRange: [90, 260],
  emissive: new THREE.Color(theme.star),
  emissiveIntensity: 0.075,
  envMapIntensity: 2.1,
  flatShading: true,
});
const star = new THREE.Mesh(makeStarGeometry(), starMat);
star.scale.setScalar(0.94);
star.userData.kind = 'star';
star.castShadow = false;
starGroup.add(star);

const starFacets = new THREE.LineSegments(
  new THREE.EdgesGeometry(star.geometry, 4),
  new THREE.LineBasicMaterial({
    color: 0xfff4d0,
    transparent: true,
    opacity: 0.055,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
);
starFacets.scale.setScalar(1.002);
star.add(starFacets);

const starHalo = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: starTexture,
    color: theme.star,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
);
starHalo.scale.setScalar(1.82);
starHalo.position.z = -0.08;
starGroup.add(starHalo);

const starAura = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: glowTexture,
    color: theme.star,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
);
starAura.scale.setScalar(2.5);
starAura.position.z = -0.03;
starGroup.add(starAura);

const starLight = new THREE.PointLight(theme.light, 38, 24, 2);
starLight.position.copy(starGroup.position);
starGroup.add(starLight);

/* ---------------------------------- 地面 ---------------------------------- */

function makeGroundGlowTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.46, 'rgba(255,255,255,0.16)');
  g.addColorStop(0.64, 'rgba(255,255,255,0.02)');
  g.addColorStop(0.7, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const groundGlowMat = new THREE.MeshBasicMaterial({
  map: makeGroundGlowTexture(),
  color: theme.glow,
  transparent: true,
  opacity: 0.09,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});
const groundGlow = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), groundGlowMat);
groundGlow.rotation.x = -Math.PI / 2;
groundGlow.position.y = GROUND + 0.015;
scene.add(groundGlow);

const groundMat = new THREE.MeshStandardMaterial({
  color: theme.ground,
  roughness: 0.68,
  metalness: 0.12,
  roughnessMap: noiseTexture,
  alphaMap: groundMaskTexture,
  transparent: true,
  alphaTest: 0.01,
  envMapIntensity: 0.38,
});
const groundMesh = new THREE.Mesh(new THREE.CircleGeometry(13, 96), groundMat);
groundMesh.rotation.x = -Math.PI / 2;
groundMesh.position.y = GROUND;
groundMesh.receiveShadow = true;
groundMesh.visible = false;

const treeShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(9.5, 9.5),
  new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  })
);
treeShadow.rotation.x = -Math.PI / 2;
treeShadow.position.y = GROUND + 0.02;
scene.add(treeShadow);

const skirtGeo = new THREE.CircleGeometry(2.58, 128);
const skirtPositions = skirtGeo.getAttribute('position');
for (let i = 0; i < skirtPositions.count; i += 1) {
  const x = skirtPositions.getX(i);
  const y = skirtPositions.getY(i);
  const r = Math.hypot(x, y);
  if (r > 0.001) {
    const a = Math.atan2(y, x);
    skirtPositions.setZ(i, Math.cos(a * 18) * 0.025 * Math.pow(r / 2.58, 1.5));
  }
}
skirtGeo.computeVertexNormals();

const skirtMat = new THREE.MeshPhysicalMaterial({
  map: treeSkirtTexture,
  color: 0xffffff,
  roughness: 0.78,
  metalness: 0.04,
  clearcoat: 0.18,
  clearcoatRoughness: 0.58,
  sheen: 0.9,
  sheenColor: new THREE.Color(0x8d1e2b),
  sheenRoughness: 0.52,
  envMapIntensity: 0.42,
  side: THREE.DoubleSide,
});
const treeSkirt = new THREE.Mesh(skirtGeo, skirtMat);
treeSkirt.rotation.x = -Math.PI / 2;
treeSkirt.position.y = GROUND + 0.032;
scene.add(treeSkirt);

const skirtShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(4.6, 4.6),
  new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  })
);
skirtShadow.rotation.x = -Math.PI / 2;
skirtShadow.position.y = GROUND + 0.055;
scene.add(skirtShadow);

/* ---------------------------------- 礼物 ---------------------------------- */

const giftRoots = [];
const giftPalette = [
  [0xb62b36, 0xe8b45b],
  [0x1f5c46, 0xd7a84e],
  [0xa8885e, 0x7d1d28],
  [0x4a2b5e, 0xe6c37a],
  [0xc0603a, 0xf0d49a],
];

function makeGift({ w, h, d, color, ribbon, x, z, rot }) {
  const scale = 0.86;
  w *= scale;
  h *= scale;
  d *= scale;
  const group = new THREE.Group();
  group.position.set(x, GROUND, z);
  group.rotation.y = rot;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.58,
    metalness: 0.04,
    roughnessMap: noiseTexture,
    clearcoat: 0.22,
    clearcoatRoughness: 0.45,
    sheen: 0.32,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.4),
    sheenRoughness: 0.6,
  });
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: ribbon,
    roughness: 0.24,
    metalness: 0.42,
    clearcoat: 0.7,
    clearcoatRoughness: 0.16,
    sheen: 1,
    sheenColor: new THREE.Color(ribbon).lerp(new THREE.Color(0xffffff), 0.5),
    sheenRoughness: 0.32,
  });
  const bodyRadius = Math.min(w, h, d) * 0.055;

  const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, bodyRadius), bodyMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const bandX = new THREE.Mesh(
    new RoundedBoxGeometry(w * 0.17, h * 1.006, d * 1.012, 3, bodyRadius * 0.5),
    ribbonMat
  );
  bandX.position.y = h / 2;
  bandX.castShadow = true;
  group.add(bandX);
  const bandZ = new THREE.Mesh(
    new RoundedBoxGeometry(w * 1.012, h * 1.006, d * 0.17, 3, bodyRadius * 0.5),
    ribbonMat
  );
  bandZ.position.y = h / 2;
  bandZ.castShadow = true;
  group.add(bandZ);

  const lid = new THREE.Group();
  lid.position.y = h;
  const lidMesh = new THREE.Mesh(
    new RoundedBoxGeometry(w * 1.075, h * 0.15, d * 1.075, 4, bodyRadius),
    bodyMat
  );
  lidMesh.position.y = h * 0.09;
  lidMesh.castShadow = true;
  lidMesh.receiveShadow = true;
  lid.add(lidMesh);
  const lidX = new THREE.Mesh(
    new RoundedBoxGeometry(w * 0.17, h * 0.155, d * 1.088, 3, bodyRadius * 0.4),
    ribbonMat
  );
  lidX.position.y = h * 0.09;
  lidX.castShadow = true;
  lid.add(lidX);
  const lidZ = new THREE.Mesh(
    new RoundedBoxGeometry(w * 1.088, h * 0.155, d * 0.17, 3, bodyRadius * 0.4),
    ribbonMat
  );
  lidZ.position.y = h * 0.09;
  lidZ.castShadow = true;
  lid.add(lidZ);

  const loopGeo = new THREE.TorusGeometry(w * 0.14, w * 0.032, 8, 22);
  const loopL = new THREE.Mesh(loopGeo, ribbonMat);
  loopL.position.set(-w * 0.1, h * 0.235, 0);
  loopL.scale.set(1, 0.72, 1);
  loopL.rotation.set(0.18, 0.22, 0.62);
  loopL.castShadow = true;
  lid.add(loopL);
  const loopR = new THREE.Mesh(loopGeo, ribbonMat);
  loopR.position.set(w * 0.1, h * 0.235, 0);
  loopR.scale.set(1, 0.72, 1);
  loopR.rotation.set(0.18, -0.22, -0.62);
  loopR.castShadow = true;
  lid.add(loopR);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(w * 0.045, 16, 12), ribbonMat);
  knot.position.y = h * 0.235;
  knot.scale.set(1.2, 0.8, 1);
  knot.castShadow = true;
  lid.add(knot);
  const tailGeo = new THREE.BoxGeometry(w * 0.07, h * 0.34, w * 0.018);
  const tailL = new THREE.Mesh(tailGeo, ribbonMat);
  tailL.position.set(-w * 0.09, h * 0.12, w * 0.14);
  tailL.rotation.z = 0.32;
  tailL.castShadow = true;
  lid.add(tailL);
  const tailR = new THREE.Mesh(tailGeo, ribbonMat);
  tailR.position.set(w * 0.08, h * 0.12, w * 0.16);
  tailR.rotation.z = -0.28;
  tailR.castShadow = true;
  lid.add(tailR);
  group.add(lid);

  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 2.0, d * 2.0),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.012;
  group.add(contact);

  const gift = { group, lid, lidBaseY: h, opened: false, openT: 0, w, h, d };
  group.userData.gift = gift;
  group.traverse((child) => {
    child.userData.gift = gift;
  });

  scene.add(group);
  giftRoots.push(group);
  return gift;
}

const giftSpecs = [
  { w: 0.92, h: 0.74, d: 0.92, x: -2.42, z: 2.85, rot: 0.32 },
  { w: 0.7, h: 0.56, d: 0.7, x: 3.05, z: 1.95, rot: -0.4 },
  { w: 1.02, h: 0.64, d: 0.82, x: -3.35, z: -0.75, rot: 0.9 },
  { w: 0.62, h: 0.5, d: 0.62, x: 2.65, z: -2.35, rot: -1.1 },
  { w: 0.84, h: 0.58, d: 0.72, x: 0.5, z: -3.4, rot: 2.6 },
  { w: 0.52, h: 0.44, d: 0.52, x: -1.75, z: 3.65, rot: 0.7 },
  { w: 0.58, h: 0.42, d: 0.58, x: 2.35, z: 3.3, rot: -0.9 },
];

const gifts = giftSpecs.map((spec, i) => {
  const [color, ribbon] = giftPalette[i % giftPalette.length];
  return makeGift({ ...spec, color, ribbon });
});

/* 苹果 */
const apples = [];
const appleSpecs = [
  { x: -1.75, z: 2.75, r: 0.23, rot: 0.4 },
  { x: 2.02, z: 2.5, r: 0.2, rot: -0.8 },
  { x: 3.25, z: -0.35, r: 0.22, rot: 1.5 },
  { x: -2.2, z: -2.35, r: 0.21, rot: -1.9 },
];

for (const spec of appleSpecs) {
  const group = new THREE.Group();
  group.position.set(spec.x, GROUND + spec.r * 0.92, spec.z);
  group.rotation.y = spec.rot;
  group.userData.apple = true;

  const appleMat = new THREE.MeshPhysicalMaterial({
    color: 0xc0182c,
    roughness: 0.18,
    metalness: 0.02,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.4,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(spec.r, 32, 24), appleMat);
  body.scale.y = 0.92;
  body.userData.apple = true;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(spec.r * 0.055, spec.r * 0.07, spec.r * 0.55, 8),
    new THREE.MeshStandardMaterial({ color: 0x4a2e18, roughness: 0.72 })
  );
  stem.position.y = spec.r * 0.9;
  stem.rotation.z = 0.25;
  stem.castShadow = true;
  group.add(stem);

  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(spec.r * 0.34, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.6 })
  );
  leaf.scale.set(1.5, 0.22, 0.7);
  leaf.position.set(spec.r * 0.34, spec.r * 1.04, 0);
  leaf.rotation.z = 0.35;
  leaf.castShadow = true;
  group.add(leaf);

  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.r * 4.2, spec.r * 4.2),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    })
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = -spec.r * 0.9 + 0.012;
  group.add(contact);

  scene.add(group);
  apples.push(group);
}

/* 树前的小木牌 */
function makeTagTexture() {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 320;
  const ctx = c.getContext('2d');

  ctx.clearRect(0, 0, 640, 320);
  const wood = ctx.createLinearGradient(0, 0, 640, 320);
  wood.addColorStop(0, '#3a2515');
  wood.addColorStop(0.45, '#2a1a0e');
  wood.addColorStop(1, '#1c1108');
  ctx.fillStyle = wood;
  roundRect(ctx, 20, 24, 600, 272, 22);
  ctx.fill();

  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = '#c79a56';
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i += 1) {
    ctx.beginPath();
    ctx.moveTo(36, 58 + i * 26);
    ctx.bezierCurveTo(180, 48 + i * 26, 420, 70 + i * 26, 604, 54 + i * 26);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(230, 190, 120, 0.75)';
  ctx.lineWidth = 3;
  roundRect(ctx, 20, 24, 600, 272, 22);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(230, 190, 120, 0.28)';
  ctx.lineWidth = 1;
  roundRect(ctx, 32, 36, 576, 248, 16);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(320, 50, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#120b05';
  ctx.fill();
  ctx.strokeStyle = 'rgba(240, 205, 140, 0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f3d69a';
  const signature = CONFIG.signature || `To ${CONFIG.recipient}`;
  let signatureSize = 58;
  ctx.font = `600 ${signatureSize}px "Songti SC", "STSong", "Noto Serif SC", serif`;
  while (signatureSize > 30 && ctx.measureText(signature).width > 540) {
    signatureSize -= 2;
    ctx.font = `600 ${signatureSize}px "Songti SC", "STSong", "Noto Serif SC", serif`;
  }
  ctx.fillText(signature, 320, 168);

  ctx.fillStyle = 'rgba(243, 214, 154, 0.55)';
  ctx.font = '22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('M E R R Y   C H R I S T M A S', 320, 226);

  ctx.fillStyle = 'rgba(243, 214, 154, 0.38)';
  ctx.font = '18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('2 0 2 6 · 1 2 · 2 5', 320, 266);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const tagTexture = makeTagTexture();
const tagFaceMat = new THREE.MeshStandardMaterial({
  map: tagTexture,
  roughness: 0.56,
  metalness: 0.06,
  emissive: 0xffffff,
  emissiveMap: tagTexture,
  emissiveIntensity: 0.1,
});
const tagSideMat = new THREE.MeshStandardMaterial({ color: 0x24160b, roughness: 0.72 });
const tag = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.775, 0.05), [
  tagSideMat,
  tagSideMat,
  tagSideMat,
  tagSideMat,
  tagFaceMat,
  tagFaceMat,
]);
tag.position.set(0.1, GROUND + 0.72, 3.72);
tag.rotation.x = -0.16;
tag.rotation.y = -0.05;
tag.castShadow = true;
scene.add(tag);

/* ---------------------------------- 照片墙 ---------------------------------- */

const photoFrames = [];
const photoMeshes = [];

function drawPolaroid(canvas, item, image) {
  const W = 560;
  const H = 680;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const paper = ctx.createLinearGradient(0, 0, 0, H);
  paper.addColorStop(0, '#fffaf0');
  paper.addColorStop(1, '#e9dfcb');
  ctx.fillStyle = paper;
  roundRect(ctx, 0, 0, W, H, 10);
  ctx.fill();

  ctx.save();
  roundRect(ctx, 26, 26, 508, 508, 4);
  ctx.clip();
  if (image && image.width && image.height) {
    const scale = Math.max(508 / image.width, 508 / image.height);
    const dw = image.width * scale;
    const dh = image.height * scale;
    ctx.drawImage(image, 26 + (508 - dw) / 2, 26 + (508 - dh) / 2, dw, dh);
  } else {
    const blank = ctx.createLinearGradient(26, 26, 534, 534);
    blank.addColorStop(0, '#24303a');
    blank.addColorStop(1, '#121a22');
    ctx.fillStyle = blank;
    ctx.fillRect(26, 26, 508, 508);
    ctx.fillStyle = 'rgba(240, 225, 196, 0.4)';
    ctx.font = '22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('P H O T O', 280, 288);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(96, 76, 48, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(26.5, 26.5, 507, 507);

  if (item.caption) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4a3a28';
    let size = 28;
    ctx.font = `500 ${size}px "Songti SC", "STSong", "Noto Serif SC", serif`;
    while (size > 18 && ctx.measureText(item.caption).width > 480) {
      size -= 2;
      ctx.font = `500 ${size}px "Songti SC", "STSong", "Noto Serif SC", serif`;
    }
    ctx.fillText(item.caption, 280, 596);
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(74, 58, 40, 0.55)';
    ctx.font = '18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('M E R R Y   C H R I S T M A S', 280, 594);
  }

  ctx.fillStyle = 'rgba(74, 58, 40, 0.34)';
  ctx.font = '14px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('2 0 2 6', 280, 646);

  ctx.beginPath();
  ctx.arc(280, 13, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#b98d47';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90, 66, 30, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function buildPhotoGallery() {
  const items = CONFIG.photos;
  if (!items.length) return;

  const count = items.length;
  const radius = PHOTO_RADIUS;
  const width = photoWidthForCount(count);
  const height = (width * 680) / 560;
  const lineMaterial = new THREE.LineBasicMaterial({
    color: 0xd8c39a,
    transparent: true,
    opacity: 0.55,
  });
  const backMaterial = new THREE.MeshStandardMaterial({
    color: 0xcdbfa6,
    roughness: 0.94,
    metalness: 0,
  });

  for (let i = 0; i < count; i += 1) {
    const item = items[i];
    const automatic = autoPhotoPosition(i, count);
    const angleDeg = item.angle ?? automatic.angle;
    const heightPct = item.height ?? automatic.height;
    const angle = (angleDeg * Math.PI) / 180;
    const anchorY = PHOTO_MIN_Y + (heightPct / 100) * (PHOTO_MAX_Y - PHOTO_MIN_Y);
    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;

    const group = new THREE.Group();
    group.position.set(x, anchorY, z);
    group.userData.photo = item;
    group.userData.photoLayout = { angle: angleDeg, height: heightPct };

    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -0.24, 0),
      ]),
      lineMaterial
    );
    group.add(line);

    const canvas = document.createElement('canvas');
    canvas.width = 560;
    canvas.height = 680;
    drawPolaroid(canvas, item, null);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.86,
      metalness: 0,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.18,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.y = -0.24 - height / 2;
    mesh.userData.photo = item;
    group.add(mesh);

    const back = new THREE.Mesh(new THREE.PlaneGeometry(width, height), backMaterial);
    back.position.set(0, mesh.position.y, -0.008);
    back.rotation.y = Math.PI;
    group.add(back);

    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      drawPolaroid(canvas, item, image);
      texture.needsUpdate = true;
    };
    image.src = item.src;

    treeGroup.add(group);
    photoFrames.push({
      group,
      mesh,
      phase: i * 1.37,
      item,
      angle: angleDeg,
      height: heightPct,
    });
    photoMeshes.push(mesh);
  }
}

buildPhotoGallery();

const photoViewEl = document.querySelector('#photo-view');
const photoViewImg = document.querySelector('#photo-view-img');
const photoViewCaption = document.querySelector('#photo-view-caption');

function openPhoto(item) {
  if (!photoViewEl || !photoViewImg || !item) return;
  photoViewImg.src = item.src;
  photoViewImg.alt = item.caption || '照片';
  if (photoViewCaption) {
    photoViewCaption.textContent = item.caption || '';
    photoViewCaption.hidden = !item.caption;
  }
  photoViewEl.classList.add('open');
  photoViewEl.setAttribute('aria-hidden', 'false');
  audioEngine.chime(2, 0.1);
}

function closePhoto() {
  if (!photoViewEl) return;
  photoViewEl.classList.remove('open');
  photoViewEl.setAttribute('aria-hidden', 'true');
}

if (photoViewEl) {
  photoViewEl.addEventListener('click', (event) => {
    if (event.target === photoViewEl || event.target.closest('#photo-close')) closePhoto();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closePhoto();
  });
}

/* ---------------------------------- 雪与星空 ---------------------------------- */

const snowCount = MOBILE ? 2400 : 3600;
const snowPos = new Float32Array(snowCount * 3);
const snowData = [];
const snowGeo = new THREE.BufferGeometry();
for (let i = 0; i < snowCount; i += 1) {
  const x = rand(-15, 15);
  const y = rand(GROUND, 14);
  const z = rand(-10, 10);
  snowPos[i * 3] = x;
  snowPos[i * 3 + 1] = y;
  snowPos[i * 3 + 2] = z;
  snowData.push({ speed: rand(0.22, 0.62), phase: rand(0, Math.PI * 2), drift: rand(0.1, 0.5) });
}
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowMat = new THREE.PointsMaterial({
  size: MOBILE ? 0.062 : 0.058,
  map: dotTexture,
  color: theme.snow,
  transparent: true,
  opacity: 0.7,
  alphaTest: 0.02,
  depthWrite: false,
  sizeAttenuation: true,
  blending: THREE.NormalBlending,
});
const snow = new THREE.Points(snowGeo, snowMat);
snow.frustumCulled = false;
scene.add(snow);

const starfieldCount = 900;
const starfieldPos = new Float32Array(starfieldCount * 3);
for (let i = 0; i < starfieldCount; i += 1) {
  const theta = rand(0, Math.PI * 2);
  const phi = rand(0.15, Math.PI * 0.52);
  const radius = rand(34, 52);
  starfieldPos[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
  starfieldPos[i * 3 + 1] = Math.cos(phi) * radius + 2;
  starfieldPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
}
const starfieldGeo = new THREE.BufferGeometry();
starfieldGeo.setAttribute('position', new THREE.BufferAttribute(starfieldPos, 3));
const starfieldMat = new THREE.PointsMaterial({
  size: 0.22,
  map: dotTexture,
  color: 0xdfeaff,
  transparent: true,
  opacity: 0.8,
  depthWrite: false,
  sizeAttenuation: true,
  fog: false,
});
const starfield = new THREE.Points(starfieldGeo, starfieldMat);
scene.add(starfield);

/* 隐藏的小金星 */
const hiddenStar = new THREE.Mesh(
  new THREE.SphereGeometry(0.13, 16, 12),
  new THREE.MeshBasicMaterial({ color: 0xffcf5c, toneMapped: false })
);
const hiddenAngle = -1.05;
const hiddenY = TREE_BASE + TREE_HEIGHT * 0.43;
const hiddenR = outerRadiusAt(hiddenY, hiddenAngle) * 0.82 + 0.06;
hiddenStar.position.set(
  Math.cos(hiddenAngle) * hiddenR,
  hiddenY,
  Math.sin(hiddenAngle) * hiddenR
);
hiddenStar.userData.kind = 'hidden';
hiddenStar.visible = true;
treeGroup.add(hiddenStar);
const hiddenGlow = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xffcf5c,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
);
hiddenGlow.scale.setScalar(0.9);
hiddenStar.add(hiddenGlow);

/* ---------------------------------- 相机控制 ---------------------------------- */

const pointers = new Map();
let dragStart = null;
let dragLast = null;
let pinchStart = 0;
let pinchRadius = 0;
let thetaVelocity = 0;
let phiVelocity = 0;
let multiTouch = false;
let lastInteract = performance.now();

function pointerDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

canvas.addEventListener('pointerdown', (event) => {
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  lastInteract = performance.now();
  thetaVelocity = 0;
  phiVelocity = 0;

  if (pointers.size === 1) {
    multiTouch = false;
    dragStart = { x: event.clientX, y: event.clientY, time: performance.now(), moved: 0 };
    dragLast = { x: event.clientX, y: event.clientY };
  } else if (pointers.size === 2) {
    multiTouch = true;
    dragStart = null;
    dragLast = null;
    const [a, b] = [...pointers.values()];
    pinchStart = pointerDistance(a, b);
    pinchRadius = view.goalRadius;
  }
});

window.addEventListener('pointermove', (event) => {
  if (!pointers.has(event.pointerId)) return;
  const prev = pointers.get(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

  if (pointers.size === 1 && dragStart) {
    const dx = event.clientX - prev.x;
    const dy = event.clientY - prev.y;
    dragStart.moved += Math.abs(dx) + Math.abs(dy);
    view.theta -= dx * 0.0052;
    view.phi = clamp(view.phi - dy * 0.0038, 0.92, 1.52);
    thetaVelocity = -dx * 0.0052;
    phiVelocity = -dy * 0.0012;
    dragLast = { x: event.clientX, y: event.clientY };
    lastInteract = performance.now();
  } else if (pointers.size === 2 && pinchStart > 0) {
    const [a, b] = [...pointers.values()];
    const dist = pointerDistance(a, b);
    view.goalRadius = clamp(pinchRadius * (pinchStart / Math.max(dist, 1)), 8.5, 26);
    lastInteract = performance.now();
  }
});

function endPointer(event) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  pinchStart = 0;

  if (pointers.size === 0) {
    if (!multiTouch && dragStart && dragStart.moved < 11 && performance.now() - dragStart.time < 460) {
      pickAt(event.clientX, event.clientY);
    }
    dragStart = null;
    dragLast = null;
    multiTouch = false;
  } else {
    dragStart = null;
    dragLast = null;
  }
}

window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    view.goalRadius = clamp(view.goalRadius * Math.exp(event.deltaY * 0.0011), 8.5, 26);
    lastInteract = performance.now();
  },
  { passive: false }
);

/* ---------------------------------- 点击拾取 ---------------------------------- */

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function pickAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);

  const targets = [hiddenStar, ornaments, star, ...apples, ...giftRoots, ...photoMeshes];
  const hits = raycaster.intersectObjects(targets, true);
  if (!hits.length) return;

  const hit = hits[0];
  if (hit.object.userData.photo) {
    openPhoto(hit.object.userData.photo);
    return;
  }
  if (hit.object === hiddenStar) {
    onHiddenStar();
    return;
  }
  if (hit.object === star) {
    onStar();
    return;
  }
  if (hit.object === ornaments) {
    onOrnament(hit.instanceId);
    return;
  }

  let node = hit.object;
  while (node && !node.userData.apple && !node.userData.gift && node !== scene) {
    node = node.parent;
  }
  if (node?.userData.apple) {
    onApple(node);
    return;
  }
  if (node?.userData.gift) {
    onGift(node.userData.gift);
  }
}

function onOrnament(index) {
  if (index == null || index < 0) return;
  const item = ornamentData[index];
  item.pulse = 1;
  const pos = new THREE.Vector3(item.x, item.y, item.z).applyMatrix4(treeGroup.matrixWorld);
  const color = new THREE.Color(
    ornamentColor[index * 3],
    ornamentColor[index * 3 + 1],
    ornamentColor[index * 3 + 2]
  );
  burst(pos, color, 46, 1.35);
  audioEngine.chime(index);
  const lines = ['叮——愿望已收到', '这颗星星替你记下了', '圣诞快乐呀', '愿望会实现的'];
  if (Math.random() < 0.45) toast(lines[Math.floor(rand(0, lines.length))], 2200);
}

function onApple(group) {
  const pos = group.position.clone();
  pos.y += 0.15;
  burst(pos, new THREE.Color(0xff6b5c), 40, 1.1);
  audioEngine.chime(9);
  const lines = ['平安夜快乐，平安喜乐', '咬一口苹果，来年甜甜的', '愿你岁岁平安，事事顺意', '苹果收下，好运也收下'];
  toast(lines[Math.floor(rand(0, lines.length))], 2600);
}

function onGift(gift) {
  const pos = gift.group.position.clone();
  pos.y += gift.h * 0.9;
  if (!gift.opened) {
    gift.opened = true;
    gift.openT = 0;
    burst(pos, new THREE.Color(0xffd58a), 70, 1.8);
    audioEngine.giftOpen();
  } else {
    burst(pos, new THREE.Color(0xffd58a), 30, 1.2);
    audioEngine.chime(4);
  }

  const lines = [
    '愿你今年的每个愿望，都有人替你实现。',
    '新的一岁，万事顺意，心想事成。',
    '谢谢你一直在，圣诞快乐。',
    '这棵树是专门为你种的。',
    '愿你被这个世界温柔以待。',
  ];
  const index = Math.max(0, gifts.indexOf(gift));
  toast(lines[index % lines.length], 3400);
}

let starFlash = 0;
function onStar() {
  starFlash = 1;
  const pos = starGroup.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < 3; i += 1) {
    setTimeout(() => {
      burst(
        pos.clone().add(new THREE.Vector3(rand(-1.2, 1.2), rand(-0.8, 0.6), rand(-0.8, 0.8))),
        new THREE.Color(theme.star),
        52,
        2
      );
    }, i * 170);
  }
  audioEngine.chime(0, 0.4);
  toast(CONFIG.message || '圣诞快乐。', 3200);
}

let hiddenFound = false;
function onHiddenStar() {
  if (hiddenFound) {
    toast('这颗星已经被你找到了 ✨', 1800);
    return;
  }
  hiddenFound = true;
  const pos = hiddenStar.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < 4; i += 1) {
    setTimeout(() => {
      burst(
        pos.clone().add(new THREE.Vector3(rand(-0.9, 0.9), rand(-0.4, 1.2), rand(-0.9, 0.9))),
        new THREE.Color(i % 2 ? 0xffd36e : 0xff8fa8),
        60,
        2.1
      );
    }, i * 190);
  }
  hiddenStar.material.color.set(0xfff2c2);
  toast('你找到了藏在树里的那颗星 ✨', 3600);
  audioEngine.chime(0, 0.3);
  setTimeout(() => audioEngine.chime(2, 0.3), 260);
}

/* ---------------------------------- 粒子爆裂 ---------------------------------- */

const bursts = [];

function burst(position, color, count = 40, power = 1.4) {
  const positions = new Float32Array(count * 3);
  const velocities = [];
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = position.x;
    positions[i * 3 + 1] = position.y;
    positions[i * 3 + 2] = position.z;
    const theta = rand(0, Math.PI * 2);
    const phi = Math.acos(rand(-1, 1));
    const speed = rand(0.35, 1) * power;
    velocities.push(
      new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed * 0.9 + 0.35,
        Math.sin(phi) * Math.sin(theta) * speed
      )
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    size: rand(0.1, 0.15),
    map: dotTexture,
    color,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  bursts.push({ points, velocities, life: 0, max: rand(0.85, 1.25) });
}

function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i -= 1) {
    const item = bursts[i];
    item.life += dt;
    const attr = item.points.geometry.getAttribute('position');
    for (let j = 0; j < item.velocities.length; j += 1) {
      const v = item.velocities[j];
      attr.array[j * 3] += v.x * dt;
      attr.array[j * 3 + 1] += v.y * dt;
      attr.array[j * 3 + 2] += v.z * dt;
      v.multiplyScalar(1 - 1.6 * dt);
      v.y -= 0.9 * dt;
    }
    attr.needsUpdate = true;
    item.points.material.opacity = Math.max(0, 1 - item.life / item.max);
    if (item.life >= item.max) {
      scene.remove(item.points);
      item.points.geometry.dispose();
      item.points.material.dispose();
      bursts.splice(i, 1);
    }
  }
}

/* ---------------------------------- Toast ---------------------------------- */

const toastEl = document.querySelector('#toast');
let toastTimer = 0;
let toastHideTimer = 0;

function toast(message, duration = 2400) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), duration);
  toastHideTimer = setTimeout(() => {
    toastEl.textContent = '';
  }, duration + 500);
}

/* ---------------------------------- 声音 ---------------------------------- */

const NOTE = {
  C3: 130.81,
  G3: 196.0,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  E5: 659.25,
  G5: 783.99,
};

const MELODY = [
  ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1], ['D4', 1], ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1], ['F4', 1],
  ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 1],
  ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 2], ['G4', 2],
  ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1], ['D4', 1], ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1], ['F4', 1],
  ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 1],
  ['G4', 1], ['G4', 1], ['F4', 1], ['D4', 1], ['C4', 4],
];

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.melodyGain = null;
    this.muted = false;
    this.step = 0;
    this.nextTime = 0;
    this.beat = 0.4;
    this.loopTimer = 0;
    this.musicOn = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);

    this.melodyGain = this.ctx.createGain();
    this.melodyGain.gain.value = 0.55;
    this.melodyGain.connect(this.master);
  }

  note(freq, when, duration = 1.7, volume = 0.075, type = 'sine') {
    if (!this.ctx) return;
    const gain = this.ctx.createGain();
    gain.connect(this.melodyGain);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(when);
    osc.stop(when + duration + 0.05);

    const harmonic = this.ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.value = freq * 2.005;
    const hGain = this.ctx.createGain();
    hGain.gain.value = 0.24;
    harmonic.connect(hGain);
    hGain.connect(gain);
    harmonic.start(when);
    harmonic.stop(when + duration * 0.6);
  }

  startMusic() {
    this.init();
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.3;
    this.schedule();
  }

  schedule() {
    if (!this.ctx || !this.musicOn) return;
    if (this.nextTime < this.ctx.currentTime - 0.6) {
      this.nextTime = this.ctx.currentTime + 0.12;
    }
    while (this.nextTime < this.ctx.currentTime + 0.9) {
      const [name, beats] = MELODY[this.step];
      const duration = beats * this.beat;
      const freq = NOTE[name];
      if (freq) this.note(freq, this.nextTime, Math.max(1.2, duration + 1.1), 0.062);
      if (this.step % 8 === 0) {
        this.note(this.step % 32 === 16 ? NOTE.G3 : NOTE.C3, this.nextTime, 3.2, 0.018, 'triangle');
      }
      this.nextTime += duration;
      this.step = (this.step + 1) % MELODY.length;
    }
    this.loopTimer = setTimeout(() => this.schedule(), 220);
  }

  chime(index = 0, volume = 0.22) {
    this.init();
    if (!this.ctx) return;
    const base = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5][index % 6];
    const when = this.ctx.currentTime + 0.01;
    this.note(base, when, 1.1, volume, 'sine');
    this.note(base * 1.5, when + 0.06, 0.9, volume * 0.45, 'sine');
  }

  giftOpen() {
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.note(146.83, t, 0.5, 0.16, 'triangle');
    this.note(523.25, t + 0.12, 1.2, 0.12, 'sine');
    this.note(783.99, t + 0.2, 1.4, 0.08, 'sine');
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.05);
    }
    if (!muted && !this.musicOn) this.startMusic();
  }
}

const audioEngine = new AudioEngine();
try {
  audioEngine.muted = localStorage.getItem(STORE.sound) === 'off';
} catch {
  audioEngine.muted = false;
}

/* ---------------------------------- 主题 ---------------------------------- */

let foliageTween = 0;
let garlandTween = 0;
let ornamentTween = 0;

function applyTheme(index, options = {}) {
  themeIndex = ((index % THEMES.length) + THEMES.length) % THEMES.length;
  theme = THEMES[themeIndex];
  try {
    localStorage.setItem(STORE.theme, String(themeIndex));
  } catch {
    /* ignore */
  }

  computeFoliageColors();
  computeGarlandColors();
  computeOrnamentColors();
  foliageTween = 1.6;
  garlandTween = 1.6;
  ornamentTween = 1.6;

  const oldBg = scene.background;
  backgroundTexture = makeBackgroundTexture(theme);
  scene.background = backgroundTexture;
  if (oldBg?.dispose) oldBg.dispose();

  scene.fog.color.set(theme.fog);
  groundGlowMat.color.set(theme.glow);
  groundMat.color.set(theme.ground);
  snowMat.color.set(theme.snow);
  star.material.color.copy(starSurfaceColor());
  star.material.emissive.set(theme.star);
  starGlow.material.color.set(theme.star);
  starHalo.material.color.set(theme.star);
  starAura.material.color.set(theme.star);
  starFacets.material.color.set(theme.star);
  starLight.color.set(theme.light);
  fillLight.color.set(theme.light);
  hiddenGlow.material.color.set(theme.star);
  environmentTexture = makeEnvironment(theme, themeIndex);
  scene.environment = environmentTexture;

  for (let i = 0; i < ornamentData.length; i += 1) {
    ornamentData[i].glow.material.color.set(theme.ornaments[ornamentData[i].colorIndex]);
  }

  if (!options.silent) toast(`换成了「${theme.name}」主题`, 1800);
}

/* ---------------------------------- 开场与时间线 ---------------------------------- */

let revealStart = performance.now() - 6000;
let revealed = false;
const introEl = document.querySelector('#intro');

function beginReveal(instant = false) {
  if (revealed) return;
  revealed = true;
  revealStart = instant ? performance.now() - 6000 : performance.now();
  document.body.classList.add('ready');
  if (instant) {
    bloomPass.strength = 0.4;
    renderer.toneMappingExposure = 1.0;
  }
}

const params = new URLSearchParams(location.search);
const forceIntro = params.get('intro');
let seenIntro = false;
try {
  seenIntro = localStorage.getItem(STORE.intro) === '1';
} catch {
  seenIntro = false;
}
if (forceIntro === '1') seenIntro = false;
if (forceIntro === '0') seenIntro = true;
if (!CONFIG.intro) seenIntro = true;

function openGift() {
  if (introEl.classList.contains('opening')) return;
  introEl.classList.add('opening');
  try {
    localStorage.setItem(STORE.intro, '1');
  } catch {
    /* ignore */
  }
  audioEngine.init();
  if (!audioEngine.muted) audioEngine.startMusic();
  audioEngine.giftOpen();
  beginReveal(false);
  if (CONFIG.message) setTimeout(() => toast(CONFIG.message, 3200), 1700);
  setTimeout(() => introEl.remove(), 1600);
}

if (seenIntro) {
  introEl.remove();
  beginReveal(true);
} else {
  introEl.addEventListener('pointerup', openGift, { once: true });
}

document.addEventListener(
  'pointerdown',
  () => {
    audioEngine.init();
    if (!audioEngine.muted) audioEngine.startMusic();
  },
  { once: true }
);

/* ---------------------------------- 动效 ---------------------------------- */

const clock = new THREE.Clock();
const tmpColor = new THREE.Color();
const hintEl = document.querySelector('#hint');

setTimeout(() => hintEl.classList.add('dim'), 10000);

function updateColors(dt) {
  const k = 1 - Math.exp(-dt * 4.2);
  if (foliageTween > 0) {
    foliageTween -= dt;
    const attr = foliageGeo.getAttribute('color');
    for (let i = 0; i < foliageCol.length; i += 1) {
      foliageCol[i] += (foliageTarget[i] - foliageCol[i]) * k;
    }
    attr.needsUpdate = true;
  }
  if (garlandTween > 0) {
    garlandTween -= dt;
    const attr = garlandGeo.getAttribute('color');
    for (let i = 0; i < garlandCol.length; i += 1) {
      garlandCol[i] += (garlandTarget[i] - garlandCol[i]) * k;
    }
    attr.needsUpdate = true;
  }
  if (ornamentTween > 0) {
    ornamentTween -= dt;
    for (let i = 0; i < ornamentColor.length; i += 1) {
      ornamentColor[i] += (ornamentTarget[i] - ornamentColor[i]) * k;
    }
    for (let i = 0; i < ornamentCount; i += 1) {
      tmpColor.setRGB(
        ornamentColor[i * 3],
        ornamentColor[i * 3 + 1],
        ornamentColor[i * 3 + 2]
      );
      ornaments.setColorAt(i, tmpColor);
    }
    ornaments.instanceColor.needsUpdate = true;
  }
}

function updateOrnaments(time, dt) {
  for (let i = 0; i < ornamentCount; i += 1) {
    const item = ornamentData[i];
    item.pulse = Math.max(0, item.pulse - dt * 2.2);
    const bob = Math.sin(time * 1.25 + item.phase) * 0.018;
    const scale = item.scale * (1 + item.pulse * 0.4);
    ornamentDummy.position.set(item.x, item.y + bob, item.z);
    ornamentDummy.scale.setScalar(scale);
    ornamentDummy.rotation.set(0, time * 0.35 + item.phase, 0);
    ornamentDummy.updateMatrix();
    ornaments.setMatrixAt(i, ornamentDummy.matrix);

    ornamentDummy.position.set(item.x, item.y + bob + scale * 0.93, item.z);
    ornamentDummy.scale.setScalar(scale);
    ornamentDummy.rotation.set(0, 0, 0);
    ornamentDummy.updateMatrix();
    ornamentCaps.setMatrixAt(i, ornamentDummy.matrix);

    const glow = item.glow;
    glow.position.y = item.y + bob;
    glow.scale.setScalar(item.scale * 2.9 * (1 + item.pulse * 0.75));
    glow.material.opacity = 0.25 + Math.sin(time * 1.6 + item.phase) * 0.07 + item.pulse * 0.3;
  }
  ornaments.instanceMatrix.needsUpdate = true;
  ornamentCaps.instanceMatrix.needsUpdate = true;
}

function updateSnow(dt, time) {
  const attr = snowGeo.getAttribute('position');
  for (let i = 0; i < snowCount; i += 1) {
    const item = snowData[i];
    attr.array[i * 3 + 1] -= item.speed * dt * (REDUCED ? 0.55 : 1);
    attr.array[i * 3] += Math.sin(time * 0.55 + item.phase) * item.drift * dt;
    attr.array[i * 3 + 2] += Math.cos(time * 0.41 + item.phase) * item.drift * 0.6 * dt;
    if (attr.array[i * 3 + 1] < GROUND - 0.1) {
      attr.array[i * 3 + 1] = 13.6;
      attr.array[i * 3] = rand(-15, 15);
      attr.array[i * 3 + 2] = rand(-10, 10);
    }
  }
  attr.needsUpdate = true;
}

function updateGifts(dt) {
  for (const gift of gifts) {
    if (!gift.opened) continue;
    if (gift.openT < 1) {
      gift.openT = Math.min(1, gift.openT + dt * 1.7);
      const e = 1 - Math.pow(1 - gift.openT, 3);
      gift.lid.position.y = gift.lidBaseY + e * 0.55;
      gift.lid.rotation.z = Math.sin(e * Math.PI) * 0.16;
      gift.lid.rotation.x = -e * 0.1;
    }
  }
}

const photoWorld = new THREE.Vector3();
function updatePhotos(time) {
  for (const frame of photoFrames) {
    frame.group.rotation.z = Math.sin(time * 0.8 + frame.phase) * 0.04;
    frame.group.rotation.x = Math.sin(time * 0.63 + frame.phase * 1.4) * 0.025;
    frame.group.getWorldPosition(photoWorld);
    frame.group.rotation.y = Math.atan2(
      camera.position.x - photoWorld.x,
      camera.position.z - photoWorld.z
    );
  }
}

function updateReveal() {
  if (!revealed) {
    bloomPass.strength = 0.3;
    renderer.toneMappingExposure = 0.82;
    return;
  }
  const t = clamp((performance.now() - revealStart) / 3200, 0, 1);
  const e = 1 - Math.pow(1 - t, 3);
  bloomPass.strength = 0.3 + 0.1 * e;
  renderer.toneMappingExposure = 0.82 + 0.18 * e;
  treeGroup.scale.setScalar(0.93 + 0.07 * e);
  treeGroup.position.y = -0.35 * (1 - e);
  garlandMat.opacity = 0.18 + 0.77 * e;
  snowMat.opacity = 0.2 + 0.5 * e;
}

function updateCamera(dt) {
  const idle = performance.now() - lastInteract > 5200;
  if (idle && !REDUCED) view.theta += dt * 0.065;

  view.theta += thetaVelocity;
  view.phi = clamp(view.phi + phiVelocity, 0.92, 1.52);
  thetaVelocity *= 0.93;
  phiVelocity *= 0.9;

  view.radius += (view.goalRadius - view.radius) * Math.min(1, dt * 5);

  const sinPhi = Math.sin(view.phi);
  camera.position.set(
    view.target.x + view.radius * sinPhi * Math.sin(view.theta),
    view.target.y + view.radius * Math.cos(view.phi),
    view.target.z + view.radius * sinPhi * Math.cos(view.theta)
  );
  camera.lookAt(view.target);

  // 小木牌始终朝向镜头，但保持立在树前
  tag.rotation.y = Math.atan2(camera.position.x - tag.position.x, camera.position.z - tag.position.z);
}

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  const time = clock.elapsedTime;

  updateAdaptiveQuality(rawDt);
  updateCamera(dt);
  updateReveal();
  updateSnow(dt, time);
  updateOrnaments(time, dt);
  updateColors(dt);
  updateBursts(dt);
  updateGifts(dt);
  updatePhotos(time);

  const breathe = 1 + Math.sin(time * 1.35) * 0.05;
  star.scale.setScalar(0.94 * breathe * (1 + starFlash * 0.55));
  star.lookAt(camera.position);
  star.rotateX(0.17);
  star.rotateY(0.08);
  star.rotateZ(Math.sin(time * 0.72) * 0.035);
  starGlow.scale.setScalar(1.15 * (1 + Math.sin(time * 1.1) * 0.06) * (1 + starFlash * 0.5));
  starGlow.material.opacity = 0.3 + Math.sin(time * 1.7) * 0.04 + starFlash * 0.2;
  starHalo.scale.setScalar(1.82 * (1 + Math.sin(time * 1.5) * 0.045) * (1 + starFlash * 0.32));
  starHalo.material.opacity = 0.15 + Math.sin(time * 1.5) * 0.025 + starFlash * 0.16;
  starAura.scale.setScalar(2.5 * (1 + Math.sin(time * 1.1) * 0.05) * (1 + starFlash * 0.4));
  starAura.material.opacity = 0.22 + Math.sin(time * 1.9) * 0.03 + starFlash * 0.28;
  starFlash = Math.max(0, starFlash - dt * 0.9);
  starLight.intensity = 38 + Math.sin(time * 1.35) * 5 + starFlash * 42;

  garlandMat.size = (MOBILE ? 0.115 : 0.1) * (1 + Math.sin(time * 2.1) * 0.06);
  hiddenStar.scale.setScalar(1 + Math.sin(time * 2.4) * 0.12);
  hiddenGlow.material.opacity = 0.4 + Math.sin(time * 2.4) * 0.16;
  hiddenStar.rotation.y = time * 0.6;
  starfield.rotation.y = time * 0.004;

  composer.render();
}

let qualityAccum = 0;
let qualityFrames = 0;

function updateAdaptiveQuality(dt) {
  if (!quality.adaptive) return;
  if (performance.now() < 4200) return;
  qualityAccum += dt;
  qualityFrames += 1;
  if (qualityAccum < 1.1) return;
  const avgMs = (qualityAccum / qualityFrames) * 1000;
  qualityAccum = 0;
  qualityFrames = 0;
  if (avgMs > 23 && quality.current > quality.min + 0.01) {
    applyRenderDpr(Math.max(quality.min, quality.current - 0.5));
  } else if (avgMs < 13.8 && quality.current < quality.max - 0.01) {
    applyRenderDpr(Math.min(quality.max, quality.current + 0.25));
  }
}

/* ---------------------------------- 尺寸 ---------------------------------- */

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const dpr = quality.current;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 220));

/* ---------------------------------- 界面按钮 ---------------------------------- */

const themeBtn = document.querySelector('#btn-theme');
const soundBtn = document.querySelector('#btn-sound');
const cardBtn = document.querySelector('#btn-card');

soundBtn.classList.toggle('is-muted', audioEngine.muted);
soundBtn.setAttribute('aria-pressed', String(!audioEngine.muted));

themeBtn.addEventListener('click', () => {
  applyTheme(themeIndex + 1);
  audioEngine.chime(3, 0.12);
});

soundBtn.addEventListener('click', () => {
  const next = !audioEngine.muted;
  audioEngine.setMuted(next);
  soundBtn.classList.toggle('is-muted', next);
  soundBtn.setAttribute('aria-pressed', String(!next));
  try {
    localStorage.setItem(STORE.sound, next ? 'off' : 'on');
  } catch {
    /* ignore */
  }
  toast(next ? '音乐已关闭' : '音乐已打开', 1500);
  if (!next) audioEngine.startMusic();
});

/* ---------------------------------- 贺卡 ---------------------------------- */

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFitted(ctx, source, x, y, w, h) {
  const sw = source.width;
  const sh = source.height;
  const scale = Math.min(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(source, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawCover(ctx, source, x, y, w, h) {
  const sw = source.width;
  const sh = source.height;
  const scale = Math.max(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(source, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

async function makeCard() {
  composer.render();

  const W = 1080;
  const H = 1440;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(0.55, theme.bg[1]);
  bg.addColorStop(1, theme.bg[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const halo = ctx.createRadialGradient(W / 2, H * 0.47, 0, W / 2, H * 0.47, W * 0.62);
  halo.addColorStop(0, css(theme.glow, 0.2));
  halo.addColorStop(0.55, css(theme.glow, 0.05));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 231, 182, 0.62)';
  ctx.font = '20px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('M E R R Y   C H R I S T M A S   ·   2 0 2 6', W / 2, 136);

  ctx.fillStyle = '#f7dfae';
  let titleSize = 58;
  ctx.font = `600 ${titleSize}px "Songti SC", "STSong", "Noto Serif SC", serif`;
  while (titleSize > 34 && ctx.measureText(CONFIG.title).width > W - 180) {
    titleSize -= 2;
    ctx.font = `600 ${titleSize}px "Songti SC", "STSong", "Noto Serif SC", serif`;
  }
  ctx.fillText(CONFIG.title, W / 2, 218);

  ctx.strokeStyle = 'rgba(240, 205, 140, 0.34)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 190, 258);
  ctx.lineTo(W / 2 - 26, 258);
  ctx.moveTo(W / 2 + 26, 258);
  ctx.lineTo(W / 2 + 190, 258);
  ctx.stroke();
  ctx.fillStyle = 'rgba(240, 205, 140, 0.72)';
  ctx.beginPath();
  ctx.arc(W / 2, 258, 3.4, 0, Math.PI * 2);
  ctx.fill();

  const photo = { x: 60, y: 296, w: W - 120, h: 800, r: 20 };
  ctx.save();
  ctx.shadowColor = css(theme.glow, 0.28);
  ctx.shadowBlur = 46;
  ctx.fillStyle = 'rgba(4, 10, 16, 0.7)';
  roundRect(ctx, photo.x, photo.y, photo.w, photo.h, photo.r);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRect(ctx, photo.x, photo.y, photo.w, photo.h, photo.r);
  ctx.clip();
  ctx.save();
  ctx.filter = 'blur(26px)';
  drawCover(ctx, renderer.domElement, photo.x, photo.y, photo.w, photo.h);
  ctx.restore();
  ctx.fillStyle = 'rgba(3, 8, 13, 0.52)';
  ctx.fillRect(photo.x, photo.y, photo.w, photo.h);
  drawFitted(ctx, renderer.domElement, photo.x, photo.y, photo.w, photo.h);
  ctx.restore();

  ctx.strokeStyle = 'rgba(240, 205, 140, 0.34)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, photo.x + 0.8, photo.y + 0.8, photo.w - 1.6, photo.h - 1.6, photo.r);
  ctx.stroke();

  const bottomY = 1215;
  ctx.fillStyle = '#f3ddb4';
  ctx.font = '34px "Songti SC", "STSong", "Noto Serif SC", serif';
  ctx.fillText('愿你被这个世界温柔以待', W / 2, bottomY);
  ctx.font = '32px "Songti SC", "STSong", "Noto Serif SC", serif';
  ctx.fillText('平安喜乐，万事胜意', W / 2, bottomY + 50);

  if (CONFIG.signature) {
    ctx.fillStyle = 'rgba(243, 221, 180, 0.66)';
    ctx.font = '24px "Songti SC", "STSong", "Noto Serif SC", serif';
    ctx.fillText(CONFIG.signature, W / 2, bottomY + 104);
  }

  ctx.fillStyle = 'rgba(243, 221, 180, 0.5)';
  ctx.font = '19px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('2 0 2 6 · 1 2 · 2 5', W / 2, 1372);

  const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
  if (!blob) {
    toast('贺卡生成失败了，再试一次吧', 2600);
    return;
  }

  const fileName = `${CONFIG.fileName}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: CONFIG.title,
        text: CONFIG.message || '圣诞快乐，平安喜乐。',
      });
      toast('贺卡已分享', 2000);
      return;
    }
  } catch {
    /* 用户取消分享时继续尝试下载 */
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('贺卡已保存', 2200);
}

let cardBusy = false;
cardBtn.addEventListener('click', async () => {
  if (cardBusy) return;
  cardBusy = true;
  toast('正在生成贺卡…', 1600);
  try {
    await makeCard();
  } finally {
    cardBusy = false;
  }
});

/* ---------------------------------- 启动 ---------------------------------- */

if (new URLSearchParams(location.search).has('debug')) {
  window.__treeDebug = {
    THREE,
    scene,
    camera,
    renderer,
    composer,
    quality,
    gifts,
    apples,
    ornamentData,
    treeGroup,
    sprigData,
    view,
    photoFrames,
    photoMeshes,
    config: CONFIG,
  };
}

resize();
animate();

if (
  !window.__GIFT_STANDALONE__ &&
  !location.pathname.includes('/g/') &&
  'serviceWorker' in navigator &&
  (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
