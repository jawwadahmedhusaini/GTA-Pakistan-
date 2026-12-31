import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';

export type ParishInteriorTheme =
  | 'rectory'
  | 'pastoral_hall'
  | 'parish_office'
  | 'library'
  | 'fellowship'
  | 'choir_room'
  | 'convent_main'
  | 'convent_east';

export interface StPatricksParishBuildingMeta {
  osmId: string;
  label: string;
  doorLabel: string;
  theme: ParishInteriorTheme;
  plinthH: number;
  bodyH: number;
  wallT: number;
  doorWidth: number;
  doorHeight: number;
  stepRun: number;
  minDoorEdgeLen: number;
}

export const ST_PATRICKS_PARISH_META: Record<string, StPatricksParishBuildingMeta> = {
  'way/531453833': {
    osmId: 'way/531453833',
    label: "St. Patrick's Parish Rectory",
    doorLabel: 'Parish Rectory Entrance Doors',
    theme: 'rectory',
    plinthH: 0.42,
    bodyH: 7.4,
    wallT: 0.44,
    doorWidth: 2.0,
    doorHeight: 2.85,
    stepRun: 1.4,
    minDoorEdgeLen: 4.2,
  },
  'way/531453834': {
    osmId: 'way/531453834',
    label: "St. Patrick's Pastoral Hall",
    doorLabel: 'Pastoral Hall Entrance Doors',
    theme: 'pastoral_hall',
    plinthH: 0.42,
    bodyH: 7.6,
    wallT: 0.46,
    doorWidth: 2.2,
    doorHeight: 2.95,
    stepRun: 1.4,
    minDoorEdgeLen: 4.2,
  },
  'way/724440493': {
    osmId: 'way/724440493',
    label: 'West Gatehouse & Parish Office',
    doorLabel: 'Parish Office Entrance Doors',
    theme: 'parish_office',
    plinthH: 0.36,
    bodyH: 6.4,
    wallT: 0.42,
    doorWidth: 2.0,
    doorHeight: 2.75,
    stepRun: 1.2,
    minDoorEdgeLen: 4.2,
  },
  'way/531453843': {
    osmId: 'way/531453843',
    label: 'West Parish Reading Pavilion',
    doorLabel: 'West Pavilion Doors',
    theme: 'library',
    plinthH: 0.36,
    bodyH: 6.4,
    wallT: 0.4,
    doorWidth: 1.9,
    doorHeight: 2.65,
    stepRun: 1.2,
    minDoorEdgeLen: 4.0,
  },
  'way/724440498': {
    osmId: 'way/724440498',
    label: 'Center Parish Fellowship Pavilion',
    doorLabel: 'Center Pavilion Doors',
    theme: 'fellowship',
    plinthH: 0.36,
    bodyH: 4.2,
    wallT: 0.38,
    doorWidth: 1.85,
    doorHeight: 2.6,
    stepRun: 1.15,
    minDoorEdgeLen: 4.0,
  },
  'way/724440499': {
    osmId: 'way/724440499',
    label: 'East Parish Choir Pavilion',
    doorLabel: 'East Choir Pavilion Doors',
    theme: 'choir_room',
    plinthH: 0.36,
    bodyH: 4.2,
    wallT: 0.38,
    doorWidth: 1.85,
    doorHeight: 2.6,
    stepRun: 1.15,
    minDoorEdgeLen: 4.0,
  },
  'way/531453841': {
    osmId: 'way/531453841',
    label: "Saint Joseph's Convent School",
    doorLabel: "St. Joseph's Main Doors",
    theme: 'convent_main',
    plinthH: 0.48,
    bodyH: 10.6,
    wallT: 0.48,
    doorWidth: 2.3,
    doorHeight: 3.1,
    stepRun: 1.6,
    minDoorEdgeLen: 5.5,
  },
  'way/531453836': {
    osmId: 'way/531453836',
    label: "Saint Joseph's East Wing",
    doorLabel: "St. Joseph's East Wing Doors",
    theme: 'convent_east',
    plinthH: 0.48,
    bodyH: 8.4,
    wallT: 0.46,
    doorWidth: 2.15,
    doorHeight: 2.95,
    stepRun: 1.5,
    minDoorEdgeLen: 5.5,
  },
};

export interface StPatricksParishDoorSpec {
  osmId: string;
  safeId: string;
  doorId: string;
  colliderId: string;
  label: string;
  doorLabel: string;
  theme: ParishInteriorTheme;
  edgeIndex: number;
  edgeLen: number;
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
  plinthH: number;
  bodyH: number;
  wallT: number;
  doorWidth: number;
  doorHeight: number;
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

export function pointInParishPolygonXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > pt.z !== zj > pt.z &&
      pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distToParishRingXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): number {
  let minSq = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    const t =
      lenSq > 1e-8
        ? Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.z - a.z) * vz) / lenSq))
        : 0;
    const dx = pt.x - (a.x + vx * t);
    const dz = pt.z - (a.z + vz * t);
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

/**
 * Resolves the exact courtyard-facing entrance doorway for a St. Patrick's parish building.
 * Shared verbatim by `StPatricksParishBuildingsBuilder.ts` and `stPatricksColliders.ts`
 * so the pierced wall opening, double teak door leaves, entry steps, and dynamic collider align 1:1.
 */
export function resolveStPatricksParishDoorSpec(
  b: ProcessedBuilding,
  courtyardTarget: LocalPoint2D,
  allParishBuildings?: ProcessedBuilding[],
): StPatricksParishDoorSpec | null {
  const meta = ST_PATRICKS_PARISH_META[b.osmId];
  if (!meta) return null;

  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return null;

  const otherRings: LocalPoint2D[][] = [];
  if (allParishBuildings) {
    for (const other of allParishBuildings) {
      if (other.osmId === b.osmId || !(other.osmId in ST_PATRICKS_PARISH_META)) continue;
      const r = cleanOpenRing(other.footprintLocal);
      if (r.length >= 3) otherRings.push(r);
    }
  }

  const sign = signedAreaXZ(clean) >= 0 ? 1 : -1;
  let best: {
    edgeIndex: number;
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
    len: number;
    yaw: number;
    score: number;
  } | null = null;

  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const c = clean[(i + 1) % clean.length];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < meta.minDoorEdgeLen) continue;
    const dirX = dx / len;
    const dirZ = dz / len;
    const outX = dirZ * sign;
    const outZ = -dirX * sign;
    const midX = (a.x + c.x) * 0.5;
    const midZ = (a.z + c.z) * 0.5;
    const porchProbe = { x: midX + outX * 1.4, z: midZ + outZ * 1.4 };
    const isBlockedByNeighbor = otherRings.some(
      (r) => pointInParishPolygonXZ(porchProbe, r) || distToParishRingXZ(porchProbe, r) < 1.1,
    );
    const vx = courtyardTarget.x - midX;
    const vz = courtyardTarget.z - midZ;
    const dist = Math.max(1, Math.hypot(vx, vz));
    const facingDot = (vx / dist) * outX + (vz / dist) * outZ;
    // Strongly prefer unblocked open-courtyard edges over shared party walls
    const score = facingDot + (0.12 * Math.min(len, 32)) / 32 + (isBlockedByNeighbor ? -10 : 0);
    if (!best || score > best.score) {
      best = {
        edgeIndex: i,
        ax: a.x,
        az: a.z,
        bx: c.x,
        bz: c.z,
        dirX,
        dirZ,
        outX,
        outZ,
        midX,
        midZ,
        len,
        yaw: Math.atan2(outX, outZ),
        score,
      };
    }
  }

  if (!best) return null;

  const safeId = b.osmId.replace(/[^a-zA-Z0-9_]/g, '_');
  const clampedDoorW = Math.min(meta.doorWidth, Math.max(1.5, best.len - 1.4));
  const half = clampedDoorW * 0.5;

  return {
    osmId: b.osmId,
    safeId,
    doorId: `stpat_parish_door_${safeId}`,
    colliderId: `col_stpat_parish_door_${safeId}`,
    label: meta.label,
    doorLabel: meta.doorLabel,
    theme: meta.theme,
    edgeIndex: best.edgeIndex,
    edgeLen: best.len,
    ax: best.ax,
    az: best.az,
    bx: best.bx,
    bz: best.bz,
    dirX: best.dirX,
    dirZ: best.dirZ,
    outX: best.outX,
    outZ: best.outZ,
    yaw: best.yaw,
    centerX: best.midX,
    centerZ: best.midZ,
    pierLX: best.midX - best.dirX * half,
    pierLZ: best.midZ - best.dirZ * half,
    pierRX: best.midX + best.dirX * half,
    pierRZ: best.midZ + best.dirZ * half,
    plinthH: meta.plinthH,
    bodyH: meta.bodyH,
    wallT: meta.wallT,
    doorWidth: clampedDoorW,
    doorHeight: meta.doorHeight,
    stepRun: meta.stepRun,
  };
}

/**
 * Pure elevation sampler for all 8 walkable St. Patrick's parish buildings:
 * smoothly ramps up each building's exterior stone entry steps (`0 -> plinthH`)
 * and returns the interior stone floor height (`plinthH`) everywhere inside its polygon.
 */
export function sampleStPatricksParishElevation(
  worldX: number,
  worldZ: number,
  parishBuildings: ProcessedBuilding[],
  courtyardTarget: LocalPoint2D,
): number {
  let maxY = 0;
  for (const b of parishBuildings) {
    const meta = ST_PATRICKS_PARISH_META[b.osmId];
    if (!meta) continue;
    const clean = cleanOpenRing(b.footprintLocal);
    if (clean.length < 3) continue;

    // Fast bounding reject
    const dx = worldX - b.centroidLocal.x;
    const dz = worldZ - b.centroidLocal.z;
    if (dx * dx + dz * dz > 58 * 58) continue;

    if (pointInParishPolygonXZ({ x: worldX, z: worldZ }, clean)) {
      maxY = Math.max(maxY, meta.plinthH);
      continue;
    }

    const door = resolveStPatricksParishDoorSpec(b, courtyardTarget, parishBuildings);
    if (!door) continue;
    const rdx = worldX - door.centerX;
    const rdz = worldZ - door.centerZ;
    const outDist = rdx * door.outX + rdz * door.outZ;
    const tanDist = Math.abs(rdx * door.dirX + rdz * door.dirZ);
    if (outDist >= -0.35 && outDist <= door.stepRun + 0.12 && tanDist <= door.doorWidth * 0.65) {
      const t = Math.max(0, Math.min(1, (door.stepRun - outDist) / door.stepRun));
      maxY = Math.max(maxY, door.plinthH * t);
    }
  }
  return maxY;
}
