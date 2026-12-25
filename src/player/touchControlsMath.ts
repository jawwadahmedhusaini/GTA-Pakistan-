export interface VirtualJoystickVector {
  /** Normalized forward input in [-1, 1] (+1 = screen up / forward) */
  forward: number;
  /** Normalized strafe input in [-1, 1] (+1 = screen right / strafe right) */
  strafe: number;
  /** Scaled intensity in [0, 1] after radial deadzone */
  magnitude: number;
  /** Clamped visual knob X offset in pixels relative to pad center */
  knobX: number;
  /** Clamped visual knob Y offset in pixels relative to pad center */
  knobY: number;
}

/**
 * Converts a pointer delta (dx, dy) from a circular touch pad center into
 * clamped knob pixel coordinates and deadzone-adjusted (forward, strafe) axes.
 */
export function computeVirtualJoystickVector(
  dx: number,
  dy: number,
  maxRadiusPx: number,
  deadzoneRatio: number = 0.14,
): VirtualJoystickVector {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || maxRadiusPx <= 0) {
    return { forward: 0, strafe: 0, magnitude: 0, knobX: 0, knobY: 0 };
  }

  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) {
    return { forward: 0, strafe: 0, magnitude: 0, knobX: 0, knobY: 0 };
  }

  const clampedDist = Math.min(dist, maxRadiusPx);
  const ux = dx / dist;
  const uy = dy / dist;
  const knobX = ux * clampedDist;
  const knobY = uy * clampedDist;

  const rawRatio = clampedDist / maxRadiusPx;
  const dz = Math.max(0, Math.min(0.8, deadzoneRatio));
  if (rawRatio <= dz) {
    return { forward: 0, strafe: 0, magnitude: 0, knobX, knobY };
  }

  const magnitude = Math.min(1, (rawRatio - dz) / Math.max(1e-4, 1 - dz));
  // Screen +X maps to strafe right (+1); screen -Y (up) maps to forward (+1)
  return {
    forward: -uy * magnitude,
    strafe: ux * magnitude,
    magnitude,
    knobX,
    knobY,
  };
}

/**
 * Detects whether mobile/touch on-screen controls should be shown.
 * Respects `?touch=1` (forced on) or `?touch=0` (forced off) query overrides.
 */
export function shouldShowMobileTouchControls(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const override = params.get('touch');
  if (override === '1') return true;
  if (override === '0') return false;

  const hasCoarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouchPoints =
    'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  const narrowViewport = window.innerWidth <= 900;

  return hasCoarsePointer || (hasTouchPoints && narrowViewport) || window.innerWidth <= 768;
}
