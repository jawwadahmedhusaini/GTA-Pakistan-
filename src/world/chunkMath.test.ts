import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkCoordToWorldCenter,
  computeDesiredChunks,
  diffLoadedChunks,
  verifyChunkGridContinuity,
  worldToChunkCoord,
} from './chunkMath';

test('worldToChunkCoord maps origin and chunk boundaries deterministically', () => {
  const originChunk = worldToChunkCoord(0, 0, 200);
  assert.deepEqual(originChunk, { cx: 0, cz: 0, key: '0:0' });

  const insideOrigin = worldToChunkCoord(99, -99, 200);
  assert.equal(insideOrigin.key, '0:0');

  const eastChunk = worldToChunkCoord(150, 0, 200);
  assert.deepEqual(eastChunk, { cx: 1, cz: 0, key: '1:0' });
  assert.deepEqual(chunkCoordToWorldCenter(1, 0, 200), { x: 200, z: 0 });
});

test('computeDesiredChunks sorts nearest-first and clips border chunks to playable Saddar bounds', () => {
  const explicitBounds = { minX: -1000, maxX: 1000, minZ: -980.23, maxZ: 984.66 };
  const desired = computeDesiredChunks(0, 0, 200, 6, 1000, 1000, explicitBounds);
  assert.ok(desired.length > 0);
  assert.equal(desired[0].key, '0:0');
  assert.equal(desired[0].insidePlayableDistrict, true);

  for (let i = 1; i < desired.length; i++) {
    assert.ok(desired[i].distanceSqChunks >= desired[i - 1].distanceSqChunks);
  }

  // Border chunk cx=5 spans [900, 1100], so clipped X stops cleanly at 1000
  const eastEdge = desired.find((c) => c.cx === 5 && c.cz === 0);
  assert.ok(eastEdge);
  assert.equal(eastEdge.insidePlayableDistrict, true);
  assert.deepEqual(eastEdge.playableClippedBounds, {
    minX: 900,
    maxX: 1000,
    minZ: -100,
    maxZ: 100,
  });

  // Chunk cx=6 starts at x=1100 -> strictly outside playable bounds
  const farEast = desired.find((c) => c.cx === 6 && c.cz === 0);
  assert.ok(farEast);
  assert.equal(farEast.insidePlayableDistrict, false);
  assert.equal(farEast.playableClippedBounds, null);

  const continuity = verifyChunkGridContinuity(desired, explicitBounds);
  assert.equal(continuity.contiguous, true);
  assert.equal(continuity.clippedChunksWithinBounds, true);
  assert.ok(continuity.adjacentPairsChecked > 100);
});

test('diffLoadedChunks computes incremental load and unload sets on movement', () => {
  const initialDesired = computeDesiredChunks(0, 0, 200, 1, 1000, 1000);
  const initialKeys = initialDesired.map((c) => c.key);

  const movedDesired = computeDesiredChunks(200, 0, 200, 1, 1000, 1000);
  const diff = diffLoadedChunks(initialKeys, movedDesired);

  assert.ok(diff.toLoad.some((c) => c.cx === 2 && c.cz === 0));
  assert.ok(diff.toUnload.includes('-1:0'));
});

test('computeDesiredChunks with aerial radius=8 covers all four 2 km x 2 km corner chunks seamlessly', () => {
  const bounds = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
  const desired = computeDesiredChunks(0, 0, 200, 8, 1000, 1000, bounds);
  const playableKeys = new Set(
    desired.filter((c) => c.insidePlayableDistrict).map((c) => c.key),
  );

  for (const cornerKey of ['5:5', '5:-5', '-5:5', '-5:-5']) {
    assert.ok(playableKeys.has(cornerKey), `Expected corner chunk ${cornerKey} inside playable district`);
  }
  assert.equal(playableKeys.size, 121, '11x11 chunk grid covering [-1000, 1000]^2');

  const continuity = verifyChunkGridContinuity(desired, bounds);
  assert.equal(continuity.contiguous, true);
  assert.equal(continuity.clippedChunksWithinBounds, true);
});
