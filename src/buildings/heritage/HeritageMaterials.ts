import * as THREE from 'three';
import {
  applyKarachiFoliageSwayShader,
  applyKarachiWeatheringShader,
  applyKarachiWindowParallaxShader,
  KARACHI_WORLD_SHADER_UNIFORMS,
} from '../../environment/karachiMaterialShaders';
import { chainMaterialOnBeforeCompile } from '../../environment/materialShaderHook';

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(u: number, v: number, freq: number, seed: number): number {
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
  return (n00 + (n10 - n00) * sx) + ((n01 + (n11 - n01) * sx) - (n00 + (n10 - n00) * sx)) * sy;
}

function buildNormalTexture(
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
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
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
  rough: Float32Array,
  size: number,
  anisotropy: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const val = Math.max(0, Math.min(255, Math.round(rough[i] * 255)));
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

interface PbrBundle {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

function createAshlarMasonryPbr(options: {
  baseRgb: [number, number, number];
  mortarRgb: [number, number, number];
  courses: number;
  cols: number;
  jointWidth?: number;
  blockVariation?: number;
  weatherStreaks?: number;
  normalStrength?: number;
  seed: number;
  anisotropy: number;
  size: number;
}): PbrBundle {
  const { size, courses, cols, seed, anisotropy } = options;
  const jointWidth = options.jointWidth ?? 0.018;
  const blockVariation = options.blockVariation ?? 13;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const [br, bg, bb] = options.baseRgb;
  const [mr, mg, mb] = options.mortarRgb;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowF = v * courses;
    const row = Math.floor(rowF);
    const localV = rowF - row;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stagger = row % 2 === 1 ? 0.5 : 0;
      const colF = u * cols + stagger;
      const col = Math.floor(colF);
      const localU = colF - col;
      // Wrap block indices cleanly to tile period so staggered rows never produce vertical seams at U=0/1
      const wCol = ((col % cols) + cols) % cols;
      const wRow = ((row % courses) + courses) % courses;

      const edgeDist = Math.min(localU, 1 - localU, localV, 1 - localV);
      const isMortar = edgeDist < jointWidth;
      const blockVar = (hash2D(wCol, wRow, cols, seed) - 0.5) * blockVariation;
      const macroGrain = (tileableValueNoise(u, v, 12, seed + 13) - 0.5) * 14;
      const midGrain = (tileableValueNoise(u, v, 28, seed + 29) - 0.5) * 10;
      const fineGrain = (tileableValueNoise(u, v, 64, seed + 47) - 0.5) * 9;
      const pit = (hash2D(x, y, size, seed + 83) - 0.5) * 7;

      const streakNoise = options.weatherStreaks
        ? (tileableValueNoise(u * 2, v * 0.5, 10, seed + 79) - 0.52) * options.weatherStreaks
        : 0;
      const sootTopBottom = options.weatherStreaks
        ? (tileableValueNoise(u, v, 6, seed + 131) - 0.5) * (options.weatherStreaks * 0.65)
        : 0;

      // Subtle beveled dressed-stone chamfer near mortar line
      const bevelRamp = Math.min(1, edgeDist / (jointWidth * 2.2));
      height[y * size + x] = isMortar
        ? 0.25 + (edgeDist / jointWidth) * 0.25
        : 0.68 + bevelRamp * 0.12 + (midGrain + fineGrain) * 0.011;

      rough[y * size + x] = isMortar
        ? 0.96
        : Math.min(0.95, Math.max(0.76, 0.85 + (0.5 - tileableValueNoise(u, v, 20, seed + 91)) * 0.12));

      const idx = (y * size + x) * 4;
      if (isMortar) {
        px[idx] = Math.max(0, Math.min(255, Math.round(mr + fineGrain * 0.6)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(mg + fineGrain * 0.6)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(mb + fineGrain * 0.6)));
      } else {
        const delta = blockVar + macroGrain + midGrain + fineGrain + pit + streakNoise + sootTopBottom;
        const warmShift = (hash2D(wCol + 7, wRow + 3, cols, seed + 55) - 0.5) * 7;
        px[idx] = Math.max(0, Math.min(255, Math.round(br + delta + warmShift)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + delta * 0.94)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + delta * 0.86 - warmShift * 0.7)));
      }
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, options.normalStrength ?? 2.3, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createTeakLouverPbr(anisotropy: number, size: number): PbrBundle {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const slats = 18;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const slatFrac = (v * slats) % 1;
    const slatProfile = slatFrac < 0.18 ? 0.25 : 0.45 + 0.55 * slatFrac;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const woodGrain = (tileableValueNoise(u * 0.5, v * 4, 24, 412) - 0.5) * 16;
      const stileEdge = Math.min(u, 1 - u);
      const isStile = stileEdge < 0.08;
      height[y * size + x] = isStile ? 0.85 : slatProfile;
      rough[y * size + x] = isStile ? 0.72 : 0.82 - slatProfile * 0.1;

      const tone = isStile ? 12 : (slatProfile - 0.65) * 44;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(78 + tone + woodGrain)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(54 + tone * 0.8 + woodGrain * 0.7)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(38 + tone * 0.6 + woodGrain * 0.5)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 3.2, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createPaintedLouverShutterPbr(options: {
  baseRgb: [number, number, number];
  slats: number;
  roughnessBase: number;
  weatherStrength: number;
  seed: number;
  anisotropy: number;
  size: number;
}): PbrBundle {
  const { size, slats, roughnessBase, weatherStrength, seed, anisotropy } = options;
  const [br, bg, bb] = options.baseRgb;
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
    const slatFrac = (v * slats) % 1;
    const slatProfile = slatFrac < 0.2 ? 0.24 : 0.48 + 0.52 * slatFrac;
    const isRail = v < 0.05 || v > 0.95 || Math.abs(v - 0.5) < 0.028;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stileDist = Math.min(u, 1 - u, Math.abs(u - 0.5));
      const isStile = stileDist < 0.055;
      const isFrame = isStile || isRail;
      const grain = (tileableValueNoise(u * 0.6, v * 3.5, 22, seed) - 0.5) * 12;
      const wear = (tileableValueNoise(u, v, 9, seed + 41) - 0.5) * weatherStrength;

      height[y * size + x] = isFrame ? 0.86 : slatProfile;
      rough[y * size + x] = Math.min(0.95, Math.max(0.55, roughnessBase + (isFrame ? -0.05 : 0.06) + wear * 0.004));

      const tone = isFrame ? 8 : (slatProfile - 0.66) * 34;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(br + tone + grain + wear)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + tone * 0.85 + grain * 0.85 + wear * 0.8)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + tone * 0.78 + grain * 0.75 + wear * 0.7)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 2.85, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createVeinedMarblePbr(anisotropy: number, size: number): PbrBundle {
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
    const tileV = (v * 3) % 1;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const tileU = (u * 3) % 1;
      const edgeDist = Math.min(tileU, 1 - tileU, tileV, 1 - tileV);
      const isGrout = edgeDist < 0.012;

      const warp = tileableValueNoise(u, v, 5, 913) * 1.8 + tileableValueNoise(u, v, 11, 937) * 0.55;
      const veinRaw = Math.abs(Math.sin((u * 2.4 + v * 1.8 + warp) * Math.PI));
      const vein = Math.pow(Math.max(0, 1 - veinRaw * 4.2), 2.1);
      const cloud = (tileableValueNoise(u, v, 8, 971) - 0.5) * 14;

      height[y * size + x] = isGrout ? 0.35 : 0.76 + (cloud * 0.004);
      rough[y * size + x] = isGrout ? 0.85 : Math.min(0.46, Math.max(0.24, 0.3 + vein * 0.1));

      const idx = (y * size + x) * 4;
      if (isGrout) {
        px[idx] = 178;
        px[idx + 1] = 174;
        px[idx + 2] = 166;
      } else {
        const veinDark = vein * 54;
        px[idx] = Math.max(0, Math.min(255, Math.round(227 + cloud - veinDark * 1.02)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(222 + cloud * 0.95 - veinDark * 0.96)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(213 + cloud * 0.88 - veinDark * 0.86)));
      }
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 1.15, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createCarraraMarblePbr(
  anisotropy: number,
  size: number,
  opts?: { baseRgb?: [number, number, number]; veinDepth?: number; roughBase?: number; seedOffset?: number },
): PbrBundle {
  const [br, bg, bb] = opts?.baseRgb ?? [245, 246, 249];
  const veinDepth = opts?.veinDepth ?? 34;
  const roughBase = opts?.roughBase ?? 0.36;
  const seedOff = opts?.seedOffset ?? 0;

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
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = tileableValueNoise(u, v, 4, 919 + seedOff) * 1.65 + tileableValueNoise(u, v, 9, 941 + seedOff) * 0.45;
      const veinRaw = Math.abs(Math.sin((u * 2.1 + v * 1.6 + warp) * Math.PI));
      const vein = Math.pow(Math.max(0, 1 - veinRaw * 4.8), 2.3);
      const secVeinRaw = Math.abs(Math.sin((u * 3.8 - v * 2.4 + warp * 0.7) * Math.PI));
      const secVein = Math.pow(Math.max(0, 1 - secVeinRaw * 5.6), 2.5) * 0.45;
      const cloud = (tileableValueNoise(u, v, 6, 977 + seedOff) - 0.5) * 7;

      height[y * size + x] = 0.78 + cloud * 0.002 - (vein + secVein) * 0.015;
      rough[y * size + x] = Math.min(0.56, Math.max(0.28, roughBase + (vein + secVein) * 0.08));

      const idx = (y * size + x) * 4;
      const veinDark = (vein + secVein) * veinDepth;
      px[idx] = Math.max(0, Math.min(255, Math.round(br + cloud - veinDark * 1.04)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + cloud - veinDark * 1.0)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + cloud - veinDark * 0.92)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 0.42, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createStandingSeamRoofPbr(options: {
  baseRgb: [number, number, number];
  seams: number;
  roughBase?: number;
  seed: number;
  anisotropy: number;
  size: number;
}): PbrBundle {
  const { size, seams, seed, anisotropy } = options;
  const [br, bg, bb] = options.baseRgb;
  const roughBase = options.roughBase ?? 0.64;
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
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const cellU = (u * seams) % 1;
      const seamDist = Math.min(cellU, 1 - cellU);
      const isSeam = seamDist < 0.036;
      const crossJoint = ((v * 4) % 1) < 0.016;
      const toneVar = (tileableValueNoise(u, v, 8, seed) - 0.5) * 18;
      const sunFade = (tileableValueNoise(u * 0.5, v * 1.4, 5, seed + 53) - 0.48) * 14;
      const fine = (tileableValueNoise(u, v, 28, seed + 17) - 0.5) * 7;

      height[y * size + x] = isSeam ? 0.94 - seamDist * 5.2 : crossJoint ? 0.42 : 0.58;
      rough[y * size + x] = isSeam
        ? Math.max(0.68, roughBase - 0.06)
        : Math.min(0.92, roughBase + (0.5 - tileableValueNoise(u, v, 14, seed + 31)) * 0.14);

      const shade = (isSeam ? -18 : crossJoint ? -12 : 0) + toneVar + sunFade + fine;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(br + shade)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + shade * 0.55)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + shade * 0.5)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 1.55, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createInteriorPlasterPbr(anisotropy: number, size: number): PbrBundle {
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
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const broad = (tileableValueNoise(u, v, 6, 983) - 0.5) * 9;
      const trowel = (tileableValueNoise(u, v, 24, 991) - 0.5) * 6;
      const fine = (hash2D(x, y, size, 997) - 0.5) * 4;
      height[y * size + x] = 0.72 + (trowel + fine) * 0.008;
      rough[y * size + x] = 0.9;
      const idx = (y * size + x) * 4;
      const shade = broad + trowel + fine;
      px[idx] = Math.max(0, Math.min(255, Math.round(230 + shade)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(225 + shade * 0.98)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(215 + shade * 0.94)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 0.7, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createArchitecturalGlassPbr(anisotropy: number, size: number): PbrBundle {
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
    const hPane = (v * 3) % 1;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const vPane = (u * 2) % 1;
      const isMullion = hPane < 0.06 || vPane < 0.06;
      const blindShade = Math.sin(v * Math.PI * 14) * 5;
      const depthReflect = tileableValueNoise(u, v, 6, 823) * 14;
      height[y * size + x] = isMullion ? 0.88 : 0.35;
      rough[y * size + x] = isMullion ? 0.65 : 0.16;

      const idx = (y * size + x) * 4;
      if (isMullion) {
        px[idx] = 66;
        px[idx + 1] = 52;
        px[idx + 2] = 42;
      } else {
        px[idx] = Math.max(0, Math.min(255, Math.round(42 + depthReflect + blindShade)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(62 + depthReflect + blindShade)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(74 + depthReflect * 1.15 + blindShade)));
      }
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 2.0, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createCorrugatedRoofPbr(options: {
  baseRgb: [number, number, number];
  ribCount: number;
  seed: number;
  anisotropy: number;
  size: number;
}): PbrBundle {
  const { size, ribCount, seed, anisotropy } = options;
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
      const rib = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * ribCount);
      const seam = ((v * 5) % 1) < 0.035 ? -14 : 0;
      const rust = (tileableValueNoise(u, v, 10, seed) - 0.45) * 24;
      const grain = (tileableValueNoise(u, v, 36, seed + 19) - 0.5) * 10;

      height[y * size + x] = 0.35 + rib * 0.55 + (seam < 0 ? -0.15 : 0);
      rough[y * size + x] = 0.78 + (1 - rib) * 0.12 + Math.max(0, rust * 0.007);

      const shade = (rib - 0.5) * 18 + grain + seam;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(br + shade + Math.max(0, rust * 0.55))));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + shade + Math.max(0, rust * 0.25))));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + shade)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 3.0, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createTurfLawnPbr(anisotropy: number, size: number): PbrBundle {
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
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const patch = tileableValueNoise(u, v, 8, 301);
      const blade = tileableValueNoise(u, v, 48, 317);
      const fine = tileableValueNoise(u, v, 96, 353);
      const grit = hash2D(x, y, size, 331);
      height[y * size + x] = patch * 0.3 + blade * 0.4 + fine * 0.2 + grit * 0.1;
      rough[y * size + x] = 0.91;

      // Realistic subtropical Karachi park grass: lush irrigated emerald-olive Bagh-e-Empress turf with subtle soil mottling
      const drySoil = Math.max(0, 0.36 - patch) * 66;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(68 + (blade - 0.5) * 22 + drySoil)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(104 + (blade - 0.5) * 26 + drySoil * 0.58)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(45 + (blade - 0.5) * 14 + drySoil * 0.32)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 2.7, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createTreeBarkPbr(anisotropy: number, size: number): PbrBundle {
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
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Vertical furrowed Karachi Neem bark ridges with organic lateral knots
      const ridgeWave = Math.sin(u * Math.PI * 16 + (tileableValueNoise(u, v, 8, 701) - 0.5) * 3.4);
      const deepFissure = Math.pow(Math.max(0, 0.5 + 0.5 * ridgeWave), 1.6);
      const fiber = tileableValueNoise(u * 4, v * 0.6, 20, 719);
      const grit = hash2D(x, y, size, 743);

      const h = deepFissure * 0.65 + fiber * 0.25 + grit * 0.1;
      height[y * size + x] = h;
      rough[y * size + x] = Math.min(0.97, 0.86 + (1 - deepFissure) * 0.1);

      const shade = (deepFissure - 0.5) * 32 + (fiber - 0.5) * 18 + (grit - 0.5) * 10;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(92 + shade)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(76 + shade * 0.86)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(60 + shade * 0.72)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 3.4, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createNeemLeafCanopyPbr(anisotropy: number, size: number): PbrBundle {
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
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Overlapping compound Neem leaflet clusters with dappled shadow pockets
      const macroClump = tileableValueNoise(u, v, 7, 811);
      const midLeaf = tileableValueNoise(u * 1.4, v * 0.9, 22, 829);
      const fineLeaf = tileableValueNoise(u, v, 56, 853);
      const micro = hash2D(x, y, size, 881);

      const clusterH = macroClump * 0.42 + midLeaf * 0.36 + fineLeaf * 0.16 + micro * 0.06;
      height[y * size + x] = clusterH;
      rough[y * size + x] = Math.min(0.95, 0.78 + (1 - clusterH) * 0.16);

      const sunLight = (clusterH - 0.45) * 75;
      const dryEdge = Math.max(0, macroClump - 0.58) * 28;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(78 + sunLight * 0.8 + dryEdge)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(112 + sunLight * 1.05 + dryEdge * 0.6)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(52 + sunLight * 0.55)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 3.1, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

function createEmpressClockDialTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;
  const r = size * 0.46;

  ctx.fillStyle = '#2d251d';
  ctx.fillRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(c, c, r * 0.15, c, c, r);
  grad.addColorStop(0, '#f5ebd6');
  grad.addColorStop(0.84, '#e5d4b4');
  grad.addColorStop(0.95, '#c6b08a');
  grad.addColorStop(1, '#4f4130');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#9c722c';
  ctx.lineWidth = Math.max(3, size * 0.028);
  ctx.beginPath();
  ctx.arc(c, c, r * 0.96, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#241e18';
  ctx.lineWidth = Math.max(1.5, size * 0.008);
  ctx.beginPath();
  ctx.arc(c, c, r * 0.85, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c, c, r * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  for (let m = 0; m < 60; m++) {
    const ang = (m / 60) * Math.PI * 2 - Math.PI / 2;
    const isHour = m % 5 === 0;
    const r0 = r * (isHour ? 0.79 : 0.81);
    const r1 = r * 0.85;
    ctx.lineWidth = isHour ? Math.max(2, size * 0.012) : Math.max(1, size * 0.005);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(ang) * r0, c + Math.sin(ang) * r0);
    ctx.lineTo(c + Math.cos(ang) * r1, c + Math.sin(ang) * r1);
    ctx.stroke();
  }

  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#1c1814';
  ctx.font = `bold ${Math.round(size * 0.092)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const nr = r * 0.68;
    const x = c + Math.cos(ang) * nr;
    const y = c + Math.sin(ang) * nr;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillText(numerals[i], 0, 0);
    ctx.restore();
  }

  ctx.fillStyle = '#a27932';
  ctx.beginPath();
  ctx.arc(c, c, r * 0.06, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createStainedGlassTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  // Refined leaded diamond-quarry stained glass with muted ornamental jewel bands (used on St. Andrew's Kirk)
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#253142';
  ctx.fillRect(0, 0, size, size);

  const steps = 6;
  const cell = size / steps;
  const quarryPalette = ['#314b63', '#4d677a', '#7c5d3a', '#3c5a52', '#613438'];
  for (let r = -1; r <= steps + 1; r++) {
    for (let c = -1; c <= steps + 1; c++) {
      const cx = (c + (r % 2) * 0.5) * cell;
      const cy = r * cell * 0.5;
      const h = hash2D(c + 12, r + 12, 16, 907);
      ctx.fillStyle = quarryPalette[Math.floor(h * quarryPalette.length) % quarryPalette.length];
      ctx.beginPath();
      ctx.moveTo(cx, cy - cell * 0.48);
      ctx.lineTo(cx + cell * 0.48, cy);
      ctx.lineTo(cx, cy + cell * 0.48);
      ctx.lineTo(cx - cell * 0.48, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#15181e';
      ctx.lineWidth = Math.max(1.5, size * 0.01);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createSandyEarthPbr(anisotropy: number, size: number): PbrBundle {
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
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const broadPatch = tileableValueNoise(u, v, 5, 1031);
      const compactDrift = tileableValueNoise(u * 1.3, v * 0.85, 14, 1051);
      const grit = tileableValueNoise(u, v, 44, 1087);
      const grain = hash2D(x, y, size, 1093);

      const h = broadPatch * 0.44 + compactDrift * 0.32 + grit * 0.16 + grain * 0.08;
      height[y * size + x] = h;
      rough[y * size + x] = Math.min(0.96, 0.86 + (1 - h) * 0.09);

      const tone = (h - 0.5) * 26 + (grain - 0.5) * 10;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(166 + tone)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(126 + tone * 0.84)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(74 + tone * 0.62)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, size, 1.55, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, size, anisotropy),
  };
}

/**
 * Generates a 3x2 Gothic Stained-Glass Atlas for St. Patrick's Cathedral with 6 distinct,
 * arch-fitted & radial compositions (no biblical figures; pure ornamental/quarry/rose tracery):
 * - (0,0) 12-petal radial Rose Window (Transepts)
 * - (1,0) 8-petal radial Gable Oculus (West Gable)
 * - (2,0) West Tripartite & Clerestory Tall Lancets (stacked ornamental quatrefoils + quarry + foliated arch border)
 * - (0,1) Transept Lancets & Arcade (ruby/cobalt diaper medallions + sunburst arch head)
 * - (1,1) Chancel & East Apse Sanctuary Lancets (warm gold/cobalt/emerald sanctuary scrollwork)
 * - (2,1) Side Aisle Pointed Transoms (restrained antique pearl/ochre/aqua diamond quarry + border)
 */
function createCathedralStainedGlassAtlas(
  anisotropy: number,
  size: number,
  variant: 'interior' | 'exterior',
): PbrBundle {
  const atlasSize = Math.min(1024, Math.max(512, size * 2));
  const canvas = document.createElement('canvas');
  canvas.width = atlasSize;
  canvas.height = atlasSize;
  const ctx = canvas.getContext('2d')!;

  const isExt = variant === 'exterior';
  const cameColor = isExt ? '#141519' : '#181a20';
  const cameW = Math.max(1.8, atlasSize * 0.0028);

  // Restraint palette: rich deep glass on interior, deeply shaded sunlit exterior reflectance on exterior
  const C = isExt
    ? {
        cobalt: '#1b2c46',
        sapphire: '#233b5c',
        ruby: '#4a1b1f',
        crimson: '#5d2326',
        emerald: '#1d3c30',
        amber: '#5d431e',
        gold: '#735728',
        grisaille: '#3d413e',
        quarryWarm: '#474237',
        quarryCool: '#333d42',
        pearl: '#565248',
      }
    : {
        cobalt: '#204b82',
        sapphire: '#2e68ad',
        ruby: '#7e2226',
        crimson: '#9c3234',
        emerald: '#236148',
        amber: '#b27a24',
        gold: '#cf9b3a',
        grisaille: '#9ca89e',
        quarryWarm: '#c8bc9d',
        quarryCool: '#9cb0ab',
        pearl: '#d9d1bc',
      };

  // Fill whole atlas with lead came margin to guarantee zero mipmap seam bleed
  ctx.fillStyle = cameColor;
  ctx.fillRect(0, 0, atlasSize, atlasSize);

  const cellBox = (col: number, row: number) => {
    const u0 = col / 3 + 0.016;
    const u1 = (col + 1) / 3 - 0.016;
    const v0 = (row === 0 ? 0.5 : 0.0) + 0.022;
    const v1 = (row === 0 ? 1.0 : 0.5) - 0.022;
    const x0 = u0 * atlasSize;
    const x1 = u1 * atlasSize;
    const yTop = (1 - v1) * atlasSize;
    const yBot = (1 - v0) * atlasSize;
    return { x0, yTop, w: x1 - x0, h: yBot - yTop };
  };

  // Helper: trace the exact normalized Gothic pointed arch contour inside box (x0, yTop, w, h)
  // `bodySplit` matches StPatricksCathedralBuilder createPointedPanelGeometry's quadratic shoulder->apex curve
  const tracePointedContour = (
    x0: number,
    yTop: number,
    w: number,
    h: number,
    bodySplit: number,
    insetPx: number = 0,
  ) => {
    const ix0 = x0 + insetPx;
    const iw = Math.max(4, w - insetPx * 2);
    const iyTop = yTop + insetPx;
    const iyBot = yTop + h - insetPx;
    const ih = Math.max(4, iyBot - iyTop);
    const sprY = iyBot - ih * bodySplit;
    const midX = ix0 + iw * 0.5;
    const ctrlY = iyTop + (sprY - iyTop) * 0.07;

    ctx.beginPath();
    ctx.moveTo(ix0, iyBot);
    ctx.lineTo(ix0, sprY);
    ctx.quadraticCurveTo(midX - iw * 0.39, ctrlY, midX, iyTop);
    ctx.quadraticCurveTo(midX + iw * 0.39, ctrlY, ix0 + iw, sprY);
    ctx.lineTo(ix0 + iw, iyBot);
    ctx.closePath();
  };

  const drawQuatrefoilMedallion = (
    mx: number,
    my: number,
    r: number,
    outerCol: string,
    innerCol: string,
    coreCol: string,
  ) => {
    ctx.save();
    ctx.fillStyle = outerCol;
    ctx.strokeStyle = cameColor;
    ctx.lineWidth = cameW * 1.1;
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = innerCol;
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(mx + Math.cos(ang) * r * 0.44, my + Math.sin(ang) * r * 0.44, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = coreCol;
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  const drawDiamondQuarryFill = (
    x0: number,
    yTop: number,
    w: number,
    h: number,
    cols: number,
    rows: number,
    palette: string[],
    seed: number,
    dotColor?: string,
  ) => {
    const dw = w / cols;
    const dh = h / rows;
    ctx.strokeStyle = cameColor;
    ctx.lineWidth = cameW * 0.72;
    for (let r = -1; r <= rows + 1; r++) {
      for (let c = -1; c <= cols + 1; c++) {
        const cx = x0 + (c + (r % 2) * 0.5) * dw;
        const cy = yTop + r * dh;
        const hVal = hash2D(c + 10, r + 10, 16, seed);
        ctx.fillStyle = palette[Math.floor(hVal * palette.length) % palette.length];
        ctx.beginPath();
        ctx.moveTo(cx, cy - dh);
        ctx.lineTo(cx + dw * 0.5, cy);
        ctx.lineTo(cx, cy + dh);
        ctx.lineTo(cx - dw * 0.5, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (dotColor && (c + r) % 2 === 0) {
          ctx.fillStyle = dotColor;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(1.5, dw * 0.08), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  const drawRadialRoseSlot = (
    col: number,
    row: number,
    petals: number,
    seed: number,
    petalColors: string[],
    outerColors: string[],
  ) => {
    const b = cellBox(col, row);
    const cx = b.x0 + b.w * 0.5;
    const cy = b.yTop + b.h * 0.5;
    const rad = Math.min(b.w, b.h) * 0.49;
    const step = (Math.PI * 2) / petals;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = C.cobalt;
    ctx.fillRect(b.x0, b.yTop, b.w, b.h);

    for (let i = 0; i < petals; i++) {
      const a0 = i * step;
      const a1 = (i + 1) * step;
      const aMid = (a0 + a1) * 0.5;

      // Outer scalloped trefoil ring (r: 0.69 .. 0.98)
      ctx.fillStyle = outerColors[i % outerColors.length];
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * rad * 0.68, cy - Math.sin(a0) * rad * 0.68);
      ctx.arc(cx, cy, rad * 0.98, -a0, -a1, true);
      ctx.lineTo(cx + Math.cos(a1) * rad * 0.68, cy - Math.sin(a1) * rad * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = cameColor;
      ctx.lineWidth = cameW;
      ctx.stroke();

      // Jewel roundel bead inside each outer cusp petal
      ctx.fillStyle = i % 2 === 0 ? C.gold : C.crimson;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(aMid) * rad * 0.82, cy - Math.sin(aMid) * rad * 0.82, rad * 0.085, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mid radial lancet petal wedge (r: 0.34 .. 0.70)
      ctx.fillStyle = petalColors[i % petalColors.length];
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * rad * 0.33, cy - Math.sin(a0) * rad * 0.33);
      ctx.arc(cx, cy, rad * 0.70, -a0, -a1, true);
      ctx.lineTo(cx + Math.cos(a1) * rad * 0.33, cy - Math.sin(a1) * rad * 0.33);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pointed cusped lancet lobe within wedge
      ctx.fillStyle = C.pearl;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(aMid) * rad * 0.55, cy - Math.sin(aMid) * rad * 0.55, rad * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner wheel spoke sector (r: 0.14 .. 0.34)
      ctx.fillStyle = (i + seed) % 2 === 0 ? C.amber : C.sapphire;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * rad * 0.14, cy - Math.sin(a0) * rad * 0.14);
      ctx.arc(cx, cy, rad * 0.34, -a0, -a1, true);
      ctx.lineTo(cx + Math.cos(a1) * rad * 0.14, cy - Math.sin(a1) * rad * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Concentric came rings + starburst central oculus medallion
    for (const rr of [0.96, 0.7, 0.34, 0.15]) {
      ctx.strokeStyle = cameColor;
      ctx.lineWidth = cameW * 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, rad * rr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = C.gold;
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = C.crimson;
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  const drawPointedLancetSlot = (opts: {
    col: number;
    row: number;
    bodySplit: number;
    borderCols: [string, string];
    quarryCols: string[];
    medallionCols: [string, string, string];
    medallionCount: number;
    hasSunburstHead: boolean;
    seed: number;
  }) => {
    const b = cellBox(opts.col, opts.row);
    const borderW = b.w * 0.12;
    const midX = b.x0 + b.w * 0.5;
    const sprY = b.yTop + b.h * (1 - opts.bodySplit);

    // 1. Arch-following foliated outer jewel border clipped to pointed contour
    ctx.save();
    tracePointedContour(b.x0, b.yTop, b.w, b.h, opts.bodySplit, 0);
    ctx.clip();
    ctx.fillStyle = opts.borderCols[0];
    ctx.fillRect(b.x0, b.yTop, b.w, b.h);

    // Alternating border jewel beads stepping smoothly along pointed arch contour
    const stepPx = b.h * 0.07;
    for (let y = b.yTop; y <= b.yTop + b.h; y += stepPx) {
      const idx = Math.round(y / stepPx);
      ctx.fillStyle = idx % 2 === 0 ? opts.borderCols[1] : C.gold;
      ctx.fillRect(b.x0, y, b.w, stepPx * 0.48);
    }

    // 2. Inner pointed-arch glass field (clipped strictly inside the outer border)
    tracePointedContour(b.x0, b.yTop, b.w, b.h, opts.bodySplit, borderW);
    ctx.clip();
    drawDiamondQuarryFill(b.x0, b.yTop, b.w, b.h, 6, 12, opts.quarryCols, opts.seed, C.ruby);

    // Pointed arch crown ornament (trefoil rosette or radiating sunburst framed inside the arch head)
    const headCy = b.yTop + (sprY - b.yTop) * 0.56;
    if (opts.hasSunburstHead) {
      for (let rIdx = 0; rIdx < 8; rIdx++) {
        const a0 = -Math.PI + (rIdx / 8) * Math.PI;
        const a1 = -Math.PI + ((rIdx + 1) / 8) * Math.PI;
        ctx.fillStyle = rIdx % 2 === 0 ? opts.medallionCols[0] : opts.medallionCols[2];
        ctx.beginPath();
        ctx.moveTo(midX, sprY);
        ctx.arc(midX, sprY, b.w * 0.42, a0, a1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = cameColor;
        ctx.lineWidth = cameW * 0.85;
        ctx.stroke();
      }
      drawQuatrefoilMedallion(midX, headCy, b.w * 0.14, opts.medallionCols[1], opts.medallionCols[2], C.gold);
    } else {
      drawQuatrefoilMedallion(midX, headCy, b.w * 0.16, opts.medallionCols[0], opts.medallionCols[1], opts.medallionCols[2]);
    }

    // Vertical ornamental stacked medallions (if medallionCount > 0)
    if (opts.medallionCount > 0) {
      const shaftH = b.yTop + b.h - sprY;
      for (let m = 0; m < opts.medallionCount; m++) {
        const my = sprY + ((m + 0.5) / opts.medallionCount) * shaftH;
        const r = b.w * 0.23;
        drawQuatrefoilMedallion(
          midX,
          my,
          r,
          m % 2 === 0 ? opts.medallionCols[0] : opts.medallionCols[1],
          opts.medallionCols[2],
          m % 2 === 0 ? C.gold : C.amber,
        );
      }
    }
    ctx.restore();

    // Crisp outer and inner arch lead came lines
    ctx.strokeStyle = cameColor;
    ctx.lineWidth = cameW * 1.25;
    tracePointedContour(b.x0, b.yTop, b.w, b.h, opts.bodySplit, 0);
    ctx.stroke();
    ctx.lineWidth = cameW * 1.1;
    tracePointedContour(b.x0, b.yTop, b.w, b.h, opts.bodySplit, borderW);
    ctx.stroke();
  };

  // Compose all 6 distinct stained-glass window designs
  drawRadialRoseSlot(0, 0, 12, 11, [C.crimson, C.cobalt, C.emerald, C.amber], [C.sapphire, C.ruby, C.gold]);
  drawRadialRoseSlot(1, 0, 8, 29, [C.emerald, C.cobalt, C.amber, C.crimson], [C.amber, C.sapphire]);
  drawPointedLancetSlot({
    col: 2,
    row: 0,
    bodySplit: 0.68,
    borderCols: [C.cobalt, C.crimson],
    quarryCols: [C.pearl, C.quarryWarm, C.grisaille, C.quarryCool],
    medallionCols: [C.cobalt, C.crimson, C.emerald],
    medallionCount: 3,
    hasSunburstHead: false,
    seed: 503,
  });
  drawPointedLancetSlot({
    col: 0,
    row: 1,
    bodySplit: 0.68,
    borderCols: [C.ruby, C.sapphire],
    quarryCols: [C.quarryWarm, C.quarryCool, C.amber, C.grisaille],
    medallionCols: [C.ruby, C.sapphire, C.gold],
    medallionCount: 2,
    hasSunburstHead: true,
    seed: 617,
  });
  drawPointedLancetSlot({
    col: 1,
    row: 1,
    bodySplit: 0.66,
    borderCols: [C.sapphire, C.gold],
    quarryCols: [C.quarryWarm, C.pearl, C.amber, C.emerald],
    medallionCols: [C.amber, C.cobalt, C.crimson],
    medallionCount: 3,
    hasSunburstHead: true,
    seed: 733,
  });
  drawPointedLancetSlot({
    col: 2,
    row: 1,
    bodySplit: 0.1,
    borderCols: [C.sapphire, C.amber],
    quarryCols: [C.pearl, C.quarryWarm, C.quarryCool, C.grisaille],
    medallionCols: [C.cobalt, C.amber, C.crimson],
    medallionCount: 0,
    hasSunburstHead: false,
    seed: 859,
  });

  // Derive subtle lead-came normal & glass roughness maps directly from pixel darkness
  const imgData = ctx.getImageData(0, 0, atlasSize, atlasSize).data;
  const height = new Float32Array(atlasSize * atlasSize);
  const rough = new Float32Array(atlasSize * atlasSize);
  for (let i = 0; i < atlasSize * atlasSize; i++) {
    const lum = (imgData[i * 4] + imgData[i * 4 + 1] + imgData[i * 4 + 2]) / (3 * 255);
    const isCame = lum < 0.12;
    height[i] = isCame ? 0.85 : 0.34;
    rough[i] = isCame ? 0.86 : isExt ? 0.24 : 0.2;
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  return {
    map,
    normalMap: buildNormalTexture(height, atlasSize, isExt ? 1.35 : 0.9, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, atlasSize, anisotropy),
  };
}

/**
 * Calibrates Gizri limestone masonry strictly on St. Patrick's Cathedral materials:
 * counteracts cool blue sky-bounce olive/green shifts in shadowed stone, adds warm plinth dust,
 * soft sun-worn horizontal moulding edges, and sheltered recess/joint depth without modifying global lighting.
 */
function applyCathedralStoneWeathering(
  material: THREE.Material,
  options: { warmShadowLift: number; shelfWear: number; cornicePatina: number },
): void {
  const tag = `cathedral_stone_${options.warmShadowLift.toFixed(2)}_${options.shelfWear.toFixed(2)}`;
  chainMaterialOnBeforeCompile(material, tag, (shader) => {
    shader.uniforms.uSunDir = KARACHI_WORLD_SHADER_UNIFORMS.uSunDir;
    shader.uniforms.uWarmShadowLift = { value: options.warmShadowLift };
    shader.uniforms.uShelfWear = { value: options.shelfWear };
    shader.uniforms.uCornicePatina = { value: options.cornicePatina };

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
#include <common>
uniform vec3 uSunDir;
uniform float uWarmShadowLift;
uniform float uShelfWear;
uniform float uCornicePatina;
`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
#include <map_fragment>
// Neutralize sky-induced olive/green shift on shaded Gizri sandstone with subtle amber-umber warmth
float kSunFacing = clamp(dot(normalize(vKarachiWorldNormal), normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
float kShadowSide = 1.0 - kSunFacing;
diffuseColor.rgb *= vec3(1.0 + kShadowSide * uWarmShadowLift, 1.0 - kShadowSide * (uWarmShadowLift * 0.35), 1.0 - kShadowSide * (uWarmShadowLift * 0.25));

// Subtle darkening beneath Nave aisle eaves (~6.1-6.5m) & main roof eaves (~13.8-14.5m)
float kUnderAisleEave = smoothstep(5.55, 6.32, vKarachiWorldPos.y) * (1.0 - smoothstep(6.38, 6.68, vKarachiWorldPos.y));
float kUnderMainEave = smoothstep(13.45, 14.22, vKarachiWorldPos.y) * (1.0 - smoothstep(14.32, 14.68, vKarachiWorldPos.y));
float kWallMask = 1.0 - smoothstep(0.45, 0.78, abs(vKarachiWorldNormal.y));
float kShelteredPatina = (kUnderAisleEave + kUnderMainEave) * kWallMask * uCornicePatina;
diffuseColor.rgb *= 1.0 - kShelteredPatina;

// Soft sun-bleached wear on upward-facing exposed horizontal sills, buttress caps & mouldings
float kTopWear = smoothstep(0.62, 0.94, vKarachiWorldNormal.y) * uShelfWear;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.08 + vec3(0.032, 0.025, 0.016), kTopWear);
`,
    );
  });
}

function createCtkInscriptionMarbleBundle(
  size: number,
  anisotropy: number,
): { map: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Height mask canvas used to chisel real incised V-cut lettering normals
  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = size;
  depthCanvas.height = size;
  const dCtx = depthCanvas.getContext('2d')!;
  dCtx.fillStyle = '#e0e0e0';
  dCtx.fillRect(0, 0, size, size);

  // Cool white Carrara marble base matching cathedralMarblePodium so flush plaques blend seamlessly
  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(0, 0, size, size);

  // Delicate cool-grey Carrara marble veining across the atlas
  for (let i = 0; i < 48; i++) {
    const y0 = hash2D(i, 1, 64, 1201) * size;
    const y1 = y0 + (hash2D(i, 2, 64, 1207) - 0.5) * size * 0.14;
    ctx.strokeStyle = `rgba(174, 181, 192, ${0.11 + hash2D(i, 3, 64, 1213) * 0.14})`;
    ctx.lineWidth = Math.max(1, size * 0.0035);
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.quadraticCurveTo(size * 0.5, (y0 + y1) * 0.5, size, y1);
    ctx.stroke();
  }

  const q = size * 0.25;

  const drawCenteredLines = (
    lines: string[],
    cx: number,
    cy: number,
    fontPx: number,
    lineStep: number,
    color: string = '#464d56',
    maxWidth?: number,
  ) => {
    const fontStr = `700 ${Math.max(11, Math.round(fontPx))}px Georgia, "Times New Roman", serif`;
    ctx.font = fontStr;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    dCtx.font = fontStr;
    dCtx.textAlign = 'center';
    dCtx.textBaseline = 'middle';
    const startY = cy - ((lines.length - 1) * lineStep) * 0.5;
    lines.forEach((line, idx) => {
      const ly = startY + idx * lineStep;
      // Crisp lower-right highlight lip + deep cool V-cut letter shadow
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.fillText(line, cx + size * 0.0014, ly + size * 0.0014, maxWidth);
      ctx.fillStyle = color;
      ctx.fillText(line, cx, ly, maxWidth);

      // Chiseled depth channel (slightly softened stroke edge + deep groove core)
      dCtx.strokeStyle = '#6c6c6c';
      dCtx.lineWidth = Math.max(2, fontPx * 0.09);
      dCtx.strokeText(line, cx, ly, maxWidth);
      dCtx.fillStyle = '#181818';
      dCtx.fillText(line, cx, ly, maxWidth);
    });
  };

  // Band 0 (canvas y: 0..q -> UV v: 0.75..1.0): Curved Entablature Frieze ("TO THE GREATER GLORY" / "OF JESUS CHRIST KING")
  drawCenteredLines(['TO THE GREATER GLORY'], size * 0.25, q * 0.5, size * 0.068, size * 0.08, '#2b313a', size * 0.46);
  drawCenteredLines(['OF JESUS CHRIST KING'], size * 0.75, q * 0.5, size * 0.068, size * 0.08, '#2b313a', size * 0.46);

  // Band 1 (canvas y: q..2q -> UV v: 0.50..0.75): Central Altar Niche ("THOU ART PETER...") & Obelisk ("THY KINGDOM COME")
  drawCenteredLines(
    ['THOU ART', 'AND UPON', 'I WILL BUILD'],
    size * 0.145,
    q * 1.5,
    size * 0.036,
    size * 0.058,
    '#2e343d',
    size * 0.19,
  );
  drawCenteredLines(
    ['PETER', 'THAT ROCK', 'MY CHURCH'],
    size * 0.355,
    q * 1.5,
    size * 0.036,
    size * 0.058,
    '#2e343d',
    size * 0.19,
  );
  drawCenteredLines(['THY', 'KINGDOM', 'COME'], size * 0.75, q * 1.5, size * 0.054, size * 0.068, '#2c323b', size * 0.44);

  // Band 2 (canvas y: 2q..3q -> UV v: 0.25..0.50): Papal Frieze Wings ("PIUS XI" / "LEO XIII")
  drawCenteredLines(
    ['PIUS', 'A.D. MCMXXV', 'THE KINGSHIP'],
    size * 0.125,
    q * 2.5,
    size * 0.036,
    size * 0.06,
    '#2e343d',
    size * 0.21,
  );
  drawCenteredLines(
    ['XI', 'PROCLAIMED', 'OF CHRIST'],
    size * 0.375,
    q * 2.5,
    size * 0.036,
    size * 0.06,
    '#2e343d',
    size * 0.21,
  );
  drawCenteredLines(
    ['LEO', 'A.D. 1899', 'THE WORLD'],
    size * 0.625,
    q * 2.5,
    size * 0.036,
    size * 0.06,
    '#2e343d',
    size * 0.21,
  );
  drawCenteredLines(
    ['XIII', 'CONSECRATED', 'TO THE S. HEART'],
    size * 0.875,
    q * 2.5,
    size * 0.034,
    size * 0.06,
    '#2e343d',
    size * 0.21,
  );

  // Band 3 (canvas y: 3q..4q -> UV v: 0.00..0.25): LOVE | SACRIFICE | IHS | OIC MCMXXXI
  drawCenteredLines(['LOVE'], size * 0.125, q * 3.5, size * 0.068, size * 0.08, '#2b313a', size * 0.22);
  drawCenteredLines(['SACRIFICE'], size * 0.375, q * 3.5, size * 0.05, size * 0.08, '#2b313a', size * 0.22);
  drawCenteredLines(['IHS'], size * 0.625, q * 3.5, size * 0.07, size * 0.08, '#2d333c', size * 0.22);
  drawCenteredLines(['OIC MCMXXXI'], size * 0.875, q * 3.5, size * 0.044, size * 0.08, '#2d333c', size * 0.22);

  // Convert incised depth canvas into a clean normal map
  const dData = dCtx.getImageData(0, 0, size, size).data;
  const heightArr = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    heightArr[i] = dData[i * 4] / 255;
  }
  const normalMap = buildNormalTexture(heightArr, size, 2.2, anisotropy);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return { map: tex, normalMap };
}

function createCathedralPortalSignTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  const width = Math.max(1024, size * 2);
  const height = Math.round(width * 0.44);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const label = "ST. PATRICK'S CATHEDRAL";
  const fontPx = Math.round(width * 0.044);
  ctx.font = `700 ${fontPx}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cx = canvas.width * 0.5;
  const cy = canvas.height * 1.48;
  const radius = canvas.width * 0.56;
  const tracking = width * 0.008;
  const charWidths = Array.from(label, (ch) => Math.max(fontPx * 0.34, ctx.measureText(ch).width) + tracking);
  const totalArcLen = charWidths.reduce((sum, w) => sum + w, 0);
  const totalAngle = totalArcLen / radius;
  let curAngle = -Math.PI / 2 - totalAngle * 0.5;

  for (let i = 0; i < label.length; i++) {
    const ch = label[i];
    const stepAngle = charWidths[i] / radius;
    const ang = curAngle + stepAngle * 0.5;
    curAngle += stepAngle;
    const x = cx + Math.cos(ang) * radius;
    const y = cy + Math.sin(ang) * radius;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillStyle = 'rgba(22, 16, 10, 0.92)';
    ctx.fillText(ch, 2.5, 3.0);
    ctx.fillStyle = '#ead89c';
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createCathedralAisleRunnerTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  const s = Math.max(256, size);
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f3eee4';
  ctx.fillRect(0, 0, s, s);

  // Outer blue, ochre, and charcoal mosaic border strips along U edges
  const b1 = s * 0.06;
  const b2 = s * 0.11;
  ctx.fillStyle = '#3c77b0';
  ctx.fillRect(b1 * 0.4, 0, b1 * 0.55, s);
  ctx.fillRect(s - b1 * 0.95, 0, b1 * 0.55, s);
  ctx.fillStyle = '#c59946';
  ctx.fillRect(b2, 0, s * 0.025, s);
  ctx.fillRect(s - b2 - s * 0.025, 0, s * 0.025, s);

  // Repeating central diagonal lozenge / diamond mosaic medallions
  const cx = s * 0.5;
  const cy = s * 0.5;
  const rOut = s * 0.31;
  const rMid = s * 0.21;
  const rIn = s * 0.1;

  const drawDiamond = (r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();
  };
  drawDiamond(rOut, '#4d88c2');
  drawDiamond(rOut * 0.86, '#f6f2e9');
  drawDiamond(rMid, '#2c5a8a');
  drawDiamond(rIn, '#b88b3a');

  // Corner hairline marble joints
  ctx.strokeStyle = 'rgba(130, 122, 108, 0.35)';
  ctx.lineWidth = Math.max(1, s * 0.004);
  ctx.strokeRect(s * 0.02, 0, s * 0.96, s);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createCathedralHighAltarArtTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  const w = Math.max(768, size * 2);
  const h = Math.round(w * 0.55);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const panelW = w / 3;

  // Left panel (u = 0..0.333): Diocese Coat of Arms on warm cream plaster
  ctx.fillStyle = '#e7d5b4';
  ctx.fillRect(0, 0, panelW, h);
  ctx.strokeStyle = '#c59942';
  ctx.lineWidth = Math.max(2, w * 0.005);
  ctx.strokeRect(panelW * 0.08, h * 0.08, panelW * 0.84, h * 0.84);
  const lx = panelW * 0.5;
  const ly = h * 0.48;
  ctx.fillStyle = '#b42e28';
  ctx.beginPath();
  ctx.moveTo(lx - panelW * 0.18, ly - h * 0.18);
  ctx.lineTo(lx + panelW * 0.18, ly - h * 0.18);
  ctx.lineTo(lx + panelW * 0.16, ly + h * 0.06);
  ctx.quadraticCurveTo(lx, ly + h * 0.24, lx, ly + h * 0.24);
  ctx.quadraticCurveTo(lx, ly + h * 0.24, lx - panelW * 0.16, ly + h * 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3368a8';
  ctx.fillRect(lx - panelW * 0.15, ly - h * 0.02, panelW * 0.3, h * 0.08);
  ctx.fillStyle = '#e6c35a';
  ctx.fillRect(lx - panelW * 0.025, ly - h * 0.16, panelW * 0.05, h * 0.32);

  // Center panel (u = 0.334..0.666): Blue Calvary sky + white clouds + distant silhouette
  const cx0 = panelW;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, '#4d92d8');
  skyGrad.addColorStop(0.68, '#8ec2f0');
  skyGrad.addColorStop(1, '#dce9f5');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(cx0, 0, panelW, h);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  for (const [ox, oy, rx, ry] of [
    [0.25, 0.28, 0.16, 0.08],
    [0.52, 0.22, 0.2, 0.1],
    [0.74, 0.34, 0.16, 0.075],
    [0.38, 0.44, 0.22, 0.075],
  ]) {
    ctx.beginPath();
    ctx.ellipse(cx0 + panelW * ox, h * oy, panelW * rx, h * ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#627385';
  ctx.beginPath();
  ctx.moveTo(cx0, h);
  ctx.lineTo(cx0 + panelW * 0.35, h * 0.62);
  ctx.lineTo(cx0 + panelW * 0.65, h * 0.64);
  ctx.lineTo(cx0 + panelW, h);
  ctx.closePath();
  ctx.fill();

  // Right panel (u = 0.667..1.0): Emerald Shamrock crest on cream plaster
  const rx0 = panelW * 2;
  ctx.fillStyle = '#e7d5b4';
  ctx.fillRect(rx0, 0, panelW, h);
  ctx.strokeStyle = '#c59942';
  ctx.strokeRect(rx0 + panelW * 0.08, h * 0.08, panelW * 0.84, h * 0.84);
  const sx = rx0 + panelW * 0.5;
  const sy = h * 0.48;
  const lr = panelW * 0.11;
  ctx.fillStyle = '#247a3f';
  for (const [dx, dy] of [
    [0, -lr * 0.95],
    [-lr * 0.9, lr * 0.35],
    [lr * 0.9, lr * 0.35],
  ]) {
    ctx.beginPath();
    ctx.arc(sx + dx, sy + dy, lr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillRect(sx - lr * 0.18, sy + lr * 0.4, lr * 0.36, lr * 1.45);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createSmoothTeakWoodPbr(anisotropy: number, size: number): PbrBundle {
  const s = Math.min(256, size);
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(s, s);
  const px = img.data;
  const height = new Float32Array(s * s);
  const rough = new Float32Array(s * s);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const grain = (tileableValueNoise(u * 6, v * 0.6, 16, 913) - 0.5) * 18;
      const fine = (tileableValueNoise(u * 14, v * 2, 24, 941) - 0.5) * 8;
      height[y * s + x] = 0.6 + (grain + fine) * 0.008;
      rough[y * s + x] = 0.58 + (0.5 - tileableValueNoise(u, v, 8, 977)) * 0.1;
      const idx = (y * s + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(78 + grain + fine)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(48 + (grain + fine) * 0.72)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(30 + (grain + fine) * 0.5)));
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

  return {
    map,
    normalMap: buildNormalTexture(height, s, 1.35, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, s, anisotropy),
  };
}

function createRubbleMasonryPbr(anisotropy: number, size: number): PbrBundle {
  const s = Math.min(256, size);
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(s, s);
  const px = img.data;
  const height = new Float32Array(s * s);
  const rough = new Float32Array(s * s);

  // Irregular coursed/uncoursed rubble stones embedded in pale lime-mortar beds
  const bands = 9;
  for (let y = 0; y < s; y++) {
    const v = y / s;
    const wobbleV = (tileableValueNoise(v, 0.35, 8, 1201) - 0.5) * 0.28;
    const rowF = v * bands + wobbleV;
    const row = Math.floor(rowF);
    const localV = rowF - row;

    for (let x = 0; x < s; x++) {
      const u = x / s;
      const colFreq = 5 + ((row % 3) - 1);
      const stagger = hash2D(row, 1, 16, 1217) * 0.7;
      const wobbleU = (tileableValueNoise(u, v, 10, 1223) - 0.5) * 0.24;
      const colF = u * colFreq + stagger + wobbleU;
      const col = Math.floor(colF);
      const localU = colF - col;

      const edgeDist = Math.min(localU, 1 - localU, localV, 1 - localV);
      const jitter = (tileableValueNoise(u, v, 24, 1237) - 0.5) * 0.06;
      const isMortar = edgeDist + jitter < 0.075;

      const stoneVar = (hash2D(col, row, 32, 1249) - 0.5) * 28;
      const coarseGrain = (tileableValueNoise(u, v, 18, 1259) - 0.5) * 16;
      const grit = (hash2D(x, y, s, 1277) - 0.5) * 12;

      const h = isMortar
        ? 0.26 + Math.max(0, edgeDist) * 1.2 + grit * 0.005
        : 0.64 + Math.min(0.24, edgeDist * 0.9) + coarseGrain * 0.012;
      height[y * s + x] = h;
      rough[y * s + x] = isMortar ? 0.96 : Math.min(0.95, 0.87 + (0.5 - coarseGrain * 0.02) * 0.06);

      const idx = (y * s + x) * 4;
      if (isMortar) {
        px[idx] = Math.max(0, Math.min(255, Math.round(194 + coarseGrain * 0.5 + grit * 0.4)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(184 + coarseGrain * 0.48 + grit * 0.4)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(166 + coarseGrain * 0.44 + grit * 0.35)));
      } else {
        const tone = stoneVar + coarseGrain + grit * 0.65;
        px[idx] = Math.max(0, Math.min(255, Math.round(166 + tone)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(145 + tone * 0.88)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(114 + tone * 0.72)));
      }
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

  return {
    map,
    normalMap: buildNormalTexture(height, s, 2.6, anisotropy),
    roughnessMap: buildRoughnessTexture(rough, s, anisotropy),
  };
}

export class HeritageMaterials {
  public readonly gizriSandstone: THREE.MeshStandardMaterial;
  public readonly redSandstoneTrim: THREE.MeshStandardMaterial;
  public readonly darkGranitePlinth: THREE.MeshStandardMaterial;
  public readonly whiteMarbleMonument: THREE.MeshStandardMaterial;
  public readonly courtyardFlagstone: THREE.MeshStandardMaterial;
  public readonly heritageRoofTile: THREE.MeshStandardMaterial;
  public readonly archInteriorShadow: THREE.MeshStandardMaterial;
  public readonly warmArcadeInterior: THREE.MeshStandardMaterial;
  public readonly marketLanternGlow: THREE.MeshStandardMaterial;
  public readonly gothicTimberLouver: THREE.MeshStandardMaterial;
  public readonly heritageGlass: THREE.MeshStandardMaterial;
  public readonly cathedralStainedGlass: THREE.MeshStandardMaterial;
  public readonly agedBrass: THREE.MeshStandardMaterial;
  public readonly wroughtIron: THREE.MeshStandardMaterial;
  public readonly modernConcreteFacade: THREE.MeshStandardMaterial;
  public readonly parkLawnTurf: THREE.MeshStandardMaterial;
  public readonly parkStonePath: THREE.MeshStandardMaterial;
  public readonly clockDialFace: THREE.MeshStandardMaterial;
  public readonly foliageNeem: THREE.MeshStandardMaterial;
  public readonly floralHedgeFoliage: THREE.MeshStandardMaterial;
  public readonly neemTreeBark: THREE.MeshStandardMaterial;
  public readonly neemLeafCanopy: THREE.MeshStandardMaterial;
  public readonly urbanStoneApron: THREE.MeshStandardMaterial;
  public readonly fountainWater: THREE.MeshStandardMaterial;
  public readonly empressCarvedStone: THREE.MeshStandardMaterial;
  public readonly empressCementDado: THREE.MeshStandardMaterial;
  public readonly empressCorrugatedZinc: THREE.MeshStandardMaterial;
  public readonly empressPavilionCrimson: THREE.MeshStandardMaterial;
  public readonly empressCourtyardShutter: THREE.MeshStandardMaterial;
  public readonly empressInteriorPlaster: THREE.MeshStandardMaterial;
  public readonly empressRubbleMasonry: THREE.MeshStandardMaterial;
  public readonly empressVeinedMarble: THREE.MeshStandardMaterial;
  public readonly empressTrussSteel: THREE.MeshStandardMaterial;
  public readonly empressSkylightGlass: THREE.MeshStandardMaterial;
  public readonly empressParkMastGreen: THREE.MeshStandardMaterial;
  public readonly cathedralGoldenSandstone: THREE.MeshStandardMaterial;
  public readonly cathedralCarvedSandstone: THREE.MeshStandardMaterial;
  public readonly cathedralCrimsonRoof: THREE.MeshStandardMaterial;
  public readonly cathedralExteriorGlass: THREE.MeshStandardMaterial;
  public readonly cathedralInteriorGlass: THREE.MeshStandardMaterial;
  public readonly cathedralVaultBlue: THREE.MeshStandardMaterial;
  public readonly cathedralVaultCream: THREE.MeshStandardMaterial;
  public readonly cathedralCourtyardEarth: THREE.MeshStandardMaterial;
  public readonly cathedralMarblePodium: THREE.MeshStandardMaterial;
  public readonly ctkStepMarble: THREE.MeshStandardMaterial;
  public readonly ctkInscriptionMarble: THREE.MeshStandardMaterial;
  public readonly cathedralPortalSign: THREE.MeshStandardMaterial;
  public readonly cathedralAisleRunner: THREE.MeshStandardMaterial;
  public readonly cathedralHighAltarArt: THREE.MeshStandardMaterial;
  public readonly cathedralVaultLightBlue: THREE.MeshStandardMaterial;
  public readonly cathedralDarkTeak: THREE.MeshStandardMaterial;
  public readonly cathedralGildedTrim: THREE.MeshStandardMaterial;

  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  constructor(anisotropy: number, textureSize: number = 512) {
    // Authentic warm sandy-buff / golden-ochre Karachi Gizri limestone with crisp ashlar coursing & subtle weathering
    const gizriMaps = createAshlarMasonryPbr({
      baseRgb: [219, 184, 128],
      mortarRgb: [188, 156, 108],
      courses: 14,
      cols: 6,
      jointWidth: 0.015,
      blockVariation: 10,
      weatherStreaks: 12,
      normalStrength: 2.15,
      seed: 111,
      anisotropy,
      size: textureSize,
    });
    // Cohesive carved Gizri limestone relief for pilasters, capitals, corbel arches, hood-mouldings, and cornices
    const empressCarvedMaps = createAshlarMasonryPbr({
      baseRgb: [209, 173, 118],
      mortarRgb: [179, 147, 100],
      courses: 12,
      cols: 6,
      jointWidth: 0.014,
      blockVariation: 8,
      weatherStreaks: 13,
      normalStrength: 2.3,
      seed: 149,
      anisotropy,
      size: textureSize,
    });
    // Matte weathered warm-grey cement repair dado band along lower ~1.5m of Empress Market masonry
    const empressDadoMaps = createAshlarMasonryPbr({
      baseRgb: [166, 160, 148],
      mortarRgb: [154, 148, 137],
      courses: 4,
      cols: 3,
      jointWidth: 0.005,
      blockVariation: 3,
      weatherStreaks: 14,
      normalStrength: 0.95,
      seed: 173,
      anisotropy,
      size: Math.min(256, textureSize),
    });
    // Weathered dusty zinc/taupe corrugated sheet roofing seen across Empress wings, corner pavilions, and spire
    const empressZincRoofMaps = createCorrugatedRoofPbr({
      baseRgb: [136, 122, 108],
      ribCount: 24,
      seed: 691,
      anisotropy,
      size: textureSize,
    });
    // Muted aged oxblood-crimson painted timber louvers/shutters on wing bays and corner pavilions
    const empressCrimsonMaps = createPaintedLouverShutterPbr({
      baseRgb: [122, 54, 46],
      slats: 14,
      roughnessBase: 0.8,
      weatherStrength: 16,
      seed: 421,
      anisotropy,
      size: Math.min(256, textureSize),
    });
    // Crisp pale ivory-grey louvered double shutters along the inner courtyard arcade
    const empressCourtyardShutterMaps = createPaintedLouverShutterPbr({
      baseRgb: [222, 220, 212],
      slats: 18,
      roughnessBase: 0.74,
      weatherStrength: 10,
      seed: 439,
      anisotropy,
      size: Math.min(256, textureSize),
    });
    const empressPlasterMaps = createInteriorPlasterPbr(anisotropy, Math.min(256, textureSize));
    const empressRubbleMaps = createRubbleMasonryPbr(anisotropy, Math.min(256, textureSize));
    const empressMarbleMaps = createVeinedMarblePbr(anisotropy, Math.min(256, textureSize));
    // Authentic muted Jodhpur rose/terracotta sandstone (less glossy crimson, rich historic warmth)
    const redSandMaps = createAshlarMasonryPbr({
      baseRgb: [148, 88, 70],
      mortarRgb: [128, 74, 59],
      courses: 7,
      cols: 4,
      jointWidth: 0.018,
      blockVariation: 13,
      weatherStreaks: 18,
      normalStrength: 2.2,
      seed: 222,
      anisotropy,
      size: textureSize,
    });
    const graniteMaps = createAshlarMasonryPbr({
      baseRgb: [92, 85, 77],
      mortarRgb: [72, 66, 60],
      courses: 4,
      cols: 3,
      jointWidth: 0.02,
      blockVariation: 11,
      weatherStreaks: 12,
      normalStrength: 2.0,
      seed: 333,
      anisotropy,
      size: Math.min(256, textureSize),
    });
    const flagstoneMaps = createAshlarMasonryPbr({
      baseRgb: [176, 160, 136],
      mortarRgb: [149, 135, 114],
      courses: 6,
      cols: 5,
      jointWidth: 0.022,
      blockVariation: 13,
      weatherStreaks: 10,
      normalStrength: 1.95,
      seed: 444,
      anisotropy,
      size: textureSize,
    });
    const urbanApronMaps = createAshlarMasonryPbr({
      baseRgb: [172, 160, 142],
      mortarRgb: [146, 135, 118],
      courses: 5,
      cols: 5,
      jointWidth: 0.02,
      blockVariation: 10,
      weatherStreaks: 10,
      normalStrength: 1.85,
      seed: 488,
      anisotropy,
      size: Math.min(256, textureSize),
    });
    const concreteMaps = createAshlarMasonryPbr({
      baseRgb: [176, 169, 154],
      mortarRgb: [154, 148, 135],
      courses: 6,
      cols: 3,
      jointWidth: 0.014,
      blockVariation: 10,
      weatherStreaks: 24,
      normalStrength: 1.75,
      seed: 555,
      anisotropy,
      size: textureSize,
    });
    const roofMaps = createCorrugatedRoofPbr({
      baseRgb: [112, 68, 54],
      ribCount: 18,
      seed: 666,
      anisotropy,
      size: textureSize,
    });
    const teakMaps = createTeakLouverPbr(anisotropy, Math.min(256, textureSize));
    const glassMaps = createArchitecturalGlassPbr(anisotropy, Math.min(256, textureSize));
    const lawnMaps = createTurfLawnPbr(anisotropy, Math.min(256, textureSize));
    const barkMaps = createTreeBarkPbr(anisotropy, Math.min(256, textureSize));
    const leafMaps = createNeemLeafCanopyPbr(anisotropy, Math.min(256, textureSize));
    const marbleMaps = createAshlarMasonryPbr({
      baseRgb: [226, 218, 204],
      mortarRgb: [200, 192, 178],
      courses: 6,
      cols: 4,
      jointWidth: 0.014,
      blockVariation: 8,
      weatherStreaks: 10,
      normalStrength: 1.5,
      seed: 777,
      anisotropy,
      size: Math.min(256, textureSize),
    });
    const warmInteriorMaps = createAshlarMasonryPbr({
      baseRgb: [132, 110, 84],
      mortarRgb: [108, 89, 68],
      courses: 6,
      cols: 4,
      jointWidth: 0.016,
      blockVariation: 12,
      weatherStreaks: 18,
      normalStrength: 1.6,
      seed: 888,
      anisotropy,
      size: Math.min(256, textureSize),
    });
    const stainedGlassTex = createStainedGlassTexture(Math.min(256, textureSize), anisotropy);
    const clockTex = createEmpressClockDialTexture(textureSize, anisotropy);
    // Authentic warm golden-ochre Karachi Gizri ashlar sandstone for St. Patrick's Cathedral
    const cathedralGoldenMaps = createAshlarMasonryPbr({
      baseRgb: [204, 146, 82],
      mortarRgb: [148, 102, 54],
      courses: 16,
      cols: 6,
      jointWidth: 0.018,
      blockVariation: 16,
      weatherStreaks: 16,
      normalStrength: 2.1,
      seed: 181,
      anisotropy,
      size: textureSize,
    });
    const cathedralCarvedMaps = createAshlarMasonryPbr({
      baseRgb: [216, 162, 98],
      mortarRgb: [160, 118, 68],
      courses: 12,
      cols: 6,
      jointWidth: 0.011,
      blockVariation: 9,
      weatherStreaks: 12,
      normalStrength: 1.95,
      seed: 193,
      anisotropy,
      size: textureSize,
    });
    const cathedralCrimsonMaps = createStandingSeamRoofPbr({
      baseRgb: [154, 52, 46],
      seams: 12,
      roughBase: 0.78,
      seed: 677,
      anisotropy,
      size: textureSize,
    });
    const cathedralEarthMaps = createSandyEarthPbr(anisotropy, textureSize);
    const cathedralExtGlassMaps = createCathedralStainedGlassAtlas(anisotropy, textureSize, 'exterior');
    const cathedralIntGlassMaps = createCathedralStainedGlassAtlas(anisotropy, textureSize, 'interior');
    const carraraMarbleMaps = createCarraraMarblePbr(anisotropy, textureSize, {
      baseRgb: [245, 246, 249],
      veinDepth: 32,
      roughBase: 0.36,
    });
    const ctkStepMarbleMaps = createCarraraMarblePbr(anisotropy, textureSize, {
      baseRgb: [198, 204, 212],
      veinDepth: 48,
      roughBase: 0.44,
      seedOffset: 73,
    });
    const ctkInscriptionBundle = createCtkInscriptionMarbleBundle(Math.max(1024, textureSize * 2), anisotropy);
    const cathedralPortalSignTex = createCathedralPortalSignTexture(textureSize, anisotropy);
    const cathedralAisleRunnerTex = createCathedralAisleRunnerTexture(Math.min(512, textureSize), anisotropy);
    const cathedralHighAltarArtTex = createCathedralHighAltarArtTexture(Math.min(512, textureSize), anisotropy);
    const smoothTeakMaps = createSmoothTeakWoodPbr(anisotropy, Math.min(256, textureSize));

    for (const bundle of [
      gizriMaps,
      empressCarvedMaps,
      empressDadoMaps,
      empressZincRoofMaps,
      empressCrimsonMaps,
      empressCourtyardShutterMaps,
      empressPlasterMaps,
      empressRubbleMaps,
      empressMarbleMaps,
      redSandMaps,
      graniteMaps,
      flagstoneMaps,
      urbanApronMaps,
      concreteMaps,
      roofMaps,
      teakMaps,
      glassMaps,
      lawnMaps,
      barkMaps,
      leafMaps,
      marbleMaps,
      warmInteriorMaps,
      cathedralGoldenMaps,
      cathedralCarvedMaps,
      cathedralCrimsonMaps,
      cathedralEarthMaps,
      cathedralExtGlassMaps,
      cathedralIntGlassMaps,
      carraraMarbleMaps,
      ctkStepMarbleMaps,
      smoothTeakMaps,
    ]) {
      this.ownedTextures.push(bundle.map, bundle.normalMap, bundle.roughnessMap);
    }
    this.ownedTextures.push(
      clockTex,
      stainedGlassTex,
      ctkInscriptionBundle.map,
      ctkInscriptionBundle.normalMap,
      cathedralPortalSignTex,
      cathedralAisleRunnerTex,
      cathedralHighAltarArtTex,
    );

    this.gizriSandstone = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gizriMaps.map,
      normalMap: gizriMaps.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: gizriMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.redSandstoneTrim = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: redSandMaps.map,
      normalMap: redSandMaps.normalMap,
      normalScale: new THREE.Vector2(0.76, 0.76),
      roughnessMap: redSandMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
    });

    this.darkGranitePlinth = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: graniteMaps.map,
      normalMap: graniteMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: graniteMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
    });

    this.whiteMarbleMonument = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: marbleMaps.map,
      normalMap: marbleMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: marbleMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.02,
    });

    this.courtyardFlagstone = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: flagstoneMaps.map,
      normalMap: flagstoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: flagstoneMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.urbanStoneApron = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: urbanApronMaps.map,
      normalMap: urbanApronMaps.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: urbanApronMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.heritageRoofTile = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roofMaps.map,
      normalMap: roofMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: roofMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.09,
    });

    this.archInteriorShadow = new THREE.MeshStandardMaterial({
      color: 0x3b3127,
      roughness: 0.94,
      metalness: 0.01,
    });

    this.warmArcadeInterior = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: warmInteriorMaps.map,
      normalMap: warmInteriorMaps.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: warmInteriorMaps.roughnessMap,
      roughness: 0.95,
      metalness: 0.02,
    });

    this.marketLanternGlow = new THREE.MeshStandardMaterial({
      color: 0xffe4ad,
      emissive: new THREE.Color(0xffb54a),
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.08,
    });

    this.gothicTimberLouver = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: teakMaps.map,
      normalMap: teakMaps.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: teakMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
    });

    this.heritageGlass = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: glassMaps.map,
      normalMap: glassMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: glassMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.36,
    });

    this.cathedralStainedGlass = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stainedGlassTex,
      emissive: new THREE.Color(0xffc978),
      emissiveMap: stainedGlassTex,
      emissiveIntensity: 0.04,
      roughness: 0.24,
      metalness: 0.18,
    });

    this.agedBrass = new THREE.MeshStandardMaterial({
      color: 0xc29542,
      roughness: 0.38,
      metalness: 0.78,
    });

    this.wroughtIron = new THREE.MeshStandardMaterial({
      color: 0x383a3e,
      roughness: 0.56,
      metalness: 0.52,
    });

    this.modernConcreteFacade = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteMaps.map,
      normalMap: concreteMaps.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: concreteMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
    });

    this.parkLawnTurf = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: lawnMaps.map,
      normalMap: lawnMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: lawnMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.01,
    });

    this.parkStonePath = new THREE.MeshStandardMaterial({
      color: 0xbfb098,
      map: flagstoneMaps.map,
      normalMap: flagstoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.88,
      metalness: 0.02,
    });

    this.clockDialFace = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: clockTex,
      emissive: new THREE.Color(0xfff1cf),
      emissiveMap: clockTex,
      emissiveIntensity: 0.32,
      roughness: 0.44,
      metalness: 0.06,
    });

    this.foliageNeem = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leafMaps.map,
      normalMap: leafMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: leafMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.01,
    });

    this.floralHedgeFoliage = new THREE.MeshStandardMaterial({
      color: 0x6c8e4d,
      map: leafMaps.map,
      normalMap: leafMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.88,
      metalness: 0.01,
    });

    this.neemTreeBark = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barkMaps.map,
      normalMap: barkMaps.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: barkMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.01,
    });

    this.neemLeafCanopy = this.foliageNeem;

    this.fountainWater = new THREE.MeshStandardMaterial({
      color: 0x2b5560,
      roughness: 0.14,
      metalness: 0.35,
    });

    this.empressCarvedStone = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: empressCarvedMaps.map,
      normalMap: empressCarvedMaps.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: empressCarvedMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.empressCementDado = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: empressDadoMaps.map,
      normalMap: empressDadoMaps.normalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughnessMap: empressDadoMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.01,
    });

    this.empressCorrugatedZinc = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: empressZincRoofMaps.map,
      normalMap: empressZincRoofMaps.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: empressZincRoofMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.14,
    });

    this.empressPavilionCrimson = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: empressCrimsonMaps.map,
      normalMap: empressCrimsonMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: empressCrimsonMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
    });

    this.empressCourtyardShutter = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: empressCourtyardShutterMaps.map,
      normalMap: empressCourtyardShutterMaps.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: empressCourtyardShutterMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.empressInteriorPlaster = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: empressPlasterMaps.map,
      normalMap: empressPlasterMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: empressPlasterMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.empressRubbleMasonry = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: empressRubbleMaps.map,
      normalMap: empressRubbleMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: empressRubbleMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.01,
    });

    this.empressVeinedMarble = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: empressMarbleMaps.map,
      normalMap: empressMarbleMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: empressMarbleMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
    });

    this.empressTrussSteel = new THREE.MeshStandardMaterial({
      color: 0x42474e,
      roughness: 0.56,
      metalness: 0.44,
    });

    this.empressSkylightGlass = new THREE.MeshStandardMaterial({
      color: 0x5c6d75,
      emissive: new THREE.Color(0xffe4b8),
      emissiveIntensity: 0.0,
      roughness: 0.24,
      metalness: 0.34,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
    });

    this.empressParkMastGreen = new THREE.MeshStandardMaterial({
      color: 0x1d4d2c,
      roughness: 0.44,
      metalness: 0.56,
    });

    this.cathedralGoldenSandstone = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralGoldenMaps.map,
      normalMap: cathedralGoldenMaps.normalMap,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: cathedralGoldenMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.cathedralCarvedSandstone = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralCarvedMaps.map,
      normalMap: cathedralCarvedMaps.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: cathedralCarvedMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.cathedralCrimsonRoof = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralCrimsonMaps.map,
      normalMap: cathedralCrimsonMaps.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: cathedralCrimsonMaps.roughnessMap,
      roughness: 0.94,
      metalness: 0.06,
    });

    this.cathedralExteriorGlass = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralExtGlassMaps.map,
      normalMap: cathedralExtGlassMaps.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: cathedralExtGlassMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.22,
      emissive: new THREE.Color(0xffbe6b),
      emissiveMap: cathedralIntGlassMaps.map,
      emissiveIntensity: 0.015,
    });

    this.cathedralInteriorGlass = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralIntGlassMaps.map,
      normalMap: cathedralIntGlassMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: cathedralIntGlassMaps.roughnessMap,
      roughness: 0.2,
      metalness: 0.08,
      emissive: new THREE.Color(0xffe0ad),
      emissiveMap: cathedralIntGlassMaps.map,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });

    this.cathedralVaultBlue = new THREE.MeshStandardMaterial({
      color: 0x3b638c,
      map: empressPlasterMaps.map,
      normalMap: empressPlasterMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: empressPlasterMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    this.cathedralVaultCream = new THREE.MeshStandardMaterial({
      color: 0xf0e7d6,
      map: empressPlasterMaps.map,
      normalMap: empressPlasterMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: empressPlasterMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    this.cathedralCourtyardEarth = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralEarthMaps.map,
      normalMap: cathedralEarthMaps.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: cathedralEarthMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.01,
    });

    this.cathedralMarblePodium = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: carraraMarbleMaps.map,
      normalMap: carraraMarbleMaps.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: carraraMarbleMaps.roughnessMap,
      roughness: 0.68,
      metalness: 0.02,
    });

    this.ctkStepMarble = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ctkStepMarbleMaps.map,
      normalMap: ctkStepMarbleMaps.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: ctkStepMarbleMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.02,
    });

    this.ctkInscriptionMarble = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ctkInscriptionBundle.map,
      normalMap: ctkInscriptionBundle.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: carraraMarbleMaps.roughnessMap,
      roughness: 0.7,
      metalness: 0.02,
    });

    this.cathedralPortalSign = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralPortalSignTex,
      emissive: new THREE.Color(0x9a8448),
      emissiveMap: cathedralPortalSignTex,
      emissiveIntensity: 0.04,
      transparent: true,
      alphaTest: 0.16,
      roughness: 0.42,
      metalness: 0.38,
    });

    this.cathedralAisleRunner = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralAisleRunnerTex,
      normalMap: empressMarbleMaps.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: empressMarbleMaps.roughnessMap,
      roughness: 0.62,
      metalness: 0.04,
    });

    this.cathedralHighAltarArt = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cathedralHighAltarArtTex,
      roughness: 0.78,
      metalness: 0.04,
    });

    this.cathedralVaultLightBlue = new THREE.MeshStandardMaterial({
      color: 0x6f94b5,
      map: empressPlasterMaps.map,
      normalMap: empressPlasterMaps.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: empressPlasterMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    this.cathedralDarkTeak = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: smoothTeakMaps.map,
      normalMap: smoothTeakMaps.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: smoothTeakMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.03,
    });

    this.cathedralGildedTrim = new THREE.MeshStandardMaterial({
      color: 0xb8903c,
      roughness: 0.44,
      metalness: 0.65,
    });

    this.ownedMaterials.push(
      this.gizriSandstone,
      this.empressCarvedStone,
      this.empressCementDado,
      this.empressCorrugatedZinc,
      this.empressPavilionCrimson,
      this.empressCourtyardShutter,
      this.empressInteriorPlaster,
      this.empressRubbleMasonry,
      this.empressVeinedMarble,
      this.empressTrussSteel,
      this.empressSkylightGlass,
      this.empressParkMastGreen,
      this.cathedralGoldenSandstone,
      this.cathedralCarvedSandstone,
      this.cathedralCrimsonRoof,
      this.cathedralExteriorGlass,
      this.cathedralInteriorGlass,
      this.cathedralVaultBlue,
      this.cathedralVaultCream,
      this.cathedralCourtyardEarth,
      this.cathedralMarblePodium,
      this.ctkStepMarble,
      this.ctkInscriptionMarble,
      this.cathedralPortalSign,
      this.cathedralAisleRunner,
      this.cathedralHighAltarArt,
      this.cathedralVaultLightBlue,
      this.cathedralDarkTeak,
      this.cathedralGildedTrim,
      this.redSandstoneTrim,
      this.darkGranitePlinth,
      this.whiteMarbleMonument,
      this.courtyardFlagstone,
      this.urbanStoneApron,
      this.heritageRoofTile,
      this.archInteriorShadow,
      this.warmArcadeInterior,
      this.marketLanternGlow,
      this.gothicTimberLouver,
      this.heritageGlass,
      this.cathedralStainedGlass,
      this.agedBrass,
      this.wroughtIron,
      this.modernConcreteFacade,
      this.parkLawnTurf,
      this.parkStonePath,
      this.clockDialFace,
      this.foliageNeem,
      this.floralHedgeFoliage,
      this.neemTreeBark,
      this.fountainWater,
    );

    applyKarachiWeatheringShader(this.gizriSandstone, {
      kind: 'masonry',
      dampHeight: 1.55,
      streakStrength: 0.045,
      dustStrength: 0.055,
    });
    applyKarachiWeatheringShader(this.empressCarvedStone, {
      kind: 'masonry',
      dampHeight: 1.45,
      streakStrength: 0.05,
      dustStrength: 0.055,
    });
    applyKarachiWeatheringShader(this.empressCementDado, {
      kind: 'masonry',
      dampHeight: 1.55,
      streakStrength: 0.03,
      dustStrength: 0.055,
    });
    applyKarachiWeatheringShader(this.empressRubbleMasonry, {
      kind: 'masonry',
      dampHeight: 1.45,
      streakStrength: 0.03,
      dustStrength: 0.06,
    });
    applyKarachiWeatheringShader(this.redSandstoneTrim, {
      kind: 'masonry',
      dampHeight: 1.45,
      streakStrength: 0.055,
      dustStrength: 0.07,
    });
    applyKarachiWeatheringShader(this.darkGranitePlinth, {
      kind: 'masonry',
      dampHeight: 1.5,
      streakStrength: 0.04,
      dustStrength: 0.09,
    });
    applyKarachiWeatheringShader(this.modernConcreteFacade, {
      kind: 'masonry',
      dampHeight: 1.55,
      streakStrength: 0.075,
      dustStrength: 0.08,
    });
    applyKarachiWeatheringShader(this.courtyardFlagstone, {
      kind: 'masonry',
      dampHeight: 0.0,
      streakStrength: 0.0,
      dustStrength: 0.07,
    });
    applyKarachiWeatheringShader(this.urbanStoneApron, {
      kind: 'masonry',
      dampHeight: 0.0,
      streakStrength: 0.0,
      dustStrength: 0.07,
    });
    applyKarachiWeatheringShader(this.cathedralGoldenSandstone, {
      kind: 'masonry',
      dampHeight: 1.45,
      streakStrength: 0.045,
      dustStrength: 0.04,
    });
    applyCathedralStoneWeathering(this.cathedralGoldenSandstone, {
      warmShadowLift: 0.09,
      shelfWear: 0.38,
      cornicePatina: 0.08,
    });
    applyKarachiWeatheringShader(this.cathedralCarvedSandstone, {
      kind: 'masonry',
      dampHeight: 1.25,
      streakStrength: 0.035,
      dustStrength: 0.032,
    });
    applyCathedralStoneWeathering(this.cathedralCarvedSandstone, {
      warmShadowLift: 0.075,
      shelfWear: 0.55,
      cornicePatina: 0.06,
    });
    applyKarachiWeatheringShader(this.cathedralCrimsonRoof, {
      kind: 'masonry',
      dampHeight: 0.0,
      streakStrength: 0.055,
      dustStrength: 0.045,
    });
    applyKarachiWeatheringShader(this.cathedralCourtyardEarth, {
      kind: 'masonry',
      dampHeight: 0.0,
      streakStrength: 0.0,
      dustStrength: 0.015,
    });
    applyKarachiWeatheringShader(this.cathedralMarblePodium, {
      kind: 'masonry',
      dampHeight: 0.1,
      streakStrength: 0.002,
      dustStrength: 0.003,
    });
    applyKarachiWeatheringShader(this.ctkStepMarble, {
      kind: 'masonry',
      dampHeight: 0.1,
      streakStrength: 0.002,
      dustStrength: 0.003,
    });
    applyKarachiWeatheringShader(this.ctkInscriptionMarble, {
      kind: 'masonry',
      dampHeight: 0.08,
      streakStrength: 0.002,
      dustStrength: 0.002,
    });
    applyKarachiWeatheringShader(this.parkLawnTurf, {
      kind: 'turf',
      dustStrength: 0.14,
    });
    applyKarachiWeatheringShader(this.floralHedgeFoliage, {
      kind: 'turf',
      dustStrength: 0.07,
    });
    applyKarachiWindowParallaxShader(this.heritageGlass, {
      cellScale: 2.0,
      parallaxDepth: 0.2,
      fresnelStrength: 0.38,
      nightGlowStrength: 0.72,
    });
    applyKarachiFoliageSwayShader(this.foliageNeem, {
      mode: 'neem',
      amplitude: 0.055,
      speed: 1.75,
    });
  }

  public setNightFactor(nightFactor: number): void {
    const clamped = THREE.MathUtils.clamp(nightFactor, 0, 1);
    const dialRamp = THREE.MathUtils.smoothstep(clamped, 0.1, 0.85);
    this.clockDialFace.emissiveIntensity = 0.28 + dialRamp * 1.65;
    this.marketLanternGlow.emissiveIntensity = 0.35 + dialRamp * 1.95;
    this.cathedralStainedGlass.emissiveIntensity = 0.03 + dialRamp * 0.48;
    this.cathedralExteriorGlass.emissiveIntensity = 0.015 + dialRamp * 0.46;
    this.cathedralInteriorGlass.emissiveIntensity = 0.3 + dialRamp * 0.28;
    this.cathedralPortalSign.emissiveIntensity = 0.04 + dialRamp * 0.34;
    this.empressSkylightGlass.emissiveIntensity = dialRamp * 0.16;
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
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;
  }
}
