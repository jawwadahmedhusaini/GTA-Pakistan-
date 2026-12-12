import * as THREE from 'three';
import type { LocalBounds2D, LocalPoint2D, ProcessedMapDataset } from '../../map/geospatialTypes';
import { isPointInsideBounds } from '../../map/geometryClipping';
import {
  classifyAllUrbanBuildings,
  hashOsmId,
  type ClassifiedUrbanBuilding,
  type UrbanParapetStyle,
} from './karachiBuildingClassifier';
import type { UrbanBucketName } from './UrbanMaterials';

export interface UrbanBucketGeometryBuffer {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
}

export interface UrbanTileGeometryData {
  tileKey: string;
  tileX: number;
  tileZ: number;
  buildingCount: number;
  buckets: Partial<Record<UrbanBucketName, UrbanBucketGeometryBuffer>>;
}

export interface UrbanFabricSolveStats {
  totalUrbanBuildings: number;
  excludedLandmarks: number;
  osmVerifiedCount: number;
  typologyEstimatedCount: number;
  tileCount: number;
  totalTriangles: number;
  typologyCounts: Record<string, number>;
}

export interface UrbanFabricSolveResult {
  tiles: UrbanTileGeometryData[];
  metadataByOsmId: Map<string, ClassifiedUrbanBuilding>;
  stats: UrbanFabricSolveStats;
}

class BucketAccumulator {
  public readonly positions: number[] = [];
  public readonly normals: number[] = [];
  public readonly uvs: number[] = [];
  public readonly colors: number[] = [];
  public readonly indices: number[] = [];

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
    this.colors.push(r, g, b);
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

  public addOrientedBox(
    cx: number,
    cy: number,
    cz: number,
    tx: number,
    tz: number,
    nx: number,
    nz: number,
    width: number,
    height: number,
    depth: number,
    uvScale: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const hw = width * 0.5;
    const hh = height * 0.5;
    const hd = depth * 0.5;

    // Local frame: U = (tx, 0, tz), V = (0, 1, 0), W = (nx, 0, nz)
    const pt = (su: number, sy: number, sw: number): [number, number, number] => [
      cx + tx * (su * hw) + nx * (sw * hd),
      cy + sy * hh,
      cz + tz * (su * hw) + nz * (sw * hd),
    ];

    const p001 = pt(-1, -1, 1);
    const p101 = pt(1, -1, 1);
    const p111 = pt(1, 1, 1);
    const p011 = pt(-1, 1, 1);

    const p000 = pt(-1, -1, -1);
    const p100 = pt(1, -1, -1);
    const p110 = pt(1, 1, -1);
    const p010 = pt(-1, 1, -1);

    // Front (+W)
    this.addQuad(
      p001[0], p001[1], p001[2],
      p101[0], p101[1], p101[2],
      p111[0], p111[1], p111[2],
      p011[0], p011[1], p011[2],
      nx, 0, nz,
      0, 0, width * uvScale, 0, width * uvScale, height * uvScale, 0, height * uvScale,
      r, g, b,
    );
    // Back (-W)
    this.addQuad(
      p100[0], p100[1], p100[2],
      p000[0], p000[1], p000[2],
      p010[0], p010[1], p010[2],
      p110[0], p110[1], p110[2],
      -nx, 0, -nz,
      0, 0, width * uvScale, 0, width * uvScale, height * uvScale, 0, height * uvScale,
      r, g, b,
    );
    // Right (+U)
    this.addQuad(
      p101[0], p101[1], p101[2],
      p100[0], p100[1], p100[2],
      p110[0], p110[1], p110[2],
      p111[0], p111[1], p111[2],
      tx, 0, tz,
      0, 0, depth * uvScale, 0, depth * uvScale, height * uvScale, 0, height * uvScale,
      r, g, b,
    );
    // Left (-U)
    this.addQuad(
      p000[0], p000[1], p000[2],
      p001[0], p001[1], p001[2],
      p011[0], p011[1], p011[2],
      p010[0], p010[1], p010[2],
      -tx, 0, -tz,
      0, 0, depth * uvScale, 0, depth * uvScale, height * uvScale, 0, height * uvScale,
      r, g, b,
    );
    // Top (+Y)
    this.addQuad(
      p011[0], p011[1], p011[2],
      p111[0], p111[1], p111[2],
      p110[0], p110[1], p110[2],
      p010[0], p010[1], p010[2],
      0, 1, 0,
      0, 0, width * uvScale, 0, width * uvScale, depth * uvScale, 0, depth * uvScale,
      r, g, b,
    );
    // Bottom (-Y)
    this.addQuad(
      p000[0], p000[1], p000[2],
      p100[0], p100[1], p100[2],
      p101[0], p101[1], p101[2],
      p001[0], p001[1], p001[2],
      0, -1, 0,
      0, 0, width * uvScale, 0, width * uvScale, depth * uvScale, 0, depth * uvScale,
      r, g, b,
    );
  }

  /**
   * 5-face projecting wall element (omits buried back -W face against parent wall).
   */
  public addWallAttachedBox(
    cx: number,
    cy: number,
    cz: number,
    tx: number,
    tz: number,
    nx: number,
    nz: number,
    width: number,
    height: number,
    depth: number,
    uvScale: number,
    r: number,
    g: number,
    b: number,
    includeBottom: boolean = true,
  ): void {
    const hw = width * 0.5;
    const hh = height * 0.5;
    const hd = depth * 0.5;
    const pt = (su: number, sy: number, sw: number): [number, number, number] => [
      cx + tx * (su * hw) + nx * (sw * hd),
      cy + sy * hh,
      cz + tz * (su * hw) + nz * (sw * hd),
    ];

    const p001 = pt(-1, -1, 1);
    const p101 = pt(1, -1, 1);
    const p111 = pt(1, 1, 1);
    const p011 = pt(-1, 1, 1);
    const p000 = pt(-1, -1, -1);
    const p100 = pt(1, -1, -1);
    const p110 = pt(1, 1, -1);
    const p010 = pt(-1, 1, -1);

    this.addQuad(
      p001[0], p001[1], p001[2],
      p101[0], p101[1], p101[2],
      p111[0], p111[1], p111[2],
      p011[0], p011[1], p011[2],
      nx, 0, nz,
      0, 0, width * uvScale, 0, width * uvScale, height * uvScale, 0, height * uvScale,
      r, g, b,
    );
    this.addQuad(
      p101[0], p101[1], p101[2],
      p100[0], p100[1], p100[2],
      p110[0], p110[1], p110[2],
      p111[0], p111[1], p111[2],
      tx, 0, tz,
      0, 0, depth * uvScale, 0, depth * uvScale, height * uvScale, 0, height * uvScale,
      r, g, b,
    );
    this.addQuad(
      p000[0], p000[1], p000[2],
      p001[0], p001[1], p001[2],
      p011[0], p011[1], p011[2],
      p010[0], p010[1], p010[2],
      -tx, 0, -tz,
      0, 0, depth * uvScale, 0, depth * uvScale, height * uvScale, 0, height * uvScale,
      r, g, b,
    );
    this.addQuad(
      p011[0], p011[1], p011[2],
      p111[0], p111[1], p111[2],
      p110[0], p110[1], p110[2],
      p010[0], p010[1], p010[2],
      0, 1, 0,
      0, 0, width * uvScale, 0, width * uvScale, depth * uvScale, 0, depth * uvScale,
      r, g, b,
    );
    if (includeBottom) {
      this.addQuad(
        p000[0], p000[1], p000[2],
        p100[0], p100[1], p100[2],
        p101[0], p101[1], p101[2],
        p001[0], p001[1], p001[2],
        0, -1, 0,
        0, 0, width * uvScale, 0, width * uvScale, depth * uvScale, 0, depth * uvScale,
        r, g, b,
      );
    }
  }

  public addFrontQuad(
    cx: number,
    cy: number,
    cz: number,
    tx: number,
    tz: number,
    nx: number,
    nz: number,
    width: number,
    height: number,
    uvScale: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const hw = width * 0.5;
    const hh = height * 0.5;
    this.addQuad(
      cx - tx * hw, cy - hh, cz - tz * hw,
      cx + tx * hw, cy - hh, cz + tz * hw,
      cx + tx * hw, cy + hh, cz + tz * hw,
      cx - tx * hw, cy + hh, cz - tz * hw,
      nx, 0, nz,
      0, 0, width * uvScale, 0, width * uvScale, height * uvScale, 0, height * uvScale,
      r, g, b,
    );
  }

  public addAtlasFrontQuad(
    cx: number,
    cy: number,
    cz: number,
    tx: number,
    tz: number,
    nx: number,
    nz: number,
    width: number,
    height: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const hw = width * 0.5;
    const hh = height * 0.5;
    this.addQuad(
      cx - tx * hw, cy - hh, cz - tz * hw,
      cx + tx * hw, cy - hh, cz + tz * hw,
      cx + tx * hw, cy + hh, cz + tz * hw,
      cx - tx * hw, cy + hh, cz - tz * hw,
      nx, 0, nz,
      u0, v0, u1, v0, u1, v1, u0, v1,
      r, g, b,
    );
  }

  public addUnitFrontTexturedBox(
    cx: number,
    cy: number,
    cz: number,
    tx: number,
    tz: number,
    nx: number,
    nz: number,
    width: number,
    height: number,
    depth: number,
    uvScale: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const hw = width * 0.5;
    const hh = height * 0.5;
    const hd = depth * 0.5;
    const pt = (su: number, sy: number, sw: number): [number, number, number] => [
      cx + tx * (su * hw) + nx * (sw * hd),
      cy + sy * hh,
      cz + tz * (su * hw) + nz * (sw * hd),
    ];

    const p001 = pt(-1, -1, 1);
    const p101 = pt(1, -1, 1);
    const p111 = pt(1, 1, 1);
    const p011 = pt(-1, 1, 1);
    const p000 = pt(-1, -1, -1);
    const p100 = pt(1, -1, -1);
    const p110 = pt(1, 1, -1);
    const p010 = pt(-1, 1, -1);

    // Front (+W) mapped 0..1 across the full condenser / unit texture
    this.addQuad(
      p001[0], p001[1], p001[2],
      p101[0], p101[1], p101[2],
      p111[0], p111[1], p111[2],
      p011[0], p011[1], p011[2],
      nx, 0, nz,
      0.02, 0.02, 0.98, 0.02, 0.98, 0.98, 0.02, 0.98,
      r, g, b,
    );
    // Side/Top/Bottom casing edges use solid corner sample UV (0.04, 0.04)
    this.addQuad(
      p101[0], p101[1], p101[2],
      p100[0], p100[1], p100[2],
      p110[0], p110[1], p110[2],
      p111[0], p111[1], p111[2],
      tx, 0, tz,
      0.03, 0.03, 0.08, 0.03, 0.08, 0.08, 0.03, 0.08,
      r * 0.92, g * 0.92, b * 0.92,
    );
    this.addQuad(
      p000[0], p000[1], p000[2],
      p001[0], p001[1], p001[2],
      p011[0], p011[1], p011[2],
      p010[0], p010[1], p010[2],
      -tx, 0, -tz,
      0.03, 0.03, 0.08, 0.03, 0.08, 0.08, 0.03, 0.08,
      r * 0.92, g * 0.92, b * 0.92,
    );
    this.addQuad(
      p011[0], p011[1], p011[2],
      p111[0], p111[1], p111[2],
      p110[0], p110[1], p110[2],
      p010[0], p010[1], p010[2],
      0, 1, 0,
      0.03, 0.03, 0.08 * uvScale, 0.03, 0.08 * uvScale, 0.08, 0.03, 0.08,
      r * 0.95, g * 0.95, b * 0.95,
    );
    this.addQuad(
      p000[0], p000[1], p000[2],
      p100[0], p100[1], p100[2],
      p101[0], p101[1], p101[2],
      p001[0], p001[1], p001[2],
      0, -1, 0,
      0.03, 0.03, 0.08, 0.03, 0.08, 0.08, 0.03, 0.08,
      r * 0.85, g * 0.85, b * 0.85,
    );
  }

  public addCylinder(
    cx: number,
    yBase: number,
    cz: number,
    radiusBottom: number,
    radiusTop: number,
    height: number,
    segments: number,
    uvScale: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const yTop = yBase + height;
    const step = (Math.PI * 2) / segments;
    const ringBot: [number, number][] = [];
    const ringTop: [number, number][] = [];
    for (let i = 0; i <= segments; i++) {
      const a = i * step;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ringBot.push([cx + ca * radiusBottom, cz + sa * radiusBottom]);
      ringTop.push([cx + ca * radiusTop, cz + sa * radiusTop]);
    }

    for (let i = 0; i < segments; i++) {
      const [bx0, bz0] = ringBot[i];
      const [bx1, bz1] = ringBot[i + 1];
      const [tx0, tz0] = ringTop[i];
      const [tx1, tz1] = ringTop[i + 1];

      const midA = (i + 0.5) * step;
      const nx = Math.cos(midA);
      const nz = Math.sin(midA);
      const u0 = (i / segments) * (Math.PI * 2 * radiusBottom) * uvScale;
      const u1 = ((i + 1) / segments) * (Math.PI * 2 * radiusBottom) * uvScale;

      // Outward radial quad: ensure winding matches (nx, 0, nz)
      const i0 = this.addVertex(bx0, yBase, bz0, nx, 0, nz, u0, 0, r, g, b);
      const i1 = this.addVertex(tx0, yTop, tz0, nx, 0, nz, u0, height * uvScale, r, g, b);
      const i2 = this.addVertex(tx1, yTop, tz1, nx, 0, nz, u1, height * uvScale, r, g, b);
      const i3 = this.addVertex(bx1, yBase, bz1, nx, 0, nz, u1, 0, r, g, b);

      // Check cross product vs (nx, 0, nz)
      const e1x = tx0 - bx0;
      const e1y = height;
      const e1z = tz0 - bz0;
      const e2x = tx1 - bx0;
      const e2y = height;
      const e2z = tz1 - bz0;
      const cnx = e1y * e2z - e1z * e2y;
      const cnz = e1x * e2y - e1y * e2x;
      if (cnx * nx + cnz * nz >= 0) {
        this.indices.push(i0, i1, i2, i0, i2, i3);
      } else {
        this.indices.push(i0, i2, i1, i0, i3, i2);
      }

      if (radiusTop > 0.01) {
        const tc = this.addVertex(cx, yTop, cz, 0, 1, 0, 0, 0, r, g, b);
        const ta = this.addVertex(tx0, yTop, tz0, 0, 1, 0, tx0 * uvScale, tz0 * uvScale, r, g, b);
        const tb = this.addVertex(tx1, yTop, tz1, 0, 1, 0, tx1 * uvScale, tz1 * uvScale, r, g, b);
        const crossY = (tx0 - cx) * (tz1 - cz) - (tz0 - cz) * (tx1 - cx);
        if (crossY < 0) {
          this.indices.push(tc, ta, tb);
        } else {
          this.indices.push(tc, tb, ta);
        }
      }
    }
  }

  public addDome(
    cx: number,
    yBase: number,
    cz: number,
    radius: number,
    height: number,
    segments: number,
    rings: number,
    r: number,
    g: number,
    b: number,
  ): void {
    for (let ring = 0; ring < rings; ring++) {
      const t0 = (ring / rings) * (Math.PI * 0.5);
      const t1 = ((ring + 1) / rings) * (Math.PI * 0.5);
      const rad0 = Math.cos(t0) * radius;
      const rad1 = Math.cos(t1) * radius;
      const y0 = yBase + Math.sin(t0) * height;
      const y1 = yBase + Math.sin(t1) * height;

      for (let s = 0; s < segments; s++) {
        const a0 = (s / segments) * Math.PI * 2;
        const a1 = ((s + 1) / segments) * Math.PI * 2;
        const midA = (a0 + a1) * 0.5;
        const midT = (t0 + t1) * 0.5;
        const nx = Math.cos(midT) * Math.cos(midA);
        const ny = Math.sin(midT);
        const nz = Math.cos(midT) * Math.sin(midA);

        const p00: [number, number, number] = [cx + Math.cos(a0) * rad0, y0, cz + Math.sin(a0) * rad0];
        const p10: [number, number, number] = [cx + Math.cos(a1) * rad0, y0, cz + Math.sin(a1) * rad0];
        const p11: [number, number, number] = [cx + Math.cos(a1) * rad1, y1, cz + Math.sin(a1) * rad1];
        const p01: [number, number, number] = [cx + Math.cos(a0) * rad1, y1, cz + Math.sin(a0) * rad1];

        const i0 = this.addVertex(p00[0], p00[1], p00[2], nx, ny, nz, s / segments, ring / rings, r, g, b);
        const i1 = this.addVertex(p01[0], p01[1], p01[2], nx, ny, nz, s / segments, (ring + 1) / rings, r, g, b);
        const i2 = this.addVertex(p11[0], p11[1], p11[2], nx, ny, nz, (s + 1) / segments, (ring + 1) / rings, r, g, b);
        const i3 = this.addVertex(p10[0], p10[1], p10[2], nx, ny, nz, (s + 1) / segments, ring / rings, r, g, b);

        // Verify outward winding
        const e1x = p01[0] - p00[0];
        const e1y = p01[1] - p00[1];
        const e1z = p01[2] - p00[2];
        const e2x = p11[0] - p00[0];
        const e2y = p11[1] - p00[1];
        const e2z = p11[2] - p00[2];
        const cnx = e1y * e2z - e1z * e2y;
        const cny = e1z * e2x - e1x * e2z;
        const cnz = e1x * e2y - e1y * e2x;
        if (cnx * nx + cny * ny + cnz * nz >= 0) {
          this.indices.push(i0, i1, i2, i0, i2, i3);
        } else {
          this.indices.push(i0, i2, i1, i0, i3, i2);
        }
      }
    }
  }

  public toBuffer(): UrbanBucketGeometryBuffer | undefined {
    if (this.indices.length === 0) return undefined;
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      colors: new Float32Array(this.colors),
      indices: new Uint32Array(this.indices),
    };
  }
}

class TileAccumulator {
  public buildingCount = 0;
  public readonly buckets = new Map<UrbanBucketName, BucketAccumulator>();

  constructor(
    public readonly tileKey: string,
    public readonly tileX: number,
    public readonly tileZ: number,
    public readonly clipBounds: LocalBounds2D | null = null,
  ) {}

  public get(name: UrbanBucketName): BucketAccumulator {
    let b = this.buckets.get(name);
    if (!b) {
      b = new BucketAccumulator(this.clipBounds);
      this.buckets.set(name, b);
    }
    return b;
  }
}

function isEdgeOnClipBoundary(
  a: LocalPoint2D,
  b: LocalPoint2D,
  bounds?: LocalBounds2D | null,
  eps: number = 0.06,
): boolean {
  if (!bounds) return false;
  return (
    (Math.abs(a.x - bounds.minX) <= eps && Math.abs(b.x - bounds.minX) <= eps) ||
    (Math.abs(a.x - bounds.maxX) <= eps && Math.abs(b.x - bounds.maxX) <= eps) ||
    (Math.abs(a.z - bounds.minZ) <= eps && Math.abs(b.z - bounds.minZ) <= eps) ||
    (Math.abs(a.z - bounds.maxZ) <= eps && Math.abs(b.z - bounds.maxZ) <= eps)
  );
}

function cleanPolygonRing(points: LocalPoint2D[]): LocalPoint2D[] {
  const out: LocalPoint2D[] = [];
  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.z)) continue;
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > 0.14) {
      out.push({ x: pt.x, z: pt.z });
    }
  }
  if (
    out.length > 2 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].z - out[out.length - 1].z) <= 0.14
  ) {
    out.pop();
  }
  return out;
}

function computeSignedAreaXZ(ring: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

function normalizeRingWinding(ring: LocalPoint2D[], ccwInXZ: boolean): LocalPoint2D[] {
  const area = computeSignedAreaXZ(ring);
  const isCCW = area > 0;
  if (isCCW === ccwInXZ) return ring;
  return [...ring].reverse();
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

function distPointToRingSq(px: number, pz: number, ring: LocalPoint2D[]): number {
  let minSq = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    let cx = a.x;
    let cz = a.z;
    if (lenSq > 1e-6) {
      const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (pz - a.z) * vz) / lenSq));
      cx = a.x + vx * t;
      cz = a.z + vz * t;
    }
    const dx = px - cx;
    const dz = pz - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return minSq;
}

function isBoxInsideFootprint(
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  margin: number,
  outer: LocalPoint2D[],
  holes: LocalPoint2D[][],
): boolean {
  const testPts: Array<[number, number]> = [
    [cx, cz],
    [cx - halfW, cz - halfD],
    [cx + halfW, cz - halfD],
    [cx + halfW, cz + halfD],
    [cx - halfW, cz + halfD],
    [cx, cz - halfD],
    [cx + halfW, cz],
    [cx, cz + halfD],
    [cx - halfW, cz],
  ];
  const marginSq = margin * margin;
  for (const [px, pz] of testPts) {
    if (!pointInRingXZ(px, pz, outer)) return false;
    if (distPointToRingSq(px, pz, outer) < marginSq) return false;
    for (const h of holes) {
      if (pointInRingXZ(px, pz, h)) return false;
      if (distPointToRingSq(px, pz, h) < marginSq) return false;
    }
  }
  return true;
}

function findSafeRoofSpot(
  outer: LocalPoint2D[],
  holes: LocalPoint2D[][],
  halfW: number,
  halfD: number,
  margin: number,
  centroidX: number,
  centroidZ: number,
  seedHash: number,
  offsetRadius: number = 0,
): LocalPoint2D | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of outer) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  const candidates: LocalPoint2D[] = [];
  if (offsetRadius > 0) {
    for (let k = 0; k < 8; k++) {
      const ang = seedHash * Math.PI * 2 + (k / 8) * Math.PI * 2;
      candidates.push({
        x: centroidX + Math.cos(ang) * offsetRadius,
        z: centroidZ + Math.sin(ang) * offsetRadius,
      });
    }
  }
  candidates.push({ x: centroidX, z: centroidZ });

  // Sample interior points + vertex-inset points for L/U-shaped footprints
  for (let i = 0; i < outer.length; i++) {
    const p = outer[i];
    const mx = p.x * 0.45 + centroidX * 0.55;
    const mz = p.z * 0.45 + centroidZ * 0.55;
    candidates.push({ x: mx, z: mz });
  }
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  for (const gx of [0.25, 0.5, 0.75]) {
    for (const gz of [0.25, 0.5, 0.75]) {
      candidates.push({ x: minX + spanX * gx, z: minZ + spanZ * gz });
    }
  }

  for (const c of candidates) {
    if (isBoxInsideFootprint(c.x, c.z, halfW, halfD, margin, outer, holes)) {
      return c;
    }
  }
  return null;
}

function wallMaterialBucket(
  key: ClassifiedUrbanBuilding['wallMaterialKey'],
): UrbanBucketName {
  switch (key) {
    case 'ochreStone':
      return 'wallOchreStone';
    case 'terracottaPlaster':
      return 'wallTerracottaPlaster';
    case 'redBrick':
      return 'wallRedBrick';
    case 'modernConcrete':
      return 'wallModernConcrete';
    case 'mosqueIvory':
      return 'wallMosqueIvory';
    case 'warmPlaster':
    default:
      return 'wallWarmPlaster';
  }
}

function addWallRingBand(
  acc: BucketAccumulator,
  ring: LocalPoint2D[],
  yBottom: number,
  yTop: number,
  uvScale: number,
  r: number,
  g: number,
  b: number,
): void {
  for (let i = 0; i < ring.length; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % ring.length];
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    // For CCW in (X, Z), outward normal is (dz / len, -dx / len)
    const nx = dz / len;
    const nz = -dx / len;
    acc.addQuad(
      p0.x, yBottom, p0.z,
      p0.x, yTop, p0.z,
      p1.x, yTop, p1.z,
      p1.x, yBottom, p1.z,
      nx, 0, nz,
      0, yBottom * uvScale,
      0, yTop * uvScale,
      len * uvScale, yTop * uvScale,
      len * uvScale, yBottom * uvScale,
      r, g, b,
    );
  }
}

function addRoofCap(
  acc: BucketAccumulator,
  outer: LocalPoint2D[],
  holes: LocalPoint2D[][],
  y: number,
  uvScale: number,
  r: number,
  g: number,
  b: number,
): void {
  const contour = outer.map((p) => new THREE.Vector2(p.x, p.z));
  const holeVecs = holes.map((h) => h.map((p) => new THREE.Vector2(p.x, p.z)));
  const triangles = THREE.ShapeUtils.triangulateShape(contour, holeVecs);
  if (triangles.length === 0) return;

  const allPts: LocalPoint2D[] = [...outer];
  for (const h of holes) {
    allPts.push(...h);
  }

  for (const [ia, ib, ic] of triangles) {
    const pa = allPts[ia];
    const pb = allPts[ib];
    const pc = allPts[ic];
    if (!pa || !pb || !pc) continue;

    const va = acc.addVertex(pa.x, y, pa.z, 0, 1, 0, pa.x * uvScale, pa.z * uvScale, r, g, b);
    const vb = acc.addVertex(pb.x, y, pb.z, 0, 1, 0, pb.x * uvScale, pb.z * uvScale, r, g, b);
    const vc = acc.addVertex(pc.x, y, pc.z, 0, 1, 0, pc.x * uvScale, pc.z * uvScale, r, g, b);

    // Ensure upward +Y normal: ((pb - pa) x (pc - pa)).y > 0
    const crossY = (pb.z - pa.z) * (pc.x - pa.x) - (pb.x - pa.x) * (pc.z - pa.z);
    if (crossY >= 0) {
      acc.addTri(va, vb, vc);
    } else {
      acc.addTri(va, vc, vb);
    }
  }
}

function addPerimeterParapet(
  tile: TileAccumulator,
  ring: LocalPoint2D[],
  roofY: number,
  parapetH: number,
  parapetStyle: UrbanParapetStyle,
  wallBucketName: UrbanBucketName,
  r: number,
  g: number,
  b: number,
  outerSign: number,
): void {
  const wallAcc = tile.get(wallBucketName);
  const trimAcc = tile.get('facadeTrimConcrete');
  const railingAcc = tile.get('balconyRailing');
  const copingH = 0.14;
  const thickness = 0.28;

  for (let i = 0; i < ring.length; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % ring.length];
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.45) continue;

    const tx = dx / len;
    const tz = dz / len;
    const nx = (dz / len) * outerSign;
    const nz = (-dx / len) * outerSign;

    const mx = (p0.x + p1.x) * 0.5 - nx * (thickness * 0.5);
    const mz = (p0.z + p1.z) * 0.5 - nz * (thickness * 0.5);

    if (parapetStyle === 'balustrade_rails' && len >= 3.0) {
      // Lower masonry dwarf curb + wrought-iron rooftop balustrade + corner piers
      const dwarfH = Math.max(0.28, parapetH * 0.36);
      wallAcc.addWallAttachedBox(
        mx,
        roofY + dwarfH * 0.5,
        mz,
        tx,
        tz,
        nx,
        nz,
        len + 0.04,
        dwarfH,
        thickness,
        0.24,
        r * 0.96,
        g * 0.96,
        b * 0.96,
        false,
      );
      const railH = Math.max(0.45, parapetH - dwarfH);
      railingAcc.addAtlasFrontQuad(
        mx + nx * (thickness * 0.45),
        roofY + dwarfH + railH * 0.5,
        mz + nz * (thickness * 0.45),
        tx,
        tz,
        nx,
        nz,
        len - 0.3,
        railH,
        0,
        0,
        len * 0.65,
        1,
        0.84,
        0.86,
        0.84,
      );
      const pierStep = Math.max(1, Math.min(5, Math.floor(len / 5.5)));
      for (let p = 0; p <= pierStep; p++) {
        const px = p0.x + tx * ((p / pierStep) * len) - nx * (thickness * 0.5);
        const pz = p0.z + tz * ((p / pierStep) * len) - nz * (thickness * 0.5);
        trimAcc.addWallAttachedBox(
          px,
          roofY + parapetH * 0.55,
          pz,
          tx,
          tz,
          nx,
          nz,
          0.34,
          parapetH * 1.1,
          thickness + 0.08,
          0.26,
          0.93,
          0.91,
          0.88,
          false,
        );
      }
      continue;
    }

    const solidH =
      parapetStyle === 'stepped_crown' && len >= 7.5 && i % 2 === 0
        ? parapetH + 0.38
        : parapetH;
    const bodyTop = roofY + solidH - copingH;
    const copingTop = roofY + solidH;

    wallAcc.addWallAttachedBox(
      mx,
      roofY + (solidH - copingH) * 0.5,
      mz,
      tx,
      tz,
      nx,
      nz,
      len + 0.04,
      Math.max(0.15, bodyTop - roofY),
      thickness,
      0.24,
      r * 0.96,
      g * 0.96,
      b * 0.96,
      false,
    );

    trimAcc.addWallAttachedBox(
      mx,
      copingTop - copingH * 0.5,
      mz,
      tx,
      tz,
      nx,
      nz,
      len + 0.08,
      copingH,
      thickness + 0.08,
      0.28,
      0.95,
      0.93,
      0.9,
      false,
    );

    // Alternating crenellated historic merlons / ornamental parapet piers
    if (parapetStyle === 'crenellated_historic' && len >= 4.0) {
      const merlonCount = Math.min(8, Math.max(2, Math.floor(len / 2.2)));
      for (let m = 0; m < merlonCount; m++) {
        const frac = (m + 0.5) / merlonCount;
        const mpx = p0.x + tx * (frac * len) - nx * (thickness * 0.5);
        const mpz = p0.z + tz * (frac * len) - nz * (thickness * 0.5);
        trimAcc.addWallAttachedBox(
          mpx,
          copingTop + 0.16,
          mpz,
          tx,
          tz,
          nx,
          nz,
          0.62,
          0.32,
          thickness + 0.04,
          0.26,
          0.93 * r,
          0.91 * g,
          0.88 * b,
          false,
        );
      }
    } else if (parapetStyle === 'stepped_crown' && len >= 9.0 && i === 0) {
      // Modern plaza central parapet crown gable
      const crownW = Math.min(6.4, len * 0.38);
      wallAcc.addWallAttachedBox(
        mx,
        copingTop + 0.45,
        mz,
        tx,
        tz,
        nx,
        nz,
        crownW,
        0.9,
        thickness,
        0.24,
        r * 0.98,
        g * 0.98,
        b * 0.98,
        false,
      );
      trimAcc.addWallAttachedBox(
        mx,
        copingTop + 0.96,
        mz,
        tx,
        tz,
        nx,
        nz,
        crownW + 0.2,
        0.16,
        thickness + 0.1,
        0.28,
        0.95,
        0.93,
        0.9,
        false,
      );
    }
  }
}

function getWindowAtlasUvRect(variantIndex: number): [number, number, number, number] {
  const v = ((variantIndex % 4) + 4) % 4;
  const qx = v % 2;
  const qy = Math.floor(v / 2);
  const pad = 0.008;
  return [
    qx * 0.5 + pad,
    qy * 0.5 + pad,
    (qx + 1) * 0.5 - pad,
    (qy + 1) * 0.5 - pad,
  ];
}

function articulateBuildingFacades(
  tile: TileAccumulator,
  classified: ClassifiedUrbanBuilding,
  ring: LocalPoint2D[],
  playableBounds?: LocalBounds2D | null,
): void {
  const {
    typology,
    floors,
    groundFloorHeightMeters,
    floorToFloorMeters,
    totalHeightMeters,
    hasStreetShopfront,
    hasGroundColonnade,
    hasBalconies,
    hasRecessedLoggia,
    hasExteriorStaircase,
    hasShopAwnings,
    windowStyle,
    tintRgb,
    shutterTintRgb,
    awningTintRgb,
  } = classified;

  const [wr, wg, wb] = tintRgb;
  const [ar, ag, ab] = awningTintRgb;
  const trimAcc = tile.get('facadeTrimConcrete');
  const awningAcc = tile.get('facadeAwning');
  const glassAcc = tile.get('windowGlazing');
  const frameAcc = tile.get('windowFrameDark');
  const railingAcc = tile.get('balconyRailing');
  const shutterAcc = tile.get('shopShutter');
  const signboardAcc = tile.get('shopSignboard');
  const acAcc = tile.get('acUnitMetal');

  const maxDetailedFloors = Math.min(floors, 9);
  const bayPitch =
    typology === 'modern_commercial_plaza'
      ? 3.9
      : typology === 'colonial_era_commercial'
        ? 4.1
        : typology === 'civic_institutional'
          ? 3.85
          : typology === 'workshop_industrial'
            ? 4.4
            : 3.35;

  const bHash = hashOsmId(classified.building.osmId, 131);
  const bHash2 = hashOsmId(classified.building.osmId, 197);
  const minEdgeLen =
    typology === 'neighborhood_mosque'
      ? 1.75
      : typology === 'workshop_industrial'
        ? 4.4
        : 3.9;
  const primaryWinVariant =
    windowStyle === 'arched_colonial' || windowStyle === 'louver_shutter'
      ? 3
      : windowStyle === 'ribbon_modern'
        ? 2
        : Math.floor(bHash * 2);

  let addedExteriorStair = false;

  for (let i = 0; i < ring.length; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % ring.length];
    // Never project architectural balconies, shutters, awnings, or exterior stairs past the clipped playable border
    if (isEdgeOnClipBoundary(p0, p1, playableBounds)) continue;
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz);
    if (len < minEdgeLen) continue;

    const tx = dx / len;
    const tz = dz / len;
    const nx = dz / len;
    const nz = -dx / len;

    // 1. Exterior Concrete Walk-Up Staircase on one non-primary side/rear edge
    if (
      hasExteriorStaircase &&
      !addedExteriorStair &&
      i > 0 &&
      len >= 7.2 &&
      floors >= 2 &&
      floors <= 4
    ) {
      addedExteriorStair = true;
      const stairX = (p0.x + p1.x) * 0.5;
      const stairZ = (p0.z + p1.z) * 0.5;
      const flightRun = Math.min(4.6, len * 0.48);
      const flightW = 1.05;
      for (let f = 0; f < Math.min(3, floors - 1); f++) {
        const y0 = f === 0 ? 0.45 : groundFloorHeightMeters + (f - 1) * floorToFloorMeters;
        const rise = (f === 0 ? groundFloorHeightMeters - 0.45 : floorToFloorMeters);
        const steps = 6;
        for (let st = 0; st < steps; st++) {
          const frac = (st + 0.5) / steps - 0.5;
          const sx = stairX + tx * (frac * flightRun * (f % 2 === 0 ? 1 : -1)) + nx * (flightW * 0.5 + 0.06);
          const sz = stairZ + tz * (frac * flightRun * (f % 2 === 0 ? 1 : -1)) + nz * (flightW * 0.5 + 0.06);
          const sy = y0 + ((st + 0.5) / steps) * rise;
          trimAcc.addWallAttachedBox(
            sx,
            sy,
            sz,
            tx,
            tz,
            nx,
            nz,
            flightRun / steps + 0.08,
            0.22,
            flightW,
            0.28,
            0.84,
            0.82,
            0.79,
            true,
          );
        }
        // Top floor landing slab & safety rail
        const topY = y0 + rise;
        const landEnd = (f % 2 === 0 ? 1 : -1) * (flightRun * 0.5 + 0.55);
        trimAcc.addWallAttachedBox(
          stairX + tx * landEnd + nx * (flightW * 0.5 + 0.06),
          topY - 0.08,
          stairZ + tz * landEnd + nz * (flightW * 0.5 + 0.06),
          tx,
          tz,
          nx,
          nz,
          1.15,
          0.16,
          flightW,
          0.28,
          0.86,
          0.84,
          0.81,
          true,
        );
        railingAcc.addAtlasFrontQuad(
          stairX + nx * (flightW + 0.02),
          topY - rise * 0.45 + 0.45,
          stairZ + nz * (flightW + 0.02),
          tx,
          tz,
          nx,
          nz,
          flightRun + 1.1,
          0.78,
          0,
          0,
          flightRun * 0.7,
          1,
          0.78,
          0.8,
          0.78,
        );
      }
      continue;
    }

    // Mosque mid-height stone/concrete belt band even along curved chords
    if (typology === 'neighborhood_mosque') {
      trimAcc.addWallAttachedBox(
        (p0.x + p1.x) * 0.5 + nx * 0.07,
        Math.min(totalHeightMeters - 0.5, 3.25),
        (p0.z + p1.z) * 0.5 + nz * 0.07,
        tx,
        tz,
        nx,
        nz,
        len + 0.04,
        0.2,
        0.14,
        0.26,
        0.92,
        0.9,
        0.86,
        true,
      );
    }

    // Corner & rhythmic stone pilasters on colonial, historic Saddar, plaza & institutional facades
    if (
      len >= 5.2 &&
      (typology === 'colonial_era_commercial' ||
        typology === 'historic_saddar_commercial' ||
        typology === 'modern_commercial_plaza' ||
        typology === 'civic_institutional')
    ) {
      trimAcc.addWallAttachedBox(
        p0.x + tx * 0.24 + nx * 0.09,
        totalHeightMeters * 0.5,
        p0.z + tz * 0.24 + nz * 0.09,
        tx,
        tz,
        nx,
        nz,
        0.46,
        totalHeightMeters,
        0.18,
        0.24,
        0.92 * wr,
        0.9 * wg,
        0.87 * wb,
        false,
      );
    }

    const usableLen = typology === 'neighborhood_mosque' ? Math.max(0.9, len - 0.35) : len - 0.95;
    const bayCount = Math.max(1, Math.min(8, Math.floor(usableLen / bayPitch)));
    const actualPitch = usableLen / bayCount;
    const startOffset =
      (typology === 'neighborhood_mosque' ? 0.175 : 0.475) + actualPitch * 0.5;

    // 2. Ground-Floor Colonnades, Rolling Shutters, Shop Signboards, Awnings & Industrial Bay Doors
    if (hasStreetShopfront && len >= 4.2) {
      // Continuous commercial cornice / chajja ledge above ground floor
      const architraveDepth = hasGroundColonnade ? 0.62 : 0.46;
      trimAcc.addWallAttachedBox(
        (p0.x + p1.x) * 0.5 + nx * (architraveDepth * 0.5),
        groundFloorHeightMeters - 0.22,
        (p0.z + p1.z) * 0.5 + nz * (architraveDepth * 0.5),
        tx,
        tz,
        nx,
        nz,
        Math.max(0.8, len - 0.25),
        hasGroundColonnade ? 0.28 : 0.2,
        architraveDepth,
        0.26,
        0.88 * wr,
        0.85 * wg,
        0.81 * wb,
        true,
      );

      // 3D Ground-Floor Arcade Colonnade Masonry Piers creating deep shadow bays
      if (hasGroundColonnade) {
        const pierH = Math.max(2.6, groundFloorHeightMeters - 0.36);
        for (let b = 0; b <= bayCount; b++) {
          const ps = (typology === 'neighborhood_mosque' ? 0.175 : 0.475) + b * actualPitch;
          trimAcc.addWallAttachedBox(
            p0.x + tx * ps + nx * 0.26,
            pierH * 0.5 + 0.12,
            p0.z + tz * ps + nz * 0.26,
            tx,
            tz,
            nx,
            nz,
            0.44,
            pierH,
            0.52,
            0.24,
            0.89 * wr,
            0.86 * wg,
            0.82 * wb,
            false,
          );
        }
      }

      for (let b = 0; b < bayCount; b++) {
        const s = startOffset + b * actualPitch;
        const bx = p0.x + tx * s;
        const bz = p0.z + tz * s;
        const isIndustrialDoor = typology === 'workshop_industrial';
        const bayW = isIndustrialDoor
          ? Math.min(3.35, actualPitch * 0.84)
          : Math.min(2.35, actualPitch * 0.74);
        const shutterH = isIndustrialDoor
          ? Math.min(3.05, groundFloorHeightMeters - 0.65)
          : Math.min(2.5, groundFloorHeightMeters - 1.25);
        const shutterCy = 0.5 + shutterH * 0.5;

        // Saddar painted shop signboard fascia directly below the chajja ledge
        if (!isIndustrialDoor && groundFloorHeightMeters >= 3.4) {
          const signBand = (b + i + Math.floor(bHash2 * 4)) % 4;
          const v0 = signBand * 0.25 + 0.015;
          const v1 = (signBand + 1) * 0.25 - 0.015;
          const signZOff = hasGroundColonnade ? 0.34 : 0.095;
          signboardAcc.addAtlasFrontQuad(
            bx + nx * signZOff,
            groundFloorHeightMeters - 0.62,
            bz + nz * signZOff,
            tx,
            tz,
            nx,
            nz,
            Math.min(actualPitch * 0.86, bayW + 0.34),
            0.54,
            0.99,
            v0,
            0.01,
            v1,
            0.96,
            0.95,
            0.93,
          );
        }

        // Slanted fabric/tin shopfront bazaar canopy awning
        if (hasShopAwnings && (b + i) % 2 === 0 && !isIndustrialDoor) {
          const awDepth = 0.92;
          const awW = Math.min(actualPitch * 0.86, bayW + 0.36);
          const awYTop = groundFloorHeightMeters - 0.92;
          const awYBot = groundFloorHeightMeters - 1.32;
          const zStart = hasGroundColonnade ? 0.32 : 0.1;
          const hw = awW * 0.5;
          awningAcc.addQuad(
            bx - tx * hw + nx * (zStart + awDepth), awYBot, bz - tz * hw + nz * (zStart + awDepth),
            bx + tx * hw + nx * (zStart + awDepth), awYBot, bz + tz * hw + nz * (zStart + awDepth),
            bx + tx * hw + nx * zStart, awYTop, bz + tz * hw + nz * zStart,
            bx - tx * hw + nx * zStart, awYTop, bz - tz * hw + nz * zStart,
            nx * 0.38, 0.92, nz * 0.38,
            0, 0, awW * 0.55, 0, awW * 0.55, 1, 0, 1,
            ar, ag, ab,
          );
        }

        const isGlazedShop =
          !isIndustrialDoor &&
          (typology === 'modern_commercial_plaza'
            ? (b + Math.floor(bHash * 4)) % 2 === 0
            : (b + i + Math.floor(bHash * 5)) % 4 === 0);

        frameAcc.addWallAttachedBox(
          bx + nx * 0.03,
          shutterCy,
          bz + nz * 0.03,
          tx,
          tz,
          nx,
          nz,
          bayW + 0.16,
          shutterH + 0.14,
          0.07,
          0.3,
          0.22,
          0.2,
          0.18,
          true,
        );

        if (isGlazedShop) {
          const [u0, v0, u1, v1] = getWindowAtlasUvRect(2);
          glassAcc.addAtlasFrontQuad(
            bx + nx * 0.072,
            shutterCy,
            bz + nz * 0.072,
            tx,
            tz,
            nx,
            nz,
            bayW,
            shutterH,
            u0,
            v0,
            u1,
            v1,
            0.94,
            0.97,
            1.0,
          );
        } else {
          shutterAcc.addAtlasFrontQuad(
            bx + nx * 0.072,
            shutterCy,
            bz + nz * 0.072,
            tx,
            tz,
            nx,
            nz,
            bayW,
            shutterH,
            0.02,
            0.02,
            0.98,
            0.98,
            shutterTintRgb[0] * 1.15,
            shutterTintRgb[1] * 1.15,
            shutterTintRgb[2] * 1.15,
          );
        }
      }
    } else if (len >= (typology === 'neighborhood_mosque' ? 1.75 : 4.6)) {
      // Ground-floor residential / institutional / mosque openings with 3D jamb reveals & stone sills
      for (let b = 0; b < bayCount; b++) {
        const s = startOffset + b * actualPitch;
        const bx = p0.x + tx * s;
        const bz = p0.z + tz * s;
        const winW =
          typology === 'neighborhood_mosque'
            ? Math.min(1.18, len * 0.56)
            : windowStyle === 'arched_colonial'
              ? Math.min(1.58, actualPitch * 0.5)
              : Math.min(1.48, actualPitch * 0.52);
        const winH =
          typology === 'neighborhood_mosque'
            ? 2.05
            : windowStyle === 'arched_colonial'
              ? 2.15
              : 1.55;
        const winCy = typology === 'neighborhood_mosque' ? 2.05 : 1.92;
        const winVar =
          windowStyle === 'arched_colonial'
            ? 3
            : (primaryWinVariant + ((b + i) % 3 === 0 ? 1 : 0)) % 4;
        const [u0, v0, u1, v1] = getWindowAtlasUvRect(winVar);

        glassAcc.addAtlasFrontQuad(
          bx + nx * 0.04,
          winCy,
          bz + nz * 0.04,
          tx,
          tz,
          nx,
          nz,
          winW,
          winH,
          u0,
          v0,
          u1,
          v1,
          0.96,
          0.98,
          1.0,
        );
        // 3D jamb reveals + stone sill + projecting top hood/chajja
        for (const sideSign of [-1, 1]) {
          trimAcc.addWallAttachedBox(
            bx + tx * (sideSign * (winW * 0.5 + 0.07)) + nx * 0.07,
            winCy,
            bz + tz * (sideSign * (winW * 0.5 + 0.07)) + nz * 0.07,
            tx,
            tz,
            nx,
            nz,
            0.14,
            winH + 0.08,
            0.14,
            0.3,
            0.91 * wr,
            0.89 * wg,
            0.86 * wb,
            false,
          );
        }
        trimAcc.addWallAttachedBox(
          bx + nx * 0.1,
          winCy - winH * 0.5 - 0.06,
          bz + nz * 0.1,
          tx,
          tz,
          nx,
          nz,
          winW + 0.28,
          0.12,
          0.2,
          0.3,
          0.93 * wr,
          0.91 * wg,
          0.88 * wb,
          true,
        );
        trimAcc.addWallAttachedBox(
          bx + nx * 0.18,
          winCy + winH * 0.5 + 0.08,
          bz + nz * 0.18,
          tx,
          tz,
          nx,
          nz,
          winW + 0.3,
          0.12,
          0.36,
          0.3,
          0.94 * wr,
          0.92 * wg,
          0.89 * wb,
          true,
        );
      }
    }

    // 3. Upper-Floor Distinct Window Proportions, Recessed Reveals, Keystones, Chajjas, Loggias & Balconies
    for (let f = 1; f < maxDetailedFloors; f++) {
      const floorBaseY = groundFloorHeightMeters + (f - 1) * floorToFloorMeters;
      const winCy =
        windowStyle === 'industrial_clerestory'
          ? floorBaseY + floorToFloorMeters * 0.68
          : floorBaseY + floorToFloorMeters * 0.52;
      const winW =
        windowStyle === 'ribbon_modern'
          ? Math.min(2.6, actualPitch * 0.8)
          : windowStyle === 'industrial_clerestory'
            ? Math.min(2.8, actualPitch * 0.82)
            : windowStyle === 'arched_colonial'
              ? Math.min(1.52, actualPitch * 0.48)
              : windowStyle === 'louver_shutter'
                ? Math.min(1.56, actualPitch * 0.52)
                : Math.min(1.42, actualPitch * 0.52);
      const winH =
        windowStyle === 'ribbon_modern'
          ? Math.min(1.96, floorToFloorMeters * 0.62)
          : windowStyle === 'industrial_clerestory'
            ? Math.min(0.84, floorToFloorMeters * 0.28)
            : windowStyle === 'arched_colonial'
              ? Math.min(2.05, floorToFloorMeters * 0.6)
              : Math.min(1.46, floorToFloorMeters * 0.48);

      // Horizontal stringcourse / spandrel cornice on formal & plaza floors
      if (
        typology === 'modern_commercial_plaza' ||
        typology === 'colonial_era_commercial' ||
        typology === 'historic_saddar_commercial' ||
        typology === 'civic_institutional'
      ) {
        trimAcc.addWallAttachedBox(
          (p0.x + p1.x) * 0.5 + nx * 0.09,
          floorBaseY + 0.08,
          (p0.z + p1.z) * 0.5 + nz * 0.09,
          tx,
          tz,
          nx,
          nz,
          len - 0.1,
          0.16,
          0.18,
          0.25,
          0.91 * wr,
          0.89 * wg,
          0.86 * wb,
          true,
        );
      }

      for (let b = 0; b < bayCount; b++) {
        const s = startOffset + b * actualPitch;
        const bx = p0.x + tx * s;
        const bz = p0.z + tz * s;
        const winVar = (primaryWinVariant + ((b * 3 + f * 5 + i) % 4 === 0 ? 1 : 0)) % 4;
        const [u0, v0, u1, v1] = getWindowAtlasUvRect(winVar);

        const isLoggiaBay =
          hasRecessedLoggia &&
          len >= 8.5 &&
          bayCount >= 3 &&
          b > 0 &&
          b < bayCount - 1 &&
          (b + f) % 2 === 0;

        if (isLoggiaBay) {
          // Recessed colonial/apartment verandah gallery: twin flanking piers + balcony floor/soffit slabs + glazed balcony door + iron railing
          const pierOffset = actualPitch * 0.43;
          const bayOpenW = actualPitch * 0.84;
          const slabD = 0.42;

          // Deep recessed glazed balcony French door set inside the loggia bay
          const doorH = Math.min(floorToFloorMeters - 0.58, 2.35);
          const doorW = Math.min(winW + 0.28, bayOpenW * 0.72);
          const [du0, dv0, du1, dv1] = getWindowAtlasUvRect(2);
          frameAcc.addWallAttachedBox(
            bx + nx * 0.018,
            floorBaseY + doorH * 0.5 + 0.16,
            bz + nz * 0.018,
            tx,
            tz,
            nx,
            nz,
            doorW + 0.14,
            doorH + 0.1,
            0.032,
            0.3,
            0.24,
            0.22,
            0.2,
            true,
          );
          glassAcc.addAtlasFrontQuad(
            bx + nx * 0.044,
            floorBaseY + doorH * 0.5 + 0.16,
            bz + nz * 0.044,
            tx,
            tz,
            nx,
            nz,
            doorW,
            doorH,
            du0,
            dv0,
            du1,
            dv1,
            0.84,
            0.88,
            0.94,
          );

          // Twin flanking projecting stone/concrete verandah piers
          for (const sideSign of [-1, 1]) {
            trimAcc.addWallAttachedBox(
              bx + tx * (sideSign * pierOffset) + nx * (slabD * 0.5),
              floorBaseY + floorToFloorMeters * 0.5,
              bz + tz * (sideSign * pierOffset) + nz * (slabD * 0.5),
              tx,
              tz,
              nx,
              nz,
              0.26,
              floorToFloorMeters - 0.06,
              slabD,
              0.28,
              0.9 * wr,
              0.88 * wg,
              0.85 * wb,
              false,
            );
          }

          // Projecting balcony floor deck & upper overhang lintel slab forming shadow recess
          trimAcc.addWallAttachedBox(
            bx + nx * (slabD * 0.5),
            floorBaseY + 0.09,
            bz + nz * (slabD * 0.5),
            tx,
            tz,
            nx,
            nz,
            bayOpenW + 0.16,
            0.14,
            slabD + 0.04,
            0.28,
            0.92 * wr,
            0.9 * wg,
            0.87 * wb,
            true,
          );
          trimAcc.addWallAttachedBox(
            bx + nx * (slabD * 0.5),
            floorBaseY + floorToFloorMeters - 0.11,
            bz + nz * (slabD * 0.5),
            tx,
            tz,
            nx,
            nz,
            bayOpenW + 0.16,
            0.16,
            slabD + 0.04,
            0.28,
            0.91 * wr,
            0.89 * wg,
            0.86 * wb,
            true,
          );

          railingAcc.addAtlasFrontQuad(
            bx + nx * (slabD - 0.02),
            floorBaseY + 0.54,
            bz + nz * (slabD - 0.02),
            tx,
            tz,
            nx,
            nz,
            bayOpenW - 0.06,
            0.82,
            0,
            0,
            actualPitch * 0.65,
            1,
            0.82,
            0.84,
            0.82,
          );
        } else {
          glassAcc.addAtlasFrontQuad(
            bx + nx * 0.038,
            winCy,
            bz + nz * 0.038,
            tx,
            tz,
            nx,
            nz,
            winW,
            winH,
            u0,
            v0,
            u1,
            v1,
            0.95,
            0.98,
            1.0,
          );

          // 3D Stone/Concrete Window Reveal Jambs + Bottom Sill + Top Chajja/Keystone Hood
          for (const sideSign of [-1, 1]) {
            trimAcc.addWallAttachedBox(
              bx + tx * (sideSign * (winW * 0.5 + 0.065)) + nx * 0.07,
              winCy,
              bz + tz * (sideSign * (winW * 0.5 + 0.065)) + nz * 0.07,
              tx,
              tz,
              nx,
              nz,
              0.13,
              winH + 0.06,
              0.14,
              0.3,
              0.91 * wr,
              0.89 * wg,
              0.86 * wb,
              false,
            );
          }

          trimAcc.addWallAttachedBox(
            bx + nx * 0.1,
            winCy - winH * 0.5 - 0.06,
            bz + nz * 0.1,
            tx,
            tz,
            nx,
            nz,
            winW + 0.26,
            0.12,
            0.2,
            0.3,
            0.93 * wr,
            0.91 * wg,
            0.88 * wb,
            true,
          );

          const chajjaDepth =
            windowStyle === 'ribbon_modern'
              ? 0.22
              : windowStyle === 'casement_sill'
                ? 0.44
                : 0.36;
          trimAcc.addWallAttachedBox(
            bx + nx * (chajjaDepth * 0.5),
            winCy + winH * 0.5 + 0.09,
            bz + nz * (chajjaDepth * 0.5),
            tx,
            tz,
            nx,
            nz,
            winW + 0.32,
            0.11,
            chajjaDepth,
            0.3,
            0.94 * wr,
            0.92 * wg,
            0.89 * wb,
            true,
          );

          // Colonial carved keystone header / louver shutter wings
          if (windowStyle === 'arched_colonial' || windowStyle === 'louver_shutter') {
            trimAcc.addWallAttachedBox(
              bx + nx * 0.11,
              winCy + winH * 0.5 + 0.2,
              bz + nz * 0.11,
              tx,
              tz,
              nx,
              nz,
              0.24,
              0.22,
              0.22,
              0.3,
              0.95 * wr,
              0.92 * wg,
              0.88 * wb,
              true,
            );
          }
        }

        // Deep Vertical Brise-Soleil Concrete Fins on Modern Commercial Plazas
        if (typology === 'modern_commercial_plaza' && b < bayCount - 1) {
          const finS = s + actualPitch * 0.5;
          trimAcc.addWallAttachedBox(
            p0.x + tx * finS + nx * 0.18,
            winCy,
            p0.z + tz * finS + nz * 0.18,
            tx,
            tz,
            nx,
            nz,
            0.22,
            floorToFloorMeters,
            0.36,
            0.28,
            0.88 * wr,
            0.87 * wg,
            0.85 * wb,
            false,
          );
        }

        // Projecting Karachi Concrete Balcony + Wrought-Iron Grille
        const wantBalcony =
          !isLoggiaBay &&
          hasBalconies &&
          len >= 7.2 &&
          bayCount >= 2 &&
          (typology === 'karachi_midrise_apartment'
            ? (b + Math.floor(bHash * 3)) % 2 === 0
            : i % 2 === 0 && b === Math.floor(bayCount * 0.5));
        if (wantBalcony) {
          const balW = Math.min(2.75, actualPitch * 0.86);
          const balDepth = 0.92;
          const railH = 0.86;
          trimAcc.addWallAttachedBox(
            bx + nx * (balDepth * 0.5),
            floorBaseY + 0.12,
            bz + nz * (balDepth * 0.5),
            tx,
            tz,
            nx,
            nz,
            balW,
            0.15,
            balDepth,
            0.28,
            0.89 * wr,
            0.87 * wg,
            0.84 * wb,
            true,
          );
          railingAcc.addAtlasFrontQuad(
            bx + nx * (balDepth - 0.04),
            floorBaseY + 0.19 + railH * 0.5,
            bz + nz * (balDepth - 0.04),
            tx,
            tz,
            nx,
            nz,
            balW,
            railH,
            0,
            0,
            balW * 0.72,
            1,
            0.82,
            0.84,
            0.82,
          );
          railingAcc.addAtlasFrontQuad(
            bx + tx * (balW * 0.5) + nx * (balDepth * 0.5),
            floorBaseY + 0.19 + railH * 0.5,
            bz + tz * (balW * 0.5) + nz * (balDepth * 0.5),
            -nx,
            -nz,
            tx,
            tz,
            balDepth,
            railH,
            0,
            0,
            balDepth * 0.72,
            1,
            0.82,
            0.84,
            0.82,
          );
          railingAcc.addAtlasFrontQuad(
            bx - tx * (balW * 0.5) + nx * (balDepth * 0.5),
            floorBaseY + 0.19 + railH * 0.5,
            bz - tz * (balW * 0.5) + nz * (balDepth * 0.5),
            nx,
            nz,
            -tx,
            -tz,
            balDepth,
            railH,
            0,
            0,
            balDepth * 0.72,
            1,
            0.82,
            0.84,
            0.82,
          );
        } else if (
          len >= 5.5 &&
          typology !== 'workshop_industrial' &&
          ((b * 7 + f * 13 + i * 5 + Math.floor(bHash * 19)) % 6 === 0)
        ) {
          acAcc.addUnitFrontTexturedBox(
            bx + tx * (winW * 0.36) + nx * 0.15,
            winCy - winH * 0.36,
            bz + tz * (winW * 0.36) + nz * 0.15,
            tx,
            tz,
            nx,
            nz,
            0.74,
            0.48,
            0.28,
            1.0,
            0.94,
            0.93,
            0.9,
          );
        }
      }
    }
  }
}

function addVerifiedRooftopStructures(
  tile: TileAccumulator,
  classified: ClassifiedUrbanBuilding,
  outer: LocalPoint2D[],
  holes: LocalPoint2D[][],
  wallBucketName: UrbanBucketName,
): void {
  const { building, typology, totalHeightMeters, tintRgb } = classified;
  const [wr, wg, wb] = tintRgb;
  const area = building.areaSqMeters;
  const h1 = hashOsmId(building.osmId, 211);
  const h2 = hashOsmId(building.osmId, 257);

  // 1. Neighborhood Mosque Dome + Corner Minaret (strictly verified inside footprint)
  if (typology === 'neighborhood_mosque' && area >= 70) {
    const domeR = Math.max(2.1, Math.min(4.8, Math.sqrt(area) * 0.16));
    const domeSpot = findSafeRoofSpot(
      outer,
      holes,
      domeR + 0.4,
      domeR + 0.4,
      0.5,
      building.centroidLocal.x,
      building.centroidLocal.z,
      h1,
    );
    if (domeSpot) {
      const ivoryAcc = tile.get('wallMosqueIvory');
      const brassAcc = tile.get('mosqueBrass');
      const drumH = 1.45;
      const domeH = domeR * 1.18;
      ivoryAcc.addCylinder(
        domeSpot.x,
        totalHeightMeters,
        domeSpot.z,
        domeR * 1.05,
        domeR * 0.98,
        drumH,
        12,
        0.24,
        0.98,
        0.97,
        0.95,
      );
      ivoryAcc.addDome(
        domeSpot.x,
        totalHeightMeters + drumH,
        domeSpot.z,
        domeR,
        domeH,
        12,
        6,
        1.0,
        0.99,
        0.96,
      );
      brassAcc.addCylinder(
        domeSpot.x,
        totalHeightMeters + drumH + domeH * 0.96,
        domeSpot.z,
        0.16,
        0.03,
        1.45,
        8,
        0.5,
        1,
        0.92,
        0.72,
      );
    }

    const minaretSpot = findSafeRoofSpot(
      outer,
      holes,
      1.1,
      1.1,
      0.65,
      building.centroidLocal.x,
      building.centroidLocal.z,
      h2,
      Math.min(8.5, Math.sqrt(area) * 0.28),
    );
    if (minaretSpot) {
      const ivoryAcc = tile.get('wallMosqueIvory');
      const brassAcc = tile.get('mosqueBrass');
      const shaftH = 7.4;
      ivoryAcc.addCylinder(
        minaretSpot.x,
        totalHeightMeters,
        minaretSpot.z,
        0.78,
        0.62,
        shaftH,
        8,
        0.25,
        0.97,
        0.96,
        0.94,
      );
      ivoryAcc.addCylinder(
        minaretSpot.x,
        totalHeightMeters + shaftH,
        minaretSpot.z,
        1.02,
        0.96,
        0.42,
        8,
        0.28,
        0.94,
        0.93,
        0.9,
      );
      ivoryAcc.addCylinder(
        minaretSpot.x,
        totalHeightMeters + shaftH + 0.42,
        minaretSpot.z,
        0.52,
        0.48,
        1.65,
        8,
        0.25,
        0.98,
        0.97,
        0.95,
      );
      ivoryAcc.addDome(
        minaretSpot.x,
        totalHeightMeters + shaftH + 2.07,
        minaretSpot.z,
        0.56,
        0.85,
        8,
        4,
        1,
        0.98,
        0.95,
      );
      brassAcc.addCylinder(
        minaretSpot.x,
        totalHeightMeters + shaftH + 2.88,
        minaretSpot.z,
        0.09,
        0.02,
        0.95,
        6,
        0.5,
        1,
        0.92,
        0.72,
      );
    }
    return;
  }

  // 2. Concrete Staircase Mumty Headhouse on rooftops >= 78 m²
  if (area >= 78 && typology !== 'workshop_industrial') {
    const mumtyW = typology === 'modern_commercial_plaza' ? 3.5 : 2.6;
    const mumtyD = typology === 'modern_commercial_plaza' ? 3.2 : 2.3;
    const mumtyH = typology === 'modern_commercial_plaza' ? 2.8 : 2.25;
    const mumtySpot = findSafeRoofSpot(
      outer,
      holes,
      mumtyW * 0.5,
      mumtyD * 0.5,
      0.7,
      building.centroidLocal.x,
      building.centroidLocal.z,
      h1,
      area >= 220 ? 3.2 : 0,
    );
    if (mumtySpot) {
      const wallAcc = tile.get(wallBucketName);
      const trimAcc = tile.get('facadeTrimConcrete');
      const frameAcc = tile.get('windowFrameDark');
      wallAcc.addOrientedBox(
        mumtySpot.x,
        totalHeightMeters + mumtyH * 0.5,
        mumtySpot.z,
        1,
        0,
        0,
        1,
        mumtyW,
        mumtyH,
        mumtyD,
        0.25,
        wr * 0.96,
        wg * 0.96,
        wb * 0.96,
      );
      trimAcc.addOrientedBox(
        mumtySpot.x,
        totalHeightMeters + mumtyH + 0.08,
        mumtySpot.z,
        1,
        0,
        0,
        1,
        mumtyW + 0.36,
        0.16,
        mumtyD + 0.36,
        0.28,
        0.9,
        0.88,
        0.85,
      );
      frameAcc.addOrientedBox(
        mumtySpot.x,
        totalHeightMeters + 1.0,
        mumtySpot.z + mumtyD * 0.5 + 0.03,
        1,
        0,
        0,
        1,
        0.9,
        1.85,
        0.06,
        0.4,
        0.28,
        0.26,
        0.24,
      );
    }
  }

  // 3. Overhead Karachi Water Tanks (black/blue ribbed HDPE cylinders on masonry pad)
  if (area >= 48) {
    const tankSpot = findSafeRoofSpot(
      outer,
      holes,
      0.95,
      0.95,
      0.65,
      building.centroidLocal.x,
      building.centroidLocal.z,
      h2,
      area >= 140 ? 4.4 : 1.4,
    );
    if (tankSpot) {
      const tankAcc = tile.get('waterTankPlastic');
      const trimAcc = tile.get('facadeTrimConcrete');
      const isBlue = h2 > 0.58;
      const tr = isBlue ? 0.16 : 0.17;
      const tg = isBlue ? 0.34 : 0.18;
      const tb = isBlue ? 0.55 : 0.2;

      trimAcc.addOrientedBox(
        tankSpot.x,
        totalHeightMeters + 0.14,
        tankSpot.z,
        1,
        0,
        0,
        1,
        1.45,
        0.28,
        1.45,
        0.3,
        0.84,
        0.82,
        0.79,
      );
      tankAcc.addCylinder(
        tankSpot.x,
        totalHeightMeters + 0.28,
        tankSpot.z,
        0.58,
        0.56,
        1.32,
        8,
        0.4,
        tr,
        tg,
        tb,
      );
      // Top tank lid
      tankAcc.addCylinder(
        tankSpot.x,
        totalHeightMeters + 1.6,
        tankSpot.z,
        0.32,
        0.32,
        0.12,
        8,
        0.4,
        tr * 0.85,
        tg * 0.85,
        tb * 0.85,
      );

      if (area >= 260) {
        const tankSpot2 = findSafeRoofSpot(
          outer,
          holes,
          0.95,
          0.95,
          0.65,
          building.centroidLocal.x,
          building.centroidLocal.z,
          (h1 + 0.42) % 1,
          5.6,
        );
        if (tankSpot2 && Math.hypot(tankSpot2.x - tankSpot.x, tankSpot2.z - tankSpot.z) > 2.0) {
          trimAcc.addOrientedBox(
            tankSpot2.x,
            totalHeightMeters + 0.14,
            tankSpot2.z,
            1,
            0,
            0,
            1,
            1.4,
            0.28,
            1.4,
            0.3,
            0.84,
            0.82,
            0.79,
          );
          tankAcc.addCylinder(
            tankSpot2.x,
            totalHeightMeters + 0.28,
            tankSpot2.z,
            0.55,
            0.54,
            1.25,
            8,
            0.4,
            tr,
            tg,
            tb,
          );
        }
      }
    }
  }

  // 4. Commercial / Institutional Rooftop HVAC Chiller Unit
  if (
    area >= 220 &&
    (typology === 'modern_commercial_plaza' || typology === 'civic_institutional')
  ) {
    const hvacSpot = findSafeRoofSpot(
      outer,
      holes,
      1.35,
      1.05,
      0.85,
      building.centroidLocal.x,
      building.centroidLocal.z,
      (h1 + 0.71) % 1,
      5.8,
    );
    if (hvacSpot) {
      const acAcc = tile.get('acUnitMetal');
      acAcc.addUnitFrontTexturedBox(
        hvacSpot.x,
        totalHeightMeters + 0.62,
        hvacSpot.z,
        1,
        0,
        0,
        1,
        2.3,
        1.24,
        1.65,
        0.35,
        0.84,
        0.84,
        0.82,
      );
    }
  }

  // 5. Rooftop Skylight Monitors (Markets/Colonial), Sawtooth Sheds (Workshops), Tin Sheds, & Solar PV Arrays
  if (
    area >= 240 &&
    (typology === 'market_shopping_building' || typology === 'colonial_era_commercial')
  ) {
    const skySpot = findSafeRoofSpot(
      outer,
      holes,
      2.6,
      1.8,
      0.85,
      building.centroidLocal.x,
      building.centroidLocal.z,
      (h2 + 0.19) % 1,
      2.5,
    );
    if (skySpot) {
      const glassAcc = tile.get('windowGlazing');
      const frameAcc = tile.get('windowFrameDark');
      const tinAcc = tile.get('corrugatedRoofTin');
      const [u0, v0, u1, v1] = getWindowAtlasUvRect(2);
      frameAcc.addOrientedBox(
        skySpot.x,
        totalHeightMeters + 0.55,
        skySpot.z,
        1,
        0,
        0,
        1,
        4.6,
        1.1,
        2.8,
        0.35,
        0.25,
        0.27,
        0.29,
      );
      glassAcc.addAtlasFrontQuad(
        skySpot.x,
        totalHeightMeters + 0.56,
        skySpot.z + 1.43,
        1,
        0,
        0,
        1,
        4.2,
        0.78,
        u0,
        v0,
        u1,
        v1,
        0.85,
        0.9,
        0.96,
      );
      tinAcc.addOrientedBox(
        skySpot.x,
        totalHeightMeters + 1.18,
        skySpot.z,
        1,
        0,
        0,
        1,
        5.0,
        0.14,
        3.2,
        0.35,
        0.76,
        0.78,
        0.78,
      );
    }
  } else if (
    area >= 200 &&
    (typology === 'historic_saddar_commercial' ||
      typology === 'traditional_mixed_use' ||
      typology === 'residential_walkup' ||
      typology === 'workshop_industrial') &&
    h2 > 0.45
  ) {
    const shedSpot = findSafeRoofSpot(
      outer,
      holes,
      2.1,
      1.6,
      0.8,
      building.centroidLocal.x,
      building.centroidLocal.z,
      (h2 + 0.37) % 1,
      4.5,
    );
    if (shedSpot) {
      const tinAcc = tile.get('corrugatedRoofTin');
      const frameAcc = tile.get('windowFrameDark');
      const shedRoofY = totalHeightMeters + 2.1;
      for (const [px, pz] of [
        [-1.65, -1.2],
        [1.65, -1.2],
        [1.65, 1.2],
        [-1.65, 1.2],
      ]) {
        frameAcc.addOrientedBox(
          shedSpot.x + px,
          totalHeightMeters + 1.05,
          shedSpot.z + pz,
          1,
          0,
          0,
          1,
          0.12,
          2.1,
          0.12,
          0.4,
          0.28,
          0.28,
          0.28,
        );
      }
      const isSageTin = h1 > 0.62;
      tinAcc.addOrientedBox(
        shedSpot.x,
        shedRoofY,
        shedSpot.z,
        1,
        0,
        0,
        1,
        3.9,
        0.1,
        2.9,
        0.35,
        isSageTin ? 0.66 : 0.84,
        isSageTin ? 0.78 : 0.82,
        isSageTin ? 0.72 : 0.8,
      );
    }
  } else if (
    area >= 320 &&
    (typology === 'karachi_midrise_apartment' || typology === 'modern_commercial_plaza') &&
    h1 > 0.52
  ) {
    const solarSpot = findSafeRoofSpot(
      outer,
      holes,
      2.2,
      1.4,
      0.85,
      building.centroidLocal.x,
      building.centroidLocal.z,
      (h1 + 0.83) % 1,
      4.8,
    );
    if (solarSpot) {
      const glassAcc = tile.get('windowGlazing');
      const frameAcc = tile.get('windowFrameDark');
      const [u0, v0, u1, v1] = getWindowAtlasUvRect(2);
      frameAcc.addOrientedBox(
        solarSpot.x,
        totalHeightMeters + 0.35,
        solarSpot.z,
        1,
        0,
        0,
        1,
        3.8,
        0.08,
        2.1,
        0.4,
        0.24,
        0.26,
        0.28,
      );
      glassAcc.addQuad(
        solarSpot.x - 1.85, totalHeightMeters + 0.42, solarSpot.z - 0.95,
        solarSpot.x + 1.85, totalHeightMeters + 0.42, solarSpot.z - 0.95,
        solarSpot.x + 1.85, totalHeightMeters + 0.78, solarSpot.z + 0.95,
        solarSpot.x - 1.85, totalHeightMeters + 0.78, solarSpot.z + 0.95,
        0, 0.98, -0.18,
        u0, v0, u1, v0, u1, v1, u0, v1,
        0.72, 0.86, 1.0,
      );
    }
  }
}

function getKarachiRoofFinish(
  classified: ClassifiedUrbanBuilding,
): { bucket: 'rooftopScreed' | 'corrugatedRoofTin'; rgb: [number, number, number] } {
  const h = hashOsmId(classified.building.osmId, 313);
  if (classified.typology === 'workshop_industrial') {
    if (h < 0.48) return { bucket: 'corrugatedRoofTin', rgb: [0.84, 0.82, 0.8] }; // Galvanized GI tin
    if (h < 0.78) return { bucket: 'corrugatedRoofTin', rgb: [0.64, 0.75, 0.68] }; // Painted sage workshop tin
    return { bucket: 'rooftopScreed', rgb: [0.76, 0.71, 0.64] };
  }
  if (classified.typology === 'modern_commercial_plaza') {
    if (h < 0.44) return { bucket: 'rooftopScreed', rgb: [0.54, 0.53, 0.52] }; // Bitumen waterproofing felt
    if (h < 0.78) return { bucket: 'rooftopScreed', rgb: [0.78, 0.76, 0.73] }; // Concrete screed
    return { bucket: 'rooftopScreed', rgb: [0.86, 0.77, 0.65] }; // Warm ochre cool-roof coat
  }
  if (classified.typology === 'market_shopping_building') {
    if (h < 0.35) return { bucket: 'corrugatedRoofTin', rgb: [0.74, 0.76, 0.75] };
    return { bucket: 'rooftopScreed', rgb: [0.72, 0.69, 0.65] };
  }
  // Residential, colonial bazaar & old Saddar walkups: mix of khaprail terracotta tile roofs, ochre limewash & bitumen
  if (h < 0.32) return { bucket: 'rooftopScreed', rgb: [0.84, 0.57, 0.46] }; // Terracotta brick-tile roof
  if (h < 0.56) return { bucket: 'rooftopScreed', rgb: [0.88, 0.78, 0.64] }; // Sun-baked ochre limewash
  if (h < 0.78) return { bucket: 'rooftopScreed', rgb: [0.58, 0.56, 0.54] }; // Bitumen dark tar terrace
  return { bucket: 'rooftopScreed', rgb: [0.79, 0.77, 0.74] }; // Weathered screed
}

export function solveSaddarUrbanFabric(
  dataset: ProcessedMapDataset,
  excludedOsmIds: Set<string>,
  tileSizeMeters: number = 250,
): UrbanFabricSolveResult {
  const playableBounds = dataset.metadata.playableBoundsLocal ?? null;
  const metadataByOsmId = classifyAllUrbanBuildings(dataset, excludedOsmIds);
  const tilesByKey = new Map<string, TileAccumulator>();
  const typologyCounts: Record<string, number> = {};

  let osmVerifiedCount = 0;
  let typologyEstimatedCount = 0;

  for (const classified of metadataByOsmId.values()) {
    const { building, typology, groundFloorHeightMeters, totalHeightMeters, parapetHeightMeters, tintRgb } =
      classified;

    if (
      playableBounds &&
      !building.clippedToBounds &&
      !isPointInsideBounds(building.centroidLocal, playableBounds, 0.5)
    ) {
      continue;
    }

    typologyCounts[typology] = (typologyCounts[typology] ?? 0) + 1;
    if (classified.estimated) {
      typologyEstimatedCount += 1;
    } else {
      osmVerifiedCount += 1;
    }

    const outerClean = cleanPolygonRing(building.footprintLocal);
    if (outerClean.length < 3) continue;
    const outer = normalizeRingWinding(outerClean, true);

    const holes: LocalPoint2D[][] = [];
    for (const rawHole of building.innerRingsLocal ?? []) {
      const cleanHole = cleanPolygonRing(rawHole);
      if (cleanHole.length >= 3) {
        holes.push(normalizeRingWinding(cleanHole, false));
      }
    }

    const tileX = Math.floor(building.centroidLocal.x / tileSizeMeters);
    const tileZ = Math.floor(building.centroidLocal.z / tileSizeMeters);
    const tileKey = `${tileX}:${tileZ}`;

    let tile = tilesByKey.get(tileKey);
    if (!tile) {
      tile = new TileAccumulator(tileKey, tileX, tileZ, playableBounds);
      tilesByKey.set(tileKey, tile);
    }
    tile.buildingCount += 1;

    const wallBucket = wallMaterialBucket(classified.wallMaterialKey);
    const [wr, wg, wb] = tintRgb;

    const plinthH = 0.55;
    const plinthAcc = tile.get('plinthGranite');
    const wallAcc = tile.get(wallBucket);
    const roofFinish = getKarachiRoofFinish(classified);
    const roofAcc = tile.get(roofFinish.bucket);

    // 1. Grounded Dark Plinth Base + Upper Wall Bands (outer + inner courtyard rings)
    addWallRingBand(plinthAcc, outer, 0.0, plinthH, 0.24, 0.95, 0.94, 0.92);
    addWallRingBand(
      wallAcc,
      outer,
      plinthH,
      Math.max(plinthH + 0.5, totalHeightMeters),
      0.22,
      wr,
      wg,
      wb,
    );

    for (const hole of holes) {
      addWallRingBand(plinthAcc, hole, 0.0, plinthH, 0.24, 0.92, 0.91, 0.89);
      addWallRingBand(
        wallAcc,
        hole,
        plinthH,
        Math.max(plinthH + 0.5, totalHeightMeters),
        0.22,
        wr * 0.94,
        wg * 0.94,
        wb * 0.94,
      );
    }

    // 2. Diverse Karachi Roof Slab + 3D Perimeter Parapet Wall & Coping
    addRoofCap(
      roofAcc,
      outer,
      holes,
      totalHeightMeters,
      0.18,
      roofFinish.rgb[0],
      roofFinish.rgb[1],
      roofFinish.rgb[2],
    );
    addPerimeterParapet(
      tile,
      outer,
      totalHeightMeters,
      parapetHeightMeters,
      classified.parapetStyle,
      wallBucket,
      wr,
      wg,
      wb,
      1,
    );
    for (const hole of holes) {
      addPerimeterParapet(
        tile,
        hole,
        totalHeightMeters,
        parapetHeightMeters * 0.85,
        'low_coping',
        wallBucket,
        wr * 0.95,
        wg * 0.95,
        wb * 0.95,
        1,
      );
    }

    // 3. 3D Articulated Facade Windows, Colonnades, Rolling Shutters, Awnings, Loggias, Exterior Stairs & AC Units
    if (groundFloorHeightMeters <= totalHeightMeters + 0.2) {
      articulateBuildingFacades(tile, classified, outer, playableBounds);
    }

    // 4. Verified 3D Rooftop Structures (Mumty headhouse, Water tanks, Skylights, Mosque domes/minarets, HVAC)
    addVerifiedRooftopStructures(tile, classified, outer, holes, wallBucket);
  }

  let totalTriangles = 0;
  const tiles: UrbanTileGeometryData[] = [];
  for (const acc of tilesByKey.values()) {
    const buckets: Partial<Record<UrbanBucketName, UrbanBucketGeometryBuffer>> = {};
    for (const [name, bufAcc] of acc.buckets.entries()) {
      const buf = bufAcc.toBuffer();
      if (buf) {
        buckets[name] = buf;
        totalTriangles += Math.round(buf.indices.length / 3);
      }
    }
    tiles.push({
      tileKey: acc.tileKey,
      tileX: acc.tileX,
      tileZ: acc.tileZ,
      buildingCount: acc.buildingCount,
      buckets,
    });
  }

  return {
    tiles,
    metadataByOsmId,
    stats: {
      totalUrbanBuildings: metadataByOsmId.size,
      excludedLandmarks: excludedOsmIds.size,
      osmVerifiedCount,
      typologyEstimatedCount,
      tileCount: tiles.length,
      totalTriangles,
      typologyCounts,
    },
  };
}
