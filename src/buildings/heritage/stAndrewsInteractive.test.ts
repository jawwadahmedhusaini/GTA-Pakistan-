import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { CollisionWorld } from '../../physics/collisionWorld';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildStAndrewsKirk } from './StAndrewsKirkBuilder';
import {
  buildStAndrewsColliders,
  isOnStAndrewsTowerStairClimb,
  resolveStAndrewsCompoundGates,
  resolveStAndrewsKirkFrame,
  resolveStAndrewsTowerElevatedPosition,
  sampleStAndrewsElevation,
  ST_ANDREWS_DYNAMIC_COLLIDER_IDS,
  ST_ANDREWS_TOWER_STAIR_SPEC,
  stAndrewsLocalToWorld,
  stAndrewsWorldToLocal,
} from './stAndrewsColliders';
import { buildStAndrewsCompoundProps } from './StAndrewsPropsBuilder';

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

function loadDataset(): ProcessedMapDataset {
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  return JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
}

test('St. Andrew frame, colliders, gates, and continuous floor elevation match dataset', () => {
  const dataset = loadDataset();
  const kirk = dataset.buildings.find((b) => b.osmId === 'way/782313857');
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/909203137');
  assert.ok(kirk, 'Expected St. Andrew kirk way/782313857 in dataset');
  assert.ok(compound, 'Expected St. Andrew compound way/909203137 in dataset');

  const frame = resolveStAndrewsKirkFrame(kirk);
  assert.ok(frame, 'Expected resolved kirk frame');
  assert.ok(frame.spanZ > 36 && frame.spanZ < 39, `Unexpected spanZ=${frame.spanZ}`);

  const gates = resolveStAndrewsCompoundGates(compound.pointsLocal, frame);
  assert.equal(gates.length, 3, 'Expected south, east, and west compound gates');
  const tags = new Set(gates.map((g) => g.tag));
  assert.deepEqual(tags, new Set(['south', 'east', 'west']));

  const builtCols = buildStAndrewsColliders({ compound, kirk });
  assert.ok(builtCols, 'Expected colliders result');

  const world = new CollisionWorld();
  world.registerMany(builtCols.colliders);

  // All 4 dynamic doors/gates start open (walkable)
  for (const dynId of Object.values(ST_ANDREWS_DYNAMIC_COLLIDER_IDS)) {
    const entry = world.get(dynId);
    assert.ok(entry, `Expected dynamic collider ${dynId}`);
    assert.equal(entry.active, false, `${dynId} must start open`);
  }

  // Walking through each open gate stays unobstructed, closing blocks it
  for (const gate of gates) {
    const openPos = world.resolveCircle(gate.center.x, gate.center.z, 0.36);
    assert.ok(
      Math.hypot(openPos.x - gate.center.x, openPos.z - gate.center.z) < 0.08,
      `Open gate ${gate.tag} should be clear to walk through`,
    );

    world.setColliderActive(gate.colliderId, true);
    const closedPos = world.resolveCircle(gate.center.x, gate.center.z, 0.36);
    assert.ok(
      Math.hypot(closedPos.x - gate.center.x, closedPos.z - gate.center.z) > 0.25,
      `Closed gate ${gate.tag} must push explorer back`,
    );
    world.setColliderActive(gate.colliderId, false);
  }

  // Main porch entrance doorway is open by default and blocked when shut
  const doorMid = stAndrewsLocalToWorld(frame.entranceCenterU, -frame.aisleT + 0.12, frame);
  const doorOpen = world.resolveCircle(doorMid.x, doorMid.z, 0.36);
  assert.ok(
    Math.hypot(doorOpen.x - doorMid.x, doorOpen.z - doorMid.z) < 0.08,
    'Open main porch doorway should be unobstructed',
  );
  world.setColliderActive(ST_ANDREWS_DYNAMIC_COLLIDER_IDS.portalMain, true);
  const doorClosed = world.resolveCircle(doorMid.x, doorMid.z, 0.36);
  assert.ok(
    Math.hypot(doorClosed.x - doorMid.x, doorClosed.z - doorMid.z) > 0.2,
    'Closed main porch doorway must block entry',
  );
  world.setColliderActive(ST_ANDREWS_DYNAMIC_COLLIDER_IDS.portalMain, false);

  // Central aisle, sanctuary center gap, and exterior porch stay freely walkable
  const aislePt = stAndrewsLocalToWorld(frame.uCenter, -16.0, frame);
  const aisleRes = world.resolveCircle(aislePt.x, aislePt.z, 0.36);
  assert.ok(Math.hypot(aisleRes.x - aislePt.x, aisleRes.z - aislePt.z) < 0.05);

  const railZ = frame.sanctStartZ - frame.sanctStep1Depth * 0.5 - 0.16;
  const railGapPt = stAndrewsLocalToWorld(frame.uCenter, railZ, frame);
  const railGapRes = world.resolveCircle(railGapPt.x, railGapPt.z, 0.36);
  assert.ok(Math.hypot(railGapRes.x - railGapPt.x, railGapRes.z - railGapPt.z) < 0.05);

  // Solid pews, altar, pulpit, and pipe organ must repel
  for (const [label, u, v] of [
    ['west_pews', frame.uCenter - 2.65, -16.0],
    ['east_pews', frame.uCenter + 2.65, -16.0],
    ['organ', frame.uCenter - 3.3, -frame.spanZ + 1.5],
    ['pulpit', frame.uCenter + 3.45, -33.2],
    ['altar', frame.uCenter, -34.75],
  ] as const) {
    const pt = stAndrewsLocalToWorld(u, v, frame);
    const res = world.resolveCircle(pt.x, pt.z, 0.36);
    assert.ok(
      Math.hypot(res.x - pt.x, res.z - pt.z) > 0.25,
      `Solid prop ${label} should block explorer`,
    );
  }

  // Continuous floor elevation across porch -> nave -> sanctuary steps -> deck
  const farOutside = stAndrewsLocalToWorld(frame.porchCenterU, 15.0, frame);
  const onPorch = stAndrewsLocalToWorld(frame.entranceCenterU, 1.4, frame);
  const onNave = stAndrewsLocalToWorld(frame.uCenter, -16.0, frame);
  const onStep1 = stAndrewsLocalToWorld(frame.uCenter, frame.sanctStartZ - 0.25, frame);
  const onSanct = stAndrewsLocalToWorld(frame.uCenter, -34.0, frame);

  assert.equal(sampleStAndrewsElevation(farOutside.x, farOutside.z, frame), 0);
  assert.equal(sampleStAndrewsElevation(onPorch.x, onPorch.z, frame), frame.porchFloorY);
  assert.equal(sampleStAndrewsElevation(onNave.x, onNave.z, frame), frame.interiorFloorY);
  assert.equal(sampleStAndrewsElevation(onStep1.x, onStep1.z, frame), frame.sanctStep1TopY);
  assert.equal(sampleStAndrewsElevation(onSanct.x, onSanct.z, frame), frame.sanctTopY);

  // East Bell Tower hollow interior, openable arched door, 5 stone entry steps, 8-turn spiral stairs & belfry deck
  const st = ST_ANDREWS_TOWER_STAIR_SPEC;
  const doorV = st.centerV + st.doorOffsetV;
  const tDoorMid = stAndrewsLocalToWorld(frame.uEastOuter - st.wallT * 0.5, doorV, frame);
  const tDoorOpen = world.resolveCircle(tDoorMid.x, tDoorMid.z, 0.34);
  assert.ok(
    Math.hypot(tDoorOpen.x - tDoorMid.x, tDoorOpen.z - tDoorMid.z) < 0.08,
    'Open East tower doorway should be unobstructed',
  );
  world.setColliderActive(ST_ANDREWS_DYNAMIC_COLLIDER_IDS.towerDoor, true);
  const tDoorClosed = world.resolveCircle(tDoorMid.x, tDoorMid.z, 0.34);
  assert.ok(
    Math.hypot(tDoorClosed.x - tDoorMid.x, tDoorClosed.z - tDoorMid.z) > 0.2,
    'Closed East tower doorway must block entry',
  );
  world.setColliderActive(ST_ANDREWS_DYNAMIC_COLLIDER_IDS.towerDoor, false);

  // Exterior East steps rise smoothly 0 -> 1.08 m
  const footOfSteps = stAndrewsLocalToWorld(frame.uEastOuter + st.outerStepRun + 0.3, doorV, frame);
  const midOfSteps = stAndrewsLocalToWorld(frame.uEastOuter + st.outerStepRun * 0.5, doorV, frame);
  const topOfSteps = stAndrewsLocalToWorld(frame.uEastOuter - 0.1, doorV, frame);
  const vestCenter = stAndrewsLocalToWorld(st.centerU, st.centerV, frame);
  assert.equal(sampleStAndrewsElevation(footOfSteps.x, footOfSteps.z, frame, 0), 0);
  const midStepY = sampleStAndrewsElevation(midOfSteps.x, midOfSteps.z, frame, 0.4);
  assert.ok(midStepY > 0.4 && midStepY < 0.7, `Mid tower step elevation=${midStepY}`);
  assert.equal(sampleStAndrewsElevation(topOfSteps.x, topOfSteps.z, frame, 0.9), st.baseFloorY);
  assert.equal(sampleStAndrewsElevation(vestCenter.x, vestCenter.z, frame, 1.08), st.baseFloorY);

  // Simulate walking up all 8 spiral turns continuously from 1.08 -> 20.05 m
  let simY: number = st.baseFloorY;
  const climbR = (st.innerRadius + st.outerRadius) * 0.5;
  const totalSamples = st.turns * 32;
  for (let i = 0; i <= totalSamples; i++) {
    const t = i / totalSamples;
    const theta = st.startAngleRad + t * st.turns * Math.PI * 2;
    const wp = stAndrewsLocalToWorld(
      st.centerU + Math.cos(theta) * climbR,
      st.centerV - Math.sin(theta) * climbR,
      frame,
    );
    const nextY = sampleStAndrewsElevation(wp.x, wp.z, frame, simY);
    assert.ok(nextY >= simY - 0.001, `Spiral climb dropped from ${simY} to ${nextY} at step ${i}`);
    simY = nextY;
  }
  assert.ok(
    Math.abs(simY - st.belfryDeckY) < 0.05,
    `Expected top of 8-turn spiral to reach belfry deck ${st.belfryDeckY}, got ${simY}`,
  );

  // Mid-spiral constraint holds climber inside handrail annulus [0.28, 1.18]
  assert.equal(isOnStAndrewsTowerStairClimb(vestCenter.x, vestCenter.z, 1.08, frame), false);
  const midSpiralOuter = stAndrewsLocalToWorld(st.centerU + 1.85, st.centerV, frame);
  assert.equal(isOnStAndrewsTowerStairClimb(midSpiralOuter.x, midSpiralOuter.z, 10.5, frame), false);
  const midSpiralOn = stAndrewsLocalToWorld(st.centerU + 0.85, st.centerV, frame);
  assert.equal(isOnStAndrewsTowerStairClimb(midSpiralOn.x, midSpiralOn.z, 10.5, frame), true);
  const clampedMid = resolveStAndrewsTowerElevatedPosition(midSpiralOuter.x, midSpiralOuter.z, 10.5, frame);
  assert.ok(clampedMid, 'Expected mid-spiral annulus clamp');
  const midLocal = stAndrewsWorldToLocal(clampedMid.x, clampedMid.z, frame);
  const midR = Math.hypot(midLocal.u - st.centerU, midLocal.v - st.centerV);
  assert.ok(midR >= 0.27 && midR <= 1.19, `Clamped mid-spiral radius=${midR} must be inside [0.28, 1.18]`);

  // Belfry Chamber free walking clamps cleanly within ±1.26 m and keeps deck elevation 20.05 m
  const belfryWalkPt = stAndrewsLocalToWorld(st.centerU + 0.9, st.centerV - 0.6, frame);
  const belfryFree = resolveStAndrewsTowerElevatedPosition(belfryWalkPt.x, belfryWalkPt.z, st.belfryDeckY, frame);
  assert.ok(belfryFree);
  assert.ok(Math.hypot(belfryFree.x - belfryWalkPt.x, belfryFree.z - belfryWalkPt.z) < 0.001);
  const belfryBeyond = stAndrewsLocalToWorld(st.centerU + 3.0, st.centerV - 3.0, frame);
  const belfryClamped = resolveStAndrewsTowerElevatedPosition(belfryBeyond.x, belfryBeyond.z, st.belfryDeckY, frame);
  assert.ok(belfryClamped);
  const bcLocal = stAndrewsWorldToLocal(belfryClamped.x, belfryClamped.z, frame);
  assert.ok(Math.abs(bcLocal.u - st.centerU) <= st.belfryWalkHalfSpan + 0.001);
  assert.ok(Math.abs(bcLocal.v - st.centerV) <= st.belfryWalkHalfSpan + 0.001);
  assert.equal(sampleStAndrewsElevation(belfryWalkPt.x, belfryWalkPt.z, frame, st.belfryDeckY), st.belfryDeckY);
});

test('St. Andrew kirk builder wires openable double doors with no sealed duplicate slab, interactive props, and damped bell', () => {
  const dataset = loadDataset();
  const kirk = dataset.buildings.find((b) => b.osmId === 'way/782313857');
  const compound = dataset.landUse.find((lu) => lu.osmId === 'way/909203137');
  assert.ok(kirk && compound);

  const frame = resolveStAndrewsKirkFrame(kirk);
  assert.ok(frame);

  const stubMats = createStubHeritageMaterials();
  const materials = stubMats.materials;
  const built = buildStAndrewsKirk(kirk, materials, false);
  const rig = built.interactiveRig;
  assert.ok(rig, 'Expected St. Andrew interior interactiveRig');

  // Verify jamb-hinged double entrance leaves exist and swing symmetrically inward
  assert.equal(rig.mainPortal.leaves.length, 2, 'Expected 2 hinged teak porch door leaves');
  const [leftLeaf, rightLeaf] = rig.mainPortal.leaves;
  assert.ok(leftLeaf.openAngleRad * rightLeaf.openAngleRad < 0, 'Door leaves must swing symmetrically opposite');

  // Ensure old sealed duplicate inner/porch slabs are completely absent
  const meshNames: string[] = [];
  built.group.traverse((obj) => {
    if (obj.name) meshNames.push(obj.name);
  });
  assert.ok(
    !meshNames.some((n) => n.endsWith('_porch_entrance_door')),
    'Old static porch_entrance_door slab must be removed',
  );
  assert.ok(
    !meshNames.some((n) => /inner_door_leaf/i.test(n)),
    'Duplicate static interior door leaf must be removed',
  );
  // Ensure hollow tower interior has real spiral stairs, East steps, hinged tower doors, and belfry deck
  assert.ok(
    !meshNames.some((n) => n.endsWith('_tower_lower_core')),
    'Solid tower lower core must be removed so the stairwell is hollow',
  );
  assert.ok(meshNames.some((n) => n.endsWith('_tower_spiral_treads')), 'Expected visible spiral treads');
  assert.ok(meshNames.some((n) => n.endsWith('_tower_spiral_handrail')), 'Expected visible brass handrail');
  for (let s = 0; s < 5; s++) {
    assert.ok(meshNames.some((n) => n.endsWith(`_tower_east_step_${s}`)), `Expected East entry step ${s}`);
  }
  assert.ok(meshNames.some((n) => n.endsWith('_tower_door_leaf_n')), 'Expected north hinged tower door leaf');
  assert.ok(meshNames.some((n) => n.endsWith('_tower_door_leaf_s')), 'Expected south hinged tower door leaf');
  for (const side of ['n', 's', 'w', 'e'] as const) {
    assert.ok(
      meshNames.some((n) => n.endsWith(`_tower_belfry_deck_${side}`)),
      `Expected belfry deck strip ${side}`,
    );
  }
  assert.equal(rig.towerDoor.leaves.length, 2, 'Expected 2 hinged East tower door leaves');
  assert.ok(rig.bellInteract.id === 'standrews_bell_ring');
  assert.ok(rig.belfryDownTrigger.id === 'standrews_bell_stair_down');

  // Verify interior toggles and playable organ voice activity
  rig.lightSwitch.setOn(false);
  assert.equal(rig.lightSwitch.isOn(), false);
  rig.lightSwitch.setOn(true);
  assert.equal(rig.lightSwitch.isOn(), true);

  rig.sanctuaryCandles.setLit(false);
  assert.equal(rig.sanctuaryCandles.isLit(), false);
  rig.sanctuaryCandles.setLit(true);
  assert.equal(rig.sanctuaryCandles.isLit(), true);
  rig.update(0.85, 2.5, 0.016);

  rig.pipeOrgan.setVoiceActivity(0.75);
  assert.equal(rig.pipeOrgan.getVoiceActivity(), 0.75);
  rig.pipeOrgan.update(0.5, 2.6);
  assert.equal(rig.pews.length, 4);
  assert.equal(rig.kneelers.length, 2);

  // Verify stand-return positions of pews and kneelers stay unobstructed
  const builtCols = buildStAndrewsColliders({ compound, kirk });
  assert.ok(builtCols);
  const world = new CollisionWorld();
  world.registerMany(builtCols.colliders);
  for (const seat of [...rig.pews, ...rig.kneelers]) {
    const res = world.resolveCircle(seat.standReturnWorldPos.x, seat.standReturnWorldPos.z, 0.34);
    assert.ok(
      Math.hypot(res.x - seat.standReturnWorldPos.x, res.z - seat.standReturnWorldPos.z) < 0.08,
      `Stand return for ${seat.id} should be unobstructed`,
    );
  }

  // Verify 1868 tower bell pendulum strike swings and damps smoothly
  rig.belfryStair.triggerStrike();
  let peakAngle = 0;
  for (let i = 0; i < 60; i++) {
    rig.belfryStair.update(0.016);
    peakAngle = Math.max(peakAngle, Math.abs(rig.belfryStair.getSwingAngle()));
  }
  assert.ok(peakAngle > 0.25, `Bell should swing visibly on strike (peak=${peakAngle})`);
  for (let i = 0; i < 360; i++) {
    rig.belfryStair.update(0.03);
  }
  assert.ok(Math.abs(rig.belfryStair.getSwingAngle()) < 0.05, 'Bell should damp back toward rest');

  // Verify compound props build cleanly with 3 gates, 4 benches, 4 plaques, 6 walkway lamp anchors
  const gates = resolveStAndrewsCompoundGates(compound.pointsLocal, frame);
  const compGeos: THREE.BufferGeometry[] = [];
  const compMats: THREE.Material[] = [];
  const compProps = buildStAndrewsCompoundProps({
    gates,
    frame,
    materials,
    castShadows: false,
    geometries: compGeos,
    extraMaterials: compMats,
  });
  assert.equal(compProps.rig.gates.length, 3);
  assert.equal(compProps.rig.benches.length, 4);
  assert.equal(compProps.rig.plaques.length, 4);
  assert.equal(compProps.lightAnchors.length, 6);
  compProps.rig.lampSwitch.setOn(false);
  assert.equal(compProps.rig.lampSwitch.isOn(), false);
  compProps.rig.lampSwitch.setOn(true);
  compProps.rig.update(0.9);

  for (const g of compGeos) g.dispose();
  for (const m of compMats) m.dispose();
  built.dispose();
  stubMats.dispose();
});
