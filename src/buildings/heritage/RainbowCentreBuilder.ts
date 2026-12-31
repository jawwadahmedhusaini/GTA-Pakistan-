import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  buildRainbowHollowInterior,
  type RainbowInteractiveRig,
} from './RainbowInteriorBuilder';
import { resolveRainbowDoorSpecs } from './rainbowDoors';

export interface InteractiveShopMetadata {
  id: string;
  name: string;
  category: string;
  phone: string;
  status: 'open' | 'half_open' | 'closed';
  floor: number;
  facadeIndex: number;
  bayIndex: number;
  widthMeters: number;
  worldCenter: { x: number; y: number; z: number };
  facingYaw: number;
  description: string;
}

export interface RainbowCentreBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  setNightFactor: (nightFactor: number) => void;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveShops: InteractiveShopMetadata[];
  interactiveRig?: RainbowInteractiveRig;
}

export interface RainbowCentreBuildOptions {
  castShadows?: boolean;
  textureSize?: number;
  anisotropy?: number;
}

interface ShopCatalogEntry {
  name: string;
  category: string;
  phone: string;
  bgHex: string;
  accentHex: string;
  textHex: string;
  subHex: string;
  description: string;
}

const SHOP_CATALOG: readonly ShopCatalogEntry[] = [
  {
    name: 'RAINBOW ELECTRONICS',
    category: 'electronics',
    phone: '021-35681420',
    bgHex: '#1c3556',
    accentHex: '#d49a2a',
    textHex: '#f6f0de',
    subHex: '#e6c56f',
    description: 'Amplifiers, speakers, CCTV kits, adapters, and classic Saddar audio gear.',
  },
  {
    name: 'SAJID DVD & GAMES',
    category: 'media',
    phone: '021-35672891',
    bgHex: '#7f2422',
    accentHex: '#eab238',
    textHex: '#fff5dc',
    subHex: '#ffd778',
    description: 'Retro movies, console discs, controllers, and archival entertainment media.',
  },
  {
    name: 'MEHRAN WATCH HOUSE',
    category: 'watches',
    phone: '021-35680314',
    bgHex: '#1a4236',
    accentHex: '#c9a34e',
    textHex: '#f4efe0',
    subHex: '#dcc07a',
    description: 'Mechanical wristwatch repair, leather straps, wall clocks, and batteries.',
  },
  {
    name: 'AL-KARIM DRY FRUITS',
    category: 'groceries',
    phone: '021-35664910',
    bgHex: '#5c2620',
    accentHex: '#d98f32',
    textHex: '#fbf0d9',
    subHex: '#f1be6a',
    description: 'Roasted almonds, Iranian pistachios, figs, walnuts, and Saddar gift boxes.',
  },
  {
    name: 'SADAF GARMENTS',
    category: 'clothing',
    phone: '021-35675542',
    bgHex: '#1e4a52',
    accentHex: '#d87a4a',
    textHex: '#f4f0e6',
    subHex: '#f0b892',
    description: 'Ready-made kurtas, denim, jackets, and everyday Saddar bazaar apparel.',
  },
  {
    name: 'GULSHAN MUSIC & CD',
    category: 'music',
    phone: '021-35682205',
    bgHex: '#2f2957',
    accentHex: '#de6f2f',
    textHex: '#f7f1e3',
    subHex: '#f5b37f',
    description: 'Vintage Pakistani ghazal cassettes, vinyl records, and sound accessories.',
  },
  {
    name: 'KHYBER CHAI CAFE',
    category: 'cafe',
    phone: '021-35679118',
    bgHex: '#6c3920',
    accentHex: '#e0aa4b',
    textHex: '#fff4de',
    subHex: '#f4cf88',
    description: 'Cardamom doodh patti, crisp parathas, biscuits, and late-evening tea.',
  },
  {
    name: 'CITY MOBILE LAB',
    category: 'mobile',
    phone: '021-35683467',
    bgHex: '#252c36',
    accentHex: '#2c93a8',
    textHex: '#eef5f7',
    subHex: '#8ad4e2',
    description: 'Phone screen replacement, chargers, SIM accessories, and micro-soldering.',
  },
];

const EMPRESS_MARKET_TARGET = { x: -19.5, z: -31.8 };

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

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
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

// Compact 5x7 uppercase bitmap font for crisp Node fallback signboards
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
  flipY: boolean = true,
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
          const py = flipY ? bufH - 1 - pyRaw : pyRaw;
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

interface RainbowCentreMaterials {
  all: THREE.Material[];
  concreteWall: THREE.MeshStandardMaterial;
  concreteSlab: THREE.MeshStandardMaterial;
  plinthGranite: THREE.MeshStandardMaterial;
  apronStone: THREE.MeshStandardMaterial;
  darkRecess: THREE.MeshStandardMaterial;
  windowBayDay: THREE.MeshStandardMaterial;
  windowBayLit: THREE.MeshStandardMaterial;
  shopInteriorLit: THREE.MeshStandardMaterial;
  shopGlass: THREE.MeshStandardMaterial;
  shutters: THREE.MeshStandardMaterial[];
  awnings: THREE.MeshStandardMaterial[];
  signMaterials: THREE.MeshStandardMaterial[];
  mainBannerMat: THREE.MeshStandardMaterial;
  roofBannerMat: THREE.MeshStandardMaterial;
  wroughtIron: THREE.MeshStandardMaterial;
  acHousing: THREE.MeshStandardMaterial;
  acGrille: THREE.MeshStandardMaterial;
  cableMat: THREE.MeshStandardMaterial;
  waterTankMat: THREE.MeshStandardMaterial;
  steelGalv: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  lanternMat: THREE.MeshStandardMaterial;
  dishMat: THREE.MeshStandardMaterial;
  woodTrim: THREE.MeshStandardMaterial;
  terracottaTrim: THREE.MeshStandardMaterial;
  planterGreen: THREE.MeshStandardMaterial;
}

function createWeatheredConcreteMaterials(
  size: number,
  anisotropy: number,
): {
  wall: THREE.MeshStandardMaterial;
  slab: THREE.MeshStandardMaterial;
} {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable(u, v, 4, 101);
      const mid = fbmTileable(u, v, 12, 203);
      const grain = tileableNoise(u, v, 48, 307);
      // Iconic Karachi monsoon rainwater vertical grime streaks
      const streakSeed = tileableNoise(u, v * 0.25, 16, 409);
      const streakNarrow = tileableNoise(u, v * 0.15, 38, 521);
      const streak = Math.pow(Math.max(0, streakSeed * 0.72 + streakNarrow * 0.28 - 0.36), 1.5) * 1.45;
      const sillDirt = Math.pow(Math.max(0, 1 - Math.abs((v * 4) % 1 - 0.08) * 6), 2.0) * 0.25;
      const seamV = Math.abs(((v * 4) % 1) - 0.5) > 0.491 ? 1 : 0;
      const seamH = Math.abs(((u * 3) % 1) - 0.5) > 0.494 ? 1 : 0;
      const seam = Math.max(seamV, seamH);

      // Warm aged Saddar beige-concrete plaster palette (subtle ochre/dust tint)
      const grime = Math.min(0.75, streak * 0.58 + sillDirt * 0.45 + (1 - macro) * 0.18);
      const r = 198 + (macro - 0.5) * 28 + (mid - 0.5) * 18 + (grain - 0.5) * 14 - grime * 66 - seam * 38;
      const g = 186 + (macro - 0.5) * 26 + (mid - 0.5) * 16 + (grain - 0.5) * 13 - grime * 64 - seam * 36;
      const b = 166 + (macro - 0.5) * 22 + (mid - 0.5) * 14 + (grain - 0.5) * 11 - grime * 58 - seam * 34;

      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(r);
      albedo[idx + 1] = clampByte(g);
      albedo[idx + 2] = clampByte(b);
      albedo[idx + 3] = 255;

      const h = 0.55 + (mid - 0.5) * 0.28 + (grain - 0.5) * 0.18 - seam * 0.42 - grime * 0.12;
      height[y * size + x] = h;

      const rv = clampByte((0.84 + grime * 0.14 + (grain - 0.5) * 0.08) * 255);
      rough[idx] = rv;
      rough[idx + 1] = rv;
      rough[idx + 2] = rv;
      rough[idx + 3] = 255;

      const aov = clampByte((0.94 - grime * 0.28 - seam * 0.36) * 255);
      ao[idx] = aov;
      ao[idx + 1] = aov;
      ao[idx + 2] = aov;
      ao[idx + 3] = 255;
    }
  }

  const map = makeDataTex(albedo, size, size, true, anisotropy);
  const normalMap = buildNormalDataTexture(height, size, size, 3.2, anisotropy);
  const roughnessMap = makeDataTex(rough, size, size, false, anisotropy);
  const aoMap = makeDataTex(ao, size, size, false, anisotropy);

  const wall = new THREE.MeshStandardMaterial({
    name: 'rainbow_concrete_wall',
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap,
    aoMap,
    aoMapIntensity: 0.55,
    roughness: 0.94,
    metalness: 0.03,
  });

  // Slightly cooler, grittier precast slab material for cantilevered brise-soleil overhangs & fins
  const slab = new THREE.MeshStandardMaterial({
    name: 'rainbow_concrete_slab',
    color: new THREE.Color('#dbd4c6'),
    map,
    normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap,
    roughness: 0.96,
    metalness: 0.04,
  });

  return { wall, slab };
}

function createCorrugatedShutterMaterial(
  baseHex: string,
  size: number,
  anisotropy: number,
  idx: number,
): THREE.MeshStandardMaterial {
  const [br, bg, bb] = hexToRgb(baseHex);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const metal = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const slatPhase = (v * 34) % 1;
    const slat = Math.sin(slatPhase * Math.PI);
    const groove = slatPhase < 0.14 ? 0.55 : 1.0;
    const bottomRust = Math.pow(Math.max(0, 1 - v * 3.4), 1.8);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const noise = fbmTileable(u, v, 8, 700 + idx * 31);
      const grime = (1 - groove) * 0.45 + (noise - 0.5) * 0.16;
      const rustMask = Math.min(1, Math.max(0, bottomRust * (0.45 + noise * 0.85) - 0.25));
      // Subtle painted band stripe across mid-height of shutter
      const stripe = v > 0.46 && v < 0.54 ? 1 : 0;

      const rr = (br * (stripe ? 1.15 : 1) * (0.86 + slat * 0.22 - grime * 0.35)) * (1 - rustMask) + 116 * rustMask;
      const rg = (bg * (stripe ? 1.12 : 1) * (0.86 + slat * 0.22 - grime * 0.35)) * (1 - rustMask) + 64 * rustMask;
      const rb = (bb * (stripe ? 1.08 : 1) * (0.86 + slat * 0.22 - grime * 0.35)) * (1 - rustMask) + 38 * rustMask;

      // Side channel frame shadow
      const edge = u < 0.035 || u > 0.965 ? 0.65 : 1.0;
      const p = (y * size + x) * 4;
      albedo[p] = clampByte(rr * edge);
      albedo[p + 1] = clampByte(rg * edge);
      albedo[p + 2] = clampByte(rb * edge);
      albedo[p + 3] = 255;

      height[y * size + x] = slat * 0.72 * groove + (noise - 0.5) * 0.12;
      const rv = clampByte((0.46 + rustMask * 0.42 + (1 - groove) * 0.25) * 255);
      rough[p] = rv;
      rough[p + 1] = rv;
      rough[p + 2] = rv;
      rough[p + 3] = 255;

      const mv = clampByte((0.68 - rustMask * 0.52) * 255);
      metal[p] = mv;
      metal[p + 1] = mv;
      metal[p + 2] = mv;
      metal[p + 3] = 255;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: `rainbow_shutter_${idx}`,
    map: makeDataTex(albedo, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 6.2, anisotropy),
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: makeDataTex(rough, size, size, false, anisotropy),
    metalnessMap: makeDataTex(metal, size, size, false, anisotropy),
    roughness: 0.9,
    metalness: 0.85,
  });
}

function createAwningMaterial(
  colorA: string,
  colorB: string,
  anisotropy: number,
  idx: number,
): THREE.MeshStandardMaterial {
  const w = 128;
  const h = 64;
  const [ar, ag, ab] = hexToRgb(colorA);
  const [br, bg, bb] = hexToRgb(colorB);
  const data = new Uint8Array(w * h * 4);
  const height = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const stripe = Math.floor(u * 10) % 2 === 0;
      const weave = tileableNoise(u, v, 32, 811 + idx * 17) * 0.1 - 0.05;
      const dust = (1 - v) * 0.16;
      const baseR = stripe ? ar : br;
      const baseG = stripe ? ag : bg;
      const baseB = stripe ? ab : bb;
      const p = (y * w + x) * 4;
      data[p] = clampByte(baseR * (0.94 + weave - dust));
      data[p + 1] = clampByte(baseG * (0.94 + weave - dust));
      data[p + 2] = clampByte(baseB * (0.94 + weave - dust));
      data[p + 3] = 255;
      height[y * w + x] = (stripe ? 0.54 : 0.48) + weave * 0.8;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: `rainbow_awning_${idx}`,
    map: makeDataTex(data, w, h, true, anisotropy),
    normalMap: buildNormalDataTexture(height, w, h, 2.1, anisotropy),
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
}

function createShopSignMaterial(entry: ShopCatalogEntry, anisotropy: number, idx: number): THREE.MeshStandardMaterial {
  const w = 512;
  const h = 128;
  const [br, bg, bb] = hexToRgb(entry.bgHex);
  const [ar, ag, ab] = hexToRgb(entry.accentHex);
  const [tr, tg, tb] = hexToRgb(entry.textHex);
  const [sr, sg, sb] = hexToRgb(entry.subHex);

  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      // Background with subtle vertical fading gradient
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, entry.bgHex);
      grad.addColorStop(1, `rgb(${Math.max(0, br - 24)},${Math.max(0, bg - 22)},${Math.max(0, bb - 18)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Retro Karachi shopfront side accent bar & double border
      ctx.fillStyle = entry.accentHex;
      ctx.fillRect(0, 0, w, 12);
      ctx.fillRect(0, h - 10, w, 10);
      ctx.fillRect(10, 18, 12, h - 34);
      ctx.strokeStyle = entry.accentHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 14, w - 16, h - 28);

      // Main business name
      ctx.fillStyle = entry.textHex;
      ctx.font = 'bold 34px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(entry.name, w * 0.51, h * 0.44);

      // Subtitle / contact phone number
      ctx.fillStyle = entry.subHex;
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`${entry.category.toUpperCase()}  •  TEL: ${entry.phone}`, w * 0.51, h * 0.75);

      // Subtle Saddar sun-bleach / dust speck weathering
      for (let i = 0; i < 420; i++) {
        const rx = hash2D(i, idx, 1024, 911) * w;
        const ry = hash2D(idx, i, 1024, 977) * h;
        const a = 0.04 + hash2D(i, i, 512, 333) * 0.08;
        ctx.fillStyle = `rgba(218, 198, 165, ${a.toFixed(3)})`;
        ctx.fillRect(rx, ry, 3, 2);
      }
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        const isStripe = pyTop < 12 || pyTop >= h - 10;
        const isBorder = (pyTop >= 14 && pyTop <= 18) || (pyTop >= h - 18 && pyTop <= h - 14);
        for (let x = 0; x < w; x++) {
          const p = (y * w + x) * 4;
          const borderX = (x >= 8 && x <= 14) || (x >= w - 14 && x <= w - 8);
          if (isStripe || isBorder || borderX) {
            data[p] = ar;
            data[p + 1] = ag;
            data[p + 2] = ab;
          } else {
            const shade = 0.88 + (pyTop / h) * 0.14;
            data[p] = clampByte(br * shade);
            data[p + 1] = clampByte(bg * shade);
            data[p + 2] = clampByte(bb * shade);
          }
          data[p + 3] = 255;
        }
      }
      drawBitmapText(data, w, h, entry.name.slice(0, 18), w * 0.5, 48, 4, 4, [tr, tg, tb], true);
      drawBitmapText(data, w, h, entry.phone, w * 0.5, 92, 3, 3, [sr, sg, sb], true);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: `rainbow_sign_${idx}`,
    map: tex,
    emissive: new THREE.Color('#ffdfb0'),
    emissiveMap: tex,
    emissiveIntensity: 0.08,
    roughness: 0.62,
    metalness: 0.12,
  });
}

function createRainbowLandmarkBannerMaterial(
  isRooftop: boolean,
  anisotropy: number,
): THREE.MeshStandardMaterial {
  const w = 1024;
  const h = isRooftop ? 256 : 192;
  const bgHex = isRooftop ? '#142b47' : '#1b3556';
  const [br, bg, bb] = hexToRgb(bgHex);
  const rainbowColors = ['#d94638', '#e58e2f', '#eab938', '#3c8d4e', '#2f72a8'];

  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, w, h);

      // Subtle nostalgic rainbow accent ribbon along top/bottom evoking the landmark name
      const bandH = isRooftop ? 18 : 14;
      const segW = w / rainbowColors.length;
      rainbowColors.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.fillRect(i * segW, 0, segW + 2, bandH);
        ctx.fillRect(i * segW, h - bandH, segW + 2, bandH);
      });

      ctx.strokeStyle = '#e5c16c';
      ctx.lineWidth = isRooftop ? 8 : 6;
      ctx.strokeRect(18, bandH + 10, w - 36, h - (bandH + 10) * 2);

      ctx.fillStyle = '#fdf4df';
      ctx.font = `bold ${isRooftop ? 86 : 68}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('RAINBOW CENTRE', w * 0.5, h * 0.44);

      ctx.fillStyle = '#f0c869';
      ctx.font = `bold ${isRooftop ? 30 : 24}px Arial, sans-serif`;
      ctx.fillText('SADDAR  •  KARACHI  •  EST. 1980', w * 0.5, h * 0.76);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      const bandH = isRooftop ? 18 : 14;
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        for (let x = 0; x < w; x++) {
          const p = (y * w + x) * 4;
          if (pyTop < bandH || pyTop >= h - bandH) {
            const ci = Math.min(rainbowColors.length - 1, Math.floor((x / w) * rainbowColors.length));
            const [cr, cg, cb] = hexToRgb(rainbowColors[ci]);
            data[p] = cr;
            data[p + 1] = cg;
            data[p + 2] = cb;
          } else {
            data[p] = br;
            data[p + 1] = bg;
            data[p + 2] = bb;
          }
          data[p + 3] = 255;
        }
      }
      drawBitmapText(
        data,
        w,
        h,
        'RAINBOW CENTRE',
        w * 0.5,
        h * 0.42,
        isRooftop ? 10 : 8,
        isRooftop ? 11 : 8,
        [253, 244, 223],
        true,
      );
      drawBitmapText(
        data,
        w,
        h,
        'SADDAR KARACHI',
        w * 0.5,
        h * 0.76,
        isRooftop ? 4 : 3,
        isRooftop ? 4 : 3,
        [240, 200, 105],
        true,
      );
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: isRooftop ? 'rainbow_rooftop_banner' : 'rainbow_main_banner',
    map: tex,
    emissive: new THREE.Color(isRooftop ? '#ffe6b3' : '#ffdca0'),
    emissiveMap: tex,
    emissiveIntensity: isRooftop ? 0.25 : 0.14,
    roughness: 0.45,
    metalness: 0.15,
  });
}

function createShopInteriorMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const w = 256;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const shelfRow = Math.floor(v * 6);
      const shelfFrac = (v * 6) % 1;
      const isShelfBoard = shelfFrac < 0.1;
      const itemSeed = tileableNoise(u, shelfRow * 0.17, 16, 1201);
      const warmGlow = Math.max(0.25, 1 - Math.abs(u - 0.5) * 0.9) * (0.45 + v * 0.55);
      // Bright ceiling fluorescent tube strip
      const tubeLight = v > 0.85 && v < 0.92 && u > 0.16 && u < 0.84 ? 1.0 : 0.0;

      let r = 82 * warmGlow;
      let g = 66 * warmGlow;
      let b = 46 * warmGlow;
      if (isShelfBoard && v > 0.18 && v < 0.84) {
        r = 68;
        g = 52;
        b = 38;
      } else if (v > 0.18 && v < 0.82 && itemSeed > 0.35) {
        // Colorful electronics/cassette/garment boxes on shelves
        const hue = (Math.floor(u * 14) + shelfRow * 3) % 4;
        const boxPalette: [number, number, number][] = [
          [175, 118, 66],
          [78, 122, 152],
          [164, 76, 68],
          [194, 174, 118],
        ];
        const [br, bg, bb] = boxPalette[hue];
        r = br * warmGlow * (0.75 + itemSeed * 0.3);
        g = bg * warmGlow * (0.75 + itemSeed * 0.3);
        b = bb * warmGlow * (0.75 + itemSeed * 0.3);
      } else if (v <= 0.18) {
        // Glass display counter at front lower edge
        r = 128 * warmGlow;
        g = 112 * warmGlow;
        b = 88 * warmGlow;
      }
      if (tubeLight > 0) {
        r = 255;
        g = 242;
        b = 205;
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
    name: 'rainbow_shop_interior_lit',
    map: tex,
    emissive: new THREE.Color('#ffcf86'),
    emissiveMap: tex,
    emissiveIntensity: 0.48,
    roughness: 0.72,
    metalness: 0.05,
  });
}

function createWindowBayMaterial(lit: boolean, anisotropy: number): THREE.MeshStandardMaterial {
  const w = 128;
  const h = 128;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const frame = u < 0.06 || u > 0.94 || v < 0.08 || v > 0.92 || Math.abs(u - 0.5) < 0.035;
      const curtain = !frame && (u < 0.24 || u > 0.76);
      const p = (y * w + x) * 4;
      if (frame) {
        data[p] = 74;
        data[p + 1] = 68;
        data[p + 2] = 62;
      } else if (lit) {
        const glow = curtain ? 0.55 : 0.95 - (1 - v) * 0.25;
        data[p] = clampByte(242 * glow);
        data[p + 1] = clampByte(198 * glow);
        data[p + 2] = clampByte(126 * glow);
      } else if (curtain) {
        data[p] = 64;
        data[p + 1] = 62;
        data[p + 2] = 58;
      } else {
        // Dusty Karachi reflected sky-to-interior tint
        const sky = 0.72 + v * 0.36;
        data[p] = clampByte(36 * sky);
        data[p + 1] = clampByte(48 * sky);
        data[p + 2] = clampByte(58 * sky);
      }
      data[p + 3] = 255;
    }
  }
  const tex = makeDataTex(data, w, h, true, anisotropy, false);
  return new THREE.MeshStandardMaterial({
    name: lit ? 'rainbow_window_lit' : 'rainbow_window_day',
    map: tex,
    emissive: new THREE.Color(lit ? '#ffc875' : '#000000'),
    emissiveMap: lit ? tex : null,
    emissiveIntensity: lit ? 0.32 : 0.0,
    roughness: lit ? 0.42 : 0.26,
    metalness: 0.18,
  });
}

function createAcGrilleMaterial(anisotropy: number): THREE.MeshStandardMaterial {
  const s = 128;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    const v = y / s - 0.5;
    for (let x = 0; x < s; x++) {
      const u = x / s - 0.5;
      const dx = (u + 0.16) * 2.4;
      const dy = v * 2.15;
      const r = Math.hypot(dx, dy);
      const isFanRing = r < 0.78 && Math.abs((r * 9) % 1 - 0.5) < 0.18;
      const isFanHole = r < 0.78;
      const isLouver = u > 0.22 && u < 0.44 && Math.abs((v * 14) % 1 - 0.5) < 0.22;
      const p = (y * s + x) * 4;
      if (isFanHole) {
        const c = isFanRing ? 92 : 34;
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
    name: 'rainbow_ac_grille',
    map: makeDataTex(data, s, s, true, anisotropy, false),
    roughness: 0.72,
    metalness: 0.35,
  });
}

function createPlinthMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const s = Math.min(256, size);
  const data = new Uint8Array(s * s * 4);
  const height = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const n = fbmTileable(u, v, 8, 1511);
      const speck = tileableNoise(u, v, 48, 1597);
      const seam = Math.abs(((u * 4) % 1) - 0.5) > 0.49 || Math.abs(((v * 3) % 1) - 0.5) > 0.488 ? 1 : 0;
      const base = 78 + (n - 0.5) * 26 + (speck - 0.5) * 18 - seam * 24;
      const p = (y * s + x) * 4;
      data[p] = clampByte(base + 4);
      data[p + 1] = clampByte(base);
      data[p + 2] = clampByte(base - 4);
      data[p + 3] = 255;
      height[y * s + x] = 0.5 + (n - 0.5) * 0.25 - seam * 0.4;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'rainbow_plinth_granite',
    map: makeDataTex(data, s, s, true, anisotropy),
    normalMap: buildNormalDataTexture(height, s, s, 2.4, anisotropy),
    roughness: 0.86,
    metalness: 0.08,
  });
}

function createRainbowCentreMaterials(size: number, anisotropy: number): RainbowCentreMaterials {
  const { wall, slab } = createWeatheredConcreteMaterials(size, anisotropy);
  const plinthGranite = createPlinthMaterial(size, anisotropy);
  const apronStone = new THREE.MeshStandardMaterial({
    name: 'rainbow_apron_stone',
    color: new THREE.Color('#8e8577'),
    map: plinthGranite.map,
    normalMap: plinthGranite.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.92,
    metalness: 0.04,
  });
  const darkRecess = new THREE.MeshStandardMaterial({
    name: 'rainbow_dark_recess',
    color: new THREE.Color('#1d1a17'),
    roughness: 0.96,
    metalness: 0.02,
  });
  const windowBayDay = createWindowBayMaterial(false, anisotropy);
  const windowBayLit = createWindowBayMaterial(true, anisotropy);
  const shopInteriorLit = createShopInteriorMaterial(anisotropy);
  const shopGlass = new THREE.MeshStandardMaterial({
    name: 'rainbow_shop_glass',
    color: new THREE.Color('#9ab4c2'),
    roughness: 0.14,
    metalness: 0.28,
    transparent: true,
    opacity: 0.34,
  });
  const shutters = [
    createCorrugatedShutterMaterial('#546c72', 128, anisotropy, 0), // faded dusty teal
    createCorrugatedShutterMaterial('#7c463d', 128, anisotropy, 1), // oxide red-brown
    createCorrugatedShutterMaterial('#5f6556', 128, anisotropy, 2), // weathered olive-grey
    createCorrugatedShutterMaterial('#9e9581', 128, anisotropy, 3), // sun-bleached cream-grey
  ];
  const awnings = [
    createAwningMaterial('#9a3b2e', '#e7d7bd', anisotropy, 0),
    createAwningMaterial('#254463', '#ebe1cf', anisotropy, 1),
    createAwningMaterial('#2c5840', '#dfbe75', anisotropy, 2),
    createAwningMaterial('#b4782b', '#f2e6cf', anisotropy, 3),
  ];
  const signMaterials = SHOP_CATALOG.map((entry, idx) => createShopSignMaterial(entry, anisotropy, idx));
  const mainBannerMat = createRainbowLandmarkBannerMaterial(false, anisotropy);
  const roofBannerMat = createRainbowLandmarkBannerMaterial(true, anisotropy);
  const wroughtIron = new THREE.MeshStandardMaterial({
    name: 'rainbow_wrought_iron',
    color: new THREE.Color('#25272b'),
    roughness: 0.56,
    metalness: 0.72,
  });
  const acHousing = new THREE.MeshStandardMaterial({
    name: 'rainbow_ac_housing',
    color: new THREE.Color('#ccc6ba'),
    roughness: 0.76,
    metalness: 0.22,
  });
  const acGrille = createAcGrilleMaterial(anisotropy);
  const cableMat = new THREE.MeshStandardMaterial({
    name: 'rainbow_utility_cable',
    color: new THREE.Color('#18191c'),
    roughness: 0.85,
    metalness: 0.2,
  });
  const waterTankMat = new THREE.MeshStandardMaterial({
    name: 'rainbow_water_tank',
    color: new THREE.Color('#b8b2a5'),
    map: wall.map,
    roughness: 0.9,
    metalness: 0.08,
  });
  const steelGalv = new THREE.MeshStandardMaterial({
    name: 'rainbow_steel_galv',
    color: new THREE.Color('#6f747a'),
    roughness: 0.46,
    metalness: 0.78,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    name: 'rainbow_aviation_beacon',
    color: new THREE.Color('#ff3624'),
    emissive: new THREE.Color('#ff220e'),
    emissiveIntensity: 1.6,
    roughness: 0.3,
    metalness: 0.1,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    name: 'rainbow_arcade_lantern',
    color: new THREE.Color('#ffe8bc'),
    emissive: new THREE.Color('#ffbe64'),
    emissiveIntensity: 0.6,
    roughness: 0.35,
    metalness: 0.05,
  });
  const dishMat = new THREE.MeshStandardMaterial({
    name: 'rainbow_satellite_dish',
    color: new THREE.Color('#d2d2cc'),
    roughness: 0.48,
    metalness: 0.42,
    side: THREE.DoubleSide,
  });
  const woodTrim = new THREE.MeshStandardMaterial({
    name: 'rainbow_wood_trim',
    color: new THREE.Color('#5a3d28'),
    roughness: 0.84,
    metalness: 0.06,
  });
  const terracottaTrim = new THREE.MeshStandardMaterial({
    name: 'rainbow_terracotta_trim',
    color: new THREE.Color('#9e523a'),
    roughness: 0.86,
    metalness: 0.04,
  });
  const planterGreen = new THREE.MeshStandardMaterial({
    name: 'rainbow_planter_foliage',
    color: new THREE.Color('#3b5d34'),
    roughness: 0.88,
    metalness: 0.02,
  });

  const all: THREE.Material[] = [
    wall,
    slab,
    plinthGranite,
    apronStone,
    darkRecess,
    windowBayDay,
    windowBayLit,
    shopInteriorLit,
    shopGlass,
    ...shutters,
    ...awnings,
    ...signMaterials,
    mainBannerMat,
    roofBannerMat,
    wroughtIron,
    acHousing,
    acGrille,
    cableMat,
    waterTankMat,
    steelGalv,
    beaconMat,
    lanternMat,
    dishMat,
    woodTrim,
    terracottaTrim,
    planterGreen,
  ];

  return {
    all,
    concreteWall: wall,
    concreteSlab: slab,
    plinthGranite,
    apronStone,
    darkRecess,
    windowBayDay,
    windowBayLit,
    shopInteriorLit,
    shopGlass,
    shutters,
    awnings,
    signMaterials,
    mainBannerMat,
    roofBannerMat,
    wroughtIron,
    acHousing,
    acGrille,
    cableMat,
    waterTankMat,
    steelGalv,
    beaconMat,
    lanternMat,
    dishMat,
    woodTrim,
    terracottaTrim,
    planterGreen,
  };
}

interface PolygonEdgeInfo {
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

function extractEdges(ring: LocalPoint2D[], minLen: number): PolygonEdgeInfo[] {
  const area = polygonSignedAreaXZ(ring);
  const sign = area >= 0 ? 1 : -1;
  const edges: PolygonEdgeInfo[] = [];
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
 * Lightweight collector that transforms & batches small static architectural parts
 * by material so a highly articulated 10-story Karachi landmark renders in minimal draw calls.
 */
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
    // Ensure consistent attribute set for safe merging
    if (!cloned.getAttribute('normal')) cloned.computeVertexNormals();
    if (!cloned.getAttribute('uv')) {
      const count = cloned.getAttribute('position').count;
      cloned.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Strip extra unused attributes so mergeGeometries never rejects mismatches
    for (const key of Object.keys(cloned.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        cloned.deleteAttribute(key);
      }
    }

    // Optional box-projected world-meter UVs so stretched slabs/beams show crisp non-smeared concrete grain & vertical monsoon streaks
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
    if (edgeMatrix) {
      this.tmpMat.premultiply(edgeMatrix);
    }
    cloned.applyMatrix4(this.tmpMat);

    const list = this.buckets.get(mat);
    if (list) list.push(cloned);
    else this.buckets.set(mat, [cloned]);
  }

  public addMatrix(mat: THREE.Material, srcGeo: THREE.BufferGeometry, worldMatrix: THREE.Matrix4): void {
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
    cloned.applyMatrix4(worldMatrix);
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
      mesh.name = `rainbow_batch_${mat.name || idx}`;
      mesh.castShadow = castShadows && castShadowSet.has(mat);
      mesh.receiveShadow = true;
      parent.add(mesh);
      idx++;
    }
  }
}

function edgeTransformMatrix(edge: PolygonEdgeInfo, baseY: number): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), edge.yaw);
  m.compose(new THREE.Vector3(edge.midX, baseY, edge.midZ), q, new THREE.Vector3(1, 1, 1));
  return m;
}

/**
 * Builds the photorealistic Rainbow Centre (`way/354298947`), iconic 1980s
 * 10-story commercial plaza at Mansfield Street / Princes Street across from Empress Market.
 */
export function buildRainbowCentreSite(
  b: ProcessedBuilding,
  options: RainbowCentreBuildOptions = {},
): RainbowCentreBuildResult {
  const castShadows = options.castShadows ?? true;
  const texSize = options.textureSize ?? (castShadows ? 512 : 256);
  const anisotropy = options.anisotropy ?? (castShadows ? 8 : 4);

  const group = new THREE.Group();
  group.name = 'hero_rainbow_centre';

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

  const mats = createRainbowCentreMaterials(texSize, anisotropy);
  const batcher = new StaticGeometryBatcher();

  const plinthH = 0.62;
  const totalLevels = b.levels ?? 10;
  const groundShopH = 4.65;
  const mezzanineH = 2.55;
  const podiumH = groundShopH + mezzanineH; // 7.20 m
  const upperFloors = Math.max(6, totalLevels - 2); // 8 upper gallery floors
  const floorH = 3.25;
  const towerH = upperFloors * floorH; // 26.0 m
  const totalH = podiumH + towerH; // 33.2 m
  const roofY = plinthH + totalH; // 33.82 m

  // 1. Perimeter Urban Sidewalk Apron (dark stone curb apron grounded strictly at y=0)
  const apronRing = expandRingOutward(clean, 2.85);
  const apronGeo = createExtrudedFootprintGeometry(apronRing, 0.14, { baseY: 0.0, uvScale: 0.18 });
  if (apronGeo) {
    const apron = new THREE.Mesh(trackGeo(apronGeo), mats.apronStone);
    apron.name = 'rainbow_sidewalk_apron';
    apron.receiveShadow = true;
    apron.castShadow = false;
    group.add(apron);
  }

  // 2. Ground Dark Granite Plinth
  const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, { baseY: 0.0, uvScale: 0.18 });
  if (plinthGeo) {
    const plinth = new THREE.Mesh(trackGeo(plinthGeo), mats.plinthGranite);
    plinth.name = 'rainbow_granite_plinth';
    plinth.receiveShadow = true;
    plinth.castShadow = castShadows;
    group.add(plinth);
  }

  // 3. Upper 9-Storey Weathered Concrete Core (lifted above ground floor so plaza interior is truly hollow)
  const coreGeo = createExtrudedFootprintGeometry(clean, totalH - groundShopH, {
    baseY: plinthH + groundShopH,
    uvScale: 0.11,
  });
  if (coreGeo) {
    const core = new THREE.Mesh(trackGeo(coreGeo), mats.concreteWall);
    core.name = 'rainbow_main_core';
    core.receiveShadow = true;
    core.castShadow = castShadows;
    group.add(core);
  }

  // 3B. Hollow, walkable ground-floor plaza interior (pierced walls, dual doors, atrium, arcade, shops & washroom)
  const rainbowDoors = resolveRainbowDoorSpecs(b);
  const builtInterior = buildRainbowHollowInterior({
    clean,
    doors: rainbowDoors,
    exteriorWallMat: mats.concreteWall,
    trimMat: mats.concreteSlab,
    plinthMat: mats.plinthGranite,
    wroughtIronMat: mats.wroughtIron,
    agedBrassMat: mats.terracottaTrim,
    castShadows,
    trackGeo,
  });
  group.add(builtInterior.group);

  // 4. Facade Edges — identify main Mansfield St west facade (longest edge facing Empress Market)
  const edges = extractEdges(clean, 3.8);
  let mainEntranceEdgeIdx = 0;
  let bestScore = -Infinity;
  edges.forEach((e, idx) => {
    const toEmpX = EMPRESS_MARKET_TARGET.x - e.midX;
    const toEmpZ = EMPRESS_MARKET_TARGET.z - e.midZ;
    const inv = 1 / (Math.hypot(toEmpX, toEmpZ) || 1);
    const dot = e.outX * toEmpX * inv + e.outZ * toEmpZ * inv;
    const score = dot * 2.0 + Math.min(1.0, e.len / 60);
    if (score > bestScore) {
      bestScore = score;
      mainEntranceEdgeIdx = idx;
    }
  });

  // Reusable unit prototype geometries for static batching (disposed after merge)
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const shopDoorFrameGeo = new THREE.BoxGeometry(1, 1, 1);
  const awningSlopeGeo = new THREE.BoxGeometry(1, 0.08, 1);
  const awningValanceGeo = new THREE.BoxGeometry(1, 0.24, 0.05);

  const localToWorld = (edge: PolygonEdgeInfo, lx: number, ly: number, lz: number) => ({
    x: edge.midX + edge.tx * lx + edge.outX * lz,
    y: plinthH + ly,
    z: edge.midZ + edge.tz * lx + edge.outZ * lz,
  });

  let shopSeq = 0;

  edges.forEach((edge, edgeIdx) => {
    const em = edgeTransformMatrix(edge, plinthH);
    const isMainFacade = edgeIdx === mainEntranceEdgeIdx;
    const isMajorFacade = edge.len >= 16;
    const spanW = Math.max(2.4, edge.len - 0.55);

    // Corner concrete piers (world-meter concrete UVs)
    for (const side of [-1, 1]) {
      batcher.add(mats.concreteSlab, unitBox, em, side * (edge.len * 0.5 - 0.12), totalH * 0.5 + 0.5, 0.28, 0, 0, 0, 0.85, totalH + 1.0, 0.92, 0.12);
    }

    // ---- GROUND-FLOOR INTERACTIVE SHOP ARCADE ----
    const shopBayCount = Math.max(1, Math.round(spanW / 4.25));
    const shopBayW = spanW / shopBayCount;
    const entranceBayIdx = isMainFacade && shopBayCount >= 4 ? Math.floor(shopBayCount * 0.5) : -1;

    // Skip continuous opaque recess backing on the two pierced entrance facades so players see & walk straight inside
    const hasPortal = isMainFacade || rainbowDoors.some((d) => !d.isMain && Math.hypot(d.centerX - edge.midX, d.centerZ - edge.midZ) < 1.5);
    if (!hasPortal) {
      batcher.add(mats.darkRecess, unitBox, em, 0, groundShopH * 0.5, 0.05, 0, 0, 0, spanW, groundShopH, 0.14);
    }

    // Podium fascia beam & mezzanine slab overhang (world-meter UVs eliminate horizontal stretch)
    batcher.add(mats.concreteSlab, unitBox, em, 0, groundShopH + 0.18, 0.55, 0, 0, 0, edge.len + 0.65, 0.42, 1.25, 0.12);
    batcher.add(mats.concreteWall, unitBox, em, 0, groundShopH + mezzanineH * 0.5 + 0.1, 0.2, 0, 0, 0, spanW, mezzanineH - 0.25, 0.36, 0.12);
    // Mezzanine upper cornice overhang slab
    batcher.add(mats.concreteSlab, unitBox, em, 0, podiumH, 0.62, 0, 0, 0, edge.len + 1.05, 0.64, 1.52, 0.12);

    // Articulated mezzanine glazed commercial showroom windows (alternating warm lit offices & dusty daylight glass)
    const mezBayCount = Math.max(2, Math.round(spanW / 3.2));
    const mezBayW = (spanW - 0.4) / mezBayCount;
    for (let mi = 0; mi < mezBayCount; mi++) {
      const mx = -(spanW - 0.4) * 0.5 + (mi + 0.5) * mezBayW;
      const mezLit = (mi * 5 + edgeIdx * 3) % 4 === 0;
      batcher.add(mezLit ? mats.windowBayLit : mats.windowBayDay, unitBox, em, mx, groundShopH + mezzanineH * 0.54, 0.42, 0, 0, 0, mezBayW - 0.24, mezzanineH * 0.58, 0.08);
      // Slim dark iron mullion dividing each mezzanine window bay
      batcher.add(mats.wroughtIron, unitBox, em, mx, groundShopH + mezzanineH * 0.54, 0.47, 0, 0, 0, 0.06, mezzanineH * 0.58, 0.06);
    }
    for (let mi = 0; mi <= mezBayCount; mi++) {
      const mx = -(spanW - 0.4) * 0.5 + mi * mezBayW;
      batcher.add(mats.concreteSlab, unitBox, em, mx, groundShopH + mezzanineH * 0.54, 0.44, 0, 0, 0, 0.24, mezzanineH * 0.68, 0.28, 0.18);
    }

    // Shop dividing structural columns (dark granite clad)
    for (let sb = 0; sb <= shopBayCount; sb++) {
      const px = -spanW * 0.5 + sb * shopBayW;
      batcher.add(mats.plinthGranite, unitBox, em, px, groundShopH * 0.5, 0.34, 0, 0, 0, 0.44, groundShopH, 0.72);
    }

    // Individual ground-floor shops (each clickable/raycastable with interactiveShop metadata!)
    for (let sb = 0; sb < shopBayCount; sb++) {
      const sx = -spanW * 0.5 + (sb + 0.5) * shopBayW;
      const isEntrancePortal = sb === entranceBayIdx || (isMainFacade && entranceBayIdx >= 0 && sb === entranceBayIdx - 1);

      if (isEntrancePortal) {
        // Double-bay central Rainbow Centre Bazaar Entrance Portal (built once on entranceBayIdx)
        if (sb === entranceBayIdx) {
          const portalW = shopBayW * 2 - 0.45;
          const portalX = sx - shopBayW * 0.5;
          const portalH = groundShopH + 0.1;

          // Open pierced entrance frame (real hollow plaza interior visible directly beyond!)
          batcher.add(mats.wroughtIron, unitBox, em, portalX, portalH * 0.72, 0.34, 0, 0, 0, portalW * 0.9, 0.14, 0.16);
          // Recessed entrance side walls giving genuine walkthrough depth
          for (const side of [-1, 1]) {
            batcher.add(mats.plinthGranite, unitBox, em, portalX + side * (portalW * 0.45), portalH * 0.46, 0.85, 0, 0, 0, 0.28, portalH * 0.92, 1.35);
          }
          // Terracotta portal piers & deep projecting concrete canopy soffit
          batcher.add(mats.terracottaTrim, unitBox, em, portalX - portalW * 0.5, portalH * 0.5, 0.95, 0, 0, 0, 0.62, portalH + 0.45, 1.9);
          batcher.add(mats.terracottaTrim, unitBox, em, portalX + portalW * 0.5, portalH * 0.5, 0.95, 0, 0, 0, 0.62, portalH + 0.45, 1.9);
          batcher.add(mats.concreteSlab, unitBox, em, portalX, portalH + 0.32, 1.38, 0, 0, 0, portalW + 1.45, 0.68, 2.65, 0.14);
          // Small granite entry steps leading up from sidewalk
          batcher.add(mats.plinthGranite, unitBox, em, portalX, 0.16 - plinthH * 0.5, 1.95, 0, 0, 0, portalW + 0.4, 0.32, 0.85);

          // Main Entrance Landmark Banner ("RAINBOW CENTRE — SADDAR • KARACHI") cleanly proud of canopy fascia
          const bannerGeo = trackGeo(new THREE.BoxGeometry(portalW + 0.95, 1.54, 0.24));
          const bannerMesh = new THREE.Mesh(bannerGeo, mats.mainBannerMat);
          const bPos = localToWorld(edge, portalX, portalH + 1.36, 2.28);
          bannerMesh.position.set(bPos.x, bPos.y, bPos.z);
          bannerMesh.rotation.y = edge.yaw;
          bannerMesh.name = 'rainbow_main_entrance_banner';
          bannerMesh.castShadow = castShadows;
          group.add(bannerMesh);

          // Glowing entrance ceiling soffit downlights
          for (const dx of [-portalW * 0.28, 0, portalW * 0.28]) {
            batcher.add(mats.lanternMat, unitBox, em, portalX + dx, portalH - 0.12, 1.45, 0, 0, 0, 0.72, 0.12, 0.32);
          }

          // Street bollards protecting the pedestrian arcade entry
          for (const dx of [-portalW * 0.45, -portalW * 0.18, portalW * 0.18, portalW * 0.45]) {
            batcher.add(mats.wroughtIron, unitCyl, em, portalX + dx, 0.42 - plinthH * 0.5, 2.32, 0, 0, 0, 0.18, 0.88, 0.18);
          }

          // Night light anchor inside entrance portal
          const anchorPt = localToWorld(edge, portalX, 4.1, 3.2);
          worldNightLightAnchors.push({
            x: anchorPt.x,
            y: anchorPt.y,
            z: anchorPt.z,
            colorHex: 0xffc978,
            maxIntensity: 3.4,
            distance: 28,
          });
        }
        continue;
      }

      const catalogIdx = (sb + edgeIdx * 3) % SHOP_CATALOG.length;
      const entry = SHOP_CATALOG[catalogIdx];
      const bayInnerW = Math.max(1.5, shopBayW - 0.52);
      const shutterSeed = (sb * 7 + edgeIdx * 13) % 10;
      const status: 'open' | 'half_open' | 'closed' =
        shutterSeed < 5 ? 'open' : shutterSeed < 8 ? 'half_open' : 'closed';

      const worldCenter = localToWorld(edge, sx, groundShopH * 0.42, 0.55);
      if (
        !isMainFacade &&
        rainbowDoors.some((d) => !d.isMain && Math.hypot(worldCenter.x - d.centerX, worldCenter.z - d.centerZ) < shopBayW * 0.52)
      ) {
        continue;
      }
      const shopMeta: InteractiveShopMetadata = {
        id: `rainbow_shop_${edgeIdx}_${sb}`,
        name: entry.name,
        category: entry.category,
        phone: entry.phone,
        status,
        floor: 0,
        facadeIndex: edgeIdx,
        bayIndex: sb,
        widthMeters: Number(bayInnerW.toFixed(2)),
        worldCenter: {
          x: Number(worldCenter.x.toFixed(2)),
          y: Number(worldCenter.y.toFixed(2)),
          z: Number(worldCenter.z.toFixed(2)),
        },
        facingYaw: Number(edge.yaw.toFixed(4)),
        description: entry.description,
      };
      interactiveShops.push(shopMeta);

      // Individual raycastable shop hitbox/facade plane so future gameplay can pick any shop
      const shopH = groundShopH - 1.15;
      const shutterMat = mats.shutters[(sb + edgeIdx) % mats.shutters.length];
      const shopGroup = new THREE.Group();
      shopGroup.name = shopMeta.id;
      shopGroup.position.set(worldCenter.x, plinthH, worldCenter.z);
      shopGroup.rotation.y = edge.yaw;
      shopGroup.userData.interactiveShop = shopMeta;
      group.add(shopGroup);

      if (status === 'open') {
        const interiorGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH, 0.14));
        const interiorMesh = new THREE.Mesh(interiorGeo, mats.shopInteriorLit);
        interiorMesh.position.set(0, shopH * 0.5, -0.34);
        interiorMesh.name = `${shopMeta.id}_interior`;
        interiorMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(interiorMesh);

        const glassGeo = trackGeo(new THREE.BoxGeometry(bayInnerW - 0.12, shopH - 0.16, 0.05));
        const glassMesh = new THREE.Mesh(glassGeo, mats.shopGlass);
        glassMesh.position.set(0, shopH * 0.5, -0.14);
        glassMesh.name = `${shopMeta.id}_glass`;
        glassMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(glassMesh);

        // Raised rolled shutter housing drum tucked above doorway
        batcher.add(shutterMat, unitBox, em, sx, shopH + 0.12, 0.36, 0, 0, 0, bayInnerW + 0.06, 0.32, 0.28);
        // Dark timber/aluminum door mullions
        batcher.add(mats.woodTrim, shopDoorFrameGeo, em, sx, shopH * 0.5, 0.42, 0, 0, 0, 0.1, shopH, 0.12);
      } else if (status === 'half_open') {
        // Lower half open interior lit, upper half pulled-down corrugated shutter
        const openH = shopH * 0.5;
        const interiorGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, openH, 0.14));
        const interiorMesh = new THREE.Mesh(interiorGeo, mats.shopInteriorLit);
        interiorMesh.position.set(0, openH * 0.5, -0.34);
        interiorMesh.name = `${shopMeta.id}_interior`;
        interiorMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(interiorMesh);

        const shutterGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH - openH, 0.09));
        const shutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
        shutterMesh.position.set(0, openH + (shopH - openH) * 0.5, -0.18);
        shutterMesh.name = `${shopMeta.id}_shutter`;
        shutterMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(shutterMesh);
      } else {
        // Fully closed corrugated rolling shutter with side tracks
        const shutterGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH, 0.09));
        const shutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
        shutterMesh.position.set(0, shopH * 0.5, -0.18);
        shutterMesh.name = `${shopMeta.id}_shutter`;
        shutterMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(shutterMesh);
      }

      // Painted Saddar Fascia Signboard positioned cleanly above awning so 100% of text is readable
      const signH = 0.96;
      const signGeo = trackGeo(new THREE.BoxGeometry(shopBayW - 0.16, signH, 0.18));
      const signMesh = new THREE.Mesh(signGeo, mats.signMaterials[catalogIdx]);
      signMesh.position.set(0, groundShopH - signH * 0.5 - 0.04, 0.04);
      signMesh.name = `${shopMeta.id}_sign`;
      signMesh.userData.interactiveShop = shopMeta;
      shopGroup.add(signMesh);

      // Sloped striped canvas awning set strictly beneath the fascia signboard
      if (isMajorFacade && (status !== 'closed' || sb % 2 === 0)) {
        const awningMat = mats.awnings[(sb + edgeIdx) % mats.awnings.length];
        const awnW = shopBayW * 0.9;
        const awnD = 1.42;
        const awnY = 3.08;
        // Sloped canopy
        batcher.add(awningMat, awningSlopeGeo, em, sx, awnY, 1.02, 0.22, 0, 0, awnW, 1, awnD);
        // Hanging scalloped front valance
        batcher.add(awningMat, awningValanceGeo, em, sx, awnY - 0.27, 1.69, 0, 0, 0, awnW, 1, 1);
        // Steel diagonal support rods
        for (const side of [-1, 1]) {
          batcher.add(mats.wroughtIron, unitCyl, em, sx + side * (awnW * 0.43), awnY - 0.34, 0.92, 0.92, 0, 0, 0.045, 1.12, 0.045);
        }
      }

      // Ground arcade soffit strip light above open shops
      if (status === 'open') {
        batcher.add(mats.lanternMat, unitBox, em, sx, groundShopH - 1.05, 0.62, 0, 0, 0, 0.62, 0.09, 0.16);
      }

      // Periodic pooled night light anchors along street facades (kept lean for NearestLightPool)
      if (isMajorFacade && sb % 4 === 1) {
        const lightPt = localToWorld(edge, sx, 3.6, 2.5);
        worldNightLightAnchors.push({
          x: lightPt.x,
          y: lightPt.y,
          z: lightPt.z,
          colorHex: 0xffc670,
          maxIntensity: 2.35,
          distance: 22,
        });
      }

      shopSeq++;
    }

    // ---- UPPER 8 FLOORS: 1980s Karachi Concrete Brise-Soleil Fins, Open-Slat Balconies, AC Condensers ----
    const bayGroups = Math.max(2, Math.round(spanW / 5.4));
    const bayUnitW = spanW / bayGroups;

    // Full-height vertical structural concrete fins framing each bay (world-meter concrete UVs)
    for (let m = 0; m <= bayGroups; m++) {
      const mx = -spanW * 0.5 + m * bayUnitW;
      batcher.add(mats.concreteSlab, unitBox, em, mx, podiumH + towerH * 0.5 + 0.3, 0.48, 0, 0, 0, 0.52, towerH + 0.8, 1.02, 0.12);
    }

    for (let f = 0; f < upperFloors; f++) {
      const yBase = podiumH + f * floorH;
      // Continuous recessed dark corridor slot behind windows
      batcher.add(mats.darkRecess, unitBox, em, 0, yBase + floorH * 0.56, 0.08, 0, 0, 0, spanW - 0.2, floorH * 0.58, 0.12);

      // Deep cantilevered horizontal concrete sun-breaker slab (world-meter UVs eliminate horizontal stretch)
      batcher.add(mats.concreteSlab, unitBox, em, 0, yBase + floorH - 0.14, 0.52, 0, 0, 0, edge.len + 0.72, 0.34, 1.18, 0.12);
      // Lower spandrel sill ledge
      batcher.add(mats.concreteWall, unitBox, em, 0, yBase + 0.52, 0.24, 0, 0, 0, spanW, 0.98, 0.44, 0.12);

      for (let m = 0; m < bayGroups; m++) {
        const bx = -spanW * 0.5 + (m + 0.5) * bayUnitW;
        const winSeed = (f * 11 + m * 7 + edgeIdx * 5) % 13;
        const isLit = winSeed < 4; // Warm night apartment/office windows (~30% lit)
        const winW = Math.min(3.8, bayUnitW * 0.74);

        // Recessed glazed window unit (alternating day-reflected vs warm-lit)
        batcher.add(isLit ? mats.windowBayLit : mats.windowBayDay, unitBox, em, bx, yBase + floorH * 0.56, 0.18, 0, 0, 0, winW, floorH * 0.54, 0.08);
        // Subtle vertical concrete brise-soleil shade blade mid-bay
        if (bayUnitW >= 4.0) {
          batcher.add(mats.concreteSlab, unitBox, em, bx - winW * 0.52, yBase + floorH * 0.52, 0.46, 0, 0, 0, 0.16, floorH * 0.92, 0.82, 0.14);
        }

        // Open-slat wrought-iron balconies (staggered pattern authentic to Saddar flats)
        const hasBalcony = isMajorFacade && (f + m + edgeIdx) % 2 === 0 && bayUnitW >= 3.8;
        if (hasBalcony) {
          const balW = Math.min(4.2, bayUnitW * 0.78);
          const balDepth = 1.18;
          // Cantilevered balcony deck slab (world-meter UVs)
          batcher.add(mats.concreteSlab, unitBox, em, bx, yBase + 0.14, 0.72, 0, 0, 0, balW, 0.2, balDepth, 0.14);

          // Real OPEN-SLAT iron railing (top rail, bottom rail, vertical pickets — not a solid box!)
          const railFrontZ = 0.72 + balDepth * 0.5 - 0.08;
          const railH = 0.94;
          const railTopY = yBase + 0.24 + railH;
          batcher.add(mats.wroughtIron, unitBox, em, bx, railTopY, railFrontZ, 0, 0, 0, balW, 0.06, 0.06);
          batcher.add(mats.wroughtIron, unitBox, em, bx, yBase + 0.38, railFrontZ, 0, 0, 0, balW, 0.045, 0.045);
          // Side return rails
          for (const s of [-1, 1]) {
            batcher.add(mats.wroughtIron, unitBox, em, bx + s * (balW * 0.5 - 0.03), railTopY, 0.72, 0, 0, 0, 0.06, 0.06, balDepth);
          }
          // Vertical iron pickets across front
          const picketCount = Math.max(5, Math.round(balW / 0.38));
          for (let pk = 0; pk <= picketCount; pk++) {
            const px = bx - balW * 0.5 + (pk / picketCount) * balW;
            batcher.add(mats.wroughtIron, unitBox, em, px, yBase + 0.24 + railH * 0.5, railFrontZ, 0, 0, 0, 0.035, railH, 0.035);
          }

          // Occasional terracotta planter box with foliage on balconies
          if ((f + m * 3) % 5 === 0) {
            batcher.add(mats.terracottaTrim, unitBox, em, bx - balW * 0.28, yBase + 0.42, railFrontZ - 0.22, 0, 0, 0, 0.92, 0.34, 0.32);
            batcher.add(mats.planterGreen, unitBox, em, bx - balW * 0.28, yBase + 0.68, railFrontZ - 0.22, 0, 0, 0, 0.86, 0.28, 0.28);
          }
        }

        // Protruding Split-AC Condenser Units mounted cleanly on solid facade spandrels (avoiding iron railing pickets!)
        if (!hasBalcony && (f * 3 + m * 5 + edgeIdx) % 3 !== 0) {
          const acX = bx + (m % 2 === 0 ? 1 : -1) * Math.min(1.55, bayUnitW * 0.28);
          const acY = yBase + 0.68;
          const acZ = 0.64;
          batcher.add(mats.acHousing, unitBox, em, acX, acY, acZ, 0, 0, 0, 0.84, 0.56, 0.38);
          // Front textured circular fan grille plane
          batcher.add(mats.acGrille, unitPlane, em, acX, acY, acZ + 0.195, 0, 0, 0, 0.82, 0.54, 1);
          // Steel wall brackets beneath AC
          for (const bs of [-0.28, 0.28]) {
            batcher.add(mats.wroughtIron, unitBox, em, acX + bs, acY - 0.31, acZ - 0.02, 0, 0, 0, 0.06, 0.05, 0.46);
          }
          // Vertical white PVC condensate drip pipe
          batcher.add(mats.acHousing, unitCyl, em, acX + 0.38, acY - 0.52, acZ - 0.08, 0, 0, 0, 0.038, 0.62, 0.038);
        }
      }
    }

    // ---- ROOFTOP PERIMETER PARAPET & COPING (world-meter concrete UVs) ----
    batcher.add(mats.concreteWall, unitBox, em, 0, totalH + 0.68, 0.08, 0, 0, 0, edge.len + 0.4, 1.36, 0.42, 0.12);
    batcher.add(mats.plinthGranite, unitBox, em, 0, totalH + 1.4, 0.08, 0, 0, 0, edge.len + 0.56, 0.18, 0.56, 0.18);

    // ---- DROOPING BLACK SADDAR UTILITY CABLES along podium soffit ----
    if (isMajorFacade) {
      const sagSegments = 10;
      const segW = (edge.len * 0.92) / sagSegments;
      for (const cableY of [podiumH - 0.55, podiumH + 0.42]) {
        for (let si = 0; si < sagSegments; si++) {
          const t0 = si / sagSegments;
          const t1 = (si + 1) / sagSegments;
          const tm = (t0 + t1) * 0.5;
          const x0 = -edge.len * 0.46 + t0 * edge.len * 0.92;
          const x1 = -edge.len * 0.46 + t1 * edge.len * 0.92;
          const sag0 = Math.sin(t0 * Math.PI * 2) ** 2 * 0.42;
          const sag1 = Math.sin(t1 * Math.PI * 2) ** 2 * 0.42;
          const ym = cableY - (sag0 + sag1) * 0.5;
          const slope = Math.atan2(-(sag1 - sag0), x1 - x0);
          batcher.add(mats.cableMat, unitCyl, em, (x0 + x1) * 0.5, ym, 0.98 + (tm - 0.5) * 0.05, 0, 0, slope + Math.PI * 0.5, 0.055, segW * 1.04, 0.055);
        }
      }
    }
  });

  // 5. ROOFTOP MECHANICAL PENTHOUSE, ELEVATED TWIN WATER TANKS, SATELLITE DISHES, TELECOM MAST & ICONIC LANDMARK BILLBOARD
  const frame = computeOrientedFrameFromFootprint(clean);
  const findSafePoint = (w: number, d: number, biasX: number = 0, biasZ: number = 0) => {
    const candidates: Array<{ x: number; z: number }> = [
      { x: frame.centerX + biasX, z: frame.centerZ + biasZ },
      { x: frame.centerX, z: frame.centerZ },
    ];
    for (let u = -0.3; u <= 0.3; u += 0.15) {
      for (let v = -0.3; v <= 0.3; v += 0.15) {
        candidates.push({
          x: frame.centerX + Math.cos(frame.yawRadians) * (u * frame.widthU) - Math.sin(frame.yawRadians) * (v * frame.depthV),
          z: frame.centerZ + Math.sin(frame.yawRadians) * (u * frame.widthU) + Math.cos(frame.yawRadians) * (v * frame.depthV),
        });
      }
    }
    const minMargin = Math.hypot(w, d) * 0.42 + 1.0;
    for (const pt of candidates) {
      if (pointInPolygonXZ(pt, clean) && pointToRingDist(pt, clean) >= minMargin) {
        return pt;
      }
    }
    return { x: frame.centerX, z: frame.centerZ };
  };

  const roofPt = findSafePoint(12, 9);
  const roofMat = new THREE.Matrix4().compose(
    new THREE.Vector3(roofPt.x, roofY, roofPt.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), frame.yawRadians),
    new THREE.Vector3(1, 1, 1),
  );

  // Stair-tower penthouse / mumty
  const pW = Math.min(13.5, Math.max(8, frame.widthU * 0.34));
  const pD = Math.min(9.5, Math.max(6.5, frame.depthV * 0.34));
  const pH = 4.6;
  batcher.add(mats.concreteWall, unitBox, roofMat, 0, pH * 0.5, 0, 0, 0, 0, pW, pH, pD);
  batcher.add(mats.plinthGranite, unitBox, roofMat, 0, pH + 0.22, 0, 0, 0, 0, pW + 0.65, 0.44, pD + 0.65);
  // Penthouse louver vents & service door
  batcher.add(mats.darkRecess, unitBox, roofMat, 0, pH * 0.55, pD * 0.5 + 0.04, 0, 0, 0, 2.8, 1.4, 0.14);
  batcher.add(mats.wroughtIron, unitBox, roofMat, -pW * 0.28, 1.1, pD * 0.5 + 0.05, 0, 0, 0, 1.15, 2.2, 0.12);

  // Twin Elevated Ribbed Water Tanks on Steel Column Stands
  for (const dx of [-pW * 0.26, pW * 0.26]) {
    const standH = 2.15;
    // 4 steel support legs per tank
    for (const lx of [-1.05, 1.05]) {
      for (const lz of [-1.05, 1.05]) {
        batcher.add(mats.steelGalv, unitBox, roofMat, dx + lx, pH + 0.44 + standH * 0.5, lz, 0, 0, 0, 0.22, standH, 0.22);
      }
    }
    // Cross deck plate
    batcher.add(mats.steelGalv, unitBox, roofMat, dx, pH + 0.44 + standH, 0, 0, 0, 0, 2.9, 0.24, 2.9);
    // Cylindrical tank body with horizontal stiffening ribs & domed lid
    const tankBaseY = pH + 0.44 + standH + 0.12;
    batcher.add(mats.waterTankMat, unitCyl, roofMat, dx, tankBaseY + 1.35, 0, 0, 0, 0, 3.0, 2.7, 3.0);
    for (const ry of [0.5, 1.35, 2.2]) {
      batcher.add(mats.steelGalv, unitCyl, roofMat, dx, tankBaseY + ry, 0, 0, 0, 0, 3.12, 0.12, 3.12);
    }
    batcher.add(mats.plinthGranite, unitCyl, roofMat, dx, tankBaseY + 2.78, 0, 0, 0, 0, 3.16, 0.22, 3.16);
  }
  // Connecting horizontal water header pipe between twin tanks
  batcher.add(mats.steelGalv, unitCyl, roofMat, 0, pH + 3.15, 0, 0, 0, Math.PI * 0.5, 0.24, pW * 0.52, 0.24);

  // Steel Lattice Telecom Mast with red aviation warning beacon
  const mastH = 8.4;
  const mastBaseY = pH + 0.44;
  for (const lx of [-0.36, 0.36]) {
    for (const lz of [-0.36, 0.36]) {
      batcher.add(mats.steelGalv, unitCyl, roofMat, lx, mastBaseY + mastH * 0.5, lz, 0, 0, 0, 0.09, mastH, 0.09);
    }
  }
  for (let tier = 1; tier <= 5; tier++) {
    const ty = mastBaseY + (tier / 5.5) * mastH;
    batcher.add(mats.steelGalv, unitBox, roofMat, 0, ty, 0.36, 0, 0, 0, 0.78, 0.07, 0.07);
    batcher.add(mats.steelGalv, unitBox, roofMat, 0, ty, -0.36, 0, 0, 0, 0.78, 0.07, 0.07);
    batcher.add(mats.steelGalv, unitBox, roofMat, 0.36, ty, 0, 0, 0, 0, 0.07, 0.07, 0.78);
    batcher.add(mats.steelGalv, unitBox, roofMat, -0.36, ty, 0, 0, 0, 0, 0.07, 0.07, 0.78);
  }
  // Microwave drum antennas
  batcher.add(mats.dishMat, unitCyl, roofMat, 0.52, mastBaseY + mastH * 0.65, 0, 0, 0, Math.PI * 0.5, 0.9, 0.32, 0.9);
  batcher.add(mats.dishMat, unitCyl, roofMat, -0.48, mastBaseY + mastH * 0.8, 0.25, Math.PI * 0.5, 0, 0, 0.75, 0.28, 0.75);

  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.28, 10, 8));
  const beaconMesh = new THREE.Mesh(beaconGeo, mats.beaconMat);
  const beaconWorld = new THREE.Vector3(0, mastBaseY + mastH + 0.32, 0).applyMatrix4(roofMat);
  beaconMesh.position.copy(beaconWorld);
  beaconMesh.name = 'rainbow_rooftop_beacon';
  group.add(beaconMesh);
  worldNightLightAnchors.push({
    x: beaconWorld.x,
    y: beaconWorld.y,
    z: beaconWorld.z,
    colorHex: 0xff2814,
    maxIntensity: 3.2,
    distance: 26,
  });

  // Parabolic Rooftop Satellite Dishes + Roof AC Chiller Units & Piping
  const dishGeo = new THREE.SphereGeometry(0.95, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.38);
  for (const [dx, dz, yaw] of [
    [-pW * 0.42, pD * 0.48, -0.6],
    [pW * 0.42, -pD * 0.42, 0.8],
    [pW * 0.15, pD * 0.58, -1.1],
  ]) {
    batcher.add(mats.steelGalv, unitCyl, roofMat, dx, 0.75, dz, 0, 0, 0, 0.14, 1.5, 0.14);
    batcher.add(mats.dishMat, dishGeo, roofMat, dx, 1.55, dz, -0.95, yaw, 0, 1, 1, 1);
  }
  // Rooftop HVAC chiller banks & supply piping flanking penthouse
  for (const side of [-1, 1]) {
    batcher.add(mats.acHousing, unitBox, roofMat, side * (pW * 0.66), 0.72, -1.8, 0, 0, 0, 2.2, 1.35, 1.5);
    batcher.add(mats.acGrille, unitPlane, roofMat, side * (pW * 0.66), 1.41, -1.8, -Math.PI * 0.5, 0, 0, 1.9, 1.2, 1);
    batcher.add(mats.steelGalv, unitCyl, roofMat, side * (pW * 0.46), 0.25, 0.4, Math.PI * 0.5, 0, 0, 0.16, pD * 1.15, 0.16);
    // Raised brick/concrete stair bulkhead vent stack
    batcher.add(mats.concreteSlab, unitBox, roofMat, side * (pW * 0.72), 0.48, 2.4, 0, 0, 0, 1.4, 0.96, 1.4, 0.18);
  }

  // Iconic Rooftop Illuminated Steel-Truss "RAINBOW CENTRE" Billboard facing Empress Market
  const mainEdge = edges[mainEntranceEdgeIdx];
  if (mainEdge) {
    const signW = Math.min(20, Math.max(13, mainEdge.len * 0.38));
    const signH = 4.6;
    const signY = roofY + 3.8;
    const sPos = localToWorld(mainEdge, 0, 0, -1.25);
    const signWorldMat = new THREE.Matrix4().compose(
      new THREE.Vector3(sPos.x, signY, sPos.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), mainEdge.yaw),
      new THREE.Vector3(1, 1, 1),
    );
    // Steel truss legs anchored into rooftop parapet zone
    for (let lx = -signW * 0.44; lx <= signW * 0.45; lx += signW * 0.22) {
      batcher.add(mats.steelGalv, unitBox, signWorldMat, lx, -signH * 0.5 - 1.2, -0.45, 0, 0, 0, 0.28, 3.6, 0.28);
      batcher.add(mats.steelGalv, unitBox, signWorldMat, lx, -signH * 0.5 - 1.0, -1.65, 0.48, 0, 0, 0.22, 3.4, 0.22);
    }
    batcher.add(mats.wroughtIron, unitBox, signWorldMat, 0, 0, -0.22, 0, 0, 0, signW + 0.4, signH + 0.4, 0.28);
    // Billboard lower service catwalk & 4 projecting floodlight arms
    batcher.add(mats.steelGalv, unitBox, signWorldMat, 0, -signH * 0.5 - 0.16, 0.72, 0, 0, 0, signW + 0.2, 0.12, 0.95);
    for (const fx of [-signW * 0.36, -signW * 0.12, signW * 0.12, signW * 0.36]) {
      batcher.add(mats.wroughtIron, unitBox, signWorldMat, fx, -signH * 0.5 - 0.18, 1.32, 0, 0, 0, 0.08, 0.08, 1.15);
      batcher.add(mats.lanternMat, unitBox, signWorldMat, fx, -signH * 0.5 - 0.08, 1.82, 0.45, 0, 0, 0.42, 0.16, 0.24);
    }

    const roofSignGeo = trackGeo(new THREE.BoxGeometry(signW, signH, 0.24));
    const roofSignMesh = new THREE.Mesh(roofSignGeo, mats.roofBannerMat);
    roofSignMesh.position.set(sPos.x, signY, sPos.z);
    roofSignMesh.rotation.y = mainEdge.yaw;
    roofSignMesh.name = 'rainbow_rooftop_landmark_sign';
    roofSignMesh.castShadow = castShadows;
    group.add(roofSignMesh);
  }

  // Dispose temporary unit prototypes
  unitBox.dispose();
  unitCyl.dispose();
  unitPlane.dispose();
  shopDoorFrameGeo.dispose();
  awningSlopeGeo.dispose();
  awningValanceGeo.dispose();
  dishGeo.dispose();

  // Merge all static batches cleanly into minimal draw calls
  const castShadowMats = new Set<THREE.Material>([
    mats.concreteSlab,
    mats.concreteWall,
    mats.plinthGranite,
    mats.waterTankMat,
    mats.terracottaTrim,
  ]);
  batcher.flush(group, trackGeo, castShadowMats, castShadows);

  // Night lighting factor updater (modulates signage, shop interiors, upper lit windows, lanterns, beacon)
  const setNightFactor = (rawNight: number): void => {
    const n = Math.max(0, Math.min(1, rawNight));
    mats.shopInteriorLit.emissiveIntensity = 0.25 + n * 1.15;
    mats.windowBayLit.emissiveIntensity = 0.08 + n * 1.05;
    mats.mainBannerMat.emissiveIntensity = 0.1 + n * 0.95;
    mats.roofBannerMat.emissiveIntensity = 0.18 + n * 1.18;
    mats.lanternMat.emissiveIntensity = 0.2 + n * 1.5;
    mats.beaconMat.emissiveIntensity = 0.9 + n * 2.2;
    for (const sm of mats.signMaterials) {
      sm.emissiveIntensity = 0.04 + n * 0.62;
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
