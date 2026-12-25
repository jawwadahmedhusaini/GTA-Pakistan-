export type InteractableKind =
  | 'gate'
  | 'door'
  | 'shutter'
  | 'window'
  | 'bench'
  | 'stall'
  | 'switch'
  | 'plaque'
  | 'stair'
  | 'organ'
  | 'bell';

export interface WorldPoint3D {
  x: number;
  y: number;
  z: number;
}

export interface InteractionActionResult {
  handled: boolean;
  id: string;
  kind: InteractableKind;
  message?: string;
  nextOpen?: boolean;
  nextActive?: boolean;
}

export interface InteractableRecord {
  id: string;
  kind: InteractableKind;
  label: string;
  /** Default action verb shown when closed/inactive (e.g. "Open Gate", "Sit on Bench"). */
  openPrompt: string;
  /** Optional action verb shown when already open/active (e.g. "Close Gate", "Stand Up"). */
  closePrompt?: string;
  buildingId?: string;
  isOpen?: boolean;
  isActive?: boolean;
  /** Distance (meters) within which the player sees a proximity prompt. */
  radiusMeters: number;
  worldAnchor: WorldPoint3D;
  /** Linked dynamic collision volume ID toggled active=!isOpen when a gate/door/shutter swings. */
  colliderId?: string;
  metadata?: Record<string, unknown>;
  /** Custom action handler for stalls, benches, stairs, plaques, or custom doors. */
  onInteract?: (record: InteractableRecord) => InteractionActionResult | void;
}

export interface InteractionFocusSnapshot {
  id: string;
  kind: InteractableKind;
  label: string;
  promptAction: string;
  isOpen: boolean;
  isActive: boolean;
  distanceMeters: number;
}

export interface InteractionFeedbackToast {
  id: number;
  message: string;
  kind: InteractableKind;
  timestampMs: number;
}

export interface PersistedWorldInteractionState {
  version: 1;
  doors: Record<string, boolean>;
  switches: Record<string, boolean>;
}

export type DynamicColliderToggleCallback = (colliderId: string, active: boolean) => void;

export interface HingeAxisTarget {
  axis: 'x' | 'y' | 'z';
  closedAngleRad: number;
  openAngleRad: number;
  currentAngleRad: number;
  speedRadPerSec: number;
}
