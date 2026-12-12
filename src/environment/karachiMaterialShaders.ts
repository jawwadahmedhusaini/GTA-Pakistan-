import * as THREE from 'three';
import { chainMaterialOnBeforeCompile } from './materialShaderHook';

export interface KarachiWorldShaderUniforms {
  uTime: { value: number };
  uNightFactor: { value: number };
  uSunDir: { value: THREE.Vector3 };
}

export const KARACHI_WORLD_SHADER_UNIFORMS: KarachiWorldShaderUniforms = {
  uTime: { value: 0 },
  uNightFactor: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.3, 0.7, 0.3).normalize() },
};

export function updateKarachiWorldShaderUniforms(
  elapsedSeconds: number,
  nightFactor: number,
  sunDirection: THREE.Vector3,
): void {
  KARACHI_WORLD_SHADER_UNIFORMS.uTime.value = elapsedSeconds;
  KARACHI_WORLD_SHADER_UNIFORMS.uNightFactor.value = nightFactor;
  KARACHI_WORLD_SHADER_UNIFORMS.uSunDir.value.copy(sunDirection).normalize();
}

export interface KarachiWeatheringOptions {
  kind: 'masonry' | 'asphalt' | 'turf';
  dampHeight?: number;
  streakStrength?: number;
  dustStrength?: number;
  sheenStrength?: number;
}

export interface KarachiWindowParallaxOptions {
  parallaxDepth?: number;
  fresnelStrength?: number;
  cellScale?: number;
  nightGlowStrength?: number;
}

export interface KarachiFoliageSwayOptions {
  mode: 'neem' | 'palm';
  amplitude?: number;
  speed?: number;
}

const GLSL_NOISE_HELPERS = /* glsl */ `
float kHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float kValueNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = kHash12(i);
  float b = kHash12(i + vec2(1.0, 0.0));
  float c = kHash12(i + vec2(0.0, 1.0));
  float d = kHash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

function injectWorldVarsVertex(
  shader: THREE.WebGLProgramParametersWithUniforms,
  includeNormal: boolean,
): void {
  const header = includeNormal
    ? 'varying vec3 vKarachiWorldPos;\nvarying vec3 vKarachiWorldNormal;\n#include <common>'
    : 'varying vec3 vKarachiWorldPos;\n#include <common>';

  shader.vertexShader = shader.vertexShader.replace('#include <common>', header);

  const worldSnippet = includeNormal
    ? /* glsl */ `
#include <project_vertex>
vec4 kWorldPos = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  kWorldPos = batchingMatrix * kWorldPos;
#endif
#ifdef USE_INSTANCING
  kWorldPos = instanceMatrix * kWorldPos;
#endif
kWorldPos = modelMatrix * kWorldPos;
vKarachiWorldPos = kWorldPos.xyz;

vec3 kWorldNorm = objectNormal;
#ifdef USE_BATCHING
  kWorldNorm = mat3( batchingMatrix ) * kWorldNorm;
#endif
#ifdef USE_INSTANCING
  kWorldNorm = mat3( instanceMatrix ) * kWorldNorm;
#endif
kWorldNorm = mat3( modelMatrix ) * kWorldNorm;
float kNormLen = length( kWorldNorm );
vKarachiWorldNormal = kNormLen > 0.0001 ? kWorldNorm / kNormLen : vec3( 0.0, 1.0, 0.0 );
`
    : /* glsl */ `
#include <project_vertex>
vec4 kWorldPos = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  kWorldPos = batchingMatrix * kWorldPos;
#endif
#ifdef USE_INSTANCING
  kWorldPos = instanceMatrix * kWorldPos;
#endif
kWorldPos = modelMatrix * kWorldPos;
vKarachiWorldPos = kWorldPos.xyz;
`;

  shader.vertexShader = shader.vertexShader.replace(
    '#include <project_vertex>',
    worldSnippet,
  );
}

/**
 * Attaches world-space weathered Karachi PBR detail:
 * - 'masonry': rising plinth dampness & street dust (0..1.7m), monsoon rain-wash streaks,
 *   and broad multi-meter facade/rooftop tonal & roughness variation.
 * - 'asphalt': worn tire-lane specular sheen modulation, edge curb dust, and macro tarmac patches.
 */
export function applyKarachiWeatheringShader(
  material: THREE.Material,
  options: KarachiWeatheringOptions,
): void {
  const dampHeight = options.dampHeight ?? 1.65;
  const streakStrength = options.streakStrength ?? 0.065;
  const dustStrength = options.dustStrength ?? 0.085;
  const sheenStrength = options.sheenStrength ?? 0.14;

  const tag = `k_weather_${options.kind}_${dampHeight.toFixed(2)}_${streakStrength.toFixed(2)}_${dustStrength.toFixed(2)}_${sheenStrength.toFixed(2)}`;

  chainMaterialOnBeforeCompile(material, tag, (shader) => {
    shader.uniforms.uKarachiDampHeight = { value: dampHeight };
    shader.uniforms.uKarachiStreakStrength = { value: streakStrength };
    shader.uniforms.uKarachiDustStrength = { value: dustStrength };
    shader.uniforms.uKarachiSheenStrength = { value: sheenStrength };

    injectWorldVarsVertex(shader, true);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
#include <common>
varying vec3 vKarachiWorldPos;
varying vec3 vKarachiWorldNormal;
uniform float uKarachiDampHeight;
uniform float uKarachiStreakStrength;
uniform float uKarachiDustStrength;
uniform float uKarachiSheenStrength;
${GLSL_NOISE_HELPERS}
`,
    );

    if (options.kind === 'masonry') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
#include <map_fragment>
float kIsWall = 1.0 - smoothstep(0.42, 0.72, abs(vKarachiWorldNormal.y));
float kMacro = kValueNoise2(vKarachiWorldPos.xz * 0.085 + vec2(vKarachiWorldPos.y * 0.065));
float kDetail = kValueNoise2(vKarachiWorldPos.xz * 0.52 - vec2(vKarachiWorldPos.y * 0.31));
float kLimePatch = smoothstep(0.60, 0.88, kValueNoise2(vKarachiWorldPos.xz * 0.16 + vec2(3.7, vKarachiWorldPos.y * 0.11)));

// Plinth rising dampness & coastal Saddar street dust (0 .. dampHeight meters)
float kPlinthMask = kIsWall * (1.0 - smoothstep(0.08, max(0.35, uKarachiDampHeight), max(0.0, vKarachiWorldPos.y)));
float kCurbGrit = kIsWall * (1.0 - smoothstep(0.0, 0.62, max(0.0, vKarachiWorldPos.y)));

// Vertical monsoon rain-wash streaks along walls
float kHorizCoord = dot(vKarachiWorldPos.xz, vec2(0.79, 0.61));
float kStreakBand = kValueNoise2(vec2(kHorizCoord * 0.42, vKarachiWorldPos.y * 0.045));
float kStreakFine = kValueNoise2(vec2(kHorizCoord * 1.65 + 4.1, vKarachiWorldPos.y * 0.07));
float kRainStreak = kIsWall * smoothstep(0.42, 0.92, kStreakBand * 0.65 + kStreakFine * 0.35);

// Multi-meter facade/rooftop tonal variation & subtle lime efflorescence
float kToneShift = (kMacro - 0.5) * 0.13 + (kDetail - 0.5) * 0.06;
diffuseColor.rgb *= clamp(1.0 + kToneShift - kRainStreak * uKarachiStreakStrength, 0.76, 1.15);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.07 + vec3(0.04, 0.036, 0.028), kLimePatch * 0.24 * kIsWall);

// Warm Karachi dust tint mixed into lower plinth and horizontal dust-catching surfaces
vec3 kDustTone = vec3(0.56, 0.50, 0.41);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.78 + kDustTone * 0.14, kPlinthMask * uKarachiDustStrength * 5.2);
diffuseColor.rgb *= 1.0 - kCurbGrit * 0.16;
`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
#include <roughnessmap_fragment>
float kRoughWall = 1.0 - smoothstep(0.42, 0.72, abs(vKarachiWorldNormal.y));
float kRoughPlinth = kRoughWall * (1.0 - smoothstep(0.08, max(0.35, uKarachiDampHeight), max(0.0, vKarachiWorldPos.y)));
float kRoughPatch = kValueNoise2(vKarachiWorldPos.xz * 0.17 + vec2(vKarachiWorldPos.y * 0.11));
roughnessFactor = clamp(roughnessFactor + kRoughPlinth * 0.09 + (kRoughPatch - 0.5) * 0.11, 0.34, 0.98);
`,
      );
    } else if (options.kind === 'turf') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
#include <map_fragment>
float kTurfMacro = kValueNoise2(vKarachiWorldPos.xz * 0.055 + vec2(2.3, 7.1));
float kTurfMid = kValueNoise2(vKarachiWorldPos.xz * 0.21 - vec2(4.1, 1.8));
float kTurfBlade = kValueNoise2(vKarachiWorldPos.xz * 1.45 + vec2(kTurfMid * 2.1, kTurfMacro * 1.9));
float kTurfMicro = kValueNoise2(vKarachiWorldPos.xz * 4.8);

// Multi-scale subtropical Karachi grass variation: lush emerald-olive patches + dry coastal sandy soil wear
vec3 kLushMeadow = vec3(0.24, 0.36, 0.16);
vec3 kDryBermuda = vec3(0.46, 0.41, 0.26);
float kLushMask = smoothstep(0.34, 0.78, kTurfMacro * 0.62 + kTurfMid * 0.38);
float kDrySoilMask = smoothstep(0.56, 0.92, (1.0 - kTurfMacro) * 0.58 + (1.0 - kTurfMid) * 0.42) * clamp(uKarachiDustStrength * 5.0, 0.15, 0.85);
float kBladeShade = 0.86 + (kTurfBlade - 0.5) * 0.18 + (kTurfMicro - 0.5) * 0.11;

diffuseColor.rgb = mix(diffuseColor.rgb * 0.92, kLushMeadow, kLushMask * 0.34);
diffuseColor.rgb = mix(diffuseColor.rgb, kDryBermuda, kDrySoilMask * 0.48);
diffuseColor.rgb *= kBladeShade;
`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
#include <roughnessmap_fragment>
float kTurfRoughPatch = kValueNoise2(vKarachiWorldPos.xz * 0.18);
roughnessFactor = clamp(roughnessFactor + (kTurfRoughPatch - 0.5) * 0.08 + 0.04, 0.84, 0.98);
`,
      );
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
#include <map_fragment>
float kRoadMacro = kValueNoise2(vKarachiWorldPos.xz * 0.036);
float kRoadWarp = kValueNoise2(vKarachiWorldPos.xz * 0.11 + vec2(5.2, 1.9));
float kRoadMid = kValueNoise2(vKarachiWorldPos.xz * 0.28 + vec2(kRoadWarp * 1.4, kRoadMacro * 1.2));
float kRoadGrain = kValueNoise2(vKarachiWorldPos.xz * 1.9);
float kWearPatch = smoothstep(0.36, 0.74, kRoadMacro * 0.55 + kRoadMid * 0.45);
float kAsphaltShade = (kRoadMacro - 0.5) * 0.11 + (kRoadMid - 0.5) * 0.07 + (kRoadGrain - 0.5) * 0.045 - kWearPatch * 0.045;
vec3 kSandDust = vec3(0.42, 0.37, 0.30);
float kEdgeDust = smoothstep(0.56, 0.92, kRoadWarp * 0.58 + kRoadMacro * 0.42) * uKarachiDustStrength;
diffuseColor.rgb = diffuseColor.rgb * clamp(1.0 + kAsphaltShade, 0.82, 1.14) + kSandDust * (kEdgeDust * 0.24);
`,
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
#include <roughnessmap_fragment>
float kTireMacro = kValueNoise2(vKarachiWorldPos.xz * 0.036);
float kTireWarp = kValueNoise2(vKarachiWorldPos.xz * 0.11 + vec2(5.2, 1.9));
float kTirePatch = smoothstep(0.34, 0.76, kTireMacro * 0.55 + kValueNoise2(vKarachiWorldPos.xz * 0.28 + vec2(kTireWarp * 1.4, kTireMacro * 1.2)) * 0.45);
float kDustRough = smoothstep(0.56, 0.92, kTireWarp * 0.58 + kTireMacro * 0.42) * 0.08;
roughnessFactor = clamp(roughnessFactor - kTirePatch * uKarachiSheenStrength + kDustRough, 0.52, 0.97);
`,
      );
    }
  });
}

/**
 * Adds tangent-space faux interior parallax depth behind glass panes,
 * Schlick Fresnel glazing sheen at grazing angles, and Stage 4D-ready
 * warm interior window radiance keyed to `KARACHI_WORLD_SHADER_UNIFORMS.uNightFactor`.
 */
export function applyKarachiWindowParallaxShader(
  material: THREE.Material,
  options: KarachiWindowParallaxOptions = {},
): void {
  const parallaxDepth = options.parallaxDepth ?? 0.22;
  const fresnelStrength = options.fresnelStrength ?? 0.34;
  const cellScale = options.cellScale ?? 2.0;
  const nightGlowStrength = options.nightGlowStrength ?? 0.42;

  const tag = `k_win_parallax_${cellScale.toFixed(1)}_${parallaxDepth.toFixed(2)}`;

  chainMaterialOnBeforeCompile(material, tag, (shader) => {
    shader.uniforms.uNightFactor = KARACHI_WORLD_SHADER_UNIFORMS.uNightFactor;
    shader.uniforms.uSunDir = KARACHI_WORLD_SHADER_UNIFORMS.uSunDir;
    shader.uniforms.uParallaxDepth = { value: parallaxDepth };
    shader.uniforms.uFresnelStrength = { value: fresnelStrength };
    shader.uniforms.uCellScale = { value: cellScale };
    shader.uniforms.uNightGlowStrength = { value: nightGlowStrength };

    injectWorldVarsVertex(shader, true);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
#include <common>
varying vec3 vKarachiWorldPos;
varying vec3 vKarachiWorldNormal;
uniform float uNightFactor;
uniform vec3 uSunDir;
uniform float uParallaxDepth;
uniform float uFresnelStrength;
uniform float uCellScale;
uniform float uNightGlowStrength;
${GLSL_NOISE_HELPERS}

mat3 kWindowTangentFrame(vec3 eyePos, vec3 surfNorm, vec2 uv) {
  vec3 q0 = dFdx(eyePos);
  vec3 q1 = dFdy(eyePos);
  vec2 st0 = dFdx(uv);
  vec2 st1 = dFdy(uv);
  vec3 N = normalize(surfNorm);
  vec3 q1perp = cross(q1, N);
  vec3 q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float invDet = det < 1e-8 ? 0.0 : inversesqrt(det);
  return mat3(T * invDet, B * invDet, N);
}
`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
#include <map_fragment>
vec3 kViewDir = normalize(vViewPosition);
vec3 kSurfNorm = normalize(vNormal);
float kNdv = clamp(abs(dot(kSurfNorm, kViewDir)), 0.0, 1.0);
float kGlassFresnel = pow(1.0 - kNdv, 3.6);

float kIsPane = 1.0;
#ifdef USE_ROUGHNESSMAP
  float kPaneRough = texture2D(roughnessMap, vRoughnessMapUv).g;
  kIsPane = 1.0 - smoothstep(0.32, 0.56, kPaneRough);
#endif

vec2 kTileId = floor(vKarachiWorldPos.xz * 0.35 + vec2(0.0, vKarachiWorldPos.y * 0.32));
float kRoomSeed = kHash12(kTileId);

#ifdef USE_MAP
  vec2 kRoomLocalUv = fract(vMapUv * max(1.0, uCellScale));
  mat3 kTbn = kWindowTangentFrame(-vViewPosition, kSurfNorm, vMapUv);
  vec3 kViewTangent = vec3(
    dot(kTbn[0], kViewDir),
    dot(kTbn[1], kViewDir),
    max(0.28, abs(dot(kTbn[2], kViewDir)))
  );
  vec2 kParallaxShift = (kViewTangent.xy / kViewTangent.z) * uParallaxDepth;
  vec2 kRoomUv = clamp(kRoomLocalUv + kParallaxShift, 0.04, 0.96);

  // Recessed interior room shading (upper ceiling glow, back wall depth, vertical curtain/divider)
  float kRoomAO = smoothstep(0.02, 0.24, kRoomUv.x) * smoothstep(0.02, 0.24, 1.0 - kRoomUv.x);
  kRoomAO *= smoothstep(0.02, 0.22, kRoomUv.y) * smoothstep(0.02, 0.26, 1.0 - kRoomUv.y);
  float kCeilingBand = smoothstep(0.62, 0.94, kRoomUv.y);
  float kCurtainMask = kRoomSeed > 0.45 ? smoothstep(0.38, 0.44, kRoomUv.x) : 0.65;
  vec3 kInteriorTint = mix(vec3(0.03, 0.045, 0.07), vec3(0.16, 0.14, 0.12), kCeilingBand * kCurtainMask) * (0.40 + 0.60 * kRoomAO);

  // Subtle exterior sky sheen from Fresnel at grazing angle (preserves rich dark architectural glazing)
  vec3 kDaySkyRefl = mix(vec3(0.28, 0.38, 0.50), vec3(0.76, 0.62, 0.45), smoothstep(0.05, 0.45, 1.0 - max(0.0, uSunDir.y)));
  vec3 kFresnelTint = mix(kDaySkyRefl, vec3(0.08, 0.11, 0.18), uNightFactor);

  diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, kInteriorTint, 0.48), kIsPane);
  diffuseColor.rgb = mix(diffuseColor.rgb, kFresnelTint, kIsPane * kGlassFresnel * (uFresnelStrength * 0.82));
#endif
`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
#include <roughnessmap_fragment>
float kGlassNdv = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
float kGlassFresnelR = pow(1.0 - kGlassNdv, 3.6);
float kRoughMask = 1.0;
#ifdef USE_ROUGHNESSMAP
  kRoughMask = 1.0 - smoothstep(0.32, 0.56, texture2D(roughnessMap, vRoughnessMapUv).g);
#endif
roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.46, kGlassFresnelR * kRoughMask), 0.06, 0.95);
`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
#include <emissivemap_fragment>
#ifdef USE_MAP
  float kLitSeed = kHash12(floor(vKarachiWorldPos.xz * 0.28) + vec2(floor(vKarachiWorldPos.y * 0.30) * 17.3));
  float kRoomLit = smoothstep(0.52, 0.58, kLitSeed);
  float kGlassMask = 1.0;
  #ifdef USE_ROUGHNESSMAP
    kGlassMask = 1.0 - smoothstep(0.32, 0.56, texture2D(roughnessMap, vRoughnessMapUv).g);
  #endif
  vec2 kGlowCellUv = fract(vMapUv * max(1.0, uCellScale));
  float kEdgeVignette = smoothstep(0.02, 0.22, kGlowCellUv.x) * smoothstep(0.02, 0.22, 1.0 - kGlowCellUv.x);
  kEdgeVignette *= smoothstep(0.03, 0.24, kGlowCellUv.y) * smoothstep(0.02, 0.24, 1.0 - kGlowCellUv.y);
  float kUpperLamp = 0.52 + 0.48 * smoothstep(0.18, 0.88, kGlowCellUv.y);
  float kCurtainShade = fract(kLitSeed * 5.3) > 0.42
    ? mix(0.38, 1.0, smoothstep(0.34, 0.46, kGlowCellUv.x))
    : (0.76 + 0.24 * sin(kGlowCellUv.y * 36.0));
  float kHuePick = fract(kLitSeed * 9.7);
  vec3 kWarmIncandescent = vec3(1.0, 0.58, 0.22);
  vec3 kWarmLamp = vec3(1.0, 0.78, 0.42);
  vec3 kCoolTube = vec3(0.70, 0.86, 1.0);
  vec3 kInteriorLight = kHuePick > 0.84
    ? kCoolTube
    : mix(kWarmIncandescent, kWarmLamp, clamp(kHuePick / 0.84, 0.0, 1.0));
  float kDepthMod = (0.34 + 0.66 * kEdgeVignette) * kUpperLamp * kCurtainShade;
  float kNightRamp = smoothstep(0.18, 0.88, uNightFactor);
  totalEmissiveRadiance += kInteriorLight * kDepthMod * kGlassMask * kRoomLit * kNightRamp * uNightGlowStrength;
#endif
`,
    );
  });
}

/**
 * Illuminates Saddar bilingual Urdu/English shopfront signboard fascias cleanly at dusk and night
 * via `KARACHI_WORLD_SHADER_UNIFORMS.uNightFactor`, remaining strictly unlit during full daylight.
 */
export function applyKarachiSignboardNightGlowShader(
  material: THREE.Material,
  glowStrength: number = 1.35,
): void {
  const tag = `k_sign_glow_${glowStrength.toFixed(2)}`;
  chainMaterialOnBeforeCompile(material, tag, (shader) => {
    shader.uniforms.uNightFactor = KARACHI_WORLD_SHADER_UNIFORMS.uNightFactor;
    shader.uniforms.uSignGlowStrength = { value: glowStrength };

    injectWorldVarsVertex(shader, false);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
#include <common>
varying vec3 vKarachiWorldPos;
uniform float uNightFactor;
uniform float uSignGlowStrength;
${GLSL_NOISE_HELPERS}
`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
#include <emissivemap_fragment>
float kSignSeed = kHash12(floor(vKarachiWorldPos.xz * 0.42));
float kSignActive = smoothstep(0.06, 0.14, kSignSeed); // ~92% of shops lit open after dark
float kSignNight = smoothstep(0.14, 0.78, uNightFactor);
float kWarmTube = 0.88 + 0.32 * fract(kSignSeed * 7.3);
totalEmissiveRadiance *= kSignNight * kSignActive * kWarmTube * uSignGlowStrength;
`,
    );
  });
}

/**
 * Adds Arabian Sea SW breeze sway to Neem leaf canopies/shrubs and Date Palm crowns.
 */
export function applyKarachiFoliageSwayShader(
  material: THREE.Material,
  options: KarachiFoliageSwayOptions,
): void {
  const amplitude = options.amplitude ?? (options.mode === 'palm' ? 0.11 : 0.06);
  const speed = options.speed ?? (options.mode === 'palm' ? 1.55 : 1.75);
  const tag = `k_foliage_${options.mode}_${amplitude.toFixed(2)}`;

  chainMaterialOnBeforeCompile(material, tag, (shader) => {
    shader.uniforms.uTime = KARACHI_WORLD_SHADER_UNIFORMS.uTime;
    shader.uniforms.uSwayAmplitude = { value: amplitude };
    shader.uniforms.uSwaySpeed = { value: speed };

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      /* glsl */ `
#include <common>
uniform float uTime;
uniform float uSwayAmplitude;
uniform float uSwaySpeed;
`,
    );

    const swaySnippet =
      options.mode === 'palm'
        ? /* glsl */ `
#include <begin_vertex>
vec4 kFoliageWorld = vec4( position, 1.0 );
#ifdef USE_INSTANCING
  kFoliageWorld = instanceMatrix * kFoliageWorld;
#endif
kFoliageWorld = modelMatrix * kFoliageWorld;
float kRadialFrond = clamp( length( position.xz - vec2( 0.45, 0.0 ) ) * 0.48, 0.0, 1.35 );
float kPhase = dot( kFoliageWorld.xz, vec2( 0.23, 0.31 ) );
float kGust = sin( uTime * uSwaySpeed + kPhase ) + 0.35 * sin( uTime * ( uSwaySpeed * 2.15 ) + kFoliageWorld.x * 0.8 );
float kDroop = cos( uTime * ( uSwaySpeed * 1.4 ) + kPhase * 1.3 ) * 0.25;
transformed.x += kGust * uSwayAmplitude * kRadialFrond * 0.78;
transformed.z += kGust * uSwayAmplitude * kRadialFrond * 0.62;
transformed.y += kDroop * uSwayAmplitude * kRadialFrond * 0.45;
`
        : /* glsl */ `
#include <begin_vertex>
vec4 kFoliageWorld = vec4( position, 1.0 );
#ifdef USE_INSTANCING
  kFoliageWorld = instanceMatrix * kFoliageWorld;
#endif
kFoliageWorld = modelMatrix * kFoliageWorld;
float kHeightWeight = smoothstep( 0.35, 2.2, max( 0.0, kFoliageWorld.y ) );
float kCrownRipple = sin( uTime * uSwaySpeed + kFoliageWorld.x * 0.37 + kFoliageWorld.z * 0.29 );
float kLeafFlutter = sin( uTime * ( uSwaySpeed * 2.45 ) + kFoliageWorld.x * 1.35 - kFoliageWorld.z * 1.15 + kFoliageWorld.y * 0.9 ) * 0.32;
float kTotalSway = ( kCrownRipple + kLeafFlutter ) * uSwayAmplitude * kHeightWeight;
transformed.x += kTotalSway * 0.78;
transformed.z += kTotalSway * 0.62;
transformed.y += kLeafFlutter * uSwayAmplitude * kHeightWeight * 0.28;
`;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      swaySnippet,
    );
  });
}
