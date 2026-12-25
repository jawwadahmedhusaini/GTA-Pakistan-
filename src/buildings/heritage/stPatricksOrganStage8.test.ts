import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  computeOrganVoiceHarmonics,
  midiToFrequencyHz,
  ORGAN_KEYS,
  ORGAN_STOPS,
  ORGAN_VOLUNTARIES,
  PipeOrganAudioEngine,
} from '../../audio/PipeOrganAudio';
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

test('Stage 8 (St. Patrick\'s): PipeOrganAudio math, stops, voluntaries, and headless note tracking work cleanly', () => {
  assert.equal(Math.round(midiToFrequencyHz(69)), 440);
  assert.ok(Math.abs(midiToFrequencyHz(60) - 261.6255) < 0.01);
  assert.equal(ORGAN_KEYS.length, 17, 'Expected 17 chromatic manual keys (C4..E5)');
  assert.equal(ORGAN_STOPS.length, 3, 'Expected 3 classic pipe organ draw-stops');
  assert.equal(ORGAN_VOLUNTARIES.length, 3, 'Expected 3 sacred organ voluntaries');

  assert.equal(
    computeOrganVoiceHarmonics({ principal_8: false, flute_4: false, reed_16: false }).length,
    0,
  );
  const fullHarmonics = computeOrganVoiceHarmonics({
    principal_8: true,
    flute_4: true,
    reed_16: true,
  });
  assert.ok(fullHarmonics.length >= 6);
  assert.ok(fullHarmonics.some((h) => h.ratio === 0.5), 'Expected 16ft sub-octave partial');

  const engine = new PipeOrganAudioEngine();
  assert.equal(engine.getSnapshot().voiceActivity, 0);

  engine.noteOn(60);
  engine.noteOn(64);
  const playingSnap = engine.getSnapshot();
  assert.deepEqual(playingSnap.activeMidiNotes, [60, 64]);
  assert.ok(playingSnap.voiceActivity > 0.25);

  engine.setStopEnabled('reed_16', true);
  assert.equal(engine.getSnapshot().stops.reed_16, true);

  engine.noteOff(60);
  engine.noteOff(64);
  assert.equal(engine.getSnapshot().activeMidiNotes.length, 0);
  assert.equal(engine.getSnapshot().voiceActivity, 0);

  engine.playVoluntary('te_deum');
  assert.equal(engine.getSnapshot().playingVoluntaryId, 'te_deum');
  engine.stopVoluntary();
  assert.equal(engine.getSnapshot().playingVoluntaryId, null);

  engine.dispose();
});

test('Stage 8 (St. Patrick\'s): West Organ Loft staircase is reachable and 3D Pipe Organ responds to voice activity', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(cathedral);

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksCathedral(cathedral, stubMats.materials, false);
  const rig = built.cathedralInteractiveRig!;
  const interior = rig.interior!;

  const stair = interior.organLoftStair;
  const organ = interior.pipeOrgan;
  assert.equal(stair.id, 'stpat_int_organ_loft_stair');
  assert.equal(organ.id, 'stpat_int_organ_console');
  assert.equal(organ.pipeMeshes.length, 11, 'Expected 11 Principal facade pipes');
  assert.equal(organ.louverMeshes.length, 8, 'Expected 8 swell expression louvers');

  // Organ Loft viewpoint sits elevated above Narthex (`~6.8m`) and looks across the Nave
  assert.ok(stair.loftWorldPos.y > 6.4, `Expected loft height > 6.4m, got ${stair.loftWorldPos.y}`);

  // Collider clearance check for stair return & approach position in North Narthex
  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings: dataset.buildings,
    roads: dataset.roads,
  });
  const world = new CollisionWorld();
  world.registerMany(cols.colliders);

  const retResolved = world.resolveCircle(stair.groundReturnWorldPos.x, stair.groundReturnWorldPos.z, 0.42);
  const retDisp = Math.hypot(
    retResolved.x - stair.groundReturnWorldPos.x,
    retResolved.z - stair.groundReturnWorldPos.z,
  );
  assert.ok(retDisp < 0.05, `Expected unobstructed organ stair landing, displaced ${retDisp.toFixed(3)}m`);

  assert.ok(stair.footTrigger, 'Expected Grand Staircase foot trigger on organLoftStair');
  assert.equal(stair.footTrigger.id, 'stpat_int_organ_loft_stair_foot');
  const footRes = world.resolveCircle(stair.footTrigger.worldAnchor.x, stair.footTrigger.worldAnchor.z, 0.42);
  assert.equal(footRes.collidedIds.length, 0, 'Expected unobstructed Grand Staircase foot trigger');

  const frame = resolveCathedralWestAxisFrame(
    cathedral.footprintLocal,
    monument?.centroidLocal ?? { x: 487.38, z: 67.23 },
  );
  assert.ok(frame);
  const sinYaw = Math.sin(frame.yaw);
  const cosYaw = Math.cos(frame.yaw);
  const catX =
    (stair.loftLookAtWorldPos.x - frame.westMidX) * cosYaw -
    (stair.loftLookAtWorldPos.z - frame.westMidZ) * sinYaw;
  assert.ok(catX > 35, `Expected organ loft viewpoint looking East toward Sanctuary, catX=${catX.toFixed(2)}`);

  // Visual pipe shimmer, louver opening & music-desk lamp boost when Organ plays
  organ.setVoiceActivity(0);
  rig.update(0.8, 0.5);
  const quietLamp = organ.deskLight.intensity;
  const quietBrassGlow = organ.pipeBrassMat.emissiveIntensity;
  const quietLouverAngle = organ.louverMeshes[0].rotation.z;
  assert.equal(organ.pipeMeshes[0].scale.y, 1);

  organ.setVoiceActivity(0.9);
  rig.update(0.8, 0.72);
  assert.ok(organ.deskLight.intensity > quietLamp);
  assert.ok(organ.pipeBrassMat.emissiveIntensity > quietBrassGlow + 0.3);
  assert.ok(organ.louverMeshes[0].rotation.z > quietLouverAngle + 0.25);
  assert.ok(Number.isFinite(organ.pipeMeshes[0].scale.y));
  assert.notEqual(organ.pipeMeshes[0].scale.y, 1);

  // Returning to silence closes swell louvers and rests pipes
  organ.setVoiceActivity(0);
  rig.update(0.8, 1.0);
  assert.equal(organ.pipeMeshes[0].scale.y, 1);
  assert.ok(Math.abs(organ.louverMeshes[0].rotation.z - 0.22) < 0.01);

  // WorldInteractionController registration works for both stair & pipe organ console
  const controller = new WorldInteractionController();
  controller.registerInteractableObject(stair.stairGroup, {
    id: stair.id,
    kind: 'stair',
    label: stair.label,
    openPrompt: 'Ascend to Organ Loft',
    isActive: true,
    radiusMeters: 2.8,
    worldAnchor: stair.worldAnchor,
    onInteract: () => ({ handled: true, id: stair.id, kind: 'stair' }),
  });
  controller.registerInteractableObject(organ.organGroup, {
    id: organ.id,
    kind: 'organ',
    label: organ.label,
    openPrompt: 'Play Pipe Organ',
    isActive: true,
    radiusMeters: 3.5,
    worldAnchor: organ.worldAnchor,
    onInteract: () => ({ handled: true, id: organ.id, kind: 'organ' }),
  });
  assert.equal(controller.triggerById(stair.id).handled, true);
  assert.equal(controller.triggerById(organ.id).handled, true);

  controller.dispose();
  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});
