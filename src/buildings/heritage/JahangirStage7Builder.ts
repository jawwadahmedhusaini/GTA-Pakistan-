import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import {
  distPointToPolylineXZ,
  distPointToRingXZ,
  pointInPolygonXZ,
  type JahangirParkCameraPreset,
  type JahangirParkSitePlan,
  type ParkGateSpec,
} from './JahangirParkSiteData';
import type { JahangirParkMaterials } from './JahangirParkMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';
import { buildStegosaurusSculptParts } from './StegosaurusSculptBuilder';
import { buildMammothSculptParts } from './MammothSculptBuilder';
import { buildGorillaSculptParts } from './GorillaSculptBuilder';
import { buildTRexSculptParts } from './TRexSculptBuilder';
import { buildTriceratopsSculptParts } from './TriceratopsSculptBuilder';
import { buildBrachiosaurusSculptParts } from './BrachiosaurusSculptBuilder';

export interface Stage7BuildContext {
  parkMats: JahangirParkMaterials;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  uniqueName: (base: string) => string;
}

export interface Stage7Result {
  dinosaurCount: number;
  dinosaurGardenPlaced: boolean;
  dinosaurCenter: LocalPoint2D | null;
  mammothPlaced: boolean;
  gorillaPlaced: boolean;
  litterBinCount: number;
  wayfindingSignCount: number;
  cameraPresets: JahangirParkCameraPreset[];
}

function ensureUv1(geo: THREE.BufferGeometry): void {
  if (!geo.getAttribute('uv1') && geo.getAttribute('uv')) {
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
  }
}

function mergeNormalized(
  parts: THREE.BufferGeometry[],
  preserveColor: boolean = false,
): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const src of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const count = g.getAttribute('position').count;
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    ensureUv1(g);
    if (preserveColor && !g.getAttribute('color')) {
      const cols = new Float32Array(count * 3);
      cols.fill(1.0);
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    }
    for (const key of Object.keys(g.attributes)) {
      const keep =
        key === 'position' ||
        key === 'normal' ||
        key === 'uv' ||
        key === 'uv1' ||
        (preserveColor && key === 'color');
      if (!keep) {
        g.deleteAttribute(key);
      }
    }
    normalized.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(normalized, false)!;
  for (const g of normalized) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function applyBoxWorldUv(geo: THREE.BufferGeometry, scale: number = 0.5): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    uvs[i * 2] = (x + z) * scale;
    uvs[i * 2 + 1] = y * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  ensureUv1(geo);
}

/**
 * Generates an organically lofted, elliptical tapered tube along a 3D CatmullRomCurve3
 * with closed rounded tip caps and clean arc-length UVs (zero degenerate triangles).
 */
function createLoftedBodyTube(
  points: THREE.Vector3[],
  radii: Array<[number, number]>, // [rx lateral, ry vertical] at each control point
  tubularSegs: number,
  radialSegs: number,
  uvRepeatU: number = 2.0,
  uvRepeatV: number = 1.0,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.45);
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const sampleRadius = (t: number): [number, number] => {
    const f = t * (radii.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(radii.length - 1, i0 + 1);
    const frac = f - i0;
    const rx = Math.max(0.018, radii[i0][0] + (radii[i1][0] - radii[i0][0]) * frac);
    const ry = Math.max(0.018, radii[i0][1] + (radii[i1][1] - radii[i0][1]) * frac);
    return [rx, ry];
  };

  // Build stable up-oriented orthonormal cross-section frame to avoid Frenet twist flips
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const worldUp = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    tangent.copy(frames.tangents[i]).normalize();
    if (Math.abs(tangent.dot(worldUp)) > 0.94) {
      side.set(1, 0, 0).cross(tangent).normalize();
      up.crossVectors(tangent, side).normalize();
      side.crossVectors(up, tangent).normalize();
    } else {
      side.crossVectors(worldUp, tangent).normalize();
      up.crossVectors(tangent, side).normalize();
    }
    const [rx, ry] = sampleRadius(t);
    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const cx = Math.cos(theta) * rx;
      const cy = Math.sin(theta) * ry;
      positions.push(
        pt.x + side.x * cx + up.x * cy,
        pt.y + side.y * cx + up.y * cy,
        pt.z + side.z * cx + up.z * cy,
      );
      uvs.push(t * uvRepeatU, v * uvRepeatV);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Start cap (closed)
  const startCenterIdx = positions.length / 3;
  const startPt = curve.getPointAt(0);
  const startTan = frames.tangents[0].clone().normalize();
  const [srx, sry] = sampleRadius(0);
  positions.push(
    startPt.x - startTan.x * Math.min(srx, sry) * 0.45,
    startPt.y - startTan.y * Math.min(srx, sry) * 0.45,
    startPt.z - startTan.z * Math.min(srx, sry) * 0.45,
  );
  uvs.push(0, 0.5);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(startCenterIdx, j + 1, j);
  }

  // End cap (closed)
  const endCenterIdx = positions.length / 3;
  const endPt = curve.getPointAt(1);
  const endTan = frames.tangents[tubularSegs].clone().normalize();
  const [erx, ery] = sampleRadius(1);
  positions.push(
    endPt.x + endTan.x * Math.min(erx, ery) * 0.45,
    endPt.y + endTan.y * Math.min(erx, ery) * 0.45,
    endPt.z + endTan.z * Math.min(erx, ery) * 0.45,
  );
  uvs.push(uvRepeatU, 0.5);
  const lastRow = tubularSegs * stride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(endCenterIdx, lastRow + j, lastRow + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  ensureUv1(geo);
  return geo;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerpRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function paintGeometrySrgb(
  geo: THREE.BufferGeometry,
  r: number,
  g: number,
  b: number,
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color().setRGB(clamp01(r), clamp01(g), clamp01(b), THREE.SRGBColorSpace);
  for (let i = 0; i < pos.count; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return geo;
}

interface SculptRingMod {
  scaleX?: number;
  scaleY?: number;
  offsetSide?: number;
  offsetUp?: number;
  colorSrgb?: readonly [number, number, number];
}

interface SculptTubeOptions {
  shapePower?: number;
  upHint?: THREE.Vector3;
  modulate?: (
    t: number,
    theta: number,
    cosTheta: number,
    sinTheta: number,
  ) => SculptRingMod;
}

/**
 * Watertight sculpted organic loft along a 3D CatmullRomCurve3 supporting
 * superelliptical cross-sections, anatomical ridge/socket deformation, and
 * sRGB->linear vertex countershading.
 */
function createSculptedTube(
  points: THREE.Vector3[],
  radii: Array<[number, number]>,
  tubularSegs: number,
  radialSegs: number,
  uvRepeatU: number,
  uvRepeatV: number,
  options: SculptTubeOptions = {},
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.45);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const shapePow = options.shapePower ?? 2.0;
  const worldUp = options.upHint ? options.upHint.clone().normalize() : new THREE.Vector3(0, 1, 0);

  const sampleRadius = (t: number): [number, number] => {
    const f = t * (radii.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(radii.length - 1, i0 + 1);
    const frac = f - i0;
    const rx = Math.max(0.012, radii[i0][0] + (radii[i1][0] - radii[i0][0]) * frac);
    const ry = Math.max(0.012, radii[i0][1] + (radii[i1][1] - radii[i0][1]) * frac);
    return [rx, ry];
  };

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const linCol = new THREE.Color();

  const pushColor = (srgb: readonly [number, number, number]): void => {
    linCol.setRGB(clamp01(srgb[0]), clamp01(srgb[1]), clamp01(srgb[2]), THREE.SRGBColorSpace);
    colors.push(linCol.r, linCol.g, linCol.b);
  };

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    tangent.copy(frames.tangents[i]).normalize();
    if (Math.abs(tangent.dot(worldUp)) > 0.94) {
      side.set(1, 0, 0).cross(tangent).normalize();
      up.crossVectors(tangent, side).normalize();
      side.crossVectors(up, tangent).normalize();
    } else {
      side.crossVectors(worldUp, tangent).normalize();
      up.crossVectors(tangent, side).normalize();
    }
    const [rx, ry] = sampleRadius(t);
    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const rawC = Math.cos(theta);
      const rawS = Math.sin(theta);
      const exp = 2.0 / shapePow;
      const baseC = Math.sign(rawC) * Math.pow(Math.abs(rawC), exp);
      const baseS = Math.sign(rawS) * Math.pow(Math.abs(rawS), exp);

      const mod = options.modulate ? options.modulate(t, theta, rawC, rawS) : undefined;
      const cx = baseC * rx * (mod?.scaleX ?? 1.0) + (mod?.offsetSide ?? 0);
      const cy = baseS * ry * (mod?.scaleY ?? 1.0) + (mod?.offsetUp ?? 0);

      positions.push(
        pt.x + side.x * cx + up.x * cy,
        pt.y + side.y * cx + up.y * cy,
        pt.z + side.z * cx + up.z * cy,
      );
      uvs.push(t * uvRepeatU, v * uvRepeatV);
      pushColor(mod?.colorSrgb ?? [1, 1, 1]);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Start cap (closed smoothly)
  const startCenterIdx = positions.length / 3;
  const startPt = curve.getPointAt(0);
  const startTan = frames.tangents[0].clone().normalize();
  const [srx, sry] = sampleRadius(0);
  positions.push(
    startPt.x - startTan.x * Math.min(srx, sry) * 0.42,
    startPt.y - startTan.y * Math.min(srx, sry) * 0.42,
    startPt.z - startTan.z * Math.min(srx, sry) * 0.42,
  );
  uvs.push(0, 0.5);
  const startMod = options.modulate ? options.modulate(0, Math.PI * 0.5, 0, 1) : undefined;
  pushColor(startMod?.colorSrgb ?? [1, 1, 1]);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(startCenterIdx, j + 1, j);
  }

  // End cap (closed smoothly)
  const endCenterIdx = positions.length / 3;
  const endPt = curve.getPointAt(1);
  const endTan = frames.tangents[tubularSegs].clone().normalize();
  const [erx, ery] = sampleRadius(1);
  positions.push(
    endPt.x + endTan.x * Math.min(erx, ery) * 0.42,
    endPt.y + endTan.y * Math.min(erx, ery) * 0.42,
    endPt.z + endTan.z * Math.min(erx, ery) * 0.42,
  );
  uvs.push(uvRepeatU, 0.5);
  const endMod = options.modulate ? options.modulate(1, Math.PI * 0.5, 0, 1) : undefined;
  pushColor(endMod?.colorSrgb ?? [1, 1, 1]);
  const lastRow = tubularSegs * stride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(endCenterIdx, lastRow + j, lastRow + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  ensureUv1(geo);
  return geo;
}

/**
 * Generates a displaced, flat-bottomed stratified rockery boulder for the Dinosaur Garden.
 */
function createRockBoulderGeometry(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 + seed * 0.7) * 0.14;
    const n2 = Math.sin((y * 4.2 + x * 2.1) + seed * 1.3) * 0.08;
    const scale = 1.0 + n1 + n2;
    let py = y * ry * scale;
    // Flatten underside so boulder embeds firmly into mound soil
    if (py < -ry * 0.35) py = -ry * 0.35;
    pos.setXYZ(i, x * rx * scale, py + ry * 0.35, z * rz * scale);
  }
  geo.computeVertexNormals();
  applyBoxWorldUv(geo, 0.75);
  return geo;
}

/**
 * Generates an oval/stadium extruded ring wall with exact outer and inner radii.
 */
function createStadiumRingGeometry(
  rx: number,
  rz: number,
  thickness: number,
  height: number,
  baseY: number,
  segs: number = 48,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * rz;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const hole = new THREE.Path();
  for (let i = segs; i >= 0; i--) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * (rx - thickness);
    const y = Math.sin(a) * (rz - thickness);
    if (i === segs) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, baseY, 0);
  geo.computeVertexNormals();
  applyBoxWorldUv(geo, 0.45);
  return geo;
}

/**
 * Generates a filled oval mound dome seated solidly from baseY to peakY.
 */
function createStadiumMoundGeometry(
  rx: number,
  rz: number,
  baseY: number,
  edgeY: number,
  peakY: number,
  segs: number = 40,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * rz;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, edgeY - baseY),
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, baseY, 0);

  // Sculpt gentle mound crown on top face vertices
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > edgeY - 0.02) {
      const nx = pos.getX(i) / rx;
      const nz = pos.getZ(i) / rz;
      const r2 = Math.min(1, nx * nx + nz * nz);
      const lift = (1 - r2) * (peakY - edgeY);
      pos.setY(i, edgeY + lift);
    }
  }
  geo.computeVertexNormals();
  applyBoxWorldUv(geo, 0.28);
  return geo;
}

// =============================================================================
// 1. UPGRADED VICTORIAN 3-GLOBE LAMP POST & HERITAGE SLATTED BENCH GEOMETRIES
//    (Preserves exact instanced mesh names & draw-call count!)
// =============================================================================

export interface UpgradedLampGeometries {
  footingGeo: THREE.BufferGeometry;
  baseGeo: THREE.BufferGeometry;
  shaftGeo: THREE.BufferGeometry;
  collarGeo: THREE.BufferGeometry;
  armGeo: THREE.BufferGeometry;
  globeGeo: THREE.BufferGeometry;
  finialGeo: THREE.BufferGeometry;
}

export function createUpgradedLampGeometries(): UpgradedLampGeometries {
  // Stepped chamfered octagonal plinth (local y = -0.027..+0.027 when centered at 0.217)
  const footParts: THREE.BufferGeometry[] = [];
  const fBot = new THREE.CylinderGeometry(0.41, 0.45, 0.036, 8);
  fBot.translate(0, -0.009, 0);
  footParts.push(fBot);
  const fTop = new THREE.CylinderGeometry(0.32, 0.38, 0.022, 8);
  fTop.translate(0, 0.016, 0);
  footParts.push(fTop);
  const footingGeo = mergeNormalized(footParts);

  // Fluted Victorian cast-iron pedestal (height = 0.84 m, centered at y=0)
  const baseParts: THREE.BufferGeometry[] = [];
  const bPlinth = new THREE.CylinderGeometry(0.24, 0.27, 0.14, 8);
  bPlinth.translate(0, -0.35, 0);
  baseParts.push(bPlinth);
  const bRing1 = new THREE.TorusGeometry(0.21, 0.03, 6, 12);
  bRing1.rotateX(Math.PI / 2);
  bRing1.translate(0, -0.26, 0);
  baseParts.push(bRing1);
  const bDado = new THREE.CylinderGeometry(0.15, 0.21, 0.44, 10);
  bDado.translate(0, -0.02, 0);
  baseParts.push(bDado);
  const bRing2 = new THREE.TorusGeometry(0.15, 0.025, 6, 12);
  bRing2.rotateX(Math.PI / 2);
  bRing2.translate(0, 0.22, 0);
  baseParts.push(bRing2);
  const bCap = new THREE.CylinderGeometry(0.105, 0.16, 0.18, 10);
  bCap.translate(0, 0.33, 0);
  baseParts.push(bCap);
  const baseGeo = mergeNormalized(baseParts);

  // Tapered 12-sided fluted column with twin decorative astragal rings (height = 3.6 m)
  const shaftParts: THREE.BufferGeometry[] = [];
  const sMain = new THREE.CylinderGeometry(0.056, 0.095, 3.6, 12);
  shaftParts.push(sMain);
  for (const [ry, rr] of [
    [-0.95, 0.095],
    [0.55, 0.082],
    [1.62, 0.072],
  ] as Array<[number, number]>) {
    const ring = new THREE.TorusGeometry(rr, 0.018, 6, 12);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, ry, 0);
    shaftParts.push(ring);
  }
  const shaftGeo = mergeNormalized(shaftParts);

  // Flared decorative scroll collar at headframe (centered at y = 4.18)
  const colParts: THREE.BufferGeometry[] = [];
  const cLower = new THREE.CylinderGeometry(0.18, 0.09, 0.16, 10);
  cLower.translate(0, -0.03, 0);
  colParts.push(cLower);
  const cUpper = new THREE.CylinderGeometry(0.13, 0.21, 0.1, 10);
  cUpper.translate(0, 0.09, 0);
  colParts.push(cUpper);
  const collarGeo = mergeNormalized(colParts);

  // Twin curved swan-neck wrought-iron scroll arms + central finial stem + saucer cups
  const armParts: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1] as const) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.04, -0.08, 0),
      new THREE.Vector3(dir * 0.28, -0.04, 0),
      new THREE.Vector3(dir * 0.48, 0.06, 0),
      new THREE.Vector3(dir * 0.56, 0.09, 0),
    ]);
    armParts.push(new THREE.TubeGeometry(armCurve, 10, 0.026, 6, false));

    // Inner C-scroll decorative bracket under arm
    const scrollCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.06, -0.28, 0),
      new THREE.Vector3(dir * 0.24, -0.26, 0),
      new THREE.Vector3(dir * 0.34, -0.1, 0),
      new THREE.Vector3(dir * 0.26, -0.02, 0),
    ]);
    armParts.push(new THREE.TubeGeometry(scrollCurve, 8, 0.016, 5, false));

    // Side lantern saucer cup below side globe
    const sideCup = new THREE.CylinderGeometry(0.12, 0.055, 0.07, 10);
    sideCup.translate(dir * 0.56, 0.08, 0);
    armParts.push(sideCup);
  }
  // Center globe saucer cup + neck
  const centerCup = new THREE.CylinderGeometry(0.14, 0.065, 0.09, 10);
  centerCup.translate(0, 0.22, 0);
  armParts.push(centerCup);
  const armGeo = mergeNormalized(armParts);

  // Higher-detail opal globe lantern
  const globeGeo = new THREE.SphereGeometry(0.21, 14, 10);
  ensureUv1(globeGeo);

  // Multi-tier Victorian dome cap + spire finial + tiny side lantern caps
  const finParts: THREE.BufferGeometry[] = [];
  const fDish = new THREE.CylinderGeometry(0.08, 0.14, 0.05, 10);
  fDish.translate(0, -0.1, 0);
  finParts.push(fDish);
  const fSpire = new THREE.ConeGeometry(0.055, 0.24, 8);
  fSpire.translate(0, 0.04, 0);
  finParts.push(fSpire);
  const fBall = new THREE.SphereGeometry(0.032, 8, 6);
  fBall.translate(0, 0.17, 0);
  finParts.push(fBall);
  // Side globe cap rings (offset down from center finial at y=5.08 to side top at y=4.74)
  for (const dir of [-1, 1] as const) {
    const sc = new THREE.ConeGeometry(0.06, 0.12, 8);
    sc.translate(dir * 0.56, -0.32, 0);
    finParts.push(sc);
  }
  const finialGeo = mergeNormalized(finParts);

  return { footingGeo, baseGeo, shaftGeo, collarGeo, armGeo, globeGeo, finialGeo };
}

export interface UpgradedBenchGeometries {
  padGeo: THREE.BufferGeometry;
  legGeo: THREE.BufferGeometry;
  seatGeo: THREE.BufferGeometry;
  backGeo: THREE.BufferGeometry;
}

export function createUpgradedBenchGeometries(): UpgradedBenchGeometries {
  // Beveled precast concrete bench slab pad (y = -0.025..+0.025 relative to pad center)
  const padParts: THREE.BufferGeometry[] = [];
  const pLow = createBoxGeometryWorldUV(2.54, 0.035, 0.98, 0.55);
  pLow.translate(0, -0.008, 0);
  padParts.push(pLow);
  const pTop = createBoxGeometryWorldUV(2.42, 0.02, 0.88, 0.55);
  pTop.translate(0, 0.018, 0);
  padParts.push(pTop);
  const padGeo = mergeNormalized(padParts);

  // Ornate forged cast-iron bench side frame (centered locally at leg position)
  const legParts: THREE.BufferGeometry[] = [];
  // Foot pads
  const fFront = new THREE.BoxGeometry(0.11, 0.035, 0.12);
  fFront.translate(0, -0.195, 0.24);
  legParts.push(fFront);
  const fBack = new THREE.BoxGeometry(0.11, 0.035, 0.12);
  fBack.translate(0, -0.195, -0.24);
  legParts.push(fBack);
  // Swept front cabriole leg + curved armrest
  const frontCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.19, 0.24),
    new THREE.Vector3(0, 0.04, 0.21),
    new THREE.Vector3(0, 0.24, 0.23),
    new THREE.Vector3(0, 0.44, 0.21),
    new THREE.Vector3(0, 0.46, 0.04),
    new THREE.Vector3(0, 0.45, -0.2),
  ]);
  legParts.push(new THREE.TubeGeometry(frontCurve, 12, 0.028, 6, false));
  // Rear angled stanchion climbing into backrest
  const rearCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.19, -0.24),
    new THREE.Vector3(0, 0.05, -0.21),
    new THREE.Vector3(0, 0.24, -0.19),
    new THREE.Vector3(0, 0.58, -0.26),
    new THREE.Vector3(0, 0.72, -0.3),
  ]);
  legParts.push(new THREE.TubeGeometry(rearCurve, 10, 0.028, 6, false));
  // Horizontal seat cradle rail + lower stretcher tie
  const seatRail = new THREE.BoxGeometry(0.055, 0.045, 0.5);
  seatRail.translate(0, 0.215, 0.02);
  legParts.push(seatRail);
  const lowTie = new THREE.BoxGeometry(0.04, 0.035, 0.42);
  lowTie.translate(0, -0.02, 0.0);
  legParts.push(lowTie);
  const legGeo = mergeNormalized(legParts);

  // 5 contoured varnished teak seat slats (local span 2.16 m wide x 0.56 m deep)
  const seatParts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 5; s++) {
    const sz = -0.2 + s * 0.1;
    const dipY = s === 2 ? -0.012 : s === 1 || s === 3 ? -0.006 : s === 4 ? 0.006 : 0;
    const tilt = s === 4 ? 0.14 : s === 0 ? -0.06 : 0;
    const slat = createBoxGeometryWorldUV(2.16, 0.042, 0.082, 0.48);
    if (tilt !== 0) slat.rotateX(tilt);
    slat.translate(0, dipY, sz);
    seatParts.push(slat);
  }
  const seatGeo = mergeNormalized(seatParts);

  // 4 contoured varnished teak backrest slats
  const backParts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 4; s++) {
    const by = -0.15 + s * 0.1;
    const slat = createBoxGeometryWorldUV(2.16, 0.08, 0.036, 0.48);
    slat.translate(0, by, 0);
    backParts.push(slat);
  }
  const backGeo = mergeNormalized(backParts);

  return { padGeo, legGeo, seatGeo, backGeo };
}

// =============================================================================
// 2. SCULPTED DINOSAUR STATUES (Anatomical Organic Lofted Meshes, Zero Boxes!)
// =============================================================================

interface DinoParts {
  skinParts: THREE.BufferGeometry[];
  accentParts: THREE.BufferGeometry[]; // dorsal ridges / frill accent
  ivoryParts: THREE.BufferGeometry[]; // teeth / horns / claws
  eyeParts: THREE.BufferGeometry[]; // dark glass eyes
}

function addLegWithClaws(
  skin: THREE.BufferGeometry[],
  ivory: THREE.BufferGeometry[],
  pts: THREE.Vector3[],
  radii: Array<[number, number]>,
  footCenter: THREE.Vector3,
  toeDirX: number,
  toeDirZ: number,
  toeCount: number,
  toeLen: number,
  toeRadius: number,
): void {
  skin.push(createLoftedBodyTube(pts, radii, 10, 8, 1.4, 1.0));
  // Broad muscular foot pad anchored strictly at y = 0.0..toeRadius*1.4
  const pad = new THREE.SphereGeometry(toeRadius * 1.9, 10, 8);
  pad.scale(1.05, 0.52, 1.15);
  pad.translate(footCenter.x, toeRadius * 0.48, footCenter.z);
  skin.push(pad);

  const baseYaw = Math.atan2(toeDirX, toeDirZ);
  for (let t = 0; t < toeCount; t++) {
    const spread = toeCount === 1 ? 0 : (t / (toeCount - 1) - 0.5) * 0.85;
    const ang = baseYaw + spread;
    const tx = Math.sin(ang);
    const tz = Math.cos(ang);
    const toe = new THREE.CylinderGeometry(toeRadius * 0.55, toeRadius, toeLen, 7);
    toe.rotateX(Math.PI / 2);
    toe.rotateY(ang);
    toe.translate(footCenter.x + tx * toeLen * 0.65, toeRadius * 0.52, footCenter.z + tz * toeLen * 0.65);
    skin.push(toe);

    const claw = new THREE.ConeGeometry(toeRadius * 0.5, toeLen * 0.62, 6);
    claw.rotateX(Math.PI / 2 + 0.14);
    claw.rotateY(ang);
    claw.translate(footCenter.x + tx * (toeLen * 1.3), toeRadius * 0.34, footCenter.z + tz * (toeLen * 1.3));
    ivory.push(claw);
  }
}

/**
 * Photorealistic Jahangir Park T-Rex statue (~6.1 m total length, ~3.45 m tall,
 * facing +Z, grounded solidly at y = 0) matching weathered khaki-olive fiberglass
 * sculpture with countershaded cream belly, sculpted ribcage, brow crests,
 * recessed eyes, jaw adductor cheek web, curved ivory teeth, and 3-toed feet.
 */
function buildTRexGeometries(): DinoParts {
  const skin: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];
  const ivory: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];

  // Sourced directly from the weathered Jahangir Park T-Rex photograph
  const DORSAL_OLIVE: readonly [number, number, number] = [0.39, 0.38, 0.28];
  const DORSAL_DARK: readonly [number, number, number] = [0.27, 0.26, 0.19];
  const FLANK_TAUPE: readonly [number, number, number] = [0.51, 0.48, 0.36];
  const BELLY_CREAM: readonly [number, number, number] = [0.76, 0.71, 0.52];
  const CREASE_DARK: readonly [number, number, number] = [0.22, 0.2, 0.15];
  const MOUTH_PALATE: readonly [number, number, number] = [0.54, 0.31, 0.27];
  const TONGUE_ROSE: readonly [number, number, number] = [0.64, 0.37, 0.32];

  const countershade = (sinTheta: number, darkBoost: number = 0): [number, number, number] => {
    const flankT = smoothstep(0.65, -0.05, sinTheta);
    const bellyT = smoothstep(-0.08, -0.78, sinTheta);
    let col = lerpRgb(DORSAL_OLIVE, FLANK_TAUPE, flankT);
    col = lerpRgb(col, BELLY_CREAM, bellyT);
    if (darkBoost > 0) col = lerpRgb(col, CREASE_DARK, clamp01(darkBoost));
    return col;
  };

  // 1) SCULPTED BODY: S-curved tail -> muscular caudofemoralis hip -> ribcage -> arched neck
  const spinePts = [
    new THREE.Vector3(-0.22, 1.56, -3.25),
    new THREE.Vector3(-0.14, 1.62, -2.55),
    new THREE.Vector3(-0.05, 1.68, -1.78),
    new THREE.Vector3(0.0, 1.76, -0.96),
    new THREE.Vector3(0.0, 1.88, -0.32),
    new THREE.Vector3(0.0, 1.98, 0.26),
    new THREE.Vector3(0.0, 2.1, 0.84),
    new THREE.Vector3(0.0, 2.42, 1.24),
    new THREE.Vector3(0.0, 2.86, 1.54),
    new THREE.Vector3(0.0, 3.01, 1.72),
  ];
  const spineRadii: Array<[number, number]> = [
    [0.032, 0.04],
    [0.12, 0.16],
    [0.24, 0.32],
    [0.36, 0.48],
    [0.48, 0.56],
    [0.57, 0.68],
    [0.49, 0.59],
    [0.33, 0.4],
    [0.25, 0.3],
    [0.23, 0.25],
  ];
  skin.push(
    createSculptedTube(spinePts, spineRadii, 64, 24, 3.2, 1.0, {
      shapePower: 2.15,
      modulate: (t, _theta, cosTheta, sinTheta) => {
        let scaleX = 1.0;
        let scaleY = 1.0;
        let offsetUp = 0;
        let dark = 0;

        // Lateral compression on tail + subtle dorsal ridge crest flush in mesh (zero floating cones!)
        if (t < 0.44) {
          scaleX *= 0.86;
          scaleY *= 1.08;
        }
        const dorsalMask = smoothstep(0.84, 0.99, sinTheta);
        if (dorsalMask > 0) {
          const bumpWave = Math.sin(t * Math.PI * 34) * 0.5 + 0.5;
          offsetUp += dorsalMask * (0.014 + bumpWave * 0.02);
          dark += dorsalMask * 0.22;
        }

        // Sculpted ribcage undulations along mid-flank (t = 0.48..0.72) matching photo shading
        const ribEnv =
          smoothstep(0.46, 0.53, t) *
          (1 - smoothstep(0.68, 0.75, t)) *
          smoothstep(0.25, 0.72, Math.abs(cosTheta)) *
          smoothstep(-0.78, -0.25, sinTheta) *
          (1 - smoothstep(0.35, 0.72, sinTheta));
        if (ribEnv > 0) {
          const ribWave = Math.sin((t - 0.48) * Math.PI * 2 * 24);
          scaleX += ribEnv * ribWave * 0.042;
          dark += ribEnv * Math.max(0, -ribWave) * 0.44;
        }

        // Neck gular throat pouch + transverse skin folds (t = 0.76..0.95)
        const neckEnv = smoothstep(0.75, 0.82, t) * (1 - smoothstep(0.94, 1.0, t));
        if (neckEnv > 0) {
          const throatMask = smoothstep(-0.15, -0.88, sinTheta);
          const foldWave = Math.sin((t - 0.76) * Math.PI * 2 * 22);
          offsetUp -= neckEnv * throatMask * 0.055;
          scaleY += neckEnv * foldWave * 0.025;
          dark += neckEnv * Math.max(0, -foldWave) * (0.16 + throatMask * 0.2);
        }

        // Subtle dappled camouflage mottling across upper back
        const mottle =
          Math.sin(t * 28 + cosTheta * 4.2) * Math.cos(t * 17 - sinTheta * 3.5);
        let col = countershade(sinTheta, dark);
        if (sinTheta > 0.1 && mottle > 0.25) {
          col = lerpRgb(col, DORSAL_DARK, (mottle - 0.25) * 0.55);
        }

        return { scaleX, scaleY, offsetUp, colorSrgb: col };
      },
    }),
  );

  // 2) UPPER SKULL & BOXY SNOUT (arched brow ridges, recessed orbital cavities, antorbital hollows, dark palate)
  const skullPts = [
    new THREE.Vector3(0, 3.01, 1.48),
    new THREE.Vector3(0, 3.06, 1.78),
    new THREE.Vector3(0, 3.02, 2.04),
    new THREE.Vector3(0, 2.94, 2.28),
    new THREE.Vector3(0, 2.84, 2.52),
  ];
  const skullRadii: Array<[number, number]> = [
    [0.27, 0.27],
    [0.3, 0.3],
    [0.25, 0.26],
    [0.19, 0.21],
    [0.12, 0.14],
  ];
  skin.push(
    createSculptedTube(skullPts, skullRadii, 30, 22, 1.4, 1.0, {
      shapePower: 2.55,
      modulate: (t, _theta, cosTheta, sinTheta) => {
        let scaleX = 1.0;
        let scaleY = 1.0;
        let offsetUp = 0;
        let dark = 0;
        const absSide = Math.abs(cosTheta);

        // Arched supraorbital brow crests over eyes (t = 0.22..0.44)
        const eyeZone = smoothstep(0.18, 0.28, t) * (1 - smoothstep(0.4, 0.5, t));
        const browMask = eyeZone * smoothstep(0.32, 0.72, sinTheta) * smoothstep(0.28, 0.78, absSide);
        if (browMask > 0) {
          scaleX += browMask * 0.16;
          offsetUp += browMask * 0.062;
          dark += browMask * 0.15;
        }

        // Deep concave orbital socket directly beneath brow ridge
        const orbitMask =
          eyeZone *
          smoothstep(-0.22, 0.06, sinTheta) *
          (1 - smoothstep(0.24, 0.48, sinTheta)) *
          smoothstep(0.55, 0.88, absSide);
        if (orbitMask > 0) {
          scaleX -= orbitMask * 0.34;
          dark += orbitMask * 0.82;
        }

        // Zygomatic cheekbone bar below eye socket
        const cheekBarMask =
          eyeZone *
          smoothstep(-0.48, -0.25, sinTheta) *
          (1 - smoothstep(-0.14, 0.02, sinTheta)) *
          smoothstep(0.5, 0.85, absSide);
        if (cheekBarMask > 0) {
          scaleX += cheekBarMask * 0.1;
        }

        // Antorbital fenestra depression in front of eye (t = 0.48..0.68)
        const antOrbZone = smoothstep(0.44, 0.54, t) * (1 - smoothstep(0.65, 0.76, t));
        const antOrbMask =
          antOrbZone *
          smoothstep(-0.2, 0.08, sinTheta) *
          (1 - smoothstep(0.25, 0.52, sinTheta)) *
          smoothstep(0.52, 0.88, absSide);
        if (antOrbMask > 0) {
          scaleX -= antOrbMask * 0.2;
          dark += antOrbMask * 0.58;
        }

        // Nasal bridge rugosities & nostril depressions near tip (t = 0.76..0.92)
        const nostrilZone = smoothstep(0.76, 0.83, t) * (1 - smoothstep(0.89, 0.96, t));
        const nostrilMask =
          nostrilZone *
          smoothstep(0.15, 0.35, sinTheta) *
          (1 - smoothstep(0.45, 0.65, sinTheta)) *
          smoothstep(0.48, 0.82, absSide);
        if (nostrilMask > 0) {
          scaleX -= nostrilMask * 0.18;
          dark += nostrilMask * 0.75;
        }

        // Flatten underside palate + warm dark mouth roof coloring
        const palateMask = smoothstep(-0.35, -0.78, sinTheta) * smoothstep(0.16, 0.32, t);
        if (palateMask > 0) {
          scaleY *= 1.0 - palateMask * 0.42;
        }

        let col = countershade(sinTheta, dark);
        if (palateMask > 0.15) {
          col = lerpRgb(col, MOUTH_PALATE, palateMask * 0.9);
        }

        return { scaleX, scaleY, offsetUp, colorSrgb: col };
      },
    }),
  );

  // 3) OPEN ROARING LOWER MANDIBLE (hinged cleanly inside skull rear)
  const jawPts = [
    new THREE.Vector3(0, 2.86, 1.5),
    new THREE.Vector3(0, 2.71, 1.82),
    new THREE.Vector3(0, 2.55, 2.15),
    new THREE.Vector3(0, 2.43, 2.44),
  ];
  const jawRadii: Array<[number, number]> = [
    [0.24, 0.15],
    [0.2, 0.135],
    [0.145, 0.115],
    [0.095, 0.082],
  ];
  skin.push(
    createSculptedTube(jawPts, jawRadii, 24, 18, 1.1, 1.0, {
      shapePower: 2.35,
      modulate: (t, _theta, _cosTheta, sinTheta) => {
        const floorMask = smoothstep(0.28, 0.76, sinTheta) * smoothstep(0.12, 0.3, t);
        const chinCream = smoothstep(0.1, -0.75, sinTheta);
        let col = lerpRgb(FLANK_TAUPE, BELLY_CREAM, chinCream);
        if (floorMask > 0) {
          col = lerpRgb(col, MOUTH_PALATE, floorMask * 0.88);
        }
        return {
          scaleY: 1.0 - floorMask * 0.38,
          colorSrgb: col,
        };
      },
    }),
  );

  // 4) MUSCULAR CHEEK / JAW ADDUCTOR WEB & CURVED FLESHY TONGUE (joins upper & lower jaws!)
  for (const dir of [-1, 1] as const) {
    const webPts = [
      new THREE.Vector3(dir * 0.155, 2.91, 1.58),
      new THREE.Vector3(dir * 0.145, 2.78, 1.7),
      new THREE.Vector3(dir * 0.14, 2.66, 1.82),
    ];
    skin.push(
      createSculptedTube(
        webPts,
        [
          [0.048, 0.14],
          [0.042, 0.15],
          [0.024, 0.085],
        ],
        10,
        10,
        0.5,
        0.5,
        {
          modulate: (_t, _theta, cosTheta) => {
            // Outer cheek web matches creamy-tan skin, inner face shifts toward rose palate
            const innerMask = smoothstep(0.15, -0.7, cosTheta * dir);
            return {
              colorSrgb: lerpRgb(BELLY_CREAM, MOUTH_PALATE, innerMask * 0.85),
            };
          },
        },
      ),
    );
  }

  const tonguePts = [
    new THREE.Vector3(0, 2.75, 1.68),
    new THREE.Vector3(0, 2.62, 1.94),
    new THREE.Vector3(0, 2.51, 2.2),
  ];
  skin.push(
    createSculptedTube(
      tonguePts,
      [
        [0.1, 0.055],
        [0.085, 0.045],
        [0.045, 0.024],
      ],
      10,
      10,
      0.5,
      0.5,
      {
        modulate: () => ({ colorSrgb: TONGUE_ROSE }),
      },
    ),
  );

  // 5) DEEP-SET EYES + SCULPTED WRINKLED EYELID RIMS (recessed cleanly under brow crests)
  for (const dir of [-1, 1] as const) {
    const eyelid = new THREE.TorusGeometry(0.052, 0.017, 6, 14);
    eyelid.rotateY(Math.PI / 2);
    eyelid.scale(0.85, 0.82, 1.15);
    eyelid.translate(dir * 0.212, 3.045, 1.855);
    paintGeometrySrgb(eyelid, 0.24, 0.22, 0.17);
    accent.push(eyelid);

    const eye = new THREE.SphereGeometry(0.042, 10, 8);
    eye.scale(0.85, 0.95, 1.0);
    eye.translate(dir * 0.205, 3.045, 1.855);
    eyes.push(eye);
  }

  // 6) VARIED CURVED IVORY TEETH (rooted cleanly into maxilla and mandible margins)
  for (const dir of [-1, 1] as const) {
    // 9 upper maxillary teeth (progressively smaller toward front & rear corner)
    for (let k = 0; k < 9; k++) {
      const u = k / 8;
      const tz = 1.88 + u * 0.56;
      const ty = 2.86 - u * 0.125;
      const tx = dir * (0.175 - u * 0.082);
      const len = (0.072 + Math.sin(u * Math.PI) * 0.052) * (k === 0 ? 0.72 : 1.0);
      const toothUp = new THREE.ConeGeometry(0.015 + Math.sin(u * Math.PI) * 0.006, len, 6);
      toothUp.scale(0.6, 1.0, 1.05);
      toothUp.rotateX(Math.PI - 0.12);
      toothUp.rotateZ(dir * 0.06);
      toothUp.translate(tx, ty - len * 0.36, tz);
      ivory.push(toothUp);
    }

    // 7 lower mandibular teeth
    for (let k = 0; k < 7; k++) {
      const u = k / 6;
      const tz = 1.9 + u * 0.48;
      const ty = 2.66 - u * 0.19;
      const tx = dir * (0.14 - u * 0.068);
      const len = 0.058 + Math.sin(u * Math.PI) * 0.036;
      const toothLo = new THREE.ConeGeometry(0.013 + Math.sin(u * Math.PI) * 0.004, len, 6);
      toothLo.scale(0.62, 1.0, 1.0);
      toothLo.rotateX(-0.34);
      toothLo.rotateZ(-dir * 0.06);
      toothLo.translate(tx, ty + len * 0.34, tz);
      ivory.push(toothLo);
    }
  }

  // 7) MUSCULAR HIND LEGS & SCULPTED 3-TOED AVIAN FEET (grounded solidly at y = 0)
  for (const dir of [-1, 1] as const) {
    // Natural walking stride: right leg (+1) forward, left leg (-1) slightly back
    const footZ = dir === 1 ? 0.28 : -0.18;
    const footX = dir * 0.46;

    // Thick hip/caudofemoralis muscle anchor tucked inside torso flank -> knee -> hock -> ankle
    const legPts = [
      new THREE.Vector3(dir * 0.28, 1.88, -0.34),
      new THREE.Vector3(dir * 0.49, 1.56, footZ * 0.32 - 0.08),
      new THREE.Vector3(dir * 0.48, 1.12, footZ * 0.56 + 0.24),
      new THREE.Vector3(dir * 0.45, 0.62, footZ * 0.44 - 0.24),
      new THREE.Vector3(footX, 0.12, footZ - 0.04),
    ];
    const legRadii: Array<[number, number]> = [
      [0.32, 0.42],
      [0.27, 0.34],
      [0.2, 0.24],
      [0.13, 0.15],
      [0.115, 0.12],
    ];
    skin.push(
      createSculptedTube(legPts, legRadii, 30, 16, 1.6, 1.0, {
        shapePower: 2.1,
        modulate: (t, _theta, cosTheta, sinTheta) => {
          // Calf gastrocnemius bulge around t = 0.58..0.76 + knee/hock shading
          const calf = smoothstep(0.54, 0.64, t) * (1 - smoothstep(0.74, 0.86, t));
          const kneeCrease =
            smoothstep(0.42, 0.5, t) * (1 - smoothstep(0.56, 0.64, t)) * 0.28;
          const hockCrease =
            smoothstep(0.72, 0.8, t) * (1 - smoothstep(0.84, 0.92, t)) * 0.3;
          const innerCream = smoothstep(0.1, -0.82, cosTheta * dir);
          let col = lerpRgb(DORSAL_OLIVE, FLANK_TAUPE, smoothstep(0.6, -0.4, sinTheta));
          col = lerpRgb(col, BELLY_CREAM, innerCream * 0.72);
          col = lerpRgb(col, CREASE_DARK, clamp01(kneeCrease + hockCrease));
          return {
            scaleX: 1.0 + calf * 0.12,
            scaleY: 1.0 + calf * 0.18,
            colorSrgb: col,
          };
        },
      }),
    );

    // Flat-soled fleshy heel cushion grounded strictly at y = 0.0..0.14
    const heelPad = new THREE.SphereGeometry(0.145, 12, 8);
    const hpPos = heelPad.getAttribute('position');
    for (let i = 0; i < hpPos.count; i++) {
      const py = hpPos.getY(i) * 0.52 + 0.072;
      hpPos.setXYZ(i, hpPos.getX(i) * 1.08, Math.max(0.0, py), hpPos.getZ(i) * 1.24);
    }
    heelPad.computeVertexNormals();
    heelPad.translate(footX, 0, footZ);
    applyBoxWorldUv(heelPad, 1.4);
    paintGeometrySrgb(heelPad, 0.38, 0.36, 0.27);
    skin.push(heelPad);

    // 3 articulated curved toes + curved sharp ivory claws resting firmly at y = 0.0
    const toeSpecs: Array<[number, number, number]> = [
      [-0.4, 0.31, 0.056],
      [0.0, 0.41, 0.066],
      [0.4, 0.31, 0.056],
    ];
    for (const [spread, toeLen, toeRad] of toeSpecs) {
      const tx = Math.sin(spread);
      const tz = Math.cos(spread);
      const startX = footX + tx * 0.06;
      const startZ = footZ + tz * 0.08;
      const endX = footX + tx * toeLen;
      const endZ = footZ + tz * toeLen;
      const midX = (startX + endX) * 0.5;
      const midZ = (startZ + endZ) * 0.5;

      const toePts = [
        new THREE.Vector3(startX, 0.08, startZ),
        new THREE.Vector3(midX, 0.075, midZ),
        new THREE.Vector3(endX, 0.048, endZ),
      ];
      skin.push(
        createSculptedTube(
          toePts,
          [
            [toeRad * 1.1, toeRad * 0.92],
            [toeRad * 0.9, toeRad * 0.85],
            [toeRad * 0.68, toeRad * 0.65],
          ],
          8,
          8,
          0.5,
          0.5,
          {
            modulate: (_t, _theta, _c, s) => ({
              colorSrgb: s < 0 ? CREASE_DARK : DORSAL_OLIVE,
            }),
          },
        ),
      );

      // Curved sharp talon tip resting down toward y = 0.005
      const clawPts = [
        new THREE.Vector3(endX - tx * 0.02, 0.054, endZ - tz * 0.02),
        new THREE.Vector3(endX + tx * 0.065, 0.042, endZ + tz * 0.065),
        new THREE.Vector3(endX + tx * 0.135, 0.014, endZ + tz * 0.135),
      ];
      ivory.push(
        createLoftedBodyTube(
          clawPts,
          [
            [toeRad * 0.52, toeRad * 0.58],
            [toeRad * 0.34, toeRad * 0.38],
            [0.01, 0.012],
          ],
          7,
          6,
          0.5,
          0.5,
        ),
      );
    }

    // Small inner rear dewclaw (hallux)
    const dewStart = new THREE.Vector3(footX - dir * 0.06, 0.22, footZ - 0.1);
    const dewEnd = new THREE.Vector3(footX - dir * 0.11, 0.16, footZ - 0.2);
    skin.push(
      createSculptedTube(
        [dewStart, dewEnd],
        [
          [0.036, 0.036],
          [0.024, 0.024],
        ],
        4,
        6,
        0.3,
        0.3,
        { modulate: () => ({ colorSrgb: DORSAL_OLIVE }) },
      ),
    );
    ivory.push(
      createLoftedBodyTube(
        [dewEnd, new THREE.Vector3(footX - dir * 0.14, 0.11, footZ - 0.26)],
        [
          [0.022, 0.024],
          [0.008, 0.008],
        ],
        4,
        6,
        0.3,
        0.3,
      ),
    );
  }

  // 8) TINY ARTICULATED T-REX FOREARMS WITH TWIN CURVED CLAWS (tucked close under chest)
  for (const dir of [-1, 1] as const) {
    const armPts = [
      new THREE.Vector3(dir * 0.38, 1.96, 0.72),
      new THREE.Vector3(dir * 0.45, 1.68, 0.68),
      new THREE.Vector3(dir * 0.43, 1.54, 0.86),
      new THREE.Vector3(dir * 0.38, 1.44, 1.05),
    ];
    skin.push(
      createSculptedTube(
        armPts,
        [
          [0.095, 0.11],
          [0.064, 0.068],
          [0.048, 0.052],
          [0.038, 0.042],
        ],
        14,
        10,
        0.8,
        0.8,
        {
          modulate: (_t, _theta, cosTheta) => ({
            colorSrgb: lerpRgb(
              DORSAL_OLIVE,
              BELLY_CREAM,
              smoothstep(0.1, -0.7, cosTheta * dir) * 0.7,
            ),
          }),
        },
      ),
    );

    // Two small flexed fingers + hooked claws
    for (const fOff of [-0.024, 0.024]) {
      const fBase = new THREE.Vector3(dir * 0.38 + fOff, 1.44, 1.04);
      const fMid = new THREE.Vector3(dir * 0.36 + fOff * 1.15, 1.4, 1.12);
      const fTip = new THREE.Vector3(dir * 0.34 + fOff * 1.2, 1.34, 1.17);
      ivory.push(
        createLoftedBodyTube(
          [fBase, fMid, fTip],
          [
            [0.02, 0.022],
            [0.015, 0.016],
            [0.006, 0.007],
          ],
          5,
          6,
          0.4,
          0.4,
        ),
      );
    }
  }

  return { skinParts: skin, accentParts: accent, ivoryParts: ivory, eyeParts: eyes };
}

/**
 * Triceratops (~4.4 m long, ~2.1 m tall, facing +Z, grounded at y = 0)
/**
 * Watertight 3D curved concave scalloped neck frill for Triceratops with
 * vascular surface relief, parietal shadow basins, and sRGB->linear vertex colors.
 */
function createSculptedTriceratopsFrill(): {
  geo: THREE.BufferGeometry;
  evalRimPoint: (theta: number) => THREE.Vector3;
} {
  const radialSteps = 8;
  const angSegs = 40;
  const frillRotX = -0.52;
  const frillPos = new THREE.Vector3(0, 1.36, 0.94);

  const FRILL_OCHRE: readonly [number, number, number] = [0.58, 0.41, 0.25];
  const FRILL_BASIN: readonly [number, number, number] = [0.32, 0.2, 0.13];
  const FRILL_RIM: readonly [number, number, number] = [0.76, 0.67, 0.47];
  const FRILL_TERRACOTTA: readonly [number, number, number] = [0.54, 0.33, 0.21];

  const evalLocal = (
    rFrac: number,
    theta: number,
    halfThickSign: number,
  ): { pt: THREE.Vector3; colorSrgb: [number, number, number] } => {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const topCleft = Math.max(0, sinT - 0.72) / 0.28;
    const cheekTaper = 1.0 - 0.26 * smoothstep(-0.22, -0.92, sinT);
    const scallopAmp = smoothstep(-0.32, 0.12, sinT) * smoothstep(0.55, 1.0, rFrac);
    const scallop = 1.0 + scallopAmp * 0.046 * Math.cos(theta * 10);

    const radScale = (1.0 - 0.085 * topCleft * topCleft) * cheekTaper * scallop;
    const x = cosT * 0.88 * rFrac * radScale;
    const y = sinT * 0.74 * rFrac * radScale + 0.14 * rFrac;

    // Concave forward-cupping dish curvature + twin shallow parietal basins
    const cupZ =
      0.19 * Math.pow(rFrac, 1.65) * (0.42 + 0.58 * smoothstep(-0.4, 0.8, sinT));
    const basinDistL = Math.hypot(x + 0.34, y - 0.24);
    const basinDistR = Math.hypot(x - 0.34, y - 0.24);
    const basinDepth =
      Math.max(0, 1 - basinDistL / 0.36) + Math.max(0, 1 - basinDistR / 0.36);
    const vascular = Math.sin(rFrac * Math.PI * 5 + theta * 2) * 0.008 * smoothstep(0.2, 0.85, rFrac);

    const halfThick = 0.072 * (1 - rFrac * 0.62) + 0.024;
    const z =
      cupZ +
      halfThickSign * (halfThick - basinDepth * 0.024 + vascular);

    let col = lerpRgb(FRILL_OCHRE, FRILL_TERRACOTTA, smoothstep(0.15, 0.65, rFrac) * 0.55);
    col = lerpRgb(col, FRILL_BASIN, clamp01(basinDepth * 0.68));
    col = lerpRgb(col, FRILL_RIM, smoothstep(0.76, 0.98, rFrac) * 0.75);
    if (halfThickSign < 0) {
      col = lerpRgb(col, FRILL_BASIN, 0.28);
    }

    return { pt: new THREE.Vector3(x, y, z), colorSrgb: col };
  };

  // Continuous ring profile: front (r = 0.08..0.985), rounded outer edge (1.0), back (0.985..0.08)
  const ringProfile: Array<{ r: number; sign: number }> = [];
  for (let i = 0; i <= radialSteps; i++) {
    ringProfile.push({ r: 0.08 + (i / radialSteps) * 0.905, sign: 1 });
  }
  ringProfile.push({ r: 1.0, sign: 0 });
  for (let i = radialSteps; i >= 0; i--) {
    ringProfile.push({ r: 0.08 + (i / radialSteps) * 0.905, sign: -1 });
  }

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const linCol = new THREE.Color();

  for (let i = 0; i < ringProfile.length; i++) {
    const { r, sign } = ringProfile[i];
    for (let j = 0; j <= angSegs; j++) {
      const v = j / angSegs;
      const theta = v * Math.PI * 2;
      const { pt, colorSrgb } = evalLocal(r, theta, sign);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(r * 0.8 + 0.1, v * 2.0);
      linCol.setRGB(clamp01(colorSrgb[0]), clamp01(colorSrgb[1]), clamp01(colorSrgb[2]), THREE.SRGBColorSpace);
      colors.push(linCol.r, linCol.g, linCol.b);
    }
  }

  const stride = angSegs + 1;
  for (let i = 0; i < ringProfile.length - 1; i++) {
    for (let j = 0; j < angSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Cap front & back inner holes cleanly inside the skull junction
  const frontCenterIdx = positions.length / 3;
  positions.push(0, 0.02, 0.08);
  uvs.push(0.5, 0.5);
  linCol.setRGB(FRILL_OCHRE[0], FRILL_OCHRE[1], FRILL_OCHRE[2], THREE.SRGBColorSpace);
  colors.push(linCol.r, linCol.g, linCol.b);
  for (let j = 0; j < angSegs; j++) {
    indices.push(frontCenterIdx, j, j + 1);
  }

  const backCenterIdx = positions.length / 3;
  positions.push(0, 0.02, -0.08);
  uvs.push(0.5, 0.5);
  colors.push(linCol.r, linCol.g, linCol.b);
  const backRow = (ringProfile.length - 1) * stride;
  for (let j = 0; j < angSegs; j++) {
    indices.push(backCenterIdx, backRow + j + 1, backRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.rotateX(frillRotX);
  geo.translate(frillPos.x, frillPos.y, frillPos.z);
  geo.computeVertexNormals();
  ensureUv1(geo);

  const transformMat = new THREE.Matrix4()
    .makeTranslation(frillPos.x, frillPos.y, frillPos.z)
    .multiply(new THREE.Matrix4().makeRotationX(frillRotX));

  const evalRimPoint = (theta: number): THREE.Vector3 => {
    const { pt } = evalLocal(0.99, theta, 0);
    return pt.applyMatrix4(transformMat);
  };

  return { geo, evalRimPoint };
}

/**
 * Photorealistic Jahangir Park Triceratops statue (~4.6 m long, ~2.2 m tall,
 * facing +Z, grounded solidly at y = 0) with 3D concave scalloped neck frill,
 * living horn sheaths, double-curved brow horns, hooked parrot beak, deep-set
 * eye sockets, muscular shoulder/hip folds, and 4 grounded elephantine limbs.
 */
function buildTriceratopsGeometries(): DinoParts {
  const skin: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];
  const ivory: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];

  const DORSAL_UMBER: readonly [number, number, number] = [0.5, 0.36, 0.22];
  const DORSAL_DARK: readonly [number, number, number] = [0.33, 0.23, 0.14];
  const FLANK_OCHRE: readonly [number, number, number] = [0.66, 0.52, 0.33];
  const BELLY_CREAM: readonly [number, number, number] = [0.82, 0.75, 0.57];
  const CREASE_DARK: readonly [number, number, number] = [0.23, 0.17, 0.12];
  const BEAK_SLATE: readonly [number, number, number] = [0.31, 0.26, 0.2];

  const countershade = (sinTheta: number, darkBoost: number = 0): [number, number, number] => {
    const flankT = smoothstep(0.6, -0.05, sinTheta);
    const bellyT = smoothstep(-0.1, -0.78, sinTheta);
    let col = lerpRgb(DORSAL_UMBER, FLANK_OCHRE, flankT);
    col = lerpRgb(col, BELLY_CREAM, bellyT);
    if (darkBoost > 0) col = lerpRgb(col, CREASE_DARK, clamp01(darkBoost));
    return col;
  };

  // 1) HEAVY BARREL TORSO, MUSCULAR SHOULDERS/HIPS & SWEEPING TAIL
  const bodyPts = [
    new THREE.Vector3(-0.18, 0.58, -2.52),
    new THREE.Vector3(-0.11, 0.82, -1.85),
    new THREE.Vector3(-0.02, 1.08, -1.08),
    new THREE.Vector3(0.0, 1.28, -0.35),
    new THREE.Vector3(0.0, 1.32, 0.38),
    new THREE.Vector3(0.0, 1.22, 0.88),
    new THREE.Vector3(0.0, 1.18, 1.18),
  ];
  const bodyRadii: Array<[number, number]> = [
    [0.055, 0.06],
    [0.19, 0.23],
    [0.44, 0.48],
    [0.65, 0.64],
    [0.68, 0.66],
    [0.5, 0.52],
    [0.36, 0.36],
  ];
  skin.push(
    createSculptedTube(bodyPts, bodyRadii, 56, 24, 2.8, 1.0, {
      shapePower: 2.15,
      modulate: (t, _theta, cosTheta, sinTheta) => {
        let scaleX = 1.0;
        let scaleY = 1.0;
        let offsetUp = 0;
        let dark = 0;

        // Lateral compression on tail + low seamless spinal tubercle ridge
        if (t < 0.35) {
          scaleX *= 0.88;
          scaleY *= 1.06;
        }
        const dorsalMask = smoothstep(0.84, 0.99, sinTheta);
        if (dorsalMask > 0) {
          const ridgeWave = Math.sin(t * Math.PI * 26) * 0.5 + 0.5;
          offsetUp += dorsalMask * (0.014 + ridgeWave * 0.016);
          dark += dorsalMask * 0.18;
        }

        // Scapular shoulder flare & hip ilium muscle contours
        const hipFlare =
          smoothstep(0.32, 0.4, t) * (1 - smoothstep(0.46, 0.54, t)) * smoothstep(0.4, 0.85, Math.abs(cosTheta));
        const shoulderFlare =
          smoothstep(0.64, 0.72, t) * (1 - smoothstep(0.8, 0.88, t)) * smoothstep(0.35, 0.85, Math.abs(cosTheta));
        scaleX += (hipFlare + shoulderFlare) * 0.08;

        // Sculpted ribcage & flank skin folds along barrel torso (t = 0.42..0.72)
        const foldEnv =
          smoothstep(0.4, 0.48, t) *
          (1 - smoothstep(0.7, 0.78, t)) *
          smoothstep(0.28, 0.76, Math.abs(cosTheta)) *
          (1 - smoothstep(0.45, 0.82, Math.abs(sinTheta)));
        if (foldEnv > 0) {
          const foldWave = Math.sin((t - 0.4) * Math.PI * 2 * 18);
          scaleX += foldEnv * foldWave * 0.032;
          dark += foldEnv * Math.max(0, -foldWave) * 0.36;
        }

        // Neck skin collar folds behind frill
        const neckEnv = smoothstep(0.78, 0.85, t) * (1 - smoothstep(0.95, 1.0, t));
        if (neckEnv > 0) {
          const fold = Math.sin((t - 0.78) * Math.PI * 2 * 16);
          scaleY += neckEnv * fold * 0.024;
          dark += neckEnv * Math.max(0, -fold) * 0.28;
        }

        const mottle = Math.sin(t * 24 + cosTheta * 3.8) * Math.cos(t * 15 - sinTheta * 3.2);
        let col = countershade(sinTheta, dark);
        if (sinTheta > 0.05 && mottle > 0.25) {
          col = lerpRgb(col, DORSAL_DARK, (mottle - 0.25) * 0.5);
        }

        return { scaleX, scaleY, offsetUp, colorSrgb: col };
      },
    }),
  );

  // 2) 3D CURVED CONCAVE SCALLOPED NECK FRILL + MARGINAL EPOCCIPITAL OSSICLES
  const frill = createSculptedTriceratopsFrill();
  accent.push(frill.geo);

  // 4 symmetric pairs of rounded conical bone ossicles seated cleanly on frill rim scallops
  for (const ang of [
    Math.PI * 0.5 - Math.PI * 0.1,
    Math.PI * 0.5 + Math.PI * 0.1,
    Math.PI * 0.5 - Math.PI * 0.3,
    Math.PI * 0.5 + Math.PI * 0.3,
    Math.PI * 0.5 - Math.PI * 0.5,
    Math.PI * 0.5 + Math.PI * 0.5,
    Math.PI * 0.5 - Math.PI * 0.7,
    Math.PI * 0.5 + Math.PI * 0.7,
  ]) {
    const basePt = frill.evalRimPoint(ang);
    const outDir = new THREE.Vector3(Math.cos(ang), Math.sin(ang) * Math.cos(0.52), -Math.sin(ang) * Math.sin(0.52)).normalize();
    const tipPt = basePt.clone().addScaledVector(outDir, 0.095);
    const midPt = basePt.clone().lerp(tipPt, 0.5);
    ivory.push(
      createLoftedBodyTube(
        [basePt, midPt, tipPt],
        [
          [0.058, 0.042],
          [0.042, 0.03],
          [0.014, 0.012],
        ],
        6,
        8,
        0.4,
        0.4,
      ),
    );
  }

  // 3) WEDGE SKULL, DEEP EYE SOCKETS, JUGAL CHEEK FLARES, NOSTRIL CAVITIES & HOOKED PARROT BEAK
  const headPts = [
    new THREE.Vector3(0, 1.2, 0.98),
    new THREE.Vector3(0, 1.15, 1.32),
    new THREE.Vector3(0, 1.04, 1.66),
    new THREE.Vector3(0, 0.92, 1.92),
    new THREE.Vector3(0, 0.78, 2.1),
  ];
  const headRadii: Array<[number, number]> = [
    [0.37, 0.35],
    [0.35, 0.34],
    [0.25, 0.27],
    [0.17, 0.22],
    [0.085, 0.13],
  ];
  skin.push(
    createSculptedTube(headPts, headRadii, 30, 22, 1.4, 1.0, {
      shapePower: 2.45,
      modulate: (t, _theta, cosTheta, sinTheta) => {
        let scaleX = 1.0;
        let scaleY = 1.0;
        let offsetUp = 0;
        let dark = 0;
        const absSide = Math.abs(cosTheta);

        // Raised supraorbital horn boss bases (t = 0.20..0.42)
        const eyeZone = smoothstep(0.16, 0.25, t) * (1 - smoothstep(0.38, 0.48, t));
        const browBoss = eyeZone * smoothstep(0.35, 0.78, sinTheta) * smoothstep(0.3, 0.75, absSide);
        if (browBoss > 0) {
          scaleX += browBoss * 0.18;
          offsetUp += browBoss * 0.055;
        }

        // Recessed orbital socket directly under brow boss
        const orbitMask =
          eyeZone *
          smoothstep(-0.22, 0.05, sinTheta) *
          (1 - smoothstep(0.24, 0.46, sinTheta)) *
          smoothstep(0.55, 0.88, absSide);
        if (orbitMask > 0) {
          scaleX -= orbitMask * 0.3;
          dark += orbitMask * 0.78;
        }

        // Flaring epijugal cheek horns jutting out at rear-bottom cheeks (t = 0.12..0.30)
        const cheekFlare =
          smoothstep(0.1, 0.2, t) *
          (1 - smoothstep(0.26, 0.36, t)) *
          smoothstep(-0.6, -0.25, sinTheta) *
          (1 - smoothstep(-0.08, 0.1, sinTheta)) *
          smoothstep(0.6, 0.92, absSide);
        if (cheekFlare > 0) {
          scaleX += cheekFlare * 0.28;
          offsetUp -= cheekFlare * 0.03;
        }

        // Large recessed nostril hollows behind beak (t = 0.56..0.78)
        const narisZone = smoothstep(0.54, 0.62, t) * (1 - smoothstep(0.74, 0.83, t));
        const narisMask =
          narisZone *
          smoothstep(-0.18, 0.12, sinTheta) *
          (1 - smoothstep(0.32, 0.58, sinTheta)) *
          smoothstep(0.5, 0.86, absSide);
        if (narisMask > 0) {
          scaleX -= narisMask * 0.26;
          dark += narisMask * 0.72;
        }

        // Hooked rostral parrot beak curving down at tip (t = 0.82..1.0)
        const beakMask = smoothstep(0.8, 0.96, t);
        if (beakMask > 0) {
          scaleX *= 1.0 - beakMask * 0.22;
          offsetUp -= beakMask * 0.032;
        }

        let col = countershade(sinTheta, dark);
        if (beakMask > 0.1) {
          col = lerpRgb(col, BEAK_SLATE, beakMask * 0.82);
        }
        return { scaleX, scaleY, offsetUp, colorSrgb: col };
      },
    }),
  );

  // Lower mandible / predentary chin tucked cleanly under the upper beak
  const jawPts = [
    new THREE.Vector3(0, 0.98, 1.38),
    new THREE.Vector3(0, 0.89, 1.66),
    new THREE.Vector3(0, 0.8, 1.92),
    new THREE.Vector3(0, 0.76, 2.02),
  ];
  skin.push(
    createSculptedTube(
      jawPts,
      [
        [0.24, 0.13],
        [0.19, 0.11],
        [0.12, 0.09],
        [0.065, 0.07],
      ],
      16,
      14,
      0.8,
      0.8,
      {
        shapePower: 2.35,
        modulate: (t, _theta, _c, sinTheta) => {
          const beakTip = smoothstep(0.7, 0.98, t);
          let col = lerpRgb(FLANK_OCHRE, BELLY_CREAM, smoothstep(0.2, -0.7, sinTheta));
          col = lerpRgb(col, BEAK_SLATE, beakTip * 0.75);
          return { colorSrgb: col };
        },
      },
    ),
  );

  // 4) SCULPTED LIVING HORN SHEATHS, DOUBLE-CURVED BROW HORNS, NASAL HORN & RECESSED EYES
  for (const dir of [-1, 1] as const) {
    // Skin collar sheath bridging skull brow into ivory horn root
    const sheathPts = [
      new THREE.Vector3(dir * 0.2, 1.3, 1.24),
      new THREE.Vector3(dir * 0.27, 1.36, 1.37),
    ];
    skin.push(
      createSculptedTube(
        sheathPts,
        [
          [0.115, 0.115],
          [0.088, 0.088],
        ],
        6,
        10,
        0.4,
        0.4,
        { modulate: () => ({ colorSrgb: DORSAL_DARK }) },
      ),
    );

    // Classic S-curved sweeping Triceratops brow horns (up-out -> forward -> slightly up at tip)
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.24, 1.34, 1.3),
      new THREE.Vector3(dir * 0.34, 1.44, 1.56),
      new THREE.Vector3(dir * 0.37, 1.46, 1.84),
      new THREE.Vector3(dir * 0.34, 1.54, 2.12),
    ]);
    ivory.push(
      createLoftedBodyTube(
        hornCurve.getPoints(6),
        [
          [0.084, 0.086],
          [0.068, 0.07],
          [0.044, 0.046],
          [0.016, 0.016],
        ],
        16,
        12,
        1.2,
        1.0,
      ),
    );

    // Sculpted eyelid ring + recessed glossy dark eyeball inside orbital cavity
    const eyelid = new THREE.TorusGeometry(0.048, 0.016, 6, 12);
    eyelid.rotateY(Math.PI / 2);
    eyelid.scale(0.85, 0.85, 1.15);
    eyelid.translate(dir * 0.272, 1.16, 1.38);
    paintGeometrySrgb(eyelid, 0.24, 0.18, 0.12);
    accent.push(eyelid);

    const eye = new THREE.SphereGeometry(0.038, 10, 8);
    eye.scale(0.85, 0.95, 1.0);
    eye.translate(dir * 0.264, 1.16, 1.38);
    eyes.push(eye);
  }

  // Curved stout nasal horn anchored in a thickened skin boss
  const noseBoss = new THREE.SphereGeometry(0.095, 10, 8);
  noseBoss.scale(0.88, 0.85, 1.2);
  noseBoss.translate(0, 1.03, 1.82);
  paintGeometrySrgb(noseBoss, 0.35, 0.26, 0.18);
  skin.push(noseBoss);

  ivory.push(
    createLoftedBodyTube(
      [
        new THREE.Vector3(0, 1.03, 1.82),
        new THREE.Vector3(0, 1.14, 1.88),
        new THREE.Vector3(0, 1.27, 1.94),
      ],
      [
        [0.068, 0.082],
        [0.046, 0.056],
        [0.016, 0.018],
      ],
      10,
      10,
      0.8,
      0.8,
    ),
  );

  // 5) 4 MUSCULAR ELEPHANTINE LIMBS WITH ELBOW/KNEE WRINKLES & HOOFED FEET (grounded at y = 0)
  const limbSpecs: Array<{
    isFront: boolean;
    dir: number;
    hipX: number;
    hipY: number;
    hipZ: number;
    kneeX: number;
    kneeY: number;
    kneeZ: number;
    footX: number;
    footZ: number;
  }> = [
    {
      isFront: true,
      dir: -1,
      hipX: -0.42,
      hipY: 1.02,
      hipZ: 0.44,
      kneeX: -0.56,
      kneeY: 0.56,
      kneeZ: 0.34,
      footX: -0.48,
      footZ: 0.46,
    },
    {
      isFront: true,
      dir: 1,
      hipX: 0.42,
      hipY: 1.02,
      hipZ: 0.44,
      kneeX: 0.56,
      kneeY: 0.56,
      kneeZ: 0.26,
      footX: 0.48,
      footZ: 0.35,
    },
    {
      isFront: false,
      dir: -1,
      hipX: -0.44,
      hipY: 1.14,
      hipZ: -0.64,
      kneeX: -0.54,
      kneeY: 0.64,
      kneeZ: -0.52,
      footX: -0.5,
      footZ: -0.66,
    },
    {
      isFront: false,
      dir: 1,
      hipX: 0.44,
      hipY: 1.14,
      hipZ: -0.64,
      kneeX: 0.54,
      kneeY: 0.64,
      kneeZ: -0.6,
      footX: 0.5,
      footZ: -0.74,
    },
  ];

  for (const leg of limbSpecs) {
    const legPts = [
      new THREE.Vector3(leg.hipX, leg.hipY, leg.hipZ),
      new THREE.Vector3(leg.kneeX, leg.kneeY, leg.kneeZ),
      new THREE.Vector3(leg.footX, 0.13, leg.footZ),
    ];
    const rTop = leg.isFront ? 0.25 : 0.29;
    const rMid = leg.isFront ? 0.19 : 0.21;
    const rBot = leg.isFront ? 0.175 : 0.185;

    skin.push(
      createSculptedTube(
        legPts,
        [
          [rTop, rTop * 1.15],
          [rMid, rMid * 1.08],
          [rBot, rBot],
        ],
        20,
        14,
        1.2,
        1.0,
        {
          modulate: (t, _theta, cosTheta, sinTheta) => {
            const jointFold =
              smoothstep(0.36, 0.48, t) * (1 - smoothstep(0.56, 0.68, t)) * Math.sin(t * Math.PI * 18);
            const innerCream = smoothstep(0.1, -0.8, cosTheta * leg.dir);
            let col = lerpRgb(DORSAL_UMBER, FLANK_OCHRE, smoothstep(0.6, -0.4, sinTheta));
            col = lerpRgb(col, BELLY_CREAM, innerCream * 0.68);
            col = lerpRgb(col, CREASE_DARK, clamp01(Math.max(0, -jointFold) * 0.45));
            return {
              scaleX: 1.0 + jointFold * 0.04,
              colorSrgb: col,
            };
          },
        },
      ),
    );

    // Broad flat-soled elephantine foot pad grounded firmly at y = 0.0..0.14
    const footPad = new THREE.SphereGeometry(rBot * 1.24, 12, 8);
    const fpPos = footPad.getAttribute('position');
    for (let i = 0; i < fpPos.count; i++) {
      const py = fpPos.getY(i) * 0.48 + 0.072;
      fpPos.setXYZ(i, fpPos.getX(i) * 1.08, Math.max(0.0, py), fpPos.getZ(i) * 1.16);
    }
    footPad.computeVertexNormals();
    footPad.translate(leg.footX, 0, leg.footZ + 0.02);
    applyBoxWorldUv(footPad, 1.2);
    paintGeometrySrgb(footPad, 0.46, 0.34, 0.22);
    skin.push(footPad);

    // 3 short rounded toes + blunt rounded ivory hoof-nails seated on ground
    for (const spread of [-0.46, 0.0, 0.46]) {
      const tx = Math.sin(spread);
      const tz = Math.cos(spread);
      const toeX = leg.footX + tx * (rBot * 1.18);
      const toeZ = leg.footZ + 0.02 + tz * (rBot * 1.22);

      const toe = new THREE.SphereGeometry(0.056, 8, 6);
      toe.scale(0.95, 0.72, 1.3);
      toe.rotateY(spread);
      toe.translate(toeX, 0.045, toeZ);
      applyBoxWorldUv(toe, 1.4);
      paintGeometrySrgb(toe, 0.42, 0.31, 0.2);
      skin.push(toe);

      const hoof = new THREE.SphereGeometry(0.04, 8, 6);
      hoof.scale(0.92, 0.68, 1.25);
      hoof.rotateY(spread);
      hoof.translate(toeX + tx * 0.052, 0.03, toeZ + tz * 0.052);
      ivory.push(hoof);
    }
  }

  return { skinParts: skin, accentParts: accent, ivoryParts: ivory, eyeParts: eyes };
}

/**
 * Photorealistic Jahangir Park Brachiosaurus statue (~6.9 m long, ~5.7 m tall,
 * facing +Z, grounded solidly at y = 0) with continuous sculpted nuchal/dorsal
 * crest (zero floating spheres), high-domed crest skull with recessed eyes & nares,
 * muscular pectoral shoulders, ribbed torso, elephantine legs, and countershaded
 * slate-sage-to-limestone-cream vertex colors.
 */
function buildBrachiosaurusGeometries(): DinoParts {
  const skin: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];
  const ivory: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];

  const DORSAL_SLATE: readonly [number, number, number] = [0.35, 0.4, 0.39];
  const DORSAL_DARK: readonly [number, number, number] = [0.24, 0.28, 0.28];
  const FLANK_SAGE: readonly [number, number, number] = [0.5, 0.53, 0.48];
  const BELLY_CREAM: readonly [number, number, number] = [0.76, 0.75, 0.64];
  const CREASE_DARK: readonly [number, number, number] = [0.2, 0.22, 0.21];

  const countershade = (sinTheta: number, darkBoost: number = 0): [number, number, number] => {
    const flankT = smoothstep(0.62, -0.05, sinTheta);
    const bellyT = smoothstep(-0.08, -0.78, sinTheta);
    let col = lerpRgb(DORSAL_SLATE, FLANK_SAGE, flankT);
    col = lerpRgb(col, BELLY_CREAM, bellyT);
    if (darkBoost > 0) col = lerpRgb(col, CREASE_DARK, clamp01(darkBoost));
    return col;
  };

  // 1) TOWERING S-CURVED SPINE: sweeping tail -> sloped muscular pelvis -> high shoulder arch -> soaring neck
  const spinePts = [
    new THREE.Vector3(-0.28, 0.72, -3.55),
    new THREE.Vector3(-0.16, 1.16, -2.62),
    new THREE.Vector3(-0.04, 1.62, -1.62),
    new THREE.Vector3(0.0, 2.02, -0.62),
    new THREE.Vector3(0.0, 2.54, 0.38),
    new THREE.Vector3(0.0, 3.04, 1.04),
    new THREE.Vector3(0.0, 3.78, 1.48),
    new THREE.Vector3(0.0, 4.58, 1.92),
    new THREE.Vector3(0.0, 5.26, 2.3),
    new THREE.Vector3(0.0, 5.46, 2.48),
  ];
  const spineRadii: Array<[number, number]> = [
    [0.065, 0.075],
    [0.21, 0.26],
    [0.43, 0.5],
    [0.7, 0.76],
    [0.83, 0.94],
    [0.57, 0.66],
    [0.36, 0.42],
    [0.26, 0.32],
    [0.2, 0.24],
    [0.18, 0.2],
  ];
  skin.push(
    createSculptedTube(spinePts, spineRadii, 74, 24, 4.2, 1.0, {
      shapePower: 2.15,
      modulate: (t, _theta, cosTheta, sinTheta) => {
        let scaleX = 1.0;
        let scaleY = 1.0;
        let offsetUp = 0;
        let dark = 0;

        // Lateral tail compression + continuous flush nuchal/dorsal spine ridge (NO floating spheres!)
        if (t < 0.32) {
          scaleX *= 0.86;
          scaleY *= 1.08;
        }
        const dorsalMask = smoothstep(0.84, 0.99, sinTheta) * smoothstep(0.14, 0.24, t) * (1 - smoothstep(0.92, 0.99, t));
        if (dorsalMask > 0) {
          const crestWave = Math.sin(t * Math.PI * 32) * 0.5 + 0.5;
          offsetUp += dorsalMask * (0.02 + crestWave * 0.024);
          dark += dorsalMask * 0.22;
        }

        // Massive high pectoral/scapular shoulder arch & hip gluteal flare
        const hipFlare =
          smoothstep(0.28, 0.36, t) * (1 - smoothstep(0.42, 0.5, t)) * smoothstep(0.35, 0.85, Math.abs(cosTheta));
        const shoulderFlare =
          smoothstep(0.46, 0.55, t) * (1 - smoothstep(0.64, 0.72, t)) * smoothstep(0.3, 0.85, Math.abs(cosTheta));
        scaleX += hipFlare * 0.08 + shoulderFlare * 0.1;

        // Ribcage undulations & flank skin folds along barrel torso (t = 0.36..0.56)
        const ribEnv =
          smoothstep(0.35, 0.41, t) *
          (1 - smoothstep(0.54, 0.61, t)) *
          smoothstep(0.28, 0.76, Math.abs(cosTheta)) *
          (1 - smoothstep(0.42, 0.82, Math.abs(sinTheta)));
        if (ribEnv > 0) {
          const ribWave = Math.sin((t - 0.35) * Math.PI * 2 * 16);
          scaleX += ribEnv * ribWave * 0.036;
          dark += ribEnv * Math.max(0, -ribWave) * 0.36;
        }

        // Transverse neck throat folds along soaring neck (t = 0.66..0.96)
        const neckEnv = smoothstep(0.65, 0.72, t) * (1 - smoothstep(0.95, 1.0, t));
        if (neckEnv > 0) {
          const throatMask = smoothstep(0.15, -0.85, sinTheta);
          const foldWave = Math.sin((t - 0.65) * Math.PI * 2 * 24);
          scaleY += neckEnv * foldWave * 0.022;
          dark += neckEnv * Math.max(0, -foldWave) * (0.14 + throatMask * 0.22);
        }

        // Subtle dappled slate-grey park sculpture spotting on back & upper flanks
        const spotPattern =
          Math.sin(t * 36 + cosTheta * 5.2) * Math.cos(t * 21 - sinTheta * 4.1);
        let col = countershade(sinTheta, dark);
        if (sinTheta > 0.05 && spotPattern > 0.26) {
          col = lerpRgb(col, DORSAL_DARK, (spotPattern - 0.26) * 0.56);
        }

        return { scaleX, scaleY, offsetUp, colorSrgb: col };
      },
    }),
  );

  // 2) INTEGRATED CREST-DOMED BRACHIOSAURUS HEAD, SPATULATE SNOUT & LOWER JAW
  const headPts = [
    new THREE.Vector3(0, 5.44, 2.34),
    new THREE.Vector3(0, 5.52, 2.54),
    new THREE.Vector3(0, 5.47, 2.74),
    new THREE.Vector3(0, 5.36, 2.96),
  ];
  const headRadii: Array<[number, number]> = [
    [0.21, 0.23],
    [0.21, 0.25],
    [0.165, 0.2],
    [0.125, 0.13],
  ];
  skin.push(
    createSculptedTube(headPts, headRadii, 28, 20, 1.2, 1.0, {
      shapePower: 2.35,
      modulate: (t, _theta, cosTheta, sinTheta) => {
        let scaleX = 1.0;
        let scaleY = 1.0;
        let offsetUp = 0;
        let dark = 0;
        const absSide = Math.abs(cosTheta);

        // Smooth integrated high nasal crest dome (replaces detached ball crest!)
        const crestEnv = smoothstep(0.16, 0.34, t) * (1 - smoothstep(0.56, 0.78, t));
        const crestMask = crestEnv * smoothstep(0.28, 0.88, sinTheta);
        if (crestMask > 0) {
          offsetUp += crestMask * 0.175;
          scaleX *= 1.0 - crestMask * 0.22;
        }

        // High-set recessed nasal cavities along sides of the domed crest
        const narisMask =
          crestEnv *
          smoothstep(0.18, 0.45, sinTheta) *
          (1 - smoothstep(0.58, 0.82, sinTheta)) *
          smoothstep(0.52, 0.88, absSide);
        if (narisMask > 0) {
          scaleX -= narisMask * 0.24;
          dark += narisMask * 0.72;
        }

        // Supraorbital brow rims + recessed eye sockets (t = 0.16..0.38)
        const eyeZone = smoothstep(0.12, 0.22, t) * (1 - smoothstep(0.34, 0.44, t));
        const browMask = eyeZone * smoothstep(0.28, 0.65, sinTheta) * smoothstep(0.35, 0.75, absSide);
        if (browMask > 0) {
          scaleX += browMask * 0.12;
          offsetUp += browMask * 0.032;
        }
        const orbitMask =
          eyeZone *
          smoothstep(-0.22, 0.04, sinTheta) *
          (1 - smoothstep(0.2, 0.42, sinTheta)) *
          smoothstep(0.55, 0.88, absSide);
        if (orbitMask > 0) {
          scaleX -= orbitMask * 0.28;
          dark += orbitMask * 0.76;
        }

        // Broad spatulate sauropod muzzle flare at tip
        const muzzleMask = smoothstep(0.75, 0.98, t);
        if (muzzleMask > 0) {
          scaleX += muzzleMask * 0.18;
          scaleY *= 1.0 - muzzleMask * 0.14;
        }

        return { scaleX, scaleY, offsetUp, colorSrgb: countershade(sinTheta, dark) };
      },
    }),
  );

  // Sleek sculpted lower mandible tucked smoothly under the snout
  const jawPts = [
    new THREE.Vector3(0, 5.31, 2.44),
    new THREE.Vector3(0, 5.29, 2.68),
    new THREE.Vector3(0, 5.27, 2.91),
  ];
  skin.push(
    createSculptedTube(
      jawPts,
      [
        [0.16, 0.095],
        [0.13, 0.082],
        [0.105, 0.068],
      ],
      14,
      14,
      0.8,
      0.8,
      {
        shapePower: 2.3,
        modulate: (_t, _theta, _c, sinTheta) => ({
          colorSrgb: lerpRgb(FLANK_SAGE, BELLY_CREAM, smoothstep(0.2, -0.7, sinTheta)),
        }),
      },
    ),
  );

  // Sculpted eyelid rims + deeply recessed dark eyes
  for (const dir of [-1, 1] as const) {
    const eyelid = new THREE.TorusGeometry(0.044, 0.015, 6, 12);
    eyelid.rotateY(Math.PI / 2);
    eyelid.scale(0.85, 0.85, 1.12);
    eyelid.translate(dir * 0.172, 5.51, 2.55);
    paintGeometrySrgb(eyelid, 0.2, 0.22, 0.21);
    accent.push(eyelid);

    const eye = new THREE.SphereGeometry(0.036, 10, 8);
    eye.scale(0.85, 0.95, 1.0);
    eye.translate(dir * 0.166, 5.51, 2.55);
    eyes.push(eye);
  }

  // 3) 4 TOWERING COLUMNAR LIMBS (LONGER FORELEGS THAN HINDLEGS) WITH WRINKLED SKIN & ROUNDED TOES
  const limbSpecs: Array<{
    isFront: boolean;
    dir: number;
    hipX: number;
    hipY: number;
    hipZ: number;
    midX: number;
    midY: number;
    midZ: number;
    footX: number;
    footZ: number;
  }> = [
    {
      isFront: true,
      dir: -1,
      hipX: -0.52,
      hipY: 2.36,
      hipZ: 0.48,
      midX: -0.59,
      midY: 1.24,
      midZ: 0.46,
      footX: -0.56,
      footZ: 0.52,
    },
    {
      isFront: true,
      dir: 1,
      hipX: 0.52,
      hipY: 2.36,
      hipZ: 0.48,
      midX: 0.59,
      midY: 1.24,
      midZ: 0.38,
      footX: 0.56,
      footZ: 0.4,
    },
    {
      isFront: false,
      dir: -1,
      hipX: -0.54,
      hipY: 1.82,
      hipZ: -0.78,
      midX: -0.6,
      midY: 0.96,
      midZ: -0.7,
      footX: -0.58,
      footZ: -0.74,
    },
    {
      isFront: false,
      dir: 1,
      hipX: 0.54,
      hipY: 1.82,
      hipZ: -0.78,
      midX: 0.6,
      midY: 0.96,
      midZ: -0.78,
      footX: 0.58,
      footZ: -0.84,
    },
  ];

  for (const leg of limbSpecs) {
    const legPts = [
      new THREE.Vector3(leg.hipX, leg.hipY, leg.hipZ),
      new THREE.Vector3(leg.midX, leg.midY, leg.midZ),
      new THREE.Vector3(leg.footX, 0.16, leg.footZ),
    ];
    const rTop = leg.isFront ? 0.35 : 0.33;
    const rMid = leg.isFront ? 0.27 : 0.25;
    const rBot = 0.25;

    skin.push(
      createSculptedTube(
        legPts,
        [
          [rTop, rTop * 1.12],
          [rMid, rMid * 1.06],
          [rBot, rBot],
        ],
        24,
        16,
        1.5,
        1.0,
        {
          modulate: (t, _theta, cosTheta, sinTheta) => {
            const jointWrinkle =
              smoothstep(0.35, 0.46, t) * (1 - smoothstep(0.58, 0.7, t)) * Math.sin(t * Math.PI * 22);
            const ankleWrinkle =
              smoothstep(0.78, 0.88, t) * Math.sin(t * Math.PI * 28);
            const innerCream = smoothstep(0.1, -0.8, cosTheta * leg.dir);
            let col = lerpRgb(DORSAL_SLATE, FLANK_SAGE, smoothstep(0.6, -0.4, sinTheta));
            col = lerpRgb(col, BELLY_CREAM, innerCream * 0.65);
            col = lerpRgb(
              col,
              CREASE_DARK,
              clamp01(Math.max(0, -jointWrinkle) * 0.42 + Math.max(0, -ankleWrinkle) * 0.35),
            );
            return {
              scaleX: 1.0 + (jointWrinkle + ankleWrinkle) * 0.036,
              colorSrgb: col,
            };
          },
        },
      ),
    );

    // Broad columnar elephantine foot pad grounded firmly at y = 0.0..0.18
    const footPad = new THREE.SphereGeometry(rBot * 1.24, 14, 8);
    const fpPos = footPad.getAttribute('position');
    for (let i = 0; i < fpPos.count; i++) {
      const py = fpPos.getY(i) * 0.5 + 0.09;
      fpPos.setXYZ(i, fpPos.getX(i) * 1.06, Math.max(0.0, py), fpPos.getZ(i) * 1.12);
    }
    footPad.computeVertexNormals();
    footPad.translate(leg.footX, 0, leg.footZ + 0.02);
    applyBoxWorldUv(footPad, 1.0);
    paintGeometrySrgb(footPad, 0.34, 0.38, 0.36);
    skin.push(footPad);

    // 3 short rounded elephantine toes + blunt ivory hoof nails seated on ground
    for (const spread of [-0.45, 0.0, 0.45]) {
      const tx = Math.sin(spread);
      const tz = Math.cos(spread);
      const toeX = leg.footX + tx * (rBot * 1.18);
      const toeZ = leg.footZ + 0.02 + tz * (rBot * 1.22);

      const toe = new THREE.SphereGeometry(0.074, 8, 6);
      toe.scale(0.95, 0.72, 1.22);
      toe.rotateY(spread);
      toe.translate(toeX, 0.055, toeZ);
      applyBoxWorldUv(toe, 1.2);
      paintGeometrySrgb(toe, 0.32, 0.36, 0.34);
      skin.push(toe);

      const nail = new THREE.SphereGeometry(0.05, 8, 6);
      nail.scale(0.92, 0.7, 1.18);
      nail.rotateY(spread);
      nail.translate(toeX + tx * 0.062, 0.036, toeZ + tz * 0.062);
      ivory.push(nail);
    }
  }

  return { skinParts: skin, accentParts: accent, ivoryParts: ivory, eyeParts: eyes };
}

// Note: Stegosaurus sculpture geometry is now built by dedicated SDF Surface Nets module
// ./StegosaurusSculptBuilder.ts (buildStegosaurusSculptParts) for seamless organic anatomy.

// =============================================================================
// 3. HERITAGE SLATTED LITTER BINS & DIRECTIONAL WAYFINDING SIGNPOSTS
// =============================================================================

function createBinPadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.4, 0.44, 0.06, 10);
  geo.translate(0, 0.03, 0);
  applyBoxWorldUv(geo, 0.65);
  return geo;
}

function createBinFrameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Lower plinth base collar + mounting ribs
  const base = new THREE.CylinderGeometry(0.24, 0.29, 0.12, 12);
  base.translate(0, 0.06, 0);
  parts.push(base);
  const footPost = new THREE.CylinderGeometry(0.08, 0.1, 0.18, 10);
  footPost.translate(0, 0.16, 0);
  parts.push(footPost);
  // 10 vertical heritage slatted cage bars surrounding liner drum
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const bar = new THREE.BoxGeometry(0.038, 0.68, 0.026);
    bar.rotateY(-a);
    bar.translate(Math.sin(a) * 0.255, 0.54, Math.cos(a) * 0.255);
    parts.push(bar);
  }
  // Lower & upper retaining hoop rings
  for (const hy of [0.24, 0.84]) {
    const hoop = new THREE.TorusGeometry(0.265, 0.022, 6, 16);
    hoop.rotateX(Math.PI / 2);
    hoop.translate(0, hy, 0);
    parts.push(hoop);
  }
  // 3 short hood riser struts + domed rain hood lid
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const strut = new THREE.BoxGeometry(0.028, 0.18, 0.028);
    strut.translate(Math.sin(a) * 0.25, 0.94, Math.cos(a) * 0.25);
    parts.push(strut);
  }
  const hood = new THREE.SphereGeometry(0.29, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.44);
  hood.scale(1, 0.58, 1);
  hood.translate(0, 0.98, 0);
  parts.push(hood);
  const knob = new THREE.SphereGeometry(0.04, 8, 6);
  knob.translate(0, 1.15, 0);
  parts.push(knob);
  return mergeNormalized(parts);
}

function createBinLinerGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.22, 0.2, 0.64, 14);
  geo.translate(0, 0.54, 0);
  ensureUv1(geo);
  return geo;
}

function createWayfindingPlinthGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const p1 = new THREE.CylinderGeometry(0.36, 0.42, 0.18, 8);
  p1.translate(0, 0.09, 0);
  parts.push(p1);
  const p2 = new THREE.CylinderGeometry(0.24, 0.31, 0.14, 8);
  p2.translate(0, 0.25, 0);
  parts.push(p2);
  const merged = mergeNormalized(parts);
  applyBoxWorldUv(merged, 0.7);
  return merged;
}

function createWayfindingPostGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Tapered fluted bottle-green cast-iron post (local y = 0.24..3.15 m)
  const post = new THREE.CylinderGeometry(0.06, 0.095, 2.9, 10);
  post.translate(0, 1.69, 0);
  parts.push(post);
  for (const [ry, rr] of [
    [0.52, 0.115],
    [1.82, 0.088],
    [2.78, 0.082],
  ] as Array<[number, number]>) {
    const collar = new THREE.TorusGeometry(rr, 0.02, 6, 12);
    collar.rotateX(Math.PI / 2);
    collar.translate(0, ry, 0);
    parts.push(collar);
  }
  const ball = new THREE.SphereGeometry(0.095, 10, 8);
  ball.translate(0, 3.2, 0);
  parts.push(ball);
  const finial = new THREE.ConeGeometry(0.04, 0.16, 8);
  finial.translate(0, 3.34, 0);
  parts.push(finial);
  // Horizontal sign frame bezel backing
  const frame = new THREE.BoxGeometry(1.56, 0.82, 0.075);
  frame.translate(0, 2.34, 0);
  parts.push(frame);
  // Ornamental top & bottom molding bars on sign frame
  for (const my of [2.76, 1.92]) {
    const bar = new THREE.BoxGeometry(1.66, 0.065, 0.11);
    bar.translate(0, my, 0);
    parts.push(bar);
  }
  return mergeNormalized(parts);
}

// =============================================================================
// 4. MAIN STAGE 7 BUILDER ENTRYPOINT
// =============================================================================

export function buildStage7DinosAndFurniture(
  group: THREE.Group,
  sitePlan: JahangirParkSitePlan,
  mainGate: ParkGateSpec | undefined,
  treePositions: readonly LocalPoint2D[],
  palmPositions: readonly LocalPoint2D[],
  benchPoints: readonly LocalPoint2D[],
  lampPoints: readonly LocalPoint2D[],
  stage6OccupiedPoints: readonly LocalPoint2D[],
  isClearOfProtected: (pt: LocalPoint2D, mAviary: number, mAmphi: number, mNotch: number) => boolean,
  ctx: Stage7BuildContext,
): Stage7Result {
  const { parkMats, castShadows, trackGeo, uniqueName } = ctx;
  const wallRing = sitePlan.wallRing;
  const frame = sitePlan.parkFrame;

  // ---------------------------------------------------------------------------
  // A. Dinosaur Garden Grounded Enclosure + 3 Sculpted Statues + Rockery + Plaque
  // ---------------------------------------------------------------------------
  const aviaryCenter =
    sitePlan.unnamedBuildingRing.length >= 3
      ? {
          x: sitePlan.unnamedBuildingRing.reduce((s, p) => s + p.x, 0) / sitePlan.unnamedBuildingRing.length,
          z: sitePlan.unnamedBuildingRing.reduce((s, p) => s + p.z, 0) / sitePlan.unnamedBuildingRing.length,
        }
      : { x: frame.centerX - 40, z: frame.centerZ + 12 };

  // Prefer open family lawn zone near center-south or west-south away from roads, paths & Stage 6 items
  const dinoCandidates: LocalPoint2D[] = [
    { x: frame.centerX + 26, z: frame.centerZ + 38 },
    { x: frame.centerX - 18, z: frame.centerZ + 44 },
    { x: frame.centerX + 18, z: frame.centerZ - 42 },
    { x: frame.centerX - 44, z: frame.centerZ - 32 },
    { x: frame.centerX + 42, z: frame.centerZ - 26 },
    { x: frame.centerX - 38, z: frame.centerZ + 34 },
  ];

  // Expand radial grid sweep as guaranteed fallback so enclosure is ALWAYS placed cleanly inside park
  for (let r = 20; r <= 78; r += 10) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      dinoCandidates.push({
        x: frame.centerX + Math.cos(ang) * r,
        z: frame.centerZ + Math.sin(ang) * r,
      });
    }
  }

  let dinoCenter: LocalPoint2D | null = null;
  let dinoYaw = 0;
  const checkEnclosureClear = (pt: LocalPoint2D, strictPaths: boolean): boolean => {
    if (!pointInPolygonXZ(pt, wallRing)) return false;
    if (distPointToRingXZ(pt, wallRing) < 9.5) return false;
    if (!isClearOfProtected(pt, 9.2, 8.8, 9.5)) return false;
    if (Math.hypot(pt.x - sitePlan.mackenzieCenter.x, pt.z - sitePlan.mackenzieCenter.z) < 16.5) return false;
    if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 12.0)) return false;
    if (stage6OccupiedPoints.some((op) => Math.hypot(pt.x - op.x, pt.z - op.z) < 11.5)) return false;
    if (strictPaths) {
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 6.4)) return false;
      if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 7.8)) return false;
      if (palmPositions.some((pp) => Math.hypot(pt.x - pp.x, pt.z - pp.z) < 6.8)) return false;
    } else {
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 4.2)) return false;
      if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 5.0)) return false;
    }
    return true;
  };

  for (const strict of [true, false]) {
    if (dinoCenter) break;
    for (const c of dinoCandidates) {
      if (checkEnclosureClear(c, strict)) {
        dinoCenter = c;
        // Orient front viewing side toward Mackenzie Pavilion central plaza
        dinoYaw = Math.atan2(sitePlan.mackenzieCenter.x - c.x, sitePlan.mackenzieCenter.z - c.z);
        break;
      }
    }
  }

  let dinosaurCount = 0;
  if (dinoCenter) {
    const dinoGroup = new THREE.Group();
    dinoGroup.name = uniqueName('jehangir_dinosaur_garden_group');
    dinoGroup.position.set(dinoCenter.x, 0, dinoCenter.z);
    dinoGroup.rotation.y = dinoYaw;
    group.add(dinoGroup);

    const encRx = 7.4;
    const encRz = 4.9;
    // Solid grounded oval masonry kerb wall (baseY = 0.08 anchored into 0.20 m turf slab .. top 0.52 m)
    const wallGeo = trackGeo(createStadiumRingGeometry(encRx, encRz, 0.44, 0.44, 0.08, 48));
    const wallMesh = new THREE.Mesh(wallGeo, parkMats.ochrePlaster);
    wallMesh.name = uniqueName('jehangir_dino_enclosure_wall');
    wallMesh.castShadow = castShadows;
    wallMesh.receiveShadow = true;
    dinoGroup.add(wallMesh);

    // Projecting bullnose ochre coping cap rim (y = 0.50..0.60 m)
    const capGeo = trackGeo(createStadiumRingGeometry(encRx + 0.08, encRz + 0.08, 0.58, 0.095, 0.5, 48));
    const capMesh = new THREE.Mesh(capGeo, parkMats.ochreTrim);
    capMesh.name = uniqueName('jehangir_dino_enclosure_coping');
    capMesh.castShadow = castShadows;
    capMesh.receiveShadow = true;
    dinoGroup.add(capMesh);

    // Grounded sandy soil interior mound rising cleanly to y = 0.48 m in center
    const moundGeo = trackGeo(createStadiumMoundGeometry(encRx - 0.36, encRz - 0.36, 0.12, 0.34, 0.52, 42));
    const moundMesh = new THREE.Mesh(moundGeo, parkMats.soilBorder);
    moundMesh.name = uniqueName('jehangir_dino_enclosure_mound');
    moundMesh.receiveShadow = true;
    dinoGroup.add(moundMesh);

    // Perimeter bottle-green heritage pipe-and-post guard rail (20 posts + twin rails)
    const railParts: THREE.BufferGeometry[] = [];
    const postCount = 20;
    const railPtsTop: THREE.Vector3[] = [];
    const railPtsMid: THREE.Vector3[] = [];
    for (let i = 0; i < postCount; i++) {
      const a = (i / postCount) * Math.PI * 2;
      const px = Math.cos(a) * (encRx - 0.18);
      const pz = Math.sin(a) * (encRz - 0.18);
      const post = new THREE.CylinderGeometry(0.032, 0.036, 0.62, 8);
      post.translate(px, 0.9, pz);
      railParts.push(post);
      const ball = new THREE.SphereGeometry(0.048, 8, 6);
      ball.translate(px, 1.24, pz);
      railParts.push(ball);
      railPtsTop.push(new THREE.Vector3(px, 1.15, pz));
      railPtsMid.push(new THREE.Vector3(px, 0.85, pz));
    }
    const topRailCurve = new THREE.CatmullRomCurve3(railPtsTop, true);
    const midRailCurve = new THREE.CatmullRomCurve3(railPtsMid, true);
    railParts.push(new THREE.TubeGeometry(topRailCurve, 56, 0.024, 6, true));
    railParts.push(new THREE.TubeGeometry(midRailCurve, 56, 0.018, 6, true));
    const railMesh = new THREE.Mesh(trackGeo(mergeNormalized(railParts)), parkMats.ironGreen);
    railMesh.name = uniqueName('jehangir_dino_guard_rail');
    railMesh.castShadow = castShadows;
    railMesh.receiveShadow = true;
    dinoGroup.add(railMesh);

    // Rockery limestone boulders + nestled fern/shrub pockets
    const rockParts: THREE.BufferGeometry[] = [];
    const rockSpecs: Array<[number, number, number, number, number, number, number]> = [
      [-4.9, 0.34, -2.0, 1.35, 0.88, 1.05, 1.1],
      [-3.8, 0.36, -2.8, 1.05, 1.12, 0.92, 2.3],
      [-1.4, 0.42, -3.1, 1.25, 0.78, 0.95, 3.7],
      [1.8, 0.4, -2.9, 1.4, 0.94, 1.08, 4.9],
      [4.5, 0.36, -2.2, 1.22, 0.82, 0.98, 6.2],
      [5.3, 0.32, 0.6, 0.95, 0.64, 0.88, 7.4],
      [-5.2, 0.32, 0.9, 0.92, 0.62, 0.86, 8.8],
      [-0.6, 0.42, 2.9, 0.86, 0.46, 0.72, 9.5],
      [2.8, 0.38, 2.6, 0.78, 0.42, 0.66, 10.6],
      [-2.85, 0.4, 0.28, 1.18, 0.22, 1.24, 11.4], // broad flat pedestal plinth under T-Rex feet
      [2.55, 0.4, 0.3, 1.25, 0.22, 1.32, 12.1], // broad flat pedestal plinth under Triceratops feet
      [0.15, 0.4, -1.65, 1.35, 0.22, 1.65, 13.3], // broad flat pedestal plinth under Brachiosaurus feet
    ];
    for (const [rx, ry, rz, sx, sy, sz, seed] of rockSpecs) {
      const b = createRockBoulderGeometry(sx, sy, sz, seed);
      b.translate(rx, ry - 0.14, rz);
      rockParts.push(b);
    }
    const rockMesh = new THREE.Mesh(trackGeo(mergeNormalized(rockParts)), parkMats.dinoRockery);
    rockMesh.name = uniqueName('jehangir_dino_rockery_boulders');
    rockMesh.castShadow = castShadows;
    rockMesh.receiveShadow = true;
    dinoGroup.add(rockMesh);

    // Low leafy fern/shrub clusters tucked around rockery crevices
    const shrubParts: THREE.BufferGeometry[] = [];
    const shrubSpots: Array<[number, number, number, number]> = [
      [-4.2, 0.42, -1.2, 0.56],
      [-2.4, 0.46, -2.5, 0.64],
      [0.6, 0.48, -2.7, 0.58],
      [3.6, 0.44, -2.1, 0.62],
      [4.6, 0.38, 1.2, 0.48],
      [-4.4, 0.38, 1.5, 0.5],
    ];
    for (const [sx, sy, sz, sr] of shrubSpots) {
      const bush = new THREE.IcosahedronGeometry(sr, 1);
      bush.scale(1.25, 0.68, 1.1);
      bush.translate(sx, sy + sr * 0.32, sz);
      applyBoxWorldUv(bush, 1.1);
      shrubParts.push(bush);
    }
    const shrubMesh = new THREE.Mesh(trackGeo(mergeNormalized(shrubParts)), parkMats.hedgeFoliage);
    shrubMesh.name = uniqueName('jehangir_dino_rockery_ferns');
    shrubMesh.castShadow = castShadows;
    shrubMesh.receiveShadow = true;
    dinoGroup.add(shrubMesh);

    // Merged accent/ivory/eye collections to keep draw calls super lean!
    const allIvory: THREE.BufferGeometry[] = [];
    const allEyes: THREE.BufferGeometry[] = [];

    const placeParts = (
      parts: THREE.BufferGeometry[],
      px: number,
      py: number,
      pz: number,
      yaw: number,
      scale: number = 1,
    ): THREE.BufferGeometry[] => {
      const out: THREE.BufferGeometry[] = [];
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(px, py, pz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
        new THREE.Vector3(scale, scale, scale),
      );
      for (const p of parts) {
        p.applyMatrix4(m);
        out.push(p);
      }
      return out;
    };

    // 1) TYRANNOSAURUS REX (dual-resolution SDF sculpture matching unnamed__2__fa64098b.jpg)
    const trex = buildTRexSculptParts();
    const trexSkin = mergeNormalized(
      [
        ...placeParts(trex.skinParts, -2.85, 0.38, 0.25, 0.42, 0.96),
        ...placeParts(trex.accentParts, -2.85, 0.38, 0.25, 0.42, 0.96),
      ],
      true,
    );
    const trexMesh = new THREE.Mesh(trackGeo(trexSkin), parkMats.dinoTerreGreen);
    trexMesh.name = uniqueName('jehangir_dino_trex');
    trexMesh.castShadow = castShadows;
    trexMesh.receiveShadow = true;
    dinoGroup.add(trexMesh);
    allIvory.push(...placeParts(trex.ivoryParts, -2.85, 0.38, 0.25, 0.42, 0.96));
    allEyes.push(...placeParts(trex.eyeParts, -2.85, 0.38, 0.25, 0.42, 0.96));
    dinosaurCount += 1;

    // 2) TRICERATOPS (dual-resolution SDF sculpture with scalloped concave frill, S-curved brow horns & hooked beak)
    const tri = buildTriceratopsSculptParts();
    const triSkin = mergeNormalized(
      [
        ...placeParts(tri.skinParts, 2.55, 0.38, 0.35, -0.58, 0.96),
        ...placeParts(tri.accentParts, 2.55, 0.38, 0.35, -0.58, 0.96),
      ],
      true,
    );
    const triMesh = new THREE.Mesh(trackGeo(triSkin), parkMats.dinoSandOchre);
    triMesh.name = uniqueName('jehangir_dino_triceratops');
    triMesh.castShadow = castShadows;
    triMesh.receiveShadow = true;
    dinoGroup.add(triMesh);
    allIvory.push(...placeParts(tri.ivoryParts, 2.55, 0.38, 0.35, -0.58, 0.96));
    allEyes.push(...placeParts(tri.eyeParts, 2.55, 0.38, 0.35, -0.58, 0.96));
    dinosaurCount += 1;

    // 3) BRACHIOSAURUS (dual-resolution SDF sculpture reaching ~6.15 m above turf!)
    const brach = buildBrachiosaurusSculptParts();
    const brachSkin = mergeNormalized(
      [
        ...placeParts(brach.skinParts, 0.15, 0.4, -1.65, 0.22, 0.98),
        ...placeParts(brach.accentParts, 0.15, 0.4, -1.65, 0.22, 0.98),
      ],
      true,
    );
    const brachMesh = new THREE.Mesh(trackGeo(brachSkin), parkMats.dinoSlateTeal);
    brachMesh.name = uniqueName('jehangir_dino_brachiosaurus');
    brachMesh.castShadow = castShadows;
    brachMesh.receiveShadow = true;
    dinoGroup.add(brachMesh);
    allIvory.push(...placeParts(brach.ivoryParts, 0.15, 0.4, -1.65, 0.22, 0.98));
    allEyes.push(...placeParts(brach.eyeParts, 0.15, 0.4, -1.65, 0.22, 0.98));
    dinosaurCount += 1;

    // Shared ivory claws, horns, teeth & ossicles draw call
    const ivoryMesh = new THREE.Mesh(trackGeo(mergeNormalized(allIvory)), parkMats.dinoIvoryBone);
    ivoryMesh.name = uniqueName('jehangir_dino_ivory_details');
    ivoryMesh.castShadow = castShadows;
    dinoGroup.add(ivoryMesh);

    // Shared dark eyes draw call
    const eyeMesh = new THREE.Mesh(trackGeo(mergeNormalized(allEyes)), parkMats.ironGreen);
    eyeMesh.name = uniqueName('jehangir_dino_eyes');
    dinoGroup.add(eyeMesh);

    // Grounded Heritage Plaque Lectern right outside the front (+Z) viewing rail
    const lecternBase = new THREE.Mesh(
      trackGeo(createBoxGeometryWorldUV(1.24, 0.16, 0.72, 0.6)),
      parkMats.concreteKerb,
    );
    lecternBase.position.set(0.0, 0.18, encRz + 0.88);
    lecternBase.name = uniqueName('jehangir_dino_plaque_pad');
    lecternBase.receiveShadow = true;
    dinoGroup.add(lecternBase);

    const lecFrameParts: THREE.BufferGeometry[] = [];
    for (const dx of [-0.4, 0.4]) {
      const leg = new THREE.CylinderGeometry(0.032, 0.038, 0.82, 8);
      leg.translate(dx, 0.62, 0);
      lecFrameParts.push(leg);
    }
    const backing = new THREE.BoxGeometry(1.18, 0.62, 0.055);
    backing.rotateX(-0.68);
    backing.translate(0, 1.06, 0.02);
    lecFrameParts.push(backing);
    const lecternFrame = new THREE.Mesh(trackGeo(mergeNormalized(lecFrameParts)), parkMats.ironGreen);
    lecternFrame.position.set(0, 0, encRz + 0.88);
    lecternFrame.name = uniqueName('jehangir_dino_plaque_stand');
    lecternFrame.castShadow = castShadows;
    dinoGroup.add(lecternFrame);

    const plaqueFace = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.08, 0.54)),
      parkMats.dinoPlaqueFace,
    );
    ensureUv1(plaqueFace.geometry);
    plaqueFace.position.set(0, 1.084, encRz + 0.922);
    plaqueFace.rotation.x = -0.68;
    plaqueFace.name = uniqueName('jehangir_dino_plaque_face');
    dinoGroup.add(plaqueFace);
  }

  // ---------------------------------------------------------------------------
  // B. Heritage Cast-Iron Slatted Litter Bins (12 Grounded Instanced Units)
  // ---------------------------------------------------------------------------
  const binTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  const hostPaths = sitePlan.paths.filter(
    (p) =>
      p.id === 'jp_path_central_ring' ||
      p.id === 'jp_path_amphi_promenade' ||
      p.id === 'jp_path_perimeter_loop',
  );
  const allObstacles = [
    ...treePositions,
    ...palmPositions,
    ...lampPoints,
    ...stage6OccupiedPoints,
    ...(dinoCenter ? [dinoCenter] : []),
  ];

  for (const p of hostPaths) {
    if (binTransforms.length >= 12) break;
    for (let i = 0; i < p.points.length - 1; i++) {
      if (binTransforms.length >= 12) break;
      const a = p.points[i];
      const b = p.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 4.0) continue;
      const nx = -(b.z - a.z) / segLen;
      const nz = (b.x - a.x) / segLen;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const bx = (a.x + b.x) * 0.5;
      const bz = (a.z + b.z) * 0.5;
      const off = p.width * 0.5 + 0.72;

      for (const s of [1, -1] as const) {
        const pt = { x: bx + nx * off * s, z: bz + nz * off * s };
        if (!pointInPolygonXZ(pt, wallRing)) continue;
        if (distPointToRingXZ(pt, wallRing) < 2.2) continue;
        if (!isClearOfProtected(pt, 1.5, 1.4, 2.0)) continue;
        if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 5.0)) continue;
        if (dinoCenter && Math.hypot(pt.x - dinoCenter.x, pt.z - dinoCenter.z) < 8.8) continue;
        if (benchPoints.some((bp) => Math.hypot(pt.x - bp.x, pt.z - bp.z) < 1.8)) continue;
        if (allObstacles.some((op) => Math.hypot(pt.x - op.x, pt.z - op.z) < 2.2)) continue;
        if (binTransforms.some((bt) => Math.hypot(pt.x - bt.x, pt.z - bt.z) < 14.0)) continue;
        binTransforms.push({ x: pt.x, z: pt.z, yaw });
        break;
      }
    }
  }

  if (binTransforms.length > 0) {
    const nBin = binTransforms.length;
    const bPadI = new THREE.InstancedMesh(trackGeo(createBinPadGeometry()), parkMats.concreteKerb, nBin);
    const bFrameI = new THREE.InstancedMesh(trackGeo(createBinFrameGeometry()), parkMats.ironGreen, nBin);
    const bLinerI = new THREE.InstancedMesh(trackGeo(createBinLinerGeometry()), parkMats.galvanizedSteel, nBin);
    bPadI.name = uniqueName('jehangir_litter_bin_pads');
    bFrameI.name = uniqueName('jehangir_litter_bin_frames');
    bLinerI.name = uniqueName('jehangir_litter_bin_liners');

    const dummy = new THREE.Object3D();
    binTransforms.forEach((bt, i) => {
      dummy.position.set(bt.x, 0.18, bt.z);
      dummy.rotation.set(0, bt.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bPadI.setMatrixAt(i, dummy.matrix);
      bFrameI.setMatrixAt(i, dummy.matrix);
      bLinerI.setMatrixAt(i, dummy.matrix);
    });
    for (const inst of [bPadI, bFrameI, bLinerI]) {
      inst.receiveShadow = true;
      inst.castShadow = inst === bFrameI && castShadows;
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }

  // ---------------------------------------------------------------------------
  // C. Heritage Directional Wayfinding Signposts (4 Grounded Park Hubs)
  // ---------------------------------------------------------------------------
  const signHubTargets: Array<{ pt: LocalPoint2D; lookAt: LocalPoint2D }> = [
    {
      pt: mainGate
        ? { x: mainGate.center.x - mainGate.outX * 11.5 + mainGate.outZ * 4.2, z: mainGate.center.z - mainGate.outZ * 11.5 - mainGate.outX * 4.2 }
        : { x: frame.centerX + 42, z: frame.centerZ + 6 },
      lookAt: mainGate ? mainGate.center : { x: frame.centerX + 80, z: frame.centerZ },
    },
    {
      pt: { x: sitePlan.mackenzieCenter.x + 11.5, z: sitePlan.mackenzieCenter.z + 9.2 },
      lookAt: { x: sitePlan.mackenzieCenter.x + 28, z: sitePlan.mackenzieCenter.z + 24 },
    },
    {
      pt: { x: sitePlan.amphitheatreCentroid.x - 16.5, z: sitePlan.amphitheatreCentroid.z + 17.5 },
      lookAt: { x: sitePlan.amphitheatreCentroid.x - 32, z: sitePlan.amphitheatreCentroid.z + 32 },
    },
    {
      pt: { x: aviaryCenter.x + 24.5, z: aviaryCenter.z + 18.5 },
      lookAt: { x: aviaryCenter.x + 42, z: aviaryCenter.z + 30 },
    },
  ];

  const signTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  for (const hub of signHubTargets) {
    let placed = false;
    for (const [ox, oz] of [
      [0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [5, 3], [-5, -3], [4, -4],
    ] as const) {
      const pt = { x: hub.pt.x + ox, z: hub.pt.z + oz };
      if (!pointInPolygonXZ(pt, wallRing)) continue;
      if (distPointToRingXZ(pt, wallRing) < 2.8) continue;
      if (!isClearOfProtected(pt, 2.0, 2.0, 2.2)) continue;
      if (dinoCenter && Math.hypot(pt.x - dinoCenter.x, pt.z - dinoCenter.z) < 8.4) continue;
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 0.55)) continue;
      if (signTransforms.some((st) => Math.hypot(pt.x - st.x, pt.z - st.z) < 12.0)) continue;
      const yaw = Math.atan2(hub.lookAt.x - pt.x, hub.lookAt.z - pt.z);
      signTransforms.push({ x: pt.x, z: pt.z, yaw });
      placed = true;
      break;
    }
    if (!placed && signTransforms.length === 0) {
      const fallback = { x: frame.centerX + 14, z: frame.centerZ + 12 };
      signTransforms.push({ x: fallback.x, z: fallback.z, yaw: 0.7 });
    }
  }

  if (signTransforms.length > 0) {
    const nS = signTransforms.length;
    const sPlinthI = new THREE.InstancedMesh(trackGeo(createWayfindingPlinthGeometry()), parkMats.concreteKerb, nS);
    const sPostI = new THREE.InstancedMesh(trackGeo(createWayfindingPostGeometry()), parkMats.ironGreen, nS);
    const faceGeo = trackGeo(new THREE.PlaneGeometry(1.44, 0.72));
    ensureUv1(faceGeo);
    const sFaceI = new THREE.InstancedMesh(faceGeo, parkMats.wayfindingBoard, nS * 2);

    sPlinthI.name = uniqueName('jehangir_wayfinding_plinths');
    sPostI.name = uniqueName('jehangir_wayfinding_posts');
    sFaceI.name = uniqueName('jehangir_wayfinding_boards');

    const parent = new THREE.Object3D();
    const child = new THREE.Object3D();
    const mat = new THREE.Matrix4();

    signTransforms.forEach((st, i) => {
      parent.position.set(st.x, 0.18, st.z);
      parent.rotation.set(0, st.yaw, 0);
      parent.scale.set(1, 1, 1);
      parent.updateMatrix();
      sPlinthI.setMatrixAt(i, parent.matrix);
      sPostI.setMatrixAt(i, parent.matrix);

      // Front enamel board face
      child.position.set(0, 2.34, 0.044);
      child.rotation.set(0, 0, 0);
      child.updateMatrix();
      mat.multiplyMatrices(parent.matrix, child.matrix);
      sFaceI.setMatrixAt(i * 2, mat);

      // Rear enamel board face
      child.position.set(0, 2.34, -0.044);
      child.rotation.set(0, Math.PI, 0);
      child.updateMatrix();
      mat.multiplyMatrices(parent.matrix, child.matrix);
      sFaceI.setMatrixAt(i * 2 + 1, mat);
    });

    for (const inst of [sPlinthI, sPostI, sFaceI]) {
      inst.receiveShadow = true;
      inst.castShadow = inst === sPostI && castShadows;
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }

  // ---------------------------------------------------------------------------
  // D. Monumental 4x Lawn Stegosaurus Sculpture in Blooming Ixora Bed
  // ---------------------------------------------------------------------------
  const stegoCandidates: LocalPoint2D[] = [];
  if (mainGate) {
    // Open sweeping lawn pocket inward from Main Triple-Arch Gate (~27 m inside park, 21.8 m wide!)
    for (const [inDist, latDist] of [
      [28.0, 1.5],
      [25.5, 9.5],
      [26.0, -8.5],
      [34.0, 14.0],
      [18.0, 11.5],
    ] as const) {
      stegoCandidates.push({
        x: mainGate.center.x - mainGate.outX * inDist + mainGate.outZ * latDist,
        z: mainGate.center.z - mainGate.outZ * inDist - mainGate.outX * latDist,
      });
    }
  }
  if (dinoCenter) {
    for (const ang of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      stegoCandidates.push({
        x: dinoCenter.x + Math.cos(ang) * 21.0,
        z: dinoCenter.z + Math.sin(ang) * 21.0,
      });
    }
  }
  for (let r = 20; r <= 76; r += 8) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      stegoCandidates.push({
        x: frame.centerX + Math.cos(ang) * r,
        z: frame.centerZ + Math.sin(ang) * r,
      });
    }
  }

  let stegoCenter: LocalPoint2D | null = null;
  let stegoYaw = 0;
  const checkStegoBedClear = (pt: LocalPoint2D, strict: boolean): boolean => {
    if (!pointInPolygonXZ(pt, wallRing)) return false;
    if (distPointToRingXZ(pt, wallRing) < 7.8) return false;
    if (!isClearOfProtected(pt, 7.2, 6.8, 7.5)) return false;
    if (Math.hypot(pt.x - sitePlan.mackenzieCenter.x, pt.z - sitePlan.mackenzieCenter.z) < 16.0) return false;
    if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 11.5)) return false;
    if (dinoCenter && Math.hypot(pt.x - dinoCenter.x, pt.z - dinoCenter.z) < 16.5) return false;
    if (stage6OccupiedPoints.some((op) => Math.hypot(pt.x - op.x, pt.z - op.z) < 9.5)) return false;
    if (binTransforms.some((bt) => Math.hypot(pt.x - bt.x, pt.z - bt.z) < 6.8)) return false;
    if (signTransforms.some((st) => Math.hypot(pt.x - st.x, pt.z - st.z) < 7.2)) return false;
    if (strict) {
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 6.4)) return false;
      if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 7.5)) return false;
      if (palmPositions.some((pp) => Math.hypot(pt.x - pp.x, pt.z - pp.z) < 6.5)) return false;
      if (lampPoints.some((lp) => Math.hypot(pt.x - lp.x, pt.z - lp.z) < 6.2)) return false;
      if (benchPoints.some((bp) => Math.hypot(pt.x - bp.x, pt.z - bp.z) < 6.2)) return false;
    } else {
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 4.4)) return false;
      if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 5.0)) return false;
    }
    return true;
  };

  for (const strict of [true, false]) {
    if (stegoCenter) break;
    for (const c of stegoCandidates) {
      if (checkStegoBedClear(c, strict)) {
        stegoCenter = c;
        // Broadside-quarter orientation facing visitors walking in from Main Gate
        const target = mainGate ? mainGate.center : sitePlan.mackenzieCenter;
        stegoYaw = Math.atan2(target.x - c.x, target.z - c.z) + 0.92;
        break;
      }
    }
  }

  if (stegoCenter) {
    const stegoGroup = new THREE.Group();
    stegoGroup.name = uniqueName('jehangir_stegosaurus_garden_group');
    stegoGroup.position.set(stegoCenter.x, 0, stegoCenter.z);
    stegoGroup.rotation.y = stegoYaw;
    group.add(stegoGroup);

    // Oval weathered concrete kerb border sized cleanly for the monumental 4x Stegosaurus
    const bedRx = 5.1;
    const bedRz = 8.4;
    const kerbGeo = trackGeo(createStadiumRingGeometry(bedRx, bedRz, 0.24, 0.18, 0.12, 42));
    const kerbMesh = new THREE.Mesh(kerbGeo, parkMats.concreteKerb);
    kerbMesh.name = uniqueName('jehangir_stego_bed_kerb');
    kerbMesh.castShadow = castShadows;
    kerbMesh.receiveShadow = true;
    stegoGroup.add(kerbMesh);

    // Rich dark garden soil mound inside kerb
    const soilGeo = trackGeo(createStadiumMoundGeometry(bedRx - 0.18, bedRz - 0.18, 0.12, 0.24, 0.34, 36));
    const soilMesh = new THREE.Mesh(soilGeo, parkMats.soilBorder);
    soilMesh.name = uniqueName('jehangir_stego_bed_soil');
    soilMesh.receiveShadow = true;
    stegoGroup.add(soilMesh);

    // Solid dark-earth footing pad directly supporting all 4 gigantic feet (top = 0.36 m, blends with soil bed!)
    const plinthGeo = trackGeo(createBoxGeometryWorldUV(5.1, 0.22, 8.2, 0.55));
    plinthGeo.translate(0, 0.25, 0.38);
    const plinthMesh = new THREE.Mesh(plinthGeo, parkMats.soilBorder);
    plinthMesh.name = uniqueName('jehangir_stego_plinth_pad');
    plinthMesh.castShadow = castShadows;
    plinthMesh.receiveShadow = true;
    stegoGroup.add(plinthMesh);

    // Photorealistic double-layer Ixora hedge ring: lush organic mounds + blooming crimson flower cards
    const ixoraParts: THREE.BufferGeometry[] = [];
    const cardParts: THREE.BufferGeometry[] = [];
    const shrubCount = 54;
    for (let i = 0; i < shrubCount; i++) {
      const a = (i / shrubCount) * Math.PI * 2;
      const rVar = 0.76 + Math.sin(i * 2.1 + 0.4) * 0.16;
      const sx = Math.cos(a) * (bedRx - 0.88) * rVar;
      const sz = Math.sin(a) * (bedRz - 1.05) * rVar;
      const sr = 0.58 + (i % 4) * 0.11;
      const bush = new THREE.IcosahedronGeometry(sr, 2);
      const bPos = bush.getAttribute('position');
      for (let v = 0; v < bPos.count; v++) {
        const vx = bPos.getX(v);
        const vy = bPos.getY(v);
        const vz = bPos.getZ(v);
        const n = 1.0 + Math.sin(vx * 5.2 + i) * Math.cos(vz * 4.8 + i * 0.7) * 0.18;
        bPos.setXYZ(v, vx * 1.24 * n, Math.max(-sr * 0.35, vy * 0.72 * n), vz * 1.22 * n);
      }
      bush.computeVertexNormals();
      const baseY = 0.24 + sr * 0.42;
      bush.translate(sx, baseY, sz);
      applyBoxWorldUv(bush, 1.15);
      ixoraParts.push(bush);

      // Crossed botanical Ixora red flower cluster sprig cards crowning each bush
      for (let k = 0; k < 4; k++) {
        const ka = a + k * 1.57 + (i % 3) * 0.28;
        const kr = sr * 0.44;
        const cx = sx + Math.cos(ka) * kr;
        const cz = sz + Math.sin(ka) * kr;
        const cy = baseY + sr * 0.48;
        const cw = sr * 1.10;
        const ch = sr * 0.88;
        for (let c = 0; c < 2; c++) {
          const card = new THREE.PlaneGeometry(cw, ch);
          card.rotateY(ka + (c === 0 ? 0.35 : Math.PI * 0.5 + 0.35));
          card.rotateX((c === 0 ? 1 : -1) * 0.18);
          card.translate(cx, cy, cz);
          ensureUv1(card);
          cardParts.push(card);
        }
      }
    }
    const ixoraMesh = new THREE.Mesh(trackGeo(mergeNormalized(ixoraParts)), parkMats.ixoraFlowerBed);
    ixoraMesh.name = uniqueName('jehangir_stego_ixora_shrubs');
    ixoraMesh.castShadow = castShadows;
    ixoraMesh.receiveShadow = true;
    stegoGroup.add(ixoraMesh);

    const ixoraCardsMesh = new THREE.Mesh(trackGeo(mergeNormalized(cardParts)), parkMats.ixoraBlossomCard);
    ixoraCardsMesh.name = uniqueName('jehangir_stego_ixora_blossoms');
    ixoraCardsMesh.castShadow = false;
    ixoraCardsMesh.receiveShadow = true;
    stegoGroup.add(ixoraCardsMesh);

    // Monumental ~4x scale seamless SDF Stegosaurus (~21.0 m long, ~8.7 m tall, seated flush at y = 0.355)
    const stego = buildStegosaurusSculptParts();
    const stegoScale = 3.72;
    const stegoY = 0.355;
    const stegoMat4 = new THREE.Matrix4().compose(
      new THREE.Vector3(0, stegoY, 0.14),
      new THREE.Quaternion(),
      new THREE.Vector3(stegoScale, stegoScale, stegoScale),
    );
    const transformStego = (arr: THREE.BufferGeometry[]): THREE.BufferGeometry[] => {
      for (const g of arr) g.applyMatrix4(stegoMat4);
      return arr;
    };

    const stegoSkin = mergeNormalized(
      [
        ...transformStego(stego.skinParts),
        ...transformStego(stego.plateParts),
        ...transformStego(stego.accentParts),
      ],
      true,
    );
    const stegoMesh = new THREE.Mesh(trackGeo(stegoSkin), parkMats.dinoStegoOlive);
    stegoMesh.name = uniqueName('jehangir_dino_stegosaurus');
    stegoMesh.castShadow = castShadows;
    stegoMesh.receiveShadow = true;
    stegoGroup.add(stegoMesh);

    const stegoHorn = new THREE.Mesh(
      trackGeo(mergeNormalized(transformStego(stego.ivoryParts))),
      parkMats.dinoStegoHorn,
    );
    stegoHorn.name = uniqueName('jehangir_stego_ivory_details');
    stegoHorn.castShadow = castShadows;
    stegoGroup.add(stegoHorn);

    const stegoEyes = new THREE.Mesh(
      trackGeo(mergeNormalized(transformStego(stego.eyeParts))),
      parkMats.dinoEyeGloss,
    );
    stegoEyes.name = uniqueName('jehangir_stego_eyes');
    stegoGroup.add(stegoEyes);

    dinosaurCount += 1;
  }

  // ---------------------------------------------------------------------------
  // E. Monumental Lawn Mammoth / Elephant Sculpture (beside Stegosaurus per photo)
  // ---------------------------------------------------------------------------
  const mammothCandidates: LocalPoint2D[] = [];
  if (stegoCenter) {
    for (const [r, ang] of [
      [13.5, 0.35],
      [13.5, -0.35],
      [14.5, 1.05],
      [14.5, -1.05],
      [16.0, 1.8],
      [16.0, -1.8],
      [17.0, 2.5],
      [17.0, -2.5],
    ] as const) {
      mammothCandidates.push({
        x: stegoCenter.x + Math.cos(ang + stegoYaw) * r,
        z: stegoCenter.z + Math.sin(ang + stegoYaw) * r,
      });
    }
  }
  if (mainGate) {
    for (const [inDist, latDist] of [
      [28.0, -13.5],
      [26.0, 15.0],
      [35.0, -6.5],
      [34.0, 6.0],
      [22.0, -16.0],
    ] as const) {
      mammothCandidates.push({
        x: mainGate.center.x - mainGate.outX * inDist + mainGate.outZ * latDist,
        z: mainGate.center.z - mainGate.outZ * inDist - mainGate.outX * latDist,
      });
    }
  }
  for (let r = 20; r <= 78; r += 8) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      mammothCandidates.push({
        x: frame.centerX + Math.cos(ang) * r,
        z: frame.centerZ + Math.sin(ang) * r,
      });
    }
  }

  let mammothCenter: LocalPoint2D | null = null;
  let mammothYaw = 0;
  const checkMammothClear = (pt: LocalPoint2D, strict: boolean): boolean => {
    if (!pointInPolygonXZ(pt, wallRing)) return false;
    if (distPointToRingXZ(pt, wallRing) < 7.2) return false;
    if (!isClearOfProtected(pt, 6.8, 6.5, 7.0)) return false;
    if (Math.hypot(pt.x - sitePlan.mackenzieCenter.x, pt.z - sitePlan.mackenzieCenter.z) < 15.0) return false;
    if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 10.5)) return false;
    if (dinoCenter && Math.hypot(pt.x - dinoCenter.x, pt.z - dinoCenter.z) < 14.5) return false;
    if (stegoCenter && Math.hypot(pt.x - stegoCenter.x, pt.z - stegoCenter.z) < 11.2) return false;
    if (stage6OccupiedPoints.some((op) => Math.hypot(pt.x - op.x, pt.z - op.z) < 8.5)) return false;
    if (binTransforms.some((bt) => Math.hypot(pt.x - bt.x, pt.z - bt.z) < 6.0)) return false;
    if (signTransforms.some((st) => Math.hypot(pt.x - st.x, pt.z - st.z) < 6.4)) return false;
    if (strict) {
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 5.6)) return false;
      if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 7.0)) return false;
      if (palmPositions.some((pp) => Math.hypot(pt.x - pp.x, pt.z - pp.z) < 6.0)) return false;
      if (lampPoints.some((lp) => Math.hypot(pt.x - lp.x, pt.z - lp.z) < 5.6)) return false;
      if (benchPoints.some((bp) => Math.hypot(pt.x - bp.x, pt.z - bp.z) < 5.6)) return false;
    } else {
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 3.8)) return false;
      if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 4.5)) return false;
    }
    return true;
  };

  for (const strict of [true, false]) {
    if (mammothCenter) break;
    for (const c of mammothCandidates) {
      if (checkMammothClear(c, strict)) {
        mammothCenter = c;
        const target = mainGate ? mainGate.center : sitePlan.mackenzieCenter;
        mammothYaw = Math.atan2(target.x - c.x, target.z - c.z) - 0.82;
        break;
      }
    }
  }

  if (mammothCenter) {
    const mammothGroup = new THREE.Group();
    mammothGroup.name = uniqueName('jehangir_mammoth_garden_group');
    mammothGroup.position.set(mammothCenter.x, 0, mammothCenter.z);
    mammothGroup.rotation.y = mammothYaw;
    group.add(mammothGroup);

    // Subtle low weathered kerb + rich dark soil bed cradling the monumental walking Mammoth
    const mBedRx = 3.8;
    const mBedRz = 5.4;
    const mKerbGeo = trackGeo(createStadiumRingGeometry(mBedRx, mBedRz, 0.22, 0.16, 0.10, 38));
    const mKerbMesh = new THREE.Mesh(mKerbGeo, parkMats.concreteKerb);
    mKerbMesh.name = uniqueName('jehangir_mammoth_bed_kerb');
    mKerbMesh.castShadow = castShadows;
    mKerbMesh.receiveShadow = true;
    mammothGroup.add(mKerbMesh);

    const mSoilGeo = trackGeo(createStadiumMoundGeometry(mBedRx - 0.16, mBedRz - 0.16, 0.10, 0.20, 0.30, 34));
    const mSoilMesh = new THREE.Mesh(mSoilGeo, parkMats.soilBorder);
    mSoilMesh.name = uniqueName('jehangir_mammoth_bed_soil');
    mSoilMesh.receiveShadow = true;
    mammothGroup.add(mSoilMesh);

    // Soil-blended structural footing pad directly beneath all 4 flat-soled feet (top = 0.32 m)
    const mPlinthGeo = trackGeo(createBoxGeometryWorldUV(3.4, 0.20, 5.2, 0.52));
    mPlinthGeo.translate(0, 0.22, -0.04);
    const mPlinthMesh = new THREE.Mesh(mPlinthGeo, parkMats.soilBorder);
    mPlinthMesh.name = uniqueName('jehangir_mammoth_plinth_pad');
    mPlinthMesh.castShadow = castShadows;
    mPlinthMesh.receiveShadow = true;
    mammothGroup.add(mPlinthMesh);

    // Dual-resolution SDF Mammoth (~4.76 m tall, ~8.95 m tusk-to-tail length, flush at y = 0.315)
    const mammoth = buildMammothSculptParts();
    const mammothScale = 1.62;
    const mammothY = 0.315;
    const mammothMat4 = new THREE.Matrix4().compose(
      new THREE.Vector3(0, mammothY, -0.22),
      new THREE.Quaternion(),
      new THREE.Vector3(mammothScale, mammothScale, mammothScale),
    );
    const transformMammoth = (arr: THREE.BufferGeometry[]): THREE.BufferGeometry[] => {
      for (const g of arr) g.applyMatrix4(mammothMat4);
      return arr;
    };

    const mammothSkin = mergeNormalized(
      [...transformMammoth(mammoth.skinParts), ...transformMammoth(mammoth.accentParts)],
      true,
    );
    const mammothMesh = new THREE.Mesh(trackGeo(mammothSkin), parkMats.dinoMammothGrey);
    mammothMesh.name = uniqueName('jehangir_dino_mammoth');
    mammothMesh.castShadow = castShadows;
    mammothMesh.receiveShadow = true;
    mammothGroup.add(mammothMesh);

    const mammothTusks = new THREE.Mesh(
      trackGeo(mergeNormalized(transformMammoth(mammoth.tuskParts))),
      parkMats.dinoIvoryBone,
    );
    mammothTusks.name = uniqueName('jehangir_mammoth_tusks');
    mammothTusks.castShadow = castShadows;
    mammothGroup.add(mammothTusks);

    const mammothNails = new THREE.Mesh(
      trackGeo(mergeNormalized(transformMammoth(mammoth.nailParts))),
      parkMats.dinoStegoHorn,
    );
    mammothNails.name = uniqueName('jehangir_mammoth_nails');
    mammothNails.castShadow = castShadows;
    mammothGroup.add(mammothNails);

    const mammothEyes = new THREE.Mesh(
      trackGeo(mergeNormalized(transformMammoth(mammoth.eyeParts))),
      parkMats.dinoEyeGloss,
    );
    mammothEyes.name = uniqueName('jehangir_mammoth_eyes');
    mammothGroup.add(mammothEyes);
  }

  // ---------------------------------------------------------------------------
  // F. Monumental Lawn Sitting Silverback Gorilla Sculpture (unnamed__3__9a033a21.jpg)
  // ---------------------------------------------------------------------------
  const gorillaCandidates: LocalPoint2D[] = [];
  if (mainGate) {
    for (const [inDist, latDist] of [
      [21.0, -10.5],
      [22.5, 11.5],
      [30.0, -12.0],
      [30.0, 12.5],
      [18.5, -14.0],
      [19.0, 14.5],
    ] as const) {
      gorillaCandidates.push({
        x: mainGate.center.x - mainGate.outX * inDist + mainGate.outZ * latDist,
        z: mainGate.center.z - mainGate.outZ * inDist - mainGate.outX * latDist,
      });
    }
  }
  if (mammothCenter) {
    for (const [r, ang] of [
      [12.0, 0.55],
      [12.0, -0.55],
      [13.5, 1.35],
      [13.5, -1.35],
      [15.0, 2.25],
      [15.0, -2.25],
    ] as const) {
      gorillaCandidates.push({
        x: mammothCenter.x + Math.cos(ang + mammothYaw) * r,
        z: mammothCenter.z + Math.sin(ang + mammothYaw) * r,
      });
    }
  }
  for (let r = 18; r <= 78; r += 7) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      gorillaCandidates.push({
        x: frame.centerX + Math.cos(ang) * r,
        z: frame.centerZ + Math.sin(ang) * r,
      });
    }
  }

  let gorillaCenter: LocalPoint2D | null = null;
  let gorillaYaw = 0;
  const checkGorillaClear = (pt: LocalPoint2D, strict: boolean): boolean => {
    if (!pointInPolygonXZ(pt, wallRing)) return false;
    if (distPointToRingXZ(pt, wallRing) < 6.0) return false;
    if (!isClearOfProtected(pt, 5.5, 5.5, 6.0)) return false;
    if (Math.hypot(pt.x - sitePlan.mackenzieCenter.x, pt.z - sitePlan.mackenzieCenter.z) < 13.5) return false;
    if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 9.0)) return false;
    if (dinoCenter && Math.hypot(pt.x - dinoCenter.x, pt.z - dinoCenter.z) < 13.0) return false;
    if (stegoCenter && Math.hypot(pt.x - stegoCenter.x, pt.z - stegoCenter.z) < 10.5) return false;
    if (mammothCenter && Math.hypot(pt.x - mammothCenter.x, pt.z - mammothCenter.z) < 10.5) return false;
    if (stage6OccupiedPoints.some((op) => Math.hypot(pt.x - op.x, pt.z - op.z) < 7.0)) return false;
    if (binTransforms.some((bt) => Math.hypot(pt.x - bt.x, pt.z - bt.z) < 5.0)) return false;
    if (signTransforms.some((st) => Math.hypot(pt.x - st.x, pt.z - st.z) < 5.2)) return false;
    if (strict) {
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 4.4)) return false;
      if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 5.8)) return false;
      if (palmPositions.some((pp) => Math.hypot(pt.x - pp.x, pt.z - pp.z) < 5.0)) return false;
      if (lampPoints.some((lp) => Math.hypot(pt.x - lp.x, pt.z - lp.z) < 4.6)) return false;
      if (benchPoints.some((bp) => Math.hypot(pt.x - bp.x, pt.z - bp.z) < 4.6)) return false;
    } else {
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 3.0)) return false;
      if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 3.8)) return false;
    }
    return true;
  };

  for (const strict of [true, false]) {
    if (gorillaCenter) break;
    for (const c of gorillaCandidates) {
      if (checkGorillaClear(c, strict)) {
        gorillaCenter = c;
        const target = mainGate ? mainGate.center : sitePlan.mackenzieCenter;
        gorillaYaw = Math.atan2(target.x - c.x, target.z - c.z);
        break;
      }
    }
  }

  if (gorillaCenter) {
    const gorillaGroup = new THREE.Group();
    gorillaGroup.name = uniqueName('jehangir_gorilla_garden_group');
    gorillaGroup.position.set(gorillaCenter.x, 0, gorillaCenter.z);
    gorillaGroup.rotation.y = gorillaYaw;
    group.add(gorillaGroup);

    // Subtle lawn-flush dark soil apron matching photo (gorilla sits grounded right in turf)
    const gSoilGeo = trackGeo(createStadiumMoundGeometry(2.55, 2.45, 0.06, 0.14, 0.20, 32));
    const gSoilMesh = new THREE.Mesh(gSoilGeo, parkMats.soilBorder);
    gSoilMesh.name = uniqueName('jehangir_gorilla_bed_soil');
    gSoilMesh.receiveShadow = true;
    gorillaGroup.add(gSoilMesh);

    // Low soil-blended structural footing pad directly beneath seated base & bare feet (top = 0.20 m)
    const gPlinthGeo = trackGeo(createBoxGeometryWorldUV(3.15, 0.16, 3.05, 0.52));
    gPlinthGeo.translate(0, 0.12, 0.16);
    const gPlinthMesh = new THREE.Mesh(gPlinthGeo, parkMats.soilBorder);
    gPlinthMesh.name = uniqueName('jehangir_gorilla_plinth_pad');
    gPlinthMesh.castShadow = castShadows;
    gPlinthMesh.receiveShadow = true;
    gorillaGroup.add(gPlinthMesh);

    // Triple-resolution SDF Sitting Silverback Gorilla (~3.92 m seated height, flush at y = 0.195)
    const gorilla = buildGorillaSculptParts();
    const gorillaScale = 1.55;
    const gorillaY = 0.195;
    const gorillaMat4 = new THREE.Matrix4().compose(
      new THREE.Vector3(0, gorillaY, 0.0),
      new THREE.Quaternion(),
      new THREE.Vector3(gorillaScale, gorillaScale, gorillaScale),
    );
    const transformGorilla = (arr: THREE.BufferGeometry[]): THREE.BufferGeometry[] => {
      for (const g of arr) g.applyMatrix4(gorillaMat4);
      return arr;
    };

    const gorillaSkin = mergeNormalized(
      [...transformGorilla(gorilla.skinParts), ...transformGorilla(gorilla.accentParts)],
      true,
    );
    const gorillaMesh = new THREE.Mesh(trackGeo(gorillaSkin), parkMats.dinoGorillaCharcoal);
    gorillaMesh.name = uniqueName('jehangir_dino_gorilla');
    gorillaMesh.castShadow = castShadows;
    gorillaMesh.receiveShadow = true;
    gorillaGroup.add(gorillaMesh);

    const gorillaEyes = new THREE.Mesh(
      trackGeo(mergeNormalized(transformGorilla(gorilla.eyeParts))),
      parkMats.dinoEyeGloss,
    );
    gorillaEyes.name = uniqueName('jehangir_gorilla_eyes');
    gorillaGroup.add(gorillaEyes);
  }

  // ---------------------------------------------------------------------------
  // G. 8 Dedicated Stage 7 Close-Up Camera Presets
  // ---------------------------------------------------------------------------
  const dc = dinoCenter ?? { x: frame.centerX + 26, z: frame.centerZ + 38 };
  const sampleLamp = lampPoints[0] ?? { x: frame.centerX + 18, z: frame.centerZ + 12 };
  const sampleBench = benchPoints[0] ?? sampleLamp;
  const sampleBin = binTransforms[0] ?? { x: frame.centerX + 15, z: frame.centerZ + 10, yaw: 0 };
  const sampleSign = signTransforms[0] ?? { x: frame.centerX + 12, z: frame.centerZ + 12, yaw: 0 };

  const sinD = Math.sin(dinoYaw);
  const cosD = Math.cos(dinoYaw);
  const dinoLocalToWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    dc.x + lx * cosD + lz * sinD,
    ly,
    dc.z - lx * sinD + lz * cosD,
  ];

  const sc = stegoCenter ?? dc;
  const sinS = Math.sin(stegoYaw);
  const cosS = Math.cos(stegoYaw);
  const stegoLocalToWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    sc.x + lx * cosS + lz * sinS,
    ly,
    sc.z - lx * sinS + lz * cosS,
  ];

  const mc = mammothCenter ?? sc;
  const sinM = Math.sin(mammothYaw);
  const cosM = Math.cos(mammothYaw);
  const mammothLocalToWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    mc.x + lx * cosM + lz * sinM,
    ly,
    mc.z - lx * sinM + lz * cosM,
  ];

  const gc = gorillaCenter ?? mc;
  const sinG = Math.sin(gorillaYaw);
  const cosG = Math.cos(gorillaYaw);
  const gorillaLocalToWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    gc.x + lx * cosG + lz * sinG,
    ly,
    gc.z - lx * sinG + lz * cosG,
  ];

  const cameraPresets: JahangirParkCameraPreset[] = [
    {
      id: 'stage7_dinosaur_garden_hero',
      label: 'Stage 7 — Dinosaur Garden Hero',
      position: dinoLocalToWorld(8.6, 4.4, 10.6),
      target: dinoLocalToWorld(0.0, 2.2, -0.3),
      fov: 48,
      notes: '3/4 view across grounded ochre oval enclosure, guard rail, limestone rockery, Brachiosaurus, T-Rex & Triceratops.',
    },
    {
      id: 'stage7_trex_closeup',
      label: 'Stage 7 — T-Rex Sculpture Detail',
      position: dinoLocalToWorld(-0.1, 2.2, 4.1),
      target: dinoLocalToWorld(-2.65, 1.95, 0.4),
      fov: 45,
      notes: 'Close-up on sculpted T-Rex ribcage, brow crests, jaw adductor web, countershaded khaki-olive skin & 3-toed grounded feet.',
    },
    {
      id: 'stage7_triceratops_plaque',
      label: 'Stage 7 — Triceratops & Plaque',
      position: dinoLocalToWorld(1.8, 2.1, 8.6),
      target: dinoLocalToWorld(1.4, 1.15, 2.2),
      fov: 45,
      notes: 'Inspects scalloped neck frill, curved ivory horns, heritage guard rail & readable Dinosaur Garden enamel lectern.',
    },
    {
      id: 'stage7_stegosaurus_closeup',
      label: 'Stage 7 — Stegosaurus Ixora Bed',
      position: stegoLocalToWorld(21.5, 5.4, 3.6),
      target: stegoLocalToWorld(0.0, 4.6, -1.7),
      fov: 48,
      notes: 'Hero 3/4 view of monumental 4x Stegosaurus with fluted spade dorsal plates, 4-spike tail thagomizer & blooming Ixora bed.',
    },
    {
      id: 'stage7_mammoth_closeup',
      label: 'Stage 7 — Mammoth Sculpture Detail',
      position: mammothLocalToWorld(8.6, 3.3, 6.2),
      target: mammothLocalToWorld(0.0, 2.5, 0.6),
      fov: 46,
      notes: 'Hero 3/4 view of monumental walking slate-grey Mammoth with raised curling trunk, sweeping ivory tusks, folded ears & grounded feet.',
    },
    {
      id: 'stage7_gorilla_closeup',
      label: 'Stage 7 — Sitting Gorilla Sculpture',
      position: gorillaLocalToWorld(2.8, 2.7, 7.6),
      target: gorillaLocalToWorld(0.0, 2.0, 0.2),
      fov: 44,
      notes: 'Hero 3/4 view of monumental seated Silverback Gorilla with scowling brow, broad chest plates, open cupped palm & 5-toed bare feet.',
    },
    {
      id: 'stage7_lamp_bench_closeup',
      label: 'Stage 7 — Victorian Lamp & Bench',
      position: [sampleBench.x + 3.4, 2.2, sampleBench.z + 3.8],
      target: [(sampleBench.x + sampleLamp.x) * 0.5, 1.4, (sampleBench.z + sampleLamp.z) * 0.5],
      fov: 46,
      notes: 'Close-up on upgraded fluted cast-iron Victorian 3-globe scroll-arm lamp & teak-slatted heritage bench.',
    },
    {
      id: 'stage7_bin_wayfinding_closeup',
      label: 'Stage 7 — Litter Bin & Wayfinding Sign',
      position: [sampleSign.x + 3.8, 2.2, sampleSign.z + 4.0],
      target: [(sampleSign.x + sampleBin.x) * 0.5, 1.45, (sampleSign.z + sampleBin.z) * 0.5],
      fov: 46,
      notes: 'Inspects fluted heritage directional signpost enamel board & slatted cast-iron litter bin on concrete footing.',
    },
  ];

  return {
    dinosaurCount,
    dinosaurGardenPlaced: Boolean(dinoCenter),
    dinosaurCenter: dinoCenter,
    mammothPlaced: Boolean(mammothCenter),
    gorillaPlaced: Boolean(gorillaCenter),
    litterBinCount: binTransforms.length,
    wayfindingSignCount: signTransforms.length,
    cameraPresets,
  };
}
