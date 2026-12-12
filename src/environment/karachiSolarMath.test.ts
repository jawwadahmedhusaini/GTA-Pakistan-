import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { QUALITY_PROFILES } from '../config/gameSettings';
import {
  evaluateKarachiAtmosphereState,
  formatSolarHour,
  inferNearestPreset,
  PRESET_SOLAR_HOURS,
  resolveSolarHour,
} from './karachiSolarMath';
import { chainMaterialOnBeforeCompile } from './materialShaderHook';

test('Karachi solar presets map to realistic solar hours and nightFactor transitions', () => {
  assert.equal(resolveSolarHour('morning'), PRESET_SOLAR_HOURS.morning);
  assert.equal(resolveSolarHour('afternoon'), PRESET_SOLAR_HOURS.afternoon);
  assert.equal(resolveSolarHour('goldenHour'), PRESET_SOLAR_HOURS.goldenHour);
  assert.equal(resolveSolarHour('dusk'), PRESET_SOLAR_HOURS.dusk);
  assert.equal(resolveSolarHour('night'), PRESET_SOLAR_HOURS.night);

  const afternoon = evaluateKarachiAtmosphereState('afternoon');
  assert.equal(afternoon.nightFactor, 0);
  assert.ok(afternoon.sunIntensity > 2.5);
  assert.ok(afternoon.elevationDeg > 35);

  const golden = evaluateKarachiAtmosphereState('goldenHour');
  assert.ok(golden.elevationDeg > 8 && golden.elevationDeg < 14);
  assert.ok(golden.nightFactor >= 0 && golden.nightFactor < 0.25);

  const dusk = evaluateKarachiAtmosphereState('dusk');
  assert.ok(dusk.nightFactor > 0.6 && dusk.nightFactor < 0.9);
  assert.ok(dusk.environmentIntensity < afternoon.environmentIntensity);

  const night = evaluateKarachiAtmosphereState('night');
  assert.equal(night.nightFactor, 1);
  assert.ok(night.bloomThreshold < afternoon.bloomThreshold);
});

test('Continuous solarHour override clamps safely and formats readable 24h strings', () => {
  assert.equal(resolveSolarHour('afternoon', 3.0), 6.0);
  assert.equal(resolveSolarHour('afternoon', 25.0), 23.5);
  assert.equal(resolveSolarHour('afternoon', 17.5), 17.5);
  assert.equal(formatSolarHour(7.5), '07:30');
  assert.equal(formatSolarHour(18.5), '18:30');

  assert.equal(inferNearestPreset(7.5), 'morning');
  assert.equal(inferNearestPreset(14.0), 'afternoon');
  assert.equal(inferNearestPreset(17.6), 'goldenHour');
  assert.equal(inferNearestPreset(18.6), 'dusk');
  assert.equal(inferNearestPreset(21.5), 'night');
});

test('Quality profiles scale CSM cascade counts properly', () => {
  assert.equal(QUALITY_PROFILES.low.shadowsEnabled, false);
  assert.equal(QUALITY_PROFILES.low.shadowCascades, 0);
  assert.equal(QUALITY_PROFILES.medium.shadowCascades, 2);
  assert.equal(QUALITY_PROFILES.high.shadowCascades, 3);
  assert.equal(QUALITY_PROFILES.ultra.shadowCascades, 3);
});

test('chainMaterialOnBeforeCompile composes distinct hooks without overwriting', () => {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const calls: string[] = [];
  chainMaterialOnBeforeCompile(mat, 'weathering', () => {
    calls.push('weathering');
  });
  chainMaterialOnBeforeCompile(mat, 'csm', () => {
    calls.push('csm');
  });
  // Duplicate tag is idempotent
  chainMaterialOnBeforeCompile(mat, 'weathering', () => {
    calls.push('duplicate');
  });

  mat.onBeforeCompile(
    {} as THREE.WebGLProgramParametersWithUniforms,
    {} as THREE.WebGLRenderer,
  );
  assert.deepEqual(calls, ['weathering', 'csm']);
  assert.ok(mat.customProgramCacheKey().includes('weathering|csm'));
  mat.dispose();
});
