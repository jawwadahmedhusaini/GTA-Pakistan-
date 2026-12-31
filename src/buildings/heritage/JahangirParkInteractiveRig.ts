import * as THREE from 'three';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import type {
  EmpressBenchRig,
  EmpressPlaqueRig,
} from './EmpressMarketCourtyardBuilder';
import type { JahangirParkSitePlan, ParkGateSpec } from './JahangirParkSiteData';
import type { SabilTapAnchor } from './JahangirRichDetailsBuilder';

export interface JahangirTapRig {
  id: string;
  label: string;
  group: THREE.Group;
  waterStream: THREE.Mesh;
  worldAnchor: { x: number; y: number; z: number };
  defaultOn: boolean;
  isOn: () => boolean;
  setOn: (on: boolean) => void;
}

export interface JahangirSwitchRig {
  id: string;
  label: string;
  openPrompt: string;
  closePrompt: string;
  group: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  defaultOn: boolean;
  isOn: () => boolean;
  setOn: (on: boolean) => void;
}

export interface JahangirBirdFeedRig {
  id: string;
  label: string;
  prompt: string;
  message: string;
  group: THREE.Group;
  worldAnchor: { x: number; y: number; z: number };
  trigger: () => void;
}

export interface JahangirParkInteractiveRig {
  seats: EmpressBenchRig[];
  taps: JahangirTapRig[];
  infoBoards: EmpressPlaqueRig[];
  lightSwitch: JahangirSwitchRig;
  pumpSwitch: JahangirSwitchRig;
  birdFeeders: JahangirBirdFeedRig[];
  update: (nightFactor: number, elapsedSeconds: number) => void;
}

export interface JahangirParkInteractiveInputs {
  group: THREE.Group;
  sitePlan: JahangirParkSitePlan;
  mainGate: ParkGateSpec | undefined;
  benchTransforms: Array<{ x: number; z: number; yaw: number }>;
  chessPts: LocalPoint2D[];
  pergolaPts: LocalPoint2D[];
  plaquePts: Array<{ x: number; z: number; yaw: number }>;
  sabilPose: { x: number; z: number; yaw: number } | null;
  sabilTaps: SabilTapAnchor[];
  lotusBasinPt: LocalPoint2D | null;
  kioskTransforms: Array<{ x: number; z: number; yaw: number }>;
  utilityCenter: LocalPoint2D | null;
  aviaryCenter: LocalPoint2D;
  dinosaurCenter: LocalPoint2D | null;
  onTriggerParkBirds: () => void;
  onTriggerAviaryBirds?: () => void;
  applyLightsFactor: (nightFactor: number) => void;
}

function makeAnchorGroup(parent: THREE.Group, name: string, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function makeSeat(
  parent: THREE.Group,
  id: string,
  label: string,
  x: number,
  y: number,
  z: number,
  yaw: number,
  lookDist: number = 6.0,
): EmpressBenchRig {
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  return {
    id,
    label,
    group: makeAnchorGroup(parent, `jp_interact_${id}`, x, y, z),
    seatWorldPos: { x, y: y + 1.15, z },
    lookAtWorldPos: { x: x + fwdX * lookDist, y: y + 1.25, z: z + fwdZ * lookDist },
    standReturnWorldPos: { x: x + fwdX * 1.1, y, z: z + fwdZ * 1.1 },
    worldAnchor: { x, y: y + 0.85, z },
  };
}

function makePlaque(
  parent: THREE.Group,
  spec: {
    id: string;
    eraBadge: string;
    title: string;
    subtitle: string;
    body: string[];
    facts: Array<{ label: string; value: string }>;
    x: number;
    y: number;
    z: number;
  },
): EmpressPlaqueRig {
  return {
    id: spec.id,
    eraBadge: spec.eraBadge,
    title: spec.title,
    subtitle: spec.subtitle,
    body: spec.body,
    facts: spec.facts,
    group: makeAnchorGroup(parent, `jp_interact_${spec.id}`, spec.x, spec.y, spec.z),
    worldAnchor: { x: spec.x, y: spec.y, z: spec.z },
  };
}

/**
 * Builds the complete zero-draw-call-overhead interactive rig for Jahangir Park:
 * - All 18 park benches + 6 stone chess tables + 2 pergola seating spots (26 sittable spots)
 * - 4 toggleable R.O. Drinking Water Sabil taps with animated pouring water streams
 * - Master Park Lighting Switch (Victorian lamps, high-mast floodlights, pergola festoons & Sabil glow)
 * - Garden Irrigation & Sabil Water Pump Switch
 * - 16 readable heritage & attraction plaques (Gate, Mackenzie Pavilion, Bird Aviary, Dinosaur Garden,
 *   Amphitheatre, Lotus Basin, R.O. Sabil, 3 Engraved Brass Lecterns, 3 Vendor Kiosks w/ menus, Utility Room, 2 Pergolas)
 * - Interactive Feed Park Pigeons & Call Aviary Birds triggers
 */
export function buildJahangirParkInteractiveRig(
  inputs: JahangirParkInteractiveInputs,
): JahangirParkInteractiveRig {
  const {
    group,
    sitePlan,
    mainGate,
    benchTransforms,
    chessPts,
    pergolaPts,
    plaquePts,
    sabilPose,
    sabilTaps,
    lotusBasinPt,
    kioskTransforms,
    utilityCenter,
    aviaryCenter,
    dinosaurCenter,
    onTriggerParkBirds,
    onTriggerAviaryBirds,
    applyLightsFactor,
  } = inputs;

  const seats: EmpressBenchRig[] = [];
  const taps: JahangirTapRig[] = [];
  const infoBoards: EmpressPlaqueRig[] = [];
  const birdFeeders: JahangirBirdFeedRig[] = [];

  // 1. All 18 teak slatted park benches
  benchTransforms.forEach((b, i) => {
    seats.push(
      makeSeat(group, `jehangir_bench_${i}`, `Park Bench #${i + 1}`, b.x, 0.24, b.z, b.yaw, 7.5),
    );
  });

  // 2. All 6 inlaid marble chess / ludo tables
  chessPts.forEach((c, i) => {
    const yaw = Math.atan2(sitePlan.mackenzieCenter.x - c.x, sitePlan.mackenzieCenter.z - c.z);
    seats.push(
      makeSeat(group, `jehangir_chess_${i}`, `Marble Chess & Ludo Table #${i + 1}`, c.x + 0.85, 0.24, c.z, yaw, 2.2),
    );
  });

  // 3. Twin bougainvillea pergola seating spots
  pergolaPts.forEach((p, i) => {
    const yaw = Math.atan2(sitePlan.mackenzieCenter.x - p.x, sitePlan.mackenzieCenter.z - p.z);
    seats.push(
      makeSeat(group, `jehangir_pergola_seat_${i}`, `Bougainvillea Pergola #${i + 1}`, p.x, 0.24, p.z, yaw, 8.5),
    );
  });

  // 4. Pump & Sabil Water State + 4 toggleable R.O. Sabil drinking water taps
  let pumpOn = true;
  const tapStates = sabilTaps.map(() => false);
  const syncTapVisibility = () => {
    sabilTaps.forEach((t, idx) => {
      t.waterStream.visible = pumpOn && tapStates[idx];
    });
  };
  sabilTaps.forEach((t, idx) => {
    taps.push({
      id: t.id,
      label: t.label,
      group: makeAnchorGroup(group, `jp_interact_${t.id}`, t.worldAnchor.x, t.worldAnchor.y, t.worldAnchor.z),
      waterStream: t.waterStream,
      worldAnchor: t.worldAnchor,
      defaultOn: false,
      isOn: () => tapStates[idx],
      setOn: (on: boolean) => {
        tapStates[idx] = on;
        syncTapVisibility();
      },
    });
  });

  // 5. Master Park Lights Switch (Victorian lamps, high-masts, festoons, Sabil glow)
  let lightsManualOverride: boolean | null = null;
  let lastNightFactor = 0;
  const lightPos = mainGate
    ? {
        x: mainGate.center.x - mainGate.outX * 4.5 + mainGate.outZ * 4.2,
        y: 1.45,
        z: mainGate.center.z - mainGate.outZ * 4.5 - mainGate.outX * 4.2,
      }
    : { x: sitePlan.mackenzieCenter.x + 8.5, y: 1.45, z: sitePlan.mackenzieCenter.z + 2.5 };
  const lightSwitch: JahangirSwitchRig = {
    id: 'jehangir_light_switch',
    label: 'Park Floodlights & Lanterns',
    openPrompt: 'Switch On Park Lights',
    closePrompt: 'Switch Off Park Lights',
    group: makeAnchorGroup(group, 'jp_interact_light_switch', lightPos.x, lightPos.y, lightPos.z),
    worldAnchor: lightPos,
    defaultOn: true,
    isOn: () => lightsManualOverride ?? lastNightFactor > 0.2,
    setOn: (on: boolean) => {
      lightsManualOverride = on;
      applyLightsFactor(on ? 1.0 : 0.0);
    },
  };

  // 6. Garden Irrigation & R.O. Sabil Pump Switch
  const pumpPos = utilityCenter
    ? { x: utilityCenter.x, y: 1.45, z: utilityCenter.z + 2.6 }
    : sabilPose
      ? { x: sabilPose.x + 1.8, y: 1.45, z: sabilPose.z }
      : { x: sitePlan.parkFrame.centerX - 18, y: 1.45, z: sitePlan.parkFrame.centerZ - 14 };
  const pumpSwitch: JahangirSwitchRig = {
    id: 'jehangir_pump_switch',
    label: 'R.O. Plant & Irrigation Pump',
    openPrompt: 'Start Water Pump',
    closePrompt: 'Stop Water Pump',
    group: makeAnchorGroup(group, 'jp_interact_pump_switch', pumpPos.x, pumpPos.y, pumpPos.z),
    worldAnchor: pumpPos,
    defaultOn: true,
    isOn: () => pumpOn,
    setOn: (on: boolean) => {
      pumpOn = on;
      syncTapVisibility();
    },
  };

  // 7. Complete Heritage Plaque & Discovery Boards
  if (mainGate) {
    infoBoards.push(
      makePlaque(group, {
        id: 'jehangir_plaque_gate',
        eraBadge: 'EST. 1883 • NAUROZE 1893',
        title: 'Jahangir Park (Behram Bagh)',
        subtitle: 'Historic Public Garden & Triple-Arch Gate — Saddar, Karachi',
        body: [
          'Donated to the citizens of Karachi in 1883 by Parsi philanthropist Khan Bahadur Behramjee Jehangirjee Rajkotwala and inaugurated on Nauroze in 1893.',
          'For over a century this ~6-acre oasis opposite Empress Market hosted historic club and first-class cricket matches, community gatherings, and quiet reading rooms.',
          'Following the Rs. 200+ million restoration of 2017, the park reopened to families with lush lawns, high-mast lighting, an open-air amphitheatre, a giant walk-in bird aviary, R.O. drinking-water sabils, and playful dinosaur sculptures.',
        ],
        facts: [
          { label: 'Founded', value: '1883 (Opened 1893)' },
          { label: 'Benefactor', value: 'Behramjee Rajkotwala' },
          { label: 'Area', value: `${Math.round(sitePlan.parkAreaSqMeters).toLocaleString()} m²` },
          { label: 'District', value: 'Saddar, Karachi' },
        ],
        x: mainGate.center.x + mainGate.outX * 2.2,
        y: 1.5,
        z: mainGate.center.z + mainGate.outZ * 2.2,
      }),
    );
  }

  infoBoards.push(
    makePlaque(group, {
      id: 'jehangir_plaque_mackenzie',
      eraBadge: '1920s CRICKET HERITAGE',
      title: 'Mackenzie Pavilion',
      subtitle: 'Central Octagonal Plaza & Historic Cricket Ground',
      body: [
        'Added in the 1920s, the pavilion stood at the heart of the Mackenzie Pavilion cricket grounds where local clubs and touring sides played lively Saddar matches.',
        'Its central octagonal platform connects every herringbone walkway across the park under Neem shade and Victorian lantern light.',
      ],
      facts: [
        { label: 'Era', value: '1920s' },
        { label: 'Setting', value: 'Central Compass Plaza' },
        { label: 'Plan', value: 'Octagonal Open Pavilion' },
        { label: 'Tradition', value: 'Club & First-Class Cricket' },
      ],
      x: sitePlan.mackenzieCenter.x + 7.2,
      y: 1.5,
      z: sitePlan.mackenzieCenter.z,
    }),
  );

  infoBoards.push(
    makePlaque(group, {
      id: 'jehangir_plaque_aviary',
      eraBadge: 'WALK-IN SANCTUARY',
      title: 'Jahangir Park Bird Aviary',
      subtitle: '54 m × 23 m Steel-Truss Mesh Dome & Habitat',
      body: [
        'One of the park’s signature restoration landmarks, this monumental pitched wire-mesh aviary rises nearly 14 metres above the lawns.',
        'Inside live rose-ringed green parakeets, budgerigars, lovebirds, rock pigeons, and sparrows surrounded by multi-branch roosting trees, hanging seed feeders, wooden nesting boxes, and a central stone bathing pond.',
      ],
      facts: [
        { label: 'Footprint', value: '54.3 m × 23.0 m' },
        { label: 'Ridge Height', value: '13.8 m' },
        { label: 'Nesting Boxes', value: '16 Mounted' },
        { label: 'Flock', value: '68 Birds (5 Species)' },
      ],
      x: aviaryCenter.x + 15.0,
      y: 1.5,
      z: aviaryCenter.z + 13.0,
    }),
  );

  if (sitePlan.amphitheatreRing.length >= 3) {
    infoBoards.push(
      makePlaque(group, {
        id: 'jehangir_plaque_amphitheatre',
        eraBadge: '2017 RESTORATION',
        title: 'Open-Air Amphitheatre',
        subtitle: 'Community Stage & Terraced Lawn Seating',
        body: [
          'Built during the 2017 civic revival, this curved terraced amphitheatre hosts school events, cultural evenings, mushairas, and family performances under the Saddar sky.',
        ],
        facts: [
          { label: 'Area', value: `${Math.round(sitePlan.amphitheatreAreaSqMeters).toLocaleString()} m²` },
          { label: 'Seating', value: 'Terraced Grass Tiers' },
          { label: 'Shade', value: 'Curved Steel Pergola' },
        ],
        x: sitePlan.amphitheatreCentroid.x + 14.0,
        y: 1.5,
        z: sitePlan.amphitheatreCentroid.z + 12.0,
      }),
    );
  }

  if (dinosaurCenter) {
    infoBoards.push(
      makePlaque(group, {
        id: 'jehangir_plaque_dinos',
        eraBadge: 'FAMILY ZONE',
        title: 'Prehistoric Sculpture Garden',
        subtitle: 'Life-Sized Dinosaurs, Mammoth & Gorilla Exhibit',
        body: [
          'Installed to bring joy to visiting Karachi families and school groups, this rocky landscaped garden earned Jahangir Park the affectionate nickname “mini Jurassic Park”.',
          'Includes sculpted T-Rex, Triceratops, Brachiosaurus, Stegosaurus, Woolly Mammoth, and Sitting Gorilla surrounded by Ixora blooms and stone kerbs.',
        ],
        facts: [
          { label: 'Sculptures', value: '6 Prehistoric & Wildlife Figures' },
          { label: 'Feature', value: 'Landscaped Rockery & Beds' },
          { label: 'Added', value: '2017 Park Revival' },
        ],
        x: dinosaurCenter.x + 7.5,
        y: 1.5,
        z: dinosaurCenter.z + 7.5,
      }),
    );
  }

  if (sabilPose) {
    infoBoards.push(
      makePlaque(group, {
        id: 'jehangir_plaque_sabil',
        eraBadge: 'PUBLIC R.O. PLANT',
        title: 'Drinking Water Sabil',
        subtitle: 'Sindhi Kashi Tile Pavilion — Clean Filtered Water',
        body: [
          'Two Reverse Osmosis (R.O.) plants were installed during the restoration: one serving safe chilled drinking water directly to Saddar visitors, and another irrigating the park’s mature Neem trees and flower beds.',
          'Clad in hand-patterned blue, teal, and cream glazed Kashi ceramic mosaic tiles. Walk up to any of the four stainless steel taps to turn the water on or off!',
        ],
        facts: [
          { label: 'Tilework', value: 'Sindhi Kashi Glazed Mosaic' },
          { label: 'Taps', value: '4 Interactive Drinking Spouts' },
          { label: 'Service', value: 'Free Public Water' },
        ],
        x: sabilPose.x,
        y: 1.5,
        z: sabilPose.z + 2.4,
      }),
    );
  }

  if (lotusBasinPt) {
    infoBoards.push(
      makePlaque(group, {
        id: 'jehangir_plaque_lotus',
        eraBadge: 'AQUATIC GARDEN',
        title: 'Lotus & Lily Reflecting Basin',
        subtitle: 'Quiet Kashi-Rimmed Pool & Floating Blooms',
        body: [
          'A calm corner oasis ringed with carved Gizri sandstone coping and glazed blue mosaic tiles, shaded by mature trees and topped with floating waxy lotus pads and pink blossoms.',
        ],
        facts: [
          { label: 'Finish', value: 'Sandstone & Kashi Tile' },
          { label: 'Flora', value: '16 Lotus Pads & Blossoms' },
        ],
        x: lotusBasinPt.x + 3.8,
        y: 1.4,
        z: lotusBasinPt.z,
      }),
    );
  }

  // 3 Engraved Brass Lectern Plaques
  plaquePts.forEach((pp, i) => {
    infoBoards.push(
      makePlaque(group, {
        id: `jehangir_lectern_${i}`,
        eraBadge: 'ENGRAVED BRASS PLAQUE',
        title: i === 0 ? 'Behram Bagh — 1883 Dedication' : 'Heritage Precinct Guide',
        subtitle: 'Khan Bahadur Behramjee Jehangirjee Rajkotwala',
        body: [
          '“Donated to the citizens of Karachi by Khan Bahadur Behramjee Jehangirjee Rajkotwala — Historic Cricket Grounds, Opened Nauroze 1893, Restored for Karachi Families.”',
          'Sit on any bench or marble chess table, switch on the Victorian park lights after sunset, try the R.O. Sabil water taps, or feed the flocks around the plaza and Bird Aviary.',
        ],
        facts: [
          { label: 'Benches & Tables', value: `${seats.length} Interactive Spots` },
          { label: 'Water Taps', value: `${taps.length} Working Taps` },
          { label: 'Wildlife', value: '28 Pigeons • 68 Aviary Birds' },
        ],
        x: pp.x,
        y: 1.35,
        z: pp.z,
      }),
    );
  });

  // 3 Heritage Vendor Kiosks with Saddar snack menus!
  const kioskMenus = [
    {
      title: 'Doodh Patti Chai & Bakery Kiosk',
      subtitle: 'Fresh Hot Cardamom Chai & Classic Saddar Snacks',
      body: ['Hot Doodh Patti Chai — Rs. 80', 'Bun Kabab & Mint Chutney — Rs. 150', 'Irani Biscuits & Rusk — Rs. 60', 'Cold Rose Falooda — Rs. 180'],
      facts: [{ label: 'Hours', value: '7:00 AM – 10:30 PM' }, { label: 'Specialty', value: 'Doodh Patti Chai' }],
    },
    {
      title: 'Fresh Lime Soda & Gol Gappay',
      subtitle: 'Chilled Citrus Drinks & Spicy Street Chaat',
      body: ['Fresh Limbu Pani — Rs. 70', 'Kala Namak Soda — Rs. 90', 'Crispy Gol Gappay Plate — Rs. 140', 'Chana Chaat — Rs. 120'],
      facts: [{ label: 'Hours', value: '12:00 PM – 11:00 PM' }, { label: 'Specialty', value: 'Limbu Soda & Chaat' }],
    },
    {
      title: 'Park Popcorn & Corn Cob Stall',
      subtitle: 'Roasted Bhutta, Salted Popcorn & Kids Treats',
      body: ['Charcoal Roasted Bhutta w/ Lime — Rs. 80', 'Butter Popcorn Bucket — Rs. 100', 'Cotton Candy (Guria Ke Baal) — Rs. 70', 'Chilled Water Bottle — Rs. 50'],
      facts: [{ label: 'Hours', value: '3:00 PM – 10:30 PM' }, { label: 'Specialty', value: 'Roasted Bhutta' }],
    },
  ];
  kioskTransforms.forEach((kt, i) => {
    const m = kioskMenus[i % kioskMenus.length];
    infoBoards.push(
      makePlaque(group, {
        id: `jehangir_kiosk_${i}`,
        eraBadge: 'PARK VENDOR KIOSK',
        title: m.title,
        subtitle: m.subtitle,
        body: m.body,
        facts: m.facts,
        x: kt.x,
        y: 1.5,
        z: kt.z + 1.4,
      }),
    );
  });

  if (utilityCenter) {
    infoBoards.push(
      makePlaque(group, {
        id: 'jehangir_utility_room_info',
        eraBadge: 'FACILITIES',
        title: 'Park Utility & Pump Room',
        subtitle: 'Electrical Switchgear, R.O. Filtration & Water Storage',
        body: [
          'Houses the park’s lighting distribution boards, rooftop galvanized water tank, and pumps feeding the drinking-water sabil and lawn irrigation system.',
          'Use the nearby switch to toggle the irrigation and R.O. sabil pump on or off.',
        ],
        facts: [{ label: 'Equipment', value: 'High-Mast Control & R.O. Pumps' }],
        x: utilityCenter.x + 1.6,
        y: 1.5,
        z: utilityCenter.z + 2.2,
      }),
    );
  }

  // 8. Interactive Bird Feeding / Calling Triggers
  birdFeeders.push({
    id: 'jehangir_feed_pigeons',
    label: 'Central Plaza Pigeon Flock',
    prompt: 'Feed Park Pigeons',
    message: 'You tossed grain — 28 doves and pigeons wheel joyfully overhead!',
    group: makeAnchorGroup(
      group,
      'jp_interact_feed_pigeons',
      sitePlan.mackenzieCenter.x - 6.5,
      1.2,
      sitePlan.mackenzieCenter.z + 6.5,
    ),
    worldAnchor: {
      x: sitePlan.mackenzieCenter.x - 6.5,
      y: 1.2,
      z: sitePlan.mackenzieCenter.z + 6.5,
    },
    trigger: onTriggerParkBirds,
  });

  birdFeeders.push({
    id: 'jehangir_feed_aviary',
    label: 'Bird Aviary Sanctuary Flock',
    prompt: 'Call Aviary Birds',
    message: 'Parakeets, budgies, and lovebirds chirp and soar across the steel vault!',
    group: makeAnchorGroup(
      group,
      'jp_interact_feed_aviary',
      aviaryCenter.x + 11.5,
      1.3,
      aviaryCenter.z - 12.5,
    ),
    worldAnchor: {
      x: aviaryCenter.x + 11.5,
      y: 1.3,
      z: aviaryCenter.z - 12.5,
    },
    trigger: () => onTriggerAviaryBirds?.(),
  });

  return {
    seats,
    taps,
    infoBoards,
    lightSwitch,
    pumpSwitch,
    birdFeeders,
    update: (nightFactor: number, elapsedSeconds: number) => {
      lastNightFactor = nightFactor;
      if (lightsManualOverride !== null) {
        applyLightsFactor(lightsManualOverride ? 1.0 : 0.0);
      }
      for (let i = 0; i < sabilTaps.length; i++) {
        if (pumpOn && tapStates[i]) {
          const s = sabilTaps[i].waterStream;
          s.scale.x = 0.85 + Math.sin(elapsedSeconds * 19 + i) * 0.16;
          s.scale.z = 0.85 + Math.cos(elapsedSeconds * 23 + i) * 0.16;
        }
      }
    },
  };
}
