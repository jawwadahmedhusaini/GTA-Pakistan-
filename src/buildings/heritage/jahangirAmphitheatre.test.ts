import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildJahangirParkSite } from './JahangirParkBuilder';
import {
  JAHANGIR_AMPHITHEATRE_GROUP_NAME,
  JAHANGIR_PARK_OSM_ID,
  type JahangirParkCameraPreset,
} from './JahangirParkSiteData';

function createHeadlessStubMaterials(): HeritageMaterials {
  const mat = new THREE.MeshStandardMaterial({ name: 'stub' });
  return new Proxy(
    { dispose: () => mat.dispose() } as Record<string, unknown>,
    { get: (t, p) => (p in t ? t[p as string] : mat) },
  ) as unknown as HeritageMaterials;
}

function loadProcessedDataset(): ProcessedMapDataset {
  const fullPath = path.resolve(process.cwd(), 'data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as ProcessedMapDataset;
}

test('Stage 2 Amphitheatre (1) Solid grounded base — zero floating tiers, risers, retaining walls, or stage', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });
    assert.equal(built.group.userData.stage2AmphiUpgraded, true);

    const amphi = built.group.getObjectByName(JAHANGIR_AMPHITHEATRE_GROUP_NAME);
    assert.ok(amphi, 'Amphitheatre group missing');
    assert.equal(amphi.userData.stage2AmphiUpgraded, true);

    built.group.updateMatrixWorld(true);

    const groundedNames = [
      'amphi_stage_apron_floor',
      'amphi_outer_curb_wall',
      'amphi_rear_retaining_wall_solid',
      'amphi_upper_promenade_deck',
      'amphi_grass_tier_0',
      'amphi_grass_tier_1',
      'amphi_grass_tier_2',
      'amphi_grass_tier_3',
      'amphi_grass_tier_4',
      'amphi_grass_tier_5',
      'amphi_ochre_riser_0',
      'amphi_ochre_riser_1',
      'amphi_ochre_riser_2',
      'amphi_ochre_riser_3',
      'amphi_ochre_riser_4',
      'amphi_ochre_riser_5',
      'amphi_radial_access_stairs',
      'amphi_stage_raised_deck',
      'amphi_stage_side_stairs',
      'amphi_stage_wave_backdrop_wall',
      'amphi_stage_wing_plinth',
    ];
    for (const name of groundedNames) {
      const obj = amphi.getObjectByName(name);
      assert.ok(obj, `Missing grounded amphitheatre part: ${name}`);
      const box = new THREE.Box3().setFromObject(obj);
      assert.ok(
        box.min.y < 0.0,
        `${name} must extend solidly below ground datum y=0.0 (got min.y=${box.min.y.toFixed(4)})`,
      );
      assert.ok(
        box.min.y >= -0.05,
        `${name} must stay within park bounds min.y >= -0.05 (got min.y=${box.min.y.toFixed(4)})`,
      );
    }

    const amphiBox = new THREE.Box3().setFromObject(amphi);
    assert.ok(amphiBox.min.y >= -0.05, `Amphitheatre min.y=${amphiBox.min.y} violated >= -0.05`);

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    stub.dispose();
  }
});

test('Stage 2 Amphitheatre (2) True north-northeast stage orientation, pergola colonnade, step lights & 5 presets', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });
    const amphi = built.group.getObjectByName(JAHANGIR_AMPHITHEATRE_GROUP_NAME)!;
    built.group.updateMatrixWorld(true);

    // Stage must sit at the north-northeast apex (z < -50), facing SSW into the seating bowl (toward centroid)
    const stageObj = amphi.getObjectByName('amphi_stage_pad_provisional')!;
    assert.ok(stageObj, 'Missing stage group');
    const stageWorld = new THREE.Vector3();
    stageObj.getWorldPosition(stageWorld);
    assert.ok(stageWorld.z < -50, `Stage must sit at north-northeast apex (z < -50), got z=${stageWorld.z.toFixed(2)}`);

    const stageForward = new THREE.Vector3(0, 0, 1).applyQuaternion(
      stageObj.getWorldQuaternion(new THREE.Quaternion()),
    );
    const toCentroid = new THREE.Vector3(
      built.sitePlan.amphitheatreCentroid.x - stageWorld.x,
      0,
      built.sitePlan.amphitheatreCentroid.z - stageWorld.z,
    ).normalize();
    assert.ok(
      stageForward.dot(toCentroid) > 0.9,
      `Stage must face directly into the bowl (dot=${stageForward.dot(toCentroid).toFixed(3)})`,
    );

    const detailParts = [
      'amphi_perimeter_coping_cap',
      'amphi_rear_wall_coping',
      'amphi_promenade_masonry_podium',
      'amphi_flank_wing_copings',
      'amphi_riser_coping_lips',
      'amphi_riser_light_housings',
      'amphi_riser_step_lights',
      'amphi_rear_pergola',
      'amphi_pergola_pier_plinths',
      'amphi_pergola_piers',
      'amphi_pergola_pier_bands',
      'amphi_pergola_pier_caps',
      'amphi_pergola_long_beams',
      'amphi_pergola_rafters',
      'amphi_flank_clipped_hedges',
      'amphi_stage_floor_cap',
    ];
    for (const name of detailParts) {
      assert.ok(amphi.getObjectByName(name), `Missing Stage 2 amphitheatre detail part: ${name}`);
    }

    const presets = built.group.userData.stage2AmphiCameraPresets as JahangirParkCameraPreset[];
    assert.equal(presets.length, 5, 'Must expose 5 Stage 2 amphitheatre inspection camera presets');
    for (const id of [
      'amphi_hero_bowl',
      'amphi_rear_base_check',
      'amphi_stage_closeup',
      'amphi_pergola_riser_detail',
      'amphi_elevated_overview',
    ]) {
      const p = presets.find((item) => item.id === id);
      assert.ok(p, `Missing camera preset ${id}`);
      for (const v of [...p.position, ...p.target, p.fov]) {
        assert.ok(Number.isFinite(v), `Non-finite value in preset ${id}`);
      }
    }

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    stub.dispose();
  }
});

test('Stage 2 Amphitheatre (3) Outward wall normals & raycast-verified solid podium under all pergola piers', () => {
  const ds = loadProcessedDataset();
  const parkLu = ds.landUse.find((lu) => lu.osmId === JAHANGIR_PARK_OSM_ID)!;
  const stub = createHeadlessStubMaterials();
  try {
    const built = buildJahangirParkSite(parkLu, ds, stub, false, { textureSize: 128 });
    const amphi = built.group.getObjectByName(JAHANGIR_AMPHITHEATRE_GROUP_NAME)!;
    built.group.updateMatrixWorld(true);

    // 1. Check outward vertical normals on outer retaining wall and promenade podium
    const rearWall = amphi.getObjectByName('amphi_rear_retaining_wall_solid') as THREE.Mesh;
    assert.ok(rearWall?.isMesh, 'amphi_rear_retaining_wall_solid must be a Mesh');

    // Estimate bowl center from centroid & inner riser ring
    const stageWorld = new THREE.Vector3();
    amphi.getObjectByName('amphi_stage_pad_provisional')!.getWorldPosition(stageWorld);
    const stageForward = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(amphi.getObjectByName('amphi_stage_pad_provisional')!.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();
    const bowlCenterEst = stageWorld.clone().addScaledVector(stageForward, -2.8);

    const checkArcNormals = (meshName: string) => {
      const m = amphi.getObjectByName(meshName) as THREE.Mesh;
      assert.ok(m?.isMesh, `Missing ${meshName}`);
      const pos = m.geometry.getAttribute('position');
      assert.ok(pos, `${meshName} missing position`);
      let minR = Infinity;
      let maxR = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i) - bowlCenterEst.x, pos.getZ(i) - bowlCenterEst.z);
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
      const midR = (minR + maxR) * 0.5;
      let outerOk = 0;
      let outerBad = 0;
      let innerOk = 0;
      let innerBad = 0;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const ab = new THREE.Vector3();
      const ac = new THREE.Vector3();
      const triN = new THREE.Vector3();
      const triMid = new THREE.Vector3();
      for (let i = 0; i + 2 < pos.count; i += 3) {
        a.fromBufferAttribute(pos, i);
        b.fromBufferAttribute(pos, i + 1);
        c.fromBufferAttribute(pos, i + 2);
        ab.subVectors(b, a);
        ac.subVectors(c, a);
        triN.crossVectors(ab, ac).normalize();
        if (Math.abs(triN.y) > 0.25) continue; // only vertical walls
        triMid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
        const rad = new THREE.Vector3(triMid.x - bowlCenterEst.x, 0, triMid.z - bowlCenterEst.z);
        const rLen = rad.length();
        if (rLen < 1) continue;
        const dot = triN.dot(rad.clone().divideScalar(rLen));
        // Skip end caps where normal is tangential (|dot| < 0.35)
        if (Math.abs(dot) < 0.35) continue;
        const rA = Math.hypot(a.x - bowlCenterEst.x, a.z - bowlCenterEst.z);
        const rB = Math.hypot(b.x - bowlCenterEst.x, b.z - bowlCenterEst.z);
        const rC = Math.hypot(c.x - bowlCenterEst.x, c.z - bowlCenterEst.z);
        const maxVertR = Math.max(rA, rB, rC);
        if (maxVertR > midR) {
          if (dot > 0) outerOk++;
          else outerBad++;
        } else {
          if (dot < 0) innerOk++;
          else innerBad++;
        }
      }
      assert.ok(outerOk > 10, `${meshName} expected outward vertical faces, got outerOk=${outerOk}`);
      assert.equal(outerBad, 0, `${meshName} had ${outerBad} inverted outer wall triangles`);
      assert.ok(innerOk > 10, `${meshName} expected inward vertical faces, got innerOk=${innerOk}`);
      assert.equal(innerBad, 0, `${meshName} had ${innerBad} inverted inner wall triangles`);
    };

    checkArcNormals('amphi_rear_retaining_wall_solid');
    checkArcNormals('amphi_upper_promenade_deck');
    checkArcNormals('amphi_ochre_riser_0');
    checkArcNormals('amphi_ochre_riser_5');

    // Check outer curb wall outward vs inward faces against park amphitheatre centroid
    const curbMesh = amphi.getObjectByName('amphi_outer_curb_wall') as THREE.Mesh;
    assert.ok(curbMesh?.isMesh);
    const cPos = curbMesh.geometry.getAttribute('position');
    const cCent = built.sitePlan.amphitheatreCentroid;
    let curbOuterOk = 0;
    let curbOuterBad = 0;
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const fn = new THREE.Vector3();
    const fm = new THREE.Vector3();
    for (let i = 0; i + 2 < cPos.count; i += 3) {
      va.fromBufferAttribute(cPos, i);
      vb.fromBufferAttribute(cPos, i + 1);
      vc.fromBufferAttribute(cPos, i + 2);
      e1.subVectors(vb, va);
      e2.subVectors(vc, va);
      fn.crossVectors(e1, e2).normalize();
      if (Math.abs(fn.y) > 0.25) continue;
      fm.copy(va).add(vb).add(vc).multiplyScalar(1 / 3);
      const rad = new THREE.Vector3(fm.x - cCent.x, 0, fm.z - cCent.z).normalize();
      const d = fn.dot(rad);
      if (d > 0.35) curbOuterOk++;
      else if (d < -0.35) {
        // Inner face of ring band — verify it's closer to centroid than outer face at same angle
        curbOuterBad++;
      }
    }
    assert.ok(curbOuterOk > 10, `amphi_outer_curb_wall must have outward-facing outer wall (got ${curbOuterOk})`);
    // Roughly equal outer (+1) and inner (-1) faces on a closed band
    assert.ok(Math.abs(curbOuterOk - curbOuterBad) <= 8, `amphi_outer_curb_wall face balance off: +${curbOuterOk}/-${curbOuterBad}`);

    // 2. Raycast straight down beneath EVERY pergola pier to confirm solid support at topPromenadeY = 2.32
    const piers = amphi.getObjectByName('amphi_pergola_piers') as THREE.InstancedMesh;
    const promDeck = amphi.getObjectByName('amphi_upper_promenade_deck') as THREE.Mesh;
    const promPodium = amphi.getObjectByName('amphi_promenade_masonry_podium') as THREE.Mesh;
    assert.ok(piers?.isInstancedMesh && piers.count >= 20, `Expected >=20 pergola piers, got ${piers?.count}`);
    const raycaster = new THREE.Raycaster();
    const m4 = new THREE.Matrix4();
    const pWorld = new THREE.Vector3();
    for (let idx = 0; idx < piers.count; idx++) {
      piers.getMatrixAt(idx, m4);
      pWorld.setFromMatrixPosition(m4).applyMatrix4(piers.matrixWorld);
      raycaster.set(new THREE.Vector3(pWorld.x, 2.5, pWorld.z), new THREE.Vector3(0, -1, 0));
      const hits = raycaster.intersectObjects([promDeck, promPodium], false);
      assert.ok(
        hits.length > 0 && hits[0].point.y >= 2.25,
        `Pergola pier #${idx} at (${pWorld.x.toFixed(2)}, ${pWorld.z.toFixed(2)}) has NO solid podium beneath it!`,
      );
    }

    // 3. Outside horizontal raycast toward the rear pergola wall must hit solid ochre retaining wall FIRST
    const outerMid = new THREE.Vector3(
      bowlCenterEst.x + stageForward.x * 48,
      1.35,
      bowlCenterEst.z + stageForward.z * 48,
    );
    const inwardDir = new THREE.Vector3(-stageForward.x, 0, -stageForward.z).normalize();
    raycaster.set(outerMid, inwardDir);
    const wallHits = raycaster.intersectObjects([rearWall, promPodium], false);
    assert.ok(
      wallHits.length > 0 && wallHits[0].object === rearWall,
      'Outside horizontal sightline at y=1.35m must hit solid front-facing amphi_rear_retaining_wall_solid!',
    );

    built.geometries.forEach((g) => g.dispose());
    built.parkMaterials.dispose();
  } finally {
    stub.dispose();
  }
});

