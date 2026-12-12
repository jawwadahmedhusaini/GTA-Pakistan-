import assert from 'node:assert/strict';
import test from 'node:test';
import { MapCacheService } from '../../../server/mapCacheService';
import { SADDAR_MAP_CONFIG } from '../../config/mapConfig';
import type { ProcessedBuilding } from '../../map/geospatialTypes';
import { classifyKarachiBuilding } from './karachiBuildingClassifier';
import { solveSaddarUrbanFabric } from './UrbanFabricGeometrySolver';

function makeRectBuilding(overrides: Partial<ProcessedBuilding>): ProcessedBuilding {
  return {
    osmId: 'way/999001',
    name: null,
    category: 'unspecified_building',
    heightMeters: null,
    levels: null,
    heightKnown: false,
    areaSqMeters: 320,
    geometryValid: true,
    rawRingWgs84: [],
    footprintLocal: [
      { x: -10, z: -8 },
      { x: 10, z: -8 },
      { x: 10, z: 8 },
      { x: -10, z: 8 },
    ],
    centroidLocal: { x: 0, z: 0 },
    tags: { building: 'yes' },
    ...overrides,
  };
}

test('classifyKarachiBuilding distinguishes typologies, skips building=no, and flags estimated heights', () => {
  const skipped = classifyKarachiBuilding(
    makeRectBuilding({ osmId: 'way/1', tags: { building: 'no' } }),
  );
  assert.equal(skipped, null);

  const mosque = classifyKarachiBuilding(
    makeRectBuilding({
      osmId: 'way/2',
      category: 'mosque',
      name: 'Jamia Masjid Saddar',
      tags: { building: 'yes', amenity: 'place_of_worship' },
    }),
  );
  assert.ok(mosque);
  assert.equal(mosque.typology, 'neighborhood_mosque');
  assert.equal(mosque.estimated, true);
  assert.equal(mosque.heightSource, 'typology_estimated');

  const taggedPlaza = classifyKarachiBuilding(
    makeRectBuilding({
      osmId: 'way/3',
      category: 'commercial',
      levels: 8,
      heightKnown: true,
      areaSqMeters: 1600,
      tags: { building: 'commercial', 'building:levels': '8' },
    }),
  );
  assert.ok(taggedPlaza);
  assert.equal(taggedPlaza.typology, 'modern_commercial_plaza');
  assert.equal(taggedPlaza.estimated, false);
  assert.equal(taggedPlaza.heightSource, 'osm_levels');
  assert.equal(taggedPlaza.floors, 8);
  assert.equal(taggedPlaza.windowStyle, 'ribbon_modern');

  const church = classifyKarachiBuilding(
    makeRectBuilding({
      osmId: 'way/4',
      category: 'mosque',
      name: 'Brooks Memorial Church',
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'christian' },
    }),
  );
  assert.ok(church);
  assert.equal(church.typology, 'civic_institutional');

  const walkup = classifyKarachiBuilding(
    makeRectBuilding({
      osmId: 'way/5',
      category: 'unspecified_building',
      areaSqMeters: 210,
      tags: { building: 'house' },
    }),
  );
  assert.ok(walkup);
  assert.equal(walkup.typology, 'residential_walkup');
  assert.equal(walkup.hasExteriorStaircase, true);
});

test('solveSaddarUrbanFabric builds 10-archetype articulated 3D urban tiles across cached Saddar dataset cleanly', async () => {
  const ds = await new MapCacheService().getProcessedDataset(
    SADDAR_MAP_CONFIG.districtId,
  );
  assert.ok(ds, 'Cached Saddar processed dataset is available');

  const excludedHeroIds = new Set<string>([
    'relation/9463320', // Empress Market
    'way/681523986', // St. Patrick's Cathedral
    'way/782313857', // St. Andrew's Church
    'way/354298947', // Rainbow Centre
    'way/724176557', // Gadhially Building
  ]);

  const result = solveSaddarUrbanFabric(ds, excludedHeroIds, 250);
  assert.ok(
    result.stats.totalUrbanBuildings > 2650,
    `Expected > 2650 urban fabric buildings, got ${result.stats.totalUrbanBuildings}`,
  );
  assert.ok(result.tiles.length >= 20, 'Buildings organized across 250m tiles');
  assert.ok(result.stats.typologyEstimatedCount > 2400);
  assert.ok(result.stats.osmVerifiedCount > 100);
  assert.equal(result.metadataByOsmId.has('relation/9463320'), false);

  const expectedArchetypes = [
    'historic_saddar_commercial',
    'colonial_era_commercial',
    'traditional_mixed_use',
    'residential_walkup',
    'karachi_midrise_apartment',
    'modern_commercial_plaza',
    'market_shopping_building',
    'civic_institutional',
    'workshop_industrial',
    'neighborhood_mosque',
  ];
  for (const arch of expectedArchetypes) {
    assert.ok(
      (result.stats.typologyCounts[arch] ?? 0) > 0,
      `Expected > 0 buildings for archetype ${arch}, counts=${JSON.stringify(result.stats.typologyCounts)}`,
    );
  }

  const bounds = ds.metadata.playableBoundsLocal!;
  for (const tile of result.tiles) {
    for (const [bucketName, buffer] of Object.entries(tile.buckets)) {
      if (!buffer) continue;
      assert.equal(buffer.positions.length % 3, 0);
      assert.equal(buffer.normals.length, buffer.positions.length);
      assert.equal(buffer.colors.length, buffer.positions.length);
      assert.equal(buffer.uvs.length, (buffer.positions.length / 3) * 2);
      assert.equal(buffer.indices.length % 3, 0);

      for (let i = 0; i < buffer.positions.length; i += 3) {
        const vx = buffer.positions[i];
        const vy = buffer.positions[i + 1];
        const vz = buffer.positions[i + 2];
        assert.ok(
          Number.isFinite(vx) && Number.isFinite(vy) && Number.isFinite(vz),
          `Non-finite position in tile ${tile.tileKey} bucket ${bucketName}`,
        );
        assert.ok(
          vx >= bounds.minX - 1e-3 &&
            vx <= bounds.maxX + 1e-3 &&
            vz >= bounds.minZ - 1e-3 &&
            vz <= bounds.maxZ + 1e-3,
          `Urban fabric vertex (${vx}, ${vz}) in ${tile.tileKey}/${bucketName} leaked outside playable bounds ${JSON.stringify(bounds)}`,
        );
      }
      const vertexCount = buffer.positions.length / 3;
      for (let i = 0; i < buffer.indices.length; i++) {
        assert.ok(
          buffer.indices[i] < vertexCount,
          `Out-of-bounds index in tile ${tile.tileKey} bucket ${bucketName}`,
        );
      }
    }
  }
});
