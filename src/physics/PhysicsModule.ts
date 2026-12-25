import { CollisionWorld, type CollisionResolutionResult } from './collisionWorld';

export interface PhysicsStepStats {
  fixedTimeStep: number;
  activeColliders: number;
  totalColliders: number;
  backend: 'dynamic_obb_circle' | 'rapier';
}

/**
 * Modular world physics & dynamic collision service.
 * Resolves explorer locomotion against solid walls, piers, benches, fountains,
 * counters, and toggleable gate/door/shutter colliders linked to WorldInteractionStore.
 */
export class PhysicsModule {
  public readonly fixedTimeStep = 1 / 60;
  public readonly world = new CollisionWorld();
  private overrideColliderCount: number | null = null;

  public step(_dt: number): void {
    // Future phases can step rigid-body vehicles here using fixedTimeStep
  }

  public setColliderActive(id: string, active: boolean): boolean {
    return this.world.setColliderActive(id, active);
  }

  public resolveExplorerPosition(
    x: number,
    z: number,
    radius: number = 0.42,
  ): CollisionResolutionResult {
    return this.world.resolveCircle(x, z, radius);
  }

  public setActiveColliderCount(count: number): void {
    this.overrideColliderCount = count;
  }

  public getStats(): PhysicsStepStats {
    const active = this.world.getActiveCount();
    return {
      fixedTimeStep: this.fixedTimeStep,
      activeColliders: this.overrideColliderCount ?? active,
      totalColliders: this.world.getTotalCount(),
      backend: 'dynamic_obb_circle',
    };
  }
}
