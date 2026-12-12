export interface PhysicsStepStats {
  fixedTimeStep: number;
  activeColliders: number;
  backend: 'phase1_ground_datum' | 'rapier';
}

/**
 * Phase 1 Physics module contract.
 * Provides deterministic ground datum validation now and clean Rapier rigid-body
 * integration hooks for Phase 6 vehicles and player collision.
 */
export class PhysicsModule {
  public readonly fixedTimeStep = 1 / 60;
  private activeColliderCount = 0;

  public step(_dt: number): void {
    // Phase 6 will step the Rapier physics world here using fixedTimeStep
  }

  public setActiveColliderCount(count: number): void {
    this.activeColliderCount = count;
  }

  public getStats(): PhysicsStepStats {
    return {
      fixedTimeStep: this.fixedTimeStep,
      activeColliders: this.activeColliderCount,
      backend: 'phase1_ground_datum',
    };
  }
}
