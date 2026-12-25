import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  buildJahangirParkSite,
  type PlacedLandscapeAssetPoint,
} from './JahangirParkBuilder';
import { buildJahangirAviary } from './JahangirAviaryBuilder';
import {
  distPointToPolylineXZ,
  distPointToRingXZ,
  JAHANGIR_PARK_OSM_ID,
  pointInPolygonXZ,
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

test('JP-05 (1) Geographic preservation, unobstructed pavers, flanking kerbs & plaza vertical datum', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    assert.equal(built.group.userData.jp05LandscapeUpgraded, true);
    assert.equal(built.sitePlan.parkRing.length, 15);
    assert.ok(Math.abs(built.stats.parkAreaSqMeters - 24617.7) < 25);
    assert.ok(Math.abs(built.stats.amphitheatreAreaSqMeters - 1315.82) < 5);

    const turf = built.group.getObjectByName('jehangir_park_turf') as THREE.Mesh;
    const plaza = built.group.getObjectByName('jehangir_central_plaza') as THREE.Mesh;
    const plazaKerb = built.group.getObjectByName('jehangir_central_plaza_kerb') as THREE.Mesh;
    const pathKerbs = built.group.getObjectByName('jehangir_paths_concrete_kerbs') as THREE.Mesh;
    const soilEdge = built.group.getObjectByName('jehangir_perimeter_soil_edging') as THREE.Mesh;
    const mainPath = built.group.getObjectByName('jp_path_central_ring') as THREE.Mesh;

    assert.ok(turf && plaza && plazaKerb && pathKerbs && soilEdge && mainPath);
    assert.equal(built.group.getObjectByName('jp_path_central_ring_border'), undefined);
    assert.equal(built.group.getObjectByName('jp_path_perimeter_loop_border'), undefined);

    const turfTop = new THREE.Box3().setFromObject(turf).max.y;
    const plazaTop = new THREE.Box3().setFromObject(plaza).max.y;
    const pathTop = new THREE.Box3().setFromObject(mainPath).max.y;
    const kerbTop = new THREE.Box3().setFromObject(pathKerbs).max.y;
    const plazaKerbTop = new THREE.Box3().setFromObject(plazaKerb).max.y;

    assert.ok(Math.abs(plazaTop - 0.24) < 0.004, `Plaza top must align with Mackenzie groundY=0.24, got ${plazaTop}`);
    assert.ok(pathTop - turfTop >= 0.035, `Path pavers must clear turf cleanly, diff=${pathTop - turfTop}`);
    assert.ok(kerbTop - pathTop >= 0.015, `Flanking kerbs must stand proud of pavers, diff=${kerbTop - pathTop}`);
    assert.ok(plazaKerbTop - plazaTop >= 0.015, `Plaza kerb ring must stand proud of plaza, diff=${plazaKerbTop - plazaTop}`);

    assert.ok(built.parkMaterials.blockPaver.map && built.parkMaterials.blockPaver.normalMap);
    assert.ok(built.parkMaterials.concreteKerb.map && built.parkMaterials.concreteKerb.normalMap);
    assert.ok(built.parkMaterials.limewashBark.map && built.parkMaterials.palmBark.map);
    assert.ok(built.parkMaterials.palmFrond.alphaTest >= 0.3 && built.parkMaterials.palmFrond.depthWrite);
    assert.ok(built.parkMaterials.grassTuft.alphaTest >= 0.3 && built.parkMaterials.grassTuft.depthWrite);
    assert.ok(built.parkMaterials.ixoraFlowerBed.map && built.parkMaterials.hedgeFoliage.map);

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});

test('JP-05 (2) Rich vegetation, limewashed trunks, palms, hedges, Ixora beds, grass tufts & prop footings with zero collisions', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    assert.ok(built.stats.treeCount >= 24, `Expected >=24 Neem trees, got ${built.stats.treeCount}`);
    assert.ok(built.stats.limewashTreeCount >= 16, `Expected >=16 limewashed trunks, got ${built.stats.limewashTreeCount}`);
    assert.ok(built.stats.palmCount >= 10, `Expected >=10 coastal palms, got ${built.stats.palmCount}`);
    assert.ok(built.stats.hedgeCount >= 15, `Expected >=15 hedges, got ${built.stats.hedgeCount}`);
    assert.ok(built.stats.ixoraBedCount >= 10, `Expected >=10 Ixora beds, got ${built.stats.ixoraBedCount}`);
    assert.ok(built.stats.grassTuftCount >= 40, `Expected >=40 grass tufts, got ${built.stats.grassTuftCount}`);
    assert.equal(built.stats.lampFootingCount, built.stats.lampCount);
    assert.equal(built.stats.benchPadCount, built.stats.benchCount);

    assert.ok(built.group.getObjectByName('jehangir_tree_limewash_collars') instanceof THREE.InstancedMesh);
    assert.ok(built.group.getObjectByName('jehangir_palm_trunks') instanceof THREE.InstancedMesh);
    assert.ok(built.group.getObjectByName('jehangir_palm_crowns') instanceof THREE.InstancedMesh);
    assert.ok(built.group.getObjectByName('jehangir_tree_mulch_rings') instanceof THREE.InstancedMesh);
    assert.ok(built.group.getObjectByName('jehangir_hedges') instanceof THREE.InstancedMesh);
    assert.ok(built.group.getObjectByName('jehangir_ixora_beds') instanceof THREE.InstancedMesh);
    assert.ok(built.group.getObjectByName('jehangir_grass_tufts') instanceof THREE.InstancedMesh);
    assert.ok(built.group.getObjectByName('jehangir_lamp_footings') instanceof THREE.InstancedMesh);
    assert.ok(built.group.getObjectByName('jehangir_bench_pads') instanceof THREE.InstancedMesh);

    const landscape = built.group.userData.landscapeAssets as PlacedLandscapeAssetPoint[];
    for (const a of landscape) {
      const pt = { x: a.x, z: a.z };
      assert.ok(pointInPolygonXZ(pt, built.sitePlan.wallRing), `${a.name} must stay inside park wall`);
      assert.equal(pointInPolygonXZ(pt, built.sitePlan.unnamedBuildingRing), false, `${a.name} entered aviary way/737451254`);
      assert.equal(pointInPolygonXZ(pt, built.sitePlan.amphitheatreRing), false, `${a.name} entered amphitheatre way/737451255`);
      assert.equal(pointInPolygonXZ(pt, built.sitePlan.adjacentNotchBuildingRing), false, `${a.name} entered notch way/734623786`);
      if (a.kind === 'palm' || a.kind === 'hedge' || a.kind === 'ixora') {
        for (const p of built.sitePlan.paths) {
          assert.ok(
            distPointToPolylineXZ(pt, p.points) >= p.width * 0.5 + 0.65,
            `${a.name} obstructs path ${p.id}`,
          );
        }
      }
      if (a.kind === 'palm') {
        assert.ok(distPointToRingXZ(pt, built.sitePlan.unnamedBuildingRing) >= 4.0, `${a.name} too close to aviary`);
        assert.ok(distPointToRingXZ(pt, built.sitePlan.amphitheatreRing) >= 4.0, `${a.name} too close to amphitheatre`);
      }
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});

test('JP-05 (3) Deterministic placement across sequential builds', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const a = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 64 });
    const b = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 64 });
    assert.deepEqual(a.stats, b.stats);
    assert.deepEqual(a.group.userData.landscapeAssets, b.group.userData.landscapeAssets);
    assert.deepEqual(a.group.userData.placedAssets, b.group.userData.placedAssets);
    a.geometries.forEach((g) => g.dispose());
    b.geometries.forEach((g) => g.dispose());
    a.parkMaterials.dispose();
    b.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});

test('JP-05 (4) Draw calls stay strictly below JP-02 baseline (<= 276 park, <= 294 combined) and 8 camera presets are finite', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const b737 = ds.buildings.find((b) => b.osmId === 'way/737451254')!;
  const materials = createHeadlessStubMaterials();
  const aviary = buildJahangirAviary(b737, { textureSize: 64 });
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 64 });
    let dc = 0;
    let tris = 0;
    built.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        dc += 1;
        const g = o.geometry;
        tris += (g.index ? g.index.count / 3 : g.attributes.position.count / 3) * o.count;
      } else if (o instanceof THREE.Mesh) {
        dc += 1;
        const g = o.geometry;
        tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      }
    });
    assert.equal(dc, built.stats.drawCallCount);
    assert.ok(dc <= 276, `JP-05 park draw calls must NOT regress above 276, got ${dc}`);
    assert.ok(dc + aviary.drawCallCount <= 294, `Combined draw calls must NOT regress above 294, got ${dc + aviary.drawCallCount}`);
    assert.ok(tris > 100000, `Expected richer geometry triangle count, got ${tris}`);

    const presets = built.group.userData.jp05CameraPresets as JahangirParkCameraPreset[];
    assert.equal(presets.length, 8, 'Must expose all 8 JP-05 inspection camera presets');
    const expectedIds = new Set([
      'jp05_elevated_overview',
      'jp05_entrance_walkthrough',
      'jp05_player_height_lawns',
      'jp05_trees_vegetation_closeup',
      'jp05_path_paving_closeup',
      'jp05_amphitheatre_landscape',
      'jp05_aviary_landscape',
      'jp05_mackenzie_landscape',
    ]);
    for (const p of presets) {
      assert.ok(expectedIds.has(p.id), `Unexpected preset id: ${p.id}`);
      for (const v of [...p.position, ...p.target, p.fov]) {
        assert.ok(Number.isFinite(v), `Non-finite camera preset coordinate in ${p.id}`);
      }
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    aviary.geometries.forEach((g) => g.dispose());
    aviary.materials.dispose();
    materials.dispose();
  }
});
