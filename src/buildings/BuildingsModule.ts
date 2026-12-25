import type * as THREE from 'three';

import type { ClassifiedUrbanBuilding } from './urban/karachiBuildingClassifier';

export type KarachiBuildingCategory =
  | 'old_commercial'
  | 'colonial_masonry'
  | 'dense_mixed_use'
  | 'modern_apartment'
  | 'commercial_office'
  | 'market'
  | 'mosque'
  | 'church'
  | 'synagogue'
  | 'hindu_temple'
  | 'buddhist_temple'
  | 'gurdwara'
  | 'fire_temple'
  | 'place_of_worship'
  | 'school'
  | 'residential_house'
  | 'warehouse';

export interface BuildingGenerationContext {
  chunkKey: string;
  rootGroup: THREE.Group;
}

/**
 * Phase 1-3 Buildings module contract.
 * Coordinates Stage 3B landmark showcase anchors and Stage 3C Saddar urban fabric metadata.
 */
export class BuildingsModule {
  private readonly customLandmarks = new Map<string, THREE.Object3D>();
  private urbanMetadataLookup: ((osmId: string) => ClassifiedUrbanBuilding | null) | null = null;

  public registerLandmarkObject(id: string, object: THREE.Object3D): void {
    this.customLandmarks.set(id, object);
  }

  public getRegisteredLandmarkCount(): number {
    return this.customLandmarks.size;
  }

  public setUrbanMetadataLookup(
    lookup: ((osmId: string) => ClassifiedUrbanBuilding | null) | null,
  ): void {
    this.urbanMetadataLookup = lookup;
  }

  public getUrbanBuildingMetadata(osmId: string): ClassifiedUrbanBuilding | null {
    return this.urbanMetadataLookup ? this.urbanMetadataLookup(osmId) : null;
  }
}

