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
  const { repeatX = 1, repeatY = 1, fallbackHex = '#dcd4c4', srgb = true } = opts;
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

export interface GadhiallyDetailMaterials {
  checkerFloor: THREE.MeshStandardMaterial;
  arcadeTileFloor: THREE.MeshStandardMaterial;
  woodDadoWall: THREE.MeshStandardMaterial;
  marbleWhite: THREE.MeshStandardMaterial;
  darkTeak: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  mirror: THREE.MeshStandardMaterial;
  glassCase: THREE.MeshStandardMaterial;
  snellenChart: THREE.MeshStandardMaterial;
  anatomyChart: THREE.MeshStandardMaterial;
  diplomaFrame: THREE.MeshStandardMaterial;
  cafeMenuBoard: THREE.MeshStandardMaterial;
  sepiaEmpress: THREE.MeshStandardMaterial;
  sepiaTramway: THREE.MeshStandardMaterial;
  clothBoltsTex: THREE.MeshStandardMaterial;
  directoryBoard: THREE.MeshStandardMaterial;
  bookHeaderPoetry: THREE.MeshStandardMaterial;
  bookHeaderMaps: THREE.MeshStandardMaterial;
  bookHeaderHistory: THREE.MeshStandardMaterial;
  bookHeaderTexts: THREE.MeshStandardMaterial;
  tradeLicense: THREE.MeshStandardMaterial;
  glassAmber: THREE.MeshStandardMaterial;
  glassEmerald: THREE.MeshStandardMaterial;
  glassCobalt: THREE.MeshStandardMaterial;
  velvetCrimson: THREE.MeshStandardMaterial;
  velvetNavy: THREE.MeshStandardMaterial;
  velvetEmerald: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  allMaterials: THREE.Material[];
  allTextures: THREE.Texture[];
}

export function createGadhiallyDetailMaterials(): GadhiallyDetailMaterials {
  const allTextures: THREE.Texture[] = [];
  const allMaterials: THREE.Material[] = [];
  const regTex = (t: THREE.Texture) => {
    allTextures.push(t);
    return t;
  };
  const regMat = (m: THREE.MeshStandardMaterial) => {
    allMaterials.push(m);
    return m;
  };

  // 1. Classic Irani Cafe Black-and-Ivory Checkerboard Marble Floor
  const checkerTex = regTex(
    makeCanvasTex(
      512,
      512,
      (ctx, w, h) => {
        const rng = mulberry32(192401);
        const cells = 4;
        const step = w / cells;
        for (let r = 0; r < cells; r++) {
          for (let c = 0; c < cells; c++) {
            const dark = (r + c) % 2 === 0;
            ctx.fillStyle = dark ? '#202226' : '#ece4d2';
            ctx.fillRect(c * step, r * step, step, step);
            // Marble veining
            ctx.strokeStyle = dark ? 'rgba(210,205,190,0.12)' : 'rgba(130,118,98,0.14)';
            ctx.lineWidth = 1.6;
            for (let v = 0; v < 4; v++) {
              ctx.beginPath();
              let px = c * step + rng() * step;
              let py = r * step + rng() * step;
              ctx.moveTo(px, py);
              for (let s = 0; s < 4; s++) {
                px += (rng() - 0.5) * 44;
                py += (rng() - 0.3) * 32;
                ctx.lineTo(px, py);
              }
              ctx.stroke();
            }
          }
        }
        ctx.strokeStyle = 'rgba(70,62,50,0.45)';
        ctx.lineWidth = 3;
        for (let i = 0; i <= cells; i++) {
          ctx.beginPath();
          ctx.moveTo(i * step, 0);
          ctx.lineTo(i * step, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i * step);
          ctx.lineTo(w, i * step);
          ctx.stroke();
        }
      },
      { repeatX: 5, repeatY: 5, fallbackHex: '#cbc4b4' },
    ),
  );
  const checkerFloor = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_cafe_checker_floor',
      map: checkerTex,
      roughness: 0.28,
      metalness: 0.04,
    }),
  );

  // 2. Heritage Geometric Encaustic Cement Arcade Tile
  const arcadeTileTex = regTex(
    makeCanvasTex(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#e7dcc5';
        ctx.fillRect(0, 0, w, h);
        const cells = 2;
        const step = w / cells;
        for (let r = 0; r < cells; r++) {
          for (let c = 0; c < cells; c++) {
            const x = c * step;
            const y = r * step;
            const cx = x + step * 0.5;
            const cy = y + step * 0.5;
            // Ochre outer border
            ctx.strokeStyle = '#9c6e3b';
            ctx.lineWidth = 10;
            ctx.strokeRect(x + 12, y + 12, step - 24, step - 24);
            // Deep emerald central diamond
            ctx.fillStyle = '#1e463a';
            ctx.beginPath();
            ctx.moveTo(cx, y + 26);
            ctx.lineTo(x + step - 26, cy);
            ctx.lineTo(cx, y + step - 26);
            ctx.lineTo(x + 26, cy);
            ctx.closePath();
            ctx.fill();
            // Cream quatrefoil inner star
            ctx.fillStyle = '#efe5cf';
            ctx.beginPath();
            ctx.moveTo(cx, y + 66);
            ctx.lineTo(x + step - 66, cy);
            ctx.lineTo(cx, y + step - 66);
            ctx.lineTo(x + 66, cy);
            ctx.closePath();
            ctx.fill();
            // Terracotta center rosette
            ctx.fillStyle = '#7e3628';
            ctx.beginPath();
            ctx.arc(cx, cy, 24, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#d8b468';
            ctx.beginPath();
            ctx.arc(cx, cy, 9, 0, Math.PI * 2);
            ctx.fill();
            // Corner triangles
            ctx.fillStyle = '#7e3628';
            for (const [dx, dy] of [[0, 0], [step, 0], [step, step], [0, step]] as const) {
              ctx.beginPath();
              ctx.arc(x + dx, y + dy, 28, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.strokeStyle = 'rgba(65,54,40,0.42)';
        ctx.lineWidth = 4;
        ctx.strokeRect(0, 0, w, h);
        ctx.beginPath();
        ctx.moveTo(step, 0);
        ctx.lineTo(step, h);
        ctx.moveTo(0, step);
        ctx.lineTo(w, step);
        ctx.stroke();
      },
      { repeatX: 2, repeatY: 6, fallbackHex: '#d4c3a4' },
    ),
  );
  const arcadeTileFloor = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_encaustic_arcade_tile',
      map: arcadeTileTex,
      roughness: 0.42,
      metalness: 0.03,
    }),
  );

  // 3. Dark Burmese Teak Wainscot Dado Paneling
  const dadoTex = regTex(
    makeCanvasTex(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#f2ead9';
        ctx.fillRect(0, 0, w, h * 0.56);
        // Subtle aged limewash streaks
        const rng = mulberry32(192402);
        for (let i = 0; i < 45; i++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(130,112,86,0.05)';
          ctx.fillRect(rng() * w, rng() * h * 0.56, 20 + rng() * 45, 25 + rng() * 60);
        }
        // Chair rail molding
        ctx.fillStyle = '#3b2416';
        ctx.fillRect(0, h * 0.54, w, 18);
        ctx.fillStyle = '#b9934c';
        ctx.fillRect(0, h * 0.54 + 14, w, 4);
        // Lower wood paneling
        ctx.fillStyle = '#4e2f1d';
        ctx.fillRect(0, h * 0.56, w, h * 0.44);
        for (let i = 0; i < 4; i++) {
          const px = i * (w / 4) + 12;
          const pw = w / 4 - 24;
          const py = h * 0.61;
          const ph = h * 0.32;
          ctx.fillStyle = '#3f2415';
          ctx.fillRect(px, py, pw, ph);
          ctx.strokeStyle = '#6f472d';
          ctx.lineWidth = 4;
          ctx.strokeRect(px + 6, py + 6, pw - 12, ph - 12);
        }
        // Baseboard skirting
        ctx.fillStyle = '#2d1a0f';
        ctx.fillRect(0, h - 22, w, 22);
      },
      { repeatX: 2, repeatY: 1, fallbackHex: '#7d624a' },
    ),
  );
  const woodDadoWall = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_wood_dado_wall',
      map: dadoTex,
      roughness: 0.72,
    }),
  );

  // 4. Polished White/Grey Marble (Cafe Tables & Counters)
  const marbleTex = regTex(
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        const rng = mulberry32(192403);
        ctx.fillStyle = '#f2efe9';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 14; i++) {
          ctx.strokeStyle = `rgba(115,112,108,${0.08 + rng() * 0.14})`;
          ctx.lineWidth = 1 + rng() * 2.2;
          ctx.beginPath();
          let x = rng() * w;
          let y = rng() * h;
          ctx.moveTo(x, y);
          for (let s = 0; s < 5; s++) {
            x += (rng() - 0.3) * 58;
            y += (rng() - 0.5) * 44;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      },
      { fallbackHex: '#eae6de' },
    ),
  );
  const marbleWhite = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_marble_white',
      map: marbleTex,
      roughness: 0.22,
      metalness: 0.04,
    }),
  );

  // 5. Dark Burmese Teak (Beams, Balusters, Grandfather Clock, Display Cases)
  const darkTeakTex = regTex(
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        const rng = mulberry32(192404);
        ctx.fillStyle = '#3d2416';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(92,56,32,0.22)' : 'rgba(26,14,8,0.25)';
          ctx.fillRect(0, rng() * h, w, 1 + rng() * 3.2);
        }
      },
      { repeatX: 2, repeatY: 2, fallbackHex: '#3d2416' },
    ),
  );
  const darkTeak = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_dark_teak',
      map: darkTeakTex,
      roughness: 0.52,
      metalness: 0.04,
    }),
  );

  const copper = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_burnished_copper',
      color: new THREE.Color('#b86f3f'),
      roughness: 0.26,
      metalness: 0.82,
    }),
  );

  const steelDark = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_cast_iron_girder',
      color: new THREE.Color('#2c333b'),
      roughness: 0.48,
      metalness: 0.72,
    }),
  );

  // 6. Antique Bevel-Edged Wall Mirror
  const mirrorTex = regTex(
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#c8d6dc');
        g.addColorStop(0.32, '#eef4f5');
        g.addColorStop(0.5, '#9ab0ba');
        g.addColorStop(0.72, '#e2ebee');
        g.addColorStop(1, '#a9bcc5');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        // Diagonal specular reflection bands
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        ctx.beginPath();
        ctx.moveTo(w * 0.14, 0);
        ctx.lineTo(w * 0.34, 0);
        ctx.lineTo(0, h * 0.44);
        ctx.lineTo(0, h * 0.2);
        ctx.closePath();
        ctx.fill();
        // Inner bevel border
        ctx.strokeStyle = 'rgba(90,104,112,0.5)';
        ctx.lineWidth = 6;
        ctx.strokeRect(10, 10, w - 20, h - 20);
      },
      { fallbackHex: '#b8cad2' },
    ),
  );
  const mirror = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_wall_mirror',
      map: mirrorTex,
      roughness: 0.08,
      metalness: 0.88,
    }),
  );

  const glassCase = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_vitrine_glass',
      color: new THREE.Color('#dceef0'),
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );

  // 7. Snellen Eye-Test Chart (Karachi Opticians)
  const snellenTex = regTex(
    makeCanvasTex(
      256,
      384,
      (ctx, w, h) => {
        ctx.fillStyle = '#f8f5ee';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#253946';
        ctx.lineWidth = 8;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#181c20';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const rows: Array<[string, number, number, string?]> = [
          ['E', 76, 62, '20/200'],
          ['F P', 48, 128, '20/100'],
          ['T O Z', 34, 174, '20/70'],
          ['L P E D', 26, 212, '20/50'],
          ['P E C F D', 20, 246, '20/40'],
          ['E D F C Z P', 16, 276, '20/30'],
          ['F E L O P Z D', 13, 304, '20/25'],
          ['D E F P O T E C', 10, 328, '20/20'],
        ];
        for (const [text, size, y] of rows) {
          ctx.font = `bold ${size}px Georgia, serif`;
          ctx.fillText(text, w * 0.5, y);
        }
        // Classic green & red acuity bars
        ctx.fillStyle = '#207a44';
        ctx.fillRect(28, 191, w - 56, 4);
        ctx.fillStyle = '#b42c24';
        ctx.fillRect(28, 290, w - 56, 4);
        ctx.font = 'bold 11px sans-serif';
        ctx.fillStyle = '#253946';
        ctx.fillText('KARACHI OPTICIANS · EST. 1932', w * 0.5, 356);
      },
      { fallbackHex: '#f2eee6' },
    ),
  );
  const snellenChart = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_snellen_chart',
      map: snellenTex,
      roughness: 0.65,
    }),
  );

  // 8. Botanical Medicinal Herb Chart (Ghadialy Homeopathy)
  const anatomyTex = regTex(
    makeCanvasTex(
      384,
      288,
      (ctx, w, h) => {
        ctx.fillStyle = '#efe5cf';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#3b2e20';
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#203f33';
        ctx.font = 'bold 18px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('MATERIA MEDICA · BOTANICA', w * 0.5, 34);
        const herbs = [
          { x: 76, label: 'Arn. Mont.', col: '#d49a24' },
          { x: 192, label: 'Belladonna', col: '#5c2d6e' },
          { x: 308, label: 'Chamomilla', col: '#ebe0c4' },
        ];
        for (const hb of herbs) {
          // Stem & leaves
          ctx.strokeStyle = '#2d5c3a';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(hb.x, 210);
          ctx.quadraticCurveTo(hb.x - 10, 150, hb.x, 96);
          ctx.stroke();
          ctx.fillStyle = '#3c7a48';
          ctx.beginPath();
          ctx.ellipse(hb.x - 18, 160, 16, 7, -0.5, 0, Math.PI * 2);
          ctx.ellipse(hb.x + 18, 146, 16, 7, 0.5, 0, Math.PI * 2);
          ctx.fill();
          // Blossom
          ctx.fillStyle = hb.col;
          for (let p = 0; p < 6; p++) {
            const ang = (p / 6) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(hb.x + Math.cos(ang) * 14, 92 + Math.sin(ang) * 14, 8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#704416';
          ctx.beginPath();
          ctx.arc(hb.x, 92, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#2b241d';
          ctx.font = 'italic 13px Georgia, serif';
          ctx.fillText(hb.label, hb.x, 236);
        }
        ctx.font = '11px serif';
        ctx.fillStyle = '#5a4a36';
        ctx.fillText('Ghadialy Homeopathic Dispensary · Saddar Karachi', w * 0.5, 262);
      },
      { fallbackHex: '#e6dcc5' },
    ),
  );
  const anatomyChart = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_botanical_chart',
      map: anatomyTex,
      roughness: 0.72,
    }),
  );

  // 9. Framed 1924 Diploma / Certificate
  const makeCertTex = (title: string, sub: string, name: string, year: string, accent: string) =>
    regTex(
      makeCanvasTex(
        320,
        240,
        (ctx, w, h) => {
          ctx.fillStyle = '#f8f2e2';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 10;
          ctx.strokeRect(8, 8, w - 16, h - 16);
          ctx.strokeStyle = '#c8a24c';
          ctx.lineWidth = 3;
          ctx.strokeRect(20, 20, w - 40, h - 40);
          ctx.textAlign = 'center';
          ctx.fillStyle = accent;
          ctx.font = 'bold 20px Georgia, serif';
          ctx.fillText(title, w * 0.5, 62);
          ctx.fillStyle = '#4a3f30';
          ctx.font = 'italic 13px Georgia, serif';
          ctx.fillText(sub, w * 0.5, 88);
          ctx.fillStyle = '#1e1915';
          ctx.font = 'bold 17px Georgia, serif';
          ctx.fillText(name, w * 0.5, 132);
          ctx.fillStyle = '#5a4d3a';
          ctx.font = '12px Georgia, serif';
          ctx.fillText(`Awarded in Karachi · ${year}`, w * 0.5, 166);
          // Gold wax seal
          ctx.fillStyle = '#c99b38';
          ctx.beginPath();
          ctx.arc(w - 68, h - 54, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#7e5a16';
          ctx.lineWidth = 2;
          ctx.stroke();
        },
        { fallbackHex: '#f0e7d2' },
      ),
    );
  const diplomaFrame = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_homeopathy_diploma',
      map: makeCertTex('DIPLOMA OF PHARMACY', 'Homeopathic Medical College', 'Ghadialy Dispensary', '1924', '#183f33'),
      roughness: 0.62,
    }),
  );
  const tradeLicense = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_trade_license',
      map: makeCertTex('KARACHI CHAMBER LICENSE', 'Authorized Dealers & Repairers', 'Standard Typewriters', '1928', '#24354c'),
      roughness: 0.62,
    }),
  );

  // 10. Rich Hand-Lettered Irani Cafe Chalkboard Menu
  const menuTex = regTex(
    makeCanvasTex(
      512,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#1f2c26';
        ctx.fillRect(0, 0, w, h);
        // Dust chalk texture
        const rng = mulberry32(192409);
        for (let i = 0; i < 60; i++) {
          ctx.fillStyle = 'rgba(255,255,255,0.03)';
          ctx.fillRect(rng() * w, rng() * h, 40 + rng() * 60, 4 + rng() * 12);
        }
        ctx.strokeStyle = '#8b5e34';
        ctx.lineWidth = 10;
        ctx.strokeRect(6, 6, w - 12, h - 12);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f2ca70';
        ctx.font = 'bold 26px Georgia, serif';
        ctx.fillText('NAPIER CHAI & BAKERY', w * 0.5, 42);
        ctx.fillStyle = '#e8e4d8';
        ctx.font = '14px serif';
        ctx.fillText('— CLASSIC SADDAR IRANI CAFE · EST. 1930 —', w * 0.5, 66);
        ctx.textAlign = 'left';
        ctx.font = 'bold 18px monospace';
        const leftItems = [
          'Irani Dum Chai    Rs. 120',
          'Bun Maska         Rs. 150',
          'Khara Biscuit     Rs.  80',
          'Mawa Cake Slice   Rs. 180',
        ];
        leftItems.forEach((line, i) => {
          ctx.fillStyle = i === 0 ? '#ffd88a' : '#f4f0e6';
          ctx.fillText(line, 28, 108 + i * 32);
        });
        const rightItems = [
          'Chicken Patties   Rs. 140',
          'Cream Roll        Rs. 110',
          'Fruit Cake        Rs. 170',
          'Special Qahwa     Rs. 100',
        ];
        rightItems.forEach((line, i) => {
          ctx.fillStyle = '#f4f0e6';
          ctx.fillText(line, 272, 108 + i * 32);
        });
        ctx.strokeStyle = 'rgba(242,202,112,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(256, 86);
        ctx.lineTo(256, 224);
        ctx.stroke();
      },
      { fallbackHex: '#203029' },
    ),
  );
  const cafeMenuBoard = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_cafe_menu_board',
      map: menuTex,
      roughness: 0.85,
    }),
  );

  // 11. Sepia Archival Karachi Prints (Empress Market & Bunder Road Tramway)
  const makeSepiaPrint = (caption: string, drawScene: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) =>
    regTex(
      makeCanvasTex(
        384,
        288,
        (ctx, w, h) => {
          ctx.fillStyle = '#e6d3b1';
          ctx.fillRect(0, 0, w, h);
          drawScene(ctx, w, h);
          // Cream photo mat border
          ctx.strokeStyle = '#efe4cd';
          ctx.lineWidth = 22;
          ctx.strokeRect(11, 11, w - 22, h - 22);
          ctx.strokeStyle = '#4e3522';
          ctx.lineWidth = 4;
          ctx.strokeRect(22, 22, w - 44, h - 54);
          ctx.fillStyle = '#3b2819';
          ctx.font = 'italic 14px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.fillText(caption, w * 0.5, h - 18);
        },
        { fallbackHex: '#cbb38a' },
      ),
    );
  const sepiaEmpress = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_sepia_empress',
      map: makeSepiaPrint('Empress Market, Saddar · c. 1924', (ctx, w, h) => {
        ctx.fillStyle = '#c8aa7e';
        ctx.fillRect(0, 150, w, h - 150);
        // Silhouetted clock tower & arches
        ctx.fillStyle = '#5c3f26';
        ctx.fillRect(72, 134, 240, 82);
        ctx.fillRect(166, 48, 52, 168);
        ctx.beginPath();
        ctx.moveTo(166, 48);
        ctx.lineTo(192, 18);
        ctx.lineTo(218, 48);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#efe0be';
        ctx.beginPath();
        ctx.arc(192, 82, 12, 0, Math.PI * 2);
        ctx.fill();
        for (let a = 0; a < 5; a++) {
          ctx.fillRect(88 + a * 44, 170, 22, 46);
        }
      }),
      roughness: 0.65,
    }),
  );
  const sepiaTramway = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_sepia_tramway',
      map: makeSepiaPrint('Bunder Road Tramway · c. 1928', (ctx, w, h) => {
        ctx.fillStyle = '#c9ad84';
        ctx.fillRect(0, 156, w, h - 156);
        // Colonial roofline background
        ctx.fillStyle = '#735336';
        ctx.fillRect(30, 88, 120, 74);
        ctx.fillRect(230, 74, 120, 88);
        // Tramcar
        ctx.fillStyle = '#472f1c';
        ctx.fillRect(108, 126, 168, 64);
        ctx.fillStyle = '#e7d2ac';
        for (let win = 0; win < 5; win++) {
          ctx.fillRect(122 + win * 30, 138, 22, 22);
        }
        // Overhead cable & rails
        ctx.strokeStyle = '#3b2615';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 62);
        ctx.lineTo(w, 62);
        ctx.moveTo(192, 126);
        ctx.lineTo(192, 62);
        ctx.moveTo(20, 214);
        ctx.lineTo(364, 214);
        ctx.stroke();
      }),
      roughness: 0.65,
    }),
  );

  // 12. Colorful Folded Cloth Bolts Texture (Bombay Cloth House)
  const clothTex = regTex(
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        const palette = [
          '#8f1d24', '#1d4d3e', '#d69926', '#1f3f6f', '#e7d8be',
          '#6a284f', '#b84b26', '#2a6f75', '#a67b36', '#3d2c5e',
        ];
        const rows = 5;
        const cols = 4;
        const rw = w / cols;
        const rh = h / rows;
        const rng = mulberry32(192412);
        ctx.fillStyle = '#2d1a0f';
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const col = palette[(r * 3 + c + Math.floor(rng() * 3)) % palette.length];
            const bx = c * rw + 5;
            const by = r * rh + 6;
            const bw = rw - 10;
            const bh = rh - 12;
            ctx.fillStyle = col;
            ctx.fillRect(bx, by, bw, bh);
            // Gold zari border stripe
            ctx.fillStyle = 'rgba(232,196,104,0.68)';
            ctx.fillRect(bx, by + bh * 0.45, bw, 4);
            // Highlight fold line
            ctx.fillStyle = 'rgba(255,255,255,0.18)';
            ctx.fillRect(bx + 2, by + 2, bw - 4, 6);
          }
          // Shelf timber ledge
          ctx.fillStyle = '#4f301b';
          ctx.fillRect(0, (r + 1) * rh - 5, w, 6);
        }
      },
      { fallbackHex: '#7d4432' },
    ),
  );
  const clothBoltsTex = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_cloth_bolts',
      map: clothTex,
      roughness: 0.78,
    }),
  );

  // 13. Enamel Book Section Headers (Frere Book Depot)
  const makeBookHeader = (label: string, bg: string) =>
    regMat(
      new THREE.MeshStandardMaterial({
        name: `gadhially_hdr_${label.replace(/\W+/g, '_').toLowerCase()}`,
        map: regTex(
          makeCanvasTex(
            256,
            48,
            (ctx, w, h) => {
              ctx.fillStyle = bg;
              ctx.fillRect(0, 0, w, h);
              ctx.strokeStyle = '#d8b263';
              ctx.lineWidth = 4;
              ctx.strokeRect(3, 3, w - 6, h - 6);
              ctx.fillStyle = '#fff2d0';
              ctx.font = 'bold 20px Georgia, serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, w * 0.5, h * 0.5 + 1);
            },
            { fallbackHex: bg },
          ),
        ),
        roughness: 0.45,
      }),
    );

  // 14. Rich Gadhially Building Floor Directory Board
  const dirTex = regTex(
    makeCanvasTex(
      512,
      320,
      (ctx, w, h) => {
        ctx.fillStyle = '#1b3129';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#d6ae59';
        ctx.lineWidth = 10;
        ctx.strokeRect(6, 6, w - 12, h - 12);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f2cc76';
        ctx.font = 'bold 24px Georgia, serif';
        ctx.fillText('GADHIALLY BUILDING · EST. 1924', w * 0.5, 42);
        ctx.fillStyle = '#d8d2c0';
        ctx.font = '13px sans-serif';
        ctx.fillText('GROUND FLOOR HERITAGE ARCADE DIRECTORY', w * 0.5, 64);
        ctx.strokeStyle = '#d6ae59';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(40, 78);
        ctx.lineTo(w - 40, 78);
        ctx.stroke();

        const entries = [
          ['NORTH-EAST', 'Frere Book Depot & Rare Maps'],
          ['EAST REAR', 'Ghadialy Homeopathy Dispensary'],
          ['NORTH REAR', 'Karachi Opticians & H.M. Watch'],
          ['NW CORNER', 'Grand Teak Staircase (Flats 1–3)'],
          ['WEST PORTAL', 'Napier Chai & Bakery (Irani Cafe)'],
          ['WEST WING', 'Bombay Cloth House & Tailors'],
          ['FAR WEST', 'Standard Typewriters & Surgical'],
          ['WEST REAR', 'Public Tiled Washroom (WC)'],
        ];
        entries.forEach(([zone, name], i) => {
          const y = 108 + i * 24;
          ctx.textAlign = 'left';
          ctx.fillStyle = '#e7c474';
          ctx.font = 'bold 13px monospace';
          ctx.fillText(zone, 44, y);
          ctx.fillStyle = '#f5f0e3';
          ctx.font = '15px Georgia, serif';
          ctx.fillText(name, 168, y);
        });
      },
      { fallbackHex: '#1b3129' },
    ),
  );
  const directoryBoard = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_arcade_directory',
      map: dirTex,
      roughness: 0.42,
    }),
  );

  // Translucent Apothecary Bottles & Rich Shop Velvets
  const glassAmber = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_bottle_amber',
      color: new THREE.Color('#c06e1e'),
      roughness: 0.16,
      metalness: 0.1,
    }),
  );
  const glassEmerald = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_bottle_emerald',
      color: new THREE.Color('#1f6b47'),
      roughness: 0.16,
      metalness: 0.1,
    }),
  );
  const glassCobalt = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_bottle_cobalt',
      color: new THREE.Color('#214b8f'),
      roughness: 0.16,
      metalness: 0.1,
    }),
  );
  const velvetCrimson = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_velvet_crimson',
      color: new THREE.Color('#7a1c24'),
      roughness: 0.88,
    }),
  );
  const velvetNavy = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_velvet_navy',
      color: new THREE.Color('#1b2e4c'),
      roughness: 0.88,
    }),
  );
  const velvetEmerald = regMat(
    new THREE.MeshStandardMaterial({
      name: 'gadhially_velvet_emerald',
      color: new THREE.Color('#174234'),
      roughness: 0.88,
    }),
  );

  return {
    checkerFloor,
    arcadeTileFloor,
    woodDadoWall,
    marbleWhite,
    darkTeak,
    copper,
    mirror,
    glassCase,
    snellenChart,
    anatomyChart,
    diplomaFrame,
    cafeMenuBoard,
    sepiaEmpress,
    sepiaTramway,
    clothBoltsTex,
    directoryBoard,
    bookHeaderPoetry: makeBookHeader('URDU POETRY', '#581f1d'),
    bookHeaderMaps: makeBookHeader('RARE MAPS', '#1c4236'),
    bookHeaderHistory: makeBookHeader('HISTORY & ART', '#1f3654'),
    bookHeaderTexts: makeBookHeader('TEXTBOOKS', '#5b391a'),
    tradeLicense,
    glassAmber,
    glassEmerald,
    glassCobalt,
    velvetCrimson,
    velvetNavy,
    velvetEmerald,
    steelDark,
    allMaterials,
    allTextures,
  };
}
