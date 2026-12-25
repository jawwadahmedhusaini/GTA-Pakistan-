import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildChristTheKingMonument } from './StPatricksCathedralBuilder';
import {
  buildStPatricksColliders,
  resolveChristTheKingFrame,
  sampleChristTheKingElevation,
} from './stPatricksColliders';
import { CollisionWorld } from '../../physics/collisionWorld';

function createStubHeritageMaterials(): { materials: HeritageMaterials; dispose: () => void } {
  const created = new Map<string, THREE.MeshStandardMaterial>();
  const materials = new Proxy({} as HeritageMaterials, {
    get(_target, prop: string) {
      if (prop === 'setNightFactor' || prop === 'setAnisotropy' || prop === 'dispose') {
        return () => {};
      }
      if (!created.has(prop)) {
        created.set(prop, new THREE.MeshStandardMaterial({ color: 0xe2ded6 }));
      }
      return created.get(prop);
    },
  });
  return {
    materials,
    dispose: () => {
      for (const m of created.values()) m.dispose();
      created.clear();
    },
  };
}

function loadSaddarDataset(): ProcessedMapDataset {
  const filePath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as ProcessedMapDataset;
}

test('Stage 4 (St. Patrick\'s): Christ the King Monument stairs climb cleanly from ground to 1.90m and 3.88m with unobstructed cardinal paths', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(monument, 'Expected Christ the King Monument way/681523988');

  const frame = resolveChristTheKingFrame(monument, cathedral);
  const toWorld = (lx: number, lz: number) => ({
    x: frame.centerX + lx * frame.cosYaw + lz * frame.sinYaw,
    z: frame.centerZ - lx * frame.sinYaw + lz * frame.cosYaw,
  });

  // Ground -> lower flared stairs -> middle terrace landing -> upper stairs -> sanctuary podium
  const outside = toWorld(0, 16.0);
  const lowerMid = toWorld(0, 11.48);
  const landing = toWorld(0, 9.08);
  const upperMid = toWorld(0, 5.75);
  const upperDeck = toWorld(4.2, 1.5);

  assert.equal(sampleChristTheKingElevation(outside.x, outside.z, frame), 0);
  const yLowerMid = sampleChristTheKingElevation(lowerMid.x, lowerMid.z, frame);
  assert.ok(yLowerMid > 0.7 && yLowerMid < 1.3, `Expected mid-lower stair height ~1.0m, got ${yLowerMid}`);
  assert.ok(Math.abs(sampleChristTheKingElevation(landing.x, landing.z, frame) - 1.9) < 0.05);
  const yUpperMid = sampleChristTheKingElevation(upperMid.x, upperMid.z, frame);
  assert.ok(yUpperMid > 2.5 && yUpperMid < 3.3, `Expected mid-upper stair height ~2.9m, got ${yUpperMid}`);
  assert.ok(Math.abs(sampleChristTheKingElevation(upperDeck.x, upperDeck.z, frame) - 3.88) < 0.05);

  // Rear, left, and right cardinal stairways also ramp smoothly up to 1.90m
  const rearMid = toWorld(0, -11.9);
  const leftMid = toWorld(-11.9, -1.35);
  const rightMid = toWorld(11.9, -0.6);
  for (const [label, pt] of [
    ['rear', rearMid],
    ['left', leftMid],
    ['right', rightMid],
  ] as const) {
    const y = sampleChristTheKingElevation(pt.x, pt.z, frame);
    assert.ok(y > 0.7 && y < 1.4, `Expected ${label} stair midpoint elevation ~1.0m, got ${y}`);
  }

  // Verify frontal ascent & upper flank remain walkable against monument colliders
  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings: dataset.buildings,
    roads: dataset.roads,
  });
  const world = new CollisionWorld();
  world.registerMany(cols.colliders);
  for (const [label, pt] of [
    ['outside', outside],
    ['lowerMid', lowerMid],
    ['landing', landing],
    ['upperMid', upperMid],
    ['upperDeck', upperDeck],
  ] as const) {
    const resolved = world.resolveCircle(pt.x, pt.z, 0.42);
    const disp = Math.hypot(resolved.x - pt.x, resolved.z - pt.z);
    assert.ok(disp < 0.05, `Expected clear walkability at ${label}, displaced by ${disp.toFixed(3)}m`);
  }
});

test('Stage 4 (St. Patrick\'s): Christ the King uplights toggle fixtures & night intensity, benches & 1931 M. X. Andrade plaque are complete', () => {
  const dataset = loadSaddarDataset();
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(monument, 'Expected Christ the King Monument way/681523988');

  const stubMats = createStubHeritageMaterials();
  const built = buildChristTheKingMonument(monument, cathedral, stubMats.materials, false);
  const rig = built.christTheKingInteractiveRig;
  assert.ok(rig, 'Expected christTheKingInteractiveRig on buildChristTheKingMonument result');

  // Uplights: 6 brass fixtures, 2 warm point lights, on/off toggle & night boost
  const up = rig.uplightRig;
  assert.equal(up.id, 'stpat_ctk_uplights');
  assert.equal(up.fixtureGroups.length, 6);
  assert.equal(up.pointLights.length, 2);

  up.setOn(true);
  up.update(0.0);
  const dayIntensity = up.pointLights[0].intensity;
  up.update(1.0);
  const nightIntensity = up.pointLights[0].intensity;
  assert.ok(nightIntensity > dayIntensity * 2, `Expected night boost (${nightIntensity}) > 2x day (${dayIntensity})`);
  assert.equal(up.pointLights[0].visible, true);

  up.setOn(false);
  assert.equal(up.isOn(), false);
  assert.equal(up.pointLights[0].visible, false);
  assert.equal(up.pointLights[0].intensity, 0);
  assert.ok(up.lensMaterial.emissiveIntensity < 0.1);

  // Resting benches: 2 lower forecourt + 2 middle-terrace colonnade flank benches
  assert.equal(rig.benches.length, 4);
  for (const bench of rig.benches) {
    assert.ok(bench.id.startsWith('stpat_ctk_bench_'));
    assert.ok(bench.group.children.length >= 11, `Expected full backrest/armrest geometry on ${bench.id}`);
  }
  const terraceBenches = rig.benches.filter((b) => b.seatWorldPos.y > 3.0);
  assert.equal(terraceBenches.length, 2, 'Expected 2 elevated middle-terrace colonnade benches');

  // 1931 M. X. Andrade plaque
  assert.equal(rig.plaques.length, 1);
  const plaque = rig.plaques[0];
  assert.equal(plaque.id, 'stpat_plaque_ctk_1931');
  assert.ok(plaque.eraBadge.includes('1931'));
  assert.ok(plaque.body.join(' ').includes('M. X. Andrade'));
  assert.ok(plaque.facts.some((f) => f.value.includes('Carrara')));

  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});
