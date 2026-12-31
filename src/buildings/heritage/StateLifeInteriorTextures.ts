import * as THREE from 'three';

export interface StateLifeInteriorMaterialPack {
  verdeTerrazzoFloor: THREE.MeshStandardMaterial;
  travertineDadoWall: THREE.MeshStandardMaterial;
  stateLifeEmblemWall: THREE.MeshStandardMaterial;
  elevatorStainless: THREE.MeshStandardMaterial;
  elevatorFloorPanel: THREE.MeshStandardMaterial;
  bankTellerGrille: THREE.MeshStandardMaterial;
  sindhCommercialMap: THREE.MeshStandardMaterial;
  leatherRackDisplay: THREE.MeshStandardMaterial;
  opticsEyeChart: THREE.MeshStandardMaterial;
  watchVitrineDisplay: THREE.MeshStandardMaterial;
  bookShelvesWall: THREE.MeshStandardMaterial;
  pharmaDispensaryWall: THREE.MeshStandardMaterial;
  bakeryPastryCase: THREE.MeshStandardMaterial;
  tailorWoolWall: THREE.MeshStandardMaterial;
  darkGraniteCounter: THREE.MeshStandardMaterial;
  emeraldLeather: THREE.MeshStandardMaterial;
  darkGlassPartition: THREE.MeshStandardMaterial;
  allMaterials: THREE.Material[];
  ownedTextures: THREE.Texture[];
}

function makeCanvas(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.Texture {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) {
      draw(ctx);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    }
  }
  const data = new Uint8Array(4 * 4 * 4).fill(185);
  const dt = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat);
  dt.colorSpace = THREE.SRGBColorSpace;
  dt.needsUpdate = true;
  return dt;
}

export function createStateLifeInteriorMaterials(): StateLifeInteriorMaterialPack {
  const ownedTextures: THREE.Texture[] = [];
  const reg = (t: THREE.Texture) => { ownedTextures.push(t); return t; };

  // 1. Polished Verde-Green & Cream Corporate Terrazzo Tile Floor
  const floorTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#e2ded0';
    ctx.fillRect(0, 0, 256, 256);
    // Emerald border inlays
    ctx.fillStyle = '#184434';
    ctx.fillRect(0, 0, 256, 12);
    ctx.fillRect(0, 244, 256, 12);
    ctx.fillRect(0, 0, 12, 256);
    ctx.fillRect(244, 0, 12, 256);
    const chips = ['#235a44', '#a89f8b', '#505c56', '#f2efe4', '#8e8470'];
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = chips[i % chips.length];
      const x = 14 + ((i * 67) % 228);
      const y = 14 + ((i * 43 + Math.floor(i / 7) * 23) % 228);
      ctx.fillRect(x, y, 2 + (i % 4), 2 + ((i + 1) % 3));
    }
    ctx.strokeStyle = '#9b9586';
    ctx.lineWidth = 2;
    ctx.strokeRect(128, 12, 1, 232);
    ctx.strokeRect(12, 128, 232, 1);
  }, 10, 6));

  // 2. Corporate Travertine Wall Panels with Bronze Reveal Trim
  const wallTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#dcd4c0';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) {
      ctx.fillStyle = y % 128 === 0 ? 'rgba(200,190,165,0.22)' : 'rgba(245,240,226,0.2)';
      ctx.fillRect(0, y, 256, 62);
      ctx.fillStyle = '#8b7346';
      ctx.fillRect(0, y + 62, 256, 2);
    }
    // Lower dark granite dado skirt
    ctx.fillStyle = '#242928';
    ctx.fillRect(0, 200, 256, 56);
    ctx.fillStyle = '#c49d4c';
    ctx.fillRect(0, 196, 256, 4);
  }, 4, 1));

  // 3. Backlit "STATE LIFE INSURANCE CORP — KARACHI CENTRAL ZONE" Atrium Wall Emblem
  const emblemTex = reg(makeCanvas(512, 256, (ctx) => {
    ctx.fillStyle = '#0b3829';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#d9b55c';
    ctx.lineWidth = 6;
    ctx.strokeRect(16, 16, 480, 224);
    ctx.strokeStyle = 'rgba(217,181,92,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, 456, 200);
    // Crescent & star corporate seal
    ctx.fillStyle = '#e5c166';
    ctx.beginPath();
    ctx.arc(256, 76, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b3829';
    ctx.beginPath();
    ctx.arc(264, 72, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6efd8';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('STATE LIFE', 256, 146);
    ctx.fillStyle = '#e5c166';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('INSURANCE CORPORATION OF PAKISTAN', 256, 178);
    ctx.fillStyle = '#a8dbc2';
    ctx.font = '13px monospace';
    ctx.fillText('BUILDING NO. 11 • KARACHI CENTRAL ZONE', 256, 206);
  }));

  // 4. Brushed Stainless Elevator Doors
  const elevTex = reg(makeCanvas(128, 256, (ctx) => {
    ctx.fillStyle = '#8b9398';
    ctx.fillRect(0, 0, 128, 256);
    for (let y = 0; y < 256; y += 3) {
      ctx.fillStyle = y % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(0, y, 128, 2);
    }
    ctx.fillStyle = '#2c3236';
    ctx.fillRect(62, 0, 4, 256);
    ctx.strokeStyle = '#52585d';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 252);
  }));

  // 5. Elevator Floor Indicator Transom
  const floorIndTex = reg(makeCanvas(128, 48, (ctx) => {
    ctx.fillStyle = '#181c20';
    ctx.fillRect(0, 0, 128, 48);
    ctx.strokeStyle = '#c8a24c';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 120, 40);
    ctx.fillStyle = '#ffbf48';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('G  1  2..9', 64, 31);
  }));

  // 6. Bank Security Teller Grille
  const bankGrilleTex = reg(makeCanvas(256, 128, (ctx) => {
    ctx.fillStyle = 'rgba(20,52,40,0.22)';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#d4b262';
    for (let x = 16; x < 256; x += 24) {
      ctx.fillRect(x, 0, 4, 128);
    }
    ctx.fillRect(0, 24, 256, 4);
    ctx.fillRect(0, 100, 256, 4);
  }));

  // 7. Sindh Commercial Network Wall Map
  const sindhMapTex = reg(makeCanvas(256, 192, (ctx) => {
    ctx.fillStyle = '#f2ead4';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = '#144434';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 240, 176);
    ctx.strokeStyle = '#2d6898';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(42, 160); ctx.quadraticCurveTo(96, 108, 176, 36);
    ctx.stroke();
    ctx.fillStyle = '#b43828';
    for (const [cx, cy] of [[48, 152], [94, 122], [134, 84], [176, 48]]) {
      ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#144434';
    ctx.font = 'bold 12px serif';
    ctx.fillText('KARACHI - SINDH BANKING GRID', 26, 28);
  }));

  // 8. Zainab Leather Goods Wall Display
  const leatherTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#3c2416';
    ctx.fillRect(0, 0, 256, 256);
    const hideCols = ['#5a2e16', '#241a16', '#7a4220', '#482818'];
    for (let r = 0; r < 2; r++) {
      ctx.fillStyle = '#b89448';
      ctx.fillRect(0, 28 + r * 124, 256, 5);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = hideCols[(r + i) % hideCols.length];
        ctx.fillRect(14 + i * 60, 36 + r * 124, 46, 84);
        ctx.fillStyle = '#d4aa54';
        ctx.fillRect(32 + i * 60, 52 + r * 124, 10, 6);
      }
    }
  }));

  // 9. Victoria Optics Snellen Eye-Chart & Frame Display
  const opticsTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#1e3248';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.fillStyle = '#141c24';
    ctx.textAlign = 'center';
    ctx.font = 'bold 42px monospace'; ctx.fillText('E', 128, 62);
    ctx.font = 'bold 28px monospace'; ctx.fillText('F P', 128, 102);
    ctx.font = 'bold 20px monospace'; ctx.fillText('T O Z', 128, 136);
    ctx.font = 'bold 14px monospace'; ctx.fillText('L P E D', 128, 166);
    ctx.fillStyle = '#167458';
    ctx.fillRect(28, 186, 200, 6);
    ctx.fillStyle = '#1e3248';
    ctx.font = 'bold 12px sans-serif'; ctx.fillText('VICTORIA OPTICS CLINIC', 128, 222);
  }));

  // 10. Clifton Watch House Velvet Showcase
  const watchTex = reg(makeCanvas(256, 192, (ctx) => {
    ctx.fillStyle = '#1e2030';
    ctx.fillRect(0, 0, 256, 192);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        const cx = 36 + c * 60;
        const cy = 54 + r * 86;
        ctx.fillStyle = '#d4af37';
        ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f6f2e4';
        ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#181818';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 9); ctx.moveTo(cx, cy); ctx.lineTo(cx + 7, cy + 4); ctx.stroke();
      }
    }
  }));

  // 11. Karachi Book Corner Law/Accountancy Volumes Wall
  const booksTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#3c2516';
    ctx.fillRect(0, 0, 256, 256);
    const cols = ['#7a2024', '#1c4434', '#1e345c', '#8c5a20', '#4c2c52', '#265656'];
    for (let r = 0; r < 4; r++) {
      const sy = 56 + r * 60;
      ctx.fillStyle = '#5c3c24';
      ctx.fillRect(0, sy, 256, 8);
      let x = 8;
      for (let i = 0; i < 14; i++) {
        const bw = 11 + ((i + r) % 6);
        const bh = 36 + ((i * 3 + r) % 12);
        ctx.fillStyle = cols[(i + r * 2) % cols.length];
        ctx.fillRect(x, sy - bh, bw, bh);
        ctx.fillStyle = '#e4c472';
        ctx.fillRect(x + 2, sy - bh + 6, bw - 4, 3);
        x += bw + 3;
      }
    }
  }));

  // 12. Crescent Pharma Green-Cross Dispensary Rack
  const pharmaTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#eef4f2';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 3; r++) {
      const sy = 76 + r * 72;
      ctx.fillStyle = '#b4c4be';
      ctx.fillRect(0, sy, 256, 6);
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#187c54' : '#3278a8';
        ctx.fillRect(10 + i * 26, sy - 38, 18, 38);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(13 + i * 26, sy - 28, 12, 16);
      }
    }
    ctx.fillStyle = '#0e7448';
    ctx.fillRect(114, 14, 28, 10);
    ctx.fillRect(123, 5, 10, 28);
  }));

  // 13. Fawara Chai & Bakery Glass Pastry Display
  const pastryTex = reg(makeCanvas(256, 160, (ctx) => {
    ctx.fillStyle = '#2d241c';
    ctx.fillRect(0, 0, 256, 160);
    const treats = ['#d89844', '#c46438', '#f0d894', '#7a3c20'];
    for (let r = 0; r < 2; r++) {
      const sy = 72 + r * 72;
      ctx.fillStyle = '#a8c2c8';
      ctx.fillRect(0, sy, 256, 4);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = treats[(r + i) % treats.length];
        ctx.fillRect(16 + i * 38, sy - 26, 28, 22);
      }
    }
  }));

  // 14. Haroon Bespoke Tailors Wool Wall
  const tailorTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#2a1c16';
    ctx.fillRect(0, 0, 256, 256);
    const wools = ['#1f2a3c', '#3c3e44', '#263a30', '#4c382c', '#584e46', '#202632'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = wools[(r * 4 + c) % wools.length];
        ctx.fillRect(10 + c * 60, 12 + r * 80, 48, 62);
      }
    }
  }));

  const verdeTerrazzoFloor = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.34, metalness: 0.1 });
  const travertineDadoWall = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.72, side: THREE.DoubleSide });
  const stateLifeEmblemWall = new THREE.MeshStandardMaterial({
    map: emblemTex,
    roughness: 0.42,
    emissive: new THREE.Color(0x0b3829),
    emissiveMap: emblemTex,
    emissiveIntensity: 0.52,
  });
  const elevatorStainless = new THREE.MeshStandardMaterial({ map: elevTex, roughness: 0.3, metalness: 0.78 });
  const elevatorFloorPanel = new THREE.MeshStandardMaterial({
    map: floorIndTex,
    emissive: new THREE.Color(0xffb840),
    emissiveMap: floorIndTex,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const bankTellerGrille = new THREE.MeshStandardMaterial({ map: bankGrilleTex, transparent: true, opacity: 0.9, roughness: 0.35, metalness: 0.6 });
  const sindhCommercialMap = new THREE.MeshStandardMaterial({ map: sindhMapTex, roughness: 0.65 });
  const leatherRackDisplay = new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.58 });
  const opticsEyeChart = new THREE.MeshStandardMaterial({ map: opticsTex, roughness: 0.5, emissive: 0x1a2630, emissiveIntensity: 0.18 });
  const watchVitrineDisplay = new THREE.MeshStandardMaterial({ map: watchTex, roughness: 0.35, metalness: 0.25 });
  const bookShelvesWall = new THREE.MeshStandardMaterial({ map: booksTex, roughness: 0.85 });
  const pharmaDispensaryWall = new THREE.MeshStandardMaterial({ map: pharmaTex, roughness: 0.45 });
  const bakeryPastryCase = new THREE.MeshStandardMaterial({ map: pastryTex, roughness: 0.38 });
  const tailorWoolWall = new THREE.MeshStandardMaterial({ map: tailorTex, roughness: 0.88 });
  const darkGraniteCounter = new THREE.MeshStandardMaterial({ color: 0x242a28, roughness: 0.32, metalness: 0.18 });
  const emeraldLeather = new THREE.MeshStandardMaterial({ color: 0x124c38, roughness: 0.52 });
  const darkGlassPartition = new THREE.MeshStandardMaterial({ color: 0x9ac4c0, roughness: 0.16, metalness: 0.2, transparent: true, opacity: 0.45 });

  const allMaterials: THREE.Material[] = [
    verdeTerrazzoFloor,
    travertineDadoWall,
    stateLifeEmblemWall,
    elevatorStainless,
    elevatorFloorPanel,
    bankTellerGrille,
    sindhCommercialMap,
    leatherRackDisplay,
    opticsEyeChart,
    watchVitrineDisplay,
    bookShelvesWall,
    pharmaDispensaryWall,
    bakeryPastryCase,
    tailorWoolWall,
    darkGraniteCounter,
    emeraldLeather,
    darkGlassPartition,
  ];

  return {
    verdeTerrazzoFloor,
    travertineDadoWall,
    stateLifeEmblemWall,
    elevatorStainless,
    elevatorFloorPanel,
    bankTellerGrille,
    sindhCommercialMap,
    leatherRackDisplay,
    opticsEyeChart,
    watchVitrineDisplay,
    bookShelvesWall,
    pharmaDispensaryWall,
    bakeryPastryCase,
    tailorWoolWall,
    darkGraniteCounter,
    emeraldLeather,
    darkGlassPartition,
    allMaterials,
    ownedTextures,
  };
}
