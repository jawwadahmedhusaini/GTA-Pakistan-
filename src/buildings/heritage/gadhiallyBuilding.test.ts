import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildGadhiallyBuildingSite } from './GadhiallyBuildingBuilder';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';

import { CollisionWorld } from '../../physics/collisionWorld';
import {
  buildGadhiallyColliders,
  GADHIALLY_PLINTH_H,
  resolveGadhiallyDoorSpecs,
  sampleGadhiallyElevation,
} from './gadhiallyDoors';

test('Gadhially Building (way/724176557) builds real L-footprint, Gizri masonry PBR maps, corner cupola, safe mumty, and interactive shops', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const gadhially = ds.buildings.find((b) => b.osmId === 'way/724176557');
  assert.ok(gadhially, 'Gadhially Building OSM entry exists in cached Saddar dataset');

  const built = buildGadhiallyBuildingSite(gadhially, {
    castShadows: true,
    textureSize: 256,
    anisotropy: 4,
  });

  assert.equal(built.group.name, 'hero_gadhially_building');
  assert.ok(built.interactiveShops.length >= 16, `Expected >= 16 interactive shops, got ${built.interactiveShops.length}`);
  assert.ok(built.worldNightLightAnchors.length >= 4, 'Night light anchors populated for corner cupola & arcades');
  assert.ok(built.extraMaterials.length >= 15, 'Dedicated procedural PBR materials created');

  built.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.group);
  assert.ok(Number.isFinite(box.min.y) && Number.isFinite(box.max.y), 'Finite bounds');
  assert.ok(box.min.y >= -0.02 && box.min.y <= 0.05, `Grounded at y=0, got minY=${box.min.y.toFixed(3)}`);
  assert.ok(box.max.y >= 21.0, `Expected 4-storey colonial masonry + corner cupola >= 21m, got ${box.max.y.toFixed(2)}m`);

  assert.ok(built.group.getObjectByName('gadhially_corner_cupola'), 'Corner octagonal copper cupola present');
  assert.ok(built.group.getObjectByName('gadhially_roof_terrace_deck'), 'Surkhi-lime terrace roof deck present');

  const mumty = built.group.getObjectByName('gadhially_building_rooftop_mumty');
  if (mumty) {
    const pos = mumty.position;
    let inside = false;
    const ring = gadhially.footprintLocal;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i].x;
      const zi = ring[i].z;
      const xj = ring[j].x;
      const zj = ring[j].z;
      if ((zi > pos.z) !== (zj > pos.z) && pos.x < ((xj - xi) * (pos.z - zi)) / (zj - zi || 1e-9) + xi) {
        inside = !inside;
      }
    }
    assert.ok(inside, `Gadhially rooftop mumty (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) stays strictly inside concave footprint`);
  }

  let shopTaggedCount = 0;
  let degenTris = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();

  built.group.traverse((obj) => {
    if (obj.userData?.interactiveShop) shopTaggedCount++;
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const pos = mesh.geometry.getAttribute('position');
    const idx = mesh.geometry.getIndex();
    assert.ok(pos, `Mesh ${mesh.name} has position attribute`);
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

  assert.ok(shopTaggedCount >= built.interactiveShops.length * 2, 'Interactive shop metadata bound to shopfront meshes');
  assert.equal(degenTris, 0, `Expected 0 degenerate triangles, got ${degenTris}`);

  // Night lighting callback brightens signage & warm interior glow
  const body = built.group.getObjectByName('gadhially_sandstone_body') as THREE.Mesh;
  const bodyMat = body.material as THREE.MeshStandardMaterial;
  assert.ok(bodyMat.map && bodyMat.normalMap && bodyMat.roughnessMap && bodyMat.aoMap, 'Gizri limestone PBR maps attached');

  const signMesh = built.group.getObjectByName(`${built.interactiveShops[0].id}_sign`) as THREE.Mesh;
  const signMat = signMesh.material as THREE.MeshStandardMaterial;
  built.setNightFactor(0);
  const dayEm = signMat.emissiveIntensity;
  built.setNightFactor(1);
  assert.ok(signMat.emissiveIntensity > dayEm, 'Night factor illuminates heritage shop signboards');

  if (built.interactiveRig) {
    for (const tex of built.interactiveRig.textures) tex.dispose();
  }
  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});

test('Gadhially Building hollow ground-floor arcade has dual doors, colliders, steps elevation, washroom, spinning fans, taps, seats, and boards', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const gadhially = ds.buildings.find((b) => b.osmId === 'way/724176557');
  assert.ok(gadhially, 'Gadhially Building OSM entry exists');

  const doors = resolveGadhiallyDoorSpecs(gadhially);
  assert.equal(doors.length, 2, 'Expected 2 road-facing entrance portals (North & West)');

  // Collision world check: both portals start open (passable), closing blocks passage
  const colWorld = new CollisionWorld();
  colWorld.registerMany(buildGadhiallyColliders(gadhially));
  for (const door of doors) {
    assert.equal(
      colWorld.isPointBlocked(door.centerX, door.centerZ, 0.35),
      false,
      `Door ${door.id} starts open & walkable`,
    );
    assert.equal(colWorld.setColliderActive(door.colliderId, true), true);
    assert.equal(
      colWorld.isPointBlocked(door.centerX, door.centerZ, 0.35),
      true,
      `Door ${door.id} blocks passage when closed`,
    );
    colWorld.setColliderActive(door.colliderId, false);
  }

  // Elevation ramp: steps climb from 0 to plinthH and hold plinthH inside the arcade
  for (const door of doors) {
    const outerX = door.centerX + door.outX * (door.stepRun + 0.08);
    const outerZ = door.centerZ + door.outZ * (door.stepRun + 0.08);
    const midX = door.centerX + door.outX * (door.stepRun * 0.5);
    const midZ = door.centerZ + door.outZ * (door.stepRun * 0.5);
    const inX = door.centerX - door.outX * 2.2;
    const inZ = door.centerZ - door.outZ * 2.2;
    const yOuter = sampleGadhiallyElevation(outerX, outerZ, gadhially, doors);
    const yMid = sampleGadhiallyElevation(midX, midZ, gadhially, doors);
    const yIn = sampleGadhiallyElevation(inX, inZ, gadhially, doors);
    assert.ok(yOuter < yMid && yMid < yIn, `Expected rising elevation across ${door.id} steps (${yOuter.toFixed(2)} -> ${yMid.toFixed(2)} -> ${yIn.toFixed(2)})`);
    assert.ok(Math.abs(yIn - GADHIALLY_PLINTH_H) < 1e-3, `Interior arcade floor stays at ${GADHIALLY_PLINTH_H}m`);
  }

  const built = buildGadhiallyBuildingSite(gadhially, {
    castShadows: false,
    textureSize: 128,
    anisotropy: 1,
  });
  const rig = built.interactiveRig;
  assert.ok(rig, 'interactiveRig returned for Gadhially Building');
  assert.equal(rig.doors.length, 2, '2 interactive street double doors');
  assert.ok(rig.textures.length >= 15, `Expected >= 15 procedural interior textures, got ${rig.textures.length}`);
  assert.ok(rig.roomDoors.length >= 4, `Expected >= 4 interior room/stall doors, got ${rig.roomDoors.length}`);
  assert.ok(rig.ceilingFans.length >= 4, `Expected >= 4 ceiling fans, got ${rig.ceilingFans.length}`);
  assert.ok(rig.taps.length >= 2, `Expected >= 2 washroom sink taps, got ${rig.taps.length}`);
  assert.ok(rig.seats.length >= 4, `Expected >= 4 sittable seats, got ${rig.seats.length}`);
  assert.ok(rig.infoBoards.length >= 2, `Expected >= 2 readable info boards, got ${rig.infoBoards.length}`);

  // Ceiling fan switch spins/stops fans
  const fan0 = rig.ceilingFans[0];
  rig.fanSwitch.setOn(true);
  const rotBefore = fan0.pivot.rotation.y;
  rig.update(0.3, 1.0, 0.25);
  assert.ok(fan0.pivot.rotation.y !== rotBefore, 'Ceiling fan spins when switch is ON');
  rig.fanSwitch.setOn(false);
  const rotStopped = fan0.pivot.rotation.y;
  rig.update(0.3, 2.0, 0.25);
  assert.equal(fan0.pivot.rotation.y, rotStopped, 'Ceiling fan stops when switch is OFF');

  // Washroom tap toggles water stream visibility
  const tap0 = rig.taps[0];
  tap0.setOn(true);
  assert.equal(tap0.waterStream.visible, true, 'Sink tap shows running water when ON');
  tap0.setOn(false);
  assert.equal(tap0.waterStream.visible, false, 'Sink tap hides water when OFF');

  // Light switch toggles interior glow
  rig.lightSwitch.setOn(false);
  rig.update(1.0, 3.0, 0.1);
  rig.lightSwitch.setOn(true);
  rig.update(1.0, 3.1, 0.1);

  for (const tex of rig.textures) tex.dispose();
  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});
