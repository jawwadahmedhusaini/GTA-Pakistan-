import * as THREE from 'three';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import type { StAndrewsMaterialBundle } from './StAndrewsMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';
import type { EmpressBenchRig, EmpressPlaqueRig } from './EmpressMarketCourtyardBuilder';
import type { StPatricksPipeOrganRig } from './StPatricksInteriorPropsBuilder';
import type { StAndrewsGateSpec, StAndrewsKirkFrame } from './stAndrewsColliders';
import { ST_ANDREWS_TOWER_STAIR_SPEC, stAndrewsLocalToWorld } from './stAndrewsColliders';

export interface StAndrewsCompoundGateRig {
  id: string;
  label: string;
  colliderId: string;
  defaultOpen: boolean;
  worldAnchor: { x: number; y: number; z: number };
  leaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
}

export interface StAndrewsLampClusterRig {
  id: string;
  label: string;
  switchGroup: THREE.Group;
  leverPivot: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  isOn: () => boolean;
  setOn: (on: boolean) => void;
  updateNight: (nightFactor: number) => void;
}

export interface StAndrewsCompoundInteractiveRig {
  gates: StAndrewsCompoundGateRig[];
  benches: EmpressBenchRig[];
  plaques: EmpressPlaqueRig[];
  lampSwitch: StAndrewsLampClusterRig;
  update: (nightFactor: number) => void;
}

export interface StAndrewsCandleClusterRig {
  id: string;
  label: string;
  group: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  isLit: () => boolean;
  setLit: (lit: boolean) => void;
  update: (elapsedSeconds: number, nightFactor: number) => void;
}

export interface StAndrewsBelfryBellRig {
  id: string;
  label: string;
  triggerGroup: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  overlookWorldPos: { x: number; y: number; z: number };
  overlookLookAtWorldPos: { x: number; y: number; z: number };
  groundReturnWorldPos: { x: number; y: number; z: number };
  triggerStrike: () => void;
  getSwingAngle: () => number;
  update: (dt: number) => void;
}

export interface StAndrewsInteriorInteractiveRig {
  mainPortal: {
    id: string;
    label: string;
    colliderId: string;
    defaultOpen: boolean;
    worldAnchor: { x: number; y: number; z: number };
    leaves: Array<{
      pivot: THREE.Group;
      closedAngleRad: number;
      openAngleRad: number;
    }>;
  };
  towerDoor: {
    id: string;
    label: string;
    colliderId: string;
    defaultOpen: boolean;
    worldAnchor: { x: number; y: number; z: number };
    leaves: Array<{
      pivot: THREE.Group;
      closedAngleRad: number;
      openAngleRad: number;
    }>;
  };
  lightSwitch: StAndrewsLampClusterRig;
  sanctuaryCandles: StAndrewsCandleClusterRig;
  pews: EmpressBenchRig[];
  kneelers: EmpressBenchRig[];
  pipeOrgan: StPatricksPipeOrganRig;
  pulpitPlaque: EmpressPlaqueRig;
  belfryStair: StAndrewsBelfryBellRig;
  bellInteract: {
    id: string;
    label: string;
    group: THREE.Group;
    worldAnchor: { x: number; y: number; z: number };
  };
  belfryDownTrigger: {
    id: string;
    label: string;
    group: THREE.Group;
    worldAnchor: { x: number; y: number; z: number };
  };
  update: (nightFactor: number, elapsedSeconds: number, dt: number) => void;
}

function makeCompoundBench(
  id: string,
  label: string,
  wx: number,
  wy: number,
  wz: number,
  lookX: number,
  lookZ: number,
  materials: HeritageMaterials,
  geometries: THREE.BufferGeometry[],
  castShadows: boolean,
): EmpressBenchRig {
  const dx = lookX - wx;
  const dz = lookZ - wz;
  const yaw = Math.atan2(dx, dz);
  const len = Math.max(0.01, Math.hypot(dx, dz));
  const fx = dx / len;
  const fz = dz / len;

  const group = new THREE.Group();
  group.name = id;
  group.position.set(wx, wy, wz);
  group.rotation.y = yaw;

  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const legGeo = track(createBoxGeometryWorldUV(0.09, 0.44, 0.48, 0.4));
  const seatGeo = track(createBoxGeometryWorldUV(1.92, 0.06, 0.48, 0.45));
  const backPostGeo = track(createBoxGeometryWorldUV(0.07, 0.56, 0.07, 0.4));
  const backSlatGeo = track(createBoxGeometryWorldUV(1.92, 0.14, 0.045, 0.45));
  const armPostGeo = track(createBoxGeometryWorldUV(0.06, 0.24, 0.06, 0.4));
  const armRailGeo = track(createBoxGeometryWorldUV(0.08, 0.05, 0.46, 0.4));

  for (const sx of [-0.78, 0.78] as const) {
    const leg = new THREE.Mesh(legGeo, materials.wroughtIron);
    leg.position.set(sx, 0.22, 0);
    leg.castShadow = castShadows;
    leg.receiveShadow = true;
    group.add(leg);

    const bPost = new THREE.Mesh(backPostGeo, materials.wroughtIron);
    bPost.position.set(sx, 0.68, -0.22);
    bPost.rotation.x = -0.16;
    group.add(bPost);

    const aPost = new THREE.Mesh(armPostGeo, materials.wroughtIron);
    aPost.position.set(sx, 0.56, 0.14);
    group.add(aPost);

    const aRail = new THREE.Mesh(armRailGeo, materials.gothicTimberLouver);
    aRail.position.set(sx, 0.68, -0.02);
    group.add(aRail);
  }

  const seat = new THREE.Mesh(seatGeo, materials.gothicTimberLouver);
  seat.position.set(0, 0.46, 0.02);
  seat.castShadow = castShadows;
  seat.receiveShadow = true;
  group.add(seat);

  for (const [idx, by] of [[0, 0.66], [1, 0.85]] as const) {
    const slat = new THREE.Mesh(backSlatGeo, materials.gothicTimberLouver);
    slat.name = `${id}_slat_${idx}`;
    slat.position.set(0, by, -0.21 - idx * 0.03);
    slat.rotation.x = -0.16;
    group.add(slat);
  }

  return {
    id,
    label,
    group,
    worldAnchor: { x: wx, y: wy + 0.6, z: wz },
    seatWorldPos: { x: wx + fx * 0.15, y: wy + 1.18, z: wz + fz * 0.15 },
    lookAtWorldPos: { x: lookX, y: 4.5, z: lookZ },
    standReturnWorldPos: { x: wx + fx * 1.18, y: wy, z: wz + fz * 1.18 },
  };
}

function makePlaquePedestal(
  spec: {
    id: string;
    title: string;
    subtitle: string;
    eraBadge: string;
    body: string[];
    facts: Array<{ label: string; value: string }>;
  },
  wx: number,
  wy: number,
  wz: number,
  faceX: number,
  faceZ: number,
  stoneMat: THREE.Material,
  brassMat: THREE.Material,
  ironMat: THREE.Material,
  geometries: THREE.BufferGeometry[],
  castShadows: boolean,
): EmpressPlaqueRig {
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const group = new THREE.Group();
  group.name = spec.id;
  group.position.set(wx, wy, wz);
  group.rotation.y = Math.atan2(faceX - wx, faceZ - wz);

  const base = new THREE.Mesh(track(createBoxGeometryWorldUV(0.62, 0.18, 0.44, 0.4)), stoneMat);
  base.position.y = 0.09;
  base.castShadow = castShadows;
  base.receiveShadow = true;

  const post = new THREE.Mesh(track(createBoxGeometryWorldUV(0.24, 0.96, 0.2, 0.4)), stoneMat);
  post.position.y = 0.64;
  post.castShadow = castShadows;

  const backing = new THREE.Mesh(track(createBoxGeometryWorldUV(0.68, 0.06, 0.46, 0.45)), ironMat);
  backing.position.set(0, 1.16, 0.02);
  backing.rotation.x = 0.56;

  const plate = new THREE.Mesh(track(createBoxGeometryWorldUV(0.60, 0.025, 0.38, 0.45)), brassMat);
  plate.position.set(0, 1.195, 0.042);
  plate.rotation.x = 0.56;

  group.add(base, post, backing, plate);

  return {
    id: spec.id,
    title: spec.title,
    subtitle: spec.subtitle,
    eraBadge: spec.eraBadge,
    body: spec.body,
    facts: spec.facts,
    group,
    worldAnchor: { x: wx, y: wy + 1.1, z: wz },
  };
}

/**
 * Builds interactive compound props for St. Andrew's Scottish Kirk (`way/909203137`):
 * - 3 jamb-hinged wrought-iron double gates (Abdullah Haroon Rd, Zaibunnisa St, West)
 * - 4 Victorian teak garden benches overlooking the kirk & porch
 * - 4 engraved brass heritage plaques on sandstone pedestals
 * - Scottish Celtic Cross memorial & toggleable walkway lamp posts with master switch
 */
export function buildStAndrewsCompoundProps(params: {
  gates: StAndrewsGateSpec[];
  frame: StAndrewsKirkFrame;
  materials: HeritageMaterials;
  castShadows: boolean;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
}): { group: THREE.Group; rig: StAndrewsCompoundInteractiveRig; lightAnchors: Array<{ x: number; y: number; z: number }> } {
  const { gates, frame, materials, castShadows, geometries, extraMaterials } = params;
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const group = new THREE.Group();
  group.name = 'saint_andrews_compound_interactive';

  const porchWorld = stAndrewsLocalToWorld(frame.porchCenterU, frame.porchCenterV, frame);
  const roseWorld = stAndrewsLocalToWorld(frame.uCenter, 0, frame);
  const towerWorld = stAndrewsLocalToWorld(frame.uNaveEast + 2.4, -2.675, frame);
  const naveWestWorld = stAndrewsLocalToWorld(frame.uWestOuter - 4.0, -18.5, frame);
  const northWorld = stAndrewsLocalToWorld(frame.uCenter, -frame.spanZ, frame);

  // 1. Compound Double Wrought-Iron Gates with Sandstone Piers & Brass Heritage Plaque
  const gateRigs: StAndrewsCompoundGateRig[] = [];
  const pierGeo = track(createBoxGeometryWorldUV(0.92, 3.05, 0.92, 0.24));
  const pierCapGeo = track(createBoxGeometryWorldUV(1.18, 0.26, 1.18, 0.26));
  const pierOrbGeo = track(new THREE.SphereGeometry(0.24, 12, 10));
  const railGeoBase = new THREE.BoxGeometry(1, 0.06, 0.06);
  track(railGeoBase);
  const barGeo = track(new THREE.CylinderGeometry(0.022, 0.022, 2.05, 6));
  const finialGeo = track(new THREE.ConeGeometry(0.048, 0.16, 6));

  for (const gate of gates) {
    const gGrp = new THREE.Group();
    gGrp.name = `${gate.id}_group`;
    gGrp.position.set(gate.center.x, 0, gate.center.z);
    gGrp.rotation.y = gate.yawRadians;
    group.add(gGrp);

    const halfSpan = gate.span * 0.5;
    for (const side of [-1, 1] as const) {
      const pier = new THREE.Mesh(pierGeo, materials.gizriSandstone);
      pier.position.set(side * (halfSpan + 0.44), 1.525, 0);
      pier.castShadow = castShadows;
      pier.receiveShadow = true;

      const cap = new THREE.Mesh(pierCapGeo, materials.redSandstoneTrim);
      cap.position.set(side * (halfSpan + 0.44), 3.18, 0);

      const orb = new THREE.Mesh(pierOrbGeo, materials.agedBrass);
      orb.position.set(side * (halfSpan + 0.44), 3.5, 0);
      gGrp.add(pier, cap, orb);
    }

    if (gate.tag === 'south') {
      // Grand wrought-iron heritage arch over the Abdullah Haroon Road entrance
      const archCurveGeo = track(new THREE.TorusGeometry(halfSpan + 0.44, 0.08, 8, 28, Math.PI));
      const arch = new THREE.Mesh(archCurveGeo, materials.wroughtIron);
      arch.position.set(0, 3.15, 0);
      gGrp.add(arch);
      const signBoard = new THREE.Mesh(track(createBoxGeometryWorldUV(3.4, 0.48, 0.1, 0.45)), materials.agedBrass);
      signBoard.position.set(0, 3.15 + halfSpan * 0.96, 0);
      gGrp.add(signBoard);
    }

    const leafW = halfSpan - 0.04;
    const leaves: StAndrewsCompoundGateRig['leaves'] = [];
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.name = `${gate.id}_leaf_${side < 0 ? 'l' : 'r'}`;
      pivot.position.set(side * halfSpan, 0, 0);
      gGrp.add(pivot);

      const dir = -side; // points inward from pier toward center when closed
      for (const ry of [0.28, 1.18, 2.08] as const) {
        const rail = new THREE.Mesh(railGeoBase, materials.wroughtIron);
        rail.scale.x = leafW;
        rail.position.set(dir * leafW * 0.5, ry, 0);
        pivot.add(rail);
      }
      const barCount = Math.max(5, Math.round(leafW / 0.24));
      for (let b = 0; b <= barCount; b++) {
        const bx = dir * (0.04 + (b / barCount) * (leafW - 0.08));
        const bar = new THREE.Mesh(barGeo, materials.wroughtIron);
        bar.position.set(bx, 1.24, 0);
        pivot.add(bar);
        if (b % 2 === 0) {
          const fin = new THREE.Mesh(finialGeo, materials.agedBrass);
          fin.position.set(bx, 2.34, 0);
          pivot.add(fin);
        }
      }
      const latch = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.28, 0.09)), materials.agedBrass);
      latch.position.set(dir * (leafW - 0.14), 1.2, 0);
      pivot.add(latch);

      // Swing cleanly inward into the compound (`-Z` in local gate frame since +Z = outward)
      const openAngleRad = side < 0 ? 1.52 : -1.52;
      pivot.rotation.y = openAngleRad;
      leaves.push({
        pivot,
        closedAngleRad: 0,
        openAngleRad,
      });
    }

    gateRigs.push({
      id: gate.id,
      label: gate.label,
      colliderId: gate.colliderId,
      defaultOpen: true,
      worldAnchor: { x: gate.center.x, y: 1.5, z: gate.center.z },
      leaves,
    });
  }

  // 2. Scottish Celtic Cross Memorial & Granite Basin on South-West Forecourt Lawn
  const crossPos = stAndrewsLocalToWorld(frame.uCenter + 1.5, 13.5, frame);
  const crossGrp = new THREE.Group();
  crossGrp.name = 'standrews_celtic_cross_memorial';
  crossGrp.position.set(crossPos.x, 0.12, crossPos.z);
  crossGrp.rotation.y = frame.yawRadians;
  crossGrp.add(
    (() => {
      const m = new THREE.Mesh(track(createBoxGeometryWorldUV(2.8, 0.22, 2.8, 0.26)), materials.redSandstoneTrim);
      m.position.y = 0.11;
      m.receiveShadow = true;
      return m;
    })(),
    (() => {
      const m = new THREE.Mesh(track(createBoxGeometryWorldUV(1.8, 0.34, 1.8, 0.26)), materials.gizriSandstone);
      m.position.y = 0.39;
      m.castShadow = castShadows;
      return m;
    })(),
    (() => {
      const m = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.26, 2.7, 6)), materials.gizriSandstone);
      m.position.y = 1.9;
      m.castShadow = castShadows;
      return m;
    })(),
    (() => {
      const m = new THREE.Mesh(track(createBoxGeometryWorldUV(1.22, 0.24, 0.18, 0.3)), materials.gizriSandstone);
      m.position.y = 2.65;
      m.castShadow = castShadows;
      return m;
    })(),
    (() => {
      const m = new THREE.Mesh(track(new THREE.TorusGeometry(0.42, 0.08, 8, 18)), materials.agedBrass);
      m.position.y = 2.65;
      return m;
    })(),
  );
  group.add(crossGrp);

  // 3. 4 Victorian Teak Garden Benches overlooking St. Andrew's Kirk
  const benchSpecs: Array<[string, string, LocalPoint2D, LocalPoint2D]> = [
    ['standrews_bench_porch_w', 'Porch Garden Bench (West)', stAndrewsLocalToWorld(frame.porchCenterU - 5.2, 6.8, frame), porchWorld],
    ['standrews_bench_porch_e', 'Forecourt Lawn Bench (East)', stAndrewsLocalToWorld(frame.uCenter + 5.8, 9.8, frame), roseWorld],
    ['standrews_bench_tower', 'Bell Tower Memorial Bench', stAndrewsLocalToWorld(frame.uEastOuter + 8.5, -3.5, frame), towerWorld],
    ['standrews_bench_west', 'West Lawn Quiet Bench', stAndrewsLocalToWorld(frame.uWestOuter - 8.2, -16.5, frame), naveWestWorld],
  ];
  const benches = benchSpecs.map(([id, label, pos, look]) => {
    const b = makeCompoundBench(id, label, pos.x, 0.12, pos.z, look.x, look.z, materials, geometries, castShadows);
    group.add(b.group);
    return b;
  });

  // 4. 4 Engraved Brass Heritage Plaques
  const plaqueDefs = [
    {
      spec: {
        id: 'standrews_plaque_founding',
        title: "St. Andrew's Scottish Kirk",
        subtitle: 'Built 1867–1868 · T. G. Newnham, Architect',
        eraBadge: '1868 HERITAGE',
        body: [
          "Commissioned by Karachi's Scottish Presbyterian community, St. Andrew's Church was opened for worship in 1868 along Victoria Road (now Abdullah Haroon Road).",
          'Constructed from dressed local Gizri sandstone, its restrained Early English Gothic massing stands in deliberate contrast to the richer French Gothic Cathedral nearby.',
        ],
        facts: [
          { label: 'Architect', value: 'T. G. Newnham' },
          { label: 'Opened', value: '1868' },
          { label: 'Material', value: 'Gizri Sandstone' },
          { label: 'Style', value: 'Scottish Gothic' },
        ],
      },
      pos: stAndrewsLocalToWorld(frame.porchCenterU - 2.0, 5.4, frame),
      face: porchWorld,
    },
    {
      spec: {
        id: 'standrews_plaque_rose',
        title: 'The 18-Foot Rose Window',
        subtitle: 'South Gable Carved Stone Tracery',
        eraBadge: 'ARCHITECTURAL',
        body: [
          "Centered high in the southern gable is St. Andrew's signature 18-foot (5.49 m) wheel rose window carved from pale Gizri ashlar stone.",
          'Sixteen leaded slate-blue wedge lights radiate outward to cobalt, emerald, and amber border pockets that wash the rear of the nave in soft afternoon daylight.',
        ],
        facts: [
          { label: 'Diameter', value: '18 ft (5.49 m)' },
          { label: 'Main Lights', value: '16 Leaded Wedges' },
          { label: 'Gable Aspect', value: 'South-Southeast' },
          { label: 'Ridge Height', value: '56 ft (17.07 m)' },
        ],
      },
      pos: stAndrewsLocalToWorld(frame.uCenter, 6.2, frame),
      face: roseWorld,
    },
    {
      spec: {
        id: 'standrews_plaque_tower',
        title: 'Tower & Octagonal Stone Spire',
        subtitle: '135-Foot Karachi Landmark',
        eraBadge: 'BELFRY',
        body: [
          'Rising from the south-east corner bay, the square masonry tower transitions through four carved corner gargoyles and paired louvered lancets into a broached octagonal stone spire.',
          'Inside the belfry chamber hangs a cast bronze bell suspended beneath a heavy timber headstock. Open the tower door to ascend to the 23 m belfry overlook and ring the bell.',
        ],
        facts: [
          { label: 'Overall Height', value: '135 ft (41.15 m)' },
          { label: 'Spire Apex', value: '38.65 m Stone' },
          { label: 'Belfry Level', value: '22.85 m Bronze Bell' },
          { label: 'Corner Details', value: '4 Carved Gargoyles' },
        ],
      },
      pos: stAndrewsLocalToWorld(frame.uEastOuter + 3.4, 2.2, frame),
      face: towerWorld,
    },
    {
      spec: {
        id: 'standrews_plaque_kirk',
        title: 'Sanctuary & Grounds',
        subtitle: 'Historic Presbyterian Precinct',
        eraBadge: 'PRECINCT',
        body: [
          "The walled churchyard between Abdullah Haroon Road and Zaibunnisa Street once sheltered a thriving congregation from Saddar's Scottish regiments and merchant families.",
          'Inside, an open hammerbeam timber roof spans the veined marble nave, leading toward a carved timber reredos, octagonal pulpit, five-light sanctuary window, and 19-pipe organ.',
        ],
        facts: [
          { label: 'Nave Bays', value: '10 Arcade Bays' },
          { label: 'Pews', value: '32 Teak Benches' },
          { label: 'North Window', value: '5-Light Stained Glass' },
          { label: 'Compound', value: 'Saddar Precinct' },
        ],
      },
      pos: stAndrewsLocalToWorld(frame.uCenter, -frame.spanZ - 3.6, frame),
      face: northWorld,
    },
  ];
  const plaques = plaqueDefs.map(({ spec, pos, face }) => {
    const p = makePlaquePedestal(
      spec,
      pos.x,
      0.12,
      pos.z,
      face.x,
      face.z,
      materials.gizriSandstone,
      materials.agedBrass,
      materials.wroughtIron,
      geometries,
      castShadows,
    );
    group.add(p.group);
    return p;
  });

  // 5. Toggleable Victorian Compound Walkway Lamps + Master Switch Box
  const lampGlobeMat = new THREE.MeshStandardMaterial({
    name: 'standrews_compound_lamp_globe_mat',
    color: new THREE.Color('#fff2d4'),
    emissive: new THREE.Color('#ffb962'),
    emissiveIntensity: 0.25,
    roughness: 0.22,
    metalness: 0.05,
  });
  extraMaterials.push(lampGlobeMat);

  const lampPostGeo = track(new THREE.CylinderGeometry(0.055, 0.095, 3.45, 8));
  const lampBaseGeo = track(new THREE.CylinderGeometry(0.16, 0.22, 0.42, 8));
  const lampGlobeGeo = track(new THREE.SphereGeometry(0.22, 12, 10));
  const lampCapGeo = track(new THREE.ConeGeometry(0.28, 0.22, 8));

  const lampPositions: LocalPoint2D[] = [
    stAndrewsLocalToWorld(frame.porchCenterU - 2.9, 4.4, frame),
    stAndrewsLocalToWorld(frame.porchCenterU + 2.9, 4.4, frame),
    stAndrewsLocalToWorld(frame.uCenter + 3.2, 11.5, frame),
    stAndrewsLocalToWorld(frame.uCenter - 0.5, 16.5, frame),
    stAndrewsLocalToWorld(frame.uEastOuter + 5.0, -2.5, frame),
    stAndrewsLocalToWorld(frame.uEastOuter + 6.5, -14.0, frame),
  ];
  const lampLights: THREE.PointLight[] = [];
  const lightAnchors: Array<{ x: number; y: number; z: number }> = [];

  lampPositions.forEach((lp, idx) => {
    const lGrp = new THREE.Group();
    lGrp.name = `standrews_walkway_lamp_${idx}`;
    lGrp.position.set(lp.x, 0.12, lp.z);
    const b = new THREE.Mesh(lampBaseGeo, materials.wroughtIron);
    b.position.y = 0.21;
    const p = new THREE.Mesh(lampPostGeo, materials.wroughtIron);
    p.position.y = 1.95;
    p.castShadow = castShadows;
    const g = new THREE.Mesh(lampGlobeGeo, lampGlobeMat);
    g.position.y = 3.72;
    const c = new THREE.Mesh(lampCapGeo, materials.wroughtIron);
    c.position.y = 3.98;
    lGrp.add(b, p, g, c);
    if (idx < 3) {
      const pt = new THREE.PointLight(0xffbe70, 0, 18, 2);
      pt.position.set(0, 3.65, 0);
      pt.castShadow = false;
      lGrp.add(pt);
      lampLights.push(pt);
    }
    group.add(lGrp);
    lightAnchors.push({ x: lp.x, y: 3.72, z: lp.z });
  });

  const swPos = stAndrewsLocalToWorld(frame.porchCenterU + 3.8, 3.2, frame);
  const switchGroup = new THREE.Group();
  switchGroup.name = 'standrews_garden_lamp_switch';
  switchGroup.position.set(swPos.x, 0.12, swPos.z);
  switchGroup.rotation.y = frame.yawRadians;
  switchGroup.add(
    (() => {
      const m = new THREE.Mesh(track(createBoxGeometryWorldUV(0.14, 1.35, 0.14, 0.4)), materials.wroughtIron);
      m.position.y = 0.675;
      return m;
    })(),
    (() => {
      const m = new THREE.Mesh(track(createBoxGeometryWorldUV(0.28, 0.34, 0.18, 0.45)), materials.wroughtIron);
      m.position.set(0, 1.32, 0.02);
      return m;
    })(),
  );
  const leverPivot = new THREE.Group();
  leverPivot.position.set(0, 1.32, 0.12);
  const leverBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.18, 0.04)), materials.agedBrass);
  leverBar.position.y = 0.06;
  leverPivot.add(leverBar);
  switchGroup.add(leverPivot);
  group.add(switchGroup);

  let lampsOn = true;
  let lastNight = 0;
  const syncLamps = () => {
    leverPivot.rotation.x = lampsOn ? -0.45 : 0.45;
    const eff = lampsOn ? 0.25 + lastNight * 2.1 : 0.03;
    lampGlobeMat.emissiveIntensity = eff;
    const ptIntensity = lampsOn ? lastNight * 14.0 + 0.6 : 0;
    for (const l of lampLights) l.intensity = ptIntensity;
  };
  syncLamps();

  const lampSwitch: StAndrewsLampClusterRig = {
    id: 'standrews_garden_lamps',
    label: 'Churchyard Walkway Lamps',
    switchGroup,
    leverPivot,
    worldAnchor: { x: swPos.x, y: 1.45, z: swPos.z },
    isOn: () => lampsOn,
    setOn: (on: boolean) => {
      lampsOn = on;
      syncLamps();
    },
    updateNight: (nightFactor: number) => {
      lastNight = Math.max(0, Math.min(1, nightFactor));
      syncLamps();
    },
  };

  return {
    group,
    lightAnchors,
    rig: {
      gates: gateRigs,
      benches,
      plaques,
      lampSwitch,
      update: (nightFactor: number) => {
        lampSwitch.updateNight(nightFactor);
      },
    },
  };
}

/**
 * Builds interactive interior props inside St. Andrew's Scottish Kirk (`kirkFrame` local coordinates):
 * - 6 Victorian pendant arcade chandeliers + 2 sanctuary sconces + vestibule switch box
 * - 2 sanctuary brass candle stands (6 flickering flames + warm light)
 * - 4 sittable nave pews + 2 communion rail kneelers
 * - Playable 19-pipe sanctuary organ console adapter
 * - Pulpit plaque & interactive East Tower bell stair / belfry overlook trigger + pendulum swing
 */
export function buildStAndrewsInteriorProps(params: {
  kirkFrame: THREE.Group;
  frame: StAndrewsKirkFrame;
  materials: StAndrewsMaterialBundle;
  castShadows: boolean;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  entranceDoorLeaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
  towerDoorLeaves: Array<{
    pivot: THREE.Group;
    closedAngleRad: number;
    openAngleRad: number;
  }>;
  bellPivot: THREE.Group;
}): StAndrewsInteriorInteractiveRig {
  const { kirkFrame, frame, materials, castShadows, geometries, extraMaterials, entranceDoorLeaves, towerDoorLeaves, bellPivot } = params;
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const toWorld = (u: number, y: number, v: number) => {
    const p = stAndrewsLocalToWorld(u, v, frame);
    return { x: p.x, y, z: p.z };
  };

  const propGrp = new THREE.Group();
  propGrp.name = 'saint_andrews_interior_interactive';
  kirkFrame.add(propGrp);

  // 1. Interior Pendant Chandeliers + Sanctuary Sconces + Toggle Switch
  const chanGlobeMat = new THREE.MeshStandardMaterial({
    name: 'standrews_interior_chandelier_mat',
    color: new THREE.Color('#fff1d4'),
    emissive: new THREE.Color('#ffbd63'),
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.05,
  });
  extraMaterials.push(chanGlobeMat);

  const chainGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 3.8, 6));
  const hoopGeo = track(new THREE.TorusGeometry(0.62, 0.032, 8, 18));
  const globeGeo = track(new THREE.SphereGeometry(0.11, 10, 8));
  const chanLights: THREE.PointLight[] = [];

  for (const sSign of [-1, 1] as const) {
    for (const cz of [-10.5, -19.5, -28.0] as const) {
      const cx = frame.uCenter + sSign * 3.25;
      const cGrp = new THREE.Group();
      cGrp.name = `standrews_chandelier_${sSign < 0 ? 'w' : 'e'}_${Math.abs(Math.round(cz))}`;
      cGrp.position.set(cx, 6.2, cz);

      const chain = new THREE.Mesh(chainGeo, materials.leadCameMetal);
      chain.position.y = 2.6;
      const hoop = new THREE.Mesh(hoopGeo, materials.interiorBrassTrim);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = 0.7;
      cGrp.add(chain, hoop);

      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const bulb = new THREE.Mesh(globeGeo, chanGlobeMat);
        bulb.position.set(Math.cos(a) * 0.62, 0.84, Math.sin(a) * 0.62);
        cGrp.add(bulb);
      }

      if (cz === -19.5) {
        const pt = new THREE.PointLight(0xffcb80, 12.0, 22, 2);
        pt.position.set(0, 0.65, 0);
        pt.castShadow = false;
        cGrp.add(pt);
        chanLights.push(pt);
      }
      propGrp.add(cGrp);
    }
  }

  // Vestibule brass toggle switch box on inner face of south wall near main entrance
  const swU = frame.entranceCenterU + 1.55;
  const swV = -frame.aisleT - 0.14;
  const swGroup = new THREE.Group();
  swGroup.name = 'standrews_int_light_switch';
  swGroup.position.set(swU, 1.52, swV);
  swGroup.add(new THREE.Mesh(track(createBoxGeometryWorldUV(0.24, 0.30, 0.08, 0.5)), materials.leadCameMetal));
  const swLever = new THREE.Group();
  swLever.position.set(0, 0, -0.06);
  const swHandle = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.14, 0.045)), materials.interiorBrassTrim);
  swHandle.position.y = 0.04;
  swLever.add(swHandle);
  swGroup.add(swLever);
  propGrp.add(swGroup);

  let lightsOn = true;
  let lastNight = 0;
  const syncInteriorLights = () => {
    swLever.rotation.x = lightsOn ? -0.45 : 0.45;
    chanGlobeMat.emissiveIntensity = lightsOn ? 0.72 + lastNight * 1.45 : 0.04;
    const intensity = lightsOn ? 9.5 + lastNight * 14.0 : 0;
    for (const pt of chanLights) pt.intensity = intensity;
  };
  syncInteriorLights();

  const lightSwitch: StAndrewsLampClusterRig = {
    id: 'standrews_int_lights',
    label: 'Nave Pendant Chandeliers',
    switchGroup: swGroup,
    leverPivot: swLever,
    worldAnchor: toWorld(swU, 1.52, swV),
    isOn: () => lightsOn,
    setOn: (on: boolean) => {
      lightsOn = on;
      syncInteriorLights();
    },
    updateNight: (nightFactor: number) => {
      lastNight = Math.max(0, Math.min(1, nightFactor));
      syncInteriorLights();
    },
  };

  // 2. Sanctuary Altar Candle Stands (2 stands × 3 animated flickering candles)
  const flameMat = new THREE.MeshStandardMaterial({
    name: 'standrews_sanctuary_flame_mat',
    color: new THREE.Color('#fff4cf'),
    emissive: new THREE.Color('#ffaa38'),
    emissiveIntensity: 2.2,
    roughness: 0.3,
    metalness: 0.0,
  });
  extraMaterials.push(flameMat);

  const candleGroup = new THREE.Group();
  candleGroup.name = 'standrews_sanctuary_candles';
  propGrp.add(candleGroup);
  const flames: THREE.Mesh[] = [];
  const standStemGeo = track(new THREE.CylinderGeometry(0.035, 0.06, 1.18, 8));
  const standBaseGeo = track(new THREE.CylinderGeometry(0.22, 0.28, 0.14, 8));
  const waxGeo = track(new THREE.CylinderGeometry(0.032, 0.034, 0.28, 8));
  const flameGeo = track(new THREE.ConeGeometry(0.035, 0.12, 8));

  for (const sSign of [-1, 1] as const) {
    const sx = frame.uCenter + sSign * 1.65;
    const sz = -34.72;
    const stand = new THREE.Group();
    stand.position.set(sx, frame.sanctTopY, sz);
    const b = new THREE.Mesh(standBaseGeo, materials.interiorBrassTrim);
    b.position.y = 0.07;
    const st = new THREE.Mesh(standStemGeo, materials.interiorBrassTrim);
    st.position.y = 0.68;
    stand.add(b, st);
    for (const cx of [-0.14, 0, 0.14] as const) {
      const w = new THREE.Mesh(waxGeo, materials.interiorAltarLinen);
      w.position.set(cx, 1.38 + (cx === 0 ? 0.06 : 0), 0);
      const fl = new THREE.Mesh(flameGeo, flameMat);
      fl.position.set(cx, 1.56 + (cx === 0 ? 0.06 : 0), 0);
      stand.add(w, fl);
      flames.push(fl);
    }
    candleGroup.add(stand);
  }
  const candleLight = new THREE.PointLight(0xffb45a, 7.5, 11, 2);
  candleLight.position.set(frame.uCenter, frame.sanctTopY + 1.8, -34.55);
  candleLight.castShadow = false;
  candleGroup.add(candleLight);

  let candlesLit = true;
  const sanctuaryCandles: StAndrewsCandleClusterRig = {
    id: 'standrews_int_candles',
    label: 'Sanctuary Altar Candles',
    group: candleGroup,
    worldAnchor: toWorld(frame.uCenter + 1.65, frame.sanctTopY + 1.25, -34.3),
    isLit: () => candlesLit,
    setLit: (lit: boolean) => {
      candlesLit = lit;
      for (const fl of flames) fl.visible = lit;
      candleLight.intensity = lit ? 7.5 : 0;
    },
    update: (elapsed: number, nightFactor: number) => {
      if (!candlesLit) {
        candleLight.intensity = 0;
        return;
      }
      const flicker = 0.9 + Math.sin(elapsed * 7.3) * 0.06 + Math.cos(elapsed * 13.1) * 0.04;
      candleLight.intensity = (6.5 + nightFactor * 7.0) * flicker;
      flames.forEach((fl, idx) => {
        fl.scale.set(1, 0.92 + Math.sin(elapsed * 9.2 + idx * 1.4) * 0.14, 1);
      });
    },
  };

  // 3. Sittable Pew Viewpoints (4) + Communion Rail Kneeler Viewpoints (2)
  const makeSeatRig = (
    id: string,
    label: string,
    uSeat: number,
    ySeat: number,
    vSeat: number,
    uStand: number,
    vStand: number,
    uLook: number,
    yLook: number,
    vLook: number,
  ): EmpressBenchRig => {
    const marker = new THREE.Group();
    marker.name = `${id}_anchor`;
    marker.position.set(uSeat, ySeat, vSeat);
    propGrp.add(marker);
    return {
      id,
      label,
      group: marker,
      worldAnchor: toWorld(uSeat, ySeat, vSeat),
      seatWorldPos: toWorld(uSeat, ySeat + 0.68, vSeat),
      lookAtWorldPos: toWorld(uLook, yLook, vLook),
      standReturnWorldPos: toWorld(uStand, frame.interiorFloorY, vStand),
    };
  };

  const pews: EmpressBenchRig[] = [
    makeSeatRig('standrews_int_pew_rear_w', 'West Nave Pew (Rear)', frame.uCenter - 1.35, frame.interiorFloorY + 0.45, -10.4, frame.uCenter, -10.4, frame.uCenter, 4.6, -34.5),
    makeSeatRig('standrews_int_pew_rear_e', 'East Nave Pew (Rear)', frame.uCenter + 1.35, frame.interiorFloorY + 0.45, -10.4, frame.uCenter, -10.4, frame.uCenter, 4.6, -34.5),
    makeSeatRig('standrews_int_pew_front_w', 'West Nave Pew (Front)', frame.uCenter - 1.35, frame.interiorFloorY + 0.45, -24.5, frame.uCenter, -24.5, frame.uCenter, 4.4, -34.5),
    makeSeatRig('standrews_int_pew_front_e', 'East Nave Pew (Front)', frame.uCenter + 1.35, frame.interiorFloorY + 0.45, -24.5, frame.uCenter, -24.5, frame.uCenter, 4.4, -34.5),
  ];

  const railZ = frame.sanctStartZ - frame.sanctStep1Depth * 0.5 - 0.16;
  const kneelers: EmpressBenchRig[] = [
    makeSeatRig('standrews_int_kneeler_w', 'West Communion Kneeler', frame.uCenter - 1.85, frame.sanctStep1TopY, railZ + 0.58, frame.uCenter - 1.85, railZ + 1.55, frame.uCenter, 3.6, -35.8),
    makeSeatRig('standrews_int_kneeler_e', 'East Communion Kneeler', frame.uCenter + 1.85, frame.sanctStep1TopY, railZ + 0.58, frame.uCenter + 1.85, railZ + 1.55, frame.uCenter, 3.6, -35.8),
  ];

  // 4. Playable Sanctuary Pipe Organ Console Adapter
  const organAnchorGrp = new THREE.Group();
  organAnchorGrp.name = 'standrews_int_organ_trigger';
  organAnchorGrp.position.set(frame.uCenter - 3.35, frame.sanctTopY + 1.2, -34.85);
  propGrp.add(organAnchorGrp);

  const organLampMat = new THREE.MeshStandardMaterial({
    name: 'standrews_organ_console_lamp',
    color: new THREE.Color('#ffeed0'),
    emissive: new THREE.Color('#ffba5c'),
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.1,
  });
  extraMaterials.push(organLampMat);
  const organLamp = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.08, 0.08)), organLampMat);
  organLamp.position.set(0, 0.25, 0.58);
  organAnchorGrp.add(organLamp);

  const organLight = new THREE.PointLight(0xffcb82, 2.2, 8, 2);
  organLight.position.set(0, 0.35, 0.72);
  organLight.castShadow = false;
  organAnchorGrp.add(organLight);

  const pipeBrassMat = new THREE.MeshStandardMaterial({
    name: 'standrews_organ_pipe_brass',
    color: new THREE.Color('#c8a258'),
    emissive: new THREE.Color('#8c6122'),
    emissiveIntensity: 0.05,
    roughness: 0.32,
    metalness: 0.72,
  });
  extraMaterials.push(pipeBrassMat);

  let voiceActivity = 0;
  const pipeOrgan: StPatricksPipeOrganRig = {
    id: 'standrews_int_pipe_organ',
    label: "St. Andrew's Sanctuary Pipe Organ",
    organGroup: organAnchorGrp,
    consoleGroup: organAnchorGrp,
    pipeMeshes: [],
    louverMeshes: [],
    deskLight: organLight,
    deskLampMat: organLampMat,
    pipeBrassMat,
    worldAnchor: toWorld(frame.uCenter - 3.35, frame.sanctTopY + 1.2, -34.3),
    setVoiceActivity: (level: number) => {
      voiceActivity = Math.max(0, Math.min(1, level));
      organLampMat.emissiveIntensity = 0.45 + voiceActivity * 1.9;
      pipeBrassMat.emissiveIntensity = 0.05 + voiceActivity * 0.45;
      organLight.intensity = 2.2 + voiceActivity * 6.5;
    },
    getVoiceActivity: () => voiceActivity,
    update: (nightFactor: number, _elapsedSeconds: number) => {
      const base = 0.45 + nightFactor * 0.8 + voiceActivity * 1.8;
      organLampMat.emissiveIntensity = base;
    },
  };

  // 5. Octagonal Pulpit Brass Plaque / Heritage Reflection
  const pulpitAnchorGrp = new THREE.Group();
  pulpitAnchorGrp.name = 'standrews_int_pulpit_anchor';
  pulpitAnchorGrp.position.set(frame.uCenter + 3.45, frame.sanctTopY + 1.4, -32.25);
  propGrp.add(pulpitAnchorGrp);
  const pulpitPlaque: EmpressPlaqueRig = {
    id: 'standrews_int_pulpit_plaque',
    title: 'The Carved Timber Pulpit',
    subtitle: 'East Sanctuary Flank · 1868 Scottish Kirk',
    eraBadge: 'INTERIOR',
    body: [
      'Positioned prominently beside the sanctuary rail, the octagonal dark teak pulpit reflects the Presbyterian emphasis on preaching and scripture reading.',
      'Across the sanctuary stands the 19-pipe tin and timber organ beneath the five-light geometric stained-glass north window.',
    ],
    facts: [
      { label: 'Form', value: 'Octagonal Drum' },
      { label: 'Timber', value: 'Carved Burma Teak' },
      { label: 'Desk', value: 'Solid Aged Brass' },
      { label: 'Opposite', value: '19-Pipe Organ' },
    ],
    group: pulpitAnchorGrp,
    worldAnchor: toWorld(frame.uCenter + 3.45, frame.sanctTopY + 1.3, -32.05),
  };

  // 6. East Tower Belfry Doorway Sign Pedestal, Free-Roam Timber Deck Landing, Bell Rope & Hatch Trigger
  const st = ST_ANDREWS_TOWER_STAIR_SPEC;
  const doorV = st.centerV + st.doorOffsetV;
  const signU = frame.uEastOuter + 2.15;
  const signV = doorV + 1.25;
  const belfryTriggerGrp = new THREE.Group();
  belfryTriggerGrp.name = 'standrews_bell_stair_trigger';
  belfryTriggerGrp.position.set(signU, 0, signV);
  // Sleek sandstone pedestal + angled brass plaque beside the East stone entry steps (never blocking the doorway!)
  const signPost = new THREE.Mesh(track(createBoxGeometryWorldUV(0.22, 1.05, 0.22, 0.35)), materials.plinthStone);
  signPost.position.y = 0.525;
  const signBack = new THREE.Mesh(track(createBoxGeometryWorldUV(0.46, 0.05, 0.34, 0.45)), materials.leadCameMetal);
  signBack.position.set(0, 1.08, 0.02);
  signBack.rotation.x = 0.52;
  const signPlate = new THREE.Mesh(track(createBoxGeometryWorldUV(0.40, 0.025, 0.28, 0.5)), materials.interiorBrassTrim);
  signPlate.position.set(0, 1.11, 0.036);
  signPlate.rotation.x = 0.52;
  belfryTriggerGrp.add(signPost, signBack, signPlate);
  propGrp.add(belfryTriggerGrp);

  // Hanging bell-pull rope inside the Belfry Chamber beneath the 1868 bronze bell
  const bellInteractGrp = new THREE.Group();
  bellInteractGrp.name = 'standrews_bell_ring_anchor';
  bellInteractGrp.position.set(st.centerU, st.belfryDeckY, st.centerV);
  const bellRope = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 2.25, 6)), materials.interiorAltarLinen);
  bellRope.position.set(0.55, 1.55, 0.38);
  const ropeGrip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.042, 0.28, 8)), materials.interiorBrassTrim);
  ropeGrip.position.set(0.55, 0.92, 0.38);
  bellInteractGrp.add(bellRope, ropeGrip);
  propGrp.add(bellInteractGrp);

  // Brass hatch descend marker on the East deck rim of the Belfry Chamber
  const belfryDownGrp = new THREE.Group();
  belfryDownGrp.name = 'standrews_bell_stair_down_trigger';
  belfryDownGrp.position.set(st.centerU + 1.18, st.belfryDeckY + 0.03, st.centerV - 0.72);
  const hatchPlate = new THREE.Mesh(track(createBoxGeometryWorldUV(0.38, 0.04, 0.38, 0.5)), materials.interiorBrassTrim);
  const hatchPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.04, 0.88, 6)), materials.leadCameMetal);
  hatchPost.position.set(0.14, 0.44, -0.14);
  const hatchTop = new THREE.Mesh(track(createBoxGeometryWorldUV(0.22, 0.14, 0.04, 0.5)), materials.interiorBrassTrim);
  hatchTop.position.set(0.14, 0.90, -0.14);
  belfryDownGrp.add(hatchPlate, hatchPost, hatchTop);
  propGrp.add(belfryDownGrp);

  let swingAngle = 0;
  let swingVelocity = 0;
  const belfryStair: StAndrewsBelfryBellRig = {
    id: 'standrews_bell_stair_up',
    label: '1868 Tower Belfry & Spiral Stair',
    triggerGroup: belfryTriggerGrp,
    worldAnchor: toWorld(signU, 1.15, signV),
    overlookWorldPos: toWorld(st.centerU + 0.95, st.belfryDeckY, st.centerV),
    overlookLookAtWorldPos: toWorld(st.centerU - 0.8, 21.8, st.centerV),
    groundReturnWorldPos: toWorld(frame.uEastOuter + 2.6, 0, doorV),
    triggerStrike: () => {
      swingVelocity = 3.2;
    },
    getSwingAngle: () => swingAngle,
    update: (dt: number) => {
      const safeDt = Math.min(0.05, Math.max(0, dt));
      if (Math.abs(swingAngle) > 0.0005 || Math.abs(swingVelocity) > 0.0005) {
        const accel = -14.5 * swingAngle - 1.35 * swingVelocity;
        swingVelocity += accel * safeDt;
        swingAngle += swingVelocity * safeDt;
        bellPivot.rotation.z = swingAngle;
      } else {
        swingAngle = 0;
        swingVelocity = 0;
        bellPivot.rotation.z = 0;
      }
    },
  };

  return {
    mainPortal: {
      id: 'standrews_portal_main',
      label: 'Octagonal Porch Entrance Doors',
      colliderId: 'col_standrews_portal_main',
      defaultOpen: true,
      worldAnchor: toWorld(frame.entranceCenterU, 1.55, -0.25),
      leaves: entranceDoorLeaves,
    },
    towerDoor: {
      id: 'standrews_tower_door',
      label: 'Bell Tower Spiral Stair Door',
      colliderId: 'col_standrews_tower_door',
      defaultOpen: true,
      worldAnchor: toWorld(frame.uEastOuter - 0.12, 1.85, doorV),
      leaves: towerDoorLeaves,
    },
    lightSwitch,
    sanctuaryCandles,
    pews,
    kneelers,
    pipeOrgan,
    pulpitPlaque,
    belfryStair,
    bellInteract: {
      id: 'standrews_bell_ring',
      label: '1868 Bronze Belfry Bell',
      group: bellInteractGrp,
      worldAnchor: toWorld(st.centerU + 0.55, st.belfryDeckY + 1.0, st.centerV + 0.38),
    },
    belfryDownTrigger: {
      id: 'standrews_bell_stair_down',
      label: 'Belfry Stair Hatch',
      group: belfryDownGrp,
      worldAnchor: toWorld(st.centerU + 1.18, st.belfryDeckY + 0.85, st.centerV - 0.72),
    },
    update: (nightFactor: number, elapsedSeconds: number, dt: number) => {
      lightSwitch.updateNight(nightFactor);
      sanctuaryCandles.update(elapsedSeconds, nightFactor);
      pipeOrgan.update(nightFactor, elapsedSeconds);
      belfryStair.update(dt);
    },
  };
}
