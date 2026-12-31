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
import { createEmpressViewInteriorMaterials } from './EmpressViewInteriorTextures';
import {
  addCashRegister,
  addClothBoltRack,
  addFramedArt,
  addMailboxBank,
  addRotaryPhone,
  addShawlRack,
  addTailorMannequin,
  type GadhiallyShopCtx,
} from './GadhiallyShopProps';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  EMPRESS_VIEW_GND_H,
  EMPRESS_VIEW_PLINTH_H,
  type EmpressViewDoorSpec,
} from './empressViewDoors';
import type { HeritageMaterials } from './HeritageMaterials';

export interface EmpressViewInteractiveRig {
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

export interface EmpressViewInteriorBuildResult {
  group: THREE.Group;
  rig: EmpressViewInteractiveRig;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
}

function makeStubHeritageMats(teak: THREE.Material, iron: THREE.Material, brass: THREE.Material): HeritageMaterials {
  return { gothicTimberLouver: teak, wroughtIron: iron, agedBrass: brass } as unknown as HeritageMaterials;
}

/**
 * Builds the complete hollow, walkable, deeply detailed commercial podium & residential
 * tower lobby inside Empress View (relation/12343444):
 * - Grand Tower Lobby (security desk, brass mailboxes, directory, dual elevators, stairwell)
 * - Al-Noor Barber Salon (spinning barber pole, 2 barber chairs, mirrors, wash basin)
 * - Empress Tailors (fabric-bolt cubbies, cutting table, mannequin, gilt mirror, shawl rack)
 * - Karachi Medical Store (glowing green cross, medicine racks, glass dispensing counter)
 * - Saddar Photo Studio (blue portrait backdrop, softbox lights, tripod camera, portrait wall)
 * - Pakistan Dry Cleaners (hanging pressed suits, steam ironing board, checkout counter)
 * - Mehran Hardware (tool pegboard, paint tins shelf, PVC pipes, hardware counter)
 * - Naseem Spice & Nut (slanted spice bins, burlap sacks, brass balance scale)
 * - Zia Electronics (stabilizer/LED racks, pegboard cables, repair workbench)
 * - Public Ceramic-Tiled Washroom with interactive running sink taps
 */
export function buildEmpressViewHollowInterior(params: {
  clean: LocalPoint2D[];
  doors: EmpressViewDoorSpec[];
  exteriorWallMat: THREE.Material;
  trimMat: THREE.Material;
  plinthMat: THREE.Material;
  wroughtIronMat: THREE.Material;
  agedBrassMat: THREE.Material;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}): EmpressViewInteriorBuildResult {
  const { clean, doors, exteriorWallMat, trimMat, plinthMat, wroughtIronMat, agedBrassMat, castShadows, trackGeo } = params;

  const group = new THREE.Group();
  group.name = 'empress_view_walkable_interior_shell';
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
  const evtex = createEmpressViewInteriorMaterials();
  const extraMaterials: THREE.Material[] = [...tex.allMaterials, ...dtex.allMaterials, ...rtex.allMaterials, ...evtex.allMaterials];

  const floorY = EMPRESS_VIEW_PLINTH_H;
  const ceilY = floorY + EMPRESS_VIEW_GND_H; // 5.13 m
  const roomCeilY = ceilY - 0.16;
  const wallT = 0.46;
  const primaryDoor = doors[0];
  const inX = -primaryDoor.outX;
  const inZ = -primaryDoor.outZ;
  const toWorld = (u: number, dIn: number) => ({
    x: primaryDoor.centerX + primaryDoor.dirX * u + inX * dIn,
    z: primaryDoor.centerZ + primaryDoor.dirZ * u + inZ * dIn,
  });
  const doorFaceYaw = primaryDoor.yaw;

  // 1. Floor & ceiling slabs
  const floorGeo = createExtrudedFootprintGeometry(clean, 0.06, { baseY: floorY - 0.03, uvScale: 0.22 });
  if (floorGeo) group.add(makeMesh(trackLocal(floorGeo), rtex.plazaFloor, 'ev_interior_floor', false));
  const ceilGeo = createExtrudedFootprintGeometry(clean, 0.14, { baseY: roomCeilY - 0.02, uvScale: 0.22 });
  if (ceilGeo) group.add(makeMesh(trackLocal(ceilGeo), tex.ceilingPlaster, 'ev_interior_ceiling', false));

  // 2. Hollow perimeter ground-floor walls split around both portals
  const doorByEdge = new Map<number, EmpressViewDoorSpec>();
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
      const lining = makeMesh(lGeo, rtex.concreteWall, `${name}_lining`, false);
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
      addWallSeg(`ev_gwall_${i}_l`, a.x, a.z, d.pierLX, d.pierLZ, floorY, ceilY, outX, outZ);
      addWallSeg(`ev_gwall_${i}_r`, d.pierRX, d.pierRZ, c.x, c.z, floorY, ceilY, outX, outZ);
      addWallSeg(`ev_gwall_${i}_lintel`, d.pierLX, d.pierLZ, d.pierRX, d.pierRZ, floorY + d.doorHeight, ceilY, outX, outZ, false);
    } else {
      addWallSeg(`ev_gwall_${i}`, a.x, a.z, c.x, c.z, floorY, ceilY, outX, outZ);
    }
  }

  // 3. Granite steps, double glass doors & entrance signage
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
      const step = makeMesh(trackLocal(createBoxGeometryWorldUV(d.doorWidth + 0.85 - s * 0.08, sh, stepRun + 0.08, 0.26)), plinthMat, `${d.id}_step_${s}`);
      step.position.set(0, sh * 0.5, (s + 0.5) * stepRun);
      root.add(step);
    }
    for (const side of [-1, 1] as const) {
      const j = makeMesh(trackLocal(createBoxGeometryWorldUV(0.24, d.doorHeight + 0.14, wallT + 0.18, 0.3)), rtex.darkGranite, `${d.id}_jamb_${side}`);
      j.position.set(side * (d.doorWidth * 0.5 + 0.12), floorY + d.doorHeight * 0.5, -wallT * 0.5 + 0.04);
      root.add(j);
    }
    const signMat = d.isMain
      ? rtex.shopSign('EMPRESS VIEW TOWER', 'COMMERCIAL PODIUM · APARTMENTS 1–11', '#1e293b', '#d4af37', '#fef3c7')
      : rtex.shopSign('SIDE ARCADE ENTRY', 'SHOPS · PHARMACY · TAILORS · SALON', '#3b2416', '#d4af37', '#fde68a');
    extraMaterials.push(signMat);
    const signMesh = makeMesh(trackLocal(new THREE.PlaneGeometry(Math.min(3.5, d.doorWidth + 0.3), 0.52)), signMat, `${d.id}_sign`);
    signMesh.position.set(0, floorY + d.doorHeight + 0.45, 0.3);
    root.add(signMesh);

    const leafW = (d.doorWidth - 0.1) * 0.5, leafH = d.doorHeight - 0.06;
    const leaves: StPatricksParishDoorRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${d.id}_leaf_${side < 0 ? 'l' : 'r'}`;
      pivot.position.set(side * (d.doorWidth * 0.5 - 0.03), floorY, -wallT * 0.55);
      const dir = -side;
      const frame = makeMesh(trackLocal(new THREE.BoxGeometry(leafW, leafH, 0.08)), wroughtIronMat, `${pivot.name}_fr`);
      frame.position.set(dir * leafW * 0.5, leafH * 0.5, 0);
      const glass = makeMesh(trackLocal(new THREE.BoxGeometry(leafW - 0.2, leafH - 0.32, 0.09)), dtex.glassCase, `${pivot.name}_gl`);
      glass.position.set(dir * leafW * 0.5, leafH * 0.52, 0);
      const bar = makeMesh(trackLocal(new THREE.BoxGeometry(leafW * 0.54, 0.06, 0.14)), agedBrassMat, `${pivot.name}_bar`);
      bar.position.set(dir * leafW * 0.5, 1.04, 0.04);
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

  // 4. Lighting & switches
  const lights: THREE.PointLight[] = [];
  const addFill = (u: number, dIn: number, col: number, intensity: number, dist: number) => {
    const wp = toWorld(u, dIn);
    const l = new THREE.PointLight(col, intensity, dist, 1.38);
    l.position.set(wp.x, roomCeilY - 0.72, wp.z);
    l.castShadow = false;
    group.add(l);
    lights.push(l);
  };
  addFill(0, 7.5, 0xfff0d4, 24, 28);
  addFill(-8.5, 7.5, 0xf8fafc, 18, 20);
  addFill(8.5, 7.5, 0xffebd1, 18, 20);
  addFill(-8.5, 17.5, 0xe8fff5, 18, 20);
  addFill(8.5, 17.5, 0xe0f2fe, 20, 22);
  addFill(-8.5, 27.5, 0xf8fafc, 18, 20);
  addFill(8.5, 27.5, 0xffe4b8, 18, 20);
  addFill(-6.0, 38.0, 0xffe0a8, 18, 22);

  const buildSwitch = (name: string, u: number, dIn: number) => {
    const sp = toWorld(u, dIn);
    const swGrp = new THREE.Group();
    swGrp.name = `ev_${name}`;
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
  const lightSw = buildSwitch('light_switch', primaryDoor.doorWidth * 0.5 + 0.4, wallT + 0.1);
  const fanSw = buildSwitch('fan_switch', -primaryDoor.doorWidth * 0.5 - 0.4, wallT + 0.1);

  let lightsOn = true, lastNight = 0.2;
  const syncLights = () => {
    for (const l of lights) { l.visible = lightsOn; l.intensity = lightsOn ? 16 + lastNight * 11 : 0; }
    rtex.neonWarm.emissiveIntensity = lightsOn ? 1.5 + lastNight * 0.8 : 0.08;
    rtex.neonCyan.emissiveIntensity = lightsOn ? 1.5 + lastNight * 0.8 : 0.08;
    evtex.pharmacyCrossMat.emissiveIntensity = lightsOn ? 1.5 + lastNight * 0.9 : 0.15;
    lightSw.leverPivot.rotation.x = lightsOn ? -0.45 : 0.45;
  };
  syncLights();

  const lightSwitch: StPatricksParishLampRig = {
    id: 'ev_int_lights',
    label: 'Empress View Lobby Lights',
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
    id: 'ev_fan_switch',
    label: 'Empress View Ceiling Fans',
    switchGroup: fanSw.swGrp,
    worldAnchor: { x: fanSw.sp.x + inX * 0.65, y: floorY + 1.35, z: fanSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => fansOn,
    setOn: (on) => { fansOn = on; fanSw.leverPivot.rotation.x = on ? -0.45 : 0.45; },
  };
  fanSwitch.setOn(true);

  // 5. Furnish all 8 catalog shops + tower lobby + washroom!
  const furnGrp = new THREE.Group();
  furnGrp.name = 'empress_view_interior_furniture';
  group.add(furnGrp);

  const roomDoors: StPatricksParishDoorRig[] = [];
  const ceilingFans: StPatricksParishCeilingFanRig[] = [];
  const taps: StPatricksParishTapRig[] = [];
  const seats: StPatricksInteriorSeatRig[] = [];
  const infoBoards: EmpressPlaqueRig[] = [];

  const ctx: ParishRoomKitContext = {
    safeId: 'ev',
    buildingLabel: 'Empress View Building',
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
  const sc: GadhiallyShopCtx = { kit: ctx, dtex, brass: agedBrassMat, iron: wroughtIronMat, lampGlass: rtex.neonWarm, plasterMat: trimMat };

  const placeAt = (name: string, u: number, dIn: number, y: number, yaw: number, obj: THREE.Object3D) => {
    const wp = toWorld(u, dIn);
    obj.name = `ev_${name}`;
    obj.position.set(wp.x, floorY + y, wp.z);
    obj.rotation.y = doorFaceYaw + yaw;
    furnGrp.add(obj);
  };
  const addSign = (name: string, u: number, dIn: number, w: number, yaw: number, title: string, sub: string, bg: string, border: string, accent: string) => {
    const mat = rtex.shopSign(title, sub, bg, border, accent);
    extraMaterials.push(mat);
    placeAt(`sign_${name}`, u, dIn, 3.05, yaw, makeMesh(trackLocal(new THREE.BoxGeometry(w, 0.56, 0.08)), mat, `ev_sign_${name}`));
  };
  const addRack = (name: string, u: number, dIn: number, w: number, yaw: number, mat: THREE.Material) => {
    if (!pointOk(ctx, u, dIn, 0.35)) return;
    const g = new THREE.Group();
    const bx = makeMesh(trackLocal(new THREE.BoxGeometry(w, 2.38, 0.42)), rtex.darkGranite, `${name}_b`);
    bx.position.y = 1.19;
    const fc = makeMesh(trackLocal(new THREE.PlaneGeometry(w - 0.14, 2.18)), mat, `${name}_f`);
    fc.position.set(0, 1.19, 0.216);
    g.add(bx, fc);
    placeAt(name, u, dIn, 0, yaw, g);
  };

  // --- A. Coffered ceiling beams, central corridor & granite piers ---
  const beamY = roomCeilY - floorY - 0.16;
  for (let d = 5; d <= 41; d += 6) {
    placeBox(ctx, `beam_d_${d}`, 0, d, beamY, 24.0, 0.26, 0.28, trimMat);
    placeBox(ctx, `tube_l_${d}`, -1.5, d, beamY - 0.16, 0.15, 0.06, 2.0, rtex.neonCyan);
    placeBox(ctx, `tube_r_${d}`, 1.5, d, beamY - 0.16, 0.15, 0.06, 2.0, rtex.neonCyan);
  }
  for (const u of [-3.4, 3.4]) {
    for (const d of [6, 15, 24, 33]) {
      placeBox(ctx, `pier_${u}_${d}`, u, d, (roomCeilY - floorY) * 0.5, 0.56, roomCeilY - floorY, 0.56, rtex.darkGranite);
    }
  }
  placeFloorPatch(ctx, 'lobby_runner', 0, 18.0, 5.2, 34.0, dtex.arcadeTileFloor, 0.015);

  // --- B. Grand Residential Tower Lobby (Security Desk, Mailboxes, Lifts & Stairs) ---
  addTable(ctx, 'sec_desk', 0, 8.2, 2.8, 0.85, Math.PI, 'banker');
  addRotaryPhone(sc, 'sec_phone', -0.9, 8.2, 0.8, Math.PI);
  addChair(ctx, 'sec_chair', 0, 9.0, Math.PI, { label: 'Security Reception Desk' });
  addMailboxBank(sc, 'apt_mail', -3.0, 5.0, Math.PI * 0.5);
  addInfoBoard(ctx, {
    id: 'directory',
    u: 3.0,
    dIn: 5.0,
    yCenter: 1.72,
    w: 2.0,
    h: 1.25,
    localYaw: -Math.PI * 0.5,
    kind: 'noticeboard',
    title: 'Empress View · Commercial & Apartment Tower',
    subtitle: 'Saddar Karachi Ground-Floor Directory',
    eraBadge: '11-Storey Landmark',
    body: [
      'A prominent Saddar mixed-use tower overlooking Empress Market, featuring 8 bustling ground-floor retail shops below residential flats.',
      'Visit Al-Noor Barber Salon, Empress Tailors, Karachi Medical Store, Saddar Photo Studio, Pakistan Dry Cleaners, Mehran Hardware, Naseem Spice & Nut, Zia Electronics, and the public washroom.',
    ],
    facts: [
      { label: 'Structure', value: '11-Storey Mixed-Use Tower' },
      { label: 'Amenities', value: 'Security Desk · Dual Lifts · Public WC' },
    ],
  });
  const dirGrp = furnGrp.getObjectByName('ev_board_directory');
  if (dirGrp) { dirGrp.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name.endsWith('_face')) (o as THREE.Mesh).material = evtex.lobbyDirectoryMat; }); }
  addPottedPlant(ctx, 'ent_l', -2.4, 1.8);
  addPottedPlant(ctx, 'ent_r', 2.4, 1.8);
  addBench(ctx, 'lobby_b_l', -2.2, 12.2, 2.0, Math.PI * 0.5, 'Lobby Waiting Bench');
  addBench(ctx, 'lobby_b_r', 2.2, 12.2, 2.0, -Math.PI * 0.5, 'Lobby Waiting Bench');
  addWaterCooler(ctx, 'lobby_cooler', 2.2, 16.5, -Math.PI * 0.5);
  // Dual brushed-steel elevators & rising concrete stairs at rear of lobby
  placeBox(ctx, 'lift_core', 0, 29.8, 2.2, 5.4, 4.4, 0.42, rtex.darkGranite);
  placeAt('elev_1', -1.35, 29.55, 1.15, Math.PI, makeMesh(trackLocal(new THREE.PlaneGeometry(1.45, 2.3)), rtex.elevatorDoorsMat, 'ev_el1'));
  placeAt('elev_2', 1.35, 29.55, 1.15, Math.PI, makeMesh(trackLocal(new THREE.PlaneGeometry(1.45, 2.3)), rtex.elevatorDoorsMat, 'ev_el2'));
  for (let s = 0; s < 10; s++) placeBox(ctx, `st_${s}`, 0, 32.0 + s * 0.34, (s + 1) * 0.12, 2.2, (s + 1) * 0.24, 0.34, trimMat);
  addWallClock(ctx, 'lobby_clock', 0, 29.54, 3.6, Math.PI);

  // --- C. Al-Noor Barber Salon (Front Left) ---
  addSign('barber', -4.2, 7.2, 4.4, Math.PI * 0.5, 'AL-NOOR BARBER SALON', 'HOT SHAVE · GROOMING · TONICS', '#2e2740', '#d58c44', '#fef3c7');
  const polePivot = new THREE.Group();
  const poleCyl = makeMesh(trackLocal(new THREE.CylinderGeometry(0.11, 0.11, 0.92, 14)), evtex.barberPoleMat, 'ev_barber_pole_cyl');
  const capTop = makeMesh(trackLocal(new THREE.SphereGeometry(0.12, 10, 8)), tex.chrome, 'ev_bp_t'); capTop.position.y = 0.48;
  const capBot = makeMesh(trackLocal(new THREE.SphereGeometry(0.12, 10, 8)), tex.chrome, 'ev_bp_b'); capBot.position.y = -0.48;
  polePivot.add(poleCyl, capTop, capBot);
  placeAt('barber_pole', -4.5, 4.2, 1.85, 0, polePivot);
  addFramedArt(sc, 'barb_m1', -10.8, 5.2, 1.65, 1.4, 1.2, Math.PI * 0.5, dtex.mirror, tex.chrome);
  addFramedArt(sc, 'barb_m2', -10.8, 8.2, 1.65, 1.4, 1.2, Math.PI * 0.5, dtex.mirror, tex.chrome);
  for (const [idx, d] of [[1, 5.2], [2, 8.2]] as const) {
    placeBox(ctx, `bchair_b_${idx}`, -8.6, d, 0.12, 0.62, 0.24, 0.62, tex.chrome);
    placeBox(ctx, `bchair_s_${idx}`, -8.6, d, 0.56, 0.6, 0.18, 0.6, dtex.velvetCrimson);
    placeBox(ctx, `bchair_bk_${idx}`, -8.32, d, 0.94, 0.14, 0.64, 0.56, dtex.velvetCrimson);
  }
  addBench(ctx, 'barb_wait', -6.0, 9.8, 1.9, Math.PI, 'Barber Salon Waiting Bench');
  addCeilingFan(ctx, 'barb', -8.0, 7.0);
  addCeilingLamp(ctx, 'barb_l', -8.0, 7.0, rtex.neonCyan, 'tube');

  // --- D. Empress Tailors (Front Right) ---
  addSign('tailor', 4.2, 7.2, 4.4, -Math.PI * 0.5, 'EMPRESS TAILORS', 'SHERWANIS · SUITS · ALTERATIONS', '#4f2422', '#dfae48', '#fff4de');
  addClothBoltRack(sc, 'et_r1', 11.4, 6.2, 2.6, -Math.PI * 0.5);
  addClothBoltRack(sc, 'et_r2', 11.4, 9.2, 2.6, -Math.PI * 0.5);
  addShawlRack(sc, 'et_shawls', 8.4, 4.6, 0);
  addTailorMannequin(sc, 'et_man', 6.2, 6.2, dtex.velvetEmerald);
  addTable(ctx, 'et_cut', 8.6, 7.8, 3.0, 0.9, 0, 'books');
  placeBox(ctx, 'et_ruler', 8.6, 7.55, 0.81, 1.0, 0.015, 0.045, agedBrassMat);
  addCashRegister(sc, 'et_reg', 9.7, 7.8, 0, 0.8);
  addFramedArt(sc, 'et_mirror', 6.0, 10.2, 1.25, 0.88, 1.9, Math.PI, dtex.mirror, agedBrassMat);
  addCeilingFan(ctx, 'et', 8.6, 7.6);
  addCeilingLamp(ctx, 'et_l', 8.6, 7.6, rtex.neonWarm, 'pendant');

  // --- E. Karachi Medical Store / Pharmacy (Mid Left) ---
  addSign('med', -4.2, 16.5, 4.8, Math.PI * 0.5, 'KARACHI MEDICAL STORE', 'PRESCRIPTIONS · FIRST AID · CARE', '#184b3e', '#22c55e', '#d1fae5');
  placeBox(ctx, 'med_cross_v', -4.3, 13.6, 2.65, 0.08, 0.68, 0.22, evtex.pharmacyCrossMat);
  placeBox(ctx, 'med_cross_h', -4.3, 13.6, 2.65, 0.08, 0.22, 0.68, evtex.pharmacyCrossMat);
  addRack('med_sh_1', -11.4, 15.2, 3.0, Math.PI * 0.5, evtex.medicineShelfMat);
  addRack('med_sh_2', -11.4, 18.6, 3.0, Math.PI * 0.5, evtex.medicineShelfMat);
  addTable(ctx, 'med_ctr', -7.2, 16.8, 3.6, 0.82, Math.PI * 0.5, 'office');
  addCashRegister(sc, 'med_reg', -7.2, 15.6, Math.PI * 0.5, 0.8);
  addChair(ctx, 'med_bp', -7.2, 19.6, 0, { label: 'Pharmacy Checkup Chair' });
  addCeilingFan(ctx, 'med', -8.4, 16.8);
  addCeilingLamp(ctx, 'med_l', -8.4, 16.8, rtex.neonCyan, 'tube');

  // --- F. Saddar Photo Studio (Mid Right) ---
  addSign('photo', 4.2, 16.5, 4.8, -Math.PI * 0.5, 'SADDAR PHOTO STUDIO', 'PASSPORT · PORTRAITS · FILM', '#1c3a57', '#e29f38', '#f6f2e8');
  addFramedArt(sc, 'photo_bg', 11.4, 16.8, 1.55, 3.2, 2.6, -Math.PI * 0.5, evtex.photoBackdropMat, wroughtIronMat);
  addFramedArt(sc, 'photo_gallery', 8.4, 12.8, 1.85, 2.4, 1.5, 0, evtex.portraitWallMat);
  // Tripod vintage camera + 2 softbox studio lights
  placeBox(ctx, 'cam_tripod', 7.4, 16.8, 0.68, 0.14, 1.36, 0.14, wroughtIronMat);
  placeBox(ctx, 'cam_body', 7.4, 16.8, 1.44, 0.34, 0.24, 0.26, wroughtIronMat);
  placeBox(ctx, 'softbox_1', 9.2, 14.8, 1.55, 0.2, 0.68, 0.68, rtex.neonCyan);
  placeBox(ctx, 'softbox_2', 9.2, 18.8, 1.55, 0.2, 0.68, 0.68, rtex.neonCyan);
  addTable(ctx, 'photo_ctr', 6.4, 19.8, 2.4, 0.78, 0, 'banker');
  addChair(ctx, 'photo_stool', 10.2, 16.8, -Math.PI * 0.5, { label: 'Portrait Studio Stool' });
  addCeilingFan(ctx, 'photo', 8.6, 16.8);
  addCeilingLamp(ctx, 'photo_l', 8.6, 16.8, rtex.neonCyan, 'tube');

  // --- G. Pakistan Dry Cleaners (Rear Left) ---
  addSign('dryclean', -4.2, 26.5, 4.8, Math.PI * 0.5, 'PAKISTAN DRY CLEANERS', 'STEAM PRESS · COATS · STARCHING', '#2c3244', '#d67845', '#fff4de');
  addRack('dc_rail_1', -11.2, 24.8, 3.0, Math.PI * 0.5, evtex.dryCleanSleevesMat);
  addRack('dc_rail_2', -11.2, 28.4, 3.0, Math.PI * 0.5, evtex.dryCleanSleevesMat);
  addTable(ctx, 'dc_iron', -8.0, 26.5, 2.0, 0.62, Math.PI * 0.5, 'none');
  placeBox(ctx, 'iron_prop', -8.0, 26.5, 0.86, 0.16, 0.12, 0.24, tex.chrome);
  addTable(ctx, 'dc_ctr', -6.0, 25.0, 2.2, 0.78, Math.PI * 0.5, 'books');
  addCashRegister(sc, 'dc_reg', -6.0, 25.6, Math.PI * 0.5, 0.8);
  addCeilingFan(ctx, 'dc', -8.4, 26.6);
  addCeilingLamp(ctx, 'dc_l', -8.4, 26.6, rtex.neonCyan, 'tube');

  // --- H. Mehran Hardware (Rear Right) ---
  addSign('hw', 4.2, 26.5, 4.8, -Math.PI * 0.5, 'MEHRAN HARDWARE', 'TOOLS · PAINT · PADLOCKS · PVC', '#5c3c22', '#eab245', '#fff3db');
  addRack('hw_peg', 11.2, 24.8, 3.2, -Math.PI * 0.5, evtex.hardwarePegMat);
  addRack('hw_paint', 11.2, 28.4, 3.2, -Math.PI * 0.5, evtex.paintTinsMat);
  addTable(ctx, 'hw_ctr', 7.4, 26.5, 2.8, 0.82, -Math.PI * 0.5, 'books');
  addCashRegister(sc, 'hw_reg', 7.4, 25.6, -Math.PI * 0.5, 0.8);
  for (let p = 0; p < 3; p++) placeBox(ctx, `pvc_${p}`, 9.6 + p * 0.28, 29.8, 1.1, 0.16, 2.2, 0.16, tex.porcelain);
  addCeilingFan(ctx, 'hw', 8.6, 26.6);
  addCeilingLamp(ctx, 'hw_l', 8.6, 26.6, rtex.neonWarm, 'tube');

  // --- I. Naseem Spice & Nut (Far Rear Left) ---
  addSign('spice', -4.2, 36.2, 4.8, Math.PI * 0.5, 'NASEEM SPICE & NUT', 'SAFFRON · CARDAMOM · CASHEWS', '#6c2b1e', '#e6b44a', '#fff4df');
  const spiceGrp = new THREE.Group();
  const sbBase = makeMesh(trackLocal(new THREE.BoxGeometry(3.4, 0.86, 0.82)), dtex.darkTeak, 'sp_b'); sbBase.position.y = 0.43;
  const sbBins = makeMesh(trackLocal(new THREE.PlaneGeometry(3.26, 0.72)), evtex.spiceBinsMat, 'sp_bn'); sbBins.position.set(0, 0.9, 0.04); sbBins.rotation.x = -Math.PI * 0.36;
  spiceGrp.add(sbBase, sbBins);
  placeAt('spice_bins', -8.6, 35.6, 0, 0, spiceGrp);
  for (let i = 0; i < 4; i++) placeBox(ctx, `ev_sack_${i}`, -10.8 + i * 1.1, 38.4, 0.42, 0.68, 0.84, 0.56, tex.woodFloor);
  addCeilingFan(ctx, 'spice', -8.6, 36.6);
  addCeilingLamp(ctx, 'spice_l', -8.6, 36.6, rtex.neonWarm, 'pendant');

  // --- J. Zia Electronics (Far Rear Right) ---
  addSign('zia', 4.2, 35.2, 4.4, -Math.PI * 0.5, 'ZIA ELECTRONICS', 'STABILIZERS · FANS · LED · REPAIR', '#20313d', '#3fa7b8', '#eef6f8');
  addRack('zia_peg', 9.2, 35.2, 3.0, -Math.PI * 0.5, rtex.pegboardMat);
  addTable(ctx, 'zia_bench', 6.4, 35.2, 2.4, 0.82, -Math.PI * 0.5, 'office');
  addRotaryPhone(sc, 'zia_phone', 6.4, 34.4, 0.8, -Math.PI * 0.5);
  addCeilingFan(ctx, 'zia', 7.2, 35.2);
  addCeilingLamp(ctx, 'zia_l', 7.2, 35.2, rtex.neonCyan, 'tube');

  // --- K. Public Ceramic-Tiled Washroom (Far Rear Center) ---
  addWashroomZone(ctx, {
    id: 'ev_wc',
    u: -0.6,
    dIn: 39.2,
    w: 4.4,
    d: 5.0,
    stallCount: 2,
    sinkCount: 2,
    lampMat: rtex.neonCyan,
  });
  placeBox(ctx, 'wc_towel', 1.1, 38.0, 1.48, 0.14, 0.34, 0.24, tex.chrome);
  placeBox(ctx, 'wc_bin', 1.0, 38.0, 0.22, 0.26, 0.44, 0.26, tex.steelCabinet);

  const rig: EmpressViewInteractiveRig = {
    doors: doorRigs,
    roomDoors,
    lightSwitch,
    fanSwitch,
    ceilingFans,
    taps,
    seats,
    infoBoards,
    textures: [...tex.allTextures, ...dtex.allTextures, ...rtex.allTextures, ...evtex.allTextures],
    update: (nightFactor: number, elapsedSeconds = 0, dt = 0.016) => {
      lightSwitch.update(nightFactor);
      const step = Math.min(0.1, Math.max(0, dt));
      // Spin classic red-white-blue barber pole continuously!
      polePivot.rotation.y += 2.2 * step;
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
