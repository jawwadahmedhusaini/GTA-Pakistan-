import * as THREE from 'three';
import type { HeritageMaterials } from './HeritageMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';
import {
  createBenchComfortAssets,
  type EmpressBenchRig,
  type EmpressPlaqueFact,
  type EmpressPlaqueRig,
} from './EmpressMarketCourtyardBuilder';

export interface StPatricksCandleRig {
  id: string;
  label: string;
  group: THREE.Group;
  flameMesh: THREE.Mesh;
  worldAnchor: { x: number; y: number; z: number };
  defaultLit: boolean;
  setLit: (lit: boolean) => void;
  isLit: () => boolean;
}

export interface StPatricksCandleRackRig {
  rackGroup: THREE.Group;
  candles: StPatricksCandleRig[];
  pointLight: THREE.PointLight;
  update: (elapsedSeconds: number, nightFactor: number) => void;
  getLitCount: () => number;
}

export function createBrassPlaqueFaceMaterial(
  eraBadge: string,
  title: string,
  subtitle: string,
): THREE.MeshStandardMaterial {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#251e16';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#d4ad5b';
      ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

      ctx.strokeStyle = 'rgba(212, 173, 91, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

      ctx.fillStyle = '#e5be67';
      ctx.textAlign = 'center';
      ctx.font = 'bold 20px Georgia, serif';
      ctx.fillText(eraBadge.toUpperCase(), canvas.width / 2, 74);

      ctx.fillStyle = '#f8e9c6';
      ctx.font = 'bold 30px Georgia, serif';
      const words = title.split(' ');
      const lines: string[] = [];
      let current = '';
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (test.length > 22 && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);
      let y = lines.length > 1 ? 132 : 154;
      for (const line of lines.slice(0, 2)) {
        ctx.fillText(line, canvas.width / 2, y);
        y += 38;
      }
      ctx.fillStyle = '#d4ad5b';
      ctx.font = 'italic 20px Georgia, serif';
      ctx.fillText(subtitle, canvas.width / 2, 246);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.62,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: '#6e562d',
    roughness: 0.45,
    metalness: 0.65,
  });
}

export function buildGrottoCandleRack(params: {
  idPrefix: string;
  labelPrefix: string;
  localX: number;
  localY: number;
  localZ: number;
  defaultLitPattern?: boolean[];
  heritageMats: HeritageMaterials;
  toWorld: (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };
}): {
  rig: StPatricksCandleRackRig;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const {
    idPrefix,
    labelPrefix,
    localX,
    localY,
    localZ,
    heritageMats,
    toWorld,
  } = params;

  const rackGroup = new THREE.Group();
  rackGroup.name = `${idPrefix}_rack`;
  rackGroup.position.set(localX, localY, localZ);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Tiered wrought-iron & aged-brass devotional candle stand (2 shelves × 4 candles = 8 candles)
  const legGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.96, 0.055));
  const braceGeo = trackGeo(new THREE.BoxGeometry(1.76, 0.04, 0.04));
  const trayGeo = trackGeo(createBoxGeometryWorldUV(1.86, 0.05, 0.34, 0.4));
  const waxGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.04, 0.22, 8));
  const wickGeo = trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.035, 5));
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.024, 0.095, 7));

  const waxMat = new THREE.MeshStandardMaterial({ color: '#f3ebd8', roughness: 0.68, metalness: 0.02 });
  const wickMat = new THREE.MeshStandardMaterial({ color: '#2b241d', roughness: 0.9 });
  const flameMat = new THREE.MeshStandardMaterial({
    color: '#ffd67a',
    emissive: new THREE.Color('#ff9d2e'),
    emissiveIntensity: 2.2,
    roughness: 0.25,
    metalness: 0.0,
  });
  materials.push(waxMat, wickMat, flameMat);

  for (const sx of [-0.84, 0.84]) {
    for (const sz of [-0.14, 0.14]) {
      const leg = new THREE.Mesh(legGeo, heritageMats.wroughtIron);
      leg.position.set(sx, 0.48, sz);
      rackGroup.add(leg);
    }
  }
  const lowBrace = new THREE.Mesh(braceGeo, heritageMats.wroughtIron);
  lowBrace.position.set(0, 0.22, 0);
  const frontTray = new THREE.Mesh(trayGeo, heritageMats.agedBrass);
  frontTray.position.set(0, 0.78, 0.18);
  const backTray = new THREE.Mesh(trayGeo, heritageMats.agedBrass);
  backTray.position.set(0, 0.98, -0.14);
  rackGroup.add(lowBrace, frontTray, backTray);

  const pointLight = new THREE.PointLight(0xffb454, 4.5, 9.5, 1.8);
  pointLight.position.set(0, 1.38, 0.08);
  rackGroup.add(pointLight);

  const pattern = params.defaultLitPattern ?? [true, true, false, true, false, true, true, false];
  const candles: StPatricksCandleRig[] = [];
  const litFlags: boolean[] = [];

  for (let row = 0; row < 2; row++) {
    const ty = row === 0 ? 0.805 : 1.005;
    const tz = row === 0 ? 0.18 : -0.14;
    for (let col = 0; col < 4; col++) {
      const idx = row * 4 + col;
      const cx = -0.63 + col * 0.42;
      const cGroup = new THREE.Group();
      cGroup.name = `${idPrefix}_candle_${idx}`;
      cGroup.position.set(cx, ty, tz);

      const wax = new THREE.Mesh(waxGeo, waxMat);
      const heightVar = 0.86 + ((idx * 37) % 10) * 0.032;
      wax.scale.y = heightVar;
      wax.position.y = 0.11 * heightVar;

      const wick = new THREE.Mesh(wickGeo, wickMat);
      wick.position.y = 0.22 * heightVar + 0.015;

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.y = 0.22 * heightVar + 0.068;
      const defaultLit = Boolean(pattern[idx]);
      flame.visible = defaultLit;

      cGroup.add(wax, wick, flame);
      rackGroup.add(cGroup);

      litFlags[idx] = defaultLit;
      const setLit = (lit: boolean) => {
        litFlags[idx] = lit;
        flame.visible = lit;
        syncLight(0, lastNightFactor);
      };

      candles.push({
        id: `${idPrefix}_candle_${idx}`,
        label: `${labelPrefix} Candle ${idx + 1}`,
        group: cGroup,
        flameMesh: flame,
        worldAnchor: toWorld(localX + cx, localY + ty + 0.22, localZ + tz),
        defaultLit,
        setLit,
        isLit: () => litFlags[idx],
      });
    }
  }

  let lastNightFactor = 0.2;
  const syncLight = (elapsed: number, nightFactor: number) => {
    let litCount = 0;
    for (let i = 0; i < candles.length; i++) {
      if (litFlags[i]) {
        litCount += 1;
        const f = candles[i].flameMesh;
        const flicker = 0.92 + 0.14 * Math.sin(elapsed * 8.5 + i * 2.13) + 0.07 * Math.cos(elapsed * 15.2 + i * 1.1);
        f.scale.set(0.95 + (flicker - 1) * 0.35, flicker, 0.95 + (flicker - 1) * 0.35);
      }
    }
    const baseNightBoost = 0.45 + nightFactor * 1.55;
    pointLight.intensity = litCount === 0 ? 0 : (litCount / candles.length) * 5.2 * baseNightBoost;
    pointLight.visible = litCount > 0;
    flameMat.emissiveIntensity = 1.9 + nightFactor * 1.3;
  };

  syncLight(0, lastNightFactor);

  return {
    rig: {
      rackGroup,
      candles,
      pointLight,
      update: (elapsedSeconds: number, nightFactor: number) => {
        lastNightFactor = Math.max(0, Math.min(1, nightFactor));
        syncLight(elapsedSeconds, lastNightFactor);
      },
      getLitCount: () => litFlags.filter(Boolean).length,
    },
    geometries,
    materials,
  };
}

export function buildNwGardenBenchesAndPlaques(params: {
  heritageMats: HeritageMaterials;
  toWorld: (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };
}): {
  group: THREE.Group;
  benches: EmpressBenchRig[];
  plaques: EmpressPlaqueRig[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const { heritageMats, toWorld } = params;
  const group = new THREE.Group();
  group.name = 'st_patricks_nw_garden_props';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // 3 Sittable Carved Sandstone & Teak Garden Benches (2 facing Lourdes Grotto, 1 facing Calvary Cross)
  const seatGeo = trackGeo(createBoxGeometryWorldUV(2.2, 0.1, 0.62, 0.4));
  const legGeo = trackGeo(createBoxGeometryWorldUV(0.2, 0.44, 0.56, 0.32));
  const comfort = createBenchComfortAssets();
  geometries.push(...comfort.geometries);

  const benchSpecs = [
    {
      id: 'stpat_garden_bench_0',
      label: 'Lourdes Grotto West Bench',
      lx: 2.3,
      lz: 3.1,
      rotY: Math.PI + 0.32,
      lookX: 4.5,
      lookY: 2.1,
      lookZ: -2.2,
      returnX: 1.5,
      returnZ: 4.6,
    },
    {
      id: 'stpat_garden_bench_1',
      label: 'Lourdes Grotto East Bench',
      lx: 6.7,
      lz: 3.1,
      rotY: Math.PI - 0.32,
      lookX: 4.5,
      lookY: 2.1,
      lookZ: -2.2,
      returnX: 7.5,
      returnZ: 4.6,
    },
    {
      id: 'stpat_garden_bench_2',
      label: 'Calvary Cross Garden Bench',
      lx: -7.5,
      lz: 4.9,
      rotY: Math.PI,
      lookX: -7.5,
      lookY: 2.8,
      lookZ: 0.5,
      returnX: -7.5,
      returnZ: 6.3,
    },
  ];

  const benches: EmpressBenchRig[] = benchSpecs.map((spec) => {
    const bGroup = new THREE.Group();
    bGroup.name = spec.id;
    bGroup.position.set(spec.lx, 0.12, spec.lz);
    bGroup.rotation.y = spec.rotY;

    const legL = new THREE.Mesh(legGeo, heritageMats.cathedralGoldenSandstone);
    legL.position.set(-0.82, 0.22, 0);
    const legR = new THREE.Mesh(legGeo, heritageMats.cathedralGoldenSandstone);
    legR.position.set(0.82, 0.22, 0);
    const seat = new THREE.Mesh(seatGeo, heritageMats.cathedralDarkTeak);
    seat.position.set(0, 0.46, 0);

    const backPostL = new THREE.Mesh(comfort.backPostGeo, heritageMats.wroughtIron);
    backPostL.position.set(-0.84, 0.74, 0.26);
    const backPostR = new THREE.Mesh(comfort.backPostGeo, heritageMats.wroughtIron);
    backPostR.position.set(0.84, 0.74, 0.26);
    const backBot = new THREE.Mesh(comfort.backSlatGeo, heritageMats.cathedralDarkTeak);
    backBot.position.set(0, 0.72, 0.24);
    backBot.scale.x = 0.9;
    const backTop = new THREE.Mesh(comfort.backSlatGeo, heritageMats.cathedralDarkTeak);
    backTop.position.set(0, 0.92, 0.24);
    backTop.scale.x = 0.9;

    const armPostL = new THREE.Mesh(comfort.armPostGeo, heritageMats.wroughtIron);
    armPostL.position.set(-1.02, 0.6, -0.2);
    const armPostR = new THREE.Mesh(comfort.armPostGeo, heritageMats.wroughtIron);
    armPostR.position.set(1.02, 0.6, -0.2);
    const armRailL = new THREE.Mesh(comfort.armRailGeo, heritageMats.wroughtIron);
    armRailL.position.set(-1.02, 0.72, 0.02);
    const armRailR = new THREE.Mesh(comfort.armRailGeo, heritageMats.wroughtIron);
    armRailR.position.set(1.02, 0.72, 0.02);

    bGroup.add(
      legL,
      legR,
      seat,
      backPostL,
      backPostR,
      backBot,
      backTop,
      armPostL,
      armPostR,
      armRailL,
      armRailR,
    );
    group.add(bGroup);

    return {
      id: spec.id,
      label: spec.label,
      group: bGroup,
      worldAnchor: toWorld(spec.lx, 0.95, spec.lz),
      seatWorldPos: toWorld(spec.lx, 1.38, spec.lz),
      lookAtWorldPos: toWorld(spec.lookX, spec.lookY, spec.lookZ),
      standReturnWorldPos: toWorld(spec.returnX, 0.2, spec.returnZ),
    };
  });

  // 2 Sloped Sandstone & Engraved Brass Heritage Plaques (Lourdes Grotto & Calvary Cross)
  const plinthGeo = trackGeo(createBoxGeometryWorldUV(0.84, 0.14, 0.54, 0.32));
  const colGeo = trackGeo(createBoxGeometryWorldUV(0.3, 0.9, 0.26, 0.32));
  const frameGeo = trackGeo(createBoxGeometryWorldUV(0.88, 0.075, 0.58, 0.35));
  const faceGeo = trackGeo(new THREE.PlaneGeometry(0.78, 0.48));

  const plaqueSpecs: Array<{
    id: string;
    eraBadge: string;
    title: string;
    subtitle: string;
    body: string[];
    facts: EmpressPlaqueFact[];
    lx: number;
    lz: number;
    rotY: number;
  }> = [
    {
      id: 'stpat_plaque_grotto',
      eraBadge: 'Garden Shrine',
      title: 'Our Lady of Lourdes Grotto',
      subtitle: 'Quiet Sanctuary of Devotion & Candles',
      body: [
        'Tucked behind the wrought-iron railing of St. Patrick’s north-west garden, this arched stone grotto echoes the historic grotto shrine of Lourdes and offers worshippers a peaceful corner for prayer away from Saddar’s busy avenues.',
        'Approach the brass votive rack inside the grotto plinth to light or extinguish individual wax candles that gently illuminate the alcove at dusk and night.',
      ],
      facts: [
        { label: 'Location', value: 'NW Compound Garden' },
        { label: 'Shrine', value: 'Arched Stone Alcove' },
        { label: 'Devotion', value: '8 Votive Wax Candles' },
        { label: 'Seating', value: 'Twin Teak Garden Benches' },
      ],
      lx: 0.95,
      lz: 0.95,
      rotY: 0,
    },
    {
      id: 'stpat_plaque_calvary',
      eraBadge: 'Sacred Landmark',
      title: 'Calvary Cross Monument',
      subtitle: 'Freestanding Marble Garden Cross',
      body: [
        'Set along the western walk of the north-west garden facing Mubarak Shaheed Road, the freestanding white marble Calvary Cross anchors the historic prayer promenade beside St. Patrick’s Cathedral.',
        'Framed by mature shade trees and carved teak seating, it forms a quiet counterpart to the grand Christ the King Monument across the main forecourt.',
      ],
      facts: [
        { label: 'Material', value: 'White Marble on Stone Pad' },
        { label: 'Setting', value: 'NW Prayer Garden' },
        { label: 'Orientation', value: 'Visible from North Drive' },
        { label: 'Compound', value: 'St. Patrick’s Cathedral' },
      ],
      lx: -4.95,
      lz: 2.35,
      rotY: 0,
    },
  ];

  const plaques: EmpressPlaqueRig[] = plaqueSpecs.map((spec) => {
    const pGroup = new THREE.Group();
    pGroup.name = spec.id;
    pGroup.position.set(spec.lx, 0.12, spec.lz);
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
      worldAnchor: toWorld(spec.lx, 1.15, spec.lz),
    };
  });

  return { group, benches, plaques, geometries, materials };
}

export interface StPatricksMonumentUplightRig {
  id: string;
  label: string;
  switchGroup: THREE.Group;
  fixtureGroups: THREE.Group[];
  pointLights: THREE.PointLight[];
  lensMaterial: THREE.MeshStandardMaterial;
  worldAnchor: { x: number; y: number; z: number };
  defaultOn: boolean;
  setOn: (on: boolean) => void;
  isOn: () => boolean;
  update: (nightFactor: number) => void;
}

/**
 * Interactive Stage 4 props for the 1931 Christ the King Monument:
 * - 6 aged-brass heritage uplight flood fixtures on the lower apron, middle terrace, and upper sanctuary rim
 * - 1 ground-level cast-iron & brass uplight switch pedestal at the foot of the grand front stair (+X side)
 * - 2 warm golden-white point lights illuminating the Carrara marble podium, colonnade & obelisk
 * - 4 carved marble/teak/iron resting benches (2 flanking the lower entrance + 2 on the middle terrace flank)
 * - 1 sloped marble & engraved brass 1931 M. X. Andrade heritage plaque (-X side, mirroring the switch pedestal)
 */
export function buildChristTheKingMonumentProps(params: {
  heritageMats: HeritageMaterials;
  toWorld: (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };
  castShadows: boolean;
}): {
  group: THREE.Group;
  uplightRig: StPatricksMonumentUplightRig;
  benches: EmpressBenchRig[];
  plaques: EmpressPlaqueRig[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
} {
  const { heritageMats, toWorld, castShadows } = params;
  const group = new THREE.Group();
  group.name = 'ctk_interactive_props';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // --- 1. Brass Heritage Uplight Fixtures & Control Pedestal ---
  const lensMat = new THREE.MeshStandardMaterial({
    color: '#ffe8b5',
    emissive: new THREE.Color('#ffba52'),
    emissiveIntensity: 1.9,
    roughness: 0.22,
    metalness: 0.1,
  });
  materials.push(lensMat);

  const fixtureBaseGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 12));
  const fixtureBodyGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.12, 0.22, 12));
  const fixtureHoodGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.14, 0.06, 12));
  const lensGeo = trackGeo(new THREE.CircleGeometry(0.125, 12));

  const fixtureSpecs = [
    { x: -5.85, y: 0.12, z: 12.15, tiltX: -0.35, rotY: -0.25 },
    { x: 5.85, y: 0.12, z: 12.15, tiltX: -0.35, rotY: 0.25 },
    { x: -7.15, y: 1.9, z: 5.45, tiltX: -0.45, rotY: -0.65 },
    { x: 7.15, y: 1.9, z: 5.45, tiltX: -0.45, rotY: 0.65 },
    { x: -5.65, y: 3.88, z: -4.15, tiltX: -0.5, rotY: Math.PI + 0.5 },
    { x: 5.65, y: 3.88, z: -4.15, tiltX: -0.5, rotY: Math.PI - 0.5 },
  ];

  const fixtureGroups: THREE.Group[] = fixtureSpecs.map((spec, idx) => {
    const fGroup = new THREE.Group();
    fGroup.name = `ctk_uplight_fixture_${idx}`;
    fGroup.position.set(spec.x, spec.y, spec.z);
    fGroup.rotation.y = spec.rotY;

    const base = new THREE.Mesh(fixtureBaseGeo, heritageMats.wroughtIron);
    base.position.y = 0.04;
    const head = new THREE.Group();
    head.position.y = 0.16;
    head.rotation.x = spec.tiltX;
    const body = new THREE.Mesh(fixtureBodyGeo, heritageMats.agedBrass);
    body.castShadow = castShadows;
    const hood = new THREE.Mesh(fixtureHoodGeo, heritageMats.agedBrass);
    hood.position.y = 0.12;
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.rotation.x = -Math.PI * 0.5;
    lens.position.y = 0.115;

    head.add(body, hood, lens);
    fGroup.add(base, head);
    group.add(fGroup);
    return fGroup;
  });

  // Two pooled warm golden-white architectural uplights for marble radiance
  const lowerLight = new THREE.PointLight(0xffd28a, 14, 24, 1.45);
  lowerLight.position.set(0, 4.1, 10.6);
  const upperLight = new THREE.PointLight(0xffe0a8, 18, 28, 1.35);
  upperLight.position.set(0, 6.2, 4.9);
  group.add(lowerLight, upperLight);
  const pointLights = [lowerLight, upperLight];

  // Control Switch Pedestal at foot of grand front stair (+X side, symmetric to plaque on -X)
  const swX = 5.95;
  const swZ = 13.75;
  const switchGroup = new THREE.Group();
  switchGroup.name = 'stpat_ctk_uplights';
  switchGroup.position.set(swX, 0.12, swZ);

  const swPlinth = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.46, 0.12, 0.46, 0.3)),
    heritageMats.cathedralMarblePodium,
  );
  swPlinth.position.y = 0.06;
  const swPost = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.18, 0.96, 0.18, 0.3)),
    heritageMats.wroughtIron,
  );
  swPost.position.y = 0.58;
  const swBox = new THREE.Mesh(
    trackGeo(createBoxGeometryWorldUV(0.28, 0.34, 0.16, 0.3)),
    heritageMats.agedBrass,
  );
  swBox.position.set(0, 1.08, 0.02);
  const swTogglePivot = new THREE.Group();
  swTogglePivot.position.set(0, 1.08, 0.11);
  const swLever = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.13, 0.045)),
    heritageMats.wroughtIron,
  );
  swLever.position.y = 0.045;
  swTogglePivot.add(swLever);
  const swIndicator = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.028, 10, 8)),
    lensMat,
  );
  swIndicator.position.set(0, 1.2, 0.11);

  switchGroup.add(swPlinth, swPost, swBox, swTogglePivot, swIndicator);
  group.add(switchGroup);

  let isOnFlag = true;
  let lastNightFactor = 0.25;
  const syncUplights = () => {
    const nightBoost = 0.45 + lastNightFactor * 1.95;
    lowerLight.visible = isOnFlag;
    upperLight.visible = isOnFlag;
    lowerLight.intensity = isOnFlag ? 9.5 * nightBoost : 0;
    upperLight.intensity = isOnFlag ? 12.5 * nightBoost : 0;
    lensMat.emissiveIntensity = isOnFlag ? 1.55 + lastNightFactor * 1.65 : 0.04;
    swTogglePivot.rotation.x = isOnFlag ? -0.45 : 0.45;
  };
  syncUplights();

  const uplightRig: StPatricksMonumentUplightRig = {
    id: 'stpat_ctk_uplights',
    label: 'Monument Brass Uplights',
    switchGroup,
    fixtureGroups,
    pointLights,
    lensMaterial: lensMat,
    worldAnchor: toWorld(swX, 1.15, swZ),
    defaultOn: true,
    setOn: (on: boolean) => {
      isOnFlag = on;
      syncUplights();
    },
    isOn: () => isOnFlag,
    update: (nightFactor: number) => {
      lastNightFactor = Math.max(0, Math.min(1, nightFactor));
      syncUplights();
    },
  };

  // --- 2. Resting Benches (2 lower forecourt flanks + 2 middle-terrace colonnade flanks) ---
  const seatGeo = trackGeo(createBoxGeometryWorldUV(2.05, 0.1, 0.6, 0.4));
  const legGeo = trackGeo(createBoxGeometryWorldUV(0.2, 0.44, 0.54, 0.32));
  const comfort = createBenchComfortAssets();
  geometries.push(...comfort.geometries);

  const benchSpecs = [
    {
      id: 'stpat_ctk_bench_0',
      label: 'Monument West Forecourt Bench',
      lx: -7.55,
      ly: 0.12,
      lz: 14.35,
      rotY: Math.PI + 0.38,
      lookX: 0,
      lookY: 7.4,
      lookZ: 0.72,
      returnX: -8.35,
      returnZ: 15.65,
    },
    {
      id: 'stpat_ctk_bench_1',
      label: 'Monument East Forecourt Bench',
      lx: 7.55,
      ly: 0.12,
      lz: 14.35,
      rotY: Math.PI - 0.38,
      lookX: 0,
      lookY: 7.4,
      lookZ: 0.72,
      returnX: 8.35,
      returnZ: 15.65,
    },
    {
      id: 'stpat_ctk_bench_2',
      label: 'Colonnade West Terrace Bench',
      lx: -6.4,
      ly: 1.9,
      lz: 6.95,
      rotY: Math.PI + 0.66,
      lookX: 0,
      lookY: 8.2,
      lookZ: 0.72,
      returnX: -5.45,
      returnZ: 7.95,
    },
    {
      id: 'stpat_ctk_bench_3',
      label: 'Colonnade East Terrace Bench',
      lx: 6.4,
      ly: 1.9,
      lz: 6.95,
      rotY: Math.PI - 0.66,
      lookX: 0,
      lookY: 8.2,
      lookZ: 0.72,
      returnX: 5.45,
      returnZ: 7.95,
    },
  ];

  const benches: EmpressBenchRig[] = benchSpecs.map((spec) => {
    const bGroup = new THREE.Group();
    bGroup.name = spec.id;
    bGroup.position.set(spec.lx, spec.ly, spec.lz);
    bGroup.rotation.y = spec.rotY;

    const legL = new THREE.Mesh(legGeo, heritageMats.cathedralMarblePodium);
    legL.position.set(-0.76, 0.22, 0);
    const legR = new THREE.Mesh(legGeo, heritageMats.cathedralMarblePodium);
    legR.position.set(0.76, 0.22, 0);
    const seat = new THREE.Mesh(seatGeo, heritageMats.cathedralDarkTeak);
    seat.position.set(0, 0.46, 0);

    const backPostL = new THREE.Mesh(comfort.backPostGeo, heritageMats.wroughtIron);
    backPostL.position.set(-0.78, 0.74, 0.25);
    const backPostR = new THREE.Mesh(comfort.backPostGeo, heritageMats.wroughtIron);
    backPostR.position.set(0.78, 0.74, 0.25);
    const backBot = new THREE.Mesh(comfort.backSlatGeo, heritageMats.cathedralDarkTeak);
    backBot.position.set(0, 0.72, 0.23);
    backBot.scale.x = 0.84;
    const backTop = new THREE.Mesh(comfort.backSlatGeo, heritageMats.cathedralDarkTeak);
    backTop.position.set(0, 0.92, 0.23);
    backTop.scale.x = 0.84;

    const armPostL = new THREE.Mesh(comfort.armPostGeo, heritageMats.wroughtIron);
    armPostL.position.set(-0.95, 0.6, -0.19);
    const armPostR = new THREE.Mesh(comfort.armPostGeo, heritageMats.wroughtIron);
    armPostR.position.set(0.95, 0.6, -0.19);
    const armRailL = new THREE.Mesh(comfort.armRailGeo, heritageMats.wroughtIron);
    armRailL.position.set(-0.95, 0.72, 0.02);
    const armRailR = new THREE.Mesh(comfort.armRailGeo, heritageMats.wroughtIron);
    armRailR.position.set(0.95, 0.72, 0.02);

    bGroup.add(
      legL,
      legR,
      seat,
      backPostL,
      backPostR,
      backBot,
      backTop,
      armPostL,
      armPostR,
      armRailL,
      armRailR,
    );
    group.add(bGroup);

    return {
      id: spec.id,
      label: spec.label,
      group: bGroup,
      worldAnchor: toWorld(spec.lx, spec.ly + 0.95, spec.lz),
      seatWorldPos: toWorld(spec.lx, spec.ly + 1.38, spec.lz),
      lookAtWorldPos: toWorld(spec.lookX, spec.lookY, spec.lookZ),
      standReturnWorldPos: toWorld(spec.returnX, spec.ly + 0.08, spec.returnZ),
    };
  });

  // --- 3. 1931 M. X. Andrade Marble & Engraved Brass Monument Plaque (-X foot of front stair) ---
  const plX = -5.95;
  const plZ = 13.75;
  const plaqueGroup = new THREE.Group();
  plaqueGroup.name = 'stpat_plaque_ctk_1931';
  plaqueGroup.position.set(plX, 0.12, plZ);

  const plinthGeo = trackGeo(createBoxGeometryWorldUV(0.9, 0.15, 0.58, 0.32));
  const colGeo = trackGeo(createBoxGeometryWorldUV(0.32, 0.92, 0.28, 0.32));
  const frameGeo = trackGeo(createBoxGeometryWorldUV(0.94, 0.075, 0.62, 0.35));
  const faceGeo = trackGeo(new THREE.PlaneGeometry(0.84, 0.52));

  const plaquePlinth = new THREE.Mesh(plinthGeo, heritageMats.cathedralMarblePodium);
  plaquePlinth.position.y = 0.075;
  const plaqueCol = new THREE.Mesh(colGeo, heritageMats.cathedralMarblePodium);
  plaqueCol.position.y = 0.6;
  const desk = new THREE.Group();
  desk.position.set(0, 1.08, 0.02);
  desk.rotation.x = -0.68;

  const plaqueData = {
    id: 'stpat_plaque_ctk_1931',
    eraBadge: '1931 · Carrara Marble',
    title: 'Christ the King Monument',
    subtitle: 'Sculpted in White Marble · Designed by M. X. Andrade',
    body: [
      'Rising 54 feet above the walled forecourt of St. Patrick’s Cathedral, this monumental white Carrara marble shrine was begun c. 1926 and unveiled in 1931 to commemorate the Feast of Christ the King proclaimed by Pope Pius XI in the 1925 encyclical Quas Primas.',
      'Designed by architect M. X. Andrade, its symmetrical four-way staircases rise through two balustraded terraces to a curved six-column Corinthian colonnade bearing the inscription "To the Greater Glory of Jesus Christ King", crowned by a tapered obelisk inscribed "Thy Kingdom Come".',
    ],
    facts: [
      { label: 'Unveiled', value: '1931 (begun c. 1926)' },
      { label: 'Architect', value: 'M. X. Andrade' },
      { label: 'Material', value: 'White Carrara Marble' },
      { label: 'Height', value: '54 ft (16.5 m) + Cross' },
    ],
  };

  const deskFrame = new THREE.Mesh(frameGeo, heritageMats.wroughtIron);
  const faceMat = createBrassPlaqueFaceMaterial(
    plaqueData.eraBadge,
    plaqueData.title,
    plaqueData.subtitle,
  );
  materials.push(faceMat);
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.rotation.x = -Math.PI * 0.5;
  face.position.y = 0.04;

  desk.add(deskFrame, face);
  plaqueGroup.add(plaquePlinth, plaqueCol, desk);
  group.add(plaqueGroup);

  const plaques: EmpressPlaqueRig[] = [
    {
      ...plaqueData,
      group: plaqueGroup,
      worldAnchor: toWorld(plX, 1.18, plZ),
    },
  ];

  return { group, uplightRig, benches, plaques, geometries, materials };
}

