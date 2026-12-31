import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildKdaBuildingSite } from './KdaBuildingBuilder';
import {
  buildKdaColliders,
  KDA_COURTYARD_FLOOR_Y,
  KDA_GND_H,
  KDA_OSM_ID,
  KDA_PLINTH_H,
  resolveKdaDoorSpecs,
  sampleKdaElevation,
} from './kdaDoors';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';

test('KDA Building (relation/10452456): hollow ground floor, open-sky chowk, 5 portals, fountain pump & full interactivity', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const kda = ds.buildings.find((b) => b.osmId === KDA_OSM_ID);
  assert.ok(kda, 'KDA Building OSM entry exists in cached Saddar dataset');

  // 1. 3 outer street portals + 2 inner courtyard portals
  const doors = resolveKdaDoorSpecs(kda);
  const outerDoors = doors.filter((d) => !d.isCourtyardDoor);
  const courtyardDoors = doors.filter((d) => d.isCourtyardDoor);
  assert.equal(outerDoors.length, 3, 'Expected 3 outer street portals (East, West, North)');
  assert.equal(courtyardDoors.length, 2, 'Expected 2 inner courtyard access portals');

  // 2. Outer + inner colliders leave all 5 portals passable
  const colliders = buildKdaColliders(kda);
  const activeGateCols = colliders.filter((c) => c.kind === 'gate');
  assert.equal(activeGateCols.length, 5, 'Expected 5 gate colliders for 5 portals');
  for (const g of activeGateCols) {
    assert.equal(g.active, false, `Portal collider ${g.id} starts passable (doors open)`);
  }
  assert.ok(
    colliders.some((c) => c.id.startsWith('col_kda_cwall_')),
    'Inner courtyard wall colliders present',
  );

  // 3. Elevation sampler: plinth inside wing, lower courtyard floor inside chowk, footpath outside
  const eastDoor = outerDoors.find((d) => d.id === 'kda_door_east')!;
  const inEastWingX = eastDoor.centerX - eastDoor.outX * 3.0;
  const inEastWingZ = eastDoor.centerZ - eastDoor.outZ * 3.0;
  assert.equal(
    sampleKdaElevation(inEastWingX, inEastWingZ, kda, doors),
    KDA_PLINTH_H,
    'East wing floor elevation matches plinth height',
  );

  const cwRing = kda.innerRingsLocal![0];
  const cwCenterX = cwRing.reduce((s, p) => s + p.x, 0) / cwRing.length;
  const cwCenterZ = cwRing.reduce((s, p) => s + p.z, 0) / cwRing.length;
  assert.equal(
    sampleKdaElevation(cwCenterX, cwCenterZ, kda, doors),
    KDA_COURTYARD_FLOOR_Y,
    'Open-sky courtyard floor sits at lowered chowk elevation',
  );

  // 4. Build scene & check hollow upper body clearance
  const built = buildKdaBuildingSite(kda, {
    castShadows: true,
    textureSize: 256,
    anisotropy: 4,
  });
  const body = built.group.getObjectByName('kda_limestone_body') as THREE.Mesh;
  assert.ok(body, 'Upper limestone body exists');
  body.geometry.computeBoundingBox();
  const minY = body.geometry.boundingBox!.min.y;
  assert.ok(
    minY >= KDA_PLINTH_H + KDA_GND_H - 0.05,
    `Upper body must clear hollow ground floor (expected >= ${KDA_PLINTH_H + KDA_GND_H - 0.05}, got ${minY.toFixed(2)})`,
  );

  // 5. Interactive rig sanity & zero shadow-casting interior lights
  const rig = built.interactiveRig;
  assert.ok(rig, 'Interactive rig returned');
  assert.equal(rig.doors.length, 5, 'All 5 portal double doors registered');
  assert.ok(rig.ceilingFans.length >= 4, `Expected >= 4 ceiling fans, got ${rig.ceilingFans.length}`);
  assert.ok(rig.taps.length >= 2, `Expected >= 2 working washroom taps, got ${rig.taps.length}`);
  assert.ok(rig.seats.length >= 10, `Expected >= 10 sittable benches/chairs, got ${rig.seats.length}`);
  assert.ok(rig.infoBoards.length >= 2, `Expected >= 2 readable info boards, got ${rig.infoBoards.length}`);

  let shadowCastingInteriorLights = 0;
  built.group.traverse((obj) => {
    if ((obj as THREE.PointLight).isPointLight && (obj as THREE.PointLight).castShadow) {
      shadowCastingInteriorLights++;
    }
  });
  assert.equal(shadowCastingInteriorLights, 0, 'Interior point lights must have castShadow = false');

  // 6. Verify switches & fountain pump animation toggle cleanly
  rig.lightSwitch.setOn(false);
  assert.equal(rig.lightSwitch.isOn(), false);
  rig.lightSwitch.setOn(true);
  assert.equal(rig.lightSwitch.isOn(), true);

  rig.fanSwitch.setOn(false);
  assert.equal(rig.fanSwitch.isOn(), false);
  rig.fanSwitch.setOn(true);
  assert.equal(rig.fanSwitch.isOn(), true);

  const fountainJets = built.group.getObjectByName('kda_hauz_fountain_jets')!;
  assert.ok(fountainJets, 'Animated courtyard hauz fountain jets present');
  rig.fountainSwitch.setOn(false);
  rig.update(0.5, 1.0, 0.016);
  assert.equal(fountainJets.visible, false, 'Fountain jets hide when pump switch is OFF');
  rig.fountainSwitch.setOn(true);
  rig.update(0.5, 1.2, 0.016);
  assert.equal(fountainJets.visible, true, 'Fountain jets animate when pump switch is ON');

  // 7. Dispose cleanly
  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
  for (const t of rig.textures) t.dispose();
});
