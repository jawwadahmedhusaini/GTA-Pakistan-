import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  BELL_PARTIALS,
  BELL_SPECS,
  CathedralBellsAudioEngine,
  computeBellPartialFrequencies,
  TWIN_PEAL_SEQUENCE,
} from '../../audio/CathedralBellsAudio';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { CollisionWorld } from '../../physics/collisionWorld';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildStPatricksCathedral, resolveCathedralWestAxisFrame } from './StPatricksCathedralBuilder';
import { buildStPatricksColliders } from './stPatricksColliders';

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

test('Stage 9 (St. Patrick\'s): CathedralBellsAudio computes inharmonic bronze partials and tracks strikes cleanly', () => {
  assert.equal(BELL_PARTIALS.length, 7);
  assert.ok(TWIN_PEAL_SEQUENCE.length >= 6);

  const northPartials = computeBellPartialFrequencies(BELL_SPECS.north_bourdon.fundamentalHz);
  assert.equal(northPartials.length, 7);
  assert.ok(Math.abs(northPartials[0].freqHz - BELL_SPECS.north_bourdon.fundamentalHz * 0.5) < 0.05);
  assert.ok(Math.abs(northPartials[2].freqHz - BELL_SPECS.north_bourdon.fundamentalHz * 1.2) < 0.05);

  const southPartials = computeBellPartialFrequencies(BELL_SPECS.south_angelus.fundamentalHz);
  assert.ok(southPartials[1].freqHz > northPartials[1].freqHz, 'South angelus bell should sound higher than North bourdon');

  const engine = new CathedralBellsAudioEngine();
  assert.equal(engine.getTotalStrikes(), 0);
  engine.ringBell('north_bourdon');
  engine.ringBell('south_angelus');
  assert.equal(engine.getStrikeCount('north_bourdon'), 1);
  assert.equal(engine.getStrikeCount('south_angelus'), 1);
  assert.equal(engine.getTotalStrikes(), 2);

  engine.ringTwinPeal();
  engine.clearPealTimers();
  engine.dispose();
});

test('Stage 9 (St. Patrick\'s): Twin Bronze Bells swing with damped pendulums, ropes pull & recoil, and Spire Overlook clears colliders', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(cathedral);

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksCathedral(cathedral, stubMats.materials, false);
  const rig = built.cathedralInteractiveRig!;
  const belfry = rig.belfry;
  assert.ok(belfry, 'Expected Stage 9 belfry rig on cathedralInteractiveRig');

  const { northBell, southBell, spireStair } = belfry;
  assert.equal(northBell.ropeId, 'stpat_bell_rope_north');
  assert.equal(southBell.ropeId, 'stpat_bell_rope_south');
  assert.equal(spireStair.id, 'stpat_int_spire_stair');
  assert.ok(northBell.bellWorldAnchor.y > 21.5, `Expected crown bell height > 21.5m, got ${northBell.bellWorldAnchor.y}`);
  assert.ok(southBell.bellWorldAnchor.y > 21.5);
  assert.ok(spireStair.overlookWorldPos.y > 22.0, `Expected Spire Overlook > 22m, got ${spireStair.overlookWorldPos.y}`);

  // Initially at rest
  assert.equal(northBell.isSwinging(), false);
  assert.equal(northBell.getSwingAngleRad(), 0);
  const restRopeY = northBell.ropeMesh.position.y;

  // Pulling rope triggers bell pendulum + vertical rope recoil
  northBell.triggerStrike();
  assert.equal(northBell.isSwinging(), true);
  rig.update(0.3, 1.0, 0.05);
  assert.notEqual(northBell.getSwingAngleRad(), 0);
  assert.ok(northBell.ropeMesh.position.y < restRopeY, 'Expected rope to drop slightly on pull');

  // After sufficient damping frames, bell & rope settle back to rest
  for (let i = 0; i < 240; i++) {
    rig.update(0.3, 1.0 + i * 0.05, 0.05);
  }
  assert.equal(northBell.isSwinging(), false);
  assert.equal(northBell.getSwingAngleRad(), 0);

  // Twin peal swings both bells
  belfry.ringBothBells();
  assert.equal(northBell.isSwinging(), true);
  assert.equal(southBell.isSwinging(), true);
  rig.update(0.3, 15.0, 0.05);
  assert.notEqual(southBell.getSwingAngleRad(), 0);

  // Verify Spire Overlook looks West out toward the Monument & Saddar skyline
  const frame = resolveCathedralWestAxisFrame(
    cathedral.footprintLocal,
    monument?.centroidLocal ?? { x: 487.38, z: 67.23 },
  );
  assert.ok(frame);
  const sinYaw = Math.sin(frame.yaw);
  const cosYaw = Math.cos(frame.yaw);
  const lookCatX =
    (spireStair.overlookLookAtWorldPos.x - frame.westMidX) * cosYaw -
    (spireStair.overlookLookAtWorldPos.z - frame.westMidZ) * sinYaw;
  assert.ok(lookCatX < -15, `Expected Spire Overlook looking West toward courtyard/monument, catX=${lookCatX.toFixed(2)}`);

  // Collider clearance for hanging ropes & Spire Stair ground landing
  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings: dataset.buildings,
    roads: dataset.roads,
  });
  const world = new CollisionWorld();
  world.registerMany(cols.colliders);

  assert.ok(spireStair.footTrigger, 'Expected South Grand Staircase footTrigger on spireStair');
  assert.equal(spireStair.footTrigger.id, 'stpat_int_spire_stair_foot');
  assert.ok(spireStair.loftTrigger, 'Expected Organ Loft Belfry door loftTrigger on spireStair');
  assert.equal(spireStair.loftTrigger.id, 'stpat_int_spire_stair_loft');
  assert.ok(spireStair.loftTrigger.worldAnchor.y > 5.0, 'Expected loftTrigger elevated on Organ Loft');

  for (const pt of [
    northBell.ropeWorldAnchor,
    southBell.ropeWorldAnchor,
    spireStair.groundReturnWorldPos,
    spireStair.footTrigger.worldAnchor,
  ]) {
    const resolved = world.resolveCircle(pt.x, pt.z, 0.42);
    const disp = Math.hypot(resolved.x - pt.x, resolved.z - pt.z);
    assert.ok(disp < 0.05, `Expected clear Narthex access for Stage 9 point, displaced ${disp.toFixed(3)}m`);
  }

  // WorldInteractionController registration & cleanup check
  const controller = new WorldInteractionController();
  controller.registerInteractableObject(northBell.ropeGroup, {
    id: northBell.ropeId,
    kind: 'bell',
    label: northBell.ropeLabel,
    openPrompt: 'Pull Bell Rope',
    isActive: true,
    radiusMeters: 2.8,
    worldAnchor: northBell.ropeWorldAnchor,
    onInteract: () => ({ handled: true, id: northBell.ropeId, kind: 'bell' }),
  });
  controller.registerInteractableObject(spireStair.stairGroup, {
    id: spireStair.id,
    kind: 'stair',
    label: spireStair.label,
    openPrompt: 'Climb to Spire Overlook',
    isActive: true,
    radiusMeters: 2.8,
    worldAnchor: spireStair.worldAnchor,
    onInteract: () => ({ handled: true, id: spireStair.id, kind: 'stair' }),
  });
  assert.equal(controller.triggerById(northBell.ropeId).handled, true);
  assert.equal(controller.triggerById(spireStair.id).handled, true);

  controller.unregisterByPrefix('stpat_bell_');
  controller.unregisterByPrefix('stpat_int_');
  assert.equal(controller.triggerById(northBell.ropeId).handled, false);
  assert.equal(controller.triggerById(spireStair.id).handled, false);

  controller.dispose();
  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});
