import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type {
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedLandUse,
  ProcessedRoad,
} from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  cleanOpenRing,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
  createForkedNeemTrunkGeometry,
  createOrganicNeemCanopyGeometry,
  createPointedArchArcadeWallGeometry,
} from './polygonGeometry';
import { buildStPatricksCathedralInterior } from './StPatricksInteriorBuilder';
import type {
  EmpressBenchRig,
  EmpressPlaqueRig,
} from './EmpressMarketCourtyardBuilder';
import {
  buildChristTheKingMonumentProps,
  buildGrottoCandleRack,
  buildNwGardenBenchesAndPlaques,
  type StPatricksCandleRackRig,
  type StPatricksMonumentUplightRig,
} from './StPatricksCompoundPropsBuilder';
import {
  buildStPatricksPortalDoorsAndLamps,
  type StPatricksPortalDoorsInteractiveRig,
} from './StPatricksPortalDoorsBuilder';
import { buildStPatricksBelfryAndBells } from './StPatricksBelfryBuilder';

export interface StPatricksHingedGateRig {
  id: string;
  label: string;
  colliderId: string;
  defaultOpen: boolean;
  leaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
  worldAnchor: { x: number; y: number; z: number };
}

export interface StPatricksCompoundInteractiveRig {
  gates: StPatricksHingedGateRig[];
  benches: EmpressBenchRig[];
  plaques: EmpressPlaqueRig[];
  grottoCandleRack: StPatricksCandleRackRig | null;
  updateCandles: (elapsedSeconds: number, nightFactor: number) => void;
}

export interface ChristTheKingInteractiveRig {
  uplightRig: StPatricksMonumentUplightRig;
  benches: EmpressBenchRig[];
  plaques: EmpressPlaqueRig[];
  update: (nightFactor: number) => void;
}

export interface StPatricksBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials?: THREE.Material[];
  compoundInteractiveRig?: StPatricksCompoundInteractiveRig;
  christTheKingInteractiveRig?: ChristTheKingInteractiveRig;
  cathedralInteractiveRig?: StPatricksPortalDoorsInteractiveRig;
}

export function polygonSignedAreaXZ(ring: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

export function pointInPolygonXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): boolean {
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

export function distToSegmentXZ(pt: LocalPoint2D, a: LocalPoint2D, b: LocalPoint2D): number {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(pt.x - a.x, pt.z - a.z);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.z - a.z) * vz) / lenSq));
  return Math.hypot(pt.x - (a.x + vx * t), pt.z - (a.z + vz * t));
}

interface PrecinctEdgeInfo {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  midX: number;
  midZ: number;
  len: number;
  yaw: number;
  outX: number;
  outZ: number;
}

export function extractPrecinctEdges(ring: LocalPoint2D[], minLen: number = 2.0): PrecinctEdgeInfo[] {
  const clean = cleanOpenRing(ring);
  if (clean.length < 3) return [];
  const sign = polygonSignedAreaXZ(clean) >= 0 ? 1 : -1;
  const edges: PrecinctEdgeInfo[] = [];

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
    edges.push({
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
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

export function resolveCathedralWestPortalPoint(cathedral?: ProcessedBuilding): LocalPoint2D {
  if (!cathedral || cathedral.footprintLocal.length < 3) {
    return { x: 516.51, z: 55.01 };
  }
  const clean = cleanOpenRing(cathedral.footprintLocal);
  let best = clean[0];
  let bestScore = Infinity;
  // West facade vertex is closest to Christ the King Monument (~487.4, 67.2)
  for (const pt of clean) {
    const d = Math.hypot(pt.x - 487.38, pt.z - 67.23);
    if (d < bestScore) {
      bestScore = d;
      best = pt;
    }
  }
  return best;
}

interface CathedralWestAxisFrame {
  westMidX: number;
  westMidZ: number;
  ux: number;
  uz: number;
  yaw: number;
}

export function resolveCathedralWestAxisFrame(
  clean: LocalPoint2D[],
  monumentTarget: LocalPoint2D = { x: 487.38, z: 67.23 },
): CathedralWestAxisFrame | null {
  if (clean.length < 3) return null;
  const sign = polygonSignedAreaXZ(clean) >= 0 ? 1 : -1;

  let cx = 0;
  let cz = 0;
  for (const pt of clean) {
    cx += pt.x;
    cz += pt.z;
  }
  cx /= clean.length;
  cz /= clean.length;

  const toTargetRawX = monumentTarget.x - cx;
  const toTargetRawZ = monumentTarget.z - cz;
  const toTargetLen = Math.max(1e-4, Math.hypot(toTargetRawX, toTargetRawZ));
  const toTargetX = toTargetRawX / toTargetLen;
  const toTargetZ = toTargetRawZ / toTargetLen;

  interface EdgeSeg {
    ax: number;
    az: number;
    bx: number;
    bz: number;
    midX: number;
    midZ: number;
    dx: number;
    dz: number;
    len: number;
    outX: number;
    outZ: number;
    used: boolean;
  }

  const allSegs: EdgeSeg[] = [];
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1.6) continue;
    const tx = dx / len;
    const tz = dz / len;
    allSegs.push({
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
      dx,
      dz,
      len,
      outX: tz * sign,
      outZ: -tx * sign,
      used: false,
    });
  }

  const frontSegs = allSegs.filter((s) => s.outX * toTargetX + s.outZ * toTargetZ > 0.65);
  if (frontSegs.length === 0) return null;

  let bestScore = -Infinity;
  let bestMidX = cx;
  let bestMidZ = cz;
  let bestOutX = toTargetX;
  let bestOutZ = toTargetZ;

  for (const seed of frontSegs) {
    if (seed.used) continue;
    const cluster: EdgeSeg[] = [seed];
    seed.used = true;
    let changed = true;
    while (changed) {
      changed = false;
      for (const cand of frontSegs) {
        if (cand.used) continue;
        if (seed.outX * cand.outX + seed.outZ * cand.outZ < 0.96) continue;
        const planeOffset = Math.abs(
          (cand.midX - seed.midX) * seed.outX + (cand.midZ - seed.midZ) * seed.outZ,
        );
        if (planeOffset > 0.85) continue;
        const touches = cluster.some(
          (m) =>
            Math.hypot(cand.ax - m.ax, cand.az - m.az) < 2.2 ||
            Math.hypot(cand.ax - m.bx, cand.az - m.bz) < 2.2 ||
            Math.hypot(cand.bx - m.ax, cand.bz - m.az) < 2.2 ||
            Math.hypot(cand.bx - m.bx, cand.bz - m.bz) < 2.2,
        );
        if (!touches) continue;
        cluster.push(cand);
        cand.used = true;
        changed = true;
      }
    }

    let sumOutX = 0;
    let sumOutZ = 0;
    let sumLen = 0;
    for (const m of cluster) {
      sumOutX += m.outX * m.len;
      sumOutZ += m.outZ * m.len;
      sumLen += m.len;
    }
    const avgLen = Math.max(1e-4, Math.hypot(sumOutX, sumOutZ));
    const avgOutX = sumOutX / avgLen;
    const avgOutZ = sumOutZ / avgLen;
    const tX = avgOutZ;
    const tZ = -avgOutX;
    let minT = Infinity;
    let maxT = -Infinity;
    let sumDist = 0;
    for (const m of cluster) {
      sumDist += (m.midX * avgOutX + m.midZ * avgOutZ) * m.len;
      for (const [px, pz] of [
        [m.ax, m.az],
        [m.bx, m.bz],
      ] as const) {
        const t = px * tX + pz * tZ;
        if (t < minT) minT = t;
        if (t > maxT) maxT = t;
      }
    }
    const avgDist = sumDist / Math.max(1e-4, sumLen);
    const midT = (minT + maxT) * 0.5;
    const midX = avgDist * avgOutX + midT * tX;
    const midZ = avgDist * avgOutZ + midT * tZ;
    const spanLen = Math.max(sumLen, maxT - minT);
    const score =
      (avgOutX * toTargetX + avgOutZ * toTargetZ) * 12.0 +
      ((midX - cx) * toTargetX + (midZ - cz) * toTargetZ) * 1.4 +
      spanLen * 0.5;
    if (score > bestScore) {
      bestScore = score;
      bestMidX = midX;
      bestMidZ = midZ;
      bestOutX = avgOutX;
      bestOutZ = avgOutZ;
    }
  }

  // Average the longitudinal nave side walls oriented inward away from the monument
  const inwardX = -bestOutX;
  const inwardZ = -bestOutZ;
  let naveDx = 0;
  let naveDz = 0;
  for (const s of allSegs) {
    if (s.len < 12.0) continue;
    const dot = (s.dx * inwardX + s.dz * inwardZ) / s.len;
    if (Math.abs(dot) < 0.92) continue;
    const dirSign = dot >= 0 ? 1 : -1;
    naveDx += s.dx * dirSign;
    naveDz += s.dz * dirSign;
  }
  const naveLen = Math.hypot(naveDx, naveDz);
  const ux = naveLen > 1e-4 ? naveDx / naveLen : inwardX;
  const uz = naveLen > 1e-4 ? naveDz / naveLen : inwardZ;

  return {
    westMidX: bestMidX,
    westMidZ: bestMidZ,
    ux,
    uz,
    yaw: Math.atan2(-uz, ux),
  };
}

function buildDatePalm(
  materials: HeritageMaterials,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  prefix: string,
  x: number,
  z: number,
  height: number,
  seed: number,
  castShadows: boolean,
): THREE.Group {
  const palm = new THREE.Group();
  palm.name = prefix;
  palm.position.set(x, 0.08, z);

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.28, height, 7));
  const trunk = makeMesh(trunkGeo, materials.neemTreeBark, `${prefix}_trunk`, castShadows);
  trunk.position.y = height * 0.5;
  palm.add(trunk);

  const frondGeo = trackGeo(new THREE.ConeGeometry(0.45, 2.8, 5));
  frondGeo.rotateX(Math.PI * 0.38);
  const fronds = 7;
  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * Math.PI * 2 + seed * 0.6;
    const frond = makeMesh(frondGeo, materials.floralHedgeFoliage, `${prefix}_frond_${f}`, false);
    frond.position.set(Math.sin(ang) * 1.15, height - 0.15, Math.cos(ang) * 1.15);
    frond.rotation.y = ang;
    palm.add(frond);
  }
  return palm;
}

export interface StPatricksCompoundContext {
  parishBuildings?: ProcessedBuilding[];
  roads?: ProcessedRoad[];
}

function distToPolygonEdgeXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): number {
  let minDist = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const d = distToSegmentXZ(pt, ring[i], ring[(i + 1) % ring.length]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function distToBuildingFootprintXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): number {
  if (pointInPolygonXZ(pt, ring)) return 0;
  return distToPolygonEdgeXZ(pt, ring);
}

/**
 * Reconstructs St. Patrick's Cathedral Compound (`way/681523987`) for SP-10:
 * - Warm compacted ochre-sandy courtyard earth matching Saddar photographs
 * - Ground-hugging Carrara/stone Monument apron (way/681523988) + terracotta front stair threshold
 * - Broad West Cathedral Forecourt + axial terracotta processional runner linking Monument to Cathedral steps
 * - Tight 1.15m Cathedral side/rear plinth apron & green cylindrical planters (zero protruding 4.2m slabs/discs)
 * - Grounded North Driveway to Pastoral Hall (`way/531453834`), North Gate walk, SE Gate walk, and SW Gate walk (`way/681523990`)
 * - Aligned NW fenced garden with South pedestrian gate, Our Lady of Lourdes Grotto & white Calvary Cross
 * - Sandstone perimeter dwarf walls + iron pickets (skipping shared building footprints) & 3 real hinged wrought-iron gateways
 * - Sightline-safe mature Neem & Date Palm trees + quadrant/forecourt courtyard lamps
 */
export function buildStPatricksCompound(
  lu: ProcessedLandUse,
  cathedral: ProcessedBuilding | undefined,
  monument: ProcessedBuilding | undefined,
  materials: HeritageMaterials,
  castShadows: boolean,
  context?: StPatricksCompoundContext,
): StPatricksBuildResult {
  const group = new THREE.Group();
  group.name = 'hero_st_patricks_compound';
  const geometries: THREE.BufferGeometry[] = [];
  const extraMaterials: THREE.Material[] = [];
  const compoundGates: StPatricksHingedGateRig[] = [];
  let compoundBenches: EmpressBenchRig[] = [];
  let compoundPlaques: EmpressPlaqueRig[] = [];
  let grottoCandleRack: StPatricksCandleRackRig | null = null;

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

  const clean = cleanOpenRing(lu.pointsLocal);
  if (clean.length < 3) {
    return { group, geometries };
  }

  // 1. Warm compacted sandy courtyard earth ground covering way/681523987 (top y = 0.080m)
  const groundGeo = createExtrudedFootprintGeometry(clean, 0.08, { baseY: 0.0, uvScale: 0.14 });
  if (groundGeo) {
    group.add(makeMesh(trackGeo(groundGeo), materials.cathedralCourtyardEarth, 'st_patricks_compound_ground', false));
  }

  const monumentCenter = monument?.centroidLocal ?? { x: 487.38, z: 67.23 };
  const cathedralCenter = cathedral?.centroidLocal ?? { x: 541.89, z: 43.35 };
  const catClean = cathedral && cathedral.footprintLocal.length >= 3 ? cleanOpenRing(cathedral.footprintLocal) : [];
  const westPortal = resolveCathedralWestPortalPoint(cathedral);
  const resolvedFrame = catClean.length >= 3 ? resolveCathedralWestAxisFrame(catClean, monumentCenter) : null;

  // Authoritative Cathedral longitudinal/transverse frame
  const fallbackDx = cathedralCenter.x - monumentCenter.x;
  const fallbackDz = cathedralCenter.z - monumentCenter.z;
  const fallbackLen = Math.max(1e-4, Math.hypot(fallbackDx, fallbackDz));
  const ux = resolvedFrame?.ux ?? fallbackDx / fallbackLen;
  const uz = resolvedFrame?.uz ?? fallbackDz / fallbackLen;
  const sx = -uz; // +South (right side facing East along nave)
  const sz = ux;
  const catYaw = resolvedFrame?.yaw ?? Math.atan2(-uz, ux);
  const westMidX = resolvedFrame?.westMidX ?? westPortal.x;
  const westMidZ = resolvedFrame?.westMidZ ?? westPortal.z;

  const toCat = (x: number, z: number): { u: number; v: number } => ({
    u: (x - westMidX) * ux + (z - westMidZ) * uz,
    v: (x - westMidX) * sx + (z - westMidZ) * sz,
  });
  const fromCat = (u: number, v: number): LocalPoint2D => ({
    x: westMidX + u * ux + v * sx,
    z: westMidZ + u * uz + v * sz,
  });

  // Authoritative Monument frame (+Z_ctk faces WSW away from Cathedral toward Saint Patrick St)
  const ctkToCatX = westPortal.x - monumentCenter.x;
  const ctkToCatZ = westPortal.z - monumentCenter.z;
  const ctkToCatLen = Math.max(1e-4, Math.hypot(ctkToCatX, ctkToCatZ));
  const ctkFrontX = -ctkToCatX / ctkToCatLen;
  const ctkFrontZ = -ctkToCatZ / ctkToCatLen;
  const ctkYaw = Math.atan2(ctkFrontX, ctkFrontZ);
  const ctkToWorld = (lx: number, lz: number): LocalPoint2D => ({
    x: monumentCenter.x + lx * Math.cos(ctkYaw) + lz * Math.sin(ctkYaw),
    z: monumentCenter.z - lx * Math.sin(ctkYaw) + lz * Math.cos(ctkYaw),
  });
  const ctkFrontFoot = ctkToWorld(0, 13.73);
  const ctkRearFoot = ctkToWorld(0, -14.57);

  const parishBuildings = context?.parishBuildings ?? [];
  const parishRings = parishBuildings
    .map((b) => ({ id: b.osmId, ring: cleanOpenRing(b.footprintLocal), building: b }))
    .filter((entry) => entry.ring.length >= 3);

  const addCurbedPathSegment = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    width: number,
    topY: number,
    mat: THREE.Material,
    name: string,
    options?: { addCurbs?: boolean; curbMat?: THREE.Material; curbH?: number },
  ) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.6) return;
    const yaw = Math.atan2(dx, dz);
    const thick = Math.max(0.02, topY - 0.068);
    const slab = makeMesh(trackGeo(createBoxGeometryWorldUV(width, thick, len, 0.24)), mat, name, false);
    slab.position.set((ax + bx) * 0.5, topY - thick * 0.5, (az + bz) * 0.5);
    slab.rotation.y = yaw;
    group.add(slab);

    if (options?.addCurbs !== false) {
      const curbH = options?.curbH ?? 0.075;
      const curbTop = Math.max(topY + 0.024, 0.132);
      const curbGeo = trackGeo(createBoxGeometryWorldUV(0.22, curbH, len, 0.26));
      const cMat = options?.curbMat ?? materials.cathedralCarvedSandstone;
      const pX = Math.cos(yaw);
      const pZ = -Math.sin(yaw);
      for (const side of [-1, 1]) {
        const off = side * (width * 0.5 + 0.11);
        const curb = makeMesh(curbGeo, cMat, `${name}_curb_${side > 0 ? 'R' : 'L'}`, false);
        curb.position.set((ax + bx) * 0.5 + pX * off, curbTop - curbH * 0.5, (az + bz) * 0.5 + pZ * off);
        curb.rotation.y = yaw;
        group.add(curb);
      }
    }
  };

  // 2. Ground-hugging circular Monument plaza apron (R = 16.5m, top = 0.104m) & front brick stair forecourt
  const plazaRadius = 16.5;
  const monumentPlazaGeo = trackGeo(new THREE.CylinderGeometry(plazaRadius, plazaRadius + 0.28, 0.036, 40));
  const monumentPlaza = makeMesh(monumentPlazaGeo, materials.parkStonePath, 'st_patricks_monument_plaza_apron', false);
  monumentPlaza.position.set(monumentCenter.x, 0.086, monumentCenter.z);
  group.add(monumentPlaza);

  const curbRingGeo = trackGeo(new THREE.CylinderGeometry(plazaRadius + 0.42, plazaRadius + 0.52, 0.042, 40));
  const curbRing = makeMesh(curbRingGeo, materials.urbanStoneApron, 'st_patricks_monument_plaza_curb', false);
  curbRing.position.set(monumentCenter.x, 0.082, monumentCenter.z);
  group.add(curbRing);

  // Red-brick forecourt threshold directly at Monument front grand steps (matching reference photo)
  const frontBrickStart = ctkToWorld(0, 13.45);
  const frontBrickEnd = ctkToWorld(0, 17.65);
  addCurbedPathSegment(
    frontBrickStart.x,
    frontBrickStart.z,
    frontBrickEnd.x,
    frontBrickEnd.z,
    11.4,
    0.11,
    materials.redSandstoneTrim,
    'st_patricks_monument_front_brick_apron',
    { addCurbs: true, curbMat: materials.cathedralCarvedSandstone, curbH: 0.07 },
  );

  // 3. Cathedral West Forecourt Plaza & Processional Brick Runner
  // Broad paved rectangular West forecourt meeting Monument East apron (u = -16.8) and West steps (u = -0.35)
  const forecourtStart = fromCat(-16.8, 0);
  const forecourtEnd = fromCat(-0.35, 0);
  addCurbedPathSegment(
    forecourtStart.x,
    forecourtStart.z,
    forecourtEnd.x,
    forecourtEnd.z,
    20.4,
    0.1,
    materials.urbanStoneApron,
    'st_patricks_west_forecourt',
    { addCurbs: false },
  );
  // Continuous South forecourt curb + split North forecourt curb leaving clear driveway throat (u = -13.8..-8.4)
  for (const [cTag, uA, uB, vC] of [
    ['S', -16.8, -0.35, 10.31],
    ['NW', -16.8, -13.9, -10.31],
    ['NE', -8.3, -0.35, -10.31],
  ] as const) {
    const fcA = fromCat(uA, vC);
    const fcB = fromCat(uB, vC);
    const fcLen = Math.hypot(fcB.x - fcA.x, fcB.z - fcA.z);
    if (fcLen > 0.4) {
      const fcCurb = makeMesh(
        trackGeo(createBoxGeometryWorldUV(0.22, 0.072, fcLen, 0.26)),
        materials.cathedralCarvedSandstone,
        `st_patricks_west_forecourt_curb_${cTag}`,
        false,
      );
      fcCurb.position.set((fcA.x + fcB.x) * 0.5, 0.096, (fcA.z + fcB.z) * 0.5);
      fcCurb.rotation.y = Math.atan2(fcB.x - fcA.x, fcB.z - fcA.z);
      group.add(fcCurb);
    }
  }

  // Central terracotta/brick processional runner linking Monument rear East stairs straight to Cathedral central West steps
  const catWestStepsFoot = fromCat(-2.36, 0);
  addCurbedPathSegment(
    ctkRearFoot.x,
    ctkRearFoot.z,
    catWestStepsFoot.x,
    catWestStepsFoot.z,
    4.8,
    0.111,
    materials.redSandstoneTrim,
    'st_patricks_processional_walk',
    { addCurbs: false },
  );
  // Explicit border curbs matching named test/material expectations
  const procDx = catWestStepsFoot.x - ctkRearFoot.x;
  const procDz = catWestStepsFoot.z - ctkRearFoot.z;
  const procLen = Math.max(2, Math.hypot(procDx, procDz));
  const procYaw = Math.atan2(procDx, procDz);
  const walkCurbGeo = trackGeo(createBoxGeometryWorldUV(0.24, 0.08, procLen, 0.26));
  for (const side of [-2.52, 2.52]) {
    const curb = makeMesh(walkCurbGeo, materials.cathedralCarvedSandstone, `st_patricks_walk_curb_${side > 0 ? 'R' : 'L'}`, false);
    curb.position.set(
      (ctkRearFoot.x + catWestStepsFoot.x) * 0.5 + Math.cos(procYaw) * side,
      0.102,
      (ctkRearFoot.z + catWestStepsFoot.z) * 0.5 - Math.sin(procYaw) * side,
    );
    curb.rotation.y = procYaw;
    group.add(curb);
  }

  // Resolve real OSM compound entrance coordinates from perimeter vertices & adjacent roads/paths
  const resolveNearestCompoundVertex = (target: LocalPoint2D): { idx: number; pt: LocalPoint2D } => {
    let bestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < clean.length; i++) {
      const d = Math.hypot(clean[i].x - target.x, clean[i].z - target.z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    return { idx: bestIdx, pt: clean[bestIdx] };
  };

  // SW Main Gate vertex aligns with Saint Patrick St / Clerk St / way/681523990 intersection
  const path681523990 = context?.roads?.find((r) => r.osmId === 'way/681523990');
  const swGateTarget =
    path681523990 && path681523990.pointsLocal.length >= 2
      ? path681523990.pointsLocal.reduce((best, p) =>
          Math.hypot(p.x - 438.85, p.z - 85.03) < Math.hypot(best.x - 438.85, best.z - 85.03) ? p : best,
        )
      : { x: 438.85, z: 85.03 };
  const swCorner = resolveNearestCompoundVertex(swGateTarget);
  const swGatePt = swCorner.pt;

  // (a) SW Gate Walk (Saint Patrick Street -> Monument front stair brick forecourt)
  const swVecX = ctkFrontFoot.x - swGatePt.x;
  const swVecZ = ctkFrontFoot.z - swGatePt.z;
  const swDist = Math.max(4, Math.hypot(swVecX, swVecZ));
  const swUx = swVecX / swDist;
  const swUz = swVecZ / swDist;
  const swWalkStart = { x: swGatePt.x - swUx * 1.4, z: swGatePt.z - swUz * 1.4 };
  const swWalkEnd = { x: ctkFrontFoot.x - swUx * 3.1, z: ctkFrontFoot.z - swUz * 3.1 };
  addCurbedPathSegment(
    swWalkStart.x,
    swWalkStart.z,
    swWalkEnd.x,
    swWalkEnd.z,
    5.4,
    0.103,
    materials.parkStonePath,
    'st_patricks_west_gate_walk',
    { addCurbs: true, curbMat: materials.cathedralCarvedSandstone, curbH: 0.072 },
  );

  // North Gate anchor (mid-edge facing Mubarak Shaheed Road)
  const mubarakEdgeIdx = (() => {
    let bestI = 2;
    let bestScore = Infinity;
    for (let i = 0; i < clean.length; i++) {
      const a = clean[i];
      const b = clean[(i + 1) % clean.length];
      const mid = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 16) continue;
      const d = Math.hypot(mid.x - 530, mid.z + 41.5);
      if (d < bestScore) {
        bestScore = d;
        bestI = i;
      }
    }
    return bestI;
  })();
  const northEdgeA = clean[mubarakEdgeIdx];
  const northEdgeB = clean[(mubarakEdgeIdx + 1) % clean.length];
  const northGateT = 0.48;
  const northGatePt: LocalPoint2D = {
    x: northEdgeA.x + (northEdgeB.x - northEdgeA.x) * northGateT,
    z: northEdgeA.z + (northEdgeB.z - northEdgeA.z) * northGateT,
  };

  // SE Parish / St. Joseph's Gate anchor (mid-edge facing St. Joseph's Convent passage)
  const seEdgeIdx = (() => {
    let bestI = 11;
    let bestScore = Infinity;
    for (let i = 0; i < clean.length; i++) {
      const a = clean[i];
      const b = clean[(i + 1) % clean.length];
      const mid = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 12) continue;
      const d = Math.hypot(mid.x - 575.8, mid.z - 71.2);
      if (d < bestScore) {
        bestScore = d;
        bestI = i;
      }
    }
    return bestI;
  })();
  const seEdgeA = clean[seEdgeIdx];
  const seEdgeB = clean[(seEdgeIdx + 1) % clean.length];
  const seGatePt: LocalPoint2D = {
    x: (seEdgeA.x + seEdgeB.x) * 0.5,
    z: (seEdgeA.z + seEdgeB.z) * 0.5,
  };

  // (b) North Cathedral Driveway running East from West Forecourt -> Pastoral Hall (way/531453834)
  const pastoralHall = parishBuildings.find((b) => b.osmId === 'way/531453834');
  let northDriveEndU = 67.2;
  if (pastoralHall && pastoralHall.footprintLocal.length >= 3) {
    const minU = Math.min(...pastoralHall.footprintLocal.map((p) => toCat(p.x, p.z).u));
    if (Number.isFinite(minU) && minU > 45 && minU < 90) {
      northDriveEndU = minU + 0.3;
    }
  }
  const ndStart = fromCat(-13.8, -17.5);
  const ndEnd = fromCat(northDriveEndU - 6.75, -17.5);
  addCurbedPathSegment(
    ndStart.x,
    ndStart.z,
    ndEnd.x,
    ndEnd.z,
    5.4,
    0.101,
    materials.urbanStoneApron,
    'st_patricks_north_driveway',
    { addCurbs: true, curbMat: materials.cathedralCarvedSandstone, curbH: 0.068 },
  );
  // North Forecourt spur linking West Forecourt north curb smoothly into North Driveway
  const ndSpurA = fromCat(-11.1, -10.15);
  const ndSpurB = fromCat(-11.1, -14.85);
  addCurbedPathSegment(ndSpurA.x, ndSpurA.z, ndSpurB.x, ndSpurB.z, 5.4, 0.101, materials.urbanStoneApron, 'st_patricks_north_driveway_link', {
    addCurbs: false,
  });

  // Pastoral Hall West Verandah Forecourt Pad connecting North Driveway cleanly to Pastoral Hall entrance
  const phPadA = fromCat(northDriveEndU - 6.8, -22.5);
  const phPadB = fromCat(northDriveEndU + 0.2, -22.5);
  addCurbedPathSegment(phPadA.x, phPadA.z, phPadB.x, phPadB.z, 13.5, 0.102, materials.parkStonePath, 'st_patricks_pastoral_apron', {
    addCurbs: false,
  });

  // (c) North Gate Walk (Mubarak Shaheed Road -> North Cathedral Driveway)
  const ngCat = toCat(northGatePt.x, northGatePt.z);
  const ngJoin = fromCat(ngCat.u, -20.2);
  const ngOutX = -(northEdgeB.z - northEdgeA.z) / Math.max(1e-4, Math.hypot(northEdgeB.x - northEdgeA.x, northEdgeB.z - northEdgeA.z));
  const ngOutZ = (northEdgeB.x - northEdgeA.x) / Math.max(1e-4, Math.hypot(northEdgeB.x - northEdgeA.x, northEdgeB.z - northEdgeA.z));
  const ngOutsideSign = polygonSignedAreaXZ(clean) >= 0 ? -1 : 1;
  const ngStart = {
    x: northGatePt.x + ngOutX * ngOutsideSign * 1.4,
    z: northGatePt.z + ngOutZ * ngOutsideSign * 1.4,
  };
  addCurbedPathSegment(
    ngStart.x,
    ngStart.z,
    ngJoin.x,
    ngJoin.z,
    4.2,
    0.102,
    materials.parkStonePath,
    'st_patricks_north_gate_walk',
    { addCurbs: true, curbMat: materials.cathedralCarvedSandstone, curbH: 0.068 },
  );

  // (d) SE Parish Gate Walk (SE Gate -> South-East courtyard approach)
  const seInnerTarget = fromCat(43.0, 21.5);
  const seInX = seInnerTarget.x - seGatePt.x;
  const seInZ = seInnerTarget.z - seGatePt.z;
  const seInLen = Math.max(2, Math.hypot(seInX, seInZ));
  addCurbedPathSegment(
    seGatePt.x - (seInX / seInLen) * 1.0,
    seGatePt.z - (seInZ / seInLen) * 1.0,
    seInnerTarget.x,
    seInnerTarget.z,
    3.4,
    0.102,
    materials.parkStonePath,
    'st_patricks_se_gate_walk',
    { addCurbs: true, curbMat: materials.cathedralCarvedSandstone, curbH: 0.065 },
  );

  // 4. Tight 1.15m Cathedral Perimeter Plinth Apron & Green Courtyard Planters (Side/Rear Elevations)
  if (catClean.length >= 3) {
    const catEdges = extractPrecinctEdges(catClean, 1.5);
    const apronW = 1.15;
    catEdges.forEach((edge, i) => {
      const midCat = toCat(edge.midX, edge.midZ);
      // West facade (u < 0.8) & West Tower outer fronts already sit on the 20.4m paved West Forecourt
      const facesWestForecourt = edge.outX * (-ux) + edge.outZ * (-uz) > 0.65 && midCat.u < 2.0;
      if (facesWestForecourt) return;
      const slabGeo = trackGeo(createBoxGeometryWorldUV(edge.len + 0.16, 0.028, apronW, 0.24));
      const slab = makeMesh(slabGeo, materials.urbanStoneApron, `st_patricks_cathedral_apron_${i}`, false);
      slab.position.set(
        edge.midX + edge.outX * (apronW * 0.5 - 0.05),
        0.088,
        edge.midZ + edge.outZ * (apronW * 0.5 - 0.05),
      );
      slab.rotation.y = edge.yaw;
      group.add(slab);
    });

    // Potted green cylindrical courtyard planters lining the South & North aisle plinth curbs (plus Monument front cheeks)
    const potGeo = trackGeo(new THREE.CylinderGeometry(0.35, 0.26, 0.56, 12));
    const plantGeo = trackGeo(new THREE.DodecahedronGeometry(0.5, 1));
    const placePlanter = (px: number, pz: number, baseY: number, tag: string) => {
      const pot = makeMesh(potGeo, materials.empressParkMastGreen, `st_patricks_planter_pot_${tag}`, false);
      pot.position.set(px, baseY + 0.28, pz);
      const shrub = makeMesh(plantGeo, materials.floralHedgeFoliage, `st_patricks_planter_shrub_${tag}`, false);
      shrub.position.set(px, baseY + 0.78, pz);
      group.add(pot, shrub);
    };

    for (const [sideIdx, sideSign] of [-1, 1].entries()) {
      for (let b = 0; b < 5; b++) {
        const uPos = 7.4 + b * 5.65;
        const p = fromCat(uPos, sideSign * 8.65);
        placePlanter(p.x, p.z, 0.102, `${sideIdx}_${b}`);
      }
      // Corner planters flanking the Cathedral West Forecourt front corners
      const fcCorner = fromCat(-2.6, sideSign * 9.55);
      placePlanter(fcCorner.x, fcCorner.z, 0.104, `fc_${sideIdx}`);
    }
    // Planters flanking Monument front stair cheeks cleanly outside front brick threshold curbs
    for (const [mIdx, sideSign] of [-1, 1].entries()) {
      const mp = ctkToWorld(sideSign * 6.55, 13.75);
      placePlanter(mp.x, mp.z, 0.104, `ctk_${mIdx}`);
    }
  }

  // 5. Aligned Northwest Fenced Garden Lawn + South Pedestrian Gate + Lourdes Grotto + White Calvary Cross
  const gardenCenterU = 12.0;
  const gardenCenterV = -32.2;
  const gardenCenter = fromCat(gardenCenterU, gardenCenterV);
  if (pointInPolygonXZ(gardenCenter, clean)) {
    const gardenGroup = new THREE.Group();
    gardenGroup.name = 'st_patricks_nw_garden';
    gardenGroup.position.set(gardenCenter.x, 0.08, gardenCenter.z);
    gardenGroup.rotation.y = catYaw;
    group.add(gardenGroup);

    const lawnW = 27.0;
    const lawnD = 17.6;
    // Turf slab (y: 0.0 .. 0.12 -> top 0.200m in world) framed cleanly by 4 non-overlapping perimeter sandstone curbs
    const lawnGeo = trackGeo(createBoxGeometryWorldUV(lawnW, 0.12, lawnD, 0.14));
    const lawn = makeMesh(lawnGeo, materials.parkLawnTurf, 'st_patricks_nw_lawn_turf', false);
    lawn.position.y = 0.06;
    gardenGroup.add(lawn);

    const curbW = 0.34;
    const curbH = 0.16;
    const curbXGeo = trackGeo(createBoxGeometryWorldUV(lawnW + curbW * 2, curbH, curbW, 0.24));
    const curbZGeo = trackGeo(createBoxGeometryWorldUV(curbW, curbH, lawnD, 0.24));
    for (const szSide of [-lawnD * 0.5 - curbW * 0.5, lawnD * 0.5 + curbW * 0.5]) {
      const c = makeMesh(curbXGeo, materials.cathedralGoldenSandstone, `st_patricks_nw_curb_z_${szSide > 0 ? 'S' : 'N'}`, false);
      c.position.set(0, curbH * 0.5, szSide);
      gardenGroup.add(c);
    }
    for (const sxSide of [-lawnW * 0.5 - curbW * 0.5, lawnW * 0.5 + curbW * 0.5]) {
      const c = makeMesh(curbZGeo, materials.cathedralGoldenSandstone, `st_patricks_nw_curb_x_${sxSide > 0 ? 'E' : 'W'}`, false);
      c.position.set(sxSide, curbH * 0.5, 0);
      gardenGroup.add(c);
    }

    // Diagonal brick garden accent walkway & Shrine linking walk inside NW Garden (matching aerial reference)
    const walkInGarden = makeMesh(
      trackGeo(createBoxGeometryWorldUV(2.6, 0.03, lawnD * 0.72, 0.26)),
      materials.redSandstoneTrim,
      'st_patricks_nw_garden_walk_in',
      false,
    );
    walkInGarden.position.set(-2.0, 0.125, 2.2);
    const crossWalkInGarden = makeMesh(
      trackGeo(createBoxGeometryWorldUV(13.2, 0.03, 2.2, 0.26)),
      materials.redSandstoneTrim,
      'st_patricks_nw_garden_walk_cross',
      false,
    );
    crossWalkInGarden.position.set(-1.0, 0.126, 0.4);
    gardenGroup.add(walkInGarden, crossWalkInGarden);

    // Connecting external stone walkway across verge from North Driveway (v=-20.2) into NW Garden South Gate (v=-23.4)
    const gEntryWorldA = fromCat(gardenCenterU - 2.0, -20.2);
    const gEntryWorldB = fromCat(gardenCenterU - 2.0, -23.5);
    addCurbedPathSegment(gEntryWorldA.x, gEntryWorldA.z, gEntryWorldB.x, gEntryWorldB.z, 3.2, 0.108, materials.parkStonePath, 'st_patricks_nw_garden_walk', {
      addCurbs: true,
      curbMat: materials.cathedralCarvedSandstone,
      curbH: 0.068,
    });

    // Full 4-sided wrought-iron garden railing + posts + South Pedestrian Gate (opening at local x = -2.0, width = 3.2m)
    const gPostGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.98, 0.14));
    const gPicketGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.86, 0.045));
    const gGateCenterX = -2.0;
    const gGateHalfW = 1.6;
    const gSouthZ = lawnD * 0.5 + 0.16;
    const gNorthZ = -lawnD * 0.5 - 0.16;
    const gWestX = -lawnW * 0.5 - 0.16;
    const gEastX = lawnW * 0.5 + 0.16;

    const addGardenFenceSpan = (ax: number, az: number, bx: number, bz: number, tag: string) => {
      const spanLen = Math.hypot(bx - ax, bz - az);
      if (spanLen < 0.8) return;
      const yawSpan = Math.atan2(bx - ax, bz - az);
      const midX = (ax + bx) * 0.5;
      const midZ = (az + bz) * 0.5;
      const spanGrp = new THREE.Group();
      spanGrp.position.set(midX, 0.14, midZ);
      spanGrp.rotation.y = yawSpan - Math.PI / 2;
      gardenGroup.add(spanGrp);

      const railGeo = trackGeo(new THREE.BoxGeometry(spanLen, 0.048, 0.055));
      const topR = makeMesh(railGeo, materials.wroughtIron, `st_patricks_nw_rail_top_${tag}`, false);
      topR.position.y = 0.9;
      const botR = makeMesh(railGeo, materials.wroughtIron, `st_patricks_nw_rail_bot_${tag}`, false);
      botR.position.y = 0.16;
      spanGrp.add(topR, botR);

      const postCount = Math.max(2, Math.round(spanLen / 3.2) + 1);
      for (let p = 0; p < postCount; p++) {
        const px = -spanLen * 0.5 + (p / Math.max(1, postCount - 1)) * spanLen;
        const post = makeMesh(gPostGeo, materials.wroughtIron, `st_patricks_nw_post_${tag}_${p}`, false);
        post.position.set(px, 0.49, 0);
        spanGrp.add(post);
      }
      const picketCount = Math.min(36, Math.max(4, Math.floor(spanLen / 0.45)));
      for (let k = 0; k < picketCount; k++) {
        const kx = -spanLen * 0.48 + (k / Math.max(1, picketCount - 1)) * (spanLen * 0.96);
        const picket = makeMesh(gPicketGeo, materials.wroughtIron, `st_patricks_nw_picket_${tag}_${k}`, false);
        picket.position.set(kx, 0.52, 0);
        spanGrp.add(picket);
      }
    };

    addGardenFenceSpan(gWestX, gNorthZ, gEastX, gNorthZ, 'N');
    addGardenFenceSpan(gWestX, gNorthZ, gWestX, gSouthZ, 'W');
    addGardenFenceSpan(gEastX, gNorthZ, gEastX, gSouthZ, 'E');
    addGardenFenceSpan(gWestX, gSouthZ, gGateCenterX - gGateHalfW, gSouthZ, 'SL');
    addGardenFenceSpan(gGateCenterX + gGateHalfW, gSouthZ, gEastX, gSouthZ, 'SR');

    // Open hinged iron pedestrian gate leaves at NW Garden South Gate (with brass latch bar & drop-bolt)
    const nwGateLeaves: StPatricksHingedGateRig['leaves'] = [];
    const nwLatchGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.045, 0.075));
    const nwDropBoltGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 6));
    for (const [gIdx, hingeX] of [
      [0, gGateCenterX - gGateHalfW],
      [1, gGateCenterX + gGateHalfW],
    ] as const) {
      const leafW = gGateHalfW - 0.08;
      const openYaw = gIdx === 0 ? 1.25 : -1.25;
      const gLeaf = new THREE.Group();
      gLeaf.name = `st_patricks_nw_gate_leaf_${gIdx}`;
      gLeaf.position.set(hingeX, 0.14, gSouthZ);
      gLeaf.rotation.y = openYaw;
      gardenGroup.add(gLeaf);

      const dirSign = gIdx === 0 ? 1 : -1;
      const rail = makeMesh(trackGeo(new THREE.BoxGeometry(leafW, 0.045, 0.05)), materials.wroughtIron, `st_patricks_nw_gleaf_top_${gIdx}`, false);
      rail.position.set(dirSign * leafW * 0.5, 0.9, 0);
      const bot = makeMesh(trackGeo(new THREE.BoxGeometry(leafW, 0.045, 0.05)), materials.wroughtIron, `st_patricks_nw_gleaf_bot_${gIdx}`, false);
      bot.position.set(dirSign * leafW * 0.5, 0.16, 0);
      const latch = makeMesh(nwLatchGeo, materials.agedBrass, `st_patricks_nw_gleaf_latch_${gIdx}`, false);
      latch.position.set(dirSign * (leafW - 0.06), 0.72, 0.03);
      const dropBolt = makeMesh(nwDropBoltGeo, materials.wroughtIron, `st_patricks_nw_gleaf_bolt_${gIdx}`, false);
      dropBolt.position.set(dirSign * (leafW - 0.08), 0.21, 0.035);
      gLeaf.add(rail, bot, latch, dropBolt);
      for (let b = 0; b <= 5; b++) {
        const bx = dirSign * (0.06 + (b / 5) * (leafW - 0.12));
        const bar = makeMesh(gPicketGeo, materials.wroughtIron, `st_patricks_nw_gleaf_bar_${gIdx}_${b}`, false);
        bar.position.set(bx, 0.52, 0);
        gLeaf.add(bar);
      }
      nwGateLeaves.push({
        pivot: gLeaf,
        closedAngleRad: 0,
        openAngleRad: openYaw,
      });
    }
    const nwGateWorld = {
      x: gardenCenter.x + gGateCenterX * Math.cos(catYaw) + gSouthZ * Math.sin(catYaw),
      y: 1.05,
      z: gardenCenter.z - gGateCenterX * Math.sin(catYaw) + gSouthZ * Math.cos(catYaw),
    };
    compoundGates.push({
      id: 'stpat_gate_nw_garden',
      label: 'NW Garden & Grotto Gate',
      colliderId: 'col_stpat_gate_nw_garden',
      defaultOpen: true,
      leaves: nwGateLeaves,
      worldAnchor: nwGateWorld,
    });

    // Our Lady of Lourdes Stone Grotto Shrine
    const grotto = new THREE.Group();
    grotto.name = 'st_patricks_lourdes_grotto';
    grotto.position.set(4.5, 0.12, -2.5);
    gardenGroup.add(grotto);

    const gPlinth = makeMesh(trackGeo(createBoxGeometryWorldUV(5.8, 0.3, 3.8, 0.24)), materials.urbanStoneApron, 'grotto_plinth', false);
    gPlinth.position.y = 0.15;
    const gShellGeo = trackGeo(new THREE.CylinderGeometry(2.45, 2.65, 2.35, 16, 1, false, 0, Math.PI));
    gShellGeo.rotateZ(Math.PI / 2);
    gShellGeo.rotateY(Math.PI / 2);
    const gArchVault = makeMesh(gShellGeo, materials.modernConcreteFacade, 'grotto_arch_vault', castShadows);
    gArchVault.position.set(0, 2.45, -0.15);
    const gWallL = makeMesh(trackGeo(createBoxGeometryWorldUV(1.15, 2.25, 2.25, 0.26)), materials.modernConcreteFacade, 'grotto_pier_L', castShadows);
    gWallL.position.set(-1.95, 1.42, -0.15);
    const gWallR = makeMesh(trackGeo(createBoxGeometryWorldUV(1.15, 2.25, 2.25, 0.26)), materials.modernConcreteFacade, 'grotto_pier_R', castShadows);
    gWallR.position.set(1.95, 1.42, -0.15);
    const gBackWall = makeMesh(trackGeo(createBoxGeometryWorldUV(3.1, 2.4, 0.65, 0.26)), materials.darkGranitePlinth, 'grotto_rock_back', castShadows);
    gBackWall.position.set(0, 1.5, -0.95);
    const gNicheShadow = makeMesh(trackGeo(new THREE.CylinderGeometry(1.38, 1.42, 0.45, 14)), materials.archInteriorShadow, 'grotto_niche_back', false);
    gNicheShadow.rotation.x = Math.PI / 2;
    gNicheShadow.position.set(0, 2.2, -0.52);
    const gStatueBody = makeMesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.36, 1.5, 10)), materials.cathedralMarblePodium, 'grotto_statue_body', false);
    gStatueBody.position.set(0, 1.38, 0.05);
    const gStatueHead = makeMesh(trackGeo(new THREE.SphereGeometry(0.18, 10, 8)), materials.cathedralMarblePodium, 'grotto_statue_head', false);
    gStatueHead.position.set(0, 2.28, 0.05);
    const gCrossV = makeMesh(trackGeo(new THREE.BoxGeometry(0.12, 0.72, 0.12)), materials.cathedralMarblePodium, 'grotto_cross_v', false);
    gCrossV.position.set(0, 5.2, -0.15);
    const gCrossH = makeMesh(trackGeo(new THREE.BoxGeometry(0.44, 0.11, 0.12)), materials.cathedralMarblePodium, 'grotto_cross_h', false);
    gCrossH.position.set(0, 5.34, -0.15);
    grotto.add(gPlinth, gArchVault, gWallL, gWallR, gBackWall, gNicheShadow, gStatueBody, gStatueHead, gCrossV, gCrossH);

    // Freestanding White Calvary Cross Monument on square stone pad (clearly visible from North Driveway)
    const calvary = new THREE.Group();
    calvary.name = 'st_patricks_calvary_cross';
    calvary.position.set(-7.5, 0.12, 0.5);
    gardenGroup.add(calvary);

    const cPad = makeMesh(trackGeo(createBoxGeometryWorldUV(3.4, 0.24, 3.4, 0.24)), materials.urbanStoneApron, 'calvary_pad', false);
    cPad.position.y = 0.12;
    const cPlinth = makeMesh(trackGeo(createBoxGeometryWorldUV(1.6, 1.25, 1.6, 0.26)), materials.cathedralMarblePodium, 'calvary_plinth', castShadows);
    cPlinth.position.y = 0.86;
    const cShaft = makeMesh(trackGeo(new THREE.BoxGeometry(0.28, 3.1, 0.28)), materials.cathedralMarblePodium, 'calvary_cross_v', castShadows);
    cShaft.position.y = 2.95;
    const cArm = makeMesh(trackGeo(new THREE.BoxGeometry(1.45, 0.26, 0.26)), materials.cathedralMarblePodium, 'calvary_cross_h', false);
    cArm.position.y = 3.65;
    calvary.add(cPad, cPlinth, cShaft, cArm);

    // Stage 3: Lourdes Grotto Interactive Candle Rack, NW Garden Benches & Heritage Plaques
    const gardenToWorld = (lx: number, ly: number, lz: number) => ({
      x: gardenCenter.x + lx * Math.cos(catYaw) + lz * Math.sin(catYaw),
      y: 0.08 + ly,
      z: gardenCenter.z - lx * Math.sin(catYaw) + lz * Math.cos(catYaw),
    });

    const candleBuilt = buildGrottoCandleRack({
      idPrefix: 'stpat_grotto',
      labelPrefix: 'Lourdes Grotto',
      localX: 4.5,
      localY: 0.42,
      localZ: -0.95,
      heritageMats: materials,
      toWorld: gardenToWorld,
    });
    gardenGroup.add(candleBuilt.rig.rackGroup);
    geometries.push(...candleBuilt.geometries);
    extraMaterials.push(...candleBuilt.materials);
    grottoCandleRack = candleBuilt.rig;

    const gardenProps = buildNwGardenBenchesAndPlaques({
      heritageMats: materials,
      toWorld: gardenToWorld,
    });
    gardenGroup.add(gardenProps.group);
    geometries.push(...gardenProps.geometries);
    extraMaterials.push(...gardenProps.materials);
    compoundBenches = gardenProps.benches;
    compoundPlaques = gardenProps.plaques;
  }

  // 6. Compound Sandstone Dwarf Wall, Pickets, Pier Caps & Real Hinged Wrought-Iron Gates
  const compoundEdges = extractPrecinctEdges(clean, 3.0);
  const pierGeo = trackGeo(createBoxGeometryWorldUV(0.56, 1.9, 0.56, 0.24));
  const pierCapGeo = trackGeo(createBoxGeometryWorldUV(0.66, 0.12, 0.66, 0.26));
  const gatePierGeo = trackGeo(createBoxGeometryWorldUV(0.96, 2.7, 0.96, 0.24));
  const gateCapGeo = trackGeo(new THREE.ConeGeometry(0.76, 0.74, 4));
  gateCapGeo.rotateY(Math.PI / 4);
  const picketGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.92, 0.05));
  const leafBarGeo = trackGeo(new THREE.BoxGeometry(0.045, 1.72, 0.045));
  const hingeCollarGeo = trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 8));

  const addWallSpan = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    yaw: number,
    outX: number,
    outZ: number,
    tag: string,
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1.2) return;
    const midX = (ax + bx) * 0.5 - outX * 0.2;
    const midZ = (az + bz) * 0.5 - outZ * 0.2;

    const wallGeo = trackGeo(createBoxGeometryWorldUV(len, 0.72, 0.36, 0.22));
    const wall = makeMesh(wallGeo, materials.cathedralGoldenSandstone, `st_patricks_cwall_${tag}`, false);
    wall.position.set(midX, 0.36, midZ);
    wall.rotation.y = yaw;
    const copingGeo = trackGeo(createBoxGeometryWorldUV(len + 0.06, 0.09, 0.44, 0.26));
    const coping = makeMesh(copingGeo, materials.cathedralCarvedSandstone, `st_patricks_cwall_cap_${tag}`, false);
    coping.position.set(midX, 0.75, midZ);
    coping.rotation.y = yaw;
    group.add(wall, coping);

    const fenceGrp = new THREE.Group();
    fenceGrp.position.set(midX, 0.78, midZ);
    fenceGrp.rotation.y = yaw;
    group.add(fenceGrp);

    const railGeo = trackGeo(new THREE.BoxGeometry(len, 0.055, 0.075));
    const topR = makeMesh(railGeo, materials.wroughtIron, `st_patricks_crail_${tag}`, false);
    topR.position.y = 0.88;
    const botR = makeMesh(railGeo, materials.wroughtIron, `st_patricks_crail_bot_${tag}`, false);
    botR.position.y = 0.14;
    fenceGrp.add(topR, botR);

    const piers = Math.max(1, Math.floor(len / 9.5));
    for (let p = 0; p <= piers; p++) {
      const px = -len * 0.48 + (p / piers) * (len * 0.96);
      const pier = makeMesh(pierGeo, materials.redSandstoneTrim, `st_patricks_cpier_${tag}_${p}`, false);
      pier.position.set(px, 0.21, 0);
      const cap = makeMesh(pierCapGeo, materials.cathedralCarvedSandstone, `st_patricks_cpier_cap_${tag}_${p}`, false);
      cap.position.set(px, 1.22, 0);
      fenceGrp.add(pier, cap);
    }

    const pickets = Math.min(44, Math.max(3, Math.floor(len / 0.75)));
    for (let k = 0; k < pickets; k++) {
      const kx = -len * 0.47 + (k / Math.max(1, pickets - 1)) * (len * 0.94);
      const bar = makeMesh(picketGeo, materials.wroughtIron, `st_patricks_cbar_${tag}_${k}`, false);
      bar.position.set(kx, 0.46, 0);
      fenceGrp.add(bar);
    }
  };

  // Builds two masonry gate piers + pyramidal caps + twin open hinged wrought-iron gate leaves across a portal
  const addArticulatedGateway = (
    pierLX: number,
    pierLZ: number,
    pierRX: number,
    pierRZ: number,
    inwardX: number,
    inwardZ: number,
    tag: string,
  ) => {
    const gateSpan = Math.hypot(pierRX - pierLX, pierRZ - pierLZ);
    const dirX = (pierRX - pierLX) / Math.max(1e-4, gateSpan);
    const dirZ = (pierRZ - pierLZ) / Math.max(1e-4, gateSpan);
    // closedYaw maps local +X (1, 0, 0) via Three.js rotateY(theta) -> (cos(theta), 0, -sin(theta)) = (dirX, dirZ)
    const closedYaw = Math.atan2(-dirZ, dirX);

    const gateLeaves: StPatricksHingedGateRig['leaves'] = [];
    const latchBarGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.055, 0.085));
    const dropBoltGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 6));
    for (const [gpIdx, px, pz] of [
      [0, pierLX, pierLZ],
      [1, pierRX, pierRZ],
    ] as const) {
      const gPier = makeMesh(gatePierGeo, materials.cathedralGoldenSandstone, `st_patricks_gate_pier_${tag}_${gpIdx}`, castShadows);
      gPier.position.set(px, 1.35, pz);
      gPier.rotation.y = closedYaw;
      const plinth = makeMesh(
        trackGeo(createBoxGeometryWorldUV(1.14, 0.36, 1.14, 0.24)),
        materials.redSandstoneTrim,
        `st_patricks_gate_plinth_${tag}_${gpIdx}`,
        false,
      );
      plinth.position.set(px, 0.18, pz);
      plinth.rotation.y = closedYaw;
      const collar = makeMesh(
        trackGeo(createBoxGeometryWorldUV(1.1, 0.16, 1.1, 0.26)),
        materials.cathedralCarvedSandstone,
        `st_patricks_gate_collar_${tag}_${gpIdx}`,
        false,
      );
      collar.position.set(px, 2.74, pz);
      collar.rotation.y = closedYaw;
      const gCap = makeMesh(gateCapGeo, materials.redSandstoneTrim, `st_patricks_gate_cap_${tag}_${gpIdx}`, false);
      gCap.position.set(px, 3.16, pz);
      gCap.rotation.y = closedYaw;
      group.add(plinth, gPier, collar, gCap);

      // Hinged wrought-iron gate leaf swinging wide open inward (~77 deg) so walkways remain unobstructed
      const clearSpan = Math.max(2.4, gateSpan - 1.05);
      const leafW = clearSpan * 0.48;
      const hingeX = px + dirX * (gpIdx === 0 ? 0.52 : -0.52);
      const hingeZ = pz + dirZ * (gpIdx === 0 ? 0.52 : -0.52);
      const leafDir = gpIdx === 0 ? 1 : -1;
      const swingMag = 1.34;
      const posRotYaw = closedYaw + swingMag;
      const negRotYaw = closedYaw - swingMag;
      const posDot = (leafDir * Math.cos(posRotYaw)) * inwardX + (leafDir * -Math.sin(posRotYaw)) * inwardZ;
      const negDot = (leafDir * Math.cos(negRotYaw)) * inwardX + (leafDir * -Math.sin(negRotYaw)) * inwardZ;
      const openYaw = posDot >= negDot ? posRotYaw : negRotYaw;

      const leafGrp = new THREE.Group();
      leafGrp.name = `st_patricks_gate_leaf_${tag}_${gpIdx}`;
      leafGrp.position.set(hingeX, 0.14, hingeZ);
      leafGrp.rotation.y = openYaw;
      group.add(leafGrp);

      // Vertical hinge stile, inner meeting stile, top/mid/bottom rails, latch bar, drop-bolt & diagonal brace
      const hingeStile = makeMesh(trackGeo(new THREE.BoxGeometry(0.08, 1.92, 0.08)), materials.wroughtIron, `st_patricks_gleaf_hst_${tag}_${gpIdx}`, castShadows);
      hingeStile.position.set(0, 0.96, 0);
      const meetStile = makeMesh(trackGeo(new THREE.BoxGeometry(0.075, 1.82, 0.075)), materials.wroughtIron, `st_patricks_gleaf_mst_${tag}_${gpIdx}`, false);
      meetStile.position.set(leafDir * leafW, 0.91, 0);
      const latchBar = makeMesh(latchBarGeo, materials.agedBrass, `st_patricks_gleaf_latch_${tag}_${gpIdx}`, false);
      latchBar.position.set(leafDir * (leafW - 0.08), 1.02, 0.04);
      const dropBolt = makeMesh(dropBoltGeo, materials.wroughtIron, `st_patricks_gleaf_bolt_${tag}_${gpIdx}`, false);
      dropBolt.position.set(leafDir * (leafW - 0.1), 0.31, 0.045);
      leafGrp.add(hingeStile, meetStile, latchBar, dropBolt);

      for (const hy of [0.36, 1.56]) {
        const collarMesh = makeMesh(hingeCollarGeo, materials.wroughtIron, `st_patricks_gleaf_hinge_${tag}_${gpIdx}_${hy}`, false);
        collarMesh.position.set(0, hy, 0);
        leafGrp.add(collarMesh);
      }

      const hRailGeo = trackGeo(new THREE.BoxGeometry(leafW, 0.065, 0.07));
      for (const ry of [0.18, 0.95, 1.78]) {
        const r = makeMesh(hRailGeo, materials.wroughtIron, `st_patricks_gleaf_rail_${tag}_${gpIdx}_${ry}`, false);
        r.position.set(leafDir * leafW * 0.5, ry, 0);
        leafGrp.add(r);
      }

      const braceLen = Math.hypot(leafW, 1.48);
      const brace = makeMesh(trackGeo(new THREE.BoxGeometry(braceLen, 0.045, 0.05)), materials.wroughtIron, `st_patricks_gleaf_brace_${tag}_${gpIdx}`, false);
      brace.position.set(leafDir * leafW * 0.5, 0.95, 0);
      brace.rotation.z = leafDir * Math.atan2(1.48, leafW);
      leafGrp.add(brace);

      const barCount = Math.min(12, Math.max(5, Math.floor(leafW / 0.24)));
      for (let b = 1; b <= barCount; b++) {
        const bx = leafDir * (b / (barCount + 1)) * leafW;
        const bar = makeMesh(leafBarGeo, materials.wroughtIron, `st_patricks_gleaf_bar_${tag}_${gpIdx}_${b}`, false);
        bar.position.set(bx, 0.96, 0);
        leafGrp.add(bar);
      }

      gateLeaves.push({
        pivot: leafGrp,
        closedAngleRad: closedYaw,
        openAngleRad: openYaw,
      });
    }

    const canonicalGateId = tag.startsWith('sw_main')
      ? 'stpat_gate_sw_main'
      : tag.startsWith('north')
        ? 'stpat_gate_north'
        : tag.startsWith('se')
          ? 'stpat_gate_se'
          : `stpat_gate_${tag}`;
    const canonicalColliderId = tag.startsWith('sw_main')
      ? 'col_stpat_gate_sw_main'
      : tag.startsWith('north')
        ? 'col_stpat_gate_north'
        : tag.startsWith('se')
          ? 'col_stpat_gate_se'
          : `col_stpat_gate_${tag}`;
    const canonicalLabel = tag.startsWith('sw_main')
      ? 'Saint Patrick St Main Gate'
      : tag.startsWith('north')
        ? 'Mubarak Shaheed Rd North Gate'
        : tag.startsWith('se')
          ? 'St. Joseph\'s SE Parish Gate'
          : `Compound Gate (${tag})`;
    compoundGates.push({
      id: canonicalGateId,
      label: canonicalLabel,
      colliderId: canonicalColliderId,
      defaultOpen: true,
      leaves: gateLeaves,
      worldAnchor: {
        x: (pierLX + pierRX) * 0.5,
        y: 1.35,
        z: (pierLZ + pierRZ) * 0.5,
      },
    });
  };

  // Detect compound edges shared flush with bordering Parish/School buildings so fences never clip masonry walls
  const isEdgeSharedWithBuilding = (edge: PrecinctEdgeInfo): boolean => {
    if (parishRings.length === 0) return false;
    const tx = (edge.bx - edge.ax) / edge.len;
    const tz = (edge.bz - edge.az) / edge.len;
    let closeSamples = 0;
    const sampleFracs = [0.22, 0.5, 0.78];
    for (const f of sampleFracs) {
      const samplePt = { x: edge.ax + tx * (edge.len * f), z: edge.az + tz * (edge.len * f) };
      if (parishRings.some((pr) => distToBuildingFootprintXZ(samplePt, pr.ring) < 1.05)) {
        closeSamples += 1;
      }
    }
    return closeSamples >= 2;
  };

  // Resolve exact SW corner edges adjacent to swCorner.idx for the diagonal Saint Patrick St main entrance
  const swPrevEdgeIdx = (swCorner.idx - 1 + clean.length) % clean.length;
  const swNextEdgeIdx = swCorner.idx;
  const swTrimDist = 4.35;

  const swPiers: { L: LocalPoint2D | null; R: LocalPoint2D | null } = { L: null, R: null };

  compoundEdges.forEach((edge, i) => {
    if (isEdgeSharedWithBuilding(edge)) {
      return;
    }

    // Match edge endpoints against swPrevEdgeIdx / swNextEdgeIdx around SW corner vertex
    const touchesSwAtEnd =
      Math.hypot(edge.bx - swGatePt.x, edge.bz - swGatePt.z) < 0.8 ||
      (i === swPrevEdgeIdx && Math.hypot(edge.bx - swGatePt.x, edge.bz - swGatePt.z) < 2.0);
    const touchesSwAtStart =
      Math.hypot(edge.ax - swGatePt.x, edge.az - swGatePt.z) < 0.8 ||
      (i === swNextEdgeIdx && Math.hypot(edge.ax - swGatePt.x, edge.az - swGatePt.z) < 2.0);

    if (touchesSwAtEnd && edge.len > swTrimDist + 1.5) {
      const tx = (edge.bx - edge.ax) / edge.len;
      const tz = (edge.bz - edge.az) / edge.len;
      const endX = edge.bx - tx * swTrimDist;
      const endZ = edge.bz - tz * swTrimDist;
      addWallSpan(edge.ax, edge.az, endX, endZ, edge.yaw, edge.outX, edge.outZ, `${i}_swA`);
      swPiers.L = { x: endX - edge.outX * 0.2, z: endZ - edge.outZ * 0.2 };
      return;
    }
    if (touchesSwAtStart && edge.len > swTrimDist + 1.5) {
      const tx = (edge.bx - edge.ax) / edge.len;
      const tz = (edge.bz - edge.az) / edge.len;
      const startX = edge.ax + tx * swTrimDist;
      const startZ = edge.az + tz * swTrimDist;
      addWallSpan(startX, startZ, edge.bx, edge.bz, edge.yaw, edge.outX, edge.outZ, `${i}_swB`);
      swPiers.R = { x: startX - edge.outX * 0.2, z: startZ - edge.outZ * 0.2 };
      return;
    }

    // Mid-edge gates: North Gate on Mubarak Shaheed Rd & SE Parish Gate
    const edgeA = { x: edge.ax, z: edge.az };
    const edgeB = { x: edge.bx, z: edge.bz };
    let matchedGate: { pt: LocalPoint2D; halfGap: number; tag: string } | null = null;
    if (distToSegmentXZ(northGatePt, edgeA, edgeB) < 0.8) {
      matchedGate = { pt: northGatePt, halfGap: 2.8, tag: 'north' };
    } else if (distToSegmentXZ(seGatePt, edgeA, edgeB) < 0.8) {
      matchedGate = { pt: seGatePt, halfGap: 2.3, tag: 'se' };
    }

    if (!matchedGate || edge.len < 9.0) {
      addWallSpan(edge.ax, edge.az, edge.bx, edge.bz, edge.yaw, edge.outX, edge.outZ, `${i}`);
      return;
    }

    const tx = (edge.bx - edge.ax) / edge.len;
    const tz = (edge.bz - edge.az) / edge.len;
    const proj = Math.max(
      matchedGate.halfGap + 1.5,
      Math.min(edge.len - (matchedGate.halfGap + 1.5), (matchedGate.pt.x - edge.ax) * tx + (matchedGate.pt.z - edge.az) * tz),
    );
    const gStart = proj - matchedGate.halfGap;
    const gEnd = proj + matchedGate.halfGap;

    addWallSpan(edge.ax, edge.az, edge.ax + tx * gStart, edge.az + tz * gStart, edge.yaw, edge.outX, edge.outZ, `${i}a`);
    addWallSpan(edge.ax + tx * gEnd, edge.az + tz * gEnd, edge.bx, edge.bz, edge.yaw, edge.outX, edge.outZ, `${i}b`);

    const p0x = edge.ax + tx * gStart - edge.outX * 0.2;
    const p0z = edge.az + tz * gStart - edge.outZ * 0.2;
    const p1x = edge.ax + tx * gEnd - edge.outX * 0.2;
    const p1z = edge.az + tz * gEnd - edge.outZ * 0.2;
    addArticulatedGateway(p0x, p0z, p1x, p1z, -edge.outX, -edge.outZ, `${matchedGate.tag}_${i}`);
  });

  if (swPiers.L && swPiers.R) {
    addArticulatedGateway(swPiers.L.x, swPiers.L.z, swPiers.R.x, swPiers.R.z, swUx, swUz, 'sw_main');
  }

  // 7. Heritage Courtyard Lamp Posts (strictly clear of all 4 Monument staircases, West steps & paths)
  const lampPostGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.11, 3.7, 8));
  const lampGlobeGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 8));
  const lampPositions: Array<[number, number]> = [];
  // 4 Monument quadrant lamps on perimeter curb (rotated 45 deg off cardinal stair axes!)
  for (let i = 0; i < 4; i++) {
    const qAng = Math.PI * 0.25 + i * (Math.PI * 0.5);
    const lp = ctkToWorld(Math.sin(qAng) * 15.85, Math.cos(qAng) * 15.85);
    if (pointInPolygonXZ(lp, clean)) {
      lampPositions.push([lp.x, lp.z]);
    }
  }
  // 4 Forecourt flanking lamps + 3 North Driveway lamps
  for (const [luPos, lvPos] of [
    [-13.5, -9.6],
    [-13.5, 9.6],
    [-5.5, -9.6],
    [-5.5, 9.6],
    [10.0, -20.8],
    [28.0, -20.8],
    [46.0, -20.8],
  ] as const) {
    const lp = fromCat(luPos, lvPos);
    if (pointInPolygonXZ(lp, clean)) {
      lampPositions.push([lp.x, lp.z]);
    }
  }
  // 2 SW Main Gate entrance lamps flanking the Saint Patrick St approach
  const swPerpX = -swUz;
  const swPerpZ = swUx;
  for (const sideSign of [-1, 1]) {
    const lp = {
      x: swGatePt.x + swUx * 5.2 + swPerpX * (sideSign * 3.8),
      z: swGatePt.z + swUz * 5.2 + swPerpZ * (sideSign * 3.8),
    };
    if (pointInPolygonXZ(lp, clean)) {
      lampPositions.push([lp.x, lp.z]);
    }
  }
  lampPositions.forEach(([lx, lz], idx) => {
    const post = makeMesh(lampPostGeo, materials.wroughtIron, `st_patricks_lamp_post_${idx}`, false);
    post.position.set(lx, 1.88, lz);
    const globe = makeMesh(lampGlobeGeo, materials.marketLanternGlow, `st_patricks_lamp_globe_${idx}`, false);
    globe.position.set(lx, 3.82, lz);
    group.add(post, globe);
  });

  // 8. Mature Neem & Date Palm Shade Trees (iconic shady tree WNW of facade + sightline-safe perimeter grove)
  const trunkGeo = trackGeo(createForkedNeemTrunkGeometry());
  const canopyGeo = trackGeo(createOrganicNeemCanopyGeometry());

  const isTreeSpotClear = (px: number, pz: number, allowHeroZone: boolean = false): boolean => {
    const pt = { x: px, z: pz };
    if (!pointInPolygonXZ(pt, clean)) return false;
    if (distToPolygonEdgeXZ(pt, clean) < 3.0) return false;
    if (Math.hypot(px - monumentCenter.x, pz - monumentCenter.z) < 19.2) return false;
    if (catClean.length >= 3 && distToBuildingFootprintXZ(pt, catClean) < 8.2) return false;
    if (parishRings.some((pr) => distToBuildingFootprintXZ(pt, pr.ring) < 6.0)) return false;

    const c = toCat(px, pz);
    // Protect West Forecourt, Monument-to-Cathedral corridor, and West Tower / Monument view corridor
    if (!allowHeroZone && c.u >= -90 && c.u <= 6 && Math.abs(c.v) < 13.5) return false;
    // Protect North Cathedral Driveway & Pastoral Hall forecourt
    if (c.u >= -15 && c.u <= northDriveEndU + 4 && c.v >= -22.2 && c.v <= -12.8) return false;
    // Protect NW Garden perimeter & interior
    if (c.u >= gardenCenterU - 16.5 && c.u <= gardenCenterU + 16.5 && c.v >= gardenCenterV - 11.5 && c.v <= gardenCenterV + 11.5) {
      return false;
    }
    // Protect SW Gate walk, North Gate walk & SE Gate walk
    if (distToSegmentXZ(pt, swWalkStart, swWalkEnd) < 5.0) return false;
    if (distToSegmentXZ(pt, ngStart, ngJoin) < 4.5) return false;
    if (distToSegmentXZ(pt, seGatePt, seInnerTarget) < 4.2) return false;
    if (
      Math.hypot(px - swGatePt.x, pz - swGatePt.z) < 7.5 ||
      Math.hypot(px - northGatePt.x, pz - northGatePt.z) < 7.0 ||
      Math.hypot(px - seGatePt.x, pz - seGatePt.z) < 6.5
    ) {
      return false;
    }
    return true;
  };

  const addNeemTree = (px: number, pz: number, scale: number, rot: number, tag: string, forceHero: boolean = false) => {
    if (!forceHero && !isTreeSpotClear(px, pz, false)) return;
    if (forceHero && !pointInPolygonXZ({ x: px, z: pz }, clean)) return;
    const tr = makeMesh(trunkGeo, materials.neemTreeBark, `st_patricks_tree_tr_${tag}`, castShadows);
    tr.position.set(px, 0.08, pz);
    tr.rotation.y = rot;
    tr.scale.setScalar(scale);
    const cn = makeMesh(canopyGeo, materials.neemLeafCanopy, `st_patricks_tree_cn_${tag}`, castShadows);
    cn.position.set(px, 0.08, pz);
    cn.rotation.y = rot;
    cn.scale.setScalar(scale);
    group.add(tr, cn);
  };

  // Prominent large Ficus/Neem just North-West of the Cathedral West Forecourt (featured in aerial & exterior photos)
  const heroWnw = { x: 498.5, z: 34.0 };
  addNeemTree(heroWnw.x, heroWnw.z, 1.18, 0.7, 'hero_wnw', true);
  // Circular sandstone planter curb around the iconic WNW tree (visible in aerial photo)
  const heroRingGeo = trackGeo(new THREE.CylinderGeometry(2.1, 2.22, 0.24, 20));
  const heroRing = makeMesh(heroRingGeo, materials.cathedralCarvedSandstone, 'st_patricks_hero_wnw_tree_curb', false);
  heroRing.position.set(heroWnw.x, 0.16, heroWnw.z);
  group.add(heroRing);

  addNeemTree(488.0, 24.0, 0.96, 1.9, 'nw_grove_0');
  addNeemTree(468.0, 6.0, 1.04, 2.8, 'nw_grove_1');
  addNeemTree(472.0, -14.0, 0.98, 0.4, 'nw_grove_2');

  // Curated perimeter shade trees & palms strictly clear of all buildings, paths, gates, and primary sightlines
  compoundEdges.forEach((edge, i) => {
    if (edge.len < 13 || isEdgeSharedWithBuilding(edge)) return;
    const treeCount = Math.min(4, Math.floor(edge.len / 18));
    for (let t = 0; t < treeCount; t++) {
      const frac = -0.35 + (t / Math.max(1, treeCount - 1)) * 0.7;
      const alongX = Math.cos(-edge.yaw) * (frac * edge.len);
      const alongZ = Math.sin(-edge.yaw) * (frac * edge.len);
      const px = edge.midX + alongX - edge.outX * 4.2;
      const pz = edge.midZ + alongZ - edge.outZ * 4.2;
      if (!isTreeSpotClear(px, pz, false)) continue;
      if ((i + t) % 3 === 1) {
        group.add(
          buildDatePalm(
            materials,
            trackGeo,
            makeMesh,
            `st_patricks_palm_${i}_${t}`,
            px,
            pz,
            8.2 + ((i + t) % 3) * 1.1,
            i + t,
            castShadows,
          ),
        );
      } else {
        addNeemTree(px, pz, 0.92, (i + t) * 1.15, `${i}_${t}`);
      }
    }
  });

  return {
    group,
    geometries,
    extraMaterials,
    compoundInteractiveRig: {
      gates: compoundGates,
      benches: compoundBenches,
      plaques: compoundPlaques,
      grottoCandleRack,
      updateCandles: (elapsedSeconds: number, nightFactor: number) => {
        grottoCandleRack?.update(elapsedSeconds, nightFactor);
      },
    },
  };
}

export function normalizeAndTransformPart(
  proto: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rx: number = 0,
  ry: number = 0,
  rz: number = 0,
  sx: number = 1,
  sy: number = 1,
  sz: number = 1,
): THREE.BufferGeometry {
  const g = proto.index ? proto.toNonIndexed() : proto.clone();
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(sx, sy, sz),
  );
  g.applyMatrix4(m);
  return g;
}

export function mergeNormalizedParts(
  parts: THREE.BufferGeometry[],
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return trackGeo(merged);
}

function createVaseBalusterPrototype(height: number = 0.78): THREE.BufferGeometry {
  const h = height;
  const pts = [
    new THREE.Vector2(0.118, 0.0),
    new THREE.Vector2(0.118, h * 0.11),
    new THREE.Vector2(0.064, h * 0.21),
    new THREE.Vector2(0.132, h * 0.41),
    new THREE.Vector2(0.128, h * 0.53),
    new THREE.Vector2(0.06, h * 0.73),
    new THREE.Vector2(0.078, h * 0.86),
    new THREE.Vector2(0.112, h * 0.91),
    new THREE.Vector2(0.112, h),
  ];
  return new THREE.LatheGeometry(pts, 10);
}

function createQuadPrismSegment(
  x0: number,
  z0: number,
  yBot0: number,
  yTop0: number,
  x1: number,
  z1: number,
  yBot1: number,
  yTop1: number,
  thickness: number,
  overlap: number = 0.015,
): THREE.BufferGeometry | null {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return null;

  const shape = new THREE.Shape();
  shape.moveTo(-len * 0.5 - overlap, yBot0);
  shape.lineTo(len * 0.5 + overlap, yBot1);
  shape.lineTo(len * 0.5 + overlap, yTop1);
  shape.lineTo(-len * 0.5 - overlap, yTop0);
  shape.closePath();

  const raw = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, steps: 1 });
  raw.translate(0, 0, -thickness * 0.5);
  raw.rotateY(-Math.PI / 2);

  const mx = (x0 + x1) * 0.5;
  const mz = (z0 + z1) * 0.5;
  const ry = Math.atan2(dx, dz);
  const transformed = normalizeAndTransformPart(raw, mx, 0, mz, 0, ry, 0, 1, 1, 1);
  raw.dispose();
  return transformed;
}

function createChordTerraceDeckGeometry(
  r: number,
  centerZ: number,
  frontZ: number,
  yBot: number,
  yTop: number,
): THREE.BufferGeometry {
  const dz = frontZ - centerZ;
  const hw = Math.sqrt(Math.max(0.1, r * r - dz * dz));
  const theta0 = Math.atan2(hw, dz);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -frontZ);
  shape.lineTo(hw, -frontZ);
  const arcSegs = 28;
  for (let i = 1; i <= arcSegs; i++) {
    const a = theta0 + (i / arcSegs) * (Math.PI * 2 - 2 * theta0);
    shape.lineTo(Math.sin(a) * r, -(centerZ + Math.cos(a) * r));
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: yTop - yBot, bevelEnabled: false, steps: 1 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBot, 0);
  return geo;
}

function createClassicalUrnPrototype(height: number = 1.25): THREE.BufferGeometry {
  const h = height;
  const pts = [
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.26, h * 0.08),
    new THREE.Vector2(0.11, h * 0.2),
    new THREE.Vector2(0.15, h * 0.3),
    new THREE.Vector2(0.1, h * 0.38),
    new THREE.Vector2(0.24, h * 0.56),
    new THREE.Vector2(0.32, h * 0.78),
    new THREE.Vector2(0.37, h * 0.88),
    new THREE.Vector2(0.39, h * 0.94),
    new THREE.Vector2(0.31, h * 0.96),
    new THREE.Vector2(0.22, h * 0.84),
    new THREE.Vector2(0.0, h * 0.82),
  ];
  return new THREE.LatheGeometry(pts, 14);
}

function createBaroqueLanternFinialGeometry(scale: number = 1.0): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const boxProto = new THREE.BoxGeometry(1, 1, 1);

  // Moulded base plinth + narrow tapered cup foot + slender turned central spindle inside the open 4-rib cage
  const corePts = [
    new THREE.Vector2(0.27 * scale, 0.0),
    new THREE.Vector2(0.29 * scale, 0.065 * scale),
    new THREE.Vector2(0.14 * scale, 0.12 * scale),
    new THREE.Vector2(0.155 * scale, 0.17 * scale),
    new THREE.Vector2(0.065 * scale, 0.25 * scale),
    new THREE.Vector2(0.048 * scale, 0.42 * scale),
    new THREE.Vector2(0.072 * scale, 0.56 * scale),
    new THREE.Vector2(0.055 * scale, 0.7 * scale),
    new THREE.Vector2(0.08 * scale, 0.76 * scale),
  ];
  parts.push(new THREE.LatheGeometry(corePts, 14));

  // Four inverted flared goblet-cage ribs starting narrow at bottom foot and flaring outward to sculpted scroll bosses
  const bossGeo = new THREE.SphereGeometry(0.065 * scale, 8, 6);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    parts.push(
      createLoftedTubeGeometry(
        [
          new THREE.Vector3(ca * 0.145 * scale, 0.12 * scale, sa * 0.145 * scale),
          new THREE.Vector3(ca * 0.205 * scale, 0.34 * scale, sa * 0.205 * scale),
          new THREE.Vector3(ca * 0.295 * scale, 0.58 * scale, sa * 0.295 * scale),
          new THREE.Vector3(ca * 0.345 * scale, 0.71 * scale, sa * 0.345 * scale),
          new THREE.Vector3(ca * 0.29 * scale, 0.78 * scale, sa * 0.29 * scale),
        ],
        [0.032 * scale, 0.034 * scale, 0.038 * scale, 0.046 * scale, 0.036 * scale],
        [0.026 * scale, 0.028 * scale, 0.032 * scale, 0.038 * scale, 0.03 * scale],
        8,
      ),
    );
    // Carved acanthus/volute boss at the outward flare of each rib
    parts.push(
      normalizeAndTransformPart(
        bossGeo,
        ca * 0.345 * scale,
        0.69 * scale,
        sa * 0.345 * scale,
        0,
        ang,
        0,
        0.135 * scale,
        0.115 * scale,
        0.135 * scale,
      ),
    );
  }
  bossGeo.dispose();

  // Wide square dentil canopy ring + broad flattened ribbed cupola dome + gadrooned top urn finial (y = 0.76 .. 1.40 * scale)
  parts.push(normalizeAndTransformPart(boxProto, 0, 0.79 * scale, 0, 0, 0, 0, 0.58 * scale, 0.06 * scale, 0.58 * scale));
  parts.push(normalizeAndTransformPart(boxProto, 0, 0.845 * scale, 0, 0, 0, 0, 0.5 * scale, 0.055 * scale, 0.5 * scale));
  const domePts = [
    new THREE.Vector2(0.28 * scale, 0.87 * scale),
    new THREE.Vector2(0.275 * scale, 0.94 * scale),
    new THREE.Vector2(0.23 * scale, 1.03 * scale),
    new THREE.Vector2(0.145 * scale, 1.1 * scale),
    new THREE.Vector2(0.068 * scale, 1.14 * scale),
    new THREE.Vector2(0.088 * scale, 1.19 * scale),
    new THREE.Vector2(0.098 * scale, 1.27 * scale),
    new THREE.Vector2(0.062 * scale, 1.35 * scale),
    new THREE.Vector2(0.0, 1.41 * scale),
  ];
  parts.push(new THREE.LatheGeometry(domePts, 14));
  boxProto.dispose();

  return mergeStaticParts(parts);
}

function createWingVoluteScrollGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  // Smooth Baroque S-scroll shape sweeping from x = -width/2 (high inner end at pylon) down to x = +width/2 (outer scroll)
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, height * 0.28);
  shape.bezierCurveTo(hw * 0.3, height * 0.24, -hw * 0.08, height * 0.98, -hw, height);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
  extrude.translate(0, 0, -depth * 0.5);

  // Raised sculpted top ogee moulding lip along the S-scroll edge so it catches bright highlights cleanly
  const topLipPts: THREE.Vector3[] = [];
  const lipRx: number[] = [];
  const lipRy: number[] = [];
  const p0 = new THREE.Vector2(hw, height * 0.28);
  const p1 = new THREE.Vector2(hw * 0.3, height * 0.24);
  const p2 = new THREE.Vector2(-hw * 0.08, height * 0.98);
  const p3 = new THREE.Vector2(-hw, height);
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const bx = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
    const by = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
    topLipPts.push(new THREE.Vector3(bx, by, 0));
    lipRx.push(0.065);
    lipRy.push(depth * 0.58);
  }
  const topLip = createLoftedTubeGeometry(topLipPts, lipRx, lipRy, 8);
  return mergeStaticParts([extrude, topLip]);
}

function createAtlasPlaqueGeometry(
  width: number,
  height: number,
  depth: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth);
  const uv = geo.getAttribute('uv');
  const norm = geo.getAttribute('normal');
  const pos = geo.getAttribute('position');
  if (uv && norm && pos) {
    for (let i = 0; i < pos.count; i++) {
      // Map front (+Z) face directly to the requested atlas cell, and edge faces to neutral cream margin
      if (norm.getZ(i) > 0.7) {
        const lx = pos.getX(i) / Math.max(1e-4, width) + 0.5;
        const ly = pos.getY(i) / Math.max(1e-4, height) + 0.5;
        uv.setXY(i, u0 + lx * (u1 - u0), v0 + ly * (v1 - v0));
      } else {
        uv.setXY(i, 0.03, 0.03);
      }
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function createTaperedRectangularPrismGeometry(
  wBot: number,
  dBot: number,
  wTop: number,
  dTop: number,
  height: number,
  uvScale: number = 0.35,
): THREE.BufferGeometry {
  const hwB = wBot * 0.5;
  const hdB = dBot * 0.5;
  const hwT = wTop * 0.5;
  const hdT = dTop * 0.5;

  // Bottom corners (y = 0) & top corners (y = height)
  const bFL: [number, number, number] = [-hwB, 0, hdB];
  const bFR: [number, number, number] = [hwB, 0, hdB];
  const bBR: [number, number, number] = [hwB, 0, -hdB];
  const bBL: [number, number, number] = [-hwB, 0, -hdB];
  const tFL: [number, number, number] = [-hwT, height, hdT];
  const tFR: [number, number, number] = [hwT, height, hdT];
  const tBR: [number, number, number] = [hwT, height, -hdT];
  const tBL: [number, number, number] = [-hwT, height, -hdT];

  const positions: number[] = [];
  const uvs: number[] = [];

  const addQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    uSpan: number,
    vSpan: number,
  ) => {
    positions.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    uvs.push(0, 0, uSpan * uvScale, 0, uSpan * uvScale, vSpan * uvScale, 0, 0, uSpan * uvScale, vSpan * uvScale, 0, vSpan * uvScale);
  };

  addQuad(bFL, bFR, tFR, tFL, wBot, height); // +Z Front
  addQuad(bFR, bBR, tBR, tFR, dBot, height); // +X Right
  addQuad(bBR, bBL, tBL, tBR, wBot, height); // -Z Rear
  addQuad(bBL, bFL, tFL, tBL, dBot, height); // -X Left
  addQuad(tFL, tFR, tBR, tBL, wTop, dTop); // +Y Top
  addQuad(bBL, bBR, bFR, bFL, wBot, dBot); // -Y Bottom

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function mergeStaticParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((g) => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(c.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') c.deleteAttribute(k);
    }
    if (!c.getAttribute('normal')) c.computeVertexNormals();
    if (!c.getAttribute('uv')) {
      const cnt = c.getAttribute('position').count;
      c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    g.dispose();
    return c;
  });
  const merged = mergeGeometries(clean, false);
  for (const c of clean) c.dispose();
  if (!merged) return new THREE.BufferGeometry();
  merged.computeBoundingSphere();
  return merged;
}

function orientMeshToDirection(
  obj: THREE.Object3D,
  targetY: THREE.Vector3,
  targetZHint: THREE.Vector3,
): void {
  const yAxis = targetY.clone().normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, targetZHint).normalize();
  if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0);
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const mat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  obj.quaternion.setFromRotationMatrix(mat);
}

function createLoftedTubeGeometry(
  spinePts: THREE.Vector3[],
  rxArr: number[],
  ryArr: number[],
  radialSegs: number = 12,
  capEnds: boolean = true,
  uvScale: number = 0.6,
): THREE.BufferGeometry {
  const n = spinePts.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const rings: THREE.Vector3[][] = [];

  // Build smooth parallel-transport frame (N, B, T) with N x B = T
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const pPrev = spinePts[Math.max(0, i - 1)];
    const pNext = spinePts[Math.min(n - 1, i + 1)];
    const t = new THREE.Vector3().subVectors(pNext, pPrev);
    if (t.lengthSq() < 1e-8) t.set(0, 1, 0);
    tangents.push(t.normalize());
  }

  let prevT = tangents[0].clone();
  const ref = Math.abs(prevT.z) < 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  let prevN = new THREE.Vector3().crossVectors(ref, prevT).normalize();
  let prevB = new THREE.Vector3().crossVectors(prevT, prevN).normalize();

  const arcLen: number[] = [0];
  for (let i = 1; i < n; i++) {
    arcLen.push(arcLen[i - 1] + spinePts[i].distanceTo(spinePts[i - 1]));
  }

  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const rotQ = new THREE.Quaternion().setFromUnitVectors(prevT, tangents[i]);
      prevN.applyQuaternion(rotQ).normalize();
      prevB.crossVectors(tangents[i], prevN).normalize();
      prevN.crossVectors(prevB, tangents[i]).normalize();
      prevT = tangents[i].clone();
    }
    const rx = rxArr[i];
    const ry = ryArr[i];
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < radialSegs; j++) {
      const th = (j / radialSegs) * Math.PI * 2;
      const p = spinePts[i]
        .clone()
        .addScaledVector(prevN, Math.cos(th) * rx)
        .addScaledVector(prevB, Math.sin(th) * ry);
      ring.push(p);
    }
    rings.push(ring);
  }

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ua: number, va: number, ub: number, vb: number, uc: number, vc: number) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(ua, va, ub, vb, uc, vc);
  };

  for (let i = 0; i < n - 1; i++) {
    const v0 = arcLen[i] * uvScale;
    const v1 = arcLen[i + 1] * uvScale;
    for (let j = 0; j < radialSegs; j++) {
      const jNext = (j + 1) % radialSegs;
      const u0 = j / radialSegs;
      const u1 = (j + 1) / radialSegs;
      const p00 = rings[i][j];
      const p01 = rings[i][jNext];
      const p10 = rings[i + 1][j];
      const p11 = rings[i + 1][jNext];
      pushTri(p00, p01, p11, u0, v0, u1, v0, u1, v1);
      pushTri(p00, p11, p10, u0, v0, u1, v1, u0, v1);
    }
  }

  if (capEnds) {
    const cStart = spinePts[0];
    const cEnd = spinePts[n - 1];
    for (let j = 0; j < radialSegs; j++) {
      const jNext = (j + 1) % radialSegs;
      pushTri(cStart, rings[0][jNext], rings[0][j], 0.5, 0.5, 1, 0.5, 0, 0.5);
      pushTri(cEnd, rings[n - 1][j], rings[n - 1][jNext], 0.5, 0.5, 0, 0.5, 1, 0.5);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createSculptedHeadGeometry(opts: {
  radius: number;
  hasBeard: boolean;
  hairStyle: 'christ' | 'angel' | 'cherub';
}): THREE.BufferGeometry {
  const { radius, hasBeard, hairStyle } = opts;
  const uSegs = 28;
  const vSegs = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const grid: THREE.Vector3[][] = [];

  const gauss = (du: number, dv: number, su: number, sv: number) =>
    Math.exp(-((du * du) / (2 * su * su) + (dv * dv) / (2 * sv * sv)));

  for (let iv = 0; iv <= vSegs; iv++) {
    const vFrac = iv / vSegs;
    const v = -Math.PI * 0.5 + vFrac * Math.PI; // -pi/2 (chin/neck base) .. +pi/2 (crown)
    const cosV = Math.cos(v);
    const sinV = Math.sin(v);
    const row: THREE.Vector3[] = [];

    for (let iu = 0; iu <= uSegs; iu++) {
      const uFrac = iu / uSegs;
      const u = -Math.PI + uFrac * Math.PI * 2; // 0 = +Z front face

      // Base ovoid cranium + lower jaw taper
      const jawTaper = v < 0 ? 1 - 0.34 * Math.min(1, (-v) / 0.85) : 1;
      const occiput = v > 0.05 && Math.abs(u) > 1.7 ? 1 + 0.08 * gauss(Math.abs(u) - Math.PI, v - 0.25, 0.7, 0.45) : 1;
      let rx = 0.82 * jawTaper;
      let ry = hairStyle === 'cherub' ? 1.06 : 1.18;
      let rz = 0.94 * occiput;

      let dOut = 0;
      // Brow ridge & recessed eye orbital sockets with eyelids
      dOut += 0.072 * gauss(u, v - 0.22, 0.48, 0.11);
      dOut -= 0.078 * (gauss(u - 0.31, v - 0.06, 0.17, 0.1) + gauss(u + 0.31, v - 0.06, 0.17, 0.1));
      dOut += 0.036 * (gauss(u - 0.31, v - 0.055, 0.08, 0.055) + gauss(u + 0.31, v - 0.055, 0.08, 0.055));

      // Nose bridge, nasal tip & flared nostrils
      dOut += 0.145 * gauss(u, v + 0.02, 0.11, 0.2);
      dOut += 0.085 * gauss(u, v + 0.15, 0.095, 0.08);
      dOut += 0.048 * (gauss(u - 0.125, v + 0.19, 0.065, 0.055) + gauss(u + 0.125, v + 0.19, 0.065, 0.055));

      // Cheekbones & soft cheeks (chubbier on cherubs)
      const cheekAmp = hairStyle === 'cherub' ? 0.11 : 0.052;
      dOut += cheekAmp * (gauss(u - 0.48, v + 0.09, 0.22, 0.16) + gauss(u + 0.48, v + 0.09, 0.22, 0.16));

      // Upper lip, parted mouth crease & lower lip
      dOut += 0.055 * gauss(u, v + 0.3, 0.17, 0.045);
      dOut -= 0.032 * gauss(u, v + 0.345, 0.16, 0.022);
      dOut += 0.052 * gauss(u, v + 0.39, 0.15, 0.045);

      // Chin prominence
      dOut += 0.065 * gauss(u, v + 0.56, 0.22, 0.11);

      // Subtle auricle ears (partially covered by hair on Christ)
      const earAmp = hairStyle === 'christ' ? 0.025 : 0.065;
      dOut += earAmp * (gauss(u - 1.5, v + 0.05, 0.13, 0.18) + gauss(u + 1.5, v + 0.05, 0.13, 0.18));

      // Carved moustache & integrated beard (Christ only)
      if (hasBeard) {
        dOut += 0.058 * (gauss(u - 0.15, v + 0.26, 0.14, 0.055) + gauss(u + 0.15, v + 0.26, 0.14, 0.055));
        const beardZone = gauss(u, v + 0.68, 0.48, 0.32);
        const lockWave = 0.014 * Math.cos(u * 14);
        dOut += (0.115 + lockWave) * beardZone;
      }

      // Sculpted hair mass & wavy carved hair locks
      const hairline =
        hairStyle === 'christ'
          ? 0.38 - 0.32 * Math.min(1, Math.abs(u) / 1.15)
          : hairStyle === 'angel'
            ? 0.36 - 0.22 * Math.min(1, Math.abs(u) / 1.3)
            : 0.32 - 0.18 * Math.min(1, Math.abs(u) / 1.25);
      if (v > hairline && cosV > 0.06) {
        const mask = Math.min(1, (v - hairline) / 0.18);
        const wave =
          hairStyle === 'cherub'
            ? 0.032 * Math.sin(u * 9) * Math.cos(v * 8)
            : 0.026 * Math.sin(u * 14 + v * 4);
        const thick = hairStyle === 'christ' ? 0.105 : 0.095;
        dOut += (thick + wave) * mask;
      }

      const x = Math.sin(u) * cosV * (rx + dOut) * radius;
      const z = Math.cos(u) * cosV * (rz + dOut) * radius;
      let y = sinV * (ry + dOut * 0.45) * radius;
      if (hasBeard && v < -0.55 && Math.abs(u) < 0.72) {
        y -= 0.14 * radius * gauss(u, v + 0.78, 0.38, 0.28);
      }
      row.push(new THREE.Vector3(x, y, z));
    }
    grid.push(row);
  }

  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const p00 = grid[iv][iu];
      const p01 = grid[iv][iu + 1];
      const p10 = grid[iv + 1][iu];
      const p11 = grid[iv + 1][iu + 1];
      positions.push(
        p00.x, p00.y, p00.z, p01.x, p01.y, p01.z, p11.x, p11.y, p11.z,
        p00.x, p00.y, p00.z, p11.x, p11.y, p11.z, p10.x, p10.y, p10.z,
      );
      const u0 = iu / uSegs;
      const u1 = (iu + 1) / uSegs;
      const v0 = iv / vSegs;
      const v1 = (iv + 1) / vSegs;
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    }
  }

  const baseHeadGeo = new THREE.BufferGeometry();
  baseHeadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  baseHeadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  baseHeadGeo.computeVertexNormals();

  if (hairStyle !== 'christ') return baseHeadGeo;

  // Add flowing shoulder-length parted marble hair locks behind the temples down onto shoulders
  const hairParts: THREE.BufferGeometry[] = [baseHeadGeo];
  for (const s of [-1, 1]) {
    hairParts.push(
      createLoftedTubeGeometry(
        [
          new THREE.Vector3(s * 0.72 * radius, 0.35 * radius, -0.08 * radius),
          new THREE.Vector3(s * 0.94 * radius, -0.1 * radius, -0.24 * radius),
          new THREE.Vector3(s * 1.02 * radius, -0.78 * radius, -0.32 * radius),
          new THREE.Vector3(s * 1.18 * radius, -1.48 * radius, -0.26 * radius),
          new THREE.Vector3(s * 1.08 * radius, -1.78 * radius, -0.1 * radius),
        ],
        [0.24 * radius, 0.3 * radius, 0.32 * radius, 0.28 * radius, 0.14 * radius],
        [0.32 * radius, 0.34 * radius, 0.32 * radius, 0.24 * radius, 0.12 * radius],
        10,
      ),
    );
  }
  // Back hair cascade connecting left & right locks cleanly across nape
  hairParts.push(
    createLoftedTubeGeometry(
      [
        new THREE.Vector3(0, 0.45 * radius, -0.68 * radius),
        new THREE.Vector3(0, -0.25 * radius, -0.76 * radius),
        new THREE.Vector3(0, -1.05 * radius, -0.66 * radius),
        new THREE.Vector3(0, -1.55 * radius, -0.52 * radius),
      ],
      [0.72 * radius, 0.78 * radius, 0.82 * radius, 0.64 * radius],
      [0.22 * radius, 0.24 * radius, 0.2 * radius, 0.12 * radius],
      12,
    ),
  );
  return mergeStaticParts(hairParts);
}

function createSculptedHandGeometry(side: -1 | 1, curlAmount: number = 0.28, scale: number = 1.0): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Palm / metacarpal core (wrist at y = 0, knuckles near y = +0.085m, palm faces +Z, thumb outward at side * X)
  parts.push(
    createLoftedTubeGeometry(
      [
        new THREE.Vector3(0, -0.015 * scale, 0),
        new THREE.Vector3(0, 0.03 * scale, 0.004 * scale),
        new THREE.Vector3(0, 0.078 * scale, 0.008 * scale),
      ],
      [0.025 * scale, 0.038 * scale, 0.044 * scale],
      [0.016 * scale, 0.018 * scale, 0.014 * scale],
      10,
    ),
  );

  // Opposable thumb on outer (+side) edge
  const thumbCurl = curlAmount * 0.55;
  parts.push(
    createLoftedTubeGeometry(
      [
        new THREE.Vector3(side * 0.026 * scale, 0.012 * scale, 0.008 * scale),
        new THREE.Vector3(side * 0.046 * scale, 0.046 * scale, 0.022 * scale),
        new THREE.Vector3(side * (0.056 - thumbCurl * 0.014) * scale, 0.076 * scale, (0.036 + thumbCurl * 0.012) * scale),
      ],
      [0.012 * scale, 0.01 * scale, 0.0075 * scale],
      [0.011 * scale, 0.0095 * scale, 0.007 * scale],
      8,
    ),
  );

  // Four articulated separated fingers (index -> pinky from outer to inner)
  const fingerSpecs: Array<{ xOff: number; len: number; r: number; curlMul: number }> = [
    { xOff: side * 0.03, len: 0.074, r: 0.0086, curlMul: 0.85 },
    { xOff: side * 0.01, len: 0.084, r: 0.009, curlMul: 1.0 },
    { xOff: side * -0.01, len: 0.077, r: 0.0085, curlMul: 1.15 },
    { xOff: side * -0.029, len: 0.062, r: 0.0074, curlMul: 1.3 },
  ];

  for (const f of fingerSpecs) {
    const c = curlAmount * f.curlMul;
    const p0 = new THREE.Vector3(f.xOff * scale, 0.072 * scale, 0.006 * scale);
    const p1 = new THREE.Vector3(f.xOff * scale, (0.072 + f.len * 0.44 * Math.cos(c * 0.45)) * scale, (0.006 + f.len * 0.44 * Math.sin(c * 0.45)) * scale);
    const p2 = new THREE.Vector3(f.xOff * scale, (0.072 + f.len * 0.78 * Math.cos(c * 0.9)) * scale, (0.006 + f.len * 0.78 * Math.sin(c * 0.9)) * scale);
    const p3 = new THREE.Vector3(f.xOff * scale, (0.072 + f.len * Math.cos(c * 1.25)) * scale, (0.006 + f.len * Math.sin(c * 1.25)) * scale);
    parts.push(
      createLoftedTubeGeometry([p0, p1, p2, p3], [f.r * scale, f.r * 0.92 * scale, f.r * 0.82 * scale, f.r * 0.62 * scale], [f.r * 0.95 * scale, f.r * 0.88 * scale, f.r * 0.78 * scale, f.r * 0.6 * scale], 7),
    );
  }

  return mergeStaticParts(parts);
}

function createSculptedWingGeometry(opts: {
  side: -1 | 1;
  spanX: number;
  heightY: number;
  sweepBackZ: number;
  primaryCount: number;
  covertCount: number;
}): THREE.BufferGeometry {
  const { side, spanX, heightY, sweepBackZ, primaryCount } = opts;
  const uSegs = Math.max(18, primaryCount * 3);
  const vSegs = 10;

  // Build watertight continuous sculpted marble wing blade in canonical +X space, then mirror cleanly if side < 0
  const frontGrid: THREE.Vector3[][] = [];
  const backGrid: THREE.Vector3[][] = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs; // 0 = trailing feathered edge, 1 = upper arched leading bone
    const fRow: THREE.Vector3[] = [];
    const bRow: THREE.Vector3[] = [];

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs; // 0 = shoulder root, 1 = outer tip
      const xBase = spanX * (0.02 + 0.98 * u);
      const yTop = heightY * (0.14 + 0.86 * Math.sin(Math.pow(u, 0.72) * Math.PI * 0.68));
      const tipPinch = u > 0.88 ? Math.pow((u - 0.88) / 0.12, 1.4) : 0;
      const scallop = Math.min(heightY * 0.036, spanX * 0.032) * Math.abs(Math.sin(u * Math.PI * primaryCount)) * (1 - tipPinch);
      const yBotRaw = heightY * (-0.32 + 0.74 * Math.pow(u, 1.28)) - scallop;
      const yBot = yBotRaw * (1 - tipPinch * 0.85) + (yTop - 0.035 * heightY) * (tipPinch * 0.85);

      const y = yBot + (yTop - yBot) * Math.pow(v, 0.92);
      const x = xBase + (1 - v) * spanX * 0.04 * (1 - u);
      const zCenter = sweepBackZ * Math.pow(u, 1.08) + Math.sin(v * Math.PI) * 0.02 * spanX;

      // Solid wing thickness tapering smoothly to perimeter + subtle carved vertical feather ridges
      const edgeU = Math.sin(Math.min(1, u * 1.02) * Math.PI * 0.92);
      const edgeV = Math.sin(v * Math.PI);
      const boneSwell = v > 0.6 ? Math.pow((v - 0.6) / 0.4, 0.8) * 0.055 * spanX * (1 - u * 0.65) : 0;
      const featherFlute = 0.011 * spanX * (0.5 + 0.5 * Math.cos(u * Math.PI * primaryCount * 2)) * edgeV * (1 - tipPinch);
      const hz = Math.max(
        0.004 * spanX,
        (0.058 * spanX * (1 - 0.62 * u) * (0.28 + 0.72 * edgeV) * (0.45 + 0.55 * edgeU)) + boneSwell + featherFlute,
      );

      fRow.push(new THREE.Vector3(x, y, zCenter + hz));
      bRow.push(new THREE.Vector3(x, y, zCenter - hz));
    }
    frontGrid.push(fRow);
    backGrid.push(bRow);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ua: number, va: number, ub: number, vb: number, uc: number, vc: number) => {
    if (side >= 0) {
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      uvs.push(ua, va, ub, vb, uc, vc);
    } else {
      // Negate X and swap (b <-> c) to preserve strictly outward CCW normals on left wings
      positions.push(-a.x, a.y, a.z, -c.x, c.y, c.z, -b.x, b.y, b.z);
      uvs.push(ua, va, uc, vc, ub, vb);
    }
  };

  for (let iv = 0; iv < vSegs; iv++) {
    const v0 = iv / vSegs;
    const v1 = (iv + 1) / vSegs;
    for (let iu = 0; iu < uSegs; iu++) {
      const u0 = iu / uSegs;
      const u1 = (iu + 1) / uSegs;
      // Front face (+Z outward)
      pushTri(frontGrid[iv][iu], frontGrid[iv][iu + 1], frontGrid[iv + 1][iu + 1], u0, v0, u1, v0, u1, v1);
      pushTri(frontGrid[iv][iu], frontGrid[iv + 1][iu + 1], frontGrid[iv + 1][iu], u0, v0, u1, v1, u0, v1);
      // Back face (-Z outward)
      pushTri(backGrid[iv][iu], backGrid[iv + 1][iu + 1], backGrid[iv][iu + 1], u0, v0, u1, v1, u1, v0);
      pushTri(backGrid[iv][iu], backGrid[iv + 1][iu], backGrid[iv + 1][iu + 1], u0, v0, u0, v1, u1, v1);
    }
  }

  // Stitch top, bottom, root, and tip perimeters for a closed watertight sculpture
  for (let iu = 0; iu < uSegs; iu++) {
    const u0 = iu / uSegs;
    const u1 = (iu + 1) / uSegs;
    // Top leading crest edge (+Y outward)
    pushTri(frontGrid[vSegs][iu], frontGrid[vSegs][iu + 1], backGrid[vSegs][iu + 1], u0, 1, u1, 1, u1, 1);
    pushTri(frontGrid[vSegs][iu], backGrid[vSegs][iu + 1], backGrid[vSegs][iu], u0, 1, u1, 1, u0, 1);
    // Bottom trailing feather edge (-Y outward)
    pushTri(backGrid[0][iu], backGrid[0][iu + 1], frontGrid[0][iu + 1], u0, 0, u1, 0, u1, 0);
    pushTri(backGrid[0][iu], frontGrid[0][iu + 1], frontGrid[0][iu], u0, 0, u1, 0, u0, 0);
  }
  for (let iv = 0; iv < vSegs; iv++) {
    const v0 = iv / vSegs;
    const v1 = (iv + 1) / vSegs;
    // Shoulder root (-X outward in canonical frame)
    pushTri(backGrid[iv][0], frontGrid[iv][0], frontGrid[iv + 1][0], 0, v0, 0, v0, 0, v1);
    pushTri(backGrid[iv][0], frontGrid[iv + 1][0], backGrid[iv + 1][0], 0, v0, 0, v1, 0, v1);
    // Outer wing tip (+X outward in canonical frame)
    pushTri(frontGrid[iv][uSegs], backGrid[iv][uSegs], backGrid[iv + 1][uSegs], 1, v0, 1, v0, 1, v1);
    pushTri(frontGrid[iv][uSegs], backGrid[iv + 1][uSegs], frontGrid[iv + 1][uSegs], 1, v0, 1, v1, 1, v1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createSculptedDrapedRobeGeometry(opts: {
  height: number;
  baseY: number;
  hemRx: number;
  hemRz: number;
  waistRx: number;
  waistRz: number;
  shoulderRx: number;
  shoulderRz: number;
  leanForwardZ: number;
  foldDepth: number;
}): THREE.BufferGeometry {
  const { height, baseY, hemRx, hemRz, waistRx, waistRz, shoulderRx, shoulderRz, leanForwardZ, foldDepth } = opts;
  const uSegs = 36;
  const vSegs = 26;
  const grid: THREE.Vector3[][] = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const t = iv / vSegs;
    const y = baseY + t * height;
    let rx: number;
    let rz: number;
    let cz = Math.sin(t * Math.PI * 0.85) * leanForwardZ;

    if (t < 0.54) {
      const k = t / 0.54;
      rx = hemRx + (waistRx - hemRx) * Math.pow(k, 0.78);
      rz = hemRz + (waistRz - hemRz) * Math.pow(k, 0.78);
    } else if (t < 0.9) {
      const k = (t - 0.54) / 0.36;
      rx = waistRx + (shoulderRx - waistRx) * Math.sin(k * Math.PI * 0.5);
      rz = waistRz + (shoulderRz - waistRz) * Math.sin(k * Math.PI * 0.5);
      cz += Math.sin(k * Math.PI) * 0.025;
    } else {
      const k = (t - 0.9) / 0.1;
      rx = shoulderRx + (0.095 - shoulderRx) * Math.pow(k, 0.7);
      rz = shoulderRz + (0.09 - shoulderRz) * Math.pow(k, 0.7);
    }

    const row: THREE.Vector3[] = [];
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = -Math.PI + (iu / uSegs) * Math.PI * 2;
      // Graceful classical marble drapery folds + waist cincture + sweeping chest mantle
      let dr = 0;
      if (t < 0.58) {
        const skirtWeight = Math.sin(Math.min(1, t / 0.56) * Math.PI * 0.82);
        const fold = 0.72 * Math.cos(u * 6 + 0.35 * Math.sin(u * 3)) + 0.25 * Math.cos(u * 9 - 0.25);
        dr += foldDepth * (0.4 + 0.6 * skirtWeight) * fold;
      }
      if (t > 0.49 && t < 0.6) {
        const beltEnv = Math.exp(-Math.pow((t - 0.545) / 0.026, 2));
        dr += 0.016 * beltEnv - 0.01 * Math.exp(-Math.pow((t - 0.575) / 0.015, 2));
      }
      if (t >= 0.54 && t < 0.93) {
        const chestLapel = Math.sin(u * 2.0 - (t - 0.54) * 5.2) * 0.012 * Math.sin(((t - 0.54) / 0.39) * Math.PI);
        const rearCape = u < -1.1 || u > 1.1 ? 0.032 * Math.sin(((t - 0.54) / 0.39) * Math.PI) : 0;
        dr += chestLapel + rearCape;
      }
      const hemScallop = t < 0.06 ? (1 - t / 0.06) * 0.01 * Math.cos(u * 6) : 0;
      const x = Math.sin(u) * (rx + dr);
      const z = cz + Math.cos(u) * (rz + dr);
      row.push(new THREE.Vector3(x, y + hemScallop, z));
    }
    grid.push(row);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const p00 = grid[iv][iu];
      const p01 = grid[iv][iu + 1];
      const p10 = grid[iv + 1][iu];
      const p11 = grid[iv + 1][iu + 1];
      positions.push(
        p00.x, p00.y, p00.z, p01.x, p01.y, p01.z, p11.x, p11.y, p11.z,
        p00.x, p00.y, p00.z, p11.x, p11.y, p11.z, p10.x, p10.y, p10.z,
      );
      uvs.push(iu / uSegs, iv / vSegs, (iu + 1) / uSegs, iv / vSegs, (iu + 1) / uSegs, (iv + 1) / vSegs, iu / uSegs, iv / vSegs, (iu + 1) / uSegs, (iv + 1) / vSegs, iu / uSegs, (iv + 1) / vSegs);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createSculptedRoyalCrownGeometry(scale: number = 1.0): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Moulded lower headband & upper flared coronet rim
  const bandPts = [
    new THREE.Vector2(0.145 * scale, 0.0),
    new THREE.Vector2(0.165 * scale, 0.028 * scale),
    new THREE.Vector2(0.155 * scale, 0.056 * scale),
    new THREE.Vector2(0.185 * scale, 0.088 * scale),
    new THREE.Vector2(0.172 * scale, 0.1 * scale),
    new THREE.Vector2(0.138 * scale, 0.092 * scale),
    new THREE.Vector2(0.125 * scale, 0.0),
  ];
  parts.push(new THREE.LatheGeometry(bandPts, 14));

  // 4 arched imperial crown ribs meeting at central orb & miniature cross finial
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    parts.push(
      createLoftedTubeGeometry(
        [
          new THREE.Vector3(ca * 0.155 * scale, 0.085 * scale, sa * 0.155 * scale),
          new THREE.Vector3(ca * 0.14 * scale, 0.155 * scale, sa * 0.14 * scale),
          new THREE.Vector3(ca * 0.05 * scale, 0.195 * scale, sa * 0.05 * scale),
          new THREE.Vector3(0, 0.205 * scale, 0),
        ],
        [0.018 * scale, 0.017 * scale, 0.014 * scale, 0.012 * scale],
        [0.014 * scale, 0.014 * scale, 0.012 * scale, 0.012 * scale],
        6,
      ),
    );
  }
  const orb = new THREE.SphereGeometry(0.03 * scale, 10, 8);
  orb.translate(0, 0.22 * scale, 0);
  parts.push(orb);
  const crossV = new THREE.BoxGeometry(0.016 * scale, 0.068 * scale, 0.016 * scale);
  crossV.translate(0, 0.268 * scale, 0);
  const crossH = new THREE.BoxGeometry(0.048 * scale, 0.016 * scale, 0.016 * scale);
  crossH.translate(0, 0.278 * scale, 0);
  parts.push(crossV, crossH);

  return mergeStaticParts(parts);
}

function createEllipticalArcWallGeometry(
  rx: number,
  rz: number,
  centerZ: number,
  thickness: number,
  th0: number,
  th1: number,
  yBot: number,
  yTop: number,
  segs: number = 28,
): THREE.BufferGeometry {
  const halfT = thickness * 0.5;
  const outerPts: Array<[number, number]> = [];
  const innerPts: Array<[number, number]> = [];

  for (let i = 0; i <= segs; i++) {
    const th = th0 + (i / segs) * (th1 - th0);
    const cx = Math.cos(th) * rx;
    const cz = centerZ - Math.sin(th) * rz;
    const nxRaw = Math.cos(th) * rz;
    const nzRaw = -Math.sin(th) * rx;
    const nLen = Math.max(1e-5, Math.hypot(nxRaw, nzRaw));
    const nx = nxRaw / nLen;
    const nz = nzRaw / nLen;
    outerPts.push([cx + nx * halfT, -(cz + nz * halfT)]);
    innerPts.push([cx - nx * halfT, -(cz - nz * halfT)]);
  }

  const shape = new THREE.Shape();
  shape.moveTo(outerPts[0][0], outerPts[0][1]);
  for (let i = 1; i < outerPts.length; i++) {
    shape.lineTo(outerPts[i][0], outerPts[i][1]);
  }
  for (let i = innerPts.length - 1; i >= 0; i--) {
    shape.lineTo(innerPts[i][0], innerPts[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: yTop - yBot, bevelEnabled: false, steps: 1 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBot, 0);
  return geo;
}

function createEllipticalFriezePlaqueGeometry(
  rx: number,
  rz: number,
  centerZ: number,
  thStart: number,
  thEnd: number,
  yBot: number,
  yTop: number,
  backOffset: number,
  frontOffset: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  segs: number = 12,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number,
    nx: number, ny: number, nz: number,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  const sample = (t: number, offset: number) => {
    const th = thStart + t * (thEnd - thStart);
    const cx = Math.cos(th) * rx;
    const cz = centerZ - Math.sin(th) * rz;
    const nxRaw = Math.cos(th) * rz;
    const nzRaw = -Math.sin(th) * rx;
    const nLen = Math.max(1e-5, Math.hypot(nxRaw, nzRaw));
    const nx = -nxRaw / nLen;
    const nz = -nzRaw / nLen;
    return { x: cx + nx * offset, z: cz + nz * offset, nx, nz };
  };

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const f0 = sample(t0, frontOffset);
    const f1 = sample(t1, frontOffset);
    const b0 = sample(t0, backOffset);
    const b1 = sample(t1, backOffset);

    const ua = u0 + t0 * (u1 - u0);
    const ub = u0 + t1 * (u1 - u0);
    const fnx = (f0.nx + f1.nx) * 0.5;
    const fnz = (f0.nz + f1.nz) * 0.5;

    // Front inscribed face
    pushTri(f0.x, yBot, f0.z, ua, v0, f1.x, yBot, f1.z, ub, v0, f1.x, yTop, f1.z, ub, v1, fnx, 0, fnz);
    pushTri(f0.x, yBot, f0.z, ua, v0, f1.x, yTop, f1.z, ub, v1, f0.x, yTop, f0.z, ua, v1, fnx, 0, fnz);

    // Top bevel return
    pushTri(f0.x, yTop, f0.z, 0.03, 0.03, f1.x, yTop, f1.z, 0.03, 0.03, b1.x, yTop, b1.z, 0.03, 0.03, 0, 1, 0);
    pushTri(f0.x, yTop, f0.z, 0.03, 0.03, b1.x, yTop, b1.z, 0.03, 0.03, b0.x, yTop, b0.z, 0.03, 0.03, 0, 1, 0);

    // Bottom bevel return
    pushTri(b0.x, yBot, b0.z, 0.03, 0.03, b1.x, yBot, b1.z, 0.03, 0.03, f1.x, yBot, f1.z, 0.03, 0.03, 0, -1, 0);
    pushTri(b0.x, yBot, b0.z, 0.03, 0.03, f1.x, yBot, f1.z, 0.03, 0.03, f0.x, yBot, f0.z, 0.03, 0.03, 0, -1, 0);

    if (i === 0) {
      pushTri(b0.x, yBot, b0.z, 0.03, 0.03, f0.x, yBot, f0.z, 0.03, 0.03, f0.x, yTop, f0.z, 0.03, 0.03, -f0.nz, 0, f0.nx);
      pushTri(b0.x, yBot, b0.z, 0.03, 0.03, f0.x, yTop, f0.z, 0.03, 0.03, b0.x, yTop, b0.z, 0.03, 0.03, -f0.nz, 0, f0.nx);
    }
    if (i === segs - 1) {
      pushTri(f1.x, yBot, f1.z, 0.03, 0.03, b1.x, yBot, b1.z, 0.03, 0.03, b1.x, yTop, b1.z, 0.03, 0.03, f1.nz, 0, -f1.nx);
      pushTri(f1.x, yBot, f1.z, 0.03, 0.03, b1.x, yTop, b1.z, 0.03, 0.03, f1.x, yTop, f1.z, 0.03, 0.03, f1.nz, 0, -f1.nx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function createAtticColumnBaseGeometry(height: number = 0.24): THREE.BufferGeometry {
  const s = height / 0.24;
  const pts = [
    new THREE.Vector2(0.345, 0.0),
    new THREE.Vector2(0.356, 0.032 * s),
    new THREE.Vector2(0.338, 0.064 * s),
    new THREE.Vector2(0.286, 0.098 * s),
    new THREE.Vector2(0.286, 0.128 * s),
    new THREE.Vector2(0.314, 0.158 * s),
    new THREE.Vector2(0.304, 0.186 * s),
    new THREE.Vector2(0.268, 0.212 * s),
    new THREE.Vector2(0.255, height),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

function createEntasisColumnShaftGeometry(
  height: number = 2.7,
  rBot: number = 0.255,
  rTop: number = 0.205,
  flutes: number = 14,
): THREE.BufferGeometry {
  const uSegs = flutes * 4;
  const vSegs = 16;
  const dr = rBot - rTop;
  const grid: THREE.Vector3[][] = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const t = iv / vSegs;
    const y = t * height;
    // Classical entasis + top astragal necking ring
    let baseR: number;
    if (t < 0.93) {
      const k = t / 0.93;
      baseR = rBot - dr * (0.12 * k + 0.88 * Math.pow(k, 1.8));
    } else if (t < 0.955) {
      baseR = rTop;
    } else if (t < 0.985) {
      baseR = rTop + 0.018;
    } else {
      baseR = rTop + 0.004;
    }
    const fluteEnv = t > 0.05 && t < 0.91 ? Math.sin(((t - 0.05) / 0.86) * Math.PI) : 0;
    const fluteDepth = rBot * 0.022 * Math.min(1, fluteEnv * 3.2);
    const row: THREE.Vector3[] = [];
    for (let iu = 0; iu <= uSegs; iu++) {
      const ang = (iu / uSegs) * Math.PI * 2;
      const fluteWave = Math.pow(Math.max(0, Math.sin(ang * flutes)), 1.25);
      const r = baseR - fluteDepth * fluteWave;
      row.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
    }
    grid.push(row);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const p00 = grid[iv][iu];
      const p01 = grid[iv][iu + 1];
      const p10 = grid[iv + 1][iu];
      const p11 = grid[iv + 1][iu + 1];
      positions.push(
        p00.x, p00.y, p00.z, p10.x, p10.y, p10.z, p11.x, p11.y, p11.z,
        p00.x, p00.y, p00.z, p11.x, p11.y, p11.z, p01.x, p01.y, p01.z,
      );
      uvs.push(iu / uSegs, iv / vSegs, iu / uSegs, (iv + 1) / vSegs, (iu + 1) / uSegs, (iv + 1) / vSegs, iu / uSegs, iv / vSegs, (iu + 1) / uSegs, (iv + 1) / vSegs, (iu + 1) / uSegs, iv / vSegs);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createMonumentCapitalBellGeometry(height: number = 0.4, rBot: number = 0.205): THREE.BufferGeometry {
  const s = height / 0.4;
  const pts = [
    new THREE.Vector2(rBot, 0.0),
    new THREE.Vector2(rBot + 0.024, 0.04 * s),
    new THREE.Vector2(rBot + 0.012, 0.08 * s),
    new THREE.Vector2(rBot + 0.062, 0.165 * s),
    new THREE.Vector2(rBot + 0.04, 0.21 * s),
    new THREE.Vector2(rBot + 0.106, 0.305 * s),
    new THREE.Vector2(rBot + 0.128, 0.37 * s),
    new THREE.Vector2(rBot + 0.11, height),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

/**
 * Rebuilt 1931 Monument to Christ the King (way/681523988) in St. Patrick's Cathedral courtyard:
 * - Multi-tier white Carrara marble cruciform-circular podium matching all 29 OSM vertices (~27.5m span)
 * - Lower & upper grand staircases oriented toward Saint Patrick Street gate, plus lateral & rear stairways
 * - Turned vase-baluster balustrades, corner urn pedestals, flanking saint statues, and fluted globe-lamp standards
 * - Upper curved crypt retaining drum pierced with 7 circular porthole oculi
 * - Sanctuary frieze wall with S-scroll volutes, recessed "THOU ART PETER" altar canopy, Papal crests & Latin plaques
 * - Curved 6-column fluted Corinthian peristyle colonnade supporting curved entablature ("TO THE GREATER GLORY OF JESUS CHRIST KING")
 * - Central Dove sunburst pier, Christ the King statue, flanking kneeling angels, crown-bearing cherubs, tapered obelisk ("THY KINGDOM COME"), garland swag, and 17.5m cross finial
 */
export function buildChristTheKingMonument(
  b: ProcessedBuilding,
  cathedral: ProcessedBuilding | undefined,
  materials: HeritageMaterials,
  castShadows: boolean,
): StPatricksBuildResult {
  const group = new THREE.Group();
  group.name = 'hero_christ_the_king_monument';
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

  const cx = b.centroidLocal.x;
  const cz = b.centroidLocal.z;
  const westPortal = resolveCathedralWestPortalPoint(cathedral);
  const toCatX = westPortal.x - cx;
  const toCatZ = westPortal.z - cz;
  const toCatLen = Math.max(1e-4, Math.hypot(toCatX, toCatZ));
  // Front (+Z_local) faces directly WSW away from Cathedral West Portal toward Saint Patrick Street
  const frontX = -toCatX / toCatLen;
  const frontZ = -toCatZ / toCatLen;
  const yaw = Math.atan2(frontX, frontZ);

  const localRoot = new THREE.Group();
  localRoot.name = 'ctk_oriented_root';
  localRoot.position.set(cx, 0, cz);
  localRoot.rotation.y = yaw;
  group.add(localRoot);

  const marbleMat = materials.cathedralMarblePodium;
  const stepMat = materials.ctkStepMarble;
  const shadowMat = materials.archInteriorShadow;
  const inscriptionMat = materials.ctkInscriptionMarble;

  // Merged batch collectors to keep draw calls low while preserving crisp sculptural detail
  const mergedMarbleParts: THREE.BufferGeometry[] = [];
  const mergedTreadParts: THREE.BufferGeometry[] = [];
  const mergedBalusterParts: THREE.BufferGeometry[] = [];
  const mergedUrnParts: THREE.BufferGeometry[] = [];

  const balusterProto = createVaseBalusterPrototype(0.76);
  const urnProto = createClassicalUrnPrototype(0.98);
  const lanternFinialProto = createBaroqueLanternFinialGeometry(1.02);
  const boxProto = new THREE.BoxGeometry(1, 1, 1);

  const pushMarbleBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx: number = 0,
    ry: number = 0,
    rz: number = 0,
  ) => {
    mergedMarbleParts.push(normalizeAndTransformPart(boxProto, x, y, z, rx, ry, rz, w, h, d));
  };

  const pushMarblePart = (part: THREE.BufferGeometry | null) => {
    if (part) mergedMarbleParts.push(part);
  };

  const pushPier = (
    x: number,
    z: number,
    yBase: number,
    shaftH: number,
    shaftW: number = 0.88,
    ry: number = 0,
  ): number => {
    pushMarbleBox(shaftW + 0.1, 0.16, shaftW + 0.1, x, yBase + 0.08, z, 0, ry, 0);
    pushMarbleBox(shaftW, shaftH, shaftW, x, yBase + shaftH * 0.5, z, 0, ry, 0);
    const capY = yBase + shaftH + 0.07;
    pushMarbleBox(shaftW + 0.16, 0.14, shaftW + 0.16, x, capY, z, 0, ry, 0);
    return yBase + shaftH + 0.14;
  };

  const lampGlowGeo = trackGeo(new THREE.SphereGeometry(0.18, 12, 10));
  const lampBaseGeo = trackGeo(createAtticColumnBaseGeometry(0.15));
  const flutedColShaftGeo = trackGeo(createEntasisColumnShaftGeometry(2.38, 0.112, 0.084, 12));
  let lampCounter = 0;

  const addLampStandardOnPier = (px: number, pyTop: number, pz: number) => {
    const id = lampCounter++;
    pushMarbleBox(0.48, 0.1, 0.48, px, pyTop + 0.05, pz);
    const lBase = makeMesh(lampBaseGeo, marbleMat, `ctk_mid_lamp_base_${id}`, false);
    lBase.scale.set(0.36, 1, 0.36);
    lBase.position.set(px, pyTop + 0.1, pz);
    const col = makeMesh(flutedColShaftGeo, marbleMat, `ctk_mid_lamp_col_${id}`, castShadows);
    col.position.set(px, pyTop + 0.25, pz);
    pushMarbleBox(0.32, 0.08, 0.32, px, pyTop + 2.67, pz);
    pushMarbleBox(0.22, 0.05, 0.22, px, pyTop + 2.74, pz);
    const globe = makeMesh(lampGlowGeo, materials.marketLanternGlow, `ctk_mid_lamp_globe_${id}`, false);
    globe.position.set(px, pyTop + 2.94, pz);
    localRoot.add(lBase, col, globe);
  };

  const addBalusterSpan = (
    x0: number,
    z0: number,
    yDeck0: number,
    x1: number,
    z1: number,
    yDeck1: number,
    balusterCount: number,
    scale: number = 0.96,
    endInset: number = 0,
  ) => {
    pushMarblePart(createQuadPrismSegment(x0, z0, yDeck0, yDeck0 + 0.14, x1, z1, yDeck1, yDeck1 + 0.14, 0.32, 0.02));
    pushMarblePart(
      createQuadPrismSegment(x0, z0, yDeck0 + 0.87, yDeck0 + 1.01, x1, z1, yDeck1 + 0.87, yDeck1 + 1.01, 0.38, 0.02),
    );
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    if (balusterCount <= 0 || segLen <= endInset * 2 + 0.05) return;
    const ry = Math.atan2(x1 - x0, z1 - z0);
    const tMin = endInset / segLen;
    const tMax = 1 - tMin;
    for (let i = 0; i < balusterCount; i++) {
      const f = tMin + ((i + 0.5) / balusterCount) * (tMax - tMin);
      const bx = x0 + (x1 - x0) * f;
      const bz = z0 + (z1 - z0) * f;
      const by = yDeck0 + (yDeck1 - yDeck0) * f + 0.13;
      mergedBalusterParts.push(
        normalizeAndTransformPart(balusterProto, bx, by, bz, 0, ry, 0, scale, 1.0, scale),
      );
    }
  };

  // =========================================================================
  // 1. LOWER MIDDLE TERRACE DRUM (y: 0.10 .. 1.90m, R = 10.45m, Carrara marble)
  // =========================================================================
  const midDrumPlinth = makeMesh(
    trackGeo(new THREE.CylinderGeometry(10.62, 10.74, 0.24, 40)),
    marbleMat,
    'ctk_mid_drum_plinth',
    false,
  );
  midDrumPlinth.position.y = 0.22;
  const midDrumWall = makeMesh(
    trackGeo(new THREE.CylinderGeometry(10.44, 10.52, 1.38, 40)),
    marbleMat,
    'ctk_mid_drum_wall',
    castShadows,
  );
  midDrumWall.position.y = 1.03;
  const midDrumCornice = makeMesh(
    trackGeo(new THREE.CylinderGeometry(10.68, 10.46, 0.18, 40)),
    marbleMat,
    'ctk_mid_drum_cornice',
    false,
  );
  midDrumCornice.position.y = 1.81;
  localRoot.add(midDrumPlinth, midDrumWall, midDrumCornice);

  // Subtle vertical ashlar pilasters articulating the curved lower drum retaining wall
  for (let i = 0; i < 20; i++) {
    const th = (i / 20) * Math.PI * 2;
    const px = Math.sin(th) * 10.48;
    const pz = Math.cos(th) * 10.48;
    pushMarbleBox(0.32, 1.44, 0.14, px, 1.04, pz, 0, th, 0);
  }

  // =========================================================================
  // 2. CEREMONIAL FRONTAL ASCENT, CONCAVE FORECOURT WINGS & CARDINAL STAIRWAYS
  // =========================================================================
  const stairsGroup = new THREE.Group();
  stairsGroup.name = 'ctk_grand_stairs';
  localRoot.add(stairsGroup);

  const addStepWithNosing = (
    parts: THREE.BufferGeometry[],
    treadParts: THREE.BufferGeometry[],
    cxStep: number,
    zBack: number,
    zFront: number,
    yLow: number,
    topY: number,
    width: number,
  ) => {
    const len = zFront - zBack;
    const nosingH = 0.05;
    const riserH = Math.max(0.05, topY - nosingH - yLow);
    parts.push(
      normalizeAndTransformPart(boxProto, cxStep, yLow + riserH * 0.5, zBack + len * 0.5, 0, 0, 0, width, riserH, len),
    );
    const nosingLen = len + 0.055;
    treadParts.push(
      normalizeAndTransformPart(
        boxProto,
        cxStep,
        topY - nosingH * 0.5,
        zBack - 0.01 + nosingLen * 0.5,
        0,
        0,
        0,
        width + 0.05,
        nosingH,
        nosingLen,
      ),
    );
  };

  const addCardinalStairway = (opts: {
    width: number;
    innerR: number;
    outerR: number;
    rotY: number;
    steps: number;
    yLow: number;
    yHigh: number;
    offsetAlongX?: number;
    addCornerUrns?: boolean;
    addOuterPiers?: boolean;
  }) => {
    const stairSub = new THREE.Group();
    stairSub.rotation.y = opts.rotY;
    const ox = opts.offsetAlongX ?? 0;
    const run = opts.outerR - opts.innerR;
    const rise = opts.yHigh - opts.yLow;
    const stepD = run / opts.steps;
    const stepH = rise / opts.steps;

    const stairParts: THREE.BufferGeometry[] = [];
    const stairTreadParts: THREE.BufferGeometry[] = [];
    for (let s = 0; s < opts.steps; s++) {
      const topY = opts.yHigh - s * stepH;
      const zBack = opts.innerR + s * stepD - 0.03;
      const isBottomStep = s === opts.steps - 1;
      const zFront = opts.innerR + (s + 1) * stepD + (isBottomStep ? 0.22 : 0.01);
      const wFlare = opts.width + (isBottomStep ? 0.42 : s === opts.steps - 2 ? 0.2 : 0);
      addStepWithNosing(stairParts, stairTreadParts, ox, zBack, zFront, opts.yLow, topY, wFlare);
    }

    // Smooth continuous sloped marble cheek walls, lower curbs, turned balusters & upper handrails
    const halfW = opts.width * 0.5 + 0.26;
    const zCheekTop = opts.innerR - 0.15;
    const zCheekBot = opts.outerR + 0.15;
    for (const side of [-1, 1]) {
      const sx = ox + side * halfW;
      const cheekWall = createQuadPrismSegment(
        sx,
        zCheekTop,
        opts.yLow - 0.02,
        opts.yHigh,
        sx,
        zCheekBot,
        opts.yLow - 0.02,
        opts.yLow,
        0.48,
        0.02,
      );
      if (cheekWall) stairParts.push(cheekWall);

      const lowerCurb = createQuadPrismSegment(
        sx,
        zCheekTop,
        opts.yHigh,
        opts.yHigh + 0.14,
        sx,
        zCheekBot,
        opts.yLow,
        opts.yLow + 0.14,
        0.34,
        0.02,
      );
      if (lowerCurb) stairParts.push(lowerCurb);

      const capRail = createQuadPrismSegment(
        sx,
        zCheekTop,
        opts.yHigh + 0.87,
        opts.yHigh + 1.01,
        sx,
        zCheekBot,
        opts.yLow + 0.87,
        opts.yLow + 1.01,
        0.38,
        0.02,
      );
      if (capRail) stairParts.push(capRail);

      const bCount = Math.max(6, Math.round(run / 0.56));
      for (let bIdx = 0; bIdx < bCount; bIdx++) {
        const frac = (bIdx + 0.5) / bCount;
        const bz = opts.innerR + frac * run;
        const by = opts.yHigh - frac * rise + 0.13;
        const bWorld = new THREE.Vector3(sx, by, bz).applyAxisAngle(new THREE.Vector3(0, 1, 0), opts.rotY);
        mergedBalusterParts.push(
          normalizeAndTransformPart(balusterProto, bWorld.x, bWorld.y, bWorld.z, 0, opts.rotY, 0, 0.95, 1.0, 0.95),
        );
      }

      if (opts.addOuterPiers !== false) {
        const footZ = opts.outerR + 0.34;
        stairParts.push(normalizeAndTransformPart(boxProto, sx, opts.yLow + 0.08, footZ, 0, 0, 0, 1.08, 0.16, 1.08));
        stairParts.push(normalizeAndTransformPart(boxProto, sx, opts.yLow + 0.62, footZ, 0, 0, 0, 0.96, 1.04, 0.96));
        stairParts.push(normalizeAndTransformPart(boxProto, sx, opts.yLow + 1.21, footZ, 0, 0, 0, 1.14, 0.14, 1.14));
        if (opts.addCornerUrns !== false) {
          const urnPos = new THREE.Vector3(sx, opts.yLow + 1.28, footZ).applyAxisAngle(
            new THREE.Vector3(0, 1, 0),
            opts.rotY,
          );
          mergedUrnParts.push(
            normalizeAndTransformPart(urnProto, urnPos.x, urnPos.y, urnPos.z, 0, 0, 0, 0.9, 0.9, 0.9),
          );
        }
      }
    }

    const stairGeo = mergeNormalizedParts(stairParts, trackGeo);
    if (stairGeo) {
      stairSub.add(makeMesh(stairGeo, marbleMat, `ctk_stair_flight_${Math.round(opts.rotY * 100)}`, castShadows));
    }
    const stairTreadGeo = mergeNormalizedParts(stairTreadParts, trackGeo);
    if (stairTreadGeo) {
      stairSub.add(makeMesh(stairTreadGeo, stepMat, `ctk_stair_treads_${Math.round(opts.rotY * 100)}`, false));
    }
    stairsGroup.add(stairSub);
  };

  // --- 2A. Lower Flared Frontal Flight (z: 9.52 .. 13.45m, y: 0.12 -> 1.90m, 10 flared steps) ---
  const lowerFrontParts: THREE.BufferGeometry[] = [];
  const lowerSteps = 10;
  const lowerZTop = 9.52;
  const lowerZBot = 13.45;
  const lowerRun = lowerZBot - lowerZTop;
  const lowerRise = 1.9 - 0.12;
  const lowerCheekX = (side: number, t: number) => side * (4.02 + 1.13 * Math.pow(t, 1.45));
  const lowerCheekZ = (t: number) => lowerZTop + t * (13.25 - lowerZTop);
  const lowerCheekY = (t: number) => 1.9 - t * lowerRise;

  for (let s = 0; s < lowerSteps; s++) {
    const tBack = s / lowerSteps;
    const tFront = (s + 1) / lowerSteps;
    const tMid = (tBack + tFront) * 0.5;
    const topY = 1.9 - s * (lowerRise / lowerSteps);
    const zBack = lowerZTop + tBack * lowerRun - 0.03;
    const isBottom = s === lowerSteps - 1;
    const zFront = lowerZTop + tFront * lowerRun + (isBottom ? 0.28 : 0.01);
    const clearW = Math.abs(lowerCheekX(1, tMid)) * 2 - 0.48 + (isBottom ? 0.36 : 0);
    addStepWithNosing(lowerFrontParts, mergedTreadParts, 0, zBack, zFront, 0.12, topY, clearW);
  }

  // Solid Middle Terrace Landing Bridge (z: 8.60 .. 9.56m, y: 0.10 .. 1.898m)
  lowerFrontParts.push(normalizeAndTransformPart(boxProto, 0, 0.999, 9.08, 0, 0, 0, 8.2, 1.798, 0.98));

  // Concave Flared Cheek Walls & Sloped-Curved Balustrades (Pier B -> Lower Forecourt Corner Pier A)
  const curveSegs = 8;
  for (const side of [-1, 1]) {
    // Pier B at middle landing 3-way junction (x = +-4.02, z = 9.18) uniting upper stairs, lower stairs & drum rail
    const pierBTop = pushPier(side * 4.02, 9.18, 1.9, 1.0, 0.92, 0);
    mergedUrnParts.push(normalizeAndTransformPart(urnProto, side * 4.02, pierBTop, 9.18, 0, 0, 0, 0.88, 0.88, 0.88));
    pushMarbleBox(0.92, 1.8, 0.92, side * 4.02, 1.0, 9.18);

    // Concave flared cheek from Pier B front face (side*4.02, 9.52) down to Pier A (side*5.15, 13.25)
    for (let i = 0; i < curveSegs; i++) {
      const t0 = i / curveSegs;
      const t1 = (i + 1) / curveSegs;
      const x0 = lowerCheekX(side, t0);
      const z0 = lowerCheekZ(t0);
      const y0 = lowerCheekY(t0);
      const x1 = lowerCheekX(side, t1);
      const z1 = lowerCheekZ(t1);
      const y1 = lowerCheekY(t1);

      const cheekWall = createQuadPrismSegment(x0, z0, 0.1, y0, x1, z1, 0.1, y1, 0.48, 0.02);
      if (cheekWall) lowerFrontParts.push(cheekWall);
      const curb = createQuadPrismSegment(x0, z0, y0, y0 + 0.14, x1, z1, y1, y1 + 0.14, 0.34, 0.02);
      if (curb) lowerFrontParts.push(curb);
      const rail = createQuadPrismSegment(x0, z0, y0 + 0.87, y0 + 1.01, x1, z1, y1 + 0.87, y1 + 1.01, 0.38, 0.02);
      if (rail) lowerFrontParts.push(rail);

      if (i < curveSegs - 1) {
        const tm = (t0 + t1) * 0.5;
        const bx = lowerCheekX(side, tm);
        const bz = lowerCheekZ(tm);
        const by = lowerCheekY(tm) + 0.13;
        const ry = Math.atan2(x1 - x0, z1 - z0);
        mergedBalusterParts.push(normalizeAndTransformPart(balusterProto, bx, by, bz, 0, ry, 0, 0.95, 1.0, 0.95));
      }
    }

    // Pier A at lower front corner (x = +-5.15, z = 13.25)
    const pierATop = pushPier(side * 5.15, 13.25, 0.1, 1.34, 0.98, 0);
    mergedUrnParts.push(normalizeAndTransformPart(urnProto, side * 5.15, pierATop, 13.25, 0, 0, 0, 0.94, 0.94, 0.94));
  }

  const lowerFrontGeo = mergeNormalizedParts(lowerFrontParts, trackGeo);
  if (lowerFrontGeo) {
    stairsGroup.add(makeMesh(lowerFrontGeo, marbleMat, 'ctk_stair_flight_0_lower', castShadows));
  }

  // --- 2B. Upper Grand Frontal Staircase (z: 2.75 .. 8.74m, y: 1.90 -> 3.88m, 12 crisp steps) ---
  addCardinalStairway({
    width: 7.56,
    innerR: 2.75,
    outerR: 8.74,
    rotY: 0,
    steps: 12,
    yLow: 1.9,
    yHigh: 3.88,
    addCornerUrns: false,
    addOuterPiers: false,
  });

  // --- 2C. Rear (-Z), Left (-X), Right (+X) Cardinal Wing Stairways (matching OSM 29-vertex footprint) ---
  // Rear (-Z) wing: centered at x = 0, outer z = -14.70m
  addCardinalStairway({
    width: 7.64,
    innerR: 9.45,
    outerR: 14.35,
    rotY: Math.PI,
    steps: 10,
    yLow: 0.12,
    yHigh: 1.9,
    addCornerUrns: true,
  });
  // Left (-X) wing: centered at z = -1.35m (OSM z: -6.19 .. +3.21), outer x = -14.70m
  addCardinalStairway({
    width: 7.64,
    innerR: 9.45,
    outerR: 14.35,
    rotY: -Math.PI / 2,
    steps: 10,
    yLow: 0.12,
    yHigh: 1.9,
    offsetAlongX: -1.35,
    addCornerUrns: true,
  });
  // Right (+X) wing: centered at z = -0.60m (OSM z: -5.34 .. +3.88), outer x = +14.70m
  addCardinalStairway({
    width: 7.64,
    innerR: 9.45,
    outerR: 14.35,
    rotY: Math.PI / 2,
    steps: 10,
    yLow: 0.12,
    yHigh: 1.9,
    offsetAlongX: 0.6,
    addCornerUrns: true,
  });

  // --- 2D. Middle Terrace Quadrant Balustrades, Front-Side Saint Statues & Lamp Standards ---
  // Exact pier angles on R = 10.12m snapped directly to the stair cheek coordinates (0 gaps, 0 overlaps)
  const rMidBal = 10.12;
  const angFrontGateR = Math.atan2(4.02, Math.sqrt(rMidBal * rMidBal - 4.02 * 4.02)); // ~0.408
  const angMidLampR = 0.565;
  const angRightFront = Math.atan2(Math.sqrt(rMidBal * rMidBal - 3.46 * 3.46), 3.46); // +X front cheek z = +3.46
  const angRightRear = Math.atan2(Math.sqrt(rMidBal * rMidBal - 4.66 * 4.66), -4.66); // +X rear cheek z = -4.66
  const angRearRight = Math.atan2(4.08, -Math.sqrt(rMidBal * rMidBal - 4.08 * 4.08));
  const angRearLeft = Math.PI * 2 - angRearRight;
  const angLeftRear = Math.PI * 2 - Math.atan2(Math.sqrt(rMidBal * rMidBal - 5.41 * 5.41), -5.41); // -X rear cheek z = -5.41
  const angLeftFront = Math.PI * 2 - Math.atan2(Math.sqrt(rMidBal * rMidBal - 2.71 * 2.71), 2.71); // -X front cheek z = +2.71
  const angMidLampL = Math.PI * 2 - angMidLampR;
  const angFrontGateL = Math.PI * 2 - angFrontGateR;

  const addCurvedMiddleBalustradeArc = (a0: number, a1: number, segs: number) => {
    const pierClearAng = 0.5 / rMidBal;
    const bA0 = a0 + pierClearAng;
    const bA1 = a1 - pierClearAng;
    const balCount = Math.max(2, segs);
    for (let i = 0; i < segs; i++) {
      const th0 = a0 + (i / segs) * (a1 - a0);
      const th1 = a0 + ((i + 1) / segs) * (a1 - a0);
      const x0 = Math.sin(th0) * rMidBal;
      const z0 = Math.cos(th0) * rMidBal;
      const x1 = Math.sin(th1) * rMidBal;
      const z1 = Math.cos(th1) * rMidBal;
      addBalusterSpan(x0, z0, 1.9, x1, z1, 1.9, 0, 0.96);
    }
    if (bA1 > bA0) {
      for (let i = 0; i < balCount; i++) {
        const th = bA0 + ((i + 0.5) / balCount) * (bA1 - bA0);
        const bx = Math.sin(th) * rMidBal;
        const bz = Math.cos(th) * rMidBal;
        mergedBalusterParts.push(normalizeAndTransformPart(balusterProto, bx, 2.03, bz, 0, th, 0, 0.96, 1.0, 0.96));
      }
    }
  };

  addCurvedMiddleBalustradeArc(angFrontGateR, angMidLampR, 2);
  addCurvedMiddleBalustradeArc(angMidLampR, angRightFront, 10);
  addCurvedMiddleBalustradeArc(angRightRear, angRearRight, 11);
  addCurvedMiddleBalustradeArc(angRearLeft, angLeftRear, 10);
  addCurvedMiddleBalustradeArc(angLeftFront, angMidLampL, 11);
  addCurvedMiddleBalustradeArc(angMidLampL, angFrontGateL, 2);

  // Sculpted Saint statues standing on tall panelled pedestals flanking the middle terrace wings (matching Photo B)
  const saintRobeGeo = trackGeo(
    createSculptedDrapedRobeGeometry({
      height: 1.44,
      baseY: 0.0,
      hemRx: 0.24,
      hemRz: 0.19,
      waistRx: 0.15,
      waistRz: 0.125,
      shoulderRx: 0.21,
      shoulderRz: 0.115,
      leanForwardZ: 0.025,
      foldDepth: 0.024,
    }),
  );
  const saintHeadGeo = trackGeo(createSculptedHeadGeometry({ radius: 0.102, hasBeard: false, hairStyle: 'angel' }));

  const addSaintStatueOnPier = (px: number, pyTop: number, pz: number, rotY: number, idx: number) => {
    const saintGrp = new THREE.Group();
    saintGrp.name = `ctk_pier_saint_grp_${idx}`;
    saintGrp.position.set(px, pyTop, pz);
    saintGrp.rotation.y = rotY;
    localRoot.add(saintGrp);

    // Tall stepped pedestal plinth above terrace pier cap
    const stBase = makeMesh(
      trackGeo(createBoxGeometryWorldUV(0.68, 0.42, 0.68, 0.3)),
      marbleMat,
      `ctk_pier_saint_base_${idx}`,
      false,
    );
    stBase.position.set(0, 0.21, 0);
    const stBaseCap = makeMesh(
      trackGeo(createBoxGeometryWorldUV(0.74, 0.08, 0.74, 0.3)),
      marbleMat,
      `ctk_pier_saint_cap_${idx}`,
      false,
    );
    stBaseCap.position.set(0, 0.44, 0);

    const stBody = makeMesh(saintRobeGeo, marbleMat, `ctk_pier_saint_body_${idx}`, castShadows);
    stBody.position.set(0, 0.48, 0);

    const stNeck = makeMesh(
      trackGeo(createLoftedTubeGeometry([new THREE.Vector3(0, 1.84, 0.01), new THREE.Vector3(0, 1.98, 0.02)], [0.06, 0.048], [0.056, 0.046], 8)),
      marbleMat,
      `ctk_pier_saint_neck_${idx}`,
      false,
    );
    const stHead = makeMesh(saintHeadGeo, marbleMat, `ctk_pier_saint_head_${idx}`, false);
    stHead.position.set(0, 2.04, 0.025);
    stHead.rotation.x = 0.06;

    // Draped head-veil / mantle cowl curving from crown over shoulders
    const stVeil = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(-0.18, 1.72, -0.02),
            new THREE.Vector3(-0.13, 2.06, -0.04),
            new THREE.Vector3(0, 2.16, -0.02),
            new THREE.Vector3(0.13, 2.06, -0.04),
            new THREE.Vector3(0.18, 1.72, -0.02),
          ],
          [0.055, 0.075, 0.09, 0.075, 0.055],
          [0.032, 0.048, 0.06, 0.048, 0.032],
          8,
        ),
      ),
      marbleMat,
      `ctk_pier_saint_veil_${idx}`,
      false,
    );

    // Folded praying / cross-holding arms & sculpted hands
    for (const s of [-1, 1] as const) {
      const sArm = makeMesh(
        trackGeo(
          createLoftedTubeGeometry(
            [
              new THREE.Vector3(s * 0.17, 1.8, 0.01),
              new THREE.Vector3(s * 0.2, 1.56, 0.09),
              new THREE.Vector3(s * 0.05, 1.62, 0.17),
            ],
            [0.048, 0.04, 0.028],
            [0.044, 0.036, 0.024],
            8,
          ),
        ),
        marbleMat,
        `ctk_pier_saint_arm_${idx}_${s}`,
        false,
      );
      const sHand = makeMesh(trackGeo(createSculptedHandGeometry((-s) as -1 | 1, 0.35, 0.65)), marbleMat, `ctk_pier_saint_hand_${idx}_${s}`, false);
      sHand.position.set(s * 0.05, 1.62, 0.17);
      orientMeshToDirection(sHand, new THREE.Vector3(s * -0.45, 0.78, 0.42), new THREE.Vector3(0, 0.2, 0.96));
      saintGrp.add(sArm, sHand);
    }

    saintGrp.add(stBase, stBaseCap, stBody, stNeck, stHead, stVeil);
  };

  // Middle terrace junction piers: Saint statues at front-left/right wings, Lamp columns on front/rear piers
  const midPierSpecs: Array<{ ang: number; kind: 'lamp' | 'saint'; idx: number }> = [
    { ang: angMidLampR, kind: 'lamp', idx: 0 },
    { ang: angRightFront, kind: 'saint', idx: 0 },
    { ang: angRightRear, kind: 'lamp', idx: 1 },
    { ang: angRearRight, kind: 'lamp', idx: 2 },
    { ang: angRearLeft, kind: 'lamp', idx: 3 },
    { ang: angLeftRear, kind: 'lamp', idx: 4 },
    { ang: angLeftFront, kind: 'saint', idx: 3 },
    { ang: angMidLampL, kind: 'lamp', idx: 5 },
  ];

  for (const spec of midPierSpecs) {
    const px = Math.sin(spec.ang) * rMidBal;
    const pz = Math.cos(spec.ang) * rMidBal;
    const topY = pushPier(px, pz, 1.9, 1.0, 0.94, spec.ang);
    if (spec.kind === 'saint') {
      // Ground-to-terrace buttress pier face under the Saint pedestal so it reads as a continuous monumental pier
      pushMarbleBox(1.06, 1.82, 1.06, px, 1.01, pz, 0, spec.ang, 0);
      addSaintStatueOnPier(px, topY, pz, spec.ang * 0.45, spec.idx);
    } else {
      addLampStandardOnPier(px, topY, pz);
    }
  }

  // --- 2E. Concave Lower Forecourt Parapet Wings & Crescent Planter Terraces (Pier A <-> Saint Piers) ---
  for (const side of [-1, 1]) {
    const p0x = side * 5.15;
    const p0z = 13.25;
    const p1x = side * 8.55;
    const p1z = 10.65;
    const saintX = side > 0 ? Math.sin(angRightFront) * rMidBal : Math.sin(angLeftFront) * rMidBal;
    const saintZ = side > 0 ? Math.cos(angRightFront) * rMidBal : Math.cos(angLeftFront) * rMidBal;
    const p2x = saintX;
    const p2z = saintZ + 0.45;

    const bezPt = (t: number) => {
      const omt = 1 - t;
      return {
        x: omt * omt * p0x + 2 * omt * t * p1x + t * t * p2x,
        z: omt * omt * p0z + 2 * omt * t * p1z + t * t * p2z,
      };
    };

    const fcSegs = 10;
    const deckShape = new THREE.Shape();
    deckShape.moveTo(p0x, -p0z);
    for (let i = 1; i <= fcSegs; i++) {
      const pt = bezPt(i / fcSegs);
      deckShape.lineTo(pt.x, -pt.z);
    }
    const angInnerStart = Math.atan2(p2x, p2z);
    const angInnerEnd = Math.atan2(side * 4.02, 9.45);
    for (let i = 0; i <= fcSegs; i++) {
      const a = angInnerStart + (i / fcSegs) * (angInnerEnd - angInnerStart);
      deckShape.lineTo(Math.sin(a) * 10.05, -(Math.cos(a) * 10.05));
    }
    deckShape.closePath();

    const pocketGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 0.36, bevelEnabled: false, steps: 1 });
    pocketGeo.rotateX(-Math.PI / 2);
    pocketGeo.translate(0, 0.1, 0);
    pushMarblePart(normalizeAndTransformPart(pocketGeo, 0, 0, 0));
    pocketGeo.dispose();

    for (let i = 0; i < fcSegs; i++) {
      const t0 = i / fcSegs;
      const t1 = (i + 1) / fcSegs;
      const a = bezPt(t0);
      const bPt = bezPt(t1);
      const yDeck0 = 0.42 + t0 * 0.42;
      const yDeck1 = 0.42 + t1 * 0.42;
      pushMarblePart(createQuadPrismSegment(a.x, a.z, 0.1, yDeck0, bPt.x, bPt.z, 0.1, yDeck1, 0.38, 0.02));
      addBalusterSpan(a.x, a.z, yDeck0, bPt.x, bPt.z, yDeck1, 1, 0.94);
    }
  }

  // =========================================================================
  // 3. UPPER CRYPT DRUM WITH OCULI, FRONT WING BALUSTRADES & TOP LAMP STANDARDS (y: 1.90 .. 3.88m)
  // =========================================================================
  const upperDrumCenterZ = -1.2;
  const rUpperDrum = 7.75;
  const upperFrontZ = 2.75;
  const upperChordHalfW = Math.sqrt(rUpperDrum * rUpperDrum - (upperFrontZ - upperDrumCenterZ) ** 2);
  const upperDrumArcStart = Math.atan2(upperChordHalfW, upperFrontZ - upperDrumCenterZ);
  const upperDrumArcLen = Math.PI * 2 - 2 * upperDrumArcStart;

  const upperDrumPlinth = makeMesh(
    trackGeo(
      new THREE.CylinderGeometry(
        rUpperDrum + 0.12,
        rUpperDrum + 0.22,
        0.22,
        32,
        1,
        false,
        upperDrumArcStart,
        upperDrumArcLen,
      ),
    ),
    marbleMat,
    'ctk_upper_drum_plinth',
    false,
  );
  upperDrumPlinth.position.set(0, 1.99, upperDrumCenterZ);

  const upperDrumWall = makeMesh(
    trackGeo(
      new THREE.CylinderGeometry(
        rUpperDrum,
        rUpperDrum + 0.08,
        1.62,
        32,
        1,
        false,
        upperDrumArcStart,
        upperDrumArcLen,
      ),
    ),
    marbleMat,
    'ctk_upper_crypt_drum',
    castShadows,
  );
  upperDrumWall.position.set(0, 2.9, upperDrumCenterZ);

  const upperDrumCornice = makeMesh(
    trackGeo(
      new THREE.CylinderGeometry(
        rUpperDrum + 0.22,
        rUpperDrum + 0.04,
        0.18,
        32,
        1,
        false,
        upperDrumArcStart,
        upperDrumArcLen,
      ),
    ),
    marbleMat,
    'ctk_upper_drum_cornice',
    false,
  );
  upperDrumCornice.position.set(0, 3.79, upperDrumCenterZ);
  localRoot.add(upperDrumPlinth, upperDrumWall, upperDrumCornice);

  // Exact tangent chord upper terrace body (z <= +2.75m, R = 7.75m, zero corner overhang)
  const chordBodyGeo = createChordTerraceDeckGeometry(rUpperDrum, upperDrumCenterZ, upperFrontZ, 1.88, 3.88);
  pushMarblePart(normalizeAndTransformPart(chordBodyGeo, 0, 0, 0));
  chordBodyGeo.dispose();
  // Moulded cornice rim along the front upper chord wing edges
  pushMarbleBox(upperChordHalfW * 2 + 0.16, 0.18, 0.22, 0, 3.788, upperFrontZ + 0.1);

  // 7 Circular Crypt Porthole Oculi piercing the curved side & rear walls of the upper drum
  const oculusRimGeo = trackGeo(new THREE.TorusGeometry(0.4, 0.075, 8, 16));
  const oculusDarkGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.16, 16));
  oculusDarkGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 7; i++) {
    const ang = Math.PI * 0.46 + (i / 6) * (Math.PI * 1.08);
    const ox = Math.sin(ang) * (rUpperDrum + 0.04);
    const oz = upperDrumCenterZ + Math.cos(ang) * (rUpperDrum + 0.04);
    const rim = makeMesh(oculusRimGeo, marbleMat, `ctk_crypt_oculus_rim_${i}`, false);
    rim.position.set(ox, 2.9, oz);
    rim.rotation.y = ang;
    const dark = makeMesh(oculusDarkGeo, shadowMat, `ctk_crypt_oculus_glass_${i}`, false);
    dark.position.set(ox, 2.9, oz);
    dark.rotation.y = ang;
    localRoot.add(rim, dark);
  }

  // Top Sanctuary Corner Piers (Pier C at stair top) + Front Wing Balustrades + Upper Corner Lamp Piers (Pier D)
  const rUpperBal = rUpperDrum - 0.15; // 7.60m
  const pierDz = upperFrontZ - 0.06 - upperDrumCenterZ;
  const pierDx = Math.sqrt(rUpperBal * rUpperBal - pierDz * pierDz); // ~6.55m
  const upAng0 = Math.atan2(pierDx, pierDz);
  const upAng1 = Math.PI * 2 - upAng0;

  for (const side of [-1, 1]) {
    // Pier C at top of upper 12-step flight (leaves Papal dado wing behind completely unobstructed)
    const pierCTop = pushPier(side * 4.02, upperFrontZ, 3.88, 0.94, 0.82, 0);
    mergedUrnParts.push(
      normalizeAndTransformPart(urnProto, side * 4.02, pierCTop, upperFrontZ, 0, 0, 0, 0.82, 0.82, 0.82),
    );

    // Pier D at upper terrace front-outer corner with tall fluted marble lamp column
    const pierDX = side * pierDx;
    const pierDZ = upperFrontZ - 0.06;
    const pierDTop = pushPier(pierDX, pierDZ, 3.88, 1.0, 0.86, side * upAng0);
    addLampStandardOnPier(pierDX, pierDTop, pierDZ);
  }

  // Curved Upper Terrace Rear Balustrade (Pier D_R -> Rear -> Pier D_L) with 2 rear-side lamp piers
  const upRearArcSplit = [
    upAng0,
    upAng0 + (upAng1 - upAng0) / 3,
    upAng0 + ((upAng1 - upAng0) * 2) / 3,
    upAng1,
  ];
  const upPierClearAng = 0.48 / rUpperBal;
  for (let bay = 0; bay < 3; bay++) {
    const bA0 = upRearArcSplit[bay];
    const bA1 = upRearArcSplit[bay + 1];
    const railSegs = 12;
    for (let i = 0; i < railSegs; i++) {
      const th0 = bA0 + (i / railSegs) * (bA1 - bA0);
      const th1 = bA0 + ((i + 1) / railSegs) * (bA1 - bA0);
      addBalusterSpan(
        Math.sin(th0) * rUpperBal,
        upperDrumCenterZ + Math.cos(th0) * rUpperBal,
        3.88,
        Math.sin(th1) * rUpperBal,
        upperDrumCenterZ + Math.cos(th1) * rUpperBal,
        3.88,
        0,
        0.9,
      );
    }
    const balA0 = bA0 + upPierClearAng;
    const balA1 = bA1 - upPierClearAng;
    const balCount = 16;
    for (let i = 0; i < balCount; i++) {
      const th = balA0 + ((i + 0.5) / balCount) * (balA1 - balA0);
      const bx = Math.sin(th) * rUpperBal;
      const bz = upperDrumCenterZ + Math.cos(th) * rUpperBal;
      mergedBalusterParts.push(normalizeAndTransformPart(balusterProto, bx, 4.01, bz, 0, th, 0, 0.9, 0.96, 0.9));
    }
    if (bay < 2) {
      const pAng = upRearArcSplit[bay + 1];
      const rx = Math.sin(pAng) * rUpperBal;
      const rz = upperDrumCenterZ + Math.cos(pAng) * rUpperBal;
      const rPierTop = pushPier(rx, rz, 3.88, 1.0, 0.86, pAng);
      addLampStandardOnPier(rx, rPierTop, rz);
    }
  }

  // =========================================================================
  // 4. SANCTUARY FRIEZE WINGS, S-SCROLL VOLUTES & MENSA ALTAR (y: 3.88 .. 6.72m)
  // =========================================================================
  const friezeGroup = new THREE.Group();
  friezeGroup.name = 'ctk_sanctuary_frieze';
  localRoot.add(friezeGroup);

  const colCenterZ = 0.72;
  const colRx = 3.38;
  const colRz = 0.88;

  // Left & Right Papal dado wing walls flanking the End Pylons (|X|: 3.84 .. 6.32m, taller y: 3.88 .. 5.82m clearly visible above stairs)
  for (const side of [-1, 1]) {
    const wx = side * 5.08;
    const wz = 0.94;
    pushMarbleBox(2.54, 0.24, 0.84, wx, 4.0, wz);
    pushMarbleBox(2.48, 1.54, 0.74, wx, 4.89, wz);
    pushMarbleBox(2.58, 0.16, 0.88, wx, 5.74, wz);

    // Recessed framed dado panel holding dual-column PIUS XI / LEO XIII inscription & central Papal Coat-of-Arms
    pushMarbleBox(2.36, 0.06, 0.06, wx, 5.56, wz + 0.39);
    pushMarbleBox(2.36, 0.06, 0.06, wx, 4.22, wz + 0.39);
    pushMarbleBox(0.06, 1.28, 0.06, wx - 1.15, 4.89, wz + 0.39);
    pushMarbleBox(0.06, 1.28, 0.06, wx + 1.15, 4.89, wz + 0.39);

    const u0 = side < 0 ? 0.0 : 0.5;
    const u1 = side < 0 ? 0.5 : 1.0;
    const wingPlaqueGeo = trackGeo(createAtlasPlaqueGeometry(2.24, 1.26, 0.04, u0, 0.25, u1, 0.5));
    const wingPlaque = makeMesh(wingPlaqueGeo, inscriptionMat, `ctk_frieze_plaque_${side < 0 ? 'L' : 'R'}`, false);
    wingPlaque.position.set(wx, 4.89, wz + 0.37);
    friezeGroup.add(wingPlaque);

    // Raised oval Papal Coat-of-Arms shield, 3-tier turned Papal Tiara, crossed keys & wreath between text columns
    const armsRim = makeMesh(trackGeo(new THREE.TorusGeometry(0.24, 0.028, 8, 20)), marbleMat, `ctk_papal_arms_rim_${side < 0 ? 'L' : 'R'}`, false);
    armsRim.position.set(wx, 4.86, wz + 0.415);
    const armsDisc = makeMesh(trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.055, 16)), marbleMat, `ctk_papal_arms_${side < 0 ? 'L' : 'R'}`, false);
    armsDisc.rotation.x = Math.PI / 2;
    armsDisc.scale.set(0.84, 1.0, 1.08);
    armsDisc.position.set(wx, 4.86, wz + 0.4);
    const armsTiaraPts = [
      new THREE.Vector2(0.085, 0.0),
      new THREE.Vector2(0.095, 0.04),
      new THREE.Vector2(0.072, 0.06),
      new THREE.Vector2(0.082, 0.1),
      new THREE.Vector2(0.058, 0.12),
      new THREE.Vector2(0.066, 0.155),
      new THREE.Vector2(0.028, 0.185),
      new THREE.Vector2(0.0, 0.205),
    ];
    const armsTiara = makeMesh(trackGeo(new THREE.LatheGeometry(armsTiaraPts, 10)), marbleMat, `ctk_papal_tiara_${side < 0 ? 'L' : 'R'}`, false);
    armsTiara.position.set(wx, 5.1, wz + 0.415);
    const wingKeyA = makeMesh(trackGeo(new THREE.BoxGeometry(0.036, 0.48, 0.032)), marbleMat, `ctk_papal_keyA_${side}`, false);
    wingKeyA.position.set(wx, 4.86, wz + 0.405);
    wingKeyA.rotation.z = 0.62;
    const wingKeyB = makeMesh(trackGeo(new THREE.BoxGeometry(0.036, 0.48, 0.032)), marbleMat, `ctk_papal_keyB_${side}`, false);
    wingKeyB.position.set(wx, 4.86, wz + 0.405);
    wingKeyB.rotation.z = -0.62;
    friezeGroup.add(armsRim, armsDisc, armsTiara, wingKeyA, wingKeyB);

    // Sweeping Baroque Acanthus S-Scroll Volute Bolster curving up from outer dado to End Pylon (y = 5.82 .. 6.74m)
    const scrollGeo = trackGeo(createWingVoluteScrollGeometry(2.42, 0.92, 0.52));
    const scrollMesh = makeMesh(scrollGeo, marbleMat, `ctk_wing_scroll_${side < 0 ? 'L' : 'R'}`, castShadows);
    scrollMesh.position.set(wx, 5.82, wz);
    if (side < 0) scrollMesh.rotation.y = Math.PI;
    friezeGroup.add(scrollMesh);

    const voluteBarrel = makeMesh(trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.58, 14)), marbleMat, `ctk_volute_${side < 0 ? 'L' : 'R'}`, false);
    voluteBarrel.rotation.x = Math.PI / 2;
    voluteBarrel.position.set(side * 6.18, 6.06, wz);
    const innerLeafScroll = makeMesh(trackGeo(new THREE.CylinderGeometry(0.17, 0.17, 0.58, 12)), marbleMat, `ctk_volute_in_${side < 0 ? 'L' : 'R'}`, false);
    innerLeafScroll.rotation.x = Math.PI / 2;
    innerLeafScroll.position.set(side * 4.22, 6.52, wz);
    friezeGroup.add(voluteBarrel, innerLeafScroll);

    // Concentric carved spiral volute coils on both faces of outer and inner bolster barrels
    const outerCoilA = makeMesh(trackGeo(new THREE.TorusGeometry(0.145, 0.024, 7, 16)), marbleMat, `ctk_volute_coilOA_${side}`, false);
    outerCoilA.position.set(side * 6.18, 6.06, wz + 0.292);
    const outerCoilB = makeMesh(trackGeo(new THREE.TorusGeometry(0.068, 0.02, 7, 12)), marbleMat, `ctk_volute_coilOB_${side}`, false);
    outerCoilB.position.set(side * 6.18, 6.06, wz + 0.296);
    const innerCoilA = makeMesh(trackGeo(new THREE.TorusGeometry(0.115, 0.022, 7, 14)), marbleMat, `ctk_volute_coilIA_${side}`, false);
    innerCoilA.position.set(side * 4.22, 6.52, wz + 0.292);
    const innerCoilB = makeMesh(trackGeo(new THREE.TorusGeometry(0.052, 0.018, 7, 12)), marbleMat, `ctk_volute_coilIB_${side}`, false);
    innerCoilB.position.set(side * 4.22, 6.52, wz + 0.296);
    friezeGroup.add(outerCoilA, outerCoilB, innerCoilA, innerCoilB);
  }

  // Central Recessed Mensa Altar ("THOU ART PETER...") grounded on y = 3.88m (mensa tabletop y = 4.91m matching Photo A)
  pushMarbleBox(3.32, 0.12, 0.82, 0, 3.94, 1.72); // Step plinth
  pushMarbleBox(2.96, 0.78, 0.62, 0, 4.39, 1.65); // Sarcophagus front wall (z_front = 1.96m)

  // Framed "THOU ART PETER..." tablet & central Papal rosette crest
  pushMarbleBox(2.74, 0.06, 0.05, 0, 4.72, 1.97);
  pushMarbleBox(2.74, 0.06, 0.05, 0, 4.06, 1.97);
  pushMarbleBox(0.07, 0.62, 0.05, -1.34, 4.39, 1.97);
  pushMarbleBox(0.07, 0.62, 0.05, 1.34, 4.39, 1.97);

  const peterPlaqueGeo = trackGeo(createAtlasPlaqueGeometry(2.62, 0.6, 0.04, 0.0, 0.5, 0.5, 0.75));
  const peterPlaque = makeMesh(peterPlaqueGeo, inscriptionMat, 'ctk_altar_peter_plaque', false);
  peterPlaque.position.set(0, 4.39, 1.955);
  friezeGroup.add(peterPlaque);

  const altarCrestRim = makeMesh(trackGeo(new THREE.TorusGeometry(0.16, 0.025, 8, 16)), marbleMat, 'ctk_altar_crest_rim', false);
  altarCrestRim.position.set(0, 4.39, 1.99);
  const altarCrestDisc = makeMesh(trackGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 12)), marbleMat, 'ctk_altar_crest_disc', false);
  altarCrestDisc.rotation.x = Math.PI / 2;
  altarCrestDisc.position.set(0, 4.39, 1.98);
  friezeGroup.add(altarCrestRim, altarCrestDisc);

  // Projecting Moulded Mensa Tabletop Slab (y = 4.78 .. 4.91m) supported by twin outer fluted mensa colonnettes
  pushMarbleBox(3.16, 0.05, 0.78, 0, 4.805, 1.74);
  pushMarbleBox(3.38, 0.08, 0.88, 0, 4.87, 1.77);

  const colonnetteBaseGeo = trackGeo(createAtticColumnBaseGeometry(0.09));
  const colonnetteShaftGeo = trackGeo(createEntasisColumnShaftGeometry(0.54, 0.095, 0.075, 10));
  const colonnetteCapGeo = trackGeo(createMonumentCapitalBellGeometry(0.11, 0.075));
  for (const sx of [-1.42, 1.42]) {
    pushMarbleBox(0.28, 0.05, 0.28, sx, 4.025, 2.02);
    const cBase = makeMesh(colonnetteBaseGeo, marbleMat, `ctk_altar_colonnette_base_${sx}`, false);
    cBase.scale.set(0.38, 1, 0.38);
    cBase.position.set(sx, 4.05, 2.02);
    const col = makeMesh(colonnetteShaftGeo, marbleMat, `ctk_altar_colonnette_${sx}`, false);
    col.position.set(sx, 4.14, 2.02);
    const cCap = makeMesh(colonnetteCapGeo, marbleMat, `ctk_altar_colonnette_cap_${sx}`, false);
    cCap.scale.set(0.38, 1, 0.38);
    cCap.position.set(sx, 4.68, 2.02);
    friezeGroup.add(cBase, col, cCap);
  }

  // =========================================================================
  // 5. CURVED 6-COLUMN SANCTUARY COLONNADE, PODIUM WALL, END PYLONS & ENTABLATURE (y: 3.88 .. 9.22m)
  // =========================================================================
  const colonnadeGroup = new THREE.Group();
  colonnadeGroup.name = 'ctk_colonnade';
  localRoot.add(colonnadeGroup);

  const colThetas = [
    Math.PI * 0.205,
    Math.PI * 0.305,
    Math.PI * 0.405,
    Math.PI * 0.595,
    Math.PI * 0.695,
    Math.PI * 0.795,
  ];

  // Continuous Curved Marble Sanctuary Podium Wall supporting all 6 columns (y = 3.88 .. 5.34m)
  const podiumBaseGeo = trackGeo(createEllipticalArcWallGeometry(colRx, colRz, colCenterZ, 0.92, 0, Math.PI, 3.88, 4.08, 32));
  const podiumWallGeo = trackGeo(createEllipticalArcWallGeometry(colRx, colRz, colCenterZ, 0.74, 0, Math.PI, 4.08, 5.2, 32));
  const podiumCorniceGeo = trackGeo(createEllipticalArcWallGeometry(colRx, colRz, colCenterZ, 0.96, 0, Math.PI, 5.2, 5.34, 32));
  const podiumMesh = makeMesh(podiumWallGeo, marbleMat, 'ctk_colonnade_podium', castShadows);
  const podiumPlinthMesh = makeMesh(podiumBaseGeo, marbleMat, 'ctk_colonnade_podium_plinth', false);
  const podiumCorniceMesh = makeMesh(podiumCorniceGeo, marbleMat, 'ctk_colonnade_podium_cornice', false);
  colonnadeGroup.add(podiumPlinthMesh, podiumMesh, podiumCorniceMesh);

  // Subtle vertical podium pilasters directly beneath each of the 6 column positions
  colThetas.forEach((th) => {
    const px = Math.cos(th) * colRx;
    const pz = colCenterZ - Math.sin(th) * colRz;
    const tangentYaw = Math.atan2(-Math.sin(th) * colRx, -Math.cos(th) * colRz);
    pushMarbleBox(0.56, 1.12, 0.82, px, 4.64, pz, 0, tangentYaw, 0);
  });

  // Two monumental Square End Pylons with 4 Corner Pilasters, Papal Keys cartouches & Baroque "LOVE"/"SACRIFICE" Finials
  for (const side of [-1, 1]) {
    const px = side * colRx;
    const pz = colCenterZ;

    // Stepped pylon base plinth & lower dado (y = 3.88 .. 5.34m)
    pushMarbleBox(1.14, 0.14, 1.14, px, 3.95, pz);
    pushMarbleBox(1.06, 0.16, 1.06, px, 4.1, pz);
    pushMarbleBox(0.98, 1.02, 0.98, px, 4.69, pz);
    pushMarbleBox(1.12, 0.14, 1.12, px, 5.27, pz);

    // Pylon main shaft core (y = 5.34 .. 8.58m)
    pushMarbleBox(0.9, 3.24, 0.9, px, 6.96, pz);

    // 4 Articulated Carrara Marble Corner Pilasters per Pylon
    for (const cxOff of [-0.39, 0.39]) {
      for (const czOff of [-0.39, 0.39]) {
        const pilX = px + cxOff;
        const pilZ = pz + czOff;
        pushMarbleBox(0.24, 0.08, 0.24, pilX, 5.38, pilZ);
        pushMarbleBox(0.2, 0.1, 0.2, pilX, 5.47, pilZ);
        pushMarbleBox(0.18, 2.8, 0.18, pilX, 6.92, pilZ);
        pushMarbleBox(0.21, 0.06, 0.21, pilX, 8.35, pilZ);
        pushMarbleBox(0.24, 0.12, 0.24, pilX, 8.44, pilZ);
        pushMarbleBox(0.27, 0.08, 0.27, pilX, 8.54, pilZ);
      }
    }

    // Recessed Papal Tiara, Crossed Keys & Laurel relief centered on pylon front panel
    pushMarbleBox(0.5, 2.24, 0.07, px, 6.96, pz + 0.46);
    const keysShield = makeMesh(trackGeo(new THREE.CylinderGeometry(0.17, 0.14, 0.11, 14)), marbleMat, `ctk_pylon_crest_${side < 0 ? 'L' : 'R'}`, false);
    keysShield.rotation.x = Math.PI / 2;
    keysShield.scale.set(0.84, 1.0, 1.12);
    keysShield.position.set(px, 7.16, pz + 0.51);
    const pylonTiaraPts = [
      new THREE.Vector2(0.11, 0.0),
      new THREE.Vector2(0.125, 0.05),
      new THREE.Vector2(0.095, 0.08),
      new THREE.Vector2(0.105, 0.13),
      new THREE.Vector2(0.075, 0.16),
      new THREE.Vector2(0.085, 0.21),
      new THREE.Vector2(0.035, 0.26),
      new THREE.Vector2(0.0, 0.29),
    ];
    const pylonTiara = makeMesh(trackGeo(new THREE.LatheGeometry(pylonTiaraPts, 10)), marbleMat, `ctk_pylon_tiara_${side}`, false);
    pylonTiara.position.set(px, 7.4, pz + 0.515);
    const keyStemA = makeMesh(trackGeo(new THREE.BoxGeometry(0.052, 0.68, 0.05)), marbleMat, `ctk_pylon_keyA_${side}`, false);
    keyStemA.position.set(px, 7.06, pz + 0.52);
    keyStemA.rotation.z = 0.52;
    const keyStemB = makeMesh(trackGeo(new THREE.BoxGeometry(0.052, 0.68, 0.05)), marbleMat, `ctk_pylon_keyB_${side}`, false);
    keyStemB.position.set(px, 7.06, pz + 0.52);
    keyStemB.rotation.z = -0.52;
    const keyBowGeo = trackGeo(new THREE.TorusGeometry(0.068, 0.018, 6, 12));
    const keyBowA = makeMesh(keyBowGeo, marbleMat, `ctk_pylon_bowA_${side}`, false);
    keyBowA.position.set(px - 0.17, 6.77, pz + 0.52);
    const keyBowB = makeMesh(keyBowGeo, marbleMat, `ctk_pylon_bowB_${side}`, false);
    keyBowB.position.set(px + 0.17, 6.77, pz + 0.52);
    colonnadeGroup.add(keysShield, pylonTiara, keyStemA, keyStemB, keyBowA, keyBowB);

    // Pylon entablature head aligned continuously with curved architrave, frieze & cornice (y = 8.58 .. 9.22m)
    pushMarbleBox(1.04, 0.14, 1.04, px, 8.65, pz);
    pushMarbleBox(1.02, 0.3, 1.02, px, 8.87, pz);
    pushMarbleBox(1.14, 0.08, 1.14, px, 9.06, pz);
    pushMarbleBox(1.24, 0.12, 1.24, px, 9.16, pz);

    // Top urn pedestal inscribed "LOVE" (left) / "SACRIFICE" (right) seated cleanly atop y = 9.22m cornice
    pushMarbleBox(0.92, 0.1, 0.92, px, 9.27, pz);
    pushMarbleBox(0.84, 0.28, 0.84, px, 9.46, pz);
    pushMarbleBox(0.94, 0.08, 0.94, px, 9.64, pz);
    const u0 = side < 0 ? 0.0 : 0.25;
    const u1 = side < 0 ? 0.25 : 0.5;
    const urnLabelGeo = trackGeo(createAtlasPlaqueGeometry(0.74, 0.24, 0.05, u0, 0.0, u1, 0.25));
    const urnLabel = makeMesh(urnLabelGeo, inscriptionMat, `ctk_urn_label_${side < 0 ? 'LOVE' : 'SACRIFICE'}`, false);
    urnLabel.position.set(px, 9.46, pz + 0.42);
    colonnadeGroup.add(urnLabel);

    // Crown with 4-ribbed Baroque Marble Lantern-Urn Finial (matching Photo A)
    mergedUrnParts.push(normalizeAndTransformPart(lanternFinialProto, px, 9.68, pz, 0, 0, 0, 1.0, 1.0, 1.0));
  }

  // 6 Complete Fluted Marble Corinthian Columns seated on curved podium (y = 5.34 .. 8.58m)
  const colAtticBaseGeo = trackGeo(createAtticColumnBaseGeometry(0.2));
  const colEntasisShaftGeo = trackGeo(createEntasisColumnShaftGeometry(2.44, 0.155, 0.125, 16));
  const colBellGeo = trackGeo(createMonumentCapitalBellGeometry(0.36, 0.125));
  const colAcanthusCollarGeo = trackGeo(new THREE.TorusGeometry(0.145, 0.022, 8, 16));
  colAcanthusCollarGeo.rotateX(Math.PI / 2);
  const colVoluteScrollGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.11, 8));
  colVoluteScrollGeo.rotateX(Math.PI / 2);

  colThetas.forEach((th, idx) => {
    const x = Math.cos(th) * colRx;
    const z = colCenterZ - Math.sin(th) * colRz;
    const tangentYaw = Math.atan2(-Math.sin(th) * colRx, -Math.cos(th) * colRz);

    // 1. Stepped square marble plinths (y = 5.34 .. 5.48m)
    pushMarbleBox(0.5, 0.08, 0.5, x, 5.38, z, 0, tangentYaw, 0);
    pushMarbleBox(0.44, 0.06, 0.44, x, 5.45, z, 0, tangentYaw, 0);

    // 2. Attic torus-scotia-torus base & foot transition (y = 5.48 .. 5.68m)
    const torusBase = makeMesh(colAtticBaseGeo, marbleMat, `ctk_col_torus_${idx}`, false);
    torusBase.scale.set(0.64, 1, 0.64);
    torusBase.position.set(x, 5.48, z);

    // 3. Slender fluted entasis marble shaft with astragal necking ring (y = 5.68 .. 8.12m)
    const shaft = makeMesh(colEntasisShaftGeo, marbleMat, `ctk_col_shaft_${idx}`, castShadows);
    shaft.position.set(x, 5.68, z);

    // 4. Cohesive sculpted Corinthian capital bell + acanthus ring + corner volutes + stepped abacus (y = 8.12 .. 8.58m)
    const bell = makeMesh(colBellGeo, marbleMat, `ctk_col_cap_${idx}`, false);
    bell.position.set(x, 8.12, z);
    const collarA = makeMesh(colAcanthusCollarGeo, marbleMat, `ctk_col_collarA_${idx}`, false);
    collarA.position.set(x, 8.21, z);
    const collarB = makeMesh(colAcanthusCollarGeo, marbleMat, `ctk_col_collarB_${idx}`, false);
    collarB.scale.set(1.18, 1.18, 1.0);
    collarB.position.set(x, 8.32, z);

    for (const vDiag of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      const va = tangentYaw + vDiag;
      const vx = x + Math.sin(va) * 0.22;
      const vz = z + Math.cos(va) * 0.22;
      const volute = makeMesh(colVoluteScrollGeo, marbleMat, `ctk_col_volute_${idx}_${Math.round(vDiag * 10)}`, false);
      volute.position.set(vx, 8.43, vz);
      volute.rotation.y = va + Math.PI / 2;
      colonnadeGroup.add(volute);
    }

    pushMarbleBox(0.44, 0.045, 0.44, x, 8.485, z, 0, tangentYaw, 0);
    pushMarbleBox(0.5, 0.065, 0.5, x, 8.545, z, 0, tangentYaw, 0);

    colonnadeGroup.add(torusBase, shaft, bell, collarA, collarB);
  });

  // Continuous Smooth Curved Entablature: Architrave (8.58..8.74), Frieze (8.74..9.04) & Cornice (9.04..9.22m)
  const architraveBeamGeo = trackGeo(createEllipticalArcWallGeometry(colRx, colRz, colCenterZ, 0.54, 0, Math.PI, 8.58, 8.69, 32));
  const taeniaGeo = trackGeo(createEllipticalArcWallGeometry(colRx, colRz, colCenterZ, 0.6, 0, Math.PI, 8.69, 8.74, 32));
  const friezeArcGeo = trackGeo(createEllipticalArcWallGeometry(colRx, colRz, colCenterZ, 0.64, 0, Math.PI, 8.74, 9.04, 32));
  const bedMouldGeo = trackGeo(createEllipticalArcWallGeometry(colRx, colRz, colCenterZ, 0.76, 0, Math.PI, 9.04, 9.12, 32));
  const corniceCrownGeo = trackGeo(createEllipticalArcWallGeometry(colRx, colRz, colCenterZ, 0.92, 0, Math.PI, 9.12, 9.22, 32));

  colonnadeGroup.add(
    makeMesh(architraveBeamGeo, marbleMat, 'ctk_entablature_architrave', castShadows),
    makeMesh(taeniaGeo, marbleMat, 'ctk_entablature_taenia', false),
    makeMesh(friezeArcGeo, marbleMat, 'ctk_entablature_frieze', castShadows),
    makeMesh(bedMouldGeo, marbleMat, 'ctk_entablature_bedmould', false),
    makeMesh(corniceCrownGeo, marbleMat, 'ctk_entablature_cornice', false),
  );

  // Concave Front Frieze Inscription Arcs placed flush on inner visible face: "TO THE GREATER GLORY" (Left) & "OF JESUS CHRIST KING" (Right)
  for (const [label, isLeft, thStart, thEnd] of [
    ['L', true, Math.PI * 0.85, Math.PI * 0.57],
    ['R', false, Math.PI * 0.43, Math.PI * 0.15],
  ] as const) {
    const entPlaqueGeo = trackGeo(
      createEllipticalFriezePlaqueGeometry(
        colRx,
        colRz,
        colCenterZ,
        thStart,
        thEnd,
        8.755,
        9.025,
        0.295,
        0.34,
        isLeft ? 0.0 : 0.5,
        0.75,
        isLeft ? 0.5 : 1.0,
        1.0,
        12,
      ),
    );
    const entPlaque = makeMesh(entPlaqueGeo, inscriptionMat, `ctk_entablature_text_${label}`, false);
    colonnadeGroup.add(entPlaque);
  }

  // =========================================================================
  // 6. CENTRAL DOVE SUNBURST PIER, STATUES, MONOLITHIC OBELISK & CROSS FINIAL (y: 3.88 .. 17.88m)
  // =========================================================================
  const obeliskGroup = new THREE.Group();
  obeliskGroup.name = 'ctk_obelisk';
  localRoot.add(obeliskGroup);

  const centralZ = 1.18;
  // Lower Central Pier Backing behind the Mensa Altar (y = 3.88 .. 5.88m, z = 0.48 .. 1.86m)
  pushMarbleBox(1.52, 2.0, 1.38, 0, 4.88, 1.17);

  // Main Central Dove Pier Shaft & Articulated Corner Pilasters (y = 5.88 .. 9.06m)
  pushMarbleBox(1.54, 0.12, 1.48, 0, 5.94, centralZ);
  pushMarbleBox(1.44, 3.06, 1.38, 0, 7.53, centralZ);

  // 4 Vertical Corner Pilasters on the Central Pier
  for (const cxOff of [-0.65, 0.65]) {
    for (const czOff of [-0.61, 0.61]) {
      const cpx = cxOff;
      const cpz = centralZ + czOff;
      pushMarbleBox(0.22, 0.14, 0.22, cpx, 6.06, cpz);
      pushMarbleBox(0.18, 2.74, 0.18, cpx, 7.5, cpz);
      pushMarbleBox(0.22, 0.12, 0.22, cpx, 8.93, cpz);
      pushMarbleBox(0.25, 0.08, 0.25, cpx, 9.02, cpz);
    }
  }

  // Side & Rear Framed Panel Mouldings on Central Pier
  for (const side of [-1, 1]) {
    const sx = side * 0.73;
    pushMarbleBox(0.05, 0.08, 0.96, sx, 8.78, centralZ);
    pushMarbleBox(0.05, 0.08, 0.96, sx, 6.26, centralZ);
    pushMarbleBox(0.05, 2.44, 0.08, sx, 7.52, centralZ - 0.44);
    pushMarbleBox(0.05, 2.44, 0.08, sx, 7.52, centralZ + 0.44);
  }
  const rzFace = centralZ - 0.7;
  pushMarbleBox(1.0, 0.08, 0.05, 0, 8.78, rzFace);
  pushMarbleBox(1.0, 0.08, 0.05, 0, 6.26, rzFace);
  pushMarbleBox(0.08, 2.44, 0.05, -0.46, 7.52, rzFace);
  pushMarbleBox(0.08, 2.44, 0.05, 0.46, 7.52, rzFace);

  // Pier Crown Entablature & Bearing Cap (y = 9.06 .. 9.48m, proud above flanking 9.22m colonnade)
  pushMarbleBox(1.56, 0.14, 1.5, 0, 9.13, centralZ);
  pushMarbleBox(1.66, 0.1, 1.6, 0, 9.25, centralZ);
  pushMarbleBox(1.78, 0.18, 1.72, 0, 9.39, centralZ);

  // Forward Tabernacle Pedestal Shrine seated cleanly atop Mensa deck (y = 4.91 .. 5.88m)
  pushMarbleBox(1.48, 0.1, 0.54, 0, 4.96, 1.72);
  pushMarbleBox(1.36, 0.66, 0.48, 0, 5.34, 1.72);

  // Moulded marble surround & recessed IHS medallion tablet on tabernacle front (z = 1.96m)
  pushMarbleBox(0.76, 0.06, 0.05, 0, 5.58, 1.97);
  pushMarbleBox(0.76, 0.06, 0.05, 0, 5.1, 1.97);
  pushMarbleBox(0.07, 0.44, 0.05, -0.34, 5.34, 1.97);
  pushMarbleBox(0.07, 0.44, 0.05, 0.34, 5.34, 1.97);
  const ihsPlaqueGeo = trackGeo(createAtlasPlaqueGeometry(0.62, 0.44, 0.04, 0.5, 0.0, 0.75, 0.25));
  const ihsPlaque = makeMesh(ihsPlaqueGeo, inscriptionMat, 'ctk_ihs_crest', false);
  ihsPlaque.position.set(0, 5.34, 1.96);
  obeliskGroup.add(ihsPlaque);

  // Stepped Tabernacle Cornice Shelf (y = 5.67 .. 5.86m) + "OIC MCMXXXI" Frieze Plaque supporting Floral Wreath & Seated Putti
  pushMarbleBox(1.48, 0.06, 0.56, 0, 5.7, 1.73);
  pushMarbleBox(1.58, 0.08, 0.62, 0, 5.77, 1.74);
  pushMarbleBox(1.3, 0.14, 0.42, 0, 5.86, 1.66);
  pushMarbleBox(1.22, 0.035, 0.045, 0, 5.93, 1.875);
  pushMarbleBox(0.05, 0.13, 0.045, -0.585, 5.86, 1.875);
  pushMarbleBox(0.05, 0.13, 0.045, 0.585, 5.86, 1.875);
  const oicPlaqueGeo = trackGeo(createAtlasPlaqueGeometry(1.1, 0.125, 0.025, 0.75, 0.0, 1.0, 0.25));
  const oicPlaque = makeMesh(oicPlaqueGeo, inscriptionMat, 'ctk_oic_mcmxxxi_plaque', false);
  oicPlaque.position.set(0, 5.86, 1.87);
  obeliskGroup.add(oicPlaque);

  // Sculpted Central Floral Garland Wreath, Chalice Emblem & Seated Cherubs (y = 5.81 .. 6.50m)
  const tabWreathRing = makeMesh(trackGeo(new THREE.TorusGeometry(0.195, 0.036, 10, 22)), marbleMat, 'ctk_tabernacle_wreath', false);
  tabWreathRing.position.set(0, 6.16, 1.9);
  const tabWreathBacking = makeMesh(trackGeo(new THREE.CylinderGeometry(0.185, 0.185, 0.04, 18)), marbleMat, 'ctk_tabernacle_wreath_disc', false);
  tabWreathBacking.rotation.x = Math.PI / 2;
  tabWreathBacking.position.set(0, 6.16, 1.88);
  const tabChalice = makeMesh(
    trackGeo(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.065, 0),
          new THREE.Vector2(0.025, 0.045),
          new THREE.Vector2(0.02, 0.115),
          new THREE.Vector2(0.072, 0.185),
          new THREE.Vector2(0.065, 0.22),
          new THREE.Vector2(0.038, 0.255),
          new THREE.Vector2(0.0, 0.275),
        ],
        12,
      ),
    ),
    marbleMat,
    'ctk_tabernacle_chalice',
    false,
  );
  tabChalice.position.set(0, 5.86, 1.9);
  obeliskGroup.add(tabWreathRing, tabWreathBacking, tabChalice);

  const tabCherubHeadGeo = trackGeo(createSculptedHeadGeometry({ radius: 0.08, hasBeard: false, hairStyle: 'cherub' }));
  const tabCherubWingL = trackGeo(createSculptedWingGeometry({ side: -1, spanX: 0.17, heightY: 0.16, sweepBackZ: -0.06, primaryCount: 5, covertCount: 4 }));
  const tabCherubWingR = trackGeo(createSculptedWingGeometry({ side: 1, spanX: 0.17, heightY: 0.16, sweepBackZ: -0.06, primaryCount: 5, covertCount: 4 }));
  for (const sx of [-0.44, 0.44]) {
    const s = sx < 0 ? -1 : 1;
    const inner = -s as -1 | 1;
    const corbelGrp = new THREE.Group();
    corbelGrp.name = `ctk_cherub_corbel_${sx}`;
    corbelGrp.position.set(s * 0.43, 5.81, 1.9);
    corbelGrp.rotation.y = inner * 0.28;

    const chTorso = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(0, 0.02, -0.02), new THREE.Vector3(0, 0.14, 0.02), new THREE.Vector3(0, 0.25, 0.03)],
          [0.082, 0.075, 0.065],
          [0.064, 0.06, 0.052],
          10,
        ),
      ),
      marbleMat,
      `ctk_tab_cherub_body_${sx}`,
      false,
    );
    const chLegIn = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(inner * 0.04, 0.045, 0.01), new THREE.Vector3(inner * 0.058, 0.045, 0.092), new THREE.Vector3(inner * 0.034, 0.022, 0.112)],
          [0.04, 0.032, 0.023],
          [0.038, 0.03, 0.021],
          8,
        ),
      ),
      marbleMat,
      `ctk_tab_cherub_legIn_${sx}`,
      false,
    );
    const chLegOut = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(s * 0.05, 0.045, 0.005), new THREE.Vector3(s * 0.082, 0.038, 0.082), new THREE.Vector3(s * 0.052, 0.018, 0.102)],
          [0.038, 0.03, 0.022],
          [0.036, 0.028, 0.02],
          8,
        ),
      ),
      marbleMat,
      `ctk_tab_cherub_legOut_${sx}`,
      false,
    );
    const chHead = makeMesh(tabCherubHeadGeo, marbleMat, `ctk_tab_cherub_head_${sx}`, false);
    chHead.position.set(0, 0.34, 0.036);
    chHead.rotation.y = inner * 0.25;
    chHead.rotation.x = 0.12;
    const chArmIn = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(inner * 0.065, 0.22, 0.02), new THREE.Vector3(inner * 0.14, 0.21, 0.062), new THREE.Vector3(inner * 0.2, 0.25, 0.068)],
          [0.028, 0.023, 0.018],
          [0.026, 0.022, 0.016],
          8,
        ),
      ),
      marbleMat,
      `ctk_tab_cherub_arm_${sx}`,
      false,
    );
    const chHandIn = makeMesh(trackGeo(createSculptedHandGeometry(s, 0.42, 0.5)), marbleMat, `ctk_tab_cherub_handIn_${sx}`, false);
    chHandIn.position.set(inner * 0.2, 0.25, 0.068);
    orientMeshToDirection(chHandIn, new THREE.Vector3(inner * 0.88, 0.25, 0.25), new THREE.Vector3(0, 0.3, 0.9));

    const chArmOut = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(s * 0.065, 0.21, 0.01), new THREE.Vector3(s * 0.11, 0.14, 0.035), new THREE.Vector3(s * 0.09, 0.06, 0.062)],
          [0.027, 0.022, 0.017],
          [0.025, 0.021, 0.015],
          8,
        ),
      ),
      marbleMat,
      `ctk_tab_cherub_armOut_${sx}`,
      false,
    );
    const chWing = makeMesh(s < 0 ? tabCherubWingL : tabCherubWingR, marbleMat, `ctk_tab_cherub_wing_${sx}`, false);
    chWing.position.set(s * 0.045, 0.22, -0.04);
    corbelGrp.add(chTorso, chLegIn, chLegOut, chHead, chArmIn, chHandIn, chArmOut, chWing);
    obeliskGroup.add(corbelGrp);
  }

  // Front Framed Panel & Delicate U-Shaped Garland Swag beneath Dove Sunburst (y = 6.52 .. 8.98m)
  const fzPanel = centralZ + 0.7;
  pushMarbleBox(1.1, 0.07, 0.06, 0, 8.94, fzPanel);
  pushMarbleBox(1.1, 0.07, 0.06, 0, 6.56, fzPanel);
  pushMarbleBox(0.07, 2.34, 0.06, -0.52, 7.75, fzPanel);
  pushMarbleBox(0.07, 2.34, 0.06, 0.52, 7.75, fzPanel);

  // Delicate U-shaped marble laurel garland swag sweeping cleanly below the Dove sunburst (no wire ring collision!)
  const pierSwagPts: THREE.Vector3[] = [];
  const pierSwagRx: number[] = [];
  const pierSwagRy: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const u = t * 2 - 1;
    const sx = u * 0.45;
    const sy = 8.64 - 1.72 * (1 - u * u);
    const swell = 0.018 + 0.012 * Math.sin(t * Math.PI);
    pierSwagPts.push(new THREE.Vector3(sx, sy, fzPanel + 0.014));
    pierSwagRx.push(swell);
    pierSwagRy.push(swell * 0.72);
  }
  const pierFestoonSwag = makeMesh(trackGeo(createLoftedTubeGeometry(pierSwagPts, pierSwagRx, pierSwagRy, 8)), marbleMat, 'ctk_pier_festoon_arc', false);
  obeliskGroup.add(pierFestoonSwag);
  for (const bx of [-0.45, 0.45]) {
    const boss = makeMesh(trackGeo(new THREE.SphereGeometry(0.036, 8, 6)), marbleMat, `ctk_pier_festoon_boss_${bx}`, false);
    boss.position.set(bx, 8.64, fzPanel + 0.018);
    const drop = makeMesh(
      trackGeo(createLoftedTubeGeometry([new THREE.Vector3(bx, 8.62, fzPanel + 0.014), new THREE.Vector3(bx, 8.24, fzPanel + 0.014)], [0.02, 0.012], [0.016, 0.01], 7)),
      marbleMat,
      `ctk_pier_festoon_drop_${bx}`,
      false,
    );
    obeliskGroup.add(boss, drop);
  }

  // Dove of the Holy Spirit Sunburst Medallion (24 crisp sculpted wedge rays + descending sculpted Dove)
  const doveCenterY = 8.02;
  const doveZ = fzPanel + 0.044;
  const longRayGeo = trackGeo(new THREE.ConeGeometry(0.038, 0.5, 3));
  const shortRayGeo = trackGeo(new THREE.ConeGeometry(0.026, 0.36, 3));
  for (let r = 0; r < 24; r++) {
    const ang = (r / 24) * Math.PI * 2;
    const isLong = r % 2 === 0;
    const radOff = isLong ? 0.255 : 0.2;
    const ray = makeMesh(isLong ? longRayGeo : shortRayGeo, marbleMat, `ctk_sunburst_ray_${r}`, false);
    ray.position.set(Math.sin(ang) * radOff, doveCenterY + Math.cos(ang) * radOff, fzPanel + 0.02);
    ray.rotation.z = -ang;
    ray.scale.z = 0.55;
    obeliskGroup.add(ray);
  }

  const doveGroup = new THREE.Group();
  doveGroup.name = 'ctk_dove_body';
  doveGroup.position.set(0, doveCenterY, doveZ);
  obeliskGroup.add(doveGroup);

  const doveBodyMesh = makeMesh(
    trackGeo(
      createLoftedTubeGeometry(
        [
          new THREE.Vector3(0, 0.11, 0.006),
          new THREE.Vector3(0, 0.02, 0.042),
          new THREE.Vector3(0, -0.075, 0.05),
          new THREE.Vector3(0, -0.14, 0.066),
          new THREE.Vector3(0, -0.185, 0.088),
          new THREE.Vector3(0, -0.21, 0.098),
        ],
        [0.066, 0.072, 0.054, 0.038, 0.028, 0.007],
        [0.034, 0.056, 0.044, 0.034, 0.026, 0.007],
        12,
      ),
    ),
    marbleMat,
    'ctk_dove_torso_head',
    false,
  );
  doveGroup.add(doveBodyMesh);
  for (let tIdx = -2; tIdx <= 2; tIdx++) {
    const tailAngle = tIdx * 0.15;
    const tailPlume = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(tIdx * 0.012, 0.09, 0.008),
            new THREE.Vector3(Math.sin(tailAngle) * 0.13, 0.09 + Math.cos(tailAngle) * 0.12, 0.0),
          ],
          [0.02, 0.013],
          [0.012, 0.007],
          7,
        ),
      ),
      marbleMat,
      `ctk_dove_tail_${tIdx}`,
      false,
    );
    doveGroup.add(tailPlume);
  }
  for (const s of [-1, 1] as const) {
    const doveWing = makeMesh(
      trackGeo(createSculptedWingGeometry({ side: s, spanX: 0.34, heightY: 0.14, sweepBackZ: -0.02, primaryCount: 7, covertCount: 5 })),
      marbleMat,
      `ctk_dove_wing_${s < 0 ? 'L' : 'R'}`,
      false,
    );
    doveWing.position.set(s * 0.04, 0.025, 0.016);
    doveWing.rotation.z = s * 0.18;
    doveGroup.add(doveWing);
  }

  // =========================================================================
  // STATUE OF CHRIST THE KING (y = 9.48 .. 12.18m, standing proud on central pier)
  // =========================================================================
  const christGroup = new THREE.Group();
  christGroup.name = 'ctk_statue_christ';
  christGroup.position.set(0, 9.48, centralZ + 0.56);
  obeliskGroup.add(christGroup);

  // Turned circular moulded marble drum pedestal seated cleanly atop square pier plinth (y = 0 .. 0.26m)
  const christPlinth = makeMesh(
    trackGeo(createBoxGeometryWorldUV(0.86, 0.09, 0.62, 0.35)),
    marbleMat,
    'ctk_christ_plinth',
    false,
  );
  christPlinth.position.y = 0.045;
  const christDrumPts = [
    new THREE.Vector2(0.38, 0.0),
    new THREE.Vector2(0.39, 0.035),
    new THREE.Vector2(0.34, 0.07),
    new THREE.Vector2(0.355, 0.115),
    new THREE.Vector2(0.375, 0.15),
    new THREE.Vector2(0.34, 0.17),
    new THREE.Vector2(0.0, 0.17),
  ];
  const christPlinthCap = makeMesh(
    trackGeo(new THREE.LatheGeometry(christDrumPts, 20)),
    marbleMat,
    'ctk_christ_plinth_cap',
    false,
  );
  christPlinthCap.position.y = 0.09;

  // Sculpted pleated royal tunic, waist cincture, Sacred Heart chest clasp & flowing cloak (y = 0.26 .. 2.26m)
  const christRobe = makeMesh(
    trackGeo(
      createSculptedDrapedRobeGeometry({
        height: 2.0,
        baseY: 0.26,
        hemRx: 0.31,
        hemRz: 0.23,
        waistRx: 0.195,
        waistRz: 0.155,
        shoulderRx: 0.295,
        shoulderRz: 0.148,
        leanForwardZ: 0.035,
        foldDepth: 0.015,
      }),
    ),
    marbleMat,
    'ctk_christ_robe',
    castShadows,
  );

  // Sweeping royal mantle drapes cascading from shoulders behind arms
  for (const s of [-1, 1] as const) {
    const capeFold = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(s * 0.23, 2.08, -0.02),
            new THREE.Vector3(s * 0.33, 1.78, -0.05),
            new THREE.Vector3(s * 0.34, 1.32, -0.06),
            new THREE.Vector3(s * 0.31, 0.8, -0.05),
            new THREE.Vector3(s * 0.28, 0.31, -0.03),
          ],
          [0.072, 0.09, 0.098, 0.09, 0.062],
          [0.045, 0.062, 0.07, 0.062, 0.045],
          10,
        ),
      ),
      marbleMat,
      `ctk_christ_cape_${s < 0 ? 'R' : 'L'}`,
      castShadows,
    );
    christGroup.add(capeFold);
  }

  // Carved Sacred Heart & mantle clasp relief on upper breast
  const sacredHeart = makeMesh(
    trackGeo(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(0.034, 0.026),
          new THREE.Vector2(0.046, 0.058),
          new THREE.Vector2(0.032, 0.086),
          new THREE.Vector2(0.0, 0.095),
        ],
        10,
      ),
    ),
    marbleMat,
    'ctk_christ_sacred_heart',
    false,
  );
  sacredHeart.position.set(0, 1.86, 0.195);
  sacredHeart.rotation.x = Math.PI - 0.12;
  sacredHeart.scale.set(1.0, 1.15, 0.55);

  // Sculpted bare feet resting onto the y = 0.26m plinth
  for (const s of [-1, 1] as const) {
    const foot = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(s * 0.095, 0.275, 0.075),
            new THREE.Vector3(s * 0.1, 0.298, 0.16),
            new THREE.Vector3(s * 0.105, 0.282, 0.245),
            new THREE.Vector3(s * 0.105, 0.27, 0.28),
          ],
          [0.042, 0.04, 0.044, 0.026],
          [0.024, 0.026, 0.02, 0.013],
          8,
        ),
      ),
      marbleMat,
      `ctk_christ_foot_${s < 0 ? 'R' : 'L'}`,
      false,
    );
    christGroup.add(foot);
  }

  const christNeck = makeMesh(
    trackGeo(
      createLoftedTubeGeometry(
        [new THREE.Vector3(0, 2.16, 0.02), new THREE.Vector3(0, 2.33, 0.034)],
        [0.084, 0.068],
        [0.078, 0.066],
        10,
      ),
    ),
    marbleMat,
    'ctk_christ_neck',
    false,
  );
  const christHead = makeMesh(
    trackGeo(createSculptedHeadGeometry({ radius: 0.148, hasBeard: true, hairStyle: 'christ' })),
    marbleMat,
    'ctk_christ_head',
    castShadows,
  );
  christHead.position.set(0, 2.42, 0.036);
  christHead.rotation.x = 0.06;

  christGroup.add(christPlinth, christPlinthCap, christRobe, sacredHeart, christNeck, christHead);

  // Carved waist cincture belt + knotted double sash cords draping down Christ's left thigh (matching reference)
  const waistBeltPts: THREE.Vector3[] = [];
  const waistRx: number[] = [];
  const waistRy: number[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = -Math.PI * 0.48 + (i / 14) * Math.PI * 0.96;
    waistBeltPts.push(new THREE.Vector3(Math.sin(a) * 0.205, 1.56 - Math.cos(a) * 0.025, Math.cos(a) * 0.16 + 0.022));
    waistRx.push(0.024);
    waistRy.push(0.02);
  }
  const christWaistBelt = makeMesh(
    trackGeo(createLoftedTubeGeometry(waistBeltPts, waistRx, waistRy, 8)),
    marbleMat,
    'ctk_christ_waist_belt',
    false,
  );
  const sashKnot = makeMesh(trackGeo(new THREE.SphereGeometry(0.032, 8, 6)), marbleMat, 'ctk_christ_sash_knot', false);
  sashKnot.position.set(0.075, 1.53, 0.188);
  const sashCordA = makeMesh(
    trackGeo(
      createLoftedTubeGeometry(
        [
          new THREE.Vector3(0.075, 1.53, 0.188),
          new THREE.Vector3(0.092, 1.32, 0.198),
          new THREE.Vector3(0.11, 1.08, 0.205),
          new THREE.Vector3(0.118, 0.94, 0.205),
        ],
        [0.022, 0.024, 0.026, 0.03],
        [0.014, 0.015, 0.016, 0.018],
        8,
      ),
    ),
    marbleMat,
    'ctk_christ_sash_A',
    false,
  );
  const sashCordB = makeMesh(
    trackGeo(
      createLoftedTubeGeometry(
        [
          new THREE.Vector3(0.068, 1.52, 0.188),
          new THREE.Vector3(0.065, 1.31, 0.196),
          new THREE.Vector3(0.078, 1.12, 0.202),
          new THREE.Vector3(0.082, 1.02, 0.202),
        ],
        [0.019, 0.021, 0.023, 0.027],
        [0.013, 0.014, 0.015, 0.017],
        8,
      ),
    ),
    marbleMat,
    'ctk_christ_sash_B',
    false,
  );
  christGroup.add(christWaistBelt, sashKnot, sashCordA, sashCordB);

  // Welcoming open outstretched-downward royal blessing arms (~40° outward, continuous vertical hanging bell-sleeves)
  for (const side of [-1, 1] as const) {
    const sleeveMesh = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(side * 0.23, 2.06, 0.025),
            new THREE.Vector3(side * 0.36, 1.88, 0.055),
            new THREE.Vector3(side * 0.46, 1.68, 0.09),
            new THREE.Vector3(side * 0.51, 1.6, 0.12),
          ],
          [0.09, 0.096, 0.104, 0.086],
          [0.085, 0.098, 0.11, 0.08],
          12,
        ),
      ),
      marbleMat,
      `ctk_christ_arm_${side < 0 ? 'L' : 'R'}`,
      castShadows,
    );
    // Vertical hanging pleated Gothic bell-sleeve drape dropping cleanly from elbow below outstretched palm
    const sleeveCurtain = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(side * 0.44, 1.69, 0.06),
            new THREE.Vector3(side * 0.46, 1.44, 0.065),
            new THREE.Vector3(side * 0.49, 1.18, 0.085),
          ],
          [0.082, 0.115, 0.14],
          [0.05, 0.062, 0.068],
          10,
        ),
      ),
      marbleMat,
      `ctk_christ_sleeve_drape_${side < 0 ? 'L' : 'R'}`,
      castShadows,
    );
    const sleeveEdgeFold = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(side * 0.37, 1.72, 0.055),
            new THREE.Vector3(side * 0.39, 1.42, 0.062),
            new THREE.Vector3(side * 0.41, 1.16, 0.075),
          ],
          [0.045, 0.056, 0.062],
          [0.036, 0.044, 0.048],
          8,
        ),
      ),
      marbleMat,
      `ctk_christ_sleeve_edge_${side < 0 ? 'L' : 'R'}`,
      false,
    );
    const forearmMesh = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(side * 0.49, 1.62, 0.105),
            new THREE.Vector3(side * 0.59, 1.52, 0.175),
            new THREE.Vector3(side * 0.69, 1.44, 0.245),
          ],
          [0.054, 0.046, 0.034],
          [0.05, 0.042, 0.026],
          10,
        ),
      ),
      marbleMat,
      `ctk_christ_forearm_${side < 0 ? 'L' : 'R'}`,
      false,
    );
    const handMesh = makeMesh(trackGeo(createSculptedHandGeometry((-side) as -1 | 1, 0.22, 1.15)), marbleMat, `ctk_christ_hand_${side < 0 ? 'L' : 'R'}`, false);
    handMesh.position.set(side * 0.69, 1.44, 0.245);
    orientMeshToDirection(handMesh, new THREE.Vector3(side * 0.72, -0.48, 0.5), new THREE.Vector3(side * -0.15, 0.28, 0.94));
    christGroup.add(sleeveMesh, sleeveCurtain, sleeveEdgeFold, forearmMesh, handMesh);
  }

  // =========================================================================
  // TWO KNEELING WINGED ANGELS TIGHTLY FLANKING CHRIST ATOP ENTABLATURE (y = 9.22m)
  // =========================================================================
  const angelHeadGeo = trackGeo(createSculptedHeadGeometry({ radius: 0.118, hasBeard: false, hairStyle: 'angel' }));
  // Tall upright outer feathered wing + tucked secondary inner wing matching Photo B
  const angelOuterWingL = trackGeo(createSculptedWingGeometry({ side: -1, spanX: 0.34, heightY: 1.04, sweepBackZ: -0.16, primaryCount: 10, covertCount: 7 }));
  const angelOuterWingR = trackGeo(createSculptedWingGeometry({ side: 1, spanX: 0.34, heightY: 1.04, sweepBackZ: -0.16, primaryCount: 10, covertCount: 7 }));
  const angelInnerWingL = trackGeo(createSculptedWingGeometry({ side: -1, spanX: 0.22, heightY: 0.58, sweepBackZ: -0.12, primaryCount: 6, covertCount: 4 }));
  const angelInnerWingR = trackGeo(createSculptedWingGeometry({ side: 1, spanX: 0.22, heightY: 0.58, sweepBackZ: -0.12, primaryCount: 6, covertCount: 4 }));

  const trumpetPts = [
    new THREE.Vector2(0.011, 0.0),
    new THREE.Vector2(0.013, 0.24),
    new THREE.Vector2(0.022, 0.38),
    new THREE.Vector2(0.048, 0.48),
    new THREE.Vector2(0.056, 0.51),
    new THREE.Vector2(0.04, 0.51),
    new THREE.Vector2(0.0, 0.45),
  ];
  const trumpetGeo = trackGeo(new THREE.LatheGeometry(trumpetPts, 12));

  for (const side of [-1, 1] as const) {
    const innerSide = (-side) as -1 | 1;
    const outerSide = side;
    const angTh = side < 0 ? Math.PI * 0.615 : Math.PI * 0.385;
    const ax = Math.cos(angTh) * colRx;
    const az = colCenterZ - Math.sin(angTh) * colRz;
    const angel = new THREE.Group();
    angel.name = `ctk_kneeling_angel_${side < 0 ? 'L' : 'R'}`;
    // Seated solidly atop the 0.92m wide curved entablature cornice facing gently inward toward Christ
    angel.position.set(ax, 9.22, az + 0.08);
    angel.rotation.y = side * -0.2;
    obeliskGroup.add(angel);

    const aPed = makeMesh(trackGeo(createBoxGeometryWorldUV(0.74, 0.16, 0.74, 0.3)), marbleMat, `ctk_angel_ped_${side}`, false);
    aPed.position.y = 0.08;
    const aCushion = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(-0.28, 0.19, 0.02), new THREE.Vector3(0, 0.195, 0.02), new THREE.Vector3(0.28, 0.19, 0.02)],
          [0.03, 0.04, 0.03],
          [0.22, 0.26, 0.22],
          10,
        ),
      ),
      marbleMat,
      `ctk_angel_cushion_${side}`,
      false,
    );

    const aBody = makeMesh(
      trackGeo(
        createSculptedDrapedRobeGeometry({
          height: 1.28,
          baseY: 0.2,
          hemRx: 0.24,
          hemRz: 0.22,
          waistRx: 0.15,
          waistRz: 0.13,
          shoulderRx: 0.22,
          shoulderRz: 0.12,
          leanForwardZ: 0.05,
          foldDepth: 0.014,
        }),
      ),
      marbleMat,
      `ctk_angel_body_${side}`,
      castShadows,
    );

    const aKneeFold = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(innerSide * 0.055, 0.5, 0.075),
            new THREE.Vector3(innerSide * 0.065, 0.29, 0.2),
            new THREE.Vector3(innerSide * 0.045, 0.23, -0.17),
          ],
          [0.11, 0.105, 0.13],
          [0.085, 0.08, 0.06],
          10,
        ),
      ),
      marbleMat,
      `ctk_angel_knees_${side}`,
      false,
    );

    const aNeck = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(0, 1.4, 0.024), new THREE.Vector3(0, 1.54, 0.035)],
          [0.064, 0.052],
          [0.06, 0.05],
          8,
        ),
      ),
      marbleMat,
      `ctk_angel_neck_${side}`,
      false,
    );
    const aHead = makeMesh(angelHeadGeo, marbleMat, `ctk_angel_head_${side}`, false);
    aHead.position.set(0, 1.61, 0.036);
    aHead.rotation.y = innerSide * 0.22;
    aHead.rotation.x = -0.06;

    // INNER Arm (closest to Christ!) bent cleanly out & raised beside cheek holding herald trumpet (matching close-up photo)
    const raisedArm = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(innerSide * 0.18, 1.38, 0.02),
            new THREE.Vector3(innerSide * 0.34, 1.39, 0.065),
            new THREE.Vector3(innerSide * 0.32, 1.64, 0.085),
            new THREE.Vector3(innerSide * 0.18, 1.72, 0.11),
          ],
          [0.052, 0.044, 0.036, 0.028],
          [0.048, 0.042, 0.034, 0.024],
          10,
        ),
      ),
      marbleMat,
      `ctk_angel_arm_inner_${side}`,
      false,
    );
    const raisedHand = makeMesh(trackGeo(createSculptedHandGeometry(outerSide, 0.32, 0.94)), marbleMat, `ctk_angel_hand_inner_${side}`, false);
    raisedHand.position.set(innerSide * 0.18, 1.72, 0.11);
    orientMeshToDirection(raisedHand, new THREE.Vector3(innerSide * 0.25, 0.85, 0.4), new THREE.Vector3(innerSide * 0.4, 0.1, 0.9));

    // Carved marble herald trumpet held at mouth and flaring gently upward toward Christ (innerSide)
    const trumpet = makeMesh(trumpetGeo, marbleMat, `ctk_angel_trumpet_${side}`, false);
    trumpet.position.set(innerSide * 0.02, 1.59, 0.125);
    orientMeshToDirection(trumpet, new THREE.Vector3(innerSide * 0.86, 0.44, 0.24), new THREE.Vector3(0, 0.2, 0.98));

    // OUTER Arm lowered gracefully inward across waist/hip gathering robe drape
    const outerArm = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [
            new THREE.Vector3(outerSide * 0.18, 1.38, 0.02),
            new THREE.Vector3(outerSide * 0.2, 1.15, 0.095),
            new THREE.Vector3(outerSide * 0.04, 1.12, 0.18),
          ],
          [0.05, 0.04, 0.026],
          [0.048, 0.038, 0.022],
          10,
        ),
      ),
      marbleMat,
      `ctk_angel_arm_outer_${side}`,
      false,
    );
    const outerHand = makeMesh(trackGeo(createSculptedHandGeometry(innerSide, 0.4, 0.9)), marbleMat, `ctk_angel_hand_outer_${side}`, false);
    outerHand.position.set(outerSide * 0.04, 1.12, 0.18);
    orientMeshToDirection(outerHand, new THREE.Vector3(outerSide * -0.88, -0.18, 0.42), new THREE.Vector3(0, 0.2, 0.96));

    // Tall upright feathered outer wing framing the statue silhouette + compact tucked inner wing
    const wOut = makeMesh(outerSide < 0 ? angelOuterWingL : angelOuterWingR, marbleMat, `ctk_angel_wingOut_${side}`, castShadows);
    wOut.position.set(outerSide * 0.09, 1.34, -0.06);
    wOut.rotation.y = outerSide * -0.22;
    wOut.rotation.z = outerSide * -0.08;
    const wIn = makeMesh(innerSide < 0 ? angelInnerWingL : angelInnerWingR, marbleMat, `ctk_angel_wingIn_${side}`, false);
    wIn.position.set(innerSide * 0.06, 1.32, -0.085);
    wIn.rotation.y = innerSide * 0.48;

    angel.add(aPed, aCushion, aBody, aKneeFold, aNeck, aHead, raisedArm, raisedHand, trumpet, outerArm, outerHand, wOut, wIn);
  }

  // =========================================================================
  // CONTINUOUS MONOLITHIC TAPERED MARBLE OBELISK SHAFT (y: 9.48 .. 16.06m, Photo A)
  // =========================================================================
  const obeliskZ = centralZ - 0.16; // 1.02m
  const obeliskBaseY = 9.48;
  const obeliskH = 6.58; // reaches y = 16.06m
  const obWBot = 1.24;
  const obDBot = 0.84;
  const obWTop = 0.78;
  const obDTop = 0.64;

  const obeliskShaftGeo = trackGeo(createTaperedRectangularPrismGeometry(obWBot, obDBot, obWTop, obDTop, obeliskH, 0.35));
  const obeliskShaft = makeMesh(obeliskShaftGeo, marbleMat, 'ctk_obelisk_shaft', castShadows);
  obeliskShaft.position.set(0, obeliskBaseY, obeliskZ);
  obeliskGroup.add(obeliskShaft);

  // Front Z position along the continuous tapered obelisk front face
  const obeliskFrontZ = (y: number) => obeliskZ + obDBot * 0.5 - ((y - obeliskBaseY) / obeliskH) * ((obDBot - obDTop) * 0.5);

  // Subtle corner edge bead pilasters following exact continuous obelisk taper slope
  const obAngX = Math.atan2((obWBot - obWTop) * 0.5, obeliskH);
  const obAngZ = Math.atan2((obDBot - obDTop) * 0.5, obeliskH);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      pushMarbleBox(
        0.085,
        obeliskH - 0.1,
        0.075,
        sx * ((obWBot + obWTop) * 0.25 - 0.015),
        obeliskBaseY + obeliskH * 0.5,
        obeliskZ + sz * ((obDBot + obDTop) * 0.25 - 0.015),
        sz * -obAngZ,
        0,
        sx * obAngX,
      );
    }
  }

  // Carved Cusped Baroque Scroll Arch Relief framing Christ's head on obelisk front face (y = 9.75 .. 12.48m, matching close-up)
  const archHalfPts = [
    [0.44, 9.78],
    [0.41, 10.95],
    [0.39, 11.78],
    [0.46, 11.96],
    [0.35, 12.1],
    [0.24, 12.15],
    [0.14, 12.34],
    [0.0, 12.48],
  ];
  const archPts: THREE.Vector3[] = [];
  const archRx: number[] = [];
  const archRy: number[] = [];
  for (const [axp, ayp] of archHalfPts) {
    archPts.push(new THREE.Vector3(-axp, ayp, obeliskFrontZ(ayp) + 0.018));
    archRx.push(0.028);
    archRy.push(0.022);
  }
  for (let i = archHalfPts.length - 2; i >= 0; i--) {
    const [axp, ayp] = archHalfPts[i];
    archPts.push(new THREE.Vector3(axp, ayp, obeliskFrontZ(ayp) + 0.018));
    archRx.push(0.028);
    archRy.push(0.022);
  }
  const christCuspedArch = makeMesh(
    trackGeo(createLoftedTubeGeometry(archPts, archRx, archRy, 8)),
    marbleMat,
    'ctk_christ_cusped_arch',
    false,
  );
  const archFinialRosette = makeMesh(trackGeo(new THREE.TorusGeometry(0.045, 0.016, 7, 12)), marbleMat, 'ctk_christ_arch_rosette', false);
  archFinialRosette.position.set(0, 12.48, obeliskFrontZ(12.48) + 0.026);
  archFinialRosette.rotation.x = -obAngZ;
  obeliskGroup.add(christCuspedArch, archFinialRosette);

  // Sculpted Flying Cherubs (Putti) perched on arched cloud canopy lifting Royal Crown cleanly above Christ (y ~ 12.66m)
  const crownGroup = new THREE.Group();
  crownGroup.name = 'ctk_royal_crown_cherubs';
  crownGroup.position.set(0, 12.66, obeliskZ + 0.62);
  obeliskGroup.add(crownGroup);

  // Slender arched cloud & scroll canopy framing Christ's head & supporting Putti
  const crownCloudBracket = makeMesh(
    trackGeo(
      createLoftedTubeGeometry(
        [
          new THREE.Vector3(-0.56, -0.34, -0.22),
          new THREE.Vector3(-0.34, -0.11, -0.1),
          new THREE.Vector3(0, -0.02, -0.03),
          new THREE.Vector3(0.34, -0.11, -0.1),
          new THREE.Vector3(0.56, -0.34, -0.22),
        ],
        [0.075, 0.09, 0.098, 0.09, 0.075],
        [0.082, 0.092, 0.1, 0.092, 0.082],
        10,
      ),
    ),
    marbleMat,
    'ctk_crown_cloud_bracket',
    false,
  );
  crownGroup.add(crownCloudBracket);

  const royalCrown = makeMesh(trackGeo(createSculptedRoyalCrownGeometry(1.38)), marbleMat, 'ctk_royal_crown', false);
  royalCrown.position.set(0, 0.08, 0.05);
  crownGroup.add(royalCrown);

  const upperCherubHeadGeo = trackGeo(createSculptedHeadGeometry({ radius: 0.096, hasBeard: false, hairStyle: 'cherub' }));
  const upperCherubWingL = trackGeo(createSculptedWingGeometry({ side: -1, spanX: 0.22, heightY: 0.34, sweepBackZ: -0.14, primaryCount: 6, covertCount: 5 }));
  const upperCherubWingR = trackGeo(createSculptedWingGeometry({ side: 1, spanX: 0.22, heightY: 0.34, sweepBackZ: -0.14, primaryCount: 6, covertCount: 5 }));

  for (const side of [-1, 1] as const) {
    const inner = (-side) as -1 | 1;
    const chGrp = new THREE.Group();
    chGrp.name = `ctk_cherub_${side}`;
    chGrp.position.set(side * 0.5, -0.08, -0.02);
    chGrp.rotation.y = inner * 0.34;
    crownGroup.add(chGrp);

    const chTorso = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(0, -0.14, -0.03), new THREE.Vector3(inner * 0.03, 0.01, 0.02), new THREE.Vector3(inner * 0.05, 0.15, 0.04)],
          [0.098, 0.104, 0.088],
          [0.082, 0.086, 0.072],
          10,
        ),
      ),
      marbleMat,
      `ctk_cherub_body_${side}`,
      false,
    );
    const chLeg1 = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(inner * 0.04, -0.12, 0.01), new THREE.Vector3(inner * 0.088, -0.21, 0.085), new THREE.Vector3(side * 0.02, -0.31, 0.02)],
          [0.05, 0.038, 0.026],
          [0.048, 0.036, 0.024],
          8,
        ),
      ),
      marbleMat,
      `ctk_cherub_leg1_${side}`,
      false,
    );
    const chLeg2 = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(side * 0.058, -0.12, -0.01), new THREE.Vector3(side * 0.115, -0.24, 0.04), new THREE.Vector3(side * 0.078, -0.34, -0.06)],
          [0.046, 0.034, 0.024],
          [0.044, 0.032, 0.022],
          8,
        ),
      ),
      marbleMat,
      `ctk_cherub_leg2_${side}`,
      false,
    );
    const chHead = makeMesh(upperCherubHeadGeo, marbleMat, `ctk_cherub_head_${side}`, false);
    chHead.position.set(inner * 0.055, 0.25, 0.05);
    chHead.rotation.y = inner * 0.22;
    chHead.rotation.x = 0.14;

    const chArm = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(inner * 0.078, 0.12, 0.03), new THREE.Vector3(inner * 0.21, 0.15, 0.08), new THREE.Vector3(inner * 0.34, 0.21, 0.06)],
          [0.035, 0.028, 0.021],
          [0.033, 0.026, 0.019],
          8,
        ),
      ),
      marbleMat,
      `ctk_cherub_arm_${side}`,
      false,
    );
    const chHand = makeMesh(trackGeo(createSculptedHandGeometry(inner, 0.58, 0.62)), marbleMat, `ctk_cherub_hand_${side}`, false);
    chHand.position.set(inner * 0.34, 0.21, 0.06);
    orientMeshToDirection(chHand, new THREE.Vector3(inner * 0.88, 0.15, -0.25), new THREE.Vector3(inner * 0.55, 0.25, -0.78));

    const chArmOut = makeMesh(
      trackGeo(
        createLoftedTubeGeometry(
          [new THREE.Vector3(side * 0.058, 0.11, 0.01), new THREE.Vector3(side * 0.15, 0.01, 0.03), new THREE.Vector3(side * 0.13, -0.12, -0.02)],
          [0.033, 0.026, 0.018],
          [0.031, 0.024, 0.016],
          8,
        ),
      ),
      marbleMat,
      `ctk_cherub_armOut_${side}`,
      false,
    );
    const chHandOut = makeMesh(trackGeo(createSculptedHandGeometry((-side) as -1 | 1, 0.45, 0.58)), marbleMat, `ctk_cherub_handOut_${side}`, false);
    chHandOut.position.set(side * 0.13, -0.12, -0.02);
    orientMeshToDirection(chHandOut, new THREE.Vector3(inner * 0.15, -0.94, -0.18), new THREE.Vector3(0, 0.15, 0.95));

    const chWing = makeMesh(side < 0 ? upperCherubWingL : upperCherubWingR, marbleMat, `ctk_cherub_wing_${side}`, false);
    chWing.position.set(side * 0.058, 0.12, -0.058);
    chGrp.add(chTorso, chLeg1, chLeg2, chHead, chArm, chHand, chArmOut, chHandOut, chWing);
  }

  // Carved "THY KINGDOM COME" seamless flush marble inscription on upper stele face (y = 13.72m)
  const thyY = 13.72;
  const thyZ = obeliskFrontZ(thyY);
  const thyPlaqueGeo = trackGeo(createAtlasPlaqueGeometry(0.58, 0.66, 0.02, 0.5, 0.5, 1.0, 0.75));
  const thyPlaque = makeMesh(thyPlaqueGeo, inscriptionMat, 'ctk_thy_kingdom_come_plaque', false);
  thyPlaque.position.set(0, thyY, thyZ + 0.002);
  thyPlaque.rotation.x = -obAngZ;
  obeliskGroup.add(thyPlaque);

  // Carved Cross-in-Circle Medallion + small Crown relief perched cleanly above ring (y = 14.58m)
  const medY = 14.58;
  const medZ = obeliskFrontZ(medY) + 0.018;
  const crossMedallionRim = makeMesh(trackGeo(new THREE.TorusGeometry(0.22, 0.024, 10, 24)), marbleMat, 'ctk_cross_medallion_rim', false);
  crossMedallionRim.position.set(0, medY, medZ);
  crossMedallionRim.rotation.x = -obAngZ;
  const crossMedBack = makeMesh(trackGeo(new THREE.CylinderGeometry(0.205, 0.205, 0.018, 20)), marbleMat, 'ctk_cross_med_back', false);
  crossMedBack.rotation.x = Math.PI / 2 - obAngZ;
  crossMedBack.position.set(0, medY, medZ - 0.008);
  const crossMedV = makeMesh(trackGeo(new THREE.BoxGeometry(0.065, 0.39, 0.036)), marbleMat, 'ctk_cross_med_v', false);
  crossMedV.position.set(0, medY, medZ + 0.01);
  crossMedV.rotation.x = -obAngZ;
  const crossMedH = makeMesh(trackGeo(new THREE.BoxGeometry(0.37, 0.065, 0.036)), marbleMat, 'ctk_cross_med_h', false);
  crossMedH.position.set(0, medY, medZ + 0.01);
  crossMedH.rotation.x = -obAngZ;
  const medCrown = makeMesh(trackGeo(createSculptedRoyalCrownGeometry(0.52)), marbleMat, 'ctk_cross_med_crown', false);
  medCrown.position.set(0, medY + 0.24, obeliskFrontZ(medY + 0.24) + 0.02);
  medCrown.rotation.x = -obAngZ;
  obeliskGroup.add(crossMedallionRim, crossMedBack, crossMedV, crossMedH, medCrown);

  // Delicate U-shaped carved beaded/floral garland swag & drops below upper cornice (y = 15.80m)
  const swagTopY = 15.8;
  const swagPts: THREE.Vector3[] = [];
  const swagRx: number[] = [];
  const swagRy: number[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const u = t * 2 - 1;
    const sy = swagTopY - 0.34 * (1 - u * u);
    const sz = obeliskFrontZ(sy) + 0.016;
    const r = 0.022 + 0.01 * Math.sin(t * Math.PI);
    swagPts.push(new THREE.Vector3(u * 0.27, sy, sz));
    swagRx.push(r);
    swagRy.push(r * 0.78);
  }
  const swagArc = makeMesh(trackGeo(createLoftedTubeGeometry(swagPts, swagRx, swagRy, 8)), marbleMat, 'ctk_garland_swag', false);
  obeliskGroup.add(swagArc);
  for (const sx of [-0.27, 0.27]) {
    const dropTopZ = obeliskFrontZ(swagTopY) + 0.016;
    const drop = makeMesh(
      trackGeo(createLoftedTubeGeometry([new THREE.Vector3(sx, swagTopY, dropTopZ), new THREE.Vector3(sx, swagTopY - 0.22, dropTopZ + 0.003)], [0.024, 0.014], [0.018, 0.01], 7)),
      marbleMat,
      `ctk_garland_drop_${sx}`,
      false,
    );
    obeliskGroup.add(drop);
  }

  // 5. Upper Shaft Cornice & Steep Pyramidion Cap (y = 16.06 .. 16.91m)
  pushMarbleBox(0.86, 0.08, 0.7, 0, 16.1, obeliskZ);
  pushMarbleBox(0.94, 0.09, 0.76, 0, 16.185, obeliskZ);

  const pyrGeo = trackGeo(createTaperedRectangularPrismGeometry(0.8, 0.64, 0.24, 0.24, 0.68, 0.35));
  const pyramidion = makeMesh(pyrGeo, marbleMat, 'ctk_obelisk_pyramidion', castShadows);
  pyramidion.position.set(0, 16.23, obeliskZ);

  // 6. Cross-Bearing Pedestal, Moulded Collar & Socket Assembly (y = 16.91 .. 17.18m)
  const finialBase = makeMesh(trackGeo(createBoxGeometryWorldUV(0.3, 0.07, 0.3, 0.4)), marbleMat, 'ctk_finial_base', false);
  finialBase.position.set(0, 16.945, obeliskZ);
  const finialCollarPts = [
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.135, 0.03),
    new THREE.Vector2(0.095, 0.065),
    new THREE.Vector2(0.12, 0.095),
    new THREE.Vector2(0.105, 0.115),
  ];
  const finialCollar = makeMesh(trackGeo(new THREE.LatheGeometry(finialCollarPts, 12)), marbleMat, 'ctk_finial_collar', false);
  finialCollar.position.set(0, 16.98, obeliskZ);
  const crossSocket = makeMesh(trackGeo(createBoxGeometryWorldUV(0.22, 0.07, 0.22, 0.4)), marbleMat, 'ctk_finial_socket', false);
  crossSocket.position.set(0, 17.12, obeliskZ);

  // 7. Tall Sculpted White Carrara Marble Latin Cross Finial with Crossing Boss & Flared Tips (y = 17.16 .. 18.12m)
  const crossV = makeMesh(trackGeo(new THREE.BoxGeometry(0.115, 0.94, 0.115)), marbleMat, 'ctk_cross_v', castShadows);
  crossV.position.set(0, 17.63, obeliskZ);
  const crossH = makeMesh(trackGeo(new THREE.BoxGeometry(0.62, 0.115, 0.115)), marbleMat, 'ctk_cross_h', false);
  crossH.position.set(0, 17.76, obeliskZ);
  const crossBoss = makeMesh(trackGeo(new THREE.BoxGeometry(0.155, 0.155, 0.14)), marbleMat, 'ctk_cross_boss', false);
  crossBoss.position.set(0, 17.76, obeliskZ);
  const crossTopCap = makeMesh(trackGeo(new THREE.BoxGeometry(0.15, 0.065, 0.14)), marbleMat, 'ctk_cross_tip_top', false);
  crossTopCap.position.set(0, 18.1, obeliskZ);
  const crossTipL = makeMesh(trackGeo(new THREE.BoxGeometry(0.065, 0.15, 0.14)), marbleMat, 'ctk_cross_tip_L', false);
  crossTipL.position.set(-0.31, 17.76, obeliskZ);
  const crossTipR = makeMesh(trackGeo(new THREE.BoxGeometry(0.065, 0.15, 0.14)), marbleMat, 'ctk_cross_tip_R', false);
  crossTipR.position.set(0.31, 17.76, obeliskZ);

  obeliskGroup.add(pyramidion, finialBase, finialCollar, crossSocket, crossV, crossH, crossBoss, crossTopCap, crossTipL, crossTipR);

  // =========================================================================
  // 7. FLUSH MERGED ARCHITECTURAL BATCHES (BALUSTERS, URNS, TREADS, WALL BLOCKS)
  // =========================================================================
  const mergedMarbleGeo = mergeNormalizedParts(mergedMarbleParts, trackGeo);
  if (mergedMarbleGeo) {
    localRoot.add(makeMesh(mergedMarbleGeo, marbleMat, 'ctk_merged_marble_masonry', castShadows));
  }
  const mergedTreadGeo = mergeNormalizedParts(mergedTreadParts, trackGeo);
  if (mergedTreadGeo) {
    localRoot.add(makeMesh(mergedTreadGeo, stepMat, 'ctk_merged_stair_treads', false));
  }
  const mergedBalusterGeo = mergeNormalizedParts(mergedBalusterParts, trackGeo);
  if (mergedBalusterGeo) {
    localRoot.add(makeMesh(mergedBalusterGeo, marbleMat, 'ctk_merged_balusters', false));
  }
  const mergedUrnGeo = mergeNormalizedParts(mergedUrnParts, trackGeo);
  if (mergedUrnGeo) {
    localRoot.add(makeMesh(mergedUrnGeo, marbleMat, 'ctk_merged_urns', castShadows));
  }

  const cosCtkYaw = Math.cos(yaw);
  const sinCtkYaw = Math.sin(yaw);
  const ctkToWorld = (lx: number, ly: number, lz: number) => ({
    x: cx + lx * cosCtkYaw + lz * sinCtkYaw,
    y: ly,
    z: cz - lx * sinCtkYaw + lz * cosCtkYaw,
  });

  const monumentProps = buildChristTheKingMonumentProps({
    heritageMats: materials,
    toWorld: ctkToWorld,
    castShadows,
  });
  localRoot.add(monumentProps.group);
  geometries.push(...monumentProps.geometries);

  balusterProto.dispose();
  urnProto.dispose();
  lanternFinialProto.dispose();
  boxProto.dispose();

  return {
    group,
    geometries,
    extraMaterials: monumentProps.materials,
    christTheKingInteractiveRig: {
      uplightRig: monumentProps.uplightRig,
      benches: monumentProps.benches,
      plaques: monumentProps.plaques,
      update: (nightFactor: number) => {
        monumentProps.uplightRig.update(nightFactor);
      },
    },
  };
}

export interface GothicOpeningSpec {
  kind: 'pointed' | 'rect' | 'circle';
  cx: number;
  y0: number;
  w: number;
  springY?: number;
  apexY?: number;
  radius?: number;
}

export function createPiercedGothicWallGeometry(
  width: number,
  eaveY: number,
  peakY: number | null,
  thickness: number,
  openings: GothicOpeningSpec[],
  uvScale: number = 0.22,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, eaveY);
  if (peakY !== null && peakY > eaveY + 0.1) {
    shape.lineTo(0, peakY);
  }
  shape.lineTo(-hw, eaveY);
  shape.closePath();

  for (const op of openings) {
    const hole = new THREE.Path();
    if (op.kind === 'circle') {
      const r = Math.max(0.12, op.radius ?? op.w * 0.5);
      hole.absarc(op.cx, op.y0, r, 0, Math.PI * 2, true);
    } else if (op.kind === 'rect') {
      const hbw = op.w * 0.5;
      const y1 = op.apexY ?? op.y0 + 1.2;
      hole.moveTo(op.cx - hbw, op.y0);
      hole.lineTo(op.cx - hbw, y1);
      hole.lineTo(op.cx + hbw, y1);
      hole.lineTo(op.cx + hbw, op.y0);
      hole.closePath();
    } else {
      const hbw = op.w * 0.5;
      const springY = op.springY ?? op.y0 + 1.0;
      const apexY = op.apexY ?? springY + 0.8;
      hole.moveTo(op.cx - hbw, op.y0);
      hole.lineTo(op.cx - hbw, springY);
      hole.quadraticCurveTo(op.cx - hbw * 0.78, apexY * 0.93 + springY * 0.07, op.cx, apexY);
      hole.quadraticCurveTo(op.cx + hbw * 0.78, apexY * 0.93 + springY * 0.07, op.cx + hbw, springY);
      hole.lineTo(op.cx + hbw, op.y0);
      hole.closePath();
    }
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.translate(0, 0, -thickness * 0.5);

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (pos && norm && uv) {
    for (let i = 0; i < pos.count; i++) {
      const horiz = Math.abs(norm.getZ(i)) > 0.6 ? pos.getX(i) : pos.getX(i) + pos.getZ(i);
      uv.setXY(i, horiz * uvScale, pos.getY(i) * uvScale);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

export function createPointedArchMoldGeometry(
  innerW: number,
  outerW: number,
  springY: number,
  apexY: number,
  thickness: number,
): THREE.BufferGeometry {
  const hi = innerW * 0.5;
  const ho = outerW * 0.5;
  const outerApex = apexY + (ho - hi) * 1.18;
  const shape = new THREE.Shape();
  shape.moveTo(-ho, 0);
  shape.lineTo(-ho, springY);
  shape.quadraticCurveTo(-ho * 0.78, outerApex * 0.93 + springY * 0.07, 0, outerApex);
  shape.quadraticCurveTo(ho * 0.78, outerApex * 0.93 + springY * 0.07, ho, springY);
  shape.lineTo(ho, 0);
  shape.lineTo(hi, 0);
  shape.lineTo(hi, springY);
  shape.quadraticCurveTo(hi * 0.78, apexY * 0.93 + springY * 0.07, 0, apexY);
  shape.quadraticCurveTo(-hi * 0.78, apexY * 0.93 + springY * 0.07, -hi, springY);
  shape.lineTo(-hi, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

export function createPointedPanelGeometry(
  width: number,
  totalHeight: number,
  springRatio: number,
  depth: number,
  uvScale: number = 0.35,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const springY = totalHeight * springRatio;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(-hw, springY);
  shape.quadraticCurveTo(-hw * 0.78, totalHeight * 0.93 + springY * 0.07, 0, totalHeight);
  shape.quadraticCurveTo(hw * 0.78, totalHeight * 0.93 + springY * 0.07, hw, springY);
  shape.lineTo(hw, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth * 0.5);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * uvScale, pos.getY(i) * uvScale);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

export type CathedralStainedGlassSlot =
  | 'rose12'
  | 'oculus8'
  | 'westLancet'
  | 'transeptLancet'
  | 'apseLancet'
  | 'aisleQuarry';

const CATHEDRAL_GLASS_SLOTS: Record<
  CathedralStainedGlassSlot,
  { col: number; row: number; bodySplit: number }
> = {
  rose12: { col: 0, row: 0, bodySplit: 0.5 },
  oculus8: { col: 1, row: 0, bodySplit: 0.5 },
  westLancet: { col: 2, row: 0, bodySplit: 0.68 },
  transeptLancet: { col: 0, row: 1, bodySplit: 0.68 },
  apseLancet: { col: 1, row: 1, bodySplit: 0.66 },
  aisleQuarry: { col: 2, row: 1, bodySplit: 0.1 },
};

function getGlassSlotBounds(slot: CathedralStainedGlassSlot) {
  const spec = CATHEDRAL_GLASS_SLOTS[slot];
  return {
    u0: spec.col / 3 + 0.016,
    u1: (spec.col + 1) / 3 - 0.016,
    v0: (spec.row === 0 ? 0.5 : 0.0) + 0.022,
    v1: (spec.row === 0 ? 1.0 : 0.5) - 0.022,
    bodySplit: spec.bodySplit,
  };
}

export function createStainedGlassLancetGeometry(
  width: number,
  totalHeight: number,
  springRatio: number,
  depth: number,
  slot: CathedralStainedGlassSlot,
): THREE.BufferGeometry {
  const geo = createPointedPanelGeometry(width, totalHeight, springRatio, depth, 1.0);
  const { u0, u1, v0, v1, bodySplit } = getGlassSlotBounds(slot);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    const springY = totalHeight * springRatio;
    const invW = 1 / Math.max(1e-4, width);
    const archSpan = Math.max(1e-4, totalHeight - springY);
    for (let i = 0; i < pos.count; i++) {
      const tx = THREE.MathUtils.clamp(pos.getX(i) * invW + 0.5, 0, 1);
      const y = pos.getY(i);
      const normY =
        springY > 1e-4 && y <= springY
          ? (y / springY) * bodySplit
          : bodySplit + ((y - springY) / archSpan) * (1 - bodySplit);
      const ty = THREE.MathUtils.clamp(normY, 0, 1);
      uv.setXY(i, u0 + tx * (u1 - u0), v0 + ty * (v1 - v0));
    }
    uv.needsUpdate = true;
  }
  return geo;
}

export function createStainedGlassRoseGeometry(
  radius: number,
  depth: number,
  slot: 'rose12' | 'oculus8',
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius, radius, depth, 24);
  geo.rotateX(Math.PI / 2);
  const { u0, u1, v0, v1 } = getGlassSlotBounds(slot);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    const invR = 1 / Math.max(1e-4, radius);
    for (let i = 0; i < pos.count; i++) {
      const tx = THREE.MathUtils.clamp(0.5 + pos.getX(i) * invR * 0.495, 0, 1);
      const ty = THREE.MathUtils.clamp(0.5 + pos.getY(i) * invR * 0.495, 0, 1);
      uv.setXY(i, u0 + tx * (u1 - u0), v0 + ty * (v1 - v0));
    }
    uv.needsUpdate = true;
  }
  return geo;
}

export function createPointedArchCrownMoldGeometry(
  innerW: number,
  outerW: number,
  springY: number,
  apexY: number,
  thickness: number,
): THREE.BufferGeometry {
  const hi = innerW * 0.5;
  const ho = outerW * 0.5;
  const outerApex = apexY + (ho - hi) * 1.18;
  const shape = new THREE.Shape();
  shape.moveTo(-ho, springY);
  shape.quadraticCurveTo(-ho * 0.78, outerApex * 0.93 + springY * 0.07, 0, outerApex);
  shape.quadraticCurveTo(ho * 0.78, outerApex * 0.93 + springY * 0.07, ho, springY);
  shape.lineTo(hi, springY);
  shape.quadraticCurveTo(hi * 0.78, apexY * 0.93 + springY * 0.07, 0, apexY);
  shape.quadraticCurveTo(-hi * 0.78, apexY * 0.93 + springY * 0.07, -hi, springY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

export function createGothicRoseTraceryGeometry(
  radius: number,
  depth: number,
  petalCount: number = 12,
  innerRingRatio: number = 0.34,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trackTmp = <T extends THREE.BufferGeometry>(g: T): T => g;
  const boxProto = new THREE.BoxGeometry(1, 1, 1);

  const pushAnnulus = (outerR: number, innerR: number, thick: number, segs: number = 28) => {
    const sh = new THREE.Shape();
    sh.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    if (innerR > 0.01) {
      const hole = new THREE.Path();
      hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
      sh.holes.push(hole);
    }
    const ext = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: segs });
    ext.translate(0, 0, -thick * 0.5);
    parts.push(normalizeAndTransformPart(ext, 0, 0, 0));
    ext.dispose();
  };

  // Outer carved stone ring + recessed projecting torus hood moulding
  pushAnnulus(radius * 1.03, radius * 0.87, depth, 32);
  const outerTorus = new THREE.TorusGeometry(radius * 0.98, Math.max(0.032, radius * 0.055), 8, 32);
  parts.push(normalizeAndTransformPart(outerTorus, 0, 0, depth * 0.36));
  outerTorus.dispose();

  // Mid cusped tracery ring & inner oculus medallion ring
  const cuspRingR = radius * 0.7;
  const cuspTorus = new THREE.TorusGeometry(cuspRingR, Math.max(0.022, radius * 0.032), 6, Math.max(24, petalCount * 3));
  parts.push(normalizeAndTransformPart(cuspTorus, 0, 0, depth * 0.1));
  cuspTorus.dispose();

  const innerR = radius * innerRingRatio;
  pushAnnulus(innerR + radius * 0.045, innerR - radius * 0.045, depth * 0.9, 24);
  pushAnnulus(radius * 0.15, radius * 0.075, depth * 0.88, 16);

  const hubBoss = new THREE.CylinderGeometry(radius * 0.085, radius * 0.095, depth * 0.96, 12);
  hubBoss.rotateX(Math.PI / 2);
  parts.push(normalizeAndTransformPart(hubBoss, 0, 0, 0));
  hubBoss.dispose();

  // Radial colonnette mullions + pointed outer Gothic petal archlets + inner trefoil cusps
  const spokeLen = radius * 0.89 - innerR * 0.86;
  const spokeMidR = innerR * 0.86 + spokeLen * 0.5;
  const spokeW = Math.max(0.032, radius * 0.052);
  const petalStep = (Math.PI * 2) / petalCount;

  for (let i = 0; i < petalCount; i++) {
    const theta = i * petalStep;
    const sx = Math.cos(theta) * spokeMidR;
    const sy = Math.sin(theta) * spokeMidR;
    parts.push(
      normalizeAndTransformPart(boxProto, sx, sy, 0, 0, 0, theta + Math.PI / 2, spokeW, spokeLen, depth * 0.84),
    );

    // Pointed petal archlet connecting adjacent spokes between r=0.69R and tip at r=0.88R
    const midTheta = theta + petalStep * 0.5;
    const tipX = Math.cos(midTheta) * (radius * 0.88);
    const tipY = Math.sin(midTheta) * (radius * 0.88);
    for (const edgeAng of [theta + petalStep * 0.08, theta + petalStep * 0.92]) {
      const shX = Math.cos(edgeAng) * (radius * 0.69);
      const shY = Math.sin(edgeAng) * (radius * 0.69);
      const ribLen = Math.hypot(tipX - shX, tipY - shY);
      const ribAng = Math.atan2(tipY - shY, tipX - shX);
      parts.push(
        normalizeAndTransformPart(
          boxProto,
          (shX + tipX) * 0.5,
          (shY + tipY) * 0.5,
          depth * 0.06,
          0,
          0,
          ribAng + Math.PI / 2,
          spokeW * 0.78,
          ribLen + spokeW * 0.3,
          depth * 0.72,
        ),
      );
    }

    // Inner rosette quatrefoil loop nibs
    const innerKnobR = innerR * 0.62;
    parts.push(
      normalizeAndTransformPart(
        boxProto,
        Math.cos(midTheta) * innerKnobR,
        Math.sin(midTheta) * innerKnobR,
        depth * 0.04,
        0,
        0,
        midTheta,
        spokeW * 0.72,
        innerR * 0.48,
        depth * 0.72,
      ),
    );
  }

  boxProto.dispose();
  const merged = mergeNormalizedParts(parts, trackTmp);
  return merged ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
}

function createSlopedRoofSlabParts(
  lengthX: number,
  halfSpanZ: number,
  eaveY: number,
  ridgeY: number,
  thickness: number = 0.24,
  boxProto: THREE.BufferGeometry,
  uvScale: number = 0.28,
): THREE.BufferGeometry[] {
  const slopeLen = Math.hypot(halfSpanZ, ridgeY - eaveY);
  const angle = Math.atan2(ridgeY - eaveY, halfSpanZ);
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const slab = normalizeAndTransformPart(
      boxProto,
      0,
      (eaveY + ridgeY) * 0.5,
      side * halfSpanZ * 0.5,
      side * angle,
      0,
      0,
      lengthX,
      thickness,
      slopeLen + 0.14,
    );
    const pos = slab.getAttribute('position');
    const uv = slab.getAttribute('uv');
    if (pos && uv) {
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, pos.getZ(i) * uvScale, pos.getX(i) * uvScale);
      }
      uv.needsUpdate = true;
    }
    parts.push(slab);
  }
  // Continuous crimson ridge cap beam
  parts.push(normalizeAndTransformPart(boxProto, 0, ridgeY + 0.08, 0, 0, 0, 0, lengthX + 0.08, 0.26, 0.34));
  return parts;
}

/**
 * Rebuilt St. Patrick's Cathedral (way/681523986), Saddar, Karachi (1878-1881):
 * - Exact 13-vertex cruciform plan oriented WSW facing Monument to Christ the King
 * - Central West gable with 3 pointed portals, arched "ST. PATRICK'S CATHEDRAL" lettering,
 *   green-robed Statue of St. Patrick on bracket corbel, tripartite lancet windows, 4 upper gable louvers & oculus
 * - Twin square sandstone West towers with stepped corner buttresses, 4 window tiers, perforated Gothic crowns,
 *   4 corner crocketed pinnacles each, and tall crimson octagonal spires + crosses (~41m)
 * - 5-bay North & South side aisles with stepped buttress pinnacles, crimson lean-to roofs & clerestory lancets
 * - North & South projecting Transepts with lower pointed arcades, circular rose/oculus, tripartite lancets & gable louvers
 * - Open white-painted Gothic filigree crossing lantern belfry + tall crimson octagonal flèche (~40.5m)
 * - East polygonal 3-faceted Choir Apse + lower single-story Sacristy/Ambulatory wrap with crimson hipped roofs
 */
export function buildStPatricksCathedral(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
): StPatricksBuildResult {
  const group = new THREE.Group();
  group.name = 'hero_st_patricks_cathedral';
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

  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) {
    return { group, geometries };
  }

  // Derive exact WSW-to-ENE longitudinal frame geometrically from monument-facing west facade & nave walls
  const resolvedFrame = resolveCathedralWestAxisFrame(clean);
  if (!resolvedFrame) {
    return { group, geometries };
  }
  const { westMidX, westMidZ, ux, uz, yaw } = resolvedFrame;

  // Grounded granite plinth following exact OSM footprint
  const plinthGeo = createExtrudedFootprintGeometry(clean, 0.38, { baseY: 0.0, uvScale: 0.16 });
  if (plinthGeo) {
    group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, 'st_patricks_cathedral_plinth', false));
  }

  const localRoot = new THREE.Group();
  localRoot.name = 'st_patricks_cathedral_frame';
  localRoot.position.set(westMidX, 0, westMidZ);
  localRoot.rotation.y = yaw;
  group.add(localRoot);

  // Batched geometry collectors to minimize draw calls while preserving intricate Neo-Gothic relief
  const sandstoneParts: THREE.BufferGeometry[] = [];
  const carvedParts: THREE.BufferGeometry[] = [];
  const crimsonParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const louverParts: THREE.BufferGeometry[] = [];
  const doorWoodParts: THREE.BufferGeometry[] = [];
  const whiteParts: THREE.BufferGeometry[] = [];
  const ironParts: THREE.BufferGeometry[] = [];
  const shadowParts: THREE.BufferGeometry[] = [];

  const boxProto = new THREE.BoxGeometry(1, 1, 1);

  const pushBox = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx: number = 0,
    ry: number = 0,
    rz: number = 0,
    uvScale: number = 0.22,
  ) => {
    const g = createBoxGeometryWorldUV(w, h, d, uvScale);
    const transformed = normalizeAndTransformPart(g, x, y, z, rx, ry, rz, 1, 1, 1);
    g.dispose();
    target.push(transformed);
  };

  const pushCross = (
    target: THREE.BufferGeometry[],
    x: number,
    yBase: number,
    z: number,
    height: number,
    armWidth: number,
    thick: number,
    faceAlongX: boolean = true,
  ) => {
    pushBox(target, thick, height, thick, x, yBase + height * 0.5, z, 0, 0, 0, 0.4);
    if (faceAlongX) {
      pushBox(target, thick, thick * 0.95, armWidth, x, yBase + height * 0.66, z, 0, 0, 0, 0.4);
    } else {
      pushBox(target, armWidth, thick * 0.95, thick, x, yBase + height * 0.66, z, 0, 0, 0, 0.4);
    }
  };

  const pushPinnacle = (x: number, yBase: number, z: number, shaftW: number, shaftH: number, spireH: number) => {
    pushBox(carvedParts, shaftW, shaftH, shaftW, x, yBase + shaftH * 0.5, z, 0, 0, 0, 0.28);
    const cone = new THREE.ConeGeometry(shaftW * 0.68, spireH, 4);
    cone.rotateY(Math.PI / 4);
    carvedParts.push(normalizeAndTransformPart(cone, x, yBase + shaftH + spireH * 0.5, z));
    cone.dispose();
  };

  // Key cathedral coordinates in local frame (X: West 0 -> East 49.1, Z: North -7.63 -> South +7.63)
  const plinthY = 0.36;
  const gableEaveY = 14.45;
  const roofRidgeY = 20.65;
  const aisleEaveY = 6.45;
  const aisleTopY = 9.25;
  const halfNaveZ = 3.45;
  const towerW = 2.72;
  const towerCenterZ = halfNaveZ + towerW * 0.5; // 4.81
  const halfAisleZ = 7.63;
  const crossingStartX = 31.1;
  const crossingEndX = 41.9;
  const crossingCenterX = (crossingStartX + crossingEndX) * 0.5; // 36.5
  const crossingSpanX = crossingEndX - crossingStartX; // 10.8

  // =========================================================================
  // 1. WEST ENTRANCE STEPS, THRESHOLD LANDING & HANDRAILS (FLUSH TO FLOOR 0.38m)
  // =========================================================================
  const floorTopY = 0.38;
  // Continuous carved stone threshold apron & top landing (`y = 0.38`, flush with interior marble floor)
  pushBox(sandstoneParts, 1.94, floorTopY, 6.76, -0.05, floorTopY * 0.5, 0, 0, 0, 0, 0.24);
  // 4 stepped exterior sandstone flights descending smoothly from `x = -1.02` (top landing) to `x = -2.38` (plaza y=0)
  for (let s = 0; s < 4; s++) {
    const treadTopY = ((s + 1) / 4) * floorTopY;
    const treadFrontX = -2.38 + s * 0.34;
    const treadBackX = -1.02;
    const treadDepth = treadBackX - treadFrontX;
    pushBox(
      sandstoneParts,
      treadDepth,
      0.095,
      6.76,
      (treadFrontX + treadBackX) * 0.5,
      treadTopY - 0.0475,
      0,
      0,
      0,
      0,
      0.24,
    );
  }
  // Flanking low stone cheek curbs framing the entrance stair flight (`z = ±3.43`)
  for (const side of [-1, 1]) {
    pushBox(carvedParts, 2.38, 0.44, 0.18, -1.19, 0.22, side * 3.43, 0, 0, 0, 0.26);
    pushBox(carvedParts, 0.26, 0.54, 0.24, -2.34, 0.27, side * 3.43, 0, 0, 0, 0.26);
  }
  // 4 grounded tubular wrought-iron handrails framing the central & flanking portal steps cleanly
  for (const rz of [-3.08, -1.28, 1.28, 3.08]) {
    pushBox(ironParts, 1.56, 0.045, 0.045, -1.56, 0.96, rz, 0, 0, 0.245, 0.5);
    pushBox(ironParts, 0.42, 0.045, 0.045, -0.62, 1.15, rz, 0, 0, 0, 0.5);
    pushBox(ironParts, 0.045, 0.72, 0.045, -2.26, 0.44, rz, 0, 0, 0, 0.5);
    pushBox(ironParts, 0.045, 0.79, 0.045, -0.82, 0.76, rz, 0, 0, 0, 0.5);
  }

  const pushPointedPanel = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    x: number,
    yBase: number,
    z: number,
    ry: number = 0,
    springRatio: number = 0.62,
    uvScale: number = 0.35,
  ) => {
    const g = createPointedPanelGeometry(w, h, springRatio, d, uvScale);
    target.push(normalizeAndTransformPart(g, x, yBase, z, 0, ry, 0));
    g.dispose();
  };

  const pushStainedLancet = (
    slot: CathedralStainedGlassSlot,
    w: number,
    h: number,
    d: number,
    x: number,
    yBase: number,
    z: number,
    ry: number = 0,
    springRatio: number = 0.62,
  ) => {
    const g = createStainedGlassLancetGeometry(w, h, springRatio, d, slot);
    glassParts.push(normalizeAndTransformPart(g, x, yBase, z, 0, ry, 0));
    g.dispose();
  };

  const pushPointedHood = (
    w: number,
    h: number,
    thickness: number,
    x: number,
    yBase: number,
    z: number,
    ry: number = 0,
    springRatio: number = 0.62,
    rimPad: number = 0.14,
  ) => {
    const mold = createPointedArchMoldGeometry(w, w + rimPad, h * springRatio, h, thickness);
    carvedParts.push(normalizeAndTransformPart(mold, x, yBase, z, 0, ry, 0));
    mold.dispose();
    pushBox(carvedParts, w + rimPad + 0.08, 0.11, thickness + 0.06, x, yBase - 0.03, z, 0, ry, 0, 0.28);
  };

  const pushGothicPortalAssembly = (
    pz: number,
    pw: number,
    pSpringY: number,
    pApexY: number,
    isCentral: boolean,
  ) => {
    const hw = pw * 0.5;
    const baseH = 0.34;
    const jambBottomY = floorTopY + baseH;
    const jambH = Math.max(0.4, pSpringY - jambBottomY);

    // Stepped stone plinth bases, colonnette jamb shafts, and moulded capitals at springing height
    for (const jSide of [-1, 1]) {
      const outerJambZ = pz + jSide * (hw + 0.14);
      const midColZ = pz + jSide * (hw + 0.02);
      const innerJambZ = pz + jSide * (hw - 0.055);

      // Plinth base block & cap
      pushBox(carvedParts, 0.34, baseH, 0.26, 0.06, floorTopY + baseH * 0.5, outerJambZ, 0, 0, 0, 0.26);
      pushBox(carvedParts, 0.28, 0.09, 0.22, 0.22, floorTopY + 0.24, innerJambZ, 0, 0, 0, 0.26);

      // Outer chamfered jamb pier & deep inner reveal jamb
      pushBox(carvedParts, 0.22, jambH, 0.18, 0.02, jambBottomY + jambH * 0.5, outerJambZ, 0, 0, 0, 0.26);
      pushBox(carvedParts, 0.56, jambH, 0.12, 0.44, jambBottomY + jambH * 0.5, innerJambZ, 0, 0, 0, 0.26);

      // Cylindrical jamb colonnette shaft sitting proud inside the outer bevel
      const colProto = new THREE.CylinderGeometry(0.062, 0.066, jambH, 10);
      carvedParts.push(normalizeAndTransformPart(colProto, 0.12, jambBottomY + jambH * 0.5, midColZ));
      colProto.dispose();

      // Carved stone impost capital & abacus moulding at pSpringY
      pushBox(carvedParts, 0.36, 0.14, 0.28, 0.04, pSpringY - 0.05, outerJambZ, 0, 0, 0, 0.28);
      pushBox(carvedParts, 0.62, 0.12, 0.2, 0.38, pSpringY - 0.05, innerJambZ, 0, 0, 0, 0.28);
    }

    // Multi-order concentric pointed stone archivolts + projecting hood-moulding with label stops
    const orders: Array<[number, number, number, number]> = isCentral
      ? [
          [pw + 0.2, pw + 0.46, 0.0, 0.24],
          [pw + 0.02, pw + 0.24, 0.18, 0.24],
          [pw - 0.12, pw + 0.06, 0.46, 0.46],
        ]
      : [
          [pw + 0.14, pw + 0.36, 0.0, 0.22],
          [pw - 0.06, pw + 0.16, 0.2, 0.28],
        ];
    for (const [inW, outW, ox, thick] of orders) {
      const archGeo = createPointedArchCrownMoldGeometry(inW, outW, pSpringY, pApexY, thick);
      carvedParts.push(normalizeAndTransformPart(archGeo, ox, 0, pz, 0, -Math.PI / 2, 0));
      archGeo.dispose();
    }
    const hoodGeo = createPointedArchCrownMoldGeometry(pw + (isCentral ? 0.44 : 0.34), pw + (isCentral ? 0.62 : 0.5), pSpringY, pApexY + 0.04, 0.16);
    carvedParts.push(normalizeAndTransformPart(hoodGeo, -0.09, 0, pz, 0, -Math.PI / 2, 0));
    hoodGeo.dispose();
    for (const jSide of [-1, 1]) {
      pushBox(
        carvedParts,
        0.18,
        0.12,
        0.15,
        -0.09,
        pSpringY - 0.04,
        pz + jSide * (hw + (isCentral ? 0.27 : 0.21)),
        0,
        0,
        0,
        0.28,
      );
    }

    if (isCentral) {
      // High carved teak transom & open Gothic pointed tympanum tracery (`y >= 3.24m`, leaving lower 2.86m clear & walkable)
      pushBox(doorWoodParts, 0.16, 0.13, pw - 0.08, 0.44, 3.26, pz, 0, 0, 0, 0.35);
      pushBox(doorWoodParts, 0.1, 1.5, 0.09, 0.44, 4.04, pz, 0, 0, 0, 0.35);
      for (const tzSide of [-1, 1]) {
        pushBox(doorWoodParts, 0.08, 1.05, 0.07, 0.44, 3.82, pz + tzSide * 0.52, 0, 0, 0, 0.35);
      }
      const tympRing = new THREE.TorusGeometry(0.24, 0.036, 8, 18);
      tympRing.rotateY(Math.PI / 2);
      doorWoodParts.push(normalizeAndTransformPart(tympRing, 0.44, 4.18, pz));
      tympRing.dispose();
    } else {
      // Transom bar & upper pointed Gothic tympanum tracery (`y >= pSpringY`); lower double leaves are interactive hinges
      const tympH = pApexY - pSpringY - 0.02;
      pushPointedPanel(doorWoodParts, pw - 0.06, tympH, 0.12, 0.46, pSpringY, pz, -Math.PI / 2, 0.08, 0.42);
      pushBox(doorWoodParts, 0.17, 0.12, pw - 0.06, 0.42, pSpringY, pz, 0, 0, 0, 0.4);
      for (const leafSide of [-1, 1]) {
        pushBox(doorWoodParts, 0.14, 0.95, 0.06, 0.42, pSpringY + 0.52, pz + leafSide * 0.24, 0, 0, 0, 0.4);
      }
    }
  };

  // =========================================================================
  // 2. MAIN WEST FACADE CENTRAL GABLE, TRIPLE PORTALS & ST. PATRICK STATUE
  // =========================================================================
  const westOpenings: GothicOpeningSpec[] = [
    // 3 Pointed Portals
    { kind: 'pointed', cx: 0, y0: plinthY, w: 2.38, springY: 2.65, apexY: 4.92 },
    { kind: 'pointed', cx: -2.25, y0: plinthY, w: 1.3, springY: 2.35, apexY: 4.02 },
    { kind: 'pointed', cx: 2.25, y0: plinthY, w: 1.3, springY: 2.35, apexY: 4.02 },
    // Tripartite graduated lancet windows behind Christ & Angels
    { kind: 'pointed', cx: 0, y0: 7.75, w: 1.44, springY: 12.15, apexY: 13.95 },
    { kind: 'pointed', cx: -1.72, y0: 7.75, w: 1.02, springY: 11.15, apexY: 12.6 },
    { kind: 'pointed', cx: 1.72, y0: 7.75, w: 1.02, springY: 11.15, apexY: 12.6 },
    // 4 Upper Gable arched louver openings (matching St. Patrick's Cathedral West Gable photographs)
    { kind: 'pointed', cx: -1.56, y0: 14.68, w: 0.56, springY: 15.86, apexY: 16.46 },
    { kind: 'pointed', cx: -0.52, y0: 14.68, w: 0.56, springY: 15.86, apexY: 16.46 },
    { kind: 'pointed', cx: 0.52, y0: 14.68, w: 0.56, springY: 15.86, apexY: 16.46 },
    { kind: 'pointed', cx: 1.56, y0: 14.68, w: 0.56, springY: 15.86, apexY: 16.46 },
    // Upper Gable circular stone oculus / roundel beneath summit cross
    { kind: 'circle', cx: 0, y0: 18.08, w: 0.9, radius: 0.45 },
  ];
  const westWallGeo = trackGeo(
    createPiercedGothicWallGeometry(halfNaveZ * 2, gableEaveY, roofRidgeY, 0.86, westOpenings, 0.22),
  );
  const westFacadeMesh = makeMesh(westWallGeo, materials.cathedralGoldenSandstone, 'st_patricks_cathedral_west_facade', castShadows);
  westFacadeMesh.rotation.y = -Math.PI / 2;
  westFacadeMesh.position.set(0.43, 0, 0);
  localRoot.add(westFacadeMesh);

  // Build all 3 richly articulated West Gothic portals
  pushGothicPortalAssembly(0, 2.38, 2.65, 4.92, true);
  pushGothicPortalAssembly(-2.25, 1.3, 2.35, 4.02, false);
  pushGothicPortalAssembly(2.25, 1.3, 2.35, 4.02, false);

  // Vertical stone buttress pilasters & stepped hood string-course above portals (matching St. Patrick's West facade)
  for (const side of [-1, 1]) {
    // Low buttress pilasters separating portals & tying to inner tower walls
    pushBox(carvedParts, 0.22, 4.46, 0.22, -0.02, floorTopY + 2.23, side * 1.4, 0, 0, 0, 0.26);
    pushBox(carvedParts, 0.22, 4.46, 0.24, -0.02, floorTopY + 2.23, side * 3.16, 0, 0, 0, 0.26);
    // Horizontal lower string-course over flanking portals (`z = ±1.28 .. ±3.38`)
    pushBox(carvedParts, 0.24, 0.18, 2.1, -0.06, 4.92, side * 2.33, 0, 0, 0, 0.28);
    // Stepped vertical rise framing sign & St. Patrick central niche
    pushBox(carvedParts, 0.24, 1.68, 0.2, -0.06, 5.7, side * 1.34, 0, 0, 0, 0.28);
  }
  pushBox(carvedParts, 0.24, 0.18, 2.84, -0.06, 6.46, 0, 0, 0, 0, 0.28);

  // Curved "ST. PATRICK'S CATHEDRAL" cast-bronze inscription band cleanly framing the central portal
  const signGeo = trackGeo(new THREE.PlaneGeometry(4.45, 1.95));
  const signMesh = makeMesh(signGeo, materials.cathedralPortalSign, 'st_patricks_cathedral_portal_sign', false);
  signMesh.rotation.y = -Math.PI / 2;
  signMesh.position.set(-0.19, 5.26, 0);
  localRoot.add(signMesh);

  // Painted Emerald-Green Sculpted Statue of St. Patrick anchored on carved bracket corbel
  const statueGrp = new THREE.Group();
  statueGrp.name = 'st_patricks_cathedral_st_patrick_statue';
  statueGrp.position.set(-0.26, 6.56, 0);
  statueGrp.rotation.y = -Math.PI / 2;
  localRoot.add(statueGrp);
  const corbelMesh = makeMesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.08, 0.56, 10)), materials.cathedralCarvedSandstone, 'st_patrick_corbel', false);
  corbelMesh.position.set(0, -0.18, -0.06);
  const corbelAbacus = makeMesh(trackGeo(createBoxGeometryWorldUV(0.62, 0.12, 0.54, 0.3)), materials.cathedralCarvedSandstone, 'st_patrick_corbel_abacus', false);
  corbelAbacus.position.set(0, 0.08, -0.14);
  const corbelBracket = makeMesh(trackGeo(createBoxGeometryWorldUV(0.42, 0.52, 0.28, 0.3)), materials.cathedralCarvedSandstone, 'st_patrick_corbel_wall_anchor', false);
  corbelBracket.position.set(0, -0.18, -0.22);
  const robeMesh = makeMesh(
    trackGeo(
      createSculptedDrapedRobeGeometry({
        height: 1.32,
        baseY: 0.12,
        hemRx: 0.24,
        hemRz: 0.19,
        waistRx: 0.16,
        waistRz: 0.135,
        shoulderRx: 0.22,
        shoulderRz: 0.125,
        leanForwardZ: 0.025,
        foldDepth: 0.024,
      }),
    ),
    materials.empressParkMastGreen,
    'st_patrick_robe',
    false,
  );
  const stHeadGeo = trackGeo(createSculptedHeadGeometry({ radius: 0.11, hasBeard: true, hairStyle: 'christ' }));
  const albMesh = makeMesh(stHeadGeo, materials.cathedralMarblePodium, 'st_patrick_head_shoulders', false);
  albMesh.position.set(0, 1.54, 0.025);
  const mitreMesh = makeMesh(trackGeo(new THREE.ConeGeometry(0.12, 0.34, 8)), materials.agedBrass, 'st_patrick_mitre', false);
  mitreMesh.position.set(0, 1.8, 0.025);
  const blessArm = makeMesh(
    trackGeo(createLoftedTubeGeometry([new THREE.Vector3(-0.18, 1.32, 0.02), new THREE.Vector3(-0.22, 1.17, 0.14), new THREE.Vector3(-0.16, 1.3, 0.24)], [0.055, 0.044, 0.032], [0.05, 0.04, 0.028], 8)),
    materials.empressParkMastGreen,
    'st_patrick_bless_arm',
    false,
  );
  const staffArm = makeMesh(
    trackGeo(createLoftedTubeGeometry([new THREE.Vector3(0.18, 1.32, 0.02), new THREE.Vector3(0.24, 1.07, 0.14), new THREE.Vector3(0.24, 1.08, 0.22)], [0.055, 0.044, 0.032], [0.05, 0.04, 0.028], 8)),
    materials.empressParkMastGreen,
    'st_patrick_staff_arm',
    false,
  );
  const crozierMesh = makeMesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 1.85, 8)), materials.agedBrass, 'st_patrick_crozier', false);
  crozierMesh.position.set(0.24, 1.07, 0.22);
  const crozierCrook = makeMesh(trackGeo(new THREE.TorusGeometry(0.075, 0.018, 6, 14, Math.PI * 1.45)), materials.agedBrass, 'st_patrick_crozier_crook', false);
  crozierCrook.position.set(0.31, 1.98, 0.22);
  crozierCrook.rotation.z = -Math.PI * 0.2;
  statueGrp.add(corbelMesh, corbelAbacus, corbelBracket, robeMesh, albMesh, mitreMesh, blessArm, staffArm, crozierMesh, crozierCrook);

  // Tripartite graduated West Lancet windows: dark exterior glazing, slender sandstone mullions & transoms, deep chamfered hoods
  for (const [wz, wWidth, wHeight, wSpringRatio, tiers] of [
    [0, 1.44, 6.2, 0.71, 4],
    [-1.72, 1.02, 4.85, 0.7, 3],
    [1.72, 1.02, 4.85, 0.7, 3],
  ] as const) {
    pushStainedLancet('westLancet', wWidth, wHeight, 0.12, 0.44, 7.75, wz, -Math.PI / 2, wSpringRatio);
    pushPointedHood(wWidth, wHeight, 0.24, 0.02, 7.75, wz, -Math.PI / 2, wSpringRatio, 0.24);
    // Slender vertical stone center mullion + horizontal stone transoms subdividing stained-glass lights
    const mullionH = wHeight * wSpringRatio + 0.15;
    pushBox(carvedParts, 0.14, mullionH, 0.075, 0.32, 7.75 + mullionH * 0.5, wz, 0, 0, 0, 0.3);
    for (let t = 1; t < tiers; t++) {
      const ty = 7.75 + (t / tiers) * (wHeight * wSpringRatio);
      pushBox(carvedParts, 0.14, 0.075, wWidth + 0.04, 0.32, ty, wz, 0, 0, 0, 0.3);
    }
  }
  // Continuous projecting window sill string-course spanning between West towers beneath tripartite lancets
  pushBox(carvedParts, 0.28, 0.22, 6.76, -0.04, 7.64, 0, 0, 0, 0, 0.26);

  // Continuous horizontal stone eave string-course separating lower facade from triangular West gable
  pushBox(carvedParts, 0.26, 0.22, 6.76, -0.04, 14.38, 0, 0, 0, 0, 0.26);
  pushBox(carvedParts, 0.24, 0.16, 4.46, -0.04, 14.61, 0, 0, 0, 0, 0.26);

  // 4 Upper Gable arched louvered openings (slatted timber shutters + pointed sandstone hood-mouldings)
  for (const gx of [-1.56, -0.52, 0.52, 1.56]) {
    pushPointedPanel(shadowParts, 0.56, 1.78, 0.12, 0.54, 14.68, gx, -Math.PI / 2, 0.66, 0.35);
    pushPointedPanel(louverParts, 0.54, 1.72, 0.08, 0.38, 14.68, gx, -Math.PI / 2, 0.66, 0.55);
    for (let b = 0; b < 5; b++) {
      pushBox(louverParts, 0.14, 0.036, 0.5, 0.26, 14.86 + b * 0.26, gx, 0, 0, -0.35, 0.5);
    }
    pushPointedHood(0.56, 1.78, 0.18, 0.02, 14.68, gx, -Math.PI / 2, 0.66, 0.14);
  }

  // Upper Gable Circular Oculus / Rose Roundel beneath the gable cross (matching West Gable photographs)
  const gableOculusGeo = createGothicRoseTraceryGeometry(0.47, 0.2, 8, 0.35);
  carvedParts.push(normalizeAndTransformPart(gableOculusGeo, 0.06, 18.08, 0, 0, -Math.PI / 2, 0));
  gableOculusGeo.dispose();
  const gableOculusGlass = createStainedGlassRoseGeometry(0.44, 0.08, 'oculus8');
  glassParts.push(normalizeAndTransformPart(gableOculusGlass, 0.46, 18.08, 0, 0, -Math.PI / 2, 0));
  gableOculusGlass.dispose();

  // Sloping carved sandstone West gable coping, tower-edge kneeler blocks, apex saddle & summit cross
  const gableSlopeLen = Math.hypot(halfNaveZ, roofRidgeY - gableEaveY);
  const gableAngle = Math.atan2(roofRidgeY - gableEaveY, halfNaveZ);
  for (const side of [-1, 1]) {
    pushBox(
      carvedParts,
      1.04,
      0.26,
      gableSlopeLen + 0.26,
      0.4,
      (gableEaveY + roofRidgeY) * 0.5 + 0.12,
      side * halfNaveZ * 0.5,
      side * gableAngle,
      0,
      0,
      0.24,
    );
    pushBox(carvedParts, 1.06, 0.36, 0.42, 0.4, gableEaveY + 0.06, side * (halfNaveZ - 0.18), 0, 0, 0, 0.26);
  }
  pushBox(carvedParts, 1.08, 0.32, 0.48, 0.4, roofRidgeY + 0.04, 0, 0, 0, 0, 0.26);
  pushCross(carvedParts, 0.4, roofRidgeY + 0.14, 0, 0.96, 0.56, 0.16);

  // =========================================================================
  // 3. TWIN SQUARE WEST TOWERS, GOTHIC GABLET CROWNS & CRIMSON SPIRES
  // =========================================================================
  const towerRoofBaseY = 21.15;
  const spireH = 17.1;
  const spireGeo = trackGeo(new THREE.ConeGeometry(1.18, spireH, 8));

  // Detailed Gothic pedimented gablet wall with twin pointed mini-lancets and trefoil medallion for tower crowns
  const gabletWallGeo = createPiercedGothicWallGeometry(
    1.22,
    1.18,
    2.25,
    0.22,
    [
      { kind: 'pointed', cx: -0.25, y0: 0.08, w: 0.24, springY: 0.72, apexY: 1.04 },
      { kind: 'pointed', cx: 0.25, y0: 0.08, w: 0.24, springY: 0.72, apexY: 1.04 },
      { kind: 'circle', cx: 0, y0: 1.48, w: 0.28, radius: 0.14 },
    ],
    0.26,
  );
  const gabletSideWingGeo = createPiercedGothicWallGeometry(
    0.48,
    1.18,
    null,
    0.2,
    [{ kind: 'pointed', cx: 0, y0: 0.08, w: 0.24, springY: 0.72, apexY: 1.04 }],
    0.26,
  );
  const gSlopeLen = Math.hypot(0.61, 2.25 - 1.18);
  const gSlopeAng = Math.atan2(2.25 - 1.18, 0.61);

  for (const [sideIdx, side] of [-1, 1].entries()) {
    const tz = side * towerCenterZ;
    const tx = towerW * 0.5;
    const tLabel = sideIdx === 0 ? 'L' : 'R';
    const towerGrp = new THREE.Group();
    towerGrp.name = `st_patricks_cathedral_tower_${tLabel}`;
    towerGrp.position.set(tx, 0, tz);
    localRoot.add(towerGrp);

    // Core square stone shaft
    const shaftMesh = makeMesh(
      trackGeo(createBoxGeometryWorldUV(towerW - 0.1, towerRoofBaseY - plinthY, towerW - 0.1, 0.22)),
      materials.cathedralGoldenSandstone,
      `st_patricks_cathedral_tower_shaft_${tLabel}`,
      castShadows,
    );
    shaftMesh.position.set(0, (towerRoofBaseY + plinthY) * 0.5, 0);
    towerGrp.add(shaftMesh);

    // 4 stepped corner buttress pilasters + sloped set-off caps + horizontal string-courses
    for (const cx of [-1.22, 1.22]) {
      for (const cz of [-1.22, 1.22]) {
        pushBox(sandstoneParts, 0.5, 10.6, 0.5, tx + cx, 5.66, tz + cz, 0, 0, 0, 0.24);
        pushBox(sandstoneParts, 0.42, 10.4, 0.42, tx + cx, 16.0, tz + cz, 0, 0, 0, 0.24);
        pushBox(carvedParts, 0.54, 0.14, 0.54, tx + cx, 10.95, tz + cz, 0, 0, 0, 0.26);
      }
    }
    for (const sy of [6.15, 10.85, 15.32]) {
      pushBox(carvedParts, towerW + 0.28, 0.24, towerW + 0.28, tx, sy, tz, 0, 0, 0, 0.26);
    }
    pushBox(carvedParts, towerW + 0.54, 0.4, towerW + 0.54, tx, towerRoofBaseY + 0.04, tz, 0, 0, 0, 0.26);

    // 4 pointed Gothic window tiers on front (-X), outer (±Z), and rear (+X) faces with deep dark louvers & hood-moulds
    const towerFaces: Array<{ dx: number; dz: number; rotY: number }> = [
      { dx: -towerW * 0.5 + 0.03, dz: 0, rotY: -Math.PI / 2 },
      { dx: 0, dz: side * (towerW * 0.5 - 0.03), rotY: side < 0 ? Math.PI : 0 },
      { dx: towerW * 0.5 - 0.03, dz: 0, rotY: Math.PI / 2 },
    ];
    for (const f of towerFaces) {
      const fx = tx + f.dx;
      const fz = tz + f.dz;
      // Tier 1 & Tier 2 single pointed lancet slits + recessed louvers + hood-moulds + sills
      pushPointedPanel(shadowParts, 0.36, 1.75, 0.16, fx, 1.58, fz, f.rotY, 0.65, 0.35);
      pushPointedHood(0.36, 1.75, 0.18, fx, 1.58, fz, f.rotY, 0.65, 0.12);
      pushPointedPanel(shadowParts, 0.38, 1.9, 0.16, fx, 7.15, fz, f.rotY, 0.65, 0.35);
      pushPointedHood(0.38, 1.9, 0.18, fx, 7.15, fz, f.rotY, 0.65, 0.12);
      // Tier 3 paired pointed louvered lancets & Tier 4 tall paired louvered belfry windows + archivolts
      for (const off of [-0.47, 0.47]) {
        const ox = f.dx === 0 ? off : 0;
        const oz = f.dz === 0 ? off : 0;
        pushPointedPanel(louverParts, 0.4, 2.35, 0.16, fx + ox, 11.72, fz + oz, f.rotY, 0.66, 0.55);
        pushPointedHood(0.4, 2.35, 0.2, fx + ox, 11.72, fz + oz, f.rotY, 0.66, 0.13);
        pushPointedPanel(louverParts, 0.48, 3.35, 0.18, fx + ox, 16.05, fz + oz, f.rotY, 0.69, 0.55);
        pushPointedHood(0.48, 3.35, 0.22, fx + ox, 16.05, fz + oz, f.rotY, 0.69, 0.15);
      }
    }

    // Articulated corner buttress turrets & crocketed pinnacles (matching 33sKZX1dqJ & bt6kAj8WjmQg photos)
    for (const cx of [-1.22, 1.22]) {
      for (const cz of [-1.22, 1.22]) {
        pushPinnacle(tx + cx, towerRoofBaseY + 0.22, tz + cz, 0.44, 1.78, 1.38);
        pushBox(carvedParts, 0.52, 0.12, 0.52, tx + cx, towerRoofBaseY + 1.98, tz + cz, 0, 0, 0, 0.28);
        pushCross(carvedParts, tx + cx, towerRoofBaseY + 3.36, tz + cz, 0.36, 0.22, 0.08, true);
      }
    }
    // 4 Tower crown faces: Central triangular Gothic gablet with twin open arches, trefoil medallion, crocket slopes & side lancets
    for (const [fx, fz, fry] of [
      [tx - 1.22, tz, -Math.PI / 2],
      [tx + 1.22, tz, Math.PI / 2],
      [tx, tz - 1.22, Math.PI],
      [tx, tz + 1.22, 0],
    ]) {
      const baseC = towerRoofBaseY + 0.22;
      carvedParts.push(normalizeAndTransformPart(gabletWallGeo, fx, baseC, fz, 0, fry, 0));
      // Flanking narrow pointed crown slits connecting gablet to corner turrets
      for (const wSide of [-1, 1]) {
        const wOff = wSide * 0.78;
        const wx = fx + Math.cos(fry) * wOff;
        const wz = fz - Math.sin(fry) * wOff;
        carvedParts.push(normalizeAndTransformPart(gabletSideWingGeo, wx, baseC, wz, 0, fry, 0));
      }
      // Gablet sloped coping, subtle crocket nubs & summit cross finial
      for (const sSide of [-1, 1]) {
        const sxLocal = sSide * 0.31;
        const wx = fx + Math.cos(fry) * sxLocal;
        const wz = fz - Math.sin(fry) * sxLocal;
        pushBox(carvedParts, gSlopeLen + 0.08, 0.11, 0.26, wx, baseC + 1.72, wz, 0, fry, -sSide * gSlopeAng, 0.28);
        for (const cf of [0.35, 0.7]) {
          const cxL = sSide * (0.61 * (1 - cf));
          const cyL = baseC + 1.18 + 1.07 * cf + 0.09;
          pushBox(
            carvedParts,
            0.09,
            0.12,
            0.16,
            fx + Math.cos(fry) * cxL,
            cyL,
            fz - Math.sin(fry) * cxL,
            0,
            fry,
            0,
            0.28,
          );
        }
      }
      pushCross(carvedParts, fx, baseC + 2.22, fz, 0.44, 0.26, 0.08, Math.abs(Math.sin(fry)) > 0.5);
    }

    // Tall Crimson Octagonal Spire & Slender Cross Finial (~41.0m apex, keeping towerL/R max.y ~38.55m)
    const spireMesh = makeMesh(spireGeo, materials.cathedralCrimsonRoof, `st_patricks_cathedral_spire_${tLabel}`, castShadows);
    spireMesh.position.set(0, towerRoofBaseY + 0.3 + spireH * 0.5, 0);
    towerGrp.add(spireMesh);
    pushCross(ironParts, tx, towerRoofBaseY + 0.3 + spireH - 0.1, tz, 2.45, 1.2, 0.085, true);
  }
  gabletWallGeo.dispose();
  gabletSideWingGeo.dispose();

  // Parish noticeboard mounted on North tower lower front face (matching exterior reference photo)
  pushBox(doorWoodParts, 0.14, 1.08, 1.55, -0.09, 1.85, -towerCenterZ, 0, 0, 0, 0.45);
  const noticeGlassMesh = makeMesh(
    trackGeo(createBoxGeometryWorldUV(0.06, 0.86, 1.32, 0.4)),
    materials.heritageGlass,
    'st_patricks_cathedral_noticeboard_glass',
    false,
  );
  noticeGlassMesh.position.set(-0.17, 1.85, -towerCenterZ);
  localRoot.add(noticeGlassMesh);

  // =========================================================================
  // 4. OUTER WEST AISLE WINGS, 5-BAY TWIN-ARCH SIDE AISLES, CLERESTORY & ROOFS
  // =========================================================================
  const aisleStartX = towerW;
  const aisleLen = crossingStartX - aisleStartX; // 28.38 m
  const aisleBayCount = 5;
  const aisleBayW = aisleLen / aisleBayCount;

  const sideAisleOpenings: GothicOpeningSpec[] = [];
  const clerestoryOpenings: GothicOpeningSpec[] = [];
  for (let i = 0; i < aisleBayCount; i++) {
    const cxBay = -aisleLen * 0.5 + (i + 0.5) * aisleBayW;
    // Twin slender pointed openings per bay (matching St. Patrick's documented 10-arch aisle rhythm)
    for (const subOff of [-0.86, 0.86]) {
      sideAisleOpenings.push({
        kind: 'pointed',
        cx: cxBay + subOff,
        y0: 0.02,
        w: 1.12,
        springY: 3.05,
        apexY: 4.92,
      });
    }
    clerestoryOpenings.push({
      kind: 'pointed',
      cx: cxBay,
      y0: 1.05,
      w: 1.32,
      springY: 3.65,
      apexY: 4.85,
    });
  }
  const sideAisleWallGeo = createPiercedGothicWallGeometry(
    aisleLen,
    aisleEaveY - plinthY,
    null,
    0.68,
    sideAisleOpenings,
    0.22,
  );
  const clerestoryWallGeo = createPiercedGothicWallGeometry(
    aisleLen,
    gableEaveY - (aisleTopY - 0.25),
    null,
    0.58,
    clerestoryOpenings,
    0.22,
  );

  for (const side of [-1, 1]) {
    const outerZ = side * (halfAisleZ - 0.34);
    const outerFaceZ = side * halfAisleZ;
    const clereZ = side * halfNaveZ;
    const rotY = side < 0 ? Math.PI : 0;

    // Outer West aisle lean-to wing projecting outside the tower (x = 0.55 .. towerW, z = ±6.17 .. ±7.63)
    // Exact slope aligned to aisle lean-to roof (6.45m at outer eave -> 7.43m at inner tower edge)
    const wingW = halfAisleZ - (halfNaveZ + towerW); // 1.46 m
    const wingMidZ = side * (halfNaveZ + towerW + wingW * 0.5);
    const wingInnerRoofY = aisleEaveY + (aisleTopY - aisleEaveY) * (wingW / (halfAisleZ - halfNaveZ)); // ~7.43m
    const wingShape = new THREE.Shape();
    wingShape.moveTo(-wingW * 0.5, plinthY);
    wingShape.lineTo(wingW * 0.5, plinthY);
    wingShape.lineTo(wingW * 0.5, side < 0 ? wingInnerRoofY : aisleEaveY);
    wingShape.lineTo(-wingW * 0.5, side < 0 ? aisleEaveY : wingInnerRoofY);
    wingShape.closePath();
    const wingHole = new THREE.Path();
    wingHole.moveTo(-0.42, plinthY);
    wingHole.lineTo(-0.42, 2.35);
    wingHole.quadraticCurveTo(-0.32, 3.65, 0, 3.85);
    wingHole.quadraticCurveTo(0.32, 3.65, 0.42, 2.35);
    wingHole.lineTo(0.42, plinthY);
    wingHole.closePath();
    wingShape.holes.push(wingHole);
    const wingGeo = new THREE.ExtrudeGeometry(wingGeoSafe(wingShape), { depth: 0.68, bevelEnabled: false, curveSegments: 8 });
    wingGeo.translate(0, 0, -0.34);
    sandstoneParts.push(normalizeAndTransformPart(wingGeo, 0.9, 0, wingMidZ, 0, -Math.PI / 2, 0));
    wingGeo.dispose();
    // Pointed recessed timber door & transom + carved stone hood on outer West aisle wing (no flat box overlap)
    pushPointedPanel(doorWoodParts, 0.82, 3.46, 0.12, 0.96, plinthY, wingMidZ, -Math.PI / 2, 0.57, 0.45);
    pushPointedHood(0.84, 3.48, 0.18, 0.58, plinthY, wingMidZ, -Math.PI / 2, 0.57, 0.16);
    const wingCopingLen = Math.hypot(wingW, wingInnerRoofY - aisleEaveY) + 0.18;
    const wingCopingAng = Math.atan2(wingInnerRoofY - aisleEaveY, wingW);
    pushBox(
      carvedParts,
      0.8,
      0.16,
      wingCopingLen,
      0.9,
      (aisleEaveY + wingInnerRoofY) * 0.5 + 0.04,
      wingMidZ,
      side * wingCopingAng,
      0,
      0,
      0.26,
    );
    // Side closure return wall (`x = 0.56 .. 2.74`) meeting West Aisle wall cleanly + stepped SW/NW corner buttress
    pushBox(sandstoneParts, 2.18, aisleEaveY - plinthY, 0.68, 1.65, (aisleEaveY + plinthY) * 0.5, outerZ, 0, 0, 0, 0.22);
    pushBox(carvedParts, 2.18, 0.2, 0.34, 1.65, aisleEaveY - 0.08, outerFaceZ + side * 0.08, 0, 0, 0, 0.24);
    pushBox(carvedParts, 0.8, 0.58, 0.92, 0.62, plinthY + 0.29, outerFaceZ + side * 0.22, 0, 0, 0, 0.24);
    pushBox(sandstoneParts, 0.68, 3.25, 0.82, 0.62, plinthY + 2.2, outerFaceZ + side * 0.18, 0, 0, 0, 0.24);
    pushBox(carvedParts, 0.72, 0.16, 0.86, 0.62, plinthY + 3.88, outerFaceZ + side * 0.18, 0, 0, 0, 0.26);
    pushBox(sandstoneParts, 0.5, 2.6, 0.58, 0.62, 5.45, outerFaceZ + side * 0.08, 0, 0, 0, 0.24);
    pushPinnacle(0.62, 6.75, outerFaceZ + side * 0.06, 0.38, 1.05, 1.15);

    // 5-Bay Twin-Arch Side Aisle Wall
    sandstoneParts.push(
      normalizeAndTransformPart(sideAisleWallGeo, aisleStartX + aisleLen * 0.5, plinthY, outerZ, 0, rotY, 0),
    );
    // 5-Bay Pierced Clerestory Wall
    sandstoneParts.push(
      normalizeAndTransformPart(clerestoryWallGeo, aisleStartX + aisleLen * 0.5, aisleTopY - 0.25, clereZ, 0, rotY, 0),
    );
    // Continuous Nave eave cornice, Clerestory window sill stringcourse, and Side Aisle eave cornice
    pushBox(carvedParts, aisleLen + 0.2, 0.3, 0.42, aisleStartX + aisleLen * 0.5, gableEaveY - 0.06, clereZ + side * 0.14, 0, 0, 0, 0.24);
    pushBox(carvedParts, aisleLen + 0.1, 0.18, 0.28, aisleStartX + aisleLen * 0.5, 10.0, clereZ + side * 0.24, 0, 0, 0, 0.26);
    pushBox(carvedParts, aisleLen + 0.2, 0.22, 0.34, aisleStartX + aisleLen * 0.5, aisleEaveY - 0.08, outerFaceZ + side * 0.08, 0, 0, 0, 0.24);

    // Side Aisle Twin Openings & Clerestory Lancets (real openings, stone surrounds, sills, mullions — zero overlays)
    for (let i = 0; i < aisleBayCount; i++) {
      const bx = aisleStartX + (i + 0.5) * aisleBayW;
      for (const subOff of [-0.86, 0.86]) {
        const ax = bx + subOff;
        // Carved pointed hood-moulding on exterior aisle face + recessed timber transom bar at springing height
        pushPointedHood(1.12, 4.9, 0.18, ax, plinthY + 0.02, outerFaceZ - side * 0.02, rotY, 0.62, 0.16);
        pushBox(doorWoodParts, 1.1, 0.11, 0.14, ax, plinthY + 3.1, outerZ, 0, 0, 0, 0.4);
        // Pointed stained/tinted transom glazing recessed cleanly in the `0.68m` wall reveal
        pushStainedLancet('aisleQuarry', 1.1, 2.08, 0.08, ax, plinthY + 3.14, outerZ - side * 0.06, rotY, 0.08);
        pushBox(carvedParts, 0.075, 1.65, 0.1, ax, plinthY + 3.96, outerZ + side * 0.04, 0, 0, 0, 0.3);
        if (i === 0 || i === aisleBayCount - 1) {
          const isInteractiveSideDoor =
            (i === 0 && subOff > 0) || (i === aisleBayCount - 1 && subOff < 0);
          if (!isInteractiveSideDoor) {
            // Sibling twin lancet bay: recessed static dark-teak double doors fitted cleanly inside the wall reveal
            pushBox(doorWoodParts, 1.1, 2.74, 0.12, ax, plinthY + 1.39, outerZ - side * 0.08, 0, 0, 0, 0.45);
            pushBox(carvedParts, 1.24, 0.12, 0.24, ax, plinthY + 0.08, outerFaceZ - side * 0.08, 0, 0, 0, 0.26);
          } else {
            // Interactive side-aisle portal threshold flush at floorTopY (0.38m) + 3 exterior stone steps
            pushBox(carvedParts, 1.26, 0.04, 0.72, ax, floorTopY - 0.015, outerZ, 0, 0, 0, 0.26);
            for (let s = 0; s < 3; s++) {
              const stepTop = ((3 - s) / 3) * floorTopY;
              const stepZ = outerFaceZ + side * (0.14 + s * 0.26);
              pushBox(carvedParts, 1.44, stepTop, 0.28, ax, stepTop * 0.5, stepZ, 0, 0, 0, 0.26);
            }
          }
        } else {
          // Walkable side entry bays 1..3: stone threshold sill flush at plinth
          pushBox(carvedParts, 1.24, 0.06, 0.72, ax, plinthY + 0.01, outerZ, 0, 0, 0, 0.26);
        }
      }

      // Clerestory lancet: recessed pointed glazing, slender sandstone mullion/transom & projecting hood-moulding
      pushStainedLancet('westLancet', 1.3, 3.76, 0.08, bx, 10.05, clereZ + side * 0.02, rotY, 0.68);
      pushPointedHood(1.32, 3.8, 0.18, bx, 10.05, clereZ + side * 0.26, rotY, 0.68, 0.18);
      pushBox(carvedParts, 0.075, 2.55, 0.12, bx, 11.35, clereZ + side * 0.14, 0, 0, 0, 0.3);
      pushBox(carvedParts, 1.28, 0.075, 0.12, bx, 11.75, clereZ + side * 0.14, 0, 0, 0, 0.3);
    }

    // 6 Stepped Side Aisle Buttresses (base, shaft, weathered setback cap, upper stage + documented pinnacle)
    // + Clean Clerestory Pilaster Buttresses with sloped caps (no extra clerestory pinnacles)
    for (let i = 0; i <= aisleBayCount; i++) {
      const px = aisleStartX + i * aisleBayW;
      pushBox(carvedParts, 0.78, 0.58, 0.88, px, plinthY + 0.29, outerFaceZ + side * 0.22, 0, 0, 0, 0.24);
      pushBox(sandstoneParts, 0.66, 2.95, 0.78, px, plinthY + 2.06, outerFaceZ + side * 0.18, 0, 0, 0, 0.24);
      pushBox(carvedParts, 0.7, 0.18, 0.82, px, plinthY + 3.62, outerFaceZ + side * 0.18, 0, 0, 0, 0.26);
      pushBox(sandstoneParts, 0.48, 2.48, 0.56, px, 5.26, outerFaceZ + side * 0.08, 0, 0, 0, 0.24);
      pushBox(carvedParts, 0.52, 0.14, 0.6, px, 6.5, outerFaceZ + side * 0.07, 0, 0, 0, 0.26);
      pushPinnacle(px, 6.55, outerFaceZ + side * 0.05, 0.36, 1.0, 1.08);
      if (i > 0 && i < aisleBayCount) {
        pushBox(carvedParts, 0.52, 0.4, 0.4, px, aisleTopY + 0.18, clereZ + side * 0.24, 0, 0, 0, 0.24);
        pushBox(sandstoneParts, 0.42, 4.45, 0.32, px, aisleTopY + 2.6, clereZ + side * 0.22, 0, 0, 0, 0.24);
        pushBox(carvedParts, 0.46, 0.24, 0.36, px, gableEaveY - 0.32, clereZ + side * 0.22, side * 0.28, 0, 0, 0.26);
      }
    }

    // Sloped Crimson Side Aisle Lean-To Roof + Eaves Fascia (tucked cleanly into West Transept wall)
    const aisleRoofW = halfAisleZ + 0.18 - halfNaveZ;
    const aisleSlopeLen = Math.hypot(aisleRoofW, aisleTopY - aisleEaveY);
    const aisleAngle = Math.atan2(aisleTopY - aisleEaveY, aisleRoofW);
    const aisleRoofLenX = crossingStartX + 0.35 - 0.55;
    const leanSlab = normalizeAndTransformPart(
      boxProto,
      0.55 + aisleRoofLenX * 0.5,
      (aisleEaveY + aisleTopY) * 0.5,
      side * (halfNaveZ + aisleRoofW * 0.5),
      side * aisleAngle,
      0,
      0,
      aisleRoofLenX,
      0.22,
      aisleSlopeLen + 0.12,
    );
    const lPos = leanSlab.getAttribute('position');
    const lUv = leanSlab.getAttribute('uv');
    if (lPos && lUv) {
      for (let k = 0; k < lPos.count; k++) lUv.setXY(k, lPos.getZ(k) * 0.28, lPos.getX(k) * 0.28);
      lUv.needsUpdate = true;
    }
    crimsonParts.push(leanSlab);
    pushBox(crimsonParts, aisleRoofLenX, 0.18, 0.16, 0.55 + aisleRoofLenX * 0.5, aisleEaveY - 0.04, outerFaceZ + side * 0.2, 0, 0, 0, 0.28);
  }
  sideAisleWallGeo.dispose();
  clerestoryWallGeo.dispose();

  // Main Steep Crimson Nave Roof (stops cleanly at crossingStartX so slopes never protrude inside Crossing vault)
  const naveRoofLen = crossingStartX + 0.05 - 0.4;
  for (const part of createSlopedRoofSlabParts(naveRoofLen, halfNaveZ + 0.28, gableEaveY, roofRidgeY, 0.26, boxProto)) {
    part.translate(0.4 + naveRoofLen * 0.5, 0, 0);
    crimsonParts.push(part);
  }

  // =========================================================================
  // 5. NORTH & SOUTH TRANSEPTS (GABLES, OCULI, LANCETS & CRIMSON ROOFS)
  // =========================================================================
  const northEndZ = -12.02;
  const southEndZ = 13.15;
  const transeptGableOpenings: GothicOpeningSpec[] = [
    // 4 low pointed arches
    { kind: 'pointed', cx: -3.15, y0: 0.75, w: 0.82, springY: 2.35, apexY: 3.1 },
    { kind: 'pointed', cx: -1.05, y0: 0.75, w: 0.82, springY: 2.35, apexY: 3.1 },
    { kind: 'pointed', cx: 1.05, y0: 0.75, w: 0.82, springY: 2.35, apexY: 3.1 },
    { kind: 'pointed', cx: 3.15, y0: 0.75, w: 0.82, springY: 2.35, apexY: 3.1 },
    // Lower-mid circular rose oculus
    { kind: 'circle', cx: 0, y0: 5.45, w: 2.1, radius: 1.05 },
    // Tripartite graduated lancets
    { kind: 'pointed', cx: 0, y0: 7.9, w: 1.48, springY: 12.1, apexY: 13.8 },
    { kind: 'pointed', cx: -1.78, y0: 7.9, w: 1.05, springY: 11.1, apexY: 12.5 },
    { kind: 'pointed', cx: 1.78, y0: 7.9, w: 1.05, springY: 11.1, apexY: 12.5 },
    // 4 upper gable louvers
    { kind: 'pointed', cx: -1.8, y0: 14.8, w: 0.56, springY: 15.85, apexY: 16.45 },
    { kind: 'pointed', cx: -0.6, y0: 14.8, w: 0.56, springY: 15.85, apexY: 16.45 },
    { kind: 'pointed', cx: 0.6, y0: 14.8, w: 0.56, springY: 15.85, apexY: 16.45 },
    { kind: 'pointed', cx: 1.8, y0: 14.8, w: 0.56, springY: 15.85, apexY: 16.45 },
  ];
  const transeptGableGeo = createPiercedGothicWallGeometry(
    crossingSpanX,
    gableEaveY - plinthY,
    roofRidgeY - plinthY,
    0.78,
    transeptGableOpenings,
    0.22,
  );
  const transeptSlopeLen = Math.hypot(crossingSpanX * 0.5, roofRidgeY - gableEaveY);
  const transeptAngle = Math.atan2(roofRidgeY - gableEaveY, crossingSpanX * 0.5);

  for (const [label, endZ, side] of [
    ['N', northEndZ, -1],
    ['S', southEndZ, 1],
  ] as const) {
    const trGrp = new THREE.Group();
    trGrp.name = `st_patricks_cathedral_transept_${label}`;
    localRoot.add(trGrp);

    const wallZ = endZ - side * 0.39;
    const tRotY = side < 0 ? Math.PI : 0;
    const gableMesh = makeMesh(trackGeo(transeptGableGeo.clone()), materials.cathedralGoldenSandstone, `st_patricks_transept_gable_${label}`, castShadows);
    gableMesh.position.set(crossingCenterX, plinthY, wallZ);
    gableMesh.rotation.y = tRotY;
    trGrp.add(gableMesh);

    // Lower 4 pointed arcade windows (`y0 = 1.11..3.46`, real pierced reveals, hoods & continuous sill)
    for (const ax of [-3.15, -1.05, 1.05, 3.15]) {
      pushStainedLancet('transeptLancet', 0.8, 2.34, 0.1, crossingCenterX + ax, 0.75 + plinthY, wallZ, tRotY, 0.68);
      pushPointedHood(0.82, 2.35, 0.18, crossingCenterX + ax, 0.75 + plinthY, endZ - side * 0.02, tRotY, 0.68, 0.14);
    }
    pushBox(carvedParts, 7.6, 0.18, 0.28, crossingCenterX, 0.72 + plinthY, endZ + side * 0.04, 0, 0, 0, 0.26);

    // 12-petal Gothic rose-window bar tracery & moulded outer hood collar over recessed stained glass
    const roseDisc = createStainedGlassRoseGeometry(1.02, 0.08, 'rose12');
    glassParts.push(normalizeAndTransformPart(roseDisc, crossingCenterX, 5.45 + plinthY, wallZ, 0, tRotY, 0));
    roseDisc.dispose();
    const transeptRoseTraceryGeo = createGothicRoseTraceryGeometry(1.05, 0.22, 12, 0.34);
    carvedParts.push(
      normalizeAndTransformPart(
        transeptRoseTraceryGeo,
        crossingCenterX,
        5.45 + plinthY,
        endZ + side * 0.01,
        0,
        tRotY,
        0,
      ),
    );
    transeptRoseTraceryGeo.dispose();
    const roseOuterHood = new THREE.TorusGeometry(1.13, 0.09, 8, 32);
    carvedParts.push(normalizeAndTransformPart(roseOuterHood, crossingCenterX, 5.45 + plinthY, endZ + side * 0.06));
    roseOuterHood.dispose();

    // Tripartite graduated Transept Lancets (`y0 = 8.26`, individual panels, mullions/transoms, hoods & sill course)
    for (const [lx, lw, lh, lSpr, tiers] of [
      [0, 1.48, 5.9, 0.71, 4],
      [-1.78, 1.05, 4.6, 0.7, 3],
      [1.78, 1.05, 4.6, 0.7, 3],
    ] as const) {
      pushStainedLancet('transeptLancet', lw - 0.02, lh - 0.04, 0.1, crossingCenterX + lx, 7.9 + plinthY, wallZ, tRotY, lSpr);
      pushPointedHood(lw, lh, 0.2, crossingCenterX + lx, 7.9 + plinthY, endZ - side * 0.02, tRotY, lSpr, 0.18);
      const mulH = lh * lSpr + 0.12;
      pushBox(carvedParts, 0.075, mulH, 0.12, crossingCenterX + lx, 7.9 + plinthY + mulH * 0.5, wallZ + side * 0.18, 0, 0, 0, 0.3);
      for (let t = 1; t < tiers; t++) {
        pushBox(carvedParts, lw, 0.075, 0.12, crossingCenterX + lx, 7.9 + plinthY + (t / tiers) * (lh * lSpr), wallZ + side * 0.18, 0, 0, 0, 0.3);
      }
    }
    pushBox(carvedParts, 5.4, 0.2, 0.28, crossingCenterX, 7.82 + plinthY, endZ + side * 0.04, 0, 0, 0, 0.26);

    // Transept horizontal eave stringcourse (`14.42m`) + 4 Upper Gable Arched Louvers with angled 3D slats & hoods
    pushBox(carvedParts, crossingSpanX - 0.4, 0.22, 0.28, crossingCenterX, gableEaveY - 0.03, endZ + side * 0.04, 0, 0, 0, 0.26);
    pushBox(carvedParts, 4.5, 0.16, 0.24, crossingCenterX, 14.74 + plinthY, endZ + side * 0.04, 0, 0, 0, 0.26);
    for (const gx of [-1.8, -0.6, 0.6, 1.8]) {
      pushPointedPanel(shadowParts, 0.56, 1.65, 0.1, crossingCenterX + gx, 14.8 + plinthY, wallZ - side * 0.08, tRotY, 0.64, 0.35);
      pushPointedPanel(louverParts, 0.54, 1.6, 0.08, crossingCenterX + gx, 14.8 + plinthY, wallZ + side * 0.06, tRotY, 0.64, 0.55);
      for (let b = 0; b < 4; b++) {
        pushBox(louverParts, 0.48, 0.036, 0.12, crossingCenterX + gx, 14.96 + plinthY + b * 0.25, endZ - side * 0.16, side * 0.35, 0, 0, 0.5);
      }
      pushPointedHood(0.56, 1.65, 0.16, crossingCenterX + gx, 14.8 + plinthY, endZ - side * 0.02, tRotY, 0.64, 0.13);
    }

    // Stepped Transept corner buttresses (base plinth, lower & upper shafts, sloped weatherings & corner pinnacles)
    for (const cx of [crossingStartX + 0.25, crossingEndX - 0.25]) {
      pushBox(carvedParts, 0.84, 0.58, 0.96, cx, plinthY + 0.29, endZ + side * 0.2, 0, 0, 0, 0.24);
      pushBox(sandstoneParts, 0.72, 5.7, 0.86, cx, 3.74, endZ + side * 0.16, 0, 0, 0, 0.24);
      pushBox(carvedParts, 0.76, 0.22, 0.9, cx, 6.62, endZ + side * 0.16, 0, 0, 0, 0.26);
      pushBox(sandstoneParts, 0.56, 7.75, 0.64, cx, 10.55, endZ + side * 0.08, 0, 0, 0, 0.24);
      pushBox(carvedParts, 0.6, 0.18, 0.68, cx, gableEaveY - 0.04, endZ + side * 0.07, 0, 0, 0, 0.26);
      pushPinnacle(cx, gableEaveY, endZ + side * 0.06, 0.42, 1.15, 1.25);
    }
    for (const rSide of [-1, 1]) {
      pushBox(
        carvedParts,
        transeptSlopeLen + 0.25,
        0.28,
        0.88,
        crossingCenterX + rSide * crossingSpanX * 0.25,
        (gableEaveY + roofRidgeY) * 0.5 + 0.12,
        wallZ,
        0,
        0,
        -rSide * transeptAngle,
        0.24,
      );
    }
    pushCross(carvedParts, crossingCenterX, roofRidgeY + 0.1, wallZ, 1.55, 0.9, 0.2, false);

    // Pierced Transept Side Return Walls connecting outer aisle (halfAisleZ) to transept gable (endZ)
    // Built with real pierced pointed lancet openings instead of solid walls + overlay panels
    const wingLenZ = Math.abs(endZ) - halfAisleZ;
    const wingMidZ = side * (halfAisleZ + wingLenZ * 0.5);
    const wingReturnWallGeo = createPiercedGothicWallGeometry(
      wingLenZ + 0.4,
      gableEaveY - plinthY,
      null,
      0.64,
      [{ kind: 'pointed', cx: 0, y0: 8.85 - plinthY, w: 1.24, springY: 11.95 - plinthY, apexY: 13.6 - plinthY }],
      0.22,
    );
    for (const wx of [crossingStartX + 0.32, crossingEndX - 0.32]) {
      const wingRotY = wx < crossingCenterX ? -Math.PI / 2 : Math.PI / 2;
      const wingOutX = wx < crossingCenterX ? -0.32 : 0.32;
      sandstoneParts.push(normalizeAndTransformPart(wingReturnWallGeo, wx, plinthY, wingMidZ, 0, wingRotY, 0));
      pushBox(carvedParts, 0.36, 0.28, wingLenZ + 0.3, wx + wingOutX * 0.2, gableEaveY - 0.06, wingMidZ, 0, 0, 0, 0.24);
      pushBox(carvedParts, 0.26, 0.18, 1.48, wx + wingOutX * 0.72, 8.8, wingMidZ, 0, 0, 0, 0.26);
      pushStainedLancet('transeptLancet', 1.22, 4.72, 0.1, wx, 8.85, wingMidZ, wingRotY, 0.65);
      pushPointedHood(1.24, 4.75, 0.18, wx + wingOutX * 0.92, 8.85, wingMidZ, wingRotY, 0.65, 0.18);
      pushBox(carvedParts, 0.12, 3.1, 0.075, wx + wingOutX * 0.45, 10.4, wingMidZ, 0, 0, 0, 0.3);
    }
    wingReturnWallGeo.dispose();

    // Seal upper crossing bay side walls between nave/choir walls and outer aisles (closes hollow roof junction gaps)
    const westCrossGapSpan = halfAisleZ - halfNaveZ + 0.45;
    const westCrossGapMidZ = side * (halfNaveZ - 0.1 + westCrossGapSpan * 0.5);
    const westCrossGapMinY = 6.2;
    pushBox(
      sandstoneParts,
      0.66,
      gableEaveY - westCrossGapMinY,
      westCrossGapSpan,
      crossingStartX + 0.32,
      (gableEaveY + westCrossGapMinY) * 0.5,
      westCrossGapMidZ,
      0,
      0,
      0,
      0.22,
    );
    pushBox(carvedParts, 0.36, 0.28, westCrossGapSpan, crossingStartX + 0.32, gableEaveY - 0.06, westCrossGapMidZ, 0, 0, 0, 0.24);

    const eastCrossGapSpan = halfAisleZ - 3.95 + 0.35;
    const eastCrossGapMidZ = side * (3.95 + eastCrossGapSpan * 0.5);
    const eastCrossGapMinY = plinthY;
    pushBox(
      sandstoneParts,
      0.66,
      gableEaveY - eastCrossGapMinY,
      eastCrossGapSpan,
      crossingEndX - 0.32,
      (gableEaveY + eastCrossGapMinY) * 0.5,
      eastCrossGapMidZ,
      0,
      0,
      0,
      0.22,
    );
    pushBox(carvedParts, 0.36, 0.28, eastCrossGapSpan, crossingEndX - 0.32, gableEaveY - 0.06, eastCrossGapMidZ, 0, 0, 0, 0.24);
  }
  transeptGableGeo.dispose();

  // Pitched Crimson Transept Wing Roofs (North & South wings outside central crossing) + Cross-Gable Crossing Wedges
  for (const [zStart, zEnd] of [
    [northEndZ - 0.18, -halfNaveZ - 0.22],
    [halfNaveZ + 0.22, southEndZ + 0.18],
  ] as const) {
    const wingLenZ = zEnd - zStart;
    const wingMidZ = (zStart + zEnd) * 0.5;
    for (const part of createSlopedRoofSlabParts(wingLenZ, crossingSpanX * 0.5 + 0.28, gableEaveY, roofRidgeY, 0.26, boxProto)) {
      part.rotateY(Math.PI / 2);
      part.translate(crossingCenterX, 0, wingMidZ);
      crimsonParts.push(part);
    }
  }
  const pushCrossRoofWedge = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    thick: number = 0.22,
  ) => {
    const ux = p1[0] - p0[0];
    const uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0];
    const vz = p2[2] - p0[2];
    const ny = uz * vx - ux * vz;
    const [a, b, c] = ny >= 0 ? [p0, p1, p2] : [p0, p2, p1];
    const verts: number[] = [];
    const uvs: number[] = [];
    const emitTri = (q0: [number, number, number], q1: [number, number, number], q2: [number, number, number]) => {
      verts.push(...q0, ...q1, ...q2);
      uvs.push(q0[2] * 0.28, q0[0] * 0.28, q1[2] * 0.28, q1[0] * 0.28, q2[2] * 0.28, q2[0] * 0.28);
    };
    const at: [number, number, number] = [a[0], a[1] + thick, a[2]];
    const bt: [number, number, number] = [b[0], b[1] + thick, b[2]];
    const ct: [number, number, number] = [c[0], c[1] + thick, c[2]];
    emitTri(at, bt, ct);
    emitTri(a, c, b);
    for (const [e0, e1, e0t, e1t] of [
      [a, b, at, bt],
      [b, c, bt, ct],
      [c, a, ct, at],
    ] as const) {
      emitTri(e0, e1, e1t);
      emitTri(e0, e1t, e0t);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    crimsonParts.push(g);
  };
  const crossApex: [number, number, number] = [crossingCenterX, roofRidgeY, 0];
  const rW: [number, number, number] = [crossingStartX, roofRidgeY, 0];
  const rE: [number, number, number] = [crossingEndX, roofRidgeY, 0];
  const rN: [number, number, number] = [crossingCenterX, roofRidgeY, -halfNaveZ - 0.22];
  const rS: [number, number, number] = [crossingCenterX, roofRidgeY, halfNaveZ + 0.22];
  const vNW: [number, number, number] = [crossingStartX - 0.28, gableEaveY, -halfNaveZ - 0.28];
  const vSW: [number, number, number] = [crossingStartX - 0.28, gableEaveY, halfNaveZ + 0.28];
  const vNE: [number, number, number] = [crossingEndX + 0.28, gableEaveY, -halfNaveZ - 0.28];
  const vSE: [number, number, number] = [crossingEndX + 0.28, gableEaveY, halfNaveZ + 0.28];
  for (const [p1, p2] of [
    [rW, vNW],
    [rN, vNW],
    [rW, vSW],
    [rS, vSW],
    [rE, vNE],
    [rN, vNE],
    [rE, vSE],
    [rS, vSE],
  ] as const) {
    pushCrossRoofWedge(crossApex, p1, p2);
  }
  pushBox(crimsonParts, crossingSpanX + 0.1, 0.26, 0.34, crossingCenterX, roofRidgeY + 0.08, 0, 0, 0, 0, 0.28);
  pushBox(crimsonParts, 0.34, 0.26, halfNaveZ * 2 + 0.56, crossingCenterX, roofRidgeY + 0.08, 0, 0, 0, 0, 0.28);

  // =========================================================================
  // 6. OPEN WHITE FILIGREE CROSSING BELLCOTE & SLENDER FLARED FLÈCHE (~31.0m)
  // =========================================================================
  const flecheGrp = new THREE.Group();
  flecheGrp.name = 'st_patricks_cathedral_crossing_fleche';
  flecheGrp.position.set(crossingCenterX, 0, 0);
  localRoot.add(flecheGrp);

  const curbBaseY = 18.8;
  const lanternBaseY = 21.42;
  const lanternTopY = 23.6;
  const lanternW = 2.08;
  const curbW = 2.18;

  // Tight crimson roof-ridge saddle curb emerging cleanly above crossing ridge (20.65m) without dipping near interior vaults (< 17.5m)
  const curbMesh = makeMesh(
    trackGeo(createBoxGeometryWorldUV(curbW, lanternBaseY - curbBaseY, curbW, 0.28)),
    materials.cathedralCrimsonRoof,
    'st_patricks_cathedral_bellcote_curb',
    castShadows,
  );
  curbMesh.position.set(0, (curbBaseY + lanternBaseY) * 0.5, 0);
  flecheGrp.add(curbMesh);

  // Compact open white filigree 2-bay Gothic bellcote cage
  const bellcoteWhiteParts: THREE.BufferGeometry[] = [];
  pushBox(bellcoteWhiteParts, lanternW + 0.14, 0.14, lanternW + 0.14, 0, lanternBaseY + 0.05, 0, 0, 0, 0, 0.3);
  pushBox(bellcoteWhiteParts, lanternW + 0.16, 0.16, lanternW + 0.16, 0, lanternTopY - 0.08, 0, 0, 0, 0, 0.3);

  const cornerOff = lanternW * 0.46; // 0.9568m
  for (const lx of [-cornerOff, cornerOff]) {
    for (const lz of [-cornerOff, cornerOff]) {
      pushBox(
        bellcoteWhiteParts,
        0.15,
        lanternTopY - lanternBaseY,
        0.15,
        lx,
        (lanternBaseY + lanternTopY) * 0.5,
        lz,
        0,
        0,
        0,
        0.35,
      );
    }
  }

  const bellcoteArcGeo = createPiercedGothicWallGeometry(
    lanternW - 0.2, // 1.88m clear between corner posts
    lanternTopY - lanternBaseY - 0.24, // 1.94m
    null,
    0.11,
    [
      { kind: 'pointed', cx: -0.43, y0: 0.02, w: 0.68, springY: 1.24, apexY: 1.7 },
      { kind: 'pointed', cx: 0.43, y0: 0.02, w: 0.68, springY: 1.24, apexY: 1.7 },
    ],
    0.35,
  );
  for (const [fx, fz, fry] of [
    [-cornerOff, 0, -Math.PI / 2],
    [cornerOff, 0, Math.PI / 2],
    [0, -cornerOff, Math.PI],
    [0, cornerOff, 0],
  ]) {
    bellcoteWhiteParts.push(normalizeAndTransformPart(bellcoteArcGeo, fx, lanternBaseY + 0.12, fz, 0, fry, 0));
  }
  bellcoteArcGeo.dispose();

  const mergedBellcoteCage = mergeNormalizedParts(bellcoteWhiteParts, trackGeo);
  if (mergedBellcoteCage) {
    flecheGrp.add(makeMesh(mergedBellcoteCage, materials.cathedralVaultCream, 'st_patricks_cathedral_bellcote_cage', castShadows));
  }

  // Sanctuary bell suspended inside the open filigree cage
  const bellMesh = makeMesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.3, 0.48, 12)),
    materials.agedBrass,
    'st_patricks_crossing_bell',
    false,
  );
  bellMesh.position.set(0, lanternBaseY + 1.02, 0);
  flecheGrp.add(bellMesh);

  // Flared-eave crimson octagonal spire (~6.35m height, apex 29.95m — clearly subordinate to twin 38.55m western spires)
  const spireRings: Array<[number, number]> = [
    [0.0, 1.42],
    [0.34, 1.04],
    [0.72, 0.78],
    [6.35, 0.0],
  ];
  const spireVerts: number[] = [];
  const spireUvs: number[] = [];
  const segs = 8;
  const angOffset = Math.PI / 8;
  const pushSpireTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    u2: number,
    v2: number,
  ) => {
    spireVerts.push(...p0, ...p1, ...p2);
    spireUvs.push(u0, v0, u1, v1, u2, v2);
  };
  for (let i = 0; i < segs; i++) {
    const a0 = angOffset + (i / segs) * Math.PI * 2;
    const a1 = angOffset + ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    // Downward-facing soffit cap under flared eaves
    pushSpireTri(
      [0, 0, 0],
      [c0 * spireRings[0][1], 0, s0 * spireRings[0][1]],
      [c1 * spireRings[0][1], 0, s1 * spireRings[0][1]],
      0.5,
      0,
      i * 0.4,
      0.4,
      (i + 1) * 0.4,
      0.4,
    );
    for (let rIdx = 0; rIdx < spireRings.length - 1; rIdx++) {
      const [y0, rad0] = spireRings[rIdx];
      const [y1, rad1] = spireRings[rIdx + 1];
      const bl: [number, number, number] = [c0 * rad0, y0, s0 * rad0];
      const br: [number, number, number] = [c1 * rad0, y0, s1 * rad0];
      const tr: [number, number, number] = [c1 * rad1, y1, s1 * rad1];
      const tl: [number, number, number] = [c0 * rad1, y1, s0 * rad1];
      if (rad1 > 1e-4) {
        pushSpireTri(bl, tl, tr, 0, y0 * 0.36, 0, y1 * 0.36, rad1 * 0.4, y1 * 0.36);
        pushSpireTri(bl, tr, br, 0, y0 * 0.36, rad1 * 0.4, y1 * 0.36, rad0 * 0.4, y0 * 0.36);
      } else {
        pushSpireTri(bl, tl, br, 0, y0 * 0.36, rad0 * 0.2, y1 * 0.36, rad0 * 0.4, y0 * 0.36);
      }
    }
  }
  const flecheSpireGeo = trackGeo(new THREE.BufferGeometry());
  flecheSpireGeo.setAttribute('position', new THREE.Float32BufferAttribute(spireVerts, 3));
  flecheSpireGeo.setAttribute('uv', new THREE.Float32BufferAttribute(spireUvs, 2));
  flecheSpireGeo.computeVertexNormals();
  const flecheSpire = makeMesh(
    flecheSpireGeo,
    materials.cathedralCrimsonRoof,
    'st_patricks_cathedral_fleche_spire',
    castShadows,
  );
  flecheSpire.position.set(0, lanternTopY, 0);
  flecheGrp.add(flecheSpire);

  // Delicate metallic cross finial crowning the bellcote spire (apex ~31.03m)
  const finialParts: THREE.BufferGeometry[] = [];
  pushCross(finialParts, 0, lanternTopY + 6.25, 0, 1.18, 0.58, 0.05, true);
  pushBox(finialParts, 0.045, 0.72, 0.045, 0, lanternBaseY + 1.56, 0, 0, 0, 0, 0.4);
  const mergedFinial = mergeNormalizedParts(finialParts, trackGeo);
  if (mergedFinial) {
    flecheGrp.add(makeMesh(mergedFinial, materials.agedBrass, 'st_patricks_cathedral_bellcote_finial', false));
  }

  // =========================================================================
  // 7. EAST CHOIR / CHANCEL, POLYGONAL APSE & PIERCED SACRISTY AMBULATORY
  // =========================================================================
  const apseGrp = new THREE.Group();
  apseGrp.name = 'st_patricks_cathedral_apse';
  localRoot.add(apseGrp);

  // Upper Chancel & 3-faceted polygonal Apse pierced walls (x = crossingEndX .. 47.25, y = 6.0 .. 14.45)
  const choirEaveY = gableEaveY;
  const choirBaseY = 6.0;
  const choirPoly: LocalPoint2D[] = [
    { x: crossingEndX - 0.2, z: -4.15 },
    { x: 44.3, z: -4.15 },
    { x: 47.25, z: -2.05 },
    { x: 47.25, z: 2.05 },
    { x: 44.3, z: 4.15 },
    { x: crossingEndX - 0.2, z: 4.15 },
  ];

  // Tall pointed pierced Chancel/Apse lancet walls + mullions + sills + continuous eave cornice + stepped buttresses
  for (let i = 0; i < choirPoly.length - 1; i++) {
    const a = choirPoly[i];
    const bPt = choirPoly[i + 1];
    const dx = bPt.x - a.x;
    const dz = bPt.z - a.z;
    const segLen = Math.max(1e-4, Math.hypot(dx, dz));
    const nx = dz / segLen;
    const nz = -dx / segLen;
    const mx = (a.x + bPt.x) * 0.5;
    const mz = (a.z + bPt.z) * 0.5;
    const segRotY = Math.atan2(nx, nz);
    const piercedWall = createPiercedGothicWallGeometry(
      segLen + 0.16,
      choirEaveY - choirBaseY,
      null,
      0.44,
      [{ kind: 'pointed', cx: 0, y0: 2.2, w: 1.26, springY: 5.45, apexY: 7.1 }],
      0.22,
    );
    sandstoneParts.push(normalizeAndTransformPart(piercedWall, mx - nx * 0.22, choirBaseY, mz - nz * 0.22, 0, segRotY, 0));
    piercedWall.dispose();
    pushStainedLancet('apseLancet', 1.24, 4.92, 0.08, mx - nx * 0.16, 8.2, mz - nz * 0.16, segRotY, 0.66);
    pushPointedHood(1.26, 4.95, 0.18, mx + nx * 0.04, 8.2, mz + nz * 0.04, segRotY, 0.66, 0.18);
    // Slender stone mullion, horizontal transom, window sill & upper Chancel eave cornice per facet
    pushBox(carvedParts, 0.075, 3.35, 0.12, mx - nx * 0.04, 9.88, mz - nz * 0.04, 0, segRotY, 0, 0.3);
    pushBox(carvedParts, 1.24, 0.075, 0.12, mx - nx * 0.04, 10.2, mz - nz * 0.04, 0, segRotY, 0, 0.3);
    pushBox(carvedParts, 1.54, 0.16, 0.24, mx + nx * 0.02, 8.12, mz + nz * 0.02, 0, segRotY, 0, 0.26);
    pushBox(carvedParts, segLen + 0.24, 0.28, 0.36, mx + nx * 0.02, choirEaveY - 0.12, mz + nz * 0.02, 0, segRotY, 0, 0.24);
  }
  // Stepped Chancel & Apse vertex buttresses with plinths & weathered setback caps (no extra pinnacles)
  for (const pt of choirPoly) {
    pushBox(carvedParts, 0.54, 0.5, 0.54, pt.x, choirBaseY + 0.25, pt.z, 0, 0, 0, 0.24);
    pushBox(sandstoneParts, 0.44, 4.2, 0.44, pt.x, choirBaseY + 2.6, pt.z, 0, 0, 0, 0.24);
    pushBox(carvedParts, 0.48, 0.18, 0.48, pt.x, choirBaseY + 4.78, pt.z, 0, 0, 0, 0.26);
    pushBox(sandstoneParts, 0.36, 3.25, 0.36, pt.x, choirBaseY + 6.48, pt.z, 0, 0, 0, 0.24);
    pushBox(carvedParts, 0.42, 0.22, 0.42, pt.x, choirEaveY - 0.24, pt.z, 0, 0, 0, 0.26);
  }

  // Crimson polygonal hipped Choir/Apse roof + eaves fascia + valley closure tying Crossing to Chancel eaves
  const choirRoofLen = 44.35 - (crossingEndX - 0.05);
  for (const part of createSlopedRoofSlabParts(choirRoofLen, 4.35, choirEaveY, roofRidgeY, 0.24, boxProto)) {
    part.translate(crossingEndX - 0.05 + choirRoofLen * 0.5, 0, 0);
    crimsonParts.push(part);
  }
  const apseApexPt: [number, number, number] = [44.3, roofRidgeY, 0];
  const apseEaveRing: Array<[number, number, number]> = [
    [44.3, choirEaveY, -4.35],
    [47.42, choirEaveY, -2.18],
    [47.42, choirEaveY, 2.18],
    [44.3, choirEaveY, 4.35],
  ];
  for (let i = 0; i < apseEaveRing.length - 1; i++) {
    pushCrossRoofWedge(apseApexPt, apseEaveRing[i], apseEaveRing[i + 1], 0.24);
    const eA = apseEaveRing[i];
    const eB = apseEaveRing[i + 1];
    const edx = eB[0] - eA[0];
    const edz = eB[2] - eA[2];
    pushBox(crimsonParts, 0.16, 0.2, Math.hypot(edx, edz) + 0.12, (eA[0] + eB[0]) * 0.5, choirEaveY - 0.02, (eA[2] + eB[2]) * 0.5, 0, Math.atan2(edx, edz), 0, 0.28);
  }
  for (const side of [-1, 1]) {
    pushBox(crimsonParts, choirRoofLen, 0.2, 0.16, crossingEndX - 0.05 + choirRoofLen * 0.5, choirEaveY - 0.02, side * 4.35, 0, 0, 0, 0.28);
    // Seal Chancel eave/Crossing roof shoulder at `x = crossingEndX - 0.25 .. 42.18`
    pushCrossRoofWedge(
      [crossingEndX, roofRidgeY, 0],
      [crossingEndX - 0.1, choirEaveY, side * 4.35],
      [crossingEndX + 0.3, choirEaveY, side * 3.73],
      0.22,
    );
  }
  pushCross(carvedParts, 44.3, roofRidgeY + 0.05, 0, 1.45, 0.8, 0.18, true);

  // Lower Single-Story Sacristy / Ambulatory U-Wrap (pierced masonry perimeter + Sanctuary inner closure + deck)
  const ambH = 5.95;
  const ambWallThick = 0.48;
  const ambPoly: LocalPoint2D[] = [
    { x: crossingEndX - 0.55, z: -6.75 },
    { x: 48.35, z: -6.58 },
    { x: 49.08, z: 7.12 },
    { x: crossingEndX - 0.55, z: 7.35 },
    { x: crossingEndX - 0.55, z: 3.95 },
    { x: 45.55, z: 3.95 },
    { x: 45.55, z: -3.95 },
    { x: crossingEndX - 0.55, z: -3.95 },
  ];

  // Solid masonry roof-closure deck across the U-shaped Sacristy/Ambulatory (keeps Sanctuary center open!)
  const ambDeckShape = new THREE.Shape();
  ambDeckShape.moveTo(ambPoly[0].x, -ambPoly[0].z);
  for (let i = 1; i < ambPoly.length; i++) ambDeckShape.lineTo(ambPoly[i].x, -ambPoly[i].z);
  ambDeckShape.closePath();
  const ambDeckGeo = trackGeo(new THREE.ExtrudeGeometry(ambDeckShape, { depth: 0.24, bevelEnabled: false }));
  ambDeckGeo.rotateX(-Math.PI / 2);
  ambDeckGeo.translate(0, ambH - 0.24, 0);
  apseGrp.add(makeMesh(ambDeckGeo, materials.cathedralGoldenSandstone, 'st_patricks_ambulatory_sacristy', castShadows));

  // Inner Sanctuary enclosing masonry walls (`P3->P4->P5->P6->P7->P0`) so Ambulatory U-wrap is enclosed inside
  // Note: `i === 4` (`P4 -> P5`, z = +3.95) is pierced with a 1.62m Gothic doorway at `x = 43.15` connecting Sacristy & Sanctuary
  for (let i = 3; i < ambPoly.length; i++) {
    const a = ambPoly[i];
    const bPt = ambPoly[(i + 1) % ambPoly.length];
    if (i === 3 || i === 7) continue; // Crossing Transept east return walls handled cleanly at x = crossingEndX - 0.32
    const dx = bPt.x - a.x;
    const dz = bPt.z - a.z;
    const sLen = Math.hypot(dx, dz);
    if (i === 4) {
      const mx = (a.x + bPt.x) * 0.5;
      const mz = (a.z + bPt.z) * 0.5;
      const passageLocalX = 43.15 - mx;
      const passageWall = createPiercedGothicWallGeometry(
        sLen + 0.3,
        ambH - plinthY,
        null,
        0.42,
        [{ kind: 'pointed', cx: passageLocalX, y0: 0.0, w: 1.62, springY: 2.15, apexY: 2.95 }],
        0.22,
      );
      sandstoneParts.push(normalizeAndTransformPart(passageWall, mx, plinthY, mz, 0, 0, 0));
      passageWall.dispose();
      const passageArch = createPointedArchMoldGeometry(1.6, 1.84, 2.15, 2.95, 0.46);
      carvedParts.push(normalizeAndTransformPart(passageArch, 43.15, plinthY, mz, 0, 0, 0));
      passageArch.dispose();
    } else {
      pushBox(
        sandstoneParts,
        sLen + 0.3,
        ambH - plinthY,
        0.42,
        (a.x + bPt.x) * 0.5,
        (ambH + plinthY) * 0.5,
        (a.z + bPt.z) * 0.5,
        0,
        Math.atan2(-dz, dx),
        0,
        0.22,
      );
    }
  }

  // Pierced Outer Sacristy/Ambulatory Walls aligned exactly along North (P0->P1), East (P1->P2), and South (P2->P3) edges
  const ambOuterSpecs: Array<{
    a: LocalPoint2D;
    b: LocalPoint2D;
    openings: Array<{ cx: number; y0: number; w: number; springY: number; apexY: number; isDoor?: boolean }>;
  }> = [
    {
      // North wall (P0 -> P1, len ~7.00m): 3 graduated tripartite lancets centered near x ~ 45.15
      a: ambPoly[0],
      b: ambPoly[1],
      openings: [
        { cx: -0.65, y0: 1.36, w: 0.64, springY: 3.02, apexY: 3.91 },
        { cx: 0.3, y0: 1.36, w: 0.76, springY: 3.48, apexY: 4.61 },
        { cx: 1.25, y0: 1.36, w: 0.64, springY: 3.02, apexY: 3.91 },
      ],
    },
    {
      // East wall (P1 -> P2, len ~13.72m): 3 tripartite lancets near midpoint + pointed Sacristy doorway at +4.65
      a: ambPoly[1],
      b: ambPoly[2],
      openings: [
        { cx: -0.95, y0: 1.36, w: 0.64, springY: 3.02, apexY: 3.91 },
        { cx: 0.0, y0: 1.36, w: 0.76, springY: 3.48, apexY: 4.61 },
        { cx: 0.95, y0: 1.36, w: 0.64, springY: 3.02, apexY: 3.91 },
        { cx: 4.65, y0: 0.02, w: 1.24, springY: 2.21, apexY: 3.25, isDoor: true },
      ],
    },
    {
      // South wall (P2 -> P3, len ~7.73m): 3 graduated tripartite lancets centered near x ~ 45.15
      a: ambPoly[2],
      b: ambPoly[3],
      openings: [
        { cx: -0.88, y0: 1.36, w: 0.64, springY: 3.02, apexY: 3.91 },
        { cx: 0.07, y0: 1.36, w: 0.76, springY: 3.48, apexY: 4.61 },
        { cx: 1.02, y0: 1.36, w: 0.64, springY: 3.02, apexY: 3.91 },
      ],
    },
  ];

  for (const spec of ambOuterSpecs) {
    const dx = spec.b.x - spec.a.x;
    const dz = spec.b.z - spec.a.z;
    const wLen = Math.hypot(dx, dz);
    const tx = dx / wLen;
    const tz = dz / wLen;
    const nx = dz / wLen;
    const nz = -dx / wLen;
    const rotY = Math.atan2(nx, nz);
    const mx = (spec.a.x + spec.b.x) * 0.5;
    const mz = (spec.a.z + spec.b.z) * 0.5;

    const wallGeo = createPiercedGothicWallGeometry(
      wLen + 0.14,
      ambH - plinthY,
      null,
      ambWallThick,
      spec.openings.map((o) => ({ kind: 'pointed', cx: -o.cx, y0: o.y0, w: o.w, springY: o.springY, apexY: o.apexY })),
      0.22,
    );
    sandstoneParts.push(
      normalizeAndTransformPart(wallGeo, mx - nx * (ambWallThick * 0.5), plinthY, mz - nz * (ambWallThick * 0.5), 0, rotY, 0),
    );
    wallGeo.dispose();

    // Projecting eave cornice & continuous window sill stringcourse along true wall edge
    pushBox(carvedParts, wLen + 0.18, 0.2, 0.26, mx + nx * 0.02, ambH - 0.1, mz + nz * 0.02, 0, rotY, 0, 0.24);
    pushBox(carvedParts, 2.9, 0.14, 0.22, mx + nx * 0.02 + tx * spec.openings[1].cx, 1.65, mz + nz * 0.02 + tz * spec.openings[1].cx, 0, rotY, 0, 0.26);

    for (const op of spec.openings) {
      const ox = mx + tx * op.cx;
      const oz = mz + tz * op.cx;
      const opH = op.apexY - op.y0;
      const springRatio = (op.springY - op.y0) / opH;
      if (op.isDoor) {
        // Open lower doorway for interactive double-leaf `stpat_portal_east_sacristy`; carved transom + pointed upper tympanum
        const tympBaseY = plinthY + op.springY;
        const tympH = op.apexY - op.springY - 0.02;
        pushPointedPanel(doorWoodParts, op.w - 0.06, tympH, 0.12, ox - nx * 0.22, tympBaseY, oz - nz * 0.22, rotY, 0.08, 0.42);
        pushBox(doorWoodParts, op.w - 0.04, 0.1, 0.14, ox - nx * 0.22, tympBaseY, oz - nz * 0.22, 0, rotY, 0, 0.4);
        pushPointedHood(op.w, opH, 0.18, ox + nx * 0.04, plinthY + op.y0, oz + nz * 0.04, rotY, springRatio, 0.18);
        // Stone doorway sill + 3 exterior stone steps descending to plaza
        pushBox(carvedParts, op.w + 0.2, 0.04, 0.52, ox - nx * 0.2, floorTopY - 0.015, oz - nz * 0.2, 0, rotY, 0, 0.26);
        for (let s = 0; s < 3; s++) {
          const stepTop = ((3 - s) / 3) * floorTopY;
          const distOut = 0.2 + s * 0.34;
          pushBox(carvedParts, op.w + 0.36, stepTop, 0.36, ox + nx * distOut, stepTop * 0.5, oz + nz * distOut, 0, rotY, 0, 0.26);
        }
      } else {
        // Recessed glazing (`-0.22m`) + slender stone mullion (`-0.08m`) + exterior pointed hood-moulding
        pushStainedLancet('transeptLancet', op.w - 0.02, opH - 0.02, 0.08, ox - nx * 0.22, plinthY + op.y0, oz - nz * 0.22, rotY, springRatio);
        pushBox(carvedParts, 0.06, opH * springRatio, 0.1, ox - nx * 0.08, plinthY + op.y0 + opH * springRatio * 0.5, oz - nz * 0.08, 0, rotY, 0, 0.3);
        pushPointedHood(op.w, opH, 0.16, ox + nx * 0.04, plinthY + op.y0, oz + nz * 0.04, rotY, springRatio, 0.14);
      }
    }
  }

  // Stepped NE/SE corner & mid-bay Sacristy buttresses with plinth bases & weathered caps
  for (const pt of ambPoly.slice(1, 3)) {
    pushBox(carvedParts, 0.68, 0.52, 0.68, pt.x, plinthY + 0.26, pt.z, 0, 0, 0, 0.24);
    pushBox(sandstoneParts, 0.56, ambH - plinthY - 0.72, 0.56, pt.x, plinthY + 0.52 + (ambH - plinthY - 0.72) * 0.5, pt.z, 0, 0, 0, 0.24);
    pushBox(carvedParts, 0.6, 0.2, 0.6, pt.x, ambH - 0.12, pt.z, 0, 0, 0, 0.26);
  }

  // Exact custom Crimson hipped roof matching skewed Sacristy/Ambulatory walls & tucking under Choir lancets
  const ambRoofBaseY = ambH - 0.06;
  const ambRoofTopY = 8.05;
  const b0: [number, number, number] = [crossingEndX - 0.02, ambRoofBaseY, -7.08];
  const b1: [number, number, number] = [48.68, ambRoofBaseY, -6.92];
  const b2: [number, number, number] = [49.42, ambRoofBaseY, 7.46];
  const b3: [number, number, number] = [crossingEndX - 0.02, ambRoofBaseY, 7.68];
  const t0: [number, number, number] = [crossingEndX - 0.02, ambRoofTopY, -4.02];
  const t1: [number, number, number] = [44.24, ambRoofTopY, -4.02];
  const t2: [number, number, number] = [47.12, ambRoofTopY, -1.98];
  const t3: [number, number, number] = [47.12, ambRoofTopY, 1.98];
  const t4: [number, number, number] = [44.24, ambRoofTopY, 4.02];
  const t5: [number, number, number] = [crossingEndX - 0.02, ambRoofTopY, 4.02];
  const roofVerts: number[] = [];
  const roofUvs: number[] = [];
  const pushTri = (pA: [number, number, number], pB: [number, number, number], pC: [number, number, number]) => {
    roofVerts.push(...pA, ...pB, ...pC);
    roofUvs.push(
      pA[0] * 0.28 + pA[2] * 0.28,
      pA[1] * 0.36,
      pB[0] * 0.28 + pB[2] * 0.28,
      pB[1] * 0.36,
      pC[0] * 0.28 + pC[2] * 0.28,
      pC[1] * 0.36,
    );
  };
  // Top sloped panels (North, NE hip, East, SE hip, South; open interior Sanctuary underside)
  pushTri(b1, b0, t0);
  pushTri(b1, t0, t1);
  pushTri(b1, t1, t2);
  pushTri(b2, b1, t2);
  pushTri(b2, t2, t3);
  pushTri(b2, t3, t4);
  pushTri(b3, b2, t4);
  pushTri(b3, t4, t5);
  const ambRoofGeo = new THREE.BufferGeometry();
  ambRoofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofVerts, 3));
  ambRoofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roofUvs, 2));
  ambRoofGeo.computeVertexNormals();
  crimsonParts.push(ambRoofGeo);
  // Crimson eaves fascia trim around ambulatory roof perimeter
  for (const [pStart, pEnd] of [
    [b0, b1],
    [b1, b2],
    [b2, b3],
  ] as const) {
    const fdx = pEnd[0] - pStart[0];
    const fdz = pEnd[2] - pStart[2];
    const fLen = Math.hypot(fdx, fdz);
    const fRotY = Math.atan2(fdx, fdz);
    pushBox(crimsonParts, 0.16, 0.18, fLen + 0.14, (pStart[0] + pEnd[0]) * 0.5, ambRoofBaseY - 0.02, (pStart[2] + pEnd[2]) * 0.5, 0, fRotY, 0, 0.28);
  }

  // =========================================================================
  // 8. FLUSH MERGED CATHEDRAL ARCHITECTURAL BATCHES
  // =========================================================================
  const flushBatch = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string, cast: boolean) => {
    const merged = mergeNormalizedParts(parts, trackGeo);
    if (merged) localRoot.add(makeMesh(merged, mat, name, cast));
  };
  flushBatch(sandstoneParts, materials.cathedralGoldenSandstone, 'st_patricks_cathedral_merged_sandstone', castShadows);
  flushBatch(carvedParts, materials.cathedralCarvedSandstone, 'st_patricks_cathedral_merged_carved', castShadows);
  flushBatch(crimsonParts, materials.cathedralCrimsonRoof, 'st_patricks_cathedral_merged_crimson', castShadows);
  flushBatch(glassParts, materials.cathedralExteriorGlass, 'st_patricks_cathedral_merged_glass', false);
  flushBatch(louverParts, materials.gothicTimberLouver, 'st_patricks_cathedral_merged_louver', false);
  flushBatch(doorWoodParts, materials.cathedralDarkTeak, 'st_patricks_cathedral_merged_doors', false);
  flushBatch(whiteParts, materials.cathedralVaultCream, 'st_patricks_cathedral_merged_white_filigree', castShadows);
  flushBatch(ironParts, materials.wroughtIron, 'st_patricks_cathedral_merged_iron', false);
  flushBatch(shadowParts, materials.archInteriorShadow, 'st_patricks_cathedral_merged_shadow', false);

  // =========================================================================
  // 8b. GROUND-MOUNTED ARCHITECTURAL UPLIGHT PROJECTOR FIXTURES
  // =========================================================================
  const uplightCoords: Array<[number, number, number]> = [
    [-2.4, -5.2, 0.32],
    [-2.4, 5.2, -0.32],
    [-2.2, -2.6, 0.12],
    [-2.2, 2.6, -0.12],
    [16.0, -9.8, 0],
    [16.0, 9.8, Math.PI],
    [36.5, -13.4, 0],
    [36.5, 13.4, Math.PI],
    [51.4, -3.2, Math.PI * 0.55],
    [51.4, 3.2, Math.PI * 0.45],
  ];
  const uHousingParts: THREE.BufferGeometry[] = [];
  const uLensParts: THREE.BufferGeometry[] = [];
  for (const [ux, uz, uYaw] of uplightCoords) {
    const baseG = createBoxGeometryWorldUV(0.32, 0.16, 0.28, 0.4);
    uHousingParts.push(normalizeAndTransformPart(baseG, ux, 0.16, uz, 0, uYaw, 0));
    baseG.dispose();
    const cowlG = createBoxGeometryWorldUV(0.28, 0.22, 0.34, 0.4);
    uHousingParts.push(normalizeAndTransformPart(cowlG, ux, 0.32, uz, -0.58, uYaw, 0));
    cowlG.dispose();
    const lensG = createBoxGeometryWorldUV(0.24, 0.05, 0.28, 0.4);
    uLensParts.push(normalizeAndTransformPart(lensG, ux, 0.4, uz, -0.58, uYaw, 0));
    lensG.dispose();
  }
  const mergedUplightHousing = mergeNormalizedParts(uHousingParts, trackGeo);
  if (mergedUplightHousing) {
    localRoot.add(makeMesh(mergedUplightHousing, materials.wroughtIron, 'st_patricks_cathedral_uplight_housings', false));
  }
  const mergedUplightLens = mergeNormalizedParts(uLensParts, trackGeo);
  if (mergedUplightLens) {
    localRoot.add(makeMesh(mergedUplightLens, materials.marketLanternGlow, 'st_patricks_cathedral_uplight_lenses', false));
  }

  boxProto.dispose();

  // =========================================================================
  // 9. WALKABLE CATHEDRAL INTERIOR (NAVE, VAULTS, REREDOS, HIGH ALTAR)
  // =========================================================================
  const cosCatYaw = Math.cos(yaw);
  const sinCatYaw = Math.sin(yaw);
  const catToWorld = (lx: number, ly: number, lz: number) => ({
    x: westMidX + lx * cosCatYaw + lz * sinCatYaw,
    y: ly,
    z: westMidZ - lx * sinCatYaw + lz * cosCatYaw,
  });

  const interiorBuilt = buildStPatricksCathedralInterior({
    group,
    localRoot,
    clean,
    materials,
    trackGeo,
    castShadows,
    toWorld: catToWorld,
  });

  const portalBuilt = buildStPatricksPortalDoorsAndLamps({
    heritageMats: materials,
    floorTopY,
    aisleStartX,
    aisleBayW,
    aisleBayCount,
    halfAisleZ,
    toWorld: catToWorld,
    castShadows,
  });
  localRoot.add(portalBuilt.group);
  geometries.push(...portalBuilt.geometries);

  const belfryBuilt = buildStPatricksBelfryAndBells({
    heritageMats: materials,
    floorTopY,
    towerW,
    towerCenterZ,
    toWorld: catToWorld,
    castShadows,
  });
  localRoot.add(belfryBuilt.group);
  geometries.push(...belfryBuilt.geometries);

  portalBuilt.rig.interior = interiorBuilt.interiorRig;
  portalBuilt.rig.belfry = belfryBuilt.rig;
  const origUpdate = portalBuilt.rig.update;
  portalBuilt.rig.update = (nightFactor: number, elapsedSeconds: number = 0, dt: number = 0.016) => {
    origUpdate(nightFactor, elapsedSeconds, dt);
    interiorBuilt.interiorRig.update(nightFactor, elapsedSeconds);
    belfryBuilt.rig.update(dt);
  };

  return {
    group,
    geometries,
    extraMaterials: [...portalBuilt.materials, ...interiorBuilt.extraMaterials, ...belfryBuilt.materials],
    cathedralInteractiveRig: portalBuilt.rig,
  };
}

/**
 * Generates curated world-space NightLightAnchors for St. Patrick's Cathedral,
 * Monument to Christ the King, and the surrounding courtyard paths/shrines.
 */
export function buildStPatricksNightLightAnchors(
  cathedral: ProcessedBuilding | undefined,
  monument: ProcessedBuilding | undefined,
  compound: ProcessedLandUse | undefined,
): NightLightAnchor[] {
  const anchors: NightLightAnchor[] = [];

  if (cathedral && cathedral.footprintLocal.length >= 3) {
    const clean = cleanOpenRing(cathedral.footprintLocal);
    const monumentTarget = monument?.centroidLocal ?? { x: 487.38, z: 67.23 };
    const resolvedFrame = resolveCathedralWestAxisFrame(clean, monumentTarget);
    if (resolvedFrame) {
      const { westMidX, westMidZ, yaw } = resolvedFrame;
      const yAxis = new THREE.Vector3(0, 1, 0);
      const toWorld = (lx: number, ly: number, lz: number) => {
        const v = new THREE.Vector3(lx, ly, lz).applyAxisAngle(yAxis, yaw);
        return { x: westMidX + v.x, y: v.y, z: westMidZ + v.z };
      };

      // West portal & St. Patrick statue warm sandstone wash
      anchors.push({ ...toWorld(-4.6, 5.8, 0), colorHex: 0xffcc7c, maxIntensity: 52, distance: 42 });
      // Twin West towers & crimson spires uplights
      anchors.push({ ...toWorld(-4.8, 22.0, -5.0), colorHex: 0xffc672, maxIntensity: 54, distance: 52 });
      anchors.push({ ...toWorld(-4.8, 22.0, 5.0), colorHex: 0xffc672, maxIntensity: 54, distance: 52 });
      // North & South Transepts
      anchors.push({ ...toWorld(36.5, 11.2, -15.5), colorHex: 0xffc474, maxIntensity: 46, distance: 44 });
      anchors.push({ ...toWorld(36.5, 11.2, 15.5), colorHex: 0xffc474, maxIntensity: 46, distance: 44 });
      // Crossing Fleche & East Apse/Sacristy
      anchors.push({ ...toWorld(36.5, 25.5, 0), colorHex: 0xffcf88, maxIntensity: 48, distance: 48 });
      anchors.push({ ...toWorld(53.5, 7.6, 0), colorHex: 0xffc576, maxIntensity: 46, distance: 44 });
    }
  }

  if (monument) {
    const cx = monument.centroidLocal.x;
    const cz = monument.centroidLocal.z;
    const westPortal = resolveCathedralWestPortalPoint(cathedral);
    const dx = westPortal.x - cx;
    const dz = westPortal.z - cz;
    const dLen = Math.max(1e-4, Math.hypot(dx, dz));
    const frontX = -dx / dLen;
    const frontZ = -dz / dLen;
    // Front grand stairs & Corinthian colonnade warm-white marble flood
    anchors.push({
      x: cx + frontX * 8.2,
      y: 6.2,
      z: cz + frontZ * 8.2,
      colorHex: 0xffe4bc,
      maxIntensity: 40,
      distance: 44,
    });
    // Monument Obelisk & Christ statue crown uplight
    anchors.push({
      x: cx + frontX * 3.8,
      y: 13.8,
      z: cz + frontZ * 3.8,
      colorHex: 0xffdfb0,
      maxIntensity: 48,
      distance: 46,
    });
    // Axial walkway link between Monument & Cathedral
    anchors.push({
      x: (cx + westPortal.x) * 0.5,
      y: 4.5,
      z: (cz + westPortal.z) * 0.5,
      colorHex: 0xffba66,
      maxIntensity: 36,
      distance: 36,
    });
  }

  if (compound) {
    // NW Lourdes Grotto & Calvary Cross shrine accent (derived from Cathedral North garden frame)
    if (cathedral && cathedral.footprintLocal.length >= 3) {
      const catClean = cleanOpenRing(cathedral.footprintLocal);
      const f = resolveCathedralWestAxisFrame(catClean, monument?.centroidLocal ?? { x: 487.38, z: 67.23 });
      if (f) {
        const sx = -f.uz;
        const sz = f.ux;
        anchors.push({
          x: f.westMidX + 12.0 * f.ux - 32.2 * sx,
          y: 4.2,
          z: f.westMidZ + 12.0 * f.uz - 32.2 * sz,
          colorHex: 0xffd596,
          maxIntensity: 32,
          distance: 34,
        });
      }
    } else {
      anchors.push({
        x: 514.5,
        y: 4.2,
        z: 20.7,
        colorHex: 0xffd596,
        maxIntensity: 32,
        distance: 34,
      });
    }
    // SW Main Entrance Gate warm welcome accent at Saint Patrick St intersection
    anchors.push({
      x: 441.5,
      y: 4.4,
      z: 83.8,
      colorHex: 0xffc676,
      maxIntensity: 30,
      distance: 32,
    });
  }

  return anchors;
}

function wingGeoSafe(shape: THREE.Shape): THREE.Shape {
  return shape;
}



