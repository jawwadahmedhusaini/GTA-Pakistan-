import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MapCacheService } from './mapCacheService';

test('MapCacheService saves uploaded GeoJSON, processes to UTM 42N, and blocks invalid district IDs', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'karachi-cache-test-'));
  try {
    const service = new MapCacheService(tmpDir);

    await assert.rejects(() => service.getStatus('../escape'), /Invalid district identifier/);

    const sampleGeoJson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'way/100',
          properties: { name: 'Empress Market', building: 'historic' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [67.0295, 24.8621],
                [67.0299, 24.8621],
                [67.0299, 24.8624],
                [67.0295, 24.8624],
                [67.0295, 24.8621],
              ],
            ],
          },
        },
      ],
    });

    const uploadRes = await service.saveUploadedSource(
      'saddar-sample.geojson',
      sampleGeoJson,
      undefined,
      'karachi-saddar-test',
    );
    assert.equal(uploadRes.ok, true);
    assert.equal(uploadRes.metadata.status, 'ready');
    assert.equal(uploadRes.metadata.elementCount, 1);
    assert.equal(uploadRes.metadata.format, 'geojson');
    assert.ok(uploadRes.metadata.processedAt);
    assert.equal(uploadRes.metadata.qualitySummary?.totalBuildings, 1);

    const cached = await service.readCachedRawSource('karachi-saddar-test');
    assert.ok(cached);
    assert.equal(cached.metadata.filename, 'saddar-sample.geojson');
    assert.equal(cached.content, sampleGeoJson);

    const processed = await service.getProcessedDataset('karachi-saddar-test');
    assert.ok(processed);
    assert.equal(processed.metadata.crs, 'EPSG:32642');
    assert.equal(processed.buildings.length, 1);
    assert.equal(processed.qualityReport.gaps.missingBuildingHeights, 1);

    // Simulate legacy Stage 2A cache without processed/quality files and confirm lazy hydration
    await fs.rm(path.join(tmpDir, 'processed-karachi-saddar-test.json'));
    await fs.rm(path.join(tmpDir, 'quality-karachi-saddar-test.json'));
    const qualityReport = await service.getQualityReport('karachi-saddar-test');
    assert.ok(qualityReport);
    assert.equal(qualityReport.summary.totalBuildings, 1);

    const reprocessRes = await service.reprocessCachedSource('karachi-saddar-test');
    assert.equal(reprocessRes.ok, true);
    assert.ok(reprocessRes.qualityReport);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
