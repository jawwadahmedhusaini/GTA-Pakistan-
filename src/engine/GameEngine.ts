import * as THREE from 'three';
import {
  QUALITY_PROFILES,
  type GameSettings,
} from '../config/gameSettings';
import { SADDAR_MAP_CONFIG } from '../config/mapConfig';
import { KARACHI_WORLD_CONFIG } from '../config/worldConfig';
import { localWorldToWgs84 } from '../map/coordinates';
import type {
  DataQualityIssue,
  ProcessedMapDataset,
} from '../map/geospatialTypes';
import { MapModule } from '../map/MapModule';
import { MapSurveyRenderer } from '../map/MapSurveyRenderer';
import {
  findFeatureSelectionByOsmId,
  pickProcessedFeatureAtPoint,
} from '../map/spatialPicking';
import {
  DEFAULT_SURVEY_LAYERS,
  type SelectedSurveyFeature,
  type SurveyLayerVisibility,
} from '../map/surveyTypes';
import { BuildingsModule } from '../buildings/BuildingsModule';
import { HeritageShowcaseRenderer } from '../buildings/heritage/HeritageShowcaseRenderer';
import { UrbanFabricRenderer } from '../buildings/urban/UrbanFabricRenderer';
import { LandmarkOriginSystem } from '../buildings/LandmarkOriginSystem';
import { EnvironmentSystem } from '../environment/EnvironmentSystem';
import { PostProcessingPipeline } from '../environment/PostProcessingPipeline';
import { PhysicsModule } from '../physics/PhysicsModule';
import { CameraController, type CameraMode } from '../player/CameraController';
import { ExplorerRig } from '../player/ExplorerRig';
import { VehiclesModule } from '../vehicles/VehiclesModule';
import { TerrainSystem } from '../world/TerrainSystem';
import { WorldManager } from '../world/WorldManager';
import { StreetscapeRenderer } from '../world/streetscape/StreetscapeRenderer';
import { UrbanPropsRenderer } from '../world/props/UrbanPropsRenderer';
import { AssetManager } from './AssetManager';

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
}

const _explorerPos = new THREE.Vector3();
const _ndcPointer = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _groundHit = new THREE.Vector3();
const _pickRaycaster = new THREE.Raycaster();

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

  private playState: EnginePlayState = 'loading';
  private settings: GameSettings;
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private resizeObserver: ResizeObserver | null = null;

  // Survey Verification state
  private surveyModeActive = false;
  private surveyLayers: SurveyLayerVisibility = { ...DEFAULT_SURVEY_LAYERS };
  private selectedFeature: SelectedSurveyFeature | null = null;

  // Input state
  private readonly keysDown = new Set<string>();
  private isDraggingLook = false;
  private activePointerButton = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerTravelPx = 0;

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

    this.callbacks.onLoadingProgress({
      percent: 15,
      stageLabel: 'Initializing WebGL rendering pipeline',
    });

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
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
    );

    const maxGpuAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const initialProfile = QUALITY_PROFILES[this.settings.quality];
    const effectiveAnisotropy = this.isSoftwareGl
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
      this.isSoftwareGl,
    );
    this.scene.add(this.streetscapeRenderer.group);

    this.heritageShowcase = new HeritageShowcaseRenderer(
      effectiveAnisotropy,
      this.isSoftwareGl,
    );
    this.scene.add(this.heritageShowcase.group);

    this.urbanFabricRenderer = new UrbanFabricRenderer(
      effectiveAnisotropy,
      this.isSoftwareGl,
    );
    this.scene.add(this.urbanFabricRenderer.group);

    this.urbanPropsRenderer = new UrbanPropsRenderer(
      effectiveAnisotropy,
      this.isSoftwareGl,
    );
    this.scene.add(this.urbanPropsRenderer.group);

    this.surveyRenderer = new MapSurveyRenderer();
    this.surveyRenderer.setLayerVisibility(this.surveyLayers);
    this.scene.add(this.surveyRenderer.group);

    this.buildingsModule = new BuildingsModule();
    this.vehiclesModule = new VehiclesModule();
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-cng-rickshaw', category: 'auto_rickshaw', label: 'Karachi CNG Auto-Rickshaw', driveSide: 'left_hand_traffic' });
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-chingchi', category: 'chingchi', label: 'Saddar 6-Seater Chingchi', driveSide: 'left_hand_traffic' });
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-sedan-cab', category: 'car', label: 'Karachi Sedan / Cab', driveSide: 'left_hand_traffic' });
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-bolan-van', category: 'van', label: 'Suzuki Bolan / Hi-Roof Van', driveSide: 'left_hand_traffic' });
    this.vehiclesModule.registerVehicleSpec({ id: 'karachi-cd70-moto', category: 'motorcycle', label: 'Karachi 70cc Motorcycle', driveSide: 'left_hand_traffic' });
    this.physicsModule = new PhysicsModule();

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

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraController.camera);
    }

    // Hydrate processed Saddar OpenStreetMap vectors asynchronously
    void this.reloadGeospatialDataset();

    this.bindEvents();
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

  public async reloadGeospatialDataset(): Promise<ProcessedMapDataset | null> {
    await this.mapModule.syncStatusFromServer();
    const dataset = await this.mapModule.syncProcessedFromServer();
    if (this.disposed) return null;
    this.streetscapeRenderer.setDataset(dataset);
    this.heritageShowcase.setDataset(dataset);
    const handledIds = this.heritageShowcase.getHandledOsmIds();
    this.urbanFabricRenderer.setDataset(dataset, handledIds.buildingIds);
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
    );
    this.surveyRenderer.setDataset(dataset);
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

  public setPlayState(nextState: EnginePlayState): void {
    const prev = this.playState;
    this.playState = nextState;

    if (nextState === 'title') {
      this.keysDown.clear();
      this.isDraggingLook = false;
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
      this.keysDown.clear();
      this.isDraggingLook = false;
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
      this.keysDown.clear();
      this.isDraggingLook = false;
    }

    this.emitTelemetry();
  }

  public applySettings(nextSettings: GameSettings): void {
    this.settings = { ...nextSettings };
    const profile = QUALITY_PROFILES[this.settings.quality];

    const pixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
    this.renderer.setPixelRatio(pixelRatio);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const effectiveAniso = this.isSoftwareGl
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
      this.settings.postProcessingEnabled,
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
    );
    this.environment.wireSceneMaterials(this.scene);

    this.cameraController.setSensitivity(this.settings.cameraSensitivity);
  }

  public setSurveyMode(active: boolean): void {
    if (this.surveyModeActive === active) return;
    this.surveyModeActive = active;

    if (active) {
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
      this.worldManager.setStreamingRadius(8);
      this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
      this.urbanFabricRenderer.updateVisibilityFocus(_explorerPos.x, _explorerPos.z, true);
    } else {
      this.cameraController.setMode(
        this.playState === 'title' ? 'tour' : 'thirdPerson',
      );
      this.environment.setSurveyFogOverride(false);
      this.surveyRenderer.setSurveyFocusMode(false);
      this.terrain.setSurveyGridVisible(!this.mapModule.getProcessedDataset());
      this.worldManager.setStreamingRadius(QUALITY_PROFILES[this.settings.quality].chunkLoadRadius);
      this.explorer.getPosition(_explorerPos);
      this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
      this.urbanFabricRenderer.updateVisibilityFocus(_explorerPos.x, _explorerPos.z, false);
      this.clearSelectedFeature();
    }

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
      this.worldManager.setStreamingRadius(8);
      this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
      this.urbanFabricRenderer.updateVisibilityFocus(_explorerPos.x, _explorerPos.z, true);
    } else {
      this.environment.setSurveyFogOverride(false);
      this.surveyRenderer.setSurveyFocusMode(false);
      this.terrain.setSurveyGridVisible(!this.mapModule.getProcessedDataset());
      this.worldManager.setStreamingRadius(QUALITY_PROFILES[this.settings.quality].chunkLoadRadius);
      this.explorer.getPosition(_explorerPos);
      this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z, true);
      this.urbanFabricRenderer.updateVisibilityFocus(_explorerPos.x, _explorerPos.z, false);
      if (this.surveyModeActive) {
        this.surveyModeActive = false;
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
    this.cameraController.resetOverheadToNorthUp(x, z, altitude);
    this.cameraController.setMode('overhead');
    this.environment.setSurveyFogOverride(true);
    this.surveyRenderer.setSurveyFocusMode(false);
    this.terrain.setSurveyGridVisible(!this.mapModule.getProcessedDataset());
    this.worldManager.setStreamingRadius(8);
    this.worldManager.updateStreaming(x, z, true);
    this.urbanFabricRenderer.updateVisibilityFocus(x, z, true);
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
    );
    this.environment.updateShadowAnchor(x, z);
    this.emitTelemetry();
  }

  public resetExplorerToOrigin(): void {
    if (this.surveyModeActive || this.cameraController.getMode() === 'overhead') {
      this.cameraController.resetOverheadToNorthUp(0, 0, 520);
      this.worldManager.updateStreaming(0, 0, true);
      this.urbanFabricRenderer.updateVisibilityFocus(0, 0, true);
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

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed) return;
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.cameraController.setAspect(w / h);
      this.renderer.setSize(w, h);
      this.postProcessing.setSize(w, h, this.renderer.getPixelRatio());
    });
    this.resizeObserver.observe(this.container);

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });

    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private handleContextMenu = (event: MouseEvent): void => {
    if (this.cameraController.getMode() === 'overhead') {
      event.preventDefault();
    }
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLostChange(true);
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.callbacks.onContextLostChange(false);
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (this.playState !== 'playing') return;
    if (event.button !== 0 && event.button !== 2) return;
    this.isDraggingLook = true;
    this.activePointerButton = event.button;
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.pointerTravelPx = 0;
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.isDraggingLook || this.playState !== 'playing') return;
    const dx = event.clientX - this.lastPointerX;
    const dy = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.pointerTravelPx += Math.hypot(dx, dy);

    if (this.cameraController.getMode() === 'overhead') {
      if (this.activePointerButton === 0) {
        this.cameraController.panOverheadByScreenDelta(dx, dy);
      } else {
        this.cameraController.applyLookDelta(dx, dy);
      }
      return;
    }

    this.cameraController.applyLookDelta(dx, dy);
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const wasDragging = this.isDraggingLook;
    const totalTravel = this.pointerTravelPx;
    const button = this.activePointerButton;
    this.isDraggingLook = false;

    if (
      wasDragging &&
      button === 0 &&
      totalTravel <= 5 &&
      this.playState === 'playing' &&
      this.cameraController.getMode() === 'overhead'
    ) {
      this.pickSurveyFeatureAtScreenPos(event.clientX, event.clientY);
    }
  };

  private pickSurveyFeatureAtScreenPos(clientX: number, clientY: number): void {
    const dataset = this.mapModule.getProcessedDataset();
    if (!dataset) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    _ndcPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndcPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    _pickRaycaster.setFromCamera(_ndcPointer, this.cameraController.camera);
    const hit = _pickRaycaster.ray.intersectPlane(_groundPlane, _groundHit);
    if (!hit) return;

    const picked = pickProcessedFeatureAtPoint(
      dataset,
      hit.x,
      hit.z,
      this.surveyLayers,
      this.cameraController.getOverheadAltitude(),
    );

    this.selectedFeature = picked;
    this.surveyRenderer.setSelectedFeature(picked);
    this.callbacks.onSurveyFeatureSelected?.(picked);
  }

  private handleWheel = (event: WheelEvent): void => {
    if (this.playState !== 'playing') return;
    this.cameraController.applyZoomDelta(event.deltaY);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    if (event.code === 'KeyV' && !event.repeat && this.playState === 'playing') {
      this.toggleCameraView();
      return;
    }

    if (event.code === 'KeyM' && !event.repeat && this.playState === 'playing') {
      this.toggleSurveyMode();
      return;
    }

    this.keysDown.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
  };

  private handleWindowBlur = (): void => {
    this.keysDown.clear();
    this.isDraggingLook = false;
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysDown.clear();
      this.isDraggingLook = false;
    }
  };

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
          const forward =
            (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
            (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
          const strafe =
            (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
            (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);

          let anchorX = _explorerPos.x;
          let anchorZ = _explorerPos.z;
          if (this.cameraController.getMode() === 'overhead') {
            this.cameraController.panOverheadByInput(forward, strafe, dt);
            const focus = this.cameraController.getOverheadFocus();
            this.worldManager.updateStreaming(focus.x, focus.z);
            anchorX = focus.x;
            anchorZ = focus.z;
            this.explorer.getPosition(_explorerPos);
          } else {
            const sprint =
              this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');

            this.explorer.update(
              dt,
              { forward, strafe, sprint },
              this.cameraController.getYaw(),
              KARACHI_WORLD_CONFIG.playableWidthMeters * 0.5,
            );
            this.physicsModule.step(dt);

            this.explorer.getPosition(_explorerPos);
            if (this.worldManager.updateStreaming(_explorerPos.x, _explorerPos.z)) {
              this.urbanFabricRenderer.updateVisibilityFocus(
                _explorerPos.x,
                _explorerPos.z,
                false,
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
          this.cameraController.update(dt, _explorerPos);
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

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('wheel', this.handleWheel);

    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.streetscapeRenderer.dispose();
    this.heritageShowcase.dispose();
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

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
