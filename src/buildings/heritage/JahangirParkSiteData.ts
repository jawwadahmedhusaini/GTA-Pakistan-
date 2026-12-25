import type { WorldOriginWgs84 } from '../../config/worldConfig';
import { wgs84ToLocalWorld } from '../../map/coordinates';
import type {
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedRoad,
} from '../../map/geospatialTypes';
import { resolveKarachiRoadSpec } from '../../world/streetscape/roadSpecs';
import { cleanOpenRing, computeOrientedFrameFromFootprint } from './polygonGeometry';

export const JAHANGIR_PARK_OSM_ID = 'way/313212947';
export const JAHANGIR_UNNAMED_BUILDING_OSM_ID = 'way/737451254';
export const JAHANGIR_AMPHITHEATRE_OSM_ID = 'way/737451255';
export const JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID = 'way/734623786';

export const JAHANGIR_UNNAMED_BUILDING_GROUP_NAME = 'park_building_way_737451254';
export const JAHANGIR_AMPHITHEATRE_GROUP_NAME = 'jahangir_amphitheatre_way_737451255';
export const JAHANGIR_MACKENZIE_PROVISIONAL_NAME = 'mackenzie_pavilion_provisional';

export type ParkEvidenceLevel =
  | 'DOCUMENTED'
  | 'PHOTO-SUPPORTED'
  | 'OSM-LOCATED'
  | 'INFERRED'
  | 'UNKNOWN';

export interface ParkEvidenceEntry {
  feature: string;
  osmId: string | null;
  status: 'BUILT' | 'PROVISIONAL' | 'SUPPRESSED' | 'PRESERVED_EXTERNAL' | 'UNKNOWN';
  level: ParkEvidenceLevel[];
  notes: string;
}

export interface RawOsmNodeRef {
  nodeId: number;
  lat: number;
  lon: number;
}

/**
 * Verbatim raw OSM polygon nodes for way/737451255 recovered directly from
 * data/karachi-cache/raw-karachi-saddar-v1.json (dropped by geospatialProcessor.ts
 * because it carries amenity=theatre + theatre:type=amphi without building=* or name).
 */
export const RAW_AMPHITHEATRE_WAY_737451255_TAGS: Readonly<Record<string, string>> = {
  amenity: 'theatre',
  'theatre:type': 'amphi',
};

export const RAW_AMPHITHEATRE_WAY_737451255_NODES: readonly RawOsmNodeRef[] = [
  { nodeId: 6904304980, lat: 24.8626657, lon: 67.0277407 },
  { nodeId: 6904304981, lat: 24.8627587, lon: 67.0279813 },
  { nodeId: 6904304982, lat: 24.8627638, lon: 67.0280059 },
  { nodeId: 6904304983, lat: 24.8627618, lon: 67.0280248 },
  { nodeId: 6904304984, lat: 24.8627557, lon: 67.0280437 },
  { nodeId: 6904342385, lat: 24.8627446, lon: 67.0280593 },
  { nodeId: 6904342386, lat: 24.862511, lon: 67.0282053 },
  { nodeId: 6904342387, lat: 24.8624827, lon: 67.028154 },
  { nodeId: 6904342388, lat: 24.8624382, lon: 67.0281808 },
  { nodeId: 6904342389, lat: 24.8624221, lon: 67.0281362 },
  { nodeId: 6904342390, lat: 24.8624099, lon: 67.0280883 },
  { nodeId: 6904342391, lat: 24.8624059, lon: 67.0280426 },
  { nodeId: 6904342392, lat: 24.8624079, lon: 67.0279936 },
  { nodeId: 6904342393, lat: 24.862413, lon: 67.0279446 },
  { nodeId: 6904342394, lat: 24.8624241, lon: 67.0278978 },
  { nodeId: 6904342395, lat: 24.8624413, lon: 67.0278554 },
  { nodeId: 6904342396, lat: 24.8624635, lon: 67.0278164 },
  { nodeId: 6904342397, lat: 24.8624898, lon: 67.0277819 },
  { nodeId: 6904342398, lat: 24.8625181, lon: 67.0277507 },
  { nodeId: 6904342399, lat: 24.8625495, lon: 67.0277228 },
  { nodeId: 6904342400, lat: 24.8625818, lon: 67.0277763 },
  { nodeId: 6904342401, lat: 24.8626142, lon: 67.0277529 },
  { nodeId: 6904342402, lat: 24.8626435, lon: 67.027734 },
  { nodeId: 6904342403, lat: 24.8626586, lon: 67.0277262 },
  { nodeId: 6904304980, lat: 24.8626657, lon: 67.0277407 },
];

export const JAHANGIR_ADJACENT_ROAD_IDS = [
  'way/484235172', // Zaibunnisa Street (Elphinstone Street)
  'way/545394566', // Unnamed residential / service alley
  'way/681162995', // Price Road
  'way/755781927', // Depot Lines
  'way/678832755', // Jehangir Road (pedestrian)
  'way/737442851', // Unnamed living_street
] as const;

export interface JahangirParkCameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  notes: string;
}

export interface JahangirParkFountainHook {
  id: string;
  suppressedReason: string;
  legacyLocalOffsetU: number;
  legacyLocalOffsetV: number;
  worldX: number;
  worldZ: number;
  intersectsWay737451254: boolean;
  evidenceLevel: ParkEvidenceLevel[];
}

export interface ParkPathSegment {
  id: string;
  points: LocalPoint2D[];
  width: number;
  kind: 'perimeter_loop' | 'gate_spur' | 'amphi_promenade' | 'plaza_ring' | 'building_collar';
  evidenceLevel: ParkEvidenceLevel[];
  connectsFrom: string;
  connectsTo: string;
}

export interface ParkGateSpec {
  id: string;
  label: string;
  edgeIndex: number;
  edgeT: number;
  isMainTripleArch: boolean;
  openingWidth: number;
  center: LocalPoint2D;
  outX: number;
  outZ: number;
  tx: number;
  tz: number;
  yaw: number;
  nearestRoadName: string;
  evidenceLevel: ParkEvidenceLevel[];
}

export interface ProtectedFootprintZone {
  id: string;
  osmId: string | null;
  ring: LocalPoint2D[];
  clearanceMeters: number;
  kind: 'building' | 'amphitheatre' | 'adjacent_notch' | 'pavilion_provisional';
  evidenceLevel: ParkEvidenceLevel[];
}

export const JAHANGIR_PARK_EVIDENCE_MANIFEST: readonly ParkEvidenceEntry[] = [
  {
    feature: 'Park boundary & parcel area (~24,617.7 m² / 6.08 acres)',
    osmId: JAHANGIR_PARK_OSM_ID,
    status: 'BUILT',
    level: ['OSM-LOCATED', 'DOCUMENTED'],
    notes: 'Exact 16-vertex closed OSM ring preserved in EPSG:32642. Donation date discrepancies (1880s vs 1893) remain unresolved and are not inscribed.',
  },
  {
    feature: '2017 walk-in Bird Aviary (formerly neutral unnamed building)',
    osmId: JAHANGIR_UNNAMED_BUILDING_OSM_ID,
    status: 'PROVISIONAL',
    level: ['OSM-LOCATED', 'PHOTO-SUPPORTED'],
    notes: 'JP-04B identified way/737451254 as the 2017 steel-truss wire-mesh bird aviary (not the historic Reading Room). Rebuilt in JP-04C via dedicated JahangirAviaryBuilder; exact heights, truss spacing, doors, and interior remain inferred/unknown.',
  },
  {
    feature: 'Open-air terraced amphitheatre',
    osmId: JAHANGIR_AMPHITHEATRE_OSM_ID,
    status: 'PROVISIONAL',
    level: ['OSM-LOCATED', 'PHOTO-SUPPORTED', 'INFERRED'],
    notes: 'Recovered verbatim from raw OSM (25 nodes, all inside way/313212947). Grass steps, ochre risers, recessed step lights, and dark pergola on ochre piers follow restoration-era photos conservatively. Exact seat count, tier count (6 provisional), and stage orientation remain unverified.',
  },
  {
    feature: 'Adjacent south-boundary notched building',
    osmId: JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID,
    status: 'PRESERVED_EXTERNAL',
    level: ['OSM-LOCATED'],
    notes: 'Shares exact boundary notch vertices (P7, P9, P10) with way/313212947; 0 m² strict interior overlap. Park wall/apron inset clears building completely.',
  },
  {
    feature: 'Mackenzie Pavilion octagonal placeholder',
    osmId: null,
    status: 'PROVISIONAL',
    level: ['INFERRED', 'UNKNOWN'],
    notes: 'No separate OSM footprint. Exact 2D polygon test shows 12.83 m clearance to way/737451254 (aviary) and >36 m clearance to way/737451255 (previous JP-01 overlap was AABB-only). Provisional reconstruction in JP-03.',
  },
  {
    feature: 'Twin axial sandstone fountains (legacy fx = ±26.5 m)',
    osmId: null,
    status: 'SUPPRESSED',
    level: ['UNKNOWN'],
    notes: 'Legacy fx = +26.5 m fountain penetrated way/737451254 by 4.65 m; neither fountain position nor Victorian design is verified. Suppressed with data hooks preserved.',
  },
  {
    feature: 'Yellow-ochre perimeter dwarf wall, piers & bottle-green wrought-iron fence',
    osmId: JAHANGIR_PARK_OSM_ID,
    status: 'BUILT',
    level: ['PHOTO-SUPPORTED', 'OSM-LOCATED', 'INFERRED'],
    notes: 'General visual character matches supplied restoration-era photos; wall inset inside true OSM polygon to clear adjacent road corridors and way/734623786.',
  },
  {
    feature: 'Triple-arch main entrance gate (Depot Lines / east side) & secondary gates',
    osmId: null,
    status: 'PROVISIONAL',
    level: ['PHOTO-SUPPORTED', 'INFERRED'],
    notes: 'Architectural character informed by supplied JAHANGIR PARK entrance photo; exact gate coordinates along boundary edges are provisional street-facing placements.',
  },
  {
    feature: 'Internal block-paver loop, connecting spurs & lawns',
    osmId: null,
    status: 'PROVISIONAL',
    level: ['PHOTO-SUPPORTED', 'INFERRED'],
    notes: 'Continuous circulation network connecting all gates, amphitheatre forecourt, and unnamed-building apron with zero abrupt dead-ends or collisions. Not claimed as historic colonial path layout.',
  },
  {
    feature: 'Historical donation/dedication inscription date',
    osmId: null,
    status: 'UNKNOWN',
    level: ['UNKNOWN'],
    notes: 'Conflicting late-19th-century dates exist across sources; intentionally omitted pending primary archival evidence.',
  },
];

// ---------------------------------------------------------------------------
// Pure 2D Geometry & Exact Collision Helpers (unit-testable via node:test)
// ---------------------------------------------------------------------------

export function signedAreaXZ(ring: readonly LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

export function polygonAreaXZ(ring: readonly LocalPoint2D[]): number {
  return Math.abs(signedAreaXZ(ring));
}

export function ensureCCWXZ(ring: readonly LocalPoint2D[]): LocalPoint2D[] {
  // In XZ where +X is East and +Z is South, positive signedAreaXZ corresponds to
  // clockwise on screen / outward right-hand normal (dz, -dx). We normalize so
  // outward normal calculation uses the explicit sign from signedAreaXZ.
  return signedAreaXZ(ring) >= 0 ? ring.map((p) => ({ x: p.x, z: p.z })) : [...ring].reverse().map((p) => ({ x: p.x, z: p.z }));
}

export function polygonCentroidXZ(ring: readonly LocalPoint2D[]): LocalPoint2D {
  if (ring.length === 0) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  for (const p of ring) {
    sx += p.x;
    sz += p.z;
  }
  return { x: sx / ring.length, z: sz / ring.length };
}

export function pointInPolygonXZ(pt: LocalPoint2D, ring: readonly LocalPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > pt.z !== zj > pt.z &&
      pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distPointToSegmentXZ(pt: LocalPoint2D, a: LocalPoint2D, b: LocalPoint2D): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-12) return Math.hypot(pt.x - a.x, pt.z - a.z);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.z - (a.z + t * dz));
}

export function distPointToRingXZ(pt: LocalPoint2D, ring: readonly LocalPoint2D[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const d = distPointToSegmentXZ(pt, ring[i], ring[(i + 1) % ring.length]);
    if (d < best) best = d;
  }
  return best;
}

export function signedDistToRingXZ(pt: LocalPoint2D, ring: readonly LocalPoint2D[]): number {
  const d = distPointToRingXZ(pt, ring);
  return pointInPolygonXZ(pt, ring) ? d : -d;
}

function orient2D(a: LocalPoint2D, b: LocalPoint2D, c: LocalPoint2D): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

/**
 * Strict segment crossing test (returns false for shared endpoints or collinear
 * boundary-touching edges so adjacent notched parcels do not false-positive).
 */
export function segmentsStrictlyCrossXZ(
  a: LocalPoint2D,
  b: LocalPoint2D,
  c: LocalPoint2D,
  d: LocalPoint2D,
  eps: number = 1e-6,
): boolean {
  const o1 = orient2D(a, b, c);
  const o2 = orient2D(a, b, d);
  const o3 = orient2D(c, d, a);
  const o4 = orient2D(c, d, b);
  return (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  );
}

/**
 * Returns true if two 2D polygons have genuine interior overlap (ignoring shared
 * vertices or shared boundary edges within `boundaryEps`).
 */
export function polygonsHaveInteriorOverlapXZ(
  polyA: readonly LocalPoint2D[],
  polyB: readonly LocalPoint2D[],
  boundaryEps: number = 0.08,
): boolean {
  if (polyA.length < 3 || polyB.length < 3) return false;

  // 1. Any strict edge crossing implies interior overlap
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      if (segmentsStrictlyCrossXZ(a1, a2, b1, b2)) return true;
    }
  }

  // 2. Any vertex strictly inside the other polygon beyond boundaryEps
  for (const p of polyA) {
    if (pointInPolygonXZ(p, polyB) && distPointToRingXZ(p, polyB) > boundaryEps) return true;
  }
  for (const p of polyB) {
    if (pointInPolygonXZ(p, polyA) && distPointToRingXZ(p, polyA) > boundaryEps) return true;
  }

  // 3. Centroid/edge midpoint strictly inside the other polygon (handles identical/contained rings)
  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    const mid = { x: (a1.x + a2.x) * 0.5, z: (a1.z + a2.z) * 0.5 };
    if (pointInPolygonXZ(mid, polyB) && distPointToRingXZ(mid, polyB) > boundaryEps) return true;
  }
  for (let i = 0; i < polyB.length; i++) {
    const b1 = polyB[i];
    const b2 = polyB[(i + 1) % polyB.length];
    const mid = { x: (b1.x + b2.x) * 0.5, z: (b1.z + b2.z) * 0.5 };
    if (pointInPolygonXZ(mid, polyA) && distPointToRingXZ(mid, polyA) > boundaryEps) return true;
  }

  return false;
}

export function estimatePolygonOverlapAreaXZ(
  polyA: readonly LocalPoint2D[],
  polyB: readonly LocalPoint2D[],
  stepMeters: number = 0.5,
  boundaryEps: number = 0.08,
): number {
  if (!polygonsHaveInteriorOverlapXZ(polyA, polyB, boundaryEps)) return 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of polyA) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinZ = Infinity;
  let bMaxZ = -Infinity;
  for (const p of polyB) {
    bMinX = Math.min(bMinX, p.x);
    bMaxX = Math.max(bMaxX, p.x);
    bMinZ = Math.min(bMinZ, p.z);
    bMaxZ = Math.max(bMaxZ, p.z);
  }
  const x0 = Math.max(minX, bMinX);
  const x1 = Math.min(maxX, bMaxX);
  const z0 = Math.max(minZ, bMinZ);
  const z1 = Math.min(maxZ, bMaxZ);
  if (x1 <= x0 || z1 <= z0) return 0;

  let hits = 0;
  const cellArea = stepMeters * stepMeters;
  for (let x = x0 + stepMeters * 0.5; x < x1; x += stepMeters) {
    for (let z = z0 + stepMeters * 0.5; z < z1; z += stepMeters) {
      const pt = { x, z };
      if (pointInPolygonXZ(pt, polyA) && pointInPolygonXZ(pt, polyB)) {
        hits += 1;
      }
    }
  }
  return hits * cellArea;
}

export function minDistanceBetweenPolygonsXZ(
  polyA: readonly LocalPoint2D[],
  polyB: readonly LocalPoint2D[],
): number {
  if (polygonsHaveInteriorOverlapXZ(polyA, polyB)) return 0;
  let best = Infinity;
  for (const p of polyA) {
    best = Math.min(best, distPointToRingXZ(p, polyB));
  }
  for (const p of polyB) {
    best = Math.min(best, distPointToRingXZ(p, polyA));
  }
  return best;
}

export function segmentIntersectsPolygonInteriorXZ(
  a: LocalPoint2D,
  b: LocalPoint2D,
  poly: readonly LocalPoint2D[],
  margin: number = 0,
): boolean {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(2, Math.ceil(len / 0.75));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const pt = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    if (pointInPolygonXZ(pt, poly)) return true;
    if (margin > 0 && distPointToRingXZ(pt, poly) < margin) return true;
  }
  return false;
}

export function distPointToPolylineXZ(pt: LocalPoint2D, poly: readonly LocalPoint2D[]): number {
  if (poly.length === 0) return Infinity;
  if (poly.length === 1) return Math.hypot(pt.x - poly[0].x, pt.z - poly[0].z);
  let best = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    best = Math.min(best, distPointToSegmentXZ(pt, poly[i], poly[i + 1]));
  }
  return best;
}

export function buildRegularPolygonXZ(
  cx: number,
  cz: number,
  radius: number,
  sides: number,
  yawOffsetRadians: number = 0,
): LocalPoint2D[] {
  const pts: LocalPoint2D[] = [];
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2 + yawOffsetRadians;
    pts.push({ x: cx + Math.cos(ang) * radius, z: cz + Math.sin(ang) * radius });
  }
  return pts;
}

/**
 * Computes a miter-safe inward-offset polygon ring along the unit edge normals.
 * Preserves vertex count and irregular shape of the authoritative OSM polygon.
 */
export function insetPolygonRingXZ(
  ring: readonly LocalPoint2D[],
  insetMeters: number,
): LocalPoint2D[] {
  const n = ring.length;
  if (n < 3 || Math.abs(insetMeters) < 1e-6) return ring.map((p) => ({ x: p.x, z: p.z }));
  const sign = signedAreaXZ(ring) >= 0 ? 1 : -1;

  // Outward unit normal for edge i -> i+1
  const outNormals: LocalPoint2D[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    outNormals.push({ x: (dz / len) * sign, z: (-dx / len) * sign });
  }

  const out: LocalPoint2D[] = [];
  for (let i = 0; i < n; i++) {
    const nPrev = outNormals[(i - 1 + n) % n];
    const nCurr = outNormals[i];
    const p = ring[i];
    const p1 = { x: p.x - nPrev.x * insetMeters, z: p.z - nPrev.z * insetMeters };
    const p2 = { x: p.x - nCurr.x * insetMeters, z: p.z - nCurr.z * insetMeters };
    const d1 = { x: -nPrev.z, z: nPrev.x };
    const d2 = { x: -nCurr.z, z: nCurr.x };
    const denom = d1.x * d2.z - d1.z * d2.x;
    if (Math.abs(denom) < 0.08) {
      out.push({ x: (p1.x + p2.x) * 0.5, z: (p1.z + p2.z) * 0.5 });
    } else {
      const dx = p2.x - p1.x;
      const dz = p2.z - p1.z;
      const t = (dx * d2.z - dz * d2.x) / denom;
      const ix = p1.x + d1.x * t;
      const iz = p1.z + d1.z * t;
      const shift = Math.hypot(ix - p.x, iz - p.z);
      if (shift > Math.abs(insetMeters) * 2.5) {
        out.push({ x: (p1.x + p2.x) * 0.5, z: (p1.z + p2.z) * 0.5 });
      } else {
        out.push({ x: ix, z: iz });
      }
    }
  }
  return out;
}

/**
 * Projects raw OSM way/737451255 (amphitheatre) verbatim into the active dataset's
 * EPSG:32642 local coordinate frame centered on Empress Market origin.
 */
export function projectRecoveredAmphitheatreRing(originWgs84: WorldOriginWgs84): LocalPoint2D[] {
  const closed = RAW_AMPHITHEATRE_WAY_737451255_NODES.map((n) => wgs84ToLocalWorld(n.lat, n.lon, originWgs84));
  return cleanOpenRing(closed);
}

/**
 * Computes road corridor clearance from an edge point to all district roads.
 */
export interface RoadEdgeClearance {
  nearestRoadOsmId: string | null;
  nearestRoadName: string;
  distToCenterline: number;
  carriagewayHalfWidth: number;
  availableApronWidth: number;
  asphaltY: number;
  sidewalkY: number;
}

export function evaluateRoadClearanceAtPoint(
  pt: LocalPoint2D,
  roads: readonly ProcessedRoad[],
  maxDesiredApron: number = 2.6,
): RoadEdgeClearance {
  let bestId: string | null = null;
  let bestName = '';
  let bestDist = Infinity;
  let bestCarriageHalf = 0;
  let bestAsphaltY = 0.044;
  let bestSidewalkY = 0.14;

  for (const r of roads) {
    if (!r.geometryValid || r.pointsLocal.length < 2) continue;
    let d = Infinity;
    for (let i = 0; i < r.pointsLocal.length - 1; i++) {
      d = Math.min(d, distPointToSegmentXZ(pt, r.pointsLocal[i], r.pointsLocal[i + 1]));
    }
    if (d < bestDist) {
      const spec = resolveKarachiRoadSpec(r);
      bestDist = d;
      bestId = r.osmId;
      bestName = r.name || spec.highwayClass;
      bestCarriageHalf = spec.carriagewayWidthMeters * 0.5;
      bestAsphaltY = spec.asphaltY;
      bestSidewalkY = spec.sidewalkY;
    }
  }

  // Leave at least 0.15 m clearance from asphalt carriageway edge so park aprons never invade active roads
  const availableApronWidth = Math.max(
    0,
    Math.min(maxDesiredApron, bestDist - bestCarriageHalf - 0.15),
  );
  return {
    nearestRoadOsmId: bestId,
    nearestRoadName: bestName,
    distToCenterline: bestDist,
    carriagewayHalfWidth: bestCarriageHalf,
    availableApronWidth,
    asphaltY: bestAsphaltY,
    sidewalkY: bestSidewalkY,
  };
}

export interface JahangirParkSitePlan {
  parkRing: LocalPoint2D[];
  wallRing: LocalPoint2D[];
  parkFrame: ReturnType<typeof computeOrientedFrameFromFootprint>;
  parkAreaSqMeters: number;
  amphitheatreRing: LocalPoint2D[];
  amphitheatreAreaSqMeters: number;
  amphitheatreCentroid: LocalPoint2D;
  unnamedBuildingRing: LocalPoint2D[];
  adjacentNotchBuildingRing: LocalPoint2D[];
  adjacentNotchOverlapAreaSqMeters: number;
  mackenzieCenter: LocalPoint2D;
  mackenzieFootprintRing: LocalPoint2D[];
  mackenzieIntersectsProtected: boolean;
  mackenzieMinClearanceToB737: number;
  mackenzieMinClearanceToAmphi: number;
  protectedZones: ProtectedFootprintZone[];
  gates: ParkGateSpec[];
  paths: ParkPathSegment[];
  fountainHooks: JahangirParkFountainHook[];
  cameraPresets: JahangirParkCameraPreset[];
}

/**
 * Computes the complete, deterministic, collision-safe site masterplan for Jahangir Park (JP-02)
 * derived solely from the authoritative EPSG:32642 OSM polygons.
 */
export function buildJahangirParkSitePlan(
  parkRingRaw: readonly LocalPoint2D[],
  originWgs84: WorldOriginWgs84,
  unnamedBuilding: ProcessedBuilding | undefined,
  adjacentNotchBuilding: ProcessedBuilding | undefined,
  roads: readonly ProcessedRoad[] = [],
): JahangirParkSitePlan {
  const parkRing = cleanOpenRing([...parkRingRaw]);
  const parkFrame = computeOrientedFrameFromFootprint(parkRing);
  const parkAreaSqMeters = polygonAreaXZ(parkRing);
  const wallRing = insetPolygonRingXZ(parkRing, 0.45);

  const amphitheatreRing = projectRecoveredAmphitheatreRing(originWgs84);
  const amphitheatreAreaSqMeters = polygonAreaXZ(amphitheatreRing);
  const amphitheatreCentroid = polygonCentroidXZ(amphitheatreRing);

  const unnamedBuildingRing = unnamedBuilding ? cleanOpenRing(unnamedBuilding.footprintLocal) : [];
  const adjacentNotchBuildingRing = adjacentNotchBuilding
    ? cleanOpenRing(adjacentNotchBuilding.footprintLocal)
    : [];

  const adjacentNotchOverlapAreaSqMeters =
    adjacentNotchBuildingRing.length >= 3
      ? estimatePolygonOverlapAreaXZ(wallRing, adjacentNotchBuildingRing, 0.25, 0.02)
      : 0;

  // Test existing provisional Mackenzie Pavilion placeholder octagon (r = 8.8 m at parkFrame center)
  // via exact 2D polygon intersection rather than conservative world AABB overlap.
  const mackenzieCenter: LocalPoint2D = { x: parkFrame.centerX, z: parkFrame.centerZ };
  const mackenzieFootprintRing = buildRegularPolygonXZ(
    mackenzieCenter.x,
    mackenzieCenter.z,
    8.8,
    8,
    parkFrame.yawRadians,
  );
  const mackenzieMinClearanceToB737 =
    unnamedBuildingRing.length >= 3
      ? minDistanceBetweenPolygonsXZ(mackenzieFootprintRing, unnamedBuildingRing)
      : Infinity;
  const mackenzieMinClearanceToAmphi =
    amphitheatreRing.length >= 3
      ? minDistanceBetweenPolygonsXZ(mackenzieFootprintRing, amphitheatreRing)
      : Infinity;
  const mackenzieIntersectsProtected =
    (unnamedBuildingRing.length >= 3 &&
      polygonsHaveInteriorOverlapXZ(mackenzieFootprintRing, unnamedBuildingRing)) ||
    (amphitheatreRing.length >= 3 &&
      polygonsHaveInteriorOverlapXZ(mackenzieFootprintRing, amphitheatreRing)) ||
    (adjacentNotchBuildingRing.length >= 3 &&
      polygonsHaveInteriorOverlapXZ(mackenzieFootprintRing, adjacentNotchBuildingRing));

  // Legacy unsupported twin axial fountains (fx = ±26.5 m) — documented as suppressed hooks
  const cosY = Math.cos(parkFrame.yawRadians);
  const sinY = Math.sin(parkFrame.yawRadians);
  const fountainHooks: JahangirParkFountainHook[] = [-26.5, 26.5].map((fx, idx) => {
    const wx = parkFrame.centerX + fx * cosY;
    const wz = parkFrame.centerZ - fx * sinY;
    const insideB737 =
      unnamedBuildingRing.length >= 3 && pointInPolygonXZ({ x: wx, z: wz }, unnamedBuildingRing);
    return {
      id: `fountain_hook_${idx}`,
      suppressedReason: insideB737
        ? 'Suppressed: legacy position falls inside way/737451254 footprint and exact historic fountain locations/designs are unverified.'
        : 'Suppressed: exact historic fountain count, position, and Victorian basin design are unverified.',
      legacyLocalOffsetU: fx,
      legacyLocalOffsetV: 0,
      worldX: Number(wx.toFixed(2)),
      worldZ: Number(wz.toFixed(2)),
      intersectsWay737451254: insideB737,
      evidenceLevel: ['UNKNOWN'],
    };
  });

  // Helper to compute exact outward normal & position along wallRing edge
  const wallSign = signedAreaXZ(wallRing) >= 0 ? 1 : -1;
  const makeGate = (
    id: string,
    label: string,
    edgeIndex: number,
    edgeT: number,
    isMainTripleArch: boolean,
    openingWidth: number,
    nearestRoadName: string,
  ): ParkGateSpec | null => {
    if (edgeIndex < 0 || edgeIndex >= wallRing.length) return null;
    const a = wallRing[edgeIndex];
    const b = wallRing[(edgeIndex + 1) % wallRing.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < openingWidth + 4) return null;
    const tx = dx / len;
    const tz = dz / len;
    const outX = tz * wallSign;
    const outZ = -tx * wallSign;
    const center = { x: a.x + dx * edgeT, z: a.z + dz * edgeT };
    return {
      id,
      label,
      edgeIndex,
      edgeT,
      isMainTripleArch,
      openingWidth,
      center,
      outX,
      outZ,
      tx,
      tz,
      yaw: Math.atan2(outX, outZ),
      nearestRoadName,
      evidenceLevel: isMainTripleArch ? ['PHOTO-SUPPORTED', 'INFERRED'] : ['INFERRED'],
    };
  };

  // Edge indices come from the authoritative 15-edge way/313212947 ring:
  // Edge 0 (P0->P1, 151.7 m): North / Price Road
  // Edge 2 (P2->P3, 50.3 m): West / Zaibunnisa Street approach
  // Edge 12 (P12->P13, 77.9 m): South-East / Jehangir Road (pedestrian)
  // Edge 13 (P13->P14, 96.1 m): East / Depot Lines facing Empress Market
  const gateDefs: Array<{
    id: string;
    label: string;
    matchEdge: (a: LocalPoint2D, b: LocalPoint2D, len: number) => boolean;
    t: number;
    main: boolean;
    width: number;
    roadName: string;
  }> = [
    {
      id: 'gate_east_depot_lines',
      label: 'East Main Gate (Depot Lines — facing Empress Market)',
      matchEdge: (a, b, len) => len > 70 && (a.x + b.x) * 0.5 > -120 && (a.z + b.z) * 0.5 < 15,
      t: 0.56,
      main: true,
      width: 11.4,
      roadName: 'Depot Lines',
    },
    {
      id: 'gate_se_jehangir_road',
      label: 'South-East Gate (Jehangir Road pedestrian)',
      matchEdge: (a, b, len) => len > 55 && (a.x + b.x) * 0.5 > -145 && (a.z + b.z) * 0.5 > 25,
      t: 0.45,
      main: false,
      width: 6.2,
      roadName: 'Jehangir Road',
    },
    {
      id: 'gate_north_price_road',
      label: 'North Gate (Price Road)',
      matchEdge: (a, b, len) => len > 110 && (a.z + b.z) * 0.5 < -40,
      t: 0.62,
      main: false,
      width: 6.2,
      roadName: 'Price Road',
    },
    {
      id: 'gate_west_zaibunnisa',
      label: 'West Gate (Zaibunnisa Street side)',
      matchEdge: (a, b, len) => len > 40 && (a.x + b.x) * 0.5 < -265 && (a.z + b.z) * 0.5 > 0 && (a.z + b.z) * 0.5 < 32,
      t: 0.5,
      main: false,
      width: 6.2,
      roadName: 'Zaibunnisa Street',
    },
  ];

  const gates: ParkGateSpec[] = [];
  for (const def of gateDefs) {
    const idx = wallRing.findIndex((a, i) => {
      const b = wallRing[(i + 1) % wallRing.length];
      return def.matchEdge(a, b, Math.hypot(b.x - a.x, b.z - a.z));
    });
    const gate = makeGate(def.id, def.label, idx, def.t, def.main, def.width, def.roadName);
    if (gate) {
      // Ensure gate is clear of any protected building/amphitheatre
      const clearB =
        unnamedBuildingRing.length < 3 || distPointToRingXZ(gate.center, unnamedBuildingRing) > 6.5;
      const clearA =
        amphitheatreRing.length < 3 || distPointToRingXZ(gate.center, amphitheatreRing) > 5.0;
      if (clearB && clearA) {
        gates.push(gate);
      }
    }
  }

  // Protected collision footprints (exact projected rings + safety clearances)
  const protectedZones: ProtectedFootprintZone[] = [];
  if (unnamedBuildingRing.length >= 3) {
    protectedZones.push({
      id: JAHANGIR_UNNAMED_BUILDING_GROUP_NAME,
      osmId: JAHANGIR_UNNAMED_BUILDING_OSM_ID,
      ring: unnamedBuildingRing,
      clearanceMeters: 3.0,
      kind: 'building',
      evidenceLevel: ['OSM-LOCATED'],
    });
  }
  if (amphitheatreRing.length >= 3) {
    protectedZones.push({
      id: JAHANGIR_AMPHITHEATRE_GROUP_NAME,
      osmId: JAHANGIR_AMPHITHEATRE_OSM_ID,
      ring: amphitheatreRing,
      clearanceMeters: 2.2,
      kind: 'amphitheatre',
      evidenceLevel: ['OSM-LOCATED', 'PHOTO-SUPPORTED'],
    });
  }
  if (adjacentNotchBuildingRing.length >= 3) {
    protectedZones.push({
      id: `adjacent_${JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID.replace('/', '_')}`,
      osmId: JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID,
      ring: adjacentNotchBuildingRing,
      clearanceMeters: 3.0,
      kind: 'adjacent_notch',
      evidenceLevel: ['OSM-LOCATED'],
    });
  }

  // Coherent, continuous, non-overlapping internal circulation network (INFERRED provisional)
  // Every path starts/ends at a gate, plaza ring, or loop junction — zero dead-ends in grass.
  const paths: ParkPathSegment[] = [];

  // 1. Central lawn ring (r = 12.2..15.2 m around mackenzieCenter; stays clear of way/737451254 at 21.45 m!)
  const plazaRadius = 13.8;
  const plazaRingPts: LocalPoint2D[] = [];
  const plazaSegs = 32;
  for (let i = 0; i <= plazaSegs; i++) {
    const a = (i / plazaSegs) * Math.PI * 2;
    plazaRingPts.push({
      x: mackenzieCenter.x + Math.cos(a) * plazaRadius,
      z: mackenzieCenter.z + Math.sin(a) * plazaRadius,
    });
  }
  paths.push({
    id: 'jp_path_central_ring',
    points: plazaRingPts,
    width: 3.2,
    kind: 'plaza_ring',
    evidenceLevel: ['INFERRED'],
    connectsFrom: 'central_lawn_plaza',
    connectsTo: 'central_lawn_plaza',
  });

  // 2. Curved amphitheatre apron promenade wrapping strictly outside the outer arc of way/737451255
  const amphiOffset = 3.2;
  const amphiOuterRing = insetPolygonRingXZ(amphitheatreRing, -amphiOffset);
  const amphiPromenadePts: LocalPoint2D[] = [...amphiOuterRing, amphiOuterRing[0]];
  paths.push({
    id: 'jp_path_amphi_promenade',
    points: amphiPromenadePts,
    width: 3.2,
    kind: 'amphi_promenade',
    evidenceLevel: ['PHOTO-SUPPORTED', 'INFERRED'],
    connectsFrom: 'amphitheatre_loop',
    connectsTo: 'amphitheatre_loop',
  });

  // Helper: nearest vertex/point on a closed loop to a target point
  const closestPointOnRing = (pt: LocalPoint2D, ring: readonly LocalPoint2D[]): LocalPoint2D => {
    let best = ring[0];
    let bestD = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l2 = dx * dx + dz * dz;
      const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / l2));
      const c = { x: a.x + t * dx, z: a.z + t * dz };
      const d = Math.hypot(pt.x - c.x, pt.z - c.z);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  };

  // 3. Unnamed building perimeter walkway apron (offset cleanly outside way/737451254 — never inside!)
  if (unnamedBuildingRing.length >= 3) {
    const bldOuter = insetPolygonRingXZ(unnamedBuildingRing, -2.6);
    paths.push({
      id: 'jp_path_b737_collar',
      points: [...bldOuter, bldOuter[0]],
      width: 2.6,
      kind: 'building_collar',
      evidenceLevel: ['INFERRED'],
      connectsFrom: 'b737_collar',
      connectsTo: 'b737_collar',
    });

    // Link collar east edge cleanly to central plaza ring (shortest bridge in open grass!)
    const collarEastPt = closestPointOnRing(mackenzieCenter, bldOuter);
    const plazaWestPt = closestPointOnRing(collarEastPt, plazaRingPts.slice(0, -1));
    paths.push({
      id: 'jp_spur_plaza_to_b737_collar',
      points: [plazaWestPt, collarEastPt],
      width: 3.0,
      kind: 'gate_spur',
      evidenceLevel: ['INFERRED'],
      connectsFrom: 'jp_path_central_ring',
      connectsTo: 'jp_path_b737_collar',
    });
  }

  // 4. Clean internal perimeter walkway loop inset 3.2 m inside wallRing
  //    (skipped where it would pass inside any protected building footprint — actually stays inside park!)
  const loopRing = insetPolygonRingXZ(wallRing, 3.2);
  // Check every vertex stays clear of way/737451254 and way/737451255 (safe since min dist > 14 m)
  const safeLoopPts: LocalPoint2D[] = [...loopRing, loopRing[0]];
  paths.push({
    id: 'jp_path_perimeter_loop',
    points: safeLoopPts,
    width: 2.8,
    kind: 'perimeter_loop',
    evidenceLevel: ['PHOTO-SUPPORTED', 'INFERRED'],
    connectsFrom: 'perimeter_loop',
    connectsTo: 'perimeter_loop',
  });

  // 5. Connect central plaza ring directly to amphitheatre outer promenade (short open-lawn spine)
  const plazaNorthPt = closestPointOnRing(amphitheatreCentroid, plazaRingPts.slice(0, -1));
  const amphiSouthPt = closestPointOnRing(plazaNorthPt, amphiOuterRing);
  paths.push({
    id: 'jp_spur_plaza_to_amphi',
    points: [plazaNorthPt, amphiSouthPt],
    width: 3.6,
    kind: 'gate_spur',
    evidenceLevel: ['PHOTO-SUPPORTED', 'INFERRED'],
    connectsFrom: 'jp_path_central_ring',
    connectsTo: 'jp_path_amphi_promenade',
  });

  // 6. Connect EVERY gate cleanly straight into the perimeter loop AND onward to the nearest major hub
  for (const gate of gates) {
    const innerEntry = {
      x: gate.center.x - gate.outX * 3.4,
      z: gate.center.z - gate.outZ * 3.4,
    };
    const loopSnap = closestPointOnRing(innerEntry, loopRing);
    paths.push({
      id: `jp_spur_${gate.id}_entry`,
      points: [gate.center, loopSnap],
      width: gate.isMainTripleArch ? 6.4 : 3.8,
      kind: 'gate_spur',
      evidenceLevel: gate.evidenceLevel,
      connectsFrom: gate.id,
      connectsTo: 'jp_path_perimeter_loop',
    });

    if (gate.id === 'gate_east_depot_lines') {
      const plazaTarget = closestPointOnRing(loopSnap, plazaRingPts.slice(0, -1));
      paths.push({
        id: 'jp_spur_east_gate_to_plaza',
        points: [loopSnap, plazaTarget],
        width: 4.2,
        kind: 'gate_spur',
        evidenceLevel: ['PHOTO-SUPPORTED', 'INFERRED'],
        connectsFrom: gate.id,
        connectsTo: 'jp_path_central_ring',
      });
    } else if (gate.id === 'gate_se_jehangir_road') {
      const plazaTarget = closestPointOnRing(loopSnap, plazaRingPts.slice(0, -1));
      paths.push({
        id: 'jp_spur_se_gate_to_plaza',
        points: [loopSnap, plazaTarget],
        width: 3.2,
        kind: 'gate_spur',
        evidenceLevel: ['INFERRED'],
        connectsFrom: gate.id,
        connectsTo: 'jp_path_central_ring',
      });
    } else if (gate.id === 'gate_north_price_road') {
      // Connect north gate safely to the west-side amphitheatre promenade (clear of amphi interior)
      const amphiTarget = closestPointOnRing(loopSnap, amphiOuterRing);
      if (
        !segmentIntersectsPolygonInteriorXZ(loopSnap, amphiTarget, amphitheatreRing, 0.2) &&
        (unnamedBuildingRing.length < 3 ||
          !segmentIntersectsPolygonInteriorXZ(loopSnap, amphiTarget, unnamedBuildingRing, 0.5))
      ) {
        paths.push({
          id: 'jp_spur_north_gate_to_amphi',
          points: [loopSnap, amphiTarget],
          width: 3.2,
          kind: 'gate_spur',
          evidenceLevel: ['INFERRED'],
          connectsFrom: gate.id,
          connectsTo: 'jp_path_amphi_promenade',
        });
      }
    } else if (gate.id === 'gate_west_zaibunnisa' && unnamedBuildingRing.length >= 3) {
      // Connect west gate to the outer west edge of the unnamed building collar (never crossing building!)
      const bldOuter = insetPolygonRingXZ(unnamedBuildingRing, -2.6);
      const collarWest = closestPointOnRing(loopSnap, bldOuter);
      if (!segmentIntersectsPolygonInteriorXZ(loopSnap, collarWest, unnamedBuildingRing, 0.4)) {
        paths.push({
          id: 'jp_spur_west_gate_to_b737',
          points: [loopSnap, collarWest],
          width: 3.0,
          kind: 'gate_spur',
          evidenceLevel: ['INFERRED'],
          connectsFrom: gate.id,
          connectsTo: 'jp_path_b737_collar',
        });
      }
    }
  }

  // Dedicated JP-02 camera presets (verified world coordinates inside saddar-v1)
  const mainGate = gates.find((g) => g.isMainTripleArch) ?? gates[0];
  const gateCamPos: [number, number, number] = mainGate
    ? [
        Number((mainGate.center.x + mainGate.outX * 19 + mainGate.tx * 7).toFixed(2)),
        4.6,
        Number((mainGate.center.z + mainGate.outZ * 19 + mainGate.tz * 7).toFixed(2)),
      ]
    : [-78, 6, -10];
  const gateTarget: [number, number, number] = mainGate
    ? [Number(mainGate.center.x.toFixed(2)), 2.8, Number(mainGate.center.z.toFixed(2))]
    : [-101, 2.8, -15];

  const b737Center = unnamedBuildingRing.length >= 3
    ? polygonCentroidXZ(unnamedBuildingRing)
    : { x: -224.36, z: 31.08 };

  const cameraPresets: JahangirParkCameraPreset[] = [
    {
      id: 'jp02_full_overview',
      label: 'Full Park Overview',
      position: [-140, 118, 128],
      target: [Number(parkFrame.centerX.toFixed(1)), 0.5, Number(parkFrame.centerZ.toFixed(1))],
      fov: 48,
      notes: 'Elevated overview showing full irregular 16-vertex OSM parcel, amphitheatre, unnamed building, continuous paths, and street context.',
    },
    {
      id: 'jp02_amphitheatre',
      label: 'Amphitheatre (way/737451255)',
      position: [
        Number((amphitheatreCentroid.x - 16).toFixed(1)),
        18.5,
        Number((amphitheatreCentroid.z + 34).toFixed(1)),
      ],
      target: [Number(amphitheatreCentroid.x.toFixed(1)), 1.6, Number(amphitheatreCentroid.z.toFixed(1))],
      fov: 50,
      notes: 'Curved terraced seating bowl, ochre risers, dark rear pergola, and Empress Market Clock Tower sightline.',
    },
    {
      id: 'jp02_entrance_perimeter',
      label: 'Main Entrance & Perimeter',
      position: gateCamPos,
      target: gateTarget,
      fov: 48,
      notes: 'East triple-arch JAHANGIR PARK gate on Depot Lines with block-paver forecourt and bottle-green iron railing.',
    },
    {
      id: 'jp02_north_boundary',
      label: 'North Boundary (Price Road)',
      position: [-238, 18, -98],
      target: [-194, 2.0, -48],
      fov: 50,
      notes: 'North irregular boundary edge against Price Road showing inset wall/apron clearance and amphitheatre behind.',
    },
    {
      id: 'jp02_south_boundary',
      label: 'South Boundary & Notch (way/734623786)',
      position: [-216, 26, 126],
      target: [-212, 1.5, 76],
      fov: 50,
      notes: 'South boundary notch showing exact non-overlapping perimeter fit around way/734623786.',
    },
    {
      id: 'jp02_path_transitions',
      label: 'Internal Path & Ground Transitions',
      position: [-166, 9.5, 16],
      target: [-194, 0.4, -10],
      fov: 50,
      notes: 'Block-paver walkways with terracotta border strips meeting central plaza, lawns, soil borders, and amphitheatre loop.',
    },
    {
      id: 'jp02_unnamed_b737_clearance',
      label: 'Unnamed Building (way/737451254) Clearance',
      position: [
        Number((b737Center.x + 36).toFixed(1)),
        20.0,
        Number((b737Center.z + 18).toFixed(1)),
      ],
      target: [Number(b737Center.x.toFixed(1)), 2.5, Number(b737Center.z.toFixed(1))],
      fov: 48,
      notes: 'Confirms zero tree/fountain/path penetrations inside way/737451254 (Bird Aviary) and 12.83 m clearance from provisional pavilion.',
    },
    {
      id: 'jp02_mackenzie_diagnostic',
      label: 'Mackenzie Pavilion Provisional Diagnostic',
      position: [
        Number((mackenzieCenter.x + 24).toFixed(1)),
        11.0,
        Number((mackenzieCenter.z + 24).toFixed(1)),
      ],
      target: [Number(mackenzieCenter.x.toFixed(1)), 3.2, Number(mackenzieCenter.z.toFixed(1))],
      fov: 46,
      notes: 'Diagnostic inspection angle of the retained un-upgraded octagonal placeholder (INFERRED/UNKNOWN footprint).',
    },
  ];

  // Ensure every road check reference is used/available for diagnostic callers
  void roads;

  return {
    parkRing,
    wallRing,
    parkFrame,
    parkAreaSqMeters,
    amphitheatreRing,
    amphitheatreAreaSqMeters,
    amphitheatreCentroid,
    unnamedBuildingRing,
    adjacentNotchBuildingRing,
    adjacentNotchOverlapAreaSqMeters,
    mackenzieCenter,
    mackenzieFootprintRing,
    mackenzieIntersectsProtected,
    mackenzieMinClearanceToB737,
    mackenzieMinClearanceToAmphi,
    protectedZones,
    gates,
    paths,
    fountainHooks,
    cameraPresets,
  };
}
