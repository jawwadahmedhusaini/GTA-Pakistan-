import { intersectBounds } from '../map/geometryClipping.ts';
import type { LocalBounds2D } from '../map/geospatialTypes.ts';

export interface ChunkCoord {
  cx: number;
  cz: number;
  key: string;
}

export interface ChunkDescriptor extends ChunkCoord {
  centerX: number;
  centerZ: number;
  sizeMeters: number;
  bounds: LocalBounds2D;
  playableClippedBounds: LocalBounds2D | null;
  insidePlayableDistrict: boolean;
  distanceSqChunks: number;
}

export interface ChunkDiffResult {
  toLoad: ChunkDescriptor[];
  toUnload: string[];
}

export interface ChunkContinuityCheckResult {
  contiguous: boolean;
  adjacentPairsChecked: number;
  gapsOrOverlaps: string[];
  clippedChunksWithinBounds: boolean;
}

export function formatChunkKey(cx: number, cz: number): string {
  return `${cx}:${cz}`;
}

export function worldToChunkCoord(
  x: number,
  z: number,
  chunkSizeMeters: number,
): ChunkCoord {
  const cx = Math.floor((x + chunkSizeMeters * 0.5) / chunkSizeMeters);
  const cz = Math.floor((z + chunkSizeMeters * 0.5) / chunkSizeMeters);
  return {
    cx,
    cz,
    key: formatChunkKey(cx, cz),
  };
}

export function chunkCoordToWorldCenter(
  cx: number,
  cz: number,
  chunkSizeMeters: number,
): { x: number; z: number } {
  return {
    x: cx * chunkSizeMeters,
    z: cz * chunkSizeMeters,
  };
}

/**
 * Computes all chunks within a square/circular streaming radius around (focusX, focusZ),
 * sorted closest-first so nearby city blocks always load before periphery tiles.
 */
export function computeDesiredChunks(
  focusX: number,
  focusZ: number,
  chunkSizeMeters: number,
  radiusChunks: number,
  playableHalfWidthMeters: number,
  playableHalfDepthMeters: number,
  explicitPlayableBounds?: LocalBounds2D | null,
): ChunkDescriptor[] {
  const center = worldToChunkCoord(focusX, focusZ, chunkSizeMeters);
  const desired: ChunkDescriptor[] = [];
  const maxRadiusSq = radiusChunks * radiusChunks + 0.5;
  const halfChunk = chunkSizeMeters * 0.5;
  const playableRect: LocalBounds2D = explicitPlayableBounds ?? {
    minX: -playableHalfWidthMeters,
    maxX: playableHalfWidthMeters,
    minZ: -playableHalfDepthMeters,
    maxZ: playableHalfDepthMeters,
  };

  for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
    for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
      const distSq = dx * dx + dz * dz;
      if (distSq > maxRadiusSq) continue;

      const cx = center.cx + dx;
      const cz = center.cz + dz;
      const { x: centerX, z: centerZ } = chunkCoordToWorldCenter(
        cx,
        cz,
        chunkSizeMeters,
      );

      const bounds: LocalBounds2D = {
        minX: centerX - halfChunk,
        maxX: centerX + halfChunk,
        minZ: centerZ - halfChunk,
        maxZ: centerZ + halfChunk,
      };
      const playableClippedBounds = intersectBounds(bounds, playableRect);
      const insidePlayableDistrict = playableClippedBounds !== null;

      desired.push({
        cx,
        cz,
        key: formatChunkKey(cx, cz),
        centerX,
        centerZ,
        sizeMeters: chunkSizeMeters,
        bounds,
        playableClippedBounds,
        insidePlayableDistrict,
        distanceSqChunks: distSq,
      });
    }
  }

  desired.sort((a, b) => a.distanceSqChunks - b.distanceSqChunks);
  return desired;
}

/**
 * Verifies exact seam continuity between adjacent streamed chunks (no gaps or overlaps)
 * and confirms every chunk's playableClippedBounds fits inside the playable district envelope.
 */
export function verifyChunkGridContinuity(
  chunks: ChunkDescriptor[],
  playableBounds: LocalBounds2D,
): ChunkContinuityCheckResult {
  const byKey = new Map<string, ChunkDescriptor>();
  for (const chunk of chunks) {
    byKey.set(chunk.key, chunk);
  }

  let adjacentPairsChecked = 0;
  const gapsOrOverlaps: string[] = [];
  let clippedChunksWithinBounds = true;

  for (const chunk of chunks) {
    if (chunk.playableClippedBounds) {
      const b = chunk.playableClippedBounds;
      if (
        b.minX < playableBounds.minX - 1e-6 ||
        b.maxX > playableBounds.maxX + 1e-6 ||
        b.minZ < playableBounds.minZ - 1e-6 ||
        b.maxZ > playableBounds.maxZ + 1e-6
      ) {
        clippedChunksWithinBounds = false;
      }
    }

    const east = byKey.get(formatChunkKey(chunk.cx + 1, chunk.cz));
    if (east) {
      adjacentPairsChecked += 1;
      if (Math.abs(chunk.bounds.maxX - east.bounds.minX) > 1e-6) {
        gapsOrOverlaps.push(`${chunk.key}->${east.key} X seam mismatch`);
      }
      if (chunk.playableClippedBounds && east.playableClippedBounds) {
        if (
          Math.abs(
            chunk.playableClippedBounds.maxX - east.playableClippedBounds.minX,
          ) > 1e-6
        ) {
          gapsOrOverlaps.push(`${chunk.key}->${east.key} clipped X seam mismatch`);
        }
      }
    }

    const south = byKey.get(formatChunkKey(chunk.cx, chunk.cz + 1));
    if (south) {
      adjacentPairsChecked += 1;
      if (Math.abs(chunk.bounds.maxZ - south.bounds.minZ) > 1e-6) {
        gapsOrOverlaps.push(`${chunk.key}->${south.key} Z seam mismatch`);
      }
      if (chunk.playableClippedBounds && south.playableClippedBounds) {
        if (
          Math.abs(
            chunk.playableClippedBounds.maxZ - south.playableClippedBounds.minZ,
          ) > 1e-6
        ) {
          gapsOrOverlaps.push(`${chunk.key}->${south.key} clipped Z seam mismatch`);
        }
      }
    }
  }

  return {
    contiguous: gapsOrOverlaps.length === 0,
    adjacentPairsChecked,
    gapsOrOverlaps,
    clippedChunksWithinBounds,
  };
}

/**
 * Computes incremental chunk load/unload sets for streaming updates.
 */
export function diffLoadedChunks(
  loadedKeys: Iterable<string>,
  desiredChunks: ChunkDescriptor[],
): ChunkDiffResult {
  const loadedSet = new Set(loadedKeys);
  const desiredSet = new Set(desiredChunks.map((c) => c.key));

  const toLoad = desiredChunks.filter((chunk) => !loadedSet.has(chunk.key));
  const toUnload: string[] = [];

  for (const key of loadedSet) {
    if (!desiredSet.has(key)) {
      toUnload.push(key);
    }
  }

  return { toLoad, toUnload };
}
