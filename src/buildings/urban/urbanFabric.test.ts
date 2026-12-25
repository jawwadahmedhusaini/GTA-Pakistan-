import assert from 'node:assert/strict';
import test from 'node:test';
import { MapCacheService } from '../../../server/mapCacheService';
import { SADDAR_MAP_CONFIG } from '../../config/mapConfig';
import { classifyBuildingCategory } from '../../map/buildingCategoryClassifier';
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
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'muslim' },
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
      category: 'church',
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

test('SP-11: classifyBuildingCategory and classifyKarachiBuilding reconcile worship religions consistently without defaulting unknown worship to mosque', () => {
  const cases: Array<{
    label: string;
    osmId?: string;
    name?: string | null;
    tags: Record<string, string>;
    expectedCategory: string;
    expectedTypology: string;
  }> = [
    {
      label: 'Christian worship',
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'christian' },
      expectedCategory: 'church',
      expectedTypology: 'civic_institutional',
    },
    {
      label: "St. Patrick's Cathedral OSM tags",
      osmId: 'way/681523986',
      name: "St. Patrick's Cathedral",
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'christian', name: "St. Patrick's Cathedral" },
      expectedCategory: 'church',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Muslim worship',
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'muslim' },
      expectedCategory: 'mosque',
      expectedTypology: 'neighborhood_mosque',
    },
    {
      label: 'Jewish synagogue',
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'jewish' },
      expectedCategory: 'synagogue',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Hindu temple',
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'hindu' },
      expectedCategory: 'hindu_temple',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Buddhist temple',
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'buddhist' },
      expectedCategory: 'buddhist_temple',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Sikh gurdwara',
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'sikh' },
      expectedCategory: 'gurdwara',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Missing religion',
      tags: { building: 'yes', amenity: 'place_of_worship' },
      expectedCategory: 'place_of_worship',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Unrecognized religion',
      tags: { building: 'yes', amenity: 'place_of_worship', religion: 'solarian_order' },
      expectedCategory: 'place_of_worship',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'building=church with amenity=place_of_worship',
      tags: { building: 'church', amenity: 'place_of_worship' },
      expectedCategory: 'church',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Conflicting religion=christian + building=mosque',
      tags: { building: 'mosque', amenity: 'place_of_worship', religion: 'christian' },
      expectedCategory: 'church',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Conflicting religion=muslim + building=church',
      tags: { building: 'church', amenity: 'place_of_worship', religion: 'muslim' },
      expectedCategory: 'mosque',
      expectedTypology: 'neighborhood_mosque',
    },
    {
      label: 'Ordinary school stays civic_institutional even with religion tag',
      tags: { building: 'school', amenity: 'school', religion: 'christian' },
      expectedCategory: 'school',
      expectedTypology: 'civic_institutional',
    },
    {
      label: 'Ordinary residential house unchanged',
      tags: { building: 'house' },
      expectedCategory: 'residential_house',
      expectedTypology: 'residential_walkup',
    },
    {
      label: 'Ordinary industrial warehouse unchanged',
      tags: { building: 'warehouse' },
      expectedCategory: 'warehouse',
      expectedTypology: 'workshop_industrial',
    },
    {
      label: 'Ordinary apartment block unchanged',
      tags: { building: 'apartments' },
      expectedCategory: 'modern_apartment',
      expectedTypology: 'karachi_midrise_apartment',
    },
    {
      label: 'Ordinary commercial plaza unchanged',
      tags: { building: 'commercial', 'building:levels': '8' },
      expectedCategory: 'commercial',
      expectedTypology: 'modern_commercial_plaza',
    },
  ];

  for (const tc of cases) {
    const category = classifyBuildingCategory(tc.tags);
    assert.equal(category, tc.expectedCategory, `${tc.label}: unexpected category`);

    const parsedLevels = tc.tags['building:levels'] ? Number(tc.tags['building:levels']) : null;
    const urban = classifyKarachiBuilding(
      makeRectBuilding({
        osmId: tc.osmId ?? `way/sp11_${tc.label}`,
        name: tc.name ?? null,
        category,
        levels: parsedLevels,
        heightKnown: parsedLevels !== null,
        tags: tc.tags,
      }),
    );
    assert.ok(urban, `${tc.label}: expected ClassifiedUrbanBuilding`);
    assert.equal(urban.typology, tc.expectedTypology, `${tc.label}: unexpected urban typology`);

    if (tc.expectedCategory !== 'mosque') {
      assert.notEqual(urban.typology, 'neighborhood_mosque', `${tc.label}: non-mosque must not use mosque typology`);
      assert.notEqual(urban.wallMaterialKey, 'mosqueIvory', `${tc.label}: non-mosque must not use mosque ivory material`);
    }
  }
});
