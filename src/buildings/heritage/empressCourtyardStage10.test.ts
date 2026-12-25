import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildEmpressMarketMonument } from './EmpressMarketBuilder';
import {
  resolveEmpressMarketFrame,
  sampleEmpressMarketElevation,
  resolveEmpressMarketElevatedPosition,
} from './empressMarketColliders';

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

function loadEmpressDataset() {
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  const raw = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
  const empress = raw.buildings.find((b) => b.osmId === 'relation/9463320');
  const grounds = raw.landUse.find((lu) => lu.osmId === 'way/681523985');
  assert.ok(empress, 'Expected Empress Market (relation/9463320) in processed Saddar dataset');
  return { empress, grounds };
}

test('Stage 10: courtyard benches have backrest/armrests, seated viewpoints, and clear return positions', () => {
  const { empress, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empress, grounds, palette.materials, false);
  const { benches } = built.interactiveRig;

  assert.equal(benches.length, 4, 'Expected 4 sittable courtyard benches');
  const uniqueIds = new Set<string>();
  const controller = new WorldInteractionController();

  for (const bench of benches) {
    assert.equal(uniqueIds.has(bench.id), false, `Duplicate bench id ${bench.id}`);
    uniqueIds.add(bench.id);

    let meshCount = 0;
    bench.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    });
    // 2 legs + 1 seat + 2 back posts + 2 back slats + 2 arm posts + 2 arm rails = 11
    assert.ok(meshCount >= 11, `${bench.id} expected >= 11 meshes (with backrest/arms), got ${meshCount}`);

    // Standing return point must sit farther from the fountain than seat anchor
    const seatDist = Math.hypot(
      bench.seatWorldPos.x - bench.lookAtWorldPos.x,
      bench.seatWorldPos.z - bench.lookAtWorldPos.z,
    );
    const returnDist = Math.hypot(
      bench.standReturnWorldPos.x - bench.lookAtWorldPos.x,
      bench.standReturnWorldPos.z - bench.lookAtWorldPos.z,
    );
    assert.ok(returnDist > seatDist + 0.8, `${bench.id} return point should step clear behind bench`);

    controller.registerInteractableObject(bench.group, {
      id: bench.id,
      kind: 'bench',
      label: bench.label,
      openPrompt: 'Sit on Bench',
      isActive: true,
      radiusMeters: 2.9,
      worldAnchor: bench.worldAnchor,
      onInteract: () => ({
        handled: true,
        id: bench.id,
        kind: 'bench',
        message: bench.label,
      }),
    });
  }

  const trigger = controller.triggerById(benches[0].id);
  assert.equal(trigger.handled, true);
  assert.equal(trigger.kind, 'bench');

  controller.dispose();
  palette.dispose();
});

test('Stage 10: heritage plaques, fountain valve toggle, and Clock Tower spiral stair overlook rig are valid and interactive', () => {
  const { empress, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empress, grounds, palette.materials, false);
  const { plaques, fountainValve, towerStair } = built.interactiveRig;

  assert.equal(plaques.length, 4, 'Expected 4 engraved heritage plaques');
  const plaqueIds = new Set<string>();
  const controller = new WorldInteractionController();

  for (const plaque of plaques) {
    assert.equal(plaqueIds.has(plaque.id), false, `Duplicate plaque id ${plaque.id}`);
    plaqueIds.add(plaque.id);
    assert.ok(plaque.body.length >= 2, `${plaque.id} should include historical description paragraphs`);
    assert.ok(plaque.facts.length >= 4, `${plaque.id} should include at least 4 architectural facts`);
    controller.registerInteractableObject(plaque.group, {
      id: plaque.id,
      kind: 'plaque',
      label: plaque.title,
      openPrompt: 'Read Plaque',
      isActive: true,
      radiusMeters: 2.8,
      worldAnchor: plaque.worldAnchor,
      onInteract: () => ({
        handled: true,
        id: plaque.id,
        kind: 'plaque',
        message: plaque.title,
      }),
    });
  }

  assert.equal(plaqueIds.has('empress_plaque_history'), true);
  assert.equal(plaqueIds.has('empress_plaque_fountain'), true);
  assert.equal(plaqueIds.has('empress_plaque_neem'), true);
  assert.equal(plaqueIds.has('empress_plaque_clock'), true);

  // Fountain valve toggles live water rig visibility and rotates wheel
  const liveWater = built.group.getObjectByName('empress_courtyard_fountain_live_water');
  assert.ok(liveWater, 'Expected courtyard live fountain water group');
  assert.equal(fountainValve.isFlowOn(), true);
  built.fountainUpdate(1.0, 0.2);
  assert.equal(liveWater.visible, true);

  fountainValve.setFlowOn(false);
  assert.equal(fountainValve.isFlowOn(), false);
  assert.equal(liveWater.visible, false);
  assert.ok(Math.abs(fountainValve.wheelPivot.rotation.y) > 0.5, 'Valve wheel should rotate when closed');

  built.fountainUpdate(2.0, 0.2);
  assert.equal(liveWater.visible, false, 'fountainUpdate must respect paused fountain valve state');

  fountainValve.setFlowOn(true);
  built.fountainUpdate(3.0, 0.2);
  assert.equal(liveWater.visible, true);

  // Clock Tower spiral stair overlook rises cleanly to vestibule gallery (~8.5m+)
  assert.equal(towerStair.id, 'empress_tower_stair_up');
  assert.ok(
    towerStair.galleryWorldPos.y >= 9.5 && towerStair.galleryWorldPos.y <= 11.2,
    `Expected gallery eye-level height around ~10.36m, got ${towerStair.galleryWorldPos.y.toFixed(2)}m`,
  );
  const returnClearance = Math.hypot(
    towerStair.groundReturnWorldPos.x - towerStair.bottomAnchor.x,
    towerStair.groundReturnWorldPos.z - towerStair.bottomAnchor.z,
  );
  assert.ok(returnClearance >= 0.8, 'Tower stair return point should step clear of the spiral base');

  controller.registerInteractableObject(towerStair.stairGroup, {
    id: towerStair.id,
    kind: 'stair',
    label: towerStair.label,
    openPrompt: 'Ascend Clock Tower',
    isActive: true,
    radiusMeters: 3.1,
    worldAnchor: towerStair.bottomAnchor,
    onInteract: () => ({
      handled: true,
      id: towerStair.id,
      kind: 'stair',
      message: towerStair.label,
    }),
  });

  assert.equal(controller.triggerById(towerStair.id).handled, true);
  assert.equal(controller.triggerById('empress_plaque_history').handled, true);

  controller.dispose();
  palette.dispose();
});

test('Stage 10: Empress Market spiral staircase climbing, elevation progression, and elevated terrace clamping', () => {
  const { empress, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empress, grounds, palette.materials, false);
  const { towerStair } = built.interactiveRig;
  const frame = resolveEmpressMarketFrame(empress);

  assert.ok(frame, 'Expected valid EmpressMarketFrame');
  assert.equal(Boolean(towerStair.topAnchor), true, 'Expected topAnchor on towerStair');

  // Test courtyard walker elevation underneath landing stays at 0.36m (sampling nearby courtyard paving)
  const underLandingX = frame.centerX + (-1.5) * frame.cosYaw + (frame.courtyardEdgeZ + frame.stairDirZ * 2.0) * frame.sinYaw;
  const underLandingZ = frame.centerZ - (-1.5) * frame.sinYaw + (frame.courtyardEdgeZ + frame.stairDirZ * 2.0) * frame.cosYaw;
  const groundElev = sampleEmpressMarketElevation(underLandingX, underLandingZ, 0.36, frame);
  assert.equal(groundElev, 0.36, 'Courtyard walker underneath landing must stay at 0.36m paving');

  // Test continuous helical climb along spiral staircase from 0.36m up to top landing (8.81m) and terrace (8.37m)
  const spiralWorldX = frame.centerX + frame.spiralX * frame.cosYaw + frame.spiralZ * frame.sinYaw;
  const spiralWorldZ = frame.centerZ - frame.spiralX * frame.sinYaw + frame.spiralZ * frame.cosYaw;

  const step1Y = sampleEmpressMarketElevation(spiralWorldX + 0.5, spiralWorldZ, 0.36, frame);
  assert.ok(step1Y >= 0.36 && step1Y < 2.5, `Lower spiral step elevation should be reasonable, got ${step1Y}`);

  const midY = sampleEmpressMarketElevation(spiralWorldX + 0.5, spiralWorldZ, 4.5, frame);
  assert.ok(midY >= 3.5 && midY <= 5.8, `Mid-spiral elevation should be around ~4.5m, got ${midY}`);

  const topLandingY = sampleEmpressMarketElevation(
    frame.centerX + (-3.1) * frame.cosYaw + (frame.courtyardEdgeZ + frame.stairDirZ * 0.45) * frame.sinYaw,
    frame.centerZ - (-3.1) * frame.sinYaw + (frame.courtyardEdgeZ + frame.stairDirZ * 0.45) * frame.cosYaw,
    8.5,
    frame,
  );
  assert.ok(topLandingY >= 8.35 && topLandingY <= 8.85, `Top landing elevation should be ~8.37m - 8.81m, got ${topLandingY}`);

  // Test elevated boundary clamping on Vestibule Roof Terrace
  const clamped = resolveEmpressMarketElevatedPosition(frame.centerX + 15.0 * frame.cosYaw, frame.centerZ + 15.0 * frame.sinYaw, 8.37, frame);
  assert.ok(clamped !== null, 'Elevated position resolver should clamp out-of-bounds roof walkers');
});
