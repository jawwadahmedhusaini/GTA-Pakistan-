import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildEmpressMarketMonument } from './EmpressMarketBuilder';
import { STAGE8_STALL_WINGS } from './EmpressMarketStallsBuilder';

function createStubHeritageMaterials(): { materials: HeritageMaterials; dispose: () => void } {
  const created = new Map<string, THREE.MeshStandardMaterial>();
  const materials = new Proxy({} as HeritageMaterials, {
    get(_target, prop: string) {
      if (prop === 'setNightFactor' || prop === 'setAnisotropy' || prop === 'dispose') {
        return () => {};
      }
      if (!created.has(prop)) {
        created.set(prop, new THREE.MeshStandardMaterial({ color: 0xe2ded6 }));
      }
      return created.get(prop);
    },
  });
  return {
    materials,
    dispose: () => {
      for (const m of created.values()) m.dispose();
      created.clear();
    },
  };
}

function loadEmpressDataset() {
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  const raw = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
  const empress = raw.buildings.find((b) => b.osmId === 'relation/9463320');
  const grounds = raw.landUse.find((lu) => lu.osmId === 'way/681523985');
  assert.ok(empress, 'Expected Empress Market (relation/9463320) in processed Saddar dataset');
  return { empress, grounds };
}

test('Stage 8: Front and Rear wings have furnished market stalls with valid props, signboards, goods metadata, and interaction triggers', () => {
  const { empress: empressBuilding, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empressBuilding, grounds, palette.materials, false);
  built.group.updateMatrixWorld(true);

  const stalls = built.interactiveRig.stalls;
  assert.ok(stalls.length >= 9, `Expected >= 9 furnished Stage 8 stalls, got ${stalls.length}`);

  // Stage 8 Front & Rear wing stalls remain intact alongside Stage 9 West & East wings
  const stage8Stalls = stalls.filter((s) => STAGE8_STALL_WINGS.has(s.wingName));
  assert.ok(stage8Stalls.length >= 9, `Expected >= 9 furnished Stage 8 stalls, got ${stage8Stalls.length}`);

  const wingsSeen = new Set(stage8Stalls.map((s) => s.wingName));
  assert.ok(wingsSeen.has('north_rear'), 'Expected stalls in north_rear wing');
  assert.ok(wingsSeen.has('shahrah_front_west'), 'Expected stalls in shahrah_front_west wing');
  assert.ok(wingsSeen.has('shahrah_front_east'), 'Expected stalls in shahrah_front_east wing');

  const archetypes = new Set(stage8Stalls.map((s) => s.archetype));
  assert.equal(archetypes.size, 6, `Expected all 6 Stage 8 stall archetypes, got ${archetypes.size}`);

  const controller = new WorldInteractionController();
  const uniqueIds = new Set<string>();
  const wp = new THREE.Vector3();

  for (const stall of stalls) {
    assert.equal(uniqueIds.has(stall.id), false, `Duplicate stall id ${stall.id}`);
    uniqueIds.add(stall.id);
    assert.ok(stall.goods.length >= 3, `${stall.id} should list at least 3 stocked goods`);
    assert.ok(stall.stallNumber.length >= 4);

    // Every stall should have substantial prop geometry (canopy posts, signboard, sacks, merchandise)
    let meshCount = 0;
    stall.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount += 1;
        const pos = (obj as THREE.Mesh).geometry.getAttribute('position');
        assert.ok(pos && pos.count > 0);
      }
    });
    assert.ok(meshCount >= 12, `${stall.id} expected >= 12 merchandise/frame meshes, got ${meshCount}`);

    // Verify worldAnchor sits right in front of the stall counter (< 1.1m from stall group origin)
    stall.group.getWorldPosition(wp);
    const dist = Math.hypot(stall.worldAnchor.x - wp.x, stall.worldAnchor.z - wp.z);
    assert.ok(dist < 1.1, `${stall.id} worldAnchor too far from counter (${dist.toFixed(2)}m)`);

    controller.registerInteractableObject(stall.group, {
      id: stall.id,
      kind: 'stall',
      label: `${stall.tradeName} (${stall.stallNumber})`,
      openPrompt: 'Inspect Stall',
      isActive: true,
      radiusMeters: 3.1,
      worldAnchor: stall.worldAnchor,
      onInteract: () => ({
        handled: true,
        id: stall.id,
        kind: 'stall',
        message: `${stall.tradeName} — ${stall.vendorName}`,
      }),
    });
  }

  const sample = stalls[0];
  const res = controller.triggerById(sample.id);
  assert.equal(res.handled, true);
  assert.equal(res.kind, 'stall');
  assert.ok(res.message && res.message.includes(sample.tradeName));

  controller.dispose();
  palette.dispose();
});
