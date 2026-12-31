import * as THREE from 'three';
import { createBoxGeometryWorldUV } from './polygonGeometry';
import { pointOk, rectOk, type ParishRoomKitContext } from './StPatricksParishRoomKit';
import type { GadhiallyDetailMaterials } from './GadhiallyInteriorTextures';

export interface GadhiallyShopCtx {
  kit: ParishRoomKitContext;
  dtex: GadhiallyDetailMaterials;
  brass: THREE.Material;
  iron: THREE.Material;
  lampGlass: THREE.Material;
  plasterMat: THREE.Material;
}

function makeLocalGroup(sc: GadhiallyShopCtx, name: string, u: number, dIn: number, localYaw = 0, yOffset = 0): THREE.Group {
  const wp = sc.kit.toWorld(u, dIn);
  const g = new THREE.Group();
  g.name = `gadhially_${name}`;
  g.position.set(wp.x, sc.kit.floorY + yOffset, wp.z);
  g.rotation.y = sc.kit.doorFaceYaw + localYaw;
  sc.kit.furnGrp.add(g);
  return g;
}

/** Octagonal-plinth colonial arcade column reaching cleanly up to the ceiling beam soffit. */
export function addColonialColumn(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  withSconce = false,
  sconceYaw = 0,
): void {
  if (!pointOk(sc.kit, u, dIn, 0.45)) return;
  const { kit, dtex, brass, lampGlass, plasterMat } = sc;
  const colH = kit.ceilY - kit.floorY - 0.16;
  const g = makeLocalGroup(sc, `col_${name}`, u, dIn);

  // Base plinth + torus molding
  const base1 = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.56, 0.24, 0.56)), dtex.darkTeak, `${g.name}_b1`);
  base1.position.y = 0.12;
  const base2 = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.46, 0.65, 0.46)), dtex.marbleWhite, `${g.name}_b2`);
  base2.position.y = 0.56;
  const ring = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.08, 12)), brass, `${g.name}_ring`);
  ring.position.y = 0.92;
  // Smooth tapering colonial plaster shaft
  const shaftH = Math.max(1.2, colH - 1.32);
  const shaft = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.18, 0.21, shaftH, 16)), plasterMat, `${g.name}_shaft`);
  shaft.position.y = 0.96 + shaftH * 0.5;
  // Moulded capital
  const neck = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.24, 0.19, 0.12, 12)), brass, `${g.name}_neck`);
  neck.position.y = colH - 0.3;
  const cap = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.58, 0.22, 0.58)), plasterMat, `${g.name}_cap`);
  cap.position.y = colH - 0.11;
  g.add(base1, base2, ring, shaft, neck, cap);

  if (withSconce) {
    const scGrp = new THREE.Group();
    scGrp.rotation.y = sconceYaw;
    scGrp.position.y = 2.55;
    const plate = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 10)), brass, `${g.name}_sp`);
    plate.rotation.x = Math.PI * 0.5;
    plate.position.z = 0.21;
    const arm = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.03, 0.03, 0.18)), brass, `${g.name}_sa`);
    arm.position.set(0, 0.02, 0.29);
    const globe = kit.makeMesh(kit.trackGeo(new THREE.SphereGeometry(0.1, 10, 8)), lampGlass, `${g.name}_sg`);
    globe.position.set(0, 0.12, 0.36);
    scGrp.add(plate, arm, globe);
    g.add(scGrp);
  }
}

/** Framed wall artwork, mirror, diploma, Snellen chart, or sepia print with moulded teak frame. */
export function addFramedArt(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  yCenter: number,
  w: number,
  h: number,
  localYaw: number,
  faceMat: THREE.Material,
  frameMat?: THREE.Material,
): void {
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `art_${name}`, u, dIn, localYaw, yCenter);
  const fMat = frameMat ?? dtex.darkTeak;
  const back = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.045)), fMat, `${g.name}_frame`);
  const art = kit.makeMesh(kit.trackGeo(new THREE.PlaneGeometry(w, h)), faceMat, `${g.name}_face`);
  art.position.z = 0.025;
  // Brass top picture cleat
  const cleat = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w * 0.32, 0.03, 0.02)), brass, `${g.name}_cleat`);
  cleat.position.set(0, -h * 0.5 - 0.035, 0.026);
  g.add(back, art, cleat);
}

/** Brass-and-glass colonial wall sconce fixture synced with building interior lighting. */
export function addWallSconce(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  y: number,
  localYaw: number,
): void {
  const { kit, brass, lampGlass } = sc;
  const g = makeLocalGroup(sc, `sconce_${name}`, u, dIn, localYaw, y);
  const plate = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 10)), brass, `${g.name}_p`);
  plate.rotation.x = Math.PI * 0.5;
  const arm = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.035, 0.035, 0.18)), brass, `${g.name}_a`);
  arm.position.set(0, 0, 0.1);
  const shade = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.055, 0.1, 0.14, 10)), lampGlass, `${g.name}_g`);
  shade.position.set(0, 0.09, 0.17);
  g.add(plate, arm, shade);
}

/** Vintage brass-and-iron mechanical cash register. */
export function addCashRegister(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  localYaw = 0,
  yBase = 0.8,
): void {
  const { kit, brass, iron } = sc;
  const g = makeLocalGroup(sc, `reg_${name}`, u, dIn, localYaw, yBase);
  const drawer = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.42, 0.12, 0.34)), brass, `${g.name}_drw`);
  drawer.position.y = 0.06;
  const body = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.36, 0.24, 0.24)), brass, `${g.name}_body`);
  body.position.set(0, 0.22, -0.03);
  const keys = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.28, 0.08, 0.14)), iron, `${g.name}_keys`);
  keys.position.set(0, 0.18, 0.09);
  keys.rotation.x = 0.55;
  const flag = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.18, 0.09, 0.03)), kit.tex.paperWhite, `${g.name}_amt`);
  flag.position.set(0, 0.38, -0.06);
  g.add(drawer, body, keys, flag);
}

/** Floor-to-ceiling teak apothecary cabinet packed with amber, emerald & cobalt tincture bottles + pill jars. */
export function addApothecaryCabinet(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  w: number,
  localYaw = 0,
): void {
  const isSide = Math.abs(Math.sin(localYaw)) > 0.7;
  if (!rectOk(sc.kit, u, dIn, isSide ? 0.52 : w, isSide ? w : 0.52, 0.3)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `apoth_${name}`, u, dIn, localYaw);
  const h = 2.65;
  const d = 0.42;

  // Back panel + lower drawer bank
  const back = kit.makeMesh(kit.trackGeo(createBoxGeometryWorldUV(w, h, 0.05, 0.4)), dtex.darkTeak, `${g.name}_back`);
  back.position.set(0, h * 0.5, -d * 0.45);
  const lower = kit.makeMesh(kit.trackGeo(createBoxGeometryWorldUV(w, 0.86, d, 0.4)), dtex.darkTeak, `${g.name}_low`);
  lower.position.y = 0.43;
  // Side cheeks & crown cornice
  const sideGeo = kit.trackGeo(createBoxGeometryWorldUV(0.06, h, d, 0.4));
  const sl = kit.makeMesh(sideGeo, dtex.darkTeak, `${g.name}_sl`);
  sl.position.set(-w * 0.5 + 0.03, h * 0.5, 0);
  const sr = kit.makeMesh(sideGeo, dtex.darkTeak, `${g.name}_sr`);
  sr.position.set(w * 0.5 - 0.03, h * 0.5, 0);
  const crown = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.14, 0.12, d + 0.1)), dtex.darkTeak, `${g.name}_crown`);
  crown.position.y = h + 0.04;
  g.add(back, lower, sl, sr, crown);

  // Brass drawer pulls on lower apothecary drawers
  const cols = Math.max(3, Math.floor(w / 0.52));
  const pullGeo = kit.trackGeo(new THREE.BoxGeometry(0.08, 0.025, 0.025));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < cols; c++) {
      const px = -w * 0.44 + ((c + 0.5) / cols) * (w * 0.88);
      const pull = kit.makeMesh(pullGeo, brass, `${g.name}_p_${r}_${c}`);
      pull.position.set(px, 0.22 + r * 0.24, d * 0.51);
      g.add(pull);
    }
  }

  // 4 upper shelves loaded with colored glass tincture bottles & white porcelain pill jars
  const shelfGeo = kit.trackGeo(new THREE.BoxGeometry(w - 0.08, 0.035, d - 0.06));
  const bottleMats = [dtex.glassAmber, dtex.glassEmerald, dtex.glassCobalt, kit.tex.porcelain];
  const botGeo = kit.trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.16, 8));
  const jarGeo = kit.trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.13, 8));
  const count = Math.max(6, Math.floor(w / 0.18));
  for (let s = 0; s < 4; s++) {
    const sy = 1.0 + s * 0.4;
    const shelf = kit.makeMesh(shelfGeo, dtex.darkTeak, `${g.name}_sh_${s}`);
    shelf.position.y = sy;
    g.add(shelf);
    for (let b = 0; b < count; b++) {
      const bx = -w * 0.44 + ((b + 0.5) / count) * (w * 0.88);
      const mat = bottleMats[(b * 3 + s) % bottleMats.length];
      const isJar = (b + s) % 4 === 3;
      const vessel = kit.makeMesh(isJar ? jarGeo : botGeo, mat, `${g.name}_bt_${s}_${b}`);
      vessel.position.set(bx, sy + (isJar ? 0.08 : 0.095), 0.02);
      g.add(vessel);
    }
  }
}

/** Marble-top counter with brass double-pan apothecary balance scale & stone mortar/pestle. */
export function addMarbleApothecaryCounter(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  w: number,
  localYaw = 0,
): void {
  if (!rectOk(sc.kit, u, dIn, w, 0.85, 0.35)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `apoth_ctr_${name}`, u, dIn, localYaw);
  const body = kit.makeMesh(kit.trackGeo(createBoxGeometryWorldUV(w, 0.86, 0.72, 0.45)), dtex.darkTeak, `${g.name}_b`);
  body.position.y = 0.43;
  const top = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.1, 0.06, 0.8)), dtex.marbleWhite, `${g.name}_t`);
  top.position.y = 0.89;
  g.add(body, top);

  // Brass double-pan balance scale
  const sb = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.24, 0.04, 0.14)), dtex.darkTeak, `${g.name}_sb`);
  sb.position.set(-w * 0.25, 0.94, 0);
  const stem = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.34, 8)), brass, `${g.name}_ss`);
  stem.position.set(-w * 0.25, 1.12, 0);
  const beam = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.32, 0.016, 0.018)), brass, `${g.name}_bm`);
  beam.position.set(-w * 0.25, 1.28, 0);
  const panGeo = kit.trackGeo(new THREE.CylinderGeometry(0.06, 0.04, 0.018, 10));
  for (const sx of [-0.14, 0.14]) {
    const pan = kit.makeMesh(panGeo, brass, `${g.name}_pan`);
    pan.position.set(-w * 0.25 + sx, 1.12, 0);
    g.add(pan);
  }
  // Stone mortar & pestle
  const mortar = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.075, 0.055, 0.11, 10)), kit.tex.porcelain, `${g.name}_mor`);
  mortar.position.set(w * 0.1, 0.975, 0.04);
  const pestle = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.016, 0.024, 0.15, 8)), kit.tex.porcelain, `${g.name}_pes`);
  pestle.position.set(w * 0.12, 1.04, 0.04);
  pestle.rotation.z = -0.38;
  // Open prescription ledger
  const book = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.34, 0.03, 0.24)), kit.tex.paperWhite, `${g.name}_bk`);
  book.position.set(w * 0.32, 0.935, 0.06);
  g.add(sb, stem, beam, mortar, pestle, book);
}

/** Illuminated velvet-lined glass showcase counter displaying spectacles or watches. */
export function addGlassDisplayCounter(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  w: number,
  localYaw: number,
  velvetMat: THREE.Material,
  itemsKind: 'spectacles' | 'watches',
): void {
  if (!rectOk(sc.kit, u, dIn, w, 0.72, 0.35)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `vitrine_${name}`, u, dIn, localYaw);
  const base = kit.makeMesh(kit.trackGeo(createBoxGeometryWorldUV(w, 0.64, 0.64, 0.45)), dtex.darkTeak, `${g.name}_b`);
  base.position.y = 0.32;
  const tray = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w - 0.08, 0.04, 0.56)), velvetMat, `${g.name}_vel`);
  tray.position.y = 0.66;
  const glass = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w - 0.04, 0.34, 0.6)), dtex.glassCase, `${g.name}_gl`);
  glass.position.y = 0.85;
  const rim = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.02, 0.03, 0.64)), brass, `${g.name}_rim`);
  rim.position.y = 1.025;
  g.add(base, tray, glass, rim);

  const count = Math.max(4, Math.floor(w / 0.34));
  for (let i = 0; i < count; i++) {
    const ix = -w * 0.4 + (i / Math.max(1, count - 1)) * (w * 0.8);
    if (itemsKind === 'spectacles') {
      const l1 = kit.makeMesh(kit.trackGeo(new THREE.TorusGeometry(0.032, 0.006, 6, 10)), brass, `${g.name}_sp1_${i}`);
      const l2 = kit.makeMesh(kit.trackGeo(new THREE.TorusGeometry(0.032, 0.006, 6, 10)), brass, `${g.name}_sp2_${i}`);
      l1.rotation.x = -Math.PI * 0.35;
      l2.rotation.x = -Math.PI * 0.35;
      l1.position.set(ix - 0.036, 0.72, 0.06);
      l2.position.set(ix + 0.036, 0.72, 0.06);
      g.add(l1, l2);
    } else {
      const wCase = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.022, 10)), brass, `${g.name}_wt_${i}`);
      wCase.position.set(ix, 0.7, 0.04);
      const face = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.024, 10)), kit.tex.paperWhite, `${g.name}_wf_${i}`);
      face.position.set(ix, 0.702, 0.04);
      g.add(wCase, face);
    }
  }
}

/** Tall carved teak Grandfather Pendulum Clock with brass pendulum & hanging cylinder weights. */
export function addGrandfatherClock(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  localYaw = 0,
): void {
  if (!pointOk(sc.kit, u, dIn, 0.45)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `gclock_${name}`, u, dIn, localYaw);
  const plinth = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.62, 0.56, 0.4)), dtex.darkTeak, `${g.name}_pl`);
  plinth.position.y = 0.28;
  const waist = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.46, 1.12, 0.32)), dtex.darkTeak, `${g.name}_wst`);
  waist.position.y = 1.12;
  const hood = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.58, 0.56, 0.38)), dtex.darkTeak, `${g.name}_hood`);
  hood.position.y = 1.94;
  const crest = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.38, 12, 1, false, 0, Math.PI)), dtex.darkTeak, `${g.name}_crest`);
  crest.rotation.z = Math.PI * 0.5;
  crest.rotation.y = Math.PI * 0.5;
  crest.position.y = 2.22;
  // Clock face
  const dial = kit.makeMesh(kit.trackGeo(new THREE.CircleGeometry(0.18, 16)), kit.tex.wallClock, `${g.name}_dial`);
  dial.position.set(0, 1.94, 0.196);
  // Visible brass pendulum & weights behind glass waist door
  const glass = kit.makeMesh(kit.trackGeo(new THREE.PlaneGeometry(0.32, 0.92)), dtex.glassCase, `${g.name}_gl`);
  glass.position.set(0, 1.12, 0.165);
  const rod = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.018, 0.72, 0.018)), brass, `${g.name}_rod`);
  rod.position.set(0, 1.18, 0.12);
  const bob = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.028, 12)), brass, `${g.name}_bob`);
  bob.rotation.x = Math.PI * 0.5;
  bob.position.set(0, 0.82, 0.12);
  const wtGeo = kit.trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 8));
  for (const sx of [-0.1, 0.1]) {
    const wt = kit.makeMesh(wtGeo, brass, `${g.name}_wt`);
    wt.position.set(sx, 1.24, 0.11);
    g.add(wt);
  }
  g.add(plinth, waist, hood, crest, dial, glass, rod, bob);
}

/** Long Irani Cafe glass bakery display vitrine packed with tiered trays of biscuits, mawa cake & buns. */
export function addBakeryVitrine(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  w: number,
  localYaw = 0,
): void {
  if (!rectOk(sc.kit, u, dIn, w, 0.82, 0.35)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `bakery_${name}`, u, dIn, localYaw);
  const base = kit.makeMesh(kit.trackGeo(createBoxGeometryWorldUV(w, 0.68, 0.76, 0.4)), dtex.darkTeak, `${g.name}_b`);
  base.position.y = 0.34;
  const marble = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.08, 0.05, 0.82)), dtex.marbleWhite, `${g.name}_mb`);
  marble.position.y = 0.7;
  const glass = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w - 0.04, 0.64, 0.68)), dtex.glassCase, `${g.name}_gl`);
  glass.position.y = 1.04;
  const topTrim = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.04, 0.035, 0.72)), brass, `${g.name}_trim`);
  topTrim.position.y = 1.37;
  g.add(base, marble, glass, topTrim);

  // 2 inner pastry shelves with golden khara biscuits, mawa cakes, cream rolls & buns
  const trayGeo = kit.trackGeo(new THREE.BoxGeometry(0.42, 0.02, 0.42));
  const pastryCols = [dtex.copper, kit.tex.bankerShade, kit.tex.paperWhite, kit.tex.terrazzoSchool];
  const bays = Math.max(2, Math.floor(w / 0.68));
  for (let s = 0; s < 2; s++) {
    const sy = 0.84 + s * 0.28;
    const shelf = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w - 0.1, 0.022, 0.56)), dtex.marbleWhite, `${g.name}_sh_${s}`);
    shelf.position.y = sy;
    g.add(shelf);
    for (let b = 0; b < bays; b++) {
      const tx = -w * 0.36 + (b / Math.max(1, bays - 1)) * (w * 0.72);
      const tray = kit.makeMesh(trayGeo, brass, `${g.name}_tr_${s}_${b}`);
      tray.position.set(tx, sy + 0.02, 0);
      g.add(tray);
      for (let p = 0; p < 3; p++) {
        const loaf = kit.makeMesh(
          kit.trackGeo(new THREE.BoxGeometry(0.11, 0.08 + (p % 2) * 0.03, 0.24)),
          pastryCols[(b + p + s) % pastryCols.length],
          `${g.name}_pst_${s}_${b}_${p}`,
        );
        loaf.position.set(tx - 0.12 + p * 0.12, sy + 0.075, 0);
        g.add(loaf);
      }
    }
  }
}

/** Marble Irani cafe tea counter topped with a gleaming brass samovar/urn, copper kettle & stacked saucers. */
export function addBrassSamovarCounter(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  w: number,
  localYaw = 0,
): void {
  if (!rectOk(sc.kit, u, dIn, w, 0.84, 0.35)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `samovar_${name}`, u, dIn, localYaw);
  const body = kit.makeMesh(kit.trackGeo(createBoxGeometryWorldUV(w, 0.88, 0.74, 0.42)), dtex.darkTeak, `${g.name}_b`);
  body.position.y = 0.44;
  const top = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.1, 0.06, 0.84)), dtex.marbleWhite, `${g.name}_t`);
  top.position.y = 0.91;
  g.add(body, top);

  // Gleaming large brass samovar / dum chai urn
  const urnBase = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.14, 12)), brass, `${g.name}_ub`);
  urnBase.position.set(-w * 0.26, 1.01, 0);
  const urnBody = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.2, 0.15, 0.42, 14)), brass, `${g.name}_um`);
  urnBody.position.set(-w * 0.26, 1.29, 0);
  const urnLid = kit.makeMesh(kit.trackGeo(new THREE.SphereGeometry(0.18, 12, 8)), brass, `${g.name}_ul`);
  urnLid.position.set(-w * 0.26, 1.5, 0);
  const chimney = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.2, 10)), dtex.copper, `${g.name}_uc`);
  chimney.position.set(-w * 0.26, 1.66, 0);
  // Spout
  const spout = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.015, 0.02, 0.12, 8)), brass, `${g.name}_sp`);
  spout.rotation.x = Math.PI * 0.5;
  spout.position.set(-w * 0.26, 1.16, 0.22);
  // Copper kettle beside urn
  const ket = kit.makeMesh(kit.trackGeo(new THREE.SphereGeometry(0.12, 10, 8)), dtex.copper, `${g.name}_ket`);
  ket.position.set(w * 0.06, 1.05, 0.04);
  // Stacked white porcelain saucers & chai cups
  const stackGeo = kit.trackGeo(new THREE.CylinderGeometry(0.075, 0.065, 0.16, 10));
  for (const sx of [w * 0.26, w * 0.39]) {
    const stk = kit.makeMesh(stackGeo, kit.tex.porcelain, `${g.name}_stk`);
    stk.position.set(sx, 1.02, -0.06);
    g.add(stk);
  }
  g.add(urnBase, urnBody, urnLid, chimney, spout, ket);
}

/** Authentic marble-top Irani cafe table with bentwood pedestal base, teapot, chai cups & biscuit plate. */
export function addIraniCafeTable(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  sittableLabel?: string,
): void {
  if (!rectOk(sc.kit, u, dIn, 1.2, 1.2, 0.45)) return;
  const { kit, dtex, brass, iron } = sc;
  const g = makeLocalGroup(sc, `cafe_tbl_${name}`, u, dIn);

  // Cast-iron claw base + marble square top
  const foot = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 8)), iron, `${g.name}_ft`);
  foot.position.y = 0.03;
  const leg = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.048, 0.06, 0.72, 10)), iron, `${g.name}_lg`);
  leg.position.y = 0.39;
  const top = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.92, 0.05, 0.92)), dtex.marbleWhite, `${g.name}_tp`);
  top.position.y = 0.76;
  const edge = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.96, 0.03, 0.96)), brass, `${g.name}_eg`);
  edge.position.y = 0.745;
  // Porcelain teapot, two chai cups on saucers, biscuit plate & napkin holder
  const pot = kit.makeMesh(kit.trackGeo(new THREE.SphereGeometry(0.085, 10, 8)), kit.tex.porcelain, `${g.name}_pot`);
  pot.position.set(-0.18, 0.85, -0.06);
  const plate = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.11, 0.09, 0.02, 12)), kit.tex.porcelain, `${g.name}_plt`);
  plate.position.set(0.14, 0.8, 0.1);
  const bisc = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.035, 8)), dtex.copper, `${g.name}_bsc`);
  bisc.position.set(0.14, 0.825, 0.1);
  const nap = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.09, 0.09, 0.04)), brass, `${g.name}_nap`);
  nap.position.set(0.24, 0.83, -0.2);
  const cupGeo = kit.trackGeo(new THREE.CylinderGeometry(0.038, 0.03, 0.072, 8));
  for (const [cx, cz] of [[-0.08, 0.24], [0.06, -0.22]] as const) {
    const cup = kit.makeMesh(cupGeo, kit.tex.porcelain, `${g.name}_cup`);
    cup.position.set(cx, 0.82, cz);
    g.add(cup);
  }
  g.add(foot, leg, top, edge, pot, plate, bisc, nap);

  // Two bentwood chairs facing across the marble table (first one optional sittable!)
  for (const [idx, dx, yaw] of [[0, -0.78, Math.PI * 0.5], [1, 0.78, -Math.PI * 0.5]] as const) {
    const cp = kit.toWorld(u + dx, dIn);
    const cg = new THREE.Group();
    cg.name = `gadhially_cafech_${name}_${idx}`;
    cg.position.set(cp.x, kit.floorY, cp.z);
    cg.rotation.y = kit.doorFaceYaw + yaw;
    const seat = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.045, 12)), dtex.darkTeak, `${cg.name}_s`);
    seat.position.y = 0.46;
    const back = kit.makeMesh(kit.trackGeo(new THREE.TorusGeometry(0.2, 0.025, 8, 12, Math.PI)), dtex.darkTeak, `${cg.name}_bk`);
    back.position.set(0, 0.68, -0.18);
    const lGeo = kit.trackGeo(new THREE.CylinderGeometry(0.02, 0.018, 0.46, 6));
    for (const [lx, lz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]] as const) {
      const cl = kit.makeMesh(lGeo, dtex.darkTeak, `${cg.name}_l`);
      cl.position.set(lx, 0.23, lz);
      cg.add(cl);
    }
    cg.add(seat, back);
    kit.furnGrp.add(cg);

    if (idx === 0 && sittableLabel) {
      kit.seats.push({
        id: `gadhially_cafe_seat_${name}`,
        label: sittableLabel,
        group: cg,
        seatKind: 'pew',
        openPrompt: 'Sit for Chai',
        actionLabel: 'Stand Up',
        worldAnchor: { x: cp.x, y: kit.floorY + 0.85, z: cp.z },
        seatWorldPos: { x: cp.x, y: kit.floorY + 1.18, z: cp.z },
        lookAtWorldPos: { x: g.position.x, y: kit.floorY + 0.96, z: g.position.z },
        standReturnWorldPos: {
          x: cp.x - kit.tanDir.x * 0.65,
          y: kit.floorY,
          z: cp.z - kit.tanDir.z * 0.65,
        },
      });
    }
  }
}

/** Angled teak rolling library ladder mounted on a brass rail (Frere Book Depot). */
export function addLibraryLadder(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  localYaw = 0,
): void {
  if (!pointOk(sc.kit, u, dIn, 0.4)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `ladder_${name}`, u, dIn, localYaw);
  const railGeo = kit.trackGeo(new THREE.BoxGeometry(0.05, 2.55, 0.06));
  for (const sx of [-0.22, 0.22]) {
    const rail = kit.makeMesh(railGeo, dtex.darkTeak, `${g.name}_r`);
    rail.position.set(sx, 1.24, 0.24);
    rail.rotation.x = -0.18;
    g.add(rail);
  }
  const rungGeo = kit.trackGeo(new THREE.BoxGeometry(0.42, 0.035, 0.08));
  for (let r = 0; r < 7; r++) {
    const t = (r + 0.6) / 7.5;
    const rung = kit.makeMesh(rungGeo, brass, `${g.name}_rg_${r}`);
    rung.position.set(0, t * 2.48, 0.46 - t * 0.44);
    g.add(rung);
  }
}

/** Tall timber fabric bolt cubbies filled with vibrant folded cloth rolls (Bombay Cloth House). */
export function addClothBoltRack(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  w: number,
  localYaw = 0,
): void {
  if (!rectOk(sc.kit, u, dIn, w, 0.52, 0.35)) return;
  const { kit, dtex } = sc;
  const g = makeLocalGroup(sc, `clothrack_${name}`, u, dIn, localYaw);
  const h = 2.45;
  const frame = kit.makeMesh(kit.trackGeo(createBoxGeometryWorldUV(w, h, 0.46, 0.45)), dtex.darkTeak, `${g.name}_f`);
  frame.position.y = h * 0.5;
  const face = kit.makeMesh(kit.trackGeo(new THREE.PlaneGeometry(w - 0.14, h - 0.18)), dtex.clothBoltsTex, `${g.name}_bolts`);
  face.position.set(0, h * 0.5, 0.236);
  const crown = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.12, 0.1, 0.54)), dtex.darkTeak, `${g.name}_cr`);
  crown.position.y = h + 0.04;
  g.add(frame, face, crown);
}

/** Tailor's wooden mannequin draped with crimson & gold shawl (Bombay Cloth House). */
export function addTailorMannequin(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  drapeMat: THREE.Material,
): void {
  if (!pointOk(sc.kit, u, dIn, 0.35)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `mannequin_${name}`, u, dIn);
  const base = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.22, 0.26, 0.06, 12)), dtex.darkTeak, `${g.name}_b`);
  base.position.y = 0.03;
  const pole = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 0.92, 8)), brass, `${g.name}_p`);
  pole.position.y = 0.5;
  const torso = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.18, 0.14, 0.66, 12)), drapeMat, `${g.name}_t`);
  torso.position.y = 1.24;
  const neck = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.055, 0.07, 0.1, 10)), dtex.darkTeak, `${g.name}_n`);
  neck.position.y = 1.61;
  const drape = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.42, 0.56, 0.08)), dtex.velvetEmerald, `${g.name}_dr`);
  drape.position.set(0.06, 1.18, 0.12);
  drape.rotation.z = 0.18;
  g.add(base, pole, torso, neck, drape);
}

/** Vintage mechanical typewriter with stepped keys, carriage roller & white sheet of paper. */
export function addVintageTypewriter(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  yBase: number,
  localYaw: number,
  bodyMat: THREE.Material,
): void {
  const { kit, brass, iron } = sc;
  const g = makeLocalGroup(sc, `typew_${name}`, u, dIn, localYaw, yBase);
  const base = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.36, 0.08, 0.3)), bodyMat, `${g.name}_b`);
  base.position.y = 0.04;
  const hood = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.32, 0.11, 0.16)), bodyMat, `${g.name}_h`);
  hood.position.set(0, 0.12, -0.05);
  const keys = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.3, 0.035, 0.14)), iron, `${g.name}_k`);
  keys.position.set(0, 0.08, 0.09);
  keys.rotation.x = 0.25;
  const roller = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 10)), brass, `${g.name}_rl`);
  roller.rotation.z = Math.PI * 0.5;
  roller.position.set(0, 0.19, -0.08);
  const paper = kit.makeMesh(kit.trackGeo(new THREE.PlaneGeometry(0.22, 0.24)), kit.tex.paperWhite, `${g.name}_pp`);
  paper.position.set(0, 0.29, -0.12);
  paper.rotation.x = -0.22;
  g.add(base, hood, keys, roller, paper);
}

/** Glass-front Sindh Surgical instrument cabinet holding microscope, flasks & steel trays. */
export function addSurgicalCabinet(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  localYaw = 0,
): void {
  if (!rectOk(sc.kit, u, dIn, 1.9, 0.52, 0.35)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `surg_${name}`, u, dIn, localYaw);
  const w = 1.85;
  const h = 2.15;
  const back = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w, h, 0.06)), kit.tex.porcelain, `${g.name}_bk`);
  back.position.set(0, h * 0.5, -0.22);
  const base = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w, 0.65, 0.46)), kit.tex.steelCabinet, `${g.name}_bs`);
  base.position.y = 0.325;
  const frame = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w, h - 0.65, 0.44)), dtex.glassCase, `${g.name}_gl`);
  frame.position.y = 0.65 + (h - 0.65) * 0.5;
  const cap = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w + 0.06, 0.08, 0.5)), kit.tex.steelCabinet, `${g.name}_cp`);
  cap.position.y = h + 0.02;
  g.add(back, base, frame, cap);

  // Shelves with brass microscope, glass flasks & gleaming steel surgical trays
  for (let s = 0; s < 3; s++) {
    const sy = 0.96 + s * 0.4;
    const sh = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(w - 0.08, 0.025, 0.38)), kit.tex.chrome, `${g.name}_sh_${s}`);
    sh.position.y = sy;
    g.add(sh);
  }
  const mBase = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.14, 0.04, 0.16)), brass, `${g.name}_mb`);
  mBase.position.set(-0.55, 1.0, 0);
  const mTube = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 0.28, 8)), brass, `${g.name}_mt`);
  mTube.position.set(-0.55, 1.15, 0.02);
  mTube.rotation.x = 0.22;
  const flaskGeo = kit.trackGeo(new THREE.CylinderGeometry(0.028, 0.07, 0.19, 10));
  for (const [fx, mat] of [[0.1, dtex.glassCobalt], [0.34, dtex.glassEmerald], [0.58, dtex.glassAmber]] as const) {
    const fl = kit.makeMesh(flaskGeo, mat, `${g.name}_fl`);
    fl.position.set(fx, 1.08, 0.02);
    g.add(fl);
  }
  const tray = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.46, 0.035, 0.28)), kit.tex.chrome, `${g.name}_tr`);
  tray.position.set(-0.2, 1.4, 0.02);
  g.add(mBase, mTube, tray);
}

/** Wall-mounted brass mailbox bank for Gadhially Building's upstairs flats (corner staircase lobby). */
export function addMailboxBank(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  localYaw = 0,
): void {
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `mail_${name}`, u, dIn, localYaw, 1.45);
  const frame = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(1.18, 0.88, 0.14)), dtex.darkTeak, `${g.name}_f`);
  g.add(frame);
  const boxGeo = kit.trackGeo(new THREE.BoxGeometry(0.24, 0.19, 0.04));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const mb = kit.makeMesh(boxGeo, brass, `${g.name}_${r}_${c}`);
      mb.position.set(-0.4 + c * 0.27, 0.24 - r * 0.24, 0.075);
      g.add(mb);
    }
  }
}

/** Classic black Bakelite rotary desk telephone. */
export function addRotaryPhone(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  yBase: number,
  localYaw = 0,
): void {
  const { kit, brass, iron } = sc;
  const g = makeLocalGroup(sc, `phone_${name}`, u, dIn, localYaw, yBase);
  const body = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.16, 0.09, 0.14)), iron, `${g.name}_b`);
  body.position.y = 0.045;
  const dial = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.015, 12)), brass, `${g.name}_d`);
  dial.rotation.x = 0.8;
  dial.position.set(0, 0.085, 0.055);
  const handset = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.22, 0.036, 0.042)), iron, `${g.name}_hs`);
  handset.position.set(0, 0.12, -0.02);
  g.add(body, dial, handset);
}

/** Free-standing brass shawl/dupatta rack with draped colorful textiles (Bombay Cloth House). */
export function addShawlRack(
  sc: GadhiallyShopCtx,
  name: string,
  u: number,
  dIn: number,
  localYaw = 0,
): void {
  if (!rectOk(sc.kit, u, dIn, 1.5, 0.55, 0.35)) return;
  const { kit, dtex, brass } = sc;
  const g = makeLocalGroup(sc, `shawlrack_${name}`, u, dIn, localYaw);
  const pGeo = kit.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 1.62, 8));
  for (const sx of [-0.66, 0.66]) {
    const post = kit.makeMesh(pGeo, brass, `${g.name}_p`);
    post.position.set(sx, 0.81, 0);
    const ft = kit.makeMesh(kit.trackGeo(new THREE.BoxGeometry(0.06, 0.04, 0.44)), brass, `${g.name}_f`);
    ft.position.set(sx, 0.02, 0);
    g.add(post, ft);
  }
  const bar = kit.makeMesh(kit.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 1.36, 8)), brass, `${g.name}_bar`);
  bar.rotation.z = Math.PI * 0.5;
  bar.position.y = 1.6;
  g.add(bar);

  const drapes = [dtex.velvetCrimson, dtex.velvetEmerald, dtex.velvetNavy, dtex.copper, kit.tex.rugCrimson];
  const dGeo = kit.trackGeo(new THREE.BoxGeometry(0.18, 0.96, 0.05));
  drapes.forEach((mat, i) => {
    const dr = kit.makeMesh(dGeo, mat, `${g.name}_dr_${i}`);
    dr.position.set(-0.48 + i * 0.24, 1.12, 0);
    dr.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.08;
    g.add(dr);
  });
}
