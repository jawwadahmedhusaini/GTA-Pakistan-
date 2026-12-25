import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildEmpressMarketMonument } from './EmpressMarketBuilder';

function createStubHeritageMaterials(): { materials: HeritageMaterials; dispose: () => void } {
  const created = new Map<string, THREE.MeshStandardMaterial>();
  const materials = new Proxy({} as HeritageMaterials, {
    get(_target, prop: string) {
      if (prop === 'setNightFactor' || prop === 'setAnisotropy' || prop === 'dispose') {
        return () => {};
      }
      if (!created.has(prop)) {
        created.set(prop, new THREE.MeshStandardMaterial({ color: 0x742a24 }));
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

test('Stage 6: outer gallery shutters/windows and all 48 corner pavilion windows swing inward, replace dummy slabs, and toggle cleanly', () => {
  const { empress: empressBuilding, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empressBuilding, grounds, palette.materials, false);
  built.group.updateMatrixWorld(true);

  const outerOpenings = built.interactiveRig.outerGalleryOpenings;
  const pavilionWindows = built.interactiveRig.pavilionWindows;

  assert.ok(outerOpenings.length >= 60, `Expected >= 60 outer gallery openings, got ${outerOpenings.length}`);
  assert.equal(pavilionWindows.length, 48, 'Expected 4 corners × 4 faces × 3 tripartite windows = 48 pavilion windows');

  // Ensure giant dummy crimson slabs are completely removed and real interior floors/ceilings exist
  for (const corner of ['nw', 'ne', 'se', 'sw']) {
    assert.ok(built.group.getObjectByName(`turret_interior_floor_${corner}`), `Missing interior floor on ${corner}`);
    assert.ok(built.group.getObjectByName(`turret_interior_ceiling_${corner}`), `Missing interior ceiling on ${corner}`);
    for (let s = 0; s < 4; s++) {
      assert.equal(
        built.group.getObjectByName(`turret_crimson_shutter_${corner}_${s}`),
        undefined,
        `Dummy backing slab turret_crimson_shutter_${corner}_${s} must be removed`,
      );
    }
  }

  const allOpenings = [...outerOpenings, ...pavilionWindows];
  const uniqueIds = new Set<string>();
  const controller = new WorldInteractionController();
  const wpA = new THREE.Vector3();
  const wpB = new THREE.Vector3();

  for (const op of allOpenings) {
    assert.equal(uniqueIds.has(op.id), false, `Duplicate opening id ${op.id}`);
    uniqueIds.add(op.id);
    assert.equal(op.leaves.length, 2, `${op.id} must have 2 hinged leaves`);

    const p0 = op.leaves[0].pivot.position;
    const p1 = op.leaves[1].pivot.position;
    const bayCenterX = (p0.x + p1.x) * 0.5;
    const leafW = Math.abs(p1.x - p0.x) * 0.5;
    const baseZ = p0.z;

    for (const leaf of op.leaves) {
      let meshCount = 0;
      leaf.pivot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          meshCount += 1;
          const pos = (obj as THREE.Mesh).geometry.getAttribute('position');
          assert.ok(pos && pos.count > 40, `${op.id} mesh should be articulated`);
        }
      });
      assert.equal(meshCount, 2, `${op.id} leaf should have 2 merged meshes (body + brass hardware)`);

      const leafSign = leaf.pivot.position.x < bayCenterX ? 1 : -1;
      const closedTip = new THREE.Vector3(leafSign * leafW, 0.5, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        leaf.closedAngleRad,
      );
      assert.ok(
        Math.abs(leaf.pivot.position.x + closedTip.x - bayCenterX) < 0.03,
        `${op.id} closed tip should meet bay center`,
      );

      // Swing strictly INWARD (-Z in parent wall group)
      const openTip = new THREE.Vector3(leafSign * leafW, 0.5, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        leaf.openAngleRad,
      );
      assert.ok(
        baseZ + openTip.z < baseZ - leafW * 0.8,
        `${op.id} leaf must swing inward (-Z), deltaZ=${openTip.z.toFixed(2)}`,
      );
    }

    op.leaves[0].pivot.getWorldPosition(wpA);
    op.leaves[1].pivot.getWorldPosition(wpB);
    const midX = (wpA.x + wpB.x) * 0.5;
    const midZ = (wpA.z + wpB.z) * 0.5;
    assert.ok(
      Math.hypot(op.worldAnchor.x - midX, op.worldAnchor.z - midZ) < 0.12,
      `${op.id} worldAnchor drift too large`,
    );

    controller.registerMultiLeafHingeDoor(
      {
        id: op.id,
        kind: op.kind,
        label: op.label,
        openPrompt: 'Open',
        closePrompt: 'Close',
        isOpen: op.defaultOpen,
        radiusMeters: op.radiusMeters,
        worldAnchor: op.worldAnchor,
      },
      op.leaves.map((leaf) => ({
        pivot: leaf.pivot,
        axis: 'y',
        closedAngleRad: leaf.closedAngleRad,
        openAngleRad: leaf.openAngleRad,
        speedRadPerSec: 2.7,
      })),
    );
  }

  // Test toggling one closed outer shutter, one upper window, and one pavilion window
  for (const sample of [
    outerOpenings.find((o) => o.kind === 'shutter' && !o.defaultOpen)!,
    outerOpenings.find((o) => o.kind === 'window' && !o.defaultOpen)!,
    pavilionWindows.find((o) => !o.defaultOpen)!,
  ]) {
    const res = controller.triggerById(sample.id);
    assert.equal(res.handled, true);
    assert.equal(res.nextOpen, true);
    for (let i = 0; i < 40; i++) {
      controller.update(0.05, sample.worldAnchor);
    }
    for (const leaf of sample.leaves) {
      assert.ok(Math.abs(leaf.pivot.rotation.y - leaf.openAngleRad) < 0.01);
    }
  }

  controller.dispose();
  palette.dispose();
});
