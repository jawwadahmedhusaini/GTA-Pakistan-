import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type { InteractiveShopMetadata } from './RainbowCentreBuilder';
import { cleanOpenRing, createExtrudedFootprintGeometry } from './polygonGeometry';
import { resolveStateLifeDoorSpecs, type StateLifeDoorSpec } from './stateLifeDoors';
import {
  buildStateLifeHollowInterior,
  type StateLifeInteractiveRig,
} from './StateLifeInteriorBuilder';

export interface StateLifeBuildingBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  setNightFactor: (nightFactor: number) => void;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveShops: InteractiveShopMetadata[];
  interactiveRig?: StateLifeInteractiveRig;
}

export interface StateLifeBuildingBuildOptions {
  castShadows?: boolean;
  textureSize?: number;
  anisotropy?: number;
}

interface StateLifeShopSpec {
  name: string;
  category: string;
  phone: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
  subHex: string;
  description: string;
}

const STATE_LIFE_SHOP_CATALOG: readonly StateLifeShopSpec[] = [
  {
    name: 'STATE LIFE POLICY DESK',
    category: 'insurance_office',
    phone: '021-35681104',
    bgHex: '#0b4432',
    borderHex: '#d9b85c',
    textHex: '#f8f5ea',
    subHex: '#a9e2c4',
    description: 'Central Zone policy renewals, maturity claims desk, and corporate life cover.',
  },
  {
    name: 'NATIONAL BANK BRANCH',
    category: 'banking',
    phone: '021-35682240',
    bgHex: '#123e2a',
    borderHex: '#d8b75a',
    textHex: '#f8f6ee',
    subHex: '#b9dec8',
    description: 'Saddar commercial accounts, utility bill collection, and foreign remittance counter.',
  },
  {
    name: 'VICTORIA OPTICS & LENS',
    category: 'optician',
    phone: '021-35683910',
    bgHex: '#1d2f45',
    borderHex: '#d4b260',
    textHex: '#f7f4ec',
    subHex: '#b8d3ee',
    description: 'Prescription Zeiss lenses, vintage tortoise frames, and clinical eye testing.',
  },
  {
    name: 'HAROON BESPOKE TAILORS',
    category: 'tailoring',
    phone: '021-35685122',
    bgHex: '#4a1d24',
    borderHex: '#dfba68',
    textHex: '#fff5e6',
    subHex: '#f2cfa0',
    description: 'Three-piece wool suiting, linen safari jackets, and formal corporate tailoring.',
  },
  {
    name: 'ZAINAB LEATHER EMPORIUM',
    category: 'leather_goods',
    phone: '021-35686705',
    bgHex: '#3e2418',
    borderHex: '#d9ae58',
    textHex: '#fdf2de',
    subHex: '#eac994',
    description: 'Export leather briefcases, jackets, belts, and handcrafted saddlery goods.',
  },
  {
    name: 'FAWARA CHAI & BAKERY',
    category: 'cafe',
    phone: '021-35684491',
    bgHex: '#5a3116',
    borderHex: '#e2bb63',
    textHex: '#fff5e1',
    subHex: '#f4d38e',
    description: 'Peshawari cardamom chai, chicken patties, cream rolls, and office lunchbox counter.',
  },
  {
    name: 'KARACHI BOOK CORNER',
    category: 'bookstore',
    phone: '021-35687815',
    bgHex: '#1e3540',
    borderHex: '#d5b05e',
    textHex: '#f7f3e8',
    subHex: '#c2dae4',
    description: 'Law journals, accountancy manuals, Karachi history books, and fountain pens.',
  },
  {
    name: 'CLIFTON WATCH HOUSE',
    category: 'watches',
    phone: '021-35689032',
    bgHex: '#252638',
    borderHex: '#dfc06e',
    textHex: '#f8f5ec',
    subHex: '#d0d0ea',
    description: 'Swiss quartz & mechanical wristwatches, strap fitting, and horology repairs.',
  },
  {
    name: 'CRESCENT PHARMA & CHEMIST',
    category: 'pharmacy',
    phone: '021-35681766',
    bgHex: '#144338',
    borderHex: '#d2bb6c',
    textHex: '#f4f8f4',
    subHex: '#b4dfd0',
    description: '24-hour dispensary, imported healthcare supplies, and diagnostic meters.',
  },
  {
    name: 'PAK TRAVEL & TOURS',
    category: 'travel_agency',
    phone: '021-35683308',
    bgHex: '#183755',
    borderHex: '#e0b75c',
    textHex: '#f8f6ef',
    subHex: '#b6d5f2',
    description: 'International ticketing, Umrah packages, and corporate travel visas.',
  },
];

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileableNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2D(ix, iy, freq, seed);
  const n10 = hash2D(ix + 1, iy, freq, seed);
  const n01 = hash2D(ix, iy + 1, freq, seed);
  const n11 = hash2D(ix + 1, iy + 1, freq, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTileable(u: number, v: number, baseFreq: number, seed: number): number {
  return (
    tileableNoise(u, v, baseFreq, seed) * 0.5 +
    tileableNoise(u, v, baseFreq * 2, seed + 19) * 0.28 +
    tileableNoise(u, v, baseFreq * 4, seed + 47) * 0.14 +
    tileableNoise(u, v, baseFreq * 8, seed + 91) * 0.08
  );
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function makeDataTex(
  data: Uint8Array,
  w: number,
  h: number,
  srgb: boolean,
  anisotropy: number,
  repeat: boolean = true,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildNormalDataTexture(
  height: Float32Array,
  w: number,
  h: number,
  strength: number,
  anisotropy: number,
): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const dx = height[y * w + xp] - height[y * w + xm];
      const dy = height[yp * w + x] - height[ym * w + x];
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const idx = (y * w + x) * 4;
      data[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  return makeDataTex(data, w, h, false, anisotropy, true);
}

function createCanvasOrFallback(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  fallbackRgba: () => Uint8Array,
  srgb: boolean,
  anisotropy: number,
  repeat: boolean = false,
): THREE.Texture {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      draw(ctx);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = anisotropy;
      tex.needsUpdate = true;
      return tex;
    }
  }
  return makeDataTex(fallbackRgba(), w, h, srgb, anisotropy, repeat);
}

const BITMAP_5X7: Record<string, readonly string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawBitmapText(
  data: Uint8Array,
  bufW: number,
  bufH: number,
  text: string,
  cx: number,
  cy: number,
  scaleX: number,
  scaleY: number,
  rgb: [number, number, number],
): void {
  const upper = text.toUpperCase();
  const charW = 6 * scaleX;
  const totalW = upper.length * charW - scaleX;
  const startX = Math.round(cx - totalW * 0.5);
  const startY = Math.round(cy - 3.5 * scaleY);
  for (let i = 0; i < upper.length; i++) {
    const glyph = BITMAP_5X7[upper[i]] ?? BITMAP_5X7[' '];
    for (let gy = 0; gy < 7; gy++) {
      const row = glyph[gy];
      for (let gx = 0; gx < 5; gx++) {
        if (row[gx] !== '1') continue;
        for (let sy = 0; sy < scaleY; sy++) {
          const pyRaw = startY + gy * scaleY + sy;
          const py = bufH - 1 - pyRaw;
          if (py < 0 || py >= bufH) continue;
          for (let sx = 0; sx < scaleX; sx++) {
            const px = startX + i * charW + gx * scaleX + sx;
            if (px < 0 || px >= bufW) continue;
            const idx = (py * bufW + px) * 4;
            data[idx] = rgb[0];
            data[idx + 1] = rgb[1];
            data[idx + 2] = rgb[2];
            data[idx + 3] = 255;
          }
        }
      }
    }
  }
}

/**
 * Generates weathered Late-Modernist Architectural Precast Concrete panels
 * with vertical shuttering ribs, tie-bolt dimples, and Karachi coastal patina.
 */
function createModernistConcreteMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  const panelRows = 4;
  const panelCols = 4;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * panelRows);
    const rv = (v * panelRows) % 1;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const col = Math.floor(u * panelCols);
      const ru = (u * panelCols) % 1;

      const seam = rv < 0.035 || rv > 0.975 || ru < 0.03 || ru > 0.98;
      const panelVar = hash2D(col, row, 16, 409);
      const grain = fbmTileable(u, v, 12, 433);
      const formStreak = tileableNoise(u, v * 0.25, 22, 461);
      const rainStreak = fbmTileable(u * 2.5, v * 0.35, 6, 499);

      // Tie-rod dimples near panel corners
      const d0 = Math.hypot(ru - 0.16, rv - 0.22);
      const d1 = Math.hypot(ru - 0.84, rv - 0.22);
      const d2 = Math.hypot(ru - 0.16, rv - 0.78);
      const d3 = Math.hypot(ru - 0.84, rv - 0.78);
      const hole = Math.min(d0, d1, d2, d3) < 0.034;

      const soot = Math.max(0, 1 - rainStreak * 1.15) * 0.16 + Math.max(0, 0.22 - rv) * 0.22;
      const tone = (panelVar - 0.5) * 14 + (grain - 0.5) * 15 + (formStreak - 0.5) * 8 - soot * 24;

      let r = 196 + tone;
      let g = 191 + tone * 0.96;
      let b = 180 + tone * 0.9;
      let h = 0.54 + (grain - 0.5) * 0.18 + (formStreak - 0.5) * 0.12;
      let rvByte = clampByte((0.83 + (1 - grain) * 0.12) * 255);
      let aoVal = 0.93 - soot * 0.26;

      if (seam || hole) {
        r = 128 + (grain - 0.5) * 10;
        g = 124 + (grain - 0.5) * 10;
        b = 117 + (grain - 0.5) * 10;
        h = 0.16;
        rvByte = 240;
        aoVal = 0.54;
      }

      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(r);
      albedo[idx + 1] = clampByte(g);
      albedo[idx + 2] = clampByte(b);
      albedo[idx + 3] = 255;
      rough[idx] = rvByte;
      rough[idx + 1] = rvByte;
      rough[idx + 2] = rvByte;
      rough[idx + 3] = 255;
      const aov = clampByte(aoVal * 255);
      ao[idx] = aov;
      ao[idx + 1] = aov;
      ao[idx + 2] = aov;
      ao[idx + 3] = 255;
      height[y * size + x] = h;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'state_life_concrete_panels',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(albedo, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 3.2, anisotropy),
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap: makeDataTex(rough, size, size, false, anisotropy),
    roughness: 0.88,
    aoMap: makeDataTex(ao, size, size, false, anisotropy),
    aoMapIntensity: 0.55,
    metalness: 0.04,
  });
}

/**
 * Generates warm travertine/exposed-aggregate precast concrete for podium columns,
 * spandrels, and vertical brise-soleil sun-breaker fins.
 */
function createTravertineFinsMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pebble = tileableNoise(u, v, 38, 601);
      const streak = tileableNoise(u * 2.5, v * 0.4, 14, 617);
      const grit = fbmTileable(u, v, 16, 641);
      const spec = (pebble - 0.5) * 18 + (grit - 0.5) * 14 + (streak - 0.5) * 10;

      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(216 + spec);
      albedo[idx + 1] = clampByte(209 + spec * 0.94);
      albedo[idx + 2] = clampByte(192 + spec * 0.86);
      albedo[idx + 3] = 255;

      const rv = clampByte((0.76 + (1 - grit) * 0.14) * 255);
      rough[idx] = rv;
      rough[idx + 1] = rv;
      rough[idx + 2] = rv;
      rough[idx + 3] = 255;

      const aov = clampByte((0.86 + pebble * 0.12) * 255);
      ao[idx] = aov;
      ao[idx + 1] = aov;
      ao[idx + 2] = aov;
      ao[idx + 3] = 255;

      height[y * size + x] = 0.48 + pebble * 0.34 + grit * 0.18;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'state_life_travertine_fins',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(albedo, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.8, anisotropy),
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: makeDataTex(rough, size, size, false, anisotropy),
    roughness: 0.82,
    aoMap: makeDataTex(ao, size, size, false, anisotropy),
    aoMapIntensity: 0.42,
    metalness: 0.05,
  });
}

function createDarkGraniteCladdingMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowSep = ((v * 6) % 1) < 0.04;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const colSep = ((u * 3) % 1) < 0.03;
      const n = fbmTileable(u, v, 14, 731);
      const speck = tileableNoise(u, v, 42, 757);
      const d = (n - 0.5) * 18 + (speck - 0.5) * 14 - (rowSep || colSep ? 16 : 0);
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(58 + d);
      data[idx + 1] = clampByte(62 + d);
      data[idx + 2] = clampByte(67 + d);
      data[idx + 3] = 255;
      height[y * size + x] = rowSep || colSep ? 0.16 : 0.48 + n * 0.34 + speck * 0.18;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'state_life_granite_cladding',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.4, anisotropy),
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.62,
    metalness: 0.12,
  });
}

function createGranitePavingMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * 6);
    const rv = (v * 6) % 1;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const su = (u * 6 + (row % 2) * 0.5) % 6;
      const ru = su % 1;
      const joint = rv < 0.05 || ru < 0.05;
      const n = fbmTileable(u, v, 14, 809);
      const speck = tileableNoise(u, v, 36, 823);
      const d = (n - 0.5) * 16 + (speck - 0.5) * 10 - (joint ? 24 : 0);
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(126 + d);
      data[idx + 1] = clampByte(127 + d);
      data[idx + 2] = clampByte(124 + d);
      data[idx + 3] = 255;
      height[y * size + x] = joint ? 0.12 : 0.55 + n * 0.3;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'state_life_granite_paving',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.2, anisotropy),
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.86,
    metalness: 0.05,
  });
}

function createRoofDeckMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rv = (v * 8) % 1;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const ru = (u * 8) % 1;
      const seam = rv < 0.05 || ru < 0.05;
      const n = fbmTileable(u, v, 10, 907);
      const d = (n - 0.5) * 18 - (seam ? 20 : 0);
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(152 + d);
      data[idx + 1] = clampByte(146 + d);
      data[idx + 2] = clampByte(135 + d);
      data[idx + 3] = 255;
      height[y * size + x] = seam ? 0.18 : 0.5 + n * 0.25;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'state_life_roof_screed',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 1.8, anisotropy),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.92,
    metalness: 0.04,
  });
}

function createLouverVentMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const slat = Math.sin(v * 20 * Math.PI * 2);
    const frame = Math.min(v, 1 - v) < 0.04 || Math.min(y / size, 1 - y / size) < 0.04;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = tileableNoise(u, v, 14, 941);
      const edge = Math.min(u, 1 - u) < 0.05 || frame;
      const shade = edge ? -12 : slat * 16 + (n - 0.5) * 8;
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(88 + shade);
      data[idx + 1] = clampByte(96 + shade);
      data[idx + 2] = clampByte(94 + shade);
      data[idx + 3] = 255;
      height[y * size + x] = edge ? 0.72 : 0.45 + slat * 0.35;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'state_life_mechanical_louver',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.5, anisotropy),
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.54,
    metalness: 0.38,
  });
}

function createShutterMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const corr = Math.sin(v * 22 * Math.PI * 2);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const dirt = fbmTileable(u, v, 8, 977);
      const shade = corr * 18 - dirt * 22;
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(116 + shade);
      data[idx + 1] = clampByte(124 + shade);
      data[idx + 2] = clampByte(130 + shade);
      data[idx + 3] = 255;
      height[y * size + x] = 0.5 + corr * 0.42;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'state_life_roller_shutter',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 3.0, anisotropy),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.52,
    metalness: 0.58,
  });
}

function createShopDisplayInteriorMaterial(variant: number, anisotropy: number): THREE.MeshStandardMaterial {
  const w = 128;
  const h = 96;
  const data = new Uint8Array(w * h * 4);

  const palettes: Array<readonly string[]> = [
    ['#0f513c', '#d8b65a', '#f2efe6', '#183f30', '#48886e', '#e7cf85'],
    ['#1d3a5c', '#c8a454', '#eae6dc', '#29547d', '#863b2d', '#d8c298'],
    ['#61242b', '#d9b562', '#f3ead8', '#3c4b37', '#895b35', '#2a3e5e'],
  ];
  const rowPal = palettes[variant % palettes.length];

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      let r = 212;
      let g = 204;
      let b = 188;
      if (v < 0.24) {
        // Counter desk bottom
        r = 76;
        g = 52;
        b = 34;
      } else if (v < 0.28) {
        // Lit glass counter top edge
        r = 248;
        g = 224;
        b = 172;
      } else if (v > 0.82) {
        // Interior ceiling & recessed lights
        const glow = Math.abs(Math.sin(u * Math.PI * 3));
        r = 232 + glow * 22;
        g = 216 + glow * 22;
        b = 178 + glow * 20;
      } else {
        const shelfBand = Math.floor(((v - 0.28) / 0.54) * 3);
        const shelfLocalV = (((v - 0.28) / 0.54) * 3) % 1;
        const colSlot = Math.floor(u * 5);
        if (shelfLocalV < 0.14) {
          r = 58;
          g = 42;
          b = 28;
        } else {
          const hex = rowPal[(colSlot + shelfBand * 2 + variant) % rowPal.length];
          const [cr, cg, cb] = hexToRgb(hex);
          const edgeShadow = Math.min((u * 5) % 1, 1 - ((u * 5) % 1)) < 0.12 ? 0.72 : 1.0;
          r = cr * edgeShadow;
          g = cg * edgeShadow;
          b = cb * edgeShadow;
        }
      }
      data[idx] = clampByte(r);
      data[idx + 1] = clampByte(g);
      data[idx + 2] = clampByte(b);
      data[idx + 3] = 255;
    }
  }

  const tex = makeDataTex(data, w, h, true, anisotropy, false);
  return new THREE.MeshStandardMaterial({
    name: `state_life_shop_interior_${variant}`,
    color: new THREE.Color('#ffffff'),
    map: tex,
    emissive: new THREE.Color('#ffdca4'),
    emissiveMap: tex,
    emissiveIntensity: 0.42,
    roughness: 0.7,
    metalness: 0.04,
  });
}

function createShopFasciaMaterial(spec: StateLifeShopSpec, anisotropy: number): THREE.MeshStandardMaterial {
  const w = 256;
  const h = 64;
  const [bgR, bgG, bgB] = hexToRgb(spec.bgHex);
  const [bdR, bdG, bdB] = hexToRgb(spec.borderHex);
  const [txR, txG, txB] = hexToRgb(spec.textHex);
  const [sbR, sbG, sbB] = hexToRgb(spec.subHex);

  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = spec.bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = spec.borderHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = spec.textHex;
      ctx.font = 'bold 18px "Trebuchet MS", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.name, w * 0.5, 25, w - 22);
      ctx.fillStyle = spec.subHex;
      ctx.font = '600 11px "Courier New", monospace';
      ctx.fillText(`${spec.category.replace('_', ' ').toUpperCase()}  |  ${spec.phone}`, w * 0.5, 47, w - 24);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const border = x < 4 || x >= w - 4 || y < 4 || y >= h - 4;
          const idx = (y * w + x) * 4;
          data[idx] = border ? bdR : bgR;
          data[idx + 1] = border ? bdG : bgG;
          data[idx + 2] = border ? bdB : bgB;
          data[idx + 3] = 255;
        }
      }
      drawBitmapText(data, w, h, spec.name.slice(0, 22), w * 0.5, 24, 1, 2, [txR, txG, txB]);
      drawBitmapText(data, w, h, spec.phone, w * 0.5, 47, 1, 1, [sbR, sbG, sbB]);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: `slb_shop_sign_${spec.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    color: new THREE.Color('#ffffff'),
    map: tex,
    emissive: new THREE.Color('#ffe7bc'),
    emissiveMap: tex,
    emissiveIntensity: 0.24,
    roughness: 0.42,
    metalness: 0.16,
  });
}

function createStateLifeCrownSignMaterial(
  headline: string,
  subtitle: string,
  anisotropy: number,
  matName: string,
): THREE.MeshStandardMaterial {
  const w = 512;
  const h = 112;
  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#073628');
      grad.addColorStop(0.5, '#0c4f3b');
      grad.addColorStop(1, '#073628');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#d8b458';
      ctx.lineWidth = 5;
      ctx.strokeRect(5, 5, w - 10, h - 10);

      // Emerald & gold State Life geometric arch emblem on left
      ctx.fillStyle = '#e4c268';
      ctx.beginPath();
      ctx.arc(48, 56, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0a4734';
      ctx.beginPath();
      ctx.arc(48, 56, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e4c268';
      ctx.fillRect(45, 42, 6, 28);

      ctx.fillStyle = '#faf5e4';
      ctx.font = 'bold 42px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(headline, w * 0.54, 44, w - 110);

      ctx.fillStyle = '#e8c973';
      ctx.font = 'bold 17px "Trebuchet MS", Arial, sans-serif';
      ctx.fillText(subtitle, w * 0.54, 84, w - 120);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const border = x < 6 || x >= w - 6 || y < 6 || y >= h - 6;
          const idx = (y * w + x) * 4;
          data[idx] = border ? 216 : 11;
          data[idx + 1] = border ? 180 : 72;
          data[idx + 2] = border ? 88 : 53;
          data[idx + 3] = 255;
        }
      }
      const headScaleX = Math.max(1, Math.min(4, Math.floor((w - 28) / Math.max(1, headline.length * 6))));
      const subScaleX = Math.max(1, Math.min(2, Math.floor((w - 28) / Math.max(1, subtitle.length * 6))));
      drawBitmapText(data, w, h, headline, w * 0.5, 42, headScaleX, 5, [252, 247, 230]);
      drawBitmapText(data, w, h, subtitle, w * 0.5, 84, subScaleX, 2, [232, 201, 115]);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: matName,
    color: new THREE.Color('#ffffff'),
    map: tex,
    emissive: new THREE.Color('#80f2c0'),
    emissiveMap: tex,
    emissiveIntensity: 0.2,
    roughness: 0.36,
    metalness: 0.22,
  });
}

interface StateLifeMaterials {
  concretePanels: THREE.MeshStandardMaterial;
  travertineFins: THREE.MeshStandardMaterial;
  graniteCladding: THREE.MeshStandardMaterial;
  granitePaving: THREE.MeshStandardMaterial;
  roofScreed: THREE.MeshStandardMaterial;
  louverVent: THREE.MeshStandardMaterial;
  shutter: THREE.MeshStandardMaterial;
  bronzeMullion: THREE.MeshStandardMaterial;
  stainlessRail: THREE.MeshStandardMaterial;
  emeraldAccent: THREE.MeshStandardMaterial;
  shopGlassFront: THREE.MeshStandardMaterial;
  officeDarkGlass: THREE.MeshStandardMaterial;
  officeWarmLitGlass: THREE.MeshStandardMaterial;
  lobbyGlassDoor: THREE.MeshStandardMaterial;
  beaconRed: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  acHousing: THREE.MeshStandardMaterial;
  shopInteriors: THREE.MeshStandardMaterial[];
  shopSigns: THREE.MeshStandardMaterial[];
  crownSignMain: THREE.MeshStandardMaterial;
  entranceFascia: THREE.MeshStandardMaterial;
}

function createStateLifeMaterials(size: number, anisotropy: number): StateLifeMaterials {
  const concretePanels = createModernistConcreteMaterial(size, anisotropy);
  const travertineFins = createTravertineFinsMaterial(size, anisotropy);
  const graniteCladding = createDarkGraniteCladdingMaterial(size, anisotropy);
  const granitePaving = createGranitePavingMaterial(size, anisotropy);
  const roofScreed = createRoofDeckMaterial(size, anisotropy);
  const louverVent = createLouverVentMaterial(size, anisotropy);
  const shutter = createShutterMaterial(size, anisotropy);

  const bronzeMullion = new THREE.MeshStandardMaterial({
    name: 'state_life_bronze_mullion',
    color: new THREE.Color('#3b322b'),
    roughness: 0.34,
    metalness: 0.72,
  });

  const stainlessRail = new THREE.MeshStandardMaterial({
    name: 'state_life_steel_rail',
    color: new THREE.Color('#6a727a'),
    roughness: 0.38,
    metalness: 0.78,
  });

  const emeraldAccent = new THREE.MeshStandardMaterial({
    name: 'state_life_emerald_band',
    color: new THREE.Color('#0c543e'),
    roughness: 0.48,
    metalness: 0.16,
  });

  const shopGlassFront = new THREE.MeshStandardMaterial({
    name: 'state_life_shop_glass',
    color: new THREE.Color('#9cd0da'),
    roughness: 0.1,
    metalness: 0.18,
    transparent: true,
    opacity: 0.17,
    depthWrite: false,
  });

  const officeDarkGlass = new THREE.MeshStandardMaterial({
    name: 'state_life_office_dark_glass',
    color: new THREE.Color('#19333a'),
    emissive: new THREE.Color('#0c1e24'),
    emissiveIntensity: 0.2,
    roughness: 0.12,
    metalness: 0.36,
  });

  const officeWarmLitGlass = new THREE.MeshStandardMaterial({
    name: 'state_life_office_lit_glass',
    color: new THREE.Color('#95876f'),
    emissive: new THREE.Color('#ffd99a'),
    emissiveIntensity: 0.42,
    roughness: 0.14,
    metalness: 0.24,
  });

  const lobbyGlassDoor = new THREE.MeshStandardMaterial({
    name: 'state_life_lobby_glass',
    color: new THREE.Color('#1d353b'),
    emissive: new THREE.Color('#a8804a'),
    emissiveIntensity: 0.24,
    roughness: 0.1,
    metalness: 0.38,
  });

  const beaconRed = new THREE.MeshStandardMaterial({
    name: 'state_life_aviation_beacon',
    color: new THREE.Color('#cc2424'),
    emissive: new THREE.Color('#ff2e1e'),
    emissiveIntensity: 1.25,
    roughness: 0.25,
    metalness: 0.1,
  });

  const lanternGlow = new THREE.MeshStandardMaterial({
    name: 'state_life_canopy_downlight',
    color: new THREE.Color('#fff2cf'),
    emissive: new THREE.Color('#ffd37d'),
    emissiveIntensity: 0.72,
    roughness: 0.3,
    metalness: 0.08,
  });

  const acHousing = new THREE.MeshStandardMaterial({
    name: 'state_life_hvac_unit',
    color: new THREE.Color('#c8c8c0'),
    roughness: 0.65,
    metalness: 0.24,
  });

  const shopInteriors = [0, 1, 2].map((v) => createShopDisplayInteriorMaterial(v, anisotropy));
  const shopSigns = STATE_LIFE_SHOP_CATALOG.map((spec) => createShopFasciaMaterial(spec, anisotropy));
  const crownSignMain = createStateLifeCrownSignMaterial(
    'STATE LIFE',
    'ABDULLAH HAROON ROAD  |  BUILDING NO. 11',
    anisotropy,
    'state_life_crown_sign',
  );
  const entranceFascia = createStateLifeCrownSignMaterial(
    'STATE LIFE BUILDING NO. 11',
    'KARACHI CENTRAL ZONE',
    anisotropy,
    'state_life_entrance_fascia',
  );

  return {
    concretePanels,
    travertineFins,
    graniteCladding,
    granitePaving,
    roofScreed,
    louverVent,
    shutter,
    bronzeMullion,
    stainlessRail,
    emeraldAccent,
    shopGlassFront,
    officeDarkGlass,
    officeWarmLitGlass,
    lobbyGlassDoor,
    beaconRed,
    lanternGlow,
    acHousing,
    shopInteriors,
    shopSigns,
    crownSignMain,
    entranceFascia,
  };
}

interface OrientedEdge {
  idx: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  midX: number;
  midZ: number;
  len: number;
  yaw: number;
  outX: number;
  outZ: number;
  tx: number;
  tz: number;
}

function pointInPolygonXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    if ((zi > pt.z) !== (zj > pt.z) && pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointToRingDist(pt: LocalPoint2D, ring: LocalPoint2D[]): number {
  let minSq = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lsq = dx * dx + dz * dz;
    const t = lsq > 1e-8 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / lsq)) : 0;
    const px = a.x + t * dx;
    const pz = a.z + t * dz;
    const dsq = (pt.x - px) ** 2 + (pt.z - pz) ** 2;
    if (dsq < minSq) minSq = dsq;
  }
  return Math.sqrt(minSq);
}

function extractOutwardEdges(ring: LocalPoint2D[], minLen: number): OrientedEdge[] {
  const edges: OrientedEdge[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < minLen) continue;
    const tx = dx / len;
    const tz = dz / len;
    let outX = tz;
    let outZ = -tx;
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;

    if (pointInPolygonXZ({ x: midX + outX * 0.45, z: midZ + outZ * 0.45 }, ring)) {
      outX = -outX;
      outZ = -outZ;
    }

    edges.push({
      idx: i,
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      midX,
      midZ,
      len,
      yaw: Math.atan2(outX, outZ),
      outX,
      outZ,
      tx,
      tz,
    });
  }
  return edges;
}

function polygonSignedAreaXZ(ring: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

function expandRingOutward(ring: LocalPoint2D[], offset: number): LocalPoint2D[] {
  const area = polygonSignedAreaXZ(ring);
  const sign = area >= 0 ? 1 : -1;
  const out: LocalPoint2D[] = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const prev = ring[(i - 1 + n) % n];
    const curr = ring[i];
    const next = ring[(i + 1) % n];
    const e1x = curr.x - prev.x;
    const e1z = curr.z - prev.z;
    const l1 = Math.hypot(e1x, e1z) || 1;
    const n1x = (e1z / l1) * sign;
    const n1z = (-e1x / l1) * sign;
    const e2x = next.x - curr.x;
    const e2z = next.z - curr.z;
    const l2 = Math.hypot(e2x, e2z) || 1;
    const n2x = (e2z / l2) * sign;
    const n2z = (-e2x / l2) * sign;
    let bx = n1x + n2x;
    let bz = n1z + n2z;
    const bl = Math.hypot(bx, bz);
    if (bl < 1e-4) {
      bx = n1x;
      bz = n1z;
    } else {
      bx /= bl;
      bz /= bl;
    }
    const cosHalf = Math.max(0.45, bx * n1x + bz * n1z);
    const miter = Math.min(offset * 1.75, offset / cosHalf);
    out.push({ x: curr.x + bx * miter, z: curr.z + bz * miter });
  }
  return out;
}

function shrinkRingInward(ring: LocalPoint2D[], inset: number): LocalPoint2D[] {
  return expandRingOutward(ring, -inset);
}

function findSafeSpotInsideRing(
  ring: LocalPoint2D[],
  minClearance: number,
  avoidRing?: LocalPoint2D[],
  avoidClearance: number = 0,
): LocalPoint2D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of ring) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  let best: LocalPoint2D = { x: (minX + maxX) * 0.5, z: (minZ + maxZ) * 0.5 };
  let bestScore = -Infinity;
  const steps = 16;
  for (let gx = 1; gx < steps; gx++) {
    const x = minX + ((maxX - minX) * gx) / steps;
    for (let gz = 1; gz < steps; gz++) {
      const z = minZ + ((maxZ - minZ) * gz) / steps;
      const pt = { x, z };
      if (!pointInPolygonXZ(pt, ring)) continue;
      if (avoidRing && pointInPolygonXZ(pt, avoidRing)) continue;
      const dRing = pointToRingDist(pt, ring);
      if (dRing < minClearance) continue;
      const dAvoid = avoidRing ? pointToRingDist(pt, avoidRing) : 99;
      if (avoidRing && dAvoid < avoidClearance) continue;
      const score = Math.min(dRing, dAvoid);
      if (score > bestScore) {
        bestScore = score;
        best = pt;
      }
    }
  }
  return best;
}

function ensureUv2(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.getAttribute('uv') && !geo.getAttribute('uv2')) {
    geo.setAttribute('uv2', geo.getAttribute('uv'));
  }
  return geo;
}

class StaticGeometryBatcher {
  private readonly buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);

  public add(
    mat: THREE.Material,
    srcGeo: THREE.BufferGeometry,
    edgeMatrix: THREE.Matrix4 | null,
    lx: number,
    ly: number,
    lz: number,
    rx: number = 0,
    ry: number = 0,
    rz: number = 0,
    sx: number = 1,
    sy: number = 1,
    sz: number = 1,
    worldUvScale: number = 0,
  ): void {
    const cloned = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    if (!cloned.getAttribute('normal')) cloned.computeVertexNormals();
    if (!cloned.getAttribute('uv')) {
      const count = cloned.getAttribute('position').count;
      cloned.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(cloned.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        cloned.deleteAttribute(key);
      }
    }

    if (worldUvScale > 0) {
      const posAttr = cloned.getAttribute('position');
      const nrmAttr = cloned.getAttribute('normal');
      const uvAttr = cloned.getAttribute('uv');
      for (let i = 0; i < posAttr.count; i++) {
        const px = posAttr.getX(i) * sx;
        const py = posAttr.getY(i) * sy;
        const pz = posAttr.getZ(i) * sz;
        const nx = Math.abs(nrmAttr.getX(i));
        const ny = Math.abs(nrmAttr.getY(i));
        const nz = Math.abs(nrmAttr.getZ(i));
        let u = 0;
        let v = 0;
        if (ny >= nx && ny >= nz) {
          u = (px + lx) * worldUvScale;
          v = (pz + lz) * worldUvScale;
        } else if (nx >= nz) {
          u = (pz + lz) * worldUvScale;
          v = (py + ly) * worldUvScale;
        } else {
          u = (px + lx) * worldUvScale;
          v = (py + ly) * worldUvScale;
        }
        uvAttr.setXY(i, u, v);
      }
    }

    this.tmpPos.set(lx, ly, lz);
    this.tmpEuler.set(rx, ry, rz);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpScale.set(sx, sy, sz);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    if (edgeMatrix) this.tmpMat.premultiply(edgeMatrix);
    cloned.applyMatrix4(this.tmpMat);

    const list = this.buckets.get(mat);
    if (list) list.push(cloned);
    else this.buckets.set(mat, [cloned]);
  }

  public flush(
    parent: THREE.Group,
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
    castShadowSet: Set<THREE.Material>,
    castShadows: boolean,
  ): void {
    let idx = 0;
    for (const [mat, geos] of this.buckets) {
      if (geos.length === 0) continue;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeVertexNormals();
      ensureUv2(merged);
      const mesh = new THREE.Mesh(trackGeo(merged), mat);
      mesh.name = `state_life_batch_${mat.name || idx}`;
      mesh.castShadow = castShadows && castShadowSet.has(mat);
      mesh.receiveShadow = true;
      parent.add(mesh);
      idx++;
    }
  }
}

/**
 * Builds the photorealistic State Life Building No. 11 (`way/526498276` + `way/526498275`)
 * on Abdullah Haroon Road (Victoria Road) just north of Fawara Chowk in Saddar, Karachi:
 * - Two-storey Late-Modernist commercial podium (`way/526498276`) with basalt/granite sidewalk apron,
 *   Abdullah Haroon Rd cantilevered main entrance lobby canopy, 28+ clickable street-level showrooms,
 *   and bronze-anodized mezzanine ribbon glazing + podium roof terrace;
 * - Nine-storey sculpted chamfered twin-wing office tower (`way/526498275`) rising 43m+ above Saddar,
 *   articulated with precast concrete brise-soleil sun-breakers, projecting floor spandrels,
 *   recessed elevator core louver shafts, rooftop penthouse/water tank, aviation beacon masts,
 *   and backlit green/gold "STATE LIFE" skyline crowns.
 */
export function buildStateLifeBuildingSite(
  podiumBuilding: ProcessedBuilding,
  towerBuilding?: ProcessedBuilding,
  options: StateLifeBuildingBuildOptions = {},
): StateLifeBuildingBuildResult {
  const castShadows = options.castShadows ?? true;
  const texSize = options.textureSize ?? (castShadows ? 512 : 256);
  const anisotropy = options.anisotropy ?? (castShadows ? 8 : 4);

  const group = new THREE.Group();
  group.name = 'hero_state_life_building';

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const interactiveShops: InteractiveShopMetadata[] = [];
  const worldNightLightAnchors: NightLightAnchor[] = [];

  const podiumClean = cleanOpenRing(podiumBuilding.footprintLocal);
  if (podiumClean.length < 3) {
    return {
      group,
      geometries,
      extraMaterials: [],
      setNightFactor: () => {},
      worldNightLightAnchors,
      interactiveShops,
    };
  }

  const rawTowerClean = towerBuilding ? cleanOpenRing(towerBuilding.footprintLocal) : [];
  const towerClean = rawTowerClean.length >= 3 ? rawTowerClean : shrinkRingInward(podiumClean, 7.5);

  const mats = createStateLifeMaterials(texSize, anisotropy);
  const batcher = new StaticGeometryBatcher();

  const apronH = 0.08;
  const plinthH = 0.42;
  const gndFloorH = 4.55;
  const mezzFloorH = 3.85;
  const podiumRoofY = plinthH + gndFloorH + mezzFloorH; // 8.82m
  const towerFloors = Math.max(9, towerBuilding?.levels ?? 9); // 9 upper tower levels = 11 storeys total
  const towerFloorH = 3.6;
  const towerBodyH = towerFloors * towerFloorH; // 32.40m
  const towerRoofY = podiumRoofY + towerBodyH; // 41.22m

  const makeExtruded = (ring: LocalPoint2D[], baseY: number, height: number, uvScale: number): THREE.BufferGeometry => {
    const geo = createExtrudedFootprintGeometry(ring, height, { baseY, uvScale });
    return ensureUv2(trackGeo(geo ?? new THREE.BoxGeometry(1, 1, 1)));
  };

  // 1. Continuous Granite-Aggregate Footpath Apron & Stepped Plinth
  const apronRing = expandRingOutward(podiumClean, 2.05);
  const apronGeo = makeExtruded(apronRing, 0, apronH, 0.14);
  const apronMesh = new THREE.Mesh(apronGeo, mats.granitePaving);
  apronMesh.name = 'state_life_sidewalk_apron';
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  const plinthRing = expandRingOutward(podiumClean, 0.44);
  const plinthGeo = makeExtruded(plinthRing, 0, plinthH, 0.22);
  const plinthMesh = new THREE.Mesh(plinthGeo, mats.graniteCladding);
  plinthMesh.name = 'state_life_granite_plinth';
  plinthMesh.castShadow = castShadows;
  plinthMesh.receiveShadow = true;
  group.add(plinthMesh);

  // 2. Mezzanine Upper Podium Mass (Ground Floor hollowed for walkable corporate concourse!)
  const podiumGeo = makeExtruded(podiumClean, plinthH + gndFloorH, mezzFloorH, 0.22);
  const podiumMesh = new THREE.Mesh(podiumGeo, mats.concretePanels);
  podiumMesh.name = 'state_life_podium_body';
  podiumMesh.castShadow = castShadows;
  podiumMesh.receiveShadow = true;
  group.add(podiumMesh);

  // 2a. Walkable Hollow Corporate Concourse, Elevator Lobby & Retail Arcade
  const doorSpecs = resolveStateLifeDoorSpecs(podiumBuilding);
  const doorByOrigEdge = new Map<number, StateLifeDoorSpec>();
  for (const ds of doorSpecs) doorByOrigEdge.set(ds.edgeIndex, ds);
  const interiorRes = buildStateLifeHollowInterior({
    clean: podiumClean,
    doors: doorSpecs,
    exteriorWallMat: mats.concretePanels,
    trimMat: mats.travertineFins,
    plinthMat: mats.graniteCladding,
    emeraldMat: mats.emeraldAccent,
    bronzeMat: mats.bronzeMullion,
    steelMat: mats.stainlessRail,
    castShadows,
    trackGeo,
  });
  group.add(interiorRes.group);

  // Podium Roof Deck Screed + Emerald Edge Band + Cantilevered Cornice
  const podiumCorniceRing = expandRingOutward(podiumClean, 0.34);
  const podiumCorniceGeo = makeExtruded(podiumCorniceRing, podiumRoofY - 0.12, 0.38, 0.22);
  const podiumCorniceMesh = new THREE.Mesh(podiumCorniceGeo, mats.travertineFins);
  podiumCorniceMesh.name = 'state_life_podium_cornice';
  podiumCorniceMesh.castShadow = castShadows;
  podiumCorniceMesh.receiveShadow = true;
  group.add(podiumCorniceMesh);

  const podiumDeckGeo = makeExtruded(podiumClean, podiumRoofY + 0.24, 0.08, 0.18);
  const podiumDeckMesh = new THREE.Mesh(podiumDeckGeo, mats.roofScreed);
  podiumDeckMesh.name = 'state_life_podium_roof_deck';
  podiumDeckMesh.receiveShadow = true;
  group.add(podiumDeckMesh);

  // 3. 9-Storey Sculpted Modernist Tower Mass (way/526498275)
  const towerGeo = makeExtruded(towerClean, podiumRoofY + 0.16, towerRoofY - (podiumRoofY + 0.16), 0.22);
  const towerMesh = new THREE.Mesh(towerGeo, mats.concretePanels);
  towerMesh.name = 'state_life_tower_body';
  towerMesh.castShadow = castShadows;
  towerMesh.receiveShadow = true;
  group.add(towerMesh);

  // Tower Roof Cantilever Crown Slab & Terrace Screed
  const towerCrownRing = expandRingOutward(towerClean, 0.42);
  const towerCrownGeo = makeExtruded(towerCrownRing, towerRoofY - 0.16, 0.5, 0.22);
  const towerCrownMesh = new THREE.Mesh(towerCrownGeo, mats.travertineFins);
  towerCrownMesh.name = 'state_life_tower_crown_slab';
  towerCrownMesh.castShadow = castShadows;
  towerCrownMesh.receiveShadow = true;
  group.add(towerCrownMesh);

  const towerDeckGeo = makeExtruded(towerClean, towerRoofY + 0.32, 0.08, 0.18);
  const towerDeckMesh = new THREE.Mesh(towerDeckGeo, mats.roofScreed);
  towerDeckMesh.name = 'state_life_tower_roof_deck';
  towerDeckMesh.receiveShadow = true;
  group.add(towerDeckMesh);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const railPostGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 8);
  const mastGeo = new THREE.CylinderGeometry(0.05, 0.09, 1, 8);
  const beaconSphereGeo = new THREE.SphereGeometry(0.24, 10, 8);
  const acFanGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.04, 12);
  acFanGeo.rotateX(Math.PI * 0.5);
  const signPlaneGeo = new THREE.PlaneGeometry(1, 1);

  const edgePos = new THREE.Vector3();
  const edgeQuat = new THREE.Quaternion();
  const edgeEuler = new THREE.Euler();
  const edgeScale = new THREE.Vector3(1, 1, 1);
  const edgeMat = new THREE.Matrix4();

  const buildEdgeMatrix = (midX: number, midZ: number, yaw: number): THREE.Matrix4 => {
    edgePos.set(midX, 0, midZ);
    edgeEuler.set(0, yaw, 0);
    edgeQuat.setFromEuler(edgeEuler);
    return new THREE.Matrix4().compose(edgePos, edgeQuat, edgeScale);
  };

  // =========================================================================
  // 4. PODIUM FACADE, MAIN ABDULLAH HAROON RD ENTRANCE & INTERACTIVE SHOPS
  // =========================================================================
  const podiumEdges = extractOutwardEdges(podiumClean, 4.0);
  // Find primary Abdullah Haroon Road east frontage (`outX` highest positive)
  let mainEastEdgeIdx = 0;
  let bestEastScore = -Infinity;
  for (let i = 0; i < podiumEdges.length; i++) {
    const score = podiumEdges[i].outX * 100 + podiumEdges[i].len;
    if (score > bestEastScore) {
      bestEastScore = score;
      mainEastEdgeIdx = i;
    }
  }

  let shopCounter = 0;
  const mezzBaseY = plinthH + gndFloorH; // 4.97m

  for (let eIdx = 0; eIdx < podiumEdges.length; eIdx++) {
    const edge = podiumEdges[eIdx];
    const em = buildEdgeMatrix(edge.midX, edge.midZ, edge.yaw);
    const isEastAbdullahHaroon = eIdx === mainEastEdgeIdx;
    const streetName = isEastAbdullahHaroon
      ? 'Abdullah Haroon Road'
      : edge.outZ > 0.5
        ? 'Fawara Chowk Approach'
        : edge.outZ < -0.5
          ? 'Zainab Market Lane'
          : 'Saddar Service Arcade';

    // Corner structural travertine pilasters
    batcher.add(
      mats.travertineFins,
      unitBox,
      em,
      -edge.len * 0.5 + 0.34,
      plinthH + (gndFloorH + mezzFloorH) * 0.5,
      0.1,
      0,
      0,
      0,
      0.68,
      gndFloorH + mezzFloorH,
      0.34,
      0.18,
    );

    // Projecting mezzanine belt beam & parapet emerald trim
    batcher.add(
      mats.travertineFins,
      unitBox,
      em,
      0,
      mezzBaseY - 0.14,
      0.16,
      0,
      0,
      0,
      edge.len + 0.36,
      0.42,
      0.4,
      0.2,
    );
    batcher.add(
      mats.emeraldAccent,
      unitBox,
      em,
      0,
      podiumRoofY + 0.08,
      0.34,
      0,
      0,
      0,
      edge.len + 0.62,
      0.22,
      0.08,
      0.2,
    );

    // Podium Rooftop Terrace Steel Railing along outer perimeter
    const railH = 1.05;
    batcher.add(
      mats.stainlessRail,
      unitBox,
      em,
      0,
      podiumRoofY + 0.26 + railH,
      0.12,
      0,
      0,
      0,
      edge.len,
      0.06,
      0.06,
    );
    batcher.add(
      mats.stainlessRail,
      unitBox,
      em,
      0,
      podiumRoofY + 0.26 + railH * 0.52,
      0.12,
      0,
      0,
      0,
      edge.len,
      0.04,
      0.04,
    );
    const postCount = Math.max(4, Math.floor(edge.len / 2.2));
    for (let p = 0; p <= postCount; p++) {
      const px = -edge.len * 0.5 + 0.4 + ((edge.len - 0.8) * p) / postCount;
      batcher.add(
        mats.stainlessRail,
        railPostGeo,
        em,
        px,
        podiumRoofY + 0.26 + railH * 0.5,
        0.12,
        0,
        0,
        0,
        1,
        railH,
        1,
      );
    }

    // Divide each podium edge into ~7.1m commercial showroom bays
    const usableW = Math.max(4.5, edge.len - 1.6);
    const bayCount = Math.max(4, Math.round(usableW / 7.2));
    const bayW = usableW / bayCount;
    const edgeDoor = doorByOrigEdge.get(edge.idx);
    const portalBay = edgeDoor ? Math.floor(bayCount * 0.5) : -1;

    for (let b = 0; b < bayCount; b++) {
      const bayCx = -usableW * 0.5 + (b + 0.5) * bayW;

      // Dark granite structural pier between bays
      if (b > 0) {
        const pierX = -usableW * 0.5 + b * bayW;
        batcher.add(
          mats.graniteCladding,
          unitBox,
          em,
          pierX,
          plinthH + gndFloorH * 0.5,
          0.11,
          0,
          0,
          0,
          0.54,
          gndFloorH,
          0.32,
          0.25,
        );
        // Mezzanine precast fin above pier
        batcher.add(
          mats.travertineFins,
          unitBox,
          em,
          pierX,
          mezzBaseY + mezzFloorH * 0.5,
          0.12,
          0,
          0,
          0,
          0.44,
          mezzFloorH - 0.1,
          0.3,
          0.25,
        );
      }

      // Mezzanine 1st-floor continuous ribbon window band + bronze mullions
      const mezzWinW = bayW - 0.56;
      const mezzWinH = 2.48;
      const mezzWinY = mezzBaseY + 1.95;
      const mezzLit = (b + eIdx * 3) % 3 === 1;
      batcher.add(
        mezzLit ? mats.officeWarmLitGlass : mats.officeDarkGlass,
        unitBox,
        em,
        bayCx,
        mezzWinY,
        0.04,
        0,
        0,
        0,
        mezzWinW,
        mezzWinH,
        0.08,
      );
      batcher.add(
        mats.travertineFins,
        unitBox,
        em,
        bayCx,
        mezzWinY - mezzWinH * 0.5 - 0.1,
        0.16,
        0,
        0,
        0,
        mezzWinW + 0.08,
        0.14,
        0.26,
      );
      batcher.add(
        mats.bronzeMullion,
        unitBox,
        em,
        bayCx,
        mezzWinY + mezzWinH * 0.5 + 0.06,
        0.1,
        0,
        0,
        0,
        mezzWinW,
        0.08,
        0.12,
      );
      const mezzSubMullions = Math.max(2, Math.floor(mezzWinW / 1.5));
      for (let sm = 1; sm < mezzSubMullions; sm++) {
        const mx = bayCx - mezzWinW * 0.5 + (mezzWinW * sm) / mezzSubMullions;
        batcher.add(
          mats.bronzeMullion,
          unitBox,
          em,
          mx,
          mezzWinY,
          0.09,
          0,
          0,
          0,
          0.07,
          mezzWinH,
          0.1,
        );
      }

      // Walkable Portal Bay (East Main Lobby under canopy + West Service + North Zainab Market)
      if (b === portalBay) {
        const lobbyW = bayW - 0.4;
        if (!isEastAbdullahHaroon) {
          // Compact modernist hood & light over secondary rear/market portals
          batcher.add(mats.travertineFins, unitBox, em, bayCx, plinthH + 3.65, 0.95, 0, 0, 0, lobbyW * 0.72, 0.22, 1.8, 0.25);
          batcher.add(mats.emeraldAccent, unitBox, em, bayCx, plinthH + 3.76, 0.98, 0, 0, 0, lobbyW * 0.74, 0.08, 1.82);
          continue;
        }
        // Main Abdullah Haroon Rd portal keeps the grand porte-cochere canopy & fascia plaque (doors are in interior shell!)
        batcher.add(
          mats.bronzeMullion,
          unitBox,
          em,
          bayCx,
          plinthH + 3.62,
          0.12,
          0,
          0,
          0,
          lobbyW - 0.4,
          0.24,
          0.18,
        );
        // Flanking mullion trims outside clear walkable doorway width (kept clear of center opening)

        // Cantilevered modernist concrete porte-cochere lobby canopy
        const canopyW = lobbyW + 0.1;
        const canopyD = 2.65;
        const canopyY = plinthH + 3.85;
        batcher.add(
          mats.travertineFins,
          unitBox,
          em,
          bayCx,
          canopyY,
          canopyD * 0.5,
          0,
          0,
          0,
          canopyW,
          0.32,
          canopyD,
          0.25,
        );
        batcher.add(
          mats.emeraldAccent,
          unitBox,
          em,
          bayCx,
          canopyY + 0.16,
          canopyD * 0.5 + 0.04,
          0,
          0,
          0,
          canopyW + 0.06,
          0.12,
          canopyD + 0.04,
        );
        // Under-canopy warm LED light panels
        for (const lx of [-canopyW * 0.28, 0, canopyW * 0.28]) {
          batcher.add(
            mats.lanternGlow,
            unitBox,
            em,
            bayCx + lx,
            canopyY - 0.18,
            canopyD * 0.55,
            0,
            0,
            0,
            0.9,
            0.05,
            0.45,
          );
        }

        // Main "STATE LIFE BUILDING NO. 11" lobby fascia plaque above canopy
        const fasciaMesh = new THREE.Mesh(trackGeo(signPlaneGeo.clone()), mats.entranceFascia);
        fasciaMesh.name = 'state_life_main_entrance_fascia';
        const fLocal = new THREE.Vector3(bayCx, canopyY + 0.52, canopyD + 0.05).applyMatrix4(em);
        fasciaMesh.position.copy(fLocal);
        fasciaMesh.rotation.y = edge.yaw;
        fasciaMesh.scale.set(canopyW - 0.6, 0.85, 1);
        group.add(fasciaMesh);

        // Lobby granite threshold steps
        batcher.add(
          mats.granitePaving,
          unitBox,
          em,
          bayCx,
          apronH + 0.15,
          0.9,
          0,
          0,
          0,
          canopyW * 0.9,
          0.26,
          1.4,
          0.35,
        );

        // Exterior podium entrance night anchor
        const anchorWorld = new THREE.Vector3(bayCx, canopyY - 0.25, canopyD * 0.65).applyMatrix4(em);
        worldNightLightAnchors.push({
          x: Number(anchorWorld.x.toFixed(2)),
          y: Number(anchorWorld.y.toFixed(2)),
          z: Number(anchorWorld.z.toFixed(2)),
          colorHex: 0xffd78c,
          maxIntensity: 2.2,
          distance: 18,
        });
        continue;
      }

      // Interactive Ground-Floor Commercial Shopfront
      const spec = STATE_LIFE_SHOP_CATALOG[shopCounter % STATE_LIFE_SHOP_CATALOG.length];
      const variantIdx = shopCounter % mats.shopInteriors.length;
      const signMat = mats.shopSigns[shopCounter % mats.shopSigns.length];
      const interiorMat = mats.shopInteriors[variantIdx];

      const shopW = bayW - 0.68;
      const shopH = 3.18;
      const shopId = `slb_shop_${shopCounter + 1}`;
      const shopWorldPos = new THREE.Vector3(bayCx, plinthH + shopH * 0.5, 0.25).applyMatrix4(em);
      const shutterState = shopCounter % 7;
      const status: 'open' | 'half_open' | 'closed' =
        shutterState <= 4 ? 'open' : shutterState === 5 ? 'half_open' : 'closed';

      const shopMeta: InteractiveShopMetadata = {
        id: shopId,
        name: spec.name,
        category: spec.category,
        phone: spec.phone,
        status,
        floor: 0,
        facadeIndex: eIdx,
        bayIndex: b,
        widthMeters: Number(shopW.toFixed(2)),
        worldCenter: {
          x: Number(shopWorldPos.x.toFixed(2)),
          y: Number(shopWorldPos.y.toFixed(2)),
          z: Number(shopWorldPos.z.toFixed(2)),
        },
        facingYaw: Number(edge.yaw.toFixed(4)),
        description: `${spec.description} (${streetName}, State Life Building No. 11).`,
      };
      interactiveShops.push(shopMeta);

      // Bronze aluminum storefront frame & recessed niche
      batcher.add(
        mats.bronzeMullion,
        unitBox,
        em,
        bayCx,
        plinthH + shopH + 0.06,
        0.1,
        0,
        0,
        0,
        shopW,
        0.1,
        0.18,
      );

      // Dedicated clickable Shop Group
      const shopGroup = new THREE.Group();
      shopGroup.name = shopId;
      shopGroup.userData.interactiveShop = shopMeta;

      if (shutterState <= 4) {
        // Open commercial showroom with lit counter/shelf interior & low-opacity glass
        const intMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(shopW - 0.22, shopH - 0.14, 0.12)), interiorMat);
        intMesh.name = `${shopId}_interior`;
        intMesh.userData.interactiveShop = shopMeta;
        const intPos = new THREE.Vector3(bayCx, plinthH + (shopH - 0.14) * 0.5, 0.02).applyMatrix4(em);
        intMesh.position.copy(intPos);
        intMesh.rotation.y = edge.yaw;
        shopGroup.add(intMesh);

        const glassMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(shopW - 0.16, shopH - 0.1, 0.04)), mats.shopGlassFront);
        glassMesh.name = `${shopId}_glass`;
        glassMesh.userData.interactiveShop = shopMeta;
        const gPos = new THREE.Vector3(bayCx, plinthH + (shopH - 0.1) * 0.5, 0.12).applyMatrix4(em);
        glassMesh.position.copy(gPos);
        glassMesh.rotation.y = edge.yaw;
        shopGroup.add(glassMesh);

        // Doorway aluminum vertical divider
        batcher.add(
          mats.bronzeMullion,
          unitBox,
          em,
          bayCx - shopW * 0.22,
          plinthH + shopH * 0.5,
          0.13,
          0,
          0,
          0,
          0.06,
          shopH,
          0.08,
        );
      } else if (shutterState === 5) {
        // Half-rolled corrugated steel shutter
        const intMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(shopW - 0.22, shopH * 0.55, 0.12)), interiorMat);
        intMesh.name = `${shopId}_interior_partial`;
        intMesh.userData.interactiveShop = shopMeta;
        const intPos = new THREE.Vector3(bayCx, plinthH + shopH * 0.275, 0.02).applyMatrix4(em);
        intMesh.position.copy(intPos);
        intMesh.rotation.y = edge.yaw;
        shopGroup.add(intMesh);

        const halfShut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(shopW - 0.12, shopH * 0.48, 0.1)), mats.shutter);
        halfShut.name = `${shopId}_shutter_half`;
        halfShut.userData.interactiveShop = shopMeta;
        const hsPos = new THREE.Vector3(bayCx, plinthH + shopH * 0.76, 0.11).applyMatrix4(em);
        halfShut.position.copy(hsPos);
        halfShut.rotation.y = edge.yaw;
        shopGroup.add(halfShut);
      } else {
        // Closed corrugated steel shutter
        const shutMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(shopW - 0.12, shopH - 0.06, 0.1)), mats.shutter);
        shutMesh.name = `${shopId}_shutter_closed`;
        shutMesh.userData.interactiveShop = shopMeta;
        const shPos = new THREE.Vector3(bayCx, plinthH + (shopH - 0.06) * 0.5, 0.11).applyMatrix4(em);
        shutMesh.position.copy(shPos);
        shutMesh.rotation.y = edge.yaw;
        shopGroup.add(shutMesh);
      }

      // Clickable Fascia Signboard above showroom
      const signMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(shopW - 0.18, 0.84, 0.12)), signMat);
      signMesh.name = `${shopId}_sign`;
      signMesh.userData.interactiveShop = shopMeta;
      const signPos = new THREE.Vector3(bayCx, plinthH + shopH + 0.58, 0.18).applyMatrix4(em);
      signMesh.position.copy(signPos);
      signMesh.rotation.y = edge.yaw;
      shopGroup.add(signMesh);

      // Sleek cantilevered commercial storefront overhang hood above signboard
      batcher.add(
        mats.travertineFins,
        unitBox,
        em,
        bayCx,
        plinthH + shopH + 1.08,
        0.58,
        0,
        0,
        0,
        shopW + 0.08,
        0.12,
        1.05,
        0.25,
      );
      batcher.add(
        mats.lanternGlow,
        unitBox,
        em,
        bayCx,
        plinthH + shopH + 0.99,
        0.48,
        0,
        0,
        0,
        shopW * 0.65,
        0.04,
        0.16,
      );

      // Exterior split-AC outdoor condenser mounted cleanly between piers on alternate shops
      if (shopCounter % 3 === 0) {
        batcher.add(
          mats.acHousing,
          unitBox,
          em,
          bayCx + shopW * 0.42,
          mezzBaseY - 0.56,
          0.32,
          0,
          0,
          0,
          0.72,
          0.48,
          0.26,
        );
        batcher.add(
          mats.bronzeMullion,
          acFanGeo,
          em,
          bayCx + shopW * 0.36,
          mezzBaseY - 0.56,
          0.46,
          0,
          0,
          0,
          1,
          1,
          1,
        );
      }

      group.add(shopGroup);
      shopCounter++;
    }

    // Add 1 exterior street night light anchor per major podium street front
    if (isEastAbdullahHaroon || eIdx % 2 === 1) {
      const stLightPos = new THREE.Vector3(0, plinthH + 4.3, 1.4).applyMatrix4(em);
      worldNightLightAnchors.push({
        x: Number(stLightPos.x.toFixed(2)),
        y: Number(stLightPos.y.toFixed(2)),
        z: Number(stLightPos.z.toFixed(2)),
        colorHex: 0xffe0a3,
        maxIntensity: isEastAbdullahHaroon ? 2.0 : 1.5,
        distance: 18,
      });
    }
  }

  // =========================================================================
  // 5. PODIUM ROOFTOP TERRACE HVAC EQUIPMENT (Outside Tower Footprint)
  // =========================================================================
  const safeChillerSpot = findSafeSpotInsideRing(podiumClean, 3.0, towerClean, 2.4);
  const chillerX = safeChillerSpot.x;
  const chillerZ = safeChillerSpot.z;
  const hvacPadY = podiumRoofY + 0.32;
  batcher.add(mats.graniteCladding, unitBox, null, chillerX, hvacPadY + 0.12, chillerZ, 0, 0, 0, 3.4, 0.24, 2.2, 0.3);
  batcher.add(mats.acHousing, unitBox, null, chillerX - 0.75, hvacPadY + 0.84, chillerZ, 0, 0, 0, 1.45, 1.2, 1.55);
  batcher.add(mats.louverVent, unitBox, null, chillerX + 0.8, hvacPadY + 0.84, chillerZ, 0, 0, 0, 1.45, 1.2, 1.55, 0.4);

  // =========================================================================
  // 6. 9-STOREY TOWER CURTAIN WALL & BRISE-SOLEIL GRID (way/526498275)
  // =========================================================================
  const towerEdges = extractOutwardEdges(towerClean, 1.2);
  const numTowerEdges = towerEdges.length;

  // Identify 4 cardinal top parapet sign walls (longest East, West, North, South faces)
  const cardinalEdges = {
    east: { idx: -1, score: -Infinity },
    west: { idx: -1, score: -Infinity },
    north: { idx: -1, score: -Infinity },
    south: { idx: -1, score: -Infinity },
  };
  for (let i = 0; i < numTowerEdges; i++) {
    const e = towerEdges[i];
    if (e.outX > 0.7 && e.len > cardinalEdges.east.score) {
      cardinalEdges.east = { idx: i, score: e.len };
    }
    if (e.outX < -0.7 && e.len > cardinalEdges.west.score) {
      cardinalEdges.west = { idx: i, score: e.len };
    }
    if (e.outZ < -0.7 && e.len > cardinalEdges.north.score) {
      cardinalEdges.north = { idx: i, score: e.len };
    }
    if (e.outZ > 0.7 && e.len > cardinalEdges.south.score) {
      cardinalEdges.south = { idx: i, score: e.len };
    }
  }

  for (let i = 0; i < numTowerEdges; i++) {
    const edge = towerEdges[i];
    const em = buildEdgeMatrix(edge.midX, edge.midZ, edge.yaw);
    const isShortJog = edge.len < 3.4;
    const isCoreShaft = edge.len >= 3.4 && edge.len < 6.4 && Math.abs(edge.outX) > 0.55;
    const isCornerChamfer = edge.len >= 3.8 && edge.len < 6.0 && Math.abs(edge.outX) > 0.45 && Math.abs(edge.outZ) > 0.45;
    const parapetH = 1.48;

    // Tower Perimeter Roof Parapet Wall + Emerald Top Band
    batcher.add(
      mats.travertineFins,
      unitBox,
      em,
      0,
      towerRoofY + 0.34 + parapetH * 0.5,
      0.06,
      0,
      0,
      0,
      edge.len + 0.16,
      parapetH,
      0.34,
      0.2,
    );
    batcher.add(
      mats.emeraldAccent,
      unitBox,
      em,
      0,
      towerRoofY + 0.34 + parapetH - 0.16,
      0.24,
      0,
      0,
      0,
      edge.len + 0.22,
      0.22,
      0.08,
    );

    // Mount Corporate Backlit "STATE LIFE" Crown Signage on top parapet of primary N/S/E/W facades
    if (
      i === cardinalEdges.east.idx ||
      i === cardinalEdges.west.idx ||
      i === cardinalEdges.north.idx ||
      i === cardinalEdges.south.idx
    ) {
      const signW = Math.min(11.4, Math.max(7.2, edge.len - 1.2));
      const signH = 1.75;
      const crownSignMesh = new THREE.Mesh(trackGeo(signPlaneGeo.clone()), mats.crownSignMain);
      crownSignMesh.name = `state_life_crown_${i}`;
      const csPos = new THREE.Vector3(0, towerRoofY + 0.34 + parapetH * 0.52, 0.29).applyMatrix4(em);
      crownSignMesh.position.copy(csPos);
      crownSignMesh.rotation.y = edge.yaw;
      crownSignMesh.scale.set(signW, signH, 1);
      group.add(crownSignMesh);

      // Backing structural cabinet behind crown sign
      batcher.add(
        mats.bronzeMullion,
        unitBox,
        em,
        0,
        towerRoofY + 0.34 + parapetH * 0.52,
        0.2,
        0,
        0,
        0,
        signW + 0.22,
        signH + 0.18,
        0.14,
      );
    }

    // Per-Floor Articulation across all 9 tower levels
    for (let f = 0; f < towerFloors; f++) {
      const flY = podiumRoofY + 0.16 + f * towerFloorH;

      // Projecting Horizontal Concrete Spandrel Beam Ledge wrapping perimeter
      batcher.add(
        mats.travertineFins,
        unitBox,
        em,
        0,
        flY + 0.22,
        0.15,
        0,
        0,
        0,
        edge.len + 0.32,
        0.44,
        0.38,
        0.22,
      );

      if (isShortJog) continue;

      const winW = edge.len - (isCornerChamfer ? 0.9 : 0.72);
      const winH = towerFloorH - 0.88;
      const winCy = flY + 0.44 + winH * 0.5;

      if (isCoreShaft) {
        // Elevator / Staircase vertical ventilation shaft louvers + tall glass slit
        batcher.add(
          mats.louverVent,
          unitBox,
          em,
          0,
          winCy,
          0.06,
          0,
          0,
          0,
          winW * 0.86,
          winH + 0.16,
          0.12,
          0.45,
        );
        batcher.add(
          (f + i) % 3 === 0 ? mats.officeWarmLitGlass : mats.officeDarkGlass,
          unitBox,
          em,
          0,
          winCy,
          0.11,
          0,
          0,
          0,
          0.92,
          winH,
          0.08,
        );
        continue;
      }

      // Main Office Bays: Curtain wall glazing + bronze mullions + deep vertical brise-soleil concrete fins
      const bayCols = Math.max(2, Math.floor(winW / 2.4));
      const subW = winW / bayCols;

      for (let c = 0; c < bayCols; c++) {
        const bx = -winW * 0.5 + (c + 0.5) * subW;
        const hashLit = ((f * 7 + c * 5 + i * 3) % 11) < 4;

        batcher.add(
          hashLit ? mats.officeWarmLitGlass : mats.officeDarkGlass,
          unitBox,
          em,
          bx,
          winCy,
          0.05,
          0,
          0,
          0,
          subW - 0.14,
          winH,
          0.08,
        );

        // Bronze horizontal transom rail mid-window
        batcher.add(
          mats.bronzeMullion,
          unitBox,
          em,
          bx,
          winCy + 0.18,
          0.09,
          0,
          0,
          0,
          subW - 0.12,
          0.07,
          0.08,
        );

        // Signature Deep Precast Brise-Soleil Concrete Sun-Breaker Fins between window bays
        if (c > 0) {
          const finX = -winW * 0.5 + c * subW;
          batcher.add(
            mats.travertineFins,
            unitBox,
            em,
            finX,
            flY + towerFloorH * 0.5,
            0.22,
            0,
            0,
            0,
            0.18,
            towerFloorH - 0.1,
            0.44,
            0.25,
          );
        }
      }
    }
  }

  // =========================================================================
  // 7. SAFE TOWER ROOFTOP MECHANICAL PENTHOUSE, WATER TANK & AVIATION BEACONS
  // =========================================================================
  const safeRoofCenter = findSafeSpotInsideRing(towerClean, 4.4);
  const mumtyW = 6.2;
  const mumtyD = 5.4;
  const mumtyH = 3.25;
  const towerDeckTop = towerRoofY + 0.4;

  const mumtyGeo = ensureUv2(trackGeo(new THREE.BoxGeometry(mumtyW, mumtyH, mumtyD)));
  const mumtyMesh = new THREE.Mesh(mumtyGeo, mats.concretePanels);
  mumtyMesh.name = 'state_life_rooftop_mumty';
  mumtyMesh.position.set(safeRoofCenter.x, towerDeckTop + mumtyH * 0.5, safeRoofCenter.z);
  mumtyMesh.castShadow = castShadows;
  mumtyMesh.receiveShadow = true;
  group.add(mumtyMesh);

  // Penthouse cornice cap + louvered vents + steel hatch
  batcher.add(
    mats.travertineFins,
    unitBox,
    null,
    safeRoofCenter.x,
    towerDeckTop + mumtyH + 0.16,
    safeRoofCenter.z,
    0,
    0,
    0,
    mumtyW + 0.46,
    0.32,
    mumtyD + 0.46,
    0.2,
  );
  batcher.add(
    mats.louverVent,
    unitBox,
    null,
    safeRoofCenter.x,
    towerDeckTop + mumtyH * 0.55,
    safeRoofCenter.z + mumtyD * 0.5 + 0.04,
    0,
    0,
    0,
    3.0,
    1.55,
    0.08,
    0.45,
  );
  // Concrete rooftop water reservoir atop penthouse
  batcher.add(
    mats.graniteCladding,
    unitBox,
    null,
    safeRoofCenter.x - 1.1,
    towerDeckTop + mumtyH + 1.15,
    safeRoofCenter.z - 0.7,
    0,
    0,
    0,
    2.6,
    1.7,
    2.2,
    0.25,
  );

  // Twin Rooftop Aviation Warning Beacon Masts
  const mastOffsets = [
    { dx: 2.0, dz: 1.5, h: 4.6 },
    { dx: -2.0, dz: -1.5, h: 3.9 },
  ];
  for (const m of mastOffsets) {
    const mx = safeRoofCenter.x + m.dx;
    const mz = safeRoofCenter.z + m.dz;
    const baseY = towerDeckTop + mumtyH + 0.32;
    batcher.add(mats.stainlessRail, mastGeo, null, mx, baseY + m.h * 0.5, mz, 0, 0, 0, 1, m.h, 1);
    batcher.add(mats.beaconRed, beaconSphereGeo, null, mx, baseY + m.h + 0.15, mz);
  }

  // Night lighting anchor near tower crown
  worldNightLightAnchors.push({
    x: Number(safeRoofCenter.x.toFixed(2)),
    y: Number((towerRoofY + 3.8).toFixed(2)),
    z: Number(safeRoofCenter.z.toFixed(2)),
    colorHex: 0x79f2bc,
    maxIntensity: 1.8,
    distance: 28,
  });

  // Flush Static Batched Geometry
  const castShadowSet = new Set<THREE.Material>([
    mats.travertineFins,
    mats.graniteCladding,
    mats.concretePanels,
    mats.emeraldAccent,
    mats.bronzeMullion,
    mats.acHousing,
    mats.stainlessRail,
  ]);
  batcher.flush(group, trackGeo, castShadowSet, castShadows);

  const extraMaterials: THREE.Material[] = [
    mats.concretePanels,
    mats.travertineFins,
    mats.graniteCladding,
    mats.granitePaving,
    mats.roofScreed,
    mats.louverVent,
    mats.shutter,
    mats.bronzeMullion,
    mats.stainlessRail,
    mats.emeraldAccent,
    mats.shopGlassFront,
    mats.officeDarkGlass,
    mats.officeWarmLitGlass,
    mats.lobbyGlassDoor,
    mats.beaconRed,
    mats.lanternGlow,
    mats.acHousing,
    mats.crownSignMain,
    mats.entranceFascia,
    ...mats.shopInteriors,
    ...mats.shopSigns,
    ...interiorRes.extraMaterials,
  ];

  const setNightFactor = (nightFactor: number): void => {
    const t = Math.max(0, Math.min(1, nightFactor));
    mats.officeWarmLitGlass.emissiveIntensity = 0.14 + t * 1.15;
    mats.officeDarkGlass.emissiveIntensity = 0.06 + t * 0.2;
    mats.lobbyGlassDoor.emissiveIntensity = 0.14 + t * 0.95;
    mats.lanternGlow.emissiveIntensity = 0.28 + t * 1.7;
    mats.crownSignMain.emissiveIntensity = 0.14 + t * 1.55;
    mats.entranceFascia.emissiveIntensity = 0.16 + t * 1.45;
    mats.beaconRed.emissiveIntensity = 0.65 + t * 1.9;
    for (const mat of mats.shopSigns) {
      mat.emissiveIntensity = 0.15 + t * 1.25;
    }
    for (const mat of mats.shopInteriors) {
      mat.emissiveIntensity = 0.18 + t * 0.95;
    }
  };

  setNightFactor(0.15);

  return {
    group,
    geometries,
    extraMaterials,
    setNightFactor,
    worldNightLightAnchors,
    interactiveShops,
    interactiveRig: interiorRes.rig,
  };
}
