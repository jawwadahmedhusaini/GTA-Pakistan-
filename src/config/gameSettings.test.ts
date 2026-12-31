import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GAME_SETTINGS,
  QUALITY_PROFILES,
  resolveSafeRuntimeProfile,
} from './gameSettings';

test('QUALITY_PROFILES provides progressive draw distances, shadows, and pixel ratios across Low/Medium/High', () => {
  const { low, medium, high } = QUALITY_PROFILES;

  assert.equal(low.label, 'Low');
  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.maxPixelRatio, 1);
  assert.equal(low.gtaoEnabled, false);
  assert.equal(low.bloomEnabled, false);
  assert.equal(low.smaaEnabled, false);

  assert.equal(medium.label, 'Medium');
  assert.equal(medium.shadowsEnabled, true);
  assert.equal(medium.shadowCascades, 2);
  assert.equal(medium.bloomEnabled, true);
  assert.equal(medium.gtaoEnabled, false);

  assert.equal(high.label, 'High');
  assert.equal(high.shadowsEnabled, true);
  assert.equal(high.shadowCascades, 3);
  assert.equal(high.gtaoEnabled, true);
  assert.equal(high.bloomEnabled, true);
  assert.equal(high.smaaEnabled, true);

  assert.ok(low.drawDistanceMeters < medium.drawDistanceMeters);
  assert.ok(medium.drawDistanceMeters < high.drawDistanceMeters);
  assert.ok(low.chunkLoadRadius < medium.chunkLoadRadius);
  assert.ok(medium.chunkLoadRadius < high.chunkLoadRadius);
});

test('DEFAULT_GAME_SETTINGS keeps optional FPS counter disabled by default', () => {
  assert.equal(DEFAULT_GAME_SETTINGS.showFpsCounter, false);
  assert.equal(DEFAULT_GAME_SETTINGS.quality, 'high');
});

test('resolveSafeRuntimeProfile caps shadows and pixel ratio on software GL and mobile while keeping desktop High intact', () => {
  const desktopHigh = resolveSafeRuntimeProfile(QUALITY_PROFILES.high, false, false);
  assert.equal(desktopHigh.shadowsEnabled, true);
  assert.equal(desktopHigh.drawDistanceMeters, QUALITY_PROFILES.high.drawDistanceMeters);

  const softwareHigh = resolveSafeRuntimeProfile(QUALITY_PROFILES.high, false, true);
  assert.equal(softwareHigh.shadowsEnabled, false);
  assert.equal(softwareHigh.maxPixelRatio, 1);
  assert.equal(softwareHigh.gtaoEnabled, false);

  const mobileHigh = resolveSafeRuntimeProfile(QUALITY_PROFILES.high, true, false);
  assert.equal(mobileHigh.shadowsEnabled, false);
  assert.ok(mobileHigh.maxPixelRatio <= 1.25);
  assert.ok(mobileHigh.drawDistanceMeters <= 650);
});
