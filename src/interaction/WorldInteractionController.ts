import * as THREE from 'three';
import type {
  DynamicColliderToggleCallback,
  HingeAxisTarget,
  InteractableRecord,
  InteractionActionResult,
  InteractionFeedbackToast,
  InteractionFocusSnapshot,
} from './interactionTypes';
import {
  resolveNearestFocusedInteractable,
  stepDampedHinge,
  WorldInteractionStore,
} from './WorldInteractionStore';

export interface WorldInteractionControllerCallbacks {
  onFocusChange?: (focus: InteractionFocusSnapshot | null) => void;
  onFeedback?: (toast: InteractionFeedbackToast) => void;
}

interface HingeBinding {
  id: string;
  pivot: THREE.Object3D;
  motion: HingeAxisTarget;
}

export interface HingeLeafConfig {
  pivot: THREE.Object3D;
  axis?: 'x' | 'y' | 'z';
  closedAngleRad: number;
  openAngleRad: number;
  speedRadPerSec?: number;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _centerNdc = new THREE.Vector2(0, 0);

/**
 * Runtime Three.js adapter connecting scene objects, hinge pivots, raycasting,
 * proximity focus, and dynamic collision callbacks to the pure WorldInteractionStore.
 */
export class WorldInteractionController {
  public readonly store: WorldInteractionStore;
  private readonly callbacks: WorldInteractionControllerCallbacks;
  private readonly hingeBindings: HingeBinding[] = [];
  private readonly targetMeshes: THREE.Object3D[] = [];
  private readonly meshToId = new WeakMap<THREE.Object3D, string>();
  private readonly unsubscribeStore: () => void;
  private feedbackCounter = 0;

  constructor(
    callbacks: WorldInteractionControllerCallbacks = {},
    store?: WorldInteractionStore,
  ) {
    this.callbacks = callbacks;
    this.store = store ?? new WorldInteractionStore();
    this.unsubscribeStore = this.store.subscribe(({ focus }) => {
      this.callbacks.onFocusChange?.(focus);
    });
  }

  public attachDynamicColliderHandler(cb: DynamicColliderToggleCallback | null): void {
    this.store.attachDynamicColliderHandler(cb);
  }

  public registerInteractableObject(
    object: THREE.Object3D,
    record: InteractableRecord,
  ): InteractableRecord {
    const saved = this.store.register(record);
    object.userData.interactableId = saved.id;
    object.traverse((child) => {
      this.meshToId.set(child, saved.id);
      if (child instanceof THREE.Mesh) {
        this.targetMeshes.push(child);
      }
    });
    if (!(object instanceof THREE.Mesh) && !this.targetMeshes.includes(object)) {
      this.targetMeshes.push(object);
    }
    return saved;
  }

  public registerHingeDoor(
    pivot: THREE.Object3D,
    record: InteractableRecord,
    config: {
      axis?: 'x' | 'y' | 'z';
      closedAngleRad: number;
      openAngleRad: number;
      speedRadPerSec?: number;
    },
  ): InteractableRecord {
    return this.registerMultiLeafHingeDoor(record, [{ pivot, ...config }]);
  }

  /**
   * Registers one or more synchronized hinge leaves (e.g. double wrought-iron gates
   * or double louvered shutters) linked to a single interactable ID and collider.
   */
  public registerMultiLeafHingeDoor(
    record: InteractableRecord,
    leaves: HingeLeafConfig[],
  ): InteractableRecord {
    const saved = this.store.register(record);
    for (const leaf of leaves) {
      leaf.pivot.userData.interactableId = saved.id;
      leaf.pivot.traverse((child) => {
        this.meshToId.set(child, saved.id);
        if (child instanceof THREE.Mesh) {
          this.targetMeshes.push(child);
        }
      });
      if (!(leaf.pivot instanceof THREE.Mesh) && !this.targetMeshes.includes(leaf.pivot)) {
        this.targetMeshes.push(leaf.pivot);
      }
      const axis = leaf.axis ?? 'y';
      const startAngle = saved.isOpen ? leaf.openAngleRad : leaf.closedAngleRad;
      leaf.pivot.rotation[axis] = startAngle;
      this.hingeBindings.push({
        id: saved.id,
        pivot: leaf.pivot,
        motion: {
          axis,
          closedAngleRad: leaf.closedAngleRad,
          openAngleRad: leaf.openAngleRad,
          currentAngleRad: startAngle,
          speedRadPerSec: leaf.speedRadPerSec ?? 2.8,
        },
      });
    }
    return saved;
  }

  public unregisterByPrefix(prefix: string): number {
    const removed = this.store.unregisterByPrefix(prefix);
    for (let i = this.hingeBindings.length - 1; i >= 0; i--) {
      if (this.hingeBindings[i].id.startsWith(prefix)) {
        this.hingeBindings.splice(i, 1);
      }
    }
    for (let i = this.targetMeshes.length - 1; i >= 0; i--) {
      const id = this.resolveInteractableId(this.targetMeshes[i]);
      if (id && id.startsWith(prefix)) {
        this.targetMeshes.splice(i, 1);
      }
    }
    return removed;
  }

  public getInteractableCount(): number {
    return this.store.getAll().length;
  }

  public getFocus(): InteractionFocusSnapshot | null {
    return this.store.getFocus();
  }

  /**
   * Advances damped hinge rotations and updates nearest/looked-at focus prompt.
   */
  public update(
    dt: number,
    playerPos: { x: number; y: number; z: number },
    camera?: THREE.Camera,
  ): void {
    for (const binding of this.hingeBindings) {
      const rec = this.store.get(binding.id);
      if (!rec) continue;
      const target = rec.isOpen ? binding.motion.openAngleRad : binding.motion.closedAngleRad;
      const next = stepDampedHinge(
        binding.motion.currentAngleRad,
        target,
        binding.motion.speedRadPerSec,
        dt,
      );
      if (next !== binding.motion.currentAngleRad) {
        binding.motion.currentAngleRad = next;
        binding.pivot.rotation[binding.motion.axis] = next;
      }
    }

    let rayHitId: string | null = null;
    let rayHitDist: number | null = null;
    if (camera && this.targetMeshes.length > 0) {
      _raycaster.setFromCamera(_centerNdc, camera);
      const hits = _raycaster.intersectObjects(this.targetMeshes, false);
      if (hits.length > 0 && hits[0].distance <= 12) {
        const hitId = this.resolveInteractableId(hits[0].object);
        if (hitId) {
          rayHitId = hitId;
          rayHitDist = hits[0].distance;
        }
      }
    }

    const focus = resolveNearestFocusedInteractable(
      playerPos,
      this.store.getAll(),
      rayHitId,
      rayHitDist,
    );
    this.store.setFocus(focus);
  }

  public triggerFocused(): InteractionActionResult | null {
    const focus = this.store.getFocus();
    if (!focus) return null;
    return this.triggerById(focus.id);
  }

  public triggerById(id: string): InteractionActionResult {
    const result = this.store.trigger(id);
    if (result.handled && result.message) {
      this.emitFeedback(result.message, result.kind);
    }
    return result;
  }

  public pickAndTriggerAtScreenPos(
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
    canvas: HTMLCanvasElement,
    playerPos?: { x: number; y: number; z: number },
  ): InteractionActionResult | null {
    if (this.targetMeshes.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, camera);
    const hits = _raycaster.intersectObjects(this.targetMeshes, false);
    if (hits.length === 0) return null;

    const hitId = this.resolveInteractableId(hits[0].object);
    if (!hitId) return null;

    const rec = this.store.get(hitId);
    if (!rec) return null;
    if (playerPos) {
      const dist = Math.hypot(
        playerPos.x - rec.worldAnchor.x,
        playerPos.y - rec.worldAnchor.y,
        playerPos.z - rec.worldAnchor.z,
      );
      if (dist > rec.radiusMeters + 6.5) {
        return null;
      }
    }
    return this.triggerById(hitId);
  }

  private emitFeedback(message: string, kind: InteractableRecord['kind']): void {
    this.feedbackCounter += 1;
    this.callbacks.onFeedback?.({
      id: this.feedbackCounter,
      message,
      kind,
      timestampMs: Date.now(),
    });
  }

  private resolveInteractableId(obj: THREE.Object3D): string | null {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      const mapped = this.meshToId.get(curr);
      if (mapped) return mapped;
      if (typeof curr.userData?.interactableId === 'string') {
        return curr.userData.interactableId;
      }
      curr = curr.parent;
    }
    return null;
  }

  public dispose(): void {
    this.unsubscribeStore();
    this.hingeBindings.length = 0;
    this.targetMeshes.length = 0;
  }
}
