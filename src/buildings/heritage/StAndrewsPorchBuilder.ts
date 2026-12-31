import * as THREE from 'three';
import type { StAndrewsMaterialBundle } from './StAndrewsMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export type StAndrewsPorchFacetRole = 'open_arch' | 'recessed_blind' | 'solid_attached';

export interface PorchPointUV {
  u: number;
  v: number;
}

export interface StAndrewsPorchSpec {
  /** Base plinth height matching SA-03 main church limestone plinth. */
  plinthH: number;
  /** Interior paved porch floor elevation (meets church interiorFloorY = 0.35 via threshold). */
  floorY: number;
  /** Wall thickness along every octagonal facet (meters). */
  wallThickness: number;
  /** Masonry arch wall top right below lower eaves cornice. */
  wallTopY: number;
  /** Carved foliate eaves frieze band vertical bounds. */
  friezeBottomY: number;
  friezeTopY: number;
  /** Roof eaves base elevation (top of upper cornice lip). */
  eavesY: number;
  /** Octagonal pyramidal standing-seam roof apex elevation (without finial rod). */
  roofApexY: number;
  /** Slender finial rod tip elevation above ground datum. */
  finialTopY: number;
  /** Eaves overhang outside the masonry outer polygon vertices. */
  eavesOverhang: number;
  /** Clamped maximum U coordinate on the easternmost (rose-side) eave vertex so rose rim stays unobstructed. */
  roseClearMaxU: number;
  /** Church entrance portal center U coordinate on the south aisle end wall (`z = 0`). */
  entranceCenterU: number;
  /** Church entrance doorway clear width (meters). */
  entranceWidth: number;
  /** Church entrance doorway arch springing & apex elevations above ground datum. */
  entranceSpringY: number;
  entranceApexY: number;
  /** Aisle end wall thickness (`z = -aisleWallT .. 0`) for exact entrance reveal depth. */
  aisleWallT: number;
}

export const ST_ANDREWS_PORCH_DEFAULT_SPEC: Readonly<StAndrewsPorchSpec> = {
  plinthH: 1.08,
  floorY: 0.30,
  wallThickness: 0.58,
  wallTopY: 4.78,
  friezeBottomY: 4.94,
  friezeTopY: 5.26,
  eavesY: 5.45,
  roofApexY: 10.35,
  finialTopY: 11.15,
  eavesOverhang: 0.28,
  roseClearMaxU: -6.70,
  entranceCenterU: -11.45,
  entranceWidth: 1.96,
  entranceSpringY: 2.45,
  entranceApexY: 3.55,
  aisleWallT: 0.62,
};

export interface StAndrewsPorchBuildOptions {
  /** Ordered 6 exterior OSM porch vertices (`v0..v5`) in `kirkFrame` local (u = +X, v = +Z) coordinates. */
  exteriorVerticesUV: PorchPointUV[];
  materials: StAndrewsMaterialBundle;
  castShadows: boolean;
  idPrefix?: string;
  specOverrides?: Partial<StAndrewsPorchSpec>;
}

export interface StAndrewsPorchFacetInfo {
  index: number;
  role: StAndrewsPorchFacetRole;
  lengthMeters: number;
  midUV: PorchPointUV;
  outUV: PorchPointUV;
  openingWidthMeters: number;
}

export interface StAndrewsDoorLeafRig {
  pivot: THREE.Group;
  closedAngleRad: number;
  openAngleRad: number;
}

export interface StAndrewsPorchBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  centerUV: PorchPointUV;
  meanRadiusMeters: number;
  octagonVerticesUV: PorchPointUV[];
  facets: StAndrewsPorchFacetInfo[];
  entranceDoorLeaves: StAndrewsDoorLeafRig[];
}

function shapeSignedAreaXY(pts: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

/** Least-squares circle fit on the 6 real OSM exterior porch vertices to recover the true octagon center & radius. */
function fitCircleUV(pts: PorchPointUV[]): { cu: number; cv: number; radius: number } {
  const A: [number, number, number][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const B: [number, number, number] = [0, 0, 0];

  for (const p of pts) {
    const row = [2 * p.u, 2 * p.v, 1];
    const y = p.u * p.u + p.v * p.v;
    for (let i = 0; i < 3; i++) {
      B[i] += row[i] * y;
      for (let j = 0; j < 3; j++) {
        A[i][j] += row[i] * row[j];
      }
    }
  }

  for (let i = 0; i < 3; i++) {
    let maxRow = i;
    for (let k = i + 1; k < 3; k++) {
      if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
    }
    [A[i], A[maxRow]] = [A[maxRow], A[i]];
    [B[i], B[maxRow]] = [B[maxRow], B[i]];
    const pivot = Math.abs(A[i][i]) < 1e-8 ? 1e-8 : A[i][i];
    for (let k = i + 1; k < 3; k++) {
      const f = A[k][i] / pivot;
      for (let j = i; j < 3; j++) A[k][j] -= f * A[i][j];
      B[k] -= f * B[i];
    }
  }

  const sol = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let s = B[i];
    for (let j = i + 1; j < 3; j++) s -= A[i][j] * sol[j];
    sol[i] = s / (Math.abs(A[i][i]) < 1e-8 ? 1e-8 : A[i][i]);
  }

  const cu = sol[0];
  const cv = sol[1];
  const radius = Math.sqrt(Math.max(1.0, sol[2] + cu * cu + cv * cv));
  return { cu, cv, radius };
}

function applyBoxWorldUV(geo: THREE.BufferGeometry, uvScale: number = 0.25): THREE.BufferGeometry {
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  if (!pos || !norm) return geo;

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    } else if (ax >= az) {
      uvs[i * 2] = z * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createExtrudedPolygonSlab(
  vertsUV: PorchPointUV[],
  yBottom: number,
  yTop: number,
  uvScale: number = 0.24,
): THREE.BufferGeometry {
  // Shape in XY where X = u, Y = -v. Rotating -PI/2 around X maps (x, y, z) -> (x, z, -y) = (u, z, v).
  const pts = vertsUV.map((p) => ({ x: p.u, y: -p.v }));
  const ordered = shapeSignedAreaXY(pts) < 0 ? [...pts].reverse() : pts;
  const shape = new THREE.Shape();
  shape.moveTo(ordered[0].x, ordered[0].y);
  for (let i = 1; i < ordered.length; i++) shape.lineTo(ordered[i].x, ordered[i].y);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.02, yTop - yBottom), bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBottom, 0);
  return applyBoxWorldUV(geo, uvScale);
}

function buildPointedArchContour(
  cx: number,
  width: number,
  sillY: number,
  springY: number,
  apexY: number,
  segments: number = 8,
): { x: number; y: number }[] {
  const hw = width * 0.5;
  const pts: { x: number; y: number }[] = [
    { x: cx - hw, y: sillY },
    { x: cx - hw, y: springY },
  ];
  for (let s = 1; s < segments; s++) {
    const t = s / segments;
    const x = cx - hw + hw * t;
    const y = springY + (apexY - springY) * Math.sin(t * Math.PI * 0.5) ** 0.84;
    pts.push({ x, y });
  }
  pts.push({ x: cx, y: apexY });
  for (let s = 1; s < segments; s++) {
    const t = s / segments;
    const x = cx + hw * t;
    const y = apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.84);
    pts.push({ x, y });
  }
  pts.push({ x: cx + hw, y: springY });
  pts.push({ x: cx + hw, y: sillY });
  return pts;
}

/** Builds a pointed arch masonry facet wall (`z = -wallT .. 0`) with optional pierced opening. */
function createFacetArchWallGeometry(
  width: number,
  yBottom: number,
  yTop: number,
  wallT: number,
  opening: { width: number; sillY: number; springY: number; apexY: number } | null,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, yBottom);
  shape.lineTo(hw, yBottom);
  shape.lineTo(hw, yTop);
  shape.lineTo(-hw, yTop);
  shape.closePath();

  if (opening) {
    const pts = buildPointedArchContour(0, opening.width, opening.sillY, opening.springY, opening.apexY, 8);
    const ordered = shapeSignedAreaXY(pts) > 0 ? [...pts].reverse() : pts;
    const hole = new THREE.Path();
    hole.moveTo(ordered[0].x, ordered[0].y);
    for (let i = 1; i < ordered.length; i++) hole.lineTo(ordered[i].x, ordered[i].y);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, { depth: wallT, bevelEnabled: false });
  geo.translate(0, 0, -wallT);
  return applyBoxWorldUV(geo, 0.25);
}

/** Builds a stepped moulded pointed archivolt order band framing an open arch or recessed portal. */
function createArchOrderBandGeometry(
  innerW: number,
  springY: number,
  apexY: number,
  bandW: number,
  depth: number,
  startY: number,
  segments: number = 9,
): THREE.BufferGeometry {
  const hw = innerW * 0.5;
  const ow = hw + bandW;
  const shape = new THREE.Shape();
  shape.moveTo(-ow, startY);
  shape.lineTo(-ow, springY);
  for (let s = 1; s < segments; s++) {
    const t = s / segments;
    shape.lineTo(-ow + ow * t, springY + (apexY + bandW - springY) * Math.sin(t * Math.PI * 0.5) ** 0.84);
  }
  shape.lineTo(0, apexY + bandW);
  for (let s = 1; s < segments; s++) {
    const t = s / segments;
    shape.lineTo(ow * t, apexY + bandW - (apexY + bandW - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.84));
  }
  shape.lineTo(ow, springY);
  shape.lineTo(ow, startY);
  shape.lineTo(hw, startY);
  shape.lineTo(hw, springY);
  for (let s = segments - 1; s >= 1; s--) {
    const t = s / segments;
    shape.lineTo(hw * t, apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.84));
  }
  shape.lineTo(0, apexY);
  for (let s = segments - 1; s >= 1; s--) {
    const t = s / segments;
    shape.lineTo(-hw + hw * t, springY + (apexY - springY) * Math.sin(t * Math.PI * 0.5) ** 0.84);
  }
  shape.lineTo(-hw, springY);
  shape.lineTo(-hw, startY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  return applyBoxWorldUV(geo, 0.35);
}

/**
 * Builds a battered stepped stone corner buttress oriented along local `+Z` (radial outward along bisector).
 * Separated into limestone lower plinth stage and sandstone upper battered stages for authentic weathering.
 */
function createBatteredButtressStageGeometry(
  widthX: number,
  yBottom: number,
  yTop: number,
  projBottom: number,
  projTop: number,
  backInset: number = 0.24,
): THREE.BufferGeometry {
  // Profile in XY where X = Z_outward (then rotateY(-PI/2) maps +X -> +Z!)
  const shape = new THREE.Shape();
  shape.moveTo(-backInset, yBottom);
  shape.lineTo(projBottom, yBottom);
  shape.lineTo(projTop, yTop);
  shape.lineTo(-backInset, yTop);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: widthX, bevelEnabled: false });
  geo.translate(0, 0, -widthX * 0.5);
  // rotateY(-PI/2): (x, y, z) -> (-z, y, x) so profile +X maps to local +Z (outward)!
  geo.rotateY(-Math.PI / 2);
  return applyBoxWorldUV(geo, 0.26);
}

/**
 * Builds a closed solid 8-sided faceted pyramidal roof following the exact octagonal eaves vertices,
 * with clean outward normals, vertical eaves fascia, soffit underside, and standing-seam UVs running eave → apex.
 */
function createFacetedOctagonalRoofGeometry(
  eaveVertsUV: PorchPointUV[],
  centerUV: PorchPointUV,
  eavesY: number,
  apexY: number,
  fasciaThick: number = 0.16,
): THREE.BufferGeometry {
  const n = eaveVertsUV.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let cursor = 0;

  const pushTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    expectedOut: THREE.Vector3,
  ) => {
    const a = new THREE.Vector3(...p0);
    const b = new THREE.Vector3(...p1);
    const c = new THREE.Vector3(...p2);
    const nVec = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (nVec.dot(expectedOut) < 0) {
      positions.push(...p0, ...p2, ...p1);
      uvs.push(...uv0, ...uv2, ...uv1);
    } else {
      positions.push(...p0, ...p1, ...p2);
      uvs.push(...uv0, ...uv1, ...uv2);
    }
    indices.push(cursor, cursor + 1, cursor + 2);
    cursor += 3;
  };

  const apex: [number, number, number] = [centerUV.u, apexY, centerUV.v];
  const soffitCenter: [number, number, number] = [centerUV.u, eavesY - fasciaThick, centerUV.v];

  for (let i = 0; i < n; i++) {
    const a = eaveVertsUV[i];
    const b = eaveVertsUV[(i + 1) % n];
    const edgeLen = Math.hypot(b.u - a.u, b.v - a.v);
    const midU = (a.u + b.u) * 0.5 - centerUV.u;
    const midV = (a.v + b.v) * 0.5 - centerUV.v;
    const dist = Math.hypot(midU, midV);
    const slopeLen = Math.hypot(dist, apexY - eavesY);
    const outSlope = new THREE.Vector3(midU, dist * 0.85, midV).normalize();

    const pA: [number, number, number] = [a.u, eavesY, a.v];
    const pB: [number, number, number] = [b.u, eavesY, b.v];
    const pABot: [number, number, number] = [a.u, eavesY - fasciaThick, a.v];
    const pBBot: [number, number, number] = [b.u, eavesY - fasciaThick, b.v];

    // 1. Sloped outer standing-seam roof facet (U runs horizontally along eaves, V runs straight up to apex)
    pushTri(
      pA,
      pB,
      apex,
      [0, 0],
      [edgeLen / 2.2, 0],
      [edgeLen / 4.4, slopeLen / 2.2],
      outSlope,
    );

    // 2. Vertical eaves fascia lip
    const outHoriz = new THREE.Vector3(midU, 0, midV).normalize();
    pushTri(pA, pABot, pB, [0, 0.1], [0, 0], [edgeLen / 2.2, 0.1], outHoriz);
    pushTri(pB, pABot, pBBot, [edgeLen / 2.2, 0.1], [0, 0], [edgeLen / 2.2, 0], outHoriz);

    // 3. Underside closed soffit triangle facing straight down
    pushTri(
      pABot,
      pBBot,
      soffitCenter,
      [a.u * 0.2, a.v * 0.2],
      [b.u * 0.2, b.v * 0.2],
      [centerUV.u * 0.2, centerUV.v * 0.2],
      new THREE.Vector3(0, -1, 0),
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the dedicated SA-05 octagonal entrance porch of St. Andrew's Scottish Kirk (1868)
 * directly in `kirkFrame` local coordinates (`+X` = ENE, `+Y` = up, `+Z` = SSE).
 *
 * Uses the actual 6 exterior OSM porch vertices (`v0..v5`) from `way/782313857` plus 2 deterministic
 * interior closure vertices derived from a least-squares circle fit — preserving the exact unequal
 * facet lengths and church attachment geometry without shifting the footprint or touching the rose window.
 */
export function buildStAndrewsOctagonalPorch(
  options: StAndrewsPorchBuildOptions,
): StAndrewsPorchBuildResult {
  const { exteriorVerticesUV, materials, castShadows, idPrefix = 'saint_andrews_church' } = options;
  const spec: StAndrewsPorchSpec = {
    ...ST_ANDREWS_PORCH_DEFAULT_SPEC,
    ...options.specOverrides,
  };

  const group = new THREE.Group();
  group.name = `${idPrefix}_octagonal_porch`;
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    cast: boolean = castShadows,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  // 1. Derive true 8-sided polygon from the 6 real OSM vertices (v0..v5) + 2 interior closure vertices (v6..v7)
  const fit = fitCircleUV(exteriorVerticesUV);
  const centerUV: PorchPointUV = { u: fit.cu, v: fit.cv };
  const ang0 = Math.atan2(exteriorVerticesUV[0].v - fit.cv, exteriorVerticesUV[0].u - fit.cu);
  const angLast = Math.atan2(
    exteriorVerticesUV[exteriorVerticesUV.length - 1].v - fit.cv,
    exteriorVerticesUV[exteriorVerticesUV.length - 1].u - fit.cu,
  );
  // Compute positive counter-clockwise angular gap from v5 back around to v0
  let gap = ang0 - angLast;
  while (gap <= 0) gap += Math.PI * 2;
  const v6Ang = angLast + gap / 3;
  const v7Ang = angLast + (gap * 2) / 3;
  const v6: PorchPointUV = {
    u: fit.cu + Math.cos(v6Ang) * fit.radius,
    v: fit.cv + Math.sin(v6Ang) * fit.radius,
  };
  const v7: PorchPointUV = {
    u: fit.cu + Math.cos(v7Ang) * fit.radius,
    v: fit.cv + Math.sin(v7Ang) * fit.radius,
  };

  const octagonVerts: PorchPointUV[] = [...exteriorVerticesUV, v6, v7];
  const n = octagonVerts.length; // 8

  // 2. Foundation slab, limestone base plinth & paved hollow interior floor
  const foundationGeo = trackGeo(createExtrudedPolygonSlab(octagonVerts, 0, spec.floorY, 0.24));
  const foundation = makeMesh(foundationGeo, materials.plinthStone, `${idPrefix}_porch_foundation`, false);
  group.add(foundation);

  // Subtle exterior stepped octagonal plinth ring wrapping foundation base
  const expandFromCenter = (pts: PorchPointUV[], offset: number, clampRoseU: boolean = false): PorchPointUV[] =>
    pts.map((p) => {
      const du = p.u - centerUV.u;
      const dv = p.v - centerUV.v;
      const d = Math.hypot(du, dv) || 1;
      let u = p.u + (du / d) * offset;
      const v = p.v + (dv / d) * offset;
      if (clampRoseU && u > spec.roseClearMaxU) u = spec.roseClearMaxU;
      return { u, v };
    });

  // Exterior corner normals (for facet orientations & buttress angle bisectors)
  const facetInfos: StAndrewsPorchFacetInfo[] = [];
  const facetOutNorms: PorchPointUV[] = [];

  for (let i = 0; i < n; i++) {
    const a = octagonVerts[i];
    const b = octagonVerts[(i + 1) % n];
    const dx = b.u - a.u;
    const dz = b.v - a.v;
    const len = Math.hypot(dx, dz);
    const midU = (a.u + b.u) * 0.5;
    const midV = (a.v + b.v) * 0.5;
    let outU = dz / (len || 1);
    let outV = -dx / (len || 1);
    if (outU * (midU - centerUV.u) + outV * (midV - centerUV.v) < 0) {
      outU = -outU;
      outV = -outV;
    }
    facetOutNorms.push({ u: outU, v: outV });
  }

  // Shared colonnette & step geometries
  const colBaseGeo = trackGeo(createBoxGeometryWorldUV(0.28, 0.16, 0.28, 0.4));
  const colShaftGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.098, 0.92, 10));
  const colCapGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.095, 0.18, 10));
  const colAbacusGeo = trackGeo(createBoxGeometryWorldUV(0.32, 0.09, 0.32, 0.4));

  // 3. Build all 8 masonry facets with real wall thickness (`0.58 m`), openings & mouldings
  const facetsGroup = new THREE.Group();
  facetsGroup.name = `${idPrefix}_porch_walls`;
  group.add(facetsGroup);

  for (let i = 0; i < n; i++) {
    const a = octagonVerts[i];
    const b = octagonVerts[(i + 1) % n];
    const len = Math.hypot(b.u - a.u, b.v - a.v);
    const midU = (a.u + b.u) * 0.5;
    const midV = (a.v + b.v) * 0.5;
    const out = facetOutNorms[i];
    const yaw = Math.atan2(out.u, out.v);

    // Architectural facet role grounded in contemporary & archival photos:
    // - 0..3 (SE, SSE front, SSW, WSW): open pointed entrance arches into shaded vestibule
    // - 4 (WNW adjacent to aisle buttress_west_1): solid masonry wall with recessed blind pointed arch
    // - 5..7 (attached rear interior sides): solid masonry closure inside church SW corner
    const role: StAndrewsPorchFacetRole =
      i <= 3 ? 'open_arch' : i === 4 ? 'recessed_blind' : 'solid_attached';

    const openW = role === 'open_arch' ? Math.min(2.14, Math.max(1.52, len - 1.18)) : 0;
    const archSpringY = 2.34;
    const archApexY = Math.min(4.12, archSpringY + openW * 0.84);

    facetInfos.push({
      index: i,
      role,
      lengthMeters: len,
      midUV: { u: midU, v: midV },
      outUV: out,
      openingWidthMeters: openW,
    });

    const fGrp = new THREE.Group();
    fGrp.name = `${idPrefix}_porch_facet_${i}`;
    fGrp.position.set(midU, 0, midV);
    fGrp.rotation.y = yaw;
    fGrp.userData = { role, lengthMeters: Number(len.toFixed(3)) };
    facetsGroup.add(fGrp);

    const wallLen = len + 0.14; // slight corner overlap into bonding piers prevents hairline light seams

    if (role === 'open_arch') {
      // Lower pale-limestone plinth wall piers left & right of open doorway
      const pierPlinthW = Math.max(0.45, (wallLen - openW) * 0.5);
      const pierPlinthGeo = trackGeo(createBoxGeometryWorldUV(pierPlinthW, spec.plinthH, spec.wallThickness + 0.08, 0.28));
      for (const side of [-1, 1] as const) {
        const px = side * (openW * 0.5 + pierPlinthW * 0.5);
        const plinth = makeMesh(pierPlinthGeo, materials.plinthStone, `${idPrefix}_porch_facet_${i}_plinth_${side < 0 ? 'w' : 'e'}`, false);
        plinth.position.set(px, spec.plinthH * 0.5, -spec.wallThickness * 0.5 + 0.02);
        fGrp.add(plinth);

        // Moulded stone plinth cap band at y = 1.08 m
        const capGeo = trackGeo(createBoxGeometryWorldUV(pierPlinthW + 0.08, 0.10, spec.wallThickness + 0.14, 0.32));
        const cap = makeMesh(capGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_plinth_cap_${side < 0 ? 'w' : 'e'}`, false);
        cap.position.set(px, spec.plinthH + 0.04, -spec.wallThickness * 0.5 + 0.03);
        fGrp.add(cap);
      }

      // Main pierced masonry arch wall above plinth (y = 1.08 .. 4.78 m) with real 0.58 m depth
      const wallGeo = trackGeo(
        createFacetArchWallGeometry(wallLen, spec.plinthH, spec.wallTopY, spec.wallThickness, {
          width: openW,
          sillY: spec.plinthH,
          springY: archSpringY,
          apexY: archApexY,
        }),
      );
      fGrp.add(makeMesh(wallGeo, materials.ashlarStone, `${idPrefix}_porch_facet_${i}_wall`, castShadows));

      // Recessed outer arch order + projecting drip-mould hood + inner archivolt order
      const outerOrderGeo = trackGeo(
        createArchOrderBandGeometry(openW, archSpringY, archApexY, 0.20, 0.16, spec.plinthH, 9),
      );
      const outerOrder = makeMesh(outerOrderGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_arch_outer`, false);
      outerOrder.position.z = 0.02;
      fGrp.add(outerOrder);

      const hoodGeo = trackGeo(
        createArchOrderBandGeometry(openW + 0.30, archSpringY, archApexY + 0.14, 0.12, 0.14, archSpringY - 0.12, 9),
      );
      const hood = makeMesh(hoodGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_arch_hood`, false);
      hood.position.z = 0.08;
      fGrp.add(hood);

      const innerOrderGeo = trackGeo(
        createArchOrderBandGeometry(openW - 0.16, archSpringY, archApexY - 0.08, 0.14, 0.28, spec.plinthH, 9),
      );
      const innerOrder = makeMesh(innerOrderGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_arch_inner`, false);
      innerOrder.position.z = -0.22;
      fGrp.add(innerOrder);

      // Engaged corner colonnettes flanking each open arch supporting the inner archivolt springing
      for (const side of [-1, 1] as const) {
        const cx = side * (openW * 0.5 - 0.06);
        const cz = -0.05;
        const cBase = makeMesh(colBaseGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_col_base_${side < 0 ? 'w' : 'e'}`, false);
        cBase.position.set(cx, spec.plinthH + 0.08, cz);
        const cShaft = makeMesh(colShaftGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_col_shaft_${side < 0 ? 'w' : 'e'}`, false);
        cShaft.position.set(cx, spec.plinthH + 0.16 + 0.46, cz);
        const cCap = makeMesh(colCapGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_col_cap_${side < 0 ? 'w' : 'e'}`, false);
        cCap.position.set(cx, spec.plinthH + 0.16 + 0.92 + 0.09, cz);
        const cAb = makeMesh(colAbacusGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_col_impost_${side < 0 ? 'w' : 'e'}`, false);
        cAb.position.set(cx, spec.plinthH + 0.16 + 0.92 + 0.22, cz);
        fGrp.add(cBase, cShaft, cCap, cAb);
      }

      // 2 low stone approach steps descending cleanly from floor (0.30 m) outside open arches
      const stepW = openW + 0.46;
      const step1Geo = trackGeo(createBoxGeometryWorldUV(stepW, 0.16, 0.42, 0.28));
      const step1 = makeMesh(step1Geo, materials.plinthStone, `${idPrefix}_porch_facet_${i}_step_upper`, false);
      step1.position.set(0, 0.08, 0.16);
      const step2Geo = trackGeo(createBoxGeometryWorldUV(stepW + 0.26, 0.09, 0.34, 0.28));
      const step2 = makeMesh(step2Geo, materials.plinthStone, `${idPrefix}_porch_facet_${i}_step_lower`, false);
      step2.position.set(0, 0.045, 0.46);
      fGrp.add(step1, step2);
    } else if (role === 'recessed_blind') {
      // Solid WNW flank facet anchored beside WSW aisle wall, articulated with a shallow recessed pointed blind arch
      const plinthGeo = trackGeo(createBoxGeometryWorldUV(wallLen, spec.plinthH, spec.wallThickness + 0.08, 0.26));
      const plinth = makeMesh(plinthGeo, materials.plinthStone, `${idPrefix}_porch_facet_${i}_plinth`, false);
      plinth.position.set(0, spec.plinthH * 0.5, -spec.wallThickness * 0.5 + 0.02);
      fGrp.add(plinth);

      // Backing solid inner stone wall (recessed behind blind arch frame)
      const backGeo = trackGeo(createBoxGeometryWorldUV(wallLen, spec.wallTopY - spec.plinthH, spec.wallThickness * 0.68, 0.24));
      const back = makeMesh(backGeo, materials.ashlarStone, `${idPrefix}_porch_facet_${i}_wall_back`, castShadows);
      back.position.set(0, (spec.wallTopY + spec.plinthH) * 0.5, -spec.wallThickness * 0.66);
      fGrp.add(back);

      // Outer pierced stone face creating genuine 0.20 m blind-arch relief recess
      const blindW = Math.min(1.85, len - 1.25);
      const faceGeo = trackGeo(
        createFacetArchWallGeometry(wallLen, spec.plinthH, spec.wallTopY, 0.20, {
          width: blindW,
          sillY: spec.plinthH + 0.35,
          springY: 2.38,
          apexY: 3.75,
        }),
      );
      fGrp.add(makeMesh(faceGeo, materials.ashlarStone, `${idPrefix}_porch_facet_${i}_wall_face`, castShadows));

      const hoodGeo = trackGeo(
        createArchOrderBandGeometry(blindW + 0.16, 2.38, 3.84, 0.14, 0.14, 2.26, 8),
      );
      const hood = makeMesh(hoodGeo, materials.ashlarCarved, `${idPrefix}_porch_facet_${i}_blind_hood`, false);
      hood.position.z = 0.06;
      fGrp.add(hood);
    } else {
      // Interior church-attached closure facets (`5..7`): solid stone wall tying into SW aisle corner
      const solidGeo = trackGeo(createBoxGeometryWorldUV(wallLen, spec.wallTopY, spec.wallThickness, 0.24));
      const solid = makeMesh(solidGeo, materials.ashlarStone, `${idPrefix}_porch_facet_${i}_wall`, false);
      solid.position.set(0, spec.wallTopY * 0.5, -spec.wallThickness * 0.5);
      fGrp.add(solid);
    }
  }

  // 4. Exterior corner bonding piers & battered stepped stone buttresses (v0..v5)
  const buttressGroup = new THREE.Group();
  buttressGroup.name = `${idPrefix}_porch_buttresses`;
  group.add(buttressGroup);

  const cornerPierGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.34, spec.wallTopY - spec.plinthH, 8));
  const cornerPlinthGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.40, spec.plinthH, 8));

  const buttressPlinthGeo = trackGeo(createBatteredButtressStageGeometry(0.76, 0, spec.plinthH + 0.06, 0.94, 0.88, 0.28));
  const buttressLowerGeo = trackGeo(createBatteredButtressStageGeometry(0.70, spec.plinthH + 0.06, 3.05, 0.86, 0.66, 0.28));
  const buttressMidCapGeo = trackGeo(createBatteredButtressStageGeometry(0.78, 3.05, 3.22, 0.72, 0.58, 0.26));
  const buttressUpperGeo = trackGeo(createBatteredButtressStageGeometry(0.60, 3.22, 4.74, 0.56, 0.38, 0.24));
  const buttressTopCapGeo = trackGeo(createBatteredButtressStageGeometry(0.68, 4.74, 4.92, 0.44, 0.22, 0.22));

  // Corner indices 0..5 correspond to the 6 exterior OSM vertices
  for (let vi = 0; vi < exteriorVerticesUV.length; vi++) {
    const p = exteriorVerticesUV[vi];
    const prevN = facetOutNorms[(vi - 1 + n) % n];
    const nextN = facetOutNorms[vi];
    let bx = prevN.u + nextN.u;
    let bz = prevN.v + nextN.v;
    const bLen = Math.hypot(bx, bz) || 1;
    bx /= bLen;
    bz /= bLen;

    // Slight inward bonding core cylinder closes every mitered corner cleanly
    const bondPlinth = makeMesh(cornerPlinthGeo, materials.plinthStone, `${idPrefix}_porch_corner_${vi}_plinth`, false);
    bondPlinth.position.set(p.u - bx * 0.24, spec.plinthH * 0.5, p.v - bz * 0.24);
    const bondPier = makeMesh(cornerPierGeo, materials.ashlarStone, `${idPrefix}_porch_corner_${vi}_pier`, false);
    bondPier.position.set(p.u - bx * 0.24, spec.plinthH + (spec.wallTopY - spec.plinthH) * 0.5, p.v - bz * 0.24);
    buttressGroup.add(bondPlinth, bondPier);

    if (vi >= 1 && vi <= 4) {
      // Full battered stepped buttress at each projecting exterior corner (matching both photos!)
      const bGrp = new THREE.Group();
      bGrp.name = `${idPrefix}_porch_buttress_${vi}`;
      bGrp.position.set(p.u, 0, p.v);
      bGrp.rotation.y = Math.atan2(bx, bz);
      buttressGroup.add(bGrp);

      bGrp.add(makeMesh(buttressPlinthGeo, materials.plinthStone, `${bGrp.name}_plinth`, castShadows));
      bGrp.add(makeMesh(buttressLowerGeo, materials.ashlarStone, `${bGrp.name}_lower`, castShadows));
      bGrp.add(makeMesh(buttressMidCapGeo, materials.ashlarCarved, `${bGrp.name}_mid_cap`, false));
      bGrp.add(makeMesh(buttressUpperGeo, materials.ashlarStone, `${bGrp.name}_upper`, castShadows));
      bGrp.add(makeMesh(buttressTopCapGeo, materials.ashlarCarved, `${bGrp.name}_top_cap`, false));
    } else if (vi === 5) {
      // Slender wall-return pilaster tying v5 cleanly into WSW aisle wall
      const pilGeo = trackGeo(createBatteredButtressStageGeometry(0.56, 0, 4.78, 0.54, 0.34, 0.22));
      const pil = makeMesh(pilGeo, materials.ashlarStone, `${idPrefix}_porch_pilaster_west`, castShadows);
      pil.position.set(p.u, 0, p.v);
      pil.rotation.y = Math.atan2(bx, bz);
      buttressGroup.add(pil);
    } else if (vi === 0) {
      // Flush low-projection stop pilaster at v0 (strictly clamped clear of rose window outer rim!)
      const pilGeo = trackGeo(createBoxGeometryWorldUV(0.36, spec.wallTopY, 0.22, 0.28));
      const pil = makeMesh(pilGeo, materials.ashlarCarved, `${idPrefix}_porch_pilaster_rose_stop`, false);
      pil.position.set(p.u - 0.14, spec.wallTopY * 0.5, p.v + 0.08);
      pil.rotation.y = Math.atan2(facetOutNorms[0].u, facetOutNorms[0].v);
      buttressGroup.add(pil);
    }
  }

  // 5. Moulded eaves cornice, recessed frieze backing, carved foliate frieze band (instanced), & upper eaves lip
  const corniceLowerVerts = expandFromCenter(octagonVerts, 0.20, true);
  const corniceLowerGeo = trackGeo(createExtrudedPolygonSlab(corniceLowerVerts, spec.wallTopY, spec.friezeBottomY, 0.28));
  group.add(makeMesh(corniceLowerGeo, materials.ashlarCarved, `${idPrefix}_porch_cornice_lower`, false));

  const friezeBackVerts = expandFromCenter(octagonVerts, 0.08, true);
  const friezeBackGeo = trackGeo(createExtrudedPolygonSlab(friezeBackVerts, spec.friezeBottomY, spec.friezeTopY, 0.28));
  group.add(makeMesh(friezeBackGeo, materials.ashlarStone, `${idPrefix}_porch_frieze_backing`, false));

  const corniceUpperVerts = expandFromCenter(octagonVerts, 0.26, true);
  const corniceUpperGeo = trackGeo(createExtrudedPolygonSlab(corniceUpperVerts, spec.friezeTopY, spec.eavesY, 0.28));
  group.add(makeMesh(corniceUpperGeo, materials.ashlarCarved, `${idPrefix}_porch_cornice_upper`, castShadows));

  // Instanced carved rhythmic foliate/scroll corbel blocks around the 5 exterior facets (matching photos!)
  const friezeCorbelShape = new THREE.Shape();
  friezeCorbelShape.moveTo(-0.08, 0);
  friezeCorbelShape.lineTo(0.08, 0);
  friezeCorbelShape.lineTo(0.14, 0.18);
  friezeCorbelShape.lineTo(0.11, 0.29);
  friezeCorbelShape.lineTo(-0.11, 0.29);
  friezeCorbelShape.lineTo(-0.14, 0.18);
  friezeCorbelShape.closePath();
  const friezeCorbelGeo = trackGeo(new THREE.ExtrudeGeometry(friezeCorbelShape, { depth: 0.15, bevelEnabled: false }));
  friezeCorbelGeo.translate(0, 0, -0.02);
  applyBoxWorldUV(friezeCorbelGeo, 0.55);

  const friezeTransforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 5; i++) {
    const a = octagonVerts[i];
    const b = octagonVerts[(i + 1) % n];
    const out = facetOutNorms[i];
    const len = Math.hypot(b.u - a.u, b.v - a.v);
    const count = Math.max(5, Math.round(len / 0.44));
    const yaw = Math.atan2(out.u, out.v);
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      const cu = a.u + (b.u - a.u) * t + out.u * 0.08;
      const cv = a.v + (b.v - a.v) * t + out.v * 0.08;
      dummy.position.set(cu, spec.friezeBottomY + 0.01, cv);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      friezeTransforms.push(dummy.matrix.clone());
    }
  }
  const friezeInst = new THREE.InstancedMesh(friezeCorbelGeo, materials.ashlarCarved, friezeTransforms.length);
  friezeInst.name = `${idPrefix}_porch_foliate_frieze`;
  friezeInst.receiveShadow = true;
  friezeTransforms.forEach((m, idx) => friezeInst.setMatrixAt(idx, m));
  friezeInst.instanceMatrix.needsUpdate = true;
  friezeInst.computeBoundingSphere();
  group.add(friezeInst);

  // Dark interior portico ceiling soffit closing roof underside inside arches
  const soffitGeo = trackGeo(createExtrudedPolygonSlab(octagonVerts, spec.wallTopY - 0.14, spec.wallTopY, 0.3));
  group.add(makeMesh(soffitGeo, materials.interiorShadow, `${idPrefix}_porch_ceiling_soffit`, false));

  // 6. True 8-sided faceted pyramidal standing-seam roof + 8 hip ridge ribs + collar & slender finial rod
  const roofGroup = new THREE.Group();
  roofGroup.name = `${idPrefix}_porch_roof`;
  group.add(roofGroup);

  const roofEaveVerts = expandFromCenter(octagonVerts, spec.eavesOverhang, true);
  const roofGeo = trackGeo(
    createFacetedOctagonalRoofGeometry(roofEaveVerts, centerUV, spec.eavesY, spec.roofApexY, 0.16),
  );
  roofGroup.add(makeMesh(roofGeo, materials.porchRoofMetal, `${idPrefix}_porch_roof_body`, castShadows));

  // 8 crisp raised standing-seam hip ridge ribs along every octagonal hip from eaves corner to apex
  const ribDir = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const qRib = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const ev = roofEaveVerts[i];
    const pStart = new THREE.Vector3(ev.u, spec.eavesY + 0.02, ev.v);
    const pEnd = new THREE.Vector3(centerUV.u, spec.roofApexY + 0.02, centerUV.v);
    const len = pStart.distanceTo(pEnd);
    ribDir.subVectors(pEnd, pStart).normalize();
    qRib.setFromUnitVectors(upVec, ribDir);
    const ribGeo = trackGeo(new THREE.BoxGeometry(0.065, len, 0.065));
    const rib = makeMesh(ribGeo, materials.metalFlashings, `${idPrefix}_porch_roof_rib_${i}`, false);
    rib.position.copy(pStart).addScaledVector(ribDir, len * 0.5);
    rib.quaternion.copy(qRib);
    roofGroup.add(rib);
  }

  // Moulded apex cap collar & slender vertical finial rod (matching contemporary photo silhouette)
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.24, 0.34, 8));
  const collar = makeMesh(collarGeo, materials.metalFlashings, `${idPrefix}_porch_roof_collar`, false);
  collar.position.set(centerUV.u, spec.roofApexY + 0.02, centerUV.v);
  roofGroup.add(collar);

  const finialH = spec.finialTopY - (spec.roofApexY + 0.14);
  const finialGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.038, finialH, 6));
  const finial = makeMesh(finialGeo, materials.metalFlashings, `${idPrefix}_porch_roof_finial`, false);
  finial.position.set(centerUV.u, spec.roofApexY + 0.14 + finialH * 0.5, centerUV.v);
  roofGroup.add(finial);

  const ballGeo = trackGeo(new THREE.SphereGeometry(0.065, 8, 6));
  const ball = makeMesh(ballGeo, materials.metalFlashings, `${idPrefix}_porch_roof_finial_orb`, false);
  ball.position.set(centerUV.u, spec.roofApexY + 0.30, centerUV.v);
  roofGroup.add(ball);

  // 7. Recessed main church entrance portal set into the pierced south aisle end wall (`z = 0`)
  const doorGroup = new THREE.Group();
  doorGroup.name = `${idPrefix}_porch_church_entrance`;
  doorGroup.position.set(spec.entranceCenterU, 0, 0);
  group.add(doorGroup);

  const doorOuterBandGeo = trackGeo(
    createArchOrderBandGeometry(spec.entranceWidth, spec.entranceSpringY, spec.entranceApexY, 0.22, 0.22, spec.floorY, 8),
  );
  const doorOuterBand = makeMesh(doorOuterBandGeo, materials.ashlarCarved, `${idPrefix}_porch_entrance_surround`, false);
  doorOuterBand.position.z = 0.03;
  doorGroup.add(doorOuterBand);

  const doorHoodGeo = trackGeo(
    createArchOrderBandGeometry(spec.entranceWidth + 0.28, spec.entranceSpringY, spec.entranceApexY + 0.12, 0.12, 0.16, spec.entranceSpringY - 0.10, 8),
  );
  const doorHood = makeMesh(doorHoodGeo, materials.ashlarCarved, `${idPrefix}_porch_entrance_hood`, false);
  doorHood.position.z = 0.09;
  doorGroup.add(doorHood);

  // True jamb-hinged double seasoned teak doors opening inward into the nave (`-Z`)
  const fullDoorPts = buildPointedArchContour(
    0,
    spec.entranceWidth - 0.04,
    spec.floorY + 0.05,
    spec.entranceSpringY,
    spec.entranceApexY - 0.02,
    8,
  );
  const halfW = (spec.entranceWidth - 0.04) * 0.5;
  const doorZ = -spec.aisleWallT + 0.14;
  const strapGeo = trackGeo(createBoxGeometryWorldUV(0.54, 0.05, 0.03, 0.5));
  const ringGeo = trackGeo(new THREE.TorusGeometry(0.055, 0.012, 6, 12));
  const stileGeo = trackGeo(createBoxGeometryWorldUV(0.045, spec.entranceSpringY - spec.floorY - 0.06, 0.095, 0.5));
  const entranceDoorLeaves: StAndrewsDoorLeafRig[] = [];

  for (const side of [-1, 1] as const) {
    const isWest = side < 0;
    const pivot = new THREE.Group();
    pivot.name = `${idPrefix}_porch_entrance_leaf_pivot_${isWest ? 'w' : 'e'}`;
    pivot.position.set(side * halfW, 0, doorZ);
    doorGroup.add(pivot);

    // Clip arch contour cleanly to left (`x <= 0`) or right (`x >= 0`) half shifted to hinge origin (`x = 0`)
    const leafPts: { x: number; y: number }[] = [];
    for (const p of fullDoorPts) {
      if (isWest && p.x <= 0.001) {
        leafPts.push({ x: Math.min(0, p.x) + halfW, y: p.y });
      } else if (!isWest && p.x >= -0.001) {
        leafPts.push({ x: Math.max(0, p.x) - halfW, y: p.y });
      }
    }
    const leafShape = new THREE.Shape();
    if (leafPts.length >= 3) {
      const ordered = shapeSignedAreaXY(leafPts) < 0 ? [...leafPts].reverse() : leafPts;
      leafShape.moveTo(ordered[0].x, ordered[0].y);
      for (let i = 1; i < ordered.length; i++) leafShape.lineTo(ordered[i].x, ordered[i].y);
      leafShape.closePath();
    } else {
      const lx0 = isWest ? 0 : -halfW;
      const lx1 = isWest ? halfW : 0;
      leafShape.moveTo(lx0, spec.floorY + 0.05);
      leafShape.lineTo(lx1, spec.floorY + 0.05);
      leafShape.lineTo(lx1, spec.entranceSpringY);
      leafShape.lineTo(lx0, spec.entranceSpringY);
      leafShape.closePath();
    }
    const leafGeo = trackGeo(new THREE.ExtrudeGeometry(leafShape, { depth: 0.08, bevelEnabled: false }));
    applyBoxWorldUV(leafGeo, 0.55);
    const leafMesh = makeMesh(leafGeo, materials.porchTimberDoor, `${idPrefix}_porch_entrance_door_${isWest ? 'w' : 'e'}`, castShadows);
    pivot.add(leafMesh);

    // Meeting edge stile along center line
    const inwardDir = isWest ? 1 : -1;
    const edgeStile = makeMesh(stileGeo, materials.leadCameMetal, `${idPrefix}_porch_entrance_stile_${isWest ? 'w' : 'e'}`, false);
    edgeStile.position.set(inwardDir * (halfW - 0.022), (spec.entranceSpringY + spec.floorY + 0.04) * 0.5, 0.04);
    pivot.add(edgeStile);

    // Iron strap hinges & brass ring pulls on BOTH exterior (+Z) and interior (-Z) faces
    for (const faceZ of [-0.016, 0.096] as const) {
      for (const hy of [0.85, 2.05]) {
        const strap = makeMesh(strapGeo, materials.leadCameMetal, `${idPrefix}_porch_entrance_hinge_${hy > 1 ? 'top' : 'bot'}_${isWest ? 'w' : 'e'}_${faceZ > 0 ? 'ext' : 'int'}`, false);
        strap.position.set(inwardDir * 0.28, hy, faceZ);
        pivot.add(strap);
      }
      const pull = makeMesh(ringGeo, materials.interiorBrassTrim, `${idPrefix}_porch_entrance_pull_${isWest ? 'w' : 'e'}_${faceZ > 0 ? 'ext' : 'int'}`, false);
      pull.position.set(inwardDir * (halfW - 0.14), 1.38, faceZ + (faceZ > 0 ? 0.025 : -0.025));
      pivot.add(pull);
    }

    // Swing cleanly inward into the nave (`-Z`): west leaf (+X) -> +1.48 rad, east leaf (-X) -> -1.48 rad
    const openAngleRad = isWest ? 1.48 : -1.48;
    pivot.rotation.y = openAngleRad;
    entranceDoorLeaves.push({
      pivot,
      closedAngleRad: 0,
      openAngleRad,
    });
  }

  // Stone threshold uniting porch floor (0.30 m) cleanly with church interior floor (0.35 m)
  const threshGeo = trackGeo(createBoxGeometryWorldUV(spec.entranceWidth + 0.24, 0.08, spec.aisleWallT + 0.22, 0.3));
  const thresh = makeMesh(threshGeo, materials.plinthStone, `${idPrefix}_porch_entrance_threshold`, false);
  thresh.position.set(0, spec.floorY + 0.03, -spec.aisleWallT * 0.5 + 0.06);
  doorGroup.add(thresh);

  group.userData = {
    stage: 'SA-05',
    planSides: 8,
    exteriorOsmVertexCount: exteriorVerticesUV.length,
    centerUV,
    meanRadiusMeters: Number(fit.radius.toFixed(4)),
    openArchCount: facetInfos.filter((f) => f.role === 'open_arch').length,
    recessedBlindCount: facetInfos.filter((f) => f.role === 'recessed_blind').length,
    solidAttachedCount: facetInfos.filter((f) => f.role === 'solid_attached').length,
    friezeCorbelCount: friezeTransforms.length,
    wallThicknessMeters: spec.wallThickness,
    eavesYMeters: spec.eavesY,
    roofApexYMeters: spec.roofApexY,
    finialTopYMeters: spec.finialTopY,
    entranceCenterU: spec.entranceCenterU,
    entranceWidthMeters: spec.entranceWidth,
    facets: facetInfos,
    towerUnbuiltInterface: 'SA-06_reserved_untouched',
    doorLeafCertainty: 'interactive_jamb_hinged_double_teak',
  };

  return {
    group,
    geometries,
    centerUV,
    meanRadiusMeters: fit.radius,
    octagonVerticesUV: octagonVerts,
    facets: facetInfos,
    entranceDoorLeaves,
  };
}
