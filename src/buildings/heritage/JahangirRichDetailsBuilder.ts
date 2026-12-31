import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import {
  distPointToPolylineXZ,
  distPointToRingXZ,
  pointInPolygonXZ,
  type JahangirParkSitePlan,
  type ParkGateSpec,
} from './JahangirParkSiteData';
import type { JahangirRichMaterials } from './JahangirRichMaterials';

export interface RichParkDetailsContext {
  richMats: JahangirRichMaterials;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  uniqueName: (base: string) => string;
}

export interface SabilTapAnchor {
  id: string;
  label: string;
  worldAnchor: { x: number; y: number; z: number };
  waterStream: THREE.Mesh;
}

export interface RichParkDetailsResult {
  sabilPlaced: boolean;
  lotusBasinPlaced: boolean;
  pergolaCount: number;
  urnCount: number;
  bollardCount: number;
  plaqueCount: number;
  chessTableCount: number;
  floralArchCount: number;
  parkBirdCount: number;
  sabilPose?: { x: number; z: number; yaw: number } | null;
  lotusBasinPt?: LocalPoint2D | null;
  pergolaPts?: LocalPoint2D[];
  chessPts?: LocalPoint2D[];
  plaquePts?: Array<{ x: number; z: number; yaw: number }>;
  sabilTaps?: SabilTapAnchor[];
  triggerBirdFeedBoost?: () => void;
  nightLightAnchors: NightLightAnchor[];
  update: (elapsedSeconds: number, nightFactor: number) => void;
}

function ensureUv1(geo: THREE.BufferGeometry): void {
  if (!geo.getAttribute('uv1') && geo.getAttribute('uv')) {
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
  }
}

function mergeNormalized(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const norm: THREE.BufferGeometry[] = [];
  for (const src of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const c = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(c * 2), 2));
    }
    ensureUv1(g);
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'uv1') {
        g.deleteAttribute(k);
      }
    }
    norm.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return merged;
}

function colorizeGeo(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const count = geo.getAttribute('position').count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function mergeColored(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const norm: THREE.BufferGeometry[] = [];
  for (const src of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const c = g.getAttribute('position').count;
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(c * 2), 2));
    ensureUv1(g);
    if (!g.getAttribute('color')) colorizeGeo(g, 0xffffff);
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'uv1' && k !== 'color') {
        g.deleteAttribute(k);
      }
    }
    norm.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(norm, false);
  for (const g of norm) g.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return merged;
}

/** Classical fluted sandstone pedestal urn geometry (local y = 0..1.18 m). */
function createSandstoneUrnGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const plinth = new THREE.BoxGeometry(0.68, 0.16, 0.68);
  plinth.translate(0, 0.08, 0);
  const foot = new THREE.CylinderGeometry(0.22, 0.3, 0.18, 12);
  foot.translate(0, 0.25, 0);
  const stem = new THREE.CylinderGeometry(0.14, 0.18, 0.34, 12);
  stem.translate(0, 0.51, 0);
  const bowl = new THREE.CylinderGeometry(0.42, 0.18, 0.38, 14);
  bowl.translate(0, 0.87, 0);
  const rim = new THREE.TorusGeometry(0.41, 0.055, 8, 16);
  rim.rotateX(Math.PI * 0.5);
  rim.translate(0, 1.07, 0);
  parts.push(plinth, foot, stem, bowl, rim);
  return mergeNormalized(parts)!;
}

/** Overflowing layered marigold blossom crown geometry seated on urn top (y = 1.02..1.52 m). */
function createUrnBlossomGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const mound = new THREE.DodecahedronGeometry(0.36, 1);
  mound.scale(1.12, 0.68, 1.12);
  mound.translate(0, 1.18, 0);
  parts.push(mound);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tuft = new THREE.DodecahedronGeometry(0.18, 0);
    tuft.translate(Math.cos(a) * 0.28, 1.12 + (i % 2) * 0.08, Math.sin(a) * 0.28);
    parts.push(tuft);
  }
  return mergeNormalized(parts)!;
}

/** Victorian fluted cast-iron bollard (local y = 0..0.98 m). */
function createHeritageBollardGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.CylinderGeometry(0.14, 0.18, 0.16, 10);
  base.translate(0, 0.08, 0);
  const shaft = new THREE.CylinderGeometry(0.085, 0.115, 0.64, 10);
  shaft.translate(0, 0.48, 0);
  const collar = new THREE.TorusGeometry(0.098, 0.025, 6, 12);
  collar.rotateX(Math.PI * 0.5);
  collar.translate(0, 0.78, 0);
  const finial = new THREE.SphereGeometry(0.095, 10, 8);
  finial.translate(0, 0.89, 0);
  parts.push(base, shaft, collar, finial);
  return mergeNormalized(parts)!;
}

/** Sculpted soaring pigeon / dove geometry (wings spread in gentle glide). */
function createParkBirdGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.ConeGeometry(0.09, 0.36, 7);
  body.rotateX(Math.PI * 0.5);
  parts.push(body);
  const head = new THREE.SphereGeometry(0.062, 7, 6);
  head.translate(0, 0.025, 0.19);
  parts.push(head);
  const beak = new THREE.ConeGeometry(0.018, 0.06, 5);
  beak.rotateX(Math.PI * 0.5);
  beak.translate(0, 0.018, 0.25);
  parts.push(beak);
  const tail = new THREE.BoxGeometry(0.15, 0.015, 0.14);
  tail.translate(0, 0.005, -0.2);
  parts.push(tail);
  for (const s of [-1, 1] as const) {
    const wing = new THREE.BoxGeometry(0.36, 0.02, 0.16);
    wing.rotateZ(s * 0.22);
    wing.rotateY(-s * 0.18);
    wing.translate(s * 0.2, 0.06, 0.01);
    parts.push(wing);
  }
  return mergeNormalized(parts)!;
}

/**
 * Adds deeply detailed, authentic Saddar / Jahangir Park features strictly inside
 * safe lawn/plaza zones while keeping draw calls compact (~22 total draw calls):
 * 1. RO Drinking Water Sabil Pavilion (Kashi blue-teal ceramic tiles, sandstone arches, taps, bilingual sign)
 * 2. Twin Creeper-Draped Victorian Timber Pergolas with magenta bougainvillea & warm festoon bulbs
 * 3. Carved Sandstone Floral Urns & Marigold Planters (24 urns)
 * 4. Fluted Victorian Cast-Iron Bollards (28 bollards)
 * 5. Engraved Brass Heritage Plaque Lecterns (3 stands)
 * 6. Quiet Lotus & Lily Reflecting Basin (NOT named fountain_*, preserves JP-02 contract)
 * 7. 6 Shaded Family Stone Chess / Ludo Tables with 24 stools
 * 8. Terracotta Clay Pot Clusters & 3 Bougainvillea-Draped Wrought-Iron Floral Archways
 * 9. 28 Soaring Park Pigeons / Doves wheeling softly above the central plaza & trees
 */
export function buildJahangirRichDetails(
  group: THREE.Group,
  sitePlan: JahangirParkSitePlan,
  mainGate: ParkGateSpec | undefined,
  occupiedPoints: readonly LocalPoint2D[],
  isClearOfProtected: (pt: LocalPoint2D, mAviary: number, mAmphi: number, mNotch: number) => boolean,
  ctx: RichParkDetailsContext,
): RichParkDetailsResult {
  const { richMats, castShadows, trackGeo, uniqueName } = ctx;
  const wallRing = sitePlan.wallRing;
  const frame = sitePlan.parkFrame;
  const nightLightAnchors: NightLightAnchor[] = [];
  const used: LocalPoint2D[] = [...occupiedPoints];

  const isFree = (
    pt: LocalPoint2D,
    minWall: number,
    minPathClear: number,
    minOcc: number,
    mAv = 4.2,
    mAm = 4.0,
    mNo = 4.0,
  ): boolean => {
    if (!pointInPolygonXZ(pt, wallRing)) return false;
    if (distPointToRingXZ(pt, wallRing) < minWall) return false;
    if (!isClearOfProtected(pt, mAv, mAm, mNo)) return false;
    if (Math.hypot(pt.x - sitePlan.mackenzieCenter.x, pt.z - sitePlan.mackenzieCenter.z) < 12.8) return false;
    if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 6.0)) return false;
    if (sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + minPathClear)) return false;
    if (used.some((u) => Math.hypot(u.x - pt.x, u.z - pt.z) < minOcc)) return false;
    return true;
  };

  const findSpot = (
    cands: LocalPoint2D[],
    minWall: number,
    minPathClear: number,
    minOcc: number,
    mAv = 4.2,
    mAm = 4.0,
    mNo = 4.0,
  ): LocalPoint2D | null => {
    for (const c of cands) {
      for (const [ox, oz] of [
        [0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [7, 5], [-7, -5], [9, -4], [-9, 4],
      ] as const) {
        const pt = { x: c.x + ox, z: c.z + oz };
        if (isFree(pt, minWall, minPathClear, minOcc, mAv, mAm, mNo)) {
          used.push(pt);
          return pt;
        }
      }
    }
    return null;
  };

  // ---------------------------------------------------------------------------
  // 1. Heritage RO Drinking Water Sabil Pavilion (Kashi ceramic mosaic + taps!)
  // ---------------------------------------------------------------------------
  let sabilPlaced = false;
  let sabilPoseRef: { x: number; z: number; yaw: number } | null = null;
  let sabilTapsRef: SabilTapAnchor[] = [];
  const sabilPt = findSpot(
    [
      { x: frame.centerX + 34, z: frame.centerZ - 14 },
      { x: frame.centerX + 26, z: frame.centerZ + 28 },
      { x: frame.centerX - 30, z: frame.centerZ - 26 },
      { x: frame.centerX + 46, z: frame.centerZ - 8 },
    ],
    4.0,
    2.2,
    4.8,
  );
  if (sabilPt) {
    sabilPlaced = true;
    const sg = new THREE.Group();
    sg.name = uniqueName('jehangir_ro_sabil_pavilion');
    sg.position.set(sabilPt.x, 0.2, sabilPt.z);
    sg.rotation.y = Math.atan2(sitePlan.mackenzieCenter.x - sabilPt.x, sitePlan.mackenzieCenter.z - sabilPt.z);

    // Kashi mosaic plinth, tiled backwall & trough basin
    const tileParts: THREE.BufferGeometry[] = [];
    const plinth = new THREE.BoxGeometry(4.4, 0.24, 2.8);
    plinth.translate(0, 0.12, 0);
    const backWall = new THREE.BoxGeometry(3.8, 2.55, 0.42);
    backWall.translate(0, 1.5, -0.78);
    const basinFront = new THREE.BoxGeometry(3.4, 0.62, 0.16);
    basinFront.translate(0, 0.55, 0.34);
    const basinL = new THREE.BoxGeometry(0.16, 0.62, 0.96);
    basinL.translate(-1.62, 0.55, -0.08);
    const basinR = new THREE.BoxGeometry(0.16, 0.62, 0.96);
    basinR.translate(1.62, 0.55, -0.08);
    const basinFloor = new THREE.BoxGeometry(3.2, 0.18, 0.84);
    basinFloor.translate(0, 0.32, -0.08);
    tileParts.push(plinth, backWall, basinFront, basinL, basinR, basinFloor);
    const tileMesh = new THREE.Mesh(trackGeo(mergeNormalized(tileParts)!), richMats.kashiMosaicTile);
    tileMesh.name = uniqueName('jehangir_ro_sabil_kashi');
    tileMesh.castShadow = castShadows;
    tileMesh.receiveShadow = true;
    sg.add(tileMesh);

    // Carved Gizri sandstone columns, stepped cornice canopy & coping
    const stoneParts: THREE.BufferGeometry[] = [];
    for (const sx of [-1.85, 1.85]) {
      for (const sz of [-0.95, 0.95]) {
        const base = new THREE.BoxGeometry(0.42, 0.22, 0.42);
        base.translate(sx, 0.35, sz);
        const col = new THREE.CylinderGeometry(0.14, 0.16, 2.45, 10);
        col.translate(sx, 1.68, sz);
        const cap = new THREE.BoxGeometry(0.4, 0.18, 0.4);
        cap.translate(sx, 2.98, sz);
        stoneParts.push(base, col, cap);
      }
    }
    const fascia = new THREE.BoxGeometry(4.55, 0.32, 2.95);
    fascia.translate(0, 3.22, 0);
    const domeBase = new THREE.CylinderGeometry(1.15, 1.45, 0.38, 8);
    domeBase.translate(0, 3.57, 0);
    const domeCap = new THREE.SphereGeometry(1.05, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    domeCap.translate(0, 3.74, 0);
    const finial = new THREE.ConeGeometry(0.12, 0.42, 8);
    finial.translate(0, 4.92, 0);
    stoneParts.push(fascia, domeBase, domeCap, finial);
    const stoneMesh = new THREE.Mesh(trackGeo(mergeNormalized(stoneParts)!), richMats.sandstoneCarvedUrn);
    stoneMesh.name = uniqueName('jehangir_ro_sabil_stone');
    stoneMesh.castShadow = castShadows;
    stoneMesh.receiveShadow = true;
    sg.add(stoneMesh);

    // 4 brushed stainless steel drinking water taps + basin grille rail
    const tapParts: THREE.BufferGeometry[] = [];
    for (let t = 0; t < 4; t++) {
      const tx = -1.14 + t * 0.76;
      const pipe = new THREE.CylinderGeometry(0.032, 0.032, 0.24, 8);
      pipe.rotateX(Math.PI * 0.5);
      pipe.translate(tx, 1.12, -0.45);
      const spout = new THREE.CylinderGeometry(0.024, 0.024, 0.1, 8);
      spout.translate(tx, 1.07, -0.35);
      const knob = new THREE.BoxGeometry(0.09, 0.03, 0.03);
      knob.translate(tx, 1.19, -0.41);
      tapParts.push(pipe, spout, knob);
    }
    const rail = new THREE.BoxGeometry(3.1, 0.04, 0.06);
    rail.translate(0, 0.87, 0.34);
    tapParts.push(rail);
    const tapMesh = new THREE.Mesh(trackGeo(mergeNormalized(tapParts)!), richMats.castIronHeritage);
    tapMesh.name = uniqueName('jehangir_ro_sabil_taps');
    sg.add(tapMesh);

    // Shimmering water trough surface + bilingual enamel signboard
    const sWater = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.08, 0.78)), richMats.waterPool);
    sWater.rotation.x = -Math.PI * 0.5;
    sWater.position.set(0, 0.62, -0.06);
    sWater.name = uniqueName('jehangir_ro_sabil_water');
    sg.add(sWater);

    const sign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.1, 0.84, 0.08)), richMats.sabilSignboard);
    sign.position.set(0, 3.24, 1.52);
    sign.name = uniqueName('jehangir_ro_sabil_sign');
    sg.add(sign);

    // 4 toggleable running drinking-water stream meshes aligned under the stainless steel spouts
    const sabilYaw = sg.rotation.y;
    const cosS = Math.cos(sabilYaw);
    const sinS = Math.sin(sabilYaw);
    const sabilTapsLocal: SabilTapAnchor[] = [];
    for (let t = 0; t < 4; t++) {
      const tx = -1.14 + t * 0.76;
      const streamGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.022, 0.44, 6));
      const stream = new THREE.Mesh(streamGeo, richMats.waterPool);
      stream.position.set(tx, 0.82, -0.35);
      stream.visible = false;
      stream.name = uniqueName(`jehangir_sabil_stream_${t}`);
      sg.add(stream);
      sabilTapsLocal.push({
        id: `jehangir_sabil_tap_${t}`,
        label: `R.O. Sabil Drinking Tap #${t + 1}`,
        worldAnchor: {
          x: sabilPt.x + tx * cosS + -0.25 * sinS,
          y: 1.25,
          z: sabilPt.z - tx * sinS + -0.25 * cosS,
        },
        waterStream: stream,
      });
    }
    sabilTapsRef = sabilTapsLocal;
    sabilPoseRef = { x: sabilPt.x, z: sabilPt.z, yaw: sabilYaw };

    group.add(sg);
    nightLightAnchors.push({
      x: sabilPt.x,
      y: 2.8,
      z: sabilPt.z,
      colorHex: 0xffe2a8,
      maxIntensity: 20,
      distance: 18,
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Quiet Lotus & Lily Reflecting Basin (NOT named fountain_*, preserves JP-02)
  // ---------------------------------------------------------------------------
  let lotusBasinPlaced = false;
  const basinPt = findSpot(
    [
      { x: frame.centerX - 36, z: frame.centerZ + 32 },
      { x: frame.centerX + 42, z: frame.centerZ + 18 },
      { x: frame.centerX - 24, z: frame.centerZ + 44 },
      { x: frame.centerX + 18, z: frame.centerZ - 44 },
    ],
    4.6,
    2.4,
    5.6,
  );
  if (basinPt) {
    lotusBasinPlaced = true;
    const bg = new THREE.Group();
    bg.name = uniqueName('jehangir_lotus_reflecting_basin');
    bg.position.set(basinPt.x, 0.2, basinPt.z);

    // Kashi-tiled inner basin rim + carved sandstone outer coping ring
    const outerRim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(3.45, 0.34, 8, 28)),
      richMats.sandstoneCarvedUrn,
    );
    outerRim.rotation.x = Math.PI * 0.5;
    outerRim.position.y = 0.28;
    outerRim.name = uniqueName('jehangir_lotus_basin_rim');
    outerRim.castShadow = castShadows;
    outerRim.receiveShadow = true;
    bg.add(outerRim);

    const kashiWall = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(3.38, 3.45, 0.34, 28, 1, true)),
      richMats.kashiMosaicTile,
    );
    kashiWall.position.y = 0.16;
    kashiWall.name = uniqueName('jehangir_lotus_basin_kashi');
    bg.add(kashiWall);

    const pondWater = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(3.26, 28)),
      richMats.waterPool,
    );
    pondWater.rotation.x = -Math.PI * 0.5;
    pondWater.position.y = 0.26;
    pondWater.name = uniqueName('jehangir_lotus_basin_water');
    bg.add(pondWater);

    // Floating waxy lotus pads & pink lotus blossoms merged cleanly
    const padParts: THREE.BufferGeometry[] = [];
    const petalParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 16; i++) {
      const ang = i * 2.39996;
      const rad = 0.7 + ((i * 37) % 19) * 0.11;
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad;
      const pad = new THREE.CylinderGeometry(0.28 + (i % 3) * 0.08, 0.28 + (i % 3) * 0.08, 0.025, 10, 1, false, 0.2, Math.PI * 1.85);
      pad.translate(px, 0.275, pz);
      padParts.push(pad);
      if (i % 3 === 0) {
        for (let p = 0; p < 6; p++) {
          const pa = (p / 6) * Math.PI * 2;
          const petal = new THREE.ConeGeometry(0.06, 0.18, 5);
          petal.rotateZ(Math.cos(pa) * 0.55);
          petal.rotateX(Math.sin(pa) * 0.55);
          petal.translate(px + Math.cos(pa) * 0.06, 0.34, pz + Math.sin(pa) * 0.06);
          petalParts.push(petal);
        }
      }
    }
    const padMesh = new THREE.Mesh(trackGeo(mergeNormalized(padParts)!), richMats.lilyPadFoliage);
    padMesh.name = uniqueName('jehangir_lotus_pads');
    const lotusMesh = new THREE.Mesh(trackGeo(mergeNormalized(petalParts)!), richMats.lotusPetal);
    lotusMesh.name = uniqueName('jehangir_lotus_blossoms');
    bg.add(padMesh, lotusMesh);
    group.add(bg);
  }

  // ---------------------------------------------------------------------------
  // 3. Twin Creeper-Draped Victorian Timber Pergolas + Bougainvillea + Festoons
  // ---------------------------------------------------------------------------
  const pergolaCands: LocalPoint2D[] = [
    { x: frame.centerX + 24, z: frame.centerZ - 32 },
    { x: frame.centerX - 48, z: frame.centerZ - 14 },
    { x: frame.centerX + 52, z: frame.centerZ + 4 },
    { x: frame.centerX - 26, z: frame.centerZ + 22 },
  ];
  const pergolaPts: LocalPoint2D[] = [];
  for (const c of pergolaCands) {
    if (pergolaPts.length >= 2) break;
    const pt = findSpot([c], 4.2, 2.2, 6.2);
    if (pt) pergolaPts.push(pt);
  }
  if (pergolaPts.length > 0) {
    const stoneParts: THREE.BufferGeometry[] = [];
    const timberParts: THREE.BufferGeometry[] = [];
    const vineParts: THREE.BufferGeometry[] = [];
    const bulbParts: THREE.BufferGeometry[] = [];

    for (const pp of pergolaPts) {
      const m = new THREE.Matrix4().makeTranslation(pp.x, 0.2, pp.z);
      for (const sx of [-2.4, 2.4]) {
        for (const sz of [-1.8, 1.8]) {
          const base = new THREE.BoxGeometry(0.46, 0.9, 0.46);
          base.translate(sx, 0.45, sz);
          base.applyMatrix4(m);
          stoneParts.push(base);
          const post = new THREE.BoxGeometry(0.22, 2.35, 0.22);
          post.translate(sx, 2.07, sz);
          post.applyMatrix4(m);
          timberParts.push(post);
        }
      }
      for (const sz of [-1.8, 1.8]) {
        const beam = new THREE.BoxGeometry(5.6, 0.22, 0.22);
        beam.translate(0, 3.24, sz);
        beam.applyMatrix4(m);
        timberParts.push(beam);
      }
      for (let r = 0; r < 7; r++) {
        const rx = -2.4 + r * 0.8;
        const rafter = new THREE.BoxGeometry(0.11, 0.14, 4.4);
        rafter.translate(rx, 3.42, 0);
        rafter.applyMatrix4(m);
        timberParts.push(rafter);
      }
      // Bougainvillea creeper draping along beams
      for (let v = 0; v < 9; v++) {
        const vx = -2.2 + v * 0.55;
        const vz = ((v % 2) * 2 - 1) * 1.45;
        const clump = new THREE.DodecahedronGeometry(0.48 + (v % 3) * 0.14, 1);
        clump.scale(1.2, 0.62, 1.0);
        clump.translate(vx, 3.56, vz);
        clump.applyMatrix4(m);
        vineParts.push(clump);
      }
      // Hanging warm string festoon lantern bulbs
      for (let b = 0; b < 5; b++) {
        const bx = -1.8 + b * 0.9;
        const sag = 3.06 - Math.sin((b / 4) * Math.PI) * 0.22;
        const bulb = new THREE.SphereGeometry(0.085, 8, 6);
        bulb.translate(bx, sag, 0);
        bulb.applyMatrix4(m);
        bulbParts.push(bulb);
      }
      nightLightAnchors.push({
        x: pp.x,
        y: 3.1,
        z: pp.z,
        colorHex: 0xffc66e,
        maxIntensity: 18,
        distance: 18,
      });
    }
    const pStone = new THREE.Mesh(trackGeo(mergeNormalized(stoneParts)!), richMats.sandstoneCarvedUrn);
    pStone.name = uniqueName('jehangir_pergola_piers');
    pStone.castShadow = castShadows;
    pStone.receiveShadow = true;
    const pTimb = new THREE.Mesh(trackGeo(mergeNormalized(timberParts)!), richMats.creeperTimber);
    pTimb.name = uniqueName('jehangir_pergola_rafters');
    pTimb.castShadow = castShadows;
    const pVine = new THREE.Mesh(trackGeo(mergeNormalized(vineParts)!), richMats.bougainvilleaMagenta);
    pVine.name = uniqueName('jehangir_pergola_bougainvillea');
    const pBulb = new THREE.Mesh(trackGeo(mergeNormalized(bulbParts)!), richMats.festoonBulbGlow);
    pBulb.name = uniqueName('jehangir_pergola_festoons');
    group.add(pStone, pTimb, pVine, pBulb);
  }

  // ---------------------------------------------------------------------------
  // 4. 6 Shaded Family Stone Chess / Ludo Tables with Inlaid Marble Checkerboards
  // ---------------------------------------------------------------------------
  const chessCands: LocalPoint2D[] = [
    { x: frame.centerX + 20, z: frame.centerZ + 12 },
    { x: frame.centerX - 18, z: frame.centerZ + 18 },
    { x: frame.centerX + 16, z: frame.centerZ - 20 },
    { x: frame.centerX - 24, z: frame.centerZ - 14 },
    { x: frame.centerX + 36, z: frame.centerZ + 6 },
    { x: frame.centerX - 42, z: frame.centerZ + 18 },
  ];
  const chessPts: LocalPoint2D[] = [];
  for (const c of chessCands) {
    const pt = findSpot([c], 3.2, 1.8, 3.6);
    if (pt) chessPts.push(pt);
  }
  if (chessPts.length > 0) {
    const baseParts: THREE.BufferGeometry[] = [];
    const topParts: THREE.BufferGeometry[] = [];
    for (const cp of chessPts) {
      const m = new THREE.Matrix4().makeTranslation(cp.x, 0.2, cp.z);
      const ped = new THREE.CylinderGeometry(0.18, 0.26, 0.72, 10);
      ped.translate(0, 0.36, 0);
      ped.applyMatrix4(m);
      baseParts.push(ped);
      const top = new THREE.BoxGeometry(1.12, 0.08, 1.12);
      top.translate(0, 0.76, 0);
      top.applyMatrix4(m);
      topParts.push(top);
      for (const [sx, sz] of [[0.92, 0], [-0.92, 0], [0, 0.92], [0, -0.92]] as const) {
        const sBase = new THREE.CylinderGeometry(0.11, 0.14, 0.4, 8);
        sBase.translate(sx, 0.2, sz);
        sBase.applyMatrix4(m);
        const sCap = new THREE.CylinderGeometry(0.22, 0.22, 0.07, 10);
        sCap.translate(sx, 0.42, sz);
        sCap.applyMatrix4(m);
        baseParts.push(sBase, sCap);
      }
    }
    const cBase = new THREE.Mesh(trackGeo(mergeNormalized(baseParts)!), richMats.sandstoneCarvedUrn);
    cBase.name = uniqueName('jehangir_chess_table_stones');
    cBase.castShadow = castShadows;
    cBase.receiveShadow = true;
    const cTop = new THREE.Mesh(trackGeo(mergeNormalized(topParts)!), richMats.chessStoneTop);
    cTop.name = uniqueName('jehangir_chess_table_tops');
    cTop.receiveShadow = true;
    group.add(cBase, cTop);
  }

  // ---------------------------------------------------------------------------
  // 5. Carved Sandstone Floral Urns & Marigold Planters (up to 24 urns)
  // ---------------------------------------------------------------------------
  const urnPts: LocalPoint2D[] = [];
  // Ring flanking the Mackenzie Pavilion central plaza rim
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const pt = {
      x: sitePlan.mackenzieCenter.x + Math.cos(a) * 13.4,
      z: sitePlan.mackenzieCenter.z + Math.sin(a) * 13.4,
    };
    if (pointInPolygonXZ(pt, wallRing) && isClearOfProtected(pt, 2.5, 2.5, 2.5) &&
        !sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 0.55)) {
      urnPts.push(pt);
    }
  }
  // Flanking inside the main triple-arch gate forecourt
  if (mainGate) {
    const inX = -mainGate.outX;
    const inZ = -mainGate.outZ;
    const sX = -mainGate.outZ;
    const sZ = mainGate.outX;
    for (const d of [4.8, 9.2, 13.6]) {
      for (const side of [-1, 1] as const) {
        const pt = {
          x: mainGate.center.x + inX * d + sX * side * 6.8,
          z: mainGate.center.z + inZ * d + sZ * side * 6.8,
        };
        if (pointInPolygonXZ(pt, wallRing) && isClearOfProtected(pt, 2.0, 2.0, 2.0) &&
            !sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 0.5)) {
          urnPts.push(pt);
        }
      }
    }
  }
  // Accent urns near pergola & Sabil
  for (const anchor of [...pergolaPts, ...(sabilPt ? [sabilPt] : [])]) {
    for (const [ox, oz] of [[3.2, 2.4], [-3.2, 2.4]] as const) {
      const pt = { x: anchor.x + ox, z: anchor.z + oz };
      if (pointInPolygonXZ(pt, wallRing) && isClearOfProtected(pt, 2.0, 2.0, 2.0) &&
          !sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 0.5)) {
        urnPts.push(pt);
      }
    }
  }
  if (urnPts.length > 0) {
    const urnGeo = trackGeo(createSandstoneUrnGeo());
    const blGeo = trackGeo(createUrnBlossomGeo());
    const urnInst = new THREE.InstancedMesh(urnGeo, richMats.sandstoneCarvedUrn, urnPts.length);
    const blInst = new THREE.InstancedMesh(blGeo, richMats.marigoldBlossom, urnPts.length);
    urnInst.name = uniqueName('jehangir_floral_urns');
    blInst.name = uniqueName('jehangir_floral_urn_marigolds');
    urnInst.castShadow = castShadows;
    urnInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    urnPts.forEach((p, i) => {
      dummy.position.set(p.x, 0.2, p.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.setScalar(0.92 + (i % 3) * 0.1);
      dummy.updateMatrix();
      urnInst.setMatrixAt(i, dummy.matrix);
      blInst.setMatrixAt(i, dummy.matrix);
    });
    urnInst.instanceMatrix.needsUpdate = true;
    blInst.instanceMatrix.needsUpdate = true;
    group.add(urnInst, blInst);
  }

  // ---------------------------------------------------------------------------
  // 6. Fluted Victorian Cast-Iron Heritage Bollards (gate forecourt & plaza edges)
  // ---------------------------------------------------------------------------
  const bollardPts: LocalPoint2D[] = [];
  if (mainGate) {
    const inX = -mainGate.outX;
    const inZ = -mainGate.outZ;
    const sX = -mainGate.outZ;
    const sZ = mainGate.outX;
    for (let i = 0; i < 6; i++) {
      const along = 3.6 + i * 2.4;
      for (const side of [-1, 1] as const) {
        const pt = {
          x: mainGate.center.x + inX * along + sX * side * 4.9,
          z: mainGate.center.z + inZ * along + sZ * side * 4.9,
        };
        if (pointInPolygonXZ(pt, wallRing) && isClearOfProtected(pt, 1.5, 1.5, 1.5)) {
          bollardPts.push(pt);
        }
      }
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const pt = {
      x: sitePlan.mackenzieCenter.x + Math.cos(a) * 12.6,
      z: sitePlan.mackenzieCenter.z + Math.sin(a) * 12.6,
    };
    if (pointInPolygonXZ(pt, wallRing) &&
        !sitePlan.paths.some((p) => distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 0.35)) {
      bollardPts.push(pt);
    }
  }
  if (bollardPts.length > 0) {
    const bolGeo = trackGeo(createHeritageBollardGeo());
    const bolInst = new THREE.InstancedMesh(bolGeo, richMats.castIronHeritage, bollardPts.length);
    bolInst.name = uniqueName('jehangir_heritage_bollards');
    bolInst.castShadow = castShadows;
    const dummy = new THREE.Object3D();
    bollardPts.forEach((p, i) => {
      dummy.position.set(p.x, 0.2, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bolInst.setMatrixAt(i, dummy.matrix);
    });
    bolInst.instanceMatrix.needsUpdate = true;
    group.add(bolInst);
  }

  // ---------------------------------------------------------------------------
  // 7. 3 Engraved Brass Heritage Plaque Lecterns (Behram Bagh 1883 history!)
  // ---------------------------------------------------------------------------
  const plaquePts: Array<{ x: number; z: number; yaw: number }> = [];
  if (mainGate) {
    const p = {
      x: mainGate.center.x - mainGate.outX * 6.5 - mainGate.outZ * 5.8,
      z: mainGate.center.z - mainGate.outZ * 6.5 + mainGate.outX * 5.8,
    };
    if (pointInPolygonXZ(p, wallRing)) {
      plaquePts.push({ x: p.x, z: p.z, yaw: Math.atan2(mainGate.outX, mainGate.outZ) });
    }
  }
  const extraPlaque = findSpot(
    [
      { x: sitePlan.mackenzieCenter.x + 14.2, z: sitePlan.mackenzieCenter.z + 6 },
      { x: sitePlan.amphitheatreCentroid.x + 18, z: sitePlan.amphitheatreCentroid.z + 18 },
    ],
    2.8,
    1.2,
    2.2,
    2.0,
    2.0,
    2.0,
  );
  if (extraPlaque) {
    plaquePts.push({
      x: extraPlaque.x,
      z: extraPlaque.z,
      yaw: Math.atan2(sitePlan.mackenzieCenter.x - extraPlaque.x, sitePlan.mackenzieCenter.z - extraPlaque.z),
    });
  }
  if (plaquePts.length > 0) {
    const standParts: THREE.BufferGeometry[] = [];
    const faceParts: THREE.BufferGeometry[] = [];
    for (const pp of plaquePts) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(pp.x, 0.2, pp.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pp.yaw),
        new THREE.Vector3(1, 1, 1),
      );
      const foot = new THREE.BoxGeometry(0.46, 0.1, 0.36);
      foot.translate(0, 0.05, 0);
      foot.applyMatrix4(m);
      const post = new THREE.CylinderGeometry(0.055, 0.07, 1.05, 8);
      post.translate(0, 0.56, 0);
      post.applyMatrix4(m);
      const backing = new THREE.BoxGeometry(0.92, 0.6, 0.06);
      backing.rotateX(-0.55);
      backing.translate(0, 1.12, 0);
      backing.applyMatrix4(m);
      standParts.push(foot, post, backing);

      const face = new THREE.PlaneGeometry(0.84, 0.52);
      face.rotateX(-0.55);
      face.translate(0, 1.14, 0.032);
      face.applyMatrix4(m);
      faceParts.push(face);
    }
    const stMesh = new THREE.Mesh(trackGeo(mergeNormalized(standParts)!), richMats.castIronHeritage);
    stMesh.name = uniqueName('jehangir_heritage_plaque_stands');
    stMesh.castShadow = castShadows;
    const fcMesh = new THREE.Mesh(trackGeo(mergeNormalized(faceParts)!), richMats.brassPlaque);
    fcMesh.name = uniqueName('jehangir_heritage_plaque_faces');
    group.add(stMesh, fcMesh);
  }

  // ---------------------------------------------------------------------------
  // 8. Terracotta Pot Clusters & 3 Bougainvillea-Draped Wrought-Iron Floral Arches
  // ---------------------------------------------------------------------------
  const archPts: Array<{ x: number; z: number; yaw: number }> = [];
  for (const c of [
    { x: frame.centerX + 18, z: frame.centerZ + 4 },
    { x: frame.centerX - 18, z: frame.centerZ - 4 },
    { x: frame.centerX + 4, z: frame.centerZ - 26 },
  ]) {
    const pt = findSpot([c], 3.2, 1.4, 4.2, 3.0, 3.0, 3.0);
    if (pt) {
      archPts.push({
        x: pt.x,
        z: pt.z,
        yaw: Math.atan2(sitePlan.mackenzieCenter.x - pt.x, sitePlan.mackenzieCenter.z - pt.z),
      });
    }
  }
  if (archPts.length > 0) {
    const ironParts: THREE.BufferGeometry[] = [];
    const blParts: THREE.BufferGeometry[] = [];
    const potParts: THREE.BufferGeometry[] = [];
    for (const ap of archPts) {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(ap.x, 0.2, ap.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ap.yaw),
        new THREE.Vector3(1, 1, 1),
      );
      for (const sx of [-1.45, 1.45]) {
        const post = new THREE.BoxGeometry(0.1, 2.35, 0.42);
        post.translate(sx, 1.18, 0);
        post.applyMatrix4(m);
        ironParts.push(post);
        // flanking terracotta clay pot at each arch foot
        const pot = new THREE.CylinderGeometry(0.28, 0.18, 0.48, 10);
        pot.translate(sx * 1.24, 0.24, 0);
        pot.applyMatrix4(m);
        potParts.push(pot);
      }
      const arch = new THREE.TorusGeometry(1.45, 0.085, 8, 22, Math.PI);
      arch.translate(0, 2.35, 0);
      arch.applyMatrix4(m);
      ironParts.push(arch);
      for (let b = 0; b <= 6; b++) {
        const a = (b / 6) * Math.PI;
        const clump = new THREE.DodecahedronGeometry(0.32, 0);
        clump.translate(Math.cos(a) * 1.46, 2.38 + Math.sin(a) * 1.46, 0);
        clump.applyMatrix4(m);
        blParts.push(clump);
      }
    }
    const iMesh = new THREE.Mesh(trackGeo(mergeNormalized(ironParts)!), richMats.castIronHeritage);
    iMesh.name = uniqueName('jehangir_floral_arches');
    iMesh.castShadow = castShadows;
    const bMesh = new THREE.Mesh(trackGeo(mergeNormalized(blParts)!), richMats.bougainvilleaMagenta);
    bMesh.name = uniqueName('jehangir_floral_arch_bougainvillea');
    const pMesh = new THREE.Mesh(trackGeo(mergeNormalized(potParts)!), richMats.terracottaPot);
    pMesh.name = uniqueName('jehangir_terracotta_pots');
    pMesh.castShadow = castShadows;
    group.add(iMesh, bMesh, pMesh);
  }

  // ---------------------------------------------------------------------------
  // 9. 28 Animated Soaring Park Pigeons / Doves above plaza & trees (1 draw call!)
  // ---------------------------------------------------------------------------
  const parkBirdCount = 28;
  const birdGeo = trackGeo(createParkBirdGeo());
  const birdPalette = [0xf2f0eb, 0x9aa4ad, 0xc7ccd1, 0x7a858f, 0xe8e4db];
  const birdInst = new THREE.InstancedMesh(birdGeo, richMats.parkBirdPlumage, parkBirdCount);
  birdInst.name = uniqueName('jehangir_park_pigeons');
  birdInst.castShadow = false;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const birdOrbit = Array.from({ length: parkBirdCount }, (_, i) => ({
    radius: 16 + (i % 7) * 5.2,
    height: 12.5 + (i % 5) * 2.1,
    speed: 0.22 + (i % 4) * 0.06,
    phase: (i / parkBirdCount) * Math.PI * 2,
    cx: sitePlan.mackenzieCenter.x + ((i % 3) - 1) * 14,
    cz: sitePlan.mackenzieCenter.z + ((Math.floor(i / 3) % 3) - 1) * 10,
  }));
  const poseBirds = (t: number) => {
    for (let i = 0; i < parkBirdCount; i++) {
      const o = birdOrbit[i];
      const ang = o.phase + t * o.speed;
      const x = o.cx + Math.cos(ang) * o.radius;
      const z = o.cz + Math.sin(ang) * o.radius * 0.78;
      const y = o.height + Math.sin(t * 1.9 + o.phase * 3) * 0.65;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0.08 * Math.sin(t * 3 + o.phase), -ang + Math.PI * 0.5, 0.14);
      const s = 0.95 + (i % 3) * 0.18;
      dummy.scale.set(s, s * (0.85 + Math.sin(t * 9 + i) * 0.25), s);
      dummy.updateMatrix();
      birdInst.setMatrixAt(i, dummy.matrix);
    }
    birdInst.instanceMatrix.needsUpdate = true;
  };
  for (let i = 0; i < parkBirdCount; i++) {
    cTmp.setHex(birdPalette[i % birdPalette.length]);
    birdInst.setColorAt(i, cTmp);
  }
  if (birdInst.instanceColor) birdInst.instanceColor.needsUpdate = true;
  poseBirds(0);
  group.add(birdInst);

  let birdBoostEndTime = -1;
  let lastElapsed = 0;
  const poseBirdsWithBoost = (t: number) => {
    const boost = t < birdBoostEndTime ? 2.45 : 1.0;
    const altLift = t < birdBoostEndTime ? 2.6 * Math.sin(Math.min(1, (birdBoostEndTime - t) / 4.5) * Math.PI) : 0;
    for (let i = 0; i < parkBirdCount; i++) {
      const o = birdOrbit[i];
      const ang = o.phase + t * o.speed * boost;
      const x = o.cx + Math.cos(ang) * o.radius;
      const z = o.cz + Math.sin(ang) * o.radius * 0.78;
      const y = o.height + altLift + Math.sin(t * 1.9 * boost + o.phase * 3) * 0.65;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0.08 * Math.sin(t * 3 * boost + o.phase), -ang + Math.PI * 0.5, 0.14);
      const s = 0.95 + (i % 3) * 0.18;
      dummy.scale.set(s, s * (0.85 + Math.sin(t * 9 * boost + i) * 0.25), s);
      dummy.updateMatrix();
      birdInst.setMatrixAt(i, dummy.matrix);
    }
    birdInst.instanceMatrix.needsUpdate = true;
  };
  void poseBirds;

  return {
    sabilPlaced,
    lotusBasinPlaced,
    pergolaCount: pergolaPts.length,
    urnCount: urnPts.length,
    bollardCount: bollardPts.length,
    plaqueCount: plaquePts.length,
    chessTableCount: chessPts.length,
    floralArchCount: archPts.length,
    parkBirdCount,
    sabilPose: sabilPoseRef,
    lotusBasinPt: basinPt,
    pergolaPts,
    chessPts,
    plaquePts,
    sabilTaps: sabilTapsRef,
    triggerBirdFeedBoost: () => {
      birdBoostEndTime = lastElapsed + 6.0;
    },
    nightLightAnchors,
    update: (elapsedSeconds: number, nightFactor: number) => {
      lastElapsed = elapsedSeconds;
      richMats.setNightFactor(nightFactor);
      richMats.waterNormalMap.offset.x = (elapsedSeconds * 0.03) % 1;
      richMats.waterNormalMap.offset.y = (elapsedSeconds * 0.021) % 1;
      poseBirdsWithBoost(elapsedSeconds);
    },
  };
}
