import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyViewpointLookDelta,
  applyViewpointZoomDelta,
  createViewpointCameraState,
  DEFAULT_CAMERA_FOV,
  MAX_VIEWPOINT_FOV,
  MIN_VIEWPOINT_FOV,
  panViewpointByScreenDelta,
  stepViewpointMovement,
} from './viewpointCamera';

test('ViewpointCameraState preserves initial look direction and supports rotate, pan, move, and zoom', () => {
  const state = createViewpointCameraState(
    'spire_overlook',
    { x: 10, y: 23.55, z: 5 },
    { x: -18, y: 12.6, z: 2 },
  );
  assert.equal(state.fov, DEFAULT_CAMERA_FOV);

  // Initial look vector aligns with camPos -> lookAt
  const initial = stepViewpointMovement(state, { forward: 0, strafe: 0 }, 0.016);
  const dirX = initial.lookTarget.x - state.camPos.x;
  const dirY = initial.lookTarget.y - state.camPos.y;
  const dirZ = initial.lookTarget.z - state.camPos.z;
  const dirLen = Math.hypot(dirX, dirY, dirZ);
  const expDx = -28;
  const expDy = 12.6 - 23.55;
  const expDz = -3;
  const expLen = Math.hypot(expDx, expDy, expDz);
  assert.ok(Math.abs(dirX / dirLen - expDx / expLen) < 1e-4);
  assert.ok(Math.abs(dirY / dirLen - expDy / expLen) < 1e-4);
  assert.ok(Math.abs(dirZ / dirLen - expDz / expLen) < 1e-4);

  // Rotate 360 & pitch clamp
  const startYaw = state.yaw;
  const startPitch = state.pitch;
  applyViewpointLookDelta(state, 180, -120, 1.0);
  assert.ok(state.yaw < startYaw, 'Dragging right rotates yaw right');
  assert.ok(state.pitch < startPitch, 'Dragging up tilts view upward');
  applyViewpointLookDelta(state, 0, 10000, 1.0);
  assert.ok(state.pitch <= 1.38 + 1e-6);

  // Zoom in (negative deltaY) and out (positive deltaY) within [18, 88]
  applyViewpointZoomDelta(state, -600);
  assert.ok(state.targetFov < DEFAULT_CAMERA_FOV);
  assert.ok(state.targetFov >= MIN_VIEWPOINT_FOV);
  applyViewpointZoomDelta(state, 5000);
  assert.equal(state.targetFov, MAX_VIEWPOINT_FOV);

  // Move forward, strafe, and elevate within spire_overlook bounds
  const startPos = state.camPos.clone();
  for (let i = 0; i < 15; i++) {
    stepViewpointMovement(state, { forward: 1, strafe: 0.5, upDown: 1, sprint: true }, 0.05);
  }
  assert.ok(
    Math.hypot(state.camPos.x - startPos.x, state.camPos.z - startPos.z) > 2.0,
    'Expected WASD movement along elevated Belfry Skywalk',
  );
  assert.ok(state.camPos.y > startPos.y + 1.0, 'Expected vertical movement upward');

  // Extreme move respects spire_overlook horizontal & vertical bounds
  for (let i = 0; i < 120; i++) {
    stepViewpointMovement(state, { forward: 1, strafe: 0, upDown: 1, sprint: true }, 0.1);
  }
  assert.ok(Math.hypot(state.offset.x, state.offset.z) <= 28.001);
  assert.ok(state.offset.y <= 18.001);

  // Right-drag pan moves lateral/vertical offset cleanly
  const prePanX = state.offset.x;
  const prePanY = state.offset.y;
  const prePanZ = state.offset.z;
  panViewpointByScreenDelta(state, 120, -80);
  const panDelta = Math.hypot(
    state.offset.x - prePanX,
    state.offset.y - prePanY,
    state.offset.z - prePanZ,
  );
  assert.ok(panDelta > 0.1, 'Expected right-drag pan to translate camera offset');

  // Seated bench stays tightly bounded near seat
  const bench = createViewpointCameraState(
    'bench',
    { x: 0, y: 1.5, z: 0 },
    { x: 0, y: 1.5, z: -10 },
  );
  for (let i = 0; i < 40; i++) {
    stepViewpointMovement(bench, { forward: 1, strafe: 1, upDown: -1 }, 0.1);
  }
  assert.ok(Math.hypot(bench.offset.x, bench.offset.z) <= 0.751);
  assert.ok(bench.offset.y >= -0.251);
});
