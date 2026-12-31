import * as THREE from 'three';
import { createBoxGeometryWorldUV } from './polygonGeometry';
import type { StAndrewsMaterialBundle } from './StAndrewsMaterials';
import type { StAndrewsDoorLeafRig } from './StAndrewsPorchBuilder';
import { ST_ANDREWS_TOWER_STAIR_SPEC } from './stAndrewsColliders';

export interface StAndrewsTowerSpec {
  /** Center X (local U in kirkFrame, +X = ENE). */
  centerU: number;
  /** Center Z (local V in kirkFrame, +Z = SSE). */
  centerZ: number;
  /** Lower bay footprint width along U (X) aligned to east aisle (4.775 m). */
  baseWidthU: number;
  /** Lower bay footprint depth along V (Z) aligned to bay 0 (5.35 m). */
  baseDepthZ: number;
  /** Ground datum (y = 0). */
  baseY: number;
  /** Limestone plinth top elevation. */
  plinthTopY: number;
  /** Top of lower masonry shaft / bottom of middle battered transition. */
  lowerShaftTopY: number;
  /** Top of battered transition / base stringcourse of circular oculus stage. */
  oculusStageBaseY: number;
  /** Center elevation of the 4 circular belfry oculi. */
  oculusCenterY: number;
  /** Top cornice elevation of oculus stage (carrying 4 corner gargoyles). */
  oculusStageTopY: number;
  /** Eaves/springing deck elevation of the belfry chamber. */
  belfryBaseY: number;
  /** Base elevation of the octagonal stone spire (tucked behind belfry gables). */
  belfryTopY: number;
  /** Peak elevation of the 4 projecting stone belfry gable pediments. */
  belfryGableApexY: number;
  /** Square shaft outer width at oculus stage (truly square for regular octagon transition). */
  oculusWidth: number;
  /** Square shaft outer width at belfry chamber. */
  belfryWidth: number;
  /** Outer radius across flats/vertices of regular 8-sided stone spire at base. */
  spireBaseRadius: number;
  /** Outer radius of regular 8-sided stone spire at stone cap base. */
  spireTopRadius: number;
  /** Stone spire apex elevation (before collar cap & slender metal cross finial). */
  spireStoneApexY: number;
  /** Top of slender terminal cross finial (~135 ft = 41.15 m documented overall height). */
  overallHeight: number;
}

export const ST_ANDREWS_TOWER_DEFAULT_SPEC: Readonly<StAndrewsTowerSpec> = {
  centerU: 4.4125,
  centerZ: -2.675,
  baseWidthU: 4.775,
  baseDepthZ: 5.35,
  baseY: 0.0,
  plinthTopY: 1.08,
  lowerShaftTopY: 11.4,
  oculusStageBaseY: 15.2,
  oculusCenterY: 17.6,
  oculusStageTopY: 20.05,
  belfryBaseY: 20.05,
  belfryTopY: 26.25,
  belfryGableApexY: 27.35,
  oculusWidth: 4.56,
  belfryWidth: 4.24,
  spireBaseRadius: 2.08,
  spireTopRadius: 0.145,
  spireStoneApexY: 38.65,
  overallHeight: 41.15,
};

export interface StAndrewsTowerBuildParams {
  materials: StAndrewsMaterialBundle;
  castShadows: boolean;
  idPrefix?: string;
  specOverrides?: Partial<StAndrewsTowerSpec>;
}

export interface StAndrewsTowerBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  spec: StAndrewsTowerSpec;
  bellPivot: THREE.Group;
  towerDoorLeaves: StAndrewsDoorLeafRig[];
}

/** Tri-planar meter-scaled box UV mapping so Gizri sandstone courses stay horizontal everywhere. */
function applyTowerWorldUV(geo: THREE.BufferGeometry, uvScale: number = 0.24): THREE.BufferGeometry {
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

function shapeSignedAreaXY(pts: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function pushPointedHoleCW(
  shape: THREE.Shape,
  cx: number,
  width: number,
  sillY: number,
  springY: number,
  apexY: number,
  archSegments: number = 8,
): void {
  const hw = width * 0.5;
  const pts: { x: number; y: number }[] = [
    { x: cx - hw, y: sillY },
    { x: cx - hw, y: springY },
  ];
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    pts.push({
      x: cx - hw + hw * t,
      y: springY + (apexY - springY) * Math.sin(t * Math.PI * 0.5) ** 0.82,
    });
  }
  pts.push({ x: cx, y: apexY });
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    pts.push({
      x: cx + hw * t,
      y: apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.82),
    });
  }
  pts.push({ x: cx + hw, y: springY });
  pts.push({ x: cx + hw, y: sillY });

  const ordered = shapeSignedAreaXY(pts) > 0 ? pts.reverse() : pts;
  const hole = new THREE.Path();
  hole.moveTo(ordered[0].x, ordered[0].y);
  for (let i = 1; i < ordered.length; i++) hole.lineTo(ordered[i].x, ordered[i].y);
  hole.closePath();
  shape.holes.push(hole);
}

function createPointedArchPanelGeo(
  width: number,
  sillY: number,
  springY: number,
  apexY: number,
  depth: number,
  archSegments: number = 8,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, sillY);
  shape.lineTo(-hw, springY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    shape.lineTo(-hw + hw * t, springY + (apexY - springY) * Math.sin(t * Math.PI * 0.5) ** 0.82);
  }
  shape.lineTo(0, apexY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    shape.lineTo(hw * t, apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.82));
  }
  shape.lineTo(hw, springY);
  shape.lineTo(hw, sillY);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  return applyTowerWorldUV(geo, 0.34);
}

function createPointedHoodMouldGeo(
  width: number,
  springY: number,
  apexY: number,
  bandW: number,
  depth: number,
  archSegments: number = 8,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw - bandW, springY - 0.14);
  shape.lineTo(-hw - bandW, springY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    shape.lineTo(
      -hw - bandW + (hw + bandW) * t,
      springY + (apexY + bandW - springY) * Math.sin(t * Math.PI * 0.5) ** 0.82,
    );
  }
  shape.lineTo(0, apexY + bandW);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    shape.lineTo(
      (hw + bandW) * t,
      apexY + bandW - (apexY + bandW - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.82),
    );
  }
  shape.lineTo(hw + bandW, springY);
  shape.lineTo(hw + bandW, springY - 0.14);
  shape.lineTo(hw, springY - 0.14);
  shape.lineTo(hw, springY);
  for (let s = archSegments - 1; s >= 1; s--) {
    const t = s / archSegments;
    shape.lineTo(hw * t, apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.82));
  }
  shape.lineTo(0, apexY);
  for (let s = archSegments - 1; s >= 1; s--) {
    const t = s / archSegments;
    shape.lineTo(-hw + hw * t, springY + (apexY - springY) * Math.sin(t * Math.PI * 0.5) ** 0.82);
  }
  shape.lineTo(-hw, springY);
  shape.lineTo(-hw, springY - 0.14);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  return applyTowerWorldUV(geo, 0.35);
}

/** Builds a clean tapered solid rectangular frustum with guaranteed outward normals & zero degenerate tris. */
function createTaperedRectPrismGeo(
  botW: number,
  botD: number,
  topW: number,
  topD: number,
  y0: number,
  y1: number,
): THREE.BufferGeometry {
  const bhw = botW * 0.5;
  const bhd = botD * 0.5;
  const thw = topW * 0.5;
  const thd = topD * 0.5;

  const verts = [
    // Bottom ring (0..3) CCW from top (+Y)
    [-bhw, y0, bhd],
    [bhw, y0, bhd],
    [bhw, y0, -bhd],
    [-bhw, y0, -bhd],
    // Top ring (4..7)
    [-thw, y1, thd],
    [thw, y1, thd],
    [thw, y1, -thd],
    [-thw, y1, -thd],
  ];

  const pos: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  // 4 side faces (outward CCW)
  for (let i = 0; i < 4; i++) {
    const ni = (i + 1) % 4;
    pushTri(verts[i], verts[ni], verts[4 + ni]);
    pushTri(verts[i], verts[4 + ni], verts[4 + i]);
  }
  // Top face (+Y)
  pushTri(verts[4], verts[5], verts[6]);
  pushTri(verts[4], verts[6], verts[7]);
  // Bottom face (-Y)
  pushTri(verts[0], verts[2], verts[1]);
  pushTri(verts[0], verts[3], verts[2]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return applyTowerWorldUV(geo, 0.24);
}

/** Builds a thick battered corner buttress projecting along +Z from z=0 outward. */
function createBatteredButtressGeo(
  widthX: number,
  y0: number,
  y1: number,
  projBot: number,
  projTop: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, y0);
  shape.lineTo(projBot, y0);
  shape.lineTo(projTop, y1);
  shape.lineTo(-0.22, y1);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: widthX, bevelEnabled: false });
  geo.translate(0, 0, -widthX * 0.5);
  // rotateY(-Math.PI/2): (x, y, z) -> (-z, y, x), so +x projection maps cleanly onto +Z outward!
  geo.rotateY(-Math.PI / 2);
  return applyTowerWorldUV(geo, 0.24);
}

/**
 * Builds a closed regular octagonal stone spire aligned so flat facets face the 4 cardinal directions
 * (SSE, ENE, NNW, WSW) and the 4 diagonal corners match the corner broach transitions.
 */
function createOctagonalSpireGeo(
  rBot: number,
  rTop: number,
  y0: number,
  y1: number,
): THREE.BufferGeometry {
  const sides = 8;
  const pos: number[] = [];
  const uvs: number[] = [];
  const uvScale = 0.24;

  const botPts: [number, number, number][] = [];
  const topPts: [number, number, number][] = [];
  for (let i = 0; i < sides; i++) {
    // Rotate by pi/8 so faces (not vertices!) face cardinal SSE/ENE/NNW/WSW
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    botPts.push([Math.sin(a) * rBot, y0, Math.cos(a) * rBot]);
    topPts.push([Math.sin(a) * rTop, y1, Math.cos(a) * rTop]);
  }

  const pushTriUV = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
  ) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    const b0 = botPts[i];
    const b1 = botPts[ni];
    const t0 = topPts[i];
    const t1 = topPts[ni];
    const edgeW = Math.hypot(b1[0] - b0[0], b1[2] - b0[2]);
    const topW = Math.hypot(t1[0] - t0[0], t1[2] - t0[2]);
    const slantH = Math.hypot(y1 - y0, (rBot - rTop) * Math.cos(Math.PI / sides));
    const uOff0 = (edgeW - topW) * 0.5;
    pushTriUV(
      b0,
      b1,
      t1,
      [0, 0],
      [edgeW * uvScale, 0],
      [(uOff0 + topW) * uvScale, slantH * uvScale],
    );
    pushTriUV(
      b0,
      t1,
      t0,
      [0, 0],
      [(uOff0 + topW) * uvScale, slantH * uvScale],
      [uOff0 * uvScale, slantH * uvScale],
    );
  }

  // Closed bottom & top caps
  const botCenter: [number, number, number] = [0, y0, 0];
  const topCenter: [number, number, number] = [0, y1, 0];
  for (let i = 0; i < sides; i++) {
    const ni = (i + 1) % sides;
    pushTriUV(
      botCenter,
      botPts[ni],
      botPts[i],
      [0, 0],
      [botPts[ni][0] * uvScale, botPts[ni][2] * uvScale],
      [botPts[i][0] * uvScale, botPts[i][2] * uvScale],
    );
    pushTriUV(
      topCenter,
      topPts[i],
      topPts[ni],
      [0, 0],
      [topPts[i][0] * uvScale, topPts[i][2] * uvScale],
      [topPts[ni][0] * uvScale, topPts[ni][2] * uvScale],
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Builds a triangular pitched gable pediment roof prism extending back along -Z from z=0. */
function createGableRoofPrismGeo(
  baseWidth: number,
  baseY: number,
  apexY: number,
  depthZ: number,
): THREE.BufferGeometry {
  const hw = baseWidth * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, baseY);
  shape.lineTo(hw, baseY);
  shape.lineTo(0, apexY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: depthZ, bevelEnabled: false });
  geo.translate(0, 0, -depthZ);
  return applyTowerWorldUV(geo, 0.28);
}

/** Builds a clean tapered corner broach wedge connecting a square corner to an octagonal spire facet. */
function createCornerBroachGeo(
  y0: number,
  y1: number,
  outerR: number,
  innerR: number,
  halfWidth: number,
): THREE.BufferGeometry {
  // Built facing +Z, then rotated to the 4 diagonal corners (±45°, ±135°)
  const verts = [
    [-halfWidth, y0, outerR],
    [halfWidth, y0, outerR],
    [halfWidth * 0.72, y0, innerR],
    [-halfWidth * 0.72, y0, innerR],
    [0, y1, innerR],
  ];
  const pos: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  // Sloped outer triangular facet
  pushTri(verts[0], verts[1], verts[4]);
  // Left & right flank triangles
  pushTri(verts[3], verts[0], verts[4]);
  pushTri(verts[1], verts[2], verts[4]);
  // Bottom cap
  pushTri(verts[0], verts[2], verts[1]);
  pushTri(verts[0], verts[3], verts[2]);
  // Back vertical face
  pushTri(verts[2], verts[3], verts[4]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return applyTowerWorldUV(geo, 0.28);
}

/** Builds a projecting carved stone gargoyle/waterspout projecting outward along +Z. */
function createGargoyleSpoutGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.18, -0.14);
  shape.lineTo(0.49, -0.05);
  shape.lineTo(0.56, 0.07);
  shape.lineTo(0.44, 0.13);
  shape.lineTo(-0.18, 0.16);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.12);
  geo.rotateY(-Math.PI / 2);
  return applyTowerWorldUV(geo, 0.5);
}

/** Builds a realistic church-bell profile using LatheGeometry (zero flat cylinders/cones). */
function createChurchBellGeo(radiusMouth: number, height: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.008, height),
    new THREE.Vector2(radiusMouth * 0.28, height),
    new THREE.Vector2(radiusMouth * 0.34, height * 0.88),
    new THREE.Vector2(radiusMouth * 0.44, height * 0.72),
    new THREE.Vector2(radiusMouth * 0.49, height * 0.52),
    new THREE.Vector2(radiusMouth * 0.59, height * 0.30),
    new THREE.Vector2(radiusMouth * 0.82, height * 0.12),
    new THREE.Vector2(radiusMouth, height * 0.02),
    new THREE.Vector2(radiusMouth * 0.94, 0.0),
    new THREE.Vector2(radiusMouth * 0.78, height * 0.08),
    new THREE.Vector2(radiusMouth * 0.46, height * 0.42),
    new THREE.Vector2(radiusMouth * 0.26, height * 0.82),
    new THREE.Vector2(0.008, height * 0.86),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Dedicated full-3D procedural builder for the historic bell tower & octagonal stone spire
 * of St. Andrew's Scottish Kirk (T. G. Newnham, 1868; overall height ~135 ft / 41.15 m).
 *
 * Visually grounded in both attached contemporary photographs (`0qhkOk1k...jpeg` & `0XqDNX9IB_...jpeg`):
 * - Anchored flush at the SSE/ENE corner bay (`anchors.towerBayCenter`) beside the south rose-window gable.
 * - Multi-stage battered Gizri sandstone shaft with pale limestone plinth, projecting stepped corner buttresses,
 *   and inner SSE-WSW semi-octagonal stair turret with conical stone cap.
 * - Real pierced arched lancet windows, ENE side ground arched doorway, narrow slit lights,
 *   4 deeply moulded circular louvered oculi (NO clock faces), and 4 corner gargoyles/waterspouts.
 * - Belfry chamber with 4 projecting steep stone gables, paired tall louvered lancets with mullions & transoms,
 *   and 1 proportionate recessed cast-bronze church bell suspended on a dark timber headstock beam.
 * - Closed regular 8-sided tapered stone spire with corner broach transitions, 4 projecting pierced stone lucarnes,
 *   stone collar cap, and slender metal cross finial reaching exactly `41.15 m` (135.0 ft) above ground datum.
 */
export function buildStAndrewsTower(
  params: StAndrewsTowerBuildParams,
): StAndrewsTowerBuildResult {
  const { materials, castShadows, idPrefix = 'saint_andrews_church' } = params;
  const spec: StAndrewsTowerSpec = {
    ...ST_ANDREWS_TOWER_DEFAULT_SPEC,
    ...params.specOverrides,
  };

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

  const towerRoot = new THREE.Group();
  towerRoot.name = `${idPrefix}_tower`;
  towerRoot.position.set(spec.centerU, spec.baseY, spec.centerZ);
  towerRoot.userData = {
    stage: 'SA-06',
    overallHeightMeters: spec.overallHeight,
    stoneSpireApexMeters: spec.spireStoneApexY,
    heightMeasurementConvention: 'ground datum y=0.00m to top of terminal cross finial',
    hasBellInsideBelfry: true,
    bellAuditStatus: 'probable_text_supported_exterior_occluded',
    hasClockFaces: false,
    hasCornerPinnacles: false,
    lucarneCount: 4,
    gargoyleCount: 4,
    oculusCount: 4,
  };

  const hw = spec.baseWidthU * 0.5; // 2.3875 m
  const hd = spec.baseDepthZ * 0.5; // 2.675 m
  const wallT = 0.72;
  const lowerMidY = spec.plinthTopY;

  // ===========================================================================
  // 1. STRUCTURAL BASE, LIMESTONE PLINTH & LOWER TOWER SHAFT (y = 0.00 .. 11.40)
  // ===========================================================================
  const baseGroup = new THREE.Group();
  baseGroup.name = `${idPrefix}_tower_base`;
  towerRoot.add(baseGroup);

  const plinthGeo = trackGeo(
    createTaperedRectPrismGeo(
      spec.baseWidthU + 0.34,
      spec.baseDepthZ + 0.34,
      spec.baseWidthU + 0.22,
      spec.baseDepthZ + 0.22,
      0.0,
      spec.plinthTopY,
    ),
  );
  baseGroup.add(makeMesh(plinthGeo, materials.plinthStone, `${idPrefix}_tower_plinth`, castShadows));

  // Water-table stone offset above plinth
  const waterTableGeo = trackGeo(
    createBoxGeometryWorldUV(spec.baseWidthU + 0.28, 0.16, spec.baseDepthZ + 0.28, 0.28),
  );
  const waterTable = makeMesh(waterTableGeo, materials.ashlarCarved, `${idPrefix}_tower_water_table`, false);
  waterTable.position.set(0, spec.plinthTopY + 0.06, 0);
  baseGroup.add(waterTable);

  // Hollow tower vestibule stone floor pad at plinth top (y = 1.08 m) — NO solid lowerCore blocking the stairs!
  const vestFloorGeo = trackGeo(
    createBoxGeometryWorldUV(spec.baseWidthU - wallT * 1.4, 0.24, spec.baseDepthZ - wallT * 1.4, 0.26),
  );
  const vestFloor = makeMesh(vestFloorGeo, materials.plinthStone, `${idPrefix}_tower_vestibule_floor`, false);
  vestFloor.position.set(0, spec.plinthTopY - 0.12, 0);
  baseGroup.add(vestFloor);

  // Subtle carved sandstone entry steps on the East outer flank rising cleanly 0.00 -> 1.08 m to the arched door
  const stairSpec = ST_ANDREWS_TOWER_STAIR_SPEC;
  const entryStepsGrp = new THREE.Group();
  entryStepsGrp.name = `${idPrefix}_tower_east_steps`;
  entryStepsGrp.position.set(hw, 0, stairSpec.doorOffsetV);
  towerRoot.add(entryStepsGrp);
  const stepCount = 5;
  const stepRun = stairSpec.outerStepRun / stepCount;
  const stepRise = spec.plinthTopY / stepCount;
  for (let i = 0; i < stepCount; i++) {
    const sh = spec.plinthTopY - i * stepRise;
    const sGeo = trackGeo(createBoxGeometryWorldUV(stepRun + 0.08, sh, stairSpec.doorWidth + 0.62 - i * 0.04, 0.3));
    const stepMesh = makeMesh(sGeo, materials.plinthStone, `${idPrefix}_tower_east_step_${i}`, castShadows);
    stepMesh.position.set((i + 0.5) * stepRun, sh * 0.5, 0);
    entryStepsGrp.add(stepMesh);
  }

  const towerDoorLeaves: StAndrewsDoorLeafRig[] = [];

  // Shared helpers for placing a pierced wall facing one of the 4 cardinal directions
  const addLowerPiercedWall = (
    name: string,
    spanW: number,
    outDist: number,
    rotY: number,
    y0: number,
    y1: number,
    thick: number,
    openings: Array<{ cx: number; w: number; sillY: number; springY: number; apexY: number; louvered?: boolean }>,
  ) => {
    const shape = new THREE.Shape();
    shape.moveTo(-spanW * 0.5, y0);
    shape.lineTo(spanW * 0.5, y0);
    shape.lineTo(spanW * 0.5, y1);
    shape.lineTo(-spanW * 0.5, y1);
    shape.closePath();

    for (const op of openings) {
      pushPointedHoleCW(shape, op.cx, op.w, op.sillY, op.springY, op.apexY, 8);
    }

    const geo = trackGeo(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }));
    geo.translate(0, 0, -thick);
    applyTowerWorldUV(geo, 0.24);

    const wallGrp = new THREE.Group();
    wallGrp.name = `${idPrefix}_tower_wall_${name}`;
    wallGrp.rotation.y = rotY;
    wallGrp.position.set(Math.sin(rotY) * outDist, 0, Math.cos(rotY) * outDist);
    towerRoot.add(wallGrp);

    wallGrp.add(makeMesh(geo, materials.ashlarStone, `${idPrefix}_tower_masonry_${name}`, castShadows));

    openings.forEach((op, idx) => {
      const sillGeo = trackGeo(createBoxGeometryWorldUV(op.w + 0.38, 0.18, 0.26, 0.3));
      const sill = makeMesh(sillGeo, materials.ashlarCarved, `${idPrefix}_tower_${name}_op_${idx}_sill`, false);
      sill.position.set(op.cx, op.sillY - 0.06, 0.06);
      wallGrp.add(sill);

      const hoodGeo = trackGeo(createPointedHoodMouldGeo(op.w, op.springY, op.apexY, 0.20, 0.22, 8));
      const hood = makeMesh(hoodGeo, materials.ashlarCarved, `${idPrefix}_tower_${name}_op_${idx}_hood`, false);
      hood.position.set(op.cx, 0, 0.05);
      wallGrp.add(hood);

      const mullionH = op.apexY - op.sillY - 0.14;
      const mullionGeo = trackGeo(createBoxGeometryWorldUV(0.14, mullionH, 0.18, 0.32));
      const mullion = makeMesh(mullionGeo, materials.ashlarCarved, `${idPrefix}_tower_${name}_op_${idx}_mullion`, false);
      mullion.position.set(op.cx, op.sillY + mullionH * 0.5, -0.22);
      wallGrp.add(mullion);

      if (op.louvered) {
        const backGeo = trackGeo(createPointedArchPanelGeo(op.w - 0.02, op.sillY + 0.02, op.springY, op.apexY - 0.02, 0.06, 8));
        const back = makeMesh(backGeo, materials.interiorShadow, `${idPrefix}_tower_${name}_op_${idx}_back`, false);
        back.position.set(op.cx, 0, -0.46);
        wallGrp.add(back);

        const slatCount = Math.max(4, Math.floor((op.springY - op.sillY) / 0.34));
        const slatGeo = trackGeo(createBoxGeometryWorldUV(op.w - 0.12, 0.06, 0.22, 0.4));
        const slats = new THREE.InstancedMesh(slatGeo, materials.towerLouverTimber, slatCount);
        slats.name = `${idPrefix}_tower_${name}_op_${idx}_louvers`;
        const dummy = new THREE.Object3D();
        for (let s = 0; s < slatCount; s++) {
          const sy = op.sillY + 0.24 + (s / slatCount) * (op.springY - op.sillY - 0.28);
          dummy.position.set(op.cx, sy, -0.32);
          dummy.rotation.set(0.45, 0, 0);
          dummy.updateMatrix();
          slats.setMatrixAt(s, dummy.matrix);
        }
        slats.instanceMatrix.needsUpdate = true;
        slats.computeBoundingSphere();
        wallGrp.add(slats);
      } else if (name === 'lower_east' && idx === 0) {
        // Jamb-hinged double teak arched tower doors opening inward into the hollow spiral-stair vestibule!
        const halfW = (op.w - 0.06) * 0.5;
        const leafH = op.springY - op.sillY + 0.15;
        const leafGeo = trackGeo(createBoxGeometryWorldUV(halfW, leafH, 0.075, 0.45));
        const strapGeo = trackGeo(createBoxGeometryWorldUV(halfW * 0.72, 0.055, 0.095, 0.5));
        const archLeafGeo = trackGeo(createPointedArchPanelGeo(op.w * 0.5 - 0.04, 0, op.apexY - op.springY - 0.25, op.apexY - op.springY - 0.04, 0.07, 6));
        for (const isLeft of [true, false]) {
          const hingeX = op.cx + (isLeft ? -op.w * 0.5 + 0.03 : op.w * 0.5 - 0.03);
          const pivot = new THREE.Group();
          pivot.name = `${idPrefix}_tower_door_leaf_${isLeft ? 'n' : 's'}`;
          pivot.position.set(hingeX, op.sillY, -0.44);
          const offsetX = isLeft ? halfW * 0.5 : -halfW * 0.5;
          const panel = makeMesh(leafGeo, materials.porchTimberDoor, `${pivot.name}_panel`, false);
          panel.position.set(offsetX, leafH * 0.5, 0);
          const strap = makeMesh(strapGeo, materials.leadCameMetal, `${pivot.name}_strap`, false);
          strap.position.set(offsetX, leafH * 0.28, 0);
          const topCap = makeMesh(archLeafGeo, materials.porchTimberDoor, `${pivot.name}_head`, false);
          topCap.position.set(offsetX, leafH - 0.08, 0);
          topCap.scale.set(isLeft ? 1 : -1, 1, 1);
          pivot.add(panel, strap, topCap);
          const openAngleRad = isLeft ? 1.5 : -1.5;
          pivot.rotation.y = openAngleRad;
          wallGrp.add(pivot);
          towerDoorLeaves.push({ pivot, closedAngleRad: 0, openAngleRad });
        }
      } else {
        // Recessed historic ground doorway / window backing
        const doorGeo = trackGeo(createPointedArchPanelGeo(op.w - 0.04, op.sillY + 0.02, op.springY, op.apexY - 0.02, 0.08, 8));
        const door = makeMesh(doorGeo, materials.porchTimberDoor, `${idPrefix}_tower_${name}_op_${idx}_door`, false);
        door.position.set(op.cx, 0, -0.42);
        wallGrp.add(door);
      }
    });
  };

  // Lower SSE front wall: tall pointed louvered lancet window (right of stair turret, matching photo)
  addLowerPiercedWall(
    'lower_south',
    spec.baseWidthU,
    hd,
    0,
    lowerMidY,
    spec.lowerShaftTopY,
    wallT,
    [{ cx: 0.32, w: 1.32, sillY: 5.35, springY: 8.35, apexY: 9.65, louvered: true }],
  );

  // Lower ENE outer flank wall: arched ground doorway (archival stereo view) + tall upper lancet (both photos)
  addLowerPiercedWall(
    'lower_east',
    spec.baseDepthZ,
    hw,
    Math.PI * 0.5,
    lowerMidY,
    spec.lowerShaftTopY,
    wallT,
    [
      { cx: 0.15, w: 1.48, sillY: lowerMidY, springY: 3.15, apexY: 4.18, louvered: false },
      { cx: 0.15, w: 1.32, sillY: 5.45, springY: 8.35, apexY: 9.65, louvered: true },
    ],
  );

  // Lower NNW rear wall: solid masonry rising above aisle roof junction (with high narrow slit light above 11.4 m)
  addLowerPiercedWall(
    'lower_north',
    spec.baseWidthU,
    hd,
    Math.PI,
    lowerMidY,
    spec.lowerShaftTopY,
    wallT,
    [],
  );

  // Lower WSW nave-adjoining wall (solid closure against SA-03 east nave arcade bay 0)
  addLowerPiercedWall(
    'lower_west',
    spec.baseDepthZ,
    hw,
    -Math.PI * 0.5,
    0.35,
    spec.lowerShaftTopY,
    wallT,
    [],
  );

  // First lower stringcourse ledge around tower shaft (separates lower shaft from middle battered stage)
  const midBeltGeo = trackGeo(
    createBoxGeometryWorldUV(spec.baseWidthU + 0.24, 0.22, spec.baseDepthZ + 0.24, 0.28),
  );
  const midBelt = makeMesh(midBeltGeo, materials.ashlarCarved, `${idPrefix}_tower_lower_stringcourse`, false);
  midBelt.position.set(0, spec.lowerShaftTopY, 0);
  baseGroup.add(midBelt);

  // ===========================================================================
  // 2. STEPPED BATTERED CORNER BUTTRESSES & SEMI-OCTAGONAL STAIR TURRET
  // ===========================================================================
  const buttressGrp = new THREE.Group();
  buttressGrp.name = `${idPrefix}_tower_buttresses`;
  towerRoot.add(buttressGrp);

  const addTowerButtress = (
    label: string,
    x: number,
    z: number,
    rotY: number,
    width: number,
    includeUpper: boolean,
  ) => {
    const grp = new THREE.Group();
    grp.name = `${idPrefix}_tower_buttress_${label}`;
    grp.position.set(x, 0, z);
    grp.rotation.y = rotY;
    buttressGrp.add(grp);

    const bPlinth = makeMesh(
      trackGeo(createBatteredButtressGeo(width + 0.16, 0.0, spec.plinthTopY + 0.14, 1.08, 0.94)),
      materials.plinthStone,
      `${grp.name}_plinth`,
      castShadows,
    );
    const bLower = makeMesh(
      trackGeo(createBatteredButtressGeo(width, spec.plinthTopY + 0.10, 6.25, 0.94, 0.72)),
      materials.ashlarStone,
      `${grp.name}_lower`,
      castShadows,
    );
    const bStep1 = makeMesh(
      trackGeo(createBoxGeometryWorldUV(width + 0.12, 0.22, 0.88, 0.3)),
      materials.ashlarCarved,
      `${grp.name}_cap_1`,
      false,
    );
    bStep1.position.set(0, 6.30, 0.34);
    grp.add(bPlinth, bLower, bStep1);

    if (includeUpper) {
      const bMid = makeMesh(
        trackGeo(createBatteredButtressGeo(width * 0.92, 6.36, 11.45, 0.68, 0.44)),
        materials.ashlarStone,
        `${grp.name}_mid`,
        castShadows,
      );
      const bStep2 = makeMesh(
        trackGeo(createBoxGeometryWorldUV(width * 0.98, 0.20, 0.64, 0.3)),
        materials.ashlarCarved,
        `${grp.name}_cap_2`,
        false,
      );
      bStep2.position.set(0, 11.50, 0.20);
      const bUpper = makeMesh(
        trackGeo(createBatteredButtressGeo(width * 0.82, 11.55, 14.95, 0.42, 0.12)),
        materials.ashlarStone,
        `${grp.name}_upper`,
        castShadows,
      );
      grp.add(bMid, bStep2, bUpper);
    }
  };

  // SE front-right pair of stepped battered corner buttresses (bold silhouette in both photos)
  addTowerButtress('se_south', hw - 0.62, hd - 0.02, 0, 0.88, true);
  addTowerButtress('se_east', hw - 0.02, hd - 0.62, Math.PI * 0.5, 0.88, true);
  // NE rear-right outer corner buttresses (clear of buttress_east_1 at local z=-2.675)
  addTowerButtress('ne_east', hw - 0.02, -hd + 0.72, Math.PI * 0.5, 0.84, true);
  addTowerButtress('ne_north', hw - 0.62, -hd + 0.02, Math.PI, 0.84, true);
  // NW rear-left high-level buttress pier tying neatly above aisle roof ridge
  addTowerButtress('nw_north', -hw + 0.64, -hd + 0.02, Math.PI, 0.80, true);

  // Distinctive SW-SSE projecting semi-octagonal stair turret hugging the south gable junction (verified in photo 0qhkOk1k)
  const turretGrp = new THREE.Group();
  turretGrp.name = `${idPrefix}_tower_stair_turret`;
  turretGrp.position.set(-hw + 0.88, 0, hd + 0.06);
  towerRoot.add(turretGrp);

  const turretPlinthGeo = trackGeo(new THREE.CylinderGeometry(0.92, 0.98, spec.plinthTopY + 0.12, 8));
  turretPlinthGeo.rotateY(Math.PI / 8);
  const turretPlinth = makeMesh(turretPlinthGeo, materials.plinthStone, `${turretGrp.name}_plinth`, castShadows);
  turretPlinth.position.set(0, (spec.plinthTopY + 0.12) * 0.5, 0);

  const turretShaftH = 12.15 - spec.plinthTopY;
  const turretShaftGeo = trackGeo(new THREE.CylinderGeometry(0.82, 0.90, turretShaftH, 8));
  turretShaftGeo.rotateY(Math.PI / 8);
  applyTowerWorldUV(turretShaftGeo, 0.25);
  const turretShaft = makeMesh(turretShaftGeo, materials.ashlarStone, `${turretGrp.name}_shaft`, castShadows);
  turretShaft.position.set(0, spec.plinthTopY + turretShaftH * 0.5, 0);

  const turretCollarGeo = trackGeo(new THREE.CylinderGeometry(0.89, 0.86, 0.22, 8));
  turretCollarGeo.rotateY(Math.PI / 8);
  const turretCollar = makeMesh(turretCollarGeo, materials.ashlarCarved, `${turretGrp.name}_collar`, false);
  turretCollar.position.set(0, 12.18, 0);

  // Stepped coursed conical stone cap matching photo 0qhkOk1k...jpeg
  const turretCapGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.88, 2.35, 8));
  turretCapGeo.rotateY(Math.PI / 8);
  applyTowerWorldUV(turretCapGeo, 0.28);
  const turretCap = makeMesh(turretCapGeo, materials.ashlarCarved, `${turretGrp.name}_cap`, castShadows);
  turretCap.position.set(0, 12.24 + 2.35 * 0.5, 0);

  // Narrow vertical slit light on outer south turret facet (visible in photo 0qhkOk1k)
  const turretSlitGeo = trackGeo(createBoxGeometryWorldUV(0.14, 1.45, 0.16, 0.35));
  const turretSlit = makeMesh(turretSlitGeo, materials.interiorShadow, `${turretGrp.name}_slit`, false);
  turretSlit.position.set(0.0, 10.25, 0.82);

  turretGrp.add(turretPlinth, turretShaft, turretCollar, turretCap, turretSlit);

  // ===========================================================================
  // 3. MIDDLE BATTERED TRANSITION STAGE (y = 11.40 .. 15.20)
  // ===========================================================================
  const midStageGrp = new THREE.Group();
  midStageGrp.name = `${idPrefix}_tower_transition_stage`;
  towerRoot.add(midStageGrp);

  // Hollow 4-wall battered masonry transition shell (keeps spiral stair shaft open from y=11.40 .. 15.20!)
  const midBotHW = spec.baseWidthU * 0.5;
  const midBotHD = spec.baseDepthZ * 0.5;
  const midTopHW = spec.oculusWidth * 0.5;
  const midWallT = 0.64;
  const midH = spec.oculusStageBaseY - spec.lowerShaftTopY;
  const makeHollowBatteredWall = (
    wName: string,
    botLen: number,
    topLen: number,
    botDist: number,
    topDist: number,
    rotY: number,
  ) => {
    const tilt = Math.atan2(botDist - topDist, midH);
    const slantH = Math.hypot(midH, botDist - topDist);
    const avgLen = (botLen + topLen) * 0.5;
    const wg = trackGeo(createBoxGeometryWorldUV(avgLen, slantH + 0.14, midWallT, 0.24));
    const mesh = makeMesh(wg, materials.ashlarStone, `${idPrefix}_tower_transition_${wName}`, castShadows);
    const midDist = (botDist + topDist) * 0.5 - midWallT * 0.5;
    const midY = (spec.lowerShaftTopY + spec.oculusStageBaseY) * 0.5;
    mesh.position.set(Math.sin(rotY) * midDist, midY, Math.cos(rotY) * midDist);
    mesh.rotation.y = rotY;
    mesh.rotation.x = -tilt;
    midStageGrp.add(mesh);
  };
  makeHollowBatteredWall('south', midBotHW * 2, midTopHW * 2, midBotHD, midTopHW, 0);
  makeHollowBatteredWall('north', midBotHW * 2, midTopHW * 2, midBotHD, midTopHW, Math.PI);
  makeHollowBatteredWall('east', midBotHD * 2, midTopHW * 2, midBotHW, midTopHW, Math.PI * 0.5);
  makeHollowBatteredWall('west', midBotHD * 2, midTopHW * 2, midBotHW, midTopHW, -Math.PI * 0.5);

  // Full interior cast-iron & timber SPIRAL STAIRCASE (y = 1.08 m -> 20.05 m belfry deck!)
  const spiralGrp = new THREE.Group();
  spiralGrp.name = `${idPrefix}_tower_spiral_staircase`;
  towerRoot.add(spiralGrp);

  const sRise = stairSpec.belfryDeckY - stairSpec.baseFloorY;
  const totalSteps = stairSpec.turns * stairSpec.stepsPerTurn;
  const poleH = sRise + 1.0;
  const poleGeo = trackGeo(new THREE.CylinderGeometry(stairSpec.innerRadius, stairSpec.innerRadius + 0.03, poleH, 12));
  const poleMesh = makeMesh(poleGeo, materials.leadCameMetal, `${idPrefix}_tower_spiral_pole`, false);
  poleMesh.position.set(0, stairSpec.baseFloorY + poleH * 0.5, 0);
  spiralGrp.add(poleMesh);

  const treadLen = stairSpec.outerRadius - stairSpec.innerRadius;
  const treadW = 0.54;
  const treadGeo = trackGeo(createBoxGeometryWorldUV(treadLen, 0.075, treadW, 0.45));
  const treadsInst = new THREE.InstancedMesh(treadGeo, materials.towerLouverTimber, totalSteps);
  treadsInst.name = `${idPrefix}_tower_spiral_treads`;
  treadsInst.castShadow = false;
  treadsInst.receiveShadow = true;

  const stanchionCount = Math.floor(totalSteps / 2);
  const stanchionGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.025, 0.96, 6));
  const stanchionsInst = new THREE.InstancedMesh(stanchionGeo, materials.leadCameMetal, stanchionCount);
  stanchionsInst.name = `${idPrefix}_tower_spiral_stanchions`;

  const railPts: THREE.Vector3[] = [];
  const dummy = new THREE.Object3D();
  const midR = stairSpec.innerRadius + treadLen * 0.5;
  let stIdx = 0;

  for (let i = 0; i < totalSteps; i++) {
    const t = i / totalSteps;
    const theta = stairSpec.startAngleRad + t * stairSpec.turns * Math.PI * 2;
    const sy = stairSpec.baseFloorY + t * sRise;
    // Matches stAndrewsColliders: angle measured CCW in (du, -dv) so du = cos(theta), dv = -sin(theta)
    const cx = Math.cos(theta) * midR;
    const cz = -Math.sin(theta) * midR;
    dummy.position.set(cx, sy, cz);
    dummy.rotation.set(0, theta, 0);
    dummy.updateMatrix();
    treadsInst.setMatrixAt(i, dummy.matrix);

    const hx = Math.cos(theta) * (stairSpec.outerRadius - 0.05);
    const hz = -Math.sin(theta) * (stairSpec.outerRadius - 0.05);
    railPts.push(new THREE.Vector3(hx, sy + 0.96, hz));
    if (i % 2 === 0 && stIdx < stanchionCount) {
      dummy.position.set(hx, sy + 0.48, hz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      stanchionsInst.setMatrixAt(stIdx++, dummy.matrix);
    }
  }
  treadsInst.instanceMatrix.needsUpdate = true;
  treadsInst.computeBoundingSphere();
  stanchionsInst.instanceMatrix.needsUpdate = true;
  stanchionsInst.computeBoundingSphere();
  spiralGrp.add(treadsInst, stanchionsInst);

  const railCurve = new THREE.CatmullRomCurve3(railPts);
  const railGeo = trackGeo(new THREE.TubeGeometry(railCurve, 128, 0.036, 6, false));
  const railMesh = makeMesh(railGeo, materials.interiorBrassTrim, `${idPrefix}_tower_spiral_handrail`, false);
  spiralGrp.add(railMesh);

  // Warm stairwell sconces & belfry chamber lantern so climbing inside is bright and atmospheric
  for (const [lIdx, ly, lInt] of [
    [0, 3.8, 12],
    [1, 10.6, 10],
    [2, 16.5, 10],
    [3, 22.1, 18],
  ] as const) {
    const pt = new THREE.PointLight(0xffcb82, lInt, 14, 2);
    pt.position.set(0, ly, 0.25);
    pt.castShadow = false;
    pt.name = `${idPrefix}_tower_stair_light_${lIdx}`;
    towerRoot.add(pt);
  }

  // Narrow vertical arrow-slit lights on SSE, ENE, and NNW faces (verified in both photos!)
  const slitBackGeo = trackGeo(createBoxGeometryWorldUV(0.18, 1.58, 0.12, 0.35));
  const slitFrameGeo = trackGeo(createBoxGeometryWorldUV(0.32, 1.72, 0.10, 0.35));
  const slitY = (spec.lowerShaftTopY + spec.oculusStageBaseY) * 0.5 + 0.15;
  const slitOutZ = ((spec.baseDepthZ + spec.oculusWidth) * 0.5) * 0.5;
  const slitOutX = ((spec.baseWidthU + spec.oculusWidth) * 0.5) * 0.5;
  for (const [sName, sx, sz, ry] of [
    ['south', 0, slitOutZ + 0.02, 0],
    ['east', slitOutX + 0.02, 0, Math.PI * 0.5],
    ['north', 0, -(slitOutZ + 0.02), Math.PI],
  ] as const) {
    const sFrame = makeMesh(slitFrameGeo, materials.ashlarCarved, `${idPrefix}_tower_slit_frame_${sName}`, false);
    sFrame.position.set(sx, slitY, sz);
    sFrame.rotation.y = ry;
    const sVoid = makeMesh(slitBackGeo, materials.interiorShadow, `${idPrefix}_tower_slit_void_${sName}`, false);
    sVoid.position.set(sx + Math.sin(ry) * 0.04, slitY, sz + Math.cos(ry) * 0.04);
    sVoid.rotation.y = ry;
    midStageGrp.add(sFrame, sVoid);
  }

  // Moulded projecting stringcourse marking the sill of the circular oculus stage (y = 15.20)
  const oculusSillBelt = makeMesh(
    trackGeo(createBoxGeometryWorldUV(spec.oculusWidth + 0.34, 0.24, spec.oculusWidth + 0.34, 0.28)),
    materials.ashlarCarved,
    `${idPrefix}_tower_oculus_sill_belt`,
    false,
  );
  oculusSillBelt.position.set(0, spec.oculusStageBaseY, 0);
  midStageGrp.add(oculusSillBelt);

  // ===========================================================================
  // 4. CIRCULAR OCULUS STAGE & 4 PROJECTING CORNER GARGOYLES (y = 15.20 .. 20.05)
  // ===========================================================================
  const oculusGrp = new THREE.Group();
  oculusGrp.name = `${idPrefix}_tower_oculus_stage`;
  towerRoot.add(oculusGrp);

  const ocHalf = spec.oculusWidth * 0.5;
  const ocWallT = 0.68;
  const ocRadius = 0.78; // ~1.56 m clear bore, ~2.12 m outer stone ring (matches both photos!)
  const ocFaceShape = new THREE.Shape();
  ocFaceShape.moveTo(-ocHalf, spec.oculusStageBaseY);
  ocFaceShape.lineTo(ocHalf, spec.oculusStageBaseY);
  ocFaceShape.lineTo(ocHalf, spec.oculusStageTopY);
  ocFaceShape.lineTo(-ocHalf, spec.oculusStageTopY);
  ocFaceShape.closePath();

  const ocHole = new THREE.Path();
  ocHole.absarc(0, spec.oculusCenterY, ocRadius, 0, Math.PI * 2, true);
  ocFaceShape.holes.push(ocHole);

  const ocWallGeo = trackGeo(
    new THREE.ExtrudeGeometry(ocFaceShape, { depth: ocWallT, bevelEnabled: false, curveSegments: 28 }),
  );
  ocWallGeo.translate(0, 0, -ocWallT);
  applyTowerWorldUV(ocWallGeo, 0.24);

  // Shared moulded stone circular oculus surround (NO clock face!)
  const ocRingProfile: THREE.Vector2[] = [
    new THREE.Vector2(ocRadius - 0.04, -0.58),
    new THREE.Vector2(ocRadius + 0.06, -0.58),
    new THREE.Vector2(ocRadius + 0.06, -0.10),
    new THREE.Vector2(ocRadius + 0.24, -0.02),
    new THREE.Vector2(ocRadius + 0.30, 0.08),
    new THREE.Vector2(ocRadius + 0.24, 0.16),
    new THREE.Vector2(ocRadius + 0.06, 0.16),
    new THREE.Vector2(ocRadius - 0.02, 0.06),
    new THREE.Vector2(ocRadius - 0.04, -0.58),
  ];
  const ocRingGeo = trackGeo(new THREE.LatheGeometry(ocRingProfile, 32));
  ocRingGeo.rotateX(Math.PI / 2);
  applyTowerWorldUV(ocRingGeo, 0.36);

  const ocVoidDiscGeo = trackGeo(new THREE.CircleGeometry(ocRadius + 0.02, 24));
  const ocSlatGeo = trackGeo(createBoxGeometryWorldUV(ocRadius * 1.85, 0.06, 0.18, 0.4));

  for (const [fName, ry] of [
    ['south', 0],
    ['east', Math.PI * 0.5],
    ['north', Math.PI],
    ['west', -Math.PI * 0.5],
  ] as const) {
    const faceGrp = new THREE.Group();
    faceGrp.name = `${idPrefix}_tower_oculus_face_${fName}`;
    faceGrp.rotation.y = ry;
    faceGrp.position.set(Math.sin(ry) * ocHalf, 0, Math.cos(ry) * ocHalf);
    oculusGrp.add(faceGrp);

    faceGrp.add(makeMesh(ocWallGeo, materials.ashlarStone, `${idPrefix}_tower_oculus_wall_${fName}`, castShadows));

    const ring = makeMesh(ocRingGeo, materials.ashlarCarved, `${idPrefix}_tower_oculus_ring_${fName}`, false);
    ring.position.set(0, spec.oculusCenterY, 0);
    faceGrp.add(ring);

    const backing = makeMesh(ocVoidDiscGeo, materials.interiorShadow, `${idPrefix}_tower_oculus_back_${fName}`, false);
    backing.position.set(0, spec.oculusCenterY, -0.44);
    faceGrp.add(backing);

    // Subtle recessed circular dark timber louvers (matching close-up photo)
    const slatCount = 6;
    for (let s = 0; s < slatCount; s++) {
      const sy = spec.oculusCenterY - ocRadius * 0.65 + (s / (slatCount - 1)) * (ocRadius * 1.30);
      const halfSpan = Math.sqrt(Math.max(0.05, ocRadius * ocRadius - (sy - spec.oculusCenterY) ** 2));
      const slat = makeMesh(ocSlatGeo, materials.towerLouverTimber, `${idPrefix}_tower_oculus_louver_${fName}_${s}`, false);
      slat.scale.set(halfSpan / (ocRadius * 0.925), 1, 1);
      slat.position.set(0, sy, -0.26);
      slat.rotation.x = 0.45;
      faceGrp.add(slat);
    }
  }

  // Walkable timber Belfry Chamber floor deck at y = 20.05 m (leaving center stairwell well open!)
  const deckY = spec.oculusStageTopY - 0.08;
  const deckSize = spec.oculusWidth - 0.72;
  const wellHalf = 1.24;
  const deckMat = materials.towerLouverTimber;
  const addDeckStrip = (sName: string, w: number, d: number, x: number, z: number) => {
    const sg = trackGeo(createBoxGeometryWorldUV(w, 0.16, d, 0.35));
    const sm = makeMesh(sg, deckMat, `${idPrefix}_tower_belfry_deck_${sName}`, false);
    sm.position.set(x, deckY, z);
    oculusGrp.add(sm);
  };
  const edgeSpan = (deckSize - wellHalf * 2) * 0.5;
  addDeckStrip('n', deckSize, edgeSpan + 0.1, 0, -(wellHalf + edgeSpan * 0.5));
  addDeckStrip('s', deckSize, edgeSpan + 0.1, 0, wellHalf + edgeSpan * 0.5);
  addDeckStrip('w', edgeSpan + 0.1, wellHalf * 2, -(wellHalf + edgeSpan * 0.5), 0);
  addDeckStrip('e', edgeSpan + 0.1, wellHalf * 2, wellHalf + edgeSpan * 0.5, 0);
  // Subtle hatch rim plank so stepping off the spiral stair onto the belfry deck reads clearly
  const hatchRimGeo = trackGeo(createBoxGeometryWorldUV(wellHalf * 2 + 0.08, 0.05, 0.08, 0.45));
  for (const [rName, rx, rz, ry] of [
    ['n', 0, -wellHalf, 0],
    ['s', 0, wellHalf, 0],
    ['w', -wellHalf, 0, Math.PI / 2],
  ] as const) {
    const bar = makeMesh(hatchRimGeo, materials.leadCameMetal, `${idPrefix}_tower_hatch_rail_${rName}`, false);
    bar.position.set(rx, deckY + 0.92, rz);
    bar.rotation.y = ry;
    oculusGrp.add(bar);
  }
  const hatchPostGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 6));
  for (const [px, pz] of [
    [-wellHalf, -wellHalf],
    [wellHalf, -wellHalf],
    [-wellHalf, wellHalf],
    [wellHalf, wellHalf],
  ] as const) {
    const p = makeMesh(hatchPostGeo, materials.leadCameMetal, `${idPrefix}_tower_hatch_post_${px > 0 ? 'e' : 'w'}_${pz > 0 ? 's' : 'n'}`, false);
    p.position.set(px, deckY + 0.46, pz);
    oculusGrp.add(p);
  }

  // Projecting stone cornice ring beneath the belfry stage (y = 20.05 m)
  const belfryCornice = makeMesh(
    trackGeo(createBoxGeometryWorldUV(spec.oculusWidth + 0.42, 0.28, spec.oculusWidth + 0.42, 0.28)),
    materials.ashlarCarved,
    `${idPrefix}_tower_belfry_cornice`,
    false,
  );
  belfryCornice.position.set(0, spec.oculusStageTopY, 0);
  oculusGrp.add(belfryCornice);

  // 4 projecting corner gargoyles / carved stone waterspouts (clearly visible in BOTH contemporary photos)
  const gargoyleGeo = trackGeo(createGargoyleSpoutGeo());
  const gargoyleCorbelGeo = trackGeo(createBoxGeometryWorldUV(0.28, 0.28, 0.34, 0.4));
  const cornerCoords: Array<[string, number, number]> = [
    ['se', 1, 1],
    ['ne', 1, -1],
    ['nw', -1, -1],
    ['sw', -1, 1],
  ];
  cornerCoords.forEach(([cName, sx, sz]) => {
    const yaw = Math.atan2(sx, sz);
    const gGrp = new THREE.Group();
    gGrp.name = `${idPrefix}_tower_gargoyle_${cName}`;
    gGrp.position.set(sx * (ocHalf + 0.04), spec.oculusStageTopY - 0.02, sz * (ocHalf + 0.04));
    gGrp.rotation.y = yaw;
    oculusGrp.add(gGrp);

    const corbel = makeMesh(gargoyleCorbelGeo, materials.ashlarCarved, `${gGrp.name}_corbel`, false);
    corbel.position.set(0, -0.14, 0.02);
    const spout = makeMesh(gargoyleGeo, materials.ashlarCarved, `${gGrp.name}_spout`, castShadows);
    spout.position.set(0, 0.04, 0.06);
    gGrp.add(corbel, spout);
  });

  // ===========================================================================
  // 5. BELFRY STAGE, 4 PROJECTING GABLES, PAIRED LOUVERS & RECESSED BELL
  // ===========================================================================
  const belfryGrp = new THREE.Group();
  belfryGrp.name = `${idPrefix}_tower_belfry`;
  towerRoot.add(belfryGrp);

  const bHalf = spec.belfryWidth * 0.5; // 2.12 m
  const bWallT = 0.62;
  const bPierBaseY = spec.belfryBaseY + 0.14;
  const bArchSillY = bPierBaseY + 0.26; // 20.45 m
  const bArchSpringY = 24.45;
  const bArchApexY = 25.95;

  // Belfry face shape: thick wall pierced with paired tall pointed louvered arch opening
  const bFaceShape = new THREE.Shape();
  bFaceShape.moveTo(-bHalf, bPierBaseY);
  bFaceShape.lineTo(bHalf, bPierBaseY);
  bFaceShape.lineTo(bHalf, spec.belfryTopY - 0.25);
  bFaceShape.lineTo(0, spec.belfryGableApexY);
  bFaceShape.lineTo(-bHalf, spec.belfryTopY - 0.25);
  bFaceShape.closePath();

  // Real pierced belfry twin opening framed by a 0.26m central stone mullion
  pushPointedHoleCW(bFaceShape, -0.58, 0.90, bArchSillY, bArchSpringY - 0.22, bArchApexY - 0.52, 8);
  pushPointedHoleCW(bFaceShape, 0.58, 0.90, bArchSillY, bArchSpringY - 0.22, bArchApexY - 0.52, 8);

  const bFaceGeo = trackGeo(
    new THREE.ExtrudeGeometry(bFaceShape, { depth: bWallT, bevelEnabled: false }),
  );
  bFaceGeo.translate(0, 0, -bWallT);
  applyTowerWorldUV(bFaceGeo, 0.24);

  const bGableRoofGeo = trackGeo(
    createGableRoofPrismGeo(spec.belfryWidth + 0.18, spec.belfryTopY - 0.28, spec.belfryGableApexY + 0.12, 1.38),
  );
  const bOuterHoodGeo = trackGeo(createPointedHoodMouldGeo(2.26, bArchSpringY, bArchApexY + 0.28, 0.26, 0.30, 10));
  const bCopingLen = Math.hypot(bHalf + 0.24, spec.belfryGableApexY - (spec.belfryTopY - 0.25) + 0.16);
  const bCopingAngle = Math.atan2(spec.belfryGableApexY - (spec.belfryTopY - 0.25), bHalf);
  const bCopingGeo = trackGeo(createBoxGeometryWorldUV(bCopingLen, 0.24, 0.72, 0.3));
  const bTransomGeo = trackGeo(createBoxGeometryWorldUV(2.22, 0.16, 0.22, 0.32));
  const bSlatGeo = trackGeo(createBoxGeometryWorldUV(0.84, 0.06, 0.26, 0.4));

  for (const [fName, ry] of [
    ['south', 0],
    ['east', Math.PI * 0.5],
    ['north', Math.PI],
    ['west', -Math.PI * 0.5],
  ] as const) {
    const faceGrp = new THREE.Group();
    faceGrp.name = `${idPrefix}_tower_belfry_face_${fName}`;
    faceGrp.rotation.y = ry;
    faceGrp.position.set(Math.sin(ry) * bHalf, 0, Math.cos(ry) * bHalf);
    belfryGrp.add(faceGrp);

    faceGrp.add(makeMesh(bFaceGeo, materials.ashlarStone, `${idPrefix}_tower_belfry_wall_${fName}`, castShadows));
    faceGrp.add(makeMesh(bGableRoofGeo, materials.ashlarCarved, `${idPrefix}_tower_belfry_gable_roof_${fName}`, castShadows));

    const hood = makeMesh(bOuterHoodGeo, materials.ashlarCarved, `${idPrefix}_tower_belfry_hood_${fName}`, false);
    hood.position.set(0, 0, 0.08);
    faceGrp.add(hood);

    // 2 horizontal stone transoms matching the 3-tier rhythm clearly visible in both photos
    for (const [tIdx, ty] of [
      [0, 21.85],
      [1, 23.35],
    ] as const) {
      const transom = makeMesh(bTransomGeo, materials.ashlarCarved, `${idPrefix}_tower_belfry_transom_${fName}_${tIdx}`, false);
      transom.position.set(0, ty, -0.22);
      faceGrp.add(transom);
    }

    // Sloped stone gable verge copings
    const copMidY = (spec.belfryTopY - 0.25 + spec.belfryGableApexY) * 0.5 + 0.06;
    for (const sSign of [-1, 1] as const) {
      const cop = makeMesh(bCopingGeo, materials.ashlarCarved, `${idPrefix}_tower_belfry_coping_${fName}_${sSign > 0 ? 'e' : 'w'}`, false);
      cop.position.set(sSign * (bHalf * 0.5 + 0.05), copMidY, -0.02);
      cop.rotation.z = -sSign * bCopingAngle;
      faceGrp.add(cop);
    }

    // Recessed tilted dark timber louver slats in BOTH twin lancets (open enough to hint at bell inside)
    const slatCount = 12;
    const slats = new THREE.InstancedMesh(bSlatGeo, materials.towerLouverTimber, slatCount * 2);
    slats.name = `${idPrefix}_tower_belfry_louvers_${fName}`;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const cx of [-0.58, 0.58] as const) {
      for (let s = 0; s < slatCount; s++) {
        const sy = bArchSillY + 0.20 + (s / (slatCount - 1)) * (bArchSpringY - bArchSillY - 0.48);
        dummy.position.set(cx, sy, -0.34);
        dummy.rotation.set(0.58, 0, 0);
        dummy.updateMatrix();
        slats.setMatrixAt(idx++, dummy.matrix);
      }
    }
    slats.instanceMatrix.needsUpdate = true;
    slats.computeBoundingSphere();
    faceGrp.add(slats);

    // Subtle interior recess tympanum backing above arch springing
    const tympCap = makeMesh(
      trackGeo(createBoxGeometryWorldUV(2.35, 1.3, 0.08, 0.3)),
      materials.interiorShadow,
      `${idPrefix}_tower_belfry_tympanum_${fName}`,
      false,
    );
    tympCap.position.set(0, 24.85, -0.58);
    faceGrp.add(tympCap);
  }

  // Proportionate functioning church bell suspended inside the hollow belfry chamber (prompt §5)
  const bellGrp = new THREE.Group();
  bellGrp.name = `${idPrefix}_tower_belfry_bell`;
  bellGrp.position.set(0, 22.85, 0);
  belfryGrp.add(bellGrp);

  const headstockGeo = trackGeo(createBoxGeometryWorldUV(2.85, 0.26, 0.24, 0.4));
  const headstock = makeMesh(headstockGeo, materials.towerLouverTimber, `${idPrefix}_tower_bell_headstock`, false);
  headstock.position.set(0, 0.96, 0);

  const bellGeo = trackGeo(createChurchBellGeo(0.58, 1.12));
  const bellMesh = makeMesh(bellGeo, materials.towerBellBronze, `${idPrefix}_tower_bell_body`, false);
  bellMesh.position.set(0, -0.22, 0);

  const clapperGeo = trackGeo(new THREE.SphereGeometry(0.09, 10, 8));
  const clapper = makeMesh(clapperGeo, materials.leadCameMetal, `${idPrefix}_tower_bell_clapper`, false);
  clapper.position.set(0, -0.26, 0);

  bellGrp.add(headstock, bellMesh, clapper);

  // ===========================================================================
  // 6. CORNER BROACH TRANSITIONS & REGULAR 8-SIDED STONE SPIRE
  // ===========================================================================
  const spireGrp = new THREE.Group();
  spireGrp.name = `${idPrefix}_tower_spire`;
  towerRoot.add(spireGrp);

  // 4 corner stone broach wedges tying square belfry corners cleanly onto diagonal octagonal spire facets
  const broachGeo = trackGeo(createCornerBroachGeo(spec.belfryBaseY + 0.14, spec.belfryTopY + 1.15, bHalf * 1.40, spec.spireBaseRadius * 0.94, 0.62));
  cornerCoords.forEach(([cName, sx, sz]) => {
    const yaw = Math.atan2(sx, sz);
    const broach = makeMesh(broachGeo, materials.ashlarStone, `${idPrefix}_tower_broach_${cName}`, castShadows);
    broach.rotation.y = yaw;
    spireGrp.add(broach);
  });

  // Closed regular 8-sided tapered stone spire (y = 26.25 .. 38.65 m)
  const spireBodyGeo = trackGeo(
    createOctagonalSpireGeo(spec.spireBaseRadius, spec.spireTopRadius, spec.belfryTopY - 0.15, spec.spireStoneApexY),
  );
  spireGrp.add(makeMesh(spireBodyGeo, materials.ashlarStone, `${idPrefix}_tower_spire_body`, castShadows));

  // Subtle carved horizontal masonry collar band near top of belfry gables (tying broaches into spire)
  const spireCollarGeo = trackGeo(
    new THREE.CylinderGeometry(spec.spireBaseRadius * 0.985, spec.spireBaseRadius * 1.03, 0.34, 8),
  );
  spireCollarGeo.rotateY(Math.PI / 8);
  applyTowerWorldUV(spireCollarGeo, 0.28);
  const spireCollar = makeMesh(spireCollarGeo, materials.ashlarCarved, `${idPrefix}_tower_spire_base_collar`, false);
  spireCollar.position.set(0, spec.belfryTopY + 0.02, 0);
  spireGrp.add(spireCollar);

  // 4 projecting pierced stone lucarne gablets on cardinal faces (clearly verified in BOTH contemporary photos!)
  const lucBaseY = 29.75;
  const lucEaveY = 31.85;
  const lucApexY = 33.40;
  const lucW = 1.04;
  const lucT = 0.28;

  const lucFaceShape = new THREE.Shape();
  lucFaceShape.moveTo(-lucW * 0.5, lucBaseY);
  lucFaceShape.lineTo(lucW * 0.5, lucBaseY);
  lucFaceShape.lineTo(lucW * 0.5, lucEaveY);
  lucFaceShape.lineTo(0, lucApexY);
  lucFaceShape.lineTo(-lucW * 0.5, lucEaveY);
  lucFaceShape.closePath();
  pushPointedHoleCW(lucFaceShape, 0, 0.42, lucBaseY + 0.35, lucEaveY - 0.18, lucEaveY + 0.44, 6);

  const lucFaceGeo = trackGeo(
    new THREE.ExtrudeGeometry(lucFaceShape, { depth: lucT, bevelEnabled: false }),
  );
  lucFaceGeo.translate(0, 0, -lucT);
  applyTowerWorldUV(lucFaceGeo, 0.30);

  const lucRoofGeo = trackGeo(createGableRoofPrismGeo(lucW + 0.12, lucEaveY - 0.02, lucApexY + 0.06, 1.55));
  const lucBackGeo = trackGeo(createBoxGeometryWorldUV(0.46, lucEaveY - lucBaseY + 0.32, 0.10, 0.3));
  const lucFinialGeo = trackGeo(new THREE.ConeGeometry(0.10, 0.36, 6));
  const lucBasePlugGeo = trackGeo(createBoxGeometryWorldUV(lucW, lucEaveY - lucBaseY, 1.25, 0.28));

  // Compute spire face distance along apothem at lucarne base elevation so lucarne embeds cleanly with zero gap
  const spireT = (lucBaseY - (spec.belfryTopY - 0.15)) / (spec.spireStoneApexY - (spec.belfryTopY - 0.15));
  const spireRadiusAtLucBase = spec.spireBaseRadius + (spec.spireTopRadius - spec.spireBaseRadius) * spireT;
  const spireApothemAtLucBase = spireRadiusAtLucBase * Math.cos(Math.PI / 8);

  for (const [lName, ry] of [
    ['south', 0],
    ['east', Math.PI * 0.5],
    ['north', Math.PI],
    ['west', -Math.PI * 0.5],
  ] as const) {
    const lucGrp = new THREE.Group();
    lucGrp.name = `${idPrefix}_tower_lucarne_${lName}`;
    lucGrp.rotation.y = ry;
    lucGrp.position.set(
      Math.sin(ry) * (spireApothemAtLucBase + 0.26),
      0,
      Math.cos(ry) * (spireApothemAtLucBase + 0.26),
    );
    spireGrp.add(lucGrp);

    lucGrp.add(makeMesh(lucFaceGeo, materials.ashlarCarved, `${lucGrp.name}_face`, castShadows));
    lucGrp.add(makeMesh(lucRoofGeo, materials.ashlarCarved, `${lucGrp.name}_roof`, castShadows));

    const plug = makeMesh(lucBasePlugGeo, materials.ashlarStone, `${lucGrp.name}_cheek`, false);
    plug.position.set(0, (lucBaseY + lucEaveY) * 0.5, -0.82);
    lucGrp.add(plug);

    const voidBack = makeMesh(lucBackGeo, materials.interiorShadow, `${lucGrp.name}_back`, false);
    voidBack.position.set(0, (lucBaseY + lucEaveY) * 0.5 + 0.22, -0.26);
    lucGrp.add(voidBack);

    const fin = makeMesh(lucFinialGeo, materials.ashlarCarved, `${lucGrp.name}_finial`, false);
    fin.position.set(0, lucApexY + 0.16, -0.10);
    lucGrp.add(fin);
  }

  // Stone spire capstone / moulding collar at apex (y = 38.65 .. 39.02 m)
  const capNeckGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.26, 0.24, 8));
  const capNeck = makeMesh(capNeckGeo, materials.ashlarCarved, `${idPrefix}_tower_spire_cap_neck`, false);
  capNeck.position.set(0, spec.spireStoneApexY + 0.04, 0);
  const capOrbGeo = trackGeo(new THREE.SphereGeometry(0.19, 14, 10));
  const capOrb = makeMesh(capOrbGeo, materials.ashlarCarved, `${idPrefix}_tower_spire_cap_orb`, false);
  capOrb.position.set(0, spec.spireStoneApexY + 0.24, 0);
  spireGrp.add(capNeck, capOrb);

  // Slender terminal metal cross finial (verified in photo 0XqDNX9IB_...jpeg) reaching exact overallHeight = 41.15 m (135 ft)
  const finialBaseY = spec.spireStoneApexY + 0.20;
  const finialH = spec.overallHeight - finialBaseY; // ~2.30 m
  const mastGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.042, finialH, 8));
  const mast = makeMesh(mastGeo, materials.metalFlashings, `${idPrefix}_tower_spire_cross_mast`, false);
  mast.position.set(0, finialBaseY + finialH * 0.5, 0);

  const armGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.055, 0.055));
  const arm = makeMesh(armGeo, materials.metalFlashings, `${idPrefix}_tower_spire_cross_arm`, false);
  arm.position.set(0, finialBaseY + finialH * 0.68, 0);
  arm.rotation.y = 0;

  spireGrp.add(mast, arm);

  return { group: towerRoot, geometries, spec, bellPivot: bellGrp, towerDoorLeaves };
}
