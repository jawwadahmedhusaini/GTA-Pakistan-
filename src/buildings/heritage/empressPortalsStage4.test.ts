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
import {
  buildEmpressMarketColliders,
  EMPRESS_DYNAMIC_COLLIDER_IDS,
} from './empressMarketColliders';

function createStubHeritageMaterials(): { materials: HeritageMaterials; dispose: () => void } {
  const created = new Map<string, THREE.MeshStandardMaterial>();
  const materials = new Proxy({} as HeritageMaterials, {
    get(_target, prop: string) {
      if (prop === 'setNightFactor' || prop === 'setAnisotropy' || prop === 'dispose') {
        return () => {};
      }
      if (!created.has(prop)) {
        created.set(prop, new THREE.MeshStandardMaterial({ color: 0x999999 }));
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

test('Stage 4: all 3 projecting wing central portal double doors align with walls/colliders, swing inward, and include exterior granite aprons', () => {
  const { empress: empressBuilding, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empressBuilding, grounds, palette.materials, false);
  built.group.updateMatrixWorld(true);

  const portalDoors = built.interactiveRig.wingPortalDoors;
  assert.equal(portalDoors.length, 3, 'Expected 3 projecting wing portal double doors');

  const expectedColliderIds = new Set<string>([
    EMPRESS_DYNAMIC_COLLIDER_IDS.portalNorthRear,
    EMPRESS_DYNAMIC_COLLIDER_IDS.portalWestWing,
    EMPRESS_DYNAMIC_COLLIDER_IDS.portalEastWing,
  ]);

  const collisionWorld = new CollisionWorld();
  const cols = buildEmpressMarketColliders(empressBuilding);
  collisionWorld.registerMany(cols.colliders);

  const controller = new WorldInteractionController();
  controller.attachDynamicColliderHandler((id, active) => {
    collisionWorld.setColliderActive(id, active);
  });

  const wpA = new THREE.Vector3();
  const wpB = new THREE.Vector3();

  for (const door of portalDoors) {
    assert.ok(expectedColliderIds.has(door.colliderId), `Unexpected colliderId ${door.colliderId}`);
    expectedColliderIds.delete(door.colliderId);
    assert.equal(door.leaves.length, 2, `${door.id} must have 2 hinged leaves`);

    // Confirm exterior threshold apron, 3 steps, cheek walls, sill, transom, and bracket lantern exist
    const wingName = door.id.replace('empress_portal_', '');
    const portalGroup = built.group.getObjectByName(`${wingName}_center_portal`);
    assert.ok(portalGroup, `Missing ${wingName}_center_portal group`);
    for (const part of [
      `${wingName}_portal_sill`,
      `${wingName}_portal_step_0`,
      `${wingName}_portal_step_1`,
      `${wingName}_portal_step_2`,
      `${wingName}_portal_apron`,
      `${wingName}_portal_cheek_-1`,
      `${wingName}_portal_cheek_1`,
      `${wingName}_portal_transom`,
      `${wingName}_portal_bracket_lantern`,
    ]) {
      assert.ok(portalGroup.getObjectByName(part), `Missing ${part} on ${wingName} portal`);
    }

    // Verify closed meeting seam & strictly inward swing (-Z inside portalGroup)
    const closedTips: number[] = [];
    for (let i = 0; i < door.leaves.length; i++) {
      const leaf = door.leaves[i];
      const leafSign = leaf.pivot.position.x < 0 ? 1 : -1;
      const localTipX = leafSign * 1.81;
      const baseZ = leaf.pivot.position.z;

      const closedTip = new THREE.Vector3(localTipX, 1.0, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        leaf.closedAngleRad,
      );
      const closedX = leaf.pivot.position.x + closedTip.x;
      closedTips.push(closedX);
      assert.ok(
        Math.abs(closedX) < 0.08,
        `${door.id} leaf ${i} closed tip should meet x=0, got ${closedX.toFixed(3)}`,
      );

      const openTip = new THREE.Vector3(localTipX, 1.0, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        leaf.openAngleRad,
      );
      const openZ = baseZ + openTip.z;
      assert.ok(
        openZ < baseZ - 1.3,
        `${door.id} leaf ${i} must swing inward (-Z): baseZ=${baseZ.toFixed(2)}, openZ=${openZ.toFixed(2)}`,
      );
    }
    assert.ok(
      Math.abs(closedTips[0] - closedTips[1]) < 0.08,
      `${door.id} leaves should meet tightly without a gap`,
    );

    // Verify worldAnchor matches actual midpoint of the 2 leaf pivots
    door.leaves[0].pivot.getWorldPosition(wpA);
    door.leaves[1].pivot.getWorldPosition(wpB);
    const midX = (wpA.x + wpB.x) * 0.5;
    const midZ = (wpA.z + wpB.z) * 0.5;
    const anchorDrift = Math.hypot(door.worldAnchor.x - midX, door.worldAnchor.z - midZ);
    assert.ok(
      anchorDrift < 0.15,
      `${door.id} worldAnchor drift too large (${anchorDrift.toFixed(3)}m)`,
    );

    // Verify dynamic collider center matches the actual door midpoint
    const col = collisionWorld.get(door.colliderId);
    assert.ok(col && col.shape === 'obb', `Expected OBB collider ${door.colliderId}`);
    const colDrift = Math.hypot(col.cx - midX, col.cz - midZ);
    assert.ok(
      colDrift < 0.2,
      `${door.id} collider drift too large (${colDrift.toFixed(3)}m)`,
    );
    assert.equal(col.active, false, `${door.id} collider must start inactive (open)`);

    // Register & test close -> collider blocks -> re-open -> clear
    controller.registerMultiLeafHingeDoor(
      {
        id: door.id,
        kind: 'door',
        label: door.label,
        openPrompt: 'Open Door',
        closePrompt: 'Close Door',
        isOpen: true,
        radiusMeters: 4.2,
        colliderId: door.colliderId,
        worldAnchor: door.worldAnchor,
      },
      door.leaves.map((leaf) => ({
        pivot: leaf.pivot,
        axis: 'y',
        closedAngleRad: leaf.closedAngleRad,
        openAngleRad: leaf.openAngleRad,
        speedRadPerSec: 2.5,
      })),
    );

    const closeRes = controller.triggerById(door.id);
    assert.equal(closeRes.handled, true);
    assert.equal(closeRes.nextOpen, false);
    assert.equal(collisionWorld.get(door.colliderId)?.active, true);
    assert.equal(collisionWorld.isPointBlocked(col.cx, col.cz, 0.42), true);

    for (let s = 0; s < 40; s++) {
      controller.update(0.05, door.worldAnchor);
    }
    for (const leaf of door.leaves) {
      assert.ok(Math.abs(leaf.pivot.rotation.y - leaf.closedAngleRad) < 0.01);
    }

    const openRes = controller.triggerById(door.id);
    assert.equal(openRes.handled, true);
    assert.equal(openRes.nextOpen, true);
    assert.equal(collisionWorld.get(door.colliderId)?.active, false);
    assert.equal(collisionWorld.isPointBlocked(col.cx, col.cz, 0.42), false);
  }

  assert.equal(expectedColliderIds.size, 0, 'Every wing portal collider should be bound');
  controller.dispose();
  palette.dispose();
});
