import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildStateLifeBuildingSite } from './StateLifeBuildingBuilder';
import {
  buildStateLifeColliders,
  resolveStateLifeDoorSpecs,
  sampleStateLifeElevation,
  STATE_LIFE_GND_H,
  STATE_LIFE_OSM_ID,
  STATE_LIFE_PLINTH_H,
  STATE_LIFE_TOWER_OSM_ID,
} from './stateLifeDoors';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';

test('State Life Building No. 11 (way/526498276): hollow corporate concourse, 3 portals, lift call & full interactivity', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const podium = ds.buildings.find((b) => b.osmId === STATE_LIFE_OSM_ID);
  const tower = ds.buildings.find((b) => b.osmId === STATE_LIFE_TOWER_OSM_ID);
  assert.ok(podium && tower, 'State Life podium and tower exist in cached Saddar dataset');

  // 1. 3 street portals (East main canopy, West rear service, North Zainab Market)
  const doors = resolveStateLifeDoorSpecs(podium);
  assert.equal(doors.length, 3, 'Expected 3 street portals on State Life Building podium');

  // 2. Perimeter colliders leave all 3 portal gates passable
  const colliders = buildStateLifeColliders(podium);
  const gates = colliders.filter((c) => c.kind === 'gate');
  assert.equal(gates.length, 3, 'Expected 3 gate colliders for 3 portals');
  for (const g of gates) {
    assert.equal(g.active, false, `Gate collider ${g.id} starts passable`);
  }

  // 3. Elevation sampler: plinth inside podium, smooth ramp at portals
  const eastDoor = doors.find((d) => d.id === 'slb_door_east')!;
  const insideX = eastDoor.centerX - eastDoor.outX * 4.0;
  const insideZ = eastDoor.centerZ - eastDoor.outZ * 4.0;
  assert.equal(
    sampleStateLifeElevation(insideX, insideZ, podium, doors),
    STATE_LIFE_PLINTH_H,
    'Inside podium concourse matches plinth elevation',
  );

  // 4. Build scene & verify hollow mezzanine clearance above ground floor
  const built = buildStateLifeBuildingSite(podium, tower, {
    castShadows: true,
    textureSize: 256,
    anisotropy: 4,
  });
  const podiumBody = built.group.getObjectByName('state_life_podium_body') as THREE.Mesh;
  assert.ok(podiumBody, 'Upper mezzanine podium body present');
  podiumBody.geometry.computeBoundingBox();
  const minY = podiumBody.geometry.boundingBox!.min.y;
  assert.ok(
    minY >= STATE_LIFE_PLINTH_H + STATE_LIFE_GND_H - 0.05,
    `Podium upper mezzanine must clear hollow ground floor (expected >= ${STATE_LIFE_PLINTH_H + STATE_LIFE_GND_H - 0.05}, got ${minY.toFixed(2)})`,
  );

  // 5. Interactive rig sanity & zero shadow-casting interior lights
  const rig = built.interactiveRig;
  assert.ok(rig, 'Interactive rig exposed');
  assert.equal(rig.doors.length, 3, 'All 3 portal doors wired');
  assert.ok(rig.ceilingFans.length >= 6, `Expected >= 6 ceiling fans, got ${rig.ceilingFans.length}`);
  assert.ok(rig.taps.length >= 2, `Expected >= 2 working washroom taps, got ${rig.taps.length}`);
  assert.ok(rig.seats.length >= 10, `Expected >= 10 sittable benches/stools, got ${rig.seats.length}`);
  assert.ok(rig.infoBoards.length >= 2, `Expected >= 2 readable info boards, got ${rig.infoBoards.length}`);

  let shadowCastingInteriorLights = 0;
  built.group.traverse((obj) => {
    if ((obj as THREE.PointLight).isPointLight && (obj as THREE.PointLight).castShadow) {
      shadowCastingInteriorLights++;
    }
  });
  assert.equal(shadowCastingInteriorLights, 0, 'Interior point lights must have castShadow = false');

  // 6. Toggle light, fan & elevator switches
  rig.lightSwitch.setOn(false);
  assert.equal(rig.lightSwitch.isOn(), false);
  rig.lightSwitch.setOn(true);
  assert.equal(rig.lightSwitch.isOn(), true);

  rig.fanSwitch.setOn(false);
  assert.equal(rig.fanSwitch.isOn(), false);
  rig.fanSwitch.setOn(true);
  assert.equal(rig.fanSwitch.isOn(), true);

  rig.elevatorSwitch.setOn(true);
  assert.equal(rig.elevatorSwitch.isOn(), true);
  rig.update(0.5, 1.0, 0.016);
  rig.elevatorSwitch.setOn(false);
  assert.equal(rig.elevatorSwitch.isOn(), false);

  // 7. Dispose cleanly
  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
  for (const t of rig.textures) t.dispose();
});
