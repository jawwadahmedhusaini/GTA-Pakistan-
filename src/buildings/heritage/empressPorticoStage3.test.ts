import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import { CollisionWorld } from '../../physics/collisionWorld';
import { type HeritageMaterials } from './HeritageMaterials';
import { buildEmpressMarketMonument } from './EmpressMarketBuilder';
import {
  buildEmpressMarketColliders,
  EMPRESS_DYNAMIC_COLLIDER_IDS,
} from './empressMarketColliders';

function createStubHeritageMaterials(): { materials: HeritageMaterials; dispose: () => void } {
  const created = new Map<string, THREE.MeshStandardMaterial>();
  const colors: Record<string, number> = {
    gizriSandstone: 0xc9a572,
    empressCarvedStone: 0xbc8d55,
    empressCementDado: 0x9e9c94,
    wroughtIron: 0x26282a,
    agedBrass: 0xc99a3e,
    courtyardFlagstone: 0xb8a890,
    archInteriorShadow: 0x3b332b,
    empressCorrugatedZinc: 0xa4988a,
  };
  const materials = new Proxy({} as HeritageMaterials, {
    get(_target, prop: string) {
      if (prop === 'setNightFactor' || prop === 'setAnisotropy' || prop === 'dispose') {
        return () => {};
      }
      if (!created.has(prop)) {
        created.set(prop, new THREE.MeshStandardMaterial({ color: colors[prop] ?? 0xaaaaaa }));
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

test('Stage 3: Clock Tower double gates meet closed, swing inward, and sync dynamic colliders + lantern switch', () => {
  const { empress: empressBuilding, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empressBuilding, grounds, palette.materials, false);
  built.group.updateMatrixWorld(true);

  const rig = built.interactiveRig;
  assert.ok(rig, 'Expected Empress Market interactiveRig');
  assert.equal(rig.frontGate.leaves.length, 2, 'Front porte-cochère gate must have 2 hinged leaves');
  assert.equal(
    rig.courtyardGate.leaves.length,
    2,
    'Courtyard porte-cochère gate must have 2 hinged leaves',
  );

  // 1. Geometry check: closed leaves meet cleanly near archway centerline (x = 0),
  // and open leaves swing strictly INWARD toward tower center (|z| decreases).
  const checkGateLeaves = (
    name: string,
    gate: typeof rig.frontGate,
  ) => {
    const tower = gate.leaves[0].pivot.parent;
    assert.ok(tower, `${name} leaf pivot must be parented inside Clock Tower group`);
    const closedTipXs: number[] = [];

    for (let i = 0; i < gate.leaves.length; i++) {
      const leaf = gate.leaves[i];
      const leafSign = leaf.pivot.position.x < 0 ? 1 : -1;
      const localTipX = leafSign * 2.44;
      const baseZ = leaf.pivot.position.z;

      // Test closed position
      leaf.pivot.rotation.y = leaf.closedAngleRad;
      const closedTip = new THREE.Vector3(localTipX, 1.0, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        leaf.closedAngleRad,
      );
      const closedWorldTipX = leaf.pivot.position.x + closedTip.x;
      closedTipXs.push(closedWorldTipX);
      assert.ok(
        Math.abs(closedWorldTipX) < 0.15,
        `${name} leaf ${i} closed tip should meet centerline x=0, got ${closedWorldTipX.toFixed(3)}`,
      );

      // Test open position swings INWARD toward tower tunnel center z = 0
      const openTip = new THREE.Vector3(localTipX, 1.0, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        leaf.openAngleRad,
      );
      const openTipZ = baseZ + openTip.z;
      assert.ok(
        Math.abs(openTipZ) < Math.abs(baseZ) - 1.5,
        `${name} leaf ${i} must swing inward toward z=0 (baseZ=${baseZ.toFixed(2)}, openTipZ=${openTipZ.toFixed(2)})`,
      );

      // Restore open state for subsequent controller test
      leaf.pivot.rotation.y = leaf.openAngleRad;
    }

    assert.ok(
      Math.abs(closedTipXs[0] - closedTipXs[1]) < 0.1,
      `${name} leaves should meet snugly without gap (got ${closedTipXs.map((n) => n.toFixed(3)).join(', ')})`,
    );
  };

  checkGateLeaves('frontGate', rig.frontGate);
  checkGateLeaves('courtyardGate', rig.courtyardGate);

  // 2. Verify lanternSwitch worldAnchor matches actual world position of switchBoxGroup
  const switchWorldPos = new THREE.Vector3();
  rig.lanternSwitch.switchBoxGroup.getWorldPosition(switchWorldPos);
  const anchorDist = switchWorldPos.distanceTo(
    new THREE.Vector3(
      rig.lanternSwitch.worldAnchor.x,
      rig.lanternSwitch.worldAnchor.y,
      rig.lanternSwitch.worldAnchor.z,
    ),
  );
  assert.ok(
    anchorDist < 0.25,
    `lanternSwitch worldAnchor should match switchBoxGroup world position (drift=${anchorDist.toFixed(3)}m)`,
  );

  // 3. Wire CollisionWorld + WorldInteractionController and test live toggling
  const collisionWorld = new CollisionWorld();
  const cols = buildEmpressMarketColliders(empressBuilding);
  collisionWorld.registerMany(cols.colliders);

  const controller = new WorldInteractionController();
  controller.attachDynamicColliderHandler((id, active) => {
    collisionWorld.setColliderActive(id, active);
  });

  // Start open so porte-cochère is passable
  assert.equal(collisionWorld.get(EMPRESS_DYNAMIC_COLLIDER_IDS.porticoGateFront)?.active, false);

  controller.registerMultiLeafHingeDoor(
    {
      id: rig.frontGate.id,
      kind: 'gate',
      label: rig.frontGate.label,
      openPrompt: 'Open Gate',
      closePrompt: 'Close Gate',
      isOpen: true,
      radiusMeters: 4.5,
      colliderId: rig.frontGate.colliderId,
      worldAnchor: rig.frontGate.worldAnchor,
    },
    rig.frontGate.leaves.map((leaf) => ({
      pivot: leaf.pivot,
      axis: 'y',
      closedAngleRad: leaf.closedAngleRad,
      openAngleRad: leaf.openAngleRad,
      speedRadPerSec: 2.2,
    })),
  );

  controller.registerInteractableObject(rig.lanternSwitch.switchBoxGroup, {
    id: rig.lanternSwitch.id,
    kind: 'switch',
    label: rig.lanternSwitch.label,
    openPrompt: 'Turn On Lantern',
    closePrompt: 'Turn Off Lantern',
    isActive: true,
    radiusMeters: 3.2,
    worldAnchor: rig.lanternSwitch.worldAnchor,
    onInteract: (rec) => {
      const next = !rec.isActive;
      rig.lanternSwitch.setPowerOn(next);
      return { handled: true, id: rec.id, kind: 'switch', nextActive: next, message: 'toggled' };
    },
  });

  // Close front gate -> collider becomes active & both leaves step smoothly toward closedAngleRad (0)
  const closeRes = controller.triggerById(rig.frontGate.id);
  assert.equal(closeRes.handled, true);
  assert.equal(closeRes.nextOpen, false);
  assert.equal(
    collisionWorld.get(EMPRESS_DYNAMIC_COLLIDER_IDS.porticoGateFront)?.active,
    true,
    'Closing front gate must activate its dynamic collider',
  );

  for (let i = 0; i < 40; i++) {
    controller.update(0.05, rig.frontGate.worldAnchor);
  }
  for (const leaf of rig.frontGate.leaves) {
    assert.ok(
      Math.abs(leaf.pivot.rotation.y - leaf.closedAngleRad) < 0.01,
      `Expected leaf to converge to closed angle 0, got ${leaf.pivot.rotation.y}`,
    );
  }

  // Toggle lantern switch OFF -> point light drops to 0, emissive 0, lever flips downward
  const leverOnZ = rig.lanternSwitch.leverPivot.rotation.z;
  assert.ok(rig.lanternSwitch.pointLight.intensity > 0, 'Lantern should start ON');
  const offRes = controller.triggerById(rig.lanternSwitch.id);
  assert.equal(offRes.handled, true);
  assert.equal(offRes.nextActive, false);
  assert.equal(rig.lanternSwitch.pointLight.intensity, 0);
  assert.equal(rig.lanternSwitch.lanternMat.emissiveIntensity, 0);
  assert.equal(rig.lanternSwitch.leverPivot.rotation.z, -leverOnZ);

  // Toggle lantern switch back ON + verify night factor modulation
  const onRes = controller.triggerById(rig.lanternSwitch.id);
  assert.equal(onRes.handled, true);
  assert.equal(onRes.nextActive, true);
  rig.lanternSwitch.updateNight(1.0);
  assert.ok(rig.lanternSwitch.pointLight.intensity >= 25);
  assert.ok(rig.lanternSwitch.lanternMat.emissiveIntensity >= 2.0);

  controller.dispose();
  palette.dispose();
});
