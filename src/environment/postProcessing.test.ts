import assert from 'node:assert/strict';
import test from 'node:test';
import {
  QUALITY_PROFILES,
  resolveSafeRuntimeProfile,
} from '../config/gameSettings';
import { evaluateKarachiAtmosphereState } from './karachiSolarMath';
import { KarachiColorGradeShader } from './KarachiColorGradeShader';

test('Quality profiles scale GTAO, Bloom, and SMAA cleanly across presets', () => {
  assert.equal(QUALITY_PROFILES.low.gtaoEnabled, false);
  assert.equal(QUALITY_PROFILES.low.bloomEnabled, false);
  assert.equal(QUALITY_PROFILES.low.smaaEnabled, false);

  assert.equal(QUALITY_PROFILES.medium.gtaoEnabled, false);
  assert.equal(QUALITY_PROFILES.medium.bloomEnabled, true);
  assert.equal(QUALITY_PROFILES.medium.smaaEnabled, false);

  assert.equal(QUALITY_PROFILES.high.gtaoEnabled, true);
  assert.equal(QUALITY_PROFILES.high.bloomEnabled, true);
  assert.equal(QUALITY_PROFILES.high.smaaEnabled, true);

  assert.equal(QUALITY_PROFILES.ultra.gtaoEnabled, true);
  assert.equal(QUALITY_PROFILES.ultra.bloomEnabled, true);
  assert.equal(QUALITY_PROFILES.ultra.smaaEnabled, true);
});

test('resolveSafeRuntimeProfile clamps mobile & software WebGL VRAM load while preserving desktop quality', () => {
  const desktopHigh = resolveSafeRuntimeProfile(QUALITY_PROFILES.high, false, false);
  assert.equal(desktopHigh.gtaoEnabled, true);
  assert.equal(desktopHigh.bloomEnabled, true);
  assert.equal(desktopHigh.smaaEnabled, true);
  assert.equal(desktopHigh.shadowCascades, 3);
  assert.equal(desktopHigh.maxPixelRatio, 2);

  const mobileHigh = resolveSafeRuntimeProfile(QUALITY_PROFILES.high, true, false);
  assert.ok(mobileHigh.maxPixelRatio <= 1.25);
  assert.ok(mobileHigh.chunkLoadRadius <= 3);
  assert.equal(mobileHigh.shadowsEnabled, false);
  assert.equal(mobileHigh.shadowCascades, 0);
  assert.equal(mobileHigh.gtaoEnabled, false);
  assert.equal(mobileHigh.bloomEnabled, false);
  assert.equal(mobileHigh.smaaEnabled, false);

  const swUltra = resolveSafeRuntimeProfile(QUALITY_PROFILES.ultra, false, true);
  assert.equal(swUltra.maxPixelRatio, 1);
  assert.equal(swUltra.anisotropyCap, 1);
  assert.equal(swUltra.shadowsEnabled, false);
  assert.equal(swUltra.gtaoEnabled, false);
});

test('KarachiColorGradeShader exposes calibrated uniforms and valid GLSL passes', () => {
  const u = KarachiColorGradeShader.uniforms;
  assert.ok('tDiffuse' in u);
  assert.ok('uWarmth' in u);
  assert.ok('uContrast' in u);
  assert.ok('uVignette' in u);
  assert.ok('uSunGlare' in u);
  assert.ok(KarachiColorGradeShader.vertexShader.includes('vUv = uv'));
  assert.ok(KarachiColorGradeShader.fragmentShader.includes('gl_FragColor'));
});

test('Bloom calibration prevents daytime sky washout while enabling night lamp glow', () => {
  const morning = evaluateKarachiAtmosphereState('morning');
  const afternoon = evaluateKarachiAtmosphereState('afternoon');
  const goldenHour = evaluateKarachiAtmosphereState('goldenHour');
  const dusk = evaluateKarachiAtmosphereState('dusk');
  const night = evaluateKarachiAtmosphereState('night');

  assert.ok(morning.bloomThreshold >= 1.6 && morning.bloomStrength <= 0.06);
  assert.ok(afternoon.bloomThreshold >= 1.7 && afternoon.bloomStrength <= 0.06);
  assert.ok(goldenHour.bloomThreshold >= 1.45 && goldenHour.bloomStrength <= 0.08);
  assert.ok(dusk.bloomThreshold >= 1.0 && dusk.bloomThreshold < afternoon.bloomThreshold);
  assert.ok(night.bloomThreshold <= 0.9 && night.bloomStrength >= 0.14);
});
