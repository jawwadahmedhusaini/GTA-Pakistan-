import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { QualityProfile } from '../config/gameSettings';
import { KarachiColorGradeShader } from './KarachiColorGradeShader';
import type { KarachiAtmosphereState } from './karachiSolarMath';

const _sunWorldPos = new THREE.Vector3();
const _sunProjected = new THREE.Vector3();
const _camForward = new THREE.Vector3();

/**
 * Multi-pass HDR post-processing pipeline combining:
 * - RGBA16F HDR render target
 * - Screen-space Ground-Truth Ambient Occlusion (GTAOPass) for architectural grounding
 * - Thresholded HDR UnrealBloomPass
 * - Custom Karachi filmic split-tone color grading + subtle low-sun optical scatter
 * - SMAA anti-aliasing + AgXToneMapping OutputPass
 *
 * Automatically bypasses cleanly on Low quality, when disabled by user, or on Software WebGL
 * unless explicitly forced via `?postfx=1` for verification.
 */
export class PostProcessingPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly isSoftwareGl: boolean;
  private readonly forceVerifyInSoftGl: boolean;

  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly gtaoPass: GTAOPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly colorGradePass: ShaderPass;
  private readonly smaaPass: SMAAPass;
  private readonly outputPass: OutputPass;

  private active = false;
  private gtaoFeatureEnabled = true;
  private bloomFeatureEnabled = true;
  private smaaFeatureEnabled = true;
  private overheadMode = false;
  private lastWidth = 1;
  private lastHeight = 1;
  private lastPixelRatio = 1;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    isSoftwareGl: boolean,
    forceVerifyInSoftGl: boolean = false,
  ) {
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;
    this.forceVerifyInSoftGl = forceVerifyInSoftGl;
    this.lastWidth = Math.max(1, width);
    this.lastHeight = Math.max(1, height);

    this.renderTarget = new THREE.WebGLRenderTarget(
      this.lastWidth,
      this.lastHeight,
      {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: true,
      },
    );
    this.renderTarget.texture.name = 'KarachiHDRSceneTarget';

    this.composer = new EffectComposer(renderer, this.renderTarget);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.gtaoPass = new GTAOPass(
      scene,
      camera,
      this.lastWidth,
      this.lastHeight,
    );
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 0.84;
    this.gtaoPass.updateGtaoMaterial({
      radius: 1.15,
      distanceExponent: 1.6,
      thickness: 1.35,
      distanceFallOff: 0.9,
      scale: 1.0,
      samples: 12,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      rings: 2,
      samples: 10,
    });
    this.composer.addPass(this.gtaoPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.lastWidth, this.lastHeight),
      0.04,
      0.24,
      1.75,
    );
    // Replace Three's hard-step LuminosityHighPassShader (which passes 100% of texel above threshold)
    // with an energy-preserving soft-knee HDR excess extractor so daytime sky/masonry never blooms into haze.
    const hpUniforms = this.bloomPass.highPassUniforms as Record<
      string,
      THREE.IUniform
    >;
    hpUniforms.smoothWidth.value = 0.22;
    this.bloomPass.materialHighPassFilter.fragmentShader = /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec3 defaultColor;
      uniform float defaultOpacity;
      uniform float luminosityThreshold;
      uniform float smoothWidth;
      varying vec2 vUv;
      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        float v = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
        float knee = max(0.15, smoothWidth);
        float rq = clamp(v - luminosityThreshold + knee, 0.0, 2.0 * knee);
        rq = (rq * rq) / (4.0 * knee);
        float excess = max(rq, v - luminosityThreshold);
        float weight = excess / max(v, 0.0001);
        gl_FragColor = vec4(texel.rgb * weight, texel.a);
      }
    `;
    this.bloomPass.materialHighPassFilter.needsUpdate = true;
    this.composer.addPass(this.bloomPass);

    this.colorGradePass = new ShaderPass(KarachiColorGradeShader);
    this.composer.addPass(this.colorGradePass);

    this.smaaPass = new SMAAPass();
    this.composer.addPass(this.smaaPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public isActive(): boolean {
    return this.active;
  }

  public configure(
    profile: QualityProfile,
    userEnabled: boolean,
    isOverheadMode: boolean,
  ): void {
    this.overheadMode = isOverheadMode;
    const allowByHardware = !this.isSoftwareGl || this.forceVerifyInSoftGl;
    const shouldActivate =
      allowByHardware && userEnabled && profile.bloomEnabled;

    this.active = shouldActivate;
    this.gtaoFeatureEnabled = profile.gtaoEnabled;
    this.bloomFeatureEnabled = profile.bloomEnabled;
    this.smaaFeatureEnabled = profile.smaaEnabled;

    this.gtaoPass.enabled =
      shouldActivate && this.gtaoFeatureEnabled && !this.overheadMode;
    this.bloomPass.enabled = shouldActivate && this.bloomFeatureEnabled;
    this.colorGradePass.enabled = shouldActivate;
    this.smaaPass.enabled = shouldActivate && this.smaaFeatureEnabled;
    this.outputPass.enabled = shouldActivate;

    if (shouldActivate) {
      if (profile.maxPixelRatio >= 2 && profile.gtaoEnabled) {
        this.gtaoPass.updateGtaoMaterial({ samples: 16 });
        this.gtaoPass.updatePdMaterial({ samples: 12 });
      } else {
        this.gtaoPass.updateGtaoMaterial({ samples: 10 });
        this.gtaoPass.updatePdMaterial({ samples: 8 });
      }
      this.renderer.toneMapping = THREE.AgXToneMapping;
    } else {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    }
  }

  public setOverheadMode(isOverhead: boolean): void {
    this.overheadMode = isOverhead;
    this.gtaoPass.enabled =
      this.active && this.gtaoFeatureEnabled && !this.overheadMode;
  }

  public updateAtmosphere(
    state: KarachiAtmosphereState,
    camera: THREE.Camera,
    sunDirection: THREE.Vector3,
  ): void {
    this.bloomPass.threshold = state.bloomThreshold;
    this.bloomPass.strength = state.bloomStrength;
    this.bloomPass.radius = 0.26;

    const u = this.colorGradePass.uniforms;
    u.uWarmth.value = state.gradeWarmth;
    u.uContrast.value = state.gradeContrast;
    u.uNightFactor.value = state.nightFactor;
    u.uAspect.value =
      this.lastHeight > 0 ? this.lastWidth / this.lastHeight : 1.777;

    // Subtle localized low-sun horizon scatter only when camera looks closely toward low sun
    let glare = 0;
    if (
      state.nightFactor < 0.65 &&
      state.elevationDeg > 1.0 &&
      state.elevationDeg < 24.0
    ) {
      camera.getWorldDirection(_camForward);
      const sunAlign = _camForward.dot(sunDirection);
      if (sunAlign > 0.62) {
        _sunWorldPos
          .copy(camera.position)
          .addScaledVector(sunDirection, 1000);
        _sunProjected.copy(_sunWorldPos).project(camera);
        (u.uSunScreenUv.value as THREE.Vector2).set(
          _sunProjected.x * 0.5 + 0.5,
          _sunProjected.y * 0.5 + 0.5,
        );
        const lowSunFactor = THREE.MathUtils.clamp(
          (24 - state.elevationDeg) / 16,
          0,
          1,
        );
        glare = Math.pow((sunAlign - 0.62) / 0.38, 2.0) * lowSunFactor * 0.055;
      }
    }
    u.uSunGlare.value = glare;
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.lastWidth = Math.max(1, width);
    this.lastHeight = Math.max(1, height);
    this.lastPixelRatio = pixelRatio;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(this.lastWidth, this.lastHeight);
  }

  public getPixelRatio(): number {
    return this.lastPixelRatio;
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.renderPass.dispose();
    this.gtaoPass.dispose();
    // GTAOPass.dispose() in Three 0.187 omits gtaoMaterial & blendMaterial
    this.gtaoPass.gtaoMaterial.dispose();
    this.gtaoPass.blendMaterial.dispose();
    this.bloomPass.dispose();
    this.colorGradePass.dispose();
    this.smaaPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
    this.renderTarget.dispose();
  }
}
