import * as THREE from 'three';
import type { CathedralBellsAudioEngine } from '../audio/CathedralBellsAudio';
import type {
  EmpressBenchRig,
  EmpressTowerStairRig,
} from '../buildings/heritage/EmpressMarketCourtyardBuilder';
import type { HeritageShowcaseRenderer } from '../buildings/heritage/HeritageShowcaseRenderer';
import {
  sampleStAndrewsElevation,
  ST_ANDREWS_TOWER_STAIR_SPEC,
  stAndrewsWorldToLocal,
} from '../buildings/heritage/stAndrewsColliders';
import {
  sampleChristTheKingElevation,
  sampleStPatricksCathedralElevation,
} from '../buildings/heritage/stPatricksColliders';
import type { StPatricksSpireStairRig } from '../buildings/heritage/StPatricksBelfryBuilder';
import type {
  StPatricksInteriorSeatRig,
  StPatricksOrganLoftStairRig,
  StPatricksPipeOrganRig,
} from '../buildings/heritage/StPatricksInteriorPropsBuilder';
import type { StAndrewsBelfryBellRig } from '../buildings/heritage/StAndrewsPropsBuilder';
import type { WorldInteractionController } from '../interaction/WorldInteractionController';
import type { CameraController } from '../player/CameraController';
import type { ExplorerRig } from '../player/ExplorerRig';
import {
  createViewpointCameraState,
  DEFAULT_CAMERA_FOV,
  stepViewpointMovement,
  type ViewpointCameraState,
} from '../player/viewpointCamera';
import type { ActiveViewpointInfo } from '../ui/ViewpointOverlayBar';
import type { LandmarkNavigationState } from './landmarkWiring';

const _tempExplorerPos = new THREE.Vector3();

export interface ActiveViewpointSession {
  info: ActiveViewpointInfo;
  camState: ViewpointCameraState;
  returnPos: { x: number; z: number; yaw: number };
}

export interface ViewpointDirectorContext {
  heritageShowcase: HeritageShowcaseRenderer;
  explorer: ExplorerRig;
  cameraController: CameraController;
  interactions: WorldInteractionController;
  bellsAudio: CathedralBellsAudioEngine;
  getNavState: () => LandmarkNavigationState;
  onViewpointChange?: (viewpoint: ActiveViewpointInfo | null) => void;
  onOpenOrganConsole?: (organ: StPatricksPipeOrganRig) => void;
}

/**
 * Manages seated bench/pew viewpoints, organ loft & spire overlooks, elevated tower decks,
 * organ/bell audio hooks, and debug inspect camera overrides.
 */
export class ViewpointDirector {
  private readonly ctx: ViewpointDirectorContext;
  private activeViewpoint: ActiveViewpointSession | null = null;
  private activeBelfrySource: 'stpat' | 'standrews' | null = null;

  constructor(ctx: ViewpointDirectorContext) {
    this.ctx = ctx;
  }

  public getActiveSession(): ActiveViewpointSession | null {
    return this.activeViewpoint;
  }

  public getActiveCamState(): ViewpointCameraState | null {
    return this.activeViewpoint ? this.activeViewpoint.camState : null;
  }

  public clearActiveBelfrySource(): void {
    this.activeBelfrySource = null;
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
    this.ctx.interactions.store.setFocus(null);
    this.ctx.onViewpointChange?.(this.activeViewpoint.info);
  }

  public enterTowerGalleryView(towerStair: EmpressTowerStairRig): void {
    const dx = towerStair.galleryLookAtWorldPos.x - towerStair.galleryWorldPos.x;
    const dz = towerStair.galleryLookAtWorldPos.z - towerStair.galleryWorldPos.z;
    const lookYaw = Math.atan2(-dx, -dz);

    const terraceY = towerStair.galleryWorldPos.y - 1.55;
    this.ctx.explorer.resetPosition(
      towerStair.galleryWorldPos.x,
      towerStair.galleryWorldPos.z,
      lookYaw,
      terraceY,
    );
    this.ctx.cameraController.setMode('thirdPerson');
    this.ctx.cameraController.resetThirdPersonBehind(lookYaw, 0.28, 6.8);
    this.activeViewpoint = null;
    this.ctx.interactions.store.setFocus(null);
    this.ctx.onViewpointChange?.(null);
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
    this.ctx.interactions.store.setFocus(null);
    this.ctx.onViewpointChange?.(this.activeViewpoint.info);
  }

  public enterSpireOverlookView(stair: StPatricksSpireStairRig): void {
    this.activeBelfrySource = 'stpat';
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
    this.ctx.interactions.store.setFocus(null);
    this.ctx.onViewpointChange?.(this.activeViewpoint.info);
  }

  public enterStAndrewsBelfryView(belfry: StAndrewsBelfryBellRig): void {
    const dx = belfry.overlookLookAtWorldPos.x - belfry.overlookWorldPos.x;
    const dz = belfry.overlookLookAtWorldPos.z - belfry.overlookWorldPos.z;
    const lookYaw = Math.atan2(-dx, -dz);

    this.ctx.explorer.resetPosition(
      belfry.overlookWorldPos.x,
      belfry.overlookWorldPos.z,
      lookYaw,
      ST_ANDREWS_TOWER_STAIR_SPEC.belfryDeckY,
    );
    this.ctx.cameraController.setMode('thirdPerson');
    this.ctx.cameraController.resetThirdPersonBehind(lookYaw, 0.22, 4.2);
    this.activeBelfrySource = null;
    this.activeViewpoint = null;
    this.ctx.interactions.store.setFocus(null);
    this.ctx.onViewpointChange?.(null);
  }

  public openActiveCathedralOrgan(): boolean {
    const organ = this.ctx.heritageShowcase.getStPatricksCathedralRig()?.interior?.pipeOrgan;
    if (!organ) return false;
    this.ctx.onOpenOrganConsole?.(organ);
    return true;
  }

  public setOrganVoiceActivity(level: number): void {
    const organ = this.ctx.heritageShowcase.getStPatricksCathedralRig()?.interior?.pipeOrgan;
    organ?.setVoiceActivity(level);
    const saOrgan = this.ctx.heritageShowcase.getStAndrewsKirkRig()?.pipeOrgan;
    saOrgan?.setVoiceActivity(level);
    const parishPiano = this.ctx.heritageShowcase.getStPatricksParishRig()?.choirPiano;
    parishPiano?.setVoiceActivity(level);
  }

  public ringCathedralTwinPeal(): boolean {
    const nav = this.ctx.getNavState();
    let inStAndrewsBelfry = this.activeBelfrySource === 'standrews';
    if (!inStAndrewsBelfry && nav.stAndrewsKirkFrame) {
      this.ctx.explorer.getPosition(_tempExplorerPos);
      if (_tempExplorerPos.y >= ST_ANDREWS_TOWER_STAIR_SPEC.belfryDeckY - 1.1) {
        const local = stAndrewsWorldToLocal(
          _tempExplorerPos.x,
          _tempExplorerPos.z,
          nav.stAndrewsKirkFrame,
        );
        if (
          Math.hypot(
            local.u - ST_ANDREWS_TOWER_STAIR_SPEC.centerU,
            local.v - ST_ANDREWS_TOWER_STAIR_SPEC.centerV,
          ) <= 3.5
        ) {
          inStAndrewsBelfry = true;
        }
      }
    }
    if (inStAndrewsBelfry) {
      const saBelfry = this.ctx.heritageShowcase.getStAndrewsKirkRig()?.belfryStair;
      if (!saBelfry) return false;
      this.ctx.bellsAudio.ringBell('north_bourdon');
      saBelfry.triggerStrike();
      return true;
    }
    const belfry = this.ctx.heritageShowcase.getStPatricksCathedralRig()?.belfry;
    if (!belfry) return false;
    this.ctx.bellsAudio.ringTwinPeal((bellId) => {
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
    this.activeBelfrySource = null;
    const camera = this.ctx.cameraController.camera;
    if (Math.abs(camera.fov - DEFAULT_CAMERA_FOV) > 0.01) {
      camera.fov = DEFAULT_CAMERA_FOV;
      camera.updateProjectionMatrix();
    }
    const nav = this.ctx.getNavState();
    const ctkElev = nav.christTheKingFrame
      ? sampleChristTheKingElevation(ret.x, ret.z, nav.christTheKingFrame)
      : 0;
    const catElev = nav.stPatricksCathedralFrame
      ? sampleStPatricksCathedralElevation(ret.x, ret.z, 0, nav.stPatricksCathedralFrame)
      : 0;
    const saElev = nav.stAndrewsKirkFrame
      ? sampleStAndrewsElevation(ret.x, ret.z, nav.stAndrewsKirkFrame)
      : 0;
    const retElev =
      nav.christTheKingFrame || nav.stPatricksCathedralFrame || nav.stAndrewsKirkFrame
        ? Math.max(ctkElev, catElev, saElev)
        : undefined;
    this.ctx.explorer.resetPosition(ret.x, ret.z, ret.yaw, retElev);
    if (this.ctx.cameraController.getMode() === 'thirdPerson') {
      this.ctx.cameraController.resetThirdPersonBehind(ret.yaw);
    }
    this.ctx.onViewpointChange?.(null);
  }

  public stepActiveViewpoint(
    input: { forward: number; strafe: number; upDown: number; sprint: boolean },
    dt: number,
  ): { anchorX: number; anchorZ: number; lookTarget: THREE.Vector3 } | null {
    if (!this.activeViewpoint) return null;
    const stepped = stepViewpointMovement(this.activeViewpoint.camState, input, dt);
    return {
      anchorX: this.activeViewpoint.camState.camPos.x,
      anchorZ: this.activeViewpoint.camState.camPos.z,
      lookTarget: stepped.lookTarget,
    };
  }

  public applyActiveViewpointCamera(lookTarget: THREE.Vector3): void {
    if (!this.activeViewpoint) return;
    this.ctx.interactions.store.setFocus(null);
    const camera = this.ctx.cameraController.camera;
    camera.position.copy(this.activeViewpoint.camState.camPos);
    camera.lookAt(lookTarget);
    if (Math.abs(camera.fov - this.activeViewpoint.camState.fov) > 0.02) {
      camera.fov = this.activeViewpoint.camState.fov;
      camera.updateProjectionMatrix();
    }
  }
}
