import * as THREE from 'three';
import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  cleanOpenRing,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import { buildStAndrewsMaterials, type StAndrewsMaterialBundle } from './StAndrewsMaterials';
import { buildStAndrewsRoseWindow } from './StAndrewsRoseWindowBuilder';
import {
  buildStAndrewsOctagonalPorch,
  ST_ANDREWS_PORCH_DEFAULT_SPEC,
} from './StAndrewsPorchBuilder';
import { buildStAndrewsTower } from './StAndrewsTowerBuilder';
import {
  buildStAndrewsGableVent,
  buildStAndrewsNorthWindow,
} from './StAndrewsNorthWindowBuilder';
import {
  buildStAndrewsIntegrationCameraPresets,
  buildStAndrewsInterior,
  type StAndrewsCameraPreset,
  type StAndrewsInteriorCameraPreset,
} from './StAndrewsInteriorBuilder';
import type { StAndrewsDoorLeafRig } from './StAndrewsPorchBuilder';
import { resolveStAndrewsKirkFrame } from './stAndrewsColliders';
import {
  buildStAndrewsInteriorProps,
  type StAndrewsInteriorInteractiveRig,
} from './StAndrewsPropsBuilder';

/**
 * Authoritative OSM identifiers for St. Andrew's Scottish Kirk (1868) and its compound.
 */
export const ST_ANDREWS_OSM_BUILDING_ID = 'way/782313857';
export const ST_ANDREWS_OSM_COMPOUND_ID = 'way/909203137';

export interface StAndrewsKirkSpec {
  id: string;
  /** Main nave/clerestory wall eaves height above ground datum (y = 0). */
  naveEavesH: number;
  /** Historical ridge height (~56 ft = 17.07 m). */
  ridgeH: number;
  /** Legacy compatibility knob preserved for callers; SA-03 does not build the SA-04 tower/spire. */
  spireTotalH: number;
}

export const ST_ANDREWS_DEFAULT_SPEC: Readonly<StAndrewsKirkSpec> = {
  id: 'saint_andrews_church',
  naveEavesH: 11.15,
  ridgeH: 17.07,
  spireTotalH: 41.0,
};

export interface StAndrewsPolygonEdge {
  index: number;
  start: LocalPoint2D;
  end: LocalPoint2D;
  midX: number;
  midZ: number;
  len: number;
  yaw: number;
  outX: number;
  outZ: number;
}

/**
 * Dedicated local coordinate frame for St. Andrew's Scottish Kirk (prepared in SA-02).
 * Derived deterministically from the OSM footprint polygon — never from the longest edge and
 * never from hardcoded tower coordinates.
 *
 * Frame conventions (Three.js right-handed, +X East, -Z North, +Z South):
 * - `origin`: Midpoint of the short SSE front gable edge (`southGableEdge`, OSM edge 14→0).
 * - `southDir`: Longitudinal axis pointing from NNW opposite end toward the SSE rose-window gable (~156.7°).
 * - `eastSideDir`: Transverse axis pointing outward along the long ENE nave wall (~66.7°, tower flank).
 *   (West flank direction is `-eastSideDir`.)
 * - `yawRadians`: `atan2(southDir.x, southDir.z)` rotating local +Z onto `southDir`.
 */
export interface StAndrewsAxisFrame {
  origin: LocalPoint2D;
  centroid: LocalPoint2D;
  southDir: LocalPoint2D;
  eastSideDir: LocalPoint2D;
  yawRadians: number;
  southGableEdge: StAndrewsPolygonEdge;
  northGableEdge: StAndrewsPolygonEdge;
  eastLongWall: StAndrewsPolygonEdge;
  westLongWall: StAndrewsPolygonEdge;
  southPorchEdges: StAndrewsPolygonEdge[];
  southPorchCenter: LocalPoint2D | null;
  northProjectionEdges: StAndrewsPolygonEdge[];
  northProjectionCenter: LocalPoint2D | null;
  /** Prepared anchor corner adjacent to the SSE gable on the ENE flank for SA-04 tower placement. */
  towerCornerAnchor: LocalPoint2D;
  longitudinalSpanMeters: number;
  gableWidthMeters: number;
}

export interface StAndrewsAnchorsLocal {
  /** Reserved SE bell-tower & spire corner bay (SA-04). */
  towerBayCenter: { x: number; y: number; z: number };
  towerBaySize: { width: number; depth: number };
  /** Reserved SW octagonal entrance porch footprint (SA-05). */
  porchCenter: { x: number; y: number; z: number } | null;
  /** Reserved 18-ft (5.49 m) carved rose window opening on SSE gable (SA-06). */
  roseWindowCenter: { x: number; y: number; z: number };
  roseWindowDiameter: number;
  /** Reserved 3-light louvered trefoil gable vent above rose window (SA-06). */
  gableVentCenter: { x: number; y: number; z: number };
  /** Reserved 5-light geometrically traced window on opposite NNW gable (SA-06). */
  northWindowCenter: { x: number; y: number; z: number };
  northWindowSize: { width: number; height: number };
  /** Articulated low NW polygonal projection center (role UNVERIFIED). */
  nwProjectionCenter: { x: number; y: number; z: number } | null;
}

export interface StAndrewsKirkBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  materials: StAndrewsMaterialBundle;
  axisFrame: StAndrewsAxisFrame | null;
  anchors: StAndrewsAnchorsLocal | null;
  interiorCameraPresets: StAndrewsInteriorCameraPreset[];
  sa10CameraPresets: StAndrewsCameraPreset[];
  interactiveRig: StAndrewsInteriorInteractiveRig | null;
  dispose: () => void;
}

/** Architectural dimensional constants calibrated from OSM footprint, historical text, and photos. */
const SA03_DIMS = {
  // Ground & vertical datums (meters from ground y = 0.00)
  interiorFloorY: 0.35,
  plinthH: 1.05,
  aisleEavesY: 4.95,
  aisleParapetTopY: 5.58,
  aisleRoofTopAgainstNaveY: 7.98,
  arcadePierTopY: 4.45,
  arcadeArchApexY: 6.85,
  clerestoryBaseY: 7.95,
  clerestorySillY: 8.48,
  clerestorySpringY: 10.02,
  clerestoryApexY: 10.82,
  clerestoryGabletBaseY: 10.35,
  clerestoryGabletApexY: 12.62,
  // Wall thicknesses
  naveWallT: 0.72,
  aisleWallT: 0.62,
  // Transverse (U / X in kirkFrame) envelope aligned to OSM way/782313857
  uWestOuter: -13.95,
  uEastOuter: 6.80,
  naveOuterW: 11.20,
  // Longitudinal (V / Z in kirkFrame) bay layout: 1 south bay + 9 main flank bays = 10 bays
  towerBayDepth: 5.35,
  mainFlankBayCount: 9,
  // Principal end window openings (real pierced wall openings; final tracery in SA-06)
  roseWindowDiameter: 5.49, // 18 ft historical figure
  roseWindowCenterY: 7.15,
  northWindowW: 3.80,
  northWindowSillY: 4.65,
  northWindowSpringY: 8.35,
  northWindowApexY: 10.45,
  // NW polygonal wing height (role UNVERIFIED; low aisle-height massing instead of 13 m silo)
  nwProjectionH: 5.25,
  nwProjectionRoofPeakY: 7.05,
} as const;

function polygonSignedAreaXZ(ring: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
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

function extractEdges(ring: LocalPoint2D[], minLen: number = 0): StAndrewsPolygonEdge[] {
  if (ring.length < 3) return [];
  const area = polygonSignedAreaXZ(ring);
  const sign = area >= 0 ? 1 : -1;
  const edges: StAndrewsPolygonEdge[] = [];

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < minLen || !Number.isFinite(len)) continue;
    const tx = dx / len;
    const tz = dz / len;
    const outX = tz * sign;
    const outZ = -tx * sign;
    edges.push({
      index: i,
      start: { x: a.x, z: a.z },
      end: { x: b.x, z: b.z },
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
      len,
      yaw: Math.atan2(outX, outZ),
      outX,
      outZ,
    });
  }
  return edges;
}

function averagePoint(points: LocalPoint2D[]): LocalPoint2D | null {
  if (points.length === 0) return null;
  let sx = 0;
  let sz = 0;
  for (const p of points) {
    sx += p.x;
    sz += p.z;
  }
  return { x: sx / points.length, z: sz / points.length };
}

/**
 * Resolves the historically grounded SSE↔NNW coordinate frame for St. Andrew's Scottish Kirk.
 * Independent of polygon winding order and start index. Never uses the longest edge as the front.
 */
export function resolveStAndrewsAxisFrame(ring: LocalPoint2D[]): StAndrewsAxisFrame | null {
  const clean = cleanOpenRing(ring);
  if (clean.length < 3) return null;

  const centroid = averagePoint(clean);
  if (!centroid) return null;

  const allEdges = extractEdges(clean, 0.25);
  if (allEdges.length < 3) return null;

  // 1. Identify the two long parallel nave flank walls (ENE ~37.4m & WSW ~28.7m).
  const sortedByLen = [...allEdges].sort((a, b) => b.len - a.len);
  const longest = sortedByLen[0];
  let oppositeLong: StAndrewsPolygonEdge | undefined;
  for (let i = 1; i < sortedByLen.length; i++) {
    const cand = sortedByLen[i];
    const normalDot = longest.outX * cand.outX + longest.outZ * cand.outZ;
    if (normalDot < -0.85 && cand.len > longest.len * 0.5) {
      oppositeLong = cand;
      break;
    }
  }
  if (!oppositeLong) return null;

  // Assign East (+X outward) vs West (-X outward) side walls deterministically.
  const eastLongWall = longest.outX >= oppositeLong.outX ? longest : oppositeLong;
  const westLongWall = eastLongWall === longest ? oppositeLong : longest;

  // 2. Longitudinal axis perpendicular to the east flank wall, oriented toward SSE (+Z south).
  let sDirX = -eastLongWall.outZ;
  let sDirZ = eastLongWall.outX;
  if (sDirZ < 0) {
    sDirX = -sDirX;
    sDirZ = -sDirZ;
  }
  const sLen = Math.hypot(sDirX, sDirZ);
  if (!Number.isFinite(sLen) || sLen < 1e-6) return null;
  const southDir: LocalPoint2D = { x: sDirX / sLen, z: sDirZ / sLen };
  const eastSideDir: LocalPoint2D = { x: eastLongWall.outX, z: eastLongWall.outZ };

  // 3. Identify short SSE front gable edge and NNW opposite gable edge by outward normal alignment.
  const southGableCandidates = allEdges
    .filter((e) => e.len >= 8.0 && e.outX * southDir.x + e.outZ * southDir.z > 0.85)
    .sort((a, b) => b.len - a.len);
  const northGableCandidates = allEdges
    .filter((e) => e.len >= 8.0 && e.outX * southDir.x + e.outZ * southDir.z < -0.85)
    .sort((a, b) => b.len - a.len);

  const southGableEdge = southGableCandidates[0];
  const northGableEdge = northGableCandidates[0];
  if (!southGableEdge || !northGableEdge) return null;

  // 4. Separate short faceted projections (south octagonal porch vs NW polygonal projection).
  const southPorchEdges: StAndrewsPolygonEdge[] = [];
  const northProjectionEdges: StAndrewsPolygonEdge[] = [];
  for (const e of allEdges) {
    if (e.len < 1.5 || e.len >= 5.5) continue;
    const projSouth = (e.midX - centroid.x) * southDir.x + (e.midZ - centroid.z) * southDir.z;
    if (projSouth >= 0) {
      southPorchEdges.push(e);
    } else {
      northProjectionEdges.push(e);
    }
  }

  const southPorchCenter = averagePoint(
    southPorchEdges.map((e) => ({ x: e.midX, z: e.midZ })),
  );
  const northProjectionCenter = averagePoint(
    northProjectionEdges.map((e) => ({ x: e.midX, z: e.midZ })),
  );

  // 5. Tower corner anchor lies at the junction between the SSE gable and the ENE flank wall.
  const dStart =
    (southGableEdge.start.x - centroid.x) * eastSideDir.x +
    (southGableEdge.start.z - centroid.z) * eastSideDir.z;
  const dEnd =
    (southGableEdge.end.x - centroid.x) * eastSideDir.x +
    (southGableEdge.end.z - centroid.z) * eastSideDir.z;
  const towerCornerAnchor =
    dStart >= dEnd ? { ...southGableEdge.start } : { ...southGableEdge.end };

  const southProj =
    (southGableEdge.midX - northGableEdge.midX) * southDir.x +
    (southGableEdge.midZ - northGableEdge.midZ) * southDir.z;

  const frame: StAndrewsAxisFrame = {
    origin: { x: southGableEdge.midX, z: southGableEdge.midZ },
    centroid,
    southDir,
    eastSideDir,
    yawRadians: Math.atan2(southDir.x, southDir.z),
    southGableEdge,
    northGableEdge,
    eastLongWall,
    westLongWall,
    southPorchEdges,
    southPorchCenter,
    northProjectionEdges,
    northProjectionCenter,
    towerCornerAnchor,
    longitudinalSpanMeters: Math.abs(southProj),
    gableWidthMeters: southGableEdge.len,
  };

  if (
    !Number.isFinite(frame.origin.x) ||
    !Number.isFinite(frame.origin.z) ||
    !Number.isFinite(frame.yawRadians) ||
    !Number.isFinite(frame.longitudinalSpanMeters)
  ) {
    return null;
  }

  return frame;
}

/** Projects world (x, z) into kirkFrame local (u = +eastSideDir, v = +southDir). */
function worldToFrameUV(pt: LocalPoint2D, f: StAndrewsAxisFrame): { u: number; v: number } {
  const dx = pt.x - f.origin.x;
  const dz = pt.z - f.origin.z;
  return {
    u: dx * f.eastSideDir.x + dz * f.eastSideDir.z,
    v: dx * f.southDir.x + dz * f.southDir.z,
  };
}

/** Applies tri-planar box UVs in world meters so ashlar masonry courses always stay horizontal. */
function applyBoxWorldUV(geo: THREE.BufferGeometry, uvScale: number = 0.24): THREE.BufferGeometry {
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

/** Adds a pointed-arch CW hole path to a `THREE.Shape` centered on `cx`. */
function addPointedArchHole(
  shape: THREE.Shape,
  cx: number,
  width: number,
  sillY: number,
  springY: number,
  apexY: number,
  archSegments: number = 7,
): void {
  const hw = width * 0.5;
  const pts: { x: number; y: number }[] = [
    { x: cx - hw, y: sillY },
    { x: cx - hw, y: springY },
  ];
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = cx - hw + hw * t;
    const y = springY + (apexY - springY) * Math.sin(t * Math.PI * 0.5) ** 0.85;
    pts.push({ x, y });
  }
  pts.push({ x: cx, y: apexY });
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = cx + hw * t;
    const y = apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.85);
    pts.push({ x, y });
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

/** Builds a thick solid sloped masonry spur buttress + stepped vertical aisle pier (matching photos). */
function createRakingButtressGeometry(
  aisleProjectionDepth: number,
  thicknessZ: number,
): THREE.BufferGeometry {
  // Profile in XY: x=0 sits at clerestory outer face; x=+aisleProjectionDepth sits at aisle wall outer face.
  const wallX = 0;
  const pierInnerX = aisleProjectionDepth - 0.15;
  const pierOuterTopX = aisleProjectionDepth + 0.86;
  const pierOuterMidX = aisleProjectionDepth + 1.02;
  const pierOuterBaseX = aisleProjectionDepth + 1.16;

  const shape = new THREE.Shape();
  shape.moveTo(wallX - 0.18, 0);
  shape.lineTo(pierOuterBaseX, 0);
  shape.lineTo(pierOuterBaseX, 1.05); // plinth offset
  shape.lineTo(pierOuterMidX, 1.18);
  shape.lineTo(pierOuterMidX, 3.05);
  shape.lineTo(pierOuterTopX, 3.28); // mid-stage weather setback
  shape.lineTo(pierOuterTopX, 5.55); // outer aisle pier top
  shape.lineTo(wallX - 0.18, 10.65); // solid sloped raking buttress cap into clerestory wall
  shape.lineTo(wallX - 0.18, 7.65); // meets aisle lean-to roof cleanly
  shape.lineTo(pierInnerX, 4.92);
  shape.lineTo(pierInnerX, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thicknessZ, bevelEnabled: false });
  geo.translate(0, 0, -thicknessZ * 0.5);
  return applyBoxWorldUV(geo, 0.25);
}

/** Builds weathered coping cap geometry following the top slope of a raking spur buttress. */
function createSlopedBeamGeometry(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thicknessY: number,
  depthZ: number,
): THREE.BufferGeometry {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const geo = createBoxGeometryWorldUV(len, thicknessY, depthZ, 0.25);
  geo.rotateZ(angle);
  geo.translate((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Builds a pointed arch glazing plane matching `addPointedArchHole`. */
function createPointedArchPanelGeometry(
  width: number,
  sillY: number,
  springY: number,
  apexY: number,
  thickness: number = 0.06,
  archSegments: number = 7,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, sillY);
  shape.lineTo(-hw, springY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = -hw + hw * t;
    const y = springY + (apexY - springY) * Math.sin(t * Math.PI * 0.5) ** 0.85;
    shape.lineTo(x, y);
  }
  shape.lineTo(0, apexY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = hw * t;
    const y = apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.85);
    shape.lineTo(x, y);
  }
  shape.lineTo(hw, springY);
  shape.lineTo(hw, sillY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness * 0.5);
  return applyBoxWorldUV(geo, 0.35);
}

/** Builds a sloped pitched roof slab with UVs running cleanly along the ridge & down the slope. */
function createPitchedRoofSlabGeometry(
  lengthZ: number,
  halfSpanX: number,
  riseY: number,
  thickness: number,
  sideSign: 1 | -1,
  uvTileMeters: number = 2.6,
): THREE.BufferGeometry {
  const slopeLen = Math.hypot(halfSpanX, riseY);
  const slopeAngle = Math.atan2(riseY, halfSpanX);
  const geo = new THREE.BoxGeometry(slopeLen, thickness, lengthZ);

  // Align U along ridge (Z) and V down slope (X) so Mangalore tile ribs run straight down the slope
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (pos && norm && uv) {
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const py = pos.getY(i);
      if (Math.abs(norm.getY(i)) > 0.5) {
        uv.setXY(i, pz / uvTileMeters, px / uvTileMeters);
      } else {
        uv.setXY(i, (px + pz) / uvTileMeters, py / uvTileMeters);
      }
    }
    uv.needsUpdate = true;
  }

  // Rotate around Z so +X tilts down to eave (for +1 east side) or -X tilts down (for -1 west side)
  if (sideSign === 1) {
    geo.rotateZ(-slopeAngle);
    geo.translate(halfSpanX * 0.5, -riseY * 0.5, 0);
  } else {
    geo.rotateZ(slopeAngle);
    geo.translate(-halfSpanX * 0.5, -riseY * 0.5, 0);
  }
  // Offset thickness downward below outer roof surface so top ridge meets cleanly at Y = 0
  geo.translate(0, -thickness * 0.5 * Math.cos(slopeAngle), 0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Builds a pointed masonry drip-mould hood arch around a window opening. */
function createPointedHoodMouldGeometry(
  width: number,
  springY: number,
  apexY: number,
  bandW: number,
  depth: number,
  archSegments: number = 8,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw - bandW, springY - 0.15);
  shape.lineTo(-hw - bandW, springY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    shape.lineTo(-hw - bandW + (hw + bandW) * t, springY + (apexY + bandW - springY) * Math.sin(t * Math.PI * 0.5) ** 0.85);
  }
  shape.lineTo(0, apexY + bandW);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    shape.lineTo((hw + bandW) * t, apexY + bandW - (apexY + bandW - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.85));
  }
  shape.lineTo(hw + bandW, springY);
  shape.lineTo(hw + bandW, springY - 0.15);
  shape.lineTo(hw, springY - 0.15);
  shape.lineTo(hw, springY);
  for (let s = archSegments - 1; s >= 1; s--) {
    const t = s / archSegments;
    shape.lineTo(hw * t, apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.85));
  }
  shape.lineTo(0, apexY);
  for (let s = archSegments - 1; s >= 1; s--) {
    const t = s / archSegments;
    shape.lineTo(-hw + hw * t, springY + (apexY - springY) * Math.sin(t * Math.PI * 0.5) ** 0.85);
  }
  shape.lineTo(-hw, springY);
  shape.lineTo(-hw, springY - 0.15);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  return applyBoxWorldUV(geo, 0.35);
}

/** Adds a semicircular round-headed arch CW hole path centered on `cx` (matching SA-09 interior arcade photos). */
function addRoundArchHole(
  shape: THREE.Shape,
  cx: number,
  width: number,
  sillY: number,
  springY: number,
  archSegments: number = 14,
): void {
  const r = width * 0.5;
  const pts: { x: number; y: number }[] = [
    { x: cx - r, y: sillY },
    { x: cx - r, y: springY },
  ];
  for (let s = 1; s < archSegments; s++) {
    const a = Math.PI - (s / archSegments) * Math.PI;
    pts.push({ x: cx + Math.cos(a) * r, y: springY + Math.sin(a) * r });
  }
  pts.push({ x: cx + r, y: springY });
  pts.push({ x: cx + r, y: sillY });

  const ordered = shapeSignedAreaXY(pts) > 0 ? pts.reverse() : pts;
  const hole = new THREE.Path();
  hole.moveTo(ordered[0].x, ordered[0].y);
  for (let i = 1; i < ordered.length; i++) hole.lineTo(ordered[i].x, ordered[i].y);
  hole.closePath();
  shape.holes.push(hole);
}

/** Builds a thick pierced clerestory/arcade wall along local X (mapped to building Z via rotation). */
function createPiercedLongitudinalWallGeometry(
  spanZ: number,
  yBottom: number,
  yTop: number,
  thickness: number,
  openings: { centerZ: number; width: number; sillY: number; springY: number; apexY: number; round?: boolean }[],
): THREE.BufferGeometry {
  // Shape built in XY where X = z in [-spanZ..0] flipped cleanly via rotateY(Math.PI/2) or custom orient:
  // Specifically, rotateY(-Math.PI/2) maps local (x, y, z) -> (-z, y, x).
  // So using shape X = z_local (negative) with rotateY(+Math.PI/2) maps shape X -> -Z_world!
  // Cleaner: use shape X = -z_local so shape X in [0 .. spanZ] rotates by +Math.PI/2 to local Z in [0 .. -spanZ].
  const shape = new THREE.Shape();
  shape.moveTo(0, yBottom);
  shape.lineTo(spanZ, yBottom);
  shape.lineTo(spanZ, yTop);
  shape.lineTo(0, yTop);
  shape.closePath();

  for (const op of openings) {
    const cx = -op.centerZ;
    if (op.round) {
      addRoundArchHole(shape, cx, op.width, op.sillY, op.springY, 16);
    } else {
      addPointedArchHole(shape, cx, op.width, op.sillY, op.springY, op.apexY, 7);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness * 0.5);
  // rotateY(+Math.PI/2): (x, y, z) -> (z, y, -x), so x in [0..spanZ] maps to Z in [0..-spanZ], depth z maps to X!
  geo.rotateY(Math.PI / 2);
  return applyBoxWorldUV(geo, 0.24);
}

/** Builds a single transverse clerestory gablet (triangular masonry wall + coping + finial). */
function createGabletTriangleGeometry(
  baseWidthZ: number,
  baseY: number,
  apexY: number,
  thicknessX: number,
): THREE.BufferGeometry {
  const hw = baseWidthZ * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, baseY);
  shape.lineTo(hw, baseY);
  shape.lineTo(0, apexY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thicknessX, bevelEnabled: false });
  geo.translate(0, 0, -thicknessX * 0.5);
  geo.rotateY(Math.PI / 2);
  return applyBoxWorldUV(geo, 0.25);
}

/** Builds a true triangular prism dormer roof tying a clerestory gablet flush into the main roof slope. */
function createGabletDormerRoofGeometry(
  baseWidthZ: number,
  baseY: number,
  apexY: number,
  depthX: number,
): THREE.BufferGeometry {
  const hw = baseWidthZ * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, baseY);
  shape.lineTo(hw, baseY);
  shape.lineTo(0, apexY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: depthX, bevelEnabled: false });
  geo.translate(0, 0, -depthX * 0.5);
  geo.rotateY(Math.PI / 2);
  return applyBoxWorldUV(geo, 0.35);
}

function addPerimeterUrbanApron(
  parent: THREE.Group,
  ring: LocalPoint2D[],
  widthMeters: number,
  apronMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  prefix: string,
): void {
  const clean = cleanOpenRing(ring);
  if (clean.length < 3) return;
  const edges = extractEdges(clean, 1.5);
  edges.forEach((edge, i) => {
    const slabGeo = trackGeo(createBoxGeometryWorldUV(edge.len + 0.15, 0.032, widthMeters, 0.22));
    const slab = makeMesh(slabGeo, apronMat, `${prefix}_apron_${i}`, false);
    slab.position.set(
      edge.midX + edge.outX * (widthMeters * 0.5 - 0.08),
      0.016,
      edge.midZ + edge.outZ * (widthMeters * 0.5 - 0.08),
    );
    slab.rotation.y = edge.yaw;
    parent.add(slab);
  });

  const cornerGeo = trackGeo(new THREE.CylinderGeometry(widthMeters * 0.96, widthMeters * 0.96, 0.03, 10));
  clean.forEach((pt, i) => {
    const disc = makeMesh(cornerGeo, apronMat, `${prefix}_apron_corner_${i}`, false);
    disc.position.set(pt.x, 0.015, pt.z);
    parent.add(disc);
  });
}

/**
 * Dedicated builder for St. Andrew's Scottish Kirk (1867–1868, T. G. Newnham; OSM `way/782313857`).
 *
 * SA-03 Scope: True 3D main church body reconstruction on the deterministic SA-02 SSE↔NNW frame:
 * - Distinct stepped central nave, WSW & ENE side aisles, and raised clerestory walls (real wall thickness)
 * - 10 pierced pointed-arch clerestory windows per side (20 total) with stone reveals, sills, mullions,
 *   hood moulds, and recessed muted glazing placeholders (9 projecting transverse gablets on ENE behind the
 *   reserved tower bay; 10 on the unobstructed WSW flank)
 * - Internal structural pointed-arch arcades with masonry piers separating nave from both side aisles
 * - External stepped vertical piers + solid sloped raking masonry buttresses matching side-elevation photos
 * - Flush full-length steep pitched terracotta roof (`~17.07 m / 56 ft` ridge) with eaves gutters & copings
 * - SSE gable reserving the pierced 18-ft (5.49 m) rose window opening (no 16-spoke tracery or bellcote)
 * - NNW gable reserving the pierced 5-light geometric window opening (no final tracery yet)
 * - Low articulated NW polygonal wing (edges 6..12; role UNVERIFIED)
 * - Legacy misplaced NW tower, wrong-wall rose portal, blank 13 m silos, and hallucinated gable bellcote
 *   completely removed; deterministic anchors exported for SA-04 (tower), SA-05 (porch), and SA-06 (windows).
 */
export function buildStAndrewsKirk(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  specOverrides: Partial<StAndrewsKirkSpec> = {},
): StAndrewsKirkBuildResult {
  const spec: StAndrewsKirkSpec = {
    ...ST_ANDREWS_DEFAULT_SPEC,
    ...specOverrides,
  };

  const kirkMats = buildStAndrewsMaterials();
  const group = new THREE.Group();
  group.name = `hero_${spec.id}`;
  const geometries: THREE.BufferGeometry[] = [];
  const extraMaterials: THREE.Material[] = [];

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

  const dispose = (): void => {
    for (const g of geometries) g.dispose();
    for (const m of extraMaterials) m.dispose();
    kirkMats.dispose();
  };

  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) {
    return { group, geometries, extraMaterials, materials: kirkMats, axisFrame: null, anchors: null, interiorCameraPresets: [], sa10CameraPresets: [], interactiveRig: null, dispose };
  }

  const axisFrame = resolveStAndrewsAxisFrame(clean);
  if (!axisFrame) {
    return { group, geometries, extraMaterials, materials: kirkMats, axisFrame: null, anchors: null, interiorCameraPresets: [], sa10CameraPresets: [], interactiveRig: null, dispose };
  }

  // Deterministic local coordinate frame derived directly from SA-02 resolveStAndrewsAxisFrame
  const kirkFrame = new THREE.Group();
  kirkFrame.name = `${spec.id}_frame`;
  kirkFrame.position.set(axisFrame.origin.x, 0, axisFrame.origin.z);
  kirkFrame.rotation.y = axisFrame.yawRadians;
  group.add(kirkFrame);

  // Dimensions inside kirkFrame (+X = ENE, -X = WSW, +Z = SSE front, -Z = NNW opposite)
  const spanZ = axisFrame.longitudinalSpanMeters; // ~37.35 m
  const zSouth = 0;
  const zNorth = -spanZ;
  const towerBayZ = -SA03_DIMS.towerBayDepth; // -5.35 m
  const mainFlankLen = spanZ - SA03_DIMS.towerBayDepth; // ~32.00 m (105 ft)
  const mainBayLen = mainFlankLen / SA03_DIMS.mainFlankBayCount; // ~3.555 m

  const uWestOuter = SA03_DIMS.uWestOuter; // -13.95
  const uEastOuter = SA03_DIMS.uEastOuter; // +6.80
  const uCenter = (uWestOuter + uEastOuter) * 0.5; // -3.575
  const naveHalfW = SA03_DIMS.naveOuterW * 0.5; // 5.60
  const uNaveWest = uCenter - naveHalfW; // -9.175
  const uNaveEast = uCenter + naveHalfW; // +2.025
  const aisleW = uEastOuter - uNaveEast; // 4.775 (symmetric on WSW too)
  const naveT = SA03_DIMS.naveWallT; // 0.72
  const aisleT = SA03_DIMS.aisleWallT; // 0.62
  const naveEavesY = spec.naveEavesH; // 11.15
  const ridgeY = spec.ridgeH; // 17.07

  // Bay line Z coordinates: index 0 = south gable (0), index 1 = -5.35, indices 2..9 = main flank, index 10 = north gable
  const bayLinesZ: number[] = [zSouth];
  for (let i = 0; i <= SA03_DIMS.mainFlankBayCount; i++) {
    bayLinesZ.push(towerBayZ - i * mainBayLen);
  }
  const bayCentersZ: number[] = [];
  for (let i = 0; i < bayLinesZ.length - 1; i++) {
    bayCentersZ.push((bayLinesZ[i] + bayLinesZ[i + 1]) * 0.5);
  }

  // Porch & NW projection local coordinates
  const porchLocal = axisFrame.southPorchCenter ? worldToFrameUV(axisFrame.southPorchCenter, axisFrame) : null;
  const nwProjLocal = axisFrame.northProjectionCenter
    ? worldToFrameUV(axisFrame.northProjectionCenter, axisFrame)
    : null;

  const anchors: StAndrewsAnchorsLocal = {
    towerBayCenter: { x: uNaveEast + aisleW * 0.5, y: 0, z: towerBayZ * 0.5 },
    towerBaySize: { width: aisleW, depth: SA03_DIMS.towerBayDepth },
    porchCenter: porchLocal ? { x: porchLocal.u, y: 0, z: porchLocal.v } : null,
    roseWindowCenter: { x: uCenter, y: SA03_DIMS.roseWindowCenterY, z: zSouth },
    roseWindowDiameter: SA03_DIMS.roseWindowDiameter,
    gableVentCenter: { x: uCenter, y: 12.15, z: zSouth },
    northWindowCenter: { x: uCenter, y: (SA03_DIMS.northWindowSillY + SA03_DIMS.northWindowApexY) * 0.5, z: zNorth },
    northWindowSize: {
      width: SA03_DIMS.northWindowW,
      height: SA03_DIMS.northWindowApexY - SA03_DIMS.northWindowSillY,
    },
    nwProjectionCenter: nwProjLocal ? { x: nwProjLocal.u, y: 0, z: nwProjLocal.v } : null,
  };

  group.userData = {
    ...group.userData,
    osmId: b.osmId,
    builder: 'buildStAndrewsKirk',
    stage: 'SA-10',
    northWindowLights: 5,
    hasSouthGableVent: true,
    hasNorthGableVent: true,
    axisFrame,
    anchors,
    dimensions: {
      longitudinalSpanMeters: spanZ,
      mainFlankLengthMeters: mainFlankLen,
      naveOuterWidthMeters: SA03_DIMS.naveOuterW,
      aisleWidthMeters: aisleW,
      totalOuterWidthMeters: uEastOuter - uWestOuter,
      plinthHeightMeters: SA03_DIMS.plinthH,
      aisleEavesMeters: SA03_DIMS.aisleEavesY,
      naveEavesMeters: naveEavesY,
      clerestoryGabletApexMeters: SA03_DIMS.clerestoryGabletApexY,
      roofRidgeMeters: ridgeY,
      clerestoryBaysPerSide: bayCentersZ.length,
    },
    disposeResources: dispose,
  };

  // 1. Churchyard paved stone apron (read-only shared urbanStoneApron seam preserved)
  addPerimeterUrbanApron(
    group,
    clean,
    4.4,
    materials.urbanStoneApron,
    trackGeo,
    makeMesh,
    spec.id,
  );

  // 2. Stepped ground plinth & interior raised masonry floor slab (y = 0.00 .. 0.35 / 1.05)
  const podiumGroup = new THREE.Group();
  podiumGroup.name = `${spec.id}_podium_and_floor`;
  kirkFrame.add(podiumGroup);

  const naveFloorGeo = trackGeo(createBoxGeometryWorldUV(SA03_DIMS.naveOuterW + aisleW * 2 - 0.1, SA03_DIMS.interiorFloorY, spanZ - 0.1, 0.24));
  const naveFloor = makeMesh(naveFloorGeo, kirkMats.plinthStone, `${spec.id}_interior_floor`, false);
  naveFloor.position.set(uCenter, SA03_DIMS.interiorFloorY * 0.5, zNorth * 0.5);
  podiumGroup.add(naveFloor);

  // SA-05: Temporary SA-03 reserved_porch_pad replaced by full octagonal porch foundation below.
  // SA-06: Temporary SA-03 reserved_tower_pad replaced by full tower plinth and shaft below.

  // Low plinth base strips around main nave gables & outer aisle walls
  const plinthCapGeoNS = trackGeo(createBoxGeometryWorldUV(SA03_DIMS.naveOuterW + 0.28, SA03_DIMS.plinthH, naveT + 0.22, 0.26));
  const southPlinth = makeMesh(plinthCapGeoNS, kirkMats.plinthStone, `${spec.id}_plinth_south_gable`, false);
  southPlinth.position.set(uCenter, SA03_DIMS.plinthH * 0.5, zSouth - naveT * 0.5);
  const northPlinth = makeMesh(plinthCapGeoNS, kirkMats.plinthStone, `${spec.id}_plinth_north_gable`, false);
  northPlinth.position.set(uCenter, SA03_DIMS.plinthH * 0.5, zNorth + naveT * 0.5);
  podiumGroup.add(southPlinth, northPlinth);

  // 3. Central nave lower structural pointed-arch arcades (separating nave from both aisles)
  const naveGroup = new THREE.Group();
  naveGroup.name = `${spec.id}_nave`;
  kirkFrame.add(naveGroup);

  // SA-09: Semicircular moulded stone arcade arches matching interior photographs
  const arcadeOpenings = bayCentersZ.map((cz, i) => ({
    centerZ: cz,
    width: i === 0 ? 3.35 : Math.min(2.64, mainBayLen - 0.92),
    sillY: SA03_DIMS.interiorFloorY,
    springY: SA03_DIMS.arcadePierTopY,
    apexY: SA03_DIMS.arcadePierTopY + (i === 0 ? 3.35 : Math.min(2.64, mainBayLen - 0.92)) * 0.5,
    round: true,
  }));

  const eastArcadeGeo = trackGeo(
    createPiercedLongitudinalWallGeometry(spanZ, SA03_DIMS.interiorFloorY, SA03_DIMS.clerestoryBaseY, naveT, arcadeOpenings),
  );
  const eastArcade = makeMesh(eastArcadeGeo, kirkMats.ashlarCarved, `${spec.id}_arcade_east`, castShadows);
  eastArcade.position.set(uNaveEast - naveT * 0.5, 0, 0);
  const westArcade = makeMesh(eastArcadeGeo, kirkMats.ashlarCarved, `${spec.id}_arcade_west`, castShadows);
  westArcade.position.set(uNaveWest + naveT * 0.5, 0, 0);
  naveGroup.add(eastArcade, westArcade);

  // Distinct masonry arcade piers with stepped base plinths & impost caps at each bay division
  const pierBaseGeo = trackGeo(createBoxGeometryWorldUV(0.92, 0.72, 0.92, 0.3));
  const pierShaftGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.35, SA03_DIMS.arcadePierTopY - SA03_DIMS.interiorFloorY - 0.96, 12));
  const pierCapGeo = trackGeo(createBoxGeometryWorldUV(0.90, 0.28, 0.90, 0.3));
  for (let i = 1; i < bayLinesZ.length - 1; i++) {
    const bz = bayLinesZ[i];
    for (const [sideName, px] of [
      ['east', uNaveEast - naveT * 0.5],
      ['west', uNaveWest + naveT * 0.5],
    ] as const) {
      const base = makeMesh(pierBaseGeo, kirkMats.plinthStone, `${spec.id}_arcade_pier_base_${sideName}_${i}`, false);
      base.position.set(px, SA03_DIMS.interiorFloorY + 0.36, bz);
      const shaft = makeMesh(pierShaftGeo, kirkMats.ashlarCarved, `${spec.id}_arcade_pier_${sideName}_${i}`, false);
      shaft.position.set(px, SA03_DIMS.interiorFloorY + 0.72 + (SA03_DIMS.arcadePierTopY - SA03_DIMS.interiorFloorY - 0.96) * 0.5, bz);
      const cap = makeMesh(pierCapGeo, kirkMats.ashlarCarved, `${spec.id}_arcade_pier_cap_${sideName}_${i}`, false);
      cap.position.set(px, SA03_DIMS.arcadePierTopY - 0.14, bz);
      naveGroup.add(base, shaft, cap);
    }
  }

  // SA-06: Temporary reserved_tower_arcade_closure replaced by solid lower_west masonry wall of the bell tower.

  // 4. Raised clerestory walls (10 real pierced pointed-arch window openings per side = 20 total!)
  const clerestoryGroup = new THREE.Group();
  clerestoryGroup.name = `${spec.id}_clerestory`;
  kirkFrame.add(clerestoryGroup);

  const clerestoryOpenings = bayCentersZ.map((cz, i) => ({
    centerZ: cz,
    width: i === 0 ? 1.55 : 1.52,
    sillY: SA03_DIMS.clerestorySillY,
    springY: SA03_DIMS.clerestorySpringY,
    apexY: SA03_DIMS.clerestoryApexY,
  }));

  const clerestoryWallGeo = trackGeo(
    createPiercedLongitudinalWallGeometry(spanZ, SA03_DIMS.clerestoryBaseY, naveEavesY, naveT, clerestoryOpenings),
  );
  const clerestoryEast = makeMesh(clerestoryWallGeo, kirkMats.ashlarStone, `${spec.id}_nave_clerestory_east`, castShadows);
  clerestoryEast.position.set(uNaveEast - naveT * 0.5, 0, 0);
  const clerestoryWest = makeMesh(clerestoryWallGeo, kirkMats.ashlarStone, `${spec.id}_nave_clerestory_west`, castShadows);
  clerestoryWest.position.set(uNaveWest + naveT * 0.5, 0, 0);
  clerestoryGroup.add(clerestoryEast, clerestoryWest);

  // Shared clerestory window trim / recess details
  const clSillGeo = trackGeo(createBoxGeometryWorldUV(0.28, 0.18, 1.88, 0.3));
  const clMullionGeo = trackGeo(createBoxGeometryWorldUV(0.16, SA03_DIMS.clerestoryApexY - SA03_DIMS.clerestorySillY - 0.12, 0.14, 0.3));
  const clGlassGeo = trackGeo(
    createPointedArchPanelGeometry(1.52, SA03_DIMS.clerestorySillY + 0.02, SA03_DIMS.clerestorySpringY, SA03_DIMS.clerestoryApexY - 0.02, 0.06, 7),
  );
  clGlassGeo.rotateY(Math.PI / 2);
  const clHoodGeo = trackGeo(
    createPointedHoodMouldGeometry(1.52, SA03_DIMS.clerestorySpringY, SA03_DIMS.clerestoryApexY, 0.18, 0.18, 7),
  );
  clHoodGeo.rotateY(Math.PI / 2);

  // Shared transverse gablet masonry + true triangular dormer roof + coping + apex finial
  const gabletW = 2.86;
  const gabletGeo = trackGeo(createGabletTriangleGeometry(gabletW, SA03_DIMS.clerestoryGabletBaseY, SA03_DIMS.clerestoryGabletApexY, 0.44));
  const gabletDormerDepth = 2.85;
  const gabletBackGeo = trackGeo(
    createGabletDormerRoofGeometry(
      gabletW + 0.14,
      SA03_DIMS.clerestoryGabletBaseY + 0.04,
      SA03_DIMS.clerestoryGabletApexY + 0.08,
      gabletDormerDepth,
    ),
  );
  const gabletCopingLen = Math.hypot(gabletW * 0.5 + 0.18, SA03_DIMS.clerestoryGabletApexY - SA03_DIMS.clerestoryGabletBaseY + 0.16);
  const gabletSlopeAngle = Math.atan2(SA03_DIMS.clerestoryGabletApexY - SA03_DIMS.clerestoryGabletBaseY, gabletW * 0.5);
  const gabletCopingGeo = trackGeo(createBoxGeometryWorldUV(0.56, 0.22, gabletCopingLen, 0.3));
  const gabletFinialGeo = trackGeo(createBoxGeometryWorldUV(0.46, 0.38, 0.42, 0.3));
  const gabletFinialCapGeo = trackGeo(createBoxGeometryWorldUV(0.54, 0.10, 0.50, 0.3));
  const clWallCapGeo = trackGeo(createBoxGeometryWorldUV(naveT + 0.22, 0.24, spanZ + 0.12, 0.24));

  for (const [sideName, wallOuterX, outSign] of [
    ['east', uNaveEast, 1],
    ['west', uNaveWest, -1],
  ] as const) {
    // Eaves cornice stringcourse along top of clerestory
    const cap = makeMesh(clWallCapGeo, kirkMats.ashlarCarved, `${spec.id}_clerestory_cornice_${sideName}`, false);
    cap.position.set(wallOuterX - outSign * naveT * 0.5, naveEavesY + 0.08, zNorth * 0.5);
    clerestoryGroup.add(cap);

    bayCentersZ.forEach((cz, idx) => {
      const winGroup = new THREE.Group();
      winGroup.name = `${spec.id}_clerestory_window_${sideName}_${idx}`;
      winGroup.position.set(wallOuterX, 0, cz);
      clerestoryGroup.add(winGroup);

      const sill = makeMesh(clSillGeo, kirkMats.ashlarCarved, `${winGroup.name}_sill`, false);
      sill.position.set(outSign * 0.04, SA03_DIMS.clerestorySillY - 0.06, 0);
      const mullion = makeMesh(clMullionGeo, kirkMats.ashlarCarved, `${winGroup.name}_mullion`, false);
      mullion.position.set(-outSign * 0.26, (SA03_DIMS.clerestorySillY + SA03_DIMS.clerestoryApexY) * 0.5 - 0.04, 0);
      const glass = makeMesh(clGlassGeo, kirkMats.mutedGlazing, `${winGroup.name}_glass`, false);
      glass.position.set(-outSign * 0.42, 0, 0);
      const hood = makeMesh(clHoodGeo, kirkMats.ashlarCarved, `${winGroup.name}_hood`, false);
      hood.position.set(outSign * 0.06, 0, 0);
      winGroup.add(sill, mullion, glass, hood);

      // Transverse clerestory gablets: 9 behind reserved tower bay on ENE (matching photos), 10 on unobstructed WSW
      const showGablet = sideName === 'west' || idx >= 1;
      if (showGablet) {
        const gGroup = new THREE.Group();
        gGroup.name = `${spec.id}_clerestory_gablet_${sideName}_${idx}`;
        gGroup.position.set(wallOuterX, 0, cz);
        clerestoryGroup.add(gGroup);

        const gFace = makeMesh(gabletGeo, kirkMats.ashlarStone, `${gGroup.name}_face`, castShadows);
        gFace.position.set(outSign * 0.06, 0, 0);
        // True triangular prism dormer roof tying gablet seamlessly into the main pitched roof slope
        const gBack = makeMesh(gabletBackGeo, kirkMats.terracottaRoof, `${gGroup.name}_roof_tie`, false);
        gBack.position.set(-outSign * (gabletDormerDepth * 0.5 - 0.08), 0, 0);
        gGroup.add(gFace, gBack);

        const copMidY = (SA03_DIMS.clerestoryGabletBaseY + SA03_DIMS.clerestoryGabletApexY) * 0.5 + 0.1;
        for (const sDir of [-1, 1] as const) {
          const cop = makeMesh(gabletCopingGeo, kirkMats.ashlarCarved, `${gGroup.name}_coping_${sDir > 0 ? 's' : 'n'}`, false);
          cop.position.set(outSign * 0.08, copMidY, sDir * gabletW * 0.25);
          cop.rotation.x = sDir * gabletSlopeAngle;
          gGroup.add(cop);
        }
        const fin = makeMesh(gabletFinialGeo, kirkMats.ashlarCarved, `${gGroup.name}_finial`, false);
        fin.position.set(outSign * 0.08, SA03_DIMS.clerestoryGabletApexY + 0.19, 0);
        const finCap = makeMesh(gabletFinialCapGeo, kirkMats.ashlarCarved, `${gGroup.name}_finial_cap`, false);
        finCap.position.set(outSign * 0.08, SA03_DIMS.clerestoryGabletApexY + 0.42, 0);
        gGroup.add(fin, finCap);
      }
    });
  }

  // 5. Distinct stepped side aisles (pierced outer walls, recessed windows, parapet frieze, lean-to roofs)
  const eastAisleGroup = new THREE.Group();
  eastAisleGroup.name = `${spec.id}_aisle_east`;
  const westAisleGroup = new THREE.Group();
  westAisleGroup.name = `${spec.id}_aisle_west`;
  kirkFrame.add(eastAisleGroup, westAisleGroup);

  const aisleWinW = 1.65;
  const aisleWinSillY = 1.75;
  const aisleWinSpringY = 3.55;
  const aisleWinApexY = 4.35;

  const eastAisleOpenings = [];
  for (let i = 1; i <= SA03_DIMS.mainFlankBayCount; i++) {
    eastAisleOpenings.push({
      centerZ: bayCentersZ[i],
      width: aisleWinW,
      sillY: aisleWinSillY,
      springY: aisleWinSpringY,
      apexY: aisleWinApexY,
    });
  }
  const eastAisleWallGeo = trackGeo(
    createPiercedLongitudinalWallGeometry(mainFlankLen, SA03_DIMS.plinthH, SA03_DIMS.aisleEavesY, aisleT, eastAisleOpenings.map((o) => ({ ...o, centerZ: o.centerZ - towerBayZ }))),
  );
  const eastAisleWall = makeMesh(eastAisleWallGeo, kirkMats.ashlarStone, `${spec.id}_aisle_wall_east`, castShadows);
  eastAisleWall.position.set(uEastOuter - aisleT * 0.5, 0, towerBayZ);
  eastAisleGroup.add(eastAisleWall);

  // Lower limestone plinth along ENE aisle bays 1..9
  const eastAislePlinthGeo = trackGeo(createBoxGeometryWorldUV(aisleT + 0.14, SA03_DIMS.plinthH, mainFlankLen + 0.12, 0.26));
  const eastAislePlinth = makeMesh(eastAislePlinthGeo, kirkMats.plinthStone, `${spec.id}_aisle_plinth_east`, false);
  eastAislePlinth.position.set(uEastOuter - aisleT * 0.5, SA03_DIMS.plinthH * 0.5, towerBayZ - mainFlankLen * 0.5);
  eastAisleGroup.add(eastAislePlinth);

  // SA-06: Full 3D bell tower & octagonal stone spire mounted at anchors.towerBayCenter (replacing reserved_tower_junction_wall)
  const builtTower = buildStAndrewsTower({
    materials: kirkMats,
    castShadows,
    idPrefix: spec.id,
    specOverrides: {
      centerU: anchors.towerBayCenter.x,
      centerZ: anchors.towerBayCenter.z,
      baseWidthU: aisleW,
      baseDepthZ: SA03_DIMS.towerBayDepth,
    },
  });
  geometries.push(...builtTower.geometries);
  kirkFrame.add(builtTower.group);
  group.userData.dimensions = {
    ...group.userData.dimensions,
    towerHeightMeters: builtTower.spec.overallHeight,
    stoneSpireApexMeters: builtTower.spec.spireStoneApexY,
  };

  // WSW aisle wall spans bays 0..8 (stops cleanly at NW projection edge v06 ≈ -33.73)
  const westWallLen = Math.abs(bayLinesZ[9] - zSouth); // ~33.79 m
  const westAisleOpenings = [];
  for (let i = 1; i <= 8; i++) {
    westAisleOpenings.push({
      centerZ: bayCentersZ[i],
      width: aisleWinW,
      sillY: aisleWinSillY,
      springY: aisleWinSpringY,
      apexY: aisleWinApexY,
    });
  }
  const westAisleWallGeo = trackGeo(
    createPiercedLongitudinalWallGeometry(westWallLen, SA03_DIMS.plinthH, SA03_DIMS.aisleEavesY, aisleT, westAisleOpenings),
  );
  const westAisleWall = makeMesh(westAisleWallGeo, kirkMats.ashlarStone, `${spec.id}_aisle_wall_west`, castShadows);
  westAisleWall.position.set(uWestOuter + aisleT * 0.5, 0, zSouth);
  westAisleGroup.add(westAisleWall);

  const westAislePlinthGeo = trackGeo(createBoxGeometryWorldUV(aisleT + 0.14, SA03_DIMS.plinthH, westWallLen + 0.12, 0.26));
  const westAislePlinth = makeMesh(westAislePlinthGeo, kirkMats.plinthStone, `${spec.id}_aisle_plinth_west`, false);
  westAislePlinth.position.set(uWestOuter + aisleT * 0.5, SA03_DIMS.plinthH * 0.5, -westWallLen * 0.5);
  westAisleGroup.add(westAislePlinth);

  // South WSW aisle end wall pierced with the recessed SA-05 church entrance doorway behind the octagonal porch
  const westSouthEndCenterU = uWestOuter + aisleW * 0.5;
  const westSouthEndW = aisleW + 0.08;
  const westSouthEndShape = new THREE.Shape();
  westSouthEndShape.moveTo(-westSouthEndW * 0.5, 0);
  westSouthEndShape.lineTo(westSouthEndW * 0.5, 0);
  westSouthEndShape.lineTo(westSouthEndW * 0.5, SA03_DIMS.aisleParapetTopY);
  westSouthEndShape.lineTo(-westSouthEndW * 0.5, SA03_DIMS.aisleParapetTopY);
  westSouthEndShape.closePath();
  addPointedArchHole(
    westSouthEndShape,
    ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceCenterU - westSouthEndCenterU,
    ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceWidth,
    ST_ANDREWS_PORCH_DEFAULT_SPEC.floorY,
    ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceSpringY,
    ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceApexY,
    8,
  );
  const westSouthEndGeo = trackGeo(
    new THREE.ExtrudeGeometry(westSouthEndShape, { depth: aisleT, bevelEnabled: false }),
  );
  westSouthEndGeo.translate(0, 0, -aisleT);
  applyBoxWorldUV(westSouthEndGeo, 0.24);
  const westSouthEnd = makeMesh(westSouthEndGeo, kirkMats.ashlarStone, `${spec.id}_aisle_end_west_south`, castShadows);
  westSouthEnd.position.set(westSouthEndCenterU, 0, zSouth);
  westAisleGroup.add(westSouthEnd);

  // SA-05: Full 3D octagonal entrance porch reconstructed directly over OSM edges 0..4 (v0..v5)
  let builtPorchLeaves: StAndrewsDoorLeafRig[] = [];
  if (axisFrame.southPorchEdges.length >= 5) {
    const rawPts: LocalPoint2D[] = [];
    for (const e of axisFrame.southPorchEdges) {
      if (rawPts.length === 0) rawPts.push(e.start);
      rawPts.push(e.end);
    }
    const porchVertsUV = rawPts.map((pt) => worldToFrameUV(pt, axisFrame));
    // Ensure deterministic ordering starting from the south-gable attachment vertex (highest u = v0)
    // and proceeding CCW around the SW porch exterior toward WSW aisle attachment vertex (v5).
    if (porchVertsUV[0].u < porchVertsUV[porchVertsUV.length - 1].u) {
      porchVertsUV.reverse();
    }
    const builtPorch = buildStAndrewsOctagonalPorch({
      exteriorVerticesUV: porchVertsUV,
      materials: kirkMats,
      castShadows,
      idPrefix: spec.id,
      specOverrides: { aisleWallT: aisleT },
    });
    geometries.push(...builtPorch.geometries);
    builtPorchLeaves = builtPorch.entranceDoorLeaves;
    kirkFrame.add(builtPorch.group);
  }

  // North ENE & WSW aisle end walls closing both opposite flank ends cleanly against the NNW gable
  const eastNorthEndGeo = trackGeo(createBoxGeometryWorldUV(aisleW + 0.08, SA03_DIMS.aisleParapetTopY, aisleT, 0.24));
  const eastNorthEnd = makeMesh(eastNorthEndGeo, kirkMats.ashlarStone, `${spec.id}_aisle_end_east_north`, castShadows);
  eastNorthEnd.position.set(uNaveEast + aisleW * 0.5, SA03_DIMS.aisleParapetTopY * 0.5, zNorth + aisleT * 0.5);
  eastAisleGroup.add(eastNorthEnd);

  const westNorthEnd = makeMesh(eastNorthEndGeo, kirkMats.ashlarStone, `${spec.id}_aisle_end_west_north`, castShadows);
  westNorthEnd.position.set(uWestOuter + aisleW * 0.5, SA03_DIMS.aisleParapetTopY * 0.5, zNorth + aisleT * 0.5);
  westAisleGroup.add(westNorthEnd);

  // Shared aisle window surrounds & recessed muted glazing (unique indexed names)
  const aisleSillGeo = trackGeo(createBoxGeometryWorldUV(0.28, 0.16, aisleWinW + 0.34, 0.3));
  const aisleGlassGeo = trackGeo(
    createPointedArchPanelGeometry(aisleWinW, aisleWinSillY + 0.02, aisleWinSpringY, aisleWinApexY - 0.02, 0.06, 6),
  );
  aisleGlassGeo.rotateY(Math.PI / 2);
  const aisleHoodGeo = trackGeo(
    createPointedHoodMouldGeometry(aisleWinW, aisleWinSpringY, aisleWinApexY, 0.16, 0.16, 6),
  );
  aisleHoodGeo.rotateY(Math.PI / 2);
  const aisleMullionGeo = trackGeo(createBoxGeometryWorldUV(0.14, aisleWinApexY - aisleWinSillY - 0.14, 0.12, 0.3));

  eastAisleOpenings.forEach((op, idx) => {
    const sill = makeMesh(aisleSillGeo, kirkMats.ashlarCarved, `${spec.id}_aisle_win_east_${idx + 1}_sill`, false);
    sill.position.set(uEastOuter + 0.04, aisleWinSillY - 0.06, op.centerZ);
    const glass = makeMesh(aisleGlassGeo, kirkMats.mutedGlazing, `${spec.id}_aisle_win_east_${idx + 1}_glass`, false);
    glass.position.set(uEastOuter - 0.34, 0, op.centerZ);
    const hood = makeMesh(aisleHoodGeo, kirkMats.ashlarCarved, `${spec.id}_aisle_win_east_${idx + 1}_hood`, false);
    hood.position.set(uEastOuter + 0.05, 0, op.centerZ);
    const mul = makeMesh(aisleMullionGeo, kirkMats.ashlarCarved, `${spec.id}_aisle_win_east_${idx + 1}_mullion`, false);
    mul.position.set(uEastOuter - 0.22, (aisleWinSillY + aisleWinApexY) * 0.5 - 0.05, op.centerZ);
    eastAisleGroup.add(sill, glass, hood, mul);
  });
  westAisleOpenings.forEach((op, idx) => {
    const sill = makeMesh(aisleSillGeo, kirkMats.ashlarCarved, `${spec.id}_aisle_win_west_${idx + 1}_sill`, false);
    sill.position.set(uWestOuter - 0.04, aisleWinSillY - 0.06, op.centerZ);
    const glass = makeMesh(aisleGlassGeo, kirkMats.mutedGlazing, `${spec.id}_aisle_win_west_${idx + 1}_glass`, false);
    glass.position.set(uWestOuter + 0.34, 0, op.centerZ);
    const hood = makeMesh(aisleHoodGeo, kirkMats.ashlarCarved, `${spec.id}_aisle_win_west_${idx + 1}_hood`, false);
    hood.position.set(uWestOuter - 0.05, 0, op.centerZ);
    const mul = makeMesh(aisleMullionGeo, kirkMats.ashlarCarved, `${spec.id}_aisle_win_west_${idx + 1}_mullion`, false);
    mul.position.set(uWestOuter + 0.22, (aisleWinSillY + aisleWinApexY) * 0.5 - 0.05, op.centerZ);
    westAisleGroup.add(sill, glass, hood, mul);
  });

  // Gothic X-lattice / diamond carved stone frieze band between aisle eaves & parapet coping
  // (clearly visible on BOTH historic 1868 & contemporary ENE side-elevation photographs)
  const friezeBarGeo = trackGeo(createBoxGeometryWorldUV(0.11, 0.44, 0.075, 0.4));
  const friezePostGeo = trackGeo(createBoxGeometryWorldUV(0.12, 0.42, 0.09, 0.4));
  const eastBayPairs = 9 * 4;
  const eastFriezeInst = new THREE.InstancedMesh(friezeBarGeo, kirkMats.ashlarCarved, eastBayPairs * 2);
  eastFriezeInst.name = `${spec.id}_aisle_frieze_east`;
  const dummy = new THREE.Object3D();
  let fIdx = 0;
  for (let i = 0; i < eastBayPairs; i++) {
    const tz = towerBayZ - ((i + 0.5) / eastBayPairs) * mainFlankLen;
    for (const ang of [-0.72, 0.72] as const) {
      dummy.position.set(uEastOuter + 0.05, SA03_DIMS.aisleEavesY + 0.28, tz);
      dummy.rotation.set(ang, 0, 0);
      dummy.updateMatrix();
      eastFriezeInst.setMatrixAt(fIdx++, dummy.matrix);
    }
  }
  eastFriezeInst.instanceMatrix.needsUpdate = true;
  eastFriezeInst.computeBoundingSphere();

  const eastPosts = new THREE.InstancedMesh(friezePostGeo, kirkMats.ashlarCarved, eastBayPairs + 1);
  eastPosts.name = `${spec.id}_aisle_frieze_posts_east`;
  for (let i = 0; i <= eastBayPairs; i++) {
    const tz = towerBayZ - (i / eastBayPairs) * mainFlankLen;
    dummy.position.set(uEastOuter + 0.055, SA03_DIMS.aisleEavesY + 0.28, tz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    eastPosts.setMatrixAt(i, dummy.matrix);
  }
  eastPosts.instanceMatrix.needsUpdate = true;
  eastPosts.computeBoundingSphere();
  eastAisleGroup.add(eastFriezeInst, eastPosts);

  const westBayPairs = 9 * 4;
  const westFriezeInst = new THREE.InstancedMesh(friezeBarGeo, kirkMats.ashlarCarved, westBayPairs * 2);
  westFriezeInst.name = `${spec.id}_aisle_frieze_west`;
  fIdx = 0;
  for (let i = 0; i < westBayPairs; i++) {
    const tz = -((i + 0.5) / westBayPairs) * westWallLen;
    for (const ang of [-0.72, 0.72] as const) {
      dummy.position.set(uWestOuter - 0.05, SA03_DIMS.aisleEavesY + 0.28, tz);
      dummy.rotation.set(ang, 0, 0);
      dummy.updateMatrix();
      westFriezeInst.setMatrixAt(fIdx++, dummy.matrix);
    }
  }
  westFriezeInst.instanceMatrix.needsUpdate = true;
  westFriezeInst.computeBoundingSphere();

  const westPosts = new THREE.InstancedMesh(friezePostGeo, kirkMats.ashlarCarved, westBayPairs + 1);
  westPosts.name = `${spec.id}_aisle_frieze_posts_west`;
  for (let i = 0; i <= westBayPairs; i++) {
    const tz = -(i / westBayPairs) * westWallLen;
    dummy.position.set(uWestOuter - 0.055, SA03_DIMS.aisleEavesY + 0.28, tz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    westPosts.setMatrixAt(i, dummy.matrix);
  }
  westPosts.instanceMatrix.needsUpdate = true;
  westPosts.computeBoundingSphere();
  westAisleGroup.add(westFriezeInst, westPosts);

  // Aisle eaves cornice + pierced-look dark recessed frieze backing + coping cap
  const aisleParapetH = SA03_DIMS.aisleParapetTopY - SA03_DIMS.aisleEavesY;
  const eastCorniceGeo = trackGeo(createBoxGeometryWorldUV(0.92, 0.22, mainFlankLen + 0.2, 0.28));
  const eastCornice = makeMesh(eastCorniceGeo, kirkMats.ashlarCarved, `${spec.id}_aisle_cornice_east`, false);
  eastCornice.position.set(uEastOuter - aisleT * 0.5 + 0.14, SA03_DIMS.aisleEavesY, towerBayZ - mainFlankLen * 0.5);
  const eastParapetTop = makeMesh(trackGeo(createBoxGeometryWorldUV(0.48, 0.16, mainFlankLen + 0.16, 0.28)), kirkMats.ashlarCarved, `${spec.id}_aisle_parapet_cap_east`, false);
  eastParapetTop.position.set(uEastOuter - 0.12, SA03_DIMS.aisleParapetTopY - 0.08, towerBayZ - mainFlankLen * 0.5);
  const eastParapetBody = makeMesh(trackGeo(createBoxGeometryWorldUV(0.28, aisleParapetH - 0.14, mainFlankLen, 0.28)), kirkMats.interiorShadow, `${spec.id}_aisle_parapet_east`, false);
  eastParapetBody.position.set(uEastOuter - 0.18, SA03_DIMS.aisleEavesY + aisleParapetH * 0.5 - 0.01, towerBayZ - mainFlankLen * 0.5);
  eastAisleGroup.add(eastCornice, eastParapetTop, eastParapetBody);

  const westCorniceGeo = trackGeo(createBoxGeometryWorldUV(0.92, 0.22, westWallLen + 0.2, 0.28));
  const westCornice = makeMesh(westCorniceGeo, kirkMats.ashlarCarved, `${spec.id}_aisle_cornice_west`, false);
  westCornice.position.set(uWestOuter + aisleT * 0.5 - 0.14, SA03_DIMS.aisleEavesY, -westWallLen * 0.5);
  const westParapetTop = makeMesh(trackGeo(createBoxGeometryWorldUV(0.48, 0.16, westWallLen + 0.16, 0.28)), kirkMats.ashlarCarved, `${spec.id}_aisle_parapet_cap_west`, false);
  westParapetTop.position.set(uWestOuter + 0.12, SA03_DIMS.aisleParapetTopY - 0.08, -westWallLen * 0.5);
  const westParapetBody = makeMesh(trackGeo(createBoxGeometryWorldUV(0.28, aisleParapetH - 0.14, westWallLen, 0.28)), kirkMats.interiorShadow, `${spec.id}_aisle_parapet_west`, false);
  westParapetBody.position.set(uWestOuter + 0.18, SA03_DIMS.aisleEavesY + aisleParapetH * 0.5 - 0.01, -westWallLen * 0.5);
  westAisleGroup.add(westCornice, westParapetTop, westParapetBody);

  // Sloped lean-to terracotta aisle roofs + metal flashing against clerestory wall
  const aisleRoofRise = SA03_DIMS.aisleRoofTopAgainstNaveY - SA03_DIMS.aisleEavesY; // ~3.03 m
  const eastAisleRoofGeo = trackGeo(
    createPitchedRoofSlabGeometry(mainFlankLen - 0.08, aisleW - 0.1, aisleRoofRise, 0.22, 1, 2.5),
  );
  const eastAisleRoof = makeMesh(eastAisleRoofGeo, kirkMats.terracottaRoof, `${spec.id}_aisle_roof_east`, castShadows);
  eastAisleRoof.position.set(uNaveEast, SA03_DIMS.aisleRoofTopAgainstNaveY, towerBayZ - mainFlankLen * 0.5);
  eastAisleGroup.add(eastAisleRoof);

  const westAisleRoofGeo = trackGeo(
    createPitchedRoofSlabGeometry(spanZ - 0.08, aisleW - 0.1, aisleRoofRise, 0.22, -1, 2.5),
  );
  const westAisleRoof = makeMesh(westAisleRoofGeo, kirkMats.terracottaRoof, `${spec.id}_aisle_roof_west`, castShadows);
  westAisleRoof.position.set(uNaveWest, SA03_DIMS.aisleRoofTopAgainstNaveY, zNorth * 0.5);
  westAisleGroup.add(westAisleRoof);

  // Weathered zinc flashing strips where aisle lean-to roofs tuck into clerestory walls
  const eastFlashGeo = trackGeo(createBoxGeometryWorldUV(0.14, 0.22, mainFlankLen, 0.5));
  const eastFlash = makeMesh(eastFlashGeo, kirkMats.metalFlashings, `${spec.id}_aisle_flashing_east`, false);
  eastFlash.position.set(uNaveEast + 0.06, SA03_DIMS.aisleRoofTopAgainstNaveY + 0.04, towerBayZ - mainFlankLen * 0.5);
  const westFlashGeo = trackGeo(createBoxGeometryWorldUV(0.14, 0.22, spanZ, 0.5));
  const westFlash = makeMesh(westFlashGeo, kirkMats.metalFlashings, `${spec.id}_aisle_flashing_west`, false);
  westFlash.position.set(uNaveWest - 0.06, SA03_DIMS.aisleRoofTopAgainstNaveY + 0.04, zNorth * 0.5);
  eastAisleGroup.add(eastFlash);
  westAisleGroup.add(westFlash);

  // 6. External stepped masonry piers + solid sloped raking spur buttresses (observed in both side photos!)
  const buttressGroup = new THREE.Group();
  buttressGroup.name = `${spec.id}_buttresses`;
  kirkFrame.add(buttressGroup);

  const rakingButtressGeo = trackGeo(createRakingButtressGeometry(aisleW, 0.78));
  const buttressCapSlopeGeo = trackGeo(
    createSlopedBeamGeometry(-0.08, 10.68, aisleW + 0.88, 5.58, 0.24, 0.94),
  );
  const pierStepCapGeo = trackGeo(createBoxGeometryWorldUV(1.22, 0.16, 0.92, 0.3));
  const buttressPlinthGeo = trackGeo(createBoxGeometryWorldUV(1.16, SA03_DIMS.plinthH, 0.92, 0.26));

  // ENE flank: 10 buttresses on bay lines 1..10 (matching archival photo behind tower!)
  for (let i = 1; i < bayLinesZ.length; i++) {
    const bz = bayLinesZ[i];
    const bMesh = makeMesh(rakingButtressGeo, kirkMats.ashlarStone, `${spec.id}_buttress_east_${i}`, castShadows);
    bMesh.position.set(uNaveEast, 0, bz);
    const bCap = makeMesh(buttressCapSlopeGeo, kirkMats.ashlarCarved, `${spec.id}_buttress_cap_east_${i}`, false);
    bCap.position.set(uNaveEast, 0, bz);
    const bStep = makeMesh(pierStepCapGeo, kirkMats.ashlarCarved, `${spec.id}_buttress_step_east_${i}`, false);
    bStep.position.set(uEastOuter + 0.52, 3.24, bz);
    const bPlinth = makeMesh(buttressPlinthGeo, kirkMats.plinthStone, `${spec.id}_buttress_plinth_east_${i}`, false);
    bPlinth.position.set(uEastOuter + 0.44, SA03_DIMS.plinthH * 0.5, bz);
    buttressGroup.add(bMesh, bCap, bStep, bPlinth);
  }

  // WSW flank: 9 buttresses on bay lines 1..9 (avoiding reserved octagonal porch at bay 0 & NW projection at bay 9)
  for (let i = 1; i <= 9; i++) {
    const bz = bayLinesZ[i];
    const bMesh = makeMesh(rakingButtressGeo, kirkMats.ashlarStone, `${spec.id}_buttress_west_${i}`, castShadows);
    bMesh.position.set(uNaveWest, 0, bz);
    bMesh.rotation.y = Math.PI;
    const bCap = makeMesh(buttressCapSlopeGeo, kirkMats.ashlarCarved, `${spec.id}_buttress_cap_west_${i}`, false);
    bCap.position.set(uNaveWest, 0, bz);
    bCap.rotation.y = Math.PI;
    const bStep = makeMesh(pierStepCapGeo, kirkMats.ashlarCarved, `${spec.id}_buttress_step_west_${i}`, false);
    bStep.position.set(uWestOuter - 0.52, 3.24, bz);
    const bPlinth = makeMesh(buttressPlinthGeo, kirkMats.plinthStone, `${spec.id}_buttress_plinth_west_${i}`, false);
    bPlinth.position.set(uWestOuter - 0.44, SA03_DIMS.plinthH * 0.5, bz);
    buttressGroup.add(bMesh, bCap, bStep, bPlinth);
  }

  // 7. South (SSE) principal gable with pierced 18-ft (5.49 m) rose window structural opening (tracery in SA-06)
  const gableGroupSouth = new THREE.Group();
  gableGroupSouth.name = `${spec.id}_south_gable`;
  kirkFrame.add(gableGroupSouth);

  const gableShapeSouth = new THREE.Shape();
  gableShapeSouth.moveTo(-naveHalfW, 0);
  gableShapeSouth.lineTo(naveHalfW, 0);
  gableShapeSouth.lineTo(naveHalfW, naveEavesY);
  gableShapeSouth.lineTo(0, ridgeY);
  gableShapeSouth.lineTo(-naveHalfW, naveEavesY);
  gableShapeSouth.closePath();

  const roseRadius = SA03_DIMS.roseWindowDiameter * 0.5; // 2.745 m (18 ft OD/ID)
  const roseHole = new THREE.Path();
  roseHole.absarc(0, SA03_DIMS.roseWindowCenterY, roseRadius, 0, Math.PI * 2, true);
  gableShapeSouth.holes.push(roseHole);

  addPointedArchHole(gableShapeSouth, 0, 1.36, 12.15, 13.72, 14.46, 10);

  const southGableGeo = trackGeo(
    new THREE.ExtrudeGeometry(gableShapeSouth, { depth: naveT, bevelEnabled: false, curveSegments: 32 }),
  );
  southGableGeo.translate(0, 0, -naveT);
  applyBoxWorldUV(southGableGeo, 0.24);
  const southGableMesh = makeMesh(southGableGeo, kirkMats.ashlarStone, `${spec.id}_south_gable_wall`, castShadows);
  southGableMesh.position.set(uCenter, 0, zSouth);
  gableGroupSouth.add(southGableMesh);

  // SA-04: Dedicated 18-ft (5.49 m) carved stone southern rose window seated inside pierced SSE opening
  const builtRose = buildStAndrewsRoseWindow(kirkMats, castShadows, spec.id, {
    openingDiameter: SA03_DIMS.roseWindowDiameter,
    wallThickness: naveT,
  });
  builtRose.group.position.set(uCenter, SA03_DIMS.roseWindowCenterY, zSouth);
  geometries.push(...builtRose.geometries);
  gableGroupSouth.add(builtRose.group);

  // SA-07: Photo-verified 3-light louvered trefoil gable vent above SSE rose window
  const builtSouthVent = buildStAndrewsGableVent(kirkMats, castShadows, spec.id, {
    side: 'south',
    width: 1.36,
    sillY: 12.15,
    springY: 13.72,
    apexY: 14.46,
    wallThickness: naveT,
  });
  builtSouthVent.group.position.set(uCenter, 0, zSouth);
  geometries.push(...builtSouthVent.geometries);
  gableGroupSouth.add(builtSouthVent.group);

  // South gable sloped stone verge copings + apex finial base block (NO hallucinated gable bellcote!)
  const gableCopingLen = Math.hypot(naveHalfW + 0.36, ridgeY - naveEavesY + 0.38);
  const gableSlopeAngle = Math.atan2(ridgeY - naveEavesY, naveHalfW);
  const gableCopingGeo = trackGeo(createBoxGeometryWorldUV(gableCopingLen, 0.34, naveT + 0.44, 0.28));
  const gableApexGeo = trackGeo(createBoxGeometryWorldUV(0.68, 0.56, 0.68, 0.3));
  const gableFinialStemGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.20, 0.58, 6));

  for (const sSign of [-1, 1] as const) {
    const coping = makeMesh(gableCopingGeo, kirkMats.ashlarCarved, `${spec.id}_south_gable_coping_${sSign > 0 ? 'e' : 'w'}`, false);
    coping.position.set(uCenter + sSign * (naveHalfW * 0.5 + 0.06), (naveEavesY + ridgeY) * 0.5 + 0.14, zSouth - naveT * 0.5 + 0.06);
    coping.rotation.z = -sSign * gableSlopeAngle;
    gableGroupSouth.add(coping);
  }
  const southApexBlock = makeMesh(gableApexGeo, kirkMats.ashlarCarved, `${spec.id}_south_gable_apex_block`, false);
  southApexBlock.position.set(uCenter, ridgeY + 0.28, zSouth - naveT * 0.5 + 0.06);
  const southApexFinial = makeMesh(gableFinialStemGeo, kirkMats.ashlarCarved, `${spec.id}_south_gable_apex_finial`, false);
  southApexFinial.position.set(uCenter, ridgeY + 0.78, zSouth - naveT * 0.5 + 0.06);
  gableGroupSouth.add(southApexBlock, southApexFinial);

  // 8. North (NNW) opposite gable with pierced 5-light window (SA-07) & 3-light gable vent
  const gableGroupNorth = new THREE.Group();
  gableGroupNorth.name = `${spec.id}_north_gable`;
  kirkFrame.add(gableGroupNorth);

  const gableShapeNorth = new THREE.Shape();
  gableShapeNorth.moveTo(-naveHalfW, 0);
  gableShapeNorth.lineTo(naveHalfW, 0);
  gableShapeNorth.lineTo(naveHalfW, naveEavesY);
  gableShapeNorth.lineTo(0, ridgeY);
  gableShapeNorth.lineTo(-naveHalfW, naveEavesY);
  gableShapeNorth.closePath();

  addPointedArchHole(
    gableShapeNorth,
    0,
    SA03_DIMS.northWindowW,
    SA03_DIMS.northWindowSillY,
    SA03_DIMS.northWindowSpringY,
    SA03_DIMS.northWindowApexY,
    16,
  );
  addPointedArchHole(gableShapeNorth, 0, 1.36, 12.15, 13.72, 14.46, 10);

  const northGableGeo = trackGeo(
    new THREE.ExtrudeGeometry(gableShapeNorth, { depth: naveT, bevelEnabled: false, curveSegments: 24 }),
  );
  applyBoxWorldUV(northGableGeo, 0.24);
  const northGableMesh = makeMesh(northGableGeo, kirkMats.ashlarStone, `${spec.id}_north_gable_wall`, castShadows);
  northGableMesh.position.set(uCenter, 0, zNorth);
  gableGroupNorth.add(northGableMesh);

  // SA-07: Dedicated 5-light geometrically traced NNW Gothic window seated inside pierced opening
  const builtNorthWin = buildStAndrewsNorthWindow(kirkMats, castShadows, spec.id, {
    openingWidth: SA03_DIMS.northWindowW,
    sillY: SA03_DIMS.northWindowSillY,
    springY: SA03_DIMS.northWindowSpringY,
    apexY: SA03_DIMS.northWindowApexY,
    wallThickness: naveT,
  });
  builtNorthWin.group.position.set(uCenter, 0, zNorth);
  geometries.push(...builtNorthWin.geometries);
  gableGroupNorth.add(builtNorthWin.group);

  // SA-07: Photo-verified 3-light louvered trefoil gable vent above NNW 5-light window
  const builtNorthVent = buildStAndrewsGableVent(kirkMats, castShadows, spec.id, {
    side: 'north',
    width: 1.36,
    sillY: 12.15,
    springY: 13.72,
    apexY: 14.46,
    wallThickness: naveT,
  });
  builtNorthVent.group.position.set(uCenter, 0, zNorth);
  geometries.push(...builtNorthVent.geometries);
  gableGroupNorth.add(builtNorthVent.group);

  // North gable sloped stone verge copings + apex finial
  for (const sSign of [-1, 1] as const) {
    const coping = makeMesh(gableCopingGeo, kirkMats.ashlarCarved, `${spec.id}_north_gable_coping_${sSign > 0 ? 'e' : 'w'}`, false);
    coping.position.set(uCenter + sSign * (naveHalfW * 0.5 + 0.06), (naveEavesY + ridgeY) * 0.5 + 0.14, zNorth + naveT * 0.5 - 0.06);
    coping.rotation.z = -sSign * gableSlopeAngle;
    gableGroupNorth.add(coping);
  }
  const northApexBlock = makeMesh(gableApexGeo, kirkMats.ashlarCarved, `${spec.id}_north_gable_apex_block`, false);
  northApexBlock.position.set(uCenter, ridgeY + 0.28, zNorth + naveT * 0.5 - 0.06);
  const northApexFinial = makeMesh(gableFinialStemGeo, kirkMats.ashlarCarved, `${spec.id}_north_gable_apex_finial`, false);
  northApexFinial.position.set(uCenter, ridgeY + 0.78, zNorth + naveT * 0.5 - 0.06);
  gableGroupNorth.add(northApexBlock, northApexFinial);

  // 9. Monumental 3D pitched terracotta main roof (two thick sloped planes + ridge cap + gutters + soffit)
  const roofGroup = new THREE.Group();
  roofGroup.name = `${spec.id}_roof`;
  kirkFrame.add(roofGroup);

  const roofOverhangX = 0.42;
  const roofHalfSpan = naveHalfW + roofOverhangX; // 6.02 m
  const roofRise = (ridgeY - naveEavesY) * (roofHalfSpan / naveHalfW);
  const roofLenZ = spanZ - 0.16; // meets inside protruding stone gable verge copings

  const eastRoofGeo = trackGeo(createPitchedRoofSlabGeometry(roofLenZ, roofHalfSpan, roofRise, 0.26, 1, 2.7));
  const westRoofGeo = trackGeo(createPitchedRoofSlabGeometry(roofLenZ, roofHalfSpan, roofRise, 0.26, -1, 2.7));
  const eastRoofSlope = makeMesh(eastRoofGeo, kirkMats.terracottaRoof, `${spec.id}_roof_slope_east`, castShadows);
  eastRoofSlope.position.set(uCenter, ridgeY, zNorth * 0.5);
  const westRoofSlope = makeMesh(westRoofGeo, kirkMats.terracottaRoof, `${spec.id}_roof_slope_west`, castShadows);
  westRoofSlope.position.set(uCenter, ridgeY, zNorth * 0.5);
  roofGroup.add(eastRoofSlope, westRoofSlope);

  // SA-09: Flat eaves-level blocking soffit removed so the open pitched dark timber roof
  // and high 3-light gable vents (12.15..14.46 m) rise unobstructed to the 17.07 m ridge.

  // Continuous terracotta half-round ridge cap along exact 56-ft (17.07 m) ridge
  const ridgeCapGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.24, roofLenZ + 0.12, 10));
  ridgeCapGeo.rotateX(Math.PI / 2);
  const ridgeCap = makeMesh(ridgeCapGeo, kirkMats.terracottaRoof, `${spec.id}_roof_ridge_cap`, false);
  ridgeCap.position.set(uCenter, ridgeY + 0.10, zNorth * 0.5);
  roofGroup.add(ridgeCap);

  // Weathered zinc eaves gutters along both main roof eaves edges
  const eaveDropY = ridgeY - roofRise - 0.12;
  const gutterGeo = trackGeo(createBoxGeometryWorldUV(0.22, 0.18, roofLenZ, 0.4));
  const eastGutter = makeMesh(gutterGeo, kirkMats.metalFlashings, `${spec.id}_roof_gutter_east`, false);
  eastGutter.position.set(uCenter + roofHalfSpan - 0.05, eaveDropY, zNorth * 0.5);
  const westGutter = makeMesh(gutterGeo, kirkMats.metalFlashings, `${spec.id}_roof_gutter_west`, false);
  westGutter.position.set(uCenter - roofHalfSpan + 0.05, eaveDropY, zNorth * 0.5);
  roofGroup.add(eastGutter, westGutter);

  // 10. Articulated low NW polygonal wing (OSM edges 6..12; role UNVERIFIED — avoids 13 m blank silo!)
  if (axisFrame.northProjectionEdges.length >= 3 && axisFrame.northProjectionCenter) {
    const nwRing: LocalPoint2D[] = [];
    for (const e of axisFrame.northProjectionEdges) {
      if (nwRing.length === 0) nwRing.push(e.start);
      nwRing.push(e.end);
    }
    const nwGroup = new THREE.Group();
    nwGroup.name = `${spec.id}_nw_projection`;
    nwGroup.userData = { roleStatus: 'UNVERIFIED', note: 'Low aisle-height articulation matching OSM edges 6..12' };
    group.add(nwGroup);

    const nwPlinthGeo = createExtrudedFootprintGeometry(nwRing, SA03_DIMS.plinthH, { baseY: 0, uvScale: 0.24 });
    if (nwPlinthGeo) {
      nwGroup.add(makeMesh(trackGeo(nwPlinthGeo), kirkMats.plinthStone, `${spec.id}_nw_projection_plinth`, false));
    }
    const nwWallGeo = createExtrudedFootprintGeometry(nwRing, SA03_DIMS.nwProjectionH - SA03_DIMS.plinthH, {
      baseY: SA03_DIMS.plinthH,
      uvScale: 0.24,
    });
    if (nwWallGeo) {
      nwGroup.add(makeMesh(trackGeo(nwWallGeo), kirkMats.ashlarStone, `${spec.id}_nw_projection_wall`, castShadows));
    }
    const nwCorniceGeo = createExtrudedFootprintGeometry(nwRing, 0.26, {
      baseY: SA03_DIMS.nwProjectionH - 0.1,
      uvScale: 0.28,
    });
    if (nwCorniceGeo) {
      nwGroup.add(makeMesh(trackGeo(nwCorniceGeo), kirkMats.ashlarCarved, `${spec.id}_nw_projection_cornice`, false));
    }
    // Exact polygonal faceted hipped roof fitted tightly to nwRing (eliminates oversized circular cone intruding into nave!)
    const nwCenter = averagePoint(nwRing) ?? axisFrame.northProjectionCenter;
    const roofEavePts = nwRing.map((p) => {
      const dx = p.x - nwCenter.x;
      const dz = p.z - nwCenter.z;
      const d = Math.hypot(dx, dz) || 1;
      const overhang = 0.24;
      return { x: p.x + (dx / d) * overhang, z: p.z + (dz / d) * overhang };
    });
    const roofSigned = polygonSignedAreaXZ(roofEavePts);
    const eaveRing = roofSigned < 0 ? [...roofEavePts].reverse() : roofEavePts;
    const roofBaseY = SA03_DIMS.nwProjectionH + 0.08;
    const roofPeakY = SA03_DIMS.nwProjectionRoofPeakY;
    const roofPos: number[] = [];
    const roofUV: number[] = [];
    const roofUvScale = 0.36;
    const apex: [number, number, number] = [nwCenter.x, roofPeakY, nwCenter.z];
    for (let ri = 0; ri < eaveRing.length; ri++) {
      const a = eaveRing[ri];
      const bPt = eaveRing[(ri + 1) % eaveRing.length];
      const edgeLen = Math.hypot(bPt.x - a.x, bPt.z - a.z);
      const midX = (a.x + bPt.x) * 0.5;
      const midZ = (a.z + bPt.z) * 0.5;
      const slopeLen = Math.hypot(nwCenter.x - midX, roofPeakY - roofBaseY, nwCenter.z - midZ);
      // Sloped outer facet (outward/upward normal in right-handed Three.js space)
      roofPos.push(a.x, roofBaseY, a.z, apex[0], apex[1], apex[2], bPt.x, roofBaseY, bPt.z);
      roofUV.push(0, 0, edgeLen * 0.5 * roofUvScale, slopeLen * roofUvScale, edgeLen * roofUvScale, 0);
      // Underside closing soffit triangle (downward normal)
      roofPos.push(a.x, roofBaseY, a.z, bPt.x, roofBaseY, bPt.z, nwCenter.x, roofBaseY, nwCenter.z);
      roofUV.push(a.x * roofUvScale, a.z * roofUvScale, bPt.x * roofUvScale, bPt.z * roofUvScale, nwCenter.x * roofUvScale, nwCenter.z * roofUvScale);
    }
    const nwRoofGeo = trackGeo(new THREE.BufferGeometry());
    nwRoofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
    nwRoofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roofUV, 2));
    nwRoofGeo.computeVertexNormals();
    nwRoofGeo.computeBoundingBox();
    nwRoofGeo.computeBoundingSphere();
    const nwRoof = makeMesh(nwRoofGeo, kirkMats.terracottaRoof, `${spec.id}_nw_projection_roof`, castShadows);
    nwGroup.add(nwRoof);
    const nwFinialGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.16, 0.34, 8));
    const nwFinial = makeMesh(nwFinialGeo, kirkMats.ashlarCarved, `${spec.id}_nw_projection_roof_cap`, false);
    nwFinial.position.set(nwCenter.x, roofPeakY + 0.08, nwCenter.z);
    nwGroup.add(nwFinial);
  }

  // 11. SA-09: Historically grounded interior reconstruction (open timber hammerbeam roof,
  // semicircular arcade archivolts, veined marble floor, burgundy runner, sanctuary reredos,
  // communion rail & table, WSW pipe organ, ENE octagonal pulpit, pews, window reveals, daylight).
  const builtInterior = buildStAndrewsInterior({
    materials: kirkMats,
    castShadows,
    idPrefix: spec.id,
    spanZ,
    uCenter,
    uWestOuter,
    uEastOuter,
    uNaveWest,
    uNaveEast,
    naveOuterW: SA03_DIMS.naveOuterW,
    naveT,
    aisleT,
    aisleW,
    interiorFloorY: SA03_DIMS.interiorFloorY,
    aisleEavesY: SA03_DIMS.aisleEavesY,
    aisleRoofTopAgainstNaveY: SA03_DIMS.aisleRoofTopAgainstNaveY,
    arcadePierTopY: SA03_DIMS.arcadePierTopY,
    clerestoryBaseY: SA03_DIMS.clerestoryBaseY,
    clerestorySillY: SA03_DIMS.clerestorySillY,
    clerestorySpringY: SA03_DIMS.clerestorySpringY,
    clerestoryApexY: SA03_DIMS.clerestoryApexY,
    naveEavesY,
    ridgeY,
    towerBayDepth: SA03_DIMS.towerBayDepth,
    mainFlankBayCount: SA03_DIMS.mainFlankBayCount,
    bayLinesZ,
    bayCentersZ,
    aisleWinW,
    aisleWinSillY,
    aisleWinSpringY,
    aisleWinApexY,
    roseWindowDiameter: SA03_DIMS.roseWindowDiameter,
    roseWindowCenterY: SA03_DIMS.roseWindowCenterY,
    northWindowW: SA03_DIMS.northWindowW,
    northWindowSillY: SA03_DIMS.northWindowSillY,
    northWindowSpringY: SA03_DIMS.northWindowSpringY,
    northWindowApexY: SA03_DIMS.northWindowApexY,
    entranceCenterU: ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceCenterU,
    entranceWidth: ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceWidth,
    entranceSpringY: ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceSpringY,
    entranceApexY: ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceApexY,
  });
  geometries.push(...builtInterior.geometries);
  kirkFrame.add(builtInterior.group);

  const stAndrewsFrame = resolveStAndrewsKirkFrame(b);
  const interactiveRig = stAndrewsFrame
    ? buildStAndrewsInteriorProps({
        kirkFrame,
        frame: stAndrewsFrame,
        materials: kirkMats,
        castShadows,
        geometries,
        extraMaterials,
        entranceDoorLeaves: builtPorchLeaves,
        towerDoorLeaves: builtTower.towerDoorLeaves,
        bellPivot: builtTower.bellPivot,
      })
    : null;

  const sa10CameraPresets = buildStAndrewsIntegrationCameraPresets({
    uCenter,
    spanZ,
    interiorFloorY: SA03_DIMS.interiorFloorY,
    entranceCenterU: ST_ANDREWS_PORCH_DEFAULT_SPEC.entranceCenterU,
  });

  group.userData.interiorCameraPresets = builtInterior.cameraPresets;
  group.userData.sa10CameraPresets = sa10CameraPresets;

  return {
    group,
    geometries,
    extraMaterials,
    materials: kirkMats,
    axisFrame,
    anchors,
    interiorCameraPresets: builtInterior.cameraPresets,
    sa10CameraPresets,
    interactiveRig,
    dispose,
  };
}
