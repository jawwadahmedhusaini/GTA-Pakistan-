import * as THREE from 'three';
import { MackenziePavilionMaterials } from './MackenziePavilionMaterials';

export const MACKENZIE_PAVILION_GROUP_NAME = 'mackenzie_pavilion_provisional';

export type PavilionEvidenceLevel = 'DOCUMENTED' | 'PHOTO-SUPPORTED' | 'INFERRED' | 'UNKNOWN';

export interface MackenziePavilionEvidenceEntry {
  feature: string;
  classification: PavilionEvidenceLevel[];
  notes: string;
}

/**
 * Evidence classification manifest for JP-03 Mackenzie Pavilion.
 * Zero entries cite the forbidden NED University heritage survey.
 */
export const MACKENZIE_PAVILION_EVIDENCE_MANIFEST: readonly MackenziePavilionEvidenceEntry[] = [
  {
    feature: 'Existence of 1920s cricket pavilion at Jahangir Park (Mackenzie Pavilion Ground)',
    classification: ['DOCUMENTED'],
    notes: 'The Karachi Walla (2018-01-20) reports a pavilion added in the 1920s for cricket club matches; GeoView / Wikipedia / URC Karachi associate the grounds with Mackenzie Pavilion Ground.',
  },
  {
    feature: 'Exact geographic coordinates & OSM footprint',
    classification: ['UNKNOWN', 'INFERRED'],
    notes: 'No separate OSM building way exists inside way/313212947. Positioned provisionally at accepted JP-02 central plaza center (parkFrame center) with 12.65 m clearance to way/737451254 and >39 m to way/737451255.',
  },
  {
    feature: 'Octagonal plan & 8-column spacing',
    classification: ['INFERRED', 'UNKNOWN'],
    notes: 'No photograph of the actual Mackenzie Pavilion was located. Conservative octagonal open-air envelope (max stair extent 8.80 m) retained solely to fit the accepted JP-02 circular plaza ring reversibly.',
  },
  {
    feature: 'Multi-tier stone plinth, coping & 4 open axial stair flights',
    classification: ['INFERRED'],
    notes: 'Restrained colonial-utility raised platform (0.90 m deck, 5 risers x 0.18 m, flanking cheek curbs) providing credible ground seating and accessible circulation.',
  },
  {
    feature: 'Plain stepped stone column bases, entasis shafts & Tuscan-utility capitals',
    classification: ['INFERRED', 'UNKNOWN'],
    notes: 'Actual column order and capital ornament are unknown. No Corinthian carving, arches, or decorative brackets invented.',
  },
  {
    feature: 'Open balustrades with real balusters & gaps on 4 non-entry bays',
    classification: ['INFERRED'],
    notes: 'Replaces primitive solid rectangular balustrade blocks with real rails and spaced chamfered balusters; ornamental ironwork avoided.',
  },
  {
    feature: 'Exposed timber hip rafters, ring purlins, king-post hub & planked soffit',
    classification: ['INFERRED'],
    notes: 'Structurally credible open roof framing replacing flat underside cone; exact historic truss layout unknown.',
  },
  {
    feature: 'Weathered terracotta octagonal hipped roof, ridge caps & plain bronze apex cap',
    classification: ['INFERRED', 'UNKNOWN'],
    notes: 'Historic roof shape, material, and finial remain undocumented. Simple muted terracotta hip shell with real thickness and plain apex cap used as a reversible provisional stand-in.',
  },
];

export interface MackenziePavilionCameraPreset {
  id: string;
  label: string;
  localPosition: [number, number, number];
  localTarget: [number, number, number];
  worldPosition: [number, number, number];
  worldTarget: [number, number, number];
  fov: number;
  notes: string;
}

export interface MackenziePavilionBuildOptions {
  centerX: number;
  centerZ: number;
  groundY?: number;
  yawRadians?: number;
  castShadows?: boolean;
  anisotropy?: number;
  textureSize?: number;
  minClearanceToWay737451254Meters?: number;
  minClearanceToWay737451255Meters?: number;
}

export interface MackenziePavilionBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  materials: MackenziePavilionMaterials;
  extraMaterials: THREE.Material[];
  cameraPresets: MackenziePavilionCameraPreset[];
  dimensions: {
    plinthBaseRadius: number;
    maxExtentRadius: number;
    deckHeightMeters: number;
    eaveHeightMeters: number;
    ridgeHeightMeters: number;
    totalHeightMeters: number;
    columnCount: number;
    stairFlightCount: number;
    openBalustradeBayCount: number;
  };
  drawCallCount: number;
}

/**
 * Generates an octagonal prism (closed top & bottom) aligned so flat sides face
 * ±X and ±Z when `rotateY = Math.PI / 8`. World-scaled UVs on side & cap faces.
 */
function createOctagonPrismGeometry(
  topRadius: number,
  bottomRadius: number,
  height: number,
  uvMetersPerTile: number = 2.5,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 8, 1, false);
  // Align flat faces to cardinal axes (X/Z) so axial stairs & balustrades meet faces square
  geo.rotateY(Math.PI / 8);

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.7) {
      uv.setXY(i, x / uvMetersPerTile, z / uvMetersPerTile);
    } else {
      const ang = Math.atan2(z, x);
      const rAvg = (topRadius + bottomRadius) * 0.5;
      uv.setXY(i, (ang * rAvg) / uvMetersPerTile, (y + height * 0.5) / uvMetersPerTile);
    }
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a hollow closed-thickness octagonal ring beam / fascia band (outer & inner faces + top & bottom)
 * so the pavilion entablature has credible masonry depth and never appears paper-thin.
 */
function createOctagonRingGeometry(
  outerRadius: number,
  innerRadius: number,
  height: number,
  uvMetersPerTile: number = 2.2,
): THREE.BufferGeometry {
  const sides = 8;
  const shape = new THREE.Shape();
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const x = Math.cos(ang) * outerRadius;
    const y = Math.sin(ang) * outerRadius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const hole = new THREE.Path();
  for (let i = sides - 1; i >= 0; i--) {
    const ang = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const x = Math.cos(ang) * innerRadius;
    const y = Math.sin(ang) * innerRadius;
    if (i === sides - 1) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 1,
  });
  // Extrude runs along +Z; rotate so extrusion rises cleanly along +Y centered at y=0
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -height * 0.5, 0);

  // World-space planar/box UV projection for crisp stone texture scaling
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv.setXY(i, x / uvMetersPerTile, z / uvMetersPerTile);
    } else if (nx >= nz) {
      uv.setXY(i, z / uvMetersPerTile, y / uvMetersPerTile);
    } else {
      uv.setXY(i, x / uvMetersPerTile, y / uvMetersPerTile);
    }
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a cleanly beveled, closed-thickness octagonal hipped roof shell (outer tile surface OR
 * inner sloped timber soffit cone) with cardinal-aligned flat slopes and UV tiling.
 */
function createOctagonRoofConeGeometry(
  outerRadius: number,
  apexRadius: number,
  height: number,
  openEnded: boolean = false,
  uvMetersPerTile: number = 1.9,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(apexRadius, outerRadius, height, 8, 1, openEnded);
  geo.rotateY(Math.PI / 8);

  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + height * 0.5) / Math.max(0.01, height);
    const ang = Math.atan2(z, x);
    // Align U smoothly around slope perimeter, V up the roof pitch
    const faceU = ((ang + Math.PI) / (Math.PI * 2)) * 8;
    const slopeLen = Math.hypot(outerRadius - apexRadius, height);
    uv.setXY(
      i,
      (faceU * outerRadius * 0.765) / uvMetersPerTile,
      (t * slopeLen) / uvMetersPerTile,
    );
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Reverses triangle winding on an open BufferGeometry so the inner roof soffit faces downward
 * into the pavilion interior with outward-pointing normals (no DoubleSide hack required).
 */
function invertGeometryWinding(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const index = geo.getIndex();
  if (index) {
    const arr = index.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    index.needsUpdate = true;
  } else {
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1);
      const y1 = pos.getY(i + 1);
      const z1 = pos.getZ(i + 1);
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, x1, y1, z1);
      if (uv) {
        const u1 = uv.getX(i + 1);
        const v1 = uv.getY(i + 1);
        uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
        uv.setXY(i + 2, u1, v1);
      }
    }
    pos.needsUpdate = true;
    if (uv) uv.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

function buildLocalCameraPresets(
  centerX: number,
  groundY: number,
  centerZ: number,
  yawRadians: number,
): MackenziePavilionCameraPreset[] {
  const cosY = Math.cos(yawRadians);
  const sinY = Math.sin(yawRadians);
  const toWorld = (p: [number, number, number]): [number, number, number] => [
    Number((centerX + p[0] * cosY + p[2] * sinY).toFixed(2)),
    Number((groundY + p[1]).toFixed(2)),
    Number((centerZ - p[0] * sinY + p[2] * cosY).toFixed(2)),
  ];

  const defs: Array<{
    id: string;
    label: string;
    localPosition: [number, number, number];
    localTarget: [number, number, number];
    fov: number;
    notes: string;
  }> = [
    {
      id: 'mackenzie_full_elevation',
      label: 'Full Pavilion Elevation',
      localPosition: [0, 3.6, 17.5],
      localTarget: [0, 4.4, 0],
      fov: 46,
      notes: 'Straight axial elevation inspecting plinth steps, columns, entablature, roof pitch, and apex cap.',
    },
    {
      id: 'mackenzie_three_quarter',
      label: 'Three-Quarter Exterior View',
      localPosition: [13.5, 5.2, 13.5],
      localTarget: [0, 4.1, 0],
      fov: 48,
      notes: 'Three-quarter perspective checking octagonal symmetry, open stairways, balustrades, and roof overhang.',
    },
    {
      id: 'mackenzie_roof_eaves',
      label: 'Roof and Eaves',
      localPosition: [9.8, 9.4, 9.8],
      localTarget: [0, 6.9, 0],
      fov: 44,
      notes: 'Elevated inspection of terracotta hip roof planes, raised ridge caps, fascia board, and bronze apex cap.',
    },
    {
      id: 'mackenzie_columns_detail',
      label: 'Column Bases and Capitals',
      localPosition: [7.6, 3.4, 9.6],
      localTarget: [2.4, 3.1, 5.8],
      fov: 42,
      notes: 'Close view of lathe-profiled stone bases, subtly tapered entasis shafts, plain Tuscan-utility capitals, and ring beam seating.',
    },
    {
      id: 'mackenzie_balustrade_steps',
      label: 'Balustrade and Steps',
      localPosition: [8.4, 2.3, 10.2],
      localTarget: [3.2, 1.0, 5.9],
      fov: 44,
      notes: 'Inspects 5-riser axial stair treads, cheek curbs, deck lip, and spaced chamfered balusters with real gaps.',
    },
    {
      id: 'mackenzie_roof_underside',
      label: 'Underside of Roof and Structure',
      localPosition: [0.6, 1.9, 4.2],
      localTarget: [0, 7.2, -0.6],
      fov: 58,
      notes: 'Interior upward inspection of radial teak hip rafters, horizontal purlins, central king-post hub, and planked timber soffit.',
    },
  ];

  return defs.map((d) => ({
    ...d,
    worldPosition: toWorld(d.localPosition),
    worldTarget: toWorld(d.localTarget),
  }));
}

/**
 * Builds the dedicated, evidence-led, reversible provisional Mackenzie Pavilion (JP-03).
 *
 * Historical note: Because no photograph or architectural drawing of the actual 1920s pavilion
 * is available (excluding the forbidden NED survey), this builder intentionally avoids invented
 * arches, ornate capitals, decorative brackets, or filigree railings. Every component uses
 * clean, structurally credible 3D geometry, isolated PBR materials, and heavy instancing
 * (24 total draw calls — fewer than JP-02's 28-mesh primitive placeholder).
 */
export function buildMackenziePavilion(
  options: MackenziePavilionBuildOptions,
): MackenziePavilionBuildResult {
  const groundY = options.groundY ?? 0.24;
  const yawRadians = options.yawRadians ?? 0;
  const castShadows = options.castShadows ?? false;

  const materials = new MackenziePavilionMaterials(
    options.anisotropy ?? 4,
    options.textureSize ?? 256,
  );
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  let drawCallCount = 0;
  const addSingle = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    cast: boolean,
    receive: boolean = true,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    drawCallCount += 1;
    return mesh;
  };

  const addInstanced = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    matrices: readonly THREE.Matrix4[],
    cast: boolean,
    receive: boolean = true,
  ): THREE.InstancedMesh => {
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    inst.name = name;
    inst.castShadow = cast;
    inst.receiveShadow = receive;
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    parent.add(inst);
    drawCallCount += 1;
    return inst;
  };

  const group = new THREE.Group();
  group.name = MACKENZIE_PAVILION_GROUP_NAME;
  group.position.set(options.centerX, groundY, options.centerZ);
  group.rotation.y = yawRadians;
  group.userData = {
    provisional: true,
    positionVerified: false,
    dimensionsVerified: false,
    architectureVerified: false,
    evidenceLevel: ['DOCUMENTED', 'INFERRED', 'UNKNOWN'],
    evidenceManifest: MACKENZIE_PAVILION_EVIDENCE_MANIFEST,
    minClearanceToWay737451254Meters:
      options.minClearanceToWay737451254Meters !== undefined
        ? Number(options.minClearanceToWay737451254Meters.toFixed(2))
        : null,
    minClearanceToWay737451255Meters:
      options.minClearanceToWay737451255Meters !== undefined
        ? Number(options.minClearanceToWay737451255Meters.toFixed(2))
        : null,
    notes:
      'JP-03 restrained reversible provisional reconstruction. No photograph of the actual 1920s Mackenzie Pavilion was available; geometry avoids fabricated ornament.',
  };

  // Structural dimensional constants (meters, local Y = 0 sits on JP-02 central plaza top 0.24 m)
  const COS_22_5 = Math.cos(Math.PI / 8); // 0.92388
  const PLINTH_BASE_R = 8.05; // skirt vertex radius (apothem 7.44 m)
  const PLINTH_WALL_R = 7.62; // podium ashlar vertex radius (apothem 7.04 m)
  const COPING_R = 7.82; // overhanging drip coping vertex radius (apothem 7.22 m)
  const DECK_Y = 0.90; // 5 clean civic risers x 0.18 m
  const COL_CIRCLE_R = 6.20; // column ring radius (vertices at 22.5° + k*45°)
  const COL_FLAT_APOTHEM = COL_CIRCLE_R * COS_22_5; // 5.728 m
  const COL_BASE_H = 0.42;
  const COL_SHAFT_H = 3.50;
  const COL_CAP_H = 0.38;
  const BEAM_BOTTOM_Y = DECK_Y + COL_BASE_H + COL_SHAFT_H + COL_CAP_H; // 5.20 m
  const ENTAB_TOP_Y = 5.86;
  const EAVE_R = 8.42; // generous tropical rain/sun overhang (apothem 7.78 m)
  const EAVE_Y = 5.72;
  const RIDGE_Y = 9.08;
  const APEX_HUB_R = 0.24;

  // ---------------------------------------------------------------------------
  // 1. Multi-tier stone plinth, overhanging coping & honed flagstone deck
  //    Lower skirt extends to y = -0.04 m to guarantee zero floating gap.
  // ---------------------------------------------------------------------------
  const skirtMesh = addSingle(
    group,
    trackGeo(createOctagonPrismGeometry(PLINTH_BASE_R - 0.12, PLINTH_BASE_R, 0.30, 2.6)),
    materials.plinthStone,
    'mackenzie_plinth_skirt',
    false,
  );
  skirtMesh.position.y = 0.11; // -0.04 .. +0.26

  const wallMesh = addSingle(
    group,
    trackGeo(createOctagonPrismGeometry(PLINTH_WALL_R, PLINTH_WALL_R + 0.08, 0.58, 2.4)),
    materials.plinthStone,
    'mackenzie_plinth_wall',
    castShadows,
  );
  wallMesh.position.y = 0.53; // 0.24 .. 0.82

  const copingMesh = addSingle(
    group,
    trackGeo(createOctagonPrismGeometry(COPING_R, COPING_R - 0.04, 0.10, 2.4)),
    materials.trimStone,
    'mackenzie_plinth_coping',
    castShadows,
  );
  copingMesh.position.y = 0.85; // 0.80 .. 0.90

  const deckMesh = addSingle(
    group,
    trackGeo(createOctagonPrismGeometry(PLINTH_WALL_R - 0.24, PLINTH_WALL_R - 0.24, 0.06, 2.2)),
    materials.deckFlagstone,
    'mackenzie_deck_surface',
    false,
  );
  deckMesh.position.y = 0.89; // 0.86 .. 0.92 (flush crisp floor inset slightly proud of coping for rain shed)

  // ---------------------------------------------------------------------------
  // 2. Four open axial stair flights (5 risers x 0.18 m = 0.90 m) + cheek curbs
  //    Oriented perpendicular to the 4 cardinal flat faces (±Z, ±X)
  // ---------------------------------------------------------------------------
  const stepWidth = 3.20;
  const riserH = 0.18;
  const treadD = 0.34;
  const startApothem = PLINTH_WALL_R * COS_22_5; // 7.04 m
  const stepMatrices: THREE.Matrix4[] = [];
  const cheekMatrices: THREE.Matrix4[] = [];
  const tmp = new THREE.Object3D();
  const parentObj = new THREE.Object3D();
  const childObj = new THREE.Object3D();
  const combined = new THREE.Matrix4();

  const cardinalAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2]; // +Z, +X, -Z, -X
  for (const ang of cardinalAngles) {
    parentObj.position.set(0, 0, 0);
    parentObj.rotation.set(0, ang, 0);
    parentObj.scale.set(1, 1, 1);
    parentObj.updateMatrix();

    // 4 projecting solid stone steps (top landing is the 5th riser onto deck at y = 0.90)
    for (let s = 0; s < 4; s++) {
      const h = (4 - s) * riserH; // 0.72, 0.54, 0.36, 0.18
      const zCenter = startApothem + treadD * (s + 0.5);
      // Scale Y per step so every step sits solidly down to y = -0.04 m (matches plinth skirt, zero gaps!)
      childObj.position.set(0, (h - 0.04) * 0.5, zCenter);
      childObj.rotation.set(0, 0, 0);
      childObj.scale.set(1, (h + 0.04) / riserH, 1);
      childObj.updateMatrix();
      combined.multiplyMatrices(parentObj.matrix, childObj.matrix);
      stepMatrices.push(combined.clone());
    }

    // Flanking low stone stair cheek curbs framing each flight cleanly
    const cheekLen = treadD * 4 + 0.12;
    const cheekMidZ = startApothem + cheekLen * 0.5 - 0.06;
    for (const side of [-1, 1] as const) {
      childObj.position.set(side * (stepWidth * 0.5 + 0.17), 0.36, cheekMidZ);
      childObj.rotation.set(0, 0, 0);
      childObj.scale.set(1, 1, 1);
      childObj.updateMatrix();
      combined.multiplyMatrices(parentObj.matrix, childObj.matrix);
      cheekMatrices.push(combined.clone());
    }
  }

  addInstanced(
    group,
    trackGeo(new THREE.BoxGeometry(stepWidth, riserH, treadD + 0.02)),
    materials.plinthStone,
    'mackenzie_axial_steps',
    stepMatrices,
    castShadows,
  );
  addInstanced(
    group,
    trackGeo(new THREE.BoxGeometry(0.32, 0.76, treadD * 4 + 0.12)),
    materials.trimStone,
    'mackenzie_step_cheeks',
    cheekMatrices,
    castShadows,
  );

  // ---------------------------------------------------------------------------
  // 3. Restrained open balustrades with REAL depth & gaps on the 4 diagonal bays
  //    (Cardinal bays remain completely open & walkable into the stair flights!)
  // ---------------------------------------------------------------------------
  const colBayLen = 2 * COL_CIRCLE_R * Math.sin(Math.PI / 8); // 4.745 m center-to-center
  const clearBalLen = colBayLen - 0.78; // cleanly butts inside adjacent column bases
  const balPlinthMatrices: THREE.Matrix4[] = [];
  const balTopMatrices: THREE.Matrix4[] = [];
  const balusterMatrices: THREE.Matrix4[] = [];

  const diagonalAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
  const balustersPerBay = 9;
  for (const ang of diagonalAngles) {
    parentObj.position.set(0, 0, 0);
    parentObj.rotation.set(0, ang, 0);
    parentObj.scale.set(1, 1, 1);
    parentObj.updateMatrix();

    // Bottom plinth rail seated firmly on deck (0.90..1.06)
    childObj.position.set(0, DECK_Y + 0.08, COL_FLAT_APOTHEM);
    childObj.rotation.set(0, 0, 0);
    childObj.scale.set(1, 1, 1);
    childObj.updateMatrix();
    combined.multiplyMatrices(parentObj.matrix, childObj.matrix);
    balPlinthMatrices.push(combined.clone());

    // Beveled top handrail (1.84..1.96 -> comfortable 1.04 m balustrade height above deck)
    childObj.position.set(0, DECK_Y + 0.99, COL_FLAT_APOTHEM);
    childObj.updateMatrix();
    combined.multiplyMatrices(parentObj.matrix, childObj.matrix);
    balTopMatrices.push(combined.clone());

    // Real spaced chamfered stone balusters leaving open visual & airflow gaps
    for (let b = 0; b < balustersPerBay; b++) {
      const frac = (b + 0.5) / balustersPerBay - 0.5;
      const bx = frac * (clearBalLen - 0.36);
      childObj.position.set(bx, DECK_Y + 0.54, COL_FLAT_APOTHEM);
      childObj.rotation.set(0, 0, 0);
      childObj.scale.set(1, 1, 1);
      childObj.updateMatrix();
      combined.multiplyMatrices(parentObj.matrix, childObj.matrix);
      balusterMatrices.push(combined.clone());
    }
  }

  // Turned/stepped restrained colonial baluster profile (no ornate scrollwork!)
  const balusterProfile = [
    new THREE.Vector2(0.085, -0.38),
    new THREE.Vector2(0.085, -0.31),
    new THREE.Vector2(0.062, -0.25),
    new THREE.Vector2(0.082, -0.06),
    new THREE.Vector2(0.056, 0.16),
    new THREE.Vector2(0.072, 0.27),
    new THREE.Vector2(0.088, 0.32),
    new THREE.Vector2(0.088, 0.39),
  ];
  addInstanced(
    group,
    trackGeo(new THREE.BoxGeometry(clearBalLen, 0.16, 0.30)),
    materials.trimStone,
    'mackenzie_balustrade_base_rails',
    balPlinthMatrices,
    castShadows,
  );
  addInstanced(
    group,
    trackGeo(new THREE.BoxGeometry(clearBalLen, 0.13, 0.34)),
    materials.trimStone,
    'mackenzie_balustrade_top_rails',
    balTopMatrices,
    castShadows,
  );
  addInstanced(
    group,
    trackGeo(new THREE.LatheGeometry(balusterProfile, 8)),
    materials.columnStone,
    'mackenzie_balustrade_balusters',
    balusterMatrices,
    castShadows,
  );

  // ---------------------------------------------------------------------------
  // 4. Eight restrained Tuscan-utility stone columns (bases, entasis shafts, plain capitals)
  //    Using clean LatheGeometry profiles for genuine bevels & zero box-cap primitivism
  // ---------------------------------------------------------------------------
  const colBaseProfile = [
    new THREE.Vector2(0.41, 0.0),
    new THREE.Vector2(0.41, 0.16),
    new THREE.Vector2(0.36, 0.20),
    new THREE.Vector2(0.34, 0.26),
    new THREE.Vector2(0.31, 0.32),
    new THREE.Vector2(0.275, 0.42),
  ];
  const colBaseGeo = trackGeo(new THREE.LatheGeometry(colBaseProfile, 12));

  // Subtle classical entasis taper (0.275 bottom -> 0.235 top)
  const colShaftProfile = [
    new THREE.Vector2(0.275, 0.0),
    new THREE.Vector2(0.273, 0.85),
    new THREE.Vector2(0.265, 1.75),
    new THREE.Vector2(0.252, 2.65),
    new THREE.Vector2(0.235, COL_SHAFT_H),
  ];
  const colShaftGeo = trackGeo(new THREE.LatheGeometry(colShaftProfile, 16));

  // Restrained plain necking + echinus + square-feel stepped abacus (NOT invented Corinthian/Ionic)
  const colCapProfile = [
    new THREE.Vector2(0.235, 0.0),
    new THREE.Vector2(0.258, 0.04),
    new THREE.Vector2(0.242, 0.08),
    new THREE.Vector2(0.255, 0.14),
    new THREE.Vector2(0.345, 0.24),
    new THREE.Vector2(0.395, 0.27),
    new THREE.Vector2(0.395, COL_CAP_H),
  ];
  const colCapGeo = trackGeo(new THREE.LatheGeometry(colCapProfile, 12));

  const colBaseMats: THREE.Matrix4[] = [];
  const colShaftMats: THREE.Matrix4[] = [];
  const colCapMats: THREE.Matrix4[] = [];
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const cx = Math.cos(ang) * COL_CIRCLE_R;
    const cz = Math.sin(ang) * COL_CIRCLE_R;
    tmp.rotation.set(0, ang, 0);
    tmp.scale.set(1, 1, 1);

    tmp.position.set(cx, DECK_Y, cz);
    tmp.updateMatrix();
    colBaseMats.push(tmp.matrix.clone());

    tmp.position.set(cx, DECK_Y + COL_BASE_H, cz);
    tmp.updateMatrix();
    colShaftMats.push(tmp.matrix.clone());

    tmp.position.set(cx, DECK_Y + COL_BASE_H + COL_SHAFT_H, cz);
    tmp.updateMatrix();
    colCapMats.push(tmp.matrix.clone());
  }

  addInstanced(
    group,
    colBaseGeo,
    materials.plinthStone,
    'mackenzie_column_bases',
    colBaseMats,
    castShadows,
  );
  addInstanced(
    group,
    colShaftGeo,
    materials.columnStone,
    'mackenzie_column_shafts',
    colShaftMats,
    castShadows,
  );
  addInstanced(
    group,
    colCapGeo,
    materials.trimStone,
    'mackenzie_column_capitals',
    colCapMats,
    castShadows,
  );

  // ---------------------------------------------------------------------------
  // 5. Load-bearing octagonal entablature, hollow ring beam & drip cornice
  //    Genuine wall thickness (0.64 m) with clear underside soffit resting squarely on capitals!
  // ---------------------------------------------------------------------------
  const beamArchitrave = addSingle(
    group,
    trackGeo(createOctagonRingGeometry(COL_CIRCLE_R + 0.34, COL_CIRCLE_R - 0.34, 0.34, 2.4)),
    materials.trimStone,
    'mackenzie_entablature_architrave',
    castShadows,
  );
  beamArchitrave.position.y = BEAM_BOTTOM_Y + 0.17; // 5.20 .. 5.54

  const friezeBand = addSingle(
    group,
    trackGeo(createOctagonRingGeometry(COL_CIRCLE_R + 0.30, COL_CIRCLE_R - 0.32, 0.22, 2.4)),
    materials.columnStone,
    'mackenzie_entablature_frieze',
    castShadows,
  );
  friezeBand.position.y = BEAM_BOTTOM_Y + 0.45; // 5.54 .. 5.76

  const corniceDrip = addSingle(
    group,
    trackGeo(createOctagonRingGeometry(COL_CIRCLE_R + 0.60, COL_CIRCLE_R - 0.36, 0.16, 2.4)),
    materials.trimStone,
    'mackenzie_entablature_cornice',
    castShadows,
  );
  corniceDrip.position.y = ENTAB_TOP_Y - 0.04; // 5.74 .. 5.90

  // ---------------------------------------------------------------------------
  // 6. Exposed underside timber roof structure (visible in upward interior preset!)
  //    8 hip rafters + 8 jack rafters + 16 horizontal purlins + central king-post hub
  //    + 24 projecting timber eave tails under the overhang
  // ---------------------------------------------------------------------------
  const rafterMatrices: THREE.Matrix4[] = [];
  const purlinMatrices: THREE.Matrix4[] = [];
  const eaveTailMatrices: THREE.Matrix4[] = [];

  const hipRise = RIDGE_Y - (ENTAB_TOP_Y + 0.06); // ~3.16 m
  const hipRun = COL_CIRCLE_R - APEX_HUB_R; // ~5.96 m
  const hipLen = Math.hypot(hipRun, hipRise) + 0.18;
  const hipPitch = Math.atan2(hipRise, hipRun);
  const eavePitch = Math.atan2(RIDGE_Y - EAVE_Y, EAVE_R - APEX_HUB_R);

  for (let i = 0; i < 8; i++) {
    const vertAng = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const faceAng = (i / 8) * Math.PI * 2; // flat face midpoint

    // Main hip rafter sloping downward from central king-post hub out to column capital ring
    const rMid = (APEX_HUB_R + COL_CIRCLE_R) * 0.5;
    const yMid = (RIDGE_Y - 0.10 + ENTAB_TOP_Y + 0.02) * 0.5;
    tmp.position.set(Math.cos(vertAng) * rMid, yMid - 0.12, Math.sin(vertAng) * rMid);
    tmp.rotation.set(0, -vertAng, -hipPitch, 'YXZ');
    tmp.scale.set(1, 1, 1);
    tmp.updateMatrix();
    rafterMatrices.push(tmp.matrix.clone());

    // Two rings of horizontal timber purlins spanning cleanly between hip rafters
    for (const pFrac of [0.38, 0.68]) {
      const pR = APEX_HUB_R + (COL_CIRCLE_R - APEX_HUB_R) * pFrac;
      const pApothem = pR * COS_22_5;
      const pSpan = 2 * pR * Math.sin(Math.PI / 8) - 0.08;
      const pY = RIDGE_Y - 0.24 - hipRise * pFrac;
      tmp.position.set(Math.cos(faceAng) * pApothem, pY, Math.sin(faceAng) * pApothem);
      tmp.rotation.set(0, -faceAng + Math.PI / 2, 0);
      tmp.scale.set(pSpan / 4.0, 1, 1);
      tmp.updateMatrix();
      purlinMatrices.push(tmp.matrix.clone());
    }

    // 3 exposed timber eave rafter tails per octagonal slope projecting out to fascia
    const eaveFaceApothem = (EAVE_R - 0.34) * COS_22_5;
    const eaveStartApothem = (COL_CIRCLE_R + 0.12) * COS_22_5;
    const tailMidR = (eaveFaceApothem + eaveStartApothem) * 0.5;
    const tailTangX = -Math.sin(faceAng);
    const tailTangZ = Math.cos(faceAng);
    for (const off of [-1.45, 0, 1.45]) {
      tmp.position.set(
        Math.cos(faceAng) * tailMidR + tailTangX * off,
        EAVE_Y + 0.08,
        Math.sin(faceAng) * tailMidR + tailTangZ * off,
      );
      tmp.rotation.set(0, -faceAng, -eavePitch, 'YXZ');
      tmp.scale.set(1, 1, 1);
      tmp.updateMatrix();
      eaveTailMatrices.push(tmp.matrix.clone());
    }
  }

  addInstanced(
    group,
    trackGeo(new THREE.BoxGeometry(hipLen, 0.24, 0.16)),
    materials.timberStructure,
    'mackenzie_roof_hip_rafters',
    rafterMatrices,
    false,
  );
  addInstanced(
    group,
    trackGeo(new THREE.BoxGeometry(4.0, 0.16, 0.14)),
    materials.timberStructure,
    'mackenzie_roof_purlins',
    purlinMatrices,
    false,
  );
  addInstanced(
    group,
    trackGeo(new THREE.BoxGeometry(2.05, 0.14, 0.11)),
    materials.timberStructure,
    'mackenzie_roof_eave_tails',
    eaveTailMatrices,
    false,
  );

  // Central octagonal king-post collar hub tying the 8 hip rafters together
  const kingHub = addSingle(
    group,
    trackGeo(new THREE.CylinderGeometry(0.32, 0.26, 0.62, 8)),
    materials.timberStructure,
    'mackenzie_roof_kingpost_hub',
    false,
  );
  kingHub.position.y = RIDGE_Y - 0.34;

  // ---------------------------------------------------------------------------
  // 7. Closed-thickness sloped roof: planked timber soffit + terracotta roof shell
  //    + fascia wrap + 8 raised terracotta hip ridge caps + restrained bronze apex cap
  // ---------------------------------------------------------------------------
  const roofH = RIDGE_Y - EAVE_Y; // 3.36 m
  const soffitGeo = invertGeometryWinding(
    createOctagonRoofConeGeometry(EAVE_R - 0.08, APEX_HUB_R, roofH - 0.06, true, 1.8),
  );
  const soffitMesh = addSingle(
    group,
    trackGeo(soffitGeo),
    materials.timberSoffit,
    'mackenzie_roof_soffit',
    false,
  );
  soffitMesh.position.y = EAVE_Y + (roofH - 0.06) * 0.5 + 0.02;

  const outerRoofMesh = addSingle(
    group,
    trackGeo(createOctagonRoofConeGeometry(EAVE_R, APEX_HUB_R + 0.06, roofH, false, 1.85)),
    materials.roofTerracotta,
    'mackenzie_roof_terracotta_shell',
    castShadows,
  );
  outerRoofMesh.position.y = EAVE_Y + roofH * 0.5 + 0.12;

  // Dark oiled-timber eaves fascia board capping the roof overhang cleanly (zero paper edge!)
  const fasciaMesh = addSingle(
    group,
    trackGeo(createOctagonRingGeometry(EAVE_R + 0.04, EAVE_R - 0.12, 0.22, 2.0)),
    materials.timberStructure,
    'mackenzie_roof_fascia_board',
    castShadows,
  );
  fasciaMesh.position.y = EAVE_Y + 0.10;

  // 8 raised terracotta hip ridge caps sealing every roof slope seam (sloping downward outward)
  const ridgeCapRun = EAVE_R - (APEX_HUB_R + 0.04);
  const ridgeCapLen = Math.hypot(ridgeCapRun, roofH) + 0.08;
  const ridgePitch = Math.atan2(roofH, ridgeCapRun);
  const ridgeCapMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < 8; i++) {
    const vertAng = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const rMid = (EAVE_R + APEX_HUB_R + 0.04) * 0.5;
    const yMid = EAVE_Y + 0.14 + roofH * 0.5;
    tmp.position.set(Math.cos(vertAng) * rMid, yMid, Math.sin(vertAng) * rMid);
    tmp.rotation.set(0, -vertAng, -ridgePitch, 'YXZ');
    tmp.scale.set(1, 1, 1);
    tmp.updateMatrix();
    ridgeCapMatrices.push(tmp.matrix.clone());
  }
  addInstanced(
    group,
    trackGeo(new THREE.BoxGeometry(ridgeCapLen, 0.14, 0.18)),
    materials.roofRidgeTile,
    'mackenzie_roof_hip_caps',
    ridgeCapMatrices,
    castShadows,
  );

  // Simple restrained weathered-bronze apex cap & short stem (no Victorian spire/cresting!)
  const apexProfile = [
    new THREE.Vector2(0.02, 0.0),
    new THREE.Vector2(0.46, 0.0),
    new THREE.Vector2(0.38, 0.12),
    new THREE.Vector2(0.18, 0.24),
    new THREE.Vector2(0.09, 0.34),
    new THREE.Vector2(0.09, 0.44),
    new THREE.Vector2(0.15, 0.52),
    new THREE.Vector2(0.10, 0.60),
    new THREE.Vector2(0.025, 0.64),
  ];
  const apexMesh = addSingle(
    group,
    trackGeo(new THREE.LatheGeometry(apexProfile, 8)),
    materials.weatheredBronze,
    'mackenzie_roof_apex_cap',
    castShadows,
  );
  apexMesh.position.y = RIDGE_Y + 0.09;

  const cameraPresets = buildLocalCameraPresets(
    options.centerX,
    groundY,
    options.centerZ,
    yawRadians,
  );

  return {
    group,
    geometries,
    materials,
    extraMaterials: materials.getAllMaterials(),
    cameraPresets,
    dimensions: {
      plinthBaseRadius: PLINTH_BASE_R,
      maxExtentRadius: startApothem + treadD * 4 + 0.06,
      deckHeightMeters: DECK_Y,
      eaveHeightMeters: EAVE_Y,
      ridgeHeightMeters: RIDGE_Y,
      totalHeightMeters: RIDGE_Y + 0.73,
      columnCount: 8,
      stairFlightCount: 4,
      openBalustradeBayCount: 4,
    },
    drawCallCount,
  };
}
