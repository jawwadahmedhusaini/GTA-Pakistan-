import * as THREE from 'three';

export interface StegosaurusParts {
  /** Seamless SDF body, neck, arched back, ribs, legs, feet, muscular tail & gular osteoderms. */
  skinParts: THREE.BufferGeometry[];
  /** High-detail asymmetrical fluted dorsal plates & swept-back ribbed thagomizer spikes. */
  plateParts: THREE.BufferGeometry[];
  /** Dark matte accent details: hooded eyelids & inner mouth shadow rim. */
  accentParts: THREE.BufferGeometry[];
  /** Weathered keratin parts: hooked upper/lower beak sheaths, blunt dark-horn hooves & cheek teeth. */
  ivoryParts: THREE.BufferGeometry[];
  /** Glossy obsidian-amber eye globes (separate material for crisp wet specular glint). */
  eyeParts: THREE.BufferGeometry[];
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface SdfPrimCapsule {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  ra: number;
  rb: number;
}

// =============================================================================
// Math helpers
// =============================================================================

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function smin(a: number, b: number, k: number): number {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return (a < b ? a : b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

function sdRoundCone(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  ra: number,
  rb: number,
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  if (l2 < 1e-8) {
    return Math.hypot(px - ax, py - ay, pz - az) - Math.max(ra, rb);
  }
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const h = clamp01((pax * bax + pay * bay + paz * baz) / l2);
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
}

function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): number {
  const qx = (px - cx) / rx;
  const qy = (py - cy) / ry;
  const qz = (pz - cz) / rz;
  const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.sqrt((qx / rx) ** 2 + (qy / ry) ** 2 + (qz / rz) ** 2);
  return (k0 * (k0 - 1.0)) / Math.max(k1, 1e-6);
}

function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

function ensureUv1(geo: THREE.BufferGeometry): void {
  if (!geo.getAttribute('uv1') && geo.getAttribute('uv')) {
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
  }
}

function applyTriplanarBoxUv(geo: THREE.BufferGeometry, scale: number = 1.65): void {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = nrm ? Math.abs(nrm.getX(i)) : 1;
    const ny = nrm ? Math.abs(nrm.getY(i)) : 0;
    const nz = nrm ? Math.abs(nrm.getZ(i)) : 0;
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else if (nz >= nx) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    } else {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  ensureUv1(geo);
}

function paintGeometrySrgb(
  geo: THREE.BufferGeometry,
  r: number,
  g: number,
  b: number,
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color().setRGB(clamp01(r), clamp01(g), clamp01(b), THREE.SRGBColorSpace);
  for (let i = 0; i < pos.count; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return geo;
}

// =============================================================================
// Authentic Stegosaurus stenops palette (matched to Jahangir Park photo)
// =============================================================================

const DORSAL_DARK: readonly [number, number, number] = [0.18, 0.17, 0.10];
const DORSAL_OLIVE: readonly [number, number, number] = [0.37, 0.35, 0.22];
const FLANK_KHAKI: readonly [number, number, number] = [0.57, 0.52, 0.35];
const BELLY_CREAM: readonly [number, number, number] = [0.77, 0.72, 0.51];
const CREASE_UMBER: readonly [number, number, number] = [0.12, 0.11, 0.07];
const FOOT_DUST: readonly [number, number, number] = [0.30, 0.26, 0.18];
const MOUTH_ROSE: readonly [number, number, number] = [0.46, 0.24, 0.20];
const HORN_DARK: readonly [number, number, number] = [0.30, 0.27, 0.19];
const HORN_MID: readonly [number, number, number] = [0.50, 0.45, 0.31];
const HORN_EDGE: readonly [number, number, number] = [0.64, 0.58, 0.41];

// =============================================================================
// Anatomical Stegosaurus stenops blueprint (~5.75 m local length, ~2.22 m tall)
// Scaled 3.65x in park -> ~21.0 m long, ~8.1 m tall (authentic ~2.6:1 ratio!)
// =============================================================================

// Dramatic sloped arch: tall muscular pelvis (-0.52) dropping toward compact low shoulders (+0.84)
// and graceful slender sweeping tail curving smoothly back (-2.96)
const SPINE_CTRL: Array<[number, number, number, number]> = [
  [-0.22, 0.90, -2.96, 0.042], // 0: sleek tail tip (thagomizer anchor)
  [-0.13, 0.92, -2.44, 0.088], // 1: distal tail
  [-0.06, 0.98, -1.85, 0.168], // 2: mid tail
  [-0.02, 1.07, -1.24, 0.285], // 3: heavy caudofemoralis tail base
  [0.00, 1.18, -0.64, 0.405],  // 4: tall sacral pelvis / rump
  [0.00, 1.24, -0.10, 0.465],  // 5: soaring mid-back arch
  [0.00, 1.13, 0.44, 0.442],   // 6: deep barrel ribcage
  [0.00, 0.93, 0.88, 0.340],   // 7: compact low shoulders
  [0.04, 0.81, 1.25, 0.220],   // 8: muscular neck base
  [0.12, 0.80, 1.56, 0.152],   // 9: slender arched neck
  [0.19, 0.84, 1.79, 0.122],   // 10: skull occipital joint
];

const SPINE_CURVE = new THREE.CatmullRomCurve3(
  SPINE_CTRL.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
  false,
  'catmullrom',
  0.45,
);

function sampleSpineRadius(t: number): number {
  const f = clamp01(t) * (SPINE_CTRL.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(SPINE_CTRL.length - 1, i0 + 1);
  return lerp(SPINE_CTRL[i0][3], SPINE_CTRL[i1][3], f - i0);
}

// Head frame turned slightly toward visitors (+X, ~20 deg yaw)
const HEAD_ORIGIN = new THREE.Vector3(0.20, 0.84, 1.76);
const HEAD_YAW = 0.35;
const HEAD_PITCH = 0.14;
const HEAD_QUAT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(HEAD_PITCH, HEAD_YAW, 0, 'YXZ'),
);
const HEAD_QUAT_INV = HEAD_QUAT.clone().invert();
const HEAD_MAT = new THREE.Matrix4().compose(HEAD_ORIGIN, HEAD_QUAT, new THREE.Vector3(1, 1, 1));

function toHeadLocal(px: number, py: number, pz: number, out: Vec3): void {
  const dx = px - HEAD_ORIGIN.x;
  const dy = py - HEAD_ORIGIN.y;
  const dz = pz - HEAD_ORIGIN.z;
  const qx = HEAD_QUAT_INV.x;
  const qy = HEAD_QUAT_INV.y;
  const qz = HEAD_QUAT_INV.z;
  const qw = HEAD_QUAT_INV.w;
  const tx = 2 * (qy * dz - qz * dy);
  const ty = 2 * (qz * dx - qx * dz);
  const tz = 2 * (qx * dy - qy * dx);
  out.x = dx + qw * tx + (qy * tz - qz * ty);
  out.y = dy + qw * ty + (qz * tx - qx * tz);
  out.z = dz + qw * tz + (qx * ty - qy * tx);
}

// 15 Bold, staggered asymmetrical Stegosaurus stenops dorsal plates along the full spine!
// Notice bold visible neck plates, soaring broad pentagonal mid-back hero plates, crisp tapering tail plates!
interface PlateSpec {
  t: number;
  w: number;
  h: number;
  thick: number;
  tiltX: number;
  leanZ: number;
}

const PLATE_SPECS: PlateSpec[] = [
  { t: 0.915, w: 0.115, h: 0.185, thick: 0.042, tiltX: 0.14, leanZ: 0.11 },
  { t: 0.865, w: 0.155, h: 0.250, thick: 0.048, tiltX: 0.09, leanZ: 0.12 },
  { t: 0.812, w: 0.205, h: 0.330, thick: 0.056, tiltX: 0.04, leanZ: 0.13 },
  { t: 0.756, w: 0.268, h: 0.425, thick: 0.064, tiltX: 0.00, leanZ: 0.13 },
  { t: 0.696, w: 0.340, h: 0.525, thick: 0.072, tiltX: -0.04, leanZ: 0.14 },
  { t: 0.634, w: 0.415, h: 0.625, thick: 0.082, tiltX: -0.07, leanZ: 0.14 },
  { t: 0.572, w: 0.485, h: 0.720, thick: 0.090, tiltX: -0.09, leanZ: 0.13 },
  { t: 0.508, w: 0.535, h: 0.790, thick: 0.096, tiltX: -0.11, leanZ: 0.12 }, // Peak hero plate
  { t: 0.444, w: 0.520, h: 0.765, thick: 0.094, tiltX: -0.14, leanZ: 0.13 }, // Peak hero plate
  { t: 0.382, w: 0.460, h: 0.675, thick: 0.086, tiltX: -0.17, leanZ: 0.13 },
  { t: 0.324, w: 0.385, h: 0.560, thick: 0.076, tiltX: -0.20, leanZ: 0.12 },
  { t: 0.270, w: 0.305, h: 0.440, thick: 0.066, tiltX: -0.24, leanZ: 0.12 },
  { t: 0.220, w: 0.235, h: 0.335, thick: 0.058, tiltX: -0.28, leanZ: 0.11 },
  { t: 0.174, w: 0.178, h: 0.250, thick: 0.048, tiltX: -0.32, leanZ: 0.10 },
  { t: 0.132, w: 0.130, h: 0.185, thick: 0.042, tiltX: -0.36, leanZ: 0.09 },
];

const SPINE_SEGS: SdfPrimCapsule[] = [];
{
  const segCount = 14;
  for (let i = 0; i < segCount; i++) {
    const t0 = i / segCount;
    const t1 = (i + 1) / segCount;
    const p0 = SPINE_CURVE.getPointAt(t0);
    const p1 = SPINE_CURVE.getPointAt(t1);
    SPINE_SEGS.push({
      ax: p0.x, ay: p0.y, az: p0.z,
      bx: p1.x, by: p1.y, bz: p1.z,
      ra: sampleSpineRadius(t0),
      rb: sampleSpineRadius(t1),
    });
  }
}

interface LimbSpec {
  isFront: boolean;
  dir: number;
  hip: Vec3;
  knee: Vec3;
  hock: Vec3;
  ankle: Vec3;
  foot: Vec3;
  rHip: number;
  rKnee: number;
  rHock: number;
  rAnkle: number;
  rFoot: number;
}

// Columnar heavy hind legs taller than stout flexed forelegs -> iconic Stegosaurus slope!
const LIMBS: LimbSpec[] = [
  // Left front (trailing slightly)
  {
    isFront: true, dir: -1,
    hip: { x: -0.26, y: 0.87, z: 0.72 },
    knee: { x: -0.43, y: 0.56, z: 0.58 },
    hock: { x: -0.38, y: 0.30, z: 0.64 },
    ankle: { x: -0.36, y: 0.13, z: 0.67 },
    foot: { x: -0.36, y: 0.06, z: 0.69 },
    rHip: 0.215, rKnee: 0.155, rHock: 0.125, rAnkle: 0.118, rFoot: 0.155,
  },
  // Right front (bracing forward)
  {
    isFront: true, dir: 1,
    hip: { x: 0.26, y: 0.87, z: 0.74 },
    knee: { x: 0.44, y: 0.56, z: 0.82 },
    hock: { x: 0.39, y: 0.30, z: 0.94 },
    ankle: { x: 0.37, y: 0.13, z: 0.98 },
    foot: { x: 0.37, y: 0.06, z: 1.00 },
    rHip: 0.215, rKnee: 0.155, rHock: 0.125, rAnkle: 0.118, rFoot: 0.155,
  },
  // Left hind (tall columnar pillar slightly forward)
  {
    isFront: false, dir: -1,
    hip: { x: -0.26, y: 1.14, z: -0.50 },
    knee: { x: -0.44, y: 0.73, z: -0.32 },
    hock: { x: -0.40, y: 0.38, z: -0.46 },
    ankle: { x: -0.39, y: 0.14, z: -0.41 },
    foot: { x: -0.39, y: 0.06, z: -0.39 },
    rHip: 0.295, rKnee: 0.198, rHock: 0.148, rAnkle: 0.132, rFoot: 0.168,
  },
  // Right hind (driving back, revealing deep arched hamstring & flank)
  {
    isFront: false, dir: 1,
    hip: { x: 0.26, y: 1.14, z: -0.52 },
    knee: { x: 0.44, y: 0.73, z: -0.60 },
    hock: { x: 0.40, y: 0.38, z: -0.80 },
    ankle: { x: 0.39, y: 0.14, z: -0.78 },
    foot: { x: 0.39, y: 0.06, z: -0.76 },
    rHip: 0.295, rKnee: 0.198, rHock: 0.148, rAnkle: 0.132, rFoot: 0.168,
  },
];

const PLATE_SOCKETS: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }> =
  PLATE_SPECS.map((ps, idx) => {
    const dir = idx % 2 === 0 ? -1 : 1;
    const pt = SPINE_CURVE.getPointAt(ps.t);
    const r = sampleSpineRadius(ps.t);
    const lat = dir * Math.min(0.095, r * 0.22);
    return {
      x: pt.x + lat,
      y: pt.y + r * 0.90,
      z: pt.z,
      rx: Math.max(0.044, ps.thick * 0.92),
      ry: Math.max(0.045, r * 0.20),
      rz: Math.max(0.080, ps.w * 0.36),
    };
  });

const _hl: Vec3 = { x: 0, y: 0, z: 0 };

// =============================================================================
// 1) Body SDF (smooth torso, limbs, neck, feet & sleek tapering tail — ZERO floating head parts)
// =============================================================================

function evalBodySdf(px: number, py: number, pz: number, includeMicroDetail: boolean = true): number {
  let d = 10.0;

  for (let i = 0; i < SPINE_SEGS.length; i++) {
    const s = SPINE_SEGS[i];
    const midZ = (s.az + s.bz) * 0.5;
    const ribStretch = smoothstep(-0.9, -0.1, midZ) * (1 - smoothstep(0.45, 0.95, midZ));
    const tailFlat = smoothstep(-1.0, -2.2, midZ);
    const sy = 1.0 + ribStretch * 0.14 + tailFlat * 0.08;
    const sx = 1.0 - tailFlat * 0.15;
    const dSeg = sdRoundCone(
      px / sx,
      (py - s.ay) / sy + s.ay,
      pz,
      s.ax / sx,
      s.ay,
      s.az,
      s.bx / sx,
      (s.by - s.ay) / sy + s.ay,
      s.bz,
      s.ra,
      s.rb,
    );
    d = smin(d, dSeg * Math.min(sx, sy), i === 0 ? 0 : i < 6 ? 0.145 : 0.11);
  }

  // Barrel ribcage & lower belly gravity fullness
  const belly = sdEllipsoid(px, py, pz, 0.0, 0.98, 0.10, 0.49, 0.47, 0.69);
  d = smin(d, belly, 0.16);

  // Scapular shoulder, gluteal hip & heavy caudofemoralis tail-swing musculature
  for (const dir of [-1, 1] as const) {
    const scapula = sdEllipsoid(px, py, pz, dir * 0.25, 0.97, 0.64, 0.19, 0.24, 0.28);
    const glute = sdEllipsoid(px, py, pz, dir * 0.23, 1.20, -0.52, 0.24, 0.26, 0.37);
    const caudofem = sdRoundCone(
      px, py, pz,
      dir * 0.21, 1.09, -0.60,
      dir * 0.06, 0.99, -1.46,
      0.205, 0.085,
    );
    d = smin(d, scapula, 0.13);
    d = smin(d, glute, 0.14);
    d = smin(d, caudofem, 0.14);
  }

  // Subtle dorsal keeled ridge along spine & base pockets anchoring plates
  if (pz > -2.35 && pz < 1.65 && py > 0.80) {
    const spineKeel = sdRoundCone(px, py, pz, 0, 1.60, -0.22, 0, 1.25, 0.86, 0.088, 0.056);
    d = smin(d, spineKeel, 0.14);
    const tailKeel = sdRoundCone(px, py, pz, 0, 1.60, -0.22, -0.11, 1.05, -2.02, 0.088, 0.036);
    d = smin(d, tailKeel, 0.13);

    for (let i = 0; i < PLATE_SOCKETS.length; i++) {
      const ps = PLATE_SOCKETS[i];
      if (Math.abs(pz - ps.z) > ps.rz + 0.18) continue;
      const mound = sdEllipsoid(px, py, pz, ps.x, ps.y, ps.z, ps.rx, ps.ry, ps.rz);
      d = smin(d, mound, 0.065);
    }
  }

  // Seamless muscular limbs & elephantine 5-front / 3-hind feet
  for (let i = 0; i < LIMBS.length; i++) {
    const l = LIMBS[i];
    if (Math.abs(px - l.knee.x) > 0.65 && Math.abs(px - l.foot.x) > 0.65) continue;
    if (Math.abs(pz - l.hip.z) > 0.75 && Math.abs(pz - l.foot.z) > 0.75) continue;

    const upper = sdRoundCone(
      px, py, pz,
      l.hip.x, l.hip.y, l.hip.z,
      l.knee.x, l.knee.y, l.knee.z,
      l.rHip, l.rKnee,
    );
    const mid = sdRoundCone(
      px, py, pz,
      l.knee.x, l.knee.y, l.knee.z,
      l.hock.x, l.hock.y, l.hock.z,
      l.rKnee, l.rHock,
    );
    const lower = sdRoundCone(
      px, py, pz,
      l.hock.x, l.hock.y, l.hock.z,
      l.ankle.x, l.ankle.y, l.ankle.z,
      l.rHock, l.rAnkle,
    );
    const pad = sdEllipsoid(px, py, pz, l.foot.x, 0.068, l.foot.z + 0.02, l.rFoot, 0.095, l.rFoot * 1.18);

    const calf = sdEllipsoid(
      px, py, pz,
      lerp(l.knee.x, l.hock.x, 0.36),
      lerp(l.knee.y, l.hock.y, 0.36),
      lerp(l.knee.z, l.hock.z, 0.36) - (l.isFront ? 0.03 : 0.045),
      l.isFront ? 0.115 : 0.148,
      l.isFront ? 0.165 : 0.220,
      l.isFront ? 0.130 : 0.168,
    );

    let dLeg = smin(upper, mid, 0.095);
    dLeg = smin(dLeg, calf, 0.08);
    dLeg = smin(dLeg, lower, 0.075);
    dLeg = smin(dLeg, pad, 0.06);

    const spreads = l.isFront ? [-0.72, -0.36, 0, 0.36, 0.72] : [-0.46, 0, 0.46];
    for (const sp of spreads) {
      const tr = l.rFoot * 0.96;
      const tx = l.foot.x + Math.sin(sp) * tr;
      const tz = l.foot.z + 0.02 + Math.cos(sp) * tr * 1.12;
      const toe = sdEllipsoid(px, py, pz, tx, 0.045, tz, 0.044, 0.046, 0.058);
      dLeg = smin(dLeg, toe, 0.028);
    }

    d = smin(d, dLeg, l.isFront ? 0.125 : 0.145);
  }

  // Smooth taut gular throat curve flowing gracefully into the skull base
  if (pz > 0.95 && pz < 1.85 && py < 1.05) {
    const dewlap = sdRoundCone(px, py, pz, 0.04, 0.75, 1.10, 0.17, 0.74, 1.70, 0.145, 0.085);
    d = smin(d, dewlap, 0.09);
  }

  // Micro-anatomical sculptural relief (clean organic ribs, subtle throat creases & elephantine wrist folds!)
  if (includeMicroDetail && d > -0.14 && d < 0.18) {
    let disp = 0;

    // Swept ribcage contours along flanks
    const ribZ = smoothstep(-0.30, -0.04, pz) * (1 - smoothstep(0.54, 0.76, pz));
    const ribSide = smoothstep(0.18, 0.38, Math.abs(px)) * smoothstep(0.76, 1.06, py) * (1 - smoothstep(1.30, 1.52, py));
    if (ribZ * ribSide > 0.01) {
      disp += Math.sin((pz + py * 0.28) * 34.0) * 0.0085 * ribZ * ribSide;
    }

    // Subtle undersides-only throat skin pleats (ZERO accordion ridges on top of neck!)
    const neckEnv = smoothstep(1.02, 1.18, pz) * (1 - smoothstep(1.66, 1.78, pz)) * smoothstep(0.86, 0.66, py);
    if (neckEnv > 0.01) {
      const nWrap = valueNoise3(px * 4.5, py * 4.5, pz * 4.5) * 0.65;
      disp += Math.sin((pz * 24.0 + nWrap) * 1.1) * 0.0034 * neckEnv;
    }

    // Crisp horizontal elephantine knee/ankle creases
    if (py < 0.76 && py > 0.09) {
      disp += Math.sin(py * 52.0 + pz * 6.5) * 0.0038 * smoothstep(0.10, 0.22, py) * (1 - smoothstep(0.58, 0.76, py));
    }

    // Subtle organic asymmetry so statue never looks sterile
    disp += (valueNoise3(px * 6.0, py * 6.0, pz * 6.0) - 0.5) * 0.010;
    d -= disp;
  }

  // Flat sole plane at exact y = 0.0 so all 4 giant feet sit dead-flush
  if (py < 0.14) {
    d = Math.max(d, -py);
  }

  return d;
}

// =============================================================================
// 2) Dedicated HIGH-RESOLUTION Head SDF (h = 0.020 — razor-sharp jaw, orbits, beak & nostrils!)
// =============================================================================

function evalHeadLocalSdf(hx: number, hy: number, hz: number): number {
  // Smooth rounded cranial rear tucked seamlessly inside the neck curve (zero flat clip step!)
  const neckStub = sdEllipsoid(hx, hy, hz, 0, -0.015, -0.02, 0.106, 0.104, 0.145);
  const skull = sdEllipsoid(hx, hy, hz, 0, 0.012, 0.068, 0.112, 0.106, 0.152);
  const snout = sdRoundCone(hx, hy, hz, 0, 0.002, 0.125, 0, -0.048, 0.425, 0.095, 0.048);
  let d = smin(neckStub, skull, 0.065);
  d = smin(d, snout, 0.065);

  // Subtle nasal crest bridge & raised supraorbital brow ridges + jugal cheekbones
  const bridge = sdRoundCone(hx, hy, hz, 0, 0.072, 0.13, 0, -0.004, 0.39, 0.038, 0.026);
  d = smin(d, bridge, 0.032);
  for (const dir of [-1, 1] as const) {
    const brow = sdEllipsoid(hx, hy, hz, dir * 0.082, 0.072, 0.132, 0.035, 0.028, 0.068);
    const jugal = sdRoundCone(
      hx, hy, hz,
      dir * 0.095, -0.018, 0.05,
      dir * 0.076, -0.038, 0.21,
      0.032, 0.024,
    );
    d = smin(d, brow, 0.024);
    d = smin(d, jugal, 0.024);
  }

  // Thick, watertight, connected lower mandible + gular chin (NEVER breaks off!)
  const jawBase = sdEllipsoid(hx, hy, hz, 0, -0.065, 0.06, 0.095, 0.066, 0.11);
  const jawL = sdRoundCone(hx, hy, hz, -0.058, -0.065, 0.07, -0.016, -0.126, 0.375, 0.052, 0.036);
  const jawR = sdRoundCone(hx, hy, hz, 0.058, -0.065, 0.07, 0.016, -0.126, 0.375, 0.052, 0.036);
  const symphysis = sdEllipsoid(hx, hy, hz, 0, -0.126, 0.37, 0.044, 0.032, 0.054);
  let dJaw = smin(jawBase, jawL, 0.04);
  dJaw = smin(dJaw, jawR, 0.04);
  dJaw = smin(dJaw, symphysis, 0.032);

  // Muscular fleshy cheek webbing cleanly joining upper & lower jaws along rear half
  for (const dir of [-1, 1] as const) {
    const cheek = sdRoundCone(
      hx, hy, hz,
      dir * 0.068, -0.020, 0.11,
      dir * 0.056, -0.088, 0.19,
      0.042, 0.032,
    );
    d = smin(d, cheek, 0.032);
  }
  d = smin(d, dJaw, 0.042);

  // Deeply carved eye sockets, forward nostrils, concave snout cheeks, ear slits & parted mouth gap
  for (const dir of [-1, 1] as const) {
    const orbit = sdEllipsoid(hx, hy, hz, dir * 0.104, 0.024, 0.138, 0.034, 0.030, 0.040);
    const naris = sdEllipsoid(hx, hy, hz, dir * 0.048, -0.022, 0.372, 0.020, 0.016, 0.028);
    const ear = sdEllipsoid(hx, hy, hz, dir * 0.112, 0.004, 0.018, 0.018, 0.024, 0.016);
    const cheekHollow = sdEllipsoid(hx, hy, hz, dir * 0.082, -0.028, 0.275, 0.024, 0.024, 0.058);
    d = smax(d, -orbit, 0.012);
    d = smax(d, -naris, 0.009);
    d = smax(d, -ear, 0.008);
    d = smax(d, -cheekHollow, 0.012);
  }

  // Crisp cleanly sculpted open mouth cleft
  const mouthGap = sdEllipsoid(hx, hy, hz, 0, -0.074, 0.32, 0.066, 0.026, 0.145);
  d = smax(d, -mouthGap, 0.010);

  return d;
}

// =============================================================================
// Shared Naive Surface Nets Mesher
// =============================================================================

const CUBE_CORNERS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
];

const CUBE_EDGES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

interface SurfaceNetsConfig {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  h: number;
  sdf: (x: number, y: number, z: number, fine: boolean) => number;
  normalEps: number;
  aoSteps: number[];
  aoScale: number;
  smoothWeight: number;
  clampGroundY?: boolean;
  colorAt: (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    ao: number,
  ) => [number, number, number];
}

function buildSurfaceNetsMesh(cfg: SurfaceNetsConfig): THREE.BufferGeometry {
  const { minX, maxX, minY, maxY, minZ, maxZ, h, sdf } = cfg;
  const nx = Math.ceil((maxX - minX) / h) + 1;
  const ny = Math.ceil((maxY - minY) / h) + 1;
  const nz = Math.ceil((maxZ - minZ) / h) + 1;

  const strideY = nx;
  const strideZ = nx * ny;
  const total = nx * ny * nz;
  const field = new Float32Array(total);
  field.fill(10.0);

  const step = 4;
  const coarseSafe = h * step * 1.18;
  for (let bz = 0; bz < nz; bz += step) {
    const zMid = minZ + Math.min(nz - 1, bz + step * 0.5) * h;
    for (let by = 0; by < ny; by += step) {
      const yMid = minY + Math.min(ny - 1, by + step * 0.5) * h;
      for (let bx = 0; bx < nx; bx += step) {
        const xMid = minX + Math.min(nx - 1, bx + step * 0.5) * h;
        const dc = sdf(xMid, yMid, zMid, false);
        const zEnd = Math.min(nz, bz + step);
        const yEnd = Math.min(ny, by + step);
        const xEnd = Math.min(nx, bx + step);
        if (Math.abs(dc) > coarseSafe) {
          const sv = dc > 0 ? 1.0 : -1.0;
          for (let iz = bz; iz < zEnd; iz++) {
            const oZ = iz * strideZ;
            for (let iy = by; iy < yEnd; iy++) {
              const oY = oZ + iy * strideY;
              for (let ix = bx; ix < xEnd; ix++) field[oY + ix] = sv;
            }
          }
          continue;
        }
        for (let iz = bz; iz < zEnd; iz++) {
          const pz = minZ + iz * h;
          const oZ = iz * strideZ;
          for (let iy = by; iy < yEnd; iy++) {
            const py = minY + iy * h;
            const oY = oZ + iy * strideY;
            for (let ix = bx; ix < xEnd; ix++) {
              field[oY + ix] = sdf(minX + ix * h, py, pz, true);
            }
          }
        }
      }
    }
  }

  const evalN = (px: number, py: number, pz: number, out: Vec3): void => {
    const e = cfg.normalEps;
    const dx = sdf(px + e, py, pz, true) - sdf(px - e, py, pz, true);
    const dy = sdf(px, py + e, pz, true) - sdf(px, py - e, pz, true);
    const dz = sdf(px, py, pz + e, true) - sdf(px, py, pz - e, true);
    const l = Math.hypot(dx, dy, dz) || 1;
    out.x = dx / l; out.y = dy / l; out.z = dz / l;
  };

  const cellVert = new Int32Array(total);
  cellVert.fill(-1);
  const positions: number[] = [];
  const nTmp: Vec3 = { x: 0, y: 1, z: 0 };

  for (let iz = 0; iz < nz - 1; iz++) {
    for (let iy = 0; iy < ny - 1; iy++) {
      for (let ix = 0; ix < nx - 1; ix++) {
        const base = ix + iy * strideY + iz * strideZ;
        let mask = 0;
        const vVals = [0, 0, 0, 0, 0, 0, 0, 0];
        for (let c = 0; c < 8; c++) {
          const cc = CUBE_CORNERS[c];
          const val = field[base + cc[0] + cc[1] * strideY + cc[2] * strideZ];
          vVals[c] = val;
          if (val < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0, sy = 0, sz = 0, count = 0;
        for (let e = 0; e < 12; e++) {
          const a = CUBE_EDGES[e][0];
          const b = CUBE_EDGES[e][1];
          const va = vVals[a], vb = vVals[b];
          if ((va < 0) === (vb < 0)) continue;
          const denom = va - vb;
          const t = Math.abs(denom) > 1e-6 ? clamp01(va / denom) : 0.5;
          const ca = CUBE_CORNERS[a], cb = CUBE_CORNERS[b];
          sx += lerp(ca[0], cb[0], t);
          sy += lerp(ca[1], cb[1], t);
          sz += lerp(ca[2], cb[2], t);
          count++;
        }
        if (count === 0) continue;

        let vx = minX + (ix + sx / count) * h;
        let vy = minY + (iy + sy / count) * h;
        let vz = minZ + (iz + sz / count) * h;
        for (let it = 0; it < 2; it++) {
          const d0 = sdf(vx, vy, vz, true);
          if (Math.abs(d0) < 0.0008) break;
          evalN(vx, vy, vz, nTmp);
          vx -= d0 * nTmp.x * 0.65;
          vy -= d0 * nTmp.y * 0.65;
          vz -= d0 * nTmp.z * 0.65;
        }
        if (cfg.clampGroundY && vy < 0.0) vy = 0.0;

        cellVert[base] = positions.length / 3;
        positions.push(vx, vy, vz);
      }
    }
  }

  const indices: number[] = [];
  const pushQuad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
    const bx = positions[b * 3], by = positions[b * 3 + 1], bz = positions[b * 3 + 2];
    const cx = positions[c * 3], cy = positions[c * 3 + 1], cz = positions[c * 3 + 2];
    const dx = positions[d * 3], dy = positions[d * 3 + 1], dz = positions[d * 3 + 2];
    const diagAC = (ax - cx) ** 2 + (ay - cy) ** 2 + (az - cz) ** 2;
    const diagBD = (bx - dx) ** 2 + (by - dy) ** 2 + (bz - dz) ** 2;
    if (flip) {
      if (diagAC <= diagBD) indices.push(a, c, b, a, d, c);
      else indices.push(a, d, b, b, d, c);
    } else {
      if (diagAC <= diagBD) indices.push(a, b, c, a, c, d);
      else indices.push(a, b, d, b, c, d);
    }
  };

  for (let iz = 1; iz < nz - 1; iz++) {
    for (let iy = 1; iy < ny - 1; iy++) {
      for (let ix = 1; ix < nx - 1; ix++) {
        const idx = ix + iy * strideY + iz * strideZ;
        const neg0 = field[idx] < 0;
        if ((field[idx + 1] < 0) !== neg0) {
          pushQuad(cellVert[idx - strideY - strideZ], cellVert[idx - strideZ], cellVert[idx], cellVert[idx - strideY], neg0);
        }
        if ((field[idx + strideY] < 0) !== neg0) {
          pushQuad(cellVert[idx - 1 - strideZ], cellVert[idx - 1], cellVert[idx], cellVert[idx - strideZ], neg0);
        }
        if ((field[idx + strideZ] < 0) !== neg0) {
          pushQuad(cellVert[idx - 1 - strideY], cellVert[idx - strideY], cellVert[idx], cellVert[idx - 1], neg0);
        }
      }
    }
  }

  // Smooth pass + re-project onto exact zero-surface
  const vCount = positions.length / 3;
  const accum = new Float32Array(vCount * 3);
  const weight = new Uint16Array(vCount);
  const addEdge = (u: number, v: number): void => {
    accum[u * 3] += positions[v * 3]; accum[u * 3 + 1] += positions[v * 3 + 1]; accum[u * 3 + 2] += positions[v * 3 + 2]; weight[u]++;
    accum[v * 3] += positions[u * 3]; accum[v * 3 + 1] += positions[u * 3 + 1]; accum[v * 3 + 2] += positions[u * 3 + 2]; weight[v]++;
  };
  for (let i = 0; i < indices.length; i += 3) {
    addEdge(indices[i], indices[i + 1]);
    addEdge(indices[i + 1], indices[i + 2]);
    addEdge(indices[i + 2], indices[i]);
  }
  for (let i = 0; i < vCount; i++) {
    const w = weight[i];
    if (w === 0) continue;
    let px = lerp(positions[i * 3], accum[i * 3] / w, cfg.smoothWeight);
    let py = lerp(positions[i * 3 + 1], accum[i * 3 + 1] / w, cfg.smoothWeight);
    let pz = lerp(positions[i * 3 + 2], accum[i * 3 + 2] / w, cfg.smoothWeight);
    if (!cfg.clampGroundY || positions[i * 3 + 1] > 0.004) {
      const ds = sdf(px, py, pz, true);
      evalN(px, py, pz, nTmp);
      px -= ds * nTmp.x * 0.72;
      py -= ds * nTmp.y * 0.72;
      pz -= ds * nTmp.z * 0.72;
    } else {
      py = 0.0;
    }
    positions[i * 3] = px;
    positions[i * 3 + 1] = cfg.clampGroundY ? Math.max(0.0, py) : py;
    positions[i * 3 + 2] = pz;
  }

  // Analytical normals + ray-marched SDF AO + painterly weathered shading
  const normals = new Float32Array(vCount * 3);
  const colors = new Float32Array(vCount * 3);
  const linCol = new THREE.Color();

  for (let i = 0; i < vCount; i++) {
    const px = positions[i * 3], py = positions[i * 3 + 1], pz = positions[i * 3 + 2];
    evalN(px, py, pz, nTmp);
    normals[i * 3] = nTmp.x; normals[i * 3 + 1] = nTmp.y; normals[i * 3 + 2] = nTmp.z;

    let occ = 0.0;
    let sca = 1.0;
    for (let s = 0; s < cfg.aoSteps.length; s++) {
      const hh = cfg.aoSteps[s];
      occ += (hh - sdf(px + nTmp.x * hh, py + nTmp.y * hh, pz + nTmp.z * hh, false)) * sca;
      sca *= 0.68;
    }
    const ao = clamp01(1.0 - occ * cfg.aoScale);
    const col = cfg.colorAt(px, py, pz, nTmp.x, nTmp.y, nTmp.z, ao);
    linCol.setRGB(clamp01(col[0]), clamp01(col[1]), clamp01(col[2]), THREE.SRGBColorSpace);
    colors[i * 3] = linCol.r; colors[i * 3 + 1] = linCol.g; colors[i * 3 + 2] = linCol.b;
  }

  // Filter degenerates & enforce consistent outward orientation
  const cleanIdx: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
    const abx = positions[b * 3] - ax, aby = positions[b * 3 + 1] - ay, abz = positions[b * 3 + 2] - az;
    const acx = positions[c * 3] - ax, acy = positions[c * 3 + 1] - ay, acz = positions[c * 3 + 2] - az;
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    if (cx * cx + cy * cy + cz * cz < 1e-13) continue;
    const avNx = normals[a * 3] + normals[b * 3] + normals[c * 3];
    const avNy = normals[a * 3 + 1] + normals[b * 3 + 1] + normals[c * 3 + 1];
    const avNz = normals[a * 3 + 2] + normals[b * 3 + 2] + normals[c * 3 + 2];
    if (cx * avNx + cy * avNy + cz * avNz >= 0) cleanIdx.push(a, b, c);
    else cleanIdx.push(a, c, b);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(cleanIdx);
  applyTriplanarBoxUv(geo, 1.45);
  return geo;
}

// =============================================================================
// Hero Sculpted Dorsal Plates (Broad Pentagonal Stegosaurus Profile + Deep Vascular Channels)
// =============================================================================

function createHeroStegoPlate(
  width: number,
  height: number,
  thickness: number,
  tiltX: number,
  leanZ: number,
  seed: number,
): THREE.BufferGeometry {
  const vSegs = 22;
  const rSegs = 30;

  const PLATE_CREVICE: readonly [number, number, number] = [0.12, 0.11, 0.06];
  const PLATE_DARK: readonly [number, number, number] = [0.24, 0.23, 0.14];
  const PLATE_OLIVE: readonly [number, number, number] = [0.43, 0.40, 0.25];
  const PLATE_OCHRE: readonly [number, number, number] = [0.64, 0.57, 0.38];
  const PLATE_RIM: readonly [number, number, number] = [0.77, 0.71, 0.49];

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const linCol = new THREE.Color();

  const pushColor = (srgb: readonly [number, number, number]): void => {
    linCol.setRGB(clamp01(srgb[0]), clamp01(srgb[1]), clamp01(srgb[2]), THREE.SRGBColorSpace);
    colors.push(linCol.r, linCol.g, linCol.b);
  };

  for (let i = 0; i <= vSegs; i++) {
    const v = i / vSegs;
    // Iconic broad pentagonal/kite Stegosaurus plate silhouette (NOT pinched flames!):
    // Sturdy neck base -> strong wide shoulder corners at v = 0.38..0.52 -> bold tapered apex
    const rootFlare = (1.0 - smoothstep(0.0, 0.14, v)) * 0.22;
    const frontW =
      v < 0.38
        ? 0.48 + 0.56 * smoothstep(0.0, 0.36, v)
        : Math.max(0.03, 1.04 * (1.0 - Math.pow((v - 0.38) / 0.62, 1.32)));
    const rearW =
      v < 0.50
        ? 0.44 + 0.62 * smoothstep(0.0, 0.48, v)
        : Math.max(0.03, 1.06 * (1.0 - Math.pow((v - 0.50) / 0.50, 1.48)));

    const halfT = thickness * 0.5 * (1.10 - v * 0.74 + rootFlare * 1.15);
    const sweepZ = Math.sin(v * Math.PI * 0.85) * width * 0.06 - v * width * 0.14;
    const py = v * height;

    for (let j = 0; j <= rSegs; j++) {
      const u = j / rSegs;
      const phi = u * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const halfW = width * 0.5 * ((cosP >= 0 ? frontW : rearW) + rootFlare);
      const edgePinch = 0.14 + 0.86 * Math.pow(Math.abs(sinP), 0.70);

      // Deep branching radial vascular blood-vessel grooves matching Jahangir Park photo!
      const fanCoord = cosP / (0.42 + v * 0.68);
      const v1 = Math.sin((fanCoord * 2.9 + seed) * Math.PI);
      const v2 = Math.sin((fanCoord * 6.0 - v * 2.0 + seed * 1.9) * Math.PI) * 0.50;
      const v3 = Math.sin((fanCoord * 11.4 + v * 3.1 + seed * 0.7) * Math.PI) * 0.24;
      const groove = (v1 * 0.65 + v2 + v3) * (1.0 - smoothstep(0.66, 0.98, v) * 0.52);

      const notch =
        (Math.sin(v * 16.0 + seed * 2.7) * 0.015 + Math.cos(v * 27.0 + seed * 1.3) * 0.008) *
        width *
        smoothstep(0.28, 0.92, v);

      const sideFade = Math.abs(sinP);
      const furrowDisp = Math.sign(sinP) * groove * 0.025 * sideFade * (1.0 - Math.pow(v, 3.0));
      const organicBend = Math.sin(v * Math.PI) * Math.sin(seed * 3.1) * 0.016 * width;
      const collarRing =
        (1.0 - smoothstep(0.0, 0.14, v)) * (0.032 + 0.010 * Math.sin(phi * 7 + seed)) * sideFade;

      positions.push(
        sinP * (halfT * edgePinch + collarRing) + furrowDisp + organicBend,
        py,
        cosP * halfW + sweepZ + notch,
      );
      uvs.push(cosP * 0.5 + 0.5, v);

      const deepGroove = clamp01(Math.max(0, -groove) * 0.92 * sideFade);
      const raisedVein = clamp01(Math.max(0, groove) * 0.62 * sideFade);
      const baseOcc = (1.0 - smoothstep(0.0, 0.22, v)) * 0.62;
      const rimMask = clamp01(
        smoothstep(0.64, 0.98, Math.abs(cosP)) * 0.74 + smoothstep(0.70, 0.99, v) * 0.90,
      );

      let col = lerpRgb(PLATE_OLIVE, PLATE_OCHRE, raisedVein);
      col = lerpRgb(col, PLATE_RIM, rimMask);
      col = lerpRgb(col, PLATE_DARK, clamp01(baseOcc));
      col = lerpRgb(col, PLATE_CREVICE, deepGroove * 0.88);
      pushColor(col);
    }
  }

  const stride = rSegs + 1;
  for (let i = 0; i < vSegs; i++) {
    for (let j = 0; j < rSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const botIdx = positions.length / 3;
  positions.push(0, -0.05, 0);
  uvs.push(0.5, 0);
  pushColor(PLATE_CREVICE);
  for (let j = 0; j < rSegs; j++) indices.push(botIdx, j, j + 1);

  const topIdx = positions.length / 3;
  positions.push(0, height + 0.012, -width * 0.14);
  uvs.push(0.5, 1);
  pushColor(PLATE_RIM);
  const lastRow = vSegs * stride;
  for (let j = 0; j < rSegs; j++) indices.push(topIdx, lastRow + j + 1, lastRow + j);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.rotateX(tiltX);
  geo.rotateZ(leanZ);
  geo.computeVertexNormals();
  ensureUv1(geo);
  return geo;
}

/** Curved, ribbed keratin thagomizer tail spike emerging seamlessly from swollen dermal base. */
function createRibbedTailSpike(
  root: THREE.Vector3,
  mid: THREE.Vector3,
  tip: THREE.Vector3,
  rBase: number,
  seed: number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([root, mid, tip], false, 'catmullrom', 0.5);
  const tSegs = 22;
  const rSegs = 16;
  const worldUp = new THREE.Vector3(0, 1, 0);

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const linCol = new THREE.Color();
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();

  for (let i = 0; i <= tSegs; i++) {
    const t = i / tSegs;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tan).normalize();
    side.crossVectors(worldUp, tan).normalize();
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    up.crossVectors(tan, side).normalize();

    const cuff = (1 - smoothstep(0.0, 0.24, t)) * 0.30;
    const rad = Math.max(0.005, rBase * (Math.pow(1 - t, 0.85) + cuff));

    for (let j = 0; j <= rSegs; j++) {
      const u = j / rSegs;
      const phi = u * Math.PI * 2;
      const flute =
        (Math.sin(phi * 7 + seed) * 0.075 + Math.cos(phi * 13 + t * 5.0) * 0.025) *
        (1 - smoothstep(0.45, 0.96, t));
      const rr = rad * (1 + flute);
      const rx = Math.cos(phi) * rr;
      const ry = Math.sin(phi) * rr;
      positions.push(
        pt.x + side.x * rx + up.x * ry,
        pt.y + side.y * rx + up.y * ry,
        pt.z + side.z * rx + up.z * ry,
      );
      uvs.push(u, t * 2.0);

      let col = lerpRgb(DORSAL_OLIVE, HORN_MID, smoothstep(0.02, 0.34, t));
      col = lerpRgb(col, HORN_EDGE, smoothstep(0.42, 0.82, t));
      col = lerpRgb(col, HORN_DARK, smoothstep(0.84, 1.0, t) * 0.48);
      if (flute < 0) col = lerpRgb(col, CREASE_UMBER, clamp01(-flute * 4.8));
      linCol.setRGB(clamp01(col[0]), clamp01(col[1]), clamp01(col[2]), THREE.SRGBColorSpace);
      colors.push(linCol.r, linCol.g, linCol.b);
    }
  }

  const stride = rSegs + 1;
  for (let i = 0; i < tSegs; i++) {
    for (let j = 0; j < rSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const tipIdx = positions.length / 3;
  positions.push(tip.x, tip.y, tip.z);
  uvs.push(0.5, 2.0);
  linCol.setRGB(HORN_DARK[0], HORN_DARK[1], HORN_DARK[2], THREE.SRGBColorSpace);
  colors.push(linCol.r, linCol.g, linCol.b);
  const lastRow = tSegs * stride;
  for (let j = 0; j < rSegs; j++) indices.push(tipIdx, lastRow + j + 1, lastRow + j);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  ensureUv1(geo);
  return geo;
}

/** Sleek hooked keratin rhamphotheca beak sheath wrapping smoothly over snout/mandible tips. */
function createKeratinBeakCap(
  width: number,
  height: number,
  length: number,
  hookDown: number,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(width, length, 14, 6);
  // Point cone forward along +Z
  geo.rotateX(Math.PI * 0.5);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = clamp01((z + length * 0.5) / length); // 0 = base, 1 = hooked tip
    // Compress vertically + add graceful hooked rhamphotheca curve + slight lateral ridge
    const ny = y * (height / width) + hookDown * t * t;
    const nx = x * (1.0 - t * 0.25);
    pos.setXYZ(i, nx, ny, z);
  }
  geo.computeVertexNormals();
  ensureUv1(geo);
  return geo;
}

// =============================================================================
// Public Builder: Assembles AAA-Quality Stegosaurus Sculpture Parts
// =============================================================================

export function buildStegosaurusSculptParts(): StegosaurusParts {
  const skin: THREE.BufferGeometry[] = [];
  const plates: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];
  const ivory: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];

  // 1) Seamless watertight SDF Body (h = 0.052) with analytical normals & ray-marched AO
  const bodyGeo = buildSurfaceNetsMesh({
    minX: -0.82, maxX: 0.82,
    minY: -0.05, maxY: 1.76,
    minZ: -3.08, maxZ: 1.88,
    h: 0.052,
    sdf: evalBodySdf,
    normalEps: 0.011,
    aoSteps: [0.045, 0.095, 0.165, 0.26, 0.39],
    aoScale: 2.35,
    smoothWeight: 0.36,
    clampGroundY: true,
    colorAt: (px, py, pz, _nx, ny, _nz, ao) => {
      const mottle = valueNoise3(px * 3.8 + 1.2, py * 3.8, pz * 3.8);
      const fine = valueNoise3(px * 12.0, py * 12.0 + 4.1, pz * 12.0);
      const brindle = Math.sin(pz * 9.5 + mottle * 3.8 + py * 1.4) * 0.5 + 0.5;

      const flankT = smoothstep(0.64, -0.06, ny);
      const bellyT = smoothstep(-0.08, -0.78, ny);
      let col = lerpRgb(DORSAL_OLIVE, FLANK_KHAKI, flankT);
      col = lerpRgb(col, BELLY_CREAM, bellyT);

      const dorsalMask = smoothstep(0.24, 0.86, ny) * smoothstep(0.74, 1.15, py);
      col = lerpRgb(col, DORSAL_DARK, dorsalMask * (0.58 + 0.26 * mottle));

      // Subtle weathered tiger-brindle olive banding along flanks & tail
      const sideMask = (1 - Math.abs(ny)) * smoothstep(0.32, 0.90, py);
      col = lerpRgb(col, DORSAL_DARK, sideMask * brindle * 0.28);

      col = lerpRgb(col, BELLY_CREAM, fine * 0.08 * smoothstep(0.15, 0.9, ny));

      // Mud/dust patina around lower ankles & feet
      const mudMask = (1 - smoothstep(0.0, 0.38, py)) * (0.65 + 0.35 * mottle);
      col = lerpRgb(col, FOOT_DUST, mudMask * 0.62);

      // Physical ray-marched cavity AO darkening
      const aoFactor = lerp(0.28, 1.0, Math.pow(ao, 1.22));
      return lerpRgb(CREASE_UMBER, col, aoFactor);
    },
  });
  skin.push(bodyGeo);

  // 2) Dedicated HIGH-RESOLUTION SDF Head & Connected Lower Mandible (h = 0.022!)
  //    Smoothly closed rear ellipsoid inside neck (zero step seam!), razor-sharp brows, orbits, nostrils & jaw!
  const headGeo = buildSurfaceNetsMesh({
    minX: -0.17, maxX: 0.17,
    minY: -0.19, maxY: 0.16,
    minZ: -0.20, maxZ: 0.48,
    h: 0.022,
    sdf: (x, y, z) => evalHeadLocalSdf(x, y, z),
    normalEps: 0.005,
    aoSteps: [0.015, 0.032, 0.060, 0.10],
    aoScale: 2.8,
    smoothWeight: 0.32,
    colorAt: (hx, hy, hz, _nx, ny, _nz, ao) => {
      const mottle = valueNoise3(hx * 12, hy * 12, hz * 12);
      const flankT = smoothstep(0.64, -0.06, ny);
      const chinT = smoothstep(-0.08, -0.78, ny);
      let col = lerpRgb(DORSAL_OLIVE, FLANK_KHAKI, flankT);
      col = lerpRgb(col, BELLY_CREAM, chinT);
      col = lerpRgb(col, DORSAL_DARK, smoothstep(0.24, 0.86, ny) * (0.58 + 0.25 * mottle));

      // Warm dark rose palate & lower mouth floor lining inside carved open mouth gap
      if (hz > 0.15 && hz < 0.42 && Math.abs(hx) < 0.072 && hy > -0.115 && hy < -0.032) {
        const mouthT = smoothstep(0.072, 0.026, Math.abs(hx)) * (1 - ao) * 1.45;
        col = lerpRgb(col, MOUTH_ROSE, clamp01(mouthT * 0.9));
      }
      const aoFactor = lerp(0.28, 1.0, Math.pow(ao, 1.22));
      return lerpRgb(CREASE_UMBER, col, aoFactor);
    },
  });
  headGeo.applyMatrix4(HEAD_MAT);
  skin.push(headGeo);

  // 3) Subtle bony gular osteoderm armor pebbles tucked cleanly beneath throat
  for (let i = 0; i < 16; i++) {
    const f = i / 15;
    const pz = lerp(1.18, 1.66, f);
    const lat = ((i % 3) - 1) * 0.046 + Math.sin(i * 2.3) * 0.012;
    const px = lerp(0.03, 0.15, f) + lat;
    const py = lerp(0.61, 0.67, f) + Math.abs(lat) * 0.24;
    const boss = new THREE.SphereGeometry(0.014 + (i % 3) * 0.003, 8, 6);
    boss.scale(1.0, 0.62, 1.25);
    boss.translate(px, py, pz);
    applyTriplanarBoxUv(boss, 2.0);
    paintGeometrySrgb(boss, 0.56, 0.51, 0.34);
    skin.push(boss);
  }

  // 4) 15 Staggered Broad Pentagonal Hand-Carved Fluted Dorsal Plates
  PLATE_SPECS.forEach((ps, idx) => {
    const dir = idx % 2 === 0 ? -1 : 1;
    const pt = SPINE_CURVE.getPointAt(ps.t);
    const r = sampleSpineRadius(ps.t);
    const plateGeo = createHeroStegoPlate(
      ps.w,
      ps.h,
      ps.thick,
      ps.tiltX,
      dir * ps.leanZ,
      idx * 1.47 + 0.35,
    );
    const latOffset = dir * Math.min(0.095, r * 0.22);
    plateGeo.translate(pt.x + latOffset, pt.y + r * 0.90 - 0.055, pt.z);
    plates.push(plateGeo);
  });

  // 5) Iconic Bold Swept-Back 4-Spike Thagomizer Tail Fan (roots sunk cleanly inside tail flesh!)
  const thagoSpikes: Array<{ root: THREE.Vector3; mid: THREE.Vector3; tip: THREE.Vector3; r: number }> = [
    {
      root: new THREE.Vector3(-0.13, 0.93, -2.44),
      mid: new THREE.Vector3(-0.42, 0.99, -2.68),
      tip: new THREE.Vector3(-0.69, 1.09, -2.94),
      r: 0.058,
    },
    {
      root: new THREE.Vector3(-0.12, 0.93, -2.44),
      mid: new THREE.Vector3(0.18, 0.99, -2.68),
      tip: new THREE.Vector3(0.46, 1.09, -2.94),
      r: 0.058,
    },
    {
      root: new THREE.Vector3(-0.18, 0.91, -2.72),
      mid: new THREE.Vector3(-0.40, 0.94, -3.08),
      tip: new THREE.Vector3(-0.58, 1.01, -3.40),
      r: 0.050,
    },
    {
      root: new THREE.Vector3(-0.18, 0.91, -2.72),
      mid: new THREE.Vector3(-0.02, 0.94, -3.08),
      tip: new THREE.Vector3(0.16, 1.01, -3.40),
      r: 0.050,
    },
  ];
  thagoSpikes.forEach((sp, idx) => {
    plates.push(createRibbedTailSpike(sp.root, sp.mid, sp.tip, sp.r, idx * 2.1 + 0.7));
  });

  // 6) Smooth Curved Keratin Beak Rim Caps (zero piercing cones!), recessed teeth, tongue & wet eyes!
  const upperBeak = createKeratinBeakCap(0.042, 0.026, 0.072, -0.012);
  upperBeak.rotateX(0.04);
  upperBeak.translate(0, -0.050, 0.424);
  upperBeak.applyMatrix4(HEAD_MAT);
  ivory.push(upperBeak);

  const lowerBeak = createKeratinBeakCap(0.034, 0.020, 0.058, 0.008);
  lowerBeak.rotateX(0.06);
  lowerBeak.translate(0, -0.125, 0.376);
  lowerBeak.applyMatrix4(HEAD_MAT);
  ivory.push(lowerBeak);

  const tongue = new THREE.SphereGeometry(0.032, 10, 8);
  tongue.scale(0.84, 0.38, 2.35);
  tongue.rotateX(0.26);
  tongue.translate(0, -0.092, 0.255);
  tongue.applyMatrix4(HEAD_MAT);
  applyTriplanarBoxUv(tongue, 2.0);
  paintGeometrySrgb(tongue, 0.56, 0.29, 0.24);
  skin.push(tongue);

  for (const dir of [-1, 1] as const) {
    // Tiny recessed leaf-shaped cheek teeth cleanly seated inside mouth cavity
    for (let t = 0; t < 4; t++) {
      const tz = 0.20 + t * 0.024;
      const tooth = new THREE.ConeGeometry(0.0055, 0.014, 6);
      tooth.rotateX(Math.PI);
      tooth.translate(dir * 0.032, -0.052 - t * 0.004, tz);
      tooth.applyMatrix4(HEAD_MAT);
      ivory.push(tooth);
    }

    // Thick dark scaly eyelids cradling glossy eye inside carved orbit
    const lid = new THREE.TorusGeometry(0.024, 0.0085, 8, 14);
    lid.rotateY(Math.PI / 2);
    lid.scale(0.88, 0.78, 1.15);
    lid.translate(dir * 0.088, 0.024, 0.142);
    lid.applyMatrix4(HEAD_MAT);
    paintGeometrySrgb(lid, 0.16, 0.15, 0.09);
    accent.push(lid);

    const eye = new THREE.SphereGeometry(0.021, 12, 10);
    eye.translate(dir * 0.085, 0.024, 0.142);
    eye.applyMatrix4(HEAD_MAT);
    eyes.push(eye);
  }

  // 7) Subtle weathered keratin hooves seated flush inside toes (5 front / 3 hind!)
  for (const l of LIMBS) {
    const spreads = l.isFront ? [-0.72, -0.36, 0, 0.36, 0.72] : [-0.46, 0, 0.46];
    for (const sp of spreads) {
      const tr = l.rFoot * 0.96;
      const sinS = Math.sin(sp);
      const cosS = Math.cos(sp);
      const tx = l.foot.x + sinS * (tr + 0.028);
      const tz = l.foot.z + 0.02 + cosS * (tr * 1.12 + 0.034);
      const hoof = new THREE.SphereGeometry(0.032, 10, 8);
      hoof.scale(0.95, 0.62, 1.12);
      hoof.rotateY(sp);
      hoof.translate(tx, 0.020, tz);
      ivory.push(hoof);
    }
  }

  return { skinParts: skin, plateParts: plates, accentParts: accent, ivoryParts: ivory, eyeParts: eyes };
}
