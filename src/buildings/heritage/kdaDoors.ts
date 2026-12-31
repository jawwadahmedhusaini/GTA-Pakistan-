import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';
import {
  distToParishRingXZ,
  pointInParishPolygonXZ,
} from './stPatricksParishDoors';
import type { ColliderEntry } from '../../physics/collisionWorld';

export const KDA_OSM_ID = 'relation/10452456';
export const KDA_COLLIDER_GROUP = 'kda_building';
export const KDA_PLINTH_H = 0.54;
export const KDA_GND_H = 4.7;
export const KDA_COURTYARD_FLOOR_Y = 0.12;

export interface KdaDoorSpec {
  id: string;
  colliderId: string;
  label: string;
  isCourtyardDoor: boolean;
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

function orientEdge(
  ring: LocalPoint2D[],
  edgeIndex: number,
  isCourtyardInner: boolean,
) {
  const a = ring[edgeIndex];
  const c = ring[(edgeIndex + 1) % ring.length];
  const dx = c.x - a.x;
  const dz = c.z - a.z;
  const len = Math.hypot(dx, dz);
  const dirX = dx / (len || 1);
  const dirZ = dz / (len || 1);
  let outX = dirZ;
  let outZ = -dirX;
  const midX = (a.x + c.x) * 0.5;
  const midZ = (a.z + c.z) * 0.5;
  const probeInside = pointInParishPolygonXZ({ x: midX + outX * 0.5, z: midZ + outZ * 0.5 }, ring);
  if (probeInside !== isCourtyardInner) {
    outX = -outX;
    outZ = -outZ;
  }
  return { edgeIndex, a, c, len, dirX, dirZ, outX, outZ, midX, midZ };
}

/**
 * Resolves all 5 walkable portals on KDA Building (relation/10452456):
 * - 3 Outer Street Portals (East Main Cloth Market/Somerset St, West Agiary St, North Bohra St)
 * - 2 Inner Courtyard Access Portals on the long inner walls (West & East chowk galleries)
 * Every portal center strictly matches KdaBuildingBuilder.ts bay math (`doorBayIdx = Math.floor(bayCount * 0.5)`).
 */
export function resolveKdaDoorSpecs(b: ProcessedBuilding): KdaDoorSpec[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const innerRings = (b.innerRingsLocal ?? [])
    .map((r) => cleanOpenRing(r))
    .filter((r) => r.length >= 3);

  const outerEdges = clean.map((_, i) => orientEdge(clean, i, false)).filter((e) => e.len >= 1.0);
  let eastIdx = -1;
  let westIdx = -1;
  let northIdx = -1;
  for (const e of outerEdges) {
    if (e.outX > 0.6 && e.len > 30) eastIdx = e.edgeIndex;
    else if (e.outX < -0.6 && e.len > 30) westIdx = e.edgeIndex;
    else if (e.outZ < -0.6 && e.len > 20) northIdx = e.edgeIndex;
  }

  // Fallback for synthetic test polygons
  if (eastIdx < 0 && westIdx < 0 && northIdx < 0) {
    const sorted = [...outerEdges].sort((u, v) => v.len - u.len);
    if (sorted[0]) eastIdx = sorted[0].edgeIndex;
    if (sorted[1]) westIdx = sorted[1].edgeIndex;
    if (sorted[2]) northIdx = sorted[2].edgeIndex;
  }

  const specs: KdaDoorSpec[] = [];
  const addOuter = (idx: number, id: string, label: string, isMain: boolean) => {
    if (idx < 0) return;
    const e = orientEdge(clean, idx, false);
    const spanW = Math.max(2.8, e.len - 0.8);
    const bayStep = e.len > 30 ? 4.35 : 4.2;
    const bayCount = Math.max(2, Math.round(spanW / bayStep));
    const bayW = spanW / bayCount;
    const doorBayIdx = Math.floor(bayCount * 0.5);
    const bayCenterLocalX = -spanW * 0.5 + (doorBayIdx + 0.5) * bayW;
    const doorW = Math.min(isMain ? 3.15 : 2.8, Math.max(2.2, bayW - 0.72));
    const centerX = e.midX + e.dirX * bayCenterLocalX;
    const centerZ = e.midZ + e.dirZ * bayCenterLocalX;
    specs.push({
      id,
      colliderId: `col_${id}`,
      label,
      isCourtyardDoor: false,
      edgeIndex: e.edgeIndex,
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
      doorHeight: isMain ? 3.45 : 3.25,
      plinthH: KDA_PLINTH_H,
      stepRun: 1.65,
      isMain,
    });
  };

  addOuter(eastIdx, 'kda_door_east', 'KDA Main Arcade Doors (Cloth Market / Somerset St)', true);
  addOuter(westIdx, 'kda_door_west', 'KDA West Entrance (Agiary St / Raja Ghazanfar Ali Rd)', false);
  addOuter(northIdx, 'kda_door_north', 'KDA North Civic Doors (Bohra St)', false);

  // Add 2 walkable courtyard portals on the two long inner courtyard walls
  if (innerRings.length > 0) {
    const cw = innerRings[0];
    const cwEdges = cw
      .map((_, i) => orientEdge(cw, i, true))
      .filter((e) => e.len > 14)
      .sort((u, v) => v.len - u.len)
      .slice(0, 2);

    cwEdges.forEach((e) => {
      const isEastSide = e.outX < 0; // faces west into courtyard -> sits on east inner wall
      const id = isEastSide ? 'kda_door_courtyard_east' : 'kda_door_courtyard_west';
      const label = isEastSide
        ? 'East Chowk Courtyard Doors'
        : 'West Chowk Courtyard Doors';
      const spanW = Math.max(2.4, e.len - 0.7);
      const bayCount = Math.max(2, Math.round(spanW / 4.2));
      const bayW = spanW / bayCount;
      const doorBayIdx = Math.floor(bayCount * 0.5);
      const bayCenterLocalX = -spanW * 0.5 + (doorBayIdx + 0.5) * bayW;
      const doorW = Math.min(2.6, Math.max(2.0, bayW - 0.75));
      const centerX = e.midX + e.dirX * bayCenterLocalX;
      const centerZ = e.midZ + e.dirZ * bayCenterLocalX;
      specs.push({
        id,
        colliderId: `col_${id}`,
        label,
        isCourtyardDoor: true,
        edgeIndex: e.edgeIndex,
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
        doorHeight: 3.05,
        plinthH: KDA_PLINTH_H,
        stepRun: 1.25,
        isMain: false,
      });
    });
  }

  return specs;
}

export function buildKdaColliders(b: ProcessedBuilding): ColliderEntry[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const innerRings = (b.innerRingsLocal ?? [])
    .map((r) => cleanOpenRing(r))
    .filter((r) => r.length >= 3);

  const doors = resolveKdaDoorSpecs(b);
  const outerDoorByEdge = new Map<number, KdaDoorSpec>();
  const innerDoorByEdge = new Map<number, KdaDoorSpec>();
  for (const d of doors) {
    if (d.isCourtyardDoor) innerDoorByEdge.set(d.edgeIndex, d);
    else outerDoorByEdge.set(d.edgeIndex, d);
  }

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
      group: KDA_COLLIDER_GROUP,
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
    const door = outerDoorByEdge.get(i);
    if (door) {
      pushSpan(`col_kda_wall_${i}_l`, 'wall', a.x, a.z, door.pierLX, door.pierLZ, 0.28);
      pushSpan(`col_kda_wall_${i}_r`, 'wall', door.pierRX, door.pierRZ, c.x, c.z, 0.28);
      pushSpan(door.colliderId, 'gate', door.pierLX, door.pierLZ, door.pierRX, door.pierRZ, 0.22, false);
    } else {
      pushSpan(`col_kda_wall_${i}`, 'wall', a.x, a.z, c.x, c.z, 0.28);
    }
  }

  if (innerRings.length > 0) {
    const cw = innerRings[0];
    for (let i = 0; i < cw.length; i++) {
      const a = cw[i];
      const c = cw[(i + 1) % cw.length];
      const door = innerDoorByEdge.get(i);
      if (door) {
        pushSpan(`col_kda_cwall_${i}_l`, 'wall', a.x, a.z, door.pierLX, door.pierLZ, 0.24);
        pushSpan(`col_kda_cwall_${i}_r`, 'wall', door.pierRX, door.pierRZ, c.x, c.z, 0.24);
        pushSpan(door.colliderId, 'gate', door.pierLX, door.pierLZ, door.pierRX, door.pierRZ, 0.2, false);
      } else {
        pushSpan(`col_kda_cwall_${i}`, 'wall', a.x, a.z, c.x, c.z, 0.24);
      }
    }
  }

  return colliders;
}

export function isPointInKdaWing(
  pt: LocalPoint2D,
  outer: LocalPoint2D[],
  innerRings: LocalPoint2D[][],
  outerMargin = 0,
  innerMargin = 0,
): boolean {
  if (!pointInParishPolygonXZ(pt, outer)) return false;
  if (outerMargin > 0 && distToParishRingXZ(pt, outer) < outerMargin) return false;
  for (const ir of innerRings) {
    if (pointInParishPolygonXZ(pt, ir)) return false;
    if (innerMargin > 0 && distToParishRingXZ(pt, ir) < innerMargin) return false;
  }
  return true;
}

export function sampleKdaElevation(
  worldX: number,
  worldZ: number,
  b: ProcessedBuilding,
  doors?: KdaDoorSpec[],
): number {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return 0;

  const dx = worldX - b.centroidLocal.x;
  const dz = worldZ - b.centroidLocal.z;
  if (dx * dx + dz * dz > 58 * 58) return 0;

  const innerRings = (b.innerRingsLocal ?? [])
    .map((r) => cleanOpenRing(r))
    .filter((r) => r.length >= 3);

  const list = doors ?? resolveKdaDoorSpecs(b);

  if (pointInParishPolygonXZ({ x: worldX, z: worldZ }, clean)) {
    const inCourtyard = innerRings.some((ir) => pointInParishPolygonXZ({ x: worldX, z: worldZ }, ir));
    if (!inCourtyard) return KDA_PLINTH_H;

    // Inside open-sky courtyard: smooth stepped transition at courtyard access portals
    let y = KDA_COURTYARD_FLOOR_Y;
    for (const d of list) {
      if (!d.isCourtyardDoor) continue;
      const rdx = worldX - d.centerX;
      const rdz = worldZ - d.centerZ;
      const outDist = rdx * d.outX + rdz * d.outZ;
      const tanDist = Math.abs(rdx * d.dirX + rdz * d.dirZ);
      if (outDist >= -0.25 && outDist <= d.stepRun + 0.14 && tanDist <= d.doorWidth * 0.72) {
        const t = Math.max(0, Math.min(1, (d.stepRun - outDist) / d.stepRun));
        y = Math.max(y, KDA_COURTYARD_FLOOR_Y + (KDA_PLINTH_H - KDA_COURTYARD_FLOOR_Y) * t);
      }
    }
    return y;
  }

  let maxY = 0;
  for (const d of list) {
    if (d.isCourtyardDoor) continue;
    const rdx = worldX - d.centerX;
    const rdz = worldZ - d.centerZ;
    const outDist = rdx * d.outX + rdz * d.outZ;
    const tanDist = Math.abs(rdx * d.dirX + rdz * d.dirZ);
    if (outDist >= -0.35 && outDist <= d.stepRun + 0.14 && tanDist <= d.doorWidth * 0.72) {
      const t = Math.max(0, Math.min(1, (d.stepRun - outDist) / d.stepRun));
      maxY = Math.max(maxY, d.plinthH * t);
    }
  }
  if (maxY === 0 && distToParishRingXZ({ x: worldX, z: worldZ }, clean) <= 2.3) {
    return 0.14;
  }
  return maxY;
}
