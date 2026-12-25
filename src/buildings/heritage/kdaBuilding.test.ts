import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildKdaBuildingSite } from './KdaBuildingBuilder';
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

test('KDA Building (relation/10452456) builds buff-limestone central courtyard block, dual pavilions, safe mumty, and interactive shops', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const kda = ds.buildings.find((b) => b.osmId === 'relation/10452456');
  assert.ok(kda, 'KDA Building OSM entry exists in cached Saddar dataset');

  const built = buildKdaBuildingSite(kda, {
    castShadows: true,
    textureSize: 256,
    anisotropy: 4,
  });

  assert.equal(built.group.name, 'hero_kda_building');
  assert.ok(
    built.interactiveShops.length >= 24,
    `Expected >= 24 interactive shops along outer street avenues, got ${built.interactiveShops.length}`,
  );
  assert.ok(built.worldNightLightAnchors.length >= 4, 'Night light anchors populated');
  assert.ok(built.extraMaterials.length >= 18, 'Dedicated procedural PBR materials created');

  built.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.group);
  assert.ok(Number.isFinite(box.min.y) && Number.isFinite(box.max.y), 'Finite bounds');
  assert.ok(box.min.y >= -0.02 && box.min.y <= 0.05, `Grounded at y=0, got minY=${box.min.y.toFixed(3)}`);
  assert.ok(box.max.y >= 20.0, `Expected 4-storey civic building + pavilions >= 20m, got ${box.max.y.toFixed(2)}m`);

  assert.ok(built.group.getObjectByName('kda_nw_pavilion'), 'NW corner pavilion present');
  assert.ok(built.group.getObjectByName('kda_sw_pavilion'), 'SW corner pavilion present');
  assert.ok(built.group.getObjectByName('kda_civic_plaque_west'), 'West Raja Ghazanfar Ali Rd civic plaque present');
  assert.ok(built.group.getObjectByName('kda_civic_plaque_east'), 'East Cloth Market St civic plaque present');
  assert.ok(built.group.getObjectByName('kda_civic_plaque_north'), 'North Bohra St civic plaque present');
  assert.ok(built.group.getObjectByName('kda_roof_deck'), 'Terrace roof deck present');
  assert.ok(built.group.getObjectByName('kda_courtyard_floor'), 'Central courtyard chowk floor present');

  const mumty = built.group.getObjectByName('kda_rooftop_mumty');
  assert.ok(mumty, 'Rooftop mumty present');
  if (mumty) {
    const pos = mumty.position;
    assert.ok(
      pointInRingXZ(pos.x, pos.z, kda.footprintLocal),
      `KDA rooftop mumty (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) stays inside outer footprint`,
    );
    for (const innerRing of kda.innerRingsLocal ?? []) {
      assert.equal(
        pointInRingXZ(pos.x, pos.z, innerRing),
        false,
        `KDA rooftop mumty (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) must not float inside central courtyard hole`,
      );
    }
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

  const body = built.group.getObjectByName('kda_limestone_body') as THREE.Mesh;
  const bodyMat = body.material as THREE.MeshStandardMaterial;
  assert.ok(bodyMat.map && bodyMat.normalMap && bodyMat.roughnessMap && bodyMat.aoMap, 'Buff limestone PBR maps attached');

  const signMesh = built.group.getObjectByName(`${built.interactiveShops[0].id}_sign`) as THREE.Mesh;
  const signMat = signMesh.material as THREE.MeshStandardMaterial;
  const plaqueMesh = built.group.getObjectByName('kda_civic_plaque_west') as THREE.Mesh;
  const plaqueMat = plaqueMesh.material as THREE.MeshStandardMaterial;

  built.setNightFactor(0);
  const daySignEm = signMat.emissiveIntensity;
  const dayPlaqueEm = plaqueMat.emissiveIntensity;
  built.setNightFactor(1);
  assert.ok(signMat.emissiveIntensity > daySignEm, 'Night factor illuminates shop signboards');
  assert.ok(plaqueMat.emissiveIntensity > dayPlaqueEm, 'Night factor illuminates KDA civic plaque');

  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});
