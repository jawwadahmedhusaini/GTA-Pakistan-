import * as THREE from 'three';
import type { WorldConfig } from '../config/worldConfig';
import type { LocalBounds2D } from '../map/geospatialTypes';
import {
  computeDesiredChunks,
  diffLoadedChunks,
  worldToChunkCoord,
  type ChunkDescriptor,
} from './chunkMath';
import type { TerrainSystem } from './TerrainSystem';

export interface LoadedChunkRecord {
  descriptor: ChunkDescriptor;
  group: THREE.Group;
}

export interface WorldSectionProvider {
  onChunkLoad?(descriptor: ChunkDescriptor, chunkGroup: THREE.Group): void;
  onChunkUnload?(key: string): void;
}

export class WorldManager {
  public readonly worldGroup = new THREE.Group();
  private readonly config: WorldConfig;
  private readonly terrain: TerrainSystem;
  private readonly loadedChunks = new Map<string, LoadedChunkRecord>();
  private readonly sectionProviders: WorldSectionProvider[] = [];
  private playableBounds: LocalBounds2D;
  private lastAnchorChunkKey = '';
  private currentRadiusChunks = 3;

  constructor(config: WorldConfig, terrain: TerrainSystem) {
    this.config = config;
    this.terrain = terrain;
    this.playableBounds = {
      minX: -config.playableWidthMeters * 0.5,
      maxX: config.playableWidthMeters * 0.5,
      minZ: -config.playableDepthMeters * 0.5,
      maxZ: config.playableDepthMeters * 0.5,
    };
    this.worldGroup.name = 'karachi_world_root';
    this.worldGroup.add(this.terrain.getHorizonApron());
  }

  public setPlayableBounds(bounds: LocalBounds2D | null): void {
    const next: LocalBounds2D = bounds
      ? { ...bounds }
      : {
          minX: -this.config.playableWidthMeters * 0.5,
          maxX: this.config.playableWidthMeters * 0.5,
          minZ: -this.config.playableDepthMeters * 0.5,
          maxZ: this.config.playableDepthMeters * 0.5,
        };
    if (
      next.minX === this.playableBounds.minX &&
      next.maxX === this.playableBounds.maxX &&
      next.minZ === this.playableBounds.minZ &&
      next.maxZ === this.playableBounds.maxZ
    ) {
      return;
    }
    this.playableBounds = next;
    // Force chunk rebuilds so border chunks update clipped boundaries cleanly
    this.loadedChunks.forEach((record, key) => {
      for (const provider of this.sectionProviders) {
        provider.onChunkUnload?.(key);
      }
      this.worldGroup.remove(record.group);
      this.terrain.disposeChunkMesh(record.group);
    });
    this.loadedChunks.clear();
    this.lastAnchorChunkKey = '';
  }

  public getPlayableBounds(): LocalBounds2D {
    return { ...this.playableBounds };
  }

  public getLoadedChunkDescriptors(): ChunkDescriptor[] {
    return Array.from(this.loadedChunks.values(), (record) => record.descriptor);
  }

  public registerSectionProvider(provider: WorldSectionProvider): void {
    this.sectionProviders.push(provider);
  }

  public setStreamingRadius(radiusChunks: number): void {
    const clamped = Math.max(1, Math.min(8, Math.round(radiusChunks)));
    if (clamped !== this.currentRadiusChunks) {
      this.currentRadiusChunks = clamped;
      this.lastAnchorChunkKey = ''; // Force immediate stream evaluation
    }
  }

  /**
   * Evaluates active chunks around (focusX, focusZ) and loads/unloads sections incrementally.
   * Returns true if the active chunk set changed.
   */
  public updateStreaming(
    focusX: number,
    focusZ: number,
    forceRefresh: boolean = false,
  ): boolean {
    const anchorChunk = worldToChunkCoord(
      focusX,
      focusZ,
      this.config.chunkSizeMeters,
    );
    if (!forceRefresh && anchorChunk.key === this.lastAnchorChunkKey) {
      return false;
    }
    this.lastAnchorChunkKey = anchorChunk.key;

    const desired = computeDesiredChunks(
      focusX,
      focusZ,
      this.config.chunkSizeMeters,
      this.currentRadiusChunks,
      this.config.playableWidthMeters * 0.5,
      this.config.playableDepthMeters * 0.5,
      this.playableBounds,
    );

    const { toLoad, toUnload } = diffLoadedChunks(
      this.loadedChunks.keys(),
      desired,
    );

    for (const key of toUnload) {
      const record = this.loadedChunks.get(key);
      if (!record) continue;
      for (const provider of this.sectionProviders) {
        provider.onChunkUnload?.(key);
      }
      this.worldGroup.remove(record.group);
      this.terrain.disposeChunkMesh(record.group);
      this.loadedChunks.delete(key);
    }

    for (const descriptor of toLoad) {
      const chunkGroup = this.terrain.buildChunkMesh(descriptor);
      for (const provider of this.sectionProviders) {
        provider.onChunkLoad?.(descriptor, chunkGroup);
      }
      this.worldGroup.add(chunkGroup);
      this.loadedChunks.set(descriptor.key, { descriptor, group: chunkGroup });
    }

    return toLoad.length > 0 || toUnload.length > 0;
  }

  public getLoadedChunkCount(): number {
    return this.loadedChunks.size;
  }

  public getCurrentChunkKey(x: number, z: number): string {
    return worldToChunkCoord(x, z, this.config.chunkSizeMeters).key;
  }

  public dispose(): void {
    this.loadedChunks.forEach((record, key) => {
      for (const provider of this.sectionProviders) {
        provider.onChunkUnload?.(key);
      }
      this.worldGroup.remove(record.group);
      this.terrain.disposeChunkMesh(record.group);
    });
    this.loadedChunks.clear();
  }
}
