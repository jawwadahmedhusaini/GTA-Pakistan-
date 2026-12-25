import * as THREE from 'three';
import type { ActiveViewpointInfo } from '../ui/ViewpointOverlayBar';

export interface ViewpointBounds {
  maxHorizontal: number;
  minDy: number;
  maxDy: number;
}

export interface ViewpointCameraState {
  kind: ActiveViewpointInfo['kind'];
  baseCamPos: THREE.Vector3;
  offset: THREE.Vector3;
  camPos: THREE.Vector3;
  yaw: number;
  pitch: number;
  fov: number;
  targetFov: number;
  bounds: ViewpointBounds;
}

export const DEFAULT_CAMERA_FOV = 58;
export const MIN_VIEWPOINT_FOV = 18;
export const MAX_VIEWPOINT_FOV = 88;

export function getViewpointBounds(kind: ActiveViewpointInfo['kind']): ViewpointBounds {
  switch (kind) {
    case 'spire_overlook':
      return { maxHorizontal: 28, minDy: -10, maxDy: 18 };
    case 'tower_gallery':
      return { maxHorizontal: 14, minDy: -4, maxDy: 12 };
    case 'organ_loft':
      return { maxHorizontal: 5.5, minDy: -1.0, maxDy: 2.5 };
    case 'bench':
    case 'pew':
    case 'kneeler':
    default:
      return { maxHorizontal: 0.75, minDy: -0.25, maxDy: 0.55 };
  }
}

export function createViewpointCameraState(
  kind: ActiveViewpointInfo['kind'],
  camPos: { x: number; y: number; z: number },
  lookAt: { x: number; y: number; z: number },
): ViewpointCameraState {
  const dx = lookAt.x - camPos.x;
  const dy = lookAt.y - camPos.y;
  const dz = lookAt.z - camPos.z;
  const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.asin(THREE.MathUtils.clamp(-dy / len, -0.94, 0.94));
  const baseCamPos = new THREE.Vector3(camPos.x, camPos.y, camPos.z);

  return {
    kind,
    baseCamPos,
    offset: new THREE.Vector3(0, 0, 0),
    camPos: baseCamPos.clone(),
    yaw,
    pitch,
    fov: DEFAULT_CAMERA_FOV,
    targetFov: DEFAULT_CAMERA_FOV,
    bounds: getViewpointBounds(kind),
  };
}

function clampViewpointOffset(state: ViewpointCameraState): void {
  const { maxHorizontal, minDy, maxDy } = state.bounds;
  const horizLen = Math.hypot(state.offset.x, state.offset.z);
  if (horizLen > maxHorizontal && horizLen > 1e-6) {
    const scale = maxHorizontal / horizLen;
    state.offset.x *= scale;
    state.offset.z *= scale;
  }
  state.offset.y = THREE.MathUtils.clamp(state.offset.y, minDy, maxDy);
  const minWorldY = 0.65;
  if (state.baseCamPos.y + state.offset.y < minWorldY) {
    state.offset.y = minWorldY - state.baseCamPos.y;
  }
}

export function applyViewpointLookDelta(
  state: ViewpointCameraState,
  deltaX: number,
  deltaY: number,
  sensitivity: number = 1.0,
): void {
  const clampedSens = THREE.MathUtils.clamp(sensitivity, 0.3, 2.5);
  const scale = 0.0042 * clampedSens * (state.fov / DEFAULT_CAMERA_FOV);
  state.yaw -= deltaX * scale;
  state.pitch = THREE.MathUtils.clamp(state.pitch + deltaY * scale, -1.38, 1.38);
}

export function panViewpointByScreenDelta(
  state: ViewpointCameraState,
  deltaX: number,
  deltaY: number,
): void {
  const panScale =
    THREE.MathUtils.clamp(state.bounds.maxHorizontal * 0.0038, 0.006, 0.055) *
    (state.fov / DEFAULT_CAMERA_FOV);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  state.offset.x += rightX * -deltaX * panScale;
  state.offset.z += rightZ * -deltaX * panScale;
  state.offset.y += deltaY * panScale;
  clampViewpointOffset(state);
}

export function applyViewpointZoomDelta(
  state: ViewpointCameraState,
  deltaY: number,
): void {
  state.targetFov = THREE.MathUtils.clamp(
    state.targetFov + deltaY * 0.032,
    MIN_VIEWPOINT_FOV,
    MAX_VIEWPOINT_FOV,
  );
}

export function stepViewpointMovement(
  state: ViewpointCameraState,
  input: { forward: number; strafe: number; upDown?: number; sprint?: boolean },
  dt: number,
): { targetPos: THREE.Vector3; lookTarget: THREE.Vector3 } {
  const fwd = THREE.MathUtils.clamp(input.forward, -1, 1);
  const str = THREE.MathUtils.clamp(input.strafe, -1, 1);
  const vert = THREE.MathUtils.clamp(input.upDown ?? 0, -1, 1);

  if (fwd !== 0 || str !== 0 || vert !== 0) {
    const baseSpeed =
      state.bounds.maxHorizontal >= 10
        ? 7.5
        : state.bounds.maxHorizontal >= 3
          ? 4.2
          : 1.6;
    const speed = baseSpeed * (input.sprint ? 1.85 : 1.0);

    const sinYaw = Math.sin(state.yaw);
    const cosYaw = Math.cos(state.yaw);
    const fwdX = -sinYaw;
    const fwdZ = -cosYaw;
    const rightX = cosYaw;
    const rightZ = -sinYaw;

    let moveX = fwdX * fwd + rightX * str;
    let moveZ = fwdZ * fwd + rightZ * str;
    const horizMag = Math.hypot(moveX, moveZ);
    if (horizMag > 1) {
      moveX /= horizMag;
      moveZ /= horizMag;
    }

    state.offset.x += moveX * speed * dt;
    state.offset.z += moveZ * speed * dt;
    state.offset.y += vert * speed * 0.72 * dt;
    clampViewpointOffset(state);
  }

  const targetPos = new THREE.Vector3(
    state.baseCamPos.x + state.offset.x,
    state.baseCamPos.y + state.offset.y,
    state.baseCamPos.z + state.offset.z,
  );
  const alpha = 1 - Math.exp(-12 * Math.max(0, dt));
  state.camPos.lerp(targetPos, alpha);
  state.fov += (state.targetFov - state.fov) * alpha;

  const cosPitch = Math.cos(state.pitch);
  const sinPitch = Math.sin(state.pitch);
  const sinYaw = Math.sin(state.yaw);
  const cosYaw = Math.cos(state.yaw);

  const lookTarget = new THREE.Vector3(
    state.camPos.x - sinYaw * cosPitch * 12,
    state.camPos.y - sinPitch * 12,
    state.camPos.z - cosYaw * cosPitch * 12,
  );

  return { targetPos, lookTarget };
}
