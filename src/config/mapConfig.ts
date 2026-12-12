import { KARACHI_WORLD_CONFIG } from './worldConfig.ts';

export interface GeoBoundingBoxWgs84 {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface LandmarkAnchorSpec {
  id: string;
  name: string;
  category: 'market' | 'road_corridor' | 'intersection' | 'civic';
  lat: number;
  lon: number;
  notes: string;
}

export interface MapDatasetConfig {
  districtId: string;
  districtLabel: string;
  targetSliceMeters: { width: number; depth: number };
  crs: 'EPSG:32642';
  overpassEndpoints: string[];
  supportedUploadFormats: Array<'osm' | 'geojson' | 'json'>;
  boundingBoxWgs84: GeoBoundingBoxWgs84;
  landmarkAnchors: LandmarkAnchorSpec[];
}

/**
 * Initial 2 km x 2 km Saddar / Empress Market / M.A. Jinnah Road map configuration.
 * Prepared for Phase 2 OpenStreetMap / Overpass API ingestion and GeoJSON upload fallback.
 */
export const SADDAR_MAP_CONFIG: MapDatasetConfig = {
  districtId: 'karachi-saddar-v1',
  districtLabel: 'Saddar · Empress Market & M.A. Jinnah Road',
  targetSliceMeters: {
    width: KARACHI_WORLD_CONFIG.playableWidthMeters,
    depth: KARACHI_WORLD_CONFIG.playableDepthMeters,
  },
  crs: 'EPSG:32642',
  overpassEndpoints: [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ],
  supportedUploadFormats: ['geojson', 'json', 'osm'],
  // ~2 km x 2 km bounding box centered around Empress Market (24.86222 N, 67.02968 E)
  boundingBoxWgs84: {
    south: 24.8532,
    west: 67.0198,
    north: 24.8712,
    east: 67.0396,
  },
  landmarkAnchors: [
    {
      id: 'empress-market',
      name: 'Empress Market',
      category: 'market',
      lat: 24.86222,
      lon: 67.02968,
      notes: 'Primary Phase 1 metric datum (0, 0, 0) and historic Saddar centerpiece.',
    },
    {
      id: 'ma-jinnah-corridor',
      name: 'M.A. Jinnah Road Corridor',
      category: 'road_corridor',
      lat: 24.8654,
      lon: 67.0245,
      notes: 'Major arterial corridor bordering northern/western Saddar.',
    },
    {
      id: 'regal-chowk',
      name: 'Regal Chowk',
      category: 'intersection',
      lat: 24.8594,
      lon: 67.0268,
      notes: 'Key Saddar commercial junction south-west of Empress Market.',
    },
  ],
};
