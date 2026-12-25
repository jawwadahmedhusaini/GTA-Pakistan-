import * as THREE from 'three';

export interface TriceratopsParts {
  /** Seamless dual-resolution SDF striding body, barrel torso, tail, 4 pillar legs, toes, neck folds, skull & scalloped frill. */
  skinParts: THREE.BufferGeometry[];
  /** Dark matte recessed eyelid hoods and subtle socket accents. */
  accentParts: THREE.BufferGeometry[];
  /** Aged ivory S-curved brow horns, nasal horn, marginal frill epoccipital bone tips & blunt hoof-nails. */
  ivoryParts: THREE.BufferGeometry[];
  /** Glossy amber-obsidian herbivore eyes set deep beneath heavy brow bosses. */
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
// Authentic Weathered Jahangir Park Triceratops Palette
// Rich warm earth-umber dorsal, dark umber mottling, terracotta-sand ochre
// flanks, pale cream-sand belly & throat, weathered terracotta-rust frill wash,
// dark slate keratin beak, deep umber creases & sandy foot dust.
// =============================================================================

const DORSAL_UMBER: readonly [number, number, number] = [0.40, 0.29, 0.19];
const DORSAL_DARK_MOTTLE: readonly [number, number, number] = [0.25, 0.17, 0.11];
const FLANK_SAND_OCHRE: readonly [number, number, number] = [0.64, 0.49, 0.31];
const BELLY_CREAM: readonly [number, number, number] = [0.85, 0.78, 0.59];
const FRILL_TERRACOTTA: readonly [number, number, number] = [0.58, 0.30, 0.20];
const FRILL_HIGHLIGHT: readonly [number, number, number] = [0.76, 0.62, 0.42];
const BEAK_SLATE: readonly [number, number, number] = [0.26, 0.22, 0.18];
const CREASE_UMBER: readonly [number, number, number] = [0.16, 0.12, 0.085];
const FOOT_DUST_TAN: readonly [number, number, number] = [0.50, 0.42, 0.30];

// Heavy ceratopsian spine & graceful sweeping low counterbalance tail (facing +Z, grounded at y = 0)
const SPINE_CHAIN: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.20, 0.56, -2.56, 0.048],
  [-0.16, 0.65, -2.22, 0.095],
  [-0.11, 0.76, -1.86, 0.160],
  [-0.06, 0.90, -1.46, 0.245],
  [-0.02, 1.08, -1.04, 0.365],
  [0.0, 1.26, -0.58, 0.505],
  [0.0, 1.34, -0.04, 0.580],
  [0.0, 1.34, 0.46, 0.560],
  [0.0, 1.26, 0.86, 0.445],
  [0.0, 1.21, 1.12, 0.355],
];

// Frill geometry frame (shared between SDF sculpting, vertex painter & epoccipital bone tips)
const FRILL_PIVOT_Y = 1.26;
const FRILL_PIVOT_Z = 1.08;
// Frill plane tilts back (~37 deg backward from vertical) so face looks forward-and-upward
const FRILL_TILT = 0.64; // rad backward from +Y vertical
const FRILL_COS = Math.cos(FRILL_TILT);
const FRILL_SIN = Math.sin(FRILL_TILT);
const FRILL_RX = 0.78;
const FRILL_RY = 0.84;
const FRILL_SCALLOPS = 13;

function frillLocal(px: number, py: number, pz: number): { u: number; v: number; w: number } {
  const dy = py - FRILL_PIVOT_Y;
  const dz = pz - FRILL_PIVOT_Z;
  // v = distance upward along frill crest, w = thickness normal (+w faces forward/up toward nose)
  const v = dy * FRILL_COS - dz * FRILL_SIN;
  const w = dy * FRILL_SIN + dz * FRILL_COS;
  return { u: px, v, w };
}

function frillRimRadiusAtAngle(ang: number): number {
  // Broad heart-shaped bony shield with 13 rounded ceratopsian epoccipital scallop crests
  const sinA = Math.sin(ang);
  const cosA = Math.cos(ang);
  const baseR = 0.86 + 0.14 * sinA + 0.08 * Math.abs(cosA);
  const scallop = Math.cos((ang - Math.PI * 0.5) * FRILL_SCALLOPS) * 0.056;
  return baseR + scallop * smoothstep(-0.35, 0.15, sinA);
}

/** Converts normalized polar (ang, rNorm) in the exact same frill coordinate frame used by evalHeadAndFrillSdf. */
function frillPointWorld(ang: number, rNorm: number): THREE.Vector3 {
  const u = Math.cos(ang) * rNorm * FRILL_RX;
  const v = FRILL_RY * 0.18 + Math.sin(ang) * rNorm * (FRILL_RY * 0.82);
  // Match exact concave forward cupping offset used in evalHeadAndFrillSdf!
  const cupW = u * u * 0.34 + Math.max(0, v) * Math.max(0, v) * 0.14;
  const y = FRILL_PIVOT_Y + v * FRILL_COS + cupW * FRILL_SIN;
  const z = FRILL_PIVOT_Z - v * FRILL_SIN + cupW * FRILL_COS;
  return new THREE.Vector3(u, y, z);
}

function frillRimPointWorld(ang: number, rScale: number = 1.0): THREE.Vector3 {
  return frillPointWorld(ang, frillRimRadiusAtAngle(ang) * rScale);
}

// Foot specs for 4 elephantine pillar legs in a grounded subtle defensive counter-stride
interface HoofSpec {
  cx: number;
  cz: number;
  dx: number;
  dz: number;
  rad: number;
  len: number;
}

const FOOT_HOOVES: HoofSpec[] = [];

function addFootToes(
  cx: number,
  cz: number,
  isFront: boolean,
  side: number,
): void {
  const angles = isFront ? [-0.62, -0.22, 0.16, 0.56, 0.92] : [-0.46, -0.15, 0.16, 0.48];
  const baseRad = isFront ? 0.145 : 0.138;
  for (let i = 0; i < angles.length; i++) {
    const ang = angles[i] * side;
    const isHoofed = !isFront || i < 3;
    const reach = isFront ? (isHoofed ? 0.165 : 0.125) : 0.165;
    if (isHoofed) {
      FOOT_HOOVES.push({
        cx: cx + Math.sin(ang) * (baseRad + 0.052),
        cz: cz + Math.cos(ang) * (baseRad + 0.052),
        dx: Math.sin(ang),
        dz: Math.cos(ang),
        rad: isFront ? 0.044 : 0.048,
        len: isFront ? 0.070 : 0.078,
      });
    }
    void reach;
  }
}

// Exact foot anchor positions (slight dynamic counter-stride: R-front forward, L-hind forward)
const L_FRONT_X = 0.46;
const L_FRONT_Z = 0.62;
const R_FRONT_X = -0.46;
const R_FRONT_Z = 0.80;
const L_HIND_X = 0.44;
const L_HIND_Z = -0.58;
const R_HIND_X = -0.44;
const R_HIND_Z = -0.78;

addFootToes(L_FRONT_X, L_FRONT_Z, true, 1);
addFootToes(R_FRONT_X, R_FRONT_Z, true, -1);
addFootToes(L_HIND_X, L_HIND_Z, false, 1);
addFootToes(R_HIND_X, R_HIND_Z, false, -1);

function sdFootCluster(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cz: number,
  isFront: boolean,
  side: number,
): number {
  const pad = sdEllipsoid(px, py, pz, cx, 0.095, cz, isFront ? 0.21 : 0.20, 0.115, isFront ? 0.22 : 0.23);
  let d = pad;
  const angles = isFront ? [-0.62, -0.22, 0.16, 0.56, 0.92] : [-0.46, -0.15, 0.16, 0.48];
  for (let i = 0; i < angles.length; i++) {
    const ang = angles[i] * side;
    const tx = cx + Math.sin(ang) * 0.19;
    const tz = cz + Math.cos(ang) * 0.19;
    const toe = sdRoundCone(px, py, pz, cx + Math.sin(ang) * 0.07, 0.10, cz + Math.cos(ang) * 0.07, tx, 0.055, tz, 0.072, 0.058);
    d = smin(d, toe, 0.032);
  }
  return d;
}

// =============================================================================
// Body SDF (facing +Z, grounded flat at y = 0.0, length ~4.8 m)
// =============================================================================

function evalBodySdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);

  // Spine, muscular low tail, deep rounded barrel ribcage & stout neck bridge
  let d = sdChain(px, py, pz, SPINE_CHAIN, 0.19);

  // Massive ceratopsian barrel belly & deep sternum keel
  const barrel = sdEllipsoid(px, py, pz, 0.0, 1.24, 0.08, 0.68, 0.62, 0.88);
  d = smin(d, barrel, 0.18);
  const chestKeel = sdEllipsoid(px, py, pz, 0.0, 1.10, 0.62, 0.52, 0.48, 0.46);
  d = smin(d, chestKeel, 0.16);
  const pelvis = sdEllipsoid(px, py, pz, 0.0, 1.30, -0.66, 0.58, 0.52, 0.54);
  d = smin(d, pelvis, 0.16);

  // Heavy muscular neck bridging smoothly into rear of frill base (tucked cleanly inside skull base!)
  const neck = sdRoundCone(px, py, pz, 0.0, 1.21, 0.78, 0.0, 1.19, 1.14, 0.43, 0.34);
  d = smin(d, neck, 0.15);

  // Prominent flared scapular shoulders bridging front legs smoothly into upper barrel
  const lScap = sdEllipsoid(px, py, pz, 0.44, 1.22, 0.66, 0.24, 0.36, 0.28);
  const rScap = sdEllipsoid(px, py, pz, -0.44, 1.22, 0.72, 0.24, 0.36, 0.28);
  d = smin(d, smin(lScap, rScap, 0.25), 0.14);

  // Powerful muscular pelvic thighs bridging hind legs seamlessly into rump
  const lHaunch = sdEllipsoid(px, py, pz, 0.40, 1.26, -0.62, 0.26, 0.38, 0.35);
  const rHaunch = sdEllipsoid(px, py, pz, -0.40, 1.26, -0.76, 0.26, 0.38, 0.35);
  d = smin(d, smin(lHaunch, rHaunch, 0.25), 0.14);

  // ----- LEFT FORELEG (+X, sturdy ceratopsian elbow subtly bowed outward!) -----
  const lfUpper = sdRoundCone(px, py, pz, 0.42, 1.22, 0.66, 0.55, 0.70, 0.48, 0.23, 0.185);
  const lfLower = sdRoundCone(px, py, pz, 0.55, 0.70, 0.48, L_FRONT_X, 0.13, L_FRONT_Z, 0.178, 0.158);
  const lfElbow = sdEllipsoid(px, py, pz, 0.56, 0.70, 0.44, 0.165, 0.16, 0.17);
  const lfFoot = sdFootCluster(px, py, pz, L_FRONT_X, L_FRONT_Z, true, 1);
  let lFront = smin(smin(lfUpper, lfLower, 0.08), lfElbow, 0.06);
  lFront = smin(lFront, lfFoot, 0.07);

  // ----- RIGHT FORELEG (-X, braced slightly forward!) -----
  const rfUpper = sdRoundCone(px, py, pz, -0.42, 1.22, 0.74, -0.55, 0.70, 0.60, 0.23, 0.185);
  const rfLower = sdRoundCone(px, py, pz, -0.55, 0.70, 0.60, R_FRONT_X, 0.13, R_FRONT_Z, 0.178, 0.158);
  const rfElbow = sdEllipsoid(px, py, pz, -0.56, 0.70, 0.56, 0.165, 0.16, 0.17);
  const rfFoot = sdFootCluster(px, py, pz, R_FRONT_X, R_FRONT_Z, true, -1);
  let rFront = smin(smin(rfUpper, rfLower, 0.08), rfElbow, 0.06);
  rFront = smin(rFront, rfFoot, 0.07);

  // ----- LEFT HINDLEG (+X, stepping solidly forward) -----
  const lhUpper = sdRoundCone(px, py, pz, 0.40, 1.28, -0.60, 0.49, 0.72, -0.46, 0.265, 0.205);
  const lhLower = sdRoundCone(px, py, pz, 0.49, 0.72, -0.46, L_HIND_X, 0.13, L_HIND_Z, 0.185, 0.162);
  const lhHock = sdEllipsoid(px, py, pz, 0.48, 0.66, -0.58, 0.155, 0.155, 0.165);
  const lhFoot = sdFootCluster(px, py, pz, L_HIND_X, L_HIND_Z, false, 1);
  let lHind = smin(smin(lhUpper, lhLower, 0.08), lhHock, 0.06);
  lHind = smin(lHind, lhFoot, 0.07);

  // ----- RIGHT HINDLEG (-X, pushing back for power stance) -----
  const rhUpper = sdRoundCone(px, py, pz, -0.40, 1.28, -0.74, -0.49, 0.72, -0.84, 0.265, 0.205);
  const rhLower = sdRoundCone(px, py, pz, -0.49, 0.72, -0.84, R_HIND_X, 0.13, R_HIND_Z, 0.185, 0.162);
  const rhHock = sdEllipsoid(px, py, pz, -0.48, 0.66, -0.92, 0.155, 0.155, 0.165);
  const rhFoot = sdFootCluster(px, py, pz, R_HIND_X, R_HIND_Z, false, -1);
  let rHind = smin(smin(rhUpper, rhLower, 0.08), rhHock, 0.06);
  rHind = smin(rHind, rhFoot, 0.07);

  d = smin(d, smin(lFront, rFront, 0.12), 0.13);
  d = smin(d, smin(lHind, rHind, 0.12), 0.13);

  // Subtle heavy ceratopsian skin folds, rib contours & dorsal ridge tubercles
  if (withDetail && d < 0.16) {
    // Broad vertical heavy flank skin folds behind shoulders & along ribcage barrel
    const flankEnv = smoothstep(-0.56, -0.26, pz) * smoothstep(0.76, 0.42, pz)
      * smoothstep(0.86, 1.12, py) * smoothstep(1.66, 1.40, py)
      * smoothstep(0.38, 0.56, ax);
    if (flankEnv > 0) {
      const foldWave = Math.sin((pz + (py - 1.25) * 0.22) * 20.0);
      d += flankEnv * Math.max(0, -foldWave) * 0.022;
    }

    // Thick heavy neck collar creases directly behind frill
    const neckEnv = smoothstep(0.78, 0.94, pz) * smoothstep(1.30, 1.12, pz)
      * smoothstep(0.88, 1.08, py) * smoothstep(1.56, 1.38, py);
    if (neckEnv > 0) {
      const nFold = Math.sin(pz * 28.0);
      d += neckEnv * Math.max(0, -nFold) * 0.015;
    }

    // Leg crease folds across chunky knees/elbows/wrists
    const kneeCrease = smoothstep(0.24, 0.34, py) * smoothstep(0.68, 0.54, py) * smoothstep(0.36, 0.50, ax);
    if (kneeCrease > 0) {
      d += kneeCrease * Math.max(0, -Math.sin(py * 34.0)) * 0.012;
    }

    // Low bumpy dorsal osteoderm midline ridge along spine & tail
    const dorsalMask = smoothstep(-2.1, -1.4, pz) * smoothstep(1.18, 0.92, pz)
      * smoothstep(0.18, 0.0, ax) * smoothstep(1.18, 1.56, py);
    if (dorsalMask > 0) {
      const bumps = Math.sin(pz * 14.0) * 0.5 + 0.5;
      d -= dorsalMask * (0.010 + bumps * 0.016);
    }

    // Fine leathery polygonal skin micro-texture (soften on thin tail tip)
    const tailFade = smoothstep(-2.5, -1.5, pz);
    const hide = valueNoise3(px * 8.5, py * 8.5, pz * 8.5);
    const macroHide = valueNoise3(px * 3.4 + 2.1, py * 3.4, pz * 3.4 - 0.8);
    d += ((hide - 0.5) * 0.010 + (macroHide - 0.5) * 0.010) * (0.25 + 0.75 * tailFade);
  }

  // Grounded flush at y = 0.0
  d = Math.max(d, -py);
  return d;
}

// =============================================================================
// High-Resolution Horned Triceratops Skull, Hooked Beak & Scalloped Concave Frill SDF (h = 0.028)
// =============================================================================

function evalHeadAndFrillSdf(px: number, py: number, pz: number, withDetail: boolean): number {
  const ax = Math.abs(px);

  // ----- 1. MASSIVE 3D CURVED CONCAVE SCALLOPED NECK FRILL -----
  const fl = frillLocal(px, py, pz);
  // Gentle forward cupping curvature across the broad bony shield
  const cupOffset = (fl.u * fl.u * 0.34 + Math.max(0, fl.v) * Math.max(0, fl.v) * 0.14);
  const wCurved = fl.w - cupOffset;
  const ang = Math.atan2((fl.v - FRILL_RY * 0.18) / (FRILL_RY * 0.82), fl.u / FRILL_RX);
  const rLim = frillRimRadiusAtAngle(ang);
  const uNorm = fl.u / FRILL_RX;
  const vNorm = (fl.v - FRILL_RY * 0.18) / (FRILL_RY * 0.82);
  const radial = Math.hypot(uNorm, vNorm);
  // Only keep upper & side fan above neck line (taper gracefully into jaw hinge below)
  const frillHalfThick = lerp(0.118, 0.060, smoothstep(0.15, 0.95, radial));
  const radialDist = (radial - rLim) * 0.74;
  // Cut bottom edge cleanly below skull base so frill sweeps smoothly into neck & cheeks
  const bottomCut = -0.32 - fl.v;
  const frill2D = Math.max(radialDist, bottomCut);
  let frillSdf = Math.hypot(Math.max(frill2D, 0), Math.max(Math.abs(wCurved) - frillHalfThick, 0))
    + Math.min(Math.max(frill2D, Math.abs(wCurved) - frillHalfThick), 0);
  // Round thick rolled bony rim slightly around outer scalloped perimeter
  frillSdf -= 0.012;

  // Raise rounded muscular rim bosses at the 13 scallops along the frill edge
  if (withDetail && radial > 0.65 && radial < 1.15 && fl.v > -0.15) {
    const rimWave = Math.cos((ang - Math.PI * 0.5) * FRILL_SCALLOPS) * 0.5 + 0.5;
    const rimBand = Math.exp(-(((radial - (rLim - 0.05)) / 0.10) ** 2));
    frillSdf -= rimWave * rimBand * 0.032;
  }

  // ----- 2. HEAVY WEDGE-SHAPED HORNED CRANIUM & HOOKED PARROT BEAK -----
  const skullBase = sdEllipsoid(px, py, pz, 0.0, 1.24, 1.24, 0.365, 0.34, 0.35);
  const forehead = sdRoundCone(px, py, pz, 0.0, 1.32, 1.22, 0.0, 1.21, 1.66, 0.320, 0.265);
  const snoutRear = sdRoundCone(px, py, pz, 0.0, 1.17, 1.56, 0.0, 1.02, 1.98, 0.250, 0.188);
  // Steeply arched ceratopsian nose bridge ahead of nostrils
  const noseBridge = sdRoundCone(px, py, pz, 0.0, 1.26, 1.68, 0.0, 1.12, 2.02, 0.140, 0.115);
  // Broad crisp hooked upper rostral parrot beak curving cleanly over tucked lower chin
  const beakUpper = sdRoundCone(px, py, pz, 0.0, 1.01, 1.98, 0.0, 0.87, 2.15, 0.148, 0.088);
  const beakTip = sdEllipsoid(px, py, pz, 0.0, 0.81, 2.16, 0.078, 0.076, 0.078);

  let headSdf = smin(smin(skullBase, forehead, 0.11), smin(snoutRear, noseBridge, 0.09), 0.10);
  headSdf = smin(headSdf, smin(beakUpper, beakTip, 0.055), 0.075);

  // Sturdy tucked lower mandible & predentary chin directly beneath upper beak
  const lowerJaw = sdRoundCone(px, py, pz, 0.0, 0.96, 1.34, 0.0, 0.84, 1.96, 0.232, 0.115);
  const chin = sdEllipsoid(px, py, pz, 0.0, 0.82, 2.02, 0.084, 0.068, 0.105);
  headSdf = smin(headSdf, smin(lowerJaw, chin, 0.06), 0.08);

  // Proud raised supraorbital horn boss bases (living skin collar cradling brow horns!)
  const browBoss = sdRoundCone(ax, py, pz, 0.19, 1.36, 1.26, 0.285, 1.45, 1.44, 0.145, 0.112);
  headSdf = smin(headSdf, browBoss, 0.065);

  // Subtle proud fleshy brow eyelid rim shielding outer eye socket
  const eyeHood = sdRoundCone(ax, py, pz, 0.235, 1.295, 1.38, 0.285, 1.285, 1.52, 0.058, 0.048);
  headSdf = smin(headSdf, eyeHood, 0.035);

  // Flaring triangular epijugal cheek horns jutting cleanly out behind lower eye!
  const cheekHorn = sdRoundCone(ax, py, pz, 0.27, 1.07, 1.24, 0.50, 0.98, 1.18, 0.132, 0.042);
  headSdf = smin(headSdf, cheekHorn, 0.065);

  // Thick raised nasal horn boss saddle perched cleanly over nose bridge!
  const nasalBoss = sdRoundCone(px, py, pz, 0.0, 1.14, 1.92, 0.0, 1.23, 1.99, 0.102, 0.074);
  headSdf = smin(headSdf, nasalBoss, 0.05);

  // Blend huge scalloped neck frill seamlessly into rear skull & neck!
  let d = smin(headSdf, frillSdf, 0.13);

  if (withDetail) {
    // Subtle concave radial vascular vessel channels radiating outward on front frill face
    const vesselEnv = smoothstep(0.24, 0.46, radial) * smoothstep(0.98, 0.78, radial)
      * smoothstep(-0.08, 0.04, wCurved) * smoothstep(0.05, 0.28, fl.v);
    if (vesselEnv > 0) {
      const grooves = Math.sin(ang * FRILL_SCALLOPS) * 0.5 + 0.5;
      d += vesselEnv * (1.0 - grooves) * 0.015;
    }

    // Crisp recessed orbital eye sockets tucked cleanly beneath heavy brow bosses & eye hood
    const eyeSocket = sdEllipsoid(ax, py, pz, 0.292, 1.242, 1.455, 0.062, 0.054, 0.072);
    d = smax(d, -eyeSocket, 0.024);

    // Subtle anatomical elongated ceratopsian nostril slit behind nose bridge (NOT a bowling ball hole!)
    const nostril = sdRoundCone(ax, py, pz, 0.175, 1.07, 1.79, 0.155, 1.03, 1.90, 0.040, 0.032);
    d = smax(d, -nostril, 0.022);

    // Crisp mouth seam groove separating hooked upper beak from tucked lower mandible
    const mouthLineY = lerp(0.95, 0.83, smoothstep(1.48, 2.04, pz));
    const mouthGroove = Math.exp(-(((py - mouthLineY) / 0.024) ** 2))
      * smoothstep(1.42, 1.56, pz) * smoothstep(2.14, 2.00, pz)
      * smoothstep(0.07, 0.16, ax);
    d += mouthGroove * 0.030;

    // Fine leathery skin micro-texture across skull & frill
    const n = valueNoise3(px * 12.5 + 1.7, py * 12.5, pz * 12.5 - 0.9);
    d += (n - 0.5) * 0.0085;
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
// Weathered Fiberglass Triceratops Skin & Frill Painter
// =============================================================================

function paintTriceratopsSkin(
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

  // Rich dorsal-umber -> warm terracotta-ochre flank -> soft cream-sand belly countershading
  const flankT = smoothstep(0.68, 0.25, up);
  const bellyT = smoothstep(0.32, 0.04, up) * smoothstep(0.38, 1.0, py);
  let col = lerpRgb(DORSAL_UMBER, FLANK_SAND_OCHRE, flankT);
  col = lerpRgb(col, BELLY_CREAM, bellyT);

  // Explicitly brighten lower barrel belly, inner legs & throat
  const bellyZone = smoothstep(0.45, -0.35, ny) * smoothstep(0.55, 0.96, py);
  col = lerpRgb(col, BELLY_CREAM, bellyZone * 0.72);

  // Organic weathered dark umber mottling across back, hips, shoulders & tail
  const mottle = valueNoise3(px * 3.1 + 1.4, py * 3.0, pz * 2.5 - 2.1);
  if (up > 0.34 && mottle > 0.46) {
    col = lerpRgb(col, DORSAL_DARK_MOTTLE, (mottle - 0.46) * 1.15 * smoothstep(0.34, 0.78, up));
  }

  // Subtle weathered terracotta-rust decorative band & pale scalloped rim confined cleanly ON neck frill face!
  if (pz > 0.34 && pz < 1.56 && py > 1.06) {
    const fl = frillLocal(px, py, pz);
    const cupOffset = fl.u * fl.u * 0.34 + Math.max(0, fl.v) * Math.max(0, fl.v) * 0.14;
    const wCurved = fl.w - cupOffset;
    const uNorm = fl.u / FRILL_RX;
    const vNorm = (fl.v - FRILL_RY * 0.18) / (FRILL_RY * 0.82);
    const radial = Math.hypot(uNorm, vNorm);
    const ang = Math.atan2(vNorm, uNorm);
    // Keep wash strictly on the front concave frill face (not bleeding onto rear face or shoulder!)
    const onFrillFront = smoothstep(0.22, 0.12, Math.abs(wCurved)) * smoothstep(-0.02, 0.04, wCurved);
    if (radial > 0.36 && radial < 1.12 && fl.v > -0.1 && onFrillFront > 0) {
      const rustBand = Math.exp(-(((radial - 0.72) / 0.17) ** 2)) * smoothstep(-0.1, 0.25, fl.v);
      col = lerpRgb(col, FRILL_TERRACOTTA, rustBand * 0.62 * onFrillFront);
      const scallopWave = Math.cos((ang - Math.PI * 0.5) * FRILL_SCALLOPS) * 0.5 + 0.5;
      const rimBand = smoothstep(0.76, 0.96, radial) * scallopWave;
      col = lerpRgb(col, FRILL_HIGHLIGHT, rimBand * 0.72 * onFrillFront);
    }
  }

  // Dark weathered keratin slate on hooked rostral parrot beak & lower predentary chin
  if (pz > 1.88 && py < 1.12 && ax < 0.17) {
    const beakT = smoothstep(1.88, 2.04, pz) * smoothstep(1.12, 0.94, py);
    col = lerpRgb(col, BEAK_SLATE, beakT * 0.88);
  }

  // Deep shadow inside recessed eye sockets & subtle nostril slits
  const eyeD = Math.hypot(ax - 0.292, py - 1.242, pz - 1.455);
  if (eyeD < 0.088) col = lerpRgb(CREASE_UMBER, col, smoothstep(0.032, 0.088, eyeD));
  const nosD = Math.hypot(ax - 0.165, py - 1.05, pz - 1.845);
  if (nosD < 0.072) col = lerpRgb(CREASE_UMBER, col, smoothstep(0.022, 0.072, nosD));

  // Soft dusty sandy patina around chunky feet
  const footDust = (1.0 - smoothstep(0.05, 0.34, py)) * 0.58;
  col = lerpRgb(col, FOOT_DUST_TAN, footDust);

  // Subtle darkening in vertical heavy flank folds
  const flankEnv = smoothstep(-0.56, -0.26, pz) * smoothstep(0.76, 0.42, pz)
    * smoothstep(0.86, 1.12, py) * smoothstep(1.66, 1.40, py)
    * smoothstep(0.38, 0.56, ax);
  if (flankEnv > 0) {
    const foldWave = Math.sin((pz + (py - 1.25) * 0.22) * 20.0);
    col = lerpRgb(col, CREASE_UMBER, flankEnv * Math.max(0, -foldWave) * 0.32);
  }

  // Ray-marched ambient occlusion darkening every fold, armpit, horn collar & socket
  const aoPow = Math.pow(clamp01(ao), 1.45);
  col = lerpRgb(CREASE_UMBER, col, 0.20 + 0.80 * aoPow);

  return col;
}

// =============================================================================
// Curved Ivory Horns, Epoccipital Frill Rim Spikes, Blunt Hoof-Nails & Eyes
// =============================================================================

function buildCurvedTubeWithApexTip(
  points: THREE.Vector3[],
  baseRadius: number,
  radiusPower: number = 0.82,
  segs: number = 8,
  radSegs: number = 8,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const positions: number[] = [];
  const indices: number[] = [];
  const tang = new THREE.Vector3();
  const ref = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();

  // Compute consistent parallel transport frame so curved horns never twist or pinch!
  const t0 = curve.getTangent(0).normalize();
  ref.set(Math.abs(t0.y) > 0.9 ? 1 : 0, Math.abs(t0.y) > 0.9 ? 0 : 1, 0);
  u.crossVectors(t0, ref).normalize();
  v.crossVectors(t0, u).normalize();

  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    tang.copy(curve.getTangent(t)).normalize();
    // Gram-Schmidt orthogonalization for smooth frame continuity
    u.addScaledVector(tang, -u.dot(tang)).normalize();
    v.crossVectors(tang, u).normalize();
    const r = baseRadius * Math.pow(1.0 - t, radiusPower);
    for (let j = 0; j < radSegs; j++) {
      const ang = (j / radSegs) * Math.PI * 2;
      positions.push(
        p.x + (u.x * Math.cos(ang) + v.x * Math.sin(ang)) * r,
        p.y + (u.y * Math.cos(ang) + v.y * Math.sin(ang)) * r,
        p.z + (u.z * Math.cos(ang) + v.z * Math.sin(ang)) * r,
      );
    }
  }
  const tip = points[points.length - 1];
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
  applyTriplanarBoxUv(geo, 2.2);
  return geo;
}

function buildHornsOssiclesHoovesAndEyes(): {
  lids: THREE.BufferGeometry[];
  ivory: THREE.BufferGeometry[];
  eyes: THREE.BufferGeometry[];
} {
  const lids: THREE.BufferGeometry[] = [];
  const ivory: THREE.BufferGeometry[] = [];
  const eyes: THREE.BufferGeometry[] = [];

  // 1) Classic pair of dramatic S-curved sweeping Triceratops brow horns (rooted deeply into brow bosses!)
  for (const side of [-1, 1] as const) {
    ivory.push(buildCurvedTubeWithApexTip(
      [
        new THREE.Vector3(side * 0.25, 1.41, 1.38),
        new THREE.Vector3(side * 0.36, 1.54, 1.66),
        new THREE.Vector3(side * 0.40, 1.57, 1.99),
        new THREE.Vector3(side * 0.37, 1.66, 2.31),
      ],
      0.102,
      0.86,
      18,
      16,
    ));

    // Dark recessed eyelid hood & glossy herbivore eye nestled clearly beneath brow hood
    const lid = new THREE.SphereGeometry(0.046, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54);
    lid.rotateZ(-side * 0.28);
    lid.rotateX(0.22);
    lid.translate(side * 0.292, 1.252, 1.462);
    paintGeometrySrgb(lid, CREASE_UMBER[0], CREASE_UMBER[1], CREASE_UMBER[2]);
    ensureUv1(lid);
    lids.push(lid);

    const eye = new THREE.SphereGeometry(0.040, 14, 12);
    eye.translate(side * 0.296, 1.242, 1.462);
    ensureUv1(eye);
    eyes.push(eye);
  }

  // 2) Heavy, slightly recurved nasal horn anchored firmly into nose bridge saddle
  ivory.push(buildCurvedTubeWithApexTip(
    [
      new THREE.Vector3(0.0, 1.19, 1.95),
      new THREE.Vector3(0.0, 1.35, 2.05),
      new THREE.Vector3(0.0, 1.47, 2.04),
    ],
    0.072,
    0.84,
    10,
    12,
  ));

  // 3) Marginal epoccipital bone cones seated EXACTLY on the peaks of the scalloped frill crests!
  // Scallop crests occur where cos((ang - PI/2) * FRILL_SCALLOPS) = +1 => ang = PI/2 + k * 2*PI / FRILL_SCALLOPS
  for (let k = -4; k <= 4; k++) {
    const ang = Math.PI * 0.5 + (k * Math.PI * 2) / FRILL_SCALLOPS;
    if (ang < -0.18 * Math.PI || ang > 1.18 * Math.PI) continue;
    const inner = frillRimPointWorld(ang, 0.90);
    const base = frillRimPointWorld(ang, 0.985);
    const out = base.clone().sub(inner).normalize();
    const tip = base.clone().addScaledVector(out, 0.118);
    ivory.push(buildCurvedTubeWithApexTip(
      [inner, base, tip],
      0.064,
      0.76,
      6,
      10,
    ));
  }

  // 4) Blunt rounded ivory keratin hoof-nails on forefeet & hindfeet toes
  for (const h of FOOT_HOOVES) {
    const base = new THREE.Vector3(h.cx - h.dx * 0.025, 0.068, h.cz - h.dz * 0.025);
    const mid = new THREE.Vector3(h.cx + h.dx * h.len * 0.45, 0.048, h.cz + h.dz * h.len * 0.45);
    const tip = new THREE.Vector3(h.cx + h.dx * h.len, 0.014, h.cz + h.dz * h.len);
    ivory.push(buildCurvedTubeWithApexTip([base, mid, tip], h.rad, 0.45, 4, 8));
  }

  return { lids, ivory, eyes };
}

// =============================================================================
// Public Builder Entrypoint
// =============================================================================

export function buildTriceratopsSculptParts(): TriceratopsParts {
  // 1. Heavy ceratopsian barrel body, muscular shoulders/haunches, 4 pillar legs, toes & tail (h = 0.056)
  const bodyGeo = buildSurfaceNetsMesh({
    minX: -0.84, maxX: 0.84,
    minY: -0.05, maxY: 2.08,
    minZ: -2.68, maxZ: 1.48,
    h: 0.056,
    smoothWeight: 0.34,
    clampGroundY: true,
    aoSteps: [0.06, 0.14, 0.30, 0.54],
    aoScale: 1.48,
    uvScale: 0.85,
    sdf: evalBodySdf,
    colorAt: paintTriceratopsSkin,
  });

  // 2. High-Resolution Horned Skull, Hooked Beak, Cheek Horns & 3D Concave Scalloped Frill (h = 0.028)
  const headGeo = buildSurfaceNetsMesh({
    minX: -0.92, maxX: 0.92,
    minY: 0.60, maxY: 2.26,
    minZ: 0.30, maxZ: 2.38,
    h: 0.028,
    smoothWeight: 0.28,
    clampGroundY: false,
    aoSteps: [0.035, 0.09, 0.20, 0.36],
    aoScale: 1.58,
    uvScale: 1.25,
    sdf: evalHeadAndFrillSdf,
    colorAt: paintTriceratopsSkin,
  });

  const { lids, ivory, eyes } = buildHornsOssiclesHoovesAndEyes();

  return {
    skinParts: [bodyGeo, headGeo],
    accentParts: lids,
    ivoryParts: ivory,
    eyeParts: eyes,
  };
}
