import * as THREE from 'three';

export interface NoorBhoyInteriorMaterialPack {
  encausticTile: THREE.MeshStandardMaterial;
  sageDadoWall: THREE.MeshStandardMaterial;
  dawakhanaShelf: THREE.MeshStandardMaterial;
  brasswareDisplay: THREE.MeshStandardMaterial;
  silkBoltWall: THREE.MeshStandardMaterial;
  attarShowcase: THREE.MeshStandardMaterial;
  spiceBurlap: THREE.MeshStandardMaterial;
  hardwarePegboard: THREE.MeshStandardMaterial;
  heritageDeedFrame: THREE.MeshStandardMaterial;
  antiqueTeakPanel: THREE.MeshStandardMaterial;
  hammeredBrass: THREE.MeshStandardMaterial;
  allMaterials: THREE.Material[];
  ownedTextures: THREE.Texture[];
}

function makeCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeatX = 1, repeatY = 1): THREE.Texture {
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
  const data = new Uint8Array(4 * 4 * 4).fill(180);
  const dt = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat);
  dt.colorSpace = THREE.SRGBColorSpace;
  dt.needsUpdate = true;
  return dt;
}

export function createNoorBhoyInteriorMaterials(): NoorBhoyInteriorMaterialPack {
  const ownedTextures: THREE.Texture[] = [];
  const reg = (t: THREE.Texture) => { ownedTextures.push(t); return t; };

  // 1. 1912 Colonial Encaustic Diamond Floor Tile (cream, ochre, deep charcoal-green)
  const tileTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#eadec4';
    ctx.fillRect(0, 0, 256, 256);
    const step = 64;
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const cx = x * step;
        const cy = y * step;
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = '#2d3b34';
          ctx.fillRect(cx, cy, step, step);
          ctx.fillStyle = '#c99b4a';
          ctx.beginPath();
          ctx.moveTo(cx + step * 0.5, cy + 10);
          ctx.lineTo(cx + step - 10, cy + step * 0.5);
          ctx.lineTo(cx + step * 0.5, cy + step - 10);
          ctx.lineTo(cx + 10, cy + step * 0.5);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = '#e7d9bc';
          ctx.fillRect(cx, cy, step, step);
          ctx.fillStyle = '#9c6e3b';
          ctx.beginPath();
          ctx.arc(cx + step * 0.5, cy + step * 0.5, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(40,34,26,0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx, cy, step, step);
      }
    }
  }, 5, 5));

  // 2. Heritage Limewash Plaster + Olive-Teak Dado Wainscoting
  const dadoTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#dfd3ba';
    ctx.fillRect(0, 0, 256, 256);
    // subtle plaster mottling
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(180,160,126,0.08)' : 'rgba(255,248,232,0.09)';
      ctx.fillRect((i * 47) % 256, (i * 31) % 150, 28, 22);
    }
    // Lower teak dado
    ctx.fillStyle = '#4f3521';
    ctx.fillRect(0, 174, 256, 82);
    ctx.fillStyle = '#c8a052';
    ctx.fillRect(0, 168, 256, 6);
    ctx.strokeStyle = '#332012';
    ctx.lineWidth = 3;
    for (let x = 8; x < 256; x += 48) {
      ctx.strokeRect(x, 184, 38, 60);
    }
  }, 2, 1));

  // 3. Unani Dawakhana Apothecary Bottle Rack
  const dawaTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#2d1e14';
    ctx.fillRect(0, 0, 256, 256);
    const bottleCols = ['#4d8c57', '#c47b2c', '#8a342a', '#d8b468', '#336b78', '#e6dec6'];
    for (let row = 0; row < 4; row++) {
      const sy = 56 + row * 58;
      ctx.fillStyle = '#5c3c24';
      ctx.fillRect(0, sy, 256, 9);
      for (let i = 0; i < 10; i++) {
        const bx = 10 + i * 24;
        const bh = 28 + ((i * 7 + row * 3) % 14);
        ctx.fillStyle = bottleCols[(i + row * 2) % bottleCols.length];
        ctx.fillRect(bx, sy - bh, 15, bh);
        ctx.fillStyle = '#f2e6c8';
        ctx.fillRect(bx + 2, sy - bh * 0.65, 11, 10);
        ctx.fillStyle = '#d4aa54';
        ctx.fillRect(bx + 4, sy - bh - 5, 7, 5);
      }
    }
  }));

  // 4. Bohri Brassware Engraved Display Wall
  const brassTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#3d1c16';
    ctx.fillRect(0, 0, 256, 256);
    const plates = [
      [56, 62, 36], [132, 60, 30], [204, 64, 34],
      [64, 156, 40], [156, 154, 44], [224, 162, 24],
    ];
    for (const [px, py, r] of plates) {
      ctx.fillStyle = '#c89b44';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6c4918';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e8c76f';
      ctx.beginPath();
      ctx.arc(px, py, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
  }));

  // 5. Banarsi Silk & Brocade Bolt Cubbies
  const silkTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#3e2718';
    ctx.fillRect(0, 0, 256, 256);
    const colors = ['#8c1f2f', '#1d5444', '#c99028', '#223664', '#9e3e6a', '#d8b468', '#682c74', '#b44820'];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const cx = 8 + col * 62;
        const cy = 8 + row * 62;
        ctx.fillStyle = colors[(row * 4 + col) % colors.length];
        ctx.fillRect(cx, cy, 52, 48);
        ctx.fillStyle = 'rgba(240,208,120,0.45)';
        ctx.fillRect(cx + 6, cy, 4, 48);
        ctx.fillRect(cx + 24, cy, 4, 48);
        ctx.fillRect(cx + 42, cy, 4, 48);
      }
    }
  }));

  // 6. Frere Attar Flacon Velvet Showcase
  const attarTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#182438';
    ctx.fillRect(0, 0, 256, 256);
    const hues = ['#d4af37', '#5cb4d8', '#c8506c', '#5ec492', '#e8d084', '#a464c8'];
    for (let r = 0; r < 3; r++) {
      const y = 70 + r * 74;
      ctx.fillStyle = '#c8a052';
      ctx.fillRect(0, y, 256, 5);
      for (let i = 0; i < 7; i++) {
        const x = 18 + i * 33;
        ctx.fillStyle = hues[(r + i) % hues.length];
        ctx.beginPath();
        ctx.moveTo(x + 8, y - 36);
        ctx.lineTo(x + 17, y - 20);
        ctx.lineTo(x + 17, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y - 20);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f2d98e';
        ctx.fillRect(x + 6, y - 42, 5, 8);
      }
    }
  }));

  // 7. Spice & Burlap Sack Swatches
  const spiceTex = reg(makeCanvas(128, 128, (ctx) => {
    ctx.fillStyle = '#9c7d52';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(65,45,22,0.28)';
    for (let i = 0; i < 128; i += 6) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke();
    }
  }));

  // 8. Hardware & Tool Pegboard (honoring real Noorbhoy hardware/tools legacy)
  const pegTex = reg(makeCanvas(256, 256, (ctx) => {
    ctx.fillStyle = '#4a433b';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#2d2823';
    for (let y = 12; y < 256; y += 16) {
      for (let x = 12; x < 256; x += 16) {
        ctx.fillRect(x, y, 3, 3);
      }
    }
    // Wrenches, hammers, saw
    ctx.fillStyle = '#c4c9ce';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(24 + i * 24, 34, 6, 48 + i * 6);
      ctx.fillRect(20 + i * 24, 28, 14, 10);
    }
    ctx.fillStyle = '#b4532a';
    ctx.fillRect(28, 150, 12, 62);
    ctx.fillStyle = '#d4aa54';
    ctx.fillRect(16, 138, 36, 16);
    ctx.fillStyle = '#cfd4d8';
    ctx.fillRect(92, 166, 128, 22);
    ctx.fillStyle = '#733e24';
    ctx.fillRect(216, 158, 28, 38);
  }));

  // 9. Framed 1912 Noor Bhoy & Sons Heritage Deed
  const deedTex = reg(makeCanvas(256, 192, (ctx) => {
    ctx.fillStyle = '#382214';
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = '#f2e5c6';
    ctx.fillRect(14, 14, 228, 164);
    ctx.strokeStyle = '#c89b44';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, 216, 152);
    ctx.fillStyle = '#382214';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('NOOR BHOY & SONS', 128, 60);
    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillStyle = '#8b5e20';
    ctx.fillText('ESTABLISHED 1912 • SADDAR', 128, 86);
    ctx.fillStyle = '#5c4b34';
    ctx.fillRect(48, 106, 160, 3);
    ctx.fillRect(62, 122, 132, 3);
    ctx.fillRect(54, 138, 148, 3);
    ctx.fillStyle = '#9e2a24';
    ctx.beginPath();
    ctx.arc(198, 144, 14, 0, Math.PI * 2);
    ctx.fill();
  }));

  const encausticTile = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_encaustic',
    map: tileTex,
    roughness: 0.42,
    metalness: 0.06,
  });
  const sageDadoWall = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_dado_wall',
    map: dadoTex,
    roughness: 0.82,
    metalness: 0.02,
  });
  const dawakhanaShelf = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_dawakhana',
    map: dawaTex,
    roughness: 0.56,
    metalness: 0.12,
  });
  const brasswareDisplay = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_brassware',
    map: brassTex,
    roughness: 0.36,
    metalness: 0.65,
  });
  const silkBoltWall = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_silk',
    map: silkTex,
    roughness: 0.78,
    metalness: 0.08,
  });
  const attarShowcase = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_attar',
    map: attarTex,
    emissive: new THREE.Color('#283448'),
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.38,
  });
  const spiceBurlap = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_burlap',
    map: spiceTex,
    roughness: 0.96,
    metalness: 0.01,
  });
  const hardwarePegboard = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_pegboard',
    map: pegTex,
    roughness: 0.7,
    metalness: 0.32,
  });
  const heritageDeedFrame = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_deed',
    map: deedTex,
    roughness: 0.5,
    metalness: 0.15,
  });
  const antiqueTeakPanel = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_teak',
    color: new THREE.Color('#5a3922'),
    roughness: 0.68,
    metalness: 0.08,
  });
  const hammeredBrass = new THREE.MeshStandardMaterial({
    name: 'noor_bhoy_int_hammered_brass',
    color: new THREE.Color('#d4a64a'),
    roughness: 0.28,
    metalness: 0.88,
  });

  const allMaterials: THREE.Material[] = [
    encausticTile,
    sageDadoWall,
    dawakhanaShelf,
    brasswareDisplay,
    silkBoltWall,
    attarShowcase,
    spiceBurlap,
    hardwarePegboard,
    heritageDeedFrame,
    antiqueTeakPanel,
    hammeredBrass,
  ];

  return {
    encausticTile,
    sageDadoWall,
    dawakhanaShelf,
    brasswareDisplay,
    silkBoltWall,
    attarShowcase,
    spiceBurlap,
    hardwarePegboard,
    heritageDeedFrame,
    antiqueTeakPanel,
    hammeredBrass,
    allMaterials,
    ownedTextures,
  };
}
