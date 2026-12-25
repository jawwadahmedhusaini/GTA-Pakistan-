import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D } from '../../map/geospatialTypes';

export interface OrientedBuildingFrame {
  centerX: number;
  centerZ: number;
  /** Unit axis along the primary facade (East-like in local building coords). */
  uX: number;
  uZ: number;
  /** Unit axis perpendicular to primary facade pointing inward/North-like (`-Z_local` in right-handed Three.js). */
  vX: number;
  vZ: number;
  /** World Y-rotation to align local +X with (uX, uZ) and local -Z with (vX, vZ). */
  yawRadians: number;
  widthU: number;
  depthV: number;
}

/**
 * Strips duplicate closing point if present and ensures at least 3 distinct vertices.
 */
export function cleanOpenRing(ring: LocalPoint2D[]): LocalPoint2D[] {
  if (ring.length < 3) return ring.slice();
  const out: LocalPoint2D[] = [];
  for (const pt of ring) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > 0.05) {
      out.push(pt);
    }
  }
  if (
    out.length >= 2 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].z - out[out.length - 1].z) <= 0.05
  ) {
    out.pop();
  }
  return out;
}

/**
 * Computes signed shoelace area in (x, -z) plane (positive = CCW in shape space).
 */
function signedAreaShapeXY(pts: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * (-b.z) - b.x * (-a.z);
  }
  return area * 0.5;
}

/**
 * Builds a Three.js Shape in `(pt.x, -pt.z)` coordinates so that extruding along `+Z`
 * and calling `geo.rotateX(-Math.PI / 2)` maps vertices to exact `(pt.x, 0..depth, pt.z)`.
 */
export function createFootprintShape(
  outerRing: LocalPoint2D[],
  innerRings: LocalPoint2D[][] = [],
): THREE.Shape | null {
  const outer = cleanOpenRing(outerRing);
  if (outer.length < 3) return null;

  // Enforce CCW outer winding in (x, -z) shape coordinates
  const orderedOuter = signedAreaShapeXY(outer) < 0 ? [...outer].reverse() : outer;
  const shape = new THREE.Shape();
  shape.moveTo(orderedOuter[0].x, -orderedOuter[0].z);
  for (let i = 1; i < orderedOuter.length; i++) {
    shape.lineTo(orderedOuter[i].x, -orderedOuter[i].z);
  }
  shape.closePath();

  for (const rawHole of innerRings) {
    const hole = cleanOpenRing(rawHole);
    if (hole.length < 3) continue;
    // Enforce CW inner winding in (x, -z) shape coordinates
    const orderedHole = signedAreaShapeXY(hole) > 0 ? [...hole].reverse() : hole;
    const holePath = new THREE.Path();
    holePath.moveTo(orderedHole[0].x, -orderedHole[0].z);
    for (let i = 1; i < orderedHole.length; i++) {
      holePath.lineTo(orderedHole[i].x, -orderedHole[i].z);
    }
    holePath.closePath();
    shape.holes.push(holePath);
  }

  return shape;
}

/**
 * Extrudes an arbitrary OSM polygon (with optional inner courtyard holes) directly into
 * grounded Three.js world XZ coordinates (`y = baseY .. baseY + height`).
 */
export function createExtrudedFootprintGeometry(
  outerRing: LocalPoint2D[],
  height: number,
  options: {
    innerRings?: LocalPoint2D[][];
    baseY?: number;
    bevelThickness?: number;
    bevelSize?: number;
    uvScale?: number;
  } = {},
): THREE.BufferGeometry | null {
  const shape = createFootprintShape(outerRing, options.innerRings ?? []);
  if (!shape) return null;

  const bevelSize = options.bevelSize ?? 0;
  const bevelThickness = options.bevelThickness ?? 0;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, height),
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: bevelSize > 0 ? 1 : 0,
    curveSegments: 4,
  });
  geo.rotateX(-Math.PI / 2);

  const uvScale = options.uvScale ?? 0.14;
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const baseY = options.baseY ?? 0;

  if (pos && norm && uv) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i) + baseY;
      const z = pos.getZ(i);
      pos.setY(i, y);

      const ny = Math.abs(norm.getY(i));
      if (ny > 0.7) {
        uv.setXY(i, x * uvScale, z * uvScale);
      } else {
        const horiz = Math.abs(norm.getX(i)) > Math.abs(norm.getZ(i)) ? z : x;
        uv.setXY(i, horiz * uvScale, y * uvScale);
      }
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
  }

  geo.computeBoundingSphere();
  return geo;
}

/**
 * Derives the exact oriented rectangular coordinate frame from an OSM building footprint
 * using its longest edge as the primary facade U-axis.
 */
export function computeOrientedFrameFromFootprint(
  outerRing: LocalPoint2D[],
  preferredFrontPoint?: LocalPoint2D,
): OrientedBuildingFrame {
  const pts = cleanOpenRing(outerRing);
  if (pts.length < 3) {
    return {
      centerX: 0,
      centerZ: 0,
      uX: 1,
      uZ: 0,
      vX: 0,
      vZ: -1,
      yawRadians: 0,
      widthU: 10,
      depthV: 10,
    };
  }

  // Pick longest edge (or edge closest to preferredFrontPoint) for primary U-axis
  let bestScore = -1;
  let bestUX = 1;
  let bestUZ = 0;

  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;

    let score = len;
    if (preferredFrontPoint) {
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const d = Math.hypot(mx - preferredFrontPoint.x, mz - preferredFrontPoint.z);
      score = len - d * 0.6;
    }

    if (score > bestScore) {
      bestScore = score;
      bestUX = dx / len;
      bestUZ = dz / len;
    }
  }

  // Right-handed horizontal frame: +X_local = (uX, uZ), -Z_local = (vX, vZ) = 90 deg CCW from U
  // Wait: in Three.js rotation.y = yaw maps (1,0,0)->(cosY, 0, -sinY) and (0,0,-1)->(-sinY, 0, -cosY).
  // So cosY = uX, -sinY = uZ => yawRadians = Math.atan2(-uZ, uX), and -Z_local = (uZ, -uX)!
  const yawRadians = Math.atan2(-bestUZ, bestUX);
  const vX = bestUZ;
  const vZ = -bestUX;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  for (const p of pts) {
    const u = p.x * bestUX + p.z * bestUZ;
    const v = p.x * vX + p.z * vZ;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  const midU = (minU + maxU) * 0.5;
  const midV = (minV + maxV) * 0.5;

  return {
    centerX: midU * bestUX + midV * vX,
    centerZ: midU * bestUZ + midV * vZ,
    uX: bestUX,
    uZ: bestUZ,
    vX,
    vZ,
    yawRadians,
    widthU: Math.max(1, maxU - minU),
    depthV: Math.max(1, maxV - minV),
  };
}

/**
 * Generates an extruded sandstone arcade wall centered at X=0 (`-length/2 .. +length/2`),
 * bottom at Y=0 (`0 .. height`), depth centered at Z=0 (`-thickness/2 .. +thickness/2`),
 * carved with rhythmic pointed Indo-Gothic arched openings!
 */
export function createPointedArchArcadeWallGeometry(
  length: number,
  height: number,
  thickness: number,
  bayCount: number,
  options: {
    archWidthRatio?: number;
    archSpringY?: number;
    archApexY?: number;
    minPierWidth?: number;
    uvScale?: number;
  } = {},
): THREE.BufferGeometry {
  const halfLen = length * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-halfLen, 0);
  shape.lineTo(halfLen, 0);
  shape.lineTo(halfLen, height);
  shape.lineTo(-halfLen, height);
  shape.closePath();

  const count = Math.max(1, bayCount);
  const bayWidth = length / count;
  const minPier = options.minPierWidth ?? 0.55;
  const archW = Math.min(bayWidth * (options.archWidthRatio ?? 0.62), bayWidth - minPier);
  const halfArchW = archW * 0.5;
  const springY = Math.min(height * 0.65, options.archSpringY ?? height * 0.44);
  const apexY = Math.min(height - 0.55, options.archApexY ?? height * 0.78);

  if (archW >= 0.8 && apexY > springY + 0.35) {
    for (let i = 0; i < count; i++) {
      const cx = -halfLen + (i + 0.5) * bayWidth;
      const hole = new THREE.Path();
      hole.moveTo(cx - halfArchW, 0.02);
      hole.lineTo(cx - halfArchW, springY);
      hole.quadraticCurveTo(cx - halfArchW * 0.75, apexY * 0.92, cx, apexY);
      hole.quadraticCurveTo(cx + halfArchW * 0.75, apexY * 0.92, cx + halfArchW, springY);
      hole.lineTo(cx + halfArchW, 0.02);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geo.translate(0, 0, -thickness * 0.5);

  const uvScale = options.uvScale ?? 0.22;
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (pos && norm && uv) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const horiz = Math.abs(norm.getX(i)) > 0.7 ? z : x;
      uv.setXY(i, horiz * uvScale, y * uvScale);
    }
    uv.needsUpdate = true;
  }

  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates an extruded wall pierced by rectangular recessed window bays or doors.
 */
export function createPunchedWindowWallGeometry(
  length: number,
  height: number,
  thickness: number,
  cols: number,
  rows: number,
  options: {
    sillHeight?: number;
    winHeightRatio?: number;
    winWidthRatio?: number;
    uvScale?: number;
  } = {},
): THREE.BufferGeometry {
  const halfLen = length * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-halfLen, 0);
  shape.lineTo(halfLen, 0);
  shape.lineTo(halfLen, height);
  shape.lineTo(-halfLen, height);
  shape.closePath();

  const cCount = Math.max(1, cols);
  const rCount = Math.max(1, rows);
  const cellW = length / cCount;
  const cellH = height / rCount;
  const winW = cellW * (options.winWidthRatio ?? 0.52);
  const winH = cellH * (options.winHeightRatio ?? 0.54);
  const sillOffset = options.sillHeight ?? cellH * 0.24;

  for (let r = 0; r < rCount; r++) {
    const y0 = r * cellH + sillOffset;
    const y1 = Math.min((r + 1) * cellH - 0.35, y0 + winH);
    if (y1 - y0 < 0.4) continue;
    for (let c = 0; c < cCount; c++) {
      const cx = -halfLen + (c + 0.5) * cellW;
      const hw = winW * 0.5;
      const hole = new THREE.Path();
      hole.moveTo(cx - hw, y0);
      hole.lineTo(cx + hw, y0);
      hole.lineTo(cx + hw, y1);
      hole.lineTo(cx - hw, y1);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -thickness * 0.5);

  const uvScale = options.uvScale ?? 0.2;
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (pos && norm && uv) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const horiz = Math.abs(norm.getX(i)) > 0.7 ? z : x;
      uv.setXY(i, horiz * uvScale, y * uvScale);
    }
    uv.needsUpdate = true;
  }

  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a BoxGeometry whose UVs are scaled directly by real-world meters (`uvScale`)
 * rather than normalized [0..1] per box face, eliminating texture stretching on long cornices and beams.
 */
export function createBoxGeometryWorldUV(
  width: number,
  height: number,
  depth: number,
  uvScale: number = 0.22,
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth);
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (pos && norm && uv) {
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (ny > 0.7) {
        uv.setXY(i, x * uvScale, z * uvScale);
      } else if (nx > 0.7) {
        uv.setXY(i, z * uvScale, y * uvScale);
      } else {
        uv.setXY(i, x * uvScale, y * uvScale);
      }
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function hashDeterministically(idx: number, seed: number): number {
  let h = (idx * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function ensureNonIndexedGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return geo.index ? geo.toNonIndexed() : geo;
}

export function createOrganicNeemCanopyGeometry(): THREE.BufferGeometry {
  const lobes: Array<{ r: number; sx: number; sy: number; sz: number; tx: number; ty: number; tz: number }> = [
    { r: 1.95, sx: 1.24, sy: 0.7, sz: 1.18, tx: 0.0, ty: 4.95, tz: 0.0 },
    { r: 1.55, sx: 1.18, sy: 0.66, sz: 1.12, tx: 1.48, ty: 4.4, tz: 0.58 },
    { r: 1.5, sx: 1.14, sy: 0.68, sz: 1.16, tx: -1.42, ty: 4.5, tz: -0.55 },
    { r: 1.38, sx: 1.1, sy: 0.74, sz: 1.06, tx: 0.28, ty: 5.55, tz: -0.95 },
    { r: 1.35, sx: 1.12, sy: 0.64, sz: 1.08, tx: -0.82, ty: 4.25, tz: 1.15 },
    { r: 1.26, sx: 1.08, sy: 0.66, sz: 1.04, tx: 1.05, ty: 4.75, tz: -1.05 },
    { r: 1.18, sx: 1.04, sy: 0.72, sz: 1.02, tx: -0.25, ty: 5.75, tz: 0.45 },
  ];

  const parts: THREE.BufferGeometry[] = [];
  lobes.forEach((l, li) => {
    const g = ensureNonIndexedGeo(new THREE.DodecahedronGeometry(l.r, 1));
    g.scale(l.sx, l.sy, l.sz);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = (hashDeterministically(i + li * 97, 503) - 0.5) * 0.24;
      pos.setXYZ(i, vx * (1 + n), vy * (1 + n * 0.7), vz * (1 + n));
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.translate(l.tx, l.ty, l.tz);
    parts.push(g);
  });

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? new THREE.DodecahedronGeometry(2.4, 1);
}

export function createForkedNeemTrunkGeometry(): THREE.BufferGeometry {
  const rootFlare = ensureNonIndexedGeo(new THREE.CylinderGeometry(0.42, 0.64, 0.75, 7));
  rootFlare.translate(0, 0.375, 0);

  const base = ensureNonIndexedGeo(new THREE.CylinderGeometry(0.24, 0.42, 2.85, 7));
  base.translate(0, 1.95, 0);

  const limbA = ensureNonIndexedGeo(new THREE.CylinderGeometry(0.11, 0.21, 2.15, 6));
  limbA.rotateZ(-0.48);
  limbA.rotateY(0.32);
  limbA.translate(0.58, 3.68, 0.24);

  const limbB = ensureNonIndexedGeo(new THREE.CylinderGeometry(0.11, 0.2, 2.1, 6));
  limbB.rotateZ(0.44);
  limbB.rotateY(-0.45);
  limbB.translate(-0.56, 3.72, -0.22);

  const limbC = ensureNonIndexedGeo(new THREE.CylinderGeometry(0.09, 0.16, 1.85, 6));
  limbC.rotateX(0.42);
  limbC.rotateZ(0.15);
  limbC.translate(-0.18, 3.85, 0.45);

  const merged = mergeGeometries([rootFlare, base, limbA, limbB, limbC], false);
  rootFlare.dispose();
  base.dispose();
  limbA.dispose();
  limbB.dispose();
  limbC.dispose();
  return merged ?? new THREE.CylinderGeometry(0.22, 0.38, 3.6, 7);
}

/**
 * Builds an extruded facade wall pierced by a tripartite Venetian-Gothic pointed window trio
 * (taller central pointed bay flanked by two lower pointed bays above a solid lower masonry sill).
 */
export function createTripartiteGothicWallGeometry(
  width: number,
  height: number,
  thickness: number,
  options: {
    sillY?: number;
    sideWidth?: number;
    centerWidth?: number;
    sideOffset?: number;
    sideSpringY?: number;
    sideApexY?: number;
    centerSpringY?: number;
    centerApexY?: number;
    uvScale?: number;
  } = {},
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, height);
  shape.lineTo(-hw, height);
  shape.closePath();

  const sillY = options.sillY ?? 1.48;
  const sideW = options.sideWidth ?? 1.38;
  const centerW = options.centerWidth ?? 1.84;
  const sideOffset = options.sideOffset ?? 2.24;
  const bays = [
    {
      cx: -sideOffset,
      w: sideW,
      springY: options.sideSpringY ?? 3.55,
      apexY: options.sideApexY ?? 5.65,
    },
    {
      cx: 0,
      w: centerW,
      springY: options.centerSpringY ?? 4.05,
      apexY: options.centerApexY ?? 6.85,
    },
    {
      cx: sideOffset,
      w: sideW,
      springY: options.sideSpringY ?? 3.55,
      apexY: options.sideApexY ?? 5.65,
    },
  ];

  for (const b of bays) {
    const hbw = b.w * 0.5;
    const hole = new THREE.Path();
    hole.moveTo(b.cx - hbw, sillY);
    hole.lineTo(b.cx - hbw, b.springY);
    hole.quadraticCurveTo(b.cx - hbw * 0.8, b.apexY * 0.94, b.cx, b.apexY);
    hole.quadraticCurveTo(b.cx + hbw * 0.8, b.apexY * 0.94, b.cx + hbw, b.springY);
    hole.lineTo(b.cx + hbw, sillY);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 7,
  });
  geo.translate(0, 0, -thickness * 0.5);

  const uvScale = options.uvScale ?? 0.24;
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (pos && norm && uv) {
    for (let i = 0; i < pos.count; i++) {
      const horiz = Math.abs(norm.getX(i)) > 0.7 ? pos.getZ(i) : pos.getX(i);
      uv.setXY(i, horiz * uvScale, pos.getY(i) * uvScale);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a 4-sided truncated hipped pyramid roof (`baseWidth × baseDepth` at `y = 0`
 * sloping evenly to a flat rectangular summit `topWidth × topDepth` at `y = height`)
 * with slope-aligned UVs so corrugated zinc sheeting runs perpendicular to the eaves.
 */
export function createTruncatedHippedRoofGeometry(
  baseWidth: number,
  topWidth: number,
  height: number,
  uvScale: number = 0.3,
  baseDepth: number = baseWidth,
  topDepth: number = topWidth,
): THREE.BufferGeometry {
  const hbw = baseWidth * 0.5;
  const hbd = baseDepth * 0.5;
  const htw = topWidth * 0.5;
  const htd = topDepth * 0.5;

  const b = [
    [-hbw, 0, hbd],
    [hbw, 0, hbd],
    [hbw, 0, -hbd],
    [-hbw, 0, -hbd],
  ];
  const t = [
    [-htw, height, htd],
    [htw, height, htd],
    [htw, height, -htd],
    [-htw, height, -htd],
  ];

  const slopeH = Math.hypot((baseWidth - topWidth) * 0.5, height);
  const positions: number[] = [];
  const uvs: number[] = [];
  const pushSlopeTri = (
    v0: number[],
    v1: number[],
    v2: number[],
    u0: number,
    w0: number,
    u1: number,
    w1: number,
    u2: number,
    w2: number,
  ) => {
    positions.push(v0[0], v0[1], v0[2], v1[0], v1[1], v1[2], v2[0], v2[1], v2[2]);
    uvs.push(u0 * uvScale, w0 * uvScale, u1 * uvScale, w1 * uvScale, u2 * uvScale, w2 * uvScale);
  };

  const baseSpan = [baseWidth, baseDepth, baseWidth, baseDepth];
  const topSpan = [topWidth, topDepth, topWidth, topDepth];
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    const hb = baseSpan[i] * 0.5;
    const ht = topSpan[i] * 0.5;
    pushSlopeTri(b[i], b[next], t[next], -hb, 0, hb, 0, ht, slopeH);
    pushSlopeTri(b[i], t[next], t[i], -hb, 0, ht, slopeH, -ht, slopeH);
  }

  // Flat summit roof deck & underside closure
  pushSlopeTri(t[0], t[1], t[2], -htw, -htd, htw, -htd, htw, htd);
  pushSlopeTri(t[0], t[2], t[3], -htw, -htd, htw, htd, -htw, htd);
  pushSlopeTri(b[0], b[2], b[1], -hbw, -hbd, hbw, hbd, hbw, -hbd);
  pushSlopeTri(b[0], b[3], b[2], -hbw, -hbd, -hbw, hbd, hbw, hbd);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Merges a repeating row of stone machicolation/modillion corbel brackets and arched lintels
 * along `X ∈ [-spanWidth/2 .. +spanWidth/2]`, `Y ∈ [0 .. height]`, `Z ∈ [-depth/2 .. +depth/2]`
 * into a single clean draw call per facade.
 */
export function createMachicolatedFriezeGeometry(
  spanWidth: number,
  archCount: number,
  height: number,
  depth: number,
  uvScale: number = 0.24,
  options: {
    corbelWidth?: number;
    archBandHeight?: number;
  } = {},
): THREE.BufferGeometry {
  const count = Math.max(1, archCount);
  const step = spanWidth / count;
  const corbelW = Math.min(step * 0.44, options.corbelWidth ?? 0.34);
  const archH = Math.min(height * 0.45, options.archBandHeight ?? height * 0.34);
  const parts: THREE.BufferGeometry[] = [];

  for (let i = 0; i <= count; i++) {
    const x = -spanWidth * 0.5 + i * step;
    const c = createBoxGeometryWorldUV(corbelW, height, depth, uvScale);
    c.translate(x, height * 0.5, 0);
    parts.push(ensureNonIndexedGeo(c));
    c.dispose();

    if (i < count) {
      const cap = createBoxGeometryWorldUV(Math.max(0.1, step - corbelW * 0.45), archH, depth, uvScale);
      cap.translate(x + step * 0.5, height - archH * 0.5, 0);
      parts.push(ensureNonIndexedGeo(cap));
      cap.dispose();
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? createBoxGeometryWorldUV(spanWidth, height, depth, uvScale);
}


