import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { ClassifiedUrbanBuilding } from './karachiBuildingClassifier';
import {
  solveSaddarUrbanFabric,
  type UrbanBucketGeometryBuffer,
  type UrbanFabricSolveStats,
} from './UrbanFabricGeometrySolver';
import { UrbanMaterials, type UrbanBucketName } from './UrbanMaterials';

function buildUrbanBufferGeometry(
  buf: UrbanBucketGeometryBuffer,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(buf.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(buf.colors, 3));
  geo.setIndex(new THREE.BufferAttribute(buf.indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

const SHADOW_CASTING_BUCKETS = new Set<UrbanBucketName>([
  'plinthGranite',
  'wallOchreStone',
  'wallWarmPlaster',
  'wallTerracottaPlaster',
  'wallRedBrick',
  'wallModernConcrete',
  'wallMosqueIvory',
  'facadeTrimConcrete',
  'facadeAwning',
  'rooftopScreed',
  'corrugatedRoofTin',
  'waterTankPlastic',
  'mosqueBrass',
]);

interface UrbanTileEntry {
  centerX: number;
  centerZ: number;
  group: THREE.Group;
}

/**
 * Renders Stage 3C Saddar Urban Fabric buildings in 250m x 250m spatial tiles
 * with multi-material PBR buckets, articulated facades, and verified rooftop details.
 */
export class UrbanFabricRenderer {
  public readonly group = new THREE.Group();
  private readonly materials: UrbanMaterials;
  private readonly isSoftwareGl: boolean;
  private readonly tileSizeMeters = 250;
  private readonly tileEntries: UrbanTileEntry[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private metadataByOsmId = new Map<string, ClassifiedUrbanBuilding>();
  private lastStats: UrbanFabricSolveStats | null = null;

  constructor(initialAnisotropy: number = 4, isSoftwareGl: boolean = false) {
    this.group.name = 'karachi_stage3c_urban_fabric';
    this.isSoftwareGl = isSoftwareGl;
    this.materials = new UrbanMaterials(
      initialAnisotropy,
      isSoftwareGl ? 256 : 512,
    );
  }

  public setDataset(
    dataset: ProcessedMapDataset | null,
    excludedBuildingOsmIds: Set<string>,
  ): void {
    this.clearMeshes();
    if (!dataset || dataset.buildings.length === 0) {
      this.lastStats = null;
      return;
    }

    const solved = solveSaddarUrbanFabric(
      dataset,
      excludedBuildingOsmIds,
      this.tileSizeMeters,
    );
    this.lastStats = solved.stats;
    this.metadataByOsmId = solved.metadataByOsmId;

    const castShadows = !this.isSoftwareGl;

    for (const tile of solved.tiles) {
      const tileGroup = new THREE.Group();
      tileGroup.name = `urban_tile_${tile.tileKey}`;

      for (const [bucketKey, buffer] of Object.entries(tile.buckets) as Array<
        [UrbanBucketName, UrbanBucketGeometryBuffer | undefined]
      >) {
        if (!buffer || buffer.indices.length === 0) continue;
        const geo = buildUrbanBufferGeometry(buffer);
        this.ownedGeometries.push(geo);

        const mat = this.materials.bucketMaterials[bucketKey];
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `urban_${tile.tileKey}_${bucketKey}`;
        mesh.castShadow = castShadows && SHADOW_CASTING_BUCKETS.has(bucketKey);
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;
        tileGroup.add(mesh);
      }

      const centerX = (tile.tileX + 0.5) * this.tileSizeMeters;
      const centerZ = (tile.tileZ + 0.5) * this.tileSizeMeters;
      this.tileEntries.push({ centerX, centerZ, group: tileGroup });
      this.group.add(tileGroup);
    }
  }

  public updateVisibilityFocus(
    focusX: number,
    focusZ: number,
    showAll: boolean,
    maxDistanceMeters: number = 1150,
  ): void {
    if (showAll) {
      for (const entry of this.tileEntries) {
        entry.group.visible = true;
      }
      return;
    }
    const maxDistSq = maxDistanceMeters * maxDistanceMeters;
    for (const entry of this.tileEntries) {
      const dx = entry.centerX - focusX;
      const dz = entry.centerZ - focusZ;
      entry.group.visible = dx * dx + dz * dz <= maxDistSq;
    }
  }

  public getBuildingMetadata(osmId: string): ClassifiedUrbanBuilding | null {
    return this.metadataByOsmId.get(osmId) ?? null;
  }

  public getStats(): UrbanFabricSolveStats | null {
    return this.lastStats;
  }

  public setAnisotropy(anisotropy: number): void {
    this.materials.setAnisotropy(anisotropy);
  }

  private clearMeshes(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.length = 0;
    this.tileEntries.length = 0;
    this.metadataByOsmId.clear();
  }

  public dispose(): void {
    this.clearMeshes();
    this.materials.dispose();
  }
}
