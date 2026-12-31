import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';
import {
  distToParishRingXZ,
  pointInParishPolygonXZ,
} from './stPatricksParishDoors';
import type { ColliderEntry } from '../../physics/collisionWorld';

export const NOOR_BHOY_OSM_ID = 'way/757521078';
export const NOOR_BHOY_COLLIDER_GROUP = 'noor_bhoy';
export const NOOR_BHOY_PLINTH_H = 0.5;
export const NOOR_BHOY_GND_H = 4.65;

export interface NoorBhoyDoorSpec {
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
 * Resolves the 3 street-level entrance portals on Noor Bhoy & Sons Building (way/757521078),
 * strictly matching NoorBhoyBuildingBuilder.ts's street-edge bay geometry:
 * - Main Bohra Street Arcade Portal (longest street frontage, e5 ~32.96 m)
 * - North Frere Road Arcade Portal (e0 ~26.79 m)
 * - South Bazaar Portal (e10 ~24.74 m)
 */
export function resolveNoorBhoyDoorSpecs(b: ProcessedBuilding): NoorBhoyDoorSpec[] {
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

  // Pick outer street edges by length (>= 20m); fallback deterministically if synthetic ring
  const sorted = clean
    .map((_, i) => extract(i))
    .filter((e) => e.len >= 20)
    .sort((u, v) => v.len - u.len);

  const chosen = sorted.slice(0, 3);
  if (chosen.length === 0) return [];

  const specs: NoorBhoyDoorSpec[] = [];
  chosen.forEach((e, idx) => {
    const isMain = idx === 0;
    const spanW = Math.max(2.8, e.len - 0.75);
    const bayCount = Math.max(2, Math.round(spanW / 4.25));
    const bayW = spanW / bayCount;
    const doorBayIdx = Math.floor(bayCount * 0.5);
    const bayCenterLocalX = -spanW * 0.5 + (doorBayIdx + 0.5) * bayW;
    const doorW = Math.min(isMain ? 3.2 : 2.75, Math.max(2.2, bayW - 0.7));
    const centerX = e.midX + e.dirX * bayCenterLocalX;
    const centerZ = e.midZ + e.dirZ * bayCenterLocalX;

    const labels = [
      'Noor Bhoy Main Arcade Doors (Bohra St)',
      'Noor Bhoy North Entrance (Frere Rd)',
      'Noor Bhoy South Bazaar Entrance',
    ];
    const ids = [
      'noor_bhoy_door_main',
      'noor_bhoy_door_north',
      'noor_bhoy_door_south',
    ];

    specs.push({
      id: ids[idx] ?? `noor_bhoy_door_${idx}`,
      colliderId: `col_${ids[idx] ?? `noor_bhoy_door_${idx}`}`,
      label: labels[idx] ?? 'Noor Bhoy Entrance',
      edgeIndex: e.edgeIdx,
      ax: e.a.x,
      az: e.a.z,
      bx: e.c.x,
      bz: e.c.z,
      dirX: e.dirX,
      dirZ: e.dirZ,
      outX: e.outX,
      outZ: e.outZ,
      yaw: Math.atan2(e.outX, e.outZ),
      centerX,
      centerZ,
      pierLX: centerX - e.dirX * (doorW * 0.5),
      pierLZ: centerZ - e.dirZ * (doorW * 0.5),
      pierRX: centerX + e.dirX * (doorW * 0.5),
      pierRZ: centerZ + e.dirZ * (doorW * 0.5),
      doorWidth: doorW,
      doorHeight: isMain ? 3.35 : 3.15,
      plinthH: NOOR_BHOY_PLINTH_H,
      stepRun: 1.55,
      isMain,
    });
  });

  return specs;
}

export function buildNoorBhoyColliders(b: ProcessedBuilding): ColliderEntry[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const doors = resolveNoorBhoyDoorSpecs(b);
  const doorByEdge = new Map<number, NoorBhoyDoorSpec>();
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
      group: NOOR_BHOY_COLLIDER_GROUP,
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
      pushSpan(`col_noor_bhoy_wall_${i}_l`, 'wall', a.x, a.z, door.pierLX, door.pierLZ, 0.28);
      pushSpan(`col_noor_bhoy_wall_${i}_r`, 'wall', door.pierRX, door.pierRZ, c.x, c.z, 0.28);
      pushSpan(door.colliderId, 'gate', door.pierLX, door.pierLZ, door.pierRX, door.pierRZ, 0.22, false);
    } else {
      pushSpan(`col_noor_bhoy_wall_${i}`, 'wall', a.x, a.z, c.x, c.z, 0.28);
    }
  }
  return colliders;
}

export function sampleNoorBhoyElevation(
  worldX: number,
  worldZ: number,
  b: ProcessedBuilding,
  doors?: NoorBhoyDoorSpec[],
): number {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return 0;

  const dx = worldX - b.centroidLocal.x;
  const dz = worldZ - b.centroidLocal.z;
  if (dx * dx + dz * dz > 52 * 52) return 0;

  if (pointInParishPolygonXZ({ x: worldX, z: worldZ }, clean)) {
    return NOOR_BHOY_PLINTH_H;
  }

  const list = doors ?? resolveNoorBhoyDoorSpecs(b);
  let maxY = 0;
  for (const door of list) {
    const rdx = worldX - door.centerX;
    const rdz = worldZ - door.centerZ;
    const outDist = rdx * door.outX + rdz * door.outZ;
    const tanDist = Math.abs(rdx * door.dirX + rdz * door.dirZ);
    if (outDist >= -0.35 && outDist <= door.stepRun + 0.14 && tanDist <= door.doorWidth * 0.72) {
      const t = Math.max(0, Math.min(1, (door.stepRun - outDist) / door.stepRun));
      maxY = Math.max(maxY, door.plinthH * t);
    }
  }
  if (maxY === 0 && distToParishRingXZ({ x: worldX, z: worldZ }, clean) <= 2.35) {
    return 0.14;
  }
  return maxY;
}
