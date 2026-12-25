import * as THREE from 'three';
import {
  detectMobileOrLowMemoryDevice,
  QUALITY_PROFILES,
  resolveSafeRuntimeProfile,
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
import {
  applyViewpointLookDelta,
  applyViewpointZoomDelta,
  createViewpointCameraState,
  DEFAULT_CAMERA_FOV,
  panViewpointByScreenDelta,
  stepViewpointMovement,
  type ViewpointCameraState,
} from '../player/viewpointCamera';
import { ExplorerRig } from '../player/ExplorerRig';
import { VehiclesModule } from '../vehicles/VehiclesModule';
import { TerrainSystem } from '../world/TerrainSystem';
import { WorldManager } from '../world/WorldManager';
import { StreetscapeRenderer } from '../world/streetscape/StreetscapeRenderer';
import { UrbanPropsRenderer } from '../world/props/UrbanPropsRenderer';
import { AssetManager } from './AssetManager';
import { WorldInteractionController } from '../interaction/WorldInteractionController';
import {
  buildEmpressMarketColliders,
  resolveEmpressMarketFrame,
  sampleEmpressMarketElevation,
  isOnEmpressSpiralStairClimb,
  resolveEmpressMarketElevatedPosition,
  EMPRESS_MARKET_COLLIDER_GROUP,
  type EmpressMarketFrame,
} from '../buildings/heritage/empressMarketColliders';
import {
  buildStPatricksColliders,
  resolveChristTheKingFrame,
  resolveStPatricksCathedralFrame,
  sampleChristTheKingElevation,
  sampleStPatricksCathedralElevation,
  ST_PATRICKS_COLLIDER_GROUP,
  type ChristTheKingFrame,
  type StPatricksCathedralFrame,
} from '../buildings/heritage/stPatricksColliders';
import type { EmpressMarketStallRig } from '../buildings/heritage/EmpressMarketStallsBuilder';
import type {
  EmpressBenchRig,
  EmpressPlaqueRig,
  EmpressTowerStairRig,
} from '../buildings/heritage/EmpressMarketCourtyardBuilder';
import type {
  StPatricksInteriorSeatRig,
  StPatricksOrganLoftStairRig,
  StPatricksPipeOrganRig,
} from '../buildings/heritage/StPatricksInteriorPropsBuilder';
import type { StPatricksSpireStairRig } from '../buildings/heritage/StPatricksBelfryBuilder';
import { CathedralBellsAudioEngine } from '../audio/CathedralBellsAudio';
import type { ActiveViewpointInfo } from '../ui/ViewpointOverlayBar';
import type {
  InteractionFeedbackToast,
  InteractionFocusSnapshot,
} from '../interaction/interactionTypes';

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

  private playState: EnginePlayState = 'loading';
  private settings: GameSettings;
  private activeViewpoint: {
    info: ActiveViewpointInfo;
    camState: ViewpointCameraState;
    returnPos: { x: number; z: number; yaw: number };
  } | null = null;
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private resizeObserver: ResizeObserver | null = null;

  // Survey Verification state
  private surveyModeActive = false;
  private surveyDatasetSynced = false;
  private surveyLayers: SurveyLayerVisibility = { ...DEFAULT_SURVEY_LAYERS };
  private selectedFeature: SelectedSurveyFeature | null = null;

  // Input state
  private readonly keysDown = new Set<string>();
  private readonly activeCanvasPointers = new Map<number, { x: number; y: number }>();
  private primaryPointerId: number | null = null;
  private isDraggingLook = false;
  private activePointerButton = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerTravelPx = 0;
  private lastPinchDistance: number | null = null;
  private virtualMoveForward = 0;
  private virtualMoveStrafe = 0;
  private virtualSprint = false;

  // Telemetry accumulators
  private fpsSamples = 0;
  private fpsElapsed = 0;
  private currentFps = 60;
  private lastFrameMs = 16.7;
  private telemetryTimer = 0;
  private christTheKingFrame: ChristTheKingFrame | null = null;
  private stPatricksCathedralFrame: StPatricksCathedralFrame | null = null;
  private empressMarketFrame: EmpressMarketFrame | null = null;
  private uiModalActive = false;
  private readonly bellsAudio = new CathedralBellsAudioEngine();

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

    this.bindEvents();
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
    return this.isMobile ? 650 : 1150;
  }

  public async reloadGeospatialDataset(): Promise<ProcessedMapDataset | null> {
    await this.mapModule.syncStatusFromServer();
    const dataset = await this.mapModule.syncProcessedFromServer();
    if (this.disposed) return null;
    this.streetscapeRenderer.setDataset(dataset);

    await this.yieldFrame();
    if (this.disposed) return null;
    this.heritageShowcase.setDataset(dataset);
    const EMPRESS_SHUTTER_COLLIDER_GROUP = 'empress_courtyard_shutters';
    this.physicsModule.world.unregisterGroup(EMPRESS_MARKET_COLLIDER_GROUP);
    this.physicsModule.world.unregisterGroup(EMPRESS_SHUTTER_COLLIDER_GROUP);
    this.physicsModule.world.unregisterGroup(ST_PATRICKS_COLLIDER_GROUP);
    this.interactions.unregisterByPrefix('empress_portico_');
    this.interactions.unregisterByPrefix('empress_portal_');
    this.interactions.unregisterByPrefix('empress_cshut_');
    this.interactions.unregisterByPrefix('empress_oshut_');
    this.interactions.unregisterByPrefix('empress_owin_');
    this.interactions.unregisterByPrefix('empress_pwin_');
    this.interactions.unregisterByPrefix('empress_wlight_');
    this.interactions.unregisterByPrefix('empress_wfan_');
    this.interactions.unregisterByPrefix('empress_stall_');
    this.interactions.unregisterByPrefix('empress_tower_');
    this.interactions.unregisterByPrefix('stpat_gate_');
    this.interactions.unregisterByPrefix('stpat_garden_');
    this.interactions.unregisterByPrefix('stpat_plaque_');
    this.interactions.unregisterByPrefix('stpat_grotto_');
    this.interactions.unregisterByPrefix('stpat_ctk_');
    this.interactions.unregisterByPrefix('stpat_portal_');
    this.interactions.unregisterByPrefix('stpat_porch_');
    this.interactions.unregisterByPrefix('stpat_int_');
    this.interactions.unregisterByPrefix('stpat_votive_');
    this.interactions.unregisterByPrefix('stpat_altar_');
    this.interactions.unregisterByPrefix('stpat_bell_');
    this.interactions.unregisterByPrefix('stpat_parish_');
    const empressBuilding = dataset?.buildings.find((b) => b.osmId === 'relation/9463320');
    this.empressMarketFrame = empressBuilding ? resolveEmpressMarketFrame(empressBuilding) : null;
    if (empressBuilding) {
      const empressCols = buildEmpressMarketColliders(empressBuilding);
      this.physicsModule.world.registerMany(empressCols.colliders);
    }
    const stPatricksCompound = dataset?.landUse.find((lu) => lu.osmId === 'way/681523987');
    const stPatricksBuilding = dataset?.buildings.find((b) => b.osmId === 'way/681523986');
    const christTheKingBuilding = dataset?.buildings.find((b) => b.osmId === 'way/681523988');
    this.christTheKingFrame = christTheKingBuilding
      ? resolveChristTheKingFrame(christTheKingBuilding, stPatricksBuilding)
      : null;
    this.stPatricksCathedralFrame = stPatricksBuilding
      ? resolveStPatricksCathedralFrame(stPatricksBuilding, christTheKingBuilding)
      : null;
    if (stPatricksCompound || stPatricksBuilding) {
      const stPatricksCols = buildStPatricksColliders({
        compound: stPatricksCompound,
        cathedral: stPatricksBuilding,
        monument: christTheKingBuilding,
        parishBuildings: dataset?.buildings ?? [],
        roads: dataset?.roads ?? [],
      });
      this.physicsModule.world.registerMany(stPatricksCols.colliders);
    }
    const stPatricksCompoundRig = this.heritageShowcase.getStPatricksCompoundRig();
    if (stPatricksCompoundRig) {
      for (const gate of stPatricksCompoundRig.gates) {
        this.interactions.registerMultiLeafHingeDoor(
          {
            id: gate.id,
            kind: 'gate',
            label: gate.label,
            openPrompt: 'Open Gate',
            closePrompt: 'Close Gate',
            isOpen: gate.defaultOpen,
            radiusMeters: 4.5,
            colliderId: gate.colliderId,
            worldAnchor: gate.worldAnchor,
          },
          gate.leaves,
        );
      }

      for (const bench of stPatricksCompoundRig.benches) {
        this.interactions.registerInteractableObject(bench.group, {
          id: bench.id,
          kind: 'bench',
          label: bench.label,
          openPrompt: 'Sit on Bench',
          isActive: true,
          radiusMeters: 2.9,
          worldAnchor: bench.worldAnchor,
          onInteract: () => {
            this.enterBenchView(bench);
            return {
              handled: true,
              id: bench.id,
              kind: 'bench',
              message: `Seated on ${bench.label}`,
            };
          },
        });
      }

      for (const plaque of stPatricksCompoundRig.plaques) {
        this.interactions.registerInteractableObject(plaque.group, {
          id: plaque.id,
          kind: 'plaque',
          label: plaque.title,
          openPrompt: 'Read Plaque',
          isActive: true,
          radiusMeters: 2.8,
          worldAnchor: plaque.worldAnchor,
          onInteract: () => {
            this.callbacks.onOpenHeritagePlaque?.(plaque);
            return {
              handled: true,
              id: plaque.id,
              kind: 'plaque',
              message: `${plaque.title} — ${plaque.eraBadge}`,
            };
          },
        });
      }

      if (stPatricksCompoundRig.grottoCandleRack) {
        for (const candle of stPatricksCompoundRig.grottoCandleRack.candles) {
          const savedCandle = this.interactions.registerInteractableObject(candle.group, {
            id: candle.id,
            kind: 'switch',
            label: candle.label,
            openPrompt: 'Light Candle',
            closePrompt: 'Extinguish Candle',
            isActive: candle.defaultLit,
            radiusMeters: 2.6,
            worldAnchor: candle.worldAnchor,
            onInteract: (rec) => {
              const next = !rec.isActive;
              candle.setLit(next);
              return {
                handled: true,
                id: rec.id,
                kind: 'switch',
                nextActive: next,
                message: next ? `Lit ${candle.label}` : `Extinguished ${candle.label}`,
              };
            },
          });
          candle.setLit(Boolean(savedCandle.isActive));
        }
      }
    }
    const christTheKingRig = this.heritageShowcase.getChristTheKingRig();
    if (christTheKingRig) {
      const up = christTheKingRig.uplightRig;
      const savedUp = this.interactions.registerInteractableObject(up.switchGroup, {
        id: up.id,
        kind: 'switch',
        label: up.label,
        openPrompt: 'Switch On Uplights',
        closePrompt: 'Switch Off Uplights',
        isActive: up.defaultOn,
        radiusMeters: 3.1,
        worldAnchor: up.worldAnchor,
        onInteract: (rec) => {
          const next = !rec.isActive;
          up.setOn(next);
          return {
            handled: true,
            id: rec.id,
            kind: 'switch',
            nextActive: next,
            message: next
              ? 'Switched on Christ the King uplights'
              : 'Switched off Christ the King uplights',
          };
        },
      });
      up.setOn(Boolean(savedUp.isActive));

      for (const bench of christTheKingRig.benches) {
        this.interactions.registerInteractableObject(bench.group, {
          id: bench.id,
          kind: 'bench',
          label: bench.label,
          openPrompt: 'Sit on Bench',
          isActive: true,
          radiusMeters: 3.0,
          worldAnchor: bench.worldAnchor,
          onInteract: () => {
            this.enterBenchView(bench);
            return {
              handled: true,
              id: bench.id,
              kind: 'bench',
              message: `Seated on ${bench.label}`,
            };
          },
        });
      }

      for (const plaque of christTheKingRig.plaques) {
        this.interactions.registerInteractableObject(plaque.group, {
          id: plaque.id,
          kind: 'plaque',
          label: plaque.title,
          openPrompt: 'Read Plaque',
          isActive: true,
          radiusMeters: 3.0,
          worldAnchor: plaque.worldAnchor,
          onInteract: () => {
            this.callbacks.onOpenHeritagePlaque?.(plaque);
            return {
              handled: true,
              id: plaque.id,
              kind: 'plaque',
              message: `${plaque.title} — ${plaque.eraBadge}`,
            };
          },
        });
      }
    }
    const stPatricksCathedralRig = this.heritageShowcase.getStPatricksCathedralRig();
    if (stPatricksCathedralRig) {
      for (const door of stPatricksCathedralRig.doors) {
        this.interactions.registerMultiLeafHingeDoor(
          {
            id: door.id,
            kind: 'door',
            label: door.label,
            openPrompt: 'Open Door',
            closePrompt: 'Close Door',
            isOpen: door.defaultOpen,
            radiusMeters: 3.4,
            colliderId: door.colliderId,
            worldAnchor: door.worldAnchor,
          },
          door.leaves,
        );
      }

      const sw = stPatricksCathedralRig.porchLampSwitch;
      const savedSw = this.interactions.registerInteractableObject(sw.switchGroup, {
        id: sw.id,
        kind: 'switch',
        label: sw.label,
        openPrompt: 'Switch On Porch Lanterns',
        closePrompt: 'Switch Off Porch Lanterns',
        isActive: sw.defaultOn,
        radiusMeters: 2.8,
        worldAnchor: sw.worldAnchor,
        onInteract: (rec) => {
          const next = !rec.isActive;
          sw.setOn(next);
          return {
            handled: true,
            id: rec.id,
            kind: 'switch',
            nextActive: next,
            message: next
              ? 'Switched on Cathedral porch lanterns'
              : 'Switched off Cathedral porch lanterns',
          };
        },
      });
      sw.setOn(Boolean(savedSw.isActive));

      const interiorRig = stPatricksCathedralRig.interior;
      if (interiorRig) {
        for (const lSwitch of [interiorRig.naveLightSwitch, interiorRig.sanctuaryLightSwitch]) {
          const savedIntSw = this.interactions.registerInteractableObject(lSwitch.switchGroup, {
            id: lSwitch.id,
            kind: 'switch',
            label: lSwitch.label,
            openPrompt: `Switch On ${lSwitch.label}`,
            closePrompt: `Switch Off ${lSwitch.label}`,
            isActive: lSwitch.defaultOn,
            radiusMeters: 3.1,
            worldAnchor: lSwitch.worldAnchor,
            onInteract: (rec) => {
              const next = !rec.isActive;
              lSwitch.setOn(next);
              return {
                handled: true,
                id: rec.id,
                kind: 'switch',
                nextActive: next,
                message: next
                  ? `Switched on ${lSwitch.label}`
                  : `Switched off ${lSwitch.label}`,
              };
            },
          });
          lSwitch.setOn(Boolean(savedIntSw.isActive));
        }

        for (const seat of [...interiorRig.pews, ...interiorRig.kneelers]) {
          this.interactions.registerInteractableObject(seat.group, {
            id: seat.id,
            kind: 'bench',
            label: seat.label,
            openPrompt: seat.openPrompt,
            isActive: true,
            radiusMeters: 2.8,
            worldAnchor: seat.worldAnchor,
            onInteract: () => {
              this.enterBenchView(seat, seat.seatKind, seat.actionLabel);
              return {
                handled: true,
                id: seat.id,
                kind: 'bench',
                message:
                  seat.seatKind === 'kneeler'
                    ? `Kneeling at ${seat.label}`
                    : `Seated in ${seat.label}`,
              };
            },
          });
        }

        for (const candle of interiorRig.votiveCandleRack.candles) {
          const savedCandle = this.interactions.registerInteractableObject(candle.group, {
            id: candle.id,
            kind: 'switch',
            label: candle.label,
            openPrompt: 'Light Candle',
            closePrompt: 'Extinguish Candle',
            isActive: candle.defaultLit,
            radiusMeters: 2.8,
            worldAnchor: candle.worldAnchor,
            onInteract: (rec) => {
              const next = !rec.isActive;
              candle.setLit(next);
              return {
                handled: true,
                id: rec.id,
                kind: 'switch',
                nextActive: next,
                message: next ? `Lit ${candle.label}` : `Extinguished ${candle.label}`,
              };
            },
          });
          candle.setLit(Boolean(savedCandle.isActive));
        }

        for (const candle of interiorRig.altarCandleRack.candles) {
          const savedCandle = this.interactions.registerInteractableObject(candle.group, {
            id: candle.id,
            kind: 'switch',
            label: candle.label,
            openPrompt: 'Light Candle',
            closePrompt: 'Extinguish Candle',
            isActive: candle.defaultLit,
            radiusMeters: 3.4,
            worldAnchor: candle.worldAnchor,
            onInteract: (rec) => {
              const next = !rec.isActive;
              candle.setLit(next);
              return {
                handled: true,
                id: rec.id,
                kind: 'switch',
                nextActive: next,
                message: next ? `Lit ${candle.label}` : `Extinguished ${candle.label}`,
              };
            },
          });
          candle.setLit(Boolean(savedCandle.isActive));
        }

        const stoup = interiorRig.holyWaterStoup;
        this.interactions.registerInteractableObject(stoup.group, {
          id: stoup.id,
          kind: 'plaque',
          label: stoup.label,
          openPrompt: 'Inspect Holy Water Stoup',
          isActive: true,
          radiusMeters: 2.6,
          worldAnchor: stoup.worldAnchor,
          onInteract: () => {
            stoup.triggerBlessing();
            this.callbacks.onOpenHeritagePlaque?.(stoup.plaque);
            return {
              handled: true,
              id: stoup.id,
              kind: 'plaque',
              message: 'Paused at the Narthex Holy Water Stoup',
            };
          },
        });

        const organStair = interiorRig.organLoftStair;
        this.interactions.registerInteractableObject(organStair.stairGroup, {
          id: organStair.id,
          kind: 'stair',
          label: organStair.label,
          openPrompt: 'Ascend to Organ Loft',
          isActive: true,
          radiusMeters: 2.8,
          worldAnchor: organStair.worldAnchor,
          onInteract: () => {
            this.enterOrganLoftView(organStair);
            return {
              handled: true,
              id: organStair.id,
              kind: 'stair',
              message: 'Ascended to the West Organ Loft',
            };
          },
        });
        if (organStair.footTrigger) {
          this.interactions.registerInteractableObject(organStair.footTrigger.group, {
            id: organStair.footTrigger.id,
            kind: 'stair',
            label: organStair.footTrigger.label,
            openPrompt: 'Ascend Organ Loft Stairs',
            isActive: true,
            radiusMeters: 3.0,
            worldAnchor: organStair.footTrigger.worldAnchor,
            onInteract: () => {
              this.enterOrganLoftView(organStair);
              return {
                handled: true,
                id: organStair.footTrigger!.id,
                kind: 'stair',
                message: 'Ascended to the West Organ Loft',
              };
            },
          });
        }

        const pipeOrgan = interiorRig.pipeOrgan;
        this.interactions.registerInteractableObject(pipeOrgan.organGroup, {
          id: pipeOrgan.id,
          kind: 'organ',
          label: pipeOrgan.label,
          openPrompt: 'Play Pipe Organ',
          isActive: true,
          radiusMeters: 3.5,
          worldAnchor: pipeOrgan.worldAnchor,
          onInteract: () => {
            this.callbacks.onOpenOrganConsole?.(pipeOrgan);
            return {
              handled: true,
              id: pipeOrgan.id,
              kind: 'organ',
              message: 'Seated at the 1881 Sanctuary Pipe Organ Console',
            };
          },
        });
      }

      const belfry = stPatricksCathedralRig.belfry;
      if (belfry) {
        for (const bell of [belfry.northBell, belfry.southBell]) {
          this.interactions.registerInteractableObject(bell.ropeGroup, {
            id: bell.ropeId,
            kind: 'bell',
            label: bell.ropeLabel,
            openPrompt: 'Pull Bell Rope',
            isActive: true,
            radiusMeters: 2.8,
            worldAnchor: bell.ropeWorldAnchor,
            onInteract: () => {
              bell.triggerStrike();
              this.bellsAudio.ringBell(bell.id);
              return {
                handled: true,
                id: bell.ropeId,
                kind: 'bell',
                message: `Tolled ${bell.label}`,
              };
            },
          });

          this.interactions.registerInteractableObject(bell.bellGroup, {
            id: `stpat_bell_body_${bell.id}`,
            kind: 'bell',
            label: bell.label,
            openPrompt: 'Ring Bronze Bell',
            isActive: true,
            radiusMeters: 4.5,
            worldAnchor: bell.bellWorldAnchor,
            onInteract: () => {
              bell.triggerStrike();
              this.bellsAudio.ringBell(bell.id);
              return {
                handled: true,
                id: `stpat_bell_body_${bell.id}`,
                kind: 'bell',
                message: `Tolled ${bell.label}`,
              };
            },
          });
        }

        const spireStair = belfry.spireStair;
        this.interactions.registerInteractableObject(spireStair.stairGroup, {
          id: spireStair.id,
          kind: 'stair',
          label: spireStair.label,
          openPrompt: 'Climb to Spire Overlook',
          isActive: true,
          radiusMeters: 2.8,
          worldAnchor: spireStair.worldAnchor,
          onInteract: () => {
            this.enterSpireOverlookView(spireStair);
            return {
              handled: true,
              id: spireStair.id,
              kind: 'stair',
              message: 'Climbed to the 22.7 m South Spire Overlook',
            };
          },
        });
        for (const extraTrigger of [spireStair.footTrigger, spireStair.loftTrigger]) {
          if (!extraTrigger) continue;
          this.interactions.registerInteractableObject(extraTrigger.group, {
            id: extraTrigger.id,
            kind: 'stair',
            label: extraTrigger.label,
            openPrompt: 'Climb to Bell Tower (22.7 m)',
            isActive: true,
            radiusMeters: 3.0,
            worldAnchor: extraTrigger.worldAnchor,
            onInteract: () => {
              this.enterSpireOverlookView(spireStair);
              return {
                handled: true,
                id: extraTrigger.id,
                kind: 'stair',
                message: 'Climbed to the 22.7 m South Spire Overlook',
              };
            },
          });
        }
      }
    }
    const stPatricksParishRig = this.heritageShowcase.getStPatricksParishRig();
    if (stPatricksParishRig) {
      for (const shutter of stPatricksParishRig.shutters) {
        this.interactions.registerMultiLeafHingeDoor(
          {
            id: shutter.id,
            kind: 'shutter',
            label: shutter.label,
            openPrompt: 'Open Verandah Shutters',
            closePrompt: 'Close Verandah Shutters',
            isOpen: shutter.defaultOpen,
            radiusMeters: 3.4,
            worldAnchor: shutter.worldAnchor,
          },
          shutter.leaves.map((leaf) => ({
            pivot: leaf.pivot,
            axis: 'y',
            closedAngleRad: leaf.closedAngleRad,
            openAngleRad: leaf.openAngleRad,
            speedRadPerSec: 3.2,
          })),
        );
      }

      for (const lampSw of stPatricksParishRig.lampSwitches) {
        const savedSw = this.interactions.registerInteractableObject(lampSw.switchGroup, {
          id: lampSw.id,
          kind: 'switch',
          label: lampSw.label,
          openPrompt: `Switch On ${lampSw.label}`,
          closePrompt: `Switch Off ${lampSw.label}`,
          isActive: lampSw.defaultOn,
          radiusMeters: 3.6,
          worldAnchor: lampSw.worldAnchor,
          onInteract: (rec) => {
            const next = !rec.isActive;
            lampSw.setOn(next);
            return {
              handled: true,
              id: rec.id,
              kind: 'switch',
              nextActive: next,
              message: next
                ? `Switched on ${lampSw.label}`
                : `Switched off ${lampSw.label}`,
            };
          },
        });
        lampSw.setOn(Boolean(savedSw.isActive));
      }

      for (const plaque of stPatricksParishRig.plaques) {
        this.interactions.registerInteractableObject(plaque.group, {
          id: plaque.id,
          kind: 'plaque',
          label: plaque.title,
          openPrompt: 'Read Plaque',
          isActive: true,
          radiusMeters: 3.4,
          worldAnchor: plaque.worldAnchor,
          onInteract: () => {
            this.callbacks.onOpenHeritagePlaque?.(plaque);
            return {
              handled: true,
              id: plaque.id,
              kind: 'plaque',
              message: `${plaque.title} — ${plaque.eraBadge}`,
            };
          },
        });
      }
    }
    const empressRig = this.heritageShowcase.getEmpressInteractiveRig();
    if (empressRig) {
      for (const gate of [empressRig.frontGate, empressRig.courtyardGate]) {
        this.interactions.registerMultiLeafHingeDoor(
          {
            id: gate.id,
            kind: 'gate',
            label: gate.label,
            openPrompt: 'Open Gate',
            closePrompt: 'Close Gate',
            isOpen: true,
            radiusMeters: 4.5,
            colliderId: gate.colliderId,
            worldAnchor: gate.worldAnchor,
          },
          gate.leaves.map((leaf) => ({
            pivot: leaf.pivot,
            axis: 'y',
            closedAngleRad: leaf.closedAngleRad,
            openAngleRad: leaf.openAngleRad,
            speedRadPerSec: 2.2,
          })),
        );
      }
      for (const portalDoor of empressRig.wingPortalDoors) {
        this.interactions.registerMultiLeafHingeDoor(
          {
            id: portalDoor.id,
            kind: 'door',
            label: portalDoor.label,
            openPrompt: 'Open Door',
            closePrompt: 'Close Door',
            isOpen: true,
            radiusMeters: 4.2,
            colliderId: portalDoor.colliderId,
            worldAnchor: portalDoor.worldAnchor,
          },
          portalDoor.leaves.map((leaf) => ({
            pivot: leaf.pivot,
            axis: 'y',
            closedAngleRad: leaf.closedAngleRad,
            openAngleRad: leaf.openAngleRad,
            speedRadPerSec: 2.5,
          })),
        );
      }
      for (const shutter of empressRig.courtyardShutters) {
        this.physicsModule.world.register({
          shape: 'obb',
          id: shutter.colliderId,
          group: EMPRESS_SHUTTER_COLLIDER_GROUP,
          kind: 'gate',
          cx: shutter.colliderSpec.cx,
          cz: shutter.colliderSpec.cz,
          halfW: shutter.colliderSpec.halfW,
          halfD: shutter.colliderSpec.halfD,
          yawRadians: shutter.colliderSpec.yawRadians,
          active: !shutter.defaultOpen,
        });
        this.interactions.registerMultiLeafHingeDoor(
          {
            id: shutter.id,
            kind: 'shutter',
            label: shutter.label,
            openPrompt: 'Open Shutter',
            closePrompt: 'Close Shutter',
            isOpen: shutter.defaultOpen,
            radiusMeters: 3.1,
            colliderId: shutter.colliderId,
            worldAnchor: shutter.worldAnchor,
          },
          shutter.leaves.map((leaf) => ({
            pivot: leaf.pivot,
            axis: 'y',
            closedAngleRad: leaf.closedAngleRad,
            openAngleRad: leaf.openAngleRad,
            speedRadPerSec: 2.6,
          })),
        );
      }
      for (const opening of [
        ...empressRig.outerGalleryOpenings,
        ...empressRig.pavilionWindows,
      ]) {
        this.interactions.registerMultiLeafHingeDoor(
          {
            id: opening.id,
            kind: opening.kind,
            label: opening.label,
            openPrompt: opening.kind === 'window' ? 'Open Window' : 'Open Shutter',
            closePrompt: opening.kind === 'window' ? 'Close Window' : 'Close Shutter',
            isOpen: opening.defaultOpen,
            radiusMeters: opening.radiusMeters,
            worldAnchor: opening.worldAnchor,
          },
          opening.leaves.map((leaf) => ({
            pivot: leaf.pivot,
            axis: 'y',
            closedAngleRad: leaf.closedAngleRad,
            openAngleRad: leaf.openAngleRad,
            speedRadPerSec: 2.7,
          })),
        );
      }
      for (const wingElec of empressRig.wingElectricals) {
        const savedLights = this.interactions.registerInteractableObject(
          wingElec.lightsSwitch.switchGroup,
          {
            id: wingElec.lightsSwitch.id,
            kind: 'switch',
            label: wingElec.lightsSwitch.label,
            openPrompt: 'Turn On Lights',
            closePrompt: 'Turn Off Lights',
            isActive: true,
            radiusMeters: 2.8,
            worldAnchor: wingElec.lightsSwitch.worldAnchor,
            onInteract: (rec) => {
              const next = !rec.isActive;
              wingElec.lightsSwitch.setPowerOn(next);
              return {
                handled: true,
                id: rec.id,
                kind: 'switch',
                nextActive: next,
                message: `${wingElec.wingLabel} pendant lamps turned ${next ? 'on' : 'off'}`,
              };
            },
          },
        );
        wingElec.lightsSwitch.setPowerOn(Boolean(savedLights.isActive));

        const savedFans = this.interactions.registerInteractableObject(
          wingElec.fansSwitch.switchGroup,
          {
            id: wingElec.fansSwitch.id,
            kind: 'switch',
            label: wingElec.fansSwitch.label,
            openPrompt: 'Turn On Fans',
            closePrompt: 'Turn Off Fans',
            isActive: true,
            radiusMeters: 2.8,
            worldAnchor: wingElec.fansSwitch.worldAnchor,
            onInteract: (rec) => {
              const next = !rec.isActive;
              wingElec.fansSwitch.setPowerOn(next);
              return {
                handled: true,
                id: rec.id,
                kind: 'switch',
                nextActive: next,
                message: `${wingElec.wingLabel} ceiling fans turned ${next ? 'on' : 'off'}`,
              };
            },
          },
        );
        wingElec.fansSwitch.setPowerOn(Boolean(savedFans.isActive));
      }
      for (const stall of empressRig.stalls) {
        this.interactions.registerInteractableObject(stall.group, {
          id: stall.id,
          kind: 'stall',
          label: `${stall.tradeName} (${stall.stallNumber})`,
          openPrompt: 'Open Ledger',
          isActive: true,
          radiusMeters: 3.1,
          worldAnchor: stall.worldAnchor,
          onInteract: () => {
            this.callbacks.onOpenStallLedger?.(stall);
            const topItems = stall.goods
              .slice(0, 3)
              .map((g) => `${g.name} (PKR ${g.pricePkr})`)
              .join(' · ');
            return {
              handled: true,
              id: stall.id,
              kind: 'stall',
              message: `${stall.tradeName} — ${stall.vendorName}: ${topItems}`,
            };
          },
        });
      }
      const savedSwitch = this.interactions.registerInteractableObject(
        empressRig.lanternSwitch.switchBoxGroup,
        {
          id: empressRig.lanternSwitch.id,
          kind: 'switch',
          label: empressRig.lanternSwitch.label,
          openPrompt: 'Turn On Lantern',
          closePrompt: 'Turn Off Lantern',
          isActive: true,
          radiusMeters: 3.2,
          worldAnchor: empressRig.lanternSwitch.worldAnchor,
          onInteract: (rec) => {
            const next = !rec.isActive;
            empressRig.lanternSwitch.setPowerOn(next);
            return {
              handled: true,
              id: rec.id,
              kind: 'switch',
              nextActive: next,
              message: `Porte-Cochère Lantern turned ${next ? 'on' : 'off'}`,
            };
          },
        },
      );
      empressRig.lanternSwitch.setPowerOn(Boolean(savedSwitch.isActive));

      // Stage 10: Courtyard Benches (sittable overlooking the fountain)
      for (const bench of empressRig.benches) {
        this.interactions.registerInteractableObject(bench.group, {
          id: bench.id,
          kind: 'bench',
          label: bench.label,
          openPrompt: 'Sit on Bench',
          isActive: true,
          radiusMeters: 2.9,
          worldAnchor: bench.worldAnchor,
          onInteract: () => {
            this.enterBenchView(bench);
            return {
              handled: true,
              id: bench.id,
              kind: 'bench',
              message: `Seated on ${bench.label} overlooking the fountain`,
            };
          },
        });
      }

      // Stage 10: Engraved Brass Heritage Plaques
      for (const plaque of empressRig.plaques) {
        this.interactions.registerInteractableObject(plaque.group, {
          id: plaque.id,
          kind: 'plaque',
          label: plaque.title,
          openPrompt: 'Read Plaque',
          isActive: true,
          radiusMeters: 2.8,
          worldAnchor: plaque.worldAnchor,
          onInteract: () => {
            this.callbacks.onOpenHeritagePlaque?.(plaque);
            return {
              handled: true,
              id: plaque.id,
              kind: 'plaque',
              message: `${plaque.title} — ${plaque.eraBadge}`,
            };
          },
        });
      }

      // Stage 10: Courtyard Fountain Cast-Iron Stopcock Valve
      const savedFountainValve = this.interactions.registerInteractableObject(
        empressRig.fountainValve.valveGroup,
        {
          id: empressRig.fountainValve.id,
          kind: 'switch',
          label: empressRig.fountainValve.label,
          openPrompt: 'Open Fountain Valve',
          closePrompt: 'Pause Fountain Jets',
          isActive: true,
          radiusMeters: 2.7,
          worldAnchor: empressRig.fountainValve.worldAnchor,
          onInteract: (rec) => {
            const next = !rec.isActive;
            empressRig.fountainValve.setFlowOn(next);
            return {
              handled: true,
              id: rec.id,
              kind: 'switch',
              nextActive: next,
              message: `Courtyard fountain jets turned ${next ? 'on' : 'off'}`,
            };
          },
        },
      );
      empressRig.fountainValve.setFlowOn(Boolean(savedFountainValve.isActive));

      // Stage 10: Clock Tower Courtyard Spiral Staircase -> Upper Vestibule Gallery Overlook
      const towerStair = empressRig.towerStair;
      this.interactions.registerInteractableObject(towerStair.stairGroup, {
        id: towerStair.id,
        kind: 'stair',
        label: towerStair.label,
        openPrompt: 'Ascend Clock Tower',
        isActive: true,
        radiusMeters: 3.1,
        worldAnchor: towerStair.bottomAnchor,
        onInteract: () => {
          this.enterTowerGalleryView(towerStair);
          return {
            handled: true,
            id: towerStair.id,
            kind: 'stair',
            message: 'Clock Tower Gallery Overlook (8.45 m)',
          };
        },
      });

      if (towerStair.topAnchor) {
        const topTriggerGroup = new THREE.Group();
        topTriggerGroup.position.copy(towerStair.topAnchor);
        towerStair.stairGroup.add(topTriggerGroup);
        this.interactions.registerInteractableObject(topTriggerGroup, {
          id: 'empress_tower_stair_down',
          kind: 'stair',
          label: 'Clock Tower Vestibule Terrace',
          openPrompt: 'Descend to Courtyard',
          isActive: true,
          radiusMeters: 3.0,
          worldAnchor: towerStair.topAnchor,
          onInteract: () => {
            this.exitViewpoint();
            this.explorer.resetPosition(
              towerStair.groundReturnWorldPos.x,
              towerStair.groundReturnWorldPos.z,
              0,
              towerStair.groundReturnWorldPos.y,
            );
            this.cameraController.setMode('thirdPerson');
            this.cameraController.resetThirdPersonBehind(0, 0.28, 6.8);
            return {
              handled: true,
              id: 'empress_tower_stair_down',
              kind: 'stair',
              message: 'Descended to Courtyard Paving',
            };
          },
        });
      }
    }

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
    this.virtualMoveForward = THREE.MathUtils.clamp(forward, -1, 1);
    this.virtualMoveStrafe = THREE.MathUtils.clamp(strafe, -1, 1);
  }

  public setVirtualSprint(active: boolean): void {
    this.virtualSprint = active;
  }

  public applyZoomStep(deltaY: number): void {
    if (this.playState !== 'playing') return;
    if (this.activeViewpoint) {
      applyViewpointZoomDelta(this.activeViewpoint.camState, deltaY);
      return;
    }
    this.cameraController.applyZoomDelta(deltaY);
  }

  private clearAllTransientInputs(): void {
    this.keysDown.clear();
    this.activeCanvasPointers.clear();
    this.primaryPointerId = null;
    this.isDraggingLook = false;
    this.lastPinchDistance = null;
    this.virtualMoveForward = 0;
    this.virtualMoveStrafe = 0;
  }

  public setPlayState(nextState: EnginePlayState): void {
    const prev = this.playState;
    this.playState = nextState;

    if (nextState === 'title') {
      this.clearAllTransientInputs();
      this.virtualSprint = false;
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
      this.clearAllTransientInputs();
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
      this.clearAllTransientInputs();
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
    const dx = bench.lookAtWorldPos.x - bench.seatWorldPos.x;
    const dz = bench.lookAtWorldPos.z - bench.seatWorldPos.z;
    const lookYaw = Math.atan2(-dx, -dz);
    this.activeViewpoint = {
      info: {
        kind: seatKind,
        label: bench.label,
        actionLabel,
      },
      camState: createViewpointCameraState(
        seatKind,
        bench.seatWorldPos,
        bench.lookAtWorldPos,
      ),
      returnPos: {
        x: bench.standReturnWorldPos.x,
        z: bench.standReturnWorldPos.z,
        yaw: lookYaw,
      },
    };
    this.interactions.store.setFocus(null);
    this.callbacks.onViewpointChange?.(this.activeViewpoint.info);
  }

  public enterTowerGalleryView(towerStair: EmpressTowerStairRig): void {
    const dx = towerStair.galleryLookAtWorldPos.x - towerStair.galleryWorldPos.x;
    const dz = towerStair.galleryLookAtWorldPos.z - towerStair.galleryWorldPos.z;
    const lookYaw = Math.atan2(-dx, -dz);
    
    // Place explorer directly on top of the Clock Tower Vestibule Terrace in full thirdPerson walking mode
    const terraceY = towerStair.galleryWorldPos.y - 1.55;
    this.explorer.resetPosition(
      towerStair.galleryWorldPos.x,
      towerStair.galleryWorldPos.z,
      lookYaw,
      terraceY,
    );
    this.cameraController.setMode('thirdPerson');
    this.cameraController.resetThirdPersonBehind(lookYaw, 0.28, 6.8);
    this.activeViewpoint = null;
    this.interactions.store.setFocus(null);
    this.callbacks.onViewpointChange?.(null);
  }

  public enterOrganLoftView(stair: StPatricksOrganLoftStairRig): void {
    const dx = stair.loftLookAtWorldPos.x - stair.loftWorldPos.x;
    const dz = stair.loftLookAtWorldPos.z - stair.loftWorldPos.z;
    const lookYaw = Math.atan2(-dx, -dz);
    this.activeViewpoint = {
      info: {
        kind: 'organ_loft',
        label: 'West Organ Loft · 5.3 m',
        actionLabel: 'Descend to Narthex',
        secondaryAction: {
          keyHint: 'G',
          label: 'Play Pipe Organ',
        },
      },
      camState: createViewpointCameraState(
        'organ_loft',
        stair.loftWorldPos,
        stair.loftLookAtWorldPos,
      ),
      returnPos: {
        x: stair.groundReturnWorldPos.x,
        z: stair.groundReturnWorldPos.z,
        yaw: lookYaw,
      },
    };
    this.interactions.store.setFocus(null);
    this.callbacks.onViewpointChange?.(this.activeViewpoint.info);
  }

  public openActiveCathedralOrgan(): boolean {
    const organ = this.heritageShowcase.getStPatricksCathedralRig()?.interior?.pipeOrgan;
    if (!organ) return false;
    this.callbacks.onOpenOrganConsole?.(organ);
    return true;
  }

  public setOrganVoiceActivity(level: number): void {
    const organ = this.heritageShowcase.getStPatricksCathedralRig()?.interior?.pipeOrgan;
    organ?.setVoiceActivity(level);
  }

  public setUiModalActive(active: boolean): void {
    this.uiModalActive = active;
    if (active) {
      this.clearAllTransientInputs();
    }
  }

  public enterSpireOverlookView(stair: StPatricksSpireStairRig): void {
    const dx = stair.overlookLookAtWorldPos.x - stair.overlookWorldPos.x;
    const dz = stair.overlookLookAtWorldPos.z - stair.overlookWorldPos.z;
    const lookYaw = Math.atan2(-dx, -dz);
    this.activeViewpoint = {
      info: {
        kind: 'spire_overlook',
        label: 'South Spire Overlook · 23.6 m',
        actionLabel: 'Descend to Narthex',
        secondaryAction: {
          keyHint: 'B',
          label: 'Peal Twin Bells',
          subtitle: 'North & South Bronze Bells',
        },
      },
      camState: createViewpointCameraState(
        'spire_overlook',
        stair.overlookWorldPos,
        stair.overlookLookAtWorldPos,
      ),
      returnPos: {
        x: stair.groundReturnWorldPos.x,
        z: stair.groundReturnWorldPos.z,
        yaw: lookYaw,
      },
    };
    this.interactions.store.setFocus(null);
    this.callbacks.onViewpointChange?.(this.activeViewpoint.info);
  }

  public ringCathedralTwinPeal(): boolean {
    const belfry = this.heritageShowcase.getStPatricksCathedralRig()?.belfry;
    if (!belfry) return false;
    this.bellsAudio.ringTwinPeal((bellId) => {
      if (bellId === 'north_bourdon') {
        belfry.northBell.triggerStrike();
      } else {
        belfry.southBell.triggerStrike();
      }
    });
    return true;
  }

  public exitViewpoint(): void {
    if (!this.activeViewpoint) return;
    const ret = this.activeViewpoint.returnPos;
    this.activeViewpoint = null;
    if (Math.abs(this.cameraController.camera.fov - DEFAULT_CAMERA_FOV) > 0.01) {
      this.cameraController.camera.fov = DEFAULT_CAMERA_FOV;
      this.cameraController.camera.updateProjectionMatrix();
    }
    const ctkElev = this.christTheKingFrame
      ? sampleChristTheKingElevation(ret.x, ret.z, this.christTheKingFrame)
      : 0;
    const catElev = this.stPatricksCathedralFrame
      ? sampleStPatricksCathedralElevation(ret.x, ret.z, 0, this.stPatricksCathedralFrame)
      : 0;
    const retElev =
      this.christTheKingFrame || this.stPatricksCathedralFrame
        ? Math.max(ctkElev, catElev)
        : undefined;
    this.explorer.resetPosition(ret.x, ret.z, ret.yaw, retElev);
    if (this.cameraController.getMode() === 'thirdPerson') {
      this.cameraController.resetThirdPersonBehind(ret.yaw);
    }
    this.callbacks.onViewpointChange?.(null);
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
    window.addEventListener('pointercancel', this.handlePointerCancel);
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

  private computeTwoPointerDistance(): number | null {
    if (this.activeCanvasPointers.size < 2) return null;
    const pts = Array.from(this.activeCanvasPointers.values());
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (this.playState !== 'playing') return;
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 2) return;

    this.activeCanvasPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (this.activeCanvasPointers.size === 1) {
      this.primaryPointerId = event.pointerId;
      this.isDraggingLook = true;
      this.activePointerButton = event.button;
      this.pointerDownX = event.clientX;
      this.pointerDownY = event.clientY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.pointerTravelPx = 0;
      this.lastPinchDistance = null;
    } else if (this.activeCanvasPointers.size >= 2) {
      this.lastPinchDistance = this.computeTwoPointerDistance();
      this.pointerTravelPx = 999; // Suppress click-pick after pinch gesture
    }
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (this.playState !== 'playing') return;
    if (!this.activeCanvasPointers.has(event.pointerId)) return;

    this.activeCanvasPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (this.activeCanvasPointers.size >= 2) {
      const nextDist = this.computeTwoPointerDistance();
      if (nextDist !== null && this.lastPinchDistance !== null) {
        const delta = this.lastPinchDistance - nextDist;
        if (this.activeViewpoint) {
          applyViewpointZoomDelta(this.activeViewpoint.camState, delta * 2.2);
        } else {
          this.cameraController.applyZoomDelta(delta * 2.2);
        }
      }
      this.lastPinchDistance = nextDist;
      return;
    }

    if (!this.isDraggingLook || event.pointerId !== this.primaryPointerId) return;
    const dx = event.clientX - this.lastPointerX;
    const dy = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.pointerTravelPx += Math.hypot(dx, dy);

    if (this.activeViewpoint) {
      if (this.activePointerButton === 2 || event.shiftKey) {
        panViewpointByScreenDelta(this.activeViewpoint.camState, dx, dy);
      } else {
        applyViewpointLookDelta(
          this.activeViewpoint.camState,
          dx,
          dy,
          this.settings.cameraSensitivity,
        );
      }
      return;
    }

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
    const hadPointer = this.activeCanvasPointers.delete(event.pointerId);
    if (!hadPointer) return;

    const wasPrimary = event.pointerId === this.primaryPointerId;
    const wasDragging = this.isDraggingLook && wasPrimary;
    const totalTravel = this.pointerTravelPx;
    const button = this.activePointerButton;
    this.lastPinchDistance = null;

    if (this.activeCanvasPointers.size === 1) {
      const [remId, remPos] = Array.from(this.activeCanvasPointers.entries())[0];
      this.primaryPointerId = remId;
      this.lastPointerX = remPos.x;
      this.lastPointerY = remPos.y;
      this.isDraggingLook = true;
    } else if (this.activeCanvasPointers.size === 0) {
      this.primaryPointerId = null;
      this.isDraggingLook = false;
    }

    if (
      wasDragging &&
      button === 0 &&
      totalTravel <= 6 &&
      this.playState === 'playing' &&
      !this.activeViewpoint
    ) {
      if (this.cameraController.getMode() === 'overhead') {
        this.pickSurveyFeatureAtScreenPos(event.clientX, event.clientY);
      } else {
        this.explorer.getPosition(_explorerPos);
        this.interactions.pickAndTriggerAtScreenPos(
          event.clientX,
          event.clientY,
          this.cameraController.camera,
          this.renderer.domElement,
          _explorerPos,
        );
      }
    }
  };

  private handlePointerCancel = (event: PointerEvent): void => {
    this.activeCanvasPointers.delete(event.pointerId);
    this.lastPinchDistance = null;
    if (this.activeCanvasPointers.size === 0) {
      this.primaryPointerId = null;
      this.isDraggingLook = false;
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
    if (this.activeViewpoint) {
      applyViewpointZoomDelta(this.activeViewpoint.camState, event.deltaY);
      return;
    }
    this.cameraController.applyZoomDelta(event.deltaY);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    if (this.uiModalActive) {
      return;
    }

    if (!this.activeViewpoint) {
      if (event.code === 'KeyV' && !event.repeat && this.playState === 'playing') {
        this.toggleCameraView();
        return;
      }

      if (event.code === 'KeyM' && !event.repeat && this.playState === 'playing') {
        this.toggleSurveyMode();
        return;
      }

      if (event.code === 'KeyE' && !event.repeat && this.playState === 'playing') {
        this.interactions.triggerFocused();
        return;
      }
    }

    this.keysDown.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
  };

  private handleWindowBlur = (): void => {
    this.clearAllTransientInputs();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearAllTransientInputs();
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
          const kbForward =
            (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
            (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
          const kbStrafe =
            (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
            (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);

          const forward = THREE.MathUtils.clamp(kbForward + this.virtualMoveForward, -1, 1);
          const strafe = THREE.MathUtils.clamp(kbStrafe + this.virtualMoveStrafe, -1, 1);

          let anchorX = _explorerPos.x;
          let anchorZ = _explorerPos.z;
          let activeViewLookTarget: THREE.Vector3 | null = null;
          if (this.activeViewpoint) {
            this.explorer.getPosition(_explorerPos);
            const sprint =
              this.virtualSprint ||
              this.keysDown.has('ShiftLeft') ||
              this.keysDown.has('ShiftRight');
            const upDown =
              (this.keysDown.has('Space') || this.keysDown.has('KeyR') ? 1 : 0) -
              (this.keysDown.has('KeyC') || this.keysDown.has('KeyF') ? 1 : 0);
            const stepped = stepViewpointMovement(
              this.activeViewpoint.camState,
              { forward, strafe, upDown, sprint },
              dt,
            );
            activeViewLookTarget = stepped.lookTarget;
            anchorX = this.activeViewpoint.camState.camPos.x;
            anchorZ = this.activeViewpoint.camState.camPos.z;
          } else if (this.cameraController.getMode() === 'overhead') {
            this.cameraController.panOverheadByInput(forward, strafe, dt);
            const focus = this.cameraController.getOverheadFocus();
            this.worldManager.updateStreaming(focus.x, focus.z);
            anchorX = focus.x;
            anchorZ = focus.z;
            this.explorer.getPosition(_explorerPos);
          } else {
            const sprint =
              this.virtualSprint ||
              this.keysDown.has('ShiftLeft') ||
              this.keysDown.has('ShiftRight');

            this.explorer.getPosition(_explorerPos);
            const curExplorerY = _explorerPos.y;
            const isEmpressStairClimb =
              this.empressMarketFrame !== null &&
              isOnEmpressSpiralStairClimb(_explorerPos.x, _explorerPos.z, curExplorerY, this.empressMarketFrame);

            const effectiveForward = isEmpressStairClimb ? forward * 0.38 : forward;
            const effectiveStrafe = isEmpressStairClimb ? strafe * 0.38 : strafe;
            const effectiveSprint = isEmpressStairClimb ? false : sprint;

            this.explorer.update(
              dt,
              { forward: effectiveForward, strafe: effectiveStrafe, sprint: effectiveSprint },
              this.cameraController.getYaw(),
              KARACHI_WORLD_CONFIG.playableWidthMeters * 0.5,
              (x, z, radius) => {
                if (this.empressMarketFrame) {
                  const elev = this.explorer.root.position.y;
                  const elevatedPos = resolveEmpressMarketElevatedPosition(x, z, elev, this.empressMarketFrame);
                  if (elevatedPos !== null && elev > 1.05) {
                    return elevatedPos;
                  }
                }
                return this.physicsModule.resolveExplorerPosition(x, z, radius);
              },
              (x, z) => {
                const ctkY = this.christTheKingFrame
                  ? sampleChristTheKingElevation(x, z, this.christTheKingFrame)
                  : 0;
                const catY = this.stPatricksCathedralFrame
                  ? sampleStPatricksCathedralElevation(
                      x,
                      z,
                      curExplorerY,
                      this.stPatricksCathedralFrame,
                    )
                  : 0;
                const empY = this.empressMarketFrame
                  ? sampleEmpressMarketElevation(x, z, curExplorerY, this.empressMarketFrame)
                  : 0;
                return Math.max(ctkY, catY, empY);
              },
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
          if (this.activeViewpoint && activeViewLookTarget) {
            this.interactions.store.setFocus(null);
            this.cameraController.camera.position.copy(
              this.activeViewpoint.camState.camPos,
            );
            this.cameraController.camera.lookAt(activeViewLookTarget);
            if (
              Math.abs(
                this.cameraController.camera.fov - this.activeViewpoint.camState.fov,
              ) > 0.02
            ) {
              this.cameraController.camera.fov = this.activeViewpoint.camState.fov;
              this.cameraController.camera.updateProjectionMatrix();
            }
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
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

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
