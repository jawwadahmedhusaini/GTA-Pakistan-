import * as THREE from 'three';
import type { TimeOfDayPreset } from '../config/gameSettings';

export interface KarachiAtmosphereState {
  solarHour: number;
  elevationDeg: number;
  azimuthDeg: number;
  sunColorHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  rimColorHex: number;
  rimIntensity: number;
  fogColorHex: number;
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  exposure: number;
  environmentIntensity: number;
  cloudTintHex: number;
  cloudShadowHex: number;
  cloudOpacity: number;
  nightFactor: number;
  bloomThreshold: number;
  bloomStrength: number;
  gradeWarmth: number;
  gradeContrast: number;
}

export const PRESET_SOLAR_HOURS: Record<TimeOfDayPreset, number> = {
  morning: 7.5,
  afternoon: 14.0,
  goldenHour: 17.65,
  dusk: 18.65,
  night: 21.25,
};

interface AtmosphereKeyframe {
  hour: number;
  elevationDeg: number;
  azimuthDeg: number;
  sunColorHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  rimColorHex: number;
  rimIntensity: number;
  fogColorHex: number;
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  exposure: number;
  environmentIntensity: number;
  cloudTintHex: number;
  cloudShadowHex: number;
  cloudOpacity: number;
  nightFactor: number;
  bloomThreshold: number;
  bloomStrength: number;
  gradeWarmth: number;
  gradeContrast: number;
}

const KEYFRAMES: readonly AtmosphereKeyframe[] = [
  {
    hour: 6.0,
    elevationDeg: 5.5,
    azimuthDeg: 95,
    sunColorHex: 0xffb36c,
    sunIntensity: 1.45,
    hemiSkyHex: 0x8ea9cc,
    hemiGroundHex: 0x6b5642,
    hemiIntensity: 0.62,
    rimColorHex: 0x87a5cc,
    rimIntensity: 0.25,
    fogColorHex: 0xd4baa1,
    turbidity: 8.4,
    rayleigh: 2.1,
    mieCoefficient: 0.011,
    mieDirectionalG: 0.85,
    exposure: 0.98,
    environmentIntensity: 0.54,
    cloudTintHex: 0xf7cbb0,
    cloudShadowHex: 0x7c7482,
    cloudOpacity: 0.58,
    nightFactor: 0.16,
    bloomThreshold: 1.5,
    bloomStrength: 0.06,
    gradeWarmth: 0.16,
    gradeContrast: 1.04,
  },
  {
    hour: 7.5, // Morning
    elevationDeg: 21,
    azimuthDeg: 102,
    sunColorHex: 0xffd7a8,
    sunIntensity: 2.55,
    hemiSkyHex: 0x99bfe6,
    hemiGroundHex: 0x8a7052,
    hemiIntensity: 0.7,
    rimColorHex: 0x9fc0e6,
    rimIntensity: 0.25,
    fogColorHex: 0xe0ceb9,
    turbidity: 6.8,
    rayleigh: 1.55,
    mieCoefficient: 0.0082,
    mieDirectionalG: 0.83,
    exposure: 1.0,
    environmentIntensity: 0.62,
    cloudTintHex: 0xfff3e2,
    cloudShadowHex: 0xaab7c9,
    cloudOpacity: 0.52,
    nightFactor: 0.0,
    bloomThreshold: 1.65,
    bloomStrength: 0.045,
    gradeWarmth: 0.13,
    gradeContrast: 1.04,
  },
  {
    hour: 11.5,
    elevationDeg: 62,
    azimuthDeg: 142,
    sunColorHex: 0xfff5e4,
    sunIntensity: 3.1,
    hemiSkyHex: 0x8dbce8,
    hemiGroundHex: 0x947e63,
    hemiIntensity: 0.52,
    rimColorHex: 0xaecae8,
    rimIntensity: 0.22,
    fogColorHex: 0xdad2c7,
    turbidity: 4.9,
    rayleigh: 1.05,
    mieCoefficient: 0.005,
    mieDirectionalG: 0.77,
    exposure: 0.98,
    environmentIntensity: 0.64,
    cloudTintHex: 0xffffff,
    cloudShadowHex: 0xa8b6c7,
    cloudOpacity: 0.48,
    nightFactor: 0.0,
    bloomThreshold: 1.8,
    bloomStrength: 0.04,
    gradeWarmth: 0.02,
    gradeContrast: 1.05,
  },
  {
    hour: 14.0, // Afternoon
    elevationDeg: 52,
    azimuthDeg: 158,
    sunColorHex: 0xfff3de,
    sunIntensity: 2.95,
    hemiSkyHex: 0x8ebde8,
    hemiGroundHex: 0x917b60,
    hemiIntensity: 0.62,
    rimColorHex: 0xaec8e8,
    rimIntensity: 0.25,
    fogColorHex: 0xdad0c3,
    turbidity: 5.0,
    rayleigh: 1.08,
    mieCoefficient: 0.0052,
    mieDirectionalG: 0.77,
    exposure: 0.94,
    environmentIntensity: 0.64,
    cloudTintHex: 0xfffbf4,
    cloudShadowHex: 0xa5b4c7,
    cloudOpacity: 0.48,
    nightFactor: 0.0,
    bloomThreshold: 1.82,
    bloomStrength: 0.038,
    gradeWarmth: 0.05,
    gradeContrast: 1.06,
  },
  {
    hour: 17.65, // Golden Hour
    elevationDeg: 11.5,
    azimuthDeg: 238,
    sunColorHex: 0xffa852,
    sunIntensity: 2.65,
    hemiSkyHex: 0x849fc9,
    hemiGroundHex: 0x73563c,
    hemiIntensity: 0.62,
    rimColorHex: 0x88a0c7,
    rimIntensity: 0.3,
    fogColorHex: 0xd1a277,
    turbidity: 9.0,
    rayleigh: 2.45,
    mieCoefficient: 0.0115,
    mieDirectionalG: 0.86,
    exposure: 1.01,
    environmentIntensity: 0.62,
    cloudTintHex: 0xffd0a0,
    cloudShadowHex: 0x8087a6,
    cloudOpacity: 0.54,
    nightFactor: 0.1,
    bloomThreshold: 1.5,
    bloomStrength: 0.062,
    gradeWarmth: 0.24,
    gradeContrast: 1.07,
  },
  {
    hour: 18.65, // Dusk
    elevationDeg: 3.2,
    azimuthDeg: 256,
    sunColorHex: 0xff8547,
    sunIntensity: 1.12,
    hemiSkyHex: 0x5c72a8,
    hemiGroundHex: 0x4b382d,
    hemiIntensity: 0.78,
    rimColorHex: 0x6b84ba,
    rimIntensity: 0.32,
    fogColorHex: 0x564e6b,
    turbidity: 9.8,
    rayleigh: 2.9,
    mieCoefficient: 0.014,
    mieDirectionalG: 0.87,
    exposure: 1.18,
    environmentIntensity: 0.56,
    cloudTintHex: 0xeb8d72,
    cloudShadowHex: 0x404260,
    cloudOpacity: 0.56,
    nightFactor: 0.72,
    bloomThreshold: 1.0,
    bloomStrength: 0.125,
    gradeWarmth: 0.07,
    gradeContrast: 1.08,
  },
  {
    hour: 19.6,
    elevationDeg: -6.0,
    azimuthDeg: 270,
    sunColorHex: 0x7292c4,
    sunIntensity: 0.28,
    hemiSkyHex: 0x26395c,
    hemiGroundHex: 0x1d1917,
    hemiIntensity: 0.44,
    rimColorHex: 0x3a5485,
    rimIntensity: 0.22,
    fogColorHex: 0x141b2c,
    turbidity: 3.2,
    rayleigh: 0.9,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.72,
    exposure: 1.18,
    environmentIntensity: 0.32,
    cloudTintHex: 0x4c5d7e,
    cloudShadowHex: 0x192133,
    cloudOpacity: 0.42,
    nightFactor: 0.96,
    bloomThreshold: 0.85,
    bloomStrength: 0.15,
    gradeWarmth: -0.06,
    gradeContrast: 1.08,
  },
  {
    hour: 21.25, // Night
    elevationDeg: 38.0, // Lunar key elevation so city retains subtle moonlight relief shadows
    azimuthDeg: 215,
    sunColorHex: 0x88aee8,
    sunIntensity: 0.48,
    hemiSkyHex: 0x304a78,
    hemiGroundHex: 0x261d15,
    hemiIntensity: 0.58,
    rimColorHex: 0x426196,
    rimIntensity: 0.28,
    fogColorHex: 0x10192b,
    turbidity: 2.0,
    rayleigh: 0.65,
    mieCoefficient: 0.003,
    mieDirectionalG: 0.68,
    exposure: 1.26,
    environmentIntensity: 0.4,
    cloudTintHex: 0x405680,
    cloudShadowHex: 0x131b2c,
    cloudOpacity: 0.4,
    nightFactor: 1.0,
    bloomThreshold: 0.82,
    bloomStrength: 0.16,
    gradeWarmth: -0.05,
    gradeContrast: 1.08,
  },
  {
    hour: 23.5,
    elevationDeg: 46.0,
    azimuthDeg: 240,
    sunColorHex: 0x85a9e0,
    sunIntensity: 0.5,
    hemiSkyHex: 0x2f4875,
    hemiGroundHex: 0x281e16,
    hemiIntensity: 0.6,
    rimColorHex: 0x3d5b8e,
    rimIntensity: 0.24,
    fogColorHex: 0x10192b,
    turbidity: 1.8,
    rayleigh: 0.6,
    mieCoefficient: 0.003,
    mieDirectionalG: 0.68,
    exposure: 1.24,
    environmentIntensity: 0.4,
    cloudTintHex: 0x3d5278,
    cloudShadowHex: 0x121928,
    cloudOpacity: 0.38,
    nightFactor: 1.0,
    bloomThreshold: 0.85,
    bloomStrength: 0.14,
    gradeWarmth: -0.06,
    gradeContrast: 1.07,
  },
];

const _colorA = new THREE.Color();
const _colorB = new THREE.Color();

function lerpColorHex(hexA: number, hexB: number, t: number): number {
  _colorA.setHex(hexA);
  _colorB.setHex(hexB);
  _colorA.lerp(_colorB, t);
  return _colorA.getHex();
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function resolveSolarHour(
  preset: TimeOfDayPreset,
  solarHourOverride?: number | null,
): number {
  if (typeof solarHourOverride === 'number' && Number.isFinite(solarHourOverride)) {
    return THREE.MathUtils.clamp(solarHourOverride, 6.0, 23.5);
  }
  return PRESET_SOLAR_HOURS[preset] ?? PRESET_SOLAR_HOURS.afternoon;
}

export function inferNearestPreset(solarHour: number): TimeOfDayPreset {
  if (solarHour < 10.0) return 'morning';
  if (solarHour < 16.5) return 'afternoon';
  if (solarHour < 18.15) return 'goldenHour';
  if (solarHour < 19.3) return 'dusk';
  return 'night';
}

export function formatSolarHour(solarHour: number): string {
  const clamped = THREE.MathUtils.clamp(solarHour, 0, 23.99);
  const h = Math.floor(clamped);
  const m = Math.round((clamped - h) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function evaluateKarachiAtmosphereState(
  preset: TimeOfDayPreset,
  solarHourOverride?: number | null,
): KarachiAtmosphereState {
  const hour = resolveSolarHour(preset, solarHourOverride);

  let a = KEYFRAMES[0];
  let b = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (hour >= KEYFRAMES[i].hour && hour <= KEYFRAMES[i + 1].hour) {
      a = KEYFRAMES[i];
      b = KEYFRAMES[i + 1];
      break;
    }
  }
  if (hour >= b.hour) {
    a = b;
  }

  const span = Math.max(0.0001, b.hour - a.hour);
  const t = a === b ? 0 : THREE.MathUtils.smoothstep((hour - a.hour) / span, 0, 1);

  return {
    solarHour: hour,
    elevationDeg: lerp(a.elevationDeg, b.elevationDeg, t),
    azimuthDeg: lerp(a.azimuthDeg, b.azimuthDeg, t),
    sunColorHex: lerpColorHex(a.sunColorHex, b.sunColorHex, t),
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
    hemiSkyHex: lerpColorHex(a.hemiSkyHex, b.hemiSkyHex, t),
    hemiGroundHex: lerpColorHex(a.hemiGroundHex, b.hemiGroundHex, t),
    hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
    rimColorHex: lerpColorHex(a.rimColorHex, b.rimColorHex, t),
    rimIntensity: lerp(a.rimIntensity, b.rimIntensity, t),
    fogColorHex: lerpColorHex(a.fogColorHex, b.fogColorHex, t),
    turbidity: lerp(a.turbidity, b.turbidity, t),
    rayleigh: lerp(a.rayleigh, b.rayleigh, t),
    mieCoefficient: lerp(a.mieCoefficient, b.mieCoefficient, t),
    mieDirectionalG: lerp(a.mieDirectionalG, b.mieDirectionalG, t),
    exposure: lerp(a.exposure, b.exposure, t),
    environmentIntensity: lerp(a.environmentIntensity, b.environmentIntensity, t),
    cloudTintHex: lerpColorHex(a.cloudTintHex, b.cloudTintHex, t),
    cloudShadowHex: lerpColorHex(a.cloudShadowHex, b.cloudShadowHex, t),
    cloudOpacity: lerp(a.cloudOpacity, b.cloudOpacity, t),
    nightFactor: lerp(a.nightFactor, b.nightFactor, t),
    bloomThreshold: lerp(a.bloomThreshold, b.bloomThreshold, t),
    bloomStrength: lerp(a.bloomStrength, b.bloomStrength, t),
    gradeWarmth: lerp(a.gradeWarmth, b.gradeWarmth, t),
    gradeContrast: lerp(a.gradeContrast, b.gradeContrast, t),
  };
}
