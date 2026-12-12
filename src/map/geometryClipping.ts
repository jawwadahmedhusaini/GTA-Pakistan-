import type { GeoBoundingBoxWgs84 } from '../config/mapConfig.ts';
import type { WorldOriginWgs84 } from '../config/worldConfig.ts';
import { wgs84ToLocalWorld } from './coordinates.ts';
import type { LocalBounds2D, LocalPoint2D } from './geospatialTypes.ts';

export type { LocalBounds2D };

export interface PolylineClipResult {
  segments: LocalPoint2D[][];
  wasClipped: boolean;
  droppedCompletely: boolean;
}

export interface PolygonWithHolesClipResult {
  outerRing: LocalPoint2D[];
  innerRings?: LocalPoint2D[][];
  wasClipped: boolean;
  droppedCompletely: boolean;
  valid: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundInside(v: number, min: number, max: number): number {
  const r = Number(v.toFixed(2));
  return clamp(r, min, max);
}

export function isPointInsideBounds(
  pt: LocalPoint2D,
  bounds: LocalBounds2D,
  eps: number = 1e-4,
): boolean {
  return (
    pt.x >= bounds.minX - eps &&
    pt.x <= bounds.maxX + eps &&
    pt.z >= bounds.minZ - eps &&
    pt.z <= bounds.maxZ + eps
  );
}

export function boundsContainAllPoints(
  points: LocalPoint2D[],
  bounds: LocalBounds2D,
  eps: number = 1e-4,
): boolean {
  for (const pt of points) {
    if (!isPointInsideBounds(pt, bounds, eps)) return false;
  }
  return true;
}

export function intersectBounds(
  a: LocalBounds2D,
  b: LocalBounds2D,
): LocalBounds2D | null {
  const minX = Math.max(a.minX, b.minX);
  const maxX = Math.min(a.maxX, b.maxX);
  const minZ = Math.max(a.minZ, b.minZ);
  const maxZ = Math.min(a.maxZ, b.maxZ);
  if (minX >= maxX || minZ >= maxZ) return null;
  return { minX, maxX, minZ, maxZ };
}

/**
 * Projects a WGS84 bounding box into local metric bounds and (when overlapping)
 * intersects it with the configured playable 2 km x 2 km square [-halfW, +halfW] x [-halfD, +halfD].
 * Rounds boundaries inward to 0.01 m so clipped coordinates never leak past either envelope.
 */
export function computePlayableClipBoundsLocal(
  bboxWgs84: GeoBoundingBoxWgs84,
  originWgs84: WorldOriginWgs84,
  playableHalfWidthMeters?: number,
  playableHalfDepthMeters?: number,
): LocalBounds2D {
  const sw = wgs84ToLocalWorld(bboxWgs84.south, bboxWgs84.west, originWgs84);
  const se = wgs84ToLocalWorld(bboxWgs84.south, bboxWgs84.east, originWgs84);
  const ne = wgs84ToLocalWorld(bboxWgs84.north, bboxWgs84.east, originWgs84);
  const nw = wgs84ToLocalWorld(bboxWgs84.north, bboxWgs84.west, originWgs84);

  const bboxLocal: LocalBounds2D = {
    minX: Math.min(sw.x, nw.x),
    maxX: Math.max(se.x, ne.x),
    minZ: Math.min(nw.z, ne.z),
    maxZ: Math.max(sw.z, se.z),
  };

  let effective = bboxLocal;
  if (
    playableHalfWidthMeters !== undefined &&
    playableHalfDepthMeters !== undefined &&
    playableHalfWidthMeters > 0 &&
    playableHalfDepthMeters > 0
  ) {
    const playableRect: LocalBounds2D = {
      minX: -playableHalfWidthMeters,
      maxX: playableHalfWidthMeters,
      minZ: -playableHalfDepthMeters,
      maxZ: playableHalfDepthMeters,
    };
    const overlap = intersectBounds(bboxLocal, playableRect);
    if (overlap) {
      effective = overlap;
    }
  }

  // Round inward to 0.01 m so rounded clipped vertices remain strictly within effective bounds
  const minX = Math.ceil(effective.minX * 100 - 1e-6) / 100;
  const maxX = Math.floor(effective.maxX * 100 + 1e-6) / 100;
  const minZ = Math.ceil(effective.minZ * 100 - 1e-6) / 100;
  const maxZ = Math.floor(effective.maxZ * 100 + 1e-6) / 100;

  return {
    minX: minX < maxX ? minX : Number(effective.minX.toFixed(2)),
    maxX: minX < maxX ? maxX : Number(effective.maxX.toFixed(2)),
    minZ: minZ < maxZ ? minZ : Number(effective.minZ.toFixed(2)),
    maxZ: minZ < maxZ ? maxZ : Number(effective.maxZ.toFixed(2)),
  };
}

function clipSegmentLiangBarsky(
  a: LocalPoint2D,
  b: LocalPoint2D,
  bounds: LocalBounds2D,
): { c0: LocalPoint2D; c1: LocalPoint2D; t0: number; t1: number } | null {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let t0 = 0;
  let t1 = 1;

  const tests: Array<[number, number]> = [
    [-dx, a.x - bounds.minX],
    [dx, bounds.maxX - a.x],
    [-dz, a.z - bounds.minZ],
    [dz, bounds.maxZ - a.z],
  ];

  for (const [p, q] of tests) {
    if (Math.abs(p) < 1e-12) {
      if (q < -1e-9) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }

  if (t0 > t1) return null;

  return {
    c0: {
      x: roundInside(a.x + t0 * dx, bounds.minX, bounds.maxX),
      z: roundInside(a.z + t0 * dz, bounds.minZ, bounds.maxZ),
    },
    c1: {
      x: roundInside(a.x + t1 * dx, bounds.minX, bounds.maxX),
      z: roundInside(a.z + t1 * dz, bounds.minZ, bounds.maxZ),
    },
    t0,
    t1,
  };
}

function pushPolylineVertex(
  list: LocalPoint2D[],
  pt: LocalPoint2D,
  minDist: number = 0.02,
): void {
  const prev = list[list.length - 1];
  if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) >= minDist) {
    list.push(pt);
  }
}

function polylineLength(pts: LocalPoint2D[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  }
  return len;
}

/**
 * Clips a polyline against an axis-aligned rectangle using Liang-Barsky.
 * Disjoint runs caused by exiting and re-entering the boundary are split into
 * separate connected polyline pieces rather than connecting across the exterior.
 */
export function clipPolylineToBounds(
  points: LocalPoint2D[],
  bounds: LocalBounds2D,
  minLengthMeters: number = 0.2,
): PolylineClipResult {
  if (points.length < 2) {
    const inside = points.length === 1 && isPointInsideBounds(points[0], bounds);
    return {
      segments: [],
      wasClipped: false,
      droppedCompletely: !inside,
    };
  }

  if (boundsContainAllPoints(points, bounds, 1e-6)) {
    return {
      segments: [points.map((p) => ({ x: p.x, z: p.z }))],
      wasClipped: false,
      droppedCompletely: false,
    };
  }

  const outSegments: LocalPoint2D[][] = [];
  let current: LocalPoint2D[] = [];

  const flushCurrent = () => {
    if (current.length >= 2 && polylineLength(current) >= minLengthMeters) {
      outSegments.push(current);
    }
    current = [];
  };

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const clipped = clipSegmentLiangBarsky(a, b, bounds);
    if (!clipped) {
      flushCurrent();
      continue;
    }

    const enteredFromOutside = clipped.t0 > 1e-6;
    const exitedOutside = clipped.t1 < 1 - 1e-6;

    if (enteredFromOutside || current.length === 0) {
      flushCurrent();
      pushPolylineVertex(current, clipped.c0, 0);
    }
    pushPolylineVertex(current, clipped.c1, 0.01);

    if (exitedOutside) {
      flushCurrent();
    }
  }
  flushCurrent();

  return {
    segments: outSegments,
    wasClipped: true,
    droppedCompletely: outSegments.length === 0,
  };
}

function stripClosingPoint(ring: LocalPoint2D[]): LocalPoint2D[] {
  if (ring.length < 2) return ring.slice();
  const out: LocalPoint2D[] = [];
  for (const pt of ring) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) >= 0.01) {
      out.push({ x: pt.x, z: pt.z });
    }
  }
  if (
    out.length >= 2 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].z - out[out.length - 1].z) < 0.02
  ) {
    out.pop();
  }
  return out;
}

function clipOpenRingAgainstHalfPlane(
  ring: LocalPoint2D[],
  isInside: (p: LocalPoint2D) => boolean,
  intersect: (a: LocalPoint2D, b: LocalPoint2D) => LocalPoint2D,
): LocalPoint2D[] {
  if (ring.length === 0) return [];
  const out: LocalPoint2D[] = [];
  let prev = ring[ring.length - 1];
  let prevInside = isInside(prev);

  for (let i = 0; i < ring.length; i++) {
    const curr = ring[i];
    const currInside = isInside(curr);
    if (currInside) {
      if (!prevInside) {
        out.push(intersect(prev, curr));
      }
      out.push(curr);
    } else if (prevInside) {
      out.push(intersect(prev, curr));
    }
    prev = curr;
    prevInside = currInside;
  }

  return out;
}

function simplifyClippedRing(openRing: LocalPoint2D[], bounds: LocalBounds2D): LocalPoint2D[] {
  // Clamp & round vertices, drop near-duplicate neighbors and spike reversals
  const rounded: LocalPoint2D[] = [];
  for (const pt of openRing) {
    const p: LocalPoint2D = {
      x: roundInside(pt.x, bounds.minX, bounds.maxX),
      z: roundInside(pt.z, bounds.minZ, bounds.maxZ),
    };
    const prev = rounded[rounded.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) >= 0.02) {
      rounded.push(p);
    }
  }
  if (
    rounded.length >= 2 &&
    Math.hypot(rounded[0].x - rounded[rounded.length - 1].x, rounded[0].z - rounded[rounded.length - 1].z) < 0.02
  ) {
    rounded.pop();
  }
  if (rounded.length < 3) return [];

  // Remove exact collinear middle points to avoid degenerate zero-length clip edges
  const cleaned: LocalPoint2D[] = [];
  const n = rounded.length;
  for (let i = 0; i < n; i++) {
    const a = rounded[(i - 1 + n) % n];
    const b = rounded[i];
    const c = rounded[(i + 1) % n];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const bcx = c.x - b.x;
    const bcz = c.z - b.z;
    const cross = Math.abs(abx * bcz - abz * bcx);
    const dot = abx * bcx + abz * bcz;
    if (cross < 1e-4 && dot > 0) {
      continue;
    }
    cleaned.push(b);
  }
  if (cleaned.length < 3) return [];
  return [...cleaned, { x: cleaned[0].x, z: cleaned[0].z }];
}

function clipClosedRingSutherlandHodgman(
  ring: LocalPoint2D[],
  bounds: LocalBounds2D,
): LocalPoint2D[] {
  let open = stripClosingPoint(ring);
  if (open.length < 3) return [];

  // 1. x >= minX
  open = clipOpenRingAgainstHalfPlane(
    open,
    (p) => p.x >= bounds.minX,
    (a, b) => {
      const t = (bounds.minX - a.x) / (b.x - a.x || 1e-12);
      return { x: bounds.minX, z: a.z + t * (b.z - a.z) };
    },
  );
  // 2. x <= maxX
  open = clipOpenRingAgainstHalfPlane(
    open,
    (p) => p.x <= bounds.maxX,
    (a, b) => {
      const t = (bounds.maxX - a.x) / (b.x - a.x || 1e-12);
      return { x: bounds.maxX, z: a.z + t * (b.z - a.z) };
    },
  );
  // 3. z >= minZ
  open = clipOpenRingAgainstHalfPlane(
    open,
    (p) => p.z >= bounds.minZ,
    (a, b) => {
      const t = (bounds.minZ - a.z) / (b.z - a.z || 1e-12);
      return { x: a.x + t * (b.x - a.x), z: bounds.minZ };
    },
  );
  // 4. z <= maxZ
  open = clipOpenRingAgainstHalfPlane(
    open,
    (p) => p.z <= bounds.maxZ,
    (a, b) => {
      const t = (bounds.maxZ - a.z) / (b.z - a.z || 1e-12);
      return { x: a.x + t * (b.x - a.x), z: bounds.maxZ };
    },
  );

  return simplifyClippedRing(open, bounds);
}

function ringAreaSqMeters(ring: LocalPoint2D[]): number {
  if (ring.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    area += ring[i].x * ring[j].z - ring[j].x * ring[i].z;
  }
  return Math.abs(area) * 0.5;
}

function pointInClosedOrOpenRing(px: number, pz: number, ring: LocalPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > pz !== zj > pz &&
      px < ((xj - xi) * (pz - zi)) / (zj - zi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function ringStrictlyInsideOuter(hole: LocalPoint2D[], outer: LocalPoint2D[]): boolean {
  const openHole = stripClosingPoint(hole);
  const openOuter = stripClosingPoint(outer);
  if (openHole.length < 3 || openOuter.length < 3) return false;
  for (let i = 0; i < openHole.length; i++) {
    const a = openHole[i];
    const b = openHole[(i + 1) % openHole.length];
    if (!pointInClosedOrOpenRing(a.x, a.z, openOuter)) return false;
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;
    if (!pointInClosedOrOpenRing(midX, midZ, openOuter)) return false;
  }
  return true;
}

/**
 * Clips a polygon (and any inner courtyard holes) cleanly to `bounds` using
 * Sutherland-Hodgman polygon clipping. Inner rings crossing the clip edge are
 * clipped against a 0.05 m inset rectangle so holes never coincide with the outer boundary.
 */
export function clipPolygonWithHolesToBounds(
  outerRing: LocalPoint2D[],
  innerRings: LocalPoint2D[][] | undefined,
  bounds: LocalBounds2D,
  minAreaSqMeters: number = 1.0,
): PolygonWithHolesClipResult {
  const outerInside = boundsContainAllPoints(outerRing, bounds, 1e-6);
  const holesInside = (innerRings ?? []).every((h) =>
    boundsContainAllPoints(h, bounds, 1e-6),
  );

  if (outerInside && holesInside) {
    return {
      outerRing,
      innerRings,
      wasClipped: false,
      droppedCompletely: false,
      valid: outerRing.length >= 4 && ringAreaSqMeters(outerRing) > minAreaSqMeters,
    };
  }

  const clippedOuter = clipClosedRingSutherlandHodgman(outerRing, bounds);
  const outerArea = ringAreaSqMeters(clippedOuter);
  if (clippedOuter.length < 4 || outerArea <= minAreaSqMeters) {
    return {
      outerRing: [],
      innerRings: undefined,
      wasClipped: true,
      droppedCompletely: true,
      valid: false,
    };
  }

  let clippedInner: LocalPoint2D[][] | undefined;
  if (innerRings && innerRings.length > 0) {
    const margin = Math.min(
      0.05,
      (bounds.maxX - bounds.minX) * 0.1,
      (bounds.maxZ - bounds.minZ) * 0.1,
    );
    const holeClipBounds: LocalBounds2D = {
      minX: bounds.minX + margin,
      maxX: bounds.maxX - margin,
      minZ: bounds.minZ + margin,
      maxZ: bounds.maxZ - margin,
    };
    const preservedHoles: LocalPoint2D[][] = [];
    for (const hole of innerRings) {
      const candidate = boundsContainAllPoints(hole, holeClipBounds, 1e-6)
        ? hole
        : clipClosedRingSutherlandHodgman(hole, holeClipBounds);
      if (
        candidate.length >= 4 &&
        ringAreaSqMeters(candidate) > 0.5 &&
        ringStrictlyInsideOuter(candidate, clippedOuter)
      ) {
        preservedHoles.push(candidate);
      }
    }
    if (preservedHoles.length > 0) {
      clippedInner = preservedHoles;
    }
  }

  return {
    outerRing: clippedOuter,
    innerRings: clippedInner,
    wasClipped: true,
    droppedCompletely: false,
    valid: true,
  };
}

/**
 * Inserts exact intersection vertices wherever a polyline segment crosses a
 * spatial tile grid seam (`k * tileSizeMeters - originOffsetMeters`), guaranteeing
 * every sub-segment lies inside a single tile with seamless vertex continuity across chunks.
 */
export function subdividePolylineAtGridSeams(
  points: LocalPoint2D[],
  tileSizeMeters: number,
  originOffsetMeters: number = tileSizeMeters * 0.5,
): LocalPoint2D[] {
  if (points.length < 2 || tileSizeMeters <= 0) return points.slice();

  const out: LocalPoint2D[] = [{ x: points[0].x, z: points[0].z }];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const splits: number[] = [];

    if (Math.abs(dx) > 1e-6) {
      const kMin = Math.floor((Math.min(a.x, b.x) + originOffsetMeters) / tileSizeMeters);
      const kMax = Math.floor((Math.max(a.x, b.x) + originOffsetMeters) / tileSizeMeters);
      for (let k = kMin; k <= kMax + 1; k++) {
        const seamX = k * tileSizeMeters - originOffsetMeters;
        const t = (seamX - a.x) / dx;
        if (t > 1e-4 && t < 1 - 1e-4) {
          splits.push(t);
        }
      }
    }

    if (Math.abs(dz) > 1e-6) {
      const kMin = Math.floor((Math.min(a.z, b.z) + originOffsetMeters) / tileSizeMeters);
      const kMax = Math.floor((Math.max(a.z, b.z) + originOffsetMeters) / tileSizeMeters);
      for (let k = kMin; k <= kMax + 1; k++) {
        const seamZ = k * tileSizeMeters - originOffsetMeters;
        const t = (seamZ - a.z) / dz;
        if (t > 1e-4 && t < 1 - 1e-4) {
          splits.push(t);
        }
      }
    }

    splits.sort((t1, t2) => t1 - t2);
    let lastT = 0;
    for (const t of splits) {
      if (t - lastT <= 1e-4) continue;
      lastT = t;
      pushPolylineVertex(
        out,
        {
          x: a.x + dx * t,
          z: a.z + dz * t,
        },
        0.02,
      );
    }
    pushPolylineVertex(out, { x: b.x, z: b.z }, 0.02);
  }

  return out;
}
