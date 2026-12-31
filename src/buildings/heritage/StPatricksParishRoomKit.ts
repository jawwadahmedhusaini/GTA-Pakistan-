import * as THREE from 'three';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import type { EmpressPlaqueFact, EmpressPlaqueRig } from './EmpressMarketCourtyardBuilder';
import type { HeritageMaterials } from './HeritageMaterials';
import type {
  StPatricksInteriorSeatRig,
  StPatricksPipeOrganRig,
} from './StPatricksInteriorPropsBuilder';
import type {
  StPatricksParishCeilingFanRig,
  StPatricksParishDoorRig,
  StPatricksParishTapRig,
} from './StPatricksParishPropsBuilder';
import type { ParishInteriorMaterialLibrary } from './StPatricksParishTextures';
import { createBoxGeometryWorldUV } from './polygonGeometry';
import { distToParishRingXZ, pointInParishPolygonXZ } from './stPatricksParishDoors';

export interface ParishRoomKitContext {
  safeId: string;
  buildingLabel: string;
  clean: LocalPoint2D[];
  floorY: number;
  ceilY: number;
  doorFaceYaw: number;
  toWorld: (u: number, dIn: number) => { x: number; z: number };
  inDir: { x: number; z: number };
  tanDir: { x: number; z: number };
  furnGrp: THREE.Group;
  materials: HeritageMaterials;
  tex: ParishInteriorMaterialLibrary;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh;
  extraMaterials: THREE.Material[];
  roomDoors: StPatricksParishDoorRig[];
  ceilingFans: StPatricksParishCeilingFanRig[];
  taps: StPatricksParishTapRig[];
  seats: StPatricksInteriorSeatRig[];
  infoBoards: EmpressPlaqueRig[];
  fansEnabledRef: () => boolean;
  setChoirPiano: (piano: StPatricksPipeOrganRig) => void;
}

/** Strict polygon containment check for a point with safety margin from exterior walls. */
export function pointOk(ctx: ParishRoomKitContext, u: number, dIn: number, margin: number = 0.72): boolean {
  const wp = ctx.toWorld(u, dIn);
  return (
    pointInParishPolygonXZ(wp, ctx.clean) &&
    distToParishRingXZ(wp, ctx.clean) >= margin
  );
}

/** Strict polygon containment check for a doorway-aligned rectangle (center + 4 corners). */
export function rectOk(
  ctx: ParishRoomKitContext,
  u: number,
  dIn: number,
  w: number,
  d: number,
  margin: number = 0.62,
): boolean {
  const hw = w * 0.48;
  const hd = d * 0.48;
  return (
    pointOk(ctx, u, dIn, margin) &&
    pointOk(ctx, u - hw, dIn - hd, margin) &&
    pointOk(ctx, u + hw, dIn - hd, margin) &&
    pointOk(ctx, u - hw, dIn + hd, margin) &&
    pointOk(ctx, u + hw, dIn + hd, margin)
  );
}

export function placeBox(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  yBase: number,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  localYaw: number = 0,
  uvScale: number = 0.45,
  margin: number = 0.48,
): THREE.Mesh | null {
  if (!pointOk(ctx, u, dIn, margin)) return null;
  const wp = ctx.toWorld(u, dIn);
  const mesh = ctx.makeMesh(
    ctx.trackGeo(createBoxGeometryWorldUV(w, h, d, uvScale)),
    mat,
    `${ctx.safeId}_${name}`,
    false,
  );
  mesh.position.set(wp.x, ctx.floorY + yBase + h * 0.5, wp.z);
  mesh.rotation.y = ctx.doorFaceYaw + localYaw;
  ctx.furnGrp.add(mesh);
  return mesh;
}

/** Adds a textured single-plane wall graphic (chalkboard face, noticeboard, map, room sign, mirror). */
export function placePlane(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  yCenter: number,
  w: number,
  h: number,
  mat: THREE.Material,
  localYaw: number = 0,
  margin: number = 0.42,
): THREE.Mesh | null {
  if (!pointOk(ctx, u, dIn, margin)) return null;
  const wp = ctx.toWorld(u, dIn);
  const mesh = ctx.makeMesh(ctx.trackGeo(new THREE.PlaneGeometry(w, h)), mat, `${ctx.safeId}_${name}`, false);
  mesh.position.set(wp.x, ctx.floorY + yCenter, wp.z);
  mesh.rotation.y = ctx.doorFaceYaw + localYaw;
  ctx.furnGrp.add(mesh);
  return mesh;
}

/** Adds a textured interior floor zone overlay (ceramic washroom tiles, wood parquet, woven rug). */
export function placeFloorPatch(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  w: number,
  d: number,
  mat: THREE.Material,
  yOffset: number = 0.018,
): void {
  if (!rectOk(ctx, u, dIn, w, d, 0.36)) return;
  const wp = ctx.toWorld(u, dIn);
  const mesh = ctx.makeMesh(ctx.trackGeo(new THREE.PlaneGeometry(w, d)), mat, `${ctx.safeId}_${name}`, false);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.rotation.z = -ctx.doorFaceYaw;
  mesh.position.set(wp.x, ctx.floorY + yOffset, wp.z);
  ctx.furnGrp.add(mesh);
}

/**
 * Adds a real interior partition wall segment (with optional pierced doorway, teak doorframe,
 * room signage plaque, and interactive single-leaf wooden door starting OPEN for clear sightlines).
 */
export function addPartitionWall(
  ctx: ParishRoomKitContext,
  opts: {
    id: string;
    u: number;
    dIn: number;
    length: number;
    orientation: 'alongU' | 'alongD';
    height?: number;
    wallMat?: THREE.Material;
    doorOffset?: number;
    doorWidth?: number;
    doorHeight?: number;
    doorLabel?: string;
    signLabel?: string;
    signVariant?: 'school' | 'office' | 'washroom' | 'parish';
    withDoorLeaf?: boolean;
  },
): void {
  const {
    id,
    u,
    dIn,
    length,
    orientation,
    height = Math.min(3.55, ctx.ceilY - ctx.floorY - 0.12),
    wallMat = ctx.tex.schoolWallDado,
    doorOffset,
    doorWidth = 1.48,
    doorHeight = 2.38,
    doorLabel,
    signLabel,
    signVariant = 'school',
    withDoorLeaf = true,
  } = opts;

  const thickness = 0.16;
  const localYaw = orientation === 'alongU' ? 0 : Math.PI * 0.5;
  const halfLen = length * 0.5;
  const stepCoord = (s: number): { u: number; dIn: number } =>
    orientation === 'alongU' ? { u: u + s, dIn } : { u, dIn: dIn + s };

  const placeWallPiece = (pieceName: string, s0: number, s1: number, y0: number, y1: number) => {
    const segLen = s1 - s0;
    const h = y1 - y0;
    if (segLen < 0.12 || h < 0.12) return;
    // Clip segment cleanly so no partition pokes out of exterior walls
    const subSteps = Math.max(1, Math.ceil(segLen / 1.4));
    const dStep = segLen / subSteps;
    for (let k = 0; k < subSteps; k++) {
      const mid = s0 + (k + 0.5) * dStep;
      const p = stepCoord(mid);
      if (!pointOk(ctx, p.u, p.dIn, 0.45)) continue;
      placeBox(ctx, `${id}_${pieceName}_${k}`, p.u, p.dIn, y0, dStep + 0.02, h, thickness, wallMat, localYaw, 0.28, 0.4);
    }
  };

  if (doorOffset === undefined) {
    placeWallPiece('solid', -halfLen, halfLen, 0, height);
    return;
  }

  const dMin = Math.max(-halfLen + 0.22, doorOffset - doorWidth * 0.5);
  const dMax = Math.min(halfLen - 0.22, doorOffset + doorWidth * 0.5);
  const dCenter = (dMin + dMax) * 0.5;
  const dW = dMax - dMin;

  placeWallPiece('l', -halfLen, dMin, 0, height);
  placeWallPiece('r', dMax, halfLen, 0, height);
  placeWallPiece('lintel', dMin, dMax, doorHeight, height);

  const pMid = stepCoord(dCenter);
  if (dW < 0.7 || !pointOk(ctx, pMid.u, pMid.dIn, 0.58)) return;

  const wp = ctx.toWorld(pMid.u, pMid.dIn);
  const doorRoot = new THREE.Group();
  doorRoot.name = `${ctx.safeId}_${id}_door_frame`;
  doorRoot.position.set(wp.x, ctx.floorY, wp.z);
  doorRoot.rotation.y = ctx.doorFaceYaw + localYaw;
  ctx.furnGrp.add(doorRoot);

  // Moulded teak doorframe jambs & head
  const jambGeo = ctx.trackGeo(createBoxGeometryWorldUV(0.11, doorHeight + 0.08, thickness + 0.08, 0.45));
  for (const side of [-1, 1] as const) {
    const j = ctx.makeMesh(jambGeo, ctx.tex.teakWood, `${doorRoot.name}_jamb_${side < 0 ? 'l' : 'r'}`);
    j.position.set(side * (dW * 0.5), doorHeight * 0.5, 0);
    doorRoot.add(j);
  }
  const head = ctx.makeMesh(
    ctx.trackGeo(createBoxGeometryWorldUV(dW + 0.24, 0.12, thickness + 0.1, 0.45)),
    ctx.tex.teakWood,
    `${doorRoot.name}_head`,
  );
  head.position.set(0, doorHeight + 0.05, 0);
  doorRoot.add(head);

  // Double-sided painted room signage plaque above doorway
  if (signLabel) {
    const signMat = ctx.tex.getRoomSignMaterial(signLabel, signVariant);
    const signGeo = ctx.trackGeo(new THREE.PlaneGeometry(Math.min(1.18, dW * 0.85), 0.27));
    for (const faceZ of [1, -1] as const) {
      const sign = ctx.makeMesh(signGeo, signMat, `${doorRoot.name}_sign_${faceZ > 0 ? 'f' : 'b'}`);
      sign.position.set(0, doorHeight + 0.28, faceZ * (thickness * 0.5 + 0.03));
      if (faceZ < 0) sign.rotation.y = Math.PI;
      doorRoot.add(sign);
    }
  }

  // Interactive hinged single-leaf interior wooden door (starts OPEN so interiors read immediately)
  if (withDoorLeaf && dW >= 0.85) {
    const leafW = dW - 0.1;
    const leafH = doorHeight - 0.06;
    const pivot = new THREE.Group();
    pivot.name = `${ctx.safeId}_${id}_leaf`;
    pivot.position.set(-dW * 0.5 + 0.05, 0, -thickness * 0.25);

    const panel = ctx.makeMesh(
      ctx.trackGeo(createBoxGeometryWorldUV(leafW, leafH, 0.055, 0.45)),
      signVariant === 'washroom' ? ctx.tex.stallPartition : ctx.tex.teakWood,
      `${pivot.name}_panel`,
    );
    panel.position.set(leafW * 0.5, leafH * 0.5, 0);
    const handle = ctx.makeMesh(
      ctx.trackGeo(new THREE.SphereGeometry(0.035, 8, 8)),
      ctx.materials.agedBrass,
      `${pivot.name}_handle`,
    );
    handle.position.set(leafW - 0.12, 1.02, 0.055);
    pivot.add(panel, handle);

    const openAngleRad = 1.48;
    pivot.rotation.y = openAngleRad;
    doorRoot.add(pivot);

    ctx.roomDoors.push({
      id: `stpat_parish_rdoor_${ctx.safeId}_${id}`,
      label: doorLabel ?? signLabel ?? 'Room Door',
      colliderId: '',
      group: doorRoot,
      leaves: [{ pivot, closedAngleRad: 0, openAngleRad }],
      defaultOpen: true,
      worldAnchor: { x: wp.x, y: ctx.floorY + 1.35, z: wp.z },
    });
  }
}

/** Adds an overhead spinning 3-blade vintage colonial ceiling fan. */
export function addCeilingFan(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  dropLen: number = 0.72,
): void {
  if (!pointOk(ctx, u, dIn, 1.0)) return;
  const wp = ctx.toWorld(u, dIn);
  const root = new THREE.Group();
  root.name = `${ctx.safeId}_fan_${name}`;
  root.position.set(wp.x, ctx.ceilY - 0.14, wp.z);

  const canopy = ctx.makeMesh(
    ctx.trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.1, 10)),
    ctx.materials.wroughtIron,
    `${root.name}_canopy`,
  );
  canopy.position.y = -0.05;
  const rod = ctx.makeMesh(
    ctx.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, dropLen, 6)),
    ctx.materials.wroughtIron,
    `${root.name}_rod`,
  );
  rod.position.y = -dropLen * 0.5;

  const pivot = new THREE.Group();
  pivot.position.y = -dropLen;
  const hub = ctx.makeMesh(
    ctx.trackGeo(new THREE.CylinderGeometry(0.16, 0.14, 0.11, 12)),
    ctx.tex.porcelain,
    `${root.name}_hub`,
  );
  const cap = ctx.makeMesh(
    ctx.trackGeo(new THREE.SphereGeometry(0.07, 8, 6)),
    ctx.materials.agedBrass,
    `${root.name}_cap`,
  );
  cap.position.y = -0.05;
  pivot.add(hub, cap);

  const bladeGeo = ctx.trackGeo(createBoxGeometryWorldUV(0.68, 0.018, 0.13, 0.5));
  for (let b = 0; b < 3; b++) {
    const arm = new THREE.Group();
    arm.rotation.y = (b / 3) * Math.PI * 2;
    const blade = ctx.makeMesh(bladeGeo, ctx.tex.lightOak, `${root.name}_blade_${b}`);
    blade.position.set(0.46, 0, 0);
    arm.add(blade);
    pivot.add(arm);
  }
  root.add(canopy, rod, pivot);
  ctx.furnGrp.add(root);

  ctx.ceilingFans.push({
    pivot,
    speedRadPerSec: 3.6 + (ctx.ceilingFans.length % 3) * 0.35,
    isOn: ctx.fansEnabledRef,
  });
}

/** Adds a crisp overhead fluorescent/warm pendant fixture (non-shadow-casting glow bar for bright rooms). */
export function addCeilingLamp(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  lampMat: THREE.Material,
  variant: 'tube' | 'pendant' = 'tube',
): void {
  if (!pointOk(ctx, u, dIn, 0.85)) return;
  const wp = ctx.toWorld(u, dIn);
  const y = ctx.ceilY - 0.35;
  if (variant === 'tube') {
    const bar = ctx.makeMesh(
      ctx.trackGeo(createBoxGeometryWorldUV(1.5, 0.06, 0.14, 0.5)),
      lampMat,
      `${ctx.safeId}_tube_${name}`,
    );
    bar.position.set(wp.x, y, wp.z);
    bar.rotation.y = ctx.doorFaceYaw;
    const mount = ctx.makeMesh(
      ctx.trackGeo(createBoxGeometryWorldUV(1.58, 0.08, 0.18, 0.5)),
      ctx.tex.steelCabinet,
      `${ctx.safeId}_tube_mount_${name}`,
    );
    mount.position.set(wp.x, y + 0.07, wp.z);
    mount.rotation.y = ctx.doorFaceYaw;
    ctx.furnGrp.add(mount, bar);
  } else {
    const shade = ctx.makeMesh(
      ctx.trackGeo(new THREE.ConeGeometry(0.32, 0.2, 10)),
      ctx.materials.agedBrass,
      `${ctx.safeId}_pend_shade_${name}`,
    );
    shade.position.set(wp.x, y - 0.35, wp.z);
    const bulb = ctx.makeMesh(
      ctx.trackGeo(new THREE.SphereGeometry(0.11, 8, 6)),
      lampMat,
      `${ctx.safeId}_pend_bulb_${name}`,
    );
    bulb.position.set(wp.x, y - 0.44, wp.z);
    const rod = ctx.makeMesh(
      ctx.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.55, 6)),
      ctx.materials.agedBrass,
      `${ctx.safeId}_pend_rod_${name}`,
    );
    rod.position.set(wp.x, y - 0.08, wp.z);
    ctx.furnGrp.add(rod, shade, bulb);
  }
}

/** Adds a potted heritage verandah fern in a terracotta pot. */
export function addPottedPlant(ctx: ParishRoomKitContext, name: string, u: number, dIn: number): void {
  if (!pointOk(ctx, u, dIn, 0.65)) return;
  const wp = ctx.toWorld(u, dIn);
  const g = new THREE.Group();
  g.name = `${ctx.safeId}_plant_${name}`;
  g.position.set(wp.x, ctx.floorY, wp.z);
  const pot = ctx.makeMesh(ctx.trackGeo(new THREE.CylinderGeometry(0.22, 0.15, 0.34, 10)), ctx.tex.terracottaPot, `${g.name}_pot`);
  pot.position.y = 0.17;
  const crown = ctx.makeMesh(ctx.trackGeo(new THREE.DodecahedronGeometry(0.34, 0)), ctx.tex.plantFoliage, `${g.name}_foliage`);
  crown.position.y = 0.58;
  crown.scale.set(1.0, 1.25, 1.0);
  g.add(pot, crown);
  ctx.furnGrp.add(g);
}

/** Adds a wooden colonial chair (optionally sittable!). */
export function addChair(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  localYaw: number = 0,
  seatMeta?: { label: string; prompt?: string },
): void {
  if (!pointOk(ctx, u, dIn, 0.58)) return;
  const wp = ctx.toWorld(u, dIn);
  const cg = new THREE.Group();
  cg.name = `${ctx.safeId}_chair_${name}`;
  cg.position.set(wp.x, ctx.floorY, wp.z);
  cg.rotation.y = ctx.doorFaceYaw + localYaw;

  const seat = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(0.46, 0.05, 0.46, 0.4)), ctx.tex.teakWood, `${cg.name}_seat`);
  seat.position.y = 0.45;
  const back = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(0.46, 0.48, 0.05, 0.4)), ctx.tex.teakWood, `${cg.name}_back`);
  back.position.set(0, 0.72, -0.2);
  const legGeo = ctx.trackGeo(new THREE.BoxGeometry(0.05, 0.44, 0.05));
  for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) {
    const leg = ctx.makeMesh(legGeo, ctx.materials.wroughtIron, `${cg.name}_leg`);
    leg.position.set(lx, 0.22, lz);
    cg.add(leg);
  }
  cg.add(seat, back);
  ctx.furnGrp.add(cg);

  if (seatMeta) {
    registerSeat(ctx, `stpat_parish_seat_${ctx.safeId}_${name}`, seatMeta.label, cg, u, dIn, localYaw);
  }
}

function registerSeat(
  ctx: ParishRoomKitContext,
  id: string,
  label: string,
  group: THREE.Group,
  u: number,
  dIn: number,
  localYaw: number,
) {
  const seatWp = ctx.toWorld(u, dIn);
  const fwdAng = ctx.doorFaceYaw + localYaw;
  const fx = Math.sin(fwdAng);
  const fz = Math.cos(fwdAng);
  ctx.seats.push({
    id,
    label,
    group,
    seatKind: 'pew',
    actionLabel: 'Stand Up',
    openPrompt: `Sit (${label})`,
    worldAnchor: { x: seatWp.x + fx * 0.45, y: ctx.floorY + 0.9, z: seatWp.z + fz * 0.45 },
    seatWorldPos: { x: seatWp.x, y: ctx.floorY + 1.08, z: seatWp.z },
    lookAtWorldPos: { x: seatWp.x + fx * 4.2, y: ctx.floorY + 1.35, z: seatWp.z + fz * 4.2 },
    standReturnWorldPos: { x: seatWp.x + fx * 0.95, y: ctx.floorY, z: seatWp.z + fz * 0.95 },
  });
}

/** Adds a wooden bench (optionally sittable!). */
export function addBench(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  w: number = 2.0,
  localYaw: number = 0,
  seatLabel?: string,
): void {
  if (!rectOk(ctx, u, dIn, w, 0.52, 0.52)) return;
  const wp = ctx.toWorld(u, dIn);
  const bg = new THREE.Group();
  bg.name = `${ctx.safeId}_bench_${name}`;
  bg.position.set(wp.x, ctx.floorY, wp.z);
  bg.rotation.y = ctx.doorFaceYaw + localYaw;
  const seat = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(w, 0.06, 0.42, 0.45)), ctx.tex.teakWood, `${bg.name}_seat`);
  seat.position.y = 0.44;
  const back = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(w, 0.42, 0.05, 0.45)), ctx.tex.teakWood, `${bg.name}_back`);
  back.position.set(0, 0.72, -0.19);
  const legGeo = ctx.trackGeo(createBoxGeometryWorldUV(0.08, 0.44, 0.38, 0.45));
  for (const sx of [-w * 0.42, w * 0.42]) {
    const leg = ctx.makeMesh(legGeo, ctx.materials.wroughtIron, `${bg.name}_leg`);
    leg.position.set(sx, 0.22, 0);
    bg.add(leg);
  }
  bg.add(seat, back);
  ctx.furnGrp.add(bg);

  if (seatLabel) {
    registerSeat(ctx, `stpat_parish_bench_${ctx.safeId}_${name}`, seatLabel, bg, u, dIn, localYaw);
  }
}

/** Adds a realistic teak table/desk with optional clutter props (open books, desk lamp, monitor). */
export function addTable(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  w: number,
  d: number,
  localYaw: number = 0,
  props?: 'none' | 'books' | 'office' | 'banker' | 'tea' | 'globe',
): void {
  if (!rectOk(ctx, u, dIn, w, d, 0.5)) return;
  const wp = ctx.toWorld(u, dIn);
  const tg = new THREE.Group();
  tg.name = `${ctx.safeId}_table_${name}`;
  tg.position.set(wp.x, ctx.floorY, wp.z);
  tg.rotation.y = ctx.doorFaceYaw + localYaw;

  const top = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(w, 0.065, d, 0.42)), ctx.tex.teakWood, `${tg.name}_top`);
  top.position.y = 0.76;
  tg.add(top);

  const legGeo = ctx.trackGeo(createBoxGeometryWorldUV(0.07, 0.74, 0.07, 0.5));
  for (const sx of [-w * 0.43, w * 0.43]) {
    for (const sz of [-d * 0.38, d * 0.38]) {
      const leg = ctx.makeMesh(legGeo, ctx.tex.teakWood, `${tg.name}_leg`);
      leg.position.set(sx, 0.37, sz);
      tg.add(leg);
    }
  }

  if (props === 'books') {
    const nb = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.28, 0.028, 0.2)), ctx.tex.paperWhite, `${tg.name}_book`);
    nb.position.set(-w * 0.18, 0.81, 0);
    nb.rotation.y = 0.12;
    const b2 = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.22, 0.045, 0.16)), ctx.tex.rugCrimson, `${tg.name}_book2`);
    b2.position.set(w * 0.22, 0.82, 0.04);
    b2.rotation.y = -0.22;
    tg.add(nb, b2);
  } else if (props === 'office') {
    // Classic desktop monitor + keyboard + ledger folder
    const stand = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.18, 0.14, 0.14)), ctx.tex.steelCabinet, `${tg.name}_stand`);
    stand.position.set(-w * 0.18, 0.86, -d * 0.14);
    const screen = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.46, 0.32, 0.04)), ctx.materials.wroughtIron, `${tg.name}_screen`);
    screen.position.set(-w * 0.18, 1.04, -d * 0.12);
    const kb = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.36, 0.025, 0.12)), ctx.tex.steelCabinet, `${tg.name}_kb`);
    kb.position.set(-w * 0.18, 0.81, d * 0.12);
    const ledger = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.34, 0.045, 0.24)), ctx.tex.rugNavy, `${tg.name}_ledger`);
    ledger.position.set(w * 0.24, 0.82, 0.02);
    tg.add(stand, screen, kb, ledger);
  } else if (props === 'banker') {
    const base = ctx.makeMesh(ctx.trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 0.04, 10)), ctx.materials.agedBrass, `${tg.name}_lamp_b`);
    base.position.set(0, 0.81, 0);
    const stem = ctx.makeMesh(ctx.trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 6)), ctx.materials.agedBrass, `${tg.name}_lamp_s`);
    stem.position.set(0, 0.96, 0);
    const shade = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.24, 0.09, 0.14)), ctx.tex.bankerShade, `${tg.name}_lamp_sh`);
    shade.position.set(0, 1.1, 0);
    const bk = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.28, 0.035, 0.2)), ctx.tex.paperWhite, `${tg.name}_bk`);
    bk.position.set(-w * 0.28, 0.81, 0.08);
    tg.add(base, stem, shade, bk);
  } else if (props === 'tea') {
    const kettle = ctx.makeMesh(ctx.trackGeo(new THREE.SphereGeometry(0.11, 10, 8)), ctx.tex.chrome, `${tg.name}_kettle`);
    kettle.position.set(-0.18, 0.88, 0);
    const cupGeo = ctx.trackGeo(new THREE.CylinderGeometry(0.045, 0.035, 0.08, 8));
    for (const cx of [0.1, 0.26, 0.18]) {
      const cup = ctx.makeMesh(cupGeo, ctx.tex.porcelain, `${tg.name}_cup`);
      cup.position.set(cx, 0.83, cx === 0.18 ? 0.14 : -0.06);
      tg.add(cup);
    }
    tg.add(kettle);
  } else if (props === 'globe') {
    const ped = ctx.makeMesh(ctx.trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 0.08, 8)), ctx.materials.agedBrass, `${tg.name}_gped`);
    ped.position.set(w * 0.3, 0.83, -d * 0.14);
    const orb = ctx.makeMesh(ctx.trackGeo(new THREE.SphereGeometry(0.16, 12, 10)), ctx.tex.framedMap, `${tg.name}_globe`);
    orb.position.set(w * 0.3, 1.03, -d * 0.14);
    const stack = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.28, 0.12, 0.22)), ctx.tex.rugCrimson, `${tg.name}_stack`);
    stack.position.set(-w * 0.26, 0.85, 0.05);
    tg.add(ped, orb, stack);
  }
  ctx.furnGrp.add(tg);
}

/** Adds a full colorful double-sided or wall-backed bookshelf with procedural hardcover spines. */
export function addBookshelf(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  w: number = 1.8,
  h: number = 2.15,
  d: number = 0.42,
  localYaw: number = 0,
  doubleSided: boolean = false,
): void {
  if (!rectOk(ctx, u, dIn, w, d, 0.52)) return;
  const wp = ctx.toWorld(u, dIn);
  const g = new THREE.Group();
  g.name = `${ctx.safeId}_shelf_${name}`;
  g.position.set(wp.x, ctx.floorY, wp.z);
  g.rotation.y = ctx.doorFaceYaw + localYaw;

  const frame = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(w, h, d, 0.45)), ctx.tex.teakWood, `${g.name}_frame`);
  frame.position.y = h * 0.5;
  g.add(frame);

  const spineGeo = ctx.trackGeo(new THREE.PlaneGeometry(w - 0.16, h - 0.2));
  const front = ctx.makeMesh(spineGeo, ctx.tex.bookshelfSpines, `${g.name}_books_f`);
  front.position.set(0, h * 0.52, d * 0.5 + 0.01);
  g.add(front);
  if (doubleSided) {
    const back = ctx.makeMesh(spineGeo, ctx.tex.bookshelfSpines, `${g.name}_books_b`);
    back.position.set(0, h * 0.52, -d * 0.5 - 0.01);
    back.rotation.y = Math.PI;
    g.add(back);
  }
  ctx.furnGrp.add(g);
}

/** Adds an industrial steel office filing cabinet. */
export function addFilingCabinet(
  ctx: ParishRoomKitContext,
  name: string,
  u: number,
  dIn: number,
  localYaw: number = 0,
): void {
  if (!pointOk(ctx, u, dIn, 0.56)) return;
  const wp = ctx.toWorld(u, dIn);
  const g = new THREE.Group();
  g.name = `${ctx.safeId}_cab_${name}`;
  g.position.set(wp.x, ctx.floorY, wp.z);
  g.rotation.y = ctx.doorFaceYaw + localYaw;

  const body = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(0.62, 1.38, 0.56, 0.5)), ctx.tex.steelCabinet, `${g.name}_body`);
  body.position.y = 0.69;
  g.add(body);
  for (let d = 0; d < 4; d++) {
    const handle = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.18, 0.03, 0.03)), ctx.tex.chrome, `${g.name}_h${d}`);
    handle.position.set(0, 0.22 + d * 0.31, 0.295);
    g.add(handle);
  }
  ctx.furnGrp.add(g);
}

/** Adds a readable framed chalkboard or cork noticeboard. */
export function addInfoBoard(
  ctx: ParishRoomKitContext,
  opts: {
    id: string;
    u: number;
    dIn: number;
    yCenter: number;
    w: number;
    h: number;
    localYaw: number;
    kind: 'chalk_school' | 'chalk_science' | 'chalk_music' | 'noticeboard' | 'map';
    title: string;
    subtitle: string;
    eraBadge: string;
    body: string[];
    facts: EmpressPlaqueFact[];
  },
): void {
  if (!pointOk(ctx, opts.u, opts.dIn, 0.48)) return;
  const wp = ctx.toWorld(opts.u, opts.dIn);
  const g = new THREE.Group();
  g.name = `${ctx.safeId}_board_${opts.id}`;
  g.position.set(wp.x, ctx.floorY + opts.yCenter, wp.z);
  g.rotation.y = ctx.doorFaceYaw + opts.localYaw;

  const frame = ctx.makeMesh(
    ctx.trackGeo(createBoxGeometryWorldUV(opts.w + 0.16, opts.h + 0.16, 0.08, 0.45)),
    ctx.tex.teakWood,
    `${g.name}_frame`,
  );
  const mat =
    opts.kind === 'chalk_school'
      ? ctx.tex.chalkboardSchool
      : opts.kind === 'chalk_science'
        ? ctx.tex.chalkboardScience
        : opts.kind === 'chalk_music'
          ? ctx.tex.chalkboardMusic
          : opts.kind === 'map'
            ? ctx.tex.framedMap
            : ctx.tex.noticeboard;
  const face = ctx.makeMesh(ctx.trackGeo(new THREE.PlaneGeometry(opts.w, opts.h)), mat, `${g.name}_face`);
  face.position.z = 0.046;
  g.add(frame, face);
  if (opts.kind.startsWith('chalk_')) {
    const tray = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(opts.w, 0.05, 0.14)), ctx.tex.teakWood, `${g.name}_tray`);
    tray.position.set(0, -opts.h * 0.5 - 0.04, 0.09);
    g.add(tray);
  }
  ctx.furnGrp.add(g);

  const fx = Math.sin(ctx.doorFaceYaw + opts.localYaw);
  const fz = Math.cos(ctx.doorFaceYaw + opts.localYaw);
  ctx.infoBoards.push({
    id: `stpat_parish_board_${ctx.safeId}_${opts.id}`,
    eraBadge: opts.eraBadge,
    title: opts.title,
    subtitle: opts.subtitle,
    body: opts.body,
    facts: opts.facts,
    group: g,
    worldAnchor: { x: wp.x + fx * 0.85, y: ctx.floorY + 1.4, z: wp.z + fz * 0.85 },
  });
}

/** Adds a round colonial wall clock with Roman ticks. */
export function addWallClock(ctx: ParishRoomKitContext, name: string, u: number, dIn: number, yCenter: number, localYaw: number = 0): void {
  if (!pointOk(ctx, u, dIn, 0.45)) return;
  const wp = ctx.toWorld(u, dIn);
  const disc = ctx.makeMesh(ctx.trackGeo(new THREE.CircleGeometry(0.28, 20)), ctx.tex.wallClock, `${ctx.safeId}_clock_${name}`);
  disc.position.set(wp.x, ctx.floorY + yCenter, wp.z);
  disc.rotation.y = ctx.doorFaceYaw + localYaw;
  ctx.furnGrp.add(disc);
}

/** Adds a drinking water cooler / dispenser seen in Karachi schools & offices. */
export function addWaterCooler(ctx: ParishRoomKitContext, name: string, u: number, dIn: number, localYaw: number = 0): void {
  if (!pointOk(ctx, u, dIn, 0.58)) return;
  const wp = ctx.toWorld(u, dIn);
  const g = new THREE.Group();
  g.name = `${ctx.safeId}_cooler_${name}`;
  g.position.set(wp.x, ctx.floorY, wp.z);
  g.rotation.y = ctx.doorFaceYaw + localYaw;
  const base = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(0.42, 0.96, 0.42, 0.6)), ctx.tex.steelCabinet, `${g.name}_base`);
  base.position.y = 0.48;
  const jug = ctx.makeMesh(ctx.trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.44, 12)), ctx.tex.waterStream, `${g.name}_jug`);
  jug.position.y = 1.18;
  const tap = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.05, 0.05, 0.08)), ctx.tex.chrome, `${g.name}_tap`);
  tap.position.set(0, 0.82, 0.24);
  g.add(base, jug, tap);
  ctx.furnGrp.add(g);
}

/**
 * Adds a complete tiled Washroom / Restroom wing with:
 * - Ceramic blue/cream checkerboard tile floor
 * - Subway tile back wall lining
 * - Privacy stall partitions with openable swinging doors & porcelain toilets
 * - Porcelain sink vanity counter, reflective mirrors, chrome faucets, & interactive running water!
 */
export function addWashroomZone(
  ctx: ParishRoomKitContext,
  opts: {
    id: string;
    u: number;
    dIn: number;
    w: number;
    d: number;
    stallCount?: number;
    sinkCount?: number;
    lampMat: THREE.Material;
    doorOnFront?: boolean;
  },
): void {
  const { id, u, dIn, w, d, stallCount = 2, sinkCount = 2, lampMat, doorOnFront = true } = opts;
  if (!rectOk(ctx, u, dIn, w, d, 0.5)) return;

  // Ceramic tile floor overlay
  placeFloorPatch(ctx, `${id}_tile_floor`, u, dIn, w - 0.12, d - 0.12, ctx.tex.washroomFloor, 0.022);
  // Subway-tiled enclosure walls (leaving open doorway facing corridor)
  addPartitionWall(ctx, {
    id: `${id}_wall_back`,
    u,
    dIn: dIn + d * 0.5,
    length: w,
    orientation: 'alongU',
    height: 3.1,
    wallMat: ctx.tex.washroomWall,
  });
  addPartitionWall(ctx, {
    id: `${id}_wall_l`,
    u: u - w * 0.5,
    dIn,
    length: d,
    orientation: 'alongD',
    height: 3.1,
    wallMat: ctx.tex.washroomWall,
  });
  addPartitionWall(ctx, {
    id: `${id}_wall_r`,
    u: u + w * 0.5,
    dIn,
    length: d,
    orientation: 'alongD',
    height: 3.1,
    wallMat: ctx.tex.washroomWall,
  });
  if (doorOnFront) {
    addPartitionWall(ctx, {
      id: `${id}_wall_front`,
      u,
      dIn: dIn - d * 0.5,
      length: w,
      orientation: 'alongU',
      height: 3.1,
      wallMat: ctx.tex.washroomWall,
      doorOffset: 0,
      doorWidth: Math.min(1.38, w * 0.42),
      doorLabel: 'Washroom Door',
      signLabel: 'WASHROOM',
      signVariant: 'washroom',
    });
  }

  addCeilingLamp(ctx, `${id}_lamp`, u, dIn, lampMat, 'tube');

  // Privacy stalls & porcelain toilets along rear half
  const actualStalls = Math.max(1, Math.min(stallCount, Math.floor((w - 0.8) / 1.15)));
  const stallW = Math.min(1.35, (w - 0.6) / Math.max(1, actualStalls));
  const stallStartU = u - w * 0.5 + 0.35;
  const toiletD = dIn + d * 0.5 - 0.62;

  for (let s = 0; s < actualStalls; s++) {
    const su = stallStartU + (s + 0.5) * stallW;
    if (s < actualStalls - 1) {
      placeBox(ctx, `${id}_div_${s}`, stallStartU + (s + 1) * stallW, dIn + d * 0.5 - 0.78, 0.14, 0.08, 1.92, 1.48, ctx.tex.stallPartition, 0, 0.5, 0.45);
    }
    // Porcelain toilet (cistern + pedestal + oval bowl)
    placeBox(ctx, `${id}_cistern_${s}`, su, toiletD + 0.24, 0.42, 0.42, 0.46, 0.22, ctx.tex.porcelain);
    placeBox(ctx, `${id}_bowl_${s}`, su, toiletD - 0.04, 0.0, 0.38, 0.42, 0.52, ctx.tex.porcelain);

    // Interactive swinging stall door (starts half-open!)
    const dwp = ctx.toWorld(su - stallW * 0.42, dIn + d * 0.5 - 1.52);
    if (pointInParishPolygonXZ(dwp, ctx.clean) && distToParishRingXZ(dwp, ctx.clean) >= 0.48) {
      const pivot = new THREE.Group();
      pivot.name = `${ctx.safeId}_${id}_stall_door_${s}`;
      pivot.position.set(dwp.x, ctx.floorY + 0.16, dwp.z);
      pivot.rotation.y = ctx.doorFaceYaw;
      const leafW = Math.max(0.55, stallW - 0.18);
      const leaf = ctx.makeMesh(
        ctx.trackGeo(createBoxGeometryWorldUV(leafW, 1.82, 0.05, 0.5)),
        ctx.tex.stallPartition,
        `${pivot.name}_leaf`,
      );
      leaf.position.set(leafW * 0.5, 0.91, 0);
      const latch = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.08, 0.04, 0.08)), ctx.tex.chrome, `${pivot.name}_latch`);
      latch.position.set(leafW - 0.1, 0.9, -0.04);
      pivot.add(leaf, latch);
      const openAngleRad = -1.25;
      pivot.rotation.y = ctx.doorFaceYaw + openAngleRad;
      ctx.furnGrp.add(pivot);

      ctx.roomDoors.push({
        id: `stpat_parish_stall_${ctx.safeId}_${id}_${s}`,
        label: `Washroom Stall ${s + 1}`,
        colliderId: '',
        group: pivot,
        leaves: [{ pivot, closedAngleRad: ctx.doorFaceYaw, openAngleRad: ctx.doorFaceYaw + openAngleRad }],
        defaultOpen: true,
        worldAnchor: { x: dwp.x, y: ctx.floorY + 1.15, z: dwp.z },
      });
    }
  }

  // Sink vanity counter + porcelain basins + vanity mirrors + interactive chrome faucet taps
  const actualSinks = Math.max(1, Math.min(sinkCount, Math.floor((w - 0.8) / 1.0)));
  const vanityW = actualSinks * 0.86 + 0.24;
  const vanityU = u + w * 0.5 - 0.55;
  const vanityD = dIn - d * 0.18;
  placeBox(ctx, `${id}_vanity`, vanityU, vanityD, 0, 0.54, 0.82, vanityW, ctx.tex.lightOak, 0, 0.45, 0.45);
  placeBox(ctx, `${id}_vanity_top`, vanityU, vanityD, 0.82, 0.58, 0.06, vanityW + 0.04, ctx.tex.porcelain, 0, 0.45, 0.45);

  for (let i = 0; i < actualSinks; i++) {
    const sd = vanityD - vanityW * 0.5 + 0.55 + i * 0.86;
    placeBox(ctx, `${id}_basin_${i}`, vanityU - 0.02, sd, 0.88, 0.36, 0.08, 0.46, ctx.tex.porcelain, 0, 0.5, 0.42);
    // Wall mirror facing the vanity
    placePlane(ctx, `${id}_mirror_${i}`, vanityU + 0.28, sd, 1.48, 0.56, 0.72, ctx.tex.mirror, -Math.PI * 0.5, 0.42);

    const twp = ctx.toWorld(vanityU + 0.18, sd);
    if (pointInParishPolygonXZ(twp, ctx.clean) && distToParishRingXZ(twp, ctx.clean) >= 0.45) {
      const tapGroup = new THREE.Group();
      tapGroup.name = `${ctx.safeId}_${id}_tap_${i}`;
      tapGroup.position.set(twp.x, ctx.floorY + 0.94, twp.z);
      tapGroup.rotation.y = ctx.doorFaceYaw - Math.PI * 0.5;
      const spout = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.04, 0.09, 0.16)), ctx.tex.chrome, `${tapGroup.name}_spout`);
      spout.position.set(0, 0.05, 0.08);
      const stream = ctx.makeMesh(ctx.trackGeo(new THREE.CylinderGeometry(0.015, 0.022, 0.22, 6)), ctx.tex.waterStream, `${tapGroup.name}_stream`);
      stream.position.set(0, -0.05, 0.15);
      stream.visible = false;
      tapGroup.add(spout, stream);
      ctx.furnGrp.add(tapGroup);

      let running = false;
      ctx.taps.push({
        id: `stpat_parish_tap_${ctx.safeId}_${id}_${i}`,
        label: `Washroom Sink Tap ${i + 1}`,
        tapGroup,
        waterStream: stream,
        worldAnchor: { x: twp.x - ctx.tanDir.x * 0.65, y: ctx.floorY + 1.05, z: twp.z - ctx.tanDir.z * 0.65 },
        defaultOn: false,
        isOn: () => running,
        setOn: (on: boolean) => {
          running = on;
          stream.visible = on;
        },
      });
    }
  }
}

/**
 * Adds a full recognizable classroom (chalkboard with writing, teacher desk + globe,
 * dense rows of student teak desks & benches w/ books, wall map, wall clock, cupboard, fan).
 */
export function addClassroom(
  ctx: ParishRoomKitContext,
  opts: {
    id: string;
    label: string;
    u: number;
    dIn: number;
    w: number;
    d: number;
    chalkKind?: 'chalk_school' | 'chalk_science';
    lampMat: THREE.Material;
    doorWall?: 'front' | 'left' | 'right' | 'none';
  },
): void {
  const { id, label, u, dIn, w, d, chalkKind = 'chalk_school', lampMat, doorWall = 'front' } = opts;
  if (!rectOk(ctx, u, dIn, w, d, 0.55)) return;

  // Partition walls wrapping the classroom
  addPartitionWall(ctx, {
    id: `${id}_w_back`,
    u,
    dIn: dIn + d * 0.5,
    length: w,
    orientation: 'alongU',
    wallMat: ctx.tex.schoolWallDado,
  });
  addPartitionWall(ctx, {
    id: `${id}_w_left`,
    u: u - w * 0.5,
    dIn,
    length: d,
    orientation: 'alongD',
    wallMat: ctx.tex.schoolWallDado,
    doorOffset: doorWall === 'left' ? 0 : undefined,
    signLabel: doorWall === 'left' ? label : undefined,
  });
  addPartitionWall(ctx, {
    id: `${id}_w_right`,
    u: u + w * 0.5,
    dIn,
    length: d,
    orientation: 'alongD',
    wallMat: ctx.tex.schoolWallDado,
    doorOffset: doorWall === 'right' ? 0 : undefined,
    signLabel: doorWall === 'right' ? label : undefined,
  });
  if (doorWall === 'front') {
    addPartitionWall(ctx, {
      id: `${id}_w_front`,
      u,
      dIn: dIn - d * 0.5,
      length: w,
      orientation: 'alongU',
      wallMat: ctx.tex.schoolWallDado,
      doorOffset: -w * 0.25,
      signLabel: label,
      doorLabel: `${label} Door`,
    });
  }

  // Real chalk-written slate chalkboard + vintage Karachi map + wall clock
  addInfoBoard(ctx, {
    id: `${id}_chalk`,
    u,
    dIn: dIn + d * 0.5 - 0.14,
    yCenter: 1.72,
    w: Math.min(3.4, w * 0.55),
    h: 1.25,
    localYaw: Math.PI,
    kind: chalkKind,
    title: `${label} — St. Joseph's Convent`,
    subtitle: 'Historic Classroom Lesson Board',
    eraBadge: 'Founded 1862',
    body: [
      chalkKind === 'chalk_science'
        ? "Inside St. Joseph's science room, students study botany, optics, and mechanics beneath high lime-plastered ceilings cooled by brass-hub ceiling fans."
        : "Founded in 1862 by the Daughters of the Cross, St. Joseph's Convent classrooms pair teak student benches, terrazzo floors, and tall arched windows.",
    ],
    facts: [
      { label: 'Room', value: label },
      { label: 'Flooring', value: 'Heritage Terrazzo Tile' },
      { label: 'Furnishing', value: 'Teak Desks & Slate Board' },
      { label: 'Ventilation', value: 'High-Ceiling Colonial Fans' },
    ],
  });
  addInfoBoard(ctx, {
    id: `${id}_map`,
    u: u + w * 0.5 - 0.14,
    dIn,
    yCenter: 1.7,
    w: 1.3,
    h: 0.9,
    localYaw: -Math.PI * 0.5,
    kind: 'map',
    title: 'Vintage Map of Saddar & Karachi',
    subtitle: 'Classroom Geography Wall Chart',
    eraBadge: 'Heritage Chart',
    body: ["Historic cartography showing Saddar, Shahrah-e-Iraq, Empress Market, and the Arabian Sea coastline."],
    facts: [
      { label: 'Quarter', value: 'Saddar, Karachi' },
      { label: 'Landmark', value: "St. Patrick's Precinct" },
    ],
  });
  addWallClock(ctx, `${id}_clock`, u - w * 0.34, dIn + d * 0.5 - 0.14, 2.38, Math.PI);

  // Teacher's desk + globe + sittable chair + wooden cupboard
  addTable(ctx, `${id}_tdesk`, u + 0.3, dIn + d * 0.5 - 1.35, 1.55, 0.72, 0, 'globe');
  addChair(ctx, `${id}_tchair`, u + 0.3, dIn + d * 0.5 - 0.72, Math.PI, { label: `${label} Teacher Desk` });
  addBookshelf(ctx, `${id}_cupboard`, u - w * 0.5 + 0.38, dIn + d * 0.5 - 1.4, 1.2, 2.05, 0.4, Math.PI * 0.5);

  // Neat rows of student teak desks & sittable benches with open notebooks!
  const cols = w >= 7.2 ? 3 : 2;
  const rows = d >= 6.8 ? 3 : 2;
  const spanU = Math.min(w - 2.0, cols * 1.95);
  for (let r = 0; r < rows; r++) {
    const rd = dIn + d * 0.5 - 2.65 - r * 1.38;
    if (rd < dIn - d * 0.5 + 0.9) continue;
    for (let c = 0; c < cols; c++) {
      const cu = u - spanU * 0.5 + ((c + 0.5) / cols) * spanU;
      addTable(ctx, `${id}_d_${r}_${c}`, cu, rd, 1.28, 0.54, 0, 'books');
      addBench(
        ctx,
        `${id}_b_${r}_${c}`,
        cu,
        rd - 0.52,
        1.18,
        0,
        r === 0 && c === 0 ? `${label} Student Bench` : undefined,
      );
    }
  }

  addCeilingFan(ctx, `${id}_fan`, u, dIn);
  addCeilingLamp(ctx, `${id}_l1`, u - w * 0.22, dIn, lampMat, 'tube');
  addCeilingLamp(ctx, `${id}_l2`, u + w * 0.22, dIn, lampMat, 'tube');
  addPottedPlant(ctx, `${id}_plant`, u + w * 0.5 - 0.65, dIn - d * 0.5 + 0.65);
}

/** Adds a full furnished office (executive desk, computer/ledger, filing cabinets, bookshelf, rug, clock). */
export function addOfficeRoom(
  ctx: ParishRoomKitContext,
  opts: {
    id: string;
    label: string;
    u: number;
    dIn: number;
    w: number;
    d: number;
    lampMat: THREE.Material;
    withPartition?: boolean;
  },
): void {
  const { id, label, u, dIn, w, d, lampMat, withPartition = true } = opts;
  if (!rectOk(ctx, u, dIn, w, d, 0.52)) return;

  if (withPartition) {
    addPartitionWall(ctx, {
      id: `${id}_w_front`,
      u,
      dIn: dIn - d * 0.5,
      length: w,
      orientation: 'alongU',
      wallMat: ctx.tex.officeWallDado,
      doorOffset: -w * 0.22,
      signLabel: label,
      signVariant: 'office',
      doorLabel: `${label} Door`,
    });
    addPartitionWall(ctx, {
      id: `${id}_w_l`,
      u: u - w * 0.5,
      dIn,
      length: d,
      orientation: 'alongD',
      wallMat: ctx.tex.officeWallDado,
    });
    addPartitionWall(ctx, {
      id: `${id}_w_r`,
      u: u + w * 0.5,
      dIn,
      length: d,
      orientation: 'alongD',
      wallMat: ctx.tex.officeWallDado,
    });
  }

  placeFloorPatch(ctx, `${id}_rug`, u, dIn + 0.2, Math.min(3.4, w * 0.68), Math.min(2.6, d * 0.62), ctx.tex.rugNavy, 0.02);
  addTable(ctx, `${id}_exec_desk`, u, dIn + 0.45, 1.85, 0.85, 0, 'office');
  addChair(ctx, `${id}_exec_chair`, u, dIn + 1.18, Math.PI, { label: `${label} Desk` });
  addChair(ctx, `${id}_vis_1`, u - 0.55, dIn - 0.35, 0);
  addChair(ctx, `${id}_vis_2`, u + 0.55, dIn - 0.35, 0);
  addFilingCabinet(ctx, `${id}_cab_1`, u - w * 0.5 + 0.52, dIn + d * 0.5 - 0.58, 0);
  addBookshelf(ctx, `${id}_shelf`, u + w * 0.5 - 0.42, dIn + 0.3, 1.6, 2.15, 0.4, -Math.PI * 0.5);
  addInfoBoard(ctx, {
    id: `${id}_notice`,
    u: u - w * 0.5 + 0.14,
    dIn,
    yCenter: 1.65,
    w: 1.35,
    h: 0.86,
    localYaw: Math.PI * 0.5,
    kind: 'noticeboard',
    title: `${label} Noticeboard`,
    subtitle: 'Parish & School Schedule',
    eraBadge: 'Official Board',
    body: ['Office hours, diocesan correspondence, annual timetables, and Saddar compound notices.'],
    facts: [
      { label: 'Office', value: label },
      { label: 'Building', value: ctx.buildingLabel },
    ],
  });
  addWallClock(ctx, `${id}_clock`, u, dIn + d * 0.5 - 0.18, 2.35, Math.PI);
  addCeilingFan(ctx, `${id}_fan`, u, dIn);
  addCeilingLamp(ctx, `${id}_lamp`, u, dIn, lampMat, 'tube');
  addPottedPlant(ctx, `${id}_plant`, u + w * 0.5 - 0.6, dIn - d * 0.5 + 0.65);
}

/** Adds an interactive upright rehearsal piano / harmonium wired to the musical console modal. */
export function addInteractiveChoirPiano(
  ctx: ParishRoomKitContext,
  u: number,
  dIn: number,
  localYaw: number = Math.PI,
): void {
  if (!pointOk(ctx, u, dIn, 0.85)) return;
  const wp = ctx.toWorld(u, dIn);
  const g = new THREE.Group();
  g.name = `${ctx.safeId}_choir_harmonium`;
  g.position.set(wp.x, ctx.floorY, wp.z);
  g.rotation.y = ctx.doorFaceYaw + localYaw;

  const body = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(1.56, 1.24, 0.62, 0.45)), ctx.tex.teakWood, `${g.name}_body`);
  body.position.y = 0.62;
  const keyBed = ctx.makeMesh(ctx.trackGeo(createBoxGeometryWorldUV(1.38, 0.1, 0.28, 0.5)), ctx.tex.teakWood, `${g.name}_bed`);
  keyBed.position.set(0, 0.72, 0.36);
  const whiteKeys = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(1.26, 0.04, 0.2)), ctx.tex.paperWhite, `${g.name}_wkeys`);
  whiteKeys.position.set(0, 0.79, 0.37);
  // Black accidentals
  const bKeyGeo = ctx.trackGeo(new THREE.BoxGeometry(0.032, 0.045, 0.12));
  for (let i = -8; i <= 8; i++) {
    if (i % 3 === 0) continue;
    const bk = ctx.makeMesh(bKeyGeo, ctx.materials.wroughtIron, `${g.name}_bkey_${i}`);
    bk.position.set(i * 0.068, 0.82, 0.33);
    g.add(bk);
  }
  const sheet = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.46, 0.3, 0.02)), ctx.tex.paperWhite, `${g.name}_sheet`);
  sheet.position.set(0, 1.12, 0.22);
  sheet.rotation.x = -0.18;
  const brassPedals = ctx.makeMesh(ctx.trackGeo(new THREE.BoxGeometry(0.28, 0.04, 0.18)), ctx.materials.agedBrass, `${g.name}_pedals`);
  brassPedals.position.set(0, 0.06, 0.34);

  const deskLampMat = new THREE.MeshStandardMaterial({
    color: '#ffe5a8',
    emissive: new THREE.Color('#ffba52'),
    emissiveIntensity: 1.2,
    roughness: 0.25,
  });
  ctx.extraMaterials.push(deskLampMat);
  const lamp = ctx.makeMesh(ctx.trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 8)), deskLampMat, `${g.name}_lamp`);
  lamp.rotation.z = Math.PI * 0.5;
  lamp.position.set(0, 1.32, 0.18);

  const deskLight = new THREE.PointLight(0xffcb78, 3.0, 6.5, 1.8);
  deskLight.position.set(0, 1.28, 0.35);
  deskLight.castShadow = false;
  g.add(body, keyBed, whiteKeys, sheet, brassPedals, lamp, deskLight);
  ctx.furnGrp.add(g);

  const fx = Math.sin(ctx.doorFaceYaw + localYaw);
  const fz = Math.cos(ctx.doorFaceYaw + localYaw);
  let voiceActivity = 0;
  ctx.setChoirPiano({
    id: `stpat_parish_piano_${ctx.safeId}`,
    label: 'Choir Upright Piano & Harmonium',
    organGroup: g,
    consoleGroup: g,
    pipeMeshes: [],
    louverMeshes: [],
    deskLight,
    deskLampMat,
    pipeBrassMat: ctx.materials.agedBrass,
    worldAnchor: { x: wp.x + fx * 0.95, y: ctx.floorY + 1.0, z: wp.z + fz * 0.95 },
    setVoiceActivity: (level: number) => {
      voiceActivity = Math.max(0, Math.min(1, level));
      deskLampMat.emissiveIntensity = 1.1 + voiceActivity * 1.6;
    },
    getVoiceActivity: () => voiceActivity,
    update: (_nf: number, _el: number) => {
      deskLight.intensity = 2.6 + voiceActivity * 2.4;
    },
  });
}
