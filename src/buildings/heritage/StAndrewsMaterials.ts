import * as THREE from 'three';

/**
 * Dedicated physically based material bundle for St. Andrew's Scottish Kirk (SA-03+).
 *
 * Uses zero-DOM DataTexture synthesis so every map works identically in browser WebGL
 * and headless Node.js test environments, with zero mutations to shared HeritageMaterials
 * used by St. Patrick's Cathedral, Empress Market, or other Saddar landmarks.
 */
export interface StAndrewsMaterialBundle {
  /** Warm golden-buff Karachi Gizri sandstone ashlar for primary walls & gables. */
  ashlarStone: THREE.MeshStandardMaterial;
  /** Finer dressed buff sandstone for quoins, copings, jambs, sills, piers, and gablets. */
  ashlarCarved: THREE.MeshStandardMaterial;
  /** Weathered pale warm-grey limestone lower base plinth (matching contemporary photos). */
  plinthStone: THREE.MeshStandardMaterial;
  /** Dusty weathered clay-terracotta pitched roof tiles (matching side-elevation photo). */
  terracottaRoof: THREE.MeshStandardMaterial;
  /** Non-emissive recessed architectural daylight glazing placeholder (detailed glass in SA-06+). */
  mutedGlazing: THREE.MeshPhysicalMaterial;
  /** Deep recessed shadow backing for window reveals and soffits. */
  interiorShadow: THREE.MeshStandardMaterial;
  /** Weathered dark zinc/lead flashing, gutters, and ridge trim. */
  metalFlashings: THREE.MeshStandardMaterial;
  /** Finely dressed carved Gizri sandstone dedicated to the 18-ft south rose window tracery & boss (SA-04). */
  roseCarvedStone: THREE.MeshStandardMaterial;
  /** Translucent smoky slate-blue leaded daylight glass for the 16 main rose-window wedge lights (SA-04). */
  roseMainGlass: THREE.MeshPhysicalMaterial;
  /** Subtle muted cobalt tint for outer rose-window petal pockets (SA-04, photo-grounded). */
  roseBorderCobalt: THREE.MeshPhysicalMaterial;
  /** Subtle muted emerald-teal tint for outer rose-window petal pockets (SA-04, photo-grounded). */
  roseBorderEmerald: THREE.MeshPhysicalMaterial;
  /** Subtle muted warm-amber tint for outer rose-window petal pockets (SA-04, photo-grounded). */
  roseBorderAmber: THREE.MeshPhysicalMaterial;
  /** Dark weathered pewter-lead glazing cames and tie-bars (SA-04). */
  leadCameMetal: THREE.MeshStandardMaterial;
  /** Weathered matte dusty bronze-brown standing-seam sheet roof for the octagonal porch (SA-05). */
  porchRoofMetal: THREE.MeshStandardMaterial;
  /** Restrained dark seasoned teak/oak entrance doors sheltered inside the porch (SA-05). */
  porchTimberDoor: THREE.MeshStandardMaterial;
  /** Weathered dark bronze for the recessed functioning bell inside the belfry (SA-06). */
  towerBellBronze: THREE.MeshStandardMaterial;
  /** Weathered dark teak timber for belfry, oculus, and lucarne louver slats (SA-06). */
  towerLouverTimber: THREE.MeshStandardMaterial;
  /** Pale warm-cream/grey veined marble floor tiles with subtle grout grid (SA-09). */
  interiorFloorMarble: THREE.MeshStandardMaterial;
  /** Restrained deep burgundy woven runner carpet along central aisle & sanctuary steps (SA-09). */
  interiorCarpetBurgundy: THREE.MeshStandardMaterial;
  /** Dark reddish-brown seasoned tongue-and-groove timber roof boarding (SA-09). */
  interiorRoofTimber: THREE.MeshStandardMaterial;
  /** Rich dark carved teak/mahogany timber for hammerbeam trusses, pews, reredos, pulpit, organ & rail (SA-09). */
  interiorDarkTimber: THREE.MeshStandardMaterial;
  /** Pale warm-grey marble cladding for lower arcade pier plinth bases matching interior photos (SA-09). */
  interiorPierMarble: THREE.MeshStandardMaterial;
  /** Plain warm ivory woven linen draping the communion table (SA-09). */
  interiorAltarLinen: THREE.MeshStandardMaterial;
  /** Brushed tin/silver metallic alloy for exposed sanctuary pipe organ ranks (SA-09). */
  interiorOrganPipe: THREE.MeshStandardMaterial;
  /** Subtle aged brass trim for unornamented altar cross and interior hardware (SA-09). */
  interiorBrassTrim: THREE.MeshStandardMaterial;
  /** Soft daylight-lit multi-pane interior glazing strictly recessed inside clerestory & aisle windows (SA-09). */
  interiorClerestoryGlass: THREE.MeshStandardMaterial;
  /** Restrained Victorian geometric stained-glass interior layer behind NNW five-light window tracery (SA-09). */
  interiorSanctuaryGlass: THREE.MeshStandardMaterial;
  /** Soft interior-only rose daylight glass tint (SA-09). */
  interiorRoseDaylightGlass: THREE.MeshStandardMaterial;
  /** All created materials for clean disposal. */
  allMaterials: THREE.Material[];
  /** All created textures for clean disposal. */
  allTextures: THREE.Texture[];
  dispose: () => void;
}

function hash2D(x: number, y: number, period: number, seed: number): number {
  const wx = ((x % period) + period) % period;
  const wy = ((y % period) + period) % period;
  let h = (wx * 374761393 + wy * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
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
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function buildNormalDataTexture(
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
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      data[idx] = clampByte((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = clampByte((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildLinearScalarTexture(
  values: Float32Array,
  size: number,
  anisotropy: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const b = clampByte(values[i] * 255);
    const idx = i * 4;
    data[idx] = b;
    data[idx + 1] = b;
    data[idx + 2] = b;
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createAshlarDataPbr(options: {
  baseRgb: [number, number, number];
  mortarRgb: [number, number, number];
  courses: number;
  cols: number;
  jointWidth: number;
  blockVariation: number;
  weatherStreaks: number;
  normalStrength: number;
  baseRoughness: number;
  seed: number;
  size: number;
  anisotropy: number;
  variableBlockLengths?: boolean;
  basalDarkening?: number;
}): { map: THREE.DataTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } {
  const {
    size,
    courses,
    cols,
    jointWidth,
    blockVariation,
    weatherStreaks,
    normalStrength,
    baseRoughness,
    seed,
    anisotropy,
    variableBlockLengths = false,
    basalDarkening = 0,
  } = options;
  const [br, bg, bb] = options.baseRgb;
  const [mr, mg, mb] = options.mortarRgb;
  const albedo = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  // Precompute deterministic row-specific block widths & offsets for natural varied ashlar coursing
  const rowSplits: number[][] = [];
  const rowHeights: number[] = [];
  let rowHeightSum = 0;
  for (let r = 0; r < courses; r++) {
    const rh = variableBlockLengths ? 0.94 + hash2D(r, 3, courses, seed + 17) * 0.12 : 1.0;
    rowHeights.push(rh);
    rowHeightSum += rh;
    const weights: number[] = [];
    let wSum = 0;
    for (let c = 0; c < cols; c++) {
      const w = variableBlockLengths ? 0.72 + hash2D(c, r, Math.max(cols, courses), seed + 29) * 0.62 : 1.0;
      weights.push(w);
      wSum += w;
    }
    const shift = variableBlockLengths
      ? (r % 2 === 1 ? 0.45 : 0.0) + (hash2D(r, 7, courses, seed + 41) - 0.5) * 0.18
      : r % 2 === 1
        ? 0.5 / cols
        : 0;
    const splits: number[] = [];
    let acc = shift;
    for (let c = 0; c < cols; c++) {
      splits.push(((acc % 1) + 1) % 1);
      acc += weights[c] / wSum;
    }
    splits.sort((a, b) => a - b);
    rowSplits.push(splits);
  }
  const rowBounds: number[] = [0];
  let rAcc = 0;
  for (let r = 0; r < courses; r++) {
    rAcc += rowHeights[r] / rowHeightSum;
    rowBounds.push(rAcc);
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    let wRow = 0;
    while (wRow < courses - 1 && v >= rowBounds[wRow + 1]) wRow++;
    const r0 = rowBounds[wRow];
    const r1 = rowBounds[wRow + 1];
    const localV = (v - r0) / Math.max(1e-5, r1 - r0);
    const splits = rowSplits[wRow];
    const courseTone = (hash2D(wRow, 1, courses, seed + 7) - 0.5) * (blockVariation * 0.45);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      let wCol = 0;
      let minSplitDist = 1;
      for (let s = 0; s < cols; s++) {
        const sp = splits[s];
        const nextSp = s + 1 < cols ? splits[s + 1] : splits[0] + 1;
        const testU = u < splits[0] ? u + 1 : u;
        if (testU >= sp && testU < nextSp) wCol = s;
        const dRaw = Math.abs(u - sp);
        const dWrap = Math.min(dRaw, 1 - dRaw);
        if (dWrap < minSplitDist) minSplitDist = dWrap;
      }

      const edgeU = minSplitDist * cols;
      const edgeV = Math.min(localV, 1 - localV);
      const edgeDist = Math.min(edgeU, edgeV);
      const isMortar = edgeDist < jointWidth;

      const blockVar = (hash2D(wCol, wRow, Math.max(cols, courses), seed) - 0.5) * blockVariation;
      const warmVar = (hash2D(wCol + 5, wRow + 11, Math.max(cols, courses), seed + 31) - 0.5) * 9;
      const macroGrain = (tileableValueNoise(u, v, 8, seed + 13) - 0.5) * 13;
      const sedBanding = Math.sin((v * 24 + tileableValueNoise(u, v, 6, seed + 59) * 1.45) * Math.PI * 2) * 3.0;
      const fineGrain = (tileableValueNoise(u, v, 36, seed + 47) - 0.5) * 9.5;
      const microPit = (hash2D(x, y, size, seed + 83) - 0.5) * 5.5;
      const streak = (tileableValueNoise(u * 2, v * 0.5, 10, seed + 107) - 0.54) * weatherStreaks;
      const dustBand = (tileableValueNoise(u, v, 4, seed + 149) - 0.5) * (weatherStreaks * 0.4);
      const upperShadow = localV > 0.84 ? -((localV - 0.84) / 0.16) * 5.2 : 0;
      const baseWash = basalDarkening > 0 ? -(Math.max(0, 1 - v * 1.65) ** 1.4) * basalDarkening : 0;

      const bevel = Math.min(1, edgeDist / (jointWidth * 2.5));
      const idx = (y * size + x) * 4;
      const pIdx = y * size + x;

      if (isMortar) {
        height[pIdx] = 0.18 + Math.min(1, edgeDist / Math.max(1e-4, jointWidth)) * 0.24;
        rough[pIdx] = 0.96;
        albedo[idx] = clampByte(mr + fineGrain * 0.45 + baseWash * 0.55);
        albedo[idx + 1] = clampByte(mg + fineGrain * 0.42 + baseWash * 0.52);
        albedo[idx + 2] = clampByte(mb + fineGrain * 0.40 + baseWash * 0.48);
      } else {
        const edgeWear = (1 - bevel) * 5.5;
        const delta =
          blockVar +
          courseTone +
          macroGrain +
          sedBanding +
          fineGrain +
          microPit +
          streak +
          dustBand +
          edgeWear +
          upperShadow +
          baseWash;
        height[pIdx] = 0.65 + bevel * 0.18 + (fineGrain + sedBanding) * 0.013;
        rough[pIdx] = Math.min(
          0.97,
          Math.max(
            0.78,
            baseRoughness +
              (0.5 - tileableValueNoise(u, v, 16, seed + 91)) * 0.11 +
              (localV > 0.85 ? 0.025 : 0),
          ),
        );
        albedo[idx] = clampByte(br + delta + warmVar * 0.65);
        albedo[idx + 1] = clampByte(bg + delta * 0.94 + warmVar * 0.25);
        albedo[idx + 2] = clampByte(bb + delta * 0.86 - warmVar * 0.52);
      }
      albedo[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  return {
    map,
    normalMap: buildNormalDataTexture(height, size, normalStrength, anisotropy),
    roughnessMap: buildLinearScalarTexture(rough, size, anisotropy),
  };
}

function createTerracottaRoofDataPbr(options: {
  size: number;
  rows: number;
  cols: number;
  seed: number;
  anisotropy: number;
}): { map: THREE.DataTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } {
  const { size, rows, cols, seed, anisotropy } = options;
  const albedo = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  // Calibrated to dusty weathered clay-terracotta observed in contemporary ENE side-elevation photo
  const baseR = 138;
  const baseG = 93;
  const baseB = 76;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowF = v * rows;
    const row = Math.floor(rowF);
    const lv = rowF - row;
    const wRow = ((row % rows) + rows) % rows;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const colF = u * cols;
      const col = Math.floor(colF);
      const lu = colF - col;
      const wCol = ((col % cols) + cols) % cols;

      // Overlapping ribbed Mangalore-style profile
      const ribWave = Math.sin(lu * Math.PI * 2);
      const ridgeProfile = ribWave * 0.5 + 0.5;
      const lapShadow = lv < 0.14 ? 0.58 + (lv / 0.14) * 0.42 : 1.0;
      const tileVar = (hash2D(wCol, wRow, Math.max(cols, rows), seed) - 0.5) * 20;
      const sunFade = (tileableValueNoise(u, v, 5, seed + 17) - 0.5) * 16;
      const dustWash = (tileableValueNoise(u, v, 14, seed + 43) - 0.45) * 14;
      const grain = (hash2D(x, y, size, seed + 73) - 0.5) * 6;

      const idx = (y * size + x) * 4;
      const pIdx = y * size + x;
      height[pIdx] = 0.25 + ridgeProfile * 0.42 + lv * 0.28;
      rough[pIdx] = Math.min(0.96, Math.max(0.79, 0.87 + (0.5 - ridgeProfile) * 0.06 + (hash2D(wCol + 3, wRow, Math.max(cols, rows), seed + 61) - 0.5) * 0.08));

      const r = (baseR + tileVar + sunFade + dustWash * 0.85 + grain) * lapShadow;
      const g = (baseG + tileVar * 0.78 + sunFade * 0.88 + dustWash * 0.92 + grain) * lapShadow;
      const b = (baseB + tileVar * 0.65 + sunFade * 0.76 + dustWash * 0.95 + grain) * lapShadow;

      albedo[idx] = clampByte(r);
      albedo[idx + 1] = clampByte(g);
      albedo[idx + 2] = clampByte(b);
      albedo[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  return {
    map,
    normalMap: buildNormalDataTexture(height, size, 2.8, anisotropy),
    roughnessMap: buildLinearScalarTexture(rough, size, anisotropy),
  };
}

export function buildStAndrewsMaterials(): StAndrewsMaterialBundle {
  const anisotropy = 8;
  const ashlarMaps = createAshlarDataPbr({
    baseRgb: [181, 156, 121], // Warm golden-buff Gizri sandstone matching contemporary photos
    mortarRgb: [143, 126, 98],
    courses: 14,
    cols: 6,
    jointWidth: 0.036,
    blockVariation: 16,
    weatherStreaks: 18,
    normalStrength: 2.45,
    baseRoughness: 0.89,
    seed: 1868,
    size: 512,
    anisotropy,
    variableBlockLengths: true,
  });

  const carvedMaps = createAshlarDataPbr({
    baseRgb: [191, 168, 132], // Slightly brighter finely dressed ashlar for surrounds/buttress caps
    mortarRgb: [152, 136, 108],
    courses: 8,
    cols: 4,
    jointWidth: 0.024,
    blockVariation: 10,
    weatherStreaks: 10,
    normalStrength: 1.9,
    baseRoughness: 0.85,
    seed: 1869,
    size: 512,
    anisotropy,
    variableBlockLengths: true,
  });

  const plinthMaps = createAshlarDataPbr({
    baseRgb: [170, 161, 146], // Weathered pale warm-grey limestone lower base cladding
    mortarRgb: [130, 124, 112],
    courses: 5,
    cols: 4,
    jointWidth: 0.028,
    blockVariation: 12,
    weatherStreaks: 16,
    normalStrength: 1.95,
    baseRoughness: 0.91,
    seed: 1871,
    size: 256,
    anisotropy,
    variableBlockLengths: true,
    basalDarkening: 12,
  });

  const roofMaps = createTerracottaRoofDataPbr({
    size: 256,
    rows: 10,
    cols: 14,
    seed: 1988,
    anisotropy,
  });

  const ashlarStone = new THREE.MeshStandardMaterial({
    name: 'st_andrews_gizri_ashlar',
    color: 0xffffff,
    map: ashlarMaps.map,
    normalMap: ashlarMaps.normalMap,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap: ashlarMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
  });

  const ashlarCarved = new THREE.MeshStandardMaterial({
    name: 'st_andrews_carved_sandstone',
    color: 0xffffff,
    map: carvedMaps.map,
    normalMap: carvedMaps.normalMap,
    normalScale: new THREE.Vector2(0.68, 0.68),
    roughnessMap: carvedMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
  });

  const plinthStone = new THREE.MeshStandardMaterial({
    name: 'st_andrews_plinth_limestone',
    color: 0xffffff,
    map: plinthMaps.map,
    normalMap: plinthMaps.normalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: plinthMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
  });

  const terracottaRoof = new THREE.MeshStandardMaterial({
    name: 'st_andrews_terracotta_roof',
    color: 0xffffff,
    map: roofMaps.map,
    normalMap: roofMaps.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: roofMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.03,
  });

  // Temporary architectural glazing placeholder (detailed rose & 5-light stained glass deferred to SA-06+)
  const mutedGlazing = new THREE.MeshPhysicalMaterial({
    name: 'st_andrews_muted_glazing',
    color: 0x203039,
    roughness: 0.22,
    metalness: 0.14,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
    reflectivity: 0.65,
    emissive: 0x070c10,
    emissiveIntensity: 0.03,
  });

  const interiorShadow = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_shadow',
    color: 0x3b3024,
    roughness: 0.94,
    metalness: 0.01,
  });

  const metalFlashings = new THREE.MeshStandardMaterial({
    name: 'st_andrews_metal_flashings',
    color: 0x4b423a,
    roughness: 0.56,
    metalness: 0.62,
  });

  // --- SA-04: Dedicated 18-ft southern rose window materials ---
  const roseCarvedMaps = createAshlarDataPbr({
    baseRgb: [194, 171, 134], // Matches warm golden-buff Gizri sandstone with finer dressed carving
    mortarRgb: [164, 146, 115],
    courses: 4,
    cols: 3,
    jointWidth: 0.012,
    blockVariation: 8,
    weatherStreaks: 12,
    normalStrength: 1.45,
    baseRoughness: 0.82,
    seed: 18684,
    size: 128,
    anisotropy,
  });

  // Subtle smoky slate-blue leaded glass texture (no invented religious imagery, realistic variation)
  const glassSize = 128;
  const glassAlbedo = new Uint8Array(glassSize * glassSize * 4);
  const glassRough = new Float32Array(glassSize * glassSize);
  for (let y = 0; y < glassSize; y++) {
    const v = y / glassSize;
    for (let x = 0; x < glassSize; x++) {
      const u = x / glassSize;
      const wave = (tileableValueNoise(u, v, 6, 401) - 0.5) * 18;
      const ripple = (tileableValueNoise(u, v, 18, 409) - 0.5) * 10;
      const gridU = Math.min((u * 4) % 1, 1 - ((u * 4) % 1));
      const gridV = Math.min((v * 4) % 1, 1 - ((v * 4) % 1));
      const isLead = Math.min(gridU, gridV) < 0.025;
      const idx = (y * glassSize + x) * 4;
      const pIdx = y * glassSize + x;
      if (isLead) {
        glassAlbedo[idx] = 44;
        glassAlbedo[idx + 1] = 48;
        glassAlbedo[idx + 2] = 52;
        glassRough[pIdx] = 0.62;
      } else {
        glassAlbedo[idx] = clampByte(66 + wave * 0.7 + ripple * 0.5);
        glassAlbedo[idx + 1] = clampByte(84 + wave * 0.8 + ripple * 0.6);
        glassAlbedo[idx + 2] = clampByte(96 + wave * 0.9 + ripple * 0.65);
        glassRough[pIdx] = Math.min(0.24, Math.max(0.10, 0.15 + (tileableValueNoise(u, v, 12, 419) - 0.5) * 0.08));
      }
      glassAlbedo[idx + 3] = 255;
    }
  }
  const roseGlassMap = new THREE.DataTexture(glassAlbedo, glassSize, glassSize, THREE.RGBAFormat);
  roseGlassMap.colorSpace = THREE.SRGBColorSpace;
  roseGlassMap.wrapS = THREE.RepeatWrapping;
  roseGlassMap.wrapT = THREE.RepeatWrapping;
  roseGlassMap.magFilter = THREE.LinearFilter;
  roseGlassMap.minFilter = THREE.LinearMipmapLinearFilter;
  roseGlassMap.generateMipmaps = true;
  roseGlassMap.anisotropy = anisotropy;
  roseGlassMap.needsUpdate = true;
  const roseGlassRoughMap = buildLinearScalarTexture(glassRough, glassSize, anisotropy);

  const roseCarvedStone = new THREE.MeshStandardMaterial({
    name: 'st_andrews_rose_carved_stone',
    color: 0xffffff,
    map: roseCarvedMaps.map,
    normalMap: roseCarvedMaps.normalMap,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughnessMap: roseCarvedMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
  });

  const roseMainGlass = new THREE.MeshPhysicalMaterial({
    name: 'st_andrews_rose_main_glass',
    color: 0xffffff,
    map: roseGlassMap,
    roughnessMap: roseGlassRoughMap,
    roughness: 1.0,
    metalness: 0.08,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    reflectivity: 0.78,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    emissive: 0x101c24,
    emissiveIntensity: 0.16,
  });

  const mkBorderGlass = (name: string, hex: number, emissiveHex: number) =>
    new THREE.MeshPhysicalMaterial({
      name,
      color: hex,
      roughness: 0.16,
      metalness: 0.06,
      clearcoat: 0.8,
      clearcoatRoughness: 0.16,
      reflectivity: 0.74,
      transparent: true,
      opacity: 0.74,
      side: THREE.DoubleSide,
      emissive: emissiveHex,
      emissiveIntensity: 0.14,
    });

  // Restrained, photo-grounded muted border jewel glass hints around perimeter petals
  const roseBorderCobalt = mkBorderGlass('st_andrews_rose_border_cobalt', 0x264b78, 0x0a1728);
  const roseBorderEmerald = mkBorderGlass('st_andrews_rose_border_emerald', 0x245a4f, 0x0a1d19);
  const roseBorderAmber = mkBorderGlass('st_andrews_rose_border_amber', 0x7c5c2e, 0x24190a);

  const leadCameMetal = new THREE.MeshStandardMaterial({
    name: 'st_andrews_lead_came_metal',
    color: 0x34383b,
    roughness: 0.58,
    metalness: 0.68,
  });

  // --- SA-05: Dedicated octagonal entrance porch roof & restrained entrance door materials ---
  const porchRoofSize = 128;
  const porchRoofAlbedo = new Uint8Array(porchRoofSize * porchRoofSize * 4);
  const porchRoofHeight = new Float32Array(porchRoofSize * porchRoofSize);
  const porchRoofRough = new Float32Array(porchRoofSize * porchRoofSize);
  for (let y = 0; y < porchRoofSize; y++) {
    const v = y / porchRoofSize;
    for (let x = 0; x < porchRoofSize; x++) {
      const u = x / porchRoofSize;
      // Subtle vertical standing-seam panel joints & horizontal lap lines
      const seamU = Math.min((u * 4) % 1, 1 - ((u * 4) % 1));
      const isSeam = seamU < 0.03;
      const lapV = v % 0.5;
      const isLap = lapV < 0.02;
      const dust = (tileableValueNoise(u, v, 7, 503) - 0.5) * 14;
      const streak = (tileableValueNoise(u * 2, v * 0.5, 9, 509) - 0.5) * 12;
      const micro = (hash2D(x, y, porchRoofSize, 521) - 0.5) * 5;
      const shade = isSeam ? 0.78 : isLap ? 0.86 : 1.0;
      const idx = (y * porchRoofSize + x) * 4;
      const pIdx = y * porchRoofSize + x;
      // Dusty matte brownish-bronze/terracotta metal patina observed in contemporary photo
      porchRoofAlbedo[idx] = clampByte((124 + dust + streak + micro) * shade);
      porchRoofAlbedo[idx + 1] = clampByte((100 + dust * 0.9 + streak * 0.88 + micro) * shade);
      porchRoofAlbedo[idx + 2] = clampByte((89 + dust * 0.85 + streak * 0.86 + micro) * shade);
      porchRoofAlbedo[idx + 3] = 255;
      porchRoofHeight[pIdx] = isSeam ? 0.92 : isLap ? 0.34 : 0.55 + (dust / 120);
      porchRoofRough[pIdx] = Math.min(0.84, Math.max(0.58, 0.70 + (tileableValueNoise(u, v, 10, 523) - 0.5) * 0.14));
    }
  }
  const porchRoofMap = new THREE.DataTexture(porchRoofAlbedo, porchRoofSize, porchRoofSize, THREE.RGBAFormat);
  porchRoofMap.colorSpace = THREE.SRGBColorSpace;
  porchRoofMap.wrapS = THREE.RepeatWrapping;
  porchRoofMap.wrapT = THREE.RepeatWrapping;
  porchRoofMap.magFilter = THREE.LinearFilter;
  porchRoofMap.minFilter = THREE.LinearMipmapLinearFilter;
  porchRoofMap.generateMipmaps = true;
  porchRoofMap.anisotropy = anisotropy;
  porchRoofMap.needsUpdate = true;
  const porchRoofNormalMap = buildNormalDataTexture(porchRoofHeight, porchRoofSize, 1.35, anisotropy);
  const porchRoofRoughMap = buildLinearScalarTexture(porchRoofRough, porchRoofSize, anisotropy);

  const porchRoofMetal = new THREE.MeshStandardMaterial({
    name: 'st_andrews_porch_roof_metal',
    color: 0xffffff,
    map: porchRoofMap,
    normalMap: porchRoofNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: porchRoofRoughMap,
    roughness: 1.0,
    metalness: 0.28,
  });

  const doorSize = 128;
  const doorAlbedo = new Uint8Array(doorSize * doorSize * 4);
  const doorRough = new Float32Array(doorSize * doorSize);
  for (let y = 0; y < doorSize; y++) {
    const v = y / doorSize;
    for (let x = 0; x < doorSize; x++) {
      const u = x / doorSize;
      const plankEdge = Math.min((u * 6) % 1, 1 - ((u * 6) % 1));
      const isGroove = plankEdge < 0.035;
      const grain = (tileableValueNoise(u * 3, v * 0.35, 16, 601) - 0.5) * 16;
      const tone = (hash2D(Math.floor(u * 6), 0, 8, 607) - 0.5) * 10;
      const dark = isGroove ? 0.62 : 1.0;
      const idx = (y * doorSize + x) * 4;
      const pIdx = y * doorSize + x;
      doorAlbedo[idx] = clampByte((74 + grain + tone) * dark);
      doorAlbedo[idx + 1] = clampByte((52 + grain * 0.78 + tone * 0.75) * dark);
      doorAlbedo[idx + 2] = clampByte((38 + grain * 0.62 + tone * 0.6) * dark);
      doorAlbedo[idx + 3] = 255;
      doorRough[pIdx] = Math.min(0.92, Math.max(0.74, 0.83 + (tileableValueNoise(u, v, 12, 613) - 0.5) * 0.1));
    }
  }
  const doorMap = new THREE.DataTexture(doorAlbedo, doorSize, doorSize, THREE.RGBAFormat);
  doorMap.colorSpace = THREE.SRGBColorSpace;
  doorMap.wrapS = THREE.RepeatWrapping;
  doorMap.wrapT = THREE.RepeatWrapping;
  doorMap.magFilter = THREE.LinearFilter;
  doorMap.minFilter = THREE.LinearMipmapLinearFilter;
  doorMap.generateMipmaps = true;
  doorMap.anisotropy = anisotropy;
  doorMap.needsUpdate = true;
  const doorRoughMap = buildLinearScalarTexture(doorRough, doorSize, anisotropy);

  const porchTimberDoor = new THREE.MeshStandardMaterial({
    name: 'st_andrews_porch_timber_door',
    color: 0xffffff,
    map: doorMap,
    roughnessMap: doorRoughMap,
    roughness: 1.0,
    metalness: 0.02,
  });

  // --- SA-06: Dedicated tower belfry bell bronze & weathered louver timber ---
  const towerBellBronze = new THREE.MeshStandardMaterial({
    name: 'st_andrews_tower_bell_bronze',
    color: 0x5c4c39,
    roughness: 0.44,
    metalness: 0.78,
  });

  const towerLouverTimber = new THREE.MeshStandardMaterial({
    name: 'st_andrews_tower_louver_timber',
    color: 0x3f2f22,
    roughness: 0.86,
    metalness: 0.03,
  });

  // --- SA-09: Dedicated historically grounded interior materials ---
  // 1. Pale warm-cream/grey veined marble floor tiles with fine grout joints
  const floorSize = 512;
  const floorAlbedo = new Uint8Array(floorSize * floorSize * 4);
  const floorHeight = new Float32Array(floorSize * floorSize);
  const floorRough = new Float32Array(floorSize * floorSize);
  const floorGrid = 4;
  for (let y = 0; y < floorSize; y++) {
    const v = y / floorSize;
    const row = Math.floor(v * floorGrid);
    const lv = (v * floorGrid) % 1;
    for (let x = 0; x < floorSize; x++) {
      const u = x / floorSize;
      const col = Math.floor(u * floorGrid);
      const lu = (u * floorGrid) % 1;
      const edgeU = Math.min(lu, 1 - lu);
      const edgeV = Math.min(lv, 1 - lv);
      const isGrout = Math.min(edgeU, edgeV) < 0.012;
      const tileVar = (hash2D(col, row, floorGrid, 901) - 0.5) * 14;
      const veinSeed = hash2D(col + 3, row + 7, floorGrid, 907) * 6.0;
      const warp = tileableValueNoise(u, v, 8, 911) * 1.6 + tileableValueNoise(u, v, 20, 919) * 0.55;
      const vein = Math.pow(Math.abs(Math.sin((u * 3.0 + v * 2.2 + veinSeed + warp) * Math.PI)), 10);
      const cloud = (tileableValueNoise(u, v, 6, 929) - 0.5) * 14;
      const idx = (y * floorSize + x) * 4;
      const pIdx = y * floorSize + x;
      if (isGrout) {
        floorAlbedo[idx] = 148;
        floorAlbedo[idx + 1] = 142;
        floorAlbedo[idx + 2] = 132;
        floorHeight[pIdx] = 0.25;
        floorRough[pIdx] = 0.88;
      } else {
        const shade = 208 + tileVar + cloud - vein * 28;
        floorAlbedo[idx] = clampByte(shade + 4);
        floorAlbedo[idx + 1] = clampByte(shade + 1);
        floorAlbedo[idx + 2] = clampByte(shade - 6);
        floorHeight[pIdx] = 0.72 + cloud * 0.005;
        floorRough[pIdx] = Math.min(0.62, Math.max(0.36, 0.46 + (0.5 - tileableValueNoise(u, v, 14, 937)) * 0.12 + vein * 0.06));
      }
      floorAlbedo[idx + 3] = 255;
    }
  }
  const floorMap = new THREE.DataTexture(floorAlbedo, floorSize, floorSize, THREE.RGBAFormat);
  floorMap.colorSpace = THREE.SRGBColorSpace;
  floorMap.wrapS = THREE.RepeatWrapping;
  floorMap.wrapT = THREE.RepeatWrapping;
  floorMap.magFilter = THREE.LinearFilter;
  floorMap.minFilter = THREE.LinearMipmapLinearFilter;
  floorMap.generateMipmaps = true;
  floorMap.anisotropy = anisotropy;
  floorMap.needsUpdate = true;
  const floorNormalMap = buildNormalDataTexture(floorHeight, floorSize, 1.35, anisotropy);
  const floorRoughMap = buildLinearScalarTexture(floorRough, floorSize, anisotropy);

  const interiorFloorMarble = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_floor_marble',
    color: 0xffffff,
    map: floorMap,
    normalMap: floorNormalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: floorRoughMap,
    roughness: 1.0,
    metalness: 0.04,
  });

  // 2. Restrained burgundy/maroon woven aisle runner carpet with subtle pale border stripes
  const carpetSize = 256;
  const carpetAlbedo = new Uint8Array(carpetSize * carpetSize * 4);
  const carpetRough = new Float32Array(carpetSize * carpetSize);
  for (let y = 0; y < carpetSize; y++) {
    const v = y / carpetSize;
    for (let x = 0; x < carpetSize; x++) {
      const u = x / carpetSize;
      const edge = Math.min(u, 1 - u);
      const isBorder = (edge > 0.045 && edge < 0.072) || (edge > 0.088 && edge < 0.102);
      const weave = (Math.sin(x * 1.6) * Math.sin(y * 1.6)) * 4.5 + (hash2D(x, y, carpetSize, 941) - 0.5) * 9;
      const mott = (tileableValueNoise(u, v, 8, 947) - 0.5) * 14;
      const idx = (y * carpetSize + x) * 4;
      const pIdx = y * carpetSize + x;
      if (isBorder) {
        carpetAlbedo[idx] = clampByte(138 + weave + mott * 0.5);
        carpetAlbedo[idx + 1] = clampByte(96 + weave * 0.7 + mott * 0.4);
        carpetAlbedo[idx + 2] = clampByte(82 + weave * 0.6 + mott * 0.4);
      } else {
        carpetAlbedo[idx] = clampByte(96 + weave + mott);
        carpetAlbedo[idx + 1] = clampByte(26 + weave * 0.4 + mott * 0.35);
        carpetAlbedo[idx + 2] = clampByte(36 + weave * 0.45 + mott * 0.4);
      }
      carpetAlbedo[idx + 3] = 255;
      carpetRough[pIdx] = Math.min(0.97, Math.max(0.86, 0.92 + (hash2D(x, y, carpetSize, 953) - 0.5) * 0.06));
    }
  }
  const carpetMap = new THREE.DataTexture(carpetAlbedo, carpetSize, carpetSize, THREE.RGBAFormat);
  carpetMap.colorSpace = THREE.SRGBColorSpace;
  carpetMap.wrapS = THREE.ClampToEdgeWrapping;
  carpetMap.wrapT = THREE.RepeatWrapping;
  carpetMap.magFilter = THREE.LinearFilter;
  carpetMap.minFilter = THREE.LinearMipmapLinearFilter;
  carpetMap.generateMipmaps = true;
  carpetMap.anisotropy = anisotropy;
  carpetMap.needsUpdate = true;
  const carpetRoughMap = buildLinearScalarTexture(carpetRough, carpetSize, anisotropy);

  const interiorCarpetBurgundy = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_carpet_burgundy',
    color: 0xffffff,
    map: carpetMap,
    roughnessMap: carpetRoughMap,
    roughness: 1.0,
    metalness: 0.01,
  });

  // 3. Dark reddish-brown seasoned tongue-and-groove timber roof boarding (clearly seen in Photo 1!)
  const roofTimberSize = 512;
  const rtAlbedo = new Uint8Array(roofTimberSize * roofTimberSize * 4);
  const rtHeight = new Float32Array(roofTimberSize * roofTimberSize);
  const rtRough = new Float32Array(roofTimberSize * roofTimberSize);
  const plankCount = 12;
  for (let y = 0; y < roofTimberSize; y++) {
    const v = y / roofTimberSize;
    for (let x = 0; x < roofTimberSize; x++) {
      const u = x / roofTimberSize;
      const pF = u * plankCount;
      const pIdxCol = Math.floor(pF);
      const lp = pF - pIdxCol;
      const groove = Math.min(lp, 1 - lp) < 0.045;
      const plankTone = (hash2D(pIdxCol, 1, plankCount, 967) - 0.5) * 20;
      const grain =
        Math.sin((lp * 6 + tileableValueNoise(u * 2, v * 0.4, 12, 971) * 1.8) * Math.PI * 2) * 5.5 +
        (tileableValueNoise(u * 4, v * 0.3, 18, 977) - 0.5) * 14;
      const shade = groove ? 0.52 : 1.0;
      const idx = (y * roofTimberSize + x) * 4;
      const pIdx = y * roofTimberSize + x;
      // Rich warm dark mahogany-teak matching Photo 1 overhead timber ceiling
      rtAlbedo[idx] = clampByte((94 + plankTone + grain) * shade);
      rtAlbedo[idx + 1] = clampByte((53 + plankTone * 0.62 + grain * 0.58) * shade);
      rtAlbedo[idx + 2] = clampByte((38 + plankTone * 0.46 + grain * 0.45) * shade);
      rtAlbedo[idx + 3] = 255;
      rtHeight[pIdx] = groove ? 0.20 : 0.68 + grain * 0.012;
      rtRough[pIdx] = Math.min(0.84, Math.max(0.60, 0.72 + (tileableValueNoise(u, v, 10, 983) - 0.5) * 0.14));
    }
  }
  const rtMap = new THREE.DataTexture(rtAlbedo, roofTimberSize, roofTimberSize, THREE.RGBAFormat);
  rtMap.colorSpace = THREE.SRGBColorSpace;
  rtMap.wrapS = THREE.RepeatWrapping;
  rtMap.wrapT = THREE.RepeatWrapping;
  rtMap.magFilter = THREE.LinearFilter;
  rtMap.minFilter = THREE.LinearMipmapLinearFilter;
  rtMap.generateMipmaps = true;
  rtMap.anisotropy = anisotropy;
  rtMap.needsUpdate = true;
  const rtNormalMap = buildNormalDataTexture(rtHeight, roofTimberSize, 2.0, anisotropy);
  const rtRoughMap = buildLinearScalarTexture(rtRough, roofTimberSize, anisotropy);

  const interiorRoofTimber = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_roof_timber',
    color: 0xffffff,
    map: rtMap,
    normalMap: rtNormalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: rtRoughMap,
    roughness: 1.0,
    metalness: 0.02,
  });

  // 4. Rich dark carved teak/mahogany timber (trusses, pews, reredos wainscot, pulpit, organ, rail)
  const darkTimberSize = 256;
  const dtAlbedo = new Uint8Array(darkTimberSize * darkTimberSize * 4);
  const dtRough = new Float32Array(darkTimberSize * darkTimberSize);
  for (let y = 0; y < darkTimberSize; y++) {
    const v = y / darkTimberSize;
    for (let x = 0; x < darkTimberSize; x++) {
      const u = x / darkTimberSize;
      const grain =
        Math.sin((u * 14 + tileableValueNoise(u * 2, v * 0.35, 10, 991) * 1.4) * Math.PI * 2) * 5 +
        (tileableValueNoise(u * 3, v * 0.5, 14, 997) - 0.5) * 13;
      const sheen = (tileableValueNoise(u, v, 5, 1009) - 0.5) * 8;
      const idx = (y * darkTimberSize + x) * 4;
      const pIdx = y * darkTimberSize + x;
      dtAlbedo[idx] = clampByte(72 + grain + sheen);
      dtAlbedo[idx + 1] = clampByte(44 + grain * 0.68 + sheen * 0.65);
      dtAlbedo[idx + 2] = clampByte(30 + grain * 0.52 + sheen * 0.5);
      dtAlbedo[idx + 3] = 255;
      dtRough[pIdx] = Math.min(0.78, Math.max(0.50, 0.63 + (tileableValueNoise(u, v, 12, 1013) - 0.5) * 0.14));
    }
  }
  const dtMap = new THREE.DataTexture(dtAlbedo, darkTimberSize, darkTimberSize, THREE.RGBAFormat);
  dtMap.colorSpace = THREE.SRGBColorSpace;
  dtMap.wrapS = THREE.RepeatWrapping;
  dtMap.wrapT = THREE.RepeatWrapping;
  dtMap.magFilter = THREE.LinearFilter;
  dtMap.minFilter = THREE.LinearMipmapLinearFilter;
  dtMap.generateMipmaps = true;
  dtMap.anisotropy = anisotropy;
  dtMap.needsUpdate = true;
  const dtRoughMap = buildLinearScalarTexture(dtRough, darkTimberSize, anisotropy);

  const interiorDarkTimber = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_dark_timber',
    color: 0xffffff,
    map: dtMap,
    roughnessMap: dtRoughMap,
    roughness: 1.0,
    metalness: 0.03,
  });

  // 5. Pale warm-grey marble cladding for lower arcade pier bases & lower sanctuary plinths
  const pierMarbleSize = 256;
  const pmAlbedo = new Uint8Array(pierMarbleSize * pierMarbleSize * 4);
  const pmRough = new Float32Array(pierMarbleSize * pierMarbleSize);
  for (let y = 0; y < pierMarbleSize; y++) {
    const v = y / pierMarbleSize;
    for (let x = 0; x < pierMarbleSize; x++) {
      const u = x / pierMarbleSize;
      const vein = Math.pow(Math.abs(Math.sin((u * 2.5 + v * 1.9 + tileableValueNoise(u, v, 7, 1019) * 1.3) * Math.PI)), 9);
      const cloud = (tileableValueNoise(u, v, 5, 1021) - 0.5) * 12;
      const idx = (y * pierMarbleSize + x) * 4;
      const pIdx = y * pierMarbleSize + x;
      const base = 198 + cloud - vein * 22;
      pmAlbedo[idx] = clampByte(base + 2);
      pmAlbedo[idx + 1] = clampByte(base + 1);
      pmAlbedo[idx + 2] = clampByte(base - 2);
      pmAlbedo[idx + 3] = 255;
      pmRough[pIdx] = Math.min(0.60, Math.max(0.32, 0.44 + vein * 0.08));
    }
  }
  const pmMap = new THREE.DataTexture(pmAlbedo, pierMarbleSize, pierMarbleSize, THREE.RGBAFormat);
  pmMap.colorSpace = THREE.SRGBColorSpace;
  pmMap.wrapS = THREE.RepeatWrapping;
  pmMap.wrapT = THREE.RepeatWrapping;
  pmMap.magFilter = THREE.LinearFilter;
  pmMap.minFilter = THREE.LinearMipmapLinearFilter;
  pmMap.generateMipmaps = true;
  pmMap.anisotropy = anisotropy;
  pmMap.needsUpdate = true;
  const pmRoughMap = buildLinearScalarTexture(pmRough, pierMarbleSize, anisotropy);

  const interiorPierMarble = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_pier_marble',
    color: 0xffffff,
    map: pmMap,
    roughnessMap: pmRoughMap,
    roughness: 1.0,
    metalness: 0.04,
  });

  // 6. Plain white-ivory communion table linen, brushed tin/silver organ pipes, & aged brass cross
  const interiorAltarLinen = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_altar_linen',
    color: 0xebe6dc,
    roughness: 0.88,
    metalness: 0.01,
  });

  const interiorOrganPipe = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_organ_pipe',
    color: 0xc2c6ca,
    roughness: 0.30,
    metalness: 0.82,
  });

  const interiorBrassTrim = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_brass_trim',
    color: 0xb79658,
    roughness: 0.36,
    metalness: 0.78,
  });

  // 7. Restrained interior daylight glazing (never modifies exterior mutedGlazing!)
  const interiorClerestoryGlass = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_clerestory_glass',
    color: 0xe6e9e4,
    roughness: 0.25,
    metalness: 0.05,
    emissive: 0xd8dfd4,
    emissiveIntensity: 0.72,
    side: THREE.FrontSide,
  });

  // 8. Restrained Victorian geometric stained-glass quarry pattern (interior face of NNW 5-light window)
  const sgSize = 512;
  const sgAlbedo = new Uint8Array(sgSize * sgSize * 4);
  for (let y = 0; y < sgSize; y++) {
    const v = y / sgSize;
    for (let x = 0; x < sgSize; x++) {
      const u = x / sgSize;
      // Diagonal diamond-quarry leaded grid + subtle vertical jewel border bands matching Photos 2 & 3
      const d1 = ((u * 8 + v * 14) % 1 + 1) % 1;
      const d2 = ((u * 8 - v * 14) % 1 + 1) % 1;
      const isLead = Math.min(d1, 1 - d1, d2, 1 - d2) < 0.042;
      const cellX = Math.floor(u * 8 + v * 14);
      const cellY = Math.floor(u * 8 - v * 14);
      const isEdge = u < 0.09 || u > 0.91;
      const h = hash2D(cellX, cellY, 32, 1031);
      const vGlow = 0.85 + 0.15 * Math.sin(v * Math.PI);
      const idx = (y * sgSize + x) * 4;
      if (isLead) {
        sgAlbedo[idx] = 56;
        sgAlbedo[idx + 1] = 50;
        sgAlbedo[idx + 2] = 44;
      } else if (isEdge) {
        // Muted ruby/amber/sage border quarries
        if (h < 0.35) {
          sgAlbedo[idx] = clampByte(168 * vGlow);
          sgAlbedo[idx + 1] = clampByte(82 * vGlow);
          sgAlbedo[idx + 2] = clampByte(66 * vGlow);
        } else if (h < 0.7) {
          sgAlbedo[idx] = clampByte(192 * vGlow);
          sgAlbedo[idx + 1] = clampByte(152 * vGlow);
          sgAlbedo[idx + 2] = clampByte(88 * vGlow);
        } else {
          sgAlbedo[idx] = clampByte(104 * vGlow);
          sgAlbedo[idx + 1] = clampByte(138 * vGlow);
          sgAlbedo[idx + 2] = clampByte(118 * vGlow);
        }
      } else {
        // Soft sunlit cream/honey/muted amber-rose geometric glass quarries
        const tone = (h - 0.5) * 34;
        const warmShift = h > 0.72 ? 18 : h < 0.22 ? -14 : 0;
        sgAlbedo[idx] = clampByte((206 + tone + warmShift) * vGlow);
        sgAlbedo[idx + 1] = clampByte((192 + tone * 0.9 + warmShift * 0.4) * vGlow);
        sgAlbedo[idx + 2] = clampByte((158 + tone * 0.8 - warmShift * 0.6) * vGlow);
      }
      sgAlbedo[idx + 3] = 255;
    }
  }
  const sgMap = new THREE.DataTexture(sgAlbedo, sgSize, sgSize, THREE.RGBAFormat);
  sgMap.colorSpace = THREE.SRGBColorSpace;
  sgMap.wrapS = THREE.ClampToEdgeWrapping;
  sgMap.wrapT = THREE.ClampToEdgeWrapping;
  sgMap.magFilter = THREE.LinearFilter;
  sgMap.minFilter = THREE.LinearMipmapLinearFilter;
  sgMap.generateMipmaps = true;
  sgMap.anisotropy = anisotropy;
  sgMap.needsUpdate = true;

  const interiorSanctuaryGlass = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_sanctuary_glass',
    color: 0xffffff,
    map: sgMap,
    roughness: 0.22,
    metalness: 0.04,
    emissive: 0xffffff,
    emissiveMap: sgMap,
    emissiveIntensity: 0.58,
    side: THREE.FrontSide,
  });

  const interiorRoseDaylightGlass = new THREE.MeshStandardMaterial({
    name: 'st_andrews_interior_rose_daylight_glass',
    color: 0x9bb0be,
    roughness: 0.22,
    metalness: 0.06,
    emissive: 0x7e99ab,
    emissiveIntensity: 0.48,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const allMaterials: THREE.Material[] = [
    ashlarStone,
    ashlarCarved,
    plinthStone,
    terracottaRoof,
    mutedGlazing,
    interiorShadow,
    metalFlashings,
    roseCarvedStone,
    roseMainGlass,
    roseBorderCobalt,
    roseBorderEmerald,
    roseBorderAmber,
    leadCameMetal,
    porchRoofMetal,
    porchTimberDoor,
    towerBellBronze,
    towerLouverTimber,
    interiorFloorMarble,
    interiorCarpetBurgundy,
    interiorRoofTimber,
    interiorDarkTimber,
    interiorPierMarble,
    interiorAltarLinen,
    interiorOrganPipe,
    interiorBrassTrim,
    interiorClerestoryGlass,
    interiorSanctuaryGlass,
    interiorRoseDaylightGlass,
  ];
  const allTextures: THREE.Texture[] = [
    ashlarMaps.map,
    ashlarMaps.normalMap,
    ashlarMaps.roughnessMap,
    carvedMaps.map,
    carvedMaps.normalMap,
    carvedMaps.roughnessMap,
    plinthMaps.map,
    plinthMaps.normalMap,
    plinthMaps.roughnessMap,
    roofMaps.map,
    roofMaps.normalMap,
    roofMaps.roughnessMap,
    roseCarvedMaps.map,
    roseCarvedMaps.normalMap,
    roseCarvedMaps.roughnessMap,
    roseGlassMap,
    roseGlassRoughMap,
    porchRoofMap,
    porchRoofNormalMap,
    porchRoofRoughMap,
    doorMap,
    doorRoughMap,
    floorMap,
    floorNormalMap,
    floorRoughMap,
    carpetMap,
    carpetRoughMap,
    rtMap,
    rtNormalMap,
    rtRoughMap,
    dtMap,
    dtRoughMap,
    pmMap,
    pmRoughMap,
    sgMap,
  ];

  return {
    ashlarStone,
    ashlarCarved,
    plinthStone,
    terracottaRoof,
    mutedGlazing,
    interiorShadow,
    metalFlashings,
    roseCarvedStone,
    roseMainGlass,
    roseBorderCobalt,
    roseBorderEmerald,
    roseBorderAmber,
    leadCameMetal,
    porchRoofMetal,
    porchTimberDoor,
    towerBellBronze,
    towerLouverTimber,
    interiorFloorMarble,
    interiorCarpetBurgundy,
    interiorRoofTimber,
    interiorDarkTimber,
    interiorPierMarble,
    interiorAltarLinen,
    interiorOrganPipe,
    interiorBrassTrim,
    interiorClerestoryGlass,
    interiorSanctuaryGlass,
    interiorRoseDaylightGlass,
    allMaterials,
    allTextures,
    dispose: () => {
      for (const tex of allTextures) tex.dispose();
      for (const mat of allMaterials) mat.dispose();
    },
  };
}
