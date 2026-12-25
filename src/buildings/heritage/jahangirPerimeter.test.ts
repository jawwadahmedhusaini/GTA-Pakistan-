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

test('Stage 3 Perimeter (1) Solid grounded dwarf wall, molded piers & secondary gate foundations', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });
    assert.equal(built.group.userData.stage3PerimeterUpgraded, true);

    const wallGroup = built.group.getObjectByName('jehangir_perimeter_wall_group');
    assert.ok(wallGroup, 'Perimeter wall group missing');
    assert.equal(wallGroup.userData.stage3PerimeterUpgraded, true);

    built.group.updateMatrixWorld(true);

    const groundedNames = [
      'jehangir_perimeter_dwarf_wall_plinths',
      'jehangir_perimeter_pier_plinths',
      'jehangir_secondary_gate_thresholds',
      'jehangir_secondary_gate_trim',
    ];
    for (const name of groundedNames) {
      const obj = wallGroup.getObjectByName(name);
      assert.ok(obj, `Missing grounded perimeter part: ${name}`);
      const box = new THREE.Box3().setFromObject(obj);
      assert.ok(
        box.min.y < 0.0,
        `${name} must extend solidly below ground datum y=0.0 (got min.y=${box.min.y.toFixed(4)})`,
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

test('Stage 3 Perimeter (2) Ornamental ironwork, molded piers, 3 secondary gates & 5 camera presets exist', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });
    const wallGroup = built.group.getObjectByName('jehangir_perimeter_wall_group')!;

    const requiredParts = [
      'jehangir_perimeter_dwarf_walls',
      'jehangir_perimeter_copings',
      'jehangir_perimeter_rails_top',
      'jehangir_perimeter_rails_mid',
      'jehangir_perimeter_rails_lower',
      'jehangir_perimeter_rails_bot',
      'jehangir_perimeter_piers',
      'jehangir_perimeter_pier_bands',
      'jehangir_perimeter_pier_caps',
      'jehangir_perimeter_pier_crowns',
      'jehangir_perimeter_iron_pickets',
      'jehangir_perimeter_spear_finials',
      'jehangir_perimeter_scroll_rings',
      'jehangir_perimeter_frieze_xbraces',
      'jehangir_perimeter_rail_shoes',
      'jehangir_secondary_gate_piers',
      'jehangir_secondary_gate_ironwork',
      'jehangir_secondary_gate_hardware',
      'gate_se_jehangir_road',
      'gate_north_price_road',
      'gate_west_zaibunnisa',
    ];
    for (const name of requiredParts) {
      assert.ok(wallGroup.getObjectByName(name), `Missing Stage 3 perimeter part: ${name}`);
    }

    const pickets = wallGroup.getObjectByName('jehangir_perimeter_iron_pickets') as THREE.InstancedMesh;
    const piers = wallGroup.getObjectByName('jehangir_perimeter_piers') as THREE.InstancedMesh;
    assert.ok(pickets.count >= 2000, `Expected dense wrought-iron pickets (>=2000), got ${pickets.count}`);
    assert.ok(piers.count >= 100, `Expected authentic ~4.8m pier rhythm (>=100 piers), got ${piers.count}`);

    const presets = built.group.userData.stage3PerimeterCameraPresets as JahangirParkCameraPreset[];
    assert.equal(presets.length, 5, 'Must expose 5 Stage 3 perimeter inspection camera presets');
    for (const id of [
      'perimeter_hero_bay',
      'perimeter_pier_coping_detail',
      'perimeter_corner_junction',
      'perimeter_secondary_gate_hero',
      'perimeter_aerial_loop',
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
