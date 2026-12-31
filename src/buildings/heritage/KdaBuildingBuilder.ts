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
import { resolveKdaDoorSpecs, type KdaDoorSpec } from './kdaDoors';
import {
  buildKdaHollowInterior,
  type KdaInteractiveRig,
} from './KdaInteriorBuilder';

export interface KdaBuildingBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  setNightFactor: (nightFactor: number) => void;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveShops: InteractiveShopMetadata[];
  interactiveRig?: KdaInteractiveRig;
}

export interface KdaBuildingBuildOptions {
  castShadows?: boolean;
  textureSize?: number;
  anisotropy?: number;
}

interface KdaShopSpec {
  name: string;
  category: string;
  phone: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
  subHex: string;
  description: string;
}

const KDA_SHOP_CATALOG: readonly KdaShopSpec[] = [
  {
    name: 'KDA ESTATE & REVENUE',
    category: 'civic_office',
    phone: '021-32740112',
    bgHex: '#1d3848',
    borderHex: '#d7b56b',
    textHex: '#f8f4e8',
    subHex: '#c8dce8',
    description: 'Municipal lease registry desk, stamp paper counter, and Saddar block records.',
  },
  {
    name: 'AL-KARAM CLOTH HOUSE',
    category: 'textiles',
    phone: '021-32742318',
    bgHex: '#5a1e24',
    borderHex: '#e2bd6c',
    textHex: '#fff5e4',
    subHex: '#f2d08c',
    description: 'Wholesale cotton poplin, Swiss voile, boski rolls, and embroidered bridal yardage.',
  },
  {
    name: 'SOMERSET SUITING & TAILORS',
    category: 'tailoring',
    phone: '021-32745109',
    bgHex: '#23362a',
    borderHex: '#d5b05e',
    textHex: '#f7f2e2',
    subHex: '#cde2bb',
    description: 'Bespoke sherwanis, wool suiting bolts, linen waistcoats, and master tailoring.',
  },
  {
    name: 'BOHRI ZARI & BANARSI MART',
    category: 'haberdashery',
    phone: '021-32746920',
    bgHex: '#432046',
    borderHex: '#e4be66',
    textHex: '#fbf2e6',
    subHex: '#e5c4ec',
    description: 'Kamdani Borders, gota trims, sequined dupattas, and brocade ribbons.',
  },
  {
    name: 'AGIARY CURTAIN & DRAPES',
    category: 'furnishings',
    phone: '021-32743844',
    bgHex: '#5b3719',
    borderHex: '#deb564',
    textHex: '#fff4df',
    subHex: '#f0cf88',
    description: 'Jacquard drapery, velvet cushion fabrics, brass curtain rods, and chick blinds.',
  },
  {
    name: 'MEHRAN CARPET & RUG CO.',
    category: 'carpets',
    phone: '021-32747752',
    bgHex: '#3c2118',
    borderHex: '#dcaf57',
    textHex: '#fcf1dd',
    subHex: '#ebcb86',
    description: 'Hand-knotted Mori Bokhara runners, wool dhurries, and Sindh kilim weaves.',
  },
  {
    name: 'KARACHI DRAFTING & PRINTS',
    category: 'stationery',
    phone: '021-32741905',
    bgHex: '#273042',
    borderHex: '#d2ae62',
    textHex: '#f4f0e4',
    subHex: '#bfd1e8',
    description: 'Architectural blueprints, ammonia copies, surveying ledgers, and technical pens.',
  },
  {
    name: 'HASHMI COTTON & LAWN',
    category: 'textiles',
    phone: '021-32748431',
    bgHex: '#1f4437',
    borderHex: '#e2bd6a',
    textHex: '#faf4e1',
    subHex: '#d4e8c7',
    description: 'Printed Karachi lawn bales, crisp white malmal, dyed muslin, and wholesale than.',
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
 * Generates weathered Buff-Limestone & Transitional Colonial Plaster Ashlar
 * characteristic of Saddar's KDA / KIT mid-century commercial courtyard buildings.
 */
function createBuffLimestoneAshlarMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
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

      const mortar = rv < 0.06 || rv > 0.96 || ru < 0.045 || ru > 0.965;
      const bevelDist = Math.min(rv, 1 - rv, ru, 1 - ru);
      const bevel = Math.min(1, Math.max(0, (bevelDist - 0.04) / 0.1));

      const blockSeed = hash2D(col, row, 16, 701);
      const grain = fbmTileable(u, v, 10, 743);
      const fossil = tileableNoise(u, v, 36, 797);
      const weather = Math.max(0, 1 - Math.abs(v - 0.5) * 1.1) * 0.11 + (1 - fbmTileable(u, v, 4, 829)) * 0.14;

      const tint = (blockSeed - 0.5) * 18 + (grain - 0.5) * 15 + (fossil - 0.5) * 9 - weather * 26;
      let r = 204 + tint;
      let g = 186 + tint * 0.92;
      let b = 152 + tint * 0.78;
      let h = 0.52 + (grain - 0.5) * 0.22 + (fossil - 0.5) * 0.14 + bevel * 0.22;
      let rvByte = clampByte((0.82 + (1 - grain) * 0.12) * 255);
      let aoVal = 0.92 - weather * 0.22;

      if (mortar) {
        r = 146 + (grain - 0.5) * 12;
        g = 132 + (grain - 0.5) * 10;
        b = 110 + (grain - 0.5) * 8;
        h = 0.14;
        rvByte = 242;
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

  return new THREE.MeshStandardMaterial({
    name: 'kda_buff_limestone',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(albedo, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 3.4, anisotropy),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: makeDataTex(rough, size, size, false, anisotropy),
    roughness: 0.9,
    aoMap: makeDataTex(ao, size, size, false, anisotropy),
    aoMapIntensity: 0.56,
    metalness: 0.03,
  });
}

function createCarvedOchreTrimMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const band = Math.sin(v * Math.PI * 8) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const g = fbmTileable(u, v, 8, 911);
      const val = (g - 0.5) * 18 + (band - 0.5) * 10;
      const p = (y * size + x) * 4;
      data[p] = clampByte(198 + val);
      data[p + 1] = clampByte(156 + val * 0.85);
      data[p + 2] = clampByte(102 + val * 0.65);
      data[p + 3] = 255;
      height[y * size + x] = 0.5 + (g - 0.5) * 0.25 + band * 0.2;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_ochre_trim',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.4, anisotropy),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.82,
    metalness: 0.04,
  });
}

function createCourtyardPlasterMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const seam = (v * 6) % 1 < 0.04 ? 18 : 0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const g = fbmTileable(u, v, 10, 1013);
      const tint = (g - 0.5) * 20 - seam;
      const p = (y * size + x) * 4;
      data[p] = clampByte(212 + tint);
      data[p + 1] = clampByte(202 + tint * 0.95);
      data[p + 2] = clampByte(181 + tint * 0.88);
      data[p + 3] = 255;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_courtyard_plaster',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    roughness: 0.92,
    metalness: 0.02,
  });
}

function createDarkBasaltPlinthMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmTileable(u, v, 6, 1117);
      const seam = Math.abs(((u * 4) % 1) - 0.5) > 0.49 || Math.abs(((v * 3) % 1) - 0.5) > 0.488 ? 1 : 0;
      const val = 66 + (n - 0.5) * 22 - seam * 20;
      const p = (y * size + x) * 4;
      data[p] = clampByte(val + 4);
      data[p + 1] = clampByte(val + 2);
      data[p + 2] = clampByte(val - 2);
      data[p + 3] = 255;
      height[y * size + x] = 0.5 + (n - 0.5) * 0.28 - seam * 0.38;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_basalt_plinth',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.8, anisotropy),
    roughness: 0.88,
    metalness: 0.05,
  });
}

function createTerracottaTrimMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * 6);
    const rv = (v * 6) % 1;
    const off = (row % 2) * 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const ru = (u * 6 + off) % 1;
      const seam = rv < 0.07 || ru < 0.05 ? 1 : 0;
      const n = fbmTileable(u, v, 8, 1213);
      const val = (n - 0.5) * 22 - seam * 28;
      const p = (y * size + x) * 4;
      data[p] = clampByte(142 + val);
      data[p + 1] = clampByte(72 + val * 0.6);
      data[p + 2] = clampByte(52 + val * 0.45);
      data[p + 3] = 255;
      height[y * size + x] = seam ? 0.16 : 0.62 + (n - 0.5) * 0.2;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_terracotta_trim',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 3.0, anisotropy),
    roughness: 0.78,
    metalness: 0.04,
  });
}

function createFootpathStoneMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const seam = (u * 6) % 1 < 0.06 || (v * 6) % 1 < 0.06 ? 18 : 0;
      const n = fbmTileable(u, v, 8, 1307);
      const v0 = 112 + (n - 0.5) * 20 - seam;
      const p = (y * size + x) * 4;
      data[p] = clampByte(v0 + 4);
      data[p + 1] = clampByte(v0);
      data[p + 2] = clampByte(v0 - 5);
      data[p + 3] = 255;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_footpath_stone',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    roughness: 0.94,
    metalness: 0.02,
  });
}

function createRoofTerraceDeckMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const seam = (u * 8) % 1 < 0.05 || (v * 8) % 1 < 0.05 ? 16 : 0;
      const n = fbmTileable(u, v, 8, 1409);
      const delta = (n - 0.5) * 18 - seam;
      const p = (y * size + x) * 4;
      data[p] = clampByte(138 + delta);
      data[p + 1] = clampByte(104 + delta * 0.8);
      data[p + 2] = clampByte(82 + delta * 0.65);
      data[p + 3] = 255;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_roof_terrace',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    roughness: 0.93,
    metalness: 0.02,
  });
}

function createCourtyardCheckeredFloorMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * 8);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const col = Math.floor(u * 8);
      const even = (row + col) % 2 === 0;
      const seam = (u * 8) % 1 < 0.06 || (v * 8) % 1 < 0.06;
      const n = tileableNoise(u, v, 16, 1511) * 12 - 6;
      const p = (y * size + x) * 4;
      if (seam) {
        data[p] = 52;
        data[p + 1] = 46;
        data[p + 2] = 40;
      } else if (even) {
        data[p] = clampByte(142 + n);
        data[p + 1] = clampByte(124 + n);
        data[p + 2] = clampByte(101 + n);
      } else {
        data[p] = clampByte(96 + n);
        data[p + 1] = clampByte(88 + n);
        data[p + 2] = clampByte(78 + n);
      }
      data[p + 3] = 255;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_courtyard_floor',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    roughness: 0.9,
    metalness: 0.04,
  });
}

function createTealLouverMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const slat = (v * 18) % 1;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const frame = u < 0.07 || u > 0.93 || v < 0.05 || v > 0.95 || Math.abs(u - 0.5) < 0.03;
      const p = (y * size + x) * 4;
      if (frame) {
        data[p] = 18;
        data[p + 1] = 38;
        data[p + 2] = 34;
      } else if (slat < 0.25) {
        data[p] = 24;
        data[p + 1] = 52;
        data[p + 2] = 47;
      } else {
        data[p] = 48;
        data[p + 1] = 94;
        data[p + 2] = 86;
      }
      data[p + 3] = 255;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_teal_louver',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy, false),
    roughness: 0.72,
    metalness: 0.08,
  });
}

function createJaliScreenMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * 6;
    const fv = Math.abs((v % 1) - 0.5);
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 6;
      const fu = Math.abs((u % 1) - 0.5);
      const inDiamond = fu + fv < 0.34;
      const p = (y * size + x) * 4;
      if (inDiamond) {
        data[p] = 38;
        data[p + 1] = 31;
        data[p + 2] = 25;
      } else {
        data[p] = 206;
        data[p + 1] = 189;
        data[p + 2] = 160;
      }
      data[p + 3] = 255;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'kda_precast_jali',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy, false),
    roughness: 0.85,
    metalness: 0.04,
  });
}

function createHeritageWindowMaterial(lit: boolean, anisotropy: number): THREE.MeshStandardMaterial {
  const s = 128;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const frame = u < 0.08 || u > 0.92 || v < 0.06 || v > 0.94 || Math.abs(u - 0.5) < 0.035 || Math.abs(v - 0.5) < 0.035;
      const p = (y * s + x) * 4;
      if (frame) {
        data[p] = 54;
        data[p + 1] = 38;
        data[p + 2] = 26;
      } else if (lit) {
        const g = 0.65 + v * 0.35;
        data[p] = clampByte(252 * g);
        data[p + 1] = clampByte(196 * g);
        data[p + 2] = clampByte(108 * g);
      } else {
        const g = 0.55 + v * 0.45;
        data[p] = clampByte(34 * g);
        data[p + 1] = clampByte(47 * g);
        data[p + 2] = clampByte(58 * g);
      }
      data[p + 3] = 255;
    }
  }
  const tex = makeDataTex(data, s, s, true, anisotropy, false);

  return new THREE.MeshStandardMaterial({
    name: lit ? 'kda_window_lit' : 'kda_window_day',
    color: new THREE.Color('#ffffff'),
    map: tex,
    emissive: lit ? new THREE.Color('#ffbc5e') : new THREE.Color('#131b22'),
    emissiveMap: lit ? tex : null,
    emissiveIntensity: lit ? 0.52 : 0.06,
    roughness: 0.24,
    metalness: 0.34,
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
      } else if (v > 0.18 && v < 0.82 && itemNoise > 0.32) {
        const swatches: [number, number, number][] = [
          [166, 52, 48],
          [44, 98, 134],
          [52, 118, 76],
          [204, 146, 52],
          [214, 194, 148],
        ];
        const [sr, sg, sb] = swatches[(Math.floor(u * 12) + shelfRow * 3) % swatches.length];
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
    name: 'kda_shop_interior_lit',
    color: new THREE.Color('#ffffff'),
    map: tex,
    emissive: new THREE.Color('#ffc46e'),
    emissiveMap: tex,
    emissiveIntensity: 0.44,
    roughness: 0.65,
    metalness: 0.05,
  });
}

function createRollingShutterMaterial(tintHex: string, anisotropy: number, idx: number): THREE.MeshStandardMaterial {
  const s = 128;
  const [br, bg, bb] = hexToRgb(tintHex);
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
      const rm = Math.min(0.82, Math.max(0, rust * (0.4 + n * 0.8) - 0.2));
      const p = (y * s + x) * 4;
      data[p] = clampByte(br * (0.85 + slat * 0.2) * (1 - rm) + 112 * rm);
      data[p + 1] = clampByte(bg * (0.85 + slat * 0.2) * (1 - rm) + 64 * rm);
      data[p + 2] = clampByte(bb * (0.85 + slat * 0.2) * (1 - rm) + 38 * rm);
      data[p + 3] = 255;
      height[y * s + x] = slat * 0.7;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: `kda_shutter_${idx}`,
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, s, s, true, anisotropy),
    normalMap: buildNormalDataTexture(height, s, s, 5.0, anisotropy),
    roughness: 0.56,
    metalness: 0.56,
  });
}

function createAwningMaterial(
  primaryHex: string,
  stripeHex: string,
  anisotropy: number,
  idx: number,
): THREE.MeshStandardMaterial {
  const w = 128;
  const h = 64;
  const [ar, ag, ab] = hexToRgb(primaryHex);
  const [br, bg, bb] = hexToRgb(stripeHex);
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const stripe = Math.floor(u * 8) % 2 === 0;
      const weave = tileableNoise(u, v, 28, 2411 + idx * 11) * 0.1 - 0.05;
      const dust = (1 - v) * 0.14;
      const p = (y * w + x) * 4;
      data[p] = clampByte((stripe ? ar : br) * (0.95 + weave - dust));
      data[p + 1] = clampByte((stripe ? ag : bg) * (0.95 + weave - dust));
      data[p + 2] = clampByte((stripe ? ab : bb) * (0.95 + weave - dust));
      data[p + 3] = 255;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: `kda_awning_${idx}`,
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, w, h, true, anisotropy),
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
}

function createShopSignMaterial(
  spec: KdaShopSpec,
  anisotropy: number,
  idx: number,
): THREE.MeshStandardMaterial {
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
      ctx.strokeStyle = spec.borderHex;
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = spec.textHex;
      ctx.font = 'bold 28px Georgia, serif';
      ctx.fillText(spec.name, w * 0.5, h * 0.42);
      ctx.fillStyle = spec.subHex;
      ctx.font = 'bold 17px Arial, sans-serif';
      ctx.fillText(`${spec.phone}   •   SADDAR BAZAAR`, w * 0.5, h * 0.74);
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
      drawBitmapText(data, w, h, spec.name.slice(0, 20), w * 0.5, 48, 4, 4, [tr, tg, tb]);
      drawBitmapText(data, w, h, spec.phone, w * 0.5, 92, 3, 3, [sr, sg, sb]);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: `kda_shop_sign_${idx}`,
    color: new THREE.Color('#ffffff'),
    map: tex,
    emissive: new THREE.Color('#ffe0a8'),
    emissiveMap: tex,
    emissiveIntensity: 0.16,
    roughness: 0.45,
    metalness: 0.12,
  });
}

function createCivicPlaqueMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const w = 1024;
  const h = 256;
  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = '#20313d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dfbd6a';
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.strokeStyle = '#f2deb0';
      ctx.lineWidth = 3;
      ctx.strokeRect(22, 22, w - 44, h - 44);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f9efcf';
      ctx.font = 'bold 58px Georgia, serif';
      ctx.fillText('KDA BUILDING', w * 0.5, h * 0.39);
      ctx.fillStyle = '#e5c579';
      ctx.font = 'bold 24px Georgia, serif';
      ctx.fillText('KARACHI DEVELOPMENT AUTHORITY   •   SADDAR TOWN', w * 0.5, h * 0.73);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        const borderY = pyTop < 14 || pyTop >= h - 14;
        for (let x = 0; x < w; x++) {
          const borderX = x < 14 || x >= w - 14;
          const p = (y * w + x) * 4;
          if (borderY || borderX) {
            data[p] = 223;
            data[p + 1] = 189;
            data[p + 2] = 106;
          } else {
            data[p] = 32;
            data[p + 1] = 49;
            data[p + 2] = 61;
          }
          data[p + 3] = 255;
        }
      }
      drawBitmapText(data, w, h, 'KDA BUILDING', w * 0.5, 92, 9, 10, [249, 239, 207]);
      drawBitmapText(data, w, h, 'SADDAR TOWN KARACHI', w * 0.5, 182, 5, 5, [229, 197, 121]);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: 'kda_civic_plaque',
    color: new THREE.Color('#ffffff'),
    map: tex,
    emissive: new THREE.Color('#ffe3a6'),
    emissiveMap: tex,
    emissiveIntensity: 0.2,
    roughness: 0.42,
    metalness: 0.22,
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
    name: 'kda_ac_grille',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, s, s, true, anisotropy, false),
    roughness: 0.6,
    metalness: 0.35,
  });
}

interface KdaMaterials {
  all: THREE.Material[];
  buffLimestone: THREE.MeshStandardMaterial;
  ochreTrim: THREE.MeshStandardMaterial;
  courtyardPlaster: THREE.MeshStandardMaterial;
  basaltPlinth: THREE.MeshStandardMaterial;
  terracottaTrim: THREE.MeshStandardMaterial;
  footpathStone: THREE.MeshStandardMaterial;
  roofTerraceDeck: THREE.MeshStandardMaterial;
  courtyardFloor: THREE.MeshStandardMaterial;
  deepShadow: THREE.MeshStandardMaterial;
  teakTimber: THREE.MeshStandardMaterial;
  tealLouver: THREE.MeshStandardMaterial;
  precastJali: THREE.MeshStandardMaterial;
  windowDay: THREE.MeshStandardMaterial;
  windowLit: THREE.MeshStandardMaterial;
  shopInteriorLit: THREE.MeshStandardMaterial;
  shopGlassFront: THREE.MeshStandardMaterial;
  shutters: THREE.MeshStandardMaterial[];
  awnings: THREE.MeshStandardMaterial[];
  signMaterials: THREE.MeshStandardMaterial[];
  civicPlaqueMat: THREE.MeshStandardMaterial;
  wroughtIron: THREE.MeshStandardMaterial;
  agedBrass: THREE.MeshStandardMaterial;
  acHousing: THREE.MeshStandardMaterial;
  acGrille: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  cableMat: THREE.MeshStandardMaterial;
  clothBaleRed: THREE.MeshStandardMaterial;
  clothBaleIndigo: THREE.MeshStandardMaterial;
}

function createKdaMaterials(size: number, anisotropy: number): KdaMaterials {
  const buffLimestone = createBuffLimestoneAshlarMaterial(size, anisotropy);
  const ochreTrim = createCarvedOchreTrimMaterial(Math.min(256, size), anisotropy);
  const courtyardPlaster = createCourtyardPlasterMaterial(Math.min(256, size), anisotropy);
  const basaltPlinth = createDarkBasaltPlinthMaterial(Math.min(256, size), anisotropy);
  const terracottaTrim = createTerracottaTrimMaterial(Math.min(256, size), anisotropy);
  const footpathStone = createFootpathStoneMaterial(Math.min(256, size), anisotropy);
  const roofTerraceDeck = createRoofTerraceDeckMaterial(Math.min(256, size), anisotropy);
  const courtyardFloor = createCourtyardCheckeredFloorMaterial(Math.min(256, size), anisotropy);
  const deepShadow = new THREE.MeshStandardMaterial({
    name: 'kda_deep_shadow',
    color: new THREE.Color('#191512'),
    roughness: 0.96,
    metalness: 0.02,
  });
  const teakTimber = new THREE.MeshStandardMaterial({
    name: 'kda_teak_timber',
    color: new THREE.Color('#5a3920'),
    roughness: 0.78,
    metalness: 0.06,
  });
  const tealLouver = createTealLouverMaterial(Math.min(256, size), anisotropy);
  const precastJali = createJaliScreenMaterial(Math.min(256, size), anisotropy);
  const windowDay = createHeritageWindowMaterial(false, anisotropy);
  const windowLit = createHeritageWindowMaterial(true, anisotropy);
  const shopInteriorLit = createShopInteriorLitMaterial(anisotropy);
  const shopGlassFront = new THREE.MeshStandardMaterial({
    name: 'kda_shop_glass',
    color: new THREE.Color('#c8dde5'),
    roughness: 0.12,
    metalness: 0.22,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const shutters = [
    createRollingShutterMaterial('#495e66', anisotropy, 0),
    createRollingShutterMaterial('#6a4437', anisotropy, 1),
    createRollingShutterMaterial('#4b5d4d', anisotropy, 2),
    createRollingShutterMaterial('#736a5b', anisotropy, 3),
  ];
  const awnings = [
    createAwningMaterial('#7b2820', '#efe2c7', anisotropy, 0),
    createAwningMaterial('#1f435a', '#ede2ce', anisotropy, 1),
    createAwningMaterial('#27523a', '#e6cb82', anisotropy, 2),
    createAwningMaterial('#985f24', '#f2e6d0', anisotropy, 3),
  ];
  const signMaterials = KDA_SHOP_CATALOG.map((spec, idx) => createShopSignMaterial(spec, anisotropy, idx));
  const civicPlaqueMat = createCivicPlaqueMaterial(anisotropy);
  const wroughtIron = new THREE.MeshStandardMaterial({
    name: 'kda_wrought_iron',
    color: new THREE.Color('#222427'),
    roughness: 0.56,
    metalness: 0.76,
  });
  const agedBrass = new THREE.MeshStandardMaterial({
    name: 'kda_aged_brass',
    color: new THREE.Color('#c59a4b'),
    roughness: 0.36,
    metalness: 0.82,
  });
  const acHousing = new THREE.MeshStandardMaterial({
    name: 'kda_ac_housing',
    color: new THREE.Color('#ccc4b6'),
    roughness: 0.78,
    metalness: 0.22,
  });
  const acGrille = createAcGrilleMaterial(anisotropy);
  const lanternGlow = new THREE.MeshStandardMaterial({
    name: 'kda_lantern_glow',
    color: new THREE.Color('#ffe5b4'),
    emissive: new THREE.Color('#ffbe5e'),
    emissiveIntensity: 0.6,
    roughness: 0.35,
    metalness: 0.05,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    name: 'kda_utility_cable',
    color: new THREE.Color('#191a1c'),
    roughness: 0.86,
    metalness: 0.16,
  });
  const clothBaleRed = new THREE.MeshStandardMaterial({
    name: 'kda_cloth_bale_red',
    color: new THREE.Color('#8e362e'),
    roughness: 0.9,
    metalness: 0.02,
  });
  const clothBaleIndigo = new THREE.MeshStandardMaterial({
    name: 'kda_cloth_bale_indigo',
    color: new THREE.Color('#2b4668'),
    roughness: 0.9,
    metalness: 0.02,
  });

  const all: THREE.Material[] = [
    buffLimestone,
    ochreTrim,
    courtyardPlaster,
    basaltPlinth,
    terracottaTrim,
    footpathStone,
    roofTerraceDeck,
    courtyardFloor,
    deepShadow,
    teakTimber,
    tealLouver,
    precastJali,
    windowDay,
    windowLit,
    shopInteriorLit,
    shopGlassFront,
    ...shutters,
    ...awnings,
    ...signMaterials,
    civicPlaqueMat,
    wroughtIron,
    agedBrass,
    acHousing,
    acGrille,
    lanternGlow,
    cableMat,
    clothBaleRed,
    clothBaleIndigo,
  ];

  return {
    all,
    buffLimestone,
    ochreTrim,
    courtyardPlaster,
    basaltPlinth,
    terracottaTrim,
    footpathStone,
    roofTerraceDeck,
    courtyardFloor,
    deepShadow,
    teakTimber,
    tealLouver,
    precastJali,
    windowDay,
    windowLit,
    shopInteriorLit,
    shopGlassFront,
    shutters,
    awnings,
    signMaterials,
    civicPlaqueMat,
    wroughtIron,
    agedBrass,
    acHousing,
    acGrille,
    lanternGlow,
    cableMat,
    clothBaleRed,
    clothBaleIndigo,
  };
}

interface BlockEdge {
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

/**
 * Extracts polygon edges with winding-invariant normal orientation:
 * - Outer perimeter edges (`isCourtyardInner = false`) orient `(outX, outZ)` strictly outward from `ring`.
 * - Inner courtyard shaft edges (`isCourtyardInner = true`) orient `(outX, outZ)` strictly inward into the courtyard air-well.
 */
function extractOrientedEdges(ring: LocalPoint2D[], isCourtyardInner: boolean, minLen: number): BlockEdge[] {
  const edges: BlockEdge[] = [];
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

    const probeInside = pointInPolygonXZ({ x: midX + outX * 0.5, z: midZ + outZ * 0.5 }, ring);
    const shouldBeInside = isCourtyardInner;
    if (probeInside !== shouldBeInside) {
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
      isCourtyardInner,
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
      mesh.name = `kda_batch_${mat.name || idx}`;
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
    bevelThickness: 0.04,
    bevelSize: 0.04,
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
 * Builds the photorealistic KDA Building (`relation/10452456`) in Bohri Bazaar, Saddar:
 * a 4-storey Karachi Development Authority civic-mercantile perimeter block wrapping
 * an open central courtyard chowk (`innerRingsLocal`), complete with terracotta cornices,
 * recessed upper verandah loggias with precast jali screens, dual civic corner belvedere
 * pavilions, cloth-market retail arcades on all 4 streets, and rooftop municipal structures.
 */
export function buildKdaBuildingSite(
  b: ProcessedBuilding,
  options: KdaBuildingBuildOptions = {},
): KdaBuildingBuildResult {
  const castShadows = options.castShadows ?? true;
  const texSize = options.textureSize ?? (castShadows ? 512 : 256);
  const anisotropy = options.anisotropy ?? (castShadows ? 8 : 4);

  const group = new THREE.Group();
  group.name = 'hero_kda_building';

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const interactiveShops: InteractiveShopMetadata[] = [];
  const worldNightLightAnchors: NightLightAnchor[] = [];

  const clean = cleanOpenRing(b.footprintLocal);
  const innerCleanRings = (b.innerRingsLocal ?? [])
    .map((r) => cleanOpenRing(r))
    .filter((r) => r.length >= 3);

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

  const mats = createKdaMaterials(texSize, anisotropy);
  const batcher = new StaticGeometryBatcher();

  const plinthH = 0.54;
  const floorHeights = [4.7, 3.9, 3.65, 3.55]; // Ground retail colonnade + 3 upper civic/office storeys = 15.80m
  const bodyH = floorHeights.reduce((a, c) => a + c, 0);
  const roofY = plinthH + bodyH; // 16.34m

  // 1. Continuous Basalt/Stone Street Footpath Apron around Outer Block
  const apronRing = expandRingOutward(clean, 2.25);
  const apronGeo = createExtrudedFootprintGeometry(apronRing, 0.14, { baseY: 0.0, uvScale: 0.22 });
  if (apronGeo) {
    const apron = new THREE.Mesh(trackGeo(apronGeo), mats.footpathStone);
    apron.name = 'kda_footpath_apron';
    apron.receiveShadow = true;
    apron.castShadow = false;
    group.add(apron);
  }

  // 2. Dark Basalt Base Plinth with True Central Courtyard Cutout
  const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, {
    innerRings: innerCleanRings,
    baseY: 0.0,
    uvScale: 0.2,
  });
  if (plinthGeo) {
    const plinth = new THREE.Mesh(trackGeo(plinthGeo), mats.basaltPlinth);
    plinth.name = 'kda_basalt_plinth';
    plinth.receiveShadow = true;
    plinth.castShadow = castShadows;
    group.add(plinth);
  }

  // 3. Upper 3-Storey Buff-Limestone Body with Central Courtyard Cutout (Ground Floor hollowed!)
  const gndH0 = floorHeights[0];
  const bodyGeo = createExtrudedFootprintGeometry(clean, bodyH - gndH0, {
    innerRings: innerCleanRings,
    baseY: plinthH + gndH0,
    uvScale: 0.16,
  });
  if (bodyGeo) {
    const body = new THREE.Mesh(trackGeo(bodyGeo), mats.buffLimestone);
    body.name = 'kda_limestone_body';
    body.receiveShadow = true;
    body.castShadow = castShadows;
    group.add(body);
  }

  // 3a. Walkable Hollow Ground-Floor Wings & Open-Sky Central Chowk Courtyard
  const doorSpecs = resolveKdaDoorSpecs(b);
  const outerDoorByOrigEdge = new Map<number, KdaDoorSpec>();
  const innerDoorByOrigEdge = new Map<number, KdaDoorSpec>();
  for (const ds of doorSpecs) {
    if (ds.isCourtyardDoor) innerDoorByOrigEdge.set(ds.edgeIndex, ds);
    else outerDoorByOrigEdge.set(ds.edgeIndex, ds);
  }
  const interiorRes = buildKdaHollowInterior({
    clean,
    innerCleanRings,
    doors: doorSpecs,
    exteriorWallMat: mats.buffLimestone,
    trimMat: mats.ochreTrim,
    plinthMat: mats.basaltPlinth,
    courtyardPlasterMat: mats.courtyardPlaster,
    teakMat: mats.teakTimber,
    wroughtIronMat: mats.wroughtIron,
    agedBrassMat: mats.agedBrass,
    castShadows,
    trackGeo,
  });
  group.add(interiorRes.group);
  mats.all.push(...interiorRes.extraMaterials);

  // 3b. Surkhi-Lime Terrace Roof Deck with Courtyard Cutout
  const roofDeckGeo = createExtrudedFootprintGeometry(clean, 0.08, {
    innerRings: innerCleanRings,
    baseY: roofY - 0.02,
    uvScale: 0.14,
  });
  if (roofDeckGeo) {
    const roofDeck = new THREE.Mesh(trackGeo(roofDeckGeo), mats.roofTerraceDeck);
    roofDeck.name = 'kda_roof_deck';
    roofDeck.receiveShadow = true;
    roofDeck.castShadow = false;
    group.add(roofDeck);
  }

  // 3c. Ground-Level Checkered Courtyard Floor (hauz fountain, planters, benches & festoons live in KdaInteriorBuilder)
  if (innerCleanRings.length > 0) {
    const cwRing = innerCleanRings[0];
    const cwFloorGeo = createExtrudedFootprintGeometry(cwRing, 0.1, { baseY: 0.02, uvScale: 0.35 });
    if (cwFloorGeo) {
      const cwFloor = new THREE.Mesh(trackGeo(cwFloorGeo), mats.courtyardFloor);
      cwFloor.name = 'kda_courtyard_floor';
      cwFloor.receiveShadow = true;
      cwFloor.castShadow = false;
      group.add(cwFloor);
    }

    const cwFrame = computeOrientedFrameFromFootprint(cwRing);
    worldNightLightAnchors.push({
      x: cwFrame.centerX,
      y: plinthH + 4.8,
      z: cwFrame.centerZ,
      colorHex: 0xffc66e,
      maxIntensity: 2.2,
      distance: 22,
    });
  }

  // Reusable unit geometries
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  const unitPyramid = new THREE.ConeGeometry(0.72, 1, 4);
  unitPyramid.rotateY(Math.PI * 0.25);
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

  const localToWorld = (edge: BlockEdge, lx: number, ly: number, lz: number) => ({
    x: edge.midX + edge.tx * lx + edge.outX * lz,
    y: plinthH + ly,
    z: edge.midZ + edge.tz * lx + edge.outZ * lz,
  });

  const outerEdges = extractOrientedEdges(clean, false, 1.0);
  const innerEdges = innerCleanRings.flatMap((r) => extractOrientedEdges(r, true, 1.0));

  // Identify Grand Street Avenues: Raja Ghazanfar Ali Rd (West, ~41m) & Cloth Market St (East, ~44m)
  // Plus Bohra St (North, ~27m) and Agiary St (South, ~17m + ~11m)
  let westSomersetIdx = -1;
  let eastClothMarketIdx = -1;
  let northBohraIdx = -1;
  outerEdges.forEach((e, idx) => {
    if (e.outX < -0.6 && e.len > 30) westSomersetIdx = idx;
    else if (e.outX > 0.6 && e.len > 30) eastClothMarketIdx = idx;
    else if (e.outZ < -0.6 && e.len > 20) northBohraIdx = idx;
  });

  // 4. CORNER CIVIC BELVEDERE PAVILIONS AT WEST CORNER VERTICES (Raja Ghazanfar Ali Rd x Bohra St & x Agiary St)
  const spawnCornerPavilion = (
    vertexIdx: number,
    pavilionName: string,
    hasFlagpole: boolean,
  ): void => {
    const prevEdge = outerEdges[(vertexIdx - 1 + outerEdges.length) % outerEdges.length];
    const currEdge = outerEdges[vertexIdx];
    const vx = currEdge.ax;
    const vz = currEdge.az;
    let bx = prevEdge.outX + currEdge.outX;
    let bz = prevEdge.outZ + currEdge.outZ;
    const bLen = Math.hypot(bx, bz) || 1;
    bx /= bLen;
    bz /= bLen;

    // Step 3.45m strictly inside the solid building corner so pavilion + eaves never overhang outer walls
    const cx = vx - bx * 3.45;
    const cz = vz - bz * 3.45;
    if (!pointInPolygonXZ({ x: cx, z: cz }, clean)) return;
    if (innerCleanRings.some((ir) => pointInPolygonXZ({ x: cx, z: cz }, ir))) return;

    const pYaw = Math.atan2(bx, bz);
    const pm = new THREE.Matrix4().compose(
      new THREE.Vector3(cx, roofY, cz),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pYaw),
      new THREE.Vector3(1, 1, 1),
    );

    const pW = 3.6;
    const pH = 2.95;
    batcher.add(mats.ochreTrim, unitBox, pm, 0, 0.2, 0, 0, 0, 0, pW + 0.32, 0.4, pW + 0.32, 0.2);
    batcher.add(mats.buffLimestone, unitBox, pm, 0, 0.4 + pH * 0.5, 0, 0, 0, 0, pW, pH, pW, 0.18);
    // Corner pilasters & arched louvers on all 4 sides of pavilion
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        batcher.add(mats.ochreTrim, unitBox, pm, sx * (pW * 0.48), 0.4 + pH * 0.5, sz * (pW * 0.48), 0, 0, 0, 0.42, pH + 0.14, 0.42, 0.2);
      }
    }
    for (let s = 0; s < 4; s++) {
      const a = (s * Math.PI) / 2;
      const dx = Math.sin(a) * (pW * 0.5 + 0.04);
      const dz = Math.cos(a) * (pW * 0.5 + 0.04);
      batcher.add(mats.deepShadow, unitBox, pm, dx, 0.4 + pH * 0.52, dz, 0, a, 0, 1.38, 1.72, 0.08);
      batcher.add(mats.windowLit, unitBox, pm, dx * 1.01, 0.4 + pH * 0.52, dz * 1.01, 0, a, 0, 1.24, 1.58, 0.06);
    }
    batcher.add(mats.terracottaTrim, unitBox, pm, 0, 0.4 + pH + 0.16, 0, 0, 0, 0, pW + 0.65, 0.32, pW + 0.65, 0.22);

    // Distinct terracotta hipped pyramid roof mesh + brass finial + optional flagpole
    const roofH = 2.15;
    const roofGeo = trackGeo(new THREE.ConeGeometry((pW + 0.45) * 0.72, roofH, 4));
    roofGeo.rotateY(Math.PI * 0.25);
    const roofMesh = new THREE.Mesh(roofGeo, mats.terracottaTrim);
    roofMesh.name = pavilionName;
    roofMesh.position.set(cx, roofY + 0.4 + pH + 0.32 + roofH * 0.5, cz);
    roofMesh.rotation.y = pYaw;
    roofMesh.castShadow = castShadows;
    roofMesh.receiveShadow = true;
    group.add(roofMesh);

    const finialY = 0.4 + pH + 0.32 + roofH;
    batcher.add(mats.agedBrass, unitCyl, pm, 0, finialY + 0.45, 0, 0, 0, 0, 0.22, 0.9, 0.22);
    if (hasFlagpole) {
      batcher.add(mats.wroughtIron, unitCyl, pm, 0, finialY + 1.9, 0, 0, 0, 0, 0.08, 2.8, 0.08);
    }

    worldNightLightAnchors.push({
      x: vx + bx * 2.4,
      y: plinthH + 4.2,
      z: vz + bz * 2.4,
      colorHex: 0xffc66e,
      maxIntensity: 2.5,
      distance: 22,
    });
  };

  // NW corner (Bohra St x Raja Ghazanfar Ali Rd) & SW corner (Raja Ghazanfar Ali Rd x Agiary St)
  const nwIdx = outerEdges.findIndex((e) => e.outX < -0.6);
  const swIdx = outerEdges.findIndex((e) => e.outZ > 0.6);
  if (nwIdx >= 0) spawnCornerPavilion(nwIdx, 'kda_nw_pavilion', true);
  if (swIdx >= 0) spawnCornerPavilion(swIdx, 'kda_sw_pavilion', false);

  // 5. ARTICULATE ALL 4 OUTER STREET FACADES
  outerEdges.forEach((edge, edgeIdx) => {
    const em = new THREE.Matrix4().compose(
      new THREE.Vector3(edge.midX, plinthH, edge.midZ),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), edge.yaw),
      new THREE.Vector3(1, 1, 1),
    );
    const isGrandAvenue =
      edgeIdx === westSomersetIdx || edgeIdx === eastClothMarketIdx || edgeIdx === northBohraIdx;
    const isPrimaryCivicFront = edgeIdx === westSomersetIdx || edgeIdx === eastClothMarketIdx;
    const spanW = Math.max(2.8, edge.len - 0.8);
    const bayStep = edge.len > 30 ? 4.35 : 4.2;
    const bayCount = Math.max(2, Math.round(spanW / bayStep));
    const bayW = spanW / bayCount;

    // 5a. Corner Rusticated Quoins at genuine turns only (skip near-collinear bends like South Agiary St)
    const prevEdge = outerEdges[(edgeIdx - 1 + outerEdges.length) % outerEdges.length];
    const nextEdge = outerEdges[(edgeIdx + 1) % outerEdges.length];
    const turnStart = prevEdge.tx * edge.tx + prevEdge.tz * edge.tz < 0.92;
    const turnEnd = edge.tx * nextEdge.tx + edge.tz * nextEdge.tz < 0.92;
    const quoinRows = 14;
    for (let q = 0; q < quoinRows; q++) {
      const qy = (q + 0.5) * (bodyH / quoinRows);
      const qw = q % 2 === 0 ? 0.66 : 0.46;
      for (const side of [-1, 1]) {
        if (side === -1 && !turnStart) continue;
        if (side === 1 && !turnEnd) continue;
        batcher.add(
          mats.ochreTrim,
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
          0.32,
          0.2,
        );
      }
    }

    // 5b. Continuous Horizontal Belt Cornices, Terracotta Frieze Band & Dentil Main Cornice
    let accY = 0;
    for (let f = 0; f < floorHeights.length; f++) {
      accY += floorHeights[f];
      const proj = f === 0 ? 0.68 : f === floorHeights.length - 1 ? 0.92 : 0.46;
      const thick = f === 0 ? 0.42 : f === floorHeights.length - 1 ? 0.48 : 0.28;
      batcher.add(mats.ochreTrim, unitBox, em, 0, accY, proj * 0.44, 0, 0, 0, edge.len + proj * 0.8, thick, proj, 0.18);

      if (f === floorHeights.length - 1) {
        // Terracotta frieze band beneath main roof cornice
        batcher.add(mats.terracottaTrim, unitBox, em, 0, accY - 0.42, 0.16, 0, 0, 0, edge.len + 0.24, 0.34, 0.34, 0.22);
        const dentils = Math.max(8, Math.round(edge.len / 0.72));
        for (let di = 0; di <= dentils; di++) {
          const dx = -edge.len * 0.48 + (di / dentils) * (edge.len * 0.96);
          batcher.add(mats.ochreTrim, unitBox, em, dx, accY - 0.24, 0.28, 0, 0, 0, 0.18, 0.22, 0.28, 0.22);
        }
      }
    }

    // 5c. Rooftop Balustrade Parapet + Urn Finials + Civic Attic Pediment Plaque
    const paraDivs = Math.max(3, Math.round(edge.len / 3.9));
    const pSpan = edge.len / paraDivs;
    for (let pi = 0; pi <= paraDivs; pi++) {
      const px = -edge.len * 0.5 + pi * pSpan;
      batcher.add(mats.ochreTrim, unitBox, em, px, bodyH + 0.68, -0.06, 0, 0, 0, 0.46, 1.28, 0.42, 0.2);
      batcher.add(mats.terracottaTrim, unitBox, em, px, bodyH + 1.4, -0.06, 0, 0, 0, 0.56, 0.18, 0.52, 0.22);
      if (pi % 2 === 0) {
        batcher.add(mats.ochreTrim, unitCyl, em, px, bodyH + 1.68, -0.06, 0, 0, 0, 0.26, 0.36, 0.26);
      }
    }
    for (let pi = 0; pi < paraDivs; pi++) {
      const px = -edge.len * 0.5 + (pi + 0.5) * pSpan;
      batcher.add(mats.buffLimestone, unitBox, em, px, bodyH + 0.18, -0.06, 0, 0, 0, pSpan - 0.38, 0.26, 0.3, 0.18);
      batcher.add(mats.ochreTrim, unitBox, em, px, bodyH + 1.14, -0.06, 0, 0, 0, pSpan - 0.34, 0.16, 0.34, 0.2);
      const balCount = Math.max(3, Math.floor((pSpan - 0.5) / 0.42));
      for (let bi = 0; bi < balCount; bi++) {
        const bx = px - (pSpan - 0.72) * 0.5 + ((bi + 0.5) / balCount) * (pSpan - 0.72);
        batcher.add(mats.ochreTrim, balusterGeo, em, bx, bodyH + 0.28, -0.06, 0, 0, 0, 1, 0.9, 1, 0.24);
      }
    }

    if (isGrandAvenue) {
      const pedW = Math.min(11.8, edge.len * 0.34);
      const pedH = 2.45;
      batcher.add(mats.ochreTrim, unitBox, em, 0, bodyH + 0.74, 0.1, 0, 0, 0, pedW + 0.52, 1.5, 0.46, 0.18);
      batcher.add(mats.terracottaTrim, unitBox, em, 0, bodyH + 1.46, 0.12, 0, 0, 0, pedW + 0.9, 0.22, 0.56, 0.22);
      batcher.add(mats.buffLimestone, unitPediment, em, 0, bodyH + 1.56, 0.12, 0, 0, 0, pedW, pedH, 0.92, 0.18);

      const plaqueGeo = trackGeo(new THREE.BoxGeometry(pedW * 0.84, 1.12, 0.14));
      const plaque = new THREE.Mesh(plaqueGeo, mats.civicPlaqueMat);
      const pq = localToWorld(edge, 0, bodyH + 0.74, 0.34);
      plaque.position.set(pq.x, pq.y, pq.z);
      plaque.rotation.y = edge.yaw;
      plaque.name =
        edgeIdx === westSomersetIdx
          ? 'kda_civic_plaque_west'
          : edgeIdx === eastClothMarketIdx
            ? 'kda_civic_plaque_east'
            : 'kda_civic_plaque_north';
      group.add(plaque);
    }

    // ---- 5d. GROUND FLOOR CLOTH MARKET & KDA BAZAAR ARCADE + INTERACTIVE SHOPS ----
    const gndH = floorHeights[0];
    const edgeDoor = outerDoorByOrigEdge.get(edge.idx);
    const doorBayIdx = edgeDoor ? Math.floor(bayCount * 0.5) : -1;
    const archWallGeo = createPointedArchArcadeWallGeometry(spanW, gndH - 0.14, 0.44, bayCount, {
      archWidthRatio: 0.66,
      archSpringY: 2.3,
      archApexY: 3.68,
      uvScale: 0.16,
    });
    if (archWallGeo) {
      batcher.add(mats.buffLimestone, archWallGeo, em, 0, 0, 0.42, 0, 0, 0, 1, 1, 1, 0);
      archWallGeo.dispose();
    }
    if (doorBayIdx < 0) {
      batcher.add(mats.deepShadow, unitBox, em, 0, gndH * 0.44, 0.04, 0, 0, 0, spanW, gndH * 0.84, 0.12);
    }

    for (let bIdx = 0; bIdx < bayCount; bIdx++) {
      const bx = -spanW * 0.5 + (bIdx + 0.5) * bayW;
      if (bIdx === doorBayIdx) {
        // Leave walkable portal bay open straight into hollow KDA interior
        batcher.add(mats.ochreTrim, unitBox, em, bx, 3.52, 0.62, 0, 0, 0, 0.34, 0.34, 0.22, 0.2);
        batcher.add(mats.terracottaTrim, unitBox, em, bx, 3.55, 0.66, 0, 0, 0, 0.24, 0.28, 0.2, 0.22);
        continue;
      }
      const specIdx = (bIdx + edgeIdx * 3) % KDA_SHOP_CATALOG.length;
      const spec = KDA_SHOP_CATALOG[specIdx];
      const bayInnerW = Math.max(1.45, bayW - 0.65);

      batcher.add(mats.ochreTrim, unitBox, em, bx, 3.52, 0.62, 0, 0, 0, 0.34, 0.34, 0.22, 0.2);
      batcher.add(mats.terracottaTrim, unitBox, em, bx, 3.55, 0.66, 0, 0, 0, 0.24, 0.28, 0.2, 0.22);

      const statusSeed = (bIdx * 7 + edgeIdx * 5) % 10;
      const status: 'open' | 'half_open' | 'closed' =
        statusSeed < 5 ? 'open' : statusSeed < 8 ? 'half_open' : 'closed';

      const worldCenter = localToWorld(edge, bx, gndH * 0.42, 0.44);
      const shopMeta: InteractiveShopMetadata = {
        id: `kda_shop_${edgeIdx}_${bIdx}`,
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

      const signH = 0.58;
      const signGeo = trackGeo(new THREE.BoxGeometry(bayW * 0.88, signH, 0.14));
      const signMesh = new THREE.Mesh(signGeo, mats.signMaterials[specIdx]);
      signMesh.position.set(0, gndH - 0.54, 0.34);
      signMesh.name = `${shopMeta.id}_sign`;
      signMesh.userData.interactiveShop = shopMeta;
      shopGroup.add(signMesh);

      if (isPrimaryCivicFront && (status !== 'closed' || bIdx % 2 === 0)) {
        const awnMat = mats.awnings[(bIdx + edgeIdx) % mats.awnings.length];
        batcher.add(awnMat, unitBox, em, bx, 2.86, 1.15, 0.24, 0, 0, bayW * 0.82, 0.08, 1.28);
        batcher.add(awnMat, unitBox, em, bx, 2.59, 1.76, 0, 0, 0, bayW * 0.82, 0.22, 0.05);
      }

      if (status === 'open') {
        batcher.add(mats.lanternGlow, unitBox, em, bx, gndH - 0.87, 0.8, 0, 0, 0, 0.46, 0.05, 0.09);
      }

      if (isGrandAvenue && bIdx % 3 === 1) {
        const anchor = localToWorld(edge, bx, 3.6, 2.4);
        worldNightLightAnchors.push({
          x: anchor.x,
          y: anchor.y,
          z: anchor.z,
          colorHex: 0xffc66e,
          maxIntensity: 2.1,
          distance: 22,
        });
      }
    }

    for (let bIdx = 0; bIdx <= bayCount; bIdx++) {
      const px = -spanW * 0.5 + bIdx * bayW;
      batcher.add(mats.basaltPlinth, unitBox, em, px, gndH * 0.25, 0.58, 0, 0, 0, 0.52, gndH * 0.5, 0.34, 0.2);
      batcher.add(mats.ochreTrim, unitBox, em, px, gndH * 0.72, 0.58, 0, 0, 0, 0.48, gndH * 0.44, 0.3, 0.2);
    }

    if (isPrimaryCivicFront) {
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

    // ---- 5e. UPPER STOREY VERANDAHS, PRECAST JALI SCREENS, TEAL LOUVERS & IRON BALCONIES ----
    for (let f = 1; f < floorHeights.length; f++) {
      const yBottom = floorHeights.slice(0, f).reduce((a, c) => a + c, 0);
      const fh = floorHeights[f];

      for (let bIdx = 0; bIdx <= bayCount; bIdx++) {
        const px = -spanW * 0.5 + bIdx * bayW;
        batcher.add(mats.ochreTrim, unitBox, em, px, yBottom + fh * 0.5, 0.18, 0, 0, 0, 0.46, fh, 0.32, 0.2);
        batcher.add(mats.terracottaTrim, unitBox, em, px, yBottom + fh - 0.18, 0.22, 0, 0, 0, 0.58, 0.22, 0.38, 0.22);
      }

      for (let bIdx = 0; bIdx < bayCount; bIdx++) {
        const bx = -spanW * 0.5 + (bIdx + 0.5) * bayW;
        const winW = Math.min(2.15, bayW * 0.58);
        const winH = fh * 0.56;
        const winMidY = yBottom + fh * 0.52;

        batcher.add(mats.deepShadow, unitBox, em, bx, winMidY, 0.06, 0, 0, 0, winW + 0.18, winH + 0.12, 0.08);
        const isLit = (f + bIdx + edgeIdx) % 3 === 0;
        batcher.add(isLit ? mats.windowLit : mats.windowDay, unitBox, em, bx, winMidY, 0.12, 0, 0, 0, winW, winH, 0.06);

        // Arch hood / projecting stone chajja sunshade + flanking teal wooden louvers
        if (f === 1 || f === 3) {
          batcher.add(mats.ochreTrim, unitArchHood, em, bx, winMidY + winH * 0.34, 0.2, 0, 0, 0, winW / 2.0, 1, 1, 0.2);
          batcher.add(mats.terracottaTrim, unitBox, em, bx, winMidY + winH * 0.5 + 0.22, 0.24, 0, 0, 0, 0.24, 0.34, 0.26, 0.22);
        } else {
          // Transitional KDA chajja sunshade + precast concrete jali transom screen above window
          batcher.add(mats.ochreTrim, unitBox, em, bx, winMidY + winH * 0.5 + 0.14, 0.42, 0.12, 0, 0, winW + 0.5, 0.14, 0.72, 0.2);
          batcher.add(mats.precastJali, unitBox, em, bx, winMidY + winH * 0.5 - 0.18, 0.17, 0, 0, 0, winW - 0.1, 0.42, 0.08);
        }
        batcher.add(mats.ochreTrim, unitBox, em, bx, yBottom + fh * 0.22, 0.2, 0, 0, 0, winW + 0.44, 0.18, 0.36, 0.2);

        for (const side of [-1, 1]) {
          batcher.add(mats.tealLouver, unitBox, em, bx + side * (winW * 0.5 + 0.26), winMidY, 0.18, 0, 0, 0, 0.44, winH - 0.06, 0.1);
        }

        // Cantilevered verandah balconies on primary avenues (1st floor continuous + alternating 2nd floor)
        const hasBalcony =
          (isGrandAvenue && f === 1) ||
          (isPrimaryCivicFront && f === 2 && bIdx % 2 === 0);
        if (hasBalcony) {
          const balW = bayW - 0.46;
          const balD = f === 1 ? 1.15 : 0.9;
          const balZ = balD * 0.5 + 0.08;
          batcher.add(mats.ochreTrim, unitBox, em, bx, yBottom + 0.09, balZ, 0, 0, 0, balW, 0.18, balD, 0.2);
          for (const cSide of [-0.36, 0, 0.36]) {
            batcher.add(mats.terracottaTrim, unitBox, em, bx + balW * cSide, yBottom - 0.18, balD * 0.42, 0.32, 0, 0, 0.2, 0.38, 0.65, 0.22);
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
        } else if ((f * 3 + bIdx + edgeIdx) % 4 === 1) {
          // Properly scaled AC condenser unit with visible grille beneath non-balcony window sills
          const acX = bx + (bIdx % 2 === 0 ? 1 : -1) * Math.min(1.08, bayW * 0.28);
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
  });

  // 6. INNER CENTRAL COURTYARD (CHOWK) SHAFT ARTICULATION (NO SHOPS, CLEAN GALLERIES & COPING)
  innerEdges.forEach((edge, edgeIdx) => {
    const em = new THREE.Matrix4().compose(
      new THREE.Vector3(edge.midX, plinthH, edge.midZ),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), edge.yaw),
      new THREE.Vector3(1, 1, 1),
    );
    const spanW = Math.max(2.4, edge.len - 0.7);
    const bayCount = Math.max(2, Math.round(spanW / 4.2));
    const bayW = spanW / bayCount;
    const isLongSide = edge.len > 14;

    // Horizontal courtyard plaster belt moldings & coping parapet around courtyard rim
    let accY = 0;
    for (let f = 0; f < floorHeights.length; f++) {
      accY += floorHeights[f];
      batcher.add(mats.courtyardPlaster, unitBox, em, 0, accY - 0.12, 0.14, 0, 0, 0, edge.len + 0.2, 0.26, 0.3, 0.18);
    }
    batcher.add(mats.courtyardPlaster, unitBox, em, 0, bodyH + 0.52, -0.05, 0, 0, 0, edge.len + 0.25, 1.04, 0.32, 0.18);
    batcher.add(mats.ochreTrim, unitBox, em, 0, bodyH + 1.08, -0.05, 0, 0, 0, edge.len + 0.35, 0.14, 0.4, 0.2);

    // Ground floor teak godown / storage bays (skip courtyard portal bays!)
    const gndH = floorHeights[0];
    const cwDoor = innerDoorByOrigEdge.get(edge.idx);
    const cwDoorBayIdx = cwDoor ? Math.floor(bayCount * 0.5) : -1;
    for (let bIdx = 0; bIdx < bayCount; bIdx++) {
      if (bIdx === cwDoorBayIdx) continue;
      const bx = -spanW * 0.5 + (bIdx + 0.5) * bayW;
      batcher.add(mats.deepShadow, unitBox, em, bx, gndH * 0.4, 0.04, 0, 0, 0, Math.min(1.8, bayW * 0.58), gndH * 0.72, 0.08);
      batcher.add(mats.teakTimber, unitBox, em, bx, gndH * 0.4, 0.1, 0, 0, 0, Math.min(1.65, bayW * 0.52), gndH * 0.68, 0.06);
    }

    // Upper courtyard verandah gallery & windows
    for (let f = 1; f < floorHeights.length; f++) {
      const yBottom = floorHeights.slice(0, f).reduce((a, c) => a + c, 0);
      const fh = floorHeights[f];
      if (isLongSide && (f === 1 || f === 2)) {
        batcher.add(mats.ochreTrim, unitBox, em, 0, yBottom + 0.08, 0.44, 0, 0, 0, spanW, 0.16, 0.88, 0.2);
        batcher.add(mats.teakTimber, unitBox, em, 0, yBottom + 0.94, 0.84, 0, 0, 0, spanW, 0.07, 0.07);
        const posts = Math.max(4, Math.floor(spanW / 0.52));
        for (let p = 0; p <= posts; p++) {
          const px = -spanW * 0.48 + (p / posts) * (spanW * 0.96);
          batcher.add(mats.teakTimber, unitBox, em, px, yBottom + 0.52, 0.84, 0, 0, 0, 0.05, 0.78, 0.05);
        }
      }
      for (let bIdx = 0; bIdx < bayCount; bIdx++) {
        const bx = -spanW * 0.5 + (bIdx + 0.5) * bayW;
        const winW = Math.min(1.7, bayW * 0.5);
        const winH = fh * 0.54;
        const winMidY = yBottom + fh * 0.54;
        batcher.add(mats.deepShadow, unitBox, em, bx, winMidY, 0.06, 0, 0, 0, winW + 0.14, winH + 0.1, 0.08);
        const isLit = (f + bIdx + edgeIdx) % 2 === 0;
        batcher.add(isLit ? mats.windowLit : mats.windowDay, unitBox, em, bx, winMidY, 0.11, 0, 0, 0, winW, winH, 0.06);
      }
    }
  });

  // 7. ROOFTOP MUMTY & WATER TANKS STRICTLY ON SOLID ROOF RING (OUTSIDE BOTH COURTYARD & OUTER EDGE)
  const frame = computeOrientedFrameFromFootprint(clean);
  const findSafeRoofSpot = (w: number, d: number): { x: number; z: number; yaw: number } => {
    const outerClear = Math.hypot(w, d) * 0.42 + 0.85;
    const innerClear = Math.hypot(w, d) * 0.45 + 1.0;
    const isSpotSafe = (pt: LocalPoint2D): boolean => {
      if (!pointInPolygonXZ(pt, clean)) return false;
      if (pointToRingDist(pt, clean) < outerClear) return false;
      for (const ir of innerCleanRings) {
        if (pointInPolygonXZ(pt, ir)) return false;
        if (pointToRingDist(pt, ir) < innerClear) return false;
      }
      return true;
    };

    const candidates: LocalPoint2D[] = [];
    for (let u = -0.4; u <= 0.4; u += 0.08) {
      for (let v = -0.4; v <= 0.4; v += 0.08) {
        candidates.push({
          x: frame.centerX + Math.cos(frame.yawRadians) * (u * frame.widthU) - Math.sin(frame.yawRadians) * (v * frame.depthV),
          z: frame.centerZ + Math.sin(frame.yawRadians) * (u * frame.widthU) + Math.cos(frame.yawRadians) * (v * frame.depthV),
        });
      }
    }
    for (const pt of candidates) {
      if (isSpotSafe(pt)) return { x: pt.x, z: pt.z, yaw: frame.yawRadians };
    }
    // North/East wing explicit midpoints fallback check
    for (const pt of [
      { x: -84.0, z: 171.0 },
      { x: -103.0, z: 193.0 },
      { x: -94.0, z: 162.0 },
    ]) {
      if (isSpotSafe(pt)) return { x: pt.x, z: pt.z, yaw: frame.yawRadians };
    }
    return { x: -84.0, z: 171.0, yaw: frame.yawRadians };
  };

  const mW = 4.6;
  const mD = 3.8;
  const mH = 2.85;
  const mumtyPos = findSafeRoofSpot(mW, mD);
  const roofMat = new THREE.Matrix4().compose(
    new THREE.Vector3(mumtyPos.x, roofY, mumtyPos.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), mumtyPos.yaw),
    new THREE.Vector3(1, 1, 1),
  );

  const mumtyGeo = trackGeo(new THREE.BoxGeometry(mW, mH, mD));
  const mumtyMesh = new THREE.Mesh(mumtyGeo, mats.buffLimestone);
  mumtyMesh.name = 'kda_rooftop_mumty';
  mumtyMesh.position.set(mumtyPos.x, roofY + mH * 0.5, mumtyPos.z);
  mumtyMesh.rotation.y = mumtyPos.yaw;
  mumtyMesh.castShadow = castShadows;
  mumtyMesh.receiveShadow = true;
  group.add(mumtyMesh);

  batcher.add(mats.terracottaTrim, unitBox, roofMat, 0, mH + 0.14, 0, 0, 0, 0, mW + 0.42, 0.28, mD + 0.42, 0.2);
  batcher.add(mats.teakTimber, unitBox, roofMat, 0, 1.05, mD * 0.5 + 0.05, 0, 0, 0, 1.1, 2.05, 0.1);
  // Overhead municipal masonry water tank atop mumty
  batcher.add(mats.ochreTrim, unitBox, roofMat, -mW * 0.2, mH + 1.12, 0, 0, 0, 0, 2.4, 1.75, 2.1, 0.2);
  batcher.add(mats.basaltPlinth, unitBox, roofMat, -mW * 0.2, mH + 2.08, 0, 0, 0, 0, 2.6, 0.16, 2.3, 0.2);
  batcher.add(mats.wroughtIron, unitCyl, roofMat, mW * 0.26, mH + 2.35, 0.4, 0, 0, 0, 0.07, 2.8, 0.07);

  unitBox.dispose();
  unitPlane.dispose();
  unitCyl.dispose();
  unitPyramid.dispose();
  balusterGeo.dispose();
  unitArchHood.dispose();
  unitPediment.dispose();

  const castSet = new Set<THREE.Material>([
    mats.buffLimestone,
    mats.ochreTrim,
    mats.terracottaTrim,
    mats.basaltPlinth,
    mats.courtyardPlaster,
  ]);
  batcher.flush(group, trackGeo, castSet, castShadows);

  const setNightFactor = (rawNight: number): void => {
    const n = Math.max(0, Math.min(1, rawNight));
    mats.shopInteriorLit.emissiveIntensity = 0.24 + n * 1.15;
    mats.windowLit.emissiveIntensity = 0.12 + n * 1.02;
    mats.lanternGlow.emissiveIntensity = 0.22 + n * 1.48;
    mats.civicPlaqueMat.emissiveIntensity = 0.12 + n * 0.72;
    for (const sm of mats.signMaterials) {
      sm.emissiveIntensity = 0.06 + n * 0.58;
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
