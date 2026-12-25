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

test('Stage 1 Gate (1) Showcase 1024px-capable PBR materials expose map, normalMap, roughnessMap & aoMap on channel 0', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });
    const pm = built.parkMaterials;

    for (const [label, mat] of [
      ['ochrePlaster', pm.ochrePlaster],
      ['ochreTrim', pm.ochreTrim],
      ['blockPaver', pm.blockPaver],
      ['paverBorder', pm.paverBorder],
      ['concreteStep', pm.concreteStep],
      ['ironGreen', pm.ironGreen],
      ['boothTimber', pm.boothTimber],
      ['brushedSteel', pm.brushedSteel],
    ] as const) {
      assert.ok(mat.map, `${label} missing albedo map`);
      assert.ok(mat.normalMap, `${label} missing normalMap`);
      assert.ok(mat.roughnessMap, `${label} missing roughnessMap`);
      assert.ok(mat.aoMap, `${label} missing aoMap`);
      assert.equal(mat.aoMap.channel, 0, `${label} aoMap must sample uv channel 0`);
    }
    assert.ok(pm.ironGreen.metalnessMap, 'ironGreen must include patina metalnessMap');
    assert.ok(pm.gateNoticeBoard.map, 'gateNoticeBoard texture missing');
    assert.ok(pm.scannerHeaderPanel.map, 'scannerHeaderPanel texture missing');

    built.geometries.forEach((g) => g.dispose());
    pm.dispose();
  } finally {
    stub.dispose();
  }
});

test('Stage 1 Gate (2) All showcase gate sub-assemblies, 3D lettering, grounded steps & 5 camera presets exist', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });
    assert.equal(built.group.userData.stage1GateUpgraded, true);

    const requiredParts = [
      'gate_east_depot_lines_triple_arch_wall',
      'gate_east_depot_lines_dressed_masonry_trim',
      'gate_east_depot_lines_pil_rustication',
      'gate_east_depot_lines_cornice_dentils',
      'gate_east_depot_lines_sign_3d_outer',
      'gate_east_depot_lines_sign_3d_inner',
      'gate_east_depot_lines_arch_fanlight_grilles',
      'gate_east_depot_lines_forecourt',
      'gate_east_depot_lines_fore_borders',
      'gate_east_depot_lines_entrance_stair_flight',
      'gate_east_depot_lines_inner_seating_bays',
      'gate_east_depot_lines_planter_soil_beds',
      'gate_east_depot_lines_inner_planter_shrubs',
      'gate_east_depot_lines_security_scanner_booth',
      'gate_east_depot_lines_scanner_detector_portal',
      'gate_east_depot_lines_scanner_panel_front',
      'gate_east_depot_lines_notice_board_face',
      'gate_east_depot_lines_cctv_camera',
      'gate_east_depot_lines_wall_lantern_brackets',
      'gate_east_depot_lines_wall_lantern_globes',
    ];
    for (const name of requiredParts) {
      assert.ok(built.group.getObjectByName(name), `Missing Stage 1 gate part: ${name}`);
    }

    // Confirm entrance stairs & gate wall are grounded cleanly below y = 0.0 (zero floating gap)
    built.group.updateMatrixWorld(true);
    const stairBox = new THREE.Box3().setFromObject(
      built.group.getObjectByName('gate_east_depot_lines_entrance_stair_flight')!,
    );
    const wallBox = new THREE.Box3().setFromObject(
      built.group.getObjectByName('gate_east_depot_lines_triple_arch_wall')!,
    );
    assert.ok(stairBox.min.y < 0, `Entrance stairs must extend below y=0.0, got ${stairBox.min.y}`);
    assert.ok(wallBox.min.y < 0, `Gate wall must extend below y=0.0, got ${wallBox.min.y}`);

    const presets = built.group.userData.stage1GateCameraPresets as JahangirParkCameraPreset[];
    assert.equal(presets.length, 5, 'Must expose 5 Stage 1 gate inspection camera presets');
    for (const p of presets) {
      for (const v of [...p.position, ...p.target, p.fov]) {
        assert.ok(Number.isFinite(v), `Non-finite value in preset ${p.id}`);
      }
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    stub.dispose();
  }
});
