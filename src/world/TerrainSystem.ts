import * as THREE from 'three';
import type { ChunkDescriptor } from './chunkMath';
import { groundHeightAt } from '../config/worldConfig';
import { applyKarachiWeatheringShader } from '../environment/karachiMaterialShaders';

export class TerrainSystem {
  private readonly sharedGeometryCache = new Map<number, THREE.PlaneGeometry>();
  private readonly districtSurfaceMaterial: THREE.MeshStandardMaterial;
  private readonly outerSurfaceMaterial: THREE.MeshStandardMaterial;
  private readonly boundaryLineMaterial: THREE.LineBasicMaterial;
  private readonly surveyGridTexture: THREE.CanvasTexture;
  private readonly urbanEarthTexture: THREE.CanvasTexture;
  private readonly outerTexture: THREE.CanvasTexture;
  private readonly bumpTexture: THREE.CanvasTexture;
  private readonly horizonGroundMesh: THREE.Mesh;
  private readonly chunkBorderLines: THREE.Line[] = [];
  private surveyGridVisible = false;

  constructor(maxAnisotropy: number, extendedTerrainRadiusMeters: number) {
    this.surveyGridTexture = this.createSurveyGridTexture(
      '#8b7d6b',
      'rgba(216, 198, 170, 0.24)',
      'rgba(229, 169, 60, 0.5)',
      maxAnisotropy,
    );
    this.urbanEarthTexture = this.createUrbanEarthTexture(
      '#b2a694',
      maxAnisotropy,
    );
    this.outerTexture = this.createUrbanEarthTexture(
      '#9e9280',
      maxAnisotropy,
    );
    this.bumpTexture = this.createAsphaltEarthBumpTexture(maxAnisotropy);

    this.districtSurfaceMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.urbanEarthTexture,
      bumpMap: this.bumpTexture,
      bumpScale: 0.08,
      roughness: 0.94,
      metalness: 0.02,
    });

    this.outerSurfaceMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.outerTexture,
      bumpMap: this.bumpTexture,
      bumpScale: 0.06,
      roughness: 0.96,
      metalness: 0.02,
    });

    applyKarachiWeatheringShader(this.districtSurfaceMaterial, {
      kind: 'masonry',
      dampHeight: 0,
      streakStrength: 0,
      dustStrength: 0.1,
    });
    applyKarachiWeatheringShader(this.outerSurfaceMaterial, {
      kind: 'masonry',
      dampHeight: 0,
      streakStrength: 0,
      dustStrength: 0.1,
    });

    this.boundaryLineMaterial = new THREE.LineBasicMaterial({
      color: 0xd97724,
      transparent: true,
      opacity: 0.45,
    });

    // Extended surrounding ground plane so outdoor world never ends in a floating slab
    const outerGeo = new THREE.CircleGeometry(extendedTerrainRadiusMeters, 48);
    outerGeo.rotateX(-Math.PI / 2);
    this.horizonGroundMesh = new THREE.Mesh(outerGeo, this.outerSurfaceMaterial);
    this.horizonGroundMesh.position.y = -0.05;
    this.horizonGroundMesh.receiveShadow = true;
    this.horizonGroundMesh.name = 'karachi_horizon_apron';
  }

  public getHorizonApron(): THREE.Mesh {
    return this.horizonGroundMesh;
  }

  public setSurveyGridVisible(visible: boolean): void {
    if (this.surveyGridVisible === visible) return;
    this.surveyGridVisible = visible;
    this.districtSurfaceMaterial.map = visible
      ? this.surveyGridTexture
      : this.urbanEarthTexture;
    this.districtSurfaceMaterial.needsUpdate = true;
    for (const line of this.chunkBorderLines) {
      line.visible = visible;
    }
  }

  public setAnisotropy(anisotropy: number): void {
    this.surveyGridTexture.anisotropy = anisotropy;
    this.urbanEarthTexture.anisotropy = anisotropy;
    this.outerTexture.anisotropy = anisotropy;
    this.bumpTexture.anisotropy = anisotropy;
    this.surveyGridTexture.needsUpdate = true;
    this.urbanEarthTexture.needsUpdate = true;
    this.outerTexture.needsUpdate = true;
    this.bumpTexture.needsUpdate = true;
  }

  /**
   * Builds a chunk tile representing `chunkSizeMeters x chunkSizeMeters` of surveyed ground.
   * Distinct tint/markings indicate whether the chunk falls inside the verified 2 km x 2 km Saddar slice.
   */
  public buildChunkMesh(descriptor: ChunkDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.name = `terrain_chunk_${descriptor.key}`;
    group.position.set(
      descriptor.centerX,
      groundHeightAt(descriptor.centerX, descriptor.centerZ),
      descriptor.centerZ,
    );

    let geometry = this.sharedGeometryCache.get(descriptor.sizeMeters);
    if (!geometry) {
      geometry = new THREE.PlaneGeometry(
        descriptor.sizeMeters,
        descriptor.sizeMeters,
        1,
        1,
      );
      geometry.rotateX(-Math.PI / 2);
      this.sharedGeometryCache.set(descriptor.sizeMeters, geometry);
    }

    const material = descriptor.insidePlayableDistrict
      ? this.districtSurfaceMaterial
      : this.outerSurfaceMaterial;

    const tile = new THREE.Mesh(geometry, material);
    tile.position.y = -0.015;
    tile.receiveShadow = true;
    tile.castShadow = false;
    group.add(tile);

    // Subtle chunk perimeter survey frame clipped cleanly to playable Saddar bounds (visible in survey mode)
    if (descriptor.insidePlayableDistrict && descriptor.playableClippedBounds) {
      const minX = descriptor.playableClippedBounds.minX - descriptor.centerX;
      const maxX = descriptor.playableClippedBounds.maxX - descriptor.centerX;
      const minZ = descriptor.playableClippedBounds.minZ - descriptor.centerZ;
      const maxZ = descriptor.playableClippedBounds.maxZ - descriptor.centerZ;
      const borderPoints = [
        new THREE.Vector3(minX, 0.025, minZ),
        new THREE.Vector3(maxX, 0.025, minZ),
        new THREE.Vector3(maxX, 0.025, maxZ),
        new THREE.Vector3(minX, 0.025, maxZ),
        new THREE.Vector3(minX, 0.025, minZ),
      ];
      const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPoints);
      const borderLine = new THREE.Line(borderGeo, this.boundaryLineMaterial);
      borderLine.visible = this.surveyGridVisible;
      this.chunkBorderLines.push(borderLine);
      group.add(borderLine);
    }

    return group;
  }

  public disposeChunkMesh(group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.Line) {
        const idx = this.chunkBorderLines.indexOf(obj);
        if (idx >= 0) this.chunkBorderLines.splice(idx, 1);
        obj.geometry.dispose();
      }
    });
  }

  private createUrbanEarthTexture(
    baseHex: string,
    maxAnisotropy: number,
  ): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const baseColor = new THREE.Color(baseHex);
    const br = Math.round(baseColor.r * 255);
    const bg = Math.round(baseColor.g * 255);
    const bb = Math.round(baseColor.b * 255);

    const hashCell = (ix: number, iy: number, period: number, seed: number): number => {
      const x = ((ix % period) + period) % period;
      const y = ((iy % period) + period) % period;
      let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };

    const sampleNoise = (u: number, v: number, freq: number, seed: number): number => {
      const x = u * freq;
      const y = v * freq;
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = x - ix;
      const fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const n00 = hashCell(ix, iy, freq, seed);
      const n10 = hashCell(ix + 1, iy, freq, seed);
      const n01 = hashCell(ix, iy + 1, freq, seed);
      const n11 = hashCell(ix + 1, iy + 1, freq, seed);
      const nx0 = n00 + (n10 - n00) * sx;
      const nx1 = n01 + (n11 - n01) * sx;
      return nx0 + (nx1 - nx0) * sy;
    };

    const img = ctx.createImageData(size, size);
    const px = img.data;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const macro = sampleNoise(u, v, 6, 17);
        const mid = sampleNoise(u, v, 18, 53);
        const fine = sampleNoise(u, v, 48, 109);
        const grit = hashCell(x, y, size, 271);

        // Seamless organic Karachi coastal sand & compacted urban earth variation
        const delta = (macro - 0.5) * 18 + (mid - 0.5) * 12 + (fine - 0.5) * 8 + (grit - 0.5) * 7;
        const warmth = (macro - 0.5) * 4;
        const idx = (y * size + x) * 4;
        px[idx] = Math.max(0, Math.min(255, Math.round(br + delta + warmth)));
        px[idx + 1] = Math.max(0, Math.min(255, Math.round(bg + delta)));
        px[idx + 2] = Math.max(0, Math.min(255, Math.round(bb + delta - warmth * 1.4)));
        px[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(16, 16);
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;
    return texture;
  }

  private createSurveyGridTexture(
    baseHex: string,
    minorStroke: string,
    majorStroke: string,
    maxAnisotropy: number,
  ): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // High-entropy mineral grain using upper LCG bits (no modulo lattice)
    let seed = 48271;
    for (let i = 0; i < 6500; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const px = (seed >>> 16) % size;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const py = (seed >>> 16) % size;
      const alpha = ((seed >>> 26) % 4) * 0.008 + 0.01;
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(255,244,226,${alpha})`
          : `rgba(38,32,26,${alpha})`;
      ctx.fillRect(px, py, 1, 1);
    }

    // 200m chunk split into 20 sub-cells (10m per grid line), 50m major ticks
    const subDivisions = 20;
    const step = size / subDivisions;

    ctx.lineWidth = 1;
    ctx.strokeStyle = minorStroke;
    for (let i = 1; i < subDivisions; i++) {
      if (i % 5 === 0) continue;
      const pos = Math.round(i * step) + 0.5;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }

    ctx.lineWidth = 2;
    ctx.strokeStyle = majorStroke;
    for (let i = 0; i <= subDivisions; i += 5) {
      const pos = Math.min(size - 1, Math.max(1, Math.round(i * step)));
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }

    // Subtle 50m survey crosshairs
    ctx.fillStyle = majorStroke;
    for (let ix = 5; ix < subDivisions; ix += 5) {
      for (let iz = 5; iz < subDivisions; iz += 5) {
        const cx = Math.round(ix * step);
        const cz = Math.round(iz * step);
        ctx.fillRect(cx - 4, cz - 1, 8, 2);
        ctx.fillRect(cx - 1, cz - 4, 2, 8);
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;
    return texture;
  }

  private createAsphaltEarthBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    let seed = 1337;
    for (let i = 0; i < size * size; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const val = 105 + ((seed >>> 24) % 45);
      const idx = i * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(20, 20);
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;
    return texture;
  }

  public dispose(): void {
    this.sharedGeometryCache.forEach((geo) => geo.dispose());
    this.sharedGeometryCache.clear();
    this.horizonGroundMesh.geometry.dispose();
    this.surveyGridTexture.dispose();
    this.urbanEarthTexture.dispose();
    this.outerTexture.dispose();
    this.bumpTexture.dispose();
    this.districtSurfaceMaterial.dispose();
    this.outerSurfaceMaterial.dispose();
    this.boundaryLineMaterial.dispose();
  }
}
