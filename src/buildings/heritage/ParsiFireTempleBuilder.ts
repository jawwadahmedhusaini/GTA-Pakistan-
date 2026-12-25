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

export interface ParsiFireTempleBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  setNightFactor: (nightFactor: number) => void;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveShops: InteractiveShopMetadata[];
}

export interface ParsiFireTempleBuildOptions {
  castShadows?: boolean;
  textureSize?: number;
  anisotropy?: number;
}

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
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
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
 * Generates serene sun-washed ivory/cream lime-plastered ashlar stone
 * characteristic of Karachi's preserved Parsi Dar-e-Meher fire temples.
 */
function createIvoryLimeAshlarMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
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

      const seam = rv < 0.045 || rv > 0.965 || ru < 0.032 || ru > 0.975;
      const blockTint = hash2D(col, row, 16, 107);
      const plaster = fbmTileable(u, v, 10, 149);
      const fine = tileableNoise(u, v, 34, 193);
      const softPatina = (1 - fbmTileable(u, v * 0.6, 5, 227)) * 0.08;

      const d = (blockTint - 0.5) * 9 + (plaster - 0.5) * 11 + (fine - 0.5) * 6 - softPatina * 24;
      let r = 236 + d;
      let g = 230 + d * 0.96;
      let b = 216 + d * 0.9;
      let h = 0.56 + (plaster - 0.5) * 0.16 + (fine - 0.5) * 0.09;
      let rvByte = clampByte((0.78 + (1 - plaster) * 0.14) * 255);
      let aoVal = 0.95 - softPatina * 0.25;

      if (seam) {
        r = 196 + (plaster - 0.5) * 10;
        g = 188 + (plaster - 0.5) * 10;
        b = 172 + (plaster - 0.5) * 9;
        h = 0.26;
        rvByte = 232;
        aoVal = 0.72;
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
    name: 'agiary_ivory_ashlar',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(albedo, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.5, anisotropy),
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: makeDataTex(rough, size, size, false, anisotropy),
    roughness: 0.85,
    aoMap: makeDataTex(ao, size, size, false, anisotropy),
    aoMapIntensity: 0.44,
    metalness: 0.02,
  });
}

function createGizriLimestoneTrimMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = fbmTileable(u, v, 12, 311);
      const streak = tileableNoise(u * 0.6, v * 3.0, 14, 347);
      const speck = tileableNoise(u, v, 38, 389);
      const d = (grain - 0.5) * 16 + (streak - 0.5) * 11 + (speck - 0.5) * 8;

      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(209 + d);
      albedo[idx + 1] = clampByte(188 + d * 0.92);
      albedo[idx + 2] = clampByte(150 + d * 0.8);
      albedo[idx + 3] = 255;

      const rv = clampByte((0.79 + (1 - grain) * 0.14) * 255);
      rough[idx] = rv;
      rough[idx + 1] = rv;
      rough[idx + 2] = rv;
      rough[idx + 3] = 255;

      const aov = clampByte((0.88 + grain * 0.11) * 255);
      ao[idx] = aov;
      ao[idx + 1] = aov;
      ao[idx + 2] = aov;
      ao[idx + 3] = 255;
      height[y * size + x] = 0.45 + grain * 0.32 + speck * 0.18;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'agiary_gizri_trim',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(albedo, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.8, anisotropy),
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: makeDataTex(rough, size, size, false, anisotropy),
    roughness: 0.84,
    aoMap: makeDataTex(ao, size, size, false, anisotropy),
    aoMapIntensity: 0.46,
    metalness: 0.03,
  });
}

function createMangaloreTileRoofMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  const cols = 12;
  const rows = 8;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * rows);
    const rv = (v * rows) % 1;
    const lapShadow = rv < 0.14 ? 0.66 + (rv / 0.14) * 0.34 : 1.0;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const su = (u * cols + (row % 2) * 0.08) % cols;
      const col = Math.floor(su);
      const ru = su % 1;

      const barrel = Math.sin(ru * Math.PI);
      const tileSeed = hash2D(col, row, 24, 521);
      const clayNoise = fbmTileable(u, v, 14, 557);

      const d = (tileSeed - 0.5) * 26 + (clayNoise - 0.5) * 18;
      const shade = (0.72 + barrel * 0.34) * lapShadow;
      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte((168 + d) * shade);
      albedo[idx + 1] = clampByte((78 + d * 0.55) * shade);
      albedo[idx + 2] = clampByte((54 + d * 0.45) * shade);
      albedo[idx + 3] = 255;

      const rvByte = clampByte((0.72 + (1 - barrel) * 0.2) * 255);
      rough[idx] = rvByte;
      rough[idx + 1] = rvByte;
      rough[idx + 2] = rvByte;
      rough[idx + 3] = 255;

      const aov = clampByte((0.68 + barrel * 0.28) * lapShadow * 255);
      ao[idx] = aov;
      ao[idx + 1] = aov;
      ao[idx + 2] = aov;
      ao[idx + 3] = 255;

      height[y * size + x] = (0.2 + barrel * 0.72) * lapShadow;
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'agiary_mangalore_tile',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(albedo, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 4.2, anisotropy),
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: makeDataTex(rough, size, size, false, anisotropy),
    roughness: 0.78,
    aoMap: makeDataTex(ao, size, size, false, anisotropy),
    aoMapIntensity: 0.58,
    metalness: 0.04,
  });
}

function createMarbleStepMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const vein = Math.sin((u * 3.5 + v * 1.4 + fbmTileable(u, v, 6, 613) * 1.8) * Math.PI);
      const streak = Math.pow(Math.max(0, 1 - Math.abs(vein) * 5.2), 2);
      const n = fbmTileable(u, v, 10, 643);
      const base = 232 + (n - 0.5) * 10 - streak * 32;
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(base);
      data[idx + 1] = clampByte(base - 2);
      data[idx + 2] = clampByte(base - 6);
      data[idx + 3] = 255;
      height[y * size + x] = 0.65 - streak * 0.1 + n * 0.1;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'agiary_white_marble',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 1.2, anisotropy),
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.34,
    metalness: 0.06,
  });
}

function createBasaltPlinthMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowSep = ((v * 6) % 1) < 0.06;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const colSep = (((u * 4 + (Math.floor(v * 6) % 2) * 0.5) % 4) % 1) < 0.05;
      const n = fbmTileable(u, v, 14, 709);
      const d = (n - 0.5) * 18 - (rowSep || colSep ? 18 : 0);
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(74 + d);
      data[idx + 1] = clampByte(73 + d);
      data[idx + 2] = clampByte(70 + d);
      data[idx + 3] = 255;
      height[y * size + x] = rowSep || colSep ? 0.14 : 0.52 + n * 0.34;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'agiary_basalt_plinth',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.8, anisotropy),
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.82,
    metalness: 0.06,
  });
}

function createCourtyardPavingMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * 6);
    const rv = (v * 6) % 1;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const su = (u * 6 + (row % 2) * 0.5) % 6;
      const col = Math.floor(su);
      const ru = su % 1;
      const joint = rv < 0.055 || ru < 0.055;
      const tileVar = hash2D(col, row, 12, 811);
      const n = fbmTileable(u, v, 12, 839);
      const d = (tileVar - 0.5) * 14 + (n - 0.5) * 12 - (joint ? 28 : 0);
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(192 + d);
      data[idx + 1] = clampByte(184 + d * 0.94);
      data[idx + 2] = clampByte(168 + d * 0.86);
      data[idx + 3] = 255;
      height[y * size + x] = joint ? 0.14 : 0.56 + n * 0.28;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'agiary_courtyard_paving',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.3, anisotropy),
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.86,
    metalness: 0.03,
  });
}

function createBurmaTeakMaterial(size: number, anisotropy: number): THREE.MeshStandardMaterial {
  const data = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const ring = Math.sin((u * 14 + fbmTileable(u, v * 0.4, 8, 919) * 2.2) * Math.PI * 2);
      const fine = tileableNoise(u * 6, v, 18, 947);
      const slat = Math.sin(v * 20 * Math.PI * 2) * 0.18;
      const d = ring * 10 + (fine - 0.5) * 12 + slat * 14;
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(96 + d);
      data[idx + 1] = clampByte(58 + d * 0.65);
      data[idx + 2] = clampByte(36 + d * 0.45);
      data[idx + 3] = 255;
      height[y * size + x] = 0.5 + ring * 0.18 + slat * 0.28;
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'agiary_burma_teak',
    color: new THREE.Color('#ffffff'),
    map: makeDataTex(data, size, size, true, anisotropy),
    normalMap: buildNormalDataTexture(height, size, size, 2.2, anisotropy),
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.56,
    metalness: 0.06,
  });
}

function createTemplePlaqueMaterial(
  headline: string,
  subtitle: string,
  anisotropy: number,
  matName: string,
): THREE.MeshStandardMaterial {
  const w = 512;
  const h = 128;
  const tex = createCanvasOrFallback(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = '#f2ede1';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#9a7432';
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.strokeStyle = '#2d251b';
      ctx.lineWidth = 2;
      ctx.strokeRect(12, 12, w - 24, h - 24);

      ctx.fillStyle = '#2d2418';
      ctx.font = 'bold 30px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(headline, w * 0.5, 48, w - 42);

      ctx.fillStyle = '#4a3010';
      ctx.font = 'bold 18px "Trebuchet MS", Arial, sans-serif';
      ctx.fillText(subtitle, w * 0.5, 88, w - 48);
    },
    () => {
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const outer = x < 6 || x >= w - 6 || y < 6 || y >= h - 6;
          const inner =
            (x >= 11 && x <= 13) ||
            (x >= w - 14 && x <= w - 12) ||
            (y >= 11 && y <= 13) ||
            (y >= h - 14 && y <= h - 12);
          const idx = (y * w + x) * 4;
          if (outer) {
            data[idx] = 154;
            data[idx + 1] = 116;
            data[idx + 2] = 50;
          } else if (inner) {
            data[idx] = 52;
            data[idx + 1] = 42;
            data[idx + 2] = 30;
          } else {
            data[idx] = 242;
            data[idx + 1] = 236;
            data[idx + 2] = 224;
          }
          data[idx + 3] = 255;
        }
      }
      const headSX = Math.max(1, Math.min(3, Math.floor((w - 40) / Math.max(1, headline.length * 6))));
      const subSX = Math.max(1, Math.min(2, Math.floor((w - 36) / Math.max(1, subtitle.length * 6))));
      drawBitmapText(data, w, h, headline, w * 0.5, 46, headSX, 4, [38, 28, 18]);
      drawBitmapText(data, w, h, subtitle, w * 0.5, 88, subSX, 3, [74, 48, 16]);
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
    emissive: new THREE.Color('#ffdca0'),
    emissiveMap: tex,
    emissiveIntensity: 0.14,
    roughness: 0.42,
    metalness: 0.12,
  });
}

interface AgiaryMaterials {
  ivoryAshlar: THREE.MeshStandardMaterial;
  gizriTrim: THREE.MeshStandardMaterial;
  mangaloreTile: THREE.MeshStandardMaterial;
  whiteMarble: THREE.MeshStandardMaterial;
  basaltPlinth: THREE.MeshStandardMaterial;
  courtyardPaving: THREE.MeshStandardMaterial;
  burmaTeak: THREE.MeshStandardMaterial;
  sacredBrass: THREE.MeshStandardMaterial;
  wroughtIron: THREE.MeshStandardMaterial;
  darkGlass: THREE.MeshStandardMaterial;
  warmSanctuaryGlass: THREE.MeshStandardMaterial;
  atashEmber: THREE.MeshStandardMaterial;
  terracottaPot: THREE.MeshStandardMaterial;
  cypressFoliage: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  plaqueMain: THREE.MeshStandardMaterial;
  plaqueGate: THREE.MeshStandardMaterial;
}

function createAgiaryMaterials(size: number, anisotropy: number): AgiaryMaterials {
  const ivoryAshlar = createIvoryLimeAshlarMaterial(size, anisotropy);
  const gizriTrim = createGizriLimestoneTrimMaterial(size, anisotropy);
  const mangaloreTile = createMangaloreTileRoofMaterial(size, anisotropy);
  const whiteMarble = createMarbleStepMaterial(size, anisotropy);
  const basaltPlinth = createBasaltPlinthMaterial(size, anisotropy);
  const courtyardPaving = createCourtyardPavingMaterial(size, anisotropy);
  const burmaTeak = createBurmaTeakMaterial(size, anisotropy);

  const sacredBrass = new THREE.MeshStandardMaterial({
    name: 'agiary_sacred_brass',
    color: new THREE.Color('#c89c3e'),
    roughness: 0.28,
    metalness: 0.82,
  });

  const wroughtIron = new THREE.MeshStandardMaterial({
    name: 'agiary_wrought_iron',
    color: new THREE.Color('#27292c'),
    roughness: 0.48,
    metalness: 0.72,
  });

  const darkGlass = new THREE.MeshStandardMaterial({
    name: 'agiary_dark_glass',
    color: new THREE.Color('#223438'),
    emissive: new THREE.Color('#0c171b'),
    emissiveIntensity: 0.14,
    roughness: 0.12,
    metalness: 0.34,
  });

  const warmSanctuaryGlass = new THREE.MeshStandardMaterial({
    name: 'agiary_sanctuary_warm_glass',
    color: new THREE.Color('#6e6656'),
    emissive: new THREE.Color('#f0b458'),
    emissiveIntensity: 0.14,
    roughness: 0.14,
    metalness: 0.28,
  });

  const atashEmber = new THREE.MeshStandardMaterial({
    name: 'agiary_atash_ember',
    color: new THREE.Color('#ffae42'),
    emissive: new THREE.Color('#ff7b1c'),
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.05,
  });

  const terracottaPot = new THREE.MeshStandardMaterial({
    name: 'agiary_terracotta_pot',
    color: new THREE.Color('#aa5c3e'),
    roughness: 0.82,
    metalness: 0.03,
  });

  const cypressFoliage = new THREE.MeshStandardMaterial({
    name: 'agiary_cypress_foliage',
    color: new THREE.Color('#2d5938'),
    roughness: 0.88,
    metalness: 0.02,
  });

  const lanternGlow = new THREE.MeshStandardMaterial({
    name: 'agiary_porch_lantern',
    color: new THREE.Color('#fff2cf'),
    emissive: new THREE.Color('#ffc970'),
    emissiveIntensity: 0.65,
    roughness: 0.28,
    metalness: 0.08,
  });

  const plaqueMain = createTemplePlaqueMaterial(
    'H. J. BEHRANA DAR-E-MEHER',
    'PARSI FIRE TEMPLE  -  EST. 1849',
    anisotropy,
    'agiary_plaque_main',
  );
  const plaqueGate = createTemplePlaqueMaterial(
    'DAR-E-MEHER TRUST',
    'HERITAGE SANCTUARY  -  SADDAR',
    anisotropy,
    'agiary_plaque_gate',
  );

  return {
    ivoryAshlar,
    gizriTrim,
    mangaloreTile,
    whiteMarble,
    basaltPlinth,
    courtyardPaving,
    burmaTeak,
    sacredBrass,
    wroughtIron,
    darkGlass,
    warmSanctuaryGlass,
    atashEmber,
    terracottaPot,
    cypressFoliage,
    lanternGlow,
    plaqueMain,
    plaqueGate,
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

function ensureUv2(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.getAttribute('uv') && !geo.getAttribute('uv2')) {
    geo.setAttribute('uv2', geo.getAttribute('uv'));
  }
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
    curveSegments: 12,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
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
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function createHippedRoofGeometry(
  width: number,
  depth: number,
  height: number,
  ridgeFraction: number = 0.5,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const rl = Math.max(0.4, (width > depth ? hw : hd) * ridgeFraction);
  const alongX = width >= depth;

  const r0 = alongX ? [-rl, height, 0] : [0, height, -rl];
  const r1 = alongX ? [rl, height, 0] : [0, height, rl];

  const cSW = [-hw, 0, hd];
  const cSE = [hw, 0, hd];
  const cNE = [hw, 0, -hd];
  const cNW = [-hw, 0, -hd];

  const verts: number[] = [];
  const uvs: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[], uvScale: number = 0.25) => {
    verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(a[0] * uvScale, a[2] * uvScale, b[0] * uvScale, b[2] * uvScale, c[0] * uvScale, c[2] * uvScale);
  };

  if (alongX) {
    pushTri(cSW, cSE, r1);
    pushTri(cSW, r1, r0);
    pushTri(cNE, cNW, r0);
    pushTri(cNE, r0, r1);
    pushTri(cSE, cNE, r1);
    pushTri(cNW, cSW, r0);
  } else {
    pushTri(cSE, cNE, r0);
    pushTri(cSE, r0, r1);
    pushTri(cNW, cSW, r1);
    pushTri(cNW, r1, r0);
    pushTri(cSW, cSE, r1);
    pushTri(cNE, cNW, r0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  const nrm = geo.getAttribute('normal');
  let flip = false;
  for (let i = 0; i < nrm.count; i += 3) {
    if (nrm.getY(i) < 0) {
      flip = true;
      break;
    }
  }
  if (flip) {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i += 3) {
      const bx = pos.getX(i + 1);
      const by = pos.getY(i + 1);
      const bz = pos.getZ(i + 1);
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, bx, by, bz);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  ensureUv2(geo);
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
      mesh.name = `agiary_batch_${mat.name || idx}`;
      mesh.castShadow = castShadows && castShadowSet.has(mat);
      mesh.receiveShadow = true;
      parent.add(mesh);
      idx++;
    }
  }
}

function unitCylinderRim(radius: number, height: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius * 0.82, height, 14);
}

/**
 * Builds the photorealistic Heerjibhoy J. Behrana Parsi Fire Temple (Dar-e-Meher, est. 1849)
 * on its exact verified OSM polygon (`way/693168855`) off Dr. Daud Pota Road (Frere Street)
 * and Curesits Street in Saddar, Karachi:
 * - Sun-washed ivory lime-plastered ashlar stone sanctuary paired with warm honey Gizri limestone
 *   pilasters, rusticated corner quoins, classical cornice dentils, and balustraded parapet;
 * - Monumental Achaemenid-Revival entrance portico facing Dr. Daud Pota Road with 4 fluted
 *   columns, double-bull Persepolitan capitals, triangular pediment topped by a 3D gilded-brass
 *   Faravahar emblem, Makrana marble steps, and twin Afargan fire-urn pedestals;
 * - Pitched Mangalore terracotta-tile hipped roof with clerestory lantern & central brass Atash
 *   urn finial (strictly dome-free Zoroastrian Agiary architecture);
 * - Wrought-iron perimeter spear fence & compound gate piers with interactive heritage plaques.
 */
export function buildParsiFireTempleSite(
  b: ProcessedBuilding,
  options: ParsiFireTempleBuildOptions = {},
): ParsiFireTempleBuildResult {
  const castShadows = options.castShadows ?? true;
  const texSize = options.textureSize ?? (castShadows ? 512 : 256);
  const anisotropy = options.anisotropy ?? (castShadows ? 8 : 4);

  const group = new THREE.Group();
  group.name = 'hero_parsi_fire_temple';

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

  const mats = createAgiaryMaterials(texSize, anisotropy);
  const batcher = new StaticGeometryBatcher();

  const apronH = 0.08;
  const plinthH = 0.68;
  const bodyH = 9.4;
  const roofBaseY = plinthH + bodyH;

  const makeExtruded = (ring: LocalPoint2D[], baseY: number, height: number, uvScale: number): THREE.BufferGeometry => {
    const geo = createExtrudedFootprintGeometry(ring, height, { baseY, uvScale });
    return ensureUv2(trackGeo(geo ?? new THREE.BoxGeometry(1, 1, 1)));
  };

  // 1. Stone Courtyard Apron (compact outward offset so Curesits Street north edge stays clear)
  const apronRing = expandRingOutward(clean, 1.35);
  const apronMesh = new THREE.Mesh(makeExtruded(apronRing, 0, apronH, 0.24), mats.courtyardPaving);
  apronMesh.name = 'agiary_courtyard_apron';
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  // Dressed Basalt Plinth
  const plinthRing = expandRingOutward(clean, 0.28);
  const plinthMesh = new THREE.Mesh(makeExtruded(plinthRing, 0, plinthH, 0.28), mats.basaltPlinth);
  plinthMesh.name = 'agiary_plinth';
  plinthMesh.castShadow = castShadows;
  plinthMesh.receiveShadow = true;
  group.add(plinthMesh);

  // Main Ivory Lime-Plastered Ashlar Sanctuary Body
  const sanctuaryMesh = new THREE.Mesh(makeExtruded(clean, plinthH, bodyH, 0.22), mats.ivoryAshlar);
  sanctuaryMesh.name = 'agiary_sanctuary';
  sanctuaryMesh.castShadow = castShadows;
  sanctuaryMesh.receiveShadow = true;
  group.add(sanctuaryMesh);

  // Stepped Gizri Limestone Cornice Slab capping walls
  const corniceRing = expandRingOutward(clean, 0.34);
  const corniceMesh = new THREE.Mesh(makeExtruded(corniceRing, roofBaseY - 0.14, 0.36, 0.24), mats.gizriTrim);
  corniceMesh.name = 'agiary_cornice_slab';
  corniceMesh.castShadow = castShadows;
  corniceMesh.receiveShadow = true;
  group.add(corniceMesh);

  // Recessed flat terrace deck beneath central hipped roof
  const deckMesh = new THREE.Mesh(makeExtruded(clean, roofBaseY + 0.18, 0.08, 0.24), mats.courtyardPaving);
  deckMesh.name = 'agiary_terrace_deck';
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  const unitSphere = new THREE.SphereGeometry(1, 12, 10);
  const unitCone = new THREE.ConeGeometry(1, 1, 10);
  const unitTorus = new THREE.TorusGeometry(0.46, 0.08, 8, 20);
  const archHoodGeo = createArchHoodGeometry(2.3, 0.34, 0.24);
  const pedimentGeo = createPedimentGeometry(10.6, 2.55, 0.56);
  const plaqueGeo = new THREE.PlaneGeometry(1, 1);

  const buildEdgeMatrix = (midX: number, midZ: number, yaw: number): THREE.Matrix4 => {
    const pos = new THREE.Vector3(midX, 0, midZ);
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    return new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
  };

  // 2. Edge-by-edge articulated classical facades & balustraded parapet
  const edges = extractOutwardEdges(clean, 2.4);
  let frontEdgeIdx = 0;
  let bestFrontScore = -Infinity;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.len < 16) continue;
    const score = -e.outX * 80 + e.outZ * 25 + e.len;
    if (score > bestFrontScore) {
      bestFrontScore = score;
      frontEdgeIdx = i;
    }
  }

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const prevEdge = edges[(i - 1 + edges.length) % edges.length];
    const em = buildEdgeMatrix(edge.midX, edge.midZ, edge.yaw);
    const isFront = i === frontEdgeIdx;
    const isShortNotch = edge.len < 7.0;
    const sharpStart = prevEdge.tx * edge.tx + prevEdge.tz * edge.tz < 0.85;

    if (sharpStart) {
      const qCount = 8;
      const qStep = bodyH / qCount;
      for (let q = 0; q < qCount; q++) {
        const qw = q % 2 === 0 ? 0.54 : 0.36;
        batcher.add(
          mats.gizriTrim,
          unitBox,
          em,
          -edge.len * 0.5 + qw * 0.5 - 0.04,
          plinthH + (q + 0.5) * qStep,
          0.11,
          0,
          0,
          0,
          qw,
          qStep - 0.08,
          0.26,
          0.35,
        );
      }
    }

    batcher.add(
      mats.gizriTrim,
      unitBox,
      em,
      0,
      plinthH + 4.9,
      0.13,
      0,
      0,
      0,
      edge.len + 0.28,
      0.34,
      0.28,
      0.25,
    );

    const dentilCount = Math.max(4, Math.floor(edge.len / 0.85));
    for (let d = 0; d <= dentilCount; d++) {
      const dx = -edge.len * 0.5 + 0.35 + ((edge.len - 0.7) * d) / dentilCount;
      batcher.add(mats.gizriTrim, unitBox, em, dx, roofBaseY - 0.26, 0.2, 0, 0, 0, 0.22, 0.22, 0.22);
    }

    const paraBaseY = roofBaseY + 0.22;
    const paraH = 1.02;
    batcher.add(mats.gizriTrim, unitBox, em, 0, paraBaseY + 0.1, 0.08, 0, 0, 0, edge.len, 0.2, 0.24, 0.25);
    batcher.add(mats.gizriTrim, unitBox, em, 0, paraBaseY + paraH, 0.08, 0, 0, 0, edge.len + 0.12, 0.18, 0.3, 0.25);
    const balCount = Math.max(3, Math.floor(edge.len / 0.75));
    for (let bl = 0; bl <= balCount; bl++) {
      const bx = -edge.len * 0.5 + 0.3 + ((edge.len - 0.6) * bl) / balCount;
      const isPier = bl === 0 || bl === balCount || (balCount >= 10 && bl === Math.floor(balCount * 0.5));
      if (isPier) {
        batcher.add(mats.ivoryAshlar, unitBox, em, bx, paraBaseY + paraH * 0.52, 0.08, 0, 0, 0, 0.44, paraH + 0.08, 0.42, 0.25);
        batcher.add(mats.gizriTrim, unitBox, em, bx, paraBaseY + paraH + 0.16, 0.08, 0, 0, 0, 0.54, 0.14, 0.52, 0.25);
        batcher.add(mats.sacredBrass, unitSphere, em, bx, paraBaseY + paraH + 0.38, 0.08, 0, 0, 0, 0.16, 0.2, 0.16);
      } else {
        batcher.add(mats.ivoryAshlar, unitCyl, em, bx, paraBaseY + paraH * 0.52, 0.08, 0, 0, 0, 0.09, paraH - 0.16, 0.09);
      }
    }

    if (isShortNotch) continue;

    const usableW = Math.max(4.0, edge.len - 2.6);
    const bayCount = Math.max(2, Math.round(usableW / 4.4));
    const bayW = usableW / bayCount;

    for (let bi = 0; bi < bayCount; bi++) {
      const bx = -usableW * 0.5 + (bi + 0.5) * bayW;

      if (bi > 0) {
        const px = -usableW * 0.5 + bi * bayW;
        if (!(isFront && Math.abs(px) < 4.9)) {
          batcher.add(mats.gizriTrim, unitBox, em, px, plinthH + bodyH * 0.5, 0.08, 0, 0, 0, 0.42, bodyH - 0.2, 0.24, 0.25);
        }
      }

      const skipGroundFront = isFront && Math.abs(bx) < 5.05;
      const skipUpperFront = isFront && Math.abs(bx) < 5.85;
      const isLit = (bi + i) % 2 === 0;

      if (!skipGroundFront) {
        const gWinW = 1.9;
        const gWinH = 2.85;
        const gWinY = plinthH + 2.35;
        batcher.add(isLit ? mats.warmSanctuaryGlass : mats.darkGlass, unitBox, em, bx, gWinY, 0.03, 0, 0, 0, gWinW, gWinH, 0.08);
        batcher.add(mats.gizriTrim, archHoodGeo, em, bx, gWinY + gWinH * 0.5 - 0.02, 0.14, 0, 0, 0, 0.92, 0.85, 1.0);
        batcher.add(mats.gizriTrim, unitBox, em, bx, gWinY - gWinH * 0.5 - 0.1, 0.16, 0, 0, 0, gWinW + 0.34, 0.16, 0.3, 0.3);
        batcher.add(mats.gizriTrim, unitBox, em, bx, gWinY + gWinH * 0.5 + 0.86, 0.16, 0, 0, 0, 0.24, 0.3, 0.2);
        for (const side of [-1, 1]) {
          batcher.add(
            mats.burmaTeak,
            unitBox,
            em,
            bx + side * (gWinW * 0.5 + 0.28),
            gWinY,
            0.11,
            0,
            0,
            0,
            0.46,
            gWinH,
            0.08,
            0.35,
          );
        }
        batcher.add(mats.wroughtIron, unitBox, em, bx, gWinY, 0.08, 0, 0, 0, gWinW, 0.05, 0.04);
        batcher.add(mats.wroughtIron, unitBox, em, bx, gWinY + 0.65, 0.08, 0, 0, 0, gWinW, 0.05, 0.04);
      }

      if (!skipUpperFront) {
        const uWinW = 1.65;
        const uWinH = 2.1;
        const uWinY = plinthH + 6.9;
        batcher.add(isLit ? mats.darkGlass : mats.warmSanctuaryGlass, unitBox, em, bx, uWinY, 0.03, 0, 0, 0, uWinW, uWinH, 0.08);
        batcher.add(mats.gizriTrim, archHoodGeo, em, bx, uWinY + uWinH * 0.5 - 0.04, 0.14, 0, 0, 0, 0.8, 0.72, 1.0);
        batcher.add(mats.gizriTrim, unitBox, em, bx, uWinY - uWinH * 0.5 - 0.09, 0.16, 0, 0, 0, uWinW + 0.3, 0.14, 0.26, 0.3);
        batcher.add(mats.burmaTeak, unitBox, em, bx, uWinY, 0.08, 0, 0, 0, 0.08, uWinH, 0.08);
        batcher.add(mats.burmaTeak, unitBox, em, bx, uWinY + 0.25, 0.08, 0, 0, 0, uWinW, 0.07, 0.08);
      }
    }
  }

  // 3. Monumental Achaemenid-Revival Entrance Portico + Faravahar (Dr. Daud Pota Rd)
  const frontEdge = edges[frontEdgeIdx];
  const frontEm = buildEdgeMatrix(frontEdge.midX, frontEdge.midZ, frontEdge.yaw);
  const porticoW = 10.2;
  const porticoD = 2.6;
  const colH = 6.2;
  const porchFloorY = plinthH;

  // Solid Dr. Daud Pota Rd Forecourt Paving Slab & Street Curb beneath steps, fence, gate piers & planters
  const forecourtDepth = porticoD + 2.75;
  const forecourtCenterZ = porticoD * 0.5 + 1.075;
  batcher.add(
    mats.courtyardPaving,
    unitBox,
    frontEm,
    0,
    apronH * 0.5,
    forecourtCenterZ,
    0,
    0,
    0,
    frontEdge.len + 0.9,
    apronH,
    forecourtDepth,
    0.22,
  );
  batcher.add(
    mats.basaltPlinth,
    unitBox,
    frontEm,
    0,
    apronH * 0.5 + 0.02,
    porticoD + 2.42,
    0,
    0,
    0,
    frontEdge.len + 0.94,
    apronH + 0.04,
    0.16,
    0.3,
  );

  // Portico Base Platform + Wide 5-Step Makrana Marble Staircase
  batcher.add(mats.basaltPlinth, unitBox, frontEm, 0, plinthH * 0.5, porticoD * 0.5, 0, 0, 0, porticoW + 0.5, plinthH, porticoD + 0.4, 0.25);
  batcher.add(mats.whiteMarble, unitBox, frontEm, 0, plinthH + 0.04, porticoD * 0.5, 0, 0, 0, porticoW + 0.32, 0.09, porticoD + 0.28, 0.25);
  const stepCount = 5;
  for (let s = 0; s < stepCount; s++) {
    const sh = plinthH / stepCount;
    const sy = (stepCount - s) * sh;
    const sz = porticoD + 0.18 + s * 0.34;
    batcher.add(mats.whiteMarble, unitBox, frontEm, 0, sy - sh * 0.5, sz, 0, 0, 0, porticoW - 1.4 + s * 0.12, sh, 0.38, 0.25);
  }

  // Flanking Step Cheek Walls capped with Twin Carved Stone Afargan Fire-Urn Pedestals
  for (const side of [-1, 1]) {
    const sx = side * (porticoW * 0.5 - 0.35);
    const sz = porticoD + 1.1;
    batcher.add(mats.ivoryAshlar, unitBox, frontEm, sx, 0.58, sz, 0, 0, 0, 0.92, 1.16, 1.7, 0.25);
    batcher.add(mats.gizriTrim, unitBox, frontEm, sx, 1.22, sz, 0, 0, 0, 1.06, 0.14, 1.84, 0.25);
    batcher.add(mats.sacredBrass, unitCyl, frontEm, sx, 1.48, sz, 0, 0, 0, 0.24, 0.36, 0.24);
    batcher.add(mats.sacredBrass, unitCyl, frontEm, sx, 1.76, sz, 0, 0, 0, 0.34, 0.2, 0.34);
    batcher.add(mats.atashEmber, unitSphere, frontEm, sx, 1.94, sz, 0, 0, 0, 0.18, 0.22, 0.18);
  }

  // 4 Fluted Classical / Persepolitan-Inspired Columns with Double-Bull Scroll Capitals
  const colXs = [-porticoW * 0.42, -porticoW * 0.15, porticoW * 0.15, porticoW * 0.42];
  for (const cx of colXs) {
    const cz = porticoD - 0.45;
    batcher.add(mats.whiteMarble, unitBox, frontEm, cx, porchFloorY + 0.22, cz, 0, 0, 0, 0.94, 0.44, 0.94, 0.35);
    batcher.add(mats.gizriTrim, unitCyl, frontEm, cx, porchFloorY + 0.54, cz, 0, 0, 0, 0.42, 0.2, 0.42);
    batcher.add(mats.ivoryAshlar, unitCyl, frontEm, cx, porchFloorY + 0.64 + (colH - 1.45) * 0.5, cz, 0, 0, 0, 0.31, colH - 1.45, 0.31);
    const capY = porchFloorY + colH - 0.62;
    batcher.add(mats.gizriTrim, unitBox, frontEm, cx, capY, cz, 0, 0, 0, 0.72, 0.42, 0.72, 0.3);
    batcher.add(mats.gizriTrim, unitBox, frontEm, cx, capY + 0.28, cz, 0, 0, 0, 1.05, 0.24, 0.68, 0.3);
    batcher.add(mats.sacredBrass, unitBox, frontEm, cx, capY + 0.42, cz, 0, 0, 0, 1.12, 0.08, 0.72);
  }

  const entabY = porchFloorY + colH;
  batcher.add(mats.gizriTrim, unitBox, frontEm, 0, entabY + 0.36, porticoD * 0.5, 0, 0, 0, porticoW + 0.56, 0.74, porticoD + 0.52, 0.22);
  batcher.add(mats.ivoryAshlar, unitBox, frontEm, 0, entabY + 0.76, porticoD * 0.5 + 0.04, 0, 0, 0, porticoW + 0.72, 0.18, porticoD + 0.68, 0.22);
  batcher.add(mats.sacredBrass, unitCyl, frontEm, 0, entabY - 0.55, porticoD * 0.48, 0, 0, 0, 0.03, 0.9, 0.03);
  batcher.add(mats.lanternGlow, unitSphere, frontEm, 0, entabY - 1.12, porticoD * 0.48, 0, 0, 0, 0.22, 0.26, 0.22);

  batcher.add(mats.ivoryAshlar, pedimentGeo, frontEm, 0, entabY + 0.85, porticoD - 0.28, 0, 0, 0, 1.0, 1.0, 1.0, 0.22);
  batcher.add(mats.gizriTrim, unitBox, frontEm, -2.85, entabY + 2.15, porticoD + 0.05, 0, 0, 0.44, 6.2, 0.22, 0.42, 0.25);
  batcher.add(mats.gizriTrim, unitBox, frontEm, 2.85, entabY + 2.15, porticoD + 0.05, 0, 0, -0.44, 6.2, 0.22, 0.42, 0.25);

  // Signature 3D Gilded-Brass FARAVAHAR Emblem mounted on Pediment Tympanum
  const farY = entabY + 1.88;
  const farZ = porticoD + 0.14;
  batcher.add(mats.gizriTrim, unitCyl, frontEm, 0, farY, farZ - 0.05, Math.PI * 0.5, 0, 0, 0.34, 0.08, 0.34);
  batcher.add(mats.burmaTeak, unitCyl, frontEm, 0, farY, farZ - 0.02, Math.PI * 0.5, 0, 0, 0.28, 0.07, 0.28);
  batcher.add(mats.sacredBrass, unitTorus, frontEm, 0, farY, farZ, 0, 0, 0, 0.66, 0.66, 0.78);
  for (const side of [-1, 1]) {
    batcher.add(mats.sacredBrass, unitBox, frontEm, side * 1.1, farY + 0.16, farZ, 0, 0, side * 0.08, 1.82, 0.16, 0.12);
    batcher.add(mats.sacredBrass, unitBox, frontEm, side * 0.99, farY - 0.03, farZ, 0, 0, side * 0.04, 1.5, 0.13, 0.1);
    batcher.add(mats.sacredBrass, unitBox, frontEm, side * 0.84, farY - 0.2, farZ, 0, 0, 0, 1.12, 0.1, 0.08);
    batcher.add(mats.sacredBrass, unitBox, frontEm, side * 0.52, farY - 0.4, farZ, 0, 0, side * -0.5, 0.58, 0.07, 0.08);
  }
  batcher.add(mats.sacredBrass, unitCone, frontEm, 0, farY - 0.46, farZ, Math.PI, 0, 0, 0.32, 0.48, 0.1);
  batcher.add(mats.sacredBrass, unitBox, frontEm, 0, farY + 0.28, farZ, 0, 0, 0, 0.28, 0.08, 0.14);
  batcher.add(mats.sacredBrass, unitCyl, frontEm, 0, farY + 0.44, farZ, 0, 0, 0, 0.11, 0.34, 0.11);
  batcher.add(mats.sacredBrass, unitSphere, frontEm, 0, farY + 0.65, farZ, 0, 0, 0, 0.11, 0.11, 0.1);
  batcher.add(mats.sacredBrass, unitBox, frontEm, 0, farY + 0.77, farZ, 0, 0, 0, 0.16, 0.07, 0.1);

  // Double Paneled Burma Teak Sanctuary Entrance Doors & Arched Fanlight
  batcher.add(mats.burmaTeak, unitBox, frontEm, 0, porchFloorY + 1.95, 0.14, 0, 0, 0, 3.05, 3.9, 0.18, 0.35);
  batcher.add(mats.gizriTrim, unitBox, frontEm, 0, porchFloorY + 2.0, 0.08, 0, 0, 0, 3.65, 4.15, 0.18, 0.25);
  batcher.add(mats.sacredBrass, unitBox, frontEm, 0, porchFloorY + 1.95, 0.25, 0, 0, 0, 0.06, 3.9, 0.04);
  batcher.add(mats.sacredBrass, unitSphere, frontEm, -0.26, porchFloorY + 1.55, 0.28, 0, 0, 0, 0.07, 0.07, 0.07);
  batcher.add(mats.sacredBrass, unitSphere, frontEm, 0.26, porchFloorY + 1.55, 0.28, 0, 0, 0, 0.07, 0.07, 0.07);
  batcher.add(mats.warmSanctuaryGlass, archHoodGeo, frontEm, 0, porchFloorY + 3.9, 0.12, 0, 0, 0, 1.32, 1.15, 0.6);

  const mainPlaque = new THREE.Mesh(trackGeo(plaqueGeo.clone()), mats.plaqueMain);
  mainPlaque.name = 'agiary_heritage_plaque';
  const mpPos = new THREE.Vector3(0, entabY + 0.38, porticoD + 0.29).applyMatrix4(frontEm);
  mainPlaque.position.copy(mpPos);
  mainPlaque.rotation.y = frontEdge.yaw;
  mainPlaque.scale.set(5.4, 0.88, 1);
  group.add(mainPlaque);

  const entryWorld = new THREE.Vector3(0, plinthH + 2.0, porticoD + 0.8).applyMatrix4(frontEm);
  const sanctuaryMeta: InteractiveShopMetadata = {
    id: 'parsi_temple_sanctuary',
    name: 'H. J. Behrana Dar-e-Meher',
    category: 'heritage_temple',
    phone: '021-32781849',
    status: 'open',
    floor: 0,
    facadeIndex: frontEdgeIdx,
    bayIndex: 0,
    widthMeters: 10.2,
    worldCenter: {
      x: Number(entryWorld.x.toFixed(2)),
      y: Number(entryWorld.y.toFixed(2)),
      z: Number(entryWorld.z.toFixed(2)),
    },
    facingYaw: Number(frontEdge.yaw.toFixed(4)),
    description:
      'Consecrated in 1849 on Dr. Daud Pota Road (Frere Street), Saddar. One of Karachi’s oldest Zoroastrian fire temples, preserving Achaemenid-Revival columns, Faravahar iconography, and sacred heritage.',
  };
  interactiveShops.push(sanctuaryMeta);
  mainPlaque.userData.interactiveShop = sanctuaryMeta;

  for (const side of [-1, 1]) {
    const startX = side * 5.8;
    const endX = side * (frontEdge.len * 0.5 - 0.4);
    const segLen = Math.abs(endX - startX);
    const segCx = (startX + endX) * 0.5;
    const fz = porticoD + 1.45;
    batcher.add(mats.basaltPlinth, unitBox, frontEm, segCx, 0.13, fz, 0, 0, 0, segLen + 0.1, 0.14, 0.42, 0.25);
    batcher.add(mats.ivoryAshlar, unitBox, frontEm, segCx, 0.48, fz, 0, 0, 0, segLen, 0.72, 0.34, 0.25);
    batcher.add(mats.gizriTrim, unitBox, frontEm, segCx, 0.88, fz, 0, 0, 0, segLen + 0.08, 0.12, 0.42, 0.25);
    batcher.add(mats.wroughtIron, unitBox, frontEm, segCx, 1.85, fz, 0, 0, 0, segLen, 0.06, 0.06);
    const pCount = Math.max(4, Math.floor(segLen / 0.45));
    for (let p = 0; p <= pCount; p++) {
      const px = startX + ((endX - startX) * p) / pCount;
      batcher.add(mats.wroughtIron, unitCyl, frontEm, px, 1.42, fz, 0, 0, 0, 0.025, 0.96, 0.025);
      batcher.add(mats.sacredBrass, unitCone, frontEm, px, 1.98, fz, 0, 0, 0, 0.04, 0.12, 0.04);
    }

    const pierX = side * 5.45;
    batcher.add(mats.basaltPlinth, unitBox, frontEm, pierX, 0.16, fz, 0, 0, 0, 1.0, 0.22, 1.0, 0.25);
    batcher.add(mats.ivoryAshlar, unitBox, frontEm, pierX, 1.42, fz, 0, 0, 0, 0.88, 2.56, 0.88, 0.25);
    batcher.add(mats.gizriTrim, unitBox, frontEm, pierX, 2.78, fz, 0, 0, 0, 1.04, 0.18, 1.04, 0.25);
    batcher.add(mats.lanternGlow, unitSphere, frontEm, pierX, 3.06, fz, 0, 0, 0, 0.22, 0.22, 0.22);

    const potX = side * 4.55;
    const potZ = porticoD + 1.95;
    batcher.add(mats.terracottaPot, unitCyl, frontEm, potX, 0.36, potZ, 0, 0, 0, 0.32, 0.56, 0.32);
    batcher.add(mats.terracottaPot, unitCyl, frontEm, potX, 0.65, potZ, 0, 0, 0, 0.38, 0.09, 0.38);
    batcher.add(mats.cypressFoliage, unitCone, frontEm, potX, 1.48, potZ, 0, 0, 0, 0.42, 1.65, 0.42);
    batcher.add(mats.cypressFoliage, unitCone, frontEm, potX, 2.02, potZ, 0, 0, 0, 0.28, 1.15, 0.28);
  }

  const gateSign = new THREE.Mesh(trackGeo(plaqueGeo.clone()), mats.plaqueGate);
  gateSign.name = 'agiary_gate_trust_plaque';
  const gsPos = new THREE.Vector3(-5.45, 1.8, porticoD + 1.92).applyMatrix4(frontEm);
  gateSign.position.copy(gsPos);
  gateSign.rotation.y = frontEdge.yaw;
  gateSign.scale.set(0.84, 0.46, 1);
  group.add(gateSign);

  const trustMeta: InteractiveShopMetadata = {
    id: 'parsi_temple_trust_desk',
    name: 'Dar-e-Meher Trust Office',
    category: 'community_trust',
    phone: '021-32781849',
    status: 'open',
    floor: 0,
    facadeIndex: frontEdgeIdx,
    bayIndex: 1,
    widthMeters: 2.2,
    worldCenter: {
      x: Number(gsPos.x.toFixed(2)),
      y: Number(gsPos.y.toFixed(2)),
      z: Number(gsPos.z.toFixed(2)),
    },
    facingYaw: Number(frontEdge.yaw.toFixed(4)),
    description:
      'Karachi Zoroastrian community trust & heritage conservation office overseeing the H. J. Behrana Agiary precinct on Dr. Daud Pota Road.',
  };
  interactiveShops.push(trustMeta);
  gateSign.userData.interactiveShop = trustMeta;

  // 4. Pitched Mangalore Terracotta-Tile Hipped Roof + Clerestory Lantern + Atash Urn
  const frame = computeOrientedFrameFromFootprint(clean, { x: frontEdge.midX, z: frontEdge.midZ });
  const roofYaw = Math.atan2(frame.uX, frame.uZ) - Math.PI * 0.5;
  const roofW = Math.max(10, frame.widthU * 0.72);
  const roofD = Math.max(8.5, frame.depthV * 0.7);
  const roofH = 3.25;

  const hipGeo = trackGeo(createHippedRoofGeometry(roofW, roofD, roofH, 0.52));
  const hipRoofMesh = new THREE.Mesh(hipGeo, mats.mangaloreTile);
  hipRoofMesh.name = 'agiary_pitched_roof';
  hipRoofMesh.position.set(frame.centerX, roofBaseY + 0.24, frame.centerZ);
  hipRoofMesh.rotation.y = roofYaw;
  hipRoofMesh.castShadow = castShadows;
  hipRoofMesh.receiveShadow = true;
  group.add(hipRoofMesh);

  const roofEm = new THREE.Matrix4().compose(
    new THREE.Vector3(frame.centerX, roofBaseY + 0.24, frame.centerZ),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, roofYaw, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  const ridgeAlongX = roofW >= roofD;
  const ridgeSpan = Math.max(0.8, (ridgeAlongX ? roofW : roofD) * 0.52);
  batcher.add(
    mats.gizriTrim,
    unitBox,
    roofEm,
    0,
    roofH + 0.05,
    0,
    0,
    0,
    0,
    ridgeAlongX ? ridgeSpan : 0.34,
    0.2,
    ridgeAlongX ? 0.34 : ridgeSpan,
    0.3,
  );
  batcher.add(mats.ivoryAshlar, unitBox, roofEm, 0, roofH - 0.1, 0, 0, 0, 0, 3.6, 1.35, 2.4, 0.25);
  batcher.add(mats.warmSanctuaryGlass, unitBox, roofEm, 0, roofH + 0.1, 1.22, 0, 0, 0, 2.4, 0.65, 0.08);
  batcher.add(mats.warmSanctuaryGlass, unitBox, roofEm, 0, roofH + 0.1, -1.22, 0, 0, 0, 2.4, 0.65, 0.08);
  batcher.add(mats.gizriTrim, unitBox, roofEm, 0, roofH + 0.64, 0, 0, 0, 0, 4.1, 0.2, 2.9, 0.25);

  const urnGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.72, 1.15, 14));
  const urnMesh = new THREE.Mesh(urnGeo, mats.sacredBrass);
  urnMesh.name = 'agiary_atash_urn';
  urnMesh.position.set(frame.centerX, roofBaseY + 0.24 + roofH + 1.28, frame.centerZ);
  urnMesh.castShadow = castShadows;
  group.add(urnMesh);

  const rimGeo = unitCylinderRim(0.68, 0.14);
  batcher.add(mats.sacredBrass, rimGeo, roofEm, 0, roofH + 1.92, 0);
  batcher.add(mats.sacredBrass, unitCyl, roofEm, 0, roofH + 0.76, 0, 0, 0, 0, 0.84, 0.12, 0.84);
  batcher.add(mats.atashEmber, unitSphere, roofEm, 0, roofH + 2.22, 0, 0, 0, 0, 0.34, 0.44, 0.34);

  const porchLight = new THREE.Vector3(0, plinthH + 4.8, porticoD * 0.6).applyMatrix4(frontEm);
  worldNightLightAnchors.push({
    x: Number(porchLight.x.toFixed(2)),
    y: Number(porchLight.y.toFixed(2)),
    z: Number(porchLight.z.toFixed(2)),
    colorHex: 0xffc970,
    maxIntensity: 2.3,
    distance: 22,
  });
  const gateLight = new THREE.Vector3(0, 3.3, porticoD + 2.2).applyMatrix4(frontEm);
  worldNightLightAnchors.push({
    x: Number(gateLight.x.toFixed(2)),
    y: Number(gateLight.y.toFixed(2)),
    z: Number(gateLight.z.toFixed(2)),
    colorHex: 0xffd58a,
    maxIntensity: 1.9,
    distance: 18,
  });

  const castShadowSet = new Set<THREE.Material>([
    mats.ivoryAshlar,
    mats.gizriTrim,
    mats.basaltPlinth,
    mats.burmaTeak,
    mats.sacredBrass,
    mats.wroughtIron,
    mats.cypressFoliage,
  ]);
  batcher.flush(group, trackGeo, castShadowSet, castShadows);

  unitBox.dispose();
  unitCyl.dispose();
  unitSphere.dispose();
  unitCone.dispose();
  unitTorus.dispose();
  archHoodGeo.dispose();
  pedimentGeo.dispose();
  plaqueGeo.dispose();
  rimGeo.dispose();

  const extraMaterials: THREE.Material[] = [
    mats.ivoryAshlar,
    mats.gizriTrim,
    mats.mangaloreTile,
    mats.whiteMarble,
    mats.basaltPlinth,
    mats.courtyardPaving,
    mats.burmaTeak,
    mats.sacredBrass,
    mats.wroughtIron,
    mats.darkGlass,
    mats.warmSanctuaryGlass,
    mats.atashEmber,
    mats.terracottaPot,
    mats.cypressFoliage,
    mats.lanternGlow,
    mats.plaqueMain,
    mats.plaqueGate,
  ];

  const setNightFactor = (nightFactor: number): void => {
    const t = Math.max(0, Math.min(1, nightFactor));
    mats.warmSanctuaryGlass.emissiveIntensity = 0.06 + t * 1.15;
    mats.darkGlass.emissiveIntensity = 0.04 + t * 0.18;
    mats.lanternGlow.emissiveIntensity = 0.22 + t * 1.65;
    mats.atashEmber.emissiveIntensity = 0.8 + t * 1.85;
    mats.plaqueMain.emissiveIntensity = 0.06 + t * 0.82;
    mats.plaqueGate.emissiveIntensity = 0.06 + t * 0.78;
  };

  setNightFactor(0.18);

  return {
    group,
    geometries,
    extraMaterials,
    setNightFactor,
    worldNightLightAnchors,
    interactiveShops,
  };
}
