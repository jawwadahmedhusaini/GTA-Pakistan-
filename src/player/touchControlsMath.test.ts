import assert from 'node:assert/strict';
import test from 'node:test';
import { computeVirtualJoystickVector } from './touchControlsMath';

test('computeVirtualJoystickVector zeros inside radial deadzone while retaining subtle knob offset', () => {
  const res = computeVirtualJoystickVector(3, -3, 50, 0.14);
  assert.equal(res.forward, 0);
  assert.equal(res.strafe, 0);
  assert.equal(res.magnitude, 0);
  assert.equal(res.knobX, 3);
  assert.equal(res.knobY, -3);
});

test('computeVirtualJoystickVector maps screen-up to +forward and screen-right to +strafe and clamps knob radius', () => {
  const up = computeVirtualJoystickVector(0, -100, 48, 0.14);
  assert.ok(Math.abs(up.forward - 1) < 1e-6);
  assert.ok(Math.abs(up.strafe) < 1e-6);
  assert.ok(Math.abs(up.magnitude - 1) < 1e-6);
  assert.ok(Math.abs(up.knobY - -48) < 1e-6);

  const right = computeVirtualJoystickVector(80, 0, 48, 0.14);
  assert.ok(Math.abs(right.strafe - 1) < 1e-6);
  assert.ok(Math.abs(right.forward) < 1e-6);
  assert.ok(Math.abs(right.knobX - 48) < 1e-6);

  const halfUp = computeVirtualJoystickVector(0, -27.36, 48, 0.14);
  // rawRatio = 0.57 -> (0.57 - 0.14) / 0.86 = 0.50
  assert.ok(Math.abs(halfUp.forward - 0.5) < 0.01);
  assert.ok(Math.abs(halfUp.magnitude - 0.5) < 0.01);
});

test('computeVirtualJoystickVector normalizes diagonal input cleanly within unit circle', () => {
  const diag = computeVirtualJoystickVector(100, -100, 48, 0.14);
  const mag = Math.hypot(diag.forward, diag.strafe);
  assert.ok(Math.abs(mag - 1) < 1e-5);
  assert.ok(Math.hypot(diag.knobX, diag.knobY) <= 48.001);
});
