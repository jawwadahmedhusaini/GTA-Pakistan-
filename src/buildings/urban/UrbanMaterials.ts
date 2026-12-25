import * as THREE from 'three';
import {
  applyKarachiSignboardNightGlowShader,
  applyKarachiWeatheringShader,
  applyKarachiWindowParallaxShader,
} from '../../environment/karachiMaterialShaders';

export type UrbanBucketName =
  | 'plinthGranite'
  | 'wallOchreStone'
  | 'wallWarmPlaster'
  | 'wallTerracottaPlaster'
  | 'wallRedBrick'
  | 'wallModernConcrete'
  | 'wallMosqueIvory'
  | 'facadeTrimConcrete'
  | 'facadeAwning'
  | 'rooftopScreed'
  | 'corrugatedRoofTin'
  | 'windowGlazing'
  | 'windowFrameDark'
  | 'balconyRailing'
  | 'shopShutter'
  | 'shopSignboard'
  | 'waterTankPlastic'
  | 'acUnitMetal'
  | 'mosqueBrass';

export type UrbanMaterialSet = Record<UrbanBucketName, THREE.MeshStandardMaterial>;

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function createNormalAndRoughnessMaps(
  size: number,
  heightField: Float32Array,
  strength: number,
  baseRoughness: number,
  roughnessVariation: number,
): { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } {
  const normData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heightField[y * size + xm];
      const hR = heightField[y * size + xp];
      const hU = heightField[ym * size + x];
      const hD = heightField[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      normData[idx] = clampByte((dx * invLen * 0.5 + 0.5) * 255);
      normData[idx + 1] = clampByte((dy * invLen * 0.5 + 0.5) * 255);
      normData[idx + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
      normData[idx + 3] = 255;

      const hC = heightField[y * size + x];
      const rVal = clampByte(
        (baseRoughness + (0.5 - hC) * roughnessVariation) * 255,
      );
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

function makePlasterOrStoneTexture(options: {
  size?: number;
  baseRgb: [number, number, number];
  altRgb: [number, number, number];
  mortarRgb?: [number, number, number];
  mode: 'running_stone' | 'running_brick' | 'plaster_stucco' | 'formwork_concrete' | 'granite_plinth' | 'rooftop_screed';
  grain: number;
  normalStrength: number;
  baseRoughness: number;
  repeat?: number;
  seed: number;
}): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = options.size ?? 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  const cols =
    options.mode === 'running_brick'
      ? 10
      : options.mode === 'running_stone'
        ? 4
        : options.mode === 'granite_plinth'
          ? 6
          : 2;
  const rows =
    options.mode === 'running_brick'
      ? 24
      : options.mode === 'running_stone'
        ? 10
        : options.mode === 'granite_plinth'
          ? 8
          : 4;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    // Soft vertical atmospheric dust/rain streaking
    const vertBand = Math.sin(ny * Math.PI * 2) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const macroNoise =
        Math.sin(nx * Math.PI * 4 + options.seed) *
          Math.cos(ny * Math.PI * 4 - options.seed * 0.6) *
          0.5 +
        0.5;
      const midNoise =
        Math.sin((nx * 9 + ny * 5) * Math.PI + options.seed * 1.9) *
          Math.sin((nx * 7 - ny * 11) * Math.PI) *
          0.5 +
        0.5;
      const microNoise = hash2D(x, y, options.seed);

      let h = 0.52 + (macroNoise - 0.5) * 0.14 + (midNoise - 0.5) * 0.1 + (microNoise - 0.5) * 0.18;
      let r = options.baseRgb[0] * (1 - macroNoise * 0.25) + options.altRgb[0] * (macroNoise * 0.25);
      let g = options.baseRgb[1] * (1 - macroNoise * 0.25) + options.altRgb[1] * (macroNoise * 0.25);
      let b = options.baseRgb[2] * (1 - macroNoise * 0.25) + options.altRgb[2] * (macroNoise * 0.25);

      if (
        options.mode === 'running_stone' ||
        options.mode === 'running_brick' ||
        options.mode === 'granite_plinth'
      ) {
        const row = Math.floor(y / cellH);
        const stagger = row % 2 === 1 ? cellW * 0.5 : 0;
        const sx = (x + stagger) % size;
        const col = Math.floor(sx / cellW);
        const lx = (sx % cellW) / cellW;
        const ly = (y % cellH) / cellH;

        const blockSeed = hash2D(col, row, options.seed + 5);
        const edgeDist = Math.min(lx * cellW, (1 - lx) * cellW, ly * cellH, (1 - ly) * cellH);
        const mortarW =
          options.mode === 'running_brick' ? 1.85 : options.mode === 'running_stone' ? 2.2 : 2.8;
        const isMortar = edgeDist < mortarW;

        const tintAmp =
          options.mode === 'running_brick' ? 28 : options.mode === 'running_stone' ? 18 : 14;
        const blockTint = (blockSeed - 0.5) * tintAmp;
        r += blockTint;
        g += blockTint * (options.mode === 'running_brick' ? 0.65 : 0.92);
        b += blockTint * (options.mode === 'running_brick' ? 0.48 : 0.82);

        if (isMortar && options.mortarRgb) {
          const blend = options.mode === 'running_brick' ? 0.82 : 0.72;
          r = r * (1 - blend) + options.mortarRgb[0] * blend;
          g = g * (1 - blend) + options.mortarRgb[1] * blend;
          b = b * (1 - blend) + options.mortarRgb[2] * blend;
          h -= 0.28;
        } else {
          h += (blockSeed - 0.5) * 0.14;
        }
      } else if (options.mode === 'formwork_concrete') {
        // Subtle architectural concrete tie-holes and faint horizontal shuttering lift seams
        const ly = (y % cellH) / cellH;
        const lx = (x % cellW) / cellW;
        const isLiftSeam = ly * cellH < 1.6;
        if (isLiftSeam) {
          r -= 9;
          g -= 9;
          b -= 9;
          h -= 0.12;
        }
        // Faint vertical rain-wash streak variation
        const streak = (Math.sin(nx * Math.PI * 16 + options.seed) * 0.5 + 0.5) * (0.4 + 0.6 * vertBand);
        r -= streak * 6;
        g -= streak * 5;
        b -= streak * 4;
        // Subtle tie-rod dimples
        const dxTie = (lx - 0.5) * cellW;
        const dyTie = (ly - 0.5) * cellH;
        if (dxTie * dxTie + dyTie * dyTie < 7.5) {
          r -= 14;
          g -= 14;
          b -= 13;
          h -= 0.2;
        }
      } else if (options.mode === 'plaster_stucco') {
        // Fine trowel plaster undulations & subtle weathering
        const trowel = Math.sin(nx * 24 + midNoise * 3.1) * Math.cos(ny * 20 - macroNoise * 2.5);
        r += trowel * 4.5 - vertBand * 4;
        g += trowel * 4.0 - vertBand * 4;
        b += trowel * 3.5 - vertBand * 4;
        h += trowel * 0.08;
      } else if (options.mode === 'rooftop_screed') {
        // Expansion joint bays + dusty screed patches + rooftop damp stains
        const lx = (x % (size / 3)) / (size / 3);
        const ly = (y % (size / 3)) / (size / 3);
        const edgeDist = Math.min(lx * (size / 3), (1 - lx) * (size / 3), ly * (size / 3), (1 - ly) * (size / 3));
        if (edgeDist < 2.2) {
          r -= 16;
          g -= 15;
          b -= 14;
          h -= 0.18;
        }
        if (macroNoise > 0.62) {
          r -= 11;
          g -= 11;
          b -= 10;
        }
      }

      const grainJitter = (microNoise - 0.5) * options.grain;
      const pIdx = (y * size + x) * 4;
      img.data[pIdx] = clampByte(r + grainJitter);
      img.data[pIdx + 1] = clampByte(g + grainJitter);
      img.data[pIdx + 2] = clampByte(b + grainJitter);
      img.data[pIdx + 3] = 255;

      heightField[y * size + x] = Math.max(0, Math.min(1, h));
    }
  }

  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  if (options.repeat) {
    map.repeat.set(options.repeat, options.repeat);
  }
  map.needsUpdate = true;

  const { normalMap, roughnessMap } = createNormalAndRoughnessMaps(
    size,
    heightField,
    options.normalStrength,
    options.baseRoughness,
    0.16,
  );
  if (options.repeat) {
    normalMap.repeat.set(options.repeat, options.repeat);
    roughnessMap.repeat.set(options.repeat, options.repeat);
  }

  return { map, normalMap, roughnessMap };
}

function makeWindowAtlasTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 512;
  const tile = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const heightField = new Float32Array(size * size);

  // Draw 4 distinct Karachi architectural window bays into 2x2 quadrants
  for (let qy = 0; qy < 2; qy++) {
    for (let qx = 0; qx < 2; qx++) {
      const ox = qx * tile;
      const oy = qy * tile;
      const variant = qy * 2 + qx;

      // Outer anodized/painted perimeter frame + reveal recess shadow
      ctx.fillStyle = variant === 3 ? '#3b2b22' : '#26292e';
      ctx.fillRect(ox, oy, tile, tile);

      // Inner bevel highlight
      ctx.fillStyle = variant === 3 ? '#523e32' : '#3a3f46';
      ctx.fillRect(ox + 10, oy + 10, tile - 20, tile - 20);

      // Deep dark reveal shadow around glass cavity
      ctx.fillStyle = '#0d1218';
      ctx.fillRect(ox + 18, oy + 18, tile - 36, tile - 36);

      // Interior room + tinted Karachi reflective glazing
      const grad = ctx.createLinearGradient(ox, oy + 22, ox, oy + tile - 22);
      if (variant === 0) {
        // Dark smoky glass with subtle dusty sky reflection
        grad.addColorStop(0, '#364d63');
        grad.addColorStop(0.42, '#1d2d3d');
        grad.addColorStop(1, '#101820');
      } else if (variant === 1) {
        // Warm residential interior behind half-drawn dusty cream curtain
        grad.addColorStop(0, '#3e5163');
        grad.addColorStop(0.55, '#253340');
        grad.addColorStop(1, '#151c24');
      } else if (variant === 2) {
        // Commercial office glass with cool interior fluorescent hint
        grad.addColorStop(0, '#445d72');
        grad.addColorStop(0.5, '#263a4c');
        grad.addColorStop(1, '#14202b');
      } else {
        // Colonial louvered shuttered window & fanlight
        grad.addColorStop(0, '#314456');
        grad.addColorStop(0.32, '#1e2c3a');
        grad.addColorStop(1, '#121922');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(ox + 22, oy + 22, tile - 44, tile - 44);

      if (variant === 0) {
        // Venetian blind slats on upper half
        ctx.fillStyle = 'rgba(195, 186, 168, 0.35)';
        for (let sy = oy + 26; sy < oy + tile * 0.56; sy += 9) {
          ctx.fillRect(ox + 24, sy, tile - 48, 4);
        }
      } else if (variant === 1) {
        // Side-drawn dusty cream curtain
        ctx.fillStyle = 'rgba(204, 192, 168, 0.42)';
        ctx.fillRect(ox + 24, oy + 24, (tile - 48) * 0.38, tile - 48);
        ctx.fillStyle = 'rgba(24, 30, 36, 0.5)';
        // Vertical security grille bars
        for (let gx = ox + 42; gx < ox + tile - 30; gx += 26) {
          ctx.fillRect(gx, oy + 22, 3, tile - 44);
        }
      } else if (variant === 2) {
        // Soft warm ceiling band reflection inside commercial bay
        ctx.fillStyle = 'rgba(235, 224, 195, 0.14)';
        ctx.fillRect(ox + 28, oy + 32, tile - 56, 26);
      } else if (variant === 3) {
        // Colonial side wooden/painted shutters with louvers
        ctx.fillStyle = '#4a5d4f';
        ctx.fillRect(ox + 24, oy + 66, 52, tile - 90);
        ctx.fillRect(ox + tile - 76, oy + 66, 52, tile - 90);
        ctx.fillStyle = '#2d3b31';
        for (let ly = oy + 72; ly < oy + tile - 30; ly += 8) {
          ctx.fillRect(ox + 28, ly, 44, 3);
          ctx.fillRect(ox + tile - 72, ly, 44, 3);
        }
      }

      // Mullion dividers (central vertical + upper transom bar)
      ctx.fillStyle = variant === 3 ? '#3b2b22' : '#26292e';
      ctx.fillRect(ox + tile * 0.5 - 5, oy + 18, 10, tile - 36);
      ctx.fillRect(ox + 18, oy + tile * 0.28 - 4, tile - 36, 8);

      // Subtle bottom stone/concrete sill strip highlight
      ctx.fillStyle = '#8b8376';
      ctx.fillRect(ox + 6, oy + tile - 10, tile - 12, 10);

      // Populate heightField for normal/roughness map
      for (let py = 0; py < tile; py++) {
        for (let px = 0; px < tile; px++) {
          const isBorder = px < 18 || px >= tile - 18 || py < 18 || py >= tile - 18;
          const isMullion =
            Math.abs(px - tile * 0.5) < 6 || Math.abs(py - tile * 0.28) < 5;
          const isSill = py >= tile - 10;
          heightField[(oy + py) * size + (ox + px)] = isSill
            ? 0.9
            : isBorder || isMullion
              ? 0.78
              : 0.22;
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.needsUpdate = true;

  const { normalMap, roughnessMap } = createNormalAndRoughnessMaps(
    size,
    heightField,
    2.4,
    0.18,
    0.58,
  );
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  return { map, normalMap, roughnessMap };
}

function makeShopShutterTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    // Realistic subtle galvanized corrugation (NOT zebra high-contrast)
    const slatWave = Math.sin(ny * Math.PI * 2 * 22);
    const slatEdge = Math.abs(slatWave) < 0.14 ? -12 : 0;
    // Bottom steel lock bar & dust grime near ground
    const isBottomRail = ny > 0.91;
    const groundDust = Math.pow(ny, 2.2) * 18;

    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const isSideChannel = nx < 0.045 || nx > 0.955;
      const noise = (hash2D(x, y, 71) - 0.5) * 10;

      let base = 186 + slatWave * 16 + slatEdge + noise;
      let r = base - groundDust * 0.15;
      let g = base - groundDust * 0.25;
      let b = base - groundDust * 0.45;
      let h = 0.5 + slatWave * 0.28;

      if (isBottomRail || isSideChannel) {
        r *= 0.68;
        g *= 0.68;
        b *= 0.7;
        h = 0.8;
      }

      const idx = (y * size + x) * 4;
      img.data[idx] = clampByte(r);
      img.data[idx + 1] = clampByte(g);
      img.data[idx + 2] = clampByte(b);
      img.data[idx + 3] = 255;
      heightField[y * size + x] = h;
    }
  }

  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.needsUpdate = true;

  const { normalMap, roughnessMap } = createNormalAndRoughnessMaps(
    size,
    heightField,
    3.0,
    0.58,
    0.22,
  );
  return { map, normalMap, roughnessMap };
}

function makeShopSignboardAtlasTexture(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const emCtx = emCanvas.getContext('2d')!;
  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, w, h);

  // 4 stacked Saddar shop fascia banners matching v bands:
  // CanvasTexture flipY=true -> band 3 (y=0..128) is v=0.75..1.0, band 0 (y=384..512) is v=0.0..0.25
  const bands: Array<{
    bg: string;
    border: string;
    text: string;
    accent: string;
    urdu: string;
    english: string;
    sub: string;
    emGlow: string;
  }> = [
    {
      bg: '#ebd9af',
      border: '#2e4736',
      text: '#1c2b21',
      accent: '#9c2824',
      urdu: 'صدر میڈیکل اسٹور',
      english: 'SADDAR MEDICAL & OPTICS',
      sub: 'CHEMIST · OPTICALS · ZAIBUNNISA ST',
      emGlow: '#f5e2ba',
    },
    {
      bg: '#193a5d',
      border: '#d8dee8',
      text: '#f5f8fc',
      accent: '#e38728',
      urdu: 'کراچی الیکٹرانکس',
      english: 'KARACHI ELECTRONICS',
      sub: 'MOBILES · WATCHES · AUDIO REPAIR',
      emGlow: '#c9e0ff',
    },
    {
      bg: '#681e21',
      border: '#ebd6ad',
      text: '#fbf4e6',
      accent: '#d89a34',
      urdu: 'المکہ چائے و بیکری',
      english: 'AL-MAKKAH CHAI & SWEETS',
      sub: 'FRESH SAMOSA · IRANI CHAI · PARCEL',
      emGlow: '#ffcf96',
    },
    {
      bg: '#164b38',
      border: '#e5ca79',
      text: '#f8f2e2',
      accent: '#c43728',
      urdu: 'صدر کلاتھ ہاؤس',
      english: 'SADDAR CLOTH HOUSE',
      sub: 'SHIRTING · SUITING · TAILORS EST. 1968',
      emGlow: '#e8f5d8',
    },
  ];

  const bandH = h / 4;
  for (let b = 0; b < 4; b++) {
    const oy = b * bandH;
    const pal = bands[b];
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, oy, w, bandH);

    // Subtle backlit acrylic gradient center -> edges
    const grad = ctx.createLinearGradient(0, oy, 0, oy + bandH);
    grad.addColorStop(0, 'rgba(0,0,0,0.12)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, oy, w, bandH);

    // Outer painted steel angle frame + inner piping border
    ctx.strokeStyle = '#202428';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, oy + 4, w - 8, bandH - 8);
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(12, oy + 12, w - 24, bandH - 24);

    // Left Saddar shop badge crest
    ctx.fillStyle = pal.accent;
    ctx.fillRect(24, oy + 20, 86, bandH - 40);
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(28, oy + 24, 78, bandH - 48);
    ctx.fillStyle = '#f8f4ea';
    ctx.font = 'bold 26px "Liberation Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b === 0 ? '+' : b === 1 ? 'AC' : b === 2 ? 'TEA' : 'SC', 67, oy + bandH * 0.5);

    // English shop title (left-aligned after badge)
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 34px "Liberation Sans", Arial, sans-serif';
    ctx.fillText(pal.english, 128, oy + 58);

    // Sub-tagline banner rule
    ctx.fillStyle = pal.border;
    ctx.fillRect(128, oy + 69, 465, 2.5);
    ctx.font = 'bold 17px "Liberation Sans", Arial, sans-serif';
    ctx.fillText(pal.sub, 128, oy + 96);

    // Urdu Nastaliq calligraphy (right-aligned classic Pakistani shop fascia)
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'right';
    ctx.font = 'bold 42px "Noto Nastaliq Urdu", "Noto Naskh Arabic", serif';
    ctx.fillText(pal.urdu, w - 34, oy + 76);

    // Sun-dust & monsoon edge weathering
    ctx.fillStyle = 'rgba(42, 34, 26, 0.14)';
    for (let sx = 46; sx < w; sx += 78) {
      ctx.fillRect(sx, oy + 8, 8, bandH - 16);
    }

    // Corner mounting screw rivets
    ctx.fillStyle = '#484c52';
    for (const rx of [16, w - 16]) {
      for (const ry of [oy + 16, oy + bandH - 16]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Matching backlit acrylic lightbox emissive mask (rich colored acrylic background + crisp bright lettering)
    const emBgMap = ['#5e523a', '#163554', '#52181c', '#123e2d'];
    emCtx.fillStyle = emBgMap[b];
    emCtx.fillRect(18, oy + 18, w - 36, bandH - 36);
    emCtx.strokeStyle = pal.emGlow;
    emCtx.lineWidth = 2;
    emCtx.strokeRect(14, oy + 14, w - 28, bandH - 28);
    emCtx.fillStyle = b === 0 ? '#fff5dc' : '#ffffff';
    emCtx.textAlign = 'left';
    emCtx.font = 'bold 34px "Liberation Sans", Arial, sans-serif';
    emCtx.fillText(pal.english, 128, oy + 58);
    emCtx.fillStyle = pal.emGlow;
    emCtx.font = 'bold 17px "Liberation Sans", Arial, sans-serif';
    emCtx.fillText(pal.sub, 128, oy + 96);
    emCtx.fillStyle = b === 0 ? '#fff5dc' : '#ffffff';
    emCtx.textAlign = 'right';
    emCtx.font = 'bold 42px "Noto Nastaliq Urdu", "Noto Naskh Arabic", serif';
    emCtx.fillText(pal.urdu, w - 34, oy + 76);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.ClampToEdgeWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.needsUpdate = true;

  const size = 256;
  const sqHeight = new Float32Array(size * size);
  for (let i = 0; i < sqHeight.length; i++) {
    sqHeight[i] = 0.5 + (hash2D(i % size, Math.floor(i / size), 19) - 0.5) * 0.08;
  }
  const { normalMap, roughnessMap } = createNormalAndRoughnessMaps(size, sqHeight, 0.7, 0.44, 0.14);

  return { map, emissiveMap, normalMap, roughnessMap };
}

function makeAcCondenserTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Weathered off-white / dusty beige Karachi outdoor AC housing
  ctx.fillStyle = '#cfcabf';
  ctx.fillRect(0, 0, size, size);

  // Housing panel seam & top bevel
  ctx.strokeStyle = '#9c968a';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, size - 12, size - 12);

  // Circular fan grille on left two-thirds
  const fx = size * 0.36;
  const fy = size * 0.52;
  const fr = size * 0.34;
  ctx.fillStyle = '#22262b';
  ctx.beginPath();
  ctx.arc(fx, fy, fr, 0, Math.PI * 2);
  ctx.fill();

  // Concentric fan cage rings & radial spokes
  ctx.strokeStyle = '#6f7378';
  ctx.lineWidth = 3;
  for (const rMul of [0.35, 0.62, 0.88, 1.0]) {
    ctx.beginPath();
    ctx.arc(fx, fy, fr * rMul, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(ang) * fr, fy + Math.sin(ang) * fr);
    ctx.stroke();
  }

  // Right-side brand badge & cooling vent louvers
  ctx.fillStyle = '#4e555e';
  ctx.fillRect(size * 0.76, size * 0.16, size * 0.16, size * 0.08);
  ctx.fillStyle = '#8b8579';
  for (let ly = size * 0.34; ly < size * 0.82; ly += 14) {
    ctx.fillRect(size * 0.76, ly, size * 0.16, 6);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const heightField = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - fx, y - fy);
      heightField[y * size + x] = dist < fr ? 0.2 : 0.72;
    }
  }
  const { normalMap, roughnessMap } = createNormalAndRoughnessMaps(size, heightField, 2.5, 0.52, 0.25);

  return { map, normalMap, roughnessMap };
}

function makeBalconyRailingTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Dark painted wrought-iron / steel Karachi balcony grille with transparent cutouts
  ctx.fillStyle = '#2d3136';
  // Top handrail + sub-rail + bottom toe bar
  ctx.fillRect(0, 6, size, 16);
  ctx.fillRect(0, 42, size, 10);
  ctx.fillRect(0, size - 18, size, 18);

  // Vertical iron pickets + decorative diamond ring in center bay
  for (let x = 10; x < size; x += 28) {
    ctx.fillRect(x, 12, 8, size - 24);
  }
  ctx.strokeStyle = '#2d3136';
  ctx.lineWidth = 6;
  for (let x = 24; x < size - 20; x += 56) {
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.lineTo(x + 14, 30);
    ctx.lineTo(x, 42);
    ctx.lineTo(x - 14, 30);
    ctx.closePath();
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.needsUpdate = true;
  return map;
}

function makeCorrugatedTinTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const rib = Math.sin(nx * Math.PI * 2 * 18);
      const rustPatch =
        Math.sin(nx * 9 + 0.4) * Math.cos(ny * 7 - 0.8) > 0.42 ? 1 : 0;
      const noise = (hash2D(x, y, 303) - 0.5) * 12;

      let r = 136 + rib * 18 + noise;
      let g = 142 + rib * 18 + noise;
      let b = 145 + rib * 17 + noise;
      if (rustPatch) {
        r = r * 0.72 + 128 * 0.28;
        g = g * 0.72 + 74 * 0.28;
        b = b * 0.72 + 48 * 0.28;
      }

      const idx = (y * size + x) * 4;
      img.data[idx] = clampByte(r);
      img.data[idx + 1] = clampByte(g);
      img.data[idx + 2] = clampByte(b);
      img.data[idx + 3] = 255;
      heightField[y * size + x] = 0.5 + rib * 0.35;
    }
  }

  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const { normalMap, roughnessMap } = createNormalAndRoughnessMaps(size, heightField, 3.2, 0.62, 0.24);
  return { map, normalMap, roughnessMap };
}

function makeRibbedTankTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const rib = Math.sin(ny * Math.PI * 2 * 10);
    for (let x = 0; x < size; x++) {
      const n = (hash2D(x, y, 91) - 0.5) * 10;
      const val = clampByte(212 + rib * 22 + n);
      const idx = (y * size + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
      heightField[y * size + x] = 0.5 + rib * 0.32;
    }
  }

  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const { normalMap, roughnessMap } = createNormalAndRoughnessMaps(size, heightField, 2.2, 0.38, 0.14);
  return { map, normalMap, roughnessMap };
}

function makeBazaarAwningTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const scallop = ny > 0.86 ? -14 : 0;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const stripePhase = Math.floor(nx * 8) % 2;
      const crease = Math.sin(nx * Math.PI * 16) * 6;
      const grain = (hash2D(x, y, 409) - 0.5) * 12;
      const dust = ny * 18;
      const base = (stripePhase === 0 ? 214 : 146) + crease + grain + scallop - dust;
      const idx = (y * size + x) * 4;
      img.data[idx] = clampByte(base);
      img.data[idx + 1] = clampByte(base * 0.98);
      img.data[idx + 2] = clampByte(base * 0.94);
      img.data[idx + 3] = 255;
      heightField[y * size + x] = 0.5 + (stripePhase === 0 ? 0.12 : -0.1) + (grain / 120);
    }
  }

  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const { normalMap, roughnessMap } = createNormalAndRoughnessMaps(size, heightField, 1.4, 0.86, 0.14);
  return { map, normalMap, roughnessMap };
}

export function createUrbanMaterials(textureSize: number = 512): UrbanMaterialSet {
  const plinth = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [72, 69, 65],
    altRgb: [86, 82, 77],
    mortarRgb: [52, 50, 47],
    mode: 'granite_plinth',
    grain: 14,
    normalStrength: 1.9,
    baseRoughness: 0.78,
    seed: 12,
  });

  const ochreStone = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [198, 173, 134],
    altRgb: [179, 152, 114],
    mortarRgb: [152, 132, 102],
    mode: 'running_stone',
    grain: 11,
    normalStrength: 1.75,
    baseRoughness: 0.84,
    seed: 23,
  });

  const warmPlaster = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [214, 200, 177],
    altRgb: [190, 174, 150],
    mode: 'plaster_stucco',
    grain: 13,
    normalStrength: 1.35,
    baseRoughness: 0.89,
    seed: 34,
  });

  const terracottaPlaster = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [192, 146, 118],
    altRgb: [168, 122, 96],
    mode: 'plaster_stucco',
    grain: 13,
    normalStrength: 1.35,
    baseRoughness: 0.88,
    seed: 45,
  });

  const redBrick = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [152, 72, 52],
    altRgb: [118, 52, 38],
    mortarRgb: [188, 178, 159],
    mode: 'running_brick',
    grain: 14,
    normalStrength: 2.35,
    baseRoughness: 0.92,
    seed: 51,
  });

  const modernConcrete = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [188, 185, 178],
    altRgb: [162, 159, 152],
    mode: 'formwork_concrete',
    grain: 13,
    normalStrength: 1.5,
    baseRoughness: 0.84,
    seed: 56,
  });

  const mosqueIvory = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [232, 229, 222],
    altRgb: [216, 212, 204],
    mode: 'plaster_stucco',
    grain: 6,
    normalStrength: 0.85,
    baseRoughness: 0.72,
    seed: 67,
  });

  const facadeTrim = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [179, 172, 160],
    altRgb: [158, 151, 140],
    mode: 'plaster_stucco',
    grain: 11,
    normalStrength: 1.15,
    baseRoughness: 0.84,
    seed: 78,
  });

  const roofScreed = makePlasterOrStoneTexture({
    size: textureSize,
    baseRgb: [158, 151, 142],
    altRgb: [130, 124, 116],
    mode: 'rooftop_screed',
    grain: 17,
    normalStrength: 1.85,
    baseRoughness: 0.92,
    seed: 89,
  });

  const bazaarAwning = makeBazaarAwningTexture();
  const corrugatedTin = makeCorrugatedTinTexture();
  const windowAtlas = makeWindowAtlasTexture();
  const shutter = makeShopShutterTexture();
  const signboard = makeShopSignboardAtlasTexture();
  const acUnit = makeAcCondenserTexture();
  const balconyRailingMap = makeBalconyRailingTexture();
  const tank = makeRibbedTankTexture();

  const mat = (
    p: {
      map?: THREE.Texture;
      emissiveMap?: THREE.Texture;
      normalMap?: THREE.Texture;
      roughnessMap?: THREE.Texture;
    },
    extra: THREE.MeshStandardMaterialParameters,
  ) =>
    new THREE.MeshStandardMaterial({
      ...p,
      vertexColors: true,
      ...extra,
    });

  const materials: UrbanMaterialSet = {
    plinthGranite: mat(plinth, { roughness: 0.85, metalness: 0.04 }),
    wallOchreStone: mat(ochreStone, {
      roughness: 0.88,
      metalness: 0.02,
      normalScale: new THREE.Vector2(0.82, 0.82),
    }),
    wallWarmPlaster: mat(warmPlaster, {
      roughness: 0.91,
      metalness: 0.02,
      normalScale: new THREE.Vector2(0.65, 0.65),
    }),
    wallTerracottaPlaster: mat(terracottaPlaster, {
      roughness: 0.89,
      metalness: 0.02,
      normalScale: new THREE.Vector2(0.68, 0.68),
    }),
    wallRedBrick: mat(redBrick, {
      roughness: 0.93,
      metalness: 0.01,
      normalScale: new THREE.Vector2(0.95, 0.95),
    }),
    wallModernConcrete: mat(modernConcrete, {
      roughness: 0.86,
      metalness: 0.04,
      normalScale: new THREE.Vector2(0.72, 0.72),
    }),
    wallMosqueIvory: mat(mosqueIvory, {
      roughness: 0.74,
      metalness: 0.03,
      normalScale: new THREE.Vector2(0.45, 0.45),
    }),
    facadeTrimConcrete: mat(facadeTrim, { roughness: 0.85, metalness: 0.03 }),
    facadeAwning: mat(bazaarAwning, {
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    rooftopScreed: mat(roofScreed, {
      roughness: 0.93,
      metalness: 0.02,
      normalScale: new THREE.Vector2(0.8, 0.8),
    }),
    corrugatedRoofTin: mat(corrugatedTin, {
      roughness: 0.66,
      metalness: 0.48,
      normalScale: new THREE.Vector2(0.9, 0.9),
    }),
    windowGlazing: mat(windowAtlas, {
      roughness: 0.2,
      metalness: 0.34,
      normalScale: new THREE.Vector2(0.85, 0.85),
    }),
    windowFrameDark: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.58,
      metalness: 0.35,
    }),
    balconyRailing: new THREE.MeshStandardMaterial({
      map: balconyRailingMap,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.65,
    }),
    shopShutter: mat(shutter, {
      roughness: 0.62,
      metalness: 0.42,
      normalScale: new THREE.Vector2(0.85, 0.85),
    }),
    shopSignboard: mat(signboard, {
      emissive: new THREE.Color(0xfff4df),
      emissiveIntensity: 1.0,
      roughness: 0.46,
      metalness: 0.12,
      normalScale: new THREE.Vector2(0.35, 0.35),
    }),
    waterTankPlastic: mat(tank, {
      roughness: 0.42,
      metalness: 0.06,
      normalScale: new THREE.Vector2(0.75, 0.75),
    }),
    acUnitMetal: mat(acUnit, {
      roughness: 0.56,
      metalness: 0.24,
      normalScale: new THREE.Vector2(0.8, 0.8),
    }),
    mosqueBrass: new THREE.MeshStandardMaterial({
      color: 0xd9a845,
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.86,
    }),
  };

  applyKarachiWeatheringShader(materials.plinthGranite, {
    kind: 'masonry',
    dampHeight: 1.5,
    streakStrength: 0.04,
    dustStrength: 0.095,
  });
  applyKarachiWeatheringShader(materials.wallOchreStone, {
    kind: 'masonry',
    dampHeight: 1.65,
    streakStrength: 0.075,
    dustStrength: 0.085,
  });
  applyKarachiWeatheringShader(materials.wallWarmPlaster, {
    kind: 'masonry',
    dampHeight: 1.75,
    streakStrength: 0.08,
    dustStrength: 0.095,
  });
  applyKarachiWeatheringShader(materials.wallTerracottaPlaster, {
    kind: 'masonry',
    dampHeight: 1.65,
    streakStrength: 0.07,
    dustStrength: 0.085,
  });
  applyKarachiWeatheringShader(materials.wallRedBrick, {
    kind: 'masonry',
    dampHeight: 1.8,
    streakStrength: 0.08,
    dustStrength: 0.1,
  });
  applyKarachiWeatheringShader(materials.wallModernConcrete, {
    kind: 'masonry',
    dampHeight: 1.45,
    streakStrength: 0.085,
    dustStrength: 0.08,
  });
  applyKarachiWeatheringShader(materials.wallMosqueIvory, {
    kind: 'masonry',
    dampHeight: 1.1,
    streakStrength: 0.035,
    dustStrength: 0.05,
  });
  applyKarachiWeatheringShader(materials.facadeTrimConcrete, {
    kind: 'masonry',
    dampHeight: 1.2,
    streakStrength: 0.05,
    dustStrength: 0.07,
  });
  applyKarachiWeatheringShader(materials.rooftopScreed, {
    kind: 'masonry',
    dampHeight: 0.4,
    streakStrength: 0.02,
    dustStrength: 0.08,
  });
  applyKarachiWindowParallaxShader(materials.windowGlazing, {
    cellScale: 2.0,
    parallaxDepth: 0.24,
    fresnelStrength: 0.36,
    nightGlowStrength: 0.56,
  });
  applyKarachiSignboardNightGlowShader(materials.shopSignboard, 2.05);

  return materials;
}

export function applyUrbanMaterialAnisotropy(
  materials: UrbanMaterialSet,
  anisotropy: number,
): void {
  for (const mat of Object.values(materials)) {
    if (mat.map) mat.map.anisotropy = anisotropy;
    if (mat.emissiveMap) mat.emissiveMap.anisotropy = anisotropy;
    if (mat.normalMap) mat.normalMap.anisotropy = anisotropy;
    if (mat.roughnessMap) mat.roughnessMap.anisotropy = anisotropy;
  }
}

export function disposeUrbanMaterialSet(materials: UrbanMaterialSet): void {
  const seenTextures = new Set<THREE.Texture>();
  for (const mat of Object.values(materials)) {
    for (const tex of [mat.map, mat.emissiveMap, mat.normalMap, mat.roughnessMap]) {
      if (tex && !seenTextures.has(tex)) {
        seenTextures.add(tex);
        tex.dispose();
      }
    }
    mat.dispose();
  }
}

export class UrbanMaterials {
  public readonly bucketMaterials: UrbanMaterialSet;

  constructor(initialAnisotropy: number = 4, textureSize: number = 512) {
    this.bucketMaterials = createUrbanMaterials(textureSize);
    applyUrbanMaterialAnisotropy(this.bucketMaterials, initialAnisotropy);
  }

  public setAnisotropy(anisotropy: number): void {
    applyUrbanMaterialAnisotropy(this.bucketMaterials, anisotropy);
  }

  public dispose(): void {
    disposeUrbanMaterialSet(this.bucketMaterials);
  }
}
