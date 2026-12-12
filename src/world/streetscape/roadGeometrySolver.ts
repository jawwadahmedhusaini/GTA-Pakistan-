import type { LocalBounds2D, LocalPoint2D, ProcessedMapDataset, ProcessedRoad } from '../../map/geospatialTypes';
import { isPointInsideBounds, subdividePolylineAtGridSeams } from '../../map/geometryClipping';
import { distSqToSegmentXZ } from '../../map/spatialPicking';
import { resolveKarachiRoadSpec, type KarachiRoadSpec } from './roadSpecs';

export type StreetscapeBucketName =
  | 'arterial_asphalt'
  | 'secondary_asphalt'
  | 'local_asphalt'
  | 'brt_busway'
  | 'pedestrian_paver'
  | 'sidewalk_paver'
  | 'median_island'
  | 'kerb_stone'
  | 'kerb_painted'
  | 'markings_white'
  | 'markings_yellow';

export interface BucketGeometryBuffer {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
  clipBounds?: LocalBounds2D | null;
}

export interface StreetscapeTileData {
  tileKey: string;
  tileX: number;
  tileZ: number;
  buckets: Partial<Record<StreetscapeBucketName, BucketGeometryBuffer>>;
}

export interface StreetLightPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface BrtBollardPlacement {
  x: number;
  y: number;
  z: number;
}

export interface StreetscapeFurnitureData {
  streetLights: StreetLightPlacement[];
  brtBollards: BrtBollardPlacement[];
}

export interface StreetscapeSolveStats {
  totalRoadsProcessed: number;
  junctionCount: number;
  crosswalkCount: number;
  tileCount: number;
  triangleCount: number;
  streetLightCount: number;
  brtBollardCount: number;
}

export interface StreetscapeSolveResult {
  tiles: StreetscapeTileData[];
  furniture: StreetscapeFurnitureData;
  stats: StreetscapeSolveStats;
}

interface ResolvedRoadEntry {
  road: ProcessedRoad;
  spec: KarachiRoadSpec;
  points: LocalPoint2D[];
  cumDist: number[];
  halfWidth: number;
}

interface SpatialSegmentRef {
  roadOsmId: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  tx: number;
  tz: number;
  halfWidth: number;
  priority: number;
  isPedestrian: boolean;
}

interface JunctionAccum {
  x: number;
  z: number;
  roadIds: Set<string>;
  maxPriority: number;
  maxHalfWidth: number;
  topSurface: StreetscapeBucketName;
  topY: number;
  hasPavedRoad: boolean;
}

const TILE_SIZE_METERS = 500;
const SPATIAL_CELL_METERS = 20;

function createEmptyBuffer(clipBounds: LocalBounds2D | null = null): BucketGeometryBuffer {
  return {
    positions: [],
    normals: [],
    uvs: [],
    indices: [],
    clipBounds,
  };
}

function tileCoordFor(val: number): number {
  return Math.floor((val + TILE_SIZE_METERS * 0.5) / TILE_SIZE_METERS);
}

function getBucketBuffer(
  tilesMap: Map<string, StreetscapeTileData>,
  cx: number,
  cz: number,
  bucket: StreetscapeBucketName,
  clipBounds: LocalBounds2D | null = null,
): BucketGeometryBuffer {
  const tx = tileCoordFor(cx);
  const tz = tileCoordFor(cz);
  const tileKey = `${tx}:${tz}`;
  let tile = tilesMap.get(tileKey);
  if (!tile) {
    tile = {
      tileKey,
      tileX: tx * TILE_SIZE_METERS,
      tileZ: tz * TILE_SIZE_METERS,
      buckets: {},
    };
    tilesMap.set(tileKey, tile);
  }
  let buf = tile.buckets[bucket];
  if (!buf) {
    buf = createEmptyBuffer(clipBounds);
    tile.buckets[bucket] = buf;
  }
  return buf;
}

function clampToBounds3(
  p: [number, number, number],
  bounds?: LocalBounds2D | null,
): [number, number, number] {
  if (!bounds) return p;
  return [
    Math.max(bounds.minX, Math.min(bounds.maxX, p[0])),
    p[1],
    Math.max(bounds.minZ, Math.min(bounds.maxZ, p[2])),
  ];
}

function isNearClipEdge(pt: LocalPoint2D, bounds: LocalBounds2D, eps: number = 0.25): boolean {
  return (
    Math.abs(pt.x - bounds.minX) <= eps ||
    Math.abs(pt.x - bounds.maxX) <= eps ||
    Math.abs(pt.z - bounds.minZ) <= eps ||
    Math.abs(pt.z - bounds.maxZ) <= eps
  );
}

function pushQuad(
  buf: BucketGeometryBuffer,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  normal: [number, number, number],
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  uv3: [number, number],
): void {
  const c0 = clampToBounds3(p0, buf.clipBounds);
  const c1 = clampToBounds3(p1, buf.clipBounds);
  const c2 = clampToBounds3(p2, buf.clipBounds);
  const c3 = clampToBounds3(p3, buf.clipBounds);
  const base = buf.positions.length / 3;
  buf.positions.push(
    c0[0], c0[1], c0[2],
    c1[0], c1[1], c1[2],
    c2[0], c2[1], c2[2],
    c3[0], c3[1], c3[2],
  );
  buf.normals.push(
    normal[0], normal[1], normal[2],
    normal[0], normal[1], normal[2],
    normal[0], normal[1], normal[2],
    normal[0], normal[1], normal[2],
  );
  buf.uvs.push(
    uv0[0], uv0[1],
    uv1[0], uv1[1],
    uv2[0], uv2[1],
    uv3[0], uv3[1],
  );
  // Counter-clockwise winding viewed from +normal
  buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function pushTopQuadAutoWinding(
  buf: BucketGeometryBuffer,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  uv3: [number, number],
): void {
  const c0 = clampToBounds3(p0, buf.clipBounds);
  const c1 = clampToBounds3(p1, buf.clipBounds);
  const c2 = clampToBounds3(p2, buf.clipBounds);
  const c3 = clampToBounds3(p3, buf.clipBounds);
  // Check cross-product Y component of (c1-c0) x (c2-c0) so normal always points +Y
  const ax = c1[0] - c0[0];
  const az = c1[2] - c0[2];
  const bx = c2[0] - c0[0];
  const bz = c2[2] - c0[2];
  const crossY = az * bx - ax * bz;
  const ax2 = c2[0] - c0[0];
  const az2 = c2[2] - c0[2];
  const bx2 = c3[0] - c0[0];
  const bz2 = c3[2] - c0[2];
  const crossY2 = az2 * bx2 - ax2 * bz2;
  if (Math.abs(crossY) < 1e-5 && Math.abs(crossY2) < 1e-5) {
    return;
  }
  const signedSum = crossY + crossY2;
  if (signedSum >= 0) {
    pushQuad(buf, c0, c1, c2, c3, [0, 1, 0], uv0, uv1, uv2, uv3);
  } else {
    pushQuad(buf, c0, c3, c2, c1, [0, 1, 0], uv0, uv3, uv2, uv1);
  }
}

function pushDisc(
  buf: BucketGeometryBuffer,
  cx: number,
  y: number,
  cz: number,
  radius: number,
  segments: number = 14,
  uvScale: number = 0.16,
): void {
  const cCenter = clampToBounds3([cx, y, cz], buf.clipBounds);
  const centerIdx = buf.positions.length / 3;
  buf.positions.push(cCenter[0], cCenter[1], cCenter[2]);
  buf.normals.push(0, 1, 0);
  buf.uvs.push(cCenter[0] * uvScale, cCenter[2] * uvScale);

  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const vx = cx + Math.cos(theta) * radius;
    const vz = cz + Math.sin(theta) * radius;
    const cv = clampToBounds3([vx, y, vz], buf.clipBounds);
    buf.positions.push(cv[0], cv[1], cv[2]);
    buf.normals.push(0, 1, 0);
    buf.uvs.push(cv[0] * uvScale, cv[2] * uvScale);
  }

  for (let i = 0; i < segments; i++) {
    // Clockwise theta in XZ (cos, sin) needs center, next, current for +Y normal
    buf.indices.push(centerIdx, centerIdx + 1 + i + 1, centerIdx + 1 + i);
  }
}

function deduplicatePolyline(pts: LocalPoint2D[]): LocalPoint2D[] {
  if (pts.length === 0) return [];
  const out: LocalPoint2D[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].z - prev.z) >= 0.25) {
      out.push(pts[i]);
    }
  }
  return out;
}

function computeRightNormalsAndMiters(points: LocalPoint2D[]): {
  rightNormals: Array<{ nx: number; nz: number }>;
  miterScale: number[];
} {
  const n = points.length;
  const segDirs: Array<{ tx: number; tz: number }> = [];

  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dz = points[i + 1].z - points[i].z;
    const len = Math.hypot(dx, dz) || 1;
    segDirs.push({ tx: dx / len, tz: dz / len });
  }

  const rightNormals: Array<{ nx: number; nz: number }> = [];
  const miterScale: number[] = [];

  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const t = segDirs[0];
      // Right-hand normal to (tx, tz) in XZ (+X East, -Z North): (-tz, tx)
      rightNormals.push({ nx: -t.tz, nz: t.tx });
      miterScale.push(1);
    } else if (i === n - 1) {
      const t = segDirs[segDirs.length - 1];
      rightNormals.push({ nx: -t.tz, nz: t.tx });
      miterScale.push(1);
    } else {
      const t0 = segDirs[i - 1];
      const t1 = segDirs[i];
      const n0x = -t0.tz;
      const n0z = t0.tx;
      const n1x = -t1.tz;
      const n1z = t1.tx;

      const mx = n0x + n1x;
      const mz = n0z + n1z;
      const mLen = Math.hypot(mx, mz);
      if (mLen < 0.05) {
        rightNormals.push({ nx: n1x, nz: n1z });
        miterScale.push(1);
      } else {
        const ux = mx / mLen;
        const uz = mz / mLen;
        const dot = ux * n1x + uz * n1z;
        const scale = Math.min(1.55, 1 / Math.max(0.42, dot));
        rightNormals.push({ nx: ux, nz: uz });
        miterScale.push(scale);
      }
    }
  }

  return { rightNormals, miterScale };
}

class RoadSpatialHash {
  private readonly cells = new Map<string, SpatialSegmentRef[]>();

  public insert(seg: SpatialSegmentRef): void {
    const pad = seg.halfWidth + 4;
    const minCx = Math.floor((Math.min(seg.ax, seg.bx) - pad) / SPATIAL_CELL_METERS);
    const maxCx = Math.floor((Math.max(seg.ax, seg.bx) + pad) / SPATIAL_CELL_METERS);
    const minCz = Math.floor((Math.min(seg.az, seg.bz) - pad) / SPATIAL_CELL_METERS);
    const maxCz = Math.floor((Math.max(seg.az, seg.bz) + pad) / SPATIAL_CELL_METERS);

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = `${cx}:${cz}`;
        let list = this.cells.get(key);
        if (!list) {
          list = [];
          this.cells.set(key, list);
        }
        list.push(seg);
      }
    }
  }

  public minClearanceFromOtherRoads(
    x: number,
    z: number,
    selfOsmId: string,
    includePedestrian: boolean,
    refTx?: number,
    refTz?: number,
    outwardNx?: number,
    outwardNz?: number,
  ): { minGapMeters: number; minParallelGapMeters: number; hitCarriageway: boolean } {
    const cx = Math.floor(x / SPATIAL_CELL_METERS);
    const cz = Math.floor(z / SPATIAL_CELL_METERS);
    let minGapMeters = Infinity;
    let minParallelGapMeters = Infinity;
    let hitCarriageway = false;
    const checked = new Set<SpatialSegmentRef>();

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.cells.get(`${cx + dx}:${cz + dz}`);
        if (!list) continue;
        for (const seg of list) {
          if (seg.roadOsmId === selfOsmId || checked.has(seg)) continue;
          if (!includePedestrian && seg.isPedestrian) continue;
          checked.add(seg);
          const dist = Math.sqrt(
            distSqToSegmentXZ(x, z, seg.ax, seg.az, seg.bx, seg.bz),
          );
          const edgeGap = dist - seg.halfWidth;
          if (edgeGap < minGapMeters) {
            minGapMeters = edgeGap;
          }
          const align =
            refTx !== undefined && refTz !== undefined
              ? Math.abs(seg.tx * refTx + seg.tz * refTz)
              : 1;
          if (refTx !== undefined && refTz !== undefined) {
            if (align >= 0.65 && edgeGap < minParallelGapMeters) {
              minParallelGapMeters = edgeGap;
            }
          } else if (edgeGap < minParallelGapMeters) {
            minParallelGapMeters = edgeGap;
          }
          if (edgeGap < 0.28) {
            // If this is a T-junction leg on the opposite side of the road, never punch the near curb/median
            let isOppositeSideT = false;
            if (outwardNx !== undefined && outwardNz !== undefined && align < 0.72) {
              const segMidX = (seg.ax + seg.bx) * 0.5;
              const segMidZ = (seg.az + seg.bz) * 0.5;
              const sideDot = (segMidX - x) * outwardNx + (segMidZ - z) * outwardNz;
              if (sideDot < -1.0) {
                isOppositeSideT = true;
              }
            }
            if (!isOppositeSideT) {
              hitCarriageway = true;
            }
          }
        }
      }
    }

    return { minGapMeters, minParallelGapMeters, hitCarriageway };
  }
}

function surfaceBucketForSpec(spec: KarachiRoadSpec): StreetscapeBucketName {
  return spec.surfaceKind;
}

function emitDashedLineAlongSegment(
  buf: BucketGeometryBuffer,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  startDist: number,
  nx: number,
  nz: number,
  lateralOffset: number,
  halfLineWidth: number,
  y: number,
  dashLen: number,
  gapLen: number,
): void {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 0.2) return;
  const tx = dx / segLen;
  const tz = dz / segLen;
  const cycle = dashLen + gapLen;

  let localStart = 0;
  let safety = 0;
  while (localStart < segLen && safety < 4096) {
    safety += 1;
    const globalPos = startDist + localStart;
    const mod = ((globalPos % cycle) + cycle) % cycle;
    if (mod < dashLen) {
      const remainDash = Math.min(dashLen - mod, segLen - localStart);
      if (remainDash > 0.25) {
        const pAx = ax + tx * localStart + nx * lateralOffset;
        const pAz = az + tz * localStart + nz * lateralOffset;
        const pBx = ax + tx * (localStart + remainDash) + nx * lateralOffset;
        const pBz = az + tz * (localStart + remainDash) + nz * lateralOffset;

        pushTopQuadAutoWinding(
          buf,
          [pAx - nx * halfLineWidth, y, pAz - nz * halfLineWidth],
          [pAx + nx * halfLineWidth, y, pAz + nz * halfLineWidth],
          [pBx + nx * halfLineWidth, y, pBz + nz * halfLineWidth],
          [pBx - nx * halfLineWidth, y, pBz - nz * halfLineWidth],
          [0, 0],
          [1, 0],
          [1, remainDash / dashLen],
          [0, remainDash / dashLen],
        );
      }
      localStart += Math.max(0.1, remainDash + gapLen);
    } else {
      localStart += Math.max(0.1, cycle - mod);
    }
  }
}

function emitSolidLineAlongSegment(
  buf: BucketGeometryBuffer,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  nx: number,
  nz: number,
  lateralOffset: number,
  halfLineWidth: number,
  y: number,
): void {
  const segLen = Math.hypot(bx - ax, bz - az);
  if (segLen < 0.2) return;
  const pAx = ax + nx * lateralOffset;
  const pAz = az + nz * lateralOffset;
  const pBx = bx + nx * lateralOffset;
  const pBz = bz + nz * lateralOffset;

  pushTopQuadAutoWinding(
    buf,
    [pAx - nx * halfLineWidth, y, pAz - nz * halfLineWidth],
    [pAx + nx * halfLineWidth, y, pAz + nz * halfLineWidth],
    [pBx + nx * halfLineWidth, y, pBz + nz * halfLineWidth],
    [pBx - nx * halfLineWidth, y, pBz - nz * halfLineWidth],
    [0, 0],
    [1, 0],
    [1, segLen * 0.25],
    [0, segLen * 0.25],
  );
}

function emitOneWayDirectionChevron(
  buf: BucketGeometryBuffer,
  cx: number,
  cz: number,
  tx: number,
  tz: number,
  nx: number,
  nz: number,
  y: number,
): void {
  // Subtle Karachi street arrow stem + V head pointing in direction (tx, tz)
  const stemHalfW = 0.09;
  const stemLen = 1.6;
  const sx = cx - tx * (stemLen * 0.5);
  const sz = cz - tz * (stemLen * 0.5);
  const ex = cx + tx * (stemLen * 0.5);
  const ez = cz + tz * (stemLen * 0.5);

  pushTopQuadAutoWinding(
    buf,
    [sx - nx * stemHalfW, y, sz - nz * stemHalfW],
    [sx + nx * stemHalfW, y, sz + nz * stemHalfW],
    [ex + nx * stemHalfW, y, ez + nz * stemHalfW],
    [ex - nx * stemHalfW, y, ez - nz * stemHalfW],
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  );

  // Tip triangle built as narrow quad tip for uniformity
  const tipX = cx + tx * 1.45;
  const tipZ = cz + tz * 1.45;
  const wingBaseX = cx + tx * 0.45;
  const wingBaseZ = cz + tz * 0.45;
  const wingHalfW = 0.42;
  pushTopQuadAutoWinding(
    buf,
    [wingBaseX - nx * wingHalfW, y, wingBaseZ - nz * wingHalfW],
    [wingBaseX + nx * wingHalfW, y, wingBaseZ + nz * wingHalfW],
    [tipX + nx * 0.02, y, tipZ + nz * 0.02],
    [tipX - nx * 0.02, y, tipZ - nz * 0.02],
    [0, 0],
    [1, 0],
    [0.55, 1],
    [0.45, 1],
  );
}

/**
 * Pure TypeScript Stage 3A geometry solver.
 * Converts real Karachi Saddar OSM road centerlines into layered carriageway ribbons,
 * circular junction fillets, intersection-trimmed sidewalks & kerbs, paired boulevard medians,
 * directional lane markings, and zebra crosswalks grouped into 500m tiles.
 */
export function solveKarachiStreetscape(
  dataset: ProcessedMapDataset,
): StreetscapeSolveResult {
  const playableBounds = dataset.metadata.playableBoundsLocal ?? null;
  const tilesMap = new Map<string, StreetscapeTileData>();
  const resolvedRoads: ResolvedRoadEntry[] = [];
  const spatialHash = new RoadSpatialHash();
  const junctionMap = new Map<string, JunctionAccum>();

  for (const road of dataset.roads) {
    if (!road.geometryValid || road.pointsLocal.length < 2) continue;
    const deduped = deduplicatePolyline(road.pointsLocal);
    const pts = subdividePolylineAtGridSeams(
      deduped,
      TILE_SIZE_METERS,
      TILE_SIZE_METERS * 0.5,
    );
    if (pts.length < 2) continue;

    const spec = resolveKarachiRoadSpec(road);
    const halfWidth = spec.carriagewayWidthMeters * 0.5;
    const cumDist: number[] = [0];
    for (let i = 1; i < pts.length; i++) {
      cumDist.push(
        cumDist[i - 1] +
          Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z),
      );
    }

    resolvedRoads.push({ road, spec, points: pts, cumDist, halfWidth });

    // Index every segment for fast sidewalk/intersection trimming
    for (let i = 1; i < pts.length; i++) {
      const sdx = pts[i].x - pts[i - 1].x;
      const sdz = pts[i].z - pts[i - 1].z;
      const slen = Math.hypot(sdx, sdz) || 1;
      spatialHash.insert({
        roadOsmId: road.osmId,
        ax: pts[i - 1].x,
        az: pts[i - 1].z,
        bx: pts[i].x,
        bz: pts[i].z,
        tx: sdx / slen,
        tz: sdz / slen,
        halfWidth,
        priority: spec.layerPriority,
        isPedestrian: spec.isPedestrian,
      });
    }

    // Track intersections across ALL vertices (detects T-junctions & 4-way mid-block crossings)
    const surfBucket = surfaceBucketForSpec(spec);
    for (const pt of pts) {
      const jKey = `${Math.round(pt.x * 2)}:${Math.round(pt.z * 2)}`;
      const existing = junctionMap.get(jKey);
      if (!existing) {
        junctionMap.set(jKey, {
          x: pt.x,
          z: pt.z,
          roadIds: new Set([road.osmId]),
          maxPriority: spec.layerPriority,
          maxHalfWidth: halfWidth,
          topSurface: surfBucket,
          topY: spec.asphaltY,
          hasPavedRoad: !spec.isPedestrian,
        });
      } else {
        existing.roadIds.add(road.osmId);
        existing.hasPavedRoad = existing.hasPavedRoad || !spec.isPedestrian;
        if (
          spec.layerPriority > existing.maxPriority ||
          (spec.layerPriority === existing.maxPriority && halfWidth > existing.maxHalfWidth)
        ) {
          existing.maxPriority = spec.layerPriority;
          existing.maxHalfWidth = halfWidth;
          existing.topSurface = surfBucket;
          existing.topY = spec.asphaltY;
        }
      }
    }
  }

  // Sort low-priority roads first so higher-priority arterial vertices layer cleanly
  resolvedRoads.sort((a, b) => a.spec.layerPriority - b.spec.layerPriority);

  let crosswalkCount = 0;

  // 1. Emit carriageway ribbons, road markings, and crosswalks
  for (const entry of resolvedRoads) {
    const { road, spec, points, cumDist, halfWidth } = entry;
    const { rightNormals, miterScale } = computeRightNormalsAndMiters(points);
    const surfBucket = surfaceBucketForSpec(spec);
    const midPt = points[Math.floor(points.length * 0.5)];
    const roadTileBuf = getBucketBuffer(tilesMap, midPt.x, midPt.z, surfBucket, playableBounds);

    // Build continuous mitered carriageway ribbon
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const na = rightNormals[i];
      const nb = rightNormals[i + 1];
      const offA = halfWidth * miterScale[i];
      const offB = halfWidth * miterScale[i + 1];

      const segMidX = (a.x + b.x) * 0.5;
      const segMidZ = (a.z + b.z) * 0.5;
      const segBuf = getBucketBuffer(tilesMap, segMidX, segMidZ, surfBucket, playableBounds);

      // World-space XZ UVs match circular junction discs seamlessly (zero rotation seam at intersections)
      const roadUvScale = 0.22;
      const p00: [number, number, number] = [a.x - na.nx * offA, spec.asphaltY, a.z - na.nz * offA];
      const p01: [number, number, number] = [a.x + na.nx * offA, spec.asphaltY, a.z + na.nz * offA];
      const p11: [number, number, number] = [b.x + nb.nx * offB, spec.asphaltY, b.z + nb.nz * offB];
      const p10: [number, number, number] = [b.x - nb.nx * offB, spec.asphaltY, b.z - nb.nz * offB];

      pushTopQuadAutoWinding(
        segBuf,
        p00,
        p01,
        p11,
        p10,
        [p00[0] * roadUvScale, p00[2] * roadUvScale],
        [p01[0] * roadUvScale, p01[2] * roadUvScale],
        [p11[0] * roadUvScale, p11[2] * roadUvScale],
        [p10[0] * roadUvScale, p10[2] * roadUvScale],
      );

      // Subtle painted markings along each straight segment
      if (spec.markingKind !== 'none') {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen >= 1.5) {
          const tx = dx / segLen;
          const tz = dz / segLen;
          const segNx = -tz;
          const segNz = tx;
          const markY = spec.asphaltY + 0.011;
          const whiteBuf = getBucketBuffer(tilesMap, segMidX, segMidZ, 'markings_white', playableBounds);
          const yellowBuf = getBucketBuffer(tilesMap, segMidX, segMidZ, 'markings_yellow', playableBounds);

          if (spec.markingKind === 'brt_transit') {
            const edgeOffset = Math.max(0.5, halfWidth - 0.18);
            emitSolidLineAlongSegment(
              yellowBuf, a.x, a.z, b.x, b.z, segNx, segNz, -edgeOffset, 0.08, markY,
            );
            emitSolidLineAlongSegment(
              yellowBuf, a.x, a.z, b.x, b.z, segNx, segNz, edgeOffset, 0.08, markY,
            );
          } else if (spec.markingKind === 'arterial_oneway') {
            // Crisp shoulder edge lines
            const edgeOffset = Math.max(0.6, halfWidth - 0.18);
            emitSolidLineAlongSegment(
              whiteBuf, a.x, a.z, b.x, b.z, segNx, segNz, -edgeOffset, 0.055, markY,
            );
            emitSolidLineAlongSegment(
              whiteBuf, a.x, a.z, b.x, b.z, segNx, segNz, edgeOffset, 0.055, markY,
            );

            // Dashed dividers between same-direction lanes
            if (spec.laneCount >= 2) {
              const laneStep = (spec.carriagewayWidthMeters - 0.4) / spec.laneCount;
              for (let l = 1; l < spec.laneCount; l++) {
                const offset = -halfWidth + 0.2 + l * laneStep;
                emitDashedLineAlongSegment(
                  whiteBuf,
                  a.x,
                  a.z,
                  b.x,
                  b.z,
                  cumDist[i],
                  segNx,
                  segNz,
                  offset,
                  0.06,
                  markY,
                  2.8,
                  5.2,
                );
              }
            }

            // Directional one-way road arrows every ~72m across active arterial lanes
            if (segLen >= 22) {
              const slotA = Math.floor(cumDist[i] / 72);
              const slotB = Math.floor(cumDist[i + 1] / 72);
              if (slotB > slotA) {
                const targetDist = (slotA + 1) * 72 - cumDist[i];
                if (targetDist > 4 && targetDist < segLen - 4) {
                  const axPt = a.x + tx * targetDist;
                  const azPt = a.z + tz * targetDist;
                  const laneOffsets =
                    spec.laneCount >= 3
                      ? [-halfWidth * 0.56, 0, halfWidth * 0.56]
                      : spec.laneCount === 2
                        ? [-halfWidth * 0.44, halfWidth * 0.44]
                        : [0];
                  for (const laneCenterOffset of laneOffsets) {
                    emitOneWayDirectionChevron(
                      whiteBuf,
                      axPt + segNx * laneCenterOffset,
                      azPt + segNz * laneCenterOffset,
                      tx,
                      tz,
                      segNx,
                      segNz,
                      markY,
                    );
                  }
                }
              }
            }
          } else if (spec.markingKind === 'arterial_twoway') {
            const edgeOffset = Math.max(0.6, halfWidth - 0.18);
            emitSolidLineAlongSegment(
              whiteBuf, a.x, a.z, b.x, b.z, segNx, segNz, -edgeOffset, 0.055, markY,
            );
            emitSolidLineAlongSegment(
              whiteBuf, a.x, a.z, b.x, b.z, segNx, segNz, edgeOffset, 0.055, markY,
            );
            // Double yellow Karachi center divider
            emitSolidLineAlongSegment(
              yellowBuf, a.x, a.z, b.x, b.z, segNx, segNz, -0.14, 0.055, markY,
            );
            emitSolidLineAlongSegment(
              yellowBuf, a.x, a.z, b.x, b.z, segNx, segNz, 0.14, 0.055, markY,
            );
          } else if (spec.markingKind === 'secondary_dashed') {
            emitDashedLineAlongSegment(
              whiteBuf,
              a.x,
              a.z,
              b.x,
              b.z,
              cumDist[i],
              segNx,
              segNz,
              0,
              0.055,
              markY,
              2.4,
              4.8,
            );
          }
        }
      }

      // 2. Intersection-trimmed Sidewalks, Raised Kerbs & Dual-Carriageway Central Medians
      const needsEdgeDetail =
        spec.sidewalkWidthMeters > 0 || spec.isBrt || spec.layerPriority >= 4;
      if (needsEdgeDetail) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen >= 0.6) {
          // Identify real junctions (2+ distinct roads) at segment endpoints for painted approach kerbs & finer cutting
          const jKeyA = `${Math.round(a.x * 2)}:${Math.round(a.z * 2)}`;
          const jKeyB = `${Math.round(b.x * 2)}:${Math.round(b.z * 2)}`;
          const jA = junctionMap.get(jKeyA);
          const jB = junctionMap.get(jKeyB);
          const aIsJunction = Boolean(jA && jA.roadIds.size >= 2);
          const bIsJunction = Boolean(jB && jB.roadIds.size >= 2);
          const stepMeters = aIsJunction || bIsJunction || segLen <= 28 ? 1.5 : 3.2;
          const steps = Math.max(1, Math.ceil(segLen / stepMeters));
          const tx = dx / segLen;
          const tz = dz / segLen;
          const segNx = -tz;
          const segNz = tx;

          const lerpNormalOffset = (t: number, distFromCenter: number): { ox: number; oz: number } => {
            const nx = na.nx * (1 - t) + nb.nx * t;
            const nz = na.nz * (1 - t) + nb.nz * t;
            const scale = miterScale[i] * (1 - t) + miterScale[i + 1] * t;
            const len = Math.hypot(nx, nz) || 1;
            return {
              ox: (nx / len) * distFromCenter * scale,
              oz: (nz / len) * distFromCenter * scale,
            };
          };

          for (let s = 0; s < steps; s++) {
            const t0 = s / steps;
            const t1 = (s + 1) / steps;
            const p0x = a.x + dx * t0;
            const p0z = a.z + dz * t0;
            const p1x = a.x + dx * t1;
            const p1z = a.z + dz * t1;
            const subLen = segLen / steps;
            const subMidX = (p0x + p1x) * 0.5;
            const subMidZ = (p0z + p1z) * 0.5;
            const distFromA = ((t0 + t1) * 0.5) * segLen;
            const distFromB = segLen - distFromA;
            const nearJunction =
              (aIsJunction && distFromA <= 14) ||
              (bIsJunction && distFromB <= 14);

            for (const side of [-1, 1] as const) {
              const kerbProbeX = subMidX + segNx * side * (halfWidth + spec.kerbWidthMeters * 0.5);
              const kerbProbeZ = subMidZ + segNz * side * (halfWidth + spec.kerbWidthMeters * 0.5);
              const clearance = spatialHash.minClearanceFromOtherRoads(
                kerbProbeX,
                kerbProbeZ,
                road.osmId,
                false,
                tx,
                tz,
                segNx * side,
                segNz * side,
              );

              if (clearance.hitCarriageway) {
                // Inside another road's junction mouth or overlap -> open cleanly!
                continue;
              }

              // Evaluate parallel-road clearance at both p0 and p1 for smooth median tapering (ignoring cross-street endpoints)
              const probe0X = p0x + segNx * side * (halfWidth + spec.kerbWidthMeters * 0.5);
              const probe0Z = p0z + segNz * side * (halfWidth + spec.kerbWidthMeters * 0.5);
              const probe1X = p1x + segNx * side * (halfWidth + spec.kerbWidthMeters * 0.5);
              const probe1Z = p1z + segNz * side * (halfWidth + spec.kerbWidthMeters * 0.5);
              const clr0 = spatialHash.minClearanceFromOtherRoads(probe0X, probe0Z, road.osmId, false, tx, tz);
              const clr1 = spatialHash.minClearanceFromOtherRoads(probe1X, probe1Z, road.osmId, false, tx, tz);

              const gapMid = Number.isFinite(clearance.minParallelGapMeters)
                ? clearance.minParallelGapMeters + spec.kerbWidthMeters * 0.5
                : Infinity;
              const gap0 = Number.isFinite(clr0.minParallelGapMeters)
                ? clr0.minParallelGapMeters + spec.kerbWidthMeters * 0.5
                : Infinity;
              const gap1 = Number.isFinite(clr1.minParallelGapMeters)
                ? clr1.minParallelGapMeters + spec.kerbWidthMeters * 0.5
                : Infinity;

              const isDualMedianEdge = gapMid > 0.35 && gapMid < 4.2;

              const kerbBucket: StreetscapeBucketName =
                spec.hasPaintedJunctionKerb && (nearJunction || isDualMedianEdge)
                  ? 'kerb_painted'
                  : 'kerb_stone';

              const kerbBuf = getBucketBuffer(tilesMap, subMidX, subMidZ, kerbBucket, playableBounds);
              const kerbInnerOff = halfWidth;
              const kerbOuterOff = halfWidth + spec.kerbWidthMeters;
              const kerbTopY = spec.asphaltY + spec.kerbHeightMeters;
              const kerbBaseY = spec.asphaltY - 0.01;
              const vKerb0 = (cumDist[i] + t0 * segLen) / 2.2;
              const vKerb1 = (cumDist[i] + t1 * segLen) / 2.2;

              const kInOff0 = lerpNormalOffset(t0, kerbInnerOff * side);
              const kOutOff0 = lerpNormalOffset(t0, kerbOuterOff * side);
              const kInOff1 = lerpNormalOffset(t1, kerbInnerOff * side);
              const kOutOff1 = lerpNormalOffset(t1, kerbOuterOff * side);

              const kIn0: [number, number, number] = [
                p0x + kInOff0.ox,
                kerbTopY,
                p0z + kInOff0.oz,
              ];
              const kOut0: [number, number, number] = [
                p0x + kOutOff0.ox,
                kerbTopY,
                p0z + kOutOff0.oz,
              ];
              const kOut1: [number, number, number] = [
                p1x + kOutOff1.ox,
                kerbTopY,
                p1z + kOutOff1.oz,
              ];
              const kIn1: [number, number, number] = [
                p1x + kInOff1.ox,
                kerbTopY,
                p1z + kInOff1.oz,
              ];

              // Kerb top surface
              pushTopQuadAutoWinding(
                kerbBuf,
                kIn0,
                kOut0,
                kOut1,
                kIn1,
                [0, vKerb0],
                [1, vKerb0],
                [1, vKerb1],
                [0, vKerb1],
              );

              // Vertical kerb riser facing road center (-side normal)
              const riserNx = -segNx * side;
              const riserNz = -segNz * side;
              const kBot0: [number, number, number] = [kIn0[0], kerbBaseY, kIn0[2]];
              const kBot1: [number, number, number] = [kIn1[0], kerbBaseY, kIn1[2]];
              if (side === 1) {
                pushQuad(
                  kerbBuf,
                  kBot0,
                  kIn0,
                  kIn1,
                  kBot1,
                  [riserNx, 0, riserNz],
                  [0, vKerb0],
                  [1, vKerb0],
                  [1, vKerb1],
                  [0, vKerb1],
                );
              } else {
                pushQuad(
                  kerbBuf,
                  kBot1,
                  kIn1,
                  kIn0,
                  kBot0,
                  [riserNx, 0, riserNz],
                  [0, vKerb1],
                  [1, vKerb1],
                  [1, vKerb0],
                  [0, vKerb0],
                );
              }

              // Close open kerb ends at segment/junction cut boundaries so kerbs read solid
              if (s === 0 || s === steps - 1) {
                const capIn = s === 0 ? kIn0 : kIn1;
                const capOut = s === 0 ? kOut0 : kOut1;
                const capNx = s === 0 ? -tx : tx;
                const capNz = s === 0 ? -tz : tz;
                const capBotIn: [number, number, number] = [capIn[0], kerbBaseY, capIn[2]];
                const capBotOut: [number, number, number] = [capOut[0], kerbBaseY, capOut[2]];
                if ((s === 0 && side === 1) || (s === steps - 1 && side === -1)) {
                  pushQuad(
                    kerbBuf,
                    capBotOut,
                    capOut,
                    capIn,
                    capBotIn,
                    [capNx, 0, capNz],
                    [0, 0],
                    [0, 1],
                    [1, 1],
                    [1, 0],
                  );
                } else {
                  pushQuad(
                    kerbBuf,
                    capBotIn,
                    capIn,
                    capOut,
                    capBotOut,
                    [capNx, 0, capNz],
                    [0, 0],
                    [0, 1],
                    [1, 1],
                    [1, 0],
                  );
                }
              }

              // Smoothly tapered raised sidewalk paver OR central median cap between paired dual carriageways
              if (spec.sidewalkWidthMeters > 0.25 || isDualMedianEdge) {
                const computeSpanAtGap = (gap: number): number => {
                  if (!Number.isFinite(gap)) return spec.sidewalkWidthMeters;
                  const cap = Math.max(0, gap * 0.51 - spec.kerbWidthMeters);
                  return isDualMedianEdge
                    ? Math.min(2.15, cap)
                    : Math.min(spec.sidewalkWidthMeters, cap);
                };

                const span0 = computeSpanAtGap(gap0);
                const span1 = computeSpanAtGap(gap1);

                if (Math.max(span0, span1) >= 0.14 && subLen > 0.2) {
                  const swBucket: StreetscapeBucketName = isDualMedianEdge
                    ? 'median_island'
                    : 'sidewalk_paver';
                  const swBuf = getBucketBuffer(
                    tilesMap,
                    subMidX,
                    subMidZ,
                    swBucket,
                    playableBounds,
                  );
                  const swInner = kerbOuterOff - 0.02;
                  const swOuter0 = kerbOuterOff + Math.max(0.04, span0);
                  const swOuter1 = kerbOuterOff + Math.max(0.04, span1);
                  const swY = kerbTopY - 0.008;
                  const uvScale = isDualMedianEdge ? 0.52 : 0.45;

                  const sInOff0 = lerpNormalOffset(t0, swInner * side);
                  const sOutOff0 = lerpNormalOffset(t0, swOuter0 * side);
                  const sInOff1 = lerpNormalOffset(t1, swInner * side);
                  const sOutOff1 = lerpNormalOffset(t1, swOuter1 * side);

                  const sIn0: [number, number, number] = [
                    p0x + sInOff0.ox,
                    swY,
                    p0z + sInOff0.oz,
                  ];
                  const sOut0: [number, number, number] = [
                    p0x + sOutOff0.ox,
                    swY,
                    p0z + sOutOff0.oz,
                  ];
                  const sOut1: [number, number, number] = [
                    p1x + sOutOff1.ox,
                    swY,
                    p1z + sOutOff1.oz,
                  ];
                  const sIn1: [number, number, number] = [
                    p1x + sInOff1.ox,
                    swY,
                    p1z + sInOff1.oz,
                  ];

                  pushTopQuadAutoWinding(
                    swBuf,
                    sIn0,
                    sOut0,
                    sOut1,
                    sIn1,
                    [sIn0[0] * uvScale, sIn0[2] * uvScale],
                    [sOut0[0] * uvScale, sOut0[2] * uvScale],
                    [sOut1[0] * uvScale, sOut1[2] * uvScale],
                    [sIn1[0] * uvScale, sIn1[2] * uvScale],
                  );

                  // Grounded outer sidewalk skirt down to earth plane (only on outer edges, not central medians)
                  if (!isDualMedianEdge) {
                    const sBot0: [number, number, number] = [sOut0[0], -0.01, sOut0[2]];
                    const sBot1: [number, number, number] = [sOut1[0], -0.01, sOut1[2]];
                    const outNx = segNx * side;
                    const outNz = segNz * side;
                    if (side === 1) {
                      pushQuad(
                        swBuf,
                        sOut0,
                        sBot0,
                        sBot1,
                        sOut1,
                        [outNx, 0, outNz],
                        [0, vKerb0],
                        [0.2, vKerb0],
                        [0.2, vKerb1],
                        [0, vKerb1],
                      );
                    } else {
                      pushQuad(
                        swBuf,
                        sOut1,
                        sBot1,
                        sBot0,
                        sOut0,
                        [outNx, 0, outNz],
                        [0, vKerb1],
                        [0.2, vKerb1],
                        [0.2, vKerb0],
                        [0, vKerb0],
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    // Emit zebra crosswalks + stop bars near arterial/secondary junction endpoints (walking along polyline for curved/short legs)
    if (spec.layerPriority >= 5 && !spec.isBrt && !spec.isPedestrian) {
      const totalRoadLen = cumDist[cumDist.length - 1];
      for (const isStart of [true, false] as const) {
        const pt = isStart ? points[0] : points[points.length - 1];
        if (playableBounds && isNearClipEdge(pt, playableBounds, 0.35)) continue;
        const jKey = `${Math.round(pt.x * 2)}:${Math.round(pt.z * 2)}`;
        const junc = junctionMap.get(jKey);
        if (!junc || junc.roadIds.size < 2) continue;

        const targetSetback = junc.maxHalfWidth + 3.2;
        if (totalRoadLen < targetSetback + 5) continue;

        const sampleDist = isStart ? targetSetback : totalRoadLen - targetSetback;
        let segIdx = 0;
        for (let k = 0; k < cumDist.length - 1; k++) {
          if (sampleDist >= cumDist[k] && sampleDist <= cumDist[k + 1]) {
            segIdx = k;
            break;
          }
        }
        const sa = points[segIdx];
        const sb = points[segIdx + 1];
        const segLen = Math.hypot(sb.x - sa.x, sb.z - sa.z);
        if (segLen < 0.5) continue;

        const dirSign = isStart ? 1 : -1;
        const tx = ((sb.x - sa.x) / segLen) * dirSign;
        const tz = ((sb.z - sa.z) / segLen) * dirSign;
        const nx = -tz;
        const nz = tx;

        const localT = (sampleDist - cumDist[segIdx]) / segLen;
        const cx = sa.x + (sb.x - sa.x) * localT;
        const cz = sa.z + (sb.z - sa.z) * localT;
        if (playableBounds && !isPointInsideBounds({ x: cx, z: cz }, playableBounds, -1.5)) continue;

        const check = spatialHash.minClearanceFromOtherRoads(
          cx,
          cz,
          road.osmId,
          false,
        );
        if (check.hitCarriageway) continue;

        const markY = spec.asphaltY + 0.013;
        const whiteBuf = getBucketBuffer(tilesMap, cx, cz, 'markings_white', playableBounds);
        const zebraSpan = Math.max(2.2, spec.carriagewayWidthMeters - 1.0);
        const stripePitch = 1.0;
        const stripeCount = Math.max(3, Math.floor(zebraSpan / stripePitch));
        const halfStripLen = 1.15;
        const halfBarWidth = 0.24;
        const startOffset = -((stripeCount - 1) * stripePitch) * 0.5;

        for (let k = 0; k < stripeCount; k++) {
          const lat = startOffset + k * stripePitch;
          const bx = cx + nx * lat;
          const bz = cz + nz * lat;
          pushTopQuadAutoWinding(
            whiteBuf,
            [bx - tx * halfStripLen - nx * halfBarWidth, markY, bz - tz * halfStripLen - nz * halfBarWidth],
            [bx - tx * halfStripLen + nx * halfBarWidth, markY, bz - tz * halfStripLen + nz * halfBarWidth],
            [bx + tx * halfStripLen + nx * halfBarWidth, markY, bz + tz * halfStripLen + nz * halfBarWidth],
            [bx + tx * halfStripLen - nx * halfBarWidth, markY, bz + tz * halfStripLen - nz * halfBarWidth],
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          );
        }

        // Crisp white stop bar slightly behind the crosswalk
        const stopDist = 1.85;
        const stopCx = cx + tx * stopDist;
        const stopCz = cz + tz * stopDist;
        const stopHalfSpan = Math.max(1.2, halfWidth - 0.35);
        const stopHalfDepth = 0.17;
        pushTopQuadAutoWinding(
          whiteBuf,
          [stopCx - tx * stopHalfDepth - nx * stopHalfSpan, markY, stopCz - tz * stopHalfDepth - nz * stopHalfSpan],
          [stopCx - tx * stopHalfDepth + nx * stopHalfSpan, markY, stopCz - tz * stopHalfDepth + nz * stopHalfSpan],
          [stopCx + tx * stopHalfDepth + nx * stopHalfSpan, markY, stopCz + tz * stopHalfDepth + nz * stopHalfSpan],
          [stopCx + tx * stopHalfDepth - nx * stopHalfSpan, markY, stopCz + tz * stopHalfDepth - nz * stopHalfSpan],
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        );

        crosswalkCount += 1;
      }
    }

    void roadTileBuf;
  }

  // 3. Emit smooth circular intersection asphalt discs at junctions (world-UV aligned + 5mm height step to eliminate z-fighting seams)
  let junctionCount = 0;
  for (const junc of junctionMap.values()) {
    if (junc.roadIds.size < 2) continue;
    junctionCount += 1;
    const jBuf = getBucketBuffer(tilesMap, junc.x, junc.z, junc.topSurface, playableBounds);
    pushDisc(
      jBuf,
      junc.x,
      junc.topY + 0.005,
      junc.z,
      junc.maxHalfWidth * 1.04,
      16,
      0.22,
    );
  }

  // 4. Emit collision-checked arterial streetlights and Green Line BRT bollards
  const streetLights: StreetLightPlacement[] = [];
  const brtBollards: BrtBollardPlacement[] = [];
  const lightSpacingMeters = 42;
  const brtBollardSpacingMeters = 9.0;

  for (const entry of resolvedRoads) {
    const { road, spec, points, cumDist, halfWidth } = entry;
    const isLightCorridor =
      !spec.isBrt &&
      !spec.isPedestrian &&
      spec.layerPriority >= 6 &&
      !spec.highwayClass.endsWith('_link');

    if (isLightCorridor && spec.sidewalkWidthMeters >= 1.5) {
      let nextLightDist = 14;
      for (let i = 0; i < points.length - 1; i++) {
        const segStart = cumDist[i];
        const segEnd = cumDist[i + 1];
        const segLen = segEnd - segStart;
        if (segLen < 1) continue;
        const a = points[i];
        const b = points[i + 1];
        const tx = (b.x - a.x) / segLen;
        const tz = (b.z - a.z) / segLen;
        const nx = -tz;
        const nz = tx;

        while (nextLightDist <= segEnd - 6) {
          if (nextLightDist >= segStart + 6) {
            const localT = (nextLightDist - segStart) / segLen;
            const cx = a.x + (b.x - a.x) * localT;
            const cz = a.z + (b.z - a.z) * localT;
            const side: 1 | -1 = Math.floor(nextLightDist / lightSpacingMeters) % 2 === 0 ? 1 : -1;
            const latOffset = (halfWidth + spec.kerbWidthMeters + 0.45) * side;
            const lx = cx + nx * latOffset;
            const lz = cz + nz * latOffset;
            if (playableBounds && !isPointInsideBounds({ x: lx, z: lz }, playableBounds, -0.35)) {
              nextLightDist += lightSpacingMeters;
              continue;
            }

            const clr = spatialHash.minClearanceFromOtherRoads(
              lx,
              lz,
              road.osmId,
              true,
              tx,
              tz,
              nx * side,
              nz * side,
            );
            const tooCloseToExisting = streetLights.some(
              (existing) => Math.hypot(existing.x - lx, existing.z - lz) < 18,
            );
            if (!clr.hitCarriageway && clr.minGapMeters >= 2.1 && !tooCloseToExisting) {
              // Arm points inward toward road center (-nx * side, -nz * side)
              const yaw = Math.atan2(-nx * side, -nz * side);
              streetLights.push({
                x: lx,
                y: spec.sidewalkY,
                z: lz,
                yaw,
              });
            }
          }
          nextLightDist += lightSpacingMeters;
        }
      }
    }

    if (spec.isBrt) {
      let nextBollardDist = 5;
      for (let i = 0; i < points.length - 1; i++) {
        const segStart = cumDist[i];
        const segEnd = cumDist[i + 1];
        const segLen = segEnd - segStart;
        if (segLen < 1) continue;
        const a = points[i];
        const b = points[i + 1];
        const tx = (b.x - a.x) / segLen;
        const tz = (b.z - a.z) / segLen;
        const nx = -tz;
        const nz = tx;

        while (nextBollardDist <= segEnd - 4) {
          if (nextBollardDist >= segStart + 4) {
            const localT = (nextBollardDist - segStart) / segLen;
            const cx = a.x + (b.x - a.x) * localT;
            const cz = a.z + (b.z - a.z) * localT;
            for (const side of [-1, 1] as const) {
              const bx = cx + nx * side * (halfWidth + spec.kerbWidthMeters * 0.5);
              const bz = cz + nz * side * (halfWidth + spec.kerbWidthMeters * 0.5);
              if (playableBounds && !isPointInsideBounds({ x: bx, z: bz }, playableBounds, -0.25)) {
                continue;
              }
              const clr = spatialHash.minClearanceFromOtherRoads(bx, bz, road.osmId, false);
              if (!clr.hitCarriageway && clr.minGapMeters >= 0.45) {
                brtBollards.push({
                  x: bx,
                  y: spec.asphaltY + spec.kerbHeightMeters,
                  z: bz,
                });
              }
            }
          }
          nextBollardDist += brtBollardSpacingMeters;
        }
      }
    }
  }

  let triangleCount = 0;
  const tiles = Array.from(tilesMap.values());
  for (const tile of tiles) {
    for (const buf of Object.values(tile.buckets)) {
      if (buf) {
        triangleCount += buf.indices.length / 3;
      }
    }
  }

  return {
    tiles,
    furniture: {
      streetLights,
      brtBollards,
    },
    stats: {
      totalRoadsProcessed: resolvedRoads.length,
      junctionCount,
      crosswalkCount,
      tileCount: tiles.length,
      triangleCount,
      streetLightCount: streetLights.length,
      brtBollardCount: brtBollards.length,
    },
  };
}
