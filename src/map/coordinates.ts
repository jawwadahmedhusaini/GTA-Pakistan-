import type { WorldOriginWgs84 } from '../config/worldConfig.ts';

// WGS84 ellipsoid constants
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;
const UTM_FALSE_EASTING = 500000.0;

export interface UtmCoordinate {
  easting: number;
  northing: number;
  zone: number;
  hemisphere: 'N' | 'S';
}

export interface LocalMetricPoint {
  x: number;
  z: number;
}

export interface Wgs84Point {
  lat: number;
  lon: number;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Converts WGS84 latitude/longitude (degrees) to UTM projected coordinates (meters)
 * for the specified UTM zone (default Zone 42N for Karachi, central meridian 69° E).
 */
export function wgs84ToUtm(
  lat: number,
  lon: number,
  zone: number = 42,
): UtmCoordinate {
  const latRad = degToRad(lat);
  const lonRad = degToRad(lon);
  const centralMeridianDeg = (zone - 1) * 6 - 180 + 3; // 69°E for zone 42
  const lon0Rad = degToRad(centralMeridianDeg);

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);

  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const t = tanLat * tanLat;
  const c = WGS84_EP2 * cosLat * cosLat;
  const a = cosLat * (lonRad - lon0Rad);

  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;

  const m =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * latRad -
      ((3 * WGS84_E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * latRad) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * latRad) -
      ((35 * e6) / 3072) * Math.sin(6 * latRad));

  const easting =
    UTM_K0 *
      n *
      (a +
        ((1 - t + c) * Math.pow(a, 3)) / 6 +
        ((5 - 18 * t + t * t + 72 * c - 58 * WGS84_EP2) * Math.pow(a, 5)) / 120) +
    UTM_FALSE_EASTING;

  let northing =
    UTM_K0 *
    (m +
      n *
        tanLat *
        ((a * a) / 2 +
          ((5 - t + 9 * c + 4 * c * c) * Math.pow(a, 4)) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * WGS84_EP2) * Math.pow(a, 6)) / 720));

  const hemisphere: 'N' | 'S' = lat >= 0 ? 'N' : 'S';
  if (lat < 0) {
    northing += 10000000.0;
  }

  return { easting, northing, zone, hemisphere };
}

/**
 * Inverse projection from UTM coordinates (meters) back to WGS84 latitude/longitude.
 */
export function utmToWgs84(
  easting: number,
  northing: number,
  zone: number = 42,
  hemisphere: 'N' | 'S' = 'N',
): Wgs84Point {
  const x = easting - UTM_FALSE_EASTING;
  const y = hemisphere === 'S' ? northing - 10000000.0 : northing;

  const centralMeridianDeg = (zone - 1) * 6 - 180 + 3;
  const lon0Rad = degToRad(centralMeridianDeg);

  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2));
  const e4 = WGS84_E2 * WGS84_E2;
  const e6 = e4 * WGS84_E2;

  const m = y / UTM_K0;
  const mu =
    m /
    (WGS84_A * (1 - WGS84_E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));

  const phi1Rad =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const sinPhi1 = Math.sin(phi1Rad);
  const cosPhi1 = Math.cos(phi1Rad);
  const tanPhi1 = Math.tan(phi1Rad);

  const n1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi1 * sinPhi1);
  const t1 = tanPhi1 * tanPhi1;
  const c1 = WGS84_EP2 * cosPhi1 * cosPhi1;
  const r1 =
    (WGS84_A * (1 - WGS84_E2)) /
    Math.pow(1 - WGS84_E2 * sinPhi1 * sinPhi1, 1.5);
  const d = x / (n1 * UTM_K0);

  const latRad =
    phi1Rad -
    ((n1 * tanPhi1) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * WGS84_EP2) * Math.pow(d, 4)) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * WGS84_EP2 - 3 * c1 * c1) *
          Math.pow(d, 6)) /
          720);

  const lonRad =
    lon0Rad +
    (d -
      ((1 + 2 * t1 + c1) * Math.pow(d, 3)) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * WGS84_EP2 + 24 * t1 * t1) *
        Math.pow(d, 5)) /
        120) /
      cosPhi1;

  return {
    lat: radToDeg(latRad),
    lon: radToDeg(lonRad),
  };
}

/**
 * Projects a WGS84 coordinate into local Three.js metric coordinates centered on `origin`.
 * +X = East (meters), -Z = North (meters).
 */
export function wgs84ToLocalWorld(
  lat: number,
  lon: number,
  origin: WorldOriginWgs84,
): LocalMetricPoint {
  const originUtm = wgs84ToUtm(origin.lat, origin.lon, origin.utmZone);
  const pointUtm = wgs84ToUtm(lat, lon, origin.utmZone);
  return {
    x: pointUtm.easting - originUtm.easting,
    z: -(pointUtm.northing - originUtm.northing),
  };
}

/**
 * Converts local Three.js metric coordinates (x, z) back to WGS84 (lat, lon).
 */
export function localWorldToWgs84(
  x: number,
  z: number,
  origin: WorldOriginWgs84,
): Wgs84Point {
  const originUtm = wgs84ToUtm(origin.lat, origin.lon, origin.utmZone);
  const easting = originUtm.easting + x;
  const northing = originUtm.northing - z;
  return utmToWgs84(easting, northing, origin.utmZone, origin.hemisphere);
}
