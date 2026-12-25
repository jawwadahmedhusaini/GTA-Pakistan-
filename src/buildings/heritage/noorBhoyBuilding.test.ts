import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildNoorBhoyBuildingSite } from './NoorBhoyBuildingBuilder';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';

test('Noor Bhoy & Sons Building (way/757521078) builds Gizri sandstone U-courtyard heritage arcade, dual cupolas, and interactive shops', () => {
  const ds: ProcessedMapDataset = JSON.parse(
    fs.readFileSync('data/karachi-cache/processed-karachi-saddar-v1.json', 'utf8'),
  );
  const noorBhoy = ds.buildings.find((b) => b.osmId === 'way/757521078');
  assert.ok(noorBhoy, 'Noor Bhoy & Sons OSM entry exists in cached Saddar dataset');

  const built = buildNoorBhoyBuildingSite(noorBhoy, {
    castShadows: true,
    textureSize: 256,
    anisotropy: 4,
  });

  assert.equal(built.group.name, 'hero_noor_bhoy_sons');
  assert.ok(
    built.interactiveShops.length >= 20,
    `Expected >= 20 interactive shops along outer street facades, got ${built.interactiveShops.length}`,
  );
  assert.ok(built.worldNightLightAnchors.length >= 4, 'Night light anchors populated');
  assert.ok(built.extraMaterials.length >= 15, 'Dedicated procedural PBR materials created');

  built.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(built.group);
  assert.ok(Number.isFinite(box.min.y) && Number.isFinite(box.max.y), 'Finite bounds');
  assert.ok(box.min.y >= -0.02 && box.min.y <= 0.05, `Grounded at y=0, got minY=${box.min.y.toFixed(3)}`);
  assert.ok(box.max.y >= 20.0, `Expected 4-storey colonial building + dual cupolas >= 20m, got ${box.max.y.toFixed(2)}m`);

  assert.ok(built.group.getObjectByName('noor_bhoy_nw_cupola'), 'NW corner copper cupola present');
  assert.ok(built.group.getObjectByName('noor_bhoy_se_cupola'), 'SE corner copper cupola present');
  assert.ok(built.group.getObjectByName('noor_bhoy_corner_clock'), 'NW corner heritage clock dial present');
  assert.ok(built.group.getObjectByName('noor_bhoy_heritage_plaque'), 'Primary Bohra St pediment plaque present');
  assert.ok(built.group.getObjectByName('noor_bhoy_heritage_plaque_frere'), 'Frere Rd pediment plaque present');
  assert.ok(built.group.getObjectByName('noor_bhoy_roof_deck'), 'Roof terrace surkhi deck present');

  const mumty = built.group.getObjectByName('noor_bhoy_rooftop_mumty');
  assert.ok(mumty, 'Rooftop mumty present');
  if (mumty) {
    const pos = mumty.position;
    let inside = false;
    const ring = noorBhoy.footprintLocal;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i].x;
      const zi = ring[i].z;
      const xj = ring[j].x;
      const zj = ring[j].z;
      if ((zi > pos.z) !== (zj > pos.z) && pos.x < ((xj - xi) * (pos.z - zi)) / (zj - zi || 1e-9) + xi) {
        inside = !inside;
      }
    }
    assert.ok(inside, `Noor Bhoy rooftop mumty (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) stays strictly inside footprint`);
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

  const body = built.group.getObjectByName('noor_bhoy_sandstone_body') as THREE.Mesh;
  const bodyMat = body.material as THREE.MeshStandardMaterial;
  assert.ok(bodyMat.map && bodyMat.normalMap && bodyMat.roughnessMap && bodyMat.aoMap, 'Gizri sandstone PBR maps attached');

  const signMesh = built.group.getObjectByName(`${built.interactiveShops[0].id}_sign`) as THREE.Mesh;
  const signMat = signMesh.material as THREE.MeshStandardMaterial;
  const clockMesh = built.group.getObjectByName('noor_bhoy_corner_clock') as THREE.Mesh;
  const clockMat = clockMesh.material as THREE.MeshStandardMaterial;

  built.setNightFactor(0);
  const daySignEm = signMat.emissiveIntensity;
  const dayClockEm = clockMat.emissiveIntensity;
  built.setNightFactor(1);
  assert.ok(signMat.emissiveIntensity > daySignEm, 'Night factor illuminates shop signboards');
  assert.ok(clockMat.emissiveIntensity > dayClockEm, 'Night factor illuminates corner heritage clock dial');

  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});
