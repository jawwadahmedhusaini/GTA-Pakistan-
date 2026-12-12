import type {
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedLandUse,
  ProcessedMapDataset,
  ProcessedRoad,
} from '../../map/geospatialTypes';

export type KarachiUrbanTypology =
  | 'historic_saddar_commercial'
  | 'colonial_era_commercial'
  | 'traditional_mixed_use'
  | 'residential_walkup'
  | 'karachi_midrise_apartment'
  | 'modern_commercial_plaza'
  | 'market_shopping_building'
  | 'civic_institutional'
  | 'workshop_industrial'
  | 'neighborhood_mosque';

export type UrbanWallMaterialKey =
  | 'ochreStone'
  | 'warmPlaster'
  | 'terracottaPlaster'
  | 'redBrick'
  | 'modernConcrete'
  | 'mosqueIvory';

export type UrbanWindowStyle =
  | 'arched_colonial'
  | 'ribbon_modern'
  | 'casement_sill'
  | 'louver_shutter'
  | 'industrial_clerestory';

export type UrbanParapetStyle =
  | 'crenellated_historic'
  | 'balustrade_rails'
  | 'stepped_crown'
  | 'low_coping';

export type BuildingHeightSource =
  | 'osm_height'
  | 'osm_levels'
  | 'typology_estimated';

export interface ClassifiedUrbanBuilding {
  building: ProcessedBuilding;
  typology: KarachiUrbanTypology;
  typologyLabel: string;
  floors: number;
  groundFloorHeightMeters: number;
  floorToFloorMeters: number;
  totalHeightMeters: number;
  parapetHeightMeters: number;
  estimated: boolean;
  heightSource: BuildingHeightSource;
  hasStreetShopfront: boolean;
  hasGroundColonnade: boolean;
  hasBalconies: boolean;
  hasRecessedLoggia: boolean;
  hasExteriorStaircase: boolean;
  hasShopAwnings: boolean;
  windowStyle: UrbanWindowStyle;
  parapetStyle: UrbanParapetStyle;
  wallMaterialKey: UrbanWallMaterialKey;
  tintRgb: [number, number, number];
  shutterTintRgb: [number, number, number];
  awningTintRgb: [number, number, number];
  nearestArterialDistMeters: number;
}

const TYPOLOGY_LABELS: Record<KarachiUrbanTypology, string> = {
  historic_saddar_commercial: 'Historic Saddar Commercial',
  colonial_era_commercial: 'Colonial-Era Commercial',
  traditional_mixed_use: 'Traditional Mixed-Use',
  residential_walkup: 'Residential Walk-Up',
  karachi_midrise_apartment: 'Mid-Rise Pakistani Apartment',
  modern_commercial_plaza: 'Modern Commercial Plaza',
  market_shopping_building: 'Market / Shopping Building',
  civic_institutional: 'Civic / Institutional Building',
  workshop_industrial: 'Workshop / Industrial Structure',
  neighborhood_mosque: 'Mosque / Religious Architecture',
};

export function hashOsmId(osmId: string, salt: number = 0): number {
  let h = (2166136261 ^ salt) | 0;
  for (let i = 0; i < osmId.length; i++) {
    h ^= osmId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

interface IndexedRoadSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  isMajorCorridor: boolean;
  corridorName: string;
}

export class RoadContextIndex {
  private readonly cellSize = 60;
  private readonly buckets = new Map<string, IndexedRoadSegment[]>();

  constructor(roads: ProcessedRoad[]) {
    for (const road of roads) {
      if (!road.geometryValid || road.pointsLocal.length < 2) continue;
      const cls = road.highwayClass;
      const isMajor =
        cls === 'trunk' ||
        cls === 'trunk_link' ||
        cls === 'primary' ||
        cls === 'primary_link' ||
        cls === 'secondary' ||
        cls === 'secondary_link';
      const corridorName = (road.name ?? '').toLowerCase();

      for (let i = 0; i < road.pointsLocal.length - 1; i++) {
        const a = road.pointsLocal[i];
        const b = road.pointsLocal[i + 1];
        const seg: IndexedRoadSegment = {
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          isMajorCorridor: isMajor,
          corridorName,
        };
        const minCx = Math.floor(Math.min(a.x, b.x) / this.cellSize) - 1;
        const maxCx = Math.floor(Math.max(a.x, b.x) / this.cellSize) + 1;
        const minCz = Math.floor(Math.min(a.z, b.z) / this.cellSize) - 1;
        const maxCz = Math.floor(Math.max(a.z, b.z) / this.cellSize) + 1;
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const key = `${cx}:${cz}`;
            let arr = this.buckets.get(key);
            if (!arr) {
              arr = [];
              this.buckets.set(key, arr);
            }
            arr.push(seg);
          }
        }
      }
    }
  }

  public sampleNearest(pt: LocalPoint2D): {
    nearestRoadDist: number;
    nearestMajorDist: number;
    nearHistoricCorridor: boolean;
  } {
    const cx = Math.floor(pt.x / this.cellSize);
    const cz = Math.floor(pt.z / this.cellSize);

    let nearestRoadDistSq = Infinity;
    let nearestMajorDistSq = Infinity;
    let nearHistoricCorridor = false;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.buckets.get(`${cx + dx}:${cz + dz}`);
        if (!arr) continue;
        for (const seg of arr) {
          const dSq = pointToSegmentDistSq(pt.x, pt.z, seg.ax, seg.az, seg.bx, seg.bz);
          if (dSq < nearestRoadDistSq) {
            nearestRoadDistSq = dSq;
          }
          if (seg.isMajorCorridor && dSq < nearestMajorDistSq) {
            nearestMajorDistSq = dSq;
            if (
              dSq < 58 * 58 &&
              (seg.corridorName.includes('jinnah') ||
                seg.corridorName.includes('liaquat') ||
                seg.corridorName.includes('zaibunnisa') ||
                seg.corridorName.includes('haroon') ||
                seg.corridorName.includes('preedy'))
            ) {
              nearHistoricCorridor = true;
            }
          }
        }
      }
    }

    return {
      nearestRoadDist: Number.isFinite(nearestRoadDistSq)
        ? Math.sqrt(nearestRoadDistSq)
        : 200,
      nearestMajorDist: Number.isFinite(nearestMajorDistSq)
        ? Math.sqrt(nearestMajorDistSq)
        : 250,
      nearHistoricCorridor,
    };
  }
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

function pointInRing(pt: LocalPoint2D, ring: LocalPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > pt.z !== zj > pt.z &&
      pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export class LandUseContextIndex {
  private readonly zones: Array<{
    category: ProcessedLandUse['category'];
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    ring: LocalPoint2D[];
  }> = [];

  constructor(landUse: ProcessedLandUse[]) {
    for (const lu of landUse) {
      if (!lu.isClosedPolygon || lu.pointsLocal.length < 3) continue;
      if (
        lu.category !== 'commercial' &&
        lu.category !== 'residential' &&
        lu.category !== 'retail' &&
        lu.category !== 'civic' &&
        lu.category !== 'industrial'
      ) {
        continue;
      }
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const p of lu.pointsLocal) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      this.zones.push({
        category: lu.category,
        minX,
        maxX,
        minZ,
        maxZ,
        ring: lu.pointsLocal,
      });
    }
  }

  public classifyZoneAt(pt: LocalPoint2D): ProcessedLandUse['category'] | null {
    for (const z of this.zones) {
      if (pt.x < z.minX || pt.x > z.maxX || pt.z < z.minZ || pt.z > z.maxZ) {
        continue;
      }
      if (pointInRing(pt, z.ring)) {
        return z.category;
      }
    }
    return null;
  }
}

export function classifyKarachiBuilding(
  building: ProcessedBuilding,
  roadIndex?: RoadContextIndex,
  landUseIndex?: LandUseContextIndex,
): ClassifiedUrbanBuilding | null {
  if (!building.geometryValid || building.footprintLocal.length < 3) {
    return null;
  }
  const bTag = (building.tags.building ?? '').toLowerCase();
  if (bTag === 'no' || building.areaSqMeters < 5) {
    return null;
  }

  const h1 = hashOsmId(building.osmId, 11);
  const h2 = hashOsmId(building.osmId, 37);
  const h3 = hashOsmId(building.osmId, 79);

  const nameLower = (building.name ?? '').toLowerCase();
  const streetLower = (building.tags['addr:street'] ?? '').toLowerCase();
  const amenity = (building.tags.amenity ?? '').toLowerCase();
  const shop = (building.tags.shop ?? '').toLowerCase();
  const office = (building.tags.office ?? '').toLowerCase();
  const tourism = (building.tags.tourism ?? '').toLowerCase();

  const roadCtx = roadIndex
    ? roadIndex.sampleNearest(building.centroidLocal)
    : { nearestRoadDist: 30, nearestMajorDist: 90, nearHistoricCorridor: false };
  const landUseCat = landUseIndex
    ? landUseIndex.classifyZoneAt(building.centroidLocal)
    : null;

  const distOrigin = Math.hypot(
    building.centroidLocal.x,
    building.centroidLocal.z,
  );
  const inHistoricCore = distOrigin <= 460 || roadCtx.nearHistoricCorridor;
  const nearArterial = roadCtx.nearestMajorDist <= 42;
  const area = building.areaSqMeters;

  // Parse non-standard `level` tag only as soft fallback hint, never claiming verified `building:levels`
  const rawLevels =
    building.levels && building.levels > 0
      ? Math.min(28, Math.round(building.levels))
      : null;

  const religion = (building.tags.religion ?? '').toLowerCase();
  const isNonMuslimWorship =
    religion === 'christian' ||
    religion === 'hindu' ||
    religion === 'zoroastrian' ||
    religion === 'parsi' ||
    religion === 'sikh' ||
    bTag === 'church' ||
    bTag === 'cathedral' ||
    bTag === 'temple' ||
    nameLower.includes('church') ||
    nameLower.includes('cathedral') ||
    nameLower.includes('shrine') ||
    nameLower.includes('temple') ||
    nameLower.includes('fire temple');

  const isMuslimMosque =
    !isNonMuslimWorship &&
    (religion === 'muslim' ||
      bTag === 'mosque' ||
      nameLower.includes('masjid') ||
      nameLower.includes('mosque') ||
      nameLower.includes('imambargah') ||
      nameLower.includes('jamaat khana'));

  const isExplicitMarket =
    bTag === 'retail' ||
    shop === 'mall' ||
    shop === 'department_store' ||
    shop === 'supermarket' ||
    amenity === 'marketplace' ||
    nameLower.includes('market') ||
    nameLower.includes('bazaar') ||
    nameLower.includes('bazar') ||
    nameLower.includes('shopping') ||
    nameLower.includes('arcade');

  const isWorkshopTag =
    bTag === 'industrial' ||
    bTag === 'warehouse' ||
    bTag === 'garage' ||
    bTag === 'shed' ||
    bTag === 'service' ||
    bTag === 'ruins' ||
    amenity === 'fuel' ||
    landUseCat === 'industrial' ||
    nameLower.includes('workshop') ||
    nameLower.includes('autos') ||
    nameLower.includes('motors') ||
    nameLower.includes('press') ||
    nameLower.includes('godown');

  // 1. 10-Archetype Typology Selection Grounded in OSM & Saddar Urban Morphology
  let typology: KarachiUrbanTypology;

  if (isMuslimMosque) {
    typology = 'neighborhood_mosque';
  } else if (
    isNonMuslimWorship ||
    building.category === 'school' ||
    building.category === 'college' ||
    building.category === 'public_building' ||
    bTag === 'hospital' ||
    bTag === 'school' ||
    bTag === 'college' ||
    bTag === 'civic' ||
    bTag === 'public' ||
    amenity === 'place_of_worship' ||
    amenity === 'school' ||
    amenity === 'college' ||
    amenity === 'hospital' ||
    amenity === 'clinic' ||
    amenity === 'police' ||
    amenity === 'post_office' ||
    building.tags.military === 'barracks' ||
    landUseCat === 'civic' ||
    nameLower.includes('school') ||
    nameLower.includes('college') ||
    nameLower.includes('hospital') ||
    nameLower.includes('court') ||
    nameLower.includes('barracks')
  ) {
    typology = 'civic_institutional';
  } else if (isWorkshopTag || (area < 95 && !nearArterial && !inHistoricCore)) {
    typology = 'workshop_industrial';
  } else if (
    isExplicitMarket ||
    (nearArterial && area >= 440 && (rawLevels === null || rawLevels <= 3) && h1 > 0.45 && h1 < 0.72)
  ) {
    typology = 'market_shopping_building';
  } else if (
    bTag === 'apartments' ||
    building.category === 'modern_apartment' ||
    nameLower.includes('apartment') ||
    nameLower.includes('residency') ||
    nameLower.includes('towers') ||
    nameLower.includes('height') ||
    (landUseCat === 'residential' && area >= 270 && !nearArterial) ||
    (rawLevels !== null && rawLevels >= 4 && !Boolean(shop) && !Boolean(office) && bTag !== 'commercial')
  ) {
    typology = 'karachi_midrise_apartment';
  } else if (
    building.category === 'commercial' ||
    building.category === 'shop' ||
    bTag === 'commercial' ||
    Boolean(shop) ||
    Boolean(office) ||
    nameLower.includes('plaza') ||
    nameLower.includes('centre') ||
    nameLower.includes('center') ||
    nameLower.includes('bank') ||
    nameLower.includes('tower') ||
    (tourism === 'hotel' && area >= 320) ||
    (rawLevels !== null && rawLevels >= 5) ||
    (nearArterial && area >= 540)
  ) {
    if (inHistoricCore && (rawLevels === null || rawLevels <= 4) && area >= 380 && h1 < 0.34) {
      typology = 'colonial_era_commercial';
    } else if (
      inHistoricCore &&
      (rawLevels === null || rawLevels <= 4) &&
      (streetLower.includes('jinnah') ||
        streetLower.includes('liaquat') ||
        streetLower.includes('zaibunnisa') ||
        streetLower.includes('preedy') ||
        h1 < 0.56)
    ) {
      typology = 'historic_saddar_commercial';
    } else if ((rawLevels === null || rawLevels <= 3) && h2 > 0.7) {
      typology = 'market_shopping_building';
    } else {
      typology = 'modern_commercial_plaza';
    }
  } else if (bTag === 'house' || bTag === 'residential' || (landUseCat === 'residential' && area < 270)) {
    typology = 'residential_walkup';
  } else if (inHistoricCore && area >= 420 && (roadCtx.nearestMajorDist < 65 || h1 < 0.28)) {
    typology = 'colonial_era_commercial';
  } else if (inHistoricCore && area >= 175 && (roadCtx.nearestRoadDist < 26 || h1 < 0.48)) {
    typology = 'historic_saddar_commercial';
  } else if (area < 130) {
    typology = h1 < 0.42 ? 'workshop_industrial' : roadCtx.nearestRoadDist < 18 ? 'traditional_mixed_use' : 'residential_walkup';
  } else if (area >= 480 && h1 > 0.62) {
    typology = 'karachi_midrise_apartment';
  } else if (roadCtx.nearestRoadDist < 22 && h2 < 0.62) {
    typology = 'traditional_mixed_use';
  } else {
    typology = 'residential_walkup';
  }

  // 2. Honest Height Provenance & Archetype-Distinct Floor Proportions
  let heightSource: BuildingHeightSource = 'typology_estimated';
  let estimated = true;
  let floors = 2;
  let groundFloorHeightMeters = 3.6;
  let floorToFloorMeters = 3.2;
  let parapetHeightMeters = 0.8;
  let totalHeightMeters = 7.6;

  switch (typology) {
    case 'colonial_era_commercial':
      groundFloorHeightMeters = 4.5;
      floorToFloorMeters = 3.9;
      parapetHeightMeters = 1.15;
      break;
    case 'historic_saddar_commercial':
      groundFloorHeightMeters = 4.15;
      floorToFloorMeters = 3.55;
      parapetHeightMeters = 1.0;
      break;
    case 'modern_commercial_plaza':
      groundFloorHeightMeters = 4.4;
      floorToFloorMeters = 3.45;
      parapetHeightMeters = 1.05;
      break;
    case 'market_shopping_building':
      groundFloorHeightMeters = 4.25;
      floorToFloorMeters = 3.35;
      parapetHeightMeters = 0.9;
      break;
    case 'traditional_mixed_use':
      groundFloorHeightMeters = 3.7;
      floorToFloorMeters = 3.15;
      parapetHeightMeters = 0.82;
      break;
    case 'residential_walkup':
      groundFloorHeightMeters = 3.2;
      floorToFloorMeters = 2.95;
      parapetHeightMeters = 0.72;
      break;
    case 'karachi_midrise_apartment':
      groundFloorHeightMeters = 3.45;
      floorToFloorMeters = 3.1;
      parapetHeightMeters = 0.88;
      break;
    case 'civic_institutional':
      groundFloorHeightMeters = 4.3;
      floorToFloorMeters = 3.75;
      parapetHeightMeters = 1.02;
      break;
    case 'workshop_industrial':
      groundFloorHeightMeters = 3.85;
      floorToFloorMeters = 3.15;
      parapetHeightMeters = 0.45;
      break;
    case 'neighborhood_mosque':
      groundFloorHeightMeters = 4.7;
      floorToFloorMeters = 3.6;
      parapetHeightMeters = 1.05;
      break;
  }

  if (building.heightKnown && building.heightMeters && building.heightMeters > 2) {
    heightSource = 'osm_height';
    estimated = false;
    totalHeightMeters = Math.max(3.4, building.heightMeters);
    floors = Math.max(
      1,
      Math.round(
        1 +
          Math.max(0, totalHeightMeters - groundFloorHeightMeters) /
            floorToFloorMeters,
      ),
    );
  } else if (rawLevels !== null) {
    heightSource = 'osm_levels';
    estimated = false;
    floors = rawLevels;
    totalHeightMeters =
      groundFloorHeightMeters +
      Math.max(0, floors - 1) * floorToFloorMeters;
  } else {
    heightSource = 'typology_estimated';
    estimated = true;
    floors = estimateKarachiTypologyFloors(
      typology,
      area,
      nearArterial,
      inHistoricCore,
      h2,
    );
    totalHeightMeters =
      groundFloorHeightMeters +
      Math.max(0, floors - 1) * floorToFloorMeters;
  }

  // 3. Facade Material & Subtle Per-Building Weathering Tint
  let wallMaterialKey: UrbanWallMaterialKey = 'warmPlaster';
  switch (typology) {
    case 'neighborhood_mosque':
      wallMaterialKey = 'mosqueIvory';
      break;
    case 'colonial_era_commercial':
      wallMaterialKey = h1 < 0.68 ? 'ochreStone' : h1 < 0.86 ? 'redBrick' : 'warmPlaster';
      break;
    case 'historic_saddar_commercial':
      wallMaterialKey = h1 < 0.64 ? 'ochreStone' : h1 < 0.88 ? 'warmPlaster' : 'terracottaPlaster';
      break;
    case 'modern_commercial_plaza':
      wallMaterialKey = h1 < 0.62 ? 'modernConcrete' : h1 < 0.86 ? 'warmPlaster' : 'terracottaPlaster';
      break;
    case 'market_shopping_building':
      wallMaterialKey = h1 < 0.45 ? 'warmPlaster' : h1 < 0.78 ? 'terracottaPlaster' : 'modernConcrete';
      break;
    case 'civic_institutional':
      wallMaterialKey = h1 < 0.48 ? 'ochreStone' : h1 < 0.78 ? 'redBrick' : 'warmPlaster';
      break;
    case 'karachi_midrise_apartment':
      wallMaterialKey = h1 < 0.44 ? 'warmPlaster' : h1 < 0.76 ? 'modernConcrete' : 'terracottaPlaster';
      break;
    case 'workshop_industrial':
      wallMaterialKey = h1 < 0.42 ? 'redBrick' : h1 < 0.76 ? 'modernConcrete' : 'terracottaPlaster';
      break;
    case 'residential_walkup':
      wallMaterialKey = h1 < 0.48 ? 'warmPlaster' : h1 < 0.78 ? 'terracottaPlaster' : 'redBrick';
      break;
    case 'traditional_mixed_use':
    default:
      wallMaterialKey =
        h1 < 0.42
          ? 'warmPlaster'
          : h1 < 0.72
            ? 'terracottaPlaster'
            : h1 < 0.9
              ? 'ochreStone'
              : 'modernConcrete';
      break;
  }

  // Subtle +/- 8% warm/cool sun-bleach variation so neighboring buildings feel individually aged
  const shade = 0.9 + h3 * 0.14;
  const warmthShift = (h2 - 0.5) * 0.055;
  const tintRgb: [number, number, number] = [
    Math.min(1.04, shade + warmthShift),
    shade,
    Math.max(0.83, shade - warmthShift * 0.8),
  ];

  // Authentic Karachi bazaar rolling shutter palettes (teal green, steel grey, deep navy, rust ochre)
  const shutterSwatches: Array<[number, number, number]> = [
    [0.42, 0.56, 0.52], // Karachi shopfront weathered teal
    [0.54, 0.56, 0.58], // Galvanized steel grey
    [0.36, 0.44, 0.56], // Saddar slate blue
    [0.62, 0.48, 0.36], // Aged bazaar ochre-brown
    [0.48, 0.53, 0.43], // Olive utility shutter
  ];
  const shutterTintRgb =
    shutterSwatches[Math.floor(h2 * shutterSwatches.length) % shutterSwatches.length];

  const awningSwatches: Array<[number, number, number]> = [
    [0.72, 0.24, 0.2], // Crimson Saddar bazaar stripe
    [0.16, 0.48, 0.38], // Emerald tea/pharmacy awning
    [0.18, 0.38, 0.62], // Navy electronics canopy
    [0.78, 0.54, 0.22], // Ochre cloth awning
  ];
  const awningTintRgb =
    awningSwatches[Math.floor(h3 * awningSwatches.length) % awningSwatches.length];

  const hasStreetShopfront =
    typology === 'historic_saddar_commercial' ||
    typology === 'colonial_era_commercial' ||
    typology === 'modern_commercial_plaza' ||
    typology === 'market_shopping_building' ||
    typology === 'traditional_mixed_use' ||
    (typology === 'workshop_industrial' && roadCtx.nearestRoadDist <= 30);

  const hasGroundColonnade =
    typology === 'colonial_era_commercial' ||
    typology === 'market_shopping_building' ||
    (typology === 'historic_saddar_commercial' && area >= 220);

  const hasBalconies =
    floors >= 2 &&
    (typology === 'karachi_midrise_apartment' ||
      typology === 'traditional_mixed_use' ||
      typology === 'historic_saddar_commercial' ||
      typology === 'residential_walkup');

  const hasRecessedLoggia =
    floors >= 2 &&
    (typology === 'colonial_era_commercial' ||
      (typology === 'karachi_midrise_apartment' && area >= 340));

  const hasExteriorStaircase =
    floors >= 2 &&
    floors <= 4 &&
    (typology === 'residential_walkup' ||
      (typology === 'traditional_mixed_use' && h3 > 0.45));

  const hasShopAwnings =
    hasStreetShopfront &&
    (typology === 'market_shopping_building' ||
      typology === 'historic_saddar_commercial' ||
      (typology === 'traditional_mixed_use' && h2 > 0.38));

  const windowStyle: UrbanWindowStyle =
    typology === 'colonial_era_commercial' ||
    typology === 'civic_institutional' ||
    typology === 'neighborhood_mosque'
      ? 'arched_colonial'
      : typology === 'historic_saddar_commercial'
        ? 'louver_shutter'
        : typology === 'modern_commercial_plaza'
          ? 'ribbon_modern'
          : typology === 'workshop_industrial'
            ? 'industrial_clerestory'
            : 'casement_sill';

  const parapetStyle: UrbanParapetStyle =
    typology === 'neighborhood_mosque' ||
    typology === 'colonial_era_commercial' ||
    typology === 'historic_saddar_commercial'
      ? 'crenellated_historic'
      : typology === 'karachi_midrise_apartment' ||
          typology === 'residential_walkup' ||
          typology === 'civic_institutional'
        ? h2 > 0.45
          ? 'balustrade_rails'
          : 'crenellated_historic'
        : typology === 'modern_commercial_plaza' || typology === 'market_shopping_building'
          ? 'stepped_crown'
          : 'low_coping';

  return {
    building,
    typology,
    typologyLabel: TYPOLOGY_LABELS[typology],
    floors,
    groundFloorHeightMeters,
    floorToFloorMeters,
    totalHeightMeters,
    parapetHeightMeters,
    estimated,
    heightSource,
    hasStreetShopfront,
    hasGroundColonnade,
    hasBalconies,
    hasRecessedLoggia,
    hasExteriorStaircase,
    hasShopAwnings,
    windowStyle,
    parapetStyle,
    wallMaterialKey,
    tintRgb,
    shutterTintRgb,
    awningTintRgb,
    nearestArterialDistMeters: roadCtx.nearestMajorDist,
  };
}

function estimateKarachiTypologyFloors(
  typology: KarachiUrbanTypology,
  areaSqMeters: number,
  nearArterial: boolean,
  inHistoricCore: boolean,
  rand: number,
): number {
  switch (typology) {
    case 'modern_commercial_plaza': {
      if (areaSqMeters >= 1400) return 6 + Math.floor(rand * 4); // 6-9 floors
      if (areaSqMeters >= 600) return 4 + Math.floor(rand * 3); // 4-6 floors
      return 3 + Math.floor(rand * 3); // 3-5 floors
    }
    case 'karachi_midrise_apartment': {
      if (areaSqMeters >= 850) return 5 + Math.floor(rand * 3); // 5-7 floors
      return 4 + Math.floor(rand * 2); // 4-5 floors
    }
    case 'colonial_era_commercial': {
      return areaSqMeters >= 700 ? 3 + (rand > 0.5 ? 1 : 0) : 2 + (rand > 0.3 ? 1 : 0);
    }
    case 'historic_saddar_commercial': {
      return areaSqMeters >= 420 || nearArterial
        ? 3 + (rand > 0.5 ? 1 : 0)
        : 2 + (rand > 0.35 ? 1 : 0);
    }
    case 'market_shopping_building': {
      return areaSqMeters >= 900 ? 2 + (rand > 0.55 ? 1 : 0) : 1 + (rand > 0.35 ? 1 : 0);
    }
    case 'civic_institutional': {
      return areaSqMeters >= 1100 ? 3 + (rand > 0.45 ? 1 : 0) : 2 + (rand > 0.55 ? 1 : 0);
    }
    case 'neighborhood_mosque': {
      return areaSqMeters >= 550 ? 2 : 1;
    }
    case 'workshop_industrial': {
      return areaSqMeters >= 110 && rand > 0.72 ? 2 : 1;
    }
    case 'residential_walkup': {
      if (areaSqMeters >= 240) return 2 + (rand > 0.45 ? 1 : 0);
      return 1 + (rand > 0.38 ? 1 : 0);
    }
    case 'traditional_mixed_use':
    default: {
      if (nearArterial && areaSqMeters >= 280) return 3 + (rand > 0.45 ? 1 : 0);
      if (inHistoricCore && areaSqMeters >= 190) return 2 + Math.floor(rand * 2);
      return areaSqMeters >= 150 ? 2 + (rand > 0.6 ? 1 : 0) : 2;
    }
  }
}

export function classifyAllUrbanBuildings(
  dataset: ProcessedMapDataset,
  excludedOsmIds: Set<string>,
): Map<string, ClassifiedUrbanBuilding> {
  const roadIndex = new RoadContextIndex(dataset.roads);
  const landUseIndex = new LandUseContextIndex(dataset.landUse);
  const map = new Map<string, ClassifiedUrbanBuilding>();

  for (const building of dataset.buildings) {
    if (excludedOsmIds.has(building.osmId)) continue;
    const classified = classifyKarachiBuilding(building, roadIndex, landUseIndex);
    if (classified) {
      map.set(building.osmId, classified);
    }
  }

  return map;
}
