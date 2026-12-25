import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { evaluateKarachiAtmosphereState } from '../../environment/karachiSolarMath';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildJahangirParkSite } from './JahangirParkBuilder';
import {
  JAHANGIR_PARK_OSM_ID,
  type JahangirParkCameraPreset,
} from './JahangirParkSiteData';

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

test('Stage 8 (1) Smooth twilight emissive ramp, color-temp separation & calibrated IBL envMapIntensity', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    const pm = built.parkMaterials;

    // Matte surfaces keep lower IBL response than metals/enamel
    assert.ok(pm.lawnTurf.envMapIntensity < pm.ochrePlaster.envMapIntensity);
    assert.ok(pm.ochrePlaster.envMapIntensity < pm.ironGreen.envMapIntensity);
    assert.ok(pm.ironGreen.envMapIntensity <= pm.galvanizedSteel.envMapIntensity);

    // Strictly monotonic twilight emissive ramp
    const night = evaluateKarachiAtmosphereState('night');
    const samples = [0.0, 0.1, 0.5, 0.72, 1.0];
    let prevLamp = -1;
    let prevStep = -1;
    let prevFlood = -1;
    for (const nf of samples) {
      built.setNightFactor(nf);
      assert.ok(pm.lampGlow.emissiveIntensity >= prevLamp);
      assert.ok(pm.stepLightGlow.emissiveIntensity >= prevStep);
      assert.ok(pm.floodlightLens.emissiveIntensity >= prevFlood);
      prevLamp = pm.lampGlow.emissiveIntensity;
      prevStep = pm.stepLightGlow.emissiveIntensity;
      prevFlood = pm.floodlightLens.emissiveIntensity;
    }

    // Muted at midday, blooming cleanly above threshold at night
    built.setNightFactor(0);
    assert.ok(pm.lampGlow.emissiveIntensity < 0.1);
    assert.ok(pm.floodlightLens.emissiveIntensity < 0.15);

    built.setNightFactor(1);
    assert.ok(pm.lampGlow.emissiveIntensity > night.bloomThreshold * 2.0);
    assert.ok(pm.floodlightLens.emissiveIntensity > night.bloomThreshold * 3.0);

    // Warm globes vs cool LED floodlights
    assert.ok(pm.lampGlow.emissive.r > pm.lampGlow.emissive.b);
    assert.ok(pm.floodlightLens.emissive.b > pm.floodlightLens.emissive.r);

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 8 (2) All 8 stages flagged, curated landmark night anchors & 4 lighting camera presets', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    const ud = built.group.userData as Record<string, unknown>;

    assert.equal(ud.stage, 'JP-STAGE8-LIGHTING');
    assert.equal(ud.stage1GateUpgraded, true);
    assert.equal(ud.stage2AmphiUpgraded, true);
    assert.equal(ud.stage3PerimeterUpgraded, true);
    assert.equal(ud.stage4GroundsUpgraded, true);
    assert.equal(ud.stage5BotanicalsUpgraded, true);
    assert.equal(ud.stage6StructuresUpgraded, true);
    assert.equal(ud.stage7DinosPropsUpgraded, true);
    assert.equal(ud.stage8LightingBalanced, true);

    assert.ok(
      built.worldNightLightAnchors.length >= 18,
      `Expected >=18 curated park night light anchors, got ${built.worldNightLightAnchors.length}`,
    );
    for (const a of built.worldNightLightAnchors) {
      assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z));
      assert.ok(a.maxIntensity > 0 && a.distance > 0);
    }

    const presets = ud.stage8LightingCameraPresets as Array<
      JahangirParkCameraPreset & { recommendedTimeOfDay: string }
    >;
    assert.equal(presets.length, 4);
    const tods = new Set(presets.map((p) => p.recommendedTimeOfDay));
    assert.ok(tods.has('afternoon') && tods.has('goldenHour') && tods.has('dusk') && tods.has('night'));
    for (const p of presets) {
      for (const v of [...p.position, ...p.target, p.fov]) {
        assert.ok(Number.isFinite(v), `Non-finite value in Stage 8 preset ${p.id}`);
      }
    }

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});
