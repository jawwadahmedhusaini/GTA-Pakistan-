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
    tileableNoise(u, v, baseFreq, seed) * 0.52 +
    tileableNoise(u, v, baseFreq * 2, seed + 19) * 0.27 +
    tileableNoise(u, v, baseFreq * 4, seed + 43) * 0.14 +
    tileableNoise(u, v, baseFreq * 8, seed + 89) * 0.07
  );
}

interface PavilionPbrMaps {
  map: THREE.Texture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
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

function buildRoughnessMap(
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

function createProceduralTextureSet(
  size: number,
  anisotropy: number,
  normalStrength: number,
  fill: (px: Uint8ClampedArray | Uint8Array, height: Float32Array, rough: Float32Array) => void,
): PavilionPbrMaps {
  const hasDom = typeof document !== 'undefined';
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  let map: THREE.Texture;
  if (hasDom) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    fill(img.data, height, rough);
    ctx.putImageData(img, 0, 0);
    const canvasTex = new THREE.CanvasTexture(canvas);
    canvasTex.colorSpace = THREE.SRGBColorSpace;
    canvasTex.wrapS = THREE.RepeatWrapping;
    canvasTex.wrapT = THREE.RepeatWrapping;
    canvasTex.anisotropy = anisotropy;
    canvasTex.needsUpdate = true;
    map = canvasTex;
  } else {
    const data = new Uint8Array(size * size * 4);
    fill(data, height, rough);
    const dataTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    dataTex.colorSpace = THREE.SRGBColorSpace;
    dataTex.wrapS = THREE.RepeatWrapping;
    dataTex.wrapT = THREE.RepeatWrapping;
    dataTex.needsUpdate = true;
    map = dataTex;
  }

  return {
    map,
    normalMap: buildNormalMap(height, size, normalStrength, anisotropy),
    roughnessMap: buildRoughnessMap(rough, size, anisotropy),
  };
}

/**
 * Isolated PBR material set exclusively for the provisional Mackenzie Pavilion (JP-03).
 * Never mutates shared `HeritageMaterials.ts` or `JahangirParkMaterials.ts`.
 * Palette is deliberately restrained to neutral coastal sandstone/lime plaster,
 * weathered grey plinth stone, oiled teak roof framing, muted terracotta clay roofing,
 * and patinated bronze apex metalwork — all classified as INFERRED / PROVISIONAL.
 */
export class MackenziePavilionMaterials {
  public readonly plinthStone: THREE.MeshStandardMaterial;
  public readonly deckFlagstone: THREE.MeshStandardMaterial;
  public readonly columnStone: THREE.MeshStandardMaterial;
  public readonly trimStone: THREE.MeshStandardMaterial;
  public readonly timberStructure: THREE.MeshStandardMaterial;
  public readonly timberSoffit: THREE.MeshStandardMaterial;
  public readonly roofTerracotta: THREE.MeshStandardMaterial;
  public readonly roofRidgeTile: THREE.MeshStandardMaterial;
  public readonly weatheredBronze: THREE.MeshStandardMaterial;

  private readonly textures: THREE.Texture[] = [];

  constructor(anisotropy: number = 4, textureSize: number = 256) {
    const size = Math.max(64, Math.min(512, textureSize));
    const track = (maps: PavilionPbrMaps) => {
      this.textures.push(maps.map, maps.normalMap, maps.roughnessMap);
      return maps;
    };

    // 1. Weathered grey-warm plinth/step basalt-limestone ashlar
    const plinthMaps = track(
      createProceduralTextureSet(size, anisotropy, 2.2, (px, h, r) => {
        for (let y = 0; y < size; y++) {
          const v = y / size;
          const course = Math.floor(v * 4);
          const courseFrac = v * 4 - course;
          const mortarH = courseFrac < 0.045 || courseFrac > 0.955 ? 1 : 0;
          for (let x = 0; x < size; x++) {
            const u = x / size;
            const stagger = (course % 2) * 0.5;
            const bx = u * 2 + stagger;
            const bFrac = bx - Math.floor(bx);
            const mortarV = bFrac < 0.025 || bFrac > 0.975 ? 1 : 0;
            const mortar = Math.max(mortarH, mortarV);
            const blockId = hash2D(Math.floor(bx), course, 8, 11);
            const grain = fbmTileable(u, v, 10, 23);
            const stain = fbmTileable(u, v, 4, 37);
            const idx = (y * size + x) * 4;
            const tone = 0.86 + blockId * 0.1 + (grain - 0.5) * 0.12 - (stain > 0.68 ? 0.08 : 0);
            const baseR = mortar ? 116 : Math.round(142 * tone);
            const baseG = mortar ? 111 : Math.round(135 * tone);
            const baseB = mortar ? 102 : Math.round(123 * tone);
            px[idx] = Math.max(0, Math.min(255, baseR));
            px[idx + 1] = Math.max(0, Math.min(255, baseG));
            px[idx + 2] = Math.max(0, Math.min(255, baseB));
            px[idx + 3] = 255;
            const p = y * size + x;
            h[p] = mortar ? 0.22 : 0.68 + grain * 0.24;
            r[p] = mortar ? 0.94 : 0.78 + grain * 0.14;
          }
        }
      }),
    );

    this.plinthStone = new THREE.MeshStandardMaterial({
      name: 'mack_mat_plinth_stone',
      map: plinthMaps.map,
      normalMap: plinthMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: plinthMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.03,
    });

    // 2. Honed warm sandstone flagstone floor deck
    const deckMaps = track(
      createProceduralTextureSet(size, anisotropy, 1.5, (px, h, r) => {
        for (let y = 0; y < size; y++) {
          const v = y / size;
          const row = Math.floor(v * 4);
          const rf = v * 4 - row;
          const jH = rf < 0.03 || rf > 0.97 ? 1 : 0;
          for (let x = 0; x < size; x++) {
            const u = x / size;
            const bx = u * 4 + (row % 2) * 0.5;
            const bf = bx - Math.floor(bx);
            const jV = bf < 0.03 || bf > 0.97 ? 1 : 0;
            const joint = Math.max(jH, jV);
            const slabTone = 0.9 + hash2D(Math.floor(bx), row, 8, 59) * 0.12;
            const grain = fbmTileable(u, v, 8, 71);
            const idx = (y * size + x) * 4;
            px[idx] = joint ? 128 : Math.round((192 + (grain - 0.5) * 18) * slabTone);
            px[idx + 1] = joint ? 119 : Math.round((176 + (grain - 0.5) * 16) * slabTone);
            px[idx + 2] = joint ? 104 : Math.round((149 + (grain - 0.5) * 14) * slabTone);
            px[idx + 3] = 255;
            const p = y * size + x;
            h[p] = joint ? 0.25 : 0.72 + grain * 0.15;
            r[p] = joint ? 0.92 : 0.68 + grain * 0.16;
          }
        }
      }),
    );

    this.deckFlagstone = new THREE.MeshStandardMaterial({
      name: 'mack_mat_deck_flagstone',
      map: deckMaps.map,
      normalMap: deckMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: deckMaps.roughnessMap,
      roughness: 0.85,
      metalness: 0.02,
    });

    // 3. Restrained dressed lime-sandstone column shafts (smooth weathered finish)
    const colMaps = track(
      createProceduralTextureSet(size, anisotropy, 1.35, (px, h, r) => {
        for (let y = 0; y < size; y++) {
          const v = y / size;
          const drum = Math.floor(v * 5);
          const df = v * 5 - drum;
          const seam = df < 0.02 ? 1 : 0;
          for (let x = 0; x < size; x++) {
            const u = x / size;
            const grain = fbmTileable(u, v, 9, 103);
            const streak = fbmTileable(u * 2, v * 0.5, 5, 113);
            const drumTint = 0.95 + hash2D(0, drum, 8, 127) * 0.07;
            const dust = Math.max(0, 1 - v * 2.2) * 0.06;
            const idx = (y * size + x) * 4;
            const base = (0.94 + (grain - 0.5) * 0.1 - (streak > 0.65 ? 0.04 : 0) - dust) * drumTint;
            px[idx] = Math.round((seam ? 155 : 210) * base);
            px[idx + 1] = Math.round((seam ? 142 : 191) * base);
            px[idx + 2] = Math.round((seam ? 120 : 156) * base);
            px[idx + 3] = 255;
            const p = y * size + x;
            h[p] = seam ? 0.35 : 0.72 + grain * 0.14;
            r[p] = seam ? 0.92 : 0.76 + grain * 0.14;
          }
        }
      }),
    );

    this.columnStone = new THREE.MeshStandardMaterial({
      name: 'mack_mat_column_stone',
      map: colMaps.map,
      normalMap: colMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: colMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
    });

    // 4. Slightly deeper dressed buff-ochre coping/balustrade/entablature stone
    const trimMaps = track(
      createProceduralTextureSet(size, anisotropy, 1.5, (px, h, r) => {
        for (let y = 0; y < size; y++) {
          const v = y / size;
          for (let x = 0; x < size; x++) {
            const u = x / size;
            const grain = fbmTileable(u, v, 10, 139);
            const weather = fbmTileable(u, v, 4, 151);
            const shade = 0.92 + (grain - 0.5) * 0.1 - (weather > 0.66 ? 0.06 : 0);
            const idx = (y * size + x) * 4;
            px[idx] = Math.round(190 * shade);
            px[idx + 1] = Math.round(166 * shade);
            px[idx + 2] = Math.round(130 * shade);
            px[idx + 3] = 255;
            const p = y * size + x;
            h[p] = 0.65 + grain * 0.22;
            r[p] = 0.78 + grain * 0.14;
          }
        }
      }),
    );

    this.trimStone = new THREE.MeshStandardMaterial({
      name: 'mack_mat_trim_stone',
      map: trimMaps.map,
      normalMap: trimMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: trimMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
    });

    // 5. Dark oiled teak structural rafters, purlins & fascia board
    const timberMaps = track(
      createProceduralTextureSet(size, anisotropy, 1.8, (px, h, r) => {
        for (let y = 0; y < size; y++) {
          const v = y / size;
          for (let x = 0; x < size; x++) {
            const u = x / size;
            const streak = fbmTileable(u * 0.5, v * 3.0, 6, 173);
            const fine = tileableNoise(u, v * 4, 16, 191);
            const grain = streak * 0.7 + fine * 0.3;
            const idx = (y * size + x) * 4;
            px[idx] = Math.round(78 + grain * 30);
            px[idx + 1] = Math.round(50 + grain * 22);
            px[idx + 2] = Math.round(33 + grain * 14);
            px[idx + 3] = 255;
            const p = y * size + x;
            h[p] = 0.4 + grain * 0.45;
            r[p] = 0.62 + (1 - grain) * 0.2;
          }
        }
      }),
    );

    this.timberStructure = new THREE.MeshStandardMaterial({
      name: 'mack_mat_timber_structure',
      map: timberMaps.map,
      normalMap: timberMaps.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: timberMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
    });

    // 6. Lighter planked timber soffit boarding (visible looking up under eaves)
    const soffitMaps = track(
      createProceduralTextureSet(size, anisotropy, 1.9, (px, h, r) => {
        for (let y = 0; y < size; y++) {
          const v = y / size;
          const plank = Math.floor(v * 8);
          const pf = v * 8 - plank;
          const groove = pf < 0.055 || pf > 0.945 ? 1 : 0;
          const pTone = 0.9 + hash2D(0, plank, 16, 211) * 0.14;
          for (let x = 0; x < size; x++) {
            const u = x / size;
            const grain = fbmTileable(u * 0.6, v * 2.5, 6, 227);
            const idx = (y * size + x) * 4;
            px[idx] = groove ? 42 : Math.round((106 + grain * 28) * pTone);
            px[idx + 1] = groove ? 28 : Math.round((73 + grain * 20) * pTone);
            px[idx + 2] = groove ? 18 : Math.round((48 + grain * 14) * pTone);
            px[idx + 3] = 255;
            const p = y * size + x;
            h[p] = groove ? 0.12 : 0.65 + grain * 0.2;
            r[p] = groove ? 0.92 : 0.68 + grain * 0.16;
          }
        }
      }),
    );

    this.timberSoffit = new THREE.MeshStandardMaterial({
      name: 'mack_mat_timber_soffit',
      map: soffitMaps.map,
      normalMap: soffitMaps.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: soffitMaps.roughnessMap,
      roughness: 0.82,
      metalness: 0.03,
    });

    // 7. Muted weathered terracotta ribbed roof tile
    const roofMaps = track(
      createProceduralTextureSet(size, anisotropy, 2.8, (px, h, r) => {
        for (let y = 0; y < size; y++) {
          const v = y / size;
          const course = Math.floor(v * 10);
          const cf = v * 10 - course;
          const overlapShadow = cf < 0.12 ? 0.72 + (cf / 0.12) * 0.28 : 1.0;
          for (let x = 0; x < size; x++) {
            const u = x / size;
            const ribWave = Math.sin(u * Math.PI * 2 * 14) * 0.5 + 0.5;
            const tileVar = 0.9 + hash2D(Math.floor(u * 14), course, 16, 251) * 0.18;
            const moss = fbmTileable(u, v, 5, 269);
            const grime = moss > 0.72 ? (moss - 0.72) * 0.7 : 0;
            const shade = (0.84 + ribWave * 0.22) * overlapShadow * tileVar * (1 - grime * 0.55);
            const idx = (y * size + x) * 4;
            px[idx] = Math.max(0, Math.min(255, Math.round(148 * shade)));
            px[idx + 1] = Math.max(0, Math.min(255, Math.round(74 * shade + grime * 14)));
            px[idx + 2] = Math.max(0, Math.min(255, Math.round(54 * shade)));
            px[idx + 3] = 255;
            const p = y * size + x;
            h[p] = (0.28 + ribWave * 0.62) * (cf < 0.1 ? 0.55 : 1.0);
            r[p] = 0.74 + (1 - ribWave) * 0.16 + grime * 0.12;
          }
        }
      }),
    );

    this.roofTerracotta = new THREE.MeshStandardMaterial({
      name: 'mack_mat_roof_terracotta',
      map: roofMaps.map,
      normalMap: roofMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: roofMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
    });

    // 8. Slightly darker terracotta hip ridge caps
    this.roofRidgeTile = new THREE.MeshStandardMaterial({
      name: 'mack_mat_roof_ridge_tile',
      color: 0x7c3e2f,
      roughness: 0.84,
      metalness: 0.03,
    });

    // 9. Restrained weathered dark bronze apex cap (plain civic metalwork)
    this.weatheredBronze = new THREE.MeshStandardMaterial({
      name: 'mack_mat_weathered_bronze',
      color: 0x4b4a3f,
      roughness: 0.44,
      metalness: 0.76,
    });
  }

  public getAllMaterials(): THREE.Material[] {
    return [
      this.plinthStone,
      this.deckFlagstone,
      this.columnStone,
      this.trimStone,
      this.timberStructure,
      this.timberSoffit,
      this.roofTerracotta,
      this.roofRidgeTile,
      this.weatheredBronze,
    ];
  }

  public dispose(): void {
    for (const tex of this.textures) tex.dispose();
    for (const mat of this.getAllMaterials()) mat.dispose();
  }
}
