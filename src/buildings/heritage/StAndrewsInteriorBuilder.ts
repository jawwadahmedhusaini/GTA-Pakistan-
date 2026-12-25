import * as THREE from 'three';
import { createBoxGeometryWorldUV } from './polygonGeometry';
import type { StAndrewsMaterialBundle } from './StAndrewsMaterials';

export interface StAndrewsInteriorBuildOptions {
  materials: StAndrewsMaterialBundle;
  castShadows: boolean;
  idPrefix: string;
  spanZ: number;
  uCenter: number;
  uWestOuter: number;
  uEastOuter: number;
  uNaveWest: number;
  uNaveEast: number;
  naveOuterW: number;
  naveT: number;
  aisleT: number;
  aisleW: number;
  interiorFloorY: number;
  aisleEavesY: number;
  aisleRoofTopAgainstNaveY: number;
  arcadePierTopY: number;
  clerestoryBaseY: number;
  clerestorySillY: number;
  clerestorySpringY: number;
  clerestoryApexY: number;
  naveEavesY: number;
  ridgeY: number;
  towerBayDepth: number;
  mainFlankBayCount: number;
  bayLinesZ: number[];
  bayCentersZ: number[];
  aisleWinW: number;
  aisleWinSillY: number;
  aisleWinSpringY: number;
  aisleWinApexY: number;
  roseWindowDiameter: number;
  roseWindowCenterY: number;
  northWindowW: number;
  northWindowSillY: number;
  northWindowSpringY: number;
  northWindowApexY: number;
  entranceCenterU: number;
  entranceWidth: number;
  entranceSpringY: number;
  entranceApexY: number;
}

export interface StAndrewsInteriorCameraPreset {
  id: string;
  label: string;
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov?: number;
}

export interface StAndrewsInteriorBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  lights: THREE.Light[];
  cameraPresets: StAndrewsInteriorCameraPreset[];
}

function applyInteriorUV(geo: THREE.BufferGeometry, uvScale: number = 0.28): THREE.BufferGeometry {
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
    if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    } else if (ax >= az) {
      uvs[i * 2] = z * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Builds a semicircular half-annulus stone archivolt moulding band centered at (0, 0) in XY. */
function createRoundArchivoltGeo(
  innerR: number,
  outerR: number,
  depth: number,
  segments: number = 18,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-outerR, 0);
  for (let i = 0; i <= segments; i++) {
    const a = Math.PI - (i / segments) * Math.PI;
    shape.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
  }
  for (let i = segments; i >= 0; i--) {
    const a = Math.PI - (i / segments) * Math.PI;
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  return applyInteriorUV(geo, 0.42);
}

/** Builds a pointed arch glazing plane matching exterior openings for interior daylight backing. */
function createPointedArchFaceGeo(
  width: number,
  sillY: number,
  springY: number,
  apexY: number,
  archSegments: number = 8,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, sillY);
  shape.lineTo(hw, sillY);
  shape.lineTo(hw, springY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = hw * (1 - t);
    const ax = Math.abs(x) / hw;
    const y = apexY - (apexY - springY) * (1 - Math.cos(ax * Math.PI * 0.5) ** 0.85);
    shape.lineTo(x, y);
  }
  shape.lineTo(0, apexY);
  for (let s = 1; s < archSegments; s++) {
    const t = s / archSegments;
    const x = -hw * t;
    const ax = Math.abs(x) / hw;
    const y = apexY - (apexY - springY) * (1 - Math.cos(ax * Math.PI * 0.5) ** 0.85);
    shape.lineTo(x, y);
  }
  shape.lineTo(-hw, springY);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  const pos = geo.getAttribute('position');
  const uvs = new Float32Array(pos.count * 2);
  const h = Math.max(0.01, apexY - sillY);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) + hw) / Math.max(0.01, width);
    uvs[i * 2 + 1] = (pos.getY(i) - sillY) / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Builds a sloped interior ceiling board plane tucked right underneath an exterior pitched roof slab. */
function createInteriorRoofBoardingGeo(
  lengthZ: number,
  halfSpanX: number,
  riseY: number,
  thickness: number,
  sideSign: 1 | -1,
  uvTileMeters: number = 2.1,
): THREE.BufferGeometry {
  const slopeLen = Math.hypot(halfSpanX, riseY);
  const slopeAngle = Math.atan2(riseY, halfSpanX);
  const geo = new THREE.BoxGeometry(slopeLen, thickness, lengthZ);

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (pos && norm && uv) {
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const py = pos.getY(i);
      if (Math.abs(norm.getY(i)) > 0.5) {
        // Planks run longitudinally along ridge (Z), seams across slope (X)
        uv.setXY(i, px / uvTileMeters, pz / uvTileMeters);
      } else {
        uv.setXY(i, (px + pz) / uvTileMeters, py / uvTileMeters);
      }
    }
    uv.needsUpdate = true;
  }

  if (sideSign === 1) {
    geo.rotateZ(-slopeAngle);
    geo.translate(halfSpanX * 0.5, -riseY * 0.5, 0);
  } else {
    geo.rotateZ(slopeAngle);
    geo.translate(-halfSpanX * 0.5, -riseY * 0.5, 0);
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Builds a curved hammerbeam timber arch-brace rib spanning from inner wall corbel to collar beam. */
function createCurvedBraceRibGeo(
  halfSpan: number,
  wallSpringY: number,
  hammerY: number,
  hammerProj: number,
  collarY: number,
  archTopY: number,
  thicknessZ: number,
): THREE.BufferGeometry {
  // Single graceful curved timber knee-brace profile spanning wall post to hammerbeam tip.
  const shape = new THREE.Shape();
  shape.moveTo(-halfSpan, wallSpringY);
  shape.lineTo(-halfSpan, hammerY + 0.18);
  shape.lineTo(-halfSpan + hammerProj, hammerY + 0.18);
  shape.lineTo(-halfSpan + hammerProj, hammerY - 0.14);

  // Lower curved knee brace corner returning into wall post
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = -halfSpan + hammerProj * (1 - t);
    const y = hammerY - 0.14 - (hammerY - 0.14 - wallSpringY) * Math.sin(t * Math.PI * 0.5) ** 1.1;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const kneeGeo = new THREE.ExtrudeGeometry(shape, { depth: thicknessZ, bevelEnabled: false });
  kneeGeo.translate(0, 0, -thicknessZ * 0.5);
  return applyInteriorUV(kneeGeo, 0.5);
  void collarY;
  void archTopY;
}

/** Builds the full sweeping upper curved arch rib bridging hammerbeam-to-hammerbeam below the collar. */
function createHammerbeamUpperArchGeo(
  clearHalfSpan: number,
  springY: number,
  crownY: number,
  ribDepth: number,
  thicknessZ: number,
  segments: number = 28,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const rise = crownY - springY;
  // Outer curve (upper edge hugging collar & principal rafters)
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const ang = Math.PI - t * Math.PI;
    const x = Math.cos(ang) * (clearHalfSpan + ribDepth * 0.55);
    const y = springY + Math.sin(ang) * (rise + ribDepth);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  // Inner curve (graceful curved arch soffit seen prominently in Photos 1, 2, 3)
  for (let i = segments; i >= 0; i--) {
    const t = i / segments;
    const ang = Math.PI - t * Math.PI;
    const x = Math.cos(ang) * (clearHalfSpan - ribDepth * 0.45);
    const y = springY + Math.sin(ang) * rise;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessZ,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -thicknessZ * 0.5);
  return applyInteriorUV(geo, 0.45);
}

/** Builds a shaped historic timber pew end profile (Victorian Gothic church bench side). */
function createPewEndProfileGeo(thicknessX: number = 0.068): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Local Z runs seat-front (+0.28) to backrest (-0.28); mapped from shape X
  shape.moveTo(-0.30, 0.0);
  shape.lineTo(0.28, 0.0);
  shape.lineTo(0.28, 0.08);
  shape.lineTo(0.24, 0.46);
  shape.lineTo(0.26, 0.64);
  shape.lineTo(0.18, 0.67);
  shape.lineTo(-0.08, 0.67);
  shape.lineTo(-0.18, 0.94);
  shape.lineTo(-0.26, 0.98);
  shape.lineTo(-0.31, 0.92);
  shape.lineTo(-0.32, 0.42);
  shape.lineTo(-0.30, 0.08);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessX,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -thicknessX * 0.5);
  // Rotate -PI/2 around Y so shape X maps to +Z (front of pew) and extrusion depth maps to X
  geo.rotateY(-Math.PI / 2);
  return applyInteriorUV(geo, 0.85);
}

/** Builds a moulded bell capital LatheGeometry for the stout arcade piers (Photos 2 & 3). */
function createArcadeBellCapitalGeo(height: number = 0.44): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.004, 0.0),
    new THREE.Vector2(0.37, 0.0),
    new THREE.Vector2(0.41, 0.05), // necking astragal roll
    new THREE.Vector2(0.36, 0.10),
    new THREE.Vector2(0.41, 0.22), // subtle bell flare
    new THREE.Vector2(0.49, 0.34),
    new THREE.Vector2(0.51, 0.39),
    new THREE.Vector2(0.51, height),
    new THREE.Vector2(0.004, height),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Builds a simple turned stair/rail baluster for the sanctuary communion rail. */
function createBalusterGeo(height: number = 0.54): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.004, 0.0),
    new THREE.Vector2(0.036, 0.0),
    new THREE.Vector2(0.036, 0.06),
    new THREE.Vector2(0.022, 0.14),
    new THREE.Vector2(0.038, height * 0.46),
    new THREE.Vector2(0.020, height * 0.78),
    new THREE.Vector2(0.034, height - 0.05),
    new THREE.Vector2(0.034, height),
    new THREE.Vector2(0.004, height),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Builds the deterministic 6 preview camera viewpoints inside `kirkFrame` coordinates. */
export function buildStAndrewsInteriorCameraPresets(
  opts: Pick<
    StAndrewsInteriorBuildOptions,
    'uCenter' | 'spanZ' | 'interiorFloorY'
  >,
): StAndrewsInteriorCameraPreset[] {
  const c = opts.uCenter;
  const f = opts.interiorFloorY;
  return [
    {
      id: 'entrance_looking_down_nave',
      label: 'Entrance Looking Down Nave',
      position: { x: c - 2.6, y: f + 1.85, z: -2.6 },
      target: { x: c + 0.15, y: f + 3.2, z: -34.5 },
      fov: 58,
    },
    {
      id: 'central_nave_arcade_aisles',
      label: 'Central Nave Arcade & Side Aisles',
      position: { x: c + 0.1, y: f + 1.75, z: -12.5 },
      target: { x: c, y: f + 3.8, z: -35.8 },
      fov: 62,
    },
    {
      id: 'sanctuary_closeup',
      label: 'View Toward Sanctuary',
      position: { x: c + 0.45, y: f + 1.9, z: -24.5 },
      target: { x: c - 0.15, y: f + 3.3, z: -36.5 },
      fov: 54,
    },
    {
      id: 'looking_back_toward_entrance',
      label: 'View Toward Entrance & Rose Window',
      position: { x: c + 0.25, y: f + 2.0, z: -30.5 },
      target: { x: c - 0.55, y: f + 4.8, z: -0.7 },
      fov: 60,
    },
    {
      id: 'clerestory_and_roof_trusses',
      label: 'Clerestory Daylight & Timber Roof',
      position: { x: c + 0.0, y: f + 2.3, z: -10.5 },
      target: { x: c + 0.2, y: 12.6, z: -26.5 },
      fov: 64,
    },
    {
      id: 'detail_masonry_capital_timber_floor',
      label: 'Masonry, Capital, Pew & Window Reveal',
      position: { x: c + 2.0, y: f + 1.65, z: -16.8 },
      target: { x: c + 5.6, y: f + 3.55, z: -20.5 },
      fov: 52,
    },
  ];
}

export interface StAndrewsCameraPreset {
  id: string;
  label: string;
  domain: 'exterior' | 'interior' | 'transition';
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov: number;
}

/**
 * Deterministic 8-view SA-10 final integration review camera set in `kirkFrame` coordinates
 * (4 exterior, 3 interior, 1 interior–exterior entrance transition close-up).
 */
export function buildStAndrewsIntegrationCameraPresets(
  opts: Pick<StAndrewsInteriorBuildOptions, 'uCenter' | 'spanZ' | 'interiorFloorY' | 'entranceCenterU'>,
): StAndrewsCameraPreset[] {
  const c = opts.uCenter;
  const f = opts.interiorFloorY;
  return [
    {
      id: 'exterior_three_quarter',
      label: 'Complete Exterior Three-Quarter View',
      domain: 'exterior',
      position: { x: 28.0, y: 16.0, z: 26.0 },
      target: { x: -1.0, y: 13.0, z: -17.0 },
      fov: 46,
    },
    {
      id: 'exterior_side_elevation',
      label: 'Full Side Elevation (ENE)',
      domain: 'exterior',
      position: { x: 38.0, y: 10.0, z: -21.0 },
      target: { x: c, y: 11.0, z: -21.0 },
      fov: 44,
    },
    {
      id: 'exterior_south_gable_tower',
      label: 'Southern Gable, Rose Window, Porch & Tower',
      domain: 'exterior',
      position: { x: -1.0, y: 14.0, z: 34.0 },
      target: { x: -1.0, y: 15.0, z: -2.5 },
      fov: 48,
    },
    {
      id: 'exterior_opposite_gable',
      label: 'Opposite NNW Gable & Five-Light Window',
      domain: 'exterior',
      position: { x: c, y: 11.0, z: -opts.spanZ - 22.6 },
      target: { x: c, y: 9.0, z: -opts.spanZ },
      fov: 46,
    },
    {
      id: 'interior_entrance_to_nave',
      label: 'Interior Entrance-to-Nave View',
      domain: 'interior',
      position: { x: c - 2.6, y: f + 1.85, z: -2.6 },
      target: { x: c + 0.15, y: f + 3.2, z: -34.5 },
      fov: 58,
    },
    {
      id: 'interior_sanctuary_view',
      label: 'Interior Sanctuary View',
      domain: 'interior',
      position: { x: c + 0.45, y: f + 1.9, z: -24.5 },
      target: { x: c - 0.15, y: f + 3.3, z: -36.5 },
      fov: 54,
    },
    {
      id: 'interior_roof_and_arcade',
      label: 'Interior Hammerbeam Roof & Arcade View',
      domain: 'interior',
      position: { x: c, y: f + 2.3, z: -10.5 },
      target: { x: c + 0.2, y: 12.6, z: -26.5 },
      fov: 64,
    },
    {
      id: 'transition_porch_to_nave_closeup',
      label: 'Porch-to-Vestibule Entrance Transition Close-Up',
      domain: 'transition',
      position: { x: opts.entranceCenterU, y: f + 1.8, z: 2.2 },
      target: { x: opts.entranceCenterU + 0.65, y: f + 2.05, z: -6.5 },
      fov: 56,
    },
  ];
}

/**
 * Reconstructs the historically grounded interior of St. Andrew's Scottish Kirk (SA-09)
 * strictly inside `kirkFrame` local coordinates, aligned to the existing exterior SA-03..SA-08
 * walls, pierced window openings, south rose window, north five-light window, and WSW porch door.
 *
 * Primary visual evidence: user-attached interior photographs (curved hammerbeam roof trusses,
 * diagonal timber boarding, semicircular moulded stone arcade arches, marble-clad pier bases,
 * recessed clerestory & aisle windows, 5-light stained-glass window, timber wainscot reredos,
 * pipe organ on WSW sanctuary flank, octagonal pulpit on ENE sanctuary flank, communion rail,
 * white-draped communion table + cross, burgundy runner carpet, dark timber pews).
 */
export function buildStAndrewsInterior(
  opts: StAndrewsInteriorBuildOptions,
): StAndrewsInteriorBuildResult {
  const { materials, castShadows, idPrefix } = opts;
  const group = new THREE.Group();
  group.name = `${idPrefix}_interior`;

  const geometries: THREE.BufferGeometry[] = [];
  const lights: THREE.Light[] = [];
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

  const zSouthInner = -opts.naveT; // -0.72
  const zNorthInner = -opts.spanZ + opts.naveT; // -36.631
  const naveInnerWestX = opts.uNaveWest + opts.naveT; // -8.455
  const naveInnerEastX = opts.uNaveEast - opts.naveT; // +1.305
  const naveInnerW = naveInnerEastX - naveInnerWestX; // 9.76 m
  const aisleInnerEastX = opts.uEastOuter - opts.aisleT; // +6.18
  const aisleInnerWestX = opts.uWestOuter + opts.aisleT; // -13.33
  const floorTopY = opts.interiorFloorY + 0.008; // 0.358 m (prevents coplanar z-fight with 0.35 structural slab)
  const naveLenInner = Math.abs(zNorthInner - zSouthInner); // ~35.91 m
  const naveMidZ = (zSouthInner + zNorthInner) * 0.5;
  const uCenter = opts.uCenter;

  // =========================================================================
  // 1. CONTINUOUS VEINED MARBLE FLOOR, RUNNER CARPET & RAISED SANCTUARY
  // =========================================================================
  const floorGroup = new THREE.Group();
  floorGroup.name = `${idPrefix}_interior_floor_group`;
  group.add(floorGroup);

  // Main nave + side aisles tiled marble surface seated +8mm above structural slab.
  // SA-10: Extend 2cm inside outer aisle inner faces to eliminate any hairline plinth gap at floor-to-wall joints.
  const mainFloorW = aisleInnerEastX - aisleInnerWestX + 0.04;
  const mainFloorLen = naveLenInner + 0.16; // spans z = -36.711 .. -0.640
  const mainFloorGeo = trackGeo(createBoxGeometryWorldUV(mainFloorW, 0.016, mainFloorLen, 0.42));
  const mainFloor = makeMesh(mainFloorGeo, materials.interiorFloorMarble, `${idPrefix}_interior_marble_floor`, false);
  mainFloor.position.set(uCenter, opts.interiorFloorY + 0.008, naveMidZ);
  floorGroup.add(mainFloor);

  // SA-10: West vestibule marble threshold butted strictly flush at z = -0.640 (eliminates coplanar z-fighting
  // with mainFloor over [-0.790, -0.640] and eliminates the 1cm overhang past south outer wall z = 0.000).
  const vestZBack = zSouthInner + 0.08; // -0.640 (matches mainFloor max.z exactly)
  const vestZFront = -0.02; // 2cm inside outer south aisle face z = 0.000
  const vestLenZ = vestZFront - vestZBack;
  const vestMinX = aisleInnerWestX + 0.02; // -13.310
  const vestMaxX = opts.uNaveWest - 0.02; // -9.195
  const westVestibuleGeo = trackGeo(
    createBoxGeometryWorldUV(vestMaxX - vestMinX, 0.016, vestLenZ, 0.42),
  );
  const westVestibuleFloor = makeMesh(
    westVestibuleGeo,
    materials.interiorFloorMarble,
    `${idPrefix}_interior_vestibule_floor`,
    false,
  );
  westVestibuleFloor.position.set((vestMinX + vestMaxX) * 0.5, opts.interiorFloorY + 0.008, (vestZBack + vestZFront) * 0.5);
  floorGroup.add(westVestibuleFloor);

  // Raised sanctuary platform (two stone steps at NNW end spanning clear nave width)
  const sanctStartZ = -31.80;
  const sanctStep1Depth = 0.58;
  const sanctStep1TopY = floorTopY + 0.16; // 0.518
  const sanctTopY = floorTopY + 0.33; // 0.688
  const sanctDeckDepth = Math.abs(zNorthInner - (sanctStartZ - sanctStep1Depth)) + 0.04;

  const step1Geo = trackGeo(createBoxGeometryWorldUV(naveInnerW + 0.06, 0.16, sanctStep1Depth, 0.4));
  const step1 = makeMesh(step1Geo, materials.interiorPierMarble, `${idPrefix}_interior_sanctuary_step_1`, false);
  step1.position.set(uCenter, floorTopY + 0.08, sanctStartZ - sanctStep1Depth * 0.5);

  const sanctDeckGeo = trackGeo(createBoxGeometryWorldUV(naveInnerW + 0.08, 0.33, sanctDeckDepth, 0.38));
  const sanctDeck = makeMesh(sanctDeckGeo, materials.interiorFloorMarble, `${idPrefix}_interior_sanctuary_platform`, false);
  sanctDeck.position.set(uCenter, floorTopY + 0.165, sanctStartZ - sanctStep1Depth - sanctDeckDepth * 0.5);
  floorGroup.add(step1, sanctDeck);

  // Burgundy woven central aisle runner carpet (visible clearly in Photo 3)
  const runnerW = 1.48;
  const runnerStartZ = -4.80;
  const runnerLen = Math.abs(sanctStartZ - runnerStartZ);
  const runnerGeo = trackGeo(new THREE.BoxGeometry(runnerW, 0.014, runnerLen));
  const rUv = runnerGeo.getAttribute('uv');
  const rPos = runnerGeo.getAttribute('position');
  for (let i = 0; i < rPos.count; i++) {
    rUv.setXY(i, (rPos.getX(i) / runnerW) + 0.5, (rPos.getZ(i) + runnerLen * 0.5) / 2.6);
  }
  const naveRunner = makeMesh(runnerGeo, materials.interiorCarpetBurgundy, `${idPrefix}_interior_aisle_carpet`, false);
  naveRunner.position.set(uCenter, floorTopY + 0.009, (runnerStartZ + sanctStartZ) * 0.5);
  floorGroup.add(naveRunner);

  // Carpet treads ascending sanctuary steps to communion table
  const stepCarpetGeo = trackGeo(new THREE.BoxGeometry(runnerW, 0.012, sanctStep1Depth + 0.02));
  const stepCarpet = makeMesh(stepCarpetGeo, materials.interiorCarpetBurgundy, `${idPrefix}_interior_sanctuary_carpet_step`, false);
  stepCarpet.position.set(uCenter, sanctStep1TopY + 0.008, sanctStartZ - sanctStep1Depth * 0.5);
  const deckCarpetLen = 2.65;
  const deckCarpetGeo = trackGeo(new THREE.BoxGeometry(runnerW, 0.012, deckCarpetLen));
  const deckCarpet = makeMesh(deckCarpetGeo, materials.interiorCarpetBurgundy, `${idPrefix}_interior_sanctuary_carpet_deck`, false);
  deckCarpet.position.set(uCenter, sanctTopY + 0.008, sanctStartZ - sanctStep1Depth - deckCarpetLen * 0.5);
  floorGroup.add(stepCarpet, deckCarpet);

  // =========================================================================
  // 2. OPEN PITCHED TIMBER ROOF BOARDING & HAMMERBEAM TRUSSES (Photos 1–3)
  // =========================================================================
  const ceilingGroup = new THREE.Group();
  ceilingGroup.name = `${idPrefix}_interior_timber_roof`;
  group.add(ceilingGroup);

  const naveHalfInnerW = naveInnerW * 0.5; // 4.88 m
  const ridgeInnerY = opts.ridgeY - 0.34; // 16.73 m (tucked cleanly under exterior 0.26m roof slab)
  const eaveInnerY = opts.naveEavesY - 0.06; // 11.09 m
  const ceilingHalfSpan = naveHalfInnerW + 0.08;
  const ceilingRise = ridgeInnerY - eaveInnerY;
  const ceilingLenZ = naveLenInner + 0.16;

  const eastBoardGeo = trackGeo(createInteriorRoofBoardingGeo(ceilingLenZ, ceilingHalfSpan, ceilingRise, 0.09, 1, 2.2));
  const westBoardGeo = trackGeo(createInteriorRoofBoardingGeo(ceilingLenZ, ceilingHalfSpan, ceilingRise, 0.09, -1, 2.2));
  const eastBoard = makeMesh(eastBoardGeo, materials.interiorRoofTimber, `${idPrefix}_interior_roof_boarding_east`, false);
  eastBoard.position.set(uCenter, ridgeInnerY, naveMidZ);
  const westBoard = makeMesh(westBoardGeo, materials.interiorRoofTimber, `${idPrefix}_interior_roof_boarding_west`, false);
  westBoard.position.set(uCenter, ridgeInnerY, naveMidZ);
  ceilingGroup.add(eastBoard, westBoard);

  // Longitudinal ridge beam, eaves wall plates, & 2 purlin lines per roof slope
  const ridgeBeamGeo = trackGeo(createBoxGeometryWorldUV(0.24, 0.34, ceilingLenZ, 0.45));
  const ridgeBeam = makeMesh(ridgeBeamGeo, materials.interiorDarkTimber, `${idPrefix}_interior_ridge_beam`, false);
  ridgeBeam.position.set(uCenter, ridgeInnerY - 0.16, naveMidZ);
  ceilingGroup.add(ridgeBeam);

  const wallPlateGeo = trackGeo(createBoxGeometryWorldUV(0.26, 0.24, ceilingLenZ, 0.45));
  const purlinGeo = trackGeo(createBoxGeometryWorldUV(0.18, 0.24, ceilingLenZ, 0.45));
  const slopeAngle = Math.atan2(ceilingRise, ceilingHalfSpan);
  for (const sSign of [-1, 1] as const) {
    const plate = makeMesh(wallPlateGeo, materials.interiorDarkTimber, `${idPrefix}_interior_wall_plate_${sSign > 0 ? 'e' : 'w'}`, false);
    plate.position.set(uCenter + sSign * (naveHalfInnerW - 0.10), eaveInnerY - 0.06, naveMidZ);
    ceilingGroup.add(plate);

    for (const [pIdx, frac] of [
      [0, 0.34],
      [1, 0.68],
    ] as const) {
      const purlin = makeMesh(purlinGeo, materials.interiorDarkTimber, `${idPrefix}_interior_purlin_${sSign > 0 ? 'e' : 'w'}_${pIdx}`, false);
      purlin.position.set(
        uCenter + sSign * ceilingHalfSpan * frac,
        ridgeInnerY - ceilingRise * frac - 0.12,
        naveMidZ,
      );
      purlin.rotation.z = -sSign * slopeAngle;
      ceilingGroup.add(purlin);
    }
  }

  // Curved-brace hammerbeam trusses at every interior bay line (bayLinesZ[1..9])
  const hammerY = 10.62;
  const hammerProj = 1.48;
  const collarY = 13.82;
  const archCrownY = 13.68;
  const trussThickZ = 0.22;

  const corbelShape = new THREE.Shape();
  corbelShape.moveTo(0, 0);
  corbelShape.lineTo(0.42, 0.72);
  corbelShape.lineTo(0.42, 0.92);
  corbelShape.lineTo(0, 0.92);
  corbelShape.closePath();
  const corbelGeo = trackGeo(new THREE.ExtrudeGeometry(corbelShape, { depth: 0.32, bevelEnabled: false }));
  corbelGeo.translate(0, 0, -0.16);
  applyInteriorUV(corbelGeo, 0.45);

  const wallPostGeo = trackGeo(createBoxGeometryWorldUV(0.24, eaveInnerY - 8.70, trussThickZ, 0.45));
  const hammerBeamGeo = trackGeo(createBoxGeometryWorldUV(hammerProj + 0.14, 0.28, trussThickZ + 0.04, 0.45));
  const dentilStripGeo = trackGeo(createBoxGeometryWorldUV(hammerProj, 0.07, trussThickZ + 0.08, 0.6));
  const kneeBraceGeo = trackGeo(
    createCurvedBraceRibGeo(naveHalfInnerW, 8.85, hammerY, hammerProj - 0.08, collarY, archCrownY, trussThickZ * 0.78),
  );
  const archRibGeo = trackGeo(
    createHammerbeamUpperArchGeo(naveHalfInnerW - hammerProj + 0.14, hammerY + 0.08, archCrownY, 0.28, trussThickZ * 0.85, 28),
  );
  const rafterLen = Math.hypot(ceilingHalfSpan, ceilingRise);
  const rafterGeo = trackGeo(createBoxGeometryWorldUV(rafterLen, 0.28, trussThickZ, 0.42));
  const collarFrac = (ridgeInnerY - collarY) / ceilingRise;
  const collarW = ceilingHalfSpan * collarFrac * 2 + 0.36;
  const collarGeo = trackGeo(createBoxGeometryWorldUV(collarW, 0.26, trussThickZ, 0.42));
  const kingPostGeo = trackGeo(createBoxGeometryWorldUV(0.20, ridgeInnerY - collarY - 0.10, trussThickZ * 0.85, 0.45));
  const queenStrutLen = Math.hypot(collarW * 0.24, (ridgeInnerY - collarY) * 0.56);
  const queenStrutGeo = trackGeo(createBoxGeometryWorldUV(0.14, queenStrutLen, trussThickZ * 0.7, 0.45));

  const trussLines = opts.bayLinesZ.slice(1, opts.bayLinesZ.length - 1); // 9 interior bay divisions
  trussLines.forEach((tz, ti) => {
    const tGrp = new THREE.Group();
    tGrp.name = `${idPrefix}_interior_truss_${ti + 1}`;
    tGrp.position.set(uCenter, 0, tz);
    ceilingGroup.add(tGrp);

    // Sweeping central curved arch rib + collar beam + king-post + diagonal struts
    const archRib = makeMesh(archRibGeo, materials.interiorDarkTimber, `${tGrp.name}_arch_rib`, castShadows);
    tGrp.add(archRib);

    const collar = makeMesh(collarGeo, materials.interiorDarkTimber, `${tGrp.name}_collar`, false);
    collar.position.set(0, collarY, 0);
    const kingPost = makeMesh(kingPostGeo, materials.interiorDarkTimber, `${tGrp.name}_king_post`, false);
    kingPost.position.set(0, (collarY + ridgeInnerY) * 0.5 - 0.08, 0);
    tGrp.add(collar, kingPost);

    for (const sSign of [-1, 1] as const) {
      // Carved stone wall corbel anchored into clerestory wall between windows
      const corbel = makeMesh(corbelGeo, materials.ashlarCarved, `${tGrp.name}_corbel_${sSign > 0 ? 'e' : 'w'}`, false);
      corbel.position.set(sSign * naveHalfInnerW, 7.98, 0);
      corbel.rotation.y = sSign > 0 ? Math.PI : 0;
      tGrp.add(corbel);

      // Vertical timber wall post resting on stone corbel
      const post = makeMesh(wallPostGeo, materials.interiorDarkTimber, `${tGrp.name}_post_${sSign > 0 ? 'e' : 'w'}`, false);
      post.position.set(sSign * (naveHalfInnerW - 0.14), (8.70 + eaveInnerY) * 0.5, 0);
      tGrp.add(post);

      // Horizontal projecting hammerbeam + subtle lower trim moulding
      const hb = makeMesh(hammerBeamGeo, materials.interiorDarkTimber, `${tGrp.name}_hammerbeam_${sSign > 0 ? 'e' : 'w'}`, false);
      hb.position.set(sSign * (naveHalfInnerW - hammerProj * 0.5 - 0.04), hammerY + 0.08, 0);
      const dentil = makeMesh(dentilStripGeo, materials.interiorDarkTimber, `${tGrp.name}_dentil_${sSign > 0 ? 'e' : 'w'}`, false);
      dentil.position.set(sSign * (naveHalfInnerW - hammerProj * 0.5 - 0.04), hammerY - 0.08, 0);
      tGrp.add(hb, dentil);

      // Lower curved knee brace from wall post to hammerbeam end
      const knee = makeMesh(kneeBraceGeo, materials.interiorDarkTimber, `${tGrp.name}_knee_${sSign > 0 ? 'e' : 'w'}`, false);
      if (sSign > 0) knee.rotation.y = Math.PI;
      tGrp.add(knee);

      // Principal sloped rafter meeting ridge
      const rafter = makeMesh(rafterGeo, materials.interiorDarkTimber, `${tGrp.name}_rafter_${sSign > 0 ? 'e' : 'w'}`, false);
      rafter.position.set(
        sSign * ceilingHalfSpan * 0.5,
        (ridgeInnerY + eaveInnerY) * 0.5 - 0.14,
        0,
      );
      rafter.rotation.z = -sSign * slopeAngle;
      tGrp.add(rafter);

      // Flanking upper queen strut between collar & principal rafter
      const strut = makeMesh(queenStrutGeo, materials.interiorDarkTimber, `${tGrp.name}_strut_${sSign > 0 ? 'e' : 'w'}`, false);
      strut.position.set(sSign * (collarW * 0.22), collarY + (ridgeInnerY - collarY) * 0.30, 0);
      strut.rotation.z = -sSign * 0.52;
      tGrp.add(strut);
    }
  });

  // Two subtle gable end wall-rib frames tucked flush inside south & north gables,
  // arched slightly higher than interior bay ribs so the 3-light gable vents (12.15–14.50 m) remain unobstructed.
  const endArchRibGeo = trackGeo(
    createHammerbeamUpperArchGeo(naveHalfInnerW - hammerProj + 0.14, hammerY + 0.08, 14.68, 0.24, trussThickZ * 0.8, 28),
  );
  for (const [endName, ez] of [
    ['south', zSouthInner - 0.12],
    ['north', zNorthInner + 0.12],
  ] as const) {
    const endArch = makeMesh(endArchRibGeo, materials.interiorDarkTimber, `${idPrefix}_interior_end_truss_${endName}`, false);
    endArch.position.set(uCenter, 0, ez);
    ceilingGroup.add(endArch);
  }

  // Sloped dark timber lean-to aisle ceilings tucked below exterior terracotta aisle roofs
  // and bounded strictly inside the masonry end walls.
  const aisleCeilingRise = opts.aisleRoofTopAgainstNaveY - opts.aisleEavesY; // ~3.03 m
  const aisleZNorth = zNorthInner - 0.05; // -36.681
  const eastAisleZSouth = -opts.towerBayDepth; // -5.350
  const eastAisleLen = Math.abs(aisleZNorth - eastAisleZSouth);
  const eastAisleBoardGeo = trackGeo(
    createInteriorRoofBoardingGeo(eastAisleLen, opts.aisleW - opts.aisleT + 0.12, aisleCeilingRise, 0.08, 1, 2.0),
  );
  const eastAisleCeiling = makeMesh(eastAisleBoardGeo, materials.interiorRoofTimber, `${idPrefix}_interior_aisle_ceiling_east`, false);
  eastAisleCeiling.position.set(opts.uNaveEast - 0.02, opts.aisleRoofTopAgainstNaveY - 0.26, (eastAisleZSouth + aisleZNorth) * 0.5);

  const westAisleZSouth = -opts.aisleT; // -0.620
  const westAisleLen = Math.abs(aisleZNorth - westAisleZSouth);
  const westAisleBoardGeo = trackGeo(
    createInteriorRoofBoardingGeo(westAisleLen, opts.aisleW - opts.aisleT + 0.12, aisleCeilingRise, 0.08, -1, 2.0),
  );
  const westAisleCeiling = makeMesh(westAisleBoardGeo, materials.interiorRoofTimber, `${idPrefix}_interior_aisle_ceiling_west`, false);
  westAisleCeiling.position.set(opts.uNaveWest + 0.02, opts.aisleRoofTopAgainstNaveY - 0.26, (westAisleZSouth + aisleZNorth) * 0.5);
  ceilingGroup.add(eastAisleCeiling, westAisleCeiling);

  // Sloped timber aisle rafters aligned with bay lines
  const aisleRafterLen = Math.hypot(opts.aisleW - opts.aisleT + 0.08, aisleCeilingRise);
  const aisleSlopeAng = Math.atan2(aisleCeilingRise, opts.aisleW - opts.aisleT + 0.08);
  const aisleRafterGeo = trackGeo(createBoxGeometryWorldUV(aisleRafterLen, 0.18, 0.16, 0.45));
  trussLines.forEach((tz, ti) => {
    const eRaf = makeMesh(aisleRafterGeo, materials.interiorDarkTimber, `${idPrefix}_interior_aisle_rafter_east_${ti + 1}`, false);
    eRaf.position.set(opts.uNaveEast + (opts.aisleW - opts.aisleT) * 0.5, (opts.aisleRoofTopAgainstNaveY + opts.aisleEavesY) * 0.5 - 0.32, tz);
    eRaf.rotation.z = -aisleSlopeAng;
    const wRaf = makeMesh(aisleRafterGeo, materials.interiorDarkTimber, `${idPrefix}_interior_aisle_rafter_west_${ti + 1}`, false);
    wRaf.position.set(opts.uNaveWest - (opts.aisleW - opts.aisleT) * 0.5, (opts.aisleRoofTopAgainstNaveY + opts.aisleEavesY) * 0.5 - 0.32, tz);
    wRaf.rotation.z = aisleSlopeAng;
    ceilingGroup.add(eRaf, wRaf);
  });

  // =========================================================================
  // 3. MOULDED SEMICIRCULAR ARCADE ARCHIVOLTS & CLUSTERED PIER DETAILS
  // =========================================================================
  const arcadeTrimGroup = new THREE.Group();
  arcadeTrimGroup.name = `${idPrefix}_interior_arcade_trim`;
  group.add(arcadeTrimGroup);

  const mainBayLen = (opts.spanZ - opts.towerBayDepth) / opts.mainFlankBayCount;
  const pierSubShaftGeo = trackGeo(
    new THREE.CylinderGeometry(0.11, 0.125, opts.arcadePierTopY - opts.interiorFloorY - 1.18, 10),
  );
  const pierMarbleCladGeo = trackGeo(createBoxGeometryWorldUV(0.96, 0.80, 0.96, 0.42));
  const pierBaseMouldGeo = trackGeo(createBoxGeometryWorldUV(0.86, 0.12, 0.86, 0.42));
  const bellCapGeo = trackGeo(createArcadeBellCapitalGeo(0.42));

  for (let i = 1; i < opts.bayLinesZ.length - 1; i++) {
    const bz = opts.bayLinesZ[i];
    for (const [sideName, px] of [
      ['east', opts.uNaveEast - opts.naveT * 0.5],
      ['west', opts.uNaveWest + opts.naveT * 0.5],
    ] as const) {
      // Pale warm-grey marble lower plinth cladding clearly visible in Photos 2 & 3
      const marblePlinth = makeMesh(pierMarbleCladGeo, materials.interiorPierMarble, `${idPrefix}_interior_pier_marble_${sideName}_${i}`, false);
      marblePlinth.position.set(px, opts.interiorFloorY + 0.40, bz);
      const baseMould = makeMesh(pierBaseMouldGeo, materials.ashlarCarved, `${idPrefix}_interior_pier_mould_${sideName}_${i}`, false);
      baseMould.position.set(px, opts.interiorFloorY + 0.86, bz);
      const bellCap = makeMesh(bellCapGeo, materials.ashlarCarved, `${idPrefix}_interior_pier_bellcap_${sideName}_${i}`, false);
      bellCap.position.set(px, opts.arcadePierTopY - 0.50, bz);
      arcadeTrimGroup.add(marblePlinth, baseMould, bellCap);

      // 4 engaged cardinal roll shafts around each stout stone pier
      for (const [sIdx, ox, oz] of [
        [0, 0.30, 0],
        [1, -0.30, 0],
        [2, 0, 0.30],
        [3, 0, -0.30],
      ] as const) {
        const sub = makeMesh(pierSubShaftGeo, materials.ashlarCarved, `${idPrefix}_interior_pier_shaft_${sideName}_${i}_${sIdx}`, false);
        sub.position.set(px + ox, opts.interiorFloorY + 0.92 + (opts.arcadePierTopY - opts.interiorFloorY - 1.18) * 0.5 - 0.08, bz + oz);
        arcadeTrimGroup.add(sub);
      }
    }
  }

  // Moulded concentric semicircular archivolt rings on BOTH nave & aisle faces of every arcade bay
  const stdInnerR = Math.min(2.64, mainBayLen - 0.92) * 0.5;
  const stdInnerRingGeo = trackGeo(createRoundArchivoltGeo(stdInnerR - 0.02, stdInnerR + 0.16, opts.naveT + 0.06, 20));
  stdInnerRingGeo.rotateY(Math.PI / 2);
  const stdOuterRingGeo = trackGeo(createRoundArchivoltGeo(stdInnerR + 0.15, stdInnerR + 0.34, opts.naveT + 0.14, 20));
  stdOuterRingGeo.rotateY(Math.PI / 2);
  const stdHoodGeo = trackGeo(createRoundArchivoltGeo(stdInnerR + 0.33, stdInnerR + 0.44, opts.naveT + 0.22, 20));
  stdHoodGeo.rotateY(Math.PI / 2);

  const bay0InnerR = 3.35 * 0.5;
  const bay0InnerRingGeo = trackGeo(createRoundArchivoltGeo(bay0InnerR - 0.02, bay0InnerR + 0.16, opts.naveT + 0.06, 22));
  bay0InnerRingGeo.rotateY(Math.PI / 2);
  const bay0OuterRingGeo = trackGeo(createRoundArchivoltGeo(bay0InnerR + 0.15, bay0InnerR + 0.36, opts.naveT + 0.14, 22));
  bay0OuterRingGeo.rotateY(Math.PI / 2);

  opts.bayCentersZ.forEach((cz, idx) => {
    // West arcade: all 10 bays open; East arcade: bays 1..9 open (bay 0 backed by solid bell tower)
    const sides: Array<{ name: 'east' | 'west'; x: number }> =
      idx === 0
        ? [{ name: 'west', x: opts.uNaveWest + opts.naveT * 0.5 }]
        : [
            { name: 'east', x: opts.uNaveEast - opts.naveT * 0.5 },
            { name: 'west', x: opts.uNaveWest + opts.naveT * 0.5 },
          ];
    for (const s of sides) {
      const r1 = makeMesh(idx === 0 ? bay0InnerRingGeo : stdInnerRingGeo, materials.ashlarCarved, `${idPrefix}_interior_arch_inner_${s.name}_${idx}`, false);
      r1.position.set(s.x, opts.arcadePierTopY, cz);
      const r2 = makeMesh(idx === 0 ? bay0OuterRingGeo : stdOuterRingGeo, materials.ashlarCarved, `${idPrefix}_interior_arch_outer_${s.name}_${idx}`, false);
      r2.position.set(s.x, opts.arcadePierTopY, cz);
      arcadeTrimGroup.add(r1, r2);
      if (idx > 0) {
        const hood = makeMesh(stdHoodGeo, materials.ashlarCarved, `${idPrefix}_interior_arch_hood_${s.name}_${idx}`, false);
        hood.position.set(s.x, opts.arcadePierTopY, cz);
        arcadeTrimGroup.add(hood);
      }
    }
  });

  // =========================================================================
  // 4. INTERIOR WINDOW REVEALS, TIMBER FRAMES & DAYLIGHT GLAZING
  // =========================================================================
  const winGroup = new THREE.Group();
  winGroup.name = `${idPrefix}_interior_windows`;
  group.add(winGroup);

  // Clerestory interior reveals + soft daylight panes strictly inward of exterior mutedGlazing
  const clWinFaceGeo = trackGeo(
    createPointedArchFaceGeo(1.48, opts.clerestorySillY + 0.03, opts.clerestorySpringY, opts.clerestoryApexY - 0.03, 7),
  );
  clWinFaceGeo.rotateY(Math.PI / 2);
  const clInnerSillGeo = trackGeo(createBoxGeometryWorldUV(0.32, 0.14, 1.72, 0.42));
  const clTransomGeo = trackGeo(createBoxGeometryWorldUV(0.06, 0.055, 1.48, 0.5));
  const clInnerRingGeo = trackGeo(new THREE.TorusGeometry(0.24, 0.035, 6, 14));
  clInnerRingGeo.rotateY(Math.PI / 2);

  for (const [sideName, innerWallX, inSign] of [
    ['east', naveInnerEastX, -1],
    ['west', naveInnerWestX, 1],
  ] as const) {
    opts.bayCentersZ.forEach((cz, idx) => {
      // Bay 0 east is occluded behind solid bell tower lower shaft -> render dark shadow reveal, not daylight
      const occludedByTower = sideName === 'east' && idx === 0;
      const paneMat = occludedByTower ? materials.interiorShadow : materials.interiorClerestoryGlass;
      const pane = makeMesh(clWinFaceGeo, paneMat, `${idPrefix}_interior_cl_glass_${sideName}_${idx}`, false);
      pane.position.set(innerWallX - inSign * 0.24, 0, cz);
      // Orient normal strictly inward toward nave center
      if (sideName === 'east') {
        pane.rotation.y = Math.PI;
      }
      const sill = makeMesh(clInnerSillGeo, materials.ashlarCarved, `${idPrefix}_interior_cl_sill_${sideName}_${idx}`, false);
      sill.position.set(innerWallX + inSign * 0.04, opts.clerestorySillY - 0.05, cz);
      winGroup.add(pane, sill);

      if (!occludedByTower) {
        const ring = makeMesh(clInnerRingGeo, materials.ashlarCarved, `${idPrefix}_interior_cl_tracery_${sideName}_${idx}`, false);
        ring.position.set(innerWallX - inSign * 0.19, opts.clerestorySpringY + 0.22, cz);
        winGroup.add(ring);
        for (const ty of [opts.clerestorySillY + 0.55, opts.clerestorySillY + 1.05]) {
          const bar = makeMesh(clTransomGeo, materials.interiorDarkTimber, `${idPrefix}_interior_cl_bar_${sideName}_${idx}_${Math.round(ty * 10)}`, false);
          bar.position.set(innerWallX - inSign * 0.21, ty, cz);
          winGroup.add(bar);
        }
      }
    });
  }

  // Side-aisle windows: interior stone sills, dark timber multi-pane glazing frames (Photo 2), soft daylight glass
  const aisleWinFaceGeo = trackGeo(
    createPointedArchFaceGeo(opts.aisleWinW - 0.04, opts.aisleWinSillY + 0.03, opts.aisleWinSpringY, opts.aisleWinApexY - 0.03, 6),
  );
  aisleWinFaceGeo.rotateY(Math.PI / 2);
  const aisleInnerSillGeo = trackGeo(createBoxGeometryWorldUV(0.28, 0.14, opts.aisleWinW + 0.24, 0.42));
  const aisleBarHGeo = trackGeo(createBoxGeometryWorldUV(0.05, 0.05, opts.aisleWinW - 0.06, 0.5));
  const aisleBarVGeo = trackGeo(createBoxGeometryWorldUV(0.05, opts.aisleWinSpringY - opts.aisleWinSillY, 0.05, 0.5));

  for (let idx = 1; idx <= opts.mainFlankBayCount; idx++) {
    const cz = opts.bayCentersZ[idx];
    // East aisle has 9 windows (bays 1..9); West aisle has 8 unobstructed windows (bays 1..8)
    const sides: Array<{ name: 'east' | 'west'; innerX: number; inSign: number }> = [
      { name: 'east', innerX: aisleInnerEastX, inSign: -1 },
    ];
    if (idx <= 8) {
      sides.push({ name: 'west', innerX: aisleInnerWestX, inSign: 1 });
    }
    for (const s of sides) {
      const pane = makeMesh(aisleWinFaceGeo, materials.interiorClerestoryGlass, `${idPrefix}_interior_aisle_glass_${s.name}_${idx}`, false);
      pane.position.set(s.innerX - s.inSign * 0.22, 0, cz);
      if (s.name === 'east') pane.rotation.y = Math.PI;
      const sill = makeMesh(aisleInnerSillGeo, materials.ashlarCarved, `${idPrefix}_interior_aisle_sill_${s.name}_${idx}`, false);
      sill.position.set(s.innerX + s.inSign * 0.04, opts.aisleWinSillY - 0.05, cz);
      winGroup.add(pane, sill);

      for (const ty of [opts.aisleWinSillY + 0.62, opts.aisleWinSillY + 1.24]) {
        const hBar = makeMesh(aisleBarHGeo, materials.interiorDarkTimber, `${idPrefix}_interior_aisle_hbar_${s.name}_${idx}_${Math.round(ty * 10)}`, false);
        hBar.position.set(s.innerX - s.inSign * 0.18, ty, cz);
        winGroup.add(hBar);
      }
      for (const vz of [-0.42, 0.42]) {
        const vBar = makeMesh(aisleBarVGeo, materials.interiorDarkTimber, `${idPrefix}_interior_aisle_vbar_${s.name}_${idx}_${vz > 0 ? 's' : 'n'}`, false);
        vBar.position.set(s.innerX - s.inSign * 0.18, (opts.aisleWinSillY + opts.aisleWinSpringY) * 0.5, cz + vz);
        winGroup.add(vBar);
      }
    }
  }

  // NNW five-light sanctuary window interior stained-glass quarry backing (strictly behind exterior SA-07 tracery!)
  const sanctGlassGeo = trackGeo(
    createPointedArchFaceGeo(opts.northWindowW - 0.26, opts.northWindowSillY + 0.04, opts.northWindowSpringY, opts.northWindowApexY - 0.12, 14),
  );
  const sanctGlass = makeMesh(sanctGlassGeo, materials.interiorSanctuaryGlass, `${idPrefix}_interior_north_stained_glass`, false);
  sanctGlass.position.set(uCenter, 0, zNorthInner - 0.16);
  winGroup.add(sanctGlass);

  // Subtle interior-only backlit daylight wash on the 18-ft south rose window
  const roseWashGeo = trackGeo(new THREE.CircleGeometry(opts.roseWindowDiameter * 0.5 - 0.16, 40));
  const roseWash = makeMesh(roseWashGeo, materials.interiorRoseDaylightGlass, `${idPrefix}_interior_rose_daylight`, false);
  roseWash.position.set(uCenter, opts.roseWindowCenterY, zSouthInner + 0.17);
  roseWash.rotation.y = Math.PI;
  winGroup.add(roseWash);

  // =========================================================================
  // 5. SANCTUARY: WAINSCOT REREDOS, COMMUNION RAIL, ALTAR, ORGAN & PULPIT
  // =========================================================================
  const sanctGroup = new THREE.Group();
  sanctGroup.name = `${idPrefix}_interior_sanctuary`;
  group.add(sanctGroup);

  // Dark carved timber wainscot / reredos spanning full NNW sanctuary wall below 5-light window (Photos 1–3)
  const reredosW = naveInnerW - 0.16;
  const reredosH = 2.48;
  const reredosZ = zNorthInner + 0.08;
  const reredosBackGeo = trackGeo(createBoxGeometryWorldUV(reredosW, reredosH, 0.09, 0.45));
  const reredosBack = makeMesh(reredosBackGeo, materials.interiorDarkTimber, `${idPrefix}_interior_reredos_back`, false);
  reredosBack.position.set(uCenter, sanctTopY + reredosH * 0.5, reredosZ);
  sanctGroup.add(reredosBack);

  const reredosCorniceGeo = trackGeo(createBoxGeometryWorldUV(reredosW + 0.12, 0.15, 0.22, 0.45));
  const reredosCornice = makeMesh(reredosCorniceGeo, materials.interiorDarkTimber, `${idPrefix}_interior_reredos_cornice`, false);
  reredosCornice.position.set(uCenter, sanctTopY + reredosH + 0.06, reredosZ + 0.04);
  sanctGroup.add(reredosCornice);

  const panelCount = 12;
  const panelSpan = reredosW / panelCount;
  const stileGeo = trackGeo(createBoxGeometryWorldUV(0.09, reredosH, 0.14, 0.55));
  const finialGeo = trackGeo(new THREE.ConeGeometry(0.06, 0.24, 6));
  for (let p = 0; p <= panelCount; p++) {
    const px = uCenter - reredosW * 0.5 + p * panelSpan;
    const stile = makeMesh(stileGeo, materials.interiorDarkTimber, `${idPrefix}_interior_reredos_stile_${p}`, false);
    stile.position.set(px, sanctTopY + reredosH * 0.5, reredosZ + 0.04);
    sanctGroup.add(stile);
    if (p % 2 === 0 && p > 0 && p < panelCount) {
      const fin = makeMesh(finialGeo, materials.interiorDarkTimber, `${idPrefix}_interior_reredos_finial_${p}`, false);
      fin.position.set(px, sanctTopY + reredosH + 0.24, reredosZ + 0.05);
      sanctGroup.add(fin);
    }
  }

  // Low carved timber communion rail with turned balusters across sanctuary step edge (Photos 2 & 3)
  const railZ = sanctStartZ - sanctStep1Depth * 0.5 - 0.16;
  const railGapHalf = 0.88;
  const railSideSpan = naveHalfInnerW - 0.35 - railGapHalf;
  const railTopY = sanctStep1TopY + 0.78;
  const railHandGeo = trackGeo(createBoxGeometryWorldUV(railSideSpan, 0.08, 0.14, 0.55));
  const railBotGeo = trackGeo(createBoxGeometryWorldUV(railSideSpan, 0.07, 0.11, 0.55));
  const railPostGeo = trackGeo(createBoxGeometryWorldUV(0.11, 0.84, 0.11, 0.55));
  const balusterGeo = trackGeo(createBalusterGeo(0.62));

  for (const sSign of [-1, 1] as const) {
    const sLabel = sSign > 0 ? 'e' : 'w';
    const midX = uCenter + sSign * (railGapHalf + railSideSpan * 0.5);
    const topBar = makeMesh(railHandGeo, materials.interiorDarkTimber, `${idPrefix}_interior_communion_rail_top_${sLabel}`, false);
    topBar.position.set(midX, railTopY, railZ);
    const botBar = makeMesh(railBotGeo, materials.interiorDarkTimber, `${idPrefix}_interior_communion_rail_bot_${sLabel}`, false);
    botBar.position.set(midX, sanctStep1TopY + 0.11, railZ);
    const innerPost = makeMesh(railPostGeo, materials.interiorDarkTimber, `${idPrefix}_interior_communion_rail_post_in_${sLabel}`, false);
    innerPost.position.set(uCenter + sSign * railGapHalf, sanctStep1TopY + 0.42, railZ);
    const outerPost = makeMesh(railPostGeo, materials.interiorDarkTimber, `${idPrefix}_interior_communion_rail_post_out_${sLabel}`, false);
    outerPost.position.set(uCenter + sSign * (railGapHalf + railSideSpan), sanctStep1TopY + 0.42, railZ);
    sanctGroup.add(topBar, botBar, innerPost, outerPost);

    const bCount = 10;
    for (let b = 0; b < bCount; b++) {
      const bx = uCenter + sSign * (railGapHalf + ((b + 0.5) / bCount) * railSideSpan);
      const bal = makeMesh(balusterGeo, materials.interiorDarkTimber, `${idPrefix}_interior_baluster_${sLabel}_${b}`, false);
      bal.position.set(bx, sanctStep1TopY + 0.14, railZ);
      sanctGroup.add(bal);
    }
  }

  // Plain white-draped communion table / altar centered beneath 5-light window + tall plain cross (Photos 1 & 3)
  const altarZ = -34.75;
  const altarBaseGeo = trackGeo(createBoxGeometryWorldUV(2.26, 0.96, 0.94, 0.5));
  const altarTopGeo = trackGeo(createBoxGeometryWorldUV(2.42, 0.08, 1.06, 0.5));
  const altarBase = makeMesh(altarBaseGeo, materials.interiorAltarLinen, `${idPrefix}_interior_communion_table`, castShadows);
  altarBase.position.set(uCenter, sanctTopY + 0.48, altarZ);
  const altarTop = makeMesh(altarTopGeo, materials.interiorAltarLinen, `${idPrefix}_interior_communion_table_top`, false);
  altarTop.position.set(uCenter, sanctTopY + 0.98, altarZ);
  sanctGroup.add(altarBase, altarTop);

  // Simple unornamented tall cross behind table (observed in Photos 1 & 3)
  const crossPostGeo = trackGeo(createBoxGeometryWorldUV(0.085, 1.92, 0.055, 0.5));
  const crossArmGeo = trackGeo(createBoxGeometryWorldUV(0.92, 0.085, 0.055, 0.5));
  const crossBaseGeo = trackGeo(createBoxGeometryWorldUV(0.42, 0.12, 0.24, 0.5));
  const crossZ = zNorthInner + 0.36;
  const crossBase = makeMesh(crossBaseGeo, materials.interiorDarkTimber, `${idPrefix}_interior_altar_cross_base`, false);
  crossBase.position.set(uCenter, sanctTopY + reredosH + 0.16, crossZ);
  const crossPost = makeMesh(crossPostGeo, materials.interiorAltarLinen, `${idPrefix}_interior_altar_cross_post`, false);
  crossPost.position.set(uCenter, sanctTopY + reredosH + 0.16 + 0.96, crossZ);
  const crossArm = makeMesh(crossArmGeo, materials.interiorAltarLinen, `${idPrefix}_interior_altar_cross_arm`, false);
  crossArm.position.set(uCenter, sanctTopY + reredosH + 0.16 + 1.42, crossZ);
  sanctGroup.add(crossBase, crossPost, crossArm);

  // Pipe Organ on WSW (left) side of sanctuary (clearly visible in ALL 3 interior photos!)
  const organGrp = new THREE.Group();
  organGrp.name = `${idPrefix}_interior_pipe_organ`;
  organGrp.position.set(uCenter - 3.35, sanctTopY, zNorthInner + 0.85);
  sanctGroup.add(organGrp);

  const organBaseGeo = trackGeo(createBoxGeometryWorldUV(2.58, 2.38, 1.24, 0.45));
  const organBase = makeMesh(organBaseGeo, materials.interiorDarkTimber, `${organGrp.name}_base`, castShadows);
  organBase.position.set(0, 1.19, 0);
  const organImpostGeo = trackGeo(createBoxGeometryWorldUV(2.74, 0.16, 1.38, 0.45));
  const organImpost = makeMesh(organImpostGeo, materials.interiorDarkTimber, `${organGrp.name}_impost`, false);
  organImpost.position.set(0, 2.42, 0.04);
  const organBackGeo = trackGeo(createBoxGeometryWorldUV(2.56, 2.40, 0.48, 0.45));
  const organBack = makeMesh(organBackGeo, materials.interiorDarkTimber, `${organGrp.name}_case_back`, false);
  organBack.position.set(0, 3.66, -0.34);
  const organFrameGeo = trackGeo(createBoxGeometryWorldUV(0.24, 2.45, 0.36, 0.5));
  const organTopBarGeo = trackGeo(createBoxGeometryWorldUV(2.74, 0.20, 0.42, 0.5));
  const organTopBar = makeMesh(organTopBarGeo, materials.interiorDarkTimber, `${organGrp.name}_cornice`, false);
  organTopBar.position.set(0, 4.90, 0.36);
  organGrp.add(organBase, organImpost, organBack, organTopBar);

  for (const fx of [-1.22, -0.44, 0.44, 1.22]) {
    const post = makeMesh(organFrameGeo, materials.interiorDarkTimber, `${organGrp.name}_post_${Math.round(fx * 100)}`, false);
    post.position.set(fx, 3.66, 0.36);
    organGrp.add(post);
  }
  // 19 exposed graded metallic tin/silver organ pipes across 3 symmetric bays
  const pipeSpecs: Array<{ x: number; h: number; r: number }> = [];
  for (let p = 0; p < 5; p++) {
    const t = (p - 2) / 2;
    pipeSpecs.push({ x: -0.83 + t * 0.26, h: 2.38 - Math.abs(t) * 0.28, r: 0.056 });
    pipeSpecs.push({ x: 0.83 + t * 0.26, h: 2.38 - Math.abs(t) * 0.28, r: 0.056 });
  }
  for (let p = 0; p < 9; p++) {
    const t = (p - 4) / 4;
    pipeSpecs.push({ x: t * 0.31, h: 1.56 + Math.abs(t) * 0.34, r: 0.036 });
  }
  pipeSpecs.forEach((ps, pi) => {
    const pGeo = trackGeo(new THREE.CylinderGeometry(ps.r, ps.r * 0.88, ps.h, 10));
    const pipe = makeMesh(pGeo, materials.interiorOrganPipe, `${organGrp.name}_pipe_${pi}`, false);
    pipe.position.set(ps.x, 2.50 + ps.h * 0.5, 0.34);
    organGrp.add(pipe);
  });

  // Octagonal Carved Timber Pulpit on ENE (right) side of sanctuary (clearly visible in ALL 3 photos!)
  const pulpitGrp = new THREE.Group();
  pulpitGrp.name = `${idPrefix}_interior_pulpit`;
  pulpitGrp.position.set(uCenter + 3.45, sanctTopY, -33.25);
  sanctGroup.add(pulpitGrp);

  const pBaseGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.62, 0.92, 8));
  const pBase = makeMesh(pBaseGeo, materials.interiorDarkTimber, `${pulpitGrp.name}_pedestal`, castShadows);
  pBase.position.set(0, 0.46, 0);
  const pDeckGeo = trackGeo(new THREE.CylinderGeometry(0.92, 0.64, 0.24, 8));
  const pDeck = makeMesh(pDeckGeo, materials.interiorDarkTimber, `${pulpitGrp.name}_deck`, false);
  pDeck.position.set(0, 1.04, 0);
  const pDrumGeo = trackGeo(new THREE.CylinderGeometry(0.88, 0.86, 1.12, 8));
  const pDrum = makeMesh(pDrumGeo, materials.interiorDarkTimber, `${pulpitGrp.name}_drum`, castShadows);
  pDrum.position.set(0, 1.72, 0);
  const pRimGeo = trackGeo(new THREE.CylinderGeometry(0.98, 0.92, 0.14, 8));
  const pRim = makeMesh(pRimGeo, materials.interiorDarkTimber, `${pulpitGrp.name}_cornice`, false);
  pRim.position.set(0, 2.34, 0);
  const pDeskGeo = trackGeo(createBoxGeometryWorldUV(0.42, 0.04, 0.30, 0.6));
  const pDesk = makeMesh(pDeskGeo, materials.interiorBrassTrim, `${pulpitGrp.name}_book_rest`, false);
  pDesk.position.set(-0.56, 2.48, 0.56);
  pDesk.rotation.set(0.35, -0.78, 0);
  pulpitGrp.add(pBase, pDeck, pDrum, pRim, pDesk);

  // 3 slim timber steps entering pulpit from sanctuary east side
  for (let st = 0; st < 3; st++) {
    const stGeo = trackGeo(createBoxGeometryWorldUV(0.56, 0.26, 0.34, 0.6));
    const step = makeMesh(stGeo, materials.interiorDarkTimber, `${pulpitGrp.name}_step_${st}`, false);
    step.position.set(0.68, 0.13 + st * 0.28, -0.68 - st * 0.30);
    pulpitGrp.add(step);
  }

  // =========================================================================
  // 6. DARK TIMBER PEWS (Instanced sub-parts -> only 6 draw calls!)
  // =========================================================================
  const pewsGroup = new THREE.Group();
  pewsGroup.name = `${idPrefix}_interior_pews`;
  group.add(pewsGroup);

  const pewRows = 16;
  const pewW = 3.42;
  const pewStartZ = -7.85;
  const pewPitchZ = 1.28;
  const pewOffsetX = 0.94 + pewW * 0.5; // leaves 1.88 m clear central aisle!
  const pewTotal = pewRows * 2;

  const pewEndGeo = trackGeo(createPewEndProfileGeo(0.068));
  const pewSeatGeo = trackGeo(createBoxGeometryWorldUV(pewW, 0.055, 0.44, 0.6));
  const pewBackGeo = trackGeo(createBoxGeometryWorldUV(pewW, 0.46, 0.048, 0.6));
  const pewCapRailGeo = trackGeo(createBoxGeometryWorldUV(pewW + 0.04, 0.068, 0.088, 0.6));
  const pewStretchGeo = trackGeo(createBoxGeometryWorldUV(pewW - 0.08, 0.08, 0.05, 0.6));

  const instEnds = new THREE.InstancedMesh(pewEndGeo, materials.interiorDarkTimber, pewTotal * 2);
  instEnds.name = `${idPrefix}_interior_pews_ends`;
  const instSeats = new THREE.InstancedMesh(pewSeatGeo, materials.interiorDarkTimber, pewTotal);
  instSeats.name = `${idPrefix}_interior_pews_seats`;
  const instBacks = new THREE.InstancedMesh(pewBackGeo, materials.interiorDarkTimber, pewTotal);
  instBacks.name = `${idPrefix}_interior_pews_backs`;
  const instRails = new THREE.InstancedMesh(pewCapRailGeo, materials.interiorDarkTimber, pewTotal);
  instRails.name = `${idPrefix}_interior_pews_rails`;
  const instStretch = new THREE.InstancedMesh(pewStretchGeo, materials.interiorDarkTimber, pewTotal);
  instStretch.name = `${idPrefix}_interior_pews_stretchers`;
  for (const im of [instEnds, instSeats, instBacks, instRails, instStretch]) {
    im.castShadow = false;
    im.receiveShadow = true;
  }

  const dummy = new THREE.Object3D();
  let pIdx = 0;
  let endIdx = 0;
  for (let r = 0; r < pewRows; r++) {
    const rz = pewStartZ - r * pewPitchZ;
    for (const sSign of [-1, 1] as const) {
      const cx = uCenter + sSign * pewOffsetX;
      // Seat faces NNW (-Z toward sanctuary), so backrest is on +Z side (rear)
      dummy.position.set(cx, floorTopY + 0.45, rz + 0.02);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      instSeats.setMatrixAt(pIdx, dummy.matrix);

      dummy.position.set(cx, floorTopY + 0.72, rz + 0.23);
      dummy.rotation.set(0.14, 0, 0);
      dummy.updateMatrix();
      instBacks.setMatrixAt(pIdx, dummy.matrix);

      dummy.position.set(cx, floorTopY + 0.96, rz + 0.265);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      instRails.setMatrixAt(pIdx, dummy.matrix);

      dummy.position.set(cx, floorTopY + 0.16, rz + 0.04);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      instStretch.setMatrixAt(pIdx, dummy.matrix);

      for (const eSign of [-1, 1] as const) {
        dummy.position.set(cx + eSign * (pewW * 0.5 - 0.01), floorTopY, rz);
        dummy.rotation.set(0, Math.PI, 0);
        dummy.updateMatrix();
        instEnds.setMatrixAt(endIdx++, dummy.matrix);
      }
      pIdx++;
    }
  }
  for (const im of [instEnds, instSeats, instBacks, instRails, instStretch]) {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    pewsGroup.add(im);
  }

  // =========================================================================
  // 7. INTERIOR SOUTH ENTRANCE DOOR FRAME & HARDWARE (WSW Porch Door)
  // =========================================================================
  const doorGrp = new THREE.Group();
  doorGrp.name = `${idPrefix}_interior_entrance_door`;
  doorGrp.position.set(opts.entranceCenterU, 0, -opts.aisleT);
  group.add(doorGrp);

  const innerDoorBandR = opts.entranceWidth * 0.5;
  const innerDoorArchGeo = trackGeo(createRoundArchivoltGeo(innerDoorBandR - 0.02, innerDoorBandR + 0.22, 0.22, 16));
  const innerDoorArch = makeMesh(innerDoorArchGeo, materials.ashlarCarved, `${doorGrp.name}_arch`, false);
  innerDoorArch.position.set(0, opts.entranceSpringY, -0.06);
  const doorJambGeo = trackGeo(createBoxGeometryWorldUV(0.24, opts.entranceSpringY - floorTopY, 0.22, 0.42));
  for (const side of [-1, 1] as const) {
    const jamb = makeMesh(doorJambGeo, materials.ashlarCarved, `${doorGrp.name}_jamb_${side < 0 ? 'w' : 'e'}`, false);
    jamb.position.set(side * (innerDoorBandR + 0.10), (opts.entranceSpringY + floorTopY) * 0.5, -0.06);
    doorGrp.add(jamb);
  }
  const innerDoorLeafGeo = trackGeo(
    createPointedArchFaceGeo(opts.entranceWidth - 0.06, floorTopY + 0.01, opts.entranceSpringY, opts.entranceApexY - 0.03, 8),
  );
  const innerDoorLeaf = makeMesh(innerDoorLeafGeo, materials.porchTimberDoor, `${doorGrp.name}_inner_leaf`, false);
  innerDoorLeaf.position.set(0, 0, 0.14);
  innerDoorLeaf.rotation.y = Math.PI;
  const innerStileGeo = trackGeo(createBoxGeometryWorldUV(0.06, opts.entranceApexY - floorTopY - 0.14, 0.04, 0.55));
  const innerStile = makeMesh(innerStileGeo, materials.leadCameMetal, `${doorGrp.name}_stile`, false);
  innerStile.position.set(0, (opts.entranceApexY + floorTopY) * 0.5 - 0.02, 0.12);
  doorGrp.add(innerDoorArch, innerDoorLeaf, innerStile);

  // =========================================================================
  // 8. RESTRAINED LOCALIZED DAYLIGHT FILL (strictly inside nave envelope)
  // =========================================================================
  const lightGroup = new THREE.Group();
  lightGroup.name = `${idPrefix}_interior_daylight`;
  group.add(lightGroup);

  const mkFillLight = (
    name: string,
    color: number,
    intensity: number,
    distance: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.name = name;
    l.position.set(x, y, z);
    l.castShadow = false;
    lights.push(l);
    lightGroup.add(l);
  };

  // Gentle warm daylight entering from clerestory bays & 5-light sanctuary window
  mkFillLight(`${idPrefix}_daylight_south_rose`, 0xdce6f0, 12.0, 22, uCenter, 6.8, -3.5);
  mkFillLight(`${idPrefix}_daylight_nave_mid_s`, 0xf4ead4, 14.0, 24, uCenter, 7.6, -13.5);
  mkFillLight(`${idPrefix}_daylight_nave_mid_n`, 0xf4ead4, 14.0, 24, uCenter, 7.6, -24.5);
  mkFillLight(`${idPrefix}_daylight_sanctuary`, 0xf7e7c6, 16.0, 22, uCenter, 6.2, -33.6);

  const cameraPresets = buildStAndrewsInteriorCameraPresets({
    uCenter,
    spanZ: opts.spanZ,
    interiorFloorY: opts.interiorFloorY,
  });

  group.userData = {
    stage: 'SA-09',
    trussCount: trussLines.length,
    pewRowCount: pewRows,
    pewTotalCount: pewTotal,
    hasSanctuaryOrgan: true,
    hasOctagonalPulpit: true,
    hasCommunionRail: true,
    hasReredosWainscot: true,
    hasOpenTimberRoof: true,
    cameraPresets,
  };

  return { group, geometries, lights, cameraPresets };
}
