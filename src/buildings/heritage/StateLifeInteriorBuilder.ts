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
  placeBox,
  placePlane,
  pointOk,
  type ParishRoomKitContext,
} from './StPatricksParishRoomKit';
import { createParishInteriorMaterials } from './StPatricksParishTextures';
import { createGadhiallyDetailMaterials } from './GadhiallyInteriorTextures';
import { createRainbowInteriorMaterials } from './RainbowInteriorTextures';
import { createStateLifeInteriorMaterials } from './StateLifeInteriorTextures';
import {
  addCashRegister,
  addClothBoltRack,
  addRotaryPhone,
  type GadhiallyShopCtx,
} from './GadhiallyShopProps';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  STATE_LIFE_GND_H,
  STATE_LIFE_PLINTH_H,
  type StateLifeDoorSpec,
} from './stateLifeDoors';
import type { HeritageMaterials } from './HeritageMaterials';

export interface StateLifeInteractiveRig {
  doors: StPatricksParishDoorRig[];
  roomDoors: StPatricksParishDoorRig[];
  lightSwitch: StPatricksParishLampRig;
  fanSwitch: StPatricksParishFanSwitchRig;
  elevatorSwitch: StPatricksParishFanSwitchRig;
  ceilingFans: StPatricksParishCeilingFanRig[];
  taps: StPatricksParishTapRig[];
  seats: StPatricksInteriorSeatRig[];
  infoBoards: EmpressPlaqueRig[];
  textures: THREE.Texture[];
  update: (nightFactor: number, elapsedSeconds?: number, dt?: number) => void;
}

export interface StateLifeInteriorBuildResult {
  group: THREE.Group;
  rig: StateLifeInteractiveRig;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
}

function makeStubHeritageMats(teak: THREE.Material, iron: THREE.Material, brass: THREE.Material): HeritageMaterials {
  return { gothicTimberLouver: teak, wroughtIron: iron, agedBrass: brass } as unknown as HeritageMaterials;
}

/**
 * Builds the hollow, walkable corporate concourse & commercial ground-floor arcade
 * inside State Life Building No. 11 (way/526498276):
 * - Grand Verde Terrazzo Corporate Atrium, State Life Central Zone Policy Desk & 4-Bay Lift Core
 * - 6 Walk-In Commercial Tenants: National Bank Branch, Zainab Leather Emporium,
 *   Victoria Optics & Clifton Watch House, Haroon Bespoke Tailors,
 *   Karachi Book Corner & Crescent Pharma, Fawara Chai & Bakery Corner
 * - Mezzanine Terrazzo Stairwell & Ceramic-Tiled Washroom w/ 2 working taps
 */
export function buildStateLifeHollowInterior(params: {
  clean: LocalPoint2D[];
  doors: StateLifeDoorSpec[];
  exteriorWallMat: THREE.Material;
  trimMat: THREE.Material;
  plinthMat: THREE.Material;
  emeraldMat: THREE.Material;
  bronzeMat: THREE.Material;
  steelMat: THREE.Material;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}): StateLifeInteriorBuildResult {
  const {
    clean,
    doors,
    exteriorWallMat,
    trimMat,
    plinthMat,
    emeraldMat,
    bronzeMat,
    steelMat,
    castShadows,
    trackGeo,
  } = params;

  const group = new THREE.Group();
  group.name = 'state_life_walkable_interior_shell';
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
  const stex = createStateLifeInteriorMaterials();
  const extraMaterials: THREE.Material[] = [
    ...tex.allMaterials,
    ...dtex.allMaterials,
    ...rtex.allMaterials,
    ...stex.allMaterials,
  ];

  const floorY = STATE_LIFE_PLINTH_H; // 0.42 m
  const ceilY = floorY + STATE_LIFE_GND_H; // 4.97 m
  const roomCeilY = ceilY - 0.16;
  const wallT = 0.44;

  const mainDoor = doors.find((d) => d.id === 'slb_door_east') ?? doors[0];
  const inX = -mainDoor.outX;
  const inZ = -mainDoor.outZ;
  const toWorld = (u: number, dIn: number) => ({
    x: mainDoor.centerX + mainDoor.dirX * u + inX * dIn,
    z: mainDoor.centerZ + mainDoor.dirZ * u + inZ * dIn,
  });
  const doorFaceYaw = mainDoor.yaw;

  // 1. Continuous Verde-Green & Cream Terrazzo Floor + Coffered Acoustic Ceiling
  const floorGeo = createExtrudedFootprintGeometry(clean, 0.06, { baseY: floorY - 0.03, uvScale: 0.2 });
  if (floorGeo) {
    group.add(makeMesh(trackLocal(floorGeo), stex.verdeTerrazzoFloor, 'slb_interior_floor', false));
  }
  const ceilGeo = createExtrudedFootprintGeometry(clean, 0.14, { baseY: roomCeilY - 0.02, uvScale: 0.2 });
  if (ceilGeo) {
    group.add(makeMesh(trackLocal(ceilGeo), tex.ceilingPlaster, 'slb_interior_ceiling', false));
  }

  // 2. Ground-Floor Perimeter Walls split cleanly around the 3 walkable portals
  const doorByEdge = new Map<number, StateLifeDoorSpec>();
  for (const d of doors) doorByEdge.set(d.edgeIndex, d);
  let signedArea = 0;
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const c = clean[(i + 1) % clean.length];
    signedArea += a.x * c.z - c.x * a.z;
  }
  const areaSign = signedArea >= 0 ? 1 : -1;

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
    dado = true,
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    const h = y1 - y0;
    if (len < 0.08 || h < 0.08) return;
    const yaw = Math.atan2(outX, outZ);
    const wMesh = makeMesh(
      trackLocal(createBoxGeometryWorldUV(len + 0.08, h, wallT, 0.18)),
      exteriorWallMat,
      name,
      castShadows,
    );
    wMesh.position.set(
      (ax + bx) * 0.5 - outX * (wallT * 0.5),
      y0 + h * 0.5,
      (az + bz) * 0.5 - outZ * (wallT * 0.5),
    );
    wMesh.rotation.y = yaw;
    group.add(wMesh);

    if (dado && len > 0.5 && y0 < roomCeilY - 0.2) {
      const lh = Math.min(roomCeilY, y1) - y0;
      const rep = Math.max(1, Math.round(len / 4.5));
      const lGeo = trackLocal(new THREE.PlaneGeometry(Math.max(0.2, len - 0.14), lh));
      const uv = lGeo.getAttribute('uv');
      if (uv && rep > 1) {
        for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, uv.getX(vi) * rep);
        uv.needsUpdate = true;
      }
      const lining = makeMesh(lGeo, stex.travertineDadoWall, `${name}_lining`, false);
      lining.position.set(
        (ax + bx) * 0.5 - outX * (wallT + 0.04),
        y0 + lh * 0.5,
        (az + bz) * 0.5 - outZ * (wallT + 0.04),
      );
      lining.rotation.y = yaw + Math.PI;
      group.add(lining);
    }
  };

  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const c = clean[(i + 1) % clean.length];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const outX = (dz / len) * areaSign;
    const outZ = (-dx / len) * areaSign;
    const d = doorByEdge.get(i);
    if (d) {
      addWallSeg(`slb_gwall_${i}_l`, a.x, a.z, d.pierLX, d.pierLZ, floorY, ceilY, outX, outZ);
      addWallSeg(`slb_gwall_${i}_r`, d.pierRX, d.pierRZ, c.x, c.z, floorY, ceilY, outX, outZ);
      addWallSeg(`slb_gwall_${i}_lintel`, d.pierLX, d.pierLZ, d.pierRX, d.pierRZ, floorY + d.doorHeight, ceilY, outX, outZ, false);
    } else {
      addWallSeg(`slb_gwall_${i}`, a.x, a.z, c.x, c.z, floorY, ceilY, outX, outZ);
    }
  }

  // 3. Granite Steps, Bronze-Framed Smoked Glass Double Doors & Fascia Plaques on all 3 portals
  const doorRigs: StPatricksParishDoorRig[] = [];
  for (const d of doors) {
    const root = new THREE.Group();
    root.name = `${d.id}_frame`;
    root.position.set(d.centerX, 0, d.centerZ);
    root.rotation.y = d.yaw;
    group.add(root);

    const stepCount = 3;
    const stepRun = d.stepRun / stepCount;
    const stepRise = d.plinthH / stepCount;
    for (let s = 0; s < stepCount; s++) {
      const sh = d.plinthH - s * stepRise;
      const step = makeMesh(
        trackLocal(createBoxGeometryWorldUV(d.doorWidth + 0.92 - s * 0.08, sh, stepRun + 0.08, 0.26)),
        plinthMat,
        `${d.id}_step_${s}`,
      );
      step.position.set(0, sh * 0.5, (s + 0.5) * stepRun);
      root.add(step);
    }
    for (const side of [-1, 1] as const) {
      const j = makeMesh(
        trackLocal(createBoxGeometryWorldUV(0.24, d.doorHeight + 0.14, wallT + 0.18, 0.3)),
        trimMat,
        `${d.id}_jamb_${side}`,
      );
      j.position.set(side * (d.doorWidth * 0.5 + 0.12), floorY + d.doorHeight * 0.5, -wallT * 0.5 + 0.04);
      root.add(j);
    }

    const signTitle = d.isMain
      ? 'STATE LIFE BUILDING NO. 11'
      : d.id === 'slb_door_north'
        ? 'ZAINAB MARKET ARCADE'
        : 'SADDAR SERVICE LOBBY';
    const signSub = d.isMain
      ? 'POLICY DESK · BANKING · OPTICS · TAILORS · LIFT CORE'
      : 'SHOPS · PHARMA · BOOK CORNER · CHAI & BAKERY';
    const signMat = rtex.shopSign(signTitle, signSub, '#0b3829', '#dfba60', '#f8f5ea');
    extraMaterials.push(signMat);
    const signMesh = makeMesh(
      trackLocal(new THREE.PlaneGeometry(Math.min(3.8, d.doorWidth + 0.4), 0.5)),
      signMat,
      `${d.id}_sign`,
    );
    signMesh.position.set(0, floorY + d.doorHeight + 0.38, 0.32);
    root.add(signMesh);

    const leafW = (d.doorWidth - 0.1) * 0.5;
    const leafH = d.doorHeight - 0.06;
    const leaves: StPatricksParishDoorRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${d.id}_leaf_${side < 0 ? 'l' : 'r'}`;
      pivot.position.set(side * (d.doorWidth * 0.5 - 0.03), floorY, -wallT * 0.55);
      const dir = -side;
      // Sleek bronze perimeter stile + smoked glass vision panel + push bar
      const rail = makeMesh(trackLocal(new THREE.BoxGeometry(leafW, leafH, 0.07)), bronzeMat, `${pivot.name}_fr`);
      rail.position.set(dir * leafW * 0.5, leafH * 0.5, 0);
      const glass = makeMesh(trackLocal(new THREE.BoxGeometry(leafW - 0.2, leafH - 0.28, 0.09)), dtex.glassCase, `${pivot.name}_gl`);
      glass.position.set(dir * leafW * 0.5, leafH * 0.52, 0);
      const bar = makeMesh(trackLocal(new THREE.BoxGeometry(leafW * 0.58, 0.06, 0.14)), emeraldMat, `${pivot.name}_bar`);
      bar.position.set(dir * leafW * 0.5, 1.04, 0.05);
      pivot.add(rail, glass, bar);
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
      worldAnchor: { x: d.centerX + d.outX * 1.25, y: floorY + 1.5, z: d.centerZ + d.outZ * 1.25 },
    });
  }

  // 4. Corporate Point Lights (castShadow = false) & Interactive Switches (Lights, Fans, Elevator Call)
  const lights: THREE.PointLight[] = [];
  const addFillAt = (wx: number, wz: number, col: number, intensity: number, dist: number) => {
    const l = new THREE.PointLight(col, intensity, dist, 1.35);
    l.position.set(wx, roomCeilY - 0.65, wz);
    l.castShadow = false;
    group.add(l);
    lights.push(l);
  };
  const addFill = (u: number, dIn: number, col: number, intensity: number, dist: number) => {
    const wp = toWorld(u, dIn);
    addFillAt(wp.x, wp.z, col, intensity, dist);
  };

  addFill(0, 7.5, 0xfff2d8, 28, 32);
  addFill(0, 17.0, 0xfff6e8, 24, 28);
  addFill(-16, 8.5, 0xffe8c0, 20, 26);
  addFill(16, 8.5, 0xffe8c0, 20, 26);
  addFill(-18, 24.5, 0xeef8ff, 20, 26);
  addFill(18, 24.5, 0xffe6bd, 20, 26);
  addFill(0, 27.5, 0xeaf4ff, 18, 24);

  const buildSwitch = (name: string, u: number, dIn: number, plateMat = bronzeMat) => {
    const sp = toWorld(u, dIn);
    const swGrp = new THREE.Group();
    swGrp.name = `slb_${name}`;
    swGrp.position.set(sp.x, floorY + 1.35, sp.z);
    swGrp.rotation.y = doorFaceYaw + Math.PI;
    const back = makeMesh(trackLocal(new THREE.BoxGeometry(0.18, 0.26, 0.06)), steelMat, `${swGrp.name}_bk`);
    const plate = makeMesh(trackLocal(new THREE.BoxGeometry(0.12, 0.2, 0.03)), plateMat, `${swGrp.name}_pl`);
    plate.position.z = 0.04;
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0, 0, 0.065);
    const lever = makeMesh(trackLocal(new THREE.BoxGeometry(0.03, 0.1, 0.04)), steelMat, `${swGrp.name}_lv`);
    lever.position.y = 0.03;
    leverPivot.add(lever);
    swGrp.add(back, plate, leverPivot);
    group.add(swGrp);
    return { swGrp, sp, leverPivot };
  };

  const lightSw = buildSwitch('light_switch', mainDoor.doorWidth * 0.5 + 0.48, wallT + 0.16);
  const fanSw = buildSwitch('fan_switch', -mainDoor.doorWidth * 0.5 - 0.48, wallT + 0.16);

  let lightsOn = true;
  let lastNight = 0.2;
  let fansOn = true;
  let elevatorCalled = false;

  const syncLights = () => {
    for (const l of lights) {
      l.visible = lightsOn;
      l.intensity = lightsOn ? 18 + lastNight * 12 : 0;
    }
    stex.stateLifeEmblemWall.emissiveIntensity = lightsOn ? 0.52 + lastNight * 0.65 : 0.08;
    stex.opticsEyeChart.emissiveIntensity = lightsOn ? 0.24 + lastNight * 0.35 : 0.04;
    rtex.neonWarm.emissiveIntensity = lightsOn ? 1.45 + lastNight * 0.75 : 0.1;
    rtex.neonCyan.emissiveIntensity = lightsOn ? 1.35 + lastNight * 0.75 : 0.1;
    lightSw.leverPivot.rotation.x = lightsOn ? -0.45 : 0.45;
  };
  syncLights();

  const lightSwitch: StPatricksParishLampRig = {
    id: 'slb_int_lights',
    label: 'State Life Atrium & Arcade Lights',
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
    id: 'slb_fan_switch',
    label: 'State Life Concourse Ceiling Fans',
    switchGroup: fanSw.swGrp,
    worldAnchor: { x: fanSw.sp.x + inX * 0.65, y: floorY + 1.35, z: fanSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => fansOn,
    setOn: (on) => { fansOn = on; fanSw.leverPivot.rotation.x = on ? -0.45 : 0.45; },
  };
  fanSwitch.setOn(true);

  // 5. RoomKit Context for Shared Furniture, Fans, Lamps, Washroom, Clock & Info Boards
  const furnGrp = new THREE.Group();
  furnGrp.name = 'state_life_interior_furniture';
  group.add(furnGrp);

  const roomDoors: StPatricksParishDoorRig[] = [];
  const ceilingFans: StPatricksParishCeilingFanRig[] = [];
  const taps: StPatricksParishTapRig[] = [];
  const seats: StPatricksInteriorSeatRig[] = [];
  const infoBoards: EmpressPlaqueRig[] = [];

  const ctx: ParishRoomKitContext = {
    safeId: 'slb',
    buildingLabel: 'State Life Building No. 11',
    clean,
    floorY,
    ceilY: roomCeilY,
    doorFaceYaw,
    toWorld,
    inDir: { x: inX, z: inZ },
    tanDir: { x: mainDoor.dirX, z: mainDoor.dirZ },
    furnGrp,
    materials: makeStubHeritageMats(dtex.darkTeak, steelMat, bronzeMat),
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

  const sc: GadhiallyShopCtx = {
    kit: ctx,
    dtex,
    brass: bronzeMat,
    iron: steelMat,
    lampGlass: rtex.neonWarm,
    plasterMat: trimMat,
  };

  // --- A. GRAND CORPORATE ATRIUM, POLICY DESK & 4-BAY LIFT CORE ---
  // Structural granite atrium columns flanking central spine
  for (const cu of [-6.5, 6.5]) {
    for (const cd of [6.8, 15.2, 23.0]) {
      if (pointOk(ctx, cu, cd, 0.8)) {
        placeBox(ctx, `col_${cu}_${cd}`, cu, cd, 0, 0.78, roomCeilY - floorY, 0.78, plinthMat, 0, 0.35);
        placeBox(ctx, `col_band_${cu}_${cd}`, cu, cd, 1.35, 0.84, 0.12, 0.84, emeraldMat);
      }
    }
  }

  // State Life Central Zone Policy & Claims Reception Desk
  addCeilingLamp(ctx, 'atrium_l1', 0, 8.2, rtex.neonWarm, 'pendant');
  addCeilingLamp(ctx, 'atrium_l2', 0, 14.5, rtex.neonCyan, 'pendant');
  addCeilingFan(ctx, 'atrium_f1', 0, 8.2);
  addCeilingFan(ctx, 'atrium_f2', 0, 14.5);

  placeBox(ctx, 'policy_desk_base', 0, 11.2, 0, 5.2, 0.96, 0.85, stex.darkGraniteCounter);
  placeBox(ctx, 'policy_desk_inlay', 0, 11.2, 0.48, 5.26, 0.12, 0.9, emeraldMat);
  placeBox(ctx, 'policy_desk_glass', 0, 11.2, 0.96, 4.9, 0.52, 0.06, stex.darkGlassPartition);
  addRotaryPhone(sc, 'policy_phone', -1.2, 11.2, 0.96, 0);
  addCashRegister(sc, 'policy_reg', 1.4, 11.2, 0.96, 0);
  addChair(ctx, 'policy_officer_ch', 0, 12.15, 0, { label: 'Zone Officer Chair' });
  addBench(ctx, 'policy_wait_l', -3.6, 8.4, 2.0, 0, 'Lobby Emerald Sofa (North)');
  addBench(ctx, 'policy_wait_r', 3.6, 8.4, 2.0, 0, 'Lobby Emerald Sofa (South)');
  addPottedPlant(ctx, 'atrium_palm_l', -5.4, 5.2);
  addPottedPlant(ctx, 'atrium_palm_r', 5.4, 5.2);

  // Atrium Backdrop Wall + Backlit "STATE LIFE INSURANCE CORP" Emblem
  placeBox(ctx, 'emblem_backdrop', 0, 14.8, 0, 6.2, roomCeilY - floorY, 0.42, trimMat);
  placePlane(ctx, 'emblem_face', 0, 14.56, 2.35, 5.2, 2.4, stex.stateLifeEmblemWall, Math.PI);
  addWallClock(ctx, 'atrium_clock', 3.6, 14.56, Math.PI);

  // 4-Bay Stainless Elevator Core (behind emblem wall) + Interactive Call Button
  placeBox(ctx, 'lift_core_wall', 0, 20.6, 0, 11.4, roomCeilY - floorY, 0.65, plinthMat);
  for (let lb = 0; lb < 4; lb++) {
    const lu = -4.05 + lb * 2.7;
    placeBox(ctx, `lift_door_${lb}`, lu, 20.22, 0, 1.85, 2.55, 0.12, stex.elevatorStainless);
    placePlane(ctx, `lift_ind_${lb}`, lu, 20.14, 2.88, 1.15, 0.42, stex.elevatorFloorPanel, Math.PI);
  }
  const elevCallSw = buildSwitch('elev_call_switch', 0, 20.18, emeraldMat);
  const elevatorSwitch: StPatricksParishFanSwitchRig = {
    id: 'slb_elev_call',
    label: 'State Life Tower Lift Call Panel',
    switchGroup: elevCallSw.swGrp,
    worldAnchor: {
      x: elevCallSw.sp.x + inX * 0.75,
      y: floorY + 1.35,
      z: elevCallSw.sp.z + inZ * 0.75,
    },
    defaultOn: false,
    isOn: () => elevatorCalled,
    setOn: (on) => {
      elevatorCalled = on;
      stex.elevatorFloorPanel.emissiveIntensity = on ? 1.85 : 0.65;
      elevCallSw.leverPivot.rotation.x = on ? -0.45 : 0.45;
    },
  };
  elevatorSwitch.setOn(false);

  // Concrete & Terrazzo Stairwell rising toward Mezzanine & Upper 9 Tower Floors
  for (let st = 0; st < 9; st++) {
    placeBox(ctx, `stair_${st}`, -7.4 - st * 0.36, 18.2, st * 0.22, 0.38, 0.22, 1.8, plinthMat);
  }

  // Corporate Directory & Heritage Info Boards
  addInfoBoard(ctx, {
    id: 'slb_directory_board',
    u: 4.8,
    dIn: 3.4,
    yCenter: 1.85,
    w: 2.0,
    h: 1.25,
    localYaw: Math.PI,
    kind: 'noticeboard',
    title: 'State Life Building No. 11 Directory',
    subtitle: 'Abdullah Haroon Road · Karachi Central Zone',
    eraBadge: '11-STOREY LANDMARK',
    body: [
      'Ground Concourse houses the Central Zone Policy & Claims Desk, 4-Bay High-Rise Elevator Core, National Bank Saddar Branch, Victoria Optics, Clifton Watch House, Haroon Tailors, Zainab Leather, Karachi Book Corner, Crescent Pharma & Fawara Chai Corner.',
      'Nine upper corporate tower storeys (levels 2–10) host insurance directorates, provincial commissions, and downtown commercial chambers.',
    ],
    facts: [
      { label: 'Atrium Spine', value: 'Policy Desk & 4-Bay Lifts' },
      { label: 'North Arcade', value: 'National Bank & Leather' },
      { label: 'East/South', value: 'Optics · Watches · Tailors' },
      { label: 'West Arcade', value: 'Books · Pharma · Chai Cafe' },
    ],
  });

  addInfoBoard(ctx, {
    id: 'slb_history_board',
    u: -4.8,
    dIn: 3.4,
    yCenter: 1.85,
    w: 2.0,
    h: 1.25,
    localYaw: Math.PI,
    kind: 'map',
    title: 'Architecture of State Life No. 11',
    subtitle: 'Victoria Road / Abdullah Haroon Road Heritage',
    eraBadge: 'SADDAR MODERNIST TOWER',
    body: [
      'Standing prominently beside Zainab Market north of Fawara Chowk, State Life Building No. 11 exemplifies late-20th-century Pakistani corporate modernism.',
      'Its broad 2-storey granite-and-travertine retail podium anchors busy Saddar street commerce while vertical precast brise-soleil fins shade the 9-storey office tower above.',
    ],
    facts: [
      { label: 'Location', value: 'Abdullah Haroon Rd, Saddar' },
      { label: 'Podium', value: '2 Storeys (~2,600 m²)' },
      { label: 'Tower', value: '9 Brise-Soleil Storeys' },
      { label: 'Total Height', value: '45+ m w/ Beacon Crown' },
    ],
  });

  // --- B. 6 FURNISHED GROUND-FLOOR RETAIL SHOWROOMS INSIDE THE CONCOURSE ---
  const addTenantSign = (id: string, u: number, dIn: number, yaw: number, title: string, sub: string, bg: string) => {
    const sm = rtex.shopSign(title, sub, bg, '#e2be68', '#faf6eb');
    extraMaterials.push(sm);
    placeBox(ctx, `${id}_sfr`, u, dIn, 3.05, 3.4, 0.62, 0.08, dtex.darkTeak, yaw);
    placePlane(ctx, `${id}_sign`, u, dIn - Math.cos(yaw) * 0.05, 3.05, 3.25, 0.54, sm, yaw + Math.PI);
  };

  // 1. National Bank Saddar Branch (North-East Bay)
  if (pointOk(ctx, -16, 6.2, 1.0)) {
    addCeilingLamp(ctx, 'bank_l', -16, 6.2, rtex.neonCyan, 'pendant');
    addCeilingFan(ctx, 'bank_f', -16, 6.2);
    addTenantSign('bank', -16, 9.2, 0, 'NATIONAL BANK BRANCH', 'ACCOUNTS · REMITTANCE · BILLS', '#113c29');
    placeBox(ctx, 'bank_ctr', -16, 6.8, 0, 4.6, 0.96, 0.72, stex.darkGraniteCounter);
    placePlane(ctx, 'bank_grille', -16, 6.44, 1.38, 4.4, 0.76, stex.bankTellerGrille, Math.PI);
    placePlane(ctx, 'bank_map', -16, 9.1, 1.75, 2.2, 1.5, stex.sindhCommercialMap, Math.PI);
    addCashRegister(sc, 'bank_reg', -14.8, 6.8, 0.96, 0);
    addBench(ctx, 'bank_bench', -16, 4.4, 1.9, 0, 'Bank Customer Bench');
  }

  // 2. Zainab Leather Emporium (North Wing)
  if (pointOk(ctx, -26, 9.5, 1.0)) {
    addCeilingLamp(ctx, 'leather_l', -26, 9.5, rtex.neonWarm, 'pendant');
    addCeilingFan(ctx, 'leather_f', -26, 9.5);
    addTenantSign('leather', -26, 12.6, 0, 'ZAINAB LEATHER EMPORIUM', 'JACKETS · BRIEFCASES · SADDLERY', '#3d2216');
    placeBox(ctx, 'leather_rack', -26, 12.4, 0, 3.8, 2.4, 0.55, stex.leatherRackDisplay);
    placeBox(ctx, 'leather_case', -26, 9.2, 0, 3.0, 0.92, 0.7, dtex.darkTeak);
    placeBox(ctx, 'leather_glass', -26, 9.2, 0.92, 2.92, 0.34, 0.62, dtex.glassCase);
    addChair(ctx, 'leather_st1', -26.8, 7.6, Math.PI, { label: 'Leather Shop Stool' });
    addChair(ctx, 'leather_st2', -25.2, 7.6, Math.PI, { label: 'Leather Shop Stool' });
  }

  // 3. Victoria Optics & Clifton Watch House (South-East Frontage)
  if (pointOk(ctx, 15.5, 6.0, 1.0)) {
    addCeilingLamp(ctx, 'optics_l', 15.5, 6.0, rtex.neonCyan, 'pendant');
    addCeilingFan(ctx, 'optics_f', 15.5, 6.0);
    addTenantSign('optics', 15.5, 9.0, 0, 'VICTORIA OPTICS & WATCHES', 'ZEISS LENSES · SWISS HOROLOGY', '#1b2d44');
    placePlane(ctx, 'optics_chart', 13.8, 8.92, 1.85, 1.55, 1.65, stex.opticsEyeChart, Math.PI);
    placePlane(ctx, 'watch_wall', 17.2, 8.92, 1.85, 2.1, 1.55, stex.watchVitrineDisplay, Math.PI);
    placeBox(ctx, 'optics_case', 15.5, 6.2, 0, 4.2, 0.92, 0.68, dtex.darkTeak);
    placeBox(ctx, 'optics_glass', 15.5, 6.2, 0.92, 4.1, 0.34, 0.6, dtex.glassCase);
    addChair(ctx, 'optics_st1', 14.5, 4.6, Math.PI, { label: 'Optician Fitting Stool' });
    addChair(ctx, 'optics_st2', 16.5, 4.6, Math.PI, { label: 'Watch Counter Stool' });
  }

  // 4. Haroon Bespoke Tailors (South Wing)
  if (pointOk(ctx, 25.5, 9.5, 1.0)) {
    addCeilingLamp(ctx, 'tailor_l', 25.5, 9.5, rtex.neonWarm, 'pendant');
    addCeilingFan(ctx, 'tailor_f', 25.5, 9.5);
    addTenantSign('tailor', 25.5, 12.6, 0, 'HAROON BESPOKE TAILORS', 'WOOL SUITING · SAFARI JACKETS', '#4a1c22');
    placeBox(ctx, 'tailor_wool', 25.5, 12.4, 0, 3.8, 2.4, 0.55, stex.tailorWoolWall);
    addClothBoltRack(sc, 'tailor_bolts', 24.4, 11.2, 2.0, 0);
    placeBox(ctx, 'tailor_cut', 25.5, 9.0, 0, 2.8, 0.88, 0.95, dtex.darkTeak);
    placeBox(ctx, 'tailor_yard', 25.5, 9.0, 0.9, 0.95, 0.02, 0.05, bronzeMat);
    addBench(ctx, 'tailor_bench', 25.5, 7.2, 1.6, 0, 'Tailor Fitting Bench');
  }

  // 5. Karachi Book Corner & Crescent Pharma (West-North Wing)
  if (pointOk(ctx, -18, 25.0, 1.0)) {
    addCeilingLamp(ctx, 'book_l', -18, 25.0, rtex.neonWarm, 'pendant');
    addCeilingFan(ctx, 'book_f', -18, 25.0);
    addTenantSign('books', -18, 28.0, 0, 'KARACHI BOOKS & CRESCENT PHARMA', 'LAW VOLUMES · 24HR DISPENSARY', '#183838');
    placeBox(ctx, 'book_shelf', -19.8, 27.8, 0, 2.8, 2.45, 0.55, stex.bookShelvesWall);
    placeBox(ctx, 'pharma_rack', -16.2, 27.8, 0, 2.8, 2.45, 0.55, stex.pharmaDispensaryWall);
    placeBox(ctx, 'pharma_ctr', -18, 24.8, 0, 4.4, 0.94, 0.68, dtex.darkTeak);
    placeBox(ctx, 'pharma_glass', -18, 24.8, 0.94, 4.3, 0.32, 0.6, dtex.glassCase);
    addChair(ctx, 'book_stool', -19.4, 23.2, Math.PI, { label: 'Bookshop Reading Stool' });
  }

  // 6. Fawara Chai & Bakery Corner (West-South Wing)
  if (pointOk(ctx, 18, 25.0, 1.0)) {
    addCeilingLamp(ctx, 'chai_l', 18, 25.0, rtex.neonWarm, 'pendant');
    addCeilingFan(ctx, 'chai_f', 18, 25.0);
    addTenantSign('chai', 18, 28.0, 0, 'FAWARA CHAI & BAKERY', 'CARDAMOM CHAI · PATTIES · CAKES', '#5a3016');
    placeBox(ctx, 'bakery_case', 18, 27.6, 0, 3.6, 1.45, 0.72, stex.bakeryPastryCase);
    placeBox(ctx, 'chai_ctr', 18, 25.2, 0, 3.8, 0.92, 0.72, stex.darkGraniteCounter);
    placeBox(ctx, 'chai_samovar', 16.8, 25.2, 0.94, 0.36, 0.58, 0.36, bronzeMat);
    addTable(ctx, 'chai_t1', 17.2, 22.8, 1.35, 0.72, 0, 'none');
    addBench(ctx, 'chai_b1', 17.2, 21.8, 1.5, 0, 'Fawara Cafe Bench');
    addWaterCooler(ctx, 'chai_cooler', 20.6, 25.2, -Math.PI * 0.5);
  }

  // --- C. CERAMIC-TILED EXECUTIVE & PUBLIC WASHROOM CORE (West Core) ---
  addWashroomZone(ctx, {
    id: 'slb_wc',
    u: 6.5,
    dIn: 27.2,
    w: 4.4,
    d: 4.6,
    stallCount: 2,
    sinkCount: 2,
    lampMat: rtex.neonCyan,
  });

  const rig: StateLifeInteractiveRig = {
    doors: doorRigs,
    roomDoors,
    lightSwitch,
    fanSwitch,
    elevatorSwitch,
    ceilingFans,
    taps,
    seats,
    infoBoards,
    textures: [
      ...tex.allTextures,
      ...dtex.allTextures,
      ...rtex.allTextures,
      ...stex.ownedTextures,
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
      if (elevatorCalled) {
        stex.elevatorFloorPanel.emissiveIntensity = 1.65 + Math.sin(elapsedSeconds * 6.0) * 0.45;
      }
    },
  };

  return { group, rig, geometries, extraMaterials };
}
