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
  for (const g of built.geometries) g.dispose();
  for (const m of built.extraMaterials) m.dispose();
});
