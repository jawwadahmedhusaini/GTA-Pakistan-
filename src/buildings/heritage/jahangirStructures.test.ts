import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildJahangirAviary, JAHANGIR_AVIARY_OSM_ID } from './JahangirAviaryBuilder';
import { buildJahangirParkSite } from './JahangirParkBuilder';
import {
  JAHANGIR_PARK_OSM_ID,
  type JahangirParkCameraPreset,
} from './JahangirParkSiteData';

function createHeadlessStubMaterials(): HeritageMaterials {
  const mk = (hex: number) => new THREE.MeshStandardMaterial({ color: hex });
  return {
    gizriSandstone: mk(0xc9a572),
    redSandstoneTrim: mk(0x924c3d),
    darkGranitePlinth: mk(0x564e46),
    whiteMarbleMonument: mk(0xe2dacc),
    courtyardFlagstone: mk(0xb8a890),
    heritageRoofTile: mk(0x7a4a3a),
    archInteriorShadow: mk(0x3b332b),
    warmArcadeInterior: mk(0x846e54),
    marketLanternGlow: mk(0xffe4ad),
    gothicTimberLouver: mk(0x4c3626),
    heritageGlass: mk(0x263945),
    cathedralStainedGlass: mk(0x2d486e),
    agedBrass: mk(0xc99a3e),
    wroughtIron: mk(0x26282a),
    modernConcreteFacade: mk(0xc2b8a6),
    parkLawnTurf: mk(0x4a6838),
    parkStonePath: mk(0xc3a882),
    clockDialFace: mk(0xf7eed9),
    foliageNeem: mk(0x43623d),
    floralHedgeFoliage: mk(0x6c8e4d),
    neemTreeBark: mk(0x5c4a3a),
    neemLeafCanopy: mk(0x43623d),
    fountainWater: mk(0x2c6e80),
    urbanStoneApron: mk(0xa89f91),
    cathedralCourtyardEarth: mk(0xab977a),
    parishLimePlaster: mk(0xd8ccb4),
    parishTerracottaTile: mk(0x8a4d3b),
    parishSlateRoof: mk(0x4c545b),
    parishShadedInterior: mk(0x2f2822),
    parishCompoundWall: mk(0x9e8b70),
    dispose() {
      for (const v of Object.values(this)) {
        if (v instanceof THREE.Material) v.dispose();
      }
    },
  } as unknown as HeritageMaterials;
}

function loadProcessedDataset(): ProcessedMapDataset {
  const fullPath = path.resolve(process.cwd(), 'data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as ProcessedMapDataset;
}

function countDegenerateTris(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  if (!pos) return 0;
  const idx = geo.index;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let deg = 0;
  for (let i = 0; i < triCount; i++) {
    const i0 = idx ? idx.getX(i * 3) : i * 3;
    const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cross.crossVectors(ab, ac);
    if (cross.lengthSq() < 1e-12) deg += 1;
  }
  return deg;
}

test('Stage 6 Structures (1) Bird Aviary PBR + AO upgrade, grounded coping curb & flanged H-beam frame', () => {
  const ds = loadProcessedDataset();
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_AVIARY_OSM_ID)!;
  const aviary = buildJahangirAviary(b737, { textureSize: 128 });
  try {
    assert.equal(aviary.group.userData.stage6Polished, true);
    assert.equal(aviary.extraMaterials.length, 8);
    assert.ok(aviary.drawCallCount <= 22, `Expected <=22 aviary draw calls, got ${aviary.drawCallCount}`);

    for (const m of [
      aviary.materials.foundationCurb,
      aviary.materials.interiorGround,
      aviary.materials.eavesSteelGreen,
      aviary.materials.trussSteelDark,
      aviary.materials.galvanizedHardware,
      aviary.materials.wireMeshWall,
      aviary.materials.wireMeshRoof,
    ]) {
      assert.ok(m.map, `${m.name} missing albedo map`);
      assert.ok(m.normalMap, `${m.name} missing normalMap`);
      assert.ok(m.roughnessMap, `${m.name} missing roughnessMap`);
      assert.ok(m.aoMap, `${m.name} missing aoMap`);
      assert.equal(m.aoMap.channel, 0, `${m.name} aoMap must sample UV0`);
    }

    const curb = aviary.group.getObjectByName('aviary_foundation_curb') as THREE.Mesh;
    const curbBox = new THREE.Box3().setFromObject(curb);
    assert.ok(curbBox.min.y >= -0.05 && curbBox.min.y <= 0.0, `Expected curb grounded below 0, got ${curbBox.min.y}`);

    const cols = aviary.group.getObjectByName('aviary_perimeter_columns') as THREE.InstancedMesh;
    assert.ok(cols.geometry.attributes.position.count > 100, 'Expected flanged H-beam column geometry');
    assert.equal(countDegenerateTris(cols.geometry), 0);
  } finally {
    aviary.geometries.forEach((g) => g.dispose());
    aviary.materials.dispose();
  }
});

test('Stage 6 Structures (2) High-mast floodlights, scalloped kiosks, utility room PBR + AO, grounded bounds & 5 presets', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    assert.match(String(built.group.userData.stage), /^JP-STAGE(?:[6-9]|[1-9]\d+)-/);
    assert.equal(built.group.userData.stage6StructuresUpgraded, true);

    for (const m of [
      built.parkMaterials.galvanizedSteel,
      built.parkMaterials.kioskStripedCanopy,
      built.parkMaterials.utilityPlaster,
    ]) {
      assert.ok(m.map, 'Missing albedo map');
      assert.ok(m.normalMap, 'Missing normalMap');
      assert.ok(m.roughnessMap, 'Missing roughnessMap');
      assert.ok(m.aoMap, 'Missing aoMap');
      assert.equal(m.aoMap.channel, 0, 'aoMap must sample UV0');
    }

    const requiredNames = [
      'jehangir_high_mast_plinths',
      'jehangir_high_mast_shafts',
      'jehangir_high_mast_ladders',
      'jehangir_high_mast_crown_rings',
      'jehangir_high_mast_fixtures',
      'jehangir_high_mast_lenses',
      'jehangir_kiosk_pads',
      'jehangir_kiosk_bases',
      'jehangir_kiosk_frames',
      'jehangir_kiosk_striped_awnings',
      'jehangir_kiosk_counter_props',
      'jehangir_utility_plinth',
      'jehangir_utility_walls',
      'jehangir_utility_trim_parapet',
      'jehangir_utility_doors_and_louvers',
      'jehangir_utility_hardware_and_tank',
      'jehangir_utility_bulkhead_light',
    ];
    const box = new THREE.Box3();
    for (const name of requiredNames) {
      const obj = built.group.getObjectByName(name) as THREE.Mesh | THREE.InstancedMesh | undefined;
      assert.ok(obj, `Missing Stage 6 structure mesh ${name}`);
      assert.equal(countDegenerateTris(obj.geometry), 0, `Degenerate tris found in ${name}`);
      box.setFromObject(obj);
      assert.ok(box.min.y >= -0.05, `${name} world min.y=${box.min.y.toFixed(4)} violates >= -0.05`);
      assert.ok(box.max.y <= 35, `${name} world max.y=${box.max.y.toFixed(2)} exceeds 35 m`);
    }

    const presets = built.group.userData.stage6StructuresCameraPresets as JahangirParkCameraPreset[];
    assert.equal(presets.length, 5, 'Must expose all 5 Stage 6 structure presets');
    for (const p of presets) {
      for (const v of [...p.position, ...p.target, p.fov]) {
        assert.ok(Number.isFinite(v), `Non-finite camera coordinate in preset ${p.id}`);
      }
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});
