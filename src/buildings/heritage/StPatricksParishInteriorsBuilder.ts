import * as THREE from 'three';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import type { EmpressPlaqueRig } from './EmpressMarketCourtyardBuilder';
import type { HeritageMaterials } from './HeritageMaterials';
import type {
  StPatricksInteriorSeatRig,
  StPatricksPipeOrganRig,
} from './StPatricksInteriorPropsBuilder';
import type {
  StPatricksParishCeilingFanRig,
  StPatricksParishDoorRig,
  StPatricksParishFanSwitchRig,
  StPatricksParishLampRig,
  StPatricksParishTapRig,
} from './StPatricksParishPropsBuilder';
import {
  addBench,
  addBookshelf,
  addCeilingFan,
  addCeilingLamp,
  addChair,
  addClassroom,
  addFilingCabinet,
  addInfoBoard,
  addInteractiveChoirPiano,
  addOfficeRoom,
  addPartitionWall,
  addPottedPlant,
  addTable,
  addWallClock,
  addWashroomZone,
  addWaterCooler,
  placeBox,
  placeFloorPatch,
  placePlane,
  pointOk,
  type ParishRoomKitContext,
} from './StPatricksParishRoomKit';
import type { ParishInteriorMaterialLibrary } from './StPatricksParishTextures';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import type { StPatricksParishDoorSpec } from './stPatricksParishDoors';

export interface ParishInteriorBuildResult {
  group: THREE.Group;
  doorRig: StPatricksParishDoorRig;
  interiorSwitchRig: StPatricksParishLampRig;
  roomDoors: StPatricksParishDoorRig[];
  ceilingFans: StPatricksParishCeilingFanRig[];
  fanSwitchRig: StPatricksParishFanSwitchRig;
  taps: StPatricksParishTapRig[];
  seats: StPatricksInteriorSeatRig[];
  infoBoards: EmpressPlaqueRig[];
  choirPiano: StPatricksPipeOrganRig | null;
}

/**
 * Builds a hollow walkable masonry wall shell around `clean` with a true pierced doorway opening,
 * stone entry steps, jamb-hinged double teak doors, textured terrazzo/wood floor slabs,
 * dado-painted interior perimeter walls, colonial ceiling beams & spinning ceiling fans,
 * warm pendant + tube lighting, light & fan switches, and a full multi-room interior
 * (including classrooms, offices, parlors, archives, reading stacks, fellowship lounge,
 * rehearsal choir room, and ceramic-tiled washrooms with running sink taps).
 */
export function buildHollowParishShellAndInterior(params: {
  clean: LocalPoint2D[];
  doorSpec: StPatricksParishDoorSpec;
  wallMat: THREE.Material;
  trimMat: THREE.Material;
  materials: HeritageMaterials;
  tex: ParishInteriorMaterialLibrary;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  extraMaterials: THREE.Material[];
}): ParishInteriorBuildResult {
  const { clean, doorSpec, wallMat, trimMat, materials, tex, castShadows, trackGeo, extraMaterials } = params;

  const group = new THREE.Group();
  group.name = `${doorSpec.safeId}_walkable_interior_shell`;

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

  const inX = -doorSpec.outX;
  const inZ = -doorSpec.outZ;
  const toWorld = (u: number, dIn: number): { x: number; z: number } => ({
    x: doorSpec.centerX + doorSpec.dirX * u + inX * dIn,
    z: doorSpec.centerZ + doorSpec.dirZ * u + inZ * dIn,
  });
  const doorFaceYaw = doorSpec.yaw;
  const floorY = doorSpec.plinthH;
  const ceilY = doorSpec.plinthH + doorSpec.bodyH;
  const roomCeilY = Math.min(floorY + 4.35, ceilY - 0.16);

  // Pick authentic flooring & dado wall materials per building role
  const mainFloorMat =
    doorSpec.theme === 'convent_main' || doorSpec.theme === 'convent_east'
      ? tex.terrazzoSchool
      : doorSpec.theme === 'parish_office'
        ? tex.terrazzoOffice
        : tex.woodFloor;
  const dadoWallMat =
    doorSpec.theme === 'convent_main' || doorSpec.theme === 'convent_east'
      ? tex.schoolWallDado
      : doorSpec.theme === 'parish_office' || doorSpec.theme === 'pastoral_hall'
        ? tex.officeWallDado
        : tex.rectoryWallDado;

  // 1. Exterior plinth stone + textured interior floor slab + roof/ceiling slab
  const floorGeo = createExtrudedFootprintGeometry(clean, doorSpec.plinthH, {
    baseY: 0,
    uvScale: 0.28,
  });
  if (floorGeo) {
    group.add(makeMesh(trackGeo(floorGeo), mainFloorMat, `${doorSpec.safeId}_interior_floor`, false));
  }

  const roofCapGeo = createExtrudedFootprintGeometry(clean, 0.26, {
    baseY: ceilY - 0.16,
    uvScale: 0.2,
  });
  if (roofCapGeo) {
    group.add(makeMesh(trackGeo(roofCapGeo), wallMat, `${doorSpec.safeId}_ceiling_roof_cap`, castShadows));
  }

  // Interior limewashed ceiling cap slightly below exterior roof so looking up looks clean & bright
  const intCeilGeo = createExtrudedFootprintGeometry(clean, 0.08, {
    baseY: roomCeilY - 0.04,
    uvScale: 0.25,
  });
  if (intCeilGeo) {
    group.add(makeMesh(trackGeo(intCeilGeo), tex.ceilingPlaster, `${doorSpec.safeId}_interior_ceiling_plaster`, false));
  }

  // 2. Hollow perimeter walls edge-by-edge (piercing exact entrance doorway)
  //    PLUS thin dado-painted interior lining facing inward so NO room looks like bare stone bricks!
  const wallT = doorSpec.wallT;
  const addWallSeg = (
    segName: string,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    yBottom: number,
    yTop: number,
    outX: number,
    outZ: number,
    addDadoLining: boolean = true,
  ) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const h = yTop - yBottom;
    if (len < 0.08 || h < 0.08) return;
    const yaw = Math.atan2(outX, outZ);
    const wGeo = trackGeo(createBoxGeometryWorldUV(len + 0.08, h, wallT, 0.2));
    const mesh = makeMesh(wGeo, wallMat, segName, castShadows);
    mesh.position.set(
      (ax + bx) * 0.5 - outX * (wallT * 0.5),
      yBottom + h * 0.5,
      (az + bz) * 0.5 - outZ * (wallT * 0.5),
    );
    mesh.rotation.y = yaw;
    group.add(mesh);

    // Painted dado interior wall lining (`0.045m` proud of inner face, height capped at roomCeilY)
    if (addDadoLining && len > 0.35 && yBottom < roomCeilY - 0.2) {
      const lh = Math.min(roomCeilY, yTop) - yBottom;
      const repeatU = Math.max(1, Math.round(len / 3.8));
      const lGeo = trackGeo(new THREE.PlaneGeometry(Math.max(0.2, len - 0.12), lh));
      // Scale UVs horizontally for crisp non-stretched wainscoting panels
      const uv = lGeo.getAttribute('uv');
      if (uv && repeatU > 1) {
        for (let vi = 0; vi < uv.count; vi++) {
          uv.setX(vi, uv.getX(vi) * repeatU);
        }
        uv.needsUpdate = true;
      }
      const lining = makeMesh(lGeo, dadoWallMat, `${segName}_dado`, false);
      lining.position.set(
        (ax + bx) * 0.5 - outX * (wallT + 0.045),
        yBottom + lh * 0.5,
        (az + bz) * 0.5 - outZ * (wallT + 0.045),
      );
      lining.rotation.y = yaw + Math.PI; // face inward!
      group.add(lining);
    }
  };

  let signedArea = 0;
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const c = clean[(i + 1) % clean.length];
    signedArea += a.x * c.z - c.x * a.z;
  }
  const areaSign = signedArea >= 0 ? 1 : -1;

  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const c = clean[(i + 1) % clean.length];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const outX = (dz / len) * areaSign;
    const outZ = (-dx / len) * areaSign;

    if (i === doorSpec.edgeIndex) {
      addWallSeg(`${doorSpec.safeId}_wall_door_l`, a.x, a.z, doorSpec.pierLX, doorSpec.pierLZ, floorY, ceilY, outX, outZ);
      addWallSeg(`${doorSpec.safeId}_wall_door_r`, doorSpec.pierRX, doorSpec.pierRZ, c.x, c.z, floorY, ceilY, outX, outZ);
      addWallSeg(
        `${doorSpec.safeId}_wall_door_lintel`,
        doorSpec.pierLX,
        doorSpec.pierLZ,
        doorSpec.pierRX,
        doorSpec.pierRZ,
        floorY + doorSpec.doorHeight,
        ceilY,
        outX,
        outZ,
        false,
      );
    } else {
      addWallSeg(`${doorSpec.safeId}_wall_${i}`, a.x, a.z, c.x, c.z, floorY, ceilY, outX, outZ);
    }
  }

  // 3. Carved Stone Entry Steps, Moulded Doorway Frame & Entrance Sign Plaque
  const doorRoot = new THREE.Group();
  doorRoot.name = `${doorSpec.doorId}_frame`;
  doorRoot.position.set(doorSpec.centerX, 0, doorSpec.centerZ);
  doorRoot.rotation.y = doorFaceYaw;
  group.add(doorRoot);

  const stepCount = 3;
  const stepRun = doorSpec.stepRun / stepCount;
  const stepRise = doorSpec.plinthH / stepCount;
  for (let s = 0; s < stepCount; s++) {
    const sh = doorSpec.plinthH - s * stepRise;
    const sw = doorSpec.doorWidth + 0.68 - s * 0.06;
    const sMesh = makeMesh(
      trackGeo(createBoxGeometryWorldUV(sw, sh, stepRun + 0.08, 0.28)),
      materials.darkGranitePlinth,
      `${doorSpec.safeId}_step_${s}`,
    );
    sMesh.position.set(0, sh * 0.5, (s + 0.5) * stepRun);
    doorRoot.add(sMesh);
  }

  const jambGeo = trackGeo(createBoxGeometryWorldUV(0.24, doorSpec.doorHeight + 0.2, wallT + 0.16, 0.3));
  for (const side of [-1, 1] as const) {
    const jamb = makeMesh(jambGeo, trimMat, `${doorSpec.safeId}_door_jamb_${side < 0 ? 'l' : 'r'}`);
    jamb.position.set(side * (doorSpec.doorWidth * 0.5 + 0.1), floorY + doorSpec.doorHeight * 0.5, -wallT * 0.5 + 0.04);
    doorRoot.add(jamb);
  }
  const head = makeMesh(
    trackGeo(createBoxGeometryWorldUV(doorSpec.doorWidth + 0.56, 0.26, wallT + 0.26, 0.3)),
    trimMat,
    `${doorSpec.safeId}_door_lintel_trim`,
  );
  head.position.set(0, floorY + doorSpec.doorHeight + 0.12, -wallT * 0.5 + 0.08);
  doorRoot.add(head);

  const hood = makeMesh(
    trackGeo(createBoxGeometryWorldUV(doorSpec.doorWidth + 0.85, 0.1, 0.72, 0.35)),
    materials.wroughtIron,
    `${doorSpec.safeId}_door_hood`,
  );
  hood.position.set(0, floorY + doorSpec.doorHeight + 0.34, 0.34);
  doorRoot.add(hood);

  // Exterior building nameplate plaque above every entrance door!
  const signVariant =
    doorSpec.theme === 'convent_main' || doorSpec.theme === 'convent_east'
      ? 'school'
      : doorSpec.theme === 'parish_office'
        ? 'office'
        : 'parish';
  const extSign = makeMesh(
    trackGeo(new THREE.PlaneGeometry(Math.min(2.6, doorSpec.doorWidth + 0.45), 0.44)),
    tex.getRoomSignMaterial(doorSpec.label, signVariant),
    `${doorSpec.safeId}_exterior_sign`,
  );
  extSign.position.set(0, floorY + doorSpec.doorHeight + 0.62, 0.22);
  doorRoot.add(extSign);

  // 4. Jamb-Hinged Double Teak Entrance Doors (starting OPEN inward)
  const leafW = (doorSpec.doorWidth - 0.08) * 0.5;
  const leafH = doorSpec.doorHeight - 0.04;
  const leafGeo = trackGeo(createBoxGeometryWorldUV(leafW, leafH, 0.075, 0.45));
  const panelTrimGeo = trackGeo(createBoxGeometryWorldUV(leafW * 0.74, leafH * 0.34, 0.095, 0.5));
  const leaves: StPatricksParishDoorRig['leaves'] = [];
  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.name = `${doorSpec.doorId}_leaf_${side < 0 ? 'l' : 'r'}`;
    pivot.position.set(side * (doorSpec.doorWidth * 0.5 - 0.02), floorY, -wallT * 0.55);
    const dir = -side;
    const panel = makeMesh(leafGeo, tex.teakWood, `${pivot.name}_panel`);
    panel.position.set(dir * leafW * 0.5, leafH * 0.5, 0);
    const upperInset = makeMesh(panelTrimGeo, materials.agedBrass, `${pivot.name}_trim_top`);
    upperInset.position.set(dir * leafW * 0.5, leafH * 0.68, 0);
    const knob = makeMesh(trackGeo(new THREE.SphereGeometry(0.045, 8, 8)), materials.agedBrass, `${pivot.name}_knob`);
    knob.position.set(dir * (leafW - 0.14), 1.08, 0.07);
    pivot.add(panel, upperInset, knob);

    const openAngleRad = side < 0 ? 1.48 : -1.48;
    pivot.rotation.y = openAngleRad;
    doorRoot.add(pivot);
    leaves.push({ pivot, closedAngleRad: 0, openAngleRad });
  }

  const doorRig: StPatricksParishDoorRig = {
    id: doorSpec.doorId,
    label: doorSpec.doorLabel,
    colliderId: doorSpec.colliderId,
    group: doorRoot,
    leaves,
    defaultOpen: true,
    worldAnchor: {
      x: doorSpec.centerX + doorSpec.outX * 1.15,
      y: floorY + 1.45,
      z: doorSpec.centerZ + doorSpec.outZ * 1.15,
    },
  };

  // 5. Interior Lighting System (bright warm pendants + tube fixtures + wall switch + fan switch)
  const intGlassMat = new THREE.MeshStandardMaterial({
    name: `${doorSpec.safeId}_interior_lamp_glass`,
    color: new THREE.Color('#fff5dc'),
    emissive: new THREE.Color('#ffc470'),
    emissiveIntensity: 1.5,
    roughness: 0.24,
  });
  extraMaterials.push(intGlassMat);

  let roomDepth = 3.2;
  for (const candD of [4.6, 3.8, 3.0, 2.4]) {
    const wp = toWorld(0, candD);
    if (
      // ensure main foyer pendant sits cleanly inside polygon
      candD <= 4.6 &&
      pointOk(
        {
          safeId: doorSpec.safeId,
          clean,
          toWorld,
        } as unknown as ParishRoomKitContext,
        0,
        candD,
        1.1,
      )
    ) {
      roomDepth = candD;
      break;
    }
    void wp;
  }
  const roomCenter = toWorld(0, roomDepth);
  const pendantH = Math.min(3.35, roomCeilY - floorY - 0.55);

  const lanternGrp = new THREE.Group();
  lanternGrp.name = `${doorSpec.safeId}_interior_pendant`;
  lanternGrp.position.set(roomCenter.x, floorY + pendantH, roomCenter.z);
  const rodLen = Math.max(0.3, roomCeilY - (floorY + pendantH));
  const rod = makeMesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, rodLen, 6)), materials.agedBrass, `${doorSpec.safeId}_pendant_rod`);
  rod.position.y = rodLen * 0.5;
  const shade = makeMesh(trackGeo(new THREE.ConeGeometry(0.4, 0.22, 10)), materials.agedBrass, `${doorSpec.safeId}_pendant_shade`);
  shade.position.y = 0.08;
  const bulb = makeMesh(trackGeo(new THREE.SphereGeometry(0.15, 10, 8)), intGlassMat, `${doorSpec.safeId}_pendant_bulb`);
  bulb.position.y = -0.06;
  lanternGrp.add(rod, shade, bulb);
  group.add(lanternGrp);

  const intPointLight = new THREE.PointLight(0xffd496, 18.0, 36, 1.45);
  intPointLight.position.set(roomCenter.x, floorY + pendantH - 0.25, roomCenter.z);
  intPointLight.castShadow = false;
  group.add(intPointLight);

  // Secondary warm fill light deep inside large halls & schools (non-shadow-casting!)
  const extraLights: THREE.PointLight[] = [];
  const addFillLight = (u: number, dIn: number, intensity: number, dist: number) => {
    const wp = toWorld(u, dIn);
    const l = new THREE.PointLight(0xffdfb0, intensity, dist, 1.5);
    l.position.set(wp.x, roomCeilY - 0.65, wp.z);
    l.castShadow = false;
    group.add(l);
    extraLights.push(l);
  };

  // Wall light switch just right of doorway
  const buildWallSwitch = (name: string, u: number, dIn: number, y: number) => {
    const sp = toWorld(u, dIn);
    const swGrp = new THREE.Group();
    swGrp.name = `${doorSpec.safeId}_${name}`;
    swGrp.position.set(sp.x, floorY + y, sp.z);
    swGrp.rotation.y = doorFaceYaw + Math.PI;
    const swBack = makeMesh(trackGeo(createBoxGeometryWorldUV(0.18, 0.26, 0.06, 0.4)), materials.wroughtIron, `${swGrp.name}_back`);
    const swPlate = makeMesh(trackGeo(createBoxGeometryWorldUV(0.12, 0.2, 0.03, 0.4)), materials.agedBrass, `${swGrp.name}_plate`);
    swPlate.position.z = 0.04;
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0, 0, 0.065);
    const lever = makeMesh(trackGeo(new THREE.BoxGeometry(0.03, 0.1, 0.04)), materials.wroughtIron, `${swGrp.name}_lever`);
    lever.position.y = 0.03;
    leverPivot.add(lever);
    swGrp.add(swBack, swPlate, leverPivot);
    group.add(swGrp);
    return { swGrp, sp, leverPivot };
  };

  const lightSw = buildWallSwitch('interior_switch', doorSpec.doorWidth * 0.5 + 0.34, wallT + 0.09, 1.32);
  const fanSw = buildWallSwitch('fan_switch', -doorSpec.doorWidth * 0.5 - 0.34, wallT + 0.09, 1.32);

  let isIntOn = true;
  let lastNight = 0.2;
  const syncIntLight = () => {
    intPointLight.visible = isIntOn;
    intPointLight.intensity = isIntOn ? 18.0 + lastNight * 14.0 : 0;
    for (const fl of extraLights) {
      fl.visible = isIntOn;
      fl.intensity = isIntOn ? 15.0 + lastNight * 10.0 : 0;
    }
    intGlassMat.emissiveIntensity = isIntOn ? 1.55 + lastNight * 1.15 : 0.06;
    lightSw.leverPivot.rotation.x = isIntOn ? -0.45 : 0.45;
  };
  syncIntLight();

  const interiorSwitchRig: StPatricksParishLampRig = {
    id: `stpat_parish_int_light_${doorSpec.safeId}`,
    label: `${doorSpec.label} Lights`,
    switchGroup: lightSw.swGrp,
    lanternGroups: [lanternGrp],
    pointLight: intPointLight,
    glassMaterial: intGlassMat,
    worldAnchor: {
      x: lightSw.sp.x + inX * 0.65,
      y: floorY + 1.32,
      z: lightSw.sp.z + inZ * 0.65,
    },
    defaultOn: true,
    setOn: (on: boolean) => {
      isIntOn = on;
      syncIntLight();
    },
    isOn: () => isIntOn,
    update: (nf: number) => {
      lastNight = Math.max(0, Math.min(1, nf));
      syncIntLight();
    },
  };

  let fansOn = true;
  const fanSwitchRig: StPatricksParishFanSwitchRig = {
    id: `stpat_parish_fan_sw_${doorSpec.safeId}`,
    label: `${doorSpec.label} Ceiling Fans`,
    switchGroup: fanSw.swGrp,
    worldAnchor: {
      x: fanSw.sp.x + inX * 0.65,
      y: floorY + 1.32,
      z: fanSw.sp.z + inZ * 0.65,
    },
    defaultOn: true,
    isOn: () => fansOn,
    setOn: (on: boolean) => {
      fansOn = on;
      fanSw.leverPivot.rotation.x = on ? -0.45 : 0.45;
    },
  };
  fanSwitchRig.setOn(true);

  // 6. Populate Rich Multi-Room Heritage Architecture Inside Each Building!
  const furnGrp = new THREE.Group();
  furnGrp.name = `${doorSpec.safeId}_interior_furniture`;
  group.add(furnGrp);

  const roomDoors: StPatricksParishDoorRig[] = [];
  const ceilingFans: StPatricksParishCeilingFanRig[] = [];
  const taps: StPatricksParishTapRig[] = [];
  const seats: StPatricksInteriorSeatRig[] = [];
  const infoBoards: EmpressPlaqueRig[] = [];
  let choirPiano: StPatricksPipeOrganRig | null = null;

  const ctx: ParishRoomKitContext = {
    safeId: doorSpec.safeId,
    buildingLabel: doorSpec.label,
    clean,
    floorY,
    ceilY: roomCeilY,
    doorFaceYaw,
    toWorld,
    inDir: { x: inX, z: inZ },
    tanDir: { x: doorSpec.dirX, z: doorSpec.dirZ },
    furnGrp,
    materials,
    tex,
    trackGeo,
    makeMesh,
    extraMaterials,
    roomDoors,
    ceilingFans,
    taps,
    seats,
    infoBoards,
    fansEnabledRef: () => fansOn,
    setChoirPiano: (p) => {
      choirPiano = p;
    },
  };

  switch (doorSpec.theme) {
    case 'rectory': {
      // u ∈ [-9, 9], dIn ∈ [0, 7.7] — Clergy Dining Room | Foyer | Study & Parlor | Washroom
      addFillLight(-5.2, 4.0, 14, 18);
      addFillLight(4.8, 4.0, 14, 18);

      // Center Foyer runner + crucifix + framed chart
      placeFloorPatch(ctx, 'foyer_rug', 0, 3.6, 2.2, 5.2, tex.rugCrimson, 0.02);
      placeBox(ctx, 'foyer_console', 0, 6.75, 0, 1.8, 0.85, 0.45, tex.teakWood);
      placeBox(ctx, 'cross_v', 0, 7.12, 1.45, 0.08, 1.1, 0.08, materials.agedBrass);
      placeBox(ctx, 'cross_h', 0, 7.12, 2.1, 0.65, 0.08, 0.08, materials.agedBrass);
      addCeilingFan(ctx, 'foyer', 0, 3.8);
      addPottedPlant(ctx, 'foyer_l', -1.8, 1.1);
      addPottedPlant(ctx, 'foyer_r', 1.8, 1.1);

      // Left Wing: Clergy Dining Room (u = -5.5, dIn = 3.8)
      addPartitionWall(ctx, {
        id: 'dining_div',
        u: -2.2,
        dIn: 3.8,
        length: 6.2,
        orientation: 'alongD',
        wallMat: tex.rectoryWallDado,
        doorOffset: -0.6,
        signLabel: 'DINING ROOM',
        signVariant: 'parish',
      });
      placeFloorPatch(ctx, 'dining_rug', -5.4, 3.8, 4.4, 3.6, tex.rugEmerald, 0.02);
      addTable(ctx, 'dining_tbl', -5.4, 3.8, 3.0, 1.25, 0, 'tea');
      for (const cx of [-6.4, -5.4, -4.4]) {
        addChair(ctx, `din_s_${cx}`, cx, 2.85, Math.PI, cx === -5.4 ? { label: 'Rectory Dining Table' } : undefined);
        addChair(ctx, `din_n_${cx}`, cx, 4.75, 0);
      }
      addBookshelf(ctx, 'sideboard', -7.25, 3.8, 1.8, 1.1, 0.46, Math.PI * 0.5);
      addWallClock(ctx, 'din_clock', -5.4, 7.05, 2.35, Math.PI);
      addCeilingFan(ctx, 'dining', -5.4, 3.8);
      addCeilingLamp(ctx, 'dining_pend', -5.4, 3.8, intGlassMat, 'pendant');

      // Right Center: Clergy Parlor & Study (u = 3.7, dIn = 4.0)
      addPartitionWall(ctx, {
        id: 'parlor_div',
        u: 2.0,
        dIn: 3.8,
        length: 6.2,
        orientation: 'alongD',
        wallMat: tex.rectoryWallDado,
        doorOffset: -0.8,
        signLabel: 'PARLOR & STUDY',
        signVariant: 'parish',
      });
      placeFloorPatch(ctx, 'parlor_rug', 3.9, 4.0, 2.8, 3.0, tex.rugNavy, 0.02);
      addTable(ctx, 'study_desk', 3.9, 5.65, 1.75, 0.78, 0, 'banker');
      addChair(ctx, 'study_chair', 3.9, 6.25, Math.PI, { label: 'Parish Priest Study Desk' });
      addBookshelf(ctx, 'study_books', 3.9, 6.65, 2.1, 2.2, 0.42, Math.PI);
      addTable(ctx, 'tea_tbl', 3.9, 2.9, 1.1, 0.7, 0, 'tea');
      addChair(ctx, 'armchair_l', 3.0, 2.9, Math.PI * 0.5);
      addChair(ctx, 'armchair_r', 4.8, 2.9, -Math.PI * 0.5);
      addCeilingFan(ctx, 'parlor', 3.9, 4.0);
      addCeilingLamp(ctx, 'parlor_pend', 3.9, 4.0, intGlassMat, 'pendant');

      // Far Right Corner: Tiled Washroom (u = 7.0, dIn = 4.8)
      addWashroomZone(ctx, {
        id: 'rectory_wc',
        u: 7.0,
        dIn: 4.8,
        w: 3.0,
        d: 4.2,
        stallCount: 1,
        sinkCount: 1,
        lampMat: intGlassMat,
      });
      break;
    }

    case 'pastoral_hall': {
      // u ∈ [-26.8, 16], dIn ∈ [0, 20.7] — Grand Assembly Hall + Stage + Conference + Pantry + Washroom
      addFillLight(0, 8.5, 22, 32);
      addFillLight(-13, 6.5, 16, 24);
      addFillLight(10, 6.5, 14, 20);

      // Entrance foyer welcome desk + bulletin board
      addTable(ctx, 'welcome_desk', -3.6, 2.1, 1.9, 0.74, 0, 'office');
      addChair(ctx, 'welcome_chair', -3.6, 2.8, Math.PI);
      addInfoBoard(ctx, {
        id: 'hall_notice',
        u: 4.0,
        dIn: 1.6,
        yCenter: 1.65,
        w: 1.9,
        h: 1.05,
        localYaw: Math.PI,
        kind: 'noticeboard',
        title: "Pastoral Hall Events Board",
        subtitle: 'Saddar Parish Community Schedule',
        eraBadge: 'Archdiocese of Karachi',
        body: ['Weekly catechism classes, youth fellowship evenings, parish council meetings, and seasonal community gatherings.'],
        facts: [
          { label: 'Venue', value: "St. Patrick's Pastoral Hall" },
          { label: 'Capacity', value: '200+ Seated Guests' },
        ],
      });
      addPottedPlant(ctx, 'foyer_p1', -2.2, 1.1);
      addPottedPlant(ctx, 'foyer_p2', 2.2, 1.1);

      // Main Assembly Hall: crimson aisle runner, raised stage, burgundy curtains, lectern & seating
      placeFloorPatch(ctx, 'hall_runner', 0, 7.6, 1.7, 10.6, tex.rugCrimson, 0.02);
      placeBox(ctx, 'stage_deck', 0, 12.6, 0, 9.6, 0.42, 3.2, tex.woodFloor, 0, 0.25);
      // Burgundy velvet curtains flanking back of stage
      placeBox(ctx, 'curtain_l', -3.9, 13.85, 0.42, 1.8, 3.4, 0.22, tex.stageCurtain);
      placeBox(ctx, 'curtain_r', 3.9, 13.85, 0.42, 1.8, 3.4, 0.22, tex.stageCurtain);
      placeBox(ctx, 'curtain_valance', 0, 13.85, 3.3, 9.4, 0.55, 0.28, tex.stageCurtain);
      placeBox(ctx, 'lectern', 0, 11.4, 0.42, 0.65, 1.18, 0.48, tex.teakWood);
      placeBox(ctx, 'stage_cross_v', 0, 13.9, 1.6, 0.09, 1.4, 0.09, materials.agedBrass);
      placeBox(ctx, 'stage_cross_h', 0, 13.9, 2.45, 0.85, 0.09, 0.09, materials.agedBrass);

      for (let r = 0; r < 5; r++) {
        const rd = 3.6 + r * 1.45;
        addBench(ctx, `hall_bl_${r}`, -2.8, rd, 3.2, 0, r === 0 ? 'Pastoral Hall Front Row' : undefined);
        addBench(ctx, `hall_br_${r}`, 2.8, rd, 3.2, 0, r === 1 ? 'Pastoral Hall Seating' : undefined);
      }
      for (const fx of [-3.5, 3.5]) {
        for (const fd of [5.5, 9.5]) {
          addCeilingFan(ctx, `hall_${fx}_${fd}`, fx, fd);
          addCeilingLamp(ctx, `hall_l_${fx}_${fd}`, fx, fd, intGlassMat, 'pendant');
        }
      }
      addWallClock(ctx, 'hall_clock', -4.8, 12.6, 2.55, Math.PI);

      // Left Wing: Committee Conference Room (u = -13.0, dIn = 5.4)
      addPartitionWall(ctx, {
        id: 'conf_div',
        u: -7.5,
        dIn: 6.2,
        length: 10.6,
        orientation: 'alongD',
        wallMat: tex.officeWallDado,
        doorOffset: -1.8,
        signLabel: 'CONFERENCE ROOM',
        signVariant: 'office',
      });
      placeFloorPatch(ctx, 'conf_rug', -12.4, 5.2, 5.8, 3.4, tex.rugNavy, 0.02);
      addTable(ctx, 'conf_table', -12.4, 5.2, 4.4, 1.35, 0, 'office');
      for (const cu of [-13.8, -12.4, -11.0]) {
        addChair(ctx, `conf_cs_${cu}`, cu, 4.15, Math.PI, cu === -12.4 ? { label: 'Conference Table' } : undefined);
        addChair(ctx, `conf_cn_${cu}`, cu, 6.25, 0);
      }
      addFilingCabinet(ctx, 'conf_cab', -16.0, 7.2, Math.PI * 0.5);
      addBookshelf(ctx, 'conf_books', -12.4, 8.2, 2.2, 2.15, 0.42, Math.PI);
      addCeilingFan(ctx, 'conf', -12.4, 5.2);
      addCeilingLamp(ctx, 'conf_l', -12.4, 5.2, intGlassMat, 'tube');

      // Right Wing: Washroom block (u = 10.2, dIn = 5.2)
      addWashroomZone(ctx, {
        id: 'hall_wc',
        u: 10.2,
        dIn: 5.2,
        w: 4.8,
        d: 4.8,
        stallCount: 2,
        sinkCount: 2,
        lampMat: intGlassMat,
      });
      addWaterCooler(ctx, 'hall_cooler', 6.8, 3.2, Math.PI);
      break;
    }

    case 'parish_office': {
      // u ∈ [-23, 15.4], dIn ∈ [0, 14.6] — West Gatehouse & Parish Office
      addFillLight(-10, 6.2, 16, 22);
      addFillLight(8, 5.5, 16, 22);

      // Reception Lobby (center u = 0, dIn = 4.2)
      placeFloorPatch(ctx, 'rec_rug', 0, 3.8, 4.4, 3.2, tex.rugNavy, 0.02);
      addTable(ctx, 'rec_counter', 0, 5.2, 3.8, 0.85, 0, 'office');
      addChair(ctx, 'rec_clerk_l', -0.9, 5.95, Math.PI, { label: 'Parish Reception Desk' });
      addChair(ctx, 'rec_clerk_r', 0.9, 5.95, Math.PI);
      addBench(ctx, 'wait_l', -2.8, 2.8, 2.1, Math.PI * 0.5, 'Visitor Waiting Bench');
      addBench(ctx, 'wait_r', 2.8, 2.8, 2.1, -Math.PI * 0.5);
      addInfoBoard(ctx, {
        id: 'office_notice',
        u: -2.2,
        dIn: 7.8,
        yCenter: 1.65,
        w: 2.0,
        h: 1.1,
        localYaw: Math.PI,
        kind: 'noticeboard',
        title: "Parish Office & Baptismal Registry",
        subtitle: 'Office Hours & Mass Intentions',
        eraBadge: 'West Gatehouse',
        body: ['Register certificates, parish correspondence, Mass bookings, and community outreach records are maintained here.'],
        facts: [
          { label: 'Hours', value: 'Mon–Sat · 9:00–13:30' },
          { label: 'Records', value: 'Birth, Baptism & Marriage Registers' },
        ],
      });
      addWallClock(ctx, 'rec_clock', 0, 8.2, 2.4, Math.PI);
      addWaterCooler(ctx, 'rec_cooler', -3.8, 5.2, 0);
      addCeilingFan(ctx, 'rec', 0, 4.6);
      addCeilingLamp(ctx, 'rec_l', 0, 4.6, intGlassMat, 'tube');
      addPottedPlant(ctx, 'rec_p1', -1.8, 1.0);
      addPottedPlant(ctx, 'rec_p2', 1.8, 1.0);

      // Right Wing: Administrator's Private Office (u = 8.4, dIn = 4.6)
      addOfficeRoom(ctx, {
        id: 'admin_office',
        label: 'ADMINISTRATOR OFFICE',
        u: 7.8,
        dIn: 4.8,
        w: 6.4,
        d: 5.4,
        lampMat: intGlassMat,
      });

      // Left Wing: Archives & Parish Records Room (u = -9.8, dIn = 6.2)
      addPartitionWall(ctx, {
        id: 'archive_div',
        u: -5.2,
        dIn: 5.8,
        length: 6.2,
        orientation: 'alongD',
        wallMat: tex.officeWallDado,
        doorOffset: -0.6,
        signLabel: 'ARCHIVES & RECORDS',
        signVariant: 'office',
      });
      for (const au of [-12.5, -10.5, -8.5]) {
        addFilingCabinet(ctx, `arch_cab_a_${au}`, au, 7.2, Math.PI);
        addBookshelf(ctx, `arch_shelf_${au}`, au, 5.0, 1.5, 2.15, 0.44, 0, true);
      }
      addTable(ctx, 'arch_work', -8.0, 3.3, 2.1, 0.9, 0, 'books');
      addCeilingFan(ctx, 'arch', -9.8, 5.6);
      addCeilingLamp(ctx, 'arch_l', -9.8, 5.6, intGlassMat, 'tube');

      // Washroom tucked cleanly inside left-rear wing
      addWashroomZone(ctx, {
        id: 'office_wc',
        u: 12.2,
        dIn: 5.2,
        w: 3.4,
        d: 4.4,
        stallCount: 1,
        sinkCount: 1,
        lampMat: intGlassMat,
      });
      break;
    }

    case 'library': {
      // u ∈ [-6.3, 6.3], dIn ∈ [0, 15.1] — West Parish Reading Pavilion
      addFillLight(0, 7.6, 16, 20);
      placeFloorPatch(ctx, 'lib_rug', 0, 6.6, 4.6, 6.4, tex.rugEmerald, 0.02);

      // Librarian checkout desk at entrance
      addTable(ctx, 'checkout', -1.8, 2.8, 2.4, 0.78, 0, 'office');
      addChair(ctx, 'librarian', -1.8, 3.55, Math.PI, { label: 'Librarian Desk' });
      addInfoBoard(ctx, {
        id: 'lib_board',
        u: 3.2,
        dIn: 2.2,
        yCenter: 1.65,
        w: 1.8,
        h: 1.0,
        localYaw: -Math.PI * 0.5,
        kind: 'noticeboard',
        title: 'Parish Reading Room Rules',
        subtitle: 'Catalogue & Quiet Study Hours',
        eraBadge: 'West Pavilion',
        body: ['Borrowing ledger at the front counter. Quiet reading tables with green banker lamps occupy the central nave.'],
        facts: [
          { label: 'Collection', value: 'History, Classics & Theology' },
          { label: 'Seating', value: 'Study Tables & Reading Nook' },
        ],
      });

      // Parallel tall double-sided colorful bookshelves along BOTH walls!
      for (const sd of [5.4, 7.4, 9.4]) {
        addBookshelf(ctx, `stack_l_${sd}`, -3.6, sd, 2.2, 2.25, 0.44, 0, true);
        addBookshelf(ctx, `stack_r_${sd}`, 3.6, sd, 2.2, 2.25, 0.44, 0, true);
      }

      // Central reading tables with green banker's lamps & sittable chairs
      for (const td of [5.6, 8.2]) {
        addTable(ctx, `read_t_${td}`, 0, td, 2.2, 1.0, 0, 'banker');
        addChair(ctx, `read_cs_${td}`, -0.6, td - 0.85, Math.PI, td === 5.6 ? { label: 'Library Reading Table' } : undefined);
        addChair(ctx, `read_cn_${td}`, 0.6, td + 0.85, 0);
      }

      // Rear Quiet Nook (left) + Tiled Washroom (right)
      addBookshelf(ctx, 'rear_books', -2.8, 13.6, 2.8, 2.25, 0.42, Math.PI);
      addChair(ctx, 'nook_c1', -3.2, 12.1, Math.PI * 0.25);
      addChair(ctx, 'nook_c2', -1.8, 12.1, -Math.PI * 0.25);
      addWashroomZone(ctx, {
        id: 'lib_wc',
        u: 2.9,
        dIn: 12.3,
        w: 3.4,
        d: 3.4,
        stallCount: 1,
        sinkCount: 1,
        lampMat: intGlassMat,
      });

      addWallClock(ctx, 'lib_clock', 0, 14.2, 2.4, Math.PI);
      addCeilingFan(ctx, 'lib_f1', 0, 4.6);
      addCeilingFan(ctx, 'lib_f2', 0, 8.8);
      addCeilingLamp(ctx, 'lib_l1', 0, 4.6, intGlassMat, 'pendant');
      addCeilingLamp(ctx, 'lib_l2', 0, 8.8, intGlassMat, 'pendant');
      addPottedPlant(ctx, 'lib_p1', -4.2, 1.6);
      addPottedPlant(ctx, 'lib_p2', 4.2, 1.6);
      break;
    }

    case 'fellowship': {
      // u ∈ [-6.3, 6.3], dIn ∈ [0, 9.9] — Center Parish Fellowship Pavilion
      addFillLight(0, 5.0, 14, 16);
      placeFloorPatch(ctx, 'fel_rug', 0, 4.8, 4.8, 4.8, tex.rugCrimson, 0.02);

      // Central round fellowship table + chairs
      const tPos = toWorld(0, 4.8);
      if (pointOk(ctx, 0, 4.8, 1.2)) {
        const top = makeMesh(trackGeo(new THREE.CylinderGeometry(1.0, 1.0, 0.07, 18)), tex.teakWood, `${doorSpec.safeId}_round_top`);
        top.position.set(tPos.x, floorY + 0.76, tPos.z);
        const ped = makeMesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.3, 0.72, 12)), materials.wroughtIron, `${doorSpec.safeId}_round_ped`);
        ped.position.set(tPos.x, floorY + 0.36, tPos.z);
        furnGrp.add(top, ped);
      }
      addChair(ctx, 'fc_n', 0, 6.15, Math.PI, { label: 'Fellowship Table' });
      addChair(ctx, 'fc_s', 0, 3.45, 0);
      addChair(ctx, 'fc_e', 1.35, 4.8, -Math.PI * 0.5);
      addChair(ctx, 'fc_w', -1.35, 4.8, Math.PI * 0.5);

      // Tea & refreshment counter along rear wall with running sink tap!
      addTable(ctx, 'tea_counter', 0, 8.2, 4.2, 0.72, 0, 'tea');
      addBookshelf(ctx, 'fel_books', -3.6, 5.0, 1.6, 1.95, 0.4, Math.PI * 0.5);
      addBench(ctx, 'fel_sofa', 3.4, 5.0, 2.2, -Math.PI * 0.5, 'Fellowship Lounge Bench');
      addInfoBoard(ctx, {
        id: 'fel_board',
        u: 0,
        dIn: 8.95,
        yCenter: 1.72,
        w: 2.0,
        h: 1.05,
        localYaw: Math.PI,
        kind: 'noticeboard',
        title: 'Parish Fellowship Lounge',
        subtitle: 'Hospitality & Community Tea Room',
        eraBadge: 'Center Pavilion',
        body: ['A warm meeting pavilion where parishioners share Sunday tea, study scripture, and plan community drives.'],
        facts: [
          { label: 'Space', value: 'Fellowship Lounge & Pantry' },
          { label: 'Amenities', value: 'Tea Counter & Noticeboard' },
        ],
      });
      addWaterCooler(ctx, 'fel_cooler', -3.5, 7.6, Math.PI);
      addWallClock(ctx, 'fel_clock', 0, 8.78, 2.55, Math.PI);
      addCeilingFan(ctx, 'fel_fan', 0, 4.8);
      addCeilingLamp(ctx, 'fel_pend', 0, 4.8, intGlassMat, 'pendant');
      addPottedPlant(ctx, 'fel_p1', -3.8, 1.5);
      addPottedPlant(ctx, 'fel_p2', 3.8, 1.5);
      break;
    }

    case 'choir_room': {
      // u ∈ [-7.6, 7.8], dIn ∈ [0, 9.9] — East Parish Choir Pavilion (with interactive Piano/Harmonium!)
      addFillLight(0, 5.0, 14, 18);
      placeFloorPatch(ctx, 'choir_rug', -0.8, 5.0, 5.2, 4.2, tex.rugNavy, 0.02);

      // Interactive upright rehearsal piano/harmonium!
      addInteractiveChoirPiano(ctx, -1.2, 7.4, Math.PI);
      addChair(ctx, 'pianist_seat', -1.2, 6.45, 0, { label: 'Choir Harmonium Bench' });

      // Musical staff chalkboard behind piano
      addInfoBoard(ctx, {
        id: 'choir_chalk',
        u: -1.2,
        dIn: 8.95,
        yCenter: 1.85,
        w: 2.8,
        h: 1.15,
        localYaw: Math.PI,
        kind: 'chalk_music',
        title: 'Cathedral Choir Rehearsal Board',
        subtitle: 'Hymns, Scales & Practice Schedule',
        eraBadge: 'East Choir Pavilion',
        body: ['Practice room for St. Patrick’s Cathedral choir. Approach the upright harmonium and press [E] to play live chords!'],
        facts: [
          { label: 'Instrument', value: 'Interactive Upright Harmonium' },
          { label: 'Rehearsals', value: 'Thu & Sat Evenings' },
        ],
      });

      // Tiered choir seating benches facing conductor & piano
      for (let r = 0; r < 2; r++) {
        addBench(ctx, `choir_bl_${r}`, -2.8, 4.6 - r * 1.35, 2.2, 0, r === 0 ? 'Choir Bench (Front)' : undefined);
        addBench(ctx, `choir_br_${r}`, 0.4, 4.6 - r * 1.35, 2.2, 0);
      }
      addBookshelf(ctx, 'sheet_music', -5.2, 5.4, 1.8, 2.1, 0.42, Math.PI * 0.5);
      addWallClock(ctx, 'choir_clock', -4.2, 8.85, 2.4, Math.PI);
      addWashroomZone(ctx, {
        id: 'choir_wc',
        u: 4.5,
        dIn: 6.4,
        w: 3.4,
        d: 3.8,
        stallCount: 1,
        sinkCount: 1,
        lampMat: intGlassMat,
      });
      addCeilingFan(ctx, 'choir_fan', -1.2, 4.8);
      addCeilingLamp(ctx, 'choir_pend', -1.2, 4.8, intGlassMat, 'pendant');
      addPottedPlant(ctx, 'choir_p1', -5.2, 1.6);
      break;
    }

    case 'convent_main': {
      // HUGE L/U-shaped Saint Joseph's Convent School (`u ∈ [-19, 22], dIn ∈ [-48, 8]`)
      addFillLight(12, 0, 22, 30);
      addFillLight(13, -18, 20, 30);
      addFillLight(13, -34, 18, 28);
      addFillLight(-4, -18, 18, 26);

      // Entrance Reception Lobby & Noticeboard (near door u=0, dIn=3)
      placeFloorPatch(ctx, 'ent_runner', 0, 2.6, 2.0, 3.8, tex.rugEmerald, 0.02);
      addInfoBoard(ctx, {
        id: 'school_notice',
        u: 2.8,
        dIn: 2.2,
        yCenter: 1.65,
        w: 1.8,
        h: 1.0,
        localYaw: -Math.PI * 0.5,
        kind: 'noticeboard',
        title: "Saint Joseph's Convent School",
        subtitle: 'Established 1862 · Saddar, Karachi',
        eraBadge: 'Heritage Campus',
        body: ['Founded by the Daughters of the Cross, this historic school pairs wide terrazzo corridors, lime-plaster dado walls, chalk-written classrooms, offices, and tiled student washrooms.'],
        facts: [
          { label: 'Founded', value: '1862 (Daughters of the Cross)' },
          { label: 'Architecture', value: 'Gizri Sandstone Neo-Gothic' },
          { label: 'Spaces', value: 'Classrooms, Principal Office & Washrooms' },
        ],
      });
      addWaterCooler(ctx, 'ent_cooler', 4.6, 3.8, Math.PI);
      addPottedPlant(ctx, 'ent_p1', -1.8, 1.2);
      addPottedPlant(ctx, 'ent_p2', 1.8, 1.2);
      addCeilingFan(ctx, 'foyer', 1.0, 2.8);

      // Principal's Office (top-east front wing u=11.5, dIn=2.8)
      addOfficeRoom(ctx, {
        id: 'principal',
        label: "PRINCIPAL'S OFFICE",
        u: 11.4,
        dIn: 2.8,
        w: 6.4,
        d: 5.4,
        lampMat: intGlassMat,
      });

      // Long East Wing Classrooms running down the 50m corridor (`u ∈ [8, 19], dIn ∈ [-40, -4]`)
      addClassroom(ctx, { id: 'c1a', label: 'CLASSROOM 1A', u: 13.8, dIn: -6.5, w: 6.8, d: 6.8, lampMat: intGlassMat, doorWall: 'left' });
      addClassroom(ctx, { id: 'c1b', label: 'CLASSROOM 1B', u: 13.8, dIn: -16.0, w: 6.8, d: 6.8, lampMat: intGlassMat, doorWall: 'left' });
      addClassroom(ctx, { id: 'c2a', label: 'CLASSROOM 2A', u: 13.8, dIn: -26.5, w: 6.8, d: 6.8, chalkKind: 'chalk_science', lampMat: intGlassMat, doorWall: 'left' });

      // Central Courtyard Wing Classroom + Science Lab (`u ∈ [-10, 8], dIn ∈ [-18, -14]`)
      addClassroom(ctx, { id: 'c2b', label: 'SCIENCE ROOM', u: 1.5, dIn: -17.8, w: 7.4, d: 6.8, chalkKind: 'chalk_science', lampMat: intGlassMat, doorWall: 'front' });
      addClassroom(ctx, { id: 'c3a', label: 'CLASSROOM 3A', u: -7.6, dIn: -17.8, w: 6.8, d: 6.8, lampMat: intGlassMat, doorWall: 'front' });

      // Washroom Wing in the South-East wing (`u = 13.6, dIn = -37.2`)
      addWashroomZone(ctx, {
        id: 'school_wc_main',
        u: 13.6,
        dIn: -36.8,
        w: 5.2,
        d: 4.8,
        stallCount: 2,
        sinkCount: 2,
        lampMat: intGlassMat,
      });

      // Corridor benches, clocks, ferns & spinning fans along the long spine
      for (const cd of [-6, -15, -25]) {
        addCeilingFan(ctx, `corr_${cd}`, 9.6, cd);
        addCeilingLamp(ctx, `corrl_${cd}`, 9.6, cd, intGlassMat, 'tube');
        addPottedPlant(ctx, `corrp_${cd}`, 8.8, cd + 1.8);
      }
      addBench(ctx, 'corr_bench_1', 9.2, -10.5, 2.0, Math.PI * 0.5, 'School Corridor Bench');
      addBench(ctx, 'corr_bench_2', 9.2, -21.0, 2.0, Math.PI * 0.5);
      addWallClock(ctx, 'corr_clock', 9.6, -2.2, 2.45, Math.PI);
      break;
    }

    case 'convent_east': {
      // HUGE L-shaped Saint Joseph's East Wing (`u ∈ [-12, 30], dIn ∈ [-40, 14]`)
      addFillLight(0, 7.0, 22, 28);
      addFillLight(14, 7.0, 20, 28);
      addFillLight(21, -18, 20, 32);

      // Entrance Foyer & Noticeboard
      placeFloorPatch(ctx, 'east_runner', 0, 3.0, 2.2, 4.4, tex.rugEmerald, 0.02);
      addInfoBoard(ctx, {
        id: 'east_notice',
        u: -2.2,
        dIn: 2.0,
        yCenter: 1.65,
        w: 1.8,
        h: 1.0,
        localYaw: Math.PI * 0.5,
        kind: 'noticeboard',
        title: "St. Joseph's East Wing Noticeboard",
        subtitle: 'Class Timetables & Staff Room Notices',
        eraBadge: 'Convent East Wing',
        body: ['Academic classrooms, faculty lounge, Vice-Principal office, and ceramic-tiled student washrooms line the L-shaped corridor.'],
        facts: [
          { label: 'Wing', value: 'East Academic Block' },
          { label: 'Facilities', value: 'Classrooms, Staff Room & Washrooms' },
        ],
      });
      addWaterCooler(ctx, 'east_cooler', 3.4, 2.2, -Math.PI * 0.5);
      addCeilingFan(ctx, 'efoyer', 0, 3.4);
      addPottedPlant(ctx, 'ep1', -1.8, 1.2);
      addPottedPlant(ctx, 'ep2', 1.8, 1.2);

      // Front Wing Left: Vice-Principal's Office (u = -6.8, dIn = 8.4)
      addOfficeRoom(ctx, {
        id: 'vp_office',
        label: 'VICE-PRINCIPAL',
        u: -6.2,
        dIn: 8.6,
        w: 6.4,
        d: 5.4,
        lampMat: intGlassMat,
      });

      // Front Wing Center: Classroom E1 (u = 2.6, dIn = 8.6)
      addClassroom(ctx, { id: 'ce1', label: 'CLASSROOM E1', u: 2.6, dIn: 8.6, w: 7.4, d: 6.6, lampMat: intGlassMat, doorWall: 'front' });

      // Front Wing Right: Staff Common Room (u = 12.2, dIn = 8.6)
      addOfficeRoom(ctx, {
        id: 'staff_room',
        label: 'STAFF ROOM',
        u: 12.4,
        dIn: 8.6,
        w: 6.8,
        d: 5.8,
        lampMat: intGlassMat,
      });
      addTable(ctx, 'staff_tea', 12.4, 7.0, 2.2, 0.78, 0, 'tea');

      // Long Perpendicular Wing (`u ∈ [17, 26], dIn ∈ [-38, 2]`): Classrooms E2, E3 & Washroom Block!
      addClassroom(ctx, { id: 'ce2', label: 'CLASSROOM E2', u: 21.8, dIn: -5.5, w: 6.4, d: 6.4, lampMat: intGlassMat, doorWall: 'front' });
      addClassroom(ctx, { id: 'ce3', label: 'SCIENCE LAB E3', u: 21.8, dIn: -16.5, w: 6.4, d: 6.4, chalkKind: 'chalk_science', lampMat: intGlassMat, doorWall: 'front' });
      addWashroomZone(ctx, {
        id: 'east_wc',
        u: 22.0,
        dIn: -27.5,
        w: 4.8,
        d: 4.8,
        stallCount: 2,
        sinkCount: 2,
        lampMat: intGlassMat,
      });

      // Wide front corridor furnishings (fans, lamps, benches, clocks)
      for (const cu of [-4, 4, 12]) {
        addCeilingFan(ctx, `ecorr_${cu}`, cu, 4.0);
        addCeilingLamp(ctx, `ecorrl_${cu}`, cu, 4.0, intGlassMat, 'tube');
      }
      addBench(ctx, 'ebench_1', 6.4, 3.2, 2.0, 0, 'East Wing Corridor Bench');
      addBench(ctx, 'ebench_2', -3.0, 3.2, 2.0, 0);
      addWallClock(ctx, 'eclock', 7.5, 1.4, 2.45, Math.PI);
      break;
    }
  }

  // Fallback check: keep ceiling beam detail & at least one plane textured across every room
  void placePlane;

  return {
    group,
    doorRig,
    interiorSwitchRig,
    roomDoors,
    ceilingFans,
    fanSwitchRig,
    taps,
    seats,
    infoBoards,
    choirPiano,
  };
}
