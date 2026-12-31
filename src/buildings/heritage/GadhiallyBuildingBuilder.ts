import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type { InteractiveShopMetadata } from './RainbowCentreBuilder';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
  createExtrudedFootprintGeometry,
  createPointedArchArcadeWallGeometry,
} from './polygonGeometry';
import {
  buildGadhiallyHollowInterior,
  type GadhiallyInteractiveRig,
} from './GadhiallyInteriorBuilder';
import { resolveGadhiallyDoorSpecs } from './gadhiallyDoors';

export interface GadhiallyBuildingBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  setNightFactor: (nightFactor: number) => void;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveShops: InteractiveShopMetadata[];
  interactiveRig?: GadhiallyInteractiveRig;
}

export interface GadhiallyBuildingBuildOptions {
  castShadows?: boolean;
  textureSize?: number;
  anisotropy?: number;
}

interface HeritageShopSpec {
  name: string;
  category: string;
  phone: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
  subHex: string;
  description: string;
}

const GADHIALLY_SHOP_CATALOG: readonly HeritageShopSpec[] = [
  {
    name: 'GHADIALY HOMEOPATHY',
    category: 'clinic',
    phone: '021-32724108',
    bgHex: '#183f33',
    borderHex: '#d9b561',
    textHex: '#f8f1dc',
    subHex: '#e7ca7e',
    description: 'Historic homeopathic dispensary, glass tincture bottles, and Saddar apothecary.',
  },
  {
    name: 'SINDH SURGICAL MART',
    category: 'pharmacy',
    phone: '021-32728845',
    bgHex: '#1f3654',
    borderHex: '#d8b66c',
    textHex: '#f4efe2',
    subHex: '#b9d4ea',
    description: 'Medical instruments, optical magnifiers, and wholesale laboratory glassware.',
  },
  {
    name: 'FRERE BOOK DEPOT',
    category: 'books',
    phone: '021-32731904',
    bgHex: '#5a2220',
    borderHex: '#dfc072',
    textHex: '#fff4df',
    subHex: '#f0cf88',
    description: 'Secondhand textbooks, Urdu poetry anthologies, maps, and vintage stationery.',
  },
  {
    name: 'KARACHI OPTICIANS',
    category: 'optical',
    phone: '021-32725512',
    bgHex: '#253946',
    borderHex: '#c8a358',
    textHex: '#f6f2e8',
    subHex: '#d9c598',
    description: 'Precision spectacles, horn-rimmed frames, and brass magnifying lenses.',
  },
  {
    name: 'BOMBAY CLOTH HOUSE',
    category: 'textiles',
    phone: '021-32726033',
    bgHex: '#632d1f',
    borderHex: '#e2bd6a',
    textHex: '#fff3dc',
    subHex: '#f0c67b',
    description: 'Fine cotton lawn, embroidered shawls, and bespoke tailoring bolts.',
  },
  {
    name: 'NAPIER CHAI & BAKERY',
    category: 'bakery',
    phone: '021-32729471',
    bgHex: '#3f2c1f',
    borderHex: '#d7a955',
    textHex: '#fdf1d9',
    subHex: '#e8c47e',
    description: 'Irani chai, khara biscuits, flaky fruit cakes, and marble cafe tables.',
  },
  {
    name: 'H.M. WATCH & CLOCKS',
    category: 'watches',
    phone: '021-32723890',
    bgHex: '#1b352d',
    borderHex: '#d8b263',
    textHex: '#f7f0dd',
    subHex: '#dec180',
    description: 'Pendulum wall clocks, mechanical watchmaker bench, and antique timepieces.',
  },
  {
    name: 'STANDARD TYPEWRITERS',
    category: 'office',
    phone: '021-32727119',
    bgHex: '#2c313b',
    borderHex: '#d4ae5e',
    textHex: '#f3eee2',
    subHex: '#d7be83',
    description: 'Restored brass typewriters, fountain pens, stamp pads, and ledger books.',
  },
];

const EMPRESS_MARKET_CENTER = { x: -19.55, z: -31.78 };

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
    tileableNoise(u, v, baseFreq * 2, seed + 17) * 0.28 +
    tileableNoise(u, v, baseFreq * 4, seed + 41) * 0.14 +
    tileableNoise(u, v, baseFreq * 8, seed + 83) * 0.08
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
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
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

interface GadhiallyMaterials {
  all: THREE.Material[];
  gizriAshlar: THREE.MeshStandardMaterial;
  carvedTrimStone: THREE.MeshStandardMaterial;
  ochreKeystone: THREE.MeshStandardMaterial;
  basaltPlinth: THREE.MeshStandardMaterial;
  footpathStone: THREE.MeshStandardMaterial;
  deepShadow: THREE.MeshStandardMaterial;
  greenJhilmilShutter: THREE.MeshStandardMaterial;
  heritageTimberDoor: THREE.MeshStandardMaterial;
  colonialGlassDay: THREE.MeshStandardMaterial;
  colonialGlassLit: THREE.MeshStandardMaterial;
  shopInteriorLit: THREE.MeshStandardMaterial;
  shopGlassFront: THREE.MeshStandardMaterial;
  wroughtIron: THREE.MeshStandardMaterial;
  agedBrass: THREE.MeshStandardMaterial;
  cupolaCopperPatina: THREE.MeshStandardMaterial;
  heritageRoofTile: THREE.MeshStandardMaterial;
  rollingShutters: THREE.MeshStandardMaterial[];
  awnings: THREE.MeshStandardMaterial[];
  signMaterials: THREE.MeshStandardMaterial[];
  namePlaqueMat: THREE.MeshStandardMaterial;
  lanternMat: THREE.MeshStandardMaterial;
  acUnitMat: THREE.MeshStandardMaterial;
  acGrilleMat: THREE.MeshStandardMaterial;
  roofTerraceMat: THREE.MeshStandardMaterial;
  utilityCableMat: THREE.MeshStandardMaterial;
}

function createGizriSandstoneMaterials(
  size: number,
  anisotropy: number,
): {
  ashlar: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  keystone: THREE.MeshStandardMaterial;
} {
  const albedo = new Uint8Array(size * size * 4);
  const trimAlbedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  const coursesY = 8;
  const blocksX = 4;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const course = Math.floor(v * coursesY);
    const fy = (v * coursesY) % 1;
    const offset = (course % 2) * 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const bx = (u * blocksX + offset) % 1;
      const blockId = Math.floor(u * blocksX + offset) % blocksX;
      const blockTint = (hash2D(blockId, course, 16, 401) - 0.5) * 24;

      const mortarY = fy < 0.055 || fy > 0.945;
      const mortarX = bx < 0.032 || bx > 0.968;
      const mortar = mortarY || mortarX ? 1.0 : 0.0;

      // Subtle bevel edge along each stone block
      const edgeDist = Math.min(fy, 1 - fy, bx * 0.7, (1 - bx) * 0.7);
      const bevel = Math.min(1, edgeDist / 0.1);

      const macro = fbmTileable(u, v, 4, 501);
      const pore = tileableNoise(u, v, 42, 613);
      const streak = Math.pow(Math.max(0, tileableNoise(u, v * 0.22, 14, 709) - 0.42), 1.4) * 1.1;
      const soot = Math.min(0.65, streak * 0.5 + (1 - macro) * 0.22);

      // Authentic Karachi Gizri buff-honey limestone masonry
      let r = 212 + blockTint + (macro - 0.5) * 22 + (pore - 0.5) * 14 - soot * 52;
      let g = 186 + blockTint * 0.92 + (macro - 0.5) * 20 + (pore - 0.5) * 13 - soot * 50;
      let b = 140 + blockTint * 0.78 + (macro - 0.5) * 16 + (pore - 0.5) * 10 - soot * 42;
      if (mortar > 0) {
        r = 142 - soot * 28;
        g = 128 - soot * 26;
        b = 104 - soot * 22;
      }

      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(r * (0.86 + 0.14 * bevel));
      albedo[idx + 1] = clampByte(g * (0.86 + 0.14 * bevel));
      albedo[idx + 2] = clampByte(b * (0.86 + 0.14 * bevel));
      albedo[idx + 3] = 255;

      // Richer carved warm ochre-sandstone trim (for arches, pilasters, cornices)
      trimAlbedo[idx] = clampByte((192 + (macro - 0.5) * 24 + (pore - 0.5) * 12 - soot * 40) * (mortar > 0 ? 0.88 : 1));
      trimAlbedo[idx + 1] = clampByte((152 + (macro - 0.5) * 20 + (pore - 0.5) * 10 - soot * 36) * (mortar > 0 ? 0.88 : 1));
      trimAlbedo[idx + 2] = clampByte((104 + (macro - 0.5) * 15 + (pore - 0.5) * 8 - soot * 28) * (mortar > 0 ? 0.88 : 1));
      trimAlbedo[idx + 3] = 255;

      height[y * size + x] = mortar > 0 ? 0.14 : 0.48 + bevel * 0.36 + (pore - 0.5) * 0.16;

      const rv = clampByte((0.86 + mortar * 0.1 + soot * 0.08 + (pore - 0.5) * 0.06) * 255);
      rough[idx] = rv;
      rough[idx + 1] = rv;
      rough[idx + 2] = rv;
      rough[idx + 3] = 255;

      const aov = clampByte((0.95 - mortar * 0.38 - soot * 0.24) * 255);
      ao[idx] = aov;
      ao[idx + 1] = aov;
      ao[idx + 2] = aov;
      ao[idx + 3] = 255;
    }
  }

  const map = makeDataTex(albedo, size, size, true, anisotropy);
  const trimMap = makeDataTex(trimAlbedo, size, size, true, anisotropy);
  const normalMap = buildNormalDataTexture(height, size, size, 3.8, anisotropy);
  const roughnessMap = makeDataTex(rough, size, size, false, anisotropy);
  const aoMap = makeDataTex(ao, size, size, false, anisotropy);

  const ashlar = new THREE.MeshStandardMaterial({
    name: 'gadhially_gizri_ashlar',
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap,
    aoMap,
    aoMapIntensity: 0.6,
    roughness: 0.93,
    metalness: 0.03,
  });

  const trim = new THREE.MeshStandardMaterial({
    name: 'gadhially_carved_trim',
    map: trimMap,
    normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap,
    roughness: 0.89,
    metalness: 0.04,
  });

  const keystone = new THREE.MeshStandardMaterial({
    name: 'gadhially_ochre_keystone',
    color: new THREE.Color('#c88b58'),
    map: trimMap,
    normalMap,
    roughness: 0.84,
    metalness: 0.05,
  });

  return { ashlar, trim, keystone };
}

function createGreenJhilmilShutterMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const s = Math.min(256, size);
  const data = new Uint8Array(s * s * 4);
  const height = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    const louverPhase = (v * 24) % 1;
    const isBlade = v > 0.08 && v < 0.92;
    const bladeShade = isBlade ? 0.68 + Math.sin(louverPhase * Math.PI) * 0.44 : 1.0;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const centerRail = Math.abs(u - 0.5) < 0.045 || u < 0.07 || u > 0.93 || v < 0.07 || v > 0.93;
      const midRail = Math.abs(v - 0.48) < 0.04;
      const noise = fbmTileable(u, v, 8, 919);
      const wear = (noise - 0.5) * 0.22;
      const shade = centerRail || midRail ? 1.06 + wear : bladeShade + wear;
      const p = (y * s + x) * 4;
      data[p] = clampByte(42 * shade);
      data[p + 1] = clampByte(78 * shade);
      data[p + 2] = clampByte(56 * shade);
      data[p + 3] = 255;
      height[y * s + x] = centerRail || midRail ? 0.85 : 0.25 + Math.sin(louverPhase * Math.PI) * 0.55;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'gadhially_jhilmil_shutter',
    map: makeDataTex(data, s, s, true, anisotropy, false),
    normalMap: buildNormalDataTexture(height, s, s, 4.8, anisotropy),
    roughness: 0.78,
    metalness: 0.06,
  });
}

function createHeritageWindowMaterial(lit: boolean, anisotropy: number): THREE.MeshStandardMaterial {
  const s = 128;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const frame =
        u < 0.06 ||
        u > 0.94 ||
        v < 0.06 ||
        v > 0.94 ||
        Math.abs(u - 0.5) < 0.032 ||
        Math.abs(v - 0.34) < 0.025 ||
        Math.abs(v - 0.68) < 0.028;
      // Arched top fanlight muntins
      const dx = (u - 0.5) * 2;
      const dy = Math.max(0, v - 0.68) * 3.1;
      const radial = v > 0.68 && Math.abs(Math.atan2(dy, dx) % (Math.PI / 5) - Math.PI / 10) < 0.05;
      const p = (y * s + x) * 4;
      if (frame || radial) {
        data[p] = 78;
        data[p + 1] = 62;
        data[p + 2] = 44;
      } else if (lit) {
        const curtain = u < 0.2 || u > 0.8 ? 0.68 : 1.0;
        const glow = (0.75 + v * 0.25) * curtain;
        data[p] = clampByte(245 * glow);
        data[p + 1] = clampByte(196 * glow);
        data[p + 2] = clampByte(120 * glow);
      } else {
        const sky = 0.72 + v * 0.34;
        data[p] = clampByte(34 * sky);
        data[p + 1] = clampByte(48 * sky);
        data[p + 2] = clampByte(58 * sky);
      }
      data[p + 3] = 255;
    }
  }
  const tex = makeDataTex(data, s, s, true, anisotropy, false);
  return new THREE.MeshStandardMaterial({
    name: lit ? 'gadhially_window_lit' : 'gadhially_window_day',
    map: tex,
    emissive: new THREE.Color(lit ? '#ffc26d' : '#000000'),
    emissiveMap: lit ? tex : null,
    emissiveIntensity: lit ? 0.36 : 0.0,
    roughness: lit ? 0.42 : 0.24,
    metalness: 0.2,
  });
}

function createHeritageShopSignMaterial(spec: HeritageShopSpec, anisotropy: number, idx: number): THREE.MeshStandardMaterial {
  const w = 512;
  const h = 128;
  const [br, bg, bb] = hexToRgb(spec.bgHex);
  const [rr, rg, rb] = hexToRgb(spec.borderHex);
  const [tr, tg, tb] = hexToRgb(spec.textHex);
  const [sr, sg, sb] = hexToRgb(spec.subHex);

  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = spec.bgHex;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = spec.borderHex;
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.lineWidth = 2;
      ctx.strokeRect(16, 16, w - 32, h - 32);

      // Corner ornaments
      for (const [cx, cy] of [
        [22, 22],
        [w - 22, 22],
        [22, h - 22],
        [w - 22, h - 22],
      ]) {
        ctx.fillStyle = spec.borderHex;
        ctx.beginPath();
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = spec.textHex;
      ctx.font = 'bold 31px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.name, w * 0.5, h * 0.43);

      ctx.fillStyle = spec.subHex;
      ctx.font = 'bold 17px Georgia, serif';
      ctx.fillText(`${spec.category.toUpperCase()}  •  ${spec.phone}`, w * 0.5, h * 0.74);

      for (let i = 0; i < 320; i++) {
        const rx = hash2D(i, idx, 1024, 1311) * w;
        const ry = hash2D(idx, i, 1024, 1377) * h;
        ctx.fillStyle = 'rgba(215,195,155,0.06)';
        ctx.fillRect(rx, ry, 3, 2);
      }
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        const borderY = (pyTop >= 6 && pyTop <= 12) || (pyTop >= h - 12 && pyTop <= h - 6);
        for (let x = 0; x < w; x++) {
          const borderX = (x >= 6 && x <= 12) || (x >= w - 12 && x <= w - 6);
          const p = (y * w + x) * 4;
          if (borderX || borderY) {
            data[p] = rr;
            data[p + 1] = rg;
            data[p + 2] = rb;
          } else {
            data[p] = br;
            data[p + 1] = bg;
            data[p + 2] = bb;
          }
          data[p + 3] = 255;
        }
      }
      drawBitmapText(data, w, h, spec.name.slice(0, 19), w * 0.5, 48, 4, 4, [tr, tg, tb]);
      drawBitmapText(data, w, h, spec.phone, w * 0.5, 92, 3, 3, [sr, sg, sb]);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: `gadhially_sign_${idx}`,
    map: tex,
    emissive: new THREE.Color('#ffe0a8'),
    emissiveMap: tex,
    emissiveIntensity: 0.08,
    roughness: 0.65,
    metalness: 0.14,
  });
}

function createHeritageNamePlaqueMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const w = 768;
  const h = 192;
  const [br, bg, bb] = [192, 162, 114];
  const [rr, rg, rb] = [92, 56, 32];

  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = '#c4a472';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#5c3820';
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.lineWidth = 3;
      ctx.strokeRect(22, 22, w - 44, h - 44);

      ctx.fillStyle = '#2d1c10';
      ctx.font = 'bold 54px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('GADHIALLY BUILDING', w * 0.5, h * 0.42);

      ctx.fillStyle = '#56311a';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.fillText('SADDAR HERITAGE QUARTER  •  EST. 1924', w * 0.5, h * 0.74);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        const borderY = (pyTop >= 8 && pyTop <= 18) || (pyTop >= h - 18 && pyTop <= h - 8);
        for (let x = 0; x < w; x++) {
          const borderX = (x >= 8 && x <= 18) || (x >= w - 18 && x <= w - 8);
          const p = (y * w + x) * 4;
          if (borderX || borderY) {
            data[p] = rr;
            data[p + 1] = rg;
            data[p + 2] = rb;
          } else {
            data[p] = br;
            data[p + 1] = bg;
            data[p + 2] = bb;
          }
          data[p + 3] = 255;
        }
      }
      drawBitmapText(data, w, h, 'GADHIALLY BUILDING', w * 0.5, 76, 6, 7, [44, 26, 14]);
      drawBitmapText(data, w, h, 'SADDAR  EST 1924', w * 0.5, 136, 4, 4, [82, 46, 22]);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: 'gadhially_name_plaque',
    map: tex,
    emissive: new THREE.Color('#ffdca2'),
    emissiveMap: tex,
    emissiveIntensity: 0.05,
    roughness: 0.82,
    metalness: 0.08,
  });
}

function createShopInteriorLitMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const w = 256;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const shelfRow = Math.floor(v * 5);
      const isShelf = (v * 5) % 1 < 0.11;
      const bottleSeed = tileableNoise(u, shelfRow * 0.21, 18, 1733);
      const warmCenter = Math.max(0.32, 1 - Math.abs(u - 0.5) * 0.85) * (0.48 + v * 0.52);
      const chandelier = v > 0.84 && v < 0.92 && Math.abs(u - 0.5) < 0.28 ? 1 : 0;
      let r = 88 * warmCenter;
      let g = 66 * warmCenter;
      let b = 42 * warmCenter;
      if (isShelf && v > 0.2 && v < 0.84) {
        r = 62;
        g = 40;
        b = 26;
      } else if (v > 0.2 && v < 0.82 && bottleSeed > 0.32) {
        // Amber apothecary bottles, vintage leather-bound ledgers, folded textiles
        const idx = (Math.floor(u * 12) + shelfRow * 3) % 4;
        const pal: [number, number, number][] = [
          [165, 110, 56],
          [82, 112, 86],
          [156, 72, 58],
          [188, 162, 108],
        ];
        const [pr, pg, pb] = pal[idx];
        r = pr * warmCenter;
        g = pg * warmCenter;
        b = pb * warmCenter;
      } else if (v <= 0.2) {
        // Teak shop counter front
        r = 112 * warmCenter;
        g = 78 * warmCenter;
        b = 48 * warmCenter;
      }
      if (chandelier > 0) {
        r = 255;
        g = 236;
        b = 186;
      }
      const p = (y * w + x) * 4;
      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
      data[p + 3] = 255;
    }
  }
  const tex = makeDataTex(data, w, h, true, anisotropy, false);
  return new THREE.MeshStandardMaterial({
    name: 'gadhially_shop_interior_lit',
    map: tex,
    emissive: new THREE.Color('#ffca78'),
    emissiveMap: tex,
    emissiveIntensity: 0.44,
    roughness: 0.74,
    metalness: 0.05,
  });
}

function createRollingShutterMaterial(hex: string, anisotropy: number, idx: number): THREE.MeshStandardMaterial {
  const s = 128;
  const [br, bg, bb] = hexToRgb(hex);
  const data = new Uint8Array(s * s * 4);
  const height = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    const slatPhase = (v * 30) % 1;
    const slat = Math.sin(slatPhase * Math.PI);
    const rust = Math.pow(Math.max(0, 1 - v * 3.2), 1.8);
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const n = fbmTileable(u, v, 8, 2101 + idx * 17);
      const rm = Math.min(0.85, Math.max(0, rust * (0.4 + n * 0.8) - 0.2));
      const p = (y * s + x) * 4;
      data[p] = clampByte(br * (0.85 + slat * 0.2) * (1 - rm) + 114 * rm);
      data[p + 1] = clampByte(bg * (0.85 + slat * 0.2) * (1 - rm) + 64 * rm);
      data[p + 2] = clampByte(bb * (0.85 + slat * 0.2) * (1 - rm) + 38 * rm);
      data[p + 3] = 255;
      height[y * s + x] = slat * 0.7;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: `gadhially_shutter_${idx}`,
    map: makeDataTex(data, s, s, true, anisotropy),
    normalMap: buildNormalDataTexture(height, s, s, 5.2, anisotropy),
    roughness: 0.74,
    metalness: 0.56,
  });
}

function createAwningMaterial(cA: string, cB: string, anisotropy: number, idx: number): THREE.MeshStandardMaterial {
  const w = 128;
  const h = 64;
  const [ar, ag, ab] = hexToRgb(cA);
  const [br, bg, bb] = hexToRgb(cB);
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const stripe = Math.floor(u * 8) % 2 === 0;
      const weave = tileableNoise(u, v, 28, 2401 + idx * 11) * 0.1 - 0.05;
      const dust = (1 - v) * 0.15;
      const p = (y * w + x) * 4;
      data[p] = clampByte((stripe ? ar : br) * (0.95 + weave - dust));
      data[p + 1] = clampByte((stripe ? ag : bg) * (0.95 + weave - dust));
      data[p + 2] = clampByte((stripe ? ab : bb) * (0.95 + weave - dust));
      data[p + 3] = 255;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: `gadhially_awning_${idx}`,
    map: makeDataTex(data, w, h, true, anisotropy),
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
}

function createBasaltPlinthMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const s = Math.min(256, size);
  const data = new Uint8Array(s * s * 4);
  const height = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const n = fbmTileable(u, v, 6, 2701);
      const seam = Math.abs(((u * 4) % 1) - 0.5) > 0.49 || Math.abs(((v * 3) % 1) - 0.5) > 0.488 ? 1 : 0;
      const val = 74 + (n - 0.5) * 24 - seam * 22;
      const p = (y * s + x) * 4;
      data[p] = clampByte(val + 6);
      data[p + 1] = clampByte(val + 2);
      data[p + 2] = clampByte(val - 4);
      data[p + 3] = 255;
      height[y * s + x] = 0.5 + (n - 0.5) * 0.28 - seam * 0.4;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'gadhially_basalt_plinth',
    map: makeDataTex(data, s, s, true, anisotropy),
    normalMap: buildNormalDataTexture(height, s, s, 2.8, anisotropy),
    roughness: 0.88,
    metalness: 0.06,
  });
}

function createGadhiallyMaterials(size: number, anisotropy: number): GadhiallyMaterials {
  const { ashlar, trim, keystone } = createGizriSandstoneMaterials(size, anisotropy);
  const basaltPlinth = createBasaltPlinthMaterial(size, anisotropy);
  const footpathStone = new THREE.MeshStandardMaterial({
    name: 'gadhially_footpath_stone',
    color: new THREE.Color('#9a8f7e'),
    map: basaltPlinth.map,
    normalMap: basaltPlinth.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.92,
    metalness: 0.03,
  });
  const deepShadow = new THREE.MeshStandardMaterial({
    name: 'gadhially_deep_shadow',
    color: new THREE.Color('#1d1814'),
    roughness: 0.96,
    metalness: 0.02,
  });
  const greenJhilmilShutter = createGreenJhilmilShutterMaterial(size, anisotropy);
  const heritageTimberDoor = new THREE.MeshStandardMaterial({
    name: 'gadhially_timber_door',
    color: new THREE.Color('#5a3922'),
    roughness: 0.78,
    metalness: 0.08,
  });
  const colonialGlassDay = createHeritageWindowMaterial(false, anisotropy);
  const colonialGlassLit = createHeritageWindowMaterial(true, anisotropy);
  const shopInteriorLit = createShopInteriorLitMaterial(anisotropy);
  const shopGlassFront = new THREE.MeshStandardMaterial({
    name: 'gadhially_shop_glass',
    color: new THREE.Color('#a4bcc7'),
    roughness: 0.14,
    metalness: 0.25,
    transparent: true,
    opacity: 0.3,
  });
  const wroughtIron = new THREE.MeshStandardMaterial({
    name: 'gadhially_wrought_iron',
    color: new THREE.Color('#232528'),
    roughness: 0.52,
    metalness: 0.78,
  });
  const agedBrass = new THREE.MeshStandardMaterial({
    name: 'gadhially_aged_brass',
    color: new THREE.Color('#c29848'),
    roughness: 0.34,
    metalness: 0.86,
  });
  const cupolaCopperPatina = new THREE.MeshStandardMaterial({
    name: 'gadhially_cupola_patina',
    color: new THREE.Color('#4a7261'),
    roughness: 0.64,
    metalness: 0.42,
  });
  const heritageRoofTile = new THREE.MeshStandardMaterial({
    name: 'gadhially_roof_tile',
    color: new THREE.Color('#9e523a'),
    roughness: 0.86,
    metalness: 0.04,
  });
  const rollingShutters = [
    createRollingShutterMaterial('#3f6150', anisotropy, 0),
    createRollingShutterMaterial('#546a72', anisotropy, 1),
    createRollingShutterMaterial('#7b483d', anisotropy, 2),
  ];
  const awnings = [
    createAwningMaterial('#214a37', '#ede1c8', anisotropy, 0),
    createAwningMaterial('#7b2d26', '#f0e2c6', anisotropy, 1),
    createAwningMaterial('#1f3b58', '#ebdcc2', anisotropy, 2),
  ];
  const signMaterials = GADHIALLY_SHOP_CATALOG.map((s, i) => createHeritageShopSignMaterial(s, anisotropy, i));
  const namePlaqueMat = createHeritageNamePlaqueMaterial(anisotropy);
  const lanternMat = new THREE.MeshStandardMaterial({
    name: 'gadhially_heritage_lantern',
    color: new THREE.Color('#ffe7b5'),
    emissive: new THREE.Color('#ffbe5f'),
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.05,
  });
  const acUnitMat = new THREE.MeshStandardMaterial({
    name: 'gadhially_ac_condenser',
    color: new THREE.Color('#cbc3b4'),
    roughness: 0.78,
    metalness: 0.22,
  });
  const acGrilleMat = (() => {
    const s = 128;
    const data = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y++) {
      const v = y / s - 0.5;
      for (let x = 0; x < s; x++) {
        const u = x / s - 0.5;
        const r = Math.hypot((u + 0.16) * 2.4, v * 2.15);
        const isRing = r < 0.78 && Math.abs((r * 9) % 1 - 0.5) < 0.18;
        const isHole = r < 0.78;
        const isLouver = u > 0.22 && u < 0.44 && Math.abs((v * 14) % 1 - 0.5) < 0.22;
        const p = (y * s + x) * 4;
        if (isHole) {
          const c = isRing ? 90 : 32;
          data[p] = c; data[p + 1] = c; data[p + 2] = c + 2;
        } else if (isLouver) {
          data[p] = 86; data[p + 1] = 84; data[p + 2] = 78;
        } else {
          data[p] = 202; data[p + 1] = 195; data[p + 2] = 182;
        }
        data[p + 3] = 255;
      }
    }
    return new THREE.MeshStandardMaterial({
      name: 'gadhially_ac_grille',
      map: makeDataTex(data, s, s, true, anisotropy, false),
      roughness: 0.72,
      metalness: 0.35,
    });
  })();
  const roofTerraceMat = (() => {
    const s = Math.min(256, size);
    const data = new Uint8Array(s * s * 4);
    const height = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const n = fbmTileable(u, v, 6, 3101);
        const grit = tileableNoise(u, v, 36, 3199);
        const damp = Math.pow(Math.max(0, 1 - n), 1.6) * 0.26;
        const p = (y * s + x) * 4;
        // Weathered Karachi lime-surkhi waterproof terrace plaster
        data[p] = clampByte(178 + (n - 0.5) * 24 + (grit - 0.5) * 14 - damp * 46);
        data[p + 1] = clampByte(154 + (n - 0.5) * 22 + (grit - 0.5) * 12 - damp * 42);
        data[p + 2] = clampByte(126 + (n - 0.5) * 18 + (grit - 0.5) * 10 - damp * 36);
        data[p + 3] = 255;
        height[y * s + x] = 0.5 + (n - 0.5) * 0.25 + (grit - 0.5) * 0.14;
      }
    }
    return new THREE.MeshStandardMaterial({
      name: 'gadhially_roof_terrace',
      map: makeDataTex(data, s, s, true, anisotropy),
      normalMap: buildNormalDataTexture(height, s, s, 2.2, anisotropy),
      roughness: 0.94,
      metalness: 0.02,
    });
  })();
  const utilityCableMat = new THREE.MeshStandardMaterial({
    name: 'gadhially_utility_cable',
    color: new THREE.Color('#1a1b1d'),
    roughness: 0.86,
    metalness: 0.18,
  });

  const all: THREE.Material[] = [
    ashlar,
    trim,
    keystone,
    basaltPlinth,
    footpathStone,
    deepShadow,
    greenJhilmilShutter,
    heritageTimberDoor,
    colonialGlassDay,
    colonialGlassLit,
    shopInteriorLit,
    shopGlassFront,
    wroughtIron,
    agedBrass,
    cupolaCopperPatina,
    heritageRoofTile,
    ...rollingShutters,
    ...awnings,
    ...signMaterials,
    namePlaqueMat,
    lanternMat,
    acUnitMat,
    acGrilleMat,
    roofTerraceMat,
    utilityCableMat,
  ];

  return {
    all,
    gizriAshlar: ashlar,
    carvedTrimStone: trim,
    ochreKeystone: keystone,
    basaltPlinth,
    footpathStone,
    deepShadow,
    greenJhilmilShutter,
    heritageTimberDoor,
    colonialGlassDay,
    colonialGlassLit,
    shopInteriorLit,
    shopGlassFront,
    wroughtIron,
    agedBrass,
    cupolaCopperPatina,
    heritageRoofTile,
    rollingShutters,
    awnings,
    signMaterials,
    namePlaqueMat,
    lanternMat,
    acUnitMat,
    acGrilleMat,
    roofTerraceMat,
    utilityCableMat,
  };
}

interface EdgeInfo {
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

function polygonSignedAreaXZ(ring: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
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

function extractEdges(ring: LocalPoint2D[], minLen: number): EdgeInfo[] {
  const area = polygonSignedAreaXZ(ring);
  const sign = area >= 0 ? 1 : -1;
  const edges: EdgeInfo[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < minLen) continue;
    const tx = dx / len;
    const tz = dz / len;
    const outX = tz * sign;
    const outZ = -tx * sign;
    edges.push({
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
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
    const cosHalf = Math.max(0.42, bx * n1x + bz * n1z);
    const miter = Math.min(offset * 1.9, offset / cosHalf);
    out.push({ x: curr.x + bx * miter, z: curr.z + bz * miter });
  }
  return out;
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
      const mesh = new THREE.Mesh(trackGeo(merged), mat);
      mesh.name = `gadhially_batch_${mat.name || idx}`;
      mesh.castShadow = castShadows && castShadowSet.has(mat);
      mesh.receiveShadow = true;
      parent.add(mesh);
      idx++;
    }
  }
}

function createPedimentGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-width * 0.5, 0);
  s.lineTo(width * 0.5, 0);
  s.lineTo(0, height);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function createArchHoodGeometry(width: number, rise: number, depth: number): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  const rOut = width * 0.5;
  const rIn = Math.max(0.25, rOut - rise);
  outer.absarc(0, 0, rOut, 0, Math.PI, false);
  outer.lineTo(-rIn, 0);
  outer.absarc(0, 0, rIn, Math.PI, 0, true);
  outer.closePath();
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth,
    curveSegments: 10,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * Builds the photorealistic Gadhially Building (`way/724176557`), a colonial-era
 * 4-storey Gizri sandstone L-corner commercial/residential landmark facing
 * Shahrah-e-Liaquat & Mir Karam Ali Talpur Road opposite Empress Market.
 */
export function buildGadhiallyBuildingSite(
  b: ProcessedBuilding,
  options: GadhiallyBuildingBuildOptions = {},
): GadhiallyBuildingBuildResult {
  const castShadows = options.castShadows ?? true;
  const texSize = options.textureSize ?? (castShadows ? 512 : 256);
  const anisotropy = options.anisotropy ?? (castShadows ? 8 : 4);

  const group = new THREE.Group();
  group.name = 'hero_gadhially_building';

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const interactiveShops: InteractiveShopMetadata[] = [];
  const worldNightLightAnchors: NightLightAnchor[] = [];

  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) {
    return {
      group,
      geometries,
      extraMaterials: [],
      setNightFactor: () => {},
      worldNightLightAnchors,
      interactiveShops,
    };
  }

  const mats = createGadhiallyMaterials(texSize, anisotropy);
  const batcher = new StaticGeometryBatcher();

  const plinthH = 0.52;
  const floorHeights = [4.55, 3.85, 3.65, 3.45]; // Ground commercial colonnade + 3 upper heritage floors
  const bodyH = floorHeights.reduce((a, c) => a + c, 0); // 15.50 m
  const roofY = plinthH + bodyH; // 16.02 m

  // 1. Stone Street Footpath Apron
  const apronRing = expandRingOutward(clean, 2.55);
  const apronGeo = createExtrudedFootprintGeometry(apronRing, 0.14, { baseY: 0.0, uvScale: 0.22 });
  if (apronGeo) {
    const apron = new THREE.Mesh(trackGeo(apronGeo), mats.footpathStone);
    apron.name = 'gadhially_footpath_apron';
    apron.receiveShadow = true;
    apron.castShadow = false;
    group.add(apron);
  }

  // 2. Dark Basalt Plinth Base
  const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, {
    innerRings: b.innerRingsLocal,
    baseY: 0.0,
    uvScale: 0.2,
  });
  if (plinthGeo) {
    const plinth = new THREE.Mesh(trackGeo(plinthGeo), mats.basaltPlinth);
    plinth.name = 'gadhially_basalt_plinth';
    plinth.receiveShadow = true;
    plinth.castShadow = castShadows;
    group.add(plinth);
  }

  // 3. Upper 3-Storey Gizri Buff Sandstone Body along Exact L-Shaped OSM Polygon
  //    (Ground floor y = plinthH .. plinthH + gndH is truly HOLLOW & WALKABLE!)
  const upperBodyGeo = createExtrudedFootprintGeometry(clean, bodyH - floorHeights[0], {
    innerRings: b.innerRingsLocal,
    baseY: plinthH + floorHeights[0],
    uvScale: 0.16,
  });
  if (upperBodyGeo) {
    const body = new THREE.Mesh(trackGeo(upperBodyGeo), mats.gizriAshlar);
    body.name = 'gadhially_sandstone_body';
    body.receiveShadow = true;
    body.castShadow = castShadows;
    group.add(body);
  }

  // 3a. Hollow, Richly Textured Multi-Room Ground-Floor Heritage Arcade & Shops
  const doorSpecs = resolveGadhiallyDoorSpecs(b);
  const doorByEdgeBay = new Set<string>(doorSpecs.map((d) => `${d.edgeIndex}:${d.bayIndex}`));
  const builtInterior = buildGadhiallyHollowInterior({
    clean,
    doors: doorSpecs,
    exteriorWallMat: mats.gizriAshlar,
    trimMat: mats.carvedTrimStone,
    plinthMat: mats.basaltPlinth,
    wroughtIronMat: mats.wroughtIron,
    agedBrassMat: mats.agedBrass,
    castShadows,
    trackGeo,
  });
  group.add(builtInterior.group);

  // 3b. Weathered Karachi Surkhi-Lime Terrace Roof Deck (eliminates stone ashlar tiling on flat roof)
  const roofDeckGeo = createExtrudedFootprintGeometry(clean, 0.08, {
    innerRings: b.innerRingsLocal,
    baseY: roofY - 0.03,
    uvScale: 0.14,
  });
  if (roofDeckGeo) {
    const roofDeck = new THREE.Mesh(trackGeo(roofDeckGeo), mats.roofTerraceMat);
    roofDeck.name = 'gadhially_roof_terrace_deck';
    roofDeck.receiveShadow = true;
    roofDeck.castShadow = false;
    group.add(roofDeck);
  }

  // Identify edges & primary street intersection corner
  const edges = extractEdges(clean, 4.0);
  // Rank street-facing facades (Edge 3 West-SW & Edge 4 North-NW face the open roads & Empress Market)
  const streetSorted = edges
    .map((e, idx) => {
      const toEmpX = EMPRESS_MARKET_CENTER.x - e.midX;
      const toEmpZ = EMPRESS_MARKET_CENTER.z - e.midZ;
      const inv = 1 / (Math.hypot(toEmpX, toEmpZ) || 1);
      const facingEmpress = e.outX * toEmpX * inv + e.outZ * toEmpZ * inv;
      const isRoadFront = e.len >= 28 || facingEmpress > 0.15;
      return { edge: e, idx, facingEmpress, isRoadFront };
    });

  // Reusable unit prototypes (disposed after static batch merge)
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const balusterGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.08, 0.0),
      new THREE.Vector2(0.08, 0.12),
      new THREE.Vector2(0.04, 0.22),
      new THREE.Vector2(0.095, 0.42),
      new THREE.Vector2(0.045, 0.68),
      new THREE.Vector2(0.075, 0.78),
      new THREE.Vector2(0.075, 0.86),
    ],
    8,
  );
  const unitArchHood = createArchHoodGeometry(2.1, 0.28, 0.34);
  const unitPediment = createPedimentGeometry(1, 1, 0.42);
  const unitAcGeo = new THREE.BoxGeometry(0.82, 0.54, 0.38);

  const localToWorld = (edge: EdgeInfo, lx: number, ly: number, lz: number) => ({
    x: edge.midX + edge.tx * lx + edge.outX * lz,
    y: plinthH + ly,
    z: edge.midZ + edge.tz * lx + edge.outZ * lz,
  });

  // Build Corner Octagonal/Chamfered Turret Pavilion at the Empress-facing Street Corner (vertex between Edge 3 & Edge 4)
  let cornerVertex = clean[0];
  let bestCornerDist = Infinity;
  for (const pt of clean) {
    const d = Math.hypot(pt.x - EMPRESS_MARKET_CENTER.x, pt.z - EMPRESS_MARKET_CENTER.z);
    if (d < bestCornerDist) {
      bestCornerDist = d;
      cornerVertex = pt;
    }
  }
  const toEmpFromCornerYaw = Math.atan2(
    EMPRESS_MARKET_CENTER.x - cornerVertex.x,
    EMPRESS_MARKET_CENTER.z - cornerVertex.z,
  );
  const cornerInwardDir = {
    x: (b.centroidLocal.x - cornerVertex.x),
    z: (b.centroidLocal.z - cornerVertex.z),
  };
  const cLen = Math.hypot(cornerInwardDir.x, cornerInwardDir.z) || 1;
  // Center turret slightly inside corner vertex so it locks organically into the stone masonry corner
  const turretCenter = {
    x: cornerVertex.x + (cornerInwardDir.x / cLen) * 1.6,
    z: cornerVertex.z + (cornerInwardDir.z / cLen) * 1.6,
  };
  const turretMat = new THREE.Matrix4().compose(
    new THREE.Vector3(turretCenter.x, roofY, turretCenter.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), toEmpFromCornerYaw),
    new THREE.Vector3(1, 1, 1),
  );
  // Corner octagonal pavilion drum + stone colonnade arches + copper-patina heritage cupola dome + brass finial
  batcher.add(mats.gizriAshlar, unitCyl, turretMat, 0, 1.5, 0, 0, 0, 0, 5.2, 3.0, 5.2, 0.18);
  batcher.add(mats.carvedTrimStone, unitCyl, turretMat, 0, 3.05, 0, 0, 0, 0, 5.7, 0.38, 5.7, 0.2);
  batcher.add(mats.agedBrass, unitCyl, turretMat, 0, 0.2, 0, 0, 0, 0, 5.5, 0.32, 5.5);
  // 8 engaged corner pilasters around pavilion drum
  for (let p = 0; p < 8; p++) {
    const a = (p / 8) * Math.PI * 2;
    batcher.add(mats.carvedTrimStone, unitBox, turretMat, Math.sin(a) * 2.55, 1.55, Math.cos(a) * 2.55, 0, a, 0, 0.38, 2.8, 0.34, 0.2);
    // Arched turret windows between pilasters
    const aw = a + Math.PI / 8;
    batcher.add(mats.colonialGlassLit, unitBox, turretMat, Math.sin(aw) * 2.48, 1.5, Math.cos(aw) * 2.48, 0, aw, 0, 0.88, 1.55, 0.18);
  }
  const cupolaGeo = trackGeo(new THREE.SphereGeometry(2.68, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));
  const cupola = new THREE.Mesh(cupolaGeo, mats.cupolaCopperPatina);
  cupola.position.set(turretCenter.x, roofY + 3.22, turretCenter.z);
  cupola.name = 'gadhially_corner_cupola';
  cupola.castShadow = castShadows;
  group.add(cupola);
  // Ribbed lantern & brass finial atop corner dome
  batcher.add(mats.carvedTrimStone, unitCyl, turretMat, 0, 6.1, 0, 0, 0, 0, 1.15, 0.85, 1.15, 0.25);
  batcher.add(mats.agedBrass, unitCyl, turretMat, 0, 7.15, 0, 0, 0, 0, 0.18, 1.55, 0.18);

  // Corner brass lantern anchor
  worldNightLightAnchors.push({
    x: cornerVertex.x + Math.sin(toEmpFromCornerYaw) * 2.6,
    y: plinthH + 4.0,
    z: cornerVertex.z + Math.cos(toEmpFromCornerYaw) * 2.6,
    colorHex: 0xffc66e,
    maxIntensity: 3.1,
    distance: 26,
  });

  // ---- PER-EDGE ARCHITECTURAL ARTICULATION ----
  streetSorted.forEach(({ edge, idx: edgeIdx, isRoadFront }) => {
    const em = new THREE.Matrix4().compose(
      new THREE.Vector3(edge.midX, plinthH, edge.midZ),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), edge.yaw),
      new THREE.Vector3(1, 1, 1),
    );
    const spanW = Math.max(3.0, edge.len - 0.8);
    const bayStep = isRoadFront ? 4.25 : 4.8;
    const bayCount = Math.max(2, Math.round(spanW / bayStep));
    const bayW = spanW / bayCount;

    // 1. Rusticated Sandstone Corner Quoins at both ends of every facade
    const quoinRows = 16;
    for (let q = 0; q < quoinRows; q++) {
      const qy = (q + 0.5) * (bodyH / quoinRows);
      const qw = q % 2 === 0 ? 0.68 : 0.48;
      for (const side of [-1, 1]) {
        batcher.add(
          mats.carvedTrimStone,
          unitBox,
          em,
          side * (edge.len * 0.5 - qw * 0.42),
          qy,
          0.16,
          0,
          0,
          0,
          qw,
          bodyH / quoinRows - 0.08,
          0.32,
          0.2,
        );
      }
    }

    // 2. Horizontal Classical Belt Cornices between storeys + Dentil Main Roof Cornice
    let accY = 0;
    for (let f = 0; f < floorHeights.length; f++) {
      accY += floorHeights[f];
      const proj = f === 0 ? 0.68 : f === floorHeights.length - 1 ? 0.92 : 0.44;
      const thick = f === 0 ? 0.42 : f === floorHeights.length - 1 ? 0.48 : 0.3;
      batcher.add(mats.carvedTrimStone, unitBox, em, 0, accY, proj * 0.45, 0, 0, 0, edge.len + proj * 0.9, thick, proj, 0.18);

      // Dentil blocks beneath main roof cornice
      if (f === floorHeights.length - 1) {
        const dentils = Math.max(6, Math.round(edge.len / 0.72));
        for (let di = 0; di <= dentils; di++) {
          const dx = -edge.len * 0.48 + (di / dentils) * (edge.len * 0.96);
          batcher.add(mats.ochreKeystone, unitBox, em, dx, accY - 0.32, 0.34, 0, 0, 0, 0.24, 0.22, 0.36, 0.24);
        }
      }
    }

    // 3. Rooftop Pierced Stone Balustrade & Classical Pedestals
    const parapetH = 1.25;
    const hasPediment = isRoadFront && edge.len >= 22;
    const pedW = hasPediment ? Math.min(8.8, bayW * 2.15) : 0;
    batcher.add(mats.carvedTrimStone, unitBox, em, 0, bodyH + 0.16, 0.16, 0, 0, 0, edge.len + 0.25, 0.32, 0.42, 0.18);
    batcher.add(mats.carvedTrimStone, unitBox, em, 0, bodyH + parapetH, 0.16, 0, 0, 0, edge.len + 0.35, 0.24, 0.46, 0.18);
    // Masonry parapet piers aligned with facade pilasters (skip interior piers behind center pediment entablature)
    for (let bIdx = 0; bIdx <= bayCount; bIdx++) {
      const px = -spanW * 0.5 + bIdx * bayW;
      if (hasPediment && Math.abs(px) < pedW * 0.48) continue;
      batcher.add(mats.carvedTrimStone, unitBox, em, px, bodyH + parapetH * 0.55, 0.18, 0, 0, 0, 0.54, parapetH + 0.22, 0.52, 0.18);
      if (isRoadFront && bIdx % 2 === 0) {
        batcher.add(mats.ochreKeystone, unitCyl, em, px, bodyH + parapetH + 0.34, 0.18, 0, 0, 0, 0.26, 0.46, 0.26, 0.28);
      }
    }
    // Turned balusters along parapet bays (cleanly bounded away from piers & central pediment tablet)
    const paraBalusters = Math.max(8, Math.round(spanW / 0.55));
    for (let pb = 0; pb < paraBalusters; pb++) {
      const pbx = -spanW * 0.5 + ((pb + 0.5) / paraBalusters) * spanW;
      if (hasPediment && Math.abs(pbx) <= pedW * 0.54) continue;
      const distToPier = Math.min(...Array.from({ length: bayCount + 1 }, (_, bi) => Math.abs(pbx - (-spanW * 0.5 + bi * bayW))));
      if (distToPier < 0.34) continue;
      batcher.add(mats.gizriAshlar, balusterGeo, em, pbx, bodyH + 0.3, 0.18, 0, 0, 0, 1.0, 0.94, 1.0, 0.24);
    }

    // 4. Classical Triangular Pediment with Inscribed Heritage Plaque above Solid Carved Entablature Frame
    if (hasPediment) {
      const pedH = 2.4;
      // Solid sandstone entablature bay filling parapet zone beneath pediment so balustrade never cuts across letters
      batcher.add(mats.gizriAshlar, unitBox, em, 0, bodyH + parapetH * 0.55, 0.2, 0, 0, 0, pedW + 0.4, parapetH + 0.22, 0.46, 0.18);
      batcher.add(mats.carvedTrimStone, unitBox, em, 0, bodyH + parapetH + 0.14, 0.26, 0, 0, 0, pedW + 0.85, 0.3, 0.58, 0.18);
      batcher.add(mats.carvedTrimStone, unitPediment, em, 0, bodyH + parapetH + 0.28, 0.26, 0, 0, 0, pedW, pedH, 0.95, 0.18);
      batcher.add(mats.ochreKeystone, unitCyl, em, 0, bodyH + parapetH + pedH + 0.54, 0.26, 0, 0, 0, 0.34, 0.62, 0.34, 0.28);
      // Flanking pediment frame pilasters
      for (const side of [-1, 1]) {
        batcher.add(mats.carvedTrimStone, unitBox, em, side * (pedW * 0.5 + 0.15), bodyH + parapetH * 0.55, 0.28, 0, 0, 0, 0.54, parapetH + 0.32, 0.58, 0.18);
      }

      // Crisp legible "GADHIALLY BUILDING • EST. 1924" heritage stone tablet cleanly framed in front of solid stone entablature
      const plaqueGeo = trackGeo(new THREE.BoxGeometry(pedW * 0.78, 1.04, 0.14));
      const plaqueMesh = new THREE.Mesh(plaqueGeo, mats.namePlaqueMat);
      const plPos = localToWorld(edge, 0, bodyH + 0.72, 0.48);
      plaqueMesh.position.set(plPos.x, plPos.y, plPos.z);
      plaqueMesh.rotation.y = edge.yaw;
      plaqueMesh.name = `gadhially_pediment_plaque_${edgeIdx}`;
      group.add(plaqueMesh);
    }

    // 5. GROUND-FLOOR COLONNADE POINTED/SEMICIRCULAR ARCHED ARCADE & INTERACTIVE SHOPS
    const gndH = floorHeights[0];
    // Real carved sandstone pointed-arch colonnade screen along every facade
    const arcadeWallGeo = trackGeo(
      createPointedArchArcadeWallGeometry(spanW, gndH - 0.22, 0.44, bayCount, {
        archWidthRatio: 0.66,
        archSpringY: 2.35,
        archApexY: 3.75,
      }),
    );
    const arcadeWall = new THREE.Mesh(arcadeWallGeo, mats.carvedTrimStone);
    const arcPos = localToWorld(edge, 0, 0, 0.26);
    arcadeWall.position.set(arcPos.x, arcPos.y, arcPos.z);
    arcadeWall.rotation.y = edge.yaw;
    arcadeWall.name = `gadhially_ground_colonnade_${edgeIdx}`;
    arcadeWall.castShadow = castShadows;
    arcadeWall.receiveShadow = true;
    group.add(arcadeWall);

    // Carved pilaster capitals, plinth bases & raised keystones on colonnade piers
    for (let sb = 0; sb <= bayCount; sb++) {
      const px = -spanW * 0.5 + sb * bayW;
      batcher.add(mats.basaltPlinth, unitBox, em, px, 0.35, 0.36, 0, 0, 0, 0.62, 0.7, 0.68, 0.22);
      batcher.add(mats.ochreKeystone, unitBox, em, px, 2.38, 0.36, 0, 0, 0, 0.64, 0.28, 0.68, 0.22);
    }

    // Interactive Heritage Shops tucked behind each stone arch
    for (let sb = 0; sb < bayCount; sb++) {
      const sx = -spanW * 0.5 + (sb + 0.5) * bayW;
      // Keystone at apex of arch
      batcher.add(mats.ochreKeystone, unitBox, em, sx, 3.82, 0.42, 0, 0, 0, 0.36, 0.48, 0.32, 0.24);

      if (!isRoadFront && sb % 2 === 1) {
        // Side courtyard utility doors & recessed dark stone backing
        batcher.add(mats.deepShadow, unitBox, em, sx, gndH * 0.44, 0.04, 0, 0, 0, bayW * 0.72, gndH * 0.84, 0.14);
        batcher.add(mats.heritageTimberDoor, unitBox, em, sx, 1.3, 0.14, 0, 0, 0, 1.4, 2.6, 0.14);
        continue;
      }

      const specIdx = (sb + edgeIdx * 2) % GADHIALLY_SHOP_CATALOG.length;
      const spec = GADHIALLY_SHOP_CATALOG[specIdx];
      const statusSeed = (sb * 5 + edgeIdx * 9) % 10;
      const status: 'open' | 'half_open' | 'closed' =
        statusSeed < 6 ? 'open' : statusSeed < 8 ? 'half_open' : 'closed';

      const shopW = bayW * 0.68;
      const shopH = 3.45;
      const worldCenter = localToWorld(edge, sx, shopH * 0.45, 0.28);

      const shopMeta: InteractiveShopMetadata = {
        id: `gadhially_shop_${edgeIdx}_${sb}`,
        name: spec.name,
        category: spec.category,
        phone: spec.phone,
        status,
        floor: 0,
        facadeIndex: edgeIdx,
        bayIndex: sb,
        widthMeters: Number(shopW.toFixed(2)),
        worldCenter: {
          x: Number(worldCenter.x.toFixed(2)),
          y: Number(worldCenter.y.toFixed(2)),
          z: Number(worldCenter.z.toFixed(2)),
        },
        facingYaw: Number(edge.yaw.toFixed(4)),
        description: spec.description,
      };
      interactiveShops.push(shopMeta);

      const shopGroup = new THREE.Group();
      shopGroup.name = shopMeta.id;
      shopGroup.position.set(worldCenter.x, plinthH, worldCenter.z);
      shopGroup.rotation.y = edge.yaw;
      shopGroup.userData.interactiveShop = shopMeta;
      group.add(shopGroup);

      // Backing dark recess behind arch (skip on the two open walkable entrance portals!)
      const isEntranceBay = doorByEdgeBay.has(`${edgeIdx}:${sb}`);
      if (!isEntranceBay) {
        batcher.add(mats.deepShadow, unitBox, em, sx, shopH * 0.5, -0.02, 0, 0, 0, bayW * 0.78, shopH, 0.12);
      }

      if (isEntranceBay) {
        // Keep entrance portal cleanly transparent so players see & walk straight inside the lit arcade!
        shopGroup.userData.isWalkablePortal = true;
      } else if (status === 'open') {
        const interiorGeo = trackGeo(new THREE.BoxGeometry(shopW, shopH * 0.88, 0.12));
        const interior = new THREE.Mesh(interiorGeo, mats.shopInteriorLit);
        interior.position.set(0, shopH * 0.44, -0.2);
        interior.name = `${shopMeta.id}_interior`;
        interior.userData.interactiveShop = shopMeta;
        shopGroup.add(interior);

        const glassGeo = trackGeo(new THREE.BoxGeometry(shopW - 0.14, shopH * 0.84, 0.04));
        const glass = new THREE.Mesh(glassGeo, mats.shopGlassFront);
        glass.position.set(0, shopH * 0.44, -0.06);
        glass.name = `${shopMeta.id}_glass`;
        glass.userData.interactiveShop = shopMeta;
        shopGroup.add(glass);

        // Teak shopfront mullions
        batcher.add(mats.heritageTimberDoor, unitBox, em, sx, shopH * 0.44, 0.24, 0, 0, 0, 0.1, shopH * 0.86, 0.12);
      } else if (status === 'half_open') {
        const openH = shopH * 0.48;
        const interiorGeo = trackGeo(new THREE.BoxGeometry(shopW, openH, 0.12));
        const interior = new THREE.Mesh(interiorGeo, mats.shopInteriorLit);
        interior.position.set(0, openH * 0.5, -0.2);
        interior.name = `${shopMeta.id}_interior`;
        interior.userData.interactiveShop = shopMeta;
        shopGroup.add(interior);

        const shutterGeo = trackGeo(new THREE.BoxGeometry(shopW, shopH * 0.4, 0.08));
        const shutter = new THREE.Mesh(shutterGeo, mats.rollingShutters[(sb + edgeIdx) % mats.rollingShutters.length]);
        shutter.position.set(0, openH + shopH * 0.2, -0.08);
        shutter.name = `${shopMeta.id}_shutter`;
        shutter.userData.interactiveShop = shopMeta;
        shopGroup.add(shutter);
      } else {
        const shutterGeo = trackGeo(new THREE.BoxGeometry(shopW, shopH * 0.88, 0.08));
        const shutter = new THREE.Mesh(shutterGeo, mats.rollingShutters[(sb + edgeIdx) % mats.rollingShutters.length]);
        shutter.position.set(0, shopH * 0.44, -0.08);
        shutter.name = `${shopMeta.id}_shutter`;
        shutter.userData.interactiveShop = shopMeta;
        shopGroup.add(shutter);
      }

      // Heritage Wooden Shop Signboard cleanly mounted on the colonnade transom lintel above arch spring
      const signW = Math.min(bayW - 0.36, 3.6);
      const signGeo = trackGeo(new THREE.BoxGeometry(signW, 0.68, 0.14));
      const signMesh = new THREE.Mesh(signGeo, mats.signMaterials[specIdx]);
      signMesh.position.set(0, gndH - 0.36, 0.32);
      signMesh.name = `${shopMeta.id}_sign`;
      signMesh.userData.interactiveShop = shopMeta;
      shopGroup.add(signMesh);

      // Sloped striped canvas awning & wrought-iron heritage bracket lantern
      if (isRoadFront && (status !== 'closed' || sb % 2 === 0)) {
        const awnMat = mats.awnings[(sb + edgeIdx) % mats.awnings.length];
        batcher.add(awnMat, unitBox, em, sx, 2.72, 0.94, 0.26, 0, 0, bayW * 0.78, 0.07, 1.25);
        batcher.add(awnMat, unitBox, em, sx, 2.5, 1.54, 0, 0, 0, bayW * 0.78, 0.22, 0.04);
      }
      if (isRoadFront && sb % 2 === 1) {
        // Wrought-iron heritage bracket wall lantern between colonnade piers
        const lx = sx - bayW * 0.5;
        batcher.add(mats.wroughtIron, unitBox, em, lx, 3.32, 0.68, 0, 0, 0, 0.07, 0.07, 0.52);
        batcher.add(mats.lanternMat, unitBox, em, lx, 3.12, 0.9, 0, 0, 0, 0.22, 0.3, 0.22);
      }
      if (isRoadFront && sb % 4 === 1) {
        const lPos = localToWorld(edge, sx, 3.2, 2.2);
        worldNightLightAnchors.push({
          x: lPos.x,
          y: lPos.y,
          z: lPos.z,
          colorHex: 0xffc672,
          maxIntensity: 2.3,
          distance: 20,
        });
      }
    }

    // 6. UPPER 3 HERITAGE STOREYS: Tall Arched Windows, Forest-Green Jhilmil Shutters, Stone Balconies & Scroll Ironwork
    let yCursor = floorHeights[0];
    for (let uf = 1; uf < floorHeights.length; uf++) {
      const fh = floorHeights[uf];
      const hasContinuousVerandah = isRoadFront && uf === 1; // Signature 1st-floor overhanging colonial stone balcony
      const hasBayBalconies = isRoadFront && uf === 2;

      // Projecting 1st-floor verandah stone slab supported by carved corbel brackets
      if (hasContinuousVerandah) {
        batcher.add(mats.carvedTrimStone, unitBox, em, 0, yCursor + 0.14, 0.72, 0, 0, 0, spanW + 0.4, 0.24, 1.38, 0.18);
        // Ornate carved stone corbel brackets under balcony slab
        for (let bIdx = 0; bIdx <= bayCount; bIdx++) {
          const px = -spanW * 0.5 + bIdx * bayW;
          batcher.add(mats.ochreKeystone, unitBox, em, px, yCursor - 0.18, 0.68, 0.32, 0, 0, 0.32, 0.48, 0.85, 0.24);
        }
        // Continuous wrought-iron heritage railing + stone corner piers
        const rZ = 1.34;
        batcher.add(mats.wroughtIron, unitBox, em, 0, yCursor + 1.12, rZ, 0, 0, 0, spanW + 0.3, 0.07, 0.07);
        batcher.add(mats.wroughtIron, unitBox, em, 0, yCursor + 0.36, rZ, 0, 0, 0, spanW + 0.3, 0.05, 0.05);
        for (let bIdx = 0; bIdx <= bayCount; bIdx++) {
          const px = -spanW * 0.5 + bIdx * bayW;
          batcher.add(mats.carvedTrimStone, unitBox, em, px, yCursor + 0.72, rZ - 0.02, 0, 0, 0, 0.34, 0.96, 0.32, 0.22);
        }
        const pickets = Math.max(12, Math.round(spanW / 0.34));
        for (let pk = 0; pk <= pickets; pk++) {
          const px = -spanW * 0.5 + (pk / pickets) * spanW;
          batcher.add(mats.wroughtIron, unitBox, em, px, yCursor + 0.74, rZ, 0, 0, 0, 0.036, 0.78, 0.036);
        }
      }

      // Engaged Classical Stone Pilasters separating each window bay
      for (let bIdx = 0; bIdx <= bayCount; bIdx++) {
        const px = -spanW * 0.5 + bIdx * bayW;
        batcher.add(mats.carvedTrimStone, unitBox, em, px, yCursor + fh * 0.5, 0.14, 0, 0, 0, 0.46, fh - 0.15, 0.28, 0.18);
        batcher.add(mats.ochreKeystone, unitBox, em, px, yCursor + fh - 0.32, 0.2, 0, 0, 0, 0.56, 0.24, 0.36, 0.22);
      }

      // Individual Bay Windows + Semicircular Arched Mouldings + Forest-Green Louvered Jhilmil Shutters
      for (let sb = 0; sb < bayCount; sb++) {
        const wx = -spanW * 0.5 + (sb + 0.5) * bayW;
        const winW = Math.min(2.05, bayW * 0.52);
        const winH = fh * 0.64;
        const winCenterY = yCursor + 0.52 + winH * 0.5;
        const isLit = (uf * 7 + sb * 5 + edgeIdx * 3) % 11 < 3;

        // Recessed window surround box + window sill
        batcher.add(mats.deepShadow, unitBox, em, wx, winCenterY, 0.04, 0, 0, 0, winW + 0.22, winH + 0.16, 0.1);
        batcher.add(isLit ? mats.colonialGlassLit : mats.colonialGlassDay, unitBox, em, wx, winCenterY, 0.09, 0, 0, 0, winW, winH, 0.06);
        batcher.add(mats.carvedTrimStone, unitBox, em, wx, yCursor + 0.46, 0.2, 0, 0, 0, winW + 0.56, 0.18, 0.34, 0.2);

        // Side stone jambs + semicircular dressed stone arch hood + keystone above window!
        for (const side of [-1, 1]) {
          batcher.add(mats.carvedTrimStone, unitBox, em, wx + side * (winW * 0.5 + 0.12), winCenterY, 0.16, 0, 0, 0, 0.24, winH + 0.1, 0.26, 0.2);
        }
        batcher.add(mats.carvedTrimStone, unitArchHood, em, wx, yCursor + 0.52 + winH - 0.1, 0.18, 0, 0, 0, (winW + 0.3) / 2.1, 1.0, 0.9, 0.22);
        batcher.add(mats.ochreKeystone, unitBox, em, wx, yCursor + 0.52 + winH + 0.42, 0.24, 0, 0, 0, 0.26, 0.36, 0.28, 0.24);

        // Iconic Saddar Forest-Green Jhilmil Louvered Wooden Shutters flanking the window (some partially swung/closed!)
        const shutterClosed = !isLit && (uf + sb * 3 + edgeIdx) % 4 === 0;
        if (shutterClosed) {
          batcher.add(mats.greenJhilmilShutter, unitBox, em, wx - winW * 0.25, winCenterY, 0.16, 0, 0, 0, winW * 0.48, winH * 0.92, 0.06);
          batcher.add(mats.greenJhilmilShutter, unitBox, em, wx + winW * 0.25, winCenterY, 0.16, 0, 0, 0, winW * 0.48, winH * 0.92, 0.06);
        } else {
          // Open jhilmil shutters folded open against stone masonry beside window jambs
          const shutW = Math.min(0.68, winW * 0.38);
          batcher.add(mats.greenJhilmilShutter, unitBox, em, wx - winW * 0.5 - shutW * 0.62, winCenterY, 0.19, 0, 0, 0, shutW, winH * 0.9, 0.07);
          batcher.add(mats.greenJhilmilShutter, unitBox, em, wx + winW * 0.5 + shutW * 0.62, winCenterY, 0.19, 0, 0, 0, shutW, winH * 0.9, 0.07);
        }

        // Individual Juliet Balconies on 2nd Upper Floor (alternating bays)
        if (hasBayBalconies && sb % 2 === 0) {
          const bW = winW + 0.72;
          const bDepth = 0.92;
          batcher.add(mats.carvedTrimStone, unitBox, em, wx, yCursor + 0.12, 0.54, 0, 0, 0, bW, 0.2, bDepth, 0.2);
          for (const side of [-1, 1]) {
            batcher.add(mats.ochreKeystone, unitBox, em, wx + side * (bW * 0.38), yCursor - 0.14, 0.52, 0.34, 0, 0, 0.24, 0.38, 0.64, 0.22);
          }
          const rZ = 0.54 + bDepth * 0.5 - 0.06;
          batcher.add(mats.wroughtIron, unitBox, em, wx, yCursor + 0.96, rZ, 0, 0, 0, bW - 0.08, 0.06, 0.06);
          batcher.add(mats.wroughtIron, unitBox, em, wx, yCursor + 0.3, rZ, 0, 0, 0, bW - 0.08, 0.045, 0.045);
          for (const s of [-1, 1]) {
            batcher.add(mats.wroughtIron, unitBox, em, wx + s * (bW * 0.5 - 0.06), yCursor + 0.96, 0.54, 0, 0, 0, 0.05, 0.05, bDepth);
          }
          const bPickets = Math.max(5, Math.round(bW / 0.32));
          for (let pk = 0; pk <= bPickets; pk++) {
            const px = wx - (bW * 0.5 - 0.06) + (pk / bPickets) * (bW - 0.12);
            batcher.add(mats.wroughtIron, unitBox, em, px, yCursor + 0.63, rZ, 0, 0, 0, 0.032, 0.66, 0.032);
          }
        }

        // Split-AC condenser with detailed circular fan grille, wall brackets & drain pipe
        if (!hasContinuousVerandah && !(hasBayBalconies && sb % 2 === 0) && (uf * 5 + sb + edgeIdx) % 4 === 1) {
          const acX = wx + bayW * 0.31;
          const acY = yCursor + 0.48;
          const acZ = 0.32;
          batcher.add(mats.acUnitMat, unitAcGeo, em, acX, acY, acZ, 0, 0, 0, 0.92, 0.92, 0.92);
          batcher.add(mats.acGrilleMat, unitPlane, em, acX, acY, acZ + 0.18, 0, 0, 0, 0.74, 0.48, 1);
          for (const bs of [-0.26, 0.26]) {
            batcher.add(mats.wroughtIron, unitBox, em, acX + bs, acY - 0.28, acZ - 0.02, 0, 0, 0, 0.05, 0.04, 0.36);
          }
          batcher.add(mats.acUnitMat, unitCyl, em, acX + 0.34, acY - 0.46, acZ - 0.06, 0, 0, 0, 0.032, 0.54, 0.032);
        }
      }

      yCursor += fh;
    }

    // Subtle Saddar utility wires strung cleanly along verandah cornice soffit (above shop signs so signage stays 100% legible)
    if (isRoadFront) {
      const segs = 8;
      const segW = (edge.len * 0.9) / segs;
      for (let si = 0; si < segs; si++) {
        const t0 = si / segs;
        const t1 = (si + 1) / segs;
        const x0 = -edge.len * 0.45 + t0 * edge.len * 0.9;
        const x1 = -edge.len * 0.45 + t1 * edge.len * 0.9;
        const sag0 = Math.sin(t0 * Math.PI * 2) ** 2 * 0.22;
        const sag1 = Math.sin(t1 * Math.PI * 2) ** 2 * 0.22;
        const slope = Math.atan2(-(sag1 - sag0), x1 - x0);
        batcher.add(mats.utilityCableMat, unitCyl, em, (x0 + x1) * 0.5, floorHeights[0] + 0.18 - (sag0 + sag1) * 0.5, 1.42, 0, 0, slope + Math.PI * 0.5, 0.042, segW * 1.04, 0.042);
      }
    }
  });

  // ---- ROOFTOP MUMTY, HERITAGE BRICK CHIMNEYS & OVERHEAD TANK STRICTLY INSIDE L-SHAPED POLYGON ----
  const frame = computeOrientedFrameFromFootprint(clean);
  const findSafeRoofAnchor = (w: number, d: number): { x: number; z: number } | null => {
    const minMargin = Math.hypot(w, d) * 0.45 + 1.1;
    const candidates: Array<{ x: number; z: number }> = [{ x: frame.centerX, z: frame.centerZ }];
    for (let u = -0.35; u <= 0.35; u += 0.1) {
      for (let v = -0.35; v <= 0.35; v += 0.1) {
        candidates.push({
          x: frame.centerX + Math.cos(frame.yawRadians) * (u * frame.widthU) - Math.sin(frame.yawRadians) * (v * frame.depthV),
          z: frame.centerZ + Math.sin(frame.yawRadians) * (u * frame.widthU) + Math.cos(frame.yawRadians) * (v * frame.depthV),
        });
      }
    }
    for (const pt of candidates) {
      if (pointInPolygonXZ(pt, clean) && pointToRingDist(pt, clean) >= minMargin) {
        return pt;
      }
    }
    // Try along arm centroids of L-shape (centroid toward V4 corner)
    const cornerMid = {
      x: (cornerVertex.x + b.centroidLocal.x) * 0.5,
      z: (cornerVertex.z + b.centroidLocal.z) * 0.5,
    };
    if (pointInPolygonXZ(cornerMid, clean) && pointToRingDist(cornerMid, clean) >= minMargin * 0.85) {
      return cornerMid;
    }
    return null;
  };

  const mumtyW = Math.min(6.2, frame.widthU * 0.2);
  const mumtyD = Math.min(5.0, frame.depthV * 0.2);
  const safeMumty = findSafeRoofAnchor(mumtyW, mumtyD);
  if (safeMumty) {
    // Expose named rooftop mumty mesh with exact position inside concave polygon (satisfies Saddar landmark test)
    const mumtyGeo = trackGeo(new THREE.BoxGeometry(mumtyW, 2.8, mumtyD));
    const mumty = new THREE.Mesh(mumtyGeo, mats.gizriAshlar);
    mumty.name = 'gadhially_building_rooftop_mumty';
    mumty.position.set(safeMumty.x, roofY + 1.4, safeMumty.z);
    mumty.rotation.y = frame.yawRadians;
    mumty.castShadow = castShadows;
    mumty.receiveShadow = true;
    group.add(mumty);

    const mumtyCapGeo = trackGeo(new THREE.BoxGeometry(mumtyW + 0.55, 0.36, mumtyD + 0.55));
    const mumtyCap = new THREE.Mesh(mumtyCapGeo, mats.heritageRoofTile);
    mumtyCap.name = 'gadhially_building_rooftop_mumty_cap';
    mumtyCap.position.set(safeMumty.x, roofY + 2.95, safeMumty.z);
    mumtyCap.rotation.y = frame.yawRadians;
    group.add(mumtyCap);

    // Heritage masonry water tank & brick chimneys mounted neatly on mumty / beside it
    const mMat = new THREE.Matrix4().compose(
      new THREE.Vector3(safeMumty.x, roofY, safeMumty.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), frame.yawRadians),
      new THREE.Vector3(1, 1, 1),
    );
    batcher.add(mats.heritageTimberDoor, unitBox, mMat, 0, 1.15, mumtyD * 0.5 + 0.04, 0, 0, 0, 1.1, 2.2, 0.1);
    // Steel tank legs + cylindrical tank above mumty
    for (const lx of [-0.95, 0.95]) {
      for (const lz of [-0.95, 0.95]) {
        batcher.add(mats.wroughtIron, unitBox, mMat, lx, 3.65, lz, 0, 0, 0, 0.16, 1.1, 0.16);
      }
    }
    batcher.add(mats.carvedTrimStone, unitCyl, mMat, 0, 4.95, 0, 0, 0, 0, 2.45, 1.65, 2.45, 0.2);
    batcher.add(mats.basaltPlinth, unitCyl, mMat, 0, 5.85, 0, 0, 0, 0, 2.55, 0.2, 2.55);

    // Pair of vintage colonial brick chimneys
    for (const side of [-1, 1]) {
      batcher.add(mats.carvedTrimStone, unitBox, mMat, side * (mumtyW * 0.65), 1.45, -mumtyD * 0.3, 0, 0, 0, 0.95, 2.9, 0.95, 0.24);
      batcher.add(mats.heritageRoofTile, unitCyl, mMat, side * (mumtyW * 0.65), 3.1, -mumtyD * 0.3, 0, 0, 0, 0.32, 0.65, 0.32);
    }
  }

  // Dispose temporary unit prototypes
  unitBox.dispose();
  unitPlane.dispose();
  unitCyl.dispose();
  balusterGeo.dispose();
  unitArchHood.dispose();
  unitPediment.dispose();
  unitAcGeo.dispose();

  const castSet = new Set<THREE.Material>([
    mats.gizriAshlar,
    mats.carvedTrimStone,
    mats.ochreKeystone,
    mats.basaltPlinth,
    mats.heritageRoofTile,
  ]);
  batcher.flush(group, trackGeo, castSet, castShadows);

  const setNightFactor = (rawNight: number): void => {
    const n = Math.max(0, Math.min(1, rawNight));
    mats.shopInteriorLit.emissiveIntensity = 0.2 + n * 1.12;
    mats.colonialGlassLit.emissiveIntensity = 0.1 + n * 1.08;
    mats.lanternMat.emissiveIntensity = 0.2 + n * 1.45;
    mats.namePlaqueMat.emissiveIntensity = 0.02 + n * 0.32;
    for (const sm of mats.signMaterials) {
      sm.emissiveIntensity = 0.04 + n * 0.56;
    }
  };

  return {
    group,
    geometries,
    extraMaterials: [...mats.all, ...builtInterior.extraMaterials],
    setNightFactor,
    worldNightLightAnchors,
    interactiveShops,
    interactiveRig: builtInterior.rig,
  };
}
