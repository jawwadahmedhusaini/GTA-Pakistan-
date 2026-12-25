import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  buildJahangirParkSite,
} from './JahangirParkBuilder';
import {
  buildJahangirParkSitePlan,
  distPointToRingXZ,
  JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID,
  JAHANGIR_PARK_OSM_ID,
  JAHANGIR_UNNAMED_BUILDING_OSM_ID,
  pointInPolygonXZ,
} from './JahangirParkSiteData';
import {
  buildMackenziePavilion,
  MACKENZIE_PAVILION_EVIDENCE_MANIFEST,
  MACKENZIE_PAVILION_GROUP_NAME,
} from './MackenziePavilionBuilder';
import { buildSaddarHeroLandmarks } from './SaddarLandmarksBuilder';

function loadProcessedDataset(): ProcessedMapDataset {
  const fullPath = path.resolve(process.cwd(), 'data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as ProcessedMapDataset;
}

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
    wroughtIron: mk(0x282b29),
    agedBrass: mk(0xa88a4d),
    recessedGlass: mk(0x3d4d58),
    louverBlind: mk(0x4b3b2c),
    modernConcreteFacade: mk(0xa49f96),
    empressCementDado: mk(0x888176),
    empressPavilionCrimson: mk(0x7c3b34),
    parkLawnTurf: mk(0x4a6b3b),
    floralHedgeFoliage: mk(0x3b582e),
    neemTreeBark: mk(0x5b4a3a),
    neemLeafCanopy: mk(0x456537),
    marketLanternGlow: mk(0xffd28a),
    dispose() {
      for (const v of Object.values(this)) {
        if (v instanceof THREE.Material) v.dispose();
      }
    },
  } as unknown as HeritageMaterials;
}

test('JP-03 (1) Dedicated Mackenzie Pavilion builds valid non-degenerate geometry with unique names & finite transforms', () => {
  const built = buildMackenziePavilion({
    centerX: -194.59,
    centerZ: 16.87,
    groundY: 0.24,
    yawRadians: -2.558,
    castShadows: false,
    textureSize: 128,
  });

  try {
    built.group.updateMatrixWorld(true);
    assert.equal(built.group.name, MACKENZIE_PAVILION_GROUP_NAME);

    const names = new Set<string>();
    let meshDrawCalls = 0;
    let degenerateTris = 0;
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const cr = new THREE.Vector3();

    built.group.traverse((obj) => {
      if (obj.name) {
        assert.equal(names.has(obj.name), false, `Duplicate mesh name: ${obj.name}`);
        names.add(obj.name);
      }
      for (const e of obj.matrixWorld.elements) {
        assert.ok(Number.isFinite(e), `Non-finite matrix element on ${obj.name}`);
      }
      if (obj instanceof THREE.Mesh) {
        meshDrawCalls += 1;
        const pos = obj.geometry.getAttribute('position');
        const norm = obj.geometry.getAttribute('normal');
        const uv = obj.geometry.getAttribute('uv');
        assert.ok(pos && pos.count > 0, `${obj.name} missing position attribute`);
        assert.ok(norm && norm.count === pos.count, `${obj.name} missing normal attribute`);
        assert.ok(uv && uv.count === pos.count, `${obj.name} missing uv attribute`);
        for (let i = 0; i < pos.count; i++) {
          assert.ok(
            Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
            `NaN vertex on ${obj.name}`,
          );
          assert.ok(
            Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)),
            `NaN normal on ${obj.name}`,
          );
          assert.ok(
            Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i)),
            `NaN UV on ${obj.name}`,
          );
        }

        const idx = obj.geometry.getIndex();
        const triCount = idx ? idx.count / 3 : pos.count / 3;
        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          va.fromBufferAttribute(pos, i0);
          vb.fromBufferAttribute(pos, i1);
          vc.fromBufferAttribute(pos, i2);
          ab.subVectors(vb, va);
          ac.subVectors(vc, va);
          cr.crossVectors(ab, ac);
          if (cr.lengthSq() < 1e-12) degenerateTris += 1;
        }
      }
      if (obj instanceof THREE.InstancedMesh) {
        for (let i = 0; i < obj.instanceMatrix.array.length; i++) {
          assert.ok(Number.isFinite(obj.instanceMatrix.array[i]), `Non-finite instance matrix on ${obj.name}`);
        }
      }
    });

    assert.equal(degenerateTris, 0, `Expected 0 degenerate triangles, got ${degenerateTris}`);
    assert.equal(meshDrawCalls, built.drawCallCount, 'Reported drawCallCount must match actual Mesh/InstancedMesh count');
    assert.ok(built.drawCallCount <= 26, `Pavilion must stay compact (<=26 draw calls), got ${built.drawCallCount}`);
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-03 (2) Isolated materials only, zero fabricated heritage certainty, zero NED references', () => {
  const built = buildMackenziePavilion({
    centerX: 0,
    centerZ: 0,
    textureSize: 64,
  });

  try {
    assert.equal(built.group.userData.provisional, true);
    assert.equal(built.group.userData.positionVerified, false);
    assert.equal(built.group.userData.dimensionsVerified, false);
    assert.equal(built.group.userData.architectureVerified, false);

    // Confirm zero NED references in evidence manifest or userData notes
    const manifestJson = JSON.stringify(MACKENZIE_PAVILION_EVIDENCE_MANIFEST);
    assert.equal(/\bned\b/i.test(manifestJson), false, 'Evidence manifest must never cite NED University survey');

    const matNames = new Set<string>();
    built.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material as THREE.Material;
        assert.ok(
          mat.name.startsWith('mack_mat_'),
          `Pavilion mesh ${obj.name} must use isolated mack_mat_* material, got "${mat.name}"`,
        );
        matNames.add(mat.name);
      }
    });
    assert.ok(matNames.size >= 8, `Expected >=8 distinct pavilion PBR materials, got ${matNames.size}`);
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-03 (3) Roof hip rafters and ridge caps slope downward outward (no inverted cone orientation)', () => {
  const built = buildMackenziePavilion({
    centerX: 0,
    centerZ: 0,
    textureSize: 64,
  });

  try {
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const localPlusX = new THREE.Vector3();

    for (const partName of ['mackenzie_roof_hip_rafters', 'mackenzie_roof_hip_caps', 'mackenzie_roof_eave_tails']) {
      const inst = built.group.getObjectByName(partName) as THREE.InstancedMesh | undefined;
      assert.ok(inst && inst.isInstancedMesh, `Missing instanced roof part ${partName}`);
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m);
        m.decompose(pos, quat, scale);
        localPlusX.set(1, 0, 0).applyQuaternion(quat);
        const radialDot = localPlusX.x * pos.x + localPlusX.z * pos.z;
        // Align axis outward radially; outward end MUST have negative Y component (sloping down toward eaves)
        const dirY = radialDot >= 0 ? localPlusX.y : -localPlusX.y;
        assert.ok(dirY < -0.25, `${partName}[${i}] must slope downward radially outward (got dirY=${dirY.toFixed(3)})`);
      }
    }
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-03 (4) Exact JP-02 placement, zero collisions with protected OSM features, and 6 distinct camera presets', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_UNNAMED_BUILDING_OSM_ID);
  const b734 = ds.buildings.find((b) => b.osmId === JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID);
  const plan = buildJahangirParkSitePlan(parkLu.pointsLocal, ds.metadata.originWgs84, b737, b734, ds.roads);

  const built = buildMackenziePavilion({
    centerX: plan.parkFrame.centerX,
    centerZ: plan.parkFrame.centerZ,
    groundY: 0.24,
    yawRadians: plan.parkFrame.yawRadians,
    textureSize: 64,
    minClearanceToWay737451254Meters: plan.mackenzieMinClearanceToB737,
    minClearanceToWay737451255Meters: plan.mackenzieMinClearanceToAmphi,
  });

  try {
    built.group.updateMatrixWorld(true);
    const centerPt = { x: built.group.position.x, z: built.group.position.z };
    assert.ok(pointInPolygonXZ(centerPt, plan.wallRing), 'Pavilion center must sit strictly inside park wall');
    assert.ok(built.dimensions.maxExtentRadius < 9.0, 'Steps must fit cleanly inside central ring inner edge (10.6 m)');
    assert.ok(
      distPointToRingXZ(centerPt, plan.unnamedBuildingRing) > built.dimensions.maxExtentRadius + 10,
      'Pavilion must maintain generous clearance from way/737451254',
    );
    assert.ok(
      distPointToRingXZ(centerPt, plan.amphitheatreRing) > built.dimensions.maxExtentRadius + 30,
      'Pavilion must maintain generous clearance from way/737451255',
    );
    assert.equal(built.dimensions.columnCount, 8);
    assert.equal(built.dimensions.stairFlightCount, 4);
    assert.equal(built.dimensions.openBalustradeBayCount, 4);

    assert.equal(built.cameraPresets.length, 6, 'Must expose all 6 required camera presets');
    const ids = new Set<string>();
    for (const preset of built.cameraPresets) {
      assert.equal(ids.has(preset.id), false);
      ids.add(preset.id);
      for (const n of [...preset.worldPosition, ...preset.worldTarget, preset.fov]) {
        assert.ok(Number.isFinite(n), `Preset ${preset.id} contains non-finite value`);
      }
      assert.ok(preset.worldPosition[1] > 0.5, `Preset ${preset.id} camera must sit above ground`);
    }
    const underside = built.cameraPresets.find((p) => p.id === 'mackenzie_roof_underside');
    assert.ok(underside && underside.localTarget[1] > underside.localPosition[1], 'Underside preset must look upward into roof framing');
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-03 (5) Park draw-call budget does not regress beyond JP-02 optimized 280 and other landmarks remain intact', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stubMats = createHeadlessStubMaterials();
  try {
    const builtPark = buildJahangirParkSite(parkLu, ds, stubMats, false, { textureSize: 64 });
    let meshes = 0;
    let instanced = 0;
    builtPark.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) instanced += 1;
      else if (o instanceof THREE.Mesh) meshes += 1;
    });
    const totalDrawCalls = meshes + instanced;
    assert.ok(
      totalDrawCalls <= 280,
      `JP-03 must not regress park draw-call optimization (<=280), got ${totalDrawCalls} (${meshes} meshes + ${instanced} instanced)`,
    );

    const presets = builtPark.group.userData.mackenzieCameraPresets as Array<{ id: string }>;
    assert.equal(presets.length, 6, 'Jahangir Park must expose all 6 Mackenzie Pavilion camera presets');

    const pav = builtPark.group.getObjectByName(MACKENZIE_PAVILION_GROUP_NAME);
    assert.ok(pav, 'Mackenzie Pavilion group must be mounted inside Jahangir Park');
    assert.equal(pav.userData.provisional, true);

    builtPark.geometries.forEach((g) => g.dispose());
    builtPark.extraMaterials.forEach((m) => m.dispose());
    builtPark.parkMaterials.dispose();

    // Confirm all hero landmarks still build cleanly with zero regressions
    const allHero = buildSaddarHeroLandmarks(ds, stubMats, false);
    assert.ok(allHero.handledBuildingOsmIds.size >= 3);
    assert.ok(allHero.handledLandUseOsmIds.has('way/313212947'));
    assert.ok(allHero.handledLandUseOsmIds.has('way/681523987'));
    assert.ok(allHero.handledLandUseOsmIds.has('way/909203137'));
    allHero.geometries.forEach((g) => g.dispose());
    (allHero.extraMaterials ?? []).forEach((m) => m.dispose());
  } finally {
    stubMats.dispose();
  }
});
