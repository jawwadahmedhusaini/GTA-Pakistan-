import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';
import {
  distToParishRingXZ,
  pointInParishPolygonXZ,
} from './stPatricksParishDoors';
import type { ColliderEntry } from '../../physics/collisionWorld';

export const EMPRESS_VIEW_OSM_ID = 'relation/12343444';
export const EMPRESS_VIEW_COLLIDER_GROUP = 'empress_view';
export const EMPRESS_VIEW_PLINTH_H = 0.48;
export const EMPRESS_VIEW_GND_H = 4.65;

export interface EmpressViewDoorSpec {
  id: string;
  colliderId: string;
  label: string;
  edgeIndex: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dirX: number;
  dirZ: number;
  outX: number;
  outZ: number;
  yaw: number;
  centerX: number;
  centerZ: number;
  pierLX: number;
  pierLZ: number;
  pierRX: number;
  pierRZ: number;
  doorWidth: number;
  doorHeight: number;
  plinthH: number;
  stepRun: number;
  isMain: boolean;
}

function signedAreaXZ(ring: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

/**
 * Computes Empress View's two street-level entrance portals matching EmpressViewBuilder.ts:
 * - Main Residential Lobby double-bay portal on e5 (facing Empress Market)
 * - Secondary Commercial Arcade portal on e2 (longest side facade)
 */
export function resolveEmpressViewDoorSpecs(b: ProcessedBuilding): EmpressViewDoorSpec[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const sign = signedAreaXZ(clean) >= 0 ? 1 : -1;

  const extract = (edgeIdx: number) => {
    const a = clean[edgeIdx];
    const c = clean[(edgeIdx + 1) % clean.length];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    const dirX = dx / (len || 1);
    const dirZ = dz / (len || 1);
    const outX = dirZ * sign;
    const outZ = -dirX * sign;
    return { edgeIdx, a, c, len, dirX, dirZ, outX, outZ, midX: (a.x + c.x) * 0.5, midZ: (a.z + c.z) * 0.5 };
  };

  let mainIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < clean.length; i++) {
    const e = extract(i);
    if (e.len < 4.5) continue;
    const inv = 1 / (Math.hypot(-e.midX, -e.midZ) || 1);
    const dot = e.outX * -e.midX * inv + e.outZ * -e.midZ * inv;
    const score = dot * 2.2 + Math.min(1.0, e.len / 50);
    if (score > bestScore) {
      bestScore = score;
      mainIdx = i;
    }
  }

  let sideIdx = mainIdx;
  let bestSide = 0;
  for (let i = 0; i < clean.length; i++) {
    if (i === mainIdx) continue;
    const e = extract(i);
    if (e.len >= 30 && e.len > bestSide) {
      bestSide = e.len;
      sideIdx = i;
    }
  }

  const mainE = extract(mainIdx);
  const sideE = extract(sideIdx);

  const spanW = Math.max(2.6, mainE.len - 0.6);
  const shopBays = Math.max(3, Math.round(spanW / 4.4));
  const shopBayW = spanW / shopBays;
  const lobbyBayIdx = shopBays >= 5 ? Math.floor(shopBays * 0.5) : 0;
  const sx = -spanW * 0.5 + (lobbyBayIdx + 0.5) * shopBayW;
  const portX = sx - shopBayW * 0.5;
  const mainDoorW = Math.min(3.8, Math.max(2.8, shopBayW * 0.92));
  const mainCenterX = mainE.midX + mainE.dirX * portX;
  const mainCenterZ = mainE.midZ + mainE.dirZ * portX;

  const sideDoorW = 2.6;
  const sideCenterX = sideE.midX;
  const sideCenterZ = sideE.midZ;

  return [
    {
      id: 'empress_view_door_main',
      colliderId: 'col_empress_view_door_main',
      label: 'Empress View Main Lobby Doors',
      edgeIndex: mainIdx,
      ax: mainE.a.x,
      az: mainE.a.z,
      bx: mainE.c.x,
      bz: mainE.c.z,
      dirX: mainE.dirX,
      dirZ: mainE.dirZ,
      outX: mainE.outX,
      outZ: mainE.outZ,
      yaw: Math.atan2(mainE.outX, mainE.outZ),
      centerX: mainCenterX,
      centerZ: mainCenterZ,
      pierLX: mainCenterX - mainE.dirX * (mainDoorW * 0.5),
      pierLZ: mainCenterZ - mainE.dirZ * (mainDoorW * 0.5),
      pierRX: mainCenterX + mainE.dirX * (mainDoorW * 0.5),
      pierRZ: mainCenterZ + mainE.dirZ * (mainDoorW * 0.5),
      doorWidth: mainDoorW,
      doorHeight: 3.35,
      plinthH: EMPRESS_VIEW_PLINTH_H,
      stepRun: 1.5,
      isMain: true,
    },
    {
      id: 'empress_view_door_side',
      colliderId: 'col_empress_view_door_side',
      label: 'Empress View Side Arcade Doors',
      edgeIndex: sideIdx,
      ax: sideE.a.x,
      az: sideE.a.z,
      bx: sideE.c.x,
      bz: sideE.c.z,
      dirX: sideE.dirX,
      dirZ: sideE.dirZ,
      outX: sideE.outX,
      outZ: sideE.outZ,
      yaw: Math.atan2(sideE.outX, sideE.outZ),
      centerX: sideCenterX,
      centerZ: sideCenterZ,
      pierLX: sideCenterX - sideE.dirX * (sideDoorW * 0.5),
      pierLZ: sideCenterZ - sideE.dirZ * (sideDoorW * 0.5),
      pierRX: sideCenterX + sideE.dirX * (sideDoorW * 0.5),
      pierRZ: sideCenterZ + sideE.dirZ * (sideDoorW * 0.5),
      doorWidth: sideDoorW,
      doorHeight: 3.15,
      plinthH: EMPRESS_VIEW_PLINTH_H,
      stepRun: 1.45,
      isMain: false,
    },
  ];
}

export function buildEmpressViewColliders(b: ProcessedBuilding): ColliderEntry[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const doors = resolveEmpressViewDoorSpecs(b);
  const doorByEdge = new Map<number, EmpressViewDoorSpec>();
  for (const d of doors) doorByEdge.set(d.edgeIndex, d);

  const colliders: ColliderEntry[] = [];
  const pushSpan = (
    id: string,
    kind: ColliderEntry['kind'],
    ax: number,
    az: number,
    bx: number,
    bz: number,
    halfThick: number,
    active = true,
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.25) return;
    colliders.push({
      shape: 'obb',
      id,
      group: EMPRESS_VIEW_COLLIDER_GROUP,
      kind,
      cx: (ax + bx) * 0.5,
      cz: (az + bz) * 0.5,
      halfW: len * 0.5,
      halfD: halfThick,
      yawRadians: Math.atan2(-(bz - az), bx - ax),
      active,
    });
  };

  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const c = clean[(i + 1) % clean.length];
    const door = doorByEdge.get(i);
    if (door) {
      pushSpan(`col_empress_view_wall_${i}_l`, 'wall', a.x, a.z, door.pierLX, door.pierLZ, 0.28);
      pushSpan(`col_empress_view_wall_${i}_r`, 'wall', door.pierRX, door.pierRZ, c.x, c.z, 0.28);
      pushSpan(door.colliderId, 'gate', door.pierLX, door.pierLZ, door.pierRX, door.pierRZ, 0.22, false);
    } else {
      pushSpan(`col_empress_view_wall_${i}`, 'wall', a.x, a.z, c.x, c.z, 0.28);
    }
  }
  return colliders;
}

export function sampleEmpressViewElevation(
  worldX: number,
  worldZ: number,
  b: ProcessedBuilding,
  doors?: EmpressViewDoorSpec[],
): number {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return 0;

  const dx = worldX - b.centroidLocal.x;
  const dz = worldZ - b.centroidLocal.z;
  if (dx * dx + dz * dz > 48 * 48) return 0;

  if (pointInParishPolygonXZ({ x: worldX, z: worldZ }, clean)) {
    return EMPRESS_VIEW_PLINTH_H;
  }

  const list = doors ?? resolveEmpressViewDoorSpecs(b);
  let maxY = 0;
  for (const door of list) {
    const rdx = worldX - door.centerX;
    const rdz = worldZ - door.centerZ;
    const outDist = rdx * door.outX + rdz * door.outZ;
    const tanDist = Math.abs(rdx * door.dirX + rdz * door.dirZ);
    if (outDist >= -0.35 && outDist <= door.stepRun + 0.14 && tanDist <= door.doorWidth * 0.68) {
      const t = Math.max(0, Math.min(1, (door.stepRun - outDist) / door.stepRun));
      maxY = Math.max(maxY, door.plinthH * t);
    }
  }
  if (maxY === 0 && distToParishRingXZ({ x: worldX, z: worldZ }, clean) <= 2.35) {
    return 0.14;
  }
  return maxY;
}
