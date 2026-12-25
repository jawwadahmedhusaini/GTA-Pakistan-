import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { CollisionWorld } from '../../physics/collisionWorld';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildStPatricksCompound } from './StPatricksCathedralBuilder';
import {
  buildStPatricksColliders,
  ST_PATRICKS_DYNAMIC_COLLIDER_IDS,
} from './stPatricksColliders';
import { ST_PATRICKS_PARISH_BUILDING_IDS } from './StPatricksParishBuildingsBuilder';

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

function loadSaddarDataset(): ProcessedMapDataset {
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
}

test('Stage 2 (St. Patrick\'s): all 4 compound and NW garden double gates have latch/bolt hardware, real hinge pivots, and sync dynamic colliders', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(compound && cathedral && monument);
  const parishBuildings = dataset.buildings.filter((b) => ST_PATRICKS_PARISH_BUILDING_IDS.has(b.osmId));

  const palette = createStubHeritageMaterials();
  const built = buildStPatricksCompound(
    compound,
    cathedral,
    monument,
    palette.materials,
    false,
    { parishBuildings, roads: dataset.roads },
  );
  built.group.updateMatrixWorld(true);

  const rig = built.compoundInteractiveRig;
  assert.ok(rig, 'Expected compoundInteractiveRig on buildStPatricksCompound result');
  assert.equal(rig.gates.length, 4, `Expected 4 compound & garden double gates, got ${rig.gates.length}`);

  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings,
    roads: dataset.roads,
  });
  const collisionWorld = new CollisionWorld();
  collisionWorld.registerMany(cols.colliders);

  const controller = new WorldInteractionController();
  controller.attachDynamicColliderHandler((id, active) => {
    collisionWorld.setColliderActive(id, active);
  });

  const expectedIds = new Set<string>([
    'stpat_gate_sw_main',
    'stpat_gate_north',
    'stpat_gate_se',
    'stpat_gate_nw_garden',
  ]);
  const expectedCols = new Set<string>([
    ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateSwMain,
    ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateNorth,
    ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateSe,
    ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateNwGarden,
  ]);

  const seenIds = new Set<string>();
  const wp = new THREE.Vector3();

  for (const gate of rig.gates) {
    assert.equal(seenIds.has(gate.id), false, `Duplicate gate id ${gate.id}`);
    seenIds.add(gate.id);
    assert.ok(expectedIds.has(gate.id), `Unexpected gate id ${gate.id}`);
    assert.ok(expectedCols.has(gate.colliderId), `Unexpected colliderId ${gate.colliderId}`);
    assert.equal(gate.leaves.length, 2, `${gate.id} should have 2 hinged gate leaves`);

    for (const leaf of gate.leaves) {
      const swingDelta = Math.abs(leaf.openAngleRad - leaf.closedAngleRad);
      assert.ok(swingDelta >= 1.1 && swingDelta <= 1.65, `${gate.id} leaf swing ${swingDelta.toFixed(2)} rad out of range`);

      // Verify latch and drop-bolt hardware exist inside each leaf
      let hasLatch = false;
      let hasBolt = false;
      leaf.pivot.traverse((obj) => {
        if (obj.name.includes('_latch_')) hasLatch = true;
        if (obj.name.includes('_bolt_')) hasBolt = true;
      });
      assert.equal(hasLatch, true, `${gate.id} leaf missing latch bar hardware`);
      assert.equal(hasBolt, true, `${gate.id} leaf missing drop-bolt hardware`);
    }

    // Verify worldAnchor lies close to the actual gate pivot midpoint
    gate.leaves[0].pivot.getWorldPosition(wp);
    const dist = Math.hypot(gate.worldAnchor.x - wp.x, gate.worldAnchor.z - wp.z);
    assert.ok(dist < 5.0, `${gate.id} worldAnchor too far from leaf pivot (${dist.toFixed(2)}m)`);

    controller.registerMultiLeafHingeDoor(
      {
        id: gate.id,
        kind: 'gate',
        label: gate.label,
        openPrompt: 'Open Gate',
        closePrompt: 'Close Gate',
        isOpen: gate.defaultOpen,
        radiusMeters: 4.5,
        colliderId: gate.colliderId,
        worldAnchor: gate.worldAnchor,
      },
      gate.leaves,
    );

    // Starts open -> collider inactive
    assert.equal(collisionWorld.get(gate.colliderId)?.active, false, `${gate.id} collider should start inactive (open)`);

    // Close gate -> collider activates!
    const closeRes = controller.triggerById(gate.id);
    assert.equal(closeRes.handled, true);
    assert.equal(collisionWorld.get(gate.colliderId)?.active, true, `${gate.id} collider must activate when closed`);

    // Re-open gate -> collider deactivates again!
    const openRes = controller.triggerById(gate.id);
    assert.equal(openRes.handled, true);
    assert.equal(collisionWorld.get(gate.colliderId)?.active, false, `${gate.id} collider must deactivate when re-opened`);
  }

  // Verify damped animation converges cleanly toward closed angle
  const mainGate = rig.gates.find((g) => g.id === 'stpat_gate_sw_main')!;
  controller.triggerById(mainGate.id);
  for (let s = 0; s < 60; s++) {
    controller.update(0.05, { x: 0, y: 0, z: 0 });
  }
  for (const leaf of mainGate.leaves) {
    assert.ok(
      Math.abs(leaf.pivot.rotation.y - leaf.closedAngleRad) < 0.05,
      `Expected ${mainGate.id} leaf to converge to closedAngleRad`,
    );
  }

  controller.dispose();
  palette.dispose();
});
