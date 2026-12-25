import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { buildParsiFireTempleSite } from './ParsiFireTempleBuilder';

test('Parsi Fire Temple (way/693168855) builds ivory lime-ashlar sanctuary, Faravahar portico, Mangalore tile roof (no dome), PBR maps, and interactive plaques', () => {
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
  const temple = dataset.buildings.find((b) => b.osmId === 'way/693168855');
  assert.ok(temple, 'way/693168855 must exist in processed Saddar cache');

  const res = buildParsiFireTempleSite(temple, {
    castShadows: false,
    textureSize: 128,
    anisotropy: 1,
  });

  assert.equal(res.group.name, 'hero_parsi_fire_temple');
  assert.ok(res.geometries.length > 0, 'Expected tracked geometries');
  assert.ok(res.worldNightLightAnchors.length >= 2, 'Expected warm porch and gate night light anchors');

  // Verify exact Zoroastrian Dar-e-Meher elements (strictly NO dome/minaret)
  const names: string[] = [];
  res.group.traverse((obj) => {
    if (obj.name) names.push(obj.name);
  });
  assert.ok(names.includes('agiary_sanctuary'), 'Missing sanctuary body');
  assert.ok(names.includes('agiary_pitched_roof'), 'Missing pitched Mangalore terracotta-tile hipped roof');
  assert.ok(names.includes('agiary_atash_urn'), 'Missing central sacred brass Atash urn finial');
  assert.ok(names.includes('agiary_heritage_plaque'), 'Missing heritage entrance plaque');
  assert.ok(names.includes('agiary_gate_trust_plaque'), 'Missing gate trust plaque');
  assert.ok(!names.some((n) => /dome|minaret/i.test(n)), 'Zoroastrian Agiary must not contain dome or minaret meshes');

  // Verify PBR materials with maps
  const ashlar = res.extraMaterials.find((m) => m.name === 'agiary_ivory_ashlar') as THREE.MeshStandardMaterial | undefined;
  const tile = res.extraMaterials.find((m) => m.name === 'agiary_mangalore_tile') as THREE.MeshStandardMaterial | undefined;
  assert.ok(ashlar?.map && ashlar.normalMap && ashlar.roughnessMap, 'Ivory ashlar PBR maps missing');
  assert.ok(tile?.map && tile.normalMap && tile.roughnessMap, 'Mangalore tile PBR maps missing');

  // Verify interactive plaques
  assert.equal(res.interactiveShops.length, 2);
  assert.ok(res.interactiveShops.some((s) => s.id === 'parsi_temple_sanctuary'));
  assert.ok(res.interactiveShops.some((s) => s.id === 'parsi_temple_trust_desk'));

  // Verify night factor transitions cleanly
  const glass = res.extraMaterials.find((m) => m.name === 'agiary_sanctuary_warm_glass') as THREE.MeshStandardMaterial;
  res.setNightFactor(0);
  const dayE = glass.emissiveIntensity;
  res.setNightFactor(1);
  const nightE = glass.emissiveIntensity;
  assert.ok(nightE > dayE, 'Sanctuary warm glass must brighten at night');

  // Verify grounded bounding box
  res.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(res.group);
  assert.ok(box.min.y >= -0.05 && box.min.y <= 0.05, `Expected grounded base near y=0, got ${box.min.y}`);
  assert.ok(box.max.y > 14 && box.max.y < 19, `Expected temple roof + urn height in 14..19m, got ${box.max.y}`);
});
