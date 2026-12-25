import * as THREE from 'three';
import type { HeritageMaterials } from './HeritageMaterials';
import type { EmpressBenchRig, EmpressPlaqueRig } from './EmpressMarketCourtyardBuilder';
import type { StPatricksCandleRackRig, StPatricksCandleRig } from './StPatricksCompoundPropsBuilder';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export interface StPatricksInteriorLightSwitchRig {
  id: string;
  label: string;
  switchGroup: THREE.Group;
  pointLight: THREE.PointLight;
  emissiveMaterial: THREE.MeshStandardMaterial;
  worldAnchor: { x: number; y: number; z: number };
  defaultOn: boolean;
  setOn: (on: boolean) => void;
  isOn: () => boolean;
  update: (nightFactor: number) => void;
}

export interface StPatricksInteriorSeatRig extends EmpressBenchRig {
  seatKind: 'pew' | 'kneeler';
  actionLabel: string;
  openPrompt: string;
}

export interface StPatricksHolyWaterStoupRig {
  id: string;
  label: string;
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  rippleRing: THREE.Mesh;
  plaque: EmpressPlaqueRig;
  worldAnchor: { x: number; y: number; z: number };
  triggerBlessing: () => void;
  getLastBlessedAt: () => number;
  update: (elapsedSeconds: number) => void;
}

export interface StPatricksOrganLoftStairRig {
  id: string;
  label: string;
  stairGroup: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  loftWorldPos: { x: number; y: number; z: number };
  loftLookAtWorldPos: { x: number; y: number; z: number };
  groundReturnWorldPos: { x: number; y: number; z: number };
  footTrigger?: {
    id: string;
    label: string;
    group: THREE.Group;
    worldAnchor: { x: number; y: number; z: number };
  };
}

export interface StPatricksPipeOrganRig {
  id: string;
  label: string;
  organGroup: THREE.Group;
  consoleGroup: THREE.Group;
  pipeMeshes: THREE.Mesh[];
  louverMeshes: THREE.Mesh[];
  deskLight: THREE.PointLight;
  deskLampMat: THREE.MeshStandardMaterial;
  pipeBrassMat: THREE.MeshStandardMaterial;
  worldAnchor: { x: number; y: number; z: number };
  setVoiceActivity: (level: number) => void;
  getVoiceActivity: () => number;
  update: (nightFactor: number, elapsedSeconds: number) => void;
}

export interface StPatricksInteriorInteractiveRig {
  naveLightSwitch: StPatricksInteriorLightSwitchRig;
  sanctuaryLightSwitch: StPatricksInteriorLightSwitchRig;
  pews: StPatricksInteriorSeatRig[];
  kneelers: StPatricksInteriorSeatRig[];
  votiveCandleRack: StPatricksCandleRackRig;
  altarCandleRack: StPatricksCandleRackRig;
  holyWaterStoup: StPatricksHolyWaterStoupRig;
  organLoftStair: StPatricksOrganLoftStairRig;
  pipeOrgan: StPatricksPipeOrganRig;
  update: (nightFactor: number, elapsedSeconds?: number) => void;
}

/**
 * Stage 6 interactive Cathedral Interior systems:
 * - Independent wall-mounted aged-brass switches for Nave Chandeliers and Sanctuary Lamps
 * - 6 sittable Teak Nave Pews (front, middle, rear × North & South sides facing the High Altar)
 * - 4 padded crimson-velvet Devotional Kneelers (2 at the Sanctuary Communion Rail + 2 at N/S Transept Altars)
 */
export function buildStPatricksInteriorProps(params: {
  heritageMats: HeritageMaterials;
  floorTopY: number;
  sanctY: number;
  altarX: number;
  crossingEndX: number;
  naveLight: THREE.PointLight;
  sanctLight: THREE.PointLight;
  naveChandelierMat: THREE.MeshStandardMaterial;
  sanctuaryLampMat: THREE.MeshStandardMaterial;
  toWorld: (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };
}): {
  group: THREE.Group;
  rig: StPatricksInteriorInteractiveRig;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const {
    heritageMats,
    floorTopY,
    sanctY,
    altarX,
    crossingEndX,
    naveLight,
    sanctLight,
    naveChandelierMat,
    sanctuaryLampMat,
    toWorld,
  } = params;

  const group = new THREE.Group();
  group.name = 'st_patricks_interior_interactive_props';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // --- 1. Independent Wall-Mounted Brass Light Switch Boxes ---
  const createInteriorSwitch = (spec: {
    id: string;
    label: string;
    lx: number;
    ly: number;
    lz: number;
    rotY: number;
    pointLight: THREE.PointLight;
    emissiveMaterial: THREE.MeshStandardMaterial;
    dayIntensity: number;
    nightIntensity: number;
  }): StPatricksInteriorLightSwitchRig => {
    const swGroup = new THREE.Group();
    swGroup.name = spec.id;
    swGroup.position.set(spec.lx, spec.ly, spec.lz);
    swGroup.rotation.y = spec.rotY;

    const back = new THREE.Mesh(
      trackGeo(createBoxGeometryWorldUV(0.08, 0.28, 0.18, 0.3)),
      heritageMats.wroughtIron,
    );
    const plate = new THREE.Mesh(
      trackGeo(createBoxGeometryWorldUV(0.04, 0.22, 0.13, 0.3)),
      heritageMats.agedBrass,
    );
    plate.position.x = -0.05;
    const leverPivot = new THREE.Group();
    leverPivot.position.set(-0.075, 0, 0);
    const lever = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.045, 0.095, 0.028)),
      heritageMats.wroughtIron,
    );
    lever.position.y = 0.032;
    leverPivot.add(lever);

    const indicatorMat = new THREE.MeshStandardMaterial({
      color: '#ffe3a8',
      emissive: new THREE.Color('#ffad38'),
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    materials.push(indicatorMat);
    const indicator = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.022, 8, 8)),
      indicatorMat,
    );
    indicator.position.set(-0.07, 0.085, 0);

    swGroup.add(back, plate, leverPivot, indicator);
    group.add(swGroup);

    let isOnFlag = true;
    let lastNight = 0.25;
    const sync = () => {
      const intensity = spec.dayIntensity + (spec.nightIntensity - spec.dayIntensity) * lastNight;
      spec.pointLight.visible = isOnFlag;
      spec.pointLight.intensity = isOnFlag ? intensity : 0;
      spec.emissiveMaterial.emissiveIntensity = isOnFlag ? 1.45 + lastNight * 1.65 : 0.05;
      indicatorMat.emissiveIntensity = isOnFlag ? 1.55 + lastNight * 1.2 : 0.04;
      leverPivot.rotation.z = isOnFlag ? -0.45 : 0.45;
    };
    sync();

    return {
      id: spec.id,
      label: spec.label,
      switchGroup: swGroup,
      pointLight: spec.pointLight,
      emissiveMaterial: spec.emissiveMaterial,
      worldAnchor: toWorld(spec.lx, spec.ly, spec.lz),
      defaultOn: true,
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
  };

  // Nave Chandeliers Switch on West Organ Loft South Column (`x = 3.52, z = 1.42`, facing Narthex entrance)
  const naveLightSwitch = createInteriorSwitch({
    id: 'stpat_int_nave_lights',
    label: 'Nave Chandeliers',
    lx: 3.48,
    ly: floorTopY + 1.15,
    lz: 1.42,
    rotY: 0,
    pointLight: naveLight,
    emissiveMaterial: naveChandelierMat,
    dayIntensity: 11.5,
    nightIntensity: 22.0,
  });

  // Sanctuary Lamps Switch on South-East Crossing Pier (`x = 41.28, z = 3.45`, right above Sanctuary steps)
  const sanctuaryLightSwitch = createInteriorSwitch({
    id: 'stpat_int_sanctuary_lights',
    label: 'Sanctuary Lamps',
    lx: 41.26,
    ly: floorTopY + 1.25,
    lz: 3.45,
    rotY: 0,
    pointLight: sanctLight,
    emissiveMaterial: sanctuaryLampMat,
    dayIntensity: 13.5,
    nightIntensity: 25.0,
  });

  // --- 2. 6 Sittable Dark-Teak Nave Pews (front, middle, rear × North & South sides) ---
  const pewPadMat = new THREE.MeshStandardMaterial({
    color: '#7a231e',
    roughness: 0.78,
    metalness: 0.04,
  });
  materials.push(pewPadMat);

  const pewCushionGeo = trackGeo(createBoxGeometryWorldUV(0.42, 0.045, 1.72, 0.35));
  const pewBookGeo = trackGeo(createBoxGeometryWorldUV(0.18, 0.032, 0.24, 0.3));

  const pews: StPatricksInteriorSeatRig[] = [];
  const pewRowSpecs = [
    { row: 1, tag: 'Rear' },
    { row: 7, tag: 'Mid' },
    { row: 13, tag: 'Front' },
  ];

  for (const { row, tag } of pewRowSpecs) {
    const px = 6.2 + row * 1.2;
    for (const side of [-1, 1] as const) {
      const sideLabel = side < 0 ? 'North' : 'South';
      const id = `stpat_int_pew_${side < 0 ? 'n' : 's'}_${row}`;
      const pz = side * 2.0;

      const pewGroup = new THREE.Group();
      pewGroup.name = id;
      pewGroup.position.set(px, floorTopY, pz);

      const cushion = new THREE.Mesh(pewCushionGeo, pewPadMat);
      cushion.position.set(0.02, 0.505, 0);
      const hymnBook = new THREE.Mesh(pewBookGeo, heritageMats.cathedralDarkTeak);
      hymnBook.position.set(0.16, 0.54, -side * 0.55);

      pewGroup.add(cushion, hymnBook);
      group.add(pewGroup);

      // Anchor on central-aisle edge so players in the aisle can sit comfortably without crossing pew colliders
      const aisleEdgeZ = side * 1.18;
      pews.push({
        id,
        label: `${tag} ${sideLabel} Nave Pew`,
        seatKind: 'pew',
        openPrompt: 'Sit in Pew',
        actionLabel: 'Stand Up',
        group: pewGroup,
        worldAnchor: toWorld(px, floorTopY + 0.85, aisleEdgeZ),
        seatWorldPos: toWorld(px - 0.02, floorTopY + 1.32, pz - side * 0.28),
        lookAtWorldPos: toWorld(43.35, floorTopY + 2.45, 0),
        standReturnWorldPos: toWorld(px, floorTopY + 0.05, side * 0.32),
      });
    }
  }

  // --- 3. 4 Reverent Devotional Kneelers (Sanctuary Rail N/S + Transept Side Altars N/S) ---
  const kneelerBaseGeo = trackGeo(createBoxGeometryWorldUV(0.46, 0.14, 1.35, 0.35));
  const kneelerPadGeo = trackGeo(createBoxGeometryWorldUV(0.38, 0.08, 1.24, 0.35));
  const transeptKneelerBaseGeo = trackGeo(createBoxGeometryWorldUV(0.46, 0.14, 1.55, 0.35));
  const transeptKneelerPadGeo = trackGeo(createBoxGeometryWorldUV(0.38, 0.08, 1.42, 0.35));

  const kneelers: StPatricksInteriorSeatRig[] = [];

  // 3A. Two Sanctuary Communion Rail Kneelers (`x = 38.62`, flanking central rail gap)
  for (const side of [-1, 1] as const) {
    const id = `stpat_int_kneeler_rail_${side < 0 ? 'n' : 's'}`;
    const label = `${side < 0 ? 'North' : 'South'} Sanctuary Rail Kneeler`;
    const kz = side * 2.08;
    const kx = 38.62;

    const kGroup = new THREE.Group();
    kGroup.name = id;
    kGroup.position.set(kx, floorTopY, kz);

    const kBase = new THREE.Mesh(kneelerBaseGeo, heritageMats.cathedralDarkTeak);
    kBase.position.set(0, 0.07, 0);
    const kPad = new THREE.Mesh(kneelerPadGeo, pewPadMat);
    kPad.position.set(0.02, 0.17, 0);
    kGroup.add(kBase, kPad);
    group.add(kGroup);

    kneelers.push({
      id,
      label,
      seatKind: 'kneeler',
      openPrompt: 'Kneel at Rail',
      actionLabel: 'Rise from Prayer',
      group: kGroup,
      worldAnchor: toWorld(kx - 0.12, floorTopY + 0.55, kz - side * 0.35),
      seatWorldPos: toWorld(kx + 0.05, floorTopY + 1.16, kz),
      lookAtWorldPos: toWorld(44.2, floorTopY + 2.55, 0),
      standReturnWorldPos: toWorld(37.9, floorTopY + 0.05, side * 1.1),
    });
  }

  // 3B. Two Side Transept Altar Kneelers (North & South Transept shrines at `x = 39.85, z = ±5.68`)
  for (const side of [-1, 1] as const) {
    const id = `stpat_int_kneeler_transept_${side < 0 ? 'n' : 's'}`;
    const label = `${side < 0 ? 'North' : 'South'} Transept Shrine Kneeler`;
    const kz = side * 5.68;
    const kx = crossingEndX - 2.05; // 39.85 (clear in front of sideAltarX = 40.75)

    const kGroup = new THREE.Group();
    kGroup.name = id;
    kGroup.position.set(kx, floorTopY, kz);

    const kBase = new THREE.Mesh(transeptKneelerBaseGeo, heritageMats.cathedralDarkTeak);
    kBase.position.set(0, 0.07, 0);
    const kPad = new THREE.Mesh(transeptKneelerPadGeo, pewPadMat);
    kPad.position.set(0.02, 0.17, 0);
    kGroup.add(kBase, kPad);
    group.add(kGroup);

    kneelers.push({
      id,
      label,
      seatKind: 'kneeler',
      openPrompt: 'Kneel at Shrine',
      actionLabel: 'Rise from Prayer',
      group: kGroup,
      worldAnchor: toWorld(kx - 0.15, floorTopY + 0.55, kz),
      seatWorldPos: toWorld(kx, floorTopY + 1.16, kz),
      lookAtWorldPos: toWorld(crossingEndX - 0.95, floorTopY + 2.15, kz),
      standReturnWorldPos: toWorld(kx - 0.85, floorTopY + 0.05, kz),
    });
  }

  // --- 4. Shared Wax / Flame Assets for Narthex Votive Stand & High Altar Candlesticks ---
  const waxGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.03, 0.18, 8));
  const wickGeo = trackGeo(new THREE.CylinderGeometry(0.0035, 0.0035, 0.03, 5));
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.02, 0.085, 7));

  const waxMat = new THREE.MeshStandardMaterial({
    color: '#f7efd9',
    roughness: 0.65,
    metalness: 0.02,
  });
  const wickMat = new THREE.MeshStandardMaterial({ color: '#2b241d', roughness: 0.9 });
  const votiveFlameMat = new THREE.MeshStandardMaterial({
    color: '#ffd67a',
    emissive: new THREE.Color('#ff9d2e'),
    emissiveIntensity: 2.15,
    roughness: 0.24,
    metalness: 0.0,
  });
  const altarFlameMat = new THREE.MeshStandardMaterial({
    color: '#ffe094',
    emissive: new THREE.Color('#ffaa38'),
    emissiveIntensity: 2.3,
    roughness: 0.24,
    metalness: 0.0,
  });
  materials.push(waxMat, wickMat, votiveFlameMat, altarFlameMat);

  // --- 4A. Narthex Wrought-Iron & Brass Votive Candle Stand (2 tiers × 3 = 6 flickering candles) ---
  const votiveGroup = new THREE.Group();
  votiveGroup.name = 'stpat_votive_stand';
  const votiveX = 1.36;
  const votiveZ = 1.56;
  votiveGroup.position.set(votiveX, floorTopY, votiveZ);
  group.add(votiveGroup);

  const vLegGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.86, 0.04));
  const vTrayGeo = trackGeo(createBoxGeometryWorldUV(0.24, 0.04, 0.84, 0.4));
  for (const lx of [-0.12, 0.12]) {
    for (const lz of [-0.36, 0.36]) {
      const leg = new THREE.Mesh(vLegGeo, heritageMats.wroughtIron);
      leg.position.set(lx, 0.43, lz);
      votiveGroup.add(leg);
    }
  }
  const vLowTray = new THREE.Mesh(vTrayGeo, heritageMats.agedBrass);
  vLowTray.position.set(0.08, 0.72, 0);
  const vHighTray = new THREE.Mesh(vTrayGeo, heritageMats.agedBrass);
  vHighTray.position.set(-0.08, 0.9, 0);
  votiveGroup.add(vLowTray, vHighTray);

  const votivePointLight = new THREE.PointLight(0xffb454, 3.6, 8.5, 1.8);
  votivePointLight.position.set(0.25, 1.24, 0);
  votiveGroup.add(votivePointLight);

  const votivePattern = [true, true, false, true, false, true];
  const votiveCandles: StPatricksCandleRig[] = [];
  const votiveLitFlags: boolean[] = [];
  let votiveNightFactor = 0.25;

  const syncVotiveLight = (elapsed: number, nightFactor: number) => {
    let lit = 0;
    for (let i = 0; i < votiveCandles.length; i++) {
      if (votiveLitFlags[i]) {
        lit += 1;
        const f = votiveCandles[i].flameMesh;
        const flick =
          0.92 +
          0.14 * Math.sin(elapsed * 8.4 + i * 2.07) +
          0.07 * Math.cos(elapsed * 14.9 + i * 1.13);
        f.scale.set(0.95 + (flick - 1) * 0.35, flick, 0.95 + (flick - 1) * 0.35);
      }
    }
    const boost = 0.55 + nightFactor * 1.45;
    votivePointLight.intensity =
      lit === 0 ? 0 : (lit / votiveCandles.length) * 4.2 * boost;
    votivePointLight.visible = lit > 0;
    votiveFlameMat.emissiveIntensity = 1.9 + nightFactor * 1.2;
  };

  for (let row = 0; row < 2; row++) {
    const ty = row === 0 ? 0.74 : 0.92;
    const tx = row === 0 ? 0.08 : -0.08;
    for (let col = 0; col < 3; col++) {
      const idx = row * 3 + col;
      const cz = -0.26 + col * 0.26;
      const cGroup = new THREE.Group();
      cGroup.name = `stpat_votive_candle_${idx}`;
      cGroup.position.set(tx, ty, cz);

      const hScale = 0.85 + ((idx * 29) % 7) * 0.04;
      const wax = new THREE.Mesh(waxGeo, waxMat);
      wax.scale.y = hScale;
      wax.position.y = 0.09 * hScale;

      const wick = new THREE.Mesh(wickGeo, wickMat);
      wick.position.y = 0.18 * hScale + 0.012;

      const flame = new THREE.Mesh(flameGeo, votiveFlameMat);
      flame.position.y = 0.18 * hScale + 0.056;
      const defaultLit = votivePattern[idx];
      flame.visible = defaultLit;

      cGroup.add(wax, wick, flame);
      votiveGroup.add(cGroup);
      votiveLitFlags[idx] = defaultLit;

      votiveCandles.push({
        id: `stpat_votive_candle_${idx}`,
        label: `Narthex Votive Candle ${idx + 1}`,
        group: cGroup,
        flameMesh: flame,
        worldAnchor: toWorld(votiveX + tx, floorTopY + ty + 0.18, votiveZ + cz),
        defaultLit,
        setLit: (lit: boolean) => {
          votiveLitFlags[idx] = lit;
          flame.visible = lit;
          syncVotiveLight(0, votiveNightFactor);
        },
        isLit: () => votiveLitFlags[idx],
      });
    }
  }
  syncVotiveLight(0, votiveNightFactor);

  const votiveCandleRack: StPatricksCandleRackRig = {
    rackGroup: votiveGroup,
    candles: votiveCandles,
    pointLight: votivePointLight,
    update: (elapsedSeconds: number, nightFactor: number) => {
      votiveNightFactor = Math.max(0, Math.min(1, nightFactor));
      syncVotiveLight(elapsedSeconds, votiveNightFactor);
    },
    getLitCount: () => votiveLitFlags.filter(Boolean).length,
  };

  // --- 4B. High Altar 6 Brass Candlesticks with Interactive Taper Candles ---
  const altarCandleGroup = new THREE.Group();
  altarCandleGroup.name = 'stpat_altar_candle_group';
  const altarCandleX = altarX - 0.25;
  const altarTableTopY = sanctY + 1.02;
  altarCandleGroup.position.set(altarCandleX, altarTableTopY, 0);
  group.add(altarCandleGroup);

  const altarStickGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.072, 0.32, 10));
  const altarWaxGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.028, 0.24, 8));
  const altarFlameGeo = trackGeo(new THREE.ConeGeometry(0.022, 0.095, 7));

  const altarPointLight = new THREE.PointLight(0xffc068, 4.4, 10.0, 1.7);
  altarPointLight.position.set(-0.4, 0.88, 0);
  altarCandleGroup.add(altarPointLight);

  const altarCandleZs = [-1.25, -0.82, -0.45, 0.45, 0.82, 1.25];
  const altarDefaultPattern = [true, true, true, true, true, true];
  const altarCandles: StPatricksCandleRig[] = [];
  const altarLitFlags: boolean[] = [];
  let altarNightFactor = 0.25;

  const syncAltarLight = (elapsed: number, nightFactor: number) => {
    let lit = 0;
    for (let i = 0; i < altarCandles.length; i++) {
      if (altarLitFlags[i]) {
        lit += 1;
        const f = altarCandles[i].flameMesh;
        const flick =
          0.93 +
          0.12 * Math.sin(elapsed * 7.9 + i * 1.91) +
          0.06 * Math.cos(elapsed * 13.7 + i * 1.37);
        f.scale.set(0.95 + (flick - 1) * 0.3, flick, 0.95 + (flick - 1) * 0.3);
      }
    }
    const boost = 0.55 + nightFactor * 1.5;
    altarPointLight.intensity =
      lit === 0 ? 0 : (lit / altarCandles.length) * 4.8 * boost;
    altarPointLight.visible = lit > 0;
    altarFlameMat.emissiveIntensity = 2.0 + nightFactor * 1.25;
  };

  altarCandleZs.forEach((cz, idx) => {
    const cGroup = new THREE.Group();
    cGroup.name = `stpat_altar_candle_${idx}`;
    cGroup.position.set(0, 0, cz);

    const stick = new THREE.Mesh(altarStickGeo, heritageMats.agedBrass);
    stick.position.y = 0.16;
    const wax = new THREE.Mesh(altarWaxGeo, waxMat);
    wax.position.y = 0.44;
    const wick = new THREE.Mesh(wickGeo, wickMat);
    wick.position.y = 0.575;
    const flame = new THREE.Mesh(altarFlameGeo, altarFlameMat);
    flame.position.y = 0.625;
    const defaultLit = altarDefaultPattern[idx];
    flame.visible = defaultLit;

    cGroup.add(stick, wax, wick, flame);
    altarCandleGroup.add(cGroup);
    altarLitFlags[idx] = defaultLit;

    altarCandles.push({
      id: `stpat_altar_candle_${idx}`,
      label: `High Altar Candle ${idx + 1}`,
      group: cGroup,
      flameMesh: flame,
      // Anchor slightly forward on Sanctuary floor step edge so player can interact comfortably in front of High Altar
      worldAnchor: toWorld(altarCandleX - 0.65, altarTableTopY + 0.45, cz),
      defaultLit,
      setLit: (lit: boolean) => {
        altarLitFlags[idx] = lit;
        flame.visible = lit;
        syncAltarLight(0, altarNightFactor);
      },
      isLit: () => altarLitFlags[idx],
    });
  });
  syncAltarLight(0, altarNightFactor);

  const altarCandleRack: StPatricksCandleRackRig = {
    rackGroup: altarCandleGroup,
    candles: altarCandles,
    pointLight: altarPointLight,
    update: (elapsedSeconds: number, nightFactor: number) => {
      altarNightFactor = Math.max(0, Math.min(1, nightFactor));
      syncAltarLight(elapsedSeconds, altarNightFactor);
    },
    getLitCount: () => altarLitFlags.filter(Boolean).length,
  };

  // --- 5. Narthex Carved Carrara Marble Holy Water Stoup (`x = 1.24, z = -1.42`) ---
  const stoupGroup = new THREE.Group();
  stoupGroup.name = 'stpat_int_holy_water_stoup';
  const stoupX = 1.24;
  const stoupZ = -1.42;
  stoupGroup.position.set(stoupX, floorTopY, stoupZ);
  group.add(stoupGroup);

  const stoupBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 10)),
    heritageMats.cathedralMarblePodium,
  );
  stoupBase.position.y = 0.07;
  const stoupShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.14, 0.17, 0.68, 10)),
    heritageMats.cathedralMarblePodium,
  );
  stoupShaft.position.y = 0.48;
  const stoupBowl = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.34, 0.18, 0.22, 12)),
    heritageMats.cathedralMarblePodium,
  );
  stoupBowl.position.y = 0.92;
  const stoupRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.32, 0.032, 8, 20)),
    heritageMats.cathedralMarblePodium,
  );
  stoupRim.rotation.x = Math.PI * 0.5;
  stoupRim.position.y = 1.03;

  const waterMat = new THREE.MeshStandardMaterial({
    color: '#6ca4be',
    emissive: new THREE.Color('#214b63'),
    emissiveIntensity: 0.45,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.86,
  });
  const rippleMat = new THREE.MeshStandardMaterial({
    color: '#f7edd2',
    emissive: new THREE.Color('#b6e3ff'),
    emissiveIntensity: 1.4,
    roughness: 0.2,
    transparent: true,
    opacity: 0.0,
  });
  materials.push(waterMat, rippleMat);

  const waterMesh = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.295, 18)),
    waterMat,
  );
  waterMesh.rotation.x = -Math.PI * 0.5;
  waterMesh.position.y = 0.995;

  const rippleRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.06, 0.095, 20)),
    rippleMat,
  );
  rippleRing.rotation.x = -Math.PI * 0.5;
  rippleRing.position.y = 1.002;
  rippleRing.visible = false;

  stoupGroup.add(stoupBase, stoupShaft, stoupBowl, stoupRim, waterMesh, rippleRing);

  let lastBlessedAt = -1;
  let lastElapsedSeen = 0;

  const holyWaterStoup: StPatricksHolyWaterStoupRig = {
    id: 'stpat_int_holy_water_stoup',
    label: 'Narthex Holy Water Stoup',
    group: stoupGroup,
    waterMesh,
    rippleRing,
    worldAnchor: toWorld(stoupX + 0.15, floorTopY + 1.02, stoupZ),
    plaque: {
      id: 'stpat_int_holy_water_stoup',
      eraBadge: '1881 · Narthex Threshold',
      title: 'Carved Marble Holy Water Stoup',
      subtitle: 'Threshold Font at the West Nave Entrance',
      body: [
        'Positioned beside the pointed teak doors of St. Patrick’s Narthex beneath the West Organ Loft, this carved white marble stoup invites visitors entering the 1881 Gothic Revival nave to pause in quiet reflection.',
        'Across the central red-carpeted aisle sits the wrought-iron votive candle stand, where worshippers light wax candles before stepping toward the sanctuary.',
      ],
      facts: [
        { label: 'Location', value: 'North-West Narthex' },
        { label: 'Material', value: 'Carved White Marble' },
        { label: 'Tradition', value: 'Threshold Blessing Font' },
        { label: 'Cathedral', value: 'Consecrated 24 April 1881' },
      ],
      group: stoupGroup,
      worldAnchor: toWorld(stoupX + 0.15, floorTopY + 1.02, stoupZ),
    },
    triggerBlessing: () => {
      lastBlessedAt = Math.max(0.01, lastElapsedSeen);
      rippleRing.visible = true;
      rippleRing.scale.setScalar(1);
      rippleMat.opacity = 0.92;
    },
    getLastBlessedAt: () => lastBlessedAt,
    update: (elapsedSeconds: number) => {
      lastElapsedSeen = elapsedSeconds;
      if (lastBlessedAt < 0) return;
      const age = elapsedSeconds - lastBlessedAt;
      if (age < 0 || age > 1.8) {
        rippleRing.visible = false;
        rippleMat.opacity = 0;
        return;
      }
      const p = age / 1.8;
      rippleRing.visible = true;
      rippleRing.scale.setScalar(1 + p * 2.2);
      rippleMat.opacity = (1 - p) * 0.9;
    },
  };

  // --- 6. North-West Narthex Organ Loft Carved Teak Stair Turret (`lx = 1.82, lz = -2.98`) ---
  const stairGroup = new THREE.Group();
  stairGroup.name = 'stpat_int_organ_loft_stair';
  const stairX = 1.82;
  const stairZ = -2.98;
  stairGroup.position.set(stairX, floorTopY, stairZ);
  group.add(stairGroup);

  // Enclosed Gothic teak stair enclosure & carved gallery treads rising to `y = 5.02`
  const turretWallGeo = trackGeo(createBoxGeometryWorldUV(0.96, 4.66, 0.08, 0.35));
  const turretBack = new THREE.Mesh(turretWallGeo, heritageMats.cathedralDarkTeak);
  turretBack.position.set(0, 2.33, -0.34);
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

  // Arched teak doorway header + open threshold facing Narthex (`+Z`)
  const doorHeader = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.88, 2.45, 0.08, 0.35)),
    heritageMats.cathedralDarkTeak,
  );
  doorHeader.position.set(0, 3.44, 0.34);
  const doorPlaqueMat = new THREE.MeshStandardMaterial({
    color: '#d8b464',
    emissive: new THREE.Color('#6b4d16'),
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.75,
  });
  materials.push(doorPlaqueMat);
  const stairBrassSign = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.48, 0.16, 0.03, 0.3)),
    doorPlaqueMat,
  );
  stairBrassSign.position.set(0, 2.38, 0.38);

  // Visible ascending teak treads & brass handrail inside the turret
  const treadGeo = trackGeo(createBoxGeometryWorldUV(0.8, 0.08, 0.28, 0.3));
  for (let s = 0; s < 10; s++) {
    const tread = new THREE.Mesh(treadGeo, heritageMats.cathedralDarkTeak);
    tread.position.set(-0.28 + (s % 2) * 0.18 + s * 0.025, 0.22 + s * 0.44, 0.16 - (s % 3) * 0.12);
    stairGroup.add(tread);
  }
  const railPost = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 2.15, 8)),
    heritageMats.agedBrass,
  );
  railPost.position.set(0.38, 1.08, 0.36);

  stairGroup.add(turretBack, turretWest, turretEast, doorHeader, stairBrassSign, railPost);

  // Glowing directional brass signpost at foot of North Side-Aisle Grand Staircase (`lx = 12.82, lz = -4.78`)
  const organFootGroup = new THREE.Group();
  organFootGroup.name = 'stpat_int_organ_loft_stair_foot';
  organFootGroup.position.set(12.82, floorTopY, -4.78);
  const footPost = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.14, 1.32, 0.14, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  footPost.position.y = 0.66;
  const footPlaque = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.06, 0.24, 0.64, 0.3)),
    doorPlaqueMat,
  );
  footPlaque.position.set(0.08, 1.18, 0);
  const footCap = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.075, 8, 8)),
    doorPlaqueMat,
  );
  footCap.position.y = 1.38;
  organFootGroup.add(footPost, footPlaque, footCap);
  group.add(organFootGroup);

  const organLoftStair: StPatricksOrganLoftStairRig = {
    id: 'stpat_int_organ_loft_stair',
    label: 'West Organ Loft Staircase',
    stairGroup,
    worldAnchor: toWorld(stairX + 0.05, floorTopY + 1.25, stairZ + 0.48),
    loftWorldPos: toWorld(3.25, 6.82, -0.55),
    loftLookAtWorldPos: toWorld(43.35, 3.1, 0),
    groundReturnWorldPos: toWorld(2.02, floorTopY + 0.05, -2.18),
    footTrigger: {
      id: 'stpat_int_organ_loft_stair_foot',
      label: 'North Aisle Organ Loft Grand Staircase',
      group: organFootGroup,
      worldAnchor: toWorld(12.95, floorTopY + 1.15, -4.78),
    },
  };

  // --- 7. West Organ Loft 1881 Pipe Organ Case, Animated Brass Pipe Ranks & Two-Manual Console ---
  const organGroup = new THREE.Group();
  organGroup.name = 'stpat_int_pipe_organ_loft';
  organGroup.position.set(0, 5.26, 0); // sits directly on West Organ Loft balcony (`y = 5.26`)
  group.add(organGroup);

  const organCaseBody = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.82, 2.38, 2.86, 0.28)),
    heritageMats.cathedralDarkTeak,
  );
  organCaseBody.position.set(1.45, 1.19, 0);
  const organCrownMold = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.96, 0.16, 3.04, 0.28)),
    heritageMats.agedBrass,
  );
  organCrownMold.position.set(1.47, 2.42, 0);
  organGroup.add(organCaseBody, organCrownMold);

  const pipeBrassMat = new THREE.MeshStandardMaterial({
    color: '#d9b563',
    emissive: new THREE.Color('#704d12'),
    emissiveIntensity: 0.15,
    roughness: 0.28,
    metalness: 0.85,
  });
  materials.push(pipeBrassMat);

  const pipeMeshes: THREE.Mesh[] = [];
  for (let p = -5; p <= 5; p++) {
    const pH = 2.05 - Math.abs(p) * 0.12;
    const pGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, pH, 10));
    const pipe = new THREE.Mesh(pGeo, pipeBrassMat);
    pipe.position.set(1.88, 0.39 + pH * 0.5, p * 0.22);
    organGroup.add(pipe);
    pipeMeshes.push(pipe);
  }

  // Swell Expression Louvers flanking pipe rack
  const louverMeshes: THREE.Mesh[] = [];
  const louverGeo = trackGeo(createBoxGeometryWorldUV(0.04, 0.18, 0.42, 0.3));
  for (const side of [-1, 1] as const) {
    for (let l = 0; l < 4; l++) {
      const louver = new THREE.Mesh(louverGeo, heritageMats.cathedralDarkTeak);
      louver.position.set(1.87, 0.72 + l * 0.34, side * 1.32);
      louver.rotation.z = 0.22;
      organGroup.add(louver);
      louverMeshes.push(louver);
    }
  }

  // Two-Manual Dark-Teak Console & Organist Bench (`lx = 2.38, y = 5.26, z = 0`)
  const consoleGroup = new THREE.Group();
  consoleGroup.name = 'stpat_int_organ_console';
  consoleGroup.position.set(2.38, 0, 0);
  organGroup.add(consoleGroup);

  const consoleDesk = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.58, 1.08, 1.38, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  consoleDesk.position.set(0, 0.54, 0);
  const manualUpper = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.24, 0.06, 0.92, 0.3)),
    heritageMats.cathedralMarblePodium,
  );
  manualUpper.position.set(0.24, 0.96, 0);
  const manualLower = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.24, 0.06, 0.92, 0.3)),
    heritageMats.cathedralMarblePodium,
  );
  manualLower.position.set(0.32, 0.86, 0);
  const musicRack = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.05, 0.34, 0.64, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  musicRack.position.set(0.14, 1.24, 0);
  musicRack.rotation.z = -0.28;
  const scoreSheet = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.02, 0.26, 0.48, 0.3)),
    heritageMats.cathedralVaultCream,
  );
  scoreSheet.position.set(0.17, 1.24, 0);
  scoreSheet.rotation.z = -0.28;

  // Brass Draw-Stops on Left & Right Console Jambs
  const stopKnobGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 8));
  stopKnobGeo.rotateZ(Math.PI * 0.5);
  for (const side of [-1, 1] as const) {
    for (let s = 0; s < 3; s++) {
      const stopKnob = new THREE.Mesh(stopKnobGeo, heritageMats.agedBrass);
      stopKnob.position.set(0.28, 0.92 + s * 0.075, side * 0.56);
      consoleGroup.add(stopKnob);
    }
  }

  // Organist Bench & Pedalboard
  const benchSeat = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.36, 0.06, 1.22, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  benchSeat.position.set(0.76, 0.56, 0);
  for (const side of [-1, 1] as const) {
    const leg = new THREE.Mesh(
      trackGeo(createBoxGeometryWorldUV(0.32, 0.54, 0.08, 0.3)),
      heritageMats.cathedralDarkTeak,
    );
    leg.position.set(0.76, 0.27, side * 0.52);
    consoleGroup.add(leg);
  }
  const pedalBoard = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.56, 0.06, 0.92, 0.3)),
    heritageMats.cathedralDarkTeak,
  );
  pedalBoard.position.set(0.52, 0.03, 0);

  // Warm Brass Music-Desk Lamp
  const deskLampMat = new THREE.MeshStandardMaterial({
    color: '#ffe4a8',
    emissive: new THREE.Color('#ffaa38'),
    emissiveIntensity: 1.5,
    roughness: 0.24,
  });
  materials.push(deskLampMat);
  const lampNeck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.014, 0.016, 0.26, 6)),
    heritageMats.agedBrass,
  );
  lampNeck.position.set(0.11, 1.48, 0);
  const lampShade = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.09, 0.065, 0.28)),
    deskLampMat,
  );
  lampShade.position.set(0.18, 1.56, 0);

  const deskLight = new THREE.PointLight(0xffcb78, 1.6, 5.2, 1.8);
  deskLight.position.set(0.28, 1.48, 0);
  deskLight.castShadow = false;

  consoleGroup.add(
    consoleDesk,
    manualUpper,
    manualLower,
    musicRack,
    scoreSheet,
    benchSeat,
    pedalBoard,
    lampNeck,
    lampShade,
    deskLight,
  );

  let organVoiceActivity = 0;
  let organNightFactor = 0.25;
  const syncOrganVisuals = (elapsedSeconds: number) => {
    const level = Math.max(0, Math.min(1, organVoiceActivity));
    const lampBoost = 1.2 + organNightFactor * 1.45 + level * 0.85;
    deskLight.intensity = lampBoost;
    deskLampMat.emissiveIntensity = 1.35 + organNightFactor * 1.15 + level * 0.65;
    pipeBrassMat.emissiveIntensity = 0.14 + level * 0.72;

    for (let i = 0; i < pipeMeshes.length; i++) {
      const shimmer = level > 0.02
        ? 1 + level * 0.016 * Math.sin(elapsedSeconds * 28 + i * 0.85)
        : 1;
      pipeMeshes[i].scale.set(1, shimmer, 1);
    }
    const louverAngle = 0.22 + level * 0.55;
    for (const louver of louverMeshes) {
      louver.rotation.z = louverAngle;
    }
  };
  syncOrganVisuals(0);

  const pipeOrgan: StPatricksPipeOrganRig = {
    id: 'stpat_int_organ_console',
    label: '1881 Sanctuary Pipe Organ',
    organGroup,
    consoleGroup,
    pipeMeshes,
    louverMeshes,
    deskLight,
    deskLampMat,
    pipeBrassMat,
    worldAnchor: toWorld(2.55, 6.22, 0),
    setVoiceActivity: (level: number) => {
      organVoiceActivity = Math.max(0, Math.min(1, level));
    },
    getVoiceActivity: () => organVoiceActivity,
    update: (nightFactor: number, elapsedSeconds: number) => {
      organNightFactor = Math.max(0, Math.min(1, nightFactor));
      syncOrganVisuals(elapsedSeconds);
    },
  };

  return {
    group,
    rig: {
      naveLightSwitch,
      sanctuaryLightSwitch,
      pews,
      kneelers,
      votiveCandleRack,
      altarCandleRack,
      holyWaterStoup,
      organLoftStair,
      pipeOrgan,
      update: (nightFactor: number, elapsedSeconds: number = 0) => {
        naveLightSwitch.update(nightFactor);
        sanctuaryLightSwitch.update(nightFactor);
        votiveCandleRack.update(elapsedSeconds, nightFactor);
        altarCandleRack.update(elapsedSeconds, nightFactor);
        holyWaterStoup.update(elapsedSeconds);
        pipeOrgan.update(nightFactor, elapsedSeconds);
      },
    },
    geometries,
    materials,
  };
}

