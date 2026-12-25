import * as THREE from 'three';

export interface TRexParts {
  /** Seamless dual-resolution SDF striding body, tail, muscular legs, 3-toed feet, arms & roaring skull/jaw. */
  skinParts: THREE.BufferGeometry[];
  /** Dark matte accents: recessed tongue/palate shading or eyelid hoods. */
  accentParts: THREE.BufferGeometry[];
  /** Aged ivory curved maxillary/dentary teeth, foot claws & tiny arm claws. */
  ivoryParts: THREE.BufferGeometry[];
  /** Glossy amber-obsidian predator eyes set deep under overhanging lacrimal brow crests. */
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

function applyTriplanarBoxUv(geo: THREE.BufferGeometry, scale: number = 0.85): void {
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
// Authentic Jahangir Park T-Rex Palette (from unnamed__2__fa64098b.jpg)
// Weathered slate-olive dorsal/legs, warm khaki-taupe flanks/ribcage,
// soft creamy sand-ochre belly & throat, dark umber creases, terracotta mouth!
// =============================================================================

const DORSAL_SLATE_OLIVE: readonly [number, number, number] = [0.33, 0.34, 0.27];
const DORSAL_DARK_MOTTLE: readonly [number, number, number] = [0.22, 0.23, 0.18];
const FLANK_TAUPE_OLIVE: readonly [number, number, number] = [0.50, 0.47, 0.36];
const BELLY_CREAM_OCHRE: readonly [number, number, number] = [0.76, 0.71, 0.50];
const CREASE_UMBER: readonly [number, number, number] = [0.15, 0.145, 0.115];
const MOUTH_PALATE_RED: readonly [number, number, number] = [0.42, 0.18, 0.15];
const TONGUE_ROSE: readonly [number, number, number] = [0.60, 0.27, 0.23];
const FOOT_DUST_TAN: readonly [number, number, number] = [0.44, 0.40, 0.30];

// Spine/tail/neck polyline (x, y, z, radius) — silky-smooth tapered horizontal lunging predator!
const SPINE_CHAIN: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.14, 1.56, -3.45, 0.044],
  [-0.12, 1.59, -3.10, 0.082],
  [-0.10, 1.62, -2.72, 0.125],
  [-0.08, 1.65, -2.35, 0.175],
  [-0.06, 1.68, -1.96, 0.230],
  [-0.03, 1.72, -1.52, 0.295],
  [-0.01, 1.76, -1.06, 0.375],
  [0.0, 1.80, -0.60, 0.445],
  [0.0, 1.84, -0.10, 0.475],
  [0.0, 1.88, 0.46, 0.505],
  [0.0, 1.98, 0.96, 0.415],
  [0.0, 2.24, 1.36, 0.315],
  [0.0, 2.48, 1.68, 0.278],
  [0.0, 2.57, 2.00, 0.245],
];

// Toe specs for left (+X, planted forward) and right (-X, striding strongly back) feet
interface ToeSpec {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  ra: number; rb: number;
  clawLen: number;
}

const FOOT_TOES: ReadonlyArray<ToeSpec> = [
  // LEFT FOOT (+X, planted forward at x=0.40, z=0.44)
  { ax: 0.28, ay: 0.09, az: 0.52, bx: 0.19, by: 0.055, bz: 0.78, ra: 0.072, rb: 0.052, clawLen: 0.12 },
  { ax: 0.40, ay: 0.10, az: 0.56, bx: 0.40, by: 0.060, bz: 0.88, ra: 0.080, rb: 0.058, clawLen: 0.14 },
  { ax: 0.52, ay: 0.09, az: 0.52, bx: 0.61, by: 0.055, bz: 0.78, ra: 0.072, rb: 0.052, clawLen: 0.12 },
  // RIGHT FOOT (-X, striding powerfully back at x=-0.40, z=-0.38)
  { ax: -0.52, ay: 0.09, az: -0.30, bx: -0.61, by: 0.055, bz: -0.04, ra: 0.072, rb: 0.052, clawLen: 0.12 },
  { ax: -0.40, ay: 0.10, az: -0.26, bx: -0.40, by: 0.060, bz: 0.06, ra: 0.080, rb: 0.058, clawLen: 0.14 },
  { ax: -0.28, ay: 0.09, az: -0.30, bx: -0.19, by: 0.055, bz: -0.04, ra: 0.072, rb: 0.052, clawLen: 0.12 },
];

// =============================================================================
// Body SDF (facing +Z, grounded solidly flat at y = 0.0, length ~6.2 m)
// =============================================================================

function evalBodySdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);

  // Horizontal muscular spine, thick counterbalance tail, barrel torso & lunging S-neck
  let d = sdChain(px, py, pz, SPINE_CHAIN, 0.18);

  // Deep chest ribcage keel & belly mass (characteristic deep-bellied T-Rex barrel!)
  const ribBarrel = sdEllipsoid(px, py, pz, 0.0, 1.72, 0.46, 0.52, 0.56, 0.66);
  d = smin(d, ribBarrel, 0.16);
  const pelvis = sdEllipsoid(px, py, pz, 0.0, 1.80, -0.34, 0.49, 0.48, 0.52);
  d = smin(d, pelvis, 0.16);

  // Heavy sagging gular throat pouch / neck dewlap (signature detail in photo!)
  const dewlap = sdRoundCone(px, py, pz, 0.0, 1.94, 1.06, 0.0, 2.38, 1.62, 0.24, 0.19);
  d = smin(d, dewlap, 0.12);

  // Broad muscular caudofemoralis tail-to-thigh power bridge
  const tailBridge = sdRoundCone(ax, py, pz, 0.22, 1.72, -1.35, 0.36, 1.68, -0.36, 0.24, 0.34);
  d = smin(d, tailBridge, 0.16);

  // ----- LEFT HIND LEG (+X side, planted powerfully FORWARD!) -----
  const lThigh = sdEllipsoid(px, py, pz, 0.38, 1.48, 0.06, 0.265, 0.44, 0.37);
  const lFemur = sdRoundCone(px, py, pz, 0.34, 1.68, -0.16, 0.42, 1.12, 0.34, 0.28, 0.21);
  const lCalf = sdRoundCone(px, py, pz, 0.42, 1.12, 0.34, 0.40, 0.66, 0.04, 0.20, 0.155);
  const lMeta = sdRoundCone(px, py, pz, 0.40, 0.66, 0.04, 0.40, 0.14, 0.40, 0.145, 0.14);
  const lFootPad = sdEllipsoid(px, py, pz, 0.40, 0.08, 0.44, 0.22, 0.115, 0.20);
  let lLeg = smin(smin(lThigh, lFemur, 0.10), smin(lCalf, lMeta, 0.09), 0.09);
  lLeg = smin(lLeg, lFootPad, 0.08);
  // Subtle rear hallux spur
  lLeg = smin(lLeg, sdRoundCone(px, py, pz, 0.33, 0.18, 0.26, 0.27, 0.10, 0.12, 0.042, 0.028), 0.025);

  // ----- RIGHT HIND LEG (-X side, striding powerfully BACK!) -----
  const rThigh = sdEllipsoid(px, py, pz, -0.38, 1.48, -0.36, 0.265, 0.44, 0.37);
  const rFemur = sdRoundCone(px, py, pz, -0.34, 1.68, -0.44, -0.42, 1.10, -0.26, 0.28, 0.21);
  const rCalf = sdRoundCone(px, py, pz, -0.42, 1.10, -0.26, -0.40, 0.64, -0.74, 0.20, 0.155);
  const rMeta = sdRoundCone(px, py, pz, -0.40, 0.64, -0.74, -0.40, 0.14, -0.40, 0.145, 0.14);
  const rFootPad = sdEllipsoid(px, py, pz, -0.40, 0.08, -0.36, 0.22, 0.115, 0.20);
  let rLeg = smin(smin(rThigh, rFemur, 0.10), smin(rCalf, rMeta, 0.09), 0.09);
  rLeg = smin(rLeg, rFootPad, 0.08);
  rLeg = smin(rLeg, sdRoundCone(px, py, pz, -0.33, 0.18, -0.54, -0.27, 0.10, -0.68, 0.042, 0.028), 0.025);

  // Sculpt all 6 heavy fleshy theropod toes directly inside Body SDF (zero floating tubes!)
  for (let i = 0; i < FOOT_TOES.length; i++) {
    const t = FOOT_TOES[i];
    const toe = sdRoundCone(px, py, pz, t.ax, t.ay, t.az, t.bx, t.by, t.bz, t.ra, t.rb);
    if (t.ax > 0) lLeg = smin(lLeg, toe, 0.028);
    else rLeg = smin(rLeg, toe, 0.028);
  }
  d = smin(d, lLeg, 0.13);
  d = smin(d, rLeg, 0.13);

  // ----- ICONIC TINY 2-FINGERED T-REX ARMS (thickened cleanly so claws attach solidly!) -----
  const shoulder = sdEllipsoid(ax, py, pz, 0.34, 1.54, 0.88, 0.135, 0.145, 0.135);
  const uArm = sdRoundCone(ax, py, pz, 0.36, 1.52, 0.88, 0.42, 1.28, 0.72, 0.086, 0.072);
  const fArm = sdRoundCone(ax, py, pz, 0.42, 1.28, 0.72, 0.38, 1.18, 1.08, 0.070, 0.056);
  const hand = sdEllipsoid(ax, py, pz, 0.37, 1.16, 1.13, 0.064, 0.054, 0.074);
  const f1 = sdRoundCone(ax, py, pz, 0.34, 1.16, 1.14, 0.32, 1.09, 1.21, 0.040, 0.032);
  const f2 = sdRoundCone(ax, py, pz, 0.40, 1.15, 1.13, 0.39, 1.08, 1.19, 0.038, 0.030);
  const arm = smin(smin(smin(shoulder, uArm, 0.06), fArm, 0.05), smin(hand, smin(f1, f2, 0.018), 0.026), 0.045);
  d = smin(d, arm, 0.07);

  // Sculptural anatomical relief (ribcage ribs, neck skin folds, dorsal osteoderm crest, skin creases!)
  if (withDetail && d < 0.15) {
    // Signature vertical curved RIBCAGE ribs along flanks (smooth weathered sculpture, NOT harsh trenches!)
    const ribEnv = smoothstep(0.02, 0.22, pz) * smoothstep(0.86, 0.64, pz)
      * smoothstep(1.38, 1.62, py) * smoothstep(2.14, 1.94, py)
      * smoothstep(0.24, 0.40, ax);
    if (ribEnv > 0) {
      const ribWave = Math.sin((pz + (py - 1.72) * 0.34) * 32.0);
      d += ribEnv * Math.max(0, -ribWave) * 0.021;
    }

    // Gentle transverse vertical skin folds on curved S-neck
    const neckEnv = smoothstep(0.92, 1.12, pz) * smoothstep(1.86, 1.64, pz)
      * smoothstep(1.84, 2.04, py) * smoothstep(2.68, 2.48, py);
    if (neckEnv > 0) {
      const foldWave = Math.sin((pz * 1.1 + py * 0.45) * 26.0);
      d += neckEnv * Math.max(0, -foldWave) * 0.014;
    }

    // Subtle bumpy dorsal ridge crest along spine from mid-tail to skull back
    const dorsalMask = smoothstep(-2.4, -1.6, pz) * smoothstep(1.92, 1.72, pz)
      * smoothstep(0.14, 0.0, ax) * smoothstep(1.62, 1.88, py);
    if (dorsalMask > 0) {
      const bumps = Math.sin(pz * 18.0) * 0.5 + 0.5;
      d -= dorsalMask * (0.010 + bumps * 0.015);
    }

    // Horizontal muscle crease separating upper back/ribcage from pale cream belly
    const flankFold = Math.exp(-(((py - 1.48 - pz * 0.08) / 0.08) ** 2))
      * smoothstep(-0.5, -0.1, pz) * smoothstep(0.95, 0.65, pz) * smoothstep(0.24, 0.42, ax);
    d += flankFold * 0.020;

    // Fine pebbly weathered dinosaur hide micro-relief (fade out near thin tail tip!)
    const tailFade = smoothstep(-3.4, -2.0, pz);
    const hide = valueNoise3(px * 9.5, py * 9.5, pz * 9.5);
    const macroHide = valueNoise3(px * 3.8 + 1.9, py * 3.8, pz * 3.8 - 1.2);
    d += ((hide - 0.5) * 0.009 + (macroHide - 0.5) * 0.009) * (0.25 + 0.75 * tailFade);
  }

  // Firm flat grounding flush with enclosure mound at y = 0.0
  d = Math.max(d, -py);
  return d;
}

// =============================================================================
// High-Resolution Roaring T-Rex Skull, Open Mandible & Jaw Web SDF (h = 0.024)
// Boxy iconic cranium, knobby lacrimal brow crests, antorbital hollows,
// recessed nostrils, wide roaring jaw (~36 deg gape), fleshy jaw cheek web,
// sculpted curved tongue inside mouth cavity!
// =============================================================================

function evalHeadSdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);

  // Rear skull base & smooth neck transition tapering seamlessly into body neck!
  let d = sdEllipsoid(px, py, pz, 0.0, 2.55, 1.92, 0.275, 0.275, 0.31);

  // Boxy squared cranial vault + wide posterior temporal arches (authentic T-Rex silhouette!)
  const cranium = sdEllipsoid(px, py, pz, 0.0, 2.66, 2.02, 0.295, 0.26, 0.28);
  d = smin(d, cranium, 0.09);
  const cheekbone = sdEllipsoid(ax, py, pz, 0.22, 2.52, 2.02, 0.14, 0.13, 0.22);
  d = smin(d, cheekbone, 0.07);

  // Heavy boxy upper maxilla & rounded squared T-Rex snout (solid lip shelf anchors ALL teeth!)
  const snoutRear = sdRoundCone(px, py, pz, 0.0, 2.61, 2.08, 0.0, 2.55, 2.52, 0.245, 0.195);
  const snoutTip = sdEllipsoid(px, py, pz, 0.0, 2.495, 2.74, 0.168, 0.175, 0.22);
  let upperJaw = smin(snoutRear, snoutTip, 0.09);
  // Broad flat nasal bridge ridge running down snout top
  const nasalBridge = sdRoundCone(px, py, pz, 0.0, 2.76, 2.14, 0.0, 2.65, 2.70, 0.125, 0.115);
  upperJaw = smin(upperJaw, nasalBridge, 0.07);
  // Thick flared upper lip shelf housing maxillary & front premaxillary teeth
  const upperLip = sdRoundCone(ax, py, pz, 0.14, 2.465, 2.14, 0.105, 2.405, 2.79, 0.090, 0.076);
  upperJaw = smin(upperJaw, upperLip, 0.055);
  d = smin(d, upperJaw, 0.08);

  // Fierce heavy knobby lacrimal brow crests arching low over shadowed eyes!
  const brow = sdRoundCone(ax, py, pz, 0.175, 2.785, 2.02, 0.15, 2.765, 2.26, 0.086, 0.074);
  d = smin(d, brow, 0.045);

  // ----- WIDE-OPEN ROARING LOWER MANDIBLE (~36 deg gape!) -----
  const jawRear = sdRoundCone(px, py, pz, 0.0, 2.34, 1.84, 0.0, 2.14, 2.30, 0.225, 0.16);
  const jawFront = sdRoundCone(px, py, pz, 0.0, 2.14, 2.30, 0.0, 1.98, 2.72, 0.155, 0.105);
  const chin = sdEllipsoid(px, py, pz, 0.0, 1.96, 2.74, 0.105, 0.088, 0.12);
  let lowerJaw = smin(smin(jawRear, jawFront, 0.09), chin, 0.06);
  // Thick fleshy jaw hinge & adductor muscle web (`rictus`) connecting upper & lower jaw corners!
  const cheekWeb = sdRoundCone(ax, py, pz, 0.195, 2.48, 2.06, 0.16, 2.21, 2.22, 0.088, 0.078);
  lowerJaw = smin(lowerJaw, cheekWeb, 0.065);
  d = smin(d, lowerJaw, 0.07);

  // Wide flattened fleshy tongue hugging floor of roaring lower jaw (NO hot-dog cylinder!)
  const tongue = sdEllipsoid(px, py, pz, 0.0, 2.16, 2.34, 0.076, 0.036, 0.23);
  d = smin(d, tongue, 0.032);

  if (withDetail) {
    // Carve WIDE OPEN roaring mouth cavity between upper palate and lower mandible!
    const mouthGap = sdRoundCone(px, py, pz, 0.0, 2.34, 2.22, 0.0, 2.22, 2.86, 0.145, 0.195);
    const mouthCarve = sdEllipsoid(px, py, pz, 0.0, 2.26, 2.66, 0.20, 0.22, 0.42);
    const cavity = Math.min(mouthGap, mouthCarve);
    const carvedMouth = smax(d, -cavity, 0.032);
    d = smin(carvedMouth, tongue, 0.024);

    // Deep recessed orbital eye sockets tucked beneath heavy overhanging lacrimal crests
    const eyeSocket = sdEllipsoid(ax, py, pz, 0.222, 2.665, 2.14, 0.070, 0.052, 0.072);
    d = smax(d, -eyeSocket, 0.028);

    // Gentle anatomical antorbital hollow ahead of eye (smooth shading dip, NOT a sharp cookie hole!)
    const antOrb = Math.exp(-(((ax - 0.20) / 0.065) ** 2))
      * Math.exp(-(((py - 2.60) / 0.068) ** 2))
      * Math.exp(-(((pz - 2.38) / 0.105) ** 2));
    d += antOrb * 0.038;

    // Sculpted recessed lateral nostril openings angled cleanly along snout tip
    const nostril = sdEllipsoid(ax, py, pz, 0.108, 2.60, 2.75, 0.034, 0.026, 0.048);
    d = smax(d, -nostril, 0.022);

    // Subtle ear opening depression at rear temporal corner
    const ear = sdEllipsoid(ax, py, pz, 0.265, 2.52, 1.88, 0.028, 0.038, 0.028);
    d = smax(d, -ear, 0.018);

    // Authentic nasal bone rugosities along upper snout crest
    const rugo = Math.exp(-((ax / 0.11) ** 2))
      * smoothstep(2.12, 2.26, pz) * smoothstep(2.74, 2.56, pz)
      * smoothstep(2.60, 2.72, py);
    if (rugo > 0) {
      d -= rugo * (Math.sin(pz * 30.0) * 0.5 + 0.5) * 0.014;
    }

    // Subtle skin scale texture across skull & mandible
    const n = valueNoise3(px * 15.0 + 2.3, py * 14.0, pz * 15.0 - 1.1);
    d += (n - 0.5) * 0.0085;
  }

  return d;
}

// =============================================================================
// Naive Surface Nets Mesher (with coarse acceleration + ray-marched SDF AO)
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
// Authentic Weathered Countershaded Fiberglass T-Rex Skin Painter
// =============================================================================

function paintTRexSkin(
  px: number,
  py: number,
  pz: number,
  _nx: number,
  ny: number,
  _nz: number,
  ao: number,
): [number, number, number] {
  const ax = Math.abs(px);
  const up = clamp01(ny * 0.56 + 0.44);

  // Strong dorsal-to-belly countershading matching unnamed__2__fa64098b.jpg!
  const flankT = smoothstep(0.68, 0.24, up);
  const bellyT = smoothstep(0.32, 0.04, up) * smoothstep(0.6, 1.4, py);
  let col = lerpRgb(DORSAL_SLATE_OLIVE, FLANK_TAUPE_OLIVE, flankT);
  col = lerpRgb(col, BELLY_CREAM_OCHRE, bellyT);

  // Brighten creamy lower chest / belly / underside of tail & throat explicitly
  const bellyZone = smoothstep(0.45, -0.35, ny) * smoothstep(0.75, 1.15, py);
  col = lerpRgb(col, BELLY_CREAM_OCHRE, bellyZone * 0.72);
  // Warm pale lower jaw & gular throat pouch matching photo
  const throatZone = smoothstep(1.05, 1.55, pz) * smoothstep(2.45, 2.08, py) * smoothstep(0.30, 0.10, ax);
  col = lerpRgb(col, BELLY_CREAM_OCHRE, throatZone * 0.55);

  // Organic weathered dark olive-slate mottling across dorsal back, tail & thighs
  const mottle = valueNoise3(px * 3.4 + 2.8, py * 3.2, pz * 2.6 - 1.4);
  if (up > 0.35 && mottle > 0.46) {
    col = lerpRgb(col, DORSAL_DARK_MOTTLE, (mottle - 0.46) * 1.15 * smoothstep(0.35, 0.78, up));
  }

  // Subtle dusty sandy patina on big feet near turf
  const footDust = (1.0 - smoothstep(0.05, 0.34, py)) * 0.55;
  col = lerpRgb(col, FOOT_DUST_TAN, footDust);

  // Darken ribcage intercostal hollows subtly for bold sculptural depth
  const ribEnv = smoothstep(0.02, 0.22, pz) * smoothstep(0.86, 0.64, pz)
    * smoothstep(1.38, 1.62, py) * smoothstep(2.14, 1.94, py)
    * smoothstep(0.24, 0.40, ax);
  if (ribEnv > 0) {
    const ribWave = Math.sin((pz + (py - 1.72) * 0.34) * 32.0);
    col = lerpRgb(col, CREASE_UMBER, ribEnv * Math.max(0, -ribWave) * 0.36);
  }

  // Uniform rich warm reddish-terracotta mouth interior, upper palate & flattened tongue!
  if (pz > 2.08 && pz < 2.86 && py > 2.00 && py < 2.50 && ax < 0.21) {
    const inMouth = smoothstep(2.08, 2.24, pz) * smoothstep(0.20, 0.08, ax);
    const onTongue = ax < 0.09 && pz > 2.12 && pz < 2.60 && py > 2.08 && py < 2.24;
    if (onTongue) {
      col = lerpRgb(col, TONGUE_ROSE, 0.90);
    } else if (ny < -0.15 || (pz > 2.16 && py < 2.42)) {
      col = lerpRgb(col, MOUTH_PALATE_RED, inMouth * 0.85);
    }
  }

  // Deep shadow inside eye sockets, antorbital hollows & nostrils
  const eyeD = Math.hypot(ax - 0.225, py - 2.67, pz - 2.14);
  if (eyeD < 0.095) col = lerpRgb(CREASE_UMBER, col, smoothstep(0.032, 0.095, eyeD));
  const nosD = Math.hypot(ax - 0.105, py - 2.60, pz - 2.75);
  if (nosD < 0.056) col = lerpRgb(CREASE_UMBER, col, smoothstep(0.018, 0.056, nosD));

  // Ray-marched ambient occlusion darkening every fold, rib, armpit & throat crease
  const aoPow = Math.pow(clamp01(ao), 1.46);
  col = lerpRgb(CREASE_UMBER, col, 0.18 + 0.82 * aoPow);

  return col;
}

// =============================================================================
// Curved Ivory Teeth, Massive Foot Claws, Tiny Arm Claws & Deep Predator Eyes
// =============================================================================

function buildToothOrClaw(
  base: THREE.Vector3,
  dir: THREE.Vector3,
  radius: number,
  length: number,
  curveBack: number,
): THREE.BufferGeometry {
  const nDir = dir.clone().normalize();
  const mid = base.clone().addScaledVector(nDir, length * 0.52);
  const tip = base.clone().addScaledVector(nDir, length);
  tip.z -= curveBack; // subtle authentic recurve toward throat
  const curve = new THREE.CatmullRomCurve3([base, mid, tip]);
  const segs = 5;
  const radSegs = 6;
  const positions: number[] = [];
  const indices: number[] = [];
  const ref = Math.abs(nDir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    const tang = curve.getTangent(t).normalize();
    u.crossVectors(tang, ref).normalize();
    v.crossVectors(u, tang).normalize();
    const r = radius * Math.pow(1.0 - t, 0.85);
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
  applyTriplanarBoxUv(geo, 3.0);
  return geo;
}

function buildTeethClawsAndEyes(): {
  lids: THREE.BufferGeometry[];
  ivory: THREE.BufferGeometry[];
  eyes: THREE.BufferGeometry[];
} {
  const lids: THREE.BufferGeometry[] = [];
  const ivory: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];

  // 1) Upper maxillary & premaxillary railroad-spike ivory teeth (~11/side + 4 front, rooted solidly in gums!)
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 11; i++) {
      const u = i / 10; // 0 = rear cheek, 1 = front snout corner
      const z = lerp(2.22, 2.79, u);
      const x = side * lerp(0.160, 0.098, u * u * 0.85);
      const y = lerp(2.445, 2.405, u);
      const sizeProfile = 0.62 + 0.58 * Math.sin(u * Math.PI * 0.92);
      const len = 0.092 * sizeProfile;
      const rad = 0.019 * sizeProfile;
      ivory.push(buildToothOrClaw(
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(side * 0.06, -1.0, 0.04),
        rad,
        len,
        len * 0.18,
      ));
    }
    // Front premaxillary pair anchored cleanly inside solid rounded snout overhang
    for (const fx of [0.032, 0.068]) {
      ivory.push(buildToothOrClaw(
        new THREE.Vector3(side * fx, 2.435, 2.795),
        new THREE.Vector3(0, -1.0, 0.08),
        0.014,
        0.072,
        0.012,
      ));
    }
  }

  // 2) Lower dentary roaring teeth (~10/side, seated solidly into lower jaw rim)
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 10; i++) {
      const u = i / 9;
      const z = lerp(2.20, 2.73, u);
      const x = side * lerp(0.128, 0.066, u);
      const y = lerp(2.175, 2.005, u);
      const sizeProfile = 0.58 + 0.44 * Math.sin(u * Math.PI);
      const len = 0.078 * sizeProfile;
      const rad = 0.016 * sizeProfile;
      ivory.push(buildToothOrClaw(
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(side * 0.05, 0.88, 0.45),
        rad,
        len,
        len * 0.12,
      ));
    }
  }

  // 3) 6 thick curved theropod foot claws anchored right off sculpted toe tips
  for (const t of FOOT_TOES) {
    const dx = t.bx - t.ax;
    const dz = t.bz - t.az;
    ivory.push(buildToothOrClaw(
      new THREE.Vector3(t.bx, Math.max(0.05, t.by), t.bz),
      new THREE.Vector3(dx, -0.22, dz),
      t.rb * 0.84,
      t.clawLen,
      0.01,
    ));
  }

  // 4) 4 tiny curved arm claws rooted firmly INSIDE thickened hand/finger tips!
  for (const side of [-1, 1] as const) {
    ivory.push(buildToothOrClaw(
      new THREE.Vector3(side * 0.325, 1.115, 1.19),
      new THREE.Vector3(-side * 0.10, -0.78, 0.62),
      0.020,
      0.074,
      0.012,
    ));
    ivory.push(buildToothOrClaw(
      new THREE.Vector3(side * 0.388, 1.105, 1.17),
      new THREE.Vector3(-side * 0.08, -0.78, 0.58),
      0.019,
      0.068,
      0.010,
    ));
  }

  // 5) Fierce deep-set predator eyes tucked flush beneath overhanging lacrimal crests
  for (const side of [-1, 1] as const) {
    const lid = new THREE.SphereGeometry(0.042, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    lid.rotateZ(-side * 0.34);
    lid.rotateX(0.28);
    lid.translate(side * 0.214, 2.675, 2.148);
    paintGeometrySrgb(lid, CREASE_UMBER[0], CREASE_UMBER[1], CREASE_UMBER[2]);
    ensureUv1(lid);
    lids.push(lid);

    const eye = new THREE.SphereGeometry(0.034, 12, 10);
    eye.translate(side * 0.216, 2.666, 2.148);
    ensureUv1(eye);
    eyes.push(eye);
  }

  return { lids, ivory, eyes };
}

// =============================================================================
// Public Builder Entrypoint
// =============================================================================

export function buildTRexSculptParts(): TRexParts {
  // 1. Body SDF Surface Nets (h = 0.056) — striding legs, 3-toed feet, barrel ribcage, tail & tiny arms
  const bodyGeo = buildSurfaceNetsMesh({
    minX: -0.76, maxX: 0.76,
    minY: -0.05, maxY: 2.84,
    minZ: -3.55, maxZ: 2.02,
    h: 0.056,
    smoothWeight: 0.34,
    clampGroundY: true,
    aoSteps: [0.06, 0.14, 0.30, 0.52],
    aoScale: 1.48,
    uvScale: 0.85,
    sdf: evalBodySdf,
    colorAt: paintTRexSkin,
  });

  // 2. High-Resolution Roaring T-Rex Skull & Mandible SDF (h = 0.024)
  const headGeo = buildSurfaceNetsMesh({
    minX: -0.38, maxX: 0.38,
    minY: 1.84, maxY: 3.00,
    minZ: 1.56, maxZ: 3.06,
    h: 0.024,
    smoothWeight: 0.26,
    clampGroundY: false,
    aoSteps: [0.03, 0.08, 0.18, 0.32],
    aoScale: 1.62,
    uvScale: 1.35,
    sdf: evalHeadSdf,
    colorAt: paintTRexSkin,
  });

  const { lids, ivory, eyes } = buildTeethClawsAndEyes();

  return {
    skinParts: [bodyGeo, headGeo],
    accentParts: lids,
    ivoryParts: ivory,
    eyeParts: eyes,
  };
}
