import * as THREE from 'three';

export interface BrachiosaurusParts {
  /** Seamless triple-resolution SDF body/legs/tail, soaring S-curved neck & high-domed crest skull. */
  skinParts: THREE.BufferGeometry[];
  /** Dark matte recessed eyelid hoods and socket accents. */
  accentParts: THREE.BufferGeometry[];
  /** Blunt aged ivory elephantine toenails & iconic inner foreleg thumb spurs. */
  ivoryParts: THREE.BufferGeometry[];
  /** Glossy amber-obsidian herbivore eyes set cleanly beneath gentle brow ridges. */
  eyeParts: THREE.BufferGeometry[];
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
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

function sdChain(
  px: number,
  py: number,
  pz: number,
  pts: ReadonlyArray<readonly [number, number, number, number]>,
  k: number,
): number {
  let d = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const seg = sdRoundCone(px, py, pz, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3]);
    d = i === 0 ? seg : smin(d, seg, k);
  }
  return d;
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

function applyTriplanarBoxUv(geo: THREE.BufferGeometry, scale: number = 0.72): void {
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
// Authentic Weathered Jahangir Park Brachiosaurus Palette (`dinoSlateTeal`)
// Slate-teal dorsal & upper neck, dappled dark slate mottling, soft sage-grey
// flanks, warm limestone-cream belly/throat/inner legs, sandy foot dust.
// =============================================================================

const DORSAL_SLATE_TEAL: readonly [number, number, number] = [0.30, 0.37, 0.36];
const DORSAL_DARK_SPOT: readonly [number, number, number] = [0.19, 0.25, 0.25];
const FLANK_SAGE_GREY: readonly [number, number, number] = [0.49, 0.54, 0.48];
const BELLY_CREAM: readonly [number, number, number] = [0.81, 0.80, 0.66];
const CREASE_DARK: readonly [number, number, number] = [0.16, 0.19, 0.18];
const FOOT_DUST_TAN: readonly [number, number, number] = [0.47, 0.45, 0.37];

// Smoothly sample Catmull-Rom chain into dense round-cone segments to eliminate sausage bumps!
function sampleDenseChain(
  ctrl: ReadonlyArray<readonly [number, number, number, number]>,
  samples: number,
): Array<readonly [number, number, number, number]> {
  const curve = new THREE.CatmullRomCurve3(ctrl.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const rCurve = new THREE.CatmullRomCurve3(ctrl.map((p, i) => new THREE.Vector3(i / (ctrl.length - 1), p[3], 0)));
  const out: Array<readonly [number, number, number, number]> = [];
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    const p = curve.getPoint(t);
    const r = Math.max(0.035, rCurve.getPoint(t).y);
    out.push([p.x, p.y, p.z, r]);
  }
  return out;
}

// Sloped soaring body spine: silky-smooth tapered tail -> massive haunches -> towering pectoral shoulders
const BODY_SPINE_CHAIN: ReadonlyArray<readonly [number, number, number, number]> = sampleDenseChain([
  [-0.26, 0.78, -3.52, 0.048],
  [-0.18, 1.00, -2.85, 0.160],
  [-0.08, 1.32, -2.06, 0.315],
  [-0.02, 1.66, -1.30, 0.505],
  [0.0, 2.02, -0.62, 0.695],
  [0.0, 2.38, 0.04, 0.790],
  [0.0, 2.62, 0.58, 0.760],
  [0.0, 2.98, 1.02, 0.545],
], 22);

// Graceful soaring S-curved neck (dense silky Catmull-Rom taper, seamless into skull & lower jaw!)
const NECK_CHAIN: ReadonlyArray<readonly [number, number, number, number]> = sampleDenseChain([
  [0.0, 2.58, 0.60, 0.690],
  [0.0, 3.04, 1.08, 0.505],
  [0.0, 3.60, 1.40, 0.375],
  [0.0, 4.22, 1.68, 0.295],
  [0.0, 4.82, 1.98, 0.242],
  [0.0, 5.26, 2.26, 0.205],
  [0.0, 5.46, 2.48, 0.185],
], 20);

// Foot anchor coordinates (longer towering forelegs, subtle natural walking stride!)
const L_FRONT_X = 0.56;
const L_FRONT_Z = 0.36;
const R_FRONT_X = -0.56;
const R_FRONT_Z = 0.58;
const L_HIND_X = 0.58;
const L_HIND_Z = -0.66;
const R_HIND_X = -0.58;
const R_HIND_Z = -0.88;

interface NailSpec {
  cx: number;
  cz: number;
  dx: number;
  dz: number;
  rad: number;
  len: number;
  isThumbSpur?: boolean;
}

const FOOT_NAILS: NailSpec[] = [];

function registerFootNails(cx: number, cz: number, isFront: boolean, side: number): void {
  if (isFront) {
    // 3 blunt outer elephantine hoof-nails + iconic inner Brachiosaurus thumb claw spur!
    for (const ang of [-0.28, 0.12, 0.52]) {
      const a = ang * side;
      FOOT_NAILS.push({
        cx: cx + Math.sin(a) * 0.255,
        cz: cz + Math.cos(a) * 0.255,
        dx: Math.sin(a),
        dz: Math.cos(a),
        rad: 0.056,
        len: 0.088,
      });
    }
    const thumbA = -0.78 * side;
    FOOT_NAILS.push({
      cx: cx + Math.sin(thumbA) * 0.245,
      cz: cz + Math.cos(thumbA) * 0.245,
      dx: Math.sin(thumbA),
      dz: Math.cos(thumbA),
      rad: 0.058,
      len: 0.145,
      isThumbSpur: true,
    });
  } else {
    // 4 broad blunt hindfoot hoof-nails
    for (const ang of [-0.48, -0.16, 0.16, 0.48]) {
      const a = ang * side;
      FOOT_NAILS.push({
        cx: cx + Math.sin(a) * 0.265,
        cz: cz + Math.cos(a) * 0.265,
        dx: Math.sin(a),
        dz: Math.cos(a),
        rad: 0.058,
        len: 0.092,
      });
    }
  }
}

registerFootNails(L_FRONT_X, L_FRONT_Z, true, 1);
registerFootNails(R_FRONT_X, R_FRONT_Z, true, -1);
registerFootNails(L_HIND_X, L_HIND_Z, false, 1);
registerFootNails(R_HIND_X, R_HIND_Z, false, -1);

function sdSauropodFoot(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cz: number,
  isFront: boolean,
  side: number,
): number {
  const rx = isFront ? 0.25 : 0.24;
  const rz = isFront ? 0.26 : 0.28;
  let d = sdEllipsoid(px, py, pz, cx, 0.12, cz, rx, 0.145, rz);
  // Subtle rounded toe mounds around front perimeter
  const angles = isFront ? [-0.62, -0.22, 0.18, 0.56] : [-0.46, -0.15, 0.16, 0.48];
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i] * side;
    const tx = cx + Math.sin(a) * 0.21;
    const tz = cz + Math.cos(a) * 0.21;
    const toe = sdEllipsoid(px, py, pz, tx, 0.085, tz, 0.082, 0.085, 0.095);
    d = smin(d, toe, 0.038);
  }
  return d;
}

// =============================================================================
// 1. Body SDF (barrel torso, soaring shoulder arch, sloped hips, 4 pillar legs, tail)
// =============================================================================

function evalBodySdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);

  let d = sdChain(px, py, pz, BODY_SPINE_CHAIN, 0.22);

  // Massive deep pectoral barrel chest & ribcage
  const barrel = sdEllipsoid(px, py, pz, 0.0, 2.34, 0.16, 0.80, 0.82, 0.98);
  d = smin(d, barrel, 0.22);
  const chestKeel = sdEllipsoid(px, py, pz, 0.0, 2.18, 0.68, 0.62, 0.66, 0.56);
  d = smin(d, chestKeel, 0.20);
  const pelvis = sdEllipsoid(px, py, pz, 0.0, 1.98, -0.78, 0.66, 0.62, 0.62);
  d = smin(d, pelvis, 0.20);

  // Muscular flared scapular shoulders bridging front legs smoothly into upper arch
  const lScap = sdEllipsoid(px, py, pz, 0.52, 2.36, 0.42, 0.28, 0.48, 0.34);
  const rScap = sdEllipsoid(px, py, pz, -0.52, 2.36, 0.52, 0.28, 0.48, 0.34);
  d = smin(d, smin(lScap, rScap, 0.28), 0.16);

  // Powerful gluteal thighs bridging hindlegs seamlessly into sloped pelvis
  const lHaunch = sdEllipsoid(px, py, pz, 0.52, 1.88, -0.72, 0.30, 0.44, 0.38);
  const rHaunch = sdEllipsoid(px, py, pz, -0.52, 1.88, -0.84, 0.30, 0.44, 0.38);
  d = smin(d, smin(lHaunch, rHaunch, 0.28), 0.16);

  // ----- LEFT FORELEG (+X, towering columnar pillar!) -----
  const lfUpper = sdRoundCone(px, py, pz, 0.52, 2.36, 0.44, 0.60, 1.24, 0.38, 0.295, 0.225);
  const lfLower = sdRoundCone(px, py, pz, 0.60, 1.24, 0.38, L_FRONT_X, 0.18, L_FRONT_Z, 0.215, 0.195);
  const lfFoot = sdSauropodFoot(px, py, pz, L_FRONT_X, L_FRONT_Z, true, 1);
  let lFront = smin(lfUpper, lfLower, 0.11);
  lFront = smin(lFront, lfFoot, 0.08);

  // ----- RIGHT FORELEG (-X, towering stride slightly forward!) -----
  const rfUpper = sdRoundCone(px, py, pz, -0.52, 2.36, 0.52, -0.60, 1.24, 0.52, 0.295, 0.225);
  const rfLower = sdRoundCone(px, py, pz, -0.60, 1.24, 0.52, R_FRONT_X, 0.18, R_FRONT_Z, 0.215, 0.195);
  const rfFoot = sdSauropodFoot(px, py, pz, R_FRONT_X, R_FRONT_Z, true, -1);
  let rFront = smin(rfUpper, rfLower, 0.11);
  rFront = smin(rFront, rfFoot, 0.08);

  // ----- LEFT HINDLEG (+X, sturdy shorter pillar stepping forward) -----
  const lhUpper = sdRoundCone(px, py, pz, 0.52, 1.88, -0.72, 0.60, 0.96, -0.64, 0.315, 0.232);
  const lhLower = sdRoundCone(px, py, pz, 0.60, 0.96, -0.64, L_HIND_X, 0.18, L_HIND_Z, 0.220, 0.198);
  const lhFoot = sdSauropodFoot(px, py, pz, L_HIND_X, L_HIND_Z, false, 1);
  let lHind = smin(lhUpper, lhLower, 0.10);
  lHind = smin(lHind, lhFoot, 0.08);

  // ----- RIGHT HINDLEG (-X, braced slightly back) -----
  const rhUpper = sdRoundCone(px, py, pz, -0.52, 1.88, -0.84, -0.60, 0.96, -0.80, 0.315, 0.232);
  const rhLower = sdRoundCone(px, py, pz, -0.60, 0.96, -0.80, R_HIND_X, 0.18, R_HIND_Z, 0.220, 0.198);
  const rhFoot = sdSauropodFoot(px, py, pz, R_HIND_X, R_HIND_Z, false, -1);
  let rHind = smin(rhUpper, rhLower, 0.10);
  rHind = smin(rHind, rhFoot, 0.08);

  d = smin(d, smin(lFront, rFront, 0.15), 0.15);
  d = smin(d, smin(lHind, rHind, 0.15), 0.15);

  if (withDetail && d < 0.20) {
    // Broad sculpted ribcage undulations along sloped torso barrel
    const ribEnv = smoothstep(-0.72, -0.35, pz) * smoothstep(0.78, 0.42, pz)
      * smoothstep(1.62, 1.98, py) * smoothstep(2.96, 2.58, py)
      * smoothstep(0.45, 0.68, ax);
    if (ribEnv > 0) {
      const ribWave = Math.sin((pz - (py - 2.3) * 0.35) * 18.0);
      d += ribEnv * Math.max(0, -ribWave) * 0.025;
    }

    // Subtle chunky skin wrinkles across elephantine knees/wrists/ankles
    const legFold = smoothstep(0.32, 0.50, py) * smoothstep(1.18, 0.92, py) * smoothstep(0.42, 0.58, ax);
    if (legFold > 0) {
      d += legFold * Math.max(0, -Math.sin(py * 24.0)) * 0.014;
    }

    // Continuous subtle dorsal spine osteoderm ridge (zero floating spheres!)
    const dorsalMask = smoothstep(-2.6, -1.6, pz) * smoothstep(1.22, 0.95, pz)
      * smoothstep(0.22, 0.0, ax) * smoothstep(1.3, 2.2, py);
    if (dorsalMask > 0) {
      const bumps = Math.sin(pz * 11.0) * 0.5 + 0.5;
      d -= dorsalMask * (0.014 + bumps * 0.018);
    }

    // Fine pebbly weathered sauropod hide relief
    const tailFade = smoothstep(-3.45, -2.0, pz);
    const hide = valueNoise3(px * 6.5, py * 6.5, pz * 6.5);
    const macro = valueNoise3(px * 2.8 + 1.4, py * 2.8, pz * 2.8 - 1.1);
    d += ((hide - 0.5) * 0.013 + (macro - 0.5) * 0.012) * (0.25 + 0.75 * tailFade);
  }

  // Grounded firmly flat at y = 0.0
  d = Math.max(d, -py);
  return d;
}

// =============================================================================
// 2. Soaring S-Curved Neck SDF (smooth continuous ridge + transverse throat folds)
// =============================================================================

function evalNeckSdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);
  let d = sdChain(px, py, pz, NECK_CHAIN, 0.08);

  if (withDetail && d < 0.12) {
    // Whisper-subtle transverse skin creases strictly on front throat underside (never Michelin-ring sides!)
    const neckEnv = smoothstep(3.15, 3.55, py) * smoothstep(5.28, 4.92, py);
    const frontOnly = smoothstep(0.16, 0.02, ax) * smoothstep(1.35, 1.85, pz - (py - 3.6) * 0.46);
    if (neckEnv > 0 && frontOnly > 0) {
      const throatWave = Math.sin((py * 0.95 + pz * 0.35) * 18.0);
      d += neckEnv * frontOnly * Math.max(0, -throatWave) * 0.0045;
    }

    // Subtle smooth dorsal nuchal ridge along back of soaring neck
    const nuchalMask = smoothstep(3.0, 3.4, py) * smoothstep(5.40, 5.08, py)
      * smoothstep(0.12, 0.0, ax);
    if (nuchalMask > 0) {
      const crest = Math.sin(py * 12.0) * 0.5 + 0.5;
      const rearZ = smoothstep(1.85, 1.35, pz - (py - 4.0) * 0.45);
      d -= nuchalMask * rearZ * (0.007 + crest * 0.008);
    }

    const n = valueNoise3(px * 8.0 + 0.7, py * 8.0, pz * 8.0 - 1.3);
    d += (n - 0.5) * 0.0045;
  }

  return d;
}

function evalBodyAndNeckSdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const body = evalBodySdf(px, py, pz, withDetail);
  if (py < 2.2) return body;
  const neck = evalNeckSdf(px, py, pz, withDetail);
  return smin(body, neck, 0.26);
}

// =============================================================================
// 3. High-Resolution Iconic Brachiosaurus Crest-Domed Skull SDF (h = 0.024)
// =============================================================================

function evalHeadSdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);

  // Rear cranial base blending seamlessly into top of soaring S-neck & jaw hinge!
  const neckCap = sdRoundCone(px, py, pz, 0.0, 5.26, 2.26, 0.0, 5.47, 2.48, 0.205, 0.195);
  const cranium = sdEllipsoid(px, py, pz, 0.0, 5.51, 2.55, 0.210, 0.220, 0.245);

  // Iconic tall arched Brachiosaurus nasal crest dome rising majestically above eyes!
  const crestDome = sdEllipsoid(px, py, pz, 0.0, 5.69, 2.66, 0.145, 0.180, 0.195);
  const crestBridge = sdRoundCone(px, py, pz, 0.0, 5.69, 2.68, 0.0, 5.45, 2.94, 0.132, 0.108);

  // Broad rounded spatulate sauropod upper muzzle
  const snout = sdRoundCone(px, py, pz, 0.0, 5.47, 2.64, 0.0, 5.38, 3.00, 0.175, 0.145);
  const muzzleTip = sdEllipsoid(px, py, pz, 0.0, 5.37, 3.01, 0.155, 0.102, 0.125);

  let upperHead = smin(smin(neckCap, cranium, 0.095), smin(crestDome, crestBridge, 0.08), 0.075);
  upperHead = smin(upperHead, smin(snout, muzzleTip, 0.065), 0.075);

  // Sleek tucked lower mandible flowing organically out of upper throat
  const lowerJaw = sdRoundCone(px, py, pz, 0.0, 5.33, 2.42, 0.0, 5.29, 2.96, 0.165, 0.115);
  const chin = sdEllipsoid(px, py, pz, 0.0, 5.28, 2.99, 0.115, 0.068, 0.095);
  let d = smin(upperHead, smin(lowerJaw, chin, 0.055), 0.065);

  // Gentle proud brow ridges arching softly over eyes
  const brow = sdRoundCone(ax, py, pz, 0.132, 5.585, 2.48, 0.142, 5.575, 2.64, 0.048, 0.040);
  d = smin(d, brow, 0.035);

  if (withDetail) {
    // Smooth sculpted Gaussian nostril indentation perched forward on tall nasal crest dome (zero ragged hole!)
    const narisEnv = Math.exp(-(((ax - 0.110) / 0.040) ** 2))
      * Math.exp(-(((py - 5.685) / 0.032) ** 2))
      * Math.exp(-(((pz - 2.755) / 0.058) ** 2));
    d += narisEnv * 0.030;

    // Gentle recessed orbital eye sockets tucked cleanly beneath brow ridges
    const eyeSocket = sdEllipsoid(ax, py, pz, 0.184, 5.522, 2.592, 0.048, 0.040, 0.054);
    d = smax(d, -eyeSocket, 0.022);

    // Sleek soft mouth lip seam separating spatulate upper muzzle from lower mandible (zero stair-stepping!)
    const mouthLineY = lerp(5.35, 5.31, smoothstep(2.58, 3.04, pz));
    const mouthGroove = Math.exp(-(((py - mouthLineY) / 0.022) ** 2))
      * smoothstep(2.56, 2.68, pz) * smoothstep(3.12, 3.02, pz)
      * smoothstep(0.04, 0.11, ax);
    d += mouthGroove * 0.011;

    const n = valueNoise3(px * 15.0 + 1.2, py * 15.0, pz * 15.0 - 0.8);
    d += (n - 0.5) * 0.005;
  }

  return d;
}

// =============================================================================
// Naive Surface Nets Mesher (with coarse block culling + ray-marched SDF AO)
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
    if (cx * cx + cy * cy + cz * cz < 2e-12) continue;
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
// Weathered Slate-Teal-Sage -> Limestone-Cream Countershading Painter
// =============================================================================

function paintBrachiosaurusSkin(
  px: number,
  py: number,
  pz: number,
  _nx: number,
  ny: number,
  nz: number,
  ao: number,
): [number, number, number] {
  const ax = Math.abs(px);
  const up = clamp01(ny * 0.56 + 0.44);

  // On the soaring upright neck, front/throat side (+Z) takes pale limestone-cream countershading!
  const neckZone = smoothstep(2.95, 3.75, py) * smoothstep(5.45, 5.15, py);
  const neckFront = neckZone * smoothstep(-0.2, 0.72, nz);

  const flankT = smoothstep(0.68, 0.24, up);
  const bellyT = smoothstep(0.32, 0.04, up) * smoothstep(0.7, 1.5, py);
  let col = lerpRgb(DORSAL_SLATE_TEAL, FLANK_SAGE_GREY, flankT);
  col = lerpRgb(col, BELLY_CREAM, Math.max(bellyT, neckFront * 0.78));

  // Explicitly brighten lower barrel belly & throat
  const bellyZone = smoothstep(0.45, -0.35, ny) * smoothstep(1.0, 1.55, py);
  col = lerpRgb(col, BELLY_CREAM, bellyZone * 0.72);

  // Subtle dappled slate-teal park sculpture spotting across back, shoulders, thighs & upper neck
  const spotNoise = valueNoise3(px * 2.8 + 1.1, py * 2.6, pz * 2.5 - 1.7);
  if ((up > 0.34 || neckZone > 0.2 && nz < 0.25) && spotNoise > 0.48) {
    col = lerpRgb(col, DORSAL_DARK_SPOT, (spotNoise - 0.48) * 1.25 * (1.0 - neckFront * 0.8));
  }

  // Deep shadow inside recessed eye sockets & smooth high domed crest nostrils
  const eyeD = Math.hypot(ax - 0.184, py - 5.522, pz - 2.592);
  if (eyeD < 0.068) col = lerpRgb(CREASE_DARK, col, smoothstep(0.024, 0.068, eyeD));
  const nosD = Math.hypot((ax - 0.110) * 1.1, (py - 5.685) * 1.2, (pz - 2.755) * 0.85);
  if (nosD < 0.068) col = lerpRgb(CREASE_DARK, col, smoothstep(0.022, 0.068, nosD));

  // Sandy dust patina around chunky columnar feet
  const footDust = (1.0 - smoothstep(0.08, 0.48, py)) * 0.56;
  col = lerpRgb(col, FOOT_DUST_TAN, footDust);

  // Ray-marched ambient occlusion darkening every fold, rib, armpit & crest crease
  const aoPow = Math.pow(clamp01(ao), 1.44);
  col = lerpRgb(CREASE_DARK, col, 0.22 + 0.78 * aoPow);

  return col;
}

// =============================================================================
// Blunt Ivory Toenails, Iconic Thumb Spurs & Deep-Set Eyes
// =============================================================================

function buildHoofOrClaw(
  base: THREE.Vector3,
  dir: THREE.Vector3,
  radius: number,
  length: number,
  isThumbSpur: boolean,
): THREE.BufferGeometry {
  const nDir = dir.clone().normalize();
  const mid = base.clone().addScaledVector(nDir, length * 0.55);
  const tip = base.clone().addScaledVector(nDir, length);
  if (isThumbSpur) {
    tip.y -= length * 0.16;
  } else {
    tip.y = Math.max(0.012, base.y - length * 0.55);
  }
  const curve = new THREE.CatmullRomCurve3([base, mid, tip]);
  const segs = isThumbSpur ? 6 : 4;
  const radSegs = 8;
  const positions: number[] = [];
  const indices: number[] = [];
  const t0 = curve.getTangent(0).normalize();
  const ref = new THREE.Vector3(Math.abs(t0.y) > 0.9 ? 1 : 0, Math.abs(t0.y) > 0.9 ? 0 : 1, 0);
  const u = new THREE.Vector3().crossVectors(t0, ref).normalize();
  const v = new THREE.Vector3().crossVectors(t0, u).normalize();
  const tang = new THREE.Vector3();

  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    tang.copy(curve.getTangent(t)).normalize();
    u.addScaledVector(tang, -u.dot(tang)).normalize();
    v.crossVectors(tang, u).normalize();
    const r = radius * Math.pow(1.0 - t, isThumbSpur ? 0.85 : 0.42);
    for (let j = 0; j < radSegs; j++) {
      const ang = (j / radSegs) * Math.PI * 2;
      positions.push(
        p.x + (u.x * Math.cos(ang) + v.x * Math.sin(ang)) * r,
        p.y + (u.y * Math.cos(ang) + v.y * Math.sin(ang)) * r,
        p.z + (u.z * Math.cos(ang) + v.z * Math.sin(ang)) * r,
      );
    }
  }
  const tipIdx = positions.length / 3;
  positions.push(tip.x, tip.y, tip.z);

  for (let i = 0; i < segs - 1; i++) {
    for (let j = 0; j < radSegs; j++) {
      const nj = (j + 1) % radSegs;
      const a = i * radSegs + j;
      const b = i * radSegs + nj;
      const c = (i + 1) * radSegs + nj;
      const d = (i + 1) * radSegs + j;
      indices.push(a, d, b, b, d, c);
    }
  }
  const lastRow = (segs - 1) * radSegs;
  for (let j = 0; j < radSegs; j++) {
    const nj = (j + 1) % radSegs;
    indices.push(lastRow + j, tipIdx, lastRow + nj);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  applyTriplanarBoxUv(geo, 2.6);
  return geo;
}

function buildNailsAndEyes(): {
  lids: THREE.BufferGeometry[];
  ivory: THREE.BufferGeometry[];
  eyes: THREE.BufferGeometry[];
} {
  const lids: THREE.BufferGeometry[] = [];
  const ivory: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];

  for (const n of FOOT_NAILS) {
    ivory.push(buildHoofOrClaw(
      new THREE.Vector3(n.cx - n.dx * 0.03, n.isThumbSpur ? 0.11 : 0.085, n.cz - n.dz * 0.03),
      new THREE.Vector3(n.dx, n.isThumbSpur ? -0.18 : -0.45, n.dz),
      n.rad,
      n.len,
      Boolean(n.isThumbSpur),
    ));
  }

  // Gentle deep-set herbivore eyes tucked beneath brow ridges
  for (const side of [-1, 1] as const) {
    const lid = new THREE.SphereGeometry(0.038, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54);
    lid.rotateZ(-side * 0.28);
    lid.rotateX(0.20);
    lid.translate(side * 0.182, 5.530, 2.598);
    paintGeometrySrgb(lid, CREASE_DARK[0], CREASE_DARK[1], CREASE_DARK[2]);
    ensureUv1(lid);
    lids.push(lid);

    const eye = new THREE.SphereGeometry(0.033, 12, 10);
    eye.translate(side * 0.184, 5.522, 2.598);
    ensureUv1(eye);
    eyes.push(eye);
  }

  return { lids, ivory, eyes };
}

// =============================================================================
// Public Builder Entrypoint (world apex ~6.0 m when placed at y = 0.4, scale = 0.98)
// =============================================================================

export function buildBrachiosaurusSculptParts(): BrachiosaurusParts {
  // 1. Unified seamless body, barrel ribcage, 4 pillar legs, sweeping tail & soaring S-neck (h = 0.076)
  const bodyAndNeckGeo = buildSurfaceNetsMesh({
    minX: -1.04, maxX: 1.04,
    minY: -0.06, maxY: 5.75,
    minZ: -3.65, maxZ: 2.75,
    h: 0.076,
    smoothWeight: 0.34,
    clampGroundY: true,
    aoSteps: [0.09, 0.20, 0.42, 0.72],
    aoScale: 1.40,
    uvScale: 0.68,
    sdf: evalBodyAndNeckSdf,
    colorAt: paintBrachiosaurusSkin,
  });

  // 2. High-Resolution Iconic Crest-Domed Brachiosaurus Skull & Muzzle (h = 0.024)
  const headGeo = buildSurfaceNetsMesh({
    minX: -0.30, maxX: 0.30,
    minY: 5.14, maxY: 5.96,
    minZ: 2.18, maxZ: 3.22,
    h: 0.024,
    smoothWeight: 0.28,
    clampGroundY: false,
    aoSteps: [0.03, 0.075, 0.16, 0.28],
    aoScale: 1.56,
    uvScale: 1.35,
    sdf: evalHeadSdf,
    colorAt: paintBrachiosaurusSkin,
  });

  const { lids, ivory, eyes } = buildNailsAndEyes();

  return {
    skinParts: [bodyAndNeckGeo, headGeo],
    accentParts: lids,
    ivoryParts: ivory,
    eyeParts: eyes,
  };
}
