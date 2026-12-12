import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProcessedMapDataset, ProcessedRoad } from '../../map/geospatialTypes';
import { resolveKarachiRoadSpec } from './roadSpecs';
import { solveKarachiStreetscape } from './roadGeometrySolver';

function makeRoad(
  osmId: string,
  highwayClass: string,
  pointsLocal: Array<{ x: number; z: number }>,
  opts: Partial<ProcessedRoad> = {},
): ProcessedRoad {
  return {
    osmId,
    name: opts.name ?? null,
    highwayClass,
    oneWay: opts.oneWay ?? false,
    lanes: opts.lanes ?? null,
    widthMeters: opts.widthMeters ?? null,
    widthKnown: opts.widthKnown ?? false,
    classificationComplete: true,
    lengthMeters: 50,
    geometryValid: true,
    rawCoordsWgs84: [],
    pointsLocal,
    centroidLocal: pointsLocal[0] ?? { x: 0, z: 0 },
    tags: {},
  };
}

function makeDataset(roads: ProcessedRoad[]): ProcessedMapDataset {
  return {
    metadata: {
      schemaVersion: 2,
      districtId: 'test',
      processedAt: '2026-01-01T00:00:00Z',
      sourceFormat: 'overpass-json',
      bboxWgs84: { south: 24.85, west: 67.02, north: 24.87, east: 67.04 },
      originWgs84: {
        name: 'Test',
        district: 'Saddar',
        lat: 24.86222,
        lon: 67.02968,
        utmZone: 42,
        hemisphere: 'N',
      },
      crs: 'EPSG:32642',
    },
    roads,
    buildings: [],
    landUse: [],
    landmarks: [],
    qualityReport: {
      generatedAt: '2026-01-01T00:00:00Z',
      districtId: 'test',
      summary: {
        totalRawElements: 0,
        totalRoads: roads.length,
        totalBuildings: 0,
        totalLandUse: 0,
        totalLandmarks: 0,
      },
      gaps: {
        missingBuildingHeights: 0,
        missingBuildingHeightPct: 0,
        missingBuildingFootprints: 0,
        missingRoadWidths: 0,
        missingRoadWidthPct: 0,
        incompleteRoadClassifications: 0,
        missingLandmarks: [],
        geometryErrors: 0,
        duplicateObjects: 0,
      },
      issues: [],
    },
  };
}

test('resolveKarachiRoadSpec calibrates dual carriageways, BRT busway, and priority elevation stacking', () => {
  const maJinnah = resolveKarachiRoadSpec(
    makeRoad('way/1', 'trunk', [{ x: 0, z: 0 }, { x: 0, z: 40 }], {
      name: 'M.A. Jinnah Road',
      lanes: 3,
      oneWay: true,
    }),
  );
  const newMaJinnah = resolveKarachiRoadSpec(
    makeRoad('way/2', 'primary', [{ x: 0, z: 0 }, { x: 0, z: 40 }], {
      name: 'New M.A. Jinnah Road',
      lanes: 2,
      oneWay: true,
    }),
  );
  const brt = resolveKarachiRoadSpec(
    makeRoad('way/3', 'busway', [{ x: 0, z: 0 }, { x: 0, z: 40 }], {
      name: 'Green Line BRT',
      lanes: 1,
      oneWay: true,
    }),
  );
  const lane = resolveKarachiRoadSpec(
    makeRoad('way/4', 'residential', [{ x: 0, z: 0 }, { x: 0, z: 40 }]),
  );

  // Paired 2-lane one-way carriageways (~7.77m apart) must stay <= 6.2m so central median remains clear
  assert.ok(newMaJinnah.carriagewayWidthMeters <= 6.2);
  assert.ok(maJinnah.carriagewayWidthMeters >= 8.5 && maJinnah.carriagewayWidthMeters <= 10.5);
  assert.equal(brt.surfaceKind, 'brt_busway');
  assert.ok(brt.asphaltY > maJinnah.asphaltY);
  assert.ok(maJinnah.asphaltY > newMaJinnah.asphaltY);
  assert.ok(newMaJinnah.asphaltY > lane.asphaltY);
});

test('solveKarachiStreetscape welds intersections, builds zebra crosswalks, and never generates NaN vertices', () => {
  const ds = makeDataset([
    // East-West Primary Dual Carriageways spaced 7.8m apart
    makeRoad(
      'way/eastbound',
      'primary',
      [
        { x: -40, z: 0 },
        { x: 0, z: 0 },
        { x: 40, z: 0 },
      ],
      { name: 'New M.A. Jinnah Rd', lanes: 2, oneWay: true },
    ),
    makeRoad(
      'way/westbound',
      'primary',
      [
        { x: 40, z: 7.8 },
        { x: 0, z: 7.8 },
        { x: -40, z: 7.8 },
      ],
      { name: 'New M.A. Jinnah Rd', lanes: 2, oneWay: true },
    ),
    // Intersecting North-South Secondary Street meeting at (0, 0)
    makeRoad(
      'way/cross',
      'secondary',
      [
        { x: 0, z: -35 },
        { x: 0, z: 0 },
      ],
      { name: 'Preedy Street', lanes: 2, oneWay: false },
    ),
    // Connected continuing segment to create junction at (0, 0)
    makeRoad(
      'way/cross2',
      'secondary',
      [
        { x: 0, z: 0 },
        { x: 0, z: 45 },
      ],
      { name: 'Preedy Street', lanes: 2, oneWay: false },
    ),
    // Green Line BRT corridor
    makeRoad(
      'way/brt',
      'busway',
      [
        { x: -30, z: -18 },
        { x: 30, z: -18 },
      ],
      { name: 'Green Line BRT', oneWay: true },
    ),
  ]);

  const result = solveKarachiStreetscape(ds);
  assert.equal(result.stats.totalRoadsProcessed, 5);
  assert.ok(result.stats.junctionCount >= 1);
  assert.ok(result.stats.crosswalkCount >= 1);
  assert.ok(result.stats.triangleCount > 100);
  assert.ok(result.tiles.length >= 1);

  const allBuckets = result.tiles.flatMap((t) => Object.values(t.buckets));
  for (const buf of allBuckets) {
    if (!buf) continue;
    assert.equal(buf.positions.length % 3, 0);
    assert.equal(buf.normals.length, buf.positions.length);
    assert.equal(buf.uvs.length, (buf.positions.length / 3) * 2);
    assert.equal(buf.indices.length % 3, 0);
    for (const v of buf.positions) {
      assert.ok(Number.isFinite(v), 'Expected finite vertex position');
    }
  }

  // Verify BRT, markings, sidewalks, and dual-carriageway central median buckets populated
  const hasBrt = result.tiles.some((t) => Boolean(t.buckets.brt_busway));
  const hasWhiteMarkings = result.tiles.some((t) => Boolean(t.buckets.markings_white));
  const hasYellowMarkings = result.tiles.some((t) => Boolean(t.buckets.markings_yellow));
  const hasSidewalks = result.tiles.some((t) => Boolean(t.buckets.sidewalk_paver));
  const hasMedianIsland = result.tiles.some((t) => Boolean(t.buckets.median_island));
  const hasPaintedKerb = result.tiles.some((t) => Boolean(t.buckets.kerb_painted));
  assert.ok(hasBrt && hasWhiteMarkings && hasYellowMarkings && hasSidewalks && hasMedianIsland && hasPaintedKerb);
});

test('solveKarachiStreetscape subdivides roads at 500m tile seams and clamps all geometry to playableBoundsLocal', () => {
  const bounds = { minX: -600, maxX: 600, minZ: -600, maxZ: 600 };
  const ds = makeDataset([
    // Spans tiles -1:0 ([-750, -250]), 0:0 ([-250, 250]), 1:0 ([250, 750])
    makeRoad(
      'way/long_artery',
      'primary',
      [
        { x: -600, z: -120 },
        { x: 600, z: 120 },
      ],
      { name: 'Spanning Corridor', lanes: 2, oneWay: false },
    ),
    // Near-boundary intersecting spur at (600, 120) should NOT trigger boundary crosswalk or out-of-bounds disc
    makeRoad(
      'way/border_spur',
      'secondary',
      [
        { x: 600, z: 0 },
        { x: 600, z: 120 },
      ],
      { name: 'Border Spur', lanes: 2, oneWay: false },
    ),
  ]);
  ds.metadata.playableBoundsLocal = bounds;

  const result = solveKarachiStreetscape(ds);
  assert.ok(result.tiles.length >= 3, 'Expected multi-tile road subdivision across 500m seams');

  for (const tile of result.tiles) {
    const tileMinX = tile.tileX - 250;
    const tileMaxX = tile.tileX + 250;
    const tileMinZ = tile.tileZ - 250;
    const tileMaxZ = tile.tileZ + 250;

    for (const [bucketName, buf] of Object.entries(tile.buckets)) {
      if (!buf) continue;
      for (let i = 0; i < buf.positions.length; i += 3) {
        const vx = buf.positions[i];
        const vz = buf.positions[i + 2];
        // Strictly within playable bounds
        assert.ok(
          vx >= bounds.minX - 1e-4 &&
            vx <= bounds.maxX + 1e-4 &&
            vz >= bounds.minZ - 1e-4 &&
            vz <= bounds.maxZ + 1e-4,
          `Vertex (${vx}, ${vz}) in ${tile.tileKey}/${bucketName} leaked outside playable bounds`,
        );
        // Subdivided carriageway stays inside tile + half-width tolerance (not spanning full -600..+600 into one tile)
        if (bucketName === 'arterial_asphalt' || bucketName === 'secondary_asphalt') {
          assert.ok(
            vx >= tileMinX - 12 &&
              vx <= tileMaxX + 12 &&
              vz >= tileMinZ - 12 &&
              vz <= tileMaxZ + 12,
            `Road vertex (${vx}, ${vz}) in tile ${tile.tileKey} crossed outside tile envelope`,
          );
        }
      }
    }
  }

  for (const light of result.furniture.streetLights) {
    assert.ok(
      light.x >= bounds.minX &&
        light.x <= bounds.maxX &&
        light.z >= bounds.minZ &&
        light.z <= bounds.maxZ,
    );
  }
});
