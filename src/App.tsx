import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadGameSettings,
  saveGameSettings,
  type GameSettings,
  type TimeOfDayPreset,
} from './config/gameSettings';
import { KARACHI_WORLD_CONFIG } from './config/worldConfig';
import {
  GameEngine,
  type EngineLoadingProgress,
  type EnginePlayState,
  type EngineTelemetry,
} from './engine/GameEngine';
import type { ProcessedMapDataset } from './map/geospatialTypes';
import {
  DEFAULT_SURVEY_LAYERS,
  type SelectedSurveyFeature,
  type SurveyLayerVisibility,
} from './map/surveyTypes';
import { AtmospherePhotoStrip } from './ui/AtmospherePhotoStrip';
import { GameHud } from './ui/GameHud';
import { LoadingScreen } from './ui/LoadingScreen';
import { MainMenu } from './ui/MainMenu';
import { MobileTouchControls } from './ui/MobileTouchControls';
import { PauseMenu } from './ui/PauseMenu';
import { SettingsModal } from './ui/SettingsModal';
import { SurveyInspectorOverlay } from './ui/SurveyInspectorOverlay';
import { InteractionPromptHud } from './ui/InteractionPromptHud';
import { ShopLedgerModal } from './ui/ShopLedgerModal';
import { HeritagePlaqueModal } from './ui/HeritagePlaqueModal';
import { OrganConsoleModal } from './ui/OrganConsoleModal';
import {
  ViewpointOverlayBar,
  type ActiveViewpointInfo,
} from './ui/ViewpointOverlayBar';
import { PipeOrganAudioEngine } from './audio/PipeOrganAudio';
import type { EmpressMarketStallRig } from './buildings/heritage/EmpressMarketStallsBuilder';
import type { EmpressPlaqueRig } from './buildings/heritage/EmpressMarketCourtyardBuilder';
import type { StPatricksPipeOrganRig } from './buildings/heritage/StPatricksInteriorPropsBuilder';
import {
  MarketShopStore,
  type MarketShopState,
} from './interaction/marketShopStore';
import type {
  InteractionFeedbackToast,
  InteractionFocusSnapshot,
} from './interaction/interactionTypes';
import { shouldShowMobileTouchControls } from './player/touchControlsMath';

const INITIAL_TELEMETRY: EngineTelemetry = {
  fps: 60,
  frameMs: 16.7,
  drawCalls: 0,
  triangles: 0,
  loadedChunks: 0,
  currentChunkKey: '0:0',
  localX: KARACHI_WORLD_CONFIG.defaultSpawn.x,
  localY: KARACHI_WORLD_CONFIG.defaultSpawn.y,
  localZ: KARACHI_WORLD_CONFIG.defaultSpawn.z,
  speedMetersPerSec: 0,
  lat: KARACHI_WORLD_CONFIG.origin.lat,
  lon: KARACHI_WORLD_CONFIG.origin.lon,
  cameraMode: 'tour',
  isSoftwareGl: false,
  registeredAssets: 3,
};

function resolveInitialSettings(): GameSettings {
  const base = loadGameSettings();
  if (typeof window === 'undefined') return base;
  const params = new URLSearchParams(window.location.search);
  const tod = params.get('tod') as TimeOfDayPreset | null;
  const hourStr = params.get('hour');
  const postfxParam = params.get('postfx');
  const next = { ...base };
  if (
    tod === 'morning' ||
    tod === 'afternoon' ||
    tod === 'goldenHour' ||
    tod === 'dusk' ||
    tod === 'night'
  ) {
    next.timeOfDay = tod;
    next.solarHour = null;
  }
  if (hourStr !== null) {
    const h = Number(hourStr);
    if (Number.isFinite(h)) {
      next.solarHour = Math.min(23.5, Math.max(6.0, h));
    }
  }
  if (postfxParam === '0') {
    next.postProcessingEnabled = false;
  } else if (postfxParam === '1') {
    next.postProcessingEnabled = true;
  }
  return next;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => resolveInitialSettings());
  const [playState, setPlayState] = useState<EnginePlayState>('loading');
  const [loadingProgress, setLoadingProgress] = useState<EngineLoadingProgress>({
    percent: 0,
    stageLabel: 'Preparing Karachi Open World engine',
  });
  const [telemetry, setTelemetry] = useState<EngineTelemetry>(INITIAL_TELEMETRY);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [atmosphereOpen, setAtmosphereOpen] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('atmo') === '1'
      : false,
  );
  const [contextLost, setContextLost] = useState(false);

  // Stage 2C Survey Inspector state
  const [surveyModeActive, setSurveyModeActive] = useState(false);
  const [surveyLayers, setSurveyLayers] = useState<SurveyLayerVisibility>({
    ...DEFAULT_SURVEY_LAYERS,
  });
  const [processedDataset, setProcessedDataset] =
    useState<ProcessedMapDataset | null>(null);
  const [selectedFeature, setSelectedFeature] =
    useState<SelectedSurveyFeature | null>(null);
  const [touchControlsEnabled, setTouchControlsEnabled] = useState<boolean>(() =>
    shouldShowMobileTouchControls(),
  );
  const [interactionFocus, setInteractionFocus] =
    useState<InteractionFocusSnapshot | null>(null);
  const [interactionFeedback, setInteractionFeedback] =
    useState<InteractionFeedbackToast | null>(null);
  const shopStoreRef = useRef<MarketShopStore | null>(null);
  if (!shopStoreRef.current) {
    shopStoreRef.current = new MarketShopStore();
  }
  const [shopState, setShopState] = useState<MarketShopState>(() =>
    shopStoreRef.current!.getState(),
  );
  const [activeStall, setActiveStall] = useState<EmpressMarketStallRig | null>(null);
  const [activePlaque, setActivePlaque] = useState<EmpressPlaqueRig | null>(null);
  const [activeOrgan, setActiveOrgan] = useState<StPatricksPipeOrganRig | null>(null);
  const [activeViewpoint, setActiveViewpoint] = useState<ActiveViewpointInfo | null>(null);
  const organAudioRef = useRef<PipeOrganAudioEngine | null>(null);
  if (!organAudioRef.current) {
    organAudioRef.current = new PipeOrganAudioEngine();
  }

  useEffect(() => {
    const store = shopStoreRef.current;
    if (!store) return;
    return store.subscribe((next) => setShopState(next));
  }, []);

  useEffect(() => {
    const audio = organAudioRef.current;
    if (!audio) return;
    const unsub = audio.subscribe((snap) => {
      engineRef.current?.setOrganVoiceActivity(snap.voiceActivity);
    });
    return () => {
      unsub();
      audio.dispose();
    };
  }, []);

  useEffect(() => {
    const syncTouch = () => setTouchControlsEnabled(shouldShowMobileTouchControls());
    window.addEventListener('resize', syncTouch);
    return () => window.removeEventListener('resize', syncTouch);
  }, []);

  const playStateRef = useRef(playState);
  playStateRef.current = playState;
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;
  const activeStallRef = useRef(activeStall);
  activeStallRef.current = activeStall;
  const activePlaqueRef = useRef(activePlaque);
  activePlaqueRef.current = activePlaque;
  const activeOrganRef = useRef(activeOrgan);
  activeOrganRef.current = activeOrgan;
  const activeViewpointRef = useRef(activeViewpoint);
  activeViewpointRef.current = activeViewpoint;

  useEffect(() => {
    const modalOpen = Boolean(settingsOpen || activeStall || activePlaque || activeOrgan);
    engineRef.current?.setUiModalActive(modalOpen);
  }, [settingsOpen, activeStall, activePlaque, activeOrgan]);

  useEffect(() => {
    if (playState !== 'playing') {
      organAudioRef.current?.stopVoluntary();
    }
  }, [playState]);

  const transitionToState = useCallback((next: EnginePlayState) => {
    playStateRef.current = next;
    setPlayState(next);
    document.body.dataset.state = next;
    engineRef.current?.setPlayState(next);
  }, []);

  useEffect(() => {
    document.body.dataset.state = playState;
  }, [playState]);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const params =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : null;
    const autostart = params?.get('autostart') === '1';
    const openSurveyOnStart = params?.get('survey') === '1';
    const spawnParam = params?.get('spawn');

    const engine = new GameEngine(mountEl, settings, {
      onLoadingProgress: (progress) => setLoadingProgress(progress),
      onReady: () => {
        const nextState: EnginePlayState = autostart ? 'playing' : 'title';
        playStateRef.current = nextState;
        setPlayState(nextState);
        document.body.dataset.state = nextState;
        engine.setPlayState(nextState);
        const aerialParam = params?.get('aerial');
        if (autostart && aerialParam !== null) {
          const alt = Number(aerialParam);
          engine.setAerialOverview(
            0,
            0,
            Number.isFinite(alt) && alt > 0 ? alt : 1850,
          );
        } else if (autostart && spawnParam) {
          const parts = spawnParam.split(',').map(Number);
          if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
            const yaw = parts.length >= 3 && Number.isFinite(parts[2]) ? parts[2] : undefined;
            const dist = parts.length >= 4 && Number.isFinite(parts[3]) ? parts[3] : undefined;
            const pitch = parts.length >= 5 && Number.isFinite(parts[4]) ? parts[4] : undefined;
            engine.teleportExplorer(parts[0], parts[1], yaw, pitch, dist);
          }
        }
        if (autostart && openSurveyOnStart) {
          engine.setSurveyMode(true);
        }
      },
      onTelemetry: (nextTelemetry) => setTelemetry(nextTelemetry),
      onPauseRequested: () => {
        if (playStateRef.current === 'playing') {
          playStateRef.current = 'paused';
          setPlayState('paused');
          document.body.dataset.state = 'paused';
          engine.setPlayState('paused');
        }
      },
      onContextLostChange: (lost) => setContextLost(lost),
      onSurveyModeChange: (active) => setSurveyModeActive(active),
      onSurveyFeatureSelected: (selection) => setSelectedFeature(selection),
      onDatasetUpdated: (dataset) => {
        setProcessedDataset(dataset);
        document.body.dataset.geospatial = dataset ? 'ready' : 'empty';
      },
      onInteractionFocusChange: (focus) => setInteractionFocus(focus),
      onInteractionFeedback: (toast) => setInteractionFeedback(toast),
      onOpenStallLedger: (stall) => setActiveStall(stall),
      onOpenHeritagePlaque: (plaque) => setActivePlaque(plaque),
      onOpenOrganConsole: (organ) => setActiveOrgan(organ),
      onViewpointChange: (vp) => setActiveViewpoint(vp),
    });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Initialize WebGL renderer & world once; settings updates flow via applySettings()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Global keyboard shortcuts for Title start (Enter/Space) and Pause toggle (Esc/P)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      const isEscape = event.code === 'Escape' || event.key === 'Escape';
      const isKeyP = event.code === 'KeyP';

      if (settingsOpenRef.current) {
        if (isEscape) {
          event.preventDefault();
          settingsOpenRef.current = false;
          setSettingsOpen(false);
        }
        return;
      }

      if (activeStallRef.current) {
        if (isEscape) {
          event.preventDefault();
          activeStallRef.current = null;
          setActiveStall(null);
        }
        return;
      }

      if (activePlaqueRef.current) {
        if (isEscape) {
          event.preventDefault();
          activePlaqueRef.current = null;
          setActivePlaque(null);
        }
        return;
      }

      if (activeOrganRef.current) {
        if (isEscape) {
          event.preventDefault();
          activeOrganRef.current = null;
          setActiveOrgan(null);
        }
        return;
      }

      if (activeViewpointRef.current) {
        if (
          activeViewpointRef.current.kind === 'organ_loft' &&
          event.code === 'KeyG' &&
          !event.repeat
        ) {
          event.preventDefault();
          engineRef.current?.openActiveCathedralOrgan();
          return;
        }
        if (
          activeViewpointRef.current.kind === 'spire_overlook' &&
          event.code === 'KeyB' &&
          !event.repeat
        ) {
          event.preventDefault();
          engineRef.current?.ringCathedralTwinPeal();
          return;
        }
        if (isEscape || event.code === 'KeyE') {
          event.preventDefault();
          engineRef.current?.exitViewpoint();
        }
        return;
      }

      if (playStateRef.current === 'title') {
        if (event.code === 'Enter' || event.code === 'Space') {
          event.preventDefault();
          transitionToState('playing');
        }
        return;
      }

      if (playStateRef.current === 'playing' && event.code === 'KeyH' && !event.repeat) {
        event.preventDefault();
        setAtmosphereOpen((prev) => !prev);
        return;
      }

      if (playStateRef.current === 'playing' && (isEscape || isKeyP)) {
        event.preventDefault();
        transitionToState('paused');
        return;
      }

      if (playStateRef.current === 'paused' && (isEscape || isKeyP)) {
        event.preventDefault();
        transitionToState('playing');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [transitionToState]);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveGameSettings(next);
    engineRef.current?.applySettings(next);
  }, []);

  const handleChangeSurveyLayers = useCallback(
    (next: SurveyLayerVisibility) => {
      setSurveyLayers(next);
      engineRef.current?.setSurveyLayers(next);
    },
    [],
  );

  const handleReloadDataset = useCallback(async () => {
    await engineRef.current?.reloadGeospatialDataset();
  }, []);

  const handleCapturePhoto = useCallback((): boolean => {
    const dataUrl = engineRef.current?.captureFramePngDataUrl();
    if (!dataUrl) return false;
    const anchor = document.createElement('a');
    anchor.href = dataUrl;
    anchor.download = `karachi-saddar-${settings.timeOfDay}.png`;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  }, [settings.timeOfDay]);

  const handleTouchMoveInput = useCallback((forward: number, strafe: number) => {
    engineRef.current?.setVirtualMoveInput(forward, strafe);
  }, []);

  const handleTouchSprintChange = useCallback((active: boolean) => {
    engineRef.current?.setVirtualSprint(active);
  }, []);

  const handleTouchZoomStep = useCallback((deltaY: number) => {
    engineRef.current?.applyZoomStep(deltaY);
  }, []);

  const showMobileControls =
    playState === 'playing' &&
    touchControlsEnabled &&
    !atmosphereOpen &&
    !settingsOpen &&
    !activeStall &&
    !activePlaque &&
    !activeOrgan &&
    !activeViewpoint;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#141517]">
      {/* Isolated WebGL canvas mount point */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="Karachi Open World 3D Viewport"
      />

      {playState === 'loading' && <LoadingScreen progress={loadingProgress} />}

      {playState === 'title' && (
        <MainMenu
          onStartGame={() => transitionToState('playing')}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {playState === 'playing' && (
        <GameHud
          telemetry={telemetry}
          showFpsCounter={settings.showFpsCounter}
          showDebugInfo={settings.showDebugInfo}
          surveyModeActive={surveyModeActive}
          atmosphereOpen={atmosphereOpen}
          touchControlsActive={showMobileControls}
          onToggleCamera={() => engineRef.current?.toggleCameraView()}
          onToggleSurvey={() => engineRef.current?.toggleSurveyMode()}
          onToggleAtmosphere={() => setAtmosphereOpen((prev) => !prev)}
          onOpenSettings={() => setSettingsOpen(true)}
          onPause={() => transitionToState('paused')}
          onResetToOrigin={() => engineRef.current?.resetExplorerToOrigin()}
        />
      )}

      {showMobileControls && (
        <MobileTouchControls
          cameraMode={telemetry.cameraMode}
          onMoveInput={handleTouchMoveInput}
          onSprintChange={handleTouchSprintChange}
          onZoomStep={handleTouchZoomStep}
        />
      )}

      {playState === 'playing' &&
        !atmosphereOpen &&
        !settingsOpen &&
        !activeStall &&
        !activePlaque &&
        !activeOrgan &&
        !activeViewpoint && (
        <InteractionPromptHud
          focus={interactionFocus}
          feedback={interactionFeedback}
          touchControlsActive={showMobileControls}
          onTrigger={() => {
            engineRef.current?.interactions.triggerFocused();
          }}
        />
      )}

      {playState === 'playing' &&
        activeViewpoint &&
        !settingsOpen &&
        !activeStall &&
        !activePlaque &&
        !activeOrgan && (
        <ViewpointOverlayBar
          viewpoint={activeViewpoint}
          onExit={() => engineRef.current?.exitViewpoint()}
          onSecondaryAction={
            activeViewpoint.kind === 'organ_loft'
              ? () => {
                  engineRef.current?.openActiveCathedralOrgan();
                }
              : activeViewpoint.kind === 'spire_overlook'
                ? () => {
                    engineRef.current?.ringCathedralTwinPeal();
                  }
                : undefined
          }
        />
      )}

      {playState === 'playing' && activeOrgan && !settingsOpen && (
        <OrganConsoleModal
          organTitle={activeOrgan.label}
          audioEngine={organAudioRef.current!}
          onClose={() => setActiveOrgan(null)}
        />
      )}

      {playState === 'playing' && activePlaque && !settingsOpen && (
        <HeritagePlaqueModal
          plaque={activePlaque}
          onClose={() => setActivePlaque(null)}
        />
      )}

      {playState === 'playing' && activeStall && !settingsOpen && (
        <ShopLedgerModal
          stall={activeStall}
          shopState={shopState}
          onBuy={(item) =>
            shopStoreRef.current!.buyItem({
              stallId: activeStall.id,
              stallNumber: activeStall.stallNumber,
              tradeName: activeStall.tradeName,
              vendorName: activeStall.vendorName,
              name: item.name,
              unit: item.unit,
              pricePkr: item.pricePkr,
            })
          }
          onClose={() => setActiveStall(null)}
        />
      )}

      {playState === 'playing' && atmosphereOpen && !settingsOpen && (
        <AtmospherePhotoStrip
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onCapturePhoto={handleCapturePhoto}
          onClose={() => setAtmosphereOpen(false)}
        />
      )}

      {playState === 'playing' && surveyModeActive && !settingsOpen && (
        <SurveyInspectorOverlay
          dataset={processedDataset}
          layers={surveyLayers}
          selectedFeature={selectedFeature}
          getUrbanBuildingMetadata={(osmId) =>
            engineRef.current?.buildingsModule.getUrbanBuildingMetadata(osmId) ?? null
          }
          onChangeLayers={handleChangeSurveyLayers}
          onSelectIssue={(issue) => engineRef.current?.selectSurveyIssue(issue)}
          onClearSelection={() => engineRef.current?.clearSelectedFeature()}
          onResetOverview={() => engineRef.current?.resetSurveyOverview()}
          onDatasetReloaded={handleReloadDataset}
          onCloseSurvey={() => engineRef.current?.setSurveyMode(false)}
        />
      )}

      {playState === 'paused' && !settingsOpen && (
        <PauseMenu
          telemetry={telemetry}
          onResume={() => transitionToState('playing')}
          onOpenSettings={() => setSettingsOpen(true)}
          onReturnToTitle={() => transitionToState('title')}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onDatasetUpdated={() => void handleReloadDataset()}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {contextLost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6 text-center"
          style={{ backgroundColor: 'rgba(20, 21, 23, 0.94)' }}
          role="alert"
        >
          <div className="max-w-md rounded-lg border border-[#D97724]/50 bg-[#1A1C20] p-6">
            <h2 className="text-xl font-bold text-[#E8DFD1]">
              WebGL Graphics Context Interrupted
            </h2>
            <p className="mt-2 text-sm text-[#9A948A]">
              Waiting for the browser graphics context to restore automatically.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
