import * as THREE from 'three';
import type { ProcessedBuilding, ProcessedLandUse } from '../../map/geospatialTypes';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
  createForkedNeemTrunkGeometry,
  createOrganicNeemCanopyGeometry,
  createPointedArchArcadeWallGeometry,
  type OrientedBuildingFrame,
} from './polygonGeometry';

export interface AnimatedClockHands {
  hourPivot: THREE.Object3D;
  minutePivot: THREE.Object3D;
}

export interface EmpressMarketBuildResult {
  group: THREE.Group;
  frame: OrientedBuildingFrame;
  geometries: THREE.BufferGeometry[];
  clockHands: AnimatedClockHands[];
  worldNightLightAnchors: NightLightAnchor[];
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

  // 1. Grounded Garden / Forecourt Plinth from real OSM way/681523985 grounds polygon
  if (groundsLandUse && groundsLandUse.pointsLocal.length >= 3) {
    const plinthGeo = createExtrudedFootprintGeometry(groundsLandUse.pointsLocal, 0.24, {
      baseY: 0.0,
      uvScale: 0.16,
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

  // Grand Shahrah-e-Liaquat Forecourt Esplanade bridging grounds plinth cleanly out to the street curb (`outerHalfD + 27.5m`)
  // Kept at y = 0.045m so the Survey Datum medallion at (0,0) sits cleanly inlaid above the plaza!
  const plazaDepth = 26.5;
  const plazaCenterZ = frontSign * (outerHalfD + plazaDepth * 0.5 + 1.0);
  const plazaGeo = trackGeo(createBoxGeometryWorldUV(frame.widthU + 4.0, 0.09, plazaDepth, 0.16));
  const plazaMesh = makeMesh(plazaGeo, materials.urbanStoneApron, 'empress_forecourt_esplanade', false);
  plazaMesh.position.set(0, 0.045, plazaCenterZ);
  localGroup.add(plazaMesh);

  // Forecourt ornamental grass parterres, low sandstone coping curbs, and corner shade trees
  for (const sideX of [-1, 1]) {
    const lawnGeo = trackGeo(createBoxGeometryWorldUV(21.5, 0.08, 7.6, 0.16));
    const lawn = makeMesh(lawnGeo, materials.parkLawnTurf, `empress_forecourt_lawn_${sideX}`, false);
    lawn.position.set(sideX * 21.5, 0.1, frontSign * (outerHalfD + 7.2));
    localGroup.add(lawn);

    const curbFrontGeo = trackGeo(createBoxGeometryWorldUV(22.1, 0.24, 0.3, 0.26));
    const curbFront = makeMesh(curbFrontGeo, materials.redSandstoneTrim, `empress_forecourt_curb_${sideX}`, false);
    curbFront.position.set(sideX * 21.5, 0.16, frontSign * (outerHalfD + 11.15));
    const curbRear = makeMesh(curbFrontGeo, materials.redSandstoneTrim, `empress_forecourt_curb_rear_${sideX}`, false);
    curbRear.position.set(sideX * 21.5, 0.16, frontSign * (outerHalfD + 3.25));
    localGroup.add(curbFront, curbRear);

    // Forecourt Neem shade trees symmetrically flanking the esplanade
    const forecourtTrunkGeo = trackGeo(createForkedNeemTrunkGeometry());
    const forecourtCanopyGeo = trackGeo(createOrganicNeemCanopyGeometry());
    for (const rowIdx of [0, 1]) {
      const tx = sideX * (16.5 + rowIdx * 13.5);
      const tz = frontSign * (outerHalfD + 15.5 + rowIdx * 5.0);
      const treeRot = sideX * 0.7 + rowIdx * 1.45;
      const treeScale = rowIdx === 0 ? 0.9 : 0.98;
      const trunk = makeMesh(forecourtTrunkGeo, materials.neemTreeBark, `empress_forecourt_trunk_${sideX}_${rowIdx}`, castShadows);
      trunk.position.set(tx, 0.08, tz);
      trunk.rotation.y = treeRot;
      trunk.scale.setScalar(treeScale);
      const crown = makeMesh(forecourtCanopyGeo, materials.neemLeafCanopy, `empress_forecourt_canopy_${sideX}_${rowIdx}`, castShadows);
      crown.position.set(tx, 0.08, tz);
      crown.rotation.y = treeRot;
      crown.scale.setScalar(treeScale);
      localGroup.add(trunk, crown);
    }
  }

  // Heritage sandstone promenade bollards flanking the central carriageway approach
  const bollardGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 0.78, 8));
  for (const sideX of [-1, 1]) {
    for (let b = 0; b < 4; b++) {
      const bz = frontSign * (outerHalfD + 4.5 + b * 6.5);
      const bol = makeMesh(bollardGeo, materials.redSandstoneTrim, `empress_forecourt_bollard_${sideX}_${b}`, false);
      bol.position.set(sideX * 5.85, 0.44, bz);
      localGroup.add(bol);
    }
  }

  // Continuous Flagstone Carriageway Runner from Front Entrance Steps straight through Porte-Cochère into Courtyard
  const runnerStartZ = frontSign * (outerHalfD + 1.4);
  const runnerEndZ = frontSign > 0 ? innerMaxZ - 1.5 : innerMinZ + 1.5;
  const runnerLen = Math.abs(runnerEndZ - runnerStartZ);
  const runnerGeo = trackGeo(createBoxGeometryWorldUV(10.4, 0.05, runnerLen, 0.28));
  const runnerMesh = makeMesh(runnerGeo, materials.courtyardFlagstone, 'empress_porte_cochere_flagstone_runner', false);
  runnerMesh.position.set(0, 0.355, (runnerStartZ + runnerEndZ) * 0.5);
  localGroup.add(runnerMesh);

  // Outer Forecourt Approach Flagstone Strip connecting steps to Shahrah-e-Liaquat sidewalk
  const approachGeo = trackGeo(createBoxGeometryWorldUV(11.0, 0.05, 24.0, 0.26));
  const approachMesh = makeMesh(approachGeo, materials.courtyardFlagstone, 'empress_forecourt_approach_runner', false);
  approachMesh.position.set(0, 0.075, frontSign * (outerHalfD + 14.5));
  localGroup.add(approachMesh);

  // Victorian 3-Tier Central Courtyard Sandstone & Brass Fountain Monument + Octagonal Curb Promenade
  const fountainOuterCurbGeo = trackGeo(new THREE.CylinderGeometry(5.6, 5.8, 0.22, 8));
  const fountainOuterCurb = makeMesh(fountainOuterCurbGeo, materials.redSandstoneTrim, 'empress_courtyard_fountain_curb', false);
  fountainOuterCurb.position.set(courtCenterX, 0.44, courtCenterZ);
  localGroup.add(fountainOuterCurb);

  const centerPlinthGeo = trackGeo(new THREE.CylinderGeometry(4.4, 5.0, 0.45, 8));
  const centerPlinth = makeMesh(centerPlinthGeo, materials.gizriSandstone, 'empress_courtyard_fountain_base', false);
  centerPlinth.position.set(courtCenterX, 0.56, courtCenterZ);
  localGroup.add(centerPlinth);

  const basinRimGeo = trackGeo(new THREE.CylinderGeometry(3.2, 3.0, 0.52, 12));
  const basinRim = makeMesh(basinRimGeo, materials.redSandstoneTrim, 'empress_courtyard_fountain_basin', false);
  basinRim.position.set(courtCenterX, 1.02, courtCenterZ);
  localGroup.add(basinRim);

  const waterDiskGeo = trackGeo(new THREE.CylinderGeometry(2.86, 2.86, 0.06, 16));
  const waterDisk = makeMesh(waterDiskGeo, materials.fountainWater, 'empress_courtyard_fountain_water', false);
  waterDisk.position.set(courtCenterX, 1.31, courtCenterZ);
  localGroup.add(waterDisk);

  const pedShaftGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.68, 1.75, 10));
  const pedShaft = makeMesh(pedShaftGeo, materials.gizriSandstone, 'empress_courtyard_fountain_pedestal');
  pedShaft.position.set(courtCenterX, 2.02, courtCenterZ);
  localGroup.add(pedShaft);

  const upperBowlGeo = trackGeo(new THREE.CylinderGeometry(1.45, 0.55, 0.42, 12));
  const upperBowl = makeMesh(upperBowlGeo, materials.redSandstoneTrim, 'empress_courtyard_fountain_upper_bowl');
  upperBowl.position.set(courtCenterX, 2.95, courtCenterZ);
  localGroup.add(upperBowl);

  const finialSpireGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.22, 1.1, 8));
  const finialSpire = makeMesh(finialSpireGeo, materials.agedBrass, 'empress_courtyard_fountain_finial', false);
  finialSpire.position.set(courtCenterX, 3.65, courtCenterZ);
  localGroup.add(finialSpire);

  const planterPotGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.3, 0.42, 8));
  const planterBushGeo = trackGeo(new THREE.DodecahedronGeometry(0.48, 1));
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const px = courtCenterX + Math.cos(ang) * 4.05;
    const pz = courtCenterZ + Math.sin(ang) * 4.05;
    const pot = makeMesh(planterPotGeo, materials.redSandstoneTrim, `courtyard_urn_${i}`, false);
    pot.position.set(px, 0.98, pz);
    const bush = makeMesh(planterBushGeo, materials.neemLeafCanopy, `courtyard_urn_bush_${i}`, false);
    bush.position.set(px, 1.42, pz);
    localGroup.add(pot, bush);
  }

  // Carved stone & teak heritage benches framing the Empress courtyard promenade
  const cBenchSeatGeo = trackGeo(createBoxGeometryWorldUV(2.4, 0.1, 0.65, 0.4));
  const cBenchLegGeo = trackGeo(createBoxGeometryWorldUV(0.22, 0.46, 0.58, 0.32));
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
    bench.add(legL, legR, seat);
    localGroup.add(bench);
  }

  // 4. Vaulted Quadrangle Gallery Wings
  // IMPORTANT: Front wing is cleanly split around [-5.4 .. +5.4] so the Clock Tower Porte-Cochère is an open walk-through portal!
  const wingBaseY = 0.36;
  const eaveHeight = 9.8;
  const roofPeakHeight = 3.4;
  const wallThick = 1.05;
  const towerGapHalf = 5.4;

  interface WingSegmentSpec {
    name: string;
    cx: number;
    cz: number;
    length: number;
    depth: number;
    alongX: boolean;
    sealShortEnds: boolean;
  }

  const frontZMin = frontSign > 0 ? innerMaxZ : -outerHalfD;
  const frontZMax = frontSign > 0 ? outerHalfD : innerMinZ;
  const frontDepth = frontZMax - frontZMin;
  const frontCz = (frontZMin + frontZMax) * 0.5;
  const frontFlankLen = Math.max(8, outerHalfW - towerGapHalf);

  const rearZMin = frontSign > 0 ? -outerHalfD : innerMaxZ;
  const rearZMax = frontSign > 0 ? innerMinZ : outerHalfD;
  const rearDepth = rearZMax - rearZMin;
  const rearCz = (rearZMin + rearZMax) * 0.5;

  const wingSegments: WingSegmentSpec[] = [
    {
      name: 'shahrah_front_west',
      cx: -(towerGapHalf + frontFlankLen * 0.5),
      cz: frontCz,
      length: frontFlankLen,
      depth: frontDepth,
      alongX: true,
      sealShortEnds: true,
    },
    {
      name: 'shahrah_front_east',
      cx: towerGapHalf + frontFlankLen * 0.5,
      cz: frontCz,
      length: frontFlankLen,
      depth: frontDepth,
      alongX: true,
      sealShortEnds: true,
    },
    {
      name: 'north_rear',
      cx: 0,
      cz: rearCz,
      length: outerHalfW * 2,
      depth: rearDepth,
      alongX: true,
      sealShortEnds: true,
    },
    {
      name: 'west_wing',
      cx: (-outerHalfW + innerMinX) * 0.5,
      cz: (innerMinZ + innerMaxZ) * 0.5,
      length: innerMaxZ - innerMinZ,
      depth: innerMinX - -outerHalfW,
      alongX: false,
      sealShortEnds: false,
    },
    {
      name: 'east_wing',
      cx: (innerMaxX + outerHalfW) * 0.5,
      cz: (innerMinZ + innerMaxZ) * 0.5,
      length: innerMaxZ - innerMinZ,
      depth: outerHalfW - innerMaxX,
      alongX: false,
      sealShortEnds: false,
    },
  ];

  const assembleWing = (w: WingSegmentSpec) => {
    const wingGroup = new THREE.Group();
    wingGroup.name = `empress_wing_${w.name}`;
    wingGroup.position.set(w.cx, wingBaseY, w.cz);
    if (!w.alongX) {
      wingGroup.rotation.y = Math.PI / 2;
    }
    localGroup.add(wingGroup);

    const bayCount = Math.max(3, Math.round(w.length / 5.2));
    const arcadeSpan = w.length - 0.5;
    const outerWallGeo = trackGeo(
      createPointedArchArcadeWallGeometry(arcadeSpan, eaveHeight, wallThick, bayCount, {
        archWidthRatio: 0.6,
        archSpringY: 3.65,
        archApexY: 6.45,
        uvScale: 0.22,
      }),
    );

    const outerFace = makeMesh(outerWallGeo, materials.gizriSandstone, `${w.name}_outer_arcade`);
    outerFace.position.set(0, 0, w.depth * 0.5 - wallThick * 0.5);
    wingGroup.add(outerFace);

    const innerFace = makeMesh(outerWallGeo, materials.gizriSandstone, `${w.name}_inner_arcade`);
    innerFace.position.set(0, 0, -w.depth * 0.5 + wallThick * 0.5);
    wingGroup.add(innerFace);

    if (w.sealShortEnds) {
      const endWallGeo = trackGeo(
        createPointedArchArcadeWallGeometry(w.depth - wallThick * 0.4, eaveHeight, wallThick, 2, {
          archWidthRatio: 0.54,
          archSpringY: 3.65,
          archApexY: 6.35,
          uvScale: 0.22,
        }),
      );
      for (const side of [-1, 1]) {
        const endWall = makeMesh(endWallGeo, materials.gizriSandstone, `${w.name}_end_arcade_${side}`);
        endWall.rotation.y = Math.PI / 2;
        endWall.position.set(side * (w.length * 0.5 - wallThick * 0.5 - 0.12), 0, 0);
        wingGroup.add(endWall);
      }
    }

    // Deep recessed market gallery core (`> 2.6m` setback from outer colonnade!) with alternating stall shutters & shadowed alcoves
    const coreWidth = Math.max(3.6, w.length - 3.6);
    const coreDepth = Math.max(2.2, w.depth - 5.8);
    const verandaFloorGeo = trackGeo(createBoxGeometryWorldUV(w.length - 0.8, 0.16, w.depth - 0.8, 0.28));
    const verandaFloor = makeMesh(verandaFloorGeo, materials.courtyardFlagstone, `${w.name}_veranda_floor`, false);
    verandaFloor.position.set(0, 0.08, 0);
    wingGroup.add(verandaFloor);

    const stallCoreGeo = trackGeo(createBoxGeometryWorldUV(coreWidth, 5.4, coreDepth, 0.24));
    const stallCore = makeMesh(stallCoreGeo, materials.warmArcadeInterior, `${w.name}_gallery_stalls`, false);
    stallCore.position.set(0, 2.75, 0);
    wingGroup.add(stallCore);

    const bayStep = arcadeSpan / bayCount;
    const stallShutterGeo = trackGeo(createBoxGeometryWorldUV(Math.min(2.3, bayStep * 0.48), 3.6, coreDepth + 0.18, 0.35));
    const stallCounterGeo = trackGeo(createBoxGeometryWorldUV(Math.min(2.6, bayStep * 0.54), 0.95, coreDepth + 0.28, 0.28));
    const lanternRodGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 6));
    const lanternBulbGeo = trackGeo(new THREE.SphereGeometry(0.2, 8, 6));
    for (let b = 0; b < bayCount; b++) {
      const bx = -arcadeSpan * 0.5 + (b + 0.5) * bayStep;
      if (b % 2 === 0) {
        const shutter = makeMesh(stallShutterGeo, materials.gothicTimberLouver, `${w.name}_stall_shutter_${b}`, false);
        shutter.position.set(bx, 1.85, 0);
        wingGroup.add(shutter);
      } else {
        const counter = makeMesh(stallCounterGeo, materials.redSandstoneTrim, `${w.name}_stall_counter_${b}`, false);
        counter.position.set(bx, 0.55, 0);
        wingGroup.add(counter);

        // Hanging verandah brass market lantern visible through pointed arches
        for (const zSide of [-1, 1]) {
          const zLantern = zSide * Math.max(1.2, w.depth * 0.33);
          const rod = makeMesh(lanternRodGeo, materials.agedBrass, `${w.name}_lantern_rod_${zSide}_${b}`, false);
          rod.position.set(bx, 5.75, zLantern);
          const bulb = makeMesh(lanternBulbGeo, materials.marketLanternGlow, `${w.name}_lantern_bulb_${zSide}_${b}`, false);
          bulb.position.set(bx, 5.02, zLantern);
          wingGroup.add(rod, bulb);
        }
      }
    }

    const vaultCeilingGeo = trackGeo(createBoxGeometryWorldUV(w.length - 1.4, 0.9, w.depth - 1.8, 0.22));
    const vaultCeiling = makeMesh(vaultCeilingGeo, materials.warmArcadeInterior, `${w.name}_vault_ceiling`, false);
    vaultCeiling.position.set(0, 6.85, 0);
    wingGroup.add(vaultCeiling);

    // Polychrome red-sandstone pier bases, capitals, pointed arch keystone hood-moulds, and clerestory louvers
    const plinthBaseGeo = trackGeo(createBoxGeometryWorldUV(0.84, 0.9, 0.64, 0.24));
    const capitalGeo = trackGeo(createBoxGeometryWorldUV(0.88, 0.42, 0.66, 0.24));
    const pilasterGeo = trackGeo(createBoxGeometryWorldUV(0.56, eaveHeight - 0.5, 0.4, 0.24));

    for (let b = 0; b <= bayCount; b++) {
      const bx = -arcadeSpan * 0.5 + (b / bayCount) * arcadeSpan;
      for (const zSide of [1, -1]) {
        const zEdge = zSide * (w.depth * 0.5 + 0.08);
        const pilaster = makeMesh(pilasterGeo, materials.redSandstoneTrim, `${w.name}_pil_${zSide}_${b}`, false);
        pilaster.position.set(bx, (eaveHeight - 0.5) * 0.5, zEdge);
        const pBase = makeMesh(plinthBaseGeo, materials.darkGranitePlinth, `${w.name}_pbase_${zSide}_${b}`, false);
        pBase.position.set(bx, 0.45, zEdge);
        const cap = makeMesh(capitalGeo, materials.redSandstoneTrim, `${w.name}_pcap_${zSide}_${b}`, false);
        cap.position.set(bx, 3.65, zEdge);
        wingGroup.add(pilaster, pBase, cap);
      }
    }

    // Paired Venetian-Gothic upper clerestory louver openings + sandstone arch keystones
    const clerestoryRimGeo = trackGeo(createBoxGeometryWorldUV(Math.min(2.2, bayStep * 0.48), 1.65, 0.14, 0.25));
    const clerestorySlatsGeo = trackGeo(createBoxGeometryWorldUV(Math.min(1.85, bayStep * 0.4), 1.38, 0.16, 0.28));
    const keystoneGeo = trackGeo(createBoxGeometryWorldUV(0.46, 0.68, 0.24, 0.25));
    for (let b = 0; b < bayCount; b++) {
      const bx = -arcadeSpan * 0.5 + (b + 0.5) * bayStep;
      for (const zSide of [1, -1]) {
        const zFace = zSide * (w.depth * 0.5 + 0.02);
        const rim = makeMesh(clerestoryRimGeo, materials.redSandstoneTrim, `${w.name}_cler_rim_${zSide}_${b}`, false);
        rim.position.set(bx, 8.15, zFace);
        const slats = makeMesh(clerestorySlatsGeo, materials.gothicTimberLouver, `${w.name}_cler_slat_${zSide}_${b}`, false);
        slats.position.set(bx, 8.15, zFace + zSide * 0.04);
        const keystone = makeMesh(keystoneGeo, materials.redSandstoneTrim, `${w.name}_keystone_${zSide}_${b}`, false);
        keystone.position.set(bx, 6.52, zFace + zSide * 0.05);
        wingGroup.add(rim, slats, keystone);
      }
    }

    // Carved red sandstone belt stringcourse & eave cornice bands
    const stringCourseGeo = trackGeo(createBoxGeometryWorldUV(w.length + 0.14, 0.34, w.depth + 0.34, 0.26));
    const stringCourse = makeMesh(stringCourseGeo, materials.redSandstoneTrim, `${w.name}_stringcourse`, false);
    stringCourse.position.set(0, 6.95, 0);
    wingGroup.add(stringCourse);

    const corniceGeo = trackGeo(createBoxGeometryWorldUV(w.length + 0.2, 0.55, w.depth + 0.6, 0.26));
    const cornice = makeMesh(corniceGeo, materials.redSandstoneTrim, `${w.name}_cornice`);
    cornice.position.set(0, eaveHeight - 0.25, 0);
    wingGroup.add(cornice);

    // Victorian pierced rooftop battlements (continuous base parapet + stone merlon teeth)
    const parapetGeo = trackGeo(createBoxGeometryWorldUV(w.length, 0.62, 0.44, 0.22));
    const parapetOuter = makeMesh(parapetGeo, materials.gizriSandstone, `${w.name}_parapet_outer`, false);
    parapetOuter.position.set(0, eaveHeight + 0.31, w.depth * 0.5 - 0.22);
    const parapetInner = makeMesh(parapetGeo, materials.gizriSandstone, `${w.name}_parapet_inner`, false);
    parapetInner.position.set(0, eaveHeight + 0.31, -w.depth * 0.5 + 0.22);
    wingGroup.add(parapetOuter, parapetInner);

    const merlonCount = Math.max(4, Math.floor(w.length / 2.2));
    const merlonGeo = trackGeo(createBoxGeometryWorldUV(0.85, 0.55, 0.46, 0.25));
    for (let m = 0; m < merlonCount; m++) {
      const mx = -w.length * 0.46 + (m / Math.max(1, merlonCount - 1)) * (w.length * 0.92);
      const mOut = makeMesh(merlonGeo, materials.redSandstoneTrim, `${w.name}_merlon_out_${m}`, false);
      mOut.position.set(mx, eaveHeight + 0.88, w.depth * 0.5 - 0.22);
      const mIn = makeMesh(merlonGeo, materials.redSandstoneTrim, `${w.name}_merlon_in_${m}`, false);
      mIn.position.set(mx, eaveHeight + 0.88, -w.depth * 0.5 + 0.22);
      wingGroup.add(mOut, mIn);
    }

    // Pitched ribbed wing roof + sealed masonry gable triangles
    const roofLen = Math.max(4, w.length - 1.2);
    const roofGeo = trackGeo(createPitchedWingRoofGeometry(roofLen, w.depth - 1.2, roofPeakHeight));
    const roofMesh = makeMesh(roofGeo, materials.heritageRoofTile, `${w.name}_roof`);
    roofMesh.position.set(0, eaveHeight, 0);
    wingGroup.add(roofMesh);

    const ridgeGeo = trackGeo(createBoxGeometryWorldUV(roofLen, 0.28, 0.34, 0.26));
    const ridge = makeMesh(ridgeGeo, materials.redSandstoneTrim, `${w.name}_ridge`, false);
    ridge.position.set(0, eaveHeight + roofPeakHeight + 0.08, 0);
    wingGroup.add(ridge);

    const gableTriGeo = trackGeo(createPedimentGableGeometry(w.depth - 1.2, roofPeakHeight, 0.55));
    for (const endSide of [-1, 1]) {
      const gEnd = makeMesh(gableTriGeo, materials.gizriSandstone, `${w.name}_roof_gable_${endSide}`, false);
      gEnd.rotation.y = Math.PI / 2;
      gEnd.position.set(endSide * (roofLen * 0.5 - 0.25), eaveHeight, 0);
      wingGroup.add(gEnd);
    }
  };

  for (const seg of wingSegments) {
    assembleWing(seg);
  }

  // 5. Four Corner Turret Pavilions anchoring the quadrangle corners
  const cornerPositions: Array<[number, number, string]> = [
    [-outerHalfW + 1.8, outerHalfD - 1.8, 'nw'],
    [outerHalfW - 1.8, outerHalfD - 1.8, 'ne'],
    [outerHalfW - 1.8, -outerHalfD + 1.8, 'se'],
    [-outerHalfW + 1.8, -outerHalfD + 1.8, 'sw'],
  ];
  const turretBaseGeo = trackGeo(createBoxGeometryWorldUV(6.2, 13.4, 6.2, 0.22));
  const turretPlinthGeo = trackGeo(createBoxGeometryWorldUV(6.6, 1.4, 6.6, 0.22));
  const turretTrimGeo = trackGeo(createBoxGeometryWorldUV(6.7, 0.6, 6.7, 0.25));
  const turretLouverGeo = trackGeo(createBoxGeometryWorldUV(1.25, 3.8, 6.32, 0.28));
  const turretRoofGeo = trackGeo(new THREE.ConeGeometry(4.5, 4.6, 4));
  turretRoofGeo.rotateY(Math.PI / 4);
  const turretFinialGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.14, 1.55, 8));

  for (const [tx, tz, label] of cornerPositions) {
    const turret = new THREE.Group();
    turret.name = `empress_corner_turret_${label}`;
    turret.position.set(tx, wingBaseY, tz);

    const tPlinth = makeMesh(turretPlinthGeo, materials.darkGranitePlinth, `turret_plinth_${label}`, false);
    tPlinth.position.y = 0.7;
    const body = makeMesh(turretBaseGeo, materials.gizriSandstone, `turret_body_${label}`);
    body.position.y = 6.7;
    const midCollar = makeMesh(turretTrimGeo, materials.redSandstoneTrim, `turret_mid_${label}`, false);
    midCollar.position.y = 7.1;
    const collar = makeMesh(turretTrimGeo, materials.redSandstoneTrim, `turret_collar_${label}`);
    collar.position.y = 13.3;
    const louverX = makeMesh(turretLouverGeo, materials.gothicTimberLouver, `turret_louver_x_${label}`, false);
    louverX.position.y = 11.1;
    const louverZ = makeMesh(turretLouverGeo, materials.gothicTimberLouver, `turret_louver_z_${label}`, false);
    louverZ.rotation.y = Math.PI / 2;
    louverZ.position.y = 11.1;
    const roof = makeMesh(turretRoofGeo, materials.heritageRoofTile, `turret_roof_${label}`);
    roof.position.y = 15.8;
    const finial = makeMesh(turretFinialGeo, materials.agedBrass, `turret_finial_${label}`, false);
    finial.position.y = 18.7;

    turret.add(tPlinth, body, midCollar, collar, louverX, louverZ, roof, finial);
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

  // 7. THE 43.2-METER EMPRESS MARKET CLOCK TOWER (Unobstructed Walk-Through Porte-Cochère)
  const towerZ = frontSign * (outerHalfD - 3.6);
  const tower = new THREE.Group();
  tower.name = 'empress_market_43m_clock_tower';
  tower.position.set(0, 0.36, towerZ);
  if (frontSign < 0) {
    tower.rotation.y = Math.PI;
  }
  localGroup.add(tower);

  // Stage 1: Walk-Through Porte-Cochère Entrance Pavilion (0..12.4m)
  const porchW = 11.0;
  const porchH = 12.4;
  const porchDepth = 11.2;
  const porchArchWallGeo = trackGeo(
    createPointedArchArcadeWallGeometry(porchW, porchH, 1.45, 1, {
      archWidthRatio: 0.56,
      archSpringY: 4.8,
      archApexY: 9.1,
      uvScale: 0.22,
    }),
  );
  const porchFront = makeMesh(porchArchWallGeo, materials.gizriSandstone, 'clock_tower_portico_front');
  porchFront.position.set(0, 0, porchDepth * 0.5 - 0.72);
  tower.add(porchFront);

  const porchBack = makeMesh(porchArchWallGeo, materials.gizriSandstone, 'clock_tower_portico_back');
  porchBack.position.set(0, 0, -porchDepth * 0.5 + 0.72);
  tower.add(porchBack);

  const porchSideWallGeo = trackGeo(
    createPointedArchArcadeWallGeometry(porchDepth - 1.44, porchH, 1.4, 1, {
      archWidthRatio: 0.54,
      archSpringY: 4.5,
      archApexY: 8.5,
      uvScale: 0.22,
    }),
  );
  const porchLeft = makeMesh(porchSideWallGeo, materials.gizriSandstone, 'clock_tower_portico_left');
  porchLeft.rotation.y = Math.PI / 2;
  porchLeft.position.set(-porchW * 0.5 + 0.7, 0, 0);
  tower.add(porchLeft);

  const porchRight = makeMesh(porchSideWallGeo, materials.gizriSandstone, 'clock_tower_portico_right');
  porchRight.rotation.y = Math.PI / 2;
  porchRight.position.set(porchW * 0.5 - 0.7, 0, 0);
  tower.add(porchRight);

  // Open Porte-Cochère flagstone drive-through floor + overhead stone ceiling slab (`y = 10.6m`)
  const porchFloorGeo = trackGeo(createBoxGeometryWorldUV(porchW - 0.4, 0.16, porchDepth + 1.2, 0.26));
  const porchFloor = makeMesh(porchFloorGeo, materials.courtyardFlagstone, 'clock_tower_walkthrough_floor', false);
  porchFloor.position.set(0, 0.06, 0);
  tower.add(porchFloor);

  const porchVaultGeo = trackGeo(createBoxGeometryWorldUV(porchW - 1.4, 0.8, porchDepth - 1.4, 0.24));
  const porchVault = makeMesh(porchVaultGeo, materials.archInteriorShadow, 'clock_tower_portico_vault', false);
  porchVault.position.y = 10.6;
  tower.add(porchVault);

  // Carved sandstone transverse vault ribs & central boss inside the Porte-Cochère ceiling
  const ribDiagLen = Math.hypot(porchW - 2.6, porchDepth - 2.6);
  const vaultRibGeo = trackGeo(createBoxGeometryWorldUV(ribDiagLen, 0.36, 0.38, 0.24));
  for (const ang of [Math.PI / 4, -Math.PI / 4]) {
    const vRib = makeMesh(vaultRibGeo, materials.gizriSandstone, `portico_vault_rib_${ang > 0 ? 'a' : 'b'}`, false);
    vRib.position.y = 10.12;
    vRib.rotation.y = ang;
    tower.add(vRib);
  }
  const lanternChainGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 6));
  const lanternGlobeGeo = trackGeo(new THREE.SphereGeometry(0.32, 10, 8));
  const vaultLantern = new THREE.Group();
  vaultLantern.name = 'clock_tower_portico_lantern';
  vaultLantern.position.set(0, 9.35, 0);
  const lChain = makeMesh(lanternChainGeo, materials.agedBrass, 'portico_lantern_chain', false);
  lChain.position.y = 0.45;
  const lGlobe = makeMesh(lanternGlobeGeo, materials.clockDialFace, 'portico_lantern_globe', false);
  lGlobe.position.y = -0.25;
  vaultLantern.add(lChain, lGlobe);
  tower.add(vaultLantern);

  // Carved red sandstone hood-moulding keystones over Porte-Cochère front & back main arches
  const porchKeystoneGeo = trackGeo(createBoxGeometryWorldUV(0.85, 1.15, 0.35, 0.25));
  for (const zSide of [-1, 1]) {
    const pk = makeMesh(porchKeystoneGeo, materials.redSandstoneTrim, `portico_keystone_${zSide}`, false);
    pk.position.set(0, 9.2, zSide * (porchDepth * 0.5 + 0.06));
    tower.add(pk);
  }

  // Battered red-sandstone corner buttresses around the Porte-Cochère
  const buttressGeo = trackGeo(createBoxGeometryWorldUV(1.55, porchH + 0.2, 1.55, 0.24));
  for (const [bx, bz] of [
    [-porchW * 0.5 + 0.45, porchDepth * 0.5 - 0.45],
    [porchW * 0.5 - 0.45, porchDepth * 0.5 - 0.45],
    [-porchW * 0.5 + 0.45, -porchDepth * 0.5 + 0.45],
    [porchW * 0.5 - 0.45, -porchDepth * 0.5 + 0.45],
  ]) {
    const buttress = makeMesh(buttressGeo, materials.redSandstoneTrim, 'tower_portico_buttress');
    buttress.position.set(bx, porchH * 0.5, bz);
    tower.add(buttress);
  }

  const porchCorniceGeo = trackGeo(createBoxGeometryWorldUV(porchW + 1.1, 0.82, porchDepth + 1.1, 0.25));
  const porchCornice = makeMesh(porchCorniceGeo, materials.redSandstoneTrim, 'clock_tower_portico_cornice');
  porchCornice.position.y = porchH;
  tower.add(porchCornice);

  // Stage 2: Main Sandstone Tower Shaft with Lancet Louvers (12.4m .. 22.8m)
  const shaftW = 7.4;
  const shaftH = 10.4;
  const shaftGeo = trackGeo(createBoxGeometryWorldUV(shaftW, shaftH, shaftW, 0.22));
  const shaft = makeMesh(shaftGeo, materials.gizriSandstone, 'clock_tower_shaft');
  shaft.position.y = porchH + shaftH * 0.5;
  tower.add(shaft);

  const quoinGeo = trackGeo(createBoxGeometryWorldUV(0.98, shaftH + 0.2, 0.98, 0.25));
  for (const [qx, qz] of [
    [-shaftW * 0.5 + 0.22, -shaftW * 0.5 + 0.22],
    [shaftW * 0.5 - 0.22, -shaftW * 0.5 + 0.22],
    [shaftW * 0.5 - 0.22, shaftW * 0.5 - 0.22],
    [-shaftW * 0.5 + 0.22, shaftW * 0.5 - 0.22],
  ]) {
    const quoin = makeMesh(quoinGeo, materials.redSandstoneTrim, 'tower_shaft_quoin', false);
    quoin.position.set(qx, porchH + shaftH * 0.5, qz);
    tower.add(quoin);
  }

  const lancetGeo = trackGeo(createBoxGeometryWorldUV(1.15, 5.6, 0.22, 0.28));
  const lancetRimGeo = trackGeo(createBoxGeometryWorldUV(1.5, 5.95, 0.18, 0.25));
  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const sideGroup = new THREE.Group();
    sideGroup.rotation.y = (sideIdx * Math.PI) / 2;
    for (const lx of [-1.28, 1.28]) {
      const rim = makeMesh(lancetRimGeo, materials.redSandstoneTrim, `tower_lancet_rim_${sideIdx}`, false);
      rim.position.set(lx, porchH + shaftH * 0.52, shaftW * 0.5 + 0.04);
      const louver = makeMesh(lancetGeo, materials.gothicTimberLouver, `tower_lancet_${sideIdx}`, false);
      louver.position.set(lx, porchH + shaftH * 0.52, shaftW * 0.5 + 0.1);
      sideGroup.add(rim, louver);
    }
    tower.add(sideGroup);
  }

  // Corbelled Viewing Balcony + Pierced Stone Balustrade Railing (y = 22.8m)
  const balconyGeo = trackGeo(createBoxGeometryWorldUV(8.8, 0.72, 8.8, 0.25));
  const balcony = makeMesh(balconyGeo, materials.redSandstoneTrim, 'clock_tower_balcony');
  balcony.position.y = 22.9;
  tower.add(balcony);

  const railBarGeo = trackGeo(createBoxGeometryWorldUV(8.6, 0.75, 0.28, 0.24));
  for (let s = 0; s < 4; s++) {
    const railGroup = new THREE.Group();
    railGroup.rotation.y = (s * Math.PI) / 2;
    const rail = makeMesh(railBarGeo, materials.gizriSandstone, `balcony_rail_${s}`, false);
    rail.position.set(0, 23.62, 4.22);
    railGroup.add(rail);
    tower.add(railGroup);
  }

  // Stage 3: Four-Faced Clock Chamber (23.2m .. 30.0m)
  const clockChamberW = 6.7;
  const clockChamberH = 6.8;
  const clockChamberGeo = trackGeo(createBoxGeometryWorldUV(clockChamberW, clockChamberH, clockChamberW, 0.22));
  const clockChamber = makeMesh(clockChamberGeo, materials.gizriSandstone, 'clock_tower_clock_chamber');
  clockChamber.position.y = 23.2 + clockChamberH * 0.5;
  tower.add(clockChamber);

  const clockFaceGeo = trackGeo(new THREE.CircleGeometry(1.78, 28));
  const bezelGeo = trackGeo(new THREE.TorusGeometry(1.84, 0.13, 8, 28));
  const clockGableGeo = trackGeo(createPedimentGableGeometry(4.6, 2.35, 0.65));
  const hourHandGeo = trackGeo(new THREE.BoxGeometry(0.13, 0.98, 0.05));
  hourHandGeo.translate(0, 0.44, 0);
  const minHandGeo = trackGeo(new THREE.BoxGeometry(0.09, 1.38, 0.05));
  minHandGeo.translate(0, 0.64, 0);

  const clockCenterY = 26.6;
  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const faceGroup = new THREE.Group();
    faceGroup.rotation.y = (sideIdx * Math.PI) / 2;

    const dialZ = clockChamberW * 0.5 + 0.08;
    const dial = makeMesh(clockFaceGeo, materials.clockDialFace, `empress_clock_dial_${sideIdx}`, false);
    dial.position.set(0, clockCenterY, dialZ);

    const bezel = makeMesh(bezelGeo, materials.agedBrass, `empress_clock_bezel_${sideIdx}`, false);
    bezel.position.set(0, clockCenterY, dialZ + 0.04);

    const gable = makeMesh(clockGableGeo, materials.redSandstoneTrim, `empress_clock_gable_${sideIdx}`, false);
    gable.position.set(0, clockCenterY + 1.95, dialZ - 0.18);

    const hourPivot = new THREE.Group();
    hourPivot.position.set(0, clockCenterY, dialZ + 0.07);
    hourPivot.add(makeMesh(hourHandGeo, materials.gothicTimberLouver, `clock_hour_${sideIdx}`, false));

    const minutePivot = new THREE.Group();
    minutePivot.position.set(0, clockCenterY, dialZ + 0.1);
    minutePivot.add(makeMesh(minHandGeo, materials.gothicTimberLouver, `clock_min_${sideIdx}`, false));

    clockHands.push({ hourPivot, minutePivot });
    faceGroup.add(dial, bezel, gable, hourPivot, minutePivot);
    tower.add(faceGroup);
  }

  // Clock chamber upper cornice & 4 corner pinnacle spirelets (y = 30.0m .. 34.4m)
  const clockCorniceGeo = trackGeo(createBoxGeometryWorldUV(7.4, 0.65, 7.4, 0.25));
  const clockCornice = makeMesh(clockCorniceGeo, materials.redSandstoneTrim, 'clock_tower_upper_cornice');
  clockCornice.position.y = 30.1;
  tower.add(clockCornice);

  const pinnacleBaseGeo = trackGeo(createBoxGeometryWorldUV(1.15, 2.5, 1.15, 0.24));
  const pinnacleSpireGeo = trackGeo(new THREE.ConeGeometry(0.85, 2.4, 4));
  pinnacleSpireGeo.rotateY(Math.PI / 4);
  for (const [px, pz] of [
    [-2.95, -2.95],
    [2.95, -2.95],
    [2.95, 2.95],
    [-2.95, 2.95],
  ]) {
    const pBase = makeMesh(pinnacleBaseGeo, materials.gizriSandstone, 'tower_pinnacle_base', false);
    pBase.position.set(px, 31.55, pz);
    const pSpire = makeMesh(pinnacleSpireGeo, materials.redSandstoneTrim, 'tower_pinnacle_spire', false);
    pSpire.position.set(px, 33.95, pz);
    tower.add(pBase, pSpire);
  }

  // Stage 4: Open 8-Column Octagonal Belfry Lantern (30.1m .. 35.8m)
  const belfryCoreGeo = trackGeo(new THREE.CylinderGeometry(1.45, 1.55, 5.2, 8));
  const belfryCore = makeMesh(belfryCoreGeo, materials.archInteriorShadow, 'clock_tower_belfry_shadow', false);
  belfryCore.position.y = 33.0;
  tower.add(belfryCore);

  const belfryColGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 5.2, 8));
  for (let c = 0; c < 8; c++) {
    const ang = (c / 8) * Math.PI * 2 + Math.PI / 8;
    const col = makeMesh(belfryColGeo, materials.gizriSandstone, `clock_tower_belfry_col_${c}`, castShadows);
    col.position.set(Math.cos(ang) * 2.45, 33.0, Math.sin(ang) * 2.45);
    tower.add(col);
  }

  const belfryCollarGeo = trackGeo(new THREE.CylinderGeometry(2.98, 2.75, 0.65, 8));
  const belfryCollar = makeMesh(belfryCollarGeo, materials.redSandstoneTrim, 'clock_tower_belfry_collar');
  belfryCollar.position.y = 35.8;
  tower.add(belfryCollar);

  // Stage 5: Steep Octagonal Spire & Aged Brass Finial reaching 43.2 m!
  const spireGeo = trackGeo(new THREE.ConeGeometry(2.75, 5.9, 8));
  const spire = makeMesh(spireGeo, materials.heritageRoofTile, 'clock_tower_octagonal_spire');
  spire.position.y = 39.0;
  tower.add(spire);

  const finialMastGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.12, 1.5, 8));
  const finialMast = makeMesh(finialMastGeo, materials.agedBrass, 'clock_tower_brass_finial', false);
  finialMast.position.y = 42.4;
  tower.add(finialMast);

  const finialOrbGeo = trackGeo(new THREE.SphereGeometry(0.26, 12, 10));
  const finialOrb = makeMesh(finialOrbGeo, materials.agedBrass, 'clock_tower_brass_orb', false);
  finialOrb.position.y = 43.15;
  tower.add(finialOrb);

  // World-space architectural floodlight anchors computed directly from Empress Market's oriented frame
  const toWorld = (lx: number, ly: number, lz: number): { x: number; y: number; z: number } => {
    const v = new THREE.Vector3(lx, ly, lz).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      frame.yawRadians,
    );
    return { x: frame.centerX + v.x, y: v.y, z: frame.centerZ + v.z };
  };
  const frontOutZ = towerZ + frontSign * 11.5;
  const worldNightLightAnchors: NightLightAnchor[] = [
    // 1. Porte-cochere drive-through archway & hanging lantern glow
    { ...toWorld(0, 7.6, towerZ + frontSign * 1.5), colorHex: 0xffd088, maxIntensity: 52, distance: 38 },
    // 2. Clock tower south chamber & upper dial warm amber architectural wash
    { ...toWorld(0, 26.8, towerZ + frontSign * 7.8), colorHex: 0xffd28e, maxIntensity: 58, distance: 48 },
    // 3. West & East symmetrical arcade facade grazers facing Shahrah-e-Liaquat
    { ...toWorld(-22, 5.8, frontOutZ), colorHex: 0xffc272, maxIntensity: 48, distance: 44 },
    { ...toWorld(22, 5.8, frontOutZ), colorHex: 0xffc272, maxIntensity: 48, distance: 44 },
    // 4. Porte-cochere steps foreground wash & inner courtyard central fountain
    { ...toWorld(0, 5.2, frontOutZ + frontSign * 3.0), colorHex: 0xffc97e, maxIntensity: 44, distance: 40 },
    { ...toWorld(0, 5.4, 0), colorHex: 0xffcb82, maxIntensity: 50, distance: 46 },
  ];

  return {
    group: root,
    frame,
    geometries,
    clockHands,
    worldNightLightAnchors,
  };
}
