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
  fogDensity: number;
  anisotropyCap: number;
  gtaoEnabled: boolean;
  bloomEnabled: boolean;
  smaaEnabled: boolean;
}

export const QUALITY_PROFILES: Record<GraphicsQuality, QualityProfile> = {
  low: {
    label: 'Low',
    description: 'Fastest frame rate, direct render, shadows off',
    maxPixelRatio: 1,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowCascades: 0,
    chunkLoadRadius: 2,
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
    fogDensity: 0.001,
    anisotropyCap: 4,
    gtaoEnabled: false,
    bloomEnabled: true,
    smaaEnabled: false,
  },
  high: {
    label: 'High',
    description: '3-cascade shadows, GTAO contact occlusion, bloom & SMAA',
    maxPixelRatio: 2,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowCascades: 3,
    chunkLoadRadius: 4,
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
  showDebugInfo: boolean;
  timeOfDay: TimeOfDayPreset;
  solarHour?: number | null;
  postProcessingEnabled: boolean;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  quality: 'high',
  cameraSensitivity: 1.0,
  showDebugInfo: false,
  timeOfDay: 'afternoon',
  solarHour: null,
  postProcessingEnabled: true,
};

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
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GAME_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const quality: GraphicsQuality =
      parsed.quality && parsed.quality in QUALITY_PROFILES
        ? parsed.quality
        : DEFAULT_GAME_SETTINGS.quality;
    const timeOfDay: TimeOfDayPreset =
      parsed.timeOfDay && VALID_TIMES.includes(parsed.timeOfDay)
        ? parsed.timeOfDay
        : DEFAULT_GAME_SETTINGS.timeOfDay;
    const cameraSensitivity =
      typeof parsed.cameraSensitivity === 'number' &&
      Number.isFinite(parsed.cameraSensitivity)
        ? Math.min(2.5, Math.max(0.3, parsed.cameraSensitivity))
        : DEFAULT_GAME_SETTINGS.cameraSensitivity;
    const showDebugInfo =
      typeof parsed.showDebugInfo === 'boolean'
        ? parsed.showDebugInfo
        : DEFAULT_GAME_SETTINGS.showDebugInfo;
    const solarHour =
      typeof parsed.solarHour === 'number' && Number.isFinite(parsed.solarHour)
        ? Math.min(23.5, Math.max(6.0, parsed.solarHour))
        : null;
    const postProcessingEnabled =
      typeof parsed.postProcessingEnabled === 'boolean'
        ? parsed.postProcessingEnabled
        : DEFAULT_GAME_SETTINGS.postProcessingEnabled;

    return {
      quality,
      cameraSensitivity,
      showDebugInfo,
      timeOfDay,
      solarHour,
      postProcessingEnabled,
    };
  } catch {
    return { ...DEFAULT_GAME_SETTINGS };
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
