import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  LocalPoint2D,
  ProcessedLandUse,
  ProcessedMapDataset,
} from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  buildJahangirParkSitePlan,
  distPointToPolylineXZ,
  distPointToRingXZ,
  evaluateRoadClearanceAtPoint,
  insetPolygonRingXZ,
  JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID,
  JAHANGIR_AMPHITHEATRE_GROUP_NAME,
  JAHANGIR_AMPHITHEATRE_OSM_ID,
  JAHANGIR_MACKENZIE_PROVISIONAL_NAME,
  JAHANGIR_PARK_EVIDENCE_MANIFEST,
  JAHANGIR_PARK_OSM_ID,
  JAHANGIR_UNNAMED_BUILDING_OSM_ID,
  pointInPolygonXZ,
  polygonCentroidXZ,
  signedAreaXZ,
  type JahangirParkCameraPreset,
  type JahangirParkSitePlan,
  type ParkGateSpec,
  type ParkPathSegment,
} from './JahangirParkSiteData';
import { JahangirParkMaterials } from './JahangirParkMaterials';
import {
  buildMackenziePavilion,
  type MackenziePavilionCameraPreset,
} from './MackenziePavilionBuilder';
import { buildShowcaseMainTripleArchGate } from './JahangirGateBuilder';
import { buildShowcaseAmphitheatre } from './JahangirAmphitheatreBuilder';
import { buildShowcasePerimeterAndSecondaryGates } from './JahangirPerimeterBuilder';
import { buildShowcaseGroundsAndParterres } from './JahangirGroundsBuilder';
import {
  buildShowcaseShrubsAndTufts,
  buildShowcaseTreesAndPalms,
} from './JahangirBotanicalBuilder';
import { buildShowcaseParkStructures } from './JahangirStructuresBuilder';
import {
  buildStage7DinosAndFurniture,
  createUpgradedBenchGeometries,
  createUpgradedLampGeometries,
} from './JahangirStage7Builder';
import { JahangirRichMaterials } from './JahangirRichMaterials';
import { buildJahangirRichDetails } from './JahangirRichDetailsBuilder';
import {
  buildJahangirParkInteractiveRig,
  type JahangirParkInteractiveRig,
} from './JahangirParkInteractiveRig';

export interface JahangirParkBuildOptions {
  includeProvisionalMackenziePavilion?: boolean;
  anisotropy?: number;
  textureSize?: number;
  onTriggerAviaryBirds?: () => void;
}

export interface PlacedParkAssetPoint {
  name: string;
  x: number;
  z: number;
  kind: 'tree' | 'bench' | 'lamp';
}

export interface PlacedLandscapeAssetPoint {
  name: string;
  x: number;
  z: number;
  kind: 'palm' | 'hedge' | 'ixora' | 'tuft' | 'mulch';
}

export interface JahangirParkBuildStats {
  parkAreaSqMeters: number;
  amphitheatreAreaSqMeters: number;
  adjacentNotchOverlapAreaSqMeters: number;
  mackenzieIntersectsProtected: boolean;
  gateCount: number;
  pathCount: number;
  treeCount: number;
  limewashTreeCount: number;
  palmCount: number;
  hedgeCount: number;
  ixoraBedCount: number;
  grassTuftCount: number;
  lampFootingCount: number;
  benchPadCount: number;
  benchCount: number;
  lampCount: number;
  highMastTowerCount: number;
  kioskStallCount: number;
  dinosaurCount: number;
  litterBinCount: number;
  wayfindingSignCount: number;
  suppressedFountainCount: number;
  drawCallCount: number;
}

export interface JahangirParkBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  parkMaterials: JahangirParkMaterials;
  richMaterials?: JahangirRichMaterials;
  sitePlan: JahangirParkSitePlan;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveRig?: JahangirParkInteractiveRig;
  setNightFactor: (nightFactor: number) => void;
  update?: (elapsedSeconds: number, nightFactor?: number) => void;
  stats: JahangirParkBuildStats;
}

function deterministicHash(idx: number, seed: number): number {
  let h = (idx * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function makeUniqueNameFactory(): (base: string) => string {
  const seen = new Map<string, number>();
  return (base: string): string => {
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count}`;
  };
}

/**
 * Builds a flat world-UV horizontal quad strip along a 2D polyline at `topY`
 * extending downward to `bottomY` with crisp beveled side skirts (zero z-fighting
 * with underlying lawn turf and world-scale repeating block-paver UVs).
 */
function createPathRibbonGeometry(
  points: readonly LocalPoint2D[],
  width: number,
  bottomY: number,
  topY: number,
  uvMetersPerTile: number = 2.4,
): THREE.BufferGeometry | null {
  if (points.length < 2 || width <= 0.05 || topY <= bottomY) return null;

  const isClosed =
    points.length >= 4 &&
    Math.hypot(
      points[0].x - points[points.length - 1].x,
      points[0].z - points[points.length - 1].z,
    ) < 0.15;

  const pts = isClosed ? points.slice(0, -1) : [...points];
  const n = pts.length;
  if (n < 2) return null;

  const halfW = width * 0.5;
  const leftPts: LocalPoint2D[] = [];
  const rightPts: LocalPoint2D[] = [];
  const cumLen: number[] = [0];

  for (let i = 1; i < pts.length; i++) {
    cumLen.push(cumLen[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }

  for (let i = 0; i < n; i++) {
    const prev = isClosed ? pts[(i - 1 + n) % n] : i === 0 ? pts[0] : pts[i - 1];
    const next = isClosed ? pts[(i + 1) % n] : i === n - 1 ? pts[n - 1] : pts[i + 1];

    const dx1 = pts[i].x - prev.x;
    const dz1 = pts[i].z - prev.z;
    const l1 = Math.hypot(dx1, dz1);
    const dx2 = next.x - pts[i].x;
    const dz2 = next.z - pts[i].z;
    const l2 = Math.hypot(dx2, dz2);

    const n1x = l1 > 1e-6 ? -dz1 / l1 : 0;
    const n1z = l1 > 1e-6 ? dx1 / l1 : 0;
    const n2x = l2 > 1e-6 ? -dz2 / l2 : 0;
    const n2z = l2 > 1e-6 ? dx2 / l2 : 0;

    let nx = n1x + n2x;
    let nz = n1z + n2z;
    const nl = Math.hypot(nx, nz);
    if (nl < 1e-5) {
      nx = l2 > 1e-6 ? n2x : n1x;
      nz = l2 > 1e-6 ? n2z : n1z;
    } else {
      nx /= nl;
      nz /= nl;
    }

    // Clamp miter factor so sharp corners never spike excessively
    let miterScale = 1;
    const refDot =
      l1 > 1e-6 && l2 > 1e-6
        ? nx * n1x + nz * n1z
        : 1;
    if (refDot > 0.35) {
      miterScale = Math.min(2.1, 1 / refDot);
    }

    leftPts.push({ x: pts[i].x + nx * halfW * miterScale, z: pts[i].z + nz * halfW * miterScale });
    rightPts.push({ x: pts[i].x - nx * halfW * miterScale, z: pts[i].z - nz * halfW * miterScale });
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const segCount = isClosed ? n : n - 1;
  let runningDist = 0;

  const pushOrientedTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    uva: [number, number],
    uvb: [number, number],
    uvc: [number, number],
    nx: number,
    ny: number,
    nz: number,
  ) => {
    // Reject degenerate zero-area triangles
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    if (cx * cx + cy * cy + cz * cz < 1e-10) return;

    if (cx * nx + cy * ny + cz * nz >= 0) {
      positions.push(...a, ...b, ...c);
      uvs.push(...uva, ...uvb, ...uvc);
    } else {
      positions.push(...a, ...c, ...b);
      uvs.push(...uva, ...uvc, ...uvb);
    }
  };

  for (let i = 0; i < segCount; i++) {
    const j = (i + 1) % n;
    const segLen = Math.hypot(pts[j].x - pts[i].x, pts[j].z - pts[i].z);
    if (segLen < 1e-4) continue;
    const v0 = runningDist / uvMetersPerTile;
    const v1 = (runningDist + segLen) / uvMetersPerTile;
    runningDist += segLen;

    const l0 = leftPts[i];
    const r0 = rightPts[i];
    const l1 = leftPts[j];
    const r1 = rightPts[j];

    const tL0: [number, number, number] = [l0.x, topY, l0.z];
    const tR0: [number, number, number] = [r0.x, topY, r0.z];
    const tL1: [number, number, number] = [l1.x, topY, l1.z];
    const tR1: [number, number, number] = [r1.x, topY, r1.z];
    const bL0: [number, number, number] = [l0.x, bottomY, l0.z];
    const bR0: [number, number, number] = [r0.x, bottomY, r0.z];
    const bL1: [number, number, number] = [l1.x, bottomY, l1.z];
    const bR1: [number, number, number] = [r1.x, bottomY, r1.z];
    const uW = width / uvMetersPerTile;

    // Outward normal for Left wall = away from Right midpoint; for Right wall = away from Left midpoint
    const midOutX = (r0.x + r1.x) * 0.5 - (l0.x + l1.x) * 0.5;
    const midOutZ = (r0.z + r1.z) * 0.5 - (l0.z + l1.z) * 0.5;

    // Top tread (+Y)
    pushOrientedTri(tL0, tR0, tL1, [0, v0], [uW, v0], [0, v1], 0, 1, 0);
    pushOrientedTri(tR0, tR1, tL1, [uW, v0], [uW, v1], [0, v1], 0, 1, 0);
    // Left side skirt facing away from center (-midOut)
    pushOrientedTri(bL0, bL1, tL0, [0, v0], [0, v1], [0.1, v0], -midOutX, 0, -midOutZ);
    pushOrientedTri(tL0, bL1, tL1, [0.1, v0], [0, v1], [0.1, v1], -midOutX, 0, -midOutZ);
    // Right side skirt facing away from center (+midOut)
    pushOrientedTri(bR1, bR0, tR1, [0, v1], [0, v0], [0.1, v1], midOutX, 0, midOutZ);
    pushOrientedTri(tR1, bR0, tR0, [0.1, v1], [0, v0], [0.1, v0], midOutX, 0, midOutZ);
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Normalizes a batch of geometries to matching non-indexed (position, normal, uv)
 * attributes and merges them into a single BufferGeometry, disposing sources.
 */
function mergeNormalizedGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const normalized: THREE.BufferGeometry[] = [];
  for (const src of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    normalized.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds only the LEFT and RIGHT flanking concrete kerb ribbons along a polyline,
 * leaving the entire central block-paver walkway 100% open and unobstructed.
 */
function createPathFlankingKerbsGeometry(
  points: readonly LocalPoint2D[],
  innerHalfWidth: number,
  kerbWidth: number,
  bottomY: number,
  topY: number,
  uvMetersPerTile: number = 2.2,
): THREE.BufferGeometry | null {
  if (points.length < 2 || kerbWidth <= 0.04 || topY <= bottomY) return null;

  const isClosed =
    points.length >= 4 &&
    Math.hypot(
      points[0].x - points[points.length - 1].x,
      points[0].z - points[points.length - 1].z,
    ) < 0.15;

  const pts = isClosed ? points.slice(0, -1) : [...points];
  const n = pts.length;
  if (n < 2) return null;

  const normals: Array<{ nx: number; nz: number; miter: number }> = [];
  for (let i = 0; i < n; i++) {
    const prev = isClosed ? pts[(i - 1 + n) % n] : i === 0 ? pts[0] : pts[i - 1];
    const next = isClosed ? pts[(i + 1) % n] : i === n - 1 ? pts[n - 1] : pts[i + 1];
    const dx1 = pts[i].x - prev.x;
    const dz1 = pts[i].z - prev.z;
    const l1 = Math.hypot(dx1, dz1);
    const dx2 = next.x - pts[i].x;
    const dz2 = next.z - pts[i].z;
    const l2 = Math.hypot(dx2, dz2);

    const n1x = l1 > 1e-6 ? -dz1 / l1 : 0;
    const n1z = l1 > 1e-6 ? dx1 / l1 : 0;
    const n2x = l2 > 1e-6 ? -dz2 / l2 : 0;
    const n2z = l2 > 1e-6 ? dx2 / l2 : 0;

    let nx = n1x + n2x;
    let nz = n1z + n2z;
    const nl = Math.hypot(nx, nz);
    if (nl < 1e-5) {
      nx = l2 > 1e-6 ? n2x : n1x;
      nz = l2 > 1e-6 ? n2z : n1z;
    } else {
      nx /= nl;
      nz /= nl;
    }

    let miter = 1;
    const refDot = l1 > 1e-6 && l2 > 1e-6 ? nx * n1x + nz * n1z : 1;
    if (refDot > 0.35) miter = Math.min(2.0, 1 / refDot);
    normals.push({ nx, nz, miter });
  }

  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const offsetCenter = innerHalfWidth + kerbWidth * 0.5;
    const kerbPts: LocalPoint2D[] = pts.map((p, i) => ({
      x: p.x + normals[i].nx * side * offsetCenter * normals[i].miter,
      z: p.z + normals[i].nz * side * offsetCenter * normals[i].miter,
    }));
    if (isClosed) kerbPts.push({ ...kerbPts[0] });
    const sideGeo = createPathRibbonGeometry(kerbPts, kerbWidth, bottomY, topY, uvMetersPerTile);
    if (sideGeo) parts.push(sideGeo);
  }
  return mergeNormalizedGeometries(parts);
}



/**
 * Generates an organic multi-lobe mounded shrub or clipped flowering bed cluster.
 */
function createOrganicShrubGeometry(elongated: boolean, seed: number): THREE.BufferGeometry {
  const lobes: Array<[number, number, number, number, number, number]> = elongated
    ? [
        [0.0, 0.34, 0.0, 1.05, 0.42, 0.62],
        [-0.82, 0.28, 0.06, 0.72, 0.36, 0.54],
        [0.82, 0.29, -0.05, 0.74, 0.37, 0.56],
        [-0.38, 0.44, -0.08, 0.58, 0.32, 0.44],
        [0.36, 0.42, 0.1, 0.56, 0.3, 0.42],
      ]
    : [
        [0.0, 0.26, 0.0, 0.85, 0.32, 0.72],
        [-0.64, 0.22, 0.16, 0.58, 0.28, 0.52],
        [0.62, 0.22, -0.14, 0.6, 0.27, 0.54],
        [0.08, 0.32, 0.28, 0.48, 0.24, 0.44],
        [-0.14, 0.3, -0.26, 0.5, 0.25, 0.45],
      ];

  const parts: THREE.BufferGeometry[] = [];
  lobes.forEach(([cx, cy, cz, sx, sy, sz], idx) => {
    const g = new THREE.IcosahedronGeometry(1.0, 1);
    const pos = g.getAttribute('position');
    const uvs = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 0.88 + 0.22 * deterministicHash(i * 5 + idx * 17, seed);
      const px = cx + vx * sx * n;
      const py = Math.max(-0.02, cy + vy * sy * n);
      const pz = cz + vz * sz * n;
      pos.setXYZ(i, px, py, pz);
      if (uvs) uvs.setXY(i, px * 0.85, pz * 0.85 + py * 0.6);
    }
    pos.needsUpdate = true;
    if (uvs) uvs.needsUpdate = true;
    g.computeVertexNormals();
    parts.push(g);
  });
  return mergeNormalizedGeometries(parts)!;
}



/**
 * Builds a flat closed ring band between `outerRing` and `innerRing` at `[bottomY, topY]`
 * (used for amphitheatre grass treads, curved ochre riser bands, and soil borders).
 */
function createAnnularRingBandGeometry(
  outerRing: readonly LocalPoint2D[],
  innerRing: readonly LocalPoint2D[],
  bottomY: number,
  topY: number,
  uvScale: number = 0.2,
): THREE.BufferGeometry | null {
  if (outerRing.length < 3 || outerRing.length !== innerRing.length) return null;
  const n = outerRing.length;
  const positions: number[] = [];
  const uvs: number[] = [];

  const pushOrientedTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    uva: [number, number],
    uvb: [number, number],
    uvc: [number, number],
    nx: number,
    ny: number,
    nz: number,
  ) => {
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    if (cx * cx + cy * cy + cz * cz < 1e-10) return;
    if (cx * nx + cy * ny + cz * nz >= 0) {
      positions.push(...a, ...b, ...c);
      uvs.push(...uva, ...uvb, ...uvc);
    } else {
      positions.push(...a, ...c, ...b);
      uvs.push(...uva, ...uvc, ...uvb);
    }
  };

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const o0 = outerRing[i];
    const o1 = outerRing[j];
    const i0 = innerRing[i];
    const i1 = innerRing[j];

    const to0: [number, number, number] = [o0.x, topY, o0.z];
    const to1: [number, number, number] = [o1.x, topY, o1.z];
    const ti0: [number, number, number] = [i0.x, topY, i0.z];
    const ti1: [number, number, number] = [i1.x, topY, i1.z];
    const bo0: [number, number, number] = [o0.x, bottomY, o0.z];
    const bo1: [number, number, number] = [o1.x, bottomY, o1.z];
    const bi0: [number, number, number] = [i0.x, bottomY, i0.z];
    const bi1: [number, number, number] = [i1.x, bottomY, i1.z];

    const outMidX = (o0.x + o1.x) * 0.5 - (i0.x + i1.x) * 0.5;
    const outMidZ = (o0.z + o1.z) * 0.5 - (i0.z + i1.z) * 0.5;

    // Top face winding (+Y)
    pushOrientedTri(to0, to1, ti0, [o0.x * uvScale, o0.z * uvScale], [o1.x * uvScale, o1.z * uvScale], [i0.x * uvScale, i0.z * uvScale], 0, 1, 0);
    pushOrientedTri(to1, ti1, ti0, [o1.x * uvScale, o1.z * uvScale], [i1.x * uvScale, i1.z * uvScale], [i0.x * uvScale, i0.z * uvScale], 0, 1, 0);
    // Inner vertical wall facing inward (-outMid)
    pushOrientedTri(bi1, bi0, ti0, [i1.x * uvScale, bottomY * uvScale], [i0.x * uvScale, bottomY * uvScale], [i0.x * uvScale, topY * uvScale], -outMidX, 0, -outMidZ);
    pushOrientedTri(bi1, ti0, ti1, [i1.x * uvScale, bottomY * uvScale], [i0.x * uvScale, topY * uvScale], [i1.x * uvScale, topY * uvScale], -outMidX, 0, -outMidZ);
    // Outer vertical wall facing outward (+outMid)
    pushOrientedTri(bo0, bo1, to1, [o0.x * uvScale, bottomY * uvScale], [o1.x * uvScale, bottomY * uvScale], [o1.x * uvScale, topY * uvScale], outMidX, 0, outMidZ);
    pushOrientedTri(bo0, to1, to0, [o0.x * uvScale, bottomY * uvScale], [o1.x * uvScale, topY * uvScale], [o0.x * uvScale, topY * uvScale], outMidX, 0, outMidZ);
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a flat 2D arched wall face in XY extruded along Z (used for the
 * main triple-arch JAHANGIR PARK gateway inspired by restoration-era photo 3).
 */
function createTripleArchGatewayWallGeometry(
  totalWidth: number,
  centralHeight: number,
  sideHeight: number,
  depth: number,
  centralSpan: number,
  sideSpan: number,
  pierWidth: number,
): THREE.BufferGeometry {
  const halfW = totalWidth * 0.5;
  const shape = new THREE.Shape();
  const centralRight = centralSpan * 0.5 + pierWidth;
  const centralLeft = -centralRight;

  // Outer stepped silhouette matching Photo 3 (taller central attic bay, slightly lower side arch bays)
  shape.moveTo(-halfW, 0);
  shape.lineTo(halfW, 0);
  shape.lineTo(halfW, sideHeight);
  shape.lineTo(centralRight, sideHeight);
  shape.lineTo(centralRight, centralHeight);
  shape.lineTo(centralLeft, centralHeight);
  shape.lineTo(centralLeft, sideHeight);
  shape.lineTo(-halfW, sideHeight);
  shape.closePath();

  // Central wide segmental arch opening
  const cHalf = centralSpan * 0.5;
  const cSpring = 3.65;
  const cCrown = 4.32;
  const cHole = new THREE.Path();
  cHole.moveTo(-cHalf, 0);
  cHole.lineTo(cHalf, 0);
  cHole.lineTo(cHalf, cSpring);
  const cSegs = 20;
  for (let i = 0; i <= cSegs; i++) {
    const t = i / cSegs;
    const x = cHalf - t * centralSpan;
    const y = cSpring + Math.sin(t * Math.PI) * (cCrown - cSpring);
    cHole.lineTo(x, y);
  }
  cHole.lineTo(-cHalf, 0);
  shape.holes.push(cHole);

  // Flanking narrower semicircular pedestrian arches
  for (const dir of [-1, 1] as const) {
    const sCenter = dir * (cHalf + pierWidth + sideSpan * 0.5);
    const sR = sideSpan * 0.5;
    const sSpring = 2.65;
    const h = new THREE.Path();
    h.moveTo(sCenter - sR, 0);
    h.lineTo(sCenter + sR, 0);
    h.lineTo(sCenter + sR, sSpring);
    const segs = 16;
    for (let i = 0; i <= segs; i++) {
      const ang = (i / segs) * Math.PI;
      h.lineTo(sCenter + Math.cos(ang) * sR, sSpring + Math.sin(ang) * sR);
    }
    h.lineTo(sCenter - sR, 0);
    shape.holes.push(h);
  }

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * 0.25, pos.getY(i) * 0.25);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an articulated wrought-iron double-gate leaf with vertical bars,
 * horizontal rails, and lower X-bracing inspired by restoration-era photos.
 */
function buildWroughtIronGateLeaf(
  parent: THREE.Group,
  width: number,
  height: number,
  centerX: number,
  centerZ: number,
  ironMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  uniqueName: (base: string) => string,
  prefix: string,
): void {
  const leaf = new THREE.Group();
  leaf.name = uniqueName(prefix);
  leaf.position.set(centerX, 0, centerZ);
  parent.add(leaf);

  const railGeo = trackGeo(new THREE.BoxGeometry(width, 0.065, 0.065));
  const railYs = [0.22, 0.85, height - 0.52, height];
  const railInst = new THREE.InstancedMesh(railGeo, ironMat, railYs.length);
  railInst.name = uniqueName(`${prefix}_rails`);
  const tmp = new THREE.Object3D();
  railYs.forEach((ry, idx) => {
    tmp.position.set(0, ry, 0);
    tmp.rotation.set(0, 0, 0);
    tmp.scale.set(1, 1, 1);
    tmp.updateMatrix();
    railInst.setMatrixAt(idx, tmp.matrix);
  });
  railInst.instanceMatrix.needsUpdate = true;
  railInst.computeBoundingSphere();
  leaf.add(railInst);

  const picketCount = Math.max(4, Math.floor(width / 0.24));
  const picketGeo = trackGeo(new THREE.BoxGeometry(0.036, height + 0.14, 0.036));
  const picketInst = new THREE.InstancedMesh(picketGeo, ironMat, picketCount + 1);
  picketInst.name = uniqueName(`${prefix}_pickets`);
  for (let i = 0; i <= picketCount; i++) {
    const px = -width * 0.5 + (i / picketCount) * width;
    tmp.position.set(px, (height + 0.14) * 0.5 + 0.12, 0);
    tmp.rotation.set(0, 0, 0);
    tmp.scale.set(1, 1, 1);
    tmp.updateMatrix();
    picketInst.setMatrixAt(i, tmp.matrix);
  }
  picketInst.instanceMatrix.needsUpdate = true;
  picketInst.computeBoundingSphere();
  leaf.add(picketInst);

  // Lower X-bracing panel matching Photo 3
  const diagLen = Math.hypot(0.55, 0.62);
  const diagGeo = trackGeo(new THREE.BoxGeometry(diagLen, 0.032, 0.036));
  const panelCount = Math.max(2, Math.floor(width / 0.56));
  const panelW = width / panelCount;
  const xBraceInst = new THREE.InstancedMesh(diagGeo, ironMat, panelCount * 2);
  xBraceInst.name = uniqueName(`${prefix}_xbraces`);
  for (let p = 0; p < panelCount; p++) {
    const cx = -width * 0.5 + (p + 0.5) * panelW;
    tmp.position.set(cx, 0.535, 0);
    tmp.rotation.set(0, 0, 0.82);
    tmp.scale.set(1, 1, 1);
    tmp.updateMatrix();
    xBraceInst.setMatrixAt(p * 2, tmp.matrix);

    tmp.rotation.set(0, 0, -0.82);
    tmp.updateMatrix();
    xBraceInst.setMatrixAt(p * 2 + 1, tmp.matrix);
  }
  xBraceInst.instanceMatrix.needsUpdate = true;
  xBraceInst.computeBoundingSphere();
  leaf.add(xBraceInst);
}

/**
 * Builds the main Depot Lines triple-arch gateway matching Photo 3's golden-ochre
 * masonry, dentil cornice, dark heritage-green "JAHANGIR PARK" fascia, iron gates,
 * and buff interlocking paver forecourt with terracotta border strip.
 */
function buildMainTripleArchGate(
  parent: THREE.Group,
  gate: ParkGateSpec,
  parkMats: JahangirParkMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  uniqueName: (base: string) => string,
): void {
  const gGroup = new THREE.Group();
  gGroup.name = uniqueName(gate.id);
  gGroup.position.set(gate.center.x, 0.0, gate.center.z);
  gGroup.rotation.y = gate.yaw;
  gGroup.userData = {
    provisional: true,
    evidenceLevel: gate.evidenceLevel,
    nearestRoadName: gate.nearestRoadName,
  };
  parent.add(gGroup);

  const centralSpan = 5.4;
  const sideSpan = 1.65;
  const pierW = 0.86;
  const totalW = centralSpan + sideSpan * 2 + pierW * 4; // ~12.14 m — matches openingWidth = 11.4+
  const centralH = 6.25;
  const sideH = 4.9;
  const wallDepth = 0.88;

  // Main triple-arch dressed ochre wall
  const archWallGeo = trackGeo(
    createTripleArchGatewayWallGeometry(totalW, centralH, sideH, wallDepth, centralSpan, sideSpan, pierW),
  );
  const archWall = new THREE.Mesh(archWallGeo, parkMats.ochrePlaster);
  archWall.name = uniqueName(`${gate.id}_triple_arch_wall`);
  archWall.castShadow = castShadows;
  archWall.receiveShadow = true;
  gGroup.add(archWall);

  // Rusticated pilasters with horizontal stone course bands
  const pilOffsets = [
    -(centralSpan * 0.5 + pierW * 1.5 + sideSpan),
    -(centralSpan * 0.5 + pierW * 0.5),
    centralSpan * 0.5 + pierW * 0.5,
    centralSpan * 0.5 + pierW * 1.5 + sideSpan,
  ];
  const pilBaseGeo = trackGeo(createBoxGeometryWorldUV(0.98, 0.55, wallDepth + 0.24, 0.35));
  const pilBandGeo = trackGeo(createBoxGeometryWorldUV(0.94, 0.24, wallDepth + 0.2, 0.35));
  const centralPilGeo = trackGeo(createBoxGeometryWorldUV(0.76, centralH - 0.5, wallDepth + 0.16, 0.35));
  const sidePilGeo = trackGeo(createBoxGeometryWorldUV(0.72, sideH - 0.45, wallDepth + 0.16, 0.35));

  const instTmp = new THREE.Object3D();
  const baseMats: THREE.Matrix4[] = [];
  const bandMats: THREE.Matrix4[] = [];
  const innerPilMats: THREE.Matrix4[] = [];
  const outerPilMats: THREE.Matrix4[] = [];

  pilOffsets.forEach((px, idx) => {
    const isInner = idx === 1 || idx === 2;
    const h = isInner ? centralH : sideH;
    instTmp.rotation.set(0, 0, 0);
    instTmp.scale.set(1, 1, 1);

    instTmp.position.set(px, (h - 0.45) * 0.5 + 0.2, 0);
    instTmp.updateMatrix();
    if (isInner) innerPilMats.push(instTmp.matrix.clone());
    else outerPilMats.push(instTmp.matrix.clone());

    instTmp.position.set(px, 0.275, 0);
    instTmp.updateMatrix();
    baseMats.push(instTmp.matrix.clone());

    for (let y = 1.05; y < h - 0.7; y += 0.85) {
      instTmp.position.set(px, y, 0);
      instTmp.updateMatrix();
      bandMats.push(instTmp.matrix.clone());
    }
  });

  const emitInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[],
    name: string,
    cast: boolean = false,
  ) => {
    if (mats.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    im.name = uniqueName(name);
    im.castShadow = cast;
    im.receiveShadow = true;
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    gGroup.add(im);
  };

  emitInst(centralPilGeo, parkMats.ochreTrim, innerPilMats, `${gate.id}_inner_pilasters`, castShadows);
  emitInst(sidePilGeo, parkMats.ochreTrim, outerPilMats, `${gate.id}_outer_pilasters`, castShadows);
  emitInst(pilBaseGeo, parkMats.ochreTrim, baseMats, `${gate.id}_pil_bases`, false);
  emitInst(pilBandGeo, parkMats.ochreTrim, bandMats, `${gate.id}_pil_rustication`, false);

  // Stepped dentil cornice & attic parapet across central bay & side bays (matching Photo 3)
  const dentilGeo = trackGeo(createBoxGeometryWorldUV(0.32, 0.32, wallDepth + 0.28, 0.5));
  const cBayW = centralSpan + pierW * 2 + 0.45;
  const cCapGeo = trackGeo(createBoxGeometryWorldUV(cBayW + 0.3, 0.28, wallDepth + 0.42, 0.35));
  const cBandGeo = trackGeo(createBoxGeometryWorldUV(cBayW, 0.22, wallDepth + 0.32, 0.35));
  const cCap = new THREE.Mesh(cCapGeo, parkMats.ochreTrim);
  cCap.name = uniqueName(`${gate.id}_central_cornice`);
  cCap.position.set(0, centralH + 0.08, 0);
  const cBand = new THREE.Mesh(cBandGeo, parkMats.ochreTrim);
  cBand.name = uniqueName(`${gate.id}_central_frieze`);
  cBand.position.set(0, centralH - 0.52, 0);
  gGroup.add(cCap, cBand);

  const dentilMats: THREE.Matrix4[] = [];
  const cDentilCount = 12;
  for (let d = 0; d < cDentilCount; d++) {
    const dx = -cBayW * 0.44 + (d / (cDentilCount - 1)) * (cBayW * 0.88);
    instTmp.position.set(dx, centralH - 0.22, 0);
    instTmp.updateMatrix();
    dentilMats.push(instTmp.matrix.clone());
  }

  for (const dir of [-1, 1] as const) {
    const sW = sideSpan + pierW + 0.3;
    const sCX = dir * (centralSpan * 0.5 + pierW + sideSpan * 0.5 + pierW * 0.5);
    const sCapGeo = trackGeo(createBoxGeometryWorldUV(sW + 0.25, 0.24, wallDepth + 0.36, 0.35));
    const sCap = new THREE.Mesh(sCapGeo, parkMats.ochreTrim);
    sCap.name = uniqueName(`${gate.id}_side_cornice`);
    sCap.position.set(sCX, sideH + 0.08, 0);
    gGroup.add(sCap);
    for (let d = 0; d < 5; d++) {
      const dx = sCX - sW * 0.38 + (d / 4) * (sW * 0.76);
      instTmp.position.set(dx, sideH - 0.2, 0);
      instTmp.updateMatrix();
      dentilMats.push(instTmp.matrix.clone());
    }
  }
  emitInst(dentilGeo, parkMats.ochreTrim, dentilMats, `${gate.id}_cornice_dentils`, false);

  // "JAHANGIR PARK" painted fascia plaque facing BOTH street (+Z) and park interior (-Z)
  const signGeo = trackGeo(new THREE.PlaneGeometry(5.6, 0.86));
  const outerSign = new THREE.Mesh(signGeo, parkMats.signageFascia);
  outerSign.name = uniqueName(`${gate.id}_sign_outer`);
  outerSign.position.set(0, 5.14, wallDepth * 0.5 + 0.025);
  const innerSign = new THREE.Mesh(signGeo, parkMats.signageFascia);
  innerSign.name = uniqueName(`${gate.id}_sign_inner`);
  innerSign.position.set(0, 5.14, -(wallDepth * 0.5 + 0.025));
  innerSign.rotation.y = Math.PI;
  gGroup.add(outerSign, innerSign);

  // Bottle-green wrought-iron double gates inside central opening + pedestrian gates in side arches
  buildWroughtIronGateLeaf(
    gGroup,
    centralSpan * 0.49,
    3.15,
    -centralSpan * 0.245,
    0,
    parkMats.ironGreen,
    trackGeo,
    uniqueName,
    `${gate.id}_leaf_l`,
  );
  buildWroughtIronGateLeaf(
    gGroup,
    centralSpan * 0.49,
    3.15,
    centralSpan * 0.245,
    0,
    parkMats.ironGreen,
    trackGeo,
    uniqueName,
    `${gate.id}_leaf_r`,
  );
  for (const dir of [-1, 1] as const) {
    const sCenter = dir * (centralSpan * 0.5 + pierW + sideSpan * 0.5);
    buildWroughtIronGateLeaf(
      gGroup,
      sideSpan * 0.94,
      2.52,
      sCenter,
      0,
      parkMats.ironGreen,
      trackGeo,
      uniqueName,
      `${gate.id}_ped_gate`,
    );
  }

  // Buff interlocking block-paver entrance forecourt + merged terracotta border trim
  const foreW = totalW + 2.4;
  const foreD = 2.6;
  const foreGeo = trackGeo(createBoxGeometryWorldUV(foreW, 0.08, foreD, 0.45));
  const fore = new THREE.Mesh(foreGeo, parkMats.blockPaver);
  fore.name = uniqueName(`${gate.id}_forecourt`);
  fore.position.set(0, 0.14, foreD * 0.5 - 0.3);
  fore.receiveShadow = true;
  gGroup.add(fore);

  const bLGeo = createBoxGeometryWorldUV(0.32, 0.09, foreD + 0.06, 0.5);
  bLGeo.translate(-foreW * 0.5, 0.145, foreD * 0.5 - 0.3);
  const bRGeo = createBoxGeometryWorldUV(0.32, 0.09, foreD + 0.06, 0.5);
  bRGeo.translate(foreW * 0.5, 0.145, foreD * 0.5 - 0.3);
  const bFGeo = createBoxGeometryWorldUV(foreW + 0.12, 0.09, 0.32, 0.5);
  bFGeo.translate(0, 0.145, foreD - 0.3);
  const mergedBorder = mergeNormalizedGeometries([bLGeo, bRGeo, bFGeo]);
  if (mergedBorder) {
    const bMesh = new THREE.Mesh(trackGeo(mergedBorder), parkMats.paverBorder);
    bMesh.name = uniqueName(`${gate.id}_fore_borders`);
    bMesh.receiveShadow = true;
    gGroup.add(bMesh);
  }

  // JP-06A: Dark-timber walk-through security scanner booth outside left side-arch (matching Google Maps gate photo)
  const boothParts: THREE.BufferGeometry[] = [];
  const bx = -(centralSpan * 0.5 + pierW + sideSpan * 0.5);
  const bz = wallDepth * 0.5 + 1.05;
  const bW = 1.48;
  const bD = 1.12;
  const bH = 2.48;
  // 4 corner timber posts
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const p = createBoxGeometryWorldUV(0.11, bH, 0.11, 0.8);
      p.translate(bx + sx * (bW * 0.5 - 0.055), 0.18 + bH * 0.5, bz + sz * (bD * 0.5 - 0.055));
      boothParts.push(p);
    }
  }
  // Upper lintel collar + stepped overhanging hood
  const bRoof = createBoxGeometryWorldUV(bW + 0.24, 0.2, bD + 0.24, 0.8);
  bRoof.translate(bx, 0.18 + bH + 0.08, bz);
  boothParts.push(bRoof);
  const bCap = createBoxGeometryWorldUV(bW + 0.36, 0.09, bD + 0.36, 0.8);
  bCap.translate(bx, 0.18 + bH + 0.2, bz);
  boothParts.push(bCap);
  // Side panel waist rails & X-bracing bars
  for (const sx of [-1, 1] as const) {
    const px = bx + sx * (bW * 0.5 - 0.055);
    const waist = createBoxGeometryWorldUV(0.08, 0.08, bD, 0.8);
    waist.translate(px, 1.06, bz);
    boothParts.push(waist);
    const lowRail = createBoxGeometryWorldUV(0.08, 0.08, bD, 0.8);
    lowRail.translate(px, 0.3, bz);
    boothParts.push(lowRail);
    const d1 = createBoxGeometryWorldUV(0.06, 0.06, Math.hypot(bD - 0.12, 0.72), 0.8);
    d1.rotateX(0.62);
    d1.translate(px, 0.68, bz);
    boothParts.push(d1);
    const d2 = createBoxGeometryWorldUV(0.06, 0.06, Math.hypot(bD - 0.12, 0.72), 0.8);
    d2.rotateX(-0.62);
    d2.translate(px, 0.68, bz);
    boothParts.push(d2);
  }
  const mergedBooth = mergeNormalizedGeometries(boothParts);
  if (mergedBooth) {
    const boothMesh = new THREE.Mesh(trackGeo(mergedBooth), parkMats.boothTimber);
    boothMesh.name = uniqueName(`${gate.id}_security_scanner_booth`);
    boothMesh.castShadow = castShadows;
    boothMesh.receiveShadow = true;
    gGroup.add(boothMesh);
  }

  // JP-06A: Twin raised ochre planter/seating bays immediately inside gate (visible in aerial footage)
  const bayOchreParts: THREE.BufferGeometry[] = [];
  const bayHedgeParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const rx = side * 4.45;
    const rz = -3.35;
    // L-shaped ochre low masonry bay framing inner entry courtyard
    const outerBar = createBoxGeometryWorldUV(0.46, 0.68, 3.6, 0.35);
    outerBar.translate(rx + side * 1.45, 0.54, rz);
    bayOchreParts.push(outerBar);
    const backBar = createBoxGeometryWorldUV(3.2, 0.68, 0.46, 0.35);
    backBar.translate(rx, 0.54, rz - 1.55);
    bayOchreParts.push(backBar);
    // Low interior bench lip facing central gate axis
    const benchLip = createBoxGeometryWorldUV(0.55, 0.42, 2.75, 0.35);
    benchLip.translate(rx - side * 0.15, 0.41, rz + 0.15);
    bayOchreParts.push(benchLip);
    // Clipped shrub strip inside raised planter
    const bush = createOrganicShrubGeometry(true, side > 0 ? 907 : 911);
    bush.rotateY(Math.PI * 0.5);
    bush.scale(0.95, 0.9, 0.68);
    bush.translate(rx + side * 0.9, 0.44, rz - 0.15);
    bayHedgeParts.push(bush);
  }
  const mergedBays = mergeNormalizedGeometries(bayOchreParts);
  if (mergedBays) {
    const bayMesh = new THREE.Mesh(trackGeo(mergedBays), parkMats.ochreTrim);
    bayMesh.name = uniqueName(`${gate.id}_inner_seating_bays`);
    bayMesh.castShadow = castShadows;
    bayMesh.receiveShadow = true;
    gGroup.add(bayMesh);
  }
  const mergedBayHedges = mergeNormalizedGeometries(bayHedgeParts);
  if (mergedBayHedges) {
    const bhMesh = new THREE.Mesh(trackGeo(mergedBayHedges), parkMats.hedgeFoliage);
    bhMesh.name = uniqueName(`${gate.id}_inner_planter_shrubs`);
    bhMesh.receiveShadow = true;
    gGroup.add(bhMesh);
  }
}

/**
 * Builds secondary paired-pier wrought-iron entrance gates matching restoration photos.
 */
function buildSecondaryGate(
  parent: THREE.Group,
  gate: ParkGateSpec,
  parkMats: JahangirParkMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  uniqueName: (base: string) => string,
): void {
  const gGroup = new THREE.Group();
  gGroup.name = uniqueName(gate.id);
  gGroup.position.set(gate.center.x, 0, gate.center.z);
  gGroup.rotation.y = gate.yaw;
  gGroup.userData = {
    provisional: true,
    evidenceLevel: gate.evidenceLevel,
    nearestRoadName: gate.nearestRoadName,
  };
  parent.add(gGroup);

  const halfOpen = gate.openingWidth * 0.5;
  const pierGeo = trackGeo(createBoxGeometryWorldUV(0.84, 3.05, 0.84, 0.35));
  const capGeo = trackGeo(createBoxGeometryWorldUV(1.06, 0.24, 1.06, 0.35));
  const finialGeo = trackGeo(new THREE.ConeGeometry(0.42, 0.45, 4));
  finialGeo.rotateY(Math.PI / 4);

  for (const dir of [-1, 1] as const) {
    const px = dir * (halfOpen + 0.35);
    const pier = new THREE.Mesh(pierGeo, parkMats.ochreTrim);
    pier.name = uniqueName(`${gate.id}_pier`);
    pier.position.set(px, 1.525, 0);
    pier.castShadow = castShadows;
    pier.receiveShadow = true;

    const cap = new THREE.Mesh(capGeo, parkMats.ochreTrim);
    cap.name = uniqueName(`${gate.id}_cap`);
    cap.position.set(px, 3.16, 0);

    const finial = new THREE.Mesh(finialGeo, parkMats.ochrePlaster);
    finial.name = uniqueName(`${gate.id}_finial`);
    finial.position.set(px, 3.5, 0);
    gGroup.add(pier, cap, finial);
  }

  buildWroughtIronGateLeaf(
    gGroup,
    gate.openingWidth * 0.47,
    2.25,
    -gate.openingWidth * 0.235,
    0,
    parkMats.ironGreen,
    trackGeo,
    uniqueName,
    `${gate.id}_leaf_l`,
  );
  buildWroughtIronGateLeaf(
    gGroup,
    gate.openingWidth * 0.47,
    2.25,
    gate.openingWidth * 0.235,
    0,
    parkMats.ironGreen,
    trackGeo,
    uniqueName,
    `${gate.id}_leaf_r`,
  );
}

/**
 * Builds the recovered raw-OSM open-air amphitheatre (`way/737451255`) strictly
 * inside its verbatim 24-vertex projected polygon. Uses 6 conservative provisional
 * grass-and-ochre-riser terraces with subtle amber step lights and a dark-steel/timber
 * pergola colonnade on rusticated ochre square piers along the north/east rear rim
 * aligned behind the Empress Market Clock Tower sightline (Photos 1 & 2).
 */
function buildRecoveredAmphitheatre(
  parent: THREE.Group,
  amphiRing: readonly LocalPoint2D[],
  centroid: LocalPoint2D,
  parkMats: JahangirParkMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  uniqueName: (base: string) => string,
): THREE.Group {
  const group = new THREE.Group();
  group.name = JAHANGIR_AMPHITHEATRE_GROUP_NAME;
  group.userData = {
    sourceOsmId: JAHANGIR_AMPHITHEATRE_OSM_ID,
    rawTags: { amenity: 'theatre', 'theatre:type': 'amphi' },
    provisional: true,
    tierCount: 6,
    tierCountVerified: false,
    seatCountVerified: false,
    stageOrientationVerified: false,
    evidenceLevel: ['OSM-LOCATED', 'PHOTO-SUPPORTED', 'INFERRED'],
  };
  parent.add(group);

  if (amphiRing.length < 6) return group;

  // 1. Low perimeter ochre masonry curb wall tracing exact 24-vertex OSM polygon
  const innerCurbRing = insetPolygonRingXZ(amphiRing, 0.42);
  const curbGeo = createAnnularRingBandGeometry(amphiRing, innerCurbRing, 0.16, 0.56, 0.28);
  if (curbGeo) {
    const curb = new THREE.Mesh(trackGeo(curbGeo), parkMats.ochrePlaster);
    curb.name = uniqueName('amphi_outer_curb_wall');
    curb.castShadow = castShadows;
    curb.receiveShadow = true;
    group.add(curb);
  }

  // Ground base slab strictly inside way/737451255 at stage/floor datum (y = 0.24 m)
  const floorGeo = createExtrudedFootprintGeometry(innerCurbRing, 0.08, {
    baseY: 0.18,
    uvScale: 0.16,
  });
  if (floorGeo) {
    const floor = new THREE.Mesh(trackGeo(floorGeo), parkMats.blockPaver);
    floor.name = uniqueName('amphi_stage_apron_floor');
    floor.receiveShadow = true;
    group.add(floor);
  }

  // 2. Conservative 6-tier terraced grass-and-ochre-riser bowl stepping upward from the
  //    stage apron toward the north/east back rim (strictly inside exact OSM polygon!)
  const tierCount = 6;
  const maxStepHeight = 0.34;
  const stageBaseY = 0.26;
  const stepLightPositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];

  // Stage anchor sits toward the southwest-center side (opposite the straight north/east pergola wings A0->A1->A6)
  const stageAnchor: LocalPoint2D = {
    x: centroid.x - 5.2,
    z: centroid.z + 6.8,
  };

  for (let t = 0; t < tierCount; t++) {
    const fracOuter = t / tierCount; // 0 = outermost highest rim
    const fracInner = (t + 1) / tierCount;
    const outerInset = 0.45 + fracOuter * 11.4;
    const innerInset = 0.45 + fracInner * 11.4;

    const scaleTowardStage = (ring: readonly LocalPoint2D[], pull: number): LocalPoint2D[] =>
      ring.map((p) => {
        const dx = p.x - stageAnchor.x;
        const dz = p.z - stageAnchor.z;
        const len = Math.hypot(dx, dz) || 1;
        // Blend slightly less on the south stage-front arc so seating bowl stays wide near the back/east rim
        const isRearSide = dx > -2 || dz < 4;
        const effPull = isRearSide ? pull : pull * 0.42;
        const maxPull = Math.max(0.2, len - 4.2);
        const clamped = Math.min(effPull, maxPull);
        const pt = {
          x: p.x - (dx / len) * clamped,
          z: p.z - (dz / len) * clamped,
        };
        // Safety clamp: never drift outside exact amphiRing
        return pointInPolygonXZ(pt, innerCurbRing) ? pt : { x: p.x, z: p.z };
      });

    const ringOut = t === 0 ? innerCurbRing : scaleTowardStage(innerCurbRing, outerInset);
    const ringIn = scaleTowardStage(innerCurbRing, innerInset);
    const tierTopY = stageBaseY + (tierCount - t) * maxStepHeight;
    const tierBottomY = Math.max(0.2, tierTopY - maxStepHeight - 0.14);

    // Green grass seating tread band (matching Photos 1 & 2)
    const treadGeo = createAnnularRingBandGeometry(ringOut, ringIn, tierBottomY, tierTopY, 0.18);
    if (treadGeo) {
      const tread = new THREE.Mesh(trackGeo(treadGeo), parkMats.amphiGrassStep);
      tread.name = uniqueName(`amphi_grass_tier_${t}`);
      tread.receiveShadow = true;
      tread.castShadow = false;
      group.add(tread);
    }

    // Crisp yellow-ochre plastered riser lip along the inner drop edge of every tier
    const riserBack = insetPolygonRingXZ(ringIn, -0.34);
    const safeRiserBack = riserBack.map((p, idx) =>
      pointInPolygonXZ(p, amphiRing) ? p : ringIn[idx],
    );
    const riserGeo = createAnnularRingBandGeometry(
      safeRiserBack,
      ringIn,
      tierBottomY,
      tierTopY + 0.04,
      0.32,
    );
    if (riserGeo) {
      const riser = new THREE.Mesh(trackGeo(riserGeo), parkMats.ochrePlaster);
      riser.name = uniqueName(`amphi_ochre_riser_${t}`);
      riser.castShadow = castShadows;
      riser.receiveShadow = true;
      group.add(riser);
    }

    // Sample recessed warm amber step-light positions along even/odd tiers facing the bowl
    for (let i = 0; i < ringIn.length; i += 3) {
      const a = ringIn[i];
      const b = ringIn[(i + 1) % ringIn.length];
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      if (Math.hypot(dx, dz) < 1.2) continue;
      stepLightPositions.push({
        x: mx,
        y: tierTopY - maxStepHeight * 0.45,
        z: mz,
        yaw: Math.atan2(dx, dz),
      });
    }
  }

  // Instanced recessed warm amber step lights embedded inside ochre risers (Photos 1 & 2)
  if (stepLightPositions.length > 0) {
    const lightGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.14, 0.16));
    const lightInst = new THREE.InstancedMesh(
      lightGeo,
      parkMats.stepLightGlow,
      stepLightPositions.length,
    );
    lightInst.name = uniqueName('amphi_riser_step_lights');
    const dummy = new THREE.Object3D();
    stepLightPositions.forEach((lp, idx) => {
      dummy.position.set(lp.x, lp.y, lp.z);
      dummy.rotation.set(0, lp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lightInst.setMatrixAt(idx, dummy.matrix);
    });
    lightInst.instanceMatrix.needsUpdate = true;
    lightInst.computeBoundingSphere();
    group.add(lightInst);
  }

  // 3. Rear dark steel/timber pergola colonnade on rusticated yellow-ochre square piers
  //    hugging the straight north-west back (A0->A1) and straight east wing (A5->A6)
  //    — aligned east so Empress Market Clock Tower sits behind the pergola as in Photo 1!
  const topRimY = stageBaseY + tierCount * maxStepHeight; // ~2.30 m
  const pergolaPierH = 1.65;
  const pergolaBeamY = topRimY + pergolaPierH + 0.14;
  const pierGeo = trackGeo(createBoxGeometryWorldUV(0.68, pergolaPierH, 0.68, 0.35));
  const pierBandGeo = trackGeo(createBoxGeometryWorldUV(0.78, 0.12, 0.78, 0.35));
  const pierCapGeo = trackGeo(createBoxGeometryWorldUV(0.84, 0.16, 0.84, 0.35));
  const pergGroup = new THREE.Group();
  pergGroup.name = uniqueName('amphi_rear_pergola');
  pergGroup.userData = {
    provisional: true,
    evidenceLevel: ['PHOTO-SUPPORTED', 'INFERRED'],
    notes: 'Dark-steel/timber pergola on ochre rusticated piers inspired by restoration photos; exact bay count and depth conservative.',
  };
  group.add(pergGroup);

  // Pick the two longest straight rear edges (north A0->A1 & east A5->A6) strictly inside polygon
  const edgeInfos = amphiRing
    .map((a, i) => {
      const b = amphiRing[(i + 1) % amphiRing.length];
      return { i, a, b, len: Math.hypot(b.x - a.x, b.z - a.z) };
    })
    .filter((e) => e.len >= 18)
    .sort((a, b) => b.len - a.len)
    .slice(0, 2);

  const amphiSign = signedAreaXZ(amphiRing) >= 0 ? 1 : -1;
  const pierMatrices: THREE.Matrix4[] = [];
  const bandMatrices: THREE.Matrix4[] = [];
  const capMatrices: THREE.Matrix4[] = [];
  const pergTmp = new THREE.Object3D();

  edgeInfos.forEach((edge, eIdx) => {
    const dx = edge.b.x - edge.a.x;
    const dz = edge.b.z - edge.a.z;
    const tx = dx / edge.len;
    const tz = dz / edge.len;
    // Inward unit normal pointing toward amphitheatre bowl
    const inX = -tz * amphiSign;
    const inZ = tx * amphiSign;
    const yaw = Math.atan2(tx, tz);
    const pergolaSpan = Math.min(edge.len - 2.6, 22.0);
    const midX = (edge.a.x + edge.b.x) * 0.5;
    const midZ = (edge.a.z + edge.b.z) * 0.5;
    const bayCount = Math.max(4, Math.round(pergolaSpan / 3.8));
    const pergolaDepth = 2.6;

    // Main outer/inner longitudinal dark beams
    const longBeamGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.28, pergolaSpan + 0.8));
    for (const dOff of [1.15, 1.15 + pergolaDepth]) {
      const beam = new THREE.Mesh(longBeamGeo, parkMats.pergolaDarkSteel);
      beam.name = uniqueName(`amphi_pergola_long_beam_${eIdx}`);
      beam.position.set(midX + inX * dOff, pergolaBeamY, midZ + inZ * dOff);
      beam.rotation.y = yaw;
      beam.castShadow = castShadows;
      pergGroup.add(beam);
    }

    // Transverse pergola roof rafters instanced per wing
    const rafterGeo = trackGeo(new THREE.BoxGeometry(pergolaDepth + 0.9, 0.16, 0.14));
    const rafterCount = Math.max(10, Math.floor(pergolaSpan / 0.85));
    const rafterInst = new THREE.InstancedMesh(rafterGeo, parkMats.pergolaDarkSteel, rafterCount + 1);
    rafterInst.name = uniqueName(`amphi_pergola_rafters_${eIdx}`);
    rafterInst.castShadow = castShadows;
    for (let r = 0; r <= rafterCount; r++) {
      const s = -pergolaSpan * 0.5 + (r / rafterCount) * pergolaSpan;
      const rx = midX + tx * s + inX * (1.15 + pergolaDepth * 0.5);
      const rz = midZ + tz * s + inZ * (1.15 + pergolaDepth * 0.5);
      pergTmp.position.set(rx, pergolaBeamY + 0.18, rz);
      pergTmp.rotation.set(0, yaw, 0);
      pergTmp.scale.set(1, 1, 1);
      pergTmp.updateMatrix();
      rafterInst.setMatrixAt(r, pergTmp.matrix);
    }
    rafterInst.instanceMatrix.needsUpdate = true;
    rafterInst.computeBoundingSphere();
    pergGroup.add(rafterInst);

    // Collect square rusticated yellow-ochre pier transforms
    for (let b = 0; b <= bayCount; b++) {
      const s = -pergolaSpan * 0.5 + (b / bayCount) * pergolaSpan;
      for (const dOff of [1.15, 1.15 + pergolaDepth]) {
        const px = midX + tx * s + inX * dOff;
        const pz = midZ + tz * s + inZ * dOff;
        if (!pointInPolygonXZ({ x: px, z: pz }, amphiRing)) continue;
        pergTmp.rotation.set(0, yaw, 0);
        pergTmp.scale.set(1, 1, 1);
        pergTmp.position.set(px, topRimY + pergolaPierH * 0.5 - 0.1, pz);
        pergTmp.updateMatrix();
        pierMatrices.push(pergTmp.matrix.clone());

        pergTmp.position.set(px, topRimY + pergolaPierH * 0.45 - 0.1, pz);
        pergTmp.updateMatrix();
        bandMatrices.push(pergTmp.matrix.clone());

        pergTmp.position.set(px, topRimY + pergolaPierH - 0.08, pz);
        pergTmp.updateMatrix();
        capMatrices.push(pergTmp.matrix.clone());
      }
    }
  });

  if (pierMatrices.length > 0) {
    const pInst = new THREE.InstancedMesh(pierGeo, parkMats.ochrePlaster, pierMatrices.length);
    pInst.name = uniqueName('amphi_pergola_piers');
    pInst.castShadow = castShadows;
    pInst.receiveShadow = true;
    const bInst = new THREE.InstancedMesh(pierBandGeo, parkMats.ochreTrim, bandMatrices.length);
    bInst.name = uniqueName('amphi_pergola_pier_bands');
    const cInst = new THREE.InstancedMesh(pierCapGeo, parkMats.ochreTrim, capMatrices.length);
    cInst.name = uniqueName('amphi_pergola_pier_caps');
    pierMatrices.forEach((m, idx) => pInst.setMatrixAt(idx, m));
    bandMatrices.forEach((m, idx) => bInst.setMatrixAt(idx, m));
    capMatrices.forEach((m, idx) => cInst.setMatrixAt(idx, m));
    pInst.instanceMatrix.needsUpdate = true;
    bInst.instanceMatrix.needsUpdate = true;
    cInst.instanceMatrix.needsUpdate = true;
    pInst.computeBoundingSphere();
    bInst.computeBoundingSphere();
    cInst.computeBoundingSphere();
    pergGroup.add(pInst, bInst, cInst);
  }

  // 4. JP-06A Google Maps-matched amphitheatre stage:
  //    Raised semicircular buff/ochre stage deck, twin 4-step flank stairs, and
  //    sculpted sweeping golden-ochre wave-arch backdrop shell wall facing the bowl!
  const safeStagePos = pointInPolygonXZ(stageAnchor, innerCurbRing) ? stageAnchor : centroid;
  const stageGroup = new THREE.Group();
  stageGroup.name = uniqueName('amphi_stage_pad_provisional');
  stageGroup.position.set(safeStagePos.x, 0.24, safeStagePos.z);
  // Orient stage face toward the terraced seating bowl (toward amphitheatre centroid)
  const faceDx = centroid.x - safeStagePos.x;
  const faceDz = centroid.z - safeStagePos.z;
  stageGroup.rotation.y = Math.atan2(faceDx, faceDz);
  stageGroup.userData = {
    provisional: true,
    evidenceLevel: ['PHOTO-SUPPORTED', 'INFERRED'],
    notes: 'Reconstructed from amphitheatre Google Maps photos: semicircular raised deck, twin side stairs & sweeping curved golden-ochre wave backdrop wall.',
  };
  group.add(stageGroup);

  const stageR = 5.45;
  const deckH = 0.56; // top at local y = 0.56 (world y = 0.80 m)

  // Semicircular raised stage deck extending forward (+Z toward seating bowl)
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-stageR, 0);
  const deckSegs = 28;
  for (let i = 0; i <= deckSegs; i++) {
    const ang = Math.PI - (i / deckSegs) * Math.PI;
    deckShape.lineTo(Math.cos(ang) * stageR, Math.sin(ang) * stageR);
  }
  deckShape.lineTo(stageR, -1.65);
  deckShape.lineTo(-stageR, -1.65);
  deckShape.closePath();

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: deckH, bevelEnabled: false });
  deckGeo.rotateX(Math.PI / 2);
  deckGeo.translate(0, deckH, 0);
  const dPos = deckGeo.getAttribute('position');
  const dUv = deckGeo.getAttribute('uv');
  if (dPos && dUv) {
    for (let i = 0; i < dPos.count; i++) {
      dUv.setXY(i, dPos.getX(i) * 0.26, dPos.getZ(i) * 0.26 + dPos.getY(i) * 0.26);
    }
    dUv.needsUpdate = true;
  }
  deckGeo.computeVertexNormals();
  const deckMesh = new THREE.Mesh(trackGeo(deckGeo), parkMats.ochreTrim);
  deckMesh.name = uniqueName('amphi_stage_raised_deck');
  deckMesh.castShadow = castShadows;
  deckMesh.receiveShadow = true;
  stageGroup.add(deckMesh);

  // Subtle inset stage floor finish cap (warm buff paver slightly proud of apron)
  const capShape = new THREE.Shape();
  const capR = stageR - 0.34;
  capShape.moveTo(-capR, 0);
  for (let i = 0; i <= deckSegs; i++) {
    const ang = Math.PI - (i / deckSegs) * Math.PI;
    capShape.lineTo(Math.cos(ang) * capR, Math.sin(ang) * capR);
  }
  capShape.lineTo(capR, -1.35);
  capShape.lineTo(-capR, -1.35);
  capShape.closePath();
  const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: 0.04, bevelEnabled: false });
  capGeo.rotateX(Math.PI / 2);
  capGeo.translate(0, deckH + 0.04, 0);
  const capPos = capGeo.getAttribute('position');
  const capUv = capGeo.getAttribute('uv');
  if (capPos && capUv) {
    for (let i = 0; i < capPos.count; i++) {
      capUv.setXY(i, capPos.getX(i) * 0.22, capPos.getZ(i) * 0.22);
    }
    capUv.needsUpdate = true;
  }
  capGeo.computeVertexNormals();
  const capMesh = new THREE.Mesh(trackGeo(capGeo), parkMats.blockPaver);
  capMesh.name = uniqueName('amphi_stage_floor_cap');
  capMesh.receiveShadow = true;
  stageGroup.add(capMesh);

  // Twin 4-step access stairs on left and right stage shoulders (matching unnamed__5 photo)
  const stairParts: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1] as const) {
    for (let s = 0; s < 4; s++) {
      const h = ((4 - s) / 4) * deckH;
      const step = createBoxGeometryWorldUV(1.55, h, 0.38, 0.35);
      step.translate(dir * (stageR - 0.95), h * 0.5, 0.22 + s * 0.36);
      stairParts.push(step);
    }
  }
  const mergedStairs = mergeNormalizedGeometries(stairParts);
  if (mergedStairs) {
    const stairMesh = new THREE.Mesh(trackGeo(mergedStairs), parkMats.ochreTrim);
    stairMesh.name = uniqueName('amphi_stage_side_stairs');
    stairMesh.castShadow = castShadows;
    stairMesh.receiveShadow = true;
    stageGroup.add(stairMesh);
  }

  // Sculpted sweeping golden-ochre wave-arch backdrop wall along rear (-Z) edge
  const waveShape = new THREE.Shape();
  const wHalf = stageR + 0.15;
  waveShape.moveTo(-wHalf, 0);
  const wSamples = 32;
  for (let i = 0; i <= wSamples; i++) {
    const u = i / wSamples; // 0 = left (-wHalf), 1 = right (+wHalf)
    const x = -wHalf + u * wHalf * 2;
    // Asymmetric sweeping wave silhouette matching Google Maps amphitheatre stage photo
    const mainArch = Math.pow(Math.sin(Math.min(1, u * 1.18) * Math.PI), 1.25) * 2.95;
    const rightTail = (1 - u) * 0.15 + Math.pow(u, 2.0) * 0.22;
    const y = deckH + 0.24 + mainArch + rightTail;
    waveShape.lineTo(x, y);
  }
  waveShape.lineTo(wHalf, 0);
  waveShape.closePath();

  const waveGeo = new THREE.ExtrudeGeometry(waveShape, {
    depth: 0.48,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  waveGeo.translate(0, 0, -1.65);
  const wPos = waveGeo.getAttribute('position');
  const wUv = waveGeo.getAttribute('uv');
  if (wPos && wUv) {
    for (let i = 0; i < wPos.count; i++) {
      wUv.setXY(i, wPos.getX(i) * 0.22, wPos.getY(i) * 0.22);
    }
    wUv.needsUpdate = true;
  }
  waveGeo.computeVertexNormals();
  const waveMesh = new THREE.Mesh(trackGeo(waveGeo), parkMats.ochrePlaster);
  waveMesh.name = uniqueName('amphi_stage_wave_backdrop_wall');
  waveMesh.castShadow = castShadows;
  waveMesh.receiveShadow = true;
  stageGroup.add(waveMesh);

  return group;
}

/**
 * Reconstructs Jahangir Park (`way/313212947`) geographic site, grounds, recovered
 * amphitheatre (`way/737451255`), perimeter walls/gates, continuous paver walkways,
 * collision-free Neem trees, Victorian 3-globe lamp posts, and park benches (JP-02).
 */
export function buildJahangirParkSite(
  lu: ProcessedLandUse,
  dataset: ProcessedMapDataset,
  sharedMaterials: HeritageMaterials,
  castShadows: boolean,
  options: JahangirParkBuildOptions = {},
): JahangirParkBuildResult {
  const parkMaterials = new JahangirParkMaterials(options.anisotropy ?? 8, options.textureSize ?? 1024);
  const geometries: THREE.BufferGeometry[] = [];
  const uniqueName = makeUniqueNameFactory();
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    baseName: string,
    cast: boolean = castShadows,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = uniqueName(baseName);
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  const unnamedBuilding = dataset.buildings.find((b) => b.osmId === JAHANGIR_UNNAMED_BUILDING_OSM_ID);
  const adjacentNotchBuilding = dataset.buildings.find(
    (b) => b.osmId === JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID,
  );

  const sitePlan = buildJahangirParkSitePlan(
    lu.pointsLocal,
    dataset.metadata.originWgs84,
    unnamedBuilding,
    adjacentNotchBuilding,
    dataset.roads,
  );

  const group = new THREE.Group();
  group.name = 'hero_jehangir_park';
  group.userData = {
    osmId: JAHANGIR_PARK_OSM_ID,
    stage: 'JP-05',
    jp05LandscapeUpgraded: true,
    sitePlan,
    evidenceManifest: JAHANGIR_PARK_EVIDENCE_MANIFEST,
    fountainHooks: sitePlan.fountainHooks,
    jp02CameraPresets: sitePlan.cameraPresets,
    jp05CameraPresets: [] as JahangirParkCameraPreset[],
    stage1GateCameraPresets: [] as JahangirParkCameraPreset[],
    stage2AmphiCameraPresets: [] as JahangirParkCameraPreset[],
    stage3PerimeterCameraPresets: [] as JahangirParkCameraPreset[],
    stage4GroundsCameraPresets: [] as JahangirParkCameraPreset[],
    placedAssets: [] as PlacedParkAssetPoint[],
    landscapeAssets: [] as PlacedLandscapeAssetPoint[],
  };

  const clean = sitePlan.parkRing;
  if (clean.length < 3) {
    return {
      group,
      geometries,
      extraMaterials: parkMaterials.getAllMaterials(),
      parkMaterials,
      sitePlan,
      worldNightLightAnchors: [],
      setNightFactor: (nf) => parkMaterials.setNightFactor(nf),
      stats: {
        parkAreaSqMeters: 0,
        amphitheatreAreaSqMeters: 0,
        adjacentNotchOverlapAreaSqMeters: 0,
        mackenzieIntersectsProtected: false,
        gateCount: 0,
        pathCount: 0,
        treeCount: 0,
        limewashTreeCount: 0,
        palmCount: 0,
        hedgeCount: 0,
        ixoraBedCount: 0,
        grassTuftCount: 0,
        lampFootingCount: 0,
        benchPadCount: 0,
        benchCount: 0,
        lampCount: 0,
        highMastTowerCount: 0,
        kioskStallCount: 0,
        dinosaurCount: 0,
        litterBinCount: 0,
        wayfindingSignCount: 0,
        suppressedFountainCount: sitePlan.fountainHooks.length,
        drawCallCount: 0,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 1. Base Park Turf Slab (exact unaltered 15-vertex open OSM polygon, y=0..0.20 m)
  // ---------------------------------------------------------------------------
  const turfGeo = createExtrudedFootprintGeometry(clean, 0.2, {
    baseY: 0.0,
    uvScale: 0.085,
  });
  if (turfGeo) {
    if (!turfGeo.getAttribute('uv1') && turfGeo.getAttribute('uv')) {
      turfGeo.setAttribute('uv1', turfGeo.getAttribute('uv').clone());
    }
    group.add(makeMesh(trackGeo(turfGeo), parkMaterials.lawnTurf, 'jehangir_park_turf', false));
  }

  // Perimeter planting soil bed hugging inner wall edge + concrete edging + brick trim
  const soilInnerRing = insetPolygonRingXZ(sitePlan.wallRing, 1.45);
  const soilBorderGeo = createAnnularRingBandGeometry(
    sitePlan.wallRing,
    soilInnerRing,
    0.19,
    0.214,
    0.24,
  );
  if (soilBorderGeo) {
    if (!soilBorderGeo.getAttribute('uv1') && soilBorderGeo.getAttribute('uv')) {
      soilBorderGeo.setAttribute('uv1', soilBorderGeo.getAttribute('uv').clone());
    }
    group.add(
      makeMesh(trackGeo(soilBorderGeo), parkMatsOrFallback(parkMaterials.soilBorder), 'jehangir_perimeter_soil_border', false),
    );
  }
  const soilEdgeInnerRing = insetPolygonRingXZ(soilInnerRing, 0.18);
  const soilEdgeGeo = createAnnularRingBandGeometry(
    soilInnerRing,
    soilEdgeInnerRing,
    0.175,
    0.248,
    0.34,
  );
  if (soilEdgeGeo) {
    if (!soilEdgeGeo.getAttribute('uv1') && soilEdgeGeo.getAttribute('uv')) {
      soilEdgeGeo.setAttribute('uv1', soilEdgeGeo.getAttribute('uv').clone());
    }
    group.add(
      makeMesh(trackGeo(soilEdgeGeo), parkMaterials.concreteKerb, 'jehangir_perimeter_soil_edging', false),
    );
  }
  const soilBrickInnerRing = insetPolygonRingXZ(soilEdgeInnerRing, 0.14);
  const soilBrickGeo = createAnnularRingBandGeometry(
    soilEdgeInnerRing,
    soilBrickInnerRing,
    0.18,
    0.228,
    0.42,
  );
  if (soilBrickGeo) {
    if (!soilBrickGeo.getAttribute('uv1') && soilBrickGeo.getAttribute('uv')) {
      soilBrickGeo.setAttribute('uv1', soilBrickGeo.getAttribute('uv').clone());
    }
    group.add(
      makeMesh(trackGeo(soilBrickGeo), parkMaterials.paverBorder, 'jehangir_perimeter_soil_brick_trim', false),
    );
  }

  // ---------------------------------------------------------------------------
  // 2. Road-Aware External Sidewalk Apron (clamped to never obstruct active roads
  //    and strictly skipped along the way/734623786 adjacent building notch!)
  // ---------------------------------------------------------------------------
  const parkSign = signedAreaXZ(clean) >= 0 ? 1 : -1;
  const sidewalkApronSegments: Array<{
    midX: number;
    midZ: number;
    outX: number;
    outZ: number;
    len: number;
    safeW: number;
    apronTop: number;
    yaw: number;
  }> = [];

  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 2.2) continue;

    const mid = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
    if (
      sitePlan.adjacentNotchBuildingRing.length >= 3 &&
      distPointToRingXZ(mid, sitePlan.adjacentNotchBuildingRing) < 1.8
    ) {
      continue;
    }

    const tx = dx / len;
    const tz = dz / len;
    const outX = tz * parkSign;
    const outZ = -tx * parkSign;
    const sampleOut = { x: mid.x + outX * 0.5, z: mid.z + outZ * 0.5 };
    const roadClear = evaluateRoadClearanceAtPoint(sampleOut, dataset.roads, 2.2);
    const apronWidth = Math.min(roadClear.availableApronWidth, 2.1);
    if (apronWidth < 0.35) continue;

    const clearA = evaluateRoadClearanceAtPoint(
      { x: a.x + outX * 0.5, z: a.z + outZ * 0.5 },
      dataset.roads,
      2.2,
    ).availableApronWidth;
    const clearB = evaluateRoadClearanceAtPoint(
      { x: b.x + outX * 0.5, z: b.z + outZ * 0.5 },
      dataset.roads,
      2.2,
    ).availableApronWidth;
    const safeW = Math.min(apronWidth, clearA, clearB);
    if (safeW < 0.35) continue;

    const apronTop = Math.max(0.08, Math.min(0.145, roadClear.sidewalkY));
    const yaw = Math.atan2(outX, outZ);
    const slabGeo = trackGeo(createBoxGeometryWorldUV(Math.max(1, len - 0.15), apronTop, safeW, 0.35));
    if (!slabGeo.getAttribute('uv1') && slabGeo.getAttribute('uv')) {
      slabGeo.setAttribute('uv1', slabGeo.getAttribute('uv').clone());
    }
    const slab = makeMesh(slabGeo, parkMaterials.blockPaver, `jehangir_park_apron_${i}`, false);
    slab.position.set(
      mid.x + outX * (safeW * 0.5 - 0.04),
      apronTop * 0.5,
      mid.z + outZ * (safeW * 0.5 - 0.04),
    );
    slab.rotation.y = yaw;
    group.add(slab);

    sidewalkApronSegments.push({ midX: mid.x, midZ: mid.z, outX, outZ, len, safeW, apronTop, yaw });
  }

  // ---------------------------------------------------------------------------
  // 3. Stage 4 Showcase Herringbone Walkways, Terracotta Runners, Central Plaza
  //    Medallion, Entrance Courtyard Parterre Islands & Grounded Seating Terraces
  // ---------------------------------------------------------------------------
  const pathsGroup = new THREE.Group();
  pathsGroup.name = uniqueName('jehangir_paths_group');
  pathsGroup.userData = {
    stage: 'JP-STAGE4-GROUNDS',
    stage4GroundsUpgraded: true,
  };
  group.add(pathsGroup);

  const builtGrounds = buildShowcaseGroundsAndParterres(
    pathsGroup,
    sitePlan.paths,
    sitePlan.parkFrame,
    sitePlan.gates.find((g) => g.isMainTripleArch) ?? null,
    sitePlan.wallRing,
    [
      sitePlan.amphitheatreRing,
      sitePlan.unnamedBuildingRing,
      sitePlan.adjacentNotchBuildingRing,
    ],
    sidewalkApronSegments,
    {
      parkMats: parkMaterials,
      castShadows,
      trackGeo,
      uniqueName,
      createPathRibbon: createPathRibbonGeometry,
      createPathFlankingKerbs: createPathFlankingKerbsGeometry,
      createAnnularBand: createAnnularRingBandGeometry,
    },
  );
  const stage4GroundsCameraPresets = builtGrounds.cameraPresets;

  // ---------------------------------------------------------------------------
  // 4. Stage 3 Showcase Perimeter Dwarf Wall, Molded Piers, Ornamental
  //    Iron Railings & Secondary Gates (Main Gate stays Stage 1!)
  // ---------------------------------------------------------------------------
  const wallGroup = new THREE.Group();
  wallGroup.name = uniqueName('jehangir_perimeter_wall_group');
  wallGroup.userData = {
    stage: 'JP-STAGE3-PERIMETER',
    stage3PerimeterUpgraded: true,
    groundedToBaseY: -0.04,
  };
  group.add(wallGroup);

  const wallRing = sitePlan.wallRing;
  const builtPerimeter = buildShowcasePerimeterAndSecondaryGates(
    wallGroup,
    wallRing,
    sitePlan.gates,
    polygonCentroidXZ(sitePlan.parkRing),
    {
      parkMats: parkMaterials,
      castShadows,
      trackGeo,
      uniqueName,
    },
  );
  const stage3PerimeterCameraPresets = builtPerimeter.cameraPresets;

  let stage1GateCameraPresets: JahangirParkCameraPreset[] = [];
  for (const gate of sitePlan.gates) {
    if (gate.isMainTripleArch) {
      stage1GateCameraPresets = buildShowcaseMainTripleArchGate(wallGroup, gate, {
        parkMats: parkMaterials,
        castShadows,
        trackGeo,
        uniqueName,
        createShrubGeo: createOrganicShrubGeometry,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Stage 2 Showcase Open-Air Amphitheatre (way/737451255)
  // ---------------------------------------------------------------------------
  const builtAmphi = buildShowcaseAmphitheatre(
    group,
    sitePlan.amphitheatreRing,
    sitePlan.amphitheatreCentroid,
    {
      parkMats: parkMaterials,
      castShadows,
      trackGeo,
      uniqueName,
      createShrubGeo: createOrganicShrubGeometry,
    },
  );
  const stage2AmphiCameraPresets = builtAmphi.cameraPresets;

  // ---------------------------------------------------------------------------
  // 6. Dedicated Evidence-Led Provisional Mackenzie Pavilion (JP-03)
  // ---------------------------------------------------------------------------
  const extraMaterials: THREE.Material[] = [...parkMaterials.getAllMaterials()];
  let mackenzieCameraPresets: MackenziePavilionCameraPreset[] = [];
  if (
    options.includeProvisionalMackenziePavilion !== false &&
    !sitePlan.mackenzieIntersectsProtected
  ) {
    const builtPav = buildMackenziePavilion({
      centerX: sitePlan.parkFrame.centerX,
      centerZ: sitePlan.parkFrame.centerZ,
      groundY: 0.24,
      yawRadians: sitePlan.parkFrame.yawRadians,
      castShadows,
      anisotropy: options.anisotropy,
      textureSize: options.textureSize,
      minClearanceToWay737451254Meters: sitePlan.mackenzieMinClearanceToB737,
      minClearanceToWay737451255Meters: sitePlan.mackenzieMinClearanceToAmphi,
    });
    group.add(builtPav.group);
    geometries.push(...builtPav.geometries);
    extraMaterials.push(...builtPav.extraMaterials);
    mackenzieCameraPresets = builtPav.cameraPresets;
  }
  (group.userData as Record<string, unknown>).mackenzieCameraPresets = mackenzieCameraPresets;

  // ---------------------------------------------------------------------------
  // 7. Stage 5 Showcase Botanicals (Phase A): Furrowed Neem Trees with 84-card
  //    branch canopies + sculpted limewash collars + brick tree-pit collars +
  //    diamond-scar Coastal Date Palms with crown skirts & 22-frond crowns
  // ---------------------------------------------------------------------------
  const placedAssets: PlacedParkAssetPoint[] = [];
  const landscapeAssets: PlacedLandscapeAssetPoint[] = [];

  const isClearOfProtected = (pt: LocalPoint2D, bMargin: number, aMargin: number, nMargin: number): boolean => {
    if (
      sitePlan.unnamedBuildingRing.length >= 3 &&
      (pointInPolygonXZ(pt, sitePlan.unnamedBuildingRing) ||
        distPointToRingXZ(pt, sitePlan.unnamedBuildingRing) < bMargin)
    ) {
      return false;
    }
    if (
      sitePlan.amphitheatreRing.length >= 3 &&
      (pointInPolygonXZ(pt, sitePlan.amphitheatreRing) ||
        distPointToRingXZ(pt, sitePlan.amphitheatreRing) < aMargin)
    ) {
      return false;
    }
    if (
      sitePlan.adjacentNotchBuildingRing.length >= 3 &&
      (pointInPolygonXZ(pt, sitePlan.adjacentNotchBuildingRing) ||
        distPointToRingXZ(pt, sitePlan.adjacentNotchBuildingRing) < nMargin)
    ) {
      return false;
    }
    return true;
  };

  const frame = sitePlan.parkFrame;
  const botanicalCtx = {
    parkMats: parkMaterials,
    castShadows,
    trackGeo,
    uniqueName,
    createShrubGeo: createOrganicShrubGeometry,
  };
  const treeResult = buildShowcaseTreesAndPalms(
    group,
    sitePlan,
    isClearOfProtected,
    placedAssets,
    landscapeAssets,
    botanicalCtx,
  );
  const { treePositions, palmPositions, limewashTreeCount } = treeResult;

  // ---------------------------------------------------------------------------
  // 8. Composite Victorian 3-Globe Lamp Posts & Stone/Timber Park Benches
  //    (strictly along walkway margins, grounded on precast concrete footings)
  // ---------------------------------------------------------------------------
  // Stage 7 upgraded fluted cast-iron Victorian lamps & forged iron / 5-slat teak benches
  const rawLampGeos = createUpgradedLampGeometries();
  const lampGeos = {
    footingGeo: trackGeo(rawLampGeos.footingGeo),
    baseGeo: trackGeo(rawLampGeos.baseGeo),
    shaftGeo: trackGeo(rawLampGeos.shaftGeo),
    collarGeo: trackGeo(rawLampGeos.collarGeo),
    armGeo: trackGeo(rawLampGeos.armGeo),
    globeGeo: trackGeo(rawLampGeos.globeGeo),
    finialGeo: trackGeo(rawLampGeos.finialGeo),
  };

  const rawBenchGeos = createUpgradedBenchGeometries();
  const benchPadGeo = trackGeo(rawBenchGeos.padGeo);
  const benchSeatGeo = trackGeo(rawBenchGeos.seatGeo);
  const benchBackGeo = trackGeo(rawBenchGeos.backGeo);
  const benchLegGeo = trackGeo(rawBenchGeos.legGeo);

  const lampPoints: LocalPoint2D[] = [];
  const benchPoints: LocalPoint2D[] = [];
  const benchTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  const lampAnchors: NightLightAnchor[] = [];

  const isPropClear = (pt: LocalPoint2D, pathSkipId: string, minOtherPathClear: number): boolean => {
    if (!pointInPolygonXZ(pt, wallRing)) return false;
    if (distPointToRingXZ(pt, wallRing) < 2.2) return false;
    if (!isClearOfProtected(pt, 1.4, 1.2, 1.8)) return false;
    if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 4.5)) return false;
    if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 2.8)) return false;
    if (palmPositions.some((pp) => Math.hypot(pt.x - pp.x, pt.z - pp.z) < 2.3)) return false;
    for (const p of sitePlan.paths) {
      if (p.id === pathSkipId) continue;
      if (distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + minOtherPathClear) return false;
    }
    return true;
  };

  const propHostPaths = sitePlan.paths.filter(
    (p) =>
      p.id === 'jp_path_central_ring' ||
      p.id === 'jp_path_amphi_promenade' ||
      p.id === 'jp_path_perimeter_loop',
  );

  for (const p of propHostPaths) {
    const stepLen = p.id === 'jp_path_perimeter_loop' ? 22 : 13;
    for (let i = 0; i < p.points.length - 1; i++) {
      const a = p.points[i];
      const b = p.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 2.0) continue;
      const steps = Math.max(1, Math.floor(segLen / stepLen));
      const nx = -(b.z - a.z) / segLen;
      const nz = (b.x - a.x) / segLen;
      const pathYaw = Math.atan2(b.x - a.x, b.z - a.z);

      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const bx = a.x + (b.x - a.x) * t;
        const bz = a.z + (b.z - a.z) * t;
        const offDist = p.width * 0.5 + 0.92;
        const candA = { x: bx + nx * offDist, z: bz + nz * offDist };
        const candB = { x: bx - nx * offDist, z: bz - nz * offDist };
        const chosen = isPropClear(candA, p.id, 0.45)
          ? candA
          : isPropClear(candB, p.id, 0.45)
            ? candB
            : null;
        if (!chosen) continue;

        if (
          lampPoints.length < 24 &&
          lampPoints.every((lp) => Math.hypot(lp.x - chosen.x, lp.z - chosen.z) >= 19.0)
        ) {
          const idx = lampPoints.length;
          lampPoints.push(chosen);
          placedAssets.push({ name: `jehangir_lamp_post_${idx}`, x: chosen.x, z: chosen.z, kind: 'lamp' });
          if (idx % 2 === 0 && lampAnchors.length < 8) {
            lampAnchors.push({
              x: chosen.x,
              y: 4.55,
              z: chosen.z,
              colorHex: 0xffd089,
              maxIntensity: 26,
              distance: 28,
            });
          }
          continue;
        }

        if (
          benchPoints.length < 18 &&
          benchPoints.every((bp) => Math.hypot(bp.x - chosen.x, bp.z - chosen.z) >= 13.0) &&
          lampPoints.every((lp) => Math.hypot(lp.x - chosen.x, lp.z - chosen.z) >= 3.2)
        ) {
          const bIdx = benchPoints.length;
          benchPoints.push(chosen);
          benchTransforms.push({ x: chosen.x, z: chosen.z, yaw: pathYaw });
          if (bIdx === 0) {
            const benchAnchor = new THREE.Group();
            benchAnchor.name = uniqueName('jehangir_bench_0');
            benchAnchor.position.set(chosen.x, 0.24, chosen.z);
            benchAnchor.rotation.y = pathYaw;
            group.add(benchAnchor);
          }
          placedAssets.push({ name: `jehangir_bench_${bIdx}`, x: chosen.x, z: chosen.z, kind: 'bench' });
        }
      }
    }
  }

  // Emit instanced Victorian 3-globe lamps grounded on octagonal concrete plinths
  if (lampPoints.length > 0) {
    const nL = lampPoints.length;
    const footI = new THREE.InstancedMesh(lampGeos.footingGeo, parkMaterials.concreteKerb, nL);
    const baseI = new THREE.InstancedMesh(lampGeos.baseGeo, parkMaterials.ironGreen, nL);
    const shaftI = new THREE.InstancedMesh(lampGeos.shaftGeo, parkMaterials.ironGreen, nL);
    const collarI = new THREE.InstancedMesh(lampGeos.collarGeo, parkMaterials.ironGreen, nL);
    const armI = new THREE.InstancedMesh(lampGeos.armGeo, parkMaterials.ironGreen, nL);
    const finialI = new THREE.InstancedMesh(lampGeos.finialGeo, parkMaterials.ironGreen, nL);
    const globesI = new THREE.InstancedMesh(lampGeos.globeGeo, parkMaterials.lampGlow, nL * 3);
    footI.name = uniqueName('jehangir_lamp_footings');
    baseI.name = uniqueName('jehangir_lamp_bases');
    shaftI.name = uniqueName('jehangir_lamp_shafts');
    collarI.name = uniqueName('jehangir_lamp_collars');
    armI.name = uniqueName('jehangir_lamp_arms');
    finialI.name = uniqueName('jehangir_lamp_finials');
    globesI.name = uniqueName('jehangir_lamp_globes');
    const ptObj = new THREE.Object3D();
    lampPoints.forEach((lp, i) => {
      ptObj.rotation.set(0, 0, 0);
      ptObj.scale.set(1, 1, 1);
      ptObj.position.set(lp.x, 0.217, lp.z); ptObj.updateMatrix(); footI.setMatrixAt(i, ptObj.matrix);
      ptObj.position.set(lp.x, 0.244 + 0.42, lp.z); ptObj.updateMatrix(); baseI.setMatrixAt(i, ptObj.matrix);
      ptObj.position.set(lp.x, 0.244 + 2.42, lp.z); ptObj.updateMatrix(); shaftI.setMatrixAt(i, ptObj.matrix);
      ptObj.position.set(lp.x, 0.244 + 4.18, lp.z); ptObj.updateMatrix(); collarI.setMatrixAt(i, ptObj.matrix);
      ptObj.position.set(lp.x, 0.244 + 4.35, lp.z); ptObj.updateMatrix(); armI.setMatrixAt(i, ptObj.matrix);
      ptObj.position.set(lp.x, 0.244 + 5.08, lp.z); ptObj.updateMatrix(); finialI.setMatrixAt(i, ptObj.matrix);

      ptObj.position.set(lp.x, 0.244 + 4.78, lp.z); ptObj.scale.setScalar(1.0); ptObj.updateMatrix(); globesI.setMatrixAt(i * 3, ptObj.matrix);
      ptObj.position.set(lp.x - 0.56, 0.244 + 4.56, lp.z); ptObj.scale.setScalar(0.84); ptObj.updateMatrix(); globesI.setMatrixAt(i * 3 + 1, ptObj.matrix);
      ptObj.position.set(lp.x + 0.56, 0.244 + 4.56, lp.z); ptObj.scale.setScalar(0.84); ptObj.updateMatrix(); globesI.setMatrixAt(i * 3 + 2, ptObj.matrix);
    });
    for (const inst of [footI, baseI, shaftI, collarI, armI, finialI, globesI]) {
      if (inst === footI) inst.receiveShadow = true;
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }

  // Emit instanced stone/timber benches grounded on precast concrete stone pads
  if (benchTransforms.length > 0) {
    const nB = benchTransforms.length;
    const padI = new THREE.InstancedMesh(benchPadGeo, parkMaterials.concreteKerb, nB);
    const legI = new THREE.InstancedMesh(benchLegGeo, parkMaterials.ironGreen, nB * 2);
    const seatI = new THREE.InstancedMesh(benchSeatGeo, parkMaterials.timberBench, nB);
    const backI = new THREE.InstancedMesh(benchBackGeo, parkMaterials.timberBench, nB);
    padI.name = uniqueName('jehangir_bench_pads');
    legI.name = uniqueName('jehangir_bench_legs');
    seatI.name = uniqueName('jehangir_bench_seats');
    backI.name = uniqueName('jehangir_bench_backs');
    const parentObj = new THREE.Object3D();
    const childObj = new THREE.Object3D();
    const worldMat = new THREE.Matrix4();
    benchTransforms.forEach((bt, i) => {
      parentObj.position.set(bt.x, 0.24, bt.z);
      parentObj.rotation.set(0, bt.yaw, 0);
      parentObj.scale.set(1, 1, 1);
      parentObj.updateMatrix();

      childObj.rotation.set(0, 0, 0);
      childObj.position.set(0, -0.025, 0); childObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, childObj.matrix); padI.setMatrixAt(i, worldMat);

      childObj.position.set(-0.78, 0.21, 0); childObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, childObj.matrix); legI.setMatrixAt(i * 2, worldMat);

      childObj.position.set(0.78, 0.21, 0); childObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, childObj.matrix); legI.setMatrixAt(i * 2 + 1, worldMat);

      childObj.position.set(0, 0.46, 0); childObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, childObj.matrix); seatI.setMatrixAt(i, worldMat);

      childObj.position.set(0, 0.7, -0.22); childObj.rotation.set(-0.14, 0, 0); childObj.updateMatrix();
      worldMat.multiplyMatrices(parentObj.matrix, childObj.matrix); backI.setMatrixAt(i, worldMat);
    });
    for (const inst of [padI, legI, seatI, backI]) {
      if (inst === padI) inst.receiveShadow = true;
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }

  // ---------------------------------------------------------------------------
  // 9. Stage 5 Showcase Botanicals (Phase B): Clipped Hedges + Protruding Leafy
  //    Sprig Cards, Coral-Red Ixora Flower Beds + Blossom Cards, and 4-Plane Grass Tufts
  // ---------------------------------------------------------------------------
  const shrubResult = buildShowcaseShrubsAndTufts(
    group,
    sitePlan,
    treeResult,
    benchPoints,
    lampPoints,
    isClearOfProtected,
    landscapeAssets,
    botanicalCtx,
  );
  const {
    hedgeCount,
    ixoraBedCount,
    grassTuftCount,
    cameraPresets: stage5BotanicalsCameraPresets,
  } = shrubResult;

  // ---------------------------------------------------------------------------
  // 10. Dedicated JP-05 Landscape & Environmental Inspection Camera Presets (8 views)
  // ---------------------------------------------------------------------------
  const mainGate = sitePlan.gates.find((g) => g.isMainTripleArch);
  const b737Center =
    sitePlan.unnamedBuildingRing.length >= 3
      ? {
          x: sitePlan.unnamedBuildingRing.reduce((s, p) => s + p.x, 0) / sitePlan.unnamedBuildingRing.length,
          z: sitePlan.unnamedBuildingRing.reduce((s, p) => s + p.z, 0) / sitePlan.unnamedBuildingRing.length,
        }
      : { x: frame.centerX - 40, z: frame.centerZ + 12 };
  const sampleTree = treePositions[0] ?? { x: frame.centerX + 26, z: frame.centerZ + 12 };
  const samplePalm = palmPositions[0] ?? sampleTree;
  const jp05CameraPresets: JahangirParkCameraPreset[] = [
    {
      id: 'jp05_elevated_overview',
      label: 'JP-05 Elevated Park Overview',
      position: [frame.centerX + 95, 78, frame.centerZ + 115],
      target: [frame.centerX, 2, frame.centerZ],
      fov: 48,
      notes: 'Full park polygon, lawns, circulation kerbs, Neem/Palm canopy balance, amphitheatre, aviary & pavilion.',
    },
    {
      id: 'jp05_entrance_walkthrough',
      label: 'JP-05 Main Gate Entrance',
      position: mainGate
        ? [mainGate.center.x + mainGate.outX * 16, 4.2, mainGate.center.z + mainGate.outZ * 16]
        : [frame.centerX + 80, 4.2, frame.centerZ],
      target: mainGate ? [mainGate.center.x, 2.8, mainGate.center.z] : [frame.centerX, 2.5, frame.centerZ],
      fov: 50,
      notes: 'Triple-arch gate, forecourt herringbone pavers, perimeter hedges & approach framing.',
    },
    {
      id: 'jp05_player_height_lawns',
      label: 'JP-05 Eye-Level Lawns',
      position: [frame.centerX + 28, 1.75, frame.centerZ + 32],
      target: [frame.centerX - 8, 2.2, frame.centerZ - 14],
      fov: 54,
      notes: 'Player-height Bermuda turf tonal variation, dry wear spots, Neem limewash trunks & palm silhouettes.',
    },
    {
      id: 'jp05_trees_vegetation_closeup',
      label: 'JP-05 Vegetation Close-Up',
      position: [sampleTree.x + 10, 3.0, sampleTree.z + 10],
      target: [sampleTree.x * 0.55 + samplePalm.x * 0.45, 2.4, sampleTree.z * 0.55 + samplePalm.z * 0.45],
      fov: 48,
      notes: 'Close inspection of layered Neem crown, limewash trunk collar, mulch ring, grass tufts & coastal palm.',
    },
    {
      id: 'jp05_path_paving_closeup',
      label: 'JP-05 Path & Kerb Detail',
      position: [frame.centerX + 18, 2.6, frame.centerZ + 14],
      target: [frame.centerX + 10, 0.25, frame.centerZ + 2],
      fov: 46,
      notes: 'Verifies unobstructed buff herringbone pavers, proud precast concrete flanking kerbs & turf contact.',
    },
    {
      id: 'jp05_amphitheatre_landscape',
      label: 'JP-05 Amphitheatre Landscape',
      position: [sitePlan.amphitheatreCentroid.x - 28, 9.5, sitePlan.amphitheatreCentroid.z + 30],
      target: [sitePlan.amphitheatreCentroid.x, 1.8, sitePlan.amphitheatreCentroid.z],
      fov: 50,
      notes: 'Terraced grass treads, ochre risers, dark-steel pergola & surrounding planting integration.',
    },
    {
      id: 'jp05_aviary_landscape',
      label: 'JP-05 Bird Aviary Setting',
      position: [b737Center.x + 42, 11.0, b737Center.z + 44],
      target: [b737Center.x, 5.0, b737Center.z],
      fov: 50,
      notes: 'JP-04C Bird Aviary seated cleanly inside collar walkway, palms, hedges & Neem framing.',
    },
    {
      id: 'jp05_mackenzie_landscape',
      label: 'JP-05 Mackenzie Pavilion Setting',
      position: [frame.centerX + 20, 4.4, frame.centerZ + 22],
      target: [frame.centerX, 2.8, frame.centerZ],
      fov: 48,
      notes: 'JP-03 pavilion plinth flush on central herringbone plaza framed by outer kerb ring & turf.',
    },
  ];

  // ---------------------------------------------------------------------------
  // 11–12. Stage 6 Showcase Structures: 5 High-Mast Stadium Floodlight Towers,
  //        3 Heritage Scalloped Red-and-White Vendor Kiosks & Park Utility Room
  // ---------------------------------------------------------------------------
  const structuresRes = buildShowcaseParkStructures(
    group,
    sitePlan,
    mainGate,
    treePositions,
    palmPositions,
    isClearOfProtected,
    {
      parkMats: parkMaterials,
      castShadows,
      trackGeo,
      uniqueName,
    },
  );
  const {
    highMastTowerCount,
    kioskStallCount,
    occupiedPoints: stage6OccupiedPoints,
    nightLightAnchors: stage6NightAnchors,
    cameraPresets: stage6StructuresCameraPresets,
  } = structuresRes;

  // ---------------------------------------------------------------------------
  // 13. Stage 7 Dinosaur Garden Sculptures (T-Rex, Triceratops, Brachiosaurus),
  //     Heritage Slatted Litter Bins & Fluted Directional Wayfinding Signposts
  // ---------------------------------------------------------------------------
  const stage7Res = buildStage7DinosAndFurniture(
    group,
    sitePlan,
    mainGate,
    treePositions,
    palmPositions,
    benchPoints,
    lampPoints,
    stage6OccupiedPoints,
    isClearOfProtected,
    {
      parkMats: parkMaterials,
      castShadows,
      trackGeo,
      uniqueName,
    },
  );
  const {
    dinosaurCount,
    dinosaurCenter,
    litterBinCount,
    wayfindingSignCount,
    cameraPresets: stage7DinosPropsCameraPresets,
  } = stage7Res;

  // ---------------------------------------------------------------------------
  // 14. Rich Park Detailing: RO Drinking Water Sabil (Kashi tiles), Quiet Lotus Basin,
  //     Twin Bougainvillea Pergolas, Sandstone Floral Urns, Victorian Bollards,
  //     Brass Heritage Plaques, Stone Chess Tables, Floral Arches & Park Pigeons
  // ---------------------------------------------------------------------------
  const richMaterials = new JahangirRichMaterials(
    Math.min(512, options.textureSize ?? 512),
    options.anisotropy ?? 4,
  );
  extraMaterials.push(...richMaterials.getAllMaterials());
  const richDetailsRes = buildJahangirRichDetails(
    group,
    sitePlan,
    mainGate,
    [...stage6OccupiedPoints, ...treePositions, ...palmPositions, ...benchPoints, ...lampPoints],
    isClearOfProtected,
    {
      richMats: richMaterials,
      castShadows,
      trackGeo,
      uniqueName,
    },
  );

  const applyLightsFactor = (nf: number) => {
    parkMaterials.setNightFactor(nf);
    richMaterials.setNightFactor(nf);
  };

  const interactiveRig = buildJahangirParkInteractiveRig({
    group,
    sitePlan,
    mainGate,
    benchTransforms,
    chessPts: richDetailsRes.chessPts ?? [],
    pergolaPts: richDetailsRes.pergolaPts ?? [],
    plaquePts: richDetailsRes.plaquePts ?? [],
    sabilPose: richDetailsRes.sabilPose ?? null,
    sabilTaps: richDetailsRes.sabilTaps ?? [],
    lotusBasinPt: richDetailsRes.lotusBasinPt ?? null,
    kioskTransforms: structuresRes.kioskTransforms ?? [],
    utilityCenter: structuresRes.utilityCenter ?? null,
    aviaryCenter: b737Center,
    dinosaurCenter,
    onTriggerParkBirds: () => richDetailsRes.triggerBirdFeedBoost?.(),
    onTriggerAviaryBirds: options.onTriggerAviaryBirds,
    applyLightsFactor,
  });

  // 4 curated Stage 8 Daylight / Golden-Hour / Night showcase review angles
  const stage8LightingCameraPresets: Array<
    JahangirParkCameraPreset & { recommendedTimeOfDay: 'afternoon' | 'goldenHour' | 'dusk' | 'night' }
  > = [
    {
      id: 'stage8_daylight_hero_gate',
      label: 'Stage 8 — Daylight Triple-Arch Gate',
      recommendedTimeOfDay: 'afternoon',
      position: mainGate
        ? [mainGate.center.x + mainGate.outX * 19, 4.8, mainGate.center.z + mainGate.outZ * 19]
        : [frame.centerX + 82, 4.8, frame.centerZ],
      target: mainGate
        ? [mainGate.center.x, 3.6, mainGate.center.z]
        : [frame.centerX, 3.2, frame.centerZ],
      fov: 48,
      notes: 'Balanced midday exposure keeping ochre plaster, 3D serif lettering & herringbone pavers crisp with zero highlight clipping.',
    },
    {
      id: 'stage8_golden_hour_panorama',
      label: 'Stage 8 — Golden-Hour Park Panorama',
      recommendedTimeOfDay: 'goldenHour',
      position: [frame.centerX + 76, 36, frame.centerZ + 92],
      target: [frame.centerX - 4, 2.5, frame.centerZ],
      fov: 48,
      notes: 'Low amber raking sun across Amphitheatre tiers, Mackenzie Pavilion, Neem canopies, and high-mast towers.',
    },
    {
      id: 'stage8_aviary_dinos_sunset',
      label: 'Stage 8 — Aviary & Dinosaur Garden Dusk',
      recommendedTimeOfDay: 'dusk',
      position: dinosaurCenter
        ? [dinosaurCenter.x + 15, 5.2, dinosaurCenter.z + 17]
        : [b737Center.x + 38, 10.0, b737Center.z + 36],
      target: dinosaurCenter
        ? [dinosaurCenter.x, 2.6, dinosaurCenter.z]
        : [b737Center.x, 5.4, b737Center.z],
      fov: 48,
      notes: 'Blue-hour contrast showcasing warm uplights against the sculpted dinosaurs and Bird Aviary steel frame.',
    },
    {
      id: 'stage8_night_lanterns_plaza',
      label: 'Stage 8 — Night Lanterns & Courtyard',
      recommendedTimeOfDay: 'night',
      position: [sitePlan.mackenzieCenter.x + 22, 4.8, sitePlan.mackenzieCenter.z + 24],
      target: [sitePlan.mackenzieCenter.x, 2.4, sitePlan.mackenzieCenter.z],
      fov: 50,
      notes: 'Night showcase verifying blooming Victorian 3-globe scroll-arm lamps, pavilion warm fill & high-mast cool LED glow.',
    },
  ];

  (group.userData as Record<string, unknown>).stage = 'JP-STAGE8-LIGHTING';
  (group.userData as Record<string, unknown>).jp06aArchitecturalUpgraded = true;
  (group.userData as Record<string, unknown>).stage1GateUpgraded = true;
  (group.userData as Record<string, unknown>).stage2AmphiUpgraded = true;
  (group.userData as Record<string, unknown>).stage3PerimeterUpgraded = true;
  (group.userData as Record<string, unknown>).stage4GroundsUpgraded = true;
  (group.userData as Record<string, unknown>).stage5BotanicalsUpgraded = true;
  (group.userData as Record<string, unknown>).stage6StructuresUpgraded = true;
  (group.userData as Record<string, unknown>).stage7DinosPropsUpgraded = true;
  (group.userData as Record<string, unknown>).stage8LightingBalanced = true;
  (group.userData as Record<string, unknown>).placedAssets = placedAssets;
  (group.userData as Record<string, unknown>).landscapeAssets = landscapeAssets;
  (group.userData as Record<string, unknown>).jp05CameraPresets = jp05CameraPresets;
  (group.userData as Record<string, unknown>).stage1GateCameraPresets = stage1GateCameraPresets;
  (group.userData as Record<string, unknown>).stage2AmphiCameraPresets = stage2AmphiCameraPresets;
  (group.userData as Record<string, unknown>).stage3PerimeterCameraPresets = stage3PerimeterCameraPresets;
  (group.userData as Record<string, unknown>).stage4GroundsCameraPresets = stage4GroundsCameraPresets;
  (group.userData as Record<string, unknown>).stage5BotanicalsCameraPresets = stage5BotanicalsCameraPresets;
  (group.userData as Record<string, unknown>).stage6StructuresCameraPresets = stage6StructuresCameraPresets;
  (group.userData as Record<string, unknown>).stage7DinosPropsCameraPresets = stage7DinosPropsCameraPresets;
  (group.userData as Record<string, unknown>).stage8LightingCameraPresets = stage8LightingCameraPresets;

  // Main gate + amphitheatre + high-mast stadium floodlights + utility room + pavilion + aviary + dinosaur garden + rich details
  const worldNightLightAnchors: NightLightAnchor[] = [
    ...lampAnchors,
    ...stage6NightAnchors,
    ...richDetailsRes.nightLightAnchors,
  ];
  if (mainGate) {
    worldNightLightAnchors.push({
      x: mainGate.center.x + mainGate.outX * 2.5,
      y: 5.0,
      z: mainGate.center.z + mainGate.outZ * 2.5,
      colorHex: 0xffc873,
      maxIntensity: 38,
      distance: 34,
    });
    // Flanking warm uplights grazing triple-arch pilasters & 3D serif lettering
    for (const side of [-1, 1] as const) {
      worldNightLightAnchors.push({
        x: mainGate.center.x + mainGate.outX * 3.8 + mainGate.outZ * side * 6.2,
        y: 1.6,
        z: mainGate.center.z + mainGate.outZ * 3.8 - mainGate.outX * side * 6.2,
        colorHex: 0xffbe68,
        maxIntensity: 24,
        distance: 22,
      });
    }
  }
  if (sitePlan.amphitheatreRing.length >= 3) {
    worldNightLightAnchors.push({
      x: sitePlan.amphitheatreCentroid.x,
      y: 4.0,
      z: sitePlan.amphitheatreCentroid.z,
      colorHex: 0xffbd64,
      maxIntensity: 34,
      distance: 42,
    });
  }
  // Mackenzie Pavilion warm amber lantern fill pooling across central compass medallion
  worldNightLightAnchors.push({
    x: sitePlan.mackenzieCenter.x,
    y: 4.6,
    z: sitePlan.mackenzieCenter.z,
    colorHex: 0xffca7a,
    maxIntensity: 30,
    distance: 32,
  });
  // Subtle perimeter wash catching Bird Aviary eaves & diamond wire mesh
  worldNightLightAnchors.push({
    x: b737Center.x,
    y: 11.2,
    z: b737Center.z,
    colorHex: 0xdcebff,
    maxIntensity: 28,
    distance: 44,
  });
  // Warm family-enclosure uplight highlighting T-Rex, Triceratops & Brachiosaurus silhouettes
  if (dinosaurCenter) {
    worldNightLightAnchors.push({
      x: dinosaurCenter.x,
      y: 4.8,
      z: dinosaurCenter.z,
      colorHex: 0xffcc88,
      maxIntensity: 26,
      distance: 26,
    });
  }

  let drawCallCount = 0;
  group.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.Mesh) drawCallCount += 1;
  });

  return {
    group,
    geometries,
    extraMaterials,
    parkMaterials,
    richMaterials,
    sitePlan,
    worldNightLightAnchors,
    interactiveRig,
    setNightFactor: (nf: number) => {
      applyLightsFactor(nf);
    },
    update: (elapsedSeconds: number, nightFactor: number = 0) => {
      richDetailsRes.update(elapsedSeconds, nightFactor);
      interactiveRig.update(nightFactor, elapsedSeconds);
    },
    stats: {
      parkAreaSqMeters: sitePlan.parkAreaSqMeters,
      amphitheatreAreaSqMeters: sitePlan.amphitheatreAreaSqMeters,
      adjacentNotchOverlapAreaSqMeters: sitePlan.adjacentNotchOverlapAreaSqMeters,
      mackenzieIntersectsProtected: sitePlan.mackenzieIntersectsProtected,
      gateCount: sitePlan.gates.length,
      pathCount: sitePlan.paths.length,
      treeCount: treePositions.length,
      limewashTreeCount,
      palmCount: palmPositions.length,
      hedgeCount,
      ixoraBedCount,
      grassTuftCount,
      lampFootingCount: lampPoints.length,
      benchPadCount: benchTransforms.length,
      benchCount: benchPoints.length,
      lampCount: lampPoints.length,
      highMastTowerCount,
      kioskStallCount,
      dinosaurCount,
      litterBinCount,
      wayfindingSignCount,
      suppressedFountainCount: sitePlan.fountainHooks.length,
      drawCallCount,
    },
  };
}

function parkMatsOrFallback(mat: THREE.Material): THREE.Material {
  return mat;
}
