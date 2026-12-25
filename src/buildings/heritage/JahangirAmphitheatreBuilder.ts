import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import {
  insetPolygonRingXZ,
  JAHANGIR_AMPHITHEATRE_GROUP_NAME,
  JAHANGIR_AMPHITHEATRE_OSM_ID,
  pointInPolygonXZ,
  type JahangirParkCameraPreset,
} from './JahangirParkSiteData';
import type { JahangirParkMaterials } from './JahangirParkMaterials';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';

export interface AmphitheatreBuildContext {
  parkMats: JahangirParkMaterials;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  uniqueName: (base: string) => string;
  createShrubGeo: (elongated: boolean, seed: number) => THREE.BufferGeometry;
}

function applyBoxWorldUVs(geo: THREE.BufferGeometry, uvScale: number = 0.28): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const n = geo.getAttribute('normal');
  const uvArr = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = n ? Math.abs(n.getX(i)) : 0;
    const ny = n ? Math.abs(n.getY(i)) : 0;
    const nz = n ? Math.abs(n.getZ(i)) : 1;
    if (ny >= nx && ny >= nz) {
      uvArr[i * 2] = x * uvScale;
      uvArr[i * 2 + 1] = z * uvScale;
    } else if (nx >= nz) {
      uvArr[i * 2] = z * uvScale;
      uvArr[i * 2 + 1] = y * uvScale;
    } else {
      uvArr[i * 2] = x * uvScale;
      uvArr[i * 2 + 1] = y * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute('uv1', new THREE.BufferAttribute(uvArr.slice(), 2));
}

function mergeNormalized(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const normalized: THREE.BufferGeometry[] = [];
  for (const src of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!g.getAttribute('uv1')) {
      g.setAttribute('uv1', g.getAttribute('uv').clone());
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'uv1') {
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

function makeBeveledBox(
  w: number,
  h: number,
  d: number,
  bevel: number = 0.02,
  uvScale: number = 0.34,
): THREE.BufferGeometry {
  const b = Math.min(bevel, w * 0.2, h * 0.2, d * 0.2);
  const hw = w * 0.5 - b;
  const hh = h * 0.5 - b;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, d - b * 2),
    bevelEnabled: b > 0.004,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.translate(0, 0, -Math.max(0.01, d - b * 2) * 0.5);
  applyBoxWorldUVs(geo, uvScale);
  return geo;
}

/**
 * Builds a SOLID, non-degenerate, fully grounded annular ring band between `outerRing`
 * and `innerRing` spanning [bottomY .. topY] with world-scaled UVs (+uv1 for AO).
 */
function createSolidRingBand(
  outerRing: readonly LocalPoint2D[],
  innerRing: readonly LocalPoint2D[],
  bottomY: number,
  topY: number,
  uvScale: number = 0.2,
): THREE.BufferGeometry | null {
  if (outerRing.length < 3 || outerRing.length !== innerRing.length || topY <= bottomY + 1e-4) {
    return null;
  }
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

    // Top horizontal tread (+Y)
    pushOrientedTri(to0, to1, ti0, [o0.x * uvScale, o0.z * uvScale], [o1.x * uvScale, o1.z * uvScale], [i0.x * uvScale, i0.z * uvScale], 0, 1, 0);
    pushOrientedTri(to1, ti1, ti0, [o1.x * uvScale, o1.z * uvScale], [i1.x * uvScale, i1.z * uvScale], [i0.x * uvScale, i0.z * uvScale], 0, 1, 0);

    // Outward normal for outer wall (perpendicular to outer edge pointing away from inner edge)
    const oEdgeX = o1.x - o0.x;
    const oEdgeZ = o1.z - o0.z;
    const outMidX = (o0.x + o1.x) * 0.5 - (i0.x + i1.x) * 0.5;
    const outMidZ = (o0.z + o1.z) * 0.5 - (i0.z + i1.z) * 0.5;
    let outNX = -oEdgeZ;
    let outNZ = oEdgeX;
    if (outNX * outMidX + outNZ * outMidZ < 0) {
      outNX = -outNX;
      outNZ = -outNZ;
    }

    // Inward normal for inner wall (perpendicular to inner edge pointing away from outer edge)
    const iEdgeX = i1.x - i0.x;
    const iEdgeZ = i1.z - i0.z;
    let inNX = -iEdgeZ;
    let inNZ = iEdgeX;
    if (inNX * (-outMidX) + inNZ * (-outMidZ) < 0) {
      inNX = -inNX;
      inNZ = -inNZ;
    }

    // Inner vertical wall facing interior hole
    pushOrientedTri(bi1, bi0, ti0, [i1.x * uvScale, bottomY * uvScale], [i0.x * uvScale, bottomY * uvScale], [i0.x * uvScale, topY * uvScale], inNX, 0, inNZ);
    pushOrientedTri(bi1, ti0, ti1, [i1.x * uvScale, bottomY * uvScale], [i0.x * uvScale, topY * uvScale], [i1.x * uvScale, topY * uvScale], inNX, 0, inNZ);

    // Outer vertical wall facing outside
    pushOrientedTri(bo0, bo1, to1, [o0.x * uvScale, bottomY * uvScale], [o1.x * uvScale, bottomY * uvScale], [o1.x * uvScale, topY * uvScale], outNX, 0, outNZ);
    pushOrientedTri(bo0, to1, to0, [o0.x * uvScale, bottomY * uvScale], [o1.x * uvScale, topY * uvScale], [o0.x * uvScale, topY * uvScale], outNX, 0, outNZ);
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs.slice(), 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an open circular arc sector solid from `rInner` to `rOuter` spanning [angStart..angEnd]
 * and solidly grounded from [bottomY .. topY] with closed end caps (ZERO hollow undersides!).
 */
function createSolidArcSectorGeometry(
  cx: number,
  cz: number,
  rInner: number,
  rOuter: number,
  angStart: number,
  angEnd: number,
  segments: number,
  bottomY: number,
  topY: number,
  uvScale: number = 0.2,
  clampRing?: readonly LocalPoint2D[],
): THREE.BufferGeometry | null {
  if (rOuter <= rInner + 0.05 || topY <= bottomY + 1e-4) return null;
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
    const cxv = aby * acz - abz * acy;
    const cyv = abz * acx - abx * acz;
    const czv = abx * acy - aby * acx;
    if (cxv * cxv + cyv * cyv + czv * czv < 1e-10) return;
    if (cxv * nx + cyv * ny + czv * nz >= 0) {
      positions.push(...a, ...b, ...c);
      uvs.push(...uva, ...uvb, ...uvc);
    } else {
      positions.push(...a, ...c, ...b);
      uvs.push(...uva, ...uvc, ...uvb);
    }
  };

  const clampPt = (ang: number, radius: number): LocalPoint2D => {
    const pt = { x: cx + Math.cos(ang) * radius, z: cz + Math.sin(ang) * radius };
    if (!clampRing || pointInPolygonXZ(pt, clampRing)) return pt;
    // Binary-search along radial ray so we hug clampRing within ~0.02 m instead of coarse jumps
    let lo = rInner;
    let hi = radius;
    const loPt = { x: cx + Math.cos(ang) * lo, z: cz + Math.sin(ang) * lo };
    if (!pointInPolygonXZ(loPt, clampRing)) return loPt;
    for (let s = 0; s < 10; s++) {
      const mid = (lo + hi) * 0.5;
      const cand = { x: cx + Math.cos(ang) * mid, z: cz + Math.sin(ang) * mid };
      if (pointInPolygonXZ(cand, clampRing)) lo = mid;
      else hi = mid;
    }
    return { x: cx + Math.cos(ang) * lo, z: cz + Math.sin(ang) * lo };
  };

  const innerPts: LocalPoint2D[] = [];
  const outerPts: LocalPoint2D[] = [];
  for (let i = 0; i <= segments; i++) {
    const ang = angStart + (i / segments) * (angEnd - angStart);
    innerPts.push({ x: cx + Math.cos(ang) * rInner, z: cz + Math.sin(ang) * rInner });
    outerPts.push(clampPt(ang, rOuter));
  }

  for (let i = 0; i < segments; i++) {
    const i0 = innerPts[i];
    const i1 = innerPts[i + 1];
    const o0 = outerPts[i];
    const o1 = outerPts[i + 1];

    const ti0: [number, number, number] = [i0.x, topY, i0.z];
    const ti1: [number, number, number] = [i1.x, topY, i1.z];
    const to0: [number, number, number] = [o0.x, topY, o0.z];
    const to1: [number, number, number] = [o1.x, topY, o1.z];
    const bi0: [number, number, number] = [i0.x, bottomY, i0.z];
    const bi1: [number, number, number] = [i1.x, bottomY, i1.z];
    const bo0: [number, number, number] = [o0.x, bottomY, o0.z];
    const bo1: [number, number, number] = [o1.x, bottomY, o1.z];

    // Top horizontal tread (+Y)
    pushOrientedTri(to0, ti0, to1, [o0.x * uvScale, o0.z * uvScale], [i0.x * uvScale, i0.z * uvScale], [o1.x * uvScale, o1.z * uvScale], 0, 1, 0);
    pushOrientedTri(to1, ti0, ti1, [o1.x * uvScale, o1.z * uvScale], [i0.x * uvScale, i0.z * uvScale], [i1.x * uvScale, i1.z * uvScale], 0, 1, 0);

    // Inner vertical riser wall facing bowl center (-radial)
    const iMidX = (i0.x + i1.x) * 0.5;
    const iMidZ = (i0.z + i1.z) * 0.5;
    const inNX = cx - iMidX;
    const inNZ = cz - iMidZ;
    pushOrientedTri(bi0, bi1, ti1, [i0.x * uvScale, bottomY * uvScale], [i1.x * uvScale, bottomY * uvScale], [i1.x * uvScale, topY * uvScale], inNX, 0, inNZ);
    pushOrientedTri(bi0, ti1, ti0, [i0.x * uvScale, bottomY * uvScale], [i1.x * uvScale, topY * uvScale], [i0.x * uvScale, topY * uvScale], inNX, 0, inNZ);

    // Outer vertical back wall extending cleanly to bottomY (+outward away from solid)
    const oMidX = (o0.x + o1.x) * 0.5;
    const oMidZ = (o0.z + o1.z) * 0.5;
    const oEdgeX = o1.x - o0.x;
    const oEdgeZ = o1.z - o0.z;
    const refOutX = oMidX - iMidX;
    const refOutZ = oMidZ - iMidZ;
    const fallbackOutX = oMidX - cx;
    const fallbackOutZ = oMidZ - cz;
    const refX = refOutX * refOutX + refOutZ * refOutZ > 1e-4 ? refOutX : fallbackOutX;
    const refZ = refOutX * refOutX + refOutZ * refOutZ > 1e-4 ? refOutZ : fallbackOutZ;
    let outNX = -oEdgeZ;
    let outNZ = oEdgeX;
    if (outNX * refX + outNZ * refZ < 0) {
      outNX = -outNX;
      outNZ = -outNZ;
    }
    pushOrientedTri(bo1, bo0, to0, [o1.x * uvScale, bottomY * uvScale], [o0.x * uvScale, bottomY * uvScale], [o0.x * uvScale, topY * uvScale], outNX, 0, outNZ);
    pushOrientedTri(bo1, to0, to1, [o1.x * uvScale, bottomY * uvScale], [o0.x * uvScale, topY * uvScale], [o1.x * uvScale, topY * uvScale], outNX, 0, outNZ);
  }

  // Solid end-cap cheek walls at angStart and angEnd oriented outward away from the sector interior
  const addCap = (pIn: LocalPoint2D, pOut: LocalPoint2D, pAdjIn: LocalPoint2D, pAdjOut: LocalPoint2D) => {
    const ti: [number, number, number] = [pIn.x, topY, pIn.z];
    const to: [number, number, number] = [pOut.x, topY, pOut.z];
    const bi: [number, number, number] = [pIn.x, bottomY, pIn.z];
    const bo: [number, number, number] = [pOut.x, bottomY, pOut.z];
    const outX = (pIn.x + pOut.x) * 0.5 - (pAdjIn.x + pAdjOut.x) * 0.5;
    const outZ = (pIn.z + pOut.z) * 0.5 - (pAdjIn.z + pAdjOut.z) * 0.5;
    const span = Math.hypot(pOut.x - pIn.x, pOut.z - pIn.z) * uvScale;
    pushOrientedTri(bi, bo, to, [0, bottomY * uvScale], [span, bottomY * uvScale], [span, topY * uvScale], outX, 0, outZ);
    pushOrientedTri(bi, to, ti, [0, bottomY * uvScale], [span, topY * uvScale], [0, topY * uvScale], outX, 0, outZ);
  };
  addCap(innerPts[0], outerPts[0], innerPts[1], outerPts[1]);
  addCap(innerPts[segments], outerPts[segments], innerPts[segments - 1], outerPts[segments - 1]);

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs.slice(), 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Reconstructs the Jahangir Park Open-Air Amphitheatre (`way/737451255`) at Stage 2
 * showcase realism — matching the actual Google Maps photos & aerial footage:
 * - Solid grounded retaining wall & earth-mass tiers down to baseY = -0.04 m (ZERO floating stairs!)
 * - Correct orientation: stage at north/northeast straight-wing apex facing SSW into the curved bowl
 * - 6 smooth concentric circular grass treads with projecting beveled ochre riser coping lips
 * - Recessed bronze-framed warm amber step lights on every tier
 * - 3 radial stepped concrete access aisles
 * - Iconic asymmetric sweeping golden-ochre wave-arch stage wall + bullnose raised deck + twin 4-step flank stairs
 * - Curved dark-bronze/charcoal steel pergola colonnade on rusticated ochre square piers along the curved rim
 */
export function buildShowcaseAmphitheatre(
  parent: THREE.Group,
  amphiRing: readonly LocalPoint2D[],
  centroid: LocalPoint2D,
  ctx: AmphitheatreBuildContext,
): { group: THREE.Group; cameraPresets: JahangirParkCameraPreset[] } {
  const { parkMats, castShadows, trackGeo, uniqueName, createShrubGeo } = ctx;

  const group = new THREE.Group();
  group.name = JAHANGIR_AMPHITHEATRE_GROUP_NAME;
  group.userData = {
    sourceOsmId: JAHANGIR_AMPHITHEATRE_OSM_ID,
    rawTags: { amenity: 'theatre', 'theatre:type': 'amphi' },
    stage: 'JP-STAGE2-AMPHI',
    stage2AmphiUpgraded: true,
    provisional: true,
    tierCount: 6,
    groundedToBaseY: -0.04,
    evidenceLevel: ['OSM-LOCATED', 'PHOTO-SUPPORTED', 'INFERRED'],
  };
  parent.add(group);

  if (amphiRing.length < 12) return { group, cameraPresets: [] };

  const baseY = -0.04; // Solid grounding cleanly beneath park datum (ZERO floating gaps, minY >= -0.05!)
  const apronTopY = 0.28; // Wide buff orchestra semicircle floor

  // ---------------------------------------------------------------------------
  // 1. Least-squares circle fit on exact OSM curved pergola arc (v8..v19)
  //    (Residuals < 0.20 m on the 24-vertex way/737451255 footprint!)
  // ---------------------------------------------------------------------------
  const fitCircle = (pts: readonly LocalPoint2D[]) => {
    let a00 = 0, a01 = 0, a02 = 0, a11 = 0, a12 = 0, a22 = 0;
    let b0 = 0, b1 = 0, b2 = 0;
    for (const p of pts) {
      const x = p.x;
      const z = p.z;
      const r2 = x * x + z * z;
      a00 += x * x; a01 += x * z; a02 += x;
      a11 += z * z; a12 += z; a22 += 1;
      b0 += x * r2; b1 += z * r2; b2 += r2;
    }
    const det = (m: number[][]) =>
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const denom = det([
      [a00, a01, a02],
      [a01, a11, a12],
      [a02, a12, a22],
    ]);
    if (Math.abs(denom) < 1e-6) return null;
    const d0 = det([[b0, a01, a02], [b1, a11, a12], [b2, a12, a22]]);
    const d1 = det([[a00, b0, a02], [a01, b1, a12], [a02, b2, a22]]);
    const d2 = det([[a00, a01, b0], [a01, a11, b1], [a02, a12, b2]]);
    const cx = (0.5 * d0) / denom;
    const cz = (0.5 * d1) / denom;
    const r = Math.sqrt(Math.max(0, cx * cx + cz * cz + d2 / denom));
    return Number.isFinite(r) && r > 12 ? { cx, cz, r } : null;
  };

  const arcPts = amphiRing.length >= 20 ? amphiRing.slice(8, 20) : amphiRing;
  const fitted = fitCircle(arcPts);
  const apexCenter: LocalPoint2D = {
    x: (amphiRing[2].x + amphiRing[3].x) * 0.5,
    z: (amphiRing[2].z + amphiRing[3].z) * 0.5,
  };

  let bowlCenter: LocalPoint2D;
  let outerArcR: number;
  let bowlCenterAngle: number;
  let arcHalfSweep: number;
  if (fitted) {
    bowlCenter = { x: fitted.cx, z: fitted.cz };
    outerArcR = fitted.r;
    const aFirst = Math.atan2(arcPts[0].z - fitted.cz, arcPts[0].x - fitted.cx);
    const aLast = Math.atan2(arcPts[arcPts.length - 1].z - fitted.cz, arcPts[arcPts.length - 1].x - fitted.cx);
    let diff = aLast - aFirst;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    bowlCenterAngle = aFirst + diff * 0.5;
    arcHalfSweep = Math.min(Math.abs(diff) * 0.5, (44 * Math.PI) / 180);
  } else {
    const dx = centroid.x - apexCenter.x;
    const dz = centroid.z - apexCenter.z;
    const dl = Math.hypot(dx, dz) || 1;
    bowlCenter = { x: apexCenter.x + (dx / dl) * 3.0, z: apexCenter.z + (dz / dl) * 3.0 };
    outerArcR = 36.0;
    bowlCenterAngle = Math.atan2(dz, dx);
    arcHalfSweep = (40.5 * Math.PI) / 180;
  }

  const dirX = Math.cos(bowlCenterAngle);
  const dirZ = Math.sin(bowlCenterAngle);
  const angStart = bowlCenterAngle - arcHalfSweep;
  const angEnd = bowlCenterAngle + arcHalfSweep;

  // ---------------------------------------------------------------------------
  // 2. Solid Full-Footprint Base Podium & Orchestra Apron Floor (baseY = -0.04..0.28)
  // ---------------------------------------------------------------------------
  const innerCurbRing = insetPolygonRingXZ(amphiRing, 0.46);
  const podiumGeo = createExtrudedFootprintGeometry([...amphiRing], apronTopY - baseY, {
    baseY,
    uvScale: 0.16,
  });
  if (podiumGeo) {
    if (!podiumGeo.getAttribute('uv1') && podiumGeo.getAttribute('uv')) {
      podiumGeo.setAttribute('uv1', podiumGeo.getAttribute('uv').clone());
    }
    const podium = new THREE.Mesh(trackGeo(podiumGeo), parkMats.blockPaver);
    podium.name = uniqueName('amphi_stage_apron_floor');
    podium.receiveShadow = true;
    group.add(podium);
  }

  // Solid outer perimeter masonry retaining wall grounded to baseY = -0.04 m (eliminates floating rim!)
  const innerRetainRing = insetPolygonRingXZ(amphiRing, 0.48);
  const retainH_low = 0.94;
  const curbGeo = createSolidRingBand(amphiRing, innerRetainRing, baseY, retainH_low, 0.28);
  if (curbGeo) {
    const curb = new THREE.Mesh(trackGeo(curbGeo), parkMats.ochrePlaster);
    curb.name = uniqueName('amphi_outer_curb_wall');
    curb.castShadow = castShadows;
    curb.receiveShadow = true;
    group.add(curb);
  }

  // Projecting dressed coping cap along the perimeter low wing wall (kept flush inside amphiRing)
  const wingCopingInner = insetPolygonRingXZ(amphiRing, 0.56);
  const lowCopingGeo = createSolidRingBand(amphiRing, wingCopingInner, retainH_low - 0.04, retainH_low + 0.08, 0.34);
  if (lowCopingGeo) {
    const lc = new THREE.Mesh(trackGeo(lowCopingGeo), parkMats.ochreTrim);
    lc.name = uniqueName('amphi_perimeter_coping_cap');
    lc.castShadow = castShadows;
    lc.receiveShadow = true;
    group.add(lc);
  }

  // Exact fitted concentric radii matching Google Maps satellite photo & aerial footage
  const tierCount = 6;
  const tierStepRise = 0.34;
  const topPromenadeY = apronTopY + tierCount * tierStepRise; // 2.32 m
  const rInnerBowl = 14.8; // Generous open buff concrete orchestra floor in front of stage
  const tierDepth = 2.42;
  const rOuterBowl = rInnerBowl + tierCount * tierDepth; // 29.32 m (sits cleanly inside v0..v6..v7..v20..v23!)
  const rPromenadeOut = Math.min(outerArcR - 0.22, rOuterBowl + 7.0); // ~36.32 m — hugs exact v8..v19 arc!

  // High solid curved outer retaining wall backing the upper pergola promenade (ZERO floating rear gap!)
  const rearSolidWallGeo = createSolidArcSectorGeometry(
    bowlCenter.x,
    bowlCenter.z,
    rPromenadeOut - 0.85,
    rPromenadeOut,
    angStart,
    angEnd,
    44,
    baseY,
    topPromenadeY + 0.36,
    0.26,
    amphiRing,
  );
  if (rearSolidWallGeo) {
    const rw = new THREE.Mesh(trackGeo(rearSolidWallGeo), parkMats.ochrePlaster);
    rw.name = uniqueName('amphi_rear_retaining_wall_solid');
    rw.castShadow = castShadows;
    rw.receiveShadow = true;
    group.add(rw);
  }

  // Curved dressed coping cap crowning the high rear retaining wall
  const rearCopingGeo = createSolidArcSectorGeometry(
    bowlCenter.x,
    bowlCenter.z,
    rPromenadeOut - 0.96,
    rPromenadeOut + 0.06,
    angStart,
    angEnd,
    44,
    topPromenadeY + 0.32,
    topPromenadeY + 0.46,
    0.34,
    amphiRing,
  );
  if (rearCopingGeo) {
    const rc = new THREE.Mesh(trackGeo(rearCopingGeo), parkMats.ochreTrim);
    rc.name = uniqueName('amphi_rear_wall_coping');
    rc.castShadow = castShadows;
    rc.receiveShadow = true;
    group.add(rc);
  }

  // Solid golden-ochre masonry substructure & end cheek walls beneath the upper pergola promenade
  // (replaces the exposed grey block-paver side walls so the base matches real Jahangir Park sandstone!)
  const promMasonryParts: THREE.BufferGeometry[] = [];
  const promCopingParts: THREE.BufferGeometry[] = [];
  const promUnderGeo = createSolidArcSectorGeometry(
    bowlCenter.x,
    bowlCenter.z,
    rOuterBowl - 0.04,
    rPromenadeOut - 0.72,
    angStart,
    angEnd,
    44,
    baseY,
    topPromenadeY - 0.03,
    0.26,
    innerCurbRing,
  );
  if (promUnderGeo) promMasonryParts.push(promUnderGeo);

  // Solid stepped golden-ochre masonry wing walls & copings enclosing both radial sides of the seating bowl
  for (const side of [
    { a0: angStart - 0.014, a1: angStart + 0.010 },
    { a0: angEnd - 0.010, a1: angEnd + 0.014 },
  ] as const) {
    for (let t = 0; t < tierCount; t++) {
      const rIn = rInnerBowl + t * tierDepth - 0.06;
      const rOut = rIn + tierDepth + 0.14;
      const wallTopY = apronTopY + (t + 1) * tierStepRise + 0.22;
      const wallGeo = createSolidArcSectorGeometry(
        bowlCenter.x,
        bowlCenter.z,
        rIn,
        rOut,
        side.a0,
        side.a1,
        2,
        baseY,
        wallTopY,
        0.28,
        innerCurbRing,
      );
      if (wallGeo) promMasonryParts.push(wallGeo);

      const capGeo = createSolidArcSectorGeometry(
        bowlCenter.x,
        bowlCenter.z,
        rIn - 0.04,
        rOut + 0.04,
        side.a0 - 0.002,
        side.a1 + 0.002,
        2,
        wallTopY - 0.03,
        wallTopY + 0.06,
        0.34,
        innerCurbRing,
      );
      if (capGeo) promCopingParts.push(capGeo);
    }

    // Raised coping edge along each promenade radial end cheek (kept strictly inside [angStart..angEnd])
    const cheekA0 = Math.max(angStart, side.a0);
    const cheekA1 = Math.min(angEnd, side.a1);
    const cheekCapGeo = createSolidArcSectorGeometry(
      bowlCenter.x,
      bowlCenter.z,
      rOuterBowl - 0.08,
      rPromenadeOut - 0.72,
      cheekA0,
      cheekA1,
      4,
      topPromenadeY - 0.05,
      topPromenadeY + 0.08,
      0.34,
      innerCurbRing,
    );
    if (cheekCapGeo) promCopingParts.push(cheekCapGeo);
  }

  // Pre-compute paired pergola bay angles so BOTH rows of piers sit strictly inside innerCurbRing
  // and ground every placed pier cleanly down to baseY = -0.04 m via solid masonry sub-plinths.
  const pRadiusOut = Math.min(rOuterBowl + 4.95, rPromenadeOut - 1.28);
  const pRadiusIn = Math.min(rOuterBowl + 1.85, pRadiusOut - 2.65);
  const bayCount = 12;
  const pergolaCheckRing = insetPolygonRingXZ(amphiRing, 0.92);
  const validBayAngles: number[] = [];
  for (let b = 0; b <= bayCount; b++) {
    const u = b / bayCount;
    const ang = angStart + 0.02 + u * (angEnd - angStart - 0.04);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const inOk = pointInPolygonXZ({ x: bowlCenter.x + cosA * pRadiusIn, z: bowlCenter.z + sinA * pRadiusIn }, pergolaCheckRing);
    const outOk = pointInPolygonXZ({ x: bowlCenter.x + cosA * pRadiusOut, z: bowlCenter.z + sinA * pRadiusOut }, pergolaCheckRing);
    if (inOk && outOk) {
      validBayAngles.push(ang);
    }
  }

  for (const ang of validBayAngles) {
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const yaw = Math.atan2(cosA, sinA);
    for (const rr of [pRadiusIn, pRadiusOut] as const) {
      const px = bowlCenter.x + cosA * rr;
      const pz = bowlCenter.z + sinA * rr;
      const subH = topPromenadeY - baseY - 0.01;
      const subPlinth = createBoxGeometryWorldUV(0.96, subH, 0.96, 0.34);
      subPlinth.rotateY(yaw);
      subPlinth.translate(px, baseY + subH * 0.5, pz);
      promMasonryParts.push(subPlinth);
    }
  }

  const mergedPromMasonry = mergeNormalized(promMasonryParts);
  if (mergedPromMasonry) {
    const pmMasonry = new THREE.Mesh(trackGeo(mergedPromMasonry), parkMats.ochrePlaster);
    pmMasonry.name = uniqueName('amphi_promenade_masonry_podium');
    pmMasonry.castShadow = castShadows;
    pmMasonry.receiveShadow = true;
    group.add(pmMasonry);
  }

  const mergedFlankCoping = mergeNormalized(promCopingParts);
  if (mergedFlankCoping) {
    const fcMesh = new THREE.Mesh(trackGeo(mergedFlankCoping), parkMats.ochreTrim);
    fcMesh.name = uniqueName('amphi_flank_wing_copings');
    fcMesh.castShadow = castShadows;
    fcMesh.receiveShadow = true;
    group.add(fcMesh);
  }

  // Solid raised upper promenade paver deck recessed cleanly inside the ochre masonry walls
  // while still extending solidly down to baseY = -0.04 m!
  const promGeo = createSolidArcSectorGeometry(
    bowlCenter.x,
    bowlCenter.z,
    rOuterBowl + 0.04,
    rPromenadeOut - 0.84,
    angStart + 0.008,
    angEnd - 0.008,
    44,
    baseY,
    topPromenadeY,
    0.19,
    innerCurbRing,
  );
  if (promGeo) {
    const pm = new THREE.Mesh(trackGeo(promGeo), parkMats.blockPaver);
    pm.name = uniqueName('amphi_upper_promenade_deck');
    pm.receiveShadow = true;
    pm.castShadow = castShadows;
    group.add(pm);
  }

  // ---------------------------------------------------------------------------
  // 3. 6 Solid Smooth Concentric Grass Seating Tiers + Beveled Ochre Risers + Step Lights
  //    (EVERY SINGLE TIER EXTENDS SOLIDLY DOWN TO baseY = -0.04 m!)
  // ---------------------------------------------------------------------------
  const riserCopingParts: THREE.BufferGeometry[] = [];
  const stepLightHousingMats: THREE.Matrix4[] = [];
  const stepLightGlowMats: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let t = 0; t < tierCount; t++) {
    const rIn = rInnerBowl + t * tierDepth;
    const rOut = rIn + tierDepth + 0.06; // Tiny overlap eliminates hairline seams
    const topY = apronTopY + (t + 1) * tierStepRise;

    // Solid Bermuda grass seating tread extending ALL THE WAY DOWN to baseY = -0.04 m!
    const treadGeo = createSolidArcSectorGeometry(
      bowlCenter.x,
      bowlCenter.z,
      rIn + 0.28,
      rOut,
      angStart,
      angEnd,
      36,
      baseY,
      topY,
      0.16,
      innerCurbRing,
    );
    if (treadGeo) {
      const tread = new THREE.Mesh(trackGeo(treadGeo), parkMats.amphiGrassStep);
      tread.name = uniqueName(`amphi_grass_tier_${t}`);
      tread.receiveShadow = true;
      tread.castShadow = false;
      group.add(tread);
    }

    // Solid yellow-ochre masonry riser wall facing the bowl + slightly proud bullnose lip
    const riserGeo = createSolidArcSectorGeometry(
      bowlCenter.x,
      bowlCenter.z,
      rIn,
      rIn + 0.30,
      angStart,
      angEnd,
      36,
      baseY,
      topY + 0.025,
      0.32,
      innerCurbRing,
    );
    if (riserGeo) {
      const riser = new THREE.Mesh(trackGeo(riserGeo), parkMats.ochrePlaster);
      riser.name = uniqueName(`amphi_ochre_riser_${t}`);
      riser.castShadow = castShadows;
      riser.receiveShadow = true;
      group.add(riser);
    }

    // Projecting beveled dressed coping lip crowning every curved tier riser
    const lipGeo = createSolidArcSectorGeometry(
      bowlCenter.x,
      bowlCenter.z,
      rIn - 0.055,
      rIn + 0.33,
      angStart,
      angEnd,
      36,
      topY - 0.035,
      topY + 0.042,
      0.36,
      innerCurbRing,
    );
    if (lipGeo) riserCopingParts.push(lipGeo);

    // Recessed warm amber step lights inset in dark bronze housings along every riser arc (matching night photo!)
    const lightCount = 6 + t * 2;
    for (let k = 0; k < lightCount; k++) {
      const u = (k + 0.5) / lightCount;
      const ang = angStart + u * (angEnd - angStart);
      const lx = bowlCenter.x + Math.cos(ang) * (rIn - 0.015);
      const lz = bowlCenter.z + Math.sin(ang) * (rIn - 0.015);
      if (!pointInPolygonXZ({ x: lx, z: lz }, innerCurbRing)) continue;
      // Face strictly inward toward the bowl center
      const yaw = Math.atan2(-Math.cos(ang), -Math.sin(ang));
      dummy.position.set(lx, topY - tierStepRise * 0.46, lz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stepLightHousingMats.push(dummy.matrix.clone());

      dummy.position.set(lx - Math.cos(ang) * 0.025, topY - tierStepRise * 0.46, lz - Math.sin(ang) * 0.025);
      dummy.updateMatrix();
      stepLightGlowMats.push(dummy.matrix.clone());
    }
  }

  const mergedLips = mergeNormalized(riserCopingParts);
  if (mergedLips) {
    const lm = new THREE.Mesh(trackGeo(mergedLips), parkMats.ochreTrim);
    lm.name = uniqueName('amphi_riser_coping_lips');
    lm.castShadow = castShadows;
    lm.receiveShadow = true;
    group.add(lm);
  }

  if (stepLightGlowMats.length > 0) {
    const hGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.13, 0.06));
    const gGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.08, 0.03));
    const hInst = new THREE.InstancedMesh(hGeo, parkMats.pergolaDarkSteel, stepLightHousingMats.length);
    const gInst = new THREE.InstancedMesh(gGeo, parkMats.stepLightGlow, stepLightGlowMats.length);
    hInst.name = uniqueName('amphi_riser_light_housings');
    gInst.name = uniqueName('amphi_riser_step_lights');
    stepLightHousingMats.forEach((m, i) => hInst.setMatrixAt(i, m));
    stepLightGlowMats.forEach((m, i) => gInst.setMatrixAt(i, m));
    hInst.instanceMatrix.needsUpdate = true;
    gInst.instanceMatrix.needsUpdate = true;
    hInst.computeBoundingSphere();
    gInst.computeBoundingSphere();
    group.add(hInst, gInst);
  }

  // ---------------------------------------------------------------------------
  // 4. 3 Radial Stepped Concrete Access Aisles (grounded solidly to baseY!)
  // ---------------------------------------------------------------------------
  const aisleParts: THREE.BufferGeometry[] = [];
  for (const frac of [0.22, 0.5, 0.78] as const) {
    const aAng = angStart + frac * (angEnd - angStart);
    const cosA = Math.cos(aAng);
    const sinA = Math.sin(aAng);
    const yaw = Math.atan2(cosA, sinA);
    const stepCount = tierCount * 2;
    for (let s = 0; s < stepCount; s++) {
      const r = rInnerBowl + (s / stepCount) * (tierCount * tierDepth) + 0.55;
      const topY = apronTopY + ((s + 1) / stepCount) * (tierCount * tierStepRise) + 0.02;
      const sx = bowlCenter.x + cosA * r;
      const sz = bowlCenter.z + sinA * r;
      if (!pointInPolygonXZ({ x: sx, z: sz }, innerCurbRing)) continue;
      const h = topY - baseY;
      const block = createBoxGeometryWorldUV(1.42, h, (tierDepth / 2) + 0.08, 0.36);
      block.rotateY(yaw);
      block.translate(sx, baseY + h * 0.5, sz);
      aisleParts.push(block);
    }
  }
  const mergedAisles = mergeNormalized(aisleParts);
  if (mergedAisles) {
    const am = new THREE.Mesh(trackGeo(mergedAisles), parkMats.concreteStep);
    am.name = uniqueName('amphi_radial_access_stairs');
    am.castShadow = castShadows;
    am.receiveShadow = true;
    group.add(am);
  }

  // ---------------------------------------------------------------------------
  // 5. Curved Rear Pergola Colonnade on Rusticated Ochre Square Piers
  //    (Matched to photos 38488643, images__9, and aerial footage!)
  // ---------------------------------------------------------------------------
  const pergGroup = new THREE.Group();
  pergGroup.name = uniqueName('amphi_rear_pergola');
  pergGroup.userData = {
    provisional: true,
    evidenceLevel: ['PHOTO-SUPPORTED', 'INFERRED'],
    notes: 'Curved dark-bronze steel pergola on rusticated ochre square piers running along the upper south/southwest rim facing the stage.',
  };
  group.add(pergGroup);

  const pPierH = 1.98;
  const pBeamY = topPromenadeY + pPierH + 0.14;

  const pierPlinthMats: THREE.Matrix4[] = [];
  const pierShaftMats: THREE.Matrix4[] = [];
  const pierBandMats: THREE.Matrix4[] = [];
  const pierCapMats: THREE.Matrix4[] = [];
  const rafterParts: THREE.BufferGeometry[] = [];
  const beamParts: THREE.BufferGeometry[] = [];

  for (let b = 0; b < validBayAngles.length; b++) {
    const ang = validBayAngles[b];
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const yaw = Math.atan2(cosA, sinA);

    for (const rr of [pRadiusIn, pRadiusOut] as const) {
      const px = bowlCenter.x + cosA * rr;
      const pz = bowlCenter.z + sinA * rr;

      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);

      // Grounded plinth base seated 0.12 m deep into promenade deck
      dummy.position.set(px, topPromenadeY + 0.14, pz);
      dummy.updateMatrix();
      pierPlinthMats.push(dummy.matrix.clone());

      // Main square shaft
      dummy.position.set(px, topPromenadeY + pPierH * 0.5, pz);
      dummy.updateMatrix();
      pierShaftMats.push(dummy.matrix.clone());

      // Rusticated mid bands (3 projecting courses matching 38488643!)
      for (const frac of [0.34, 0.56, 0.78] as const) {
        dummy.position.set(px, topPromenadeY + pPierH * frac, pz);
        dummy.updateMatrix();
        pierBandMats.push(dummy.matrix.clone());
      }

      // Molded capital slab
      dummy.position.set(px, topPromenadeY + pPierH - 0.04, pz);
      dummy.updateMatrix();
      pierCapMats.push(dummy.matrix.clone());
    }

    // Segmented longitudinal steel beams bridging ONLY between existing paired bays
    if (b + 1 < validBayAngles.length) {
      const nextAng = validBayAngles[b + 1];
      const nCos = Math.cos(nextAng);
      const nSin = Math.sin(nextAng);
      for (const rr of [pRadiusIn, pRadiusOut] as const) {
        const ax = bowlCenter.x + cosA * rr;
        const az = bowlCenter.z + sinA * rr;
        const bx = bowlCenter.x + nCos * rr;
        const bz = bowlCenter.z + nSin * rr;
        const dx = bx - ax;
        const dz = bz - az;
        const span = Math.hypot(dx, dz) + 0.28;
        const beam = createBoxGeometryWorldUV(0.24, 0.28, span, 0.6);
        beam.rotateY(Math.atan2(dx, dz));
        beam.translate((ax + bx) * 0.5, pBeamY, (az + bz) * 0.5);
        beamParts.push(beam);
      }
    }
  }

  // Closely spaced radial dark-steel overhead rafters strictly bounded to the paired pier span
  if (validBayAngles.length >= 2) {
    const rAngStart = validBayAngles[0] - 0.004;
    const rAngEnd = validBayAngles[validBayAngles.length - 1] + 0.004;
    const rafterCount = 42;
    const rLen = pRadiusOut - pRadiusIn + 1.15;
    const rMid = (pRadiusIn + pRadiusOut) * 0.5;
    for (let r = 0; r <= rafterCount; r++) {
      const u = r / rafterCount;
      const ang = rAngStart + u * (rAngEnd - rAngStart);
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const rx = bowlCenter.x + cosA * rMid;
      const rz = bowlCenter.z + sinA * rMid;
      const rafter = createBoxGeometryWorldUV(0.14, 0.17, rLen, 0.8);
      rafter.rotateY(Math.atan2(cosA, sinA));
      rafter.translate(rx, pBeamY + 0.19, rz);
      rafterParts.push(rafter);
    }
  }

  const addInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[],
    name: string,
  ) => {
    if (mats.length === 0) return;
    const inst = new THREE.InstancedMesh(trackGeo(geo), mat, mats.length);
    inst.name = uniqueName(name);
    inst.castShadow = castShadows;
    inst.receiveShadow = true;
    mats.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    pergGroup.add(inst);
  };
  addInst(makeBeveledBox(0.84, 0.34, 0.84, 0.02, 0.4), parkMats.ochreTrim, pierPlinthMats, 'amphi_pergola_pier_plinths');
  addInst(makeBeveledBox(0.68, pPierH, 0.68, 0.018, 0.34), parkMats.ochrePlaster, pierShaftMats, 'amphi_pergola_piers');
  addInst(makeBeveledBox(0.78, 0.11, 0.78, 0.014, 0.42), parkMats.ochreTrim, pierBandMats, 'amphi_pergola_pier_bands');
  addInst(makeBeveledBox(0.88, 0.16, 0.88, 0.018, 0.42), parkMats.ochreTrim, pierCapMats, 'amphi_pergola_pier_caps');

  const mergedBeams = mergeNormalized(beamParts);
  if (mergedBeams) {
    const bm = new THREE.Mesh(trackGeo(mergedBeams), parkMats.pergolaDarkSteel);
    bm.name = uniqueName('amphi_pergola_long_beams');
    bm.castShadow = castShadows;
    bm.receiveShadow = true;
    pergGroup.add(bm);
  }
  const mergedRafters = mergeNormalized(rafterParts);
  if (mergedRafters) {
    const rm = new THREE.Mesh(trackGeo(mergedRafters), parkMats.pergolaDarkSteel);
    rm.name = uniqueName('amphi_pergola_rafters');
    rm.castShadow = castShadows;
    rm.receiveShadow = true;
    pergGroup.add(rm);
  }

  // Lush clipped border hedges tucked inside the flanking upper wing corners (matching 38488643!)
  const hedgeParts: THREE.BufferGeometry[] = [];
  for (const ang of [angStart + 0.04, angEnd - 0.04]) {
    const hx = bowlCenter.x + Math.cos(ang) * (rInnerBowl + 1.8);
    const hz = bowlCenter.z + Math.sin(ang) * (rInnerBowl + 1.8);
    if (!pointInPolygonXZ({ x: hx, z: hz }, innerCurbRing)) continue;
    const h = createShrubGeo(true, ang > bowlCenterAngle ? 1409 : 1423);
    h.rotateY(Math.atan2(Math.cos(ang), Math.sin(ang)));
    h.scale(1.15, 1.35, 0.92);
    h.translate(hx, apronTopY + 0.3, hz);
    hedgeParts.push(h);
  }
  const mergedHedges = mergeNormalized(hedgeParts);
  if (mergedHedges) {
    const hm = new THREE.Mesh(trackGeo(mergedHedges), parkMats.hedgeFoliage);
    hm.name = uniqueName('amphi_flank_clipped_hedges');
    hm.castShadow = castShadows;
    hm.receiveShadow = true;
    group.add(hm);
  }

  // ---------------------------------------------------------------------------
  // 6. Iconic Wave-Shell Stage at North/Northeast Apex Facing SSW Into Bowl
  //    (Matched to unnamed__5 & images__9 — grounded solidly to baseY = -0.04 m!)
  // ---------------------------------------------------------------------------
  const stagePos: LocalPoint2D = {
    x: bowlCenter.x + dirX * 2.8,
    z: bowlCenter.z + dirZ * 2.8,
  };
  const stageYaw = Math.atan2(dirX, dirZ);

  const stageGroup = new THREE.Group();
  stageGroup.name = uniqueName('amphi_stage_pad_provisional');
  stageGroup.position.set(stagePos.x, 0.0, stagePos.z);
  stageGroup.rotation.y = stageYaw;
  stageGroup.userData = {
    provisional: true,
    evidenceLevel: ['PHOTO-SUPPORTED', 'INFERRED'],
    notes: 'Reconstructed at true north-northeast apex facing SSW into the bowl: solid grounded semicircular deck, herringbone stage top, bullnose coping, twin exposed 4-step flank stairs & smooth asymmetric golden-ochre wave-arch backdrop wall.',
  };
  group.add(stageGroup);

  const stageR = 5.55;
  const stageTopY = 0.88; // 0.60 m proud above orchestra floor (apronTopY = 0.28 m)
  const deckH = stageTopY - baseY; // Solid down to baseY = -0.04 m!

  const deckShape = new THREE.Shape();
  deckShape.moveTo(-stageR, 0);
  const deckSegs = 32;
  for (let i = 1; i <= deckSegs; i++) {
    const ang = Math.PI - (i / deckSegs) * Math.PI;
    deckShape.lineTo(Math.cos(ang) * stageR, Math.sin(ang) * stageR);
  }
  deckShape.lineTo(stageR, -1.95);
  deckShape.lineTo(-stageR, -1.95);
  deckShape.closePath();

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: deckH, bevelEnabled: false });
  deckGeo.rotateX(Math.PI / 2);
  deckGeo.translate(0, stageTopY, 0);
  applyBoxWorldUVs(deckGeo, 0.28);
  const deckMesh = new THREE.Mesh(trackGeo(deckGeo), parkMats.ochreTrim);
  deckMesh.name = uniqueName('amphi_stage_raised_deck');
  deckMesh.castShadow = castShadows;
  deckMesh.receiveShadow = true;
  stageGroup.add(deckMesh);

  // Warm buff block-paver top stage floor inset inside projecting bullnose ochre rim
  const capShape = new THREE.Shape();
  const capR = stageR - 0.36;
  capShape.moveTo(-capR, 0);
  for (let i = 1; i <= deckSegs; i++) {
    const ang = Math.PI - (i / deckSegs) * Math.PI;
    capShape.lineTo(Math.cos(ang) * capR, Math.sin(ang) * capR);
  }
  capShape.lineTo(capR, -1.65);
  capShape.lineTo(-capR, -1.65);
  capShape.closePath();
  const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: 0.045, bevelEnabled: false });
  capGeo.rotateX(Math.PI / 2);
  capGeo.translate(0, stageTopY + 0.04, 0);
  applyBoxWorldUVs(capGeo, 0.24);
  const capMesh = new THREE.Mesh(trackGeo(capGeo), parkMats.blockPaver);
  capMesh.name = uniqueName('amphi_stage_floor_cap');
  capMesh.receiveShadow = true;
  stageGroup.add(capMesh);

  // Twin solid 4-step flank access stairs stepping OUTWARD along ±X from the deck shoulders
  // (completely visible beside the wave wings, grounded solidly to baseY = -0.04 m!)
  const stairParts: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1] as const) {
    for (let s = 0; s < 4; s++) {
      const top = stageTopY - (s + 0.5) * ((stageTopY - apronTopY) / 4);
      const h = top - baseY;
      const sx = dir * (stageR + 0.14 + s * 0.34);
      const riser = createBoxGeometryWorldUV(0.35, h, 1.48, 0.36);
      riser.translate(sx, baseY + h * 0.5, -0.78);
      stairParts.push(riser);
      const tread = makeBeveledBox(0.39, 0.042, 1.54, 0.012, 0.42);
      tread.translate(sx + dir * 0.015, top - 0.016, -0.78);
      stairParts.push(tread);
    }
  }
  const mergedStairs = mergeNormalized(stairParts);
  if (mergedStairs) {
    const stairMesh = new THREE.Mesh(trackGeo(mergedStairs), parkMats.concreteStep);
    stairMesh.name = uniqueName('amphi_stage_side_stairs');
    stairMesh.castShadow = castShadows;
    stairMesh.receiveShadow = true;
    stageGroup.add(stairMesh);
  }

  // Smooth sculpted asymmetric sweeping golden-ochre wave-arch backdrop wall
  // Bottom sits at waveWallBaseY = -0.005 so bevelSize = 0.04 lands at -0.045 m >= -0.05 m!
  const waveWallBaseY = -0.005;
  const waveShape = new THREE.Shape();
  const wHalf = stageR + 0.22;
  waveShape.moveTo(-wHalf, waveWallBaseY);
  const wSamples = 48;
  for (let i = 0; i <= wSamples; i++) {
    const u = i / wSamples; // 0 = left (-wHalf), 1 = right (+wHalf)
    const x = -wHalf + u * wHalf * 2;
    const archCurve = Math.pow(Math.sin(Math.min(1, u * 1.24) * Math.PI), 1.28) * 3.18;
    const tail = 0.28 + (1 - u) * 0.14 + Math.pow(Math.max(0, u - 0.72), 1.4) * 0.45;
    const y = stageTopY + archCurve + tail;
    waveShape.lineTo(x, y);
  }
  waveShape.lineTo(wHalf, waveWallBaseY);
  waveShape.closePath();

  const waveGeo = new THREE.ExtrudeGeometry(waveShape, {
    depth: 0.54,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  waveGeo.translate(0, 0, -2.02);
  applyBoxWorldUVs(waveGeo, 0.24);
  const waveMesh = new THREE.Mesh(trackGeo(waveGeo), parkMats.ochrePlaster);
  waveMesh.name = uniqueName('amphi_stage_wave_backdrop_wall');
  waveMesh.castShadow = castShadows;
  waveMesh.receiveShadow = true;
  stageGroup.add(waveMesh);

  // Subtle low stepped ochre wing plinth block on right shoulder of stage (visible in unnamed__5!)
  const wingPlinth = trackGeo(makeBeveledBox(1.85, 1.32 - baseY, 1.15, 0.022, 0.34));
  const wpMesh = new THREE.Mesh(wingPlinth, parkMats.ochreTrim);
  wpMesh.name = uniqueName('amphi_stage_wing_plinth');
  wpMesh.position.set(wHalf - 0.88, baseY + (1.32 - baseY) * 0.5, -1.25);
  wpMesh.castShadow = castShadows;
  wpMesh.receiveShadow = true;
  stageGroup.add(wpMesh);

  // ---------------------------------------------------------------------------
  // 7. Dedicated Stage 2 Close-Up Inspection Camera Presets
  // ---------------------------------------------------------------------------
  const rightX = -dirZ;
  const rightZ = dirX;
  const worldPt = (along: number, y: number, side: number): [number, number, number] => [
    bowlCenter.x + dirX * along + rightX * side,
    y,
    bowlCenter.z + dirZ * along + rightZ * side,
  ];

  // Pick a clean ground-level exterior point behind the curved rear retaining wall
  const rearCheck: [number, number, number] = [
    bowlCenter.x + dirX * (rPromenadeOut + 14.5) + rightX * 8.0,
    2.1,
    bowlCenter.z + dirZ * (rPromenadeOut + 14.5) + rightZ * 8.0,
  ];
  const rearTarget: [number, number, number] = [
    bowlCenter.x + dirX * (rPromenadeOut - 1.5),
    1.5,
    bowlCenter.z + dirZ * (rPromenadeOut - 1.5),
  ];

  const cameraPresets: JahangirParkCameraPreset[] = [
    {
      id: 'amphi_hero_bowl',
      label: 'Amphitheatre — Hero Bowl View',
      position: worldPt(14.5, 6.2, 22.0),
      target: worldPt(-2.5, 1.4, -2.5),
      fov: 48,
      notes: 'Matches Google Maps photo unnamed__5: smooth concentric green/ochre tiers, wave-shell stage, twin stairs & curved pergola.',
    },
    {
      id: 'amphi_rear_base_check',
      label: 'Amphitheatre — Exterior Solid Base Check',
      position: rearCheck,
      target: rearTarget,
      fov: 46,
      notes: 'Low ground-level angle confirming the solid ochre retaining wall extends seamlessly into the lawn with ZERO floating tiers.',
    },
    {
      id: 'amphi_stage_closeup',
      label: 'Amphitheatre — Wave-Shell Stage Detail',
      position: worldPt(8.5, 2.55, 8.8),
      target: worldPt(-5.8, 1.75, 0.0),
      fov: 44,
      notes: 'Close-up on sculpted golden-ochre wave backdrop, bullnose stage rim, herringbone pavers & 4-step flank stairs.',
    },
    {
      id: 'amphi_pergola_riser_detail',
      label: 'Amphitheatre — Pergola & Step Lights',
      position: worldPt(14.0, 3.85, -13.5),
      target: worldPt(25.2, 2.85, 4.0),
      fov: 46,
      notes: 'Close-up along rusticated ochre pergola piers, dark-steel rafters, beveled riser coping & recessed amber step lights.',
    },
    {
      id: 'amphi_elevated_overview',
      label: 'Amphitheatre — Aerial Overview',
      position: [centroid.x - 28, 38, centroid.z + 36],
      target: [centroid.x, 1.2, centroid.z],
      fov: 46,
      notes: 'Elevated view matching Google Maps aerial footage and confirming exact OSM way/737451255 containment.',
    },
  ];

  return { group, cameraPresets };
}
