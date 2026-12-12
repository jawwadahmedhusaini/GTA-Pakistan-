import { SADDAR_MAP_CONFIG, type GeoBoundingBoxWgs84 } from '../config/mapConfig.ts';
import type { WorldOriginWgs84 } from '../config/worldConfig.ts';
import {
  HERO_BUILDING_SPECS,
  HERO_LANDMARK_BUILDING_IDS,
  HERO_LANDMARK_LANDUSE_IDS,
} from '../buildings/heritage/heroLandmarkRegistry.ts';
import {
  classifyAllUrbanBuildings,
  type KarachiUrbanTypology,
} from '../buildings/urban/karachiBuildingClassifier.ts';
import {
  localWorldToWgs84,
  utmToWgs84,
  wgs84ToLocalWorld,
  wgs84ToUtm,
} from './coordinates.ts';
import { isPointInsideBounds } from './geometryClipping.ts';
import type {
  BoundaryClippingAuditSummary,
  LocalBounds2D,
  ProcessedMapDataset,
} from './geospatialTypes.ts';
import type { RawSourceFormat } from './overpassQuery.ts';

export const ALL_KARACHI_URBAN_TYPOLOGIES: readonly KarachiUrbanTypology[] = [
  'historic_saddar_commercial',
  'colonial_era_commercial',
  'traditional_mixed_use',
  'residential_walkup',
  'karachi_midrise_apartment',
  'modern_commercial_plaza',
  'market_shopping_building',
  'civic_institutional',
  'workshop_industrial',
  'neighborhood_mosque',
];

export interface PackageFileArtifactDigest {
  role: 'raw_source' | 'processed_dataset' | 'quality_report' | 'source_metadata';
  filename: string;
  byteSize: number;
  sha256: string | null;
}

export interface RawElementBreakdown {
  total: number;
  node: number;
  way: number;
  relation: number;
  other: number;
}

export interface BuildingHeightBreakdown {
  osmHeightTag: number;
  osmLevelsTag: number;
  verifiedSubtotal: number;
  estimatedOrMissing: number;
  total: number;
}

export interface HighwayClassStats {
  highwayClass: string;
  segments: number;
  totalLengthMeters: number;
  oneWayCount: number;
  widthKnownCount: number;
}

export interface ProjectionToleranceBenchmark {
  crs: 'EPSG:32642';
  utmZone: number;
  utmCentralMeridianDeg: number;
  originWgs84: WorldOriginWgs84;
  originUtm: { easting: number; northing: number };
  scaleFactorAtOrigin: number;
  meridianConvergenceDeg: number;
  sampleCount: number;
  utmRoundTripMaxErrorMeters: number;
  utmRoundTripRmsErrorMeters: number;
  utmRoundTripMaxLatLonDeltaDeg: number;
  localRoundTripMaxErrorMeters: number;
  localRoundTripRmsErrorMeters: number;
  storageQuantizationStepMeters: number;
  storedLandmarkSampleCount: number;
  storedLandmarkMaxDeltaMeters: number;
  storedLandmarkRmsDeltaMeters: number;
  accuracyDisclaimer: string;
}

export interface KarachiDataPackageReport {
  packageVersion: '1.0.0';
  generatedAt: string;
  districtId: string;
  districtLabel: string;
  crs: 'EPSG:32642';
  originWgs84: WorldOriginWgs84;
  bboxWgs84: GeoBoundingBoxWgs84;
  playableBoundsLocal: LocalBounds2D | null;
  source: {
    sourceKind: 'overpass' | 'upload' | null;
    format: RawSourceFormat;
    endpointUsed: string | null;
    rawFilename: string | null;
    acquiredAt: string | null;
    processedAt: string;
    schemaVersion: number;
  };
  artifacts: PackageFileArtifactDigest[];
  rawElements: RawElementBreakdown;
  buildings: {
    totalProcessed: number;
    geometryValid: number;
    geometryInvalid: number;
    clippedToBounds: number;
    withInnerCourtyardRings: number;
    buildingsDroppedOutside: number;
    reconciliation: {
      geometryInvalidExcluded: number;
      heroLandmarkExcluded: number;
      heroLandmarkPresentIds: string[];
      heroLandmarkMissingIds: string[];
      skippedBuildingNoCount: number;
      skippedBuildingNoIds: string[];
      skippedDegenerateAreaCount: number;
      skippedDegenerateAreaIds: string[];
      skippedOutOfPlayableBoundsCount: number;
      urbanFabricClassified: number;
      summedTotal: number;
      reconciled: boolean;
    };
    urbanArchetypes: {
      counts: Record<KarachiUrbanTypology, number>;
      sum: number;
      reconciled: boolean;
    };
    heights: {
      urbanFabric: BuildingHeightBreakdown;
      heroLandmarks: BuildingHeightBreakdown & {
        heroDetails: Array<{
          osmId: string;
          label: string;
          heightSource: 'osm_height' | 'osm_levels' | 'hero_estimated';
          heightMeters: number | null;
          levels: number | null;
        }>;
      };
      excludedRecords: BuildingHeightBreakdown;
      overallProcessed: BuildingHeightBreakdown & {
        reconciled: boolean;
        matchesQualityReportMissingCount: boolean;
      };
    };
  };
  roads: {
    totalSegments: number;
    uniqueSourceWays: number;
    clippedSegments: number;
    splitParts: number;
    droppedOutside: number;
    geometryValid: number;
    geometryInvalid: number;
    oneWayCount: number;
    widthKnownCount: number;
    widthMissingCount: number;
    totalLengthMeters: number;
    byHighwayClass: HighwayClassStats[];
    segmentSumReconciled: boolean;
  };
  landUseAndLandmarks: {
    landUseTotal: number;
    landUseClipped: number;
    landUseDroppedOutside: number;
    landUseHeroCompoundIds: string[];
    landUseByCategory: Record<string, number>;
    landmarksTotal: number;
    landmarksDroppedOutside: number;
    landmarksByCategory: Record<string, number>;
  };
  clipping: BoundaryClippingAuditSummary | null;
  projectionBenchmark: ProjectionToleranceBenchmark;
}

export interface DataPackageSourceMetadataInput {
  sourceKind: 'overpass' | 'upload' | null;
  endpointUsed: string | null;
  filename: string | null;
  acquiredAt: string | null;
}

export interface BuildDataPackageParams {
  dataset: ProcessedMapDataset;
  rawContent: string;
  sourceMeta: DataPackageSourceMetadataInput;
  artifacts?: PackageFileArtifactDigest[];
  districtLabel?: string;
  generatedAt?: string;
}

const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;

function roundNum(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function countRawOsmElements(
  rawContent: string,
  format: RawSourceFormat,
): RawElementBreakdown {
  if (format === 'overpass-json') {
    const parsed = JSON.parse(rawContent) as {
      elements?: Array<{ type?: string }>;
    };
    const elements = Array.isArray(parsed.elements) ? parsed.elements : [];
    let node = 0;
    let way = 0;
    let relation = 0;
    let other = 0;
    for (const el of elements) {
      if (el.type === 'node') node += 1;
      else if (el.type === 'way') way += 1;
      else if (el.type === 'relation') relation += 1;
      else other += 1;
    }
    return { total: elements.length, node, way, relation, other };
  }

  if (format === 'geojson') {
    const parsed = JSON.parse(rawContent) as {
      type?: string;
      features?: unknown[];
    };
    const count = Array.isArray(parsed.features)
      ? parsed.features.length
      : parsed.type === 'Feature'
        ? 1
        : 0;
    return { total: count, node: 0, way: 0, relation: 0, other: count };
  }

  const nodes = (rawContent.match(/<node\b/g) ?? []).length;
  const ways = (rawContent.match(/<way\b/g) ?? []).length;
  const relations = (rawContent.match(/<relation\b/g) ?? []).length;
  return {
    total: nodes + ways + relations,
    node: nodes,
    way: ways,
    relation: relations,
    other: 0,
  };
}

/**
 * Empirically evaluates forward/inverse numerical tolerances of the WGS84 <-> EPSG:32642 (UTM 42N)
 * <-> local Three.js coordinate solver over origin, bounding box corners, and dataset vertices.
 */
export function computeProjectionToleranceBenchmark(
  dataset: ProcessedMapDataset,
): ProjectionToleranceBenchmark {
  const { originWgs84, bboxWgs84 } = dataset.metadata;
  const zone = originWgs84.utmZone;
  const hemisphere = originWgs84.hemisphere;
  const centralMeridianDeg = (zone - 1) * 6 - 180 + 3;
  const originUtm = wgs84ToUtm(originWgs84.lat, originWgs84.lon, zone);

  const latRad = (originWgs84.lat * Math.PI) / 180;
  const lonDeltaRad = ((originWgs84.lon - centralMeridianDeg) * Math.PI) / 180;
  const cosLat = Math.cos(latRad);
  const sinLat = Math.sin(latRad);
  const convergenceRad = Math.atan(Math.tan(lonDeltaRad) * sinLat);
  const scaleFactorAtOrigin =
    UTM_K0 *
    (1 +
      ((lonDeltaRad * lonDeltaRad * cosLat * cosLat) / 2) *
        (1 + WGS84_EP2 * cosLat * cosLat));

  const samples: Array<{ lat: number; lon: number }> = [
    { lat: originWgs84.lat, lon: originWgs84.lon },
    { lat: bboxWgs84.south, lon: bboxWgs84.west },
    { lat: bboxWgs84.south, lon: bboxWgs84.east },
    { lat: bboxWgs84.north, lon: bboxWgs84.east },
    { lat: bboxWgs84.north, lon: bboxWgs84.west },
  ];

  for (const lm of dataset.landmarks) {
    if (Number.isFinite(lm.lat) && Number.isFinite(lm.lon)) {
      samples.push({ lat: lm.lat, lon: lm.lon });
    }
  }
  for (const road of dataset.roads) {
    for (const [lon, lat] of road.rawCoordsWgs84) {
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        samples.push({ lat, lon });
      }
    }
  }

  let utmMaxErrM = 0;
  let utmSqSum = 0;
  let maxLatLonDeltaDeg = 0;
  let localMaxErrM = 0;
  let localSqSum = 0;

  for (const pt of samples) {
    const u1 = wgs84ToUtm(pt.lat, pt.lon, zone);
    const wgsFromU1 = utmToWgs84(u1.easting, u1.northing, zone, hemisphere);
    const u2 = wgs84ToUtm(wgsFromU1.lat, wgsFromU1.lon, zone);
    const utmErr = Math.hypot(u2.easting - u1.easting, u2.northing - u1.northing);
    const degDelta = Math.max(
      Math.abs(wgsFromU1.lat - pt.lat),
      Math.abs(wgsFromU1.lon - pt.lon),
    );
    if (utmErr > utmMaxErrM) utmMaxErrM = utmErr;
    if (degDelta > maxLatLonDeltaDeg) maxLatLonDeltaDeg = degDelta;
    utmSqSum += utmErr * utmErr;

    const l1 = wgs84ToLocalWorld(pt.lat, pt.lon, originWgs84);
    const wgsFromL1 = localWorldToWgs84(l1.x, l1.z, originWgs84);
    const l2 = wgs84ToLocalWorld(wgsFromL1.lat, wgsFromL1.lon, originWgs84);
    const locErr = Math.hypot(l2.x - l1.x, l2.z - l1.z);
    if (locErr > localMaxErrM) localMaxErrM = locErr;
    localSqSum += locErr * locErr;
  }

  let landmarkMaxDelta = 0;
  let landmarkSqSum = 0;
  let landmarkCount = 0;
  for (const lm of dataset.landmarks) {
    if (!Number.isFinite(lm.lat) || !Number.isFinite(lm.lon)) continue;
    const projected = wgs84ToLocalWorld(lm.lat, lm.lon, originWgs84);
    const delta = Math.hypot(projected.x - lm.localX, projected.z - lm.localZ);
    if (delta > landmarkMaxDelta) landmarkMaxDelta = delta;
    landmarkSqSum += delta * delta;
    landmarkCount += 1;
  }

  const scaleDistortionStr = Math.abs(scaleFactorAtOrigin - 1).toExponential(2);
  return {
    crs: 'EPSG:32642',
    utmZone: zone,
    utmCentralMeridianDeg: centralMeridianDeg,
    originWgs84,
    originUtm: {
      easting: roundNum(originUtm.easting, 4),
      northing: roundNum(originUtm.northing, 4),
    },
    scaleFactorAtOrigin: Number(scaleFactorAtOrigin.toFixed(8)),
    meridianConvergenceDeg: Number(((convergenceRad * 180) / Math.PI).toFixed(6)),
    sampleCount: samples.length,
    utmRoundTripMaxErrorMeters: Number(utmMaxErrM.toExponential(4)),
    utmRoundTripRmsErrorMeters: Number(
      Math.sqrt(utmSqSum / Math.max(1, samples.length)).toExponential(4),
    ),
    utmRoundTripMaxLatLonDeltaDeg: Number(maxLatLonDeltaDeg.toExponential(4)),
    localRoundTripMaxErrorMeters: Number(localMaxErrM.toExponential(4)),
    localRoundTripRmsErrorMeters: Number(
      Math.sqrt(localSqSum / Math.max(1, samples.length)).toExponential(4),
    ),
    storageQuantizationStepMeters: 0.01,
    storedLandmarkSampleCount: landmarkCount,
    storedLandmarkMaxDeltaMeters: roundNum(landmarkMaxDelta, 6),
    storedLandmarkRmsDeltaMeters: roundNum(
      Math.sqrt(landmarkSqSum / Math.max(1, landmarkCount)),
      6,
    ),
    accuracyDisclaimer:
      `Tolerances measure mathematical forward/inverse EPSG:32642 series consistency and 0.01 m JSON coordinate quantization only. They do not imply millimeter real-world geographical survey accuracy: source OpenStreetMap coordinates carry ~1-5 m urban digitization uncertainty, UTM point scale factor distortion at Saddar origin is ${scaleDistortionStr}, and terrain uses a flat y=0 m datum.`,
  };
}

export function buildKarachiDataPackageReport(
  params: BuildDataPackageParams,
): KarachiDataPackageReport {
  const { dataset, rawContent, sourceMeta } = params;
  const rawElements = countRawOsmElements(
    rawContent,
    dataset.metadata.sourceFormat,
  );
  const heroLabelMap = new Map(
    HERO_BUILDING_SPECS.map((spec) => [spec.osmId, spec.label]),
  );

  // 1. Buildings Reconciliation
  const presentHeroIds: string[] = [];
  const geometryInvalidIds: string[] = [];
  const skippedBuildingNoIds: string[] = [];
  const skippedDegenerateAreaIds: string[] = [];

  let clippedBuildingCount = 0;
  let innerRingBuildingCount = 0;

  let heroOsmHeight = 0;
  let heroOsmLevels = 0;
  let heroEstimated = 0;
  const heroDetails: KarachiDataPackageReport['buildings']['heights']['heroLandmarks']['heroDetails'] =
    [];

  let excludedOsmHeight = 0;
  let excludedOsmLevels = 0;
  let excludedUnverified = 0;

  let overallOsmHeight = 0;
  let overallOsmLevels = 0;
  let overallUnverified = 0;

  for (const b of dataset.buildings) {
    if (b.clippedToBounds) clippedBuildingCount += 1;
    if ((b.innerRingsLocal?.length ?? 0) > 0) innerRingBuildingCount += 1;

    const hasExplicitHeight = Boolean(
      b.heightKnown && b.heightMeters !== null && b.heightMeters > 2,
    );
    const hasExplicitLevels = Boolean(
      !hasExplicitHeight && b.levels !== null && b.levels > 0,
    );
    if (hasExplicitHeight) overallOsmHeight += 1;
    else if (hasExplicitLevels) overallOsmLevels += 1;
    else overallUnverified += 1;

    if (!b.geometryValid || b.footprintLocal.length < 3) {
      geometryInvalidIds.push(b.osmId);
      if (hasExplicitHeight) excludedOsmHeight += 1;
      else if (hasExplicitLevels) excludedOsmLevels += 1;
      else excludedUnverified += 1;
      continue;
    }

    if (HERO_LANDMARK_BUILDING_IDS.has(b.osmId)) {
      presentHeroIds.push(b.osmId);
      let hSrc: 'osm_height' | 'osm_levels' | 'hero_estimated';
      if (hasExplicitHeight) {
        heroOsmHeight += 1;
        hSrc = 'osm_height';
      } else if (hasExplicitLevels) {
        heroOsmLevels += 1;
        hSrc = 'osm_levels';
      } else {
        heroEstimated += 1;
        hSrc = 'hero_estimated';
      }
      heroDetails.push({
        osmId: b.osmId,
        label: b.name ?? heroLabelMap.get(b.osmId) ?? b.osmId,
        heightSource: hSrc,
        heightMeters: b.heightMeters,
        levels: b.levels,
      });
      continue;
    }

    const bTag = (b.tags.building ?? '').toLowerCase();
    if (bTag === 'no') {
      skippedBuildingNoIds.push(b.osmId);
      if (hasExplicitHeight) excludedOsmHeight += 1;
      else if (hasExplicitLevels) excludedOsmLevels += 1;
      else excludedUnverified += 1;
      continue;
    }

    if (b.areaSqMeters < 5) {
      skippedDegenerateAreaIds.push(b.osmId);
      if (hasExplicitHeight) excludedOsmHeight += 1;
      else if (hasExplicitLevels) excludedOsmLevels += 1;
      else excludedUnverified += 1;
      continue;
    }
  }

  const missingHeroIds = HERO_BUILDING_SPECS.map((s) => s.osmId).filter(
    (id) => !presentHeroIds.includes(id),
  );

  const classifiedMap = classifyAllUrbanBuildings(
    dataset,
    HERO_LANDMARK_BUILDING_IDS,
  );
  const playableBounds = dataset.metadata.playableBoundsLocal ?? null;

  const archetypeCounts = Object.fromEntries(
    ALL_KARACHI_URBAN_TYPOLOGIES.map((t) => [t, 0]),
  ) as Record<KarachiUrbanTypology, number>;

  let urbanOsmHeight = 0;
  let urbanOsmLevels = 0;
  let urbanTypologyEstimated = 0;
  let skippedOutOfPlayableBoundsCount = 0;

  for (const classified of classifiedMap.values()) {
    if (
      playableBounds &&
      !classified.building.clippedToBounds &&
      !isPointInsideBounds(classified.building.centroidLocal, playableBounds, 0.5)
    ) {
      skippedOutOfPlayableBoundsCount += 1;
      continue;
    }
    archetypeCounts[classified.typology] += 1;
    if (classified.heightSource === 'osm_height') urbanOsmHeight += 1;
    else if (classified.heightSource === 'osm_levels') urbanOsmLevels += 1;
    else urbanTypologyEstimated += 1;
  }

  const urbanPlacedCount = classifiedMap.size - skippedOutOfPlayableBoundsCount;
  const archetypeSum = Object.values(archetypeCounts).reduce((a, c) => a + c, 0);
  const buildingSummedTotal =
    geometryInvalidIds.length +
    presentHeroIds.length +
    skippedBuildingNoIds.length +
    skippedDegenerateAreaIds.length +
    skippedOutOfPlayableBoundsCount +
    urbanPlacedCount;

  const totalProcessedBuildings = dataset.buildings.length;
  const buildingsReconciled =
    buildingSummedTotal === totalProcessedBuildings &&
    archetypeSum === urbanPlacedCount;

  const overallVerifiedTotal = overallOsmHeight + overallOsmLevels;
  const heightsReconciled =
    overallVerifiedTotal + overallUnverified === totalProcessedBuildings &&
    urbanOsmHeight + heroOsmHeight + excludedOsmHeight === overallOsmHeight &&
    urbanOsmLevels + heroOsmLevels + excludedOsmLevels === overallOsmLevels &&
    urbanTypologyEstimated + heroEstimated + excludedUnverified ===
      overallUnverified;

  // 2. Road Statistics
  const uniqueRoadIds = new Set<string>();
  const roadClassMap = new Map<
    string,
    {
      segments: number;
      totalLengthMeters: number;
      oneWayCount: number;
      widthKnownCount: number;
    }
  >();

  let roadClippedCount = 0;
  let roadSplitParts = 0;
  let roadValidCount = 0;
  let roadInvalidCount = 0;
  let roadOneWayCount = 0;
  let roadWidthKnownCount = 0;
  let roadLengthTotal = 0;

  for (const r of dataset.roads) {
    uniqueRoadIds.add(r.sourceOsmId ?? r.osmId.split('#')[0]);
    if (r.clippedToBounds) roadClippedCount += 1;
    if ((r.clipPartCount ?? 1) > 1) roadSplitParts += 1;
    if (r.geometryValid) roadValidCount += 1;
    else roadInvalidCount += 1;
    if (r.oneWay) roadOneWayCount += 1;
    if (r.widthKnown) roadWidthKnownCount += 1;
    roadLengthTotal += r.lengthMeters;

    const bucket = roadClassMap.get(r.highwayClass) ?? {
      segments: 0,
      totalLengthMeters: 0,
      oneWayCount: 0,
      widthKnownCount: 0,
    };
    bucket.segments += 1;
    bucket.totalLengthMeters += r.lengthMeters;
    if (r.oneWay) bucket.oneWayCount += 1;
    if (r.widthKnown) bucket.widthKnownCount += 1;
    roadClassMap.set(r.highwayClass, bucket);
  }

  const byHighwayClass: HighwayClassStats[] = [...roadClassMap.entries()]
    .map(([highwayClass, val]) => ({
      highwayClass,
      segments: val.segments,
      totalLengthMeters: roundNum(val.totalLengthMeters, 2),
      oneWayCount: val.oneWayCount,
      widthKnownCount: val.widthKnownCount,
    }))
    .sort((a, b) => b.segments - a.segments || a.highwayClass.localeCompare(b.highwayClass));

  const roadSegmentSum = byHighwayClass.reduce((acc, row) => acc + row.segments, 0);

  // 3. LandUse & Landmarks
  const landUseByCategory: Record<string, number> = {};
  const landUseHeroCompoundIds: string[] = [];
  let landUseClipped = 0;
  for (const lu of dataset.landUse) {
    landUseByCategory[lu.category] = (landUseByCategory[lu.category] ?? 0) + 1;
    if (lu.clippedToBounds) landUseClipped += 1;
    if (HERO_LANDMARK_LANDUSE_IDS.has(lu.osmId)) {
      landUseHeroCompoundIds.push(lu.osmId);
    }
  }

  const landmarksByCategory: Record<string, number> = {};
  for (const lm of dataset.landmarks) {
    landmarksByCategory[lm.category] =
      (landmarksByCategory[lm.category] ?? 0) + 1;
  }

  const projectionBenchmark = computeProjectionToleranceBenchmark(dataset);

  return {
    packageVersion: '1.0.0',
    generatedAt: params.generatedAt ?? new Date().toISOString(),
    districtId: dataset.metadata.districtId,
    districtLabel:
      params.districtLabel ??
      (dataset.metadata.districtId === SADDAR_MAP_CONFIG.districtId
        ? SADDAR_MAP_CONFIG.districtLabel
        : dataset.metadata.districtId),
    crs: dataset.metadata.crs,
    originWgs84: dataset.metadata.originWgs84,
    bboxWgs84: dataset.metadata.bboxWgs84,
    playableBoundsLocal: dataset.metadata.playableBoundsLocal ?? null,
    source: {
      sourceKind: sourceMeta.sourceKind,
      format: dataset.metadata.sourceFormat,
      endpointUsed: sourceMeta.endpointUsed,
      rawFilename: sourceMeta.filename,
      acquiredAt: sourceMeta.acquiredAt,
      processedAt: dataset.metadata.processedAt,
      schemaVersion: dataset.metadata.schemaVersion ?? 1,
    },
    artifacts: params.artifacts ?? [],
    rawElements,
    buildings: {
      totalProcessed: totalProcessedBuildings,
      geometryValid: totalProcessedBuildings - geometryInvalidIds.length,
      geometryInvalid: geometryInvalidIds.length,
      clippedToBounds: clippedBuildingCount,
      withInnerCourtyardRings: innerRingBuildingCount,
      buildingsDroppedOutside:
        dataset.qualityReport.clipping?.buildingsDroppedOutside ?? 0,
      reconciliation: {
        geometryInvalidExcluded: geometryInvalidIds.length,
        heroLandmarkExcluded: presentHeroIds.length,
        heroLandmarkPresentIds: presentHeroIds,
        heroLandmarkMissingIds: missingHeroIds,
        skippedBuildingNoCount: skippedBuildingNoIds.length,
        skippedBuildingNoIds,
        skippedDegenerateAreaCount: skippedDegenerateAreaIds.length,
        skippedDegenerateAreaIds,
        skippedOutOfPlayableBoundsCount,
        urbanFabricClassified: urbanPlacedCount,
        summedTotal: buildingSummedTotal,
        reconciled: buildingsReconciled,
      },
      urbanArchetypes: {
        counts: archetypeCounts,
        sum: archetypeSum,
        reconciled: archetypeSum === urbanPlacedCount,
      },
      heights: {
        urbanFabric: {
          osmHeightTag: urbanOsmHeight,
          osmLevelsTag: urbanOsmLevels,
          verifiedSubtotal: urbanOsmHeight + urbanOsmLevels,
          estimatedOrMissing: urbanTypologyEstimated,
          total: urbanPlacedCount,
        },
        heroLandmarks: {
          osmHeightTag: heroOsmHeight,
          osmLevelsTag: heroOsmLevels,
          verifiedSubtotal: heroOsmHeight + heroOsmLevels,
          estimatedOrMissing: heroEstimated,
          total: presentHeroIds.length,
          heroDetails,
        },
        excludedRecords: {
          osmHeightTag: excludedOsmHeight,
          osmLevelsTag: excludedOsmLevels,
          verifiedSubtotal: excludedOsmHeight + excludedOsmLevels,
          estimatedOrMissing: excludedUnverified,
          total:
            geometryInvalidIds.length +
            skippedBuildingNoIds.length +
            skippedDegenerateAreaIds.length,
        },
        overallProcessed: {
          osmHeightTag: overallOsmHeight,
          osmLevelsTag: overallOsmLevels,
          verifiedSubtotal: overallVerifiedTotal,
          estimatedOrMissing: overallUnverified,
          total: totalProcessedBuildings,
          reconciled: heightsReconciled,
          matchesQualityReportMissingCount:
            overallUnverified ===
            dataset.qualityReport.gaps.missingBuildingHeights,
        },
      },
    },
    roads: {
      totalSegments: dataset.roads.length,
      uniqueSourceWays: uniqueRoadIds.size,
      clippedSegments: roadClippedCount,
      splitParts: roadSplitParts,
      droppedOutside: dataset.qualityReport.clipping?.roadsDroppedOutside ?? 0,
      geometryValid: roadValidCount,
      geometryInvalid: roadInvalidCount,
      oneWayCount: roadOneWayCount,
      widthKnownCount: roadWidthKnownCount,
      widthMissingCount: dataset.roads.length - roadWidthKnownCount,
      totalLengthMeters: roundNum(roadLengthTotal, 2),
      byHighwayClass,
      segmentSumReconciled: roadSegmentSum === dataset.roads.length,
    },
    landUseAndLandmarks: {
      landUseTotal: dataset.landUse.length,
      landUseClipped,
      landUseDroppedOutside:
        dataset.qualityReport.clipping?.landUseDroppedOutside ?? 0,
      landUseHeroCompoundIds,
      landUseByCategory,
      landmarksTotal: dataset.landmarks.length,
      landmarksDroppedOutside:
        dataset.qualityReport.clipping?.landmarksDroppedOutside ?? 0,
      landmarksByCategory,
    },
    clipping: dataset.qualityReport.clipping ?? null,
    projectionBenchmark,
  };
}
