import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildStPatricksCathedral } from './StPatricksCathedralBuilder';
import { buildStPatricksColliders } from './stPatricksColliders';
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
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as ProcessedMapDataset;
}

test('Stage 6 (St. Patrick\'s): Nave chandeliers and Sanctuary lamps toggle independently across day and night', () => {
  const dataset = loadSaddarDataset();
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  assert.ok(cathedral, 'Expected St. Patrick\'s Cathedral way/681523986');

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksCathedral(cathedral, stubMats.materials, false);
  const interior = built.cathedralInteractiveRig?.interior;
  assert.ok(interior, 'Expected interior rig on cathedralInteractiveRig');

  const naveSw = interior.naveLightSwitch;
  const sanctSw = interior.sanctuaryLightSwitch;
  assert.equal(naveSw.id, 'stpat_int_nave_lights');
  assert.equal(sanctSw.id, 'stpat_int_sanctuary_lights');

  // Night boost works cleanly
  naveSw.setOn(true);
  sanctSw.setOn(true);
  interior.update(0.0);
  const naveDay = naveSw.pointLight.intensity;
  const sanctDay = sanctSw.pointLight.intensity;
  interior.update(1.0);
  assert.ok(naveSw.pointLight.intensity > naveDay * 1.5);
  assert.ok(sanctSw.pointLight.intensity > sanctDay * 1.5);

  // Turning Nave off leaves Sanctuary fully lit
  naveSw.setOn(false);
  assert.equal(naveSw.isOn(), false);
  assert.equal(naveSw.pointLight.visible, false);
  assert.equal(naveSw.pointLight.intensity, 0);
  assert.ok(naveSw.emissiveMaterial.emissiveIntensity < 0.1);
  assert.equal(sanctSw.isOn(), true);
  assert.equal(sanctSw.pointLight.visible, true);
  assert.ok(sanctSw.pointLight.intensity > 15);

  // Turning Sanctuary off while restoring Nave on
  naveSw.setOn(true);
  sanctSw.setOn(false);
  assert.equal(naveSw.pointLight.visible, true);
  assert.equal(sanctSw.pointLight.visible, false);
  assert.equal(sanctSw.pointLight.intensity, 0);
  assert.ok(sanctSw.emissiveMaterial.emissiveIntensity < 0.1);

  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});

test('Stage 6 (St. Patrick\'s): 6 nave pews and 4 sanctuary/transept kneelers provide unobstructed aisle stand-return positions', () => {
  const dataset = loadSaddarDataset();
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  const cathedral = dataset.buildings.find((b) => b.osmId === 'way/681523986');
  const monument = dataset.buildings.find((b) => b.osmId === 'way/681523988');
  assert.ok(cathedral);

  const stubMats = createStubHeritageMaterials();
  const built = buildStPatricksCathedral(cathedral, stubMats.materials, false);
  const interior = built.cathedralInteractiveRig?.interior;
  assert.ok(interior);

  assert.equal(interior.pews.length, 6);
  assert.equal(interior.kneelers.length, 4);

  const cols = buildStPatricksColliders({
    compound,
    cathedral,
    monument,
    parishBuildings: dataset.buildings,
    roads: dataset.roads,
  });
  const world = new CollisionWorld();
  world.registerMany(cols.colliders);

  for (const pew of interior.pews) {
    assert.equal(pew.seatKind, 'pew');
    assert.equal(pew.actionLabel, 'Stand Up');
    // Standing return point must be collision-free in the central aisle
    const resolved = world.resolveCircle(pew.standReturnWorldPos.x, pew.standReturnWorldPos.z, 0.42);
    const disp = Math.hypot(resolved.x - pew.standReturnWorldPos.x, resolved.z - pew.standReturnWorldPos.z);
    assert.ok(disp < 0.05, `Expected clear aisle stand-return for ${pew.id}, displaced ${disp.toFixed(3)}m`);
  }

  for (const kneeler of interior.kneelers) {
    assert.equal(kneeler.seatKind, 'kneeler');
    assert.equal(kneeler.actionLabel, 'Rise from Prayer');
    // Kneeling camera sits lower than standing pew camera
    assert.ok(kneeler.seatWorldPos.y < 1.62, `Expected low kneeling camera height, got ${kneeler.seatWorldPos.y}`);
    const resolved = world.resolveCircle(kneeler.standReturnWorldPos.x, kneeler.standReturnWorldPos.z, 0.42);
    const disp = Math.hypot(resolved.x - kneeler.standReturnWorldPos.x, resolved.z - kneeler.standReturnWorldPos.z);
    assert.ok(disp < 0.05, `Expected clear stand-return for ${kneeler.id}, displaced ${disp.toFixed(3)}m`);
  }

  for (const geo of built.geometries) geo.dispose();
  for (const mat of built.extraMaterials ?? []) mat.dispose();
  stubMats.dispose();
});
