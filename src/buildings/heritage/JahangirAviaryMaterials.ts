import * as THREE from 'three';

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
    tileableNoise(u, v, baseFreq, seed) * 0.48 +
    tileableNoise(u, v, baseFreq * 2, seed + 17) * 0.27 +
    tileableNoise(u, v, baseFreq * 4, seed + 41) * 0.15 +
    tileableNoise(u, v, baseFreq * 8, seed + 83) * 0.1
  );
}

interface AviaryPbrMaps {
  map: THREE.Texture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
}

function texSetup(tex: THREE.Texture, anisotropy: number, clampWrap = false): void {
  tex.wrapS = clampWrap ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clampWrap ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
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
  texSetup(tex, anisotropy);
  return tex;
}

function buildLinearGrayMap(
  values: Float32Array,
  size: number,
  anisotropy: number,
  channel0 = false,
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
  if (channel0) tex.channel = 0;
  texSetup(tex, anisotropy);
  return tex;
}

function createProceduralMaps(
  size: number,
  anisotropy: number,
  fill: (
    px: Uint8ClampedArray,
    height: Float32Array,
    rough: Float32Array,
    ao: Float32Array,
  ) => void,
  normalStrength: number,
): AviaryPbrMaps {
  const hasDom = typeof document !== 'undefined';
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  if (hasDom) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    fill(img.data, height, rough, ao);
    ctx.putImageData(img, 0, 0);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    texSetup(map, anisotropy);
    return {
      map,
      normalMap: buildNormalMap(height, size, normalStrength, anisotropy),
      roughnessMap: buildLinearGrayMap(rough, size, anisotropy),
      aoMap: buildLinearGrayMap(ao, size, anisotropy, true),
    };
  }

  const raw = new Uint8Array(size * size * 4);
  const clamped = new Uint8ClampedArray(raw.buffer);
  fill(clamped, height, rough, ao);
  const map = new THREE.DataTexture(raw, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  texSetup(map, anisotropy);
  return {
    map,
    normalMap: buildNormalMap(height, size, normalStrength, anisotropy),
    roughnessMap: buildLinearGrayMap(rough, size, anisotropy),
    aoMap: buildLinearGrayMap(ao, size, anisotropy, true),
  };
}

/**
 * Generates a tileable alpha-tested wire-mesh enclosure PBR set featuring overlapping
 * triangular/diamond lattice wires with metallic wire-strand normal relief & roughness.
 */
function createWireMeshPbrMaps(
  size: number,
  anisotropy: number,
  baseRgb: [number, number, number],
  cells: number,
  wireHalfWidth: number,
  includeSubCross: boolean,
  seed: number,
): AviaryPbrMaps {
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  const fill = (px: Uint8ClampedArray) => {
    const [br, bg, bb] = baseRgb;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const gu = (u * cells) % 1;
        const gv = (v * cells) % 1;

        const d1 = Math.abs(gu - gv);
        const d2 = Math.abs(gu + gv - 1);
        const dDiag = Math.min(d1, d2) / Math.SQRT2;
        const dEdge = Math.min(gu, 1 - gu, gv, 1 - gv);
        const dSub = includeSubCross
          ? Math.min(
              0.5 - Math.abs(((u * cells * 2) % 1) - 0.5),
              0.5 - Math.abs(((v * cells * 2) % 1) - 0.5),
            )
          : 1;

        const isPrimary = dDiag < wireHalfWidth || dEdge < wireHalfWidth * 0.88;
        const isSub = includeSubCross && dSub < wireHalfWidth * 0.55;
        const solid = isPrimary || isSub;

        const wear = (tileableNoise(u, v, 14, seed) - 0.5) * 20;
        const micro = (tileableNoise(u, v, 36, seed + 13) - 0.5) * 8;
        const minWireDist = Math.min(
          dDiag / wireHalfWidth,
          dEdge / (wireHalfWidth * 0.88),
          isSub ? dSub / (wireHalfWidth * 0.55) : 2,
        );
        const nodeIntersect = Math.max(0, 1 - Math.hypot(gu - 0.5, gv - 0.5) * 8);
        const strandCrown = solid ? Math.max(0, 1 - minWireDist * minWireDist) : 0;

        const idx = (y * size + x) * 4;
        const pi = y * size + x;
        height[pi] = strandCrown * 0.82 + nodeIntersect * 0.18;
        rough[pi] = solid ? 0.42 + (1 - strandCrown) * 0.18 + nodeIntersect * 0.08 : 0.72;
        ao[pi] = solid ? 0.72 + strandCrown * 0.28 : 0.9;

        if (solid) {
          const highlight = strandCrown * 16 + nodeIntersect * 10;
          px[idx] = Math.max(0, Math.min(255, Math.round(br + wear + micro + highlight)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + wear + micro + highlight)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + wear + micro + highlight)));
          px[idx + 3] = 255;
        } else {
          px[idx] = Math.max(0, Math.round(br * 0.58));
          px[idx + 1] = Math.max(0, Math.round(bg * 0.58));
          px[idx + 2] = Math.max(0, Math.round(bb * 0.58));
          px[idx + 3] = 0;
        }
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
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    texSetup(map, anisotropy);
    return {
      map,
      normalMap: buildNormalMap(height, size, 2.2, anisotropy),
      roughnessMap: buildLinearGrayMap(rough, size, anisotropy),
      aoMap: buildLinearGrayMap(ao, size, anisotropy, true),
    };
  }

  const raw = new Uint8Array(size * size * 4);
  fill(new Uint8ClampedArray(raw.buffer));
  const map = new THREE.DataTexture(raw, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  texSetup(map, anisotropy);
  return {
    map,
    normalMap: buildNormalMap(height, size, 2.2, anisotropy),
    roughnessMap: buildLinearGrayMap(rough, size, anisotropy),
    aoMap: buildLinearGrayMap(ao, size, anisotropy, true),
  };
}

/**
 * Board-formed weathered concrete sill curb with expansion joints, trowel stipple,
 * monsoon splash darkening, and deep crevice ambient occlusion.
 */
function createConcreteCurbMaps(size: number, anisotropy: number): AviaryPbrMaps {
  return createProceduralMaps(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        const seamH = Math.abs(((v * 3) % 1) - 0.5);
        const hJoint = seamH > 0.482 ? 1 : 0;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const seamV = Math.abs(((u * 2) % 1) - 0.5);
          const vJoint = seamV > 0.486 ? 1 : 0;
          const joint = Math.max(hJoint, vJoint);

          const macro = fbmTileable(u, v, 5, 613);
          const grit = tileableNoise(u, v, 44, 641);
          const micro = tileableNoise(u, v, 96, 647);
          const streak = fbmTileable(u * 2.5, v * 0.4, 8, 653);
          const rainStain = Math.max(0, 0.52 - v) * 0.34 + (streak - 0.45) * 0.14;
          const tieHole =
            Math.hypot(((u * 2) % 1) - 0.5, ((v * 3) % 1) - 0.5) < 0.025 ? 1 : 0;

          const pi = y * size + x;
          height[pi] =
            macro * 0.48 + grit * 0.34 + micro * 0.18 - joint * 0.38 - tieHole * 0.32;
          rough[pi] = Math.min(0.98, 0.85 + grit * 0.09 + joint * 0.05);
          ao[pi] = Math.max(
            0.35,
            0.94 - joint * 0.38 - tieHole * 0.34 - Math.max(0, 0.25 - v) * 0.28,
          );

          const d =
            (macro - 0.5) * 26 +
            (grit - 0.5) * 14 +
            (micro - 0.5) * 8 -
            rainStain * 30 -
            joint * 34 -
            tieHole * 28;
          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(146 + d)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(141 + d * 0.97)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(130 + d * 0.92)));
          px[idx + 3] = 255;
        }
      }
    },
    2.4,
  );
}

/**
 * Painted/galvanized structural steel with brushed mill texture, subtle seam rivets,
 * Karachi coastal salt/dust wear variation, and crevice AO.
 */
function createPaintedSteelMaps(
  size: number,
  anisotropy: number,
  baseRgb: [number, number, number],
  seed: number,
  rustFlecks: number,
): AviaryPbrMaps {
  return createProceduralMaps(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      const [br, bg, bb] = baseRgb;
      for (let y = 0; y < size; y++) {
        const v = y / size;
        const seam = Math.abs(((v * 2) % 1) - 0.5) > 0.486 ? 1 : 0;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const streak = fbmTileable(u, v * 0.5, 8, seed);
          const brush = tileableNoise(u * 2, v * 8, 24, seed + 19);
          const micro = tileableNoise(u, v, 48, seed + 29);
          const rustMask = Math.max(0, fbmTileable(u, v, 10, seed + 61) - 0.68) * 3.1 * rustFlecks;
          const rivetU = Math.abs(((u * 6) % 1) - 0.5);
          const rivetV = Math.abs(((v * 2) % 1) - 0.04);
          const rivet = Math.hypot(rivetU, rivetV) < 0.028 ? 1 : 0;

          const pi = y * size + x;
          height[pi] =
            0.62 +
            (streak - 0.5) * 0.14 +
            (brush - 0.5) * 0.08 +
            (micro - 0.5) * 0.05 +
            rivet * 0.28 -
            seam * 0.24;
          rough[pi] = Math.min(
            0.84,
            Math.max(0.26, 0.42 + (streak - 0.5) * 0.16 + rustMask * 0.34 + seam * 0.12),
          );
          ao[pi] = Math.max(0.45, 0.96 - seam * 0.26 + rivet * 0.04);

          const d =
            (streak - 0.5) * 18 + (brush - 0.5) * 9 + (micro - 0.5) * 6 - seam * 22 + rivet * 12;
          const idx = pi * 4;
          const r = br + d + rustMask * (112 - br);
          const g = bg + d * 0.96 + rustMask * (64 - bg);
          const b = bb + d * 0.92 + rustMask * (42 - bb);
          px[idx] = Math.max(0, Math.min(255, Math.round(r)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
          px[idx + 3] = 255;
        }
      }
    },
    1.15,
  );
}

/**
 * Compacted warm Karachi sandy soil pad with scattered gravel pebbles & dry leaf flecks.
 */
function createGroundPadMaps(size: number, anisotropy: number): AviaryPbrMaps {
  return createProceduralMaps(
    size,
    anisotropy,
    (px, height, rough, ao) => {
      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const macro = fbmTileable(u, v, 5, 709);
          const sand = tileableNoise(u, v, 44, 733);
          const gravelNoise = tileableNoise(u, v, 64, 757);
          const pebble = gravelNoise > 0.84 ? (gravelNoise - 0.84) * 5.0 : 0;
          const twig = tileableNoise(u * 2, v, 52, 761) > 0.93 ? 1 : 0;

          const pi = y * size + x;
          height[pi] = macro * 0.45 + sand * 0.35 + pebble * 0.32 - twig * 0.08;
          rough[pi] = Math.min(0.99, 0.93 + sand * 0.06 - pebble * 0.08);
          ao[pi] = Math.max(0.62, 0.92 - (1 - macro) * 0.14 - twig * 0.16);

          const d = (macro - 0.5) * 28 + (sand - 0.5) * 16 + pebble * 22 - twig * 34;
          const idx = pi * 4;
          px[idx] = Math.max(0, Math.min(255, Math.round(148 + d)));
          px[idx + 1] = Math.max(0, Math.min(255, Math.round(135 + d * 0.93)));
          px[idx + 2] = Math.max(0, Math.min(255, Math.round(112 + d * 0.82)));
          px[idx + 3] = 255;
        }
      }
    },
    2.1,
  );
}

/**
 * Generates the painted white crescent-and-star emblem mounted on Jahangir Park's
 * Bird Aviary pitched roof slopes (clearly visible in aerial & night reference photos).
 */
function createCrescentStarTexture(size: number, anisotropy: number): THREE.Texture {
  const fill = (px: Uint8ClampedArray) => {
    const starCx = 0.62;
    const starCy = 0.42;
    const outerR = 0.088;
    const innerR = 0.036;
    const starPts: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5 - 0.35;
      const r = i % 2 === 0 ? outerR : innerR;
      starPts.push([starCx + Math.cos(ang) * r, starCy + Math.sin(ang) * r]);
    }
    const inStar = (u: number, v: number): boolean => {
      let inside = false;
      for (let i = 0, j = starPts.length - 1; i < starPts.length; j = i++) {
        const xi = starPts[i][0], yi = starPts[i][1];
        const xj = starPts[j][0], yj = starPts[j][1];
        const intersect = yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi + 1e-9) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    };

    for (let y = 0; y < size; y++) {
      const v = y / (size - 1);
      for (let x = 0; x < size; x++) {
        const u = x / (size - 1);
        const dOuter = Math.hypot(u - 0.46, v - 0.5);
        const dInner = Math.hypot(u - 0.535, v - 0.47);
        const inCrescent = dOuter <= 0.255 && dInner >= 0.208;
        const solid = inCrescent || inStar(u, v);
        const meshHole = ((x + y) % 5 === 0) && ((x - y + 4096) % 5 === 0);
        const idx = (y * size + x) * 4;
        if (solid && !meshHole) {
          const wear = (tileableNoise(u, v, 20, 991) - 0.5) * 20;
          px[idx] = Math.round(236 + wear);
          px[idx + 1] = Math.round(238 + wear);
          px[idx + 2] = Math.round(234 + wear);
          px[idx + 3] = 255;
        } else {
          px[idx] = 220;
          px[idx + 1] = 224;
          px[idx + 2] = 220;
          px[idx + 3] = 0;
        }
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
    texSetup(tex, anisotropy, true);
    return tex;
  }

  const raw = new Uint8Array(size * size * 4);
  fill(new Uint8ClampedArray(raw.buffer));
  const tex = new THREE.DataTexture(raw, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  texSetup(tex, anisotropy, true);
  return tex;
}

/**
 * Isolated 1024px-capable PBR + AO materials exclusively for the JP-04C / Stage 6
 * Jahangir Park Bird Aviary (`way/737451254`). Never mutates shared `HeritageMaterials`.
 */
export class JahangirAviaryMaterials {
  public readonly foundationCurb: THREE.MeshStandardMaterial;
  public readonly interiorGround: THREE.MeshStandardMaterial;
  public readonly eavesSteelGreen: THREE.MeshStandardMaterial;
  public readonly trussSteelDark: THREE.MeshStandardMaterial;
  public readonly galvanizedHardware: THREE.MeshStandardMaterial;
  public readonly wireMeshWall: THREE.MeshStandardMaterial;
  public readonly wireMeshRoof: THREE.MeshStandardMaterial;
  public readonly crescentStarEmblem: THREE.MeshStandardMaterial;
  public readonly interiorHabitat: THREE.MeshStandardMaterial;
  public readonly birds: THREE.MeshStandardMaterial;

  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  constructor(anisotropy: number = 8, textureSize: number = 1024) {
    const size = Math.max(64, Math.min(1024, textureSize));
    const meshSize = Math.max(64, Math.min(512, size));
    const curb = createConcreteCurbMaps(size, anisotropy);
    const ground = createGroundPadMaps(meshSize, anisotropy);
    const greenSteel = createPaintedSteelMaps(size, anisotropy, [28, 86, 68], 811, 0.25);
    const darkSteel = createPaintedSteelMaps(meshSize, anisotropy, [48, 53, 51], 853, 0.35);
    const galvSteel = createPaintedSteelMaps(meshSize, anisotropy, [126, 132, 130], 887, 0.14);

    const wallMesh = createWireMeshPbrMaps(meshSize, anisotropy, [48, 56, 52], 6, 0.052, false, 911);
    const roofMesh = createWireMeshPbrMaps(meshSize, anisotropy, [40, 45, 43], 7, 0.064, true, 947);
    const emblemTex = createCrescentStarTexture(Math.max(128, Math.min(512, size)), anisotropy);

    for (const bundle of [curb, ground, greenSteel, darkSteel, galvSteel, wallMesh, roofMesh]) {
      this.ownedTextures.push(bundle.map, bundle.normalMap, bundle.roughnessMap, bundle.aoMap);
    }
    this.ownedTextures.push(emblemTex);

    this.foundationCurb = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_foundation_curb',
      color: 0xffffff,
      map: curb.map,
      normalMap: curb.normalMap,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: curb.roughnessMap,
      aoMap: curb.aoMap,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.02,
    });

    this.interiorGround = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_interior_ground',
      color: 0xffffff,
      map: ground.map,
      normalMap: ground.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: ground.roughnessMap,
      aoMap: ground.aoMap,
      aoMapIntensity: 0.62,
      roughness: 1.0,
      metalness: 0.0,
    });

    this.eavesSteelGreen = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_eaves_steel_green',
      color: 0xffffff,
      map: greenSteel.map,
      normalMap: greenSteel.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: greenSteel.roughnessMap,
      aoMap: greenSteel.aoMap,
      aoMapIntensity: 0.68,
      roughness: 1.0,
      metalness: 0.62,
    });

    this.trussSteelDark = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_truss_steel_dark',
      color: 0xffffff,
      map: darkSteel.map,
      normalMap: darkSteel.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: darkSteel.roughnessMap,
      aoMap: darkSteel.aoMap,
      aoMapIntensity: 0.65,
      roughness: 1.0,
      metalness: 0.68,
    });

    this.galvanizedHardware = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_galvanized_hardware',
      color: 0xffffff,
      map: galvSteel.map,
      normalMap: galvSteel.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: galvSteel.roughnessMap,
      aoMap: galvSteel.aoMap,
      aoMapIntensity: 0.62,
      roughness: 1.0,
      metalness: 0.78,
    });

    this.wireMeshWall = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_wire_mesh_wall',
      color: 0xffffff,
      map: wallMesh.map,
      normalMap: wallMesh.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: wallMesh.roughnessMap,
      aoMap: wallMesh.aoMap,
      aoMapIntensity: 0.48,
      alphaTest: 0.25,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      roughness: 1.0,
      metalness: 0.56,
    });

    this.wireMeshRoof = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_wire_mesh_roof',
      color: 0xffffff,
      map: roofMesh.map,
      normalMap: roofMesh.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: roofMesh.roughnessMap,
      aoMap: roofMesh.aoMap,
      aoMapIntensity: 0.48,
      alphaTest: 0.25,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      roughness: 1.0,
      metalness: 0.52,
    });

    this.crescentStarEmblem = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_crescent_star_emblem',
      color: 0xffffff,
      map: emblemTex,
      alphaTest: 0.4,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.interiorHabitat = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_interior_habitat',
      color: 0xffffff,
      vertexColors: true,
      normalMap: ground.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: ground.roughnessMap,
      aoMap: ground.aoMap,
      aoMapIntensity: 0.65,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    this.birds = new THREE.MeshStandardMaterial({
      name: 'aviary_mat_birds',
      color: 0xffffff,
      vertexColors: false,
      roughness: 0.56,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    this.ownedMaterials.push(
      this.foundationCurb,
      this.interiorGround,
      this.eavesSteelGreen,
      this.trussSteelDark,
      this.galvanizedHardware,
      this.wireMeshWall,
      this.wireMeshRoof,
      this.crescentStarEmblem,
      this.interiorHabitat,
      this.birds,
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
