import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';
import {
  distToParishRingXZ,
  pointInParishPolygonXZ,
} from './stPatricksParishDoors';
import type { ColliderEntry } from '../../physics/collisionWorld';

export const STATE_LIFE_OSM_ID = 'way/526498276';
export const STATE_LIFE_TOWER_OSM_ID = 'way/526498275';
export const STATE_LIFE_COLLIDER_GROUP = 'state_life_building';
export const STATE_LIFE_PLINTH_H = 0.42;
export const STATE_LIFE_GND_H = 4.55;

export interface StateLifeDoorSpec {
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

function orientOuterEdge(ring: LocalPoint2D[], edgeIndex: number) {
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
  if (pointInParishPolygonXZ({ x: midX + outX * 0.45, z: midZ + outZ * 0.45 }, ring)) {
    outX = -outX;
    outZ = -outZ;
  }
  return { edgeIndex, a, c, len, dirX, dirZ, outX, outZ, midX, midZ };
}

/**
 * Resolves the 3 walkable street portals on State Life Building No. 11 (way/526498276):
 * - East Main Corporate Lobby (Abdullah Haroon Road, under cantilevered canopy)
 * - West Rear Service Arcade Portal (Saddar Service Arcade)
 * - North Market Portal (Zainab Market Lane)
 * Aligned strictly with StateLifeBuildingBuilder.ts bay math (`centerPortalBay = Math.floor(bayCount * 0.5)`).
 */
export function resolveStateLifeDoorSpecs(b: ProcessedBuilding): StateLifeDoorSpec[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];

  const edges = clean.map((_, i) => orientOuterEdge(clean, i)).filter((e) => e.len >= 4.0);
  if (edges.length === 0) return [];

  let eastIdx = -1;
  let bestEastScore = -Infinity;
  let westIdx = -1;
  let bestWestScore = -Infinity;
  let northIdx = -1;
  let bestNorthScore = -Infinity;

  for (const e of edges) {
    const eastScore = e.outX * 100 + e.len;
    if (eastScore > bestEastScore) {
      bestEastScore = eastScore;
      eastIdx = e.edgeIndex;
    }
    if (e.outX < -0.55) {
      const ws = -e.outX * 100 + e.len;
      if (ws > bestWestScore) {
        bestWestScore = ws;
        westIdx = e.edgeIndex;
      }
    }
    if (e.outZ < -0.55) {
      const ns = -e.outZ * 100 + e.len;
      if (ns > bestNorthScore) {
        bestNorthScore = ns;
        northIdx = e.edgeIndex;
      }
    }
  }

  const specs: StateLifeDoorSpec[] = [];
  const addPortal = (edgeIndex: number, id: string, label: string, isMain: boolean) => {
    if (edgeIndex < 0 || specs.some((s) => s.edgeIndex === edgeIndex)) return;
    const e = orientOuterEdge(clean, edgeIndex);
    const usableW = Math.max(4.5, e.len - 1.6);
    const bayCount = Math.max(4, Math.round(usableW / 7.2));
    const bayW = usableW / bayCount;
    const doorBayIdx = Math.floor(bayCount * 0.5);
    const bayCx = -usableW * 0.5 + (doorBayIdx + 0.5) * bayW;
    const doorW = Math.min(isMain ? 3.8 : 3.0, Math.max(2.3, bayW - 1.1));
    const centerX = e.midX + e.dirX * bayCx;
    const centerZ = e.midZ + e.dirZ * bayCx;
    specs.push({
      id,
      colliderId: `col_${id}`,
      label,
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
      doorHeight: isMain ? 3.55 : 3.25,
      plinthH: STATE_LIFE_PLINTH_H,
      stepRun: 1.5,
      isMain,
    });
  };

  addPortal(eastIdx, 'slb_door_east', 'State Life Main Lobby Doors (Abdullah Haroon Rd)', true);
  addPortal(westIdx, 'slb_door_west', 'State Life Rear Arcade Doors (Service Lane)', false);
  addPortal(northIdx, 'slb_door_north', 'State Life Market Entrance (Zainab Market Lane)', false);

  return specs;
}

export function buildStateLifeColliders(b: ProcessedBuilding): ColliderEntry[] {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return [];
  const doors = resolveStateLifeDoorSpecs(b);
  const doorByEdge = new Map<number, StateLifeDoorSpec>();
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
      group: STATE_LIFE_COLLIDER_GROUP,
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
      pushSpan(`col_slb_wall_${i}_l`, 'wall', a.x, a.z, door.pierLX, door.pierLZ, 0.28);
      pushSpan(`col_slb_wall_${i}_r`, 'wall', door.pierRX, door.pierRZ, c.x, c.z, 0.28);
      pushSpan(door.colliderId, 'gate', door.pierLX, door.pierLZ, door.pierRX, door.pierRZ, 0.22, false);
    } else {
      pushSpan(`col_slb_wall_${i}`, 'wall', a.x, a.z, c.x, c.z, 0.28);
    }
  }

  return colliders;
}

export function sampleStateLifeElevation(
  worldX: number,
  worldZ: number,
  b: ProcessedBuilding,
  doors?: StateLifeDoorSpec[],
): number {
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return 0;

  const dx = worldX - b.centroidLocal.x;
  const dz = worldZ - b.centroidLocal.z;
  if (dx * dx + dz * dz > 62 * 62) return 0;

  if (pointInParishPolygonXZ({ x: worldX, z: worldZ }, clean)) {
    return STATE_LIFE_PLINTH_H;
  }

  const list = doors ?? resolveStateLifeDoorSpecs(b);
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
  if (maxY === 0 && distToParishRingXZ({ x: worldX, z: worldZ }, clean) <= 2.2) {
    return 0.08;
  }
  return maxY;
}
