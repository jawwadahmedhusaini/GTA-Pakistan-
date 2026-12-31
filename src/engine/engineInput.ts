import * as THREE from 'three';
import { pickProcessedFeatureAtPoint } from '../map/spatialPicking';
import type { ProcessedMapDataset } from '../map/geospatialTypes';
import type { SelectedSurveyFeature, SurveyLayerVisibility } from '../map/surveyTypes';
import type { CameraController } from '../player/CameraController';
import type { ExplorerRig } from '../player/ExplorerRig';
import {
  applyViewpointLookDelta,
  applyViewpointZoomDelta,
  panViewpointByScreenDelta,
  type ViewpointCameraState,
} from '../player/viewpointCamera';
import type { WorldInteractionController } from '../interaction/WorldInteractionController';

const _explorerPos = new THREE.Vector3();
const _ndcPointer = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _groundHit = new THREE.Vector3();
const _pickRaycaster = new THREE.Raycaster();

export interface EngineInputContext {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  cameraController: CameraController;
  explorer: ExplorerRig;
  interactions: WorldInteractionController;
  isDisposed: () => boolean;
  isPlaying: () => boolean;
  isUiModalActive: () => boolean;
  getCameraSensitivity: () => number;
  getActiveViewpointCamState: () => ViewpointCameraState | null;
  getProcessedDataset: () => ProcessedMapDataset | null;
  getSurveyLayers: () => SurveyLayerVisibility;
  onResize: (width: number, height: number) => void;
  onContextLostChange: (lost: boolean) => void;
  onToggleCameraView: () => void;
  onToggleSurveyMode: () => void;
  onSelectSurveyFeature: (selection: SelectedSurveyFeature | null) => void;
}

/**
 * Manages keyboard, mouse, touch, pinch-zoom, resize, and WebGL context events
 * for the open-world canvas viewport.
 */
export class EngineInputController {
  private readonly ctx: EngineInputContext;
  private resizeObserver: ResizeObserver | null = null;

  private readonly keysDown = new Set<string>();
  private readonly activeCanvasPointers = new Map<number, { x: number; y: number }>();
  private primaryPointerId: number | null = null;
  private isDraggingLook = false;
  private activePointerButton = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerTravelPx = 0;
  private lastPinchDistance: number | null = null;
  private virtualMoveForward = 0;
  private virtualMoveStrafe = 0;
  private virtualSprint = false;

  constructor(ctx: EngineInputContext) {
    this.ctx = ctx;
  }

  public bind(): void {
    const { container, canvas } = this.ctx;
    this.resizeObserver = new ResizeObserver(() => {
      if (this.ctx.isDisposed()) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      this.ctx.onResize(w, h);
    });
    this.resizeObserver.observe(container);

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

  public dispose(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const { canvas } = this.ctx;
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
  }

  public setVirtualMoveInput(forward: number, strafe: number): void {
    this.virtualMoveForward = THREE.MathUtils.clamp(forward, -1, 1);
    this.virtualMoveStrafe = THREE.MathUtils.clamp(strafe, -1, 1);
  }

  public setVirtualSprint(active: boolean): void {
    this.virtualSprint = active;
  }

  public clearAllTransientInputs(): void {
    this.keysDown.clear();
    this.activeCanvasPointers.clear();
    this.primaryPointerId = null;
    this.isDraggingLook = false;
    this.lastPinchDistance = null;
    this.virtualMoveForward = 0;
    this.virtualMoveStrafe = 0;
  }

  public resetVirtualSprint(): void {
    this.virtualSprint = false;
  }

  public sampleMovementAxes(): {
    forward: number;
    strafe: number;
    sprint: boolean;
    upDown: number;
  } {
    const kbForward =
      (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
      (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
    const kbStrafe =
      (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
      (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);
    const upDown =
      (this.keysDown.has('Space') || this.keysDown.has('KeyR') ? 1 : 0) -
      (this.keysDown.has('KeyC') || this.keysDown.has('KeyF') ? 1 : 0);
    const sprint =
      this.virtualSprint ||
      this.keysDown.has('ShiftLeft') ||
      this.keysDown.has('ShiftRight');

    return {
      forward: THREE.MathUtils.clamp(kbForward + this.virtualMoveForward, -1, 1),
      strafe: THREE.MathUtils.clamp(kbStrafe + this.virtualMoveStrafe, -1, 1),
      sprint,
      upDown,
    };
  }

  private handleContextMenu = (event: MouseEvent): void => {
    if (this.ctx.cameraController.getMode() === 'overhead') {
      event.preventDefault();
    }
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.ctx.onContextLostChange(true);
  };

  private handleContextRestored = (): void => {
    this.ctx.onContextLostChange(false);
  };

  private computeTwoPointerDistance(): number | null {
    if (this.activeCanvasPointers.size < 2) return null;
    const pts = Array.from(this.activeCanvasPointers.values());
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (!this.ctx.isPlaying()) return;
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 2) return;

    this.activeCanvasPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (this.activeCanvasPointers.size === 1) {
      this.primaryPointerId = event.pointerId;
      this.isDraggingLook = true;
      this.activePointerButton = event.button;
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
    if (!this.ctx.isPlaying()) return;
    if (!this.activeCanvasPointers.has(event.pointerId)) return;

    this.activeCanvasPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    const viewpointCam = this.ctx.getActiveViewpointCamState();
    if (this.activeCanvasPointers.size >= 2) {
      const nextDist = this.computeTwoPointerDistance();
      if (nextDist !== null && this.lastPinchDistance !== null) {
        const delta = this.lastPinchDistance - nextDist;
        if (viewpointCam) {
          applyViewpointZoomDelta(viewpointCam, delta * 2.2);
        } else {
          this.ctx.cameraController.applyZoomDelta(delta * 2.2);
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

    if (viewpointCam) {
      if (this.activePointerButton === 2 || event.shiftKey) {
        panViewpointByScreenDelta(viewpointCam, dx, dy);
      } else {
        applyViewpointLookDelta(
          viewpointCam,
          dx,
          dy,
          this.ctx.getCameraSensitivity(),
        );
      }
      return;
    }

    if (this.ctx.cameraController.getMode() === 'overhead') {
      if (this.activePointerButton === 0) {
        this.ctx.cameraController.panOverheadByScreenDelta(dx, dy);
      } else {
        this.ctx.cameraController.applyLookDelta(dx, dy);
      }
      return;
    }

    this.ctx.cameraController.applyLookDelta(dx, dy);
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
      this.ctx.isPlaying() &&
      !this.ctx.getActiveViewpointCamState()
    ) {
      if (this.ctx.cameraController.getMode() === 'overhead') {
        this.pickSurveyFeatureAtScreenPos(event.clientX, event.clientY);
      } else {
        this.ctx.explorer.getPosition(_explorerPos);
        this.ctx.interactions.pickAndTriggerAtScreenPos(
          event.clientX,
          event.clientY,
          this.ctx.cameraController.camera,
          this.ctx.canvas,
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
    const dataset = this.ctx.getProcessedDataset();
    if (!dataset) return;

    const rect = this.ctx.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    _ndcPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndcPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    _pickRaycaster.setFromCamera(_ndcPointer, this.ctx.cameraController.camera);
    const hit = _pickRaycaster.ray.intersectPlane(_groundPlane, _groundHit);
    if (!hit) return;

    const picked = pickProcessedFeatureAtPoint(
      dataset,
      hit.x,
      hit.z,
      this.ctx.getSurveyLayers(),
      this.ctx.cameraController.getOverheadAltitude(),
    );

    this.ctx.onSelectSurveyFeature(picked);
  }

  private handleWheel = (event: WheelEvent): void => {
    if (!this.ctx.isPlaying()) return;
    const viewpointCam = this.ctx.getActiveViewpointCamState();
    if (viewpointCam) {
      applyViewpointZoomDelta(viewpointCam, event.deltaY);
      return;
    }
    this.ctx.cameraController.applyZoomDelta(event.deltaY);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    if (this.ctx.isUiModalActive()) {
      return;
    }

    if (!this.ctx.getActiveViewpointCamState()) {
      if (event.code === 'KeyV' && !event.repeat && this.ctx.isPlaying()) {
        this.ctx.onToggleCameraView();
        return;
      }

      if (event.code === 'KeyM' && !event.repeat && this.ctx.isPlaying()) {
        this.ctx.onToggleSurveyMode();
        return;
      }

      if (event.code === 'KeyE' && !event.repeat && this.ctx.isPlaying()) {
        this.ctx.interactions.triggerFocused();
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
}
