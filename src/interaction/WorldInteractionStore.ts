import type {
  DynamicColliderToggleCallback,
  InteractableKind,
  InteractableRecord,
  InteractionActionResult,
  InteractionFocusSnapshot,
  PersistedWorldInteractionState,
  WorldPoint3D,
} from './interactionTypes';

export const WORLD_INTERACTION_STORAGE_KEY = 'karachi_open_world_interactions_v1';

const HINGE_LIKE_KINDS = new Set<InteractableKind>(['gate', 'door', 'shutter', 'window']);

export function isOpenableKind(kind: InteractableKind): boolean {
  return HINGE_LIKE_KINDS.has(kind);
}

/**
 * Pure damped linear-angular stepper used by hinged doors, wrought-iron gates,
 * rolling/folding shutters, and casement windows. Guarantees exact convergence
 * without overshoot or micro-jitter.
 */
export function stepDampedHinge(
  currentRad: number,
  targetRad: number,
  speedRadPerSec: number,
  dt: number,
): number {
  const safeDt = Math.max(0, dt);
  const diff = targetRad - currentRad;
  if (Math.abs(diff) <= 0.002) {
    return targetRad;
  }
  const maxStep = Math.max(0.05, speedRadPerSec) * safeDt;
  if (Math.abs(diff) <= maxStep) {
    return targetRad;
  }
  return currentRad + Math.sign(diff) * maxStep;
}

export function resolvePromptAction(record: InteractableRecord): string {
  if (isOpenableKind(record.kind)) {
    return record.isOpen
      ? (record.closePrompt ?? `Close ${capitalize(record.kind)}`)
      : record.openPrompt;
  }
  if (record.kind === 'switch') {
    return record.isActive
      ? (record.closePrompt ?? 'Turn Off')
      : record.openPrompt;
  }
  if (record.kind === 'bench' && record.isActive) {
    return record.closePrompt ?? 'Stand Up';
  }
  return record.openPrompt;
}

function capitalize(str: string): string {
  return str.length > 0 ? str[0].toUpperCase() + str.slice(1) : str;
}

export function serializeInteractionState(
  records: Iterable<InteractableRecord>,
): PersistedWorldInteractionState {
  const doors: Record<string, boolean> = {};
  const switches: Record<string, boolean> = {};
  for (const rec of records) {
    if (isOpenableKind(rec.kind) && typeof rec.isOpen === 'boolean') {
      doors[rec.id] = rec.isOpen;
    } else if (rec.kind === 'switch' && typeof rec.isActive === 'boolean') {
      switches[rec.id] = rec.isActive;
    }
  }
  return { version: 1, doors, switches };
}

export function parsePersistedInteractionState(
  raw: string | null | undefined,
): PersistedWorldInteractionState {
  const empty: PersistedWorldInteractionState = {
    version: 1,
    doors: {},
    switches: {},
  };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedWorldInteractionState>;
    if (!parsed || parsed.version !== 1) return empty;
    const doors: Record<string, boolean> = {};
    const switches: Record<string, boolean> = {};
    if (parsed.doors && typeof parsed.doors === 'object') {
      for (const [k, v] of Object.entries(parsed.doors)) {
        if (typeof v === 'boolean') doors[k] = v;
      }
    }
    if (parsed.switches && typeof parsed.switches === 'object') {
      for (const [k, v] of Object.entries(parsed.switches)) {
        if (typeof v === 'boolean') switches[k] = v;
      }
    }
    return { version: 1, doors, switches };
  } catch {
    return empty;
  }
}

export function computeDistance3D(a: WorldPoint3D, b: WorldPoint3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Resolves which interactable should show in the player's action HUD.
 * Direct raycast targets receive a small priority reach bonus (+1.75m) so
 * pointing straight at a shutter, bench, or stall always wins cleanly.
 */
export function resolveNearestFocusedInteractable(
  playerPos: WorldPoint3D,
  records: Iterable<InteractableRecord>,
  rayHitId: string | null = null,
  rayHitDistance: number | null = null,
): InteractionFocusSnapshot | null {
  let rayCandidate: InteractionFocusSnapshot | null = null;
  let bestNearest: InteractionFocusSnapshot | null = null;

  for (const rec of records) {
    const dist = computeDistance3D(playerPos, rec.worldAnchor);
    if (rayHitId && rec.id === rayHitId) {
      const effectiveDist = rayHitDistance !== null ? Math.min(dist, rayHitDistance) : dist;
      if (effectiveDist <= rec.radiusMeters + 1.75) {
        rayCandidate = {
          id: rec.id,
          kind: rec.kind,
          label: rec.label,
          promptAction: resolvePromptAction(rec),
          isOpen: Boolean(rec.isOpen),
          isActive: Boolean(rec.isActive),
          distanceMeters: Number(dist.toFixed(2)),
        };
      }
    }

    if (dist <= rec.radiusMeters) {
      if (!bestNearest || dist < bestNearest.distanceMeters) {
        bestNearest = {
          id: rec.id,
          kind: rec.kind,
          label: rec.label,
          promptAction: resolvePromptAction(rec),
          isOpen: Boolean(rec.isOpen),
          isActive: Boolean(rec.isActive),
          distanceMeters: Number(dist.toFixed(2)),
        };
      }
    }
  }

  return rayCandidate ?? bestNearest;
}

export type InteractionStoreListener = (state: {
  focus: InteractionFocusSnapshot | null;
  changedId?: string;
}) => void;

export class WorldInteractionStore {
  private readonly records = new Map<string, InteractableRecord>();
  private readonly listeners = new Set<InteractionStoreListener>();
  private colliderHandler: DynamicColliderToggleCallback | null = null;
  private persisted: PersistedWorldInteractionState = {
    version: 1,
    doors: {},
    switches: {},
  };
  private currentFocus: InteractionFocusSnapshot | null = null;
  private storageKey: string;

  constructor(storageKey: string = WORLD_INTERACTION_STORAGE_KEY) {
    this.storageKey = storageKey;
    this.hydrateFromStorage();
  }

  public attachDynamicColliderHandler(cb: DynamicColliderToggleCallback | null): void {
    this.colliderHandler = cb;
    if (!cb) return;
    for (const rec of this.records.values()) {
      if (rec.colliderId && isOpenableKind(rec.kind)) {
        cb(rec.colliderId, !rec.isOpen);
      }
    }
  }

  public register(record: InteractableRecord): InteractableRecord {
    const next: InteractableRecord = { ...record };
    if (isOpenableKind(next.kind)) {
      const saved = this.persisted.doors[next.id];
      next.isOpen = typeof saved === 'boolean' ? saved : Boolean(next.isOpen);
      if (next.colliderId && this.colliderHandler) {
        this.colliderHandler(next.colliderId, !next.isOpen);
      }
    } else if (next.kind === 'switch') {
      const saved = this.persisted.switches[next.id];
      next.isActive = typeof saved === 'boolean' ? saved : Boolean(next.isActive);
    } else {
      next.isActive = Boolean(next.isActive);
      next.isOpen = Boolean(next.isOpen);
    }
    this.records.set(next.id, next);
    return next;
  }

  public unregister(id: string): boolean {
    const deleted = this.records.delete(id);
    if (this.currentFocus?.id === id) {
      this.setFocus(null);
    }
    return deleted;
  }

  public unregisterByPrefix(prefix: string): number {
    let removed = 0;
    for (const id of Array.from(this.records.keys())) {
      if (id.startsWith(prefix)) {
        this.records.delete(id);
        removed++;
      }
    }
    if (this.currentFocus && this.currentFocus.id.startsWith(prefix)) {
      this.setFocus(null);
    }
    return removed;
  }

  public clear(): void {
    this.records.clear();
    this.setFocus(null);
  }

  public get(id: string): InteractableRecord | undefined {
    return this.records.get(id);
  }

  public getAll(): InteractableRecord[] {
    return Array.from(this.records.values());
  }

  public getFocus(): InteractionFocusSnapshot | null {
    return this.currentFocus;
  }

  public setFocus(next: InteractionFocusSnapshot | null): boolean {
    const prev = this.currentFocus;
    const same =
      prev === null && next === null
        ? true
        : prev !== null &&
          next !== null &&
          prev.id === next.id &&
          prev.promptAction === next.promptAction &&
          prev.isOpen === next.isOpen &&
          prev.isActive === next.isActive;
    if (same) return false;
    this.currentFocus = next;
    this.emit();
    return true;
  }

  public setOpenState(id: string, isOpen: boolean, persist: boolean = true): boolean {
    const rec = this.records.get(id);
    if (!rec || !isOpenableKind(rec.kind)) return false;
    rec.isOpen = isOpen;
    this.persisted.doors[id] = isOpen;
    if (rec.colliderId && this.colliderHandler) {
      this.colliderHandler(rec.colliderId, !isOpen);
    }
    if (this.currentFocus?.id === id) {
      this.currentFocus = {
        ...this.currentFocus,
        isOpen,
        promptAction: resolvePromptAction(rec),
      };
    }
    if (persist) this.persistToStorage();
    this.emit(id);
    return true;
  }

  public setActiveState(id: string, isActive: boolean, persist: boolean = true): boolean {
    const rec = this.records.get(id);
    if (!rec) return false;
    rec.isActive = isActive;
    if (rec.kind === 'switch') {
      this.persisted.switches[id] = isActive;
      if (persist) this.persistToStorage();
    }
    if (this.currentFocus?.id === id) {
      this.currentFocus = {
        ...this.currentFocus,
        isActive,
        promptAction: resolvePromptAction(rec),
      };
    }
    this.emit(id);
    return true;
  }

  public trigger(id: string): InteractionActionResult {
    const rec = this.records.get(id);
    if (!rec) {
      return { handled: false, id, kind: 'plaque' };
    }

    if (rec.onInteract) {
      const custom = rec.onInteract(rec);
      if (custom && custom.handled) {
        if (typeof custom.nextOpen === 'boolean') {
          this.setOpenState(id, custom.nextOpen);
        }
        if (typeof custom.nextActive === 'boolean') {
          this.setActiveState(id, custom.nextActive);
        }
        return custom;
      }
    }

    if (isOpenableKind(rec.kind)) {
      const nextOpen = !rec.isOpen;
      this.setOpenState(id, nextOpen);
      return {
        handled: true,
        id,
        kind: rec.kind,
        nextOpen,
        message: `${rec.label} ${nextOpen ? 'opened' : 'closed'}`,
      };
    }

    if (rec.kind === 'switch') {
      const nextActive = !rec.isActive;
      this.setActiveState(id, nextActive);
      return {
        handled: true,
        id,
        kind: rec.kind,
        nextActive,
        message: `${rec.label} turned ${nextActive ? 'on' : 'off'}`,
      };
    }

    return {
      handled: true,
      id,
      kind: rec.kind,
      message: rec.label,
    };
  }

  public subscribe(listener: InteractionStoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public hydrateFromStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      this.persisted = parsePersistedInteractionState(localStorage.getItem(this.storageKey));
    } catch {
      // Ignore storage access errors in private mode or sandboxed iframes
    }
  }

  public persistToStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const snapshot = serializeInteractionState(this.records.values());
      // Merge with existing persisted keys for unloaded buildings
      const merged: PersistedWorldInteractionState = {
        version: 1,
        doors: { ...this.persisted.doors, ...snapshot.doors },
        switches: { ...this.persisted.switches, ...snapshot.switches },
      };
      this.persisted = merged;
      localStorage.setItem(this.storageKey, JSON.stringify(merged));
    } catch {
      // Ignore storage quota or access errors
    }
  }

  private emit(changedId?: string): void {
    for (const listener of this.listeners) {
      listener({ focus: this.currentFocus, changedId });
    }
  }
}
