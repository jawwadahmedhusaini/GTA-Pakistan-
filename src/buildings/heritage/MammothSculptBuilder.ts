import * as THREE from 'three';

export interface MammothParts {
  /** Seamless dual-resolution SDF body, legs, domed cranium, raised curling trunk, sculpted ears & tail. */
  skinParts: THREE.BufferGeometry[];
  /** Dark matte accents: organic bristly tail tassel tuft & hooded eyelid rims. */
  accentParts: THREE.BufferGeometry[];
  /** Sweeping curved weathered ivory tusks with basal cementum collars & growth rings. */
  tuskParts: THREE.BufferGeometry[];
  /** Blunt weathered keratin toenails (5 front / 4 hind per foot). */
  nailParts: THREE.BufferGeometry[];
  /** Glossy dark obsidian-amber eyes tucked cleanly beneath supraorbital brow ridges. */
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
// Math & SDF primitives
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

function applyTriplanarBoxUv(geo: THREE.BufferGeometry, scale: number = 1.25): void {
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
// Authentic Jahangir Park Mammoth / Elephant Palette (from unnamed__1__3cafa9e7.jpg)
// =============================================================================

const HIDE_DORSAL_DARK: readonly [number, number, number] = [0.22, 0.23, 0.25];
const HIDE_MID_SLATE: readonly [number, number, number] = [0.40, 0.42, 0.43];
const HIDE_BELLY_ASH: readonly [number, number, number] = [0.56, 0.55, 0.53];
const HIDE_CREASE: readonly [number, number, number] = [0.11, 0.12, 0.13];
const HIDE_FOOT_DUST: readonly [number, number, number] = [0.46, 0.43, 0.37];
const TRUNK_TIP_ROSE: readonly [number, number, number] = [0.34, 0.27, 0.26];
const HAIR_TUFT_DARK: readonly [number, number, number] = [0.12, 0.11, 0.10];
const NAIL_HORN_MID: readonly [number, number, number] = [0.58, 0.54, 0.45];

// =============================================================================
// Anatomical Skeleton (local meters, facing +Z, resting flat at y = 0.0)
// Scaled ~1.58x in Jahangir Park -> ~4.2 m head/shoulder height, ~7.6 m overall
// =============================================================================

// Walking spine sloping from soaring shoulder hump down toward compact rounded rump
const SPINE_CTRL: Array<[number, number, number, number]> = [
  [0.00, 1.56, -1.60, 0.46], // 0: rounded rear rump
  [0.00, 1.88, -1.16, 0.72], // 1: sacral pelvis slope
  [0.00, 2.02, -0.52, 0.86], // 2: mid-back barrel arch
  [0.00, 1.98, 0.18, 0.90],  // 3: deep ribcage
  [0.00, 2.04, 0.78, 0.84],  // 4: soaring muscular shoulder peak
  [0.00, 2.04, 1.24, 0.56],  // 5: tapered neck collar (clean reveal for ears!)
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

// Raised curling trunk spline matching unnamed__1__3cafa9e7.jpg iconic trumpeting stride
const TRUNK_CTRL: Array<[number, number, number, number]> = [
  [0.00, 1.84, 1.96, 0.295], // 0: heavy muscular trunk root between tusk sheaths
  [0.00, 1.62, 2.28, 0.242], // 1: sweeping down-forward bridge
  [0.00, 1.56, 2.62, 0.200], // 2: low forward curve
  [0.00, 1.72, 2.94, 0.168], // 3: rising boldly outward
  [0.00, 2.04, 3.12, 0.138], // 4: vertical upward sweep
  [0.00, 2.34, 3.04, 0.112], // 5: curling gracefully back
  [0.00, 2.48, 2.82, 0.089], // 6: cupped curled prehensile tip
  [0.00, 2.38, 2.68, 0.068], // 7: final nostril curl lip
];

const TRUNK_CURVE = new THREE.CatmullRomCurve3(
  TRUNK_CTRL.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
  false,
  'catmullrom',
  0.45,
);

// Pre-sampled dense trunk lookup for fast accurate accordion-ring distance evaluation
const TRUNK_LUT_N = 32;
const TRUNK_LUT_P: Vec3[] = [];
for (let i = 0; i <= TRUNK_LUT_N; i++) {
  const pt = TRUNK_CURVE.getPoint(i / TRUNK_LUT_N);
  TRUNK_LUT_P.push({ x: pt.x, y: pt.y, z: pt.z });
}

function sampleTrunkRadius(t: number): number {
  const f = clamp01(t) * (TRUNK_CTRL.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(TRUNK_CTRL.length - 1, i0 + 1);
  return lerp(TRUNK_CTRL[i0][3], TRUNK_CTRL[i1][3], f - i0);
}

// Smooth dedicated tail spline (rendered as high-res smooth lofted tube, zero voxel stair-stepping!)
const TAIL_CTRL: Array<[number, number, number, number]> = [
  [0.00, 1.66, -1.56, 0.128],
  [0.01, 1.44, -1.86, 0.082],
  [0.025, 1.12, -2.02, 0.054],
  [0.04, 0.78, -2.08, 0.036],
  [0.048, 0.64, -2.10, 0.030],
];

const TAIL_CURVE = new THREE.CatmullRomCurve3(
  TAIL_CTRL.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
  false,
  'catmullrom',
  0.5,
);

function sampleTailRadius(t: number): number {
  const f = clamp01(t) * (TAIL_CTRL.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(TAIL_CTRL.length - 1, i0 + 1);
  return lerp(TAIL_CTRL[i0][3], TAIL_CTRL[i1][3], f - i0);
}

interface LegSpec {
  side: 1 | -1;
  isFront: boolean;
  hip: [number, number, number, number];
  knee: [number, number, number, number];
  ankle: [number, number, number, number];
  foot: [number, number, number, number];
  footYaw: number;
}

// Dynamic walking stride matching unnamed__1__3cafa9e7.jpg
const LEGS: LegSpec[] = [
  // Front-Left (+X): stepping confidently forward
  {
    side: 1,
    isFront: true,
    hip: [0.54, 1.88, 0.84, 0.45],
    knee: [0.53, 1.08, 0.98, 0.315],
    ankle: [0.52, 0.40, 1.22, 0.245],
    foot: [0.52, 0.08, 1.28, 0.305],
    footYaw: 0.05,
  },
  // Front-Right (-X): planted slightly back carrying shoulder weight
  {
    side: -1,
    isFront: true,
    hip: [-0.54, 1.88, 0.80, 0.45],
    knee: [-0.53, 1.06, 0.72, 0.315],
    ankle: [-0.52, 0.40, 0.62, 0.245],
    foot: [-0.52, 0.08, 0.60, 0.305],
    footYaw: -0.04,
  },
  // Rear-Right (-X): swinging smoothly forward
  {
    side: -1,
    isFront: false,
    hip: [-0.52, 1.72, -1.04, 0.46],
    knee: [-0.51, 1.04, -0.78, 0.345],
    ankle: [-0.50, 0.42, -0.82, 0.238],
    foot: [-0.50, 0.08, -0.72, 0.295],
    footYaw: -0.05,
  },
  // Rear-Left (+X): trailing behind pushing forward
  {
    side: 1,
    isFront: false,
    hip: [0.52, 1.72, -1.10, 0.46],
    knee: [0.51, 1.04, -1.24, 0.335],
    ankle: [0.50, 0.44, -1.44, 0.238],
    foot: [0.50, 0.08, -1.50, 0.295],
    footYaw: 0.04,
  },
];

function buildCapsules(curve: THREE.CatmullRomCurve3, segs: number, radFn: (t: number) => number): SdfPrimCapsule[] {
  const out: SdfPrimCapsule[] = [];
  let prev = curve.getPoint(0);
  let prevR = radFn(0);
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    const r = radFn(t);
    out.push({ ax: prev.x, ay: prev.y, az: prev.z, bx: p.x, by: p.y, bz: p.z, ra: prevR, rb: r });
    prev = p;
    prevR = r;
  }
  return out;
}

const SPINE_CAPS = buildCapsules(SPINE_CURVE, 14, sampleSpineRadius);
const TRUNK_CAPS = buildCapsules(TRUNK_CURVE, 18, sampleTrunkRadius);

const LEG_CAPS: SdfPrimCapsule[] = [];
for (const leg of LEGS) {
  LEG_CAPS.push(
    { ax: leg.hip[0], ay: leg.hip[1], az: leg.hip[2], bx: leg.knee[0], by: leg.knee[1], bz: leg.knee[2], ra: leg.hip[3], rb: leg.knee[3] },
    { ax: leg.knee[0], ay: leg.knee[1], az: leg.knee[2], bx: leg.ankle[0], by: leg.ankle[1], bz: leg.ankle[2], ra: leg.knee[3], rb: leg.ankle[3] },
    { ax: leg.ankle[0], ay: leg.ankle[1], az: leg.ankle[2], bx: leg.foot[0], by: leg.foot[1], bz: leg.foot[2], ra: leg.ankle[3], rb: leg.foot[3] },
  );
}

// =============================================================================
// Body SDF (h = 0.056: seamless torso, shoulder hump, belly, stride legs)
// =============================================================================

function evalBodySdf(px: number, py: number, pz: number, withDetail: boolean): number {
  let d = 1e6;
  for (let i = 0; i < SPINE_CAPS.length; i++) {
    const c = SPINE_CAPS[i];
    const dc = sdRoundCone(px, py, pz, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.ra, c.rb);
    d = smin(d, dc, 0.16);
  }

  // Towering mammoth shoulder hump & scapular fullness
  const hump = sdEllipsoid(px, py, pz, 0.0, 2.34, 0.80, 0.56, 0.44, 0.58);
  d = smin(d, hump, 0.22);

  // Deep barrel ribcage & hanging pachyderm belly
  const belly = sdEllipsoid(px, py, pz, 0.0, 1.54, 0.04, 0.86, 0.62, 1.06);
  d = smin(d, belly, 0.24);

  // Broad muscular pectoral chest joining forelegs
  const chest = sdEllipsoid(px, py, pz, 0.0, 1.54, 1.02, 0.68, 0.54, 0.54);
  d = smin(d, chest, 0.20);

  // Heavy gluteal rump fullness sloping down behind pelvis
  const ax = Math.abs(px);
  const glutes = sdEllipsoid(ax, py, pz, 0.40, 1.72, -1.24, 0.52, 0.50, 0.56);
  d = smin(d, glutes, 0.22);

  // Scapular shoulder bulges (athletic relief on upper front quarters, clear behind ears!)
  const scap = sdEllipsoid(ax, py, pz, 0.52, 1.96, 0.72, 0.34, 0.44, 0.38);
  d = smin(d, scap, 0.18);

  // Tapered muscular neck bridge extending smoothly forward into skull base
  const neckBridge = sdEllipsoid(px, py, pz, 0.0, 2.02, 1.44, 0.44, 0.46, 0.44);
  d = smin(d, neckBridge, 0.18);

  // Four stout walking columnar legs
  let legsD = 1e6;
  for (let i = 0; i < LEG_CAPS.length; i++) {
    const c = LEG_CAPS[i];
    const dl = sdRoundCone(px, py, pz, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.ra, c.rb);
    legsD = smin(legsD, dl, 0.12);
  }
  d = smin(d, legsD, 0.18);

  // Grounded broad elephantine foot pads (flat-soled at y = 0.0)
  for (const leg of LEGS) {
    const pad = sdEllipsoid(px, py, pz, leg.foot[0], 0.08, leg.foot[2] + 0.04, 0.33, 0.16, 0.36);
    d = smin(d, pad, 0.08);
  }

  // Natural pachyderm skin relief (rib contours, localized elbow pleats & knee creases — NO tire rings!)
  if (withDetail && d < 0.14) {
    // Broad soft ribcage contours along mid flanks
    const flankMask = smoothstep(-0.62, 0.06, pz) * smoothstep(0.90, 0.28, pz)
      * smoothstep(1.22, 1.66, py) * smoothstep(2.38, 1.94, py)
      * smoothstep(0.45, 0.74, ax);
    if (flankMask > 0.01) {
      d += Math.sin((pz + py * 0.20) * 16.0) * 0.011 * flankMask;
    }

    // Thick vertical pachyderm skin pleats clustered right behind elbow/shoulder crease
    const elbowFold = Math.exp(-(((pz - 0.52) / 0.24) ** 2))
      * smoothstep(0.96, 1.38, py) * smoothstep(2.14, 1.65, py)
      * smoothstep(0.44, 0.70, ax);
    d += Math.sin(pz * 28.0) * 0.015 * elbowFold;

    // Gentle sagging belly edge rim tension fold
    const bellyFold = smoothstep(0.88, 1.28, py) * smoothstep(1.68, 1.28, py)
      * smoothstep(-0.72, -0.32, pz) * smoothstep(0.62, 0.24, pz)
      * smoothstep(0.48, 0.74, ax);
    d += Math.sin(py * 20.0 + pz * 2.5) * 0.008 * bellyFold;

    // Localized organic joint wrinkles ONLY at bent knee/elbow & ankle joints (smooth muscular shafts!)
    const kneeBand = Math.exp(-(((py - 1.04) / 0.16) ** 2));
    const ankleBand = Math.exp(-(((py - 0.39) / 0.11) ** 2));
    if (kneeBand + ankleBand > 0.04) {
      const asym = valueNoise3(px * 4.5, py * 3.0, pz * 4.5) * 1.4;
      const jointCrease = Math.sin(py * 42.0 + asym + pz * 4.0) * 0.0085 * kneeBand
        + Math.sin(py * 48.0 + asym) * 0.0065 * ankleBand;
      d += jointCrease - (kneeBand * 0.010 + ankleBand * 0.006);
    }

    // Subtle rump crease above hocks
    const rumpFold = Math.exp(-(((py - 1.30) / 0.22) ** 2)) * smoothstep(-1.05, -1.48, pz);
    d += Math.sin(py * 26.0) * 0.008 * rumpFold;

    // Multi-frequency weathered concrete/hide micro-relief
    const n = valueNoise3(px * 4.2 + 3.1, py * 4.2, pz * 4.2 - 1.7);
    d += (n - 0.5) * 0.014;
  }

  // Flat-bottomed ground plane clamp at y = 0.0
  d = Math.max(d, -py);
  return d;
}

// =============================================================================
// High-Resolution Head + Smooth Double-Domed Cranium + Raised Trunk SDF (h = 0.032)
// =============================================================================

function evalHeadSdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);

  // Smooth rounded rear lobe seated deep inside body neck collar (zero step seam!)
  let d = sdEllipsoid(px, py, pz, 0.0, 2.04, 1.54, 0.51, 0.52, 0.48);

  // Iconic Asian elephant / mammoth high domed cranium (unified dome + subtle twin parietal bosses!)
  const mainCrown = sdEllipsoid(px, py, pz, 0.0, 2.40, 1.59, 0.44, 0.42, 0.42);
  d = smin(d, mainCrown, 0.18);
  const domeL = sdEllipsoid(ax, py, pz, 0.17, 2.50, 1.60, 0.27, 0.30, 0.32);
  d = smin(d, domeL, 0.16);

  // Smooth temple bridge filling transition between parietal crown dome & cheek arch
  const templeBridge = sdEllipsoid(ax, py, pz, 0.30, 2.26, 1.66, 0.25, 0.26, 0.28);
  d = smin(d, templeBridge, 0.18);

  // Broad muscular cheek & zygomatic arch flowing smoothly down from forehead
  const cheek = sdEllipsoid(ax, py, pz, 0.37, 1.94, 1.74, 0.24, 0.30, 0.32);
  d = smin(d, cheek, 0.16);

  // Smooth sloping mammoth forehead transitioning cleanly into trunk bridge
  const forehead = sdEllipsoid(px, py, pz, 0.0, 2.15, 1.84, 0.40, 0.34, 0.32);
  d = smin(d, forehead, 0.16);

  // Prominent supraorbital brow ridges overhanging outward eye sockets
  const brow = sdRoundCone(ax, py, pz, 0.26, 2.14, 1.96, 0.50, 2.11, 1.86, 0.088, 0.072);
  d = smin(d, brow, 0.08);

  // Heavy lower malar lid rim beneath eye opening
  const lowerLid = sdRoundCone(ax, py, pz, 0.28, 1.91, 1.97, 0.49, 1.92, 1.85, 0.068, 0.062);
  d = smin(d, lowerLid, 0.075);

  // Thick paired maxillary tusk alveoli (muscular tusk sheaths tightly hugging tusk roots!)
  const sheath = sdRoundCone(ax, py, pz, 0.27, 1.72, 1.90, 0.35, 1.54, 2.22, 0.175, 0.145);
  d = smin(d, sheath, 0.10);

  // Heavy throat / hanging chin dewlap beneath skull
  const dewlap = sdEllipsoid(px, py, pz, 0.0, 1.62, 1.62, 0.37, 0.26, 0.38);
  d = smin(d, dewlap, 0.14);

  // Pointed spout-like lower mandible lip tucked cleanly beneath tusk sheaths
  const jaw = sdRoundCone(px, py, pz, 0.0, 1.54, 1.72, 0.0, 1.41, 2.05, 0.165, 0.092);
  d = smin(d, jaw, 0.08);

  // Iconic raised trumpeting curling trunk
  let trunkD = 1e6;
  for (let i = 0; i < TRUNK_CAPS.length; i++) {
    const c = TRUNK_CAPS[i];
    const dt = sdRoundCone(px, py, pz, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.ra, c.rb);
    trunkD = smin(trunkD, dt, 0.055);
  }
  d = smin(d, trunkD, 0.11);

  // Subtle raised dorsal prehensile "finger" lip at curled trunk tip
  const tipFinger = sdRoundCone(px, py, pz, 0.0, 2.40, 2.70, 0.0, 2.34, 2.63, 0.044, 0.025);
  d = smin(d, tipFinger, 0.03);

  // Carvings: outward eye sockets, shallow crown cleft, recessed mouth, crisp trunk accordion rings
  if (withDetail) {
    // Crisp outward recessed orbital eye sockets (clearly visible from front & side!)
    const eyeSocket = sdEllipsoid(ax, py, pz, 0.455, 2.015, 1.905, 0.078, 0.068, 0.082);
    d = smax(d, -eyeSocket, 0.034);

    // Very subtle shallow midline crown valley (never sharp boxing-glove notch!)
    const crownCleft = sdEllipsoid(px, py, pz, 0.0, 2.82, 1.60, 0.07, 0.14, 0.22);
    d = smax(d, -crownCleft, 0.08);

    // Recessed inner mouth opening beneath trunk & above lower spout lip
    const mouthGap = sdEllipsoid(px, py, pz, 0.0, 1.54, 1.98, 0.19, 0.072, 0.16);
    d = smax(d, -mouthGap, 0.035);

    // Twin recessed nostril depressions inside curled trunk tip
    const nostrilHole = sdEllipsoid(ax, py, pz, 0.024, 2.37, 2.72, 0.022, 0.025, 0.032);
    d = smax(d, -nostrilHole, 0.015);

    // Silky-smooth continuously interpolated accordion ring creases along the raised trunk!
    if (pz > 1.90 && trunkD < 0.09) {
      let bestT = 0;
      let bestD2 = 1e9;
      for (let i = 0; i < TRUNK_LUT_N; i++) {
        const a = TRUNK_LUT_P[i];
        const b = TRUNK_LUT_P[i + 1];
        const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
        const l2 = abx * abx + aby * aby + abz * abz;
        const u = l2 > 1e-8 ? clamp01(((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / l2) : 0;
        const cx = a.x + abx * u, cy = a.y + aby * u, cz = a.z + abz * u;
        const d2 = (px - cx) ** 2 + (py - cy) ** 2 + (pz - cz) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestT = (i + u) / TRUNK_LUT_N;
        }
      }
      const ringStrength = smoothstep(0.03, 0.14, bestT) * smoothstep(0.97, 0.82, bestT);
      const wave = Math.sin(bestT * 19.0 * Math.PI * 2);
      // Soft rounded fleshy cushion rings separated by clean curved creases
      const groove = Math.pow(Math.max(0, -wave), 1.35);
      d += groove * 0.0115 * ringStrength - Math.max(0, wave) * 0.0045 * ringStrength;
    }

    // Subtle horizontal forehead & brow skin tension lines
    const faceWrinkle = smoothstep(1.80, 2.02, pz) * smoothstep(1.85, 2.40, py) * (pz < 2.15 ? 1 : 0);
    if (faceWrinkle > 0.01) {
      d += Math.sin(py * 36.0 + Math.abs(px) * 10.0) * 0.006 * faceWrinkle;
    }

    const n = valueNoise3(px * 6.5 - 2.3, py * 6.5 + 1.1, pz * 6.5);
    d += (n - 0.5) * 0.009;
  }

  return d;
}

// =============================================================================
// Generic Naive Surface Nets Mesher (coarse skipping + ray-marched SDF AO)
// =============================================================================

const CUBE_CORNERS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
];

const CUBE_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

interface SurfaceNetsConfig {
  minX: number; maxX: number;
  minY: number; maxY: number;
  minZ: number; maxZ: number;
  h: number;
  smoothWeight: number;
  clampGroundY: boolean;
  aoSteps: number[];
  aoScale: number;
  uvScale: number;
  sdf: (x: number, y: number, z: number, withDetail: boolean) => number;
  colorAt: (px: number, py: number, pz: number, nx: number, ny: number, nz: number, ao: number) => [number, number, number];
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

  const block = 4;
  const coarseThresh = h * block * 1.15;
  for (let bz = 0; bz < nz; bz += block) {
    const cz = minZ + Math.min(nz - 1, bz + block * 0.5) * h;
    for (let by = 0; by < ny; by += block) {
      const cy = minY + Math.min(ny - 1, by + block * 0.5) * h;
      for (let bx = 0; bx < nx; bx += block) {
        const cx = minX + Math.min(nx - 1, bx + block * 0.5) * h;
        const dc = sdf(cx, cy, cz, false);
        if (dc > coarseThresh) continue;
        const izMax = Math.min(nz, bz + block);
        const iyMax = Math.min(ny, by + block);
        const ixMax = Math.min(nx, bx + block);
        for (let iz = bz; iz < izMax; iz++) {
          const z = minZ + iz * h;
          const oz = iz * strideZ;
          for (let iy = by; iy < iyMax; iy++) {
            const y = minY + iy * h;
            const oy = oz + iy * strideY;
            for (let ix = bx; ix < ixMax; ix++) {
              field[oy + ix] = sdf(minX + ix * h, y, z, true);
            }
          }
        }
      }
    }
  }

  const evalN = (px: number, py: number, pz: number, out: Vec3): void => {
    const e = h * 0.36;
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
  applyTriplanarBoxUv(geo, cfg.uvScale);
  return geo;
}

// =============================================================================
// Shared Mammoth Hide Painter (smooth gradients — ZERO hard cutoff seams!)
// =============================================================================

function paintMammothHide(
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  ao: number,
): [number, number, number] {
  const dorsal = clamp01(ny * 0.62 + 0.38);
  let col = lerpRgb(HIDE_BELLY_ASH, HIDE_MID_SLATE, smoothstep(0.18, 0.56, dorsal));
  col = lerpRgb(col, HIDE_DORSAL_DARK, smoothstep(0.56, 0.94, dorsal));

  // Subtle dappled slate mottling for natural weathered stone-hide depth
  const mottle = valueNoise3(px * 2.2 + 7.4, py * 2.2, pz * 2.2 - 3.9);
  col = lerpRgb(col, HIDE_DORSAL_DARK, smoothstep(0.58, 0.85, mottle) * 0.24);
  col = lerpRgb(col, HIDE_BELLY_ASH, smoothstep(0.12, 0.42, 1.0 - mottle) * 0.16);

  // Subtle sun-bleached highlight along soaring shoulder hump & head dome
  const crownLift = smoothstep(2.15, 2.68, py) * clamp01(ny * 0.7 + 0.3);
  col = lerpRgb(col, [0.50, 0.51, 0.53], crownLift * 0.28);

  // Warm Karachi limestone-dust wash along lower legs & feet
  const footDust = (1.0 - smoothstep(0.08, 0.82, py)) * 0.42;
  col = lerpRgb(col, HIDE_FOOT_DUST, footDust);

  // Smooth radial dusty-rose blend right around the curled trunk nostril tip!
  const tipDist = Math.hypot(px, py - 2.38, pz - 2.69);
  if (tipDist < 0.36) {
    col = lerpRgb(col, TRUNK_TIP_ROSE, (1.0 - smoothstep(0.04, 0.36, tipDist)) * 0.52);
  }

  // Smooth recessed mouth shadow under trunk
  const mouthDist = Math.hypot(px, (py - 1.54) * 2.0, (pz - 1.98) * 1.4);
  if (mouthDist < 0.25) {
    col = lerpRgb(HIDE_CREASE, col, smoothstep(0.05, 0.25, mouthDist));
  }

  // Deep crevice AO darkening inside trunk wrinkles, eye sockets, groin & armpits
  const aoPow = Math.pow(clamp01(ao), 1.45);
  col = lerpRgb(HIDE_CREASE, col, 0.22 + 0.78 * aoPow);

  // Extra crisp dark framing right inside eye sockets
  const eyeD = Math.hypot(Math.abs(px) - 0.455, py - 2.015, pz - 1.905);
  if (eyeD < 0.125) {
    col = lerpRgb(HIDE_CREASE, col, smoothstep(0.04, 0.125, eyeD));
  }

  // Faint vertical rain-wash streaks across flanks
  const streak = valueNoise3(px * 6.5, py * 0.9, pz * 6.5);
  col = lerpRgb(col, HIDE_CREASE, smoothstep(0.72, 0.95, streak) * 0.11 * (1.0 - dorsal * 0.5));

  void nz;
  return col;
}

// =============================================================================
// Dedicated Sculpted Folded Pachyderm Ears (cleanly proud of head/neck!)
// =============================================================================

function buildSculptedEar(side: 1 | -1): THREE.BufferGeometry {
  // Parametric high-resolution rounded-triangular Asian/mammoth ear pinna
  // Thick rolled upper/outer helix rim, cupped concave forward face, radial cartilage veins!
  const uSegs = 20; // outward from skull root (0) to outer margin (1)
  const vSegs = 24; // around closed vertical height (-1 lower lobe .. +1 upper crest)

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const c = new THREE.Color();

  // Build both front and back faces sharing closed perimeter rim edge
  const addPoint = (u: number, v: number, faceSign: 1 | -1): void => {
    // Smooth rounded-triangular Asian/mammoth ear pinna anchored deep inside temple!
    const vPos = v * 0.5 + 0.5; // 0 lower lobe, 1 upper rounded crest
    const env = Math.sin(vPos * Math.PI);
    const widthProfile = Math.pow(Math.max(0.0, env), 0.62) * (0.76 + 0.28 * vPos);
    const spanU = u * Math.max(0.02, widthProfile) * 0.68; // outward span tapering smoothly to 0 at top/bottom!
    const localY = lerp(-0.52, 0.42, vPos) + Math.sin(u * Math.PI * 0.85) * 0.05 * (vPos - 0.35);

    // Gentle outward-flared cup staying completely clear IN FRONT of shoulder mass!
    const backSweep = -0.14 * spanU - 0.06 * spanU * spanU;
    const cup = -0.05 * Math.sin(u * Math.PI) * env;
    const radialVein = Math.sin(v * 7.5 + u * 3.0) * 0.011 * u * env;

    // Thick rounded cartilage helix along outer curved margin (smooth taper to zero at skull attachment)
    const edgeFactor = smoothstep(0.58, 1.0, u) * env;
    const halfThick = lerp(0.068, 0.028, u * 0.72) * (0.45 + 0.55 * env) + edgeFactor * 0.018;
    const localZ = backSweep + cup + faceSign * (halfThick + radialVein * 0.5);

    // Root anchored firmly in side of head behind eye (z=1.64), flaring proudly out to ±1.06!
    const wx = side * (0.42 + spanU * 0.94);
    const wy = 2.04 + localY;
    const wz = 1.64 + localZ - spanU * 0.10;
    positions.push(wx, wy, wz);

    // Seamless slate-grey matching skull at u=0, slightly darker outer rim & dusty inner dish
    const innerDish = faceSign > 0 ? smoothstep(0.18, 0.62, u) * (1.0 - edgeFactor) * env : 0.0;
    let rgb = lerpRgb(HIDE_MID_SLATE, HIDE_DORSAL_DARK, edgeFactor * 0.52 + (faceSign < 0 ? 0.26 : 0.06));
    rgb = lerpRgb(rgb, [0.33, 0.29, 0.28], innerDish * 0.42);
    rgb = lerpRgb(HIDE_CREASE, rgb, 0.88 + Math.sin(v * 7.5 + u * 3.0) * 0.08 * u);
    c.setRGB(clamp01(rgb[0]), clamp01(rgb[1]), clamp01(rgb[2]), THREE.SRGBColorSpace);
    colors.push(c.r, c.g, c.b);
  };

  const stride = vSegs + 1;
  // Front face vertices: [0 .. (uSegs+1)*stride - 1]
  for (let iu = 0; iu <= uSegs; iu++) {
    for (let iv = 0; iv <= vSegs; iv++) {
      addPoint(iu / uSegs, (iv / vSegs) * 2 - 1, 1);
    }
  }
  const backOffset = (uSegs + 1) * stride;
  for (let iu = 0; iu <= uSegs; iu++) {
    for (let iv = 0; iv <= vSegs; iv++) {
      addPoint(iu / uSegs, (iv / vSegs) * 2 - 1, -1);
    }
  }

  // Front & back quads (consistent outward winding per ear side)
  for (let iu = 0; iu < uSegs; iu++) {
    for (let iv = 0; iv < vSegs; iv++) {
      const a = iu * stride + iv;
      const b = a + stride;
      const cc = b + 1;
      const d = a + 1;
      if (side > 0) indices.push(a, b, cc, a, cc, d);
      else indices.push(a, cc, b, a, d, cc);

      const ba = backOffset + a;
      const bb = backOffset + b;
      const bcc = backOffset + cc;
      const bd = backOffset + d;
      if (side > 0) indices.push(ba, bcc, bb, ba, bd, bcc);
      else indices.push(ba, bb, bcc, ba, bcc, bd);
    }
  }

  // Stitch outer helix rim cleanly (iu = uSegs)
  const rim = uSegs * stride;
  for (let iv = 0; iv < vSegs; iv++) {
    const f0 = rim + iv;
    const f1 = f0 + 1;
    const b0 = backOffset + f0;
    const b1 = backOffset + f1;
    if (side > 0) indices.push(f0, b0, b1, f0, b1, f1);
    else indices.push(f0, b1, b0, f0, f1, b1);
  }
  // Stitch bottom & top lobe rims (iv = 0 and iv = vSegs)
  for (let iu = 0; iu < uSegs; iu++) {
    const lf0 = iu * stride;
    const lf1 = lf0 + stride;
    const lb0 = backOffset + lf0;
    const lb1 = backOffset + lf1;
    if (side > 0) indices.push(lf0, lb0, lb1, lf0, lb1, lf1);
    else indices.push(lf0, lb1, lb0, lf0, lf1, lb1);

    const tf0 = iu * stride + vSegs;
    const tf1 = tf0 + stride;
    const tb0 = backOffset + tf0;
    const tb1 = backOffset + tf1;
    if (side > 0) indices.push(tf0, tf1, tb1, tf0, tb1, tb0);
    else indices.push(tf0, tb1, tf1, tf0, tb0, tb1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  applyTriplanarBoxUv(geo, 1.5);
  return geo;
}

// =============================================================================
// Smooth Tapered Tail + Organic Layered Bristly Tassel Tuft
// =============================================================================

function buildSmoothTail(): THREE.BufferGeometry {
  const segs = 20;
  const radSegs = 12;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const ref = new THREE.Vector3(1, 0, 0);
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = TAIL_CURVE.getPoint(t);
    const tang = TAIL_CURVE.getTangent(t).normalize();
    n.crossVectors(tang, ref);
    if (n.lengthSq() < 1e-4) n.set(0, 0, 1);
    n.normalize();
    b.crossVectors(n, tang).normalize();

    const r = sampleTailRadius(t);
    const rgb = lerpRgb(HIDE_MID_SLATE, HIDE_DORSAL_DARK, smoothstep(0.0, 0.78, t));
    c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);

    for (let j = 0; j <= radSegs; j++) {
      const a = (j / radSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(
        p.x + (n.x * ca + b.x * sa) * r,
        p.y + (n.y * ca + b.y * sa) * r,
        p.z + (n.z * ca + b.z * sa) * r,
      );
      colors.push(c.r, c.g, c.b);
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * (radSegs + 1) + j;
      const d = a + radSegs + 1;
      indices.push(a, d, a + 1, a + 1, d, d + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  applyTriplanarBoxUv(geo, 1.8);
  return geo;
}

function buildTailTuft(): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const tip = TAIL_CURVE.getPoint(0.95);
  // Seamless sculpted teardrop brush core enveloping the tail tip (zero gap, zero flat cylinder top!)
  const core = new THREE.SphereGeometry(0.068, 12, 12);
  const pos = core.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const tDown = clamp01(-y / 0.068);
    const flare = 0.72 + Math.sin(tDown * Math.PI * 0.85) * 0.55;
    const ripple = 1.0 + Math.sin(Math.atan2(z, x) * 9.0) * 0.14 * tDown;
    pos.setXYZ(i, x * flare * ripple * 0.88, y * 2.55, z * flare * ripple * 1.15);
  }
  core.computeVertexNormals();
  core.rotateX(0.14);
  core.translate(tip.x, tip.y - 0.10, tip.z - 0.02);
  paintGeometrySrgb(core, HAIR_TUFT_DARK[0], HAIR_TUFT_DARK[1], HAIR_TUFT_DARK[2]);
  ensureUv1(core);
  parts.push(core);
  return parts;
}

// =============================================================================
// Sweeping Curved Ivory Tusks, Keratin Toenails & Hooded Wet Eyes
// =============================================================================

function buildIvoryTusk(side: 1 | -1): THREE.BufferGeometry {
  const lenScale = side === 1 ? 1.02 : 0.97;
  const splay = side === 1 ? 1.04 : 0.98;
  const pts = [
    new THREE.Vector3(side * 0.29, 1.69, 1.92),
    new THREE.Vector3(side * 0.36 * splay, 1.50, 2.26),
    new THREE.Vector3(side * 0.44 * splay, 1.46, 2.66 * lenScale * 0.97),
    new THREE.Vector3(side * 0.52 * splay, 1.62, 3.00 * lenScale * 0.98),
    new THREE.Vector3(side * 0.53 * splay, 1.90, 3.24 * lenScale),
    new THREE.Vector3(side * 0.47 * splay, 2.18, 3.32 * lenScale),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.45);
  const segs = 32;
  const radSegs = 16;

  const positions: number[] = [];
  const uvs: number[] = [];
  const cols: number[] = [];
  const indices: number[] = [];

  const upRef = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    const tang = curve.getTangent(t).normalize();
    n.crossVectors(tang, upRef);
    if (n.lengthSq() < 1e-4) n.set(1, 0, 0);
    n.normalize();
    b.crossVectors(n, tang).normalize();

    const baseR = lerp(0.118, 0.015, Math.pow(t, 0.92));
    const growthWave = 1.0 + Math.sin(t * Math.PI * 2 * 11) * 0.028 * (1.0 - t * 0.65);

    const rootDark = smoothstep(0.0, 0.28, t);
    const tipPolish = smoothstep(0.76, 1.0, t);
    const ringShade = Math.sin(t * Math.PI * 2 * 11) * 0.036;
    const sr = clamp01(lerp(0.42, 0.86, rootDark) + tipPolish * 0.06 + ringShade);
    const sg = clamp01(lerp(0.36, 0.81, rootDark) + tipPolish * 0.05 + ringShade * 0.9);
    const sb = clamp01(lerp(0.26, 0.66, rootDark) + tipPolish * 0.04 + ringShade * 0.7);
    c.setRGB(sr, sg, sb, THREE.SRGBColorSpace);

    for (let j = 0; j <= radSegs; j++) {
      const a = (j / radSegs) * Math.PI * 2;
      const flute = 1.0 + Math.cos(a * 6.0) * 0.018 * (1.0 - t * 0.5);
      const r = baseR * growthWave * flute;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(
        p.x + (n.x * ca + b.x * sa) * r,
        p.y + (n.y * ca + b.y * sa) * r,
        p.z + (n.z * ca + b.z * sa) * r,
      );
      uvs.push(j / radSegs, t * 2.5);
      cols.push(c.r, c.g, c.b);
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * (radSegs + 1) + j;
      const d = a + radSegs + 1;
      indices.push(a, d, a + 1, a + 1, d, d + 1);
    }
  }

  const tipCenter = curve.getPoint(1);
  const tipIdx = positions.length / 3;
  positions.push(tipCenter.x, tipCenter.y, tipCenter.z);
  uvs.push(0.5, 2.5);
  c.setRGB(0.90, 0.86, 0.72, THREE.SRGBColorSpace);
  cols.push(c.r, c.g, c.b);
  const lastRow = segs * (radSegs + 1);
  for (let j = 0; j < radSegs; j++) {
    indices.push(lastRow + j, tipIdx, lastRow + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  ensureUv1(geo);
  return geo;
}

function buildFootToenails(): THREE.BufferGeometry[] {
  const nails: THREE.BufferGeometry[] = [];
  for (const leg of LEGS) {
    const count = leg.isFront ? 5 : 4;
    const fx = leg.foot[0];
    const fz = leg.foot[2] + 0.04;
    const fanHalf = leg.isFront ? 1.04 : 0.86;
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const ang = frac * 2.0 * fanHalf + leg.footYaw;
      const rx = 0.305;
      const rz = 0.335;
      const nx = fx + Math.sin(ang) * rx;
      const nz = fz + Math.cos(ang) * rz;

      const nail = new THREE.SphereGeometry(0.068, 10, 8);
      nail.scale(0.86, 0.94, 0.70);
      nail.rotateY(ang);
      nail.translate(nx, 0.072, nz);
      paintGeometrySrgb(nail, NAIL_HORN_MID[0], NAIL_HORN_MID[1], NAIL_HORN_MID[2]);
      ensureUv1(nail);
      nails.push(nail);
    }
  }
  return nails;
}

function buildEyeAndLidParts(): { lids: THREE.BufferGeometry[]; eyes: THREE.BufferGeometry[] } {
  const lids: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    // Hooded dark eyelid ring positioned clearly proud inside the carved orbital socket!
    const lid = new THREE.TorusGeometry(0.056, 0.022, 10, 16);
    lid.rotateY(side * Math.PI * 0.38);
    lid.translate(side * 0.458, 2.018, 1.916);
    paintGeometrySrgb(lid, HIDE_CREASE[0], HIDE_CREASE[1], HIDE_CREASE[2]);
    ensureUv1(lid);
    lids.push(lid);

    // Glossy wet obsidian-amber eye globe catching crisp sky specular glint
    const eye = new THREE.SphereGeometry(0.050, 16, 14);
    eye.translate(side * 0.464, 2.018, 1.922);
    ensureUv1(eye);
    eyes.push(eye);
  }
  return { lids, eyes };
}

// =============================================================================
// Public Builder Entrypoint
// =============================================================================

export function buildMammothSculptParts(): MammothParts {
  // 1. Body SDF Surface Nets (h = 0.056) — generous minZ prevents any rear rump clipping!
  const bodyGeo = buildSurfaceNetsMesh({
    minX: -1.16, maxX: 1.16,
    minY: -0.06, maxY: 2.94,
    minZ: -2.28, maxZ: 2.02,
    h: 0.056,
    smoothWeight: 0.36,
    clampGroundY: true,
    aoSteps: [0.06, 0.14, 0.28, 0.50],
    aoScale: 1.42,
    uvScale: 1.18,
    sdf: evalBodySdf,
    colorAt: paintMammothHide,
  });

  // 2. High-Resolution Head + Smooth Double-Domed Cranium + Raised Curling Trunk (h = 0.032)
  const headGeo = buildSurfaceNetsMesh({
    minX: -0.82, maxX: 0.82,
    minY: 1.24, maxY: 2.94,
    minZ: 1.06, maxZ: 3.34,
    h: 0.032,
    smoothWeight: 0.30,
    clampGroundY: false,
    aoSteps: [0.04, 0.10, 0.22, 0.38],
    aoScale: 1.56,
    uvScale: 1.42,
    sdf: evalHeadSdf,
    colorAt: paintMammothHide,
  });

  // 3. Dedicated sculpted ears & smooth tapered tail
  const earL = buildSculptedEar(1);
  const earR = buildSculptedEar(-1);
  const tailGeo = buildSmoothTail();

  // 4. Secondary hero anatomical details
  const tuskParts = [buildIvoryTusk(1), buildIvoryTusk(-1)];
  const nailParts = buildFootToenails();
  const tailTuft = buildTailTuft();
  const { lids, eyes } = buildEyeAndLidParts();

  return {
    skinParts: [bodyGeo, headGeo, earL, earR, tailGeo],
    accentParts: [...tailTuft, ...lids],
    tuskParts,
    nailParts,
    eyeParts: eyes,
  };
}
