import test from 'node:test';
import assert from 'node:assert/strict';
import { KARACHI_WORLD_CONFIG } from '../config/worldConfig';
import {
  localWorldToWgs84,
  utmToWgs84,
  wgs84ToLocalWorld,
  wgs84ToUtm,
} from './coordinates';

test('Empress Market origin projects to (0, 0) in local metric space', () => {
  const { origin } = KARACHI_WORLD_CONFIG;
  const local = wgs84ToLocalWorld(origin.lat, origin.lon, origin);
  assert.ok(Math.abs(local.x) < 1e-6);
  assert.ok(Math.abs(local.z) < 1e-6);
});

test('WGS84 <-> UTM Zone 42N numerical series round-trip stays within solver tolerance', () => {
  const lat = 24.8654;
  const lon = 67.0245;
  const utm = wgs84ToUtm(lat, lon, 42);
  assert.equal(utm.zone, 42);
  assert.equal(utm.hemisphere, 'N');
  assert.ok(utm.easting > 290000 && utm.easting < 320000);
  assert.ok(utm.northing > 2740000 && utm.northing < 2760000);

  const back = utmToWgs84(utm.easting, utm.northing, 42, 'N');
  const utmAgain = wgs84ToUtm(back.lat, back.lon, 42);
  const metricRoundTripErr = Math.hypot(
    utmAgain.easting - utm.easting,
    utmAgain.northing - utm.northing,
  );
  assert.ok(Math.abs(back.lat - lat) < 1e-8);
  assert.ok(Math.abs(back.lon - lon) < 1e-8);
  assert.ok(
    metricRoundTripErr < 1e-3,
    `Expected numerical UTM round-trip delta < 1e-3 m, got ${metricRoundTripErr}`,
  );
});

test('Directional axes match Three.js right-handed North (-Z) and East (+X)', () => {
  const { origin } = KARACHI_WORLD_CONFIG;

  // Point 0.005 deg North and 0.005 deg East of Empress Market
  const northEast = wgs84ToLocalWorld(origin.lat + 0.005, origin.lon + 0.005, origin);
  assert.ok(northEast.x > 400, `Expected positive Easting X, got ${northEast.x}`);
  assert.ok(northEast.z < -400, `Expected negative North Z, got ${northEast.z}`);

  // Round-trip inverse back to WGS84
  const restored = localWorldToWgs84(northEast.x, northEast.z, origin);
  assert.ok(Math.abs(restored.lat - (origin.lat + 0.005)) < 1e-7);
  assert.ok(Math.abs(restored.lon - (origin.lon + 0.005)) < 1e-7);
});
