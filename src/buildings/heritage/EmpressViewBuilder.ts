import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type { InteractiveShopMetadata } from './RainbowCentreBuilder';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  buildEmpressViewHollowInterior,
  type EmpressViewInteractiveRig,
} from './EmpressViewInteriorBuilder';
import { resolveEmpressViewDoorSpecs } from './empressViewDoors';

export interface EmpressViewBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  setNightFactor: (nightFactor: number) => void;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveShops: InteractiveShopMetadata[];
  interactiveRig?: EmpressViewInteractiveRig;
}

export interface EmpressViewBuildOptions {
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

const EMPRESS_VIEW_SHOPS: readonly ShopCatalogEntry[] = [
  {
    name: 'EMPRESS TAILORS',
    category: 'tailoring',
    phone: '021-35671802',
    bgHex: '#4f2422',
    accentHex: '#dfae48',
    textHex: '#fff4de',
    subHex: '#f1cc7a',
    description: 'Bespoke safari suits, sherwanis, kurta shalwar alterations, and suiting fabric.',
  },
  {
    name: 'SADDAR PHOTO STUDIO',
    category: 'photography',
    phone: '021-35684091',
    bgHex: '#1c3a57',
    accentHex: '#e29f38',
    textHex: '#f6f2e8',
    subHex: '#a9d2ed',
    description: 'Passport portraits, 35mm film developing, framed prints, and camera accessories.',
  },
  {
    name: 'KARACHI MEDICAL STORE',
    category: 'pharmacy',
    phone: '021-35662317',
    bgHex: '#184b3e',
    accentHex: '#d9c068',
    textHex: '#f4f7f2',
    subHex: '#9ee0c9',
    description: 'Allopathic medicines, blood pressure kits, first-aid supplies, and bandages.',
  },
  {
    name: 'PAKISTAN DRY CLEANERS',
    category: 'services',
    phone: '021-35678419',
    bgHex: '#2c3244',
    accentHex: '#d67845',
    textHex: '#f7f1e5',
    subHex: '#f0b892',
    description: 'Steam pressing, woolen coat dry cleaning, curtain laundering, and starching.',
  },
  {
    name: 'MEHRAN HARDWARE',
    category: 'hardware',
    phone: '021-35680924',
    bgHex: '#5c3c22',
    accentHex: '#eab245',
    textHex: '#fff3db',
    subHex: '#f2ca7d',
    description: 'Padlocks, brass door handles, masonry tools, paint brushes, and PVC fittings.',
  },
  {
    name: 'ZIA ELECTRONICS',
    category: 'electronics',
    phone: '021-35687150',
    bgHex: '#20313d',
    accentHex: '#3fa7b8',
    textHex: '#eef6f8',
    subHex: '#9be2ee',
    description: 'Ceiling fans, voltage stabilizers, LED bulbs, extension cords, and iron repair.',
  },
  {
    name: 'NASEEM SPICE & NUT',
    category: 'groceries',
    phone: '021-35665109',
    bgHex: '#6c2b1e',
    accentHex: '#e6b44a',
    textHex: '#fff4df',
    subHex: '#f5cf84',
    description: 'Whole spices, saffron tins, roasted cashews, Peshawari raisins, and tea leaves.',
  },
  {
    name: 'AL-NOOR BARBER SALON',
    category: 'salon',
    phone: '021-35673382',
    bgHex: '#2e2740',
    accentHex: '#d58c44',
    textHex: '#f7f1e7',
    subHex: '#e7bc86',
    description: 'Classic Saddar barber chairs, hot towel shaves, hair tonics, and grooming.',
  },
];

const EMPRESS_MARKET_TARGET = { x: -19.55, z: -31.78 };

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

interface EmpressViewMaterials {
  all: THREE.Material[];
  stuccoWall: THREE.MeshStandardMaterial;
  terracottaDado: THREE.MeshStandardMaterial;
  concreteSlab: THREE.MeshStandardMaterial;
  plinthGranite: THREE.MeshStandardMaterial;
  apronStone: THREE.MeshStandardMaterial;
  darkRecess: THREE.MeshStandardMaterial;
  windowGrilledDay: THREE.MeshStandardMaterial;
  windowGrilledLit: THREE.MeshStandardMaterial;
  shopInteriorLit: THREE.MeshStandardMaterial;
  shopGlass: THREE.MeshStandardMaterial;
  shutters: THREE.MeshStandardMaterial[];
  awnings: THREE.MeshStandardMaterial[];
  signMaterials: THREE.MeshStandardMaterial[];
  lobbyBannerMat: THREE.MeshStandardMaterial;
  roofBannerMat: THREE.MeshStandardMaterial;
  wroughtIron: THREE.MeshStandardMaterial;
  steelGalv: THREE.MeshStandardMaterial;
  acHousing: THREE.MeshStandardMaterial;
  acGrille: THREE.MeshStandardMaterial;
  waterTankMat: THREE.MeshStandardMaterial;
  tankPlasticMat: THREE.MeshStandardMaterial;
  dishMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  lanternMat: THREE.MeshStandardMaterial;
  cableMat: THREE.MeshStandardMaterial;
  planterTerracotta: THREE.MeshStandardMaterial;
  planterGreen: THREE.MeshStandardMaterial;
  laundryCloth: THREE.MeshStandardMaterial;
  woodTrim: THREE.MeshStandardMaterial;
  roofDeck: THREE.MeshStandardMaterial;
}

function createEmpressStuccoMaterials(
  size: number,
  anisotropy: number,
): {
  stucco: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  slab: THREE.MeshStandardMaterial;
} {
  const stuccoAlbedo = new Uint8Array(size * size * 4);
  const terraAlbedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable(u, v, 4, 211);
      const mid = fbmTileable(u, v, 14, 317);
      const grain = tileableNoise(u, v, 52, 433);
      // Monsoon rain wash & sill pollution grime characteristic of tall 1980s Karachi flats (no wormy contour lines)
      const streak =
        Math.pow(
          Math.max(0, tileableNoise(u, v * 0.16, 18, 541) * 0.68 + tileableNoise(u, v * 0.1, 38, 653) * 0.32 - 0.42),
          1.55,
        ) * 1.45;
      const sillDirt = Math.pow(Math.max(0, 1 - Math.abs((v * 4) % 1 - 0.06) * 6.0), 2.2) * 0.24;
      const formworkSeam = Math.abs(((v * 6) % 1) - 0.5) > 0.486 ? 0.12 : 0;
      const grime = Math.min(0.68, streak * 0.56 + sillDirt * 0.42 + (1 - macro) * 0.18 + formworkSeam);

      const idx = (y * size + x) * 4;
      // Warm sun-baked cream-ochre Karachi apartment stucco
      stuccoAlbedo[idx] = clampByte(208 + (macro - 0.5) * 24 + (mid - 0.5) * 15 + (grain - 0.5) * 12 - grime * 60);
      stuccoAlbedo[idx + 1] = clampByte(190 + (macro - 0.5) * 22 + (mid - 0.5) * 13 + (grain - 0.5) * 11 - grime * 56);
      stuccoAlbedo[idx + 2] = clampByte(164 + (macro - 0.5) * 19 + (mid - 0.5) * 11 + (grain - 0.5) * 9 - grime * 48);
      stuccoAlbedo[idx + 3] = 255;

      // Sun-bleached muted terracotta-brown balcony dado plaster (classic Saddar residential contrast)
      terraAlbedo[idx] = clampByte(168 + (macro - 0.5) * 22 + (mid - 0.5) * 14 - grime * 48);
      terraAlbedo[idx + 1] = clampByte(120 + (macro - 0.5) * 17 + (mid - 0.5) * 11 - grime * 40);
      terraAlbedo[idx + 2] = clampByte(96 + (macro - 0.5) * 15 + (mid - 0.5) * 9 - grime * 34);
      terraAlbedo[idx + 3] = 255;

      height[y * size + x] = 0.55 + (mid - 0.5) * 0.28 + (grain - 0.5) * 0.18 - formworkSeam * 0.45 - grime * 0.08;

      const rv = clampByte((0.86 + grime * 0.12 + (grain - 0.5) * 0.06) * 255);
      rough[idx] = rv;
      rough[idx + 1] = rv;
      rough[idx + 2] = rv;
      rough[idx + 3] = 255;

      const aov = clampByte((0.95 - grime * 0.26 - formworkSeam * 0.25) * 255);
      ao[idx] = aov;
      ao[idx + 1] = aov;
      ao[idx + 2] = aov;
      ao[idx + 3] = 255;
    }
  }

  const stuccoMap = makeDataTex(stuccoAlbedo, size, size, true, anisotropy);
  const terraMap = makeDataTex(terraAlbedo, size, size, true, anisotropy);
  const normalMap = buildNormalDataTexture(height, size, size, 3.0, anisotropy);
  const roughnessMap = makeDataTex(rough, size, size, false, anisotropy);
  const aoMap = makeDataTex(ao, size, size, false, anisotropy);

  const stucco = new THREE.MeshStandardMaterial({
    name: 'empress_view_stucco_wall',
    map: stuccoMap,
    normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap,
    aoMap,
    aoMapIntensity: 0.55,
    roughness: 0.94,
    metalness: 0.03,
  });

  const terracotta = new THREE.MeshStandardMaterial({
    name: 'empress_view_terracotta_dado',
    map: terraMap,
    normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap,
    aoMap,
    aoMapIntensity: 0.5,
    roughness: 0.92,
    metalness: 0.03,
  });

  const slab = new THREE.MeshStandardMaterial({
    name: 'empress_view_concrete_slab',
    color: new THREE.Color('#cfc6b7'),
    map: stuccoMap,
    normalMap,
    roughnessMap,
    roughness: 0.95,
    metalness: 0.04,
  });

  return { stucco, terracotta, slab };
}

function createGrilledApartmentWindowMaterial(lit: boolean, anisotropy: number): THREE.MeshStandardMaterial {
  const s = 128;
  const data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      // Aluminum sliding sash + authentic Karachi wrought-iron apartment security grille bars
      const outerFrame = u < 0.05 || u > 0.95 || v < 0.06 || v > 0.94 || Math.abs(u - 0.5) < 0.028;
      const grilleV = Math.abs(((u * 8) % 1) - 0.5) < 0.055;
      const grilleH = Math.abs(((v * 4) % 1) - 0.5) < 0.045;
      const curtain = u < 0.24 || u > 0.76;
      const p = (y * s + x) * 4;
      if (outerFrame || grilleV || grilleH) {
        const shade = outerFrame ? 64 : 42;
        data[p] = shade;
        data[p + 1] = shade + 2;
        data[p + 2] = shade + 4;
      } else if (lit) {
        const glow = (curtain ? 0.62 : 0.96) * (0.76 + v * 0.24);
        data[p] = clampByte(244 * glow);
        data[p + 1] = clampByte(196 * glow);
        data[p + 2] = clampByte(120 * glow);
      } else {
        const sky = curtain ? 0.52 : 0.78 + v * 0.3;
        data[p] = clampByte((curtain ? 74 : 38) * sky);
        data[p + 1] = clampByte((curtain ? 66 : 48) * sky);
        data[p + 2] = clampByte((curtain ? 58 : 58) * sky);
      }
      data[p + 3] = 255;
    }
  }
  const tex = makeDataTex(data, s, s, true, anisotropy, false);
  return new THREE.MeshStandardMaterial({
    name: lit ? 'empress_view_win_lit' : 'empress_view_win_day',
    map: tex,
    emissive: new THREE.Color(lit ? '#ffca78' : '#000000'),
    emissiveMap: lit ? tex : null,
    emissiveIntensity: lit ? 0.35 : 0.0,
    roughness: lit ? 0.44 : 0.28,
    metalness: 0.2,
  });
}

function createCorrugatedShutterMaterial(hex: string, anisotropy: number, idx: number): THREE.MeshStandardMaterial {
  const s = 128;
  const [br, bg, bb] = hexToRgb(hex);
  const data = new Uint8Array(s * s * 4);
  const height = new Float32Array(s * s);
  for (let y = 0; y < s; y++) {
    const v = y / s;
    const slatPhase = (v * 32) % 1;
    const slat = Math.sin(slatPhase * Math.PI);
    const bottomRust = Math.pow(Math.max(0, 1 - v * 3.2), 1.8);
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const n = fbmTileable(u, v, 8, 911 + idx * 23);
      const rm = Math.min(0.85, Math.max(0, bottomRust * (0.42 + n * 0.8) - 0.22));
      const p = (y * s + x) * 4;
      data[p] = clampByte(br * (0.85 + slat * 0.2) * (1 - rm) + 112 * rm);
      data[p + 1] = clampByte(bg * (0.85 + slat * 0.2) * (1 - rm) + 62 * rm);
      data[p + 2] = clampByte(bb * (0.85 + slat * 0.2) * (1 - rm) + 38 * rm);
      data[p + 3] = 255;
      height[y * s + x] = slat * 0.72;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: `empress_view_shutter_${idx}`,
    map: makeDataTex(data, s, s, true, anisotropy),
    normalMap: buildNormalDataTexture(height, s, s, 5.5, anisotropy),
    roughness: 0.76,
    metalness: 0.54,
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
      const stripe = Math.floor(u * 10) % 2 === 0;
      const weave = tileableNoise(u, v, 30, 1201 + idx * 13) * 0.1 - 0.05;
      const dust = (1 - v) * 0.16;
      const p = (y * w + x) * 4;
      data[p] = clampByte((stripe ? ar : br) * (0.94 + weave - dust));
      data[p + 1] = clampByte((stripe ? ag : bg) * (0.94 + weave - dust));
      data[p + 2] = clampByte((stripe ? ab : bb) * (0.94 + weave - dust));
      data[p + 3] = 255;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: `empress_view_awning_${idx}`,
    map: makeDataTex(data, w, h, true, anisotropy),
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
      ctx.fillStyle = entry.bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = entry.accentHex;
      ctx.fillRect(0, 0, w, 10);
      ctx.fillRect(0, h - 10, w, 10);
      ctx.strokeStyle = entry.accentHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 12, w - 16, h - 24);
      ctx.fillStyle = entry.textHex;
      ctx.font = 'bold 33px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(entry.name, w * 0.5, h * 0.44);
      ctx.fillStyle = entry.subHex;
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`${entry.category.toUpperCase()}  •  TEL: ${entry.phone}`, w * 0.5, h * 0.75);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        const stripe = pyTop < 10 || pyTop >= h - 10;
        const borderY = (pyTop >= 12 && pyTop <= 16) || (pyTop >= h - 16 && pyTop <= h - 12);
        for (let x = 0; x < w; x++) {
          const borderX = (x >= 8 && x <= 14) || (x >= w - 14 && x <= w - 8);
          const p = (y * w + x) * 4;
          if (stripe || borderY || borderX) {
            data[p] = ar; data[p + 1] = ag; data[p + 2] = ab;
          } else {
            data[p] = br; data[p + 1] = bg; data[p + 2] = bb;
          }
          data[p + 3] = 255;
        }
      }
      drawBitmapText(data, w, h, entry.name.slice(0, 18), w * 0.5, 48, 4, 4, [tr, tg, tb]);
      drawBitmapText(data, w, h, entry.phone, w * 0.5, 92, 3, 3, [sr, sg, sb]);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: `empress_view_sign_${idx}`,
    map: tex,
    emissive: new THREE.Color('#ffdfb4'),
    emissiveMap: tex,
    emissiveIntensity: 0.08,
    roughness: 0.62,
    metalness: 0.12,
  });
}

function createEmpressViewBannerMaterial(isRoof: boolean, anisotropy: number): THREE.MeshStandardMaterial {
  const w = 1024;
  const h = isRoof ? 256 : 192;
  const bgHex = isRoof ? '#3c1f1c' : '#243a31';
  const [br, bg, bb] = hexToRgb(bgHex);
  const [ar, ag, ab] = hexToRgb('#e2b354');

  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e2b354';
      ctx.fillRect(0, 0, w, 12);
      ctx.fillRect(0, h - 12, w, 12);
      ctx.strokeStyle = '#e2b354';
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 22, w - 36, h - 44);
      ctx.fillStyle = '#fbf3df';
      ctx.font = `bold ${isRoof ? 86 : 68}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('EMPRESS VIEW', w * 0.5, h * 0.43);
      ctx.fillStyle = '#f2cc7c';
      ctx.font = `bold ${isRoof ? 30 : 24}px Arial, sans-serif`;
      ctx.fillText('RESIDENCY & SHOPPING CENTRE  •  SADDAR', w * 0.5, h * 0.76);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const pyTop = h - 1 - y;
        const bar = pyTop < 14 || pyTop >= h - 14;
        for (let x = 0; x < w; x++) {
          const borderX = (x >= 16 && x <= 26) || (x >= w - 26 && x <= w - 16);
          const p = (y * w + x) * 4;
          if (bar || borderX) {
            data[p] = ar; data[p + 1] = ag; data[p + 2] = ab;
          } else {
            data[p] = br; data[p + 1] = bg; data[p + 2] = bb;
          }
          data[p + 3] = 255;
        }
      }
      drawBitmapText(data, w, h, 'EMPRESS VIEW', w * 0.5, h * 0.42, isRoof ? 11 : 8, isRoof ? 11 : 8, [251, 243, 223]);
      drawBitmapText(data, w, h, 'SADDAR SHOPPING CENTRE', w * 0.5, h * 0.76, isRoof ? 4 : 3, isRoof ? 4 : 3, [242, 204, 124]);
      return data;
    },
    true,
    anisotropy,
    false,
  );

  return new THREE.MeshStandardMaterial({
    name: isRoof ? 'empress_view_roof_banner' : 'empress_view_lobby_banner',
    map: tex,
    emissive: new THREE.Color('#ffdfa4'),
    emissiveMap: tex,
    emissiveIntensity: isRoof ? 0.22 : 0.14,
    roughness: 0.48,
    metalness: 0.14,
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
      const isShelf = (v * 6) % 1 < 0.1;
      const itemSeed = tileableNoise(u, shelfRow * 0.17, 16, 1901);
      const warm = Math.max(0.28, 1 - Math.abs(u - 0.5) * 0.9) * (0.45 + v * 0.55);
      const tube = v > 0.85 && v < 0.92 && u > 0.18 && u < 0.82 ? 1 : 0;
      let r = 84 * warm;
      let g = 66 * warm;
      let b = 46 * warm;
      if (isShelf && v > 0.18 && v < 0.84) {
        r = 64; g = 46; b = 32;
      } else if (v > 0.18 && v < 0.82 && itemSeed > 0.34) {
        const pal: [number, number, number][] = [
          [178, 114, 62],
          [72, 126, 148],
          [158, 72, 68],
          [194, 174, 118],
        ];
        const [pr, pg, pb] = pal[(Math.floor(u * 12) + shelfRow * 3) % 4];
        r = pr * warm; g = pg * warm; b = pb * warm;
      } else if (v <= 0.18) {
        r = 124 * warm; g = 104 * warm; b = 82 * warm;
      }
      if (tube > 0) {
        r = 255; g = 242; b = 202;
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
    name: 'empress_view_shop_interior_lit',
    map: tex,
    emissive: new THREE.Color('#ffcf84'),
    emissiveMap: tex,
    emissiveIntensity: 0.45,
    roughness: 0.72,
    metalness: 0.05,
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
        data[p] = c; data[p + 1] = c; data[p + 2] = c + 2;
      } else if (isLouver) {
        data[p] = 88; data[p + 1] = 86; data[p + 2] = 80;
      } else {
        data[p] = 204; data[p + 1] = 198; data[p + 2] = 186;
      }
      data[p + 3] = 255;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'empress_view_ac_grille',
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
      const n = fbmTileable(u, v, 8, 2201);
      const seam = Math.abs(((u * 4) % 1) - 0.5) > 0.49 || Math.abs(((v * 3) % 1) - 0.5) > 0.488 ? 1 : 0;
      const val = 78 + (n - 0.5) * 24 - seam * 22;
      const p = (y * s + x) * 4;
      data[p] = clampByte(val + 5);
      data[p + 1] = clampByte(val + 1);
      data[p + 2] = clampByte(val - 4);
      data[p + 3] = 255;
      height[y * s + x] = 0.5 + (n - 0.5) * 0.25 - seam * 0.4;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'empress_view_plinth_granite',
    map: makeDataTex(data, s, s, true, anisotropy),
    normalMap: buildNormalDataTexture(height, s, s, 2.4, anisotropy),
    roughness: 0.86,
    metalness: 0.08,
  });
}

function createEmpressViewMaterials(size: number, anisotropy: number): EmpressViewMaterials {
  const { stucco, terracotta, slab } = createEmpressStuccoMaterials(size, anisotropy);
  const plinthGranite = createPlinthMaterial(size, anisotropy);
  const apronStone = new THREE.MeshStandardMaterial({
    name: 'empress_view_apron_stone',
    color: new THREE.Color('#8e8577'),
    map: plinthGranite.map,
    normalMap: plinthGranite.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.92,
    metalness: 0.04,
  });
  const darkRecess = new THREE.MeshStandardMaterial({
    name: 'empress_view_dark_recess',
    color: new THREE.Color('#1c1815'),
    roughness: 0.96,
    metalness: 0.02,
  });
  const windowGrilledDay = createGrilledApartmentWindowMaterial(false, anisotropy);
  const windowGrilledLit = createGrilledApartmentWindowMaterial(true, anisotropy);
  const shopInteriorLit = createShopInteriorMaterial(anisotropy);
  const shopGlass = new THREE.MeshStandardMaterial({
    name: 'empress_view_shop_glass',
    color: new THREE.Color('#9ab4c2'),
    roughness: 0.14,
    metalness: 0.26,
    transparent: true,
    opacity: 0.32,
  });
  const shutters = [
    createCorrugatedShutterMaterial('#4e686f', anisotropy, 0),
    createCorrugatedShutterMaterial('#6e483c', anisotropy, 1),
    createCorrugatedShutterMaterial('#5c6654', anisotropy, 2),
    createCorrugatedShutterMaterial('#8f8776', anisotropy, 3),
  ];
  const awnings = [
    createAwningMaterial('#7f2d24', '#efe2c9', anisotropy, 0),
    createAwningMaterial('#1f435c', '#ede2ce', anisotropy, 1),
    createAwningMaterial('#27543c', '#e6ca82', anisotropy, 2),
    createAwningMaterial('#9c6326', '#f2e6d0', anisotropy, 3),
  ];
  const signMaterials = EMPRESS_VIEW_SHOPS.map((e, i) => createShopSignMaterial(e, anisotropy, i));
  const lobbyBannerMat = createEmpressViewBannerMaterial(false, anisotropy);
  const roofBannerMat = createEmpressViewBannerMaterial(true, anisotropy);
  const wroughtIron = new THREE.MeshStandardMaterial({
    name: 'empress_view_wrought_iron',
    color: new THREE.Color('#232528'),
    roughness: 0.56,
    metalness: 0.74,
  });
  const steelGalv = new THREE.MeshStandardMaterial({
    name: 'empress_view_steel_galv',
    color: new THREE.Color('#70757b'),
    roughness: 0.48,
    metalness: 0.78,
  });
  const acHousing = new THREE.MeshStandardMaterial({
    name: 'empress_view_ac_housing',
    color: new THREE.Color('#cbc4b7'),
    roughness: 0.78,
    metalness: 0.22,
  });
  const acGrille = createAcGrilleMaterial(anisotropy);
  const waterTankMat = new THREE.MeshStandardMaterial({
    name: 'empress_view_water_tank_concrete',
    color: new THREE.Color('#bcb5a7'),
    map: stucco.map,
    roughness: 0.9,
    metalness: 0.06,
  });
  const tankPlasticMat = new THREE.MeshStandardMaterial({
    name: 'empress_view_sintex_tank',
    color: new THREE.Color('#d2d4ce'),
    roughness: 0.48,
    metalness: 0.12,
  });
  const dishMat = new THREE.MeshStandardMaterial({
    name: 'empress_view_dish',
    color: new THREE.Color('#d4d4ce'),
    roughness: 0.48,
    metalness: 0.4,
    side: THREE.DoubleSide,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    name: 'empress_view_beacon',
    color: new THREE.Color('#ff3422'),
    emissive: new THREE.Color('#ff200d'),
    emissiveIntensity: 1.6,
    roughness: 0.3,
    metalness: 0.1,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    name: 'empress_view_lantern',
    color: new THREE.Color('#ffe8bc'),
    emissive: new THREE.Color('#ffbd62'),
    emissiveIntensity: 0.6,
    roughness: 0.35,
    metalness: 0.05,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    name: 'empress_view_utility_cable',
    color: new THREE.Color('#191a1c'),
    roughness: 0.86,
    metalness: 0.18,
  });
  const planterTerracotta = new THREE.MeshStandardMaterial({
    name: 'empress_view_planter_pot',
    color: new THREE.Color('#9f5238'),
    roughness: 0.86,
    metalness: 0.04,
  });
  const planterGreen = new THREE.MeshStandardMaterial({
    name: 'empress_view_planter_leaf',
    color: new THREE.Color('#3b5f35'),
    roughness: 0.88,
    metalness: 0.02,
  });
  const laundryCloth = new THREE.MeshStandardMaterial({
    name: 'empress_view_laundry_cloth',
    color: new THREE.Color('#c8baa8'),
    roughness: 0.92,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });
  const woodTrim = new THREE.MeshStandardMaterial({
    name: 'empress_view_wood_trim',
    color: new THREE.Color('#5a3d28'),
    roughness: 0.84,
    metalness: 0.06,
  });
  const roofDeck = new THREE.MeshStandardMaterial({
    name: 'empress_view_roof_deck',
    color: new THREE.Color('#aba294'),
    map: plinthGranite.map,
    normalMap: plinthGranite.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.94,
    metalness: 0.04,
  });

  const all: THREE.Material[] = [
    stucco,
    terracotta,
    slab,
    plinthGranite,
    apronStone,
    darkRecess,
    windowGrilledDay,
    windowGrilledLit,
    shopInteriorLit,
    shopGlass,
    ...shutters,
    ...awnings,
    ...signMaterials,
    lobbyBannerMat,
    roofBannerMat,
    wroughtIron,
    steelGalv,
    acHousing,
    acGrille,
    waterTankMat,
    tankPlasticMat,
    dishMat,
    beaconMat,
    lanternMat,
    cableMat,
    planterTerracotta,
    planterGreen,
    laundryCloth,
    woodTrim,
    roofDeck,
  ];

  return {
    all,
    stuccoWall: stucco,
    terracottaDado: terracotta,
    concreteSlab: slab,
    plinthGranite,
    apronStone,
    darkRecess,
    windowGrilledDay,
    windowGrilledLit,
    shopInteriorLit,
    shopGlass,
    shutters,
    awnings,
    signMaterials,
    lobbyBannerMat,
    roofBannerMat,
    wroughtIron,
    steelGalv,
    acHousing,
    acGrille,
    waterTankMat,
    tankPlasticMat,
    dishMat,
    beaconMat,
    lanternMat,
    cableMat,
    planterTerracotta,
    planterGreen,
    laundryCloth,
    woodTrim,
    roofDeck,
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
      mesh.name = `empress_view_batch_${mat.name || idx}`;
      mesh.castShadow = castShadows && castShadowSet.has(mat);
      mesh.receiveShadow = true;
      parent.add(mesh);
      idx++;
    }
  }
}

/**
 * Builds the photorealistic Empress View (`relation/12343444`) tower — iconic
 * 11-storey Saddar residential-over-shops apartment block rising directly north-northeast
 * behind Empress Market Clock Tower.
 */
export function buildEmpressViewSite(
  b: ProcessedBuilding,
  options: EmpressViewBuildOptions = {},
): EmpressViewBuildResult {
  const castShadows = options.castShadows ?? true;
  const texSize = options.textureSize ?? (castShadows ? 512 : 256);
  const anisotropy = options.anisotropy ?? (castShadows ? 8 : 4);

  const group = new THREE.Group();
  group.name = 'hero_empress_view';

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

  const mats = createEmpressViewMaterials(texSize, anisotropy);
  const batcher = new StaticGeometryBatcher();

  const plinthH = 0.48;
  const podiumH = 4.65;
  const upperFloors = 10;
  const floorH = 3.12;
  const towerH = upperFloors * floorH; // 31.2 m
  const totalH = podiumH + towerH; // 35.85 m (36.33 m roof slab — matches >= 35m contract)
  const roofY = plinthH + totalH;

  // 1. Stone Sidewalk Apron
  const apronRing = expandRingOutward(clean, 2.45);
  const apronGeo = createExtrudedFootprintGeometry(apronRing, 0.14, { baseY: 0.0, uvScale: 0.18 });
  if (apronGeo) {
    const apron = new THREE.Mesh(trackGeo(apronGeo), mats.apronStone);
    apron.name = 'empress_view_apron';
    apron.receiveShadow = true;
    apron.castShadow = false;
    group.add(apron);
  }

  // 2. Dark Granite Plinth
  const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, {
    innerRings: b.innerRingsLocal,
    baseY: 0.0,
    uvScale: 0.18,
  });
  if (plinthGeo) {
    const plinth = new THREE.Mesh(trackGeo(plinthGeo), mats.plinthGranite);
    plinth.name = 'empress_view_plinth';
    plinth.receiveShadow = true;
    plinth.castShadow = castShadows;
    group.add(plinth);
  }

  // 3. Upper 10-Storey Weathered Stucco Core sitting cleanly above the hollow ground podium
  const bodyGeo = createExtrudedFootprintGeometry(clean, totalH - podiumH, {
    innerRings: b.innerRingsLocal,
    baseY: plinthH + podiumH,
    uvScale: 0.11,
  });
  if (bodyGeo) {
    const body = new THREE.Mesh(trackGeo(bodyGeo), mats.stuccoWall);
    body.name = 'empress_view_core';
    body.receiveShadow = true;
    body.castShadow = castShadows;
    group.add(body);
  }

  // 3a. Hollow, Walkable & Deeply Detailed Ground-Floor Commercial Podium + Residential Lobby
  const doorSpecs = resolveEmpressViewDoorSpecs(b);
  const builtInterior = buildEmpressViewHollowInterior({
    clean,
    doors: doorSpecs,
    exteriorWallMat: mats.stuccoWall,
    trimMat: mats.concreteSlab,
    plinthMat: mats.plinthGranite,
    wroughtIronMat: mats.wroughtIron,
    agedBrassMat: mats.terracottaDado,
    castShadows,
    trackGeo,
  });
  group.add(builtInterior.group);

  // 3b. Weathered concrete/bitumen roof screed terrace deck atop main roof
  const roofDeckGeo = createExtrudedFootprintGeometry(clean, 0.08, {
    innerRings: b.innerRingsLocal,
    baseY: roofY,
    uvScale: 0.14,
  });
  if (roofDeckGeo) {
    const roofDeck = new THREE.Mesh(trackGeo(roofDeckGeo), mats.roofDeck);
    roofDeck.name = 'empress_view_roof_deck';
    roofDeck.receiveShadow = true;
    roofDeck.castShadow = false;
    group.add(roofDeck);
  }

  // 4. Identify major street edges & primary Empress-Market-facing arcade facade
  const allEdges = extractEdges(clean, 1.0);
  const edges = allEdges.filter((e) => e.len >= 4.5);
  const chamferEdges = allEdges.filter((e) => e.len < 4.5);
  let mainFrontEdgeIdx = 0;
  let bestScore = -Infinity;
  edges.forEach((e, idx) => {
    const toEmpX = EMPRESS_MARKET_TARGET.x - e.midX;
    const toEmpZ = EMPRESS_MARKET_TARGET.z - e.midZ;
    const inv = 1 / (Math.hypot(toEmpX, toEmpZ) || 1);
    const dot = e.outX * toEmpX * inv + e.outZ * toEmpZ * inv;
    const score = dot * 2.2 + Math.min(1.0, e.len / 50);
    if (score > bestScore) {
      bestScore = score;
      mainFrontEdgeIdx = idx;
    }
  });

  // Reusable unit prototypes (disposed after batch merge)
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);

  const localToWorld = (edge: EdgeInfo, lx: number, ly: number, lz: number) => ({
    x: edge.midX + edge.tx * lx + edge.outX * lz,
    y: plinthH + ly,
    z: edge.midZ + edge.tz * lx + edge.outZ * lz,
  });

  edges.forEach((edge, edgeIdx) => {
    const em = new THREE.Matrix4().compose(
      new THREE.Vector3(edge.midX, plinthH, edge.midZ),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), edge.yaw),
      new THREE.Vector3(1, 1, 1),
    );
    const isMainFacade = edgeIdx === mainFrontEdgeIdx;
    const isMajorEdge = edge.len >= 28;
    const spanW = Math.max(2.6, edge.len - 0.6);

    // Corner concrete structural columns full height
    for (const side of [-1, 1]) {
      batcher.add(mats.concreteSlab, unitBox, em, side * (edge.len * 0.5 - 0.14), totalH * 0.5 + 0.55, 0.28, 0, 0, 0, 0.84, totalH + 1.1, 0.88, 0.12);
    }

    // ---- GROUND-FLOOR INTERACTIVE COMMERCIAL SHOPPING CENTRE PODIUM ----
    const shopBays = Math.max(3, Math.round(spanW / 4.4));
    const shopBayW = spanW / shopBays;
    const lobbyBayIdx = isMainFacade && shopBays >= 5 ? Math.floor(shopBays * 0.5) : -1;

    const sidePortalDoor = doorSpecs.find((d) => !d.isMain);
    const hasSidePortal = Boolean(
      sidePortalDoor &&
        Math.hypot(sidePortalDoor.centerX - edge.midX, sidePortalDoor.centerZ - edge.midZ) < edge.len * 0.55 &&
        sidePortalDoor.outX * edge.outX + sidePortalDoor.outZ * edge.outZ > 0.85,
    );

    // Granite shop piers + deep podium slab overhang; skip opaque darkRecess backing on portal facades
    if (!isMainFacade && !hasSidePortal) {
      batcher.add(mats.darkRecess, unitBox, em, 0, podiumH * 0.48, 0.04, 0, 0, 0, spanW, podiumH * 0.94, 0.12);
    }
    batcher.add(mats.concreteSlab, unitBox, em, 0, podiumH - 0.18, 0.58, 0, 0, 0, edge.len + 0.85, 0.48, 1.38, 0.12);

    for (let sb = 0; sb <= shopBays; sb++) {
      const px = -spanW * 0.5 + sb * shopBayW;
      batcher.add(mats.plinthGranite, unitBox, em, px, podiumH * 0.5, 0.34, 0, 0, 0, 0.46, podiumH, 0.72, 0.18);
    }

    for (let sb = 0; sb < shopBays; sb++) {
      const sx = -spanW * 0.5 + (sb + 0.5) * shopBayW;

      // Residential Lobby Entrance Portal on primary facade (pierced directly into hollow lobby)
      if (sb === lobbyBayIdx || (isMainFacade && lobbyBayIdx >= 0 && sb === lobbyBayIdx - 1)) {
        if (sb === lobbyBayIdx) {
          const portW = shopBayW * 2 - 0.46;
          const portX = sx - shopBayW * 0.5;
          const portH = podiumH - 0.18;
          batcher.add(mats.terracottaDado, unitBox, em, portX - portW * 0.5, portH * 0.5, 0.92, 0, 0, 0, 0.6, portH + 0.3, 1.85, 0.16);
          batcher.add(mats.terracottaDado, unitBox, em, portX + portW * 0.5, portH * 0.5, 0.92, 0, 0, 0, 0.6, portH + 0.3, 1.85, 0.16);
          batcher.add(mats.concreteSlab, unitBox, em, portX, portH + 0.25, 1.32, 0, 0, 0, portW + 1.35, 0.58, 2.5, 0.14);

          const lBannerGeo = trackGeo(new THREE.BoxGeometry(portW + 0.85, 1.36, 0.22));
          const lBanner = new THREE.Mesh(lBannerGeo, mats.lobbyBannerMat);
          const lbPos = localToWorld(edge, portX, portH + 1.15, 2.18);
          lBanner.position.set(lbPos.x, lbPos.y, lbPos.z);
          lBanner.rotation.y = edge.yaw;
          lBanner.name = 'empress_view_lobby_banner';
          group.add(lBanner);

          const nPt = localToWorld(edge, portX, 3.9, 3.1);
          worldNightLightAnchors.push({
            x: nPt.x,
            y: nPt.y,
            z: nPt.z,
            colorHex: 0xffc876,
            maxIntensity: 3.1,
            distance: 26,
          });
        }
        continue;
      }

      const catIdx = (sb + edgeIdx * 3) % EMPRESS_VIEW_SHOPS.length;
      const entry = EMPRESS_VIEW_SHOPS[catIdx];
      const bayInnerW = Math.max(1.5, shopBayW - 0.52);
      const statusSeed = (sb * 7 + edgeIdx * 11) % 10;
      const status: 'open' | 'half_open' | 'closed' =
        statusSeed < 5 ? 'open' : statusSeed < 8 ? 'half_open' : 'closed';

      const worldCenter = localToWorld(edge, sx, podiumH * 0.42, 0.52);
      const shopMeta: InteractiveShopMetadata = {
        id: `empress_view_shop_${edgeIdx}_${sb}`,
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

      const shopH = podiumH - 1.32;
      const shutterMat = mats.shutters[(sb + edgeIdx) % mats.shutters.length];
      const shopGroup = new THREE.Group();
      shopGroup.name = shopMeta.id;
      shopGroup.position.set(worldCenter.x, plinthH, worldCenter.z);
      shopGroup.rotation.y = edge.yaw;
      shopGroup.userData.interactiveShop = shopMeta;
      group.add(shopGroup);

      const overlapsSidePortal = Boolean(
        hasSidePortal &&
          sidePortalDoor &&
          Math.hypot(worldCenter.x - sidePortalDoor.centerX, worldCenter.z - sidePortalDoor.centerZ) <
            sidePortalDoor.doorWidth * 0.5 + shopBayW * 0.48,
      );

      if (overlapsSidePortal) {
        // Keep signboard & metadata above the secondary portal, leave doorway unobstructed
        const signH = 0.74;
        const signGeo = trackGeo(new THREE.BoxGeometry(shopBayW - 0.22, signH, 0.18));
        const signMesh = new THREE.Mesh(signGeo, mats.signMaterials[catIdx]);
        signMesh.position.set(0, podiumH - 0.46 - signH * 0.5, 0.16);
        signMesh.name = `${shopMeta.id}_sign`;
        signMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(signMesh);
        continue;
      }

      if (status === 'open') {
        const interiorGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH, 0.14));
        const interiorMesh = new THREE.Mesh(interiorGeo, mats.shopInteriorLit);
        interiorMesh.position.set(0, shopH * 0.5, -0.32);
        interiorMesh.name = `${shopMeta.id}_interior`;
        interiorMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(interiorMesh);

        const glassGeo = trackGeo(new THREE.BoxGeometry(bayInnerW - 0.12, shopH - 0.16, 0.05));
        const glassMesh = new THREE.Mesh(glassGeo, mats.shopGlass);
        glassMesh.position.set(0, shopH * 0.5, -0.14);
        glassMesh.name = `${shopMeta.id}_glass`;
        glassMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(glassMesh);

        batcher.add(shutterMat, unitBox, em, sx, shopH + 0.08, 0.34, 0, 0, 0, bayInnerW + 0.06, 0.28, 0.26);
        batcher.add(mats.woodTrim, unitBox, em, sx, shopH * 0.5, 0.4, 0, 0, 0, 0.1, shopH, 0.1);
      } else if (status === 'half_open') {
        const openH = shopH * 0.48;
        const interiorGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, openH, 0.14));
        const interiorMesh = new THREE.Mesh(interiorGeo, mats.shopInteriorLit);
        interiorMesh.position.set(0, openH * 0.5, -0.32);
        interiorMesh.name = `${shopMeta.id}_interior`;
        interiorMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(interiorMesh);

        const shutterGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH - openH, 0.08));
        const shutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
        shutterMesh.position.set(0, openH + (shopH - openH) * 0.5, -0.16);
        shutterMesh.name = `${shopMeta.id}_shutter`;
        shutterMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(shutterMesh);
      } else {
        const shutterGeo = trackGeo(new THREE.BoxGeometry(bayInnerW, shopH, 0.08));
        const shutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
        shutterMesh.position.set(0, shopH * 0.5, -0.16);
        shutterMesh.name = `${shopMeta.id}_shutter`;
        shutterMesh.userData.interactiveShop = shopMeta;
        shopGroup.add(shutterMesh);
      }

      // Commercial fascia signboard mounted cleanly BELOW the podium concrete slab soffit (podiumH - 0.42)
      const signH = 0.74;
      const signGeo = trackGeo(new THREE.BoxGeometry(shopBayW - 0.22, signH, 0.18));
      const signMesh = new THREE.Mesh(signGeo, mats.signMaterials[catIdx]);
      signMesh.position.set(0, podiumH - 0.46 - signH * 0.5, 0.16);
      signMesh.name = `${shopMeta.id}_sign`;
      signMesh.userData.interactiveShop = shopMeta;
      shopGroup.add(signMesh);

      if ((isMainFacade || isMajorEdge) && (status !== 'closed' || sb % 2 === 0)) {
        const awnMat = mats.awnings[(sb + edgeIdx) % mats.awnings.length];
        batcher.add(awnMat, unitBox, em, sx, 2.86, 1.0, 0.22, 0, 0, shopBayW * 0.88, 0.08, 1.36);
        batcher.add(awnMat, unitBox, em, sx, 2.59, 1.65, 0, 0, 0, shopBayW * 0.88, 0.22, 0.05);
      }

      if (status === 'open') {
        batcher.add(mats.lanternMat, unitBox, em, sx, podiumH - 1.04, 0.58, 0, 0, 0, 0.56, 0.08, 0.14);
      }

      if ((isMainFacade || isMajorEdge) && sb % 4 === 1) {
        const lp = localToWorld(edge, sx, 3.4, 2.4);
        worldNightLightAnchors.push({
          x: lp.x,
          y: lp.y,
          z: lp.z,
          colorHex: 0xffc670,
          maxIntensity: 2.25,
          distance: 22,
        });
      }
    }

    // ---- UPPER 10 RESIDENTIAL APARTMENT FLOORS ----
    // Deep staircase/elevator vertical core shaft breaks on long walls + paired residential bays
    const bayCount = Math.max(3, Math.round(spanW / 4.2));
    const bayW = spanW / bayCount;
    const stairShaftIdx = bayCount >= 6 ? Math.floor(bayCount * 0.5) : -1;

    // Vertical concrete pilasters between residential bays
    for (let m = 0; m <= bayCount; m++) {
      const mx = -spanW * 0.5 + m * bayW;
      batcher.add(mats.concreteSlab, unitBox, em, mx, podiumH + towerH * 0.5 + 0.35, 0.44, 0, 0, 0, 0.46, towerH + 0.9, 0.92, 0.12);
    }

    for (let f = 0; f < upperFloors; f++) {
      const yBase = podiumH + f * floorH;
      // Continuous horizontal concrete floor slab edge
      batcher.add(mats.concreteSlab, unitBox, em, 0, yBase + floorH - 0.14, 0.46, 0, 0, 0, edge.len + 0.6, 0.28, 1.02, 0.12);

      for (let m = 0; m < bayCount; m++) {
        const bx = -spanW * 0.5 + (m + 0.5) * bayW;

        if (m === stairShaftIdx) {
          // Recessed vertical stairwell breezeway with horizontal terracotta louvre screens!
          batcher.add(mats.darkRecess, unitBox, em, bx, yBase + floorH * 0.5, 0.1, 0, 0, 0, bayW - 0.4, floorH * 0.88, 0.16);
          for (const ly of [0.65, 1.35, 2.05]) {
            batcher.add(mats.terracottaDado, unitBox, em, bx, yBase + ly, 0.28, -0.35, 0, 0, bayW - 0.55, 0.16, 0.34, 0.18);
          }
          continue;
        }

        const winSeed = (f * 13 + m * 7 + edgeIdx * 5) % 14;
        const isLit = winSeed < 4;
        const winW = Math.min(3.15, bayW * 0.76);

        // Recessed iron-grilled apartment window + dark room shadow behind it
        batcher.add(mats.darkRecess, unitBox, em, bx, yBase + floorH * 0.58, 0.06, 0, 0, 0, winW + 0.18, floorH * 0.56, 0.08);
        batcher.add(isLit ? mats.windowGrilledLit : mats.windowGrilledDay, unitBox, em, bx, yBase + floorH * 0.58, 0.14, 0, 0, 0, winW, floorH * 0.52, 0.06);

        // Residential Terracotta-Dado Balcony vs Flush Apron Wall
        const hasBalcony = (isMainFacade || isMajorEdge) && (m + edgeIdx) % 2 === 0;
        if (hasBalcony) {
          const balW = bayW - 0.38;
          const balDepth = 1.12;
          // Balcony floor tray
          batcher.add(mats.concreteSlab, unitBox, em, bx, yBase + 0.12, 0.68, 0, 0, 0, balW, 0.2, balDepth, 0.14);
          // Faded terracotta-brown half-height masonry parapet + iron top rail
          const pZ = 0.68 + balDepth * 0.5 - 0.09;
          batcher.add(mats.terracottaDado, unitBox, em, bx, yBase + 0.54, pZ, 0, 0, 0, balW, 0.78, 0.16, 0.14);
          batcher.add(mats.wroughtIron, unitBox, em, bx, yBase + 1.12, pZ, 0, 0, 0, balW, 0.05, 0.05);
          for (let pk = -2; pk <= 2; pk++) {
            batcher.add(mats.wroughtIron, unitBox, em, bx + pk * (balW * 0.22), yBase + 1.0, pZ, 0, 0, 0, 0.035, 0.22, 0.035);
          }

          // Terracotta plant pots & authentic Karachi apartment balcony clotheslines!
          if ((f + m * 3) % 4 === 0) {
            batcher.add(mats.planterTerracotta, unitBox, em, bx - balW * 0.28, yBase + 0.88, pZ - 0.2, 0, 0, 0, 0.76, 0.28, 0.26);
            batcher.add(mats.planterGreen, unitBox, em, bx - balW * 0.28, yBase + 1.12, pZ - 0.2, 0, 0, 0, 0.72, 0.24, 0.24);
          }
          if ((f * 3 + m) % 7 === 0) {
            batcher.add(mats.wroughtIron, unitBox, em, bx + balW * 0.16, yBase + 1.92, pZ - 0.24, 0, 0, 0, balW * 0.52, 0.024, 0.024);
            batcher.add(mats.laundryCloth, unitBox, em, bx + balW * 0.04, yBase + 1.56, pZ - 0.24, 0, 0, 0.04, 0.26, 0.66, 0.03);
            batcher.add(mats.terracottaDado, unitBox, em, bx + balW * 0.22, yBase + 1.62, pZ - 0.24, 0, 0, -0.03, 0.22, 0.54, 0.03);
            batcher.add(mats.concreteSlab, unitBox, em, bx + balW * 0.36, yBase + 1.58, pZ - 0.24, 0, 0, 0.02, 0.2, 0.6, 0.03);
          }
        } else {
          // Solid painted terracotta-ochre spandrel apron + sill under flush window
          batcher.add(mats.terracottaDado, unitBox, em, bx, yBase + 0.5, 0.2, 0, 0, 0, bayW - 0.34, 0.94, 0.36, 0.14);
        }

        // Split-AC condensers cleanly mounted on flush spandrels / side balcony pillars
        if (!hasBalcony && (f * 5 + m * 3 + edgeIdx) % 3 === 1) {
          const acX = bx + (m % 2 === 0 ? 1 : -1) * Math.min(1.15, bayW * 0.26);
          const acY = yBase + 0.64;
          const acZ = 0.54;
          batcher.add(mats.acHousing, unitBox, em, acX, acY, acZ, 0, 0, 0, 0.82, 0.54, 0.36);
          batcher.add(mats.acGrille, unitPlane, em, acX, acY, acZ + 0.185, 0, 0, 0, 0.78, 0.5, 1);
          for (const bs of [-0.26, 0.26]) {
            batcher.add(mats.wroughtIron, unitBox, em, acX + bs, acY - 0.29, acZ - 0.02, 0, 0, 0, 0.05, 0.04, 0.4);
          }
        }
      }
    }

    // Perimeter rooftop parapet & coping
    batcher.add(mats.stuccoWall, unitBox, em, 0, totalH + 0.62, 0.08, 0, 0, 0, edge.len + 0.36, 1.24, 0.36, 0.12);
    batcher.add(mats.plinthGranite, unitBox, em, 0, totalH + 1.28, 0.08, 0, 0, 0, edge.len + 0.5, 0.16, 0.48, 0.18);

    // Subtle Saddar utility wires strung cleanly ABOVE podium slab top nose (zero interference with signs)
    if (isMainFacade || isMajorEdge) {
      const segs = 10;
      const segW = (edge.len * 0.9) / segs;
      for (let si = 0; si < segs; si++) {
        const t0 = si / segs;
        const t1 = (si + 1) / segs;
        const x0 = -edge.len * 0.45 + t0 * edge.len * 0.9;
        const x1 = -edge.len * 0.45 + t1 * edge.len * 0.9;
        const sag0 = Math.sin(t0 * Math.PI * 2) ** 2 * 0.12;
        const sag1 = Math.sin(t1 * Math.PI * 2) ** 2 * 0.12;
        const slope = Math.atan2(-(sag1 - sag0), x1 - x0);
        batcher.add(mats.cableMat, unitCyl, em, (x0 + x1) * 0.5, podiumH + 0.18 - (sag0 + sag1) * 0.5, 1.3, 0, 0, slope + Math.PI * 0.5, 0.042, segW * 1.04, 0.042);
      }
    }
  });

  // 4b. Wrap chamfered corner prow segments seamlessly (continuous podium slab, upper floor ledges, dado aprons, vent slits & parapet)
  chamferEdges.forEach((ce, cIdx) => {
    const cm = new THREE.Matrix4().compose(
      new THREE.Vector3(ce.midX, plinthH, ce.midZ),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ce.yaw),
      new THREE.Vector3(1, 1, 1),
    );
    const wrapW = ce.len + 0.65;
    batcher.add(mats.plinthGranite, unitBox, cm, 0, podiumH * 0.45, 0.16, 0, 0, 0, wrapW, podiumH * 0.9, 0.36, 0.18);
    batcher.add(mats.concreteSlab, unitBox, cm, 0, podiumH - 0.18, 0.56, 0, 0, 0, ce.len + 1.05, 0.48, 1.36, 0.12);
    for (const side of [-1, 1]) {
      batcher.add(mats.concreteSlab, unitBox, cm, side * (ce.len * 0.5), totalH * 0.5 + 0.55, 0.32, 0, 0, 0, 0.62, totalH + 1.1, 0.72, 0.12);
    }
    const ventW = Math.min(0.95, Math.max(0.42, ce.len * 0.44));
    for (let f = 0; f < upperFloors; f++) {
      const yBase = podiumH + f * floorH;
      batcher.add(mats.concreteSlab, unitBox, cm, 0, yBase + floorH - 0.14, 0.44, 0, 0, 0, ce.len + 0.85, 0.28, 1.0, 0.12);
      batcher.add(mats.terracottaDado, unitBox, cm, 0, yBase + 0.5, 0.2, 0, 0, 0, wrapW, 0.94, 0.36, 0.14);
      const isLit = (f * 3 + cIdx) % 5 === 1;
      batcher.add(mats.darkRecess, unitBox, cm, 0, yBase + floorH * 0.58, 0.06, 0, 0, 0, ventW + 0.12, floorH * 0.52, 0.08);
      batcher.add(isLit ? mats.windowGrilledLit : mats.windowGrilledDay, unitBox, cm, 0, yBase + floorH * 0.58, 0.13, 0, 0, 0, ventW, floorH * 0.48, 0.06);
    }
    batcher.add(mats.stuccoWall, unitBox, cm, 0, totalH + 0.62, 0.08, 0, 0, 0, ce.len + 0.6, 1.24, 0.36, 0.12);
    batcher.add(mats.plinthGranite, unitBox, cm, 0, totalH + 1.28, 0.08, 0, 0, 0, ce.len + 0.72, 0.16, 0.48, 0.18);
  });

  // ---- 5. ROOFTOP MUMTY PENTHOUSE, OVERHEAD TANKS, SATELLITE DISHES, TELECOM TOWER & SKYLINE BILLBOARD ----
  const frame = computeOrientedFrameFromFootprint(clean);
  const findSafeRoofAnchor = (w: number, d: number): { x: number; z: number } => {
    const minMargin = Math.hypot(w, d) * 0.4 + 1.0;
    const candidates: Array<{ x: number; z: number }> = [{ x: frame.centerX, z: frame.centerZ }];
    for (let u = -0.3; u <= 0.3; u += 0.12) {
      for (let v = -0.3; v <= 0.3; v += 0.12) {
        candidates.push({
          x: frame.centerX + Math.cos(frame.yawRadians) * (u * frame.widthU) - Math.sin(frame.yawRadians) * (v * frame.depthV),
          z: frame.centerZ + Math.sin(frame.yawRadians) * (u * frame.widthU) + Math.cos(frame.yawRadians) * (v * frame.depthV),
        });
      }
    }
    for (const pt of candidates) {
      if (pointInPolygonXZ(pt, clean) && pointToRingDist(pt, clean) >= minMargin) return pt;
    }
    return { x: b.centroidLocal.x, z: b.centroidLocal.z };
  };

  const roofPt = findSafeRoofAnchor(11, 8.5);
  const roofMat = new THREE.Matrix4().compose(
    new THREE.Vector3(roofPt.x, roofY, roofPt.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), frame.yawRadians),
    new THREE.Vector3(1, 1, 1),
  );

  // Stair / lift machine mumty penthouse (`empress_view_rooftop_mumty`)
  const mW = Math.min(12, Math.max(7.5, frame.widthU * 0.28));
  const mD = Math.min(9, Math.max(6, frame.depthV * 0.28));
  const mH = 4.2;
  const mumtyGeo = trackGeo(new THREE.BoxGeometry(mW, mH, mD));
  const mumtyMesh = new THREE.Mesh(mumtyGeo, mats.stuccoWall);
  mumtyMesh.name = 'empress_view_rooftop_mumty';
  mumtyMesh.position.set(roofPt.x, roofY + mH * 0.5, roofPt.z);
  mumtyMesh.rotation.y = frame.yawRadians;
  mumtyMesh.castShadow = castShadows;
  mumtyMesh.receiveShadow = true;
  group.add(mumtyMesh);

  batcher.add(mats.terracottaDado, unitBox, roofMat, 0, mH + 0.18, 0, 0, 0, 0, mW + 0.55, 0.36, mD + 0.55, 0.16);
  batcher.add(mats.wroughtIron, unitBox, roofMat, -mW * 0.28, 1.1, mD * 0.5 + 0.05, 0, 0, 0, 1.1, 2.2, 0.1);

  // Elevated concrete water tank + twin white plastic rooftop Sintex water tanks
  batcher.add(mats.waterTankMat, unitBox, roofMat, -mW * 0.24, mH + 1.55, 0, 0, 0, 0, 3.8, 2.4, 3.2, 0.16);
  batcher.add(mats.plinthGranite, unitBox, roofMat, -mW * 0.24, mH + 2.85, 0, 0, 0, 0, 4.0, 0.2, 3.4, 0.2);

  for (const dz of [-1.2, 1.2]) {
    const sx = mW * 0.26;
    batcher.add(mats.steelGalv, unitBox, roofMat, sx, mH + 0.72, dz, 0, 0, 0, 1.65, 0.72, 1.65);
    batcher.add(mats.tankPlasticMat, unitCyl, roofMat, sx, mH + 1.85, dz, 0, 0, 0, 1.65, 1.7, 1.65);
    batcher.add(mats.wroughtIron, unitCyl, roofMat, sx, mH + 2.74, dz, 0, 0, 0, 0.65, 0.16, 0.65);
    batcher.add(mats.steelGalv, unitCyl, roofMat, sx - 0.95, mH + 0.6, dz, 0, 0, 0, 0.09, 1.2, 0.09);
  }

  // Rooftop telecom steel lattice mast + aviation warning beacon
  const mastH = 7.6;
  const mastBase = mH + 0.36;
  for (const lx of [-0.34, 0.34]) {
    for (const lz of [-0.34, 0.34]) {
      batcher.add(mats.steelGalv, unitCyl, roofMat, lx, mastBase + mastH * 0.5, lz, 0, 0, 0, 0.08, mastH, 0.08);
    }
  }
  for (let tier = 1; tier <= 4; tier++) {
    const ty = mastBase + (tier / 4.5) * mastH;
    batcher.add(mats.steelGalv, unitBox, roofMat, 0, ty, 0.34, 0, 0, 0, 0.74, 0.07, 0.07);
    batcher.add(mats.steelGalv, unitBox, roofMat, 0, ty, -0.34, 0, 0, 0, 0.74, 0.07, 0.07);
    batcher.add(mats.steelGalv, unitBox, roofMat, 0.34, ty, 0, 0, 0, 0, 0.07, 0.07, 0.74);
    batcher.add(mats.steelGalv, unitBox, roofMat, -0.34, ty, 0, 0, 0, 0, 0.07, 0.07, 0.74);
  }
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.26, 10, 8));
  const beacon = new THREE.Mesh(beaconGeo, mats.beaconMat);
  const bWorld = new THREE.Vector3(0, mastBase + mastH + 0.28, 0).applyMatrix4(roofMat);
  beacon.position.copy(bWorld);
  beacon.name = 'empress_view_rooftop_beacon';
  group.add(beacon);
  worldNightLightAnchors.push({
    x: bWorld.x,
    y: bWorld.y,
    z: bWorld.z,
    colorHex: 0xff2814,
    maxIntensity: 3.0,
    distance: 26,
  });

  // Satellite dish cluster (classic Karachi rooftop silhouette)
  const dishGeo = new THREE.SphereGeometry(0.88, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.38);
  for (const [dx, dz, yaw] of [
    [-mW * 0.65, mD * 0.45, -0.5],
    [mW * 0.65, -mD * 0.38, 0.9],
    [-mW * 0.6, -mD * 0.45, -1.2],
  ]) {
    batcher.add(mats.steelGalv, unitCyl, roofMat, dx, 0.7, dz, 0, 0, 0, 0.12, 1.4, 0.12);
    batcher.add(mats.dishMat, dishGeo, roofMat, dx, 1.48, dz, -0.92, yaw, 0, 1, 1, 1);
  }

  // Rooftop Truss Signboard ("EMPRESS VIEW — RESIDENCY & SHOPPING CENTRE") facing Empress Market
  const mainEdge = edges[mainFrontEdgeIdx];
  if (mainEdge) {
    const signW = Math.min(18, Math.max(12, mainEdge.len * 0.42));
    const signH = 4.2;
    const signY = roofY + 3.5;
    const sPos = localToWorld(mainEdge, 0, 0, -1.2);
    const sMat = new THREE.Matrix4().compose(
      new THREE.Vector3(sPos.x, signY, sPos.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), mainEdge.yaw),
      new THREE.Vector3(1, 1, 1),
    );
    for (let lx = -signW * 0.42; lx <= signW * 0.44; lx += signW * 0.21) {
      batcher.add(mats.steelGalv, unitBox, sMat, lx, -signH * 0.5 - 1.1, -0.4, 0, 0, 0, 0.24, 3.3, 0.24);
      batcher.add(mats.steelGalv, unitBox, sMat, lx, -signH * 0.5 - 0.9, -1.55, 0.46, 0, 0, 0.2, 3.1, 0.2);
    }
    batcher.add(mats.wroughtIron, unitBox, sMat, 0, 0, -0.2, 0, 0, 0, signW + 0.36, signH + 0.36, 0.24);
    for (const fx of [-signW * 0.35, 0, signW * 0.35]) {
      batcher.add(mats.wroughtIron, unitBox, sMat, fx, -signH * 0.5 - 0.16, 1.15, 0, 0, 0, 0.08, 0.08, 0.95);
      batcher.add(mats.lanternMat, unitBox, sMat, fx, -signH * 0.5 - 0.06, 1.6, 0.42, 0, 0, 0.4, 0.16, 0.22);
    }

    const rSignGeo = trackGeo(new THREE.BoxGeometry(signW, signH, 0.22));
    const rSign = new THREE.Mesh(rSignGeo, mats.roofBannerMat);
    rSign.position.set(sPos.x, signY, sPos.z);
    rSign.rotation.y = mainEdge.yaw;
    rSign.name = 'empress_view_rooftop_landmark_sign';
    rSign.castShadow = castShadows;
    group.add(rSign);
  }

  unitBox.dispose();
  unitPlane.dispose();
  unitCyl.dispose();
  dishGeo.dispose();

  const castSet = new Set<THREE.Material>([
    mats.stuccoWall,
    mats.terracottaDado,
    mats.concreteSlab,
    mats.plinthGranite,
    mats.waterTankMat,
  ]);
  batcher.flush(group, trackGeo, castSet, castShadows);

  const setNightFactor = (rawNight: number): void => {
    const n = Math.max(0, Math.min(1, rawNight));
    mats.shopInteriorLit.emissiveIntensity = 0.22 + n * 1.14;
    mats.windowGrilledLit.emissiveIntensity = 0.1 + n * 1.05;
    mats.lobbyBannerMat.emissiveIntensity = 0.1 + n * 0.92;
    mats.roofBannerMat.emissiveIntensity = 0.16 + n * 1.12;
    mats.lanternMat.emissiveIntensity = 0.2 + n * 1.45;
    mats.beaconMat.emissiveIntensity = 0.9 + n * 2.1;
    for (const sm of mats.signMaterials) {
      sm.emissiveIntensity = 0.04 + n * 0.6;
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
