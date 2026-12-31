import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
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

export interface Stage6BuildContext {
  parkMats: JahangirParkMaterials;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  uniqueName: (base: string) => string;
}

export interface Stage6StructuresResult {
  highMastTowerCount: number;
  kioskStallCount: number;
  utilityRoomPlaced: boolean;
  kioskTransforms?: Array<{ x: number; z: number; yaw: number }>;
  utilityCenter?: LocalPoint2D | null;
  occupiedPoints: LocalPoint2D[];
  nightLightAnchors: NightLightAnchor[];
  cameraPresets: JahangirParkCameraPreset[];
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
 * Generates a stepped octagonal concrete mast foundation plinth (local y = 0.0..0.58 m)
 * with lower footing, chamfered pedestal, raised grout cap, and corner anchor studs.
 */
function createHighMastPlinthGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lower = new THREE.CylinderGeometry(0.96, 1.06, 0.24, 8);
  lower.translate(0, 0.12, 0);
  parts.push(lower);
  const body = new THREE.CylinderGeometry(0.72, 0.88, 0.28, 8);
  body.translate(0, 0.38, 0);
  parts.push(body);
  const cap = new THREE.CylinderGeometry(0.58, 0.66, 0.06, 8);
  cap.translate(0, 0.55, 0);
  parts.push(cap);
  return mergeNormalized(parts);
}

/**
 * Generates a 16-sided tapered galvanized steel high-mast pole (local y = 0..18.2 m)
 * with thick bolted base flange, 3 sectional splice collars, service door bezel,
 * and apex winch cap.
 */
function createHighMastShaftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pole = new THREE.CylinderGeometry(0.14, 0.34, 18.2, 16, 4);
  pole.translate(0, 9.1, 0);
  parts.push(pole);

  // Heavy base anchor flange plate + 8 hex anchor bolts
  const flange = new THREE.CylinderGeometry(0.54, 0.56, 0.06, 12);
  flange.translate(0, 0.03, 0);
  parts.push(flange);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bolt = new THREE.CylinderGeometry(0.025, 0.025, 0.08, 6);
    bolt.translate(Math.cos(a) * 0.44, 0.08, Math.sin(a) * 0.44);
    parts.push(bolt);
  }

  // Lower recessed service hatch door box
  const hatch = new THREE.BoxGeometry(0.18, 0.82, 0.36);
  hatch.translate(-0.28, 1.35, 0);
  parts.push(hatch);

  // 3 bolted sectional splice flange rings
  const splices: Array<[number, number]> = [
    [6.1, 0.31],
    [12.0, 0.245],
    [17.4, 0.195],
  ];
  for (const [sy, sr] of splices) {
    const ring = new THREE.CylinderGeometry(sr, sr, 0.12, 14);
    ring.translate(0, sy, 0);
    parts.push(ring);
  }

  // Lightning arrestor spike finial above mast crown
  const finialCap = new THREE.CylinderGeometry(0.16, 0.18, 0.24, 10);
  finialCap.translate(0, 18.32, 0);
  parts.push(finialCap);
  const spike = new THREE.CylinderGeometry(0.015, 0.04, 1.25, 8);
  spike.translate(0, 19.04, 0);
  parts.push(spike);

  return mergeNormalized(parts);
}

/**
 * Generates a realistic twin-rail climbing safety ladder with 26 rungs and
 * 5 circular galvanized fall-arrest cage hoops running up the mast side.
 */
function createHighMastCagedLadderGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const railZ = 0.22;
  const railX = 0.38;
  for (const sz of [-1, 1] as const) {
    const rail = new THREE.BoxGeometry(0.045, 16.4, 0.045);
    rail.translate(railX, 9.2, sz * railZ);
    parts.push(rail);
  }
  const rungCount = 26;
  for (let i = 0; i < rungCount; i++) {
    const ry = 1.6 + (i / (rungCount - 1)) * 15.6;
    const rung = new THREE.BoxGeometry(0.036, 0.036, railZ * 2);
    rung.translate(railX, ry, 0);
    parts.push(rung);
  }
  // 5 safety hoop cages protecting climber from 4.5 m upward
  for (let h = 0; h < 5; h++) {
    const hy = 4.6 + h * 3.0;
    const hoop = new THREE.TorusGeometry(0.38, 0.024, 6, 14, Math.PI * 1.45);
    hoop.rotateX(Math.PI * 0.5);
    hoop.rotateY(-Math.PI * 0.72);
    hoop.translate(railX + 0.32, hy, 0);
    parts.push(hoop);
  }
  // Stand-off bracket struts tying ladder into tapered shaft
  for (const by of [2.4, 6.1, 10.0, 14.0, 17.0]) {
    const t = by / 18.2;
    const r = 0.34 - t * 0.2;
    const strutLen = Math.max(0.08, railX - r * 0.65);
    const strut = new THREE.BoxGeometry(strutLen, 0.05, 0.44);
    strut.translate(r * 0.65 + strutLen * 0.5, by, 0);
    parts.push(strut);
  }
  return mergeNormalized(parts);
}

/**
 * Generates a double-ring lattice luminaire crown headframe with 8 radial arms & winch box.
 */
function createHighMastCrownRingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const outerRing = new THREE.TorusGeometry(1.24, 0.065, 8, 24);
  outerRing.rotateX(Math.PI * 0.5);
  parts.push(outerRing);

  const innerRing = new THREE.TorusGeometry(0.92, 0.048, 8, 20);
  innerRing.rotateX(Math.PI * 0.5);
  innerRing.translate(0, 0.14, 0);
  parts.push(innerRing);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const arm = new THREE.BoxGeometry(1.16, 0.075, 0.075);
    arm.rotateY(-a);
    arm.translate(Math.cos(a) * 0.62, 0.04, Math.sin(a) * 0.62);
    parts.push(arm);

    const brace = new THREE.BoxGeometry(0.88, 0.045, 0.045);
    brace.rotateZ(0.28);
    brace.rotateY(-a);
    brace.translate(Math.cos(a) * 0.52, 0.18, Math.sin(a) * 0.52);
    parts.push(brace);
  }

  // Central pulley winch housing cap
  const hub = new THREE.CylinderGeometry(0.32, 0.28, 0.34, 10);
  hub.translate(0, 0.12, 0);
  parts.push(hub);

  return mergeNormalized(parts);
}

/**
 * Generates a detailed hooded die-cast stadium floodlight luminaire body with
 * rear cooling fins, yoke U-bracket, and glare visor hood.
 */
function createFloodlightHousingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.BoxGeometry(0.62, 0.24, 0.42);
  parts.push(body);
  // Glare visor hood framing front/top lip
  const visorTop = new THREE.BoxGeometry(0.64, 0.032, 0.2);
  visorTop.translate(0, 0.13, 0.25);
  parts.push(visorTop);
  for (const sx of [-1, 1] as const) {
    const visorSide = new THREE.BoxGeometry(0.03, 0.24, 0.16);
    visorSide.translate(sx * 0.305, 0.0, 0.24);
    parts.push(visorSide);
  }
  // Rear heat-sink fins
  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.BoxGeometry(0.035, 0.2, 0.1);
    fin.translate(f * 0.12, 0, -0.24);
    parts.push(fin);
  }
  // Mounting yoke U-bracket
  const yoke = new THREE.BoxGeometry(0.7, 0.05, 0.08);
  yoke.translate(0, 0.18, -0.05);
  parts.push(yoke);
  return mergeNormalized(parts);
}

/**
 * Generates a curved scalloped red-and-white striped canvas awning roof with
 * gently sagged slopes, stitched ridge cap, and scalloped 4-sided valance skirt.
 */
function createScallopedKioskAwningGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const spanW = 3.7;
  const slopeLen = 1.72;
  const buildSlope = (sideSign: 1 | -1) => {
    const segU = 10;
    const segV = 4;
    const g = new THREE.PlaneGeometry(spanW, slopeLen, segU, segV);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      // Slight fabric belly sag between rafters
      const vNorm = (y + slopeLen * 0.5) / slopeLen;
      const uWave = Math.sin(((x + spanW * 0.5) / spanW) * Math.PI * 10) * 0.016;
      const sag = -Math.sin(vNorm * Math.PI) * 0.035 + uWave;
      pos.setZ(i, sag);
    }
    pos.needsUpdate = true;
    g.rotateX(-Math.PI * 0.5 + sideSign * 0.42);
    g.translate(0, 2.74, sideSign * 0.72);
    g.computeVertexNormals();
    ensureUv1(g);
    parts.push(g);
  };
  buildSlope(1);
  buildSlope(-1);

  // Overhanging ridge cap fabric strip
  const ridgeCap = new THREE.BoxGeometry(spanW + 0.04, 0.06, 0.22);
  ridgeCap.translate(0, 3.09, 0);
  ensureUv1(ridgeCap);
  parts.push(ridgeCap);

  // Scalloped hanging valance strips on all 4 edges
  const buildValance = (len: number, posX: number, posZ: number, rotY: number) => {
    const val = new THREE.PlaneGeometry(len, 0.3, 18, 2);
    const pos = val.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      if (vy < 0) {
        const wave = Math.abs(Math.sin(((vx + len * 0.5) / len) * Math.PI * 10));
        pos.setY(i, vy + (1 - wave) * 0.085);
      }
    }
    pos.needsUpdate = true;
    val.rotateY(rotY);
    val.translate(posX, 2.26, posZ);
    val.computeVertexNormals();
    ensureUv1(val);
    parts.push(val);
  };
  buildValance(spanW, 0, 1.49, 0);
  buildValance(spanW, 0, -1.49, Math.PI);
  buildValance(2.98, 1.85, 0, Math.PI * 0.5);
  buildValance(2.98, -1.85, 0, -Math.PI * 0.5);

  return mergeNormalized(parts);
}

/**
 * Generates a paneled ochre masonry vendor kiosk counter base with recessed
 * front/side wainscoting bays, dark plinth skirt, and overhanging bullnose counter.
 */
function createKioskMasonryBaseGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const skirt = createBoxGeometryWorldUV(2.94, 0.16, 2.04, 0.55);
  skirt.translate(0, 0.08, 0);
  parts.push(skirt);

  const core = createBoxGeometryWorldUV(2.8, 0.72, 1.9, 0.45);
  core.translate(0, 0.52, 0);
  parts.push(core);

  // Corner pilasters framing front & side serving panels
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const p = createBoxGeometryWorldUV(0.24, 0.86, 0.24, 0.5);
      p.translate(sx * 1.32, 0.46, sz * 0.87);
      parts.push(p);
    }
  }
  // Recessed molding frames on front and back panels
  for (const sz of [-1, 1] as const) {
    const railTop = createBoxGeometryWorldUV(2.38, 0.09, 0.06, 0.5);
    railTop.translate(0, 0.8, sz * 0.965);
    const railBot = createBoxGeometryWorldUV(2.38, 0.09, 0.06, 0.5);
    railBot.translate(0, 0.22, sz * 0.965);
    const mullion = createBoxGeometryWorldUV(0.11, 0.58, 0.06, 0.5);
    mullion.translate(0, 0.51, sz * 0.965);
    parts.push(railTop, railBot, mullion);
  }
  // Dressed-stone bullnose overhanging counter ledge
  const counter = createBoxGeometryWorldUV(3.16, 0.1, 2.24, 0.55);
  counter.translate(0, 0.93, 0);
  parts.push(counter);

  return mergeNormalized(parts);
}

/**
 * Generates dark varnished teak corner posts, diagonal knee braces, rear shelving
 * backboard, fascia menu frame, rafters, and ridge purlin for the vendor kiosks.
 */
function createKioskTimberFrameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const post = createBoxGeometryWorldUV(0.12, 2.52, 0.12, 0.6);
      post.translate(sx * 1.32, 1.26, sz * 0.88);
      parts.push(post);

      const shoe = createBoxGeometryWorldUV(0.18, 0.14, 0.18, 0.6);
      shoe.translate(sx * 1.32, 0.07, sz * 0.88);
      parts.push(shoe);

      // Diagonal timber knee braces under eave beam
      const brace = createBoxGeometryWorldUV(0.55, 0.07, 0.07, 0.6);
      brace.rotateZ(sx > 0 ? 0.78 : -0.78);
      brace.translate(sx * 1.12, 2.18, sz * 0.88);
      parts.push(brace);
    }
  }
  // Perimeter eave beams & central ridge purlin
  for (const sz of [-1, 1] as const) {
    const beam = createBoxGeometryWorldUV(3.2, 0.11, 0.11, 0.55);
    beam.translate(0, 2.38, sz * 0.88);
    parts.push(beam);
  }
  for (const sx of [-1, 1] as const) {
    const tie = createBoxGeometryWorldUV(0.11, 0.11, 1.88, 0.55);
    tie.translate(sx * 1.32, 2.38, 0);
    parts.push(tie);
  }
  const ridge = createBoxGeometryWorldUV(3.52, 0.12, 0.1, 0.55);
  ridge.translate(0, 3.04, 0);
  parts.push(ridge);

  // Rear timber shelving backboard for snacks & jars
  const shelfBack = createBoxGeometryWorldUV(2.58, 1.05, 0.06, 0.55);
  shelfBack.translate(0, 1.5, -0.86);
  const shelfMid = createBoxGeometryWorldUV(2.54, 0.05, 0.28, 0.55);
  shelfMid.translate(0, 1.48, -0.72);
  parts.push(shelfBack, shelfMid);

  // Front fascia signboard frame bar
  const fascia = createBoxGeometryWorldUV(2.15, 0.24, 0.06, 0.55);
  fascia.translate(0, 2.15, 0.94);
  parts.push(fascia);

  return mergeNormalized(parts);
}

/**
 * Generates countertop steel chai samovar/urn, bottle crate, and display case frame
 * merged into one galvanized steel instanced draw call.
 */
function createKioskHardwarePropsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Chai tea urn/samovar on right side of serving counter
  const urnBase = new THREE.CylinderGeometry(0.16, 0.18, 0.08, 10);
  urnBase.translate(0.9, 1.02, 0.42);
  const urnBody = new THREE.CylinderGeometry(0.14, 0.14, 0.4, 10);
  urnBody.translate(0.9, 1.26, 0.42);
  const urnLid = new THREE.ConeGeometry(0.145, 0.1, 10);
  urnLid.translate(0.9, 1.51, 0.42);
  parts.push(urnBase, urnBody, urnLid);

  // Glass/steel snack display box frame on left side
  const caseBot = new THREE.BoxGeometry(0.76, 0.05, 0.44);
  caseBot.translate(-0.78, 1.0, 0.36);
  const caseTop = new THREE.BoxGeometry(0.76, 0.04, 0.44);
  caseTop.translate(-0.78, 1.38, 0.36);
  parts.push(caseBot, caseTop);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const cp = new THREE.BoxGeometry(0.03, 0.38, 0.03);
      cp.translate(-0.78 + sx * 0.36, 1.19, 0.36 + sz * 0.2);
      parts.push(cp);
    }
  }
  return mergeNormalized(parts);
}

/**
 * Builds the heritage-styled Park Utility / Pump & Electrical Room tucked cleanly
 * along the perimeter away from protected OSM buildings, gates, paths, and trees.
 */
function buildUtilityRoom(
  group: THREE.Group,
  sitePlan: JahangirParkSitePlan,
  isClearOfProtected: (pt: LocalPoint2D, mAviary: number, mAmphi: number, mNotch: number) => boolean,
  occupiedPoints: readonly LocalPoint2D[],
  ctx: Stage6BuildContext,
): { center: LocalPoint2D | null; nightAnchor: NightLightAnchor | null } {
  const { parkMats, castShadows, trackGeo, uniqueName } = ctx;
  const wallRing = sitePlan.wallRing;
  const frame = sitePlan.parkFrame;

  // Prefer quiet perimeter corner near NW or NE lawn away from main gate sightlines
  const candidates: LocalPoint2D[] = [
    { x: frame.centerX - 88, z: frame.centerZ - 26 },
    { x: frame.centerX - 78, z: frame.centerZ - 40 },
    { x: frame.centerX + 42, z: frame.centerZ - 58 },
    { x: frame.centerX - 46, z: frame.centerZ + 48 },
    { x: frame.centerX + 68, z: frame.centerZ - 42 },
  ];

  let chosen: LocalPoint2D | null = null;
  for (const cand of candidates) {
    for (const [ox, oz] of [
      [0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [10, 6], [-10, -6], [12, -8],
    ] as const) {
      const pt = { x: cand.x + ox, z: cand.z + oz };
      if (!pointInPolygonXZ(pt, wallRing)) continue;
      if (distPointToRingXZ(pt, wallRing) < 5.2) continue;
      if (!isClearOfProtected(pt, 6.0, 5.5, 6.0)) continue;
      if (Math.hypot(pt.x - sitePlan.mackenzieCenter.x, pt.z - sitePlan.mackenzieCenter.z) < 20.0) continue;
      if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 11.0)) continue;
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 4.4)) continue;
      if (occupiedPoints.some((op) => Math.hypot(op.x - pt.x, op.z - pt.z) < 6.5)) continue;
      chosen = pt;
      break;
    }
    if (chosen) break;
  }

  if (!chosen) return { center: null, nightAnchor: null };

  const roomGroup = new THREE.Group();
  roomGroup.name = uniqueName('jehangir_utility_room_group');
  roomGroup.position.set(chosen.x, 0, chosen.z);
  roomGroup.rotation.y = frame.yawRadians;

  // Grounded concrete foundation plinth (y = 0.08..0.46 m — embedded cleanly inside 0.20 m turf slab!)
  const plinthParts: THREE.BufferGeometry[] = [];
  const pFoot = createBoxGeometryWorldUV(6.64, 0.2, 4.64, 0.45);
  pFoot.translate(0, 0.18, 0);
  const pTop = createBoxGeometryWorldUV(6.32, 0.2, 4.32, 0.45);
  pTop.translate(0, 0.36, 0);
  const stepApron = createBoxGeometryWorldUV(2.2, 0.18, 0.9, 0.5);
  stepApron.translate(0, 0.19, 2.52);
  plinthParts.push(pFoot, pTop, stepApron);
  const plinthMesh = new THREE.Mesh(
    trackGeo(mergeNormalized(plinthParts)),
    parkMats.concreteKerb,
  );
  plinthMesh.name = uniqueName('jehangir_utility_plinth');
  plinthMesh.receiveShadow = true;
  plinthMesh.castShadow = castShadows;
  roomGroup.add(plinthMesh);

  // Main weathered cream-ochre utility plaster body (y = 0.46..3.56 m)
  const wallGeo = trackGeo(createBoxGeometryWorldUV(5.8, 3.1, 3.8, 0.36));
  wallGeo.translate(0, 2.01, 0);
  ensureUv1(wallGeo);
  const wallMesh = new THREE.Mesh(wallGeo, parkMats.utilityPlaster);
  wallMesh.name = uniqueName('jehangir_utility_walls');
  wallMesh.castShadow = castShadows;
  wallMesh.receiveShadow = true;
  roomGroup.add(wallMesh);

  // Rusticated golden-ochre corner pilasters, damp-course band, lintels & stepped cornice parapet
  const trimParts: THREE.BufferGeometry[] = [];
  const dampCourse = createBoxGeometryWorldUV(5.96, 0.48, 3.96, 0.45);
  dampCourse.translate(0, 0.7, 0);
  trimParts.push(dampCourse);

  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const pilaster = createBoxGeometryWorldUV(0.46, 3.16, 0.46, 0.45);
      pilaster.translate(sx * 2.76, 2.04, sz * 1.76);
      trimParts.push(pilaster);
    }
  }
  const corniceBot = createBoxGeometryWorldUV(6.14, 0.16, 4.14, 0.42);
  corniceBot.translate(0, 3.56, 0);
  const corniceTop = createBoxGeometryWorldUV(6.38, 0.2, 4.38, 0.42);
  corniceTop.translate(0, 3.74, 0);
  const parapetLow = createBoxGeometryWorldUV(5.96, 0.34, 3.96, 0.42);
  parapetLow.translate(0, 4.01, 0);
  // Front door hood canopy & window lintels/sills
  const doorLintel = createBoxGeometryWorldUV(2.04, 0.16, 0.46, 0.5);
  doorLintel.translate(0, 2.66, 2.05);
  for (const sx of [-1, 1] as const) {
    const winLintel = createBoxGeometryWorldUV(1.22, 0.12, 0.24, 0.5);
    winLintel.translate(sx * 1.85, 2.38, 1.94);
    const winSill = createBoxGeometryWorldUV(1.16, 0.1, 0.22, 0.5);
    winSill.translate(sx * 1.85, 1.48, 1.94);
    trimParts.push(winLintel, winSill);
  }
  trimParts.push(corniceBot, corniceTop, parapetLow, doorLintel);
  const trimMesh = new THREE.Mesh(
    trackGeo(mergeNormalized(trimParts)),
    parkMats.ochreTrim,
  );
  trimMesh.name = uniqueName('jehangir_utility_trim_parapet');
  trimMesh.castShadow = castShadows;
  trimMesh.receiveShadow = true;
  roomGroup.add(trimMesh);

  // Bottle-green louvered steel double service doors + side security louver windows
  const steelParts: THREE.BufferGeometry[] = [];
  const doorFrame = createBoxGeometryWorldUV(1.66, 2.16, 0.12, 0.6);
  doorFrame.translate(0, 1.54, 1.91);
  steelParts.push(doorFrame);
  for (const sx of [-1, 1] as const) {
    const leaf = createBoxGeometryWorldUV(0.74, 2.02, 0.08, 0.6);
    leaf.translate(sx * 0.39, 1.53, 1.95);
    steelParts.push(leaf);
    // Louvered vent slats on each door leaf
    for (let s = 0; s < 5; s++) {
      const slat = new THREE.BoxGeometry(0.54, 0.06, 0.05);
      slat.rotateX(0.35);
      slat.translate(sx * 0.39, 0.92 + s * 0.18, 1.99);
      steelParts.push(slat);
    }
    // Side security louver window units
    const winFrame = createBoxGeometryWorldUV(1.02, 0.82, 0.1, 0.6);
    winFrame.translate(sx * 1.85, 1.92, 1.91);
    steelParts.push(winFrame);
    for (let l = 0; l < 4; l++) {
      const bar = new THREE.BoxGeometry(0.88, 0.05, 0.06);
      bar.rotateX(0.3);
      bar.translate(sx * 1.85, 1.66 + l * 0.17, 1.96);
      steelParts.push(bar);
    }
  }
  const doorMesh = new THREE.Mesh(
    trackGeo(mergeNormalized(steelParts)),
    parkMats.ironGreen,
  );
  doorMesh.name = uniqueName('jehangir_utility_doors_and_louvers');
  doorMesh.castShadow = castShadows;
  doorMesh.receiveShadow = true;
  roomGroup.add(doorMesh);

  // Galvanized rooftop water storage tank on steel stand + side electrical meter box & conduits
  const hwParts: THREE.BufferGeometry[] = [];
  const tankStand = new THREE.BoxGeometry(1.36, 0.1, 1.36);
  tankStand.translate(-1.35, 4.72, -0.35);
  hwParts.push(tankStand);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const leg = new THREE.BoxGeometry(0.09, 0.62, 0.09);
      leg.translate(-1.35 + sx * 0.56, 4.42, -0.35 + sz * 0.56);
      hwParts.push(leg);
    }
  }
  const tankBody = new THREE.CylinderGeometry(0.62, 0.62, 1.35, 16);
  tankBody.translate(-1.35, 5.44, -0.35);
  const tankLid = new THREE.CylinderGeometry(0.24, 0.28, 0.14, 12);
  tankLid.translate(-1.35, 6.18, -0.35);
  hwParts.push(tankBody, tankLid);

  // Side exhaust hood + electrical meter cabinet & vertical conduits
  const meterBox = new THREE.BoxGeometry(0.18, 0.72, 0.56);
  meterBox.translate(2.98, 1.85, 0.4);
  const conduitA = new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8);
  conduitA.translate(2.95, 1.15, 0.25);
  const conduitB = new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8);
  conduitB.translate(2.95, 2.65, 0.52);
  const exhaust = new THREE.BoxGeometry(0.65, 0.52, 0.48);
  exhaust.translate(1.55, 4.44, 0.45);
  hwParts.push(meterBox, conduitA, conduitB, exhaust);

  const hwMesh = new THREE.Mesh(
    trackGeo(mergeNormalized(hwParts)),
    parkMats.galvanizedSteel,
  );
  hwMesh.name = uniqueName('jehangir_utility_hardware_and_tank');
  hwMesh.castShadow = castShadows;
  hwMesh.receiveShadow = true;
  roomGroup.add(hwMesh);

  // Exterior bulkhead night light centered above double service doors
  const bulbGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.14, 0.12));
  bulbGeo.translate(0, 2.86, 1.98);
  ensureUv1(bulbGeo);
  const bulbMesh = new THREE.Mesh(bulbGeo, parkMats.lampGlow);
  bulbMesh.name = uniqueName('jehangir_utility_bulkhead_light');
  roomGroup.add(bulbMesh);

  group.add(roomGroup);

  const cosY = Math.cos(frame.yawRadians);
  const sinY = Math.sin(frame.yawRadians);
  const nightAnchor: NightLightAnchor = {
    x: chosen.x + 2.4 * sinY,
    y: 2.86,
    z: chosen.z + 2.4 * cosY,
    colorHex: 0xffd08a,
    maxIntensity: 22,
    distance: 20,
  };

  return { center: chosen, nightAnchor };
}

/**
 * Builds Stage 6 showcase park structures:
 * 1) 5 High-Mast Stadium Floodlight Towers (stepped plinth, flange pole, caged ladder, double-ring crown, 8 hooded luminaires)
 * 2) 3 Red-and-White Striped Heritage Vendor Kiosks (paneled masonry base, teak knee-braced frame, scalloped canvas awning, counter props)
 * 3) 1 Grounded Heritage Park Utility / Pump & Electrical Room (pilasters, louvered steel doors, meter cabinet, rooftop tank)
 */
export function buildShowcaseParkStructures(
  group: THREE.Group,
  sitePlan: JahangirParkSitePlan,
  mainGate: ParkGateSpec | undefined,
  treePositions: readonly LocalPoint2D[],
  palmPositions: readonly LocalPoint2D[],
  isClearOfProtected: (pt: LocalPoint2D, mAviary: number, mAmphi: number, mNotch: number) => boolean,
  ctx: Stage6BuildContext,
): Stage6StructuresResult {
  const { parkMats, castShadows, trackGeo, uniqueName } = ctx;
  const wallRing = sitePlan.wallRing;
  const frame = sitePlan.parkFrame;
  const nightLightAnchors: NightLightAnchor[] = [];

  // ---------------------------------------------------------------------------
  // 1. 5 High-Mast Stadium Floodlight Towers
  // ---------------------------------------------------------------------------
  const mastCandidates: LocalPoint2D[] = [
    { x: frame.centerX - 66, z: frame.centerZ + 4 },
    { x: sitePlan.amphitheatreCentroid.x - 24, z: sitePlan.amphitheatreCentroid.z - 18 },
    { x: frame.centerX + 54, z: frame.centerZ + 32 },
    { x: frame.centerX + 58, z: frame.centerZ - 28 },
    { x: frame.centerX - 18, z: frame.centerZ - 42 },
  ];
  const mastPositions: LocalPoint2D[] = [];
  for (const cand of mastCandidates) {
    for (const [ox, oz] of [
      [0, 0], [5, 0], [-5, 0], [0, 5], [0, -5], [8, 6], [-8, -6], [10, -4], [-10, 4],
    ] as const) {
      const pt = { x: cand.x + ox, z: cand.z + oz };
      if (!pointInPolygonXZ(pt, wallRing)) continue;
      if (distPointToRingXZ(pt, wallRing) < 3.2) continue;
      if (!isClearOfProtected(pt, 3.0, 2.5, 3.2)) continue;
      if (Math.hypot(pt.x - sitePlan.mackenzieCenter.x, pt.z - sitePlan.mackenzieCenter.z) < 15.0) continue;
      if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 6.5)) continue;
      if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 1.0)) continue;
      if (mastPositions.some((mp) => Math.hypot(mp.x - pt.x, mp.z - pt.z) < 28)) continue;
      mastPositions.push(pt);
      break;
    }
  }

  if (mastPositions.length > 0) {
    const nM = mastPositions.length;
    const mPlinthGeo = trackGeo(createHighMastPlinthGeometry());
    const mShaftGeo = trackGeo(createHighMastShaftGeometry());
    const mLadderGeo = trackGeo(createHighMastCagedLadderGeometry());
    const mRingGeo = trackGeo(createHighMastCrownRingGeometry());
    const mFixGeo = trackGeo(createFloodlightHousingGeometry());
    const mLensGeo = trackGeo(new THREE.PlaneGeometry(0.52, 0.2));
    ensureUv1(mLensGeo);

    const mPlinthI = new THREE.InstancedMesh(mPlinthGeo, parkMats.concreteKerb, nM);
    const mShaftI = new THREE.InstancedMesh(mShaftGeo, parkMats.galvanizedSteel, nM);
    const mLadderI = new THREE.InstancedMesh(mLadderGeo, parkMats.galvanizedSteel, nM);
    const mRingI = new THREE.InstancedMesh(mRingGeo, parkMats.galvanizedSteel, nM);
    const mFixI = new THREE.InstancedMesh(mFixGeo, parkMats.pergolaDarkSteel, nM * 8);
    const mLensI = new THREE.InstancedMesh(mLensGeo, parkMats.floodlightLens, nM * 8);

    mPlinthI.name = uniqueName('jehangir_high_mast_plinths');
    mShaftI.name = uniqueName('jehangir_high_mast_shafts');
    mLadderI.name = uniqueName('jehangir_high_mast_ladders');
    mRingI.name = uniqueName('jehangir_high_mast_crown_rings');
    mFixI.name = uniqueName('jehangir_high_mast_fixtures');
    mLensI.name = uniqueName('jehangir_high_mast_lenses');
    mShaftI.castShadow = castShadows;
    mPlinthI.receiveShadow = true;

    const mObj = new THREE.Object3D();
    mastPositions.forEach((mp, i) => {
      mObj.rotation.set(0, 0, 0);
      mObj.scale.set(1, 1, 1);
      mObj.position.set(mp.x, 0.14, mp.z); mObj.updateMatrix(); mPlinthI.setMatrixAt(i, mObj.matrix);
      mObj.position.set(mp.x, 0.72, mp.z); mObj.updateMatrix(); mShaftI.setMatrixAt(i, mObj.matrix);
      mObj.position.set(mp.x, 0.72, mp.z); mObj.updateMatrix(); mLadderI.setMatrixAt(i, mObj.matrix);
      mObj.position.set(mp.x, 18.85, mp.z); mObj.updateMatrix(); mRingI.setMatrixAt(i, mObj.matrix);

      for (let f = 0; f < 8; f++) {
        const ang = (f / 8) * Math.PI * 2;
        const fx = mp.x + Math.cos(ang) * 1.24;
        const fz = mp.z + Math.sin(ang) * 1.24;
        mObj.position.set(fx, 18.68, fz);
        mObj.rotation.set(0.55, -ang + Math.PI * 0.5, 0);
        mObj.updateMatrix();
        mFixI.setMatrixAt(i * 8 + f, mObj.matrix);

        mObj.position.set(fx + Math.cos(ang) * 0.12, 18.54, fz + Math.sin(ang) * 0.12);
        mObj.rotation.set(Math.PI * 0.5 + 0.35, -ang + Math.PI * 0.5, 0);
        mObj.updateMatrix();
        mLensI.setMatrixAt(i * 8 + f, mObj.matrix);
      }

      nightLightAnchors.push({
        x: mp.x,
        y: 18.4,
        z: mp.z,
        colorHex: 0xebf4ff,
        maxIntensity: 68,
        distance: 72,
      });
    });

    for (const inst of [mPlinthI, mShaftI, mLadderI, mRingI, mFixI, mLensI]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. 3 Heritage Red-and-White Striped Vendor Kiosk Stalls
  // ---------------------------------------------------------------------------
  const kioskTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  if (mainGate) {
    const inX = -mainGate.outX;
    const inZ = -mainGate.outZ;
    const sideX = -mainGate.outZ;
    const sideZ = mainGate.outX;
    const kYaw = Math.atan2(mainGate.outX, mainGate.outZ);
    for (let k = 0; k < 3; k++) {
      const along = 12.0 + k * 5.2;
      const lat = 13.5;
      for (const sSign of [1, -1] as const) {
        if (kioskTransforms.length >= 3) break;
        const pt = {
          x: mainGate.center.x + inX * along + sideX * lat * sSign,
          z: mainGate.center.z + inZ * along + sideZ * lat * sSign,
        };
        if (!pointInPolygonXZ(pt, wallRing)) continue;
        if (distPointToRingXZ(pt, wallRing) < 2.8) continue;
        if (!isClearOfProtected(pt, 3.0, 2.5, 3.0)) continue;
        if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 1.85)) continue;
        if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 3.4)) continue;
        if (palmPositions.some((pp) => Math.hypot(pt.x - pp.x, pt.z - pp.z) < 2.8)) continue;
        if (kioskTransforms.some((kt) => Math.hypot(kt.x - pt.x, kt.z - pt.z) < 4.5)) continue;
        kioskTransforms.push({ x: pt.x, z: pt.z, yaw: kYaw });
        break;
      }
    }
  }

  if (kioskTransforms.length > 0) {
    const nK = kioskTransforms.length;
    const kPadGeo = trackGeo(createBoxGeometryWorldUV(3.64, 0.14, 2.74, 0.5));
    const kBaseGeo = trackGeo(createKioskMasonryBaseGeometry());
    const kFrameGeo = trackGeo(createKioskTimberFrameGeometry());
    const kAwningGeo = trackGeo(createScallopedKioskAwningGeometry());
    const kPropsGeo = trackGeo(createKioskHardwarePropsGeometry());

    const kPadI = new THREE.InstancedMesh(kPadGeo, parkMats.concreteKerb, nK);
    const kBaseI = new THREE.InstancedMesh(kBaseGeo, parkMats.ochreTrim, nK);
    const kFrameI = new THREE.InstancedMesh(kFrameGeo, parkMats.boothTimber, nK);
    const kAwnI = new THREE.InstancedMesh(kAwningGeo, parkMats.kioskStripedCanopy, nK);
    const kPropsI = new THREE.InstancedMesh(kPropsGeo, parkMats.galvanizedSteel, nK);

    kPadI.name = uniqueName('jehangir_kiosk_pads');
    kBaseI.name = uniqueName('jehangir_kiosk_bases');
    kFrameI.name = uniqueName('jehangir_kiosk_frames');
    kAwnI.name = uniqueName('jehangir_kiosk_striped_awnings');
    kPropsI.name = uniqueName('jehangir_kiosk_counter_props');
    kAwnI.castShadow = castShadows;
    kAwnI.receiveShadow = true;
    kBaseI.castShadow = castShadows;
    kBaseI.receiveShadow = true;
    kFrameI.castShadow = castShadows;
    kPadI.receiveShadow = true;

    const kObj = new THREE.Object3D();
    kioskTransforms.forEach((kt, i) => {
      kObj.rotation.set(0, kt.yaw, 0);
      kObj.scale.set(1, 1, 1);
      kObj.position.set(kt.x, 0.2, kt.z); kObj.updateMatrix(); kPadI.setMatrixAt(i, kObj.matrix);
      kObj.position.set(kt.x, 0.27, kt.z); kObj.updateMatrix();
      kBaseI.setMatrixAt(i, kObj.matrix);
      kFrameI.setMatrixAt(i, kObj.matrix);
      kAwnI.setMatrixAt(i, kObj.matrix);
      kPropsI.setMatrixAt(i, kObj.matrix);
    });
    for (const inst of [kPadI, kBaseI, kFrameI, kAwnI, kPropsI]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Grounded Heritage Park Utility / Pump & Electrical Room
  // ---------------------------------------------------------------------------
  const occupiedPoints: LocalPoint2D[] = [
    ...treePositions,
    ...palmPositions,
    ...mastPositions,
    ...kioskTransforms,
  ];
  const utilityRes = buildUtilityRoom(group, sitePlan, isClearOfProtected, occupiedPoints, ctx);
  if (utilityRes.nightAnchor) nightLightAnchors.push(utilityRes.nightAnchor);

  // ---------------------------------------------------------------------------
  // 4. 5 Close-Up Stage 6 Inspection Camera Presets
  // ---------------------------------------------------------------------------
  const aviaryCenter =
    sitePlan.unnamedBuildingRing.length >= 3
      ? {
          x: sitePlan.unnamedBuildingRing.reduce((s, p) => s + p.x, 0) / sitePlan.unnamedBuildingRing.length,
          z: sitePlan.unnamedBuildingRing.reduce((s, p) => s + p.z, 0) / sitePlan.unnamedBuildingRing.length,
        }
      : { x: frame.centerX - 40, z: frame.centerZ + 12 };
  const heroMast = mastPositions[0] ?? { x: frame.centerX - 50, z: frame.centerZ };
  const heroKiosk = kioskTransforms[0] ?? { x: frame.centerX + 45, z: frame.centerZ + 15 };
  const heroUtil = utilityRes.center ?? { x: frame.centerX - 72, z: frame.centerZ - 26 };

  const cameraPresets: JahangirParkCameraPreset[] = [
    {
      id: 'structures_aviary_hero',
      label: 'Stage 6 — Bird Aviary Polished Frame',
      position: [aviaryCenter.x + 36, 12.5, aviaryCenter.z + 36],
      target: [aviaryCenter.x, 6.4, aviaryCenter.z],
      fov: 48,
      notes: '3/4 view inspecting flanged H-beam eaves, elevated ridge cap, corner knee braces, and normal-mapped diamond wire mesh.',
    },
    {
      id: 'structures_aviary_baseplate',
      label: 'Stage 6 — Aviary Curb & Bolted Baseplates',
      position: [aviaryCenter.x + 26, 2.2, aviaryCenter.z + 21],
      target: [aviaryCenter.x + 18, 0.72, aviaryCenter.z + 11],
      fov: 44,
      notes: 'Close-up on grounded stepped concrete curb coping, bolted gusset baseplates, and sill clamp rails.',
    },
    {
      id: 'structures_high_mast_crown',
      label: 'Stage 6 — High-Mast Floodlight & Cage',
      position: [heroMast.x + 12, 13.5, heroMast.z + 12],
      target: [heroMast.x, 18.2, heroMast.z],
      fov: 48,
      notes: 'Checks tapered galvanized pole, splice flanges, caged climbing ladder, double-ring crown & 8 hooded floodlight luminaires.',
    },
    {
      id: 'structures_vendor_kiosks',
      label: 'Stage 6 — Heritage Striped Vendor Kiosks',
      position: [heroKiosk.x + 6.4, 2.3, heroKiosk.z + 6.8],
      target: [heroKiosk.x, 1.55, heroKiosk.z],
      fov: 46,
      notes: 'Eye-level check of paneled ochre masonry counters, teak knee braces, scalloped striped canvas awnings & chai samovar props.',
    },
    {
      id: 'structures_utility_room',
      label: 'Stage 6 — Park Utility & Pump Room',
      position: [heroUtil.x + 9.2, 3.8, heroUtil.z + 9.6],
      target: [heroUtil.x, 2.2, heroUtil.z],
      fov: 46,
      notes: '3/4 check of grounded concrete plinth, rusticated pilasters, louvered green steel doors, meter cabinet & rooftop tank.',
    },
  ];

  return {
    highMastTowerCount: mastPositions.length,
    kioskStallCount: kioskTransforms.length,
    utilityRoomPlaced: Boolean(utilityRes.center),
    kioskTransforms,
    utilityCenter: utilityRes.center,
    occupiedPoints: [
      ...mastPositions,
      ...kioskTransforms.map((k) => ({ x: k.x, z: k.z })),
      ...(utilityRes.center ? [utilityRes.center] : []),
    ],
    nightLightAnchors,
    cameraPresets,
  };
}
