import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyWorshipTags } from './buildingCategoryClassifier';
import { classifyBuildingCategory, processGeospatialSource } from './geospatialProcessor';

test('processGeospatialSource parses Overpass JSON, projects to UTM 42N, and audits gaps honestly', () => {
  const sampleOverpass = JSON.stringify({
    elements: [
      // M.A. Jinnah Road (known width)
      { type: 'node', id: 1, lat: 24.8620, lon: 67.0285 },
      { type: 'node', id: 2, lat: 24.8625, lon: 67.0305 },
      {
        type: 'way',
        id: 101,
        nodes: [1, 2],
        tags: { highway: 'primary', name: 'M.A. Jinnah Road', width: '18 m', oneway: 'yes' },
      },
      // Side street missing width & using custom highway classification
      { type: 'node', id: 3, lat: 24.8615, lon: 67.0290 },
      { type: 'node', id: 4, lat: 24.8618, lon: 67.0294 },
      {
        type: 'way',
        id: 102,
        nodes: [3, 4],
        tags: { highway: 'bazaar_alley', name: 'Bohri Lane' },
      },
      // Empress Market building with explicit height
      { type: 'node', id: 10, lat: 24.8621, lon: 67.0295 },
      { type: 'node', id: 11, lat: 24.8621, lon: 67.0299 },
      { type: 'node', id: 12, lat: 24.8624, lon: 67.0299 },
      { type: 'node', id: 13, lat: 24.8624, lon: 67.0295 },
      {
        type: 'way',
        id: 201,
        nodes: [10, 11, 12, 13, 10],
        tags: { building: 'commercial', name: 'Empress Market', historic: 'monument', height: '19m' },
      },
      // Building missing height & levels
      { type: 'node', id: 20, lat: 24.8610, lon: 67.0295 },
      { type: 'node', id: 21, lat: 24.8610, lon: 67.0297 },
      { type: 'node', id: 22, lat: 24.8612, lon: 67.0297 },
      { type: 'node', id: 23, lat: 24.8612, lon: 67.0295 },
      {
        type: 'way',
        id: 202,
        nodes: [20, 21, 22, 23, 20],
        tags: { building: 'yes' },
      },
      // Point-only building missing polygon footprint
      {
        type: 'node',
        id: 30,
        lat: 24.8619,
        lon: 67.0301,
        tags: { building: 'shop', name: 'Corner Bakery' },
      },
      // Duplicate way/202
      {
        type: 'way',
        id: 202,
        nodes: [20, 21, 22, 23, 20],
        tags: { building: 'yes' },
      },
      // Multipolygon park relation stitched from two outer ways
      { type: 'node', id: 40, lat: 24.8630, lon: 67.0280 },
      { type: 'node', id: 41, lat: 24.8630, lon: 67.0285 },
      { type: 'node', id: 42, lat: 24.8634, lon: 67.0285 },
      { type: 'node', id: 43, lat: 24.8634, lon: 67.0280 },
      { type: 'way', id: 301, nodes: [40, 41, 42] },
      { type: 'way', id: 302, nodes: [42, 43, 40] },
      {
        type: 'relation',
        id: 401,
        members: [
          { type: 'way', ref: 301, role: 'outer' },
          { type: 'way', ref: 302, role: 'outer' },
        ],
        tags: { type: 'multipolygon', leisure: 'park', name: 'Jahangir Park' },
      },
    ],
  });

  const result = processGeospatialSource(sampleOverpass, 'overpass-json');
  assert.equal(result.metadata.crs, 'EPSG:32642');
  assert.equal(result.roads.length, 2);
  assert.equal(result.buildings.length, 2);
  assert.equal(result.landUse.length, 1);

  const maJinnah = result.roads.find((r) => r.osmId === 'way/101');
  assert.ok(maJinnah);
  assert.equal(maJinnah.widthKnown, true);
  assert.equal(maJinnah.widthMeters, 18);
  assert.equal(maJinnah.rawCoordsWgs84.length, 2);

  const bohrilane = result.roads.find((r) => r.osmId === 'way/102');
  assert.ok(bohrilane);
  assert.equal(bohrilane.widthKnown, false);
  assert.equal(bohrilane.widthMeters, null);
  assert.equal(bohrilane.classificationComplete, false);

  const unnamedBuilding = result.buildings.find((b) => b.osmId === 'way/202');
  assert.ok(unnamedBuilding);
  assert.equal(unnamedBuilding.heightKnown, false);
  assert.equal(unnamedBuilding.heightMeters, null);
  assert.equal(unnamedBuilding.levels, null);

  const park = result.landUse[0];
  assert.equal(park.osmId, 'relation/401');
  assert.equal(park.category, 'park');
  assert.equal(park.isClosedPolygon, true);

  assert.equal(result.qualityReport.gaps.missingBuildingHeights, 1);
  assert.equal(result.qualityReport.gaps.missingBuildingFootprints, 1);
  assert.equal(result.qualityReport.gaps.missingRoadWidths, 1);
  assert.equal(result.qualityReport.gaps.incompleteRoadClassifications, 1);
  assert.equal(result.qualityReport.gaps.duplicateObjects, 1);
  assert.ok(
    !result.qualityReport.gaps.missingLandmarks.includes('Empress Market'),
  );
});

test('processGeospatialSource parses OSM XML and detects self-intersecting footprints', () => {
  const sampleOsmXml = `<?xml version="1.0" encoding="UTF-8"?>
<osm version="0.6">
  <node id="1" lat="24.8620" lon="67.0290"/>
  <node id="2" lat="24.8620" lon="67.0294"/>
  <node id="3" lat="24.8624" lon="67.0290"/>
  <node id="4" lat="24.8624" lon="67.0294"/>
  <way id="55">
    <nd ref="1"/>
    <nd ref="4"/>
    <nd ref="2"/>
    <nd ref="3"/>
    <nd ref="1"/>
    <tag k="building" v="commercial"/>
    <tag k="name" v="Bowtie &amp; Plaza"/>
    <tag k="building:levels" v="4"/>
  </way>
</osm>`;

  const result = processGeospatialSource(sampleOsmXml, 'osm-xml');
  assert.equal(result.buildings.length, 1);
  assert.equal(result.buildings[0].name, 'Bowtie & Plaza');
  assert.equal(result.buildings[0].levels, 4);
  assert.equal(result.buildings[0].heightKnown, true);
  assert.equal(result.buildings[0].geometryValid, false);
  assert.equal(result.qualityReport.gaps.geometryErrors, 1);
});

test('processGeospatialSource parses GeoJSON FeatureCollection accurately', () => {
  const geojson = JSON.stringify({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 'node/9001',
        properties: { name: 'Regal Chowk', place: 'square' },
        geometry: { type: 'Point', coordinates: [67.0273, 24.8602] },
      },
      {
        type: 'Feature',
        id: 'way/9002',
        properties: { highway: 'secondary', name: 'Preedy Street', width: '14' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [67.0265, 24.8595],
            [67.0285, 24.8615],
          ],
        },
      },
    ],
  });

  const result = processGeospatialSource(geojson, 'geojson');
  assert.equal(result.landmarks.length, 1);
  assert.equal(result.landmarks[0].osmId, 'node/9001');
  assert.equal(result.roads.length, 1);
  assert.equal(result.roads[0].widthMeters, 14);
  assert.equal(result.roads[0].widthKnown, true);
  assert.ok(result.roads[0].lengthMeters > 200);
});

test('processGeospatialSource preserves multipolygon inner courtyard rings and subtracts hole area', () => {
  const sampleCourtyard = JSON.stringify({
    elements: [
      { type: 'node', id: 1, lat: 24.8620, lon: 67.0294 },
      { type: 'node', id: 2, lat: 24.8620, lon: 67.0300 },
      { type: 'node', id: 3, lat: 24.8626, lon: 67.0300 },
      { type: 'node', id: 4, lat: 24.8626, lon: 67.0294 },
      { type: 'node', id: 5, lat: 24.8622, lon: 67.0296 },
      { type: 'node', id: 6, lat: 24.8622, lon: 67.0298 },
      { type: 'node', id: 7, lat: 24.8624, lon: 67.0298 },
      { type: 'node', id: 8, lat: 24.8624, lon: 67.0296 },
      { type: 'way', id: 501, nodes: [1, 2, 3, 4, 1] },
      { type: 'way', id: 502, nodes: [5, 6, 7, 8, 5] },
      {
        type: 'relation',
        id: 9463320,
        members: [
          { type: 'way', ref: 501, role: 'outer' },
          { type: 'way', ref: 502, role: 'inner' },
        ],
        tags: { type: 'multipolygon', building: 'yes', name: 'Empress Market' },
      },
    ],
  });

  const result = processGeospatialSource(sampleCourtyard, 'overpass-json');
  assert.equal(result.metadata.schemaVersion, 3);
  assert.equal(result.buildings.length, 1);
  const empress = result.buildings[0];
  assert.equal(empress.osmId, 'relation/9463320');
  assert.ok(empress.innerRingsLocal && empress.innerRingsLocal.length === 1);
  assert.ok(empress.innerRingsLocal[0].length === 5);
  assert.ok(empress.areaSqMeters > 1500 && empress.areaSqMeters < 4500);
});

test('processGeospatialSource drops exterior geometry, splits re-entering roads without shortcutting, and preserves unclipped OSM provenance', () => {
  const bbox = { south: 24.860, west: 67.028, north: 24.864, east: 67.031 };
  const sample = JSON.stringify({
    elements: [
      // Road completely east of bbox.east (67.031)
      { type: 'node', id: 1, lat: 24.861, lon: 67.033 },
      { type: 'node', id: 2, lat: 24.863, lon: 67.034 },
      { type: 'way', id: 700, nodes: [1, 2], tags: { highway: 'residential', name: 'Exterior Lane' } },

      // Road exiting east boundary and re-entering further north -> must split into #part1 and #part2
      { type: 'node', id: 3, lat: 24.8610, lon: 67.0295 },
      { type: 'node', id: 4, lat: 24.8610, lon: 67.0320 },
      { type: 'node', id: 5, lat: 24.8630, lon: 67.0320 },
      { type: 'node', id: 6, lat: 24.8630, lon: 67.0295 },
      { type: 'way', id: 701, nodes: [3, 4, 5, 6], tags: { highway: 'primary', name: 'Loop Corridor' } },

      // Building completely outside bbox
      { type: 'node', id: 10, lat: 24.866, lon: 67.033 },
      { type: 'node', id: 11, lat: 24.866, lon: 67.034 },
      { type: 'node', id: 12, lat: 24.867, lon: 67.034 },
      { type: 'node', id: 13, lat: 24.867, lon: 67.033 },
      { type: 'way', id: 702, nodes: [10, 11, 12, 13, 10], tags: { building: 'yes' } },

      // Building straddling west boundary (west = 67.028)
      { type: 'node', id: 20, lat: 24.8615, lon: 67.0272 },
      { type: 'node', id: 21, lat: 24.8615, lon: 67.0288 },
      { type: 'node', id: 22, lat: 24.8625, lon: 67.0288 },
      { type: 'node', id: 23, lat: 24.8625, lon: 67.0272 },
      { type: 'way', id: 703, nodes: [20, 21, 22, 23, 20], tags: { building: 'commercial', name: 'Border Plaza' } },

      // Courtyard building straddling north boundary (north = 24.864) with courtyard also straddling north
      { type: 'node', id: 30, lat: 24.8634, lon: 67.0288 },
      { type: 'node', id: 31, lat: 24.8634, lon: 67.0302 },
      { type: 'node', id: 32, lat: 24.8646, lon: 67.0302 },
      { type: 'node', id: 33, lat: 24.8646, lon: 67.0288 },
      { type: 'node', id: 34, lat: 24.8636, lon: 67.0292 },
      { type: 'node', id: 35, lat: 24.8636, lon: 67.0298 },
      { type: 'node', id: 36, lat: 24.8642, lon: 67.0298 },
      { type: 'node', id: 37, lat: 24.8642, lon: 67.0292 },
      { type: 'way', id: 704, nodes: [30, 31, 32, 33, 30] },
      { type: 'way', id: 705, nodes: [34, 35, 36, 37, 34] },
      {
        type: 'relation',
        id: 706,
        members: [
          { type: 'way', ref: 704, role: 'outer' },
          { type: 'way', ref: 705, role: 'inner' },
        ],
        tags: { type: 'multipolygon', building: 'apartments', name: 'Border Courtyard' },
      },

      // Point landmark outside bbox (dropped) and inside bbox (kept)
      { type: 'node', id: 40, lat: 24.850, lon: 67.020, tags: { amenity: 'hospital', name: 'Far Clinic' } },
      { type: 'node', id: 41, lat: 24.862, lon: 67.029, tags: { amenity: 'hospital', name: 'Local Clinic' } },
    ],
  });

  const result = processGeospatialSource(sample, 'overpass-json', { bboxWgs84: bbox });
  const bounds = result.metadata.playableBoundsLocal;
  assert.ok(bounds);

  // Exterior road dropped, re-entering road split cleanly into 2 connected pieces
  assert.equal(result.roads.some((r) => r.osmId === 'way/700'), false);
  const parts = result.roads.filter((r) => r.sourceOsmId === 'way/701');
  assert.equal(parts.length, 2);
  assert.deepEqual(parts.map((p) => p.osmId).sort(), ['way/701#part1', 'way/701#part2']);
  assert.equal(parts[0].rawCoordsWgs84.length, 4); // Original unclipped coordinates preserved
  for (const part of parts) {
    assert.equal(part.clippedToBounds, true);
    for (const pt of part.pointsLocal) {
      assert.ok(pt.x >= bounds.minX - 1e-4 && pt.x <= bounds.maxX + 1e-4);
      assert.ok(pt.z >= bounds.minZ - 1e-4 && pt.z <= bounds.maxZ + 1e-4);
    }
  }

  // Border plaza clipped, original 5-vertex ring preserved
  assert.equal(result.buildings.some((b) => b.osmId === 'way/702'), false);
  const plaza = result.buildings.find((b) => b.osmId === 'way/703');
  assert.ok(plaza);
  assert.equal(plaza.clippedToBounds, true);
  assert.equal(plaza.geometryValid, true);
  assert.equal(plaza.rawRingWgs84.length, 5);
  assert.ok(plaza.areaSqMeters > 4000 && plaza.areaSqMeters < 12000);
  for (const pt of plaza.footprintLocal) {
    assert.ok(pt.x >= bounds.minX - 1e-4 && pt.x <= bounds.maxX + 1e-4);
  }

  // Courtyard hole preserved cleanly inside clipped outer boundary
  const courtyard = result.buildings.find((b) => b.osmId === 'relation/706');
  assert.ok(courtyard);
  assert.equal(courtyard.clippedToBounds, true);
  assert.equal(courtyard.geometryValid, true);
  assert.ok(courtyard.innerRingsLocal && courtyard.innerRingsLocal.length === 1);
  assert.ok(courtyard.innerRingsWgs84 && courtyard.innerRingsWgs84.length === 1);
  for (const holePt of courtyard.innerRingsLocal[0]) {
    assert.ok(holePt.z >= bounds.minZ + 0.04, 'Clipped inner courtyard maintains clearance inside clip boundary');
  }

  // Point landmarks filtered cleanly
  assert.equal(result.landmarks.length, 1);
  assert.equal(result.landmarks[0].name, 'Local Clinic');
  assert.equal(result.qualityReport.clipping?.roadsDroppedOutside, 1);
  assert.equal(result.qualityReport.clipping?.roadsSplitParts, 2);
  assert.equal(result.qualityReport.clipping?.buildingsDroppedOutside, 1);
  assert.equal(result.qualityReport.clipping?.buildingsClipped, 2);
});

test('cached Karachi Saddar dataset strictly clips all processed geometry inside 2 km x 2 km playable bounds', async () => {
  const { MapCacheService } = await import('../../server/mapCacheService');
  const ds = await new MapCacheService().getProcessedDataset('karachi-saddar-v1');
  assert.ok(ds, 'Expected Saddar dataset from cache');
  assert.equal(ds.metadata.schemaVersion, 3);
  const bounds = ds.metadata.playableBoundsLocal;
  assert.ok(bounds);
  assert.ok(bounds.minX >= -1000 && bounds.maxX <= 1000);
  assert.ok(bounds.minZ >= -1000 && bounds.maxZ <= 1000);

  const checkPt = (x: number, z: number, label: string) => {
    assert.ok(
      x >= bounds.minX - 1e-4 &&
        x <= bounds.maxX + 1e-4 &&
        z >= bounds.minZ - 1e-4 &&
        z <= bounds.maxZ + 1e-4,
      `${label} (${x}, ${z}) leaked outside playable bounds ${JSON.stringify(bounds)}`,
    );
  };

  for (const r of ds.roads) {
    assert.ok(r.rawCoordsWgs84.length >= 2);
    for (const p of r.pointsLocal) checkPt(p.x, p.z, `road ${r.osmId}`);
  }
  for (const b of ds.buildings) {
    assert.ok(b.rawRingWgs84.length >= 4);
    for (const p of b.footprintLocal) checkPt(p.x, p.z, `building ${b.osmId}`);
    for (const hole of b.innerRingsLocal ?? []) {
      for (const p of hole) checkPt(p.x, p.z, `building hole ${b.osmId}`);
    }
  }
  for (const lu of ds.landUse) {
    for (const p of lu.pointsLocal) checkPt(p.x, p.z, `landUse ${lu.osmId}`);
    for (const hole of lu.innerRingsLocal ?? []) {
      for (const p of hole) checkPt(p.x, p.z, `landUse hole ${lu.osmId}`);
    }
  }
  for (const lm of ds.landmarks) {
    checkPt(lm.localX, lm.localZ, `landmark ${lm.osmId}`);
  }

  assert.ok((ds.qualityReport.clipping?.roadsClipped ?? 0) > 50);
  assert.ok((ds.qualityReport.clipping?.buildingsClipped ?? 0) > 50);
  assert.ok((ds.qualityReport.clipping?.buildingsDroppedOutside ?? 0) >= 10);

  // SP-11: cached Saddar dataset normalizes categories from actual OSM tags on load
  const stPatricks = ds.buildings.find((b) => b.osmId === 'way/681523986');
  assert.ok(stPatricks, "St. Patrick's Cathedral must exist in Saddar dataset");
  assert.equal(stPatricks.category, 'church');

  const stAndrews = ds.buildings.find((b) => b.osmId === 'way/782313857');
  assert.ok(stAndrews);
  assert.equal(stAndrews.category, 'church');

  const hanumanTemple = ds.buildings.find((b) => b.osmId === 'way/758462817');
  assert.ok(hanumanTemple);
  assert.equal(hanumanTemple.category, 'hindu_temple');

  const parsiFireTemple = ds.buildings.find((b) => b.osmId === 'way/693168855');
  assert.ok(parsiFireTemple);
  assert.equal(parsiFireTemple.category, 'place_of_worship');

  const khizraMosque = ds.buildings.find((b) => b.osmId === 'way/681000723');
  assert.ok(khizraMosque);
  assert.equal(khizraMosque.category, 'mosque');
});

test('classifyBuildingCategory applies religion-aware worship precedence and never defaults unknown worship to mosque', () => {
  // 1-6: Explicit religions
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', religion: 'christian', building: 'yes' }),
    'church',
  );
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', religion: 'muslim', building: 'yes' }),
    'mosque',
  );
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', religion: 'jewish', building: 'yes' }),
    'synagogue',
  );
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', religion: 'hindu', building: 'yes' }),
    'hindu_temple',
  );
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', religion: 'buddhist', building: 'yes' }),
    'buddhist_temple',
  );
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', religion: 'sikh', building: 'yes' }),
    'gurdwara',
  );

  // 7-8: Missing or unrecognized religion -> generic place_of_worship, never mosque
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', building: 'yes' }),
    'place_of_worship',
  );
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', religion: 'unrecognized_faith', building: 'yes' }),
    'place_of_worship',
  );

  // 9: building=church combined with amenity=place_of_worship -> church
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', building: 'church' }),
    'church',
  );
  // Supporting denomination when religion omitted
  assert.equal(
    classifyBuildingCategory({ amenity: 'place_of_worship', building: 'yes', denomination: 'roman_catholic' }),
    'church',
  );

  // 10: Conflicting tags resolve deterministically (explicit religion wins over building/denomination)
  const churchOnMosque = classifyWorshipTags({
    amenity: 'place_of_worship',
    religion: 'christian',
    building: 'mosque',
  });
  assert.equal(churchOnMosque.category, 'church');
  assert.equal(churchOnMosque.hasConflictingTags, true);

  const mosqueOnChurch = classifyWorshipTags({
    amenity: 'place_of_worship',
    religion: 'muslim',
    building: 'church',
  });
  assert.equal(mosqueOnChurch.category, 'mosque');
  assert.equal(mosqueOnChurch.hasConflictingTags, true);

  const denomConflict = classifyWorshipTags({
    amenity: 'place_of_worship',
    religion: 'christian',
    denomination: 'sunni',
  });
  assert.equal(denomConflict.category, 'church');
  assert.equal(denomConflict.hasConflictingTags, true);

  // 11: Ordinary non-religious building categories remain unchanged (even with name or school religion hints)
  assert.equal(classifyBuildingCategory({ building: 'commercial' }), 'commercial');
  assert.equal(classifyBuildingCategory({ building: 'apartments' }), 'modern_apartment');
  assert.equal(classifyBuildingCategory({ building: 'house' }), 'residential_house');
  assert.equal(classifyBuildingCategory({ amenity: 'school', religion: 'christian', building: 'yes' }), 'school');
  assert.equal(classifyBuildingCategory({ building: 'warehouse' }), 'warehouse');
  assert.equal(classifyBuildingCategory({ building: 'yes', name: 'Dawoodi Masjid Building' }), 'unspecified_building');

  // St. Patrick's Cathedral real OSM tags via full Overpass processor
  const stPatricksOverpass = JSON.stringify({
    elements: [
      { type: 'node', id: 1, lat: 24.8615, lon: 67.0345 },
      { type: 'node', id: 2, lat: 24.8615, lon: 67.0351 },
      { type: 'node', id: 3, lat: 24.8620, lon: 67.0351 },
      { type: 'node', id: 4, lat: 24.8620, lon: 67.0345 },
      {
        type: 'way',
        id: 681523986,
        nodes: [1, 2, 3, 4, 1],
        tags: {
          amenity: 'place_of_worship',
          building: 'yes',
          name: "St. Patrick's Cathedral",
          religion: 'christian',
        },
      },
    ],
  });
  const processed = processGeospatialSource(stPatricksOverpass, 'overpass-json');
  assert.equal(processed.buildings.length, 1);
  assert.equal(processed.buildings[0].category, 'church');
});
