import * as THREE from 'three';
import {
  applyKarachiFoliageSwayShader,
  applyKarachiWeatheringShader,
  applyKarachiWindowParallaxShader,
} from '../../environment/karachiMaterialShaders';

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

      const edgeDist = Math.min(localU, 1 - localU, localV, 1 - localV);
      const isMortar = edgeDist < jointWidth;
      const blockVar = (hash2D(col, row, 32, seed) - 0.5) * blockVariation;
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
        const warmShift = (hash2D(col + 7, row + 3, 32, seed + 55) - 0.5) * 7;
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
      rough[y * size + x] = 0.68 + (1 - rib) * 0.14 + Math.max(0, rust * 0.008);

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

      // Realistic subtropical Karachi park grass: deep olive-emerald turf with dry coastal soil mottling
      const drySoil = Math.max(0, 0.42 - patch) * 72;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(64 + (blade - 0.5) * 22 + drySoil)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(86 + (blade - 0.5) * 26 + drySoil * 0.62)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(44 + (blade - 0.5) * 14 + drySoil * 0.34)));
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
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1c2638';
  ctx.fillRect(0, 0, size, size);

  const jewelPalette = ['#234b78', '#782628', '#b87a24', '#2a5f4e', '#463268', '#c99338'];
  const cols = 8;
  const rows = 12;
  const cw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h = hash2D(c, r, 16, 907);
      const color = jewelPalette[Math.floor(h * jewelPalette.length) % jewelPalette.length];
      ctx.fillStyle = color;
      ctx.fillRect(c * cw + 1.5, r * rh + 1.5, cw - 3, rh - 3);
    }
  }

  // Lead came grid lines
  ctx.strokeStyle = '#14171d';
  ctx.lineWidth = Math.max(2, size * 0.012);
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * cw, 0);
    ctx.lineTo(c * cw, size);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * rh);
    ctx.lineTo(size, r * rh);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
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

  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  constructor(anisotropy: number, textureSize: number = 512) {
    // Weathered Karachi Gizri limestone: hairline mortar joints + subtle coastal monsoon patina
    const gizriMaps = createAshlarMasonryPbr({
      baseRgb: [194, 166, 124],
      mortarRgb: [168, 143, 106],
      courses: 8,
      cols: 4,
      jointWidth: 0.019,
      blockVariation: 16,
      weatherStreaks: 26,
      normalStrength: 2.35,
      seed: 111,
      anisotropy,
      size: textureSize,
    });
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

    for (const bundle of [
      gizriMaps,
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
    ]) {
      this.ownedTextures.push(bundle.map, bundle.normalMap, bundle.roughnessMap);
    }
    this.ownedTextures.push(clockTex, stainedGlassTex);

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
      emissiveIntensity: 0.08,
      roughness: 0.24,
      metalness: 0.22,
    });

    this.agedBrass = new THREE.MeshStandardMaterial({
      color: 0xc29542,
      roughness: 0.32,
      metalness: 0.82,
    });

    this.wroughtIron = new THREE.MeshStandardMaterial({
      color: 0x26282a,
      roughness: 0.46,
      metalness: 0.68,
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

    this.ownedMaterials.push(
      this.gizriSandstone,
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
      streakStrength: 0.065,
      dustStrength: 0.075,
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
    this.cathedralStainedGlass.emissiveIntensity = 0.05 + dialRamp * 1.15;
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
