import * as THREE from 'three';
import type { CathedralBellsAudioEngine } from '../audio/CathedralBellsAudio';
import {
  buildEmpressMarketColliders,
  EMPRESS_MARKET_COLLIDER_GROUP,
  isOnEmpressSpiralStairClimb,
  resolveEmpressMarketElevatedPosition,
  resolveEmpressMarketFrame,
  sampleEmpressMarketElevation,
  type EmpressMarketFrame,
} from '../buildings/heritage/empressMarketColliders';
import type {
  EmpressBenchRig,
  EmpressPlaqueRig,
  EmpressTowerStairRig,
} from '../buildings/heritage/EmpressMarketCourtyardBuilder';
import type { EmpressMarketStallRig } from '../buildings/heritage/EmpressMarketStallsBuilder';
import {
  buildEmpressViewColliders,
  EMPRESS_VIEW_OSM_ID,
  resolveEmpressViewDoorSpecs,
  sampleEmpressViewElevation,
  type EmpressViewDoorSpec,
} from '../buildings/heritage/empressViewDoors';
import {
  buildGadhiallyColliders,
  GADHIALLY_OSM_ID,
  resolveGadhiallyDoorSpecs,
  sampleGadhiallyElevation,
  type GadhiallyDoorSpec,
} from '../buildings/heritage/gadhiallyDoors';
import type { HeritageShowcaseRenderer } from '../buildings/heritage/HeritageShowcaseRenderer';
import {
  buildKdaColliders,
  KDA_OSM_ID,
  resolveKdaDoorSpecs,
  sampleKdaElevation,
  type KdaDoorSpec,
} from '../buildings/heritage/kdaDoors';
import {
  buildNoorBhoyColliders,
  NOOR_BHOY_OSM_ID,
  resolveNoorBhoyDoorSpecs,
  sampleNoorBhoyElevation,
  type NoorBhoyDoorSpec,
} from '../buildings/heritage/noorBhoyDoors';
import {
  buildRainbowColliders,
  RAINBOW_OSM_ID,
  resolveRainbowDoorSpecs,
  sampleRainbowElevation,
  type RainbowDoorSpec,
} from '../buildings/heritage/rainbowDoors';
import {
  buildStAndrewsColliders,
  isOnStAndrewsTowerStairClimb,
  resolveStAndrewsKirkFrame,
  resolveStAndrewsTowerElevatedPosition,
  sampleStAndrewsElevation,
  ST_ANDREWS_COLLIDER_GROUP,
  type StAndrewsKirkFrame,
} from '../buildings/heritage/stAndrewsColliders';
import type { StAndrewsBelfryBellRig } from '../buildings/heritage/StAndrewsPropsBuilder';
import {
  buildStateLifeColliders,
  resolveStateLifeDoorSpecs,
  sampleStateLifeElevation,
  STATE_LIFE_OSM_ID,
  type StateLifeDoorSpec,
} from '../buildings/heritage/stateLifeDoors';
import type { StPatricksSpireStairRig } from '../buildings/heritage/StPatricksBelfryBuilder';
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
import type {
  StPatricksInteriorSeatRig,
  StPatricksOrganLoftStairRig,
  StPatricksPipeOrganRig,
} from '../buildings/heritage/StPatricksInteriorPropsBuilder';
import {
  sampleStPatricksParishElevation,
  ST_PATRICKS_PARISH_META,
} from '../buildings/heritage/stPatricksParishDoors';
import type { WorldInteractionController } from '../interaction/WorldInteractionController';
import type { ProcessedBuilding, ProcessedMapDataset } from '../map/geospatialTypes';
import type { PhysicsModule } from '../physics/PhysicsModule';
import type { CameraController } from '../player/CameraController';
import type { ExplorerRig } from '../player/ExplorerRig';

export interface LandmarkNavigationState {
  christTheKingFrame: ChristTheKingFrame | null;
  stPatricksCathedralFrame: StPatricksCathedralFrame | null;
  stPatricksParishBuildings: ProcessedBuilding[];
  stPatricksCourtyardTarget: { x: number; z: number };
  gadhiallyBuilding: ProcessedBuilding | null;
  gadhiallyDoors: GadhiallyDoorSpec[];
  rainbowBuilding: ProcessedBuilding | null;
  rainbowDoors: RainbowDoorSpec[];
  empressViewBuilding: ProcessedBuilding | null;
  empressViewDoors: EmpressViewDoorSpec[];
  noorBhoyBuilding: ProcessedBuilding | null;
  noorBhoyDoors: NoorBhoyDoorSpec[];
  kdaBuilding: ProcessedBuilding | null;
  kdaDoors: KdaDoorSpec[];
  stateLifeBuilding: ProcessedBuilding | null;
  stateLifeDoors: StateLifeDoorSpec[];
  empressMarketFrame: EmpressMarketFrame | null;
  stAndrewsKirkFrame: StAndrewsKirkFrame | null;
}

export function createEmptyLandmarkNavigationState(): LandmarkNavigationState {
  return {
    christTheKingFrame: null,
    stPatricksCathedralFrame: null,
    stPatricksParishBuildings: [],
    stPatricksCourtyardTarget: { x: 487.38, z: 67.23 },
    gadhiallyBuilding: null,
    gadhiallyDoors: [],
    rainbowBuilding: null,
    rainbowDoors: [],
    empressViewBuilding: null,
    empressViewDoors: [],
    noorBhoyBuilding: null,
    noorBhoyDoors: [],
    kdaBuilding: null,
    kdaDoors: [],
    stateLifeBuilding: null,
    stateLifeDoors: [],
    empressMarketFrame: null,
    stAndrewsKirkFrame: null,
  };
}

export interface LandmarkWiringHooks {
  physicsModule: PhysicsModule;
  interactions: WorldInteractionController;
  heritageShowcase: HeritageShowcaseRenderer;
  explorer: ExplorerRig;
  cameraController: CameraController;
  bellsAudio: CathedralBellsAudioEngine;
  enterBenchView: (
    bench: EmpressBenchRig | StPatricksInteriorSeatRig,
    seatKind?: 'bench' | 'pew' | 'kneeler',
    actionLabel?: string,
  ) => void;
  enterTowerGalleryView: (stair: EmpressTowerStairRig) => void;
  enterOrganLoftView: (stair: StPatricksOrganLoftStairRig) => void;
  enterSpireOverlookView: (stair: StPatricksSpireStairRig) => void;
  enterStAndrewsBelfryView: (belfry: StAndrewsBelfryBellRig) => void;
  exitViewpoint: () => void;
  clearActiveBelfrySource: () => void;
  clearViewpointOverlay: () => void;
  onOpenStallLedger?: (stall: EmpressMarketStallRig) => void;
  onOpenHeritagePlaque?: (plaque: EmpressPlaqueRig) => void;
  onOpenOrganConsole?: (organ: StPatricksPipeOrganRig) => void;
}

const INTERACTION_PREFIXES = [
  'empress_portico_',
  'empress_portal_',
  'empress_cshut_',
  'empress_oshut_',
  'empress_owin_',
  'empress_pwin_',
  'empress_wlight_',
  'empress_wfan_',
  'empress_stall_',
  'empress_tower_',
  'stpat_gate_',
  'stpat_garden_',
  'stpat_plaque_',
  'stpat_grotto_',
  'stpat_ctk_',
  'stpat_portal_',
  'stpat_porch_',
  'stpat_int_',
  'stpat_votive_',
  'stpat_altar_',
  'stpat_bell_',
  'stpat_parish_',
  'standrews_',
  'jehangir_',
  'noor_bhoy_',
  'kda_',
  'slb_',
] as const;

interface HingeLeafInput {
  pivot: THREE.Object3D;
  closedAngleRad: number;
  openAngleRad: number;
}

interface StandardDoorInput {
  id: string;
  label: string;
  defaultOpen: boolean;
  colliderId?: string;
  worldAnchor: { x: number; y: number; z: number };
  leaves: HingeLeafInput[];
}

interface StandardSwitchInput {
  id: string;
  label: string;
  defaultOn: boolean;
  worldAnchor: { x: number; y: number; z: number };
  switchGroup: THREE.Object3D;
  setOn: (on: boolean) => void;
}

interface StandardTapInput {
  id: string;
  label: string;
  defaultOn: boolean;
  worldAnchor: { x: number; y: number; z: number };
  tapGroup: THREE.Object3D;
  setOn: (on: boolean) => void;
}

interface StandardInteriorRig {
  doors: StandardDoorInput[];
  roomDoors: StandardDoorInput[];
  lightSwitch: StandardSwitchInput;
  fanSwitch: StandardSwitchInput;
  taps: StandardTapInput[];
  seats: StPatricksInteriorSeatRig[];
  infoBoards: EmpressPlaqueRig[];
}

function registerYAxisDoorGroup(
  interactions: WorldInteractionController,
  door: StandardDoorInput,
  options: {
    openPrompt: string;
    closePrompt: string;
    radiusMeters: number;
    speedRadPerSec: number;
  },
): void {
  interactions.registerMultiLeafHingeDoor(
    {
      id: door.id,
      kind: 'door',
      label: door.label,
      openPrompt: options.openPrompt,
      closePrompt: options.closePrompt,
      isOpen: door.defaultOpen,
      radiusMeters: options.radiusMeters,
      colliderId: door.colliderId,
      worldAnchor: door.worldAnchor,
    },
    door.leaves.map((leaf) => ({
      pivot: leaf.pivot,
      axis: 'y',
      closedAngleRad: leaf.closedAngleRad,
      openAngleRad: leaf.openAngleRad,
      speedRadPerSec: options.speedRadPerSec,
    })),
  );
}

function registerStandardTaps(
  interactions: WorldInteractionController,
  taps: StandardTapInput[],
): void {
  for (const tap of taps) {
    interactions.registerInteractableObject(tap.tapGroup, {
      id: tap.id,
      kind: 'switch',
      label: tap.label,
      openPrompt: 'Turn On Tap',
      closePrompt: 'Turn Off Tap',
      isActive: tap.defaultOn,
      radiusMeters: 2.4,
      worldAnchor: tap.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        tap.setOn(next);
        return {
          handled: true,
          id: rec.id,
          kind: 'switch',
          nextActive: next,
          message: next ? 'Water running' : 'Tap closed',
        };
      },
    });
  }
}

function registerStandardSeats(
  interactions: WorldInteractionController,
  seats: StPatricksInteriorSeatRig[],
  enterBenchView: LandmarkWiringHooks['enterBenchView'],
): void {
  for (const seat of seats) {
    interactions.registerInteractableObject(seat.group, {
      id: seat.id,
      kind: 'bench',
      label: seat.label,
      openPrompt: seat.openPrompt,
      closePrompt: seat.actionLabel,
      isActive: false,
      radiusMeters: 2.5,
      worldAnchor: seat.worldAnchor,
      onInteract: () => {
        enterBenchView(seat, seat.seatKind, seat.actionLabel);
        return {
          handled: true,
          id: seat.id,
          kind: 'bench',
          message: `Seated at ${seat.label}`,
        };
      },
    });
  }
}

function registerPlaqueList(
  interactions: WorldInteractionController,
  plaques: EmpressPlaqueRig[],
  openPrompt: string,
  radiusMeters: number,
  onOpenHeritagePlaque?: (plaque: EmpressPlaqueRig) => void,
): void {
  for (const plaque of plaques) {
    interactions.registerInteractableObject(plaque.group, {
      id: plaque.id,
      kind: 'plaque',
      label: plaque.title,
      openPrompt,
      isActive: true,
      radiusMeters,
      worldAnchor: plaque.worldAnchor,
      onInteract: () => {
        onOpenHeritagePlaque?.(plaque);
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

function registerStandardSwitch(
  interactions: WorldInteractionController,
  sw: StandardSwitchInput,
  openPrompt: string,
  closePrompt: string,
  activeMessage: (on: boolean) => string,
  radiusMeters: number = 2.8,
): void {
  const saved = interactions.registerInteractableObject(sw.switchGroup, {
    id: sw.id,
    kind: 'switch',
    label: sw.label,
    openPrompt,
    closePrompt,
    isActive: sw.defaultOn,
    radiusMeters,
    worldAnchor: sw.worldAnchor,
    onInteract: (rec) => {
      const next = !rec.isActive;
      sw.setOn(next);
      return {
        handled: true,
        id: rec.id,
        kind: 'switch',
        nextActive: next,
        message: activeMessage(next),
      };
    },
  });
  sw.setOn(Boolean(saved.isActive));
}

function registerStandardCommercialRig(
  rig: StandardInteriorRig,
  hooks: LandmarkWiringHooks,
  opts: {
    outerDoorRadius: number;
    outerDoorSpeed: number;
    lightOpenPrompt: string;
    lightClosePrompt: string;
    fanOpenPrompt: string;
    fanClosePrompt: string;
    switchVerb: 'Switched' | 'Turned';
  },
): void {
  const { interactions } = hooks;
  for (const door of rig.doors) {
    registerYAxisDoorGroup(interactions, door, {
      openPrompt: 'Open Doors',
      closePrompt: 'Close Doors',
      radiusMeters: opts.outerDoorRadius,
      speedRadPerSec: opts.outerDoorSpeed,
    });
  }
  for (const rDoor of rig.roomDoors) {
    registerYAxisDoorGroup(interactions, rDoor, {
      openPrompt: 'Open Door',
      closePrompt: 'Close Door',
      radiusMeters: 2.6,
      speedRadPerSec: 2.8,
    });
  }
  registerStandardSwitch(
    interactions,
    rig.lightSwitch,
    opts.lightOpenPrompt,
    opts.lightClosePrompt,
    (next) => `${opts.switchVerb} ${next ? 'on' : 'off'} ${rig.lightSwitch.label}`,
  );
  registerStandardSwitch(
    interactions,
    rig.fanSwitch,
    opts.fanOpenPrompt,
    opts.fanClosePrompt,
    (next) => `${opts.switchVerb} ${next ? 'on' : 'off'} ${rig.fanSwitch.label}`,
  );
  registerStandardTaps(interactions, rig.taps);
  registerStandardSeats(interactions, rig.seats, hooks.enterBenchView);
  registerPlaqueList(interactions, rig.infoBoards, 'Read Board', 3.1, hooks.onOpenHeritagePlaque);
}

/**
 * Registers all heritage colliders, frames, interactive doors, switches, organs, bells,
 * stalls, benches, taps, and plaques after dataset hydration.
 */
export function registerSaddarLandmarksAndInteractions(
  dataset: ProcessedMapDataset | null,
  nav: LandmarkNavigationState,
  hooks: LandmarkWiringHooks,
): void {
  const { physicsModule, interactions, heritageShowcase } = hooks;

  const EMPRESS_SHUTTER_COLLIDER_GROUP = 'empress_courtyard_shutters';
  physicsModule.world.unregisterGroup(EMPRESS_MARKET_COLLIDER_GROUP);
  physicsModule.world.unregisterGroup(EMPRESS_SHUTTER_COLLIDER_GROUP);
  physicsModule.world.unregisterGroup(ST_PATRICKS_COLLIDER_GROUP);
  physicsModule.world.unregisterGroup(ST_ANDREWS_COLLIDER_GROUP);
  for (const prefix of INTERACTION_PREFIXES) {
    interactions.unregisterByPrefix(prefix);
  }

  // Empress Market
  const empressBuilding = dataset?.buildings.find((b) => b.osmId === 'relation/9463320');
  nav.empressMarketFrame = empressBuilding ? resolveEmpressMarketFrame(empressBuilding) : null;
  if (empressBuilding) {
    const empressCols = buildEmpressMarketColliders(empressBuilding);
    physicsModule.world.registerMany(empressCols.colliders);
  }

  // St. Patrick's Precinct & Cathedral
  const stPatricksCompound = dataset?.landUse.find((lu) => lu.osmId === 'way/681523987');
  const stPatricksBuilding = dataset?.buildings.find((b) => b.osmId === 'way/681523986');
  const christTheKingBuilding = dataset?.buildings.find((b) => b.osmId === 'way/681523988');
  nav.christTheKingFrame = christTheKingBuilding
    ? resolveChristTheKingFrame(christTheKingBuilding, stPatricksBuilding)
    : null;
  nav.stPatricksCathedralFrame = stPatricksBuilding
    ? resolveStPatricksCathedralFrame(stPatricksBuilding, christTheKingBuilding)
    : null;
  nav.stPatricksParishBuildings = (dataset?.buildings ?? []).filter(
    (b) => b.osmId in ST_PATRICKS_PARISH_META,
  );
  nav.stPatricksCourtyardTarget =
    christTheKingBuilding?.centroidLocal ??
    stPatricksBuilding?.centroidLocal ?? { x: 487.38, z: 67.23 };

  if (stPatricksCompound || stPatricksBuilding) {
    const stPatricksCols = buildStPatricksColliders({
      compound: stPatricksCompound,
      cathedral: stPatricksBuilding,
      monument: christTheKingBuilding,
      parishBuildings: dataset?.buildings ?? [],
      roads: dataset?.roads ?? [],
    });
    physicsModule.world.registerMany(stPatricksCols.colliders);
  }

  const stPatricksCompoundRig = heritageShowcase.getStPatricksCompoundRig();
  if (stPatricksCompoundRig) {
    for (const gate of stPatricksCompoundRig.gates) {
      interactions.registerMultiLeafHingeDoor(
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
      interactions.registerInteractableObject(bench.group, {
        id: bench.id,
        kind: 'bench',
        label: bench.label,
        openPrompt: 'Sit on Bench',
        isActive: true,
        radiusMeters: 2.9,
        worldAnchor: bench.worldAnchor,
        onInteract: () => {
          hooks.enterBenchView(bench);
          return {
            handled: true,
            id: bench.id,
            kind: 'bench',
            message: `Seated on ${bench.label}`,
          };
        },
      });
    }

    registerPlaqueList(
      interactions,
      stPatricksCompoundRig.plaques,
      'Read Plaque',
      2.8,
      hooks.onOpenHeritagePlaque,
    );

    if (stPatricksCompoundRig.grottoCandleRack) {
      for (const candle of stPatricksCompoundRig.grottoCandleRack.candles) {
        const savedCandle = interactions.registerInteractableObject(candle.group, {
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

  const christTheKingRig = heritageShowcase.getChristTheKingRig();
  if (christTheKingRig) {
    const up = christTheKingRig.uplightRig;
    const savedUp = interactions.registerInteractableObject(up.switchGroup, {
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
      interactions.registerInteractableObject(bench.group, {
        id: bench.id,
        kind: 'bench',
        label: bench.label,
        openPrompt: 'Sit on Bench',
        isActive: true,
        radiusMeters: 3.0,
        worldAnchor: bench.worldAnchor,
        onInteract: () => {
          hooks.enterBenchView(bench);
          return {
            handled: true,
            id: bench.id,
            kind: 'bench',
            message: `Seated on ${bench.label}`,
          };
        },
      });
    }

    registerPlaqueList(
      interactions,
      christTheKingRig.plaques,
      'Read Plaque',
      3.0,
      hooks.onOpenHeritagePlaque,
    );
  }

  const stPatricksCathedralRig = heritageShowcase.getStPatricksCathedralRig();
  if (stPatricksCathedralRig) {
    for (const door of stPatricksCathedralRig.doors) {
      interactions.registerMultiLeafHingeDoor(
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
    const savedSw = interactions.registerInteractableObject(sw.switchGroup, {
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
        const savedIntSw = interactions.registerInteractableObject(lSwitch.switchGroup, {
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
        interactions.registerInteractableObject(seat.group, {
          id: seat.id,
          kind: 'bench',
          label: seat.label,
          openPrompt: seat.openPrompt,
          isActive: true,
          radiusMeters: 2.8,
          worldAnchor: seat.worldAnchor,
          onInteract: () => {
            hooks.enterBenchView(seat, seat.seatKind, seat.actionLabel);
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
        const savedCandle = interactions.registerInteractableObject(candle.group, {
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
        const savedCandle = interactions.registerInteractableObject(candle.group, {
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
      interactions.registerInteractableObject(stoup.group, {
        id: stoup.id,
        kind: 'plaque',
        label: stoup.label,
        openPrompt: 'Inspect Holy Water Stoup',
        isActive: true,
        radiusMeters: 2.6,
        worldAnchor: stoup.worldAnchor,
        onInteract: () => {
          stoup.triggerBlessing();
          hooks.onOpenHeritagePlaque?.(stoup.plaque);
          return {
            handled: true,
            id: stoup.id,
            kind: 'plaque',
            message: 'Paused at the Narthex Holy Water Stoup',
          };
        },
      });

      const organStair = interiorRig.organLoftStair;
      interactions.registerInteractableObject(organStair.stairGroup, {
        id: organStair.id,
        kind: 'stair',
        label: organStair.label,
        openPrompt: 'Ascend to Organ Loft',
        isActive: true,
        radiusMeters: 2.8,
        worldAnchor: organStair.worldAnchor,
        onInteract: () => {
          hooks.enterOrganLoftView(organStair);
          return {
            handled: true,
            id: organStair.id,
            kind: 'stair',
            message: 'Ascended to the West Organ Loft',
          };
        },
      });
      if (organStair.footTrigger) {
        interactions.registerInteractableObject(organStair.footTrigger.group, {
          id: organStair.footTrigger.id,
          kind: 'stair',
          label: organStair.footTrigger.label,
          openPrompt: 'Ascend Organ Loft Stairs',
          isActive: true,
          radiusMeters: 3.0,
          worldAnchor: organStair.footTrigger.worldAnchor,
          onInteract: () => {
            hooks.enterOrganLoftView(organStair);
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
      interactions.registerInteractableObject(pipeOrgan.organGroup, {
        id: pipeOrgan.id,
        kind: 'organ',
        label: pipeOrgan.label,
        openPrompt: 'Play Pipe Organ',
        isActive: true,
        radiusMeters: 3.5,
        worldAnchor: pipeOrgan.worldAnchor,
        onInteract: () => {
          hooks.onOpenOrganConsole?.(pipeOrgan);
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
        interactions.registerInteractableObject(bell.ropeGroup, {
          id: bell.ropeId,
          kind: 'bell',
          label: bell.ropeLabel,
          openPrompt: 'Pull Bell Rope',
          isActive: true,
          radiusMeters: 2.8,
          worldAnchor: bell.ropeWorldAnchor,
          onInteract: () => {
            bell.triggerStrike();
            hooks.bellsAudio.ringBell(bell.id);
            return {
              handled: true,
              id: bell.ropeId,
              kind: 'bell',
              message: `Tolled ${bell.label}`,
            };
          },
        });

        interactions.registerInteractableObject(bell.bellGroup, {
          id: `stpat_bell_body_${bell.id}`,
          kind: 'bell',
          label: bell.label,
          openPrompt: 'Ring Bronze Bell',
          isActive: true,
          radiusMeters: 4.5,
          worldAnchor: bell.bellWorldAnchor,
          onInteract: () => {
            bell.triggerStrike();
            hooks.bellsAudio.ringBell(bell.id);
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
      interactions.registerInteractableObject(spireStair.stairGroup, {
        id: spireStair.id,
        kind: 'stair',
        label: spireStair.label,
        openPrompt: 'Climb to Spire Overlook',
        isActive: true,
        radiusMeters: 2.8,
        worldAnchor: spireStair.worldAnchor,
        onInteract: () => {
          hooks.enterSpireOverlookView(spireStair);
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
        interactions.registerInteractableObject(extraTrigger.group, {
          id: extraTrigger.id,
          kind: 'stair',
          label: extraTrigger.label,
          openPrompt: 'Climb to Bell Tower (22.7 m)',
          isActive: true,
          radiusMeters: 3.0,
          worldAnchor: extraTrigger.worldAnchor,
          onInteract: () => {
            hooks.enterSpireOverlookView(spireStair);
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

  const stPatricksParishRig = heritageShowcase.getStPatricksParishRig();
  if (stPatricksParishRig) {
    for (const shutter of stPatricksParishRig.shutters) {
      interactions.registerMultiLeafHingeDoor(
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
      registerStandardSwitch(
        interactions,
        lampSw,
        `Switch On ${lampSw.label}`,
        `Switch Off ${lampSw.label}`,
        (next) => `Switched ${next ? 'on' : 'off'} ${lampSw.label}`,
        3.6,
      );
    }

    registerPlaqueList(
      interactions,
      stPatricksParishRig.plaques,
      'Read Plaque',
      3.4,
      hooks.onOpenHeritagePlaque,
    );

    for (const door of stPatricksParishRig.doors) {
      registerYAxisDoorGroup(interactions, door, {
        openPrompt: 'Open Doors',
        closePrompt: 'Close Doors',
        radiusMeters: 3.8,
        speedRadPerSec: 2.3,
      });
    }

    for (const intSw of stPatricksParishRig.interiorSwitches) {
      registerStandardSwitch(
        interactions,
        intSw,
        'Switch On Interior Lights',
        'Switch Off Interior Lights',
        (next) => `Switched ${next ? 'on' : 'off'} ${intSw.label}`,
      );
    }

    for (const rDoor of stPatricksParishRig.roomDoors) {
      registerYAxisDoorGroup(interactions, rDoor, {
        openPrompt: 'Open Door',
        closePrompt: 'Close Door',
        radiusMeters: 2.6,
        speedRadPerSec: 2.8,
      });
    }

    for (const fanSw of stPatricksParishRig.fanSwitches) {
      registerStandardSwitch(
        interactions,
        fanSw,
        'Turn On Ceiling Fans',
        'Turn Off Ceiling Fans',
        (next) => `Turned ${next ? 'on' : 'off'} ${fanSw.label}`,
      );
    }

    registerStandardTaps(interactions, stPatricksParishRig.taps);
    registerStandardSeats(interactions, stPatricksParishRig.seats, hooks.enterBenchView);
    registerPlaqueList(
      interactions,
      stPatricksParishRig.infoBoards,
      'Read Board',
      3.1,
      hooks.onOpenHeritagePlaque,
    );

    if (stPatricksParishRig.choirPiano) {
      const piano = stPatricksParishRig.choirPiano;
      interactions.registerInteractableObject(piano.organGroup, {
        id: piano.id,
        kind: 'organ',
        label: piano.label,
        openPrompt: 'Play Choir Harmonium',
        isActive: true,
        radiusMeters: 3.2,
        worldAnchor: piano.worldAnchor,
        onInteract: () => {
          hooks.onOpenOrganConsole?.(piano);
          return {
            handled: true,
            id: piano.id,
            kind: 'organ',
            message: 'Playing Choir Upright Harmonium',
          };
        },
      });
    }
  }

  // Gadhially Building
  const gadhiallyBldg =
    (dataset?.buildings ?? []).find((b) => b.osmId === GADHIALLY_OSM_ID) ?? null;
  nav.gadhiallyBuilding = gadhiallyBldg;
  nav.gadhiallyDoors = gadhiallyBldg ? resolveGadhiallyDoorSpecs(gadhiallyBldg) : [];
  if (gadhiallyBldg) {
    physicsModule.world.registerMany(buildGadhiallyColliders(gadhiallyBldg));
  }
  const gadhiallyRig = heritageShowcase.getGadhiallyRig();
  if (gadhiallyRig) {
    registerStandardCommercialRig(gadhiallyRig, hooks, {
      outerDoorRadius: 3.8,
      outerDoorSpeed: 2.3,
      lightOpenPrompt: 'Switch On Arcade Lights',
      lightClosePrompt: 'Switch Off Arcade Lights',
      fanOpenPrompt: 'Turn On Ceiling Fans',
      fanClosePrompt: 'Turn Off Ceiling Fans',
      switchVerb: 'Switched',
    });
  }

  // Rainbow Centre
  const rainbowBldg =
    (dataset?.buildings ?? []).find((b) => b.osmId === RAINBOW_OSM_ID) ?? null;
  nav.rainbowBuilding = rainbowBldg;
  nav.rainbowDoors = rainbowBldg ? resolveRainbowDoorSpecs(rainbowBldg) : [];
  if (rainbowBldg) {
    physicsModule.world.registerMany(buildRainbowColliders(rainbowBldg));
  }
  const rainbowRig = heritageShowcase.getRainbowRig();
  if (rainbowRig) {
    registerStandardCommercialRig(rainbowRig, hooks, {
      outerDoorRadius: 4.0,
      outerDoorSpeed: 2.4,
      lightOpenPrompt: 'Switch On Plaza Lights',
      lightClosePrompt: 'Switch Off Plaza Lights',
      fanOpenPrompt: 'Turn On Ceiling Fans',
      fanClosePrompt: 'Turn Off Ceiling Fans',
      switchVerb: 'Switched',
    });
  }

  // Empress View
  const empressViewBldg =
    (dataset?.buildings ?? []).find((b) => b.osmId === EMPRESS_VIEW_OSM_ID) ?? null;
  nav.empressViewBuilding = empressViewBldg;
  nav.empressViewDoors = empressViewBldg ? resolveEmpressViewDoorSpecs(empressViewBldg) : [];
  if (empressViewBldg) {
    physicsModule.world.registerMany(buildEmpressViewColliders(empressViewBldg));
  }
  const empressViewRig = heritageShowcase.getEmpressViewRig();
  if (empressViewRig) {
    registerStandardCommercialRig(empressViewRig, hooks, {
      outerDoorRadius: 4.0,
      outerDoorSpeed: 2.4,
      lightOpenPrompt: 'Switch On Lobby Lights',
      lightClosePrompt: 'Switch Off Lobby Lights',
      fanOpenPrompt: 'Turn On Ceiling Fans',
      fanClosePrompt: 'Turn Off Ceiling Fans',
      switchVerb: 'Switched',
    });
  }

  // Noor Bhoy Building
  const noorBhoyBldg =
    dataset?.buildings.find((b) => b.osmId === NOOR_BHOY_OSM_ID) ?? null;
  nav.noorBhoyBuilding = noorBhoyBldg;
  nav.noorBhoyDoors = noorBhoyBldg ? resolveNoorBhoyDoorSpecs(noorBhoyBldg) : [];
  if (noorBhoyBldg) {
    physicsModule.world.registerMany(buildNoorBhoyColliders(noorBhoyBldg));
  }
  const noorBhoyRig = heritageShowcase.getNoorBhoyRig();
  if (noorBhoyRig) {
    registerStandardCommercialRig(noorBhoyRig, hooks, {
      outerDoorRadius: 4.0,
      outerDoorSpeed: 2.4,
      lightOpenPrompt: 'Turn On Lights',
      lightClosePrompt: 'Turn Off Lights',
      fanOpenPrompt: 'Turn On Fans',
      fanClosePrompt: 'Turn Off Fans',
      switchVerb: 'Turned',
    });
  }

  // KDA Building
  const kdaBldg =
    dataset?.buildings.find((b) => b.osmId === KDA_OSM_ID) ?? null;
  nav.kdaBuilding = kdaBldg;
  nav.kdaDoors = kdaBldg ? resolveKdaDoorSpecs(kdaBldg) : [];
  if (kdaBldg) {
    physicsModule.world.registerMany(buildKdaColliders(kdaBldg));
  }
  const kdaRig = heritageShowcase.getKdaRig();
  if (kdaRig) {
    registerStandardCommercialRig(kdaRig, hooks, {
      outerDoorRadius: 4.0,
      outerDoorSpeed: 2.4,
      lightOpenPrompt: 'Turn On Lights',
      lightClosePrompt: 'Turn Off Lights',
      fanOpenPrompt: 'Turn On Fans',
      fanClosePrompt: 'Turn Off Fans',
      switchVerb: 'Turned',
    });

    const kdaFountainSw = kdaRig.fountainSwitch;
    const savedKdaFountain = interactions.registerInteractableObject(kdaFountainSw.switchGroup, {
      id: kdaFountainSw.id,
      kind: 'switch',
      label: kdaFountainSw.label,
      openPrompt: 'Start Hauz Fountain',
      closePrompt: 'Stop Hauz Fountain',
      isActive: kdaFountainSw.defaultOn,
      radiusMeters: 2.8,
      worldAnchor: kdaFountainSw.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        kdaFountainSw.setOn(next);
        return {
          handled: true,
          id: rec.id,
          kind: 'switch',
          nextActive: next,
          message: next ? 'Courtyard hauz fountain running' : 'Courtyard hauz fountain stopped',
        };
      },
    });
    kdaFountainSw.setOn(Boolean(savedKdaFountain.isActive));
  }

  // State Life Building No. 11
  const stateLifeBldg =
    dataset?.buildings.find((b) => b.osmId === STATE_LIFE_OSM_ID) ?? null;
  nav.stateLifeBuilding = stateLifeBldg;
  nav.stateLifeDoors = stateLifeBldg ? resolveStateLifeDoorSpecs(stateLifeBldg) : [];
  if (stateLifeBldg) {
    physicsModule.world.registerMany(buildStateLifeColliders(stateLifeBldg));
  }
  const stateLifeRig = heritageShowcase.getStateLifeRig();
  if (stateLifeRig) {
    registerStandardCommercialRig(stateLifeRig, hooks, {
      outerDoorRadius: 4.2,
      outerDoorSpeed: 2.4,
      lightOpenPrompt: 'Turn On Lights',
      lightClosePrompt: 'Turn Off Lights',
      fanOpenPrompt: 'Turn On Fans',
      fanClosePrompt: 'Turn Off Fans',
      switchVerb: 'Turned',
    });

    const slbElevSw = stateLifeRig.elevatorSwitch;
    const savedSlbElev = interactions.registerInteractableObject(slbElevSw.switchGroup, {
      id: slbElevSw.id,
      kind: 'switch',
      label: slbElevSw.label,
      openPrompt: 'Call Tower Lift',
      closePrompt: 'Cancel Lift Call',
      isActive: slbElevSw.defaultOn,
      radiusMeters: 3.0,
      worldAnchor: slbElevSw.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        slbElevSw.setOn(next);
        return {
          handled: true,
          id: rec.id,
          kind: 'switch',
          nextActive: next,
          message: next ? 'Tower Lift 1 dispatched to Ground Lobby (G)' : 'Elevator call cleared',
        };
      },
    });
    slbElevSw.setOn(Boolean(savedSlbElev.isActive));
  }

  // Jahangir Park
  const jahangirParkRig = heritageShowcase.getJahangirParkRig();
  if (jahangirParkRig) {
    for (const seat of jahangirParkRig.seats) {
      interactions.registerInteractableObject(seat.group, {
        id: seat.id,
        kind: 'bench',
        label: seat.label,
        openPrompt: 'Sit Down',
        closePrompt: 'Stand Up',
        isActive: false,
        radiusMeters: 2.6,
        worldAnchor: seat.worldAnchor,
        onInteract: () => {
          hooks.enterBenchView(seat, 'bench', 'Stand Up');
          return {
            handled: true,
            id: seat.id,
            kind: 'bench',
            message: `Seated at ${seat.label}`,
          };
        },
      });
    }

    const jpPumpSw = jahangirParkRig.pumpSwitch;
    const savedJpPump = interactions.registerInteractableObject(jpPumpSw.group, {
      id: jpPumpSw.id,
      kind: 'switch',
      label: jpPumpSw.label,
      openPrompt: jpPumpSw.openPrompt,
      closePrompt: jpPumpSw.closePrompt,
      isActive: jpPumpSw.defaultOn,
      radiusMeters: 3.0,
      worldAnchor: jpPumpSw.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        jpPumpSw.setOn(next);
        return {
          handled: true,
          id: rec.id,
          kind: 'switch',
          nextActive: next,
          message: next
            ? 'R.O. water plant & irrigation pump running'
            : 'R.O. water plant pump shut off — Sabil taps dry',
        };
      },
    });
    jpPumpSw.setOn(Boolean(savedJpPump.isActive));

    const jpLightSw = jahangirParkRig.lightSwitch;
    const savedJpLight = interactions.registerInteractableObject(jpLightSw.group, {
      id: jpLightSw.id,
      kind: 'switch',
      label: jpLightSw.label,
      openPrompt: jpLightSw.openPrompt,
      closePrompt: jpLightSw.closePrompt,
      isActive: jpLightSw.defaultOn,
      radiusMeters: 3.0,
      worldAnchor: jpLightSw.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        jpLightSw.setOn(next);
        return {
          handled: true,
          id: rec.id,
          kind: 'switch',
          nextActive: next,
          message: next
            ? 'Park floodlights & Victorian lanterns turned ON'
            : 'Park floodlights & lanterns turned OFF',
        };
      },
    });
    jpLightSw.setOn(Boolean(savedJpLight.isActive));

    for (const tap of jahangirParkRig.taps) {
      interactions.registerInteractableObject(tap.group, {
        id: tap.id,
        kind: 'switch',
        label: tap.label,
        openPrompt: 'Turn On Water Tap',
        closePrompt: 'Turn Off Water Tap',
        isActive: tap.defaultOn,
        radiusMeters: 2.4,
        worldAnchor: tap.worldAnchor,
        onInteract: (rec) => {
          const next = !rec.isActive;
          tap.setOn(next);
          const message = !next
            ? `${tap.label} closed`
            : jpPumpSw.isOn()
              ? `Filtered R.O. water running — ${tap.label}`
              : 'No pressure — turn on the R.O. Plant Pump first';
          return {
            handled: true,
            id: rec.id,
            kind: 'switch',
            nextActive: next,
            message,
          };
        },
      });
    }

    registerPlaqueList(
      interactions,
      jahangirParkRig.infoBoards,
      'Read Info',
      3.4,
      hooks.onOpenHeritagePlaque,
    );

    for (const feeder of jahangirParkRig.birdFeeders) {
      interactions.registerInteractableObject(feeder.group, {
        id: feeder.id,
        kind: 'switch',
        label: feeder.label,
        openPrompt: feeder.prompt,
        closePrompt: feeder.prompt,
        isActive: false,
        radiusMeters: 3.8,
        worldAnchor: feeder.worldAnchor,
        onInteract: () => {
          feeder.trigger();
          return {
            handled: true,
            id: feeder.id,
            kind: 'switch',
            nextActive: false,
            message: feeder.message,
          };
        },
      });
    }
  }

  // St. Andrew's Scottish Kirk & Precinct
  const stAndrewsCompound = dataset?.landUse.find((lu) => lu.osmId === 'way/909203137');
  const stAndrewsKirk = dataset?.buildings.find((b) => b.osmId === 'way/782313857');
  nav.stAndrewsKirkFrame = resolveStAndrewsKirkFrame(stAndrewsKirk);
  if (stAndrewsKirk) {
    const stAndrewsCols = buildStAndrewsColliders({
      compound: stAndrewsCompound,
      kirk: stAndrewsKirk,
    });
    if (stAndrewsCols) {
      physicsModule.world.registerMany(stAndrewsCols.colliders);
    }
  }

  const stAndrewsCompoundRig = heritageShowcase.getStAndrewsCompoundRig();
  if (stAndrewsCompoundRig) {
    for (const gate of stAndrewsCompoundRig.gates) {
      interactions.registerMultiLeafHingeDoor(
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
        gate.leaves.map((leaf) => ({
          pivot: leaf.pivot,
          axis: 'y',
          closedAngleRad: leaf.closedAngleRad,
          openAngleRad: leaf.openAngleRad,
          speedRadPerSec: 2.2,
        })),
      );
    }

    const lampSw = stAndrewsCompoundRig.lampSwitch;
    const savedLampSw = interactions.registerInteractableObject(lampSw.switchGroup, {
      id: lampSw.id,
      kind: 'switch',
      label: lampSw.label,
      openPrompt: 'Switch On Lamps',
      closePrompt: 'Switch Off Lamps',
      isActive: lampSw.isOn(),
      radiusMeters: 3.1,
      worldAnchor: lampSw.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        lampSw.setOn(next);
        return {
          handled: true,
          id: rec.id,
          kind: 'switch',
          nextActive: next,
          message: next ? `Switched on ${lampSw.label}` : `Switched off ${lampSw.label}`,
        };
      },
    });
    lampSw.setOn(Boolean(savedLampSw.isActive));

    for (const bench of stAndrewsCompoundRig.benches) {
      interactions.registerInteractableObject(bench.group, {
        id: bench.id,
        kind: 'bench',
        label: bench.label,
        openPrompt: 'Sit on Bench',
        isActive: true,
        radiusMeters: 2.9,
        worldAnchor: bench.worldAnchor,
        onInteract: () => {
          hooks.enterBenchView(bench);
          return {
            handled: true,
            id: bench.id,
            kind: 'bench',
            message: `Seated on ${bench.label}`,
          };
        },
      });
    }

    registerPlaqueList(
      interactions,
      stAndrewsCompoundRig.plaques,
      'Read Plaque',
      3.0,
      hooks.onOpenHeritagePlaque,
    );
  }

  const stAndrewsKirkRig = heritageShowcase.getStAndrewsKirkRig();
  if (stAndrewsKirkRig) {
    const mp = stAndrewsKirkRig.mainPortal;
    registerYAxisDoorGroup(interactions, mp, {
      openPrompt: 'Open Doors',
      closePrompt: 'Close Doors',
      radiusMeters: 3.6,
      speedRadPerSec: 2.2,
    });

    const intSw = stAndrewsKirkRig.lightSwitch;
    const savedIntSw = interactions.registerInteractableObject(intSw.switchGroup, {
      id: intSw.id,
      kind: 'switch',
      label: intSw.label,
      openPrompt: 'Switch On Chandeliers',
      closePrompt: 'Switch Off Chandeliers',
      isActive: intSw.isOn(),
      radiusMeters: 2.8,
      worldAnchor: intSw.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        intSw.setOn(next);
        return {
          handled: true,
          id: rec.id,
          kind: 'switch',
          nextActive: next,
          message: next ? `Switched on ${intSw.label}` : `Switched off ${intSw.label}`,
        };
      },
    });
    intSw.setOn(Boolean(savedIntSw.isActive));

    const candles = stAndrewsKirkRig.sanctuaryCandles;
    const savedCandles = interactions.registerInteractableObject(candles.group, {
      id: candles.id,
      kind: 'switch',
      label: candles.label,
      openPrompt: 'Light Altar Candles',
      closePrompt: 'Extinguish Candles',
      isActive: candles.isLit(),
      radiusMeters: 3.2,
      worldAnchor: candles.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        candles.setLit(next);
        return {
          handled: true,
          id: rec.id,
          kind: 'switch',
          nextActive: next,
          message: next ? `Lit ${candles.label}` : `Extinguished ${candles.label}`,
        };
      },
    });
    candles.setLit(Boolean(savedCandles.isActive));

    for (const pew of stAndrewsKirkRig.pews) {
      interactions.registerInteractableObject(pew.group, {
        id: pew.id,
        kind: 'bench',
        label: pew.label,
        openPrompt: 'Sit in Pew',
        isActive: true,
        radiusMeters: 2.4,
        worldAnchor: pew.worldAnchor,
        onInteract: () => {
          hooks.enterBenchView(pew, 'pew', 'Stand Up');
          return {
            handled: true,
            id: pew.id,
            kind: 'bench',
            message: `Seated in ${pew.label}`,
          };
        },
      });
    }

    for (const kneeler of stAndrewsKirkRig.kneelers) {
      interactions.registerInteractableObject(kneeler.group, {
        id: kneeler.id,
        kind: 'bench',
        label: kneeler.label,
        openPrompt: 'Kneel at Rail',
        isActive: true,
        radiusMeters: 2.3,
        worldAnchor: kneeler.worldAnchor,
        onInteract: () => {
          hooks.enterBenchView(kneeler, 'kneeler', 'Rise');
          return {
            handled: true,
            id: kneeler.id,
            kind: 'bench',
            message: `Kneeling at ${kneeler.label}`,
          };
        },
      });
    }

    const organ = stAndrewsKirkRig.pipeOrgan;
    interactions.registerInteractableObject(organ.organGroup, {
      id: organ.id,
      kind: 'organ',
      label: organ.label,
      openPrompt: 'Play Pipe Organ',
      isActive: true,
      radiusMeters: 3.4,
      worldAnchor: organ.worldAnchor,
      onInteract: () => {
        hooks.onOpenOrganConsole?.(organ);
        return {
          handled: true,
          id: organ.id,
          kind: 'organ',
          message: `Playing ${organ.label}`,
        };
      },
    });

    const pulpitPlaque = stAndrewsKirkRig.pulpitPlaque;
    interactions.registerInteractableObject(pulpitPlaque.group, {
      id: pulpitPlaque.id,
      kind: 'plaque',
      label: pulpitPlaque.title,
      openPrompt: 'Inspect Pulpit',
      isActive: true,
      radiusMeters: 3.0,
      worldAnchor: pulpitPlaque.worldAnchor,
      onInteract: () => {
        hooks.onOpenHeritagePlaque?.(pulpitPlaque);
        return {
          handled: true,
          id: pulpitPlaque.id,
          kind: 'plaque',
          message: `${pulpitPlaque.title} — ${pulpitPlaque.eraBadge}`,
        };
      },
    });

    const belfry = stAndrewsKirkRig.belfryStair;
    interactions.registerInteractableObject(belfry.triggerGroup, {
      id: belfry.id,
      kind: 'stair',
      label: belfry.label,
      openPrompt: 'Climb to Belfry',
      isActive: true,
      radiusMeters: 3.4,
      worldAnchor: belfry.worldAnchor,
      onInteract: () => {
        hooks.enterStAndrewsBelfryView(belfry);
        return {
          handled: true,
          id: belfry.id,
          kind: 'stair',
          message: 'Belfry Chamber · 20.1 m (walk freely or climb stairs)',
        };
      },
    });

    const td = stAndrewsKirkRig.towerDoor;
    registerYAxisDoorGroup(interactions, td, {
      openPrompt: 'Open Tower Door',
      closePrompt: 'Close Tower Door',
      radiusMeters: 3.4,
      speedRadPerSec: 2.2,
    });

    const bellInt = stAndrewsKirkRig.bellInteract;
    interactions.registerInteractableObject(bellInt.group, {
      id: bellInt.id,
      kind: 'bell',
      label: bellInt.label,
      openPrompt: 'Ring 1868 Bronze Bell',
      isActive: true,
      radiusMeters: 3.4,
      worldAnchor: bellInt.worldAnchor,
      onInteract: () => {
        hooks.bellsAudio.ringBell('north_bourdon');
        belfry.triggerStrike();
        return {
          handled: true,
          id: bellInt.id,
          kind: 'bell',
          message: 'Ringing 1868 Bronze Belfry Bell',
        };
      },
    });

    const downTrig = stAndrewsKirkRig.belfryDownTrigger;
    interactions.registerInteractableObject(downTrig.group, {
      id: downTrig.id,
      kind: 'stair',
      label: downTrig.label,
      openPrompt: 'Descend to East Lawn',
      isActive: true,
      radiusMeters: 2.6,
      worldAnchor: downTrig.worldAnchor,
      onInteract: () => {
        const ret = belfry.groundReturnWorldPos;
        const retYaw = Math.atan2(-(ret.x - belfry.worldAnchor.x), -(ret.z - belfry.worldAnchor.z));
        const retElev = nav.stAndrewsKirkFrame
          ? sampleStAndrewsElevation(ret.x, ret.z, nav.stAndrewsKirkFrame, 0)
          : 0;
        hooks.explorer.resetPosition(ret.x, ret.z, retYaw, retElev);
        hooks.cameraController.setMode('thirdPerson');
        hooks.cameraController.resetThirdPersonBehind(retYaw, 0.24, 6.2);
        hooks.clearActiveBelfrySource();
        hooks.clearViewpointOverlay();
        return {
          handled: true,
          id: downTrig.id,
          kind: 'stair',
          message: 'Returned to East Lawn',
        };
      },
    });
  }

  // Empress Market Doors, Shutters, Electricals, Stalls, Courtyard
  const empressRig = heritageShowcase.getEmpressInteractiveRig();
  if (empressRig) {
    for (const gate of [empressRig.frontGate, empressRig.courtyardGate]) {
      interactions.registerMultiLeafHingeDoor(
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
      registerYAxisDoorGroup(
        interactions,
        { ...portalDoor, defaultOpen: true },
        {
          openPrompt: 'Open Door',
          closePrompt: 'Close Door',
          radiusMeters: 4.2,
          speedRadPerSec: 2.5,
        },
      );
    }

    for (const shutter of empressRig.courtyardShutters) {
      physicsModule.world.register({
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
      interactions.registerMultiLeafHingeDoor(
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
      interactions.registerMultiLeafHingeDoor(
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
      const savedLights = interactions.registerInteractableObject(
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

      const savedFans = interactions.registerInteractableObject(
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
      interactions.registerInteractableObject(stall.group, {
        id: stall.id,
        kind: 'stall',
        label: `${stall.tradeName} (${stall.stallNumber})`,
        openPrompt: 'Open Ledger',
        isActive: true,
        radiusMeters: 3.1,
        worldAnchor: stall.worldAnchor,
        onInteract: () => {
          hooks.onOpenStallLedger?.(stall);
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

    const savedSwitch = interactions.registerInteractableObject(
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

    for (const bench of empressRig.benches) {
      interactions.registerInteractableObject(bench.group, {
        id: bench.id,
        kind: 'bench',
        label: bench.label,
        openPrompt: 'Sit on Bench',
        isActive: true,
        radiusMeters: 2.9,
        worldAnchor: bench.worldAnchor,
        onInteract: () => {
          hooks.enterBenchView(bench);
          return {
            handled: true,
            id: bench.id,
            kind: 'bench',
            message: `Seated on ${bench.label} overlooking the fountain`,
          };
        },
      });
    }

    registerPlaqueList(
      interactions,
      empressRig.plaques,
      'Read Plaque',
      2.8,
      hooks.onOpenHeritagePlaque,
    );

    const savedFountainValve = interactions.registerInteractableObject(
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

    const towerStair = empressRig.towerStair;
    interactions.registerInteractableObject(towerStair.stairGroup, {
      id: towerStair.id,
      kind: 'stair',
      label: towerStair.label,
      openPrompt: 'Ascend Clock Tower',
      isActive: true,
      radiusMeters: 3.1,
      worldAnchor: towerStair.bottomAnchor,
      onInteract: () => {
        hooks.enterTowerGalleryView(towerStair);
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
      interactions.registerInteractableObject(topTriggerGroup, {
        id: 'empress_tower_stair_down',
        kind: 'stair',
        label: 'Clock Tower Vestibule Terrace',
        openPrompt: 'Descend to Courtyard',
        isActive: true,
        radiusMeters: 3.0,
        worldAnchor: towerStair.topAnchor,
        onInteract: () => {
          hooks.exitViewpoint();
          hooks.explorer.resetPosition(
            towerStair.groundReturnWorldPos.x,
            towerStair.groundReturnWorldPos.z,
            0,
            towerStair.groundReturnWorldPos.y,
          );
          hooks.cameraController.setMode('thirdPerson');
          hooks.cameraController.resetThirdPersonBehind(0, 0.28, 6.8);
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
}

export function getLandmarkClimbMovementScale(
  x: number,
  z: number,
  curExplorerY: number,
  nav: LandmarkNavigationState,
): { scale: number; disableSprint: boolean } {
  const isEmpressStairClimb =
    nav.empressMarketFrame !== null &&
    isOnEmpressSpiralStairClimb(x, z, curExplorerY, nav.empressMarketFrame);
  if (isEmpressStairClimb) {
    return { scale: 0.38, disableSprint: true };
  }
  const isStAndrewsStairClimb =
    nav.stAndrewsKirkFrame !== null &&
    isOnStAndrewsTowerStairClimb(x, z, curExplorerY, nav.stAndrewsKirkFrame);
  if (isStAndrewsStairClimb) {
    return { scale: 0.42, disableSprint: true };
  }
  return { scale: 1, disableSprint: false };
}

export function resolveElevatedLandmarkPosition(
  x: number,
  z: number,
  elev: number,
  nav: LandmarkNavigationState,
): { x: number; z: number } | null {
  if (nav.empressMarketFrame) {
    const elevatedPos = resolveEmpressMarketElevatedPosition(x, z, elev, nav.empressMarketFrame);
    if (elevatedPos !== null && elev > 1.05) {
      return elevatedPos;
    }
  }
  if (nav.stAndrewsKirkFrame) {
    const saElevatedPos = resolveStAndrewsTowerElevatedPosition(x, z, elev, nav.stAndrewsKirkFrame);
    if (saElevatedPos !== null && elev > 1.45) {
      return saElevatedPos;
    }
  }
  return null;
}

export function sampleAllLandmarkElevations(
  x: number,
  z: number,
  curExplorerY: number,
  nav: LandmarkNavigationState,
): number {
  const ctkY = nav.christTheKingFrame
    ? sampleChristTheKingElevation(x, z, nav.christTheKingFrame)
    : 0;
  const catY = nav.stPatricksCathedralFrame
    ? sampleStPatricksCathedralElevation(x, z, curExplorerY, nav.stPatricksCathedralFrame)
    : 0;
  const empY = nav.empressMarketFrame
    ? sampleEmpressMarketElevation(x, z, curExplorerY, nav.empressMarketFrame)
    : 0;
  const saY = nav.stAndrewsKirkFrame
    ? sampleStAndrewsElevation(x, z, nav.stAndrewsKirkFrame, curExplorerY)
    : 0;
  const parishY =
    nav.stPatricksParishBuildings.length > 0
      ? sampleStPatricksParishElevation(
          x,
          z,
          nav.stPatricksParishBuildings,
          nav.stPatricksCourtyardTarget,
        )
      : 0;
  const gadhiallyY = nav.gadhiallyBuilding
    ? sampleGadhiallyElevation(x, z, nav.gadhiallyBuilding, nav.gadhiallyDoors)
    : 0;
  const rainbowY = nav.rainbowBuilding
    ? sampleRainbowElevation(x, z, nav.rainbowBuilding, nav.rainbowDoors)
    : 0;
  const empressViewY = nav.empressViewBuilding
    ? sampleEmpressViewElevation(x, z, nav.empressViewBuilding, nav.empressViewDoors)
    : 0;
  const noorBhoyY = nav.noorBhoyBuilding
    ? sampleNoorBhoyElevation(x, z, nav.noorBhoyBuilding, nav.noorBhoyDoors)
    : 0;
  const kdaY = nav.kdaBuilding
    ? sampleKdaElevation(x, z, nav.kdaBuilding, nav.kdaDoors)
    : 0;
  const stateLifeY = nav.stateLifeBuilding
    ? sampleStateLifeElevation(x, z, nav.stateLifeBuilding, nav.stateLifeDoors)
    : 0;
  return Math.max(
    ctkY,
    catY,
    empY,
    saY,
    parishY,
    gadhiallyY,
    rainbowY,
    empressViewY,
    noorBhoyY,
    kdaY,
    stateLifeY,
  );
}
