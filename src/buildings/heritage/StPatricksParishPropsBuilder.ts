import * as THREE from 'three';
import type { EmpressPlaqueFact, EmpressPlaqueRig } from './EmpressMarketCourtyardBuilder';
import type { HeritageMaterials } from './HeritageMaterials';
import { createBrassPlaqueFaceMaterial } from './StPatricksCompoundPropsBuilder';
import type {
  StPatricksInteriorSeatRig,
  StPatricksPipeOrganRig,
} from './StPatricksInteriorPropsBuilder';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export interface StPatricksParishShutterRig {
  id: string;
  label: string;
  group: THREE.Group;
  leaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
  defaultOpen: boolean;
  worldAnchor: { x: number; y: number; z: number };
}

export interface StPatricksParishLampRig {
  id: string;
  label: string;
  switchGroup: THREE.Group;
  lanternGroups: THREE.Group[];
  pointLight: THREE.PointLight;
  glassMaterial: THREE.MeshStandardMaterial;
  worldAnchor: { x: number; y: number; z: number };
  defaultOn: boolean;
  setOn: (on: boolean) => void;
  isOn: () => boolean;
  update: (nightFactor: number) => void;
}

export interface StPatricksParishDoorRig {
  id: string;
  label: string;
  colliderId: string;
  group: THREE.Group;
  leaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
  defaultOpen: boolean;
  worldAnchor: { x: number; y: number; z: number };
}

export interface StPatricksParishCeilingFanRig {
  pivot: THREE.Group;
  speedRadPerSec: number;
  isOn: () => boolean;
}

export interface StPatricksParishFanSwitchRig {
  id: string;
  label: string;
  switchGroup: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  defaultOn: boolean;
  isOn: () => boolean;
  setOn: (on: boolean) => void;
}

export interface StPatricksParishTapRig {
  id: string;
  label: string;
  tapGroup: THREE.Group;
  waterStream: THREE.Mesh;
  worldAnchor: { x: number; y: number; z: number };
  defaultOn: boolean;
  isOn: () => boolean;
  setOn: (on: boolean) => void;
}

export interface StPatricksParishInteractiveRig {
  shutters: StPatricksParishShutterRig[];
  lampSwitches: StPatricksParishLampRig[];
  doors: StPatricksParishDoorRig[];
  roomDoors: StPatricksParishDoorRig[];
  interiorSwitches: StPatricksParishLampRig[];
  ceilingFans: StPatricksParishCeilingFanRig[];
  fanSwitches: StPatricksParishFanSwitchRig[];
  taps: StPatricksParishTapRig[];
  seats: StPatricksInteriorSeatRig[];
  infoBoards: EmpressPlaqueRig[];
  choirPiano: StPatricksPipeOrganRig | null;
  plaques: EmpressPlaqueRig[];
  textures: THREE.Texture[];
  update: (nightFactor: number, elapsedSeconds?: number, dt?: number) => void;
}

export interface ParishShutterBayPlacement {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  height: number;
  leafMat: THREE.Material;
  defaultOpen?: boolean;
}

export interface ParishLampClusterPlacement {
  id: string;
  label: string;
  switchPos: { x: number; y: number; z: number; yaw: number };
  lanterns: Array<{ x: number; y: number; z: number; yaw: number }>;
  lightCenter: { x: number; y: number; z: number };
  defaultOn?: boolean;
}

export interface ParishPlaqueSpec {
  id: string;
  eraBadge: string;
  title: string;
  subtitle: string;
  body: string[];
  facts: EmpressPlaqueFact[];
  x: number;
  z: number;
  rotY: number;
}

export function buildStPatricksParishInteractiveProps(params: {
  heritageMats: HeritageMaterials;
  shutterBays: ParishShutterBayPlacement[];
  lampClusters: ParishLampClusterPlacement[];
  plaqueSpecs: ParishPlaqueSpec[];
}): {
  group: THREE.Group;
  rig: StPatricksParishInteractiveRig;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const { heritageMats, shutterBays, lampClusters, plaqueSpecs } = params;

  const group = new THREE.Group();
  group.name = 'st_patricks_parish_interactive_props';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // --- 1. Interactive Hinged Double-Leaf Verandah Shutters ---
  const shutterStileGeo = trackGeo(createBoxGeometryWorldUV(0.055, 1.0, 0.055, 0.4));
  const shutterRailGeo = trackGeo(createBoxGeometryWorldUV(1.0, 0.08, 0.055, 0.4));
  const shutterLouverGeo = trackGeo(createBoxGeometryWorldUV(0.86, 0.045, 0.03, 0.4));

  const shutters: StPatricksParishShutterRig[] = shutterBays.map((bay) => {
    const shGroup = new THREE.Group();
    shGroup.name = bay.id;
    shGroup.position.set(bay.x, bay.y, bay.z);
    shGroup.rotation.y = bay.yaw;
    group.add(shGroup);

    const leafW = Math.max(0.32, bay.width * 0.48);
    const leafH = Math.max(1.2, bay.height);
    const halfSpan = bay.width * 0.5;
    const defaultOpen = bay.defaultOpen ?? false;

    const buildLeaf = (sideSign: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(sideSign * halfSpan, 0, 0);
      const closedAngleRad = 0;
      const openAngleRad = sideSign * 1.42;
      pivot.rotation.y = defaultOpen ? openAngleRad : closedAngleRad;

      const innerX = -sideSign * (leafW * 0.5);
      const outerStile = new THREE.Mesh(shutterStileGeo, bay.leafMat);
      outerStile.scale.y = leafH;
      outerStile.position.set(-sideSign * 0.03, 0, 0);

      const innerStile = new THREE.Mesh(shutterStileGeo, bay.leafMat);
      innerStile.scale.y = leafH;
      innerStile.position.set(-sideSign * (leafW - 0.03), 0, 0);

      for (const ry of [-leafH * 0.46, 0, leafH * 0.46]) {
        const rail = new THREE.Mesh(shutterRailGeo, bay.leafMat);
        rail.scale.x = leafW;
        rail.position.set(innerX, ry, 0);
        pivot.add(rail);
      }

      const louverCount = 6;
      for (let i = 0; i < louverCount; i++) {
        const ly = -leafH * 0.36 + (i / (louverCount - 1)) * (leafH * 0.72);
        const slat = new THREE.Mesh(shutterLouverGeo, bay.leafMat);
        slat.scale.x = leafW * 0.86;
        slat.position.set(innerX, ly, 0);
        slat.rotation.x = 0.42;
        pivot.add(slat);
      }

      const latch = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.035, 0.11, 0.045)),
        heritageMats.agedBrass,
      );
      latch.position.set(-sideSign * (leafW - 0.08), -0.06, 0.04);

      pivot.add(outerStile, innerStile, latch);
      shGroup.add(pivot);
      return { pivot, closedAngleRad, openAngleRad };
    };

    const leaves = [buildLeaf(-1), buildLeaf(1)];
    const outX = Math.sin(bay.yaw);
    const outZ = Math.cos(bay.yaw);

    return {
      id: bay.id,
      label: bay.label,
      group: shGroup,
      leaves,
      defaultOpen,
      worldAnchor: {
        x: bay.x + outX * 0.9,
        y: Math.min(1.8, bay.y),
        z: bay.z + outZ * 0.9,
      },
    };
  });

  // --- 2. Parish Verandah & Gatehouse Heritage Lamps + Wall Switch Pedestals ---
  const switchBackGeo = trackGeo(createBoxGeometryWorldUV(0.18, 0.28, 0.08, 0.35));
  const switchPlateGeo = trackGeo(createBoxGeometryWorldUV(0.13, 0.22, 0.04, 0.35));
  const bracketGeo = trackGeo(createBoxGeometryWorldUV(0.1, 0.24, 0.26, 0.45));
  const lanternCapGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.2, 0.14, 6));
  const lanternGlobeGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.11, 0.26, 8));

  const lampSwitches: StPatricksParishLampRig[] = lampClusters.map((cluster) => {
    const swGroup = new THREE.Group();
    swGroup.name = cluster.id;
    swGroup.position.set(cluster.switchPos.x, cluster.switchPos.y, cluster.switchPos.z);
    swGroup.rotation.y = cluster.switchPos.yaw;
    group.add(swGroup);

    const back = new THREE.Mesh(switchBackGeo, heritageMats.wroughtIron);
    const plate = new THREE.Mesh(switchPlateGeo, heritageMats.agedBrass);
    plate.position.z = 0.05;

    const leverPivot = new THREE.Group();
    leverPivot.position.set(0, 0, 0.075);
    const lever = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.028, 0.095, 0.045)),
      heritageMats.wroughtIron,
    );
    lever.position.y = 0.032;
    leverPivot.add(lever);

    const glassMat = new THREE.MeshStandardMaterial({
      color: '#ffdf9e',
      emissive: new THREE.Color('#ffaa36'),
      emissiveIntensity: 1.5,
      roughness: 0.22,
    });
    materials.push(glassMat);

    const indicator = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.022, 8, 8)), glassMat);
    indicator.position.set(0, 0.085, 0.07);
    swGroup.add(back, plate, leverPivot, indicator);

    const lanternGroups: THREE.Group[] = [];
    for (let i = 0; i < cluster.lanterns.length; i++) {
      const lp = cluster.lanterns[i];
      const lGrp = new THREE.Group();
      lGrp.name = `${cluster.id}_lantern_${i}`;
      lGrp.position.set(lp.x, lp.y, lp.z);
      lGrp.rotation.y = lp.yaw;

      const bracket = new THREE.Mesh(bracketGeo, heritageMats.wroughtIron);
      bracket.position.set(0, -0.06, -0.08);
      const globe = new THREE.Mesh(lanternGlobeGeo, glassMat);
      globe.position.set(0, 0.02, 0.06);
      const cap = new THREE.Mesh(lanternCapGeo, heritageMats.wroughtIron);
      cap.position.set(0, 0.2, 0.06);

      lGrp.add(bracket, globe, cap);
      group.add(lGrp);
      lanternGroups.push(lGrp);
    }

    const pointLight = new THREE.PointLight(0xffbe68, 7.5, 28, 1.8);
    pointLight.position.set(cluster.lightCenter.x, cluster.lightCenter.y, cluster.lightCenter.z);
    pointLight.castShadow = false;
    group.add(pointLight);

    let isOnFlag = cluster.defaultOn ?? true;
    let lastNight = 0.25;
    const sync = () => {
      const boost = 0.35 + lastNight * 1.45;
      pointLight.visible = isOnFlag;
      pointLight.intensity = isOnFlag ? 8.5 * boost : 0;
      glassMat.emissiveIntensity = isOnFlag ? 1.45 + lastNight * 1.7 : 0.05;
      leverPivot.rotation.x = isOnFlag ? -0.45 : 0.45;
    };
    sync();

    const outX = Math.sin(cluster.switchPos.yaw);
    const outZ = Math.cos(cluster.switchPos.yaw);

    return {
      id: cluster.id,
      label: cluster.label,
      switchGroup: swGroup,
      lanternGroups,
      pointLight,
      glassMaterial: glassMat,
      worldAnchor: {
        x: cluster.switchPos.x + outX * 0.85,
        y: cluster.switchPos.y,
        z: cluster.switchPos.z + outZ * 0.85,
      },
      defaultOn: cluster.defaultOn ?? true,
      setOn: (on: boolean) => {
        isOnFlag = on;
        sync();
      },
      isOn: () => isOnFlag,
      update: (nightFactor: number) => {
        lastNight = Math.max(0, Math.min(1, nightFactor));
        sync();
      },
    };
  });

  // --- 3. Final Sloped Sandstone & Engraved Brass Heritage Plaques ---
  const plinthGeo = trackGeo(createBoxGeometryWorldUV(0.84, 0.14, 0.54, 0.32));
  const colGeo = trackGeo(createBoxGeometryWorldUV(0.3, 0.9, 0.26, 0.32));
  const frameGeo = trackGeo(createBoxGeometryWorldUV(0.88, 0.075, 0.58, 0.35));
  const faceGeo = trackGeo(new THREE.PlaneGeometry(0.78, 0.48));

  const plaques: EmpressPlaqueRig[] = plaqueSpecs.map((spec) => {
    const pGroup = new THREE.Group();
    pGroup.name = spec.id;
    pGroup.position.set(spec.x, 0.08, spec.z);
    pGroup.rotation.y = spec.rotY;

    const plinth = new THREE.Mesh(plinthGeo, heritageMats.cathedralCarvedSandstone);
    plinth.position.y = 0.07;
    const col = new THREE.Mesh(colGeo, heritageMats.cathedralGoldenSandstone);
    col.position.y = 0.58;

    const desk = new THREE.Group();
    desk.position.set(0, 1.06, 0.02);
    desk.rotation.x = -0.68;

    const deskFrame = new THREE.Mesh(frameGeo, heritageMats.wroughtIron);
    const faceMat = createBrassPlaqueFaceMaterial(spec.eraBadge, spec.title, spec.subtitle);
    materials.push(faceMat);
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.rotation.x = -Math.PI * 0.5;
    face.position.y = 0.04;

    desk.add(deskFrame, face);
    pGroup.add(plinth, col, desk);
    group.add(pGroup);

    return {
      id: spec.id,
      eraBadge: spec.eraBadge,
      title: spec.title,
      subtitle: spec.subtitle,
      body: spec.body,
      facts: spec.facts,
      group: pGroup,
      worldAnchor: { x: spec.x, y: 1.15, z: spec.z },
    };
  });

  return {
    group,
    rig: {
      shutters,
      lampSwitches,
      doors: [],
      roomDoors: [],
      interiorSwitches: [],
      ceilingFans: [],
      fanSwitches: [],
      taps: [],
      seats: [],
      infoBoards: [],
      choirPiano: null,
      plaques,
      textures: [],
      update: (nightFactor: number) => {
        for (const sw of lampSwitches) {
          sw.update(nightFactor);
        }
      },
    },
    geometries,
    materials,
  };
}
