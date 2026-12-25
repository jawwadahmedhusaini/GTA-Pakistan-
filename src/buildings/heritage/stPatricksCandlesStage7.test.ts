import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import { CollisionWorld } from '../../physics/collisionWorld';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildStPatricksCathedral, resolveCathedralWestAxisFrame } from './StPatricksCathedralBuilder';
import { buildStPatricksColliders } from './stPatricksColliders';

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
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as ProcessedMapDataset;
}

test('Stage 7 (St. Patrick\'s): 6 Narthex votive candles and 6 High Altar candles toggle flames, flicker, and scale warm PointLights', () => {
  const dataset = loadSaddarDataset();
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  assert.ok(cathedral, 'Expected St. Patrick\'s Cathedral way/681523986');

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksCathedral(cathedral, stubMats.materials, false);
  const interior = built.cathedralInteractiveRig?.interior;
  assert.ok(interior, 'Expected interior rig');

  const { votiveCandleRack, altarCandleRack } = interior;
  assert.equal(votiveCandleRack.candles.length, 6, 'Expected 6 interactive Narthex votive candles');
  assert.equal(altarCandleRack.candles.length, 6, 'Expected 6 interactive High Altar candles');

  // Default lit counts: votive pattern has 4 lit, High Altar has all 6 lit
  assert.equal(votiveCandleRack.getLitCount(), 4);
  assert.equal(altarCandleRack.getLitCount(), 6);

  // Extinguishing all candles drops pooled PointLight intensity to 0 & hides it
  for (const rack of [votiveCandleRack, altarCandleRack]) {
    for (const c of rack.candles) {
      c.setLit(false);
      assert.equal(c.flameMesh.visible, false);
    }
    assert.equal(rack.getLitCount(), 0);
    assert.equal(rack.pointLight.intensity, 0);
    assert.equal(rack.pointLight.visible, false);
  }

  // Lighting candles increases pooled intensity smoothly with lit count & nightFactor
  votiveCandleRack.candles[0].setLit(true);
  built.cathedralInteractiveRig!.update(0.85, 1.0);
  const singleVotiveIntensity = votiveCandleRack.pointLight.intensity;
  assert.ok(singleVotiveIntensity > 0 && votiveCandleRack.pointLight.visible);

  for (const c of votiveCandleRack.candles) c.setLit(true);
  for (const c of altarCandleRack.candles) c.setLit(true);
  built.cathedralInteractiveRig!.update(0.85, 1.25);
  assert.ok(votiveCandleRack.pointLight.intensity > singleVotiveIntensity * 4);
  assert.ok(altarCandleRack.pointLight.intensity > 5.0);

  // Flicker animation mutates flame Y scale across elapsedSeconds without NaN
  const votiveScale0 = votiveCandleRack.candles[0].flameMesh.scale.y;
  const altarScale0 = altarCandleRack.candles[0].flameMesh.scale.y;
  built.cathedralInteractiveRig!.update(0.85, 1.95);
  assert.ok(Number.isFinite(votiveCandleRack.candles[0].flameMesh.scale.y));
  assert.ok(Number.isFinite(altarCandleRack.candles[0].flameMesh.scale.y));
  assert.notEqual(votiveCandleRack.candles[0].flameMesh.scale.y, votiveScale0);
  assert.notEqual(altarCandleRack.candles[0].flameMesh.scale.y, altarScale0);

  // WorldInteractionController registration & prefix cleanup round-trip
  const controller = new WorldInteractionController();
  for (const c of [...votiveCandleRack.candles, ...altarCandleRack.candles]) {
    const rec = controller.registerInteractableObject(c.group, {
      id: c.id,
      kind: 'switch',
      label: c.label,
      openPrompt: 'Light Candle',
      closePrompt: 'Extinguish Candle',
      isActive: c.defaultLit,
      radiusMeters: 3.0,
      worldAnchor: c.worldAnchor,
      onInteract: (cur) => {
        const next = !cur.isActive;
        c.setLit(next);
        return { handled: true, id: cur.id, kind: 'switch', nextActive: next };
      },
    });
    c.setLit(Boolean(rec.isActive));
  }
  const prevAltar0 = altarCandleRack.candles[0].isLit();
  const res = controller.triggerById(altarCandleRack.candles[0].id);
  assert.equal(res.handled, true);
  assert.equal(altarCandleRack.candles[0].isLit(), !prevAltar0);

  controller.unregisterByPrefix('stpat_votive_');
  controller.unregisterByPrefix('stpat_altar_');
  assert.equal(controller.triggerById('stpat_votive_candle_0').handled, false);
  assert.equal(controller.triggerById('stpat_altar_candle_0').handled, false);

  controller.dispose();
  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});

test('Stage 7 (St. Patrick\'s): Holy Water Stoup ripple animates on blessing and Sanctuary/Narthex interactables are reachable', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(cathedral);

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksCathedral(cathedral, stubMats.materials, false);
  const rig = built.cathedralInteractiveRig!;
  const interior = rig.interior!;

  // Holy Water Stoup starts quiet, animates rippleRing on triggerBlessing, and fades after 1.8s
  const stoup = interior.holyWaterStoup;
  assert.equal(stoup.id, 'stpat_int_holy_water_stoup');
  assert.equal(stoup.rippleRing.visible, false);
  assert.equal(stoup.plaque.eraBadge, '1881 · Narthex Threshold');
  assert.ok(stoup.plaque.body.length >= 2);
  assert.ok(stoup.plaque.facts.length >= 4);

  rig.update(0.25, 10.0);
  stoup.triggerBlessing();
  assert.equal(stoup.rippleRing.visible, true);

  rig.update(0.25, 10.9);
  assert.equal(stoup.rippleRing.visible, true);
  assert.ok(stoup.rippleRing.scale.x > 1.8, `Expected ripple expansion, got ${stoup.rippleRing.scale.x}`);
  const midOpacity = (stoup.rippleRing.material as THREE.MeshStandardMaterial).opacity;
  assert.ok(midOpacity > 0.2 && midOpacity < 0.8, `Expected mid-fade opacity, got ${midOpacity}`);

  rig.update(0.25, 12.2);
  assert.equal(stoup.rippleRing.visible, false);

  // Reachability verification against St. Patrick's colliders
  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings: dataset.buildings,
    roads: dataset.roads,
  });
  const world = new CollisionWorld();
  world.registerMany(cols.colliders);

  const frame = resolveCathedralWestAxisFrame(cathedral.footprintLocal, monument?.centroidLocal ?? { x: 487.38, z: 67.23 });
  assert.ok(frame);
  const sinYaw = Math.sin(frame.yaw);
  const cosYaw = Math.cos(frame.yaw);
  const catToWorld = (lx: number, lz: number) => ({
    x: frame.westMidX + lx * cosYaw + lz * sinYaw,
    z: frame.westMidZ - lx * sinYaw + lz * cosYaw,
  });

  // Standing in front of High Altar (lx = 41.8, lz = 0) must be clear and within 3.4m of all 6 High Altar candles
  const sanctStand = catToWorld(41.8, 0);
  const sanctResolved = world.resolveCircle(sanctStand.x, sanctStand.z, 0.42);
  assert.ok(Math.hypot(sanctResolved.x - sanctStand.x, sanctResolved.z - sanctStand.z) < 0.05);
  for (const c of interior.altarCandleRack.candles) {
    const dist = Math.hypot(c.worldAnchor.x - sanctStand.x, c.worldAnchor.z - sanctStand.z);
    assert.ok(dist <= 3.0, `Expected ${c.id} reachable from Sanctuary floor, dist=${dist.toFixed(2)}m`);
  }

  // Standing in Narthex central aisle (lx = 2.0, lz = 0) reaches both votive stand & Holy Water Stoup
  const narthexStand = catToWorld(2.0, 0);
  const narthexResolved = world.resolveCircle(narthexStand.x, narthexStand.z, 0.42);
  assert.ok(Math.hypot(narthexResolved.x - narthexStand.x, narthexResolved.z - narthexStand.z) < 0.05);
  assert.ok(Math.hypot(stoup.worldAnchor.x - narthexStand.x, stoup.worldAnchor.z - narthexStand.z) <= 2.4);
  for (const c of interior.votiveCandleRack.candles) {
    const dist = Math.hypot(c.worldAnchor.x - narthexStand.x, c.worldAnchor.z - narthexStand.z);
    assert.ok(dist <= 2.6, `Expected ${c.id} reachable from Narthex aisle, dist=${dist.toFixed(2)}m`);
  }

  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});
