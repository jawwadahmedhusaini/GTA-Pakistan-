import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';
import {
  distToParishRingXZ,
  pointInParishPolygonXZ,
} from './stPatricksParishDoors';
import type { ColliderEntry } from '../../physics/collisionWorld';

export const RAINBOW_OSM_ID = 'way/354298947';
export const RAINBOW_COLLIDER_GROUP = 'rainbow_centre';
export const RAINBOW_PLINTH_H = 0.62;
export const RAINBOW_GND_H = 4.65;

export interface RainbowDoorSpec {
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
 * Computes Rainbow Centre's two walkable street entrances matching RainbowCentreBuilder.ts:
 * - Main double-bay Mansfield St. entrance on e0 (len ~61m, facing Empress Market)
 * - Side arcade street entrance on e1 (len ~22m)
 */
export function resolveRainbowDoorSpecs(b: ProcessedBuilding): RainbowDoorSpec[] {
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
    return {
      edgeIdx,
      a,
      c,
      len,
      dirX,
      dirZ,
      outX,
      outZ,
      midX: (a.x + c.x) * 0.5,
      midZ: (a.z + c.z) * 0.5,
    };
  };

  // Find longest edge facing Empress Market (origin 0,0) as main entrance
  let mainIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < clean.length; i++) {
    const e = extract(i);
    if (e.len < 10) continue;
    const inv = 1 / (Math.hypot(-e.midX, -e.midZ) || 1);
    const dot = e.outX * -e.midX * inv + e.outZ * -e.midZ * inv;
    const score = dot * 2.0 + Math.min(1.0, e.len / 60);
    if (score > bestScore) {
      bestScore = score;
      mainIdx = i;
    }
  }

  // Secondary street edge: next longest edge != mainIdx and not opposite back wall
  let sideIdx = (mainIdx + 1) % clean.length;
  let bestSideLen = 0;
  for (let i = 0; i < clean.length; i++) {
    if (i === mainIdx) continue;
    const e = extract(i);
    if (e.len >= 16 && e.len <= 40 && e.len > bestSideLen) {
      bestSideLen = e.len;
      sideIdx = i;
    }
  }

  const mainE = extract(mainIdx);
  const sideE = extract(sideIdx);

  // Match RainbowCentreBuilder.ts main double-bay portalX exactly
  const spanW = Math.max(2.4, mainE.len - 0.55);
  const shopBayCount = Math.max(1, Math.round(spanW / 4.25));
  const shopBayW = spanW / shopBayCount;
  const entranceBayIdx = shopBayCount >= 4 ? Math.floor(shopBayCount * 0.5) : 0;
  const sx = -spanW * 0.5 + (entranceBayIdx + 0.5) * shopBayW;
  const portalX = sx - shopBayW * 0.5;
  const mainDoorW = Math.min(4.2, Math.max(3.2, shopBayW * 1.0));
  const mainCenterX = mainE.midX + mainE.dirX * portalX;
  const mainCenterZ = mainE.midZ + mainE.dirZ * portalX;

  const sideDoorW = 2.6;
  const sideCenterX = sideE.midX;
  const sideCenterZ = sideE.midZ;

  return [
    {
      id: 'rainbow_door_main',
      colliderId: 'col_rainbow_door_main',
      label: 'Rainbow Centre Main Bazaar Doors',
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
      doorHeight: 3.45,
      plinthH: RAINBOW_PLINTH_H,
      stepRun: 1.75,
      isMain: true,
    },
    {
      id: 'rainbow_door_side',
      colliderId: 'col_rainbow_door_side',
      label: 'Rainbow Centre Side Arcade Doors',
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
      doorHeight: 3.2,
      plinthH: RAINBOW_PLINTH_H,
      stepRun: 1.55,
      isMain: false,
    },
  ];
}

export function buildRainbowColliders(b: ProcessedBuilding): ColliderEntry[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const doors = resolveRainbowDoorSpecs(b);
  const doorByEdge = new Map<number, RainbowDoorSpec>();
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
      group: RAINBOW_COLLIDER_GROUP,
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
      pushSpan(`col_rainbow_wall_${i}_l`, 'wall', a.x, a.z, door.pierLX, door.pierLZ, 0.28);
      pushSpan(`col_rainbow_wall_${i}_r`, 'wall', door.pierRX, door.pierRZ, c.x, c.z, 0.28);
      pushSpan(door.colliderId, 'gate', door.pierLX, door.pierLZ, door.pierRX, door.pierRZ, 0.22, false);
    } else {
      pushSpan(`col_rainbow_wall_${i}`, 'wall', a.x, a.z, c.x, c.z, 0.28);
    }
  }
  return colliders;
}

export function sampleRainbowElevation(
  worldX: number,
  worldZ: number,
  b: ProcessedBuilding,
  doors?: RainbowDoorSpec[],
): number {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return 0;

  const dx = worldX - b.centroidLocal.x;
  const dz = worldZ - b.centroidLocal.z;
  if (dx * dx + dz * dz > 48 * 48) return 0;

  if (pointInParishPolygonXZ({ x: worldX, z: worldZ }, clean)) {
    return RAINBOW_PLINTH_H;
  }

  const list = doors ?? resolveRainbowDoorSpecs(b);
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
  if (maxY === 0 && distToParishRingXZ({ x: worldX, z: worldZ }, clean) <= 2.6) {
    return 0.14;
  }
  return maxY;
}
