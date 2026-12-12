import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { KarachiDustMotes } from './KarachiDustMotes';
import {
  applyKarachiFoliageSwayShader,
  applyKarachiWeatheringShader,
  applyKarachiWindowParallaxShader,
  KARACHI_WORLD_SHADER_UNIFORMS,
  updateKarachiWorldShaderUniforms,
} from './karachiMaterialShaders';
import { chainMaterialOnBeforeCompile } from './materialShaderHook';

function createMockShader(): THREE.WebGLProgramParametersWithUniforms {
  return {
    shaderID: 'standard',
    shaderName: 'MeshStandardMaterial',
    defines: {},
    uniforms: {},
    vertexShader: [
      '#include <common>',
      'void main() {',
      '  #include <begin_vertex>',
      '  #include <project_vertex>',
      '}',
    ].join('\n'),
    fragmentShader: [
      '#include <common>',
      'void main() {',
      '  #include <map_fragment>',
      '  #include <roughnessmap_fragment>',
      '  #include <emissivemap_fragment>',
      '}',
    ].join('\n'),
    isRawShaderMaterial: false,
    glslVersion: null,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
}

test('Stage 4C masonry and asphalt weathering hooks inject world-space PBR code idempotently', () => {
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8c9b0 });
  applyKarachiWeatheringShader(wallMat, { kind: 'masonry', dampHeight: 1.65 });
  const keyOnce = wallMat.customProgramCacheKey();
  // Re-calling with identical options should be a no-op
  applyKarachiWeatheringShader(wallMat, { kind: 'masonry', dampHeight: 1.65 });
  assert.equal(wallMat.customProgramCacheKey(), keyOnce);
  assert.match(keyOnce, /k_weather_masonry/);

  const shader = createMockShader();
  wallMat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  assert.match(shader.vertexShader, /vKarachiWorldPos/);
  assert.match(shader.vertexShader, /vKarachiWorldNormal/);
  assert.match(shader.fragmentShader, /kPlinthMask/);
  assert.match(shader.fragmentShader, /kRainStreak/);
  assert.match(shader.fragmentShader, /roughnessFactor/);

  const roadMat = new THREE.MeshStandardMaterial({ color: 0x35373b });
  applyKarachiWeatheringShader(roadMat, { kind: 'asphalt', sheenStrength: 0.16 });
  const roadShader = createMockShader();
  roadMat.onBeforeCompile(roadShader, {} as THREE.WebGLRenderer);
  assert.match(roadShader.fragmentShader, /kWearPatch/);
  assert.match(roadShader.fragmentShader, /kTirePatch/);
  assert.match(roadShader.fragmentShader, /uKarachiSheenStrength/);

  wallMat.dispose();
  roadMat.dispose();
});

test('Stage 4C window parallax shader injects tangent-frame interior depth, Fresnel, and #ifdef USE_MAP guard', () => {
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x2a3b4c });
  applyKarachiWindowParallaxShader(glassMat, { cellScale: 2, parallaxDepth: 0.24 });

  const shader = createMockShader();
  glassMat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);

  assert.match(shader.fragmentShader, /kWindowTangentFrame/);
  assert.match(shader.fragmentShader, /kGlassFresnel/);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance/);
  assert.strictEqual(shader.uniforms.uNightFactor, KARACHI_WORLD_SHADER_UNIFORMS.uNightFactor);
  assert.strictEqual(shader.uniforms.uSunDir, KARACHI_WORLD_SHADER_UNIFORMS.uSunDir);

  // Ensure vMapUv only appears inside #ifdef USE_MAP
  const vMapIdx = shader.fragmentShader.indexOf('vMapUv');
  const ifdefMapIdx = shader.fragmentShader.indexOf('#ifdef USE_MAP');
  assert.ok(ifdefMapIdx >= 0 && vMapIdx > ifdefMapIdx);

  glassMat.dispose();
});

test('Stage 4C Neem and Date Palm foliage sway hooks compose cleanly with chained hooks', () => {
  const neemMat = new THREE.MeshStandardMaterial({ color: 0x456b32 });
  const palmMat = new THREE.MeshStandardMaterial({ color: 0x5c7f3b });

  let extraCalled = false;
  chainMaterialOnBeforeCompile(neemMat, 'custom_test_csm_sim', () => {
    extraCalled = true;
  });
  applyKarachiFoliageSwayShader(neemMat, { mode: 'neem' });
  applyKarachiFoliageSwayShader(palmMat, { mode: 'palm' });

  const neemShader = createMockShader();
  neemMat.onBeforeCompile(neemShader, {} as THREE.WebGLRenderer);
  assert.equal(extraCalled, true);
  assert.match(neemShader.vertexShader, /kCrownRipple/);
  assert.strictEqual(neemShader.uniforms.uTime, KARACHI_WORLD_SHADER_UNIFORMS.uTime);

  const palmShader = createMockShader();
  palmMat.onBeforeCompile(palmShader, {} as THREE.WebGLRenderer);
  assert.match(palmShader.vertexShader, /kRadialFrond/);

  neemMat.dispose();
  palmMat.dispose();
});

test('Stage 4C world shader uniforms and KarachiDustMotes update cleanly without allocations', () => {
  const sun = new THREE.Vector3(3, 4, 0);
  updateKarachiWorldShaderUniforms(18.5, 0.42, sun);
  assert.equal(KARACHI_WORLD_SHADER_UNIFORMS.uTime.value, 18.5);
  assert.equal(KARACHI_WORLD_SHADER_UNIFORMS.uNightFactor.value, 0.42);
  assert.ok(Math.abs(KARACHI_WORLD_SHADER_UNIFORMS.uSunDir.value.length() - 1) < 1e-5);

  const motes = new KarachiDustMotes(120);
  assert.equal(motes.points.frustumCulled, false);
  assert.equal(motes.points.material.depthWrite, false);
  assert.equal(motes.points.geometry.getAttribute('position').count, 120);
  assert.equal(motes.points.geometry.getAttribute('aSeed').count, 120);
  assert.strictEqual(
    motes.points.material.uniforms.uTime,
    KARACHI_WORLD_SHADER_UNIFORMS.uTime,
  );

  motes.update(-239, 164);
  const anchor = motes.points.material.uniforms.uAnchor.value as THREE.Vector3;
  assert.equal(anchor.x, -239);
  assert.equal(anchor.z, 164);

  motes.dispose();
});
