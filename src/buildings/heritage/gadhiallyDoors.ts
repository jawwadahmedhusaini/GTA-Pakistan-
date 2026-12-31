import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';
import {
  distToParishRingXZ,
  pointInParishPolygonXZ,
} from './stPatricksParishDoors';
import type { ColliderEntry } from '../../physics/collisionWorld';

export const GADHIALLY_OSM_ID = 'way/724176557';
export const GADHIALLY_COLLIDER_GROUP = 'gadhially_building';
export const GADHIALLY_PLINTH_H = 0.52;
export const GADHIALLY_GND_H = 4.55;

export interface GadhiallyDoorSpec {
  id: string;
  colliderId: string;
  label: string;
  edgeIndex: number;
  bayIndex: number;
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
 * Computes the two main street-facing entrance portals piercing Gadhially Building's
 * pointed-arch colonnades (North-NW facade facing Empress Market & West-SW facade along
 * Mir Karam Ali Talpur Road). Shared verbatim by the builder, collider generator,
 * and elevation sampler so geometry, steps, doors, and collisions align 1:1.
 */
export function resolveGadhiallyDoorSpecs(b: ProcessedBuilding): GadhiallyDoorSpec[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const sign = signedAreaXZ(clean) >= 0 ? 1 : -1;

  // Target the two longest road-facing edges (North-NW e4 & West-SW e3)
  const candidates: Array<{
    i: number;
    len: number;
    empDot: number;
    ax: number;
    az: number;
    bx: number;
    bz: number;
    dirX: number;
    dirZ: number;
    outX: number;
    outZ: number;
    midX: number;
    midZ: number;
  }> = [];

  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const c = clean[(i + 1) % clean.length];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 22) continue;
    const dirX = dx / len;
    const dirZ = dz / len;
    const outX = dirZ * sign;
    const outZ = -dirX * sign;
    const midX = (a.x + c.x) * 0.5;
    const midZ = (a.z + c.z) * 0.5;
    const empDot = (-midX * outX - midZ * outZ) / (Math.hypot(midX, midZ) || 1);
    candidates.push({ i, len, empDot, ax: a.x, az: a.z, bx: c.x, bz: c.z, dirX, dirZ, outX, outZ, midX, midZ });
  }

  candidates.sort((x, y) => y.empDot - x.empDot);
  const picked = candidates.slice(0, 2);

  return picked.map((e, idx) => {
    const spanW = Math.max(3.0, e.len - 0.8);
    const bayCount = Math.max(2, Math.round(spanW / 4.25));
    const bayW = spanW / bayCount;
    // Center bay on the facade gives a grand symmetrical entrance opening
    const bayIndex = Math.floor(bayCount * 0.5);
    const localX = -spanW * 0.5 + (bayIndex + 0.5) * bayW;
    const centerX = e.midX + e.dirX * localX;
    const centerZ = e.midZ + e.dirZ * localX;
    const doorWidth = Math.min(2.35, bayW * 0.6);
    const half = doorWidth * 0.5;
    const isNorth = idx === 0;

    return {
      id: isNorth ? 'gadhially_door_north' : 'gadhially_door_west',
      colliderId: isNorth ? 'col_gadhially_door_north' : 'col_gadhially_door_west',
      label: isNorth
        ? 'Gadhially Building Main Arcade Doors'
        : 'Gadhially West Arcade & Chai Cafe Doors',
      edgeIndex: e.i,
      bayIndex,
      ax: e.ax,
      az: e.az,
      bx: e.bx,
      bz: e.bz,
      dirX: e.dirX,
      dirZ: e.dirZ,
      outX: e.outX,
      outZ: e.outZ,
      yaw: Math.atan2(e.outX, e.outZ),
      centerX,
      centerZ,
      pierLX: centerX - e.dirX * half,
      pierLZ: centerZ - e.dirZ * half,
      pierRX: centerX + e.dirX * half,
      pierRZ: centerZ + e.dirZ * half,
      doorWidth,
      doorHeight: 3.1,
      plinthH: GADHIALLY_PLINTH_H,
      stepRun: 1.55,
    };
  });
}

/**
 * Emits exact ground-floor perimeter OBB wall colliders split around both pierced
 * street entrance portals (dynamic gate colliders start open = false so players
 * can immediately walk inside the arcade, shops, Irani cafe, and washroom).
 */
export function buildGadhiallyColliders(b: ProcessedBuilding): ColliderEntry[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const doors = resolveGadhiallyDoorSpecs(b);
  const doorByEdge = new Map<number, GadhiallyDoorSpec>();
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
    active: boolean = true,
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.25) return;
    colliders.push({
      shape: 'obb',
      id,
      group: GADHIALLY_COLLIDER_GROUP,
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
      pushSpan(`col_gadhially_wall_${i}_l`, 'wall', a.x, a.z, door.pierLX, door.pierLZ, 0.26);
      pushSpan(`col_gadhially_wall_${i}_r`, 'wall', door.pierRX, door.pierRZ, c.x, c.z, 0.26);
      pushSpan(door.colliderId, 'gate', door.pierLX, door.pierLZ, door.pierRX, door.pierRZ, 0.2, false);
    } else {
      pushSpan(`col_gadhially_wall_${i}`, 'wall', a.x, a.z, c.x, c.z, 0.26);
    }
  }
  return colliders;
}

/**
 * Pure elevation sampler for Gadhially Building's two carved entry steps (`0 -> 0.52 m`)
 * and full interior ground-floor terrazzo arcade (`0.52 m`).
 */
export function sampleGadhiallyElevation(
  worldX: number,
  worldZ: number,
  b: ProcessedBuilding,
  doors?: GadhiallyDoorSpec[],
): number {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return 0;

  // Quick bounding reject
  const dx = worldX - b.centroidLocal.x;
  const dz = worldZ - b.centroidLocal.z;
  if (dx * dx + dz * dz > 42 * 42) return 0;

  if (pointInParishPolygonXZ({ x: worldX, z: worldZ }, clean)) {
    return GADHIALLY_PLINTH_H;
  }

  const list = doors ?? resolveGadhiallyDoorSpecs(b);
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
  // Slightly step up exterior apron (0.14m) when right beside the facade
  if (maxY === 0 && distToParishRingXZ({ x: worldX, z: worldZ }, clean) <= 2.35) {
    return 0.12;
  }
  return maxY;
}
