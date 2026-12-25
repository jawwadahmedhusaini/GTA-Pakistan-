import * as THREE from 'three';
import type { HeritageMaterials } from './HeritageMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export type EmpressStallArchetype =
  | 'spice_bazaar'
  | 'chai_dry_fruit'
  | 'sindhi_textile'
  | 'brassware_lanterns'
  | 'fresh_produce'
  | 'pottery_grain'
  | 'attar_herbs'
  | 'old_books'
  | 'bakery_sweets'
  | 'flower_garlands';

export interface EmpressStallGood {
  name: string;
  unit: string;
  pricePkr: number;
}

export interface EmpressMarketStallRig {
  id: string;
  wingName: string;
  wingLabel: string;
  stallNumber: string;
  tradeName: string;
  vendorName: string;
  archetype: EmpressStallArchetype;
  goods: EmpressStallGood[];
  group: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
}

interface StallTemplate {
  archetype: EmpressStallArchetype;
  tradeName: string;
  vendorName: string;
  signBg: string;
  signFg: string;
  canopyAccent: string;
  goods: EmpressStallGood[];
}

const FRONT_TEMPLATES: StallTemplate[] = [
  {
    archetype: 'spice_bazaar',
    tradeName: 'Deccan Spice Merchants',
    vendorName: 'Haji Ismail & Sons',
    signBg: '#4c1d18',
    signFg: '#f5dfb2',
    canopyAccent: '#8c2d23',
    goods: [
      { name: 'Kashmiri Red Chilli', unit: '250g', pricePkr: 380 },
      { name: 'Haldi Turmeric', unit: '250g', pricePkr: 240 },
      { name: 'Whole Cumin (Zeera)', unit: '250g', pricePkr: 520 },
      { name: 'Green Cardamom', unit: '100g', pricePkr: 690 },
    ],
  },
  {
    archetype: 'sindhi_textile',
    tradeName: 'Bhitshah Ajrak & Cloth',
    vendorName: 'Rehmatullah Fabrics',
    signBg: '#1c2f4f',
    signFg: '#f2e4c7',
    canopyAccent: '#254273',
    goods: [
      { name: 'Handblock Ajrak Shawl', unit: 'piece', pricePkr: 1450 },
      { name: 'Khes Cotton Runner', unit: 'piece', pricePkr: 1100 },
      { name: 'Unbleached Lawn Bolt', unit: 'meter', pricePkr: 460 },
    ],
  },
  {
    archetype: 'chai_dry_fruit',
    tradeName: 'Peshawar Chai & Dry Fruits',
    vendorName: 'M. Qasim Bros.',
    signBg: '#3a2b1c',
    signFg: '#f5e1b8',
    canopyAccent: '#6b4d2e',
    goods: [
      { name: 'Roasted Almonds', unit: '500g', pricePkr: 1280 },
      { name: 'Iranian Pistachios', unit: '250g', pricePkr: 980 },
      { name: 'Loose Black Leaf Tea', unit: '500g', pricePkr: 760 },
      { name: 'Aseel Dates', unit: '1kg', pricePkr: 620 },
    ],
  },
  {
    archetype: 'brassware_lanterns',
    tradeName: 'Old Saddar Brass Works',
    vendorName: 'Ustad Fareed',
    signBg: '#2e2b24',
    signFg: '#ecd088',
    canopyAccent: '#806430',
    goods: [
      { name: 'Hammered Brass Surahi', unit: 'piece', pricePkr: 2400 },
      { name: 'Engraved Thaali Tray', unit: 'piece', pricePkr: 1650 },
      { name: 'Mini Hanging Lantern', unit: 'piece', pricePkr: 1350 },
    ],
  },
];

const REAR_TEMPLATES: StallTemplate[] = [
  {
    archetype: 'fresh_produce',
    tradeName: 'Sindh Orchard Produce',
    vendorName: 'Chacha Rafiq',
    signBg: '#1e3c26',
    signFg: '#f3e7c8',
    canopyAccent: '#2f613b',
    goods: [
      { name: 'Sindhri Mangoes', unit: '1kg', pricePkr: 420 },
      { name: 'Red Tomatoes', unit: '1kg', pricePkr: 160 },
      { name: 'Fresh Coriander & Mint', unit: 'bunch', pricePkr: 70 },
      { name: 'Green Limes', unit: '250g', pricePkr: 140 },
    ],
  },
  {
    archetype: 'pottery_grain',
    tradeName: 'Matiari Clay & Grains',
    vendorName: 'Nooruddin Traders',
    signBg: '#5a3220',
    signFg: '#f5e2c4',
    canopyAccent: '#8c4b2d',
    goods: [
      { name: 'Terracotta Water Matka', unit: 'piece', pricePkr: 780 },
      { name: 'Kulhad Tea Cups (Set of 6)', unit: 'set', pricePkr: 360 },
      { name: 'Basmati Aged Rice', unit: '1kg', pricePkr: 440 },
      { name: 'Masoor Red Lentils', unit: '1kg', pricePkr: 340 },
    ],
  },
];

const WEST_TEMPLATES: StallTemplate[] = [
  {
    archetype: 'attar_herbs',
    tradeName: 'Saddar Attar & Unani House',
    vendorName: 'Hakeem Tariq',
    signBg: '#243a3c',
    signFg: '#edd8a6',
    canopyAccent: '#365a5e',
    goods: [
      { name: 'Rose Otto Attar', unit: '6ml tola', pricePkr: 950 },
      { name: 'Kewra Rosewater', unit: 'bottle', pricePkr: 280 },
      { name: 'Sandalwood Oil Vial', unit: '6ml tola', pricePkr: 1180 },
      { name: 'Dried Hibiscus & Herbs', unit: '150g', pricePkr: 340 },
    ],
  },
  {
    archetype: 'old_books',
    tradeName: 'Frere Road Book Stall',
    vendorName: 'Master Saleem',
    signBg: '#3f2720',
    signFg: '#f2dfb8',
    canopyAccent: '#6b4236',
    goods: [
      { name: 'Old Karachi Photo Album', unit: 'hardcover', pricePkr: 1850 },
      { name: 'Classic Urdu Poetry Divan', unit: 'volume', pricePkr: 720 },
      { name: 'Maritime Map Print', unit: 'sheet', pricePkr: 540 },
    ],
  },
  {
    archetype: 'brassware_lanterns',
    tradeName: 'Dilkusha Copper & Brass',
    vendorName: 'Ustad Kareem',
    signBg: '#2e2b24',
    signFg: '#ecd088',
    canopyAccent: '#806430',
    goods: [
      { name: 'Copper Lota Pitcher', unit: 'piece', pricePkr: 1920 },
      { name: 'Brass Incense Burner', unit: 'piece', pricePkr: 1480 },
      { name: 'Engraved Tea Tray', unit: 'piece', pricePkr: 1650 },
    ],
  },
  {
    archetype: 'spice_bazaar',
    tradeName: 'Kharadar Masala Depot',
    vendorName: 'Barkat Ali & Sons',
    signBg: '#4c1d18',
    signFg: '#f5dfb2',
    canopyAccent: '#8c2d23',
    goods: [
      { name: 'Whole Garam Masala', unit: '250g', pricePkr: 640 },
      { name: 'Smoked Black Cardamom', unit: '100g', pricePkr: 720 },
      { name: 'Saffron Strands Tin', unit: '2g', pricePkr: 1350 },
    ],
  },
];

const EAST_TEMPLATES: StallTemplate[] = [
  {
    archetype: 'bakery_sweets',
    tradeName: 'Empress Bakery & Rusks',
    vendorName: 'Irani Bakers',
    signBg: '#4d321c',
    signFg: '#f8e6c1',
    canopyAccent: '#875731',
    goods: [
      { name: 'Cardamom Cake Rusk', unit: 'box', pricePkr: 460 },
      { name: 'Zeera Butter Biscuits', unit: '500g', pricePkr: 520 },
      { name: 'Almond Khatai Tray', unit: 'dozen', pricePkr: 590 },
      { name: 'Parsi Mawa Cake', unit: 'loaf', pricePkr: 780 },
    ],
  },
  {
    archetype: 'flower_garlands',
    tradeName: 'Saddar Phool Mandi',
    vendorName: 'Gulzar Mali',
    signBg: '#5e2f16',
    signFg: '#fce39c',
    canopyAccent: '#b05a1e',
    goods: [
      { name: 'Marigold Toran Garland', unit: 'strand', pricePkr: 240 },
      { name: 'Fresh Motia Jasmine', unit: 'gajra', pricePkr: 180 },
      { name: 'Rose Petals Basket', unit: 'basket', pricePkr: 420 },
    ],
  },
  {
    archetype: 'pottery_grain',
    tradeName: 'Hala Glazed Ware & Pulses',
    vendorName: 'Qadir Bux',
    signBg: '#1c3b50',
    signFg: '#f2e5cb',
    canopyAccent: '#2b5978',
    goods: [
      { name: 'Hala Blue Glazed Bowl', unit: 'piece', pricePkr: 1240 },
      { name: 'Chana Dal Lentils', unit: '1kg', pricePkr: 360 },
      { name: 'Whole Wheat Flour Bag', unit: '2kg', pricePkr: 320 },
    ],
  },
  {
    archetype: 'sindhi_textile',
    tradeName: 'Thatta Handloom & Dupattas',
    vendorName: 'Yousuf Cloth House',
    signBg: '#3b1f3b',
    signFg: '#f4e4d0',
    canopyAccent: '#693469',
    goods: [
      { name: 'Mirror-Work Dupatta', unit: 'piece', pricePkr: 1680 },
      { name: 'Indigo Block-Print Scarf', unit: 'piece', pricePkr: 840 },
      { name: 'Cotton Table Runner', unit: 'piece', pricePkr: 960 },
    ],
  },
];

export const STAGE8_STALL_WINGS = new Set([
  'shahrah_front_west',
  'shahrah_front_east',
  'north_rear',
]);

export const ALL_EMPRESS_STALL_WINGS = new Set([
  'shahrah_front_west',
  'shahrah_front_east',
  'north_rear',
  'west_wing',
  'east_wing',
]);

export interface EmpressStallSharedAssets {
  geometries: THREE.BufferGeometry[];
  materials: THREE.MeshStandardMaterial[];
  matMap: Record<string, THREE.MeshStandardMaterial>;
  geo: Record<string, THREE.BufferGeometry>;
  createSignMaterial: (stallNumber: string, title: string, bg: string, fg: string) => THREE.MeshStandardMaterial;
}

export function createEmpressStallSharedAssets(): EmpressStallSharedAssets {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = (color: string, roughness = 0.78, metalness = 0.05): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    materials.push(m);
    return m;
  };

  // Shared turned terracotta matka profile
  const matkaProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.09, 0.0),
    new THREE.Vector2(0.17, 0.12),
    new THREE.Vector2(0.18, 0.22),
    new THREE.Vector2(0.11, 0.34),
    new THREE.Vector2(0.085, 0.39),
    new THREE.Vector2(0.11, 0.43),
    new THREE.Vector2(0.075, 0.43),
  ];
  const surahiProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.065, 0.0),
    new THREE.Vector2(0.115, 0.11),
    new THREE.Vector2(0.095, 0.21),
    new THREE.Vector2(0.036, 0.31),
    new THREE.Vector2(0.036, 0.41),
    new THREE.Vector2(0.062, 0.45),
  ];

  const geo: Record<string, THREE.BufferGeometry> = {
    post: trackGeo(createBoxGeometryWorldUV(0.055, 1.56, 0.055, 0.4)),
    headerBar: trackGeo(createBoxGeometryWorldUV(2.42, 0.055, 0.055, 0.4)),
    signBoard: trackGeo(createBoxGeometryWorldUV(1.58, 0.34, 0.045, 0.5)),
    valance: trackGeo(createBoxGeometryWorldUV(2.44, 0.16, 0.03, 0.4)),
    riserShelf: trackGeo(createBoxGeometryWorldUV(2.26, 0.18, 0.34, 0.35)),
    basket: trackGeo(new THREE.CylinderGeometry(0.22, 0.16, 0.16, 10)),
    spiceCone: trackGeo(new THREE.ConeGeometry(0.2, 0.24, 10)),
    jar: trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.22, 8)),
    crate: trackGeo(createBoxGeometryWorldUV(0.46, 0.18, 0.38, 0.4)),
    crateLarge: trackGeo(createBoxGeometryWorldUV(0.56, 0.38, 0.42, 0.35)),
    sack: trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.46, 9)),
    fabricBolt: trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.62, 10)),
    foldedStack: trackGeo(createBoxGeometryWorldUV(0.38, 0.14, 0.3, 0.4)),
    clothRunner: trackGeo(createBoxGeometryWorldUV(0.58, 0.02, 0.85, 0.4)),
    scalePillar: trackGeo(new THREE.CylinderGeometry(0.015, 0.024, 0.42, 8)),
    scaleBeam: trackGeo(createBoxGeometryWorldUV(0.36, 0.018, 0.018, 0.5)),
    scalePan: trackGeo(new THREE.CylinderGeometry(0.085, 0.06, 0.025, 10)),
    scaleBase: trackGeo(new THREE.CylinderGeometry(0.08, 0.095, 0.035, 10)),
    produceMound: trackGeo(new THREE.SphereGeometry(0.065, 7, 6)),
    matka: trackGeo(new THREE.LatheGeometry(matkaProfile, 14)),
    surahi: trackGeo(new THREE.LatheGeometry(surahiProfile, 14)),
    thaali: trackGeo(new THREE.CylinderGeometry(0.22, 0.18, 0.025, 14)),
    samovar: trackGeo(new THREE.CylinderGeometry(0.095, 0.125, 0.38, 10)),
    cup: trackGeo(new THREE.CylinderGeometry(0.036, 0.028, 0.065, 8)),
    miniLantern: trackGeo(new THREE.CylinderGeometry(0.075, 0.06, 0.19, 8)),
    chainRod: trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5)),
    priceSlate: trackGeo(createBoxGeometryWorldUV(0.24, 0.16, 0.02, 0.5)),
    attarBottle: trackGeo(new THREE.CylinderGeometry(0.032, 0.042, 0.16, 8)),
    attarStopper: trackGeo(new THREE.SphereGeometry(0.026, 7, 6)),
    bookStack: trackGeo(createBoxGeometryWorldUV(0.24, 0.06, 0.3, 0.4)),
    cakeTin: trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.085, 12)),
    garlandRing: trackGeo(new THREE.TorusGeometry(0.14, 0.042, 7, 14)),
  };

  const matMap: Record<string, THREE.MeshStandardMaterial> = {
    wicker: trackMat('#9c7748', 0.88),
    burlap: trackMat('#a88c63', 0.94),
    chilliRed: trackMat('#b82b1e', 0.92),
    turmericGold: trackMat('#dfa21b', 0.9),
    cuminBrown: trackMat('#7a5b2d', 0.92),
    cardamomGreen: trackMat('#5a7838', 0.88),
    ceramicCream: trackMat('#dfd5c3', 0.38),
    terracotta: trackMat('#a8593c', 0.85),
    slateDark: trackMat('#292c30', 0.7),
    ajrakRed: trackMat('#8b2522', 0.85),
    indigoBlue: trackMat('#223a63', 0.86),
    marigold: trackMat('#d48c1d', 0.84),
    emeraldCloth: trackMat('#265c42', 0.86),
    almond: trackMat('#c89c68', 0.88),
    pistachio: trackMat('#8c9e54', 0.86),
    dates: trackMat('#4a291a', 0.72),
    tomato: trackMat('#c23624', 0.48),
    mango: trackMat('#e0a426', 0.46),
    lime: trackMat('#4c7f34', 0.52),
    eggplant: trackMat('#492652', 0.42),
    onion: trackMat('#9e6c75', 0.68),
    brassBright: trackMat('#cfa046', 0.3, 0.88),
    attarAmber: trackMat('#b56e1c', 0.24, 0.12),
    attarRose: trackMat('#b33b5b', 0.26, 0.12),
    attarTeal: trackMat('#2e6f73', 0.28, 0.15),
    bookLeather: trackMat('#5e2d24', 0.82),
    bookParchment: trackMat('#dfd1b5', 0.9),
    bookNavy: trackMat('#23344f', 0.82),
    pastryGold: trackMat('#cfa059', 0.76),
    tinCream: trackMat('#d9ccb4', 0.42, 0.32),
    rosePetal: trackMat('#be2e4e', 0.78),
    jasmineWhite: trackMat('#f2ece0', 0.8),
    canopyCrimson: trackMat('#8c2d23', 0.82),
    canopyBlue: trackMat('#254273', 0.82),
    canopyBrown: trackMat('#6b4d2e', 0.82),
    canopyBrass: trackMat('#806430', 0.82),
    canopyGreen: trackMat('#2f613b', 0.82),
    canopyTerra: trackMat('#8c4b2d', 0.82),
    canopyTeal: trackMat('#365a5e', 0.82),
    canopyMarigold: trackMat('#b05a1e', 0.82),
  };

  const createSignMaterial = (
    stallNumber: string,
    title: string,
    bg: string,
    fg: string,
  ): THREE.MeshStandardMaterial => {
    let mat: THREE.MeshStandardMaterial;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = fg;
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.font = 'bold 26px Georgia, serif';
        ctx.fillText(`STALL ${stallNumber}`, canvas.width / 2, 46);
        ctx.font = 'bold 30px Georgia, serif';
        ctx.fillText(title, canvas.width / 2, 92);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.08 });
    } else {
      mat = new THREE.MeshStandardMaterial({ color: bg, roughness: 0.65, metalness: 0.05 });
    }
    materials.push(mat);
    return mat;
  };

  return { geometries, materials, matMap, geo, createSignMaterial };
}

function pickCanopyMat(
  assets: EmpressStallSharedAssets,
  archetype: EmpressStallArchetype,
): THREE.MeshStandardMaterial {
  switch (archetype) {
    case 'spice_bazaar':
      return assets.matMap.canopyCrimson;
    case 'sindhi_textile':
      return assets.matMap.canopyBlue;
    case 'chai_dry_fruit':
      return assets.matMap.canopyBrown;
    case 'brassware_lanterns':
      return assets.matMap.canopyBrass;
    case 'fresh_produce':
      return assets.matMap.canopyGreen;
    case 'pottery_grain':
      return assets.matMap.canopyTerra;
    case 'attar_herbs':
      return assets.matMap.canopyTeal;
    case 'old_books':
      return assets.matMap.canopyBrown;
    case 'bakery_sweets':
      return assets.matMap.canopyTerra;
    case 'flower_garlands':
      return assets.matMap.canopyMarigold;
  }
}

export function buildEmpressMarketStall(params: {
  wingName: string;
  wingLabel: string;
  stallIdx: number;
  kx: number;
  counterZ: number;
  worldAnchor: { x: number; y: number; z: number };
  heritageMats: HeritageMaterials;
  assets: EmpressStallSharedAssets;
  isRearWing?: boolean;
}): EmpressMarketStallRig {
  const { wingName, wingLabel, stallIdx, kx, counterZ, worldAnchor, heritageMats, assets, isRearWing } = params;
  const pool =
    wingName === 'west_wing'
      ? WEST_TEMPLATES
      : wingName === 'east_wing'
        ? EAST_TEMPLATES
        : isRearWing || wingName === 'north_rear'
          ? REAR_TEMPLATES
          : FRONT_TEMPLATES;
  const tpl = pool[stallIdx % pool.length];
  const prefixMap: Record<string, string> = {
    shahrah_front_west: 'FW',
    shahrah_front_east: 'FE',
    north_rear: 'NR',
    west_wing: 'WW',
    east_wing: 'EW',
  };
  const stallNumber = `${prefixMap[wingName] ?? 'MK'}-${String(stallIdx + 1).padStart(2, '0')}`;

  const group = new THREE.Group();
  group.name = `empress_stall_${wingName}_${stallIdx}`;
  group.position.set(kx, 0, counterZ);

  const counterTopY = 1.03;
  const { geo, matMap } = assets;

  const add = (
    g: THREE.BufferGeometry,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    group.add(mesh);
    return mesh;
  };

  // 1. Rear upright canopy timber frame + signboard + striped valance (front customer side stays completely open)
  for (const sx of [-1.12, 1.12]) {
    add(geo.post, heritageMats.gothicTimberLouver, sx, counterTopY + 0.78, 0.5);
  }
  add(geo.headerBar, heritageMats.gothicTimberLouver, 0, counterTopY + 1.56, 0.5);
  add(geo.valance, pickCanopyMat(assets, tpl.archetype), 0, counterTopY + 1.48, 0.46);
  const signMat = assets.createSignMaterial(stallNumber, tpl.tradeName, tpl.signBg, tpl.signFg);
  add(geo.signBoard, signMat, 0, counterTopY + 1.62, 0.44);

  // Small dark slate price board facing customer aisle (-Z)
  add(geo.priceSlate, matMap.slateDark, -0.96, counterTopY + 0.08, -0.44, -0.35, 0.2, 0);

  // Under-counter burlap sacks tucked neatly at rear/side base so floor reads lived-in
  add(geo.sack, matMap.burlap, -0.78, 0.23, 0.68);
  add(geo.crateLarge, heritageMats.gothicTimberLouver, 0.66, 0.19, 0.68);

  // 2. Archetype-specific rich merchandise seated flush on counterTopY (1.03m)
  if (tpl.archetype === 'spice_bazaar') {
    const spiceMats = [matMap.chilliRed, matMap.turmericGold, matMap.cuminBrown, matMap.cardamomGreen];
    add(geo.riserShelf, heritageMats.gothicTimberLouver, 0, counterTopY + 0.09, 0.34);
    for (let i = 0; i < 4; i++) {
      const bx = -0.82 + i * 0.48;
      add(geo.basket, matMap.wicker, bx, counterTopY + 0.08, -0.18);
      add(geo.spiceCone, spiceMats[i], bx, counterTopY + 0.25, -0.18);
      add(geo.jar, matMap.ceramicCream, bx, counterTopY + 0.29, 0.34);
    }
    // Traditional brass tarazu weighing scale
    add(geo.scaleBase, matMap.brassBright, 0.95, counterTopY + 0.018, -0.18);
    add(geo.scalePillar, matMap.brassBright, 0.95, counterTopY + 0.23, -0.18);
    add(geo.scaleBeam, matMap.brassBright, 0.95, counterTopY + 0.42, -0.18);
    add(geo.scalePan, matMap.brassBright, 0.78, counterTopY + 0.22, -0.18);
    add(geo.scalePan, matMap.brassBright, 1.12, counterTopY + 0.22, -0.18);
  } else if (tpl.archetype === 'sindhi_textile') {
    const clothMats = [matMap.ajrakRed, matMap.indigoBlue, matMap.marigold, matMap.emeraldCloth];
    add(geo.clothRunner, matMap.ajrakRed, 0, counterTopY + 0.012, -0.22);
    for (let i = 0; i < 4; i++) {
      add(geo.fabricBolt, clothMats[i], -0.8 + i * 0.22, counterTopY + 0.09, 0.14, 0, 0, Math.PI / 2 - 0.05);
      add(geo.foldedStack, clothMats[(i + 1) % 4], 0.38 + (i % 2) * 0.44, counterTopY + 0.07 + Math.floor(i / 2) * 0.145, 0.1);
    }
    // Vertical display bolts along back edge
    for (let j = 0; j < 3; j++) {
      add(geo.fabricBolt, clothMats[j], -0.82 + j * 0.32, counterTopY + 0.31, 0.36);
    }
  } else if (tpl.archetype === 'chai_dry_fruit') {
    add(geo.thaali, matMap.brassBright, -0.78, counterTopY + 0.015, -0.12);
    add(geo.samovar, matMap.brassBright, -0.78, counterTopY + 0.2, -0.12);
    for (let c = 0; c < 3; c++) {
      add(geo.cup, matMap.ceramicCream, -0.45 + c * 0.1, counterTopY + 0.035, -0.25);
    }
    const nutMats = [matMap.almond, matMap.pistachio, matMap.dates];
    for (let i = 0; i < 3; i++) {
      const cx = 0.08 + i * 0.44;
      add(geo.crate, heritageMats.gothicTimberLouver, cx, counterTopY + 0.09, -0.05);
      add(geo.spiceCone, nutMats[i], cx, counterTopY + 0.24, -0.05, 0, 0, 0);
    }
    add(geo.sack, matMap.burlap, 0.85, counterTopY + 0.23, 0.32);
  } else if (tpl.archetype === 'brassware_lanterns') {
    for (let i = 0; i < 3; i++) {
      add(geo.surahi, matMap.brassBright, -0.8 + i * 0.42, counterTopY, 0.18 - (i % 2) * 0.2);
    }
    add(geo.thaali, matMap.brassBright, 0.45, counterTopY + 0.015, -0.14);
    add(geo.thaali, matMap.brassBright, 0.78, counterTopY + 0.21, 0.3, Math.PI / 2 - 0.15, 0, 0);
    add(geo.chainRod, heritageMats.wroughtIron, 0.1, counterTopY + 1.32, 0.42);
    add(geo.miniLantern, matMap.brassBright, 0.1, counterTopY + 1.04, 0.42);
  } else if (tpl.archetype === 'fresh_produce') {
    const prodSets = [matMap.tomato, matMap.mango, matMap.lime, matMap.eggplant, matMap.onion];
    for (let i = 0; i < 4; i++) {
      const cx = -0.82 + i * 0.54;
      add(geo.crate, heritageMats.gothicTimberLouver, cx, counterTopY + 0.09, -0.06, -0.14, 0, 0);
      const pm = prodSets[(i + stallIdx) % prodSets.length];
      for (let m = 0; m < 5; m++) {
        add(
          geo.produceMound,
          pm,
          cx - 0.12 + (m % 3) * 0.12,
          counterTopY + 0.2 + (m >= 3 ? 0.06 : 0),
          -0.12 + Math.floor(m / 3) * 0.12,
        );
      }
    }
    add(geo.basket, matMap.wicker, 0.92, 0.08, -0.78);
  } else if (tpl.archetype === 'attar_herbs') {
    const vialMats = [matMap.attarAmber, matMap.attarRose, matMap.attarTeal, matMap.brassBright];
    add(geo.riserShelf, heritageMats.gothicTimberLouver, 0, counterTopY + 0.09, 0.28);
    for (let i = 0; i < 6; i++) {
      const vx = -0.85 + i * 0.34;
      add(geo.attarBottle, vialMats[i % vialMats.length], vx, counterTopY + 0.26, 0.28);
      add(geo.attarStopper, matMap.brassBright, vx, counterTopY + 0.36, 0.28);
    }
    add(geo.thaali, matMap.brassBright, -0.55, counterTopY + 0.015, -0.16);
    for (let j = 0; j < 3; j++) {
      add(geo.jar, matMap.attarAmber, -0.68 + j * 0.14, counterTopY + 0.125, -0.16);
    }
    add(geo.basket, matMap.wicker, 0.52, counterTopY + 0.08, -0.14);
    add(geo.spiceCone, matMap.cardamomGreen, 0.52, counterTopY + 0.23, -0.14);
  } else if (tpl.archetype === 'old_books') {
    const coverMats = [matMap.bookLeather, matMap.bookNavy, matMap.emeraldCloth, matMap.bookParchment];
    for (let s = 0; s < 4; s++) {
      const sx = -0.84 + s * 0.52;
      const heightCount = 2 + ((s + stallIdx) % 3);
      for (let h = 0; h < heightCount; h++) {
        add(
          geo.bookStack,
          coverMats[(s + h) % coverMats.length],
          sx,
          counterTopY + 0.03 + h * 0.062,
          -0.06 + (h % 2) * 0.03,
          0,
          (h - 1) * 0.08,
          0,
        );
      }
    }
    add(geo.riserShelf, heritageMats.gothicTimberLouver, 0, counterTopY + 0.09, 0.34);
    add(geo.foldedStack, matMap.bookLeather, -0.62, counterTopY + 0.25, 0.34);
    add(geo.foldedStack, matMap.bookNavy, 0.08, counterTopY + 0.25, 0.34);
    add(geo.foldedStack, matMap.bookParchment, 0.68, counterTopY + 0.25, 0.34);
  } else if (tpl.archetype === 'bakery_sweets') {
    add(geo.riserShelf, heritageMats.gothicTimberLouver, 0, counterTopY + 0.09, 0.3);
    for (let i = 0; i < 3; i++) {
      const tx = -0.72 + i * 0.7;
      add(geo.cakeTin, matMap.tinCream, tx, counterTopY + 0.22, 0.3);
      add(geo.jar, matMap.pastryGold, tx + 0.22, counterTopY + 0.29, 0.3);
    }
    for (let j = 0; j < 4; j++) {
      add(geo.thaali, matMap.brassBright, -0.82 + j * 0.52, counterTopY + 0.015, -0.14);
      add(geo.foldedStack, matMap.pastryGold, -0.82 + j * 0.52, counterTopY + 0.09, -0.14);
    }
    add(geo.cup, matMap.ceramicCream, 0.92, counterTopY + 0.035, -0.18);
  } else if (tpl.archetype === 'flower_garlands') {
    const flowerMats = [matMap.marigold, matMap.rosePetal, matMap.jasmineWhite];
    for (let i = 0; i < 4; i++) {
      const fx = -0.8 + i * 0.52;
      add(geo.basket, matMap.wicker, fx, counterTopY + 0.08, -0.12);
      add(geo.garlandRing, flowerMats[i % flowerMats.length], fx, counterTopY + 0.19, -0.12, Math.PI / 2 - 0.18, 0, 0);
      add(geo.garlandRing, flowerMats[(i + 1) % flowerMats.length], fx, counterTopY + 0.26, -0.12, Math.PI / 2 + 0.12, 0, 0);
    }
    // Draped marigold garlands along rear canopy bar
    for (let g = 0; g < 3; g++) {
      add(geo.garlandRing, flowerMats[g % 2 === 0 ? 0 : 1], -0.68 + g * 0.68, counterTopY + 1.28, 0.43, 0, 0, 0);
    }
    add(geo.matka, matMap.brassBright, 0.88, 0, -0.78);
  } else {
    // pottery_grain
    add(geo.matka, matMap.terracotta, -0.82, counterTopY, 0.12);
    add(geo.matka, matMap.terracotta, -0.34, counterTopY, 0.18);
    for (let k = 0; k < 4; k++) {
      add(geo.cup, matMap.terracotta, 0.12 + (k % 2) * 0.12, counterTopY + 0.035, -0.16 + Math.floor(k / 2) * 0.12);
    }
    add(geo.basket, matMap.wicker, 0.65, counterTopY + 0.08, -0.12);
    add(geo.spiceCone, matMap.ceramicCream, 0.65, counterTopY + 0.23, -0.12);
    add(geo.sack, matMap.burlap, 0.96, counterTopY + 0.23, 0.26);
  }

  return {
    id: `empress_stall_${wingName}_${stallIdx}`,
    wingName,
    wingLabel,
    stallNumber,
    tradeName: tpl.tradeName,
    vendorName: tpl.vendorName,
    archetype: tpl.archetype,
    goods: tpl.goods,
    group,
    worldAnchor,
  };
}
