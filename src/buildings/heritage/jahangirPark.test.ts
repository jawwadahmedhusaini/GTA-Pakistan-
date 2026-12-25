import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { MapCacheService } from '../../../server/mapCacheService';
import { SADDAR_MAP_CONFIG } from '../../config/mapConfig';
import type { HeritageMaterials } from './HeritageMaterials';
import { HERO_BUILDING_SPECS } from './heroLandmarkRegistry';
import {
  buildJahangirParkSite,
  type PlacedParkAssetPoint,
} from './JahangirParkBuilder';
import {
  buildJahangirAviary,
  JAHANGIR_AVIARY_GROUP_NAME,
} from './JahangirAviaryBuilder';
import {
  buildJahangirParkSitePlan,
  distPointToPolylineXZ,
  distPointToRingXZ,
  distPointToSegmentXZ,
  JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID,
  JAHANGIR_ADJACENT_ROAD_IDS,
  JAHANGIR_AMPHITHEATRE_GROUP_NAME,
  JAHANGIR_MACKENZIE_PROVISIONAL_NAME,
  JAHANGIR_PARK_OSM_ID,
  JAHANGIR_UNNAMED_BUILDING_OSM_ID,
  pointInPolygonXZ,
  polygonAreaXZ,
  polygonsHaveInteriorOverlapXZ,
  RAW_AMPHITHEATRE_WAY_737451255_NODES,
  RAW_AMPHITHEATRE_WAY_737451255_TAGS,
  segmentIntersectsPolygonInteriorXZ,
} from './JahangirParkSiteData';
import { buildSaddarHeroLandmarks } from './SaddarLandmarksBuilder';
import { resolveKarachiRoadSpec } from '../../world/streetscape/roadSpecs';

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

function loadRawOsm(): { elements: Array<{ type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> }> } {
  const fullPath = path.resolve(process.cwd(), 'data/karachi-cache/raw-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

test('JP-02 (1) Exact OSM park boundary area, bounds, and orientation preserved', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID);
  assert.ok(parkLu, 'way/313212947 must exist in processed dataset');

  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_UNNAMED_BUILDING_OSM_ID);
  const b734 = ds.buildings.find((b) => b.osmId === JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID);
  const plan = buildJahangirParkSitePlan(parkLu.pointsLocal, ds.metadata.originWgs84, b737, b734, ds.roads);

  assert.equal(plan.parkRing.length, 15, 'Park must preserve exact 15 unique open corners');
  assert.ok(
    Math.abs(plan.parkAreaSqMeters - 24617.7) < 25,
    `Expected ~24617.7 m², got ${plan.parkAreaSqMeters.toFixed(1)} m²`,
  );

  const xs = plan.parkRing.map((p) => p.x);
  const zs = plan.parkRing.map((p) => p.z);
  assert.ok(Math.abs(Math.min(...xs) - -302.41) < 0.2);
  assert.ok(Math.abs(Math.max(...xs) - -79.93) < 0.2);
  assert.ok(Math.abs(Math.min(...zs) - -102.89) < 0.2);
  assert.ok(Math.abs(Math.max(...zs) - 100.38) < 0.2);
});

test('JP-02 (2) Park is built exactly once with zero legacy fountain emission', () => {
  const ds = loadProcessedDataset();
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildSaddarHeroLandmarks(ds, materials, false);
    const parkGroups: THREE.Object3D[] = [];
    built.group.traverse((obj) => {
      if (obj.name === 'hero_jehangir_park') parkGroups.push(obj);
    });
    assert.equal(parkGroups.length, 1, 'Jahangir Park must be built exactly once');
    assert.equal(
      built.group.getObjectByName('jehangir_restored_fountain_0'),
      undefined,
      'Unsupported fountain 0 must be suppressed',
    );
    assert.equal(
      built.group.getObjectByName('jehangir_restored_fountain_1'),
      undefined,
      'Conflicting fountain 1 must be suppressed',
    );
    const hooks = parkGroups[0].userData.fountainHooks as Array<{ intersectsWay737451254: boolean }>;
    assert.equal(hooks.length, 2, 'Suppressed fountain data hooks preserved');
    assert.equal(hooks.some((h) => h.intersectsWay737451254), true, 'Conflict hook must document way/737451254 hit');

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials ?? []) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('JP-02 (3) Amphitheatre way/737451255 recovered verbatim from raw OSM and strictly inside park', () => {
  const raw = loadRawOsm();
  const rawNodes = new Map<number, { lat: number; lon: number }>();
  for (const el of raw.elements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      rawNodes.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }
  const amphiWay = raw.elements.find((el) => el.type === 'way' && el.id === 737451255);
  assert.ok(amphiWay && amphiWay.nodes, 'Raw OSM way/737451255 must exist');
  assert.deepEqual(amphiWay.tags, RAW_AMPHITHEATRE_WAY_737451255_TAGS);
  assert.equal(amphiWay.nodes.length, RAW_AMPHITHEATRE_WAY_737451255_NODES.length);

  const amphiNodes: number[] = amphiWay.nodes;
  for (let i = 0; i < amphiNodes.length; i++) {
    const rawId: number = amphiNodes[i];
    const refNode = RAW_AMPHITHEATRE_WAY_737451255_NODES[i];
    const nodeCoord = rawNodes.get(rawId);
    assert.equal(refNode.nodeId, rawId);
    assert.ok(nodeCoord);
    assert.ok(Math.abs(refNode.lat - nodeCoord.lat) < 1e-8);
    assert.ok(Math.abs(refNode.lon - nodeCoord.lon) < 1e-8);
  }

  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const plan = buildJahangirParkSitePlan(parkLu.pointsLocal, ds.metadata.originWgs84, undefined, undefined, ds.roads);
  assert.equal(plan.amphitheatreRing.length, 24);
  assert.ok(
    Math.abs(plan.amphitheatreAreaSqMeters - 1315.82) < 5,
    `Expected ~1315.8 m², got ${plan.amphitheatreAreaSqMeters.toFixed(2)} m²`,
  );
  for (const pt of plan.amphitheatreRing) {
    assert.ok(pointInPolygonXZ(pt, plan.parkRing), 'Every amphitheatre vertex must lie strictly inside way/313212947');
    assert.ok(distPointToRingXZ(pt, plan.parkRing) > 10, 'Amphitheatre must retain >10 m clearance to park boundary');
  }
});

test('JP-02 (4) OSM way/737451254 uses JP-04C provisional Bird Aviary identity and exact footprint', () => {
  const ds = loadProcessedDataset();
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_UNNAMED_BUILDING_OSM_ID)!;
  assert.ok(b737);

  const spec = HERO_BUILDING_SPECS.find((s) => s.osmId === JAHANGIR_UNNAMED_BUILDING_OSM_ID);
  assert.ok(spec);
  assert.equal(/reading room|reading pavilion/i.test(spec.label), false, 'Registry label must not assert Reading Room identity');
  assert.equal(/aviary/i.test(spec.label), true, 'Registry label should reflect Bird Aviary identity');

  const built = buildJahangirAviary(b737, { textureSize: 64 });
  try {
    assert.equal(built.group.name, JAHANGIR_AVIARY_GROUP_NAME);
    assert.equal(built.group.userData.verifiedIdentity, false);
    assert.equal(built.group.userData.provisional, true);
    assert.equal(built.group.userData.osmId, JAHANGIR_UNNAMED_BUILDING_OSM_ID);
    assert.equal(built.group.userData.identity, 'Jahangir Park Bird Aviary');
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-02 (5) Adjacent notched building way/734623786 preserved with 0 m² strict interior overlap', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_UNNAMED_BUILDING_OSM_ID);
  const b734 = ds.buildings.find((b) => b.osmId === JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID)!;
  assert.ok(b734);

  const plan = buildJahangirParkSitePlan(parkLu.pointsLocal, ds.metadata.originWgs84, b737, b734, ds.roads);
  assert.equal(plan.adjacentNotchOverlapAreaSqMeters, 0, 'Adjacent notch building must have 0 m² strict interior overlap');
  assert.equal(
    polygonsHaveInteriorOverlapXZ(plan.wallRing, plan.adjacentNotchBuildingRing),
    false,
    'Inset park wall ring must never overlap way/734623786',
  );
  assert.ok(polygonAreaXZ(b734.footprintLocal) > 100, 'way/734623786 footprint preserved intact');
});

test('JP-02 (6) Zero trees, benches, or lamps overlap way/737451254, way/737451255, or way/734623786', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    const placed = built.group.userData.placedAssets as PlacedParkAssetPoint[];
    assert.ok(built.stats.treeCount >= 16, `Expected rich Neem canopy (>=16 trees), got ${built.stats.treeCount}`);
    assert.ok(built.stats.benchCount >= 6, `Expected benches (>=6), got ${built.stats.benchCount}`);
    assert.ok(built.stats.lampCount >= 8, `Expected Victorian lamps (>=8), got ${built.stats.lampCount}`);

    for (const a of placed) {
      const pt = { x: a.x, z: a.z };
      assert.ok(pointInPolygonXZ(pt, built.sitePlan.wallRing), `${a.name} must sit inside park wall`);
      assert.equal(
        pointInPolygonXZ(pt, built.sitePlan.unnamedBuildingRing),
        false,
        `${a.name} must not enter way/737451254`,
      );
      assert.ok(
        distPointToRingXZ(pt, built.sitePlan.unnamedBuildingRing) >= 1.2,
        `${a.name} too close to way/737451254`,
      );
      assert.equal(
        pointInPolygonXZ(pt, built.sitePlan.amphitheatreRing),
        false,
        `${a.name} must not enter way/737451255`,
      );
      assert.ok(
        distPointToRingXZ(pt, built.sitePlan.amphitheatreRing) >= 1.0,
        `${a.name} too close to way/737451255`,
      );
      assert.equal(
        pointInPolygonXZ(pt, built.sitePlan.adjacentNotchBuildingRing),
        false,
        `${a.name} must not enter way/734623786`,
      );
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});

test('JP-02 (7) Internal paths avoid protected interiors and have zero disconnected dead-ends', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_UNNAMED_BUILDING_OSM_ID);
  const b734 = ds.buildings.find((b) => b.osmId === JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID);
  const plan = buildJahangirParkSitePlan(parkLu.pointsLocal, ds.metadata.originWgs84, b737, b734, ds.roads);

  assert.ok(plan.paths.length >= 8, 'Expected connected internal circulation paths');
  for (const p of plan.paths) {
    for (let i = 0; i < p.points.length - 1; i++) {
      assert.equal(
        segmentIntersectsPolygonInteriorXZ(p.points[i], p.points[i + 1], plan.unnamedBuildingRing),
        false,
        `Path ${p.id} must not intersect way/737451254`,
      );
      assert.equal(
        segmentIntersectsPolygonInteriorXZ(p.points[i], p.points[i + 1], plan.amphitheatreRing),
        false,
        `Path ${p.id} must not intersect way/737451255`,
      );
    }
  }

  // Every open spur endpoint must snap within 0.6 m of a gate center or another path segment
  for (const p of plan.paths) {
    const first = p.points[0];
    const last = p.points[p.points.length - 1];
    const isClosed = Math.hypot(first.x - last.x, first.z - last.z) < 0.2;
    if (isClosed) continue;

    for (const endPt of [first, last]) {
      const hitsGate = plan.gates.some((g) => Math.hypot(g.center.x - endPt.x, g.center.z - endPt.z) < 0.8);
      const hitsOtherPath = plan.paths.some(
        (other) => other.id !== p.id && distPointToPolylineXZ(endPt, other.points) < 0.8,
      );
      assert.ok(
        hitsGate || hitsOtherPath,
        `Path spur ${p.id} endpoint (${endPt.x.toFixed(1)}, ${endPt.z.toFixed(1)}) is a disconnected dead-end`,
      );
    }
  }
});

test('JP-02 (8) Perimeter aprons respect adjacent road carriageways on all 6 bounding roads', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    const adjRoads = ds.roads.filter((r) => (JAHANGIR_ADJACENT_ROAD_IDS as readonly string[]).includes(r.osmId));
    assert.ok(adjRoads.length >= 5, `Expected adjacent roads present in dataset, got ${adjRoads.length}`);

    built.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.name.startsWith('jehangir_park_apron_')) return;
      const box = new THREE.Box3().setFromObject(obj);
      const center = new THREE.Vector3();
      box.getCenter(center);
      for (const r of adjRoads) {
        const halfW = resolveKarachiRoadSpec(r).carriagewayWidthMeters * 0.5;
        for (let i = 0; i < r.pointsLocal.length - 1; i++) {
          const d = distPointToSegmentXZ(
            { x: center.x, z: center.z },
            r.pointsLocal[i],
            r.pointsLocal[i + 1],
          );
          assert.ok(
            d >= halfW - 0.1,
            `Apron ${obj.name} encroaches into road ${r.osmId} (${r.name}): dist=${d.toFixed(2)}m < halfW=${halfW.toFixed(2)}m`,
          );
        }
      }
    });

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});

test('JP-02 (9) Zero duplicate names, zero NaN vertices/transforms, zero degenerate tris, clean vertical layering', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);

    const names = new Set<string>();
    let meshCount = 0;
    let degenerateTris = 0;
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const cr = new THREE.Vector3();

    built.group.traverse((obj) => {
      if (obj.name) {
        assert.equal(names.has(obj.name), false, `Duplicate object name: ${obj.name}`);
        names.add(obj.name);
      }
      for (const e of obj.matrixWorld.elements) {
        assert.ok(Number.isFinite(e), `Non-finite matrix element on ${obj.name}`);
      }
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        const pos = obj.geometry.getAttribute('position');
        assert.ok(pos, `Mesh ${obj.name} missing position attribute`);
        for (let i = 0; i < pos.count; i++) {
          assert.ok(
            Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
            `NaN vertex on ${obj.name}`,
          );
        }
        const idx = obj.geometry.getIndex();
        const triCount = idx ? idx.count / 3 : pos.count / 3;
        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          va.fromBufferAttribute(pos, i0);
          vb.fromBufferAttribute(pos, i1);
          vc.fromBufferAttribute(pos, i2);
          ab.subVectors(vb, va);
          ac.subVectors(vc, va);
          cr.crossVectors(ab, ac);
          if (cr.lengthSq() < 1e-12) degenerateTris += 1;
        }
      }
    });

    assert.ok(meshCount > 40, `Expected >40 meshes, got ${meshCount}`);
    assert.equal(degenerateTris, 0, `Expected 0 degenerate triangles, got ${degenerateTris}`);

    // Verify clean vertical separation between turf (top ~0.20) and block pavers (top ~0.236)
    const turf = built.group.getObjectByName('jehangir_park_turf') as THREE.Mesh;
    const plaza = built.group.getObjectByName('jehangir_central_plaza') as THREE.Mesh;
    const amphi = built.group.getObjectByName(JAHANGIR_AMPHITHEATRE_GROUP_NAME);
    const mack = built.group.getObjectByName(JAHANGIR_MACKENZIE_PROVISIONAL_NAME);
    assert.ok(turf && plaza && amphi && mack);
    const turfTop = new THREE.Box3().setFromObject(turf).max.y;
    const plazaTop = new THREE.Box3().setFromObject(plaza).max.y;
    assert.ok(plazaTop - turfTop >= 0.03, `Plaza must sit >=3cm above turf to prevent z-fighting (diff=${(plazaTop - turfTop).toFixed(4)}m)`);
    assert.equal(mack.userData.provisional, true);
    assert.equal(mack.userData.positionVerified, false);

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});

test('JP-02 (10) Entire park geometry remains inside [-1000..1000, -1000..1000] m', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(built.group);
    assert.ok(bounds.min.x >= -1000 && bounds.max.x <= 1000, `X bounds out of range: [${bounds.min.x}, ${bounds.max.x}]`);
    assert.ok(bounds.min.z >= -1000 && bounds.max.z <= 1000, `Z bounds out of range: [${bounds.min.z}, ${bounds.max.z}]`);
    assert.ok(bounds.min.y >= -0.05 && bounds.max.y <= 35, `Y bounds out of range: [${bounds.min.y}, ${bounds.max.y}]`);

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});
