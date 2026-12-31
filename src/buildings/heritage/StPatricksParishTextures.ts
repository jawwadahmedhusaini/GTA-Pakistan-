import * as THREE from 'three';

/**
 * Deterministic seeded PRNG (mulberry32) so every procedural heritage interior texture
 * looks crisp, authentic, and identical across reloads.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  options: {
    repeatX?: number;
    repeatY?: number;
    fallbackHex?: string;
    srgb?: boolean;
  } = {},
): THREE.Texture {
  const { repeatX = 1, repeatY = 1, fallbackHex = '#dcd6c8', srgb = true } = options;

  if (typeof document === 'undefined') {
    const col = new THREE.Color(fallbackHex);
    const data = new Uint8Array(4 * 4 * 4);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);
    for (let i = 0; i < 16; i++) {
      data[i * 4 + 0] = r;
      data[i * 4 + 1] = g;
      data[i * 4 + 2] = b;
      data[i * 4 + 3] = 255;
    }
    const dt = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat);
    dt.wrapS = THREE.RepeatWrapping;
    dt.wrapT = THREE.RepeatWrapping;
    dt.repeat.set(repeatX, repeatY);
    if (srgb) dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeatX === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = repeatY === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawTerrazzoTile(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseColor: string,
  jointColor: string,
  chipPalette: string[],
  seed: number,
) {
  const rng = mulberry32(seed);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle mottling patches
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(90,80,62,0.05)';
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h, 14 + rng() * 34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Terrazzo marble/granite aggregate chips
  for (let i = 0; i < 950; i++) {
    ctx.fillStyle = chipPalette[Math.floor(rng() * chipPalette.length)];
    const cx = rng() * w;
    const cy = rng() * h;
    const r = 1.6 + rng() * 4.2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rng() * Math.PI);
    ctx.beginPath();
    ctx.moveTo(-r, -r * 0.6);
    ctx.lineTo(r * 0.9, -r * 0.5);
    ctx.lineTo(r * 0.7, r * 0.8);
    ctx.lineTo(-r * 0.8, r * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Brass/cement grid divider joints (4x4 tiles per repeat)
  ctx.strokeStyle = jointColor;
  ctx.lineWidth = 3;
  const step = w / 4;
  for (let g = 0; g <= 4; g++) {
    ctx.beginPath();
    ctx.moveTo(g * step, 0);
    ctx.lineTo(g * step, h);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, g * step);
    ctx.lineTo(w, g * step);
    ctx.stroke();
  }
}

function drawDadoWall(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  upperColor: string,
  dadoColor: string,
  railColor: string,
  seed: number,
) {
  const rng = mulberry32(seed);
  const dadoTop = Math.round(h * 0.62); // bottom ~38% is painted dado band

  // Upper limewash plaster
  ctx.fillStyle = upperColor;
  ctx.fillRect(0, 0, w, dadoTop);
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(110,98,80,0.04)';
    ctx.fillRect(rng() * w, rng() * dadoTop, 18 + rng() * 52, 8 + rng() * 24);
  }

  // Lower protective dado band
  ctx.fillStyle = dadoColor;
  ctx.fillRect(0, dadoTop, w, h - dadoTop);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(rng() * w, dadoTop + rng() * (h - dadoTop), 16 + rng() * 44, 6 + rng() * 18);
  }

  // Subtle recessed wainscoting panel lines inside dado
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 2;
  const panels = 4;
  const pw = w / panels;
  for (let i = 0; i < panels; i++) {
    ctx.strokeRect(i * pw + 10, dadoTop + 16, pw - 20, h - dadoTop - 46);
  }

  // Teak chair rail & baseboard moulding
  ctx.fillStyle = railColor;
  ctx.fillRect(0, dadoTop - 8, w, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, dadoTop + 6, w, 4);
  ctx.fillStyle = railColor;
  ctx.fillRect(0, h - 24, w, 24);
}

function drawWoodPlanks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseHex: string,
  grainHex: string,
  seed: number,
  plankRows: number = 8,
) {
  const rng = mulberry32(seed);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);
  const ph = h / plankRows;
  for (let row = 0; row < plankRows; row++) {
    const y0 = row * ph;
    const tone = (rng() - 0.5) * 20;
    ctx.fillStyle = `rgba(${tone > 0 ? 255 : 0},${tone > 0 ? 235 : 0},${tone > 0 ? 200 : 0},${Math.abs(tone) / 255})`;
    ctx.fillRect(0, y0, w, ph);

    // Fine wood grain streaks
    ctx.strokeStyle = grainHex;
    for (let g = 0; g < 18; g++) {
      ctx.lineWidth = 1 + rng() * 1.4;
      ctx.globalAlpha = 0.14 + rng() * 0.2;
      const gy = y0 + rng() * ph;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(w * 0.3, gy + (rng() - 0.5) * 6, w * 0.7, gy + (rng() - 0.5) * 6, w, gy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Plank seams
    ctx.fillStyle = 'rgba(22,12,6,0.45)';
    ctx.fillRect(0, y0, w, 2);
    const jointX = ((row * 173 + 90) % w);
    ctx.fillRect(jointX, y0, 2, ph);
  }
}

function drawChalkboard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  heading: string,
  lines: string[],
  variant: 'school' | 'science' | 'music',
) {
  ctx.fillStyle = '#1d392d';
  ctx.fillRect(0, 0, w, h);
  const rng = mulberry32(variant === 'school' ? 401 : variant === 'science' ? 402 : 403);
  // Subtle dusty chalk smudge gradient
  for (let i = 0; i < 45; i++) {
    ctx.fillStyle = 'rgba(235,244,238,0.035)';
    ctx.beginPath();
    ctx.ellipse(rng() * w, rng() * h, 35 + rng() * 90, 12 + rng() * 34, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Heading
  ctx.fillStyle = '#f4f0dc';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(heading, 36, 56);
  ctx.strokeStyle = 'rgba(244,240,220,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(36, 70);
  ctx.lineTo(w - 40, 70);
  ctx.stroke();

  // Body lines
  ctx.fillStyle = 'rgba(246,246,238,0.88)';
  ctx.font = '24px Georgia, serif';
  lines.forEach((line, idx) => {
    ctx.fillText(line, 40, 118 + idx * 42);
  });

  if (variant === 'school') {
    // Neat right-hand geometry triangle sketch
    ctx.strokeStyle = 'rgba(255,224,155,0.82)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(w - 190, h - 52);
    ctx.lineTo(w - 60, h - 52);
    ctx.lineTo(w - 190, h - 160);
    ctx.closePath();
    ctx.stroke();
    ctx.font = '18px sans-serif';
    ctx.fillStyle = 'rgba(255,224,155,0.82)';
    ctx.fillText('a² + b² = c²', w - 185, h - 24);
  } else if (variant === 'music') {
    // Musical staff lines + treble notes
    ctx.strokeStyle = 'rgba(245,245,235,0.72)';
    ctx.lineWidth = 1.6;
    for (let s = 0; s < 5; s++) {
      const sy = h - 135 + s * 16;
      ctx.beginPath();
      ctx.moveTo(40, sy);
      ctx.lineTo(w - 40, sy);
      ctx.stroke();
    }
    ctx.fillStyle = '#fde6a6';
    for (let n = 0; n < 8; n++) {
      const nx = 90 + n * 52;
      const ny = h - 135 + ((n * 19 + 8) % 64);
      ctx.beginPath();
      ctx.ellipse(nx, ny, 9, 6, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(nx + 7, ny - 36, 2.5, 36);
    }
  }
}

function drawNoticeboard(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rng = mulberry32(707);
  // Warm cork base
  ctx.fillStyle = '#b4834e';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(92,58,28,0.22)' : 'rgba(235,195,140,0.18)';
    ctx.fillRect(rng() * w, rng() * h, 4 + rng() * 6, 3 + rng() * 5);
  }

  const flyers = [
    { x: 24, y: 24, fw: 150, fh: 112, bg: '#fff9ea', title: 'TIMETABLE', pin: '#c9342d' },
    { x: 196, y: 20, fw: 142, fh: 120, bg: '#e9f2fa', title: 'PARISH MASS', pin: '#2a629a' },
    { x: 356, y: 28, fw: 132, fh: 106, bg: '#f6ebd0', title: 'CHOIR PRACTICE', pin: '#2c7a4c' },
    { x: 38, y: 154, fw: 138, fh: 102, bg: '#f3e5e5', title: 'SPORTS DAY', pin: '#d48d28' },
    { x: 202, y: 158, fw: 266, fh: 98, bg: '#ffffff', title: 'ANNUAL PRIZE DISTRIBUTION — SADDAR', pin: '#c9342d' },
  ];
  for (const fl of flyers) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(fl.x + 4, fl.y + 4, fl.fw, fl.fh);
    ctx.fillStyle = fl.bg;
    ctx.fillRect(fl.x, fl.y, fl.fw, fl.fh);
    ctx.fillStyle = '#2e2923';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(fl.title, fl.x + 10, fl.y + 24);
    ctx.fillStyle = 'rgba(50,46,40,0.45)';
    for (let r = 0; r < 4; r++) {
      ctx.fillRect(fl.x + 10, fl.y + 38 + r * 14, fl.fw - 26 - (r % 2) * 18, 4);
    }
    // Colored pushpin
    ctx.fillStyle = fl.pin;
    ctx.beginPath();
    ctx.arc(fl.x + fl.fw * 0.5, fl.y + 8, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBookSpines(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rng = mulberry32(909);
  ctx.fillStyle = '#26180f';
  ctx.fillRect(0, 0, w, h);

  const colors = ['#7d2224', '#1f3e5c', '#265438', '#8a5d22', '#4c3259', '#b27f2a', '#d7ceb8', '#3c4a4f', '#9a3c28'];
  const shelves = 4;
  const sh = h / shelves;
  for (let row = 0; row < shelves; row++) {
    const sy = row * sh;
    // Books across shelf
    let bx = 8;
    while (bx < w - 18) {
      const bw = 12 + Math.floor(rng() * 14);
      const bh = sh * (0.66 + rng() * 0.22);
      const col = colors[Math.floor(rng() * colors.length)];
      ctx.fillStyle = col;
      ctx.fillRect(bx, sy + sh - 12 - bh, bw - 1, bh);
      // Spine highlight + gold title band
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(bx + 1, sy + sh - 12 - bh, 2, bh);
      if (rng() > 0.25) {
        ctx.fillStyle = 'rgba(235,204,122,0.82)';
        ctx.fillRect(bx + 2, sy + sh - 12 - bh + 10, bw - 5, 4);
        ctx.fillRect(bx + 2, sy + sh - 28, bw - 5, 3);
      }
      bx += bw;
    }
    // Wooden shelf lip
    ctx.fillStyle = '#53341d';
    ctx.fillRect(0, sy + sh - 12, w, 12);
    ctx.fillStyle = '#331d0e';
    ctx.fillRect(0, sy + sh - 3, w, 3);
  }
}

function drawWovenRug(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  primary: string,
  border: string,
  accent: string,
) {
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // Outer & inner geometric borders
  ctx.strokeStyle = border;
  ctx.lineWidth = 22;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, w - 72, h - 72);
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.strokeRect(52, 52, w - 104, h - 104);

  // Center diamond medallion
  ctx.fillStyle = border;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.24);
  ctx.lineTo(w * 0.72, h * 0.5);
  ctx.lineTo(w * 0.5, h * 0.76);
  ctx.lineTo(w * 0.28, h * 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.34);
  ctx.lineTo(w * 0.62, h * 0.5);
  ctx.lineTo(w * 0.5, h * 0.66);
  ctx.lineTo(w * 0.38, h * 0.5);
  ctx.closePath();
  ctx.fill();

  // Subtle corner motifs
  for (const [cx, cy] of [[86, 86], [w - 86, 86], [86, h - 86], [w - 86, h - 86]]) {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWallClock(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = Math.min(w, h) * 0.45;
  ctx.fillStyle = '#3c2514';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8f2e2';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#201b16';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
    const x1 = cx + Math.cos(a) * (r - 22);
    const y1 = cy + Math.sin(a) * (r - 22);
    ctx.beginPath();
    ctx.arc(x1, y1, i % 3 === 0 ? 5.5 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hour & minute hands (10:10 classic colonial display)
  ctx.strokeStyle = '#1b1713';
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - r * 0.36, cy - r * 0.22);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + r * 0.52, cy - r * 0.3);
  ctx.stroke();
  ctx.fillStyle = '#b98d3c';
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();
}

function drawVintageMap(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Parchment base + Arabian Sea tint
  ctx.fillStyle = '#e7d9b8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#89acc0';
  ctx.fillRect(0, h * 0.56, w, h * 0.44);
  ctx.fillStyle = '#dfd0a8';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.58);
  ctx.quadraticCurveTo(w * 0.28, h * 0.5, w * 0.48, h * 0.68);
  ctx.quadraticCurveTo(w * 0.72, h * 0.62, w, h * 0.78);
  ctx.lineTo(w, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();

  // Faint road grid & compass rose
  ctx.strokeStyle = 'rgba(110,82,48,0.32)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(i * (w / 6), 0);
    ctx.lineTo(i * (w / 6), h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * (h / 6));
    ctx.lineTo(w, i * (h / 6));
    ctx.stroke();
  }
  ctx.fillStyle = '#3a2a19';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.fillText('KARACHI · SADDAR', 28, 48);
  ctx.font = 'italic 18px Georgia, serif';
  ctx.fillText('Arabian Sea', 46, h - 42);
  ctx.fillStyle = '#9f2a22';
  ctx.beginPath();
  ctx.arc(w * 0.54, h * 0.42, 8, 0, Math.PI * 2);
  ctx.fill();
}

function drawRoomSignTexture(
  label: string,
  bgColor: string,
  textColor: string,
  borderColor: string,
): THREE.Texture {
  return makeCanvasTexture(
    512,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = label.length > 16 ? 'bold 34px Georgia, serif' : 'bold 42px Georgia, serif';
      ctx.fillText(label.toUpperCase(), w * 0.5, h * 0.52);
    },
    { fallbackHex: bgColor },
  );
}

export interface ParishInteriorMaterialLibrary {
  terrazzoSchool: THREE.MeshStandardMaterial;
  terrazzoOffice: THREE.MeshStandardMaterial;
  woodFloor: THREE.MeshStandardMaterial;
  washroomFloor: THREE.MeshStandardMaterial;
  washroomWall: THREE.MeshStandardMaterial;
  schoolWallDado: THREE.MeshStandardMaterial;
  officeWallDado: THREE.MeshStandardMaterial;
  rectoryWallDado: THREE.MeshStandardMaterial;
  ceilingPlaster: THREE.MeshStandardMaterial;
  teakWood: THREE.MeshStandardMaterial;
  lightOak: THREE.MeshStandardMaterial;
  porcelain: THREE.MeshStandardMaterial;
  steelCabinet: THREE.MeshStandardMaterial;
  mirror: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  waterStream: THREE.MeshStandardMaterial;
  chalkboardSchool: THREE.MeshStandardMaterial;
  chalkboardScience: THREE.MeshStandardMaterial;
  chalkboardMusic: THREE.MeshStandardMaterial;
  noticeboard: THREE.MeshStandardMaterial;
  bookshelfSpines: THREE.MeshStandardMaterial;
  rugCrimson: THREE.MeshStandardMaterial;
  rugEmerald: THREE.MeshStandardMaterial;
  rugNavy: THREE.MeshStandardMaterial;
  wallClock: THREE.MeshStandardMaterial;
  framedMap: THREE.MeshStandardMaterial;
  stageCurtain: THREE.MeshStandardMaterial;
  plantFoliage: THREE.MeshStandardMaterial;
  terracottaPot: THREE.MeshStandardMaterial;
  paperWhite: THREE.MeshStandardMaterial;
  stallPartition: THREE.MeshStandardMaterial;
  bankerShade: THREE.MeshStandardMaterial;
  getRoomSignMaterial: (label: string, variant?: 'school' | 'office' | 'washroom' | 'parish') => THREE.MeshStandardMaterial;
  allMaterials: THREE.Material[];
  allTextures: THREE.Texture[];
  dispose: () => void;
}

export function createParishInteriorMaterials(): ParishInteriorMaterialLibrary {
  const allTextures: THREE.Texture[] = [];
  const allMaterials: THREE.Material[] = [];

  const trackTex = (t: THREE.Texture): THREE.Texture => {
    allTextures.push(t);
    return t;
  };
  const makeMat = (params: THREE.MeshStandardMaterialParameters, name: string): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ ...params, name });
    allMaterials.push(m);
    return m;
  };

  const terrazzoSchoolTex = trackTex(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) =>
        drawTerrazzoTile(
          ctx,
          w,
          h,
          '#e8dfc9',
          'rgba(155,134,92,0.55)',
          ['#c9bba0', '#a98e68', '#7d7362', '#d7c8ab', '#5d6558', '#f5efe0'],
          101,
        ),
      { repeatX: 1, repeatY: 1, fallbackHex: '#e2d8c0' },
    ),
  );
  terrazzoSchoolTex.wrapS = THREE.RepeatWrapping;
  terrazzoSchoolTex.wrapT = THREE.RepeatWrapping;

  const terrazzoOfficeTex = trackTex(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) =>
        drawTerrazzoTile(
          ctx,
          w,
          h,
          '#dcdfe0',
          'rgba(110,122,126,0.52)',
          ['#9ca8ab', '#758285', '#bfc6c7', '#f0f2f2', '#64726e', '#d2c8b8'],
          102,
        ),
      { repeatX: 1, repeatY: 1, fallbackHex: '#d8dcdd' },
    ),
  );
  terrazzoOfficeTex.wrapS = THREE.RepeatWrapping;
  terrazzoOfficeTex.wrapT = THREE.RepeatWrapping;

  const woodFloorTex = trackTex(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => drawWoodPlanks(ctx, w, h, '#875732', '#4d2e17', 201, 8),
      { repeatX: 1, repeatY: 1, fallbackHex: '#875732' },
    ),
  );
  woodFloorTex.wrapS = THREE.RepeatWrapping;
  woodFloorTex.wrapT = THREE.RepeatWrapping;

  const washFloorTex = trackTex(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const n = 4;
        const step = w / n;
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            ctx.fillStyle = (r + c) % 2 === 0 ? '#eef4f7' : '#bfd5e2';
            ctx.fillRect(c * step, r * step, step, step);
            ctx.strokeStyle = 'rgba(95,120,136,0.45)';
            ctx.lineWidth = 2;
            ctx.strokeRect(c * step, r * step, step, step);
          }
        }
      },
      { repeatX: 2, repeatY: 2, fallbackHex: '#dce8f0' },
    ),
  );

  const washWallTex = trackTex(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#f2f7f9';
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 4;
        const rh = h / rows;
        const cw = w / cols;
        ctx.strokeStyle = 'rgba(130,158,172,0.42)';
        ctx.lineWidth = 2;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            ctx.fillStyle = r >= 5 ? '#cde0e8' : '#f4f8fa';
            ctx.fillRect(c * cw + off + 1, r * rh + 1, cw - 2, rh - 2);
            ctx.strokeRect(c * cw + off, r * rh, cw, rh);
          }
        }
      },
      { repeatX: 2, repeatY: 2, fallbackHex: '#e6f0f4' },
    ),
  );

  const schoolWallTex = trackTex(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => drawDadoWall(ctx, w, h, '#f3ecda', '#587864', '#4d301c', 301),
      { repeatX: 1, repeatY: 1, fallbackHex: '#e4decb' },
    ),
  );
  schoolWallTex.wrapS = THREE.RepeatWrapping;

  const officeWallTex = trackTex(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => drawDadoWall(ctx, w, h, '#f0eee8', '#3e5e6c', '#452b19', 302),
      { repeatX: 1, repeatY: 1, fallbackHex: '#dbe2e4' },
    ),
  );
  officeWallTex.wrapS = THREE.RepeatWrapping;

  const rectoryWallTex = trackTex(
    makeCanvasTexture(
      512,
      512,
      (ctx, w, h) => drawDadoWall(ctx, w, h, '#f4ebd8', '#835442', '#472a16', 303),
      { repeatX: 1, repeatY: 1, fallbackHex: '#e6d8c4' },
    ),
  );
  rectoryWallTex.wrapS = THREE.RepeatWrapping;

  const teakTex = trackTex(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => drawWoodPlanks(ctx, w, h, '#694023', '#361f0e', 501, 5),
      { repeatX: 1, repeatY: 1, fallbackHex: '#694023' },
    ),
  );

  const oakTex = trackTex(
    makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => drawWoodPlanks(ctx, w, h, '#a67b4d', '#6d4c2c', 502, 5),
      { repeatX: 1, repeatY: 1, fallbackHex: '#a67b4d' },
    ),
  );

  const chalkSchoolTex = trackTex(
    makeCanvasTexture(
      512,
      256,
      (ctx, w, h) =>
        drawChalkboard(
          ctx,
          w,
          h,
          "ST. JOSEPH'S CONVENT · CLASS",
          ['1. Karachi History (1862)', '2. Geometry: Right Triangles', '3. English Essay — Due Friday'],
          'school',
        ),
      { fallbackHex: '#1f3b2e' },
    ),
  );
  const chalkScienceTex = trackTex(
    makeCanvasTexture(
      512,
      256,
      (ctx, w, h) =>
        drawChalkboard(
          ctx,
          w,
          h,
          'PHYSICS & BOTANY NOTES',
          ['• Photosynthesis: CO₂ + H₂O → O₂', '• Archimedes Principle · Buoyancy', '• Lab Journals on Teacher Desk'],
          'science',
        ),
      { fallbackHex: '#1d3a2e' },
    ),
  );
  const chalkMusicTex = trackTex(
    makeCanvasTexture(
      512,
      256,
      (ctx, w, h) =>
        drawChalkboard(
          ctx,
          w,
          h,
          'CATHEDRAL CHOIR REHEARSAL',
          ['Hymn No. 42 · Key of G Major'],
          'music',
        ),
      { fallbackHex: '#1f3b2f' },
    ),
  );

  const noticeTex = trackTex(makeCanvasTexture(512, 280, drawNoticeboard, { fallbackHex: '#b4834e' }));
  const booksTex = trackTex(makeCanvasTexture(512, 512, drawBookSpines, { fallbackHex: '#593326' }));
  const rugCrimsonTex = trackTex(
    makeCanvasTexture(512, 384, (ctx, w, h) => drawWovenRug(ctx, w, h, '#7b2226', '#2c191a', '#d2ab58'), {
      fallbackHex: '#7b2226',
    }),
  );
  const rugEmeraldTex = trackTex(
    makeCanvasTexture(512, 384, (ctx, w, h) => drawWovenRug(ctx, w, h, '#1f4d36', '#162820', '#cbb06a'), {
      fallbackHex: '#1f4d36',
    }),
  );
  const rugNavyTex = trackTex(
    makeCanvasTexture(512, 384, (ctx, w, h) => drawWovenRug(ctx, w, h, '#22384f', '#14202d', '#d0b068'), {
      fallbackHex: '#22384f',
    }),
  );
  const clockTex = trackTex(makeCanvasTexture(256, 256, drawWallClock, { fallbackHex: '#f5efe0' }));
  const mapTex = trackTex(makeCanvasTexture(512, 340, drawVintageMap, { fallbackHex: '#dfd0a8' }));

  const signCache = new Map<string, THREE.MeshStandardMaterial>();
  const getRoomSignMaterial = (
    label: string,
    variant: 'school' | 'office' | 'washroom' | 'parish' = 'school',
  ): THREE.MeshStandardMaterial => {
    const key = `${variant}:${label}`;
    const existing = signCache.get(key);
    if (existing) return existing;
    const palette =
      variant === 'washroom'
        ? { bg: '#215d73', fg: '#f6fbff', bd: '#d5eaf4' }
        : variant === 'office'
          ? { bg: '#243a47', fg: '#f5ebd1', bd: '#cfa558' }
          : variant === 'parish'
            ? { bg: '#5a2220', fg: '#f8efd7', bd: '#d6ac59' }
            : { bg: '#254734', fg: '#f9f2dc', bd: '#cfa65a' };
    const tex = trackTex(drawRoomSignTexture(label, palette.bg, palette.fg, palette.bd));
    const mat = makeMat({ map: tex, roughness: 0.42, metalness: 0.1 }, `parish_sign_${label}`);
    signCache.set(key, mat);
    return mat;
  };

  return {
    terrazzoSchool: makeMat({ map: terrazzoSchoolTex, roughness: 0.42, metalness: 0.04 }, 'parish_terrazzo_school'),
    terrazzoOffice: makeMat({ map: terrazzoOfficeTex, roughness: 0.38, metalness: 0.06 }, 'parish_terrazzo_office'),
    woodFloor: makeMat({ map: woodFloorTex, roughness: 0.48, metalness: 0.04 }, 'parish_wood_floor'),
    washroomFloor: makeMat({ map: washFloorTex, roughness: 0.32, metalness: 0.06 }, 'parish_washroom_floor'),
    washroomWall: makeMat({ map: washWallTex, roughness: 0.28, metalness: 0.05 }, 'parish_washroom_wall'),
    schoolWallDado: makeMat({ map: schoolWallTex, roughness: 0.85 }, 'parish_wall_school_dado'),
    officeWallDado: makeMat({ map: officeWallTex, roughness: 0.82 }, 'parish_wall_office_dado'),
    rectoryWallDado: makeMat({ map: rectoryWallTex, roughness: 0.84 }, 'parish_wall_rectory_dado'),
    ceilingPlaster: makeMat({ color: '#f2eee4', roughness: 0.92 }, 'parish_ceiling_plaster'),
    teakWood: makeMat({ map: teakTex, roughness: 0.56 }, 'parish_teak_wood'),
    lightOak: makeMat({ map: oakTex, roughness: 0.58 }, 'parish_light_oak'),
    porcelain: makeMat({ color: '#f4f7f8', roughness: 0.18, metalness: 0.08 }, 'parish_porcelain'),
    steelCabinet: makeMat({ color: '#586764', roughness: 0.46, metalness: 0.55 }, 'parish_steel_cabinet'),
    mirror: makeMat({ color: '#b7cedb', roughness: 0.08, metalness: 0.92 }, 'parish_mirror'),
    chrome: makeMat({ color: '#d4dbe0', roughness: 0.2, metalness: 0.9 }, 'parish_chrome'),
    waterStream: makeMat(
      { color: '#78ccf0', transparent: true, opacity: 0.72, roughness: 0.1, emissive: '#3ea4cf', emissiveIntensity: 0.35 },
      'parish_water_stream',
    ),
    chalkboardSchool: makeMat({ map: chalkSchoolTex, roughness: 0.84 }, 'parish_chalkboard_school'),
    chalkboardScience: makeMat({ map: chalkScienceTex, roughness: 0.84 }, 'parish_chalkboard_science'),
    chalkboardMusic: makeMat({ map: chalkMusicTex, roughness: 0.84 }, 'parish_chalkboard_music'),
    noticeboard: makeMat({ map: noticeTex, roughness: 0.88 }, 'parish_noticeboard'),
    bookshelfSpines: makeMat({ map: booksTex, roughness: 0.75 }, 'parish_bookshelf_spines'),
    rugCrimson: makeMat({ map: rugCrimsonTex, roughness: 0.92 }, 'parish_rug_crimson'),
    rugEmerald: makeMat({ map: rugEmeraldTex, roughness: 0.92 }, 'parish_rug_emerald'),
    rugNavy: makeMat({ map: rugNavyTex, roughness: 0.92 }, 'parish_rug_navy'),
    wallClock: makeMat({ map: clockTex, roughness: 0.35 }, 'parish_wall_clock'),
    framedMap: makeMat({ map: mapTex, roughness: 0.65 }, 'parish_framed_map'),
    stageCurtain: makeMat({ color: '#6b1922', roughness: 0.94 }, 'parish_stage_curtain'),
    plantFoliage: makeMat({ color: '#2e6b36', roughness: 0.78 }, 'parish_plant_foliage'),
    terracottaPot: makeMat({ color: '#a85a3a', roughness: 0.82 }, 'parish_terracotta_pot'),
    paperWhite: makeMat({ color: '#f4f0e5', roughness: 0.88 }, 'parish_paper_white'),
    stallPartition: makeMat({ color: '#d0dee2', roughness: 0.52 }, 'parish_stall_partition'),
    bankerShade: makeMat({ color: '#1b6d3c', emissive: '#1e7540', emissiveIntensity: 0.55, roughness: 0.25 }, 'parish_banker_shade'),
    getRoomSignMaterial,
    allMaterials,
    allTextures,
    dispose: () => {
      for (const t of allTextures) t.dispose();
      for (const m of allMaterials) m.dispose();
    },
  };
}
