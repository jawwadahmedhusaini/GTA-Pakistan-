export type ColliderKind =
  | 'wall'
  | 'pier'
  | 'counter'
  | 'bench'
  | 'gate'
  | 'door'
  | 'shutter'
  | 'fountain'
  | 'tree'
  | 'column'
  | 'prop';

export interface OrientedBoxCollider {
  shape: 'obb';
  id: string;
  group?: string;
  kind: ColliderKind;
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  /** Three.js Y-rotation convention: local (x, z) rotates by +yawRadians around +Y. */
  yawRadians: number;
  active: boolean;
}

export interface CircleCollider {
  shape: 'circle';
  id: string;
  group?: string;
  kind: ColliderKind;
  cx: number;
  cz: number;
  radius: number;
  active: boolean;
}

export type ColliderEntry = OrientedBoxCollider | CircleCollider;

export interface CollisionResolutionResult {
  x: number;
  z: number;
  collidedIds: string[];
}

/**
 * Matches Three.js Object3D.rotation.y transform for point (lx, 0, lz) inside a frame
 * positioned at (frameCenterX, 0, frameCenterZ) with rotation.y = frameYawRadians.
 */
export function localFramePointToWorldXZ(
  lx: number,
  lz: number,
  frameCenterX: number,
  frameCenterZ: number,
  frameYawRadians: number,
): { x: number; z: number } {
  const c = Math.cos(frameYawRadians);
  const s = Math.sin(frameYawRadians);
  return {
    x: frameCenterX + lx * c + lz * s,
    z: frameCenterZ - lx * s + lz * c,
  };
}

/**
 * Converts a local oriented box within a building frame into a world-space OrientedBoxCollider.
 */
export function localFrameBoxToWorldOBB(params: {
  id: string;
  group?: string;
  kind: ColliderKind;
  lx: number;
  lz: number;
  halfW: number;
  halfD: number;
  localYawRadians?: number;
  frameCenterX: number;
  frameCenterZ: number;
  frameYawRadians: number;
  active?: boolean;
}): OrientedBoxCollider {
  const pt = localFramePointToWorldXZ(
    params.lx,
    params.lz,
    params.frameCenterX,
    params.frameCenterZ,
    params.frameYawRadians,
  );
  return {
    shape: 'obb',
    id: params.id,
    group: params.group,
    kind: params.kind,
    cx: pt.x,
    cz: pt.z,
    halfW: params.halfW,
    halfD: params.halfD,
    yawRadians: params.frameYawRadians + (params.localYawRadians ?? 0),
    active: params.active ?? true,
  };
}

function resolveCircleVsOBB(
  px: number,
  pz: number,
  radius: number,
  box: OrientedBoxCollider,
): { dx: number; dz: number } | null {
  const relX = px - box.cx;
  const relZ = pz - box.cz;
  const c = Math.cos(box.yawRadians);
  const s = Math.sin(box.yawRadians);

  // Inverse of Three.js Y-rotation: world -> box local
  const lx = relX * c - relZ * s;
  const lz = relX * s + relZ * c;

  const clampedX = Math.max(-box.halfW, Math.min(box.halfW, lx));
  const clampedZ = Math.max(-box.halfD, Math.min(box.halfD, lz));

  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  let pushLocalX = 0;
  let pushLocalZ = 0;

  if (distSq > 1e-8) {
    if (distSq >= radius * radius) return null;
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    pushLocalX = (diffX / dist) * overlap;
    pushLocalZ = (diffZ / dist) * overlap;
  } else {
    // Center lies inside the box — push out along shallowest axis (prevents getting trapped when a gate closes)
    const penLeft = lx + box.halfW;
    const penRight = box.halfW - lx;
    const penBack = lz + box.halfD;
    const penFront = box.halfD - lz;
    const minPen = Math.min(penLeft, penRight, penBack, penFront);
    if (minPen === penLeft) {
      pushLocalX = -(penLeft + radius);
    } else if (minPen === penRight) {
      pushLocalX = penRight + radius;
    } else if (minPen === penBack) {
      pushLocalZ = -(penBack + radius);
    } else {
      pushLocalZ = penFront + radius;
    }
  }

  // Forward Y-rotation: box local push -> world push
  return {
    dx: pushLocalX * c + pushLocalZ * s,
    dz: -pushLocalX * s + pushLocalZ * c,
  };
}

function resolveCircleVsCircle(
  px: number,
  pz: number,
  radius: number,
  col: CircleCollider,
): { dx: number; dz: number } | null {
  const diffX = px - col.cx;
  const diffZ = pz - col.cz;
  const minDist = radius + col.radius;
  const distSq = diffX * diffX + diffZ * diffZ;
  if (distSq >= minDist * minDist) return null;
  if (distSq < 1e-8) {
    return { dx: minDist, dz: 0 };
  }
  const dist = Math.sqrt(distSq);
  const overlap = minDist - dist;
  return {
    dx: (diffX / dist) * overlap,
    dz: (diffZ / dist) * overlap,
  };
}

/**
 * Iteratively resolves a horizontal player circle against active OBB & Circle colliders.
 * Produces smooth wall sliding with minimal snagging at corners and gentle exit push
 * if a dynamic gate/door closes while the player is inside its doorway volume.
 */
export function resolvePlayerCollisions(
  x: number,
  z: number,
  playerRadius: number,
  colliders: Iterable<ColliderEntry>,
  maxIterations: number = 3,
): CollisionResolutionResult {
  let rx = x;
  let rz = z;
  const collidedSet = new Set<string>();

  for (let iter = 0; iter < maxIterations; iter++) {
    let moved = false;
    for (const col of colliders) {
      if (!col.active) continue;
      // Fast coarse bounding check
      const reach =
        col.shape === 'circle'
          ? col.radius + playerRadius
          : Math.hypot(col.halfW, col.halfD) + playerRadius;
      if (Math.abs(rx - col.cx) > reach || Math.abs(rz - col.cz) > reach) {
        continue;
      }

      const push =
        col.shape === 'circle'
          ? resolveCircleVsCircle(rx, rz, playerRadius, col)
          : resolveCircleVsOBB(rx, rz, playerRadius, col);

      if (push) {
        rx += push.dx;
        rz += push.dz;
        collidedSet.add(col.id);
        moved = true;
      }
    }
    if (!moved) break;
  }

  return {
    x: rx,
    z: rz,
    collidedIds: Array.from(collidedSet),
  };
}

export class CollisionWorld {
  private readonly colliders = new Map<string, ColliderEntry>();

  public register(collider: ColliderEntry): void {
    this.colliders.set(collider.id, { ...collider });
  }

  public registerMany(entries: Iterable<ColliderEntry>): void {
    for (const entry of entries) {
      this.register(entry);
    }
  }

  public unregister(id: string): boolean {
    return this.colliders.delete(id);
  }

  public unregisterGroup(group: string): number {
    let count = 0;
    for (const [id, entry] of this.colliders.entries()) {
      if (entry.group === group) {
        this.colliders.delete(id);
        count++;
      }
    }
    return count;
  }

  public clear(): void {
    this.colliders.clear();
  }

  public get(id: string): ColliderEntry | undefined {
    return this.colliders.get(id);
  }

  public getAll(): ColliderEntry[] {
    return Array.from(this.colliders.values());
  }

  public setColliderActive(id: string, active: boolean): boolean {
    const entry = this.colliders.get(id);
    if (!entry) return false;
    entry.active = active;
    return true;
  }

  public getTotalCount(): number {
    return this.colliders.size;
  }

  public getActiveCount(): number {
    let count = 0;
    for (const entry of this.colliders.values()) {
      if (entry.active) count++;
    }
    return count;
  }

  public resolveCircle(
    x: number,
    z: number,
    radius: number,
    maxIterations: number = 3,
  ): CollisionResolutionResult {
    return resolvePlayerCollisions(x, z, radius, this.colliders.values(), maxIterations);
  }

  public isPointBlocked(x: number, z: number, radius: number = 0.42): boolean {
    const res = resolvePlayerCollisions(x, z, radius, this.colliders.values(), 1);
    return res.collidedIds.length > 0;
  }
}
