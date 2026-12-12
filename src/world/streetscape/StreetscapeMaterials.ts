import * as THREE from 'three';
import { applyKarachiWeatheringShader } from '../../environment/karachiMaterialShaders';
import type { StreetscapeBucketName } from './roadGeometrySolver';

function createRng(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(
  u: number,
  v: number,
  freq: number,
  seed: number,
): number {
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

function buildNormalTextureFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  anisotropy: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const dX = height[y * size + xp] - height[y * size + xm];
      const dY = height[yp * size + x] - height[ym * size + x];

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildRoughnessTexture(
  roughness: Float32Array,
  size: number,
  anisotropy: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const val = Math.max(0, Math.min(255, Math.round(roughness[i] * 255)));
    const idx = i * 4;
    data[idx] = val;
    data[idx + 1] = val;
    data[idx + 2] = val;
    data[idx + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

interface GeneratedPbrMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

/**
 * Generates seamless Karachi asphalt PBR maps (albedo, Sobel normal, calibrated roughness).
 */
function createAsphaltPbrMaps(
  options: {
    baseRgb: [number, number, number];
    dustStrength: number;
    crackOpacity?: number;
    seed: number;
    anisotropy: number;
    size?: number;
  },
): GeneratedPbrMaps {
  const size = options.size ?? 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const px = img.data;

  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const [br, bg, bb] = options.baseRgb;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const mid = tileableValueNoise(u, v, 24, options.seed + 17);
      const fine = tileableValueNoise(u, v, 64, options.seed + 53);
      const grit = hash2D(x, y, size, options.seed + 97);
      const chip = grit > 0.72 ? (grit - 0.72) * 0.65 : 0;

      // Isotropic fine Karachi bitumen aggregate (all broad wear patches come from world-space shader)
      const h = 0.42 + mid * 0.16 + fine * 0.24 + grit * 0.18;
      height[y * size + x] = h;

      const dustMask = Math.max(0, (mid - 0.52) * options.dustStrength);
      rough[y * size + x] = Math.min(
        0.96,
        Math.max(0.66, 0.84 + (0.5 - grit) * 0.1 + dustMask * 0.08),
      );

      const shade = (fine - 0.5) * 14 + (grit - 0.5) * 16 + chip * 18;
      const r = br + shade + dustMask * 26;
      const g = bg + shade + dustMask * 22;
      const b = bb + shade + dustMask * 14;

      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(r)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      px[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle hairline tar seams (disabled for terracotta BRT concrete)
  const crackOpacity = options.crackOpacity ?? 0.12;
  if (crackOpacity > 0.01) {
    const rng = createRng(options.seed + 313);
    ctx.strokeStyle = `rgba(22, 23, 25, ${crackOpacity})`;
    ctx.lineWidth = 0.8;
    for (let c = 0; c < 3; c++) {
      let cx = rng() * size;
      let cy = rng() * size;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 10; s++) {
        cx += (rng() - 0.5) * 18;
        cy += (rng() - 0.3) * 20;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = options.anisotropy;
  map.needsUpdate = true;

  const normalMap = buildNormalTextureFromHeight(height, size, 1.15, options.anisotropy);
  const roughnessMap = buildRoughnessTexture(rough, size, options.anisotropy);

  return { map, normalMap, roughnessMap };
}

function createSidewalkPaverPbrMaps(
  options: {
    baseRgb: [number, number, number];
    gridTiles: number;
    seed: number;
    anisotropy: number;
    staggeredBrick?: boolean;
    size?: number;
  },
): GeneratedPbrMaps {
  const size = options.size ?? 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const px = img.data;

  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const [br, bg, bb] = options.baseRgb;
  const tilesX = options.gridTiles;
  const tilesY = options.staggeredBrick ? options.gridTiles * 2 : options.gridTiles;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowF = v * tilesY;
    const row = Math.floor(rowF);
    const localV = rowF - row;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stagger = options.staggeredBrick && row % 2 === 1 ? 0.5 : 0;
      const colF = u * tilesX + stagger;
      const col = Math.floor(colF);
      const localU = colF - col;

      const edgeDist = Math.min(localU, 1 - localU, localV, 1 - localV);
      const jointThreshold = options.staggeredBrick ? 0.036 : 0.022;
      const isJoint = edgeDist < jointThreshold;
      const tileTone = (hash2D(col, row, 32, options.seed) - 0.5) * 14;
      const grain = (tileableValueNoise(u, v, 36, options.seed + 29) - 0.5) * 12;
      const fine = (hash2D(x, y, size, options.seed + 71) - 0.5) * 8;

      const h = isJoint
        ? 0.24 + (edgeDist / jointThreshold) * 0.25
        : 0.72 + tileableValueNoise(u, v, 24, options.seed + 11) * 0.2;
      height[y * size + x] = h;
      rough[y * size + x] = isJoint ? 0.96 : 0.85;

      const jointDarken = isJoint ? -22 : 0;
      const r = br + tileTone + grain + fine + jointDarken;
      const g = bg + tileTone + grain * 0.9 + fine + jointDarken;
      const b = bb + tileTone + grain * 0.8 + fine + jointDarken;

      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(r)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      px[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = options.anisotropy;
  map.needsUpdate = true;

  const normalMap = buildNormalTextureFromHeight(height, size, 3.2, options.anisotropy);
  const roughnessMap = buildRoughnessTexture(rough, size, options.anisotropy);
  return { map, normalMap, roughnessMap };
}

function createKerbstonePbrMaps(
  paintedYellowBlack: boolean,
  anisotropy: number,
): GeneratedPbrMaps {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const px = img.data;

  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const isYellowStripe = Math.floor(v * 2) % 2 === 0;
    const vFrac = (v * 2) % 1;
    const seam = vFrac < 0.04 || vFrac > 0.96;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = (tileableValueNoise(u, v, 16, 808) - 0.5) * 20;
      const grain = (hash2D(x, y, size, 909) - 0.5) * 14;

      height[y * size + x] = seam ? 0.22 : 0.78 + n * 0.008;
      rough[y * size + x] = paintedYellowBlack ? 0.76 : 0.88;

      let r = 172;
      let g = 160;
      let b = 143;
      if (paintedYellowBlack) {
        if (isYellowStripe) {
          r = 205;
          g = 152;
          b = 46;
        } else {
          r = 40;
          g = 42;
          b = 46;
        }
      }

      const seamDrop = seam ? -32 : 0;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(r + n + grain + seamDrop)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(g + n + grain + seamDrop)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(b + n + grain + seamDrop)));
      px[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  const normalMap = buildNormalTextureFromHeight(height, size, 2.8, anisotropy);
  const roughnessMap = buildRoughnessTexture(rough, size, anisotropy);
  return { map, normalMap, roughnessMap };
}

export class StreetscapeMaterials {
  public readonly bucketMaterials: Record<StreetscapeBucketName, THREE.MeshStandardMaterial>;
  private readonly ownedTextures: THREE.Texture[] = [];

  constructor(anisotropy: number, textureSize: number = 512) {
    const arterialMaps = createAsphaltPbrMaps({
      baseRgb: [49, 52, 57],
      dustStrength: 0.45,
      seed: 101,
      anisotropy,
      size: textureSize,
    });
    const secondaryMaps = createAsphaltPbrMaps({
      baseRgb: [64, 63, 61],
      dustStrength: 0.72,
      seed: 202,
      anisotropy,
      size: textureSize,
    });
    const localMaps = createAsphaltPbrMaps({
      baseRgb: [77, 73, 67],
      dustStrength: 0.95,
      seed: 303,
      anisotropy,
      size: textureSize,
    });
    const brtMaps = createAsphaltPbrMaps({
      baseRgb: [122, 58, 47],
      dustStrength: 0.3,
      crackOpacity: 0,
      seed: 404,
      anisotropy,
      size: textureSize,
    });
    const sidewalkMaps = createSidewalkPaverPbrMaps({
      baseRgb: [152, 143, 130],
      gridTiles: 6,
      seed: 505,
      anisotropy,
      staggeredBrick: false,
      size: textureSize,
    });
    const pedestrianMaps = createSidewalkPaverPbrMaps({
      baseRgb: [156, 131, 104],
      gridTiles: 7,
      seed: 606,
      anisotropy,
      staggeredBrick: true,
      size: textureSize,
    });
    const kerbStoneMaps = createKerbstonePbrMaps(false, anisotropy);
    const kerbPaintedMaps = createKerbstonePbrMaps(true, anisotropy);
    const medianIslandMaps = createSidewalkPaverPbrMaps({
      baseRgb: [154, 135, 112],
      gridTiles: 6,
      seed: 707,
      anisotropy,
      staggeredBrick: true,
      size: textureSize,
    });

    for (const bundle of [
      arterialMaps,
      secondaryMaps,
      localMaps,
      brtMaps,
      sidewalkMaps,
      pedestrianMaps,
      kerbStoneMaps,
      kerbPaintedMaps,
      medianIslandMaps,
    ]) {
      this.ownedTextures.push(bundle.map, bundle.normalMap, bundle.roughnessMap);
    }

    this.bucketMaterials = {
      arterial_asphalt: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: arterialMaps.map,
        normalMap: arterialMaps.normalMap,
        normalScale: new THREE.Vector2(0.36, 0.36),
        roughnessMap: arterialMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      }),
      secondary_asphalt: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: secondaryMaps.map,
        normalMap: secondaryMaps.normalMap,
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughnessMap: secondaryMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      local_asphalt: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: localMaps.map,
        normalMap: localMaps.normalMap,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: localMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.02,
      }),
      brt_busway: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: brtMaps.map,
        normalMap: brtMaps.normalMap,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: brtMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -3,
      }),
      pedestrian_paver: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: pedestrianMaps.map,
        normalMap: pedestrianMaps.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: pedestrianMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.02,
      }),
      sidewalk_paver: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: sidewalkMaps.map,
        normalMap: sidewalkMaps.normalMap,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughnessMap: sidewalkMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.02,
      }),
      median_island: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: medianIslandMaps.map,
        normalMap: medianIslandMaps.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: medianIslandMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.02,
      }),
      kerb_stone: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: kerbStoneMaps.map,
        normalMap: kerbStoneMaps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: kerbStoneMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.03,
      }),
      kerb_painted: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: kerbPaintedMaps.map,
        normalMap: kerbPaintedMaps.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: kerbPaintedMaps.roughnessMap,
        roughness: 1.0,
        metalness: 0.05,
      }),
      markings_white: new THREE.MeshStandardMaterial({
        color: 0xc2b9a7,
        roughness: 0.86,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -5,
      }),
      markings_yellow: new THREE.MeshStandardMaterial({
        color: 0xcf9324,
        roughness: 0.82,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -5,
      }),
    };

    applyKarachiWeatheringShader(this.bucketMaterials.markings_white, {
      kind: 'asphalt',
      dustStrength: 0.14,
      sheenStrength: 0.05,
    });
    applyKarachiWeatheringShader(this.bucketMaterials.markings_yellow, {
      kind: 'asphalt',
      dustStrength: 0.12,
      sheenStrength: 0.05,
    });

    applyKarachiWeatheringShader(this.bucketMaterials.arterial_asphalt, {
      kind: 'asphalt',
      dustStrength: 0.075,
      sheenStrength: 0.16,
    });
    applyKarachiWeatheringShader(this.bucketMaterials.secondary_asphalt, {
      kind: 'asphalt',
      dustStrength: 0.095,
      sheenStrength: 0.13,
    });
    applyKarachiWeatheringShader(this.bucketMaterials.local_asphalt, {
      kind: 'asphalt',
      dustStrength: 0.12,
      sheenStrength: 0.1,
    });
    applyKarachiWeatheringShader(this.bucketMaterials.brt_busway, {
      kind: 'asphalt',
      dustStrength: 0.055,
      sheenStrength: 0.08,
    });
    for (const paverMat of [
      this.bucketMaterials.pedestrian_paver,
      this.bucketMaterials.sidewalk_paver,
      this.bucketMaterials.median_island,
      this.bucketMaterials.kerb_stone,
    ]) {
      applyKarachiWeatheringShader(paverMat, {
        kind: 'masonry',
        dampHeight: 0.0,
        streakStrength: 0.0,
        dustStrength: 0.075,
      });
    }
  }

  public setAnisotropy(anisotropy: number): void {
    for (const tex of this.ownedTextures) {
      tex.anisotropy = anisotropy;
      tex.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures.length = 0;
    for (const mat of Object.values(this.bucketMaterials)) {
      mat.dispose();
    }
  }
}
