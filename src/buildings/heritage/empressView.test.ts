import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildEmpressViewSite } from './EmpressViewBuilder';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';

test('Empress View (relation/12343444) builds 11-storey tower, stucco/terracotta PBR maps, safe mumty, and interactive shops', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const empressView = ds.buildings.find((b) => b.osmId === 'relation/12343444');
  assert.ok(empressView, 'Empress View OSM entry exists in cached Saddar dataset');

  const built = buildEmpressViewSite(empressView, {
    castShadows: true,
    textureSize: 256,
    anisotropy: 4,
  });

  assert.equal(built.group.name, 'hero_empress_view');
  assert.equal(
    built.group.getObjectByName('empress_view_colonnade_screen'),
    undefined,
    'Heritage contract: no colonnade screen object',
  );
  assert.ok(
    built.interactiveShops.length >= 20,
    `Expected >= 20 interactive shops on commercial podium, got ${built.interactiveShops.length}`,
  );
  assert.ok(built.worldNightLightAnchors.length >= 4, 'Night light anchors populated');
  assert.ok(built.extraMaterials.length >= 15, 'Dedicated procedural PBR materials created');

  built.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.group);
  assert.ok(Number.isFinite(box.min.y) && Number.isFinite(box.max.y), 'Finite bounds');
  assert.ok(box.min.y >= -0.02 && box.min.y <= 0.05, `Grounded at y=0, got minY=${box.min.y.toFixed(3)}`);
  assert.ok(box.max.y >= 35.0, `Expected 11-storey tower + rooftop structures >= 35m, got ${box.max.y.toFixed(2)}m`);

  assert.ok(built.group.getObjectByName('empress_view_roof_deck'), 'Roof terrace screed deck present');
  assert.ok(built.group.getObjectByName('empress_view_rooftop_landmark_sign'), 'Rooftop landmark sign present');
  assert.ok(built.group.getObjectByName('empress_view_lobby_banner'), 'Primary lobby banner present');

  const mumty = built.group.getObjectByName('empress_view_rooftop_mumty');
  assert.ok(mumty, 'Rooftop mumty present');
  if (mumty) {
    const pos = mumty.position;
    let inside = false;
    const ring = empressView.footprintLocal;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i].x;
      const zi = ring[i].z;
      const xj = ring[j].x;
      const zj = ring[j].z;
      if ((zi > pos.z) !== (zj > pos.z) && pos.x < ((xj - xi) * (pos.z - zi)) / (zj - zi || 1e-9) + xi) {
        inside = !inside;
      }
    }
    assert.ok(inside, `Empress View rooftop mumty (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) stays strictly inside footprint`);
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

  const body = built.group.getObjectByName('empress_view_core') as THREE.Mesh;
  const bodyMat = body.material as THREE.MeshStandardMaterial;
  assert.ok(bodyMat.map && bodyMat.normalMap && bodyMat.roughnessMap && bodyMat.aoMap, 'Weathered stucco PBR maps attached');

  const signMesh = built.group.getObjectByName(`${built.interactiveShops[0].id}_sign`) as THREE.Mesh;
  const signMat = signMesh.material as THREE.MeshStandardMaterial;
  built.setNightFactor(0);
  const dayEm = signMat.emissiveIntensity;
  built.setNightFactor(1);
  assert.ok(signMat.emissiveIntensity > dayEm, 'Night factor illuminates shop signboards');

  if (built.interactiveRig) {
    for (const tex of built.interactiveRig.textures) tex.dispose();
  }
  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});

import { CollisionWorld } from '../../physics/collisionWorld';
import {
  buildEmpressViewColliders,
  EMPRESS_VIEW_PLINTH_H,
  resolveEmpressViewDoorSpecs,
  sampleEmpressViewElevation,
} from './empressViewDoors';

test('Empress View hollow commercial podium & tower lobby has dual portals, colliders, elevation ramp, 8 detailed shops & washroom', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const empressView = ds.buildings.find((b) => b.osmId === 'relation/12343444');
  assert.ok(empressView, 'Empress View OSM entry exists');

  const doors = resolveEmpressViewDoorSpecs(empressView);
  assert.equal(doors.length, 2, 'Expected Main Lobby and Side Arcade entrance portals');

  const colWorld = new CollisionWorld();
  colWorld.registerMany(buildEmpressViewColliders(empressView));
  for (const door of doors) {
    assert.equal(colWorld.isPointBlocked(door.centerX, door.centerZ, 0.35), false, `${door.id} starts open & passable`);
    assert.equal(colWorld.setColliderActive(door.colliderId, true), true);
    assert.equal(colWorld.isPointBlocked(door.centerX, door.centerZ, 0.35), true, `${door.id} blocks when closed`);
    colWorld.setColliderActive(door.colliderId, false);

    const yOut = sampleEmpressViewElevation(
      door.centerX + door.outX * (door.stepRun + 0.08),
      door.centerZ + door.outZ * (door.stepRun + 0.08),
      empressView,
      doors,
    );
    const yMid = sampleEmpressViewElevation(
      door.centerX + door.outX * (door.stepRun * 0.5),
      door.centerZ + door.outZ * (door.stepRun * 0.5),
      empressView,
      doors,
    );
    const yIn = sampleEmpressViewElevation(
      door.centerX - door.outX * 2.5,
      door.centerZ - door.outZ * 2.5,
      empressView,
      doors,
    );
    assert.ok(yOut < yMid && yMid < yIn, `Expected rising elevation on ${door.id} steps`);
    assert.ok(Math.abs(yIn - EMPRESS_VIEW_PLINTH_H) < 1e-3, `Interior floor stays at ${EMPRESS_VIEW_PLINTH_H}m`);
  }

  const built = buildEmpressViewSite(empressView, { castShadows: false, textureSize: 128, anisotropy: 1 });
  const rig = built.interactiveRig;
  assert.ok(rig, 'interactiveRig returned for Empress View');
  assert.equal(rig.doors.length, 2, '2 interactive street double doors');
  assert.ok(rig.textures.length >= 30, `Expected >= 30 procedural interior textures, got ${rig.textures.length}`);
  assert.ok(rig.ceilingFans.length >= 6, `Expected >= 6 ceiling fans, got ${rig.ceilingFans.length}`);
  assert.ok(rig.taps.length >= 2, `Expected >= 2 washroom taps, got ${rig.taps.length}`);
  assert.ok(rig.seats.length >= 5, `Expected >= 5 sittable seats, got ${rig.seats.length}`);
  assert.ok(rig.infoBoards.length >= 1, `Expected >= 1 readable info board, got ${rig.infoBoards.length}`);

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
