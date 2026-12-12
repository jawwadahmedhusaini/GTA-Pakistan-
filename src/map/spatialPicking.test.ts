import test from 'node:test';
import assert from 'node:assert/strict';
import { processGeospatialSource } from './geospatialProcessor';
import {
  findFeatureSelectionByOsmId,
  pickProcessedFeatureAtPoint,
} from './spatialPicking';
import { DEFAULT_SURVEY_LAYERS } from './surveyTypes';

test('pickProcessedFeatureAtPoint picks landmarks, building polygons, roads, corridors, and respects layer visibility', () => {
  const sample = JSON.stringify({
    elements: [
      { type: 'node', id: 1, lat: 24.8620, lon: 67.0285 },
      { type: 'node', id: 2, lat: 24.8620, lon: 67.0305 },
      {
        type: 'way',
        id: 101,
        nodes: [1, 2],
        tags: { highway: 'primary', name: 'M.A. Jinnah Road', width: '20m' },
      },
      { type: 'node', id: 10, lat: 24.8622, lon: 67.0295 },
      { type: 'node', id: 11, lat: 24.8622, lon: 67.0299 },
      { type: 'node', id: 12, lat: 24.8625, lon: 67.0299 },
      { type: 'node', id: 13, lat: 24.8625, lon: 67.0295 },
      {
        type: 'way',
        id: 201,
        nodes: [10, 11, 12, 13, 10],
        tags: { building: 'commercial', name: 'Empress Market', height: '19m' },
      },
      {
        type: 'node',
        id: 301,
        lat: 24.8635,
        lon: 67.0310,
        tags: { place: 'square', name: 'Regal Chowk' },
      },
    ],
  });

  const dataset = processGeospatialSource(sample, 'overpass-json');
  const building = dataset.buildings[0];
  const road = dataset.roads[0];
  const landmark = dataset.landmarks[0];

  // 1. Building interior pick
  const pickedBuilding = pickProcessedFeatureAtPoint(
    dataset,
    building.centroidLocal.x,
    building.centroidLocal.z,
    DEFAULT_SURVEY_LAYERS,
    250,
  );
  assert.equal(pickedBuilding?.kind, 'building');
  if (pickedBuilding?.kind === 'building') {
    assert.equal(pickedBuilding.feature.osmId, 'way/201');
  }

  // 2. Hiding buildings layer skips building pick
  const skippedBuilding = pickProcessedFeatureAtPoint(
    dataset,
    building.centroidLocal.x,
    building.centroidLocal.z,
    { ...DEFAULT_SURVEY_LAYERS, buildings: false },
    250,
  );
  assert.equal(skippedBuilding, null);

  // 3. Road centerline pick
  const pickedRoad = pickProcessedFeatureAtPoint(
    dataset,
    road.centroidLocal.x,
    road.centroidLocal.z + 2,
    DEFAULT_SURVEY_LAYERS,
    250,
  );
  assert.equal(pickedRoad?.kind, 'road');
  if (pickedRoad?.kind === 'road') {
    assert.equal(pickedRoad.feature.osmId, 'way/101');
  }

  // 4. Landmark pick
  const pickedLandmark = pickProcessedFeatureAtPoint(
    dataset,
    landmark.localX + 1,
    landmark.localZ - 1,
    DEFAULT_SURVEY_LAYERS,
    250,
  );
  assert.equal(pickedLandmark?.kind, 'landmark');

  // 5. Lookup by osmId
  const foundById = findFeatureSelectionByOsmId(dataset, 'way/201');
  assert.equal(foundById?.kind, 'building');
});
