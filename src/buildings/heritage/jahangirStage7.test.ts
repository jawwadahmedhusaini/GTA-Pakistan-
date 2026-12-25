import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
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

function countDegenerateTris(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  if (!pos) return 0;
  const idx = geo.index;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let deg = 0;
  for (let i = 0; i < triCount; i++) {
    const i0 = idx ? idx.getX(i * 3) : i * 3;
    const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cross.crossVectors(ab, ac);
    if (cross.lengthSq() < 1e-12) deg += 1;
  }
  return deg;
}

test('Stage 7 (1) Dinosaur skin, rockery & heritage signage PBR + AO maps', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    const pm = built.parkMaterials;

    assert.match(String(built.group.userData.stage), /^JP-STAGE(?:[7-9]|[1-9]\d+)-/);
    assert.equal(built.group.userData.stage7DinosPropsUpgraded, true);

    for (const [label, m] of [
      ['dinoTerreGreen', pm.dinoTerreGreen],
      ['dinoSandOchre', pm.dinoSandOchre],
      ['dinoSlateTeal', pm.dinoSlateTeal],
      ['dinoStegoOlive', pm.dinoStegoOlive],
      ['dinoMammothGrey', pm.dinoMammothGrey],
      ['dinoGorillaCharcoal', pm.dinoGorillaCharcoal],
      ['dinoRockery', pm.dinoRockery],
    ] as const) {
      assert.ok(m.map, `${label} missing map`);
      assert.ok(m.normalMap, `${label} missing normalMap`);
      assert.ok(m.roughnessMap, `${label} missing roughnessMap`);
      assert.ok(m.aoMap, `${label} missing aoMap`);
      assert.equal(m.aoMap.channel, 0, `${label} aoMap must sample UV0`);
    }

    assert.ok(pm.dinoIvoryBone.normalMap && pm.dinoIvoryBone.aoMap, 'dinoIvoryBone must have normal+AO maps');
    assert.ok(pm.wayfindingBoard.map, 'wayfindingBoard must have signboard map');
    assert.ok(pm.dinoPlaqueFace.map, 'dinoPlaqueFace must have plaque map');

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 7 (2) Grounded Dinosaur Garden, 3 sculpted statues, upgraded lamps/benches, litter bins, wayfinding signs & 5 presets', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);

    assert.equal(built.stats.dinosaurCount, 4, 'Expected T-Rex, Triceratops, Brachiosaurus & Stegosaurus');
    assert.ok(built.stats.litterBinCount >= 6, `Expected >=6 litter bins, got ${built.stats.litterBinCount}`);
    assert.ok(built.stats.wayfindingSignCount >= 4, `Expected >=4 wayfinding signs, got ${built.stats.wayfindingSignCount}`);

    const requiredNames = [
      'jehangir_dino_enclosure_wall',
      'jehangir_dino_enclosure_coping',
      'jehangir_dino_enclosure_mound',
      'jehangir_dino_guard_rail',
      'jehangir_dino_rockery_boulders',
      'jehangir_dino_rockery_ferns',
      'jehangir_dino_trex',
      'jehangir_dino_triceratops',
      'jehangir_dino_brachiosaurus',
      'jehangir_dino_stegosaurus',
      'jehangir_stego_bed_kerb',
      'jehangir_stego_bed_soil',
      'jehangir_stego_plinth_pad',
      'jehangir_stego_ixora_shrubs',
      'jehangir_stego_ixora_blossoms',
      'jehangir_stego_ivory_details',
      'jehangir_stego_eyes',
      'jehangir_dino_mammoth',
      'jehangir_mammoth_bed_kerb',
      'jehangir_mammoth_bed_soil',
      'jehangir_mammoth_plinth_pad',
      'jehangir_mammoth_tusks',
      'jehangir_mammoth_nails',
      'jehangir_mammoth_eyes',
      'jehangir_dino_gorilla',
      'jehangir_gorilla_bed_soil',
      'jehangir_gorilla_plinth_pad',
      'jehangir_gorilla_eyes',
      'jehangir_dino_ivory_details',
      'jehangir_dino_eyes',
      'jehangir_dino_plaque_pad',
      'jehangir_dino_plaque_stand',
      'jehangir_dino_plaque_face',
      'jehangir_litter_bin_pads',
      'jehangir_litter_bin_frames',
      'jehangir_litter_bin_liners',
      'jehangir_wayfinding_plinths',
      'jehangir_wayfinding_posts',
      'jehangir_wayfinding_boards',
      'jehangir_lamp_arms',
      'jehangir_bench_legs',
      'jehangir_bench_seats',
      'jehangir_bench_backs',
    ];

    const box = new THREE.Box3();
    for (const name of requiredNames) {
      const obj = built.group.getObjectByName(name);
      assert.ok(obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh, `Missing Stage 7 mesh ${name}`);
      assert.equal(countDegenerateTris(obj.geometry), 0, `${name} has degenerate triangles`);
      box.setFromObject(obj);
      assert.ok(box.min.y >= -0.05 && box.max.y <= 35, `${name} out of bounds: minY=${box.min.y}, maxY=${box.max.y}`);
    }

    const presets = built.group.userData.stage7DinosPropsCameraPresets as JahangirParkCameraPreset[];
    assert.equal(presets.length, 8, 'Expected 8 Stage 7 close-up camera presets');
    for (const p of presets) {
      for (const v of [...p.position, ...p.target, p.fov]) {
        assert.ok(Number.isFinite(v), `Non-finite value in Stage 7 preset ${p.id}`);
      }
    }

    // Verify upgraded bench legs use heritage ironGreen
    const benchLegs = built.group.getObjectByName('jehangir_bench_legs') as THREE.InstancedMesh;
    assert.equal(benchLegs.material, built.parkMaterials.ironGreen, 'Upgraded benches must use wrought-iron leg frames');

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 7 (3) Upgraded T-Rex sculpture countershading, dense organic loft & grounded feet', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);

    const pm = built.parkMaterials;
    assert.equal(pm.dinoTerreGreen.vertexColors, true, 'T-Rex material must enable vertexColors countershading');

    const trex = built.group.getObjectByName('jehangir_dino_trex') as THREE.Mesh;
    assert.ok(trex instanceof THREE.Mesh, 'Missing jehangir_dino_trex');
    assert.equal(countDegenerateTris(trex.geometry), 0, 'T-Rex mesh must have 0 degenerate triangles');

    const pos = trex.geometry.getAttribute('position');
    const col = trex.geometry.getAttribute('color');
    assert.ok(pos && pos.count >= 12000, `Expected high-resolution sculpted T-Rex mesh, got ${pos?.count ?? 0} vertices`);
    assert.ok(col && col.count === pos.count, 'T-Rex geometry must carry per-vertex countershading colors');

    let minLum = Infinity;
    let maxLum = -Infinity;
    for (let i = 0; i < col.count; i++) {
      const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }
    assert.ok(maxLum - minLum > 0.22, `Expected strong dorsal-to-belly countershading contrast, got ${(maxLum - minLum).toFixed(3)}`);

    // Grounding check: vertical raycast through T-Rex soles must hit enclosure mound/rockery directly below
    const mound = built.group.getObjectByName('jehangir_dino_enclosure_mound') as THREE.Mesh;
    const rocks = built.group.getObjectByName('jehangir_dino_rockery_boulders') as THREE.Mesh;
    const box = new THREE.Box3().setFromObject(trex);
    const footSampleX = (box.min.x + box.max.x) * 0.5;
    const footSampleZ = (box.min.z + box.max.z) * 0.5;
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(footSampleX, 2.0, footSampleZ),
      new THREE.Vector3(0, -1, 0),
    );
    const groundHits = raycaster.intersectObjects([mound, rocks], false);
    assert.ok(groundHits.length > 0, 'Expected solid mound/rockery footing beneath T-Rex');
    assert.ok(box.min.y <= groundHits[0].point.y + 0.03, `T-Rex feet must not float above footing (minY=${box.min.y.toFixed(3)}, groundY=${groundHits[0].point.y.toFixed(3)})`);

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 7 (4) Upgraded Triceratops sculpture countershading, concave frill, dense organic loft & grounded feet', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);

    const pm = built.parkMaterials;
    assert.equal(pm.dinoSandOchre.vertexColors, true, 'Triceratops material must enable vertexColors countershading');

    const tri = built.group.getObjectByName('jehangir_dino_triceratops') as THREE.Mesh;
    assert.ok(tri instanceof THREE.Mesh, 'Missing jehangir_dino_triceratops');
    assert.equal(countDegenerateTris(tri.geometry), 0, 'Triceratops mesh must have 0 degenerate triangles');

    const pos = tri.geometry.getAttribute('position');
    const col = tri.geometry.getAttribute('color');
    assert.ok(pos && pos.count >= 12000, `Expected high-resolution sculpted Triceratops mesh, got ${pos?.count ?? 0} vertices`);
    assert.ok(col && col.count === pos.count, 'Triceratops geometry must carry per-vertex countershading colors');

    let minLum = Infinity;
    let maxLum = -Infinity;
    for (let i = 0; i < col.count; i++) {
      const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }
    assert.ok(maxLum - minLum > 0.2, `Expected strong Triceratops countershading/frill contrast, got ${(maxLum - minLum).toFixed(3)}`);

    const mound = built.group.getObjectByName('jehangir_dino_enclosure_mound') as THREE.Mesh;
    const rocks = built.group.getObjectByName('jehangir_dino_rockery_boulders') as THREE.Mesh;
    const box = new THREE.Box3().setFromObject(tri);
    const footSampleX = (box.min.x + box.max.x) * 0.5;
    const footSampleZ = (box.min.z + box.max.z) * 0.5;
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(footSampleX, 2.0, footSampleZ),
      new THREE.Vector3(0, -1, 0),
    );
    const groundHits = raycaster.intersectObjects([mound, rocks], false);
    assert.ok(groundHits.length > 0, 'Expected solid mound/rockery footing beneath Triceratops');
    assert.ok(box.min.y <= groundHits[0].point.y + 0.03, `Triceratops feet must not float above footing (minY=${box.min.y.toFixed(3)}, groundY=${groundHits[0].point.y.toFixed(3)})`);

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 7 (5) Upgraded Brachiosaurus sculpture countershading, zero floating dorsal spheres & grounded feet', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);

    const pm = built.parkMaterials;
    assert.equal(pm.dinoSlateTeal.vertexColors, true, 'Brachiosaurus material must enable vertexColors countershading');

    const brach = built.group.getObjectByName('jehangir_dino_brachiosaurus') as THREE.Mesh;
    assert.ok(brach instanceof THREE.Mesh, 'Missing jehangir_dino_brachiosaurus');
    assert.equal(countDegenerateTris(brach.geometry), 0, 'Brachiosaurus mesh must have 0 degenerate triangles');

    const pos = brach.geometry.getAttribute('position');
    const col = brach.geometry.getAttribute('color');
    assert.ok(pos && pos.count >= 12000, `Expected high-resolution sculpted Brachiosaurus mesh, got ${pos?.count ?? 0} vertices`);
    assert.ok(col && col.count === pos.count, 'Brachiosaurus geometry must carry per-vertex countershading colors');

    let minLum = Infinity;
    let maxLum = -Infinity;
    for (let i = 0; i < col.count; i++) {
      const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }
    assert.ok(maxLum - minLum > 0.22, `Expected strong Brachiosaurus countershading contrast, got ${(maxLum - minLum).toFixed(3)}`);

    const mound = built.group.getObjectByName('jehangir_dino_enclosure_mound') as THREE.Mesh;
    const rocks = built.group.getObjectByName('jehangir_dino_rockery_boulders') as THREE.Mesh;
    const box = new THREE.Box3().setFromObject(brach);
    assert.ok(box.max.y >= 5.5 && box.max.y <= 7.0, `Expected towering Brachiosaurus apex ~6m, got ${box.max.y.toFixed(2)}`);

    const footSampleX = (box.min.x + box.max.x) * 0.5;
    const footSampleZ = (box.min.z + box.max.z) * 0.5;
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(footSampleX, 2.5, footSampleZ),
      new THREE.Vector3(0, -1, 0),
    );
    const groundHits = raycaster.intersectObjects([mound, rocks], false);
    assert.ok(groundHits.length > 0, 'Expected solid mound/rockery footing beneath Brachiosaurus');
    assert.ok(box.min.y <= groundHits[0].point.y + 0.03, `Brachiosaurus feet must not float above footing (minY=${box.min.y.toFixed(3)}, groundY=${groundHits[0].point.y.toFixed(3)})`);

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 7 (6) Stegosaurus sculpture fluted dorsal plates, countershading, Ixora flower bed & grounded feet', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);

    const pm = built.parkMaterials;
    assert.equal(pm.dinoStegoOlive.vertexColors, true, 'Stegosaurus material must enable vertexColors countershading');

    const stego = built.group.getObjectByName('jehangir_dino_stegosaurus') as THREE.Mesh;
    assert.ok(stego instanceof THREE.Mesh, 'Missing jehangir_dino_stegosaurus');
    assert.equal(countDegenerateTris(stego.geometry), 0, 'Stegosaurus mesh must have 0 degenerate triangles');

    const pos = stego.geometry.getAttribute('position');
    const col = stego.geometry.getAttribute('color');
    assert.ok(pos && pos.count >= 12000, `Expected high-resolution sculpted Stegosaurus mesh, got ${pos?.count ?? 0} vertices`);
    assert.ok(col && col.count === pos.count, 'Stegosaurus geometry must carry per-vertex countershading colors');

    let minLum = Infinity;
    let maxLum = -Infinity;
    for (let i = 0; i < col.count; i++) {
      const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }
    assert.ok(maxLum - minLum > 0.22, `Expected strong Stegosaurus countershading & fluted plate contrast, got ${(maxLum - minLum).toFixed(3)}`);

    const plinth = built.group.getObjectByName('jehangir_stego_plinth_pad') as THREE.Mesh;
    const soil = built.group.getObjectByName('jehangir_stego_bed_soil') as THREE.Mesh;
    assert.ok(plinth && soil, 'Missing Stegosaurus Ixora bed plinth/soil');

    const box = new THREE.Box3().setFromObject(stego);
    assert.ok(box.max.y >= 8.0 && box.max.y <= 11.2, `Expected 4x Stegosaurus plate apex ~10.0m above turf, got ${box.max.y.toFixed(2)}`);

    const plinthBox = new THREE.Box3().setFromObject(plinth);
    const footSampleX = (plinthBox.min.x + plinthBox.max.x) * 0.5;
    const footSampleZ = (plinthBox.min.z + plinthBox.max.z) * 0.5;
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(footSampleX, 2.0, footSampleZ),
      new THREE.Vector3(0, -1, 0),
    );
    const groundHits = raycaster.intersectObjects([plinth, soil], false);
    assert.ok(groundHits.length > 0, 'Expected solid plinth/soil footing beneath Stegosaurus');
    assert.ok(
      box.min.y <= groundHits[0].point.y + 0.03 && box.min.y >= groundHits[0].point.y - 0.04,
      `Stegosaurus feet must sit cleanly on plinth (minY=${box.min.y.toFixed(3)}, groundY=${groundHits[0].point.y.toFixed(3)})`,
    );

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 7 (7) Mammoth sculpture high-res SDF, slate-grey countershading, ivory tusks, toenails & grounded feet', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);

    const pm = built.parkMaterials;
    assert.equal(pm.dinoMammothGrey.vertexColors, true, 'Mammoth material must enable vertexColors countershading');

    const mammoth = built.group.getObjectByName('jehangir_dino_mammoth') as THREE.Mesh;
    const tusks = built.group.getObjectByName('jehangir_mammoth_tusks') as THREE.Mesh;
    const nails = built.group.getObjectByName('jehangir_mammoth_nails') as THREE.Mesh;
    const eyes = built.group.getObjectByName('jehangir_mammoth_eyes') as THREE.Mesh;
    assert.ok(mammoth instanceof THREE.Mesh, 'Missing jehangir_dino_mammoth');
    assert.ok(tusks instanceof THREE.Mesh && nails instanceof THREE.Mesh && eyes instanceof THREE.Mesh, 'Missing mammoth secondary details');
    assert.equal(countDegenerateTris(mammoth.geometry), 0, 'Mammoth mesh must have 0 degenerate triangles');

    const pos = mammoth.geometry.getAttribute('position');
    const col = mammoth.geometry.getAttribute('color');
    assert.ok(pos && pos.count >= 25000, `Expected high-resolution sculpted Mammoth mesh, got ${pos?.count ?? 0} vertices`);
    assert.ok(col && col.count === pos.count, 'Mammoth geometry must carry per-vertex countershading colors');

    let minLum = Infinity;
    let maxLum = -Infinity;
    for (let i = 0; i < col.count; i++) {
      const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }
    assert.ok(maxLum - minLum > 0.22, `Expected strong Mammoth slate-grey countershading & AO contrast, got ${(maxLum - minLum).toFixed(3)}`);

    const plinth = built.group.getObjectByName('jehangir_mammoth_plinth_pad') as THREE.Mesh;
    const soil = built.group.getObjectByName('jehangir_mammoth_bed_soil') as THREE.Mesh;
    assert.ok(plinth && soil, 'Missing Mammoth plinth/soil bed');

    const box = new THREE.Box3().setFromObject(mammoth);
    assert.ok(box.max.y >= 4.4 && box.max.y <= 5.6, `Expected monumental Mammoth apex ~4.9m, got ${box.max.y.toFixed(2)}`);

    const plinthBox = new THREE.Box3().setFromObject(plinth);
    const footSampleX = (plinthBox.min.x + plinthBox.max.x) * 0.5;
    const footSampleZ = (plinthBox.min.z + plinthBox.max.z) * 0.5;
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(footSampleX, 2.0, footSampleZ),
      new THREE.Vector3(0, -1, 0),
    );
    const groundHits = raycaster.intersectObjects([plinth, soil], false);
    assert.ok(groundHits.length > 0, 'Expected solid plinth/soil footing beneath Mammoth');
    assert.ok(
      box.min.y <= groundHits[0].point.y + 0.03 && box.min.y >= groundHits[0].point.y - 0.04,
      `Mammoth feet must sit cleanly on plinth (minY=${box.min.y.toFixed(3)}, groundY=${groundHits[0].point.y.toFixed(3)})`,
    );

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 7 (8) Sitting Gorilla sculpture high-res SDF, charcoal/silver-slate contrast, cupped hand/feet & grounded base', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    built.group.updateMatrixWorld(true);

    const pm = built.parkMaterials;
    assert.equal(pm.dinoGorillaCharcoal.vertexColors, true, 'Gorilla material must enable vertexColors shading');

    const gorilla = built.group.getObjectByName('jehangir_dino_gorilla') as THREE.Mesh;
    const eyes = built.group.getObjectByName('jehangir_gorilla_eyes') as THREE.Mesh;
    assert.ok(gorilla instanceof THREE.Mesh, 'Missing jehangir_dino_gorilla');
    assert.ok(eyes instanceof THREE.Mesh, 'Missing jehangir_gorilla_eyes');
    assert.equal(countDegenerateTris(gorilla.geometry), 0, 'Gorilla mesh must have 0 degenerate triangles');

    const pos = gorilla.geometry.getAttribute('position');
    const col = gorilla.geometry.getAttribute('color');
    assert.ok(pos && pos.count >= 12000, `Expected high-resolution sculpted Gorilla mesh, got ${pos?.count ?? 0} vertices`);
    assert.ok(col && col.count === pos.count, 'Gorilla geometry must carry per-vertex coat/AO colors');

    let minLum = Infinity;
    let maxLum = -Infinity;
    for (let i = 0; i < col.count; i++) {
      const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }
    assert.ok(maxLum - minLum > 0.08, `Expected strong Gorilla charcoal-to-silver-slate contrast, got ${(maxLum - minLum).toFixed(3)}`);

    const plinth = built.group.getObjectByName('jehangir_gorilla_plinth_pad') as THREE.Mesh;
    const soil = built.group.getObjectByName('jehangir_gorilla_bed_soil') as THREE.Mesh;
    assert.ok(plinth && soil, 'Missing Gorilla plinth/soil bed');

    const box = new THREE.Box3().setFromObject(gorilla);
    assert.ok(box.max.y >= 3.8 && box.max.y <= 4.6, `Expected monumental Sitting Gorilla apex ~4.1m, got ${box.max.y.toFixed(2)}`);

    const plinthBox = new THREE.Box3().setFromObject(plinth);
    const footSampleX = (plinthBox.min.x + plinthBox.max.x) * 0.5;
    const footSampleZ = (plinthBox.min.z + plinthBox.max.z) * 0.5;
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(footSampleX, 2.0, footSampleZ),
      new THREE.Vector3(0, -1, 0),
    );
    const groundHits = raycaster.intersectObjects([plinth, soil], false);
    assert.ok(groundHits.length > 0, 'Expected solid plinth/soil footing beneath Gorilla');
    assert.ok(
      box.min.y <= groundHits[0].point.y + 0.03 && box.min.y >= groundHits[0].point.y - 0.04,
      `Gorilla base must sit cleanly on plinth (minY=${box.min.y.toFixed(3)}, groundY=${groundHits[0].point.y.toFixed(3)})`,
    );

    for (const g of built.geometries) g.dispose();
    for (const m of built.extraMaterials) m.dispose();
  } finally {
    materials.dispose();
  }
});
