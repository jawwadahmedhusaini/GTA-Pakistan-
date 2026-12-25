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
  let degenerate = 0;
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
    if (cross.lengthSq() < 1e-12) degenerate += 1;
  }
  return degenerate;
}

test('Stage 5 Botanicals: Full 4-map PBR + AO on Neem bark, branch cards, palms, skirts, hedges & Ixora blossoms', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 256 });
    const mats = built.parkMaterials;

    assert.match(String(built.group.userData.stage), /^JP-STAGE(?:[5-9]|[1-9]\d+)-/);
    assert.equal(built.group.userData.stage5BotanicalsUpgraded, true);

    const pbrBotanicalMats = [
      mats.neemBark,
      mats.neemBranchCard,
      mats.limewashBark,
      mats.palmBark,
      mats.palmCrownSkirt,
      mats.palmFrond,
      mats.hedgeFoliage,
      mats.hedgeSprigCard,
      mats.ixoraFlowerBed,
      mats.ixoraBlossomCard,
    ];
    for (const m of pbrBotanicalMats) {
      assert.ok(m.map, `${m.name} must have diffuse albedo map`);
      assert.ok(m.normalMap, `${m.name} must have normalMap`);
      assert.ok(m.roughnessMap, `${m.name} must have roughnessMap`);
      assert.ok(m.aoMap, `${m.name} must have aoMap`);
      assert.equal(m.aoMap.channel, 0, `${m.name} aoMap must sample UV0`);
    }

    for (const cardMat of [
      mats.neemBranchCard,
      mats.palmFrond,
      mats.hedgeSprigCard,
      mats.ixoraBlossomCard,
      mats.grassTuft,
    ]) {
      assert.ok(cardMat.alphaTest >= 0.3, `${cardMat.name} must use crisp alphaTest`);
      assert.equal(cardMat.depthWrite, true, `${cardMat.name} must keep depthWrite=true`);
      assert.equal(cardMat.side, THREE.DoubleSide, `${cardMat.name} must render DoubleSide`);
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});

test('Stage 5 Botanicals: Showcase instanced assemblies exist, stay grounded (min.y >= -0.05), zero degenerate triangles, and expose 5 camera presets', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const materials = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, materials, false, { textureSize: 128 });
    const requiredNames = [
      'jehangir_tree_trunks',
      'jehangir_tree_canopies',
      'jehangir_tree_limewash_collars',
      'jehangir_tree_pit_kerbs',
      'jehangir_tree_mulch_rings',
      'jehangir_palm_trunks',
      'jehangir_palm_crown_skirts',
      'jehangir_palm_crowns',
      'jehangir_hedges',
      'jehangir_hedge_sprig_cards',
      'jehangir_ixora_beds',
      'jehangir_ixora_blossom_cards',
      'jehangir_grass_tufts',
    ];

    const box = new THREE.Box3();
    for (const name of requiredNames) {
      const inst = built.group.getObjectByName(name) as THREE.InstancedMesh | undefined;
      assert.ok(inst instanceof THREE.InstancedMesh, `Expected InstancedMesh ${name}`);
      assert.ok(inst.count > 0, `${name} must have instances`);
      assert.equal(
        countDegenerateTris(inst.geometry),
        0,
        `${name} geometry must have 0 degenerate triangles`,
      );
      inst.computeBoundingBox();
      box.setFromObject(inst);
      assert.ok(
        box.min.y >= -0.05,
        `${name} world min.y=${box.min.y.toFixed(4)} violates ground floor >= -0.05`,
      );
      assert.ok(box.max.y <= 35, `${name} world max.y=${box.max.y.toFixed(2)} exceeds 35 m`);
    }

    const trunkInst = built.group.getObjectByName('jehangir_tree_trunks') as THREE.InstancedMesh;
    const canopyInst = built.group.getObjectByName('jehangir_tree_canopies') as THREE.InstancedMesh;
    assert.equal(trunkInst.material, built.parkMaterials.neemBark);
    assert.equal(canopyInst.material, built.parkMaterials.neemBranchCard);
    assert.ok(canopyInst.geometry.getAttribute('uv1'), 'Neem canopy geometry must supply uv1');

    const palmCrownInst = built.group.getObjectByName('jehangir_palm_crowns') as THREE.InstancedMesh;
    const palmTriPerTree =
      (palmCrownInst.geometry.index
        ? palmCrownInst.geometry.index.count
        : palmCrownInst.geometry.attributes.position.count) / 3;
    assert.ok(palmTriPerTree >= 22 * 24, `Expected rich 22-frond palm crown tris, got ${palmTriPerTree}`);

    const presets = built.group.userData.stage5BotanicalsCameraPresets as JahangirParkCameraPreset[];
    assert.equal(presets.length, 5, 'Must expose all 5 Stage 5 botanical inspection presets');
    for (const p of presets) {
      for (const v of [...p.position, ...p.target, p.fov]) {
        assert.ok(Number.isFinite(v), `Non-finite camera coordinate in preset ${p.id}`);
      }
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    materials.dispose();
  }
});
