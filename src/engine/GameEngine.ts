import * as THREE from 'three';
import { CathedralBellsAudioEngine } from '../audio/CathedralBellsAudio';
import { BuildingsModule } from '../buildings/BuildingsModule';
import type {
  EmpressBenchRig,
  EmpressPlaqueRig,
  EmpressTowerStairRig,
} from '../buildings/heritage/EmpressMarketCourtyardBuilder';
import type { EmpressMarketStallRig } from '../buildings/heritage/EmpressMarketStallsBuilder';
import { HeritageShowcaseRenderer } from '../buildings/heritage/HeritageShowcaseRenderer';
import type { StAndrewsBelfryBellRig } from '../buildings/heritage/StAndrewsPropsBuilder';
import type { StPatricksSpireStairRig } from '../buildings/heritage/StPatricksBelfryBuilder';
import type {
  StPatricksInteriorSeatRig,
  StPatricksOrganLoftStairRig,
  StPatricksPipeOrganRig,
} from '../buildings/heritage/StPatricksInteriorPropsBuilder';
import { LandmarkOriginSystem } from '../buildings/LandmarkOriginSystem';
import { UrbanFabricRenderer } from '../buildings/urban/UrbanFabricRenderer';
import {
  detectMobileOrLowMemoryDevice,
  QUALITY_PROFILES,
  resolveSafeRuntimeProfile,
  type GameSettings,
} from '../config/gameSettings';
import { SADDAR_MAP_CONFIG } from '../config/mapConfig';
import { KARACHI_WORLD_CONFIG } from '../config/worldConfig';
import { EnvironmentSystem } from '../environment/EnvironmentSystem';
import { PostProcessingPipeline } from '../environment/PostProcessingPipeline';
import type {
  InteractionFeedbackToast,
  InteractionFocusSnapshot,
} from '../interaction/interactionTypes';
import { WorldInteractionController } from '../interaction/WorldInteractionController';
import { localWorldToWgs84 } from '../map/coordinates';
import type {
  DataQualityIssue,
  ProcessedMapDataset,
} from '../map/geospatialTypes';
import { MapModule } from '../map/MapModule';
import { MapSurveyRenderer } from '../map/MapSurveyRenderer';
import { findFeatureSelectionByOsmId } from '../map/spatialPicking';
import {
  DEFAULT_SURVEY_LAYERS,
  type SelectedSurveyFeature,
  type SurveyLayerVisibility,
} from '../map/surveyTypes';
import { PhysicsModule } from '../physics/PhysicsModule';
import { CameraController, type CameraMode } from '../player/CameraController';
import { ExplorerRig } from '../player/ExplorerRig';
import { applyViewpointZoomDelta } from '../player/viewpointCamera';
import type { ActiveViewpointInfo } from '../ui/ViewpointOverlayBar';
import { VehiclesModule } from '../vehicles/VehiclesModule';
import { UrbanPropsRenderer } from '../world/props/UrbanPropsRenderer';
import { StreetscapeRenderer } from '../world/streetscape/StreetscapeRenderer';
import { TerrainSystem } from '../world/TerrainSystem';
import { WorldManager } from '../world/WorldManager';
import { AssetManager } from './AssetManager';
import { EngineInputController } from './engineInput';
import {
  createEmptyLandmarkNavigationState,
  getLandmarkClimbMovementScale,
  registerSaddarLandmarksAndInteractions,
  resolveElevatedLandmarkPosition,
  sampleAllLandmarkElevations,
  type LandmarkNavigationState,
} from './landmarkWiring';
import { ViewpointDirector } from './viewpointDirector';

export type EnginePlayState = 'loading' | 'title' | 'playing' | 'paused';

export interface EngineTelemetry {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  loadedChunks: number;
  currentChunkKey: string;
  localX: number;
  localY: number;
  localZ: number;
  speedMetersPerSec: number;
  lat: number;
  lon: number;
  cameraMode: CameraMode;
  isSoftwareGl: boolean;
  registeredAssets: number;
}

export interface EngineLoadingProgress {
  percent: number;
  stageLabel: string;
}

export interface GameEngineCallbacks {
  onLoadingProgress: (progress: EngineLoadingProgress) => void;
  onReady: () => void;
  onTelemetry: (telemetry: EngineTelemetry) => void;
  onPauseRequested: () => void;
  onContextLostChange: (lost: boolean) => void;
  onSurveyModeChange?: (active: boolean) => void;
  onSurveyFeatureSelected?: (selection: SelectedSurveyFeature | null) => void;
  onDatasetUpdated?: (dataset: ProcessedMapDataset | null) => void;
  onInteractionFocusChange?: (focus: InteractionFocusSnapshot | null) => void;
  onInteractionFeedback?: (toast: InteractionFeedbackToast) => void;
  onOpenStallLedger?: (stall: EmpressMarketStallRig) => void;
  onOpenHeritagePlaque?: (plaque: EmpressPlaqueRig) => void;
  onOpenOrganConsole?: (organ: StPatricksPipeOrganRig) => void;
  onViewpointChange?: (viewpoint: ActiveViewpointInfo | null) => void;
}

const _explorerPos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: GameEngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly isMobile: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private lastTickMs = performance.now();
  private elapsedSeconds = 0;

  public readonly assetManager: AssetManager;
  public readonly environment: EnvironmentSystem;
  public readonly postProcessing: PostProcessingPipeline;
  public readonly terrain: TerrainSystem;
  public readonly worldManager: WorldManager;
  public readonly landmarks: LandmarkOriginSystem;
  public readonly explorer: ExplorerRig;
  public readonly cameraController: CameraController;

  // Phase 2+ modular subsystems
  public readonly mapModule: MapModule;
  public readonly surveyRenderer: MapSurveyRenderer;
  public readonly streetscapeRenderer: StreetscapeRenderer;
  public readonly heritageShowcase: HeritageShowcaseRenderer;
  public readonly urbanFabricRenderer: UrbanFabricRenderer;
  public readonly urbanPropsRenderer: UrbanPropsRenderer;
  public readonly buildingsModule: BuildingsModule;
  public readonly vehiclesModule: VehiclesModule;
  public readonly physicsModule: PhysicsModule;
  public readonly interactions: WorldInteractionController;

  private readonly navState: LandmarkNavigationState = createEmptyLandmarkNavigationState();
  private readonly bellsAudio = new CathedralBellsAudioEngine();
  private readonly viewpoints: ViewpointDirector;
  private readonly input: EngineInputController;

  private playState: EnginePlayState = 'loading';
  private settings: GameSettings;
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private uiModalActive = false;

  // Survey Verification state
  private surveyModeActive = false;
  private surveyDatasetSynced = false;
  private surveyLayers: SurveyLayerVisibility = { ...DEFAULT_SURVEY_LAYERS };
  private selectedFeature: SelectedSurveyFeature | null = null;

  // Telemetry accumulators
  private fpsSamples = 0;
  private fpsElapsed = 0;
  private currentFps = 60;
  private lastFrameMs = 16.7;
  private telemetryTimer = 0;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    callbacks: GameEngineCallbacks,
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobile = detectMobileOrLowMemoryDevice();
    const isConstrained = this.isSoftwareGl || this.isMobile;

    this.callbacks.onLoadingProgress({
      percent: 15,
      stageLabel: 'Initializing WebGL rendering pipeline',
    });

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !isConstrained,
      powerPreference: isConstrained ? 'default' : 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !isConstrained;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.setAttribute('data-testid', 'karachi-world-canvas');
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.assetManager = new AssetManager((snapshot) => {
      if (this.playState === 'loading') {
        const scaled = Math.min(95, Math.round(70 + snapshot.ratio * 25));
        this.callbacks.onLoadingProgress({
          percent: scaled,
          stageLabel: `Registering asset pipeline (${snapshot.currentItem})`,
        });
      }
    });

    this.callbacks.onLoadingProgress({
      percent: 35,
      stageLabel: 'Configuring Karachi daylight and atmosphere',
    });

    this.environment = new EnvironmentSystem(
      this.scene,
      this.renderer,
      this.isSoftwareGl,
      this.isMobile,
    );

    const maxGpuAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const initialProfile = resolveSafeRuntimeProfile(
      QUALITY_PROFILES[this.settings.quality],
      this.isMobile,
      this.isSoftwareGl,
    );
    const effectiveAnisotropy = isConstrained
      ? 1
      : Math.min(maxGpuAnisotropy, initialProfile.anisotropyCap);

    this.callbacks.onLoadingProgress({
      percent: 58,
      stageLabel: 'Streaming Saddar metric terrain chunks',
    });

    this.terrain = new TerrainSystem(
      effectiveAnisotropy,
      KARACHI_WORLD_CONFIG.extendedTerrainRadiusMeters,
    );
    this.worldManager = new WorldManager(KARACHI_WORLD_CONFIG, this.terrain);
    this.scene.add(this.worldManager.worldGroup);

    this.landmarks = new LandmarkOriginSystem();
    this.scene.add(this.landmarks.group);

    this.explorer = new ExplorerRig(
      KARACHI_WORLD_CONFIG.defaultSpawn.x,
      KARACHI_WORLD_CONFIG.defaultSpawn.z,
      KARACHI_WORLD_CONFIG.defaultSpawn.yawRadians,
    );
    this.scene.add(this.explorer.root);

    this.cameraController = new CameraController(width / height);
    if (this.isMobile) {
      this.cameraController.camera.far = 4500;
      this.cameraController.camera.updateProjectionMatrix();
    }
    this.environment.attachCamera(this.cameraController.camera);

    const forcePostFxParam =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('postfx') === '1';
    this.postProcessing = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.cameraController.camera,
      width,
      height,
      this.isSoftwareGl,
      forcePostFxParam,
    );

    // Initialize Phase 2 geospatial hydration, 3D survey renderer, and Stage 3A streetscape
    this.mapModule = new MapModule(SADDAR_MAP_CONFIG, KARACHI_WORLD_CONFIG.origin);
    this.streetscapeRenderer = new StreetscapeRenderer(
      effectiveAnisotropy,
      isConstrained,
    );
    this.scene.add(this.streetscapeRenderer.group);

    this.heritageShowcase = new HeritageShowcaseRenderer(
      effectiveAnisotropy,
      isConstrained,
    );
    this.scene.add(this.heritageShowcase.group);

    this.urbanFabricRenderer = new UrbanFabricRenderer(
      effectiveAnisotropy,
      isConstrained,
    );
    this.scene.add(this.urbanFabricRenderer.group);

    this.urbanPropsRenderer = new UrbanPropsRenderer(
      effectiveAnisotropy,
      isConstrained,
    );
    this.scene.add(this.urbanPropsRenderer.group);

    this.surveyRenderer = new MapSurveyRenderer();
    this.surveyRenderer.setLayerVisibility(this.surveyLayers);
    this.scene.add(this.surveyRenderer.group);

    this.buildingsModule = new BuildingsModule();
    this.interactions = new WorldInteractionController({
      onFocusChange: (focus) => this.callbacks.onInteractionFocusChange?.(focus),
      onFeedback: (toast) => this.callbacks.onInteractionFeedback?.(toast),
    });
    this.interactions.attachDynamicColliderHandler((id, active) => {
      this.physicsModule.setColliderActive(id, active);
    });
    this.vehiclesModule = new VehiclesModule();
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-cng-rickshaw', category: 'auto_rickshaw', label: 'Karachi CNG Auto-Rickshaw', driveSide: 'left_hand_traffic' });
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-chingchi', category: 'chingchi', label: 'Saddar 6-Seater Chingchi', driveSide: 'left_hand_traffic' });
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-sedan-cab', category: 'car', label: 'Karachi Sedan / Cab', driveSide: 'left_hand_traffic' });
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-bolan-van', category: 'van', label: 'Suzuki Bolan / Hi-Roof Van', driveSide: 'left_hand_traffic' });
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-cd70-moto', category: 'motorcycle', label: 'Karachi 70cc Motorcycle', driveSide: 'left_hand_traffic' });
    this.physicsModule = new PhysicsModule();

    this.viewpoints = new ViewpointDirector({
      heritageShowcase: this.heritageShowcase,
      explorer: this.explorer,
      cameraController: this.cameraController,
      interactions: this.interactions,
      bellsAudio: this.bellsAudio,
      getNavState: () => this.navState,
      onViewpointChange: (vp) => this.callbacks.onViewpointChange?.(vp),
      onOpenOrganConsole: (organ) => this.callbacks.onOpenOrganConsole?.(organ),
    });

    this.input = new EngineInputController({
      container: this.container,
      canvas: this.renderer.domElement,
      cameraController: this.cameraController,
      explorer: this.explorer,
      interactions: this.interactions,
      isDisposed: () => this.disposed,
      isPlaying: () => this.playState === 'playing',
      isUiModalActive: () => this.uiModalActive,
      getCameraSensitivity: () => this.settings.cameraSensitivity,
      getActiveViewpointCamState: () => this.viewpoints.getActiveCamState(),
      getProcessedDataset: () => this.mapModule.getProcessedDataset(),
      getSurveyLayers: () => this.surveyLayers,
      onResize: (w, h) => {
        this.cameraController.setAspect(w / h);
        this.renderer.setSize(w, h);
        this.postProcessing.setSize(w, h, this.renderer.getPixelRatio());
      },
      onContextLostChange: (lost) => {
        this.contextLost = lost;
        this.callbacks.onContextLostChange(lost);
      },
      onToggleCameraView: () => {
        this.toggleCameraView();
      },
      onToggleSurveyMode: () => {
        this.toggleSurveyMode();
      },
      onSelectSurveyFeature: (picked) => {
        this.selectedFeature = picked;
        this.surveyRenderer.setSelectedFeature(picked);
        this.callbacks.onSurveyFeatureSelected?.(picked);
      },
    });

    this.applySettings(this.settings);
    this.worldManager.updateStreaming(
      KARACHI_WORLD_CONFIG.defaultSpawn.x,
      KARACHI_WORLD_CONFIG.defaultSpawn.z,
      true,
    );
    this.environment.wireSceneMaterials(this.scene);

    this.callbacks.onLoadingProgress({
      percent: 84,
      stageLabel: 'Warming shaders and Empress Market origin',
    });

    if (!isConstrained) {
      this.renderer.compile(this.scene, this.cameraController.camera);
    }

    // Hydrate processed Saddar OpenStreetMap vectors asynchronously
    void this.reloadGeospatialDataset();

    this.input.bind();
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__KARACHI_INSPECT__ = {
        setView: (px: number, py: number, pz: number, tx: number, ty: number, tz: number) =>
          this.setInspectCamera(px, py, pz, tx, ty, tz),
        clearView: () => this.clearInspectCamera(),
        setSolarHour: (hour: number | null) =>
          this.environment.setTimeOfDay('afternoon', hour, true),
      };
    }
    this.startLoop();

    window.setTimeout(() => {
      if (this.disposed) return;
      this.callbacks.onLoadingProgress({
        percent: 100,
        stageLabel: 'Saddar district origin ready',
      });
      this.callbacks.onReady();
    }, 120);
  }

  private yieldFrame(): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }

  private urbanFocusDistance(): number {
    return resolveSafeRuntimeProfile(
      QUALITY_PROFILES[this.settings.quality],
      this.isMobile,
      this.isSoftwareGl,
    ).drawDistanceMeters;
  }

  public async reloadGeospatialDataset(): Promise<ProcessedMapDataset | null> {
    await this.mapModule.syncStatusFromServer();
    const dataset = await this.mapModule.syncProcessedFromServer();
    if (this.disposed) return null;
    this.streetscapeRenderer.setDataset(dataset);

    await this.yieldFrame();
    if (this.disposed) return null;
    this.heritageShowcase.setDataset(dataset);

    registerSaddarLandmarksAndInteractions(dataset, this.navState, {
      physicsModule: this.physicsModule,
      interactions: this.interactions,
      heritageShowcase: this.heritageShowcase,
      explorer: this.explorer,
      cameraController: this.cameraController,
      bellsAudio: this.bellsAudio,
      enterBenchView: (bench, seatKind, actionLabel) =>
        this.enterBenchView(bench, seatKind, actionLabel),
      enterTowerGalleryView: (stair) => this.enterTowerGalleryView(stair),
      enterOrganLoftView: (stair) => this.enterOrganLoftView(stair),
      enterSpireOverlookView: (stair) => this.enterSpireOverlookView(stair),
      enterStAndrewsBelfryView: (belfry) => this.enterStAndrewsBelfryView(belfry),
      exitViewpoint: () => this.exitViewpoint(),
      clearActiveBelfrySource: () => this.viewpoints.clearActiveBelfrySource(),
      clearViewpointOverlay: () => this.callbacks.onViewpointChange?.(null),
      onOpenStallLedger: (stall) => this.callbacks.onOpenStallLedger?.(stall),
      onOpenHeritagePlaque: (plaque) => this.callbacks.onOpenHeritagePlaque?.(plaque),
      onOpenOrganConsole: (organ) => this.callbacks.onOpenOrganConsole?.(organ),
    });

    await this.yieldFrame();
    if (this.disposed) return null;
    const handledIds = this.heritageShowcase.getHandledOsmIds();
    this.urbanFabricRenderer.setDataset(dataset, handledIds.buildingIds);

    await this.yieldFrame();
    if (this.disposed) return null;
    this.urbanPropsRenderer.setDataset(
      dataset,
      handledIds.buildingIds,
      handledIds.landUseIds,
    );
    this.buildingsModule.setUrbanMetadataLookup((osmId) =>
      this.urbanFabricRenderer.getBuildingMetadata(osmId),
    );
    const hasEmpress = this.heritageShowcase.hasEmpressShowcase();
    this.landmarks.setEmpressShowcaseActive(hasEmpress);
    this.landmarks.setSurveyModeActive(this.surveyModeActive);
    if (hasEmpress) {
      this.buildingsModule.registerLandmarkObject('empress-market', this.heritageShowcase.group);
    }
    this.worldManager.setPlayableBounds(dataset?.metadata.playableBoundsLocal ?? null);
    this.explorer.getPosition(_explorerPos);
    this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
    this.urbanFabricRenderer.updateVisibilityFocus(
      _explorerPos.x,
      _explorerPos.z,
      this.cameraController.getMode() === 'overhead',
      this.urbanFocusDistance(),
    );
    if (this.surveyModeActive && dataset) {
      this.surveyRenderer.setDataset(dataset);
      this.surveyDatasetSynced = true;
    } else {
      this.surveyDatasetSynced = false;
      this.surveyRenderer.setDataset(null);
    }
    this.surveyRenderer.setSelectedFeature(null);
    this.terrain.setSurveyGridVisible(this.surveyModeActive || !dataset);
    this.environment.setNightLightingAnchors(
      this.urbanPropsRenderer.getStreetLampAnchors(),
      this.heritageShowcase.getLandmarkLightAnchors(),
    );
    this.environment.wireSceneMaterials(this.scene);
    this.selectedFeature = null;
    this.callbacks.onSurveyFeatureSelected?.(null);
    this.callbacks.onDatasetUpdated?.(dataset);
    return dataset;
  }

  public setVirtualMoveInput(forward: number, strafe: number): void {
    this.input.setVirtualMoveInput(forward, strafe);
  }

  public setVirtualSprint(active: boolean): void {
    this.input.setVirtualSprint(active);
  }

  public applyZoomStep(deltaY: number): void {
    if (this.playState !== 'playing') return;
    const viewpointCam = this.viewpoints.getActiveCamState();
    if (viewpointCam) {
      applyViewpointZoomDelta(viewpointCam, deltaY);
      return;
    }
    this.cameraController.applyZoomDelta(deltaY);
  }

  public setPlayState(nextState: EnginePlayState): void {
    const prev = this.playState;
    this.playState = nextState;

    if (nextState === 'title') {
      this.input.clearAllTransientInputs();
      this.input.resetVirtualSprint();
      this.setSurveyMode(false);
      this.cameraController.setMode('tour');
      this.environment.setSurveyFogOverride(false);
      this.surveyRenderer.setSurveyFocusMode(false);
      this.explorer.resetPosition(
        KARACHI_WORLD_CONFIG.defaultSpawn.x,
        KARACHI_WORLD_CONFIG.defaultSpawn.z,
        KARACHI_WORLD_CONFIG.defaultSpawn.yawRadians,
      );
      this.worldManager.updateStreaming(0, 0, true);
    } else if (nextState === 'playing') {
      this.input.clearAllTransientInputs();
      if (prev === 'title' || prev === 'loading') {
        this.cameraController.resetThirdPersonBehind(
          KARACHI_WORLD_CONFIG.defaultSpawn.yawRadians,
        );
        this.cameraController.setMode('thirdPerson');
        this.environment.setSurveyFogOverride(false);
        this.surveyRenderer.setSurveyFocusMode(false);
      }
      this.lastTickMs = performance.now();
    } else if (nextState === 'paused') {
      this.input.clearAllTransientInputs();
    }

    this.emitTelemetry();
  }

  public applySettings(nextSettings: GameSettings): void {
    this.settings = { ...nextSettings };
    const profile = resolveSafeRuntimeProfile(
      QUALITY_PROFILES[this.settings.quality],
      this.isMobile,
      this.isSoftwareGl,
    );
    const isConstrained = this.isSoftwareGl || this.isMobile;

    const pixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.shadowMap.enabled = profile.shadowsEnabled;
    this.renderer.shadowMap.needsUpdate = true;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const effectiveAniso = isConstrained
      ? 1
      : Math.min(maxAniso, profile.anisotropyCap);
    this.terrain.setAnisotropy(effectiveAniso);
    this.streetscapeRenderer.setAnisotropy(effectiveAniso);
    this.heritageShowcase.setAnisotropy(effectiveAniso);
    this.urbanFabricRenderer.setAnisotropy(effectiveAniso);
    this.urbanPropsRenderer.setAnisotropy(effectiveAniso);

    this.environment.setTimeOfDay(
      this.settings.timeOfDay,
      this.settings.solarHour ?? null,
    );
    this.environment.applyQuality(profile);

    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.postProcessing.configure(
      profile,
      this.settings.postProcessingEnabled && !this.isMobile,
      this.cameraController.getMode() === 'overhead',
    );
    this.postProcessing.setSize(w, h, pixelRatio);

    this.worldManager.setStreamingRadius(profile.chunkLoadRadius);
    this.explorer.getPosition(_explorerPos);
    this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
    this.urbanFabricRenderer.updateVisibilityFocus(
      _explorerPos.x,
      _explorerPos.z,
      this.cameraController.getMode() === 'overhead',
      this.urbanFocusDistance(),
    );
    this.environment.wireSceneMaterials(this.scene);

    this.cameraController.setSensitivity(this.settings.cameraSensitivity);
  }

  public setSurveyMode(active: boolean): void {
    if (this.surveyModeActive === active) return;
    this.surveyModeActive = active;

    if (active) {
      if (!this.surveyDatasetSynced) {
        this.surveyRenderer.setDataset(this.mapModule.getProcessedDataset());
        this.surveyDatasetSynced = true;
      }
      this.explorer.getPosition(_explorerPos);
      this.cameraController.resetOverheadToNorthUp(
        _explorerPos.x,
        _explorerPos.z,
        620,
      );
      this.cameraController.setMode('overhead');
      this.environment.setSurveyFogOverride(true);
      this.surveyRenderer.setSurveyFocusMode(true);
      this.terrain.setSurveyGridVisible(true);
      this.worldManager.setStreamingRadius(this.isMobile ? 5 : 8);
      this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
      this.urbanFabricRenderer.updateVisibilityFocus(
        _explorerPos.x,
        _explorerPos.z,
        true,
        this.urbanFocusDistance(),
      );
    } else {
      const safeRadius = resolveSafeRuntimeProfile(
        QUALITY_PROFILES[this.settings.quality],
        this.isMobile,
        this.isSoftwareGl,
      ).chunkLoadRadius;
      this.cameraController.setMode(
        this.playState === 'title' ? 'tour' : 'thirdPerson',
      );
      this.environment.setSurveyFogOverride(false);
      this.surveyRenderer.setSurveyFocusMode(false);
      this.terrain.setSurveyGridVisible(!this.mapModule.getProcessedDataset());
      this.worldManager.setStreamingRadius(safeRadius);
      this.explorer.getPosition(_explorerPos);
      this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
      this.urbanFabricRenderer.updateVisibilityFocus(
        _explorerPos.x,
        _explorerPos.z,
        false,
        this.urbanFocusDistance(),
      );
      this.clearSelectedFeature();
    }

    this.landmarks.setSurveyModeActive(this.surveyModeActive);
    this.postProcessing.setOverheadMode(
      this.cameraController.getMode() === 'overhead',
    );
    this.callbacks.onSurveyModeChange?.(this.surveyModeActive);
    this.emitTelemetry();
  }

  public toggleSurveyMode(): boolean {
    if (this.playState !== 'playing') return this.surveyModeActive;
    this.setSurveyMode(!this.surveyModeActive);
    return this.surveyModeActive;
  }

  public setSurveyLayers(nextLayers: SurveyLayerVisibility): void {
    this.surveyLayers = { ...nextLayers };
    this.surveyRenderer.setLayerVisibility(this.surveyLayers);
  }

  public resetSurveyOverview(): void {
    if (!this.surveyModeActive) {
      this.setSurveyMode(true);
    }
    this.cameraController.resetOverheadToNorthUp(0, 0, 1450);
    this.worldManager.updateStreaming(0, 0, true);
  }

  public focusSurveyCoordinate(x: number, z: number, altitude: number = 220): void {
    if (!this.surveyModeActive) {
      this.setSurveyMode(true);
    }
    this.cameraController.focusOverheadAt(x, z, altitude);
    this.worldManager.updateStreaming(x, z, true);
  }

  public selectSurveyIssue(issue: DataQualityIssue): void {
    this.focusSurveyCoordinate(issue.localX, issue.localZ, 190);
    const dataset = this.mapModule.getProcessedDataset();
    const selection: SelectedSurveyFeature = dataset
      ? (findFeatureSelectionByOsmId(dataset, issue.osmId, issue) ?? {
          kind: 'issue',
          issue,
        })
      : { kind: 'issue', issue };

    this.selectedFeature = selection;
    this.surveyRenderer.setSelectedFeature(selection);
    this.callbacks.onSurveyFeatureSelected?.(selection);
  }

  public clearSelectedFeature(): void {
    this.selectedFeature = null;
    this.surveyRenderer.setSelectedFeature(null);
    this.callbacks.onSurveyFeatureSelected?.(null);
  }

  public toggleCameraView(): CameraMode {
    if (this.playState !== 'playing') {
      return this.cameraController.getMode();
    }
    const next: CameraMode =
      this.cameraController.getMode() === 'thirdPerson'
        ? 'overhead'
        : 'thirdPerson';
    if (next === 'overhead') {
      this.explorer.getPosition(_explorerPos);
      this.cameraController.resetOverheadToNorthUp(
        _explorerPos.x,
        _explorerPos.z,
        360,
      );
      this.environment.setSurveyFogOverride(true);
      this.surveyRenderer.setSurveyFocusMode(this.surveyModeActive);
      this.terrain.setSurveyGridVisible(
        this.surveyModeActive || !this.mapModule.getProcessedDataset(),
      );
      this.worldManager.setStreamingRadius(this.isMobile ? 5 : 8);
      this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
      this.urbanFabricRenderer.updateVisibilityFocus(
        _explorerPos.x,
        _explorerPos.z,
        true,
        this.urbanFocusDistance(),
      );
    } else {
      const safeRadius = resolveSafeRuntimeProfile(
        QUALITY_PROFILES[this.settings.quality],
        this.isMobile,
        this.isSoftwareGl,
      ).chunkLoadRadius;
      this.environment.setSurveyFogOverride(false);
      this.surveyRenderer.setSurveyFocusMode(false);
      this.terrain.setSurveyGridVisible(!this.mapModule.getProcessedDataset());
      this.worldManager.setStreamingRadius(safeRadius);
      this.explorer.getPosition(_explorerPos);
      this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
      this.urbanFabricRenderer.updateVisibilityFocus(
        _explorerPos.x,
        _explorerPos.z,
        false,
        this.urbanFocusDistance(),
      );
      if (this.surveyModeActive) {
        this.surveyModeActive = false;
        this.landmarks.setSurveyModeActive(false);
        this.clearSelectedFeature();
        this.callbacks.onSurveyModeChange?.(false);
      }
    }
    this.cameraController.setMode(next);
    this.postProcessing.setOverheadMode(next === 'overhead');
    this.emitTelemetry();
    return next;
  }

  public setAerialOverview(
    x: number = 0,
    z: number = 0,
    altitude: number = 1850,
  ): void {
    this.surveyModeActive = false;
    this.landmarks.setSurveyModeActive(false);
    this.cameraController.resetOverheadToNorthUp(x, z, altitude);
    this.cameraController.setMode('overhead');
    this.environment.setSurveyFogOverride(true);
    this.surveyRenderer.setSurveyFocusMode(false);
    this.terrain.setSurveyGridVisible(!this.mapModule.getProcessedDataset());
    this.worldManager.setStreamingRadius(this.isMobile ? 5 : 8);
    this.worldManager.updateStreaming(x, z, true);
    this.urbanFabricRenderer.updateVisibilityFocus(
      x,
      z,
      true,
      this.urbanFocusDistance(),
    );
    this.postProcessing.setOverheadMode(true);
    this.callbacks.onSurveyModeChange?.(false);
    this.emitTelemetry();
  }

  public teleportExplorer(
    x: number,
    z: number,
    yawRadians?: number,
    pitchRadians?: number,
    distanceMeters?: number,
  ): void {
    const yaw = yawRadians ?? this.explorer.getYaw();
    this.explorer.resetPosition(x, z, yaw);
    if (this.cameraController.getMode() === 'thirdPerson') {
      this.cameraController.resetThirdPersonBehind(
        yaw,
        pitchRadians,
        distanceMeters,
      );
      this.explorer.getPosition(_explorerPos);
      this.cameraController.update(0.016, _explorerPos);
    }
    this.worldManager.updateStreaming(x, z, true);
    this.urbanFabricRenderer.updateVisibilityFocus(
      x,
      z,
      this.cameraController.getMode() === 'overhead',
      this.urbanFocusDistance(),
    );
    this.environment.updateShadowAnchor(x, z);
    this.emitTelemetry();
  }

  public enterBenchView(
    bench: EmpressBenchRig | StPatricksInteriorSeatRig,
    seatKind: 'bench' | 'pew' | 'kneeler' = 'bench',
    actionLabel: string = 'Stand Up',
  ): void {
    this.viewpoints.enterBenchView(bench, seatKind, actionLabel);
  }

  public enterTowerGalleryView(towerStair: EmpressTowerStairRig): void {
    this.viewpoints.enterTowerGalleryView(towerStair);
  }

  public enterOrganLoftView(stair: StPatricksOrganLoftStairRig): void {
    this.viewpoints.enterOrganLoftView(stair);
  }

  public openActiveCathedralOrgan(): boolean {
    return this.viewpoints.openActiveCathedralOrgan();
  }

  public setOrganVoiceActivity(level: number): void {
    this.viewpoints.setOrganVoiceActivity(level);
  }

  public setUiModalActive(active: boolean): void {
    this.uiModalActive = active;
    if (active) {
      this.input.clearAllTransientInputs();
    }
  }

  public enterSpireOverlookView(stair: StPatricksSpireStairRig): void {
    this.viewpoints.enterSpireOverlookView(stair);
  }

  public enterStAndrewsBelfryView(belfry: StAndrewsBelfryBellRig): void {
    this.viewpoints.enterStAndrewsBelfryView(belfry);
  }

  public ringCathedralTwinPeal(): boolean {
    return this.viewpoints.ringCathedralTwinPeal();
  }

  public exitViewpoint(): void {
    this.viewpoints.exitViewpoint();
  }

  public resetExplorerToOrigin(): void {
    if (this.surveyModeActive || this.cameraController.getMode() === 'overhead') {
      this.cameraController.resetOverheadToNorthUp(0, 0, 520);
      this.worldManager.updateStreaming(0, 0, true);
      this.urbanFabricRenderer.updateVisibilityFocus(
        0,
        0,
        true,
        this.urbanFocusDistance(),
      );
      this.emitTelemetry();
      return;
    }

    this.explorer.resetPosition(
      KARACHI_WORLD_CONFIG.defaultSpawn.x,
      KARACHI_WORLD_CONFIG.defaultSpawn.z,
      KARACHI_WORLD_CONFIG.defaultSpawn.yawRadians,
    );
    this.cameraController.resetThirdPersonBehind(
      KARACHI_WORLD_CONFIG.defaultSpawn.yawRadians,
    );
    this.worldManager.updateStreaming(
      KARACHI_WORLD_CONFIG.defaultSpawn.x,
      KARACHI_WORLD_CONFIG.defaultSpawn.z,
      true,
    );
    this.urbanFabricRenderer.updateVisibilityFocus(
      KARACHI_WORLD_CONFIG.defaultSpawn.x,
      KARACHI_WORLD_CONFIG.defaultSpawn.z,
      false,
      this.urbanFocusDistance(),
    );
    this.emitTelemetry();
  }

  public captureFramePngDataUrl(): string | null {
    try {
      if (this.postProcessing.isActive()) {
        this.postProcessing.render();
      } else {
        this.renderer.render(this.scene, this.cameraController.camera);
      }
      return this.renderer.domElement.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  public setInspectCamera(
    px: number,
    py: number,
    pz: number,
    tx: number,
    ty: number,
    tz: number,
  ): void {
    this.cameraController.setInspectView(px, py, pz, tx, ty, tz);
    this.worldManager.updateStreaming(tx, tz, true);
    this.urbanFabricRenderer.updateVisibilityFocus(tx, tz, false, this.urbanFocusDistance());
    this.environment.updateShadowAnchor(tx, tz);
    if (this.postProcessing.isActive()) {
      this.postProcessing.render();
    } else {
      this.renderer.render(this.scene, this.cameraController.camera);
    }
  }

  public clearInspectCamera(): void {
    this.cameraController.clearInspectView();
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const nowMs = performance.now();
      const rawDt = Math.max(0, (nowMs - this.lastTickMs) / 1000);
      this.lastTickMs = nowMs;
      const dt = Math.min(rawDt, 0.05);
      if (this.playState !== 'paused') {
        this.elapsedSeconds += dt;
      }
      const elapsed = this.elapsedSeconds;

      if (!this.contextLost) {
        if (this.playState === 'playing') {
          const { forward, strafe, sprint, upDown } = this.input.sampleMovementAxes();

          let anchorX = _explorerPos.x;
          let anchorZ = _explorerPos.z;
          let activeViewLookTarget: THREE.Vector3 | null = null;
          const steppedView = this.viewpoints.stepActiveViewpoint(
            { forward, strafe, upDown, sprint },
            dt,
          );
          if (steppedView) {
            this.explorer.getPosition(_explorerPos);
            activeViewLookTarget = steppedView.lookTarget;
            anchorX = steppedView.anchorX;
            anchorZ = steppedView.anchorZ;
          } else if (this.cameraController.getMode() === 'overhead') {
            this.cameraController.panOverheadByInput(forward, strafe, dt);
            const focus = this.cameraController.getOverheadFocus();
            this.worldManager.updateStreaming(focus.x, focus.z);
            anchorX = focus.x;
            anchorZ = focus.z;
            this.explorer.getPosition(_explorerPos);
          } else {
            this.explorer.getPosition(_explorerPos);
            const curExplorerY = _explorerPos.y;
            const climbScale = getLandmarkClimbMovementScale(
              _explorerPos.x,
              _explorerPos.z,
              curExplorerY,
              this.navState,
            );

            this.explorer.update(
              dt,
              {
                forward: forward * climbScale.scale,
                strafe: strafe * climbScale.scale,
                sprint: climbScale.disableSprint ? false : sprint,
              },
              this.cameraController.getYaw(),
              KARACHI_WORLD_CONFIG.playableWidthMeters * 0.5,
              (x, z, radius) => {
                const elevated = resolveElevatedLandmarkPosition(
                  x,
                  z,
                  this.explorer.root.position.y,
                  this.navState,
                );
                if (elevated !== null) return elevated;
                return this.physicsModule.resolveExplorerPosition(x, z, radius);
              },
              (x, z) => sampleAllLandmarkElevations(x, z, curExplorerY, this.navState),
            );
            this.physicsModule.step(dt);

            this.explorer.getPosition(_explorerPos);
            if (this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z)) {
              this.urbanFabricRenderer.updateVisibilityFocus(
                _explorerPos.x,
                _explorerPos.z,
                false,
                this.urbanFocusDistance(),
              );
              this.environment.wireSceneMaterials(this.worldManager.worldGroup);
            }
            anchorX = _explorerPos.x;
            anchorZ = _explorerPos.z;
          }

          const nightFactor = this.environment.getAtmosphereState().nightFactor;
          this.landmarks.update(elapsed);
          this.heritageShowcase.update(elapsed, nightFactor);
          this.urbanPropsRenderer.update(elapsed, nightFactor);

          if (activeViewLookTarget) {
            this.viewpoints.applyActiveViewpointCamera(activeViewLookTarget);
          } else if (this.cameraController.getMode() !== 'overhead') {
            this.interactions.update(dt, _explorerPos, this.cameraController.camera);
            this.cameraController.update(dt, _explorerPos);
          } else {
            this.interactions.store.setFocus(null);
            this.cameraController.update(dt, _explorerPos);
          }
          this.environment.update(dt, elapsed, anchorX, anchorZ);
        } else {
          this.explorer.getPosition(_explorerPos);
          if (this.playState !== 'paused') {
            const nightFactor = this.environment.getAtmosphereState().nightFactor;
            this.landmarks.update(elapsed);
            this.heritageShowcase.update(elapsed, nightFactor);
            this.urbanPropsRenderer.update(elapsed, nightFactor);
            this.cameraController.update(dt, _explorerPos);
            this.environment.update(dt, elapsed, 0, 0);
          }
        }

        const renderStart = performance.now();
        this.postProcessing.updateAtmosphere(
          this.environment.getAtmosphereState(),
          this.cameraController.camera,
          this.environment.getSunDirection(),
        );
        if (this.postProcessing.isActive()) {
          this.postProcessing.render();
        } else {
          this.renderer.render(this.scene, this.cameraController.camera);
        }
        this.lastFrameMs = performance.now() - renderStart;
      }

      this.fpsSamples += 1;
      this.fpsElapsed += rawDt;
      if (this.fpsElapsed >= 0.5) {
        this.currentFps = Math.round(this.fpsSamples / this.fpsElapsed);
        this.fpsSamples = 0;
        this.fpsElapsed = 0;
      }

      this.telemetryTimer += rawDt;
      if (this.telemetryTimer >= 0.14) {
        this.telemetryTimer = 0;
        this.emitTelemetry();
      }

      if (this.isSoftwareGl) {
        this.scheduleAfterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.scheduleAfterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private scheduleAfterDraw(cb: () => void): void {
    try {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(cb, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
        return;
      }
    } catch {
      // Fallback if fenceSync unavailable
    }
    this.frameId = window.setTimeout(cb, 80);
  }

  private emitTelemetry(): void {
    const isOverhead = this.cameraController.getMode() === 'overhead';
    if (isOverhead) {
      _explorerPos.copy(this.cameraController.getOverheadFocus());
    } else {
      this.explorer.getPosition(_explorerPos);
    }
    const wgs = localWorldToWgs84(
      _explorerPos.x,
      _explorerPos.z,
      KARACHI_WORLD_CONFIG.origin,
    );

    this.callbacks.onTelemetry({
      fps: this.currentFps,
      frameMs: Number(this.lastFrameMs.toFixed(1)),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      loadedChunks: this.worldManager.getLoadedChunkCount(),
      currentChunkKey: this.worldManager.getCurrentChunkKey(
        _explorerPos.x,
        _explorerPos.z,
      ),
      localX: _explorerPos.x,
      localY: isOverhead ? this.cameraController.getOverheadAltitude() : _explorerPos.y,
      localZ: _explorerPos.z,
      speedMetersPerSec: isOverhead ? 0 : this.explorer.getSpeedMetersPerSec(),
      lat: wgs.lat,
      lon: wgs.lon,
      cameraMode: this.cameraController.getMode(),
      isSoftwareGl: this.isSoftwareGl,
      registeredAssets: this.assetManager.getAssetRegister().length,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.input.dispose();

    const canvas = this.renderer.domElement;
    this.streetscapeRenderer.dispose();
    this.heritageShowcase.dispose();
    this.bellsAudio.dispose();
    this.urbanFabricRenderer.dispose();
    this.urbanPropsRenderer.dispose();
    this.surveyRenderer.dispose();
    this.worldManager.dispose();
    this.terrain.dispose();
    this.landmarks.dispose();
    this.explorer.dispose();
    this.environment.dispose();
    this.postProcessing.dispose();
    this.assetManager.dispose();
    this.interactions.dispose();

    this.renderer.dispose();
    if (typeof window !== 'undefined') {
      delete (window as unknown as Record<string, unknown>).__KARACHI_INSPECT__;
    }
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
