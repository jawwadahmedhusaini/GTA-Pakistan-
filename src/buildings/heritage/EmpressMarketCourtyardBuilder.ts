import * as THREE from 'three';
import type { HeritageMaterials } from './HeritageMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export interface EmpressBenchRig {
  id: string;
  label: string;
  group: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  seatWorldPos: { x: number; y: number; z: number };
  lookAtWorldPos: { x: number; y: number; z: number };
  standReturnWorldPos: { x: number; y: number; z: number };
}

export interface EmpressPlaqueFact {
  label: string;
  value: string;
}

export interface EmpressPlaqueRig {
  id: string;
  eraBadge: string;
  title: string;
  subtitle: string;
  body: string[];
  facts: EmpressPlaqueFact[];
  group: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
}

export interface EmpressTowerStairRig {
  id: string;
  label: string;
  stairGroup: THREE.Group;
  bottomAnchor: { x: number; y: number; z: number };
  topAnchor?: { x: number; y: number; z: number };
  galleryWorldPos: { x: number; y: number; z: number };
  galleryLookAtWorldPos: { x: number; y: number; z: number };
  groundReturnWorldPos: { x: number; y: number; z: number };
}

export interface EmpressFountainValveRig {
  id: string;
  label: string;
  valveGroup: THREE.Group;
  wheelPivot: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  setFlowOn: (on: boolean) => void;
  isFlowOn: () => boolean;
}

export interface EmpressCourtyardSharedAssets {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
}

interface PlaqueContentSpec {
  id: string;
  eraBadge: string;
  title: string;
  subtitle: string;
  body: string[];
  facts: EmpressPlaqueFact[];
  localX: number;
  localZ: number;
  rotationY: number;
}

function createPlaqueCanvasMaterial(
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
      // Aged bronze/brass face with subtle vignette
      ctx.fillStyle = '#2d2417';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#d4ad5b';
      ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

      ctx.strokeStyle = 'rgba(212, 173, 91, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

      ctx.fillStyle = '#e5be67';
      ctx.textAlign = 'center';
      ctx.font = 'bold 20px Georgia, serif';
      ctx.fillText(eraBadge.toUpperCase(), canvas.width / 2, 74);

      ctx.fillStyle = '#f8e9c6';
      ctx.font = 'bold 30px Georgia, serif';
      // Simple word wrap for longer titles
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

export function createBenchComfortAssets(): {
  backPostGeo: THREE.BufferGeometry;
  backSlatGeo: THREE.BufferGeometry;
  armPostGeo: THREE.BufferGeometry;
  armRailGeo: THREE.BufferGeometry;
  geometries: THREE.BufferGeometry[];
} {
  const backPostGeo = createBoxGeometryWorldUV(0.06, 0.56, 0.06, 0.35);
  const backSlatGeo = createBoxGeometryWorldUV(2.26, 0.11, 0.045, 0.4);
  const armPostGeo = createBoxGeometryWorldUV(0.055, 0.24, 0.055, 0.35);
  const armRailGeo = createBoxGeometryWorldUV(0.075, 0.045, 0.58, 0.35);
  return {
    backPostGeo,
    backSlatGeo,
    armPostGeo,
    armRailGeo,
    geometries: [backPostGeo, backSlatGeo, armPostGeo, armRailGeo],
  };
}

export function buildEmpressHeritagePlaques(params: {
  baseY: number;
  courtCenterX: number;
  courtCenterZ: number;
  cTreeX: number;
  cTreeZ: number;
  frontSign: number;
  towerZ: number;
  courtyardEdgeZ: number;
  heritageMats: HeritageMaterials;
  toWorld: (x: number, y: number, z: number) => { x: number; y: number; z: number };
}): {
  group: THREE.Group;
  plaques: EmpressPlaqueRig[];
  assets: EmpressCourtyardSharedAssets;
} {
  const {
    baseY,
    courtCenterX,
    courtCenterZ,
    cTreeX,
    cTreeZ,
    frontSign,
    courtyardEdgeZ,
    heritageMats,
    toWorld,
  } = params;

  const group = new THREE.Group();
  group.name = 'empress_heritage_plaques';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const plinthGeo = createBoxGeometryWorldUV(0.86, 0.16, 0.56, 0.32);
  const columnGeo = createBoxGeometryWorldUV(0.32, 0.94, 0.28, 0.32);
  const deskFrameGeo = createBoxGeometryWorldUV(0.92, 0.08, 0.62, 0.35);
  const plaqueFaceGeo = new THREE.PlaneGeometry(0.82, 0.52);
  geometries.push(plinthGeo, columnGeo, deskFrameGeo, plaqueFaceGeo);

  const specs: PlaqueContentSpec[] = [
    {
      id: 'empress_plaque_history',
      eraBadge: 'Est. 1889',
      title: 'Empress Market',
      subtitle: 'Indo-Gothic Civic Bazaar · Saddar',
      body: [
        'Designed by municipal engineer James Strachan in the Indo-Gothic revival style, Empress Market opened on 21 March 1889 and quickly became the bustling commercial heart of Saddar.',
        'Built from locally quarried warm Gizri sandstone with pierced pointed-arch arcades, open zinc roof monitors, and four corner turret pavilions, its quadrangle layout keeps every market wing cool and cross-ventilated through Karachi summers.',
      ],
      facts: [
        { label: 'Architect', value: 'James Strachan' },
        { label: 'Opened', value: '21 March 1889' },
        { label: 'Stone', value: 'Gizri Sandstone' },
        { label: 'Clock Tower', value: '140 ft (42.7 m)' },
      ],
      localX: 3.9,
      localZ: courtyardEdgeZ - frontSign * 2.2,
      rotationY: frontSign > 0 ? Math.PI : 0,
    },
    {
      id: 'empress_plaque_fountain',
      eraBadge: 'Victorian Era',
      title: 'Central Drinking Fountain',
      subtitle: 'Three-Tier Marble Courtyard Basin',
      body: [
        'Standing at the geometric heart of the quadrangle, this three-tier white marble fountain rests on a stepped dark granite platform that historically offered fresh drinking water and cool spray to traders and shoppers.',
        'Use the cast-iron stopcock valve beside the granite plinth to open or pause the fountain water jets.',
      ],
      facts: [
        { label: 'Structure', value: '3-Tier Marble Basin' },
        { label: 'Plinth', value: '3-Step Granite' },
        { label: 'Finial', value: 'Aged Brass Spire' },
        { label: 'Setting', value: 'Central Courtyard' },
      ],
      localX: courtCenterX - 4.45,
      localZ: courtCenterZ + frontSign * 0.2,
      rotationY: Math.PI * 0.5,
    },
    {
      id: 'empress_plaque_neem',
      eraBadge: 'Living Heritage',
      title: 'Courtyard Neem Tree',
      subtitle: 'Azadirachta indica · Shade Canopy',
      body: [
        'Mature Neem trees are integral to Saddar’s historic civic courtyards, filtering the coastal afternoon glare and dropping air temperatures beneath their dense evergreen canopy.',
        'Framed by its circular sandstone planter curb, this shade corner anchors the quieter side of the quadrangle promenade.',
      ],
      facts: [
        { label: 'Species', value: 'Neem (Azadirachta indica)' },
        { label: 'Role', value: 'Natural Cooling Canopy' },
        { label: 'Planter', value: 'Carved Sandstone Ring' },
        { label: 'District', value: 'Saddar, Karachi' },
      ],
      localX: cTreeX - 2.35,
      localZ: cTreeZ,
      rotationY: -Math.PI * 0.45,
    },
    {
      id: 'empress_plaque_clock',
      eraBadge: '1889 Landmark',
      title: 'Clock Tower & Spiral Stair',
      subtitle: 'Four-Dial Porte-Cochère Tower',
      body: [
        'Rising directly above the grand arched porte-cochère entrance, the 140-foot clock tower holds four illuminated dials legible from across Saddar.',
        'The narrow Victorian cast-iron spiral staircase beside the courtyard pier ascends to the open vestibule terrace at eave level (8.45 m), offering a panoramic overlook of the quadrangle.',
      ],
      facts: [
        { label: 'Gallery Height', value: '8.45 m (27.7 ft)' },
        { label: 'Staircase', value: '38 Cast-Iron Treads' },
        { label: 'Clock Faces', value: '4 Illuminated Dials' },
        { label: 'Access', value: 'Open Terrace Overlook' },
      ],
      localX: -1.75,
      localZ: courtyardEdgeZ - frontSign * 2.15,
      rotationY: frontSign > 0 ? Math.PI : 0,
    },
  ];

  const plaques: EmpressPlaqueRig[] = [];

  for (const spec of specs) {
    const pGroup = new THREE.Group();
    pGroup.name = spec.id;
    pGroup.position.set(spec.localX, baseY, spec.localZ);
    pGroup.rotation.y = spec.rotationY;

    const plinth = new THREE.Mesh(plinthGeo, heritageMats.empressCarvedStone);
    plinth.position.y = 0.08;
    const column = new THREE.Mesh(columnGeo, heritageMats.gizriSandstone);
    column.position.y = 0.62;

    const deskPivot = new THREE.Group();
    deskPivot.position.set(0, 1.12, 0.02);
    deskPivot.rotation.x = -0.68;

    const deskFrame = new THREE.Mesh(deskFrameGeo, heritageMats.wroughtIron);
    const faceMat = createPlaqueCanvasMaterial(spec.eraBadge, spec.title, spec.subtitle);
    materials.push(faceMat);

    const faceMesh = new THREE.Mesh(plaqueFaceGeo, faceMat);
    faceMesh.rotation.x = -Math.PI * 0.5;
    faceMesh.position.y = 0.044;

    deskPivot.add(deskFrame, faceMesh);
    pGroup.add(plinth, column, deskPivot);
    group.add(pGroup);

    plaques.push({
      id: spec.id,
      eraBadge: spec.eraBadge,
      title: spec.title,
      subtitle: spec.subtitle,
      body: spec.body,
      facts: spec.facts,
      group: pGroup,
      worldAnchor: toWorld(spec.localX, baseY + 1.18, spec.localZ),
    });
  }

  return {
    group,
    plaques,
    assets: { geometries, materials },
  };
}

export function buildEmpressFountainValve(params: {
  baseY: number;
  courtCenterX: number;
  courtCenterZ: number;
  frontSign: number;
  heritageMats: HeritageMaterials;
  toWorld: (x: number, y: number, z: number) => { x: number; y: number; z: number };
  onToggleFlow: (flowOn: boolean) => void;
}): {
  rig: EmpressFountainValveRig;
  geometries: THREE.BufferGeometry[];
} {
  const { baseY, courtCenterX, courtCenterZ, frontSign, heritageMats, toWorld, onToggleFlow } = params;

  const vx = courtCenterX + 4.25;
  const vz = courtCenterZ - frontSign * 0.6;

  const valveGroup = new THREE.Group();
  valveGroup.name = 'empress_fountain_valve';
  valveGroup.position.set(vx, baseY, vz);

  const baseGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.1, 12);
  const postGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.72, 10);
  const capGeo = new THREE.CylinderGeometry(0.085, 0.07, 0.08, 10);
  const wheelRimGeo = new THREE.TorusGeometry(0.14, 0.018, 8, 18);
  const wheelSpokeGeo = createBoxGeometryWorldUV(0.27, 0.02, 0.02, 0.4);

  const base = new THREE.Mesh(baseGeo, heritageMats.empressCarvedStone);
  base.position.y = 0.05;
  const post = new THREE.Mesh(postGeo, heritageMats.wroughtIron);
  post.position.y = 0.44;
  const cap = new THREE.Mesh(capGeo, heritageMats.agedBrass);
  cap.position.y = 0.82;

  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0, 0.9, 0);
  const rim = new THREE.Mesh(wheelRimGeo, heritageMats.agedBrass);
  rim.rotation.x = Math.PI * 0.5;
  const spokeA = new THREE.Mesh(wheelSpokeGeo, heritageMats.agedBrass);
  const spokeB = new THREE.Mesh(wheelSpokeGeo, heritageMats.agedBrass);
  spokeB.rotation.y = Math.PI * 0.5;
  wheelPivot.add(rim, spokeA, spokeB);

  valveGroup.add(base, post, cap, wheelPivot);

  let flowOn = true;
  const setFlowOn = (on: boolean) => {
    flowOn = on;
    wheelPivot.rotation.y = on ? 0 : Math.PI * 0.65;
    onToggleFlow(on);
  };

  return {
    rig: {
      id: 'empress_fountain_valve',
      label: 'Courtyard Fountain Valve',
      valveGroup,
      wheelPivot,
      worldAnchor: toWorld(vx, baseY + 0.95, vz),
      setFlowOn,
      isFlowOn: () => flowOn,
    },
    geometries: [baseGeo, postGeo, capGeo, wheelRimGeo, wheelSpokeGeo],
  };
}
