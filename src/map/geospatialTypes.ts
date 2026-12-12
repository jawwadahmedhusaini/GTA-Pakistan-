import type { GeoBoundingBoxWgs84 } from '../config/mapConfig.ts';
import type { WorldOriginWgs84 } from '../config/worldConfig.ts';
import type { RawSourceFormat } from './overpassQuery.ts';

export interface LocalPoint2D {
  x: number;
  z: number;
}

export interface LocalBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type Wgs84CoordTuple = [number, number]; // [lon, lat]

export interface ProcessedRoad {
  osmId: string;
  sourceOsmId?: string;
  name: string | null;
  highwayClass: string;
  oneWay: boolean;
  lanes: number | null;
  widthMeters: number | null;
  widthKnown: boolean;
  classificationComplete: boolean;
  lengthMeters: number;
  geometryValid: boolean;
  clippedToBounds?: boolean;
  clipPartIndex?: number;
  clipPartCount?: number;
  rawCoordsWgs84: Wgs84CoordTuple[];
  pointsLocal: LocalPoint2D[];
  centroidLocal: LocalPoint2D;
  tags: Record<string, string>;
}

export interface ProcessedBuilding {
  osmId: string;
  sourceOsmId?: string;
  name: string | null;
  category: string;
  heightMeters: number | null;
  levels: number | null;
  heightKnown: boolean;
  areaSqMeters: number;
  geometryValid: boolean;
  clippedToBounds?: boolean;
  rawRingWgs84: Wgs84CoordTuple[];
  footprintLocal: LocalPoint2D[];
  innerRingsWgs84?: Wgs84CoordTuple[][];
  innerRingsLocal?: LocalPoint2D[][];
  centroidLocal: LocalPoint2D;
  tags: Record<string, string>;
}

export type LandUseCategory =
  | 'commercial'
  | 'residential'
  | 'park'
  | 'civic'
  | 'railway'
  | 'waterway'
  | 'industrial'
  | 'retail'
  | 'other';

export interface ProcessedLandUse {
  osmId: string;
  sourceOsmId?: string;
  name: string | null;
  category: LandUseCategory;
  isClosedPolygon: boolean;
  geometryValid: boolean;
  clippedToBounds?: boolean;
  clipPartIndex?: number;
  clipPartCount?: number;
  rawCoordsWgs84: Wgs84CoordTuple[];
  pointsLocal: LocalPoint2D[];
  innerRingsWgs84?: Wgs84CoordTuple[][];
  innerRingsLocal?: LocalPoint2D[][];
  centroidLocal: LocalPoint2D;
  tags: Record<string, string>;
}

export interface ProcessedLandmark {
  osmId: string;
  sourceOsmId?: string;
  name: string;
  category: string;
  lat: number;
  lon: number;
  localX: number;
  localZ: number;
  tags: Record<string, string>;
}

export type QualityIssueKind =
  | 'missing_building_height'
  | 'missing_building_footprint'
  | 'missing_road_width'
  | 'incomplete_road_classification'
  | 'missing_landmark'
  | 'geometry_error'
  | 'duplicate_object';

export interface DataQualityIssue {
  id: string;
  osmId: string;
  kind: QualityIssueKind;
  featureType: 'road' | 'building' | 'landuse' | 'landmark';
  message: string;
  localX: number;
  localZ: number;
  lat: number;
  lon: number;
}

export interface BoundaryClippingAuditSummary {
  roadsClipped: number;
  roadsSplitParts: number;
  roadsDroppedOutside: number;
  buildingsClipped: number;
  buildingsDroppedOutside: number;
  landUseClipped: number;
  landUseDroppedOutside: number;
  landmarksDroppedOutside: number;
}

export interface DataQualityReport {
  generatedAt: string;
  districtId: string;
  summary: {
    totalRawElements: number;
    totalRoads: number;
    totalBuildings: number;
    totalLandUse: number;
    totalLandmarks: number;
  };
  gaps: {
    missingBuildingHeights: number;
    missingBuildingHeightPct: number;
    missingBuildingFootprints: number;
    missingRoadWidths: number;
    missingRoadWidthPct: number;
    incompleteRoadClassifications: number;
    missingLandmarks: string[];
    geometryErrors: number;
    duplicateObjects: number;
  };
  clipping?: BoundaryClippingAuditSummary;
  issues: DataQualityIssue[];
}

export interface ProcessedMapDataset {
  metadata: {
    schemaVersion?: number;
    districtId: string;
    processedAt: string;
    sourceFormat: RawSourceFormat;
    bboxWgs84: GeoBoundingBoxWgs84;
    originWgs84: WorldOriginWgs84;
    playableBoundsLocal?: LocalBounds2D;
    crs: 'EPSG:32642';
  };
  roads: ProcessedRoad[];
  buildings: ProcessedBuilding[];
  landUse: ProcessedLandUse[];
  landmarks: ProcessedLandmark[];
  qualityReport: DataQualityReport;
}
