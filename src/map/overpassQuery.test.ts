import test from 'node:test';
import assert from 'node:assert/strict';
import { SADDAR_MAP_CONFIG } from '../config/mapConfig';
import {
  buildSaddarOverpassQuery,
  detectSourceFormat,
  validateBoundingBox,
} from './overpassQuery';

test('validateBoundingBox accepts default Saddar box and rejects out-of-region or inverted boxes', () => {
  const valid = validateBoundingBox(SADDAR_MAP_CONFIG.boundingBoxWgs84);
  assert.equal(valid.valid, true);
  assert.ok(valid.normalized);

  const inverted = validateBoundingBox({
    south: 24.88,
    north: 24.85,
    west: 67.01,
    east: 67.04,
  });
  assert.equal(inverted.valid, false);

  const outsideKarachi = validateBoundingBox({
    south: 31.5,
    north: 31.55,
    west: 74.3,
    east: 74.35,
  });
  assert.equal(outsideKarachi.valid, false);
});

test('buildSaddarOverpassQuery includes roads, buildings, landuse, waterways, railways, and POIs', () => {
  const query = buildSaddarOverpassQuery(SADDAR_MAP_CONFIG.boundingBoxWgs84, 30);
  assert.match(query, /\[out:json\]\[timeout:30\]/);
  assert.match(query, /way\["highway"\]/);
  assert.match(query, /way\["building"\]/);
  assert.match(query, /way\["landuse"\]/);
  assert.match(query, /way\["waterway"\]/);
  assert.match(query, /way\["railway"\]/);
  assert.match(query, /node\["historic"\]/);
});

test('detectSourceFormat distinguishes Overpass JSON, GeoJSON, OSM XML, and invalid payloads', () => {
  assert.equal(
    detectSourceFormat(JSON.stringify({ elements: [{ type: 'node', id: 1 }] })),
    'overpass-json',
  );
  assert.equal(
    detectSourceFormat(JSON.stringify({ type: 'FeatureCollection', features: [] })),
    'geojson',
  );
  assert.equal(
    detectSourceFormat('<osm version="0.6"><node id="1" lat="24.86" lon="67.03"/></osm>'),
    'osm-xml',
  );
  assert.equal(detectSourceFormat('not valid geospatial text'), null);
});
