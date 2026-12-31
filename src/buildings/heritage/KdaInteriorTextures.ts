import * as THREE from 'three';

export interface KdaInteriorMaterialPack {
  terrazzoFloor: THREE.MeshStandardMaterial;
  officePlasterDado: THREE.MeshStandardMaterial;
  filingCabinetOlive: THREE.MeshStandardMaterial;
  blueprintWallMap: THREE.MeshStandardMaterial;
  draftingSheet: THREE.MeshStandardMaterial;
  clothBoltWall: THREE.MeshStandardMaterial;
  suitingWoolWall: THREE.MeshStandardMaterial;
  zariBrocadeWall: THREE.MeshStandardMaterial;
  curtainSwagWall: THREE.MeshStandardMaterial;
  kilimRugBokhara: THREE.MeshStandardMaterial;
  kilimRugSindh: THREE.MeshStandardMaterial;
  hauzWater: THREE.MeshStandardMaterial;
  fountainJet: THREE.MeshStandardMaterial;
  frostedGlass: THREE.MeshStandardMaterial;
  terracottaPot: THREE.MeshStandardMaterial;
  jasmineLeaf: THREE.MeshStandardMaterial;
  bougainvilleaBloom: THREE.MeshStandardMaterial;
  courtyardBulb: THREE.MeshStandardMaterial;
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

export function createKdaInteriorMaterials(): KdaInteriorMaterialPack {
  const ownedTextures: THREE.Texture[] = [];
  const reg = (t: THREE.Texture) => { ownedTextures.push(t); return t; };

  // 1. Mid-century Karachi Government Mosaic Terrazzo Floor
  const terrazzoTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#ddd6c5';
    ctx.fillRect(0, 0, 256, 256);
    const chips = ['#7a7468', '#b8a98a', '#48524c', '#efe9dc', '#8f5f42'];
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = chips[i % chips.length];
      const x = (i * 73) % 256;
      const y = (i * 41 + Math.floor(i / 8) * 19) % 256;
      const s = 2 + (i % 5);
      ctx.fillRect(x, y, s, s - 1);
    }
    ctx.strokeStyle = '#9c927d';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 124);
    ctx.strokeRect(130, 2, 124, 124);
    ctx.strokeRect(2, 130, 124, 124);
    ctx.strokeRect(130, 130, 124, 124);
    ctx.strokeStyle = 'rgba(220,210,180,0.65)';
    ctx.lineWidth = 1;
    ctx.strokeRect(128, 0, 1, 256);
    ctx.strokeRect(0, 128, 256, 1);
  }, 6, 6));

  // 2. KDA Office Pale Cream Limewash + Teak Dado + Subtle Brass Strip
  const dadoTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#e8e2d0';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(190,178,150,0.08)' : 'rgba(255,252,240,0.1)';
      ctx.fillRect((i * 53) % 256, (i * 29) % 160, 32, 24);
    }
    ctx.fillStyle = '#533822';
    ctx.fillRect(0, 178, 256, 78);
    ctx.fillStyle = '#c8a254';
    ctx.fillRect(0, 172, 256, 6);
    ctx.strokeStyle = '#362314';
    ctx.lineWidth = 3;
    for (let x = 8; x < 256; x += 48) {
      ctx.strokeRect(x, 188, 38, 56);
    }
  }, 2, 1));

  // 3. Olive-Green Steel Government Filing Cabinet Front
  const cabinetTex = reg(makeCanvas(128, 256, (ctx) => {
    ctx.fillStyle = '#485442';
    ctx.fillRect(0, 0, 128, 256);
    for (let r = 0; r < 4; r++) {
      const y = 8 + r * 62;
      ctx.fillStyle = '#55634e';
      ctx.fillRect(8, y, 112, 54);
      ctx.strokeStyle = '#2c3528';
      ctx.lineWidth = 3;
      ctx.strokeRect(8, y, 112, 54);
      // Label holder & brass pull
      ctx.fillStyle = '#e8dfc4';
      ctx.fillRect(42, y + 10, 44, 12);
      ctx.strokeStyle = '#b49246';
      ctx.strokeRect(42, y + 10, 44, 12);
      ctx.fillStyle = '#c8a24c';
      ctx.fillRect(48, y + 32, 32, 7);
    }
  }));

  // 4. Framed 1957 KDA Saddar Master-Plan Blueprint Wall Map
  const blueprintMapTex = reg(makeCanvas(512, 320, (ctx) => {
    ctx.fillStyle = '#153d63';
    ctx.fillRect(0, 0, 512, 320);
    // Fine engineering grid
    ctx.strokeStyle = 'rgba(170,215,245,0.18)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 512; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 320); ctx.stroke();
    }
    for (let y = 0; y < 320; y += 24) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    }
    // Outer frame & title block
    ctx.strokeStyle = '#d8eefa';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, 484, 292);
    // Saddar street grid & Empress Market/KDA block outlines
    ctx.strokeStyle = '#9dd4f4';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 68, 120, 96);
    ctx.strokeRect(188, 68, 148, 134);
    ctx.strokeRect(228, 102, 64, 58); // KDA inner courtyard!
    ctx.strokeRect(354, 68, 108, 118);
    ctx.strokeRect(52, 184, 120, 74);
    ctx.beginPath();
    ctx.moveTo(30, 58); ctx.lineTo(480, 58);
    ctx.moveTo(180, 34); ctx.lineTo(180, 286);
    ctx.moveTo(345, 34); ctx.lineTo(345, 286);
    ctx.stroke();
    // Highlighted KDA parcel
    ctx.fillStyle = 'rgba(244, 198, 96, 0.25)';
    ctx.fillRect(188, 68, 148, 134);
    ctx.clearRect(228, 102, 64, 58);
    ctx.fillStyle = '#153d63';
    ctx.fillRect(228, 102, 64, 58);
    ctx.strokeStyle = '#f4c660';
    ctx.strokeRect(188, 68, 148, 134);
    // Title
    ctx.fillStyle = '#eaf6ff';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('K.D.A. SADDAR MASTER PLAN — 1957', 40, 44);
    ctx.font = '12px monospace';
    ctx.fillStyle = '#f4c660';
    ctx.fillText('PARCEL: BOHRA / SOMERSET / AGIARY BLOCK', 194, 240);
    ctx.fillStyle = '#b9def4';
    ctx.fillText('SCALE 1:500   •   CHOWK COURTYARD BLOCK', 194, 260);
    ctx.strokeStyle = '#eaf6ff';
    ctx.strokeRect(362, 224, 116, 62);
    ctx.fillText('EST. DEC 1957', 376, 250);
    ctx.fillText('KARACHI AUTH.', 376, 270);
  }));

  // 5. Drafting Table Ammonia-Print Sheet
  const draftTex = reg(makeCanvas(256, 192, (ctx) => {
    ctx.fillStyle = '#f2efe6';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = '#2c5882';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, 232, 168);
    ctx.strokeRect(36, 36, 112, 92);
    ctx.strokeRect(64, 60, 56, 44);
    ctx.beginPath();
    ctx.moveTo(164, 36); ctx.lineTo(228, 36); ctx.lineTo(228, 128); ctx.lineTo(164, 128); ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#2c5882';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('ELEV. & CHOWK SECTION', 36, 158);
  }));

  // 6. Al-Karam Cloth House Poplin/Voile/Boski Bolt Wall
  const clothTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#40291a';
    ctx.fillRect(0, 0, 256, 256);
    const cols = ['#f4efe2', '#e8d8b0', '#c4605a', '#487aa0', '#588c68', '#d4a048', '#b894bc', '#f0c8be'];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = cols[(r * 4 + c) % cols.length];
        ctx.fillRect(10 + c * 60, 10 + r * 60, 48, 44);
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(10 + c * 60, 28 + r * 60, 48, 5);
      }
    }
  }));

  // 7. Somerset Suiting Wool & Tweed Wall
  const suitingTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#2b2019';
    ctx.fillRect(0, 0, 256, 256);
    const wool = ['#242f40', '#3d4044', '#4e3c32', '#26382f', '#5a5046', '#1e2430', '#6a5846', '#3a3038'];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const x = 10 + c * 60, y = 10 + r * 60;
        ctx.fillStyle = wool[(r * 3 + c) % wool.length];
        ctx.fillRect(x, y, 48, 44);
        ctx.strokeStyle = 'rgba(255,245,220,0.16)';
        ctx.lineWidth = 1;
        for (let sx = x + 6; sx < x + 46; sx += 8) {
          ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx, y + 44); ctx.stroke();
        }
      }
    }
  }));

  // 8. Bohri Zari & Banarsi Brocade Display
  const zariTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#3d141c';
    ctx.fillRect(0, 0, 256, 256);
    const bg = ['#7c1a2e', '#1a4c3c', '#581c58', '#8c3c18', '#1a2d5c', '#6e2230'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const x = 10 + c * 80, y = 10 + r * 80;
        ctx.fillStyle = bg[(r * 3 + c) % bg.length];
        ctx.fillRect(x, y, 68, 68);
        ctx.strokeStyle = '#e6c260';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 4, y + 4, 60, 60);
        ctx.fillStyle = '#f0d072';
        ctx.beginPath();
        ctx.arc(x + 34, y + 34, 12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }));

  // 9. Hanging Jacquard Curtain Swags
  const curtainTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#2d2622';
    ctx.fillRect(0, 0, 256, 256);
    const drapes = ['#7a2a30', '#c8a86a', '#2c5458', '#523456', '#8a5234'];
    for (let i = 0; i < 5; i++) {
      const x = 8 + i * 49;
      ctx.fillStyle = drapes[i];
      ctx.fillRect(x, 14, 42, 228);
      for (let f = 0; f < 4; f++) {
        ctx.fillStyle = f % 2 === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(255,245,220,0.14)';
        ctx.fillRect(x + f * 10, 14, 5, 228);
      }
    }
    ctx.fillStyle = '#c8a04c';
    ctx.fillRect(0, 8, 256, 8);
  }));

  // 10. Bokhara Carpet (Deep Crimson w/ Guls)
  const bokharaTex = reg(makeCanvas(256, 192, (ctx) => {
    ctx.fillStyle = '#6c1820';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = '#d9b468';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 236, 172);
    ctx.strokeStyle = '#241818';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, 212, 148);
    for (let y = 50; y <= 142; y += 46) {
      for (let x = 56; x <= 200; x += 48) {
        ctx.fillStyle = '#e0c078';
        ctx.beginPath();
        ctx.ellipse(x, y, 16, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#26181a';
        ctx.beginPath();
        ctx.ellipse(x, y, 7, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }));

  // 11. Sindh Kilim Carpet (Indigo, Terracotta, Cream)
  const kilimTex = reg(makeCanvas(256, 192, (ctx) => {
    ctx.fillStyle = '#1e3a5c';
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = '#b4482a';
    ctx.fillRect(16, 16, 224, 160);
    ctx.fillStyle = '#ead9b8';
    for (let i = 0; i < 3; i++) {
      const cx = 64 + i * 64;
      ctx.beginPath();
      ctx.moveTo(cx, 38);
      ctx.lineTo(cx + 26, 96);
      ctx.lineTo(cx, 154);
      ctx.lineTo(cx - 26, 96);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1e3a5c';
      ctx.beginPath();
      ctx.moveTo(cx, 68);
      ctx.lineTo(cx + 12, 96);
      ctx.lineTo(cx, 124);
      ctx.lineTo(cx - 12, 96);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ead9b8';
    }
  }));

  // 12. Courtyard Hauz Turquoise Water Texture
  const waterTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#248094';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 32; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(180,242,250,0.28)' : 'rgba(20,90,112,0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(128, 128, 12 + i * 5.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }));

  const terrazzoFloor = new THREE.MeshStandardMaterial({ map: terrazzoTex, roughness: 0.42, metalness: 0.08 });
  const officePlasterDado = new THREE.MeshStandardMaterial({ map: dadoTex, roughness: 0.85, side: THREE.DoubleSide });
  const filingCabinetOlive = new THREE.MeshStandardMaterial({ map: cabinetTex, roughness: 0.52, metalness: 0.45 });
  const blueprintWallMap = new THREE.MeshStandardMaterial({
    map: blueprintMapTex,
    roughness: 0.55,
    emissive: new THREE.Color(0x0b253d),
    emissiveMap: blueprintMapTex,
    emissiveIntensity: 0.25,
  });
  const draftingSheet = new THREE.MeshStandardMaterial({ map: draftTex, roughness: 0.78 });
  const clothBoltWall = new THREE.MeshStandardMaterial({ map: clothTex, roughness: 0.88 });
  const suitingWoolWall = new THREE.MeshStandardMaterial({ map: suitingTex, roughness: 0.9 });
  const zariBrocadeWall = new THREE.MeshStandardMaterial({
    map: zariTex,
    roughness: 0.48,
    metalness: 0.32,
  });
  const curtainSwagWall = new THREE.MeshStandardMaterial({ map: curtainTex, roughness: 0.86 });
  const kilimRugBokhara = new THREE.MeshStandardMaterial({ map: bokharaTex, roughness: 0.92, side: THREE.DoubleSide });
  const kilimRugSindh = new THREE.MeshStandardMaterial({ map: kilimTex, roughness: 0.92, side: THREE.DoubleSide });
  const hauzWater = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: 0x36a2b8,
    roughness: 0.14,
    metalness: 0.22,
    transparent: true,
    opacity: 0.88,
  });
  const fountainJet = new THREE.MeshStandardMaterial({
    color: 0xdff8ff,
    emissive: 0x8be2f6,
    emissiveIntensity: 0.32,
    roughness: 0.12,
    transparent: true,
    opacity: 0.76,
  });
  const frostedGlass = new THREE.MeshStandardMaterial({
    color: 0xd4e2e0,
    roughness: 0.38,
    metalness: 0.12,
    transparent: true,
    opacity: 0.62,
  });
  const terracottaPot = new THREE.MeshStandardMaterial({ color: 0xa65336, roughness: 0.88 });
  const jasmineLeaf = new THREE.MeshStandardMaterial({ color: 0x2f6b36, roughness: 0.82 });
  const bougainvilleaBloom = new THREE.MeshStandardMaterial({ color: 0xc22b6d, roughness: 0.78 });
  const courtyardBulb = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: 0xffc45c,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });

  const allMaterials: THREE.Material[] = [
    terrazzoFloor,
    officePlasterDado,
    filingCabinetOlive,
    blueprintWallMap,
    draftingSheet,
    clothBoltWall,
    suitingWoolWall,
    zariBrocadeWall,
    curtainSwagWall,
    kilimRugBokhara,
    kilimRugSindh,
    hauzWater,
    fountainJet,
    frostedGlass,
    terracottaPot,
    jasmineLeaf,
    bougainvilleaBloom,
    courtyardBulb,
  ];

  return {
    terrazzoFloor,
    officePlasterDado,
    filingCabinetOlive,
    blueprintWallMap,
    draftingSheet,
    clothBoltWall,
    suitingWoolWall,
    zariBrocadeWall,
    curtainSwagWall,
    kilimRugBokhara,
    kilimRugSindh,
    hauzWater,
    fountainJet,
    frostedGlass,
    terracottaPot,
    jasmineLeaf,
    bougainvilleaBloom,
    courtyardBulb,
    allMaterials,
    ownedTextures,
  };
}
