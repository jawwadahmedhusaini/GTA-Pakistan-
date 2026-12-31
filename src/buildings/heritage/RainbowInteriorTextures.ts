import * as THREE from 'three';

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

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  opts: { repeatX?: number; repeatY?: number; fallbackHex?: string; srgb?: boolean } = {},
): THREE.Texture {
  const { repeatX = 1, repeatY = 1, fallbackHex = '#d8d4ca', srgb = true } = opts;
  if (typeof document === 'undefined') {
    const col = new THREE.Color(fallbackHex);
    const data = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      data[i * 4 + 0] = Math.round(col.r * 255);
      data[i * 4 + 1] = Math.round(col.g * 255);
      data[i * 4 + 2] = Math.round(col.b * 255);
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
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeatX === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = repeatY === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface RainbowInteriorMaterials {
  plazaFloor: THREE.MeshStandardMaterial;
  concreteWall: THREE.MeshStandardMaterial;
  darkGranite: THREE.MeshStandardMaterial;
  dvdRackMat: THREE.MeshStandardMaterial;
  cassetteRackMat: THREE.MeshStandardMaterial;
  dryFruitBinsMat: THREE.MeshStandardMaterial;
  shirtRackMat: THREE.MeshStandardMaterial;
  pegboardMat: THREE.MeshStandardMaterial;
  elevatorDoorsMat: THREE.MeshStandardMaterial;
  directoryBoardMat: THREE.MeshStandardMaterial;
  vhsTransferSign: THREE.MeshStandardMaterial;
  posterLollywood: THREE.MeshStandardMaterial;
  posterHollywood: THREE.MeshStandardMaterial;
  posterPtv: THREE.MeshStandardMaterial;
  arcadeMarquee1: THREE.MeshStandardMaterial;
  arcadeMarquee2: THREE.MeshStandardMaterial;
  crtScreenGame: THREE.MeshStandardMaterial;
  crtScreenMovie: THREE.MeshStandardMaterial;
  neonGaming: THREE.MeshStandardMaterial;
  neonCyan: THREE.MeshStandardMaterial;
  neonWarm: THREE.MeshStandardMaterial;
  neonRed: THREE.MeshStandardMaterial;
  shopSign: (title: string, sub: string, bg: string, border: string, accent: string) => THREE.MeshStandardMaterial;
  allMaterials: THREE.Material[];
  allTextures: THREE.Texture[];
}

export function createRainbowInteriorMaterials(): RainbowInteriorMaterials {
  const allTextures: THREE.Texture[] = [];
  const allMaterials: THREE.Material[] = [];
  const regT = (t: THREE.Texture) => { allTextures.push(t); return t; };
  const regM = (m: THREE.MeshStandardMaterial) => { allMaterials.push(m); return m; };

  // 1. Classic 1980s Karachi commercial plaza terrazzo/mosaic tile floor
  const plazaFloor = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_plaza_floor',
    map: regT(makeCanvasTex(512, 512, (ctx, w, h) => {
      const rng = mulberry32(198001);
      ctx.fillStyle = '#ddd7c9';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = ['#b8b2a2', '#958e7e', '#f2ede0', '#6d6b66'][Math.floor(rng() * 4)];
        ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 5, 2 + rng() * 5);
      }
      const step = w / 4;
      ctx.strokeStyle = '#686257';
      ctx.lineWidth = 4;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(w, i * step); ctx.stroke();
      }
      // Retro terracotta/teal corner diamond accents
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#7e302b' : '#244b57';
          ctx.beginPath();
          const cx = c * step, cy = r * step;
          ctx.moveTo(cx, cy - 11); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx, cy + 11); ctx.lineTo(cx - 11, cy);
          ctx.closePath(); ctx.fill();
        }
      }
    }, { repeatX: 12, repeatY: 6, fallbackHex: '#d4cec0' })),
    roughness: 0.34,
    metalness: 0.04,
  }));

  const concreteWall = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_int_concrete_wall',
    map: regT(makeCanvasTex(256, 256, (ctx, w, h) => {
      const rng = mulberry32(198002);
      ctx.fillStyle = '#e2ddd1';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(100,96,86,0.06)';
        ctx.fillRect(rng() * w, rng() * h, 18 + rng() * 48, 22 + rng() * 52);
      }
      // Lower washable ceramic grey-blue dado band
      ctx.fillStyle = '#485b6a';
      ctx.fillRect(0, h * 0.62, w, h * 0.38);
      ctx.fillStyle = '#2d3a45';
      ctx.fillRect(0, h * 0.6, w, 8);
      ctx.fillRect(0, h - 14, w, 14);
    }, { repeatX: 4, repeatY: 1, fallbackHex: '#c8c4ba' })),
    roughness: 0.72,
  }));

  const darkGranite = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_int_granite',
    color: new THREE.Color('#2d3138'),
    roughness: 0.28,
    metalness: 0.14,
  }));

  // 2. Colorful wall-to-wall DVD / VHS movie sleeve rack
  const dvdRackMat = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_dvd_rack_tex',
    map: regT(makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#181a20';
      ctx.fillRect(0, 0, w, h);
      const cols = ['#d92d20', '#2e90fa', '#f79009', '#12b76a', '#9e77ed', '#ec4a0a', '#f2f4f7', '#06aed4', '#ee46bc'];
      const rng = mulberry32(198003);
      for (let row = 0; row < 5; row++) {
        const y = row * (h / 5) + 6;
        const bh = h / 5 - 12;
        for (let x = 4; x < w - 8; x += 14) {
          ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
          ctx.fillRect(x, y, 12, bh);
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.fillRect(x + 2, y + 6, 8, 4);
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.fillRect(x + 2, y + bh - 8, 8, 5);
        }
        ctx.fillStyle = '#3a3f4a';
        ctx.fillRect(0, (row + 1) * (h / 5) - 5, w, 5);
      }
    }, { fallbackHex: '#353844' })),
    roughness: 0.45,
  }));

  // 3. Retro audio cassette & vinyl jacket rack
  const cassetteRackMat = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_cassette_rack_tex',
    map: regT(makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#241c2f';
      ctx.fillRect(0, 0, w, h);
      const pal = ['#e8a838', '#c63d2f', '#365486', '#4c7c59', '#d9d3c3', '#994d6e'];
      const rng = mulberry32(198004);
      for (let r = 0; r < 6; r++) {
        const y = r * (h / 6) + 5;
        for (let c = 0; c < 6; c++) {
          const x = c * (w / 6) + 4;
          ctx.fillStyle = pal[Math.floor(rng() * pal.length)];
          ctx.fillRect(x, y, w / 6 - 8, h / 6 - 10);
          // Vinyl disc circle or cassette window
          ctx.fillStyle = '#18181b';
          if (r < 2) {
            ctx.beginPath(); ctx.arc(x + 17, y + 16, 11, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#e8a838';
            ctx.beginPath(); ctx.arc(x + 17, y + 16, 3.5, 0, Math.PI * 2); ctx.fill();
          } else {
            ctx.fillRect(x + 4, y + 8, 26, 10);
          }
        }
      }
    }, { fallbackHex: '#362d42' })),
    roughness: 0.5,
  }));

  // 4. Dry fruit bins (pistachios, almonds, walnuts, figs, dates, raisins)
  const dryFruitBinsMat = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_dry_fruit_bins',
    map: regT(makeCanvasTex(256, 128, (ctx, w, h) => {
      const fills = [
        { bg: '#c7a474', dot: '#a87d44' }, // Almonds
        { bg: '#95b262', dot: '#6e8a3c' }, // Pistachios
        { bg: '#8c5e3a', dot: '#5d391e' }, // Walnuts
        { bg: '#5a3228', dot: '#3a1b14' }, // Dates
        { bg: '#d6a456', dot: '#ab7a32' }, // Raisins
        { bg: '#9b745c', dot: '#734e38' }, // Dried Figs
      ];
      const rng = mulberry32(198005);
      const bw = w / 3;
      const bh = h / 2;
      fills.forEach((f, i) => {
        const x = (i % 3) * bw;
        const y = Math.floor(i / 3) * bh;
        ctx.fillStyle = f.bg;
        ctx.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        for (let k = 0; k < 65; k++) {
          ctx.fillStyle = f.dot;
          ctx.beginPath();
          ctx.ellipse(x + 8 + rng() * (bw - 16), y + 8 + rng() * (bh - 16), 5, 3, rng() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = '#3e2718';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 2, y + 2, bw - 4, bh - 4);
      });
    }, { fallbackHex: '#9c7d52' })),
    roughness: 0.78,
  }));

  // 5. Colorful hanging shirts / kurtas / denim rack texture
  const shirtRackMat = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_shirt_rack',
    map: regT(makeCanvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#20242c';
      ctx.fillRect(0, 0, w, h);
      const cols = ['#1f4b82', '#d94841', '#f0e7d5', '#2a7b6f', '#e8a234', '#495057', '#6c3c6e', '#36588a'];
      for (let i = 0; i < 8; i++) {
        const x = i * (w / 8) + 3;
        ctx.fillStyle = cols[i];
        ctx.fillRect(x, 12, w / 8 - 6, h - 18);
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.fillRect(x + 4, 12, 4, h - 18);
      }
      ctx.fillStyle = '#cfd4dc';
      ctx.fillRect(0, 6, w, 6);
    }, { fallbackHex: '#485a70' })),
    roughness: 0.78,
  }));

  // 6. Electronics pegboard (cables, chargers, CCTV domes, speaker cones)
  const pegboardMat = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_elec_pegboard',
    map: regT(makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#2c3440';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1b2028';
      for (let y = 12; y < h; y += 16) {
        for (let x = 12; x < w; x += 16) {
          ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
        }
      }
      // Hanging cable packs & speaker cones
      const packs = ['#eab308', '#3b82f6', '#ef4444', '#22c55e', '#f8fafc'];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = packs[(r + c) % packs.length];
          ctx.fillRect(16 + c * 58, 20 + r * 78, 42, 54);
          ctx.fillStyle = '#111827';
          ctx.fillRect(22 + c * 58, 34 + r * 78, 30, 32);
        }
      }
    }, { fallbackHex: '#333e4c' })),
    roughness: 0.62,
  }));

  // 7. Brushed stainless double elevator doors w/ floor strip
  const elevatorDoorsMat = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_elevator_doors',
    map: regT(makeCanvasTex(256, 384, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#9aa2ab');
      g.addColorStop(0.45, '#d5dbe0');
      g.addColorStop(0.5, '#2b3036');
      g.addColorStop(0.55, '#cfd5dc');
      g.addColorStop(1, '#8d959e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1c2026';
      ctx.fillRect(0, 0, w, 46);
      ctx.fillStyle = '#ff9c33';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('▲  G  ·  1-10', w * 0.5, 30);
    }, { fallbackHex: '#aeb6be' })),
    roughness: 0.25,
    metalness: 0.8,
  }));

  // 8. Directory Board
  const directoryBoardMat = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_directory_board',
    map: regT(makeCanvasTex(512, 320, (ctx, w, h) => {
      ctx.fillStyle = '#14223a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 10;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd15c';
      ctx.font = 'bold 25px sans-serif';
      ctx.fillText('RAINBOW CENTRE · EST. 1980', w * 0.5, 42);
      ctx.fillStyle = '#93c5fd';
      ctx.font = '13px monospace';
      ctx.fillText('GROUND FLOOR ENTERTAINMENT & BAZAAR GUIDE', w * 0.5, 66);
      const rows = [
        ['LEFT FRONT', 'Sajid DVD, Console Games & Arcade'],
        ['LEFT REAR', 'Gulshan Music · CD & VHS-to-USB'],
        ['FAR LEFT', 'Rainbow Electronics & CCTV Workshop'],
        ['CENTER', 'Info Kiosk · Lifts & Stairwell (1–10)'],
        ['RIGHT FRONT', 'Mehran Watch House · Clocks & Repair'],
        ['FAR RIGHT', 'Al-Karim Dry Fruits & Gift Boxes'],
        ['RIGHT REAR', 'Sadaf Garments & Khyber Chai Cafe'],
        ['REAR LEFT', 'Public Tiled Washroom (WC)'],
      ];
      rows.forEach(([z, n], i) => {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#facc15';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(z, 36, 106 + i * 24);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '15px sans-serif';
        ctx.fillText(n, 152, 106 + i * 24);
      });
    }, { fallbackHex: '#16243d' })),
    roughness: 0.35,
  }));

  const makePoster = (title: string, sub: string, c1: string, c2: string, accent: string) =>
    regM(new THREE.MeshStandardMaterial({
      name: `rainbow_poster_${title.replace(/\W+/g, '_').toLowerCase()}`,
      map: regT(makeCanvasTex(256, 360, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, c1);
        g.addColorStop(1, c2);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 8;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        // Film reel / burst emblem
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.arc(w * 0.5, 145, 58, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c1;
        ctx.beginPath(); ctx.arc(w * 0.5, 145, 34, 0, Math.PI * 2); ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(title, w * 0.5, 258);
        ctx.fillStyle = accent;
        ctx.font = 'bold 15px monospace';
        ctx.fillText(sub, w * 0.5, 294);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = '12px sans-serif';
        ctx.fillText('NOW ON VHS · VCD · DVD', w * 0.5, 326);
      }, { fallbackHex: c1 })),
      roughness: 0.42,
    }));

  const makeMarquee = (title: string, bg: string, fg: string) =>
    regM(new THREE.MeshStandardMaterial({
      name: `rainbow_marq_${title.replace(/\W+/g, '_').toLowerCase()}`,
      map: regT(makeCanvasTex(256, 64, (ctx, w, h) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = fg;
        ctx.lineWidth = 5;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = fg;
        ctx.font = 'bold 24px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, w * 0.5, h * 0.5);
      }, { fallbackHex: bg })),
      emissive: new THREE.Color(fg),
      emissiveIntensity: 0.85,
      roughness: 0.25,
    }));

  const makeScreen = (label: string, bg: string, fg: string) =>
    regM(new THREE.MeshStandardMaterial({
      name: `rainbow_crt_${label.replace(/\W+/g, '_').toLowerCase()}`,
      map: regT(makeCanvasTex(256, 192, (ctx, w, h) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = fg;
        ctx.fillRect(28, 36, 200, 14);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, w * 0.5, 108);
        ctx.fillStyle = '#fde047';
        ctx.font = '14px monospace';
        ctx.fillText('PRESS START', w * 0.5, 148);
      }, { fallbackHex: bg })),
      emissive: new THREE.Color(fg),
      emissiveIntensity: 0.65,
      roughness: 0.16,
    }));

  const shopSign = (title: string, sub: string, bg: string, border: string, accent: string) =>
    regM(new THREE.MeshStandardMaterial({
      name: `rainbow_sign_${title.replace(/\W+/g, '_').toLowerCase()}`,
      map: regT(makeCanvasTex(384, 96, (ctx, w, h) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 7;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.textAlign = 'center';
        ctx.fillStyle = accent;
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(title, w * 0.5, 44);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(sub, w * 0.5, 74);
      }, { fallbackHex: bg })),
      emissive: new THREE.Color(border),
      emissiveIntensity: 0.25,
      roughness: 0.35,
    }));

  const neonGaming = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_neon_gaming',
    color: new THREE.Color('#22d3ee'),
    emissive: new THREE.Color('#06b6d4'),
    emissiveIntensity: 1.5,
    roughness: 0.2,
  }));
  const neonCyan = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_tube_cool',
    color: new THREE.Color('#f4faff'),
    emissive: new THREE.Color('#d8eeff'),
    emissiveIntensity: 1.6,
    roughness: 0.2,
  }));
  const neonWarm = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_lamp_warm',
    color: new THREE.Color('#fff2d4'),
    emissive: new THREE.Color('#ffbd5c'),
    emissiveIntensity: 1.5,
    roughness: 0.22,
  }));
  const neonRed = regM(new THREE.MeshStandardMaterial({
    name: 'rainbow_neon_red',
    color: new THREE.Color('#fb7185'),
    emissive: new THREE.Color('#e11d48'),
    emissiveIntensity: 1.4,
    roughness: 0.22,
  }));

  const vhsTransferSign = shopSign(
    'VHS → USB / DVD',
    'CONVERT OLD WEDDING TAPES · EST. 1984',
    '#2a163d',
    '#f59e0b',
    '#fde68a',
  );

  return {
    plazaFloor,
    concreteWall,
    darkGranite,
    dvdRackMat,
    cassetteRackMat,
    dryFruitBinsMat,
    shirtRackMat,
    pegboardMat,
    elevatorDoorsMat,
    directoryBoardMat,
    vhsTransferSign,
    posterLollywood: makePoster('LOLLYWOOD', 'CLASSIC CINEMA', '#7c1d21', '#250a0d', '#facc15'),
    posterHollywood: makePoster('BLOCKBUSTER', 'ACTION & SCI-FI', '#10315c', '#071426', '#38bdf8'),
    posterPtv: makePoster('PTV DRAMAS', 'GOLDEN ARCHIVE', '#174234', '#081b15', '#fbbf24'),
    arcadeMarquee1: makeMarquee('FIGHTER PRO', '#111827', '#22d3ee'),
    arcadeMarquee2: makeMarquee('STAR GALAXY', '#2e1065', '#f472b6'),
    crtScreenGame: makeScreen('PLAYER 1', '#0f172a', '#22d3ee'),
    crtScreenMovie: makeScreen('KARACHI 88', '#1e1b4b', '#f59e0b'),
    neonGaming,
    neonCyan,
    neonWarm,
    neonRed,
    shopSign,
    allMaterials,
    allTextures,
  };
}
