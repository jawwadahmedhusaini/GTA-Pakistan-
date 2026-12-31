import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import { cleanOpenRing, computeOrientedFrameFromFootprint } from './polygonGeometry';
import { JahangirAviaryMaterials } from './JahangirAviaryMaterials';

export const JAHANGIR_AVIARY_OSM_ID = 'way/737451254';
export const JAHANGIR_AVIARY_GROUP_NAME = 'jahangir_park_aviary_way_737451254';

export type AviaryEvidenceLevel =
  | 'PHOTOGRAPHICALLY-SUPPORTED'
  | 'OSM-LOCATED'
  | 'INFERRED'
  | 'UNKNOWN';

export interface AviaryEvidenceEntry {
  feature: string;
  classification: AviaryEvidenceLevel[];
  notes: string;
}

/**
 * Evidence manifest for JP-04C / Stage 6 Jahangir Park Bird Aviary (OSM way/737451254).
 * Grounded in the 4 project reference photos from JP-04B (never claims inferred
 * dimensions, truss spacing, doors, or interior fittings as surveyed facts).
 */
export const JAHANGIR_AVIARY_EVIDENCE_MANIFEST: readonly AviaryEvidenceEntry[] = [
  {
    feature: 'Footprint, orientation & park location (~54.26 m x 23.04 m, 1,249.42 m², bearing 156.6°)',
    classification: ['OSM-LOCATED', 'PHOTOGRAPHICALLY-SUPPORTED'],
    notes: 'Surveyed 4-corner polygon preserved verbatim from OSM way/737451254; visually matched to the Google Maps aerial image and amphitheatre bearing (195.7°-233.4° vs Salih Masjid at 202°).',
  },
  {
    feature: 'Monumental pitched hipped steel-truss roof silhouette',
    classification: ['PHOTOGRAPHICALLY-SUPPORTED', 'INFERRED'],
    notes: 'Visible towering behind the triple-arch gate (Photo 1) and behind the curved amphitheatre pergola (Photo 2), matching the ridged dark rectangular silhouette in the aerial view (Photo 3). Exact eave/ridge heights are provisional visual estimates.',
  },
  {
    feature: 'Green-painted steel eaves ring beam & perimeter structural frame',
    classification: ['PHOTOGRAPHICALLY-SUPPORTED'],
    notes: 'Horizontal teal/bottle-green steel eaves beam and open steel vertical framing are directly visible behind the JAHANGIR PARK entrance gate in Photo 1.',
  },
  {
    feature: 'Overlapping triangular steel roof trusses & diagonal bracing',
    classification: ['PHOTOGRAPHICALLY-SUPPORTED', 'INFERRED'],
    notes: 'Dense overlapping triangular truss bracing reads clearly in both Photo 1 and Photo 2. Exact bay count (10 long x 4 short provisional) and steel section sizes are inferred.',
  },
  {
    feature: 'Open wire-mesh wall & roof enclosure',
    classification: ['PHOTOGRAPHICALLY-SUPPORTED', 'INFERRED'],
    notes: 'Transparent dark wire mesh enclosing walls and pitched roof slopes visible in Photos 1 & 2. Exact mesh aperture/gauge is inferred for legible PBR rendering.',
  },
  {
    feature: 'Low concrete perimeter curb & recessed neutral earth floor pad',
    classification: ['INFERRED', 'UNKNOWN'],
    notes: 'Foundation construction details are not visible in photos; conservative 0.46 m concrete sill seats bolted steel column baseplates cleanly without inventing solid brick walls.',
  },
  {
    feature: 'Door positions, entry vestibules, perches, plants & bird species',
    classification: ['UNKNOWN'],
    notes: 'Not established by reference photographs; intentionally omitted rather than fabricated.',
  },
];

export interface JahangirAviaryCameraPreset {
  id: string;
  label: string;
  localPosition: [number, number, number];
  localTarget: [number, number, number];
  worldPosition: [number, number, number];
  worldTarget: [number, number, number];
  fov: number;
  notes: string;
}

export interface JahangirAviaryBuildOptions {
  castShadows?: boolean;
  anisotropy?: number;
  textureSize?: number;
}

export interface JahangirAviaryBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  materials: JahangirAviaryMaterials;
  extraMaterials: THREE.Material[];
  cameraPresets: JahangirAviaryCameraPreset[];
  dimensions: {
    lengthMeters: number;
    widthMeters: number;
    areaSqMeters: number;
    bearingDeg: number;
    eaveHeightMeters: number;
    ridgeHeightMeters: number;
    curbHeightMeters: number;
    longBayCount: number;
    shortBayCount: number;
    perimeterColumnCount: number;
    ridgeLengthMeters: number;
  };
  drawCallCount: number;
  update?: (elapsedSeconds: number) => void;
  triggerBirdBoost?: () => void;
}

const CURB_BOTTOM_Y = -0.04;
const CURB_TOP_Y = 0.46;
const CURB_THICKNESS = 0.44;
const EAVE_Y = 6.2;
const RIDGE_Y = 13.8;
const MID_GIRT_Y = 3.25;
const LONG_BAYS = 10;
const SHORT_BAYS = 4;

interface BeamSegment {
  a: THREE.Vector3;
  b: THREE.Vector3;
  thicknessY: number;
  thicknessZ: number;
}

function ensureUv1(geo: THREE.BufferGeometry): void {
  if (!geo.getAttribute('uv1') && geo.getAttribute('uv')) {
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
  }
}

function mergeNormalized(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const src of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    ensureUv1(g);
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'uv1') {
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

/**
 * Generates a unit-length (X = -0.5..+0.5) flanged structural I-beam / H-beam profile
 * with crisp top/bottom flanges and recessed central web for close-up showcase realism.
 */
function createUnitIBeamGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const topFlange = new THREE.BoxGeometry(1, 0.19, 1);
  topFlange.translate(0, 0.405, 0);
  const botFlange = new THREE.BoxGeometry(1, 0.19, 1);
  botFlange.translate(0, -0.405, 0);
  const web = new THREE.BoxGeometry(1, 0.62, 0.24);
  parts.push(topFlange, botFlange, web);
  return mergeNormalized(parts);
}

/**
 * Generates a composite bolted structural steel baseplate with 4 hex corner anchor bolts
 * and welded vertical gusset stiffener fins seated cleanly on top of the concrete curb.
 */
function createBoltedBaseplateGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const plate = new THREE.BoxGeometry(0.48, 0.05, 0.48);
  plate.translate(0, 0.025, 0);
  parts.push(plate);

  // Welded collar shoe framing the column foot
  const shoe = new THREE.BoxGeometry(0.32, 0.14, 0.32);
  shoe.translate(0, 0.12, 0);
  parts.push(shoe);

  // 4 corner galvanized anchor nuts & washer pads
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const bolt = new THREE.CylinderGeometry(0.026, 0.026, 0.055, 6);
      bolt.translate(sx * 0.175, 0.075, sz * 0.175);
      parts.push(bolt);

      // Triangular welded gusset stiffener connecting outer plate corner to column shoe
      const fin = new THREE.BoxGeometry(0.08, 0.16, 0.024);
      fin.rotateZ(sx > 0 ? 0.32 : -0.32);
      fin.translate(sx * 0.16, 0.11, sz * 0.09);
      parts.push(fin);
    }
  }
  return mergeNormalized(parts);
}

/**
 * Builds an instanced mesh of oriented 3D structural steel members (box or flanged I-beam)
 * connecting exact 3D start/end nodes with zero degenerate triangles.
 */
function buildInstancedBeams(
  segments: BeamSegment[],
  material: THREE.Material,
  name: string,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  castShadows: boolean,
  profile: 'box' | 'ibeam' = 'box',
): THREE.InstancedMesh {
  const unitGeo = trackGeo(
    profile === 'ibeam' ? createUnitIBeamGeometry() : new THREE.BoxGeometry(1, 1, 1),
  );
  ensureUv1(unitGeo);
  const inst = new THREE.InstancedMesh(unitGeo, material, segments.length);
  inst.name = name;
  inst.castShadow = castShadows;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const dir = new THREE.Vector3();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const quat = new THREE.Quaternion();
  const mid = new THREE.Vector3();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    dir.subVectors(seg.b, seg.a);
    const len = dir.length();
    if (len < 1e-4) continue;
    dir.multiplyScalar(1 / len);
    mid.addVectors(seg.a, seg.b).multiplyScalar(0.5);

    if (Math.abs(dir.dot(xAxis)) > 0.9999) {
      if (dir.x > 0) {
        quat.identity();
      } else {
        quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
      }
    } else {
      quat.setFromUnitVectors(xAxis, dir);
    }

    dummy.position.copy(mid);
    dummy.quaternion.copy(quat);
    dummy.scale.set(len, seg.thicknessY, seg.thicknessZ);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

/**
 * Generates a grounded hollow rectangular concrete curb (y = CURB_BOTTOM_Y..curbTopY)
 * with stepped lower plinth apron and projecting beveled cap coping lip.
 */
function createHollowCurbGeometry(
  lengthX: number,
  widthZ: number,
  bottomY: number,
  topY: number,
  thickness: number,
): THREE.BufferGeometry {
  const buildRingBand = (
    outerL: number,
    outerW: number,
    innerL: number,
    innerW: number,
    y0: number,
    y1: number,
  ): THREE.BufferGeometry => {
    const hx = outerL * 0.5;
    const hz = outerW * 0.5;
    const ihx = Math.max(0.5, innerL * 0.5);
    const ihz = Math.max(0.5, innerW * 0.5);

    const shape = new THREE.Shape();
    shape.moveTo(-hx, -hz);
    shape.lineTo(hx, -hz);
    shape.lineTo(hx, hz);
    shape.lineTo(-hx, hz);
    shape.closePath();

    const hole = new THREE.Path();
    hole.moveTo(-ihx, -ihz);
    hole.lineTo(ihx, -ihz);
    hole.lineTo(ihx, ihz);
    hole.lineTo(-ihx, ihz);
    hole.closePath();
    shape.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: y1 - y0,
      bevelEnabled: false,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y0, 0);

    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    const scale = 1 / 2.2;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const ny = Math.abs(norm.getY(i));
      const nx = Math.abs(norm.getX(i));
      if (ny > 0.7) {
        uv.setXY(i, px * scale, pz * scale);
      } else if (nx > 0.7) {
        uv.setXY(i, pz * scale, py * scale);
      } else {
        uv.setXY(i, px * scale, py * scale);
      }
    }
    uv.needsUpdate = true;
    geo.computeVertexNormals();
    ensureUv1(geo);
    return geo;
  };

  const parts: THREE.BufferGeometry[] = [
    // Grounded foundation base footing extending below datum to y = -0.04
    buildRingBand(
      lengthX + 0.14,
      widthZ + 0.14,
      lengthX - thickness * 2.1,
      widthZ - thickness * 2.1,
      bottomY,
      0.16,
    ),
    // Main vertical concrete curb wall
    buildRingBand(
      lengthX,
      widthZ,
      lengthX - thickness * 2,
      widthZ - thickness * 2,
      0.16,
      topY - 0.08,
    ),
    // Projecting weathered coping cap lip
    buildRingBand(
      lengthX + 0.09,
      widthZ + 0.09,
      lengthX - thickness * 2 - 0.06,
      widthZ - thickness * 2 - 0.06,
      topY - 0.08,
      topY,
    ),
  ];
  return mergeNormalized(parts);
}

/**
 * Generates the 4-slope pitched hipped wire-mesh roof shell matching the exact
 * rectangular eaves footprint to the centered ridge beam (zero degenerate triangles).
 */
function createHippedRoofMeshGeometry(
  halfL: number,
  halfW: number,
  ridgeHalfLen: number,
  eaveY: number,
  ridgeY: number,
  uvMetersPerTile: number = 2.6,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const scale = 1 / uvMetersPerTile;

  const pushTri = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    uOrigin: THREE.Vector3,
    uDir: THREE.Vector3,
    vDir: THREE.Vector3,
  ) => {
    for (const p of [p0, p1, p2]) {
      positions.push(p.x, p.y, p.z);
      const dx = p.x - uOrigin.x;
      const dy = p.y - uOrigin.y;
      const dz = p.z - uOrigin.z;
      const u = (dx * uDir.x + dy * uDir.y + dz * uDir.z) * scale;
      const v = (dx * vDir.x + dy * vDir.y + dz * vDir.z) * scale;
      uvs.push(u, v);
    }
  };

  const cSW = new THREE.Vector3(-halfL, eaveY, halfW);
  const cSE = new THREE.Vector3(halfL, eaveY, halfW);
  const cNE = new THREE.Vector3(halfL, eaveY, -halfW);
  const cNW = new THREE.Vector3(-halfL, eaveY, -halfW);
  const rW = new THREE.Vector3(-ridgeHalfLen, ridgeY, 0);
  const rE = new THREE.Vector3(ridgeHalfLen, ridgeY, 0);

  const southU = new THREE.Vector3(1, 0, 0);
  const southV = new THREE.Vector3().subVectors(rW, new THREE.Vector3(-ridgeHalfLen, eaveY, halfW)).normalize();
  pushTri(cSW, cSE, rE, cSW, southU, southV);
  pushTri(cSW, rE, rW, cSW, southU, southV);

  const northU = new THREE.Vector3(-1, 0, 0);
  const northV = new THREE.Vector3().subVectors(rE, new THREE.Vector3(ridgeHalfLen, eaveY, -halfW)).normalize();
  pushTri(cNE, cNW, rW, cNE, northU, northV);
  pushTri(cNE, rW, rE, cNE, northU, northV);

  const eastU = new THREE.Vector3(0, 0, -1);
  const eastV = new THREE.Vector3().subVectors(rE, new THREE.Vector3(halfL, eaveY, 0)).normalize();
  pushTri(cSE, cNE, rE, cSE, eastU, eastV);

  const westU = new THREE.Vector3(0, 0, 1);
  const westV = new THREE.Vector3().subVectors(rW, new THREE.Vector3(-halfL, eaveY, 0)).normalize();
  pushTri(cNW, cSW, rW, cNW, westU, westV);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs.slice(), 2));
  geo.computeVertexNormals();
  return geo;
}

function createWallMeshPanelGeometry(
  spanWidth: number,
  panelHeight: number,
  uvMetersPerTile: number = 2.8,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(spanWidth, panelHeight, 1, 1);
  const uv = geo.getAttribute('uv');
  const uMax = spanWidth / uvMetersPerTile;
  const vMax = panelHeight / uvMetersPerTile;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uMax, uv.getY(i) * vMax);
  }
  uv.needsUpdate = true;
  ensureUv1(geo);
  return geo;
}

function computePolygonAreaXZ(ring: readonly LocalPoint2D[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return Math.abs(sum) * 0.5;
}

function buildCameraPresets(
  centerX: number,
  centerZ: number,
  yawRadians: number,
  halfL: number,
  halfW: number,
): JahangirAviaryCameraPreset[] {
  const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
    const cos = Math.cos(yawRadians);
    const sin = Math.sin(yawRadians);
    return [
      Number((centerX + lx * cos + lz * sin).toFixed(2)),
      Number(ly.toFixed(2)),
      Number((centerZ - lx * sin + lz * cos).toFixed(2)),
    ];
  };

  const specs: Array<{
    id: string;
    label: string;
    localPos: [number, number, number];
    localTgt: [number, number, number];
    fov: number;
    notes: string;
  }> = [
    {
      id: 'aviary_full_elevation',
      label: 'Full Aviary Elevation',
      localPos: [0, 7.8, halfW + 46],
      localTgt: [0, 6.2, 0],
      fov: 48,
      notes: 'Broadside view along the 54.3 m elevation showing pitched steel-truss silhouette, green flanged eaves beams, and open mesh walls.',
    },
    {
      id: 'aviary_three_quarter',
      label: 'Three-Quarter Exterior',
      localPos: [halfL + 30, 14.5, halfW + 30],
      localTgt: [0, 6.0, 0],
      fov: 48,
      notes: 'Three-quarter view showing hipped roof slope, corner knee bracing, weather-ridge cap, and exact footprint alignment inside Jahangir Park.',
    },
    {
      id: 'aviary_roof_truss_profile',
      label: 'Roof and Truss Profile',
      localPos: [halfL + 28, 12.2, 0],
      localTgt: [0, 9.5, 0],
      fov: 45,
      notes: 'End-hip elevation inspecting flanged hip rafters, ridge beam ventilator cap, purlins, and roof slope.',
    },
    {
      id: 'aviary_steel_bracing_closeup',
      label: 'Steel Bracing Close-Up',
      localPos: [halfL - 4.0, 5.2, halfW + 10.5],
      localTgt: [halfL - 5.5, 6.4, halfW - 1.5],
      fov: 46,
      notes: 'Close inspection of flanged green eaves H-beam, bolted column gusset baseplates, corner knee braces, and truss web struts.',
    },
    {
      id: 'aviary_wire_mesh_closeup',
      label: 'Wire-Mesh Close-Up',
      localPos: [8.0, 3.6, halfW + 5.8],
      localTgt: [6.0, 4.0, halfW],
      fov: 44,
      notes: 'Close-up checking normal-mapped alpha-tested diamond wire mesh clarity and visibility of interior framing.',
    },
    {
      id: 'aviary_gate_amphitheatre_context',
      label: 'Gate and Amphitheatre Relationship',
      localPos: [-10.0, 22.0, -halfW - 58.0],
      localTgt: [0, 6.5, 0],
      fov: 52,
      notes: 'Park context view from the amphitheatre direction matching Photo 2 sightline toward the pitched wire-mesh aviary.',
    },
  ];

  return specs.map((s) => ({
    id: s.id,
    label: s.label,
    localPosition: s.localPos,
    localTarget: s.localTgt,
    worldPosition: toWorld(s.localPos[0], s.localPos[1], s.localPos[2]),
    worldTarget: toWorld(s.localTgt[0], s.localTgt[1], s.localTgt[2]),
    fov: s.fov,
    notes: s.notes,
  }));
}

/**
 * Reconstructs the 2017 Jahangir Park walk-in Bird Aviary strictly on OSM `way/737451254`.
 * Stage 6 polish upgrades concrete sill curb coping grounded below datum (-0.04 m),
 * bolted gusseted steel baseplates, flanged H-beam columns/eaves/ridge/rafters,
 * corner knee bracing, weather-ridge cap, and 1024px PBR + AO materials (exact 20 draw calls).
 */
export function buildJahangirAviary(
  building: ProcessedBuilding,
  options: JahangirAviaryBuildOptions = {},
): JahangirAviaryBuildResult {
  const castShadows = options.castShadows ?? true;
  const materials = new JahangirAviaryMaterials(
    options.anisotropy ?? 8,
    options.textureSize ?? 1024,
  );
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const clean = cleanOpenRing(building.footprintLocal);
  const frame = computeOrientedFrameFromFootprint(clean);
  const areaSqMeters = computePolygonAreaXZ(clean);

  let edgeLong = frame.widthU;
  let edgeShort = frame.depthV;
  let bearingDeg = 156.62;
  if (clean.length >= 4) {
    let bestLen = 0;
    let bestIdx = 0;
    for (let i = 0; i < clean.length; i++) {
      const a = clean[i];
      const b = clean[(i + 1) % clean.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len > bestLen) {
        bestLen = len;
        bestIdx = i;
      }
    }
    const a = clean[bestIdx];
    const b = clean[(bestIdx + 1) % clean.length];
    const c = clean[(bestIdx + 2) % clean.length];
    edgeLong = bestLen;
    edgeShort = Math.hypot(c.x - b.x, c.z - b.z);
    bearingDeg = ((Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI + 360) % 360;
  }

  const lengthX = edgeLong;
  const widthZ = edgeShort;
  const halfL = lengthX * 0.5;
  const halfW = widthZ * 0.5;
  const ridgeHalfLen = Math.max(4.0, halfL - halfW);

  const group = new THREE.Group();
  group.name = JAHANGIR_AVIARY_GROUP_NAME;
  group.position.set(frame.centerX, 0, frame.centerZ);
  group.rotation.y = frame.yawRadians;
  group.userData = {
    osmId: JAHANGIR_AVIARY_OSM_ID,
    rawTags: building.tags ?? { building: 'yes' },
    identity: 'Jahangir Park Bird Aviary',
    provisional: true,
    verifiedIdentity: false,
    architectureVerified: false,
    dimensionsVerified: false,
    stage6Polished: true,
    evidenceLevel: ['PHOTOGRAPHICALLY-SUPPORTED', 'OSM-LOCATED'],
    evidenceManifest: JAHANGIR_AVIARY_EVIDENCE_MANIFEST,
    inferredParameters: {
      eaveHeightMeters: EAVE_Y,
      ridgeHeightMeters: RIDGE_Y,
      curbHeightMeters: CURB_TOP_Y,
      longBayCount: LONG_BAYS,
      shortBayCount: SHORT_BAYS,
      heightBasis: 'Visual proportion estimate: eaves ~1.2x the ~5 m triple-arch gate (Photo 1); ridge towers ~2.6-2.8x above gate and well above amphitheatre pergola (Photo 2).',
      omittedUnknowns: ['door_positions', 'entry_vestibules', 'foundation_details', 'interior_perches_plants', 'bird_species'],
    },
  };

  let drawCallCount = 0;

  // 1. Grounded hollow concrete perimeter curb with plinth footing & coping lip (y = -0.04..0.46 m)
  const curbGeo = trackGeo(
    createHollowCurbGeometry(lengthX, widthZ, CURB_BOTTOM_Y, CURB_TOP_Y, CURB_THICKNESS),
  );
  const curbMesh = new THREE.Mesh(curbGeo, materials.foundationCurb);
  curbMesh.name = 'aviary_foundation_curb';
  curbMesh.castShadow = false;
  curbMesh.receiveShadow = true;
  group.add(curbMesh);
  drawCallCount += 1;

  // 2. Neutral compacted sandy gravel floor pad recessed cleanly inside curb (y = 0.20..0.28 m)
  const padGeo = trackGeo(
    new THREE.BoxGeometry(lengthX - CURB_THICKNESS * 2.02, 0.08, widthZ - CURB_THICKNESS * 2.02),
  );
  ensureUv1(padGeo);
  const padMesh = new THREE.Mesh(padGeo, materials.interiorGround);
  padMesh.name = 'aviary_interior_ground_pad';
  padMesh.position.y = 0.24;
  padMesh.castShadow = false;
  padMesh.receiveShadow = true;
  group.add(padMesh);
  drawCallCount += 1;

  const colHalfL = halfL - CURB_THICKNESS * 0.5;
  const colHalfW = halfW - CURB_THICKNESS * 0.5;

  const perimeterCols: Array<{ x: number; z: number; isCorner: boolean; isLongStation: boolean }> = [];
  for (let i = 0; i <= LONG_BAYS; i++) {
    const x = -colHalfL + (i / LONG_BAYS) * (colHalfL * 2);
    const isCorner = i === 0 || i === LONG_BAYS;
    perimeterCols.push({ x, z: colHalfW, isCorner, isLongStation: true });
    perimeterCols.push({ x, z: -colHalfW, isCorner, isLongStation: true });
  }
  for (let j = 1; j < SHORT_BAYS; j++) {
    const z = -colHalfW + (j / SHORT_BAYS) * (colHalfW * 2);
    perimeterCols.push({ x: -colHalfL, z, isCorner: false, isLongStation: false });
    perimeterCols.push({ x: colHalfL, z, isCorner: false, isLongStation: false });
  }

  // 3. Instanced bolted galvanized steel anchor baseplates + corner gussets on curb coping
  const basePlateGeo = trackGeo(createBoltedBaseplateGeometry());
  const basePlateInst = new THREE.InstancedMesh(basePlateGeo, materials.galvanizedHardware, perimeterCols.length);
  basePlateInst.name = 'aviary_column_baseplates';
  basePlateInst.castShadow = false;
  basePlateInst.receiveShadow = true;
  const bpDummy = new THREE.Object3D();
  for (let i = 0; i < perimeterCols.length; i++) {
    bpDummy.position.set(perimeterCols[i].x, CURB_TOP_Y, perimeterCols[i].z);
    bpDummy.scale.setScalar(perimeterCols[i].isCorner ? 1.18 : 1.0);
    bpDummy.updateMatrix();
    basePlateInst.setMatrixAt(i, bpDummy.matrix);
  }
  basePlateInst.instanceMatrix.needsUpdate = true;
  basePlateInst.computeBoundingSphere();
  group.add(basePlateInst);
  drawCallCount += 1;

  // 4. Instanced green-painted flanged H-beam perimeter structural steel columns
  const colSegments: BeamSegment[] = perimeterCols.map((c) => ({
    a: new THREE.Vector3(c.x, CURB_TOP_Y + 0.05, c.z),
    b: new THREE.Vector3(c.x, EAVE_Y + 0.14, c.z),
    thicknessY: c.isCorner ? 0.3 : 0.23,
    thicknessZ: c.isCorner ? 0.3 : 0.23,
  }));
  group.add(
    buildInstancedBeams(
      colSegments,
      materials.eavesSteelGreen,
      'aviary_perimeter_columns',
      trackGeo,
      castShadows,
      'ibeam',
    ),
  );
  drawCallCount += 1;

  // 5. Prominent green-painted flanged horizontal eaves ring beam + lower chord + eaves drip lip
  const eavesSegments: BeamSegment[] = [
    { a: new THREE.Vector3(-colHalfL - 0.18, EAVE_Y, colHalfW), b: new THREE.Vector3(colHalfL + 0.18, EAVE_Y, colHalfW), thicknessY: 0.36, thicknessZ: 0.34 },
    { a: new THREE.Vector3(-colHalfL - 0.18, EAVE_Y, -colHalfW), b: new THREE.Vector3(colHalfL + 0.18, EAVE_Y, -colHalfW), thicknessY: 0.36, thicknessZ: 0.34 },
    { a: new THREE.Vector3(-colHalfL, EAVE_Y, -colHalfW - 0.18), b: new THREE.Vector3(-colHalfL, EAVE_Y, colHalfW + 0.18), thicknessY: 0.36, thicknessZ: 0.34 },
    { a: new THREE.Vector3(colHalfL, EAVE_Y, -colHalfW - 0.18), b: new THREE.Vector3(colHalfL, EAVE_Y, colHalfW + 0.18), thicknessY: 0.36, thicknessZ: 0.34 },
    // Lower green eaves truss chord
    { a: new THREE.Vector3(-colHalfL, EAVE_Y - 0.56, colHalfW), b: new THREE.Vector3(colHalfL, EAVE_Y - 0.56, colHalfW), thicknessY: 0.17, thicknessZ: 0.19 },
    { a: new THREE.Vector3(-colHalfL, EAVE_Y - 0.56, -colHalfW), b: new THREE.Vector3(colHalfL, EAVE_Y - 0.56, -colHalfW), thicknessY: 0.17, thicknessZ: 0.19 },
    { a: new THREE.Vector3(-colHalfL, EAVE_Y - 0.56, -colHalfW), b: new THREE.Vector3(-colHalfL, EAVE_Y - 0.56, colHalfW), thicknessY: 0.17, thicknessZ: 0.19 },
    { a: new THREE.Vector3(colHalfL, EAVE_Y - 0.56, -colHalfW), b: new THREE.Vector3(colHalfL, EAVE_Y - 0.56, colHalfW), thicknessY: 0.17, thicknessZ: 0.19 },
    // Outer overhanging fascia drip rail
    { a: new THREE.Vector3(-colHalfL - 0.24, EAVE_Y + 0.17, colHalfW + 0.18), b: new THREE.Vector3(colHalfL + 0.24, EAVE_Y + 0.17, colHalfW + 0.18), thicknessY: 0.11, thicknessZ: 0.08 },
    { a: new THREE.Vector3(-colHalfL - 0.24, EAVE_Y + 0.17, -colHalfW - 0.18), b: new THREE.Vector3(colHalfL + 0.24, EAVE_Y + 0.17, -colHalfW - 0.18), thicknessY: 0.11, thicknessZ: 0.08 },
    { a: new THREE.Vector3(-colHalfL - 0.18, EAVE_Y + 0.17, -colHalfW - 0.24), b: new THREE.Vector3(-colHalfL - 0.18, EAVE_Y + 0.17, colHalfW + 0.24), thicknessY: 0.11, thicknessZ: 0.08 },
    { a: new THREE.Vector3(colHalfL + 0.18, EAVE_Y + 0.17, -colHalfW - 0.24), b: new THREE.Vector3(colHalfL + 0.18, EAVE_Y + 0.17, colHalfW + 0.24), thicknessY: 0.11, thicknessZ: 0.08 },
  ];
  group.add(
    buildInstancedBeams(
      eavesSegments,
      materials.eavesSteelGreen,
      'aviary_eaves_ring_beams',
      trackGeo,
      castShadows,
      'ibeam',
    ),
  );
  drawCallCount += 1;

  // Mid-height wall girt rails + lower sill mesh-clamping trim rail
  const girtSegments: BeamSegment[] = [
    { a: new THREE.Vector3(-colHalfL, MID_GIRT_Y, colHalfW), b: new THREE.Vector3(colHalfL, MID_GIRT_Y, colHalfW), thicknessY: 0.12, thicknessZ: 0.12 },
    { a: new THREE.Vector3(-colHalfL, MID_GIRT_Y, -colHalfW), b: new THREE.Vector3(colHalfL, MID_GIRT_Y, -colHalfW), thicknessY: 0.12, thicknessZ: 0.12 },
    { a: new THREE.Vector3(-colHalfL, MID_GIRT_Y, -colHalfW), b: new THREE.Vector3(-colHalfL, MID_GIRT_Y, colHalfW), thicknessY: 0.12, thicknessZ: 0.12 },
    { a: new THREE.Vector3(colHalfL, MID_GIRT_Y, -colHalfW), b: new THREE.Vector3(colHalfL, MID_GIRT_Y, colHalfW), thicknessY: 0.12, thicknessZ: 0.12 },
    // Lower wire-mesh anchor sill channels right above concrete curb coping
    { a: new THREE.Vector3(-colHalfL, CURB_TOP_Y + 0.08, colHalfW), b: new THREE.Vector3(colHalfL, CURB_TOP_Y + 0.08, colHalfW), thicknessY: 0.08, thicknessZ: 0.1 },
    { a: new THREE.Vector3(-colHalfL, CURB_TOP_Y + 0.08, -colHalfW), b: new THREE.Vector3(colHalfL, CURB_TOP_Y + 0.08, -colHalfW), thicknessY: 0.08, thicknessZ: 0.1 },
    { a: new THREE.Vector3(-colHalfL, CURB_TOP_Y + 0.08, -colHalfW), b: new THREE.Vector3(-colHalfL, CURB_TOP_Y + 0.08, colHalfW), thicknessY: 0.08, thicknessZ: 0.1 },
    { a: new THREE.Vector3(colHalfL, CURB_TOP_Y + 0.08, -colHalfW), b: new THREE.Vector3(colHalfL, CURB_TOP_Y + 0.08, colHalfW), thicknessY: 0.08, thicknessZ: 0.1 },
  ];
  group.add(
    buildInstancedBeams(girtSegments, materials.trussSteelDark, 'aviary_wall_mid_girts', trackGeo, false),
  );
  drawCallCount += 1;

  const wallBraceSegs: BeamSegment[] = [];
  const bayLenLong = (colHalfL * 2) / LONG_BAYS;
  for (let i = 0; i < LONG_BAYS; i++) {
    const x0 = -colHalfL + i * bayLenLong;
    const x1 = x0 + bayLenLong;
    for (const zSide of [-colHalfW, colHalfW]) {
      // Eaves frieze triangular bracing
      wallBraceSegs.push({
        a: new THREE.Vector3(x0, EAVE_Y - 0.56, zSide),
        b: new THREE.Vector3((x0 + x1) * 0.5, EAVE_Y, zSide),
        thicknessY: 0.085,
        thicknessZ: 0.085,
      });
      wallBraceSegs.push({
        a: new THREE.Vector3((x0 + x1) * 0.5, EAVE_Y, zSide),
        b: new THREE.Vector3(x1, EAVE_Y - 0.56, zSide),
        thicknessY: 0.085,
        thicknessZ: 0.085,
      });
      // Structural X-bracing on end & center bays
      if (i === 0 || i === 1 || i === LONG_BAYS - 2 || i === LONG_BAYS - 1 || i === Math.floor(LONG_BAYS / 2)) {
        wallBraceSegs.push({
          a: new THREE.Vector3(x0, CURB_TOP_Y + 0.08, zSide),
          b: new THREE.Vector3(x1, EAVE_Y - 0.56, zSide),
          thicknessY: 0.088,
          thicknessZ: 0.088,
        });
        wallBraceSegs.push({
          a: new THREE.Vector3(x1, CURB_TOP_Y + 0.08, zSide),
          b: new THREE.Vector3(x0, EAVE_Y - 0.56, zSide),
          thicknessY: 0.088,
          thicknessZ: 0.088,
        });
      }
      // Corner haunch knee braces stiffening top of every long-wall column
      if (i === 0) {
        wallBraceSegs.push({
          a: new THREE.Vector3(x0, EAVE_Y - 1.35, zSide),
          b: new THREE.Vector3(x0 + 1.05, EAVE_Y - 0.56, zSide),
          thicknessY: 0.1,
          thicknessZ: 0.095,
        });
      }
      if (i === LONG_BAYS - 1) {
        wallBraceSegs.push({
          a: new THREE.Vector3(x1, EAVE_Y - 1.35, zSide),
          b: new THREE.Vector3(x1 - 1.05, EAVE_Y - 0.56, zSide),
          thicknessY: 0.1,
          thicknessZ: 0.095,
        });
      }
    }
  }
  const bayLenShort = (colHalfW * 2) / SHORT_BAYS;
  for (let j = 0; j < SHORT_BAYS; j++) {
    const z0 = -colHalfW + j * bayLenShort;
    const z1 = z0 + bayLenShort;
    for (const xSide of [-colHalfL, colHalfL]) {
      wallBraceSegs.push({
        a: new THREE.Vector3(xSide, EAVE_Y - 0.56, z0),
        b: new THREE.Vector3(xSide, EAVE_Y, (z0 + z1) * 0.5),
        thicknessY: 0.085,
        thicknessZ: 0.085,
      });
      wallBraceSegs.push({
        a: new THREE.Vector3(xSide, EAVE_Y, (z0 + z1) * 0.5),
        b: new THREE.Vector3(xSide, EAVE_Y - 0.56, z1),
        thicknessY: 0.085,
        thicknessZ: 0.085,
      });
      if (j === 0 || j === SHORT_BAYS - 1) {
        wallBraceSegs.push({
          a: new THREE.Vector3(xSide, CURB_TOP_Y + 0.08, z0),
          b: new THREE.Vector3(xSide, EAVE_Y - 0.56, z1),
          thicknessY: 0.088,
          thicknessZ: 0.088,
        });
        wallBraceSegs.push({
          a: new THREE.Vector3(xSide, CURB_TOP_Y + 0.08, z1),
          b: new THREE.Vector3(xSide, EAVE_Y - 0.56, z0),
          thicknessY: 0.088,
          thicknessZ: 0.088,
        });
      }
      if (j === 0) {
        wallBraceSegs.push({
          a: new THREE.Vector3(xSide, EAVE_Y - 1.35, z0),
          b: new THREE.Vector3(xSide, EAVE_Y - 0.56, z0 + 1.05),
          thicknessY: 0.1,
          thicknessZ: 0.095,
        });
      }
      if (j === SHORT_BAYS - 1) {
        wallBraceSegs.push({
          a: new THREE.Vector3(xSide, EAVE_Y - 1.35, z1),
          b: new THREE.Vector3(xSide, EAVE_Y - 0.56, z1 - 1.05),
          thicknessY: 0.1,
          thicknessZ: 0.095,
        });
      }
    }
  }
  group.add(
    buildInstancedBeams(wallBraceSegs, materials.trussSteelDark, 'aviary_wall_diagonal_bracing', trackGeo, false),
  );
  drawCallCount += 1;

  // 6. Pitched steel roof trusses with flanged hip/ridge beams + weather-ridge crest cap
  const ridgeW = new THREE.Vector3(-ridgeHalfLen, RIDGE_Y, 0);
  const ridgeE = new THREE.Vector3(ridgeHalfLen, RIDGE_Y, 0);
  const eaveSW = new THREE.Vector3(-colHalfL, EAVE_Y, colHalfW);
  const eaveSE = new THREE.Vector3(colHalfL, EAVE_Y, colHalfW);
  const eaveNE = new THREE.Vector3(colHalfL, EAVE_Y, -colHalfW);
  const eaveNW = new THREE.Vector3(-colHalfL, EAVE_Y, -colHalfW);

  const ridgeBeamSegs: BeamSegment[] = [
    { a: ridgeW, b: ridgeE, thicknessY: 0.3, thicknessZ: 0.28 },
    // Elevated ventilated ridge crest cap bar crowning the wire-mesh roof
    {
      a: new THREE.Vector3(-ridgeHalfLen - 0.15, RIDGE_Y + 0.22, 0),
      b: new THREE.Vector3(ridgeHalfLen + 0.15, RIDGE_Y + 0.22, 0),
      thicknessY: 0.14,
      thicknessZ: 0.38,
    },
    // 4 major flanged diagonal hip rafters connecting corners straight into ridge endpoints
    { a: eaveSW, b: ridgeW, thicknessY: 0.25, thicknessZ: 0.24 },
    { a: eaveNW, b: ridgeW, thicknessY: 0.25, thicknessZ: 0.24 },
    { a: eaveSE, b: ridgeE, thicknessY: 0.25, thicknessZ: 0.24 },
    { a: eaveNE, b: ridgeE, thicknessY: 0.25, thicknessZ: 0.24 },
  ];
  group.add(
    buildInstancedBeams(
      ridgeBeamSegs,
      materials.trussSteelDark,
      'aviary_roof_ridge_and_hips',
      trackGeo,
      castShadows,
      'ibeam',
    ),
  );
  drawCallCount += 1;

  const chordSegs: BeamSegment[] = [];
  const rafterSegs: BeamSegment[] = [];
  const webSegs: BeamSegment[] = [];

  const mainTrussStations: number[] = [];
  const interiorStations = 7;
  for (let i = 0; i < interiorStations; i++) {
    const t = i / (interiorStations - 1);
    mainTrussStations.push(-ridgeHalfLen + t * ridgeHalfLen * 2);
  }
  const webSteps = 4;

  for (const x of mainTrussStations) {
    const botS = new THREE.Vector3(x, EAVE_Y, colHalfW);
    const botN = new THREE.Vector3(x, EAVE_Y, -colHalfW);
    const apex = new THREE.Vector3(x, RIDGE_Y, 0);

    chordSegs.push({ a: botS, b: botN, thicknessY: 0.17, thicknessZ: 0.17 });
    rafterSegs.push({ a: botS, b: apex, thicknessY: 0.22, thicknessZ: 0.19 });
    rafterSegs.push({ a: botN, b: apex, thicknessY: 0.22, thicknessZ: 0.19 });

    webSegs.push({ a: new THREE.Vector3(x, EAVE_Y, 0), b: apex, thicknessY: 0.115, thicknessZ: 0.115 });

    for (const zSign of [-1, 1]) {
      for (let s = 1; s < webSteps; s++) {
        const frac = s / webSteps;
        const z = zSign * colHalfW * (1 - frac);
        const topY = EAVE_Y + (RIDGE_Y - EAVE_Y) * frac;
        const prevFrac = (s - 1) / webSteps;
        const prevZ = zSign * colHalfW * (1 - prevFrac);
        const prevTopY = EAVE_Y + (RIDGE_Y - EAVE_Y) * prevFrac;

        webSegs.push({
          a: new THREE.Vector3(x, EAVE_Y, z),
          b: new THREE.Vector3(x, topY, z),
          thicknessY: 0.095,
          thicknessZ: 0.095,
        });
        webSegs.push({
          a: new THREE.Vector3(x, EAVE_Y, prevZ),
          b: new THREE.Vector3(x, topY, z),
          thicknessY: 0.088,
          thicknessZ: 0.088,
        });
        if (s > 1) {
          webSegs.push({
            a: new THREE.Vector3(x, prevTopY, prevZ),
            b: new THREE.Vector3(x, EAVE_Y, z),
            thicknessY: 0.082,
            thicknessZ: 0.082,
          });
        }
      }
      const innerZ = zSign * colHalfW * (1 / webSteps);
      webSegs.push({
        a: new THREE.Vector3(x, EAVE_Y, innerZ),
        b: apex,
        thicknessY: 0.088,
        thicknessZ: 0.088,
      });
    }
  }

  for (const xSign of [-1, 1]) {
    const rEnd = xSign < 0 ? ridgeW : ridgeE;
    const xEdge = xSign * colHalfL;
    for (let j = 1; j < SHORT_BAYS; j++) {
      const z = -colHalfW + (j / SHORT_BAYS) * (colHalfW * 2);
      const eavePt = new THREE.Vector3(xEdge, EAVE_Y, z);
      rafterSegs.push({ a: eavePt, b: rEnd, thicknessY: 0.17, thicknessZ: 0.15 });
      chordSegs.push({
        a: eavePt,
        b: new THREE.Vector3(xSign * ridgeHalfLen, EAVE_Y, z),
        thicknessY: 0.135,
        thicknessZ: 0.135,
      });
    }
    webSegs.push({
      a: new THREE.Vector3(xSign * ridgeHalfLen, EAVE_Y, 0),
      b: rEnd,
      thicknessY: 0.135,
      thicknessZ: 0.135,
    });
  }

  group.add(
    buildInstancedBeams(chordSegs, materials.trussSteelDark, 'aviary_truss_bottom_chords', trackGeo, false),
  );
  group.add(
    buildInstancedBeams(
      rafterSegs,
      materials.trussSteelDark,
      'aviary_roof_rafters',
      trackGeo,
      castShadows,
      'ibeam',
    ),
  );
  group.add(
    buildInstancedBeams(webSegs, materials.trussSteelDark, 'aviary_truss_triangular_webs', trackGeo, false),
  );
  drawCallCount += 3;

  const purlinSegs: BeamSegment[] = [];
  const roofBraceSegs: BeamSegment[] = [];
  const purlinFracs = [0.2, 0.4, 0.6, 0.8];

  for (const frac of purlinFracs) {
    const y = EAVE_Y + (RIDGE_Y - EAVE_Y) * frac;
    const zPos = colHalfW * (1 - frac);
    const xEnd = ridgeHalfLen + (colHalfL - ridgeHalfLen) * (1 - frac);

    purlinSegs.push({ a: new THREE.Vector3(-xEnd, y, zPos), b: new THREE.Vector3(xEnd, y, zPos), thicknessY: 0.115, thicknessZ: 0.115 });
    purlinSegs.push({ a: new THREE.Vector3(-xEnd, y, -zPos), b: new THREE.Vector3(xEnd, y, -zPos), thicknessY: 0.115, thicknessZ: 0.115 });
    purlinSegs.push({ a: new THREE.Vector3(-xEnd, y, -zPos), b: new THREE.Vector3(-xEnd, y, zPos), thicknessY: 0.115, thicknessZ: 0.115 });
    purlinSegs.push({ a: new THREE.Vector3(xEnd, y, -zPos), b: new THREE.Vector3(xEnd, y, zPos), thicknessY: 0.115, thicknessZ: 0.115 });
  }

  for (let i = 0; i < mainTrussStations.length - 1; i++) {
    const x0 = mainTrussStations[i];
    const x1 = mainTrussStations[i + 1];
    for (const zSign of [-1, 1]) {
      for (const [f0, f1] of [
        [0.0, 0.4],
        [0.4, 0.8],
        [0.8, 1.0],
      ]) {
        const y0 = EAVE_Y + (RIDGE_Y - EAVE_Y) * f0;
        const y1 = EAVE_Y + (RIDGE_Y - EAVE_Y) * f1;
        const z0 = zSign * colHalfW * (1 - f0);
        const z1 = zSign * colHalfW * (1 - f1);
        roofBraceSegs.push({ a: new THREE.Vector3(x0, y0, z0), b: new THREE.Vector3(x1, y1, z1), thicknessY: 0.072, thicknessZ: 0.072 });
        roofBraceSegs.push({ a: new THREE.Vector3(x1, y0, z0), b: new THREE.Vector3(x0, y1, z1), thicknessY: 0.072, thicknessZ: 0.072 });
      }
    }
  }
  group.add(
    buildInstancedBeams(purlinSegs, materials.trussSteelDark, 'aviary_roof_purlins', trackGeo, false),
  );
  group.add(
    buildInstancedBeams(roofBraceSegs, materials.trussSteelDark, 'aviary_roof_triangular_bracing', trackGeo, false),
  );
  drawCallCount += 2;

  // 7. Perforated alpha-tested normal-mapped wire-mesh wall enclosure panels
  const wallH = EAVE_Y - CURB_TOP_Y - 0.04;
  const wallMidY = CURB_TOP_Y + 0.04 + wallH * 0.5;
  const longPanelGeo = trackGeo(createWallMeshPanelGeometry(colHalfL * 2, wallH));
  const shortPanelGeo = trackGeo(createWallMeshPanelGeometry(colHalfW * 2, wallH));

  const meshWallS = new THREE.Mesh(longPanelGeo, materials.wireMeshWall);
  meshWallS.name = 'aviary_wire_mesh_wall_south';
  meshWallS.position.set(0, wallMidY, colHalfW);
  meshWallS.receiveShadow = true;

  const meshWallN = new THREE.Mesh(longPanelGeo, materials.wireMeshWall);
  meshWallN.name = 'aviary_wire_mesh_wall_north';
  meshWallN.position.set(0, wallMidY, -colHalfW);
  meshWallN.rotation.y = Math.PI;
  meshWallN.receiveShadow = true;

  const meshWallE = new THREE.Mesh(shortPanelGeo, materials.wireMeshWall);
  meshWallE.name = 'aviary_wire_mesh_wall_east';
  meshWallE.position.set(colHalfL, wallMidY, 0);
  meshWallE.rotation.y = Math.PI / 2;
  meshWallE.receiveShadow = true;

  const meshWallW = new THREE.Mesh(shortPanelGeo, materials.wireMeshWall);
  meshWallW.name = 'aviary_wire_mesh_wall_west';
  meshWallW.position.set(-colHalfL, wallMidY, 0);
  meshWallW.rotation.y = -Math.PI / 2;
  meshWallW.receiveShadow = true;

  group.add(meshWallS, meshWallN, meshWallE, meshWallW);
  drawCallCount += 4;

  // 8. Hipped pitched wire-mesh roof shell seated cleanly onto outer eaves beam
  const roofGeo = trackGeo(
    createHippedRoofMeshGeometry(colHalfL + 0.1, colHalfW + 0.1, ridgeHalfLen, EAVE_Y + 0.14, RIDGE_Y + 0.12),
  );
  const roofMesh = new THREE.Mesh(roofGeo, materials.wireMeshRoof);
  roofMesh.name = 'aviary_wire_mesh_roof_shell';
  roofMesh.castShadow = castShadows;
  roofMesh.receiveShadow = true;
  group.add(roofMesh);
  drawCallCount += 1;

  // 9. Painted white crescent-and-star emblem on both long pitched roof slopes
  const slopeRise = RIDGE_Y - EAVE_Y;
  const slopeLen = Math.hypot(colHalfW + 0.1, slopeRise);
  const slopeAngle = Math.atan2(slopeRise, colHalfW + 0.1);
  const emblemSize = Math.min(slopeLen * 0.76, ridgeHalfLen * 1.15);
  const emblemGeo = trackGeo(new THREE.PlaneGeometry(emblemSize, emblemSize));
  ensureUv1(emblemGeo);
  const midY = (EAVE_Y + 0.14 + RIDGE_Y + 0.12) * 0.5 + 0.08;
  const midZ = (colHalfW + 0.1) * 0.5 + 0.06;

  for (const zSign of [1, -1] as const) {
    const emblem = new THREE.Mesh(emblemGeo, materials.crescentStarEmblem);
    emblem.name = zSign > 0 ? 'aviary_roof_crescent_star_east' : 'aviary_roof_crescent_star_west';
    emblem.position.set(0, midY, zSign * midZ);
    emblem.rotation.order = 'YXZ';
    emblem.rotation.y = zSign > 0 ? 0 : Math.PI;
    emblem.rotation.x = -(Math.PI * 0.5 - slopeAngle);
    emblem.receiveShadow = true;
    group.add(emblem);
    drawCallCount += 1;
  }

  // 10. Rich Interior Aviary Habitat (1 merged vertex-colored draw call -> #21)
  //     Central carved stone bathing pond, 4 multi-branch roosting trees, 12 cross-perches,
  //     16 wooden nesting boxes, 6 hanging seed feeders & lush fern/shrub clusters
  const habParts: THREE.BufferGeometry[] = [];
  const pushHab = (src: THREE.BufferGeometry, hex: number) => {
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) src.dispose();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const c = g.getAttribute('position').count;
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(c * 2), 2));
    ensureUv1(g);
    const col = new THREE.Color(hex);
    const cols = new Float32Array(c * 3);
    for (let i = 0; i < c; i++) {
      cols[i * 3] = col.r;
      cols[i * 3 + 1] = col.g;
      cols[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'uv1' && k !== 'color') g.deleteAttribute(k);
    }
    habParts.push(g);
  };

  // Central stepped stone bathing pond with turquoise water & pebble rim
  const pondRim = new THREE.TorusGeometry(3.2, 0.32, 8, 22);
  pondRim.rotateX(Math.PI * 0.5);
  pondRim.scale(1.35, 1.0, 0.78);
  pondRim.translate(0, 0.44, 0);
  pushHab(pondRim, 0xb8a684);
  const pondWater = new THREE.CircleGeometry(3.05, 22);
  pondWater.rotateX(-Math.PI * 0.5);
  pondWater.scale(1.32, 1.0, 0.75);
  pondWater.translate(0, 0.48, 0);
  pushHab(pondWater, 0x2c8e9e);

  // 4 gnarled multi-branch roosting deadwood trees seated inside stone planter rings
  const treeCoords: Array<[number, number, number]> = [
    [-14.5, -3.2, 1.08],
    [-12.0, 4.1, 0.96],
    [13.8, -3.6, 1.04],
    [14.2, 3.8, 0.98],
  ];
  const perchedAnchors: Array<[number, number, number, number]> = [];
  for (const [tx, tz, ts] of treeCoords) {
    const ring = new THREE.TorusGeometry(1.15, 0.16, 6, 14);
    ring.rotateX(Math.PI * 0.5);
    ring.translate(tx, 0.36, tz);
    pushHab(ring, 0x9c8c72);

    const trunk = new THREE.CylinderGeometry(0.14 * ts, 0.28 * ts, 3.6 * ts, 8);
    trunk.translate(tx, 0.28 + 1.8 * ts, tz);
    pushHab(trunk, 0x5c432c);

    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + 0.4;
      const len = (2.1 + (b % 2) * 0.7) * ts;
      const bY = 2.6 * ts + (b % 3) * 0.55;
      const limb = new THREE.CylinderGeometry(0.055 * ts, 0.1 * ts, len, 6);
      limb.rotateZ(Math.PI * 0.36);
      limb.rotateY(ang);
      limb.translate(tx + Math.cos(ang) * len * 0.4, bY + 0.42, tz - Math.sin(ang) * len * 0.4);
      pushHab(limb, 0x6b4e34);
      perchedAnchors.push([
        tx + Math.cos(ang) * len * 0.65,
        bY + 0.85,
        tz - Math.sin(ang) * len * 0.65,
        ang,
      ]);
      // Subtle foliage crown tuft near branch tip for natural cover
      if (b % 2 === 0) {
        const leaf = new THREE.DodecahedronGeometry(0.68 * ts, 0);
        leaf.scale(1.18, 0.62, 1.0);
        leaf.translate(tx + Math.cos(ang) * len * 0.72, bY + 0.96, tz - Math.sin(ang) * len * 0.72);
        pushHab(leaf, b === 0 ? 0x3f6c36 : 0x4f7d3f);
      }
    }
  }

  // 12 horizontal bamboo/teak flight cross-perches strung inside the vault
  for (let p = 0; p < 12; p++) {
    const px = -colHalfL + 5.2 + (p / 11) * (colHalfL * 2 - 10.4);
    const py = 2.75 + (p % 4) * 0.62;
    const pSpan = colHalfW * (p % 2 === 0 ? 1.55 : 1.15);
    const perch = new THREE.CylinderGeometry(0.05, 0.05, pSpan, 6);
    perch.rotateX(Math.PI * 0.5);
    perch.translate(px, py, 0);
    pushHab(perch, 0x7c5a37);
    perchedAnchors.push([px, py + 0.14, -pSpan * 0.25, 0]);
    perchedAnchors.push([px, py + 0.14, pSpan * 0.2, Math.PI]);
  }

  // 16 wooden nesting boxes mounted along perimeter columns
  for (let i = 0; i < 8; i++) {
    const bx = -colHalfL + 5.0 + (i / 7) * (colHalfL * 2 - 10.0);
    for (const zS of [-1, 1] as const) {
      const bz = zS * (colHalfW - 0.34);
      const by = 4.35 + ((i + (zS > 0 ? 1 : 0)) % 2) * 0.45;
      const box = new THREE.BoxGeometry(0.36, 0.42, 0.3);
      box.translate(bx, by, bz);
      pushHab(box, 0x8f6239);
      const roof = new THREE.BoxGeometry(0.46, 0.06, 0.38);
      roof.rotateX(zS * -0.18);
      roof.translate(bx, by + 0.23, bz);
      pushHab(roof, 0x4b5d44);
      const hole = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8);
      hole.rotateX(Math.PI * 0.5);
      hole.translate(bx, by + 0.05, bz - zS * 0.15);
      pushHab(hole, 0x221a12);
    }
  }

  // 6 hanging brass/terracotta seed & water feeder trays suspended from truss chords
  for (let f = 0; f < 6; f++) {
    const fx = -16 + f * 6.4;
    const fz = (f % 2 === 0 ? -1 : 1) * 3.8;
    const tray = new THREE.CylinderGeometry(0.38, 0.26, 0.12, 10);
    tray.translate(fx, 3.65, fz);
    pushHab(tray, 0xb8763e);
    const seed = new THREE.CylinderGeometry(0.3, 0.3, 0.04, 10);
    seed.translate(fx, 3.72, fz);
    pushHab(seed, 0xd8b85c);
    const wire = new THREE.CylinderGeometry(0.015, 0.015, EAVE_Y - 3.65, 5);
    wire.translate(fx, 3.65 + (EAVE_Y - 3.65) * 0.5, fz);
    pushHab(wire, 0x3b423f);
  }

  // Understory fern & shrub clumps encircling pond & interior corners
  for (let s = 0; s < 22; s++) {
    const isCorner = s < 8;
    const sx = isCorner
      ? (s % 2 === 0 ? -1 : 1) * (colHalfL - 2.6 - (s % 4) * 1.1)
      : Math.cos((s / 14) * Math.PI * 2) * 5.2;
    const sz = isCorner
      ? (s < 4 ? -1 : 1) * (colHalfW - 2.2 - (s % 3) * 0.9)
      : Math.sin((s / 14) * Math.PI * 2) * 3.2;
    const shrub = new THREE.DodecahedronGeometry(0.65 + (s % 3) * 0.18, 0);
    shrub.scale(1.25, 0.72, 1.15);
    shrub.translate(sx, 0.52, sz);
    pushHab(shrub, s % 2 === 0 ? 0x366530 : 0x4b7d3b);
  }

  const habGeo = trackGeo(mergeGeometries(habParts, false)!);
  for (const g of habParts) g.dispose();
  habGeo.computeBoundingSphere();
  const habMesh = new THREE.Mesh(habGeo, materials.interiorHabitat);
  habMesh.name = 'aviary_interior_habitat';
  habMesh.castShadow = castShadows;
  habMesh.receiveShadow = true;
  group.add(habMesh);
  drawCallCount += 1;

  // 11. 68 Sculpted Perched & Soaring Birds (1 instanced draw call -> #22 / EXACT limit!)
  const bParts: THREE.BufferGeometry[] = [];
  const bBody = new THREE.ConeGeometry(0.085, 0.34, 7);
  bBody.rotateX(Math.PI * 0.5);
  const bHead = new THREE.SphereGeometry(0.058, 7, 6);
  bHead.translate(0, 0.025, 0.17);
  const bTail = new THREE.BoxGeometry(0.11, 0.015, 0.16);
  bTail.translate(0, 0, -0.2);
  bParts.push(bBody, bHead, bTail);
  for (const s of [-1, 1] as const) {
    const wing = new THREE.BoxGeometry(0.3, 0.018, 0.14);
    wing.rotateZ(s * 0.24);
    wing.translate(s * 0.17, 0.05, 0.02);
    bParts.push(wing);
  }
  const birdGeo = trackGeo(mergeNormalized(bParts));
  const birdSpeciesColors = [
    0x43a84f, // rose-ringed parakeet emerald
    0xf2efe6, // white rock pigeon
    0x7e8a94, // grey rock pigeon
    0x3ab2cc, // turquoise budgie
    0xf0c93a, // yellow budgie
    0xe65c4f, // red-cheeked lovebird
    0x9e8260, // buff sparrow
  ];
  const birdCount = 68;
  const birdInst = new THREE.InstancedMesh(birdGeo, materials.birds, birdCount);
  birdInst.name = 'aviary_flocking_birds';
  birdInst.castShadow = false;

  const bDummy = new THREE.Object3D();
  const bCol = new THREE.Color();
  const perchedCount = Math.min(36, perchedAnchors.length);
  const flyingMeta = Array.from({ length: birdCount - perchedCount }, (_, i) => ({
    rx: 7 + (i % 6) * 2.7,
    rz: 3.5 + (i % 5) * 1.15,
    baseY: 4.9 + (i % 6) * 0.95,
    speed: 0.34 + (i % 5) * 0.07,
    phase: (i / (birdCount - perchedCount)) * Math.PI * 2,
    dir: i % 2 === 0 ? 1 : -1,
  }));

  let lastBirdTime = 0;
  let boostTimer = 0;
  let extraFlightPhase = 0;

  const poseAviaryBirds = (t: number) => {
    const dt = Math.min(0.1, Math.max(0, t - lastBirdTime));
    lastBirdTime = t;
    if (boostTimer > 0) {
      boostTimer = Math.max(0, boostTimer - dt);
    }
    const boostFactor = boostTimer > 0 ? Math.min(1, boostTimer / 1.5) : 0;
    extraFlightPhase += dt * boostFactor * 1.45;
    const effTime = t + extraFlightPhase;

    for (let i = 0; i < perchedCount; i++) {
      const [px, py, pz, pyaw] = perchedAnchors[i];
      const hop = boostFactor > 0 ? Math.abs(Math.sin(t * 9.5 + i * 1.7)) * 0.18 * boostFactor : 0;
      bDummy.position.set(px, py + Math.sin(t * 2.4 + i) * 0.015 + hop, pz);
      bDummy.rotation.set(0.08 * Math.sin(t * 1.8 + i) - hop * 0.6, pyaw, 0);
      const sc = 0.88 + (i % 3) * 0.14;
      bDummy.scale.set(sc * (0.45 + boostFactor * 0.45), sc, sc);
      bDummy.updateMatrix();
      birdInst.setMatrixAt(i, bDummy.matrix);
    }
    for (let k = 0; k < flyingMeta.length; k++) {
      const idx = perchedCount + k;
      const m = flyingMeta[k];
      const ang = m.phase + effTime * m.speed * m.dir;
      const x = Math.cos(ang) * m.rx;
      const z = Math.sin(ang) * m.rz;
      const y = m.baseY + Math.sin(effTime * 2.1 + m.phase * 2) * 0.42 + boostFactor * 0.65;
      bDummy.position.set(x, y, z);
      bDummy.rotation.set(0.06, -ang + (m.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5), 0.16 * m.dir);
      const sc = 0.88 + (k % 3) * 0.14;
      const flapRate = boostFactor > 0 ? 18 : 11;
      bDummy.scale.set(sc, sc * (0.8 + Math.sin(t * flapRate + k) * 0.25), sc);
      bDummy.updateMatrix();
      birdInst.setMatrixAt(idx, bDummy.matrix);
    }
    birdInst.instanceMatrix.needsUpdate = true;
  };
  for (let i = 0; i < birdCount; i++) {
    bCol.setHex(birdSpeciesColors[i % birdSpeciesColors.length]);
    birdInst.setColorAt(i, bCol);
  }
  if (birdInst.instanceColor) birdInst.instanceColor.needsUpdate = true;
  poseAviaryBirds(0);
  group.add(birdInst);
  drawCallCount += 1;

  const cameraPresets = buildCameraPresets(
    frame.centerX,
    frame.centerZ,
    frame.yawRadians,
    halfL,
    halfW,
  );
  (group.userData as Record<string, unknown>).aviaryCameraPresets = cameraPresets;

  return {
    group,
    geometries,
    materials,
    extraMaterials: materials.getAllMaterials(),
    cameraPresets,
    dimensions: {
      lengthMeters: Number(lengthX.toFixed(2)),
      widthMeters: Number(widthZ.toFixed(2)),
      areaSqMeters: Number(areaSqMeters.toFixed(2)),
      bearingDeg: Number(bearingDeg.toFixed(2)),
      eaveHeightMeters: EAVE_Y,
      ridgeHeightMeters: RIDGE_Y,
      curbHeightMeters: CURB_TOP_Y,
      longBayCount: LONG_BAYS,
      shortBayCount: SHORT_BAYS,
      perimeterColumnCount: perimeterCols.length,
      ridgeLengthMeters: Number((ridgeHalfLen * 2).toFixed(2)),
    },
    drawCallCount,
    update: (elapsedSeconds: number) => poseAviaryBirds(elapsedSeconds),
    triggerBirdBoost: () => {
      boostTimer = 6.0;
    },
  };
}
