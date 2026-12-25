import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildStPatricksCompound } from './StPatricksCathedralBuilder';
import { ST_PATRICKS_PARISH_BUILDING_IDS } from './StPatricksParishBuildingsBuilder';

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
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
}

test('Stage 3 (St. Patrick\'s): Lourdes Grotto candle rack toggles flames and scales warm light dynamically', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(compound && cathedral && monument);
  const parishBuildings = dataset.buildings.filter((b) => ST_PATRICKS_PARISH_BUILDING_IDS.has(b.osmId));

  const palette = createStubHeritageMaterials();
  const built = buildStPatricksCompound(
    compound,
    cathedral,
    monument,
    palette.materials,
    false,
    { parishBuildings, roads: dataset.roads },
  );

  const rig = built.compoundInteractiveRig;
  assert.ok(rig && rig.grottoCandleRack, 'Expected grottoCandleRack in compoundInteractiveRig');
  const rack = rig.grottoCandleRack;
  assert.equal(rack.candles.length, 8, 'Expected 8 interactive votive candles on grotto rack');

  // Extinguish all candles -> pointLight intensity drops to 0 & hidden
  for (const c of rack.candles) c.setLit(false);
  assert.equal(rack.getLitCount(), 0);
  assert.equal(rack.pointLight.intensity, 0);
  assert.equal(rack.pointLight.visible, false);

  // Light all candles -> pointLight scales up cleanly and flames flicker
  for (const c of rack.candles) c.setLit(true);
  assert.equal(rack.getLitCount(), 8);
  rack.update(1.5, 0.9);
  assert.ok(rack.pointLight.intensity > 5.0, `Expected warm night glow > 5.0, got ${rack.pointLight.intensity}`);
  assert.equal(rack.pointLight.visible, true);

  // Flicker animates flame scale without NaN
  const scaleY0 = rack.candles[0].flameMesh.scale.y;
  rack.update(2.1, 0.9);
  assert.ok(Number.isFinite(rack.candles[0].flameMesh.scale.y));
  assert.notEqual(rack.candles[0].flameMesh.scale.y, scaleY0);

  palette.dispose();
});

test('Stage 3 (St. Patrick\'s): NW garden benches and Lourdes Grotto / Calvary Cross heritage plaques are complete and interactive', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(compound && cathedral && monument);
  const parishBuildings = dataset.buildings.filter((b) => ST_PATRICKS_PARISH_BUILDING_IDS.has(b.osmId));

  const palette = createStubHeritageMaterials();
  const built = buildStPatricksCompound(
    compound,
    cathedral,
    monument,
    palette.materials,
    false,
    { parishBuildings, roads: dataset.roads },
  );

  const rig = built.compoundInteractiveRig!;
  assert.equal(rig.benches.length, 3, 'Expected 3 sittable NW garden benches');
  assert.equal(rig.plaques.length, 2, 'Expected 2 NW garden heritage plaques');

  const controller = new WorldInteractionController();

  for (const bench of rig.benches) {
    let meshes = 0;
    bench.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshes += 1;
    });
    assert.ok(meshes >= 11, `${bench.id} expected >= 11 meshes (with backrest & arms), got ${meshes}`);
    controller.registerInteractableObject(bench.group, {
      id: bench.id,
      kind: 'bench',
      label: bench.label,
      openPrompt: 'Sit on Bench',
      isActive: true,
      radiusMeters: 2.9,
      worldAnchor: bench.worldAnchor,
      onInteract: () => ({ handled: true, id: bench.id, kind: 'bench', message: bench.label }),
    });
    assert.equal(controller.triggerById(bench.id).handled, true);
  }

  const plaqueIds = new Set(rig.plaques.map((p) => p.id));
  assert.equal(plaqueIds.has('stpat_plaque_grotto'), true);
  assert.equal(plaqueIds.has('stpat_plaque_calvary'), true);

  for (const plaque of rig.plaques) {
    assert.ok(plaque.body.length >= 2);
    assert.ok(plaque.facts.length >= 4);
    controller.registerInteractableObject(plaque.group, {
      id: plaque.id,
      kind: 'plaque',
      label: plaque.title,
      openPrompt: 'Read Plaque',
      isActive: true,
      radiusMeters: 2.8,
      worldAnchor: plaque.worldAnchor,
      onInteract: () => ({ handled: true, id: plaque.id, kind: 'plaque', message: plaque.title }),
    });
    assert.equal(controller.triggerById(plaque.id).handled, true);
  }

  controller.dispose();
  palette.dispose();
});
