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
  placeFloorPatch,
  pointOk,
  type ParishRoomKitContext,
} from './StPatricksParishRoomKit';
import { createParishInteriorMaterials } from './StPatricksParishTextures';
import { createGadhiallyDetailMaterials } from './GadhiallyInteriorTextures';
import { createRainbowInteriorMaterials } from './RainbowInteriorTextures';
import { createNoorBhoyInteriorMaterials } from './NoorBhoyInteriorTextures';
import {
  addCashRegister,
  addClothBoltRack,
  addFramedArt,
  addRotaryPhone,
  addShawlRack,
  type GadhiallyShopCtx,
} from './GadhiallyShopProps';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  NOOR_BHOY_GND_H,
  NOOR_BHOY_PLINTH_H,
  type NoorBhoyDoorSpec,
} from './noorBhoyDoors';
import type { HeritageMaterials } from './HeritageMaterials';

export interface NoorBhoyInteractiveRig {
  doors: StPatricksParishDoorRig[];
  roomDoors: StPatricksParishDoorRig[];
  lightSwitch: StPatricksParishLampRig;
  fanSwitch: StPatricksParishFanSwitchRig;
  ceilingFans: StPatricksParishCeilingFanRig[];
  taps: StPatricksParishTapRig[];
  seats: StPatricksInteriorSeatRig[];
  infoBoards: EmpressPlaqueRig[];
  textures: THREE.Texture[];
  update: (nightFactor: number, elapsedSeconds?: number, dt?: number) => void;
}

export interface NoorBhoyInteriorBuildResult {
  group: THREE.Group;
  rig: NoorBhoyInteractiveRig;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
}

function makeStubHeritageMats(teak: THREE.Material, iron: THREE.Material, brass: THREE.Material): HeritageMaterials {
  return { gothicTimberLouver: teak, wroughtIron: iron, agedBrass: brass } as unknown as HeritageMaterials;
}

/**
 * Builds the hollow, walkable, historically grounded 1912 Bohri Bazaar ground floor
 * inside Noor Bhoy & Sons Building (way/757521078):
 * - Grand Encaustic-Tiled Central Arcade & Munshi Reception Desk + Heritage Stairwell
 * - 6 Walk-In Heritage Shops (Noorbhoy Dawakhana, Bohri Brassware Emporium,
 *   Jafferjee Silk & Cloth, Frere Attar House, Karachi Spice & Tea, Preedy Hardware & Tools)
 * - North Wing Saifi Book, Ledger & 1912 Deed Office
 * - South Wing Chai Verandah & Ceramic-Tiled Public Washroom w/ interactive running taps
 */
export function buildNoorBhoyHollowInterior(params: {
  clean: LocalPoint2D[];
  doors: NoorBhoyDoorSpec[];
  exteriorWallMat: THREE.Material;
  trimMat: THREE.Material;
  plinthMat: THREE.Material;
  wroughtIronMat: THREE.Material;
  agedBrassMat: THREE.Material;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}): NoorBhoyInteriorBuildResult {
  const { clean, doors, exteriorWallMat, trimMat, plinthMat, wroughtIronMat, agedBrassMat, castShadows, trackGeo } = params;

  const group = new THREE.Group();
  group.name = 'noor_bhoy_walkable_interior_shell';
  const geometries: THREE.BufferGeometry[] = [];
  const trackLocal = <T extends THREE.BufferGeometry>(g: T): T => { geometries.push(g); return trackGeo(g); };
  const makeMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast = false): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  const tex = createParishInteriorMaterials();
  const dtex = createGadhiallyDetailMaterials();
  const rtex = createRainbowInteriorMaterials();
  const nbtex = createNoorBhoyInteriorMaterials();
  const extraMaterials: THREE.Material[] = [
    ...tex.allMaterials,
    ...dtex.allMaterials,
    ...rtex.allMaterials,
    ...nbtex.allMaterials,
  ];

  const floorY = NOOR_BHOY_PLINTH_H;
  const ceilY = floorY + NOOR_BHOY_GND_H; // 5.15 m
  const roomCeilY = ceilY - 0.16;
  const wallT = 0.46;

  const primaryDoor = doors[0];
  const northDoor = doors[1] ?? null;
  const southDoor = doors[2] ?? null;
  const inX = -primaryDoor.outX;
  const inZ = -primaryDoor.outZ;
  const toWorld = (u: number, dIn: number) => ({
    x: primaryDoor.centerX + primaryDoor.dirX * u + inX * dIn,
    z: primaryDoor.centerZ + primaryDoor.dirZ * u + inZ * dIn,
  });
  const worldToLocal = (wx: number, wz: number) => {
    const dx = wx - primaryDoor.centerX;
    const dz = wz - primaryDoor.centerZ;
    return {
      u: dx * primaryDoor.dirX + dz * primaryDoor.dirZ,
      dIn: dx * inX + dz * inZ,
    };
  };
  const doorFaceYaw = primaryDoor.yaw;

  // 1. Floor & ceiling slabs strictly along exact 21-vertex U-shaped polygon
  const floorGeo = createExtrudedFootprintGeometry(clean, 0.06, { baseY: floorY - 0.03, uvScale: 0.22 });
  if (floorGeo) group.add(makeMesh(trackLocal(floorGeo), nbtex.encausticTile, 'nb_interior_floor', false));
  const ceilGeo = createExtrudedFootprintGeometry(clean, 0.14, { baseY: roomCeilY - 0.02, uvScale: 0.22 });
  if (ceilGeo) group.add(makeMesh(trackLocal(ceilGeo), tex.ceilingPlaster, 'nb_interior_ceiling', false));

  // 2. Hollow perimeter ground-floor walls split cleanly around all 3 entrance portals
  const doorByEdge = new Map<number, NoorBhoyDoorSpec>();
  for (const d of doors) doorByEdge.set(d.edgeIndex, d);
  let signedArea = 0;
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i], c = clean[(i + 1) % clean.length];
    signedArea += a.x * c.z - c.x * a.z;
  }
  const areaSign = signedArea >= 0 ? 1 : -1;

  const addWallSeg = (name: string, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, outX: number, outZ: number, dado = true) => {
    const len = Math.hypot(bx - ax, bz - az), h = y1 - y0;
    if (len < 0.08 || h < 0.08) return;
    const yaw = Math.atan2(outX, outZ);
    const wMesh = makeMesh(trackLocal(createBoxGeometryWorldUV(len + 0.08, h, wallT, 0.18)), exteriorWallMat, name, castShadows);
    wMesh.position.set((ax + bx) * 0.5 - outX * (wallT * 0.5), y0 + h * 0.5, (az + bz) * 0.5 - outZ * (wallT * 0.5));
    wMesh.rotation.y = yaw;
    group.add(wMesh);
    if (dado && len > 0.4 && y0 < roomCeilY - 0.2) {
      const lh = Math.min(roomCeilY, y1) - y0;
      const rep = Math.max(1, Math.round(len / 4.2));
      const lGeo = trackLocal(new THREE.PlaneGeometry(Math.max(0.2, len - 0.12), lh));
      const uv = lGeo.getAttribute('uv');
      if (uv && rep > 1) { for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, uv.getX(vi) * rep); uv.needsUpdate = true; }
      const lining = makeMesh(lGeo, nbtex.sageDadoWall, `${name}_lining`, false);
      lining.position.set((ax + bx) * 0.5 - outX * (wallT + 0.045), y0 + lh * 0.5, (az + bz) * 0.5 - outZ * (wallT + 0.045));
      lining.rotation.y = yaw + Math.PI;
      group.add(lining);
    }
  };
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i], c = clean[(i + 1) % clean.length];
    const dx = c.x - a.x, dz = c.z - a.z, len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const outX = (dz / len) * areaSign, outZ = (-dx / len) * areaSign;
    const d = doorByEdge.get(i);
    if (d) {
      addWallSeg(`nb_gwall_${i}_l`, a.x, a.z, d.pierLX, d.pierLZ, floorY, ceilY, outX, outZ);
      addWallSeg(`nb_gwall_${i}_r`, d.pierRX, d.pierRZ, c.x, c.z, floorY, ceilY, outX, outZ);
      addWallSeg(`nb_gwall_${i}_lintel`, d.pierLX, d.pierLZ, d.pierRX, d.pierRZ, floorY + d.doorHeight, ceilY, outX, outZ, false);
    } else {
      addWallSeg(`nb_gwall_${i}`, a.x, a.z, c.x, c.z, floorY, ceilY, outX, outZ);
    }
  }

  // 3. Basalt steps, double teak & brass heritage doors, and carved signboards on all 3 portals
  const doorRigs: StPatricksParishDoorRig[] = [];
  for (const d of doors) {
    const root = new THREE.Group();
    root.name = `${d.id}_frame`;
    root.position.set(d.centerX, 0, d.centerZ);
    root.rotation.y = d.yaw;
    group.add(root);

    const stepCount = 3, stepRun = d.stepRun / stepCount, stepRise = d.plinthH / stepCount;
    for (let s = 0; s < stepCount; s++) {
      const sh = d.plinthH - s * stepRise;
      const step = makeMesh(
        trackLocal(createBoxGeometryWorldUV(d.doorWidth + 0.9 - s * 0.08, sh, stepRun + 0.08, 0.26)),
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
      ? 'NOOR BHOY & SONS — EST. 1912'
      : d.id.includes('north')
        ? 'FRERE RD ARCADE ENTRY'
        : 'BOHRI BAZAAR SOUTH ENTRY';
    const signSub = d.isMain
      ? 'DAWAKHANA · BRASSWARE · SILK · ATTAR · HARDWARE'
      : 'LEDGER OFFICE · CHAI VERANDAH · WASHROOM';
    const signMat = rtex.shopSign(signTitle, signSub, '#382319', '#dfba68', '#fbf0d8');
    extraMaterials.push(signMat);
    const signMesh = makeMesh(trackLocal(new THREE.PlaneGeometry(Math.min(3.5, d.doorWidth + 0.35), 0.52)), signMat, `${d.id}_sign`);
    signMesh.position.set(0, floorY + d.doorHeight + 0.44, 0.32);
    root.add(signMesh);

    const leafW = (d.doorWidth - 0.1) * 0.5, leafH = d.doorHeight - 0.06;
    const leaves: StPatricksParishDoorRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${d.id}_leaf_${side < 0 ? 'l' : 'r'}`;
      pivot.position.set(side * (d.doorWidth * 0.5 - 0.03), floorY, -wallT * 0.55);
      const dir = -side;
      const panel = makeMesh(trackLocal(new THREE.BoxGeometry(leafW, leafH, 0.09)), nbtex.antiqueTeakPanel, `${pivot.name}_pl`);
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
      worldAnchor: { x: d.centerX + d.outX * 1.25, y: floorY + 1.5, z: d.centerZ + d.outZ * 1.25 },
    });
  }

  // 4. Warm colonial point lights (castShadow = false) & interactive brass switches
  const lights: THREE.PointLight[] = [];
  const addFillAt = (wx: number, wz: number, col: number, intensity: number, dist: number) => {
    const l = new THREE.PointLight(col, intensity, dist, 1.38);
    l.position.set(wx, roomCeilY - 0.72, wz);
    l.castShadow = false;
    group.add(l);
    lights.push(l);
  };
  const addFill = (u: number, dIn: number, col: number, intensity: number, dist: number) => {
    const wp = toWorld(u, dIn);
    addFillAt(wp.x, wp.z, col, intensity, dist);
  };
  addFill(0, 6.2, 0xffe8bd, 24, 28);
  addFill(-8.0, 4.0, 0xfff0d4, 18, 22);
  addFill(8.0, 4.0, 0xffd9a0, 18, 22);
  addFill(-8.5, 11.2, 0xffead0, 18, 20);
  addFill(0, 11.2, 0xfff2dc, 18, 20);
  addFill(8.5, 11.2, 0xe8f4ff, 18, 20);
  if (northDoor) addFillAt(northDoor.centerX - northDoor.outX * 4.5, northDoor.centerZ - northDoor.outZ * 4.5, 0xffe4b8, 18, 22);
  if (southDoor) addFillAt(southDoor.centerX - southDoor.outX * 4.5, southDoor.centerZ - southDoor.outZ * 4.5, 0xffe4b8, 18, 22);

  const buildSwitch = (name: string, u: number, dIn: number) => {
    const sp = toWorld(u, dIn);
    const swGrp = new THREE.Group();
    swGrp.name = `nb_${name}`;
    swGrp.position.set(sp.x, floorY + 1.35, sp.z);
    swGrp.rotation.y = doorFaceYaw + Math.PI;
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
  const lightSw = buildSwitch('light_switch', primaryDoor.doorWidth * 0.5 + 0.42, wallT + 0.12);
  const fanSw = buildSwitch('fan_switch', -primaryDoor.doorWidth * 0.5 - 0.42, wallT + 0.12);

  let lightsOn = true, lastNight = 0.2;
  const syncLights = () => {
    for (const l of lights) { l.visible = lightsOn; l.intensity = lightsOn ? 16 + lastNight * 11 : 0; }
    nbtex.attarShowcase.emissiveIntensity = lightsOn ? 0.35 + lastNight * 0.45 : 0.05;
    rtex.neonWarm.emissiveIntensity = lightsOn ? 1.4 + lastNight * 0.8 : 0.08;
    rtex.neonCyan.emissiveIntensity = lightsOn ? 1.3 + lastNight * 0.8 : 0.08;
    lightSw.leverPivot.rotation.x = lightsOn ? -0.45 : 0.45;
  };
  syncLights();

  const lightSwitch: StPatricksParishLampRig = {
    id: 'noor_bhoy_int_lights',
    label: 'Noor Bhoy Arcade Lights',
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

  let fansOn = true;
  const fanSwitch: StPatricksParishFanSwitchRig = {
    id: 'noor_bhoy_fan_switch',
    label: 'Noor Bhoy Ceiling Fans',
    switchGroup: fanSw.swGrp,
    worldAnchor: { x: fanSw.sp.x + inX * 0.65, y: floorY + 1.35, z: fanSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => fansOn,
    setOn: (on) => { fansOn = on; fanSw.leverPivot.rotation.x = on ? -0.45 : 0.45; },
  };
  fanSwitch.setOn(true);

  // 5. Furnish Bohri Bazaar arcade, 6 heritage shops, North Office, South Chai Verandah & Washroom
  const furnGrp = new THREE.Group();
  furnGrp.name = 'noor_bhoy_interior_furniture';
  group.add(furnGrp);

  const roomDoors: StPatricksParishDoorRig[] = [];
  const ceilingFans: StPatricksParishCeilingFanRig[] = [];
  const taps: StPatricksParishTapRig[] = [];
  const seats: StPatricksInteriorSeatRig[] = [];
  const infoBoards: EmpressPlaqueRig[] = [];

  const ctx: ParishRoomKitContext = {
    safeId: 'nb',
    buildingLabel: 'Noor Bhoy & Sons Building',
    clean,
    floorY,
    ceilY: roomCeilY,
    doorFaceYaw,
    toWorld,
    inDir: { x: inX, z: inZ },
    tanDir: { x: primaryDoor.dirX, z: primaryDoor.dirZ },
    furnGrp,
    materials: makeStubHeritageMats(nbtex.antiqueTeakPanel, wroughtIronMat, agedBrassMat),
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
    brass: agedBrassMat,
    iron: wroughtIronMat,
    lampGlass: rtex.neonWarm,
    plasterMat: trimMat,
  };

  const placeAt = (name: string, u: number, dIn: number, y: number, yaw: number, obj: THREE.Object3D) => {
    const wp = toWorld(u, dIn);
    obj.name = `nb_${name}`;
    obj.position.set(wp.x, floorY + y, wp.z);
    obj.rotation.y = doorFaceYaw + yaw;
    furnGrp.add(obj);
  };
  const addSign = (name: string, u: number, dIn: number, w: number, yaw: number, title: string, sub: string, bg: string, border: string, accent: string) => {
    const mat = rtex.shopSign(title, sub, bg, border, accent);
    extraMaterials.push(mat);
    placeAt(`sign_${name}`, u, dIn, 3.05, yaw, makeMesh(trackLocal(new THREE.BoxGeometry(w, 0.52, 0.08)), mat, `nb_sign_${name}`));
  };
  const addRack = (name: string, u: number, dIn: number, w: number, yaw: number, mat: THREE.Material) => {
    if (!pointOk(ctx, u, dIn, 0.35)) return;
    const g = new THREE.Group();
    const bx = makeMesh(trackLocal(new THREE.BoxGeometry(w, 2.38, 0.42)), nbtex.antiqueTeakPanel, `${name}_b`);
    bx.position.y = 1.19;
    const fc = makeMesh(trackLocal(new THREE.PlaneGeometry(w - 0.14, 2.18)), mat, `${name}_f`);
    fc.position.set(0, 1.19, 0.216);
    g.add(bx, fc);
    placeAt(name, u, dIn, 0, yaw, g);
  };

  // --- A. Grand Central Bohri Bazaar Arcade Corridor, Munshi Desk & Heritage Stairwell ---
  placeFloorPatch(ctx, 'arcade_runner', 0, 7.2, 26.0, 4.2, dtex.arcadeTileFloor, 0.014);
  for (const u of [-8.0, 0, 8.0]) {
    if (pointOk(ctx, u, 7.2, 0.8)) {
      addCeilingLamp(ctx, `corr_l_${u}`, u, 7.2, rtex.neonWarm, 'pendant');
      addCeilingFan(ctx, `corr_f_${u}`, u, 7.2);
    }
  }
  addTable(ctx, 'munshi_desk', 0, 8.2, 2.8, 0.88, Math.PI, 'banker');
  addCashRegister(sc, 'munshi_reg', -0.82, 8.2, Math.PI, 0.8);
  addRotaryPhone(sc, 'munshi_phone', 0.82, 8.2, 0.8, Math.PI);
  addChair(ctx, 'munshi_chair', 0, 9.0, Math.PI, { label: 'Munshi Clerk Chair' });
  addBench(ctx, 'lobby_b_l', -3.0, 6.2, 1.9, Math.PI * 0.5, 'Arcade Teak Bench');
  addBench(ctx, 'lobby_b_r', 3.0, 6.2, 1.9, -Math.PI * 0.5, 'Arcade Teak Bench');
  addPottedPlant(ctx, 'ent_l', -2.1, 2.1);
  addPottedPlant(ctx, 'ent_r', 2.1, 2.1);
  addInfoBoard(ctx, {
    id: 'directory',
    u: -2.6,
    dIn: 8.6,
    yCenter: 1.72,
    w: 2.0,
    h: 1.25,
    localYaw: 0,
    kind: 'noticeboard',
    title: 'Noor Bhoy & Sons Directory',
    subtitle: 'Historic 1912 Saddar Sandstone Mercantile House',
    eraBadge: 'EST. 1912 • BOHRI BAZAAR',
    body: [
      'Built in 1912 from warm honey Gizri sandstone, Noor Bhoy & Sons stands at the heart of Bohri Bazaar with dual copper-domed corner cupolas and a clock dial.',
      'Explore six walk-in shops, the North Wing Book & Ledger Office, the South Wing Chai Verandah, and the ceramic-tiled public washroom.',
    ],
    facts: [
      { label: 'Ground Floor', value: '6 Shops + Office + Verandah' },
      { label: 'Architecture', value: '4-Storey Gizri Sandstone' },
      { label: 'Entrances', value: 'Bohra St • Frere Rd • South' },
    ],
  });
  // Heritage wooden stairwell rising at center-rear
  const stairGrp = new THREE.Group();
  for (let s = 0; s < 10; s++) {
    const tread = makeMesh(trackLocal(new THREE.BoxGeometry(1.9, 0.16, 0.34)), nbtex.antiqueTeakPanel, `nb_st_${s}`);
    tread.position.set(0, 0.16 + s * 0.24, -1.0 + s * 0.28);
    stairGrp.add(tread);
  }
  const railL = makeMesh(trackLocal(new THREE.BoxGeometry(0.08, 0.08, 3.1)), nbtex.hammeredBrass, 'nb_rl');
  railL.position.set(-0.92, 1.95, 0.35); railL.rotation.x = -0.68;
  const railR = railL.clone(); railR.position.x = 0.92;
  stairGrp.add(railL, railR);
  if (pointOk(ctx, 0, 12.6, 1.0)) placeAt('stairwell', 0, 12.6, 0, 0, stairGrp);

  // --- B. Shop 1: NOORBHOY DAWAKHANA (Front Left) ---
  placeBox(ctx, 'div_dawa', -4.5, 2.75, 1.6, 0.14, 3.2, 4.1, nbtex.sageDadoWall);
  addSign('dawa', -7.6, 4.95, 3.6, Math.PI, 'NOORBHOY DAWAKHANA', 'UNANI REMEDIES · EST. 1912', '#193d2f', '#dfb55f', '#fbf2dc');
  addRack('dawa_rack', -7.8, 1.25, 4.0, 0, nbtex.dawakhanaShelf);
  addTable(ctx, 'dawa_ctr', -7.8, 3.3, 3.0, 0.8, 0, 'office');
  addChair(ctx, 'dawa_chair', -7.8, 2.4, 0, { label: 'Hakim Consultation Chair' });
  const mortar = makeMesh(trackLocal(new THREE.CylinderGeometry(0.14, 0.09, 0.18, 10)), nbtex.hammeredBrass, 'nb_dawa_mortar');
  placeAt('dawa_mortar', -7.0, 3.3, 0.89, 0, mortar);

  // --- C. Shop 2: BOHRI BRASSWARE EMPORIUM (Front Right) ---
  placeBox(ctx, 'div_brass', 4.5, 2.75, 1.6, 0.14, 3.2, 4.1, nbtex.sageDadoWall);
  addSign('brass', 7.6, 4.95, 3.6, Math.PI, 'BOHRI BRASSWARE', 'SAMOVARS · TRAYS · OIL LAMPS', '#4f2818', '#e3b860', '#fff4df');
  addRack('brass_wall', 7.8, 1.25, 4.0, 0, nbtex.brasswareDisplay);
  addTable(ctx, 'brass_tbl', 7.8, 3.3, 2.6, 0.82, 0, 'banker');
  for (const o of [-0.8, 0, 0.8]) {
    placeAt(`brass_urn_${o}`, 7.8 + o, 3.3, 1.0, 0, makeMesh(trackLocal(new THREE.CylinderGeometry(0.1, 0.16, 0.42, 10)), nbtex.hammeredBrass, `nb_urn_${o}`));
  }

  // --- D. Inner West Shops (dIn = 9.8..13.8) ---
  for (const du of [-11.5, -6.2, -1.6, 1.6, 6.2, 11.5]) {
    placeBox(ctx, `in_div_${du}`, du, 11.7, 1.55, 0.14, 3.1, 3.8, nbtex.sageDadoWall);
  }

  // Shop 3: Jafferjee Silk & Cloth
  addSign('silk', -8.8, 9.65, 3.4, Math.PI, 'JAFFERJEE SILK & CLOTH', 'BANARSI BROCADE · SHAWLS', '#5c2026', '#e4be6c', '#fff3e0');
  addRack('silk_wall', -8.8, 13.3, 3.6, Math.PI, nbtex.silkBoltWall);
  addClothBoltRack(sc, 'silk_r1', -9.4, 11.4, 2.0, 0);
  addShawlRack(sc, 'silk_sh', -7.8, 11.4, 0);

  // Shop 4: Frere Attar House
  addSign('attar', -3.9, 9.65, 3.2, Math.PI, 'FRERE ATTAR HOUSE', 'CRYSTAL FLACONS · INCENSE', '#212b42', '#d7b261', '#f6f1e4');
  addRack('attar_wall', -3.9, 13.3, 3.2, Math.PI, nbtex.attarShowcase);
  placeBox(ctx, 'attar_ctr', -3.9, 11.2, 0.48, 2.6, 0.96, 0.64, dtex.glassCase);
  addCashRegister(sc, 'attar_reg', -3.0, 11.2, Math.PI, 0.96);

  // Shop 5: Karachi Spice & Tea
  addSign('spice', 3.9, 9.65, 3.2, Math.PI, 'KARACHI SPICE & TEA', 'CARDAMOM · SAFFRON · TEA', '#63331b', '#e5bc65', '#fff5df');
  const spiceColors = [0xd49a24, 0xa82e24, 0x5c7c32, 0x9c6e32];
  for (let i = 0; i < 4; i++) {
    const su = 2.5 + i * 0.92;
    if (!pointOk(ctx, su, 12.6, 0.4)) continue;
    placeAt(`sack_${i}`, su, 12.6, 0.36, 0, makeMesh(trackLocal(new THREE.CylinderGeometry(0.32, 0.36, 0.72, 10)), nbtex.spiceBurlap, `nb_sk_${i}`));
    const mMat = new THREE.MeshStandardMaterial({ color: spiceColors[i], roughness: 0.96 });
    extraMaterials.push(mMat);
    placeAt(`mound_${i}`, su, 12.6, 0.82, 0, makeMesh(trackLocal(new THREE.ConeGeometry(0.3, 0.24, 10)), mMat, `nb_md_${i}`));
  }

  // Shop 6: Preedy Hardware, Glass & Tools (real Noorbhoy mercantile legacy!)
  addSign('hw', 8.8, 9.65, 3.4, Math.PI, 'PREEDY HARDWARE & TOOLS', 'BRASS HINGES · GLASS · TOOLS', '#33363b', '#d4aa54', '#f4f0e4');
  addRack('hw_peg', 8.8, 13.3, 3.6, Math.PI, nbtex.hardwarePegboard);
  addTable(ctx, 'hw_ctr', 8.8, 11.2, 2.8, 0.82, Math.PI, 'books');
  addCashRegister(sc, 'hw_reg', 7.9, 11.2, Math.PI, 0.82);

  // --- E. North Wing — Saifi Book, Ledger & 1912 Deed Office ---
  if (northDoor) {
    const offL = worldToLocal(
      northDoor.centerX - northDoor.outX * 5.2,
      northDoor.centerZ - northDoor.outZ * 5.2,
    );
    if (pointOk(ctx, offL.u, offL.dIn, 0.8)) {
      addCeilingLamp(ctx, 'north_l', offL.u, offL.dIn, rtex.neonWarm, 'pendant');
      addCeilingFan(ctx, 'north_f', offL.u, offL.dIn);
      addTable(ctx, 'office_desk', offL.u, offL.dIn, 2.2, 0.78, northDoor.yaw - doorFaceYaw, 'books');
      addChair(ctx, 'office_chair', offL.u, offL.dIn + 0.9, Math.PI, { label: 'Merchant Ledger Chair' });
      addWallClock(ctx, 'office_clock', offL.u - 2.6, offL.dIn - 1.2, 2.4, 0);
      addFramedArt(sc, 'deed_frame', offL.u + 2.4, offL.dIn - 1.2, 1.75, 1.35, 0.98, 0, nbtex.heritageDeedFrame, agedBrassMat);
      addInfoBoard(ctx, {
        id: 'deed',
        u: offL.u + 2.0,
        dIn: offL.dIn + 1.0,
        yCenter: 1.7,
        w: 1.85,
        h: 1.15,
        localYaw: -Math.PI * 0.5,
        kind: 'noticeboard',
        title: '1912 Merchant Charter & Archive',
        subtitle: 'Saddar Hardware, Glass & Bohri Bazaar Guild',
        eraBadge: 'SAIFI BOOK & LEDGER OFFICE',
        body: [
          'This North Wing clerk office preserves the clothbound merchant ledgers, brass seals, and import invoices linking Saddar with Karachi Port and Marriot Road.',
          'Historically, the Noorbhoy name in old Karachi is celebrated for hardware, glass, architectural fittings, and skilled trade craftsmanship.',
        ],
        facts: [
          { label: 'Founded', value: '1912 (Colonial Era)' },
          { label: 'Wing', value: 'Frere Rd North Wing' },
          { label: 'Heritage', value: 'NED Heritage Survey Listed' },
        ],
      });
    }
  }

  // --- F. South Wing — Merchant Chai Verandah & Ceramic-Tiled Public Washroom ---
  if (southDoor) {
    const chaiL = worldToLocal(
      southDoor.centerX - southDoor.outX * 4.8 - southDoor.dirX * 3.0,
      southDoor.centerZ - southDoor.outZ * 4.8 - southDoor.dirZ * 3.0,
    );
    if (pointOk(ctx, chaiL.u, chaiL.dIn, 0.8)) {
      addCeilingLamp(ctx, 'south_l', chaiL.u, chaiL.dIn, rtex.neonWarm, 'pendant');
      addCeilingFan(ctx, 'south_f', chaiL.u, chaiL.dIn);
      placeFloorPatch(ctx, 'chai_rug', chaiL.u, chaiL.dIn, 3.4, 2.6, dtex.velvetCrimson, 0.015);
      addTable(ctx, 'chai_tbl', chaiL.u, chaiL.dIn, 1.4, 0.58, 0, 'none');
      addBench(ctx, 'chai_b1', chaiL.u, chaiL.dIn - 1.0, 1.65, 0, 'Chai Verandah Bench');
      addBench(ctx, 'chai_b2', chaiL.u, chaiL.dIn + 1.0, 1.65, Math.PI, 'Chai Verandah Bench');
      addWaterCooler(ctx, 'chai_cooler', chaiL.u - 2.2, chaiL.dIn, Math.PI * 0.5);
    }
    const washL = worldToLocal(
      southDoor.centerX - southDoor.outX * 4.6 + southDoor.dirX * 3.0,
      southDoor.centerZ - southDoor.outZ * 4.6 + southDoor.dirZ * 3.0,
    );
    addWashroomZone(ctx, {
      id: 'nb_wc',
      u: washL.u,
      dIn: washL.dIn,
      w: 4.2,
      d: 4.6,
      stallCount: 2,
      sinkCount: 2,
      lampMat: rtex.neonCyan,
    });
  }

  // Fallback washroom inside East Wing rear corner if south wing check didn't place one
  if (taps.length === 0) {
    addWashroomZone(ctx, {
      id: 'nb_wc_east',
      u: -13.0,
      dIn: 7.2,
      w: 3.6,
      d: 4.0,
      stallCount: 1,
      sinkCount: 2,
      lampMat: rtex.neonCyan,
    });
  }

  const rig: NoorBhoyInteractiveRig = {
    doors: doorRigs,
    roomDoors,
    lightSwitch,
    fanSwitch,
    ceilingFans,
    taps,
    seats,
    infoBoards,
    textures: [
      ...tex.allTextures,
      ...dtex.allTextures,
      ...rtex.allTextures,
      ...nbtex.ownedTextures,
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
    },
  };

  return { group, rig, geometries, extraMaterials };
}
