import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import {
  solveKarachiStreetscape,
  type BucketGeometryBuffer,
  type StreetscapeBucketName,
  type StreetscapeFurnitureData,
  type StreetscapeSolveStats,
} from './roadGeometrySolver';
import { StreetscapeMaterials } from './StreetscapeMaterials';

function buildBufferGeometryFromData(data: BucketGeometryBuffer): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(data.positions, 3),
  );
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  geo.setIndex(data.indices);
  geo.computeBoundingSphere();
  return geo;
}

function ensureNonIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return geo.index ? geo.toNonIndexed() : geo;
}

function createStreetLightPoleGeometry(): THREE.BufferGeometry {
  const base = ensureNonIndexed(new THREE.CylinderGeometry(0.14, 0.2, 0.55, 8));
  base.translate(0, 0.275, 0);

  const shaft = ensureNonIndexed(new THREE.CylinderGeometry(0.065, 0.11, 6.9, 8));
  shaft.translate(0, 3.95, 0);

  const arm = ensureNonIndexed(new THREE.CylinderGeometry(0.045, 0.055, 1.55, 6));
  arm.rotateX(Math.PI / 2 - 0.18);
  arm.translate(0, 7.45, 0.72);

  const merged = mergeGeometries([base, shaft, arm], false);
  base.dispose();
  shaft.dispose();
  arm.dispose();
  return merged ?? new THREE.CylinderGeometry(0.08, 0.14, 7.2, 8);
}

/**
 * Renders the Stage 3A real Karachi road network, junction fillets, dual-carriageway medians,
 * raised kerbs, sidewalks, BRT corridors, road markings, and arterial street furniture in 500m tiles.
 */
export class StreetscapeRenderer {
  public readonly group = new THREE.Group();
  private readonly materials: StreetscapeMaterials;
  private readonly tileGroups: THREE.Group[] = [];
  private readonly furnitureObjects: THREE.Object3D[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedFurnitureMaterials: THREE.Material[] = [];
  private readonly isSoftwareGl: boolean;
  private lastStats: StreetscapeSolveStats | null = null;

  private readonly poleMaterial: THREE.MeshStandardMaterial;
  private readonly luminaireMaterial: THREE.MeshStandardMaterial;
  private readonly brtBollardMaterial: THREE.MeshStandardMaterial;

  constructor(initialAnisotropy: number = 4, isSoftwareGl: boolean = false) {
    this.group.name = 'karachi_stage3a_streetscape';
    this.isSoftwareGl = isSoftwareGl;
    this.materials = new StreetscapeMaterials(
      initialAnisotropy,
      isSoftwareGl ? 256 : 512,
    );

    this.poleMaterial = new THREE.MeshStandardMaterial({
      color: 0x5c6368,
      roughness: 0.45,
      metalness: 0.65,
    });
    this.luminaireMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff0d0,
      emissive: 0xffd28a,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.3,
    });
    this.brtBollardMaterial = new THREE.MeshStandardMaterial({
      color: 0xd19428,
      roughness: 0.42,
      metalness: 0.45,
    });
    this.ownedFurnitureMaterials.push(
      this.poleMaterial,
      this.luminaireMaterial,
      this.brtBollardMaterial,
    );
  }

  public setAnisotropy(anisotropy: number): void {
    this.materials.setAnisotropy(anisotropy);
  }

  public getStats(): StreetscapeSolveStats | null {
    return this.lastStats;
  }

  public setDataset(dataset: ProcessedMapDataset | null): void {
    this.clearMeshes();
    if (!dataset || dataset.roads.length === 0) {
      this.lastStats = null;
      return;
    }

    const solved = solveKarachiStreetscape(dataset);
    this.lastStats = solved.stats;

    for (const tile of solved.tiles) {
      const tileGroup = new THREE.Group();
      tileGroup.name = `street_tile_${tile.tileKey}`;

      for (const [bucketKey, buffer] of Object.entries(tile.buckets) as Array<
        [StreetscapeBucketName, BucketGeometryBuffer | undefined]
      >) {
        if (!buffer || buffer.indices.length === 0) continue;
        const geo = buildBufferGeometryFromData(buffer);
        this.ownedGeometries.push(geo);

        const mat = this.materials.bucketMaterials[bucketKey];
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `street_${tile.tileKey}_${bucketKey}`;
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.frustumCulled = true;
        tileGroup.add(mesh);
      }

      this.tileGroups.push(tileGroup);
      this.group.add(tileGroup);
    }

    this.buildInstancedFurniture(solved.furniture);
  }

  private buildInstancedFurniture(furniture: StreetscapeFurnitureData): void {
    const dummy = new THREE.Object3D();

    if (furniture.streetLights.length > 0) {
      const poleGeo = createStreetLightPoleGeometry();
      const headGeo = new THREE.BoxGeometry(0.32, 0.14, 0.62);
      headGeo.translate(0, 7.56, 1.46);
      this.ownedGeometries.push(poleGeo, headGeo);

      const polesInst = new THREE.InstancedMesh(
        poleGeo,
        this.poleMaterial,
        furniture.streetLights.length,
      );
      const headsInst = new THREE.InstancedMesh(
        headGeo,
        this.luminaireMaterial,
        furniture.streetLights.length,
      );
      polesInst.name = 'karachi_arterial_streetlights';
      headsInst.name = 'karachi_arterial_luminaires';
      polesInst.castShadow = !this.isSoftwareGl;
      polesInst.frustumCulled = false;
      headsInst.frustumCulled = false;

      furniture.streetLights.forEach((sl, idx) => {
        dummy.position.set(sl.x, sl.y, sl.z);
        dummy.rotation.set(0, sl.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        polesInst.setMatrixAt(idx, dummy.matrix);
        headsInst.setMatrixAt(idx, dummy.matrix);
      });
      polesInst.instanceMatrix.needsUpdate = true;
      headsInst.instanceMatrix.needsUpdate = true;
      this.furnitureObjects.push(polesInst, headsInst);
      this.group.add(polesInst, headsInst);
    }

    if (furniture.brtBollards.length > 0) {
      const bollardGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.82, 8);
      bollardGeo.translate(0, 0.41, 0);
      this.ownedGeometries.push(bollardGeo);

      const bollardsInst = new THREE.InstancedMesh(
        bollardGeo,
        this.brtBollardMaterial,
        furniture.brtBollards.length,
      );
      bollardsInst.name = 'karachi_brt_safety_bollards';
      bollardsInst.frustumCulled = false;

      furniture.brtBollards.forEach((b, idx) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        bollardsInst.setMatrixAt(idx, dummy.matrix);
      });
      bollardsInst.instanceMatrix.needsUpdate = true;
      this.furnitureObjects.push(bollardsInst);
      this.group.add(bollardsInst);
    }
  }

  private clearMeshes(): void {
    for (const tileGroup of this.tileGroups) {
      this.group.remove(tileGroup);
    }
    this.tileGroups.length = 0;
    for (const obj of this.furnitureObjects) {
      this.group.remove(obj);
    }
    this.furnitureObjects.length = 0;
    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.length = 0;
  }

  public dispose(): void {
    this.clearMeshes();
    this.materials.dispose();
    for (const mat of this.ownedFurnitureMaterials) {
      mat.dispose();
    }
    this.ownedFurnitureMaterials.length = 0;
  }
}
