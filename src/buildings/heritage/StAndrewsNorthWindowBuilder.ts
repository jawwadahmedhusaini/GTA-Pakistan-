import * as THREE from 'three';
import type { StAndrewsMaterialBundle } from './StAndrewsMaterials';

/**
 * Dimensional specification for the NNW five-light geometrically traced window
 * and upper gable trefoil louver vents of St. Andrew's Scottish Kirk
 * (1867–1868, T. G. Newnham), calibrated directly to the SA-03 pierced NNW
 * gable opening and attached exterior reference photographs.
 */
export interface StAndrewsNorthWindowSpec {
  /** Preserved SA-03 structural pointed-arch opening width (3.80 m). */
  openingWidth: number;
  /** Structural sill elevation above ground datum (4.65 m). */
  sillY: number;
  /** Arch springing elevation above ground datum (8.35 m). */
  springY: number;
  /** Pointed arch apex elevation above ground datum (10.45 m). */
  apexY: number;
  /** Gable wall thickness (0.72 m). Outer NNW face at z = 0; inner face at z = +wallThickness. */
  wallThickness: number;
  /** Verified vertical lancet light count from NNW rear photograph. */
  lightCount: number;
  /** Carved stone tracery bar thickness along Z inside wall reveal. */
  traceryDepth: number;
  /** Glazing plane Z offset inward (+Z toward nave) strictly behind stone mullions & tracery. */
  glazingZ: number;
}

export const ST_ANDREWS_NORTH_WINDOW_DEFAULT_SPEC: Readonly<StAndrewsNorthWindowSpec> = {
  openingWidth: 3.80,
  sillY: 4.65,
  springY: 8.35,
  apexY: 10.45,
  wallThickness: 0.72,
  lightCount: 5,
  traceryDepth: 0.24,
  glazingZ: 0.48,
};

export interface StAndrewsNorthWindowBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  spec: StAndrewsNorthWindowSpec;
}

/** Evaluated Y coordinate along the SA-03 pointed arch curve for |x| <= hw. */
export function evalPointedArchY(
  x: number,
  halfWidth: number,
  springY: number,
  apexY: number,
): number {
  const ax = Math.min(halfWidth, Math.abs(x));
  const t = halfWidth > 1e-6 ? ax / halfWidth : 0;
  return apexY - (apexY - springY) * (1 - Math.cos(t * Math.PI * 0.5) ** 0.85);
}

function applyNorthStoneUV(geo: THREE.BufferGeometry, uvScale: number = 0.32): THREE.BufferGeometry {
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  if (!pos || !norm) return geo;

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (az >= ax && az >= ay) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else if (ax >= ay) {
      uvs[i * 2] = z * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createBoxUV(w: number, h: number, d: number, uvScale: number = 0.34): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  return applyNorthStoneUV(geo, uvScale);
}

function tracePointedArchOutlineCCW(
  target: THREE.Shape,
  cx: number,
  halfWidth: number,
  baseY: number,
  springY: number,
  apexY: number,
  archSegments: number = 14,
): void {
  target.moveTo(cx - halfWidth, baseY);
  target.lineTo(cx + halfWidth, baseY);
  target.lineTo(cx + halfWidth, springY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = cx + halfWidth * (1 - t);
    const y = evalPointedArchY(x - cx, halfWidth, springY, apexY);
    target.lineTo(x, y);
  }
  target.lineTo(cx, apexY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = cx - halfWidth * t;
    const y = evalPointedArchY(x - cx, halfWidth, springY, apexY);
    target.lineTo(x, y);
  }
  target.lineTo(cx - halfWidth, springY);
  target.closePath();
}

function addPointedArchHoleCW(
  shape: THREE.Shape,
  cx: number,
  halfWidth: number,
  baseY: number,
  springY: number,
  apexY: number,
  archSegments: number = 14,
): void {
  const hole = new THREE.Path();
  hole.moveTo(cx - halfWidth, baseY);
  hole.lineTo(cx - halfWidth, springY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = cx - halfWidth * (1 - t);
    const y = evalPointedArchY(x - cx, halfWidth, springY, apexY);
    hole.lineTo(x, y);
  }
  hole.lineTo(cx, apexY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = cx + halfWidth * t;
    const y = evalPointedArchY(x - cx, halfWidth, springY, apexY);
    hole.lineTo(x, y);
  }
  hole.lineTo(cx + halfWidth, springY);
  hole.lineTo(cx + halfWidth, baseY);
  hole.closePath();
  shape.holes.push(hole);
}

/** Builds a pointed arch glazing plane bounded cleanly by `[sillY .. apexY]`. */
function createPointedArchGlazingGeo(
  width: number,
  sillY: number,
  springY: number,
  apexY: number,
  thickness: number,
  archSegments: number = 14,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  tracePointedArchOutlineCCW(shape, 0, width * 0.5, sillY, springY, apexY, archSegments);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness * 0.5);
  return applyNorthStoneUV(geo, 0.35);
}

/** Builds an extruded pointed surround order (hollow band around the window reveal). */
function createSurroundBandGeo(
  outerHalfW: number,
  innerHalfW: number,
  sillY: number,
  outerSpringY: number,
  outerApexY: number,
  innerSpringY: number,
  innerApexY: number,
  depth: number,
  zStart: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  tracePointedArchOutlineCCW(shape, 0, outerHalfW, sillY, outerSpringY, outerApexY, 16);
  addPointedArchHoleCW(shape, 0, innerHalfW, sillY + 0.04, innerSpringY, innerApexY, 16);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, zStart);
  return applyNorthStoneUV(geo, 0.34);
}

/** Builds a projecting pointed drip-mould hood arch (springing down to label-stop level). */
function createPointedDripHoodGeo(
  innerHalfW: number,
  bandW: number,
  springY: number,
  apexY: number,
  depth: number,
  zFront: number,
): THREE.BufferGeometry {
  const outerHalfW = innerHalfW + bandW;
  const shape = new THREE.Shape();
  const baseDropY = springY - 0.14;
  shape.moveTo(-outerHalfW, baseDropY);
  shape.lineTo(-innerHalfW, baseDropY);
  shape.lineTo(-innerHalfW, springY);
  for (let s = 1; s < 16; s++) {
    const t = s / 16;
    const x = -innerHalfW * (1 - t);
    shape.lineTo(x, evalPointedArchY(x, innerHalfW, springY, apexY));
  }
  shape.lineTo(0, apexY);
  for (let s = 1; s < 16; s++) {
    const t = s / 16;
    const x = innerHalfW * t;
    shape.lineTo(x, evalPointedArchY(x, innerHalfW, springY, apexY));
  }
  shape.lineTo(innerHalfW, springY);
  shape.lineTo(innerHalfW, baseDropY);
  shape.lineTo(outerHalfW, baseDropY);
  shape.lineTo(outerHalfW, springY);
  for (let s = 1; s < 16; s++) {
    const t = s / 16;
    const x = outerHalfW * (1 - t);
    shape.lineTo(x, evalPointedArchY(x, outerHalfW, springY, apexY + bandW * 1.06));
  }
  shape.lineTo(0, apexY + bandW * 1.06);
  for (let s = 1; s < 16; s++) {
    const t = s / 16;
    const x = -outerHalfW * t;
    shape.lineTo(x, evalPointedArchY(x, outerHalfW, springY, apexY + bandW * 1.06));
  }
  shape.lineTo(-outerHalfW, springY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, zFront);
  return applyNorthStoneUV(geo, 0.36);
}

/** Builds a chamfered mullion profile extruded vertically along Y. */
function createChamferedMullionGeo(
  widthX: number,
  depthZ: number,
  heightY: number,
): THREE.BufferGeometry {
  const hw = widthX * 0.5;
  const hd = depthZ * 0.5;
  const ch = Math.min(hw * 0.35, hd * 0.32);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + ch, -hd);
  shape.lineTo(hw - ch, -hd);
  shape.lineTo(hw, -hd + ch);
  shape.lineTo(hw, hd - ch);
  shape.lineTo(hw - ch, hd);
  shape.lineTo(-hw + ch, hd);
  shape.lineTo(-hw, hd - ch);
  shape.lineTo(-hw, -hd + ch);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: heightY, bevelEnabled: false });
  // Extrude runs along +Z; rotate -PI/2 around X so extrusion runs vertically along +Y
  geo.rotateX(-Math.PI / 2);
  return applyNorthStoneUV(geo, 0.42);
}

/**
 * Reconstructs the opposite-end (NNW) five-light Gothic window of St. Andrew's Scottish Kirk.
 *
 * Local frame matches `gableGroupNorth` at `(uCenter, 0, zNorth)` inside `kirkFrame`:
 * - Outward NNW normal = `-Z`
 * - Gable wall thickness = `0.72 m` spanning `z = 0.00` (outer face) to `z = +0.72` (inner face)
 * - 4 vertical carved stone mullions dividing into 5 slender lancet lights
 * - Real extruded geometric Gothic tracery head (central pierced circular quatrefoil oculus,
 *   paired sub-arch oculi, flanking spandrel eyelets, and 5 pointed lancet heads)
 * - Strictly recessed muted leaded daylight glazing behind mullions and tracery
 */
export function buildStAndrewsNorthWindow(
  materials: StAndrewsMaterialBundle,
  castShadows: boolean,
  idPrefix: string = 'saint_andrews_church',
  specOverrides: Partial<StAndrewsNorthWindowSpec> = {},
): StAndrewsNorthWindowBuildResult {
  const spec: StAndrewsNorthWindowSpec = {
    ...ST_ANDREWS_NORTH_WINDOW_DEFAULT_SPEC,
    ...specOverrides,
  };

  const group = new THREE.Group();
  group.name = `${idPrefix}_north_window`;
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

  const wallT = spec.wallThickness; // 0.72
  const openHW = spec.openingWidth * 0.5; // 1.90
  const clearHW = 1.74; // 3.48 m clear glazed span across 5 lancets
  const sillTopY = spec.sillY + 0.04; // 4.69

  group.userData = {
    stage: 'SA-07',
    lightCount: spec.lightCount,
    mullionCount: spec.lightCount - 1,
    hasTemporaryPlaceholder: false,
    outwardNormalLocal: { x: 0, y: 0, z: -1 },
    openingWidthMeters: spec.openingWidth,
    openingHeightMeters: spec.apexY - spec.sillY,
  };

  // 1. Stepped dressed stone outer & inner chamfered reveal surrounds spanning full 0.72 m wall depth
  const outerRevealGeo = trackGeo(
    createSurroundBandGeo(
      openHW + 0.16,
      openHW - 0.06,
      spec.sillY,
      spec.springY,
      spec.apexY + 0.08,
      spec.springY,
      spec.apexY - 0.04,
      wallT + 0.04,
      -0.02,
    ),
  );
  group.add(makeMesh(outerRevealGeo, materials.roseCarvedStone, `${idPrefix}_north_window_outer_surround`, castShadows));

  const innerRevealGeo = trackGeo(
    createSurroundBandGeo(
      openHW - 0.04,
      clearHW,
      spec.sillY,
      spec.springY,
      spec.apexY - 0.02,
      spec.springY,
      spec.apexY - 0.15,
      wallT - 0.10,
      0.06,
    ),
  );
  group.add(makeMesh(innerRevealGeo, materials.ashlarCarved, `${idPrefix}_north_window_inner_reveal`, castShadows));

  // Engaged corner nook shafts along left & right vertical jambs + spring capitals
  const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.072, spec.springY - sillTopY - 0.18, 10));
  const capGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.075, 0.18, 10));
  const baseGeo = trackGeo(createBoxUV(0.20, 0.14, 0.20, 0.45));
  for (const [sName, sx] of [
    ['west', -clearHW - 0.02],
    ['east', clearHW + 0.02],
  ] as const) {
    const shaft = makeMesh(shaftGeo, materials.roseCarvedStone, `${idPrefix}_north_window_jamb_shaft_${sName}`, false);
    shaft.position.set(sx, sillTopY + (spec.springY - sillTopY - 0.18) * 0.5, 0.10);
    const cap = makeMesh(capGeo, materials.roseCarvedStone, `${idPrefix}_north_window_jamb_cap_${sName}`, false);
    cap.position.set(sx, spec.springY - 0.09, 0.10);
    const base = makeMesh(baseGeo, materials.roseCarvedStone, `${idPrefix}_north_window_jamb_base_${sName}`, false);
    base.position.set(sx, sillTopY + 0.05, 0.10);
    group.add(shaft, cap, base);
  }

  // 2. Projecting weathered sloped stone sill + lower apron stringcourse
  const sillShape = new THREE.Shape();
  sillShape.moveTo(-0.24, -0.06);
  sillShape.lineTo(wallT + 0.05, -0.06);
  sillShape.lineTo(wallT + 0.05, 0.16);
  sillShape.lineTo(0.06, 0.16);
  sillShape.lineTo(-0.24, 0.06);
  sillShape.closePath();
  const sillGeo = trackGeo(new THREE.ExtrudeGeometry(sillShape, { depth: spec.openingWidth + 0.62, bevelEnabled: false }));
  sillGeo.translate(0, 0, -(spec.openingWidth + 0.62) * 0.5);
  // Rotate +PI/2 around Y: shape X -> +Z outward? Wait: rotateY(-PI/2) maps (x, y, z) -> (-z, y, x). Let's map x -> +z with rotateY(-PI/2)!
  // Wait: under rotateY(-PI/2), point (x, y, 0) goes to (0, y, x)! Verify: rotY(-90): x' = -z*sin(-90) + x*cos(-90)?
  // Wait: Three.js rotateY(theta): x' = x*cos(t) + z*sin(t), z' = -x*sin(t) + z*cos(t).
  // For theta = -PI/2: sin = -1, cos = 0 -> x' = -z, z' = +x! Yes: shape X maps directly to +Z!
  sillGeo.rotateY(-Math.PI / 2);
  applyNorthStoneUV(sillGeo, 0.34);
  const sillMesh = makeMesh(sillGeo, materials.roseCarvedStone, `${idPrefix}_north_window_sill`, castShadows);
  sillMesh.position.set(0, spec.sillY - 0.10, 0);
  group.add(sillMesh);

  // 3. Projecting NNW (-Z) pointed drip-mould hood arch & carved square label stops
  const hoodGeo = trackGeo(
    createPointedDripHoodGeo(openHW - 0.02, 0.24, spec.springY, spec.apexY + 0.02, 0.24, -0.20),
  );
  group.add(makeMesh(hoodGeo, materials.roseCarvedStone, `${idPrefix}_north_window_hood`, castShadows));

  const stopGeo = trackGeo(createBoxUV(0.26, 0.22, 0.24, 0.4));
  for (const [stopName, sx] of [
    ['west', -(openHW + 0.10)],
    ['east', openHW + 0.10],
  ] as const) {
    const stop = makeMesh(stopGeo, materials.roseCarvedStone, `${idPrefix}_north_window_hood_stop_${stopName}`, false);
    stop.position.set(sx, spec.springY - 0.18, -0.09);
    group.add(stop);
  }

  // 4. Four slender vertical carved stone mullions (5 lancet lights)
  const bayWidth = (clearHW * 2) / spec.lightCount; // 0.696 m
  const mullionZ = 0.27;
  const traceryBaseY = 7.90;
  const mullionH = traceryBaseY - sillTopY + 0.08;
  const primaryMullionGeo = trackGeo(createChamferedMullionGeo(0.125, 0.26, spec.springY - sillTopY + 0.35));
  const secondaryMullionGeo = trackGeo(createChamferedMullionGeo(0.10, 0.22, mullionH));
  const mullionCapGeo = trackGeo(createBoxUV(0.16, 0.11, 0.28, 0.48));
  const mullionBaseGeo = trackGeo(createBoxUV(0.17, 0.11, 0.28, 0.48));

  for (let m = 0; m < spec.lightCount - 1; m++) {
    const mx = -clearHW + (m + 1) * bayWidth; // [-1.044, -0.348, +0.348, +1.044]
    const isPrimary = m === 1 || m === 2;
    const mGeo = isPrimary ? primaryMullionGeo : secondaryMullionGeo;
    const mullion = makeMesh(mGeo, materials.roseCarvedStone, `${idPrefix}_north_window_mullion_${m}`, castShadows);
    mullion.position.set(mx, sillTopY, mullionZ);

    const mBase = makeMesh(mullionBaseGeo, materials.roseCarvedStone, `${idPrefix}_north_window_mullion_base_${m}`, false);
    mBase.position.set(mx, sillTopY + 0.055, mullionZ);
    group.add(mullion, mBase);

    if (isPrimary) {
      const mCap = makeMesh(mullionCapGeo, materials.roseCarvedStone, `${idPrefix}_north_window_mullion_cap_${m}`, false);
      mCap.position.set(mx, spec.springY - 0.12, mullionZ);
      group.add(mCap);
    }
  }

  // 5. Genuine 3D Extruded Geometric Gothic Tracery Plate (y = 7.90 .. 10.35 m, z = +0.16 .. +0.40)
  // Built directly from the arch contour with pierced CW holes so light passes cleanly through all eyes.
  const traceryShape = new THREE.Shape();
  tracePointedArchOutlineCCW(traceryShape, 0, clearHW + 0.05, traceryBaseY, spec.springY, spec.apexY - 0.12, 16);

  // Five individual lancet light heads (bay 2 central light rises taller below the central oculus)
  const lancetSpecs = [
    { cx: -clearHW + bayWidth * 0.5, hw: 0.275, springY: 8.00, apexY: 8.34 },
    { cx: -clearHW + bayWidth * 1.5, hw: 0.275, springY: 8.02, apexY: 8.40 },
    { cx: 0, hw: 0.275, springY: 8.15, apexY: 8.84 },
    { cx: clearHW - bayWidth * 1.5, hw: 0.275, springY: 8.02, apexY: 8.40 },
    { cx: clearHW - bayWidth * 0.5, hw: 0.275, springY: 8.00, apexY: 8.34 },
  ];
  for (const ls of lancetSpecs) {
    addPointedArchHoleCW(traceryShape, ls.cx, ls.hw, traceryBaseY + 0.02, ls.springY, ls.apexY, 8);
  }

  // Central large geometric circular oculus in the apex spandrel (center = (0, 9.48), r = 0.42)
  const centerOculusY = 9.48;
  const centerOculusR = 0.42;
  const centerHole = new THREE.Path();
  centerHole.absarc(0, centerOculusY, centerOculusR, 0, Math.PI * 2, true);
  traceryShape.holes.push(centerHole);

  // Two paired secondary sub-arch circular oculi flanking central bay (center = (±1.044, 8.78), r = 0.22)
  for (const sideSign of [-1, 1] as const) {
    const subHole = new THREE.Path();
    subHole.absarc(sideSign * 1.044, 8.78, 0.22, 0, Math.PI * 2, true);
    traceryShape.holes.push(subHole);

    // Upper pierced spandrel eyelets tucked cleanly between central oculus, sub-arch, and outer arch
    const eyeHole = new THREE.Path();
    eyeHole.absarc(sideSign * 0.70, 9.36, 0.135, 0, Math.PI * 2, true);
    traceryShape.holes.push(eyeHole);
  }

  const traceryGeo = trackGeo(
    new THREE.ExtrudeGeometry(traceryShape, {
      depth: spec.traceryDepth,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 1,
      curveSegments: 24,
    }),
  );
  traceryGeo.translate(0, 0, 0.155);
  applyNorthStoneUV(traceryGeo, 0.42);
  group.add(makeMesh(traceryGeo, materials.roseCarvedStone, `${idPrefix}_north_window_tracery_plate`, castShadows));

  // Projecting chamfered circular stone mouldings & subtle inner quatrefoil cusps on central oculus
  const centerRingGeo = trackGeo(new THREE.TorusGeometry(centerOculusR + 0.04, 0.048, 8, 28));
  applyNorthStoneUV(centerRingGeo, 0.5);
  const centerRing = makeMesh(centerRingGeo, materials.roseCarvedStone, `${idPrefix}_north_window_oculus_ring`, false);
  centerRing.position.set(0, centerOculusY, 0.15);
  group.add(centerRing);

  const cuspGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, spec.traceryDepth * 0.8, 8));
  cuspGeo.rotateX(Math.PI / 2);
  for (let c = 0; c < 4; c++) {
    const a = (c / 4) * Math.PI * 2 + Math.PI / 4;
    const cusp = makeMesh(cuspGeo, materials.roseCarvedStone, `${idPrefix}_north_window_oculus_cusp_${c}`, false);
    cusp.position.set(Math.cos(a) * (centerOculusR - 0.04), centerOculusY + Math.sin(a) * (centerOculusR - 0.04), 0.27);
    group.add(cusp);
  }

  const subRingGeo = trackGeo(new THREE.TorusGeometry(0.245, 0.036, 7, 20));
  applyNorthStoneUV(subRingGeo, 0.5);
  for (const [sName, sx] of [
    ['west', -1.044],
    ['east', 1.044],
  ] as const) {
    const sr = makeMesh(subRingGeo, materials.roseCarvedStone, `${idPrefix}_north_window_sub_oculus_${sName}`, false);
    sr.position.set(sx, 8.78, 0.15);
    group.add(sr);
  }

  // 6. Horizontal wrought-iron glazing saddle bars & vertical lead cames immediately in front of recessed glass
  const saddleBarGeo = trackGeo(new THREE.BoxGeometry(clearHW * 2 - 0.06, 0.026, 0.026));
  const barCount = 5;
  for (let bIdx = 0; bIdx < barCount; bIdx++) {
    const by = sillTopY + 0.55 + (bIdx / (barCount - 1)) * (traceryBaseY - sillTopY - 0.85);
    const bar = makeMesh(saddleBarGeo, materials.leadCameMetal, `${idPrefix}_north_window_saddle_bar_${bIdx}`, false);
    bar.position.set(0, by, spec.glazingZ - 0.04);
    group.add(bar);
  }

  // 7. Strictly recessed leaded daylight glazing behind mullions and carved stone tracery (z = +0.48)
  const lightGlassH = traceryBaseY - sillTopY + 0.06;
  const lightGlassW = bayWidth - 0.08;
  const lightGlassGeo = trackGeo(createBoxUV(lightGlassW, lightGlassH, 0.036, 0.28));
  for (let l = 0; l < spec.lightCount; l++) {
    const lx = -clearHW + (l + 0.5) * bayWidth;
    const glassMat = l === 2 ? materials.roseBorderAmber : materials.roseMainGlass;
    const lightGlass = makeMesh(
      lightGlassGeo,
      glassMat,
      `${idPrefix}_north_window_glazing_light_${l}`,
      false,
    );
    lightGlass.position.set(lx, sillTopY + lightGlassH * 0.5, spec.glazingZ);
    group.add(lightGlass);
  }

  const traceryGlassGeo = trackGeo(
    createPointedArchGlazingGeo(clearHW * 2 - 0.04, traceryBaseY, spec.springY, spec.apexY - 0.16, 0.034, 14),
  );
  const traceryGlass = makeMesh(
    traceryGlassGeo,
    materials.roseMainGlass,
    `${idPrefix}_north_window_glazing_main`,
    false,
  );
  traceryGlass.position.set(0, 0, spec.glazingZ + 0.01);
  group.add(traceryGlass);

  return { group, geometries, spec };
}

export interface StAndrewsGableVentOptions {
  /** 'south' (+Z outward on SSE front gable) or 'north' (-Z outward on NNW rear gable). */
  side: 'south' | 'north';
  width: number;
  sillY: number;
  springY: number;
  apexY: number;
  wallThickness: number;
}

export interface StAndrewsGableVentBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
}

/**
 * Builds the 3-light louvered trefoil gable vent observed in BOTH contemporary photographs
 * high inside the SSE (above rose window) and NNW (above 5-light window) gables.
 * Built in facing = -Z (NNW) local space and rotated PI for SSE (+Z).
 */
export function buildStAndrewsGableVent(
  materials: StAndrewsMaterialBundle,
  castShadows: boolean,
  idPrefix: string,
  opts: StAndrewsGableVentOptions,
): StAndrewsGableVentBuildResult {
  const group = new THREE.Group();
  group.name = `${idPrefix}_${opts.side}_gable_vent`;
  group.rotation.y = opts.side === 'south' ? Math.PI : 0;

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    cast: boolean = false,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  const hw = opts.width * 0.5;
  const clearHW = hw - 0.08;
  const wallT = opts.wallThickness;

  // Stone reveal surround around the pierced 3-light gable vent opening
  const frameGeo = trackGeo(
    createSurroundBandGeo(
      hw + 0.10,
      clearHW,
      opts.sillY,
      opts.springY,
      opts.apexY + 0.04,
      opts.springY,
      opts.apexY - 0.05,
      wallT + 0.02,
      -0.01,
    ),
  );
  group.add(makeMesh(frameGeo, materials.roseCarvedStone, `${group.name}_surround`, castShadows));

  // Projecting stone sill + pointed trefoil hood mould
  const sillGeo = trackGeo(createBoxUV(opts.width + 0.34, 0.16, wallT + 0.22, 0.36));
  const sill = makeMesh(sillGeo, materials.roseCarvedStone, `${group.name}_sill`, false);
  sill.position.set(0, opts.sillY - 0.06, wallT * 0.5 - 0.06);
  group.add(sill);

  const hoodGeo = trackGeo(
    createPointedDripHoodGeo(hw, 0.16, opts.springY, opts.apexY, 0.16, -0.14),
  );
  group.add(makeMesh(hoodGeo, materials.roseCarvedStone, `${group.name}_hood`, false));

  // Two slender stone mullions dividing into 3 narrow vertical openings
  const mullionH = opts.springY - opts.sillY + 0.28;
  const mullionGeo = trackGeo(createChamferedMullionGeo(0.075, 0.18, mullionH));
  const bayW = (clearHW * 2) / 3;
  for (const [mIdx, mx] of [
    [0, -bayW * 0.5],
    [1, bayW * 0.5],
  ] as const) {
    const mMesh = makeMesh(mullionGeo, materials.roseCarvedStone, `${group.name}_mullion_${mIdx}`, false);
    mMesh.position.set(mx, opts.sillY, 0.18);
    group.add(mMesh);
  }

  // Carved trefoil cusp lobes inside the head above the 3 lights
  const cuspGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 10));
  cuspGeo.rotateX(Math.PI / 2);
  for (const [cIdx, cx, cy] of [
    [0, -0.26, opts.springY + 0.06],
    [1, 0.26, opts.springY + 0.06],
  ] as const) {
    const lobe = makeMesh(cuspGeo, materials.roseCarvedStone, `${group.name}_cusp_${cIdx}`, false);
    lobe.position.set(cx, cy, 0.18);
    group.add(lobe);
  }

  // Recessed angled dark timber louver slats + shadow backing
  const slatGeo = trackGeo(createBoxUV(clearHW * 1.94, 0.045, 0.14, 0.45));
  const slatCount = 7;
  for (let s = 0; s < slatCount; s++) {
    const sy = opts.sillY + 0.14 + (s / (slatCount - 1)) * (opts.springY - opts.sillY - 0.18);
    const slat = makeMesh(slatGeo, materials.towerLouverTimber, `${group.name}_louver_${s}`, false);
    slat.position.set(0, sy, 0.30);
    slat.rotation.x = 0.52;
    group.add(slat);
  }

  const backGeo = trackGeo(createPointedArchGlazingGeo(clearHW * 1.92, opts.sillY, opts.springY, opts.apexY - 0.08, 0.06, 10));
  const back = makeMesh(backGeo, materials.interiorShadow, `${group.name}_backing`, false);
  back.position.set(0, 0, 0.44);
  group.add(back);

  return { group, geometries };
}
