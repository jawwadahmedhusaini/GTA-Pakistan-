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
  const { repeatX = 1, repeatY = 1, fallbackHex = '#dcd6ca', srgb = true } = opts;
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

export interface EmpressViewInteriorMaterials {
  barberPoleMat: THREE.MeshStandardMaterial;
  pharmacyCrossMat: THREE.MeshStandardMaterial;
  medicineShelfMat: THREE.MeshStandardMaterial;
  spiceBinsMat: THREE.MeshStandardMaterial;
  hardwarePegMat: THREE.MeshStandardMaterial;
  paintTinsMat: THREE.MeshStandardMaterial;
  photoBackdropMat: THREE.MeshStandardMaterial;
  portraitWallMat: THREE.MeshStandardMaterial;
  dryCleanSleevesMat: THREE.MeshStandardMaterial;
  lobbyDirectoryMat: THREE.MeshStandardMaterial;
  allMaterials: THREE.Material[];
  allTextures: THREE.Texture[];
}

export function createEmpressViewInteriorMaterials(): EmpressViewInteriorMaterials {
  const allTextures: THREE.Texture[] = [];
  const allMaterials: THREE.Material[] = [];
  const regT = (t: THREE.Texture) => { allTextures.push(t); return t; };
  const regM = (m: THREE.MeshStandardMaterial) => { allMaterials.push(m); return m; };

  // 1. Classic spinning red-white-blue barber pole stripes
  const barberPoleMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_barber_pole',
    map: regT(makeCanvasTex(128, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      for (let i = -h; i < h * 2; i += 44) {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i + 40); ctx.lineTo(w, i + 58); ctx.lineTo(0, i + 18); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#1d4ed8';
        ctx.beginPath(); ctx.moveTo(0, i + 22); ctx.lineTo(w, i + 62); ctx.lineTo(w, i + 76); ctx.lineTo(0, i + 36); ctx.closePath(); ctx.fill();
      }
    }, { repeatX: 1, repeatY: 2, fallbackHex: '#d9d9e0' })),
    roughness: 0.18,
  }));

  // 2. Glowing green medical cross
  const pharmacyCrossMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_pharmacy_cross',
    color: new THREE.Color('#22c55e'),
    emissive: new THREE.Color('#16a34a'),
    emissiveIntensity: 1.45,
    roughness: 0.25,
  }));

  // 3. Allopathic medicine boxes & pill bottles wall rack
  const medicineShelfMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_medicine_shelf',
    map: regT(makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#e5ecea';
      ctx.fillRect(0, 0, w, h);
      const pal = ['#0ea5e9', '#10b981', '#f97316', '#ef4444', '#6366f1', '#ffffff', '#f59e0b'];
      const rng = mulberry32(434441);
      for (let r = 0; r < 5; r++) {
        const y = r * (h / 5) + 6;
        for (let x = 6; x < w - 10; x += 20) {
          ctx.fillStyle = pal[Math.floor(rng() * pal.length)];
          ctx.fillRect(x, y + 6, 16, h / 5 - 16);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(x + 2, y + 12, 12, 5);
        }
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(0, (r + 1) * (h / 5) - 5, w, 5);
      }
    }, { fallbackHex: '#c8d6d2' })),
    roughness: 0.45,
  }));

  // 4. Vivid spice & nut bins (turmeric, chili, cardamom, saffron, cashews, raisins)
  const spiceBinsMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_spice_bins',
    map: regT(makeCanvasTex(256, 128, (ctx, w, h) => {
      const fills = ['#eab308', '#dc2626', '#65a30d', '#f97316', '#d6b47c', '#7c2d12'];
      const rng = mulberry32(434442);
      const bw = w / 3;
      const bh = h / 2;
      fills.forEach((col, i) => {
        const x = (i % 3) * bw;
        const y = Math.floor(i / 3) * bh;
        ctx.fillStyle = col;
        ctx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
        for (let k = 0; k < 55; k++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.16)';
          ctx.fillRect(x + 8 + rng() * (bw - 16), y + 8 + rng() * (bh - 16), 4, 3);
        }
        ctx.strokeStyle = '#3b2414';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 2, y + 2, bw - 4, bh - 4);
      });
    }, { fallbackHex: '#c48f38' })),
    roughness: 0.82,
  }));

  // 5. Mehran Hardware tool pegboard
  const hardwarePegMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_hardware_peg',
    map: regT(makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#4b3b2a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#9ca3af';
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 6; c++) {
          const x = 18 + c * 38;
          const y = 20 + r * 78;
          ctx.fillRect(x, y, 10, 48);
          ctx.fillStyle = r === 1 ? '#eab308' : '#cbd5e1';
          ctx.fillRect(x - 6, y, 22, 14);
          ctx.fillStyle = '#9ca3af';
        }
      }
    }, { fallbackHex: '#5c4b3a' })),
    roughness: 0.65,
  }));

  // 6. Enamel paint tins shelf
  const paintTinsMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_paint_tins',
    map: regT(makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#2d2926';
      ctx.fillRect(0, 0, w, h);
      const cols = ['#ef4444', '#eab308', '#3b82f6', '#22c55e', '#f97316', '#f8fafc'];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 5; c++) {
          ctx.fillStyle = cols[(r + c) % cols.length];
          ctx.fillRect(10 + c * 48, 12 + r * 62, 36, 44);
          ctx.fillStyle = '#e5e7eb';
          ctx.fillRect(10 + c * 48, 10 + r * 62, 36, 5);
        }
        ctx.fillStyle = '#6b5344';
        ctx.fillRect(0, (r + 1) * 62 - 3, w, 6);
      }
    }, { fallbackHex: '#5e5045' })),
    roughness: 0.42,
    metalness: 0.3,
  }));

  // 7. Photo studio soft-blue passport portrait backdrop & portrait wall
  const photoBackdropMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_photo_backdrop',
    map: regT(makeCanvasTex(256, 256, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, 180);
      g.addColorStop(0, '#93c5fd');
      g.addColorStop(1, '#1e3a8a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }, { fallbackHex: '#3b82f6' })),
    roughness: 0.85,
  }));

  const portraitWallMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_portrait_wall',
    map: regT(makeCanvasTex(256, 192, (ctx, w, h) => {
      ctx.fillStyle = '#e8e2d5';
      ctx.fillRect(0, 0, w, h);
      const bgs = ['#3b82f6', '#d6b47c', '#14532d', '#4c1d95', '#7f1d1d', '#0f766e'];
      for (let i = 0; i < 6; i++) {
        const x = 16 + (i % 3) * 80;
        const y = 16 + Math.floor(i / 3) * 86;
        ctx.fillStyle = '#3b2416';
        ctx.fillRect(x, y, 64, 72);
        ctx.fillStyle = bgs[i];
        ctx.fillRect(x + 6, y + 6, 52, 60);
        // Silhouette head/shoulders
        ctx.fillStyle = '#f3d2b3';
        ctx.beginPath(); ctx.arc(x + 32, y + 28, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(x + 18, y + 40, 28, 22);
      }
    }, { fallbackHex: '#cfc7b8' })),
    roughness: 0.55,
  }));

  // 8. Pakistan Dry Cleaners hanging pressed suits in plastic sleeves
  const dryCleanSleevesMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_dryclean_sleeves',
    map: regT(makeCanvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(0, 0, w, h);
      const suits = ['#1e293b', '#475569', '#312e81', '#7c2d12', '#f1f5f9', '#365314'];
      for (let i = 0; i < 6; i++) {
        const x = 8 + i * 40;
        ctx.fillStyle = suits[i];
        ctx.fillRect(x, 14, 30, 96);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(x - 2, 12, 34, 104);
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 6, w, 6);
    }, { fallbackHex: '#4b5563' })),
    roughness: 0.35,
  }));

  // 9. Empress View Lobby Directory Board
  const lobbyDirectoryMat = regM(new THREE.MeshStandardMaterial({
    name: 'ev_lobby_directory',
    map: regT(makeCanvasTex(512, 320, (ctx, w, h) => {
      ctx.fillStyle = '#202634';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 10;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f5d27a';
      ctx.font = 'bold 24px Georgia, serif';
      ctx.fillText('EMPRESS VIEW · SADDAR', w * 0.5, 42);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '13px monospace';
      ctx.fillText('COMMERCIAL PODIUM & APARTMENT TOWER DIRECTORY', w * 0.5, 66);
      const rows = [
        ['FRONT LEFT', 'Al-Noor Barber Salon & Hot Shave'],
        ['FRONT RIGHT', 'Empress Tailors · Sherwanis & Suits'],
        ['MID LEFT', 'Karachi Medical Store (Pharmacy)'],
        ['MID RIGHT', 'Saddar Photo Studio · Portraits'],
        ['REAR LEFT', 'Pakistan Dry Cleaners & Steam Press'],
        ['REAR RIGHT', 'Mehran Hardware · Tools & Paint'],
        ['FAR WING', 'Naseem Spice & Nut · Zia Electronics'],
        ['CENTER', 'Security Desk · Lifts (1–11) · WC'],
      ];
      rows.forEach(([z, n], i) => {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#eab308';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(z, 34, 108 + i * 24);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '14px sans-serif';
        ctx.fillText(n, 154, 108 + i * 24);
      });
    }, { fallbackHex: '#202634' })),
    roughness: 0.4,
  }));

  return {
    barberPoleMat,
    pharmacyCrossMat,
    medicineShelfMat,
    spiceBinsMat,
    hardwarePegMat,
    paintTinsMat,
    photoBackdropMat,
    portraitWallMat,
    dryCleanSleevesMat,
    lobbyDirectoryMat,
    allMaterials,
    allTextures,
  };
}
