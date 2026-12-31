export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type TimeOfDayPreset =
  | 'morning'
  | 'afternoon'
  | 'goldenHour'
  | 'dusk'
  | 'night';

export interface QualityProfile {
  label: string;
  description: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  shadowCascades: 0 | 2 | 3;
  chunkLoadRadius: number;
  drawDistanceMeters: number;
  fogDensity: number;
  anisotropyCap: number;
  gtaoEnabled: boolean;
  bloomEnabled: boolean;
  smaaEnabled: boolean;
}

export const QUALITY_PROFILES: Record<GraphicsQuality, QualityProfile> = {
  low: {
    label: 'Low',
    description: 'Low-spec laptops & phones: 1x scale, shadows off, compact horizon',
    maxPixelRatio: 1,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowCascades: 0,
    chunkLoadRadius: 2,
    drawDistanceMeters: 550,
    fogDensity: 0.0014,
    anisotropyCap: 1,
    gtaoEnabled: false,
    bloomEnabled: false,
    smaaEnabled: false,
  },
  medium: {
    label: 'Medium',
    description: 'Balanced urban detail, 2-cascade shadows, HDR bloom & AgX grading',
    maxPixelRatio: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowCascades: 2,
    chunkLoadRadius: 3,
    drawDistanceMeters: 900,
    fogDensity: 0.001,
    anisotropyCap: 4,
    gtaoEnabled: false,
    bloomEnabled: true,
    smaaEnabled: false,
  },
  high: {
    label: 'High',
    description: 'Full visuals: 3-cascade shadows, GTAO, HDR bloom & SMAA',
    maxPixelRatio: 2,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowCascades: 3,
    chunkLoadRadius: 4,
    drawDistanceMeters: 1350,
    fogDensity: 0.00072,
    anisotropyCap: 8,
    gtaoEnabled: true,
    bloomEnabled: true,
    smaaEnabled: true,
  },
  ultra: {
    label: 'Ultra',
    description: 'Maximum horizon, 2048px cascades, full GTAO, bloom & SMAA',
    maxPixelRatio: 2,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowCascades: 3,
    chunkLoadRadius: 5,
    drawDistanceMeters: 1650,
    fogDensity: 0.00052,
    anisotropyCap: 16,
    gtaoEnabled: true,
    bloomEnabled: true,
    smaaEnabled: true,
  },
};

export interface GameSettings {
  quality: GraphicsQuality;
  cameraSensitivity: number;
  showFpsCounter: boolean;
  showDebugInfo: boolean;
  timeOfDay: TimeOfDayPreset;
  solarHour?: number | null;
  postProcessingEnabled: boolean;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  quality: 'high',
  cameraSensitivity: 1.0,
  showFpsCounter: false,
  showDebugInfo: false,
  timeOfDay: 'afternoon',
  solarHour: null,
  postProcessingEnabled: true,
};

export function detectMobileOrLowMemoryDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  const deviceMem = (navigator as { deviceMemory?: number }).deviceMemory;
  if (typeof deviceMem === 'number' && deviceMem <= 4) {
    return true;
  }
  const minScreen = Math.min(window.screen?.width || 1920, window.screen?.height || 1080);
  if ((navigator.maxTouchPoints || 0) > 1 && minScreen <= 900) {
    return true;
  }
  return false;
}

export function resolveSafeRuntimeProfile(
  profile: QualityProfile,
  isMobile: boolean,
  isSoftwareGl: boolean,
): QualityProfile {
  if (isSoftwareGl) {
    return {
      ...profile,
      maxPixelRatio: 1,
      shadowsEnabled: false,
      shadowCascades: 0,
      drawDistanceMeters: Math.min(profile.drawDistanceMeters, 1150),
      anisotropyCap: 1,
      gtaoEnabled: false,
      bloomEnabled: false,
      smaaEnabled: false,
    };
  }
  if (isMobile) {
    return {
      ...profile,
      maxPixelRatio: Math.min(profile.maxPixelRatio, 1.25),
      shadowsEnabled: false,
      shadowMapSize: 512,
      shadowCascades: 0,
      chunkLoadRadius: Math.min(profile.chunkLoadRadius, 3),
      drawDistanceMeters: Math.min(profile.drawDistanceMeters, 650),
      anisotropyCap: Math.min(profile.anisotropyCap, 2),
      gtaoEnabled: false,
      bloomEnabled: false,
      smaaEnabled: false,
    };
  }
  return profile;
}

const VALID_TIMES: readonly TimeOfDayPreset[] = [
  'morning',
  'afternoon',
  'goldenHour',
  'dusk',
  'night',
];

const SETTINGS_STORAGE_KEY = 'karachi_open_world_settings_v1';

export function loadGameSettings(): GameSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_GAME_SETTINGS };
  }
  const isMobile = detectMobileOrLowMemoryDevice();
  const fallbackSettings: GameSettings = isMobile
    ? {
        ...DEFAULT_GAME_SETTINGS,
        quality: 'low',
        postProcessingEnabled: false,
      }
    : { ...DEFAULT_GAME_SETTINGS };

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return fallbackSettings;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const quality: GraphicsQuality =
      parsed.quality && parsed.quality in QUALITY_PROFILES
        ? parsed.quality
        : fallbackSettings.quality;
    const timeOfDay: TimeOfDayPreset =
      parsed.timeOfDay && VALID_TIMES.includes(parsed.timeOfDay)
        ? parsed.timeOfDay
        : fallbackSettings.timeOfDay;
    const cameraSensitivity =
      typeof parsed.cameraSensitivity === 'number' &&
      Number.isFinite(parsed.cameraSensitivity)
        ? Math.min(2.5, Math.max(0.3, parsed.cameraSensitivity))
        : fallbackSettings.cameraSensitivity;
    const showFpsCounter =
      typeof parsed.showFpsCounter === 'boolean'
        ? parsed.showFpsCounter
        : fallbackSettings.showFpsCounter;
    const showDebugInfo =
      typeof parsed.showDebugInfo === 'boolean'
        ? parsed.showDebugInfo
        : fallbackSettings.showDebugInfo;
    const solarHour =
      typeof parsed.solarHour === 'number' && Number.isFinite(parsed.solarHour)
        ? Math.min(23.5, Math.max(6.0, parsed.solarHour))
        : null;
    const postProcessingEnabled =
      typeof parsed.postProcessingEnabled === 'boolean'
        ? parsed.postProcessingEnabled
        : fallbackSettings.postProcessingEnabled;

    return {
      quality,
      cameraSensitivity,
      showFpsCounter,
      showDebugInfo,
      timeOfDay,
      solarHour,
      postProcessingEnabled,
    };
  } catch {
    return fallbackSettings;
  }
}

export function saveGameSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode restriction errors
  }
}
