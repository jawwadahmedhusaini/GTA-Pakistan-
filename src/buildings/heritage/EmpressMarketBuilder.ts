import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ProcessedBuilding, ProcessedLandUse } from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
  createForkedNeemTrunkGeometry,
  createMachicolatedFriezeGeometry,
  createOrganicNeemCanopyGeometry,
  createPointedArchArcadeWallGeometry,
  createPunchedWindowWallGeometry,
  createTripartiteGothicWallGeometry,
  createTruncatedHippedRoofGeometry,
  type OrientedBuildingFrame,
} from './polygonGeometry';

import {
  createCourtyardFountainLiveWater,
} from './CourtyardFountainWater';
import {
  buildEmpressMarketStall,
  createEmpressStallSharedAssets,
  ALL_EMPRESS_STALL_WINGS,
  type EmpressMarketStallRig,
} from './EmpressMarketStallsBuilder';
import {
  buildEmpressFountainValve,
  buildEmpressHeritagePlaques,
  createBenchComfortAssets,
  type EmpressBenchRig,
  type EmpressFountainValveRig,
  type EmpressPlaqueRig,
  type EmpressTowerStairRig,
} from './EmpressMarketCourtyardBuilder';

export interface AnimatedClockHands {
  hourPivot: THREE.Object3D;
  minutePivot: THREE.Object3D;
}

export interface EmpressHingedGateRig {
  id: string;
  label: string;
  colliderId: string;
  leaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
  worldAnchor: { x: number; y: number; z: number };
}

export interface EmpressLanternSwitchRig {
  id: string;
  label: string;
  switchBoxGroup: THREE.Group;
  leverPivot: THREE.Group;
  lanternMat: THREE.MeshStandardMaterial;
  pointLight: THREE.PointLight;
  worldAnchor: { x: number; y: number; z: number };
  setPowerOn: (on: boolean) => void;
  updateNight: (nightFactor: number) => void;
  isPowerOn: () => boolean;
}

export interface EmpressCourtyardShutterRig {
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
  colliderSpec: {
    cx: number;
    cz: number;
    halfW: number;
    halfD: number;
    yawRadians: number;
  };
}

export interface EmpressOpeningRig {
  id: string;
  label: string;
  kind: 'shutter' | 'window';
  defaultOpen: boolean;
  radiusMeters: number;
  leaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
  worldAnchor: { x: number; y: number; z: number };
}

export interface EmpressWingElectricalRig {
  wingName: string;
  wingLabel: string;
  lightsSwitch: {
    id: string;
    label: string;
    switchGroup: THREE.Group;
    leverPivot: THREE.Group;
    lampMat: THREE.MeshStandardMaterial;
    pointLights: THREE.PointLight[];
    worldAnchor: { x: number; y: number; z: number };
    setPowerOn: (on: boolean) => void;
    isPowerOn: () => boolean;
  };
  fansSwitch: {
    id: string;
    label: string;
    switchGroup: THREE.Group;
    leverPivot: THREE.Group;
    fanPivots: THREE.Group[];
    worldAnchor: { x: number; y: number; z: number };
    setPowerOn: (on: boolean) => void;
    isPowerOn: () => boolean;
    getCurrentSpeed: () => number;
  };
  update: (dt: number, nightFactor: number) => void;
}

export interface EmpressMarketInteractiveRig {
  frontGate: EmpressHingedGateRig;
  courtyardGate: EmpressHingedGateRig;
  lanternSwitch: EmpressLanternSwitchRig;
  wingPortalDoors: EmpressHingedGateRig[];
  courtyardShutters: EmpressCourtyardShutterRig[];
  outerGalleryOpenings: EmpressOpeningRig[];
  pavilionWindows: EmpressOpeningRig[];
  wingElectricals: EmpressWingElectricalRig[];
  stalls: EmpressMarketStallRig[];
  benches: EmpressBenchRig[];
  plaques: EmpressPlaqueRig[];
  fountainValve: EmpressFountainValveRig;
  towerStair: EmpressTowerStairRig;
}

export interface EmpressMarketBuildResult {
  group: THREE.Group;
  frame: OrientedBuildingFrame;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  clockHands: AnimatedClockHands[];
  fountainUpdate: (elapsedSeconds: number, nightFactor?: number) => void;
  worldNightLightAnchors: NightLightAnchor[];
  interactiveRig: EmpressMarketInteractiveRig;
}

function createPitchedWingRoofGeometry(
  length: number,
  depth: number,
  ridgeHeight: number,
): THREE.BufferGeometry {
  const halfD = depth * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-halfD, 0);
  shape.lineTo(halfD, 0);
  shape.lineTo(0, ridgeHeight);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-length * 0.5, 0, 0);

  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * 0.3, (pos.getZ(i) + pos.getY(i)) * 0.3);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

function createPedimentGableGeometry(
  width: number,
  height: number,
  thickness: number,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -thickness * 0.5);

  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * 0.24, pos.getY(i) * 0.24);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a tapered square/rectangular stone buttress prism sloping smoothly inward
 * as it rises (`baseW × baseD` at `y = 0` tapering toward `topW × topD` at `y = height`).
 * Keeps inner corner faces (`-X` or `-Z` depending on `dirX, dirZ`) vertical/flush
 * against the tower wall while battering the exposed exterior faces inward.
 */
function createBatteredButtressGeometry(
  baseW: number,
  topW: number,
  baseD: number,
  topD: number,
  height: number,
  dirX: number,
  dirZ: number,
  uvScale: number = 0.24,
): THREE.BufferGeometry {
  const inX0 = -dirX * (baseW * 0.5);
  const outX0 = dirX * (baseW * 0.5);
  const outX1 = dirX * (topW - baseW * 0.5);

  const inZ0 = -dirZ * (baseD * 0.5);
  const outZ0 = dirZ * (baseD * 0.5);
  const outZ1 = dirZ * (topD - baseD * 0.5);

  const b00 = [Math.min(inX0, outX0), 0, Math.min(inZ0, outZ0)];
  const b10 = [Math.max(inX0, outX0), 0, Math.min(inZ0, outZ0)];
  const b11 = [Math.max(inX0, outX0), 0, Math.max(inZ0, outZ0)];
  const b01 = [Math.min(inX0, outX0), 0, Math.max(inZ0, outZ0)];

  const t00 = [Math.min(inX0, outX1), height, Math.min(inZ0, outZ1)];
  const t10 = [Math.max(inX0, outX1), height, Math.min(inZ0, outZ1)];
  const t11 = [Math.max(inX0, outX1), height, Math.max(inZ0, outZ1)];
  const t01 = [Math.min(inX0, outX1), height, Math.max(inZ0, outZ1)];

  const positions: number[] = [];
  const uvs: number[] = [];
  const pushQuad = (
    p0: number[],
    p1: number[],
    p2: number[],
    p3: number[],
    uvMode: 'xz' | 'xy' | 'zy',
  ) => {
    const verts = [p0, p1, p2, p0, p2, p3];
    for (const v of verts) {
      positions.push(v[0], v[1], v[2]);
      if (uvMode === 'xz') uvs.push(v[0] * uvScale, v[2] * uvScale);
      else if (uvMode === 'xy') uvs.push(v[0] * uvScale, v[1] * uvScale);
      else uvs.push(v[2] * uvScale, v[1] * uvScale);
    }
  };

  // Bottom, Top, -Z, +Z, -X, +X
  pushQuad(b00, b10, b11, b01, 'xz');
  pushQuad(t00, t01, t11, t10, 'xz');
  pushQuad(b00, t00, t10, b10, 'xy');
  pushQuad(b11, t11, t01, b01, 'xy');
  pushQuad(b01, t01, t00, b00, 'zy');
  pushQuad(b10, t10, t11, b11, 'zy');

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates an extruded 3-bay Venetian-Gothic pointed triforium wall (`y = 0 .. height`),
 * featuring a taller central pointed arch flanked by two narrower side arches.
 */
function createPointedTriforiumWallGeometry(
  width: number,
  height: number,
  thickness: number,
  uvScale: number = 0.24,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, height);
  shape.lineTo(-hw, height);
  shape.closePath();

  const bays = [
    { cx: -1.96, w: 1.14, sillY: 0.45, springY: 3.15, apexY: 4.48 },
    { cx: 0, w: 1.72, sillY: 0.45, springY: 3.55, apexY: 5.18 },
    { cx: 1.96, w: 1.14, sillY: 0.45, springY: 3.15, apexY: 4.48 },
  ];

  for (const b of bays) {
    const hbw = b.w * 0.5;
    const hole = new THREE.Path();
    hole.moveTo(b.cx - hbw, b.sillY);
    hole.lineTo(b.cx - hbw, b.springY);
    hole.quadraticCurveTo(b.cx - hbw * 0.85, b.apexY * 0.96, b.cx, b.apexY);
    hole.quadraticCurveTo(b.cx + hbw * 0.85, b.apexY * 0.96, b.cx + hbw, b.springY);
    hole.lineTo(b.cx + hbw, b.sillY);
    hole.closePath();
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
      const horiz = Math.abs(norm.getX(i)) > 0.7 ? pos.getZ(i) : pos.getX(i);
      uv.setXY(i, horiz * uvScale, pos.getY(i) * uvScale);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates an explicit 4-sided square pyramid roof (`y = 0 .. height`), with slope-aligned UVs
 * so corrugated zinc sheets run vertically straight from peak to eave on every face.
 */
function createSquareSpirePyramidGeometry(
  baseWidth: number,
  height: number,
  uvScale: number = 0.28,
): THREE.BufferGeometry {
  const hw = baseWidth * 0.5;
  const slopeLen = Math.hypot(hw, height);
  const apex = [0, height, 0];
  const corners = [
    [-hw, 0, hw],
    [hw, 0, hw],
    [hw, 0, -hw],
    [-hw, 0, -hw],
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], apex[0], apex[1], apex[2]);
    uvs.push(
      -hw * uvScale,
      0,
      hw * uvScale,
      0,
      0,
      slopeLen * uvScale,
    );
  }
  // Underside square closure cap
  positions.push(
    corners[0][0], 0, corners[0][2],
    corners[2][0], 0, corners[2][2],
    corners[1][0], 0, corners[1][2],
    corners[0][0], 0, corners[0][2],
    corners[3][0], 0, corners[3][2],
    corners[2][0], 0, corners[2][2],
  );
  uvs.push(0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function mergeStoneParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const g = part.index ? part.toNonIndexed() : part.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (!g.getAttribute('uv')) {
      const pos = g.getAttribute('position');
      const uvs = new Float32Array((pos?.count ?? 0) * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
        g.deleteAttribute(attr);
      }
    }
    normalized.push(g);
    part.dispose();
  }
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) {
    return new THREE.BufferGeometry();
  }
  merged.computeBoundingSphere();
  return merged;
}

function createMouldedSteppedSlabGeometry(
  tiers: Array<{ w: number; h: number; d: number }>,
  uvScale: number = 0.24,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  let cursorY = 0;
  for (const tier of tiers) {
    const box = createBoxGeometryWorldUV(tier.w, tier.h, tier.d, uvScale);
    box.translate(0, cursorY + tier.h * 0.5, 0);
    parts.push(box);
    cursorY += tier.h;
  }
  return mergeStoneParts(parts);
}

function applyCylindricalWorldUV(
  geo: THREE.BufferGeometry,
  meanRadius: number,
  uvScale: number,
): void {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (!pos || !uv) return;
  const circ = Math.max(0.25, 2 * Math.PI * meanRadius);
  for (let i = 0; i < pos.count; i++) {
    const theta = Math.atan2(pos.getZ(i), pos.getX(i));
    const u = ((theta + Math.PI) / (Math.PI * 2)) * circ * uvScale;
    const v = pos.getY(i) * uvScale;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

/**
 * Stepped Attic stone column base (`y = 0 .. totalHeight`) with lower torus,
 * concave scotia waist, upper torus ring, and apophyge fillet meeting the shaft.
 */
function createAtticColumnBaseGeometry(
  shaftBottomRadius: number,
  totalHeight: number = 0.19,
  radialSegs: number = 14,
  uvScale: number = 0.25,
): THREE.BufferGeometry {
  const r = shaftBottomRadius;
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(r * 1.32, 0),
    new THREE.Vector2(r * 1.35, totalHeight * 0.16),
    new THREE.Vector2(r * 1.24, totalHeight * 0.34),
    new THREE.Vector2(r * 1.07, totalHeight * 0.48),
    new THREE.Vector2(r * 1.22, totalHeight * 0.66),
    new THREE.Vector2(r * 1.12, totalHeight * 0.82),
    new THREE.Vector2(r * 1.01, totalHeight),
    new THREE.Vector2(0, totalHeight),
  ];
  const geo = new THREE.LatheGeometry(profile, radialSegs);
  applyCylindricalWorldUV(geo, r * 1.2, uvScale);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Tapered sandstone shaft (`y = 0 .. totalHeight`) with subtle classical entasis
 * and a raised astragal necking ring beneath the capital.
 */
function createEntasisColumnShaftGeometry(
  rBot: number,
  rTop: number,
  totalHeight: number,
  radialSegs: number = 14,
  uvScale: number = 0.25,
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(rBot, 0),
    new THREE.Vector2(rBot * 0.995 + rTop * 0.005, totalHeight * 0.25),
    new THREE.Vector2(rBot * 0.68 + rTop * 0.32, totalHeight * 0.55),
    new THREE.Vector2(rBot * 0.24 + rTop * 0.76, totalHeight * 0.82),
    new THREE.Vector2(rTop, totalHeight * 0.935),
    new THREE.Vector2(rTop * 1.15, totalHeight * 0.955),
    new THREE.Vector2(rTop * 1.15, totalHeight * 0.975),
    new THREE.Vector2(rTop * 1.01, totalHeight * 0.99),
    new THREE.Vector2(rTop * 1.01, totalHeight),
  ];
  const geo = new THREE.LatheGeometry(profile, radialSegs);
  applyCylindricalWorldUV(geo, (rBot + rTop) * 0.5, uvScale);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Sculpted Indo-Gothic Corinthian-inspired capital bell (`y = 0 .. height`),
 * featuring two staggered crowns of 8 upturned carved acanthus leaves,
 * 4 diagonal corner volute scrolls, and cardinal abacus fleuron bosses.
 */
function createCorinthianCapitalGeometry(
  rNeck: number,
  rTop: number,
  height: number,
  uvScale: number = 0.25,
): THREE.BufferGeometry {
  const radialSegs = 32;
  const heightSegs = 10;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const circ = 2 * Math.PI * ((rNeck + rTop) * 0.5);

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    const y = v * height;
    const bellR = rNeck + (rTop - rNeck) * Math.pow(v, 0.72);
    const u1 = (v - 0.04) / 0.5;
    const prof1 = u1 > 0 && u1 < 1 ? Math.sin(u1 * Math.PI) * (0.52 + 0.48 * u1) : 0;
    const u2 = (v - 0.26) / 0.6;
    const prof2 = u2 > 0 && u2 < 1 ? Math.sin(u2 * Math.PI) * (0.45 + 0.55 * u2) : 0;
    const lipFlare = v > 0.88 ? ((v - 0.88) / 0.12) * 0.14 * rNeck : 0;

    for (let ix = 0; ix <= radialSegs; ix++) {
      const sNorm = ix / radialSegs;
      const theta = sNorm * Math.PI * 2;
      const c4 = Math.abs(Math.cos(4 * theta));
      const s4 = Math.abs(Math.sin(4 * theta));
      const lobe1 = Math.pow(c4, 1.35) + 0.22 * Math.pow(c4, 6);
      const lobe2 = Math.pow(s4, 1.35) + 0.22 * Math.pow(s4, 6);
      const rad = bellR + rNeck * (0.28 * lobe1 * prof1 + 0.35 * lobe2 * prof2) + lipFlare;

      verts.push(Math.cos(theta) * rad, y, Math.sin(theta) * rad);
      uvs.push(sNorm * circ * uvScale, y * uvScale);
    }
  }

  const stride = radialSegs + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }

  const bellGeo = new THREE.BufferGeometry();
  bellGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  bellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  bellGeo.setIndex(indices);
  bellGeo.computeVertexNormals();

  // Preserve smooth vertex normals across acanthus lobes before merging with crisp volutes
  const parts: THREE.BufferGeometry[] = [bellGeo.toNonIndexed()];
  bellGeo.dispose();

  const scaleFactor = rNeck / 0.103;
  const voluteRadius = 0.036 * scaleFactor;
  const voluteWidth = 0.056 * scaleFactor;

  for (let k = 0; k < 4; k++) {
    const ang = Math.PI / 4 + (k * Math.PI) / 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);

    // Diagonal stalk sweeping from upper kalathos out to corner volute scroll
    const stalk = createBoxGeometryWorldUV(0.036 * scaleFactor, 0.044 * scaleFactor, rTop * 0.72, uvScale);
    stalk.rotateX(-0.44);
    stalk.rotateY(-ang + Math.PI / 2);
    stalk.translate(ca * (rTop * 0.94), height * 0.76, sa * (rTop * 0.94));
    parts.push(stalk);

    // Rolled corner volute scroll beneath abacus corner
    const scroll = new THREE.CylinderGeometry(voluteRadius, voluteRadius, voluteWidth, 10);
    scroll.rotateX(Math.PI / 2);
    scroll.rotateY(-ang + Math.PI / 2);
    scroll.translate(ca * (rTop * 1.18), height * 0.87, sa * (rTop * 1.18));
    parts.push(scroll);

    // Cardinal center abacus fleuron rosette
    const cAng = (k * Math.PI) / 2;
    const fleuron = createBoxGeometryWorldUV(0.048 * scaleFactor, 0.052 * scaleFactor, 0.034 * scaleFactor, uvScale);
    fleuron.rotateY(-cAng + Math.PI / 2);
    fleuron.translate(Math.cos(cAng) * (rTop * 1.05), height * 0.89, Math.sin(cAng) * (rTop * 1.05));
    parts.push(fleuron);
  }

  return mergeStoneParts(parts);
}

/**
 * Restrained Indo-Gothic carved sandstone leopard-head corner boss (`+Z` outward).
 * Embedded cleanly into the clock tower's upper eave cornice corner (`y ≈ 31.02m`)
 * just beneath the pyramidal roof overhang.
 */
function createClockTowerLeopardHeadGeometry(uvScale: number = 0.24): THREE.BufferGeometry {
  const applyPlanarUV = (geo: THREE.BufferGeometry) => {
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    if (!pos || !uv) return;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + pos.getZ(i)) * uvScale, pos.getY(i) * uvScale);
    }
    uv.needsUpdate = true;
  };

  const parts: THREE.BufferGeometry[] = [];

  // 1. Rear corbel neck & under-chin bracket seating flush into cornice corner
  const neck = createBoxGeometryWorldUV(0.28, 0.25, 0.28, uvScale);
  neck.translate(0, -0.02, -0.02);
  parts.push(neck);

  const chinCorbel = createBoxGeometryWorldUV(0.19, 0.13, 0.22, uvScale);
  chinCorbel.rotateX(0.36);
  chinCorbel.translate(0, -0.14, 0.06);
  parts.push(chinCorbel);

  // 2. Broad rounded feline cranium
  const cranium = new THREE.SphereGeometry(0.16, 10, 8);
  cranium.scale(1.06, 0.86, 1.04);
  cranium.translate(0, 0.03, 0.16);
  applyPlanarUV(cranium);
  parts.push(cranium);

  // 3. Subtle carved brow ridges & side cheek jowls
  for (const sx of [-1, 1]) {
    const brow = createBoxGeometryWorldUV(0.096, 0.044, 0.105, uvScale);
    brow.rotateZ(-sx * 0.18);
    brow.translate(sx * 0.064, 0.09, 0.245);
    parts.push(brow);

    const jowl = createBoxGeometryWorldUV(0.056, 0.09, 0.125, uvScale);
    jowl.translate(sx * 0.112, -0.015, 0.235);
    parts.push(jowl);

    // Compact rounded leopard ear tucked safely below the roof eave
    const ear = new THREE.CylinderGeometry(0.02, 0.05, 0.08, 6);
    ear.scale(1.0, 1.0, 0.65);
    ear.rotateZ(-sx * 0.28);
    ear.rotateX(0.16);
    ear.translate(sx * 0.104, 0.14, 0.135);
    applyPlanarUV(ear);
    parts.push(ear);
  }

  // 4. Short blunt feline muzzle, nasal bridge, nose pad & sculpted lower jaw
  const muzzle = createBoxGeometryWorldUV(0.142, 0.1, 0.145, uvScale);
  muzzle.translate(0, -0.005, 0.3);
  parts.push(muzzle);

  const noseBridge = createBoxGeometryWorldUV(0.084, 0.056, 0.125, uvScale);
  noseBridge.rotateX(0.24);
  noseBridge.translate(0, 0.048, 0.285);
  parts.push(noseBridge);

  const nosePad = createBoxGeometryWorldUV(0.064, 0.044, 0.05, uvScale);
  nosePad.translate(0, 0.02, 0.378);
  parts.push(nosePad);

  const lowerJaw = createBoxGeometryWorldUV(0.11, 0.054, 0.12, uvScale);
  lowerJaw.translate(0, -0.065, 0.292);
  parts.push(lowerJaw);

  return mergeStoneParts(parts);
}

/**
 * One side span of the clock tower's upper roof perimeter wrought-iron grille cresting
 * featuring horizontal tie rails, stanchions, and floral quatrefoil & C-scroll bays.
 */
function createClockTowerRoofCrestingSideGeometry(
  span: number = 7.73,
  bayCount: number = 12,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bayW = span / bayCount;

  // Horizontal tie rails (`bottom seated just above cornice, lower-mid arcade rail, top crest rail`)
  for (const [ry, thick] of [
    [0.07, 0.028],
    [0.16, 0.022],
    [0.44, 0.03],
  ] as const) {
    const rail = createBoxGeometryWorldUV(span, thick, thick, 0.35);
    rail.translate(0, ry, 0);
    parts.push(rail);
  }

  // Intermediate bay stanchions with budded floral tips
  for (let i = 1; i < bayCount; i++) {
    const sx = -span * 0.5 + i * bayW;
    const post = createBoxGeometryWorldUV(0.026, 0.48, 0.026, 0.35);
    post.translate(sx, 0.22, 0);
    parts.push(post);

    const tip = new THREE.CylinderGeometry(0.007, 0.022, 0.11, 6);
    tip.translate(sx, 0.51, 0);
    parts.push(tip);
  }

  // Floral quatrefoil medallions, flanking C-scrolls, lower arches & trefoil cresting per bay
  for (let b = 0; b < bayCount; b++) {
    const bx = -span * 0.5 + (b + 0.5) * bayW;

    const ring = new THREE.TorusGeometry(0.102, 0.013, 6, 12);
    ring.translate(bx, 0.3, 0);
    parts.push(ring);

    for (const rot of [Math.PI / 4, -Math.PI / 4]) {
      const petal = createBoxGeometryWorldUV(0.15, 0.025, 0.016, 0.35);
      petal.rotateZ(rot);
      petal.translate(bx, 0.3, 0);
      parts.push(petal);
    }

    const rosette = new THREE.SphereGeometry(0.022, 6, 5);
    rosette.translate(bx, 0.3, 0);
    parts.push(rosette);

    for (const sSide of [-1, 1]) {
      const scroll = new THREE.TorusGeometry(0.082, 0.012, 5, 8, Math.PI);
      scroll.rotateZ(sSide * (Math.PI / 2));
      scroll.translate(bx + sSide * 0.185, 0.3, 0);
      parts.push(scroll);
    }

    const lowerArch = new THREE.TorusGeometry(0.115, 0.012, 5, 8, Math.PI);
    lowerArch.translate(bx, 0.07, 0);
    parts.push(lowerArch);

    const centerStem = createBoxGeometryWorldUV(0.018, 0.13, 0.018, 0.35);
    centerStem.translate(bx, 0.13, 0);
    parts.push(centerStem);

    const crestLoop = new THREE.TorusGeometry(0.052, 0.011, 5, 8, Math.PI);
    crestLoop.translate(bx, 0.44, 0);
    parts.push(crestLoop);

    const crestBud = createBoxGeometryWorldUV(0.018, 0.08, 0.018, 0.35);
    crestBud.translate(bx, 0.5, 0);
    parts.push(crestBud);
  }

  return mergeStoneParts(parts);
}

/**
 * Corner stanchion post with floral scroll collar anchoring adjacent perimeter cresting sides.
 */
function createClockTowerRoofCrestingCornerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const post = createBoxGeometryWorldUV(0.054, 0.62, 0.054, 0.35);
  post.translate(0, 0.29, 0);
  parts.push(post);

  const collar = createBoxGeometryWorldUV(0.092, 0.04, 0.092, 0.35);
  collar.translate(0, 0.44, 0);
  parts.push(collar);

  for (const ang of [Math.PI / 4, -Math.PI / 4]) {
    const scrollRing = new THREE.TorusGeometry(0.056, 0.012, 5, 8);
    scrollRing.rotateY(ang);
    scrollRing.translate(0, 0.52, 0);
    parts.push(scrollRing);
  }

  const finialTip = new THREE.CylinderGeometry(0.009, 0.03, 0.14, 6);
  finialTip.translate(0, 0.66, 0);
  parts.push(finialTip);

  return mergeStoneParts(parts);
}

/**
 * Ringed Victorian cast-iron central column (`y = 0 .. height`) for the Clock Tower spiral staircase,
 * reproducing the horizontal ribbed drum mouldings and turned finial cap seen in historical photos.
 */
function createRingedCastIronColumnGeometry(height: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const shaft = new THREE.CylinderGeometry(0.078, 0.086, height, 12);
  shaft.translate(0, height * 0.5, 0);
  parts.push(shaft);

  const baseFlange = new THREE.CylinderGeometry(0.135, 0.185, 0.14, 12);
  baseFlange.translate(0, 0.07, 0);
  parts.push(baseFlange);

  // Horizontal cast-iron collar rings spaced along the column height
  const ringStep = 0.24;
  for (let ry = 0.24; ry < height - 0.18; ry += ringStep) {
    const ring = new THREE.TorusGeometry(0.088, 0.015, 5, 12);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, ry, 0);
    parts.push(ring);
  }

  const capCollar = new THREE.CylinderGeometry(0.115, 0.088, 0.09, 12);
  capCollar.translate(0, height + 0.02, 0);
  parts.push(capCollar);

  const capBall = new THREE.SphereGeometry(0.068, 8, 6);
  capBall.translate(0, height + 0.11, 0);
  parts.push(capBall);

  return mergeStoneParts(parts);
}

/**
 * Single reusable Victorian cast-iron spiral step (`tread top at y = 0`, radial axis along `+X`),
 * featuring an open-filigree pie-shaped tread with central rosette medallion, pierced riser bracket,
 * outer drop-ball finial, and scrollwork baluster centered on the helical handrail radius.
 */
function createCastIronSpiralStepGeometry(
  outerR: number,
  railR: number,
  stepRise: number,
  sectorRad: number,
  climbSign: number,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const halfAngle = sectorRad * 0.54;
  const innerR = 0.09;
  const treadThick = 0.03;

  // Radial side frame beams + center spoke
  for (const ang of [-halfAngle, 0, halfAngle]) {
    const beamLen = outerR - innerR;
    const beam = createBoxGeometryWorldUV(beamLen, treadThick, ang === 0 ? 0.026 : 0.036, 0.35);
    beam.translate(innerR + beamLen * 0.5, -treadThick * 0.5, 0);
    beam.rotateY(ang);
    parts.push(beam);
  }

  // Segmented outer rim + mid tread arc bars
  const arcSegs = 4;
  for (const arcR of [outerR - 0.02, outerR * 0.36]) {
    for (let s = 0; s < arcSegs; s++) {
      const a0 = -halfAngle + (s / arcSegs) * (halfAngle * 2);
      const a1 = -halfAngle + ((s + 1) / arcSegs) * (halfAngle * 2);
      const aMid = (a0 + a1) * 0.5;
      const segLen = 2 * arcR * Math.sin((a1 - a0) * 0.5) + 0.012;
      const seg = createBoxGeometryWorldUV(0.036, treadThick, segLen, 0.35);
      seg.translate(arcR, -treadThick * 0.5, 0);
      seg.rotateY(aMid);
      parts.push(seg);
    }
  }

  // Pierced Victorian rosette medallion inside the pie-shaped tread plate
  const rosetteR = outerR * 0.62;
  const treadRosette = new THREE.TorusGeometry(0.105, 0.012, 5, 10);
  treadRosette.rotateX(Math.PI / 2);
  treadRosette.translate(rosetteR, -treadThick * 0.5, 0);
  parts.push(treadRosette);

  // Leading-edge pierced filigree riser bracket beneath the step nosing
  const leadAngle = climbSign * halfAngle;
  const riserH = Math.max(0.14, stepRise - 0.025);
  const riserLowerBar = createBoxGeometryWorldUV(outerR - 0.16, 0.024, 0.024, 0.35);
  riserLowerBar.translate(innerR + (outerR - 0.16) * 0.5, -riserH, 0);
  riserLowerBar.rotateY(leadAngle);
  parts.push(riserLowerBar);

  const riserRosette = new THREE.TorusGeometry(Math.min(0.068, riserH * 0.36), 0.01, 5, 8);
  riserRosette.translate(outerR * 0.68, -riserH * 0.52, 0);
  riserRosette.rotateY(leadAngle);
  parts.push(riserRosette);

  const riserOuterDrop = new THREE.CylinderGeometry(0.016, 0.016, riserH + 0.06, 6);
  riserOuterDrop.translate(outerR - 0.02, -riserH * 0.5 - 0.01, 0);
  riserOuterDrop.rotateY(leadAngle);
  parts.push(riserOuterDrop);

  const dropBall = new THREE.SphereGeometry(0.024, 6, 5);
  dropBall.translate(outerR - 0.02, -riserH - 0.04, 0);
  dropBall.rotateY(leadAngle);
  parts.push(dropBall);

  // Victorian scrollwork baluster rising at `railR` (`y = 0 .. 0.92m`) to meet continuous handrail
  const balusterH = 0.92;
  const balusterPost = createBoxGeometryWorldUV(0.02, balusterH, 0.02, 0.35);
  balusterPost.translate(railR, balusterH * 0.5, 0);
  parts.push(balusterPost);

  for (const scrollY of [0.34, 0.56]) {
    const scrollRing = new THREE.TorusGeometry(0.038, 0.008, 5, 8);
    scrollRing.rotateY(Math.PI / 2);
    scrollRing.translate(railR, scrollY, 0);
    parts.push(scrollRing);
  }

  return mergeStoneParts(parts);
}

/**
 * Generates a world-UV-mapped LatheGeometry for stepped platforms, hollowed fountain basins,
 * baluster pedestals, and restrained Victorian brass finials.
 */
function createFountainLatheGeometry(
  points: Array<[number, number]>,
  radialSegs: number,
  meanRadius: number,
  uvScale: number = 0.28,
): THREE.BufferGeometry {
  const profile = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(profile, radialSegs);
  applyCylindricalWorldUV(geo, meanRadius, uvScale);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Crafts the 1889 Indo-Gothic Empress Market directly on OSM relation/9463320
 * (outer quadrangle + preserved open-air central courtyard ring) and grounds way/681523985,
 * featuring an unobstructed drive-through Clock Tower Porte-Cochère facing Shahrah-e-Liaquat & Datum (0, 0).
 */
export function buildEmpressMarketMonument(
  building: ProcessedBuilding,
  groundsLandUse: ProcessedLandUse | undefined,
  materials: HeritageMaterials,
  castShadows: boolean,
): EmpressMarketBuildResult {
  const geometries: THREE.BufferGeometry[] = [];
  const clockHands: AnimatedClockHands[] = [];
  const root = new THREE.Group();
  root.name = 'hero_empress_market_1889';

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

  // 1. Narrow Perimeter Sidewalk Apron from real OSM way/681523985 grounds polygon (`Photos 10-12`, rising ~8cm above park grass)
  if (groundsLandUse && groundsLandUse.pointsLocal.length >= 3) {
    const plinthGeo = createExtrudedFootprintGeometry(groundsLandUse.pointsLocal, 0.13, {
      baseY: 0.0,
      uvScale: 0.22,
    });
    if (plinthGeo) {
      root.add(makeMesh(trackGeo(plinthGeo), materials.courtyardFlagstone, 'empress_grounds_plinth', false));
    }
  }

  // 2. Courtyard & Building Footprint Base Slab (outer ring WITH inner courtyard hole carved out)
  const innerRings = building.innerRingsLocal ?? [];
  const baseSlabGeo = createExtrudedFootprintGeometry(building.footprintLocal, 0.36, {
    innerRings,
    baseY: 0.0,
    uvScale: 0.22,
  });
  if (baseSlabGeo) {
    root.add(makeMesh(trackGeo(baseSlabGeo), materials.darkGranitePlinth, 'empress_masonry_plinth', false));
  }

  // Open-air interior quadrangle stone paving (`innerRingsLocal[0]`)
  if (innerRings.length > 0 && innerRings[0].length >= 3) {
    const innerRing = innerRings[0];
    const courtGeo = createExtrudedFootprintGeometry(innerRing, 0.31, {
      baseY: 0.06,
      uvScale: 0.28,
    });
    if (courtGeo) {
      root.add(makeMesh(trackGeo(courtGeo), materials.courtyardFlagstone, 'empress_courtyard_paving', false));
    }
  }

  // 3. Derive exact oriented building frame aligned to Shahrah-e-Liaquat front facade
  const frame = computeOrientedFrameFromFootprint(building.footprintLocal, { x: 0, z: 0 });
  const localGroup = new THREE.Group();
  localGroup.name = 'empress_market_oriented_frame';
  localGroup.position.set(frame.centerX, 0, frame.centerZ);
  localGroup.rotation.y = frame.yawRadians;
  root.add(localGroup);

  const outerHalfW = frame.widthU * 0.5;
  const outerHalfD = frame.depthV * 0.5;

  const datumDeltaX = 0 - frame.centerX;
  const datumDeltaZ = 0 - frame.centerZ;
  const datumLocalZ = -(datumDeltaX * frame.vX + datumDeltaZ * frame.vZ);
  const frontSign = datumLocalZ >= 0 ? 1 : -1;

  // Project inner courtyard ring into local frame (x = u, z = -v)
  let innerMinX = -outerHalfW * 0.48;
  let innerMaxX = outerHalfW * 0.48;
  let innerMinZ = -outerHalfD * 0.44;
  let innerMaxZ = outerHalfD * 0.44;
  if (innerRings.length > 0) {
    const cleanInner = cleanOpenRing(innerRings[0]);
    if (cleanInner.length >= 3) {
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      for (const p of cleanInner) {
        const dx = p.x - frame.centerX;
        const dz = p.z - frame.centerZ;
        const u = dx * frame.uX + dz * frame.uZ;
        const v = dx * frame.vX + dz * frame.vZ;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      innerMinX = Math.max(-outerHalfW + 8, minU);
      innerMaxX = Math.min(outerHalfW - 8, maxU);
      innerMinZ = Math.max(-outerHalfD + 8, -maxV);
      innerMaxZ = Math.min(outerHalfD - 8, -minV);
    }
  }

  const courtCenterX = (innerMinX + innerMaxX) * 0.5;
  const courtCenterZ = (innerMinZ + innerMaxZ) * 0.5;

  // Bagh-e-Empress Park Surrounding Grounds (`Photos 2, 10, 12, 13`):
  // Grass turf from OSM way/1056867759 wraps all 4 sides cleanly up to empress_grounds_plinth,
  // crossed by 4 straight pedestrian flagstone walkways radiating perpendicularly from the 4 central portals.
  const walkwaySpecs: Array<{
    name: string;
    cx: number;
    cz: number;
    width: number;
    depth: number;
    curbAlongZ: boolean;
  }> = [
    // Front (Shahrah-e-Liaquat / Clock Tower portal) straight walkway to street curb
    {
      name: 'empress_forecourt_approach_runner',
      cx: 0,
      cz: frontSign * (outerHalfD + 13.7),
      width: 5.4,
      depth: 26.2,
      curbAlongZ: true,
    },
    // Rear (North portal) straight walkway to rear curb
    {
      name: 'empress_north_walkway',
      cx: 0,
      cz: -frontSign * (outerHalfD + 10.1),
      width: 4.8,
      depth: 19.6,
      curbAlongZ: true,
    },
    // West side portal walkway crossing the wide west Bagh-e-Empress lawn (`Photo 12`)
    {
      name: 'empress_west_walkway',
      cx: -(outerHalfW + 27.6),
      cz: 0,
      width: 54.0,
      depth: 4.8,
      curbAlongZ: false,
    },
    // East side portal walkway crossing east Bagh-e-Empress lawn (`Photo 13`)
    {
      name: 'empress_east_walkway',
      cx: outerHalfW + 18.2,
      cz: 0,
      width: 35.6,
      depth: 4.8,
      curbAlongZ: false,
    },
  ];

  for (const ws of walkwaySpecs) {
    const walkGeo = trackGeo(createBoxGeometryWorldUV(ws.width, 0.055, ws.depth, 0.26));
    const walkMesh = makeMesh(walkGeo, materials.courtyardFlagstone, ws.name, false);
    walkMesh.position.set(ws.cx, 0.068, ws.cz);
    localGroup.add(walkMesh);

    const curbLen = ws.curbAlongZ ? ws.depth : ws.width;
    const curbOffset = (ws.curbAlongZ ? ws.width : ws.depth) * 0.5 + 0.09;
    const curbGeo = trackGeo(
      createBoxGeometryWorldUV(
        ws.curbAlongZ ? 0.18 : curbLen,
        0.13,
        ws.curbAlongZ ? curbLen : 0.18,
        0.28,
      ),
    );
    for (const side of [-1, 1]) {
      const cMesh = makeMesh(curbGeo, materials.empressCarvedStone, `${ws.name}_curb_${side}`, false);
      cMesh.position.set(
        ws.cx + (ws.curbAlongZ ? side * curbOffset : 0),
        0.075,
        ws.cz + (ws.curbAlongZ ? 0 : side * curbOffset),
      );
      localGroup.add(cMesh);
    }
  }

  // 4 Tall Dark-Green Bagh-e-Empress Park Stadium Floodlight Masts (`Photos 12, 13`)
  const mastBaseGeo = trackGeo(createBoxGeometryWorldUV(0.92, 0.55, 0.92, 0.28));
  const mastPoleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.24, 14.2, 10));
  const mastCollarGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.35, 10));
  const mastHaloGeo = trackGeo(new THREE.TorusGeometry(1.12, 0.075, 8, 18));
  const mastLampHeadGeo = trackGeo(createBoxGeometryWorldUV(0.28, 0.18, 0.22, 0.4));
  const parkFloodMasts: Array<[number, number]> = [
    [-55.5, frontSign * 23.5],
    [-58.0, -frontSign * 24.5],
    [51.5, frontSign * 23.5],
    [51.5, -frontSign * 24.5],
  ];
  parkFloodMasts.forEach(([mx, mz], idx) => {
    const mastGroup = new THREE.Group();
    mastGroup.name = `empress_park_floodlight_mast_${idx}`;
    mastGroup.position.set(mx, 0.04, mz);

    const mBase = makeMesh(mastBaseGeo, materials.empressCementDado, `park_mast_base_${idx}`, false);
    mBase.position.y = 0.275;
    const mPole = makeMesh(mastPoleGeo, materials.empressParkMastGreen, `park_mast_pole_${idx}`, castShadows);
    mPole.position.y = 7.35;
    const mCollar = makeMesh(mastCollarGeo, materials.empressParkMastGreen, `park_mast_collar_${idx}`, false);
    mCollar.position.y = 14.35;
    const mHalo = makeMesh(mastHaloGeo, materials.empressParkMastGreen, `park_mast_halo_${idx}`, false);
    mHalo.rotation.x = Math.PI / 2;
    mHalo.position.y = 14.3;
    mastGroup.add(mBase, mPole, mCollar, mHalo);

    for (let h = 0; h < 6; h++) {
      const ang = (h / 6) * Math.PI * 2;
      const head = makeMesh(mastLampHeadGeo, materials.marketLanternGlow, `park_mast_lamp_${idx}_${h}`, false);
      head.position.set(Math.cos(ang) * 1.12, 14.34, Math.sin(ang) * 1.12);
      head.rotation.y = -ang;
      mastGroup.add(head);
    }
    localGroup.add(mastGroup);
  });

  // Authentic Bagh-e-Empress Mature Neem Shade Trees (`Photos 12, 13`: NW lawn tree + outer perimeter border trees,
  // keeping SW and Clock Tower front lawns unobstructed as seen in `Photos 2 & 10`)
  const parkTrunkGeo = trackGeo(createForkedNeemTrunkGeometry());
  const parkCanopyGeo = trackGeo(createOrganicNeemCanopyGeometry());
  const baghTreePlacements: Array<{ x: number; z: number; scale: number; rot: number }> = [
    { x: -57.0, z: -frontSign * 15.0, scale: 1.08, rot: 0.8 }, // Large NW lawn shade tree (`Photo 12`)
    { x: -46.5, z: frontSign * 50.8, scale: 1.12, rot: 2.1 },  // Foreground SW corner street tree (`Photo 12` bottom edge)
    { x: -84.5, z: -frontSign * 34.0, scale: 0.94, rot: 1.4 }, // West outer perimeter edge
    { x: -84.5, z: frontSign * 34.0, scale: 0.9, rot: 0.3 },   // SW outer perimeter edge
    { x: 64.5, z: -frontSign * 36.0, scale: 0.92, rot: 2.7 },  // NE outer perimeter edge
    { x: 64.0, z: frontSign * 36.0, scale: 0.9, rot: 1.1 },    // SE outer perimeter edge
    { x: 24.5, z: frontSign * 51.5, scale: 0.88, rot: 0.5 },   // Shahrah-e-Liaquat East curb border
  ];
  baghTreePlacements.forEach((tp, idx) => {
    const trunk = makeMesh(parkTrunkGeo, materials.neemTreeBark, `bagh_e_empress_trunk_${idx}`, castShadows);
    trunk.position.set(tp.x, 0.04, tp.z);
    trunk.rotation.y = tp.rot;
    trunk.scale.setScalar(tp.scale);
    const canopy = makeMesh(parkCanopyGeo, materials.neemLeafCanopy, `bagh_e_empress_canopy_${idx}`, castShadows);
    canopy.position.set(tp.x, 0.04, tp.z);
    canopy.rotation.y = tp.rot;
    canopy.scale.setScalar(tp.scale);
    localGroup.add(trunk, canopy);
  });

  // Low Lawn Floodlight Housings tucked discreetly near Corner Pavilions (`Photo 10`)
  const lawnFloodBoxGeo = trackGeo(createBoxGeometryWorldUV(0.46, 0.32, 0.38, 0.35));
  for (const sx of [-1, 1]) {
    const flood = makeMesh(lawnFloodBoxGeo, materials.wroughtIron, `empress_lawn_uplight_${sx}`, false);
    flood.position.set(sx * 31.5, 0.2, frontSign * (outerHalfD + 11.5));
    localGroup.add(flood);
  }

  // Continuous Flagstone Carriageway Runner from Front Entrance Steps straight through Porte-Cochère into Courtyard
  const runnerStartZ = frontSign * (outerHalfD + 1.4);
  const runnerEndZ = frontSign > 0 ? innerMaxZ - 1.5 : innerMinZ + 1.5;
  const runnerLen = Math.abs(runnerEndZ - runnerStartZ);
  const runnerGeo = trackGeo(createBoxGeometryWorldUV(10.4, 0.05, runnerLen, 0.28));
  const runnerMesh = makeMesh(runnerGeo, materials.courtyardFlagstone, 'empress_porte_cochere_flagstone_runner', false);
  runnerMesh.position.set(0, 0.355, (runnerStartZ + runnerEndZ) * 0.5);
  localGroup.add(runnerMesh);

  // Historic Victorian Central Courtyard Drinking-Water Fountain on a Distinct 3-Step Granite Platform (`Figure 14` & `Photo 14`)
  const fBaseY = 0.36;
  const fountainGroup = new THREE.Group();
  fountainGroup.name = 'empress_courtyard_fountain';
  fountainGroup.position.set(courtCenterX, fBaseY, courtCenterZ);
  localGroup.add(fountainGroup);

  // 1. Distinct 3-step dressed granite supporting platform (`y = 0 .. 0.45m` above courtyard flagstones)
  const platformGroup = new THREE.Group();
  platformGroup.name = 'empress_courtyard_fountain_platform';
  const platformStepSpecs: Array<{ rBot: number; rTop: number; yBot: number; yTop: number }> = [
    { rBot: 3.78, rTop: 3.74, yBot: -0.02, yTop: 0.15 },
    { rBot: 3.4, rTop: 3.36, yBot: 0.15, yTop: 0.3 },
    { rBot: 3.02, rTop: 2.98, yBot: 0.3, yTop: 0.45 },
  ];
  platformStepSpecs.forEach((st, idx) => {
    const stepGeo = trackGeo(
      createFountainLatheGeometry(
        [
          [0, st.yBot],
          [st.rBot, st.yBot],
          [st.rTop, st.yTop],
          [0, st.yTop],
        ],
        24,
        st.rBot,
        0.26,
      ),
    );
    const stepMesh = makeMesh(
      stepGeo,
      materials.darkGranitePlinth,
      `empress_courtyard_fountain_platform_step_${idx}`,
      false,
    );
    platformGroup.add(stepMesh);
  });
  fountainGroup.add(platformGroup);

  // 2. Tier 1: Hollowed circular dressed-marble catch basin (`y = 0.45 .. 0.99m`) + moulded coping rim (`0.93 .. 1.01m`)
  const basinCurbGeo = trackGeo(
    createFountainLatheGeometry(
      [
        [0, 0.45],
        [2.62, 0.45],
        [2.64, 0.54],
        [2.52, 0.58],
        [2.5, 0.87],
        [2.62, 0.93],
        [2.32, 0.93],
        [2.28, 0.61],
        [0, 0.61],
      ],
      28,
      2.55,
      0.28,
    ),
  );
  const basinWall = makeMesh(basinCurbGeo, materials.whiteMarbleMonument, 'empress_courtyard_fountain_curb', false);
  fountainGroup.add(basinWall);

  const basinCopingGeo = trackGeo(
    createFountainLatheGeometry(
      [
        [2.3, 0.93],
        [2.64, 0.93],
        [2.67, 0.97],
        [2.62, 1.01],
        [2.32, 1.01],
        [2.29, 0.97],
        [2.3, 0.93],
      ],
      28,
      2.5,
      0.3,
    ),
  );
  const basinRim = makeMesh(basinCopingGeo, materials.whiteMarbleMonument, 'empress_courtyard_fountain_basin', false);
  fountainGroup.add(basinRim);

  const waterDiskGeo = trackGeo(new THREE.CylinderGeometry(2.3, 2.3, 0.04, 28));
  const waterDisk = makeMesh(waterDiskGeo, materials.fountainWater, 'empress_courtyard_fountain_water', false);
  waterDisk.position.y = 0.86; // Recessed cleanly `0.15m` below coping rim and `0.25m` above hollowed basin floor
  fountainGroup.add(waterDisk);

  // 3. Central stepped plinth base & classical baluster pedestal shaft (`y = 0.61 .. 2.12m`)
  const innerBaseGeo = trackGeo(
    createFountainLatheGeometry(
      [
        [0, 0.61],
        [0.86, 0.61],
        [0.84, 0.74],
        [0.72, 0.82],
        [0.68, 0.98],
        [0.54, 1.08],
        [0.46, 1.12],
        [0, 1.12],
      ],
      20,
      0.7,
      0.3,
    ),
  );
  const innerBaseRing = makeMesh(innerBaseGeo, materials.whiteMarbleMonument, 'empress_courtyard_fountain_base', false);
  fountainGroup.add(innerBaseRing);

  const pedShaftGeo = trackGeo(
    createFountainLatheGeometry(
      [
        [0, 1.12],
        [0.45, 1.12],
        [0.36, 1.24],
        [0.38, 1.48],
        [0.31, 1.72],
        [0.24, 1.9],
        [0.32, 2.02],
        [0.44, 2.12],
        [0, 2.12],
      ],
      18,
      0.35,
      0.32,
    ),
  );
  const pedShaft = makeMesh(pedShaftGeo, materials.whiteMarbleMonument, 'empress_courtyard_fountain_pedestal');
  fountainGroup.add(pedShaft);

  const pedCollarGeo = trackGeo(new THREE.TorusGeometry(0.28, 0.024, 6, 18));
  const pedCollar = makeMesh(pedCollarGeo, materials.wroughtIron, 'empress_courtyard_fountain_pedestal_collar', false);
  pedCollar.rotation.x = Math.PI / 2;
  pedCollar.position.y = 1.94;
  fountainGroup.add(pedCollar);

  // 4. Tier 2: Hollowed mid basin bowl + recessed water surface (`y = 2.12 .. 2.52m`)
  const midBowlGeo = trackGeo(
    createFountainLatheGeometry(
      [
        [0, 2.12],
        [0.44, 2.12],
        [0.78, 2.2],
        [1.18, 2.34],
        [1.38, 2.44],
        [1.42, 2.49],
        [1.38, 2.52],
        [1.24, 2.52],
        [1.04, 2.42],
        [0.62, 2.35],
        [0, 2.34],
      ],
      24,
      1.1,
      0.3,
    ),
  );
  const midBowl = makeMesh(midBowlGeo, materials.whiteMarbleMonument, 'empress_courtyard_fountain_mid_bowl');
  const midWaterGeo = trackGeo(new THREE.CylinderGeometry(1.16, 1.16, 0.03, 22));
  const midWater = makeMesh(midWaterGeo, materials.fountainWater, 'empress_courtyard_fountain_mid_water', false);
  midWater.position.y = 2.45; // Recessed cleanly `0.07m` below mid bowl lip
  fountainGroup.add(midBowl, midWater);

  // 5. Tier 3: Upper baluster shaft + hollowed top bowl + recessed water + restrained Victorian brass finial (`y = 2.34 .. 3.82m`)
  const upperShaftGeo = trackGeo(
    createFountainLatheGeometry(
      [
        [0, 2.34],
        [0.32, 2.34],
        [0.25, 2.44],
        [0.26, 2.64],
        [0.19, 2.84],
        [0.23, 2.96],
        [0.3, 3.04],
        [0, 3.04],
      ],
      16,
      0.25,
      0.34,
    ),
  );
  const upperShaft = makeMesh(upperShaftGeo, materials.whiteMarbleMonument, 'empress_courtyard_fountain_upper_shaft', false);
  const upperCollarGeo = trackGeo(new THREE.TorusGeometry(0.21, 0.018, 6, 16));
  const upperCollar = makeMesh(upperCollarGeo, materials.wroughtIron, 'empress_courtyard_fountain_upper_collar', false);
  upperCollar.rotation.x = Math.PI / 2;
  upperCollar.position.y = 2.88;
  fountainGroup.add(upperShaft, upperCollar);

  const upperBowlGeo = trackGeo(
    createFountainLatheGeometry(
      [
        [0, 3.04],
        [0.3, 3.04],
        [0.54, 3.12],
        [0.78, 3.24],
        [0.82, 3.31],
        [0.78, 3.34],
        [0.68, 3.34],
        [0.54, 3.25],
        [0.28, 3.21],
        [0, 3.2],
      ],
      20,
      0.6,
      0.32,
    ),
  );
  const upperBowl = makeMesh(upperBowlGeo, materials.whiteMarbleMonument, 'empress_courtyard_fountain_upper_bowl');
  const upperWaterGeo = trackGeo(new THREE.CylinderGeometry(0.64, 0.64, 0.025, 18));
  const upperWater = makeMesh(upperWaterGeo, materials.fountainWater, 'empress_courtyard_fountain_upper_water', false);
  upperWater.position.y = 3.29;
  fountainGroup.add(upperBowl, upperWater);

  const finialSpireGeo = trackGeo(
    createFountainLatheGeometry(
      [
        [0, 3.2],
        [0.18, 3.2],
        [0.14, 3.28],
        [0.1, 3.38],
        [0.125, 3.48],
        [0.08, 3.58],
        [0.045, 3.68],
        [0.06, 3.74],
        [0.035, 3.8],
        [0, 3.82],
      ],
      14,
      0.1,
      0.4,
    ),
  );
  const finialSpire = makeMesh(finialSpireGeo, materials.agedBrass, 'empress_courtyard_fountain_finial', false);
  fountainGroup.add(finialSpire);

  const liveFountainRig = createCourtyardFountainLiveWater({
    lowerWater: waterDisk,
    midWater,
    upperWater,
  });
  fountainGroup.add(liveFountainRig.group);
  geometries.push(...liveFountainRig.geometries);

  // Mature organic Neem shade tree in right corner of central courtyard (`Photos 10 & 14`)
  const cTreeX = courtCenterX + Math.max(4, (innerMaxX - courtCenterX) * 0.56);
  const cTreeZ = courtCenterZ + frontSign * Math.max(3, (innerMaxZ - innerMinZ) * 0.28);
  const cTreePlanterGeo = trackGeo(new THREE.CylinderGeometry(1.45, 1.52, 0.28, 14));
  const cTreePlanter = makeMesh(cTreePlanterGeo, materials.empressCarvedStone, 'empress_courtyard_tree_curb', false);
  cTreePlanter.position.set(cTreeX, fBaseY + 0.14, cTreeZ);
  const cTreeTrunk = makeMesh(trackGeo(createForkedNeemTrunkGeometry()), materials.neemTreeBark, 'empress_courtyard_tree_trunk', castShadows);
  cTreeTrunk.position.set(cTreeX, fBaseY + 0.12, cTreeZ);
  cTreeTrunk.rotation.y = 0.65;
  cTreeTrunk.scale.setScalar(1.28);
  const cTreeCanopy = makeMesh(trackGeo(createOrganicNeemCanopyGeometry()), materials.neemLeafCanopy, 'empress_courtyard_tree_canopy', castShadows);
  cTreeCanopy.position.set(cTreeX, fBaseY + 0.18, cTreeZ);
  cTreeCanopy.rotation.y = 0.65;
  cTreeCanopy.scale.setScalar(1.36);
  localGroup.add(cTreePlanter, cTreeTrunk, cTreeCanopy);

  // Carved stone & teak heritage benches framing the Empress courtyard promenade (upgraded with backrest slats & wrought-iron armrests in Stage 10)
  const cBenchSeatGeo = trackGeo(createBoxGeometryWorldUV(2.4, 0.1, 0.65, 0.4));
  const cBenchLegGeo = trackGeo(createBoxGeometryWorldUV(0.22, 0.46, 0.58, 0.32));
  const benchComfort = createBenchComfortAssets();
  geometries.push(...benchComfort.geometries);
  const benchRecords: Array<{
    idx: number;
    group: THREE.Group;
    ang: number;
    bx: number;
    bz: number;
  }> = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const bx = courtCenterX + Math.cos(ang) * 8.2;
    const bz = courtCenterZ + Math.sin(ang) * 8.2;
    const bench = new THREE.Group();
    bench.name = `empress_courtyard_bench_${i}`;
    bench.position.set(bx, 0.36, bz);
    bench.rotation.y = -ang + Math.PI / 2;
    const legL = makeMesh(cBenchLegGeo, materials.gizriSandstone, `cbench_legL_${i}`, false);
    legL.position.set(-0.9, 0.23, 0);
    const legR = makeMesh(cBenchLegGeo, materials.gizriSandstone, `cbench_legR_${i}`, false);
    legR.position.set(0.9, 0.23, 0);
    const seat = makeMesh(cBenchSeatGeo, materials.gothicTimberLouver, `cbench_seat_${i}`, false);
    seat.position.set(0, 0.48, 0);
    // Backrest placed on the outer edge (+Z in local bench coords, so -Z faces inward toward fountain at radius 0)
    const backPostL = makeMesh(benchComfort.backPostGeo, materials.wroughtIron, `cbench_back_postL_${i}`, false);
    backPostL.position.set(-0.92, 0.76, 0.27);
    const backPostR = makeMesh(benchComfort.backPostGeo, materials.wroughtIron, `cbench_back_postR_${i}`, false);
    backPostR.position.set(0.92, 0.76, 0.27);
    const backSlatBot = makeMesh(benchComfort.backSlatGeo, materials.gothicTimberLouver, `cbench_back_bot_${i}`, false);
    backSlatBot.position.set(0, 0.74, 0.25);
    const backSlatTop = makeMesh(benchComfort.backSlatGeo, materials.gothicTimberLouver, `cbench_back_top_${i}`, false);
    backSlatTop.position.set(0, 0.94, 0.25);
    // Side wrought-iron armrests
    const armPostL = makeMesh(benchComfort.armPostGeo, materials.wroughtIron, `cbench_arm_postL_${i}`, false);
    armPostL.position.set(-1.12, 0.62, -0.22);
    const armPostR = makeMesh(benchComfort.armPostGeo, materials.wroughtIron, `cbench_arm_postR_${i}`, false);
    armPostR.position.set(1.12, 0.62, -0.22);
    const armRailL = makeMesh(benchComfort.armRailGeo, materials.wroughtIron, `cbench_arm_railL_${i}`, false);
    armRailL.position.set(-1.12, 0.74, 0.02);
    const armRailR = makeMesh(benchComfort.armRailGeo, materials.wroughtIron, `cbench_arm_railR_${i}`, false);
    armRailR.position.set(1.12, 0.74, 0.02);
    bench.add(
      legL,
      legR,
      seat,
      backPostL,
      backPostR,
      backSlatBot,
      backSlatTop,
      armPostL,
      armPostR,
      armRailL,
      armRailR,
    );
    localGroup.add(bench);
    benchRecords.push({ idx: i, group: bench, ang, bx, bz });
  }

  // 4. Vaulted Quadrangle Gallery Wings (High-Density Pointed Arcades, Modillion Cornice, Central Gabled Portals & Ridge Skylight Monitors)
  // IMPORTANT: Front wing is cleanly split around [-4.65 .. +4.65] so the Clock Tower Porte-Cochère is an open walk-through portal!
  const wingBaseY = 0.36;
  const eaveHeight = 8.45;
  const roofPeakHeight = 2.25;
  // 2017 NED study (Fig. 3): documented ~20 in (~0.508m) nominal primary load-bearing wall thickness
  // Conservative inferred 3-layer composite split summing to 0.508m: ashlar exterior + rubble backing + lime plaster
  const wallThick = 0.508;
  const wallAshlarThick = 0.19;
  const wallRubbleThick = 0.293;
  const wallPlasterThick = 0.025;
  const towerGapHalf = 4.65;
  const pavClearSetback = 8.45;

  interface WingSegmentSpec {
    name: string;
    cx: number;
    cz: number;
    outerLen: number;
    innerLen: number;
    innerShiftX: number;
    depth: number;
    rotY: number;
    hasCenterPortal: boolean;
  }

  const frontZMin = frontSign > 0 ? innerMaxZ : -outerHalfD;
  const frontZMax = frontSign > 0 ? outerHalfD : innerMinZ;
  const frontDepth = frontZMax - frontZMin;
  const frontCz = (frontZMin + frontZMax) * 0.5;
  const frontOutEndX = outerHalfW - pavClearSetback;
  const frontFlankLen = Math.max(10, frontOutEndX - towerGapHalf);
  const frontInnerWEndX = Math.min(frontOutEndX, Math.abs(innerMinX));
  const frontInnerEEndX = Math.min(frontOutEndX, Math.abs(innerMaxX));
  const frontInnerWLen = Math.max(6, frontInnerWEndX - towerGapHalf);
  const frontInnerELen = Math.max(6, frontInnerEEndX - towerGapHalf);

  const rearZMin = frontSign > 0 ? -outerHalfD : innerMaxZ;
  const rearZMax = frontSign > 0 ? innerMinZ : outerHalfD;
  const rearDepth = rearZMax - rearZMin;
  const rearCz = (rearZMin + rearZMax) * 0.5;
  const rearOuterLen = Math.max(20, (outerHalfW - pavClearSetback) * 2);
  const rearInnerLen = Math.max(12, innerMaxX - innerMinX);

  const sideOuterLen = Math.max(20, (outerHalfD - pavClearSetback) * 2);
  const sideInnerLen = Math.max(12, innerMaxZ - innerMinZ);
  const sideInnerCenterZ = (innerMinZ + innerMaxZ) * 0.5;

  // Consistent orientation: wing local +Z ALWAYS faces OUTWARD toward street/park; local -Z ALWAYS faces INWARD toward courtyard!
  const frontRotY = frontSign < 0 ? Math.PI : 0;
  const rearRotY = frontSign < 0 ? 0 : Math.PI;
  const frontWestX = -(towerGapHalf + frontFlankLen * 0.5);
  const frontEastX = towerGapHalf + frontFlankLen * 0.5;
  const frontInnerWestCenterX = -(towerGapHalf + frontInnerWLen * 0.5);
  const frontInnerEastCenterX = towerGapHalf + frontInnerELen * 0.5;
  const xSignFront = Math.cos(frontRotY); // +1 when frontRotY=0, -1 when frontRotY=PI

  const wingSegments: WingSegmentSpec[] = [
    {
      name: 'shahrah_front_west',
      cx: frontWestX,
      cz: frontCz,
      outerLen: frontFlankLen,
      innerLen: frontInnerWLen,
      innerShiftX: (frontInnerWestCenterX - frontWestX) * xSignFront,
      depth: frontDepth,
      rotY: frontRotY,
      hasCenterPortal: false,
    },
    {
      name: 'shahrah_front_east',
      cx: frontEastX,
      cz: frontCz,
      outerLen: frontFlankLen,
      innerLen: frontInnerELen,
      innerShiftX: (frontInnerEastCenterX - frontEastX) * xSignFront,
      depth: frontDepth,
      rotY: frontRotY,
      hasCenterPortal: false,
    },
    {
      name: 'north_rear',
      cx: 0,
      cz: rearCz,
      outerLen: rearOuterLen,
      innerLen: rearInnerLen,
      innerShiftX: courtCenterX * Math.cos(rearRotY),
      depth: rearDepth,
      rotY: rearRotY,
      hasCenterPortal: true,
    },
    {
      name: 'west_wing',
      cx: (-outerHalfW + innerMinX) * 0.5,
      cz: 0,
      outerLen: sideOuterLen,
      innerLen: sideInnerLen,
      innerShiftX: sideInnerCenterZ,
      depth: innerMinX - -outerHalfW,
      rotY: -Math.PI / 2,
      hasCenterPortal: true,
    },
    {
      name: 'east_wing',
      cx: (innerMaxX + outerHalfW) * 0.5,
      cz: 0,
      outerLen: sideOuterLen,
      innerLen: sideInnerLen,
      innerShiftX: -sideInnerCenterZ,
      depth: outerHalfW - innerMaxX,
      rotY: Math.PI / 2,
      hasCenterPortal: true,
    },
  ];

  // Shared Indo-Gothic paired gallery column & portal column geometries (Attic bases, entasis shafts, Corinthian capitals, stepped imposts)
  const wingColBaseGeo = trackGeo(createAtticColumnBaseGeometry(0.122, 0.19, 14, 0.25));
  const wingShaftGeo = trackGeo(createEntasisColumnShaftGeometry(0.122, 0.102, 1.78, 14, 0.25));
  const wingColCapGeo = trackGeo(createCorinthianCapitalGeometry(0.103, 0.148, 0.4, 0.25));
  const wingPedestalCapGeo = trackGeo(
    createMouldedSteppedSlabGeometry(
      [
        { w: 0.64, h: 0.08, d: 0.42 },
        { w: 0.58, h: 0.08, d: 0.36 },
      ],
      0.24,
    ),
  );
  const wingCapGeo = trackGeo(
    createMouldedSteppedSlabGeometry(
      [
        { w: 0.7, h: 0.07, d: 0.44 },
        { w: 0.78, h: 0.08, d: 0.48 },
        { w: 0.82, h: 0.11, d: 0.52 },
      ],
      0.24,
    ),
  );
  const wingSpandrelPilasterGeo = trackGeo(createBoxGeometryWorldUV(0.34, 2.86, 0.24, 0.24));
  const wingDadoPierGeo = trackGeo(createBoxGeometryWorldUV(0.54, 1.42, 0.36, 0.24));
  const wingKeystoneGeo = trackGeo(createBoxGeometryWorldUV(0.28, 0.42, 0.22, 0.25));

  const portalPedestalCapGeo = trackGeo(
    createMouldedSteppedSlabGeometry(
      [
        { w: 0.6, h: 0.09, d: 0.52 },
        { w: 0.52, h: 0.08, d: 0.46 },
      ],
      0.24,
    ),
  );
  const portalColBaseGeo = trackGeo(createAtticColumnBaseGeometry(0.175, 0.22, 14, 0.25));
  const portalColumnGeo = trackGeo(createEntasisColumnShaftGeometry(0.175, 0.146, 2.04, 14, 0.25));
  const portalCorinthianCapGeo = trackGeo(createCorinthianCapitalGeometry(0.148, 0.205, 0.44, 0.25));
  const portalCapGeo = trackGeo(
    createMouldedSteppedSlabGeometry(
      [
        { w: 0.52, h: 0.07, d: 0.5 },
        { w: 0.58, h: 0.08, d: 0.54 },
        { w: 0.62, h: 0.09, d: 0.58 },
      ],
      0.24,
    ),
  );

  const courtyardShutters: EmpressCourtyardShutterRig[] = [];
  const outerGalleryOpenings: EmpressOpeningRig[] = [];
  const pavilionWindows: EmpressOpeningRig[] = [];
  const wingElectricals: EmpressWingElectricalRig[] = [];
  const wingLampMaterials: THREE.MeshStandardMaterial[] = [];
  const stalls: EmpressMarketStallRig[] = [];
  const stallAssets = createEmpressStallSharedAssets();
  const shutterLeafGeoCache = new Map<string, THREE.BufferGeometry>();
  const shutterHwGeoCache = new Map<string, THREE.BufferGeometry>();
  const panelWindowGeoCache = new Map<string, THREE.BufferGeometry>();
  const panelWindowHwGeoCache = new Map<string, THREE.BufferGeometry>();

  const getPanelWindowLeafGeometry = (
    leafW: number,
    leafH: number,
    leafD: number,
    leafDir: 1 | -1,
    style: 'paneled' | 'louvered' | 'half_louver',
  ): THREE.BufferGeometry => {
    const key = `${style}_${leafW.toFixed(3)}_${leafH.toFixed(3)}_${leafDir}`;
    const existing = panelWindowGeoCache.get(key);
    if (existing) return existing;

    const parts: THREE.BufferGeometry[] = [];
    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => {
      const b = createBoxGeometryWorldUV(w, h, d, 0.34);
      if (rx !== 0) b.rotateX(rx);
      b.translate(x, y, z);
      parts.push(b);
    };

    const stileW = Math.min(0.085, leafW * 0.14);
    const innerSpan = Math.max(0.18, leafW - stileW * 2);
    const midX = leafDir * (leafW * 0.5);

    addBox(stileW, leafH, leafD, leafDir * (stileW * 0.5), leafH * 0.5, 0);
    addBox(stileW, leafH, leafD, leafDir * (leafW - stileW * 0.5), leafH * 0.5, 0);
    addBox(innerSpan + 0.02, 0.15, leafD, midX, 0.075, 0);
    addBox(innerSpan + 0.02, 0.14, leafD, midX, leafH - 0.07, 0);

    if (style === 'paneled') {
      const midRailY = leafH * 0.48;
      addBox(innerSpan + 0.02, 0.12, leafD, midX, midRailY, 0);
      const lowH = Math.max(0.25, midRailY - 0.21);
      const upH = Math.max(0.25, leafH - 0.14 - (midRailY + 0.06));
      addBox(innerSpan, lowH, leafD * 0.55, midX, 0.15 + lowH * 0.5, 0);
      addBox(innerSpan, upH, leafD * 0.55, midX, midRailY + 0.06 + upH * 0.5, 0);
    } else if (style === 'louvered') {
      const midRailY = leafH * 0.5;
      addBox(innerSpan + 0.02, 0.11, leafD, midX, midRailY, 0);
      const lowerSlats = Math.max(4, Math.floor((midRailY - 0.22) / 0.14));
      for (let i = 0; i < lowerSlats; i++) {
        const sy = 0.22 + (i / Math.max(1, lowerSlats - 1)) * Math.max(0.1, midRailY - 0.34);
        addBox(innerSpan, 0.028, leafD * 0.85, midX, sy, 0, 0.45);
      }
      const upperSlats = Math.max(4, Math.floor((leafH - 0.22 - midRailY) / 0.14));
      for (let i = 0; i < upperSlats; i++) {
        const sy = midRailY + 0.12 + (i / Math.max(1, upperSlats - 1)) * Math.max(0.1, leafH - midRailY - 0.34);
        addBox(innerSpan, 0.028, leafD * 0.85, midX, sy, 0, 0.45);
      }
    } else {
      // half_louver: raised lower solid panel + upper tilted louver slats (for corner pavilion tall windows)
      const splitY = leafH * 0.38;
      addBox(innerSpan + 0.02, 0.12, leafD, midX, splitY, 0);
      const lowH = Math.max(0.28, splitY - 0.21);
      addBox(innerSpan, lowH, leafD * 0.55, midX, 0.15 + lowH * 0.5, 0);
      const slats = Math.max(8, Math.floor((leafH - splitY - 0.22) / 0.15));
      for (let i = 0; i < slats; i++) {
        const sy = splitY + 0.12 + (i / Math.max(1, slats - 1)) * Math.max(0.1, leafH - splitY - 0.34);
        addBox(innerSpan, 0.03, leafD * 0.85, midX, sy, 0, 0.45);
      }
    }

    const merged = trackGeo(mergeStoneParts(parts));
    panelWindowGeoCache.set(key, merged);
    return merged;
  };

  const getPanelWindowHardwareGeometry = (
    leafW: number,
    leafH: number,
    leafD: number,
    leafDir: 1 | -1,
    includeAstragal: boolean,
  ): THREE.BufferGeometry => {
    const key = `${leafW.toFixed(3)}_${leafH.toFixed(3)}_${leafDir}_${includeAstragal ? 'a' : 'n'}`;
    const existing = panelWindowHwGeoCache.get(key);
    if (existing) return existing;

    const parts: THREE.BufferGeometry[] = [];
    const addCyl = (r: number, h: number, x: number, y: number, z: number) => {
      const c = new THREE.CylinderGeometry(r, r, h, 7);
      c.translate(x, y, z);
      parts.push(c);
    };
    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const b = createBoxGeometryWorldUV(w, h, d, 0.4);
      b.translate(x, y, z);
      parts.push(b);
    };

    const hingeYs = leafH > 3.2 ? [0.55, leafH * 0.5, leafH - 0.55] : [0.42, leafH - 0.42];
    for (const hy of hingeYs) {
      addCyl(0.026, 0.13, 0, hy, 0.015);
    }
    const handleX = leafDir * (leafW - 0.1);
    const handleY = Math.min(1.18, leafH * 0.48);
    for (const fSign of [-1, 1] as const) {
      addBox(0.052, 0.22, 0.016, handleX, handleY, fSign * (leafD * 0.5 + 0.008));
      addCyl(0.014, 0.24, handleX, handleY, fSign * (leafD * 0.5 + 0.036));
    }
    if (includeAstragal) {
      addBox(0.044, leafH - 0.04, 0.02, leafDir * (leafW + 0.003), leafH * 0.5, 0.044);
    }

    const merged = trackGeo(mergeStoneParts(parts));
    panelWindowHwGeoCache.set(key, merged);
    return merged;
  };

  const toWingWorldLocal = (
    w: WingSegmentSpec,
    wx: number,
    wy: number,
    wz: number,
  ): { x: number; y: number; z: number } => {
    const vWing = new THREE.Vector3(wx, wy, wz).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      w.rotY,
    );
    const localX = w.cx + vWing.x;
    const localY = wingBaseY + vWing.y;
    const localZ = w.cz + vWing.z;
    const vFrame = new THREE.Vector3(localX, localY, localZ).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      frame.yawRadians,
    );
    return {
      x: frame.centerX + vFrame.x,
      y: vFrame.y,
      z: frame.centerZ + vFrame.z,
    };
  };

  const getLouveredShutterLeafGeometry = (
    leafW: number,
    leafH: number,
    leafD: number,
    leafDir: 1 | -1,
  ): THREE.BufferGeometry => {
    const key = `${leafW.toFixed(3)}_${leafDir}`;
    const existing = shutterLeafGeoCache.get(key);
    if (existing) return existing;

    const parts: THREE.BufferGeometry[] = [];
    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => {
      const b = createBoxGeometryWorldUV(w, h, d, 0.34);
      if (rx !== 0) b.rotateX(rx);
      b.translate(x, y, z);
      parts.push(b);
    };

    const stileW = 0.095;
    const innerSpan = Math.max(0.24, leafW - stileW * 2);
    const midX = leafDir * (leafW * 0.5);

    // Outer & inner vertical stiles
    addBox(stileW, leafH, leafD, leafDir * (stileW * 0.5), leafH * 0.5, 0);
    addBox(stileW, leafH, leafD, leafDir * (leafW - stileW * 0.5), leafH * 0.5, 0);
    // Horizontal rails: bottom plinth, lock rail, mid rail, top rail
    addBox(innerSpan + 0.02, 0.22, leafD, midX, 0.11, 0);
    addBox(innerSpan + 0.02, 0.14, leafD, midX, 1.18, 0);
    addBox(innerSpan + 0.02, 0.14, leafD, midX, 3.06, 0);
    addBox(innerSpan + 0.02, 0.18, leafD, midX, leafH - 0.09, 0);
    // Lower raised solid timber kick panel
    addBox(innerSpan, 0.9, 0.048, midX, 0.67, 0);

    // Middle tilted louver slats (y = 1.32 .. 2.94)
    const midSlatCount = 12;
    for (let i = 0; i < midSlatCount; i++) {
      const sy = 1.32 + (i / (midSlatCount - 1)) * 1.62;
      addBox(innerSpan, 0.032, 0.072, midX, sy, 0, 0.45);
    }
    // Upper tilted louver slats (y = 3.20 .. 5.10)
    const upSlatCount = 14;
    for (let i = 0; i < upSlatCount; i++) {
      const sy = 3.2 + (i / (upSlatCount - 1)) * 1.9;
      addBox(innerSpan, 0.032, 0.072, midX, sy, 0, 0.45);
    }

    const merged = trackGeo(mergeStoneParts(parts));
    shutterLeafGeoCache.set(key, merged);
    return merged;
  };

  const getLouveredShutterHardwareGeometry = (
    leafW: number,
    leafH: number,
    leafD: number,
    leafDir: 1 | -1,
    includeAstragal: boolean,
  ): THREE.BufferGeometry => {
    const key = `${leafW.toFixed(3)}_${leafDir}_${includeAstragal ? 'a' : 'n'}`;
    const existing = shutterHwGeoCache.get(key);
    if (existing) return existing;

    const parts: THREE.BufferGeometry[] = [];
    const addCyl = (r: number, h: number, x: number, y: number, z: number) => {
      const c = new THREE.CylinderGeometry(r, r, h, 7);
      c.translate(x, y, z);
      parts.push(c);
    };
    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const b = createBoxGeometryWorldUV(w, h, d, 0.4);
      b.translate(x, y, z);
      parts.push(b);
    };

    // 3 outer barrel hinges
    for (const hy of [0.72, 2.72, 4.72]) {
      addCyl(0.032, 0.16, 0, hy, -0.02);
    }
    // Dual-side escutcheon plates & pull handles
    const handleX = leafDir * (leafW - 0.14);
    for (const fSign of [-1, 1] as const) {
      addBox(0.068, 0.28, 0.018, handleX, 1.24, fSign * (leafD * 0.5 + 0.008));
      addCyl(0.016, 0.3, handleX, 1.24, fSign * (leafD * 0.5 + 0.04));
    }
    // Center astragal strip on left leaf overlapping the seam when closed
    if (includeAstragal) {
      addBox(0.055, leafH - 0.06, 0.022, leafDir * (leafW + 0.004), leafH * 0.5, -0.048);
    }

    const merged = trackGeo(mergeStoneParts(parts));
    shutterHwGeoCache.set(key, merged);
    return merged;
  };

  const buildWingBayStrip = (
    parent: THREE.Group,
    tag: string,
    spanLen: number,
    centerOffsetX: number,
    faceZ: number,
    isOuter: boolean,
    options: { allowWalkThroughBays?: boolean; wingSpec?: WingSegmentSpec } = {},
  ) => {
    const rawBays = Math.max(2, Math.round(spanLen / 3.2));
    const bayCount = isOuter ? rawBays : rawBays % 2 === 0 ? rawBays + 1 : rawBays;
    const zSign = isOuter ? 1 : -1;
    const ashlarCenterZ = faceZ + zSign * (wallThick * 0.5 - wallAshlarThick * 0.5);
    const rubbleCenterZ = faceZ + zSign * (wallPlasterThick - wallAshlarThick) * 0.5;
    const plasterCenterZ = faceZ - zSign * (wallThick * 0.5 - wallPlasterThick * 0.5);

    const arcadeOpts = {
      archWidthRatio: 0.6,
      archSpringY: 3.72,
      archApexY: 6.12,
      uvScale: 0.24,
    };
    const wallGeo = trackGeo(createPointedArchArcadeWallGeometry(spanLen, 7.05, wallAshlarThick, bayCount, arcadeOpts));
    const wall = makeMesh(wallGeo, materials.gizriSandstone, `${tag}_wall`);
    wall.position.set(centerOffsetX, 0, ashlarCenterZ);
    parent.add(wall);

    const rubbleGeo = trackGeo(createPointedArchArcadeWallGeometry(spanLen, 7.05, wallRubbleThick, bayCount, arcadeOpts));
    const rubbleWall = makeMesh(rubbleGeo, materials.empressRubbleMasonry, `${tag}_rubble_backing`, false);
    rubbleWall.position.set(centerOffsetX, 0, rubbleCenterZ);
    parent.add(rubbleWall);

    const interiorPlasterWallGeo = trackGeo(
      createPointedArchArcadeWallGeometry(spanLen, 7.05, wallPlasterThick, bayCount, {
        ...arcadeOpts,
        uvScale: 0.26,
      }),
    );
    const interiorPlasterWall = makeMesh(
      interiorPlasterWallGeo,
      materials.empressInteriorPlaster,
      `${tag}_interior_plaster`,
      false,
    );
    interiorPlasterWall.position.set(centerOffsetX, 0, plasterCenterZ);
    parent.add(interiorPlasterWall);

    const bayStep = spanLen / bayCount;
    const trimZ = faceZ + zSign * (wallThick * 0.5 + 0.05);

    // Lower continuous grey cement dado band + per-bay composite sill infill + open/louvered pointed bays
    if (isOuter) {
      const bayOpeningW = Math.min(bayStep * 0.6, bayStep - 0.55);
      const outerDadoSillGeo = trackGeo(createBoxGeometryWorldUV(spanLen, 1.48, 0.065, 0.24));
      const outerDadoSill = makeMesh(outerDadoSillGeo, materials.empressCementDado, `${tag}_dado_sill`, false);
      outerDadoSill.position.set(centerOffsetX, 0.74, faceZ + zSign * (wallThick * 0.5 + 0.0325));
      parent.add(outerDadoSill);

      const baySillAshlarGeo = trackGeo(createBoxGeometryWorldUV(bayOpeningW, 1.46, wallAshlarThick, 0.24));
      const baySillRubbleGeo = trackGeo(createBoxGeometryWorldUV(bayOpeningW, 1.46, wallRubbleThick, 0.24));
      const baySillPlasterGeo = trackGeo(createBoxGeometryWorldUV(bayOpeningW, 1.46, wallPlasterThick, 0.26));

      const lowerShutterW = Math.min(2.05, bayStep * 0.58);
      const oLeafW = lowerShutterW * 0.49;
      const oLeafD = 0.075;
      const lowerLeafH = 2.08;
      const upperLeafH = 2.38;
      const windowTransomGeo = trackGeo(createBoxGeometryWorldUV(lowerShutterW + 0.04, 0.075, 0.12, 0.35));
      const wSpec = options.wingSpec;
      const wingLabel = wSpec
        ? wSpec.name
            .split('_')
            .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
            .join(' ')
        : tag;
      for (let b = 0; b < bayCount; b++) {
        const bx = centerOffsetX - spanLen * 0.5 + (b + 0.5) * bayStep;
        const sillAshlar = makeMesh(baySillAshlarGeo, materials.gizriSandstone, `${tag}_dado_ashlar_${b}`, false);
        sillAshlar.position.set(bx, 0.75, ashlarCenterZ);
        const sillRubble = makeMesh(baySillRubbleGeo, materials.empressRubbleMasonry, `${tag}_dado_rubble_${b}`, false);
        sillRubble.position.set(bx, 0.75, rubbleCenterZ);
        const sillPlaster = makeMesh(
          baySillPlasterGeo,
          materials.empressInteriorPlaster,
          `${tag}_dado_interior_plaster_${b}`,
          false,
        );
        sillPlaster.position.set(bx, 0.75, plasterCenterZ);
        const transom = makeMesh(windowTransomGeo, materials.wroughtIron, `${tag}_window_transom_${b}`, false);
        transom.position.set(bx, 3.61, faceZ - zSign * 0.02);
        parent.add(sillAshlar, sillRubble, sillPlaster, transom);

        const hingeZ = faceZ - zSign * 0.08;

        // Lower articulated crimson double shutters (swing strictly inward into market hall: -Z)
        const lowerDefaultOpen = b % 3 === 1;
        const lowerLeaves: EmpressOpeningRig['leaves'] = [];
        for (const sx of [-1, 1] as const) {
          const leafDir = (-sx) as 1 | -1;
          const pivot = new THREE.Group();
          pivot.name = `${tag}_outer_shutter_pivot_${b}_${sx < 0 ? 'l' : 'r'}`;
          pivot.position.set(bx + sx * oLeafW, 1.48, hingeZ);
          const body = makeMesh(
            getPanelWindowLeafGeometry(oLeafW, lowerLeafH, oLeafD, leafDir, 'paneled'),
            materials.empressPavilionCrimson,
            `${tag}_shutter_${b}_${sx}`,
            false,
          );
          const hw = makeMesh(
            getPanelWindowHardwareGeometry(oLeafW, lowerLeafH, oLeafD, leafDir, sx < 0),
            materials.agedBrass,
            `${tag}_shutter_hw_${b}_${sx}`,
            false,
          );
          pivot.add(body, hw);
          const openAngleRad = -sx * 1.42;
          pivot.rotation.y = lowerDefaultOpen ? openAngleRad : 0;
          parent.add(pivot);
          lowerLeaves.push({ pivot, closedAngleRad: 0, openAngleRad });
        }

        // Upper articulated dark teak louvered casement windows (swing strictly inward into market hall: -Z)
        const upperDefaultOpen = b % 4 === 2;
        const upperLeaves: EmpressOpeningRig['leaves'] = [];
        for (const sx of [-1, 1] as const) {
          const leafDir = (-sx) as 1 | -1;
          const pivot = new THREE.Group();
          pivot.name = `${tag}_outer_window_pivot_${b}_${sx < 0 ? 'l' : 'r'}`;
          pivot.position.set(bx + sx * oLeafW, 3.65, hingeZ);
          const body = makeMesh(
            getPanelWindowLeafGeometry(oLeafW, upperLeafH, oLeafD, leafDir, 'louvered'),
            materials.gothicTimberLouver,
            `${tag}_window_glass_${b}_${sx}`,
            false,
          );
          const hw = makeMesh(
            getPanelWindowHardwareGeometry(oLeafW, upperLeafH, oLeafD, leafDir, sx < 0),
            materials.agedBrass,
            `${tag}_window_hw_${b}_${sx}`,
            false,
          );
          pivot.add(body, hw);
          const openAngleRad = -sx * 1.38;
          pivot.rotation.y = upperDefaultOpen ? openAngleRad : 0;
          parent.add(pivot);
          upperLeaves.push({ pivot, closedAngleRad: 0, openAngleRad });
        }

        if (wSpec) {
          outerGalleryOpenings.push({
            id: `empress_oshut_${tag}_${b}`,
            label: `${wingLabel} Gallery Shutter`,
            kind: 'shutter',
            defaultOpen: lowerDefaultOpen,
            radiusMeters: 3.3,
            leaves: lowerLeaves,
            worldAnchor: toWingWorldLocal(wSpec, bx, 2.1, hingeZ),
          });
          outerGalleryOpenings.push({
            id: `empress_owin_${tag}_${b}`,
            label: `${wingLabel} Louvered Window`,
            kind: 'window',
            defaultOpen: upperDefaultOpen,
            radiusMeters: 3.9,
            leaves: upperLeaves,
            worldAnchor: toWingWorldLocal(wSpec, bx, 3.7, hingeZ),
          });
        }
      }
    } else {
      // Inner Courtyard Arcade (`Photo 14`): articulated pale ivory-grey double louvered shutters
      // with tilted louver slats, dual brass hardware, inward hall swing, and dynamic colliders
      const centerBayIdx = Math.floor(bayCount / 2);
      const cShutterW = Math.min(2.02, bayStep * 0.58);
      const leafW = cShutterW * 0.48;
      const leafH = 5.34;
      const leafD = 0.085;
      const wSpec = options.wingSpec;
      for (let b = 0; b < bayCount; b++) {
        const isOpenWalkway =
          (options.allowWalkThroughBays && b === centerBayIdx) ||
          b % 5 === 1;
        if (isOpenWalkway) continue;
        const bx = centerOffsetX - spanLen * 0.5 + (b + 0.5) * bayStep;
        const defaultOpen = b % 4 === 2;
        const leaves: EmpressCourtyardShutterRig['leaves'] = [];
        for (const sx of [-1, 1] as const) {
          const leafDir = (-sx) as 1 | -1; // Left (-1) extends +X; Right (+1) extends -X
          const pivot = new THREE.Group();
          pivot.name = `${tag}_cshut_pivot_${b}_${sx < 0 ? 'l' : 'r'}`;
          pivot.position.set(bx + sx * leafW, 0.06, faceZ);

          const bodyMesh = makeMesh(
            getLouveredShutterLeafGeometry(leafW, leafH, leafD, leafDir),
            materials.empressCourtyardShutter,
            `${tag}_courtyard_shutter_${b}_${sx}`,
            false,
          );
          const hwMesh = makeMesh(
            getLouveredShutterHardwareGeometry(leafW, leafH, leafD, leafDir, sx < 0),
            materials.agedBrass,
            `${tag}_courtyard_shutter_hw_${b}_${sx}`,
            false,
          );
          pivot.add(bodyMesh, hwMesh);

          // Swing strictly inward into the market hall (+Z in wingGroup space)
          const openAngleRad = sx * 1.48;
          pivot.rotation.y = defaultOpen ? openAngleRad : 0;
          parent.add(pivot);
          leaves.push({
            pivot,
            closedAngleRad: 0,
            openAngleRad,
          });
        }

        if (wSpec) {
          const anchor = toWingWorldLocal(wSpec, bx, 1.55, faceZ);
          const colPt = toWingWorldLocal(wSpec, bx, 0, faceZ);
          const wingLabel = wSpec.name
            .split('_')
            .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
            .join(' ');
          const id = `empress_cshut_${wSpec.name}_${b}`;
          courtyardShutters.push({
            id,
            label: `${wingLabel} Courtyard Shutter`,
            colliderId: `col_${id}`,
            defaultOpen,
            leaves,
            worldAnchor: anchor,
            colliderSpec: {
              cx: colPt.x,
              cz: colPt.z,
              halfW: leafW,
              halfD: 0.14,
              yawRadians: frame.yawRadians + wSpec.rotY,
            },
          });
        }
      }
    }

    // Paired engaged Indo-Gothic sandstone columns: stepped dado plinth -> Attic bases -> tapered shafts -> Corinthian acanthus capitals -> shared impost
    for (let b = 0; b <= bayCount; b++) {
      const bx = centerOffsetX - spanLen * 0.5 + b * bayStep;
      const pBase = makeMesh(wingDadoPierGeo, materials.empressCementDado, `${tag}_pbase_${b}`, false);
      pBase.position.set(bx, 0.71, trimZ);
      const pedCap = makeMesh(wingPedestalCapGeo, materials.empressCarvedStone, `${tag}_pedcap_${b}`, false);
      pedCap.position.set(bx, 1.41, trimZ + zSign * 0.04);
      parent.add(pBase, pedCap);

      for (const [cIdx, cxOff] of [-0.155, 0.155].entries()) {
        const colBase = makeMesh(wingColBaseGeo, materials.empressCarvedStone, `${tag}_colbase_${b}_${cIdx}`, false);
        colBase.position.set(bx + cxOff, 1.56, trimZ + zSign * 0.09);
        const shaft = makeMesh(wingShaftGeo, materials.empressCarvedStone, `${tag}_col_${b}`, false);
        shaft.position.set(bx + cxOff, 1.74, trimZ + zSign * 0.09);
        const corCap = makeMesh(wingColCapGeo, materials.empressCarvedStone, `${tag}_corcap_${b}_${cIdx}`, false);
        corCap.position.set(bx + cxOff, 3.51, trimZ + zSign * 0.09);
        parent.add(colBase, shaft, corCap);
      }
      const cap = makeMesh(wingCapGeo, materials.empressCarvedStone, `${tag}_cap_${b}`, false);
      cap.position.set(bx, 3.9, trimZ + zSign * 0.06);
      const spPil = makeMesh(wingSpandrelPilasterGeo, materials.empressCarvedStone, `${tag}_pil_${b}`, false);
      spPil.position.set(bx, 5.56, trimZ);
      parent.add(cap, spPil);
    }

    const bayArchW = Math.min(bayStep * 0.6, bayStep - 0.55);
    const hoodDx = bayArchW * 0.5 + 0.14;
    const hoodStartY = 3.92;
    const hoodApexY = 6.26;
    const hoodLen = Math.hypot(hoodDx, hoodApexY - hoodStartY);
    const hoodAngle = Math.atan2(hoodDx, hoodApexY - hoodStartY);
    const wingHoodSlopeGeo = trackGeo(createBoxGeometryWorldUV(0.18, hoodLen, 0.22, 0.24));

    for (let b = 0; b < bayCount; b++) {
      const bx = centerOffsetX - spanLen * 0.5 + (b + 0.5) * bayStep;
      for (const sSide of [-1, 1]) {
        const hood = makeMesh(wingHoodSlopeGeo, materials.empressCarvedStone, `${tag}_hood_${b}_${sSide}`, false);
        hood.position.set(bx + sSide * (hoodDx * 0.5), (hoodStartY + hoodApexY) * 0.5, trimZ + zSign * 0.06);
        hood.rotation.z = sSide * hoodAngle;
        parent.add(hood);
      }
      const key = makeMesh(wingKeystoneGeo, materials.empressCarvedStone, `${tag}_key_${b}`, false);
      key.position.set(bx, hoodApexY, trimZ + zSign * 0.08);
      parent.add(key);
    }

    // Two-tier carved dentil + modillion bracket eave cornice (`y = 7.05 .. 8.45m` — NO battlements or upper louver boxes)
    const beltGeo = trackGeo(createBoxGeometryWorldUV(spanLen + 0.12, 0.22, wallThick - wallPlasterThick + 0.18, 0.24));
    const belt = makeMesh(beltGeo, materials.empressCarvedStone, `${tag}_belt`, false);
    belt.position.set(centerOffsetX, 7.16, faceZ + zSign * (0.09 + wallPlasterThick * 0.5));
    parent.add(belt);

    const modBackGeo = trackGeo(createBoxGeometryWorldUV(spanLen + 0.04, 0.74, wallThick - wallPlasterThick, 0.24));
    const modBack = makeMesh(modBackGeo, materials.gizriSandstone, `${tag}_modback`, false);
    modBack.position.set(centerOffsetX, 7.64, faceZ + zSign * (wallPlasterThick * 0.5));
    parent.add(modBack);

    const interiorUpperPlasterGeo = trackGeo(createBoxGeometryWorldUV(spanLen, 0.96, wallPlasterThick, 0.24));
    const interiorUpperPlaster = makeMesh(
      interiorUpperPlasterGeo,
      materials.empressInteriorPlaster,
      `${tag}_interior_upper_plaster`,
      false,
    );
    interiorUpperPlaster.position.set(centerOffsetX, 7.53, plasterCenterZ);
    parent.add(interiorUpperPlaster);

    const modCount = Math.max(4, Math.round(spanLen / 0.68));
    const modGeo = trackGeo(
      createMachicolatedFriezeGeometry(spanLen - 0.12, modCount, 0.72, 0.34, 0.24, {
        corbelWidth: 0.26,
        archBandHeight: 0.24,
      }),
    );
    const modFrieze = makeMesh(modGeo, materials.empressCarvedStone, `${tag}_modillions`, false);
    modFrieze.position.set(centerOffsetX, 7.28, faceZ + zSign * (wallThick * 0.5 + 0.14));
    parent.add(modFrieze);

    const eaveCapGeo = trackGeo(createBoxGeometryWorldUV(spanLen + 0.22, 0.45, wallThick + 0.44, 0.24));
    const eaveCap = makeMesh(eaveCapGeo, materials.empressCarvedStone, `${tag}_eave`);
    eaveCap.position.set(centerOffsetX, eaveHeight - 0.22, faceZ + zSign * 0.12);
    parent.add(eaveCap);
  };

  const wingPortalDoors: EmpressHingedGateRig[] = [];

  // Shared geometries for the 3 projecting wing central portal double doors & exterior granite aprons
  const wpDoorW = 1.81;
  const wpDoorH = 3.74;
  const wpDoorD = 0.095;
  const wpStileGeo = trackGeo(createBoxGeometryWorldUV(0.14, wpDoorH, wpDoorD, 0.35));
  const wpRailBottomGeo = trackGeo(createBoxGeometryWorldUV(wpDoorW - 0.24, 0.26, wpDoorD, 0.35));
  const wpRailMidGeo = trackGeo(createBoxGeometryWorldUV(wpDoorW - 0.24, 0.15, wpDoorD, 0.35));
  const wpRailTopGeo = trackGeo(createBoxGeometryWorldUV(wpDoorW - 0.24, 0.19, wpDoorD, 0.35));
  const wpPanelLowerGeo = trackGeo(createBoxGeometryWorldUV(wpDoorW - 0.32, 0.78, 0.048, 0.35));
  const wpPanelMidGeo = trackGeo(createBoxGeometryWorldUV(wpDoorW - 0.32, 0.96, 0.048, 0.35));
  const wpPanelUpperGeo = trackGeo(createBoxGeometryWorldUV(wpDoorW - 0.32, 1.06, 0.048, 0.35));
  const wpKickPlateGeo = trackGeo(createBoxGeometryWorldUV(wpDoorW - 0.14, 0.26, 0.018, 0.35));
  const wpHingeBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 8));
  const wpEscutcheonGeo = trackGeo(createBoxGeometryWorldUV(0.085, 0.34, 0.022, 0.35));
  const wpHandleGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.38, 8));
  const wpAstragalGeo = trackGeo(createBoxGeometryWorldUV(0.07, wpDoorH - 0.08, 0.026, 0.35));
  const wpTransomBarGeo = trackGeo(createBoxGeometryWorldUV(3.68, 0.12, 0.12, 0.35));
  const wpLanternArmGeo = trackGeo(createBoxGeometryWorldUV(0.06, 0.06, 0.42, 0.35));
  const wpLanternCapGeo = trackGeo(new THREE.ConeGeometry(0.24, 0.18, 6));
  const wpLanternGlobeGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.11, 0.34, 8));
  const wpPortalLabelMap: Record<string, { label: string; colliderId: string }> = {
    north_rear: { label: 'North Wing Portal Door', colliderId: 'col_empress_portal_north_rear' },
    west_wing: { label: 'West Wing Portal Door', colliderId: 'col_empress_portal_west_wing' },
    east_wing: { label: 'East Wing Portal Door', colliderId: 'col_empress_portal_east_wing' },
  };
  const wingPortalLightAnchors: NightLightAnchor[] = [];

  const toWingWorld = (
    w: WingSegmentSpec,
    wx: number,
    wy: number,
    wz: number,
  ): { x: number; y: number; z: number } => {
    const vWing = new THREE.Vector3(wx, wy, wz).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      w.rotY,
    );
    const localX = w.cx + vWing.x;
    const localY = wingBaseY + vWing.y;
    const localZ = w.cz + vWing.z;
    const vFrame = new THREE.Vector3(localX, localY, localZ).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      frame.yawRadians,
    );
    return {
      x: frame.centerX + vFrame.x,
      y: vFrame.y,
      z: frame.centerZ + vFrame.z,
    };
  };

  const buildWingCenterPortal = (
    parent: THREE.Group,
    wSpec: WingSegmentSpec,
    faceZ: number,
  ) => {
    const wingName = wSpec.name;
    const portalW = 6.6;
    const portalProj = 1.65;
    const portalD = wallThick + portalProj;
    const portalCenterZ = faceZ + portalProj * 0.5;
    const portalGroup = new THREE.Group();
    portalGroup.name = `${wingName}_center_portal`;
    portalGroup.position.set(0, 0, portalCenterZ);
    parent.add(portalGroup);

    const portalArchGeo = trackGeo(
      createPointedArchArcadeWallGeometry(portalW, eaveHeight, portalD, 1, {
        archWidthRatio: 0.56,
        archSpringY: 3.92,
        archApexY: 6.72,
        uvScale: 0.24,
      }),
    );
    const portalArch = makeMesh(portalArchGeo, materials.gizriSandstone, `${wingName}_portal_wall`);
    portalGroup.add(portalArch);

    // Flanking lower cement dado piers + coupled entrance columns + stepped pointed hood-moulding
    const pPierDadoGeo = trackGeo(createBoxGeometryWorldUV(1.52, 1.48, portalD + 0.12, 0.24));
    const pHoodDx = 2.02;
    const pHoodStartY = 4.18;
    const pHoodApexY = 6.88;
    const pHoodLen = Math.hypot(pHoodDx, pHoodApexY - pHoodStartY);
    const pHoodAngle = Math.atan2(pHoodDx, pHoodApexY - pHoodStartY);
    const pHoodGeo = trackGeo(createBoxGeometryWorldUV(0.24, pHoodLen, 0.26, 0.24));
    for (const sx of [-1, 1]) {
      const pDado = makeMesh(pPierDadoGeo, materials.empressCementDado, `${wingName}_portal_dado_${sx}`, false);
      pDado.position.set(sx * (portalW * 0.5 - 0.72), 0.74, 0);
      const pPedCap = makeMesh(portalPedestalCapGeo, materials.empressCarvedStone, `${wingName}_portal_pedcap_${sx}`, false);
      pPedCap.position.set(sx * 2.15, 1.44, portalD * 0.5 + 0.06);
      const pColBase = makeMesh(portalColBaseGeo, materials.empressCarvedStone, `${wingName}_portal_colbase_${sx}`, false);
      pColBase.position.set(sx * 2.15, 1.59, portalD * 0.5 + 0.1);
      const col = makeMesh(portalColumnGeo, materials.empressCarvedStone, `${wingName}_portal_col_${sx}`, false);
      col.position.set(sx * 2.15, 1.8, portalD * 0.5 + 0.1);
      const corCap = makeMesh(portalCorinthianCapGeo, materials.empressCarvedStone, `${wingName}_portal_corcap_${sx}`, false);
      corCap.position.set(sx * 2.15, 3.83, portalD * 0.5 + 0.1);
      const cap = makeMesh(portalCapGeo, materials.empressCarvedStone, `${wingName}_portal_cap_${sx}`, false);
      cap.position.set(sx * 2.15, 4.24, portalD * 0.5 + 0.07);
      const hoodS = makeMesh(pHoodGeo, materials.empressCarvedStone, `${wingName}_portal_hood_${sx}`, false);
      hoodS.position.set(sx * (pHoodDx * 0.5), (pHoodStartY + pHoodApexY) * 0.5, portalD * 0.5 + 0.12);
      hoodS.rotation.z = sx * pHoodAngle;
      portalGroup.add(pDado, pPedCap, pColBase, col, corCap, cap, hoodS);
    }
    const pKeystone = makeMesh(
      trackGeo(createBoxGeometryWorldUV(0.36, 0.48, 0.28, 0.24)),
      materials.empressCarvedStone,
      `${wingName}_portal_keystone`,
      false,
    );
    pKeystone.position.set(0, pHoodApexY + 0.04, portalD * 0.5 + 0.13);
    portalGroup.add(pKeystone);

    const portalBelt = makeMesh(
      trackGeo(createBoxGeometryWorldUV(portalW + 0.45, 0.42, portalD + 0.36, 0.24)),
      materials.empressCarvedStone,
      `${wingName}_portal_cornice`,
      false,
    );
    portalBelt.position.set(0, eaveHeight - 0.2, 0.05);
    portalGroup.add(portalBelt);

    // Triangular stone pediment gable crowning the projecting entrance portal (`y = 8.45 .. 11.9m`)
    const gH = 3.45;
    const gableFace = makeMesh(
      trackGeo(createPedimentGableGeometry(portalW + 0.35, gH, 0.78)),
      materials.gizriSandstone,
      `${wingName}_portal_gable`,
    );
    gableFace.position.set(0, eaveHeight, portalD * 0.5 - 0.36);
    portalGroup.add(gableFace);

    const rakeLen = Math.hypot((portalW + 0.5) * 0.5, gH);
    const rakeAngle = Math.atan2(gH, (portalW + 0.5) * 0.5);
    const rakeGeo = trackGeo(createBoxGeometryWorldUV(rakeLen + 0.22, 0.34, 0.88, 0.24));
    for (const sx of [-1, 1]) {
      const rake = makeMesh(rakeGeo, materials.empressCarvedStone, `${wingName}_portal_rake_${sx}`, false);
      rake.position.set(sx * (portalW * 0.26), eaveHeight + gH * 0.5 + 0.06, portalD * 0.5 - 0.3);
      rake.rotation.z = -sx * rakeAngle;
      portalGroup.add(rake);
    }

    const gableMedallion = makeMesh(
      trackGeo(new THREE.CylinderGeometry(0.64, 0.64, 0.18, 16)),
      materials.empressCarvedStone,
      `${wingName}_portal_medallion`,
      false,
    );
    gableMedallion.rotation.x = Math.PI / 2;
    gableMedallion.position.set(0, eaveHeight + 1.38, portalD * 0.5 + 0.05);
    const gableRoundelInner = makeMesh(
      trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16)),
      materials.wroughtIron,
      `${wingName}_portal_medallion_core`,
      false,
    );
    gableRoundelInner.rotation.x = Math.PI / 2;
    gableRoundelInner.position.set(0, eaveHeight + 1.38, portalD * 0.5 + 0.12);
    portalGroup.add(gableMedallion, gableRoundelInner);

    // Overhanging corrugated zinc portal gable roof extending forward past gable pediment (`Photo 6`)
    const portalRoofLen = portalD + 2.95;
    const portalRoof = makeMesh(
      trackGeo(createPitchedWingRoofGeometry(portalRoofLen, portalW + 0.92, gH + 0.05)),
      materials.empressCorrugatedZinc,
      `${wingName}_portal_roof`,
    );
    portalRoof.rotation.y = Math.PI / 2;
    portalRoof.position.set(0, eaveHeight + 0.16, -0.78);
    portalGroup.add(portalRoof);

    // Portal stone threshold sill bridging porch deck flush with interior veined marble hall floor
    const sillGeo = trackGeo(createBoxGeometryWorldUV(portalW * 0.56 + 0.22, 0.12, portalD + 0.1, 0.28));
    const sillSlab = makeMesh(sillGeo, materials.darkGranitePlinth, `${wingName}_portal_sill`, false);
    sillSlab.position.set(0, 0.06, 0);
    portalGroup.add(sillSlab);

    // Exterior dark granite entrance apron, 3 descending steps grounding at street/park y=0, and flanking cheek walls
    const stepSpecs = [
      { w: portalW + 0.4, d: 1.12, yBot: -0.1, yTop: 0.1 },
      { w: portalW + 0.9, d: 1.62, yBot: -0.24, yTop: -0.05 },
      { w: portalW + 1.4, d: 2.16, yBot: -0.38, yTop: -0.19 },
    ];
    stepSpecs.forEach((st, idx) => {
      const stH = st.yTop - st.yBot;
      const stGeo = trackGeo(createBoxGeometryWorldUV(st.w, stH, st.d, 0.25));
      const stMesh = makeMesh(stGeo, materials.darkGranitePlinth, `${wingName}_portal_step_${idx}`, false);
      stMesh.position.set(0, st.yBot + stH * 0.5, portalD * 0.5 + st.d * 0.5 - 0.02);
      portalGroup.add(stMesh);
    });
    const apronPadGeo = trackGeo(createBoxGeometryWorldUV(portalW + 2.4, 0.08, 1.9, 0.28));
    const apronPad = makeMesh(apronPadGeo, materials.courtyardFlagstone, `${wingName}_portal_apron`, false);
    apronPad.position.set(0, -0.33, portalD * 0.5 + 2.95);
    portalGroup.add(apronPad);

    const cheekGeo = trackGeo(createBoxGeometryWorldUV(0.28, 0.56, 2.05, 0.25));
    for (const sx of [-1, 1]) {
      const cheek = makeMesh(cheekGeo, materials.empressCarvedStone, `${wingName}_portal_cheek_${sx}`, false);
      cheek.position.set(sx * (portalW * 0.5 + 0.08), -0.09, portalD * 0.5 + 1.0);
      portalGroup.add(cheek);
    }

    // Subtle wrought-iron heritage bracket lantern centered above portal keystone
    const pLantern = new THREE.Group();
    pLantern.name = `${wingName}_portal_bracket_lantern`;
    pLantern.position.set(0, 7.12, portalD * 0.5 + 0.14);
    const arm = makeMesh(wpLanternArmGeo, materials.wroughtIron, `${wingName}_pl_arm`, false);
    arm.position.set(0, 0.24, 0.18);
    const cap = makeMesh(wpLanternCapGeo, materials.wroughtIron, `${wingName}_pl_cap`, false);
    cap.position.set(0, 0.12, 0.34);
    const globe = makeMesh(wpLanternGlobeGeo, materials.marketLanternGlow, `${wingName}_pl_globe`, false);
    globe.position.set(0, -0.1, 0.34);
    pLantern.add(arm, cap, globe);
    portalGroup.add(pLantern);

    wingPortalLightAnchors.push({
      ...toWingWorld(wSpec, 0, 5.8, portalCenterZ + portalD * 0.5 + 1.8),
      colorHex: 0xffca7a,
      maxIntensity: 42,
      distance: 34,
    });

    // Recessed door & transom plane sits flush at portalGroup-local z = -portalProj * 0.5 (exact outerFaceZ & dynamic collider plane!)
    const doorPlaneZ = -portalProj * 0.5;
    const transomBar = makeMesh(wpTransomBarGeo, materials.wroughtIron, `${wingName}_portal_transom`, false);
    transomBar.position.set(0, 3.92, doorPlaneZ);
    portalGroup.add(transomBar);

    const halfArch = (portalW * 0.56) * 0.5;
    for (let bx = -1.5; bx <= 1.51; bx += 0.375) {
      const normX = Math.min(0.95, Math.abs(bx) / halfArch);
      const t = 1.5 - Math.sqrt(Math.max(0.04, 2.25 - 2.0 * normX));
      const omt = 1 - t;
      const archCurveY = omt * omt * 6.72 + 2 * omt * t * (6.72 * 0.92) + t * t * 3.92;
      const barH = Math.max(0.28, archCurveY - 0.14 - 3.92);
      const spokeGeo = trackGeo(createBoxGeometryWorldUV(0.045, barH, 0.055, 0.35));
      const spoke = makeMesh(spokeGeo, materials.wroughtIron, `${wingName}_portal_fanlight_${bx.toFixed(2)}`, false);
      spoke.position.set(bx, 3.92 + barH * 0.5, doorPlaneZ);
      portalGroup.add(spoke);
    }

    // Articulated heritage teak & crimson-painted double portal doors swinging strictly inward (-Z into hall)
    const leaves: EmpressHingedGateRig['leaves'] = [];
    for (const xSide of [-1, 1] as const) {
      const leafDir = -xSide; // Left (-1) extends +X toward 0; Right (+1) extends -X toward 0
      const pivot = new THREE.Group();
      pivot.name = `${wingName}_portal_door_pivot_${xSide < 0 ? 'l' : 'r'}`;
      pivot.position.set(xSide * 1.83, 0.12, doorPlaneZ);

      const hingeStile = makeMesh(wpStileGeo, materials.gothicTimberLouver, `${wingName}_pd_hst_${xSide}`, castShadows);
      hingeStile.position.set(leafDir * 0.07, wpDoorH * 0.5, 0);
      const meetStile = makeMesh(wpStileGeo, materials.gothicTimberLouver, `${wingName}_pd_mst_${xSide}`, castShadows);
      meetStile.position.set(leafDir * (wpDoorW - 0.07), wpDoorH * 0.5, 0);
      pivot.add(hingeStile, meetStile);

      const rBot = makeMesh(wpRailBottomGeo, materials.gothicTimberLouver, `${wingName}_pd_rbot_${xSide}`, false);
      rBot.position.set(leafDir * wpDoorW * 0.5, 0.13, 0);
      const rLock = makeMesh(wpRailMidGeo, materials.gothicTimberLouver, `${wingName}_pd_rlock_${xSide}`, false);
      rLock.position.set(leafDir * wpDoorW * 0.5, 1.12, 0);
      const rMid = makeMesh(wpRailMidGeo, materials.gothicTimberLouver, `${wingName}_pd_rmid_${xSide}`, false);
      rMid.position.set(leafDir * wpDoorW * 0.5, 2.34, 0);
      const rTop = makeMesh(wpRailTopGeo, materials.gothicTimberLouver, `${wingName}_pd_rtop_${xSide}`, false);
      rTop.position.set(leafDir * wpDoorW * 0.5, wpDoorH - 0.095, 0);
      pivot.add(rBot, rLock, rMid, rTop);

      const pLow = makeMesh(wpPanelLowerGeo, materials.empressPavilionCrimson, `${wingName}_pd_plow_${xSide}`, castShadows);
      pLow.position.set(leafDir * wpDoorW * 0.5, 0.64, 0);
      const pMid = makeMesh(wpPanelMidGeo, materials.empressPavilionCrimson, `${wingName}_pd_pmid_${xSide}`, castShadows);
      pMid.position.set(leafDir * wpDoorW * 0.5, 1.73, 0);
      const pUp = makeMesh(wpPanelUpperGeo, materials.empressPavilionCrimson, `${wingName}_pd_pup_${xSide}`, castShadows);
      pUp.position.set(leafDir * wpDoorW * 0.5, 3.01, 0);
      pivot.add(pLow, pMid, pUp);

      for (const fSign of [-1, 1] as const) {
        const kick = makeMesh(wpKickPlateGeo, materials.agedBrass, `${wingName}_pd_kick_${xSide}_${fSign}`, false);
        kick.position.set(leafDir * wpDoorW * 0.5, 0.15, fSign * (wpDoorD * 0.5 + 0.008));
        const esc = makeMesh(wpEscutcheonGeo, materials.agedBrass, `${wingName}_pd_esc_${xSide}_${fSign}`, false);
        esc.position.set(leafDir * (wpDoorW - 0.16), 1.18, fSign * (wpDoorD * 0.5 + 0.01));
        const handle = makeMesh(wpHandleGeo, materials.agedBrass, `${wingName}_pd_handle_${xSide}_${fSign}`, false);
        handle.position.set(leafDir * (wpDoorW - 0.16), 1.18, fSign * (wpDoorD * 0.5 + 0.048));
        pivot.add(kick, esc, handle);
      }

      for (const hy of [0.62, 1.92, 3.22]) {
        const barrel = makeMesh(wpHingeBarrelGeo, materials.agedBrass, `${wingName}_pd_hinge_${xSide}`, false);
        barrel.position.set(0, hy, 0.02);
        pivot.add(barrel);
      }

      if (xSide < 0) {
        const astragal = makeMesh(wpAstragalGeo, materials.agedBrass, `${wingName}_pd_astragal`, false);
        astragal.position.set(leafDir * (wpDoorW + 0.005), wpDoorH * 0.5, 0.056);
        pivot.add(astragal);
      }

      // Guaranteed inward swing into market hall (`-Z` in portalGroup space)
      const openAngleRad = -xSide * 1.48;
      pivot.rotation.y = openAngleRad;
      portalGroup.add(pivot);
      leaves.push({
        pivot,
        closedAngleRad: 0,
        openAngleRad,
      });
    }

    const portalMeta = wpPortalLabelMap[wingName];
    if (portalMeta) {
      wingPortalDoors.push({
        id: `empress_portal_${wingName}`,
        label: portalMeta.label,
        colliderId: portalMeta.colliderId,
        leaves,
        worldAnchor: toWingWorld(wSpec, 0, 1.55, faceZ),
      });
    }
  };

  const assembleWing = (w: WingSegmentSpec) => {
    const wingGroup = new THREE.Group();
    wingGroup.name = `empress_wing_${w.name}`;
    wingGroup.position.set(w.cx, wingBaseY, w.cz);
    wingGroup.rotation.y = w.rotY;
    localGroup.add(wingGroup);

    const outerFaceZ = w.depth * 0.5 - wallThick * 0.5;
    const innerFaceZ = -w.depth * 0.5 + wallThick * 0.5;

    // Exterior Street/Park Arcade Facade (+Z in wingGroup space)
    if (w.hasCenterPortal) {
      const portalW = 6.6;
      const flankSpan = Math.max(4, (w.outerLen - portalW) * 0.5);
      const flankOff = portalW * 0.5 + flankSpan * 0.5;
      buildWingBayStrip(wingGroup, `${w.name}_outer_L`, flankSpan, -flankOff, outerFaceZ, true, { wingSpec: w });
      buildWingBayStrip(wingGroup, `${w.name}_outer_R`, flankSpan, flankOff, outerFaceZ, true, { wingSpec: w });
      buildWingCenterPortal(wingGroup, w, outerFaceZ);
    } else {
      buildWingBayStrip(wingGroup, `${w.name}_outer`, w.outerLen, 0, outerFaceZ, true, { wingSpec: w });
    }

    // Inner Courtyard Arcade Facade (-Z in wingGroup space, clamped cleanly to inner courtyard perimeter)
    buildWingBayStrip(wingGroup, `${w.name}_inner`, w.innerLen, w.innerShiftX, innerFaceZ, false, {
      allowWalkThroughBays: w.hasCenterPortal,
      wingSpec: w,
    });

    // Walkable Polished Veined Marble Floor across Full Market Hall Interior (`Photo 7`)
    const hallSpanX = Math.max(4.5, Math.min(w.outerLen, w.innerLen) - 0.4);
    const marbleFloorGeo = trackGeo(createBoxGeometryWorldUV(w.outerLen - 0.2, 0.12, w.depth - 0.6, 0.26));
    const marbleFloor = makeMesh(marbleFloorGeo, materials.empressVeinedMarble, `${w.name}_marble_floor`, false);
    marbleFloor.position.set(0, 0.06, 0);
    wingGroup.add(marbleFloor);

    // Interior Courtyard-Side Stone Arcade Columns on Square Marble Plinths (`Photo 7`)
    const colBayCount = Math.max(3, 2 * Math.floor(Math.round(w.innerLen / 3.8) / 2) + 1);
    const colBayStep = w.innerLen / colBayCount;
    const colLineZ = innerFaceZ + Math.min(3.15, w.depth * 0.26);
    const hallArcadeGeo = trackGeo(
      createPointedArchArcadeWallGeometry(w.innerLen, 3.05, 0.56, colBayCount, {
        archWidthRatio: 0.78,
        archSpringY: 0.08,
        archApexY: 2.15,
        minPierWidth: 0.42,
        uvScale: 0.24,
      }),
    );
    const hallArcade = makeMesh(hallArcadeGeo, materials.gizriSandstone, `${w.name}_hall_arcade`);
    hallArcade.position.set(w.innerShiftX, 4.78, colLineZ);
    wingGroup.add(hallArcade);

    const hallUpperPlasterGeo = trackGeo(createBoxGeometryWorldUV(w.innerLen, 0.68, 0.58, 0.24));
    const hallUpperPlaster = makeMesh(hallUpperPlasterGeo, materials.empressInteriorPlaster, `${w.name}_hall_upper_plaster`, false);
    hallUpperPlaster.position.set(w.innerShiftX, 8.12, colLineZ);
    wingGroup.add(hallUpperPlaster);

    const plinthGeo = trackGeo(createBoxGeometryWorldUV(1.16, 0.94, 1.16, 0.28));
    const hallColGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.31, 3.38, 12));
    const hallCapGeo = trackGeo(new THREE.CylinderGeometry(0.48, 0.29, 0.48, 12));
    const hallAbacusGeo = trackGeo(createBoxGeometryWorldUV(0.94, 0.18, 0.94, 0.26));
    for (let c = 0; c <= colBayCount; c++) {
      const cx = w.innerShiftX - w.innerLen * 0.5 + c * colBayStep;
      const plinth = makeMesh(plinthGeo, materials.empressVeinedMarble, `${w.name}_hall_plinth_${c}`, false);
      plinth.position.set(cx, 0.47, colLineZ);
      const col = makeMesh(hallColGeo, materials.gizriSandstone, `${w.name}_hall_col_${c}`);
      col.position.set(cx, 2.63, colLineZ);
      const cap = makeMesh(hallCapGeo, materials.empressCarvedStone, `${w.name}_hall_cap_${c}`, false);
      cap.position.set(cx, 4.55, colLineZ);
      const abacus = makeMesh(hallAbacusGeo, materials.empressCarvedStone, `${w.name}_hall_abacus_${c}`, false);
      abacus.position.set(cx, 4.86, colLineZ);
      wingGroup.add(plinth, col, cap, abacus);
    }

    // Veined Marble Market Vendor Counters along Outer Aisle (leaving central walkway & portal axis completely unobstructed)
    const counterBaseGeo = trackGeo(createBoxGeometryWorldUV(2.35, 0.94, 1.05, 0.3));
    const counterTopGeo = trackGeo(createBoxGeometryWorldUV(2.5, 0.1, 1.22, 0.3));
    const outerCounterZ = outerFaceZ - 1.65;
    const aisleCenterZ = (outerCounterZ + colLineZ) * 0.5;
    const counterCount = Math.max(2, Math.floor((hallSpanX - 3.0) / 4.1));
    let counterIdx = 0;
    for (let k = 0; k < counterCount; k++) {
      const kx = w.innerShiftX - ((counterCount - 1) * 4.1) * 0.5 + k * 4.1;
      if (w.hasCenterPortal && Math.abs(kx) < 3.65) continue;
      if (w.hasCenterPortal && Math.abs(kx - w.innerShiftX) < 2.2) continue;
      const cBase = makeMesh(counterBaseGeo, materials.empressVeinedMarble, `${w.name}_counter_${counterIdx}`, false);
      cBase.position.set(kx, 0.47, outerCounterZ);
      const cTop = makeMesh(counterTopGeo, materials.empressVeinedMarble, `${w.name}_counter_top_${counterIdx}`, false);
      cTop.position.set(kx, 0.98, outerCounterZ);
      wingGroup.add(cBase, cTop);
      if (ALL_EMPRESS_STALL_WINGS.has(w.name)) {
        const wingLabelStall = w.name
          .split('_')
          .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
          .join(' ');
        const stallRig = buildEmpressMarketStall({
          wingName: w.name,
          wingLabel: wingLabelStall,
          stallIdx: counterIdx + (w.name === 'shahrah_front_east' ? 2 : 0),
          kx,
          counterZ: outerCounterZ,
          worldAnchor: toWingWorldLocal(w, kx, 1.45, outerCounterZ - 0.65),
          heritageMats: materials,
          assets: stallAssets,
          isRearWing: w.name === 'north_rear',
        });
        wingGroup.add(stallRig.group);
        stalls.push(stallRig);
      }
      counterIdx += 1;
    }

    // Open-Underside Corrugated Zinc Pitched Roof Slopes leaving Central Skylight Ridge Monitor Open to Hall (`Photo 7`)
    const roofLen = w.outerLen + 1.2;
    const halfRoofSpan = w.depth * 0.5 + 0.14;
    const monitorW = 2.6;
    const monitorHalf = monitorW * 0.5;
    const roofInnerRimY = roofPeakHeight - 0.5;
    const slopeRunZ = Math.max(1.2, halfRoofSpan - (monitorHalf - 0.08));
    const slopeAngle = Math.atan2(roofInnerRimY, slopeRunZ);
    const slopeWidth = Math.hypot(slopeRunZ, roofInnerRimY) + 0.18;
    const slopeRoofGeo = trackGeo(createBoxGeometryWorldUV(roofLen, 0.16, slopeWidth, 0.3));
    const slopeMidZ = (halfRoofSpan + (monitorHalf - 0.08)) * 0.5;
    for (const zSide of [-1, 1]) {
      const slopeMesh = makeMesh(slopeRoofGeo, materials.empressCorrugatedZinc, `${w.name}_roof_slope_${zSide}`);
      slopeMesh.position.set(0, eaveHeight + roofInnerRimY * 0.5, zSide * slopeMidZ);
      slopeMesh.rotation.x = zSide * slopeAngle;
      wingGroup.add(slopeMesh);
    }

    // Warm Terracotta Gable & White-Plastered Interior End Walls with Passage Doorway (`Photo 7` far wall)
    const endWallW = w.depth - 0.9;
    const endPartitionGeo = trackGeo(
      createPunchedWindowWallGeometry(endWallW, eaveHeight, 0.26, 1, 1, {
        sillHeight: 0.02,
        winWidthRatio: 0.24,
        winHeightRatio: 0.44,
        uvScale: 0.24,
      }),
    );
    const endGableGeo = trackGeo(createPedimentGableGeometry(endWallW, roofPeakHeight, 0.24));
    for (const exSide of [-1, 1]) {
      const ex = exSide * (w.outerLen * 0.5 - 0.45);
      const endPart = makeMesh(endPartitionGeo, materials.empressInteriorPlaster, `${w.name}_end_partition_${exSide}`, false);
      endPart.rotation.y = Math.PI / 2;
      endPart.position.set(ex, 0, 0);
      const endGable = makeMesh(endGableGeo, materials.redSandstoneTrim, `${w.name}_end_gable_${exSide}`, false);
      endGable.rotation.y = Math.PI / 2;
      endGable.position.set(ex, eaveHeight, 0);
      wingGroup.add(endPart, endGable);
    }

    // Exposed Charcoal Steel Gable Roof Trusses, Pendant Dome Lamps & Ceiling Fans (`Photo 7`)
    const trussSpan = w.depth - 1.3;
    const trussBottomY = eaveHeight - 0.32;
    const trussChordGeo = trackGeo(createBoxGeometryWorldUV(0.14, 0.16, trussSpan, 0.35));
    const trussKingGeo = trackGeo(createBoxGeometryWorldUV(0.14, roofInnerRimY + 0.35, 0.14, 0.35));
    const trussStrutLen = Math.hypot(trussSpan * 0.24, roofInnerRimY * 0.65);
    const trussStrutAng = Math.atan2(trussSpan * 0.24, roofInnerRimY * 0.65);
    const trussStrutGeo = trackGeo(createBoxGeometryWorldUV(0.11, trussStrutLen, 0.11, 0.35));
    const trussRafterLen = Math.hypot(trussSpan * 0.5, roofInnerRimY + 0.32);
    const trussRafterAng = Math.atan2(trussSpan * 0.5, roofInnerRimY + 0.32);
    const trussRafterGeo = trackGeo(createBoxGeometryWorldUV(0.14, 0.14, trussRafterLen, 0.35));

    const pendantRodGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 2.15, 6));
    const pendantShadeGeo = trackGeo(new THREE.ConeGeometry(0.28, 0.22, 10, 1, true));
    const pendantBulbGeo = trackGeo(new THREE.SphereGeometry(0.11, 8, 6));
    const fanCanopyGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.06, 0.14, 10));
    const fanRodGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 6));
    const fanHubGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.18, 0.12, 12));
    const fanHubCapGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.05, 0.05, 10));
    const fanArmGeo = trackGeo(createBoxGeometryWorldUV(0.055, 0.025, 0.26, 0.4));
    const fanBladeGeo = trackGeo(createBoxGeometryWorldUV(0.15, 0.024, 0.96, 0.4));

    // Per-wing cloned pendant lamp material & practical point lights (so switching one wing never affects another)
    const wingLampMat = new THREE.MeshStandardMaterial({
      name: `empress_${w.name}_pendant_bulb_mat`,
      color: new THREE.Color('#fff1cf'),
      emissive: new THREE.Color('#ffc466'),
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.06,
    });
    wingLampMaterials.push(wingLampMat);
    const wingPointLights: THREE.PointLight[] = [];
    const lightOffsets =
      w.outerLen >= 22 ? [-w.outerLen * 0.22, w.outerLen * 0.22] : [0];
    for (let li = 0; li < lightOffsets.length; li++) {
      const pl = new THREE.PointLight(0xffcf82, 14, 24, 1.5);
      pl.name = `${w.name}_pendant_light_${li}`;
      pl.position.set(lightOffsets[li], trussBottomY - 2.35, aisleCenterZ);
      wingGroup.add(pl);
      wingPointLights.push(pl);
    }

    const wingFanPivots: THREE.Group[] = [];
    const trussCount = Math.max(3, Math.round((w.outerLen - 2.4) / 3.9));
    for (let t = 0; t <= trussCount; t++) {
      const tx = -(w.outerLen - 2.6) * 0.5 + (t / trussCount) * (w.outerLen - 2.6);
      const trussGroup = new THREE.Group();
      trussGroup.name = `${w.name}_truss_${t}`;
      trussGroup.position.set(tx, trussBottomY, 0);

      const chord = makeMesh(trussChordGeo, materials.empressTrussSteel, `${w.name}_truss_chord_${t}`, false);
      const king = makeMesh(trussKingGeo, materials.empressTrussSteel, `${w.name}_truss_king_${t}`, false);
      king.position.y = (roofInnerRimY + 0.35) * 0.5;
      trussGroup.add(chord, king);

      for (const sSide of [-1, 1]) {
        const rafter = makeMesh(trussRafterGeo, materials.empressTrussSteel, `${w.name}_truss_rafter_${t}_${sSide}`, false);
        rafter.position.set(0, (roofInnerRimY + 0.32) * 0.5, sSide * trussSpan * 0.25);
        rafter.rotation.x = sSide * (Math.PI / 2 - trussRafterAng);
        const strut = makeMesh(trussStrutGeo, materials.empressTrussSteel, `${w.name}_truss_strut_${t}_${sSide}`, false);
        strut.position.set(0, roofInnerRimY * 0.38, sSide * trussSpan * 0.14);
        strut.rotation.x = sSide * trussStrutAng;
        trussGroup.add(rafter, strut);
      }

      if (t > 0 && t < trussCount) {
        const pRod = makeMesh(pendantRodGeo, materials.empressTrussSteel, `${w.name}_pendant_rod_${t}`, false);
        pRod.position.set(0, -1.08, aisleCenterZ);
        const pShade = makeMesh(pendantShadeGeo, materials.empressTrussSteel, `${w.name}_pendant_shade_${t}`, false);
        pShade.position.set(0, -2.14, aisleCenterZ);
        const pBulb = makeMesh(pendantBulbGeo, wingLampMat, `${w.name}_pendant_bulb_${t}`, false);
        pBulb.position.set(0, -2.22, aisleCenterZ);
        trussGroup.add(pRod, pShade, pBulb);

        if (t % 2 === 1) {
          const fCanopy = makeMesh(fanCanopyGeo, materials.empressTrussSteel, `${w.name}_fan_canopy_${t}`, false);
          fCanopy.position.set(0, -0.07, 0);
          const fRod = makeMesh(fanRodGeo, materials.empressTrussSteel, `${w.name}_fan_rod_${t}`, false);
          fRod.position.set(0, -0.68, 0);
          const fanHubPivot = new THREE.Group();
          fanHubPivot.name = `${w.name}_fan_hub_pivot_${t}`;
          fanHubPivot.position.set(0, -1.34, 0);
          fanHubPivot.rotation.y = t * 0.7;
          const hub = makeMesh(fanHubGeo, materials.empressTrussSteel, `${w.name}_fan_hub_${t}`, false);
          const hubCap = makeMesh(fanHubCapGeo, materials.agedBrass, `${w.name}_fan_cap_${t}`, false);
          hubCap.position.y = -0.085;
          fanHubPivot.add(hub, hubCap);
          for (let fb = 0; fb < 3; fb++) {
            const bladeArmGroup = new THREE.Group();
            bladeArmGroup.rotation.y = (fb * Math.PI * 2) / 3;
            const arm = makeMesh(fanArmGeo, materials.agedBrass, `${w.name}_fan_arm_${t}_${fb}`, false);
            arm.position.set(0, 0.01, 0.22);
            const blade = makeMesh(fanBladeGeo, materials.empressTrussSteel, `${w.name}_fan_blade_${t}_${fb}`, false);
            blade.position.set(0, 0.01, 0.72);
            blade.rotation.z = 0.12;
            bladeArmGroup.add(arm, blade);
            fanHubPivot.add(bladeArmGroup);
          }
          wingFanPivots.push(fanHubPivot);
          trussGroup.add(fCanopy, fRod, fanHubPivot);
        }
      }
      wingGroup.add(trussGroup);
    }

    // Column-mounted heritage electrical switch board (teak backboard + iron conduit + dual brass toggle levers)
    const switchColIdx = Math.max(0, Math.min(colBayCount, Math.floor(colBayCount / 2)));
    const switchColX = w.innerShiftX - w.innerLen * 0.5 + switchColIdx * colBayStep;
    const switchBoardZ = colLineZ + 0.34;
    const switchBoardY = 1.48;
    const wingLabel = w.name
      .split('_')
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');

    const conduit = makeMesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 3.1, 6)),
      materials.wroughtIron,
      `${w.name}_switch_conduit`,
      false,
    );
    conduit.position.set(switchColX, switchBoardY + 1.65, colLineZ + 0.31);
    const boardBack = makeMesh(
      trackGeo(createBoxGeometryWorldUV(0.62, 0.42, 0.06, 0.4)),
      materials.gothicTimberLouver,
      `${w.name}_switch_board_back`,
      false,
    );
    boardBack.position.set(switchColX, switchBoardY, switchBoardZ);
    wingGroup.add(conduit, boardBack);

    const makeWingToggleUnit = (localOffsetX: number, unitTag: 'lights' | 'fans') => {
      const unitGroup = new THREE.Group();
      unitGroup.name = `${w.name}_switch_unit_${unitTag}`;
      unitGroup.position.set(switchColX + localOffsetX, switchBoardY, switchBoardZ + 0.045);
      const plate = makeMesh(
        trackGeo(createBoxGeometryWorldUV(0.19, 0.27, 0.026, 0.4)),
        materials.agedBrass,
        `${w.name}_sw_plate_${unitTag}`,
        false,
      );
      const bezel = makeMesh(
        trackGeo(createBoxGeometryWorldUV(0.08, 0.14, 0.022, 0.4)),
        materials.wroughtIron,
        `${w.name}_sw_bezel_${unitTag}`,
        false,
      );
      bezel.position.z = 0.018;
      const leverPivot = new THREE.Group();
      leverPivot.name = `${w.name}_sw_lever_${unitTag}`;
      leverPivot.position.set(0, 0, 0.032);
      const leverArm = makeMesh(
        trackGeo(createBoxGeometryWorldUV(0.03, 0.025, 0.085, 0.4)),
        materials.agedBrass,
        `${w.name}_sw_arm_${unitTag}`,
        false,
      );
      leverArm.position.z = 0.04;
      leverPivot.add(leverArm);
      unitGroup.add(plate, bezel, leverPivot);
      wingGroup.add(unitGroup);
      return { unitGroup, leverPivot };
    };

    const lightSw = makeWingToggleUnit(-0.15, 'lights');
    const fanSw = makeWingToggleUnit(0.15, 'fans');

    let wingLightsOn = true;
    let wingFansOn = true;
    let wingFanSpeed = 5.4;
    let lastWingNight = 0.2;

    const syncWingLights = () => {
      if (wingLightsOn) {
        wingLampMat.emissiveIntensity = 0.45 + lastWingNight * 1.9;
        wingLampMat.color.set('#fff1cf');
        const plIntensity = 8 + lastWingNight * 24;
        for (const pl of wingPointLights) pl.intensity = plIntensity;
        lightSw.leverPivot.rotation.x = -0.55; // Lever UP = ON
      } else {
        wingLampMat.emissiveIntensity = 0;
        wingLampMat.color.set('#686259');
        for (const pl of wingPointLights) pl.intensity = 0;
        lightSw.leverPivot.rotation.x = 0.55; // Lever DOWN = OFF
      }
    };
    const syncWingFanLever = () => {
      fanSw.leverPivot.rotation.x = wingFansOn ? -0.55 : 0.55;
    };
    syncWingLights();
    syncWingFanLever();

    wingElectricals.push({
      wingName: w.name,
      wingLabel,
      lightsSwitch: {
        id: `empress_wlight_${w.name}`,
        label: `${wingLabel} Pendant Lamps`,
        switchGroup: lightSw.unitGroup,
        leverPivot: lightSw.leverPivot,
        lampMat: wingLampMat,
        pointLights: wingPointLights,
        worldAnchor: toWingWorldLocal(w, switchColX - 0.15, switchBoardY, switchBoardZ + 0.06),
        setPowerOn: (on: boolean) => {
          wingLightsOn = on;
          syncWingLights();
        },
        isPowerOn: () => wingLightsOn,
      },
      fansSwitch: {
        id: `empress_wfan_${w.name}`,
        label: `${wingLabel} Ceiling Fans`,
        switchGroup: fanSw.unitGroup,
        leverPivot: fanSw.leverPivot,
        fanPivots: wingFanPivots,
        worldAnchor: toWingWorldLocal(w, switchColX + 0.15, switchBoardY, switchBoardZ + 0.06),
        setPowerOn: (on: boolean) => {
          wingFansOn = on;
          syncWingFanLever();
        },
        isPowerOn: () => wingFansOn,
        getCurrentSpeed: () => wingFanSpeed,
      },
      update: (dt: number, nightFactor: number) => {
        const clampedNight = Math.max(0, Math.min(1, nightFactor));
        if (Math.abs(clampedNight - lastWingNight) > 0.001) {
          lastWingNight = clampedNight;
          syncWingLights();
        }
        const safeDt = Math.max(0, Math.min(0.1, dt));
        const targetSpeed = wingFansOn ? 5.4 : 0;
        const accel = wingFansOn ? 3.2 : 2.1;
        if (wingFanSpeed < targetSpeed) {
          wingFanSpeed = Math.min(targetSpeed, wingFanSpeed + accel * safeDt);
        } else if (wingFanSpeed > targetSpeed) {
          wingFanSpeed = Math.max(targetSpeed, wingFanSpeed - accel * safeDt);
        }
        if (wingFanSpeed > 0.001) {
          const step = wingFanSpeed * safeDt;
          for (const pivot of wingFanPivots) {
            pivot.rotation.y += step;
          }
        }
      },
    });

    // Continuous Raised Central Clerestory Skylight Ridge Monitor (`open underside admitting daylight to trusses`)
    const monitorLen = Math.max(4.0, w.outerLen - 4.2);
    const monitorBaseY = eaveHeight + roofPeakHeight - 0.52;
    const skylightSideGeo = trackGeo(createBoxGeometryWorldUV(monitorLen, 0.85, 0.14, 0.3));
    for (const mz of [-1, 1]) {
      const glassBand = makeMesh(skylightSideGeo, materials.empressSkylightGlass, `${w.name}_monitor_glass_${mz}`, false);
      glassBand.position.set(0, monitorBaseY + 0.44, mz * (monitorW * 0.5 - 0.08));
      wingGroup.add(glassBand);
    }
    const monitorRibCount = Math.max(3, Math.round(monitorLen / 3.2));
    const monitorRibGeo = trackGeo(createBoxGeometryWorldUV(0.12, 0.9, monitorW + 0.06, 0.35));
    for (let mr = 0; mr <= monitorRibCount; mr++) {
      const mrx = -monitorLen * 0.5 + (mr / monitorRibCount) * monitorLen;
      const rib = makeMesh(monitorRibGeo, materials.empressTrussSteel, `${w.name}_monitor_rib_${mr}`, false);
      rib.position.set(mrx, monitorBaseY + 0.44, 0);
      wingGroup.add(rib);
    }
    const monitorCapGeo = trackGeo(createPitchedWingRoofGeometry(monitorLen + 0.3, monitorW + 0.48, 0.58));
    const monitorCap = makeMesh(monitorCapGeo, materials.empressCorrugatedZinc, `${w.name}_skylight_monitor`, false);
    monitorCap.position.set(0, monitorBaseY + 0.88, 0);
    wingGroup.add(monitorCap);
  };

  for (const seg of wingSegments) {
    assembleWing(seg);
  }

  // 5. Four Corner Pavilions (`nw, ne, se, sw`) — Tripartite Pointed Windows, 10-Arch Machicolation Frieze, Dormers & Black Iron Roof Cresting
  const cornerPositions: Array<[number, number, string]> = [
    [-outerHalfW + 4.35, outerHalfD - 4.35, 'nw'],
    [outerHalfW - 4.35, outerHalfD - 4.35, 'ne'],
    [outerHalfW - 4.35, -outerHalfD + 4.35, 'se'],
    [-outerHalfW + 4.35, -outerHalfD + 4.35, 'sw'],
  ];
  const pavW = 10.2;
  const pavWallH = 9.25;
  const pavFriezeH = 1.68;
  const pavCorniceTopY = 11.42;
  const pavHipH = 3.65;
  const pavCrestTopW = 3.55;

  const pavWallOpts = {
    sillY: 1.48,
    sideWidth: 1.38,
    centerWidth: 1.84,
    sideOffset: 2.24,
    sideSpringY: 3.55,
    sideApexY: 5.65,
    centerSpringY: 4.05,
    centerApexY: 6.85,
    uvScale: 0.24,
  };
  const pavWallGeo = trackGeo(createTripartiteGothicWallGeometry(pavW, pavWallH, wallAshlarThick, pavWallOpts));
  const pavRubbleGeo = trackGeo(
    createTripartiteGothicWallGeometry(pavW - wallAshlarThick * 2, pavWallH, wallRubbleThick, pavWallOpts),
  );
  const pavPlasterGeo = trackGeo(
    createTripartiteGothicWallGeometry(
      pavW - (wallAshlarThick + wallRubbleThick) * 2,
      pavWallH,
      wallPlasterThick,
      { ...pavWallOpts, uvScale: 0.26 },
    ),
  );
  const pavDadoWallGeo = trackGeo(createBoxGeometryWorldUV(pavW + 0.14, 1.48, 0.08, 0.24));
  const pavDadoPierGeo = trackGeo(createBoxGeometryWorldUV(0.5, 1.48, 0.46, 0.24));
  const pavInteriorFloorGeo = trackGeo(createBoxGeometryWorldUV(pavW - 0.85, 0.16, pavW - 0.85, 0.26));
  const pavInteriorCeilingGeo = trackGeo(createBoxGeometryWorldUV(pavW - 0.85, 0.22, pavW - 0.85, 0.26));
  const pavGrilleBarGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 5.2, 6));
  const pavGrilleHBarGeo = trackGeo(createBoxGeometryWorldUV(1.8, 0.05, 0.05, 0.35));
  const pavPedCapGeo = trackGeo(
    createMouldedSteppedSlabGeometry(
      [
        { w: 0.54, h: 0.08, d: 0.44 },
        { w: 0.46, h: 0.08, d: 0.38 },
      ],
      0.24,
    ),
  );
  const pavColBaseGeo = trackGeo(createAtticColumnBaseGeometry(0.145, 0.2, 14, 0.24));
  const pavColShaftGeo = trackGeo(createEntasisColumnShaftGeometry(0.145, 0.12, 1.84, 14, 0.24));
  const pavColCorCapGeo = trackGeo(createCorinthianCapitalGeometry(0.121, 0.172, 0.4, 0.24));
  const pavColCapGeo = trackGeo(
    createMouldedSteppedSlabGeometry(
      [
        { w: 0.42, h: 0.07, d: 0.42 },
        { w: 0.48, h: 0.07, d: 0.46 },
        { w: 0.52, h: 0.09, d: 0.5 },
      ],
      0.24,
    ),
  );

  const pavCenterHoodDx = 1.18;
  const pavCenterHoodStartY = 4.12;
  const pavCenterHoodApexY = 7.12;
  const pavCenterHoodLen = Math.hypot(pavCenterHoodDx, pavCenterHoodApexY - pavCenterHoodStartY);
  const pavCenterHoodAng = Math.atan2(pavCenterHoodDx, pavCenterHoodApexY - pavCenterHoodStartY);
  const pavHoodCenterGeo = trackGeo(createBoxGeometryWorldUV(0.28, pavCenterHoodLen, 0.3, 0.24));

  const pavSideHoodDx = 0.88;
  const pavSideHoodStartY = 3.98;
  const pavSideHoodApexY = 5.95;
  const pavSideHoodLen = Math.hypot(pavSideHoodDx, pavSideHoodApexY - pavSideHoodStartY);
  const pavSideHoodAng = Math.atan2(pavSideHoodDx, pavSideHoodApexY - pavSideHoodStartY);
  const pavHoodSideGeo = trackGeo(createBoxGeometryWorldUV(0.24, pavSideHoodLen, 0.28, 0.24));
  const pavKeystoneGeo = trackGeo(createBoxGeometryWorldUV(0.34, 0.48, 0.3, 0.24));

  const pavBeltGeo = trackGeo(createBoxGeometryWorldUV(pavW + 0.36, 0.32, pavW + 0.36, 0.24));
  const pavFriezeBackGeo = trackGeo(createBoxGeometryWorldUV(pavW - 0.12, pavFriezeH + 0.08, pavW - 0.12, 0.24));
  const pavCornerPierGeo = trackGeo(createBoxGeometryWorldUV(0.76, pavFriezeH + 0.08, 0.76, 0.24));
  const pavMachicolationGeo = trackGeo(
    createMachicolatedFriezeGeometry(pavW - 0.96, 10, pavFriezeH, 0.42, 0.24, {
      corbelWidth: 0.3,
      archBandHeight: 0.48,
    }),
  );
  const pavEaveCorniceGeo = trackGeo(createBoxGeometryWorldUV(pavW + 0.65, 0.44, pavW + 0.65, 0.24));
  const pavHipRoofGeo = trackGeo(createTruncatedHippedRoofGeometry(pavW + 0.55, pavCrestTopW + 0.12, pavHipH, 0.3));
  const pavDormerBoxGeo = trackGeo(createBoxGeometryWorldUV(2.05, 1.45, 2.12, 0.24));
  const pavDormerGableGeo = trackGeo(createPedimentGableGeometry(2.05, 1.32, 0.28));
  const pavDormerRoofGeo = trackGeo(createPitchedWingRoofGeometry(2.58, 2.48, 1.44));
  const pavDormerLouverGeo = trackGeo(createBoxGeometryWorldUV(1.24, 1.28, 0.18, 0.32));
  const pavCrestRailGeo = trackGeo(createBoxGeometryWorldUV(pavCrestTopW, 0.065, 0.065, 0.35));
  const pavCrestPicketGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.98, 6));
  const pavCrestFinialGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.045, 1.32, 6));
  const pavCrestRingGeo = trackGeo(new THREE.TorusGeometry(0.14, 0.024, 6, 10));

  for (const [tx, tz, label] of cornerPositions) {
    const turret = new THREE.Group();
    turret.name = `empress_corner_turret_${label}`;
    turret.position.set(tx, wingBaseY, tz);

    const fBack = makeMesh(pavFriezeBackGeo, materials.gizriSandstone, `turret_frieze_back_${label}`, false);
    fBack.position.y = pavWallH + pavFriezeH * 0.5;
    turret.add(fBack);

    const cornerOff = pavW * 0.5 - 0.1;
    for (const cx of [-cornerOff, cornerOff]) {
      for (const cz of [-cornerOff, cornerOff]) {
        const cPier = makeMesh(pavCornerPierGeo, materials.empressCarvedStone, `turret_frieze_corner_${label}_${cx}_${cz}`, false);
        cPier.position.set(cx, pavWallH + pavFriezeH * 0.5, cz);
        turret.add(cPier);
      }
    }

    const pBelt = makeMesh(pavBeltGeo, materials.empressCarvedStone, `turret_belt_${label}`, false);
    pBelt.position.y = pavWallH - 0.06;
    const pCornice = makeMesh(pavEaveCorniceGeo, materials.empressCarvedStone, `turret_eave_${label}`);
    pCornice.position.y = pavCorniceTopY - 0.22;
    const pRoof = makeMesh(pavHipRoofGeo, materials.empressCorrugatedZinc, `turret_roof_${label}`);
    pRoof.position.y = pavCorniceTopY;
    const pIntFloor = makeMesh(pavInteriorFloorGeo, materials.empressVeinedMarble, `turret_interior_floor_${label}`, false);
    pIntFloor.position.y = 0.08;
    const pIntCeil = makeMesh(pavInteriorCeilingGeo, materials.empressInteriorPlaster, `turret_interior_ceiling_${label}`, false);
    pIntCeil.position.y = pavWallH - 0.18;
    turret.add(pBelt, pCornice, pRoof, pIntFloor, pIntCeil);

    const pavWindowSpecs = [
      { tag: 'l', cx: -2.24, w: 1.38, h: 3.68, label: 'Left Window' },
      { tag: 'c', cx: 0, w: 1.84, h: 4.28, label: 'Center Window' },
      { tag: 'r', cx: 2.24, w: 1.38, h: 3.68, label: 'Right Window' },
    ];
    const cornerLabel = label.toUpperCase();

    for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
      const faceG = new THREE.Group();
      const faceRotY = (sideIdx * Math.PI) / 2;
      faceG.rotation.y = faceRotY;
      const faceZ = pavW * 0.5 - wallThick * 0.5;
      const trimZ = pavW * 0.5 + 0.14;
      const pavAshlarZ = faceZ + (wallThick * 0.5 - wallAshlarThick * 0.5);
      const pavRubbleZ = faceZ + (wallPlasterThick - wallAshlarThick) * 0.5;
      const pavPlasterZ = faceZ - (wallThick * 0.5 - wallPlasterThick * 0.5);

      const tWall = makeMesh(pavWallGeo, materials.gizriSandstone, `turret_wall_${label}_${sideIdx}`);
      tWall.position.set(0, 0, pavAshlarZ);
      const tRubble = makeMesh(pavRubbleGeo, materials.empressRubbleMasonry, `turret_rubble_backing_${label}_${sideIdx}`, false);
      tRubble.position.set(0, 0, pavRubbleZ);
      const tPlaster = makeMesh(
        pavPlasterGeo,
        materials.empressInteriorPlaster,
        `turret_interior_plaster_${label}_${sideIdx}`,
        false,
      );
      tPlaster.position.set(0, 0, pavPlasterZ);
      const tDado = makeMesh(pavDadoWallGeo, materials.empressCementDado, `turret_dado_${label}_${sideIdx}`, false);
      tDado.position.set(0, 0.74, pavW * 0.5 + 0.04);
      faceG.add(tWall, tRubble, tPlaster, tDado);

      // Articulated crimson half-louvered double casement windows in all 3 tripartite pointed openings
      const winHingeZ = faceZ - 0.12;
      pavWindowSpecs.forEach((ws, wi) => {
        const pLeafW = ws.w * 0.49;
        const pLeafD = 0.075;
        const defaultOpen = (sideIdx + wi) % 3 === 1;
        const leaves: EmpressOpeningRig['leaves'] = [];
        for (const sx of [-1, 1] as const) {
          const leafDir = (-sx) as 1 | -1;
          const pivot = new THREE.Group();
          pivot.name = `turret_win_pivot_${label}_${sideIdx}_${ws.tag}_${sx < 0 ? 'l' : 'r'}`;
          pivot.position.set(ws.cx + sx * pLeafW, 1.48, winHingeZ);
          const body = makeMesh(
            getPanelWindowLeafGeometry(pLeafW, ws.h, pLeafD, leafDir, 'half_louver'),
            materials.empressPavilionCrimson,
            `turret_win_leaf_${label}_${sideIdx}_${ws.tag}_${sx}`,
            false,
          );
          const hw = makeMesh(
            getPanelWindowHardwareGeometry(pLeafW, ws.h, pLeafD, leafDir, sx < 0),
            materials.agedBrass,
            `turret_win_hw_${label}_${sideIdx}_${ws.tag}_${sx}`,
            false,
          );
          pivot.add(body, hw);
          const openAngleRad = -sx * 1.42;
          pivot.rotation.y = defaultOpen ? openAngleRad : 0;
          faceG.add(pivot);
          leaves.push({ pivot, closedAngleRad: 0, openAngleRad });
        }

        const vFace = new THREE.Vector3(ws.cx, 2.35, winHingeZ).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          faceRotY,
        );
        const vWorld = new THREE.Vector3(
          tx + vFace.x,
          wingBaseY + vFace.y,
          tz + vFace.z,
        ).applyAxisAngle(new THREE.Vector3(0, 1, 0), frame.yawRadians);

        pavilionWindows.push({
          id: `empress_pwin_${label}_${sideIdx}_${ws.tag}`,
          label: `${cornerLabel} Pavilion ${ws.label}`,
          kind: 'window',
          defaultOpen,
          radiusMeters: 3.4,
          leaves,
          worldAnchor: {
            x: frame.centerX + vWorld.x,
            y: vWorld.y,
            z: frame.centerZ + vWorld.z,
          },
        });
      });

      // Slim wrought-iron security bars inside central tripartite bay
      for (const gx of [-0.55, 0, 0.55]) {
        const gBar = makeMesh(pavGrilleBarGeo, materials.wroughtIron, `turret_grille_v_${label}_${sideIdx}`, false);
        gBar.position.set(gx, 4.1, faceZ + 0.02);
        faceG.add(gBar);
      }
      for (const gy of [2.65, 3.85, 5.05]) {
        const hBar = makeMesh(pavGrilleHBarGeo, materials.wroughtIron, `turret_grille_h_${label}_${sideIdx}`, false);
        hBar.position.set(0, gy, faceZ + 0.02);
        faceG.add(hBar);
      }

      // Engaged carved stone columns + stepped dado pedestals + Corinthian acanthus capitals
      for (const cx of [-3.12, -1.22, 1.22, 3.12]) {
        const dPier = makeMesh(pavDadoPierGeo, materials.empressCementDado, `turret_dado_pier_${label}_${sideIdx}`, false);
        dPier.position.set(cx, 0.74, trimZ + 0.04);
        const dCap = makeMesh(pavPedCapGeo, materials.empressCarvedStone, `turret_pedcap_${label}_${sideIdx}`, false);
        dCap.position.set(cx, 1.42, trimZ + 0.06);
        const colBase = makeMesh(pavColBaseGeo, materials.empressCarvedStone, `turret_colbase_${label}_${sideIdx}`, false);
        colBase.position.set(cx, 1.57, trimZ + 0.08);
        const col = makeMesh(pavColShaftGeo, materials.empressCarvedStone, `turret_col_${label}_${sideIdx}`, false);
        col.position.set(cx, 1.76, trimZ + 0.08);
        const corCap = makeMesh(pavColCorCapGeo, materials.empressCarvedStone, `turret_corcap_${label}_${sideIdx}`, false);
        corCap.position.set(cx, 3.59, trimZ + 0.08);
        const cap = makeMesh(pavColCapGeo, materials.empressCarvedStone, `turret_cap_${label}_${sideIdx}`, false);
        cap.position.set(cx, 3.97, trimZ + 0.06);
        faceG.add(dPier, dCap, colBase, col, corCap, cap);
      }
      for (const sSide of [-1, 1]) {
        const ch = makeMesh(pavHoodCenterGeo, materials.empressCarvedStone, `turret_hood_c_${label}_${sideIdx}`, false);
        ch.position.set(sSide * (pavCenterHoodDx * 0.5), (pavCenterHoodStartY + pavCenterHoodApexY) * 0.5, trimZ + 0.08);
        ch.rotation.z = sSide * pavCenterHoodAng;
        faceG.add(ch);
      }
      const cKey = makeMesh(pavKeystoneGeo, materials.empressCarvedStone, `turret_key_c_${label}_${sideIdx}`, false);
      cKey.position.set(0, pavCenterHoodApexY + 0.02, trimZ + 0.09);
      faceG.add(cKey);

      for (const sideCenter of [-2.24, 2.24]) {
        for (const sSide of [-1, 1]) {
          const sh = makeMesh(pavHoodSideGeo, materials.empressCarvedStone, `turret_hood_s_${label}_${sideIdx}`, false);
          sh.position.set(
            sideCenter + sSide * (pavSideHoodDx * 0.5),
            (pavSideHoodStartY + pavSideHoodApexY) * 0.5,
            trimZ + 0.08,
          );
          sh.rotation.z = sSide * pavSideHoodAng;
          faceG.add(sh);
        }
        const sKey = makeMesh(pavKeystoneGeo, materials.empressCarvedStone, `turret_key_s_${label}_${sideIdx}`, false);
        sKey.position.set(sideCenter, pavSideHoodApexY + 0.02, trimZ + 0.09);
        faceG.add(sKey);
      }

      // 10-Arch Machicolated Corbel Frieze per pavilion face
      const mach = makeMesh(pavMachicolationGeo, materials.empressCarvedStone, `turret_mach_${label}_${sideIdx}`, false);
      mach.position.set(0, pavWallH + pavFriezeH * 0.5 - 0.02, trimZ + 0.12);
      faceG.add(mach);

      // Proud Gabled Dormer Vent projecting cleanly near lower hipped roof eaves (`Photos 9 & 15`)
      const dBox = makeMesh(pavDormerBoxGeo, materials.empressCarvedStone, `turret_dormer_${label}_${sideIdx}`, false);
      dBox.position.set(0, pavCorniceTopY + 1.32, 3.26);
      const dGable = makeMesh(pavDormerGableGeo, materials.empressCarvedStone, `turret_dormer_gable_${label}_${sideIdx}`, false);
      dGable.position.set(0, pavCorniceTopY + 2.04, 4.18);
      const dRoof = makeMesh(pavDormerRoofGeo, materials.empressCorrugatedZinc, `turret_dormer_roof_${label}_${sideIdx}`, false);
      dRoof.rotation.y = Math.PI / 2;
      dRoof.position.set(0, pavCorniceTopY + 2.02, 3.22);
      const dLouver = makeMesh(pavDormerLouverGeo, materials.gothicTimberLouver, `turret_dormer_louver_${label}_${sideIdx}`, false);
      dLouver.position.set(0, pavCorniceTopY + 1.82, 4.28);
      faceG.add(dBox, dGable, dRoof, dLouver);

      // Ornate Rectangular Wrought-Iron Roof Cresting Fence along truncated flat hip summit
      const crestBaseY = pavCorniceTopY + pavHipH;
      const cZ = pavCrestTopW * 0.5;
      const topRail = makeMesh(pavCrestRailGeo, materials.wroughtIron, `turret_crest_top_${label}_${sideIdx}`, false);
      topRail.position.set(0, crestBaseY + 0.98, cZ);
      const botRail = makeMesh(pavCrestRailGeo, materials.wroughtIron, `turret_crest_bot_${label}_${sideIdx}`, false);
      botRail.position.set(0, crestBaseY + 0.14, cZ);
      faceG.add(topRail, botRail);

      for (let p = 0; p <= 8; p++) {
        const px = -cZ + (p / 8) * pavCrestTopW;
        const isFinial = p === 0 || p === 4 || p === 8;
        const pk = makeMesh(
          isFinial ? pavCrestFinialGeo : pavCrestPicketGeo,
          materials.wroughtIron,
          `turret_crest_pk_${label}_${sideIdx}_${p}`,
          false,
        );
        pk.position.set(px, crestBaseY + (isFinial ? 0.66 : 0.49), cZ);
        faceG.add(pk);
        if (p < 8 && p % 2 === 1) {
          const ring = makeMesh(pavCrestRingGeo, materials.wroughtIron, `turret_crest_ring_${label}_${sideIdx}_${p}`, false);
          ring.position.set(px + pavCrestTopW / 16, crestBaseY + 1.08, cZ);
          faceG.add(ring);
        }
      }

      turret.add(faceG);
    }

    localGroup.add(turret);
  }

  // 6. Front Ceremonial Sandstone Steps facing Shahrah-e-Liaquat & Survey Datum (0, 0)
  const porticoZ = frontSign * (outerHalfD + 1.0);
  for (let stepIdx = 0; stepIdx < 3; stepIdx++) {
    const stepW = 13.2 - stepIdx * 0.9;
    const stepD = 2.4 - stepIdx * 0.65;
    const stepGeo = trackGeo(createBoxGeometryWorldUV(stepW, 0.14, stepD, 0.25));
    const stepMesh = makeMesh(stepGeo, materials.darkGranitePlinth, `empress_front_step_${stepIdx}`, false);
    stepMesh.position.set(0, 0.07 + stepIdx * 0.12, porticoZ + frontSign * (stepD * 0.5 + 0.1));
    localGroup.add(stepMesh);
  }

  // 7. THE 43.4-METER EMPRESS MARKET CLOCK TOWER (4-Stage Square Indo-Gothic Tower & Walk-Through Porte-Cochère)
  const frontWingOuterZ = frontSign * outerHalfD;
  const courtyardEdgeZ = frontSign > 0 ? innerMaxZ : innerMinZ;
  const towerZ = frontSign * (outerHalfD - 4.15);
  const tower = new THREE.Group();
  tower.name = 'empress_market_43m_clock_tower';
  tower.position.set(0, 0.36, towerZ);
  if (frontSign < 0) {
    tower.rotation.y = Math.PI;
  }
  localGroup.add(tower);

  // Stage 1: Porte-Cochère Base + Battered Sloped Buttresses + Grey Cement Dado (`0 .. 12.1m`)
  const stage1W = 9.3;
  const stage1D = 9.6;
  const stage1H = 12.1;
  const porchArchWallGeo = trackGeo(
    createPointedArchArcadeWallGeometry(stage1W, stage1H, 1.35, 1, {
      archWidthRatio: 0.54,
      archSpringY: 4.35,
      archApexY: 8.35,
      uvScale: 0.24,
    }),
  );
  const porchFront = makeMesh(porchArchWallGeo, materials.gizriSandstone, 'clock_tower_portico_front');
  porchFront.position.set(0, 0, stage1D * 0.5 - 0.675);
  tower.add(porchFront);

  const porchBack = makeMesh(porchArchWallGeo, materials.gizriSandstone, 'clock_tower_portico_back');
  porchBack.position.set(0, 0, -stage1D * 0.5 + 0.675);
  tower.add(porchBack);

  // Solid side walls of Stage 1 flanking the carriageway passage (with lower grey cement dado band)
  const porchSideSolidGeo = trackGeo(createBoxGeometryWorldUV(1.35, stage1H, stage1D - 1.35, 0.24));
  const porchSideDadoGeo = trackGeo(createBoxGeometryWorldUV(1.42, 1.55, stage1D - 1.3, 0.24));
  for (const sx of [-1, 1]) {
    const sideWall = makeMesh(porchSideSolidGeo, materials.gizriSandstone, `clock_tower_portico_side_${sx}`);
    sideWall.position.set(sx * (stage1W * 0.5 - 0.675), stage1H * 0.5, 0);
    const sideDado = makeMesh(porchSideDadoGeo, materials.empressCementDado, `clock_tower_portico_dado_${sx}`, false);
    sideDado.position.set(sx * (stage1W * 0.5 - 0.675), 0.775, 0);
    tower.add(sideWall, sideDado);
  }

  // Front & courtyard lower cement dado piers flanking the archway
  const frontPierDadoGeo = trackGeo(createBoxGeometryWorldUV(2.25, 1.55, 1.44, 0.24));
  for (const zSide of [-1, 1]) {
    for (const xSide of [-1, 1]) {
      const dadoPier = makeMesh(
        frontPierDadoGeo,
        materials.empressCementDado,
        `portico_pier_dado_${zSide}_${xSide}`,
        false,
      );
      dadoPier.position.set(xSide * (stage1W * 0.5 - 1.08), 0.775, zSide * (stage1D * 0.5 - 0.68));
      tower.add(dadoPier);
    }
  }

  // Stepped carved sandstone hood-mouldings & keystone over Front & Courtyard Porte-Cochère arches
  const hoodLegGeo = trackGeo(createBoxGeometryWorldUV(0.32, 4.45, 0.26, 0.24));
  const hoodSlopeGeo = trackGeo(createBoxGeometryWorldUV(0.32, 3.25, 0.26, 0.24));
  const keystoneGeo = trackGeo(createBoxGeometryWorldUV(0.54, 0.72, 0.28, 0.24));
  for (const zSide of [-1, 1]) {
    const faceZ = zSide * (stage1D * 0.5 + 0.06);
    for (const xSide of [-1, 1]) {
      const leg = makeMesh(hoodLegGeo, materials.empressCarvedStone, `portico_hood_leg_${zSide}_${xSide}`, false);
      leg.position.set(xSide * 2.66, 2.25, faceZ);
      const slope = makeMesh(hoodSlopeGeo, materials.empressCarvedStone, `portico_hood_slope_${zSide}_${xSide}`, false);
      slope.position.set(xSide * 1.42, 6.45, faceZ);
      slope.rotation.z = xSide * 0.72;
      tower.add(leg, slope);
    }
    const pk = makeMesh(keystoneGeo, materials.empressCarvedStone, `portico_keystone_${zSide}`, false);
    pk.position.set(0, 8.45, faceZ + zSide * 0.04);
    tower.add(pk);
  }

  // Hinged full-archway Victorian wrought-iron double gates (`front` & `courtyard`) anchored on inner stone jambs
  const gateLeafW = 2.44;
  const gateLeafH = 4.24;
  const gateStileGeo = trackGeo(createBoxGeometryWorldUV(0.085, gateLeafH, 0.085, 0.35));
  const gateRailGeo = trackGeo(createBoxGeometryWorldUV(gateLeafW, 0.085, 0.075, 0.35));
  const gateKickGeo = trackGeo(createBoxGeometryWorldUV(gateLeafW - 0.14, 0.74, 0.045, 0.35));
  const gateBarVGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, gateLeafH - 0.18, 6));
  const gateSpearGeo = trackGeo(new THREE.ConeGeometry(0.042, 0.16, 6));
  const gateHingeBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.18, 8));
  const gateHandleGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 8));
  const gateLatchPlateGeo = trackGeo(createBoxGeometryWorldUV(0.11, 0.36, 0.03, 0.35));
  const gateBarHGeo = trackGeo(createBoxGeometryWorldUV(stage1W * 0.54, 0.14, 0.14, 0.35));
  const gateBraceLen = Math.hypot(gateLeafW - 0.16, 2.38);
  const gateBraceGeo = trackGeo(createBoxGeometryWorldUV(gateBraceLen, 0.055, 0.045, 0.35));

  const buildPorticoGateLeaves = (
    zSide: -1 | 1,
    tag: 'front' | 'courtyard',
  ): EmpressHingedGateRig['leaves'] => {
    const gateZ = zSide * (stage1D * 0.5 - 0.55);
    // Horizontal iron transom rail seated strictly at arch springY (`4.35m`) so it never clips outside arch stones
    const transomBar = makeMesh(gateBarHGeo, materials.wroughtIron, `portico_gate_transom_${zSide}`, false);
    transomBar.position.set(0, 4.35, gateZ);
    tower.add(transomBar);
    const halfArch = (stage1W * 0.54) * 0.5;
    for (let bx = -2.0; bx <= 2.01; bx += 0.4) {
      const normX = Math.min(0.95, Math.abs(bx) / halfArch);
      const t = 1.5 - Math.sqrt(Math.max(0.04, 2.25 - 2.0 * normX));
      const omt = 1 - t;
      const archCurveY = omt * omt * 8.35 + 2 * omt * t * (8.35 * 0.92) + t * t * 4.35;
      const barTopY = archCurveY - 0.16;
      const barH = Math.max(0.32, barTopY - 4.35);
      const spikeGeo = trackGeo(createBoxGeometryWorldUV(0.055, barH, 0.06, 0.35));
      const spike = makeMesh(spikeGeo, materials.wroughtIron, `portico_gate_grille_${zSide}`, false);
      spike.position.set(bx, 4.35 + barH * 0.5, gateZ);
      tower.add(spike);
    }

    const leaves: EmpressHingedGateRig['leaves'] = [];
    for (const xSide of [-1, 1] as const) {
      const leafDir = -xSide; // Left leaf (-1) extends +X toward 0; right leaf (+1) extends -X toward 0
      const pivot = new THREE.Group();
      pivot.name = `portico_gate_pivot_${tag}_${xSide < 0 ? 'l' : 'r'}`;
      pivot.position.set(xSide * 2.46, 0.06, gateZ - zSide * 0.14);

      const hingeStile = makeMesh(gateStileGeo, materials.wroughtIron, `pg_hst_${tag}_${xSide}`, castShadows);
      hingeStile.position.set(0, gateLeafH * 0.5, 0);
      const meetStile = makeMesh(gateStileGeo, materials.wroughtIron, `pg_mst_${tag}_${xSide}`, castShadows);
      meetStile.position.set(leafDir * (gateLeafW - 0.042), gateLeafH * 0.5, 0);
      pivot.add(hingeStile, meetStile);

      for (const ry of [0.1, 0.84, 2.18, 3.45, gateLeafH - 0.045]) {
        const rail = makeMesh(gateRailGeo, materials.wroughtIron, `pg_rail_${tag}_${xSide}`, false);
        rail.position.set(leafDir * gateLeafW * 0.5, ry, 0);
        pivot.add(rail);
      }

      const kickPlate = makeMesh(gateKickGeo, materials.wroughtIron, `pg_kick_${tag}_${xSide}`, castShadows);
      kickPlate.position.set(leafDir * gateLeafW * 0.5, 0.47, 0);
      pivot.add(kickPlate);

      const brace = makeMesh(gateBraceGeo, materials.wroughtIron, `pg_brace_${tag}_${xSide}`, false);
      brace.position.set(leafDir * gateLeafW * 0.5, 2.02, 0);
      brace.rotation.z = leafDir * Math.atan2(2.38, gateLeafW - 0.16);
      pivot.add(brace);

      for (let bi = 1; bi <= 9; bi++) {
        const lx = leafDir * ((bi / 10) * gateLeafW);
        const bar = makeMesh(gateBarVGeo, materials.wroughtIron, `pg_bar_${tag}_${xSide}_${bi}`, false);
        bar.position.set(lx, gateLeafH * 0.5, 0);
        const spear = makeMesh(gateSpearGeo, materials.agedBrass, `pg_spear_${tag}_${xSide}_${bi}`, false);
        spear.position.set(lx, 3.56, 0);
        pivot.add(bar, spear);
      }

      for (const hy of [0.62, 2.18, 3.72]) {
        const barrel = makeMesh(gateHingeBarrelGeo, materials.agedBrass, `pg_hinge_${tag}_${xSide}`, false);
        barrel.position.set(-leafDir * 0.02, hy, 0);
        pivot.add(barrel);
      }

      const plate = makeMesh(gateLatchPlateGeo, materials.agedBrass, `pg_latch_${tag}_${xSide}`, false);
      plate.position.set(leafDir * (gateLeafW - 0.14), 1.32, zSide * 0.05);
      const handle = makeMesh(gateHandleGeo, materials.agedBrass, `pg_handle_${tag}_${xSide}`, false);
      handle.position.set(leafDir * (gateLeafW - 0.14), 1.32, zSide * 0.095);
      pivot.add(plate, handle);

      // Guaranteed inward swing into the vaulted porte-cochère tunnel (`-zSide` direction)
      const openAngleRad = -xSide * zSide * 1.48;
      pivot.rotation.y = openAngleRad;
      tower.add(pivot);
      leaves.push({
        pivot,
        closedAngleRad: 0,
        openAngleRad,
      });
    }
    return leaves;
  };

  const frontGateLocalLeaves = buildPorticoGateLeaves(1, 'front');
  const courtyardGateLocalLeaves = buildPorticoGateLeaves(-1, 'courtyard');

  // Battered Sloped Corner Buttresses (`2` bold stepped battered sandstone shoulders remaining cleanly proud of Stage 1 wall)
  const lowerButtressGeo = trackGeo(createBatteredButtressGeometry(2.75, 2.28, 2.75, 2.28, 5.65, 1, 1, 0.24));
  const upperButtressGeo = trackGeo(createBatteredButtressGeometry(2.18, 1.72, 2.18, 1.72, 5.85, 1, 1, 0.24));
  const buttressDadoGeo = trackGeo(createBatteredButtressGeometry(2.81, 2.66, 2.81, 2.66, 1.55, 1, 1, 0.24));
  const buttressCapGeo = trackGeo(createBatteredButtressGeometry(1.76, 1.15, 1.76, 1.15, 0.52, 1, 1, 0.24));
  for (const [cx, cz, sx, sz] of [
    [-stage1W * 0.5 + 0.3, stage1D * 0.5 - 0.3, -1, 1],
    [stage1W * 0.5 - 0.3, stage1D * 0.5 - 0.3, 1, 1],
    [-stage1W * 0.5 + 0.3, -stage1D * 0.5 + 0.3, -1, -1],
    [stage1W * 0.5 - 0.3, -stage1D * 0.5 + 0.3, 1, -1],
  ]) {
    const bGroup = new THREE.Group();
    bGroup.position.set(cx, 0, cz);
    if (sx < 0 && sz > 0) bGroup.rotation.y = -Math.PI / 2;
    else if (sx < 0 && sz < 0) bGroup.rotation.y = Math.PI;
    else if (sx > 0 && sz < 0) bGroup.rotation.y = Math.PI / 2;

    const bLower = makeMesh(lowerButtressGeo, materials.empressCarvedStone, 'tower_buttress_lower');
    const bDado = makeMesh(buttressDadoGeo, materials.empressCementDado, 'tower_buttress_dado', false);
    const bUpper = makeMesh(upperButtressGeo, materials.empressCarvedStone, 'tower_buttress_upper');
    bUpper.position.y = 5.65;
    const bCap = makeMesh(buttressCapGeo, materials.empressCarvedStone, 'tower_buttress_cap', false);
    bCap.position.y = 11.5;
    bGroup.add(bLower, bDado, bUpper, bCap);
    tower.add(bGroup);
  }

  // Open Porte-Cochère flagstone walkway + vaulted stone ceiling + transverse stone ribs + switchable brass lantern
  const porchFloorGeo = trackGeo(createBoxGeometryWorldUV(stage1W - 0.6, 0.16, stage1D + 1.0, 0.26));
  const porchFloor = makeMesh(porchFloorGeo, materials.courtyardFlagstone, 'clock_tower_walkthrough_floor', false);
  porchFloor.position.set(0, 0.06, 0);
  tower.add(porchFloor);

  const porchVaultGeo = trackGeo(createBoxGeometryWorldUV(stage1W - 1.4, 0.85, stage1D - 1.2, 0.24));
  const porchVault = makeMesh(porchVaultGeo, materials.archInteriorShadow, 'clock_tower_portico_vault', false);
  porchVault.position.y = 10.6;
  tower.add(porchVault);

  const ribDiagLen = Math.hypot(stage1W - 2.4, stage1D - 2.4);
  const vaultRibGeo = trackGeo(createBoxGeometryWorldUV(ribDiagLen, 0.36, 0.38, 0.24));
  for (const ang of [Math.PI / 4, -Math.PI / 4]) {
    const vRib = makeMesh(vaultRibGeo, materials.empressCarvedStone, `portico_vault_rib_${ang > 0 ? 'a' : 'b'}`, false);
    vRib.position.y = 10.12;
    vRib.rotation.y = ang;
    tower.add(vRib);
  }
  const lanternChainGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 6));
  const lanternGlobeGeo = trackGeo(new THREE.SphereGeometry(0.32, 12, 10));
  const lanternCageGeo = trackGeo(new THREE.TorusGeometry(0.34, 0.025, 6, 12));
  const porticoLanternMat = new THREE.MeshStandardMaterial({
    name: 'empress_portico_lantern_globe_mat',
    color: new THREE.Color('#fff2d6'),
    emissive: new THREE.Color('#ffc974'),
    emissiveIntensity: 0.72,
    roughness: 0.24,
    metalness: 0.08,
  });
  const vaultLantern = new THREE.Group();
  vaultLantern.name = 'clock_tower_portico_lantern';
  vaultLantern.position.set(0, 9.35, 0);
  const lChain = makeMesh(lanternChainGeo, materials.agedBrass, 'portico_lantern_chain', false);
  lChain.position.y = 0.45;
  const lGlobe = makeMesh(lanternGlobeGeo, porticoLanternMat, 'portico_lantern_globe', false);
  lGlobe.position.y = -0.25;
  const lCage = makeMesh(lanternCageGeo, materials.wroughtIron, 'portico_lantern_cage', false);
  lCage.position.y = -0.25;
  lCage.rotation.x = Math.PI * 0.5;
  const porticoPointLight = new THREE.PointLight(0xffd088, 12, 18, 1.6);
  porticoPointLight.position.set(0, -0.45, 0);
  vaultLantern.add(lChain, lGlobe, lCage, porticoPointLight);
  tower.add(vaultLantern);

  // Wall-mounted Heritage Brass & Cast-Iron Lantern Switch Box inside East carriageway pier
  const switchBoxGroup = new THREE.Group();
  switchBoxGroup.name = 'clock_tower_lantern_switch_box';
  switchBoxGroup.position.set(stage1W * 0.5 - 1.4, 1.48, 0.6);
  const sbHousing = makeMesh(
    trackGeo(createBoxGeometryWorldUV(0.14, 0.34, 0.24, 0.4)),
    materials.wroughtIron,
    'portico_switch_housing',
    false,
  );
  const sbPlate = makeMesh(
    trackGeo(createBoxGeometryWorldUV(0.03, 0.26, 0.17, 0.4)),
    materials.agedBrass,
    'portico_switch_faceplate',
    false,
  );
  sbPlate.position.x = -0.075;
  const leverPivot = new THREE.Group();
  leverPivot.name = 'portico_switch_lever_pivot';
  leverPivot.position.set(-0.09, 0.0, 0);
  const leverArm = makeMesh(
    trackGeo(createBoxGeometryWorldUV(0.08, 0.025, 0.032, 0.4)),
    materials.agedBrass,
    'portico_switch_lever_arm',
    false,
  );
  leverArm.position.set(-0.04, 0, 0);
  leverPivot.add(leverArm);
  switchBoxGroup.add(sbHousing, sbPlate, leverPivot);
  tower.add(switchBoxGroup);

  let lanternPowerOn = true;
  let lastLanternNight = 0.2;
  const syncLanternVisuals = () => {
    if (lanternPowerOn) {
      porticoLanternMat.emissiveIntensity = 0.45 + lastLanternNight * 1.95;
      porticoLanternMat.color.set('#fff2d6');
      porticoPointLight.intensity = 6 + lastLanternNight * 24;
      leverPivot.rotation.z = -0.55; // Lever UP = ON
    } else {
      porticoLanternMat.emissiveIntensity = 0.0;
      porticoLanternMat.color.set('#6e685e');
      porticoPointLight.intensity = 0;
      leverPivot.rotation.z = 0.55; // Lever DOWN = OFF
    }
  };
  syncLanternVisuals();

  // Seamless Rear Porte-Cochère Courtyard Vestibule linking Tower rear arch smoothly to inner courtyard line
  const towerRearZ = towerZ - frontSign * (stage1D * 0.5);
  const vestibuleLen = Math.max(0.5, Math.abs(courtyardEdgeZ - towerRearZ));
  if (vestibuleLen > 0.8) {
    const vestZ = (towerRearZ + courtyardEdgeZ) * 0.5;
    const vestGroup = new THREE.Group();
    vestGroup.name = 'clock_tower_courtyard_vestibule';
    vestGroup.position.set(0, 0.36, vestZ);
    localGroup.add(vestGroup);

    const vestWallGeo = trackGeo(createBoxGeometryWorldUV(1.45, eaveHeight, vestibuleLen, 0.24));
    const vestDadoGeo = trackGeo(createBoxGeometryWorldUV(1.5, 1.55, vestibuleLen, 0.24));
    for (const vx of [-1, 1]) {
      const vw = makeMesh(vestWallGeo, materials.gizriSandstone, `tower_vestibule_wall_${vx}`);
      vw.position.set(vx * (stage1W * 0.5 - 0.72), eaveHeight * 0.5, 0);
      const vd = makeMesh(vestDadoGeo, materials.empressCementDado, `tower_vestibule_dado_${vx}`, false);
      vd.position.set(vx * (stage1W * 0.5 - 0.72), 0.775, 0);
      vestGroup.add(vw, vd);
    }

    const vestArchGeo = trackGeo(
      createPointedArchArcadeWallGeometry(stage1W, eaveHeight, 1.15, 1, {
        archWidthRatio: 0.54,
        archSpringY: 4.1,
        archApexY: 7.45,
        uvScale: 0.24,
      }),
    );
    const vestArch = makeMesh(vestArchGeo, materials.gizriSandstone, 'tower_vestibule_courtyard_arch');
    vestArch.position.set(0, 0, frontSign * (-vestibuleLen * 0.5 + 0.575));
    const vestEaveBelt = makeMesh(
      trackGeo(createBoxGeometryWorldUV(stage1W + 0.16, 0.44, 1.32, 0.24)),
      materials.empressCarvedStone,
      'tower_vestibule_eave_belt',
      false,
    );
    vestEaveBelt.position.set(0, eaveHeight - 0.22, frontSign * (-vestibuleLen * 0.5 + 0.575));
    const vestRoofGeo = trackGeo(createBoxGeometryWorldUV(stage1W - 0.6, 0.42, Math.max(0.5, vestibuleLen - 1.35), 0.24));
    const vestRoof = makeMesh(vestRoofGeo, materials.empressCorrugatedZinc, 'tower_vestibule_roof', false);
    vestRoof.position.set(0, eaveHeight - 0.65, frontSign * 0.58);
    const vestFloorGeo = trackGeo(createBoxGeometryWorldUV(stage1W - 0.6, 0.16, vestibuleLen + 0.4, 0.26));
    const vestFloor = makeMesh(vestFloorGeo, materials.courtyardFlagstone, 'tower_vestibule_floor', false);
    vestFloor.position.set(0, 0.06, 0);

    // Walkable Upper Clock Tower Terrace transition step (`vestEaveBelt 8.45 -> vestRoof 8.01`) & Victorian wrought-iron balustrade
    const terraceTransGeo = trackGeo(createBoxGeometryWorldUV(stage1W - 0.8, 0.22, 0.68, 0.26));
    const terraceTrans = makeMesh(terraceTransGeo, materials.empressCarvedStone, 'tower_vestibule_terrace_step', false);
    terraceTrans.position.set(0, eaveHeight - 0.33, frontSign * (-vestibuleLen * 0.5 + 1.32));

    const sideBalLen = Math.max(1.0, vestibuleLen - 0.4);
    const sideBalBarGeo = trackGeo(createBoxGeometryWorldUV(0.05, 0.05, sideBalLen, 0.35));
    const balPostGeo = trackGeo(createBoxGeometryWorldUV(0.045, 0.96, 0.045, 0.35));
    const postCountSide = Math.max(4, Math.floor(sideBalLen / 0.85));
    for (const bx of [-4.22, 4.22]) {
      const topBar = makeMesh(sideBalBarGeo, materials.wroughtIron, `vest_bal_top_${bx}`, false);
      topBar.position.set(bx, eaveHeight + 0.52, 0);
      const midBar = makeMesh(sideBalBarGeo, materials.wroughtIron, `vest_bal_mid_${bx}`, false);
      midBar.position.set(bx, eaveHeight + 0.08, 0);
      vestGroup.add(topBar, midBar);
      for (let p = 0; p <= postCountSide; p++) {
        const pz = -sideBalLen * 0.5 + (p / postCountSide) * sideBalLen;
        const post = makeMesh(balPostGeo, materials.wroughtIron, `vest_bal_post_${bx}_${p}`, false);
        post.position.set(bx, eaveHeight + 0.06, pz);
        vestGroup.add(post);
      }
    }
    // Courtyard-edge balustrade split around the Spiral Staircase entry gap (`x ∈ [-3.64 .. -2.58]`)
    const frontBalZ = frontSign * (-vestibuleLen * 0.5 + 0.12);
    for (const [spanIdx, [x0, x1]] of [
      [-4.24, -3.64],
      [-2.58, 4.24],
    ].entries()) {
      const spanLen = x1 - x0;
      const spanMid = (x0 + x1) * 0.5;
      const fTopGeo = trackGeo(createBoxGeometryWorldUV(spanLen, 0.05, 0.05, 0.35));
      const fTop = makeMesh(fTopGeo, materials.wroughtIron, `vest_front_bal_top_${spanIdx}`, false);
      fTop.position.set(spanMid, eaveHeight + 0.96, frontBalZ);
      const fMid = makeMesh(fTopGeo, materials.wroughtIron, `vest_front_bal_mid_${spanIdx}`, false);
      fMid.position.set(spanMid, eaveHeight + 0.48, frontBalZ);
      vestGroup.add(fTop, fMid);
      const pCount = Math.max(2, Math.ceil(spanLen / 0.72));
      for (let p = 0; p <= pCount; p++) {
        const px = x0 + (p / pCount) * spanLen;
        const fPost = makeMesh(balPostGeo, materials.wroughtIron, `vest_front_bal_post_${spanIdx}_${p}`, false);
        fPost.position.set(px, eaveHeight + 0.48, frontBalZ);
        vestGroup.add(fPost);
      }
    }

    vestGroup.add(vestArch, vestEaveBelt, vestRoof, vestFloor, terraceTrans);
  }

  // Historic Narrow Victorian Cast-Iron Clock-Tower Access Spiral Staircase (`courtyard ground -> vestibule open terrace at eaveHeight = 8.45m`)
  // Mounted along the solid courtyard pier (`x = -3.62m`, clear of the central archway & front wing) with horizontal masonry wall-ties & upper landing.
  const stairDirZ = -frontSign; // Points outward from courtyardEdgeZ into the central courtyard
  const stairR = 0.88;
  const railR = 0.85;
  const stairSteps = 38;
  const stairStepRise = eaveHeight / stairSteps; // ~0.222m per tread -> ~2.67m vertical rise per 12-step 360° turn
  const stairStepAngle = stairDirZ * (Math.PI / 6); // 30° per step (12 steps/rev -> ~2.51m clear headroom)
  const balusterTopOffset = 0.92;

  const spiralGroup = new THREE.Group();
  spiralGroup.name = 'clock_tower_courtyard_spiral_stair';
  spiralGroup.position.set(-3.62, wingBaseY, courtyardEdgeZ + stairDirZ * 1.12);

  // Courtyard stone plinth pad under the spiral base
  const stairPlinthGeo = trackGeo(new THREE.CylinderGeometry(0.96, 1.02, 0.1, 16));
  const stairPlinth = makeMesh(stairPlinthGeo, materials.empressCarvedStone, 'spiral_stair_plinth', false);
  stairPlinth.position.y = 0.01;
  spiralGroup.add(stairPlinth);

  // Ringed central cast-iron column rising to support the upper landing guardrail
  const spiralPoleGeo = trackGeo(createRingedCastIronColumnGeometry(eaveHeight + 1.05));
  const spiralPole = makeMesh(spiralPoleGeo, materials.wroughtIron, 'spiral_stair_pole', false);
  spiralGroup.add(spiralPole);

  // 38 shared filigree pie-shaped treads + scrollwork balusters + helical handrail path
  const spiralStepGeo = trackGeo(
    createCastIronSpiralStepGeometry(stairR, railR, stairStepRise, Math.PI / 6, stairDirZ),
  );
  const railPoints: THREE.Vector3[] = [];
  for (let st = 0; st < stairSteps; st++) {
    const sy = (st + 1) * stairStepRise;
    const ang = -(stairSteps - 1 - st) * stairStepAngle; // Ends at ang = 0 (+X) beside the upper terrace landing
    const stepArm = new THREE.Group();
    stepArm.position.y = sy;
    stepArm.rotation.y = ang;
    const tread = makeMesh(spiralStepGeo, materials.wroughtIron, `spiral_tread_${st}`, false);
    stepArm.add(tread);
    spiralGroup.add(stepArm);

    railPoints.push(
      new THREE.Vector3(Math.cos(ang) * railR, sy + balusterTopOffset, -Math.sin(ang) * railR),
    );
  }

  // Smooth continuous sweeping helical handrail + bottom volute terminal
  const railCurve = new THREE.CatmullRomCurve3(railPoints);
  const helicalRailGeo = trackGeo(new THREE.TubeGeometry(railCurve, 114, 0.024, 7, false));
  const helicalRail = makeMesh(helicalRailGeo, materials.wroughtIron, 'spiral_stair_handrail', false);
  spiralGroup.add(helicalRail);

  const botScrollGeo = trackGeo(new THREE.TorusGeometry(0.055, 0.018, 6, 10));
  const botScroll = makeMesh(botScrollGeo, materials.wroughtIron, 'spiral_stair_handrail_scroll', false);
  const firstRailPt = railPoints[0];
  botScroll.position.copy(firstRailPt);
  botScroll.rotation.y = railPoints[0].x !== 0 ? Math.atan2(firstRailPt.z, firstRailPt.x) : 0;
  spiralGroup.add(botScroll);

  // Three pairs of horizontal masonry wall-tie struts anchoring the outer staircase ring back into the vestibule pier (`z = courtyardEdgeZ`)
  const wallTieZ = -stairDirZ * 1.12; // Distance from spiral center to courtyardEdgeZ masonry face
  const tieLen = 0.28; // Spans cleanly from outer perimeter ring (`0.86m`) into masonry (`1.14m`) without crossing treads
  const tieGeo = trackGeo(createBoxGeometryWorldUV(0.042, 0.042, tieLen, 0.35));
  const tiePlateGeo = trackGeo(createBoxGeometryWorldUV(0.18, 0.18, 0.03, 0.35));
  for (const [tierIdx, ty] of [2.65, 5.3, 7.65].entries()) {
    for (const [sIdx, tx] of [-0.28, 0.28].entries()) {
      const tieBar = makeMesh(tieGeo, materials.wroughtIron, `spiral_wall_tie_${tierIdx}_${sIdx}`, false);
      tieBar.position.set(tx, ty, -stairDirZ * 1.0);
      const wallPlate = makeMesh(tiePlateGeo, materials.wroughtIron, `spiral_wall_plate_${tierIdx}_${sIdx}`, false);
      wallPlate.position.set(tx, ty, wallTieZ - stairDirZ * 0.01);
      spiralGroup.add(tieBar, wallPlate);
    }
  }

  // Upper Landing Deck & Guardrails at `y = eaveHeight (8.45m)` bridging cleanly onto the open vestibule terrace (`vestEaveBelt` / `vestRoof`)
  const landingGroup = new THREE.Group();
  landingGroup.name = 'clock_tower_stair_upper_landing';
  const landingSpanZ = 1.72; // Bridges from top tread (`z = 0`) across courtyard gap onto vestibule eave cornice (`z = -stairDirZ * 1.72`)
  const landingW = 1.0; // Spans `x ∈ [0.0 .. +1.00]` in spiralGroup (`-3.62 .. -2.62` in localGroup, cleanly on pier)
  const landingCenterX = landingW * 0.5;
  const landingCenterZ = -stairDirZ * (landingSpanZ * 0.5);

  const landingFrameGeo = trackGeo(createBoxGeometryWorldUV(landingW + 0.06, 0.08, landingSpanZ + 0.06, 0.32));
  const landingFrame = makeMesh(landingFrameGeo, materials.wroughtIron, 'spiral_landing_deck', false);
  landingFrame.position.set(landingCenterX, eaveHeight - 0.04, landingCenterZ);
  landingGroup.add(landingFrame);

  // Angled diagonal steel support brackets beneath the upper landing anchored into the pier face
  const bracketGeo = trackGeo(createBoxGeometryWorldUV(0.06, 0.06, 1.15, 0.35));
  for (const bx of [0.12, landingW - 0.12]) {
    const bracket = makeMesh(bracketGeo, materials.wroughtIron, `spiral_landing_bracket_${bx > 0.5 ? 1 : 0}`, false);
    bracket.position.set(bx, eaveHeight - 0.42, -stairDirZ * 0.65);
    bracket.rotation.x = stairDirZ * 0.62;
    landingGroup.add(bracket);
  }

  // Upper landing wrought-iron guardrails (`outer +X edge` joining helical handrail, plus `-X edge` from central column to terrace)
  const sideRailLen = landingSpanZ;
  const sideRailGeo = trackGeo(createBoxGeometryWorldUV(0.032, 0.032, sideRailLen, 0.35));
  const sidePostGeo = trackGeo(createBoxGeometryWorldUV(0.028, balusterTopOffset, 0.028, 0.35));
  for (const [edgeIdx, rx] of [0.02, landingW - 0.04].entries()) {
    const topBar = makeMesh(sideRailGeo, materials.wroughtIron, `spiral_landing_rail_top_${edgeIdx}`, false);
    topBar.position.set(rx, eaveHeight + balusterTopOffset, landingCenterZ);
    const midBar = makeMesh(sideRailGeo, materials.wroughtIron, `spiral_landing_rail_mid_${edgeIdx}`, false);
    midBar.position.set(rx, eaveHeight + balusterTopOffset * 0.5, landingCenterZ);
    landingGroup.add(topBar, midBar);

    for (let p = 0; p <= 4; p++) {
      if (edgeIdx === 0 && p === 0) continue; // Central ringed column anchors `(0, 0)`
      const pz = -stairDirZ * ((p / 4) * sideRailLen);
      const post = makeMesh(sidePostGeo, materials.wroughtIron, `spiral_landing_post_${edgeIdx}_${p}`, false);
      post.position.set(rx, eaveHeight + balusterTopOffset * 0.5, pz);
      landingGroup.add(post);
    }
  }

  // Two-step iron/stone threshold descending from `eaveHeight (8.45m)` onto the vestibule terrace deck (`y ≈ 8.01m`)
  const terraceStepGeo = trackGeo(createBoxGeometryWorldUV(landingW, 0.18, 0.36, 0.28));
  for (let ts = 0; ts < 2; ts++) {
    const tStep = makeMesh(terraceStepGeo, materials.empressCarvedStone, `spiral_terrace_step_${ts}`, false);
    tStep.position.set(
      landingCenterX,
      eaveHeight - 0.16 - ts * 0.2,
      -stairDirZ * (landingSpanZ + 0.18 + ts * 0.34),
    );
    landingGroup.add(tStep);
  }

  spiralGroup.add(landingGroup);
  localGroup.add(spiralGroup);

  // Moulded Sandstone Stringcourse between Stage 1 & Stage 2 (`y = 12.1m`)
  const stage1CapGeo = trackGeo(createBoxGeometryWorldUV(8.85, 0.48, 8.85, 0.24));
  const stage1Cap = makeMesh(stage1CapGeo, materials.empressCarvedStone, 'clock_tower_stage1_stringcourse');
  stage1Cap.position.y = stage1H - 0.15;
  tower.add(stage1Cap);

  // Stage 2: Triforium Balcony & 3-Bay Pointed Venetian-Gothic Arcade (`12.1m .. 21.5m`)
  const stage2W = 8.15;
  const stage2H = 9.4;
  const stage2BaseY = stage1H;
  const triforiumWallGeo = trackGeo(createPointedTriforiumWallGeometry(stage2W, stage2H, 0.92, 0.24));
  const triforiumBackGeo = trackGeo(createBoxGeometryWorldUV(5.4, 5.65, 0.16, 0.28));
  const triforiumGlassGeo = trackGeo(createBoxGeometryWorldUV(4.95, 5.15, 0.12, 0.32));
  const colonnetteGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.125, 3.65, 10));
  const colCapGeo = trackGeo(createBoxGeometryWorldUV(0.32, 0.28, 0.32, 0.25));
  const triforiumSpandrelGeo = trackGeo(createBoxGeometryWorldUV(stage2W - 1.84, stage2H, stage2W - 1.84, 0.24));

  const stage2Core = makeMesh(triforiumSpandrelGeo, materials.archInteriorShadow, 'clock_tower_triforium_core', false);
  stage2Core.position.y = stage2BaseY + stage2H * 0.5;
  tower.add(stage2Core);

  // Balcony & Corbel Brackets geometries (`7` carved corbels + pierced iron filigree railing per face)
  const balconySlabGeo = trackGeo(createBoxGeometryWorldUV(5.45, 0.34, 1.02, 0.24));
  const corbelStepUpperGeo = trackGeo(createBoxGeometryWorldUV(0.32, 0.46, 0.88, 0.25));
  const corbelStepLowerGeo = trackGeo(createBoxGeometryWorldUV(0.26, 0.48, 0.46, 0.25));
  const ironRailBarGeo = trackGeo(createBoxGeometryWorldUV(5.38, 0.07, 0.07, 0.35));
  const ironSideBarGeo = trackGeo(createBoxGeometryWorldUV(0.07, 0.07, 0.96, 0.35));
  const ironPicketGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.94, 6));
  const ironCrestPostGeo = trackGeo(createBoxGeometryWorldUV(0.08, 1.24, 0.08, 0.35));
  const ironCrestArchGeo = trackGeo(new THREE.TorusGeometry(0.28, 0.032, 6, 12, Math.PI));

  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const face = new THREE.Group();
    face.rotation.y = (sideIdx * Math.PI) / 2;

    const faceZ = stage2W * 0.5 - 0.46;
    const tWall = makeMesh(triforiumWallGeo, materials.gizriSandstone, `clock_tower_triforium_wall_${sideIdx}`);
    tWall.position.set(0, stage2BaseY, faceZ);

    const tDarkBack = makeMesh(triforiumBackGeo, materials.archInteriorShadow, `clock_tower_triforium_timber_${sideIdx}`, false);
    tDarkBack.position.set(0, stage2BaseY + 3.1, faceZ - 0.42);

    const tGlaze = makeMesh(triforiumGlassGeo, materials.gothicTimberLouver, `clock_tower_triforium_glass_${sideIdx}`, false);
    tGlaze.position.set(0, stage2BaseY + 3.05, faceZ - 0.34);

    face.add(tWall, tDarkBack, tGlaze);

    // Coupled colonnettes separating the 3 triforium pointed bays + projecting stone hood-mouldings
    for (const cx of [-1.22, -0.98, 0.98, 1.22, -2.58, 2.58]) {
      const col = makeMesh(colonnetteGeo, materials.empressCarvedStone, `triforium_col_${sideIdx}`, false);
      col.position.set(cx, stage2BaseY + 2.15, faceZ + 0.34);
      const cap = makeMesh(colCapGeo, materials.empressCarvedStone, `triforium_cap_${sideIdx}`, false);
      cap.position.set(cx, stage2BaseY + 3.88, faceZ + 0.34);
      face.add(col, cap);
    }
    for (const [hx, hy, hw] of [
      [-1.96, stage2BaseY + 4.58, 1.38],
      [0, stage2BaseY + 5.28, 1.98],
      [1.96, stage2BaseY + 4.58, 1.38],
    ]) {
      const hCap = makeMesh(
        trackGeo(createBoxGeometryWorldUV(hw, 0.24, 0.24, 0.24)),
        materials.empressCarvedStone,
        `triforium_hood_${sideIdx}`,
        false,
      );
      hCap.position.set(hx, hy, faceZ + 0.42);
      face.add(hCap);
    }

    // Cantilevered Balcony + 7 Carved Corbels + Filigree Wrought-Iron Railing
    const balconyGroup = new THREE.Group();
    balconyGroup.name = `clock_tower_balcony_${sideIdx}`;
    const balZ = stage2W * 0.5 + 0.42;
    const slab = makeMesh(balconySlabGeo, materials.empressCarvedStone, `balcony_slab_${sideIdx}`);
    slab.position.set(0, stage2BaseY + 0.42, balZ);
    balconyGroup.add(slab);

    for (let c = 0; c < 7; c++) {
      const bx = -2.34 + (c / 6) * 4.68;
      const cUp = makeMesh(corbelStepUpperGeo, materials.empressCarvedStone, `balcony_corbel_u_${sideIdx}_${c}`, false);
      cUp.position.set(bx, stage2BaseY + 0.04, balZ - 0.04);
      const cLo = makeMesh(corbelStepLowerGeo, materials.empressCarvedStone, `balcony_corbel_l_${sideIdx}_${c}`, false);
      cLo.position.set(bx, stage2BaseY - 0.38, balZ - 0.25);
      balconyGroup.add(cUp, cLo);
    }

    const railFrontZ = balZ + 0.44;
    const topRail = makeMesh(ironRailBarGeo, materials.wroughtIron, `balcony_rail_top_${sideIdx}`, false);
    topRail.position.set(0, stage2BaseY + 1.54, railFrontZ);
    const botRail = makeMesh(ironRailBarGeo, materials.wroughtIron, `balcony_rail_bot_${sideIdx}`, false);
    botRail.position.set(0, stage2BaseY + 0.68, railFrontZ);
    balconyGroup.add(topRail, botRail);

    for (const rx of [-2.66, 2.66]) {
      const sTop = makeMesh(ironSideBarGeo, materials.wroughtIron, `balcony_side_top_${sideIdx}`, false);
      sTop.position.set(rx, stage2BaseY + 1.54, balZ);
      const sBot = makeMesh(ironSideBarGeo, materials.wroughtIron, `balcony_side_bot_${sideIdx}`, false);
      sBot.position.set(rx, stage2BaseY + 0.68, balZ);
      balconyGroup.add(sTop, sBot);
    }

    for (let p = 0; p <= 16; p++) {
      const px = -2.6 + (p / 16) * 5.2;
      const picket = makeMesh(ironPicketGeo, materials.wroughtIron, `balcony_picket_${sideIdx}_${p}`, false);
      picket.position.set(px, stage2BaseY + 1.1, railFrontZ);
      balconyGroup.add(picket);
    }
    const centerCrest = makeMesh(ironCrestArchGeo, materials.wroughtIron, `balcony_crest_${sideIdx}`, false);
    centerCrest.position.set(0, stage2BaseY + 1.54, railFrontZ);
    const crestPost = makeMesh(ironCrestPostGeo, materials.wroughtIron, `balcony_crest_post_${sideIdx}`, false);
    crestPost.position.set(0, stage2BaseY + 1.24, railFrontZ);
    balconyGroup.add(centerCrest, crestPost);

    face.add(balconyGroup);
    tower.add(face);
  }

  // Stage 3: Double Machicolated Corbel Friezes + Square Clock Chamber + Flanking Lancets (`21.5m .. 31.5m`)
  // 3a. Lower Machicolated Corbel Table (`20.4m .. 22.0m`, 11 arched corbels per face)
  const lowerFriezeY = 20.5;
  const lowerFriezeCoreGeo = trackGeo(createBoxGeometryWorldUV(stage2W + 0.28, 1.35, stage2W + 0.28, 0.24));
  const lowerFriezeCore = makeMesh(lowerFriezeCoreGeo, materials.warmArcadeInterior, 'tower_lower_corbel_backing', false);
  lowerFriezeCore.position.y = lowerFriezeY + 0.68;
  tower.add(lowerFriezeCore);

  const lowerCorbelGeo = trackGeo(createBoxGeometryWorldUV(0.28, 1.28, 0.42, 0.24));
  const lowerArchCapGeo = trackGeo(createBoxGeometryWorldUV(0.76, 0.38, 0.42, 0.24));
  const lowerBeltGeo = trackGeo(createBoxGeometryWorldUV(stage2W + 0.85, 0.48, stage2W + 0.85, 0.24));
  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const fg = new THREE.Group();
    fg.rotation.y = (sideIdx * Math.PI) / 2;
    const zF = stage2W * 0.5 + 0.18;
    for (let k = 0; k < 11; k++) {
      const kx = -3.7 + (k / 10) * 7.4;
      const corb = makeMesh(lowerCorbelGeo, materials.empressCarvedStone, `tower_lo_corbel_${sideIdx}_${k}`, false);
      corb.position.set(kx, lowerFriezeY + 0.64, zF);
      fg.add(corb);
      if (k < 10) {
        const cap = makeMesh(lowerArchCapGeo, materials.empressCarvedStone, `tower_lo_archcap_${sideIdx}_${k}`, false);
        cap.position.set(kx + 0.37, lowerFriezeY + 1.15, zF);
        fg.add(cap);
      }
    }
    tower.add(fg);
  }
  const lowerBelt = makeMesh(lowerBeltGeo, materials.empressCarvedStone, 'clock_tower_lower_frieze_belt');
  lowerBelt.position.y = 21.95;
  tower.add(lowerBelt);

  // 3b. Square Clock Chamber (`22.0m .. 28.4m`) + Integrated Corner Pilasters + Flanking Lancets
  const clockChamberW = 7.45;
  const clockChamberH = 6.4;
  const clockChamberGeo = trackGeo(createBoxGeometryWorldUV(clockChamberW, clockChamberH, clockChamberW, 0.24));
  const clockChamber = makeMesh(clockChamberGeo, materials.gizriSandstone, 'clock_tower_clock_chamber');
  clockChamber.position.y = 22.0 + clockChamberH * 0.5;
  tower.add(clockChamber);

  const cornerPierGeo = trackGeo(createBoxGeometryWorldUV(1.08, clockChamberH + 0.1, 1.08, 0.24));
  for (const [qx, qz] of [
    [-clockChamberW * 0.5 + 0.22, -clockChamberW * 0.5 + 0.22],
    [clockChamberW * 0.5 - 0.22, -clockChamberW * 0.5 + 0.22],
    [clockChamberW * 0.5 - 0.22, clockChamberW * 0.5 - 0.22],
    [-clockChamberW * 0.5 + 0.22, clockChamberW * 0.5 - 0.22],
  ]) {
    const pier = makeMesh(cornerPierGeo, materials.empressCarvedStone, 'clock_tower_corner_pier', false);
    pier.position.set(qx, 22.0 + clockChamberH * 0.5, qz);
    tower.add(pier);
  }

  const clockFaceGeo = trackGeo(new THREE.CircleGeometry(1.24, 28));
  const stoneFrameRingGeo = trackGeo(new THREE.RingGeometry(1.22, 1.54, 28));
  const outerBezelGeo = trackGeo(new THREE.TorusGeometry(1.42, 0.14, 8, 28));
  const steppedHoodGeo = trackGeo(createBoxGeometryWorldUV(2.2, 0.56, 0.34, 0.24));
  const lancetSlitGeo = trackGeo(createBoxGeometryWorldUV(0.38, 1.78, 0.18, 0.28));
  const lancetFrameGeo = trackGeo(createBoxGeometryWorldUV(0.58, 1.98, 0.22, 0.24));
  const hourHandGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.72, 0.04));
  hourHandGeo.translate(0, 0.32, 0);
  const minHandGeo = trackGeo(new THREE.BoxGeometry(0.07, 1.02, 0.04));
  minHandGeo.translate(0, 0.46, 0);

  const clockCenterY = 25.05;
  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const faceGroup = new THREE.Group();
    faceGroup.rotation.y = (sideIdx * Math.PI) / 2;

    const dialZ = clockChamberW * 0.5 + 0.08;
    const dial = makeMesh(clockFaceGeo, materials.clockDialFace, `empress_clock_dial_${sideIdx}`, false);
    dial.position.set(0, clockCenterY, dialZ);

    const frameRing = makeMesh(stoneFrameRingGeo, materials.empressCarvedStone, `empress_clock_ring_${sideIdx}`, false);
    frameRing.position.set(0, clockCenterY, dialZ + 0.01);

    const bezel = makeMesh(outerBezelGeo, materials.empressCarvedStone, `empress_clock_bezel_${sideIdx}`, false);
    bezel.position.set(0, clockCenterY, dialZ + 0.03);

    const steppedHood = makeMesh(steppedHoodGeo, materials.empressCarvedStone, `empress_clock_hood_${sideIdx}`, false);
    steppedHood.position.set(0, clockCenterY + 1.58, dialZ - 0.04);

    // Pair of narrow vertical pointed lancet louver vents flanking every clock dial (`[lancet] [CLOCK] [lancet]`)
    for (const lx of [-2.28, 2.28]) {
      const lFrame = makeMesh(lancetFrameGeo, materials.empressCarvedStone, `clock_lancet_frame_${sideIdx}`, false);
      lFrame.position.set(lx, clockCenterY + 0.25, dialZ - 0.06);
      const lSlit = makeMesh(lancetSlitGeo, materials.gothicTimberLouver, `clock_lancet_slat_${sideIdx}`, false);
      lSlit.position.set(lx, clockCenterY + 0.25, dialZ - 0.01);
      faceGroup.add(lFrame, lSlit);
    }

    const hourPivot = new THREE.Group();
    hourPivot.position.set(0, clockCenterY, dialZ + 0.05);
    hourPivot.add(makeMesh(hourHandGeo, materials.wroughtIron, `clock_hour_${sideIdx}`, false));

    const minutePivot = new THREE.Group();
    minutePivot.position.set(0, clockCenterY, dialZ + 0.08);
    minutePivot.add(makeMesh(minHandGeo, materials.wroughtIron, `clock_min_${sideIdx}`, false));

    clockHands.push({ hourPivot, minutePivot });
    faceGroup.add(dial, frameRing, bezel, steppedHood, hourPivot, minutePivot);
    tower.add(faceGroup);
  }

  // 3c. Upper Machicolated Corbel Frieze & Eave Cornice (`28.4m .. 31.4m`, 10 arches per face)
  const upperSillGeo = trackGeo(createBoxGeometryWorldUV(clockChamberW + 0.45, 0.36, clockChamberW + 0.45, 0.24));
  const upperSill = makeMesh(upperSillGeo, materials.empressCarvedStone, 'clock_tower_upper_sill', false);
  upperSill.position.y = 28.45;
  tower.add(upperSill);

  const upperFriezeY = 28.65;
  const upperFriezeCoreGeo = trackGeo(createBoxGeometryWorldUV(clockChamberW + 0.22, 2.05, clockChamberW + 0.22, 0.24));
  const upperFriezeCore = makeMesh(upperFriezeCoreGeo, materials.warmArcadeInterior, 'tower_upper_corbel_backing', false);
  upperFriezeCore.position.y = upperFriezeY + 1.02;
  tower.add(upperFriezeCore);

  const upperCorbelGeo = trackGeo(createBoxGeometryWorldUV(0.28, 1.95, 0.44, 0.24));
  const upperArchCapGeo = trackGeo(createBoxGeometryWorldUV(0.74, 0.44, 0.44, 0.24));
  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const fg = new THREE.Group();
    fg.rotation.y = (sideIdx * Math.PI) / 2;
    const zF = clockChamberW * 0.5 + 0.16;
    for (let k = 0; k < 10; k++) {
      const kx = -3.3 + (k / 9) * 6.6;
      const corb = makeMesh(upperCorbelGeo, materials.empressCarvedStone, `tower_up_corbel_${sideIdx}_${k}`, false);
      corb.position.set(kx, upperFriezeY + 0.98, zF);
      fg.add(corb);
      if (k < 9) {
        const cap = makeMesh(upperArchCapGeo, materials.empressCarvedStone, `tower_up_archcap_${sideIdx}_${k}`, false);
        cap.position.set(kx + 0.366, upperFriezeY + 1.8, zF);
        fg.add(cap);
      }
    }
    tower.add(fg);
  }

  const spireEaveCorniceGeo = trackGeo(createBoxGeometryWorldUV(7.85, 0.62, 7.85, 0.24));
  const spireEaveCornice = makeMesh(spireEaveCorniceGeo, materials.empressCarvedStone, 'clock_tower_upper_cornice');
  spireEaveCornice.position.y = 31.05;
  tower.add(spireEaveCornice);

  // 3d. Four Corner Carved Sandstone Leopard-Head Ornaments at the Upper Cornice Junction (`y ≈ 31.02m`)
  const leopardHeadGeo = trackGeo(createClockTowerLeopardHeadGeometry(0.24));
  const leopardHeadGroup = new THREE.Group();
  leopardHeadGroup.name = 'clock_tower_leopard_heads';
  const leopardCornerOffset = 3.84;
  const leopardCornerY = 31.02;
  const leopardCorners: Array<[number, number]> = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ];
  leopardCorners.forEach(([sx, sz], cornerIdx) => {
    const leopard = makeMesh(
      leopardHeadGeo,
      materials.empressCarvedStone,
      `clock_tower_leopard_head_${cornerIdx}`,
      false,
    );
    leopard.position.set(sx * leopardCornerOffset, leopardCornerY, sz * leopardCornerOffset);
    leopard.rotation.y = Math.atan2(sx, sz);
    leopardHeadGroup.add(leopard);
  });
  tower.add(leopardHeadGroup);

  // Stage 4: Steep 4-Sided Pyramidal Corrugated Spire + Upper Roof Floral Iron Cresting + 4 Gabled Dormers + Upper Vents + Iron Finial (`31.35m .. 43.3m`)
  const spireBaseY = 31.35;
  const spireH = 10.25;
  const spireGeo = trackGeo(createSquareSpirePyramidGeometry(7.65, spireH, 0.32));
  const spire = makeMesh(spireGeo, materials.empressCorrugatedZinc, 'clock_tower_square_spire');
  spire.position.y = spireBaseY;
  tower.add(spire);

  // Upper Roof Perimeter Wrought-Iron Floral Cresting Grille (`y = 31.36 .. 32.09m` along cornice perimeter outside roof slope)
  const roofCrestSpan = 7.73;
  const roofCrestHalf = roofCrestSpan * 0.5;
  const roofCrestBaseY = spireBaseY + 0.01;
  const roofCrestSideGeo = trackGeo(createClockTowerRoofCrestingSideGeometry(roofCrestSpan, 12));
  const roofCrestCornerGeo = trackGeo(createClockTowerRoofCrestingCornerGeometry());
  const roofCrestGroup = new THREE.Group();
  roofCrestGroup.name = 'clock_tower_roof_cresting';
  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const ang = (sideIdx * Math.PI) / 2;
    const sideCrest = makeMesh(
      roofCrestSideGeo,
      materials.wroughtIron,
      `clock_tower_roof_cresting_side_${sideIdx}`,
      false,
    );
    sideCrest.position.set(Math.sin(ang) * roofCrestHalf, roofCrestBaseY, Math.cos(ang) * roofCrestHalf);
    sideCrest.rotation.y = ang;
    roofCrestGroup.add(sideCrest);
  }
  leopardCorners.forEach(([sx, sz], cornerIdx) => {
    const cornerPost = makeMesh(
      roofCrestCornerGeo,
      materials.wroughtIron,
      `clock_tower_roof_cresting_corner_${cornerIdx}`,
      false,
    );
    cornerPost.position.set(sx * roofCrestHalf, roofCrestBaseY, sz * roofCrestHalf);
    cornerPost.rotation.y = Math.atan2(sx, sz);
    roofCrestGroup.add(cornerPost);
  });
  tower.add(roofCrestGroup);

  // 4 projecting gabled timber-louvered dormers + 4 upper triangular louver vents on the 4 spire slopes
  const dormerBoxGeo = trackGeo(createBoxGeometryWorldUV(1.55, 2.05, 1.85, 0.26));
  const dormerRoofGeo = trackGeo(createPedimentGableGeometry(1.92, 1.25, 2.15));
  const dormerLouverGeo = trackGeo(createBoxGeometryWorldUV(0.95, 1.35, 0.18, 0.32));
  const upperVentFrameGeo = trackGeo(createPedimentGableGeometry(0.86, 0.92, 0.65));
  const upperVentSlatGeo = trackGeo(createBoxGeometryWorldUV(0.42, 0.54, 0.16, 0.34));

  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const dg = new THREE.Group();
    dg.name = `clock_tower_dormer_${sideIdx}`;
    dg.rotation.y = (sideIdx * Math.PI) / 2;

    // Main dormer seated on lower third of spire slope (`y ≈ 32.8 .. 35.9m`)
    const dBox = makeMesh(dormerBoxGeo, materials.empressCarvedStone, `spire_dormer_cheeks_${sideIdx}`, false);
    dBox.position.set(0, spireBaseY + 2.35, 2.48);
    const dRoof = makeMesh(dormerRoofGeo, materials.empressCorrugatedZinc, `spire_dormer_roof_${sideIdx}`, false);
    dRoof.position.set(0, spireBaseY + 3.35, 2.52);
    const dLouver = makeMesh(dormerLouverGeo, materials.gothicTimberLouver, `spire_dormer_louver_${sideIdx}`, false);
    dLouver.position.set(0, spireBaseY + 2.38, 3.36);

    // Small upper triangular louver vent (`y ≈ 37.8m`)
    const uFrame = makeMesh(upperVentFrameGeo, materials.empressCarvedStone, `spire_upper_vent_${sideIdx}`, false);
    uFrame.position.set(0, spireBaseY + 6.25, 1.18);
    const uSlat = makeMesh(upperVentSlatGeo, materials.gothicTimberLouver, `spire_upper_vent_slat_${sideIdx}`, false);
    uSlat.position.set(0, spireBaseY + 6.45, 1.48);

    dg.add(dBox, dRoof, dLouver, uFrame, uSlat);
    tower.add(dg);
  }

  // Summit Iron Collar & Ornate Wrought-Iron Lightning/Weathervane Mast (`reaching 43.4m`)
  const summitCapGeo = trackGeo(createBoxGeometryWorldUV(0.75, 0.32, 0.75, 0.3));
  const summitCap = makeMesh(summitCapGeo, materials.wroughtIron, 'clock_tower_spire_cap', false);
  summitCap.position.y = spireBaseY + spireH - 0.1;
  tower.add(summitCap);

  const finialMastGeo = trackGeo(new THREE.CylinderGeometry(0.035, 0.075, 1.95, 8));
  const finialMast = makeMesh(finialMastGeo, materials.wroughtIron, 'clock_tower_iron_finial', false);
  finialMast.position.y = spireBaseY + spireH + 0.88;
  tower.add(finialMast);

  const vaneBarGeo = trackGeo(createBoxGeometryWorldUV(0.95, 0.1, 0.05, 0.4));
  const vaneBar = makeMesh(vaneBarGeo, materials.wroughtIron, 'clock_tower_weathervane_arm', false);
  vaneBar.position.y = spireBaseY + spireH + 1.42;
  tower.add(vaneBar);

  // World-space architectural floodlight anchors computed directly from Empress Market's oriented frame
  const toWorld = (lx: number, ly: number, lz: number): { x: number; y: number; z: number } => {
    const v = new THREE.Vector3(lx, ly, lz).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      frame.yawRadians,
    );
    return { x: frame.centerX + v.x, y: v.y, z: frame.centerZ + v.z };
  };
  const frontOutZ = towerZ + frontSign * 10.5;
  const worldNightLightAnchors: NightLightAnchor[] = [
    // 1. Porte-cochere drive-through archway & hanging lantern glow
    { ...toWorld(0, 7.2, towerZ + frontSign * 1.5), colorHex: 0xffd088, maxIntensity: 52, distance: 38 },
    // 2. Clock tower triforium balcony & clock chamber warm amber architectural uplight
    { ...toWorld(0, 16.5, towerZ + frontSign * 6.5), colorHex: 0xffc878, maxIntensity: 54, distance: 44 },
    { ...toWorld(0, 26.2, towerZ + frontSign * 7.2), colorHex: 0xffd28e, maxIntensity: 56, distance: 48 },
    // 3. West & East symmetrical arcade facade grazers facing Shahrah-e-Liaquat
    { ...toWorld(-22, 5.8, frontOutZ), colorHex: 0xffc272, maxIntensity: 48, distance: 44 },
    { ...toWorld(22, 5.8, frontOutZ), colorHex: 0xffc272, maxIntensity: 48, distance: 44 },
    // 4. Porte-cochere steps foreground wash, inner courtyard central fountain & courtyard Clock Tower triforium glow (`Photo 14`)
    { ...toWorld(0, 5.2, frontOutZ + frontSign * 3.0), colorHex: 0xffc97e, maxIntensity: 44, distance: 40 },
    { ...toWorld(courtCenterX, 5.4, courtCenterZ), colorHex: 0xffcb82, maxIntensity: 52, distance: 46 },
    { ...toWorld(0, 14.5, towerZ - frontSign * 8.5), colorHex: 0xffd088, maxIntensity: 56, distance: 46 },
    // 5. Projecting North/West/East wing portal bracket lantern washes
    ...wingPortalLightAnchors,
  ];

  void frontWingOuterZ;

  // Stage 10: Courtyard Benches, Engraved Heritage Plaques, Fountain Stopcock Valve & Clock Tower Spiral Stair Overlook
  const benchCardinalLabels = ['East Bench', 'South Bench', 'West Bench', 'North Bench'];
  const benches: EmpressBenchRig[] = benchRecords.map((rec) => {
    const standDist = 9.55;
    const standX = courtCenterX + Math.cos(rec.ang) * standDist;
    const standZ = courtCenterZ + Math.sin(rec.ang) * standDist;
    return {
      id: `empress_courtyard_bench_${rec.idx}`,
      label: `Courtyard ${benchCardinalLabels[rec.idx] ?? `Bench ${rec.idx + 1}`}`,
      group: rec.group,
      worldAnchor: toWorld(rec.bx, 1.05, rec.bz),
      seatWorldPos: toWorld(rec.bx, 1.48, rec.bz),
      lookAtWorldPos: toWorld(courtCenterX, 2.3, courtCenterZ),
      standReturnWorldPos: toWorld(standX, 0.36, standZ),
    };
  });

  const plaquesBuilt = buildEmpressHeritagePlaques({
    baseY: fBaseY,
    courtCenterX,
    courtCenterZ,
    cTreeX,
    cTreeZ,
    frontSign,
    towerZ,
    courtyardEdgeZ,
    heritageMats: materials,
    toWorld,
  });
  localGroup.add(plaquesBuilt.group);
  geometries.push(...plaquesBuilt.assets.geometries);

  let fountainFlowOn = true;
  const fountainValveBuilt = buildEmpressFountainValve({
    baseY: fBaseY,
    courtCenterX,
    courtCenterZ,
    frontSign,
    heritageMats: materials,
    toWorld,
    onToggleFlow: (flowOn) => {
      fountainFlowOn = flowOn;
      liveFountainRig.group.visible = flowOn;
    },
  });
  localGroup.add(fountainValveBuilt.rig.valveGroup);
  geometries.push(...fountainValveBuilt.geometries);

  const stairBaseX = spiralGroup.position.x;
  const stairBaseZ = spiralGroup.position.z;
  const towerStair: EmpressTowerStairRig = {
    id: 'empress_tower_stair_up',
    label: 'Clock Tower Spiral Stair',
    stairGroup: spiralGroup,
    bottomAnchor: toWorld(stairBaseX, wingBaseY + 1.45, stairBaseZ + stairDirZ * 0.95),
    topAnchor: toWorld(stairBaseX + 0.5, wingBaseY + eaveHeight + 1.15, courtyardEdgeZ + stairDirZ * 0.45),
    galleryWorldPos: toWorld(stairBaseX + 0.5, wingBaseY + eaveHeight + 1.55, courtyardEdgeZ + stairDirZ * 0.55),
    galleryLookAtWorldPos: toWorld(courtCenterX, 2.2, courtCenterZ),
    groundReturnWorldPos: toWorld(stairBaseX, wingBaseY, stairBaseZ + stairDirZ * 2.1),
  };

  const gateOffset = stage1D * 0.5 - 0.65;
  const interactiveRig: EmpressMarketInteractiveRig = {
    frontGate: {
      id: 'empress_portico_gate_front',
      label: 'Clock Tower Front Gate',
      colliderId: 'col_empress_portico_gate_front',
      leaves: frontGateLocalLeaves,
      worldAnchor: toWorld(0, 1.6, towerZ + frontSign * gateOffset),
    },
    courtyardGate: {
      id: 'empress_portico_gate_courtyard',
      label: 'Clock Tower Courtyard Gate',
      colliderId: 'col_empress_portico_gate_courtyard',
      leaves: courtyardGateLocalLeaves,
      worldAnchor: toWorld(0, 1.6, towerZ - frontSign * gateOffset),
    },
    lanternSwitch: {
      id: 'empress_portico_lantern_switch',
      label: 'Porte-Cochère Lantern',
      switchBoxGroup,
      leverPivot,
      lanternMat: porticoLanternMat,
      pointLight: porticoPointLight,
      worldAnchor: toWorld(
        (frontSign > 0 ? 1 : -1) * (stage1W * 0.5 - 1.4),
        1.84,
        towerZ + frontSign * 0.6,
      ),
      setPowerOn: (on: boolean) => {
        lanternPowerOn = on;
        syncLanternVisuals();
      },
      updateNight: (nightFactor: number) => {
        lastLanternNight = Math.max(0, Math.min(1, nightFactor));
        syncLanternVisuals();
      },
      isPowerOn: () => lanternPowerOn,
    },
    wingPortalDoors,
    courtyardShutters,
    outerGalleryOpenings,
    pavilionWindows,
    wingElectricals,
    stalls,
    benches,
    plaques: plaquesBuilt.plaques,
    fountainValve: fountainValveBuilt.rig,
    towerStair,
  };

  const wrappedFountainUpdate = (elapsedSeconds: number, nightFactor?: number) => {
    liveFountainRig.group.visible = fountainFlowOn;
    if (fountainFlowOn) {
      liveFountainRig.update(elapsedSeconds, nightFactor);
    }
  };

  return {
    group: root,
    frame,
    geometries: [...geometries, ...stallAssets.geometries],
    extraMaterials: [
      ...liveFountainRig.materials,
      porticoLanternMat,
      ...wingLampMaterials,
      ...stallAssets.materials,
      ...plaquesBuilt.assets.materials,
    ],
    clockHands,
    fountainUpdate: wrappedFountainUpdate,
    worldNightLightAnchors,
    interactiveRig,
  };
}
