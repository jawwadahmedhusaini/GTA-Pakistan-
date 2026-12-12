import * as THREE from 'three';
import type { CSM } from 'three/addons/csm/CSM.js';

type CompileCallback = NonNullable<THREE.Material['onBeforeCompile']>;

interface HookEntry {
  tag: string;
  fn: CompileCallback;
}

interface HookUserData {
  _csmWired?: CSM | null;
  _shaderHooks?: HookEntry[];
  _baseCacheKey?: () => string;
}

function rebuildCompiledCallback(material: THREE.Material, data: HookUserData): void {
  const hooks = data._shaderHooks ?? [];
  if (hooks.length === 0) {
    material.onBeforeCompile = () => {};
    if (data._baseCacheKey) {
      material.customProgramCacheKey = data._baseCacheKey;
    } else {
      material.customProgramCacheKey = () => '';
    }
  } else {
    material.onBeforeCompile = function (
      shader: THREE.WebGLProgramParametersWithUniforms,
      renderer: THREE.WebGLRenderer,
    ): void {
      for (const entry of hooks) {
        entry.fn.call(this, shader, renderer);
      }
    };
    material.customProgramCacheKey = () => {
      const base = data._baseCacheKey ? data._baseCacheKey() : '';
      const tags = hooks.map((h) => h.tag).join('|');
      return `${base}::${tags}`;
    };
  }
  material.needsUpdate = true;
}

/**
 * Safely attaches an `onBeforeCompile` shader hook onto a Three.js material without
 * overwriting previously attached hooks (such as CSM cascaded shadows or weathering).
 */
export function chainMaterialOnBeforeCompile(
  material: THREE.Material,
  tag: string,
  fn: CompileCallback,
): void {
  const data = material.userData as HookUserData;
  if (!data._shaderHooks) {
    data._shaderHooks = [];
    if (material.onBeforeCompile && material.onBeforeCompile.toString().length > 32) {
      data._shaderHooks.push({ tag: 'initial', fn: material.onBeforeCompile });
    }
    data._baseCacheKey = material.customProgramCacheKey?.bind(material);
  }

  if (data._shaderHooks.some((entry) => entry.tag === tag)) {
    return;
  }

  data._shaderHooks.push({ tag, fn });
  rebuildCompiledCallback(material, data);
}

/**
 * Safely wires a scene material for Three.js Cascaded Shadow Maps (CSM) while preserving
 * any existing `onBeforeCompile` hooks on that material.
 */
export function setupMaterialForCsm(csm: CSM, material: THREE.Material): void {
  const isLitSurface =
    material instanceof THREE.MeshStandardMaterial ||
    material instanceof THREE.MeshPhysicalMaterial ||
    material instanceof THREE.MeshLambertMaterial ||
    material instanceof THREE.MeshPhongMaterial;
  if (!isLitSurface) return;

  const data = material.userData as HookUserData;
  if (data._csmWired === csm) return;

  if (!data._shaderHooks) {
    data._shaderHooks = [];
    if (material.onBeforeCompile && material.onBeforeCompile.toString().length > 32) {
      data._shaderHooks.push({ tag: 'initial', fn: material.onBeforeCompile });
    }
    data._baseCacheKey = material.customProgramCacheKey?.bind(material);
  }

  data._shaderHooks = data._shaderHooks.filter((entry) => entry.tag !== 'csm');

  csm.setupMaterial(material);
  const csmHook = material.onBeforeCompile;
  data._csmWired = csm;
  data._shaderHooks.push({ tag: 'csm', fn: csmHook });

  rebuildCompiledCallback(material, data);
}

/**
 * Cleanly strips CSM defines/hooks from materials wired to `csm` while keeping custom
 * weathering/parallax shader hooks intact.
 */
export function teardownCsmFromMaterials(csm: CSM): void {
  const materials = Array.from(csm.shaders.keys()) as THREE.Material[];
  csm.remove();
  csm.dispose();

  for (const material of materials) {
    const data = material.userData as HookUserData;
    data._csmWired = null;
    if (data._shaderHooks) {
      data._shaderHooks = data._shaderHooks.filter((entry) => entry.tag !== 'csm');
      rebuildCompiledCallback(material, data);
    }
  }
}
