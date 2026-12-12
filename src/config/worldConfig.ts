export interface WorldOriginWgs84 {
  name: string;
  district: string;
  lat: number;
  lon: number;
  utmZone: 42;
  hemisphere: 'N';
}

export interface WorldConfig {
  origin: WorldOriginWgs84;
  chunkSizeMeters: number;
  playableWidthMeters: number;
  playableDepthMeters: number;
  extendedTerrainRadiusMeters: number;
  defaultSpawn: {
    x: number;
    y: number;
    z: number;
    yawRadians: number;
  };
}

/**
 * Empress Market, Saddar, Karachi (WGS84 verified anchor).
 * Local world coordinates use meters in a right-handed Three.js frame:
 *   +X = East (UTM Easting offset)
 *   +Y = Elevation above local datum (meters)
 *   -Z = North (UTM Northing offset)
 */
export const KARACHI_WORLD_CONFIG: WorldConfig = {
  origin: {
    name: 'Empress Market Origin',
    district: 'Saddar',
    lat: 24.86222,
    lon: 67.02968,
    utmZone: 42,
    hemisphere: 'N',
  },
  chunkSizeMeters: 200,
  playableWidthMeters: 2000,
  playableDepthMeters: 2000,
  extendedTerrainRadiusMeters: 2600,
  defaultSpawn: {
    x: 0,
    y: 0,
    z: 22,
    yawRadians: 0, // Facing North (-Z) toward Empress Market origin
  },
};

/**
 * Deterministic terrain elevation query in meters.
 * Phase 1 uses a flat, surveyed metric datum (y = 0) across the Saddar slice,
 * ready to sample DEM/elevation rasters in Phase 2+.
 */
export function groundHeightAt(_x: number, _z: number): number {
  return 0;
}
