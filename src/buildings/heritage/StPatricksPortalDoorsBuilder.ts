import * as THREE from 'three';
import type { HeritageMaterials } from './HeritageMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';
import { ST_PATRICKS_DYNAMIC_COLLIDER_IDS } from './stPatricksColliders';

export interface StPatricksHingedDoorRig {
  id: string;
  label: string;
  colliderId?: string;
  defaultOpen: boolean;
  leaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
  worldAnchor: { x: number; y: number; z: number };
}

export interface StPatricksPorchLampSwitchRig {
  id: string;
  label: string;
  switchGroup: THREE.Group;
  lanternGroups: THREE.Group[];
  pointLights: THREE.PointLight[];
  glassMaterial: THREE.MeshStandardMaterial;
  worldAnchor: { x: number; y: number; z: number };
  defaultOn: boolean;
  setOn: (on: boolean) => void;
  isOn: () => boolean;
  update: (nightFactor: number) => void;
}

import type { StPatricksInteriorInteractiveRig } from './StPatricksInteriorPropsBuilder';
import type { StPatricksBelfryInteractiveRig } from './StPatricksBelfryBuilder';

export interface StPatricksPortalDoorsInteractiveRig {
  doors: StPatricksHingedDoorRig[];
  porchLampSwitch: StPatricksPorchLampSwitchRig;
  interior?: StPatricksInteriorInteractiveRig;
  belfry?: StPatricksBelfryInteractiveRig;
  update: (nightFactor: number, elapsedSeconds?: number, dt?: number) => void;
}

/**
 * Builds St. Patrick's Cathedral Stage 5 interactive exterior doors & porch lighting:
 * - Central West Gothic double-leaf oiled teak portal (`stpat_portal_west_main`, default open)
 * - North & South flanking West pointed portal doors (`stpat_portal_west_north/south`, default closed)
 * - 4 North & South side-aisle bay double-leaf teak doors (`stpat_portal_side_nw/ne/sw/se`)
 * - 6 ornate Gothic wrought-iron porch lanterns (4 West facade + 2 side aisle entries)
 * - 1 wall-mounted aged-brass heritage lantern switch box (`stpat_porch_lamps_switch`)
 */
export function buildStPatricksPortalDoorsAndLamps(params: {
  heritageMats: HeritageMaterials;
  floorTopY: number;
  aisleStartX: number;
  aisleBayW: number;
  aisleBayCount: number;
  halfAisleZ: number;
  toWorld: (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };
  castShadows: boolean;
}): {
  group: THREE.Group;
  rig: StPatricksPortalDoorsInteractiveRig;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const {
    heritageMats,
    floorTopY,
    aisleStartX,
    aisleBayW,
    aisleBayCount,
    halfAisleZ,
    toWorld,
    castShadows,
  } = params;

  const group = new THREE.Group();
  group.name = 'st_patricks_portal_doors_and_lamps';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const doors: StPatricksHingedDoorRig[] = [];

  // Helper: build one oiled-teak double-leaf door mounted on true jamb pivots
  const addWestDoubleDoor = (spec: {
    id: string;
    label: string;
    colliderId: string;
    centerZ: number;
    openingW: number;
    leafH: number;
    xPos: number;
    defaultOpen: boolean;
    openAngleMag?: number;
  }) => {
    const halfW = spec.openingW * 0.5;
    const leafW = Math.max(0.42, halfW - 0.03);
    const leafThick = 0.095;
    const openMag = spec.openAngleMag ?? Math.PI * 0.48;

    const leafGeo = trackGeo(createBoxGeometryWorldUV(leafThick, spec.leafH, leafW, 0.4));
    const railGeo = trackGeo(createBoxGeometryWorldUV(leafThick + 0.03, 0.085, leafW - 0.08, 0.35));
    const stileGeo = trackGeo(createBoxGeometryWorldUV(leafThick + 0.03, spec.leafH - 0.14, 0.065, 0.35));
    const strapGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.055, leafW * 0.68));
    const pullRingGeo = trackGeo(new THREE.TorusGeometry(0.055, 0.011, 7, 14));
    pullRingGeo.rotateY(Math.PI * 0.5);
    const plateGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 10));
    plateGeo.rotateZ(Math.PI * 0.5);

    const leaves: StPatricksHingedDoorRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${spec.id}_leaf_${side < 0 ? 'N' : 'S'}`;
      pivot.position.set(spec.xPos, floorTopY, spec.centerZ + side * halfW);
      const dir = -side; // Left (-1) extends +Z; Right (+1) extends -Z

      const panel = new THREE.Mesh(leafGeo, heritageMats.cathedralDarkTeak);
      panel.position.set(0, spec.leafH * 0.5, dir * (leafW * 0.5));
      panel.castShadow = castShadows;
      panel.receiveShadow = true;

      const stileOuter = new THREE.Mesh(stileGeo, heritageMats.cathedralDarkTeak);
      stileOuter.position.set(0, spec.leafH * 0.5, dir * 0.05);
      const stileInner = new THREE.Mesh(stileGeo, heritageMats.cathedralDarkTeak);
      stileInner.position.set(0, spec.leafH * 0.5, dir * (leafW - 0.05));

      const railBot = new THREE.Mesh(railGeo, heritageMats.cathedralDarkTeak);
      railBot.position.set(0, 0.22, dir * (leafW * 0.5));
      const railMid = new THREE.Mesh(railGeo, heritageMats.cathedralDarkTeak);
      railMid.position.set(0, Math.min(1.18, spec.leafH * 0.45), dir * (leafW * 0.5));
      const railTop = new THREE.Mesh(railGeo, heritageMats.cathedralDarkTeak);
      railTop.position.set(0, spec.leafH - 0.14, dir * (leafW * 0.5));

      pivot.add(panel, stileOuter, stileInner, railBot, railMid, railTop);

      // Decorative wrought-iron Gothic strap hinges on both exterior (-X) and interior (+X) faces
      for (const hy of [0.42, spec.leafH - 0.36]) {
        for (const faceX of [-leafThick * 0.55, leafThick * 0.55]) {
          const strap = new THREE.Mesh(strapGeo, heritageMats.wroughtIron);
          strap.position.set(faceX, hy, dir * (leafW * 0.38));
          pivot.add(strap);
        }
      }

      // Aged-brass ring pull & escutcheon plate near the meeting astragal
      const pullZ = dir * (leafW - 0.14);
      const pullY = 1.06;
      for (const faceX of [-leafThick * 0.68, leafThick * 0.68]) {
        const plate = new THREE.Mesh(plateGeo, heritageMats.agedBrass);
        plate.position.set(faceX, pullY, pullZ);
        const ring = new THREE.Mesh(pullRingGeo, heritageMats.agedBrass);
        ring.position.set(faceX + (faceX < 0 ? -0.02 : 0.02), pullY - 0.05, pullZ);
        pivot.add(plate, ring);
      }

      // Positive angle swings N-leaf (+Z) into +X (nave); negative swings S-leaf (-Z) into +X (nave)
      const closedAngleRad = 0;
      const openAngleRad = side < 0 ? openMag : -openMag;
      pivot.rotation.y = spec.defaultOpen ? openAngleRad : closedAngleRad;

      group.add(pivot);
      leaves.push({ pivot, closedAngleRad, openAngleRad });
    }

    doors.push({
      id: spec.id,
      label: spec.label,
      colliderId: spec.colliderId,
      defaultOpen: spec.defaultOpen,
      leaves,
      worldAnchor: toWorld(spec.xPos - 0.25, floorTopY + 1.4, spec.centerZ),
    });
  };

  // 1. Grand West Central Double Portal (default OPEN so nave welcomes players)
  addWestDoubleDoor({
    id: 'stpat_portal_west_main',
    label: 'Cathedral Central West Portal',
    colliderId: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestMain,
    centerZ: 0,
    openingW: 2.34,
    leafH: 2.8,
    xPos: 0.44,
    defaultOpen: true,
    openAngleMag: Math.PI * 0.5,
  });

  // 2. North & South Flanking West Pointed Portals (default CLOSED, synced to dynamic colliders)
  addWestDoubleDoor({
    id: 'stpat_portal_west_north',
    label: 'Cathedral North West Portal',
    colliderId: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestNorth,
    centerZ: -2.25,
    openingW: 1.26,
    leafH: 1.94,
    xPos: 0.44,
    defaultOpen: false,
    openAngleMag: Math.PI * 0.48,
  });
  addWestDoubleDoor({
    id: 'stpat_portal_west_south',
    label: 'Cathedral South West Portal',
    colliderId: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestSouth,
    centerZ: 2.25,
    openingW: 1.26,
    leafH: 1.94,
    xPos: 0.44,
    defaultOpen: false,
    openAngleMag: Math.PI * 0.48,
  });

  // 3. Four Side-Aisle Bay Teak Double Doors (North/South × West/East end bays)
  const outerZBase = halfAisleZ - 0.34;
  const sideDoorSpecs = [
    {
      id: 'stpat_portal_side_nw',
      label: 'North-West Side Aisle Door',
      colliderId: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalSideNw,
      side: -1 as const,
      bayIdx: 0,
      subOff: 0.86,
    },
    {
      id: 'stpat_portal_side_ne',
      label: 'North-East Side Aisle Door',
      colliderId: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalSideNe,
      side: -1 as const,
      bayIdx: aisleBayCount - 1,
      subOff: -0.86,
    },
    {
      id: 'stpat_portal_side_sw',
      label: 'South-West Side Aisle Door',
      colliderId: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalSideSw,
      side: 1 as const,
      bayIdx: 0,
      subOff: 0.86,
    },
    {
      id: 'stpat_portal_side_se',
      label: 'South-East Side Aisle Door',
      colliderId: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalSideSe,
      side: 1 as const,
      bayIdx: aisleBayCount - 1,
      subOff: -0.86,
    },
  ];

  const sideLeafW = 0.525;
  const sideLeafH = 2.7;
  const sideLeafGeo = trackGeo(createBoxGeometryWorldUV(sideLeafW, sideLeafH, 0.09, 0.4));
  const sideStrapGeo = trackGeo(new THREE.BoxGeometry(sideLeafW * 0.65, 0.045, 0.024));
  const sidePullGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.009, 6, 12));

  for (const sSpec of sideDoorSpecs) {
    const ax = aisleStartX + (sSpec.bayIdx + 0.5) * aisleBayW + sSpec.subOff;
    const zPos = sSpec.side * outerZBase - sSpec.side * 0.08;
    const leaves: StPatricksHingedDoorRig['leaves'] = [];

    for (const end of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${sSpec.id}_leaf_${end < 0 ? 'W' : 'E'}`;
      pivot.position.set(ax + end * 0.55, floorTopY + 0.02, zPos);
      const dir = -end; // West (-1) extends +X; East (+1) extends -X

      const panel = new THREE.Mesh(sideLeafGeo, heritageMats.cathedralDarkTeak);
      panel.position.set(dir * (sideLeafW * 0.5), sideLeafH * 0.5, 0);
      panel.castShadow = castShadows;
      panel.receiveShadow = true;
      pivot.add(panel);

      for (const hy of [0.46, sideLeafH - 0.42]) {
        const strap = new THREE.Mesh(sideStrapGeo, heritageMats.wroughtIron);
        strap.position.set(dir * (sideLeafW * 0.36), hy, sSpec.side * 0.052);
        pivot.add(strap);
      }

      const ring = new THREE.Mesh(sidePullGeo, heritageMats.agedBrass);
      ring.position.set(dir * (sideLeafW - 0.1), 1.04, sSpec.side * 0.062);
      pivot.add(ring);

      // Swing outward cleanly into the churchyard away from interior pews
      const closedAngleRad = 0;
      const openAngleRad =
        sSpec.side < 0
          ? end < 0
            ? Math.PI * 0.44
            : -Math.PI * 0.44
          : end < 0
            ? -Math.PI * 0.44
            : Math.PI * 0.44;
      pivot.rotation.y = closedAngleRad;

      group.add(pivot);
      leaves.push({ pivot, closedAngleRad, openAngleRad });
    }

    doors.push({
      id: sSpec.id,
      label: sSpec.label,
      colliderId: sSpec.colliderId,
      defaultOpen: false,
      leaves,
      worldAnchor: toWorld(ax, floorTopY + 1.35, zPos + sSpec.side * 0.35),
    });
  }

  // 3b. East Back Sacristy / Ambulatory Double-Leaf Teak Door (`ambPoly[1] -> ambPoly[2]`, `cx = +4.65`)
  {
    const p1 = { x: 48.35, z: -6.58 };
    const p2 = { x: 49.08, z: 7.12 };
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const wLen = Math.hypot(dx, dz);
    const tx = dx / wLen;
    const tz = dz / wLen;
    const nx = dz / wLen;
    const nz = -dx / wLen;
    const ox = (p1.x + p2.x) * 0.5 + tx * 4.65;
    const oz = (p1.z + p2.z) * 0.5 + tz * 4.65;
    const eastRotY = Math.atan2(nx, nz);

    const eastFrame = new THREE.Group();
    eastFrame.name = 'stpat_portal_east_sacristy_frame';
    eastFrame.position.set(ox - nx * 0.22, floorTopY, oz - nz * 0.22);
    eastFrame.rotation.y = eastRotY;
    group.add(eastFrame);

    const eastOpenHalfW = 0.6;
    const eastLeafW = 0.57;
    const eastLeafH = 2.18;
    const eastLeafGeo = trackGeo(createBoxGeometryWorldUV(eastLeafW, eastLeafH, 0.09, 0.4));
    const eastStrapGeo = trackGeo(new THREE.BoxGeometry(eastLeafW * 0.65, 0.045, 0.024));
    const eastPullGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.009, 6, 12));

    const eastLeaves: StPatricksHingedDoorRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `stpat_portal_east_sacristy_leaf_${side < 0 ? 'S' : 'N'}`;
      pivot.position.set(side * eastOpenHalfW, 0.01, 0);
      const dir = -side;

      const panel = new THREE.Mesh(eastLeafGeo, heritageMats.cathedralDarkTeak);
      panel.position.set(dir * (eastLeafW * 0.5), eastLeafH * 0.5, 0);
      panel.castShadow = castShadows;
      panel.receiveShadow = true;
      pivot.add(panel);

      for (const hy of [0.42, eastLeafH - 0.36]) {
        for (const fz of [-0.052, 0.052]) {
          const strap = new THREE.Mesh(eastStrapGeo, heritageMats.wroughtIron);
          strap.position.set(dir * (eastLeafW * 0.36), hy, fz);
          pivot.add(strap);
        }
      }
      for (const fz of [-0.062, 0.062]) {
        const ring = new THREE.Mesh(eastPullGeo, heritageMats.agedBrass);
        ring.position.set(dir * (eastLeafW - 0.1), 1.02, fz);
        pivot.add(ring);
      }

      const closedAngleRad = 0;
      const openAngleRad = side < 0 ? -Math.PI * 0.46 : Math.PI * 0.46;
      pivot.rotation.y = closedAngleRad;
      eastFrame.add(pivot);
      eastLeaves.push({ pivot, closedAngleRad, openAngleRad });
    }

    doors.push({
      id: 'stpat_portal_east_sacristy',
      label: 'Cathedral Back Sacristy Door',
      colliderId: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalEastSacristy,
      defaultOpen: false,
      leaves: eastLeaves,
      worldAnchor: toWorld(ox + nx * 0.25, floorTopY + 1.25, oz + nz * 0.25),
    });
  }

  // 4. Switchable Gothic Wrought-Iron Porch Lanterns (4 West facade + 2 side-aisle entries)
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#ffe4a6',
    emissive: new THREE.Color('#ffad38'),
    emissiveIntensity: 1.9,
    roughness: 0.25,
    metalness: 0.05,
  });
  materials.push(glassMat);

  const armGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.045, 0.045));
  const plateWallGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.34, 0.14));
  const cageCapGeo = trackGeo(new THREE.ConeGeometry(0.18, 0.18, 6));
  const cageBaseGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.05, 0.1, 6));
  const lanternGlassGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.095, 0.26, 6));
  const chainGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 6));

  const lanternSpecs: Array<{ x: number; y: number; z: number; rotY: number }> = [
    // 4 West facade lanterns flanking the triple portals
    { x: -0.02, y: 3.18, z: -1.4, rotY: 0 },
    { x: -0.02, y: 3.18, z: 1.4, rotY: 0 },
    { x: -0.02, y: 3.04, z: -3.16, rotY: 0 },
    { x: -0.02, y: 3.04, z: 3.16, rotY: 0 },
    // 2 Side-aisle entry lanterns centered over the west entry bay doors
    { x: aisleStartX + 0.5 * aisleBayW + 0.86, y: 3.45, z: -halfAisleZ - 0.02, rotY: Math.PI * 0.5 },
    { x: aisleStartX + 0.5 * aisleBayW + 0.86, y: 3.45, z: halfAisleZ + 0.02, rotY: -Math.PI * 0.5 },
  ];

  const lanternGroups: THREE.Group[] = lanternSpecs.map((spec, idx) => {
    const lGroup = new THREE.Group();
    lGroup.name = `stpat_porch_lantern_${idx}`;
    lGroup.position.set(spec.x, spec.y, spec.z);
    lGroup.rotation.y = spec.rotY;

    const wallPlate = new THREE.Mesh(plateWallGeo, heritageMats.wroughtIron);
    const arm = new THREE.Mesh(armGeo, heritageMats.wroughtIron);
    arm.position.set(-0.21, 0.08, 0);
    const chain = new THREE.Mesh(chainGeo, heritageMats.wroughtIron);
    chain.position.set(-0.39, -0.01, 0);
    const cap = new THREE.Mesh(cageCapGeo, heritageMats.wroughtIron);
    cap.position.set(-0.39, -0.15, 0);
    const glass = new THREE.Mesh(lanternGlassGeo, glassMat);
    glass.position.set(-0.39, -0.34, 0);
    const base = new THREE.Mesh(cageBaseGeo, heritageMats.wroughtIron);
    base.position.set(-0.39, -0.5, 0);

    lGroup.add(wallPlate, arm, chain, cap, glass, base);
    group.add(lGroup);
    return lGroup;
  });

  // Pooled warm amber porch lights (keeps light count lean while bathing the sandstone portals)
  const westPorchLight = new THREE.PointLight(0xffb857, 14, 19, 1.55);
  westPorchLight.position.set(-1.35, 3.05, 0);
  const westUpperGlow = new THREE.PointLight(0xffc978, 8.5, 16, 1.6);
  westUpperGlow.position.set(-1.2, 5.2, 0);
  group.add(westPorchLight, westUpperGlow);
  const pointLights = [westPorchLight, westUpperGlow];

  // Brass wall-mounted porch lantern switch box on the right central portal pilaster
  const swX = -0.16;
  const swY = 1.48;
  const swZ = 1.42;
  const switchGroup = new THREE.Group();
  switchGroup.name = 'stpat_porch_lamps_switch';
  switchGroup.position.set(swX, swY, swZ);

  const swBack = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.08, 0.28, 0.18, 0.3)),
    heritageMats.wroughtIron,
  );
  const swPlate = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.04, 0.22, 0.13, 0.3)),
    heritageMats.agedBrass,
  );
  swPlate.position.x = -0.05;
  const leverPivot = new THREE.Group();
  leverPivot.position.set(-0.075, 0, 0);
  const lever = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.045, 0.095, 0.028)),
    heritageMats.wroughtIron,
  );
  lever.position.y = 0.032;
  leverPivot.add(lever);
  const indicator = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.022, 8, 8)),
    glassMat,
  );
  indicator.position.set(-0.07, 0.085, 0);

  switchGroup.add(swBack, swPlate, leverPivot, indicator);
  group.add(switchGroup);

  let isOnFlag = true;
  let lastNightFactor = 0.25;
  const syncPorchLamps = () => {
    const nightBoost = 0.45 + lastNightFactor * 1.95;
    westPorchLight.visible = isOnFlag;
    westUpperGlow.visible = isOnFlag;
    westPorchLight.intensity = isOnFlag ? 9.5 * nightBoost : 0;
    westUpperGlow.intensity = isOnFlag ? 5.5 * nightBoost : 0;
    glassMat.emissiveIntensity = isOnFlag ? 1.55 + lastNightFactor * 1.75 : 0.05;
    leverPivot.rotation.z = isOnFlag ? -0.45 : 0.45;
  };
  syncPorchLamps();

  const porchLampSwitch: StPatricksPorchLampSwitchRig = {
    id: 'stpat_porch_lamps_switch',
    label: 'Cathedral Porch Lanterns',
    switchGroup,
    lanternGroups,
    pointLights,
    glassMaterial: glassMat,
    worldAnchor: toWorld(swX - 0.15, swY, swZ),
    defaultOn: true,
    setOn: (on: boolean) => {
      isOnFlag = on;
      syncPorchLamps();
    },
    isOn: () => isOnFlag,
    update: (nightFactor: number) => {
      lastNightFactor = Math.max(0, Math.min(1, nightFactor));
      syncPorchLamps();
    },
  };

  return {
    group,
    rig: {
      doors,
      porchLampSwitch,
      update: (nightFactor: number, _elapsedSeconds?: number, _dt?: number) => {
        porchLampSwitch.update(nightFactor);
      },
    },
    geometries,
    materials,
  };
}
