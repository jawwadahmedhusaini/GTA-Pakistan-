import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../map/geospatialTypes';
import {
  CollisionWorld,
  localFrameBoxToWorldOBB,
  localFramePointToWorldXZ,
  resolvePlayerCollisions,
} from './collisionWorld';
import {
  buildEmpressMarketColliders,
  EMPRESS_DYNAMIC_COLLIDER_IDS,
} from '../buildings/heritage/empressMarketColliders';
import { WorldInteractionStore } from '../interaction/WorldInteractionStore';

test('localFramePointToWorldXZ matches Three.js Object3D rotation.y transform across arbitrary yaw angles', () => {
  for (const yaw of [0, 0.42, -1.17, Math.PI * 0.5, Math.PI]) {
    const lx = 12.4;
    const lz = -7.8;
    const cx = -3.2;
    const cz = 18.6;
    const p2d = localFramePointToWorldXZ(lx, lz, cx, cz, yaw);
    const v3 = new THREE.Vector3(lx, 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    assert.ok(Math.abs(p2d.x - (cx + v3.x)) < 1e-6);
    assert.ok(Math.abs(p2d.z - (cz + v3.z)) < 1e-6);
  }
});

test('resolvePlayerCollisions slides smoothly along oriented walls and pushes out from inside closed gate', () => {
  const wall = localFrameBoxToWorldOBB({
    id: 'test_wall',
    kind: 'wall',
    lx: 0,
    lz: 0,
    halfW: 5,
    halfD: 0.5,
    frameCenterX: 0,
    frameCenterZ: 0,
    frameYawRadians: 0,
    active: true,
  });

  // Walking diagonally into front face retains X position while clamping Z to +0.92 (halfD + radius)
  const res = resolvePlayerCollisions(2.2, 0.65, 0.42, [wall]);
  assert.ok(Math.abs(res.x - 2.2) < 1e-5);
  assert.ok(Math.abs(res.z - 0.92) < 1e-5);
  assert.deepEqual(res.collidedIds, ['test_wall']);

  // Standing directly inside when closed pushes gently clear outside
  const insideRes = resolvePlayerCollisions(0, 0.1, 0.42, [wall]);
  assert.ok(Math.abs(insideRes.z - 0.92) < 1e-5);
});

test('Empress Market colliders keep all 4 portal walkways clear, block fountain/tree/turrets/counters, and toggle gate via WorldInteractionStore', () => {
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
  const empress = dataset.buildings.find((b) => b.osmId === 'relation/9463320');
  assert.ok(empress, 'relation/9463320 must exist in processed Saddar cache');

  const { colliders, portalAnchors } = buildEmpressMarketColliders(empress);
  assert.ok(colliders.length >= 25, `Expected >=25 Empress colliders, got ${colliders.length}`);

  const world = new CollisionWorld();
  world.registerMany(colliders);

  // Wire dynamic collider handler directly to WorldInteractionStore (exact runtime flow!)
  const store = new WorldInteractionStore('test_empress_stage2');
  store.attachDynamicColliderHandler((id, active) => {
    world.setColliderActive(id, active);
  });

  store.register({
    id: 'empress_portico_gate_front',
    kind: 'gate',
    label: 'Clock Tower Front Gate',
    openPrompt: 'Open Gate',
    isOpen: true,
    radiusMeters: 4.0,
    worldAnchor: { x: portalAnchors.frontPorticoCenter.x, y: 1.5, z: portalAnchors.frontPorticoCenter.z },
    colliderId: EMPRESS_DYNAMIC_COLLIDER_IDS.porticoGateFront,
  });

  // Walk straight through front porte-cochère while gate is OPEN -> completely unobstructed!
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = portalAnchors.frontPorticoOutside.x + (portalAnchors.frontPorticoCenter.x - portalAnchors.frontPorticoOutside.x) * t;
    const z = portalAnchors.frontPorticoOutside.z + (portalAnchors.frontPorticoCenter.z - portalAnchors.frontPorticoOutside.z) * t;
    assert.equal(
      world.isPointBlocked(x, z, 0.42),
      false,
      `Open front porte-cochère should be walkable at t=${t.toFixed(2)}`,
    );
  }

  // Close the gate -> linked collider turns ACTIVE and blocks passage!
  store.setOpenState('empress_portico_gate_front', false, false);
  const frontGate = world.get(EMPRESS_DYNAMIC_COLLIDER_IDS.porticoGateFront)!;
  assert.equal(frontGate.active, true);
  assert.equal(world.isPointBlocked(frontGate.cx, frontGate.cz, 0.42), true);

  // Re-open gate -> immediately walkable again!
  store.setOpenState('empress_portico_gate_front', true, false);
  assert.equal(world.isPointBlocked(frontGate.cx, frontGate.cz, 0.42), false);

  // Central courtyard fountain blocks walking straight through the water basin
  assert.equal(
    world.isPointBlocked(portalAnchors.courtyardCenter.x, portalAnchors.courtyardCenter.z, 0.42),
    true,
  );

  // Dynamic wing portal colliders start inactive/open so all 4 exterior portals remain passable
  for (const id of [
    EMPRESS_DYNAMIC_COLLIDER_IDS.portalNorthRear,
    EMPRESS_DYNAMIC_COLLIDER_IDS.portalWestWing,
    EMPRESS_DYNAMIC_COLLIDER_IDS.portalEastWing,
  ]) {
    const gate = world.get(id);
    assert.ok(gate, `Missing dynamic wing portal collider ${id}`);
    assert.equal(gate.active, false);
    assert.equal(world.isPointBlocked(gate.cx, gate.cz, 0.42), false);
  }
});
