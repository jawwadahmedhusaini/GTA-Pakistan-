import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import { CollisionWorld } from '../../physics/collisionWorld';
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
        created.set(prop, new THREE.MeshStandardMaterial({ color: 0xdedcd4 }));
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

test('Stage 5: courtyard arcade louvered double shutters swing inward into market halls, share valid merged geometry, and toggle live colliders', () => {
  const { empress: empressBuilding, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empressBuilding, grounds, palette.materials, false);
  built.group.updateMatrixWorld(true);

  const shutters = built.interactiveRig.courtyardShutters;
  assert.ok(
    shutters.length >= 20,
    `Expected >= 20 courtyard shutter bays, got ${shutters.length}`,
  );

  const hasClosedDefault = shutters.some((s) => !s.defaultOpen);
  const hasOpenDefault = shutters.some((s) => s.defaultOpen);
  assert.ok(hasClosedDefault && hasOpenDefault, 'Expected realistic mix of open and closed shutters');

  const collisionWorld = new CollisionWorld();
  const controller = new WorldInteractionController();
  controller.attachDynamicColliderHandler((id, active) => {
    collisionWorld.setColliderActive(id, active);
  });

  const wpA = new THREE.Vector3();
  const wpB = new THREE.Vector3();
  const uniqueIds = new Set<string>();

  for (const shutter of shutters) {
    assert.equal(uniqueIds.has(shutter.id), false, `Duplicate shutter id ${shutter.id}`);
    uniqueIds.add(shutter.id);
    assert.equal(shutter.leaves.length, 2, `${shutter.id} must have 2 hinged leaves`);

    const leafW = shutter.colliderSpec.halfW;
    const baseZ = shutter.leaves[0].pivot.position.z;
    const bayCenterX = (shutter.leaves[0].pivot.position.x + shutter.leaves[1].pivot.position.x) * 0.5;

    for (const leaf of shutter.leaves) {
      // Check geometry is valid and non-empty (louver slats + hardware merged)
      let meshCount = 0;
      leaf.pivot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          meshCount += 1;
          const pos = (obj as THREE.Mesh).geometry.getAttribute('position');
          assert.ok(pos && pos.count > 100, `${shutter.id} mesh should have detailed vertices`);
          for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 24))) {
            assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
          }
        }
      });
      assert.equal(meshCount, 2, `${shutter.id} leaf should have 2 merged meshes (body + brass hardware)`);

      const leafSign = leaf.pivot.position.x < bayCenterX ? 1 : -1;
      const closedTip = new THREE.Vector3(leafSign * leafW, 1.0, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        leaf.closedAngleRad,
      );
      const closedX = leaf.pivot.position.x + closedTip.x;
      assert.ok(
        Math.abs(closedX - bayCenterX) < 0.02,
        `${shutter.id} leaf should meet bay center cleanly`,
      );

      // Swing strictly INWARD into the market hall (+Z in wingGroup space)
      const openTip = new THREE.Vector3(leafSign * leafW, 1.0, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        leaf.openAngleRad,
      );
      assert.ok(
        baseZ + openTip.z > baseZ + 0.65,
        `${shutter.id} leaf must swing inward (+Z into hall), deltaZ=${openTip.z.toFixed(2)}`,
      );
    }

    // Verify worldAnchor & collider center match leaf midpoint
    shutter.leaves[0].pivot.getWorldPosition(wpA);
    shutter.leaves[1].pivot.getWorldPosition(wpB);
    const midX = (wpA.x + wpB.x) * 0.5;
    const midZ = (wpA.z + wpB.z) * 0.5;
    assert.ok(Math.hypot(shutter.worldAnchor.x - midX, shutter.worldAnchor.z - midZ) < 0.1);
    assert.ok(Math.hypot(shutter.colliderSpec.cx - midX, shutter.colliderSpec.cz - midZ) < 0.1);

    collisionWorld.register({
      shape: 'obb',
      id: shutter.colliderId,
      group: 'empress_courtyard_shutters',
      kind: 'gate',
      cx: shutter.colliderSpec.cx,
      cz: shutter.colliderSpec.cz,
      halfW: shutter.colliderSpec.halfW,
      halfD: shutter.colliderSpec.halfD,
      yawRadians: shutter.colliderSpec.yawRadians,
      active: !shutter.defaultOpen,
    });
    controller.registerMultiLeafHingeDoor(
      {
        id: shutter.id,
        kind: 'shutter',
        label: shutter.label,
        openPrompt: 'Open Shutter',
        closePrompt: 'Close Shutter',
        isOpen: shutter.defaultOpen,
        radiusMeters: 3.1,
        colliderId: shutter.colliderId,
        worldAnchor: shutter.worldAnchor,
      },
      shutter.leaves.map((leaf) => ({
        pivot: leaf.pivot,
        axis: 'y',
        closedAngleRad: leaf.closedAngleRad,
        openAngleRad: leaf.openAngleRad,
        speedRadPerSec: 2.6,
      })),
    );
  }

  // Test toggling a closed shutter open -> collider deactivates, leaves animate inward
  const closedShutter = shutters.find((s) => !s.defaultOpen)!;
  assert.equal(collisionWorld.get(closedShutter.colliderId)?.active, true);
  assert.equal(
    collisionWorld.isPointBlocked(closedShutter.colliderSpec.cx, closedShutter.colliderSpec.cz, 0.42),
    true,
  );
  const openRes = controller.triggerById(closedShutter.id);
  assert.equal(openRes.handled, true);
  assert.equal(openRes.nextOpen, true);
  assert.equal(collisionWorld.get(closedShutter.colliderId)?.active, false);
  assert.equal(
    collisionWorld.isPointBlocked(closedShutter.colliderSpec.cx, closedShutter.colliderSpec.cz, 0.42),
    false,
  );

  for (let i = 0; i < 40; i++) {
    controller.update(0.05, closedShutter.worldAnchor);
  }
  for (const leaf of closedShutter.leaves) {
    assert.ok(Math.abs(leaf.pivot.rotation.y - leaf.openAngleRad) < 0.01);
  }

  // Toggle back closed -> collider re-activates
  const closeRes = controller.triggerById(closedShutter.id);
  assert.equal(closeRes.handled, true);
  assert.equal(closeRes.nextOpen, false);
  assert.equal(collisionWorld.get(closedShutter.colliderId)?.active, true);

  controller.dispose();
  palette.dispose();
});
