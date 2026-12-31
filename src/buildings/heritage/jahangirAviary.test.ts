import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { HERO_BUILDING_SPECS } from './heroLandmarkRegistry';
import {
  buildJahangirParkSitePlan,
  distPointToRingXZ,
  JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID,
  JAHANGIR_PARK_OSM_ID,
  JAHANGIR_UNNAMED_BUILDING_OSM_ID,
  pointInPolygonXZ,
} from './JahangirParkSiteData';
import {
  buildJahangirAviary,
  JAHANGIR_AVIARY_EVIDENCE_MANIFEST,
  JAHANGIR_AVIARY_GROUP_NAME,
  JAHANGIR_AVIARY_OSM_ID,
} from './JahangirAviaryBuilder';
import { buildJahangirParkSite } from './JahangirParkBuilder';
import type { HeritageMaterials } from './HeritageMaterials';

function createHeadlessStubMaterials(): HeritageMaterials {
  const mat = new THREE.MeshStandardMaterial({ name: 'headless_stub' });
  return new Proxy(
    {
      dispose: () => mat.dispose(),
    } as Record<string, unknown>,
    {
      get(target, prop) {
        if (prop in target) return target[prop as string];
        return mat;
      },
    },
  ) as unknown as HeritageMaterials;
}

function loadProcessedDataset(): ProcessedMapDataset {
  const filePath = path.resolve(process.cwd(), 'data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as ProcessedMapDataset;
}

function countDegenerateTris(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  if (!pos) return 0;
  const idx = geo.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cr = new THREE.Vector3();
  let deg = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cr.crossVectors(ab, ac);
    if (cr.lengthSq() < 1e-12) deg += 1;
  }
  return deg;
}

test('JP-04C (1) Exact OSM footprint, bearing & location preserved on way/737451254', () => {
  const ds = loadProcessedDataset();
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_AVIARY_OSM_ID)!;
  assert.ok(b737, 'way/737451254 must exist in processed dataset');

  const built = buildJahangirAviary(b737, { textureSize: 64 });
  try {
    assert.ok(Math.abs(built.dimensions.lengthMeters - 54.26) < 0.25, `Unexpected length ${built.dimensions.lengthMeters}`);
    assert.ok(Math.abs(built.dimensions.widthMeters - 23.04) < 0.25, `Unexpected width ${built.dimensions.widthMeters}`);
    assert.ok(Math.abs(built.dimensions.areaSqMeters - 1249.42) < 5, `Unexpected area ${built.dimensions.areaSqMeters}`);
    assert.ok(Math.abs(built.dimensions.bearingDeg - 156.62) < 0.5, `Unexpected bearing ${built.dimensions.bearingDeg}`);

    built.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(built.group);
    const center = box.getCenter(new THREE.Vector3());
    assert.ok(Math.hypot(center.x - -224.36, center.z - 31.08) < 0.5, `Unexpected center (${center.x.toFixed(2)}, ${center.z.toFixed(2)})`);
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-04C (2) No remaining Reading Room/masonry identity & correct provisional metadata', () => {
  const ds = loadProcessedDataset();
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_AVIARY_OSM_ID)!;
  const spec = HERO_BUILDING_SPECS.find((s) => s.osmId === JAHANGIR_AVIARY_OSM_ID);
  assert.ok(spec);
  assert.equal(/reading room|reading pavilion/i.test(spec.label), false, 'Registry label must not reference Reading Room');
  assert.equal(/aviary/i.test(spec.label), true, 'Registry label must identify Bird Aviary');

  const built = buildJahangirAviary(b737, { textureSize: 64 });
  try {
    const ud = built.group.userData;
    assert.equal(built.group.name, JAHANGIR_AVIARY_GROUP_NAME);
    assert.equal(ud.osmId, 'way/737451254');
    assert.equal(ud.identity, 'Jahangir Park Bird Aviary');
    assert.equal(ud.provisional, true);
    assert.equal(ud.verifiedIdentity, false);
    assert.equal(ud.architectureVerified, false);
    assert.equal(ud.dimensionsVerified, false);
    assert.deepEqual(ud.evidenceLevel, ['PHOTOGRAPHICALLY-SUPPORTED', 'OSM-LOCATED']);
    assert.ok(JAHANGIR_AVIARY_EVIDENCE_MANIFEST.length >= 6);

    // Confirm no obsolete masonry objects remain
    built.group.traverse((obj) => {
      assert.equal(/jp_b737_|reading_room|parapet|plaster|heritageGlass/i.test(obj.name), false, `Unexpected legacy object ${obj.name}`);
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        const mat = obj.material as THREE.Material;
        assert.ok(mat.name.startsWith('aviary_mat_'), `Mesh ${obj.name} must use isolated aviary_mat_* material, got "${mat.name}"`);
      }
    });
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-04C (3) Steel frame, pitched roof, overlapping triangular bracing & wire-mesh enclosure exist', () => {
  const ds = loadProcessedDataset();
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_AVIARY_OSM_ID)!;
  const built = buildJahangirAviary(b737, { textureSize: 64 });
  try {
    const required = [
      'aviary_foundation_curb',
      'aviary_interior_ground_pad',
      'aviary_column_baseplates',
      'aviary_perimeter_columns',
      'aviary_eaves_ring_beams',
      'aviary_wall_mid_girts',
      'aviary_wall_diagonal_bracing',
      'aviary_roof_ridge_and_hips',
      'aviary_truss_bottom_chords',
      'aviary_roof_rafters',
      'aviary_truss_triangular_webs',
      'aviary_roof_purlins',
      'aviary_roof_triangular_bracing',
      'aviary_wire_mesh_wall_south',
      'aviary_wire_mesh_wall_north',
      'aviary_wire_mesh_wall_east',
      'aviary_wire_mesh_wall_west',
      'aviary_wire_mesh_roof_shell',
    ];
    for (const name of required) {
      assert.ok(built.group.getObjectByName(name), `Missing required aviary component ${name}`);
    }

    const roofMesh = built.group.getObjectByName('aviary_wire_mesh_roof_shell') as THREE.Mesh;
    const roofMat = roofMesh.material as THREE.MeshStandardMaterial;
    assert.equal(roofMat.side, THREE.DoubleSide, 'Wire-mesh roof must be DoubleSide');
    assert.ok(roofMat.alphaTest > 0.1, 'Wire-mesh roof must use alphaTest for open mesh legibility');
    assert.ok(built.dimensions.ridgeHeightMeters > built.dimensions.eaveHeightMeters + 5, 'Roof must have clear pitched silhouette');

    const wallMesh = built.group.getObjectByName('aviary_wire_mesh_wall_south') as THREE.Mesh;
    const wallMat = wallMesh.material as THREE.MeshStandardMaterial;
    assert.equal(wallMat.side, THREE.DoubleSide, 'Wire-mesh walls must be DoubleSide');
    assert.ok(wallMat.alphaTest > 0.1, 'Wire-mesh walls must use alphaTest for see-through enclosure');

    const trussWebs = built.group.getObjectByName('aviary_truss_triangular_webs') as THREE.InstancedMesh;
    assert.ok(trussWebs.isInstancedMesh && trussWebs.count >= 40, `Expected >=40 triangular web members, got ${trussWebs.count}`);

    // Verify draw-call efficiency (far below old 99 uninstanced masonry meshes)
    let meshes = 0;
    let instanced = 0;
    built.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) instanced += 1;
      else if (o instanceof THREE.Mesh) meshes += 1;
    });
    assert.ok(meshes + instanced <= 22, `Expected <=22 aviary draw calls, got ${meshes + instanced}`);
    assert.equal(built.drawCallCount, meshes + instanced);
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-04C (4) Zero degenerate triangles, finite vertices/transforms & unique object names', () => {
  const ds = loadProcessedDataset();
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_AVIARY_OSM_ID)!;
  const built = buildJahangirAviary(b737, { textureSize: 64 });
  try {
    const names = new Set<string>();
    const mat4 = new THREE.Matrix4();
    built.group.traverse((obj) => {
      if (obj.name) {
        assert.equal(names.has(obj.name), false, `Duplicate object name "${obj.name}"`);
        names.add(obj.name);
      }
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        const pos = obj.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)), `Non-finite vertex in ${obj.name}`);
        }
        const deg = countDegenerateTris(obj.geometry);
        assert.equal(deg, 0, `Expected 0 degenerate triangles in ${obj.name}, got ${deg}`);
      }
      if (obj instanceof THREE.InstancedMesh) {
        for (let i = 0; i < obj.count; i++) {
          obj.getMatrixAt(i, mat4);
          for (const v of mat4.elements) {
            assert.ok(Number.isFinite(v), `Non-finite instance matrix element in ${obj.name}[${i}]`);
          }
        }
      }
    });
    assert.equal(built.cameraPresets.length, 6, 'Must expose 6 aviary inspection camera presets');
    for (const preset of built.cameraPresets) {
      for (const n of [...preset.worldPosition, ...preset.worldTarget, preset.fov]) {
        assert.ok(Number.isFinite(n), `Non-finite preset value in ${preset.id}`);
      }
    }
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
  }
});

test('JP-04C (5) Clean clearance from park perimeter, amphitheatre, notch building & Mackenzie Pavilion', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_UNNAMED_BUILDING_OSM_ID)!;
  const b734 = ds.buildings.find((b) => b.osmId === JAHANGIR_ADJACENT_NOTCH_BUILDING_OSM_ID);
  const plan = buildJahangirParkSitePlan(parkLu.pointsLocal, ds.metadata.originWgs84, b737, b734, ds.roads);
  const built = buildJahangirAviary(b737, { textureSize: 64 });
  const dummyMats = createHeadlessStubMaterials();

  try {
    for (const pt of b737.footprintLocal) {
      assert.ok(pointInPolygonXZ(pt, plan.wallRing), 'Aviary footprint must sit strictly inside park wall');
      assert.ok(distPointToRingXZ(pt, plan.amphitheatreRing) > 40, 'Aviary must clear amphitheatre by >40 m');
    }
    assert.ok(plan.mackenzieMinClearanceToB737 > 12, `Expected >12 m clearance to Mackenzie Pavilion, got ${plan.mackenzieMinClearanceToB737}`);

    // Verify clean park build + total draw-call improvement (aviary + park <= 298)
    const builtPark = buildJahangirParkSite(parkLu, ds, dummyMats, false, { textureSize: 64 });
    let parkDC = 0;
    builtPark.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh || o instanceof THREE.Mesh) parkDC += 1;
    });
    assert.ok(parkDC <= 280, `Park draw calls must stay <=280, got ${parkDC}`);
    assert.ok(parkDC + built.drawCallCount <= 298, `Combined park + aviary draw calls must stay <=298, got ${parkDC + built.drawCallCount}`);

    builtPark.geometries.forEach((g) => g.dispose());
    builtPark.parkMaterials.dispose();
  } finally {
    built.geometries.forEach((g) => g.dispose());
    built.materials.dispose();
    dummyMats.dispose();
  }
});

test('JP-04C (6) Resource disposal executes cleanly without throwing', () => {
  const ds = loadProcessedDataset();
  const b737 = ds.buildings.find((b) => b.osmId === JAHANGIR_AVIARY_OSM_ID)!;
  const built = buildJahangirAviary(b737, { textureSize: 64 });
  assert.ok(built.geometries.length > 0);
  assert.equal(built.extraMaterials.length, 10);
  assert.ok(built.group.getObjectByName('aviary_interior_habitat'), 'Interior habitat mesh exists');
  assert.ok(built.group.getObjectByName('aviary_flocking_birds'), 'Flocking birds instanced mesh exists');
  built.update?.(1.5);
  built.geometries.forEach((g) => g.dispose());
  built.materials.dispose();
});
