import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  parsePersistedInteractionState,
  resolveNearestFocusedInteractable,
  serializeInteractionState,
  stepDampedHinge,
  WorldInteractionStore,
} from './WorldInteractionStore';
import { WorldInteractionController } from './WorldInteractionController';

test('WorldInteractionStore toggles open/closed state and syncs linked dynamic collider', () => {
  const store = new WorldInteractionStore('test_interactions_1');
  const colliderEvents: Array<{ id: string; active: boolean }> = [];
  store.attachDynamicColliderHandler((id, active) => {
    colliderEvents.push({ id, active });
  });

  store.register({
    id: 'empress_front_gate_left',
    kind: 'gate',
    label: 'Clock Tower Gate (Left)',
    openPrompt: 'Open Gate',
    closePrompt: 'Close Gate',
    isOpen: false,
    radiusMeters: 3.5,
    worldAnchor: { x: 0, y: 1.5, z: 0 },
    colliderId: 'col_empress_gate_left',
  });

  // Closed gate should have collider ACTIVE (blocking)
  assert.deepEqual(colliderEvents[colliderEvents.length - 1], {
    id: 'col_empress_gate_left',
    active: true,
  });

  const openRes = store.trigger('empress_front_gate_left');
  assert.equal(openRes.handled, true);
  assert.equal(openRes.nextOpen, true);
  assert.deepEqual(colliderEvents[colliderEvents.length - 1], {
    id: 'col_empress_gate_left',
    active: false,
  });

  const closeRes = store.trigger('empress_front_gate_left');
  assert.equal(closeRes.nextOpen, false);
  assert.deepEqual(colliderEvents[colliderEvents.length - 1], {
    id: 'col_empress_gate_left',
    active: true,
  });
});

test('resolveNearestFocusedInteractable picks closest within radius and prioritizes direct ray hit', () => {
  const records = [
    {
      id: 'bench_1',
      kind: 'bench' as const,
      label: 'Teak Bench',
      openPrompt: 'Sit Down',
      radiusMeters: 3.0,
      worldAnchor: { x: 1.2, y: 0.5, z: 0 },
    },
    {
      id: 'shutter_1',
      kind: 'shutter' as const,
      label: 'Bay 4 Shutter',
      openPrompt: 'Open Shutter',
      radiusMeters: 3.2,
      worldAnchor: { x: 2.5, y: 1.6, z: 0 },
    },
  ];

  const byProximity = resolveNearestFocusedInteractable({ x: 0, y: 0, z: 0 }, records);
  assert.equal(byProximity?.id, 'bench_1');

  const byRay = resolveNearestFocusedInteractable({ x: 0, y: 0, z: 0 }, records, 'shutter_1', 2.4);
  assert.equal(byRay?.id, 'shutter_1');

  const outOfRange = resolveNearestFocusedInteractable({ x: 25, y: 0, z: 0 }, records);
  assert.equal(outOfRange, null);
});

test('stepDampedHinge converges smoothly without overshoot', () => {
  let angle = 0;
  const target = Math.PI * 0.5;
  for (let i = 0; i < 40; i++) {
    angle = stepDampedHinge(angle, target, 2.5, 0.05);
    assert.ok(angle <= target, `Overshot target: ${angle} > ${target}`);
  }
  assert.equal(angle, target);
});

test('serializeInteractionState / parsePersistedInteractionState round-trips door and switch states', () => {
  const store = new WorldInteractionStore('test_interactions_persist');
  store.register({
    id: 'gate_a',
    kind: 'gate',
    label: 'Gate A',
    openPrompt: 'Open',
    isOpen: true,
    radiusMeters: 3,
    worldAnchor: { x: 0, y: 0, z: 0 },
  });
  store.register({
    id: 'wing_switch_east',
    kind: 'switch',
    label: 'East Wing Switch',
    openPrompt: 'Turn On',
    isActive: true,
    radiusMeters: 2,
    worldAnchor: { x: 1, y: 1, z: 0 },
  });

  const json = JSON.stringify(serializeInteractionState(store.getAll()));
  const restored = parsePersistedInteractionState(json);
  assert.equal(restored.doors.gate_a, true);
  assert.equal(restored.switches.wing_switch_east, true);
  assert.deepEqual(parsePersistedInteractionState('not-json').doors, {});
});

test('WorldInteractionController smoothly rotates a hinged Three.js Object3D pivot and emits focus/feedback', () => {
  const focusEvents: Array<string | null> = [];
  const toastMessages: string[] = [];
  const controller = new WorldInteractionController({
    onFocusChange: (f) => focusEvents.push(f?.id ?? null),
    onFeedback: (t) => toastMessages.push(t.message),
  });

  const pivot = new THREE.Group();
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.1), new THREE.MeshBasicMaterial());
  pivot.add(leaf);

  controller.registerHingeDoor(
    pivot,
    {
      id: 'empress_test_shutter',
      kind: 'shutter',
      label: 'Courtyard Shutter',
      openPrompt: 'Open Shutter',
      closePrompt: 'Close Shutter',
      isOpen: false,
      radiusMeters: 3.5,
      worldAnchor: { x: 0, y: 1, z: 0 },
    },
    { axis: 'y', closedAngleRad: 0, openAngleRad: Math.PI * 0.55, speedRadPerSec: 3.0 },
  );

  controller.update(0.016, { x: 1.0, y: 1.0, z: 0 });
  assert.equal(controller.getFocus()?.id, 'empress_test_shutter');

  const triggered = controller.triggerFocused();
  assert.equal(triggered?.handled, true);
  assert.equal(triggered?.nextOpen, true);
  assert.equal(toastMessages[0], 'Courtyard Shutter opened');

  for (let i = 0; i < 45; i++) {
    controller.update(0.03, { x: 1.0, y: 1.0, z: 0 });
  }
  assert.ok(Math.abs(pivot.rotation.y - Math.PI * 0.55) < 0.005);
  assert.equal(controller.getFocus()?.promptAction, 'Close Shutter');
  assert.ok(focusEvents.includes('empress_test_shutter'));

  leaf.geometry.dispose();
  (leaf.material as THREE.Material).dispose();
  controller.dispose();
});
