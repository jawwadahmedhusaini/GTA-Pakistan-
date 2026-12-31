import * as THREE from 'three';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import type { EmpressPlaqueRig } from './EmpressMarketCourtyardBuilder';
import type { StPatricksInteriorSeatRig } from './StPatricksInteriorPropsBuilder';
import type {
  StPatricksParishCeilingFanRig,
  StPatricksParishDoorRig,
  StPatricksParishFanSwitchRig,
  StPatricksParishLampRig,
  StPatricksParishTapRig,
} from './StPatricksParishPropsBuilder';
import {
  addBench,
  addCeilingFan,
  addCeilingLamp,
  addChair,
  addInfoBoard,
  addPottedPlant,
  addTable,
  addWallClock,
  addWashroomZone,
  addWaterCooler,
  type ParishRoomKitContext,
} from './StPatricksParishRoomKit';
import { createParishInteriorMaterials } from './StPatricksParishTextures';
import { createGadhiallyDetailMaterials } from './GadhiallyInteriorTextures';
import { createRainbowInteriorMaterials } from './RainbowInteriorTextures';
import { createKdaInteriorMaterials } from './KdaInteriorTextures';
import {
  addCashRegister,
  addClothBoltRack,
  addRotaryPhone,
  addShawlRack,
  type GadhiallyShopCtx,
} from './GadhiallyShopProps';
import {
  computeOrientedFrameFromFootprint,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  isPointInKdaWing,
  KDA_COURTYARD_FLOOR_Y,
  KDA_GND_H,
  KDA_PLINTH_H,
  type KdaDoorSpec,
} from './kdaDoors';
import type { HeritageMaterials } from './HeritageMaterials';
import { pointInParishPolygonXZ } from './stPatricksParishDoors';

export interface KdaInteractiveRig {
  doors: StPatricksParishDoorRig[];
  roomDoors: StPatricksParishDoorRig[];
  lightSwitch: StPatricksParishLampRig;
  fanSwitch: StPatricksParishFanSwitchRig;
  fountainSwitch: StPatricksParishFanSwitchRig;
  ceilingFans: StPatricksParishCeilingFanRig[];
  taps: StPatricksParishTapRig[];
  seats: StPatricksInteriorSeatRig[];
  infoBoards: EmpressPlaqueRig[];
  textures: THREE.Texture[];
  update: (nightFactor: number, elapsedSeconds?: number, dt?: number) => void;
}

export interface KdaInteriorBuildResult {
  group: THREE.Group;
  rig: KdaInteractiveRig;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
}

function makeStubHeritageMats(teak: THREE.Material, iron: THREE.Material, brass: THREE.Material): HeritageMaterials {
  return { gothicTimberLouver: teak, wroughtIron: iron, agedBrass: brass } as unknown as HeritageMaterials;
}

/**
 * Builds the hollow, walkable, room-by-room ground floor & open-sky central chowk courtyard
 * for KDA Building (relation/10452456):
 * - Open-sky courtyard w/ carved hauz cistern, animated fountain jet, jasmine/bougainvillea planters, teak benches & festoons
 * - North Wing: 1957 KDA Estate, Allotment & Revenue Office (frosted counter, olive steel filing cabinets, blueprint map)
 * - East Wing (Cloth Market St): Karachi Drafting & Prints, Al-Karam Cloth House, Somerset Suiting & Tailors
 * - West Wing (Agiary St): Bohri Zari & Banarsi Mart, Agiary Curtain & Drapes, Mehran Carpet & Rug Co.
 * - South Wing: Staff Chai Corner, Stairwell Landing & Ceramic-Tiled Public Washroom w/ 2 working taps
 */
export function buildKdaHollowInterior(params: {
  clean: LocalPoint2D[];
  innerCleanRings: LocalPoint2D[][];
  doors: KdaDoorSpec[];
  exteriorWallMat: THREE.Material;
  trimMat: THREE.Material;
  plinthMat: THREE.Material;
  courtyardPlasterMat: THREE.Material;
  teakMat: THREE.Material;
  wroughtIronMat: THREE.Material;
  agedBrassMat: THREE.Material;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}): KdaInteriorBuildResult {
  const {
    clean,
    innerCleanRings,
    doors,
    exteriorWallMat,
    trimMat,
    plinthMat,
    courtyardPlasterMat,
    teakMat,
    wroughtIronMat,
    agedBrassMat,
    castShadows,
    trackGeo,
  } = params;

  const group = new THREE.Group();
  group.name = 'kda_walkable_interior_shell';
  const geometries: THREE.BufferGeometry[] = [];
  const trackLocal = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return trackGeo(g);
  };
  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    cast = false,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  const tex = createParishInteriorMaterials();
  const dtex = createGadhiallyDetailMaterials();
  const rtex = createRainbowInteriorMaterials();
  const ktex = createKdaInteriorMaterials();
  const extraMaterials: THREE.Material[] = [
    ...tex.allMaterials,
    ...dtex.allMaterials,
    ...rtex.allMaterials,
    ...ktex.allMaterials,
  ];

  const floorY = KDA_PLINTH_H; // 0.54 m
  const ceilY = floorY + KDA_GND_H; // 5.24 m
  const roomCeilY = ceilY - 0.16;
  const wallT = 0.46;

  const outerDoors = doors.filter((d) => !d.isCourtyardDoor);
  const courtyardDoors = doors.filter((d) => d.isCourtyardDoor);
  const eastDoor = outerDoors.find((d) => d.id === 'kda_door_east') ?? outerDoors[0];
  const westDoor = outerDoors.find((d) => d.id === 'kda_door_west') ?? null;
  const northDoor = outerDoors.find((d) => d.id === 'kda_door_north') ?? null;

  const inX = -eastDoor.outX;
  const inZ = -eastDoor.outZ;
  const toWorld = (u: number, dIn: number) => ({
    x: eastDoor.centerX + eastDoor.dirX * u + inX * dIn,
    z: eastDoor.centerZ + eastDoor.dirZ * u + inZ * dIn,
  });
  const worldToLocal = (wx: number, wz: number) => {
    const dx = wx - eastDoor.centerX;
    const dz = wz - eastDoor.centerZ;
    return {
      u: dx * eastDoor.dirX + dz * eastDoor.dirZ,
      dIn: dx * inX + dz * inZ,
    };
  };
  const wingOk = (wx: number, wz: number, outerMargin = 0.58, innerMargin = 0.58) =>
    isPointInKdaWing({ x: wx, z: wz }, clean, innerCleanRings, outerMargin, innerMargin);

  // 1. Hollow floor & ceiling slabs strictly cut around open-sky central courtyard
  const floorGeo = createExtrudedFootprintGeometry(clean, 0.06, {
    innerRings: innerCleanRings,
    baseY: floorY - 0.03,
    uvScale: 0.22,
  });
  if (floorGeo) {
    group.add(makeMesh(trackLocal(floorGeo), ktex.terrazzoFloor, 'kda_interior_floor', false));
  }
  const ceilGeo = createExtrudedFootprintGeometry(clean, 0.14, {
    innerRings: innerCleanRings,
    baseY: roomCeilY - 0.02,
    uvScale: 0.22,
  });
  if (ceilGeo) {
    group.add(makeMesh(trackLocal(ceilGeo), tex.ceilingPlaster, 'kda_interior_ceiling', false));
  }

  // 2. Ground-floor perimeter walls (outer + inner courtyard) split cleanly around all 5 portals
  const addWallSeg = (
    name: string,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    y0: number,
    y1: number,
    outX: number,
    outZ: number,
    mat: THREE.Material,
    thickness: number,
    dado = true,
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    const h = y1 - y0;
    if (len < 0.08 || h < 0.08) return;
    const yaw = Math.atan2(outX, outZ);
    const wMesh = makeMesh(
      trackLocal(createBoxGeometryWorldUV(len + 0.08, h, thickness, 0.18)),
      mat,
      name,
      castShadows,
    );
    wMesh.position.set(
      (ax + bx) * 0.5 - outX * (thickness * 0.5),
      y0 + h * 0.5,
      (az + bz) * 0.5 - outZ * (thickness * 0.5),
    );
    wMesh.rotation.y = yaw;
    group.add(wMesh);

    if (dado && len > 0.45 && y0 < roomCeilY - 0.2) {
      const lh = Math.min(roomCeilY, y1) - y0;
      const rep = Math.max(1, Math.round(len / 4.2));
      const lGeo = trackLocal(new THREE.PlaneGeometry(Math.max(0.2, len - 0.12), lh));
      const uv = lGeo.getAttribute('uv');
      if (uv && rep > 1) {
        for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, uv.getX(vi) * rep);
        uv.needsUpdate = true;
      }
      const lining = makeMesh(lGeo, ktex.officePlasterDado, `${name}_lining`, false);
      lining.position.set(
        (ax + bx) * 0.5 - outX * (thickness + 0.04),
        y0 + lh * 0.5,
        (az + bz) * 0.5 - outZ * (thickness + 0.04),
      );
      lining.rotation.y = yaw + Math.PI;
      group.add(lining);
    }
  };

  const outerDoorByEdge = new Map<number, KdaDoorSpec>();
  for (const d of outerDoors) outerDoorByEdge.set(d.edgeIndex, d);
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const c = clean[(i + 1) % clean.length];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    let outX = dz / len;
    let outZ = -dx / len;
    if (pointInParishPolygonXZ({ x: (a.x + c.x) * 0.5 + outX * 0.5, z: (a.z + c.z) * 0.5 + outZ * 0.5 }, clean)) {
      outX = -outX;
      outZ = -outZ;
    }
    const d = outerDoorByEdge.get(i);
    if (d) {
      addWallSeg(`kda_gwall_${i}_l`, a.x, a.z, d.pierLX, d.pierLZ, floorY, ceilY, outX, outZ, exteriorWallMat, wallT);
      addWallSeg(`kda_gwall_${i}_r`, d.pierRX, d.pierRZ, c.x, c.z, floorY, ceilY, outX, outZ, exteriorWallMat, wallT);
      addWallSeg(`kda_gwall_${i}_lintel`, d.pierLX, d.pierLZ, d.pierRX, d.pierRZ, floorY + d.doorHeight, ceilY, outX, outZ, exteriorWallMat, wallT, false);
    } else {
      addWallSeg(`kda_gwall_${i}`, a.x, a.z, c.x, c.z, floorY, ceilY, outX, outZ, exteriorWallMat, wallT);
    }
  }

  // Inner courtyard ground-floor walls split around the 2 courtyard portals
  if (innerCleanRings.length > 0) {
    const cw = innerCleanRings[0];
    const innerDoorByEdge = new Map<number, KdaDoorSpec>();
    for (const d of courtyardDoors) innerDoorByEdge.set(d.edgeIndex, d);
    for (let i = 0; i < cw.length; i++) {
      const a = cw[i];
      const c = cw[(i + 1) % cw.length];
      const dx = c.x - a.x;
      const dz = c.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      let outX = dz / len;
      let outZ = -dx / len;
      if (!pointInParishPolygonXZ({ x: (a.x + c.x) * 0.5 + outX * 0.5, z: (a.z + c.z) * 0.5 + outZ * 0.5 }, cw)) {
        outX = -outX;
        outZ = -outZ;
      }
      const d = innerDoorByEdge.get(i);
      const cwWallT = 0.36;
      if (d) {
        addWallSeg(`kda_cwall_${i}_l`, a.x, a.z, d.pierLX, d.pierLZ, floorY, ceilY, outX, outZ, courtyardPlasterMat, cwWallT);
        addWallSeg(`kda_cwall_${i}_r`, d.pierRX, d.pierRZ, c.x, c.z, floorY, ceilY, outX, outZ, courtyardPlasterMat, cwWallT);
        addWallSeg(`kda_cwall_${i}_lintel`, d.pierLX, d.pierLZ, d.pierRX, d.pierRZ, floorY + d.doorHeight, ceilY, outX, outZ, courtyardPlasterMat, cwWallT, false);
      } else {
        addWallSeg(`kda_cwall_${i}`, a.x, a.z, c.x, c.z, floorY, ceilY, outX, outZ, courtyardPlasterMat, cwWallT);
      }
    }
  }

  // 3. Portals: basalt steps, carved jambs, double teak/glass/brass hinged doors & signs (all 5 portals)
  const doorRigs: StPatricksParishDoorRig[] = [];
  for (const d of doors) {
    const root = new THREE.Group();
    root.name = `${d.id}_frame`;
    root.position.set(d.centerX, 0, d.centerZ);
    root.rotation.y = d.yaw;
    group.add(root);

    const lowY = d.isCourtyardDoor ? KDA_COURTYARD_FLOOR_Y : 0;
    const riseTotal = d.plinthH - lowY;
    const stepCount = d.isCourtyardDoor ? 2 : 3;
    const stepRun = d.stepRun / stepCount;
    const stepRise = riseTotal / stepCount;
    for (let s = 0; s < stepCount; s++) {
      const sh = riseTotal - s * stepRise;
      const step = makeMesh(
        trackLocal(createBoxGeometryWorldUV(d.doorWidth + 0.86 - s * 0.08, sh, stepRun + 0.08, 0.26)),
        plinthMat,
        `${d.id}_step_${s}`,
      );
      step.position.set(0, lowY + sh * 0.5, (s + 0.5) * stepRun);
      root.add(step);
    }

    const portalWallT = d.isCourtyardDoor ? 0.36 : wallT;
    for (const side of [-1, 1] as const) {
      const j = makeMesh(
        trackLocal(createBoxGeometryWorldUV(0.24, d.doorHeight + 0.14, portalWallT + 0.16, 0.3)),
        trimMat,
        `${d.id}_jamb_${side}`,
      );
      j.position.set(side * (d.doorWidth * 0.5 + 0.12), floorY + d.doorHeight * 0.5, -portalWallT * 0.5 + 0.04);
      root.add(j);
    }

    const signTitle = d.isCourtyardDoor
      ? 'CENTRAL CHOWK COURTYARD'
      : d.id === 'kda_door_east'
        ? 'KDA BUILDING — EST. 1957'
        : d.id === 'kda_door_north'
          ? 'KDA ESTATE & REVENUE OFFICE'
          : 'AGIARY ST — ZARI & RUGS ARCADE';
    const signSub = d.isCourtyardDoor
      ? 'FOUNTAIN HAUZ · JASMINE PLANTERS · SHOPS'
      : d.id === 'kda_door_east'
        ? 'CLOTH MARKET · DRAFTING · TAILORS · OFFICES'
        : d.id === 'kda_door_north'
          ? 'ALLOTMENT DESK · 1957 MASTER PLAN ARCHIVE'
          : 'BANARSI · DRAPES · CARPETS · CHAI VERANDAH';
    const signMat = rtex.shopSign(signTitle, signSub, '#1c3648', '#e0bc68', '#f8f2e4');
    extraMaterials.push(signMat);
    const signMesh = makeMesh(
      trackLocal(new THREE.PlaneGeometry(Math.min(3.4, d.doorWidth + 0.35), 0.5)),
      signMat,
      `${d.id}_sign`,
    );
    signMesh.position.set(0, floorY + d.doorHeight + 0.4, 0.28);
    root.add(signMesh);

    const leafW = (d.doorWidth - 0.1) * 0.5;
    const leafH = d.doorHeight - 0.06;
    const leaves: StPatricksParishDoorRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${d.id}_leaf_${side < 0 ? 'l' : 'r'}`;
      pivot.position.set(side * (d.doorWidth * 0.5 - 0.03), floorY, -portalWallT * 0.55);
      const dir = -side;
      const panel = makeMesh(trackLocal(new THREE.BoxGeometry(leafW, leafH, 0.09)), teakMat, `${pivot.name}_pl`);
      panel.position.set(dir * leafW * 0.5, leafH * 0.5, 0);
      const glass = makeMesh(trackLocal(new THREE.BoxGeometry(leafW - 0.24, leafH * 0.42, 0.1)), dtex.glassCase, `${pivot.name}_gl`);
      glass.position.set(dir * leafW * 0.5, leafH * 0.68, 0);
      const bar = makeMesh(trackLocal(new THREE.BoxGeometry(leafW * 0.46, 0.065, 0.14)), agedBrassMat, `${pivot.name}_bar`);
      bar.position.set(dir * leafW * 0.5, 1.05, 0.05);
      pivot.add(panel, glass, bar);
      const openAngleRad = side < 0 ? 1.48 : -1.48;
      pivot.rotation.y = openAngleRad;
      root.add(pivot);
      leaves.push({ pivot, closedAngleRad: 0, openAngleRad });
    }
    doorRigs.push({
      id: d.id,
      label: d.label,
      colliderId: d.colliderId,
      group: root,
      leaves,
      defaultOpen: true,
      worldAnchor: { x: d.centerX + d.outX * 1.15, y: floorY + 1.5, z: d.centerZ + d.outZ * 1.15 },
    });
  }

  // 4. Warm interior point lights (strictly castShadow = false) & 3 brass wall switches
  const lights: THREE.PointLight[] = [];
  const addFillAt = (wx: number, wz: number, col: number, intensity: number, dist: number) => {
    const l = new THREE.PointLight(col, intensity, dist, 1.38);
    l.position.set(wx, roomCeilY - 0.72, wz);
    l.castShadow = false;
    group.add(l);
    lights.push(l);
  };
  for (const d of outerDoors) {
    addFillAt(d.centerX - d.outX * 3.8, d.centerZ - d.outZ * 3.8, 0xffe8bd, 20, 26);
    addFillAt(d.centerX - d.outX * 3.8 + d.dirX * 8.5, d.centerZ - d.outZ * 3.8 + d.dirZ * 8.5, 0xfff0d4, 16, 22);
    addFillAt(d.centerX - d.outX * 3.8 - d.dirX * 8.5, d.centerZ - d.outZ * 3.8 - d.dirZ * 8.5, 0xffd9a0, 16, 22);
  }
  const southLightPt = toWorld(-18.5, 7.0);
  if (wingOk(southLightPt.x, southLightPt.z, 1.0, 1.0)) {
    addFillAt(southLightPt.x, southLightPt.z, 0xffe4b8, 16, 20);
  }

  const buildSwitch = (name: string, u: number, dIn: number) => {
    const sp = toWorld(u, dIn);
    const swGrp = new THREE.Group();
    swGrp.name = `kda_${name}`;
    swGrp.position.set(sp.x, floorY + 1.35, sp.z);
    swGrp.rotation.y = eastDoor.yaw + Math.PI;
    const back = makeMesh(trackLocal(new THREE.BoxGeometry(0.18, 0.26, 0.06)), wroughtIronMat, `${swGrp.name}_bk`);
    const plate = makeMesh(trackLocal(new THREE.BoxGeometry(0.12, 0.2, 0.03)), agedBrassMat, `${swGrp.name}_pl`);
    plate.position.z = 0.04;
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0, 0, 0.065);
    const lever = makeMesh(trackLocal(new THREE.BoxGeometry(0.03, 0.1, 0.04)), wroughtIronMat, `${swGrp.name}_lv`);
    lever.position.y = 0.03;
    leverPivot.add(lever);
    swGrp.add(back, plate, leverPivot);
    group.add(swGrp);
    return { swGrp, sp, leverPivot };
  };
  const lightSw = buildSwitch('light_switch', eastDoor.doorWidth * 0.5 + 0.42, wallT + 0.14);
  const fanSw = buildSwitch('fan_switch', -eastDoor.doorWidth * 0.5 - 0.42, wallT + 0.14);
  const fountainSw = buildSwitch('fountain_switch', eastDoor.doorWidth * 0.5 + 0.88, wallT + 0.14);

  let lightsOn = true;
  let lastNight = 0.2;
  let fansOn = true;
  let fountainOn = true;

  // 5. OPEN-SKY CENTRAL COURTYARD (CHOWK): Hauz Cistern, Animated Fountain, Planters, Benches & Festoons
  const fountainJetsGroup = new THREE.Group();
  fountainJetsGroup.name = 'kda_hauz_fountain_jets';
  const fountainArcs: THREE.Mesh[] = [];
  let hauzWaterMesh: THREE.Mesh | null = null;
  let courtyardLight: THREE.PointLight | null = null;
  const seats: StPatricksInteriorSeatRig[] = [];

  if (innerCleanRings.length > 0) {
    const cwRing = innerCleanRings[0];
    const cwFrame = computeOrientedFrameFromFootprint(cwRing);
    const cwGrp = new THREE.Group();
    cwGrp.name = 'kda_open_courtyard_chowk';
    cwGrp.position.set(cwFrame.centerX, KDA_COURTYARD_FLOOR_Y, cwFrame.centerZ);
    cwGrp.rotation.y = cwFrame.yawRadians;
    group.add(cwGrp);

    // Carved stone hauz basin
    const basinOuter = makeMesh(trackLocal(createBoxGeometryWorldUV(3.1, 0.62, 3.1, 0.3)), trimMat, 'kda_hauz_basin', castShadows);
    basinOuter.position.set(0, 0.31, 0);
    const basinRim = makeMesh(trackLocal(createBoxGeometryWorldUV(3.4, 0.14, 3.4, 0.3)), plinthMat, 'kda_hauz_rim', castShadows);
    basinRim.position.set(0, 0.66, 0);
    hauzWaterMesh = makeMesh(trackLocal(new THREE.PlaneGeometry(2.68, 2.68)), ktex.hauzWater, 'kda_hauz_water');
    hauzWaterMesh.rotation.x = -Math.PI * 0.5;
    hauzWaterMesh.position.set(0, 0.63, 0);
    const pedestal = makeMesh(trackLocal(new THREE.CylinderGeometry(0.28, 0.42, 0.92, 12)), ktex.terracottaPot, 'kda_hauz_pedestal', castShadows);
    pedestal.position.set(0, 0.72, 0);
    const bowlTop = makeMesh(trackLocal(new THREE.CylinderGeometry(0.55, 0.28, 0.18, 12)), trimMat, 'kda_hauz_bowl');
    bowlTop.position.set(0, 1.18, 0);
    const nozzle = makeMesh(trackLocal(new THREE.CylinderGeometry(0.06, 0.1, 0.24, 10)), agedBrassMat, 'kda_hauz_nozzle');
    nozzle.position.set(0, 1.36, 0);
    cwGrp.add(basinOuter, basinRim, hauzWaterMesh, pedestal, bowlTop, nozzle);

    // Animated fountain spray plume + 4 arcing water jets
    const centerPlume = makeMesh(trackLocal(new THREE.CylinderGeometry(0.035, 0.14, 1.05, 8)), ktex.fountainJet, 'kda_fountain_plume');
    centerPlume.position.set(0, 1.98, 0);
    fountainJetsGroup.add(centerPlume);
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const arc = makeMesh(trackLocal(new THREE.CylinderGeometry(0.025, 0.065, 0.98, 6)), ktex.fountainJet, `kda_fountain_arc_${i}`);
      arc.position.set(Math.cos(ang) * 0.38, 1.48, Math.sin(ang) * 0.38);
      arc.rotation.z = -Math.cos(ang) * 0.62;
      arc.rotation.x = Math.sin(ang) * 0.62;
      fountainArcs.push(arc);
      fountainJetsGroup.add(arc);
    }
    cwGrp.add(fountainJetsGroup);

    // 4 sculpted terracotta planters with multi-puff jasmine & bougainvillea shrubs
    const planterOffsets: Array<[number, number, boolean]> = [
      [-2.8, -7.2, true],
      [2.8, -7.2, false],
      [-2.8, 7.2, false],
      [2.8, 7.2, true],
    ];
    planterOffsets.forEach(([px, pz, isBoug], idx) => {
      const pGrp = new THREE.Group();
      pGrp.position.set(px, 0, pz);
      const pot = makeMesh(trackLocal(new THREE.CylinderGeometry(0.54, 0.38, 0.68, 10)), ktex.terracottaPot, `kda_cw_pot_${idx}`, castShadows);
      pot.position.y = 0.34;
      const rim = makeMesh(trackLocal(new THREE.CylinderGeometry(0.59, 0.56, 0.1, 10)), ktex.terracottaPot, `kda_cw_pot_rim_${idx}`);
      rim.position.y = 0.66;
      const bush = makeMesh(trackLocal(new THREE.IcosahedronGeometry(0.68, 1)), ktex.jasmineLeaf, `kda_cw_bush_${idx}`, castShadows);
      bush.position.set(0, 1.15, 0);
      const accent = makeMesh(
        trackLocal(new THREE.IcosahedronGeometry(0.38, 0)),
        isBoug ? ktex.bougainvilleaBloom : tex.ceilingPlaster,
        `kda_cw_bloom_${idx}`,
      );
      accent.position.set(0.24, 1.48, 0.18);
      pGrp.add(pot, rim, bush, accent);
      cwGrp.add(pGrp);
    });

    // 2 teak benches flanking the hauz (interactive, sittable!)
    const addCwBench = (id: string, lx: number, lz: number, localYaw: number) => {
      const bGrp = new THREE.Group();
      bGrp.name = id;
      bGrp.position.set(lx, 0, lz);
      bGrp.rotation.y = localYaw;
      const seatPlank = makeMesh(trackLocal(new THREE.BoxGeometry(1.75, 0.08, 0.52)), teakMat, `${id}_seat`, castShadows);
      seatPlank.position.set(0, 0.44, 0);
      const back = makeMesh(trackLocal(new THREE.BoxGeometry(1.75, 0.42, 0.07)), teakMat, `${id}_back`);
      back.position.set(0, 0.72, -0.22);
      for (const sx of [-0.74, 0.74]) {
        const leg = makeMesh(trackLocal(new THREE.BoxGeometry(0.09, 0.44, 0.48)), wroughtIronMat, `${id}_leg_${sx}`);
        leg.position.set(sx, 0.22, 0);
        bGrp.add(leg);
      }
      bGrp.add(seatPlank, back);
      cwGrp.add(bGrp);

      const cosY = Math.cos(cwFrame.yawRadians);
      const sinY = Math.sin(cwFrame.yawRadians);
      const wx = cwFrame.centerX + lx * cosY + lz * sinY;
      const wz = cwFrame.centerZ - lx * sinY + lz * cosY;
      const fdx = cwFrame.centerX - wx;
      const fdz = cwFrame.centerZ - wz;
      const fLen = Math.hypot(fdx, fdz) || 1;
      seats.push({
        id,
        label: 'Courtyard Hauz Teak Bench',
        seatKind: 'pew',
        openPrompt: 'Sit by the Fountain',
        actionLabel: 'Stand Up',
        group: bGrp,
        worldAnchor: { x: wx, y: KDA_COURTYARD_FLOOR_Y + 0.55, z: wz },
        seatWorldPos: { x: wx, y: KDA_COURTYARD_FLOOR_Y + 1.24, z: wz },
        lookAtWorldPos: { x: cwFrame.centerX, y: KDA_COURTYARD_FLOOR_Y + 1.35, z: cwFrame.centerZ },
        standReturnWorldPos: {
          x: wx + (fdx / fLen) * 1.15,
          y: KDA_COURTYARD_FLOOR_Y,
          z: wz + (fdz / fLen) * 1.15,
        },
      });
    };
    addCwBench('kda_cw_bench_north', 0, -4.4, 0);
    addCwBench('kda_cw_bench_south', 0, 4.4, Math.PI);

    // Stacked wholesale cloth bales & timber crates in courtyard corners
    const crate1 = makeMesh(trackLocal(createBoxGeometryWorldUV(1.25, 0.82, 1.05, 0.3)), teakMat, 'kda_cw_crate_1', castShadows);
    crate1.position.set(-2.2, 0.41, -5.8);
    crate1.rotation.y = 0.14;
    const bale1 = makeMesh(trackLocal(createBoxGeometryWorldUV(1.05, 0.62, 0.88, 0.3)), dtex.velvetCrimson, 'kda_cw_bale_1');
    bale1.position.set(-2.15, 1.13, -5.8);
    const crate2 = makeMesh(trackLocal(createBoxGeometryWorldUV(1.3, 0.78, 0.96, 0.3)), teakMat, 'kda_cw_crate_2', castShadows);
    crate2.position.set(2.1, 0.39, 5.6);
    crate2.rotation.y = -0.18;
    const bale2 = makeMesh(trackLocal(createBoxGeometryWorldUV(1.0, 0.58, 0.82, 0.3)), dtex.velvetEmerald, 'kda_cw_bale_2');
    bale2.position.set(2.1, 1.07, 5.6);
    cwGrp.add(crate1, bale1, crate2, bale2);

    // Overhead criss-crossing warm festoon bulbs above courtyard
    for (let s = -1; s <= 1; s++) {
      const zOff = s * 4.4;
      for (let b = 0; b < 5; b++) {
        const t = (b / 4) * 2 - 1;
        const bx = t * 3.5;
        const sag = (1 - t * t) * 0.42;
        const bulb = makeMesh(trackLocal(new THREE.SphereGeometry(0.085, 8, 6)), ktex.courtyardBulb, `kda_cw_bulb_${s}_${b}`);
        bulb.position.set(bx, 4.9 - sag, zOff);
        cwGrp.add(bulb);
      }
    }
    courtyardLight = new THREE.PointLight(0xffcb78, 22, 26, 1.35);
    courtyardLight.position.set(cwFrame.centerX, 4.9, cwFrame.centerZ);
    courtyardLight.castShadow = false;
    group.add(courtyardLight);
  }

  const syncLights = () => {
    for (const l of lights) {
      l.visible = lightsOn;
      l.intensity = lightsOn ? 16 + lastNight * 11 : 0;
    }
    if (courtyardLight) {
      courtyardLight.visible = lightsOn;
      courtyardLight.intensity = lightsOn ? 12 + lastNight * 18 : 0;
    }
    ktex.courtyardBulb.emissiveIntensity = lightsOn ? 0.85 + lastNight * 1.4 : 0.08;
    ktex.blueprintWallMap.emissiveIntensity = lightsOn ? 0.25 + lastNight * 0.35 : 0.04;
    rtex.neonWarm.emissiveIntensity = lightsOn ? 1.35 + lastNight * 0.75 : 0.08;
    rtex.neonCyan.emissiveIntensity = lightsOn ? 1.3 + lastNight * 0.75 : 0.08;
    lightSw.leverPivot.rotation.x = lightsOn ? -0.45 : 0.45;
  };
  syncLights();

  const lightSwitch: StPatricksParishLampRig = {
    id: 'kda_int_lights',
    label: 'KDA Lights & Courtyard Festoons',
    switchGroup: lightSw.swGrp,
    lanternGroups: [],
    pointLight: lights[0],
    glassMaterial: rtex.neonWarm,
    worldAnchor: { x: lightSw.sp.x + inX * 0.65, y: floorY + 1.35, z: lightSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => lightsOn,
    setOn: (on) => { lightsOn = on; syncLights(); },
    update: (nf) => { lastNight = Math.max(0, Math.min(1, nf)); syncLights(); },
  };

  const fanSwitch: StPatricksParishFanSwitchRig = {
    id: 'kda_fan_switch',
    label: 'KDA Ceiling Fans',
    switchGroup: fanSw.swGrp,
    worldAnchor: { x: fanSw.sp.x + inX * 0.65, y: floorY + 1.35, z: fanSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => fansOn,
    setOn: (on) => { fansOn = on; fanSw.leverPivot.rotation.x = on ? -0.45 : 0.45; },
  };
  fanSwitch.setOn(true);

  const fountainSwitch: StPatricksParishFanSwitchRig = {
    id: 'kda_fountain_switch',
    label: 'Courtyard Hauz Fountain Pump',
    switchGroup: fountainSw.swGrp,
    worldAnchor: { x: fountainSw.sp.x + inX * 0.65, y: floorY + 1.35, z: fountainSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => fountainOn,
    setOn: (on) => {
      fountainOn = on;
      fountainJetsGroup.visible = on;
      fountainSw.leverPivot.rotation.x = on ? -0.45 : 0.45;
    },
  };
  fountainSwitch.setOn(true);

  // 6. Wing RoomKit Context + Wing-local helper that guarantees every prop is inside outer & outside courtyard
  const furnGrp = new THREE.Group();
  furnGrp.name = 'kda_interior_furniture';
  group.add(furnGrp);

  const roomDoors: StPatricksParishDoorRig[] = [];
  const ceilingFans: StPatricksParishCeilingFanRig[] = [];
  const taps: StPatricksParishTapRig[] = [];
  const infoBoards: EmpressPlaqueRig[] = [];

  const ctx: ParishRoomKitContext = {
    safeId: 'kda',
    buildingLabel: 'KDA Building',
    clean,
    floorY,
    ceilY: roomCeilY,
    doorFaceYaw: eastDoor.yaw,
    toWorld,
    inDir: { x: inX, z: inZ },
    tanDir: { x: eastDoor.dirX, z: eastDoor.dirZ },
    furnGrp,
    materials: makeStubHeritageMats(teakMat, wroughtIronMat, agedBrassMat),
    tex,
    trackGeo: trackLocal,
    makeMesh,
    extraMaterials,
    roomDoors,
    ceilingFans,
    taps,
    seats,
    infoBoards,
    fansEnabledRef: () => fansOn,
    setChoirPiano: () => {},
  };

  const sctx: GadhiallyShopCtx = {
    kit: ctx,
    dtex,
    brass: agedBrassMat,
    iron: wroughtIronMat,
    lampGlass: rtex.neonWarm,
    plasterMat: trimMat,
  };

  // Helper to place a box strictly in a specific wing's world frame
  const addBoxAt = (
    name: string,
    wx: number,
    wz: number,
    yBase: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    yaw: number,
    uvScale = 0.4,
  ): THREE.Mesh | null => {
    if (!wingOk(wx, wz, 0.35, 0.35)) return null;
    const m = makeMesh(trackLocal(createBoxGeometryWorldUV(w, h, d, uvScale)), mat, name, false);
    m.position.set(wx, floorY + yBase + h * 0.5, wz);
    m.rotation.y = yaw;
    furnGrp.add(m);
    return m;
  };

  // Helper: place a textured wall display panel facing away from a backing wall
  const addWallDisplay = (name: string, wx: number, wz: number, yCenter: number, w: number, h: number, mat: THREE.Material, yaw: number) => {
    if (!wingOk(wx, wz, 0.28, 0.28)) return;
    const frame = makeMesh(trackLocal(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.08)), teakMat, `${name}_fr`);
    frame.position.set(wx, floorY + yCenter, wz);
    frame.rotation.y = yaw;
    const face = makeMesh(trackLocal(new THREE.PlaneGeometry(w, h)), mat, name);
    face.position.set(wx + Math.sin(yaw) * 0.048, floorY + yCenter, wz + Math.cos(yaw) * 0.048);
    face.rotation.y = yaw;
    furnGrp.add(frame, face);
  };

  const placeInWing = (
    door: KdaDoorSpec | null,
    along: number,
    depthIn: number,
  ): { x: number; z: number; u: number; dIn: number; ok: boolean } => {
    if (!door) return { x: 0, z: 0, u: 0, dIn: 0, ok: false };
    const x = door.centerX + door.dirX * along - door.outX * depthIn;
    const z = door.centerZ + door.dirZ * along - door.outZ * depthIn;
    const loc = worldToLocal(x, z);
    return { x, z, u: loc.u, dIn: loc.dIn, ok: wingOk(x, z, 0.52, 0.52) };
  };

  // --- A. EAST WING (Cloth Market / Somerset St, 8.27m deep — keep depth <= 6.2m!) ---
  const buildEastShop = (id: string, along: number, title: string, sub: string, bg: string, kind: 'drafting' | 'cloth' | 'tailor') => {
    const pBack = placeInWing(eastDoor, along, 5.4);
    const pMid = placeInWing(eastDoor, along, 3.6);
    const pFront = placeInWing(eastDoor, along, 2.2);
    if (!pMid.ok) return;

    addCeilingLamp(ctx, `${id}_lamp`, pMid.u, pMid.dIn, rtex.neonWarm, 'pendant');
    addCeilingFan(ctx, `${id}_fan`, pMid.u, pMid.dIn);

    const signMat = rtex.shopSign(title, sub, bg, '#e5bf6c', '#fff6e4');
    extraMaterials.push(signMat);
    if (pBack.ok) {
      addWallDisplay(`${id}_sign`, pBack.x, pBack.z, 3.35, 3.2, 0.58, signMat, eastDoor.yaw);
    }

    if (kind === 'drafting') {
      if (pBack.ok) {
        // Rolled ammonia-print blueprint rack
        addBoxAt(`${id}_rack`, pBack.x, pBack.z, 0, 2.2, 1.35, 0.55, teakMat, eastDoor.yaw);
        addWallDisplay(`${id}_bp`, pBack.x, pBack.z, 1.95, 2.0, 1.15, ktex.draftingSheet, eastDoor.yaw);
      }
      // Tilted drafting table w/ blueprint sheet
      addBoxAt(`${id}_dt_base`, pMid.x, pMid.z, 0, 1.9, 0.85, 0.82, wroughtIronMat, eastDoor.yaw);
      const top = addBoxAt(`${id}_dt_top`, pMid.x, pMid.z, 0.86, 2.05, 0.08, 1.05, ktex.draftingSheet, eastDoor.yaw);
      if (top) top.rotation.x = 0.28;
      if (pFront.ok) {
        addChair(ctx, `${id}_s1`, pFront.u - 0.65, pFront.dIn, Math.PI, { label: 'Drafting Stool' });
        addChair(ctx, `${id}_s2`, pFront.u + 0.65, pFront.dIn, Math.PI, { label: 'Drafting Stool' });
      }
    } else if (kind === 'cloth') {
      if (pBack.ok) {
        addBoxAt(`${id}_bolts`, pBack.x, pBack.z, 0, 3.2, 2.55, 0.55, ktex.clothBoltWall, eastDoor.yaw);
        addClothBoltRack(sctx, `${id}_rack`, pBack.u, pBack.dIn - 0.65, 2.0, 0);
      }
      addBoxAt(`${id}_counter`, pMid.x, pMid.z, 0, 2.8, 0.92, 0.68, dtex.darkTeak, eastDoor.yaw);
      addBoxAt(`${id}_yardstick`, pMid.x, pMid.z, 0.94, 0.92, 0.02, 0.05, agedBrassMat, eastDoor.yaw);
      addCashRegister(sctx, `${id}_reg`, pMid.u + 0.95, pMid.dIn, 0.92, 0);
      if (pFront.ok) {
        addBoxAt(`${id}_bale`, pFront.x + eastDoor.dirX * 1.4, pFront.z + eastDoor.dirZ * 1.4, 0, 0.88, 0.62, 0.72, dtex.velvetCrimson, eastDoor.yaw + 0.14);
      }
    } else {
      if (pBack.ok) {
        addBoxAt(`${id}_wool`, pBack.x, pBack.z, 0, 3.2, 2.55, 0.55, ktex.suitingWoolWall, eastDoor.yaw);
        addShawlRack(sctx, `${id}_shawls`, pBack.u + 1.9, pBack.dIn - 0.55, 0);
      }
      // Tailor mannequin torso on brass stand
      if (pFront.ok) {
        addBoxAt(`${id}_stand`, pFront.x - eastDoor.dirX * 1.3, pFront.z - eastDoor.dirZ * 1.3, 0, 0.42, 0.85, 0.42, agedBrassMat, eastDoor.yaw);
        addBoxAt(`${id}_torso`, pFront.x - eastDoor.dirX * 1.3, pFront.z - eastDoor.dirZ * 1.3, 0.86, 0.42, 0.64, 0.28, dtex.velvetEmerald, eastDoor.yaw);
      }
      addBoxAt(`${id}_cut`, pMid.x, pMid.z, 0, 2.6, 0.88, 0.92, teakMat, eastDoor.yaw);
      addBench(ctx, `${id}_bench`, pMid.u, pMid.dIn - 1.35, 1.55, 0, 'Tailor Fitting Bench');
    }
  };

  buildEastShop('kda_e_draft', -11.5, 'KARACHI DRAFTING & PRINTS', 'AMMONIA BLUEPRINTS · MAPS', '#1c3e5a', 'drafting');
  buildEastShop('kda_e_cloth', -5.2, 'AL-KARAM CLOTH HOUSE', 'POPLIN · VOILE · BOSKI', '#5a1f24', 'cloth');
  buildEastShop('kda_e_tailor', 8.5, 'SOMERSET SUITING & TAILORS', 'WOOL · SHERWANIS · FITTING', '#22382c', 'tailor');

  // Reception directory board just inside East Main Arcade
  const dirPt = placeInWing(eastDoor, 3.6, 1.6);
  if (dirPt.ok) {
    addInfoBoard(ctx, {
      id: 'kda_directory_board',
      u: dirPt.u,
      dIn: dirPt.dIn,
      yCenter: 1.85,
      w: 1.85,
      h: 1.18,
      localYaw: Math.PI,
      kind: 'noticeboard',
      title: 'KDA Building Directory',
      subtitle: 'Central Chowk & Ground-Floor Arcade',
      eraBadge: 'ESTABLISHED DEC 1957',
      body: [
        'Welcome to the Saddar civic & commercial block of the Karachi Development Authority. Use the side portals to step into the open-sky central chowk with its carved stone hauz fountain.',
        'North Wing hosts the Estate & Revenue Office, East Wing houses Drafting & Cloth Market shops, West Wing offers Zari, Drapes & Carpets, and South Wing features the Chai Corner & Washroom.',
      ],
      facts: [
        { label: 'North Wing', value: 'Estate & Revenue Office' },
        { label: 'East Wing', value: 'Drafting · Cloth · Tailors' },
        { label: 'West Wing', value: 'Zari · Drapes · Carpets' },
        { label: 'Courtyard', value: 'Open-Sky Hauz Fountain' },
      ],
    });
  }

  // --- B. WEST WING (Agiary St / Raja Ghazanfar Ali Rd, 10.66m deep) ---
  const buildWestShop = (id: string, along: number, title: string, sub: string, bg: string, kind: 'zari' | 'drapes' | 'rugs') => {
    if (!westDoor) return;
    const pBack = placeInWing(westDoor, along, 6.2);
    const pMid = placeInWing(westDoor, along, 3.8);
    const pFront = placeInWing(westDoor, along, 2.2);
    if (!pMid.ok) return;

    addCeilingLamp(ctx, `${id}_lamp`, pMid.u, pMid.dIn, rtex.neonWarm, 'pendant');
    addCeilingFan(ctx, `${id}_fan`, pMid.u, pMid.dIn);

    const signMat = rtex.shopSign(title, sub, bg, '#e5bf6c', '#fff6e4');
    extraMaterials.push(signMat);
    if (pBack.ok) {
      addWallDisplay(`${id}_sign`, pBack.x, pBack.z, 3.35, 3.2, 0.58, signMat, westDoor.yaw);
    }

    if (kind === 'zari') {
      if (pBack.ok) {
        addBoxAt(`${id}_wall`, pBack.x, pBack.z, 0, 3.4, 2.6, 0.55, ktex.zariBrocadeWall, westDoor.yaw);
      }
      addBoxAt(`${id}_case`, pMid.x, pMid.z, 0, 2.8, 0.92, 0.68, dtex.darkTeak, westDoor.yaw);
      addBoxAt(`${id}_glass`, pMid.x, pMid.z, 0.92, 2.74, 0.36, 0.62, dtex.glassCase, westDoor.yaw);
      if (pFront.ok) {
        addChair(ctx, `${id}_st1`, pFront.u - 0.7, pFront.dIn, Math.PI, { label: 'Zari Counter Stool' });
        addChair(ctx, `${id}_st2`, pFront.u + 0.7, pFront.dIn, Math.PI, { label: 'Zari Counter Stool' });
      }
    } else if (kind === 'drapes') {
      if (pBack.ok) {
        addBoxAt(`${id}_swags`, pBack.x, pBack.z, 0, 3.6, 2.8, 0.5, ktex.curtainSwagWall, westDoor.yaw);
      }
      addTable(ctx, `${id}_tbl`, pMid.u, pMid.dIn, 1.8, 0.85, 0, 'none');
      addBench(ctx, `${id}_bench`, pMid.u, pMid.dIn - 1.25, 1.6, 0, 'Drapery Viewing Bench');
    } else {
      if (pBack.ok) {
        addWallDisplay(`${id}_hang`, pBack.x, pBack.z, 1.85, 2.8, 2.0, ktex.kilimRugBokhara, westDoor.yaw);
      }
      addBoxAt(`${id}_podium`, pMid.x, pMid.z, 0, 2.8, 0.16, 2.1, ktex.kilimRugSindh, westDoor.yaw);
      addBoxAt(`${id}_rug_top`, pMid.x, pMid.z, 0.165, 2.35, 0.04, 1.75, ktex.kilimRugBokhara, westDoor.yaw);
      if (pFront.ok) {
        addBench(ctx, `${id}_bench`, pFront.u, pFront.dIn, 1.65, 0, 'Carpet Shop Bench');
      }
    }
  };

  buildWestShop('kda_w_zari', -9.8, 'BOHRI ZARI & BANARSI MART', 'GOLD GOTA · BRIDAL BROCADE', '#621a2d', 'zari');
  buildWestShop('kda_w_drapes', 7.2, 'AGIARY CURTAIN & DRAPES', 'JACQUARD · VELVET SWAGS', '#264446', 'drapes');
  buildWestShop('kda_w_rugs', 13.5, 'MEHRAN CARPET & RUG CO.', 'BOKHARA · SINDH KILIMS', '#5a2e1a', 'rugs');

  // --- C. NORTH WING (Bohra St, 10.86m deep) — KDA Estate, Allotment & Revenue Office ---
  if (northDoor) {
    const offMid = placeInWing(northDoor, -4.5, 5.2);
    const offBack = placeInWing(northDoor, -4.5, 8.1);
    const offWait = placeInWing(northDoor, 5.0, 4.6);
    if (offMid.ok) {
      addCeilingLamp(ctx, 'north_l1', offMid.u, offMid.dIn, rtex.neonCyan, 'pendant');
      addCeilingFan(ctx, 'north_f1', offMid.u, offMid.dIn);

      // Long public dealing counter w/ frosted glass divider & 3 brass service slots
      addBoxAt('kda_off_counter', offMid.x, offMid.z, 0, 4.4, 0.96, 0.72, teakMat, northDoor.yaw);
      addBoxAt('kda_off_glass', offMid.x, offMid.z, 0.96, 4.2, 0.78, 0.08, ktex.frostedGlass, northDoor.yaw);
      for (const sx of [-1.2, 0, 1.2]) {
        addBoxAt(
          `kda_off_slot_${sx}`,
          offMid.x + northDoor.dirX * sx,
          offMid.z + northDoor.dirZ * sx,
          1.0,
          0.56,
          0.26,
          0.11,
          agedBrassMat,
          northDoor.yaw,
        );
      }

      // Clerk desk behind counter w/ rotary phone & lease register
      const clerkPt = placeInWing(northDoor, -4.5, 6.6);
      if (clerkPt.ok) {
        addBoxAt('kda_clerk_desk', clerkPt.x, clerkPt.z, 0, 1.9, 0.78, 0.9, dtex.darkTeak, northDoor.yaw);
        addRotaryPhone(sctx, 'kda_clerk_phone', clerkPt.u + 0.45, clerkPt.dIn, 0.78, 0);
        addBoxAt('kda_ledger', clerkPt.x - northDoor.dirX * 0.45, clerkPt.z - northDoor.dirZ * 0.45, 0.78, 0.42, 0.06, 0.3, dtex.velvetCrimson, northDoor.yaw);
        addChair(ctx, 'kda_clerk_chair', clerkPt.u, clerkPt.dIn + 0.8, 0, { label: 'Estate Officer Chair' });
      }

      // 4 Tall olive-green steel government filing cabinets
      for (let ci = 0; ci < 4; ci++) {
        const fc = placeInWing(northDoor, -8.2 + ci * 0.78, 7.6);
        if (fc.ok) {
          addBoxAt(`kda_filing_${ci}`, fc.x, fc.z, 0, 0.68, 1.72, 0.62, ktex.filingCabinetOlive, northDoor.yaw);
        }
      }

      // Framed 1957 KDA Saddar master-plan blueprint wall map
      if (offBack.ok) {
        addWallDisplay('kda_master_plan_map', offBack.x, offBack.z, 2.05, 3.2, 1.95, ktex.blueprintWallMap, northDoor.yaw);
      }
    }

    if (offWait.ok) {
      addCeilingLamp(ctx, 'north_l2', offWait.u, offWait.dIn, rtex.neonWarm, 'pendant');
      addCeilingFan(ctx, 'north_f2', offWait.u, offWait.dIn);
      addWallClock(ctx, 'kda_off_clock', offWait.u, offWait.dIn + 2.2, 0);
      addBench(ctx, 'kda_wait_b1', offWait.u - 1.2, offWait.dIn, 1.9, 0, 'Waiting Bench (North)');
      addBench(ctx, 'kda_wait_b2', offWait.u + 1.2, offWait.dIn, 1.9, 0, 'Waiting Bench (South)');
      addPottedPlant(ctx, 'kda_off_plant', offWait.u + 2.8, offWait.dIn + 0.8);
      addInfoBoard(ctx, {
        id: 'kda_history_board',
        u: offWait.u - 2.6,
        dIn: offWait.dIn + 1.2,
        yCenter: 1.9,
        w: 1.95,
        h: 1.25,
        localYaw: 0,
        kind: 'map',
        title: '1957 KDA Master Plan & History',
        subtitle: 'Karachi Development Authority (est. Dec 1957)',
        eraBadge: 'SADDAR CIVIC ARCHIVE',
        body: [
          'Formed in December 1957 as the successor to the 1950 Karachi Improvement Trust, the KDA steered mid-century civic planning, allotment leases, and street-level markets across Karachi.',
          'This Saddar block blends colonial buff-limestone arcades and a ventilated open-sky chowk courtyard with mid-century concrete jali screens, chajjas, and government revenue offices.',
        ],
        facts: [
          { label: 'Established', value: 'December 1957' },
          { label: 'Predecessor', value: 'Karachi Improvement Trust (1950)' },
          { label: 'Courtyard', value: '178.5 m² Open-Sky Chowk' },
          { label: 'Storeys', value: '4 (16.34 m roof)' },
        ],
      });
    }
  }

  // --- D. SOUTH WING (Staff Chai Corner, Stairwell Landing & Ceramic-Tiled Public Washroom) ---
  const cwFrameRef = innerCleanRings.length > 0 ? computeOrientedFrameFromFootprint(innerCleanRings[0]) : null;
  if (cwFrameRef) {
    // Walk south of courtyard (toward Agiary St outer wall)
    const southPts = [
      { wx: cwFrameRef.centerX + 2.5, wz: cwFrameRef.centerZ + 12.2 },
      { wx: -90.5, wz: 196.2 },
      { wx: -86.5, wz: 194.2 },
    ];
    const chaiWorld = southPts.find((p) => wingOk(p.wx, p.wz, 1.0, 1.0));
    if (chaiWorld) {
      const cL = worldToLocal(chaiWorld.wx, chaiWorld.wz);
      addCeilingLamp(ctx, 'south_l', cL.u, cL.dIn, rtex.neonWarm, 'pendant');
      addCeilingFan(ctx, 'south_f', cL.u, cL.dIn);
      addTable(ctx, 'kda_chai_tbl', cL.u, cL.dIn, 1.45, 0.58, 0, 'none');
      // Hammered brass chai kettle on table
      addBoxAt('kda_chai_kettle', chaiWorld.wx, chaiWorld.wz, 0.76, 0.24, 0.26, 0.24, agedBrassMat, 0);
      addBench(ctx, 'kda_chai_b1', cL.u, cL.dIn - 1.0, 1.65, 0, 'Staff Chai Bench');
      addBench(ctx, 'kda_chai_b2', cL.u, cL.dIn + 1.0, 1.65, Math.PI, 'Staff Chai Bench');
      addWaterCooler(ctx, 'kda_water_cooler', cL.u - 2.1, cL.dIn, Math.PI * 0.5);

      // Heritage wood & iron stairwell rising toward upper civic galleries
      for (let st = 0; st < 7; st++) {
        addBoxAt(
          `kda_stair_${st}`,
          chaiWorld.wx + 3.6 + st * 0.34,
          chaiWorld.wz - 0.8,
          st * 0.22,
          0.36,
          0.22,
          1.45,
          teakMat,
          0,
        );
      }
    }

    // Ceramic-tiled Public Washroom in South-West wing corner
    const wcCandidates = [
      { wx: -96.5, wz: 196.8 },
      { wx: -94.0, wz: 195.8 },
      { wx: -84.0, wz: 192.5 },
    ];
    const wcWorld = wcCandidates.find((p) => wingOk(p.wx, p.wz, 0.9, 0.9));
    if (wcWorld) {
      const wL = worldToLocal(wcWorld.wx, wcWorld.wz);
      addWashroomZone(ctx, {
        id: 'kda_wc',
        u: wL.u,
        dIn: wL.dIn,
        w: 4.0,
        d: 4.2,
        stallCount: 2,
        sinkCount: 2,
        lampMat: rtex.neonCyan,
      });
    }
  }

  // Fallback washroom if synthetic test polygon didn't match South coordinates
  if (taps.length === 0) {
    const fb = placeInWing(eastDoor, 12.0, 4.2);
    if (fb.ok) {
      addWashroomZone(ctx, {
        id: 'kda_wc_fb',
        u: fb.u,
        dIn: fb.dIn,
        w: 3.6,
        d: 3.8,
        stallCount: 1,
        sinkCount: 2,
        lampMat: rtex.neonCyan,
      });
    }
  }

  const rig: KdaInteractiveRig = {
    doors: doorRigs,
    roomDoors,
    lightSwitch,
    fanSwitch,
    fountainSwitch,
    ceilingFans,
    taps,
    seats,
    infoBoards,
    textures: [
      ...tex.allTextures,
      ...dtex.allTextures,
      ...rtex.allTextures,
      ...ktex.ownedTextures,
    ],
    update: (nightFactor: number, elapsedSeconds = 0, dt = 0.016) => {
      lightSwitch.update(nightFactor);
      const step = Math.min(0.1, Math.max(0, dt));
      for (const fan of ceilingFans) {
        if (fan.isOn()) fan.pivot.rotation.y += fan.speedRadPerSec * step;
      }
      for (const tap of taps) {
        if (tap.isOn()) {
          tap.waterStream.scale.x = 0.88 + Math.sin(elapsedSeconds * 18) * 0.14;
          tap.waterStream.scale.z = 0.88 + Math.cos(elapsedSeconds * 21) * 0.14;
        }
      }
      if (fountainOn) {
        fountainJetsGroup.visible = true;
        const pulse = 0.9 + Math.sin(elapsedSeconds * 9.5) * 0.14;
        fountainJetsGroup.scale.set(1, pulse, 1);
        for (let i = 0; i < fountainArcs.length; i++) {
          fountainArcs[i].scale.y = 0.86 + Math.sin(elapsedSeconds * 11 + i * 1.4) * 0.16;
        }
        if (hauzWaterMesh) {
          hauzWaterMesh.position.y = 0.63 + Math.sin(elapsedSeconds * 3.8) * 0.008;
        }
      } else {
        fountainJetsGroup.visible = false;
      }
    },
  };

  return { group, rig, geometries, extraMaterials };
}
