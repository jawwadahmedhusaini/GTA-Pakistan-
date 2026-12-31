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
  return n00 + (n10 - n00) * sx + (n01 - n00) * sy + (n00 - n10 - n01 + n11) * sx * sy;
}

function fbm(u: number, v: number, freq: number, seed: number): number {
  return (
    tileableNoise(u, v, freq, seed) * 0.5 +
    tileableNoise(u, v, freq * 2, seed + 17) * 0.28 +
    tileableNoise(u, v, freq * 4, seed + 41) * 0.14 +
    tileableNoise(u, v, freq * 8, seed + 79) * 0.08
  );
}

interface RichPbrMaps {
  map: THREE.Texture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
}

function buildNormal(height: Float32Array, size: number, strength: number, anisotropy: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      let nx = -(height[y * size + xp] - height[y * size + xm]) * strength;
      let ny = -(height[yp * size + x] - height[ym * size + x]) * strength;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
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

function buildScalar(values: Float32Array, size: number, anisotropy: number, channel: number = 0): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    const p = i * 4;
    data[p] = v;
    data[p + 1] = v;
    data[p + 2] = v;
    data[p + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.channel = channel;
  tex.needsUpdate = true;
  return tex;
}

function makePbrSet(
  size: number,
  anisotropy: number,
  normalStrength: number,
  fill: (px: Uint8ClampedArray, h: Float32Array, r: Float32Array, ao: Float32Array) => void,
): RichPbrMaps {
  const h = new Float32Array(size * size);
  const r = new Float32Array(size * size);
  const ao = new Float32Array(size * size);
  ao.fill(1.0);
  const hasDom = typeof document !== 'undefined';

  let map: THREE.Texture;
  if (hasDom) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    fill(img.data, h, r, ao);
    ctx.putImageData(img, 0, 0);
    const ct = new THREE.CanvasTexture(canvas);
    ct.colorSpace = THREE.SRGBColorSpace;
    ct.wrapS = THREE.RepeatWrapping;
    ct.wrapT = THREE.RepeatWrapping;
    ct.anisotropy = anisotropy;
    ct.needsUpdate = true;
    map = ct;
  } else {
    const raw = new Uint8Array(size * size * 4);
    fill(new Uint8ClampedArray(raw.buffer), h, r, ao);
    const dt = new THREE.DataTexture(raw, size, size, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.wrapS = THREE.RepeatWrapping;
    dt.wrapT = THREE.RepeatWrapping;
    dt.needsUpdate = true;
    map = dt;
  }

  return {
    map,
    normalMap: buildNormal(h, size, normalStrength, anisotropy),
    roughnessMap: buildScalar(r, size, anisotropy, 0),
    aoMap: buildScalar(ao, size, anisotropy, 0),
  };
}

function makeCanvasSign(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  anisotropy: number,
  fallbackRgb: [number, number, number],
): THREE.Texture {
  if (typeof document === 'undefined') {
    const d = new Uint8Array(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      d[i * 4] = fallbackRgb[0];
      d[i * 4 + 1] = fallbackRgb[1];
      d[i * 4 + 2] = fallbackRgb[2];
      d[i * 4 + 3] = 255;
    }
    const dt = new THREE.DataTexture(d, 4, 4, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rich, domain-specific procedural PBR material suite for Jahangir Park (Saddar, Karachi):
 * Sindhi Kashi glazed ceramic tiles, carved Gizri sandstone urns, marigold & bougainvillea blooms,
 * shimmering water, marble chess/ludo tabletops, engraved brass heritage plaque, RO Sabil signboard,
 * weathered pergola teak, efflorescent terracotta pots, lotus pads, festoon bulbs & park bird plumage.
 */
export class JahangirRichMaterials {
  public readonly kashiMosaicTile: THREE.MeshPhysicalMaterial;
  public readonly sandstoneCarvedUrn: THREE.MeshStandardMaterial;
  public readonly marigoldBlossom: THREE.MeshStandardMaterial;
  public readonly bougainvilleaMagenta: THREE.MeshStandardMaterial;
  public readonly waterPool: THREE.MeshPhysicalMaterial;
  public readonly chessStoneTop: THREE.MeshStandardMaterial;
  public readonly brassPlaque: THREE.MeshStandardMaterial;
  public readonly sabilSignboard: THREE.MeshStandardMaterial;
  public readonly creeperTimber: THREE.MeshStandardMaterial;
  public readonly terracottaPot: THREE.MeshStandardMaterial;
  public readonly lilyPadFoliage: THREE.MeshStandardMaterial;
  public readonly lotusPetal: THREE.MeshStandardMaterial;
  public readonly festoonBulbGlow: THREE.MeshStandardMaterial;
  public readonly castIronHeritage: THREE.MeshStandardMaterial;
  public readonly parkBirdPlumage: THREE.MeshStandardMaterial;

  public readonly waterNormalMap: THREE.DataTexture;
  public readonly ownedMaterials: THREE.Material[] = [];
  public readonly ownedTextures: THREE.Texture[] = [];

  private trackMaps(maps: RichPbrMaps): RichPbrMaps {
    this.ownedTextures.push(maps.map, maps.normalMap, maps.roughnessMap, maps.aoMap);
    return maps;
  }

  constructor(size: number = 256, anisotropy: number = 4) {
    const texSize = Math.max(64, Math.min(512, size));

    // 1. Authentic Sindhi / Karachi Kashi blue-teal-turquoise-cream glazed ceramic mosaic
    const kashiMaps = this.trackMaps(
      makePbrSet(texSize, anisotropy, 2.8, (px, h, r, ao) => {
        const tiles = 4;
        for (let y = 0; y < texSize; y++) {
          const v = y / texSize;
          const rowF = v * tiles;
          const lv = rowF - Math.floor(rowF);
          for (let x = 0; x < texSize; x++) {
            const u = x / texSize;
            const colF = u * tiles;
            const lu = colF - Math.floor(colF);
            const p = y * texSize + x;
            const edge = Math.min(lu, 1 - lu, lv, 1 - lv);
            const isGrout = edge < 0.04;
            const cx = lu - 0.5;
            const cy = lv - 0.5;
            const dist = Math.hypot(cx, cy);
            const ang = Math.atan2(cy, cx);
            const star = dist < 0.24 + 0.09 * Math.cos(ang * 8);
            const ring = Math.abs(dist - 0.37) < 0.042;
            const cornerPetal = Math.hypot(Math.abs(cx) - 0.5, Math.abs(cy) - 0.5) < 0.16;
            const glazeVar = (fbm(u, v, 8, 911) - 0.5) * 16;

            let rr = 236;
            let gg = 230;
            let bb = 212;
            if (isGrout) {
              rr = 148;
              gg = 144;
              bb = 132;
            } else if (star) {
              const core = dist < 0.12;
              rr = core ? 214 : 22;
              gg = core ? 172 : 98;
              bb = core ? 76 : 152;
            } else if (ring || cornerPetal) {
              rr = 28;
              gg = 132;
              bb = 136;
            }
            const bevel = Math.min(1, edge / 0.1);
            h[p] = isGrout ? 0.12 : 0.72 + bevel * 0.2 + (star ? 0.04 : 0);
            r[p] = isGrout ? 0.94 : 0.18 + (fbm(u, v, 16, 919) - 0.5) * 0.08;
            ao[p] = isGrout ? 0.45 : 0.78 + bevel * 0.22;

            const i = p * 4;
            px[i] = Math.max(0, Math.min(255, Math.round(rr + glazeVar)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round(gg + glazeVar)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round(bb + glazeVar)));
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.kashiMosaicTile = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: kashiMaps.map,
      normalMap: kashiMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: kashiMaps.roughnessMap,
      aoMap: kashiMaps.aoMap,
      aoMapIntensity: 0.7,
      roughness: 1.0,
      metalness: 0.05,
      clearcoat: 0.88,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.15,
    });

    // 2. Carved pale golden Gizri sandstone urns / balusters / birdbaths with basal moss
    const urnMaps = this.trackMaps(
      makePbrSet(texSize, anisotropy, 2.5, (px, h, r, ao) => {
        for (let y = 0; y < texSize; y++) {
          const v = y / texSize;
          const moss = Math.max(0, 0.26 - v) * 2.4;
          for (let x = 0; x < texSize; x++) {
            const u = x / texSize;
            const flute = 0.5 + 0.5 * Math.cos(u * Math.PI * 16);
            const grain = fbm(u, v, 10, 317);
            const pits = tileableNoise(u, v, 48, 331) > 0.9 ? -0.2 : 0;
            const p = y * texSize + x;
            h[p] = 0.45 + flute * 0.28 + grain * 0.2 + pits;
            r[p] = Math.min(0.97, 0.82 + (1 - flute) * 0.1 + moss * 0.08);
            ao[p] = Math.max(0.42, 0.72 + flute * 0.26 + pits * 0.8 - moss * 0.18);

            const shade = (grain - 0.5) * 28 + (flute - 0.5) * 14 + pits * 28;
            const rr = 204 + shade - moss * 44;
            const gg = 179 + shade * 0.92 - moss * 12;
            const bb = 132 + shade * 0.78 - moss * 36;
            const i = p * 4;
            px[i] = Math.max(0, Math.min(255, Math.round(rr)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round(gg)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round(bb)));
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.sandstoneCarvedUrn = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: urnMaps.map,
      normalMap: urnMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: urnMaps.roughnessMap,
      aoMap: urnMaps.aoMap,
      aoMapIntensity: 0.78,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.76,
    });

    // 3. Vibrant layered marigold orange & saffron blossoms on deep foliage base
    const marigoldMaps = this.trackMaps(
      makePbrSet(texSize, anisotropy, 3.0, (px, h, r, ao) => {
        for (let y = 0; y < texSize; y++) {
          const v = y / texSize;
          for (let x = 0; x < texSize; x++) {
            const u = x / texSize;
            const n1 = tileableNoise(u, v, 14, 701);
            const n2 = fbm(u, v, 24, 709);
            const bloom = n1 * 0.65 + n2 * 0.35;
            const isGold = bloom > 0.68;
            const isOrange = bloom > 0.48;
            const p = y * texSize + x;
            h[p] = bloom;
            r[p] = isOrange ? 0.74 : 0.88;
            ao[p] = 0.54 + bloom * 0.46;

            let rr = 48;
            let gg = 92;
            let bb = 38;
            if (isGold) {
              rr = 248;
              gg = 194;
              bb = 32;
            } else if (isOrange) {
              rr = 232;
              gg = 108;
              bb = 18;
            }
            const d = (tileableNoise(u, v, 56, 719) - 0.5) * 26;
            const i = p * 4;
            px[i] = Math.max(0, Math.min(255, Math.round(rr + d)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round(gg + d * 0.8)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round(bb + d * 0.4)));
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.marigoldBlossom = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: marigoldMaps.map,
      normalMap: marigoldMaps.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: marigoldMaps.roughnessMap,
      aoMap: marigoldMaps.aoMap,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.65,
    });

    // 4. Lush Karachi magenta-crimson bougainvillea creeper bracts & dark leaves
    const bougMaps = this.trackMaps(
      makePbrSet(texSize, anisotropy, 2.8, (px, h, r, ao) => {
        for (let y = 0; y < texSize; y++) {
          const v = y / texSize;
          for (let x = 0; x < texSize; x++) {
            const u = x / texSize;
            const cluster = fbm(u, v, 10, 811);
            const petal = tileableNoise(u, v, 32, 823);
            const val = cluster * 0.6 + petal * 0.4;
            const p = y * texSize + x;
            h[p] = val;
            r[p] = val > 0.5 ? 0.68 : 0.84;
            ao[p] = 0.48 + val * 0.52;

            let rr = 42;
            let gg = 84;
            let bb = 38;
            if (val > 0.68) {
              rr = 228;
              gg = 48;
              bb = 132;
            } else if (val > 0.51) {
              rr = 188;
              gg = 28;
              bb = 96;
            }
            const d = (petal - 0.5) * 24;
            const i = p * 4;
            px[i] = Math.max(0, Math.min(255, Math.round(rr + d)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round(gg + d * 0.5)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round(bb + d * 0.8)));
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.bougainvilleaMagenta = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bougMaps.map,
      normalMap: bougMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: bougMaps.roughnessMap,
      aoMap: bougMaps.aoMap,
      aoMapIntensity: 0.76,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.7,
    });

    // 5. Shimmering emerald-turquoise water for Sabil trough & Lotus Reflecting Basin
    const waterMaps = this.trackMaps(
      makePbrSet(texSize, anisotropy, 2.2, (px, h, r, ao) => {
        for (let y = 0; y < texSize; y++) {
          const v = y / texSize;
          for (let x = 0; x < texSize; x++) {
            const u = x / texSize;
            const rip =
              Math.sin(u * Math.PI * 10 + fbm(u, v, 4, 41) * 3.0) * 0.25 +
              Math.cos(v * Math.PI * 12 + fbm(u, v, 6, 53) * 2.5) * 0.25 +
              fbm(u, v, 10, 67) * 0.5;
            const p = y * texSize + x;
            h[p] = rip;
            r[p] = 0.06 + Math.abs(rip - 0.5) * 0.08;
            ao[p] = 0.92;
            const i = p * 4;
            px[i] = Math.max(0, Math.min(255, Math.round(28 + rip * 26)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round(108 + rip * 38)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round(126 + rip * 44)));
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.waterNormalMap = waterMaps.normalMap;
    this.waterPool = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: waterMaps.map,
      normalMap: waterMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: waterMaps.roughnessMap,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 1.45,
    });

    // 6. Inlaid black-and-cream marble chess / ludo garden table top
    const chessMaps = this.trackMaps(
      makePbrSet(texSize, anisotropy, 1.4, (px, h, r, ao) => {
        const sq = 8;
        for (let y = 0; y < texSize; y++) {
          const v = y / texSize;
          const border = v < 0.1 || v > 0.9;
          for (let x = 0; x < texSize; x++) {
            const u = x / texSize;
            const inFrame = border || u < 0.1 || u > 0.9;
            const p = y * texSize + x;
            const vein = (fbm(u, v, 8, 521) - 0.5) * 18;
            let rr = 192;
            let gg = 172;
            let bb = 138;
            if (!inFrame) {
              const cx = Math.floor(((u - 0.1) / 0.8) * sq);
              const cy = Math.floor(((v - 0.1) / 0.8) * sq);
              const dark = (cx + cy) % 2 === 1;
              rr = dark ? 44 : 232;
              gg = dark ? 48 : 224;
              bb = dark ? 52 : 204;
            }
            h[p] = inFrame ? 0.72 : 0.62;
            r[p] = inFrame ? 0.42 : 0.24;
            ao[p] = 0.96;
            const i = p * 4;
            px[i] = Math.max(0, Math.min(255, Math.round(rr + vein)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round(gg + vein)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round(bb + vein)));
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.chessStoneTop = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: chessMaps.map,
      normalMap: chessMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: chessMaps.roughnessMap,
      aoMap: chessMaps.aoMap,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 1.05,
    });

    // 7. Brushed engraved brass heritage plaque lectern face
    const plaqueTex = makeCanvasSign(
      512,
      320,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#c89d46');
        g.addColorStop(0.5, '#e0bc66');
        g.addColorStop(1, '#9f762b');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#33240c';
        ctx.lineWidth = 10;
        ctx.strokeRect(18, 18, w - 36, h - 36);
        ctx.lineWidth = 2.5;
        ctx.strokeRect(30, 30, w - 60, h - 60);
        ctx.fillStyle = '#241806';
        ctx.textAlign = 'center';
        ctx.font = 'bold 34px Georgia, serif';
        ctx.fillText('JAHANGIR PARK', w / 2, 86);
        ctx.font = 'bold 20px Georgia, serif';
        ctx.fillText('BEHRAM BAGH  •  EST. 1883', w / 2, 120);
        ctx.font = '15px Georgia, serif';
        ctx.fillText('Donated to the citizens of Karachi by', w / 2, 164);
        ctx.fillText('Khan Bahadur Behramjee Jehangirjee Rajkotwala', w / 2, 188);
        ctx.fillText('Historic Cricket Grounds  •  Opened Nauroze 1893', w / 2, 224);
        ctx.font = 'italic 14px Georgia, serif';
        ctx.fillText('Restored for Karachi Families  •  Saddar Heritage Precinct', w / 2, 266);
      },
      anisotropy,
      [200, 158, 74],
    );
    this.ownedTextures.push(plaqueTex);
    this.brassPlaque = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: plaqueTex,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 1.35,
    });

    // 8. Bilingual green-cream-gold RO Drinking Water Sabil enamel signboard
    const sabilTex = makeCanvasSign(
      512,
      160,
      (ctx, w, h) => {
        ctx.fillStyle = '#155444';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#dfb457';
        ctx.lineWidth = 8;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#fbf4df';
        ctx.textAlign = 'center';
        ctx.font = 'bold 30px Georgia, serif';
        ctx.fillText('CLEAN DRINKING WATER', w / 2, 62);
        ctx.fillStyle = '#f2cb72';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText('R.O. SABIL PLANT  •  FREE PUBLIC SERVICE', w / 2, 102);
        ctx.fillStyle = '#d7efe6';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('صاف پینے کا پانی', w / 2, 136);
      },
      anisotropy,
      [24, 92, 74],
    );
    this.ownedTextures.push(sabilTex);
    this.sabilSignboard = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sabilTex,
      emissive: new THREE.Color(0x1f4f3c),
      emissiveMap: sabilTex,
      emissiveIntensity: 0.14,
      roughness: 0.36,
      metalness: 0.18,
    });

    // 9. Aged oiled Burma teak pergola beams & picnic benches
    const timberMaps = this.trackMaps(
      makePbrSet(texSize, anisotropy, 2.2, (px, h, r, ao) => {
        for (let y = 0; y < texSize; y++) {
          const v = y / texSize;
          for (let x = 0; x < texSize; x++) {
            const u = x / texSize;
            const grain = fbm(u * 2.5, v * 0.4, 8, 223);
            const ring = Math.sin((u * 14 + grain * 4.5) * Math.PI) * 0.5 + 0.5;
            const p = y * texSize + x;
            h[p] = 0.4 + grain * 0.35 + ring * 0.25;
            r[p] = 0.72 + (1 - ring) * 0.16;
            ao[p] = 0.7 + ring * 0.28;
            const shade = (grain - 0.5) * 28 + (ring - 0.5) * 18;
            const i = p * 4;
            px[i] = Math.max(0, Math.min(255, Math.round(112 + shade)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round(74 + shade * 0.8)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round(44 + shade * 0.65)));
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.creeperTimber = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: timberMaps.map,
      normalMap: timberMaps.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: timberMaps.roughnessMap,
      aoMap: timberMaps.aoMap,
      aoMapIntensity: 0.72,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.84,
    });

    // 10. Hand-thrown terracotta clay pots with mineral salt efflorescence rings
    const potMaps = this.trackMaps(
      makePbrSet(texSize, anisotropy, 2.0, (px, h, r, ao) => {
        for (let y = 0; y < texSize; y++) {
          const v = y / texSize;
          const saltBand = Math.exp(-Math.pow((v - 0.36) / 0.14, 2)) * fbm(0.3, v, 8, 601);
          for (let x = 0; x < texSize; x++) {
            const u = x / texSize;
            const lathe = Math.sin(v * Math.PI * 24) * 0.08;
            const grit = fbm(u, v, 14, 607);
            const salt = saltBand * (0.4 + 0.6 * tileableNoise(u, v, 16, 617));
            const p = y * texSize + x;
            h[p] = 0.55 + lathe + grit * 0.25;
            r[p] = Math.min(0.96, 0.84 + salt * 0.1);
            ao[p] = 0.78 + grit * 0.22;
            const d = (grit - 0.5) * 26;
            const i = p * 4;
            px[i] = Math.max(0, Math.min(255, Math.round(176 + d + salt * 48)));
            px[i + 1] = Math.max(0, Math.min(255, Math.round(92 + d * 0.7 + salt * 76)));
            px[i + 2] = Math.max(0, Math.min(255, Math.round(62 + d * 0.55 + salt * 88)));
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.terracottaPot = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: potMaps.map,
      normalMap: potMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: potMaps.roughnessMap,
      aoMap: potMaps.aoMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.72,
    });

    // 11. Lily pad waxy foliage & pink lotus blossoms
    const lilyMaps = this.trackMaps(
      makePbrSet(128, anisotropy, 1.6, (px, h, r, ao) => {
        for (let y = 0; y < 128; y++) {
          const v = y / 128;
          for (let x = 0; x < 128; x++) {
            const u = x / 128;
            const veins = 0.5 + 0.5 * Math.cos(Math.atan2(v - 0.5, u - 0.5) * 14);
            const m = fbm(u, v, 8, 409);
            const p = y * 128 + x;
            h[p] = 0.45 + veins * 0.25 + m * 0.25;
            r[p] = 0.56 + (1 - veins) * 0.14;
            ao[p] = 0.74 + m * 0.26;
            const i = p * 4;
            px[i] = Math.round(48 + m * 24 + veins * 14);
            px[i + 1] = Math.round(112 + m * 30 + veins * 12);
            px[i + 2] = Math.round(46 + m * 14);
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.lilyPadFoliage = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: lilyMaps.map,
      normalMap: lilyMaps.normalMap,
      roughnessMap: lilyMaps.roughnessMap,
      aoMap: lilyMaps.aoMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.75,
    });

    this.lotusPetal = new THREE.MeshStandardMaterial({
      color: 0xf490b2,
      roughness: 0.58,
      metalness: 0.0,
      envMapIntensity: 0.85,
    });

    // 12. Warm vintage string festoon lantern bulb (ramped with nightFactor)
    this.festoonBulbGlow = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: new THREE.Color(0xffb858),
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.05,
    });

    // 13. Painted weathered cast-iron heritage bollards & floral archways
    const ironMaps = this.trackMaps(
      makePbrSet(128, anisotropy, 2.0, (px, h, r, ao) => {
        for (let y = 0; y < 128; y++) {
          const v = y / 128;
          for (let x = 0; x < 128; x++) {
            const u = x / 128;
            const n = fbm(u, v, 10, 541);
            const p = y * 128 + x;
            h[p] = n;
            r[p] = 0.44 + (1 - n) * 0.22;
            ao[p] = 0.72 + n * 0.28;
            const i = p * 4;
            px[i] = Math.round(28 + n * 18);
            px[i + 1] = Math.round(42 + n * 20);
            px[i + 2] = Math.round(36 + n * 18);
            px[i + 3] = 255;
          }
        }
      }),
    );
    this.castIronHeritage = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ironMaps.map,
      normalMap: ironMaps.normalMap,
      roughnessMap: ironMaps.roughnessMap,
      aoMap: ironMaps.aoMap,
      roughness: 1.0,
      metalness: 0.78,
      envMapIntensity: 1.24,
    });

    // 14. Instanced-colored soaring park pigeon/dove satin plumage
    this.parkBirdPlumage = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: false,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.78,
    });

    this.ownedMaterials.push(
      this.kashiMosaicTile,
      this.sandstoneCarvedUrn,
      this.marigoldBlossom,
      this.bougainvilleaMagenta,
      this.waterPool,
      this.chessStoneTop,
      this.brassPlaque,
      this.sabilSignboard,
      this.creeperTimber,
      this.terracottaPot,
      this.lilyPadFoliage,
      this.lotusPetal,
      this.festoonBulbGlow,
      this.castIronHeritage,
      this.parkBirdPlumage,
    );
  }

  public setNightFactor(nightFactor: number): void {
    const nf = Math.max(0, Math.min(1, nightFactor));
    const t = Math.max(0, Math.min(1, (nf - 0.04) / 0.8));
    const ramp = t * t * (3 - 2 * t);
    this.festoonBulbGlow.emissiveIntensity = 0.25 + ramp * 2.9;
    this.sabilSignboard.emissiveIntensity = 0.14 + ramp * 0.92;
  }

  public getAllMaterials(): THREE.Material[] {
    return [...this.ownedMaterials];
  }

  public dispose(): void {
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.ownedTextures) t.dispose();
  }
}
