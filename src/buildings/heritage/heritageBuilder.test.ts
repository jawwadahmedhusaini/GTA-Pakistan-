import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { MapCacheService } from '../../../server/mapCacheService';
import { SADDAR_MAP_CONFIG } from '../../config/mapConfig';
import { buildEmpressMarketMonument } from './EmpressMarketBuilder';
import { sampleFountainArcPoint } from './CourtyardFountainWater';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  computeOrientedFrameFromFootprint,
  createExtrudedFootprintGeometry,
  createMachicolatedFriezeGeometry,
  createPointedArchArcadeWallGeometry,
  createTripartiteGothicWallGeometry,
  createTruncatedHippedRoofGeometry,
} from './polygonGeometry';
import { buildSaddarHeroLandmarks } from './SaddarLandmarksBuilder';
import { ST_PATRICKS_PARISH_BUILDING_IDS } from './StPatricksParishBuildingsBuilder';
import { LandmarkOriginSystem } from '../LandmarkOriginSystem';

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
    empressCarvedStone: mk(0xbc8d55),
    empressCementDado: mk(0x9e9c94),
    empressCorrugatedZinc: mk(0xa4988a),
    empressPavilionCrimson: mk(0x742a24),
    empressCourtyardShutter: mk(0xdedcd4),
    empressInteriorPlaster: mk(0xe8e6e0),
    empressRubbleMasonry: mk(0xa69172),
    empressVeinedMarble: mk(0xe2ded6),
    empressTrussSteel: mk(0x26292e),
    empressSkylightGlass: mk(0xeaf2f6),
    empressParkMastGreen: mk(0x1d4d2c),
    cathedralCrimsonRoof: mk(0xb8302e),
    cathedralExteriorGlass: mk(0x2a2834),
    cathedralInteriorGlass: mk(0x523a78),
    cathedralVaultBlue: mk(0x2674ce),
    cathedralVaultCream: mk(0xf4ecdd),
    cathedralCourtyardEarth: mk(0xc4a36f),
    cathedralMarblePodium: mk(0xf7f4ec),
    ctkInscriptionMarble: mk(0xefeae0),
    cathedralPortalSign: mk(0xc9b37c),
    cathedralAisleRunner: mk(0xeae4d6),
    cathedralHighAltarArt: mk(0xd8c6a2),
    cathedralVaultLightBlue: mk(0x5baee8),
    cathedralDarkTeak: mk(0x3f2618),
    cathedralGildedTrim: mk(0xdab048),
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

test('createTripartiteGothicWallGeometry, createTruncatedHippedRoofGeometry, and createMachicolatedFriezeGeometry build cleanly', () => {
  const tri = createTripartiteGothicWallGeometry(10.2, 9.25, 0.96);
  tri.computeBoundingBox();
  assert.ok(Math.abs(tri.boundingBox!.max.x - 5.1) < 0.05);
  assert.ok(Math.abs(tri.boundingBox!.max.y - 9.25) < 0.05);
  tri.dispose();

  const hip = createTruncatedHippedRoofGeometry(10.75, 3.65, 3.65);
  hip.computeBoundingBox();
  assert.ok(Math.abs(hip.boundingBox!.min.y - 0) < 0.05);
  assert.ok(Math.abs(hip.boundingBox!.max.y - 3.65) < 0.05);
  hip.dispose();

  const mach = createMachicolatedFriezeGeometry(9.6, 10, 1.68, 0.42);
  mach.computeBoundingBox();
  assert.ok(Math.abs(mach.boundingBox!.max.y - 1.68) < 0.05);
  mach.dispose();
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
  assert.equal(
    builtEmpress.group.getObjectByName('clock_tower_belfry_col_0'),
    undefined,
    'Fictional octagonal belfry colonnade must not exist on Clock Tower',
  );
  assert.equal(
    builtEmpress.group.getObjectByName('tower_pinnacle_spire'),
    undefined,
    'Fictional detached corner pinnacle spirelets must not exist on Clock Tower',
  );
  assert.ok(
    builtEmpress.group.getObjectByName('clock_tower_square_spire'),
    'Steep 4-sided pyramidal spire must exist on Clock Tower',
  );
  for (let i = 0; i < 4; i++) {
    assert.ok(
      builtEmpress.group.getObjectByName(`clock_tower_balcony_${i}`),
      `Triforium corbelled balcony ${i} exists`,
    );
    assert.ok(
      builtEmpress.group.getObjectByName(`clock_tower_dormer_${i}`),
      `Spire dormer ${i} exists`,
    );
  }
  for (const label of ['nw', 'ne', 'se', 'sw']) {
    assert.ok(
      builtEmpress.group.getObjectByName(`turret_crest_top_${label}_0`),
      `Corner pavilion ${label} has wrought-iron roof cresting`,
    );
    assert.ok(
      builtEmpress.group.getObjectByName(`turret_mach_${label}_0`),
      `Corner pavilion ${label} has 10-arch machicolation frieze`,
    );
    assert.ok(
      builtEmpress.group.getObjectByName(`turret_dormer_${label}_0`),
      `Corner pavilion ${label} has gabled dormer`,
    );
    assert.ok(
      builtEmpress.group.getObjectByName(`turret_crimson_shutter_${label}_0`),
      `Corner pavilion ${label} has crimson tripartite window infill`,
    );
  }
  for (const wingName of ['west_wing', 'east_wing', 'north_rear']) {
    assert.ok(
      builtEmpress.group.getObjectByName(`${wingName}_center_portal`),
      `Wing ${wingName} has central gabled entrance portal`,
    );
    assert.ok(
      builtEmpress.group.getObjectByName(`${wingName}_skylight_monitor`),
      `Wing ${wingName} has raised clerestory skylight monitor`,
    );
  }
  assert.equal(
    builtEmpress.group.getObjectByName('west_wing_merlon_out_0'),
    undefined,
    'Fictional wing merlon battlements must not exist',
  );
  assert.equal(
    builtEmpress.group.getObjectByName('west_wing_cler_rim_1_0'),
    undefined,
    'Fictional upper wing horizontal clerestory louver boxes must not exist',
  );
  assert.equal(
    builtEmpress.group.getObjectByName('west_wing_gallery_stalls'),
    undefined,
    'Opaque blocking gallery stall boxes must be replaced by walkable marble halls',
  );
  assert.equal(
    builtEmpress.group.getObjectByName('courtyard_urn_bush_0'),
    undefined,
    'Fictional courtyard urn bush spheres must be removed',
  );
  assert.ok(
    builtEmpress.group.getObjectByName('west_wing_marble_floor') &&
      builtEmpress.group.getObjectByName('west_wing_hall_col_0') &&
      builtEmpress.group.getObjectByName('west_wing_hall_plinth_0') &&
      builtEmpress.group.getObjectByName('west_wing_truss_0') &&
      builtEmpress.group.getObjectByName('west_wing_counter_0'),
    'Walkable vaulted interior hall features marble floor, colonnade plinths, sandstone columns, steel trusses, and marble counters',
  );
  assert.ok(
    builtEmpress.group.getObjectByName('empress_courtyard_fountain_mid_bowl') &&
      builtEmpress.group.getObjectByName('empress_courtyard_tree_canopy') &&
      builtEmpress.group.getObjectByName('clock_tower_courtyard_spiral_stair'),
    'Central courtyard features 3-tier circular stone fountain, courtyard shade tree, and tower spiral stair',
  );

  // EM-01: Verify repeated paired gallery columns, Attic bases, tapered entasis shafts, Corinthian capitals, and stepped imposts
  const westOuterWing = builtEmpress.group.getObjectByName('empress_wing_west_wing');
  assert.ok(westOuterWing, 'West wing group exists');
  const pierDado = westOuterWing.getObjectByName('west_wing_outer_L_pbase_0') as THREE.Mesh | undefined;
  const pierPedCap = westOuterWing.getObjectByName('west_wing_outer_L_pedcap_0') as THREE.Mesh | undefined;
  const pairedBases = westOuterWing.children.filter((c) => c.name.startsWith('west_wing_outer_L_colbase_0_')) as THREE.Mesh[];
  const pairedShafts = westOuterWing.children.filter((c) => c.name === 'west_wing_outer_L_col_0') as THREE.Mesh[];
  const pairedCorCaps = westOuterWing.children.filter((c) => c.name.startsWith('west_wing_outer_L_corcap_0_')) as THREE.Mesh[];
  const sharedImpost = westOuterWing.getObjectByName('west_wing_outer_L_cap_0') as THREE.Mesh | undefined;
  const spandrelPil = westOuterWing.getObjectByName('west_wing_outer_L_pil_0') as THREE.Mesh | undefined;

  assert.ok(pierDado && pierPedCap && sharedImpost && spandrelPil, 'Gallery pier dado, pedestal cap, shared impost, and spandrel pilaster exist');
  assert.equal(pairedBases.length, 2, 'Gallery pier has paired Attic column bases');
  assert.equal(pairedShafts.length, 2, 'Gallery pier has paired column shafts');
  assert.equal(pairedCorCaps.length, 2, 'Gallery pier has paired Corinthian-inspired capitals');
  assert.ok(
    Math.abs(pairedShafts[0].position.x - pairedShafts[1].position.x) >= 0.28,
    'Paired gallery shafts maintain clear horizontal separation',
  );

  // Verify shared geometry reuse across repeated wing piers and richer sculpted profiles (not simplistic boxes)
  const pier1Shaft = westOuterWing.getObjectByName('west_wing_outer_L_col_1') as THREE.Mesh | undefined;
  const pier1CorCap = westOuterWing.getObjectByName('west_wing_outer_L_corcap_1_0') as THREE.Mesh | undefined;
  assert.ok(pier1Shaft && pier1CorCap, 'Second bay pier has shaft and Corinthian capital');
  assert.equal(pairedShafts[0].geometry, pier1Shaft.geometry, 'Repeated gallery column shafts share geometry');
  assert.equal(pairedCorCaps[0].geometry, pier1CorCap.geometry, 'Repeated Corinthian capitals share geometry');
  assert.ok(
    pairedCorCaps[0].geometry.getAttribute('position').count > 200,
    `Corinthian capital uses sculpted multi-part geometry (got ${pairedCorCaps[0].geometry.getAttribute('position').count} verts)`,
  );
  assert.ok(
    pairedBases[0].geometry.getAttribute('position').count > 60,
    'Attic column base uses multi-profile LatheGeometry rather than a single primitive block',
  );
  // Verify column shaft geometry tapers upward (top radius < bottom radius below astragal)
  const shaftPos = pairedShafts[0].geometry.getAttribute('position');
  let maxBotR = 0;
  let minMidTopR = Infinity;
  for (let i = 0; i < shaftPos.count; i++) {
    const py = shaftPos.getY(i);
    const pr = Math.hypot(shaftPos.getX(i), shaftPos.getZ(i));
    if (py < 0.05 && pr > maxBotR) maxBotR = pr;
    if (py > 1.55 && py < 1.68 && pr < minMidTopR) minMidTopR = pr;
  }
  assert.ok(minMidTopR < maxBotR, `Column shaft must taper upward (botR=${maxBotR.toFixed(3)}, neckR=${minMidTopR.toFixed(3)})`);

  // Verify zero vertical gaps along pedestal -> base -> shaft -> Corinthian capital -> shared impost -> spandrel stack
  const localStackBox = (m: THREE.Mesh) => {
    m.geometry.computeBoundingBox();
    return m.geometry.boundingBox!.clone().translate(m.position);
  };
  const bDado = localStackBox(pierDado);
  const bPed = localStackBox(pierPedCap);
  const bColBase = localStackBox(pairedBases[0]);
  const bShaft = localStackBox(pairedShafts[0]);
  const bCorCap = localStackBox(pairedCorCaps[0]);
  const bImpost = localStackBox(sharedImpost);
  const bPil = localStackBox(spandrelPil);
  assert.ok(bDado.min.y <= 0.01 && bPed.min.y <= bDado.max.y + 0.01, 'Dado pier sits on gallery floor and supports pedestal cap');
  assert.ok(bColBase.min.y <= bPed.max.y + 0.01, 'Attic column base sits flush on pedestal cap');
  assert.ok(bShaft.min.y <= bColBase.max.y + 0.01, 'Shaft sits flush inside column base apophyge');
  assert.ok(bCorCap.min.y <= bShaft.max.y + 0.01, 'Corinthian capital seats flush on shaft astragal');
  assert.ok(bImpost.min.y <= bCorCap.max.y + 0.01, 'Shared stepped impost rests flush on Corinthian capitals');
  assert.ok(bPil.min.y <= bImpost.max.y + 0.01, 'Spandrel pilaster meets stepped impost without gap');
  assert.ok(
    bImpost.max.x - bImpost.min.x >= 0.78,
    `Shared impost spans wide enough to meet arch hood-mouldings (${(bImpost.max.x - bImpost.min.x).toFixed(2)}m)`,
  );

  // Verify matching refined columns on wing portals and corner pavilions
  assert.ok(
    builtEmpress.group.getObjectByName('west_wing_portal_corcap_-1') &&
      builtEmpress.group.getObjectByName('west_wing_portal_colbase_-1') &&
      builtEmpress.group.getObjectByName('turret_corcap_nw_0') &&
      builtEmpress.group.getObjectByName('turret_colbase_nw_0'),
    'Wing center portals and corner pavilions share consistent Indo-Gothic Corinthian capitals and Attic bases',
  );

  // EM-02: Verify four corner leopard-head ornaments, upper roof iron cresting, non-intersection, and preserved clock tower dimensions
  const towerUpperCornice = clockTower.getObjectByName('clock_tower_upper_cornice') as THREE.Mesh | undefined;
  const towerSpireMesh = clockTower.getObjectByName('clock_tower_square_spire') as THREE.Mesh | undefined;
  const towerFinialMesh = clockTower.getObjectByName('clock_tower_iron_finial') as THREE.Mesh | undefined;
  const leopardHeadsGrp = clockTower.getObjectByName('clock_tower_leopard_heads');
  const roofCrestGrp = clockTower.getObjectByName('clock_tower_roof_cresting');
  assert.ok(
    towerUpperCornice && towerSpireMesh && towerFinialMesh && leopardHeadsGrp && roofCrestGrp,
    'Clock tower cornice, spire, finial, leopard-head group, and roof cresting group exist',
  );

  towerUpperCornice.geometry.computeBoundingBox();
  const corniceTopY = towerUpperCornice.position.y + towerUpperCornice.geometry.boundingBox!.max.y;
  const spireBaseY = towerSpireMesh.position.y;
  towerSpireMesh.geometry.computeBoundingBox();
  const spireBaseHalfW = towerSpireMesh.geometry.boundingBox!.max.x;
  const towerFinialBox = new THREE.Box3().setFromObject(towerFinialMesh);
  assert.ok(
    Math.abs(corniceTopY - 31.36) < 0.02 &&
      Math.abs(spireBaseY - 31.35) < 0.02 &&
      Math.abs(towerFinialBox.max.y - 43.815) < 0.05,
    `Existing clock tower dimensions must remain unchanged (corniceTopY=${corniceTopY.toFixed(2)}, spireBaseY=${spireBaseY.toFixed(2)}, finialTopY=${towerFinialBox.max.y.toFixed(2)})`,
  );

  const leopardMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const lh = leopardHeadsGrp.getObjectByName(`clock_tower_leopard_head_${i}`) as THREE.Mesh | undefined;
    assert.ok(lh, `Clock tower corner leopard head ${i} exists`);
    leopardMeshes.push(lh);
    assert.ok(
      Math.abs(Math.abs(lh.position.x) - 3.84) < 0.05 &&
        Math.abs(Math.abs(lh.position.z) - 3.84) < 0.05 &&
        Math.abs(lh.position.y - 31.02) < 0.05,
      `Leopard head ${i} sits at upper cornice corner (${lh.position.x.toFixed(2)}, ${lh.position.y.toFixed(2)}, ${lh.position.z.toFixed(2)})`,
    );
    const expectedYaw = Math.atan2(lh.position.x, lh.position.z);
    assert.ok(
      Math.abs(lh.rotation.y - expectedYaw) < 0.01,
      `Leopard head ${i} faces outward radially along tower corner`,
    );
    lh.geometry.computeBoundingBox();
    const lbb = lh.geometry.boundingBox!;
    const headMaxY = lh.position.y + lbb.max.y;
    const headMinY = lh.position.y + lbb.min.y;
    assert.ok(
      headMaxY < spireBaseY - 0.05 && headMinY > 30.65,
      `Leopard head ${i} stays cleanly below roof eave and above machicolation caps (${headMinY.toFixed(2)}..${headMaxY.toFixed(2)}m)`,
    );
    assert.ok(
      lbb.max.x - lbb.min.x <= 0.45 && lbb.max.y - lbb.min.y <= 0.48,
      `Leopard head ${i} maintains subtle compact scale (${(lbb.max.x - lbb.min.x).toFixed(2)}m x ${(lbb.max.y - lbb.min.y).toFixed(2)}m)`,
    );
  }
  for (let i = 1; i < 4; i++) {
    assert.equal(leopardMeshes[i].geometry, leopardMeshes[0].geometry, 'All four leopard-head ornaments reuse shared geometry');
  }

  const crestSides: THREE.Mesh[] = [];
  const crestCorners: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const cs = roofCrestGrp.getObjectByName(`clock_tower_roof_cresting_side_${i}`) as THREE.Mesh | undefined;
    const cc = roofCrestGrp.getObjectByName(`clock_tower_roof_cresting_corner_${i}`) as THREE.Mesh | undefined;
    assert.ok(cs && cc, `Roof cresting side ${i} and corner post ${i} exist`);
    crestSides.push(cs);
    crestCorners.push(cc);
    cs.geometry.computeBoundingBox();
    cc.geometry.computeBoundingBox();
    const sideOffset = Math.max(Math.abs(cs.position.x), Math.abs(cs.position.z));
    assert.ok(
      sideOffset > spireBaseHalfW + 0.02 && sideOffset < 3.92,
      `Roof cresting side ${i} follows upper cornice perimeter outside pyramidal roof slope (offset=${sideOffset.toFixed(3)}m vs spireHalfW=${spireBaseHalfW.toFixed(3)}m)`,
    );
    assert.ok(
      Math.abs(cs.position.y - corniceTopY) < 0.02 && cs.position.y + cs.geometry.boundingBox!.min.y <= corniceTopY + 0.005,
      `Roof cresting side ${i} seats directly on upper cornice top without floating`,
    );
    const crestTopY = cc.position.y + cc.geometry.boundingBox!.max.y;
    assert.ok(
      crestTopY < 32.35,
      `Roof cresting stays low and delicate below spire dormers (topY=${crestTopY.toFixed(2)}m)`,
    );
  }
  for (let i = 1; i < 4; i++) {
    assert.equal(crestSides[i].geometry, crestSides[0].geometry, 'Roof cresting sides reuse shared geometry');
    assert.equal(crestCorners[i].geometry, crestCorners[0].geometry, 'Roof cresting corner posts reuse shared geometry');
  }

  // EM-03: Verify single historic Victorian spiral staircase placement, continuity, headroom, handrail, wall ties & terrace landing
  let spiralStairGroups = 0;
  builtEmpress.group.traverse((obj) => {
    if (obj.name.includes('spiral_stair') && obj instanceof THREE.Group) {
      spiralStairGroups += 1;
    }
  });
  assert.equal(spiralStairGroups, 1, 'Only one spiral staircase group exists (no duplicate staircase)');

  const spiralStair = builtEmpress.group.getObjectByName('clock_tower_courtyard_spiral_stair');
  assert.ok(spiralStair, 'Clock tower courtyard spiral stair exists');
  assert.ok(
    spiralStair.position.x > -4.65 + 0.88 && spiralStair.position.x < -2.51 - 0.88,
    `Spiral staircase stays cleanly centered on vestibule pier without clipping wing or central archway (x=${spiralStair.position.x.toFixed(2)}m)`,
  );
  for (const partName of [
    'spiral_stair_plinth',
    'spiral_stair_pole',
    'spiral_stair_handrail',
    'spiral_stair_handrail_scroll',
    'spiral_wall_tie_0_0',
    'spiral_wall_plate_2_1',
    'clock_tower_stair_upper_landing',
    'spiral_landing_deck',
    'spiral_landing_rail_top_1',
    'spiral_terrace_step_1',
  ]) {
    assert.ok(spiralStair.getObjectByName(partName), `Spiral staircase includes ${partName}`);
  }

  const treadMeshes: THREE.Mesh[] = [];
  for (let st = 0; st < 38; st++) {
    const tread = spiralStair.getObjectByName(`spiral_tread_${st}`) as THREE.Mesh | undefined;
    assert.ok(tread, `Spiral tread ${st} exists`);
    treadMeshes.push(tread);
  }
  assert.equal(spiralStair.getObjectByName('spiral_tread_38'), undefined, 'Exactly 38 realistic steps ascend to terrace');
  for (let st = 1; st < treadMeshes.length; st++) {
    assert.equal(treadMeshes[st].geometry, treadMeshes[0].geometry, 'All spiral treads reuse shared cast-iron step geometry');
  }

  const tread0Y = treadMeshes[0].parent!.position.y;
  const tread1Y = treadMeshes[1].parent!.position.y;
  const tread12Y = treadMeshes[12].parent!.position.y;
  const treadTopY = treadMeshes[37].parent!.position.y;
  const stepRise = tread1Y - tread0Y;
  assert.ok(
    stepRise >= 0.19 && stepRise <= 0.25,
    `Spiral step rise is realistic historic dimension (${stepRise.toFixed(3)}m)`,
  );
  assert.ok(
    tread12Y - tread0Y >= 2.2,
    `Spiral provides >= 2.2m vertical headroom per 12-step 360° revolution (${(tread12Y - tread0Y).toFixed(2)}m)`,
  );
  const landingDeck = spiralStair.getObjectByName('spiral_landing_deck') as THREE.Mesh;
  landingDeck.geometry.computeBoundingBox();
  const landingTopY = landingDeck.position.y + landingDeck.geometry.boundingBox!.max.y;
  assert.ok(
    Math.abs(treadTopY - landingTopY) < 0.02 && Math.abs(landingTopY - 8.45) < 0.02,
    `Top tread (${treadTopY.toFixed(2)}m) connects flush to upper terrace landing (${landingTopY.toFixed(2)}m = eaveHeight 8.45m)`,
  );
  const stairPlinth = spiralStair.getObjectByName('spiral_stair_plinth') as THREE.Mesh;
  stairPlinth.geometry.computeBoundingBox();
  assert.ok(
    stairPlinth.position.y + stairPlinth.geometry.boundingBox!.min.y <= 0.0,
    'Spiral staircase lower plinth seats flush onto courtyard flagstone surface',
  );

  // EM-04: Verify single centered courtyard drinking-water fountain on distinct 3-step platform, 3 recessed water tiers, & circulation clearance
  let fountainGroupCount = 0;
  builtEmpress.group.traverse((obj) => {
    if (obj.name === 'empress_courtyard_fountain') {
      fountainGroupCount += 1;
    }
  });
  assert.equal(fountainGroupCount, 1, 'Exactly one central courtyard fountain group exists (no duplicate)');

  const fountainGrp = builtEmpress.group.getObjectByName('empress_courtyard_fountain');
  assert.ok(fountainGrp, 'Central courtyard fountain group exists');

  // Recompute expected dynamic courtyard center from actual innerRingsLocal[0] in local oriented frame
  const cleanInnerCourt = empress.innerRingsLocal![0];
  let courtMinU = Infinity;
  let courtMaxU = -Infinity;
  let courtMinV = Infinity;
  let courtMaxV = -Infinity;
  for (const p of cleanInnerCourt) {
    const dx = p.x - frame.centerX;
    const dz = p.z - frame.centerZ;
    const u = dx * frame.uX + dz * frame.uZ;
    const v = dx * frame.vX + dz * frame.vZ;
    if (u < courtMinU) courtMinU = u;
    if (u > courtMaxU) courtMaxU = u;
    if (v < courtMinV) courtMinV = v;
    if (v > courtMaxV) courtMaxV = v;
  }
  const expectedCourtCenterX = (courtMinU + courtMaxU) * 0.5;
  const expectedCourtCenterZ = (-courtMaxV + -courtMinV) * 0.5;
  assert.ok(
    Math.abs(fountainGrp.position.x - expectedCourtCenterX) < 0.05 &&
      Math.abs(fountainGrp.position.z - expectedCourtCenterZ) < 0.05,
    `Fountain must be dynamically centered in inner courtyard (${fountainGrp.position.x.toFixed(3)}, ${fountainGrp.position.z.toFixed(3)} vs expected ${expectedCourtCenterX.toFixed(3)}, ${expectedCourtCenterZ.toFixed(3)})`,
  );

  const fPlatform = fountainGrp.getObjectByName('empress_courtyard_fountain_platform');
  assert.ok(fPlatform, 'Distinct stepped supporting platform group exists');
  const platStepBoxes: THREE.Box3[] = [];
  for (let s = 0; s < 3; s++) {
    const stepMesh = fPlatform.getObjectByName(`empress_courtyard_fountain_platform_step_${s}`) as THREE.Mesh | undefined;
    assert.ok(stepMesh, `Stepped platform step ${s} exists`);
    assert.equal(stepMesh.material, materials.darkGranitePlinth, `Platform step ${s} uses distinct granite plinth material`);
    stepMesh.geometry.computeBoundingBox();
    platStepBoxes.push(stepMesh.geometry.boundingBox!.clone().translate(stepMesh.position));
  }
  assert.ok(
    platStepBoxes[0].min.y <= 0.0 && platStepBoxes[2].max.y > platStepBoxes[1].max.y && platStepBoxes[1].max.y > platStepBoxes[0].max.y,
    'Supporting platform steps descend cleanly to courtyard paving and step up monotonically',
  );
  assert.ok(
    platStepBoxes[0].max.x > platStepBoxes[1].max.x && platStepBoxes[1].max.x > platStepBoxes[2].max.x,
    'Supporting platform steps taper inward cleanly from bottom step to top step',
  );

  const fCurb = fountainGrp.getObjectByName('empress_courtyard_fountain_curb') as THREE.Mesh | undefined;
  const fBasin = fountainGrp.getObjectByName('empress_courtyard_fountain_basin') as THREE.Mesh | undefined;
  const fWater = fountainGrp.getObjectByName('empress_courtyard_fountain_water') as THREE.Mesh | undefined;
  const fBase = fountainGrp.getObjectByName('empress_courtyard_fountain_base') as THREE.Mesh | undefined;
  const fPed = fountainGrp.getObjectByName('empress_courtyard_fountain_pedestal') as THREE.Mesh | undefined;
  const fMidBowl = fountainGrp.getObjectByName('empress_courtyard_fountain_mid_bowl') as THREE.Mesh | undefined;
  const fMidWater = fountainGrp.getObjectByName('empress_courtyard_fountain_mid_water') as THREE.Mesh | undefined;
  const fUpperBowl = fountainGrp.getObjectByName('empress_courtyard_fountain_upper_bowl') as THREE.Mesh | undefined;
  const fUpperWater = fountainGrp.getObjectByName('empress_courtyard_fountain_upper_water') as THREE.Mesh | undefined;
  const fFinial = fountainGrp.getObjectByName('empress_courtyard_fountain_finial') as THREE.Mesh | undefined;
  assert.ok(
    fCurb && fBasin && fWater && fBase && fPed && fMidBowl && fMidWater && fUpperBowl && fUpperWater && fFinial,
    'Three-tier courtyard fountain includes curb, coping rim, pedestal, mid bowl, upper bowl, finial, and all 3 water surfaces',
  );
  assert.equal(fCurb.material, materials.whiteMarbleMonument, 'Lower basin curb uses dressed marble rather than Gizri wall sandstone');
  assert.equal(fMidBowl.material, materials.whiteMarbleMonument, 'Mid bowl uses dressed marble');
  assert.equal(fUpperBowl.material, materials.whiteMarbleMonument, 'Upper bowl uses dressed marble');
  assert.equal(fFinial.material, materials.agedBrass, 'Top nozzle finial uses aged brass');
  assert.equal(fWater.material, materials.fountainWater);
  assert.equal(fMidWater.material, materials.fountainWater);
  assert.equal(fUpperWater.material, materials.fountainWater);

  const fLocalBox = (m: THREE.Mesh) => {
    m.geometry.computeBoundingBox();
    return m.geometry.boundingBox!.clone().translate(m.position);
  };
  const bCurb = fLocalBox(fCurb);
  const bBasin = fLocalBox(fBasin);
  const bWater = fLocalBox(fWater);
  const bMidBowl = fLocalBox(fMidBowl);
  const bMidWater = fLocalBox(fMidWater);
  const bUpperBowl = fLocalBox(fUpperBowl);
  const bUpperWater = fLocalBox(fUpperWater);

  assert.ok(
    Math.abs(bCurb.min.y - platStepBoxes[2].max.y) < 0.02 && bCurb.max.x < platStepBoxes[2].max.x - 0.15,
    'Lower basin curb sits centered on top step of supporting platform with distinct tread margin',
  );
  assert.ok(
    bWater.max.y < bBasin.max.y - 0.05 && bWater.min.y > bCurb.min.y + 0.15,
    'Lower tier water surface sits cleanly recessed inside hollowed catch basin (not buried or z-fighting)',
  );
  assert.ok(
    bMidWater.max.y < bMidBowl.max.y - 0.03 && bMidWater.min.y > bMidBowl.min.y + 0.2,
    'Mid tier water surface sits cleanly recessed inside mid bowl rim',
  );
  assert.ok(
    bUpperWater.max.y < bUpperBowl.max.y - 0.02 && bUpperWater.min.y > bUpperBowl.min.y + 0.2,
    'Upper tier water surface sits cleanly recessed inside upper bowl rim',
  );

  // Confirm anachronistic modern fountain rim uplights & glowing skylight ring were removed
  assert.equal(fountainGrp.getObjectByName('courtyard_fountain_lamp_0'), undefined, 'Modern fountain uplight housings must not exist');
  assert.equal(fountainGrp.getObjectByName('courtyard_fountain_bulb_0'), undefined, 'Modern glowing fountain bulbs must not exist');
  assert.equal(fountainGrp.getObjectByName('empress_courtyard_fountain_jet_ring'), undefined, 'Glowing skylight torus must not exist');

  // Verify generous courtyard pedestrian & portal clearance around outer platform step
  const platformOuterR = Math.max(Math.abs(platStepBoxes[0].max.x), Math.abs(platStepBoxes[0].max.z));
  const clearWestWall = (fountainGrp.position.x - platformOuterR) - courtMinU;
  const clearEastWall = courtMaxU - (fountainGrp.position.x + platformOuterR);
  const clearSouthWall = (-courtMinV) - (fountainGrp.position.z + platformOuterR);
  const clearNorthWall = (fountainGrp.position.z - platformOuterR) - (-courtMaxV);
  assert.ok(
    Math.min(clearWestWall, clearEastWall, clearSouthWall, clearNorthWall) >= 8.0,
    `Fountain platform (r=${platformOuterR.toFixed(2)}m) preserves >= 8.0m circulation clearance to all 4 arcade walls (min=${Math.min(clearWestWall, clearEastWall, clearSouthWall, clearNorthWall).toFixed(2)}m)`,
  );
  const cTreeCurb = builtEmpress.group.getObjectByName('empress_courtyard_tree_curb')!;
  const distToTree = Math.hypot(cTreeCurb.position.x - fountainGrp.position.x, cTreeCurb.position.z - fountainGrp.position.z);
  assert.ok(distToTree > platformOuterR + 2.0, `Courtyard tree stays clear of stepped fountain platform (dist=${distToTree.toFixed(2)}m)`);

  // Verify live courtyard fountain water system (plume, cascading streams, instanced droplets, expanding ripples) animates over time
  const liveWaterGrp = fountainGrp.getObjectByName('empress_courtyard_fountain_live_water');
  const fPlume = fountainGrp.getObjectByName('empress_courtyard_fountain_plume');
  const fStreams = fountainGrp.getObjectByName('empress_courtyard_fountain_streams') as THREE.Mesh | undefined;
  const fDroplets = fountainGrp.getObjectByName('empress_courtyard_fountain_droplets') as THREE.InstancedMesh | undefined;
  const fRipple0 = fountainGrp.getObjectByName('empress_courtyard_fountain_ripple_0') as THREE.Mesh | undefined;
  const fRipple4 = fountainGrp.getObjectByName('empress_courtyard_fountain_ripple_4') as THREE.Mesh | undefined;
  assert.ok(
    liveWaterGrp && fPlume && fStreams && fDroplets && fRipple0 && fRipple4,
    'Live fountain water group includes central plume, cascading stream ribbons, instanced droplets, and ripple rings',
  );
  assert.ok(fDroplets.count >= 100, `Expected >= 100 live fountain droplets, got ${fDroplets.count}`);

  const mAtT0 = new THREE.Matrix4();
  const mAtT1 = new THREE.Matrix4();
  const pAtT0 = new THREE.Vector3();
  const pAtT1 = new THREE.Vector3();
  builtEmpress.fountainUpdate(0.0);
  fDroplets.getMatrixAt(0, mAtT0);
  pAtT0.setFromMatrixPosition(mAtT0);
  const plumeScale0 = fPlume.scale.y;
  const ripple0Scale0 = fRipple0.scale.x;

  builtEmpress.fountainUpdate(0.35);
  fDroplets.getMatrixAt(0, mAtT1);
  pAtT1.setFromMatrixPosition(mAtT1);
  assert.ok(
    pAtT0.distanceTo(pAtT1) > 0.05 &&
      Math.abs(fPlume.scale.y - plumeScale0) > 0.005 &&
      Math.abs(fRipple0.scale.x - ripple0Scale0) > 0.01,
    'Stepping fountainUpdate(elapsed) advances droplet positions, plume pulse, and ripple expansion',
  );
  assert.ok(
    fWater.position.y + 0.02 < bBasin.max.y && fMidWater.position.y + 0.015 < bMidBowl.max.y,
    'Animated water surface shimmer stays strictly recessed below coping rims',
  );

  // EM-05: Verify 0.508m (20 in) three-layer composite load-bearing masonry walls across all 4 wings & corner pavilions
  const zSpanBox = (m: THREE.Mesh) => {
    m.geometry.computeBoundingBox();
    return m.geometry.boundingBox!.clone().translate(m.position);
  };

  const compositeWingPrefixes: Array<{ prefix: string; isOuter: boolean }> = [
    { prefix: 'shahrah_front_west_outer', isOuter: true },
    { prefix: 'shahrah_front_west_inner', isOuter: false },
    { prefix: 'shahrah_front_east_outer', isOuter: true },
    { prefix: 'shahrah_front_east_inner', isOuter: false },
    { prefix: 'north_rear_outer_L', isOuter: true },
    { prefix: 'north_rear_outer_R', isOuter: true },
    { prefix: 'north_rear_inner', isOuter: false },
    { prefix: 'west_wing_outer_L', isOuter: true },
    { prefix: 'west_wing_outer_R', isOuter: true },
    { prefix: 'west_wing_inner', isOuter: false },
    { prefix: 'east_wing_outer_L', isOuter: true },
    { prefix: 'east_wing_outer_R', isOuter: true },
    { prefix: 'east_wing_inner', isOuter: false },
  ];

  for (const { prefix, isOuter } of compositeWingPrefixes) {
    const ashlar = builtEmpress.group.getObjectByName(`${prefix}_wall`) as THREE.Mesh | undefined;
    const rubble = builtEmpress.group.getObjectByName(`${prefix}_rubble_backing`) as THREE.Mesh | undefined;
    const plaster = builtEmpress.group.getObjectByName(`${prefix}_interior_plaster`) as THREE.Mesh | undefined;
    const upperPlaster = builtEmpress.group.getObjectByName(`${prefix}_interior_upper_plaster`) as THREE.Mesh | undefined;
    assert.ok(ashlar && rubble && plaster && upperPlaster, `Composite wall layers exist for ${prefix}`);

    assert.equal(ashlar.material, materials.gizriSandstone, `${prefix} exterior face uses Gizri ashlar sandstone`);
    assert.equal(rubble.material, materials.empressRubbleMasonry, `${prefix} core uses internal rubble masonry backing`);
    assert.equal(plaster.material, materials.empressInteriorPlaster, `${prefix} interior face uses lime plaster`);

    const bA = zSpanBox(ashlar);
    const bR = zSpanBox(rubble);
    const bP = zSpanBox(plaster);
    const bUp = zSpanBox(upperPlaster);
    const totalWallThickness = Math.max(bA.max.z, bP.max.z) - Math.min(bA.min.z, bP.min.z);
    assert.ok(
      Math.abs(totalWallThickness - 0.508) < 0.005,
      `${prefix} total load-bearing wall thickness must match ~20 in (0.508m), got ${totalWallThickness.toFixed(4)}m`,
    );

    if (isOuter) {
      // Exterior street face (+Z) -> rubble core -> interior plaster face (-Z)
      assert.ok(
        Math.abs(bA.min.z - bR.max.z) < 0.005 && Math.abs(bR.min.z - bP.max.z) < 0.005,
        `${prefix} layers butt seamlessly without gaps or overlap`,
      );
      assert.ok(
        Math.abs(bUp.min.z - bP.min.z) < 0.002 && Math.abs(bUp.max.z - bP.max.z) < 0.002,
        `${prefix} upper interior plaster aligns flush with lower interior plaster`,
      );
      const shutter = builtEmpress.group.getObjectByName(`${prefix}_shutter_0`) as THREE.Mesh | undefined;
      assert.ok(shutter, `${prefix} bay 0 shutter exists`);
      const bS = zSpanBox(shutter);
      assert.ok(
        bS.min.z >= bP.min.z - 0.005 && bS.max.z <= bA.max.z + 0.005,
        `${prefix} shutters stay recessed within 0.508m wall reveal`,
      );
    } else {
      // Courtyard-facing exterior ashlar (-Z) -> rubble core -> hall interior plaster (+Z)
      assert.ok(
        Math.abs(bA.max.z - bR.min.z) < 0.005 && Math.abs(bR.max.z - bP.min.z) < 0.005,
        `${prefix} courtyard layers butt seamlessly without gaps or overlap`,
      );
      assert.ok(
        Math.abs(bUp.min.z - bP.min.z) < 0.002 && Math.abs(bUp.max.z - bP.max.z) < 0.002,
        `${prefix} upper interior plaster aligns flush on hall interior`,
      );
    }
  }

  for (const label of ['nw', 'ne', 'se', 'sw']) {
    for (let s = 0; s < 4; s++) {
      const tWall = builtEmpress.group.getObjectByName(`turret_wall_${label}_${s}`) as THREE.Mesh | undefined;
      const tRubble = builtEmpress.group.getObjectByName(`turret_rubble_backing_${label}_${s}`) as THREE.Mesh | undefined;
      const tPlaster = builtEmpress.group.getObjectByName(`turret_interior_plaster_${label}_${s}`) as THREE.Mesh | undefined;
      const tShutter = builtEmpress.group.getObjectByName(`turret_crimson_shutter_${label}_${s}`) as THREE.Mesh | undefined;
      assert.ok(tWall && tRubble && tPlaster && tShutter, `Corner pavilion ${label} face ${s} has 3-layer composite wall`);
      assert.equal(tWall.material, materials.gizriSandstone);
      assert.equal(tRubble.material, materials.empressRubbleMasonry);
      assert.equal(tPlaster.material, materials.empressInteriorPlaster);
      const bA = zSpanBox(tWall);
      const bR = zSpanBox(tRubble);
      const bP = zSpanBox(tPlaster);
      const bS = zSpanBox(tShutter);
      const pavWallThickness = bA.max.z - bP.min.z;
      assert.ok(
        Math.abs(pavWallThickness - 0.508) < 0.005,
        `Corner pavilion ${label}_${s} wall thickness must be ~0.508m, got ${pavWallThickness.toFixed(4)}m`,
      );
      // Verify rubble & interior plaster stay strictly enclosed inside perpendicular corner ashlar walls
      assert.ok(
        bR.max.x < bA.max.x - 0.15 && bP.max.x < bR.max.x - 0.25,
        `Corner pavilion ${label}_${s} internal rubble and plaster remain strictly enclosed behind corner ashlar`,
      );
      assert.ok(
        bS.min.z >= bP.min.z - 0.005 && bS.max.z <= bA.max.z + 0.005,
        `Corner pavilion ${label}_${s} shutter stays recessed inside 0.508m wall reveal`,
      );
    }
  }

  // Confirm Clock Tower monumental Porte-Cochère masonry thickness (1.35m) was intentionally left unchanged
  const clockPorchFront = clockTower.getObjectByName('clock_tower_portico_front') as THREE.Mesh | undefined;
  assert.ok(clockPorchFront, 'Clock tower Porte-Cochère masonry exists');
  clockPorchFront.geometry.computeBoundingBox();
  const clockPorchDepth = clockPorchFront.geometry.boundingBox!.max.z - clockPorchFront.geometry.boundingBox!.min.z;
  assert.ok(
    Math.abs(clockPorchDepth - 1.35) < 0.02,
    `Clock tower Stage 1 monumental masonry thickness remains unchanged (expected ~1.35m, got ${clockPorchDepth.toFixed(3)}m)`,
  );

  assert.equal(
    builtEmpress.group.getObjectByName('empress_forecourt_esplanade'),
    undefined,
    'Oversized white forecourt slab must be removed so Bagh-e-Empress lawns wrap all 4 sides',
  );
  assert.ok(
    builtEmpress.group.getObjectByName('empress_forecourt_approach_runner') &&
      builtEmpress.group.getObjectByName('empress_north_walkway') &&
      builtEmpress.group.getObjectByName('empress_west_walkway') &&
      builtEmpress.group.getObjectByName('empress_east_walkway'),
    'Four perpendicular pedestrian walkways cross Bagh-e-Empress lawns on all 4 sides',
  );
  for (let m = 0; m < 4; m++) {
    assert.ok(
      builtEmpress.group.getObjectByName(`empress_park_floodlight_mast_${m}`),
      `Bagh-e-Empress stadium floodlight mast ${m} exists`,
    );
  }
  assert.ok(assertNoNaNVertices(builtEmpress.group) > 40);

  // Verify ground datum medallion stays hidden outside Survey Mode when Empress Market is active
  const landmarks = new LandmarkOriginSystem();
  landmarks.setEmpressShowcaseActive(true);
  landmarks.setSurveyModeActive(false);
  const datumObj = landmarks.group.getObjectByName('empress_survey_datum_medallion');
  assert.ok(datumObj, 'Survey datum medallion exists');
  assert.equal(datumObj.visible, false, 'Ground datum medallion must be hidden outside Survey Mode');
  landmarks.setSurveyModeActive(true);
  assert.equal(datumObj.visible, true, 'Ground datum medallion must appear inside Survey Mode');
  landmarks.dispose();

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
  assert.equal(
    builtLandmarks.group.getObjectByName('jehangir_restored_fountain_0'),
    undefined,
    'Legacy unsupported fountain fx=-26.5 must be suppressed in JP-02',
  );
  assert.equal(
    builtLandmarks.group.getObjectByName('jehangir_restored_fountain_1'),
    undefined,
    'Legacy conflicting fountain fx=+26.5 inside way/737451254 must be suppressed in JP-02',
  );
  assert.ok(
    builtLandmarks.group.getObjectByName('jahangir_park_aviary_way_737451254'),
    'Jahangir Park Bird Aviary way/737451254 built via dedicated JP-04C builder',
  );
  assert.ok(
    builtLandmarks.group.getObjectByName('jahangir_amphitheatre_way_737451255'),
    'Recovered raw-OSM amphitheatre way/737451255 built inside Jahangir Park',
  );
  assert.ok(builtLandmarks.group.getObjectByName('sindh_high_court_portico'), 'Sindh High Court portico built');
  assert.ok(
    builtLandmarks.group.getObjectByName('st_patricks_monument_plaza_apron') &&
      builtLandmarks.group.getObjectByName('st_patricks_processional_walk') &&
      builtLandmarks.group.getObjectByName('st_patricks_lourdes_grotto') &&
      builtLandmarks.group.getObjectByName('st_patricks_calvary_cross') &&
      builtLandmarks.group.getObjectByName('st_patricks_tree_tr_hero_wnw'),
    'St. Patricks compound includes Monument plaza apron, axial walkway, Lourdes Grotto, Calvary Cross, and WNW shade tree',
  );
  assert.equal(
    builtLandmarks.group.getObjectByName('st_patricks_lawn_parterre_-14.5_-13.5'),
    undefined,
    'Floating generic square turf parterres must be removed from St. Patricks sandy courtyard',
  );
  const stPatGround = builtLandmarks.group.getObjectByName('st_patricks_compound_ground') as THREE.Mesh | undefined;
  assert.ok(
    stPatGround && stPatGround.material === materials.cathedralCourtyardEarth,
    'St. Patricks compound ground uses sandy earth PBR instead of glaring uniform grey tiles',
  );
  assert.ok(
    builtLandmarks.group.getObjectByName('st_patricks_cathedral_tower_L') &&
      builtLandmarks.group.getObjectByName('st_patricks_cathedral_tower_R') &&
      builtLandmarks.group.getObjectByName('st_patricks_cathedral_west_facade') &&
      builtLandmarks.group.getObjectByName('st_patricks_cathedral_crossing_fleche') &&
      builtLandmarks.group.getObjectByName('st_patricks_cathedral_transept_N') &&
      builtLandmarks.group.getObjectByName('st_patricks_cathedral_transept_S') &&
      builtLandmarks.group.getObjectByName('st_patricks_cathedral_apse') &&
      builtLandmarks.group.getObjectByName('st_patricks_cathedral_st_patrick_statue') &&
      builtLandmarks.group.getObjectByName('hero_saint_andrews_church') &&
      builtLandmarks.group.getObjectByName('hero_christ_the_king_monument'),
    'St. Patricks Cathedral, Monument to Christ the King, and St. Andrews Scottish Kirk have distinct bespoke architecture',
  );

  // SA-02 / SA-03: Verify St. Andrew's dispatches solely to its dedicated builder with true 3D main-body architecture
  const stAndrewsMatches: THREE.Object3D[] = [];
  builtLandmarks.group.traverse((obj) => {
    if (obj.name === 'hero_saint_andrews_church') stAndrewsMatches.push(obj);
  });
  assert.equal(stAndrewsMatches.length, 1, 'Exactly one active hero_saint_andrews_church instance must be produced');
  const stAndrewsGroup = stAndrewsMatches[0];
  assert.equal(stAndrewsGroup.userData.builder, 'buildStAndrewsKirk', 'way/782313857 must dispatch to dedicated buildStAndrewsKirk');
  assert.equal(stAndrewsGroup.userData.osmId, 'way/782313857', 'St. Andrews OSM identity must be preserved');
  assert.equal(stAndrewsGroup.userData.stage, 'SA-10', 'St. Andrews must report SA-10 final architectural integration completion');
  assert.ok(builtLandmarks.handledBuildingOsmIds.has('way/782313857'), 'way/782313857 must be tracked as handled');
  assert.ok(builtLandmarks.handledLandUseOsmIds.has('way/909203137'), 'way/909203137 compound must remain handled');

  const stAndrewsFrame = stAndrewsGroup.userData.axisFrame;
  assert.ok(stAndrewsFrame, 'St. Andrews dedicated SSE↔NNW axisFrame must be resolved');
  assert.ok(
    Number.isFinite(stAndrewsFrame.origin.x) &&
      Number.isFinite(stAndrewsFrame.origin.z) &&
      Number.isFinite(stAndrewsFrame.yawRadians) &&
      Number.isFinite(stAndrewsFrame.longitudinalSpanMeters),
    'St. Andrews axisFrame coordinates must be finite',
  );
  assert.ok(
    stAndrewsFrame.southDir.z > 0.85,
    `St. Andrews longitudinal front axis must point SSE (+Z), got (${stAndrewsFrame.southDir.x.toFixed(3)}, ${stAndrewsFrame.southDir.z.toFixed(3)})`,
  );
  assert.ok(
    stAndrewsFrame.southGableEdge.len >= 12.0 && stAndrewsFrame.southGableEdge.len < 16.0,
    `St. Andrews front gable anchor must select the short SSE edge (~13.7m), not the long ENE wall (got ${stAndrewsFrame.southGableEdge.len.toFixed(2)}m)`,
  );
  assert.ok(
    stAndrewsFrame.southPorchEdges.length >= 4 && stAndrewsFrame.southPorchCenter !== null,
    `St. Andrews axisFrame must capture the south octagonal porch facets (got ${stAndrewsFrame.southPorchEdges.length})`,
  );
  assert.ok(
    Math.hypot(
      stAndrewsFrame.towerCornerAnchor.x - stAndrewsFrame.southGableEdge.midX,
      stAndrewsFrame.towerCornerAnchor.z - stAndrewsFrame.southGableEdge.midZ,
    ) > 4.0,
    'Tower corner anchor must sit on the SSE gable flank corner, not at origin',
  );

  // SA-03 structural volume hierarchy, opening placement, roof geometry, and legacy removal checks
  for (const partName of [
    'saint_andrews_church_nave',
    'saint_andrews_church_aisle_east',
    'saint_andrews_church_aisle_west',
    'saint_andrews_church_clerestory',
    'saint_andrews_church_buttresses',
    'saint_andrews_church_south_gable',
    'saint_andrews_church_north_gable',
    'saint_andrews_church_roof',
    'saint_andrews_church_roof_slope_east',
    'saint_andrews_church_roof_slope_west',
    'saint_andrews_church_arcade_east',
    'saint_andrews_church_arcade_west',
    'saint_andrews_church_nw_projection',
  ]) {
    assert.ok(stAndrewsGroup.getObjectByName(partName), `SA-03 volume must exist: ${partName}`);
  }

  for (const banned of [
    'saint_andrews_gable_bellcote',
    'saint_andrews_church_bell_tower',
    'saint_andrews_church_spire',
    'saint_andrews_church_entry_porch',
  ]) {
    assert.equal(stAndrewsGroup.getObjectByName(banned), undefined, `Legacy inaccurate mesh must be removed in SA-03: ${banned}`);
  }

  let clWinEast = 0;
  let clWinWest = 0;
  let clGabletEast = 0;
  let clGabletWest = 0;
  let buttressEast = 0;
  let buttressWest = 0;
  stAndrewsGroup.traverse((obj) => {
    if (obj instanceof THREE.Group && /^saint_andrews_church_clerestory_window_east_\d+$/.test(obj.name)) clWinEast++;
    if (obj instanceof THREE.Group && /^saint_andrews_church_clerestory_window_west_\d+$/.test(obj.name)) clWinWest++;
    if (obj instanceof THREE.Group && /^saint_andrews_church_clerestory_gablet_east_\d+$/.test(obj.name)) clGabletEast++;
    if (obj instanceof THREE.Group && /^saint_andrews_church_clerestory_gablet_west_\d+$/.test(obj.name)) clGabletWest++;
    if (/^saint_andrews_church_buttress_east_\d+$/.test(obj.name)) buttressEast++;
    if (/^saint_andrews_church_buttress_west_\d+$/.test(obj.name)) buttressWest++;
    if (obj instanceof THREE.Mesh) {
      assert.notEqual(obj.material, materials.redSandstoneTrim, `No unverified redSandstoneTrim on St. Andrews mesh ${obj.name}`);
      assert.notEqual(obj.material, materials.darkGranitePlinth, `No unverified darkGranitePlinth on St. Andrews mesh ${obj.name}`);
      const pos = obj.geometry.getAttribute('position');
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          assert.ok(
            Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
            `Non-finite vertex position in ${obj.name}`,
          );
        }
      }
      const norm = obj.geometry.getAttribute('normal');
      if (norm) {
        for (let i = 0; i < norm.count; i++) {
          assert.ok(
            Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)),
            `Non-finite vertex normal in ${obj.name}`,
          );
        }
      }
    }
  });
  assert.equal(clWinEast, 10, 'ENE nave wall must have 10 pierced clerestory windows');
  assert.equal(clWinWest, 10, 'WSW nave wall must have 10 pierced clerestory windows');
  assert.equal(clGabletEast, 9, 'ENE flank must have 9 projecting clerestory gablets behind reserved tower bay');
  assert.equal(clGabletWest, 10, 'WSW unobstructed flank must have 10 projecting clerestory gablets');
  assert.ok(buttressEast >= 9 && buttressWest >= 9, `Both flanks must have projecting raking buttresses (got E=${buttressEast}, W=${buttressWest})`);

  stAndrewsGroup.updateMatrixWorld(true);
  // SA-04: Verify exactly one active 18-ft (5.49 m) carved stone southern rose window integrated into SSE gable
  const roseMatches: THREE.Object3D[] = [];
  stAndrewsGroup.traverse((obj) => {
    if (obj.name === 'saint_andrews_church_rose_window') roseMatches.push(obj);
  });
  assert.equal(roseMatches.length, 1, 'Exactly one active southern rose window assembly must exist');
  const roseWin = roseMatches[0];
  assert.equal(roseWin.userData.stage, 'SA-04', 'Rose window must report SA-04 completion');
  assert.equal(roseWin.userData.diameterMeters, 5.49, 'Structural opening diameter must stay 5.49 m (18 ft)');
  assert.equal(roseWin.userData.spokeCount, 16, 'Rose window must have 16 radial spokes per contemporary photos');
  assert.equal(roseWin.userData.hasTemporaryPlaceholder, false, 'Temporary SA-03 placeholder must be replaced');
  for (const placeholder of [
    'saint_andrews_church_rose_opening_outer_trim',
    'saint_andrews_church_rose_opening_inner_trim',
    'saint_andrews_church_rose_opening_glazing',
  ]) {
    assert.equal(stAndrewsGroup.getObjectByName(placeholder), undefined, `SA-03 placeholder removed: ${placeholder}`);
  }
  const roseOuterRing = roseWin.getObjectByName('saint_andrews_church_rose_outer_ring') as THREE.Mesh | undefined;
  const roseTraceryRing = roseWin.getObjectByName('saint_andrews_church_rose_tracery_ring') as THREE.Mesh | undefined;
  const roseBoss = roseWin.getObjectByName('saint_andrews_church_rose_central_boss') as THREE.Mesh | undefined;
  const roseMainGlass = roseWin.getObjectByName('saint_andrews_church_rose_glazing_main') as THREE.Mesh | undefined;
  assert.ok(roseOuterRing && roseTraceryRing && roseBoss && roseMainGlass, 'Outer ring, tracery ring, boss, and main glazing must exist');

  let spokeCount = 0;
  let borderGlassCount = 0;
  roseWin.traverse((obj) => {
    if (/^saint_andrews_church_rose_spoke_\d+$/.test(obj.name)) spokeCount++;
    if (/^saint_andrews_church_rose_glazing_border_\d+$/.test(obj.name)) borderGlassCount++;
  });
  assert.equal(spokeCount, 16, 'Exactly 16 radial stone spokes must be instantiated');
  assert.equal(borderGlassCount, 16, 'Exactly 16 muted outer border glazing segments must exist');

  // Verify stone stands proud of recessed glazing (no coplanar overlay) & boss sockets spokes cleanly
  const traceryLocalBox = new THREE.Box3().setFromObject(roseTraceryRing);
  const traceryFrontZ = traceryRingZ(roseTraceryRing);
  const glassFrontZ = roseMainGlass.position.z;
  assert.ok(
    traceryFrontZ > glassFrontZ + 0.25,
    `Stone tracery front face must stand clearly proud of recessed glazing (traceryZ=${traceryFrontZ.toFixed(3)}, glassZ=${glassFrontZ.toFixed(3)})`,
  );
  const bossBox = new THREE.Box3().setFromBufferAttribute(roseBoss.geometry.getAttribute('position') as THREE.BufferAttribute);
  const bossRadius = Math.max(Math.abs(bossBox.min.x), Math.abs(bossBox.max.x));
  assert.ok(bossRadius >= 0.44 && bossRadius <= 0.54, `Central boss hub radius must be ~0.48m (got ${bossRadius.toFixed(3)}m)`);
  const outerBox = new THREE.Box3().setFromBufferAttribute(roseOuterRing.geometry.getAttribute('position') as THREE.BufferAttribute);
  const outerSpan = outerBox.max.x - outerBox.min.x;
  assert.ok(outerSpan >= 5.8 && outerSpan <= 6.2, `Outer surround ring must embed cleanly around 5.49m opening (got ${outerSpan.toFixed(2)}m)`);
  assert.ok(traceryLocalBox.max.z - traceryLocalBox.min.z >= 0.25, 'Carved tracery must have real 3D depth');

  const northGlass = stAndrewsGroup.getObjectByName('saint_andrews_church_north_window_glazing_main')!;
  const rosePos = new THREE.Vector3();
  const northPos = new THREE.Vector3();
  roseWin.getWorldPosition(rosePos);
  northGlass.getWorldPosition(northPos);
  const southDot =
    (rosePos.x - northPos.x) * stAndrewsFrame.southDir.x +
    (rosePos.z - northPos.z) * stAndrewsFrame.southDir.z;
  assert.ok(southDot > 32.0, `Rose window must sit at SSE south gable opposite NNW 5-light window (dot=${southDot.toFixed(2)}m)`);
  assert.ok(Math.abs(rosePos.y - 7.15) < 0.02, `Rose window center elevation must stay 7.15m (got ${rosePos.y.toFixed(3)}m)`);

  function traceryRingZ(mesh: THREE.Mesh): number {
    mesh.geometry.computeBoundingBox();
    return mesh.position.z + mesh.geometry.boundingBox!.max.z;
  }

  // SA-05: Verify exactly one active 8-sided octagonal entrance porch anchored on OSM edges 0..4
  const porchMatches: THREE.Object3D[] = [];
  stAndrewsGroup.traverse((obj) => {
    if (obj.name === 'saint_andrews_church_octagonal_porch') porchMatches.push(obj);
  });
  assert.equal(porchMatches.length, 1, 'Exactly one active octagonal entrance porch must exist');
  assert.equal(
    stAndrewsGroup.getObjectByName('saint_andrews_church_reserved_porch_pad'),
    undefined,
    'Temporary SA-03 reserved_porch_pad must be removed once SA-05 porch is built',
  );
  const porchGrp = porchMatches[0];
  assert.equal(porchGrp.userData.stage, 'SA-05', 'Porch must report SA-05 completion');
  assert.equal(porchGrp.userData.planSides, 8, 'Porch must be a true 8-sided octagonal plan');
  assert.equal(porchGrp.userData.openArchCount, 4, 'Porch must have 4 open pointed-arch entrance facets');
  assert.equal(porchGrp.userData.recessedBlindCount, 1, 'Porch WNW flank facet must carry recessed blind arch');
  assert.equal(porchGrp.userData.solidAttachedCount, 3, 'Porch must close cleanly across 3 church-attached sides');
  assert.equal(
    porchGrp.parent?.name,
    'saint_andrews_church_frame',
    'Porch must share the deterministic SA-02 kirkFrame coordinate frame',
  );

  for (let i = 0; i < 8; i++) {
    assert.ok(porchGrp.getObjectByName(`saint_andrews_church_porch_facet_${i}`), `Porch facet ${i} must exist`);
    assert.ok(porchGrp.getObjectByName(`saint_andrews_church_porch_roof_rib_${i}`), `Porch roof hip rib ${i} must exist`);
  }
  const porchRoofObj = porchGrp.getObjectByName('saint_andrews_church_porch_roof_body') as THREE.Mesh;
  const porchFoundation = porchGrp.getObjectByName('saint_andrews_church_porch_foundation') as THREE.Mesh;
  const porchEntrance = porchGrp.getObjectByName('saint_andrews_church_porch_church_entrance')!;
  const porchDoor = porchGrp.getObjectByName('saint_andrews_church_porch_entrance_door') as THREE.Mesh;
  const porchFinial = porchGrp.getObjectByName('saint_andrews_church_porch_roof_finial') as THREE.Mesh;
  const porchFrieze = porchGrp.getObjectByName('saint_andrews_church_porch_foliate_frieze') as THREE.InstancedMesh;
  assert.ok(
    porchRoofObj && porchFoundation && porchEntrance && porchDoor && porchFinial && porchFrieze,
    'Porch foundation, roof, finial, foliate frieze, and church entrance portal must exist',
  );
  assert.ok(porchFrieze.count >= 25, `Foliate cornice frieze must span exterior facets (got ${porchFrieze.count})`);
  assert.ok(porchDoor.position.z < -0.25, 'Entrance timber door must be recessed inside wall reveal');

  // Grounding & vertical continuity (zero floating roof or foundation)
  porchFoundation.geometry.computeBoundingBox();
  assert.ok(
    Math.abs(porchFoundation.geometry.boundingBox!.min.y) < 0.02,
    `Porch foundation must seat on ground y=0 (got ${porchFoundation.geometry.boundingBox!.min.y.toFixed(3)})`,
  );
  porchRoofObj.geometry.computeBoundingBox();
  const pRoofBB = porchRoofObj.geometry.boundingBox!;
  assert.ok(pRoofBB.min.y >= 5.2 && pRoofBB.max.y >= 10.0 && pRoofBB.max.y <= 10.8, `Porch pyramidal roof must span eaves~5.45..apex~10.35m (got ${pRoofBB.min.y.toFixed(2)}..${pRoofBB.max.y.toFixed(2)})`);
  assert.ok(pRoofBB.max.y - pRoofBB.min.y >= 4.5, 'Porch roof must be steeply pitched, not flat');

  // South-side orientation, left of rose window, zero clash with rose window & future SE tower bay
  const porchLocalBox = new THREE.Box3();
  const porchMeshNames = new Set<string>();
  const triA = new THREE.Vector3();
  const triB = new THREE.Vector3();
  const triC = new THREE.Vector3();
  const triAB = new THREE.Vector3();
  const triAC = new THREE.Vector3();
  porchGrp.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      assert.ok(!porchMeshNames.has(obj.name), `Duplicate porch mesh name: ${obj.name}`);
      porchMeshNames.add(obj.name);
      const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
      const idx = obj.geometry.getIndex();
      if (pos) {
        const tc = idx ? idx.count / 3 : pos.count / 3;
        for (let t = 0; t < tc; t++) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          triA.fromBufferAttribute(pos, i0);
          triB.fromBufferAttribute(pos, i1);
          triC.fromBufferAttribute(pos, i2);
          triAB.subVectors(triB, triA);
          triAC.subVectors(triC, triA);
          assert.ok(triAB.cross(triAC).length() * 0.5 > 1e-8, `Degenerate triangle found in ${obj.name}`);
        }
      }
      if (obj instanceof THREE.Mesh && obj.name !== 'saint_andrews_church_porch_foliate_frieze') {
        obj.geometry.computeBoundingBox();
        const bb = obj.geometry.boundingBox!.clone().applyMatrix4(obj.matrixWorld);
        if (porchLocalBox.isEmpty()) porchLocalBox.copy(bb);
        else porchLocalBox.union(bb);
      }
    }
  });

  // Check zero overlap between rose window outer ring and elevated porch walls/cornice/roof in kirkFrame space
  roseOuterRing.geometry.computeBoundingBox();
  const invFrame = stAndrewsGroup.getObjectByName('saint_andrews_church_frame')!.matrixWorld.clone().invert();
  const roseFrameBox = roseOuterRing.geometry.boundingBox!.clone().applyMatrix4(invFrame.clone().multiply(roseOuterRing.matrixWorld));
  const porchFrameBox = new THREE.Box3();
  porchGrp.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.InstancedMesh) &&
      !obj.name.includes('roof_finial') &&
      !obj.name.includes('porch_foundation') &&
      !obj.name.includes('_step_')
    ) {
      obj.geometry.computeBoundingBox();
      const bb = obj.geometry.boundingBox!.clone().applyMatrix4(invFrame.clone().multiply(obj.matrixWorld));
      if (porchFrameBox.isEmpty()) porchFrameBox.copy(bb);
      else porchFrameBox.union(bb);
    }
  });
  assert.ok(
    porchFrameBox.max.x < roseFrameBox.min.x - 0.05,
    `Porch (${porchFrameBox.max.x.toFixed(3)}) must stay clear west of rose window outer rim (${roseFrameBox.min.x.toFixed(3)})`,
  );
  // Check zero overlap with future SE tower bay anchor
  const kirkAnchors = stAndrewsGroup.userData.anchors;
  assert.ok(
    porchFrameBox.max.x < kirkAnchors.towerBayCenter.x - kirkAnchors.towerBaySize.width * 0.5 - 5.0,
    'Porch must stay well clear of the reserved SA-06 SE tower bay anchor',
  );
  // SA-06: Verify exactly one active bell tower and octagonal stone spire anchored at anchors.towerBayCenter
  const towerMatches: THREE.Object3D[] = [];
  stAndrewsGroup.traverse((obj) => {
    if (obj.name === 'saint_andrews_church_tower') towerMatches.push(obj);
  });
  assert.equal(towerMatches.length, 1, 'Exactly one active saint_andrews_church_tower must exist');
  for (const tempMesh of [
    'saint_andrews_church_reserved_tower_pad',
    'saint_andrews_church_reserved_tower_arcade_closure',
    'saint_andrews_church_reserved_tower_junction_wall',
  ]) {
    assert.equal(stAndrewsGroup.getObjectByName(tempMesh), undefined, `Temporary SA-03 tower marker must be removed: ${tempMesh}`);
  }
  const towerGrp = towerMatches[0];
  assert.equal(towerGrp.parent?.name, 'saint_andrews_church_frame', 'Tower must share the deterministic SA-02 kirkFrame');
  assert.equal(towerGrp.userData.stage, 'SA-06', 'Tower must report SA-06 completion');
  assert.equal(towerGrp.userData.hasClockFaces, false, 'No clock faces unsupported by St Andrews historical/photo evidence');
  assert.equal(towerGrp.userData.hasCornerPinnacles, false, 'No corner pinnacles unsupported by St Andrews photos');
  assert.equal(towerGrp.userData.hasBellInsideBelfry, true, 'Belfry must house a recessed bronze church bell');
  assert.equal(towerGrp.userData.oculusCount, 4, 'Oculus stage must have 4 circular oculi');
  assert.equal(towerGrp.userData.gargoyleCount, 4, 'Oculus cornice must carry 4 corner gargoyles');
  assert.equal(towerGrp.userData.lucarneCount, 4, 'Octagonal spire must have 4 projecting lucarne gablets');

  assert.ok(
    Math.abs(towerGrp.position.x - kirkAnchors.towerBayCenter.x) < 1e-4 &&
      Math.abs(towerGrp.position.y) < 1e-4 &&
      Math.abs(towerGrp.position.z - kirkAnchors.towerBayCenter.z) < 1e-4,
    'Tower must be anchored flush at anchors.towerBayCenter with y=0 ground datum',
  );

  for (const stagePart of [
    'saint_andrews_church_tower_base',
    'saint_andrews_church_tower_plinth',
    'saint_andrews_church_tower_water_table',
    'saint_andrews_church_tower_wall_lower_south',
    'saint_andrews_church_tower_wall_lower_east',
    'saint_andrews_church_tower_wall_lower_north',
    'saint_andrews_church_tower_wall_lower_west',
    'saint_andrews_church_tower_lower_stringcourse',
    'saint_andrews_church_tower_buttresses',
    'saint_andrews_church_tower_stair_turret',
    'saint_andrews_church_tower_transition_stage',
    'saint_andrews_church_tower_oculus_sill_belt',
    'saint_andrews_church_tower_oculus_stage',
    'saint_andrews_church_tower_belfry_cornice',
    'saint_andrews_church_tower_belfry',
    'saint_andrews_church_tower_belfry_bell',
    'saint_andrews_church_tower_bell_body',
    'saint_andrews_church_tower_spire',
    'saint_andrews_church_tower_spire_body',
    'saint_andrews_church_tower_spire_cap_neck',
    'saint_andrews_church_tower_spire_cap_orb',
    'saint_andrews_church_tower_spire_cross_mast',
    'saint_andrews_church_tower_spire_cross_arm',
  ]) {
    assert.ok(towerGrp.getObjectByName(stagePart), `SA-06 tower component must exist: ${stagePart}`);
  }
  for (const fName of ['south', 'east', 'north', 'west'] as const) {
    assert.ok(towerGrp.getObjectByName(`saint_andrews_church_tower_oculus_ring_${fName}`), `Circular oculus ring on ${fName}`);
    assert.ok(towerGrp.getObjectByName(`saint_andrews_church_tower_belfry_louvers_${fName}`), `Belfry louvers on ${fName}`);
    assert.ok(towerGrp.getObjectByName(`saint_andrews_church_tower_lucarne_${fName}`), `Spire lucarne on ${fName}`);
  }
  for (const cName of ['se', 'ne', 'nw', 'sw'] as const) {
    assert.ok(towerGrp.getObjectByName(`saint_andrews_church_tower_gargoyle_${cName}`), `Corner gargoyle at ${cName}`);
    assert.ok(towerGrp.getObjectByName(`saint_andrews_church_tower_broach_${cName}`), `Corner broach at ${cName}`);
  }

  // Height, grounding, vertical continuity, orientation, zero degenerate tris, & finite vertices/normals
  const towerWorldBox = new THREE.Box3().setFromObject(towerGrp);
  assert.ok(
    Math.abs(towerWorldBox.min.y) < 0.02,
    `Tower base must sit grounded on y=0 datum (got ${towerWorldBox.min.y.toFixed(3)})`,
  );
  assert.ok(
    towerWorldBox.max.y >= 40.9 && towerWorldBox.max.y <= 41.4,
    `Tower & cross finial overall height must match ~135 ft / 41.15m (got ${towerWorldBox.max.y.toFixed(3)}m)`,
  );
  const spireBodyBox = new THREE.Box3().setFromObject(towerGrp.getObjectByName('saint_andrews_church_tower_spire_body')!);
  assert.ok(
    spireBodyBox.max.y >= 38.4 && spireBodyBox.max.y <= 38.9,
    `Stone spire apex must sit near 38.65m below finial cap (got ${spireBodyBox.max.y.toFixed(3)}m)`,
  );

  // Verify continuous stacked vertical stages with zero air gaps
  const stageOrder = [
    'saint_andrews_church_tower_plinth',
    'saint_andrews_church_tower_water_table',
    'saint_andrews_church_tower_masonry_lower_south',
    'saint_andrews_church_tower_lower_stringcourse',
    'saint_andrews_church_tower_transition_shaft',
    'saint_andrews_church_tower_oculus_sill_belt',
    'saint_andrews_church_tower_oculus_wall_south',
    'saint_andrews_church_tower_belfry_cornice',
    'saint_andrews_church_tower_belfry_wall_south',
    'saint_andrews_church_tower_spire_body',
    'saint_andrews_church_tower_spire_cap_neck',
    'saint_andrews_church_tower_spire_cross_mast',
  ];
  let prevMaxY = -Infinity;
  for (const sName of stageOrder) {
    const sb = new THREE.Box3().setFromObject(towerGrp.getObjectByName(sName)!);
    if (prevMaxY > -Infinity) {
      assert.ok(sb.min.y <= prevMaxY + 0.05, `Vertical continuity gap before ${sName}: prevMaxY=${prevMaxY.toFixed(3)}, minY=${sb.min.y.toFixed(3)}`);
    }
    prevMaxY = Math.max(prevMaxY, sb.max.y);
  }

  // Zero degenerate triangles & finite vertices/normals across all tower meshes
  const towerFrameBox = new THREE.Box3();
  towerGrp.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
      const norm = obj.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
      const idx = obj.geometry.getIndex();
      assert.ok(pos && pos.count > 0, `Tower mesh ${obj.name} has valid vertices`);
      for (let i = 0; i < pos.count; i++) {
        assert.ok(
          Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
          `Non-finite vertex in tower mesh ${obj.name}`,
        );
      }
      if (norm) {
        for (let i = 0; i < norm.count; i++) {
          assert.ok(
            Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)),
            `Non-finite normal in tower mesh ${obj.name}`,
          );
        }
      }
      const tc = idx ? idx.count / 3 : pos.count / 3;
      for (let t = 0; t < tc; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        triA.fromBufferAttribute(pos, i0);
        triB.fromBufferAttribute(pos, i1);
        triC.fromBufferAttribute(pos, i2);
        triAB.subVectors(triB, triA);
        triAC.subVectors(triC, triA);
        assert.ok(triAB.cross(triAC).length() * 0.5 > 1e-8, `Degenerate triangle found in tower mesh ${obj.name}`);
      }
      if (!(obj instanceof THREE.InstancedMesh)) {
        obj.geometry.computeBoundingBox();
        const bb = obj.geometry.boundingBox!.clone().applyMatrix4(invFrame.clone().multiply(obj.matrixWorld));
        if (towerFrameBox.isEmpty()) towerFrameBox.copy(bb);
        else towerFrameBox.union(bb);
      }
    }
  });

  // Clearance from SA-04 south rose window and SA-05 octagonal entrance porch
  assert.ok(
    towerFrameBox.min.x > roseFrameBox.max.x + 1.0,
    `Tower (${towerFrameBox.min.x.toFixed(3)}) must stay well east of SA-04 rose window outer rim (${roseFrameBox.max.x.toFixed(3)})`,
  );
  assert.ok(
    towerFrameBox.min.x > porchFrameBox.max.x + 5.0,
    `Tower (${towerFrameBox.min.x.toFixed(3)}) must stay well clear of SA-05 porch (${porchFrameBox.max.x.toFixed(3)})`,
  );
  // Confirm tower sits at SSE front corner (not NNW rear) and on ENE flank
  const saTowerWorldPos = new THREE.Vector3();
  towerGrp.getWorldPosition(saTowerWorldPos);
  const towerSouthDot =
    (saTowerWorldPos.x - northPos.x) * stAndrewsFrame.southDir.x +
    (saTowerWorldPos.z - northPos.z) * stAndrewsFrame.southDir.z;
  assert.ok(towerSouthDot > 28.0, `Tower must sit at SSE front end, not NNW rear (dot=${towerSouthDot.toFixed(2)}m)`);

  // SA-07: Verify NNW opposite 5-light Gothic window, 3-light gable vents, SA-06 audit metadata, & full-church mesh cleanliness
  const northWinMatches: THREE.Object3D[] = [];
  stAndrewsGroup.traverse((obj) => {
    if (obj.name === 'saint_andrews_church_north_window') northWinMatches.push(obj);
  });
  assert.equal(northWinMatches.length, 1, 'Exactly one active NNW 5-light window assembly must exist');
  assert.equal(
    stAndrewsGroup.getObjectByName('saint_andrews_church_north_window_glazing'),
    undefined,
    'Temporary SA-03 NNW window glazing placeholder must be replaced in SA-07',
  );
  const northWin = northWinMatches[0];
  assert.equal(northWin.userData.stage, 'SA-07', 'NNW window must report SA-07 completion');
  assert.equal(northWin.userData.lightCount, 5, 'NNW Gothic window must contain 5 vertical lancet lights');
  assert.equal(northWin.userData.mullionCount, 4, 'NNW Gothic window must contain 4 vertical stone mullions');
  for (let m = 0; m < 4; m++) {
    assert.ok(northWin.getObjectByName(`saint_andrews_church_north_window_mullion_${m}`), `NNW mullion ${m} must exist`);
  }
  for (let l = 0; l < 5; l++) {
    assert.ok(northWin.getObjectByName(`saint_andrews_church_north_window_glazing_light_${l}`), `NNW glazing light ${l} must exist`);
  }
  const northTraceryPlate = northWin.getObjectByName('saint_andrews_church_north_window_tracery_plate') as THREE.Mesh;
  const northOculusRing = northWin.getObjectByName('saint_andrews_church_north_window_oculus_ring') as THREE.Mesh;
  const northGlassMain = northWin.getObjectByName('saint_andrews_church_north_window_glazing_main') as THREE.Mesh;
  assert.ok(northTraceryPlate && northOculusRing && northGlassMain, 'NNW tracery plate, oculus ring, and upper tracery glazing must exist');
  northTraceryPlate.geometry.computeBoundingBox();
  const northTraceryMinZ = northTraceryPlate.position.z + northTraceryPlate.geometry.boundingBox!.min.z;
  const northTraceryMaxZ = northTraceryPlate.position.z + northTraceryPlate.geometry.boundingBox!.max.z;
  assert.ok(northTraceryMaxZ - northTraceryMinZ >= 0.20, 'NNW Gothic tracery must have genuine 3D stone depth');
  assert.ok(
    northTraceryMaxZ < northGlassMain.position.z,
    `NNW tracery (-Z outward side, maxZ=${northTraceryMaxZ.toFixed(3)}) must stand clearly proud of recessed glazing (+Z=${northGlassMain.position.z.toFixed(3)})`,
  );

  for (const gSide of ['south', 'north'] as const) {
    const vent = stAndrewsGroup.getObjectByName(`saint_andrews_church_${gSide}_gable_vent`)!;
    assert.ok(vent, `${gSide} 3-light louvered trefoil gable vent must exist`);
    assert.ok(vent.getObjectByName(`saint_andrews_church_${gSide}_gable_vent_mullion_0`), `${gSide} gable vent mullion 0 exists`);
    assert.ok(vent.getObjectByName(`saint_andrews_church_${gSide}_gable_vent_mullion_1`), `${gSide} gable vent mullion 1 exists`);
    const vBox = new THREE.Box3().setFromObject(vent);
    assert.ok(vBox.min.y >= 11.8 && vBox.max.y <= 15.2, `${gSide} gable vent must sit cleanly above main windows and under roof ridge`);
  }

  // Confirm zero duplicate mesh names AND zero degenerate triangles anywhere across the entire church
  const allKirkNames = new Set<string>();
  stAndrewsGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      assert.ok(!allKirkNames.has(obj.name), `Duplicate church mesh name: ${obj.name}`);
      allKirkNames.add(obj.name);
      const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
      const idx = obj.geometry.getIndex();
      const tc = idx ? idx.count / 3 : pos.count / 3;
      for (let t = 0; t < tc; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        triA.fromBufferAttribute(pos, i0);
        triB.fromBufferAttribute(pos, i1);
        triC.fromBufferAttribute(pos, i2);
        triAB.subVectors(triB, triA);
        triAC.subVectors(triC, triA);
        assert.ok(triAB.cross(triAC).length() * 0.5 > 1e-8, `Degenerate triangle found in church mesh ${obj.name}`);
      }
    }
  });

  const roofEastObj = stAndrewsGroup.getObjectByName('saint_andrews_church_roof_slope_east')!;
  const roofWestObj = stAndrewsGroup.getObjectByName('saint_andrews_church_roof_slope_west')!;
  const roofBox = new THREE.Box3().setFromObject(stAndrewsGroup.getObjectByName('saint_andrews_church_roof')!);
  assert.ok(roofBox.max.y >= 16.8 && roofBox.max.y <= 18.0, `Main pitched roof ridge must match ~56 ft (17.07m), got ${roofBox.max.y.toFixed(2)}m`);
  assert.ok(roofBox.max.y - roofBox.min.y >= 5.5, 'Pitched roof must have genuine vertical slope height, not a flat slab');
  assert.notDeepEqual(
    new THREE.Box3().setFromObject(roofEastObj).getCenter(new THREE.Vector3()).toArray(),
    new THREE.Box3().setFromObject(roofWestObj).getCenter(new THREE.Vector3()).toArray(),
    'East and west roof slopes must be separate angled volumes',
  );

  const nwProjBox = new THREE.Box3().setFromObject(stAndrewsGroup.getObjectByName('saint_andrews_church_nw_projection')!);
  assert.ok(nwProjBox.max.y < 8.5, `NW polygonal wing must stay low aisle-height, not a 13m silo (got ${nwProjBox.max.y.toFixed(2)}m)`);

  // SA-08: Final exterior masonry, materials, facade refinement, and junction closure checks
  const westNorthEndWall = stAndrewsGroup.getObjectByName('saint_andrews_church_aisle_end_west_north') as THREE.Mesh | undefined;
  assert.ok(westNorthEndWall, 'SA-08 must close the 1.28m NNW west-aisle gap behind the NW projection');
  const nwRoofMesh = stAndrewsGroup.getObjectByName('saint_andrews_church_nw_projection_roof') as THREE.Mesh | undefined;
  const nwRoofCap = stAndrewsGroup.getObjectByName('saint_andrews_church_nw_projection_roof_cap') as THREE.Mesh | undefined;
  assert.ok(nwRoofMesh && nwRoofCap, 'SA-08 exact faceted hipped NW projection roof and finial cap must exist');
  nwRoofMesh.geometry.computeBoundingBox();
  const nwRoofFrameBox = nwRoofMesh.geometry.boundingBox!.clone().applyMatrix4(invFrame.clone().multiply(nwRoofMesh.matrixWorld));
  assert.ok(
    nwRoofFrameBox.max.x < -8.9,
    `SA-08 faceted NW wing roof (${nwRoofFrameBox.max.x.toFixed(3)}) must not intrude deep inside nave north gable`,
  );
  // Confirm NW roof sloped facets point upward (+Y) and underside soffit points downward (-Y)
  const nwRoofPos = nwRoofMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < nwRoofPos.count; i += 3) {
    triA.fromBufferAttribute(nwRoofPos, i);
    triB.fromBufferAttribute(nwRoofPos, i + 1);
    triC.fromBufferAttribute(nwRoofPos, i + 2);
    const avgY = (triA.y + triB.y + triC.y) / 3;
    const ny = triAB.subVectors(triB, triA).cross(triAC.subVectors(triC, triA)).y;
    if (avgY > 5.4) {
      assert.ok(ny > 0, `NW roof upper slope triangle ${i / 3} must have upward outward normal (ny=${ny.toFixed(3)})`);
    } else {
      assert.ok(ny < 0, `NW roof underside soffit triangle ${i / 3} must have downward normal (ny=${ny.toFixed(3)})`);
    }
  }
  let buttressPlinthCount = 0;
  let gabletFinialCapCount = 0;
  stAndrewsGroup.traverse((obj) => {
    if (/^saint_andrews_church_buttress_plinth_(east|west)_\d+$/.test(obj.name)) buttressPlinthCount++;
    if (/^saint_andrews_church_clerestory_gablet_(east|west)_\d+_finial_cap$/.test(obj.name)) gabletFinialCapCount++;
  });
  assert.equal(buttressPlinthCount, 19, `All 19 raking buttresses (10E + 9W) must have plinth foot collars (got ${buttressPlinthCount})`);
  assert.equal(gabletFinialCapCount, 19, `All 19 clerestory gablets (9E + 10W) must have square saddle-stone finial caps (got ${gabletFinialCapCount})`);
  assert.ok(
    stAndrewsGroup.getObjectByName('saint_andrews_church_aisle_frieze_east') instanceof THREE.InstancedMesh &&
      stAndrewsGroup.getObjectByName('saint_andrews_church_aisle_frieze_posts_east') instanceof THREE.InstancedMesh &&
      stAndrewsGroup.getObjectByName('saint_andrews_church_aisle_frieze_west') instanceof THREE.InstancedMesh &&
      stAndrewsGroup.getObjectByName('saint_andrews_church_aisle_frieze_posts_west') instanceof THREE.InstancedMesh,
    'SA-08 Gothic X-lattice parapet frieze and posts must exist on both aisles',
  );
  const ashlarMesh = stAndrewsGroup.getObjectByName('saint_andrews_church_north_gable_wall') as THREE.Mesh;
  const ashlarMat = ashlarMesh.material as THREE.MeshStandardMaterial;
  assert.equal((ashlarMat.map?.image as { width?: number } | undefined)?.width, 512, 'SA-08 Gizri ashlar PBR texture upgraded to 512x512');
  const sideGlassMesh = stAndrewsGroup.getObjectByName('saint_andrews_church_aisle_win_east_1_glass') as THREE.Mesh;
  const sideGlassMat = sideGlassMesh.material as THREE.MeshStandardMaterial;
  assert.ok(sideGlassMat.emissiveIntensity <= 0.05, `SA-08 muted glazing must stay recessed (emissiveIntensity=${sideGlassMat.emissiveIntensity})`);

  // SA-09: Historically grounded interior reconstruction verification
  const kirkFrame = stAndrewsGroup.getObjectByName('saint_andrews_church_frame') as THREE.Group;
  const interiorGrp = stAndrewsGroup.getObjectByName('saint_andrews_church_interior') as THREE.Group | undefined;
  assert.ok(interiorGrp, 'SA-09 interior root group saint_andrews_church_interior must exist');
  assert.equal(interiorGrp.userData.stage, 'SA-09', 'SA-09 interior metadata must report SA-09');
  assert.equal(
    stAndrewsGroup.getObjectByName('saint_andrews_church_roof_ceiling_soffit'),
    undefined,
    'SA-09 must remove the legacy flat eaves-level ceiling soffit so the open pitched timber roof is visible',
  );

  // Open pitched timber roof boarding, 9 curved-brace hammerbeam trusses, 18 wall corbels, and aisle ceilings
  for (const roofPart of [
    'saint_andrews_church_interior_roof_boarding_east',
    'saint_andrews_church_interior_roof_boarding_west',
    'saint_andrews_church_interior_ridge_beam',
    'saint_andrews_church_interior_aisle_ceiling_east',
    'saint_andrews_church_interior_aisle_ceiling_west',
    'saint_andrews_church_interior_end_truss_north',
    'saint_andrews_church_interior_end_truss_south',
  ]) {
    assert.ok(interiorGrp.getObjectByName(roofPart), `SA-09 roof structure ${roofPart} must exist`);
  }
  let trussCount = 0;
  let corbelCount = 0;
  interiorGrp.traverse((obj) => {
    if (/^saint_andrews_church_interior_truss_\d+$/.test(obj.name)) trussCount++;
    if (/^saint_andrews_church_interior_truss_\d+_corbel_(e|w)$/.test(obj.name)) corbelCount++;
  });
  assert.equal(trussCount, 9, `SA-09 must construct 9 interior bay hammerbeam trusses (got ${trussCount})`);
  assert.equal(corbelCount, 18, `SA-09 must seat trusses on 18 carved stone wall corbels (got ${corbelCount})`);

  // End gable arch ribs must clear the upper 3-light gable vents (head at 14.50 m)
  const kfInv = kirkFrame.matrixWorld.clone().invert();
  const northEndArch = interiorGrp.getObjectByName('saint_andrews_church_interior_end_truss_north') as THREE.Mesh;
  const endArchPos = northEndArch.geometry.getAttribute('position');
  const endArchMat = new THREE.Matrix4().multiplyMatrices(kfInv, northEndArch.matrixWorld);
  const tmpV = new THREE.Vector3();
  let minYOverNorthVent = Infinity;
  for (let i = 0; i < endArchPos.count; i++) {
    tmpV.fromBufferAttribute(endArchPos, i).applyMatrix4(endArchMat);
    if (tmpV.x >= -4.355 && tmpV.x <= -2.795) minYOverNorthVent = Math.min(minYOverNorthVent, tmpV.y);
  }
  assert.ok(
    minYOverNorthVent >= 14.50,
    `SA-09 north end-gable arch rib must clear the 3-light gable vent head (14.50m), got ${minYOverNorthVent.toFixed(3)}m`,
  );

  // Semicircular arcade archivolt rings (10 west bays, 9 east unobstructed bays), marble pier cladding, bell capitals
  let archOuterW = 0;
  let archOuterE = 0;
  let pierMarbleCount = 0;
  let bellCapCount = 0;
  interiorGrp.traverse((obj) => {
    if (/^saint_andrews_church_interior_arch_outer_west_\d+$/.test(obj.name)) archOuterW++;
    if (/^saint_andrews_church_interior_arch_outer_east_\d+$/.test(obj.name)) archOuterE++;
    if (/^saint_andrews_church_interior_pier_marble_(east|west)_\d+$/.test(obj.name)) pierMarbleCount++;
    if (/^saint_andrews_church_interior_pier_bellcap_(east|west)_\d+$/.test(obj.name)) bellCapCount++;
  });
  assert.equal(archOuterW, 10, `SA-09 west arcade must have 10 semicircular archivolt bays (got ${archOuterW})`);
  assert.equal(archOuterE, 9, `SA-09 east arcade must have 9 unobstructed semicircular archivolt bays (got ${archOuterE})`);
  assert.equal(pierMarbleCount, 18, `SA-09 must wrap 18 arcade piers in pale marble lower cladding (got ${pierMarbleCount})`);
  assert.equal(bellCapCount, 18, `SA-09 must fit 18 moulded bell capitals on arcade piers (got ${bellCapCount})`);

  // Floor, runner carpet, raised sanctuary, sanctuary furnishings & entrance door framing
  for (const partName of [
    'saint_andrews_church_interior_marble_floor',
    'saint_andrews_church_interior_aisle_carpet',
    'saint_andrews_church_interior_sanctuary_step_1',
    'saint_andrews_church_interior_sanctuary_platform',
    'saint_andrews_church_interior_reredos_back',
    'saint_andrews_church_interior_communion_rail_top_e',
    'saint_andrews_church_interior_communion_rail_top_w',
    'saint_andrews_church_interior_communion_table',
    'saint_andrews_church_interior_altar_cross_post',
    'saint_andrews_church_interior_pipe_organ',
    'saint_andrews_church_interior_pulpit',
    'saint_andrews_church_interior_north_stained_glass',
    'saint_andrews_church_interior_rose_daylight',
    'saint_andrews_church_interior_entrance_door',
    'saint_andrews_church_interior_entrance_door_inner_leaf',
  ]) {
    assert.ok(interiorGrp.getObjectByName(partName), `SA-09 interior feature ${partName} must exist`);
  }

  // East bay 0 clerestory is occluded by solid bell tower -> must use dark shadow material, not daylight glass
  const clE0 = interiorGrp.getObjectByName('saint_andrews_church_interior_cl_glass_east_0') as THREE.Mesh;
  const clW0 = interiorGrp.getObjectByName('saint_andrews_church_interior_cl_glass_west_0') as THREE.Mesh;
  assert.notEqual(
    clE0.material,
    clW0.material,
    'SA-09 east bay 0 clerestory (behind solid bell tower) must not use emissive daylight glazing',
  );

  // NNW stained glass interior backing must sit strictly inward of exterior SA-07 north window glazing
  const northIntGlass = interiorGrp.getObjectByName('saint_andrews_church_interior_north_stained_glass') as THREE.Mesh;
  const northExtGlass = stAndrewsGroup.getObjectByName('saint_andrews_church_north_window_glazing_main') as THREE.Mesh;
  const nIntBox = new THREE.Box3().setFromObject(northIntGlass);
  const nExtBox = new THREE.Box3().setFromObject(northExtGlass);
  const nIntCenterLocal = nIntBox.getCenter(new THREE.Vector3()).applyMatrix4(kfInv);
  const nExtCenterLocal = nExtBox.getCenter(new THREE.Vector3()).applyMatrix4(kfInv);
  assert.ok(
    nIntCenterLocal.z > nExtCenterLocal.z + 0.03,
    `SA-09 interior stained glass (${nIntCenterLocal.z.toFixed(3)}) must sit strictly inward of exterior glazing (${nExtCenterLocal.z.toFixed(3)})`,
  );

  // 32 instanced dark timber pews arranged in 16 rows with a >= 1.8 m central aisle
  const pewSeats = interiorGrp.getObjectByName('saint_andrews_church_interior_pews_seats') as THREE.InstancedMesh;
  assert.equal(pewSeats.count, 32, 'SA-09 must instantiate 32 dark timber pews (16 rows x 2 blocks)');
  const m0 = new THREE.Matrix4();
  const m1 = new THREE.Matrix4();
  pewSeats.getMatrixAt(0, m0);
  pewSeats.getMatrixAt(1, m1);
  const p0 = new THREE.Vector3().setFromMatrixPosition(m0);
  const p1 = new THREE.Vector3().setFromMatrixPosition(m1);
  const pewW = 3.42;
  const aisleClearGap = Math.abs(p1.x - p0.x) - pewW;
  assert.ok(aisleClearGap >= 1.8, `SA-09 central aisle between pew blocks must be >= 1.8m, got ${aisleClearGap.toFixed(2)}m`);

  // 4 localized non-shadow-casting interior daylight fill lights
  const interiorLights: THREE.PointLight[] = [];
  interiorGrp.traverse((obj) => {
    if (obj instanceof THREE.PointLight) interiorLights.push(obj);
  });
  assert.equal(interiorLights.length, 4, `SA-09 must place 4 localized interior fill PointLights (got ${interiorLights.length})`);
  for (const l of interiorLights) {
    assert.equal(l.castShadow, false, 'SA-09 interior fill lights must stay non-shadow-casting for GPU safety');
    assert.ok(Number.isFinite(l.distance) && l.distance > 0 && l.distance <= 25, `SA-09 fill light ${l.name} distance must stay localized`);
  }

  // 6 interior preview camera presets strictly finite & inside nave bounds
  const camPresets = stAndrewsGroup.userData.interiorCameraPresets as Array<{
    id: string;
    position: { x: number; y: number; z: number };
    target: { x: number; y: number; z: number };
  }>;
  assert.equal(camPresets.length, 6, 'SA-09 must expose 6 interior preview camera presets');
  for (const cp of camPresets) {
    assert.ok(
      Number.isFinite(cp.position.x) &&
        Number.isFinite(cp.position.y) &&
        Number.isFinite(cp.position.z) &&
        cp.position.x > -8.455 &&
        cp.position.x < 1.305 &&
        cp.position.y > 0.35 &&
        cp.position.y < 16.7 &&
        cp.position.z < -0.72 &&
        cp.position.z > -36.63,
      `SA-09 camera preset ${cp.id} must lie strictly inside nave interior envelope`,
    );
  }

  // Zero duplicate mesh names & zero degenerate triangles inside interior
  const intNames = new Set<string>();
  let intDegTris = 0;
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const vab = new THREE.Vector3();
  const vac = new THREE.Vector3();
  const vcr = new THREE.Vector3();
  interiorGrp.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    assert.ok(obj.name && !intNames.has(obj.name), `SA-09 mesh name must be non-empty and unique: ${obj.name}`);
    intNames.add(obj.name);
    const g = obj.geometry;
    const pos = g.getAttribute('position');
    const idx = g.getIndex();
    const triCount = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      va.fromBufferAttribute(pos, idx ? idx.getX(t * 3) : t * 3);
      vb.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + 1) : t * 3 + 1);
      vc.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + 2) : t * 3 + 2);
      vab.subVectors(vb, va);
      vac.subVectors(vc, va);
      vcr.crossVectors(vab, vac);
      if (vcr.lengthSq() < 1e-12) intDegTris++;
    }
  });
  assert.equal(intDegTris, 0, `SA-09 interior must have zero degenerate triangles (got ${intDegTris})`);

  // SA-10: Interior–exterior integration seams, z-fighting removal, truss bearing, FrontSide overdraw, & 8 camera presets
  const measureLocalBox = (obj: THREE.Object3D): THREE.Box3 => {
    const m = obj as THREE.Mesh;
    const pos = m.geometry.getAttribute('position');
    const mat = new THREE.Matrix4().multiplyMatrices(kfInv, m.matrixWorld);
    const out = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) out.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(mat));
    return out;
  };
  const marbleBox = measureLocalBox(interiorGrp.getObjectByName('saint_andrews_church_interior_marble_floor')!);
  const vestBox = measureLocalBox(interiorGrp.getObjectByName('saint_andrews_church_interior_vestibule_floor')!);
  assert.ok(
    Math.abs(vestBox.min.z - marbleBox.max.z) < 0.005,
    `SA-10 vestibule marble floor must butt flush at main floor south edge (${vestBox.min.z.toFixed(3)} vs ${marbleBox.max.z.toFixed(3)}) with zero coplanar overlap`,
  );
  assert.ok(
    vestBox.max.z <= -0.01,
    `SA-10 vestibule floor must stay inside outer south aisle wall z=0.00 (got ${vestBox.max.z.toFixed(3)})`,
  );
  assert.ok(
    marbleBox.min.x <= -13.33 && marbleBox.max.x >= 6.18,
    `SA-10 main marble floor must seat cleanly into both outer aisle walls (got [${marbleBox.min.x.toFixed(3)}, ${marbleBox.max.x.toFixed(3)}])`,
  );

  // Verify interior-only stained-glass & rose daylight layers use FrontSide to avoid backside overdraw
  const northGlassMat = northIntGlass.material as THREE.MeshStandardMaterial;
  const roseWashMesh = interiorGrp.getObjectByName('saint_andrews_church_interior_rose_daylight') as THREE.Mesh;
  const roseWashMat = roseWashMesh.material as THREE.MeshStandardMaterial;
  assert.equal(northGlassMat.side, THREE.FrontSide, 'SA-10 interior sanctuary glass backing must be FrontSide');
  assert.equal(roseWashMat.side, THREE.FrontSide, 'SA-10 interior rose daylight wash must be FrontSide');

  // Verify all 9 hammerbeam trusses bear properly on stone corbels and anchor into nave walls/ridge
  const ridgeBeamBox = measureLocalBox(interiorGrp.getObjectByName('saint_andrews_church_interior_ridge_beam')!);
  for (let ti = 1; ti <= 9; ti++) {
    const corbelE = measureLocalBox(interiorGrp.getObjectByName(`saint_andrews_church_interior_truss_${ti}_corbel_e`)!);
    const postE = measureLocalBox(interiorGrp.getObjectByName(`saint_andrews_church_interior_truss_${ti}_post_e`)!);
    const hbE = measureLocalBox(interiorGrp.getObjectByName(`saint_andrews_church_interior_truss_${ti}_hammerbeam_e`)!);
    const kingPost = measureLocalBox(interiorGrp.getObjectByName(`saint_andrews_church_interior_truss_${ti}_king_post`)!);
    assert.ok(
      postE.min.y <= corbelE.max.y && postE.min.y >= corbelE.min.y,
      `SA-10 truss ${ti} wall post must bear inside stone corbel`,
    );
    assert.ok(
      hbE.max.x >= 1.305,
      `SA-10 truss ${ti} east hammerbeam must anchor into nave east wall (${hbE.max.x.toFixed(3)})`,
    );
    assert.ok(
      kingPost.max.y >= ridgeBeamBox.min.y + 0.05,
      `SA-10 truss ${ti} king post must tie into ridge beam (${kingPost.max.y.toFixed(3)} vs ${ridgeBeamBox.min.y.toFixed(3)})`,
    );
  }

  // Verify 8 reproducible SA-10 camera presets covering exterior, interior, and transition close-up
  const sa10Presets = stAndrewsGroup.userData.sa10CameraPresets as Array<{
    id: string;
    domain: 'exterior' | 'interior' | 'transition';
    position: { x: number; y: number; z: number };
    target: { x: number; y: number; z: number };
    fov: number;
  }>;
  assert.equal(sa10Presets.length, 8, 'SA-10 must expose 8 reproducible review camera presets');
  assert.equal(sa10Presets.filter((p) => p.domain === 'exterior').length, 4, 'SA-10 must include 4 exterior camera views');
  assert.equal(sa10Presets.filter((p) => p.domain === 'interior').length, 3, 'SA-10 must include 3 interior camera views');
  assert.equal(sa10Presets.filter((p) => p.domain === 'transition').length, 1, 'SA-10 must include 1 interior-exterior transition close-up');
  for (const cp of sa10Presets) {
    assert.ok(
      Number.isFinite(cp.position.x) &&
        Number.isFinite(cp.position.y) &&
        Number.isFinite(cp.position.z) &&
        Number.isFinite(cp.target.x) &&
        Number.isFinite(cp.target.y) &&
        Number.isFinite(cp.target.z) &&
        cp.fov >= 35 &&
        cp.fov <= 75,
      `SA-10 camera preset ${cp.id} must have finite coordinates and valid FOV`,
    );
  }

  // Footprint sanity: church stays within ~1.8m allowance (for buttress projections & apron) of OSM building bounds
  const stAndrewsOsm = ds.buildings.find((b) => b.osmId === 'way/782313857');
  assert.ok(stAndrewsOsm, 'way/782313857 present in Saddar dataset');
  const kirkMainBox = new THREE.Box3().setFromObject(stAndrewsGroup.getObjectByName('saint_andrews_church_frame')!);
  let osmMinX = Infinity, osmMaxX = -Infinity, osmMinZ = Infinity, osmMaxZ = -Infinity;
  for (const pt of stAndrewsOsm.footprintLocal) {
    osmMinX = Math.min(osmMinX, pt.x);
    osmMaxX = Math.max(osmMaxX, pt.x);
    osmMinZ = Math.min(osmMinZ, pt.z);
    osmMaxZ = Math.max(osmMaxZ, pt.z);
  }
  assert.ok(
    kirkMainBox.min.x >= osmMinX - 2.0 &&
      kirkMainBox.max.x <= osmMaxX + 2.0 &&
      kirkMainBox.min.z >= osmMinZ - 2.0 &&
      kirkMainBox.max.z <= osmMaxZ + 2.0,
    'SA-03 nave/aisle/buttress assembly must remain anchored tightly inside OSM way/782313857 bounds',
  );

  // Determinism & resource-ownership check on direct buildStAndrewsKirk() call
  const { buildStAndrewsKirk } = await import('./StAndrewsKirkBuilder');
  const directA = buildStAndrewsKirk(stAndrewsOsm, materials, false);
  const directB = buildStAndrewsKirk(stAndrewsOsm, materials, false);
  assert.ok(directA.geometries.length > 0, 'buildStAndrewsKirk must track owned BufferGeometries for disposal');
  assert.deepEqual(directA.axisFrame, directB.axisFrame, 'resolveStAndrewsAxisFrame must be deterministic');
  assert.deepEqual(directA.anchors, directB.anchors, 'SA-03 reserved anchors must be deterministic');
  directA.dispose();
  directB.dispose();
  const catGroup = builtLandmarks.group.getObjectByName('hero_st_patricks_cathedral');
  assert.ok(catGroup, 'St. Patricks Cathedral group exists');
  catGroup.updateMatrixWorld(true);
  const catBox = new THREE.Box3().setFromObject(catGroup);
  assert.ok(catBox.max.y >= 39.5, `Expected St. Patricks Cathedral twin spires >= 39.5m, got ${catBox.max.y.toFixed(2)}m`);
  const catFrame = catGroup.getObjectByName('st_patricks_cathedral_frame');
  assert.ok(catFrame, 'Cathedral local frame exists');
  const catWestDir = new THREE.Vector3(-1, 0, 0).applyQuaternion(catFrame.quaternion);
  const catToCtk = new THREE.Vector3(487.38 - 516.51, 0, 67.23 - 55.01).normalize();
  assert.ok(
    catWestDir.dot(catToCtk) > 0.98,
    `Cathedral West Facade must face WSW directly toward Christ the King Monument (dot=${catWestDir.dot(catToCtk).toFixed(3)})`,
  );

  // SP-01: Verify individual western tower groups remain unchanged & symmetrical, and crossing bellcote is subordinate
  const towerL = catGroup.getObjectByName('st_patricks_cathedral_tower_L');
  const towerR = catGroup.getObjectByName('st_patricks_cathedral_tower_R');
  const spireL = catGroup.getObjectByName('st_patricks_cathedral_spire_L');
  const spireR = catGroup.getObjectByName('st_patricks_cathedral_spire_R');
  assert.ok(towerL && towerR && spireL && spireR, 'Both main western tower groups and spires exist');

  const towerLBox = new THREE.Box3().setFromObject(towerL);
  const towerRBox = new THREE.Box3().setFromObject(towerR);
  assert.ok(
    towerLBox.max.y >= 38.4 && towerLBox.max.y <= 38.7,
    `Left tower spire top must remain unchanged near 38.55m (got ${towerLBox.max.y.toFixed(2)}m)`,
  );
  assert.ok(
    towerRBox.max.y >= 38.4 && towerRBox.max.y <= 38.7,
    `Right tower spire top must remain unchanged near 38.55m (got ${towerRBox.max.y.toFixed(2)}m)`,
  );
  assert.ok(
    Math.abs(towerLBox.max.y - towerRBox.max.y) < 0.05 &&
      Math.abs(towerL.position.x - towerR.position.x) < 0.01 &&
      Math.abs(towerL.position.z + towerR.position.z) < 0.01 &&
      Math.abs(Math.abs(towerL.position.z) - 4.81) < 0.05,
    `Main western towers must remain symmetrically placed around nave axis (L=${towerL.position.z.toFixed(2)}, R=${towerR.position.z.toFixed(2)})`,
  );

  const crossingGrp = catGroup.getObjectByName('st_patricks_cathedral_crossing_fleche');
  assert.ok(crossingGrp, 'Crossing bellcote group exists');
  for (const bellcotePart of [
    'st_patricks_cathedral_bellcote_curb',
    'st_patricks_cathedral_bellcote_cage',
    'st_patricks_crossing_bell',
    'st_patricks_cathedral_fleche_spire',
    'st_patricks_cathedral_bellcote_finial',
  ]) {
    assert.ok(crossingGrp.getObjectByName(bellcotePart), `Crossing bellcote includes ${bellcotePart}`);
  }
  const crossingBox = new THREE.Box3().setFromObject(crossingGrp);
  assert.ok(
    crossingBox.max.y < towerLBox.max.y - 6.0 && crossingBox.max.y < towerRBox.max.y - 6.0,
    `Crossing bellcote maxY (${crossingBox.max.y.toFixed(2)}m) must be clearly subordinate to main towers (${towerLBox.max.y.toFixed(2)}m / ${towerRBox.max.y.toFixed(2)}m)`,
  );
  assert.ok(
    crossingBox.max.y >= 29.5 && crossingBox.max.y <= 32.0,
    `Crossing bellcote overall height must match compact silhouette (~31.0m, got ${crossingBox.max.y.toFixed(2)}m)`,
  );
  assert.ok(
    Math.abs(crossingGrp.position.x - 36.5) < 0.05 && Math.abs(crossingGrp.position.z) < 0.05,
    `Crossing bellcote must remain centered at nave crossing (x=${crossingGrp.position.x.toFixed(2)}, z=${crossingGrp.position.z.toFixed(2)})`,
  );
  // Compute crossing bounding box directly in catFrame local space (avoids diagonal AABB inflation from world rotation)
  const crossingLocalBox = new THREE.Box3();
  const vTmp = new THREE.Vector3();
  crossingGrp.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const posAttr = obj.geometry.getAttribute('position');
      if (posAttr) {
        const objToCatFrame = crossingGrp.matrix.clone().multiply(obj.matrix);
        for (let i = 0; i < posAttr.count; i++) {
          vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(objToCatFrame);
          crossingLocalBox.expandByPoint(vTmp);
        }
      }
    }
  });
  const crossSpanX = crossingLocalBox.max.x - crossingLocalBox.min.x;
  const crossSpanZ = crossingLocalBox.max.z - crossingLocalBox.min.z;
  assert.ok(
    crossSpanX <= 3.1 && crossSpanZ <= 3.1,
    `Crossing bellcote eaves footprint must stay compact at nave crossing (${crossSpanX.toFixed(2)}m x ${crossSpanZ.toFixed(2)}m)`,
  );
  assert.ok(
    crossingBox.min.y >= 18.6,
    `Crossing bellcote base must stay strictly above roof eaves and interior crossing ceiling (minY=${crossingBox.min.y.toFixed(2)}m)`,
  );

  // Task 4: Verify walkable Cathedral interior replaces temp floor and vaults stay cleanly under roof ridge
  assert.equal(
    catGroup.getObjectByName('st_patricks_cathedral_temp_floor'),
    undefined,
    'Temporary dark sub-floor must be replaced by walkable marble floor',
  );
  for (const partName of [
    'st_patricks_cathedral_interior',
    'st_patricks_interior_marble_floor',
    'st_patricks_interior_nave_runner',
    'st_patricks_interior_blue_vaults',
    'st_patricks_interior_sky_vaults',
    'st_patricks_reredos_center_calvary_scene',
    'st_patricks_high_altar_frontal',
    'st_patricks_interior_teak_pews',
  ]) {
    assert.ok(catGroup.getObjectByName(partName), `Cathedral interior includes ${partName}`);
  }
  const blueVaults = catGroup.getObjectByName('st_patricks_interior_blue_vaults');
  assert.ok(blueVaults, 'Interior blue vaults mesh exists');
  const blueVaultBox = new THREE.Box3().setFromObject(blueVaults);
  assert.ok(
    blueVaultBox.max.y < 17.5,
    `Interior vaults must remain cleanly tucked below exterior roof ridge (maxY=${blueVaultBox.max.y.toFixed(2)}m)`,
  );
  assert.ok(
    crossingBox.min.y > blueVaultBox.max.y + 1.0,
    `Crossing bellcote base (${crossingBox.min.y.toFixed(2)}m) must not intersect interior crossing vaults (${blueVaultBox.max.y.toFixed(2)}m)`,
  );
  // Verify Monument to Christ the King (way/681523988) matches ~27.5m terraced podium, >= 16.8m obelisk height, and WSW orientation
  const ctkGroup = builtLandmarks.group.getObjectByName('hero_christ_the_king_monument');
  assert.ok(ctkGroup);
  ctkGroup.updateMatrixWorld(true);
  const ctkBox = new THREE.Box3().setFromObject(ctkGroup);
  assert.ok(ctkBox.max.y >= 16.8, `Expected Monument to Christ the King >= 16.8m, got ${ctkBox.max.y.toFixed(2)}m`);
  assert.ok(
    ctkBox.max.x - ctkBox.min.x >= 25.0 && ctkBox.max.z - ctkBox.min.z >= 25.0,
    `Expected Monument terraced podium >= 25m XZ, got ${(ctkBox.max.x - ctkBox.min.x).toFixed(1)}m x ${(ctkBox.max.z - ctkBox.min.z).toFixed(1)}m`,
  );
  for (const partName of [
    'ctk_grand_stairs',
    'ctk_upper_crypt_drum',
    'ctk_sanctuary_frieze',
    'ctk_colonnade',
    'ctk_obelisk',
    'ctk_statue_christ',
    'ctk_merged_balusters',
    'ctk_merged_urns',
    'ctk_crypt_oculus_rim_0',
  ]) {
    assert.ok(ctkGroup.getObjectByName(partName), `Monument includes ${partName}`);
  }
  const ctkOriented = ctkGroup.getObjectByName('ctk_oriented_root');
  assert.ok(ctkOriented, 'Monument oriented root exists');
  const ctkFrontDir = new THREE.Vector3(0, 0, 1).applyQuaternion(ctkOriented.quaternion);
  const toCathedral = new THREE.Vector3(516.51 - 487.38, 0, 55.01 - 67.23).normalize();
  assert.ok(
    ctkFrontDir.dot(toCathedral) < -0.95,
    `Monument front must face WSW away from Cathedral West Portal (dot=${ctkFrontDir.dot(toCathedral).toFixed(3)})`,
  );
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
    'way/737451254', // Jahangir Park Bird Aviary (JP-04C provisional)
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
  assert.ok(
    builtLandmarks.handledBuildingOsmIds.has('way/723895475'),
    'Overlapping OSM inner wing polygon for Empress View must be suppressed to avoid z-fighting',
  );
  const empressViewGroup = builtLandmarks.group.getObjectByName('hero_empress_view');
  assert.ok(empressViewGroup, 'Empress View tower group built');
  empressViewGroup.updateMatrixWorld(true);
  const evBox = new THREE.Box3().setFromObject(empressViewGroup);
  assert.ok(
    evBox.max.y >= 35.0,
    `Expected Empress View multi-story concrete tower >= 35m, got ${evBox.max.y.toFixed(2)}m`,
  );
  assert.equal(
    empressViewGroup.getObjectByName('empress_view_colonnade_screen'),
    undefined,
    'Empress View must not have colonial pointed-arch sandstone colonnade',
  );
  assert.ok(
    empressViewGroup.getObjectByName('empress_view_slab_0_0') &&
      empressViewGroup.getObjectByName('empress_view_vpier_0_0') &&
      empressViewGroup.getObjectByName('empress_view_parapet_0'),
    'Empress View features horizontal concrete slabs, vertical fin piers, and rooftop parapet',
  );

  // Task 5: Parish & School surrounding buildings + Cathedral uplights + curated night light anchors
  for (const parishId of ST_PATRICKS_PARISH_BUILDING_IDS) {
    assert.ok(
      builtLandmarks.handledBuildingOsmIds.has(parishId),
      `St. Patricks parish/school building ${parishId} must be handled`,
    );
  }
  for (const partName of [
    'hero_saint_josephs_convent_school',
    'saint_josephs_convent_school_merged_crimson_roof',
    'saint_josephs_convent_school_merged_sandstone',
    'saint_josephs_convent_school_merged_lanterns',
    'hero_saint_josephs_east_wing',
    'hero_cathedral_pastoral_hall',
    'cathedral_pastoral_hall_merged_green_verandah',
    'cathedral_pastoral_hall_merged_solar_steel',
    'hero_parish_rectory',
    'st_patricks_cathedral_uplight_housings',
    'st_patricks_cathedral_uplight_lenses',
  ]) {
    assert.ok(
      builtLandmarks.group.getObjectByName(partName),
      `Task 5 parish/lighting mesh ${partName} exists`,
    );
  }
  assert.ok(
    builtLandmarks.worldNightLightAnchors.length >= 12,
    `Expected >= 12 curated St. Patricks precinct night light anchors, got ${builtLandmarks.worldNightLightAnchors.length}`,
  );
  for (const anchor of builtLandmarks.worldNightLightAnchors) {
    assert.ok(
      Number.isFinite(anchor.x) &&
        Number.isFinite(anchor.y) &&
        Number.isFinite(anchor.z) &&
        Number.isFinite(anchor.maxIntensity) &&
        Number.isFinite(anchor.distance),
      'Curated night light anchor has finite coordinates and lighting parameters',
    );
  }

  assert.ok(assertNoNaNVertices(builtLandmarks.group) > 80);

  for (const g of builtEmpress.geometries) g.dispose();
  for (const m of builtEmpress.extraMaterials) m.dispose();
  for (const g of builtLandmarks.geometries) g.dispose();
});

test('sampleFountainArcPoint produces clean parabolic trajectories clearing outer bowl rims', () => {
  const pos = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const upperSpill = { azimuth: 0, r0: 0.78, y0: 3.33, rLand: 1.02, yLand: 2.45, gravityCoeff: 2.45 };

  sampleFountainArcPoint(upperSpill, 0, pos, tan);
  assert.ok(Math.abs(pos.x - 0.78) < 1e-5 && Math.abs(pos.y - 3.33) < 1e-5);

  // At outer lip radius r=0.84 (u = 0.25), spill stream must stay strictly above stone lip y=3.31
  sampleFountainArcPoint(upperSpill, 0.25, pos, tan);
  assert.ok(pos.x >= 0.83 && pos.y > 3.31, `Upper spill must clear stone lip (r=${pos.x.toFixed(3)}, y=${pos.y.toFixed(3)})`);

  sampleFountainArcPoint(upperSpill, 1, pos, tan);
  assert.ok(Math.abs(pos.x - 1.02) < 1e-5 && Math.abs(pos.y - 2.45) < 1e-5);
  assert.ok(Math.abs(tan.length() - 1) < 1e-4, 'Tangent vector is unit length');
});
