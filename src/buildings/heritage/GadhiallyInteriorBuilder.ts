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
  addBookshelf,
  addCeilingFan,
  addCeilingLamp,
  addChair,
  addFilingCabinet,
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
import {
  addApothecaryCabinet,
  addBakeryVitrine,
  addBrassSamovarCounter,
  addCashRegister,
  addClothBoltRack,
  addColonialColumn,
  addFramedArt,
  addGlassDisplayCounter,
  addGrandfatherClock,
  addIraniCafeTable,
  addLibraryLadder,
  addMailboxBank,
  addMarbleApothecaryCounter,
  addRotaryPhone,
  addShawlRack,
  addSurgicalCabinet,
  addTailorMannequin,
  addVintageTypewriter,
  addWallSconce,
  type GadhiallyShopCtx,
} from './GadhiallyShopProps';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  GADHIALLY_GND_H,
  GADHIALLY_PLINTH_H,
  type GadhiallyDoorSpec,
} from './gadhiallyDoors';
import type { HeritageMaterials } from './HeritageMaterials';

export interface GadhiallyInteractiveRig {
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

export interface GadhiallyInteriorBuildResult {
  group: THREE.Group;
  rig: GadhiallyInteractiveRig;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
}

function makeStubHeritageMats(
  teak: THREE.Material,
  wroughtIron: THREE.Material,
  agedBrass: THREE.Material,
): HeritageMaterials {
  return {
    gothicTimberLouver: teak,
    wroughtIron,
    agedBrass,
  } as unknown as HeritageMaterials;
}

/**
 * Builds the deeply detailed, hollow, walkable, museum-grade multi-room ground floor
 * inside Gadhially Building (way/724176557):
 * - Pierced masonry walls lined with Burmese teak wainscoting & skirting baseboards
 * - Exposed heritage teak ceiling beams & cast-iron jack-arch girders across both L-wings
 * - Encaustic geometric tile runner, fluted colonial columns & brass wall sconces
 * - Full Grand Teak Staircase Lobby with 12 carpeted steps, balusters, brass stair rods & mailboxes
 * - Bespoke furnished interiors for Frere Book Depot, Ghadialy Homeopathy, Karachi Opticians &
 *   H.M. Watch, Napier Chai & Bakery (Irani cafe), Bombay Cloth House, Standard Typewriters &
 *   Sindh Surgical, and a detailed ceramic-tiled Public Washroom with running sink taps
 */
export function buildGadhiallyHollowInterior(params: {
  clean: LocalPoint2D[];
  doors: GadhiallyDoorSpec[];
  exteriorWallMat: THREE.Material;
  trimMat: THREE.Material;
  plinthMat: THREE.Material;
  wroughtIronMat: THREE.Material;
  agedBrassMat: THREE.Material;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
}): GadhiallyInteriorBuildResult {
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
  group.name = 'gadhially_walkable_interior_shell';
  const geometries: THREE.BufferGeometry[] = [];
  const trackLocal = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return trackGeo(g);
  };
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

  const tex = createParishInteriorMaterials();
  const dtex = createGadhiallyDetailMaterials();
  const extraMaterials: THREE.Material[] = [...tex.allMaterials, ...dtex.allMaterials];

  const floorY = GADHIALLY_PLINTH_H;
  const ceilY = floorY + GADHIALLY_GND_H; // 5.07 m
  const roomCeilY = ceilY - 0.14;
  const wallT = 0.44;
  const primaryDoor = doors[0];
  const inX = -primaryDoor.outX;
  const inZ = -primaryDoor.outZ;
  const toWorld = (u: number, dIn: number): { x: number; z: number } => ({
    x: primaryDoor.centerX + primaryDoor.dirX * u + inX * dIn,
    z: primaryDoor.centerZ + primaryDoor.dirZ * u + inZ * dIn,
  });
  const doorFaceYaw = primaryDoor.yaw;

  // 1. Terrazzo ground floor surface slab + Limewash plaster ceiling slab
  const floorGeo = createExtrudedFootprintGeometry(clean, 0.06, {
    baseY: floorY - 0.03,
    uvScale: 0.25,
  });
  if (floorGeo) {
    group.add(makeMesh(trackLocal(floorGeo), tex.terrazzoSchool, 'gadhially_interior_terrazzo_floor', false));
  }

  const ceilGeo = createExtrudedFootprintGeometry(clean, 0.12, {
    baseY: roomCeilY - 0.02,
    uvScale: 0.22,
  });
  if (ceilGeo) {
    group.add(makeMesh(trackLocal(ceilGeo), tex.ceilingPlaster, 'gadhially_interior_ceiling_plaster', false));
  }

  // 2. Hollow ground-floor perimeter walls split around BOTH portals, lined with Burmese teak wainscoting!
  const doorByEdge = new Map<number, GadhiallyDoorSpec>();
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
    dado: boolean = true,
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    const h = y1 - y0;
    if (len < 0.08 || h < 0.08) return;
    const yaw = Math.atan2(outX, outZ);
    const wMesh = makeMesh(trackLocal(createBoxGeometryWorldUV(len + 0.08, h, wallT, 0.2)), exteriorWallMat, name, castShadows);
    wMesh.position.set((ax + bx) * 0.5 - outX * (wallT * 0.5), y0 + h * 0.5, (az + bz) * 0.5 - outZ * (wallT * 0.5));
    wMesh.rotation.y = yaw;
    group.add(wMesh);

    if (dado && len > 0.35 && y0 < roomCeilY - 0.2) {
      const lh = Math.min(roomCeilY, y1) - y0;
      const rep = Math.max(1, Math.round(len / 3.6));
      const lGeo = trackLocal(new THREE.PlaneGeometry(Math.max(0.2, len - 0.12), lh));
      const uv = lGeo.getAttribute('uv');
      if (uv && rep > 1) {
        for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, uv.getX(vi) * rep);
        uv.needsUpdate = true;
      }
      const lining = makeMesh(lGeo, dtex.woodDadoWall, `${name}_dado`, false);
      lining.position.set(
        (ax + bx) * 0.5 - outX * (wallT + 0.045),
        y0 + lh * 0.5,
        (az + bz) * 0.5 - outZ * (wallT + 0.045),
      );
      lining.rotation.y = yaw + Math.PI;
      group.add(lining);

      // Continuous dark teak skirting baseboard & plaster crown molding
      const skirt = makeMesh(
        trackLocal(new THREE.BoxGeometry(Math.max(0.2, len - 0.14), 0.18, 0.06)),
        dtex.darkTeak,
        `${name}_skirt`,
      );
      skirt.position.set(
        (ax + bx) * 0.5 - outX * (wallT + 0.075),
        y0 + 0.09,
        (az + bz) * 0.5 - outZ * (wallT + 0.075),
      );
      skirt.rotation.y = yaw;
      group.add(skirt);

      const cornice = makeMesh(
        trackLocal(new THREE.BoxGeometry(Math.max(0.2, len - 0.14), 0.16, 0.14)),
        trimMat,
        `${name}_cornice`,
      );
      cornice.position.set(
        (ax + bx) * 0.5 - outX * (wallT + 0.1),
        roomCeilY - 0.1,
        (az + bz) * 0.5 - outZ * (wallT + 0.1),
      );
      cornice.rotation.y = yaw;
      group.add(cornice);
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
      addWallSeg(`gadhially_gwall_${i}_l`, a.x, a.z, d.pierLX, d.pierLZ, floorY, ceilY, outX, outZ);
      addWallSeg(`gadhially_gwall_${i}_r`, d.pierRX, d.pierRZ, c.x, c.z, floorY, ceilY, outX, outZ);
      addWallSeg(`gadhially_gwall_${i}_lintel`, d.pierLX, d.pierLZ, d.pierRX, d.pierRZ, floorY + d.doorHeight, ceilY, outX, outZ, false);
    } else {
      addWallSeg(`gadhially_gwall_${i}`, a.x, a.z, c.x, c.z, floorY, ceilY, outX, outZ);
    }
  }

  // 3. Carved Basalt Steps, Moulded Teak Doorframes, Signs & Jamb-Hinged Double Doors for BOTH portals
  const doorRigs: StPatricksParishDoorRig[] = [];
  for (const d of doors) {
    const doorRoot = new THREE.Group();
    doorRoot.name = `${d.id}_frame`;
    doorRoot.position.set(d.centerX, 0, d.centerZ);
    doorRoot.rotation.y = d.yaw;
    group.add(doorRoot);

    const stepCount = 3;
    const stepRun = d.stepRun / stepCount;
    const stepRise = d.plinthH / stepCount;
    for (let s = 0; s < stepCount; s++) {
      const sh = d.plinthH - s * stepRise;
      const sw = d.doorWidth + 0.76 - s * 0.06;
      const step = makeMesh(trackLocal(createBoxGeometryWorldUV(sw, sh, stepRun + 0.08, 0.28)), plinthMat, `${d.id}_step_${s}`);
      step.position.set(0, sh * 0.5, (s + 0.5) * stepRun);
      doorRoot.add(step);
    }

    const jambGeo = trackLocal(createBoxGeometryWorldUV(0.24, d.doorHeight + 0.16, wallT + 0.18, 0.3));
    for (const side of [-1, 1] as const) {
      const jamb = makeMesh(jambGeo, trimMat, `${d.id}_jamb_${side < 0 ? 'l' : 'r'}`);
      jamb.position.set(side * (d.doorWidth * 0.5 + 0.1), floorY + d.doorHeight * 0.5, -wallT * 0.5 + 0.04);
      doorRoot.add(jamb);
    }
    const head = makeMesh(
      trackLocal(createBoxGeometryWorldUV(d.doorWidth + 0.58, 0.26, wallT + 0.26, 0.3)),
      trimMat,
      `${d.id}_lintel_trim`,
    );
    head.position.set(0, floorY + d.doorHeight + 0.12, -wallT * 0.5 + 0.08);
    doorRoot.add(head);

    const signLabel = d.id === 'gadhially_door_north' ? 'ARCADE ENTRANCE' : 'CHAI CAFE & ARCADE';
    const extSign = makeMesh(
      trackLocal(new THREE.PlaneGeometry(Math.min(2.55, d.doorWidth + 0.34), 0.42)),
      tex.getRoomSignMaterial(signLabel, 'office'),
      `${d.id}_sign_plaque`,
    );
    extSign.position.set(0, floorY + d.doorHeight + 0.48, 0.24);
    doorRoot.add(extSign);

    const leafW = (d.doorWidth - 0.08) * 0.5;
    const leafH = d.doorHeight - 0.04;
    const leafGeo = trackLocal(createBoxGeometryWorldUV(leafW, leafH, 0.075, 0.45));
    const trimGeo = trackLocal(createBoxGeometryWorldUV(leafW * 0.72, leafH * 0.34, 0.095, 0.5));
    const leaves: StPatricksParishDoorRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${d.id}_leaf_${side < 0 ? 'l' : 'r'}`;
      pivot.position.set(side * (d.doorWidth * 0.5 - 0.02), floorY, -wallT * 0.55);
      const dir = -side;
      const panel = makeMesh(leafGeo, dtex.darkTeak, `${pivot.name}_panel`);
      panel.position.set(dir * leafW * 0.5, leafH * 0.5, 0);
      const inset = makeMesh(trimGeo, agedBrassMat, `${pivot.name}_brass`);
      inset.position.set(dir * leafW * 0.5, leafH * 0.68, 0);
      const knob = makeMesh(trackLocal(new THREE.SphereGeometry(0.045, 8, 8)), agedBrassMat, `${pivot.name}_knob`);
      knob.position.set(dir * (leafW - 0.14), 1.08, 0.07);
      pivot.add(panel, inset, knob);

      const openAngleRad = side < 0 ? 1.48 : -1.48;
      pivot.rotation.y = openAngleRad;
      doorRoot.add(pivot);
      leaves.push({ pivot, closedAngleRad: 0, openAngleRad });
    }

    doorRigs.push({
      id: d.id,
      label: d.label,
      colliderId: d.colliderId,
      group: doorRoot,
      leaves,
      defaultOpen: true,
      worldAnchor: {
        x: d.centerX + d.outX * 1.15,
        y: floorY + 1.45,
        z: d.centerZ + d.outZ * 1.15,
      },
    });
  }

  // 4. Warm Arcade Lighting + Wall Switches (Light & Fan)
  const intGlassMat = new THREE.MeshStandardMaterial({
    name: 'gadhially_interior_lamp_glass',
    color: new THREE.Color('#fff4d8'),
    emissive: new THREE.Color('#ffc26b'),
    emissiveIntensity: 1.5,
    roughness: 0.24,
  });
  extraMaterials.push(intGlassMat);

  const arcadeLights: THREE.PointLight[] = [];
  const addFillLight = (u: number, dIn: number, intensity: number, dist: number, color = 0xffdaa3) => {
    const wp = toWorld(u, dIn);
    const l = new THREE.PointLight(color, intensity, dist, 1.4);
    l.position.set(wp.x, roomCeilY - 0.72, wp.z);
    l.castShadow = false;
    group.add(l);
    arcadeLights.push(l);
  };
  addFillLight(0, 3.8, 22, 26);
  addFillLight(8.5, 4.4, 20, 22);
  addFillLight(8.5, 9.6, 18, 20);
  addFillLight(-0.6, 9.6, 16, 18);
  addFillLight(-12.2, 5.8, 20, 24);
  addFillLight(-11.8, 15.6, 24, 26, 0xffd291);
  addFillLight(-11.2, 22.8, 18, 20);
  addFillLight(-11.8, 29.2, 18, 22);

  const buildSwitch = (name: string, u: number, dIn: number) => {
    const sp = toWorld(u, dIn);
    const swGrp = new THREE.Group();
    swGrp.name = `gadhially_${name}`;
    swGrp.position.set(sp.x, floorY + 1.32, sp.z);
    swGrp.rotation.y = doorFaceYaw + Math.PI;
    const back = makeMesh(trackLocal(createBoxGeometryWorldUV(0.18, 0.26, 0.06, 0.4)), wroughtIronMat, `${swGrp.name}_back`);
    const plate = makeMesh(trackLocal(createBoxGeometryWorldUV(0.12, 0.2, 0.03, 0.4)), agedBrassMat, `${swGrp.name}_plate`);
    plate.position.z = 0.04;
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0, 0, 0.065);
    const lever = makeMesh(trackLocal(new THREE.BoxGeometry(0.03, 0.1, 0.04)), wroughtIronMat, `${swGrp.name}_lever`);
    lever.position.y = 0.03;
    leverPivot.add(lever);
    swGrp.add(back, plate, leverPivot);
    group.add(swGrp);
    return { swGrp, sp, leverPivot };
  };

  const lightSw = buildSwitch('interior_light_switch', primaryDoor.doorWidth * 0.5 + 0.34, wallT + 0.09);
  const fanSw = buildSwitch('interior_fan_switch', -primaryDoor.doorWidth * 0.5 - 0.34, wallT + 0.09);

  let lightsOn = true;
  let lastNight = 0.2;
  const syncLights = () => {
    for (const l of arcadeLights) {
      l.visible = lightsOn;
      l.intensity = lightsOn ? 16.0 + lastNight * 12.0 : 0;
    }
    intGlassMat.emissiveIntensity = lightsOn ? 1.55 + lastNight * 1.1 : 0.06;
    lightSw.leverPivot.rotation.x = lightsOn ? -0.45 : 0.45;
  };
  syncLights();

  const lightSwitch: StPatricksParishLampRig = {
    id: 'gadhially_int_lights',
    label: 'Gadhially Arcade Lights',
    switchGroup: lightSw.swGrp,
    lanternGroups: [],
    pointLight: arcadeLights[0],
    glassMaterial: intGlassMat,
    worldAnchor: { x: lightSw.sp.x + inX * 0.65, y: floorY + 1.32, z: lightSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => lightsOn,
    setOn: (on: boolean) => {
      lightsOn = on;
      syncLights();
    },
    update: (nf: number) => {
      lastNight = Math.max(0, Math.min(1, nf));
      syncLights();
    },
  };

  let fansOn = true;
  const fanSwitch: StPatricksParishFanSwitchRig = {
    id: 'gadhially_fan_switch',
    label: 'Gadhially Ceiling Fans',
    switchGroup: fanSw.swGrp,
    worldAnchor: { x: fanSw.sp.x + inX * 0.65, y: floorY + 1.32, z: fanSw.sp.z + inZ * 0.65 },
    defaultOn: true,
    isOn: () => fansOn,
    setOn: (on: boolean) => {
      fansOn = on;
      fanSw.leverPivot.rotation.x = on ? -0.45 : 0.45;
    },
  };
  fanSwitch.setOn(true);

  // 5. Shared Room Kit & Bespoke Shop Context
  const furnGrp = new THREE.Group();
  furnGrp.name = 'gadhially_interior_furniture';
  group.add(furnGrp);

  const roomDoors: StPatricksParishDoorRig[] = [];
  const ceilingFans: StPatricksParishCeilingFanRig[] = [];
  const taps: StPatricksParishTapRig[] = [];
  const seats: StPatricksInteriorSeatRig[] = [];
  const infoBoards: EmpressPlaqueRig[] = [];

  const ctx: ParishRoomKitContext = {
    safeId: 'gadhially',
    buildingLabel: 'Gadhially Building (Est. 1924)',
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
    lampGlass: intGlassMat,
    plasterMat: trimMat,
  };

  // =========================================================================
  // A. EXPOSED HERITAGE CEILING BEAMS & CAST-IRON JACK-ARCH GIRDERS
  // =========================================================================
  const beamY = roomCeilY - floorY - 0.16;
  // Transverse teak beams across the North wing (u = -16..+13, dIn = 6.2)
  for (let u = -15.5; u <= 13.5; u += 3.6) {
    if (pointOk(ctx, u, 6.0, 0.3)) {
      placeBox(ctx, `beam_n_${u}`, u, 6.2, beamY, 0.24, 0.28, 11.4, dtex.darkTeak);
    }
  }
  // Longitudinal cast-iron jack-arch girders down the North wing
  placeBox(ctx, 'girder_n_front', -1.5, 4.4, beamY - 0.04, 30.0, 0.22, 0.18, dtex.steelDark);
  placeBox(ctx, 'girder_n_rear', -1.5, 7.2, beamY - 0.04, 30.0, 0.22, 0.18, dtex.steelDark);

  // Transverse teak beams across the West wing (dIn = 12..32)
  for (let d = 13.5; d <= 31.5; d += 3.6) {
    if (pointOk(ctx, -11.8, d, 0.3)) {
      placeBox(ctx, `beam_w_${d}`, -11.8, d, beamY, 10.6, 0.24, 0.28, dtex.darkTeak);
    }
  }
  placeBox(ctx, 'girder_w_l', -14.2, 22.0, beamY - 0.04, 0.18, 0.22, 21.0, dtex.steelDark);
  placeBox(ctx, 'girder_w_r', -9.4, 22.0, beamY - 0.04, 0.18, 0.22, 21.0, dtex.steelDark);

  // =========================================================================
  // B. ENCAUSTIC ARCADE RUNNERS, COLONIAL COLUMNS & WALL SCONCES
  // =========================================================================
  placeFloorPatch(ctx, 'arcade_runner_n', 0, 3.6, 3.2, 5.8, dtex.arcadeTileFloor, 0.015);
  placeFloorPatch(ctx, 'arcade_runner_spine', -3.6, 5.6, 16.0, 2.8, dtex.arcadeTileFloor, 0.015);
  placeFloorPatch(ctx, 'arcade_runner_w', -11.2, 10.0, 3.0, 4.8, dtex.arcadeTileFloor, 0.015);

  addColonialColumn(sc, 'n_ent_l', -2.6, 4.4, true, 0);
  addColonialColumn(sc, 'n_ent_r', 2.6, 4.4, true, 0);
  addColonialColumn(sc, 'n_turn_l', -7.2, 4.4, true, Math.PI * 0.5);
  addColonialColumn(sc, 'n_turn_r', -7.2, 7.2, true, Math.PI * 0.5);
  addColonialColumn(sc, 'n_east_mid', 9.2, 4.4, true, 0);
  addColonialColumn(sc, 'w_mid_r', -9.4, 19.2, true, -Math.PI * 0.5);
  addColonialColumn(sc, 'w_rear_l', -14.2, 25.6, true, Math.PI * 0.5);

  // =========================================================================
  // C. CENTRAL ENTRANCE FOYER (right inside North Portal N!)
  // =========================================================================
  addInfoBoard(ctx, {
    id: 'directory',
    u: -3.4,
    dIn: 2.1,
    yCenter: 1.72,
    w: 1.9,
    h: 1.15,
    localYaw: Math.PI * 0.5,
    kind: 'noticeboard',
    title: 'Gadhially Building · Est. 1924',
    subtitle: 'Saddar Heritage Arcade Directory',
    eraBadge: 'Shahrah-e-Liaquat',
    body: [
      'A landmark 4-storey Gizri sandstone L-corner commercial building directly opposite Empress Market, topped by its signature octagonal copper-patina cupola.',
      'Ground-floor arcade hosts Frere Book Depot, Ghadialy Homeopathy, Karachi Opticians & H.M. Watch, Napier Chai & Bakery (Irani Cafe), Bombay Cloth House, Standard Typewriters & Sindh Surgical, Grand Teak Staircase Lobby, and a Public Tiled Washroom.',
    ],
    facts: [
      { label: 'Built', value: '1924 CE · Colonial Sandstone' },
      { label: 'Corner Feature', value: 'Octagonal Copper Cupola' },
      { label: 'Ground Floor', value: '6 Heritage Shops & Irani Cafe' },
      { label: 'Amenities', value: 'Staircase Lobby & Public Washroom' },
    ],
  });
  const dirBoardGrp = furnGrp.getObjectByName('gadhially_board_directory');
  if (dirBoardGrp) {
    dirBoardGrp.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name.endsWith('_face')) {
        (o as THREE.Mesh).material = dtex.directoryBoard;
      }
    });
  }
  addPottedPlant(ctx, 'ent_n_l', -2.1, 1.2);
  addPottedPlant(ctx, 'ent_n_r', 2.1, 1.2);
  addWaterCooler(ctx, 'arcade_cooler', -3.5, 4.4, Math.PI * 0.5);
  addBench(ctx, 'foyer_bench', -3.3, 5.8, 2.1, Math.PI * 0.5, 'Arcade Waiting Bench');
  addFramedArt(sc, 'foyer_empress', 2.1, 0.9, 1.85, 1.18, 0.88, Math.PI, dtex.sepiaEmpress);
  addWallSconce(sc, 'foyer_sc_l', -1.8, 0.72, 2.3, Math.PI);
  addWallSconce(sc, 'foyer_sc_r', 1.8, 0.72, 2.3, Math.PI);
  addCeilingFan(ctx, 'foyer', 0, 3.6);
  addCeilingLamp(ctx, 'foyer_pend', 0, 3.6, intGlassMat, 'pendant');

  // =========================================================================
  // D. GRAND TEAK STAIRCASE LOBBY (NW Corner: u = -15.5..-10.5, dIn = 1.6..9.5)
  //    12 solid carpeted steps w/ risers, brass stair rods, balusters & finials!
  // =========================================================================
  const stU = -13.6;
  const stDStart = 2.0;
  const stW = 2.4;
  for (let s = 0; s < 12; s++) {
    const sh = (s + 1) * 0.24;
    const sd = stDStart + s * 0.36;
    // Solid riser block reaching floor
    placeBox(ctx, `stair_riser_${s}`, stU, sd, sh * 0.5, stW, sh, 0.36, dtex.darkTeak);
    // Crimson stair runner strip + brass stair rod
    placeBox(ctx, `stair_rug_${s}`, stU, sd, sh + 0.014, 1.38, 0.025, 0.38, dtex.velvetCrimson);
    placeBox(ctx, `stair_rod_${s}`, stU, sd - 0.16, sh + 0.032, 1.44, 0.022, 0.022, agedBrassMat);
    // Turned vertical balusters on both sides
    for (const side of [-1, 1] as const) {
      placeBox(ctx, `stair_bal_${s}_${side}`, stU + side * (stW * 0.5 - 0.08), sd, sh + 0.45, 0.045, 0.9, 0.045, dtex.darkTeak);
    }
  }
  // Mid-height teak landing platform at top of flight
  placeBox(ctx, 'stair_landing', stU, stDStart + 12 * 0.36 + 0.85, 2.88, stW + 0.4, 0.22, 1.9, dtex.darkTeak);
  // Sloped handrails & carved newel posts with brass ball finials
  for (const side of [-1, 1] as const) {
    const nx = stU + side * (stW * 0.5 - 0.06);
    placeBox(ctx, `stair_newel_b_${side}`, nx, stDStart - 0.14, 0.58, 0.16, 1.16, 0.16, dtex.darkTeak);
    const finB = makeMesh(trackLocal(new THREE.SphereGeometry(0.085, 10, 8)), agedBrassMat, `gadhially_finial_b_${side}`);
    const fbp = toWorld(nx, stDStart - 0.14);
    finB.position.set(fbp.x, floorY + 1.24, fbp.z);
    furnGrp.add(finB);

    const rail = makeMesh(trackLocal(new THREE.BoxGeometry(0.11, 0.09, 5.15)), dtex.darkTeak, `gadhially_rail_${side}`);
    const rp = toWorld(nx, stDStart + 2.0);
    rail.position.set(rp.x, floorY + 2.38, rp.z);
    rail.rotation.y = doorFaceYaw;
    rail.rotation.x = 0.58;
    furnGrp.add(rail);
  }
  // Under-stair paneled cupboard + apartment brass mailbox bank + sepia print!
  placeBox(ctx, 'stair_cupboard', stU + 1.55, stDStart + 3.2, 0.95, 0.14, 1.9, 2.4, dtex.darkTeak);
  addMailboxBank(sc, 'flats_mailboxes', -10.8, 3.6, Math.PI * 0.5);
  addFramedArt(sc, 'lobby_tram', stU, stDStart + 6.0, 3.9, 1.35, 1.0, Math.PI, dtex.sepiaTramway);
  addWallClock(ctx, 'corner_clock', -10.6, 5.8, 2.55, Math.PI * 0.5);
  addCeilingFan(ctx, 'corner', -10.6, 6.6);
  addCeilingLamp(ctx, 'corner_l', -10.6, 6.6, intGlassMat, 'pendant');

  // =========================================================================
  // E. SHOP 1: FRERE BOOK DEPOT (North-East Front & Far East: u = +3.2..+14.0, dIn = 1.4..6.6)
  // =========================================================================
  addPartitionWall(ctx, {
    id: 'books_div',
    u: 3.1,
    dIn: 4.1,
    length: 5.5,
    orientation: 'alongD',
    wallMat: dtex.woodDadoWall,
    doorOffset: -0.7,
    signLabel: 'FRERE BOOK DEPOT',
    signVariant: 'parish',
  });
  placeFloorPatch(ctx, 'books_rug', 8.2, 4.1, 7.6, 3.6, tex.rugEmerald, 0.02);
  // Wall-to-wall towering double-sided / rear bookshelves + enamel category headers!
  addBookshelf(ctx, 'book_s1', 6.4, 6.2, 2.9, 2.65, 0.44, Math.PI, true);
  addBookshelf(ctx, 'book_s2', 9.8, 6.2, 2.9, 2.65, 0.44, Math.PI, true);
  addBookshelf(ctx, 'book_s3', 13.0, 4.1, 3.6, 2.65, 0.44, -Math.PI * 0.5);
  addFramedArt(sc, 'bk_hdr_1', 6.4, 6.1, 2.86, 1.65, 0.28, Math.PI, dtex.bookHeaderPoetry, agedBrassMat);
  addFramedArt(sc, 'bk_hdr_2', 9.8, 6.1, 2.86, 1.65, 0.28, Math.PI, dtex.bookHeaderMaps, agedBrassMat);
  addFramedArt(sc, 'bk_hdr_3', 12.8, 4.1, 2.86, 1.65, 0.28, -Math.PI * 0.5, dtex.bookHeaderHistory, agedBrassMat);
  // Rolling teak & brass library ladder!
  addLibraryLadder(sc, 'frere_ladder', 8.1, 5.82, Math.PI);
  // Central book display island table with stacked books & globe
  addTable(ctx, 'book_island', 9.6, 3.8, 2.2, 1.05, 0, 'globe');
  addTable(ctx, 'book_desk', 5.8, 2.9, 2.2, 0.85, 0, 'banker');
  addCashRegister(sc, 'book_reg', 6.55, 2.9, Math.PI, 0.8);
  addChair(ctx, 'book_chair', 5.6, 2.1, 0, { label: 'Frere Book Depot Counter' });
  addChair(ctx, 'book_read', 9.6, 2.8, 0);
  addInfoBoard(ctx, {
    id: 'book_map',
    u: 6.4,
    dIn: 1.4,
    yCenter: 1.68,
    w: 1.42,
    h: 0.94,
    localYaw: Math.PI,
    kind: 'map',
    title: 'Frere Book Depot — Saddar',
    subtitle: 'Vintage Karachi Maps, Urdu Poetry & Rare Texts',
    eraBadge: 'Heritage Bookseller',
    body: ['Floor-to-ceiling teak racks stocked with second-hand textbooks, Urdu poetry anthologies, architectural maps, and stationery.'],
    facts: [
      { label: 'Phone', value: '021-32731904' },
      { label: 'Sections', value: 'Poetry · Rare Maps · History · Texts' },
    ],
  });
  addCeilingFan(ctx, 'books_1', 6.4, 4.0);
  addCeilingFan(ctx, 'books_2', 10.6, 4.0);
  addCeilingLamp(ctx, 'books_l1', 6.4, 4.0, intGlassMat, 'pendant');
  addCeilingLamp(ctx, 'books_l2', 10.6, 4.0, intGlassMat, 'pendant');

  // =========================================================================
  // F. SHOP 2: GHADIALY HOMEOPATHY DISPENSARY (North-East Rear: u = +3.6..+13.6, dIn = 7.2..12.2)
  // =========================================================================
  addPartitionWall(ctx, {
    id: 'homeo_front',
    u: 8.6,
    dIn: 7.2,
    length: 10.0,
    orientation: 'alongU',
    wallMat: dtex.woodDadoWall,
    doorOffset: -2.4,
    signLabel: 'GHADIALY HOMEOPATHY',
    signVariant: 'parish',
  });
  placeFloorPatch(ctx, 'homeo_rug', 8.8, 9.6, 7.2, 3.6, tex.rugEmerald, 0.02);
  // 3 towering apothecary cabinets packed with amber/emerald/cobalt tincture bottles & pill jars!
  addApothecaryCabinet(sc, 'main_l', 6.2, 11.4, 3.1, Math.PI);
  addApothecaryCabinet(sc, 'main_r', 10.2, 11.4, 3.1, Math.PI);
  addApothecaryCabinet(sc, 'side_e', 12.9, 9.6, 2.6, -Math.PI * 0.5);
  // Marble dispensing counter with brass double-pan balance scale & mortar/pestle
  addMarbleApothecaryCounter(sc, 'dispense', 8.6, 9.2, 3.6, Math.PI);
  addCashRegister(sc, 'homeo_reg', 10.0, 9.2, Math.PI, 0.92);
  addRotaryPhone(sc, 'homeo_phone', 7.1, 9.2, 0.92, Math.PI);
  // Consultation table, framed botanical chart & 1924 Pharmacy Diploma
  addChair(ctx, 'homeo_doc', 8.6, 10.2, Math.PI, { label: 'Homeopathy Dispensary Desk' });
  addBench(ctx, 'homeo_wait', 5.0, 8.8, 1.9, Math.PI * 0.5, 'Homeopathy Waiting Bench');
  addFramedArt(sc, 'homeo_bot', 12.85, 8.0, 1.85, 1.25, 0.92, -Math.PI * 0.5, dtex.anatomyChart);
  addFramedArt(sc, 'homeo_dip', 4.4, 7.32, 1.85, 1.05, 0.78, Math.PI, dtex.diplomaFrame, agedBrassMat);
  addInfoBoard(ctx, {
    id: 'homeopathy_notice',
    u: 4.4,
    dIn: 11.35,
    yCenter: 1.68,
    w: 1.25,
    h: 0.85,
    localYaw: Math.PI,
    kind: 'noticeboard',
    title: 'Ghadialy Homeopathy · Est. 1924',
    subtitle: 'Saddar Apothecary & Tincture Dispensary',
    eraBadge: 'Founding Tenant',
    body: ['Original ground-floor dispensary lined with hand-labeled amber, emerald, and cobalt glass tincture bottles, porcelain pill jars, brass balance scale, and stone mortar.'],
    facts: [
      { label: 'Phone', value: '021-32724108' },
      { label: 'Specialty', value: 'Classical Homeopathy & Remedies' },
    ],
  });
  addCeilingFan(ctx, 'homeo_1', 6.8, 9.5);
  addCeilingFan(ctx, 'homeo_2', 11.0, 9.5);
  addCeilingLamp(ctx, 'homeo_l1', 6.8, 9.5, intGlassMat, 'tube');
  addCeilingLamp(ctx, 'homeo_l2', 11.0, 9.5, intGlassMat, 'tube');

  // =========================================================================
  // G. SHOP 3: KARACHI OPTICIANS & H.M. WATCH (North-Center Rear: u = -4.2..+2.8, dIn = 7.2..12.2)
  // =========================================================================
  addPartitionWall(ctx, {
    id: 'opt_div',
    u: -0.7,
    dIn: 7.2,
    length: 6.4,
    orientation: 'alongU',
    wallMat: dtex.woodDadoWall,
    doorOffset: -1.6,
    signLabel: 'OPTICIANS & WATCHES',
    signVariant: 'office',
  });
  // Two velvet-lined glass showcase counters displaying spectacles & pocket watches!
  addGlassDisplayCounter(sc, 'opt_specs', -2.0, 9.2, 2.2, Math.PI, dtex.velvetNavy, 'spectacles');
  addGlassDisplayCounter(sc, 'hm_watches', 0.9, 9.2, 2.2, Math.PI, dtex.velvetEmerald, 'watches');
  // Standing Grandfather Pendulum Clock with brass pendulum & weights!
  addGrandfatherClock(sc, 'hm_grandfather', 2.2, 11.2, Math.PI);
  // Snellen Eye-Test Chart & antique gallery wall of 5 regulator clocks!
  addFramedArt(sc, 'opt_snellen', -3.3, 11.38, 1.72, 0.86, 1.28, Math.PI, dtex.snellenChart, agedBrassMat);
  for (let c = 0; c < 4; c++) {
    addWallClock(ctx, `hm_clock_${c}`, -1.8 + c * 1.0, 11.36, 2.38, Math.PI);
  }
  addTable(ctx, 'watch_bench', -0.6, 10.6, 2.4, 0.72, 0, 'banker');
  addChair(ctx, 'opt_c1', -1.2, 10.0, Math.PI, { label: 'Optician & Watchmaker Bench' });
  addChair(ctx, 'opt_c2', 0.4, 10.0, 0);
  addRotaryPhone(sc, 'opt_phone', 0.25, 10.6, 0.8, Math.PI);
  addCeilingFan(ctx, 'opt', -0.7, 9.5);
  addCeilingLamp(ctx, 'opt_l', -0.7, 9.5, intGlassMat, 'tube');

  // =========================================================================
  // H. SHOP 4: NAPIER CHAI & BAKERY — CLASSIC SADDAR IRANI CAFE (West Portal W!)
  //    Checkerboard marble floor, big mirrors, sepia photos, bakery vitrine,
  //    brass samovar urn, hand-lettered menu & 5 marble-top cafe tables!
  // =========================================================================
  placeFloorPatch(ctx, 'cafe_checker_floor', -11.8, 15.6, 11.4, 7.6, dtex.checkerFloor, 0.02);
  // Long marble & glass bakery display vitrine + brass samovar dum-chai counter!
  addBakeryVitrine(sc, 'pastries', -7.2, 13.6, 2.8, -Math.PI * 0.5);
  addBrassSamovarCounter(sc, 'chai_urn', -7.2, 16.9, 2.8, -Math.PI * 0.5);
  addCashRegister(sc, 'cafe_reg', -7.2, 15.2, -Math.PI * 0.5, 0.94);
  // Hand-lettered Irani Cafe chalkboard menu + big bevel-edged antique wall mirrors + sepia prints!
  addFramedArt(sc, 'cafe_mirror_1', -11.8, 12.15, 1.85, 2.4, 1.25, 0, dtex.mirror, agedBrassMat);
  addFramedArt(sc, 'cafe_mirror_2', -6.32, 13.2, 1.85, 1.5, 1.1, -Math.PI * 0.5, dtex.mirror, agedBrassMat);
  addFramedArt(sc, 'cafe_sepia_1', -8.8, 12.15, 1.9, 1.18, 0.88, 0, dtex.sepiaEmpress);
  addFramedArt(sc, 'cafe_sepia_2', -14.8, 12.15, 1.9, 1.18, 0.88, 0, dtex.sepiaTramway);
  addInfoBoard(ctx, {
    id: 'cafe_menu',
    u: -6.32,
    dIn: 15.6,
    yCenter: 2.02,
    w: 2.2,
    h: 1.1,
    localYaw: -Math.PI * 0.5,
    kind: 'chalk_school',
    title: 'Napier Chai & Bakery Menu',
    subtitle: 'Classic Saddar Irani Cafe · Est. 1930',
    eraBadge: 'Open Daily',
    body: [
      'Irani Dum Chai Rs.120 · Bun Maska Rs.150 · Khara Biscuit Rs.80 · Mawa Cake Rs.180 · Chicken Patties Rs.140 · Cream Roll Rs.110.',
      'Step through the West portal onto the black-and-ivory checkerboard marble floor beneath brass pendants and antique bevel-edged mirrors.',
    ],
    facts: [
      { label: 'Phone', value: '021-32729471' },
      { label: 'Signature', value: 'Brass Samovar Dum Chai & Khara Biscuits' },
    ],
  });
  const menuBoardGrp = furnGrp.getObjectByName('gadhially_board_cafe_menu');
  if (menuBoardGrp) {
    menuBoardGrp.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name.endsWith('_face')) {
        (o as THREE.Mesh).material = dtex.cafeMenuBoard;
      }
    });
  }
  // 5 marble-top Irani cafe tables with bentwood chairs, teapots, chai cups & biscuit plates!
  addIraniCafeTable(sc, 't1', -10.8, 13.6, 'Napier Chai Cafe Table');
  addIraniCafeTable(sc, 't2', -10.8, 17.2);
  addIraniCafeTable(sc, 't3', -14.2, 13.8);
  addIraniCafeTable(sc, 't4', -14.2, 17.4);
  addIraniCafeTable(sc, 't5', -12.6, 15.6);
  addWallClock(ctx, 'cafe_clock', -7.2, 18.8, 2.45, Math.PI);
  addCeilingFan(ctx, 'cafe_1', -11.4, 13.8);
  addCeilingFan(ctx, 'cafe_2', -11.4, 17.4);
  addCeilingLamp(ctx, 'cafe_l1', -10.8, 13.6, intGlassMat, 'pendant');
  addCeilingLamp(ctx, 'cafe_l2', -10.8, 17.2, intGlassMat, 'pendant');
  addCeilingLamp(ctx, 'cafe_l3', -14.2, 15.6, intGlassMat, 'pendant');
  addPottedPlant(ctx, 'cafe_p1', -15.8, 12.6);
  addPottedPlant(ctx, 'cafe_p2', -15.8, 18.6);

  // =========================================================================
  // I. SHOP 5: BOMBAY CLOTH HOUSE & TAILORS (West Wing Mid: u = -16.8..-6.2, dIn = 20.0..25.6)
  // =========================================================================
  addPartitionWall(ctx, {
    id: 'cloth_div',
    u: -11.4,
    dIn: 20.0,
    length: 9.8,
    orientation: 'alongU',
    wallMat: dtex.woodDadoWall,
    doorOffset: -2.0,
    signLabel: 'BOMBAY CLOTH HOUSE',
    signVariant: 'parish',
  });
  placeFloorPatch(ctx, 'cloth_rug', -11.4, 22.9, 6.2, 3.8, tex.rugCrimson, 0.02);
  // 4 tall timber fabric-bolt cubbies bursting with vibrant folded cloth rolls!
  addClothBoltRack(sc, 'bolts_l1', -15.5, 21.8, 2.4, Math.PI * 0.5);
  addClothBoltRack(sc, 'bolts_l2', -15.5, 24.3, 2.4, Math.PI * 0.5);
  addClothBoltRack(sc, 'bolts_r1', -7.0, 21.8, 2.4, -Math.PI * 0.5);
  addClothBoltRack(sc, 'bolts_r2', -7.0, 24.3, 2.4, -Math.PI * 0.5);
  // Long teak cutting counter with unrolled fabric bolt, yardstick & brass cash register!
  addTable(ctx, 'cloth_counter', -11.2, 23.0, 3.6, 0.92, 0, 'books');
  placeBox(ctx, 'cloth_yardstick', -11.2, 22.75, 0.81, 1.05, 0.015, 0.045, agedBrassMat);
  placeBox(ctx, 'cloth_unrolled', -12.1, 23.0, 0.82, 0.65, 0.05, 0.58, dtex.velvetEmerald);
  addCashRegister(sc, 'cloth_reg', -9.8, 23.0, 0, 0.8);
  // Tailor's mannequin + brass shawl rack + full-length gilt mirror + fitting bench!
  addTailorMannequin(sc, 'tailor_1', -13.8, 22.4, dtex.velvetCrimson);
  addShawlRack(sc, 'shawls_1', -8.8, 21.4, -Math.PI * 0.5);
  addFramedArt(sc, 'fitting_mirror', -13.9, 25.4, 1.25, 0.88, 1.9, Math.PI, dtex.mirror, agedBrassMat);
  addBench(ctx, 'cloth_bench', -11.2, 21.4, 1.9, 0, 'Cloth House Fitting Bench');
  addCeilingFan(ctx, 'cloth', -11.4, 22.8);
  addCeilingLamp(ctx, 'cloth_l', -11.4, 22.8, intGlassMat, 'tube');

  // =========================================================================
  // J. SHOP 6: STANDARD TYPEWRITERS & SINDH SURGICAL (West Wing Rear Left: u = -16.8..-10.6, dIn = 26.2..32.6)
  // =========================================================================
  addPartitionWall(ctx, {
    id: 'typew_front',
    u: -13.7,
    dIn: 26.2,
    length: 5.6,
    orientation: 'alongU',
    wallMat: dtex.woodDadoWall,
    doorOffset: 1.0,
    signLabel: 'TYPEWRITERS & SURGICAL',
    signVariant: 'office',
  });
  placeFloorPatch(ctx, 'typew_rug', -13.6, 29.2, 4.4, 3.8, tex.rugNavy, 0.02);
  // Showroom display table with 3 distinct vintage mechanical typewriters!
  addTable(ctx, 'typew_stand', -13.6, 28.0, 2.8, 0.82, 0, 'none');
  addVintageTypewriter(sc, 'show_blk', -14.5, 28.0, 0.8, 0, wroughtIronMat);
  addVintageTypewriter(sc, 'show_oliv', -13.6, 28.0, 0.8, 0, dtex.velvetEmerald);
  addVintageTypewriter(sc, 'show_crm', -12.7, 28.0, 0.8, 0, tex.paperWhite);
  // Manager's desk w/ rotary phone, banker lamp & trade license!
  addTable(ctx, 'typew_mgr', -13.6, 30.2, 2.1, 0.85, Math.PI, 'banker');
  addRotaryPhone(sc, 'typew_phone', -12.8, 30.2, 0.8, Math.PI);
  addChair(ctx, 'typewriters_exec_chair', -13.6, 31.0, Math.PI, { label: 'Typewriter Manager Desk' });
  addSurgicalCabinet(sc, 'sindh_surgical', -15.9, 29.2, Math.PI * 0.5);
  addFilingCabinet(ctx, 'rear_cab', -11.4, 31.2, -Math.PI * 0.5);
  addFramedArt(sc, 'typew_lic', -13.6, 32.1, 1.75, 1.08, 0.8, Math.PI, dtex.tradeLicense, agedBrassMat);
  addInfoBoard(ctx, {
    id: 'typewriters_notice',
    u: -11.1,
    dIn: 28.2,
    yCenter: 1.68,
    w: 1.25,
    h: 0.85,
    localYaw: -Math.PI * 0.5,
    kind: 'noticeboard',
    title: 'Standard Typewriters & Sindh Surgical',
    subtitle: 'Authorized Showroom & Repair Workshop',
    eraBadge: 'Est. 1928',
    body: ['Mechanical typewriters, spare ribbons, and precision surgical instruments, microscopes & laboratory glassware serving Saddar offices and clinics.'],
    facts: [
      { label: 'Phones', value: '021-32727119 · 021-32728845' },
      { label: 'Trades', value: 'Typewriters · Surgical Instruments' },
    ],
  });
  addCeilingFan(ctx, 'typew', -13.6, 29.2);
  addCeilingLamp(ctx, 'typew_l', -13.6, 29.2, intGlassMat, 'tube');

  // =========================================================================
  // K. PUBLIC CERAMIC-TILED WASHROOM WING (West Wing Rear Right: u = -10.0..-6.0, dIn = 26.2..32.6)
  // =========================================================================
  addWashroomZone(ctx, {
    id: 'gadhially_wc',
    u: -7.9,
    dIn: 29.0,
    w: 4.3,
    d: 5.0,
    stallCount: 2,
    sinkCount: 2,
    lampMat: intGlassMat,
  });
  // Washroom realism extras: towel dispenser, soap bottles, pedal bin & brass coat hooks
  placeBox(ctx, 'wc_towel_disp', -6.35, 27.6, 1.48, 0.14, 0.34, 0.24, tex.chrome);
  placeBox(ctx, 'wc_trash_bin', -6.55, 27.6, 0.22, 0.26, 0.44, 0.26, tex.steelCabinet);
  placeBox(ctx, 'wc_soap_1', -6.5, 28.5, 0.92, 0.08, 0.15, 0.08, dtex.glassEmerald);
  placeBox(ctx, 'wc_soap_2', -6.5, 29.5, 0.92, 0.08, 0.15, 0.08, dtex.glassCobalt);
  addWallSconce(sc, 'wc_sconce', -7.9, 26.4, 2.38, 0);

  addCeilingFan(ctx, 'corr_mid', -11.2, 10.2);
  addCeilingLamp(ctx, 'corr_mid_l', -11.2, 10.2, intGlassMat, 'tube');
  addPottedPlant(ctx, 'rear_p1', -10.6, 25.8);

  const rig: GadhiallyInteractiveRig = {
    doors: doorRigs,
    roomDoors,
    lightSwitch,
    fanSwitch,
    ceilingFans,
    taps,
    seats,
    infoBoards,
    textures: [...tex.allTextures, ...dtex.allTextures],
    update: (nightFactor: number, elapsedSeconds: number = 0, dt: number = 0.016) => {
      lightSwitch.update(nightFactor);
      const step = Math.min(0.1, Math.max(0, dt));
      for (const fan of ceilingFans) {
        if (fan.isOn()) {
          fan.pivot.rotation.y += fan.speedRadPerSec * step;
        }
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
