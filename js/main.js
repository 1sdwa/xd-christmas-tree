import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const css = (hex, alpha = 1) => {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;
};

const MOBILE = window.matchMedia('(pointer: coarse)').matches || innerWidth < 760;
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const STORE = { intro: 'xd-tree-first-open-v1', theme: 'xd-tree-theme-v1', sound: 'xd-tree-sound-v1' };

const THEMES = [
  {
    name: '暖金',
    foliage: [0x16503a, 0x318f62, 0x74d295, 0xd8b878],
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

function readThemeIndex() {
  try {
    const n = Number.parseInt(localStorage.getItem(STORE.theme) ?? '0', 10);
    return Number.isFinite(n) ? ((n % THEMES.length) + THEMES.length) % THEMES.length : 0;
  } catch {
    return 0;
  }
}

let themeIndex = readThemeIndex();
let theme = THEMES[themeIndex];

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
const baseRadius = portrait ? 19.4 : 17.4;
const view = {
  target: new THREE.Vector3(0, 1.05, 0),
  theta: 0.18,
  phi: 1.26,
  radius: baseRadius + 2.4,
  goalRadius: baseRadius,
};
const maxDpr = Math.min(window.devicePixelRatio || 1, 2);

renderer.setPixelRatio(maxDpr);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const composer = new EffectComposer(renderer);
composer.setPixelRatio(maxDpr);
composer.setSize(innerWidth, innerHeight);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.52, 0.5, 0.34);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/* ---------------------------------- 纹理 ---------------------------------- */

function makeDotTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.32, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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

scene.add(new THREE.HemisphereLight(0x9fc4e8, 0x0a1512, 0.5));

const keyLight = new THREE.DirectionalLight(0xc4dcf5, 0.85);
keyLight.position.set(6, 10, 7);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x8fb0ff, 0.5);
rimLight.position.set(-8, 5, -7);
scene.add(rimLight);

const fillLight = new THREE.PointLight(0xffd9a8, 16, 16, 2);
fillLight.position.set(0, 1.5, 7);
scene.add(fillLight);

/* ---------------------------------- 圣诞树 ---------------------------------- */

const GROUND = -3.25;
const TREE_BASE = -3.0;
const TREE_TOP = 5.4;
const TREE_HEIGHT = TREE_TOP - TREE_BASE;
const TREE_RADIUS = 3.05;
const radiusAt = (t) => TREE_RADIUS * Math.pow(1 - t, 1.04);

const treeGroup = new THREE.Group();
scene.add(treeGroup);

const tierGroup = new THREE.Group();
treeGroup.add(tierGroup);
const tierMat = new THREE.MeshStandardMaterial({
  color: theme.foliage[0],
  roughness: 1,
  metalness: 0.02,
  flatShading: true,
  emissive: new THREE.Color(theme.foliage[0]),
  emissiveIntensity: 0.18,
});
const tierMeshes = [];
const tierData = [];
const showTiers = !new URLSearchParams(location.search).has('notiers');

function tierSpike(angle, f, index) {
  return (
    1 +
    (Math.sin(angle * 11 + index * 2.3) * 0.065 + Math.sin(angle * 23 + index * 0.9) * 0.028) *
      (1 - f * 0.7)
  );
}

for (let i = 0; i < 7; i += 1) {
  const baseT = i / 7;
  const baseY = TREE_BASE + baseT * TREE_HEIGHT * 0.92;
  const height = TREE_HEIGHT * 0.24;
  const radius = (radiusAt(baseT) * 0.92 + 0.03) * (i === 6 ? 0.9 : 1);
  const rotation = i * 0.7;
  const geometry = new THREE.ConeGeometry(radius, height, 56, 6, true);
  geometry.translate(0, height / 2, 0);

  const position = geometry.attributes.position;
  for (let v = 0; v < position.count; v += 1) {
    const x = position.getX(v);
    const y = position.getY(v);
    const z = position.getZ(v);
    const f = clamp(y / height, 0, 1);
    const angle = Math.atan2(z, x);
    const noise = Math.sin(angle * 17 + y * 9 + i * 1.7) * 0.035 + Math.sin(angle * 29 - y * 13) * 0.022;
    const spike = tierSpike(angle, f, i) + noise;
    position.setX(v, x * spike);
    position.setZ(v, z * spike);
    position.setY(
      v,
      y - Math.pow(1 - f, 2) * (0.02 + 0.075 * (0.5 + 0.5 * Math.sin(angle * 9 + i * 2)))
    );
  }
  geometry.computeVertexNormals();

  const material = tierMat.clone();
  const tierColor = new THREE.Color(theme.foliage[0]).lerp(
    new THREE.Color(theme.foliage[1]),
    0.06 + i * 0.05
  );
  material.color.copy(tierColor);
  material.emissive.copy(tierColor);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = baseY;
  mesh.rotation.y = rotation;
  tierGroup.add(mesh);
  tierMeshes.push(mesh);
  tierData.push({ baseY, height, radius, rotation, index: i });
}
tierGroup.visible = showTiers;

function outerRadiusAt(y, angle) {
  let best = 0;
  for (const tier of tierData) {
    const f = (y - tier.baseY) / tier.height;
    if (f < 0 || f > 1) continue;
    const radius = tier.radius * (1 - f) * tierSpike(angle - tier.rotation, f, tier.index);
    if (radius > best) best = radius;
  }
  return best;
}

const tierWeights = tierData.map((tier) => Math.pow(tier.radius, 1.25));
const tierWeightTotal = tierWeights.reduce((sum, value) => sum + value, 0);

const foliageCount = MOBILE ? 20000 : 30000;
const foliageMeta = new Float32Array(foliageCount * 3);
const foliageGeo = new THREE.BufferGeometry();
const foliagePos = new Float32Array(foliageCount * 3);
const foliageCol = new Float32Array(foliageCount * 3);
const foliageTarget = new Float32Array(foliageCount * 3);

for (let i = 0; i < foliageCount; i += 1) {
  let pick = Math.random() * tierWeightTotal;
  let tier = tierData[0];
  for (let k = 0; k < tierData.length; k += 1) {
    pick -= tierWeights[k];
    if (pick <= 0) {
      tier = tierData[k];
      break;
    }
  }

  const t = 1 - Math.sqrt(1 - Math.random());
  const angle = Math.random() * Math.PI * 2;
  const localAngle = angle - tier.rotation;
  const spike = tierSpike(localAngle, t, tier.index);
  const r = tier.radius * (1 - t) * spike + 0.02 + Math.random() * 0.07;
  const x = Math.cos(angle) * r;
  const z = Math.sin(angle) * r;
  const y = tier.baseY + t * tier.height + rand(-0.035, 0.035);
  const globalT = clamp((y - TREE_BASE) / TREE_HEIGHT, 0, 1);

  foliagePos[i * 3] = x;
  foliagePos[i * 3 + 1] = y;
  foliagePos[i * 3 + 2] = z;
  foliageMeta[i * 3] = globalT;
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
    c.copy(deep).lerp(mid, Math.pow(t, 0.72));
    if (r1 > 0.55) c.lerp(bright, (r1 - 0.55) * 1.5 * (0.3 + t * 0.7));
    if (r2 > 0.96) c.lerp(accent, (r2 - 0.96) * 10);
    c.multiplyScalar(0.68 + r2 * 0.44);
    foliageTarget[i * 3] = c.r;
    foliageTarget[i * 3 + 1] = c.g;
    foliageTarget[i * 3 + 2] = c.b;
  }
}

computeFoliageColors();
foliageCol.set(foliageTarget);
foliageGeo.setAttribute('position', new THREE.BufferAttribute(foliagePos, 3));
foliageGeo.setAttribute('color', new THREE.BufferAttribute(foliageCol, 3));

const foliageMat = new THREE.PointsMaterial({
  size: MOBILE ? 0.082 : 0.075,
  map: dotTexture,
  vertexColors: true,
  transparent: true,
  opacity: 1,
  alphaTest: 0.015,
  depthWrite: false,
  sizeAttenuation: true,
  blending: THREE.NormalBlending,
});
const foliage = new THREE.Points(foliageGeo, foliageMat);
foliage.frustumCulled = false;
treeGroup.add(foliage);

/* 灯串 */
const garlandCount = MOBILE ? 1250 : 1750;
const garlandMeta = new Float32Array(garlandCount * 2);
const garlandPos = new Float32Array(garlandCount * 3);
const garlandCol = new Float32Array(garlandCount * 3);
const garlandTarget = new Float32Array(garlandCount * 3);
const garlandGeo = new THREE.BufferGeometry();

for (let i = 0; i < garlandCount; i += 1) {
  const t = 0.015 + (i / (garlandCount - 1)) * 0.965;
  const angle = t * 5.6 * Math.PI * 2 + 0.9;
  const y = TREE_BASE + t * TREE_HEIGHT + Math.sin(angle * 3) * 0.012;
  const r = outerRadiusAt(y, angle) + 0.065;
  garlandPos[i * 3] = Math.cos(angle) * r;
  garlandPos[i * 3 + 1] = y;
  garlandPos[i * 3 + 2] = Math.sin(angle) * r;
  garlandMeta[i * 2] = Math.random();
  garlandMeta[i * 2 + 1] = Math.random() < 0.22 ? 1 : 0;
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
  }
}

computeGarlandColors();
garlandCol.set(garlandTarget);
garlandGeo.setAttribute('position', new THREE.BufferAttribute(garlandPos, 3));
garlandGeo.setAttribute('color', new THREE.BufferAttribute(garlandCol, 3));

const garlandMat = new THREE.PointsMaterial({
  size: MOBILE ? 0.12 : 0.105,
  map: dotTexture,
  vertexColors: true,
  transparent: true,
  opacity: 0.95,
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

const ornamentCount = MOBILE ? 38 : 48;
const ornamentsGeo = new THREE.SphereGeometry(1, 20, 16);
const ornamentsMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.16,
  metalness: 0.35,
  envMapIntensity: 0.4,
});
const ornaments = new THREE.InstancedMesh(ornamentsGeo, ornamentsMat, ornamentCount);
ornaments.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
ornaments.frustumCulled = false;

const ornamentData = [];
const ornamentColor = new Float32Array(ornamentCount * 3);
const ornamentTarget = new Float32Array(ornamentCount * 3);
const ornamentDummy = new THREE.Object3D();
const ornamentGlowGroup = new THREE.Group();
treeGroup.add(ornaments);
treeGroup.add(ornamentGlowGroup);

for (let i = 0; i < ornamentCount; i += 1) {
  let pick = Math.random() * tierWeightTotal;
  let tier = tierData[1];
  for (let k = 0; k < tierData.length; k += 1) {
    pick -= tierWeights[k];
    if (pick <= 0) {
      tier = tierData[k];
      break;
    }
  }
  const t = rand(0.02, 0.28);
  const angle = rand(0, Math.PI * 2);
  const y = tier.baseY + t * tier.height;
  const r = outerRadiusAt(y, angle) + 0.12;
  const item = {
    t,
    angle,
    x: Math.cos(angle) * r,
    y,
    z: Math.sin(angle) * r,
    scale: rand(0.085, 0.145),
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
  glow.scale.setScalar(item.scale * 3.6);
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
starGlow.scale.setScalar(2.1);
starGroup.add(starGlow);

const star = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: starTexture,
    color: theme.star,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
);
star.scale.setScalar(1.3);
star.userData.kind = 'star';
starGroup.add(star);

const starLight = new THREE.PointLight(theme.light, 62, 24, 2);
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

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.52, metalness: 0.08 });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: ribbon,
    roughness: 0.28,
    metalness: 0.55,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  body.position.y = h / 2;
  group.add(body);

  const bandX = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h * 1.005, d * 1.02), ribbonMat);
  bandX.position.y = h / 2;
  group.add(bandX);
  const bandZ = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, h * 1.005, d * 0.16), ribbonMat);
  bandZ.position.y = h / 2;
  group.add(bandZ);

  const lid = new THREE.Group();
  lid.position.y = h;
  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 1.08, h * 0.16, d * 1.08), bodyMat);
  lidMesh.position.y = h * 0.09;
  lid.add(lidMesh);
  const lidX = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h * 0.17, d * 1.1), ribbonMat);
  lidX.position.y = h * 0.09;
  lid.add(lidX);
  const lidZ = new THREE.Mesh(new THREE.BoxGeometry(w * 1.1, h * 0.17, d * 0.16), ribbonMat);
  lidZ.position.y = h * 0.09;
  lid.add(lidZ);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(w * 0.11, w * 0.035, 8, 16), ribbonMat);
  bow.rotation.x = Math.PI / 2;
  bow.position.y = h * 0.24;
  lid.add(bow);
  group.add(lid);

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
  { w: 0.92, h: 0.74, d: 0.92, x: -2.55, z: 2.05, rot: 0.32 },
  { w: 0.7, h: 0.56, d: 0.7, x: 2.7, z: 1.75, rot: -0.4 },
  { w: 1.02, h: 0.64, d: 0.82, x: -2.95, z: -0.7, rot: 0.9 },
  { w: 0.62, h: 0.5, d: 0.62, x: 2.35, z: -2.0, rot: -1.1 },
  { w: 0.84, h: 0.58, d: 0.72, x: 0.4, z: -2.95, rot: 2.6 },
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
    color: 0xb3182a,
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 1,
    clearcoatRoughness: 0.18,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(spec.r, 22, 18), appleMat);
  body.scale.y = 0.92;
  body.userData.apple = true;
  group.add(body);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(spec.r * 0.055, spec.r * 0.07, spec.r * 0.55, 6),
    new THREE.MeshStandardMaterial({ color: 0x4a2e18, roughness: 0.8 })
  );
  stem.position.y = spec.r * 0.9;
  stem.rotation.z = 0.25;
  group.add(stem);

  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(spec.r * 0.34, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.6 })
  );
  leaf.scale.set(1.5, 0.22, 0.7);
  leaf.position.set(spec.r * 0.34, spec.r * 1.04, 0);
  leaf.rotation.z = 0.35;
  group.add(leaf);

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
  ctx.font = '600 58px "Songti SC", "STSong", "Noto Serif SC", serif';
  ctx.fillText('To 小邓姐姐', 320, 168);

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

const tag = new THREE.Mesh(
  new THREE.PlaneGeometry(1.55, 0.775),
  new THREE.MeshBasicMaterial({
    map: makeTagTexture(),
    transparent: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  })
);
tag.position.set(0.1, GROUND + 0.62, 3.05);
tag.rotation.x = -0.16;
tag.rotation.y = -0.05;
scene.add(tag);

/* ---------------------------------- 雪与星空 ---------------------------------- */

const snowCount = MOBILE ? 1900 : 2800;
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
  size: MOBILE ? 0.075 : 0.07,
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

const starfieldCount = 620;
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
  size: 0.34,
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
const hiddenTier = tierData[2];
const hiddenT = 0.4;
const hiddenAngle = -1.05;
const hiddenY = hiddenTier.baseY + hiddenT * hiddenTier.height;
const hiddenR = outerRadiusAt(hiddenY, hiddenAngle) + 0.11;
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

  const targets = [hiddenStar, ornaments, star, ...apples, ...giftRoots];
  const hits = raycaster.intersectObjects(targets, true);
  if (!hits.length) return;

  const hit = hits[0];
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
  toast('圣诞快乐，小邓姐姐。', 3200);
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
  const tierDeep = new THREE.Color(theme.foliage[0]);
  const tierMid = new THREE.Color(theme.foliage[1]);
  tierMeshes.forEach((mesh, i) => {
    const color = tierDeep.clone().lerp(tierMid, 0.06 + i * 0.05);
    mesh.material.color.copy(color);
    mesh.material.emissive.copy(color);
  });
  foliageTween = 1.6;
  garlandTween = 1.6;
  ornamentTween = 1.6;

  const oldBg = scene.background;
  backgroundTexture = makeBackgroundTexture(theme);
  scene.background = backgroundTexture;
  if (oldBg?.dispose) oldBg.dispose();

  scene.fog.color.set(theme.fog);
  groundGlowMat.color.set(theme.glow);
  snowMat.color.set(theme.snow);
  star.material.color.set(theme.star);
  starGlow.material.color.set(theme.star);
  starLight.color.set(theme.light);
  fillLight.color.set(theme.light);
  hiddenGlow.material.color.set(theme.star);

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
    bloomPass.strength = 0.52;
    renderer.toneMappingExposure = 0.95;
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

    const glow = item.glow;
    glow.position.y = item.y + bob;
    glow.scale.setScalar(item.scale * 3.6 * (1 + item.pulse * 0.75));
    glow.material.opacity = 0.42 + Math.sin(time * 1.6 + item.phase) * 0.09 + item.pulse * 0.3;
  }
  ornaments.instanceMatrix.needsUpdate = true;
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

function updateReveal() {
  if (!revealed) {
    bloomPass.strength = 0.35;
    renderer.toneMappingExposure = 0.75;
    return;
  }
  const t = clamp((performance.now() - revealStart) / 3200, 0, 1);
  const e = 1 - Math.pow(1 - t, 3);
  bloomPass.strength = 0.35 + 0.17 * e;
  renderer.toneMappingExposure = 0.72 + 0.23 * e;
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
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  updateCamera(dt);
  updateReveal();
  updateSnow(dt, time);
  updateOrnaments(time, dt);
  updateColors(dt);
  updateBursts(dt);
  updateGifts(dt);

  const breathe = 1 + Math.sin(time * 1.35) * 0.05;
  star.scale.setScalar(1.3 * breathe * (1 + starFlash * 0.55));
  starGlow.scale.setScalar(2.1 * (1 + Math.sin(time * 1.1) * 0.06) * (1 + starFlash * 0.5));
  starGlow.material.opacity = 0.34 + Math.sin(time * 1.7) * 0.05 + starFlash * 0.2;
  starFlash = Math.max(0, starFlash - dt * 0.9);
  starLight.intensity = 60 + Math.sin(time * 1.35) * 8 + starFlash * 55;

  garlandMat.size = (MOBILE ? 0.12 : 0.105) * (1 + Math.sin(time * 2.1) * 0.06);
  hiddenStar.scale.setScalar(1 + Math.sin(time * 2.4) * 0.12);
  hiddenGlow.material.opacity = 0.4 + Math.sin(time * 2.4) * 0.16;
  hiddenStar.rotation.y = time * 0.6;
  starfield.rotation.y = time * 0.004;

  composer.render();
}

/* ---------------------------------- 尺寸 ---------------------------------- */

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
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
  ctx.font = '600 58px "Songti SC", "STSong", "Noto Serif SC", serif';
  ctx.fillText('献给小邓姐姐的圣诞树', W / 2, 218);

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
  ctx.fillText('平安喜乐，万事胜意', W / 2, bottomY + 56);

  ctx.fillStyle = 'rgba(243, 221, 180, 0.5)';
  ctx.font = '19px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('2 0 2 6 · 1 2 · 2 5', W / 2, 1372);

  const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
  if (!blob) {
    toast('贺卡生成失败了，再试一次吧', 2600);
    return;
  }

  const file = new File([blob], '给小邓姐姐的圣诞树.png', { type: 'image/png' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: '献给小邓姐姐的圣诞树',
        text: '圣诞快乐，平安喜乐。',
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
  a.download = '给小邓姐姐的圣诞树.png';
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
  window.__treeDebug = { THREE, scene, camera, gifts, apples, ornamentData, treeGroup, view };
}

resize();
animate();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
