import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildRainbowCentreSite } from './RainbowCentreBuilder';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';

test('Rainbow Centre (way/354298947) builds real OSM footprint, PBR maps, rooftop landmark sign, and interactive shops', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const rainbow = ds.buildings.find((b) => b.osmId === 'way/354298947');
  assert.ok(rainbow, 'Rainbow Centre OSM building exists in cached Saddar dataset');

  const built = buildRainbowCentreSite(rainbow, {
    castShadows: true,
    textureSize: 256,
    anisotropy: 4,
  });

  assert.equal(built.group.name, 'hero_rainbow_centre');
  assert.ok(built.interactiveShops.length >= 20, `Expected >= 20 interactive shops, got ${built.interactiveShops.length}`);
  assert.ok(built.worldNightLightAnchors.length >= 4, 'Night light anchors populated for entrance, shops, and beacon');
  assert.ok(built.extraMaterials.length >= 15, 'Dedicated procedural PBR materials created');

  // Verify grounding, height, and zero NaN / degenerate triangles
  built.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.group);
  assert.ok(Number.isFinite(box.min.y) && Number.isFinite(box.max.y), 'Bounding box finite (no NaNs)');
  assert.ok(box.min.y >= -0.02 && box.min.y <= 0.05, `Grounded at y=0, got minY=${box.min.y.toFixed(3)}`);
  assert.ok(box.max.y >= 40.0, `Expected 10-story plaza + rooftop tanks/beacon >= 40m, got ${box.max.y.toFixed(2)}m`);

  assert.ok(built.group.getObjectByName('rainbow_main_entrance_banner'), 'Main entrance landmark banner present');
  assert.ok(built.group.getObjectByName('rainbow_rooftop_landmark_sign'), 'Rooftop landmark sign present');
  assert.ok(built.group.getObjectByName('rainbow_rooftop_beacon'), 'Rooftop aviation beacon present');

  let meshWithInteractiveMeta = 0;
  let degenTris = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();

  built.group.traverse((obj) => {
    if (obj.userData?.interactiveShop) meshWithInteractiveMeta++;
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const pos = mesh.geometry.getAttribute('position');
    const idx = mesh.geometry.getIndex();
    assert.ok(pos, `Mesh ${mesh.name} has positions`);
    const triCount = (idx ? idx.count : pos.count) / 3;
    for (let i = 0; i < triCount; i++) {
      const i0 = idx ? idx.getX(i * 3) : i * 3;
      const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
      const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      if (ab.cross(ac).lengthSq() < 1e-12) degenTris++;
    }
  });

  assert.ok(meshWithInteractiveMeta >= built.interactiveShops.length * 2, 'Interactive shop metadata bound to meshes');
  assert.equal(degenTris, 0, `Expected 0 degenerate triangles, got ${degenTris}`);

  // Verify night lighting callback safely modulates signage and interior glow
  built.setNightFactor(0);
  const roofSign = built.group.getObjectByName('rainbow_rooftop_landmark_sign') as THREE.Mesh;
  const roofSignMat = roofSign.material as THREE.MeshStandardMaterial;
  const dayEmissive = roofSignMat.emissiveIntensity;
  built.setNightFactor(1);
  assert.ok(roofSignMat.emissiveIntensity > dayEmissive, 'Night factor brightens landmark signage');

  // Verify core concrete material carries PBR normal/roughness/AO maps
  const core = built.group.getObjectByName('rainbow_main_core') as THREE.Mesh;
  const coreMat = core.material as THREE.MeshStandardMaterial;
  assert.ok(coreMat.map, 'Concrete albedo map attached');
  assert.ok(coreMat.normalMap, 'Concrete normal map attached');
  assert.ok(coreMat.roughnessMap, 'Concrete roughness map attached');
  assert.ok(coreMat.aoMap, 'Concrete AO map attached');

  // Clean up GPU resources created in unit test
  if (built.interactiveRig) {
    for (const tex of built.interactiveRig.textures) tex.dispose();
  }
  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});

import { CollisionWorld } from '../../physics/collisionWorld';
import {
  buildRainbowColliders,
  RAINBOW_PLINTH_H,
  resolveRainbowDoorSpecs,
  sampleRainbowElevation,
} from './rainbowDoors';

test('Rainbow Centre hollow plaza has dual portals, colliders, elevation ramp, arcade/DVD/music/electronics/dry-fruit/garment/chai shops & washroom', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const rainbow = ds.buildings.find((b) => b.osmId === 'way/354298947');
  assert.ok(rainbow, 'Rainbow Centre OSM entry exists');

  const doors = resolveRainbowDoorSpecs(rainbow);
  assert.equal(doors.length, 2, 'Expected Main and Side arcade entrance portals');

  const colWorld = new CollisionWorld();
  colWorld.registerMany(buildRainbowColliders(rainbow));
  for (const door of doors) {
    assert.equal(colWorld.isPointBlocked(door.centerX, door.centerZ, 0.35), false, `${door.id} starts open & passable`);
    assert.equal(colWorld.setColliderActive(door.colliderId, true), true);
    assert.equal(colWorld.isPointBlocked(door.centerX, door.centerZ, 0.35), true, `${door.id} blocks when closed`);
    colWorld.setColliderActive(door.colliderId, false);

    const yOut = sampleRainbowElevation(door.centerX + door.outX * (door.stepRun + 0.08), door.centerZ + door.outZ * (door.stepRun + 0.08), rainbow, doors);
    const yMid = sampleRainbowElevation(door.centerX + door.outX * (door.stepRun * 0.5), door.centerZ + door.outZ * (door.stepRun * 0.5), rainbow, doors);
    const yIn = sampleRainbowElevation(door.centerX - door.outX * 2.5, door.centerZ - door.outZ * 2.5, rainbow, doors);
    assert.ok(yOut < yMid && yMid < yIn, `Expected rising elevation on ${door.id} steps`);
    assert.ok(Math.abs(yIn - RAINBOW_PLINTH_H) < 1e-3, `Interior floor stays at ${RAINBOW_PLINTH_H}m`);
  }

  const built = buildRainbowCentreSite(rainbow, { castShadows: false, textureSize: 128, anisotropy: 1 });
  const rig = built.interactiveRig;
  assert.ok(rig, 'interactiveRig returned for Rainbow Centre');
  assert.equal(rig.doors.length, 2, '2 interactive street double doors');
  assert.ok(rig.textures.length >= 25, `Expected >= 25 procedural interior textures, got ${rig.textures.length}`);
  assert.ok(rig.ceilingFans.length >= 6, `Expected >= 6 ceiling fans, got ${rig.ceilingFans.length}`);
  assert.ok(rig.taps.length >= 2, `Expected >= 2 washroom taps, got ${rig.taps.length}`);
  assert.ok(rig.seats.length >= 5, `Expected >= 5 sittable seats, got ${rig.seats.length}`);
  assert.ok(rig.infoBoards.length >= 2, `Expected >= 2 readable info boards, got ${rig.infoBoards.length}`);

  // Ceiling fan switch spins/stops fans
  const fan0 = rig.ceilingFans[0];
  rig.fanSwitch.setOn(true);
  const rot0 = fan0.pivot.rotation.y;
  rig.update(0.3, 1.0, 0.25);
  assert.ok(fan0.pivot.rotation.y !== rot0, 'Ceiling fan spins when switch ON');
  rig.fanSwitch.setOn(false);
  const rotStop = fan0.pivot.rotation.y;
  rig.update(0.3, 2.0, 0.25);
  assert.equal(fan0.pivot.rotation.y, rotStop, 'Ceiling fan stops when switch OFF');

  // Washroom tap toggles water stream
  rig.taps[0].setOn(true);
  assert.equal(rig.taps[0].waterStream.visible, true);
  rig.taps[0].setOn(false);
  assert.equal(rig.taps[0].waterStream.visible, false);

  for (const tex of rig.textures) tex.dispose();
  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});
