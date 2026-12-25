import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildJahangirParkSite } from './JahangirParkBuilder';
import { JAHANGIR_PARK_OSM_ID, type JahangirParkCameraPreset } from './JahangirParkSiteData';

function createHeadlessStubMaterials(): HeritageMaterials {
  const mat = new THREE.MeshStandardMaterial({ name: 'stub' });
  return new Proxy(
    { dispose: () => mat.dispose() } as Record<string, unknown>,
    { get: (t, p) => (p in t ? t[p as string] : mat) },
  ) as unknown as HeritageMaterials;
}

function loadProcessedDataset(): ProcessedMapDataset {
  const fullPath = path.resolve(process.cwd(), 'data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as ProcessedMapDataset;
}

test('Stage 4 Grounds (1) Grounded entrance courtyard, seating terraces & outer street kerbstones', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });
    assert.equal(built.group.userData.stage4GroundsUpgraded, true);

    built.group.updateMatrixWorld(true);

    for (const name of [
      'jehangir_entrance_courtyard_pavers',
      'jehangir_entrance_seating_terraces',
      'jehangir_sidewalk_street_kerbs',
    ]) {
      const obj = built.group.getObjectByName(name);
      assert.ok(obj, `Missing grounded Stage 4 assembly: ${name}`);
      const box = new THREE.Box3().setFromObject(obj);
      assert.ok(
        box.min.y < 0.0,
        `${name} must extend below datum y=0.0 (got min.y=${box.min.y.toFixed(4)})`,
      );
      assert.ok(
        box.min.y >= -0.05,
        `${name} must respect min.y >= -0.05 (got min.y=${box.min.y.toFixed(4)})`,
      );
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    stub.dispose();
  }
});

test('Stage 4 Grounds (2) Walkway brick runners, plaza medallion, parterre islands & 5 camera presets exist', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });

    const requiredParts = [
      'jehangir_park_turf',
      'jehangir_perimeter_soil_border',
      'jehangir_perimeter_soil_edging',
      'jehangir_perimeter_soil_brick_trim',
      'jehangir_paths_brick_borders',
      'jehangir_paths_concrete_kerbs',
      'jehangir_paths_drain_lips',
      'jehangir_central_plaza',
      'jehangir_central_plaza_medallion',
      'jehangir_central_plaza_kerb',
      'jehangir_entrance_courtyard_borders',
      'jehangir_entrance_parterre_kerbs',
      'jehangir_entrance_parterre_soil_beds',
      'jehangir_entrance_parterre_islands',
      'jehangir_entrance_seating_terrace_caps',
      'jehangir_entrance_terrace_benches_wood',
      'jehangir_entrance_terrace_benches_iron',
    ];
    for (const name of requiredParts) {
      assert.ok(built.group.getObjectByName(name), `Missing Stage 4 grounds part: ${name}`);
    }

    // Confirm turf & central plaza preserve clean >=3cm vertical separation
    built.group.updateMatrixWorld(true);
    const turfTop = new THREE.Box3().setFromObject(built.group.getObjectByName('jehangir_park_turf')!).max.y;
    const plazaTop = new THREE.Box3().setFromObject(built.group.getObjectByName('jehangir_central_plaza')!).max.y;
    assert.ok(plazaTop - turfTop >= 0.03, `Plaza must stay >=3cm above turf (diff=${(plazaTop - turfTop).toFixed(4)})`);

    const presets = built.group.userData.stage4GroundsCameraPresets as JahangirParkCameraPreset[];
    assert.equal(presets.length, 5, 'Must expose 5 Stage 4 grounds inspection camera presets');
    for (const id of [
      'grounds_entrance_courtyard',
      'grounds_walkway_kerb_detail',
      'grounds_central_plaza_medallion',
      'grounds_parterre_terrace_closeup',
      'grounds_sidewalk_apron_check',
    ]) {
      const p = presets.find((item) => item.id === id);
      assert.ok(p, `Missing camera preset ${id}`);
      for (const v of [...p.position, ...p.target, p.fov]) {
        assert.ok(Number.isFinite(v), `Non-finite value in preset ${id}`);
      }
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    stub.dispose();
  }
});
