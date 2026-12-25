import * as THREE from 'three';

export interface GorillaParts {
  /** Seamless triple-resolution SDF seated torso, splayed legs, bare feet/toes, arms, resting cupped palm & high-res silverback head. */
  skinParts: THREE.BufferGeometry[];
  /** Dark matte accents: deep orbital recess shadow / upper eyelid hoods. */
  accentParts: THREE.BufferGeometry[];
  /** Glossy dark obsidian eyes set deep beneath the scowling brow ridge. */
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

function applyTriplanarBoxUv(geo: THREE.BufferGeometry, scale: number = 1.45): void {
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
// Authentic Jahangir Park Sitting Gorilla Palette (from unnamed__3__9a033a21.jpg)
// Rich matte charcoal-black weathered concrete fur with crisp cool slate-silver
// highlights on smooth pectoral plates, upper shoulder crest, belly top, and
// lighter weathered grey nose/muzzle/cheeks + soft dusty lawn tint near feet.
// =============================================================================

const FUR_DEEP_CHARCOAL: readonly [number, number, number] = [0.065, 0.072, 0.078];
const FUR_MID_CHARCOAL: readonly [number, number, number] = [0.155, 0.170, 0.184];
const SKIN_SILVER_SHEEN: readonly [number, number, number] = [0.46, 0.49, 0.52];
const SKIN_FACE_PALE: readonly [number, number, number] = [0.60, 0.63, 0.66];
const CREASE_BLACK: readonly [number, number, number] = [0.032, 0.036, 0.042];
const FOOT_DUST_GREY: readonly [number, number, number] = [0.22, 0.24, 0.22];

// Joint constants shared by Body SDF, Head SDF, and Hand SDF so zero seams appear
const HEAD_Y_OFFSET = 0.04;
const HEAD_Z_OFFSET = 0.04;

const R_TOES: ReadonlyArray<[number, number, number, number, number, number, number]> = [
  [-0.72, 0.08, 0.90, -0.82, 0.04, 1.13, 0.046], // pinky toe
  [-0.63, 0.09, 0.94, -0.69, 0.042, 1.21, 0.050], // 4th toe
  [-0.54, 0.095, 0.96, -0.56, 0.044, 1.24, 0.053], // middle toe
  [-0.45, 0.092, 0.95, -0.42, 0.044, 1.21, 0.052], // index toe
  [-0.35, 0.082, 0.86, -0.26, 0.048, 1.04, 0.058], // opposable big toe
];

const L_TOES: ReadonlyArray<[number, number, number, number, number, number, number]> = [
  [0.33, 0.08, 0.90, 0.31, 0.04, 1.14, 0.046], // pinky toe
  [0.24, 0.088, 0.94, 0.20, 0.042, 1.21, 0.050], // 4th toe
  [0.15, 0.092, 0.95, 0.10, 0.044, 1.23, 0.052], // middle toe
  [0.06, 0.088, 0.92, 0.01, 0.044, 1.17, 0.050], // index toe
  [0.03, 0.078, 0.82, -0.06, 0.046, 0.98, 0.054], // big toe
];

// =============================================================================
// Body SDF (local meters, facing +Z, seated firmly flat on lawn at y = 0.0)
// Broad squared shoulders, smooth pectoral chest plates, double-creased big
// belly, planted left arm, right arm sweeping in front to wrist (-0.34,0.74,0.60),
// and BOTH bare splayed feet with 5 fleshy sculpted toes integrated seamlessly!
// =============================================================================

function evalBodySdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);

  // Broad, firmly grounded seated pelvis & buttocks base sitting wide on y = 0.0
  let d = sdEllipsoid(px, py, pz, 0.0, 0.28, -0.14, 0.80, 0.36, 0.62);
  const seatBase = sdEllipsoid(px, py, pz, 0.0, 0.08, -0.08, 0.82, 0.24, 0.66);
  d = smin(d, seatBase, 0.14);

  // Iconic massive barrel-round silverback pot-belly resting heavily over lap
  const belly = sdEllipsoid(px, py, pz, 0.0, 0.72, 0.19, 0.62, 0.54, 0.52);
  d = smin(d, belly, 0.16);

  // Thick barrel upper torso (broad & squared at shoulders, strong chest slope!)
  const torso = sdRoundCone(px, py, pz, 0.0, 0.88, -0.08, 0.0, 1.56, -0.04, 0.56, 0.48);
  d = smin(d, torso, 0.18);

  // Powerful hunched silverback upper back dome
  const backHump = sdEllipsoid(px, py, pz, 0.0, 1.54, -0.26, 0.62, 0.40, 0.34);
  d = smin(d, backHump, 0.18);

  // Squared broad deltoid shoulders (defining the monumental silhouette in photo!)
  const deltoid = sdEllipsoid(ax, py, pz, 0.62, 1.56, -0.05, 0.27, 0.25, 0.25);
  d = smin(d, deltoid, 0.15);

  // Broad, flat armored pectoral chest plates (wide slab seated solidly into ribcage!)
  const pec = sdEllipsoid(ax, py, pz, 0.28, 1.40, 0.24, 0.34, 0.20, 0.16);
  d = smin(d, pec, 0.12);

  // Heavy trapezius slopes connecting wide shoulders cleanly straight up into neck
  const traps = sdRoundCone(ax, py, pz, 0.52, 1.66, -0.08, 0.20, 1.90, -0.05, 0.24, 0.19);
  d = smin(d, traps, 0.14);

  // Thick forward-tapered neck core merging cleanly into head/throat (never protrudes past chin!)
  const neckCore = sdRoundCone(px, py, pz, 0.0, 1.58, -0.04, 0.0, 1.94, -0.04, 0.33, 0.23);
  d = smin(d, neckCore, 0.13);

  // ----- GORILLA'S RIGHT ARM (-X side, viewer's LEFT): -----
  // Sweeps OUTSIDE ribcage to elbow (-0.76, 0.94, 0.28), then angles clearly OUTSIDE
  // the belly curve to wrist (-0.54, 0.78, 0.68) so entire forearm & cupped hand sit cleanly exposed!
  const rUpper = sdRoundCone(px, py, pz, -0.66, 1.54, -0.04, -0.76, 0.94, 0.28, 0.205, 0.17);
  const rFore = sdRoundCone(px, py, pz, -0.76, 0.94, 0.28, -0.54, 0.78, 0.68, 0.165, 0.118);
  const rArm = smin(rUpper, rFore, 0.09);
  d = smin(d, rArm, 0.09);

  // ----- GORILLA'S LEFT ARM (+X side, viewer's RIGHT): -----
  // Broad heavy pillar descending tight alongside ribcage & planting behind outer thigh
  const lUpper = sdRoundCone(px, py, pz, 0.64, 1.54, -0.04, 0.76, 0.92, 0.06, 0.215, 0.18);
  const lFore = sdRoundCone(px, py, pz, 0.76, 0.92, 0.06, 0.80, 0.22, 0.22, 0.175, 0.145);
  const lArm = smin(lUpper, lFore, 0.09);
  d = smin(d, lArm, 0.10);

  // ----- GORILLA'S RIGHT LEG (-X side, viewer's LEFT): -----
  // Wide bent knee rising beside belly, solid shin sweeping to grounded bare right foot!
  const rThigh = sdRoundCone(px, py, pz, -0.46, 0.30, -0.06, -0.84, 0.62, 0.36, 0.30, 0.245);
  const rShin = sdRoundCone(px, py, pz, -0.84, 0.62, 0.36, -0.58, 0.16, 0.68, 0.23, 0.18);
  const rFootPad = sdEllipsoid(px, py, pz, -0.52, 0.09, 0.82, 0.26, 0.135, 0.25);
  let rLeg = smin(smin(rThigh, rShin, 0.09), rFootPad, 0.09);

  // Sculpt all 5 sturdy fleshy toes directly into the right foot SDF (zero detached tubes!)
  for (let i = 0; i < R_TOES.length; i++) {
    const [tx0, ty0, tz0, tx1, ty1, tz1, tr] = R_TOES[i];
    const toe = sdRoundCone(px, py, pz, tx0, ty0, tz0, tx1, ty1, tz1, tr, tr * 0.78);
    rLeg = smin(rLeg, toe, 0.025);
  }
  d = smin(d, rLeg, 0.11);

  // ----- GORILLA'S LEFT LEG (+X side, viewer's RIGHT): -----
  // Wide bent left thigh curving forward-inward across front edge of belly to tucked left bare foot!
  const lThigh = sdRoundCone(px, py, pz, 0.46, 0.28, -0.06, 0.76, 0.54, 0.36, 0.30, 0.245);
  const lShin = sdRoundCone(px, py, pz, 0.76, 0.54, 0.36, 0.27, 0.16, 0.70, 0.23, 0.18);
  const lFootPad = sdEllipsoid(px, py, pz, 0.18, 0.09, 0.80, 0.24, 0.13, 0.24);
  let lLeg = smin(smin(lThigh, lShin, 0.09), lFootPad, 0.09);

  // Sculpt all 5 sturdy fleshy toes directly into the left foot SDF
  for (let i = 0; i < L_TOES.length; i++) {
    const [tx0, ty0, tz0, tx1, ty1, tz1, tr] = L_TOES[i];
    const toe = sdRoundCone(px, py, pz, tx0, ty0, tz0, tx1, ty1, tz1, tr, tr * 0.78);
    lLeg = smin(lLeg, toe, 0.025);
  }
  d = smin(d, lLeg, 0.11);

  // Sculptural anatomical creases & subtle directional carved fur texture
  if (withDetail && d < 0.14) {
    // Deep iconic horizontal sub-pectoral chest-to-belly crease (signature photo line!)
    const pecCrease = Math.exp(-(((py - 1.21) / 0.068) ** 2))
      * smoothstep(0.18, 0.36, pz)
      * smoothstep(0.68, 0.12, ax);
    d += pecCrease * 0.046;

    // Secondary crisp waist/skin-roll crease framing top of massive belly dome (seen clearly in photo!)
    const bellyTopRoll = Math.exp(-(((py - 1.11) / 0.052) ** 2))
      * smoothstep(0.24, 0.44, pz)
      * smoothstep(0.64, 0.14, ax);
    d += bellyTopRoll * 0.026;

    // Subtle vertical sternum hollow separating left & right pectoral plates
    const sternum = Math.exp(-((ax / 0.085) ** 2))
      * smoothstep(1.22, 1.36, py) * smoothstep(1.66, 1.50, py)
      * smoothstep(0.20, 0.36, pz);
    d += sternum * 0.028;

    // Natural horizontal crease across lower belly where abdomen rests above knees/pelvis
    const bellyLowFold = Math.exp(-(((py - 0.56) / 0.075) ** 2))
      * smoothstep(0.32, 0.56, pz)
      * smoothstep(0.60, 0.18, ax);
    d += bellyLowFold * 0.022;

    // Crisp horizontal clavicle/throat collar hollow below chin
    const collarHollow = Math.exp(-(((py - 1.66) / 0.06) ** 2))
      * smoothstep(0.18, 0.36, pz)
      * smoothstep(0.42, 0.14, ax);
    d += collarHollow * 0.022;

    // Coarse vertical carved fur relief across arms, shoulders, belly, back & thighs
    // (Keep smooth pectoral chest plates sleek like weathered skin in photo!)
    const chestSmooth = smoothstep(0.16, 0.32, pz) * smoothstep(1.20, 1.32, py)
      * smoothstep(1.66, 1.52, py) * smoothstep(0.56, 0.36, ax);
    const furMask = 1.0 - chestSmooth * 0.88;
    const fineFur = valueNoise3(px * 14.0, py * 4.2, pz * 14.0);
    const macroFur = valueNoise3(px * 5.2 + 2.1, py * 3.4, pz * 5.2 - 1.3);
    // Keep front belly dome cleaner without harsh vertical lumps
    const bellyMask = smoothstep(0.40, 0.60, pz) * smoothstep(0.45, 0.65, py) * smoothstep(1.12, 0.92, py);
    const furAmp = furMask * (1.0 - bellyMask * 0.45);
    d += ((fineFur - 0.5) * 0.011 + (macroFur - 0.5) * 0.012) * furAmp;
  }

  // Broad, rock-solid flat base seated flush into lawn at y = 0.0
  d = Math.max(d, -py);
  return d;
}

// =============================================================================
// High-Resolution Silverback Gorilla Head & Throat SDF (h = 0.018)
// Authentic broad domed cranium (compact sagittal crest — NOT pointy!),
// fierce scowling horizontal overhanging brow ridge, deep recessed eye sockets,
// broad heart-shaped nose pad + flared nostrils, stern downturned closed mouth,
// heavy jowls blending seamlessly onto upper chest, and visible primate ears!
// =============================================================================

function evalHeadSdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);
  const ly = py - HEAD_Y_OFFSET;
  const lz = pz - HEAD_Z_OFFSET;

  // Heavy muscular neck & throat base tapering cleanly INTO upper chest (zero flat chin shelf!)
  let d = sdRoundCone(px, ly, lz, 0.0, 1.72, -0.05, 0.0, 2.02, -0.02, 0.25, 0.285);
  // Subtle rounded jaw-to-throat slope seated snugly on sternum/collar
  const throatCollar = sdEllipsoid(px, ly, lz, 0.0, 1.83, 0.03, 0.23, 0.13, 0.19);
  d = smin(d, throatCollar, 0.11);

  // Broad rounded silverback cranium (compact domed silhouette matching photo!)
  const skull = sdEllipsoid(px, ly, lz, 0.0, 2.18, -0.02, 0.28, 0.275, 0.28);
  d = smin(d, skull, 0.10);
  // Subtle compact male silverback sagittal crown (gentle rounded arch, NOT a monk hood!)
  const crown = sdEllipsoid(px, ly, lz, 0.0, 2.34, -0.06, 0.18, 0.14, 0.21);
  d = smin(d, crown, 0.09);

  // Heavy horizontal SCOWLING supraorbital brow ridge (overhangs deeply above small eyes!)
  const brow = sdRoundCone(ax, ly, lz, 0.0, 2.175, 0.255, 0.205, 2.195, 0.165, 0.064, 0.056);
  d = smin(d, brow, 0.045);
  // Center glabella dip creating stern brooding gorilla frown
  const browArch = sdEllipsoid(ax, ly, lz, 0.085, 2.21, 0.24, 0.10, 0.05, 0.075);
  d = smin(d, browArch, 0.05);

  // Strong broad gorilla cheekbones / zygomatic arches framing face
  const cheek = sdEllipsoid(ax, ly, lz, 0.195, 2.03, 0.11, 0.135, 0.145, 0.165);
  d = smin(d, cheek, 0.075);

  // Broad protruding heavy muzzle & rounded upper-lip pad
  const muzzle = sdEllipsoid(px, ly, lz, 0.0, 1.98, 0.23, 0.205, 0.135, 0.18);
  d = smin(d, muzzle, 0.07);
  const upperLip = sdEllipsoid(px, ly, lz, 0.0, 1.965, 0.305, 0.145, 0.062, 0.105);
  d = smin(d, upperLip, 0.04);

  // Wide flared gorilla nose pad (distinct heart/diamond shape above upper lip!)
  const noseWing = sdEllipsoid(ax, ly, lz, 0.055, 2.055, 0.31, 0.068, 0.055, 0.068);
  d = smin(d, noseWing, 0.036);
  const noseBridge = sdRoundCone(px, ly, lz, 0.0, 2.16, 0.275, 0.0, 2.07, 0.34, 0.042, 0.058);
  d = smin(d, noseBridge, 0.032);

  // Firm heavy lower lip, broad flat chin & thick under-jaw fold
  const lowerLip = sdEllipsoid(px, ly, lz, 0.0, 1.885, 0.255, 0.145, 0.068, 0.12);
  d = smin(d, lowerLip, 0.045);
  const chin = sdEllipsoid(px, ly, lz, 0.0, 1.855, 0.18, 0.185, 0.10, 0.17);
  d = smin(d, chin, 0.075);
  const jowl = sdEllipsoid(ax, ly, lz, 0.15, 1.88, 0.08, 0.14, 0.115, 0.16);
  d = smin(d, jowl, 0.085);

  // Visible compact rounded primate ears tucked neatly on sides of skull (clear of shoulders!)
  const ear = sdEllipsoid(ax, ly, lz, 0.285, 2.14, -0.02, 0.048, 0.078, 0.052);
  d = smin(d, ear, 0.026);

  if (withDetail) {
    // Deep recessed shadowed orbital sockets tucked tightly BELOW heavy brow ridge
    const eyeSocket = sdEllipsoid(ax, ly, lz, 0.095, 2.125, 0.258, 0.052, 0.034, 0.066);
    d = smax(d, -eyeSocket, 0.022);

    // Wide flared twin oval gorilla nostrils separated by flat septum
    const nostril = sdEllipsoid(ax, ly, lz, 0.044, 2.042, 0.365, 0.026, 0.022, 0.048);
    d = smax(d, -nostril, 0.012);

    // Clean vertical philtrum dip above stern closed mouth
    const philtrum = Math.exp(-((ax / 0.024) ** 2))
      * smoothstep(1.94, 1.98, ly) * smoothstep(2.04, 2.00, ly)
      * smoothstep(0.32, 0.39, lz);
    d += philtrum * 0.012;

    // Clean, smooth stern downturned CLOSED mouth crease across protruding muzzle (zero voxel spikes!)
    const mouthCurveY = 1.930 - ax * ax * 1.10;
    const mouthSlit = sdRoundCone(ax, ly, lz, 0.0, mouthCurveY, 0.415, 0.140, mouthCurveY - 0.014, 0.315, 0.019, 0.016);
    d = smax(d, -mouthSlit, 0.014);

    // Under-lip mental crease defining strong heavy lower chin
    const chinCrease = Math.exp(-(((ly - 1.878) / 0.022) ** 2))
      * smoothstep(0.22, 0.31, lz) * smoothstep(0.16, 0.05, ax);
    d += chinCrease * 0.012;

    // Pronounced nasolabial cheek folds flanking heavy muzzle
    const nlFold = Math.exp(-(((ax - 0.135) / 0.026) ** 2))
      * smoothstep(1.92, 2.04, ly) * smoothstep(2.14, 2.04, ly)
      * smoothstep(0.20, 0.30, lz);
    d += nlFold * 0.014;

    // Subtle stern vertical brow frown furrows between eyes
    const frown = Math.exp(-(((ax - 0.022) / 0.014) ** 2))
      * smoothstep(2.14, 2.18, ly) * smoothstep(2.26, 2.22, ly)
      * smoothstep(0.25, 0.32, lz);
    d += frown * 0.008;

    // Inner ear bowl hollow
    const earHollow = sdEllipsoid(ax, ly, lz, 0.312, 2.14, -0.006, 0.024, 0.046, 0.028);
    d = smax(d, -earHollow, 0.014);

    // Fine carved fur texture across skull/crown/cheeks/throat while keeping nose & lips smoother
    const faceSmooth = smoothstep(0.23, 0.32, lz) * smoothstep(1.88, 1.98, ly) * smoothstep(2.20, 2.12, ly);
    const fur = valueNoise3(px * 18.0 + 1.4, ly * 14.0, lz * 18.0 - 0.8);
    d += (fur - 0.5) * 0.0075 * (1.0 - faceSmooth * 0.82);
  }

  return d;
}

// =============================================================================
// High-Resolution Resting Open Cupped Right Hand SDF (h = 0.016)
// Flows directly off right forearm wrist (-0.36, 0.75, 0.60) resting flat &
// slightly cupped palm-up across right thigh / belly front (signature photo pose!)
// =============================================================================

function evalRightHandSdf(px: number, py: number, pz: number, withDetail: boolean): number {
  // Smoothly tapered wrist nested completely INSIDE exposed forearm tip (-0.54, 0.78, 0.68)
  let d = sdRoundCone(px, py, pz, -0.60, 0.81, 0.56, -0.49, 0.77, 0.73, 0.095, 0.112);

  // Broad flat slightly cupped primate palm resting palm-up clearly in front of right belly/lap
  const palm = sdEllipsoid(px, py, pz, -0.41, 0.755, 0.82, 0.135, 0.052, 0.135);
  d = smin(d, palm, 0.055);

  // 4 sturdy gently curled upward-cupped fingers emerging seamlessly from palm front edge
  const fingers: ReadonlyArray<[number, number, number, number, number, number, number]> = [
    [-0.51, 0.75, 0.90, -0.47, 0.79, 1.07, 0.036], // pinky
    [-0.44, 0.745, 0.92, -0.38, 0.795, 1.11, 0.039], // ring
    [-0.36, 0.742, 0.92, -0.29, 0.79, 1.10, 0.039], // middle
    [-0.29, 0.745, 0.88, -0.22, 0.785, 1.04, 0.036], // index
  ];
  for (let i = 0; i < fingers.length; i++) {
    const [ax, ay, az, bx, by, bz, r] = fingers[i];
    const seg1 = sdRoundCone(px, py, pz, ax, ay, az, (ax + bx) * 0.5, (ay + by) * 0.5 - 0.008, (az + bz) * 0.5, r, r * 0.92);
    const seg2 = sdRoundCone(px, py, pz, (ax + bx) * 0.5, (ay + by) * 0.5 - 0.008, (az + bz) * 0.5, bx, by, bz, r * 0.92, r * 0.76);
    d = smin(d, smin(seg1, seg2, 0.016), 0.025);
  }

  // Thick resting thumb angled naturally outward on inner side of cupped palm
  const thumb = sdRoundCone(px, py, pz, -0.33, 0.765, 0.77, -0.20, 0.815, 0.87, 0.044, 0.034);
  d = smin(d, thumb, 0.028);

  if (withDetail) {
    // Subtle cupped palm bowl concavity on top face
    const cup = sdEllipsoid(px, py, pz, -0.39, 0.83, 0.84, 0.09, 0.055, 0.095);
    d = smax(d, -cup, 0.022);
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
// Authentic Charcoal & Weathered Silver-Slate Coat Painter
// =============================================================================

function paintGorillaCoat(
  px: number,
  py: number,
  pz: number,
  _nx: number,
  ny: number,
  _nz: number,
  ao: number,
): [number, number, number] {
  const ax = Math.abs(px);
  const ly = py - HEAD_Y_OFFSET;
  const lz = pz - HEAD_Z_OFFSET;
  const up = clamp01(ny * 0.58 + 0.42);
  let col = lerpRgb(FUR_DEEP_CHARCOAL, FUR_MID_CHARCOAL, smoothstep(0.22, 0.88, up));

  // Signature smooth matte silver-slate sheen across pectoral chest plates (matches photo!)
  const chestMask = smoothstep(0.16, 0.34, pz) * smoothstep(1.22, 1.36, py)
    * smoothstep(1.66, 1.48, py) * smoothstep(0.58, 0.20, ax);
  col = lerpRgb(col, SKIN_SILVER_SHEEN, chestMask * (0.62 + 0.26 * up));

  // Subtle sunlit silver-slate belly top & upper knee highlights (matching concrete wear in photo)
  const bellyTop = smoothstep(0.32, 0.58, pz) * smoothstep(0.65, 1.08, py)
    * smoothstep(1.24, 1.05, py) * smoothstep(0.62, 0.18, ax);
  col = lerpRgb(col, [0.30, 0.32, 0.35], bellyTop * (0.40 + 0.26 * up));

  // Classic silverback saddle across upper back & shoulders
  const saddleMask = smoothstep(1.18, 1.66, py) * smoothstep(0.12, -0.26, pz) * up;
  col = lerpRgb(col, [0.40, 0.43, 0.46], saddleMask * 0.56);

  // Subtle weathered pale slate tops of toes / front of feet & resting palm
  const footTop = smoothstep(0.72, 1.05, pz) * (1.0 - smoothstep(0.06, 0.22, py)) * up;
  col = lerpRgb(col, [0.36, 0.38, 0.40], footTop * 0.52);
  const handTop = smoothstep(0.58, 0.80, pz) * smoothstep(0.68, 0.78, py)
    * smoothstep(0.86, 0.74, py) * smoothstep(0.04, -0.18, px) * up;
  col = lerpRgb(col, [0.36, 0.39, 0.41], handTop * 0.48);

  // SIGNATURE high-contrast weathered pale grey nose-bridge, muzzle & cheek mask (photo match!)
  const muzzleMask = Math.hypot(px * 0.92, (ly - 2.02) * 1.35, (lz - 0.30) * 1.15);
  if (muzzleMask < 0.22) {
    col = lerpRgb(col, SKIN_FACE_PALE, (1.0 - smoothstep(0.05, 0.22, muzzleMask)) * 0.84);
  }
  const browMask = Math.hypot(px * 0.65, (ly - 2.19) * 2.2, (lz - 0.24) * 1.5);
  if (browMask < 0.16) {
    col = lerpRgb(col, SKIN_SILVER_SHEEN, (1.0 - smoothstep(0.04, 0.16, browMask)) * 0.42);
  }

  // Organic weathered stone/fur mottling across torso, thighs & arms
  const mottle = valueNoise3(px * 4.2 + 4.1, py * 3.8, pz * 4.2 - 2.2);
  col = lerpRgb(col, FUR_DEEP_CHARCOAL, smoothstep(0.52, 0.84, mottle) * 0.38);
  col = lerpRgb(col, [0.24, 0.26, 0.28], smoothstep(0.14, 0.42, 1.0 - mottle) * 0.26);

  // Subtle dusty lawn tint right at turf contact
  const baseDust = (1.0 - smoothstep(0.03, 0.24, py)) * 0.34;
  col = lerpRgb(col, FOOT_DUST_GREY, baseDust);

  // Deep AO shadowing in sub-pectoral crease, mouth, eye sockets, armpits, groin & between toes
  const aoPow = Math.pow(clamp01(ao), 1.58);
  col = lerpRgb(CREASE_BLACK, col, 0.14 + 0.86 * aoPow);

  // Deep dark frame inside eye sockets, nostrils & mouth slit so stern expression reads crisply!
  const eyeD = Math.hypot(ax - 0.095, ly - 2.125, lz - 0.258);
  if (eyeD < 0.072) {
    col = lerpRgb(CREASE_BLACK, col, smoothstep(0.024, 0.072, eyeD));
  }
  const nosD = Math.hypot(ax - 0.044, ly - 2.042, lz - 0.365);
  if (nosD < 0.044) {
    col = lerpRgb(CREASE_BLACK, col, smoothstep(0.015, 0.044, nosD));
  }
  const mouthCurveY = 1.928 - ax * ax * 1.15;
  const mouthDist = Math.abs(ly - mouthCurveY) + Math.max(0, 0.28 - lz) * 1.8 + Math.max(0, ax - 0.14) * 1.5;
  if (mouthDist < 0.028) {
    col = lerpRgb(CREASE_BLACK, col, smoothstep(0.008, 0.028, mouthDist));
  }

  return col;
}

// =============================================================================
// Deep-Set Hooded Gorilla Eyes (Small, stern, recessed under heavy brow ridge!)
// =============================================================================

function buildEyeAndLidParts(): { lids: THREE.BufferGeometry[]; eyes: THREE.BufferGeometry[] } {
  const lids: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];
  const eyeY = 2.122 + HEAD_Y_OFFSET;
  const eyeZ = 0.264 + HEAD_Z_OFFSET;
  for (const side of [-1, 1] as const) {
    // Heavy upper overhanging dark eyelid cap (NO cartoon torus goggles!)
    const lid = new THREE.SphereGeometry(0.027, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    lid.rotateX(0.32);
    lid.rotateZ(-side * 0.14);
    lid.translate(side * 0.095, eyeY + 0.004, eyeZ - 0.002);
    paintGeometrySrgb(lid, CREASE_BLACK[0], CREASE_BLACK[1], CREASE_BLACK[2]);
    ensureUv1(lid);
    lids.push(lid);

    // Small deep-set dark obsidian eye tucked under brow shadow
    const eye = new THREE.SphereGeometry(0.021, 12, 10);
    eye.translate(side * 0.095, eyeY - 0.002, eyeZ);
    ensureUv1(eye);
    eyes.push(eye);
  }
  return { lids, eyes };
}

// =============================================================================
// Public Builder Entrypoint
// =============================================================================

export function buildGorillaSculptParts(): GorillaParts {
  // 1. Body SDF Surface Nets (h = 0.042) — generous bounds so ZERO knee/shoulder clipping!
  const bodyGeo = buildSurfaceNetsMesh({
    minX: -1.30, maxX: 1.30,
    minY: -0.06, maxY: 2.30,
    minZ: -0.96, maxZ: 1.46,
    h: 0.042,
    smoothWeight: 0.34,
    clampGroundY: true,
    aoSteps: [0.045, 0.11, 0.24, 0.42],
    aoScale: 1.54,
    uvScale: 1.38,
    sdf: evalBodySdf,
    colorAt: paintGorillaCoat,
  });

  // 2. High-Resolution Silverback Head & Throat SDF (h = 0.018) — compact rounded crown,
  //    scowling overhanging brow, heart nose + flared nostrils, unbroken stern mouth & ears!
  const headGeo = buildSurfaceNetsMesh({
    minX: -0.40, maxX: 0.40,
    minY: 1.62 + HEAD_Y_OFFSET, maxY: 2.56 + HEAD_Y_OFFSET,
    minZ: -0.36 + HEAD_Z_OFFSET, maxZ: 0.54 + HEAD_Z_OFFSET,
    h: 0.018,
    smoothWeight: 0.24,
    clampGroundY: false,
    aoSteps: [0.025, 0.065, 0.15, 0.28],
    aoScale: 1.68,
    uvScale: 1.95,
    sdf: evalHeadSdf,
    colorAt: paintGorillaCoat,
  });

  // 3. Dedicated High-Res Resting Open Cupped Right Hand SDF (h = 0.016)
  const handGeo = buildSurfaceNetsMesh({
    minX: -0.78, maxX: -0.08,
    minY: 0.62, maxY: 1.02,
    minZ: 0.38, maxZ: 1.24,
    h: 0.016,
    smoothWeight: 0.28,
    clampGroundY: false,
    aoSteps: [0.02, 0.055, 0.12],
    aoScale: 1.48,
    uvScale: 2.1,
    sdf: evalRightHandSdf,
    colorAt: paintGorillaCoat,
  });

  const { lids, eyes } = buildEyeAndLidParts();

  return {
    skinParts: [bodyGeo, headGeo, handGeo],
    accentParts: lids,
    eyeParts: eyes,
  };
}
