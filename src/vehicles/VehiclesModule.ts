export type KarachiVehicleCategory =
  | 'car'
  | 'motorcycle'
  | 'auto_rickshaw'
  | 'chingchi'
  | 'van'
  | 'bus'
  | 'truck';

export interface VehicleRegistrySpec {
  id: string;
  category: KarachiVehicleCategory;
  label: string;
  driveSide: 'left_hand_traffic';
}

/**
 * Phase 1 Vehicles module contract.
 * Prepared for Phase 6 drivable vehicle physics and Pakistani left-hand traffic conventions.
 */
export class VehiclesModule {
  public readonly trafficConvention = 'left_hand_traffic' as const;
  private readonly registeredVehicles: VehicleRegistrySpec[] = [];

  public registerVehicleSpec(spec: VehicleRegistrySpec): void {
    this.registeredVehicles.push(spec);
  }

  public getRegisteredSpecs(): VehicleRegistrySpec[] {
    return [...this.registeredVehicles];
  }
}
