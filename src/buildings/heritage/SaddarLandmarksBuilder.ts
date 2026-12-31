import * as THREE from 'three';
import type {
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedLandUse,
  ProcessedMapDataset,
} from '../../map/geospatialTypes';
import {
  HERO_LANDMARK_BUILDING_IDS,
  HERO_LANDMARK_LANDUSE_IDS,
} from './heroLandmarkRegistry';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
  createForkedNeemTrunkGeometry,
  createOrganicNeemCanopyGeometry,
  createPointedArchArcadeWallGeometry,
} from './polygonGeometry';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import {
  buildChristTheKingMonument,
  buildStPatricksCathedral,
  buildStPatricksCompound,
  buildStPatricksNightLightAnchors,
  type ChristTheKingInteractiveRig,
  type StPatricksCompoundInteractiveRig,
} from './StPatricksCathedralBuilder';
import type { StPatricksPortalDoorsInteractiveRig } from './StPatricksPortalDoorsBuilder';
import {
  buildStPatricksParishBuildings,
  ST_PATRICKS_PARISH_BUILDING_IDS,
} from './StPatricksParishBuildingsBuilder';
import type { StPatricksParishInteractiveRig } from './StPatricksParishPropsBuilder';
import { buildStAndrewsKirk } from './StAndrewsKirkBuilder';
import {
  extractStAndrewsPrecinctEdges,
  resolveStAndrewsCompoundGates,
  resolveStAndrewsKirkFrame,
  stAndrewsLocalToWorld,
} from './stAndrewsColliders';
import {
  buildStAndrewsCompoundProps,
  type StAndrewsCompoundInteractiveRig,
  type StAndrewsInteriorInteractiveRig,
} from './StAndrewsPropsBuilder';
import { buildJahangirParkSite } from './JahangirParkBuilder';
import type { JahangirParkInteractiveRig } from './JahangirParkInteractiveRig';
import { buildJahangirAviary } from './JahangirAviaryBuilder';
import { buildRainbowCentreSite } from './RainbowCentreBuilder';
import { buildGadhiallyBuildingSite } from './GadhiallyBuildingBuilder';
import type { GadhiallyInteractiveRig } from './GadhiallyInteriorBuilder';
import type { RainbowInteractiveRig } from './RainbowInteriorBuilder';
import { buildEmpressViewSite } from './EmpressViewBuilder';
import type { EmpressViewInteractiveRig } from './EmpressViewInteriorBuilder';
import { buildNoorBhoyBuildingSite } from './NoorBhoyBuildingBuilder';
import type { NoorBhoyInteractiveRig } from './NoorBhoyInteriorBuilder';
import { buildKdaBuildingSite } from './KdaBuildingBuilder';
import type { KdaInteractiveRig } from './KdaInteriorBuilder';
import { buildStateLifeBuildingSite } from './StateLifeBuildingBuilder';
import type { StateLifeInteractiveRig } from './StateLifeInteriorBuilder';
import { buildParsiFireTempleSite } from './ParsiFireTempleBuilder';

export interface SaddarLandmarksBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials?: THREE.Material[];
  extraTextures?: THREE.Texture[];
  animators?: Array<(elapsedSeconds: number, nightFactor?: number) => void>;
  nightFactorCallbacks?: Array<(nightFactor: number) => void>;
  landmarkIds: string[];
  handledBuildingOsmIds: Set<string>;
  handledLandUseOsmIds: Set<string>;
  worldNightLightAnchors: NightLightAnchor[];
  stPatricksCompoundRig?: StPatricksCompoundInteractiveRig;
  christTheKingRig?: ChristTheKingInteractiveRig;
  stPatricksCathedralRig?: StPatricksPortalDoorsInteractiveRig;
  stPatricksParishRig?: StPatricksParishInteractiveRig;
  stAndrewsCompoundRig?: StAndrewsCompoundInteractiveRig;
  stAndrewsKirkRig?: StAndrewsInteriorInteractiveRig;
  gadhiallyRig?: GadhiallyInteractiveRig;
  rainbowRig?: RainbowInteractiveRig;
  empressViewRig?: EmpressViewInteractiveRig;
  noorBhoyRig?: NoorBhoyInteractiveRig;
  kdaRig?: KdaInteractiveRig;
  stateLifeRig?: StateLifeInteractiveRig;
  jahangirParkRig?: JahangirParkInteractiveRig;
}

const HERO_LANDMARK_OSM_IDS = new Set<string>([
  ...HERO_LANDMARK_BUILDING_IDS,
  ...HERO_LANDMARK_LANDUSE_IDS,
]);

function polygonSignedAreaXZ(ring: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

function pointInPolygonXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): boolean {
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

interface PolygonEdgeInfo {
  midX: number;
  midZ: number;
  len: number;
  yaw: number;
  outX: number;
  outZ: number;
}

function extractPolygonEdges(ring: LocalPoint2D[], minLen: number = 3.6): PolygonEdgeInfo[] {
  const clean = cleanOpenRing(ring);
  if (clean.length < 3) return [];
  const area = polygonSignedAreaXZ(clean);
  const sign = area >= 0 ? 1 : -1;
  const edges: PolygonEdgeInfo[] = [];

  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < minLen) continue;
    const tx = dx / len;
    const tz = dz / len;
    const outX = tz * sign;
    const outZ = -tx * sign;
    const yaw = Math.atan2(outX, outZ);
    edges.push({
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
      len,
      yaw,
      outX,
      outZ,
    });
  }
  return edges;
}

function pointToRingMinDistanceXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): number {
  let minSq = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const wx = pt.x - a.x;
    const wz = pt.z - a.z;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
    const dx = pt.x - (a.x + vx * t);
    const dz = pt.z - (a.z + vz * t);
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

function isBoxInsideFootprint(
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  yaw: number,
  outerRing: LocalPoint2D[],
  innerRings: LocalPoint2D[][] = [],
  edgeMargin: number = 0.85,
): boolean {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const samples: Array<[number, number]> = [
    [0, 0],
    [-halfW, -halfD],
    [halfW, -halfD],
    [halfW, halfD],
    [-halfW, halfD],
    [0, -halfD],
    [0, halfD],
    [-halfW, 0],
    [halfW, 0],
  ];
  for (const [lx, lz] of samples) {
    const wx = cx + lx * cos + lz * sin;
    const wz = cz - lx * sin + lz * cos;
    const p = { x: wx, z: wz };
    if (!pointInPolygonXZ(p, outerRing)) return false;
    if (pointToRingMinDistanceXZ(p, outerRing) < edgeMargin) return false;
    for (const hole of innerRings) {
      if (hole.length >= 3 && pointInPolygonXZ(p, hole)) return false;
    }
  }
  return true;
}

/**
 * Resolves a verified interior rooftop anchor inside possibly concave or L-shaped footprints
 * so rooftop penthouses/mumties NEVER float over concave cutouts!
 */
function findSafeRooftopBoxPlacement(
  b: ProcessedBuilding,
  frame: { centerX: number; centerZ: number; yawRadians: number; widthU: number; depthV: number },
  outerRing: LocalPoint2D[],
  targetW: number,
  targetD: number,
): { x: number; z: number; w: number; d: number; yaw: number } | null {
  const innerRings = b.innerRingsLocal ?? [];
  const edges = extractPolygonEdges(outerRing, 4.0).sort((a, c) => c.len - a.len);
  const candidates: Array<{ x: number; z: number; yaw: number }> = [
    { x: b.centroidLocal.x, z: b.centroidLocal.z, yaw: frame.yawRadians },
    { x: frame.centerX, z: frame.centerZ, yaw: frame.yawRadians },
  ];

  // Sample inward along longest edges for L/U-shaped wings
  for (const edge of edges.slice(0, 6)) {
    for (const inset of [targetD * 0.5 + 2.0, targetD * 0.5 + 3.6, targetD * 0.5 + 5.5]) {
      candidates.push({
        x: edge.midX - edge.outX * inset,
        z: edge.midZ - edge.outZ * inset,
        yaw: edge.yaw,
      });
    }
  }

  // Average of adjacent vertex pairs pulled slightly toward centroid
  for (let i = 0; i < outerRing.length; i++) {
    const p = outerRing[i];
    const q = outerRing[(i + 2) % outerRing.length];
    candidates.push({
      x: (p.x + q.x) * 0.5,
      z: (p.z + q.z) * 0.5,
      yaw: frame.yawRadians,
    });
  }

  for (const scale of [1.0, 0.72]) {
    const w = targetW * scale;
    const d = targetD * scale;
    if (w < 2.4 || d < 2.2) continue;
    for (const cand of candidates) {
      if (isBoxInsideFootprint(cand.x, cand.z, w * 0.5, d * 0.5, cand.yaw, outerRing, innerRings, 0.75)) {
        return { x: cand.x, z: cand.z, w, d, yaw: cand.yaw };
      }
    }
  }
  return null;
}

/**
 * Adds a low grounded stone perimeter apron (`y = 0.025m`, safely beneath road asphalt `0.044+`)
 * around hero parcels so buildings/parks sit on urban stone pavement instead of bare dirt.
 */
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
  const edges = extractPolygonEdges(clean, 1.5);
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

function deterministicHash(idx: number, seed: number): number {
  let h = (idx * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function createPedimentTriangleGeometry(
  width: number,
  height: number,
  depth: number,
  uvScale: number = 0.22,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * uvScale, pos.getY(i) * uvScale);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an articulated Neo-Classical / Indo-Saracenic entrance portico projected cleanly from
 * a polygon edge (columns resting on stepped plinth, entablature beam, and stone triangular pediment).
 */
function addClassicalEntrancePortico(
  parent: THREE.Group,
  edge: PolygonEdgeInfo,
  options: {
    baseY: number;
    columnH: number;
    porticoW: number;
    porticoDepth: number;
    pedimentH: number;
    colCount: number;
    stoneMat: THREE.Material;
    trimMat: THREE.Material;
    plinthMat: THREE.Material;
    shadowMat: THREE.Material;
  },
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  prefix: string,
  castShadows: boolean,
): void {
  const port = new THREE.Group();
  port.name = `${prefix}_portico`;
  port.position.set(edge.midX, options.baseY, edge.midZ);
  port.rotation.y = edge.yaw;
  parent.add(port);

  const w = Math.min(edge.len * 0.7, options.porticoW);
  const d = options.porticoDepth;

  // Stepped entry stylobate base (stays crisp and flush against front sidewalk setback)
  const step1Geo = trackGeo(createBoxGeometryWorldUV(w + 0.9, 0.32, d + 0.45, 0.22));
  const step1 = makeMesh(step1Geo, options.plinthMat, `${prefix}_portico_step1`, false);
  step1.position.set(0, -0.34, d * 0.5);
  port.add(step1);

  const step2Geo = trackGeo(createBoxGeometryWorldUV(w + 0.4, 0.26, d + 0.18, 0.22));
  const step2 = makeMesh(step2Geo, options.plinthMat, `${prefix}_portico_step2`, false);
  step2.position.set(0, -0.08, d * 0.45);
  port.add(step2);

  // Dark recessed doorway opening inside portico back wall
  const doorGeo = trackGeo(new THREE.BoxGeometry(Math.min(3.8, w * 0.36), Math.min(4.2, options.columnH * 0.72), 0.16));
  const door = makeMesh(doorGeo, options.shadowMat, `${prefix}_portico_door`, false);
  door.position.set(0, Math.min(4.2, options.columnH * 0.72) * 0.5, 0.08);
  port.add(door);

  // Columns with plinth block & flared capitals
  const count = Math.max(2, options.colCount);
  const colShaftH = Math.max(2.4, options.columnH - 0.85);
  const colShaftGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.3, colShaftH, 10));
  const colBaseGeo = trackGeo(createBoxGeometryWorldUV(0.74, 0.42, 0.74, 0.26));
  const colCapGeo = trackGeo(createBoxGeometryWorldUV(0.8, 0.44, 0.8, 0.26));

  for (let i = 0; i < count; i++) {
    const cx = count === 1 ? 0 : -w * 0.44 + (i / (count - 1)) * (w * 0.88);
    const cz = d - 0.36;
    const cBase = makeMesh(colBaseGeo, options.plinthMat, `${prefix}_pcol_base_${i}`, false);
    cBase.position.set(cx, 0.21, cz);
    const cShaft = makeMesh(colShaftGeo, options.stoneMat, `${prefix}_pcol_shaft_${i}`, castShadows);
    cShaft.position.set(cx, 0.42 + colShaftH * 0.5, cz);
    const cCap = makeMesh(colCapGeo, options.trimMat, `${prefix}_pcol_cap_${i}`, false);
    cCap.position.set(cx, 0.42 + colShaftH + 0.22, cz);
    port.add(cBase, cShaft, cCap);
  }

  // Entablature beam + triangular carved pediment
  const beamGeo = trackGeo(createBoxGeometryWorldUV(w + 0.5, 0.92, d + 0.24, 0.22));
  const beam = makeMesh(beamGeo, options.trimMat, `${prefix}_portico_entablature`, castShadows);
  beam.position.set(0, options.columnH + 0.46, d * 0.5 + 0.06);
  port.add(beam);

  const pedGeo = trackGeo(createPedimentTriangleGeometry(w + 0.36, options.pedimentH, d + 0.16, 0.22));
  const ped = makeMesh(pedGeo, options.stoneMat, `${prefix}_portico_pediment`, castShadows);
  ped.position.set(0, options.columnH + 0.92, d * 0.5);
  port.add(ped);

  const pedTrimGeo = trackGeo(createBoxGeometryWorldUV(w + 0.55, 0.2, d + 0.28, 0.24));
  const pedTrim = makeMesh(pedTrimGeo, options.trimMat, `${prefix}_portico_ped_cornice`, false);
  pedTrim.position.set(0, options.columnH + 0.96, d * 0.5 + 0.06);
  port.add(pedTrim);
}

/**
 * Attaches perimeter stone pilasters (with bases & capitals), stringcourses, chajjas,
 * recessed glazed windows with mullions, projecting stone sills, teak shutters, and parapet
 * directly along every edge of an arbitrary OSM polygon footprint.
 */
function addEdgeArticulatedMasonryDetails(
  parent: THREE.Group,
  footprint: LocalPoint2D[],
  options: {
    baseY: number;
    bodyHeight: number;
    floors: number;
    wallMat: THREE.Material;
    trimMat: THREE.Material;
    plinthMat: THREE.Material;
    glassMat: THREE.Material;
    interiorMat: THREE.Material;
    louverMat: THREE.Material;
    parapetHeight?: number;
    hasGroundArcade?: boolean;
    hasChajjas?: boolean;
    addShutters?: boolean;
  },
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  prefix: string,
): void {
  const edges = extractPolygonEdges(footprint, 4.2);
  const parapetH = options.parapetHeight ?? 0.95;
  const floorH = options.bodyHeight / Math.max(1, options.floors);

  edges.forEach((edge, edgeIdx) => {
    const edgeGroup = new THREE.Group();
    edgeGroup.name = `${prefix}_edge_${edgeIdx}`;
    edgeGroup.position.set(edge.midX, options.baseY, edge.midZ);
    edgeGroup.rotation.y = edge.yaw;
    parent.add(edgeGroup);

    const spanW = Math.max(1.5, edge.len - 0.65);

    // 1. Rooftop stone cornice & merlon/panel parapet wall
    const corniceGeo = trackGeo(createBoxGeometryWorldUV(Math.max(1.2, edge.len - 0.04), 0.38, 0.4, 0.24));
    const cornice = makeMesh(corniceGeo, options.trimMat, `${prefix}_cornice_${edgeIdx}`, false);
    cornice.position.set(0, options.bodyHeight - 0.12, 0.08);
    edgeGroup.add(cornice);

    const parapetGeo = trackGeo(createBoxGeometryWorldUV(edge.len, parapetH, 0.34, 0.22));
    const parapet = makeMesh(parapetGeo, options.wallMat, `${prefix}_parapet_${edgeIdx}`, false);
    parapet.position.set(0, options.bodyHeight + parapetH * 0.5, -0.08);
    edgeGroup.add(parapet);

    const copingGeo = trackGeo(createBoxGeometryWorldUV(edge.len, 0.16, 0.4, 0.24));
    const coping = makeMesh(copingGeo, options.trimMat, `${prefix}_coping_${edgeIdx}`, false);
    coping.position.set(0, options.bodyHeight + parapetH + 0.06, -0.08);
    edgeGroup.add(coping);

    // 2. Vertical sandstone pilasters subdividing facade into historic Karachi bays (with granite bases & carved capitals)
    const bayCount = Math.max(2, Math.round(edge.len / 4.6));
    const pilasterGeo = trackGeo(createBoxGeometryWorldUV(0.44, options.bodyHeight + 0.08, 0.28, 0.24));
    const pilBaseGeo = trackGeo(createBoxGeometryWorldUV(0.58, 0.46, 0.36, 0.24));
    const pilCapGeo = trackGeo(createBoxGeometryWorldUV(0.58, 0.3, 0.36, 0.24));
    for (let b = 0; b <= bayCount; b++) {
      const px = -spanW * 0.5 + (b / bayCount) * spanW;
      const pilaster = makeMesh(pilasterGeo, options.trimMat, `${prefix}_pilaster_${edgeIdx}_${b}`, false);
      pilaster.position.set(px, options.bodyHeight * 0.5, 0.09);
      const pBase = makeMesh(pilBaseGeo, options.plinthMat, `${prefix}_pil_base_${edgeIdx}_${b}`, false);
      pBase.position.set(px, 0.23, 0.11);
      const pCap = makeMesh(pilCapGeo, options.trimMat, `${prefix}_pil_cap_${edgeIdx}_${b}`, false);
      pCap.position.set(px, options.bodyHeight - 0.3, 0.11);
      edgeGroup.add(pilaster, pBase, pCap);
    }

    // 3. Floor-by-floor horizontal stringcourses, chajjas, carved stone sills, mullions & teak shutters
    for (let f = 0; f < options.floors; f++) {
      const yBottom = f * floorH;
      const yMid = yBottom + floorH * 0.52;

      if (f > 0) {
        const beltGeo = trackGeo(createBoxGeometryWorldUV(Math.max(1.2, edge.len - 0.06), 0.26, 0.3, 0.24));
        const belt = makeMesh(beltGeo, options.trimMat, `${prefix}_belt_${edgeIdx}_${f}`, false);
        belt.position.set(0, yBottom, 0.08);
        edgeGroup.add(belt);
      }

      if (options.hasChajjas && f >= 1) {
        const chajjaGeo = trackGeo(createBoxGeometryWorldUV(Math.max(1.2, spanW - 0.12), 0.12, 0.5, 0.24));
        const chajja = makeMesh(chajjaGeo, options.trimMat, `${prefix}_chajja_${edgeIdx}_${f}`, false);
        chajja.position.set(0, yBottom + floorH * 0.84, 0.24);
        chajja.rotation.x = 0.2;
        edgeGroup.add(chajja);
      }

      const bayW = spanW / bayCount;
      const winW = Math.max(1.15, bayW * 0.56);
      const isGroundArcade = f === 0 && Boolean(options.hasGroundArcade);
      const winH = isGroundArcade ? floorH * 0.72 : floorH * 0.52;
      const winCenterY = isGroundArcade ? floorH * 0.38 : yMid;
      const winMat = isGroundArcade ? options.interiorMat : options.glassMat;

      const winGeo = trackGeo(createBoxGeometryWorldUV(winW, winH, 0.1, isGroundArcade ? 0.3 : 0.48));
      const frameGeo = trackGeo(createBoxGeometryWorldUV(winW + 0.24, winH + 0.2, 0.08, 0.26));
      const sillGeo = trackGeo(createBoxGeometryWorldUV(winW + 0.38, 0.16, 0.28, 0.26));
      const mullionGeo = trackGeo(createBoxGeometryWorldUV(0.11, winH + 0.04, 0.12, 0.35));
      const shutterGeo = trackGeo(createBoxGeometryWorldUV(Math.min(0.42, winW * 0.24), winH * 0.94, 0.08, 0.55));

      for (let b = 0; b < bayCount; b++) {
        const bx = -spanW * 0.5 + (b + 0.5) * bayW;
        const wFrame = makeMesh(frameGeo, options.trimMat, `${prefix}_wframe_${edgeIdx}_${f}_${b}`, false);
        wFrame.position.set(bx, winCenterY, 0.04);

        const wPane = makeMesh(winGeo, winMat, `${prefix}_wpane_${edgeIdx}_${f}_${b}`, false);
        wPane.position.set(bx, winCenterY, 0.075);

        const mullion = makeMesh(
          mullionGeo,
          isGroundArcade ? options.louverMat : options.trimMat,
          `${prefix}_wmull_${edgeIdx}_${f}_${b}`,
          false,
        );
        mullion.position.set(bx, winCenterY, 0.12);
        edgeGroup.add(wFrame, wPane, mullion);

        if (isGroundArcade) {
          // Ground-floor teak shop shutters inside shadowed arcade reveal
          const doorLouverGeo = trackGeo(createBoxGeometryWorldUV(winW * 0.76, winH * 0.82, 0.08, 0.45));
          const doorLouver = makeMesh(
            doorLouverGeo,
            options.louverMat,
            `${prefix}_glouver_${edgeIdx}_${b}`,
            false,
          );
          doorLouver.position.set(bx, winH * 0.43, 0.095);
          edgeGroup.add(doorLouver);
        } else {
          // Carved projecting window sill below upper glass panes
          const sill = makeMesh(sillGeo, options.trimMat, `${prefix}_wsill_${edgeIdx}_${f}_${b}`, false);
          sill.position.set(bx, winCenterY - winH * 0.5 - 0.06, 0.14);
          edgeGroup.add(sill);

          if (options.addShutters && (b + f + edgeIdx) % 2 === 0) {
            const shutterOffset = winW * 0.5 + 0.22;
            const shL = makeMesh(shutterGeo, options.louverMat, `${prefix}_shL_${edgeIdx}_${f}_${b}`, false);
            shL.position.set(bx - shutterOffset, winCenterY, 0.11);
            const shR = makeMesh(shutterGeo, options.louverMat, `${prefix}_shR_${edgeIdx}_${f}_${b}`, false);
            shR.position.set(bx + shutterOffset, winCenterY, 0.11);
            edgeGroup.add(shL, shR);
          }
        }
      }
    }
  });
}



function buildParsiFireTemple(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hero_parsi_fire_temple';
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  addPerimeterUrbanApron(group, clean, 3.2, materials.urbanStoneApron, trackGeo, makeMesh, 'agiary');

  const plinthGeo = createExtrudedFootprintGeometry(clean, 0.65, { baseY: 0.0, uvScale: 0.18 });
  if (plinthGeo) group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, 'agiary_plinth', false));

  const bodyH = 9.8;
  const bodyGeo = createExtrudedFootprintGeometry(clean, bodyH, { baseY: 0.65, uvScale: 0.2 });
  if (bodyGeo) group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, 'agiary_sanctuary', castShadows));

  addEdgeArticulatedMasonryDetails(
    group,
    clean,
    {
      baseY: 0.65,
      bodyHeight: bodyH,
      floors: 2,
      wallMat: materials.gizriSandstone,
      trimMat: materials.redSandstoneTrim,
      plinthMat: materials.darkGranitePlinth,
      glassMat: materials.heritageGlass,
      interiorMat: materials.archInteriorShadow,
      louverMat: materials.gothicTimberLouver,
      parapetHeight: 1.05,
      hasGroundArcade: true,
      hasChajjas: true,
      addShutters: true,
    },
    trackGeo,
    makeMesh,
    'agiary',
  );

  // Classical pedimented entrance portico facing longest primary facade (strictly non-mosque Agiary tradition)
  const edges = extractPolygonEdges(clean, 6.0);
  if (edges.length > 0) {
    const frontEdge = edges.reduce((best, cur) => (cur.len > best.len ? cur : best), edges[0]);
    addClassicalEntrancePortico(
      group,
      frontEdge,
      {
        baseY: 0.65,
        columnH: 6.2,
        porticoW: 9.5,
        porticoDepth: 2.0,
        pedimentH: 2.4,
        colCount: 4,
        stoneMat: materials.gizriSandstone,
        trimMat: materials.redSandstoneTrim,
        plinthMat: materials.darkGranitePlinth,
        shadowMat: materials.archInteriorShadow,
      },
      trackGeo,
      makeMesh,
      'agiary',
      castShadows,
    );
  }

  // Classical pitched roof & sacred Atash flame-urn finial (zero mosque dome)
  const frame = computeOrientedFrameFromFootprint(clean, { x: 0, z: 0 });
  const roofW = Math.max(8, frame.widthU * 0.72);
  const roofD = Math.max(8, frame.depthV * 0.72);
  const roofGeo = trackGeo(new THREE.ConeGeometry(Math.min(roofW, roofD) * 0.62, 3.2, 4));
  roofGeo.rotateY(Math.PI / 4);
  const roof = makeMesh(roofGeo, materials.heritageRoofTile, 'agiary_pitched_roof', castShadows);
  roof.position.set(frame.centerX, 0.65 + bodyH + 1.6, frame.centerZ);
  group.add(roof);

  const urnBaseGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.85, 1.3, 12));
  const urnBase = makeMesh(urnBaseGeo, materials.agedBrass, 'agiary_atash_urn', false);
  urnBase.position.set(frame.centerX, 0.65 + bodyH + 3.55, frame.centerZ);
  group.add(urnBase);

  return group;
}

/**
 * Landscaped church grounds compound for St. Andrew's Kirk (way/909203137):
 * stone precinct wall, iron picket fence, paved walkways, manicured turf lawns, and perimeter shade trees.
 */
function buildChurchPrecinctCompound(
  lu: ProcessedLandUse,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  extraMaterials: THREE.Material[],
  geometries: THREE.BufferGeometry[],
  options: { id: string; kirk?: ProcessedBuilding },
): {
  group: THREE.Group;
  compoundRig?: StAndrewsCompoundInteractiveRig;
  lightAnchors: NightLightAnchor[];
} {
  const group = new THREE.Group();
  group.name = `hero_${options.id}_compound`;
  const lightAnchors: NightLightAnchor[] = [];
  const clean = cleanOpenRing(lu.pointsLocal);
  if (clean.length < 3) return { group, lightAnchors };

  const baseGeo = createExtrudedFootprintGeometry(clean, 0.12, { baseY: 0.0, uvScale: 0.12 });
  if (baseGeo) {
    group.add(makeMesh(trackGeo(baseGeo), materials.parkLawnTurf, `${options.id}_compound_ground`, false));
  }

  const kirkFrame = resolveStAndrewsKirkFrame(options.kirk);
  const gates = kirkFrame ? resolveStAndrewsCompoundGates(clean, kirkFrame) : [];
  const precinctEdges = extractStAndrewsPrecinctEdges(clean, 4.0);
  const gatesByEdge = new Map<number, typeof gates>();
  for (const g of gates) {
    const arr = gatesByEdge.get(g.edgeIndex) ?? [];
    arr.push(g);
    gatesByEdge.set(g.edgeIndex, arr);
  }

  // Sandstone dwarf wall & wrought-iron pickets cleanly split around each gate opening
  const pierGeo = trackGeo(createBoxGeometryWorldUV(0.56, 1.75, 0.56, 0.24));
  const picketGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.88, 0.055));

  const addWallSegment = (
    segKey: string,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    outX: number,
    outZ: number,
    yaw: number,
  ) => {
    const segLen = Math.hypot(bx - ax, bz - az);
    if (segLen < 0.4) return;
    const midX = (ax + bx) * 0.5 - outX * 0.2;
    const midZ = (az + bz) * 0.5 - outZ * 0.2;

    const wallGeo = trackGeo(createBoxGeometryWorldUV(segLen, 0.62, 0.36, 0.22));
    const wall = makeMesh(wallGeo, materials.gizriSandstone, `${options.id}_cwall_${segKey}`, false);
    wall.position.set(midX, 0.31, midZ);
    wall.rotation.y = yaw;
    group.add(wall);

    const fenceGrp = new THREE.Group();
    fenceGrp.position.set(midX, 0.62, midZ);
    fenceGrp.rotation.y = yaw;
    group.add(fenceGrp);

    const railGeo = trackGeo(new THREE.BoxGeometry(segLen, 0.06, 0.08));
    const topR = makeMesh(railGeo, materials.wroughtIron, `${options.id}_crail_${segKey}`, false);
    topR.position.y = 0.85;
    fenceGrp.add(topR);

    const piers = Math.max(1, Math.floor(segLen / 9.5));
    for (let p = 0; p <= piers; p++) {
      const px = -segLen * 0.48 + (p / piers) * (segLen * 0.96);
      const pier = makeMesh(pierGeo, materials.redSandstoneTrim, `${options.id}_cpier_${segKey}_${p}`, false);
      pier.position.set(px, 0.25, 0);
      fenceGrp.add(pier);
    }

    const pickets = Math.min(36, Math.max(2, Math.floor(segLen / 1.05)));
    for (let k = 0; k < pickets; k++) {
      const kx = -segLen * 0.47 + (k / Math.max(1, pickets - 1)) * (segLen * 0.94);
      const bar = makeMesh(picketGeo, materials.wroughtIron, `${options.id}_cbar_${segKey}_${k}`, false);
      bar.position.set(kx, 0.44, 0);
      fenceGrp.add(bar);
    }
  };

  precinctEdges.forEach((edge) => {
    const edgeGates = gatesByEdge.get(edge.index) ?? [];
    if (edgeGates.length === 0) {
      addWallSegment(`${edge.index}`, edge.a.x, edge.a.z, edge.b.x, edge.b.z, edge.outX, edge.outZ, edge.yaw);
    } else {
      const gate = edgeGates[0];
      addWallSegment(`${edge.index}_a`, edge.a.x, edge.a.z, gate.pierL.x, gate.pierL.z, edge.outX, edge.outZ, edge.yaw);
      addWallSegment(`${edge.index}_b`, gate.pierR.x, gate.pierR.z, edge.b.x, edge.b.z, edge.outX, edge.outZ, edge.yaw);
    }
  });

  // Aligned flagstone walkways connecting South & East gates directly to the Octagonal Porch forecourt
  const addFlagstoneWalk = (name: string, ax: number, az: number, bx: number, bz: number, width: number) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1.0) return;
    const slabGeo = trackGeo(createBoxGeometryWorldUV(width, 0.045, len + 0.6, 0.24));
    const slab = makeMesh(slabGeo, materials.parkStonePath, name, false);
    slab.position.set((ax + bx) * 0.5, 0.14, (az + bz) * 0.5);
    slab.rotation.y = Math.atan2(dx, dz);
    group.add(slab);
  };

  let compoundRig: StAndrewsCompoundInteractiveRig | undefined;
  if (kirkFrame) {
    const porchApron = stAndrewsLocalToWorld(kirkFrame.porchCenterU, 5.2, kirkFrame);
    const towerForecourt = stAndrewsLocalToWorld(kirkFrame.uEastOuter + 2.8, -2.675, kirkFrame);
    const southGate = gates.find((g) => g.tag === 'south');
    const eastGate = gates.find((g) => g.tag === 'east');
    const westGate = gates.find((g) => g.tag === 'west');

    if (southGate) {
      addFlagstoneWalk(`${options.id}_walk_south`, southGate.center.x, southGate.center.z, porchApron.x, porchApron.z, 4.4);
    }
    if (eastGate) {
      addFlagstoneWalk(`${options.id}_walk_east`, eastGate.center.x, eastGate.center.z, towerForecourt.x, towerForecourt.z, 3.6);
      addFlagstoneWalk(`${options.id}_walk_tower_to_porch`, towerForecourt.x, towerForecourt.z, porchApron.x, porchApron.z, 3.2);
    }
    if (westGate) {
      const westCorner = stAndrewsLocalToWorld(kirkFrame.uWestOuter - 2.2, 4.5, kirkFrame);
      addFlagstoneWalk(`${options.id}_walk_west`, westGate.center.x, westGate.center.z, westCorner.x, westCorner.z, 2.4);
      addFlagstoneWalk(`${options.id}_walk_west_to_porch`, westCorner.x, westCorner.z, porchApron.x, porchApron.z, 2.4);
    }

    // Small paved forecourt pad in front of the octagonal porch
    const apronGeo = trackGeo(createBoxGeometryWorldUV(9.6, 0.045, 5.8, 0.22));
    const apron = makeMesh(apronGeo, materials.parkStonePath, `${options.id}_porch_forecourt`, false);
    apron.position.set(porchApron.x, 0.142, porchApron.z);
    apron.rotation.y = kirkFrame.yawRadians;
    group.add(apron);

    // Interactive gates, Scottish Celtic Cross memorial, teak benches, plaques & toggleable lamps
    const builtProps = buildStAndrewsCompoundProps({
      gates,
      frame: kirkFrame,
      materials,
      castShadows,
      geometries,
      extraMaterials,
    });
    group.add(builtProps.group);
    compoundRig = builtProps.rig;
    for (const anchor of builtProps.lightAnchors) {
      lightAnchors.push({
        x: anchor.x,
        y: anchor.y,
        z: anchor.z,
        colorHex: 0xffc375,
        maxIntensity: 24,
        distance: 28,
      });
    }
  }

  // Trimmed floral hedges flanking the octagonal porch forecourt
  if (kirkFrame) {
    const hedgeCurbGeo = trackGeo(createBoxGeometryWorldUV(3.4, 0.22, 1.4, 0.24));
    const hedgeGeo = trackGeo(createBoxGeometryWorldUV(2.9, 0.58, 1.0, 0.35));
    for (const [lu, lv] of [
      [kirkFrame.porchCenterU - 5.2, 6.4],
      [kirkFrame.porchCenterU + 5.6, 6.4],
      [kirkFrame.uCenter + 5.2, 11.4],
      [kirkFrame.uCenter - 2.6, 15.6],
    ] as const) {
      const wp = stAndrewsLocalToWorld(lu, lv, kirkFrame);
      if (!pointInPolygonXZ(wp, clean)) continue;
      const curb = makeMesh(hedgeCurbGeo, materials.redSandstoneTrim, `${options.id}_kirk_hcurb_${Math.round(lu)}_${Math.round(lv)}`, false);
      curb.position.set(wp.x, 0.14, wp.z);
      curb.rotation.y = kirkFrame.yawRadians;
      const hedge = makeMesh(hedgeGeo, materials.floralHedgeFoliage, `${options.id}_kirk_hedge_${Math.round(lu)}_${Math.round(lv)}`, false);
      hedge.position.set(wp.x, 0.50, wp.z);
      hedge.rotation.y = kirkFrame.yawRadians;
      group.add(curb, hedge);
    }
  }

  // Perimeter shade trees inside compound away from St. Andrew's Kirk structure & gate walkways
  const trunkGeo = trackGeo(createForkedNeemTrunkGeometry());
  const canopyGeo = trackGeo(createOrganicNeemCanopyGeometry());
  precinctEdges.forEach((edge, i) => {
    if (edge.len < 12) return;
    const treeCount = Math.min(4, Math.floor(edge.len / 18));
    for (let t = 0; t < treeCount; t++) {
      const frac = -0.35 + (t / Math.max(1, treeCount - 1)) * 0.7;
      const alongX = Math.cos(-edge.yaw) * (frac * edge.len);
      const alongZ = Math.sin(-edge.yaw) * (frac * edge.len);
      const px = edge.midX + alongX - edge.outX * 3.6;
      const pz = edge.midZ + alongZ - edge.outZ * 3.6;
      if (!pointInPolygonXZ({ x: px, z: pz }, clean)) continue;
      if (Math.hypot(px - -328, pz - 114) < 22) continue;
      if (gates.some((g) => Math.hypot(px - g.center.x, pz - g.center.z) < 7.5)) continue;
      const tr = makeMesh(trunkGeo, materials.neemTreeBark, `${options.id}_tree_tr_${i}_${t}`, castShadows);
      tr.position.set(px, 0.12, pz);
      tr.rotation.y = (i + t) * 1.1;
      tr.scale.setScalar(0.88);
      const cn = makeMesh(canopyGeo, materials.neemLeafCanopy, `${options.id}_tree_cn_${i}_${t}`, castShadows);
      cn.position.set(px, 0.12, pz);
      cn.rotation.y = (i + t) * 1.1;
      cn.scale.setScalar(0.88);
      group.add(tr, cn);
    }
  });

  return { group, compoundRig, lightAnchors };
}



function buildCivicSandstoneMonument(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  spec: { id: string; bodyH: number; floors: number; hasDome: boolean; domeH?: number },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `hero_${spec.id}`;
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  addPerimeterUrbanApron(group, clean, 3.4, materials.urbanStoneApron, trackGeo, makeMesh, spec.id);

  const plinthH = 0.95;
  const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, {
    innerRings: b.innerRingsLocal,
    baseY: 0.0,
    uvScale: 0.16,
  });
  if (plinthGeo) {
    group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, `${spec.id}_plinth`, false));
  }

  const bodyGeo = createExtrudedFootprintGeometry(clean, spec.bodyH, {
    innerRings: b.innerRingsLocal,
    baseY: plinthH,
    uvScale: 0.15,
  });
  if (bodyGeo) {
    group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, `${spec.id}_masonry_body`, castShadows));
  }

  addEdgeArticulatedMasonryDetails(
    group,
    clean,
    {
      baseY: plinthH,
      bodyHeight: spec.bodyH,
      floors: spec.floors,
      wallMat: materials.gizriSandstone,
      trimMat: materials.redSandstoneTrim,
      plinthMat: materials.darkGranitePlinth,
      glassMat: materials.heritageGlass,
      interiorMat: materials.archInteriorShadow,
      louverMat: materials.gothicTimberLouver,
      parapetHeight: 1.15,
      hasGroundArcade: true,
      hasChajjas: true,
      addShutters: true,
    },
    trackGeo,
    makeMesh,
    spec.id,
  );

  // Monumental Neo-Classical Porticoes along primary long exterior facades
  const edges = extractPolygonEdges(clean, 8.0);
  if (edges.length > 0) {
    const sortedEdges = [...edges].sort((a, b) => b.len - a.len);
    const primaryEdges = sortedEdges.slice(0, sortedEdges.length >= 2 && sortedEdges[1].len >= 34 ? 2 : 1);
    primaryEdges.forEach((frontEdge, idx) => {
      addClassicalEntrancePortico(
        group,
        frontEdge,
        {
          baseY: plinthH,
          columnH: Math.min(11.5, spec.bodyH * 0.62),
          porticoW: 15.5,
          porticoDepth: 2.3,
          pedimentH: 3.2,
          colCount: 6,
          stoneMat: materials.gizriSandstone,
          trimMat: materials.redSandstoneTrim,
          plinthMat: materials.darkGranitePlinth,
          shadowMat: materials.archInteriorShadow,
        },
        trackGeo,
        makeMesh,
        idx === 0 ? spec.id : `${spec.id}_secondary_${idx}`,
        castShadows,
      );
    });
  }

  // Grand Heritage Drum & Dome inside centroid for Sindh High Court & Sindh Assembly
  if (spec.hasDome) {
    const roofY = plinthH + spec.bodyH;
    const drumR = 9.2;
    const drumH = 5.6;
    const drumGeo = trackGeo(new THREE.CylinderGeometry(drumR, drumR + 0.7, drumH, 16));
    const drum = makeMesh(drumGeo, materials.gizriSandstone, `${spec.id}_dome_drum`, castShadows);
    drum.position.set(b.centroidLocal.x, roofY + drumH * 0.5, b.centroidLocal.z);
    group.add(drum);

    // Clerestory recessed arches & stone ribs encircling the drum
    const drumWinGeo = trackGeo(new THREE.BoxGeometry(1.4, 2.7, 0.28));
    const drumRibGeo = trackGeo(createBoxGeometryWorldUV(0.45, drumH * 0.88, 0.42, 0.24));
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const win = makeMesh(drumWinGeo, materials.archInteriorShadow, `${spec.id}_drum_win_${i}`, false);
      win.position.set(
        b.centroidLocal.x + Math.cos(ang) * (drumR + 0.12),
        roofY + drumH * 0.52,
        b.centroidLocal.z + Math.sin(ang) * (drumR + 0.12),
      );
      win.rotation.y = -ang + Math.PI / 2;
      group.add(win);

      const ribAng = ang + Math.PI / 8;
      const rib = makeMesh(drumRibGeo, materials.redSandstoneTrim, `${spec.id}_drum_rib_${i}`, false);
      rib.position.set(
        b.centroidLocal.x + Math.cos(ribAng) * (drumR + 0.25),
        roofY + drumH * 0.5,
        b.centroidLocal.z + Math.sin(ribAng) * (drumR + 0.25),
      );
      rib.rotation.y = -ribAng + Math.PI / 2;
      group.add(rib);
    }

    const drumCollarGeo = trackGeo(new THREE.CylinderGeometry(drumR + 0.9, drumR + 0.5, 0.78, 16));
    const drumCollar = makeMesh(drumCollarGeo, materials.redSandstoneTrim, `${spec.id}_dome_collar`, false);
    drumCollar.position.set(b.centroidLocal.x, roofY + drumH + 0.25, b.centroidLocal.z);
    group.add(drumCollar);

    const domeH = spec.domeH ?? 9.5;
    const domeGeo = trackGeo(new THREE.SphereGeometry(drumR * 0.96, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const dome = makeMesh(domeGeo, materials.redSandstoneTrim, `${spec.id}_dome`, castShadows);
    dome.scale.set(1, domeH / drumR, 1);
    dome.position.set(b.centroidLocal.x, roofY + drumH + 0.4, b.centroidLocal.z);
    group.add(dome);

    const lanternGeo = trackGeo(new THREE.CylinderGeometry(1.15, 1.35, 1.6, 8));
    const lantern = makeMesh(lanternGeo, materials.gizriSandstone, `${spec.id}_dome_lantern`, false);
    lantern.position.set(b.centroidLocal.x, roofY + drumH + domeH + 0.55, b.centroidLocal.z);
    group.add(lantern);

    const finialGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.22, 2.2, 8));
    const finial = makeMesh(finialGeo, materials.agedBrass, `${spec.id}_dome_finial`, false);
    finial.position.set(b.centroidLocal.x, roofY + drumH + domeH + 2.1, b.centroidLocal.z);
    group.add(finial);
  }

  return group;
}

function buildHeritageCornerBlock(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  spec: { id: string; floors: number; bodyH: number },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `hero_${spec.id}`;
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  addPerimeterUrbanApron(group, clean, 2.4, materials.urbanStoneApron, trackGeo, makeMesh, spec.id);

  const plinthH = 0.45;
  const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, {
    innerRings: b.innerRingsLocal,
    baseY: 0,
    uvScale: 0.18,
  });
  if (plinthGeo) group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, `${spec.id}_plinth`, false));

  const bodyGeo = createExtrudedFootprintGeometry(clean, spec.bodyH, {
    innerRings: b.innerRingsLocal,
    baseY: plinthH,
    uvScale: 0.16,
  });
  if (bodyGeo) group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, `${spec.id}_body`, castShadows));

  addEdgeArticulatedMasonryDetails(
    group,
    clean,
    {
      baseY: plinthH,
      bodyHeight: spec.bodyH,
      floors: spec.floors,
      wallMat: materials.gizriSandstone,
      trimMat: materials.redSandstoneTrim,
      plinthMat: materials.darkGranitePlinth,
      glassMat: materials.heritageGlass,
      interiorMat: materials.archInteriorShadow,
      louverMat: materials.gothicTimberLouver,
      parapetHeight: 1.0,
      hasGroundArcade: true,
      hasChajjas: true,
      addShutters: true,
    },
    trackGeo,
    makeMesh,
    spec.id,
  );

  // Corner arcade colonnade screen with shadowed depth backing & sandstone spandrels
  const edges = extractPolygonEdges(clean, 8.0);
  if (edges.length > 0) {
    const mainEdge = edges.reduce((best, cur) => (cur.len > best.len ? cur : best), edges[0]);
    const screenW = Math.max(4, mainEdge.len - 2.4);
    const bays = Math.max(3, Math.round(mainEdge.len / 5.5));
    const arcadeGeo = trackGeo(
      createPointedArchArcadeWallGeometry(screenW, 4.2, 0.36, bays, {
        archWidthRatio: 0.6,
        archSpringY: 2.15,
        archApexY: 3.45,
      }),
    );
    const arcade = makeMesh(arcadeGeo, materials.redSandstoneTrim, `${spec.id}_colonnade_screen`, false);
    arcade.position.set(
      mainEdge.midX + mainEdge.outX * 0.24,
      plinthH,
      mainEdge.midZ + mainEdge.outZ * 0.24,
    );
    arcade.rotation.y = mainEdge.yaw;
    group.add(arcade);

    const backingGeo = trackGeo(new THREE.BoxGeometry(screenW - 0.5, 3.85, 0.12));
    const backing = makeMesh(backingGeo, materials.archInteriorShadow, `${spec.id}_colonnade_shadow`, false);
    backing.position.set(
      mainEdge.midX + mainEdge.outX * 0.06,
      plinthH + 1.92,
      mainEdge.midZ + mainEdge.outZ * 0.06,
    );
    backing.rotation.y = mainEdge.yaw;
    group.add(backing);
  }

  // Rooftop heritage mumty stairwell strictly verified inside actual polygon (never cantilevered over concave notches!)
  const frame = computeOrientedFrameFromFootprint(clean);
  if (frame.widthU > 10 && frame.depthV > 8) {
    const safeMumty = findSafeRooftopBoxPlacement(
      b,
      frame,
      clean,
      Math.min(5.0, frame.widthU * 0.2),
      Math.min(4.2, frame.depthV * 0.22),
    );
    if (safeMumty) {
      const roofY = plinthH + spec.bodyH;
      const mumtyGeo = trackGeo(createBoxGeometryWorldUV(safeMumty.w, 2.5, safeMumty.d, 0.22));
      const mumty = makeMesh(mumtyGeo, materials.gizriSandstone, `${spec.id}_rooftop_mumty`, false);
      mumty.position.set(safeMumty.x, roofY + 1.25, safeMumty.z);
      mumty.rotation.y = safeMumty.yaw;
      group.add(mumty);

      const mumtyCapGeo = trackGeo(createBoxGeometryWorldUV(safeMumty.w + 0.4, 0.28, safeMumty.d + 0.4, 0.24));
      const mumtyCap = makeMesh(mumtyCapGeo, materials.redSandstoneTrim, `${spec.id}_rooftop_mumty_cap`, false);
      mumtyCap.position.set(safeMumty.x, roofY + 2.6, safeMumty.z);
      mumtyCap.rotation.y = safeMumty.yaw;
      group.add(mumtyCap);
    }
  }

  return group;
}

/**
 * Builds the bespoke Saddar & M.A. Jinnah Road heritage/civic landmark anchors
 * outside Empress Market on their exact verified OSM polygons.
 */
export function buildSaddarHeroLandmarks(
  dataset: ProcessedMapDataset,
  materials: HeritageMaterials,
  castShadows: boolean,
): SaddarLandmarksBuildResult {
  const root = new THREE.Group();
  root.name = 'saddar_hero_heritage_landmarks';
  const geometries: THREE.BufferGeometry[] = [];
  const landmarkIds: string[] = [];
  const handledBuildingOsmIds = new Set<string>();
  const handledLandUseOsmIds = new Set<string>();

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

  const extraMaterials: THREE.Material[] = [];
  const nightFactorCallbacks: Array<(nightFactor: number) => void> = [];
  let jahangirLightAnchors: NightLightAnchor[] = [];
  let rainbowLightAnchors: NightLightAnchor[] = [];
  let gadhiallyLightAnchors: NightLightAnchor[] = [];
  let empressViewLightAnchors: NightLightAnchor[] = [];
  let noorBhoyLightAnchors: NightLightAnchor[] = [];
  let kdaLightAnchors: NightLightAnchor[] = [];
  let stateLifeLightAnchors: NightLightAnchor[] = [];
  let parsiTempleLightAnchors: NightLightAnchor[] = [];

  const animators: Array<(elapsedSeconds: number, nightFactor?: number) => void> = [];
  const extraTextures: THREE.Texture[] = [];

  // 1. Land Use Hero Anchors: Jahangir Park (way/313212947), St. Patrick's Compound (way/681523987), St. Andrew's Compound (way/909203137)
  let jahangirParkRig: JahangirParkInteractiveRig | undefined;
  let aviaryBirdBoostRef: (() => void) | undefined;
  const jehangirPark = dataset.landUse.find(
    (lu) => lu.osmId === 'way/313212947' || /jehangir|jahangir/i.test(lu.name ?? ''),
  );
  if (jehangirPark) {
    const builtPark = buildJahangirParkSite(jehangirPark, dataset, materials, castShadows, {
      textureSize: castShadows ? 1024 : 512,
      anisotropy: castShadows ? 8 : 4,
      onTriggerAviaryBirds: () => aviaryBirdBoostRef?.(),
    });
    root.add(builtPark.group);
    geometries.push(...builtPark.geometries);
    extraMaterials.push(...builtPark.extraMaterials);
    if (builtPark.richMaterials) extraTextures.push(...builtPark.richMaterials.ownedTextures);
    if (builtPark.update) animators.push(builtPark.update);
    nightFactorCallbacks.push(builtPark.setNightFactor);
    jahangirLightAnchors = builtPark.worldNightLightAnchors;
    jahangirParkRig = builtPark.interactiveRig;
    handledLandUseOsmIds.add(jehangirPark.osmId);
    landmarkIds.push(jehangirPark.osmId);
  }

  const stPatricksCompound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const stPatricksBuilding = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const christTheKingBuilding = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  let stPatricksCompoundRig: StPatricksCompoundInteractiveRig | undefined;
  if (stPatricksCompound) {
    const builtCompound = buildStPatricksCompound(
      stPatricksCompound,
      stPatricksBuilding,
      christTheKingBuilding,
      materials,
      castShadows,
      {
        parishBuildings: dataset.buildings.filter((b) => ST_PATRICKS_PARISH_BUILDING_IDS.has(b.osmId)),
        roads: dataset.roads,
      },
    );
    root.add(builtCompound.group);
    geometries.push(...builtCompound.geometries);
    if (builtCompound.extraMaterials) {
      extraMaterials.push(...builtCompound.extraMaterials);
    }
    stPatricksCompoundRig = builtCompound.compoundInteractiveRig;
    handledLandUseOsmIds.add(stPatricksCompound.osmId);
    landmarkIds.push(stPatricksCompound.osmId);
  }

  const stAndrewsCompound = dataset.landUse.find((lu) => lu.osmId === 'way/909203137');
  const stAndrewsBuildingForCompound = dataset.buildings.find((b) => b.osmId === 'way/782313857');
  let stAndrewsCompoundRig: StAndrewsCompoundInteractiveRig | undefined;
  let stAndrewsLightAnchors: NightLightAnchor[] = [];
  if (stAndrewsCompound) {
    const builtSaCompound = buildChurchPrecinctCompound(
      stAndrewsCompound,
      materials,
      castShadows,
      trackGeo,
      makeMesh,
      extraMaterials,
      geometries,
      {
        id: 'saint_andrews',
        kirk: stAndrewsBuildingForCompound,
      },
    );
    root.add(builtSaCompound.group);
    stAndrewsCompoundRig = builtSaCompound.compoundRig;
    stAndrewsLightAnchors = builtSaCompound.lightAnchors;
    handledLandUseOsmIds.add(stAndrewsCompound.osmId);
    landmarkIds.push(stAndrewsCompound.osmId);
  }

  // 2. Hero Architectural Buildings matched explicitly by OSM ID
  const buildingsById = new Map<string, ProcessedBuilding>();
  for (const b of dataset.buildings) {
    if (HERO_LANDMARK_OSM_IDS.has(b.osmId)) {
      buildingsById.set(b.osmId, b);
    }
  }

  const addHero = (osmId: string, built: THREE.Group) => {
    root.add(built);
    handledBuildingOsmIds.add(osmId);
    landmarkIds.push(osmId);
  };

  const jpAviaryBuilding = buildingsById.get('way/737451254');
  if (jpAviaryBuilding) {
    const builtAviary = buildJahangirAviary(jpAviaryBuilding, {
      castShadows,
      textureSize: castShadows ? 1024 : 256,
    });
    geometries.push(...builtAviary.geometries);
    extraMaterials.push(...builtAviary.extraMaterials);
    if (builtAviary.update) {
      const avUpdate = builtAviary.update;
      animators.push((elapsedSeconds: number) => avUpdate(elapsedSeconds));
    }
    if (builtAviary.triggerBirdBoost) {
      aviaryBirdBoostRef = builtAviary.triggerBirdBoost;
    }
    addHero(jpAviaryBuilding.osmId, builtAviary.group);
  }

  const rainbow = buildingsById.get('way/354298947');
  let rainbowRig: RainbowInteractiveRig | undefined;
  if (rainbow) {
    const builtRainbow = buildRainbowCentreSite(rainbow, {
      castShadows,
      textureSize: castShadows ? 512 : 256,
      anisotropy: castShadows ? 8 : 4,
    });
    geometries.push(...builtRainbow.geometries);
    extraMaterials.push(...builtRainbow.extraMaterials);
    nightFactorCallbacks.push(builtRainbow.setNightFactor);
    rainbowLightAnchors = builtRainbow.worldNightLightAnchors;
    rainbowRig = builtRainbow.interactiveRig;
    addHero(rainbow.osmId, builtRainbow.group);
  }

  const gadhially = buildingsById.get('way/724176557');
  let gadhiallyRig: GadhiallyInteractiveRig | undefined;
  if (gadhially) {
    const builtGadhially = buildGadhiallyBuildingSite(gadhially, {
      castShadows,
      textureSize: castShadows ? 512 : 256,
      anisotropy: castShadows ? 8 : 4,
    });
    geometries.push(...builtGadhially.geometries);
    extraMaterials.push(...builtGadhially.extraMaterials);
    nightFactorCallbacks.push(builtGadhially.setNightFactor);
    gadhiallyLightAnchors = builtGadhially.worldNightLightAnchors;
    gadhiallyRig = builtGadhially.interactiveRig;
    addHero(gadhially.osmId, builtGadhially.group);
  }

  const empressView = buildingsById.get('relation/12343444');
  let empressViewRig: EmpressViewInteractiveRig | undefined;
  if (empressView) {
    const builtEmpressView = buildEmpressViewSite(empressView, {
      castShadows,
      textureSize: castShadows ? 512 : 256,
      anisotropy: castShadows ? 8 : 4,
    });
    geometries.push(...builtEmpressView.geometries);
    extraMaterials.push(...builtEmpressView.extraMaterials);
    nightFactorCallbacks.push(builtEmpressView.setNightFactor);
    empressViewLightAnchors = builtEmpressView.worldNightLightAnchors;
    empressViewRig = builtEmpressView.interactiveRig;
    addHero(empressView.osmId, builtEmpressView.group);
    // Suppress overlapping OSM inner wing polygon inside the same Empress View footprint
    handledBuildingOsmIds.add('way/723895475');
  }

  const noorBhoy = buildingsById.get('way/757521078');
  let noorBhoyRig: NoorBhoyInteractiveRig | undefined;
  if (noorBhoy) {
    const builtNoorBhoy = buildNoorBhoyBuildingSite(noorBhoy, {
      castShadows,
      textureSize: castShadows ? 512 : 256,
      anisotropy: castShadows ? 8 : 4,
    });
    geometries.push(...builtNoorBhoy.geometries);
    extraMaterials.push(...builtNoorBhoy.extraMaterials);
    nightFactorCallbacks.push(builtNoorBhoy.setNightFactor);
    noorBhoyLightAnchors = builtNoorBhoy.worldNightLightAnchors;
    noorBhoyRig = builtNoorBhoy.interactiveRig;
    addHero(noorBhoy.osmId, builtNoorBhoy.group);
  }

  const kda = buildingsById.get('relation/10452456');
  let kdaRig: KdaInteractiveRig | undefined;
  if (kda) {
    const builtKda = buildKdaBuildingSite(kda, {
      castShadows,
      textureSize: castShadows ? 512 : 256,
      anisotropy: castShadows ? 8 : 4,
    });
    geometries.push(...builtKda.geometries);
    extraMaterials.push(...builtKda.extraMaterials);
    nightFactorCallbacks.push(builtKda.setNightFactor);
    kdaLightAnchors = builtKda.worldNightLightAnchors;
    kdaRig = builtKda.interactiveRig;
    addHero(kda.osmId, builtKda.group);
  }

  const stateLife = buildingsById.get('way/526498276');
  const stateLifeTower = dataset.buildings.find((b) => b.osmId === 'way/526498275');
  let stateLifeRig: StateLifeInteractiveRig | undefined;
  if (stateLife) {
    const builtStateLife = buildStateLifeBuildingSite(stateLife, stateLifeTower, {
      castShadows,
      textureSize: castShadows ? 512 : 256,
      anisotropy: castShadows ? 8 : 4,
    });
    geometries.push(...builtStateLife.geometries);
    extraMaterials.push(...builtStateLife.extraMaterials);
    nightFactorCallbacks.push(builtStateLife.setNightFactor);
    stateLifeLightAnchors = builtStateLife.worldNightLightAnchors;
    stateLifeRig = builtStateLife.interactiveRig;
    addHero(stateLife.osmId, builtStateLife.group);
    handledBuildingOsmIds.add('way/526498275');
  }

  const fireTemple = buildingsById.get('way/693168855');
  if (fireTemple) {
    const builtParsiTemple = buildParsiFireTempleSite(fireTemple, {
      castShadows,
      textureSize: castShadows ? 512 : 256,
      anisotropy: castShadows ? 8 : 4,
    });
    geometries.push(...builtParsiTemple.geometries);
    extraMaterials.push(...builtParsiTemple.extraMaterials);
    nightFactorCallbacks.push(builtParsiTemple.setNightFactor);
    parsiTempleLightAnchors = builtParsiTemple.worldNightLightAnchors;
    addHero(fireTemple.osmId, builtParsiTemple.group);
  }

  const stPatricks = buildingsById.get('way/681523986');
  let stPatricksCathedralRig: StPatricksPortalDoorsInteractiveRig | undefined;
  if (stPatricks) {
    const builtCathedral = buildStPatricksCathedral(stPatricks, materials, castShadows);
    geometries.push(...builtCathedral.geometries);
    if (builtCathedral.extraMaterials) {
      extraMaterials.push(...builtCathedral.extraMaterials);
    }
    stPatricksCathedralRig = builtCathedral.cathedralInteractiveRig;
    addHero(stPatricks.osmId, builtCathedral.group);
  }

  const christTheKing = buildingsById.get('way/681523988');
  let christTheKingRig: ChristTheKingInteractiveRig | undefined;
  if (christTheKing) {
    const builtCtk = buildChristTheKingMonument(
      christTheKing,
      stPatricks,
      materials,
      castShadows,
    );
    geometries.push(...builtCtk.geometries);
    if (builtCtk.extraMaterials) {
      extraMaterials.push(...builtCtk.extraMaterials);
    }
    christTheKingRig = builtCtk.christTheKingInteractiveRig;
    addHero(christTheKing.osmId, builtCtk.group);
  }

  const stAndrews = buildingsById.get('way/782313857');
  let stAndrewsKirkRig: StAndrewsInteriorInteractiveRig | undefined;
  if (stAndrews) {
    const builtKirk = buildStAndrewsKirk(stAndrews, materials, castShadows);
    geometries.push(...builtKirk.geometries);
    extraMaterials.push(...builtKirk.extraMaterials);
    stAndrewsKirkRig = builtKirk.interactiveRig ?? undefined;
    addHero(stAndrews.osmId, builtKirk.group);
  }

  const highCourt = buildingsById.get('way/58734564');
  if (highCourt) {
    addHero(
      highCourt.osmId,
      buildCivicSandstoneMonument(highCourt, materials, castShadows, trackGeo, makeMesh, {
        id: 'sindh_high_court',
        bodyH: 18.4,
        floors: highCourt.levels ?? 4,
        hasDome: true,
        domeH: 9.2,
      }),
    );
  }

  const sindhAssembly = buildingsById.get('way/105972903');
  if (sindhAssembly) {
    addHero(
      sindhAssembly.osmId,
      buildCivicSandstoneMonument(sindhAssembly, materials, castShadows, trackGeo, makeMesh, {
        id: 'sindh_assembly',
        bodyH: 15.6,
        floors: sindhAssembly.levels ?? 3,
        hasDome: true,
        domeH: 8.4,
      }),
    );
  }

  const parishBuildings = buildStPatricksParishBuildings(
    buildingsById,
    materials,
    castShadows,
  );
  if (parishBuildings.handledOsmIds.length > 0) {
    root.add(parishBuildings.group);
    geometries.push(...parishBuildings.geometries);
    extraMaterials.push(...parishBuildings.extraMaterials);
    for (const osmId of parishBuildings.handledOsmIds) {
      handledBuildingOsmIds.add(osmId);
      landmarkIds.push(osmId);
    }
  }

  const worldNightLightAnchors: NightLightAnchor[] = [
    ...jahangirLightAnchors,
    ...rainbowLightAnchors,
    ...gadhiallyLightAnchors,
    ...empressViewLightAnchors,
    ...noorBhoyLightAnchors,
    ...kdaLightAnchors,
    ...stateLifeLightAnchors,
    ...parsiTempleLightAnchors,
    ...buildStPatricksNightLightAnchors(
      stPatricks,
      christTheKing,
      stPatricksCompound,
    ),
    ...parishBuildings.worldNightLightAnchors,
    ...stAndrewsLightAnchors,
  ];

  return {
    group: root,
    geometries,
    extraMaterials,
    extraTextures,
    animators,
    nightFactorCallbacks,
    landmarkIds,
    handledBuildingOsmIds,
    handledLandUseOsmIds,
    worldNightLightAnchors,
    stPatricksCompoundRig,
    christTheKingRig,
    stPatricksCathedralRig,
    stPatricksParishRig: parishBuildings.interactiveRig,
    stAndrewsCompoundRig,
    stAndrewsKirkRig,
    gadhiallyRig,
    rainbowRig,
    empressViewRig,
    noorBhoyRig,
    kdaRig,
    stateLifeRig,
    jahangirParkRig,
  };
}
