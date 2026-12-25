import * as THREE from 'three';
import type { BellId } from '../../audio/CathedralBellsAudio';
import type { HeritageMaterials } from './HeritageMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export interface StPatricksBellRig {
  id: BellId;
  label: string;
  bellGroup: THREE.Group;
  yokePivot: THREE.Group;
  clapperPivot: THREE.Group;
  ropeId: string;
  ropeLabel: string;
  ropeGroup: THREE.Group;
  ropeMesh: THREE.Mesh;
  ropeWorldAnchor: { x: number; y: number; z: number };
  bellWorldAnchor: { x: number; y: number; z: number };
  triggerStrike: () => void;
  getSwingAngleRad: () => number;
  isSwinging: () => boolean;
  update: (dt: number) => void;
}

export interface StPatricksSpireStairRig {
  id: string;
  label: string;
  stairGroup: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  overlookWorldPos: { x: number; y: number; z: number };
  overlookLookAtWorldPos: { x: number; y: number; z: number };
  groundReturnWorldPos: { x: number; y: number; z: number };
  footTrigger?: {
    id: string;
    label: string;
    group: THREE.Group;
    worldAnchor: { x: number; y: number; z: number };
  };
  loftTrigger?: {
    id: string;
    label: string;
    group: THREE.Group;
    worldAnchor: { x: number; y: number; z: number };
  };
}

export interface StPatricksBelfryInteractiveRig {
  northBell: StPatricksBellRig;
  southBell: StPatricksBellRig;
  spireStair: StPatricksSpireStairRig;
  ringBothBells: () => void;
  update: (dt: number) => void;
}

/**
 * Builds St. Patrick's Cathedral Stage 9 Belfry & Spire Overlook systems:
 * - Twin cast-bronze tower bells (`St. Patrick 1881` North & `Ave Maria 1894` South)
 *   suspended in carved wrought-iron belfry brackets inside the upper West Tower crowns (`y = 21.95 m`)
 * - Two hanging braided hemp bell-pull ropes in the South-West Narthex ringer bay (`lx = 3.55 & 4.45, lz = 2.55`)
 * - South-West Narthex carved dark-teak spiral belfry stair turret (`lx = 1.82, lz = +2.98`)
 *   leading up to the 22.7 m South Spire Gallery Overlook facing Christ the King Monument & Saddar
 */
export function buildStPatricksBelfryAndBells(params: {
  heritageMats: HeritageMaterials;
  floorTopY: number;
  towerW: number;
  towerCenterZ: number;
  toWorld: (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };
  castShadows: boolean;
}): {
  group: THREE.Group;
  rig: StPatricksBelfryInteractiveRig;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const { heritageMats, floorTopY, towerW, towerCenterZ, toWorld, castShadows } = params;

  const group = new THREE.Group();
  group.name = 'st_patricks_belfry_and_bells';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Cast aged-bronze bell material + braided hemp bell-rope material
  const bellBronzeMat = new THREE.MeshStandardMaterial({
    color: '#9c7840',
    emissive: new THREE.Color('#2a1d0b'),
    emissiveIntensity: 0.12,
    roughness: 0.34,
    metalness: 0.84,
  });
  const hempRopeMat = new THREE.MeshStandardMaterial({
    color: '#c8b082',
    roughness: 0.9,
    metalness: 0.02,
  });
  const crimsonSallyMat = new THREE.MeshStandardMaterial({
    color: '#8e2420',
    roughness: 0.85,
    metalness: 0.04,
  });
  materials.push(bellBronzeMat, hempRopeMat, crimsonSallyMat);

  // Flared Lathe profile for authentic church bells
  const bellProfile = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.18, 0.02),
    new THREE.Vector2(0.24, 0.14),
    new THREE.Vector2(0.27, 0.34),
    new THREE.Vector2(0.32, 0.52),
    new THREE.Vector2(0.42, 0.64),
    new THREE.Vector2(0.38, 0.66),
    new THREE.Vector2(0.24, 0.12),
    new THREE.Vector2(0.02, 0.04),
  ];
  const bellProfileFlipped = bellProfile.map((v) => new THREE.Vector2(v.x, -v.y));
  const bellBodyGeo = trackGeo(new THREE.LatheGeometry(bellProfileFlipped, 18));
  const clapperShaftGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.028, 0.56, 8));
  const clapperBallGeo = trackGeo(new THREE.SphereGeometry(0.072, 10, 8));
  const ropeCylinderGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 4.4, 8));
  const sallyCylinderGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.68, 10));
  const grommetGeo = trackGeo(new THREE.TorusGeometry(0.07, 0.018, 6, 12));
  grommetGeo.rotateX(Math.PI * 0.5);

  const tx = towerW * 0.5;
  const bellCrownY = 22.05;

  const buildSingleBellSystem = (spec: {
    id: BellId;
    label: string;
    sideSign: -1 | 1; // -1 = North tower, +1 = South tower
    ropeId: string;
    ropeLabel: string;
    ropeLx: number;
    ropeLz: number;
  }): StPatricksBellRig => {
    // Cantilevered wrought-iron & timber belfry bracket projecting cleanly inward from each tower crown
    const innerFaceZ = spec.sideSign * (towerCenterZ - 1.22);
    const bellZ = spec.sideSign * (towerCenterZ - 1.56);

    const bellGroup = new THREE.Group();
    bellGroup.name = `stpat_bell_${spec.id}`;
    bellGroup.position.set(tx, bellCrownY, bellZ);
    group.add(bellGroup);

    // Bracket arm tying back into the tower crown masonry
    const armOffsetZ = spec.sideSign * 0.24;
    const armBar = new THREE.Mesh(
      trackGeo(createBoxGeometryWorldUV(0.18, 0.14, 0.72, 0.35)),
      heritageMats.wroughtIron,
    );
    armBar.position.set(0, 0.18, armOffsetZ);
    const braceBar = new THREE.Mesh(
      trackGeo(createBoxGeometryWorldUV(0.14, 0.12, 0.78, 0.35)),
      heritageMats.wroughtIron,
    );
    braceBar.position.set(0, -0.14, armOffsetZ + spec.sideSign * 0.04);
    braceBar.rotation.x = spec.sideSign * -0.58;

    // Swinging oak headstock + cast bronze bell
    const yokePivot = new THREE.Group();
    yokePivot.position.set(0, 0.12, 0);
    const headstock = new THREE.Mesh(
      trackGeo(createBoxGeometryWorldUV(0.76, 0.16, 0.2, 0.32)),
      heritageMats.cathedralDarkTeak,
    );
    const bellBody = new THREE.Mesh(bellBodyGeo, bellBronzeMat);
    bellBody.castShadow = castShadows;
    bellBody.position.y = -0.06;

    // Hanging bronze clapper inside bell mouth
    const clapperPivot = new THREE.Group();
    clapperPivot.position.set(0, -0.14, 0);
    const clapperShaft = new THREE.Mesh(clapperShaftGeo, heritageMats.wroughtIron);
    clapperShaft.position.y = -0.26;
    const clapperBall = new THREE.Mesh(clapperBallGeo, bellBronzeMat);
    clapperBall.position.y = -0.54;
    clapperPivot.add(clapperShaft, clapperBall);

    yokePivot.add(headstock, bellBody, clapperPivot);
    bellGroup.add(armBar, braceBar, yokePivot);

    // Reference anchor at crown bracket
    void innerFaceZ;

    // Hanging braided hemp rope + crimson woollen "sally" grip in Narthex ringer's bay (`lx = 3.55 / 4.45, lz = 2.55`)
    const ropeGroup = new THREE.Group();
    ropeGroup.name = spec.ropeId;
    const ropeTopY = 5.02;
    const ropeRestCenterY = floorTopY + 2.8;
    ropeGroup.position.set(spec.ropeLx, 0, spec.ropeLz);
    group.add(ropeGroup);

    const grommet = new THREE.Mesh(grommetGeo, heritageMats.agedBrass);
    grommet.position.y = ropeTopY - 0.02;
    ropeGroup.add(grommet);

    const ropeMesh = new THREE.Mesh(ropeCylinderGeo, hempRopeMat);
    ropeMesh.position.y = ropeRestCenterY;
    const sallyMesh = new THREE.Mesh(sallyCylinderGeo, crimsonSallyMat);
    sallyMesh.position.y = -1.35; // around 1.45m above nave floor for hand-pull
    ropeMesh.add(sallyMesh);
    ropeGroup.add(ropeMesh);

    // Braced brass ring plaque beside rope ceiling drop
    const tagPlate = new THREE.Mesh(
      trackGeo(createBoxGeometryWorldUV(0.28, 0.14, 0.04, 0.3)),
      heritageMats.agedBrass,
    );
    tagPlate.position.set(0, floorTopY + 2.15, 0.25);
    ropeGroup.add(tagPlate);

    // Damped pendulum motion state
    let swingAmplitude = 0;
    let swingPhase = 0;
    let ropePullOffset = 0;

    const triggerStrike = () => {
      swingAmplitude = 0.56;
      swingPhase = 0;
      ropePullOffset = -0.32;
    };

    const update = (dt: number) => {
      if (swingAmplitude > 0.004) {
        swingPhase += dt * 4.4;
        swingAmplitude *= Math.exp(-dt * 0.58);
        const angle = Math.sin(swingPhase) * swingAmplitude;
        yokePivot.rotation.z = angle;
        clapperPivot.rotation.z = Math.sin(swingPhase - 0.45) * swingAmplitude * 0.55;
      } else {
        swingAmplitude = 0;
        yokePivot.rotation.z = 0;
        clapperPivot.rotation.z = 0;
      }

      if (Math.abs(ropePullOffset) > 0.002) {
        ropePullOffset *= Math.exp(-dt * 7.5);
      } else {
        ropePullOffset = 0;
      }
      ropeMesh.position.y = ropeRestCenterY + ropePullOffset;
    };

    return {
      id: spec.id,
      label: spec.label,
      bellGroup,
      yokePivot,
      clapperPivot,
      ropeId: spec.ropeId,
      ropeLabel: spec.ropeLabel,
      ropeGroup,
      ropeMesh,
      ropeWorldAnchor: toWorld(spec.ropeLx, floorTopY + 1.35, spec.ropeLz),
      bellWorldAnchor: toWorld(tx, bellCrownY, bellZ),
      triggerStrike,
      getSwingAngleRad: () => yokePivot.rotation.z,
      isSwinging: () => swingAmplitude > 0.01,
      update,
    };
  };

  const northBell = buildSingleBellSystem({
    id: 'north_bourdon',
    label: 'North Tower Bourdon Bell (1881)',
    sideSign: -1,
    ropeId: 'stpat_bell_rope_north',
    ropeLabel: 'North Tower Bourdon Rope',
    ropeLx: 3.55,
    ropeLz: 2.55,
  });

  const southBell = buildSingleBellSystem({
    id: 'south_angelus',
    label: 'South Tower Angelus Bell (1894)',
    sideSign: 1,
    ropeId: 'stpat_bell_rope_south',
    ropeLabel: 'South Tower Angelus Rope',
    ropeLx: 4.45,
    ropeLz: 2.55,
  });

  // --- South-West Narthex Carved Teak Spire Stair Turret (`lx = 1.82, lz = +2.98`) ---
  const stairGroup = new THREE.Group();
  stairGroup.name = 'stpat_int_spire_stair';
  const stairX = 1.82;
  const stairZ = 2.98;
  stairGroup.position.set(stairX, floorTopY, stairZ);
  group.add(stairGroup);

  const turretBack = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.96, 4.66, 0.08, 0.35)),
    heritageMats.cathedralDarkTeak,
  );
  turretBack.position.set(0, 2.33, 0.34);
  const turretWest = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.08, 4.66, 0.72, 0.35)),
    heritageMats.cathedralDarkTeak,
  );
  turretWest.position.set(-0.46, 2.33, 0);
  const turretEast = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.08, 4.66, 0.72, 0.35)),
    heritageMats.cathedralDarkTeak,
  );
  turretEast.position.set(0.46, 2.33, 0);
  const doorHeader = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.88, 2.45, 0.08, 0.35)),
    heritageMats.cathedralDarkTeak,
  );
  doorHeader.position.set(0, 3.44, -0.34);

  const stairSignMat = new THREE.MeshStandardMaterial({
    color: '#d8b464',
    emissive: new THREE.Color('#6b4d16'),
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.75,
  });
  materials.push(stairSignMat);
  const stairSign = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.52, 0.16, 0.03, 0.3)),
    stairSignMat,
  );
  stairSign.position.set(0, 2.38, -0.38);

  const treadGeo = trackGeo(createBoxGeometryWorldUV(0.8, 0.08, 0.28, 0.3));
  for (let s = 0; s < 10; s++) {
    const tread = new THREE.Mesh(treadGeo, heritageMats.cathedralDarkTeak);
    tread.position.set(-0.28 + (s % 2) * 0.18 + s * 0.025, 0.22 + s * 0.44, -0.16 + (s % 3) * 0.12);
    stairGroup.add(tread);
  }
  const railPost = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 2.15, 8)),
    heritageMats.agedBrass,
  );
  railPost.position.set(0.38, 1.08, -0.36);

  stairGroup.add(turretBack, turretWest, turretEast, doorHeader, stairSign, railPost);

  // South-Aisle Grand Staircase directional brass signpost (`lx = 12.82, lz = +4.78`)
  const belfryFootGroup = new THREE.Group();
  belfryFootGroup.name = 'stpat_int_spire_stair_foot';
  belfryFootGroup.position.set(12.82, floorTopY, 4.78);
  const bFootPost = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.14, 1.32, 0.14, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  bFootPost.position.y = 0.66;
  const bFootPlaque = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.06, 0.24, 0.64, 0.3)),
    stairSignMat,
  );
  bFootPlaque.position.set(0.08, 1.18, 0);
  const bFootCap = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.075, 8, 8)),
    stairSignMat,
  );
  bFootCap.position.y = 1.38;
  belfryFootGroup.add(bFootPost, bFootPlaque, bFootCap);
  group.add(belfryFootGroup);

  // Upper Organ Loft Belfry Tower Portal (`lx = 1.85, ly = 5.26, lz = +2.84`) with lit lantern & spiral entry
  const loftDoorGroup = new THREE.Group();
  loftDoorGroup.name = 'stpat_int_spire_stair_loft';
  loftDoorGroup.position.set(1.85, 5.26, 2.84);
  const loftJambL = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.12, 2.24, 0.14, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  loftJambL.position.set(-0.48, 1.12, 0);
  const loftJambR = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.12, 2.24, 0.14, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  loftJambR.position.set(0.48, 1.12, 0);
  const loftHeader = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(1.08, 0.26, 0.16, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  loftHeader.position.set(0, 2.24, 0);
  const loftPlaque = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.58, 0.18, 0.04, 0.3)),
    stairSignMat,
  );
  loftPlaque.position.set(0, 2.24, -0.09);
  const loftSconce = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.08, 8, 6)),
    stairSignMat,
  );
  loftSconce.position.set(0.48, 1.75, -0.14);
  loftDoorGroup.add(loftJambL, loftJambR, loftHeader, loftPlaque, loftSconce);
  group.add(loftDoorGroup);

  // Upper Stone Crown Skywalk Gallery (`lx = 1.95..3.95, ly = 21.22, lz = -3.45..+3.45`) clearing the 20.65m Nave ridge
  // connecting North & South Bell Crowns with open wrought-iron balustrades for panoramic viewing
  const overlookDeck = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(1.85, 0.16, 6.85, 0.24)),
    heritageMats.cathedralGoldenSandstone,
  );
  overlookDeck.position.set(2.92, 21.22, 0);
  const overlookWestRail = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.08, 0.96, 6.8, 0.26)),
    heritageMats.wroughtIron,
  );
  overlookWestRail.position.set(2.04, 21.74, 0);
  const overlookEastRail = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.08, 0.96, 6.8, 0.26)),
    heritageMats.wroughtIron,
  );
  overlookEastRail.position.set(3.8, 21.74, 0);
  const overlookWestCap = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.14, 0.1, 6.9, 0.24)),
    heritageMats.cathedralCarvedSandstone,
  );
  overlookWestCap.position.set(2.04, 22.24, 0);
  const overlookEastCap = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.14, 0.1, 6.9, 0.24)),
    heritageMats.cathedralCarvedSandstone,
  );
  overlookEastCap.position.set(3.8, 22.24, 0);
  group.add(overlookDeck, overlookWestRail, overlookEastRail, overlookWestCap, overlookEastCap);

  const spireStair: StPatricksSpireStairRig = {
    id: 'stpat_int_spire_stair',
    label: 'South Bell Tower & Spire Staircase',
    stairGroup,
    worldAnchor: toWorld(stairX + 0.05, floorTopY + 1.25, stairZ - 0.48),
    overlookWorldPos: toWorld(2.45, 23.55, 1.65),
    // Unobstructed high-crown panorama framing both swinging bronze bells, West facade, and Christ the King Monument
    overlookLookAtWorldPos: toWorld(-28.0, 12.6, 0.2),
    groundReturnWorldPos: toWorld(2.05, floorTopY + 0.05, 2.18),
    footTrigger: {
      id: 'stpat_int_spire_stair_foot',
      label: 'South Aisle Bell Tower & Organ Loft Stairs',
      group: belfryFootGroup,
      worldAnchor: toWorld(12.95, floorTopY + 1.15, 4.78),
    },
    loftTrigger: {
      id: 'stpat_int_spire_stair_loft',
      label: 'Upper Belfry Tower Spiral Staircase',
      group: loftDoorGroup,
      worldAnchor: toWorld(1.85, 5.26 + 1.2, 2.65),
    },
  };

  return {
    group,
    rig: {
      northBell,
      southBell,
      spireStair,
      ringBothBells: () => {
        northBell.triggerStrike();
        southBell.triggerStrike();
      },
      update: (dt: number) => {
        northBell.update(dt);
        southBell.update(dt);
      },
    },
    geometries,
    materials,
  };
}
