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
  addPartitionWall,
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
import {
  addBakeryVitrine,
  addBrassSamovarCounter,
  addCashRegister,
  addFramedArt,
  addGlassDisplayCounter,
  addGrandfatherClock,
  addIraniCafeTable,
  addShawlRack,
  addTailorMannequin,
  type GadhiallyShopCtx,
} from './GadhiallyShopProps';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  RAINBOW_GND_H,
  RAINBOW_PLINTH_H,
  type RainbowDoorSpec,
} from './rainbowDoors';
import type { HeritageMaterials } from './HeritageMaterials';

export interface RainbowInteractiveRig {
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

export interface RainbowInteriorBuildResult {
  group: THREE.Group;
  rig: RainbowInteractiveRig;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
}

function makeStubHeritageMats(
  teak: THREE.Material,
  iron: THREE.Material,
  brass: THREE.Material,
): HeritageMaterials {
  return {
    gothicTimberLouver: teak,
    wroughtIron: iron,
    agedBrass: brass,
  } as unknown as HeritageMaterials;
}

/**
 * Builds Rainbow Centre's full 1,344 m² hollow, walkable, nostalgic ground-floor
 * entertainment & bazaar plaza (way/354298947):
 * - Pierced granite-and-concrete ground-floor perimeter matching BOTH street portals
 * - Central atrium corridor with coffered beams, fluorescent tubes, info kiosk & directory
 * - Dual brushed-steel elevators + 12-step concrete staircase
 * - Sajid DVD & Games (DVD/VHS racks, retro posters, 2 upright Arcade Cabinets, CRT TV)
 * - Gulshan Music & CD + VHS-to-USB Studio (cassettes, vinyl, turntable, speaker towers)
 * - Rainbow Electronics & CCTV (pegboard, amplifiers, CCTV domes, ESD workbench)
 * - Mehran Watch House (velvet glass counters, grandfather clock, clock wall)
 * - Al-Karim Dry Fruits (6 slanted glass nut bins, burlap sacks, brass scale)
 * - Sadaf Garments (hanging shirt/kurta racks, mannequin, gilt mirror)
 * - Khyber Chai Cafe (checkerboard floor, samovar urn, pastry vitrine, marble tables)
 * - Public Ceramic-Tiled Washroom with interactive running sink taps
 */
export function buildRainbowHollowInterior(params: {
  clean: LocalPoint2D[];
  doors: RainbowDoorSpec[];
  exteriorWallMat: THREE.Material;
  trimMat: THREE.Material;
  plinthMat: THREE.Material;
  wroughtIronMat: THREE.Material;
  agedBrassMat: THREE.Material;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}): RainbowInteriorBuildResult {
  const {
    clean,
    doors,
    exteriorWallMat,
    trimMat,
    plinthMat,
    wroughtIronMat,
    agedBrassMat,
    castShadows,
    trackGeo,
  } = params;

  const group = new THREE.Group();
  group.name = 'rainbow_walkable_interior_shell';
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
  const extraMaterials: THREE.Material[] = [
    ...tex.allMaterials,
    ...dtex.allMaterials,
    ...rtex.allMaterials,
  ];

  const floorY = RAINBOW_PLINTH_H;
  const ceilY = floorY + RAINBOW_GND_H; // 5.27 m
  const roomCeilY = ceilY - 0.16;
  const wallT = 0.48;
  const primaryDoor = doors[0];
  const inX = -primaryDoor.outX;
  const inZ = -primaryDoor.outZ;
  const toWorld = (u: number, dIn: number): { x: number; z: number } => ({
    x: primaryDoor.centerX + primaryDoor.dirX * u + inX * dIn,
    z: primaryDoor.centerZ + primaryDoor.dirZ * u + inZ * dIn,
  });
  const doorFaceYaw = primaryDoor.yaw;

  // 1. Classic 1980s Karachi plaza mosaic terrazzo floor + ceiling slab
  const floorGeo = createExtrudedFootprintGeometry(clean, 0.06, { baseY: floorY - 0.03, uvScale: 0.2 });
  if (floorGeo) group.add(makeMesh(trackLocal(floorGeo), rtex.plazaFloor, 'rainbow_interior_floor', false));
  const ceilGeo = createExtrudedFootprintGeometry(clean, 0.14, { baseY: roomCeilY - 0.02, uvScale: 0.2 });
  if (ceilGeo) group.add(makeMesh(trackLocal(ceilGeo), tex.ceilingPlaster, 'rainbow_interior_ceiling', false));

  // 2. Hollow perimeter ground-floor walls split around BOTH pierced portals
  const doorByEdge = new Map<number, RainbowDoorSpec>();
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
    const wMesh = makeMesh(trackLocal(createBoxGeometryWorldUV(len + 0.08, h, wallT, 0.18)), exteriorWallMat, name, castShadows);
    wMesh.position.set((ax + bx) * 0.5 - outX * (wallT * 0.5), y0 + h * 0.5, (az + bz) * 0.5 - outZ * (wallT * 0.5));
    wMesh.rotation.y = yaw;
    group.add(wMesh);

    if (dado && len > 0.4 && y0 < roomCeilY - 0.2) {
      const lh = Math.min(roomCeilY, y1) - y0;
      const rep = Math.max(1, Math.round(len / 4.2));
      const lGeo = trackLocal(new THREE.PlaneGeometry(Math.max(0.2, len - 0.12), lh));
      const uv = lGeo.getAttribute('uv');
      if (uv && rep > 1) {
        for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, uv.getX(vi) * rep);
        uv.needsUpdate = true;
      }
      const lining = makeMesh(lGeo, rtex.concreteWall, `${name}_lining`, false);
      lining.position.set((ax + bx) * 0.5 - outX * (wallT + 0.045), y0 + lh * 0.5, (az + bz) * 0.5 - outZ * (wallT + 0.045));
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
      addWallSeg(`rainbow_gwall_${i}_l`, a.x, a.z, d.pierLX, d.pierLZ, floorY, ceilY, outX, outZ);
      addWallSeg(`rainbow_gwall_${i}_r`, d.pierRX, d.pierRZ, c.x, c.z, floorY, ceilY, outX, outZ);
      addWallSeg(`rainbow_gwall_${i}_lintel`, d.pierLX, d.pierLZ, d.pierRX, d.pierRZ, floorY + d.doorHeight, ceilY, outX, outZ, false);
    } else {
      addWallSeg(`rainbow_gwall_${i}`, a.x, a.z, c.x, c.z, floorY, ceilY, outX, outZ);
    }
  }

  // 3. Granite Steps, Aluminum-Glass Double Entrance Doors & Glowing Entrance Signs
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
      const step = makeMesh(trackLocal(createBoxGeometryWorldUV(d.doorWidth + 0.9 - s * 0.08, sh, stepRun + 0.08, 0.25)), plinthMat, `${d.id}_step_${s}`);
      step.position.set(0, sh * 0.5, (s + 0.5) * stepRun);
      root.add(step);
    }
    for (const side of [-1, 1] as const) {
      const j = makeMesh(trackLocal(createBoxGeometryWorldUV(0.24, d.doorHeight + 0.14, wallT + 0.18, 0.3)), rtex.darkGranite, `${d.id}_jamb_${side}`);
      j.position.set(side * (d.doorWidth * 0.5 + 0.12), floorY + d.doorHeight * 0.5, -wallT * 0.5 + 0.04);
      root.add(j);
    }
    const signMat = d.isMain
      ? rtex.shopSign('RAINBOW CENTRE ATRIUM', 'MOVIES · GAMING · ELECTRONICS · CAFE', '#102442', '#eab308', '#fde68a')
      : rtex.shopSign('SIDE ARCADE ENTRY', 'DRY FRUITS · GARMENTS · CHAI', '#203a2f', '#34d399', '#d1fae5');
    extraMaterials.push(signMat);
    const signMesh = makeMesh(trackLocal(new THREE.PlaneGeometry(Math.min(3.8, d.doorWidth + 0.3), 0.55)), signMat, `${d.id}_sign`);
    signMesh.position.set(0, floorY + d.doorHeight + 0.48, 0.32);
    root.add(signMesh);

    const leafW = (d.doorWidth - 0.1) * 0.5;
    const leafH = d.doorHeight - 0.06;
    const leaves: StPatricksParishDoorRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${d.id}_leaf_${side < 0 ? 'l' : 'r'}`;
      pivot.position.set(side * (d.doorWidth * 0.5 - 0.03), floorY, -wallT * 0.55);
      const dir = -side;
      const frame = makeMesh(trackLocal(new THREE.BoxGeometry(leafW, leafH, 0.08)), wroughtIronMat, `${pivot.name}_fr`);
      frame.position.set(dir * leafW * 0.5, leafH * 0.5, 0);
      const glass = makeMesh(trackLocal(new THREE.BoxGeometry(leafW - 0.22, leafH - 0.34, 0.09)), dtex.glassCase, `${pivot.name}_gl`);
      glass.position.set(dir * leafW * 0.5, leafH * 0.52, 0);
      const bar = makeMesh(trackLocal(new THREE.BoxGeometry(leafW * 0.56, 0.06, 0.14)), agedBrassMat, `${pivot.name}_bar`);
      bar.position.set(dir * leafW * 0.5, 1.05, 0.04);
      pivot.add(frame, glass, bar);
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

  // 4. Bright Plaza Fluorescent Lighting & Switches
  const arcadeLights: THREE.PointLight[] = [];
  const addFill = (u: number, dIn: number, col: number, intensity: number, dist: number) => {
    const wp = toWorld(u, dIn);
    const l = new THREE.PointLight(col, intensity, dist, 1.35);
    l.position.set(wp.x, roomCeilY - 0.72, wp.z);
    l.castShadow = false;
    group.add(l);
    arcadeLights.push(l);
  };
  addFill(0, 7.5, 0xeaf4ff, 26, 30);
  addFill(-11, 6.8, 0xcffafe, 22, 24);
  addFill(-14, 17.5, 0xfef3c7, 20, 22);
  addFill(-22, 11.5, 0xe0f2fe, 20, 22);
  addFill(9, 6.5, 0xffebd1, 20, 22);
  addFill(19, 6.5, 0xffe4b8, 22, 22);
  addFill(11, 17.5, 0xffd89e, 22, 24);
  addFill(20, 17.5, 0xf8fafc, 18, 22);

  const buildSwitch = (name: string, u: number, dIn: number) => {
    const sp = toWorld(u, dIn);
    const swGrp = new THREE.Group();
    swGrp.name = `rainbow_${name}`;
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
  const lightSw = buildSwitch('light_switch', primaryDoor.doorWidth * 0.5 + 0.42, wallT + 0.1);
  const fanSw = buildSwitch('fan_switch', -primaryDoor.doorWidth * 0.5 - 0.42, wallT + 0.1);

  let lightsOn = true;
  let lastNight = 0.2;
  const syncLights = () => {
    for (const l of arcadeLights) {
      l.visible = lightsOn;
      l.intensity = lightsOn ? 18 + lastNight * 12 : 0;
    }
    rtex.neonCyan.emissiveIntensity = lightsOn ? 1.55 + lastNight * 0.8 : 0.08;
    rtex.neonWarm.emissiveIntensity = lightsOn ? 1.5 + lastNight * 0.8 : 0.08;
    rtex.neonGaming.emissiveIntensity = lightsOn ? 1.5 + lastNight * 0.9 : 0.1;
    lightSw.leverPivot.rotation.x = lightsOn ? -0.45 : 0.45;
  };
  syncLights();

  const lightSwitch: StPatricksParishLampRig = {
    id: 'rainbow_int_lights',
    label: 'Rainbow Centre Plaza Lights',
    switchGroup: lightSw.swGrp,
    lanternGroups: [],
    pointLight: arcadeLights[0],
    glassMaterial: rtex.neonCyan,
    worldAnchor: { x: lightSw.sp.x + inX * 0.65, y: floorY + 1.35, z: lightSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => lightsOn,
    setOn: (on) => { lightsOn = on; syncLights(); },
    update: (nf) => { lastNight = Math.max(0, Math.min(1, nf)); syncLights(); },
  };
  let fansOn = true;
  const fanSwitch: StPatricksParishFanSwitchRig = {
    id: 'rainbow_fan_switch',
    label: 'Rainbow Centre Ceiling Fans',
    switchGroup: fanSw.swGrp,
    worldAnchor: { x: fanSw.sp.x + inX * 0.65, y: floorY + 1.35, z: fanSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => fansOn,
    setOn: (on) => { fansOn = on; fanSw.leverPivot.rotation.x = on ? -0.45 : 0.45; },
  };
  fanSwitch.setOn(true);

  // 5. Furniture & Shop Builders
  const furnGrp = new THREE.Group();
  furnGrp.name = 'rainbow_interior_furniture';
  group.add(furnGrp);

  const roomDoors: StPatricksParishDoorRig[] = [];
  const ceilingFans: StPatricksParishCeilingFanRig[] = [];
  const taps: StPatricksParishTapRig[] = [];
  const seats: StPatricksInteriorSeatRig[] = [];
  const infoBoards: EmpressPlaqueRig[] = [];

  const ctx: ParishRoomKitContext = {
    safeId: 'rainbow',
    buildingLabel: 'Rainbow Centre (Est. 1980)',
    clean,
    floorY,
    ceilY: roomCeilY,
    doorFaceYaw,
    toWorld,
    inDir: { x: inX, z: inZ },
    tanDir: { x: primaryDoor.dirX, z: primaryDoor.dirZ },
    furnGrp,
    materials: makeStubHeritageMats(dtex.darkTeak, wroughtIronMat, agedBrassMat),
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
    obj.name = `rainbow_${name}`;
    obj.position.set(wp.x, floorY + y, wp.z);
    obj.rotation.y = doorFaceYaw + yaw;
    furnGrp.add(obj);
  };

  const addArcadeCabinet = (name: string, u: number, dIn: number, yaw: number, marq: THREE.Material, screen: THREE.Material) => {
    if (!pointOk(ctx, u, dIn, 0.4)) return;
    const g = new THREE.Group();
    const body = makeMesh(trackLocal(new THREE.BoxGeometry(0.76, 1.76, 0.72)), wroughtIronMat, `${name}_bd`);
    body.position.y = 0.88;
    const top = makeMesh(trackLocal(new THREE.BoxGeometry(0.78, 0.24, 0.56)), marq, `${name}_mq`);
    top.position.set(0, 1.66, 0.14);
    const crt = makeMesh(trackLocal(new THREE.PlaneGeometry(0.58, 0.44)), screen, `${name}_sc`);
    crt.position.set(0, 1.24, 0.365);
    crt.rotation.x = -0.18;
    const deck = makeMesh(trackLocal(new THREE.BoxGeometry(0.78, 0.09, 0.32)), rtex.darkGranite, `${name}_dk`);
    deck.position.set(0, 0.94, 0.44);
    const stick = makeMesh(trackLocal(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8)), agedBrassMat, `${name}_st`);
    stick.position.set(-0.18, 1.02, 0.46);
    const ball = makeMesh(trackLocal(new THREE.SphereGeometry(0.032, 8, 8)), rtex.neonRed, `${name}_bl`);
    ball.position.set(-0.18, 1.08, 0.46);
    const btn1 = makeMesh(trackLocal(new THREE.CylinderGeometry(0.025, 0.025, 0.025, 8)), rtex.neonGaming, `${name}_b1`);
    btn1.position.set(0.12, 0.99, 0.46);
    const btn2 = makeMesh(trackLocal(new THREE.CylinderGeometry(0.025, 0.025, 0.025, 8)), rtex.neonWarm, `${name}_b2`);
    btn2.position.set(0.22, 0.99, 0.44);
    g.add(body, top, crt, deck, stick, ball, btn1, btn2);
    placeAt(name, u, dIn, 0, yaw, g);
  };

  const addMediaRack = (name: string, u: number, dIn: number, w: number, yaw: number, faceMat: THREE.Material) => {
    if (!pointOk(ctx, u, dIn, 0.35)) return;
    const g = new THREE.Group();
    const h = 2.42;
    const box = makeMesh(trackLocal(new THREE.BoxGeometry(w, h, 0.4)), rtex.darkGranite, `${name}_bx`);
    box.position.y = h * 0.5;
    const face = makeMesh(trackLocal(new THREE.PlaneGeometry(w - 0.14, h - 0.18)), faceMat, `${name}_fc`);
    face.position.set(0, h * 0.5, 0.206);
    g.add(box, face);
    placeAt(name, u, dIn, 0, yaw, g);
  };

  const addShopFasciaSign = (name: string, u: number, dIn: number, w: number, yaw: number, title: string, sub: string, bg: string, border: string, accent: string) => {
    const mat = rtex.shopSign(title, sub, bg, border, accent);
    extraMaterials.push(mat);
    const mesh = makeMesh(trackLocal(new THREE.BoxGeometry(w, 0.62, 0.08)), mat, `rainbow_fascia_${name}`);
    placeAt(`fascia_${name}`, u, dIn, 3.05, yaw, mesh);
  };

  const addDryFruitBinRow = (name: string, u: number, dIn: number, w: number, yaw: number) => {
    const g = new THREE.Group();
    const base = makeMesh(trackLocal(new THREE.BoxGeometry(w, 0.86, 0.82)), dtex.darkTeak, `${name}_b`);
    base.position.y = 0.43;
    const bins = makeMesh(trackLocal(new THREE.PlaneGeometry(w - 0.12, 0.72)), rtex.dryFruitBinsMat, `${name}_bn`);
    bins.position.set(0, 0.9, 0.04);
    bins.rotation.x = -Math.PI * 0.36;
    const glass = makeMesh(trackLocal(new THREE.BoxGeometry(w, 0.16, 0.78)), dtex.glassCase, `${name}_gl`);
    glass.position.set(0, 0.98, 0.04);
    g.add(base, bins, glass);
    placeAt(name, u, dIn, 0, yaw, g);
  };

  const addGarmentRack = (name: string, u: number, dIn: number, w: number, yaw: number) => {
    const g = new THREE.Group();
    const postGeo = trackLocal(new THREE.CylinderGeometry(0.02, 0.02, 1.56, 8));
    for (const sx of [-w * 0.46, w * 0.46]) {
      const p = makeMesh(postGeo, tex.chrome, `${name}_p`);
      p.position.set(sx, 0.78, 0);
      const ft = makeMesh(trackLocal(new THREE.BoxGeometry(0.06, 0.04, 0.46)), tex.chrome, `${name}_f`);
      ft.position.set(sx, 0.02, 0);
      g.add(p, ft);
    }
    const cloth = makeMesh(trackLocal(new THREE.BoxGeometry(w - 0.14, 0.92, 0.24)), rtex.shirtRackMat, `${name}_cl`);
    cloth.position.set(0, 1.12, 0);
    g.add(cloth);
    placeAt(name, u, dIn, 0, yaw, g);
  };

  // =========================================================================
  // A. COFFERED CEILING BEAMS, GRANITE COLUMNS & CENTRAL ATRIUM BOULEVARD
  // =========================================================================
  const beamY = roomCeilY - floorY - 0.16;
  for (let u = -24; u <= 24; u += 6) {
    placeBox(ctx, `beam_u_${u}`, u, 12.2, beamY, 0.3, 0.3, 23.0, trimMat);
  }
  for (const d of [5.5, 11.5, 18.0]) {
    placeBox(ctx, `beam_d_${d}`, 0, d, beamY, 52.0, 0.26, 0.3, trimMat);
  }
  // Cool fluorescent strip light banks down the central atrium
  for (const d of [4.2, 8.8, 14.0, 18.8]) {
    placeBox(ctx, `atrium_tube_l_${d}`, -1.6, d, beamY - 0.18, 0.16, 0.06, 2.2, rtex.neonCyan);
    placeBox(ctx, `atrium_tube_r_${d}`, 1.6, d, beamY - 0.18, 0.16, 0.06, 2.2, rtex.neonCyan);
  }
  // Granite structural piers framing central boulevard
  for (const u of [-3.4, 3.4]) {
    for (const d of [5.5, 11.5, 17.5]) {
      placeBox(ctx, `pier_${u}_${d}`, u, d, (roomCeilY - floorY) * 0.5, 0.62, roomCeilY - floorY, 0.62, rtex.darkGranite);
    }
  }
  // Atrium runner floor inlay
  placeFloorPatch(ctx, 'atrium_runner', 0, 11.5, 5.4, 21.0, dtex.arcadeTileFloor, 0.015);

  // Central Info Kiosk + Directory Board + Waiting Benches + Palms
  placeBox(ctx, 'kiosk_base', 0, 8.8, 0.52, 2.6, 1.04, 1.8, rtex.darkGranite);
  placeBox(ctx, 'kiosk_top', 0, 8.8, 1.06, 2.8, 0.08, 2.0, dtex.marbleWhite);
  addInfoBoard(ctx, {
    id: 'directory',
    u: 0,
    dIn: 7.82,
    yCenter: 1.72,
    w: 2.2,
    h: 1.32,
    localYaw: Math.PI,
    kind: 'noticeboard',
    title: 'Rainbow Centre · Est. 1980',
    subtitle: 'Saddar Home Entertainment & Bazaar Plaza',
    eraBadge: 'Karachi Landmark',
    body: [
      'Famous across Pakistan since 1980 as the hub for VHS cassettes, VCDs, DVDs, audio ghazal albums, console gaming, and electronics right beside Empress Market.',
      'Explore Sajid DVD & Games, Gulshan Music & VHS-to-USB, Rainbow Electronics & CCTV, Mehran Watch House, Al-Karim Dry Fruits, Sadaf Garments, Khyber Chai Cafe, lift lobby, and public washroom.',
    ],
    facts: [
      { label: 'Established', value: '1980 CE · Saddar Karachi' },
      { label: 'Floors', value: '10-Storey Commercial Plaza' },
      { label: 'Fame', value: 'VHS · DVD · Games · Electronics' },
    ],
  });
  const dirGrp = furnGrp.getObjectByName('rainbow_board_directory');
  if (dirGrp) {
    dirGrp.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name.endsWith('_face')) (o as THREE.Mesh).material = rtex.directoryBoardMat; });
  }
  addPottedPlant(ctx, 'ent_l', -2.6, 1.8);
  addPottedPlant(ctx, 'ent_r', 2.6, 1.8);
  addBench(ctx, 'atrium_b_l', -2.3, 13.8, 2.1, Math.PI * 0.5, 'Atrium Waiting Bench');
  addBench(ctx, 'atrium_b_r', 2.3, 13.8, 2.1, -Math.PI * 0.5, 'Atrium Waiting Bench');
  addWaterCooler(ctx, 'atrium_cooler', 2.3, 16.5, -Math.PI * 0.5);

  // =========================================================================
  // B. REAR CENTRAL ELEVATOR BANK & 12-STEP CONCRETE STAIRWELL
  // =========================================================================
  placeBox(ctx, 'lift_wall', 0, 22.8, 2.25, 6.2, 4.5, 0.4, rtex.darkGranite);
  placeAt('elev_1', -1.5, 22.56, 1.15, Math.PI, makeMesh(trackLocal(new THREE.PlaneGeometry(1.5, 2.3)), rtex.elevatorDoorsMat, 'elev_1_face'));
  placeAt('elev_2', 1.5, 22.56, 1.15, Math.PI, makeMesh(trackLocal(new THREE.PlaneGeometry(1.5, 2.3)), rtex.elevatorDoorsMat, 'elev_2_face'));
  for (let s = 0; s < 10; s++) {
    placeBox(ctx, `conc_st_${s}`, -4.6, 19.2 + s * 0.32, (s + 1) * 0.12, 1.8, (s + 1) * 0.24, 0.32, trimMat);
  }
  addWallClock(ctx, 'atrium_clock', 0, 22.55, 3.65, Math.PI);

  // =========================================================================
  // C. SHOP 1: SAJID DVD & GAMES + RETRO ARCADE CORNER (Left Front)
  // =========================================================================
  addShopFasciaSign('sajid', -10.5, 5.2, 5.4, Math.PI, 'SAJID DVD & GAMES', 'VHS · VCD · DVD · PLAYSTATION · ARCADE', '#5c1414', '#facc15', '#fff2b2');
  addMediaRack('dvd_1', -13.5, 2.4, 3.2, 0, rtex.dvdRackMat);
  addMediaRack('dvd_2', -9.8, 2.4, 3.2, 0, rtex.dvdRackMat);
  addMediaRack('dvd_3', -6.2, 2.4, 3.2, 0, rtex.dvdRackMat);
  addMediaRack('dvd_side', -16.2, 6.2, 3.4, Math.PI * 0.5, rtex.dvdRackMat);
  // 3 Framed Retro Movie Posters (Lollywood, Hollywood, PTV Golden Dramas)
  addFramedArt(sc, 'poster_1', -13.5, 9.6, 1.9, 1.05, 1.48, Math.PI, rtex.posterLollywood, agedBrassMat);
  addFramedArt(sc, 'poster_2', -11.4, 9.6, 1.9, 1.05, 1.48, Math.PI, rtex.posterHollywood, rtex.neonGaming);
  addFramedArt(sc, 'poster_3', -9.3, 9.6, 1.9, 1.05, 1.48, Math.PI, rtex.posterPtv, agedBrassMat);
  // 2 Glowing Upright Retro Arcade Cabinets!
  addArcadeCabinet('arc_1', -15.4, 4.0, Math.PI * 0.5, rtex.arcadeMarquee1, rtex.crtScreenGame);
  addArcadeCabinet('arc_2', -15.4, 5.0, Math.PI * 0.5, rtex.arcadeMarquee2, rtex.crtScreenMovie);
  // Central DVD browsing bin & sales counter w/ cash register
  addTable(ctx, 'dvd_island', -10.5, 6.2, 3.2, 1.15, 0, 'books');
  placeBox(ctx, 'dvd_spindle_1', -11.4, 6.2, 0.89, 0.16, 0.18, 0.16, rtex.neonCyan);
  placeBox(ctx, 'dvd_spindle_2', -11.1, 6.2, 0.89, 0.16, 0.18, 0.16, rtex.neonRed);
  addTable(ctx, 'dvd_ctr', -6.8, 7.6, 2.4, 0.78, Math.PI, 'office');
  addCashRegister(sc, 'dvd_reg', -6.2, 7.6, Math.PI, 0.8);
  addChair(ctx, 'sajid_chair', -6.8, 8.4, Math.PI, { label: 'Sajid DVD & Games Counter' });
  addCeilingFan(ctx, 'sajid_1', -10.5, 5.8);
  addCeilingLamp(ctx, 'sajid_l1', -10.5, 5.8, rtex.neonGaming, 'tube');

  // =========================================================================
  // D. SHOP 2: GULSHAN MUSIC & CD + VHS-TO-USB STUDIO (Left Rear)
  // =========================================================================
  addShopFasciaSign('gulshan', -12.5, 13.0, 5.6, Math.PI, 'GULSHAN MUSIC & CD', 'GHAZALS · VINYL · VHS-TO-USB TRANSFER', '#281d45', '#f59e0b', '#fde68a');
  addMediaRack('cass_1', -15.2, 21.8, 3.4, Math.PI, rtex.cassetteRackMat);
  addMediaRack('cass_2', -11.2, 21.8, 3.4, Math.PI, rtex.cassetteRackMat);
  // Twin tall studio speaker towers
  for (const sx of [-16.6, -9.2]) {
    placeBox(ctx, `spk_${sx}`, sx, 21.2, 0.9, 0.56, 1.8, 0.48, wroughtIronMat);
    placeBox(ctx, `spk_cone_${sx}`, sx, 20.92, 1.12, 0.36, 0.36, 0.04, rtex.darkGranite);
    placeBox(ctx, `spk_woof_${sx}`, sx, 20.92, 0.58, 0.42, 0.42, 0.04, rtex.darkGranite);
  }
  // VHS-to-USB Transfer Studio desk w/ glowing CRT monitor & nostalgic sign
  addTable(ctx, 'vhs_desk', -12.5, 17.5, 2.8, 0.85, 0, 'none');
  placeBox(ctx, 'vhs_tv', -13.2, 17.5, 1.06, 0.54, 0.42, 0.42, wroughtIronMat);
  placeAt('vhs_scr', -13.2, 17.28, 1.06, Math.PI, makeMesh(trackLocal(new THREE.PlaneGeometry(0.46, 0.34)), rtex.crtScreenMovie, 'vhs_scr_f'));
  placeBox(ctx, 'vhs_stack_1', -11.8, 17.5, 0.92, 0.28, 0.24, 0.18, wroughtIronMat);
  placeBox(ctx, 'vhs_stack_2', -12.2, 17.5, 0.88, 0.28, 0.16, 0.18, rtex.darkGranite);
  addFramedArt(sc, 'vhs_sign', -12.5, 21.85, 2.95, 3.0, 0.72, Math.PI, rtex.vhsTransferSign, agedBrassMat);
  addInfoBoard(ctx, {
    id: 'vhs_studio',
    u: -12.5,
    dIn: 21.85,
    yCenter: 2.95,
    w: 2.9,
    h: 0.7,
    localYaw: Math.PI,
    kind: 'noticeboard',
    title: 'Gulshan Music & VHS-to-USB Studio',
    subtitle: 'Classic Pakistani Audio Archive · Est. 1984',
    eraBadge: 'Rainbow Centre',
    body: ['Original cassette & vinyl sleeves alongside a living VHS transfer deck preserving old Karachi wedding videos onto digital USB & DVD.'],
    facts: [
      { label: 'Phone', value: '021-35682205' },
      { label: 'Service', value: 'VHS / Hi8 / MiniDV → USB' },
    ],
  });
  const vhsGrp = furnGrp.getObjectByName('rainbow_board_vhs_studio');
  if (vhsGrp) {
    vhsGrp.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name.endsWith('_face')) (o as THREE.Mesh).material = rtex.vhsTransferSign; });
  }
  addChair(ctx, 'gulshan_chair', -12.5, 18.4, Math.PI, { label: 'VHS Transfer Studio Desk' });
  addCeilingFan(ctx, 'gulshan', -12.5, 17.5);
  addCeilingLamp(ctx, 'gulshan_l', -12.5, 17.5, rtex.neonWarm, 'pendant');

  // =========================================================================
  // E. SHOP 3: RAINBOW ELECTRONICS & CCTV WORKSHOP (Far Left Wing)
  // =========================================================================
  addShopFasciaSign('elec', -22.2, 11.2, 4.8, Math.PI * 0.5, 'RAINBOW ELECTRONICS', 'AUDIO · AMPLIFIERS · CCTV · REPAIR', '#102d54', '#38bdf8', '#e0f2fe');
  addMediaRack('elec_peg_1', -25.4, 9.2, 3.2, Math.PI * 0.5, rtex.pegboardMat);
  addMediaRack('elec_peg_2', -25.4, 13.4, 3.2, Math.PI * 0.5, rtex.pegboardMat);
  addTable(ctx, 'elec_bench', -23.0, 11.2, 3.4, 0.9, Math.PI * 0.5, 'office');
  addCashRegister(sc, 'elec_reg', -23.0, 9.8, Math.PI * 0.5, 0.8);
  // Amplifier stacks & speaker boxes
  placeBox(ctx, 'amp_stack', -24.4, 6.6, 0.65, 1.1, 1.3, 0.56, wroughtIronMat);
  placeBox(ctx, 'amp_led', -23.82, 6.6, 1.0, 0.04, 0.08, 0.6, rtex.neonGaming);
  addCeilingFan(ctx, 'elec', -22.5, 11.2);
  addCeilingLamp(ctx, 'elec_l', -22.5, 11.2, rtex.neonCyan, 'tube');

  // =========================================================================
  // F. SHOP 4: MEHRAN WATCH HOUSE (Right Front Inner)
  // =========================================================================
  addShopFasciaSign('watch', 8.5, 5.2, 4.8, Math.PI, 'MEHRAN WATCH HOUSE', 'WRISTWATCHES · CLOCKS · REPAIR', '#143d32', '#d4af37', '#fef3c7');
  addGlassDisplayCounter(sc, 'mw_v1', 6.8, 7.6, 2.3, Math.PI, dtex.velvetEmerald, 'watches');
  addGlassDisplayCounter(sc, 'mw_v2', 10.2, 7.6, 2.3, Math.PI, dtex.velvetNavy, 'watches');
  addGrandfatherClock(sc, 'mw_gclock', 12.2, 2.6, 0);
  for (let i = 0; i < 4; i++) addWallClock(ctx, `mw_clk_${i}`, 5.8 + i * 1.4, 2.2, 2.45, 0);
  addTable(ctx, 'mw_bench', 8.5, 3.8, 2.4, 0.78, 0, 'banker');
  addChair(ctx, 'mw_chair', 8.5, 4.6, 0, { label: 'Watchmaker Repair Bench' });
  addCeilingFan(ctx, 'mw', 8.5, 5.8);
  addCeilingLamp(ctx, 'mw_l', 8.5, 5.8, rtex.neonWarm, 'tube');

  // =========================================================================
  // G. SHOP 5: AL-KARIM DRY FRUITS & NUTS (Right Front Outer)
  // =========================================================================
  addShopFasciaSign('dryfruit', 19.2, 5.2, 5.2, Math.PI, 'AL-KARIM DRY FRUITS', 'ALMONDS · PISTACHIOS · FIGS · GIFT BOXES', '#4f2218', '#eab308', '#ffedd5');
  addDryFruitBinRow('df_bins_1', 17.5, 7.6, 3.2, Math.PI);
  addDryFruitBinRow('df_bins_2', 21.4, 7.6, 3.2, Math.PI);
  addTable(ctx, 'df_ctr', 19.2, 3.8, 3.4, 0.85, 0, 'books');
  addCashRegister(sc, 'df_reg', 20.4, 3.8, 0, 0.8);
  // Burlap nut sacks along rear wall
  for (let i = 0; i < 4; i++) {
    placeBox(ctx, `sack_${i}`, 15.6 + i * 1.1, 2.5, 0.42, 0.68, 0.84, 0.56, tex.woodFloor);
  }
  addCeilingFan(ctx, 'df', 19.2, 5.8);
  addCeilingLamp(ctx, 'df_l', 19.2, 5.8, rtex.neonWarm, 'pendant');

  // =========================================================================
  // H. SHOP 6: KHYBER CHAI CAFE (Right Rear Inner — Irani/Bazaar Cafe!)
  // =========================================================================
  addShopFasciaSign('chai', 10.2, 13.0, 4.8, Math.PI, 'KHYBER CHAI CAFE', 'DUM CHAI · SAMOSA · PARATHA · BUN MASKA', '#5c2d17', '#fbbf24', '#fff3d6');
  placeFloorPatch(ctx, 'khyber_floor', 10.2, 17.8, 8.6, 8.2, dtex.checkerFloor, 0.02);
  addBakeryVitrine(sc, 'khyber_snacks', 6.4, 15.8, 2.4, Math.PI * 0.5);
  addBrassSamovarCounter(sc, 'khyber_urn', 6.4, 18.8, 2.6, Math.PI * 0.5);
  addFramedArt(sc, 'khyber_mirror', 10.6, 21.85, 1.85, 2.4, 1.2, Math.PI, dtex.mirror, agedBrassMat);
  addFramedArt(sc, 'khyber_menu', 6.0, 17.4, 2.25, 2.0, 1.0, Math.PI * 0.5, dtex.cafeMenuBoard);
  addIraniCafeTable(sc, 'k1', 9.8, 15.8, 'Khyber Chai Cafe Table');
  addIraniCafeTable(sc, 'k2', 9.8, 19.2);
  addIraniCafeTable(sc, 'k3', 12.8, 15.8);
  addIraniCafeTable(sc, 'k4', 12.8, 19.2);
  addCeilingFan(ctx, 'khyber_1', 10.8, 16.0);
  addCeilingFan(ctx, 'khyber_2', 10.8, 19.4);
  addCeilingLamp(ctx, 'khyber_l1', 9.8, 15.8, rtex.neonWarm, 'pendant');
  addCeilingLamp(ctx, 'khyber_l2', 12.8, 19.2, rtex.neonWarm, 'pendant');

  // =========================================================================
  // I. SHOP 7: SADAF GARMENTS (Right Rear Outer)
  // =========================================================================
  addShopFasciaSign('garments', 20.4, 13.0, 4.8, Math.PI, 'SADAF GARMENTS', 'KURTAS · DENIM · JACKETS · APPAREL', '#19454e', '#f97316', '#ffedd5');
  addGarmentRack('gr_1', 18.2, 16.2, 2.6, 0);
  addGarmentRack('gr_2', 21.8, 16.2, 2.6, 0);
  addGarmentRack('gr_3', 18.2, 19.6, 2.6, 0);
  addShawlRack(sc, 'sadaf_shawls', 22.8, 19.6, -Math.PI * 0.5);
  addTailorMannequin(sc, 'sadaf_man', 19.8, 18.0, dtex.velvetNavy);
  addFramedArt(sc, 'sadaf_mirror', 24.4, 17.8, 1.25, 0.9, 1.9, -Math.PI * 0.5, dtex.mirror, agedBrassMat);
  addBench(ctx, 'sadaf_bench', 20.2, 21.0, 1.9, Math.PI, 'Sadaf Garments Fitting Bench');
  addCeilingFan(ctx, 'sadaf', 20.4, 17.8);
  addCeilingLamp(ctx, 'sadaf_l', 20.4, 17.8, rtex.neonCyan, 'tube');

  // =========================================================================
  // J. PUBLIC CERAMIC-TILED WASHROOM (Rear Left Corner)
  // =========================================================================
  addPartitionWall(ctx, {
    id: 'wc_sep',
    u: -20.2,
    dIn: 20.2,
    length: 4.8,
    orientation: 'alongD',
    wallMat: rtex.concreteWall,
    doorOffset: -1.4,
    signLabel: 'PUBLIC WASHROOM',
    signVariant: 'office',
  });
  addWashroomZone(ctx, {
    id: 'rainbow_wc',
    u: -23.0,
    dIn: 20.2,
    w: 4.6,
    d: 5.0,
    stallCount: 2,
    sinkCount: 2,
    lampMat: rtex.neonCyan,
  });
  placeBox(ctx, 'wc_towel', -21.2, 19.0, 1.48, 0.14, 0.34, 0.24, tex.chrome);
  placeBox(ctx, 'wc_bin', -21.4, 19.0, 0.22, 0.26, 0.44, 0.26, tex.steelCabinet);

  const rig: RainbowInteractiveRig = {
    doors: doorRigs,
    roomDoors,
    lightSwitch,
    fanSwitch,
    ceilingFans,
    taps,
    seats,
    infoBoards,
    textures: [...tex.allTextures, ...dtex.allTextures, ...rtex.allTextures],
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
