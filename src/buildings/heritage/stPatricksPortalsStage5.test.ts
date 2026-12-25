import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildStPatricksCathedral } from './StPatricksCathedralBuilder';
import { buildStPatricksColliders } from './stPatricksColliders';
import { CollisionWorld } from '../../physics/collisionWorld';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';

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
  const filePath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as ProcessedMapDataset;
}

test('Stage 5 (St. Patrick\'s): West portal and side-aisle teak doors pivot on true jamb hinges and sync dynamic colliders', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(cathedral, 'Expected St. Patrick\'s Cathedral way/681523986');

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksCathedral(cathedral, stubMats.materials, false);
  const rig = built.cathedralInteractiveRig;
  assert.ok(rig, 'Expected cathedralInteractiveRig on buildStPatricksCathedral result');

  // 3 West Gothic portal doors + 4 side-aisle bay double doors + 1 East Sacristy back door = 8 interactive double doors
  assert.equal(rig.doors.length, 8);
  const expectedIds = [
    'stpat_portal_west_main',
    'stpat_portal_west_north',
    'stpat_portal_west_south',
    'stpat_portal_side_nw',
    'stpat_portal_side_ne',
    'stpat_portal_side_sw',
    'stpat_portal_side_se',
    'stpat_portal_east_sacristy',
  ];
  const doors = rig.doors;
  for (const id of expectedIds) {
    const matchedDoor = doors.find((d) => d.id === id);
    if (!matchedDoor) {
      throw new Error(`Missing expected door ${id}`);
    }
    assert.ok(matchedDoor.colliderId, `Expected colliderId on ${id}`);
    assert.equal(matchedDoor.leaves.length, 2, `Expected double-leaf hinges on ${id}`);
    assert.notEqual(
      matchedDoor.leaves[0].openAngleRad,
      matchedDoor.leaves[0].closedAngleRad,
      `Expected distinct open/closed angle on ${id}`,
    );
  }

  // Verify dynamic collider sync across West portals, Side doors, and East Sacristy back door
  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings: dataset.buildings,
    roads: dataset.roads,
  });
  const world = new CollisionWorld();
  world.registerMany(cols.colliders);
  const controller = new WorldInteractionController();
  controller.attachDynamicColliderHandler((id, active) => {
    world.setColliderActive(id, active);
  });

  for (const door of rig.doors) {
    controller.registerMultiLeafHingeDoor(
      {
        id: door.id,
        kind: 'door',
        label: door.label,
        openPrompt: 'Open Door',
        closePrompt: 'Close Door',
        isOpen: door.defaultOpen,
        radiusMeters: 3.4,
        colliderId: door.colliderId,
        worldAnchor: door.worldAnchor,
      },
      door.leaves,
    );
  }

  const mainPortal = rig.doors.find((d) => d.id === 'stpat_portal_west_main')!;
  const northPortal = rig.doors.find((d) => d.id === 'stpat_portal_west_north')!;
  const sideNw = rig.doors.find((d) => d.id === 'stpat_portal_side_nw')!;
  const eastSacristy = rig.doors.find((d) => d.id === 'stpat_portal_east_sacristy')!;
  assert.equal(mainPortal.defaultOpen, true);
  assert.equal(northPortal.defaultOpen, false);
  assert.equal(sideNw.defaultOpen, false);
  assert.equal(eastSacristy.defaultOpen, false);

  const findCollider = (id: string) => world.getAll().find((c) => c.id === id);
  // Central main portal starts open (collider inactive); flanking, side, and back doors start closed (collider active)
  assert.equal(findCollider(mainPortal.colliderId!)?.active, false);
  assert.equal(findCollider(northPortal.colliderId!)?.active, true);
  assert.equal(findCollider(sideNw.colliderId!)?.active, true);
  assert.equal(findCollider(eastSacristy.colliderId!)?.active, true);

  // Toggle central portal closed -> collider activates!
  controller.triggerById(mainPortal.id);
  assert.equal(findCollider(mainPortal.colliderId!)?.active, true);
  // Toggle north portal, NW side door, and East Sacristy back door open -> colliders deactivate!
  controller.triggerById(northPortal.id);
  controller.triggerById(sideNw.id);
  controller.triggerById(eastSacristy.id);
  assert.equal(findCollider(northPortal.colliderId!)?.active, false);
  assert.equal(findCollider(sideNw.colliderId!)?.active, false);
  assert.equal(findCollider(eastSacristy.colliderId!)?.active, false);

  // Walking straight through open North West portal, NW side door, and East Back door thresholds must not collide
  for (const door of [northPortal, sideNw, eastSacristy]) {
    const res = world.resolveCircle(door.worldAnchor.x, door.worldAnchor.z, 0.42);
    assert.equal(
      res.collidedIds.length,
      0,
      `Expected open ${door.id} threshold to be passable, collided with ${res.collidedIds.join(', ')}`,
    );
  }

  // Verify hinge swing animation updates pivot rotation
  controller.update(0.5, new THREE.Vector3(mainPortal.worldAnchor.x, 0, mainPortal.worldAnchor.z), new THREE.PerspectiveCamera());
  assert.ok(
    Math.abs(northPortal.leaves[0].pivot.rotation.y) > 0.1,
    'Expected north portal leaf to swing open',
  );

  controller.dispose();
  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});

test('Stage 5 (St. Patrick\'s): wrought-iron porch lanterns toggle and scale amber light cleanly across day/night', () => {
  const dataset = loadSaddarDataset();
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  assert.ok(cathedral);

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksCathedral(cathedral, stubMats.materials, false);
  const rig = built.cathedralInteractiveRig;
  assert.ok(rig);

  const sw = rig.porchLampSwitch;
  assert.equal(sw.id, 'stpat_porch_lamps_switch');
  assert.equal(sw.lanternGroups.length, 6);
  assert.equal(sw.pointLights.length, 2);

  sw.setOn(true);
  sw.update(0.0);
  const dayI = sw.pointLights[0].intensity;
  sw.update(1.0);
  const nightI = sw.pointLights[0].intensity;
  assert.ok(nightI > dayI * 2, `Expected night boost (${nightI}) > 2x day (${dayI})`);

  sw.setOn(false);
  assert.equal(sw.isOn(), false);
  assert.equal(sw.pointLights[0].visible, false);
  assert.equal(sw.pointLights[0].intensity, 0);
  assert.ok(sw.glassMaterial.emissiveIntensity < 0.1);

  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});
