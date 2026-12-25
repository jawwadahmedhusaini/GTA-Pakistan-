import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import {
  signedAreaXZ,
  type JahangirParkCameraPreset,
  type ParkGateSpec,
} from './JahangirParkSiteData';
import type { JahangirParkMaterials } from './JahangirParkMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export interface PerimeterBuildContext {
  parkMats: JahangirParkMaterials;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  uniqueName: (base: string) => string;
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

function makePyramidCrown(baseW: number, height: number, uvScale: number = 0.42): THREE.BufferGeometry {
  const r = baseW * Math.SQRT1_2;
  const geo = new THREE.ConeGeometry(r, height, 4);
  geo.rotateY(Math.PI / 4);
  applyBoxWorldUVs(geo, uvScale);
  return geo;
}

/**
 * Builds Stage 3 showcase perimeter walls, rusticated molded piers, ornamental
 * bottle-green wrought-iron railings (spearhead finials, scroll rings, lower X-bracing,
 * base anchor shoes), and upgraded secondary entrance gates with arched overhead crests,
 * grounded thresholds & brushed-steel hardware.
 *
 * Every foundation element extends solidly down to baseY = -0.04 m (zero floating gaps,
 * strictly respecting park min.y >= -0.05 m).
 */
export function buildShowcasePerimeterAndSecondaryGates(
  wallGroup: THREE.Group,
  wallRing: readonly LocalPoint2D[],
  gates: readonly ParkGateSpec[],
  parkCentroid: LocalPoint2D,
  ctx: PerimeterBuildContext,
): { cameraPresets: JahangirParkCameraPreset[] } {
  const { parkMats, castShadows, trackGeo, uniqueName } = ctx;
  const baseY = -0.04;

  const wallSign = signedAreaXZ(wallRing) >= 0 ? 1 : -1;
  const gatesByEdge = new Map<number, ParkGateSpec[]>();
  for (const g of gates) {
    const arr = gatesByEdge.get(g.edgeIndex) ?? [];
    arr.push(g);
    gatesByEdge.set(g.edgeIndex, arr);
  }

  // Batched geometry accumulators for lean draw calls
  const plinthParts: THREE.BufferGeometry[] = [];
  const dwarfWallParts: THREE.BufferGeometry[] = [];
  const copingParts: THREE.BufferGeometry[] = [];
  const railTopParts: THREE.BufferGeometry[] = [];
  const railUpperMidParts: THREE.BufferGeometry[] = [];
  const railLowerMidParts: THREE.BufferGeometry[] = [];
  const railBotParts: THREE.BufferGeometry[] = [];

  // Instanced matrix accumulators
  const pierPlinthMats: THREE.Matrix4[] = [];
  const pierShaftMats: THREE.Matrix4[] = [];
  const pierBandMats: THREE.Matrix4[] = [];
  const pierCapMats: THREE.Matrix4[] = [];
  const pierCrownMats: THREE.Matrix4[] = [];
  const picketMats: THREE.Matrix4[] = [];
  const spearMats: THREE.Matrix4[] = [];
  const scrollRingMats: THREE.Matrix4[] = [];
  const xBraceMats: THREE.Matrix4[] = [];
  const railShoeMats: THREE.Matrix4[] = [];

  const dummy = new THREE.Object3D();
  const mat4 = new THREE.Matrix4();
  const seenPierKeys = new Set<string>();

  // Hero reference coordinates for camera presets
  let heroBayPos: LocalPoint2D = { x: -104, z: -20 };
  let heroBayOut: LocalPoint2D = { x: 1, z: 0 };
  let heroBayTan: LocalPoint2D = { x: 0, z: 1 };
  let foundHeroBay = false;
  let cornerPos: LocalPoint2D = wallRing[0] ?? { x: -120, z: 0 };
  let cornerOut: LocalPoint2D = { x: 0.7, z: -0.7 };
  let foundCorner = false;

  const pushPier = (px: number, pz: number, yaw: number, scaleXZ: number = 1.0) => {
    const key = `${Math.round(px * 4)}_${Math.round(pz * 4)}`;
    if (seenPierKeys.has(key)) return;
    seenPierKeys.add(key);

    dummy.rotation.set(0, yaw, 0);

    // Solid grounded plinth base (baseY = -0.04 .. 0.28 m)
    dummy.position.set(px, baseY + 0.16, pz);
    dummy.scale.set(scaleXZ, 1, scaleXZ);
    dummy.updateMatrix();
    pierPlinthMats.push(dummy.matrix.clone());

    // Tall rusticated square masonry shaft (0.20 .. 2.74 m)
    dummy.position.set(px, 1.47, pz);
    dummy.scale.set(scaleXZ, 1, scaleXZ);
    dummy.updateMatrix();
    pierShaftMats.push(dummy.matrix.clone());

    // Twin molded collar bands (lower aligned with dwarf-wall coping, upper necking)
    for (const bandY of [0.98, 2.52] as const) {
      dummy.position.set(px, bandY, pz);
      dummy.scale.set(scaleXZ, 1, scaleXZ);
      dummy.updateMatrix();
      pierBandMats.push(dummy.matrix.clone());
    }

    // Flared classical cornice cap (2.72 .. 2.90 m)
    dummy.position.set(px, 2.81, pz);
    dummy.scale.set(scaleXZ, 1, scaleXZ);
    dummy.updateMatrix();
    pierCapMats.push(dummy.matrix.clone());

    // Pyramidal crown finial (2.90 .. 3.12 m)
    dummy.position.set(px, 3.01, pz);
    dummy.scale.set(scaleXZ, 1, scaleXZ);
    dummy.updateMatrix();
    pierCrownMats.push(dummy.matrix.clone());
  };

  for (let i = 0; i < wallRing.length; i++) {
    const a = wallRing[i];
    const b = wallRing[(i + 1) % wallRing.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1.2) continue;

    const tx = dx / len;
    const tz = dz / len;
    const outX = tz * wallSign;
    const outZ = -tx * wallSign;
    const yaw = Math.atan2(outX, outZ);

    // Track crisp corner pier for camera preset (prefer non-gate-adjacent corner near main Depot Lines side)
    if (!foundCorner && i >= 12) {
      cornerPos = a;
      cornerOut = { x: outX, z: outZ };
      foundCorner = true;
    }

    const edgeGates = (gatesByEdge.get(i) ?? []).sort((g1, g2) => g1.edgeT - g2.edgeT);
    const intervals: Array<[number, number]> = [];
    let cursor = 0;
    for (const g of edgeGates) {
      const margin = g.isMainTripleArch ? g.openingWidth * 0.5 + 0.35 : g.openingWidth * 0.5 + 0.52;
      const gStart = Math.max(0, g.edgeT * len - margin);
      const gEnd = Math.min(len, g.edgeT * len + margin);
      if (gStart - cursor > 1.0) intervals.push([cursor, gStart]);
      cursor = gEnd;
    }
    if (len - cursor > 1.0) intervals.push([cursor, len]);

    for (const [s0, s1] of intervals) {
      const segLen = s1 - s0;
      const midS = (s0 + s1) * 0.5;
      const mx = a.x + tx * midS;
      const mz = a.z + tz * midS;

      if (!foundHeroBay && i === 13 && segLen >= 6.0) {
        heroBayPos = { x: mx, z: mz };
        heroBayOut = { x: outX, z: outZ };
        heroBayTan = { x: tx, z: tz };
        foundHeroBay = true;
      }

      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);

      // Grounded stone plinth ledge (baseY = -0.04 .. +0.20 m)
      const plH = 0.24;
      const plGeo = createBoxGeometryWorldUV(segLen, plH, 0.48, 0.38);
      dummy.position.set(mx, baseY + plH * 0.5, mz);
      dummy.updateMatrix();
      mat4.copy(dummy.matrix);
      plGeo.applyMatrix4(mat4);
      plinthParts.push(plGeo);

      // Hand-troweled yellow-ochre dwarf wall (0.18 .. 0.90 m)
      const dwGeo = createBoxGeometryWorldUV(segLen, 0.72, 0.36, 0.32);
      dummy.position.set(mx, 0.54, mz);
      dummy.updateMatrix();
      mat4.copy(dummy.matrix);
      dwGeo.applyMatrix4(mat4);
      dwarfWallParts.push(dwGeo);

      // Projecting beveled dressed coping ledge (0.88 .. 1.00 m)
      const cpGeo = makeBeveledBox(segLen + 0.08, 0.13, 0.52, 0.016, 0.36);
      dummy.position.set(mx, 0.945, mz);
      dummy.updateMatrix();
      mat4.copy(dummy.matrix);
      cpGeo.applyMatrix4(mat4);
      copingParts.push(cpGeo);

      // 4 horizontal bottle-green wrought-iron rail bars defining top & bottom ornamental friezes
      const railSpec: Array<[THREE.BufferGeometry[], number, number]> = [
        [railTopParts, 2.46, 0.06],
        [railUpperMidParts, 2.16, 0.044],
        [railLowerMidParts, 1.32, 0.044],
        [railBotParts, 1.08, 0.056],
      ];
      for (const [bucket, ry, rh] of railSpec) {
        const rg = new THREE.BoxGeometry(segLen, rh, 0.068);
        dummy.position.set(mx, ry, mz);
        dummy.updateMatrix();
        mat4.copy(dummy.matrix);
        rg.applyMatrix4(mat4);
        bucket.push(rg);
      }

      // Authentic Karachi bay rhythm (~4.8 m between rusticated ochre piers)
      const pierCount = Math.max(1, Math.round(segLen / 4.8));
      for (let p = 0; p <= pierCount; p++) {
        const ps = s0 + (p / pierCount) * segLen;
        const px = a.x + tx * ps;
        const pz = a.z + tz * ps;
        const isVertexEnd = ps <= 0.1 || ps >= len - 0.1;
        pushPier(px, pz, yaw, isVertexEnd ? 1.12 : 1.0);
      }

      // Ornamental ironwork inside every pier bay
      const bayLen = segLen / pierCount;
      for (let p = 0; p < pierCount; p++) {
        const bayStart = s0 + p * bayLen;
        const bayInnerStart = bayStart + 0.34;
        const bayInnerEnd = bayStart + bayLen - 0.34;
        const innerSpan = bayInnerEnd - bayInnerStart;
        if (innerSpan < 0.6) continue;

        // Dense forged vertical pickets + diamond spearhead finials
        const picketCount = Math.max(3, Math.floor(innerSpan / 0.24));
        for (let k = 0; k <= picketCount; k++) {
          const ks = bayInnerStart + (k / picketCount) * innerSpan;
          const kx = a.x + tx * ks;
          const kz = a.z + tz * ks;

          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.position.set(kx, 1.80, kz); // spans 1.02 .. 2.58 m
          dummy.updateMatrix();
          picketMats.push(dummy.matrix.clone());

          dummy.position.set(kx, 2.65, kz); // crowning spearhead tip
          dummy.scale.set(0.62, 1.55, 0.38);
          dummy.updateMatrix();
          spearMats.push(dummy.matrix.clone());

          // Anchor plate shoe every 3rd picket where panel seats into coping
          if (k % 3 === 0) {
            dummy.position.set(kx, 1.025, kz);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            railShoeMats.push(dummy.matrix.clone());
          }
        }

        // Upper (y = 2.31 m) & lower (y = 1.20 m) decorative heritage scroll rings
        const ringCells = Math.max(2, Math.round(innerSpan / 0.44));
        const cellW = innerSpan / ringCells;
        for (let r = 0; r < ringCells; r++) {
          const rs = bayInnerStart + (r + 0.5) * cellW;
          const rx = a.x + tx * rs;
          const rz = a.z + tz * rs;

          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.position.set(rx, 2.31, rz);
          dummy.updateMatrix();
          scrollRingMats.push(dummy.matrix.clone());

          dummy.position.set(rx, 1.20, rz);
          dummy.scale.set(0.84, 0.84, 1);
          dummy.updateMatrix();
          scrollRingMats.push(dummy.matrix.clone());
        }

        // Crisp diagonal X-bracing bars framing the lower iron frieze on alternating cells
        const xCells = Math.max(1, Math.round(innerSpan / 0.88));
        const xCellW = innerSpan / xCells;
        const diagTilt = Math.atan2(xCellW, 0.24);
        for (let x = 0; x < xCells; x++) {
          const xs = bayInnerStart + (x + 0.5) * xCellW;
          const xx = a.x + tx * xs;
          const xz = a.z + tz * xs;
          for (const dir of [-1, 1] as const) {
            dummy.position.set(xx, 1.20, xz);
            dummy.rotation.set(0, yaw, 0);
            dummy.rotateZ(dir * diagTilt);
            dummy.scale.set(1, Math.hypot(xCellW, 0.24) / 0.34, 1);
            dummy.updateMatrix();
            xBraceMats.push(dummy.matrix.clone());
          }
        }
      }
    }
  }

  // Fallback hero bay if edge 13 was too short
  if (!foundHeroBay && wallRing.length >= 2) {
    const a = wallRing[0];
    const b = wallRing[1];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    heroBayTan = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
    heroBayOut = { x: heroBayTan.z * wallSign, z: -heroBayTan.x * wallSign };
    heroBayPos = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
  }

  const addMerged = (
    parts: THREE.BufferGeometry[],
    mat: THREE.Material,
    name: string,
    cast: boolean,
  ) => {
    const merged = mergeNormalized(parts);
    if (!merged) return;
    const mesh = new THREE.Mesh(trackGeo(merged), mat);
    mesh.name = uniqueName(name);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    wallGroup.add(mesh);
  };

  addMerged(plinthParts, parkMats.ochreTrim, 'jehangir_perimeter_dwarf_wall_plinths', castShadows);
  addMerged(dwarfWallParts, parkMats.ochrePlaster, 'jehangir_perimeter_dwarf_walls', castShadows);
  addMerged(copingParts, parkMats.ochreTrim, 'jehangir_perimeter_copings', castShadows);
  addMerged(railTopParts, parkMats.ironGreen, 'jehangir_perimeter_rails_top', false);
  addMerged(railUpperMidParts, parkMats.ironGreen, 'jehangir_perimeter_rails_mid', false);
  addMerged(railLowerMidParts, parkMats.ironGreen, 'jehangir_perimeter_rails_lower', false);
  addMerged(railBotParts, parkMats.ironGreen, 'jehangir_perimeter_rails_bot', false);

  const addInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[],
    name: string,
    cast: boolean,
  ) => {
    if (mats.length === 0) return;
    const inst = new THREE.InstancedMesh(trackGeo(geo), mat, mats.length);
    inst.name = uniqueName(name);
    inst.castShadow = cast;
    inst.receiveShadow = true;
    mats.forEach((m, idx) => inst.setMatrixAt(idx, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    wallGroup.add(inst);
  };

  addInst(makeBeveledBox(0.78, 0.32, 0.78, 0.02, 0.4), parkMats.ochreTrim, pierPlinthMats, 'jehangir_perimeter_pier_plinths', castShadows);
  addInst(makeBeveledBox(0.58, 2.54, 0.58, 0.018, 0.34), parkMats.ochrePlaster, pierShaftMats, 'jehangir_perimeter_piers', castShadows);
  addInst(makeBeveledBox(0.68, 0.11, 0.68, 0.014, 0.42), parkMats.ochreTrim, pierBandMats, 'jehangir_perimeter_pier_bands', castShadows);
  addInst(makeBeveledBox(0.82, 0.18, 0.82, 0.018, 0.42), parkMats.ochreTrim, pierCapMats, 'jehangir_perimeter_pier_caps', castShadows);
  addInst(makePyramidCrown(0.72, 0.24, 0.44), parkMats.ochreTrim, pierCrownMats, 'jehangir_perimeter_pier_crowns', castShadows);

  addInst(new THREE.BoxGeometry(0.032, 1.56, 0.032), parkMats.ironGreen, picketMats, 'jehangir_perimeter_iron_pickets', false);
  addInst(new THREE.OctahedronGeometry(0.048, 0), parkMats.ironGreen, spearMats, 'jehangir_perimeter_spear_finials', false);
  addInst(new THREE.TorusGeometry(0.115, 0.016, 6, 12), parkMats.ironGreen, scrollRingMats, 'jehangir_perimeter_scroll_rings', false);
  addInst(new THREE.BoxGeometry(0.024, 0.34, 0.024), parkMats.ironGreen, xBraceMats, 'jehangir_perimeter_frieze_xbraces', false);
  addInst(new THREE.BoxGeometry(0.11, 0.028, 0.12), parkMats.brushedSteel, railShoeMats, 'jehangir_perimeter_rail_shoes', false);

  // ---------------------------------------------------------------------------
  // Showcase Secondary Gates (3 paired-pier heritage gates with arched crests)
  // ---------------------------------------------------------------------------
  const secMasonryTrimParts: THREE.BufferGeometry[] = [];
  const secMasonryBodyParts: THREE.BufferGeometry[] = [];
  const secThresholdParts: THREE.BufferGeometry[] = [];
  const secIronParts: THREE.BufferGeometry[] = [];
  const secSteelHardwareParts: THREE.BufferGeometry[] = [];

  const secondaryGates = gates.filter((g) => !g.isMainTripleArch);
  for (const gate of secondaryGates) {
    const gGroup = new THREE.Group();
    gGroup.name = uniqueName(gate.id);
    gGroup.position.set(gate.center.x, 0, gate.center.z);
    gGroup.rotation.y = gate.yaw;
    gGroup.userData = {
      provisional: true,
      stage3Upgraded: true,
      evidenceLevel: gate.evidenceLevel,
      nearestRoadName: gate.nearestRoadName,
    };
    wallGroup.add(gGroup);

    const gMat = new THREE.Matrix4().compose(
      new THREE.Vector3(gate.center.x, 0, gate.center.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, gate.yaw, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const pushPart = (bucket: THREE.BufferGeometry[], geo: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0) => {
      if (rz !== 0) geo.rotateZ(rz);
      geo.translate(x, y, z);
      geo.applyMatrix4(gMat);
      bucket.push(geo);
    };

    const halfOpen = gate.openingWidth * 0.5;
    const pierX = halfOpen + 0.44;
    const pierTopY = 3.48;

    // Grounded stone threshold curb spanning between both gate piers (baseY = -0.04 .. +0.08 m)
    pushPart(
      secThresholdParts,
      createBoxGeometryWorldUV(gate.openingWidth + 1.4, 0.12, 0.96, 0.36),
      0,
      baseY + 0.06,
      0,
    );

    // Monumental rusticated flanking masonry gate piers
    for (const dir of [-1, 1] as const) {
      const px = dir * pierX;
      pushPart(secMasonryTrimParts, makeBeveledBox(1.18, 0.42, 1.18, 0.024, 0.38), px, baseY + 0.21, 0);
      pushPart(secMasonryBodyParts, makeBeveledBox(0.92, pierTopY - 0.34, 0.92, 0.02, 0.34), px, 0.34 + (pierTopY - 0.34) * 0.5, 0);
      for (const qY of [0.98, 1.85, 2.74, 3.22] as const) {
        pushPart(secMasonryTrimParts, makeBeveledBox(1.04, 0.14, 1.04, 0.016, 0.42), px, qY, 0);
      }
      // Flared classical cornice cap + stepped plinth + pyramidal crown + finial orb
      pushPart(secMasonryTrimParts, makeBeveledBox(1.24, 0.22, 1.24, 0.02, 0.4), px, pierTopY + 0.11, 0);
      pushPart(secMasonryTrimParts, makeBeveledBox(1.02, 0.14, 1.02, 0.016, 0.42), px, pierTopY + 0.29, 0);
      pushPart(secMasonryBodyParts, makePyramidCrown(0.92, 0.42, 0.44), px, pierTopY + 0.57, 0);
      const orb = new THREE.SphereGeometry(0.14, 10, 8);
      applyBoxWorldUVs(orb, 0.8);
      pushPart(secMasonryTrimParts, orb, px, pierTopY + 0.84, 0);
    }

    // Double-leaf ornamental wrought-iron gates (grounded close above stone threshold!)
    const leafW = gate.openingWidth * 0.485;
    const leafBotY = 0.10;
    const leafTopY = 2.58;
    const leafH = leafTopY - leafBotY;
    for (const dir of [-1, 1] as const) {
      const cx = dir * (gate.openingWidth * 0.246);
      const outerX = dir * (gate.openingWidth * 0.49);
      const innerX = dir * 0.04;

      // Perimeter heavy rectangular box rails
      for (const ry of [leafBotY + 0.04, leafBotY + 0.52, leafTopY - 0.34, leafTopY - 0.04] as const) {
        pushPart(secIronParts, new THREE.BoxGeometry(leafW, 0.065, 0.075), cx, ry, 0);
      }
      // Vertical hanging & meeting stiles
      pushPart(secIronParts, new THREE.BoxGeometry(0.085, leafH, 0.085), outerX, leafBotY + leafH * 0.5, 0);
      pushPart(secIronParts, new THREE.BoxGeometry(0.075, leafH, 0.085), innerX, leafBotY + leafH * 0.5, 0);

      // Vertical pickets + spear finials
      const pCount = Math.max(6, Math.floor(leafW / 0.22));
      for (let k = 1; k < pCount; k++) {
        const kx = dir * (0.04 + (k / pCount) * (leafW - 0.08));
        pushPart(secIronParts, new THREE.BoxGeometry(0.032, leafH + 0.12, 0.032), kx, leafBotY + leafH * 0.5 + 0.06, 0);
        const sp = new THREE.OctahedronGeometry(0.048, 0);
        sp.scale(0.62, 1.55, 0.38);
        pushPart(secIronParts, sp, kx, leafTopY + 0.16, 0);
      }

      // Upper & lower scroll rings inside gate leaf friezes
      const rCount = Math.max(3, Math.floor(leafW / 0.44));
      for (let r = 0; r < rCount; r++) {
        const rx = dir * (0.06 + ((r + 0.5) / rCount) * (leafW - 0.12));
        pushPart(secIronParts, new THREE.TorusGeometry(0.115, 0.017, 6, 12), rx, leafTopY - 0.19, 0);
        pushPart(secIronParts, new THREE.TorusGeometry(0.145, 0.017, 6, 12), rx, leafBotY + 0.28, 0);
      }

      // Lower panel X-bracing
      const xCells = Math.max(2, Math.floor(leafW / 0.85));
      const xW = (leafW - 0.12) / xCells;
      for (let x = 0; x < xCells; x++) {
        const xx = dir * (0.06 + (x + 0.5) * xW);
        const diagLen = Math.hypot(xW, 0.44);
        const tilt = Math.atan2(xW, 0.44);
        pushPart(secIronParts, new THREE.BoxGeometry(0.026, diagLen, 0.026), xx, leafBotY + 0.28, 0, tilt);
        pushPart(secIronParts, new THREE.BoxGeometry(0.026, diagLen, 0.026), xx, leafBotY + 0.28, 0, -tilt);
      }

      // Brushed-steel forged barrel hinges (3 per leaf) + D-handles + central lock plate
      for (const hy of [leafBotY + 0.32, leafBotY + leafH * 0.52, leafTopY - 0.28] as const) {
        pushPart(secSteelHardwareParts, new THREE.CylinderGeometry(0.032, 0.032, 0.15, 8), outerX + dir * 0.05, hy, 0);
      }
      pushPart(secSteelHardwareParts, new THREE.BoxGeometry(0.038, 0.26, 0.038), dir * 0.18, 1.18, 0.085);
      pushPart(secSteelHardwareParts, new THREE.BoxGeometry(0.038, 0.26, 0.038), dir * 0.18, 1.18, -0.085);
      pushPart(secSteelHardwareParts, new THREE.BoxGeometry(0.11, 0.22, 0.098), dir * 0.08, 1.16, 0);
    }

    // Center astragal overlap bar & drop bolt
    pushPart(secIronParts, new THREE.BoxGeometry(0.09, leafH + 0.06, 0.026), 0, leafBotY + leafH * 0.5, 0.055);
    pushPart(secSteelHardwareParts, new THREE.CylinderGeometry(0.018, 0.018, 0.48, 8), 0.02, 0.24, 0.072);

    // Overhead arched wrought-iron transom crest tying the paired gate piers together
    const archRx = gate.openingWidth * 0.5 + 0.06;
    const archBaseY = 2.94;
    const archRise = 1.08;
    const archSegs = 18;
    for (let s = 0; s < archSegs; s++) {
      const t0 = s / archSegs;
      const t1 = (s + 1) / archSegs;
      const tm = (t0 + t1) * 0.5;
      const x0 = -archRx + t0 * archRx * 2;
      const x1 = -archRx + t1 * archRx * 2;
      const y0 = archBaseY + Math.sin(t0 * Math.PI) * archRise;
      const y1 = archBaseY + Math.sin(t1 * Math.PI) * archRise;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const segL = Math.hypot(dx, dy) + 0.04;
      const ang = Math.atan2(dy, dx);
      pushPart(secIronParts, new THREE.BoxGeometry(segL, 0.075, 0.085), (x0 + x1) * 0.5, (y0 + y1) * 0.5, 0, ang);
      pushPart(secIronParts, new THREE.BoxGeometry(segL, 0.05, 0.07), (x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.22, 0, ang);
      if (s > 0) {
        const spokeY = archBaseY + Math.sin(tm * Math.PI) * archRise;
        pushPart(secIronParts, new THREE.BoxGeometry(0.026, 0.24, 0.026), (x0 + x1) * 0.5, spokeY + 0.11, 0);
        if (s % 2 === 0) {
          pushPart(secIronParts, new THREE.TorusGeometry(0.088, 0.014, 6, 10), (x0 + x1) * 0.5, spokeY + 0.11, 0);
        }
      }
    }
    // Straight horizontal bottom tie bar across transom crest
    pushPart(secIronParts, new THREE.BoxGeometry(gate.openingWidth + 0.14, 0.068, 0.085), 0, archBaseY, 0);
  }

  addMerged(secThresholdParts, parkMats.concreteStep, 'jehangir_secondary_gate_thresholds', false);
  addMerged(secMasonryBodyParts, parkMats.ochrePlaster, 'jehangir_secondary_gate_piers', castShadows);
  addMerged(secMasonryTrimParts, parkMats.ochreTrim, 'jehangir_secondary_gate_trim', castShadows);
  addMerged(secIronParts, parkMats.ironGreen, 'jehangir_secondary_gate_ironwork', castShadows);
  addMerged(secSteelHardwareParts, parkMats.brushedSteel, 'jehangir_secondary_gate_hardware', false);

  // ---------------------------------------------------------------------------
  // 5 Close-Up Stage 3 Inspection Camera Presets
  // ---------------------------------------------------------------------------
  const secGate = secondaryGates[0] ?? gates[0];
  const cameraPresets: JahangirParkCameraPreset[] = [
    {
      id: 'perimeter_hero_bay',
      label: 'Perimeter — Dwarf Wall & Ornamental Ironwork',
      position: [
        heroBayPos.x + heroBayOut.x * 8.2 + heroBayTan.x * 5.2,
        2.1,
        heroBayPos.z + heroBayOut.z * 8.2 + heroBayTan.z * 5.2,
      ],
      target: [heroBayPos.x, 1.55, heroBayPos.z],
      fov: 46,
      notes: 'Street-level three-quarter view along grounded ochre dwarf wall, rusticated piers, scroll rings, X-braces & spearhead ironwork.',
    },
    {
      id: 'perimeter_pier_coping_detail',
      label: 'Perimeter — Molded Pier & Coping Detail',
      position: [
        heroBayPos.x + heroBayOut.x * 3.8 + heroBayTan.x * 2.1,
        1.85,
        heroBayPos.z + heroBayOut.z * 3.8 + heroBayTan.z * 2.1,
      ],
      target: [heroBayPos.x, 1.45, heroBayPos.z],
      fov: 42,
      notes: 'Close-up on beveled coping ledge, brushed-steel rail shoes, forged scroll rings, plinth grounding & molded pier capital.',
    },
    {
      id: 'perimeter_corner_junction',
      label: 'Perimeter — Corner Pier Junction',
      position: [cornerPos.x + cornerOut.x * 9.5, 2.8, cornerPos.z + cornerOut.z * 9.5],
      target: [cornerPos.x, 1.6, cornerPos.z],
      fov: 46,
      notes: 'Confirms beefier corner pier cleanly joins angled perimeter wall segments with zero floating gaps.',
    },
    {
      id: 'perimeter_secondary_gate_hero',
      label: 'Perimeter — Secondary Entrance Gate',
      position: [
        secGate.center.x + secGate.outX * 11.5,
        2.5,
        secGate.center.z + secGate.outZ * 11.5,
      ],
      target: [secGate.center.x, 1.85, secGate.center.z],
      fov: 46,
      notes: 'Monumental paired piers with orb crowns, grounded stone threshold, arched iron transom crest, scroll friezes & brushed-steel hardware.',
    },
    {
      id: 'perimeter_aerial_loop',
      label: 'Perimeter — Aerial Enclosure Loop',
      position: [parkCentroid.x + 125, 118, parkCentroid.z + 115],
      target: [parkCentroid.x, 0.8, parkCentroid.z],
      fov: 46,
      notes: 'Elevated overview confirming the continuous Stage 3 perimeter wall & 4 gates trace OSM way/313212947.',
    },
  ];

  return { cameraPresets };
}
