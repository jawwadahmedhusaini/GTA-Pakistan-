import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildJahangirParkSite } from './JahangirParkBuilder';
import { buildJahangirAviary } from './JahangirAviaryBuilder';
import { JAHANGIR_PARK_OSM_ID } from './JahangirParkSiteData';

function createHeadlessStubMaterials(): HeritageMaterials {
  const mk = (hex: number) => new THREE.MeshStandardMaterial({ color: hex });
  return {
    gizriSandstone: mk(0xc9a572),
    redSandstoneTrim: mk(0x924c3d),
    darkGranitePlinth: mk(0x564e46),
    whiteMarbleMonument: mk(0xe2dacc),
    courtyardFlagstone: mk(0xb8a890),
    heritageRoofTile: mk(0x7a4a3a),
    archInteriorShadow: mk(0x3b332b),
    warmArcadeInterior: mk(0x846e54),
    marketLanternGlow: mk(0xffe4ad),
    gothicTimberLouver: mk(0x4c3626),
    heritageGlass: mk(0x263945),
    cathedralStainedGlass: mk(0x2d486e),
    agedBrass: mk(0xc99a3e),
    wroughtIron: mk(0x26282a),
    modernConcreteFacade: mk(0xc2b8a6),
    parkLawnTurf: mk(0x4a6838),
    parkStonePath: mk(0xc3a882),
    clockDialFace: mk(0xf7eed9),
    foliageNeem: mk(0x43623d),
    floralHedgeFoliage: mk(0x6c8e4d),
    neemTreeBark: mk(0x5c4a3a),
    neemLeafCanopy: mk(0x43623d),
    fountainWater: mk(0x2c6e80),
    urbanStoneApron: mk(0xa89f91),
    cathedralCourtyardEarth: mk(0xab977a),
    parishLimePlaster: mk(0xd8ccb4),
    parishTerracottaTile: mk(0x8a4d3b),
    parishSlateRoof: mk(0x4c545b),
    parishShadedInterior: mk(0x2f2822),
    parishCompoundWall: mk(0x9e8b70),
    dispose() {
      for (const v of Object.values(this)) {
        if (v instanceof THREE.Material) v.dispose();
      }
    },
  } as unknown as HeritageMaterials;
}

function loadProcessedDataset(): ProcessedMapDataset {
  const fullPath = path.resolve(process.cwd(), 'data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as ProcessedMapDataset;
}

test('Jahangir Park full interactivity: seats, gated R.O. taps, switches, info boards, bird feeders & draw budgets', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const aviaryBld = ds.buildings.find((b) => b.osmId === 'way/737451254')!;
  const materials = createHeadlessStubMaterials();

  let aviaryBoostCalled = 0;
  const builtAviary = buildJahangirAviary(aviaryBld, { castShadows: false, textureSize: 128 });
  const built = buildJahangirParkSite(parkLu, ds, materials, false, {
    textureSize: 128,
    onTriggerAviaryBirds: () => {
      aviaryBoostCalled += 1;
      builtAviary.triggerBirdBoost?.();
    },
  });

  try {
    const rig = built.interactiveRig;
    assert.ok(rig, 'interactiveRig must be attached to JahangirParkBuildResult');

    // Seats
    assert.ok(rig.seats.length >= 24, `expected >= 24 seats, got ${rig.seats.length}`);
    for (const s of rig.seats) {
      assert.ok(Number.isFinite(s.seatWorldPos.x) && Number.isFinite(s.seatWorldPos.z));
      assert.ok(Number.isFinite(s.lookAtWorldPos.x) && Number.isFinite(s.lookAtWorldPos.z));
      assert.ok(Number.isFinite(s.standReturnWorldPos.x) && Number.isFinite(s.standReturnWorldPos.z));
    }

    // Sabil R.O. taps gated by master pump switch
    assert.equal(rig.taps.length, 4, 'expected 4 Sabil drinking water taps');
    assert.equal(rig.pumpSwitch.isOn(), true, 'pump switch should start ON');
    for (const tap of rig.taps) {
      assert.equal(tap.waterStream.visible, false, 'tap streams start closed');
    }
    rig.taps[0].setOn(true);
    rig.update(0, 1.0);
    assert.equal(rig.taps[0].waterStream.visible, true, 'tap 0 stream runs when pump is ON');

    rig.pumpSwitch.setOn(false);
    rig.update(0, 1.2);
    assert.equal(rig.taps[0].waterStream.visible, false, 'tap 0 stream shuts off when pump is OFF');

    rig.pumpSwitch.setOn(true);
    rig.update(0, 1.4);
    assert.equal(rig.taps[0].waterStream.visible, true, 'tap 0 stream resumes when pump is turned back ON');

    // Master park floodlights & lanterns override
    rig.lightSwitch.setOn(false);
    rig.update(0.95, 1.6);
    assert.equal(built.parkMaterials.lampGlow.emissiveIntensity < 0.05, true, 'lights OFF overrides night factor');

    rig.lightSwitch.setOn(true);
    rig.update(0.0, 1.8);
    assert.equal(built.parkMaterials.lampGlow.emissiveIntensity > 0.5, true, 'lights ON overrides daytime factor');

    // Heritage & facility info boards
    assert.ok(rig.infoBoards.length >= 12, `expected >= 12 info boards, got ${rig.infoBoards.length}`);
    for (const b of rig.infoBoards) {
      assert.ok(b.title.length > 0 && b.subtitle.length > 0 && b.body.length > 0 && b.facts.length > 0);
    }

    // Bird feeders trigger both flocks cleanly
    assert.equal(rig.birdFeeders.length, 2, 'expected 2 bird feeders (park pigeons + aviary)');
    for (const f of rig.birdFeeders) {
      f.trigger();
    }
    assert.equal(aviaryBoostCalled, 1, 'aviary bird feeder must trigger aviary boost callback');
    built.update?.(2.0, 0.2);
    builtAviary.update?.(2.0);
    builtAviary.update?.(2.5);

    // No suppressed fountains resurrected
    assert.equal(built.group.getObjectByName('jehangir_restored_fountain_0'), undefined);
    assert.equal(built.group.getObjectByName('jehangir_restored_fountain_1'), undefined);

    // Draw call budgets preserved
    assert.ok(
      built.stats.drawCallCount <= 276,
      `park drawCallCount ${built.stats.drawCallCount} exceeded 276`,
    );
    assert.ok(
      builtAviary.drawCallCount <= 22,
      `aviary drawCallCount ${builtAviary.drawCallCount} exceeded 22`,
    );
    assert.ok(
      built.stats.drawCallCount + builtAviary.drawCallCount <= 294,
      `combined drawCallCount ${built.stats.drawCallCount + builtAviary.drawCallCount} exceeded 294`,
    );
  } finally {
    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
    for (const t of built.richMaterials?.ownedTextures ?? []) t.dispose();
    for (const g of builtAviary.geometries) g.dispose();
    for (const m of builtAviary.extraMaterials) m.dispose();
    materials.dispose();
  }
});
