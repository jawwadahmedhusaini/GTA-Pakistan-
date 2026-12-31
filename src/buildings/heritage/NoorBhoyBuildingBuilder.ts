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
  resolveNoorBhoyDoorSpecs,
  type NoorBhoyDoorSpec,
} from './noorBhoyDoors';
import {
  buildNoorBhoyHollowInterior,
  type NoorBhoyInteractiveRig,
} from './NoorBhoyInteriorBuilder';

export interface NoorBhoyBuildingBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  setNightFactor: (nightFactor: number) => void;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveShops: InteractiveShopMetadata[];
  interactiveRig?: NoorBhoyInteractiveRig;
}

export interface NoorBhoyBuildingBuildOptions {
  castShadows?: boolean;
  textureSize?: number;
  anisotropy?: number;
}

interface BohriShopSpec {
  name: string;
  category: string;
  phone: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
  subHex: string;
  description: string;
}

const NOOR_BHOY_SHOP_CATALOG: readonly BohriShopSpec[] = [
  {
    name: 'NOORBHOY DAWAKHANA',
    category: 'unani_clinic',
    phone: '021-32731042',
    bgHex: '#193d2f',
    borderHex: '#dfb55f',
    textHex: '#fbf2dc',
    subHex: '#e9cc84',
    description: 'Centuries-old Unani herbal clinic, glass apothecary jars, and joshanda remedies.',
  },
  {
    name: 'BOHRI BRASSWARE EMPORIUM',
    category: 'handicrafts',
    phone: '021-32734819',
    bgHex: '#4f2818',
    borderHex: '#e3b860',
    textHex: '#fff4df',
    subHex: '#f1cc81',
    description: 'Hand-hammered Moradabadi brass trays, samovars, oil lamps, and copper pots.',
  },
  {
    name: 'JAFFERJEE SILK & CLOTH',
    category: 'textiles',
    phone: '021-32736204',
    bgHex: '#5c2026',
    borderHex: '#e4be6c',
    textHex: '#fff3e0',
    subHex: '#f3cf87',
    description: 'Pure banarsi brocade, cotton lawn suits, hand-loomed khaddar, and bridal shawls.',
  },
  {
    name: 'FRERE ATTAR HOUSE',
    category: 'perfumery',
    phone: '021-32732981',
    bgHex: '#212b42',
    borderHex: '#d7b261',
    textHex: '#f6f1e4',
    subHex: '#c6d5ea',
    description: 'Crystal attar flacons, Ruh-e-Gulab, sandalwood oils, and traditional incense.',
  },
  {
    name: 'SAIFI BOOK & LEDGER',
    category: 'books',
    phone: '021-32737510',
    bgHex: '#2d3726',
    borderHex: '#d8b464',
    textHex: '#f7f1de',
    subHex: '#dce0a6',
    description: 'Clothbound merchant ledgers, fountain inks, Urdu literature, and calligraphy reeds.',
  },
  {
    name: 'KARACHI SPICE & TEA',
    category: 'groceries',
    phone: '021-32735128',
    bgHex: '#63331b',
    borderHex: '#e5bc65',
    textHex: '#fff5df',
    subHex: '#f3ce83',
    description: 'Green cardamom pods, saffron tins, loose Assam leaf, almonds, and figs.',
  },
  {
    name: 'PREEDY LEATHER & CHAPPAL',
    category: 'footwear',
    phone: '021-32738304',
    bgHex: '#3c251d',
    borderHex: '#d8aa58',
    textHex: '#fbf0dc',
    subHex: '#e4c184',
    description: 'Hand-stitched Peshawari chappals, brass-buckled sandals, and camel-hide bags.',
  },
  {
    name: 'ZAINAB ZARI & LACE',
    category: 'haberdashery',
    phone: '021-32739065',
    bgHex: '#372342',
    borderHex: '#e0b762',
    textHex: '#fbf1e4',
    subHex: '#e4c6ec',
    description: 'Gold gota kinari, sequins, glass beads, brass buttons, and tailoring trims.',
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

interface NoorBhoyMaterials {
  all: THREE.Material[];
  honeyAshlar: THREE.MeshStandardMaterial;
  carvedTrimStone: THREE.MeshStandardMaterial;
  warmKeystone: THREE.MeshStandardMaterial;
  basaltPlinth: THREE.MeshStandardMaterial;
  footpathStone: THREE.MeshStandardMaterial;
  roofTerraceDeck: THREE.MeshStandardMaterial;
  deepShadow: THREE.MeshStandardMaterial;
  teakTimber: THREE.MeshStandardMaterial;
  oliveJhilmil: THREE.MeshStandardMaterial;
  colonialGlassDay: THREE.MeshStandardMaterial;
  colonialGlassLit: THREE.MeshStandardMaterial;
  shopInteriorLit: THREE.MeshStandardMaterial;
  shopGlassFront: THREE.MeshStandardMaterial;
  shutters: THREE.MeshStandardMaterial[];
  awnings: THREE.MeshStandardMaterial[];
  signMaterials: THREE.MeshStandardMaterial[];
  plaqueMat: THREE.MeshStandardMaterial;
  clockDialMat: THREE.MeshStandardMaterial;
  wroughtIron: THREE.MeshStandardMaterial;
  copperPatina: THREE.MeshStandardMaterial;
  agedBrass: THREE.MeshStandardMaterial;
  acHousing: THREE.MeshStandardMaterial;
  acGrille: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  cableMat: THREE.MeshStandardMaterial;
  chataiMat: THREE.MeshStandardMaterial;
}

function createHoneyGizriStoneMaterials(
  size: number,
  anisotropy: number,
): {
  ashlar: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  keystone: THREE.MeshStandardMaterial;
} {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  const rows = 8;
  const cols = 4;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * rows);
    const rv = (v * rows) % 1;
    const stagger = (row % 2) * 0.5;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const su = (u * cols + stagger) % cols;
      const col = Math.floor(su);
      const ru = su % 1;

      const mortar = rv < 0.065 || rv > 0.96 || ru < 0.045 || ru > 0.965;
      const bevelDist = Math.min(rv, 1 - rv, ru, 1 - ru);
      const bevel = Math.min(1, Math.max(0, (bevelDist - 0.04) / 0.1));

      const blockSeed = hash2D(col, row, 16, 401);
      const grain = fbmTileable(u, v, 10, 449);
      const fossil = tileableNoise(u, v, 36, 509);
      const weather = Math.max(0, 1 - Math.abs(v - 0.5) * 1.1) * 0.12 + (1 - fbmTileable(u, v, 4, 613)) * 0.15;

      // Distinct rich amber-honey Karachi Gizri sandstone palette
      const warmTint = (blockSeed - 0.5) * 20 + (grain - 0.5) * 16 + (fossil - 0.5) * 10 - weather * 28;
      let r = 202 + warmTint;
      let g = 171 + warmTint * 0.86;
      let b = 126 + warmTint * 0.66;

      let h = 0.52 + (grain - 0.5) * 0.24 + (fossil - 0.5) * 0.14 + bevel * 0.22;
      let rvByte = clampByte((0.78 + (1 - grain) * 0.14) * 255);
      let aoVal = 0.92 - weather * 0.24;

      if (mortar) {
        r = 148 + (grain - 0.5) * 12;
        g = 126 + (grain - 0.5) * 10;
        b = 98 + (grain - 0.5) * 8;
        h = 0.14;
        rvByte = 240;
        aoVal = 0.56;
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

  const map = makeDataTex(albedo, size, size, true, anisotropy);
  const normalMap = buildNormalDataTexture(height, size, size, 3.6, anisotropy);
  const roughnessMap = makeDataTex(rough, size, size, false, anisotropy);
  const aoMap = makeDataTex(ao, size, size, false, anisotropy);

  const ashlar = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_honey_ashlar',
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap,
    aoMap,
    aoMapIntensity: 0.55,
    roughness: 0.9,
    metalness: 0.03,
  });

  const trim = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_carved_trim',
    color: new THREE.Color('#efe0c2'),
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap,
    roughness: 0.84,
    metalness: 0.04,
  });

  const keystone = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_warm_keystone',
    color: new THREE.Color('#d29a58'),
    map,
    normalMap,
    roughness: 0.86,
    metalness: 0.04,
  });

  return { ashlar, trim, keystone };
}

function createOliveJhilmilMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const s = Math.min(256, size);
  const albedo = new Uint8Array(s * s * 4);
  const height = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    const louver = (v * 26) % 1;
    const slatShade = Math.sin(louver * Math.PI);
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const frameBorder = u < 0.1 || u > 0.9 || Math.abs(u - 0.5) < 0.06 || v < 0.08 || v > 0.92;
      const grain = fbmTileable(u, v, 14, 1531);
      const p = (y * s + x) * 4;
      if (frameBorder) {
        albedo[p] = clampByte(72 + (grain - 0.5) * 14);
        albedo[p + 1] = clampByte(50 + (grain - 0.5) * 10);
        albedo[p + 2] = clampByte(34 + (grain - 0.5) * 8);
        height[y * s + x] = 0.78;
      } else {
        const sMul = 0.74 + slatShade * 0.34;
        albedo[p] = clampByte((52 + grain * 16) * sMul);
        albedo[p + 1] = clampByte((82 + grain * 18) * sMul);
        albedo[p + 2] = clampByte((64 + grain * 14) * sMul);
        height[y * s + x] = 0.25 + slatShade * 0.65;
      }
      albedo[p + 3] = 255;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_olive_jhilmil',
    map: makeDataTex(albedo, s, s, true, anisotropy),
    normalMap: buildNormalDataTexture(height, s, s, 4.2, anisotropy),
    roughness: 0.78,
    metalness: 0.06,
  });
}

function createHeritageGlassMaterial(lit: boolean, anisotropy: number): THREE.MeshStandardMaterial {
  const s = 128;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const mullion =
        u < 0.05 || u > 0.95 || v < 0.06 || v > 0.94 || Math.abs(u - 0.5) < 0.032 || Math.abs(v - 0.52) < 0.025;
      const archedFanlight = v > 0.76 && (Math.abs(u - 0.25) < 0.018 || Math.abs(u - 0.75) < 0.018);
      const p = (y * s + x) * 4;
      if (mullion || archedFanlight) {
        data[p] = 74;
        data[p + 1] = 52;
        data[p + 2] = 35;
      } else if (lit) {
        const g = 0.74 + (1 - Math.abs(u - 0.5)) * 0.28 * (0.7 + v * 0.3);
        data[p] = clampByte(242 * g);
        data[p + 1] = clampByte(192 * g);
        data[p + 2] = clampByte(116 * g);
      } else {
        const sky = 0.78 + v * 0.34;
        data[p] = clampByte(36 * sky);
        data[p + 1] = clampByte(48 * sky);
        data[p + 2] = clampByte(56 * sky);
      }
      data[p + 3] = 255;
    }
  }
  const tex = makeDataTex(data, s, s, true, anisotropy, false);
  return new THREE.MeshStandardMaterial({
    name: lit ? 'noor_bhoy_glass_lit' : 'noor_bhoy_glass_day',
    map: tex,
    emissive: new THREE.Color(lit ? '#ffca78' : '#000000'),
    emissiveMap: lit ? tex : null,
    emissiveIntensity: lit ? 0.35 : 0,
    roughness: lit ? 0.44 : 0.26,
    metalness: 0.16,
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
      const shelfRow = Math.floor(v * 6);
      const isShelf = (v * 6) % 1 < 0.09;
      const itemNoise = tileableNoise(u, shelfRow * 0.17, 16, 1733);
      const warmCenter = Math.max(0.28, 1 - Math.abs(u - 0.5) * 0.92) * (0.48 + v * 0.52);
      const tubeLamp = v > 0.85 && v < 0.92 && u > 0.16 && u < 0.84;
      let r = 82 * warmCenter;
      let g = 60 * warmCenter;
      let b = 40 * warmCenter;
      if (isShelf && v > 0.18 && v < 0.84) {
        r = 62;
        g = 43;
        b = 28;
      } else if (v > 0.18 && v < 0.82 && itemNoise > 0.34) {
        const swatches: [number, number, number][] = [
          [194, 146, 62],
          [154, 62, 54],
          [68, 122, 114],
          [206, 186, 128],
        ];
        const [sr, sg, sb] = swatches[(Math.floor(u * 12) + shelfRow * 3) % 4];
        r = sr * warmCenter;
        g = sg * warmCenter;
        b = sb * warmCenter;
      } else if (v <= 0.18) {
        r = 122 * warmCenter;
        g = 98 * warmCenter;
        b = 72 * warmCenter;
      }
      if (tubeLamp) {
        r = 255;
        g = 240;
        b = 198;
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
    name: 'noor_bhoy_shop_interior_lit',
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
    const rust = Math.pow(Math.max(0, 1 - v * 3.1), 1.8);
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const n = fbmTileable(u, v, 8, 2111 + idx * 17);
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
    name: `noor_bhoy_shutter_${idx}`,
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
      const weave = tileableNoise(u, v, 28, 2411 + idx * 11) * 0.1 - 0.05;
      const dust = (1 - v) * 0.15;
      const p = (y * w + x) * 4;
      data[p] = clampByte((stripe ? ar : br) * (0.95 + weave - dust));
      data[p + 1] = clampByte((stripe ? ag : bg) * (0.95 + weave - dust));
      data[p + 2] = clampByte((stripe ? ab : bb) * (0.95 + weave - dust));
      data[p + 3] = 255;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: `noor_bhoy_awning_${idx}`,
    map: makeDataTex(data, w, h, true, anisotropy),
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
}

function createShopSignMaterial(spec: BohriShopSpec, anisotropy: number, idx: number): THREE.MeshStandardMaterial {
  const w = 512;
  const h = 128;
  const [br, bg, bb] = hexToRgb(spec.bgHex);
  const [ar, ag, ab] = hexToRgb(spec.borderHex);
  const [tr, tg, tb] = hexToRgb(spec.textHex);
  const [sr, sg, sb] = hexToRgb(spec.subHex);

  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = spec.bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = spec.borderHex;
      ctx.fillRect(0, 0, w, 10);
      ctx.fillRect(0, h - 10, w, 10);
      ctx.strokeStyle = spec.borderHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 12, w - 16, h - 24);
      ctx.fillStyle = spec.textHex;
      ctx.font = 'bold 31px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.name, w * 0.5, h * 0.44);
      ctx.fillStyle = spec.subHex;
      ctx.font = 'bold 17px monospace';
      ctx.fillText(`BOHRI BAZAAR  •  TEL: ${spec.phone}`, w * 0.5, h * 0.76);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        const bar = pyTop < 9 || pyTop >= h - 9;
        for (let x = 0; x < w; x++) {
          const borderX = (x >= 8 && x <= 14) || (x >= w - 14 && x <= w - 8);
          const p = (y * w + x) * 4;
          if (bar || borderX) {
            data[p] = ar;
            data[p + 1] = ag;
            data[p + 2] = ab;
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
    name: `noor_bhoy_sign_${idx}`,
    map: tex,
    emissive: new THREE.Color('#ffdfa4'),
    emissiveMap: tex,
    emissiveIntensity: 0.08,
    roughness: 0.58,
    metalness: 0.14,
  });
}

function createHeritagePlaqueMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const w = 768;
  const h = 192;
  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = '#382319';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dfba68';
      ctx.lineWidth = 8;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#fbf0d8';
      ctx.font = 'bold 46px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NOOR BHOY & SONS', w * 0.5, h * 0.42);
      ctx.fillStyle = '#e8c474';
      ctx.font = 'bold 24px Georgia, serif';
      ctx.fillText('BOHRI BAZAAR  •  SADDAR EST. 1912', w * 0.5, h * 0.74);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        const borderY = pyTop < 12 || pyTop >= h - 12;
        for (let x = 0; x < w; x++) {
          const borderX = x < 12 || x >= w - 12;
          const p = (y * w + x) * 4;
          if (borderY || borderX) {
            data[p] = 223;
            data[p + 1] = 186;
            data[p + 2] = 104;
          } else {
            data[p] = 56;
            data[p + 1] = 35;
            data[p + 2] = 25;
          }
          data[p + 3] = 255;
        }
      }
      drawBitmapText(data, w, h, 'NOOR BHOY & SONS', w * 0.5, 68, 6, 7, [251, 240, 216]);
      drawBitmapText(data, w, h, 'SADDAR EST. 1912', w * 0.5, 138, 4, 4, [232, 196, 116]);
      return data;
    },
    true,
    anisotropy,
    false,
  );
  return new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_heritage_plaque',
    map: tex,
    emissive: new THREE.Color('#ffdfa0'),
    emissiveMap: tex,
    emissiveIntensity: 0.14,
    roughness: 0.52,
    metalness: 0.18,
  });
}

function createClockDialMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const s = 128;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    const dy = y / s - 0.5;
    for (let x = 0; x < s; x++) {
      const dx = x / s - 0.5;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const rim = r > 0.43 && r <= 0.49;
      const tick = r > 0.34 && r < 0.42 && Math.abs(Math.sin(ang * 6)) < 0.14;
      const hourHand = r < 0.25 && Math.abs(dx - dy * 0.45) < 0.025 && dy > -0.02;
      const minHand = r < 0.34 && Math.abs(dx * 0.7 + dy * 0.7) < 0.02 && dx > -0.02;
      const p = (y * s + x) * 4;
      if (r > 0.49) {
        data[p] = 88;
        data[p + 1] = 66;
        data[p + 2] = 44;
      } else if (rim) {
        data[p] = 178;
        data[p + 1] = 142;
        data[p + 2] = 74;
      } else if (tick || hourHand || minHand || r < 0.045) {
        data[p] = 32;
        data[p + 1] = 28;
        data[p + 2] = 24;
      } else {
        data[p] = 246;
        data[p + 1] = 238;
        data[p + 2] = 214;
      }
      data[p + 3] = 255;
    }
  }
  const tex = makeDataTex(data, s, s, true, anisotropy, false);
  return new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_clock_dial',
    map: tex,
    emissive: new THREE.Color('#ffe29c'),
    emissiveMap: tex,
    emissiveIntensity: 0.25,
    roughness: 0.42,
    metalness: 0.15,
  });
}

function createAcGrilleMaterial(anisotropy: number): THREE.MeshStandardMaterial {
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
        const c = isRing ? 92 : 34;
        data[p] = c;
        data[p + 1] = c;
        data[p + 2] = c + 2;
      } else if (isLouver) {
        data[p] = 88;
        data[p + 1] = 86;
        data[p + 2] = 80;
      } else {
        data[p] = 204;
        data[p + 1] = 198;
        data[p + 2] = 186;
      }
      data[p + 3] = 255;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_ac_grille',
    map: makeDataTex(data, s, s, true, anisotropy, false),
    roughness: 0.72,
    metalness: 0.35,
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
      const n = fbmTileable(u, v, 6, 2713);
      const seam = Math.abs(((u * 4) % 1) - 0.5) > 0.49 || Math.abs(((v * 3) % 1) - 0.5) > 0.488 ? 1 : 0;
      const val = 72 + (n - 0.5) * 24 - seam * 22;
      const p = (y * s + x) * 4;
      data[p] = clampByte(val + 6);
      data[p + 1] = clampByte(val + 2);
      data[p + 2] = clampByte(val - 4);
      data[p + 3] = 255;
      height[y * s + x] = 0.5 + (n - 0.5) * 0.28 - seam * 0.4;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_basalt_plinth',
    map: makeDataTex(data, s, s, true, anisotropy),
    normalMap: buildNormalDataTexture(height, s, s, 2.8, anisotropy),
    roughness: 0.88,
    metalness: 0.06,
  });
}

function createNoorBhoyMaterials(size: number, anisotropy: number): NoorBhoyMaterials {
  const { ashlar, trim, keystone } = createHoneyGizriStoneMaterials(size, anisotropy);
  const basaltPlinth = createBasaltPlinthMaterial(size, anisotropy);
  const footpathStone = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_footpath_stone',
    color: new THREE.Color('#978c7c'),
    map: basaltPlinth.map,
    normalMap: basaltPlinth.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.92,
    metalness: 0.03,
  });
  const roofTerraceDeck = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_roof_deck',
    color: new THREE.Color('#ab7a5f'),
    map: basaltPlinth.map,
    normalMap: basaltPlinth.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.93,
    metalness: 0.03,
  });
  const deepShadow = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_deep_shadow',
    color: new THREE.Color('#1c1713'),
    roughness: 0.96,
    metalness: 0.02,
  });
  const teakTimber = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_teak_timber',
    color: new THREE.Color('#5a3922'),
    roughness: 0.78,
    metalness: 0.08,
  });
  const oliveJhilmil = createOliveJhilmilMaterial(size, anisotropy);
  const colonialGlassDay = createHeritageGlassMaterial(false, anisotropy);
  const colonialGlassLit = createHeritageGlassMaterial(true, anisotropy);
  const shopInteriorLit = createShopInteriorLitMaterial(anisotropy);
  const shopGlassFront = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_shop_glass',
    color: new THREE.Color('#a4bcc7'),
    roughness: 0.14,
    metalness: 0.28,
    transparent: true,
    opacity: 0.32,
  });
  const shutters = [
    createRollingShutterMaterial('#4e646c', anisotropy, 0),
    createRollingShutterMaterial('#6a4538', anisotropy, 1),
    createRollingShutterMaterial('#526350', anisotropy, 2),
    createRollingShutterMaterial('#7a7060', anisotropy, 3),
  ];
  const awnings = [
    createAwningMaterial('#7b2820', '#efe2c7', anisotropy, 0),
    createAwningMaterial('#1f435a', '#ede2ce', anisotropy, 1),
    createAwningMaterial('#27523a', '#e6cb82', anisotropy, 2),
    createAwningMaterial('#985f24', '#f2e6d0', anisotropy, 3),
  ];
  const signMaterials = NOOR_BHOY_SHOP_CATALOG.map((spec, idx) => createShopSignMaterial(spec, anisotropy, idx));
  const plaqueMat = createHeritagePlaqueMaterial(anisotropy);
  const clockDialMat = createClockDialMaterial(anisotropy);
  const wroughtIron = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_wrought_iron',
    color: new THREE.Color('#232528'),
    roughness: 0.56,
    metalness: 0.76,
  });
  const copperPatina = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_copper_patina',
    color: new THREE.Color('#4f7e6e'),
    roughness: 0.58,
    metalness: 0.48,
  });
  const agedBrass = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_aged_brass',
    color: new THREE.Color('#c2984b'),
    roughness: 0.38,
    metalness: 0.82,
  });
  const acHousing = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_ac_housing',
    color: new THREE.Color('#ccc4b6'),
    roughness: 0.78,
    metalness: 0.22,
  });
  const acGrille = createAcGrilleMaterial(anisotropy);
  const lanternGlow = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_lantern',
    color: new THREE.Color('#ffe5b4'),
    emissive: new THREE.Color('#ffbe5e'),
    emissiveIntensity: 0.65,
    roughness: 0.35,
    metalness: 0.05,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_utility_cable',
    color: new THREE.Color('#191a1c'),
    roughness: 0.86,
    metalness: 0.16,
  });
  const chataiMat = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_chatai_blind',
    color: new THREE.Color('#9c7b4e'),
    roughness: 0.92,
    metalness: 0.02,
  });

  const all: THREE.Material[] = [
    ashlar,
    trim,
    keystone,
    basaltPlinth,
    footpathStone,
    roofTerraceDeck,
    deepShadow,
    teakTimber,
    oliveJhilmil,
    colonialGlassDay,
    colonialGlassLit,
    shopInteriorLit,
    shopGlassFront,
    ...shutters,
    ...awnings,
    ...signMaterials,
    plaqueMat,
    clockDialMat,
    wroughtIron,
    copperPatina,
    agedBrass,
    acHousing,
    acGrille,
    lanternGlow,
    cableMat,
    chataiMat,
  ];

  return {
    all,
    honeyAshlar: ashlar,
    carvedTrimStone: trim,
    warmKeystone: keystone,
    basaltPlinth,
    footpathStone,
    roofTerraceDeck,
    deepShadow,
    teakTimber,
    oliveJhilmil,
    colonialGlassDay,
    colonialGlassLit,
    shopInteriorLit,
    shopGlassFront,
    shutters,
    awnings,
    signMaterials,
    plaqueMat,
    clockDialMat,
    wroughtIron,
    copperPatina,
    agedBrass,
    acHousing,
    acGrille,
    lanternGlow,
    cableMat,
    chataiMat,
  };
}

interface EdgeInfo {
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
  isCourtyardInner: boolean;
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

function computeConvexHullXZ(points: LocalPoint2D[]): LocalPoint2D[] {
  if (points.length <= 3) return [...points];
  const sorted = [...points].sort((a, b) => (a.x !== b.x ? a.x - b.x : a.z - b.z));
  const cross = (o: LocalPoint2D, a: LocalPoint2D, b: LocalPoint2D): number =>
    (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);

  const lower: LocalPoint2D[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: LocalPoint2D[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Classifies each edge as either an outer street/lane perimeter or an enclosed
 * inner U-courtyard notch wall by testing whether stepping outward from the edge
 * enters the 2D convex hull of the building footprint.
 */
function isInnerCourtyardEdge(
  midX: number,
  midZ: number,
  outX: number,
  outZ: number,
  convexHull: LocalPoint2D[],
): boolean {
  return pointInPolygonXZ({ x: midX + outX * 0.8, z: midZ + outZ * 0.8 }, convexHull);
}

function extractEdges(ring: LocalPoint2D[], minLen: number): EdgeInfo[] {
  const area = polygonSignedAreaXZ(ring);
  const sign = area >= 0 ? 1 : -1;
  const convexHull = computeConvexHullXZ(ring);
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
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;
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
      isCourtyardInner: isInnerCourtyardEdge(midX, midZ, outX, outZ, convexHull),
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
    const miter = Math.min(offset * 1.85, offset / cosHalf);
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
      mesh.name = `noor_bhoy_batch_${mat.name || idx}`;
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
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function createArchHoodGeometry(width: number, rise: number, depth: number): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  const rOut = width * 0.5;
  const rIn = Math.max(0.24, rOut - rise);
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
 * Finds contiguous chains (>= 3 facets) of short chamfered corner facets (`len < 4.5m`)
 * that form Noor Bhoy & Sons' signature rounded Bohri Bazaar corner drums.
 */
function findCornerFacetClusters(allEdges: EdgeInfo[]): EdgeInfo[][] {
  const clusters: EdgeInfo[][] = [];
  let current: EdgeInfo[] = [];
  for (const e of allEdges) {
    if (!e.isCourtyardInner && e.len < 4.5) {
      current.push(e);
    } else if (current.length > 0) {
      if (current.length >= 3) clusters.push(current);
      current = [];
    }
  }
  if (current.length >= 3) clusters.push(current);
  return clusters;
}

/**
 * Builds the photorealistic Noor Bhoy & Sons Building (`way/757521078`),
 * a 4-storey colonial honey-sandstone mercantile landmark in Bohri Bazaar, Saddar,
 * faithfully honoring its U-shaped courtyard footprint and dual rounded street corners.
 */
export function buildNoorBhoyBuildingSite(
  b: ProcessedBuilding,
  options: NoorBhoyBuildingBuildOptions = {},
): NoorBhoyBuildingBuildResult {
  const castShadows = options.castShadows ?? true;
  const texSize = options.textureSize ?? (castShadows ? 512 : 256);
  const anisotropy = options.anisotropy ?? (castShadows ? 8 : 4);

  const group = new THREE.Group();
  group.name = 'hero_noor_bhoy_sons';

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

  const mats = createNoorBhoyMaterials(texSize, anisotropy);
  const batcher = new StaticGeometryBatcher();

  const plinthH = 0.5;
  const floorHeights = [4.65, 3.85, 3.6, 3.45]; // Ground colonnade + 3 upper colonial storeys = 15.55m
  const bodyH = floorHeights.reduce((a, c) => a + c, 0);
  const roofY = plinthH + bodyH; // 16.05m

  // 1. Expanded Basalt/Sandstone Street Footpath Apron
  const apronRing = expandRingOutward(clean, 2.25);
  const apronGeo = createExtrudedFootprintGeometry(apronRing, 0.14, { baseY: 0.0, uvScale: 0.22 });
  if (apronGeo) {
    const apron = new THREE.Mesh(trackGeo(apronGeo), mats.footpathStone);
    apron.name = 'noor_bhoy_footpath_apron';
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
    plinth.name = 'noor_bhoy_basalt_plinth';
    plinth.receiveShadow = true;
    plinth.castShadow = castShadows;
    group.add(plinth);
  }

  // 3. Upper 3-Storey Honey Gizri Sandstone Body (Ground Floor hollowed for walkable arcade!)
  const gndH0 = floorHeights[0];
  const bodyGeo = createExtrudedFootprintGeometry(clean, bodyH - gndH0, {
    innerRings: b.innerRingsLocal,
    baseY: plinthH + gndH0,
    uvScale: 0.16,
  });
  if (bodyGeo) {
    const body = new THREE.Mesh(trackGeo(bodyGeo), mats.honeyAshlar);
    body.name = 'noor_bhoy_sandstone_body';
    body.receiveShadow = true;
    body.castShadow = castShadows;
    group.add(body);
  }

  // 3a. Walkable Hollow Ground-Floor Bohri Bazaar Arcade & Heritage Shops
  const doorSpecs = resolveNoorBhoyDoorSpecs(b);
  const doorByOrigEdge = new Map<number, NoorBhoyDoorSpec>();
  for (const ds of doorSpecs) doorByOrigEdge.set(ds.edgeIndex, ds);
  const interiorRes = buildNoorBhoyHollowInterior({
    clean,
    doors: doorSpecs,
    exteriorWallMat: mats.honeyAshlar,
    trimMat: mats.carvedTrimStone,
    plinthMat: mats.basaltPlinth,
    wroughtIronMat: mats.wroughtIron,
    agedBrassMat: mats.agedBrass,
    castShadows,
    trackGeo,
  });
  group.add(interiorRes.group);
  mats.all.push(...interiorRes.extraMaterials);

  // 3b. Surkhi-Lime Terrace Roof Deck
  const roofDeckGeo = createExtrudedFootprintGeometry(clean, 0.08, {
    innerRings: b.innerRingsLocal,
    baseY: roofY - 0.02,
    uvScale: 0.14,
  });
  if (roofDeckGeo) {
    const roofDeck = new THREE.Mesh(trackGeo(roofDeckGeo), mats.roofTerraceDeck);
    roofDeck.name = 'noor_bhoy_roof_deck';
    roofDeck.receiveShadow = true;
    roofDeck.castShadow = false;
    group.add(roofDeck);
  }

  // Reusable unit geometries
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  const balusterGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.08, 0.0),
      new THREE.Vector2(0.08, 0.12),
      new THREE.Vector2(0.04, 0.24),
      new THREE.Vector2(0.095, 0.44),
      new THREE.Vector2(0.045, 0.7),
      new THREE.Vector2(0.075, 0.8),
      new THREE.Vector2(0.075, 0.88),
    ],
    8,
  );
  const unitArchHood = createArchHoodGeometry(2.05, 0.28, 0.34);
  const unitPediment = createPedimentGeometry(1, 1, 0.44);

  const localToWorld = (edge: EdgeInfo, lx: number, ly: number, lz: number) => ({
    x: edge.midX + edge.tx * lx + edge.outX * lz,
    y: plinthH + ly,
    z: edge.midZ + edge.tz * lx + edge.outZ * lz,
  });

  const allEdges = extractEdges(clean, 0.8);
  const majorEdges = allEdges.filter((e) => e.len >= 4.5);
  const cornerClusters = findCornerFacetClusters(allEdges);

  // 4. DUAL ROUNDED CORNER PAVILIONS & CROWNING HERITAGE CUPOLAS (NW Corner + SE Bohra St Corner)
  cornerClusters.forEach((cluster, clusterIdx) => {
    // Geometric centroid of corner facets & average outward normal
    let sumX = 0;
    let sumZ = 0;
    let outX = 0;
    let outZ = 0;
    for (const ce of cluster) {
      sumX += ce.midX;
      sumZ += ce.midZ;
      outX += ce.outX;
      outZ += ce.outZ;
    }
    const cMidX = sumX / cluster.length;
    const cMidZ = sumZ / cluster.length;
    const oLen = Math.hypot(outX, outZ) || 1;
    outX /= oLen;
    outZ /= oLen;
    const cornerYaw = Math.atan2(outX, outZ);
    const isPrimaryCorner = clusterIdx === 0; // NW Frere Rd / Bohra St intersection

    // Center turret ~2.4m inward so cylindrical pavilion locks seamlessly into the rounded footprint corner
    const turretCenter = {
      x: cMidX - outX * 2.45,
      z: cMidZ - outZ * 2.45,
    };
    const turretMat = new THREE.Matrix4().compose(
      new THREE.Vector3(turretCenter.x, roofY, turretCenter.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), cornerYaw),
      new THREE.Vector3(1, 1, 1),
    );

    const drumD = isPrimaryCorner ? 4.9 : 4.2;
    const drumH = isPrimaryCorner ? 3.2 : 2.55;
    batcher.add(mats.honeyAshlar, unitCyl, turretMat, 0, drumH * 0.5, 0, 0, 0, 0, drumD, drumH, drumD, 0.18);
    batcher.add(mats.carvedTrimStone, unitCyl, turretMat, 0, drumH + 0.18, 0, 0, 0, 0, drumD + 0.55, 0.36, drumD + 0.55, 0.2);
    batcher.add(mats.agedBrass, unitCyl, turretMat, 0, 0.16, 0, 0, 0, 0, drumD + 0.3, 0.28, drumD + 0.3);

    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2;
      const rad = drumD * 0.49;
      batcher.add(mats.carvedTrimStone, unitBox, turretMat, Math.sin(a) * rad, drumH * 0.5, Math.cos(a) * rad, 0, a, 0, 0.34, drumH * 0.92, 0.32, 0.2);
      const aw = a + Math.PI / 8;
      batcher.add(mats.colonialGlassLit, unitBox, turretMat, Math.sin(aw) * (rad - 0.06), drumH * 0.5, Math.cos(aw) * (rad - 0.06), 0, aw, 0, 0.78, drumH * 0.54, 0.16);
    }

    // Heritage Clock Dial mounted on front face of primary NW corner pavilion drum
    if (isPrimaryCorner) {
      const dialGeo = trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 0.14, 16));
      dialGeo.rotateX(Math.PI * 0.5);
      const dial = new THREE.Mesh(dialGeo, mats.clockDialMat);
      dial.name = 'noor_bhoy_corner_clock';
      dial.position.set(
        turretCenter.x + outX * (drumD * 0.5 + 0.16),
        roofY + drumH * 0.56,
        turretCenter.z + outZ * (drumD * 0.5 + 0.16),
      );
      dial.rotation.y = cornerYaw;
      group.add(dial);
    }

    const domeRadius = drumD * 0.52;
    const cupolaGeo = trackGeo(new THREE.SphereGeometry(domeRadius, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));
    const cupola = new THREE.Mesh(cupolaGeo, mats.copperPatina);
    cupola.position.set(turretCenter.x, roofY + drumH + 0.34, turretCenter.z);
    cupola.name = isPrimaryCorner ? 'noor_bhoy_nw_cupola' : 'noor_bhoy_se_cupola';
    cupola.castShadow = castShadows;
    group.add(cupola);

    batcher.add(mats.carvedTrimStone, unitCyl, turretMat, 0, drumH + domeRadius + 0.45, 0, 0, 0, 0, 1.0, 0.7, 1.0, 0.25);
    batcher.add(mats.agedBrass, unitCyl, turretMat, 0, drumH + domeRadius + 1.35, 0, 0, 0, 0, 0.16, 1.45, 0.16);

    worldNightLightAnchors.push({
      x: cMidX + outX * 2.5,
      y: plinthH + 4.0,
      z: cMidZ + outZ * 2.5,
      colorHex: 0xffc870,
      maxIntensity: isPrimaryCorner ? 3.0 : 2.3,
      distance: 24,
    });

    // Articulate every rounded corner facet seamlessly across all 4 storeys!
    cluster.forEach((ce, fIdx) => {
      const cm = new THREE.Matrix4().compose(
        new THREE.Vector3(ce.midX, plinthH, ce.midZ),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ce.yaw),
        new THREE.Vector3(1, 1, 1),
      );
      const wrapW = ce.len + 0.55;
      // Basalt dado + shop cornice belt + floor stringcourses + parapet
      batcher.add(mats.basaltPlinth, unitBox, cm, 0, 0.55, 0.08, 0, 0, 0, wrapW, 1.1, 0.24, 0.2);

      let accY = 0;
      for (let f = 0; f < floorHeights.length; f++) {
        const fh = floorHeights[f];
        accY += fh;
        const proj = f === 0 ? 0.65 : f === floorHeights.length - 1 ? 0.85 : 0.44;
        batcher.add(mats.carvedTrimStone, unitBox, cm, 0, accY, proj * 0.45, 0, 0, 0, ce.len + 0.72, f === 0 ? 0.4 : 0.3, proj, 0.18);

        if (f === 0) {
          // Ground corner rounded arcade pier + illuminated doorway/arch bay
          batcher.add(mats.deepShadow, unitBox, cm, 0, fh * 0.42, 0.04, 0, 0, 0, Math.max(0.7, ce.len * 0.62), fh * 0.72, 0.12);
          batcher.add(mats.colonialGlassLit, unitBox, cm, 0, fh * 0.42, 0.11, 0, 0, 0, Math.max(0.65, ce.len * 0.56), fh * 0.68, 0.06);
          batcher.add(mats.carvedTrimStone, unitBox, cm, -ce.len * 0.48, fh * 0.5, 0.14, 0, 0, 0, 0.38, fh, 0.28, 0.2);
          batcher.add(mats.carvedTrimStone, unitBox, cm, ce.len * 0.48, fh * 0.5, 0.14, 0, 0, 0, 0.38, fh, 0.28, 0.2);
        } else {
          // Curved corner balcony slab + cast-iron railing + arched upper window on floor 1-3
          const yBot = accY - fh;
          batcher.add(mats.carvedTrimStone, unitBox, cm, 0, yBot + 0.08, 0.56, 0, 0, 0, ce.len + 0.6, 0.18, 0.92, 0.2);
          batcher.add(mats.wroughtIron, unitBox, cm, 0, yBot + 0.98, 0.92, 0, 0, 0, ce.len + 0.4, 0.06, 0.06);
          batcher.add(mats.wroughtIron, unitBox, cm, 0, yBot + 0.52, 0.92, 0, 0, 0, ce.len * 0.25, 0.74, 0.04);
          for (const px of [-ce.len * 0.34, 0, ce.len * 0.34]) {
            batcher.add(mats.wroughtIron, unitBox, cm, px, yBot + 0.54, 0.92, 0, 0, 0, 0.04, 0.84, 0.04);
          }
          const winW = Math.min(0.82, ce.len * 0.58);
          const isLit = (f + fIdx + clusterIdx) % 3 === 0;
          batcher.add(mats.deepShadow, unitBox, cm, 0, yBot + fh * 0.56, 0.06, 0, 0, 0, winW + 0.12, fh * 0.54, 0.08);
          batcher.add(isLit ? mats.colonialGlassLit : mats.colonialGlassDay, unitBox, cm, 0, yBot + fh * 0.56, 0.13, 0, 0, 0, winW, fh * 0.5, 0.06);
          batcher.add(mats.warmKeystone, unitBox, cm, 0, yBot + fh * 0.84, 0.18, 0, 0, 0, winW + 0.24, 0.18, 0.2, 0.2);
        }
      }
      batcher.add(mats.honeyAshlar, unitBox, cm, 0, bodyH + 0.58, -0.05, 0, 0, 0, wrapW, 1.16, 0.36, 0.16);
      batcher.add(mats.carvedTrimStone, unitBox, cm, 0, bodyH + 1.22, -0.05, 0, 0, 0, wrapW + 0.15, 0.18, 0.44, 0.2);
    });
  });

  // 5. PER-EDGE ARTICULATION (Street-Facing Colonial Colonnades + Upper Verandahs vs Inner Courtyard Walls)
  let primaryFrereIdx = -1;
  let primaryBohraIdx = -1;
  majorEdges.forEach((e, idx) => {
    if (e.isCourtyardInner) return;
    if (e.len >= 30 && primaryBohraIdx < 0) primaryBohraIdx = idx;
    else if (e.len >= 24 && primaryFrereIdx < 0) primaryFrereIdx = idx;
  });

  majorEdges.forEach((edge, edgeIdx) => {
    const em = new THREE.Matrix4().compose(
      new THREE.Vector3(edge.midX, plinthH, edge.midZ),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), edge.yaw),
      new THREE.Vector3(1, 1, 1),
    );
    const isStreetFront = !edge.isCourtyardInner;
    const isGrandFront = edgeIdx === primaryBohraIdx || edgeIdx === primaryFrereIdx;
    const spanW = Math.max(2.8, edge.len - 0.75);
    const bayStep = isStreetFront ? 4.25 : 4.6;
    const bayCount = Math.max(2, Math.round(spanW / bayStep));
    const bayW = spanW / bayCount;

    // 5a. Rusticated Sandstone Quoins at corner ends
    const quoinRows = 14;
    for (let q = 0; q < quoinRows; q++) {
      const qy = (q + 0.5) * (bodyH / quoinRows);
      const qw = q % 2 === 0 ? 0.62 : 0.44;
      for (const side of [-1, 1]) {
        batcher.add(
          mats.carvedTrimStone,
          unitBox,
          em,
          side * (edge.len * 0.5 - qw * 0.42),
          qy,
          0.14,
          0,
          0,
          0,
          qw,
          bodyH / quoinRows - 0.08,
          0.3,
          0.2,
        );
      }
    }

    // 5b. Continuous Horizontal Belt Cornices + Dentil Main Cornice
    let accY = 0;
    for (let f = 0; f < floorHeights.length; f++) {
      accY += floorHeights[f];
      const proj = f === 0 ? 0.68 : f === floorHeights.length - 1 ? 0.9 : 0.44;
      const thick = f === 0 ? 0.42 : f === floorHeights.length - 1 ? 0.46 : 0.28;
      batcher.add(mats.carvedTrimStone, unitBox, em, 0, accY, proj * 0.44, 0, 0, 0, edge.len + proj * 0.85, thick, proj, 0.18);

      if (isStreetFront && f === floorHeights.length - 1) {
        const dentils = Math.max(6, Math.round(edge.len / 0.72));
        for (let di = 0; di <= dentils; di++) {
          const dx = -edge.len * 0.48 + (di / dentils) * (edge.len * 0.96);
          batcher.add(mats.carvedTrimStone, unitBox, em, dx, accY - 0.28, 0.26, 0, 0, 0, 0.18, 0.22, 0.26, 0.22);
        }
      }
    }

    // 5c. Rooftop Balustrade Parapet + Urn Finials along street facades
    if (isStreetFront) {
      const paraDivs = Math.max(3, Math.round(edge.len / 3.8));
      const pSpan = edge.len / paraDivs;
      for (let pi = 0; pi <= paraDivs; pi++) {
        const px = -edge.len * 0.5 + pi * pSpan;
        batcher.add(mats.carvedTrimStone, unitBox, em, px, bodyH + 0.66, -0.06, 0, 0, 0, 0.44, 1.24, 0.42, 0.2);
        batcher.add(mats.carvedTrimStone, unitBox, em, px, bodyH + 1.38, -0.06, 0, 0, 0, 0.54, 0.18, 0.52, 0.2);
        if (pi % 2 === 0) {
          batcher.add(mats.warmKeystone, unitCyl, em, px, bodyH + 1.66, -0.06, 0, 0, 0, 0.28, 0.38, 0.28);
        }
      }
      for (let pi = 0; pi < paraDivs; pi++) {
        const px = -edge.len * 0.5 + (pi + 0.5) * pSpan;
        batcher.add(mats.honeyAshlar, unitBox, em, px, bodyH + 0.16, -0.06, 0, 0, 0, pSpan - 0.38, 0.24, 0.3, 0.18);
        batcher.add(mats.carvedTrimStone, unitBox, em, px, bodyH + 1.12, -0.06, 0, 0, 0, pSpan - 0.34, 0.16, 0.34, 0.2);
        const balCount = Math.max(3, Math.floor((pSpan - 0.5) / 0.42));
        for (let bi = 0; bi < balCount; bi++) {
          const bx = px - (pSpan - 0.72) * 0.5 + ((bi + 0.5) / balCount) * (pSpan - 0.72);
          batcher.add(mats.carvedTrimStone, balusterGeo, em, bx, bodyH + 0.26, -0.06, 0, 0, 0, 1, 0.9, 1, 0.24);
        }
      }

      // Classical Triangular Heritage Pediment Tablet on Primary Grand Facade
      if (edgeIdx === primaryBohraIdx || edgeIdx === primaryFrereIdx) {
        const pedW = Math.min(12.2, edge.len * 0.38);
        const pedH = 2.65;
        batcher.add(mats.carvedTrimStone, unitBox, em, 0, bodyH + 0.72, 0.1, 0, 0, 0, pedW + 0.48, 1.48, 0.46, 0.18);
        batcher.add(mats.warmKeystone, unitBox, em, 0, bodyH + 1.44, 0.12, 0, 0, 0, pedW + 0.85, 0.22, 0.56, 0.18);
        batcher.add(mats.honeyAshlar, unitPediment, em, 0, bodyH + 1.54, 0.12, 0, 0, 0, pedW, pedH, 0.92, 0.18);

        if (edgeIdx === primaryBohraIdx || edgeIdx === primaryFrereIdx) {
          const plaqueGeo = trackGeo(new THREE.BoxGeometry(pedW * 0.82, 1.15, 0.14));
          const plaque = new THREE.Mesh(plaqueGeo, mats.plaqueMat);
          const pq = localToWorld(edge, 0, bodyH + 0.72, 0.34);
          plaque.position.set(pq.x, pq.y, pq.z);
          plaque.rotation.y = edge.yaw;
          plaque.name =
            edgeIdx === primaryBohraIdx ? 'noor_bhoy_heritage_plaque' : 'noor_bhoy_heritage_plaque_frere';
          group.add(plaque);
        }
      }
    } else {
      // Clean solid coping parapet on inner courtyard walls
      batcher.add(mats.honeyAshlar, unitBox, em, 0, bodyH + 0.52, -0.05, 0, 0, 0, edge.len + 0.2, 1.04, 0.32, 0.16);
      batcher.add(mats.carvedTrimStone, unitBox, em, 0, bodyH + 1.08, -0.05, 0, 0, 0, edge.len + 0.3, 0.14, 0.4, 0.2);
    }

    // ---- 5d. GROUND FLOOR INTERACTIVE BOHRI BAZAAR SHOPS (OUTER STREET EDGES ONLY) ----
    const gndH = floorHeights[0];
    if (isStreetFront) {
      const archWallGeo = createPointedArchArcadeWallGeometry(spanW, gndH - 0.14, 0.44, bayCount, {
        archWidthRatio: 0.66,
        archSpringY: 2.25,
        archApexY: 3.62,
        uvScale: 0.16,
      });
      if (archWallGeo) {
        batcher.add(mats.honeyAshlar, archWallGeo, em, 0, 0, 0.42, 0, 0, 0, 1, 1, 1, 0);
        archWallGeo.dispose();
      }
      const edgeDoor = doorByOrigEdge.get(edge.idx);
      const doorBayIdx = edgeDoor ? Math.floor(bayCount * 0.5) : -1;
      if (!edgeDoor) {
        batcher.add(mats.deepShadow, unitBox, em, 0, gndH * 0.44, 0.04, 0, 0, 0, spanW, gndH * 0.84, 0.12);
      }

      for (let bIdx = 0; bIdx < bayCount; bIdx++) {
        const bx = -spanW * 0.5 + (bIdx + 0.5) * bayW;
        const specIdx = (bIdx + edgeIdx * 3) % NOOR_BHOY_SHOP_CATALOG.length;
        const spec = NOOR_BHOY_SHOP_CATALOG[specIdx];
        const bayInnerW = Math.max(1.45, bayW - 0.65);

        batcher.add(mats.carvedTrimStone, unitBox, em, bx, 3.58, 0.62, 0, 0, 0, 0.34, 0.38, 0.22, 0.2);
        batcher.add(mats.warmKeystone, unitBox, em, bx, 3.62, 0.66, 0, 0, 0, 0.24, 0.3, 0.2, 0.22);

        if (bIdx === doorBayIdx) {
          // Open entrance portal bay — leaves clear headroom for the walkable double teak doors
          continue;
        }

        const statusSeed = (bIdx * 5 + edgeIdx * 9) % 10;
        const status: 'open' | 'half_open' | 'closed' =
          statusSeed < 5 ? 'open' : statusSeed < 8 ? 'half_open' : 'closed';

        const worldCenter = localToWorld(edge, bx, gndH * 0.42, 0.44);
        const shopMeta: InteractiveShopMetadata = {
          id: `noor_bhoy_shop_${edgeIdx}_${bIdx}`,
          name: spec.name,
          category: spec.category,
          phone: spec.phone,
          status,
          floor: 0,
          facadeIndex: edgeIdx,
          bayIndex: bIdx,
          widthMeters: Number(bayInnerW.toFixed(2)),
          worldCenter: {
            x: Number(worldCenter.x.toFixed(2)),
            y: Number(worldCenter.y.toFixed(2)),
            z: Number(worldCenter.z.toFixed(2)),
          },
          facingYaw: Number(edge.yaw.toFixed(4)),
          description: spec.description,
        };
        interactiveShops.push(shopMeta);

        const shopH = gndH - 1.15;
        const shutterMat = mats.shutters[(bIdx + edgeIdx) % mats.shutters.length];
        const shopGroup = new THREE.Group();
        shopGroup.name = shopMeta.id;
        shopGroup.position.set(worldCenter.x, plinthH, worldCenter.z);
        shopGroup.rotation.y = edge.yaw;
        shopGroup.userData.interactiveShop = shopMeta;
        group.add(shopGroup);

        if (status === 'open') {
          const interiorGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH, 0.14));
          const interiorMesh = new THREE.Mesh(interiorGeo, mats.shopInteriorLit);
          interiorMesh.position.set(0, shopH * 0.5, -0.26);
          interiorMesh.name = `${shopMeta.id}_interior`;
          interiorMesh.userData.interactiveShop = shopMeta;
          shopGroup.add(interiorMesh);

          const glassGeo = trackGeo(new THREE.BoxGeometry(bayInnerW - 0.14, shopH - 0.18, 0.05));
          const glassMesh = new THREE.Mesh(glassGeo, mats.shopGlassFront);
          glassMesh.position.set(0, shopH * 0.5, -0.06);
          glassMesh.name = `${shopMeta.id}_glass`;
          glassMesh.userData.interactiveShop = shopMeta;
          shopGroup.add(glassMesh);

          batcher.add(shutterMat, unitBox, em, bx, shopH + 0.08, 0.36, 0, 0, 0, bayInnerW + 0.06, 0.28, 0.26);
          batcher.add(mats.teakTimber, unitBox, em, bx, shopH * 0.5, 0.42, 0, 0, 0, 0.1, shopH, 0.1);
        } else if (status === 'half_open') {
          const openH = shopH * 0.48;
          const interiorGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, openH, 0.14));
          const interiorMesh = new THREE.Mesh(interiorGeo, mats.shopInteriorLit);
          interiorMesh.position.set(0, openH * 0.5, -0.26);
          interiorMesh.name = `${shopMeta.id}_interior`;
          interiorMesh.userData.interactiveShop = shopMeta;
          shopGroup.add(interiorMesh);

          const shutterGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH - openH, 0.08));
          const shutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
          shutterMesh.position.set(0, openH + (shopH - openH) * 0.5, -0.08);
          shutterMesh.name = `${shopMeta.id}_shutter`;
          shutterMesh.userData.interactiveShop = shopMeta;
          shopGroup.add(shutterMesh);
        } else {
          const shutterGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH, 0.08));
          const shutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
          shutterMesh.position.set(0, shopH * 0.5, -0.08);
          shutterMesh.name = `${shopMeta.id}_shutter`;
          shutterMesh.userData.interactiveShop = shopMeta;
          shopGroup.add(shutterMesh);
        }

        // Heritage painted signboard cleanly seated on front arcade architrave below belt cornice
        const signH = 0.58;
        const signGeo = trackGeo(new THREE.BoxGeometry(bayW * 0.88, signH, 0.14));
        const signMesh = new THREE.Mesh(signGeo, mats.signMaterials[specIdx]);
        signMesh.position.set(0, gndH - 0.54, 0.34);
        signMesh.name = `${shopMeta.id}_sign`;
        signMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(signMesh);

        // Canvas bazaar awning under signboard
        if (isGrandFront && (status !== 'closed' || bIdx % 2 === 0)) {
          const awnMat = mats.awnings[(bIdx + edgeIdx) % mats.awnings.length];
          batcher.add(awnMat, unitBox, em, bx, 2.84, 1.15, 0.24, 0, 0, bayW * 0.82, 0.08, 1.28);
          batcher.add(awnMat, unitBox, em, bx, 2.57, 1.76, 0, 0, 0, bayW * 0.82, 0.22, 0.05);
        }

        if (status === 'open') {
          batcher.add(mats.lanternGlow, unitBox, em, bx, gndH - 0.86, 0.78, 0, 0, 0, 0.44, 0.05, 0.09);
        }

        if (isGrandFront && bIdx % 3 === 1) {
          const anchor = localToWorld(edge, bx, 3.6, 2.4);
          worldNightLightAnchors.push({
            x: anchor.x,
            y: anchor.y,
            z: anchor.z,
            colorHex: 0xffc66e,
            maxIntensity: 2.2,
            distance: 22,
          });
        }
      }

      for (let bIdx = 0; bIdx <= bayCount; bIdx++) {
        const px = -spanW * 0.5 + bIdx * bayW;
        batcher.add(mats.basaltPlinth, unitBox, em, px, gndH * 0.25, 0.58, 0, 0, 0, 0.52, gndH * 0.5, 0.34, 0.2);
        batcher.add(mats.carvedTrimStone, unitBox, em, px, gndH * 0.72, 0.58, 0, 0, 0, 0.48, gndH * 0.44, 0.3, 0.2);
      }

      // Utility wires cleanly tucked at bottom of 1st floor cornice overhang (above signboards)
      if (isGrandFront) {
        const segs = 9;
        const segW = (edge.len * 0.88) / segs;
        for (let si = 0; si < segs; si++) {
          const t0 = si / segs;
          const t1 = (si + 1) / segs;
          const x0 = -edge.len * 0.44 + t0 * edge.len * 0.88;
          const x1 = -edge.len * 0.44 + t1 * edge.len * 0.88;
          const sag0 = Math.sin(t0 * Math.PI * 2) ** 2 * 0.14;
          const sag1 = Math.sin(t1 * Math.PI * 2) ** 2 * 0.14;
          const slope = Math.atan2(-(sag1 - sag0), x1 - x0);
          batcher.add(mats.cableMat, unitCyl, em, (x0 + x1) * 0.5, gndH + 0.18 - (sag0 + sag1) * 0.5, 1.32, 0, 0, slope + Math.PI * 0.5, 0.044, segW * 1.04, 0.044);
        }
      }
    } else {
      // Courtyard ground floor: plain arched sandstone doors & service bays (no protruding awnings)
      for (let bIdx = 0; bIdx < bayCount; bIdx++) {
        const bx = -spanW * 0.5 + (bIdx + 0.5) * bayW;
        batcher.add(mats.deepShadow, unitBox, em, bx, gndH * 0.4, 0.04, 0, 0, 0, Math.min(1.6, bayW * 0.55), gndH * 0.72, 0.08);
        batcher.add(mats.teakTimber, unitBox, em, bx, gndH * 0.4, 0.1, 0, 0, 0, Math.min(1.45, bayW * 0.5), gndH * 0.68, 0.06);
      }
    }

    // ---- 5e. UPPER STOREY COLONIAL VERANDAHS, LOUVERED JHILMIL SHUTTERS & STONE PILASTERS ----
    for (let f = 1; f < floorHeights.length; f++) {
      const yBottom = floorHeights.slice(0, f).reduce((a, c) => a + c, 0);
      const fh = floorHeights[f];

      if (isStreetFront) {
        for (let bIdx = 0; bIdx <= bayCount; bIdx++) {
          const px = -spanW * 0.5 + bIdx * bayW;
          batcher.add(mats.carvedTrimStone, unitBox, em, px, yBottom + fh * 0.5, 0.16, 0, 0, 0, 0.44, fh, 0.3, 0.2);
          batcher.add(mats.warmKeystone, unitBox, em, px, yBottom + fh - 0.18, 0.2, 0, 0, 0, 0.56, 0.24, 0.36, 0.2);
        }
      }

      for (let bIdx = 0; bIdx < bayCount; bIdx++) {
        const bx = -spanW * 0.5 + (bIdx + 0.5) * bayW;
        const winW = Math.min(2.1, bayW * 0.56);
        const winH = fh * 0.56;
        const winMidY = yBottom + fh * 0.52;

        batcher.add(mats.deepShadow, unitBox, em, bx, winMidY, 0.06, 0, 0, 0, winW + 0.18, winH + 0.12, 0.08);
        const isLit = (f + bIdx + edgeIdx) % 3 === 0;
        batcher.add(isLit ? mats.colonialGlassLit : mats.colonialGlassDay, unitBox, em, bx, winMidY, 0.12, 0, 0, 0, winW, winH, 0.06);

        if (isStreetFront) {
          // Carved sandstone window hood / architrave + flanking olive jhilmil shutters
          if (f === 1 || f === 3) {
            batcher.add(mats.carvedTrimStone, unitArchHood, em, bx, winMidY + winH * 0.34, 0.2, 0, 0, 0, winW / 2.0, 1, 1, 0.2);
            batcher.add(mats.warmKeystone, unitBox, em, bx, winMidY + winH * 0.5 + 0.22, 0.24, 0, 0, 0, 0.24, 0.34, 0.26, 0.22);
          } else {
            batcher.add(mats.carvedTrimStone, unitPediment, em, bx, winMidY + winH * 0.5 + 0.06, 0.22, 0, 0, 0, winW + 0.38, 0.52, 0.58, 0.2);
          }
          batcher.add(mats.carvedTrimStone, unitBox, em, bx, yBottom + fh * 0.22, 0.2, 0, 0, 0, winW + 0.44, 0.18, 0.36, 0.2);

          for (const side of [-1, 1]) {
            batcher.add(mats.oliveJhilmil, unitBox, em, bx + side * (winW * 0.5 + 0.26), winMidY, 0.18, 0, 0, 0, 0.44, winH - 0.06, 0.1);
          }

          // Projected colonial wrought-iron & stone bracket verandah balconies on Grand Front bays
          const hasBalcony =
            (isGrandFront && f === 1) ||
            (isGrandFront && f === 2 && bIdx % 2 === 0);
          if (hasBalcony) {
            const balW = bayW - 0.48;
            const balD = f === 1 ? 1.15 : 0.92;
            const balZ = balD * 0.5 + 0.08;
            batcher.add(mats.carvedTrimStone, unitBox, em, bx, yBottom + 0.09, balZ, 0, 0, 0, balW, 0.18, balD, 0.2);
            for (const cSide of [-0.36, 0, 0.36]) {
              batcher.add(mats.warmKeystone, unitBox, em, bx + balW * cSide, yBottom - 0.18, balD * 0.42, 0.32, 0, 0, 0.2, 0.38, 0.65, 0.22);
            }
            const railZ = balD + 0.04;
            batcher.add(mats.wroughtIron, unitBox, em, bx, yBottom + 1.02, railZ, 0, 0, 0, balW, 0.06, 0.06);
            batcher.add(mats.wroughtIron, unitBox, em, bx, yBottom + 0.26, railZ, 0, 0, 0, balW, 0.05, 0.05);
            const pickets = Math.max(4, Math.floor(balW / 0.26));
            for (let pk = 0; pk <= pickets; pk++) {
              const px = bx - balW * 0.48 + (pk / pickets) * (balW * 0.96);
              batcher.add(mats.wroughtIron, unitBox, em, px, yBottom + 0.62, railZ, 0, 0, 0, 0.04, 0.82, 0.04);
            }
            for (const side of [-1, 1]) {
              batcher.add(mats.wroughtIron, unitBox, em, bx + side * (balW * 0.5 - 0.03), yBottom + 0.62, balZ, 0, 0, 0, 0.05, 0.82, balD);
            }
            // Occasional rolled bamboo chatai shade beneath 2nd-floor balcony lintel
            if (f === 2 && bIdx % 4 === 0) {
              batcher.add(mats.chataiMat, unitBox, em, bx, yBottom + fh - 0.52, balZ * 0.85, 0, 0, 0, balW * 0.82, 0.55, 0.06);
            }
          } else if ((f * 5 + bIdx + edgeIdx) % 4 === 1) {
            // Split-AC condenser with fan grille neatly perched under non-balcony sills
            const acX = bx + (bIdx % 2 === 0 ? 1 : -1) * Math.min(1.1, bayW * 0.28);
            const acY = yBottom + 0.72;
            const acZ = 0.26;
            batcher.add(mats.acHousing, unitBox, em, acX, acY, acZ, 0, 0, 0, 0.82, 0.54, 0.38);
            batcher.add(mats.acGrille, unitPlane, em, acX, acY, acZ + 0.195, 0, 0, 0, 0.78, 0.5, 1);
            for (const bs of [-0.26, 0.26]) {
              batcher.add(mats.wroughtIron, unitBox, em, acX + bs, acY - 0.3, acZ - 0.02, 0, 0, 0, 0.05, 0.04, 0.42);
            }
          }
        }
      }
    }
  });

  // 6. ROOFTOP MUMTY, STONE WATER TANK & VENT CHIMNEYS STRICTLY INSIDE WING POLYGON
  const eastWingCore: LocalPoint2D[] = [
    { x: -65.87, z: 91.57 },
    { x: -51.8, z: 121.38 },
    { x: -65.6, z: 126.75 },
    { x: -79.45, z: 98.52 },
  ];
  const findSafeRoofCenter = (w: number, d: number): { x: number; z: number; yaw: number } => {
    const frame = computeOrientedFrameFromFootprint(eastWingCore);
    const minMargin = Math.hypot(w, d) * 0.42 + 0.8;
    const candidates: Array<{ x: number; z: number }> = [
      { x: frame.centerX, z: frame.centerZ },
      { x: -64.8, z: 109.2 },
    ];
    for (let u = -0.25; u <= 0.25; u += 0.12) {
      for (let v = -0.25; v <= 0.25; v += 0.12) {
        candidates.push({
          x: frame.centerX + Math.cos(frame.yawRadians) * (u * frame.widthU) - Math.sin(frame.yawRadians) * (v * frame.depthV),
          z: frame.centerZ + Math.sin(frame.yawRadians) * (u * frame.widthU) + Math.cos(frame.yawRadians) * (v * frame.depthV),
        });
      }
    }
    for (const pt of candidates) {
      if (pointInPolygonXZ(pt, clean) && pointToRingDist(pt, clean) >= minMargin) {
        return { x: pt.x, z: pt.z, yaw: frame.yawRadians };
      }
    }
    return { x: -64.8, z: 109.2, yaw: frame.yawRadians };
  };

  const mW = 6.2;
  const mD = 4.6;
  const mH = 2.95;
  const mumtyPos = findSafeRoofCenter(mW, mD);
  const roofMat = new THREE.Matrix4().compose(
    new THREE.Vector3(mumtyPos.x, roofY, mumtyPos.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), mumtyPos.yaw),
    new THREE.Vector3(1, 1, 1),
  );

  const mumtyGeo = trackGeo(new THREE.BoxGeometry(mW, mH, mD));
  const mumtyMesh = new THREE.Mesh(mumtyGeo, mats.honeyAshlar);
  mumtyMesh.name = 'noor_bhoy_rooftop_mumty';
  mumtyMesh.position.set(mumtyPos.x, roofY + mH * 0.5, mumtyPos.z);
  mumtyMesh.rotation.y = mumtyPos.yaw;
  mumtyMesh.castShadow = castShadows;
  mumtyMesh.receiveShadow = true;
  group.add(mumtyMesh);

  batcher.add(mats.carvedTrimStone, unitBox, roofMat, 0, mH + 0.14, 0, 0, 0, 0, mW + 0.45, 0.28, mD + 0.45, 0.18);
  batcher.add(mats.teakTimber, unitBox, roofMat, 0, 1.05, mD * 0.5 + 0.05, 0, 0, 0, 1.15, 2.1, 0.1);
  // Masonry overhead water tank atop mumty
  batcher.add(mats.carvedTrimStone, unitBox, roofMat, -mW * 0.22, mH + 1.15, 0, 0, 0, 0, 2.6, 1.8, 2.3, 0.2);
  batcher.add(mats.basaltPlinth, unitBox, roofMat, -mW * 0.22, mH + 2.15, 0, 0, 0, 0, 2.8, 0.18, 2.5, 0.2);
  // Chimney / ventilation stack + radio aerial
  batcher.add(mats.honeyAshlar, unitBox, roofMat, mW * 0.25, mH + 0.95, -0.4, 0, 0, 0, 0.72, 1.65, 0.72, 0.2);
  batcher.add(mats.wroughtIron, unitCyl, roofMat, mW * 0.25, mH + 2.9, 0.5, 0, 0, 0, 0.08, 3.2, 0.08);

  unitBox.dispose();
  unitPlane.dispose();
  unitCyl.dispose();
  balusterGeo.dispose();
  unitArchHood.dispose();
  unitPediment.dispose();

  const castSet = new Set<THREE.Material>([
    mats.honeyAshlar,
    mats.carvedTrimStone,
    mats.warmKeystone,
    mats.basaltPlinth,
  ]);
  batcher.flush(group, trackGeo, castSet, castShadows);

  const setNightFactor = (rawNight: number): void => {
    const n = Math.max(0, Math.min(1, rawNight));
    mats.shopInteriorLit.emissiveIntensity = 0.24 + n * 1.15;
    mats.colonialGlassLit.emissiveIntensity = 0.12 + n * 1.02;
    mats.lanternGlow.emissiveIntensity = 0.22 + n * 1.48;
    mats.plaqueMat.emissiveIntensity = 0.12 + n * 0.72;
    mats.clockDialMat.emissiveIntensity = 0.18 + n * 0.88;
    for (const sm of mats.signMaterials) {
      sm.emissiveIntensity = 0.05 + n * 0.58;
    }
  };

  return {
    group,
    geometries,
    extraMaterials: mats.all,
    setNightFactor,
    worldNightLightAnchors,
    interactiveShops,
    interactiveRig: interiorRes.rig,
  };
}
