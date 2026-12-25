import * as THREE from 'three';
import {
  applyKarachiFoliageSwayShader,
  applyKarachiWeatheringShader,
} from '../../environment/karachiMaterialShaders';
import { chainMaterialOnBeforeCompile } from '../../environment/materialShaderHook';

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

interface ParkPbrMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
  metalnessMap?: THREE.DataTexture;
}

function buildNormalMap(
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

function buildLinearScalarMap(
  values: Float32Array,
  size: number,
  anisotropy: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const val = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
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

function buildRoughnessMap(
  rough: Float32Array,
  size: number,
  anisotropy: number,
): THREE.DataTexture {
  return buildLinearScalarMap(rough, size, anisotropy);
}

function buildAoMap(
  ao: Float32Array,
  size: number,
  anisotropy: number,
): THREE.DataTexture {
  const tex = buildLinearScalarMap(ao, size, anisotropy);
  // Sample AO on uv channel 0 so every world-UV geometry and instanced mesh receives crevice occlusion automatically
  tex.channel = 0;
  return tex;
}

function createHeadlessOrCanvasTexture(
  size: number,
  anisotropy: number,
  fill: (
    px: Uint8ClampedArray,
    height: Float32Array,
    rough: Float32Array,
    ao: Float32Array,
    metal?: Float32Array,
  ) => void,
  normalStrength: number,
  withMetalness: boolean = false,
  clampWrap: boolean = false,
): ParkPbrMaps {
  const hasDom = typeof document !== 'undefined';
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);
  ao.fill(1.0);
  const metal = withMetalness ? new Float32Array(size * size) : undefined;
  const wrap = clampWrap ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;

  const setTexProps = (tex: THREE.DataTexture) => {
    tex.wrapS = wrap;
    tex.wrapT = wrap;
    tex.needsUpdate = true;
    return tex;
  };

  if (hasDom) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    fill(img.data, height, rough, ao, metal);
    ctx.putImageData(img, 0, 0);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = wrap;
    map.wrapT = wrap;
    map.anisotropy = anisotropy;
    map.needsUpdate = true;
    return {
      map,
      normalMap: setTexProps(buildNormalMap(height, size, normalStrength, anisotropy)),
      roughnessMap: setTexProps(buildRoughnessMap(rough, size, anisotropy)),
      aoMap: setTexProps(buildAoMap(ao, size, anisotropy)),
      metalnessMap: metal ? setTexProps(buildLinearScalarMap(metal, size, anisotropy)) : undefined,
    };
  }

  // Headless Node unit-test fallback: allocate minimal valid DataTexture without DOM
  const raw = new Uint8Array(size * size * 4);
  const clamped = new Uint8ClampedArray(raw.buffer);
  fill(clamped, height, rough, ao, metal);
  const map = new THREE.DataTexture(raw, size, size, THREE.RGBAFormat) as unknown as THREE.CanvasTexture;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = wrap;
  map.wrapT = wrap;
  map.needsUpdate = true;
  return {
    map,
    normalMap: setTexProps(buildNormalMap(height, size, normalStrength, anisotropy)),
    roughnessMap: setTexProps(buildRoughnessMap(rough, size, anisotropy)),
    aoMap: setTexProps(buildAoMap(ao, size, anisotropy)),
    metalnessMap: metal ? setTexProps(buildLinearScalarMap(metal, size, anisotropy)) : undefined,
  };
}

function createParkTurfMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const macro = fbmTileable(u, v, 3, 211);
          const turf = fbmTileable(u, v, 10, 233);
          const clump = fbmTileable(u, v, 24, 247);
          const blade = tileableNoise(u, v, 64, 257);
          const drySpot = Math.max(0, 0.44 - macro) * 2.05;
          const lushSpot = Math.max(0, clump - 0.56) * 1.4;

          const h = macro * 0.18 + turf * 0.28 + clump * 0.22 + blade * 0.32;
          height[y * size + x] = h;
          rough[y * size + x] = Math.min(0.98, Math.max(0.86, 0.90 + (1 - blade) * 0.06 + drySpot * 0.03));

          // Muted subtropical Karachi Bermuda grass matching reference video & photos
          const r = 78 + (turf - 0.5) * 18 + (blade - 0.5) * 14 + drySpot * 54 - lushSpot * 14;
          const g = 104 + (turf - 0.5) * 20 + (blade - 0.5) * 16 + drySpot * 24 + lushSpot * 10;
          const b = 54 + (turf - 0.5) * 10 + (blade - 0.5) * 9 + drySpot * 18 - lushSpot * 6;
          const idx = (y * size + x) * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(r)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
          px[idx + 3] = 255;
        }
      }
    },
    2.6,
  );
}

function createInterlockingPaverMaps(
  size: number,
  anisotropy: number,
  baseRgb: [number, number, number],
  jointRgb: [number, number, number],
  rows: number,
  cols: number,
  seed: number,
  herringbone: boolean = false,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      const [br, bg, bb] = baseRgb;
      const [jr, jg, jb] = jointRgb;
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          let lu: number;
          let lv: number;
          let wCol: number;
          let wRow: number;

          if (herringbone) {
            // Zig-zag interlocking concrete pavers matching Jahangir Park walkway photos
            const gridU = u * cols;
            const gridV = v * rows;
            const ci = Math.floor(gridU);
            const ri = Math.floor(gridV);
            const fu = gridU - ci;
            const fv = gridV - ri;
            const parity = (ci + ri) & 1;
            if (parity === 0) {
              lu = fu;
              lv = (fv + (ci & 1) * 0.5) % 1;
              wCol = ((ci % cols) + cols) % cols;
              wRow = ((ri % rows) + rows) % rows;
            } else {
              lu = (fu + (ri & 1) * 0.5) % 1;
              lv = fv;
              wCol = (((ci + 3) % cols) + cols) % cols;
              wRow = (((ri + 5) % rows) + rows) % rows;
            }
          } else {
            const rowF = v * rows;
            const row = Math.floor(rowF);
            lv = rowF - row;
            const stagger = row % 2 === 1 ? 0.5 : 0;
            const colF = u * cols + stagger;
            const col = Math.floor(colF);
            lu = colF - col;
            wCol = ((col % cols) + cols) % cols;
            wRow = ((row % rows) + rows) % rows;
          }

          const edge = Math.min(lu, 1 - lu, lv, 1 - lv);
          const isJoint = edge < 0.052;
          const brickTone = (hash2D(wCol, wRow, Math.max(rows, cols), seed) - 0.5) * 18;
          const dust = (fbmTileable(u, v, 5, seed + 37) - 0.5) * 14;
          const grit = (tileableNoise(u, v, 56, seed + 71) - 0.5) * 11;
          const finePore = (tileableNoise(u, v, 96, seed + 113) - 0.5) * 6;

          const bevel = Math.min(1, edge / 0.14);
          const pIdx = y * size + x;
          height[pIdx] = isJoint ? 0.12 : 0.64 + bevel * 0.24 + grit * 0.008 + finePore * 0.005;
          rough[pIdx] = isJoint ? 0.98 : Math.min(0.95, Math.max(0.76, 0.86 + dust * 0.004));
          ao[pIdx] = isJoint ? 0.44 : 0.72 + bevel * 0.28;

          const idx = pIdx * 4;
          if (isJoint) {
            px[idx] = Math.max(0, Math.min(255, Math.round(jr + grit * 0.7)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(jg + grit * 0.7)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(jb + grit * 0.6)));
          } else {
            const d = brickTone + dust + grit + finePore;
            px[idx] = Math.max(0, Math.min(255, Math.round(br + d)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + d * 0.94)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + d * 0.86)));
          }
          px[idx + 3] = 255;
        }
      }
    },
    3.1,
  );
}

function createConcreteKerbMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const jointF = (u * 3) % 1;
          const isJoint = Math.min(jointF, 1 - jointF) < 0.025;
          const macro = (fbmTileable(u, v, 5, 613) - 0.5) * 18;
          const grit = (tileableNoise(u, v, 42, 619) - 0.5) * 12;
          const edgeWear = (1 - Math.abs(v - 0.5) * 2) * 6;
          height[y * size + x] = isJoint ? 0.2 : 0.75 + (macro + grit) * 0.008;
          rough[y * size + x] = isJoint ? 0.97 : Math.min(0.95, 0.84 + grit * 0.004);
          const shade = (isJoint ? -34 : 0) + macro + grit + edgeWear;
          const idx = (y * size + x) * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(198 + shade)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(189 + shade * 0.95)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(170 + shade * 0.88)));
          px[idx + 3] = 255;
        }
      }
    },
    2.0,
  );
}

function createOchreMasonryMaps(
  size: number,
  anisotropy: number,
  baseRgb: [number, number, number],
  seed: number,
  coursed: boolean,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      const [br, bg, bb] = baseRgb;
      for (let y = 0; y < size; y++) {
        const v = y / size;
        const rowF = v * 6;
        const row = Math.floor(rowF);
        const lv = rowF - row;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const colF = u * 3 + (row % 2 === 1 ? 0.5 : 0);
          const col = Math.floor(colF);
          const lu = colF - col;
          const edge = Math.min(lu, 1 - lu, lv, 1 - lv);
          const isGroove = coursed && edge < 0.028;
          const grooveBevel = coursed ? Math.min(1, edge / 0.075) : 1;

          // Multi-scale hand-troweled Karachi lime-stucco stipple + sand grain + vertical monsoon wash
          const broad = (fbmTileable(u, v, 3, seed) - 0.5) * 20;
          const trowel = (fbmTileable(u * 1.4, v * 0.85, 8, seed + 23) - 0.5) * 14;
          const streak = (fbmTileable(u * 4.5, v * 0.4, 5, seed + 41) - 0.5) * 11;
          const stipple = (tileableNoise(u, v, 48, seed + 59) - 0.5) * 13;
          const sandGrit = (tileableNoise(u, v, 96, seed + 79) - 0.5) * 8;
          const pinPit = tileableNoise(u, v, 64, seed + 101) > 0.915 ? -0.18 : 0;
          const varBlock = coursed ? (hash2D(((col % 3) + 3) % 3, ((row % 6) + 6) % 6, 6, seed + 13) - 0.5) * 12 : 0;

          const pIdx = y * size + x;
          height[pIdx] = isGroove
            ? 0.16
            : 0.62 + grooveBevel * 0.12 + (trowel + stipple + sandGrit) * 0.0085 + pinPit;
          rough[pIdx] = isGroove
            ? 0.98
            : Math.min(0.97, Math.max(0.8, 0.88 + (stipple - trowel) * 0.0038 + (pinPit < 0 ? 0.05 : 0)));
          ao[pIdx] = isGroove
            ? 0.48
            : Math.max(0.58, Math.min(1.0, (coursed ? 0.78 + grooveBevel * 0.22 : 0.94) + pinPit * 0.85 + (trowel / 120)));

          const shade = (isGroove ? -28 : 0) + broad + trowel * 0.55 + streak * 0.55 + stipple * 0.45 + sandGrit * 0.35 + varBlock + pinPit * 28;
          const idx = pIdx * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(br + shade)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + shade * 0.91)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + shade * 0.71)));
          px[idx + 3] = 255;
        }
      }
    },
    coursed ? 2.7 : 2.1,
  );
}

function createPaintedWroughtIronMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao, metal) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const hammer = fbmTileable(u, v, 14, 1103);
          const brush = tileableNoise(u * 1.2, v * 8.0, 28, 1117);
          const patinaPatch = fbmTileable(u, v, 6, 1129);
          const pit = tileableNoise(u, v, 72, 1151) > 0.89 ? 1 : 0;
          const wear = Math.max(0, (patinaPatch - 0.62) * 2.4);

          const pIdx = y * size + x;
          height[pIdx] = 0.56 + (hammer - 0.5) * 0.24 + (brush - 0.5) * 0.08 - pit * 0.14;
          rough[pIdx] = Math.min(0.76, Math.max(0.28, 0.38 + (1 - hammer) * 0.14 + wear * 0.22 + pit * 0.1));
          ao[pIdx] = Math.max(0.65, 0.92 + (hammer - 0.5) * 0.16 - pit * 0.22);
          if (metal) {
            metal[pIdx] = Math.min(0.86, Math.max(0.38, 0.68 - wear * 0.2 + (brush - 0.5) * 0.08));
          }

          // Deep bottle-green heritage painted iron with subtle warm bronze/oxide dust patina
          const r = 27 + (hammer - 0.5) * 14 + wear * 34;
          const g = 68 + (hammer - 0.5) * 18 - wear * 10;
          const b = 52 + (hammer - 0.5) * 12 - wear * 16;
          const idx = pIdx * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(r)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
          px[idx + 3] = 255;
        }
      }
    },
    1.85,
    true,
  );
}

function createVarnishedTeakMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const plankF = u * 4;
          const plank = Math.floor(plankF);
          const lu = plankF - plank;
          const isSeam = Math.min(lu, 1 - lu) < 0.025;
          const plankTone = (hash2D(plank, 1, 4, 1201) - 0.5) * 18;
          const warp = fbmTileable(u, v * 0.45, 5, 1213) * 0.22;
          const grainWave = Math.sin((lu + warp) * Math.PI * 12 + plank * 1.7);
          const fiber = tileableNoise(u * 18, v * 1.8, 12, 1229);
          const ring = grainWave * 0.5 + 0.5;

          const pIdx = y * size + x;
          height[pIdx] = isSeam ? 0.14 : 0.62 + ring * 0.18 + (fiber - 0.5) * 0.14;
          rough[pIdx] = isSeam ? 0.92 : Math.min(0.72, Math.max(0.36, 0.46 + (1 - ring) * 0.14 + (fiber - 0.5) * 0.08));
          ao[pIdx] = isSeam ? 0.42 : 0.86 + ring * 0.14;

          const d = (ring - 0.5) * 26 + (fiber - 0.5) * 12 + plankTone + (isSeam ? -28 : 0);
          const idx = pIdx * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(78 + d)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(45 + d * 0.64)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(29 + d * 0.45)));
          px[idx + 3] = 255;
        }
      }
    },
    2.2,
  );
}

function createBrushedSteelMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const streak = tileableNoise(u * 1.4, v * 28, 16, 1301);
          const macro = fbmTileable(u, v, 4, 1307);
          const pIdx = y * size + x;
          height[pIdx] = 0.5 + (streak - 0.5) * 0.22;
          rough[pIdx] = Math.min(0.48, Math.max(0.18, 0.28 + (1 - streak) * 0.12 + (macro - 0.5) * 0.08));
          ao[pIdx] = 0.92 + (macro - 0.5) * 0.08;
          const shade = Math.round(196 + (streak - 0.5) * 24 + (macro - 0.5) * 14);
          const idx = pIdx * 4;
          px[idx] = Math.max(0, Math.min(255, shade));
          px[idx + 1] = Math.max(0, Math.min(255, shade + 2));
          px[idx + 2] = Math.max(0, Math.min(255, shade + 5));
          px[idx + 3] = 255;
        }
      }
    },
    0.85,
  );
}

function createConcreteStepMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const jointF = (u * 2) % 1;
          const isJoint = Math.min(jointF, 1 - jointF) < 0.016;
          const macro = (fbmTileable(u, v, 4, 1409) - 0.5) * 22;
          const agg = (tileableNoise(u, v, 64, 1423) - 0.5) * 14;
          const pore = tileableNoise(u, v, 84, 1433) > 0.92 ? -0.18 : 0;
          const scuff = Math.exp(-Math.pow((v - 0.14) / 0.12, 2)) * -0.09;

          const pIdx = y * size + x;
          height[pIdx] = isJoint ? 0.14 : 0.68 + (macro + agg) * 0.008 + pore;
          rough[pIdx] = isJoint ? 0.98 : Math.min(0.96, Math.max(0.72, 0.86 + scuff + agg * 0.004));
          ao[pIdx] = isJoint ? 0.45 : Math.max(0.7, 0.94 + pore * 0.7);

          const shade = (isJoint ? -36 : 0) + macro + agg + pore * 26 + scuff * 32;
          const idx = pIdx * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(196 + shade)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(189 + shade * 0.96)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(173 + shade * 0.9)));
          px[idx + 3] = 255;
        }
      }
    },
    2.4,
  );
}

function createGateNoticeBoardTexture(anisotropy: number): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array(64 * 48 * 4);
    for (let i = 0; i < 64 * 48; i++) {
      data[i * 4] = 24;
      data[i * 4 + 1] = 68;
      data[i * 4 + 2] = 48;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, 64, 48, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b4735';
  ctx.fillRect(0, 0, 512, 384);
  ctx.strokeStyle = '#d4b264';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 476, 348);

  ctx.fillStyle = '#f2e8c9';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('JAHANGIR PARK', 256, 78);
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#d9bf78';
  ctx.fillText('KARACHI METROPOLITAN CORPORATION', 256, 112);

  ctx.fillStyle = '#eef2ea';
  ctx.textAlign = 'left';
  ctx.font = '18px sans-serif';
  const lines = [
    '• Opening Hours: 6:00 AM – 10:00 PM',
    '• Keep the lawns, aviary & paths clean',
    '• Littering & smoking are prohibited',
    '• Pets & outside vehicles not allowed',
    '• Enjoy the Amphitheatre & Heritage Walk',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 56, 174 + i * 38));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createScannerHeaderTexture(anisotropy: number): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array(32 * 8 * 4);
    for (let i = 0; i < 32 * 8; i++) {
      data[i * 4] = 36;
      data[i * 4 + 1] = 40;
      data[i * 4 + 2] = 44;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, 32, 8, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#24292e';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#181c20';
  ctx.fillRect(28, 22, 456, 84);
  ctx.fillStyle = '#38d399';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(58 + i * 18, 54, 10, 20);
  }
  ctx.fillStyle = '#cfd8df';
  ctx.font = 'bold 26px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('WALK-THROUGH GATE', 458, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createSoilBorderMaps(
  size: number,
  anisotropy: number,
  baseRgb: [number, number, number] = [122, 98, 72],
  seed: number = 409,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough) => {
      const [br, bg, bb] = baseRgb;
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const macro = fbmTileable(u, v, 6, seed);
          const crumb = tileableNoise(u, v, 40, seed + 12);
          const pebble = tileableNoise(u, v, 64, seed + 31) > 0.86 ? 18 : 0;
          const litter = tileableNoise(u, v, 28, seed + 47) > 0.82 ? 12 : 0;
          height[y * size + x] = macro * 0.52 + crumb * 0.42 + (pebble > 0 ? 0.06 : 0);
          rough[y * size + x] = pebble > 0 ? 0.84 : 0.96;
          const d = (macro - 0.5) * 28 + (crumb - 0.5) * 16 + pebble;
          const idx = (y * size + x) * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(br + d + litter * 0.8)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + d * 0.85 + litter * 0.35)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + d * 0.72 - litter * 0.2)));
          px[idx + 3] = 255;
        }
      }
    },
    2.4,
  );
}

function createNeemBarkMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const warp = (fbmTileable(u, v * 0.5, 6, 613) - 0.5) * 0.08;
          const ridgeMain = Math.abs(Math.sin((u + warp) * Math.PI * 12));
          const plate = tileableNoise(u, v * 0.35, 18, 631);
          const fine = fbmTileable(u, v, 24, 647);
          const h = Math.pow(ridgeMain, 0.72) * 0.54 + plate * 0.28 + fine * 0.18;
          const crack = Math.max(0, 1 - ridgeMain * 2.1);

          height[y * size + x] = h;
          rough[y * size + x] = Math.min(0.98, Math.max(0.84, 0.90 + crack * 0.07 + (1 - fine) * 0.03));
          ao[y * size + x] = Math.max(0.36, 0.44 + h * 0.56 - crack * 0.22);

          const dust = crack * 14;
          const d = (h - 0.5) * 32;
          const idx = (y * size + x) * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(88 + d + dust)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(74 + d * 0.88 + dust * 0.9)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(62 + d * 0.76 + dust * 0.75)));
          px[idx + 3] = 255;
        }
      }
    },
    3.4,
  );
}

function createLimewashBarkMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        // Organic hand-brushed upper cutoff band at v > 0.86
        const topBrush = tileableNoise(v * 0.2, y / size, 12, 727);
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const warp = (fbmTileable(u, v * 0.5, 6, 701) - 0.5) * 0.07;
          const furrow = Math.abs(Math.sin((u + warp) * Math.PI * 11));
          const grain = fbmTileable(u, v, 12, 709);
          const flake = fbmTileable(u, v, 18, 719);
          const topFade = v > 0.84 ? Math.max(0, 1 - (v - 0.84) / (0.11 + topBrush * 0.05)) : 1.0;
          const chalk = Math.max(0, Math.min(1, (0.86 + (flake - 0.45) * 0.45) * topFade));
          const h = furrow * 0.56 + grain * 0.44;
          height[y * size + x] = h;
          rough[y * size + x] = Math.min(0.98, 0.91 + (1 - chalk) * 0.05);
          ao[y * size + x] = Math.max(0.48, 0.58 + h * 0.42);

          const barkR = 88 + (furrow - 0.5) * 26;
          const barkG = 74 + (furrow - 0.5) * 20;
          const barkB = 60 + (furrow - 0.5) * 16;
          const limeR = 232 + (grain - 0.5) * 14;
          const limeG = 228 + (grain - 0.5) * 14;
          const limeB = 216 + (grain - 0.5) * 14;

          const idx = (y * size + x) * 4;
          px[idx] = Math.round(barkR * (1 - chalk) + limeR * chalk);
          px[idx + 1] = Math.round(barkG * (1 - chalk) + limeG * chalk);
          px[idx + 2] = Math.round(barkB * (1 - chalk) + limeB * chalk);
          px[idx + 3] = 255;
        }
      }
    },
    2.8,
  );
}

function createPalmBarkMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        const ringWave = Math.sin(v * Math.PI * 2 * 16);
        const ridge = ringWave * 0.5 + 0.5;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          // Characteristic diamond leaf-scar lattice of Phoenix dactylifera
          const diaA = Math.sin((u * 8 + v * 16) * Math.PI);
          const diaB = Math.sin((u * 8 - v * 16) * Math.PI);
          const scar = Math.max(0, diaA * diaB);
          const fiber = tileableNoise(u, v * 0.5, 28, 733);
          const grit = fbmTileable(u, v, 10, 743);
          const h = ridge * 0.42 + scar * 0.34 + fiber * 0.16 + grit * 0.08;
          height[y * size + x] = h;
          rough[y * size + x] = Math.min(0.98, 0.89 + (1 - scar) * 0.07);
          ao[y * size + x] = Math.max(0.40, 0.48 + h * 0.52);

          const d = (h - 0.5) * 40;
          const idx = (y * size + x) * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(114 + d)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(98 + d * 0.88)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(78 + d * 0.78)));
          px[idx + 3] = 255;
        }
      }
    },
    3.2,
  );
}

function createPalmCrownSkirtMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const weaveA = Math.abs(Math.sin((u * 14 + v * 10) * Math.PI));
          const weaveB = Math.abs(Math.sin((u * 14 - v * 10) * Math.PI));
          const fiber = fbmTileable(u, v, 20, 761);
          const h = Math.max(weaveA, weaveB) * 0.55 + fiber * 0.45;
          height[y * size + x] = h;
          rough[y * size + x] = 0.94;
          ao[y * size + x] = Math.max(0.32, 0.36 + h * 0.64);
          const d = (h - 0.5) * 34;
          const idx = (y * size + x) * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(108 + d)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(82 + d * 0.8)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(54 + d * 0.6)));
          px[idx + 3] = 255;
        }
      }
    },
    3.0,
  );
}

/**
 * Alpha-tested high-detail compound-leaf Karachi Neem branch cutout card (with serrated
 * lanceolate leaflets, woody twiglets, leaf relief normals & mip-bleed protection).
 */
function createNeemBranchCardMaps(size: number, anisotropy: number): ParkPbrMaps {
  interface TwigSpec {
    x0: number;
    y0: number;
    ang: number;
    len: number;
    pairs: number;
  }
  const twigs: TwigSpec[] = [
    { x0: 0.5, y0: 0.04, ang: Math.PI * 0.5, len: 0.86, pairs: 6 },
    { x0: 0.5, y0: 0.22, ang: Math.PI * 0.5 + 0.54, len: 0.52, pairs: 5 },
    { x0: 0.5, y0: 0.26, ang: Math.PI * 0.5 - 0.52, len: 0.52, pairs: 5 },
    { x0: 0.5, y0: 0.48, ang: Math.PI * 0.5 + 0.46, len: 0.46, pairs: 4 },
    { x0: 0.5, y0: 0.52, ang: Math.PI * 0.5 - 0.44, len: 0.45, pairs: 4 },
    { x0: 0.5, y0: 0.72, ang: Math.PI * 0.5 + 0.34, len: 0.28, pairs: 3 },
    { x0: 0.5, y0: 0.74, ang: Math.PI * 0.5 - 0.32, len: 0.28, pairs: 3 },
  ];

  // Precompute leaflet capsules for ultra-fast deterministic pixel evaluation
  interface Leaflet {
    cx: number;
    cy: number;
    ux: number;
    uy: number;
    len: number;
    wid: number;
    warm: number;
  }
  const leaflets: Leaflet[] = [];
  twigs.forEach((tw, ti) => {
    const dirX = Math.cos(tw.ang);
    const dirY = Math.sin(tw.ang);
    for (let p = 0; p < tw.pairs; p++) {
      const f = (p + 0.8) / (tw.pairs + 0.6);
      const bx = tw.x0 + dirX * tw.len * f;
      const by = tw.y0 + dirY * tw.len * f;
      for (const side of [-1, 1] as const) {
        const lAng = tw.ang + side * (0.86 - f * 0.22) + (hash2D(ti * 13 + p, side + 2, 16, 863) - 0.5) * 0.14;
        const lLen = (0.145 - f * 0.032) * (0.9 + hash2D(ti * 7 + p, side + 3, 16, 877) * 0.22);
        leaflets.push({
          cx: bx,
          cy: by,
          ux: Math.cos(lAng),
          uy: Math.sin(lAng),
          len: lLen,
          wid: lLen * 0.30,
          warm: f * 0.6 + hash2D(ti * 11 + p, side + 5, 16, 881) * 0.4,
        });
      }
    }
    // Terminal odd leaflet
    leaflets.push({
      cx: tw.x0 + dirX * tw.len * 0.94,
      cy: tw.y0 + dirY * tw.len * 0.94,
      ux: dirX,
      uy: dirY,
      len: 0.135,
      wid: 0.042,
      warm: 0.85,
    });
  });

  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = 1 - y / Math.max(1, size - 1);
        for (let x = 0; x < size; x++) {
          const u = x / Math.max(1, size - 1);
          const veinNoise = tileableNoise(u, v, 36, 883);
          let alpha = 0;
          let isWood = false;
          let leafDepth = 0;
          let bestWarm = 0.5;
          let midribHighlight = 0;

          // Check woody twigs
          for (const tw of twigs) {
            const dx = Math.cos(tw.ang);
            const dy = Math.sin(tw.ang);
            const proj = Math.max(0, Math.min(tw.len, (u - tw.x0) * dx + (v - tw.y0) * dy));
            const pxW = tw.x0 + dx * proj;
            const pyW = tw.y0 + dy * proj;
            const dist = Math.hypot(u - pxW, v - pyW);
            const rad = 0.009 * (1 - (proj / tw.len) * 0.65);
            if (dist <= rad) {
              alpha = 255;
              isWood = true;
              leafDepth = Math.max(leafDepth, 0.85);
              break;
            }
          }

          // Check serrated lanceolate leaflets
          if (!isWood) {
            for (let li = 0; li < leaflets.length; li++) {
              const lf = leaflets[li];
              const rx = u - lf.cx;
              const ry = v - lf.cy;
              const along = rx * lf.ux + ry * lf.uy;
              if (along < -0.005 || along > lf.len) continue;
              const t = Math.max(0, Math.min(1, along / lf.len));
              // Curved lanceolate profile + fine serration along edges
              const curveOff = Math.sin(t * Math.PI) * lf.wid * 0.16;
              const perp = -rx * lf.uy + ry * lf.ux - curveOff;
              const serrate = 1.0 + 0.13 * Math.sin(t * Math.PI * 10);
              const env = Math.sin(Math.pow(t, 0.68) * Math.PI) * lf.wid * serrate;
              if (Math.abs(perp) <= env) {
                alpha = 255;
                const edgeDist = 1 - Math.abs(perp) / Math.max(0.002, env);
                const ridge = Math.max(0, 1 - Math.abs(perp) / 0.006) * 0.35;
                leafDepth = Math.max(leafDepth, 0.42 + edgeDist * 0.45 + ridge);
                midribHighlight = Math.max(midribHighlight, ridge);
                bestWarm = lf.warm;
              }
            }
          }

          height[y * size + x] = alpha > 0 ? Math.min(1, leafDepth + (veinNoise - 0.5) * 0.1) : 0.4;
          rough[y * size + x] = isWood ? 0.90 : Math.min(0.84, Math.max(0.54, 0.68 - midribHighlight * 0.2 + (veinNoise - 0.5) * 0.1));
          ao[y * size + x] = alpha > 0 ? Math.max(0.55, 0.68 + leafDepth * 0.32) : 0.85;

          const idx = (y * size + x) * 4;
          if (isWood) {
            px[idx] = Math.round(92 + veinNoise * 16);
            px[idx + 1] = Math.round(78 + veinNoise * 14);
            px[idx + 2] = Math.round(52 + veinNoise * 10);
          } else {
            // Muted sunlit olive-emerald Neem leaf colors (applied across RGB even at alpha=0 to avoid black mip fringes)
            const w = bestWarm;
            px[idx] = Math.max(0, Math.min(255, Math.round(56 + w * 32 + (veinNoise - 0.5) * 14)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(92 + w * 36 + midribHighlight * 28 + (veinNoise - 0.5) * 16)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(40 + w * 16 + (veinNoise - 0.5) * 10)));
          }
          px[idx + 3] = alpha;
        }
      }
    },
    2.2,
    false,
    true,
  );
}

/**
 * Alpha-tested upright leaf-sprig & coral-red Ixora umbel cutout cards.
 */
function createShrubSprigCardMaps(
  size: number,
  anisotropy: number,
  isIxora: boolean,
  seed: number,
): ParkPbrMaps {
  const leafAngles = Array.from({ length: 11 }, (_, i) => ({
    cx: 0.18 + (i / 10) * 0.64,
    cy: 0.16 + hash2D(i, 3, 12, seed) * 0.52,
    ang: Math.PI * 0.5 + (hash2D(i, 5, 12, seed + 11) - 0.5) * 1.45,
    len: 0.22 + hash2D(i, 7, 12, seed + 23) * 0.12,
  }));
  const blooms = isIxora
    ? [
        { cx: 0.34, cy: 0.66, r: 0.15 },
        { cx: 0.64, cy: 0.72, r: 0.16 },
        { cx: 0.50, cy: 0.48, r: 0.13 },
      ]
    : [];

  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = 1 - y / Math.max(1, size - 1);
        for (let x = 0; x < size; x++) {
          const u = x / Math.max(1, size - 1);
          const n = tileableNoise(u, v, 30, seed + 41);
          let alpha = 0;
          let bloomHit = false;
          let leafH = 0.45;

          for (const lf of leafAngles) {
            const ux = Math.cos(lf.ang);
            const uy = Math.sin(lf.ang);
            const rx = u - lf.cx;
            const ry = v - lf.cy;
            const along = rx * ux + ry * uy;
            if (along < 0 || along > lf.len) continue;
            const t = along / lf.len;
            const perp = Math.abs(-rx * uy + ry * ux);
            const env = Math.sin(t * Math.PI) * (lf.len * 0.36);
            if (perp <= env) {
              alpha = 255;
              leafH = Math.max(leafH, 0.5 + (1 - perp / Math.max(0.004, env)) * 0.35);
            }
          }

          for (const bl of blooms) {
            const d = Math.hypot(u - bl.cx, v - bl.cy);
            const ang = Math.atan2(v - bl.cy, u - bl.cx);
            // Individual 4-petal scarlet Ixora corymb cluster silhouette
            const petalWave = 0.78 + 0.24 * Math.cos(ang * 7) * Math.sin(d * 48);
            if (d <= bl.r * petalWave) {
              alpha = 255;
              bloomHit = true;
              leafH = 0.92;
            }
          }

          height[y * size + x] = leafH + (n - 0.5) * 0.1;
          rough[y * size + x] = bloomHit ? 0.64 : 0.62;
          ao[y * size + x] = alpha > 0 ? 0.72 + leafH * 0.28 : 0.85;

          const idx = (y * size + x) * 4;
          if (bloomHit) {
            px[idx] = Math.min(255, Math.round(212 + (n - 0.5) * 28));
            px[idx + 1] = Math.max(0, Math.round(58 + (n - 0.5) * 22));
            px[idx + 2] = Math.max(0, Math.round(48 + (n - 0.5) * 18));
          } else {
            px[idx] = Math.max(0, Math.min(255, Math.round(52 + (n - 0.5) * 16)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(88 + leafH * 18 + (n - 0.5) * 18)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(42 + (n - 0.5) * 12)));
          }
          px[idx + 3] = alpha;
        }
      }
    },
    2.2,
    false,
    true,
  );
}

function createFoliageSurfaceMaps(
  size: number,
  anisotropy: number,
  leafRgb: [number, number, number],
  blossomRgb: [number, number, number] | null,
  blossomThreshold: number,
  seed: number,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      const [lr, lg, lb] = leafRgb;
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const clump = fbmTileable(u, v, 10, seed);
          const leaf = tileableNoise(u, v, 32, seed + 19);
          const micro = tileableNoise(u, v, 64, seed + 37);
          const flowerNoise = blossomRgb ? fbmTileable(u, v, 14, seed + 73) * 0.65 + tileableNoise(u, v, 30, seed + 89) * 0.35 : 0;
          const isBlossom = blossomRgb !== null && flowerNoise > blossomThreshold;
          const shadow = (clump - 0.5) * 30 + (leaf - 0.5) * 20 + (micro - 0.5) * 10;

          const h = clump * 0.45 + leaf * 0.38 + (isBlossom ? 0.16 : 0);
          height[y * size + x] = h;
          rough[y * size + x] = isBlossom ? 0.68 : Math.min(0.92, Math.max(0.62, 0.76 + (1 - leaf) * 0.1));
          ao[y * size + x] = Math.max(0.46, 0.54 + h * 0.46);

          const idx = (y * size + x) * 4;
          if (isBlossom && blossomRgb) {
            const bVar = (micro - 0.5) * 22;
            px[idx] = Math.max(0, Math.min(255, Math.round(blossomRgb[0] + bVar)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(blossomRgb[1] + bVar * 0.6)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(blossomRgb[2] + bVar * 0.5)));
          } else {
            px[idx] = Math.max(0, Math.min(255, Math.round(lr + shadow * 0.78)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(lg + shadow)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(lb + shadow * 0.55)));
          }
          px[idx + 3] = 255;
        }
      }
    },
    2.6,
  );
}

/**
 * Full PBR alpha-tested pinnate Date Palm frond texture bundle with crisp normal & AO relief
 * and mipmap edge-bleed protection.
 */
function createPalmFrondPbrMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / Math.max(1, size - 1); // 0 = base petiole, 1 = tip
        for (let x = 0; x < size; x++) {
          const u = x / Math.max(1, size - 1); // 0.5 = central rachis
          const dx = Math.abs(u - 0.5);
          const rachisW = 0.022 * (1 - v * 0.72);
          let alpha = 0;
          let isStem = false;
          let leafRelief = 0.45;
          if (dx < rachisW && v < 0.985) {
            alpha = 255;
            isStem = true;
            leafRelief = 0.92 - (dx / rachisW) * 0.25;
          } else {
            const envelope = Math.sin(Math.pow(v, 0.76) * Math.PI) * 0.49;
            if (dx <= envelope && v > 0.06 && v < 0.992) {
              const leafletCoord = (v - dx * 0.58) * 34;
              const leafIdx = Math.floor(leafletCoord);
              const localLeaf = leafletCoord - leafIdx;
              const breakVar = hash2D(leafIdx, x > size * 0.5 ? 1 : 0, 48, 823);
              const widthAtDist = (0.48 + breakVar * 0.16) * (1 - (dx / Math.max(0.01, envelope)) * 0.72);
              if (Math.abs(localLeaf - 0.5) < widthAtDist * 0.5) {
                alpha = 255;
                leafRelief = 0.78 - Math.abs(localLeaf - 0.5) / Math.max(0.01, widthAtDist) * 0.42;
              }
            }
          }
          const shade = tileableNoise(u, v, 20, 821);
          height[y * size + x] = leafRelief + (shade - 0.5) * 0.08;
          rough[y * size + x] = isStem ? 0.84 : Math.min(0.84, Math.max(0.56, 0.70 - leafRelief * 0.15));
          ao[y * size + x] = alpha > 0 ? 0.65 + leafRelief * 0.35 : 0.85;

          const idx = (y * size + x) * 4;
          if (isStem) {
            px[idx] = Math.round(120 + shade * 18);
            px[idx + 1] = Math.round(118 + shade * 16);
            px[idx + 2] = Math.round(64 + shade * 12);
          } else {
            const sunTip = Math.min(1, dx * 1.35 + v * 0.35);
            const basalDry = Math.max(0, 1 - v * 5.2);
            px[idx] = Math.round(62 + sunTip * 30 + basalDry * 48 + (shade - 0.5) * 16);
            px[idx + 1] = Math.round(96 + sunTip * 36 + basalDry * 12 + (shade - 0.5) * 18);
            px[idx + 2] = Math.round(44 + sunTip * 14 + (shade - 0.5) * 10);
          }
          px[idx + 3] = alpha;
        }
      }
    },
    2.4,
    false,
    true,
  );
}

/**
 * Alpha-tested grass-blade tuft texture used sparsely along kerbs, walls, and tree rings.
 */
function createGrassTuftTexture(size: number, anisotropy: number): THREE.Texture {
  const bladeCount = 13;
  const blades = Array.from({ length: bladeCount }, (_, i) => ({
    x0: 0.08 + (i / (bladeCount - 1)) * 0.84,
    lean: (hash2D(i, 3, bladeCount, 907) - 0.5) * 0.24,
    height: 0.48 + hash2D(i, 7, bladeCount, 911) * 0.46,
    halfW: 0.022 + hash2D(i, 11, bladeCount, 919) * 0.018,
    warm: hash2D(i, 13, bladeCount, 929),
  }));

  const fill = (px: Uint8ClampedArray) => {
    for (let y = 0; y < size; y++) {
      // Flip so v=0 is bottom root, v=1 is blade tip
      const v = 1 - y / (size - 1);
      for (let x = 0; x < size; x++) {
        const u = x / (size - 1);
        let alpha = 0;
        let warm = 0;
        for (const b of blades) {
          if (v > b.height) continue;
          const t = v / b.height;
          const cx = b.x0 + b.lean * t * t;
          const w = b.halfW * (1 - t * 0.88);
          if (Math.abs(u - cx) <= w) {
            alpha = 255;
            warm = b.warm;
            break;
          }
        }
        const rootDark = 0.62 + v * 0.38;
        const idx = (y * size + x) * 4;
        px[idx] = Math.round((78 + warm * 28) * rootDark);
        px[idx + 1] = Math.round((106 + warm * 14) * rootDark);
        px[idx + 2] = Math.round((48 + warm * 10) * rootDark);
        px[idx + 3] = alpha;
      }
    }
  };

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    fill(img.data);
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  const raw = new Uint8Array(size * size * 4);
  fill(new Uint8ClampedArray(raw.buffer));
  const tex = new THREE.DataTexture(raw, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle world-space tonal and roughness breakup for horizontal stone/concrete pavers
 * so long walkways never exhibit obvious repeating tiles.
 */
function applyStonePaverWorldVariation(material: THREE.Material, dustStrength: number): void {
  const tag = `jp_paver_world_${dustStrength.toFixed(2)}`;
  chainMaterialOnBeforeCompile(material, tag, (shader) => {
    shader.uniforms.uJpPaverDust = { value: dustStrength };
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      'varying vec3 vJpWorldPos;\n#include <common>',
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      /* glsl */ `
#include <project_vertex>
vec4 jpWp = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  jpWp = instanceMatrix * jpWp;
#endif
jpWp = modelMatrix * jpWp;
vJpWorldPos = jpWp.xyz;
`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
#include <common>
varying vec3 vJpWorldPos;
uniform float uJpPaverDust;
float jpHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float jpNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(jpHash(i), jpHash(i + vec2(1.0, 0.0)), u.x),
    mix(jpHash(i + vec2(0.0, 1.0)), jpHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
#include <map_fragment>
float jpMacro = jpNoise(vJpWorldPos.xz * 0.065);
float jpMid = jpNoise(vJpWorldPos.xz * 0.28 + vec2(4.7, 2.1));
float jpShade = 0.90 + jpMacro * 0.14 + (jpMid - 0.5) * 0.07;
vec3 jpDust = vec3(0.62, 0.55, 0.44);
float jpDustPatch = smoothstep(0.55, 0.92, jpMacro * 0.6 + jpMid * 0.4) * uJpPaverDust;
diffuseColor.rgb = mix(diffuseColor.rgb * jpShade, jpDust, jpDustPatch);
`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
#include <roughnessmap_fragment>
float jpRPatch = jpNoise(vJpWorldPos.xz * 0.19 + vec2(1.3, 6.2));
roughnessFactor = clamp(roughnessFactor + (jpRPatch - 0.5) * 0.10, 0.72, 0.98);
`,
    );
  });
}

function createParkSignageTexture(anisotropy: number): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array(64 * 16 * 4);
    for (let i = 0; i < 64 * 16; i++) {
      data[i * 4] = 212;
      data[i * 4 + 1] = 178;
      data[i * 4 + 2] = 104;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, 64, 16, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d3b268';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle horizontal stone bands
  ctx.fillStyle = 'rgba(120, 88, 36, 0.14)';
  ctx.fillRect(0, 0, canvas.width, 16);
  ctx.fillRect(0, canvas.height - 16, canvas.width, 16);

  // Lettering matching restoration-era triple-arch entrance photo (dark heritage green letters on ochre)
  ctx.font = 'bold 78px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(40, 32, 18, 0.28)';
  ctx.fillText('JAHANGIR PARK', canvas.width * 0.5 + 3, canvas.height * 0.54 + 3);
  ctx.fillStyle = '#1f4938';
  ctx.fillText('JAHANGIR PARK', canvas.width * 0.5, canvas.height * 0.53);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createStripedCanopyMaps(size: number, anisotropy: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        const stitch = Math.abs(v - 0.08) < 0.008 || Math.abs(v - 0.92) < 0.008 ? 1 : 0;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const stripeIdx = Math.floor(u * 10);
          const stripe = stripeIdx % 2 === 0;
          const localU = (u * 10) % 1;
          const seam = localU < 0.035 || localU > 0.965 ? 1 : 0;
          const weaveU = Math.sin(u * Math.PI * 2 * 64);
          const weaveV = Math.sin(v * Math.PI * 2 * 64);
          const weave = (weaveU * weaveV) * 0.5;
          const fold = Math.sin(localU * Math.PI) * 0.65;
          const wear = fbmTileable(u, v, 8, 961);
          const dust = Math.max(0, 0.25 - v) * 0.35 + (1 - wear) * 0.08;

          const pi = y * size + x;
          h[pi] = 0.5 + fold * 0.28 + weave * 0.08 - seam * 0.22 - stitch * 0.14;
          r[pi] = Math.min(0.95, Math.max(0.74, 0.84 + (wear - 0.5) * 0.12 + dust * 0.1));
          ao[pi] = Math.max(0.48, 0.96 - seam * 0.3 - (1 - fold) * 0.12 - stitch * 0.14);

          const idx = pi * 4;
          const texMod = (wear - 0.5) * 18 + weave * 6 + fold * 14 - seam * 18 - dust * 22;
          if (stripe) {
            px[idx] = Math.max(0, Math.min(255, Math.round(176 + texMod)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(38 + texMod * 0.45 + dust * 26)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(34 + texMod * 0.42 + dust * 24)));
          } else {
            px[idx] = Math.max(0, Math.min(255, Math.round(236 + texMod * 0.85 - dust * 14)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(230 + texMod * 0.82 - dust * 16)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(214 + texMod * 0.8 - dust * 18)));
          }
          px[idx + 3] = 255;
        }
      }
    },
    1.9,
  );
}

function createDinoSkinMaps(
  size: number,
  anisotropy: number,
  baseRgb: [number, number, number],
  mottleRgb: [number, number, number],
  seed: number,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          // Layered painted fiberglass/concrete pebbled dinosaur hide with subtle fold cracks
          const macro = fbmTileable(u, v, 4, seed);
          const mid = fbmTileable(u, v, 10, seed + 29);
          const pebbleA = tileableNoise(u, v, 28, seed + 71);
          const pebbleB = tileableNoise(u + 0.37, v + 0.19, 52, seed + 113);
          const ridge = Math.sin(v * Math.PI * 2 * 6 + macro * 2.4) * 0.5 + 0.5;
          const crease = Math.max(0, 1 - Math.abs(Math.sin(u * Math.PI * 2 * 5 + mid * 2.8)) * 5.0);
          const scale = pebbleA * 0.62 + pebbleB * 0.38;
          const dust = Math.max(0, (macro - 0.54) * 1.45) * 0.32;
          const paintChip = mid > 0.78 && pebbleB > 0.66 ? 1 : 0;

          const pi = y * size + x;
          h[pi] = Math.max(
            0,
            Math.min(1, 0.44 + scale * 0.34 + ridge * 0.12 - crease * 0.28 - paintChip * 0.16),
          );
          r[pi] = Math.max(
            0.52,
            Math.min(0.95, 0.66 + (1 - macro) * 0.14 + dust * 0.24 + paintChip * 0.18 - scale * 0.08),
          );
          ao[pi] = Math.max(0.46, Math.min(1.0, 0.94 - crease * 0.38 - (1 - scale) * 0.16));

          const mMix = Math.max(0, Math.min(1, macro * 0.65 + ridge * 0.25 - 0.12));
          let cr = baseRgb[0] + (mottleRgb[0] - baseRgb[0]) * mMix;
          let cg = baseRgb[1] + (mottleRgb[1] - baseRgb[1]) * mMix;
          let cb = baseRgb[2] + (mottleRgb[2] - baseRgb[2]) * mMix;
          const shade = (scale - 0.5) * 18 - crease * 24;
          cr = cr + shade + dust * (186 - cr) + paintChip * 22;
          cg = cg + shade + dust * (168 - cg) + paintChip * 20;
          cb = cb + shade + dust * (138 - cb) + paintChip * 16;

          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(cr)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
          px[idx + 3] = 255;
        }
      }
    },
    2.4,
  );
}

function createTRexSculptSkinMaps(
  size: number,
  anisotropy: number,
  seed: number,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          // Multi-scale pebbled osteoderm fiberglass hide with fine dermal fold lines
          const macro = fbmTileable(u, v, 5, seed);
          const mid = fbmTileable(u, v, 12, seed + 37);
          const cellA = tileableNoise(u, v, 34, seed + 79);
          const cellB = tileableNoise(u + 0.41, v + 0.23, 68, seed + 131);
          const micro = tileableNoise(u + 0.17, v + 0.59, 112, seed + 173);

          // Crisp rounded reptile scale domes vs deep dark inter-scale seams
          const dome = Math.pow(Math.max(0, Math.min(1, cellA * 0.64 + cellB * 0.36)), 1.35);
          const seam = Math.max(0, 1 - dome * 1.9);
          const foldLine = Math.max(
            0,
            1 - Math.abs(Math.sin(u * Math.PI * 2 * 6 + mid * 2.6)) * 6.2,
          );
          const dust = Math.max(0, (macro - 0.52) * 1.45) * 0.35;

          const pi = y * size + x;
          h[pi] = Math.max(
            0,
            Math.min(1, 0.38 + dome * 0.38 + micro * 0.12 + macro * 0.1 - foldLine * 0.26),
          );
          // Worn raised scale crowns catch subtle satin sheen; crevices & dust stay matte
          r[pi] = Math.max(
            0.48,
            Math.min(0.94, 0.64 - dome * 0.14 + seam * 0.16 + dust * 0.22 + foldLine * 0.14),
          );
          ao[pi] = Math.max(
            0.42,
            Math.min(1.0, 0.96 - seam * 0.26 - foldLine * 0.34 - (1 - mid) * 0.08),
          );

          // Pale neutral-warm detail carrier so linear vertexColors drive exact countershading
          // (weathered khaki-olive dorsum -> creamy buff belly -> dark crevices & mouth palate)
          const baseVal = 224 + (macro - 0.5) * 18 + (dome - 0.45) * 26 + (micro - 0.5) * 10 - seam * 34 - foldLine * 38;
          const cr = baseVal + 4 + dust * 10;
          const cg = baseVal + 1 + dust * 6;
          const cb = baseVal - 10 - dust * 4;

          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(cr)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
          px[idx + 3] = 255;
        }
      }
    },
    2.6,
  );
}

function createTriceratopsSculptSkinMaps(
  size: number,
  anisotropy: number,
  seed: number,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          // Ceratopsian polygonal tubercle rosettes + leathery skin fold creases
          const macro = fbmTileable(u, v, 5, seed);
          const mid = fbmTileable(u, v, 11, seed + 41);
          const tileA = tileableNoise(u, v, 22, seed + 83);
          const tileB = tileableNoise(u + 0.31, v + 0.47, 46, seed + 137);
          const tubercle = tileableNoise(u + 0.13, v + 0.29, 14, seed + 191);
          const fine = tileableNoise(u + 0.57, v + 0.11, 96, seed + 223);

          const scaleDome = Math.pow(Math.max(0, Math.min(1, tileA * 0.58 + tileB * 0.42)), 1.25);
          const rosette = tubercle > 0.72 ? (tubercle - 0.72) * 2.2 : 0;
          const seam = Math.max(0, 1 - scaleDome * 1.82);
          const foldLine = Math.max(
            0,
            1 - Math.abs(Math.sin(v * Math.PI * 2 * 5 + mid * 2.4)) * 5.8,
          );
          const dust = Math.max(0, (macro - 0.5) * 1.35) * 0.32;

          const pi = y * size + x;
          h[pi] = Math.max(
            0,
            Math.min(1, 0.36 + scaleDome * 0.34 + rosette * 0.18 + fine * 0.1 - foldLine * 0.24),
          );
          r[pi] = Math.max(
            0.5,
            Math.min(0.94, 0.68 - scaleDome * 0.12 - rosette * 0.08 + seam * 0.14 + dust * 0.22),
          );
          ao[pi] = Math.max(
            0.44,
            Math.min(1.0, 0.96 - seam * 0.24 - foldLine * 0.32 - (1 - mid) * 0.08),
          );

          // Warm pale neutral carrier so linear vertexColors drive umber/terracotta -> cream countershading
          const baseVal =
            226 +
            (macro - 0.5) * 16 +
            (scaleDome - 0.45) * 24 +
            rosette * 14 +
            (fine - 0.5) * 8 -
            seam * 30 -
            foldLine * 34;
          const cr = baseVal + 6 + dust * 8;
          const cg = baseVal + 1 + dust * 4;
          const cb = baseVal - 11 - dust * 4;

          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(cr)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
          px[idx + 3] = 255;
        }
      }
    },
    2.4,
  );
}

function createSauropodSculptSkinMaps(
  size: number,
  anisotropy: number,
  seed: number,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          // Sauropod large polygonal osteoderm hide + elephantine weathered folds
          const macro = fbmTileable(u, v, 4, seed);
          const mid = fbmTileable(u, v, 10, seed + 43);
          const cellA = tileableNoise(u, v, 18, seed + 89);
          const cellB = tileableNoise(u + 0.33, v + 0.27, 38, seed + 149);
          const micro = tileableNoise(u + 0.19, v + 0.53, 88, seed + 211);

          const osteoderm = Math.pow(Math.max(0, Math.min(1, cellA * 0.62 + cellB * 0.38)), 1.3);
          const seam = Math.max(0, 1 - osteoderm * 1.85);
          const crease = Math.max(
            0,
            1 - Math.abs(Math.sin(u * Math.PI * 2 * 4 + mid * 2.5)) * 5.6,
          );
          const dust = Math.max(0, (macro - 0.5) * 1.4) * 0.34;

          const pi = y * size + x;
          h[pi] = Math.max(
            0,
            Math.min(1, 0.36 + osteoderm * 0.4 + micro * 0.12 + macro * 0.08 - crease * 0.24),
          );
          r[pi] = Math.max(
            0.52,
            Math.min(0.95, 0.7 - osteoderm * 0.12 + seam * 0.14 + dust * 0.22 + crease * 0.12),
          );
          ao[pi] = Math.max(
            0.44,
            Math.min(1.0, 0.96 - seam * 0.26 - crease * 0.32 - (1 - mid) * 0.08),
          );

          // Cool stone-neutral detail carrier so linear vertexColors drive slate-sage -> limestone-cream
          const baseVal =
            224 +
            (macro - 0.5) * 16 +
            (osteoderm - 0.45) * 26 +
            (micro - 0.5) * 8 -
            seam * 32 -
            crease * 34;
          const cr = baseVal - 2 + dust * 6;
          const cg = baseVal + 2 + dust * 4;
          const cb = baseVal + 3 - dust * 4;

          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(cr)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
          px[idx + 3] = 255;
        }
      }
    },
    2.5,
  );
}

/** Tileable 2D Worley/Voronoi cellular distance returning [F1, F2 - F1, cellId]. */
function tileableVoronoi(
  u: number,
  v: number,
  cells: number,
  seed: number,
): [number, number, number] {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 10;
  let f2 = 10;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const px = cx + 0.14 + hash2D(cx, cy, cells, seed) * 0.72;
      const py = cy + 0.14 + hash2D(cx, cy, cells, seed + 17) * 0.72;
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash2D(cx, cy, cells, seed + 43);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return [f1, Math.max(0, f2 - f1), id];
}

function createStegoSculptSkinMaps(
  size: number,
  anisotropy: number,
  seed: number,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          // Domain-warped organic flow prevents grid artifacts on 20m giant sculpture
          const warpX = (fbmTileable(u, v, 5, seed + 11) - 0.5) * 0.045;
          const warpY = (fbmTileable(u + 0.31, v + 0.17, 5, seed + 29) - 0.5) * 0.045;
          const wu = u + warpX;
          const wv = v + warpY;

          // Layer 1: Primary non-overlapping polygonal dinosaur scales (sharp F2-F1 creases!)
          const [, edge1, id1] = tileableVoronoi(wu, wv, 22, seed + 71);
          const scaleDome1 = Math.pow(Math.min(1, edge1 * 2.55), 0.62);
          const crease1 = Math.max(0, 1 - edge1 * 6.8);

          // Layer 2: Macro osteoderm rosette armor plates embedded across hide
          const [, edgeMacro, idMacro] = tileableVoronoi(wu, wv, 9, seed + 131);
          const isRosette = idMacro > 0.72 ? 1 : 0;
          const rosetteDome = isRosette * Math.pow(Math.min(1, edgeMacro * 2.1), 0.55);

          // Layer 3: Fine pebble tubercle grain inside scales + weathered cement micro-pits
          const [, edgeFine, idFine] = tileableVoronoi(wu, wv, 48, seed + 211);
          const pebble = Math.pow(Math.min(1, edgeFine * 2.8), 0.72) * 0.35;
          const macro = fbmTileable(u, v, 4, seed);
          const patina = fbmTileable(u + 0.43, v + 0.19, 8, seed + 307);
          const rainStreak = fbmTileable(u * 1.0, v * 0.35, 10, seed + 419);
          const grit = tileableNoise(u + 0.59, v + 0.13, 128, seed + 263);
          const microPit = grit < 0.20 ? (0.20 - grit) * 2.0 : 0;

          const heightVal =
            0.24 +
            scaleDome1 * (0.34 + id1 * 0.08) +
            rosetteDome * 0.26 +
            pebble * (0.36 + idFine * 0.1) -
            crease1 * 0.24 -
            microPit * 0.22;

          const dust = Math.max(0, (macro - 0.46) * 1.45) * 0.45;
          const streakDark = Math.max(0, (0.44 - rainStreak) * 1.35);

          const pi = y * size + x;
          h[pi] = Math.max(0, Math.min(1, heightVal));
          // Authentic weathered painted concrete/fiberglass roughness (matte, non-plastic!)
          r[pi] = Math.max(
            0.66,
            Math.min(
              0.98,
              0.82 -
                scaleDome1 * 0.11 -
                rosetteDome * 0.08 +
                crease1 * 0.14 +
                dust * 0.12 +
                microPit * 0.08,
            ),
          );
          ao[pi] = Math.max(
            0.28,
            Math.min(
              1.0,
              0.97 -
                crease1 * 0.44 -
                streakDark * 0.18 -
                microPit * 0.22 -
                (1 - patina) * 0.12,
            ),
          );

          // Warm sandy limestone-mineral carrier so vertexColors drive realistic countershading
          const baseVal =
            218 +
            (scaleDome1 - 0.5) * 28 +
            (id1 - 0.5) * 18 +
            rosetteDome * 22 +
            (pebble - 0.2) * 16 +
            (grit - 0.5) * 12 -
            crease1 * 56 -
            streakDark * 26 -
            microPit * 24;
          const cr = baseVal + 7 + dust * 11;
          const cg = baseVal + 3 + dust * 8;
          const cb = baseVal - 12 - dust * 3;

          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(cr)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
          px[idx + 3] = 255;
        }
      }
    },
    3.6,
  );
}

function createMammothSculptSkinMaps(
  size: number,
  anisotropy: number,
  seed: number,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          // Domain-warped flow for organic elephant/mammoth hide tension
          const warpX = (fbmTileable(u, v, 5, seed + 13) - 0.5) * 0.055;
          const warpY = (fbmTileable(u + 0.27, v + 0.41, 5, seed + 37) - 0.5) * 0.055;
          const wu = u + warpX;
          const wv = v + warpY;

          // Layer 1: Coarse cracked polygonal pachyderm hide plates
          const [, edgeMacro, idMacro] = tileableVoronoi(wu, wv, 14, seed + 59);
          const plateDome = Math.pow(Math.min(1, edgeMacro * 2.4), 0.58);
          const crackMacro = Math.max(0, 1 - edgeMacro * 8.2);

          // Layer 2: Secondary interlocking wrinkled skin network
          const [, edgeMid, idMid] = tileableVoronoi(wu + 0.19, wv - 0.23, 30, seed + 107);
          const cellMid = Math.pow(Math.min(1, edgeMid * 2.6), 0.65);
          const crackMid = Math.max(0, 1 - edgeMid * 7.6);

          // Layer 3: Fine horizontal+diagonal tension creases (authentic thick grey hide!)
          const creaseWave = Math.sin(wv * Math.PI * 2 * 11 + fbmTileable(u, v, 6, seed + 163) * 3.8);
          const tensionCrease = Math.pow(Math.max(0, -creaseWave), 2.4) * 0.72;
          const finePore = tileableNoise(u + 0.47, v + 0.29, 112, seed + 229);
          const macro = fbmTileable(u, v, 4, seed);
          const rainStreak = fbmTileable(u * 1.1, v * 0.34, 9, seed + 331);

          const heightVal =
            0.34 +
            plateDome * (0.28 + idMacro * 0.08) +
            cellMid * (0.18 + idMid * 0.06) +
            (finePore - 0.5) * 0.08 -
            crackMacro * 0.32 -
            crackMid * 0.18 -
            tensionCrease * 0.26;

          const dust = Math.max(0, (macro - 0.45) * 1.4) * 0.36;
          const streakDark = Math.max(0, (0.44 - rainStreak) * 1.25);

          const pi = y * size + x;
          h[pi] = Math.max(0, Math.min(1, heightVal));
          r[pi] = Math.max(
            0.70,
            Math.min(
              0.98,
              0.84 - plateDome * 0.08 + crackMacro * 0.12 + tensionCrease * 0.10 + dust * 0.11,
            ),
          );
          ao[pi] = Math.max(
            0.26,
            Math.min(
              1.0,
              0.98 -
                crackMacro * 0.46 -
                crackMid * 0.24 -
                tensionCrease * 0.34 -
                streakDark * 0.16,
            ),
          );

          // Cool stone-neutral detail carrier so vertexColors drive authentic slate-charcoal mammoth tone
          const baseVal =
            218 +
            (plateDome - 0.5) * 26 +
            (idMacro - 0.5) * 16 +
            (cellMid - 0.5) * 14 +
            (finePore - 0.5) * 10 -
            crackMacro * 58 -
            crackMid * 34 -
            tensionCrease * 48 -
            streakDark * 24;
          const cr = baseVal - 1 + dust * 8;
          const cg = baseVal + 1 + dust * 6;
          const cb = baseVal + 3 - dust * 3;

          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(cr)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
          px[idx + 3] = 255;
        }
      }
    },
    3.8,
  );
}

function createGorillaSculptSkinMaps(
  size: number,
  anisotropy: number,
  seed: number,
): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          // Flow-warped coarse vertical sculpted fur tufts + weathered concrete micro-pits
          const warpX = (fbmTileable(u, v, 5, seed + 17) - 0.5) * 0.035;
          const warpY = (fbmTileable(u + 0.31, v + 0.13, 5, seed + 41) - 0.5) * 0.025;
          const wu = u + warpX;
          const wv = v + warpY;

          const strandA = fbmTileable(wu * 2.8, wv * 0.65, 16, seed + 61);
          const strandB = tileableNoise(wu * 5.2, wv * 1.1, 32, seed + 109);
          const tuft = Math.pow(Math.max(0, Math.min(1, strandA * 0.65 + strandB * 0.35)), 1.25);
          const furrow = Math.max(0, 1 - tuft * 1.9);

          const pore = tileableNoise(u + 0.43, v + 0.27, 108, seed + 181);
          const macro = fbmTileable(u, v, 4, seed);
          const rainStreak = fbmTileable(u * 1.0, v * 0.32, 8, seed + 257);

          const heightVal = 0.28 + tuft * 0.48 + (pore - 0.5) * 0.12 - furrow * 0.24;
          const dust = Math.max(0, (macro - 0.48) * 1.45) * 0.32;
          const streakDark = Math.max(0, (0.44 - rainStreak) * 1.2);

          const pi = y * size + x;
          h[pi] = Math.max(0, Math.min(1, heightVal));
          r[pi] = Math.max(
            0.66,
            Math.min(0.98, 0.80 - tuft * 0.10 + furrow * 0.14 + dust * 0.10),
          );
          ao[pi] = Math.max(
            0.28,
            Math.min(1.0, 0.96 - furrow * 0.42 - streakDark * 0.16 - (1 - pore) * 0.08),
          );

          // Cool charcoal-neutral carrier so vertexColors drive deep gorilla black -> silver-slate highlights
          const baseVal =
            214 +
            (tuft - 0.5) * 38 +
            (pore - 0.5) * 14 -
            furrow * 46 -
            streakDark * 24;
          const cr = baseVal - 2 + dust * 8;
          const cg = baseVal + dust * 6;
          const cb = baseVal + 4 - dust * 2;

          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(cr)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
          px[idx + 3] = 255;
        }
      }
    },
    3.6,
  );
}

function createRockeryStoneMaps(size: number, anisotropy: number, seed: number): ParkPbrMaps {
  return createHeadlessOrCanvasTexture(
    size,
    anisotropy,
    (px, h, r, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const strata = Math.sin((v * 7.0 + fbmTileable(u, v, 4, seed) * 1.15) * Math.PI * 2) * 0.5 + 0.5;
          const grain = fbmTileable(u, v, 14, seed + 53);
          const fine = tileableNoise(u, v, 42, seed + 97);
          const crack = Math.max(0, 1 - Math.abs(Math.sin(u * Math.PI * 2 * 3 + grain * 3.1)) * 9.0);
          const dustPocket = Math.max(0, strata < 0.25 ? (0.25 - strata) * 2.2 : 0) * grain;
          const lichen = grain > 0.72 && fine > 0.58 && strata > 0.4 ? 1 : 0;

          const pi = y * size + x;
          h[pi] = Math.max(0, Math.min(1, 0.42 + strata * 0.24 + grain * 0.22 + fine * 0.1 - crack * 0.36));
          r[pi] = Math.max(0.76, Math.min(0.98, 0.88 + (fine - 0.5) * 0.1 + dustPocket * 0.08));
          ao[pi] = Math.max(0.38, Math.min(1.0, 0.92 - crack * 0.44 - (1 - strata) * 0.18));

          let cr = 132 + strata * 34 + (grain - 0.5) * 28 + fine * 12 - crack * 38;
          let cg = 118 + strata * 29 + (grain - 0.5) * 24 + fine * 10 - crack * 34;
          let cb = 96 + strata * 20 + (grain - 0.5) * 20 + fine * 8 - crack * 28;
          if (dustPocket > 0) {
            cr += dustPocket * 34;
            cg += dustPocket * 26;
            cb += dustPocket * 12;
          }
          if (lichen) {
            cr = cr * 0.76 + 104 * 0.24;
            cg = cg * 0.76 + 118 * 0.24;
            cb = cb * 0.76 + 76 * 0.24;
          }

          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(cr)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(cg)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(cb)));
          px[idx + 3] = 255;
        }
      }
    },
    3.1,
  );
}

function createWayfindingBoardTexture(anisotropy: number): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array(64 * 32 * 4);
    for (let i = 0; i < 64 * 32; i++) {
      data[i * 4] = 23;
      data[i * 4 + 1] = 60;
      data[i * 4 + 2] = 45;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, 64, 32, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#173c2d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle heritage enamel sheen band + gilded border frame
  ctx.strokeStyle = '#d7b466';
  ctx.lineWidth = 10;
  ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);
  ctx.lineWidth = 3;
  ctx.strokeRect(38, 38, canvas.width - 76, canvas.height - 76);

  ctx.fillStyle = '#e7c97e';
  ctx.font = 'bold 46px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('JAHANGIR PARK — SADDAR', canvas.width * 0.5, 96);

  ctx.strokeStyle = 'rgba(215, 180, 102, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(80, 138);
  ctx.lineTo(canvas.width - 80, 138);
  ctx.stroke();

  const entries: Array<[string, string, number]> = [
    ['MAIN TRIPLE-ARCH GATE', '←', 202],
    ['MACKENZIE PAVILION', '↑', 268],
    ['AMPHITHEATRE', '→', 334],
    ['BIRD AVIARY & DINOSAUR GARDEN', '↗', 402],
  ];
  ctx.textAlign = 'left';
  for (const [label, arrow, cy] of entries) {
    ctx.fillStyle = '#d7b466';
    ctx.font = 'bold 44px Georgia, "Times New Roman", serif';
    ctx.fillText(arrow, 86, cy);
    ctx.fillStyle = '#f2ead7';
    ctx.font = 'bold 34px Georgia, "Times New Roman", serif';
    ctx.fillText(label, 152, cy + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createDinoPlaqueTexture(anisotropy: number): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array(64 * 32 * 4);
    for (let i = 0; i < 64 * 32; i++) {
      data[i * 4] = 30;
      data[i * 4 + 1] = 64;
      data[i * 4 + 2] = 48;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, 64, 32, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1d3c30';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#d9b566';
  ctx.lineWidth = 12;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  ctx.fillStyle = '#e7c678';
  ctx.font = 'bold 62px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DINOSAUR GARDEN', canvas.width * 0.5, 98);

  ctx.fillStyle = '#d5c7a3';
  ctx.font = 'italic 30px Georgia, "Times New Roman", serif';
  ctx.fillText('Jahangir Park • Heritage Family Enclosure', canvas.width * 0.5, 152);

  ctx.strokeStyle = 'rgba(217, 181, 102, 0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(96, 188);
  ctx.lineTo(canvas.width - 96, 188);
  ctx.stroke();

  const cols: Array<[string, string, string, number]> = [
    ['TYRANNOSAURUS REX', 'Late Cretaceous', 'Apex bipedal predator', 200],
    ['TRICERATOPS', 'Late Cretaceous', 'Three-horned herbivore', 512],
    ['BRACHIOSAURUS', 'Late Jurassic', 'Towering long-neck giant', 824],
  ];
  for (const [title, era, desc, cx] of cols) {
    ctx.fillStyle = '#eccf88';
    ctx.font = 'bold 26px Georgia, "Times New Roman", serif';
    ctx.fillText(title, cx, 268);
    ctx.fillStyle = '#9ec49f';
    ctx.font = 'bold 22px Georgia, "Times New Roman", serif';
    ctx.fillText(era, cx, 314);
    ctx.fillStyle = '#f2ead9';
    ctx.font = '22px Georgia, "Times New Roman", serif';
    ctx.fillText(desc, cx, 360);
  }

  ctx.fillStyle = 'rgba(232, 222, 196, 0.78)';
  ctx.font = '22px Georgia, "Times New Roman", serif';
  ctx.fillText('Please stay behind the garden rail • No climbing on sculptures', canvas.width * 0.5, 444);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export class JahangirParkMaterials {
  public readonly lawnTurf: THREE.MeshStandardMaterial;
  public readonly amphiGrassStep: THREE.MeshStandardMaterial;
  public readonly blockPaver: THREE.MeshStandardMaterial;
  public readonly paverBorder: THREE.MeshStandardMaterial;
  public readonly concreteKerb: THREE.MeshStandardMaterial;
  public readonly soilBorder: THREE.MeshStandardMaterial;
  public readonly treeMulchSoil: THREE.MeshStandardMaterial;
  public readonly ochrePlaster: THREE.MeshStandardMaterial;
  public readonly ochreTrim: THREE.MeshStandardMaterial;
  public readonly ironGreen: THREE.MeshStandardMaterial;
  public readonly pergolaDarkSteel: THREE.MeshStandardMaterial;
  public readonly timberBench: THREE.MeshStandardMaterial;
  public readonly signageFascia: THREE.MeshStandardMaterial;
  public readonly lampGlow: THREE.MeshStandardMaterial;
  public readonly stepLightGlow: THREE.MeshStandardMaterial;
  // JP-05 vegetation & environmental integration materials
  public readonly limewashBark: THREE.MeshStandardMaterial;
  public readonly palmBark: THREE.MeshStandardMaterial;
  public readonly palmFrond: THREE.MeshStandardMaterial;
  public readonly hedgeFoliage: THREE.MeshStandardMaterial;
  public readonly ixoraFlowerBed: THREE.MeshStandardMaterial;
  public readonly grassTuft: THREE.MeshStandardMaterial;
  // JP-06A Google Maps architectural replication materials
  public readonly galvanizedSteel: THREE.MeshStandardMaterial;
  public readonly floodlightLens: THREE.MeshStandardMaterial;
  public readonly boothTimber: THREE.MeshStandardMaterial;
  public readonly kioskStripedCanopy: THREE.MeshStandardMaterial;
  public readonly utilityPlaster: THREE.MeshStandardMaterial;
  // Stage 1 showcase gate hero materials (1024px PBR + AO)
  public readonly brushedSteel: THREE.MeshStandardMaterial;
  public readonly concreteStep: THREE.MeshStandardMaterial;
  public readonly signageLetterGreen: THREE.MeshStandardMaterial;
  public readonly gateNoticeBoard: THREE.MeshStandardMaterial;
  public readonly scannerHeaderPanel: THREE.MeshStandardMaterial;
  // Stage 5 botanical showcase materials (branch cards, furrowed Neem bark, palm skirt, sprig/blossom cards)
  public readonly neemBark: THREE.MeshStandardMaterial;
  public readonly neemBranchCard: THREE.MeshStandardMaterial;
  public readonly palmCrownSkirt: THREE.MeshStandardMaterial;
  public readonly hedgeSprigCard: THREE.MeshStandardMaterial;
  public readonly ixoraBlossomCard: THREE.MeshStandardMaterial;
  // Stage 7 Dinosaur Garden sculpture, rockery & heritage signage materials
  public readonly dinoTerreGreen: THREE.MeshStandardMaterial;
  public readonly dinoSandOchre: THREE.MeshStandardMaterial;
  public readonly dinoSlateTeal: THREE.MeshStandardMaterial;
  public readonly dinoStegoOlive: THREE.MeshStandardMaterial;
  public readonly dinoStegoHorn: THREE.MeshStandardMaterial;
  public readonly dinoMammothGrey: THREE.MeshPhysicalMaterial;
  public readonly dinoGorillaCharcoal: THREE.MeshPhysicalMaterial;
  public readonly dinoEyeGloss: THREE.MeshPhysicalMaterial;
  public readonly dinoRockery: THREE.MeshStandardMaterial;
  public readonly dinoIvoryBone: THREE.MeshStandardMaterial;
  public readonly wayfindingBoard: THREE.MeshStandardMaterial;
  public readonly dinoPlaqueFace: THREE.MeshStandardMaterial;

  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  constructor(anisotropy: number = 8, textureSize: number = 1024) {
    const heroSize = Math.max(128, Math.min(1024, textureSize));
    const botanicalSize = Math.min(512, heroSize);
    const detailSize = Math.min(512, heroSize);

    const turf = createParkTurfMaps(heroSize, anisotropy);
    // Light warm-buff herringbone interlocking concrete pavers matching Jahangir Park photos
    const paver = createInterlockingPaverMaps(heroSize, anisotropy, [196, 184, 162], [122, 113, 98], 12, 6, 307, true);
    const border = createInterlockingPaverMaps(detailSize, anisotropy, [166, 122, 98], [108, 80, 66], 10, 5, 349, false);
    const kerb = createConcreteKerbMaps(detailSize, anisotropy);
    const stepConc = createConcreteStepMaps(heroSize, anisotropy);
    const soil = createSoilBorderMaps(detailSize, anisotropy, [122, 98, 72], 409);
    const mulch = createSoilBorderMaps(botanicalSize, anisotropy, [92, 71, 50], 457);
    const ochre = createOchreMasonryMaps(heroSize, anisotropy, [212, 176, 102], 503, false);
    const ochreTrim = createOchreMasonryMaps(heroSize, anisotropy, [198, 158, 84], 541, true);
    const iron = createPaintedWroughtIronMaps(heroSize, anisotropy);
    const teak = createVarnishedTeakMaps(heroSize, anisotropy);
    const steel = createBrushedSteelMaps(detailSize, anisotropy);
    const neemBarkMaps = createNeemBarkMaps(heroSize, anisotropy);
    const neemCardMaps = createNeemBranchCardMaps(botanicalSize, anisotropy);
    const limewash = createLimewashBarkMaps(heroSize, anisotropy);
    const palmBark = createPalmBarkMaps(heroSize, anisotropy);
    const palmSkirt = createPalmCrownSkirtMaps(botanicalSize, anisotropy);
    const palmFrondMaps = createPalmFrondPbrMaps(botanicalSize, anisotropy);
    const hedge = createFoliageSurfaceMaps(botanicalSize, anisotropy, [62, 86, 46], null, 1.0, 809);
    const hedgeSprigMaps = createShrubSprigCardMaps(Math.min(256, botanicalSize), anisotropy, false, 811);
    const ixora = createFoliageSurfaceMaps(botanicalSize, anisotropy, [66, 94, 46], [192, 64, 54], 0.62, 853);
    const ixoraCardMaps = createShrubSprigCardMaps(Math.min(256, botanicalSize), anisotropy, true, 857);
    const grassTuftTex = createGrassTuftTexture(Math.min(256, botanicalSize), anisotropy);
    const canopyMaps = createStripedCanopyMaps(detailSize, anisotropy);
    const utilityMaps = createOchreMasonryMaps(detailSize, anisotropy, [222, 214, 198], 977, false);
    const dinoGreenMaps = createTRexSculptSkinMaps(Math.min(1024, heroSize), anisotropy, 1013);
    const dinoOchreMaps = createTriceratopsSculptSkinMaps(Math.min(1024, heroSize), anisotropy, 1051);
    const dinoTealMaps = createSauropodSculptSkinMaps(Math.min(1024, heroSize), anisotropy, 1093);
    const dinoStegoMaps = createStegoSculptSkinMaps(Math.min(1024, heroSize), anisotropy, 1171);
    const dinoMammothMaps = createMammothSculptSkinMaps(Math.min(1024, heroSize), anisotropy, 1217);
    const dinoGorillaMaps = createGorillaSculptSkinMaps(Math.min(1024, heroSize), anisotropy, 1277);
    const rockeryMaps = createRockeryStoneMaps(detailSize, anisotropy, 1129);
    const signTex = createParkSignageTexture(anisotropy);
    const noticeTex = createGateNoticeBoardTexture(anisotropy);
    const scannerTex = createScannerHeaderTexture(anisotropy);
    const wayfindingTex = createWayfindingBoardTexture(anisotropy);
    const dinoPlaqueTex = createDinoPlaqueTexture(anisotropy);

    for (const bundle of [
      turf, paver, border, kerb, stepConc, soil, mulch, ochre, ochreTrim, iron, teak, steel,
      neemBarkMaps, neemCardMaps, limewash, palmBark, palmSkirt, palmFrondMaps, hedge, hedgeSprigMaps,
      ixora, ixoraCardMaps, canopyMaps, utilityMaps, dinoGreenMaps, dinoOchreMaps, dinoTealMaps, dinoStegoMaps, dinoMammothMaps, dinoGorillaMaps, rockeryMaps,
    ]) {
      this.ownedTextures.push(bundle.map, bundle.normalMap, bundle.roughnessMap, bundle.aoMap);
      if (bundle.metalnessMap) this.ownedTextures.push(bundle.metalnessMap);
    }
    this.ownedTextures.push(grassTuftTex, signTex, noticeTex, scannerTex, wayfindingTex, dinoPlaqueTex);

    this.lawnTurf = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: turf.map,
      normalMap: turf.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: turf.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.amphiGrassStep = new THREE.MeshStandardMaterial({
      color: 0xf2eddc,
      map: turf.map,
      normalMap: turf.normalMap,
      normalScale: new THREE.Vector2(0.78, 0.78),
      roughnessMap: turf.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.blockPaver = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: paver.map,
      normalMap: paver.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: paver.roughnessMap,
      aoMap: paver.aoMap,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.paverBorder = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: border.map,
      normalMap: border.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: border.roughnessMap,
      aoMap: border.aoMap,
      aoMapIntensity: 0.68,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.concreteKerb = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: kerb.map,
      normalMap: kerb.normalMap,
      normalScale: new THREE.Vector2(0.78, 0.78),
      roughnessMap: kerb.roughnessMap,
      aoMap: kerb.aoMap,
      aoMapIntensity: 0.62,
      roughness: 1.0,
      metalness: 0.01,
    });

    this.concreteStep = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stepConc.map,
      normalMap: stepConc.normalMap,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: stepConc.roughnessMap,
      aoMap: stepConc.aoMap,
      aoMapIntensity: 0.68,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.soilBorder = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: soil.map,
      normalMap: soil.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: soil.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.treeMulchSoil = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mulch.map,
      normalMap: mulch.normalMap,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: mulch.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.ochrePlaster = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ochre.map,
      normalMap: ochre.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: ochre.roughnessMap,
      aoMap: ochre.aoMap,
      aoMapIntensity: 0.62,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.ochreTrim = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ochreTrim.map,
      normalMap: ochreTrim.normalMap,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: ochreTrim.roughnessMap,
      aoMap: ochreTrim.aoMap,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.02,
    });

    // Bottle-green painted wrought iron with 1024px hammered normal, roughness, metalness & AO patina
    this.ironGreen = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: iron.map,
      normalMap: iron.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: iron.roughnessMap,
      metalnessMap: iron.metalnessMap,
      aoMap: iron.aoMap,
      aoMapIntensity: 0.6,
      roughness: 1.0,
      metalness: 1.0,
    });

    this.signageLetterGreen = new THREE.MeshStandardMaterial({
      color: 0x163d2d,
      normalMap: iron.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.34,
      metalness: 0.42,
    });

    this.brushedSteel = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: steel.map,
      normalMap: steel.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: steel.roughnessMap,
      aoMap: steel.aoMap,
      aoMapIntensity: 0.4,
      roughness: 1.0,
      metalness: 0.88,
    });

    // Dark charcoal-bronze steel/timber beams for amphitheatre rear pergola
    this.pergolaDarkSteel = new THREE.MeshStandardMaterial({
      color: 0x2c2926,
      normalMap: steel.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.56,
      metalness: 0.42,
    });

    this.timberBench = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: teak.map,
      normalMap: teak.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: teak.roughnessMap,
      aoMap: teak.aoMap,
      aoMapIntensity: 0.55,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.signageFascia = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      roughness: 0.82,
      metalness: 0.04,
    });

    this.gateNoticeBoard = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: noticeTex,
      roughness: 0.52,
      metalness: 0.08,
    });

    this.scannerHeaderPanel = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: scannerTex,
      roughness: 0.38,
      metalness: 0.25,
    });

    this.lampGlow = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: new THREE.Color(0xffbe59),
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.05,
    });

    this.stepLightGlow = new THREE.MeshStandardMaterial({
      color: 0xffe4a0,
      emissive: new THREE.Color(0xffb84d),
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.1,
    });

    // Deep furrowed Neem bark (with AO + 1024px fissure relief)
    this.neemBark = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: neemBarkMaps.map,
      normalMap: neemBarkMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: neemBarkMaps.roughnessMap,
      aoMap: neemBarkMaps.aoMap,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.0,
    });

    // Alpha-tested compound-leaf Neem branch cards (airy layered canopy, zero transparency sorting)
    this.neemBranchCard = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: neemCardMaps.map,
      normalMap: neemCardMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: neemCardMaps.roughnessMap,
      aoMap: neemCardMaps.aoMap,
      aoMapIntensity: 0.45,
      alphaTest: 0.36,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      roughness: 1.0,
      metalness: 0.0,
    });

    // Limewashed Neem trunk lower collar matching Karachi municipal park photos
    this.limewashBark = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: limewash.map,
      normalMap: limewash.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: limewash.roughnessMap,
      aoMap: limewash.aoMap,
      aoMapIntensity: 0.65,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.palmBark = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: palmBark.map,
      normalMap: palmBark.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: palmBark.roughnessMap,
      aoMap: palmBark.aoMap,
      aoMapIntensity: 0.68,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.palmCrownSkirt = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: palmSkirt.map,
      normalMap: palmSkirt.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: palmSkirt.roughnessMap,
      aoMap: palmSkirt.aoMap,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.0,
    });

    // Alpha-tested (opaque depthWrite, zero transparency sort cost) coastal palm fronds + PBR
    this.palmFrond = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: palmFrondMaps.map,
      normalMap: palmFrondMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: palmFrondMaps.roughnessMap,
      aoMap: palmFrondMaps.aoMap,
      aoMapIntensity: 0.45,
      alphaTest: 0.34,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.hedgeFoliage = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hedge.map,
      normalMap: hedge.normalMap,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: hedge.roughnessMap,
      aoMap: hedge.aoMap,
      aoMapIntensity: 0.55,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.hedgeSprigCard = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hedgeSprigMaps.map,
      normalMap: hedgeSprigMaps.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: hedgeSprigMaps.roughnessMap,
      aoMap: hedgeSprigMaps.aoMap,
      aoMapIntensity: 0.4,
      alphaTest: 0.34,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.ixoraFlowerBed = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ixora.map,
      normalMap: ixora.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: ixora.roughnessMap,
      aoMap: ixora.aoMap,
      aoMapIntensity: 0.55,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.ixoraBlossomCard = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ixoraCardMaps.map,
      normalMap: ixoraCardMaps.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: ixoraCardMaps.roughnessMap,
      aoMap: ixoraCardMaps.aoMap,
      aoMapIntensity: 0.4,
      alphaTest: 0.34,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.grassTuft = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: grassTuftTex,
      alphaTest: 0.34,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0.0,
    });

    // Attach world-space weathering & anti-tiling shaders (matching HeritageMaterials)
    applyKarachiWeatheringShader(this.lawnTurf, {
      kind: 'turf',
      dustStrength: 0.14,
    });
    applyKarachiWeatheringShader(this.amphiGrassStep, {
      kind: 'turf',
      dustStrength: 0.11,
    });
    applyStonePaverWorldVariation(this.blockPaver, 0.18);
    applyStonePaverWorldVariation(this.paverBorder, 0.14);
    applyStonePaverWorldVariation(this.concreteKerb, 0.22);
    applyKarachiWeatheringShader(this.ochrePlaster, {
      kind: 'masonry',
      dampHeight: 0.95,
      streakStrength: 0.055,
      dustStrength: 0.075,
    });
    applyKarachiWeatheringShader(this.ochreTrim, {
      kind: 'masonry',
      dampHeight: 0.85,
      streakStrength: 0.045,
      dustStrength: 0.065,
    });
    applyKarachiFoliageSwayShader(this.neemBranchCard, {
      mode: 'neem',
      amplitude: 0.055,
      speed: 1.35,
    });
    applyKarachiFoliageSwayShader(this.palmFrond, {
      mode: 'palm',
      amplitude: 0.085,
      speed: 1.5,
    });
    applyKarachiFoliageSwayShader(this.hedgeFoliage, {
      mode: 'neem',
      amplitude: 0.02,
      speed: 1.6,
    });
    applyKarachiFoliageSwayShader(this.hedgeSprigCard, {
      mode: 'neem',
      amplitude: 0.024,
      speed: 1.65,
    });
    applyKarachiFoliageSwayShader(this.ixoraFlowerBed, {
      mode: 'neem',
      amplitude: 0.022,
      speed: 1.65,
    });
    applyKarachiFoliageSwayShader(this.ixoraBlossomCard, {
      mode: 'neem',
      amplitude: 0.026,
      speed: 1.7,
    });

    // JP-06A materials for high-mast floodlight towers, security booth, kiosks & utility plaster
    this.galvanizedSteel = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: steel.map,
      normalMap: steel.normalMap,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: steel.roughnessMap,
      aoMap: steel.aoMap,
      aoMapIntensity: 0.58,
      roughness: 1.0,
      metalness: 0.8,
    });

    this.floodlightLens = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      emissive: new THREE.Color(0xdbeeff),
      emissiveIntensity: 0.35,
      roughness: 0.16,
      metalness: 0.08,
    });

    this.boothTimber = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: teak.map,
      normalMap: teak.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: teak.roughnessMap,
      aoMap: teak.aoMap,
      aoMapIntensity: 0.65,
      roughness: 1.0,
      metalness: 0.03,
    });

    this.kioskStripedCanopy = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: canopyMaps.map,
      normalMap: canopyMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: canopyMaps.roughnessMap,
      aoMap: canopyMaps.aoMap,
      aoMapIntensity: 0.62,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    this.utilityPlaster = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: utilityMaps.map,
      normalMap: utilityMaps.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: utilityMaps.roughnessMap,
      aoMap: utilityMaps.aoMap,
      aoMapIntensity: 0.68,
      roughness: 1.0,
      metalness: 0.02,
    });

    // Stage 7 Dinosaur Garden sculpture, rockery & heritage signage materials
    this.dinoTerreGreen = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: dinoGreenMaps.map,
      normalMap: dinoGreenMaps.normalMap,
      normalScale: new THREE.Vector2(1.08, 1.08),
      roughnessMap: dinoGreenMaps.roughnessMap,
      aoMap: dinoGreenMaps.aoMap,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.03,
    });

    this.dinoSandOchre = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: dinoOchreMaps.map,
      normalMap: dinoOchreMaps.normalMap,
      normalScale: new THREE.Vector2(1.04, 1.04),
      roughnessMap: dinoOchreMaps.roughnessMap,
      aoMap: dinoOchreMaps.aoMap,
      aoMapIntensity: 0.7,
      roughness: 1.0,
      metalness: 0.03,
    });

    this.dinoSlateTeal = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: dinoTealMaps.map,
      normalMap: dinoTealMaps.normalMap,
      normalScale: new THREE.Vector2(1.04, 1.04),
      roughnessMap: dinoTealMaps.roughnessMap,
      aoMap: dinoTealMaps.aoMap,
      aoMapIntensity: 0.7,
      roughness: 1.0,
      metalness: 0.03,
    });

    this.dinoStegoOlive = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: dinoStegoMaps.map,
      normalMap: dinoStegoMaps.normalMap,
      normalScale: new THREE.Vector2(1.65, 1.65),
      roughnessMap: dinoStegoMaps.roughnessMap,
      aoMap: dinoStegoMaps.aoMap,
      aoMapIntensity: 0.92,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.24,
      sheenRoughness: 0.88,
      sheenColor: new THREE.Color(0xa89d76),
      envMapIntensity: 0.55,
    });

    this.dinoStegoHorn = new THREE.MeshStandardMaterial({
      color: 0x827553,
      normalMap: kerb.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: kerb.roughnessMap,
      aoMap: kerb.aoMap,
      aoMapIntensity: 0.65,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.45,
    });

    this.dinoMammothGrey = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: dinoMammothMaps.map,
      normalMap: dinoMammothMaps.normalMap,
      normalScale: new THREE.Vector2(1.75, 1.75),
      roughnessMap: dinoMammothMaps.roughnessMap,
      aoMap: dinoMammothMaps.aoMap,
      aoMapIntensity: 0.94,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.22,
      sheenRoughness: 0.9,
      sheenColor: new THREE.Color(0x909498),
      envMapIntensity: 0.52,
    });

    this.dinoGorillaCharcoal = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: dinoGorillaMaps.map,
      normalMap: dinoGorillaMaps.normalMap,
      normalScale: new THREE.Vector2(1.75, 1.75),
      roughnessMap: dinoGorillaMaps.roughnessMap,
      aoMap: dinoGorillaMaps.aoMap,
      aoMapIntensity: 0.94,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.28,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0x63686d),
      envMapIntensity: 0.56,
    });

    this.dinoEyeGloss = new THREE.MeshPhysicalMaterial({
      color: 0x1a130b,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.35,
    });

    this.dinoRockery = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rockeryMaps.map,
      normalMap: rockeryMaps.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: rockeryMaps.roughnessMap,
      aoMap: rockeryMaps.aoMap,
      aoMapIntensity: 0.74,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.dinoIvoryBone = new THREE.MeshStandardMaterial({
      color: 0xeee4ca,
      normalMap: kerb.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: kerb.roughnessMap,
      aoMap: kerb.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.88,
      metalness: 0.02,
    });

    this.wayfindingBoard = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wayfindingTex,
      roughness: 0.42,
      metalness: 0.14,
    });

    this.dinoPlaqueFace = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dinoPlaqueTex,
      roughness: 0.38,
      metalness: 0.18,
    });

    this.ownedMaterials.push(
      this.lawnTurf,
      this.amphiGrassStep,
      this.blockPaver,
      this.paverBorder,
      this.concreteKerb,
      this.concreteStep,
      this.soilBorder,
      this.treeMulchSoil,
      this.ochrePlaster,
      this.ochreTrim,
      this.ironGreen,
      this.signageLetterGreen,
      this.brushedSteel,
      this.pergolaDarkSteel,
      this.timberBench,
      this.signageFascia,
      this.gateNoticeBoard,
      this.scannerHeaderPanel,
      this.lampGlow,
      this.stepLightGlow,
      this.neemBark,
      this.neemBranchCard,
      this.limewashBark,
      this.palmBark,
      this.palmCrownSkirt,
      this.palmFrond,
      this.hedgeFoliage,
      this.hedgeSprigCard,
      this.ixoraFlowerBed,
      this.ixoraBlossomCard,
      this.grassTuft,
      this.galvanizedSteel,
      this.floodlightLens,
      this.boothTimber,
      this.kioskStripedCanopy,
      this.utilityPlaster,
      this.dinoTerreGreen,
      this.dinoSandOchre,
      this.dinoSlateTeal,
      this.dinoStegoOlive,
      this.dinoStegoHorn,
      this.dinoMammothGrey,
      this.dinoGorillaCharcoal,
      this.dinoEyeGloss,
      this.dinoRockery,
      this.dinoIvoryBone,
      this.wayfindingBoard,
      this.dinoPlaqueFace,
    );

    // Stage 8 IBL reflection separation: matte turf/bark/plaster stay dusty & grounded,
    // while wrought iron, steel masts, and enamel signage catch golden-hour & night reflections
    for (const mat of [
      this.lawnTurf, this.amphiGrassStep, this.soilBorder, this.treeMulchSoil,
      this.neemBark, this.limewashBark, this.palmBark, this.palmCrownSkirt,
      this.hedgeFoliage, this.ixoraFlowerBed, this.grassTuft,
    ]) {
      mat.envMapIntensity = 0.68;
    }
    for (const mat of [
      this.blockPaver, this.paverBorder, this.concreteKerb, this.concreteStep,
      this.ochrePlaster, this.ochreTrim, this.utilityPlaster, this.dinoRockery,
      this.dinoIvoryBone,
    ]) {
      mat.envMapIntensity = 0.78;
    }
    for (const mat of [
      this.dinoTerreGreen, this.dinoSandOchre, this.dinoSlateTeal, this.dinoStegoOlive,
    ]) {
      mat.envMapIntensity = 0.86;
    }
    this.timberBench.envMapIntensity = 0.92;
    this.boothTimber.envMapIntensity = 0.95;
    this.wayfindingBoard.envMapIntensity = 1.12;
    this.dinoPlaqueFace.envMapIntensity = 1.14;
    this.signageLetterGreen.envMapIntensity = 1.16;
    this.ironGreen.envMapIntensity = 1.2;
    this.pergolaDarkSteel.envMapIntensity = 1.15;
    this.galvanizedSteel.envMapIntensity = 1.28;
    this.brushedSteel.envMapIntensity = 1.32;
  }

  public setNightFactor(nightFactor: number): void {
    const nf = Math.max(0, Math.min(1, nightFactor));
    // Smooth twilight ramp: crisp reflective glass in bright daylight, gentle warmth at
    // golden hour, and rich HDR bloom above threshold (0.82) across dusk & night
    const tRaw = Math.max(0, Math.min(1, (nf - 0.04) / 0.82));
    const ramp = tRaw * tRaw * (3 - 2 * tRaw);

    this.lampGlow.emissiveIntensity = 0.04 + ramp * 2.85;
    this.stepLightGlow.emissiveIntensity = 0.02 + ramp * 2.25;
    this.floodlightLens.emissiveIntensity = 0.08 + ramp * 3.85;

    // Subtle color-temperature shift from warm amber dusk into bright sodium/LED night
    this.lampGlow.emissive.setRGB(
      1.0,
      0.66 + 0.14 * ramp,
      0.24 + 0.2 * ramp,
    );
    this.stepLightGlow.emissive.setRGB(
      1.0,
      0.64 + 0.1 * ramp,
      0.2 + 0.12 * ramp,
    );
    this.floodlightLens.emissive.setRGB(
      0.84 + 0.1 * ramp,
      0.91 + 0.06 * ramp,
      1.0,
    );
  }

  public getAllMaterials(): THREE.Material[] {
    return [...this.ownedMaterials];
  }

  public dispose(): void {
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
  }
}
