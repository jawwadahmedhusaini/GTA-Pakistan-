import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import {
  pointInPolygonXZ,
  type JahangirParkCameraPreset,
  type ParkGateSpec,
  type ParkPathSegment,
} from './JahangirParkSiteData';
import type { JahangirParkMaterials } from './JahangirParkMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export interface GroundsBuildContext {
  parkMats: JahangirParkMaterials;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  uniqueName: (base: string) => string;
  createPathRibbon: (
    points: readonly LocalPoint2D[],
    width: number,
    bottomY: number,
    topY: number,
    uvMetersPerTile?: number,
  ) => THREE.BufferGeometry | null;
  createPathFlankingKerbs: (
    points: readonly LocalPoint2D[],
    innerHalfWidth: number,
    kerbWidth: number,
    bottomY: number,
    topY: number,
    uvMetersPerTile?: number,
  ) => THREE.BufferGeometry | null;
  createAnnularBand: (
    outerRing: readonly LocalPoint2D[],
    innerRing: readonly LocalPoint2D[],
    bottomY: number,
    topY: number,
    uvScale?: number,
  ) => THREE.BufferGeometry | null;
}

function ensureUv1(geo: THREE.BufferGeometry): void {
  if (!geo.getAttribute('uv1') && geo.getAttribute('uv')) {
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
  }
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
    ensureUv1(g);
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

function applyBoxWorldUVs(geo: THREE.BufferGeometry, uvScale: number = 0.34): void {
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

function makeBeveledBox(
  w: number,
  h: number,
  d: number,
  bevel: number = 0.018,
  uvScale: number = 0.36,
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
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.translate(0, 0, -Math.max(0.01, d - b * 2) * 0.5);
  applyBoxWorldUVs(geo, uvScale);
  return geo;
}

/**
 * Builds Stage 4 showcase ground detailing across Jahangir Park:
 * - Unobstructed herringbone paver walkways with terracotta soldier-course runner strips
 *   & upgraded chamfered precast concrete kerbs
 * - Central plaza compass medallion (outer brick ring, inner ring & 8 radial spokes)
 *   + stepped two-tier concrete kerb ring (preserving exact top = 0.24 m datum!)
 * - Grounded entrance courtyard plaza inside the Depot Lines triple-arch gate
 *   framed by twin symmetric grass parterre islands & corner bollards (matching aerial footage!)
 * - Twin grounded ochre seating terraces with varnished teak slatted benches & forged iron frames
 * - Batched street-edge kerbstones anchoring the road-aware sidewalk aprons (baseY = -0.04 m)
 */
export function buildShowcaseGroundsAndParterres(
  pathsGroup: THREE.Group,
  paths: readonly ParkPathSegment[],
  parkFrame: { centerX: number; centerZ: number },
  mainGate: ParkGateSpec | null,
  wallRing: readonly LocalPoint2D[],
  protectedRings: readonly (readonly LocalPoint2D[])[],
  sidewalkApronSegments: readonly {
    midX: number;
    midZ: number;
    outX: number;
    outZ: number;
    len: number;
    safeW: number;
    apronTop: number;
    yaw: number;
  }[],
  ctx: GroundsBuildContext,
): { cameraPresets: JahangirParkCameraPreset[] } {
  const {
    parkMats,
    castShadows,
    trackGeo,
    uniqueName,
    createPathRibbon,
    createPathFlankingKerbs,
    createAnnularBand,
  } = ctx;

  const baseY = -0.04;

  // ---------------------------------------------------------------------------
  // 1. Interlocking Herringbone Walkways + Terracotta Soldier-Course Runners
  //    + Chamfered Concrete Kerbs (preserves every path ID & kerb mesh name!)
  // ---------------------------------------------------------------------------
  const pathKerbParts: THREE.BufferGeometry[] = [];
  const pathBrickBorderParts: THREE.BufferGeometry[] = [];
  const pathDrainLipParts: THREE.BufferGeometry[] = [];

  paths.forEach((p: ParkPathSegment) => {
    const paverGeo = createPathRibbon(p.points, p.width, 0.19, 0.24, 2.2);
    if (paverGeo) {
      ensureUv1(paverGeo);
      const pMesh = new THREE.Mesh(trackGeo(paverGeo), parkMats.blockPaver);
      pMesh.name = uniqueName(p.id);
      pMesh.castShadow = false;
      pMesh.receiveShadow = true;
      pMesh.userData = {
        pathId: p.id,
        kind: p.kind,
        connectsFrom: p.connectsFrom,
        connectsTo: p.connectsTo,
        evidenceLevel: p.evidenceLevel,
      };
      pathsGroup.add(pMesh);
    }

    // Terracotta/buff soldier-course runner strips flanking both edges of every walkway
    const brickRunner = createPathFlankingKerbs(
      p.points,
      Math.max(0.4, p.width * 0.5 - 0.18),
      0.18,
      0.19,
      0.244,
      1.6,
    );
    if (brickRunner) pathBrickBorderParts.push(brickRunner);

    // Tall chamfered precast concrete kerb flanking the outside of the brick runner
    const kerbGeo = createPathFlankingKerbs(p.points, p.width * 0.5, 0.22, 0.185, 0.268, 2.2);
    if (kerbGeo) pathKerbParts.push(kerbGeo);

    // Subtle recessed concrete lawn transition lip grounding the kerb into the grass
    const lipGeo = createPathFlankingKerbs(p.points, p.width * 0.5 + 0.22, 0.12, 0.18, 0.214, 2.4);
    if (lipGeo) pathDrainLipParts.push(lipGeo);
  });

  const mergedBrickBorders = mergeNormalized(pathBrickBorderParts);
  if (mergedBrickBorders) {
    const bMesh = new THREE.Mesh(trackGeo(mergedBrickBorders), parkMats.paverBorder);
    bMesh.name = uniqueName('jehangir_paths_brick_borders');
    bMesh.receiveShadow = true;
    pathsGroup.add(bMesh);
  }

  const mergedKerbs = mergeNormalized(pathKerbParts);
  if (mergedKerbs) {
    const kerbMesh = new THREE.Mesh(trackGeo(mergedKerbs), parkMats.concreteKerb);
    kerbMesh.name = uniqueName('jehangir_paths_concrete_kerbs');
    kerbMesh.receiveShadow = true;
    pathsGroup.add(kerbMesh);
  }

  const mergedLips = mergeNormalized(pathDrainLipParts);
  if (mergedLips) {
    const lipMesh = new THREE.Mesh(trackGeo(mergedLips), parkMats.concreteStep);
    lipMesh.name = uniqueName('jehangir_paths_drain_lips');
    lipMesh.receiveShadow = true;
    pathsGroup.add(lipMesh);
  }

  // ---------------------------------------------------------------------------
  // 2. Central Plaza Compass Medallion & Stepped Concrete Kerb Ring
  //    (Top stays exact y = 0.24 m -> +0.04 m above turf y = 0.20 m!)
  // ---------------------------------------------------------------------------
  const plazaDiscGeo = trackGeo(new THREE.CylinderGeometry(12.3, 12.45, 0.05, 48));
  ensureUv1(plazaDiscGeo);
  const plazaDisc = new THREE.Mesh(plazaDiscGeo, parkMats.blockPaver);
  plazaDisc.name = uniqueName('jehangir_central_plaza');
  plazaDisc.position.set(parkFrame.centerX, 0.215, parkFrame.centerZ);
  plazaDisc.receiveShadow = true;
  pathsGroup.add(plazaDisc);

  // Outer & inner concentric terracotta brick rings + 8 radial medallion spokes
  const makeCircleRing = (r: number, segs = 48): LocalPoint2D[] =>
    Array.from({ length: segs }, (_, i) => {
      const a = (i / segs) * Math.PI * 2;
      return { x: parkFrame.centerX + Math.cos(a) * r, z: parkFrame.centerZ + Math.sin(a) * r };
    });

  const medParts: THREE.BufferGeometry[] = [];
  const outerBrickRing = createAnnularBand(makeCircleRing(12.24), makeCircleRing(11.68), 0.195, 0.2435, 0.36);
  if (outerBrickRing) medParts.push(outerBrickRing);
  const innerBrickRing = createAnnularBand(makeCircleRing(5.15), makeCircleRing(4.65), 0.195, 0.2435, 0.42);
  if (innerBrickRing) medParts.push(innerBrickRing);

  const spokeLen = 11.68 - 5.15;
  const spokeMidR = (11.68 + 5.15) * 0.5;
  for (let s = 0; s < 8; s++) {
    const ang = (s / 8) * Math.PI * 2;
    const spoke = createBoxGeometryWorldUV(0.38, 0.048, spokeLen, 0.42);
    spoke.rotateY(Math.atan2(Math.cos(ang), Math.sin(ang)));
    spoke.translate(
      parkFrame.centerX + Math.cos(ang) * spokeMidR,
      0.2195,
      parkFrame.centerZ + Math.sin(ang) * spokeMidR,
    );
    medParts.push(spoke);
  }
  const mergedMed = mergeNormalized(medParts);
  if (mergedMed) {
    const mMesh = new THREE.Mesh(trackGeo(mergedMed), parkMats.paverBorder);
    mMesh.name = uniqueName('jehangir_central_plaza_medallion');
    mMesh.receiveShadow = true;
    pathsGroup.add(mMesh);
  }

  // Two-tier stepped precast concrete kerb ring framing central plaza
  const plazaKerbGeo = createAnnularBand(makeCircleRing(12.56), makeCircleRing(12.24), 0.185, 0.272, 0.32);
  if (plazaKerbGeo) {
    ensureUv1(plazaKerbGeo);
    const pk = new THREE.Mesh(trackGeo(plazaKerbGeo), parkMats.concreteKerb);
    pk.name = uniqueName('jehangir_central_plaza_kerb');
    pk.receiveShadow = true;
    pathsGroup.add(pk);
  }

  // ---------------------------------------------------------------------------
  // 3. Entrance Courtyard Plaza, Twin Manicured Parterre Islands & Seating Terraces
  //    (Grounded immediately inside the Depot Lines main triple-arch gate!)
  // ---------------------------------------------------------------------------
  let courtyardPresetPos: [number, number, number] = [parkFrame.centerX + 20, 14, parkFrame.centerZ];
  let courtyardTarget: [number, number, number] = [parkFrame.centerX, 0.5, parkFrame.centerZ];
  let parterrePresetPos: [number, number, number] = [parkFrame.centerX + 12, 2.2, parkFrame.centerZ + 6];
  let parterreTarget: [number, number, number] = [parkFrame.centerX, 0.4, parkFrame.centerZ];

  if (mainGate) {
    const inX = -mainGate.outX;
    const inZ = -mainGate.outZ;
    const rtX = -inZ;
    const rtZ = inX;
    const gateYaw = Math.atan2(inX, inZ);
    const toWorld = (inDist: number, side: number): LocalPoint2D => ({
      x: mainGate.center.x + inX * inDist + rtX * side,
      z: mainGate.center.z + inZ * inDist + rtZ * side,
    });
    const isSafe = (pt: LocalPoint2D): boolean => {
      if (!pointInPolygonXZ(pt, wallRing)) return false;
      for (const ring of protectedRings) {
        if (ring.length >= 3 && pointInPolygonXZ(pt, ring)) return false;
      }
      return true;
    };

    const gMat = new THREE.Matrix4().compose(
      new THREE.Vector3(mainGate.center.x, 0, mainGate.center.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, gateYaw, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const placeLocal = (
      bucket: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      side: number,
      y: number,
      inDist: number,
      rotY = 0,
    ) => {
      if (rotY !== 0) geo.rotateY(rotY);
      geo.translate(side, y, inDist);
      geo.applyMatrix4(gMat);
      bucket.push(geo);
    };

    const courtPaverParts: THREE.BufferGeometry[] = [];
    const courtBorderParts: THREE.BufferGeometry[] = [];
    const courtKerbParts: THREE.BufferGeometry[] = [];
    const parterreTurfParts: THREE.BufferGeometry[] = [];
    const parterreSoilParts: THREE.BufferGeometry[] = [];
    const terraceOchreParts: THREE.BufferGeometry[] = [];
    const terraceTrimParts: THREE.BufferGeometry[] = [];
    const benchWoodParts: THREE.BufferGeometry[] = [];
    const benchIronParts: THREE.BufferGeometry[] = [];

    // Wide herringbone entrance courtyard apron (inDist 2.0..20.5 m, width 22.8 m)
    const cwCenter = toWorld(11.2, 0);
    if (isSafe(cwCenter)) {
      placeLocal(courtPaverParts, createBoxGeometryWorldUV(22.8, 0.242 - baseY, 18.6, 0.24), 0, (0.242 + baseY) * 0.5, 11.2);
      // Terracotta brick border strips framing the courtyard perimeter
      placeLocal(courtBorderParts, createBoxGeometryWorldUV(22.8, 0.055, 0.34, 0.36), 0, 0.217, 20.32);
      placeLocal(courtBorderParts, createBoxGeometryWorldUV(22.8, 0.055, 0.34, 0.36), 0, 0.217, 2.08);
      for (const sideDir of [-1, 1] as const) {
        placeLocal(courtBorderParts, createBoxGeometryWorldUV(0.34, 0.055, 18.6, 0.36), sideDir * 11.22, 0.217, 11.2);
      }
      // Chamfered concrete kerb framing the courtyard edges
      placeLocal(courtKerbParts, makeBeveledBox(23.24, 0.11, 0.24, 0.016, 0.36), 0, 0.228, 20.6);
      for (const sideDir of [-1, 1] as const) {
        placeLocal(courtKerbParts, makeBeveledBox(0.24, 0.11, 19.0, 0.016, 0.36), sideDir * 11.52, 0.228, 11.2);
      }
    }

    // Twin symmetric manicured grass parterre islands flanking the central 6.4 m entry path
    for (const sideDir of [-1, 1] as const) {
      const pSide = sideDir * 6.55;
      const pIn = 13.4;
      const pW = 4.6;
      const pD = 9.4;
      if (!isSafe(toWorld(pIn, pSide))) continue;

      // Outer chamfered concrete kerb wall (grounded down into courtyard slab)
      placeLocal(courtKerbParts, makeBeveledBox(pW + 0.44, 0.14, pD + 0.44, 0.018, 0.36), pSide, 0.258, pIn);
      // Terracotta brick inner picture-frame
      placeLocal(courtBorderParts, createBoxGeometryWorldUV(pW + 0.12, 0.06, pD + 0.12, 0.38), pSide, 0.292, pIn);
      // Raised manicured soil border
      placeLocal(parterreSoilParts, createBoxGeometryWorldUV(pW - 0.14, 0.055, pD - 0.14, 0.34), pSide, 0.302, pIn);
      // Lush green Bermuda grass island top
      placeLocal(parterreTurfParts, makeBeveledBox(pW - 0.72, 0.06, pD - 0.72, 0.018, 0.28), pSide, 0.312, pIn);

      // 4 crisp corner precast concrete bollard caps anchoring the parterre island
      for (const cx of [-1, 1] as const) {
        for (const cz of [-1, 1] as const) {
          placeLocal(
            courtKerbParts,
            makeBeveledBox(0.34, 0.22, 0.34, 0.02, 0.42),
            pSide + cx * (pW * 0.5 + 0.08),
            0.31,
            pIn + cz * (pD * 0.5 + 0.08),
          );
        }
      }

      // Flanking low ochre seating terrace bench bay tucked just outside each parterre
      const tSide = sideDir * 10.25;
      const tIn = 13.4;
      if (!isSafe(toWorld(tIn, tSide))) continue;
      // Solid grounded low masonry planter-backed seating wall (baseY = -0.04 .. +0.62 m)
      placeLocal(terraceOchreParts, createBoxGeometryWorldUV(0.68, 0.62 - baseY, 6.2, 0.34), tSide + sideDir * 0.42, (0.62 + baseY) * 0.5, tIn);
      placeLocal(terraceTrimParts, makeBeveledBox(0.84, 0.11, 6.38, 0.016, 0.38), tSide + sideDir * 0.42, 0.64, tIn);
      // Twin teak-slatted heritage benches seated solidly onto the courtyard pavers
      for (const bOff of [-1.65, 1.65] as const) {
        const bz = tIn + bOff;
        const bx = tSide - sideDir * 0.18;
        // Forged iron bench leg frames & armrests
        for (const legOff of [-0.95, 0, 0.95] as const) {
          placeLocal(benchIronParts, new THREE.BoxGeometry(0.56, 0.44, 0.055), bx, 0.45, bz + legOff);
          placeLocal(benchIronParts, new THREE.BoxGeometry(0.06, 0.46, 0.055), bx + sideDir * 0.24, 0.84, bz + legOff);
        }
        // Varnished dark teak seat slats (4 planks) & backrest slats (2 planks)
        for (let s = 0; s < 4; s++) {
          placeLocal(
            benchWoodParts,
            makeBeveledBox(0.11, 0.042, 2.15, 0.008, 0.5),
            bx - 0.18 + s * 0.125,
            0.68,
            bz,
          );
        }
        for (let s = 0; s < 2; s++) {
          placeLocal(
            benchWoodParts,
            makeBeveledBox(0.042, 0.14, 2.15, 0.008, 0.5),
            bx + sideDir * 0.22,
            0.84 + s * 0.165,
            bz,
          );
        }
      }
    }

    const addGroupMesh = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string, cast = false) => {
      const merged = mergeNormalized(parts);
      if (!merged) return;
      const m = new THREE.Mesh(trackGeo(merged), mat);
      m.name = uniqueName(name);
      m.castShadow = cast;
      m.receiveShadow = true;
      pathsGroup.add(m);
    };

    addGroupMesh(courtPaverParts, parkMats.blockPaver, 'jehangir_entrance_courtyard_pavers');
    addGroupMesh(courtBorderParts, parkMats.paverBorder, 'jehangir_entrance_courtyard_borders');
    addGroupMesh(courtKerbParts, parkMats.concreteKerb, 'jehangir_entrance_parterre_kerbs', castShadows);
    addGroupMesh(parterreSoilParts, parkMats.soilBorder, 'jehangir_entrance_parterre_soil_beds');
    addGroupMesh(parterreTurfParts, parkMats.lawnTurf, 'jehangir_entrance_parterre_islands');
    addGroupMesh(terraceOchreParts, parkMats.ochrePlaster, 'jehangir_entrance_seating_terraces', castShadows);
    addGroupMesh(terraceTrimParts, parkMats.ochreTrim, 'jehangir_entrance_seating_terrace_caps', castShadows);
    addGroupMesh(benchWoodParts, parkMats.boothTimber, 'jehangir_entrance_terrace_benches_wood', castShadows);
    addGroupMesh(benchIronParts, parkMats.ironGreen, 'jehangir_entrance_terrace_benches_iron', castShadows);

    const cp = toWorld(24.0, 14.5);
    const ct = toWorld(10.5, -1.0);
    courtyardPresetPos = [cp.x, 12.5, cp.z];
    courtyardTarget = [ct.x, 0.35, ct.z];

    const pp = toWorld(7.8, 3.6);
    const pt = toWorld(13.2, 8.2);
    parterrePresetPos = [pp.x, 1.85, pp.z];
    parterreTarget = [pt.x, 0.45, pt.z];
  }

  // ---------------------------------------------------------------------------
  // 4. Batched Grounded Outer Street Kerbstones along Road-Aware Sidewalk Aprons
  //    (Extends solidly to baseY = -0.04 m -> ZERO floating sidewalk edges!)
  // ---------------------------------------------------------------------------
  const apronKerbParts: THREE.BufferGeometry[] = [];
  const tempMat = new THREE.Matrix4();
  const tempObj = new THREE.Object3D();
  for (const s of sidewalkApronSegments) {
    const kerbTop = s.apronTop + 0.025;
    const kerbH = kerbTop - baseY;
    const kGeo = makeBeveledBox(Math.max(1, s.len - 0.14), kerbH, 0.18, 0.015, 0.38);
    tempObj.position.set(
      s.midX + s.outX * (s.safeW - 0.12),
      baseY + kerbH * 0.5,
      s.midZ + s.outZ * (s.safeW - 0.12),
    );
    tempObj.rotation.set(0, s.yaw, 0);
    tempObj.scale.set(1, 1, 1);
    tempObj.updateMatrix();
    tempMat.copy(tempObj.matrix);
    kGeo.applyMatrix4(tempMat);
    apronKerbParts.push(kGeo);
  }
  const mergedApronKerbs = mergeNormalized(apronKerbParts);
  if (mergedApronKerbs) {
    const ak = new THREE.Mesh(trackGeo(mergedApronKerbs), parkMats.concreteKerb);
    ak.name = uniqueName('jehangir_sidewalk_street_kerbs');
    ak.receiveShadow = true;
    pathsGroup.add(ak);
  }

  // ---------------------------------------------------------------------------
  // 5. Dedicated Stage 4 Close-Up Inspection Camera Presets
  // ---------------------------------------------------------------------------
  const sampleApron = sidewalkApronSegments[0];
  const cameraPresets: JahangirParkCameraPreset[] = [
    {
      id: 'grounds_entrance_courtyard',
      label: 'Grounds — Entrance Courtyard & Parterre Islands',
      position: courtyardPresetPos,
      target: courtyardTarget,
      fov: 48,
      notes: 'Drone-angle view matching aerial footage: herringbone courtyard, twin kerbed grass parterre islands & seating terraces.',
    },
    {
      id: 'grounds_walkway_kerb_detail',
      label: 'Grounds — Walkway Brick Border & Kerb Detail',
      position: [parkFrame.centerX + 16.5, 1.55, parkFrame.centerZ + 4.8],
      target: [parkFrame.centerX + 12.2, 0.24, parkFrame.centerZ + 0.8],
      fov: 44,
      notes: 'Close-up on herringbone block pavers, terracotta soldier-course runner strip, chamfered concrete kerb & lawn lip.',
    },
    {
      id: 'grounds_central_plaza_medallion',
      label: 'Grounds — Central Plaza Medallion',
      position: [parkFrame.centerX + 14.5, 14.5, parkFrame.centerZ + 14.5],
      target: [parkFrame.centerX, 0.3, parkFrame.centerZ],
      fov: 46,
      notes: 'Elevated view of concentric terracotta brick medallion rings, 8 radial spokes & stepped concrete kerb around Mackenzie Pavilion.',
    },
    {
      id: 'grounds_parterre_terrace_closeup',
      label: 'Grounds — Parterre Island & Seating Terrace',
      position: parterrePresetPos,
      target: parterreTarget,
      fov: 46,
      notes: 'Eye-level check of chamfered parterre kerb, corner bollards, ochre seating terrace wall & teak-slatted heritage benches.',
    },
    {
      id: 'grounds_sidewalk_apron_check',
      label: 'Grounds — Exterior Sidewalk & Street Kerb',
      position: sampleApron
        ? [
            sampleApron.midX + sampleApron.outX * (sampleApron.safeW + 5.5),
            1.65,
            sampleApron.midZ + sampleApron.outZ * (sampleApron.safeW + 5.5),
          ]
        : [parkFrame.centerX + 45, 2.0, parkFrame.centerZ],
      target: sampleApron
        ? [sampleApron.midX + sampleApron.outX * sampleApron.safeW, 0.12, sampleApron.midZ + sampleApron.outZ * sampleApron.safeW]
        : [parkFrame.centerX, 0.2, parkFrame.centerZ],
      fov: 44,
      notes: 'Low street-level angle confirming grounded outer precast street kerbstones seamlessly anchor the sidewalk aprons.',
    },
  ];

  return { cameraPresets };
}
