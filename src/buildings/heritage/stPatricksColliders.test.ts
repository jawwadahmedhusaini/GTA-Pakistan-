import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { CollisionWorld } from '../../physics/collisionWorld';
import {
  buildStPatricksColliders,
  resolveStPatricksCathedralFrame,
  sampleStPatricksCathedralElevation,
  ST_PATRICKS_DYNAMIC_COLLIDER_IDS,
} from './stPatricksColliders';
import { ST_PATRICKS_PARISH_BUILDING_IDS } from './StPatricksParishBuildingsBuilder';

function loadSaddarDataset(): ProcessedMapDataset {
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
}

test('Stage 1 (St. Patrick\'s): compound, cathedral, monument, and parish colliders align with clear walkways and toggleable gates/portals', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(compound, 'Expected St. Patrick\'s compound (way/681523987)');
  assert.ok(cathedral, 'Expected St. Patrick\'s Cathedral (way/681523986)');
  assert.ok(monument, 'Expected Christ the King Monument (way/681523988)');

  const parishBuildings = dataset.buildings.filter((b) => ST_PATRICKS_PARISH_BUILDING_IDS.has(b.osmId));
  const built = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings,
    roads: dataset.roads,
  });

  const world = new CollisionWorld();
  world.registerMany(built.colliders);

  // All dynamic gates & west/side/east portal doors exist and default to open (inactive)
  for (const id of Object.values(ST_PATRICKS_DYNAMIC_COLLIDER_IDS)) {
    const entry = world.get(id);
    assert.ok(entry, `Expected dynamic collider ${id}`);
    assert.equal(entry.active, false, `Dynamic collider ${id} should start open/inactive`);
  }

  // Should have 4 articulated gate specs (SW main, North, SE, NW garden)
  assert.equal(built.gates.length, 4, `Expected 4 compound/garden gate specs, got ${built.gates.length}`);

  // Walking straight down the central Cathedral nave aisle (west portal -> nave -> sanctuary front) must be unobstructed!
  const samples: Array<[string, { x: number; z: number }]> = [
    ['SW gate outside', built.anchors.swGateOutside],
    ['SW gate center', built.anchors.swGateCenter],
    ['Monument front', built.anchors.monumentFront],
    ['West portal outside', built.anchors.westPortalOutside],
    ['Nave center aisle', built.anchors.naveCenter],
    ['Sanctuary front', built.anchors.sanctuaryFront],
    ['NW garden gate', built.anchors.nwGardenGate],
    ['Grotto front', built.anchors.grottoFront],
    ['North gate outside', built.anchors.northGateOutside],
    ['SE gate outside', built.anchors.seGateOutside],
  ];
  for (const [label, pt] of samples) {
    const res = world.resolveCircle(pt.x, pt.z, 0.42);
    assert.equal(
      res.collidedIds.length,
      0,
      `Expected ${label} to be unobstructed, but collided with ${res.collidedIds.join(', ')}`,
    );
  }

  // When West Cathedral main portal door is closed (active), it genuinely blocks passage
  world.setColliderActive(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestMain, true);
  const closedPortal = world.get(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestMain)!;
  const blockedRes = world.resolveCircle(closedPortal.cx, closedPortal.cz, 0.42);
  assert.ok(
    blockedRes.collidedIds.includes(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestMain),
    'Closed West cathedral portal must block player passage',
  );

  // When SW main gate is closed (active), it genuinely blocks entry
  world.setColliderActive(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateSwMain, true);
  const closedGate = world.get(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateSwMain)!;
  const blockedGateRes = world.resolveCircle(closedGate.cx, closedGate.cz, 0.42);
  assert.ok(
    blockedGateRes.collidedIds.includes(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateSwMain),
    'Closed SW main gate must block player passage',
  );

  // Solid props (Grotto, Calvary Cross, Christ the King obelisk, High Altar) always block
  for (const solidId of [
    'col_stpat_lourdes_grotto',
    'col_stpat_calvary_cross',
    'col_stpat_ctk_obelisk_core',
    'col_stpat_high_altar',
    'col_stpat_pew_N_0',
    'col_stpat_pew_S_14',
  ]) {
    const c = world.get(solidId);
    assert.ok(c && c.active, `Expected active solid collider ${solidId}`);
    const hit = world.resolveCircle(c.cx, c.cz, 0.42);
    assert.ok(hit.collidedIds.includes(solidId), `Expected ${solidId} to block passage`);
  }

  // Parish building perimeter walls registered
  const parishWalls = built.colliders.filter((c) => c.id.startsWith('col_stpat_parish_'));
  assert.ok(parishWalls.length >= 24, `Expected >= 24 parish building wall colliders, got ${parishWalls.length}`);

  // Walkability & elevation through Sacristy Back Door -> Sanctuary archway & Grand Staircases -> Organ Loft
  const frame = resolveStPatricksCathedralFrame(cathedral, monument);
  assert.ok(frame, 'Expected StPatricksCathedralFrame');
  const toWorldPt = (lx: number, lz: number) => ({
    x: frame.westMidX + lx * frame.ux + lz * frame.sx,
    z: frame.westMidZ + lx * frame.uz + lz * frame.sz,
  });

  // 1) East Back Sacristy Door -> Sacristy interior -> South Sanctuary Archway (x=43.15, z=3.95) -> Sanctuary floor
  for (const [label, lx, lz] of [
    ['East Sacristy back threshold', 48.96, 4.91],
    ['East Sacristy interior', 45.6, 5.2],
    ['Sacristy-to-Sanctuary doorway', 43.15, 3.95],
    ['Sanctuary south steps', 43.15, 2.8],
  ] as Array<[string, number, number]>) {
    const pt = toWorldPt(lx, lz);
    const res = world.resolveCircle(pt.x, pt.z, 0.42);
    assert.equal(res.collidedIds.length, 0, `Expected ${label} clear, collided with ${res.collidedIds.join(', ')}`);
  }

  // 2) Walkable North Side-Aisle Grand Staircase climbs monotonically from 0.38m -> 4.30m -> 5.26m Organ Loft
  let curY = 0.38;
  for (const [lx, lz] of [
    [12.8, -4.78],
    [11.6, -4.78],
    [10.4, -4.78],
    [9.2, -4.78],
    [8.0, -4.78],
    [6.8, -4.78],
    [5.8, -4.78],
    [4.7, -4.78],
    [4.74, -3.72],
    [4.74, -3.02],
    [2.4, 0.0],
  ]) {
    const pt = toWorldPt(lx, lz);
    const res = world.resolveCircle(pt.x, pt.z, 0.36);
    assert.equal(
      res.collidedIds.length,
      0,
      `Expected Grand Stair path (${lx}, ${lz}) clear, collided with ${res.collidedIds.join(', ')}`,
    );
    const nextY = sampleStPatricksCathedralElevation(pt.x, pt.z, curY, frame);
    assert.ok(nextY >= curY - 0.01, `Expected monotonic stair climb at (${lx},${lz}): ${curY} -> ${nextY}`);
    curY = nextY;
  }
  assert.ok(Math.abs(curY - 5.26) < 0.02, `Expected Organ Loft balcony elevation ~5.26m, got ${curY}`);

  // 3) Ground walker entering West portal under Organ Loft or Side Door Bay 0 under upper stair stays at 0.38m floor
  const underLoftPt = toWorldPt(2.4, 0.0);
  const underLoftY = sampleStPatricksCathedralElevation(underLoftPt.x, underLoftPt.z, 0.38, frame);
  assert.ok(Math.abs(underLoftY - 0.38) < 0.01, `Expected ground walker under loft at 0.38m, got ${underLoftY}`);

  const underStairPt = toWorldPt(6.418, -4.78);
  const underStairY = sampleStPatricksCathedralElevation(underStairPt.x, underStairPt.z, 0.38, frame);
  assert.ok(Math.abs(underStairY - 0.38) < 0.01, `Expected ground walker at Side Door Bay 0 under stair at 0.38m, got ${underStairY}`);

  // 4) East Sacristy elevation transition steps cleanly 0 -> 0.38 -> 0.86 in Sanctuary
  const sacFloorPt = toWorldPt(44.5, 5.2);
  assert.ok(Math.abs(sampleStPatricksCathedralElevation(sacFloorPt.x, sacFloorPt.z, 0.38, frame) - 0.38) < 0.02);
  const sanctPt = toWorldPt(41.5, 0.0);
  assert.ok(Math.abs(sampleStPatricksCathedralElevation(sanctPt.x, sanctPt.z, 0.86, frame) - 0.86) < 0.02);
});
