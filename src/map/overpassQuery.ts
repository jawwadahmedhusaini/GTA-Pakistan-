import type { GeoBoundingBoxWgs84 } from '../config/mapConfig.ts';

export type RawSourceFormat = 'overpass-json' | 'geojson' | 'osm-xml';

export interface BboxValidationResult {
  valid: boolean;
  error?: string;
  normalized?: GeoBoundingBoxWgs84;
}

// Plausible Karachi metropolitan geographic envelope
const KARACHI_LIMITS = {
  minLat: 24.65,
  maxLat: 25.25,
  minLon: 66.75,
  maxLon: 67.45,
  maxSpanDeg: 0.1,
  minSpanDeg: 0.001,
};

export function validateBoundingBox(bbox: Partial<GeoBoundingBoxWgs84>): BboxValidationResult {
  const { south, west, north, east } = bbox;
  if (
    typeof south !== 'number' ||
    typeof west !== 'number' ||
    typeof north !== 'number' ||
    typeof east !== 'number' ||
    !Number.isFinite(south) ||
    !Number.isFinite(west) ||
    !Number.isFinite(north) ||
    !Number.isFinite(east)
  ) {
    return { valid: false, error: 'Bounding box coordinates must be finite numbers.' };
  }

  if (south >= north || west >= east) {
    return { valid: false, error: 'Bounding box must satisfy south < north and west < east.' };
  }

  if (
    south < KARACHI_LIMITS.minLat ||
    north > KARACHI_LIMITS.maxLat ||
    west < KARACHI_LIMITS.minLon ||
    east > KARACHI_LIMITS.maxLon
  ) {
    return {
      valid: false,
      error: 'Bounding box lies outside the supported Karachi metropolitan region.',
    };
  }

  const latSpan = north - south;
  const lonSpan = east - west;
  if (latSpan < KARACHI_LIMITS.minSpanDeg || lonSpan < KARACHI_LIMITS.minSpanDeg) {
    return { valid: false, error: 'Bounding box span is too small (minimum 0.001 degrees).' };
  }
  if (latSpan > KARACHI_LIMITS.maxSpanDeg || lonSpan > KARACHI_LIMITS.maxSpanDeg) {
    return { valid: false, error: 'Bounding box span exceeds 0.10 degrees safety limit.' };
  }

  return {
    valid: true,
    normalized: {
      south: Number(south.toFixed(6)),
      west: Number(west.toFixed(6)),
      north: Number(north.toFixed(6)),
      east: Number(east.toFixed(6)),
    },
  };
}

/**
 * Builds an Overpass QL query capturing roads, buildings, land-use, parks,
 * railways, waterways, and points of interest inside the specified WGS84 box.
 * Note: Overpass `>;` resolves all member nodes of ways intersecting the box,
 * including exterior segments; `geospatialProcessor.ts` clips all game geometry
 * cleanly to the playable 2 km x 2 km bounds while preserving raw OSM provenance.
 */
export function buildSaddarOverpassQuery(
  bbox: GeoBoundingBoxWgs84,
  timeoutSeconds: number = 45,
): string {
  const box = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const clampedTimeout = Math.max(10, Math.min(90, Math.round(timeoutSeconds)));

  return [
    `[out:json][timeout:${clampedTimeout}][bbox:${box}];`,
    `(`,
    `  way["highway"](${box});`,
    `  way["building"](${box});`,
    `  relation["building"](${box});`,
    `  way["landuse"](${box});`,
    `  relation["landuse"](${box});`,
    `  way["leisure"](${box});`,
    `  way["natural"="water"](${box});`,
    `  way["waterway"](${box});`,
    `  way["railway"](${box});`,
    `  node["amenity"](${box});`,
    `  way["amenity"](${box});`,
    `  node["historic"](${box});`,
    `  way["historic"](${box});`,
    `  node["shop"](${box});`,
    `  node["tourism"](${box});`,
    `  node["place"](${box});`,
    `  node["railway"="station"](${box});`,
    `);`,
    `out body;`,
    `>;`,
    `out skel qt;`,
  ].join('\n');
}

export function detectSourceFormat(
  content: string,
  filenameHint?: string,
): RawSourceFormat | null {
  const trimmed = content.trim();
  if (!trimmed) return null;

  const lowerName = (filenameHint ?? '').toLowerCase();
  if (trimmed.startsWith('<')) {
    if (trimmed.includes('<osm') && (trimmed.includes('<node') || trimmed.includes('<way'))) {
      return 'osm-xml';
    }
    return null;
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (Array.isArray(parsed.elements)) {
        return 'overpass-json';
      }
      if (parsed.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
        return 'geojson';
      }
      if (parsed.type === 'Feature' && parsed.geometry) {
        return 'geojson';
      }
      if (lowerName.endsWith('.geojson') && parsed.features) {
        return 'geojson';
      }
    } catch {
      return null;
    }
  }

  return null;
}
