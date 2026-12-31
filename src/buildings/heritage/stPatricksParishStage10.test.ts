import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import type { ProcessedBuilding, ProcessedMapDataset } from '../../map/geospatialTypes';
import { CollisionWorld } from '../../physics/collisionWorld';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildStPatricksColliders } from './stPatricksColliders';
import {
  buildStPatricksParishBuildings,
  ST_PATRICKS_PARISH_BUILDING_IDS,
} from './StPatricksParishBuildingsBuilder';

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

test('Stage 10 (St. Patrick\'s): builds all 8 parish/convent buildings, 12 shutters, 3 lamp clusters, and 4 heritage plaques', () => {
  const dataset = loadSaddarDataset();
  const buildingsById = new Map<string, ProcessedBuilding>();
  for (const b of dataset.buildings) {
    buildingsById.set(b.osmId, b);
  }

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksParishBuildings(buildingsById, stubMats.materials, false);

  assert.equal(
    built.handledOsmIds.length,
    ST_PATRICKS_PARISH_BUILDING_IDS.size,
    `Expected all ${ST_PATRICKS_PARISH_BUILDING_IDS.size} parish buildings handled`,
  );

  const rig = built.interactiveRig;
  assert.equal(
    rig.shutters.length,
    12,
    'Expected 12 courtyard verandah shutters across Convent, Pastoral Hall, Rectory, Pavilion, and Gatehouse',
  );

  const lampIds = new Set(rig.lampSwitches.map((l) => l.id));
  assert.deepEqual(
    lampIds,
    new Set(['stpat_parish_lamps_convent', 'stpat_parish_lamps_pastoral', 'stpat_parish_lamps_gatehouse']),
  );

  const plaqueIds = new Set(rig.plaques.map((p) => p.id));
  assert.deepEqual(
    plaqueIds,
    new Set([
      'stpat_plaque_st_josephs_1862',
      'stpat_plaque_pastoral_hall',
      'stpat_plaque_west_gatehouse',
      'stpat_plaque_cathedral_1881',
    ]),
  );

  for (const plaque of rig.plaques) {
    assert.ok(plaque.body.length >= 2, `${plaque.id} should have >= 2 narrative paragraphs`);
    assert.ok(plaque.facts.length >= 4, `${plaque.id} should have >= 4 heritage facts`);
  }

  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials) mat.dispose();
  stubMats.dispose();
});

test('Stage 10 (St. Patrick\'s): parish verandah shutters pivot cleanly, lamp switches toggle light & night scaling, and anchors clear colliders', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(compound && cathedral);

  const buildingsById = new Map<string, ProcessedBuilding>();
  for (const b of dataset.buildings) {
    buildingsById.set(b.osmId, b);
  }

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksParishBuildings(buildingsById, stubMats.materials, false);
  const rig = built.interactiveRig;

  rig.update(0.95);
  for (const lampSw of rig.lampSwitches) {
    assert.equal(lampSw.isOn(), true);
    assert.equal(lampSw.pointLight.visible, true);
    const nightIntensity = lampSw.pointLight.intensity;
    assert.ok(nightIntensity > 8.0, `${lampSw.id} expected strong warm night light, got ${nightIntensity}`);

    rig.update(0.05);
    assert.ok(lampSw.pointLight.intensity < nightIntensity, `${lampSw.id} should dim in daytime`);

    lampSw.setOn(false);
    assert.equal(lampSw.isOn(), false);
    assert.equal(lampSw.pointLight.visible, false);
    assert.equal(lampSw.pointLight.intensity, 0);
    assert.ok(lampSw.glassMaterial.emissiveIntensity < 0.1);

    lampSw.setOn(true);
    rig.update(0.9);
    assert.equal(lampSw.pointLight.visible, true);
    assert.ok(lampSw.glassMaterial.emissiveIntensity > 2.0);
  }

  const controller = new WorldInteractionController();
  for (const shutter of rig.shutters) {
    controller.registerMultiLeafHingeDoor(
      {
        id: shutter.id,
        kind: 'shutter',
        label: shutter.label,
        openPrompt: 'Open Verandah Shutters',
        closePrompt: 'Close Verandah Shutters',
        isOpen: shutter.defaultOpen,
        radiusMeters: 3.4,
        worldAnchor: shutter.worldAnchor,
      },
      shutter.leaves.map((leaf) => ({
        pivot: leaf.pivot,
        axis: 'y',
        closedAngleRad: leaf.closedAngleRad,
        openAngleRad: leaf.openAngleRad,
        speedRadPerSec: 3.2,
      })),
    );
  }

  for (const lampSw of rig.lampSwitches) {
    controller.registerInteractableObject(lampSw.switchGroup, {
      id: lampSw.id,
      kind: 'switch',
      label: lampSw.label,
      openPrompt: `Switch On ${lampSw.label}`,
      closePrompt: `Switch Off ${lampSw.label}`,
      isActive: lampSw.defaultOn,
      radiusMeters: 3.6,
      worldAnchor: lampSw.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        lampSw.setOn(next);
        return { handled: true, id: rec.id, kind: 'switch', nextActive: next };
      },
    });
  }

  for (const plaque of rig.plaques) {
    controller.registerInteractableObject(plaque.group, {
      id: plaque.id,
      kind: 'plaque',
      label: plaque.title,
      openPrompt: 'Read Plaque',
      isActive: true,
      radiusMeters: 3.4,
      worldAnchor: plaque.worldAnchor,
      onInteract: () => ({ handled: true, id: plaque.id, kind: 'plaque' }),
    });
  }

  const testShutter = rig.shutters[0];
  const initialAngle0 = testShutter.leaves[0].pivot.rotation.y;
  const initialAngle1 = testShutter.leaves[1].pivot.rotation.y;
  const shRes = controller.triggerById(testShutter.id);
  assert.equal(shRes.handled, true);
  assert.equal(shRes.nextOpen, !testShutter.defaultOpen);
  for (let i = 0; i < 40; i++) {
    controller.update(0.05, testShutter.worldAnchor);
  }
  assert.notEqual(testShutter.leaves[0].pivot.rotation.y, initialAngle0);
  assert.notEqual(testShutter.leaves[1].pivot.rotation.y, initialAngle1);

  const lampRes = controller.triggerById('stpat_parish_lamps_convent');
  assert.equal(lampRes.handled, true);
  assert.equal(lampRes.nextActive, false);
  assert.equal(rig.lampSwitches.find((l) => l.id === 'stpat_parish_lamps_convent')?.isOn(), false);

  const plaqueRes = controller.triggerById('stpat_plaque_cathedral_1881');
  assert.equal(plaqueRes.handled, true);

  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings: dataset.buildings,
    roads: dataset.roads,
  });
  const world = new CollisionWorld();
  world.registerMany(cols.colliders);

  for (const plaque of rig.plaques) {
    const resolved = world.resolveCircle(plaque.worldAnchor.x, plaque.worldAnchor.z, 0.42);
    const disp = Math.hypot(resolved.x - plaque.worldAnchor.x, resolved.z - plaque.worldAnchor.z);
    assert.ok(
      disp < 0.05,
      `Plaque ${plaque.id} at (${plaque.worldAnchor.x.toFixed(2)}, ${plaque.worldAnchor.z.toFixed(2)}) overlaps collider by ${disp.toFixed(3)}m`,
    );
  }

  for (const lampSw of rig.lampSwitches) {
    const resolved = world.resolveCircle(lampSw.worldAnchor.x, lampSw.worldAnchor.z, 0.42);
    const disp = Math.hypot(resolved.x - lampSw.worldAnchor.x, resolved.z - lampSw.worldAnchor.z);
    assert.ok(disp < 0.05, `Lamp switch ${lampSw.id} overlaps collider by ${disp.toFixed(3)}m`);
  }

  for (const shutter of rig.shutters) {
    const resolved = world.resolveCircle(shutter.worldAnchor.x, shutter.worldAnchor.z, 0.42);
    const disp = Math.hypot(resolved.x - shutter.worldAnchor.x, resolved.z - shutter.worldAnchor.z);
    assert.ok(disp < 0.05, `Shutter ${shutter.id} overlaps collider by ${disp.toFixed(3)}m`);
  }

  controller.unregisterByPrefix('stpat_parish_');
  controller.unregisterByPrefix('stpat_plaque_');
  assert.equal(controller.triggerById(testShutter.id).handled, false);
  assert.equal(controller.triggerById('stpat_parish_lamps_convent').handled, false);
  assert.equal(controller.triggerById('stpat_plaque_cathedral_1881').handled, false);

  controller.dispose();
  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials) mat.dispose();
  stubMats.dispose();
});

test('Stage 10+ (St. Patrick\'s): all 8 parish buildings are walkable with openable double doors, clear entry thresholds, and interior light switches', async () => {
  const { resolveStPatricksParishDoorSpec, sampleStPatricksParishElevation, ST_PATRICKS_PARISH_META } =
    await import('./stPatricksParishDoors');
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(compound && cathedral);

  const courtyardTarget = monument?.centroidLocal ?? cathedral.centroidLocal;
  const buildingsById = new Map<string, ProcessedBuilding>();
  for (const b of dataset.buildings) buildingsById.set(b.osmId, b);

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksParishBuildings(buildingsById, stubMats.materials, false);
  const rig = built.interactiveRig;

  assert.equal(rig.doors.length, 8, 'Expected all 8 parish/convent buildings to have openable double doors');
  assert.equal(rig.interiorSwitches.length, 8, 'Expected all 8 parish/convent buildings to have interior light switches');

  // Verify old solid body prisms are replaced by hollow interior shells
  const names: string[] = [];
  built.group.traverse((obj) => {
    if (obj.name) names.push(obj.name);
  });
  for (const osmId of Object.keys(ST_PATRICKS_PARISH_META)) {
    const safeId = osmId.replace(/[^a-zA-Z0-9_]/g, '_');
    assert.ok(names.includes(`${safeId}_walkable_interior_shell`), `Expected hollow shell for ${osmId}`);
    assert.ok(names.includes(`${safeId}_interior_pendant`), `Expected interior pendant lamp for ${osmId}`);
    assert.ok(names.includes(`${safeId}_interior_furniture`), `Expected furnished interior group for ${osmId}`);
  }

  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings: dataset.buildings,
    roads: dataset.roads,
  });
  const world = new CollisionWorld();
  world.registerMany(cols.colliders);

  for (const osmId of Object.keys(ST_PATRICKS_PARISH_META)) {
    const b = buildingsById.get(osmId);
    assert.ok(b, `Expected ${osmId} in dataset`);
    const spec = resolveStPatricksParishDoorSpec(b, courtyardTarget, dataset.buildings);
    assert.ok(spec, `Expected door spec for ${osmId}`);

    const doorEntry = world.get(spec.colliderId);
    assert.ok(doorEntry, `Expected dynamic door collider ${spec.colliderId}`);
    assert.equal(doorEntry.active, false, `${spec.colliderId} must start open`);

    // Walking straight through open doorway must be unobstructed
    const openPos = world.resolveCircle(spec.centerX, spec.centerZ, 0.36);
    assert.ok(
      Math.hypot(openPos.x - spec.centerX, openPos.z - spec.centerZ) < 0.08,
      `Open doorway for ${spec.label} should be walkable`,
    );

    // Closing the door blocks the doorway cleanly
    world.setColliderActive(spec.colliderId, true);
    const closedPos = world.resolveCircle(spec.centerX, spec.centerZ, 0.36);
    assert.ok(
      Math.hypot(closedPos.x - spec.centerX, closedPos.z - spec.centerZ) > 0.2,
      `Closed doorway for ${spec.label} must block entry`,
    );
    world.setColliderActive(spec.colliderId, false);

    // Step elevation rises smoothly 0 -> plinthH and interior floor stays at plinthH
    const outside = { x: spec.centerX + spec.outX * (spec.stepRun + 0.5), z: spec.centerZ + spec.outZ * (spec.stepRun + 0.5) };
    const inside = { x: spec.centerX - spec.outX * 1.8, z: spec.centerZ - spec.outZ * 1.8 };
    assert.equal(sampleStPatricksParishElevation(outside.x, outside.z, [b], courtyardTarget), 0);
    assert.equal(sampleStPatricksParishElevation(inside.x, inside.z, [b], courtyardTarget), spec.plinthH);
  }

  for (const door of rig.doors) {
    assert.equal(door.leaves.length, 2, `Door ${door.id} must have 2 hinged leaves`);
    assert.ok(door.leaves[0].openAngleRad * door.leaves[1].openAngleRad < 0, `Door ${door.id} leaves must swing opposite`);
  }

  for (const sw of rig.interiorSwitches) {
    sw.setOn(false);
    assert.equal(sw.isOn(), false);
    assert.equal(sw.pointLight.intensity, 0);
    sw.setOn(true);
    sw.update(0.8);
    assert.ok(sw.pointLight.intensity > 10);
  }

  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials) mat.dispose();
  for (const tex of rig.textures) tex.dispose();
  stubMats.dispose();
});

test('Stage 10++ (St. Patrick\'s): all 8 parish/school buildings have textured multi-room interiors, washrooms, spinning fans, taps, seats, boards & choir piano', () => {
  const dataset = loadSaddarDataset();
  const buildingsById = new Map<string, ProcessedBuilding>();
  for (const b of dataset.buildings) buildingsById.set(b.osmId, b);

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksParishBuildings(buildingsById, stubMats.materials, false);
  const rig = built.interactiveRig;

  assert.ok(rig.textures.length >= 15, `Expected >= 15 procedural interior textures, got ${rig.textures.length}`);
  assert.ok(rig.roomDoors.length >= 10, `Expected >= 10 interior room/stall doors, got ${rig.roomDoors.length}`);
  assert.ok(rig.ceilingFans.length >= 15, `Expected >= 15 ceiling fans across rooms & corridors, got ${rig.ceilingFans.length}`);
  assert.equal(rig.fanSwitches.length, 8, 'Expected one ceiling fan switch per parish building');
  assert.ok(rig.taps.length >= 6, `Expected >= 6 interactive washroom sink taps, got ${rig.taps.length}`);
  assert.ok(rig.seats.length >= 8, `Expected >= 8 sittable interior benches/chairs, got ${rig.seats.length}`);
  assert.ok(rig.infoBoards.length >= 8, `Expected >= 8 readable chalkboards/noticeboards, got ${rig.infoBoards.length}`);
  assert.ok(rig.choirPiano !== null, 'Expected interactive upright harmonium piano in Choir Pavilion');

  // Verify washroom ceramic tiled floor patches exist
  const names: string[] = [];
  built.group.traverse((obj) => {
    if (obj.name) names.push(obj.name);
  });
  const tileFloorNames = names.filter((n) => n.endsWith('_wc_tile_floor') || n.includes('wc_main_tile_floor'));
  assert.ok(tileFloorNames.length >= 6, `Expected >= 6 tiled washrooms across buildings, got ${tileFloorNames.length}: ${tileFloorNames.join(', ')}`);

  // Verify ceiling fans spin when ON and stop when switched OFF
  const fan0 = rig.ceilingFans[0];
  const r0 = fan0.pivot.rotation.y;
  rig.update(0.25, 1.0, 0.05);
  assert.ok(fan0.pivot.rotation.y > r0, 'Expected ceiling fan blade pivot to rotate when switched ON');

  for (const fsw of rig.fanSwitches) fsw.setOn(false);
  const rPaused = fan0.pivot.rotation.y;
  rig.update(0.25, 2.0, 0.05);
  assert.equal(fan0.pivot.rotation.y, rPaused, 'Expected ceiling fans to stop when switched OFF');

  // Verify washroom taps toggle running water visibility
  const tap0 = rig.taps[0];
  assert.equal(tap0.waterStream.visible, false);
  tap0.setOn(true);
  assert.equal(tap0.waterStream.visible, true);
  rig.update(0.25, 2.4, 0.05);
  tap0.setOn(false);
  assert.equal(tap0.waterStream.visible, false);

  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials) mat.dispose();
  for (const tex of rig.textures) tex.dispose();
  stubMats.dispose();
});

