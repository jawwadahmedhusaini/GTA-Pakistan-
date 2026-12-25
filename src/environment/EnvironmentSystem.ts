import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { Sky } from 'three/addons/objects/Sky.js';
import type { QualityProfile, TimeOfDayPreset } from '../config/gameSettings';
import { KarachiCloudSkyDome } from './KarachiCloudSkyDome';
import { KarachiDustMotes } from './KarachiDustMotes';
import { updateKarachiWorldShaderUniforms } from './karachiMaterialShaders';
import {
  KarachiNightLightingSystem,
  type NightLightAnchor,
} from './KarachiNightLightingSystem';
import { KarachiSkylineRing } from './KarachiSkylineRing';
import type { PropPlacement } from '../world/props/SaddarPropsSolver';
import {
  evaluateKarachiAtmosphereState,
  resolveSolarHour,
  type KarachiAtmosphereState,
} from './karachiSolarMath';
import {
  setupMaterialForCsm,
  teardownCsmFromMaterials,
} from './materialShaderHook';

export class EnvironmentSystem {
  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly isSoftwareGl: boolean;
  private readonly isMobileDevice: boolean;
  private readonly sky: Sky;
  private readonly cloudDome: KarachiCloudSkyDome;
  private readonly skylineRing: KarachiSkylineRing;
  private readonly dustMotes: KarachiDustMotes;
  private readonly nightLighting: KarachiNightLightingSystem;
  private readonly sunDirection = new THREE.Vector3(0.3, 0.7, 0.3).normalize();
  private readonly csmLightDirection = new THREE.Vector3(-0.3, -0.7, -0.3).normalize();

  private readonly fallbackSunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.FogExp2;

  private activeCamera: THREE.Camera | null = null;
  private csm: CSM | null = null;
  private csmCascades: 0 | 2 | 3 = 0;
  private csmMapSize: 512 | 1024 | 2048 = 2048;
  private lastCameraNear = -1;
  private lastCameraAspect = -1;

  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private lastBakedSolarHour = Number.NaN;

  private currentPreset: TimeOfDayPreset = 'afternoon';
  private targetSolarHour: number | null = null;
  private currentSolarHour = 14.0;
  private activeState: KarachiAtmosphereState;
  private baseFogDensity = 0.00072;
  private surveyFogOverride = false;
  private currentProfile: QualityProfile | null = null;
  private lastElapsedSeconds = 0;

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    isSoftwareGl: boolean,
    isMobileDevice: boolean = false,
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;
    this.isMobileDevice = isMobileDevice;

    // Atmospheric Karachi Sky dome (built-in Sky clouds disabled in favor of KarachiCloudSkyDome;
    // sun disc spike disabled so Mie halo illuminates softly without 60,000-nit HalfFloat bloom blowouts)
    this.sky = new Sky();
    this.sky.scale.setScalar(11000);
    this.sky.material.uniforms['cloudCoverage'].value = 0;
    this.sky.material.uniforms['showSunDisc'].value = 0;
    this.scene.add(this.sky);

    // Arabian Sea coastal cloud dome + twilight/night sky gradient + starfield
    this.cloudDome = new KarachiCloudSkyDome(9600);
    this.scene.add(this.cloudDome.mesh);

    // Distant Karachi skyline horizon silhouettes outside playable Saddar core
    this.skylineRing = new KarachiSkylineRing();
    this.scene.add(this.skylineRing.group);

    // Sunlit street-canyon dust motes drifting in the coastal breeze
    this.dustMotes = new KarachiDustMotes(140);
    this.scene.add(this.dustMotes.points);

    // Pooled Saddar night illumination (streetlamps + architectural monument uplights)
    this.nightLighting = new KarachiNightLightingSystem(isSoftwareGl ? 5 : 14);
    this.scene.add(this.nightLighting.group);

    // Horizon-matched atmospheric haze
    this.fog = new THREE.FogExp2(0xd8cfc2, 0.00072);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0xd8cfc2);

    // Hemisphere ambient sky & sandy ground bounce fill
    this.hemiLight = new THREE.HemisphereLight(0x8fbce6, 0x8f795e, 0.54);
    this.hemiLight.position.set(0, 120, 0);
    this.scene.add(this.hemiLight);

    // Fallback directional light used only when CSM is off (Low quality / Software GL / before camera attach)
    this.fallbackSunLight = new THREE.DirectionalLight(0xfff0d6, 3.05);
    this.fallbackSunLight.position.set(90, 140, 60);
    this.fallbackSunLight.castShadow = false;
    this.scene.add(this.fallbackSunLight);
    this.scene.add(this.fallbackSunLight.target);

    this.activeState = evaluateKarachiAtmosphereState('afternoon', null);
    this.currentSolarHour = this.activeState.solarHour;
    this.applyAtmosphereState(this.activeState, true);
  }

  public attachCamera(camera: THREE.Camera): void {
    this.activeCamera = camera;
    if (this.currentProfile) {
      this.reconfigureShadowRig(this.currentProfile);
    }
  }

  public getAtmosphereState(): KarachiAtmosphereState {
    return this.activeState;
  }

  public getSunDirection(): THREE.Vector3 {
    return this.sunDirection;
  }

  public setNightLightingAnchors(
    streetLamps: readonly PropPlacement[],
    landmarkLights: readonly NightLightAnchor[],
  ): void {
    this.nightLighting.setAnchors(streetLamps, landmarkLights);
  }

  public setTimeOfDay(
    preset: TimeOfDayPreset,
    solarHourOverride: number | null = null,
    immediate: boolean = false,
  ): void {
    this.currentPreset = preset;
    this.targetSolarHour = solarHourOverride;
    const resolved = resolveSolarHour(preset, solarHourOverride);
    if (immediate || this.isSoftwareGl) {
      this.currentSolarHour = resolved;
      const state = evaluateKarachiAtmosphereState(preset, resolved);
      this.applyAtmosphereState(state, true);
    }
  }

  public setSurveyFogOverride(active: boolean): void {
    this.surveyFogOverride = active;
    this.fog.density = active ? 0.00012 : this.baseFogDensity;
    this.skylineRing.group.visible = !active;
  }

  public applyQuality(profile: QualityProfile): void {
    this.currentProfile = profile;
    this.baseFogDensity = profile.fogDensity;
    this.fog.density = this.surveyFogOverride ? 0.00012 : this.baseFogDensity;

    this.reconfigureShadowRig(profile);
    this.applyAtmosphereState(this.activeState, false);
  }

  public wireSceneMaterials(root: THREE.Object3D = this.scene): void {
    if (!this.csm) return;
    const csm = this.csm;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      if (Array.isArray(mat)) {
        for (const m of mat) {
          setupMaterialForCsm(csm, m);
        }
      } else if (mat) {
        setupMaterialForCsm(csm, mat);
      }
    });
  }

  public update(
    dt: number,
    elapsedSeconds: number,
    anchorX: number,
    anchorZ: number,
  ): void {
    const targetHour = resolveSolarHour(this.currentPreset, this.targetSolarHour);
    if (Math.abs(this.currentSolarHour - targetHour) > 0.004) {
      this.currentSolarHour = THREE.MathUtils.damp(
        this.currentSolarHour,
        targetHour,
        3.2,
        Math.max(0.001, dt),
      );
      if (Math.abs(this.currentSolarHour - targetHour) <= 0.004) {
        this.currentSolarHour = targetHour;
      }
      const nextState = evaluateKarachiAtmosphereState(
        this.currentPreset,
        this.currentSolarHour,
      );
      this.applyAtmosphereState(
        nextState,
        Math.abs(this.lastBakedSolarHour - this.currentSolarHour) >= 0.38,
      );
    }

    this.lastElapsedSeconds = elapsedSeconds;
    updateKarachiWorldShaderUniforms(
      elapsedSeconds,
      this.activeState.nightFactor,
      this.sunDirection,
    );
    this.dustMotes.update(anchorX, anchorZ);
    this.nightLighting.update(anchorX, anchorZ, this.activeState.nightFactor);

    this.cloudDome.update({
      elapsedSeconds,
      sunDirection: this.sunDirection,
      cloudTintHex: this.activeState.cloudTintHex,
      cloudShadowHex: this.activeState.cloudShadowHex,
      cloudOpacity: this.activeState.cloudOpacity,
      nightFactor: this.activeState.nightFactor,
      anchorX,
      anchorZ,
    });

    if (this.csm && this.activeCamera) {
      if (this.activeCamera instanceof THREE.PerspectiveCamera) {
        if (
          Math.abs(this.activeCamera.near - this.lastCameraNear) > 0.05 ||
          Math.abs(this.activeCamera.aspect - this.lastCameraAspect) > 0.002
        ) {
          this.lastCameraNear = this.activeCamera.near;
          this.lastCameraAspect = this.activeCamera.aspect;
          this.csm.updateFrustums();
        }
      }
      this.csm.update();
    } else {
      this.updateShadowAnchor(anchorX, anchorZ);
    }
  }

  public updateShadowAnchor(anchorX: number, anchorZ: number): void {
    const snap = 4;
    const sx = Math.round(anchorX / snap) * snap;
    const sz = Math.round(anchorZ / snap) * snap;
    this.fallbackSunLight.target.position.set(sx, 0, sz);
    this.fallbackSunLight.position
      .copy(this.sunDirection)
      .multiplyScalar(180)
      .add(this.fallbackSunLight.target.position);
    this.fallbackSunLight.target.updateMatrixWorld();
  }

  private reconfigureShadowRig(profile: QualityProfile): void {
    const wantCsm =
      !this.isSoftwareGl &&
      profile.shadowsEnabled &&
      profile.shadowCascades > 0 &&
      this.activeCamera !== null;

    if (!wantCsm) {
      if (this.csm) {
        teardownCsmFromMaterials(this.csm);
        this.csm = null;
        this.csmCascades = 0;
      }
      this.renderer.shadowMap.enabled = false;
      if (!this.fallbackSunLight.parent) {
        this.scene.add(this.fallbackSunLight);
        this.scene.add(this.fallbackSunLight.target);
      }
      return;
    }

    if (
      this.csm &&
      this.csmCascades === profile.shadowCascades &&
      this.csmMapSize === profile.shadowMapSize
    ) {
      return;
    }

    if (this.csm) {
      teardownCsmFromMaterials(this.csm);
      this.csm = null;
    }

    if (this.fallbackSunLight.parent) {
      this.scene.remove(this.fallbackSunLight);
      this.scene.remove(this.fallbackSunLight.target);
    }

    this.renderer.shadowMap.enabled = true;
    const camera = this.activeCamera!;
    this.csm = new CSM({
      camera,
      parent: this.scene,
      cascades: profile.shadowCascades,
      maxFar: 340,
      mode: 'practical',
      shadowMapSize: profile.shadowMapSize,
      shadowBias: -0.00028,
      lightNear: 1,
      lightFar: 900,
      lightMargin: 150,
      lightDirection: this.csmLightDirection.clone(),
      lightIntensity: this.activeState.sunIntensity,
    });
    this.csm.fade = true;
    this.csmCascades = profile.shadowCascades;
    this.csmMapSize = profile.shadowMapSize;

    for (const light of this.csm.lights) {
      light.shadow.normalBias = 0.025;
      light.color.setHex(this.activeState.sunColorHex);
      light.intensity = this.activeState.sunIntensity;
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      this.lastCameraNear = camera.near;
      this.lastCameraAspect = camera.aspect;
    }
    this.csm.updateFrustums();
    this.wireSceneMaterials(this.scene);
  }

  private applySkyUniformsForState(
    targetUniforms: Record<string, THREE.IUniform>,
    state: KarachiAtmosphereState,
  ): void {
    targetUniforms['turbidity'].value = state.turbidity;
    targetUniforms['rayleigh'].value = state.rayleigh;
    targetUniforms['mieCoefficient'].value = state.mieCoefficient;
    targetUniforms['mieDirectionalG'].value = state.mieDirectionalG;
    targetUniforms['cloudCoverage'].value = 0;

    // Keep Preetham sun elevation slightly above horizon during twilight so it never snaps to black
    if (state.nightFactor > 0.92) {
      targetUniforms['sunPosition'].value.set(
        this.sunDirection.x,
        0.015,
        this.sunDirection.z,
      ).normalize();
    } else {
      const clampedY = Math.max(0.025, this.sunDirection.y);
      targetUniforms['sunPosition'].value
        .set(this.sunDirection.x, clampedY, this.sunDirection.z)
        .normalize();
    }
  }

  private applyAtmosphereState(
    state: KarachiAtmosphereState,
    rebuildIbl: boolean,
  ): void {
    this.activeState = state;

    const phi = THREE.MathUtils.degToRad(90 - state.elevationDeg);
    const theta = THREE.MathUtils.degToRad(state.azimuthDeg);
    this.sunDirection.setFromSphericalCoords(1, phi, theta).normalize();
    this.csmLightDirection.copy(this.sunDirection).negate();

    this.sky.visible = state.nightFactor < 0.95;
    this.applySkyUniformsForState(this.sky.material.uniforms, state);

    if (this.csm) {
      this.csm.lightDirection.copy(this.csmLightDirection);
      this.csm.lightIntensity = state.sunIntensity;
      for (const light of this.csm.lights) {
        light.color.setHex(state.sunColorHex);
        light.intensity = state.sunIntensity;
      }
    }
    this.fallbackSunLight.color.setHex(state.sunColorHex);
    this.fallbackSunLight.intensity = state.sunIntensity;

    this.hemiLight.color.setHex(state.hemiSkyHex);
    this.hemiLight.groundColor.setHex(state.hemiGroundHex);
    this.hemiLight.intensity = state.hemiIntensity;

    this.fog.color.setHex(state.fogColorHex);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(state.fogColorHex);
    }
    this.skylineRing.setNightFactor(state.nightFactor);
    updateKarachiWorldShaderUniforms(
      this.lastElapsedSeconds,
      state.nightFactor,
      this.sunDirection,
    );

    this.renderer.toneMappingExposure = state.exposure;
    this.scene.environmentIntensity = state.environmentIntensity;

    if (rebuildIbl || Number.isNaN(this.lastBakedSolarHour)) {
      this.rebuildSkyEnvironment(state);
    }
  }

  private rebuildSkyEnvironment(state: KarachiAtmosphereState): void {
    this.lastBakedSolarHour = state.solarHour;
    if (this.isMobileDevice) {
      return;
    }

    const envScene = new THREE.Scene();
    const envSky = new Sky();
    envSky.scale.setScalar(120);
    this.applySkyUniformsForState(envSky.material.uniforms, state);
    envSky.material.uniforms['showSunDisc'].value = 0;
    envScene.add(envSky);

    const groundGeo = new THREE.SphereGeometry(
      85,
      16,
      12,
      0,
      Math.PI * 2,
      Math.PI * 0.5,
      Math.PI * 0.5,
    );
    const groundMat = new THREE.MeshBasicMaterial({
      color: state.hemiGroundHex,
      side: THREE.BackSide,
    });
    envScene.add(new THREE.Mesh(groundGeo, groundMat));

    const upperGeo = new THREE.SphereGeometry(
      90,
      16,
      12,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5,
    );
    const upperMat = new THREE.MeshBasicMaterial({
      color: state.hemiSkyHex,
      transparent: true,
      opacity: state.nightFactor > 0.55 ? 0.65 : 0.14,
      side: THREE.BackSide,
    });
    envScene.add(new THREE.Mesh(upperGeo, upperMat));

    let pmrem: THREE.PMREMGenerator | null = null;
    try {
      pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      const nextTarget = pmrem.fromScene(envScene, 0.035);

      this.scene.environment = nextTarget.texture;
      this.envRenderTarget?.dispose();
      this.envRenderTarget = nextTarget;
    } catch {
      // Skip IBL PMREM if driver lacks HalfFloat render target support
    } finally {
      pmrem?.dispose();
      envSky.geometry.dispose();
      if (envSky.material instanceof THREE.Material) {
        envSky.material.dispose();
      }
      groundGeo.dispose();
      groundMat.dispose();
      upperGeo.dispose();
      upperMat.dispose();
    }
  }

  public dispose(): void {
    if (this.csm) {
      teardownCsmFromMaterials(this.csm);
      this.csm = null;
    }
    this.sky.geometry.dispose();
    if (this.sky.material instanceof THREE.Material) {
      this.sky.material.dispose();
    }
    this.cloudDome.dispose();
    this.skylineRing.dispose();
    this.dustMotes.dispose();
    this.nightLighting.dispose();
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
  }
}
