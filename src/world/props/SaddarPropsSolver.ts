import * as THREE from 'three';
import { classifyAllUrbanBuildings, hashOsmId } from '../../buildings/urban/karachiBuildingClassifier';
import { clipPolylineToBounds, isPointInsideBounds } from '../../map/geometryClipping';
import type {
  LocalBounds2D,
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedMapDataset,
  ProcessedRoad,
} from '../../map/geospatialTypes';
import { resolveKarachiRoadSpec, type KarachiRoadSpec } from '../streetscape/roadSpecs';

export interface PropPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  tintRgb?: [number, number, number];
}

export interface PropsGeometryBuffer {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
}

export type TrafficVehicleKind = 'rickshaw' | 'chingchi' | 'sedan' | 'van';

export interface TrafficVehicleRoute {
  kind: TrafficVehicleKind;
  waypoints: Array<{ x: number; z: number }>;
  segmentLengths: number[];
  totalLength: number;
  speedMetersPerSec: number;
  initialOffsetMeters: number;
  y: number;
  tintRgb: [number, number, number];
}

export interface BirdOrbitSpec {
  centerX: number;
  centerZ: number;
  radius: number;
  altitudeY: number;
  angularSpeed: number;
  phase: number;
  scale: number;
}

export interface SaddarPropsSolveStats {
  parksRendered: number;
  waterwaysRendered: number;
  neemTrees: number;
  datePalms: number;
  shrubs: number;
  kElectricPoles: number;
  boulevardStreetLamps: number;
  overheadWireSpans: number;
  transformers: number;
  roadBarriers: number;
  trafficSignals: number;
  busShelters: number;
  thelaCarts: number;
  chaiStalls: number;
  parkBenches: number;
  bollardBins: number;
  bazaarAwnings: number;
  compoundWallMeters: number;
  parkedVehicles: number;
  animatedTrafficVehicles: number;
  soaringBirds: number;
}

export interface SaddarPropsSolveResult {
  parkTurf: PropsGeometryBuffer | null;
  parkCurb: PropsGeometryBuffer | null;
  waterwayChannel: PropsGeometryBuffer | null;
  bazaarAwning: PropsGeometryBuffer | null;
  overheadCables: PropsGeometryBuffer | null;
  compoundWalls: PropsGeometryBuffer | null;
  neemTrees: PropPlacement[];
  datePalms: PropPlacement[];
  shrubs: PropPlacement[];
  kElectricPoles: PropPlacement[];
  boulevardStreetLamps: PropPlacement[];
  localStreetLampHeads: PropPlacement[];
  streetLampAnchors: PropPlacement[];
  transformers: PropPlacement[];
  roadBarriers: PropPlacement[];
  trafficSignals: PropPlacement[];
  busShelters: PropPlacement[];
  thelaCarts: PropPlacement[];
  chaiStalls: PropPlacement[];
  parkBenches: PropPlacement[];
  bollardBins: PropPlacement[];
  parkedRickshaws: PropPlacement[];
  parkedChingchis: PropPlacement[];
  parkedSedans: PropPlacement[];
  parkedVans: PropPlacement[];
  parkedMotorcycles: PropPlacement[];
  trafficRoutes: TrafficVehicleRoute[];
  birds: BirdOrbitSpec[];
  stats: SaddarPropsSolveStats;
}

function srgbToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

class MeshBufferBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  constructor(private readonly clipBounds: LocalBounds2D | null = null) {}

  public addVertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    r: number,
    g: number,
    b: number,
  ): number {
    const cx = this.clipBounds
      ? Math.max(this.clipBounds.minX, Math.min(this.clipBounds.maxX, x))
      : x;
    const cz = this.clipBounds
      ? Math.max(this.clipBounds.minZ, Math.min(this.clipBounds.maxZ, z))
      : z;
    const idx = this.positions.length / 3;
    this.positions.push(cx, y, cz);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.colors.push(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
    return idx;
  }

  public addTri(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  public addQuad(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    dx: number,
    dy: number,
    dz: number,
    nx: number,
    ny: number,
    nz: number,
    ua: number,
    va: number,
    ub: number,
    vb: number,
    uc: number,
    vc: number,
    ud: number,
    vd: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const i0 = this.addVertex(ax, ay, az, nx, ny, nz, ua, va, r, g, b);
    const i1 = this.addVertex(bx, by, bz, nx, ny, nz, ub, vb, r, g, b);
    const i2 = this.addVertex(cx, cy, cz, nx, ny, nz, uc, vc, r, g, b);
    const i3 = this.addVertex(dx, dy, dz, nx, ny, nz, ud, vd, r, g, b);
    const e1x = bx - ax;
    const e1y = by - ay;
    const e1z = bz - az;
    const e2x = cx - ax;
    const e2y = cy - ay;
    const e2z = cz - az;
    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;
    if (fnx * nx + fny * ny + fnz * nz >= 0) {
      this.indices.push(i0, i1, i2, i0, i2, i3);
    } else {
      this.indices.push(i0, i2, i1, i0, i3, i2);
    }
  }

  public toBuffer(): PropsGeometryBuffer | null {
    if (this.indices.length === 0) return null;
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      colors: new Float32Array(this.colors),
      indices: new Uint32Array(this.indices),
    };
  }
}

function pointInRingXZ(px: number, pz: number, ring: LocalPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > pz !== zj > pz &&
      px < ((xj - xi) * (pz - zi)) / (zj - zi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPointToSegSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

function distPointToRingSq(px: number, pz: number, ring: LocalPoint2D[]): number {
  let minSq = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dSq = distPointToSegSq(px, pz, a.x, a.z, b.x, b.z);
    if (dSq < minSq) minSq = dSq;
  }
  return minSq;
}

function cleanRing(points: LocalPoint2D[]): LocalPoint2D[] {
  const out: LocalPoint2D[] = [];
  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.z)) continue;
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > 0.18) {
      out.push({ x: pt.x, z: pt.z });
    }
  }
  if (
    out.length > 2 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].z - out[out.length - 1].z) <= 0.18
  ) {
    out.pop();
  }
  return out;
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

function ensureCCW(ring: LocalPoint2D[]): LocalPoint2D[] {
  return signedAreaXZ(ring) >= 0 ? ring : [...ring].reverse();
}

interface BuildingBoxEntry {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ring: LocalPoint2D[];
}

class BuildingCollisionGrid {
  private readonly cellSize = 35;
  private readonly buckets = new Map<string, BuildingBoxEntry[]>();

  constructor(buildings: ProcessedBuilding[]) {
    for (const b of buildings) {
      if (!b.geometryValid || b.footprintLocal.length < 3) continue;
      if ((b.tags.building ?? '').toLowerCase() === 'no') continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const p of b.footprintLocal) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      const entry: BuildingBoxEntry = { minX, maxX, minZ, maxZ, ring: b.footprintLocal };
      const c0x = Math.floor(minX / this.cellSize) - 1;
      const c1x = Math.floor(maxX / this.cellSize) + 1;
      const c0z = Math.floor(minZ / this.cellSize) - 1;
      const c1z = Math.floor(maxZ / this.cellSize) + 1;
      for (let cx = c0x; cx <= c1x; cx++) {
        for (let cz = c0z; cz <= c1z; cz++) {
          const key = `${cx}:${cz}`;
          let arr = this.buckets.get(key);
          if (!arr) {
            arr = [];
            this.buckets.set(key, arr);
          }
          arr.push(entry);
        }
      }
    }
  }

  public isNearOrInside(px: number, pz: number, clearanceMeters: number): boolean {
    const cx = Math.floor(px / this.cellSize);
    const cz = Math.floor(pz / this.cellSize);
    const clearanceSq = clearanceMeters * clearanceMeters;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.buckets.get(`${cx + dx}:${cz + dz}`);
        if (!arr) continue;
        for (const entry of arr) {
          if (
            px < entry.minX - clearanceMeters ||
            px > entry.maxX + clearanceMeters ||
            pz < entry.minZ - clearanceMeters ||
            pz > entry.maxZ + clearanceMeters
          ) {
            continue;
          }
          if (pointInRingXZ(px, pz, entry.ring)) return true;
          if (clearanceMeters > 0 && distPointToRingSq(px, pz, entry.ring) < clearanceSq) {
            return true;
          }
        }
      }
    }
    return false;
  }
}

interface RoadSegmentEntry {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
  sidewalkOuter: number;
  sidewalkY: number;
  asphaltY: number;
  isPedestrian: boolean;
}

class RoadCollisionGrid {
  private readonly cellSize = 40;
  private readonly buckets = new Map<string, RoadSegmentEntry[]>();
  public readonly junctionPoints: Array<{ x: number; z: number }> = [];

  constructor(roads: ProcessedRoad[], specs: Map<string, KarachiRoadSpec>) {
    const nodeCounts = new Map<string, { x: number; z: number; majorCount: number }>();

    for (const road of roads) {
      if (!road.geometryValid || road.pointsLocal.length < 2) continue;
      const spec = specs.get(road.osmId) ?? resolveKarachiRoadSpec(road);
      const halfWidth = spec.carriagewayWidthMeters * 0.5;
      const sidewalkOuter = halfWidth + spec.kerbWidthMeters + spec.sidewalkWidthMeters;
      const isMajor =
        spec.highwayClass === 'trunk' ||
        spec.highwayClass === 'primary' ||
        spec.highwayClass === 'secondary' ||
        spec.highwayClass === 'trunk_link' ||
        spec.highwayClass === 'primary_link';

      for (let i = 0; i < road.pointsLocal.length; i++) {
        if (isMajor) {
          const p = road.pointsLocal[i];
          const nKey = `${Math.round(p.x * 2)}:${Math.round(p.z * 2)}`;
          const rec = nodeCounts.get(nKey) ?? { x: p.x, z: p.z, majorCount: 0 };
          rec.majorCount += i === 0 || i === road.pointsLocal.length - 1 ? 1 : 2;
          nodeCounts.set(nKey, rec);
        }
        if (i === road.pointsLocal.length - 1) continue;
        const a = road.pointsLocal[i];
        const b = road.pointsLocal[i + 1];
        const seg: RoadSegmentEntry = {
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          halfWidth,
          sidewalkOuter,
          sidewalkY: spec.sidewalkY,
          asphaltY: spec.asphaltY,
          isPedestrian: spec.isPedestrian,
        };
        const minCx = Math.floor(Math.min(a.x, b.x) / this.cellSize) - 1;
        const maxCx = Math.floor(Math.max(a.x, b.x) / this.cellSize) + 1;
        const minCz = Math.floor(Math.min(a.z, b.z) / this.cellSize) - 1;
        const maxCz = Math.floor(Math.max(a.z, b.z) / this.cellSize) + 1;
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const key = `${cx}:${cz}`;
            let arr = this.buckets.get(key);
            if (!arr) {
              arr = [];
              this.buckets.set(key, arr);
            }
            arr.push(seg);
          }
        }
      }
    }

    for (const rec of nodeCounts.values()) {
      if (rec.majorCount >= 3) {
        this.junctionPoints.push({ x: rec.x, z: rec.z });
      }
    }
  }

  public isOnAsphalt(px: number, pz: number, extraMargin: number = 0.45): boolean {
    const cx = Math.floor(px / this.cellSize);
    const cz = Math.floor(pz / this.cellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.buckets.get(`${cx + dx}:${cz + dz}`);
        if (!arr) continue;
        for (const seg of arr) {
          const lim = seg.halfWidth + extraMargin;
          if (distPointToSegSq(px, pz, seg.ax, seg.az, seg.bx, seg.bz) < lim * lim) {
            return true;
          }
        }
      }
    }
    return false;
  }

  public isNearJunction(px: number, pz: number, radiusMeters: number = 14): boolean {
    const rSq = radiusMeters * radiusMeters;
    for (const j of this.junctionPoints) {
      const dx = px - j.x;
      const dz = pz - j.z;
      if (dx * dx + dz * dz < rSq) return true;
    }
    return false;
  }
}

class SpacingRegistry {
  private readonly cellSize = 18;
  private readonly pts = new Map<string, Array<{ x: number; z: number }>>();

  public tryClaim(px: number, pz: number, minDistMeters: number): boolean {
    const cx = Math.floor(px / this.cellSize);
    const cz = Math.floor(pz / this.cellSize);
    const minSq = minDistMeters * minDistMeters;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.pts.get(`${cx + dx}:${cz + dz}`);
        if (!arr) continue;
        for (const p of arr) {
          const ddx = px - p.x;
          const ddz = pz - p.z;
          if (ddx * ddx + ddz * ddz < minSq) return false;
        }
      }
    }

    const key = `${cx}:${cz}`;
    let bucket = this.pts.get(key);
    if (!bucket) {
      bucket = [];
      this.pts.set(key, bucket);
    }
    bucket.push({ x: px, z: pz });
    return true;
  }
}

function isInsideEmpressFallbackBounds(px: number, pz: number): boolean {
  return px > -66 && px < 35 && pz > -82 && pz < 15;
}

function addFlatPolygonCap(
  builder: MeshBufferBuilder,
  ring: LocalPoint2D[],
  y: number,
  uvScale: number,
  r: number,
  g: number,
  b: number,
): void {
  const contour = ring.map((p) => new THREE.Vector2(p.x, p.z));
  const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const [ia, ib, ic] of triangles) {
    const pa = ring[ia];
    const pb = ring[ib];
    const pc = ring[ic];
    if (!pa || !pb || !pc) continue;
    const va = builder.addVertex(pa.x, y, pa.z, 0, 1, 0, pa.x * uvScale, pa.z * uvScale, r, g, b);
    const vb = builder.addVertex(pb.x, y, pb.z, 0, 1, 0, pb.x * uvScale, pb.z * uvScale, r, g, b);
    const vc = builder.addVertex(pc.x, y, pc.z, 0, 1, 0, pc.x * uvScale, pc.z * uvScale, r, g, b);
    const crossY = (pb.z - pa.z) * (pc.x - pa.x) - (pb.x - pa.x) * (pc.z - pa.z);
    if (crossY >= 0) {
      builder.addTri(va, vb, vc);
    } else {
      builder.addTri(va, vc, vb);
    }
  }
}

function addParkCurbPerimeter(
  builder: MeshBufferBuilder,
  ring: LocalPoint2D[],
  yBot: number,
  yTop: number,
): void {
  const curbThick = 0.24;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const nx = dz / len;
    const nz = -dx / len;
    const axIn = a.x - nx * curbThick;
    const azIn = a.z - nz * curbThick;
    const bxIn = b.x - nx * curbThick;
    const bzIn = b.z - nz * curbThick;

    // Outer face
    builder.addQuad(
      a.x, yBot, a.z,
      b.x, yBot, b.z,
      b.x, yTop, b.z,
      a.x, yTop, a.z,
      nx, 0, nz,
      0, 0, len * 0.35, 0, len * 0.35, 0.2, 0, 0.2,
      0.86, 0.82, 0.75,
    );
    // Top cap
    builder.addQuad(
      axIn, yTop, azIn,
      bxIn, yTop, bzIn,
      b.x, yTop, b.z,
      a.x, yTop, a.z,
      0, 1, 0,
      0, 0, len * 0.35, 0, len * 0.35, 0.2, 0, 0.2,
      0.92, 0.89, 0.82,
    );
  }
}

function addCatenaryCableSpan(
  builder: MeshBufferBuilder,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  sagMeters: number,
  halfWidth: number,
  r: number,
  g: number,
  b: number,
): void {
  const dx = bx - ax;
  const dz = bz - az;
  const spanLen = Math.hypot(dx, dz);
  if (spanLen < 1.5) return;
  const nx = (dz / spanLen) * halfWidth;
  const nz = (-dx / spanLen) * halfWidth;
  const steps = 5;

  for (let s = 0; s < steps; s++) {
    const t0 = s / steps;
    const t1 = (s + 1) / steps;
    const x0 = ax + dx * t0;
    const z0 = az + dz * t0;
    const y0 = ay + (by - ay) * t0 - 4 * sagMeters * t0 * (1 - t0);
    const x1 = ax + dx * t1;
    const z1 = az + dz * t1;
    const y1 = ay + (by - ay) * t1 - 4 * sagMeters * t1 * (1 - t1);

    // Horizontal ribbon + upright diagonal cross-ribbon so cables read crisply from ground & sky
    builder.addQuad(
      x0 - nx, y0, z0 - nz,
      x1 - nx, y1, z1 - nz,
      x1 + nx, y1, z1 + nz,
      x0 + nx, y0, z0 + nz,
      0, 1, 0,
      0, 0, 1, 0, 1, 1, 0, 1,
      r, g, b,
    );
    builder.addQuad(
      x0, y0 - halfWidth, z0,
      x1, y1 - halfWidth, z1,
      x1, y1 + halfWidth, z1,
      x0, y0 + halfWidth, z0,
      dz / spanLen, 0, -dx / spanLen,
      0, 0, 1, 0, 1, 1, 0, 1,
      r * 0.9, g * 0.9, b * 0.9,
    );
  }
}

function addMasonryWallSegment(
  builder: MeshBufferBuilder,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  wallHeight: number,
  wallR: number,
  wallG: number,
  wallB: number,
  leaveGateGap: boolean,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 2.2) return 0;
  const tx = dx / len;
  const tz = dz / len;
  const nx = dz / len;
  const nz = -dx / len;
  const halfThick = 0.13;
  const capHalf = 0.17;
  const yBot = 0.04;
  const yTop = yBot + wallHeight;
  const capTop = yTop + 0.11;

  const emitSolidRun = (s0: number, s1: number) => {
    const runLen = s1 - s0;
    if (runLen < 1.1) return;
    const p0x = ax + tx * s0;
    const p0z = az + tz * s0;
    const p1x = ax + tx * s1;
    const p1z = az + tz * s1;

    // Outer & inner wall faces + top coping
    for (const side of [-1, 1]) {
      const off = side * halfThick;
      builder.addQuad(
        p0x + nx * off, yBot, p0z + nz * off,
        p1x + nx * off, yBot, p1z + nz * off,
        p1x + nx * off, yTop, p1z + nz * off,
        p0x + nx * off, yTop, p0z + nz * off,
        nx * side, 0, nz * side,
        0, 0, runLen * 0.35, 0, runLen * 0.35, 0.5, 0, 0.5,
        wallR, wallG, wallB,
      );
    }
    builder.addQuad(
      p0x - nx * capHalf, capTop, p0z - nz * capHalf,
      p1x - nx * capHalf, capTop, p1z - nz * capHalf,
      p1x + nx * capHalf, capTop, p1z + nz * capHalf,
      p0x + nx * capHalf, capTop, p0z + nz * capHalf,
      0, 1, 0,
      0, 0, runLen * 0.35, 0, runLen * 0.35, 0.25, 0, 0.25,
      wallR * 0.82, wallG * 0.8, wallB * 0.76,
    );
    // Coping overhang edges
    for (const side of [-1, 1]) {
      const off = side * capHalf;
      builder.addQuad(
        p0x + nx * off, yTop, p0z + nz * off,
        p1x + nx * off, yTop, p1z + nz * off,
        p1x + nx * off, capTop, p1z + nz * off,
        p0x + nx * off, capTop, p0z + nz * off,
        nx * side, 0, nz * side,
        0, 0, runLen * 0.35, 0, runLen * 0.35, 0.1, 0, 0.1,
        wallR * 0.78, wallG * 0.76, wallB * 0.72,
      );
    }
  };

  const emitPier = (sCenter: number, pierH: number) => {
    const cx = ax + tx * sCenter;
    const cz = az + tz * sCenter;
    const pw = 0.2;
    const pd = 0.21;
    const pyTop = yBot + pierH;
    const c00x = cx - tx * pw - nx * pd;
    const c00z = cz - tz * pw - nz * pd;
    const c10x = cx + tx * pw - nx * pd;
    const c10z = cz + tz * pw - nz * pd;
    const c11x = cx + tx * pw + nx * pd;
    const c11z = cz + tz * pw + nz * pd;
    const c01x = cx - tx * pw + nx * pd;
    const c01z = cz - tz * pw + nz * pd;

    builder.addQuad(c00x, yBot, c00z, c10x, yBot, c10z, c10x, pyTop, c10z, c00x, pyTop, c00z, -nx, 0, -nz, 0, 0, 0.4, 0, 0.4, 0.8, 0, 0.8, wallR * 0.88, wallG * 0.86, wallB * 0.82);
    builder.addQuad(c10x, yBot, c10z, c11x, yBot, c11z, c11x, pyTop, c11z, c10x, pyTop, c10z, tx, 0, tz, 0, 0, 0.4, 0, 0.4, 0.8, 0, 0.8, wallR * 0.86, wallG * 0.84, wallB * 0.8);
    builder.addQuad(c11x, yBot, c11z, c01x, yBot, c01z, c01x, pyTop, c01z, c11x, pyTop, c11z, nx, 0, nz, 0, 0, 0.4, 0, 0.4, 0.8, 0, 0.8, wallR * 0.88, wallG * 0.86, wallB * 0.82);
    builder.addQuad(c01x, yBot, c01z, c00x, yBot, c00z, c00x, pyTop, c00z, c01x, pyTop, c01z, -tx, 0, -tz, 0, 0, 0.4, 0, 0.4, 0.8, 0, 0.8, wallR * 0.86, wallG * 0.84, wallB * 0.8);
    builder.addQuad(c00x, pyTop, c00z, c10x, pyTop, c10z, c11x, pyTop, c11z, c01x, pyTop, c01z, 0, 1, 0, 0, 0, 0.4, 0, 0.4, 0.4, 0, 0.4, wallR * 0.78, wallG * 0.76, wallB * 0.72);
  };

  if (leaveGateGap && len >= 8.5) {
    const mid = len * 0.5;
    const halfGate = 2.25;
    emitSolidRun(0, mid - halfGate);
    emitSolidRun(mid + halfGate, len);
    emitPier(mid - halfGate, wallHeight + 0.52);
    emitPier(mid + halfGate, wallHeight + 0.52);
    return len - halfGate * 2;
  }

  emitSolidRun(0, len);
  const pierCount = Math.floor(len / 5.2);
  for (let p = 1; p <= pierCount; p++) {
    emitPier((p / (pierCount + 1)) * len, wallHeight + 0.22);
  }
  return len;
}

export function solveSaddarStreetProps(
  dataset: ProcessedMapDataset,
  excludedBuildingOsmIds: Set<string>,
  excludedLandUseOsmIds: Set<string>,
): SaddarPropsSolveResult {
  const playableBounds = dataset.metadata.playableBoundsLocal ?? null;
  const insidePlayable = (x: number, z: number, insetMeters: number = 0.2): boolean =>
    !playableBounds || isPointInsideBounds({ x, z }, playableBounds, -insetMeters);
  const filterPropsInBounds = (arr: PropPlacement[], insetMeters: number = 0.2): PropPlacement[] =>
    playableBounds ? arr.filter((p) => insidePlayable(p.x, p.z, insetMeters)) : arr;

  const roadSpecs = new Map<string, KarachiRoadSpec>();
  for (const road of dataset.roads) {
    roadSpecs.set(road.osmId, resolveKarachiRoadSpec(road));
  }

  const baghEEmpressLu = dataset.landUse.find((lu) => lu.osmId === 'way/1056867759');
  const empressGroundsLu = dataset.landUse.find((lu) => lu.osmId === 'way/681523985');
  const baghEEmpressRing =
    baghEEmpressLu && baghEEmpressLu.pointsLocal.length >= 3
      ? cleanRing(baghEEmpressLu.pointsLocal)
      : null;
  const empressGroundsRing =
    empressGroundsLu && empressGroundsLu.pointsLocal.length >= 3
      ? cleanRing(empressGroundsLu.pointsLocal)
      : null;
  const isInHeroPlazaZone = (px: number, pz: number): boolean => {
    if (baghEEmpressRing && pointInRingXZ(px, pz, baghEEmpressRing)) return true;
    if (empressGroundsRing && pointInRingXZ(px, pz, empressGroundsRing)) return true;
    return isInsideEmpressFallbackBounds(px, pz);
  };

  const buildingGrid = new BuildingCollisionGrid(dataset.buildings);
  const roadGrid = new RoadCollisionGrid(dataset.roads, roadSpecs);
  const treeSpacing = new SpacingRegistry();
  const shrubSpacing = new SpacingRegistry();
  const poleSpacing = new SpacingRegistry();
  const lampSpacing = new SpacingRegistry();
  const transformerSpacing = new SpacingRegistry();
  const barrierSpacing = new SpacingRegistry();
  const furnitureSpacing = new SpacingRegistry();
  const stallSpacing = new SpacingRegistry();
  const signalSpacing = new SpacingRegistry();
  const parkedSpacing = new SpacingRegistry();
  const motoClusterSpacing = new SpacingRegistry();

  const parkTurfBuilder = new MeshBufferBuilder(playableBounds);
  const parkCurbBuilder = new MeshBufferBuilder(playableBounds);
  const waterwayBuilder = new MeshBufferBuilder(playableBounds);
  const awningBuilder = new MeshBufferBuilder(playableBounds);
  const cableBuilder = new MeshBufferBuilder(playableBounds);
  const compoundWallBuilder = new MeshBufferBuilder(playableBounds);

  const neemTrees: PropPlacement[] = [];
  const datePalms: PropPlacement[] = [];
  const shrubs: PropPlacement[] = [];
  const kElectricPoles: PropPlacement[] = [];
  const kElectricPoleRecords: Array<{
    roadId: string;
    x: number;
    y: number;
    z: number;
    tx: number;
    tz: number;
  }> = [];
  const boulevardStreetLamps: PropPlacement[] = [];
  const localStreetLampHeads: PropPlacement[] = [];
  const streetLampAnchors: PropPlacement[] = [];
  const transformers: PropPlacement[] = [];
  const roadBarriers: PropPlacement[] = [];
  const trafficSignals: PropPlacement[] = [];
  const busShelters: PropPlacement[] = [];
  const thelaCarts: PropPlacement[] = [];
  const chaiStalls: PropPlacement[] = [];
  const parkBenches: PropPlacement[] = [];
  const bollardBins: PropPlacement[] = [];
  const parkedRickshaws: PropPlacement[] = [];
  const parkedChingchis: PropPlacement[] = [];
  const parkedSedans: PropPlacement[] = [];
  const parkedVans: PropPlacement[] = [];
  const parkedMotorcycles: PropPlacement[] = [];
  const trafficRoutes: TrafficVehicleRoute[] = [];

  let parksRendered = 0;
  let waterwaysRendered = 0;
  let bazaarAwnings = 0;
  let overheadWireSpans = 0;
  let compoundWallMeters = 0;

  // 1. Non-landmark Parks (82 parcels) + Waterways/Nullahs + Interior Park Trees & Benches
  for (const lu of dataset.landUse) {
    if (excludedLandUseOsmIds.has(lu.osmId)) continue;

    // Render surface stormwater drains / C.B. Nullah open polylines (skip subterranean tunnel culverts)
    if (
      lu.category === 'waterway' &&
      !lu.isClosedPolygon &&
      !lu.tags.tunnel &&
      lu.pointsLocal.length >= 2
    ) {
      waterwaysRendered += 1;
      for (let i = 0; i < lu.pointsLocal.length - 1; i++) {
        const a = lu.pointsLocal[i];
        const b = lu.pointsLocal[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 1.2) continue;
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        if (roadGrid.isOnAsphalt(mx, mz, 0.25)) continue;
        const nx = dz / len;
        const nz = -dx / len;
        const halfWater = 1.15;
        const halfWall = 1.48;
        // Dark drain water bed
        waterwayBuilder.addQuad(
          a.x - nx * halfWater, 0.035, a.z - nz * halfWater,
          b.x - nx * halfWater, 0.035, b.z - nz * halfWater,
          b.x + nx * halfWater, 0.035, b.z + nz * halfWater,
          a.x + nx * halfWater, 0.035, a.z + nz * halfWater,
          0, 1, 0,
          0, 0, len * 0.25, 0, len * 0.25, 1, 0, 1,
          0.16, 0.22, 0.2,
        );
        // Left & right concrete nullah coping parapets
        for (const s of [-1, 1]) {
          const inner = s * halfWater;
          const outer = s * halfWall;
          waterwayBuilder.addQuad(
            a.x + nx * inner, 0.18, a.z + nz * inner,
            b.x + nx * inner, 0.18, b.z + nz * inner,
            b.x + nx * outer, 0.18, b.z + nz * outer,
            a.x + nx * outer, 0.18, a.z + nz * outer,
            0, 1, 0,
            0, 0, 1, 0, 1, 1, 0, 1,
            0.58, 0.56, 0.52,
          );
        }
      }
      continue;
    }

    if (!lu.isClosedPolygon || lu.pointsLocal.length < 3) continue;
    const clean = cleanRing(lu.pointsLocal);
    if (clean.length < 3) continue;
    const ccw = ensureCCW(clean);

    if (lu.category === 'park') {
      parksRendered += 1;
      const h = hashOsmId(lu.osmId, 41);
      addFlatPolygonCap(
        parkTurfBuilder,
        ccw,
        0.045,
        0.16,
        0.82 + h * 0.14,
        0.92 + h * 0.08,
        0.78,
      );
      addParkCurbPerimeter(parkCurbBuilder, ccw, 0.02, 0.22);

      // Scatter organic Neem & Date Palm trees and benches inside park bounds
      // (Bagh-e-Empress way/1056867759 trees & pathways are hand-crafted in EmpressMarketBuilder)
      if (lu.osmId !== 'way/1056867759') {
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const p of ccw) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.z < minZ) minZ = p.z;
          if (p.z > maxZ) maxZ = p.z;
        }
        const area = Math.abs(signedAreaXZ(ccw));
        const step = area > 3500 ? 18 : 13;
        for (let gx = minX + 4; gx <= maxX - 4; gx += step) {
          for (let gz = minZ + 4; gz <= maxZ - 4; gz += step) {
            const jx = gx + (hashOsmId(`${lu.osmId}:${gx}`, 7) - 0.5) * 5.0;
            const jz = gz + (hashOsmId(`${lu.osmId}:${gz}`, 13) - 0.5) * 5.0;
            if (!pointInRingXZ(jx, jz, ccw)) continue;
            if (distPointToRingSq(jx, jz, ccw) < 2.5 * 2.5) continue;
            if (buildingGrid.isNearOrInside(jx, jz, 1.8)) continue;
            if (roadGrid.isOnAsphalt(jx, jz, 1.2)) continue;
            if (!treeSpacing.tryClaim(jx, jz, 12)) continue;

            const yaw = hashOsmId(`${lu.osmId}:${gx}:${gz}`, 29) * Math.PI * 2;
            const th = hashOsmId(`${lu.osmId}:${gx}:${gz}`, 53);
            if (th > 0.72) {
              datePalms.push({ x: jx, y: 0.04, z: jz, yaw, scale: 0.88 + th * 0.24 });
            } else {
              neemTrees.push({ x: jx, y: 0.04, z: jz, yaw, scale: 0.85 + th * 0.3 });
            }
          }
        }

        // Park benches near interior edge
        if (area >= 450 && ccw.length >= 3) {
          for (let i = 0; i < Math.min(4, ccw.length); i++) {
            const a = ccw[i];
            const b = ccw[(i + 1) % ccw.length];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const len = Math.hypot(dx, dz);
            if (len < 12) continue;
            const nx = -dz / len; // inward for CCW
            const nz = dx / len;
            const bx = (a.x + b.x) * 0.5 + nx * 2.2;
            const bz = (a.z + b.z) * 0.5 + nz * 2.2;
            if (
              pointInRingXZ(bx, bz, ccw) &&
              !buildingGrid.isNearOrInside(bx, bz, 1.0) &&
              !roadGrid.isOnAsphalt(bx, bz, 0.8) &&
              furnitureSpacing.tryClaim(bx, bz, 9)
            ) {
              parkBenches.push({
                x: bx,
                y: 0.045,
                z: bz,
                yaw: Math.atan2(nx, nz),
                scale: 1,
              });
            }
          }
        }
      }
    } else if (lu.category === 'waterway') {
      waterwaysRendered += 1;
      addFlatPolygonCap(waterwayBuilder, ccw, 0.025, 0.25, 0.16, 0.22, 0.2);
    }
  }

  // 2. Boulevard Trees, K-Electric Poles, Bollard Bins & Parked Curbside Vehicles along OSM Roads
  const sedanPalette: Array<[number, number, number]> = [
    [0.92, 0.92, 0.9], // White Mehran / Corolla
    [0.74, 0.77, 0.8], // Metallic silver
    [0.92, 0.72, 0.18], // Karachi yellow cab
    [0.24, 0.3, 0.38], // Deep slate navy
    [0.58, 0.22, 0.2], // Burgundy sedan
  ];
  const vanPalette: Array<[number, number, number]> = [
    [0.94, 0.94, 0.92], // White Suzuki Bolan
    [0.14, 0.44, 0.32], // Transit green
    [0.86, 0.64, 0.16], // Saddar amber-gold carry
  ];

  for (const road of dataset.roads) {
    if (!road.geometryValid || road.pointsLocal.length < 2) continue;
    const spec = roadSpecs.get(road.osmId)!;
    const cls = spec.highwayClass;
    const isArterialOrSecondary =
      cls === 'trunk' || cls === 'primary' || cls === 'secondary';
    const isLocalElectricPoleRoad =
      cls === 'tertiary' || cls === 'residential' || cls === 'unclassified';

    const halfW = spec.carriagewayWidthMeters * 0.5;
    const outerSideOffset = halfW + spec.kerbWidthMeters + Math.max(0.95, spec.sidewalkWidthMeters * 0.55);

    let accumDist = 0;
    let nextTreeStep = 14;
    let nextPoleStep = 12;
    let nextBinStep = 18;
    let nextParkedStep = 16;

    for (let i = 0; i < road.pointsLocal.length - 1; i++) {
      const a = road.pointsLocal[i];
      const b = road.pointsLocal[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 2) continue;
      const tx = dx / segLen;
      const tz = dz / segLen;
      // Right/Left perpendiculars in XZ
      const leftX = tz;
      const leftZ = -tx;

      for (let d = 4; d < segLen - 4; d += 5) {
        const sDist = accumDist + d;
        const cx = a.x + tx * d;
        const cz = a.z + tz * d;
        const sideSign = ((Math.floor(sDist) + i) % 2 === 0 ? 1 : -1);

        // Boulevard Neem & Date Palms on wide arterial/secondary sidewalks
        if (isArterialOrSecondary && spec.sidewalkWidthMeters >= 2.2 && sDist >= nextTreeStep) {
          nextTreeStep = sDist + 24;
          const px = cx + leftX * (sideSign * outerSideOffset);
          const pz = cz + leftZ * (sideSign * outerSideOffset);
          if (
            !isInHeroPlazaZone(px, pz) &&
            !buildingGrid.isNearOrInside(px, pz, 1.5) &&
            !roadGrid.isOnAsphalt(px, pz, 0.75) &&
            treeSpacing.tryClaim(px, pz, 16)
          ) {
            const th = hashOsmId(`${road.osmId}:${i}:${d}`, 17);
            const yaw = th * Math.PI * 2;
            if (th > 0.62) {
              datePalms.push({ x: px, y: spec.sidewalkY - 0.02, z: pz, yaw, scale: 0.9 + th * 0.18 });
            } else {
              neemTrees.push({ x: px, y: spec.sidewalkY - 0.02, z: pz, yaw, scale: 0.85 + th * 0.25 });
            }
          }
        }

        // Roadside bougainvillea/oleander shrubs along wide arterial sidewalks
        if (isArterialOrSecondary && spec.sidewalkWidthMeters >= 2.25 && sDist % 15 < 5) {
          const shX = cx + leftX * (-sideSign * (halfW + spec.kerbWidthMeters + 1.02));
          const shZ = cz + leftZ * (-sideSign * (halfW + spec.kerbWidthMeters + 1.02));
          if (
            !isInHeroPlazaZone(shX, shZ) &&
            !buildingGrid.isNearOrInside(shX, shZ, 1.05) &&
            !roadGrid.isOnAsphalt(shX, shZ, 0.85) &&
            shrubSpacing.tryClaim(shX, shZ, 12)
          ) {
            shrubs.push({
              x: shX,
              y: spec.sidewalkY - 0.02,
              z: shZ,
              yaw: hashOsmId(`${road.osmId}:${i}:${d}`, 33) * Math.PI * 2,
              scale: 0.85 + hashOsmId(`${road.osmId}:${i}:${d}`, 41) * 0.35,
            });
          }
        }

        // Arterial galvanized cobra-head boulevard streetlights (facing inward toward road centerline)
        if (isArterialOrSecondary && sDist >= nextPoleStep) {
          nextPoleStep = sDist + 38;
          const lampOffset = halfW + spec.kerbWidthMeters + Math.max(0.5, spec.sidewalkWidthMeters * 0.4);
          const lx = cx + leftX * (sideSign * lampOffset);
          const lz = cz + leftZ * (sideSign * lampOffset);
          if (
            !isInHeroPlazaZone(lx, lz) &&
            !buildingGrid.isNearOrInside(lx, lz, 0.9) &&
            !roadGrid.isOnAsphalt(lx, lz, 0.45) &&
            lampSpacing.tryClaim(lx, lz, 26)
          ) {
            const lampYaw = Math.atan2(-leftX * sideSign, -leftZ * sideSign);
            const lampPlacement: PropPlacement = {
              x: lx,
              y: spec.sidewalkY - 0.02,
              z: lz,
              yaw: lampYaw,
              scale: 1,
            };
            boulevardStreetLamps.push(lampPlacement);
            streetLampAnchors.push(lampPlacement);
          }
        }

        // Concrete Jersey median & roadside kerb dividers along Saddar trunk/primary arteries & BRT
        if (
          (cls === 'trunk' || cls === 'primary' || spec.isBrt) &&
          !isInHeroPlazaZone(cx, cz) &&
          !roadGrid.isNearJunction(cx, cz, 20)
        ) {
          const roadYaw = Math.atan2(tx, tz);
          if (spec.internalMedianWidthMeters > 0 && barrierSpacing.tryClaim(cx, cz, 14)) {
            for (const bShift of [-1.25, 1.25]) {
              roadBarriers.push({
                x: cx + tx * bShift,
                y: spec.asphaltY,
                z: cz + tz * bShift,
                yaw: roadYaw,
                scale: 1,
              });
            }
          } else if (spec.isBrt || (cls === 'trunk' && spec.sidewalkWidthMeters >= 2.6)) {
            const edgeOff = halfW + spec.kerbWidthMeters + 0.14;
            const bx = cx + leftX * (sideSign * edgeOff);
            const bz = cz + leftZ * (sideSign * edgeOff);
            if (
              !buildingGrid.isNearOrInside(bx, bz, 1.05) &&
              !roadGrid.isOnAsphalt(bx, bz, 0.25) &&
              barrierSpacing.tryClaim(bx, bz, 28)
            ) {
              for (const bShift of [-1.22, 1.22]) {
                roadBarriers.push({
                  x: bx + tx * bShift,
                  y: spec.sidewalkY,
                  z: bz + tz * bShift,
                  yaw: roadYaw,
                  scale: 1,
                });
              }
            }
          }
        }

        // K-Electric utility poles + catenary lines & H-frame transformers on tertiary/residential streets
        if (isLocalElectricPoleRoad && sDist >= nextPoleStep) {
          nextPoleStep = sDist + 36;
          const poleOffset = halfW + spec.kerbWidthMeters + Math.max(0.55, spec.sidewalkWidthMeters * 0.45);
          const px = cx + leftX * (sideSign * poleOffset);
          const pz = cz + leftZ * (sideSign * poleOffset);
          if (
            !isInHeroPlazaZone(px, pz) &&
            !buildingGrid.isNearOrInside(px, pz, 0.95) &&
            !roadGrid.isOnAsphalt(px, pz, 0.5) &&
            poleSpacing.tryClaim(px, pz, 26)
          ) {
            const poleYaw = Math.atan2(tx, tz);
            const lampYaw = Math.atan2(-leftX * sideSign, -leftZ * sideSign);
            kElectricPoles.push({
              x: px,
              y: spec.sidewalkY - 0.02,
              z: pz,
              yaw: poleYaw,
              scale: 1,
            });
            kElectricPoleRecords.push({
              roadId: road.osmId,
              x: px,
              y: spec.sidewalkY - 0.02,
              z: pz,
              tx,
              tz,
            });
            const headPlacement: PropPlacement = {
              x: px,
              y: spec.sidewalkY - 0.02,
              z: pz,
              yaw: lampYaw,
              scale: 1,
            };
            localStreetLampHeads.push(headPlacement);
            streetLampAnchors.push(headPlacement);

            // H-frame K-Electric transformer station tucked cleanly behind wide kerbs periodically
            const txPos = px + leftX * (sideSign * 1.15);
            const tzPos = pz + leftZ * (sideSign * 1.15);
            if (
              kElectricPoles.length % 4 === 1 &&
              !isInHeroPlazaZone(txPos, tzPos) &&
              !buildingGrid.isNearOrInside(txPos, tzPos, 1.35) &&
              !roadGrid.isOnAsphalt(txPos, tzPos, 0.85) &&
              transformerSpacing.tryClaim(txPos, tzPos, 85)
            ) {
              transformers.push({
                x: txPos,
                y: spec.sidewalkY - 0.02,
                z: tzPos,
                yaw: poleYaw,
                scale: 1,
              });
            }
          }
        }

        // Municipal green/yellow litter bins & bollards along major commercial sidewalks
        if (isArterialOrSecondary && spec.sidewalkWidthMeters >= 2.3 && sDist >= nextBinStep) {
          nextBinStep = sDist + 38;
          const bx = cx + leftX * (-sideSign * (halfW + spec.kerbWidthMeters + 0.65));
          const bz = cz + leftZ * (-sideSign * (halfW + spec.kerbWidthMeters + 0.65));
          if (
            !isInHeroPlazaZone(bx, bz) &&
            !buildingGrid.isNearOrInside(bx, bz, 0.7) &&
            !roadGrid.isOnAsphalt(bx, bz, 0.45) &&
            furnitureSpacing.tryClaim(bx, bz, 18)
          ) {
            bollardBins.push({
              x: bx,
              y: spec.sidewalkY,
              z: bz,
              yaw: Math.atan2(tx, tz),
              scale: 1,
            });
          }
        }

        // Parked Karachi vehicles neatly tucked along left-hand outer curb of non-BRT roads
        if (
          !spec.isBrt &&
          !spec.isPedestrian &&
          spec.carriagewayWidthMeters >= 6.4 &&
          sDist >= nextParkedStep
        ) {
          nextParkedStep = sDist + 19;
          const parkOffset = halfW - 1.15;
          const vx = cx + leftX * parkOffset;
          const vz = cz + leftZ * parkOffset;
          if (
            !isInHeroPlazaZone(vx, vz) &&
            !roadGrid.isNearJunction(vx, vz, 16) &&
            !buildingGrid.isNearOrInside(vx, vz, 1.35) &&
            parkedSpacing.tryClaim(vx, vz, 8.2)
          ) {
            const vh = hashOsmId(`${road.osmId}:${i}:${d}`, 89);
            const yaw = Math.atan2(tx, tz);
            if (vh < 0.24) {
              parkedRickshaws.push({ x: vx, y: spec.asphaltY, z: vz, yaw, scale: 1 });
            } else if (vh < 0.36) {
              parkedChingchis.push({ x: vx, y: spec.asphaltY, z: vz, yaw, scale: 1 });
            } else if (vh < 0.58) {
              const tintRgb = sedanPalette[Math.floor(vh * 23) % sedanPalette.length];
              parkedSedans.push({ x: vx, y: spec.asphaltY, z: vz, yaw, scale: 1, tintRgb });
            } else if (vh < 0.7) {
              const tintRgb = vanPalette[Math.floor(vh * 19) % vanPalette.length];
              parkedVans.push({ x: vx, y: spec.asphaltY, z: vz, yaw, scale: 1, tintRgb });
            } else if (motoClusterSpacing.tryClaim(vx, vz, 14)) {
              // Authentic Karachi kerbside cluster of 2-4 angled CD-70 motorcycles
              const clusterCount = 2 + (Math.floor(vh * 29) % 3);
              for (let m = 0; m < clusterCount; m++) {
                const mx = cx + leftX * (halfW - 0.78) + tx * ((m - 1) * 1.18);
                const mz = cz + leftZ * (halfW - 0.78) + tz * ((m - 1) * 1.18);
                if (!buildingGrid.isNearOrInside(mx, mz, 0.85)) {
                  parkedMotorcycles.push({
                    x: mx,
                    y: spec.asphaltY,
                    z: mz,
                    yaw: yaw + 0.62 + ((m % 2) - 0.5) * 0.14,
                    scale: 1,
                  });
                }
              }
            }
          }
        }
      }
      accumDist += segLen;
    }

    // Build animated left-hand traffic route on trunk / primary / secondary roads
    if (
      !spec.isBrt &&
      !spec.isPedestrian &&
      (cls === 'trunk' || cls === 'primary' || cls === 'secondary') &&
      road.pointsLocal.length >= 2 &&
      trafficRoutes.length < 180
    ) {
      // Compute total length & left-hand offset lane centerline
      const laneOffset = spec.oneWay
        ? (trafficRoutes.length % 2 === 0 ? 1.45 : -1.45)
        : Math.max(1.65, spec.carriagewayWidthMeters * 0.25);

      const waypoints: Array<{ x: number; z: number }> = [];
      for (let i = 0; i < road.pointsLocal.length; i++) {
        const p = road.pointsLocal[i];
        const prev = road.pointsLocal[Math.max(0, i - 1)];
        const next = road.pointsLocal[Math.min(road.pointsLocal.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) continue;
        const leftX = dz / len;
        const leftZ = -dx / len;
        waypoints.push({
          x: p.x + leftX * laneOffset,
          z: p.z + leftZ * laneOffset,
        });
      }

      const clippedWaypoints = playableBounds
        ? (clipPolylineToBounds(waypoints, playableBounds, 38).segments[0] ?? [])
        : waypoints;

      const segmentLengths: number[] = [];
      let totalLength = 0;
      for (let i = 0; i < clippedWaypoints.length - 1; i++) {
        const sl = Math.hypot(
          clippedWaypoints[i + 1].x - clippedWaypoints[i].x,
          clippedWaypoints[i + 1].z - clippedWaypoints[i].z,
        );
        segmentLengths.push(sl);
        totalLength += sl;
      }

      if (totalLength >= 38 && clippedWaypoints.length >= 2) {
        const countOnCorridor = Math.min(6, Math.max(1, Math.round(totalLength / 62)));
        for (let k = 0; k < countOnCorridor && trafficRoutes.length < 180; k++) {
          const rh = hashOsmId(`${road.osmId}:${k}`, 193);
          const kind: TrafficVehicleKind =
            rh < 0.36 ? 'rickshaw' : rh < 0.56 ? 'chingchi' : rh < 0.84 ? 'sedan' : 'van';
          const tintRgb: [number, number, number] =
            kind === 'sedan'
              ? sedanPalette[Math.floor(rh * 31) % sedanPalette.length]
              : kind === 'van'
                ? vanPalette[Math.floor(rh * 17) % vanPalette.length]
                : [1, 1, 1];
          trafficRoutes.push({
            kind,
            waypoints: clippedWaypoints,
            segmentLengths,
            totalLength,
            speedMetersPerSec: kind === 'rickshaw' || kind === 'chingchi' ? 6.2 + rh * 2.2 : 7.8 + rh * 3.0,
            initialOffsetMeters: ((k + rh) / countOnCorridor) * totalLength,
            y: spec.asphaltY,
            tintRgb,
          });
        }
      }
    }
  }

  // 3. Arterial Traffic Signal Gantries at Major Intersections
  for (const j of roadGrid.junctionPoints) {
    if (isInHeroPlazaZone(j.x, j.z)) continue;
    const gx = j.x + 5.8;
    const gz = j.z + 5.8;
    if (
      !roadGrid.isOnAsphalt(gx, gz, 0.5) &&
      !buildingGrid.isNearOrInside(gx, gz, 1.0) &&
      signalSpacing.tryClaim(gx, gz, 48)
    ) {
      trafficSignals.push({
        x: gx,
        y: 0.14,
        z: gz,
        yaw: Math.PI * 1.25,
        scale: 1,
      });
    }
  }

  // 4. Karachi Bazaar Cloth Awnings, Market Thela Pushcarts & Roadside Chai Stalls on Urban Commercial Blocks
  const classifiedMap = classifyAllUrbanBuildings(dataset, excludedBuildingOsmIds);
  const awningPalette: Array<[number, number, number]> = [
    [0.14, 0.42, 0.28], // Saddar emerald bazaar tarpaulin
    [0.64, 0.26, 0.2], // Terracotta shade
    [0.18, 0.34, 0.54], // Royal navy canvas
    [0.72, 0.54, 0.22], // Ochre mustard canvas
  ];

  for (const classified of classifiedMap.values()) {
    if (!classified.hasStreetShopfront) continue;
    if (
      classified.typology !== 'historic_saddar_commercial' &&
      classified.typology !== 'colonial_era_commercial' &&
      classified.typology !== 'traditional_mixed_use' &&
      classified.typology !== 'market_shopping_building'
    ) {
      continue;
    }
    const ring = cleanRing(classified.building.footprintLocal);
    if (ring.length < 3) continue;
    const ccw = ensureCCW(ring);
    const bh = hashOsmId(classified.building.osmId, 241);
    const awColor = awningPalette[Math.floor(bh * awningPalette.length) % awningPalette.length];

    for (let i = 0; i < ccw.length; i++) {
      const a = ccw[i];
      const b = ccw[(i + 1) % ccw.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 6.0) continue;
      const tx = dx / len;
      const tz = dz / len;
      const nx = dz / len;
      const nz = -dx / len;

      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const tipX = midX + nx * 1.68;
      const tipZ = midZ + nz * 1.68;
      if (playableBounds && !insidePlayable(tipX, tipZ, 0.25)) continue;
      if (roadGrid.isOnAsphalt(tipX, tipZ, 0.75)) continue;

      const edgeHash = hashOsmId(`${classified.building.osmId}:${i}`, 251);
      const awColor = awningPalette[Math.floor(edgeHash * awningPalette.length) % awningPalette.length];

      const awLen = Math.min(len - 1.2, 10.5);
      const halfAw = awLen * 0.5;
      const p0x = midX - tx * halfAw;
      const p0z = midZ - tz * halfAw;
      const p1x = midX + tx * halfAw;
      const p1z = midZ + tz * halfAw;
      const yTop = Math.min(3.04, classified.groundFloorHeightMeters - 0.94);
      const yBot = yTop - 0.46;
      const yValance = yBot - 0.22;

      // Top & underside awning cloth
      awningBuilder.addQuad(
        p0x + nx * 0.06, yTop, p0z + nz * 0.06,
        p1x + nx * 0.06, yTop, p1z + nz * 0.06,
        p1x + nx * 1.56, yBot, p1z + nz * 1.56,
        p0x + nx * 1.56, yBot, p0z + nz * 1.56,
        nx * 0.3, 0.95, nz * 0.3,
        0, 0, awLen * 0.5, 0, awLen * 0.5, 1, 0, 1,
        awColor[0], awColor[1], awColor[2],
      );
      awningBuilder.addQuad(
        p0x + nx * 1.56, yBot, p0z + nz * 1.56,
        p1x + nx * 1.56, yBot, p1z + nz * 1.56,
        p1x + nx * 0.06, yTop, p1z + nz * 0.06,
        p0x + nx * 0.06, yTop, p0z + nz * 0.06,
        -nx * 0.3, -0.95, -nz * 0.3,
        0, 0, awLen * 0.5, 0, awLen * 0.5, 1, 0, 1,
        awColor[0] * 0.72, awColor[1] * 0.72, awColor[2] * 0.72,
      );
      // Front vertical hanging hem/valance skirt
      awningBuilder.addQuad(
        p0x + nx * 1.56, yBot, p0z + nz * 1.56,
        p1x + nx * 1.56, yBot, p1z + nz * 1.56,
        p1x + nx * 1.56, yValance, p1z + nz * 1.56,
        p0x + nx * 1.56, yValance, p0z + nz * 1.56,
        nx, 0, nz,
        0, 0, awLen * 0.5, 0, awLen * 0.5, 0.28, 0, 0.28,
        awColor[0] * 0.85, awColor[1] * 0.85, awColor[2] * 0.85,
      );
      // Twin diagonal steel wall-bracket struts anchoring awning to facade
      for (const sOff of [-halfAw * 0.78, halfAw * 0.78]) {
        const bx = midX + tx * sOff;
        const bz = midZ + tz * sOff;
        awningBuilder.addQuad(
          bx + nx * 0.06, yTop - 0.56, bz + nz * 0.06,
          bx + nx * 1.48, yBot - 0.03, bz + nz * 1.48,
          bx + nx * 1.48, yBot + 0.03, bz + nz * 1.48,
          bx + nx * 0.06, yTop - 0.48, bz + nz * 0.06,
          tx, 0, tz,
          0, 0, 1, 0, 1, 0.1, 0, 0.1,
          0.25, 0.27, 0.29,
        );
      }
      bazaarAwnings += 1;

      // Place wooden Thela pushcart & Chai Dhaba stalls cleanly in front of commercial shopfronts
      if (bazaarAwnings % 3 === 0) {
        const cartX = midX + nx * 2.55;
        const cartZ = midZ + nz * 2.55;
        if (
          !isInHeroPlazaZone(cartX, cartZ) &&
          !roadGrid.isOnAsphalt(cartX, cartZ, 0.9) &&
          !buildingGrid.isNearOrInside(cartX, cartZ, 1.15) &&
          furnitureSpacing.tryClaim(cartX, cartZ, 15)
        ) {
          thelaCarts.push({
            x: cartX,
            y: 0.05,
            z: cartZ,
            yaw: Math.atan2(tx, tz),
            scale: 1,
          });
        }
      } else if (bazaarAwnings % 11 === 4) {
        const stallX = midX + nx * 2.35;
        const stallZ = midZ + nz * 2.35;
        if (
          !isInHeroPlazaZone(stallX, stallZ) &&
          !roadGrid.isOnAsphalt(stallX, stallZ, 1.05) &&
          !buildingGrid.isNearOrInside(stallX, stallZ, 1.15) &&
          stallSpacing.tryClaim(stallX, stallZ, 44)
        ) {
          chaiStalls.push({
            x: stallX,
            y: 0.05,
            z: stallZ,
            yaw: Math.atan2(nx, nz),
            scale: 1,
          });
        }
      }
    }
  }

  // 5. Green Line / Bus Shelters & Bazaar Thelas around OSM Bus Stops & Market POIs
  for (const lm of dataset.landmarks) {
    if (isInHeroPlazaZone(lm.localX, lm.localZ)) continue;
    if (lm.category === 'amenity:bus_station') {
      const sx = lm.localX;
      const sz = lm.localZ;
      if (
        !roadGrid.isOnAsphalt(sx, sz, 1.0) &&
        !buildingGrid.isNearOrInside(sx, sz, 1.2) &&
        furnitureSpacing.tryClaim(sx, sz, 18)
      ) {
        busShelters.push({ x: sx, y: 0.12, z: sz, yaw: 0, scale: 1 });
      }
    } else if (
      lm.category === 'amenity:marketplace' ||
      lm.category === 'shop:electronics' ||
      lm.category === 'shop:clothes'
    ) {
      const cx = lm.localX + 1.8;
      const cz = lm.localZ + 1.8;
      if (
        !roadGrid.isOnAsphalt(cx, cz, 1.0) &&
        !buildingGrid.isNearOrInside(cx, cz, 1.15) &&
        furnitureSpacing.tryClaim(cx, cz, 24)
      ) {
        thelaCarts.push({
          x: cx,
          y: 0.05,
          z: cz,
          yaw: hashOsmId(lm.osmId, 17) * Math.PI * 2,
          scale: 1,
        });
      }
    }
  }

  // Also place Saddar transit shelters along BRT & trunk/primary bus corridors where sidewalk clears buildings
  for (const road of dataset.roads) {
    if (!road.geometryValid || road.pointsLocal.length < 2) continue;
    const spec = roadSpecs.get(road.osmId)!;
    if (!spec.isBrt && spec.highwayClass !== 'trunk' && spec.highwayClass !== 'primary') continue;
    if (spec.sidewalkWidthMeters < 2.2) continue;
    const mid = road.pointsLocal[Math.floor(road.pointsLocal.length * 0.5)];
    const prev = road.pointsLocal[Math.max(0, Math.floor(road.pointsLocal.length * 0.5) - 1)];
    const dx = mid.x - prev.x;
    const dz = mid.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const nx = tz;
    const nz = -tx;
    const sx = mid.x + nx * (spec.carriagewayWidthMeters * 0.5 + spec.kerbWidthMeters + 1.15);
    const sz = mid.z + nz * (spec.carriagewayWidthMeters * 0.5 + spec.kerbWidthMeters + 1.15);
    if (
      !isInHeroPlazaZone(sx, sz) &&
      !roadGrid.isOnAsphalt(sx, sz, 0.75) &&
      !buildingGrid.isNearOrInside(sx, sz, 1.05) &&
      furnitureSpacing.tryClaim(sx, sz, 95)
    ) {
      busShelters.push({
        x: sx,
        y: spec.sidewalkY,
        z: sz,
        yaw: Math.atan2(-nx, -nz),
        scale: 1,
      });
    }
  }

  // 6. Catenary Overhead K-Electric Power Lines along Pole Chains & Cross-Street Spans
  const connectedPairs = new Set<string>();
  const poleDegree = new Int32Array(kElectricPoleRecords.length);

  const connectPolePair = (idxA: number, idxB: number, isCrossJumper: boolean) => {
    if (idxA === idxB) return;
    const key = idxA < idxB ? `${idxA}:${idxB}` : `${idxB}:${idxA}`;
    if (connectedPairs.has(key)) return;
    const pA = kElectricPoleRecords[idxA];
    const pB = kElectricPoleRecords[idxB];
    const dist = Math.hypot(pB.x - pA.x, pB.z - pA.z);
    if (dist < 10 || dist > 66) return;
    const mx = (pA.x + pB.x) * 0.5;
    const mz = (pA.z + pB.z) * 0.5;
    if (isInHeroPlazaZone(mx, mz)) return;
    if (buildingGrid.isNearOrInside(mx, mz, 0.35)) return;

    connectedPairs.add(key);
    poleDegree[idxA] += 1;
    poleDegree[idxB] += 1;
    overheadWireSpans += 1;

    // Align cross-arm wire offsets so phases never twist diagonally
    const signB = pA.tx * pB.tx + pA.tz * pB.tz >= 0 ? 1 : -1;
    const wireOffsets = isCrossJumper ? [0] : [-0.78, 0, 0.78];
    const baseSag = Math.min(0.62, dist * 0.014);

    for (const ox of wireOffsets) {
      const ax = pA.x + ox * pA.tz;
      const az = pA.z - ox * pA.tx;
      const bx = pB.x + ox * signB * pB.tz;
      const bz = pB.z - ox * signB * pB.tx;
      addCatenaryCableSpan(
        cableBuilder,
        ax, pA.y + 7.82, az,
        bx, pB.y + 7.82, bz,
        baseSag,
        0.025,
        0.13, 0.14, 0.16,
      );
    }

    // Bundled LT secondary cable line below cross-arm (classic Karachi street utility tangle)
    addCatenaryCableSpan(
      cableBuilder,
      pA.x, pA.y + 6.82, pA.z,
      pB.x, pB.y + 6.82, pB.z,
      baseSag * 1.28,
      0.036,
      0.1, 0.11, 0.13,
    );
  };

  // Connect consecutive poles along each road first
  for (let i = 0; i < kElectricPoleRecords.length - 1; i++) {
    if (kElectricPoleRecords[i].roadId === kElectricPoleRecords[i + 1].roadId) {
      connectPolePair(i, i + 1, false);
    }
  }
  // Bridge adjacent road-end/corner poles within 44m (up to degree 3)
  for (let i = 0; i < kElectricPoleRecords.length; i++) {
    if (poleDegree[i] >= 3) continue;
    const pA = kElectricPoleRecords[i];
    let bestJ = -1;
    let bestD = 44;
    for (let j = i + 1; j < kElectricPoleRecords.length; j++) {
      if (poleDegree[j] >= 3) continue;
      const key = `${i}:${j}`;
      if (connectedPairs.has(key)) continue;
      const d = Math.hypot(
        kElectricPoleRecords[j].x - pA.x,
        kElectricPoleRecords[j].z - pA.z,
      );
      if (d >= 12 && d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    if (bestJ !== -1) {
      connectPolePair(i, bestJ, bestD < 22);
    }
  }

  // 7. Authentic Karachi Compound Masonry Boundary Walls around Civic / Institutional / Mosque Parcels
  for (const lu of dataset.landUse) {
    if (excludedLandUseOsmIds.has(lu.osmId)) continue;
    if (lu.category !== 'civic' || !lu.isClosedPolygon || lu.pointsLocal.length < 3) continue;
    const clean = cleanRing(lu.pointsLocal);
    if (clean.length < 3) continue;
    const ccw = ensureCCW(clean);
    const area = Math.abs(signedAreaXZ(ccw));
    if (area < 320 || area > 42000) continue;

    let gatePlaced = false;
    for (let i = 0; i < ccw.length; i++) {
      const a = ccw[i];
      const b = ccw[(i + 1) % ccw.length];
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 3.5 || isInHeroPlazaZone(mx, mz)) continue;
      if (roadGrid.isOnAsphalt(mx, mz, 1.15) || buildingGrid.isNearOrInside(mx, mz, 0.45)) continue;

      const useGate = !gatePlaced && len >= 9.0;
      if (useGate) gatePlaced = true;
      compoundWallMeters += addMasonryWallSegment(
        compoundWallBuilder,
        a.x, a.z,
        b.x, b.z,
        1.55,
        0.84, 0.78, 0.67,
        useGate,
      );
    }
  }

  // Also add setback compound walls around standalone mosques & civic institutions clear of roads
  for (const classified of classifiedMap.values()) {
    if (
      classified.typology !== 'civic_institutional' &&
      classified.typology !== 'neighborhood_mosque'
    ) {
      continue;
    }
    if (classified.building.areaSqMeters < 260) continue;
    const ring = cleanRing(classified.building.footprintLocal);
    if (ring.length < 3) continue;
    const ccw = ensureCCW(ring);
    const setback = 3.1;
    let gatePlaced = false;
    for (let i = 0; i < ccw.length; i++) {
      const a = ccw[i];
      const b = ccw[(i + 1) % ccw.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 7.0) continue;
      const nx = dz / len;
      const nz = -dx / len;
      const waX = a.x + nx * setback;
      const waZ = a.z + nz * setback;
      const wbX = b.x + nx * setback;
      const wbZ = b.z + nz * setback;
      const mx = (waX + wbX) * 0.5;
      const mz = (waZ + wbZ) * 0.5;
      if (isInHeroPlazaZone(mx, mz)) continue;
      if (
        roadGrid.isOnAsphalt(mx, mz, 1.45) ||
        roadGrid.isOnAsphalt(waX, waZ, 1.1) ||
        roadGrid.isOnAsphalt(wbX, wbZ, 1.1) ||
        buildingGrid.isNearOrInside(mx, mz, 0.85)
      ) {
        continue;
      }
      const useGate = !gatePlaced && len >= 9.5;
      if (useGate) gatePlaced = true;
      compoundWallMeters += addMasonryWallSegment(
        compoundWallBuilder,
        waX, waZ,
        wbX, wbZ,
        classified.typology === 'neighborhood_mosque' ? 1.45 : 1.65,
        0.88, 0.84, 0.76,
        useGate,
      );
    }
  }

  // 8. Soaring Karachi Kites (Cheel birds) circling above Empress Market & Jehangir Park
  const birds: BirdOrbitSpec[] = [];
  const birdAnchors: Array<[number, number]> = [
    [0, 0], // Empress Market Clock Tower
    [-207, 30], // Jehangir Park
    [540, 43], // St. Patrick's Cathedral
    [-328, 114], // St. Andrew's Church
    [-160, -140], // Bohri Bazaar / Rainbow Centre
  ];
  for (let i = 0; i < 18; i++) {
    const [ax, az] = birdAnchors[i % birdAnchors.length];
    const h = hashOsmId(`bird:${i}`, 71);
    birds.push({
      centerX: ax + (h - 0.5) * 40,
      centerZ: az + (hashOsmId(`bird:${i}`, 97) - 0.5) * 40,
      radius: 26 + h * 34,
      altitudeY: 42 + (i % 5) * 7 + h * 8,
      angularSpeed: (i % 2 === 0 ? 1 : -1) * (0.14 + h * 0.08),
      phase: (i / 18) * Math.PI * 2,
      scale: 0.9 + h * 0.45,
    });
  }

  const outNeemTrees = filterPropsInBounds(neemTrees);
  const outDatePalms = filterPropsInBounds(datePalms);
  const outShrubs = filterPropsInBounds(shrubs);
  const outKElectricPoles = filterPropsInBounds(kElectricPoles);
  const outBoulevardStreetLamps = filterPropsInBounds(boulevardStreetLamps);
  const outLocalStreetLampHeads = filterPropsInBounds(localStreetLampHeads);
  const outStreetLampAnchors = filterPropsInBounds(streetLampAnchors);
  const outTransformers = filterPropsInBounds(transformers);
  const outRoadBarriers = filterPropsInBounds(roadBarriers);
  const outTrafficSignals = filterPropsInBounds(trafficSignals);
  const outBusShelters = filterPropsInBounds(busShelters);
  const outThelaCarts = filterPropsInBounds(thelaCarts);
  const outChaiStalls = filterPropsInBounds(chaiStalls);
  const outParkBenches = filterPropsInBounds(parkBenches);
  const outBollardBins = filterPropsInBounds(bollardBins);
  const outParkedRickshaws = filterPropsInBounds(parkedRickshaws);
  const outParkedChingchis = filterPropsInBounds(parkedChingchis);
  const outParkedSedans = filterPropsInBounds(parkedSedans);
  const outParkedVans = filterPropsInBounds(parkedVans);
  const outParkedMotorcycles = filterPropsInBounds(parkedMotorcycles);

  return {
    parkTurf: parkTurfBuilder.toBuffer(),
    parkCurb: parkCurbBuilder.toBuffer(),
    waterwayChannel: waterwayBuilder.toBuffer(),
    bazaarAwning: awningBuilder.toBuffer(),
    overheadCables: cableBuilder.toBuffer(),
    compoundWalls: compoundWallBuilder.toBuffer(),
    neemTrees: outNeemTrees,
    datePalms: outDatePalms,
    shrubs: outShrubs,
    kElectricPoles: outKElectricPoles,
    boulevardStreetLamps: outBoulevardStreetLamps,
    localStreetLampHeads: outLocalStreetLampHeads,
    streetLampAnchors: outStreetLampAnchors,
    transformers: outTransformers,
    roadBarriers: outRoadBarriers,
    trafficSignals: outTrafficSignals,
    busShelters: outBusShelters,
    thelaCarts: outThelaCarts,
    chaiStalls: outChaiStalls,
    parkBenches: outParkBenches,
    bollardBins: outBollardBins,
    parkedRickshaws: outParkedRickshaws,
    parkedChingchis: outParkedChingchis,
    parkedSedans: outParkedSedans,
    parkedVans: outParkedVans,
    parkedMotorcycles: outParkedMotorcycles,
    trafficRoutes,
    birds,
    stats: {
      parksRendered,
      waterwaysRendered,
      neemTrees: outNeemTrees.length,
      datePalms: outDatePalms.length,
      shrubs: outShrubs.length,
      kElectricPoles: outKElectricPoles.length,
      boulevardStreetLamps: outBoulevardStreetLamps.length,
      overheadWireSpans,
      transformers: outTransformers.length,
      roadBarriers: outRoadBarriers.length,
      trafficSignals: outTrafficSignals.length,
      busShelters: outBusShelters.length,
      thelaCarts: outThelaCarts.length,
      chaiStalls: outChaiStalls.length,
      parkBenches: outParkBenches.length,
      bollardBins: outBollardBins.length,
      bazaarAwnings,
      compoundWallMeters: Math.round(compoundWallMeters),
      parkedVehicles:
        outParkedRickshaws.length +
        outParkedChingchis.length +
        outParkedSedans.length +
        outParkedVans.length +
        outParkedMotorcycles.length,
      animatedTrafficVehicles: trafficRoutes.length,
      soaringBirds: birds.length,
    },
  };
}
