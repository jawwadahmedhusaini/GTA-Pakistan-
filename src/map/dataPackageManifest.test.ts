import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { SADDAR_MAP_CONFIG } from '../config/mapConfig';
import { KARACHI_WORLD_CONFIG } from '../config/worldConfig';
import { MapCacheService } from '../../server/mapCacheService';
import {
  ALL_KARACHI_URBAN_TYPOLOGIES,
  buildKarachiDataPackageReport,
} from './dataPackageManifest';
import { processGeospatialSource } from './geospatialProcessor';

test('buildKarachiDataPackageReport reconciles synthetic buildings, exclusions, archetypes, and heights', () => {
  const rawJson = JSON.stringify({
    version: 0.6,
    elements: [
      // Landmark node + way nodes
      { type: 'node', id: 1, lat: 24.8622, lon: 67.0296, tags: { historic: 'monument', name: 'Test Monument' } },
      // Hero building (way/58734564)
      { type: 'node', id: 10, lat: 24.862, lon: 67.0295 },
      { type: 'node', id: 11, lat: 24.862, lon: 67.0299 },
      { type: 'node', id: 12, lat: 24.8623, lon: 67.0299 },
      { type: 'node', id: 13, lat: 24.8623, lon: 67.0295 },
      {
        type: 'way',
        id: 58734564,
        nodes: [10, 11, 12, 13, 10],
        tags: { building: 'civic', name: 'Sindh High Court', 'building:levels': '4' },
      },
      // Urban building with explicit OSM height tag
      { type: 'node', id: 20, lat: 24.863, lon: 67.0285 },
      { type: 'node', id: 21, lat: 24.863, lon: 67.0288 },
      { type: 'node', id: 22, lat: 24.8632, lon: 67.0288 },
      { type: 'node', id: 23, lat: 24.8632, lon: 67.0285 },
      {
        type: 'way',
        id: 2001,
        nodes: [20, 21, 22, 23, 20],
        tags: { building: 'commercial', name: 'Sample Plaza', height: '18' },
      },
      // Urban building with estimated height
      { type: 'node', id: 30, lat: 24.8615, lon: 67.0285 },
      { type: 'node', id: 31, lat: 24.8615, lon: 67.0287 },
      { type: 'node', id: 32, lat: 24.8617, lon: 67.0287 },
      { type: 'node', id: 33, lat: 24.8617, lon: 67.0285 },
      {
        type: 'way',
        id: 2002,
        nodes: [30, 31, 32, 33, 30],
        tags: { building: 'yes' },
      },
      // Explicit building=no record
      { type: 'node', id: 40, lat: 24.861, lon: 67.028 },
      { type: 'node', id: 41, lat: 24.861, lon: 67.0283 },
      { type: 'node', id: 42, lat: 24.8612, lon: 67.0283 },
      { type: 'node', id: 43, lat: 24.8612, lon: 67.028 },
      {
        type: 'way',
        id: 2003,
        nodes: [40, 41, 42, 43, 40],
        tags: { building: 'no', name: 'Courtyard Parcel' },
      },
      // Sample road
      { type: 'node', id: 50, lat: 24.8621, lon: 67.028 },
      { type: 'node', id: 51, lat: 24.8621, lon: 67.031 },
      {
        type: 'way',
        id: 3001,
        nodes: [50, 51],
        tags: { highway: 'secondary', name: 'Preedy Street', oneway: 'yes' },
      },
    ],
  });

  const dataset = processGeospatialSource(rawJson, 'overpass-json', {
    districtId: 'karachi-synthetic-test',
    bboxWgs84: SADDAR_MAP_CONFIG.boundingBoxWgs84,
    originWgs84: KARACHI_WORLD_CONFIG.origin,
  });

  const report = buildKarachiDataPackageReport({
    dataset,
    rawContent: rawJson,
    sourceMeta: {
      sourceKind: 'upload',
      endpointUsed: null,
      filename: 'synthetic.json',
      acquiredAt: '2026-12-11T00:00:00.000Z',
    },
  });

  assert.equal(report.rawElements.total, 24);
  assert.equal(report.rawElements.node, 19);
  assert.equal(report.rawElements.way, 5);
  assert.equal(report.buildings.totalProcessed, 4);
  assert.equal(report.buildings.reconciliation.heroLandmarkExcluded, 1);
  assert.equal(report.buildings.reconciliation.skippedBuildingNoCount, 1);
  assert.equal(report.buildings.reconciliation.urbanFabricClassified, 2);
  assert.equal(report.buildings.reconciliation.reconciled, true);
  assert.equal(report.buildings.urbanArchetypes.reconciled, true);
  assert.equal(report.buildings.heights.urbanFabric.osmHeightTag, 1);
  assert.equal(report.buildings.heights.urbanFabric.estimatedOrMissing, 1);
  assert.equal(report.buildings.heights.heroLandmarks.osmLevelsTag, 1);
  assert.equal(report.buildings.heights.overallProcessed.verifiedSubtotal, 2);
  assert.equal(report.buildings.heights.overallProcessed.estimatedOrMissing, 2);
  assert.equal(report.buildings.heights.overallProcessed.reconciled, true);
  assert.equal(
    report.buildings.heights.overallProcessed.matchesQualityReportMissingCount,
    true,
  );
  assert.equal(report.roads.totalSegments, 1);
  assert.equal(report.roads.oneWayCount, 1);
  assert.equal(report.roads.segmentSumReconciled, true);
});

test('Reproducible karachi-saddar-v1 cache package is complete, un-ignored, and fully reconciled', async () => {
  const service = new MapCacheService();
  const cacheDir = service.getCacheDirectory();
  const pkg = await service.buildAndWriteDataPackage(SADDAR_MAP_CONFIG.districtId);
  assert.ok(pkg, 'Data package manifest generated from cached Saddar dataset');

  // Verify raw, processed, quality, meta, and package files all exist on disk and SHA-256 digests match
  assert.equal(pkg.artifacts.length, 4);
  for (const artifact of pkg.artifacts) {
    const filePath = path.join(cacheDir, artifact.filename);
    const bytes = await fs.readFile(filePath);
    const digest = createHash('sha256').update(bytes).digest('hex');
    assert.equal(bytes.byteLength, artifact.byteSize);
    assert.equal(digest, artifact.sha256);
  }
  const packagePath = path.join(cacheDir, `package-${SADDAR_MAP_CONFIG.districtId}.json`);
  const pkgStat = await fs.stat(packagePath);
  assert.ok(pkgStat.size > 1000);

  // Verify .gitignore allows data/karachi-cache/*.json
  const gitignore = await fs.readFile(path.join(process.cwd(), '.gitignore'), 'utf8');
  assert.ok(
    gitignore.includes('!data/karachi-cache/') && gitignore.includes('!data/karachi-cache/*.json'),
    '.gitignore must explicitly include data/karachi-cache/*.json',
  );
  assert.ok(
    !gitignore.split('\n').some((line) => line.trim() === 'data/'),
    '.gitignore must not globally ignore data/',
  );

  // Verify reconciliation invariants on real Saddar dataset
  assert.equal(pkg.source.schemaVersion, 3);
  assert.ok(pkg.source.acquiredAt);
  assert.ok(pkg.source.processedAt);
  assert.equal(pkg.crs, 'EPSG:32642');
  assert.ok(pkg.rawElements.total > 20000);
  assert.equal(pkg.buildings.reconciliation.reconciled, true);
  assert.equal(pkg.buildings.urbanArchetypes.reconciled, true);
  assert.equal(
    Object.keys(pkg.buildings.urbanArchetypes.counts).length,
    ALL_KARACHI_URBAN_TYPOLOGIES.length,
  );
  assert.equal(pkg.buildings.heights.overallProcessed.reconciled, true);
  assert.equal(
    pkg.buildings.heights.overallProcessed.matchesQualityReportMissingCount,
    true,
  );
  assert.equal(pkg.roads.segmentSumReconciled, true);
  assert.ok(pkg.roads.totalLengthMeters > 50000);

  // Verify numerical projection benchmark does not claim millimeter survey accuracy
  const proj = pkg.projectionBenchmark;
  assert.ok(proj.sampleCount > 1000);
  assert.ok(Number.isFinite(proj.utmRoundTripMaxErrorMeters));
  assert.ok(proj.utmRoundTripMaxErrorMeters < 1e-3);
  assert.ok(proj.localRoundTripMaxErrorMeters < 1e-3);
  assert.equal(proj.storageQuantizationStepMeters, 0.01);
  assert.ok(proj.storedLandmarkMaxDeltaMeters <= 0.01);
  assert.ok(
    proj.accuracyDisclaimer.toLowerCase().includes('do not imply millimeter'),
    'Projection benchmark must disclaim millimeter real-world survey accuracy',
  );
});
