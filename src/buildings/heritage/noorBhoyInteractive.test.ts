import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { buildNoorBhoyBuildingSite } from './NoorBhoyBuildingBuilder';
import {
  buildNoorBhoyColliders,
  NOOR_BHOY_GND_H,
  NOOR_BHOY_OSM_ID,
  NOOR_BHOY_PLINTH_H,
  resolveNoorBhoyDoorSpecs,
  sampleNoorBhoyElevation,
} from './noorBhoyDoors';

function loadDataset(): ProcessedMapDataset {
  const fullPath = path.resolve(process.cwd(), 'data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as ProcessedMapDataset;
}

test('Noor Bhoy & Sons (way/757521078): hollow walkable Bohri Bazaar arcade, 3 portals & full interactivity', () => {
  const ds = loadDataset();
  const b = ds.buildings.find((x) => x.osmId === NOOR_BHOY_OSM_ID);
  assert.ok(b, 'Noor Bhoy building must exist in dataset');

  const doors = resolveNoorBhoyDoorSpecs(b);
  assert.equal(doors.length, 3, 'expected 3 street portals (Bohra St, Frere Rd, South Bazaar)');
  assert.ok(doors[0].isMain, 'first portal should be main Bohra St entrance');

  const colliders = buildNoorBhoyColliders(b);
  const gates = colliders.filter((c) => c.kind === 'gate');
  assert.equal(gates.length, 3, 'expected 3 gate colliders matching doors');
  for (const g of gates) {
    assert.equal(g.active, false, 'doors start open so gate colliders start inactive');
  }

  // Smooth elevation climb at main portal step and inside building
  const d0 = doors[0];
  const stepMidY = sampleNoorBhoyElevation(
    d0.centerX + d0.outX * (d0.stepRun * 0.5),
    d0.centerZ + d0.outZ * (d0.stepRun * 0.5),
    b,
    doors,
  );
  assert.ok(stepMidY > 0.1 && stepMidY < NOOR_BHOY_PLINTH_H, `step elevation ${stepMidY} should be intermediate`);
  const insideY = sampleNoorBhoyElevation(
    d0.centerX - d0.outX * 4.0,
    d0.centerZ - d0.outZ * 4.0,
    b,
    doors,
  );
  assert.equal(insideY, NOOR_BHOY_PLINTH_H, 'inside building floor should sit at plinth height');

  const built = buildNoorBhoyBuildingSite(b, { castShadows: false, textureSize: 128 });
  try {
    const rig = built.interactiveRig;
    assert.ok(rig, 'interactiveRig must be exposed');
    assert.equal(rig.doors.length, 3, 'expected 3 interactive exterior entrance doors');
    assert.ok(rig.infoBoards.length >= 2, 'expected directory and 1912 deed info boards');
    assert.ok(rig.seats.length >= 4, 'expected lobby, office, shop & chai verandah seats');
    assert.ok(rig.taps.length >= 1, 'expected interactive washroom tap(s)');
    assert.ok(rig.ceilingFans.length >= 3, 'expected spinning ceiling fans across arcade and wings');

    // Upper body must start above the hollow ground floor
    const upperBody = built.group.getObjectByName('noor_bhoy_sandstone_body') as THREE.Mesh;
    assert.ok(upperBody, 'upper sandstone body must exist');
    upperBody.geometry.computeBoundingBox();
    assert.ok(
      upperBody.geometry.boundingBox!.min.y >= NOOR_BHOY_PLINTH_H + NOOR_BHOY_GND_H - 0.05,
      `upper body min.y=${upperBody.geometry.boundingBox!.min.y} must clear hollow ground floor`,
    );

    // No shadow-casting interior point lights
    const interior = built.group.getObjectByName('noor_bhoy_walkable_interior_shell');
    assert.ok(interior, 'hollow interior shell must exist');
    interior.traverse((obj) => {
      if (obj instanceof THREE.PointLight) {
        assert.equal(obj.castShadow, false, 'interior point lights must not cast shadows');
      }
    });

    // Switches & animation updates
    rig.lightSwitch.setOn(false);
    assert.equal(rig.lightSwitch.pointLight.visible, false);
    rig.lightSwitch.setOn(true);
    assert.equal(rig.lightSwitch.pointLight.visible, true);

    const beforeFan = rig.ceilingFans[0].pivot.rotation.y;
    rig.fanSwitch.setOn(true);
    rig.update(0.2, 1.0, 0.1);
    assert.ok(rig.ceilingFans[0].pivot.rotation.y > beforeFan, 'fans spin when switch ON');

    const afterOn = rig.ceilingFans[0].pivot.rotation.y;
    rig.fanSwitch.setOn(false);
    rig.update(0.2, 1.1, 0.1);
    assert.equal(rig.ceilingFans[0].pivot.rotation.y, afterOn, 'fans stop when switch OFF');

    // Taps toggle running water stream
    const tap = rig.taps[0];
    tap.setOn(true);
    assert.equal(tap.isOn(), true);
    rig.update(0.2, 1.2, 0.05);
    assert.equal(tap.waterStream.visible, true);
    tap.setOn(false);
    assert.equal(tap.waterStream.visible, false);
  } finally {
    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
    for (const t of built.interactiveRig?.textures ?? []) t.dispose();
  }
});
