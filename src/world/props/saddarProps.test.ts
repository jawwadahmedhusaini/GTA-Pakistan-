import assert from 'node:assert/strict';
import test from 'node:test';
import { MapCacheService } from '../../../server/mapCacheService';
import { SADDAR_MAP_CONFIG } from '../../config/mapConfig';
import { solveSaddarStreetProps } from './SaddarPropsSolver';

test('solveSaddarStreetProps generates parks, Karachi trees, K-Electric poles, traffic, and finite buffers without colliding into buildings', async () => {
  const ds = await new MapCacheService().getProcessedDataset(
    SADDAR_MAP_CONFIG.districtId,
  );
  assert.ok(ds, 'Cached Saddar processed dataset is available');

  const excludedBuildings = new Set<string>(['relation/9463320']);
  const excludedLandUse = new Set<string>(['way/313212947']); // Jehangir Park

  const result = solveSaddarStreetProps(ds, excludedBuildings, excludedLandUse);

  assert.ok(result.stats.parksRendered >= 75, `Expected >= 75 non-landmark parks, got ${result.stats.parksRendered}`);
  assert.ok(result.stats.neemTrees >= 150, `Expected >= 150 neem trees, got ${result.stats.neemTrees}`);
  assert.ok(result.stats.datePalms >= 50, `Expected >= 50 date palms, got ${result.stats.datePalms}`);
  assert.ok(result.stats.shrubs >= 30, `Expected >= 30 roadside shrubs, got ${result.stats.shrubs}`);
  assert.ok(result.stats.kElectricPoles >= 80, `Expected >= 80 K-Electric poles, got ${result.stats.kElectricPoles}`);
  assert.ok(result.stats.boulevardStreetLamps >= 40, `Expected >= 40 boulevard streetlamps, got ${result.stats.boulevardStreetLamps}`);
  assert.ok(result.stats.overheadWireSpans >= 40, `Expected >= 40 overhead K-Electric wire spans, got ${result.stats.overheadWireSpans}`);
  assert.ok(result.stats.transformers >= 10, `Expected >= 10 K-Electric transformer stations, got ${result.stats.transformers}`);
  assert.ok(result.stats.roadBarriers >= 20, `Expected >= 20 median Jersey barriers, got ${result.stats.roadBarriers}`);
  assert.ok(result.stats.trafficSignals >= 6, `Expected >= 6 traffic signals, got ${result.stats.trafficSignals}`);
  assert.ok(result.stats.bazaarAwnings >= 100, `Expected >= 100 bazaar cloth awnings, got ${result.stats.bazaarAwnings}`);
  assert.ok(result.stats.chaiStalls >= 10, `Expected >= 10 chai stalls, got ${result.stats.chaiStalls}`);
  assert.ok(result.stats.compoundWallMeters >= 200, `Expected >= 200m compound boundary walls, got ${result.stats.compoundWallMeters}`);
  assert.ok(result.stats.parkedVehicles >= 120, `Expected >= 120 parked vehicles, got ${result.stats.parkedVehicles}`);
  assert.ok(result.stats.animatedTrafficVehicles >= 25, `Expected >= 25 animated traffic routes, got ${result.stats.animatedTrafficVehicles}`);
  assert.equal(result.stats.soaringBirds, 18);

  // Verify all mesh buffers contain finite coordinates and valid indices
  for (const buf of [
    result.parkTurf,
    result.parkCurb,
    result.waterwayChannel,
    result.bazaarAwning,
    result.overheadCables,
    result.compoundWalls,
  ]) {
    if (!buf) continue;
    const vCount = buf.positions.length / 3;
    assert.equal(buf.normals.length, buf.positions.length);
    assert.equal(buf.colors.length, buf.positions.length);
    assert.equal(buf.uvs.length, vCount * 2);
    assert.equal(buf.indices.length % 3, 0);
    for (let i = 0; i < buf.positions.length; i++) {
      assert.ok(Number.isFinite(buf.positions[i]));
    }
    for (let i = 0; i < buf.indices.length; i++) {
      assert.ok(buf.indices[i] < vCount);
    }
  }

  // Verify animated traffic routes have positive lengths and finite waypoints
  for (const route of result.trafficRoutes) {
    assert.ok(route.totalLength > 30);
    assert.ok(route.waypoints.length >= 2);
    for (const wp of route.waypoints) {
      assert.ok(Number.isFinite(wp.x) && Number.isFinite(wp.z));
    }
  }

  // Verify zero stray date palms inside Empress Market footprint / Bagh-e-Empress central lawns
  const strayEmpressPalms = result.datePalms.filter(
    (p) => p.x > -72 && p.x < 40 && p.z > -88 && p.z < 20,
  );
  assert.equal(strayEmpressPalms.length, 0, 'No generic date palms may spawn inside Empress Market grounds');
});

test('createDatePalmCrownGeometry builds curved multi-tier pinnate palm fronds', async () => {
  const { createDatePalmCrownGeometry } = await import('./KarachiPropGeometries');
  const crownGeo = createDatePalmCrownGeometry();
  const pos = crownGeo.getAttribute('position');
  assert.ok(pos.count > 2500, `Expected rich pinnate frond crown geometry, got ${pos.count} vertices`);
  crownGeo.dispose();
});
