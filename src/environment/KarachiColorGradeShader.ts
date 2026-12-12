import * as THREE from 'three';

/**
 * Linear-HDR filmic finishing & atmospheric lens shader applied before OutputPass (AgXToneMapping).
 * Provides Karachi warm-sandstone / cool-shadow split-toning, subtle S-curve contrast,
 * gentle optical vignette, and directional low-sun horizon scatter.
 */
export const KarachiColorGradeShader = {
  name: 'KarachiColorGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uWarmth: { value: 0.06 },
    uContrast: { value: 1.05 },
    uSaturation: { value: 1.06 },
    uVignette: { value: 0.14 },
    uSunGlare: { value: 0.0 },
    uSunScreenUv: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 1.777 },
    uNightFactor: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uWarmth;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uSunGlare;
    uniform vec2 uSunScreenUv;
    uniform float uAspect;
    uniform float uNightFactor;

    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));

      // Luminance in linear Rec.709
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

      // Split-tone: cool coastal shadow fill + warm Gizri sandstone highlight warmth
      float shadowWeight = 1.0 - smoothstep(0.02, 0.34, luma);
      float highlightWeight = smoothstep(0.26, 1.05, luma);

      vec3 shadowTint = mix(vec3(0.95, 0.98, 1.04), vec3(0.88, 0.94, 1.08), uNightFactor);
      vec3 warmHighlight = mix(vec3(1.0, 1.0, 1.0), vec3(1.05, 1.005, 0.94), clamp(uWarmth * 2.3 + 0.32, 0.0, 1.0));

      col *= mix(vec3(1.0), shadowTint, shadowWeight * 0.16);
      col *= mix(vec3(1.0), warmHighlight, highlightWeight * clamp(abs(uWarmth) * 1.2, 0.0, 0.38));

      // Gentle HDR contrast curve pivoted around mid-grey (0.18 in linear) without inflating bright sky
      vec3 contrasted = pow(max(col / 0.18, vec3(0.0001)), vec3(uContrast)) * 0.18;
      float contrastMask = 1.0 - smoothstep(0.8, 1.8, luma) * 0.6;
      col = mix(col, contrasted, 0.5 * contrastMask);

      // Subtle saturation polish
      float postLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(postLuma), col, uSaturation);

      // Focused low-sun lens warmth when looking directly into low Golden Hour / Morning sun
      if (uSunGlare > 0.001) {
        vec2 d = (vUv - uSunScreenUv) * vec2(uAspect, 1.0);
        float radial = exp(-dot(d, d) * 6.5);
        col += vec3(1.0, 0.74, 0.45) * radial * uSunGlare;
      }

      // Soft photographic lens vignette
      vec2 centered = vUv - 0.5;
      float distSq = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.22, 0.76, distSq) * uVignette;
      col *= vig;

      gl_FragColor = vec4(max(col, vec3(0.0)), texel.a);
    }
  `,
};
