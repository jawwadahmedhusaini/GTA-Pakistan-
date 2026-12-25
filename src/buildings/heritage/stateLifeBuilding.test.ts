import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildStateLifeBuildingSite } from './StateLifeBuildingBuilder';
import type { LocalPoint2D, ProcessedMapDataset } from '../../map/geospatialTypes';

function pointInRingXZ(x: number, z: number, ring: LocalPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

test('State Life Building (way/526498276 + way/526498275) builds 2-storey podium + 9-storey brise-soleil tower, PBR maps, safe mumty, and interactive shops', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const podium = ds.buildings.find((b) => b.osmId === 'way/526498276');
  const tower = ds.buildings.find((b) => b.osmId === 'way/526498275');
  assert.ok(podium, 'State Life podium (way/526498276) exists in cached Saddar dataset');
  assert.ok(tower, 'State Life 9-storey tower (way/526498275) exists in cached Saddar dataset');

  const built = buildStateLifeBuildingSite(podium, tower, {
    castShadows: true,
    textureSize: 256,
    anisotropy: 4,
  });

  assert.equal(built.group.name, 'hero_state_life_building');
  assert.ok(
    built.interactiveShops.length >= 24,
    `Expected >= 24 interactive shops around podium, got ${built.interactiveShops.length}`,
  );
  assert.ok(built.worldNightLightAnchors.length >= 3, 'Night light anchors populated');
  assert.ok(built.extraMaterials.length >= 16, 'Dedicated procedural PBR materials created');

  built.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.group);
  assert.ok(Number.isFinite(box.min.y) && Number.isFinite(box.max.y), 'Finite bounds');
  assert.ok(box.min.y >= -0.02 && box.min.y <= 0.05, `Grounded at y=0, got minY=${box.min.y.toFixed(3)}`);
  assert.ok(
    box.max.y >= 42.0,
    `Expected 11-storey total corporate tower + beacon crown >= 42m, got ${box.max.y.toFixed(2)}m`,
  );

  assert.ok(built.group.getObjectByName('state_life_podium_body'), '2-storey podium body present');
  assert.ok(built.group.getObjectByName('state_life_tower_body'), '9-storey sculpted tower body present');
  assert.ok(built.group.getObjectByName('state_life_main_entrance_fascia'), 'Main Abdullah Haroon Rd canopy sign present');
  assert.ok(built.group.getObjectByName('state_life_podium_roof_deck'), 'Podium terrace roof deck present');
  assert.ok(built.group.getObjectByName('state_life_tower_roof_deck'), 'Tower roof deck present');

  const mumty = built.group.getObjectByName('state_life_rooftop_mumty');
  assert.ok(mumty, 'Tower rooftop mechanical penthouse present');
  if (mumty) {
    const pos = mumty.position;
    assert.ok(
      pointInRingXZ(pos.x, pos.z, tower.footprintLocal),
      `Rooftop mumty (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) stays strictly inside 9-storey tower footprint`,
    );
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

  const towerBody = built.group.getObjectByName('state_life_tower_body') as THREE.Mesh;
  const towerMat = towerBody.material as THREE.MeshStandardMaterial;
  assert.ok(towerMat.map && towerMat.normalMap && towerMat.roughnessMap && towerMat.aoMap, 'Concrete panel PBR maps attached');

  const signMesh = built.group.getObjectByName(`${built.interactiveShops[0].id}_sign`) as THREE.Mesh;
  const signMat = signMesh.material as THREE.MeshStandardMaterial;
  const crownMesh = built.group.getObjectByName('state_life_main_entrance_fascia') as THREE.Mesh;
  const crownMat = crownMesh.material as THREE.MeshStandardMaterial;

  built.setNightFactor(0);
  const daySignEm = signMat.emissiveIntensity;
  const dayCrownEm = crownMat.emissiveIntensity;
  built.setNightFactor(1);
  assert.ok(signMat.emissiveIntensity > daySignEm, 'Night factor illuminates shop signboards');
  assert.ok(crownMat.emissiveIntensity > dayCrownEm, 'Night factor illuminates State Life corporate signs');

  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});
