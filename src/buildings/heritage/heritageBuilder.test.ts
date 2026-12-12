import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { MapCacheService } from '../../../server/mapCacheService';
import { SADDAR_MAP_CONFIG } from '../../config/mapConfig';
import { buildEmpressMarketMonument } from './EmpressMarketBuilder';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  computeOrientedFrameFromFootprint,
  createExtrudedFootprintGeometry,
  createPointedArchArcadeWallGeometry,
} from './polygonGeometry';
import { buildSaddarHeroLandmarks } from './SaddarLandmarksBuilder';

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
    urbanStoneApron: mk(0xbcb2a2),
    fountainWater: mk(0x2b5560),
    setNightFactor: () => {},
    setAnisotropy: () => {},
    dispose: () => {},
  } as unknown as HeritageMaterials;
}

function assertNoNaNVertices(root: THREE.Object3D): number {
  let meshCount = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshCount += 1;
      const mesh = obj as THREE.Mesh;
      const pos = mesh.geometry.getAttribute('position');
      assert.ok(pos && pos.count > 0, `Mesh ${mesh.name} has valid positions`);
      for (let i = 0; i < pos.count; i++) {
        assert.ok(
          Number.isFinite(pos.getX(i)) &&
            Number.isFinite(pos.getY(i)) &&
            Number.isFinite(pos.getZ(i)),
          `Mesh ${mesh.name} vertex ${i} is finite`,
        );
      }
    }
  });
  return meshCount;
}

test('createExtrudedFootprintGeometry maps (x, 0..h, z) faithfully without mirror flip and preserves holes', () => {
  const outer = [
    { x: -10, z: -20 },
    { x: 10, z: -20 },
    { x: 10, z: 20 },
    { x: -10, z: 20 },
  ];
  const inner = [
    { x: -4, z: -6 },
    { x: 4, z: -6 },
    { x: 4, z: 6 },
    { x: -4, z: 6 },
  ];

  const geo = createExtrudedFootprintGeometry(outer, 12, {
    innerRings: [inner],
    baseY: 1,
  });
  assert.ok(geo, 'Extruded geometry should build');
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  assert.ok(Math.abs(bb.min.x - -10) < 0.05);
  assert.ok(Math.abs(bb.max.x - 10) < 0.05);
  assert.ok(Math.abs(bb.min.z - -20) < 0.05);
  assert.ok(Math.abs(bb.max.z - 20) < 0.05);
  assert.ok(Math.abs(bb.min.y - 1) < 0.05);
  assert.ok(Math.abs(bb.max.y - 13) < 0.05);

  const solidNoHole = createExtrudedFootprintGeometry(outer, 12, { baseY: 1 });
  assert.ok(solidNoHole);
  // Geometry with an inner hole produces more vertices/triangles around the courtyard perimeter walls
  assert.ok(
    geo.getAttribute('position').count > solidNoHole.getAttribute('position').count,
  );
  geo.dispose();
  solidNoHole.dispose();
});

test('createPointedArchArcadeWallGeometry builds clean multi-bay arcade wall', () => {
  const geo = createPointedArchArcadeWallGeometry(40, 9.4, 1.15, 7);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  assert.ok(Math.abs(bb.min.x - -20) < 0.05);
  assert.ok(Math.abs(bb.max.x - 20) < 0.05);
  assert.ok(Math.abs(bb.min.y - 0) < 0.05);
  assert.ok(Math.abs(bb.max.y - 9.4) < 0.05);
  geo.dispose();
});

test('Empress Market and Saddar hero landmarks build cleanly from cached OSM dataset', async () => {
  const ds = await new MapCacheService().getProcessedDataset(
    SADDAR_MAP_CONFIG.districtId,
  );
  assert.ok(ds, 'Cached Saddar processed dataset is available');

  const materials = createHeadlessStubMaterials();
  const empress = ds.buildings.find((b) => b.osmId === 'relation/9463320');
  const grounds = ds.landUse.find((lu) => lu.osmId === 'way/681523985');
  assert.ok(empress, 'Empress Market footprint relation/9463320 exists');

  const frame = computeOrientedFrameFromFootprint(empress.footprintLocal, {
    x: 0,
    z: 0,
  });
  assert.ok(frame.widthU > 60 && frame.depthV > 50);

  const builtEmpress = buildEmpressMarketMonument(empress, grounds, materials, false);
  assert.equal(builtEmpress.clockHands.length, 4, 'Four clock tower dials animated');
  builtEmpress.group.updateMatrixWorld(true);
  const empressBox = new THREE.Box3().setFromObject(builtEmpress.group);
  assert.ok(
    empressBox.max.y >= 42.5,
    `Expected Empress Market spire >= 42.5m, got ${empressBox.max.y.toFixed(2)}m`,
  );
  const clockTower = builtEmpress.group.getObjectByName(
    'empress_market_43m_clock_tower',
  );
  assert.ok(clockTower, 'Clock tower object exists');
  const towerWorldPos = new THREE.Vector3();
  clockTower.getWorldPosition(towerWorldPos);
  const distTowerToDatum = Math.hypot(towerWorldPos.x, towerWorldPos.z);
  const distCenterToDatum = Math.hypot(frame.centerX, frame.centerZ);
  assert.ok(
    distTowerToDatum < distCenterToDatum,
    `Clock tower (${towerWorldPos.x.toFixed(1)}, ${towerWorldPos.z.toFixed(1)}) must face Datum (0,0) closer than center (${frame.centerX.toFixed(1)}, ${frame.centerZ.toFixed(1)})`,
  );
  assert.ok(
    builtEmpress.group.getObjectByName('empress_wing_shahrah_front_west') &&
      builtEmpress.group.getObjectByName('empress_wing_shahrah_front_east'),
    'Front wing must be split into West and East wings so Clock Tower Porte-Cochère stays open',
  );
  // Confirm no wing pilaster sits inside the Porte-Cochère archway opening around local X = 0
  const localFrameObj = builtEmpress.group.getObjectByName('empress_market_oriented_frame');
  assert.ok(localFrameObj, 'Oriented frame group exists');
  const blockingAtCenter = localFrameObj.children.filter(
    (c) =>
      c.name.startsWith('empress_wing_shahrah_front_') &&
      Math.abs(c.position.x) < 5.4,
  );
  assert.equal(blockingAtCenter.length, 0, 'No wing segment may overlap Clock Tower center bay');
  assert.ok(assertNoNaNVertices(builtEmpress.group) > 40);

  const builtLandmarks = buildSaddarHeroLandmarks(ds, materials, false);
  assert.ok(
    builtLandmarks.handledLandUseOsmIds.has('way/313212947') &&
      builtLandmarks.handledLandUseOsmIds.has('way/681523987') &&
      builtLandmarks.handledLandUseOsmIds.has('way/909203137'),
    'Jahangir Park and both Cathedral/Church compounds built',
  );
  const neemCanopies = builtLandmarks.group.getObjectByName('jehangir_tree_canopies') as THREE.InstancedMesh | undefined;
  const neemTrunks = builtLandmarks.group.getObjectByName('jehangir_tree_trunks') as THREE.InstancedMesh | undefined;
  assert.ok(neemCanopies && neemCanopies.count > 12, 'Jahangir Park multi-crown Neem trees instanced');
  assert.ok(neemTrunks && neemTrunks.material === materials.neemTreeBark, 'Jahangir Park trunks use Neem bark PBR material, not louver blinds');
  assert.ok(builtLandmarks.group.getObjectByName('jehangir_bench_0'), 'Jahangir Park carved benches built');
  assert.ok(builtLandmarks.group.getObjectByName('jehangir_restored_fountain_0'), 'Jahangir Park restored axial fountains built');
  assert.ok(builtLandmarks.group.getObjectByName('hero_jahangir_reading_pavilion'), 'Jahangir Park heritage Reading Pavilion built');
  assert.ok(builtLandmarks.group.getObjectByName('sindh_high_court_portico'), 'Sindh High Court portico built');
  assert.ok(
    builtLandmarks.group.getObjectByName('st_patricks_cathedral_turret_L') &&
      builtLandmarks.group.getObjectByName('st_patricks_cathedral_entry_porch') &&
      builtLandmarks.group.getObjectByName('saint_andrews_gable_bellcote') &&
      builtLandmarks.group.getObjectByName('hero_christ_the_king_monument'),
    'St. Patricks Cathedral, Monument to Christ the King, and St. Andrews Scottish Kirk have distinct bespoke architecture',
  );
  // Verify Monument to Christ the King reaches ~16.5m (54 ft)
  const ctkGroup = builtLandmarks.group.getObjectByName('hero_christ_the_king_monument');
  assert.ok(ctkGroup);
  ctkGroup.updateMatrixWorld(true);
  const ctkBox = new THREE.Box3().setFromObject(ctkGroup);
  assert.ok(ctkBox.max.y >= 16.0, `Expected Monument to Christ the King >= 16m, got ${ctkBox.max.y.toFixed(2)}m`);
  // Verify Gadhially Building rooftop mumty (if placed) stays strictly inside its concave polygon footprint
  const gadhially = ds.buildings.find((b) => b.osmId === 'way/724176557');
  const gadhiallyMumty = builtLandmarks.group.getObjectByName('gadhially_building_rooftop_mumty');
  if (gadhially && gadhiallyMumty) {
    const pos = gadhiallyMumty.position;
    let inside = false;
    const ring = gadhially.footprintLocal;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i].x;
      const zi = ring[i].z;
      const xj = ring[j].x;
      const zj = ring[j].z;
      if ((zi > pos.z) !== (zj > pos.z) && pos.x < ((xj - xi) * (pos.z - zi)) / (zj - zi || 1e-9) + xi) {
        inside = !inside;
      }
    }
    assert.ok(inside, `Gadhially rooftop mumty (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) must remain strictly inside concave footprint`);
  }
  for (const requiredId of [
    'way/737451254', // Jahangir Park Reading Pavilion
    'way/354298947', // Rainbow Centre
    'way/724176557', // Gadhially Building
    'relation/12343444', // Empress View
    'way/757521078', // Noor Bhoy & Sons
    'way/693168855', // Parsi Fire Temple
    'relation/10452456', // KDA Building
    'way/681523986', // St. Patrick's Cathedral
    'way/681523988', // Monument to Christ the King
    'way/782313857', // Saint Andrew's Church
    'way/58734564', // Sindh High Court
    'way/105972903', // Sindh Assembly
    'way/526498276', // State Life Building
  ]) {
    assert.ok(
      builtLandmarks.handledBuildingOsmIds.has(requiredId),
      `Hero landmark ${requiredId} built`,
    );
  }
  assert.ok(assertNoNaNVertices(builtLandmarks.group) > 80);

  for (const g of builtEmpress.geometries) g.dispose();
  for (const g of builtLandmarks.geometries) g.dispose();
});
