import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function srgbToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

function bakePart(
  rawGeo: THREE.BufferGeometry,
  r: number,
  g: number,
  b: number,
  tx = 0,
  ty = 0,
  tz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  if (rawGeo !== geo) rawGeo.dispose();

  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  if (tx !== 0 || ty !== 0 || tz !== 0) geo.translate(tx, ty, tz);

  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const pos = geo.getAttribute('position');
  if (!geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2));
  }

  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = lr;
    colors[i * 3 + 1] = lg;
    colors[i * 3 + 2] = lb;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function mergeBakedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('Failed to merge baked prop geometry');
  }
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Date / Royal Palm trunk along Saddar boulevards and parks (Y = 0 .. 7.4m).
 */
export function createDatePalmTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const segs = 6;
  let y = 0;
  let x = 0;
  for (let i = 0; i < segs; i++) {
    const h = 1.24;
    const rBot = 0.24 - i * 0.022;
    const rTop = 0.215 - i * 0.022;
    const tilt = i * 0.032;
    const shade = 0.88 + (i % 2) * 0.08;
    parts.push(
      bakePart(
        new THREE.CylinderGeometry(rTop, rBot, h + 0.05, 7),
        0.46 * shade,
        0.37 * shade,
        0.27 * shade,
        x,
        y + h * 0.5,
        0,
        0,
        0,
        -tilt,
      ),
    );
    x += Math.sin(tilt) * h * 0.55;
    y += h * 0.96;
  }
  return mergeBakedParts(parts);
}

/**
 * Radiating Karachi Date Palm frond crown matching createDatePalmTrunkGeometry top.
 */
export function createDatePalmCrownGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const crownX = 0.45;
  const crownY = 7.12;

  // Tapered fibrous palm heart & dry petiole skirt collar
  parts.push(
    bakePart(new THREE.CylinderGeometry(0.24, 0.34, 0.58, 7), 0.38, 0.31, 0.21, crownX, crownY - 0.16, 0),
  );
  parts.push(
    bakePart(new THREE.DodecahedronGeometry(0.32, 0), 0.24, 0.4, 0.17, crownX, crownY + 0.15, 0),
  );

  const buildCurvedPinnateFrond = (
    ang: number,
    frondLen: number,
    lift: number,
    droop: number,
    brightnessShift: number,
  ) => {
    const segs = 4;
    const leafletsPerSeg = 2;
    const frondParts: THREE.BufferGeometry[] = [];
    const evalCurve = (t: number) => ({
      z: t * frondLen,
      y: Math.sin(t * Math.PI * 0.85) * lift - t * t * droop,
    });

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const tm = (t0 + t1) * 0.5;
      const p0 = evalCurve(t0);
      const p1 = evalCurve(t1);
      const dy = p1.y - p0.y;
      const dz = p1.z - p0.z;
      const segLen = Math.hypot(dz, dy);
      const pitch = -Math.atan2(dy, dz);
      const rachisW = 0.068 - t0 * 0.036;

      // Central arched petiole / rachis rib
      frondParts.push(
        bakePart(
          new THREE.BoxGeometry(rachisW, rachisW * 0.78, segLen + 0.04),
          0.31 + brightnessShift * 0.3,
          0.46 + brightnessShift * 0.4,
          0.2,
          0,
          (p0.y + p1.y) * 0.5,
          (p0.z + p1.z) * 0.5,
          pitch,
          0,
          0,
        ),
      );

      // Angled V-folded pinnate leaflet blades radiating off both sides of the curved spine
      for (let l = 0; l < leafletsPerSeg; l++) {
        const tl = t0 + ((l + 0.5) / leafletsPerSeg) * (t1 - t0);
        const pl = evalCurve(tl);
        const taper = Math.sin(Math.min(1, tl * 1.05) * Math.PI * 0.92);
        const bladeLen = (0.36 + taper * 0.44) * (frondLen / 2.65);
        const bladeW = 0.065 + taper * 0.035;

        for (const side of [-1, 1]) {
          frondParts.push(
            bakePart(
              new THREE.BoxGeometry(bladeLen, 0.022, bladeW),
              0.22 + brightnessShift * 0.45 + tl * 0.05,
              0.44 + brightnessShift + tl * 0.07,
              0.17 + brightnessShift * 0.25,
              side * (bladeLen * 0.44),
              pl.y - 0.05 - taper * 0.04,
              pl.z + 0.08,
              0.12,
              side * -0.44,
              side * -0.34,
            ),
          );
        }
      }
    }

    const mergedFrond = mergeBakedParts(frondParts);
    mergedFrond.rotateY(ang);
    mergedFrond.translate(crownX, crownY + 0.08, 0);
    parts.push(mergedFrond);
  };

  // 3 natural frond tiers: 7 outer drooping fronds, 7 mid arching fronds, 4 upright inner shoots
  for (let i = 0; i < 7; i++) {
    buildCurvedPinnateFrond((i / 7) * Math.PI * 2 + 0.14, 2.72, 0.46, 1.32, (i % 2) * 0.04 - 0.02);
  }
  for (let i = 0; i < 7; i++) {
    buildCurvedPinnateFrond((i / 7) * Math.PI * 2 + 0.56, 2.42, 0.78, 0.92, (i % 3) * 0.035);
  }
  for (let i = 0; i < 4; i++) {
    buildCurvedPinnateFrond((i / 4) * Math.PI * 2 + 0.35, 1.78, 1.08, 0.42, 0.06);
  }

  return mergeBakedParts(parts);
}

/**
 * K-Electric concrete utility pole with upper/lower steel cross-arms & porcelain insulators.
 */
export function createKElectricPoleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Tapered concrete pole (0 .. 8.2m)
  parts.push(bakePart(new THREE.CylinderGeometry(0.105, 0.165, 8.2, 7), 0.68, 0.67, 0.64, 0, 4.1, 0));
  // Upper galvanized steel cross-arm (width 1.9m along local X)
  parts.push(bakePart(new THREE.BoxGeometry(1.9, 0.09, 0.09), 0.34, 0.37, 0.39, 0, 7.65, 0));
  // Lower secondary LT cross-arm
  parts.push(bakePart(new THREE.BoxGeometry(1.35, 0.075, 0.075), 0.34, 0.37, 0.39, 0, 6.82, 0));
  // Porcelain insulators matching overhead 3-phase spans (-0.78, 0, +0.78)
  for (const ix of [-0.78, 0, 0.78]) {
    parts.push(bakePart(new THREE.CylinderGeometry(0.055, 0.065, 0.18, 6), 0.8, 0.85, 0.88, ix, 7.78, 0));
  }
  // Cable bundle clamp collar at 6.82m
  parts.push(bakePart(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 7), 0.24, 0.26, 0.28, 0, 6.82, 0));
  return mergeBakedParts(parts);
}

/**
 * Karachi arterial galvanized steel boulevard streetlamp pole with arched cobra-head boom (+Z toward road).
 */
export function createBoulevardStreetLampGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Base flange collar & tapered galvanized octagonal mast (0 .. 7.45m)
  parts.push(bakePart(new THREE.CylinderGeometry(0.18, 0.22, 0.45, 8), 0.26, 0.28, 0.3, 0, 0.225, 0));
  parts.push(bakePart(new THREE.CylinderGeometry(0.085, 0.14, 7.4, 8), 0.54, 0.57, 0.6, 0, 3.7, 0));
  // Swept cantilever boom extending along +Z over road lane
  parts.push(bakePart(new THREE.CylinderGeometry(0.05, 0.068, 0.95, 7), 0.54, 0.57, 0.6, 0, 7.48, 0.42, Math.PI * 0.34, 0, 0));
  parts.push(bakePart(new THREE.CylinderGeometry(0.045, 0.05, 0.9, 7), 0.54, 0.57, 0.6, 0, 7.72, 1.24, Math.PI * 0.46, 0, 0));
  // Die-cast luminaire cobra head housing
  parts.push(bakePart(new THREE.BoxGeometry(0.34, 0.13, 0.58), 0.24, 0.27, 0.3, 0, 7.72, 1.72));
  return mergeBakedParts(parts);
}

/**
 * K-Electric H-frame distribution transformer station with yellow-black safety plinth & radiator tank.
 */
export function createKElectricTransformerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Concrete plinth base with Karachi yellow/black hazard curb
  parts.push(bakePart(new THREE.BoxGeometry(2.15, 0.24, 1.35), 0.58, 0.56, 0.52, 0, 0.12, 0));
  parts.push(bakePart(new THREE.BoxGeometry(2.2, 0.12, 0.12), 0.88, 0.66, 0.12, 0, 0.18, 0.64));
  parts.push(bakePart(new THREE.BoxGeometry(2.2, 0.12, 0.12), 0.16, 0.16, 0.17, 0, 0.18, -0.64));
  // Twin vertical H-frame steel channels
  for (const px of [-0.72, 0.72]) {
    parts.push(bakePart(new THREE.BoxGeometry(0.14, 3.65, 0.16), 0.34, 0.38, 0.39, px, 2.05, 0));
  }
  // Cross-platform beams supporting main transformer tank
  parts.push(bakePart(new THREE.BoxGeometry(1.88, 0.14, 0.58), 0.28, 0.32, 0.34, 0, 1.78, 0));
  parts.push(bakePart(new THREE.BoxGeometry(1.98, 0.1, 0.12), 0.28, 0.32, 0.34, 0, 3.62, 0));
  // Industrial grey-green oil transformer tank + side radiator fins
  parts.push(bakePart(new THREE.BoxGeometry(1.16, 1.15, 0.78), 0.29, 0.38, 0.34, 0, 2.42, 0));
  for (const fx of [-0.46, -0.22, 0.22, 0.46]) {
    parts.push(bakePart(new THREE.BoxGeometry(0.08, 0.94, 0.96), 0.23, 0.3, 0.27, fx, 2.4, 0));
  }
  // Porcelain HT bushings on top + red warning plate
  for (const bx of [-0.36, 0, 0.36]) {
    parts.push(bakePart(new THREE.CylinderGeometry(0.055, 0.07, 0.34, 6), 0.78, 0.82, 0.85, bx, 3.16, 0));
  }
  parts.push(bakePart(new THREE.BoxGeometry(0.42, 0.26, 0.04), 0.78, 0.22, 0.16, 0, 2.42, 0.41));
  return mergeBakedParts(parts);
}

/**
 * Karachi pre-cast concrete New Jersey roadside/median divider barrier (2.4m along Z).
 */
export function createJerseyBarrierGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Wide flared base plinth + sloped upper concrete web
  parts.push(bakePart(new THREE.BoxGeometry(0.58, 0.24, 2.36), 0.64, 0.62, 0.58, 0, 0.12, 0));
  parts.push(bakePart(new THREE.BoxGeometry(0.38, 0.32, 2.36), 0.68, 0.66, 0.62, 0, 0.4, 0));
  parts.push(bakePart(new THREE.BoxGeometry(0.22, 0.32, 2.36), 0.72, 0.7, 0.65, 0, 0.7, 0));
  // Signature Karachi yellow-and-black top warning bands
  parts.push(bakePart(new THREE.BoxGeometry(0.24, 0.12, 0.92), 0.88, 0.66, 0.14, 0, 0.78, -0.58));
  parts.push(bakePart(new THREE.BoxGeometry(0.24, 0.12, 0.92), 0.16, 0.16, 0.17, 0, 0.78, 0.58));
  return mergeBakedParts(parts);
}

/**
 * Saddar timber & tarpaulin roadside Chai / Paan dhaba stall kiosk with brass tea samovar.
 */
export function createChaiStallGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Timber floor deck & wooden side counter panels
  parts.push(bakePart(new THREE.BoxGeometry(1.92, 0.1, 1.25), 0.44, 0.31, 0.19, 0, 0.05, 0));
  parts.push(bakePart(new THREE.BoxGeometry(1.88, 0.88, 0.62), 0.48, 0.34, 0.2, 0, 0.54, -0.22));
  // Front service counter top (warm formica/steel sheet)
  parts.push(bakePart(new THREE.BoxGeometry(1.94, 0.07, 0.78), 0.76, 0.74, 0.69, 0, 0.99, -0.14));
  // Brass Karachi tea samovar / boiling urn + steel kettle pot
  parts.push(bakePart(new THREE.CylinderGeometry(0.16, 0.19, 0.46, 8), 0.78, 0.6, 0.22, -0.42, 1.25, -0.1));
  parts.push(bakePart(new THREE.CylinderGeometry(0.13, 0.15, 0.22, 8), 0.72, 0.74, 0.77, 0.12, 1.13, -0.05));
  // Corner wooden canopy posts + corrugated tin & green/red bazaar fascia overhang
  for (const px of [-0.88, 0.88]) {
    for (const pz of [-0.54, 0.32]) {
      parts.push(bakePart(new THREE.CylinderGeometry(0.04, 0.04, 2.22, 6), 0.42, 0.29, 0.17, px, 1.16, pz));
    }
  }
  parts.push(bakePart(new THREE.BoxGeometry(2.14, 0.08, 1.48), 0.14, 0.46, 0.31, 0, 2.28, -0.05, 0.08, 0, 0));
  parts.push(bakePart(new THREE.BoxGeometry(2.16, 0.22, 0.07), 0.78, 0.24, 0.18, 0, 2.16, 0.66));
  // Roadside wooden customer stool bench in front
  parts.push(bakePart(new THREE.BoxGeometry(1.35, 0.07, 0.34), 0.46, 0.32, 0.18, 0, 0.44, 0.82));
  for (const bx of [-0.52, 0.52]) {
    parts.push(bakePart(new THREE.BoxGeometry(0.08, 0.44, 0.3), 0.38, 0.26, 0.15, bx, 0.22, 0.82));
  }
  return mergeBakedParts(parts);
}

/**
 * Dense subtropical Karachi bougainvillea/oleander shrub cluster for medians and park borders.
 */
export function createRoadsideShrubGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(bakePart(new THREE.DodecahedronGeometry(0.56, 0), 0.23, 0.42, 0.18, 0, 0.46, 0));
  parts.push(bakePart(new THREE.DodecahedronGeometry(0.42, 0), 0.28, 0.48, 0.21, -0.34, 0.36, 0.16));
  parts.push(bakePart(new THREE.DodecahedronGeometry(0.4, 0), 0.21, 0.39, 0.16, 0.35, 0.38, -0.14));
  // Magenta bougainvillea blossom accents
  parts.push(bakePart(new THREE.DodecahedronGeometry(0.16, 0), 0.78, 0.2, 0.46, -0.18, 0.82, 0.22));
  parts.push(bakePart(new THREE.DodecahedronGeometry(0.14, 0), 0.82, 0.24, 0.5, 0.24, 0.74, -0.18));
  return mergeBakedParts(parts);
}

/**
 * Saddar arterial traffic signal cantilever gantry (Y = 0 .. 5.8m).
 */
export function createTrafficSignalGantryGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Dark yellow-black striped base pedestal
  parts.push(bakePart(new THREE.CylinderGeometry(0.18, 0.22, 0.75, 8), 0.85, 0.64, 0.14, 0, 0.375, 0));
  // Vertical steel mast
  parts.push(bakePart(new THREE.CylinderGeometry(0.09, 0.12, 5.3, 8), 0.2, 0.22, 0.24, 0, 3.0, 0));
  // Cantilever horizontal arm extending along +Z
  parts.push(bakePart(new THREE.CylinderGeometry(0.065, 0.085, 3.4, 7), 0.2, 0.22, 0.24, 0, 5.55, 1.7, Math.PI / 2, 0, 0));
  // Signal housing box + Red/Amber/Green illuminated lenses facing -X/+X
  parts.push(bakePart(new THREE.BoxGeometry(0.32, 0.92, 0.34), 0.14, 0.15, 0.16, 0, 5.15, 2.7));
  parts.push(bakePart(new THREE.BoxGeometry(0.36, 0.18, 0.18), 0.95, 0.22, 0.18, 0, 5.42, 2.7));
  parts.push(bakePart(new THREE.BoxGeometry(0.36, 0.18, 0.18), 0.96, 0.74, 0.16, 0, 5.15, 2.7));
  parts.push(bakePart(new THREE.BoxGeometry(0.36, 0.18, 0.18), 0.18, 0.88, 0.42, 0, 4.88, 2.7));
  return mergeBakedParts(parts);
}

/**
 * Karachi Green Line / Saddar transit shelter (width 4.0m along X, depth 1.65m along Z).
 */
export function createBusShelterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Concrete kerb pad
  parts.push(bakePart(new THREE.BoxGeometry(4.2, 0.1, 1.85), 0.64, 0.62, 0.58, 0, 0.05, 0));
  // Steel posts
  for (const px of [-1.75, 1.75]) {
    parts.push(bakePart(new THREE.CylinderGeometry(0.06, 0.06, 2.55, 6), 0.22, 0.26, 0.28, px, 1.32, -0.68));
    parts.push(bakePart(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 6), 0.22, 0.26, 0.28, px, 1.3, 0.45));
  }
  // Curved/canted canopy roof + green BRT transit fascia stripe
  parts.push(bakePart(new THREE.BoxGeometry(4.3, 0.12, 2.0), 0.86, 0.88, 0.9, 0, 2.62, -0.05, 0.06, 0, 0));
  parts.push(bakePart(new THREE.BoxGeometry(4.32, 0.18, 0.12), 0.11, 0.46, 0.28, 0, 2.62, 0.92));
  // Back windscreen ad panel + wooden/steel bench
  parts.push(bakePart(new THREE.BoxGeometry(3.45, 1.55, 0.06), 0.24, 0.34, 0.42, 0, 1.35, -0.68));
  parts.push(bakePart(new THREE.BoxGeometry(2.6, 0.08, 0.46), 0.52, 0.36, 0.22, 0, 0.52, -0.32));
  return mergeBakedParts(parts);
}

/**
 * Wooden Saddar bazaar pushcart (Thela) with spoked wheels, awning shade, and crate stack.
 */
export function createKarachiThelaCartGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Wooden cart bed + side rails
  parts.push(bakePart(new THREE.BoxGeometry(1.25, 0.12, 2.15), 0.48, 0.34, 0.2, 0, 0.68, 0));
  parts.push(bakePart(new THREE.BoxGeometry(1.25, 0.16, 0.08), 0.42, 0.29, 0.17, 0, 0.8, 1.03));
  parts.push(bakePart(new THREE.BoxGeometry(1.25, 0.16, 0.08), 0.42, 0.29, 0.17, 0, 0.8, -1.03));
  // 4 spoked wheels (X = +-0.64, Z = +-0.68)
  for (const wx of [-0.64, 0.64]) {
    for (const wz of [-0.68, 0.68]) {
      parts.push(
        bakePart(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 10), 0.18, 0.18, 0.18, wx, 0.32, wz, 0, 0, Math.PI / 2),
      );
    }
  }
  // Stacked produce/merchandise crates (warm terracotta/mango/lime crates)
  parts.push(bakePart(new THREE.BoxGeometry(0.5, 0.26, 0.55), 0.86, 0.56, 0.18, -0.28, 0.87, -0.35));
  parts.push(bakePart(new THREE.BoxGeometry(0.5, 0.26, 0.55), 0.32, 0.62, 0.24, 0.28, 0.87, -0.35));
  parts.push(bakePart(new THREE.BoxGeometry(0.5, 0.26, 0.55), 0.82, 0.3, 0.2, -0.25, 0.87, 0.35));
  parts.push(bakePart(new THREE.BoxGeometry(0.5, 0.22, 0.5), 0.92, 0.72, 0.22, 0.26, 0.85, 0.35));
  // Canopy bamboo poles + canvas shade top
  for (const px of [-0.58, 0.58]) {
    for (const pz of [-0.95, 0.95]) {
      parts.push(bakePart(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 5), 0.45, 0.35, 0.2, px, 1.42, pz));
    }
  }
  parts.push(bakePart(new THREE.BoxGeometry(1.42, 0.06, 2.25), 0.22, 0.48, 0.62, 0, 2.14, 0, 0, 0, 0.05));
  return mergeBakedParts(parts);
}

/**
 * Grounded Karachi park / plaza bench (length 1.95m along X).
 */
export function createParkBenchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const lx of [-0.78, 0.78]) {
    parts.push(bakePart(new THREE.BoxGeometry(0.14, 0.45, 0.52), 0.62, 0.58, 0.5, lx, 0.225, 0));
  }
  parts.push(bakePart(new THREE.BoxGeometry(1.95, 0.08, 0.54), 0.44, 0.3, 0.18, 0, 0.48, 0.02));
  parts.push(bakePart(new THREE.BoxGeometry(1.95, 0.36, 0.08), 0.44, 0.3, 0.18, 0, 0.74, -0.24, -0.14, 0, 0));
  return mergeBakedParts(parts);
}

/**
 * Sidewalk painted steel bollard & municipal litter bin cluster.
 */
export function createSteelBollardBinGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(bakePart(new THREE.CylinderGeometry(0.22, 0.2, 0.78, 8), 0.14, 0.46, 0.28, 0, 0.46, 0));
  parts.push(bakePart(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 8), 0.88, 0.72, 0.18, 0, 0.84, 0));
  parts.push(bakePart(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), 0.25, 0.27, 0.29, -0.32, 0.45, 0));
  return mergeBakedParts(parts);
}

/**
 * Iconic Pakistani Green & Yellow CNG Auto-Rickshaw (drives along +Z, Y=0 ground).
 */
export function createAutoRickshawGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Chassis base
  parts.push(bakePart(new THREE.BoxGeometry(1.24, 0.26, 2.45), 0.14, 0.16, 0.17, 0, 0.32, 0));
  // Signature Karachi CNG green rear & front cowling
  parts.push(bakePart(new THREE.BoxGeometry(1.28, 0.78, 1.32), 0.1, 0.46, 0.24, 0, 0.78, -0.52));
  parts.push(bakePart(new THREE.BoxGeometry(1.02, 0.74, 0.62), 0.1, 0.46, 0.24, 0, 0.74, 0.88));
  // Front sloped windscreen & hood shield
  parts.push(bakePart(new THREE.BoxGeometry(0.96, 0.56, 0.08), 0.18, 0.26, 0.32, 0, 1.32, 0.74, -0.22, 0, 0));
  // Signature bright Karachi yellow canvas canopy roof
  parts.push(bakePart(new THREE.BoxGeometry(1.26, 0.16, 1.88), 0.95, 0.74, 0.12, 0, 1.66, -0.18));
  // Canopy vertical struts
  for (const sx of [-0.58, 0.58]) {
    parts.push(bakePart(new THREE.CylinderGeometry(0.03, 0.03, 0.58, 5), 0.18, 0.2, 0.22, sx, 1.34, -0.98));
    parts.push(bakePart(new THREE.CylinderGeometry(0.03, 0.03, 0.58, 5), 0.18, 0.2, 0.22, sx, 1.34, -0.05));
  }
  // 3 wheels (1 front steerable, 2 rear)
  parts.push(bakePart(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 10), 0.12, 0.12, 0.12, 0, 0.24, 1.02, 0, 0, Math.PI / 2));
  parts.push(bakePart(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 10), 0.12, 0.12, 0.12, -0.58, 0.24, -0.78, 0, 0, Math.PI / 2));
  parts.push(bakePart(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 10), 0.12, 0.12, 0.12, 0.58, 0.24, -0.78, 0, 0, Math.PI / 2));
  // Headlight + taillights
  parts.push(bakePart(new THREE.BoxGeometry(0.24, 0.14, 0.08), 0.98, 0.95, 0.78, 0, 0.76, 1.2));
  parts.push(bakePart(new THREE.BoxGeometry(0.2, 0.12, 0.06), 0.88, 0.18, 0.14, -0.44, 0.62, -1.19));
  parts.push(bakePart(new THREE.BoxGeometry(0.2, 0.12, 0.06), 0.88, 0.18, 0.14, 0.44, 0.62, -1.19));
  return mergeBakedParts(parts);
}

/**
 * Pakistani 6-seater Chingchi Qingqi rickshaw (drives along +Z, Y=0 ground).
 */
export function createChingchiGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Front motorcycle section
  parts.push(bakePart(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 10), 0.12, 0.12, 0.12, 0, 0.26, 1.15, 0, 0, Math.PI / 2));
  parts.push(bakePart(new THREE.BoxGeometry(0.22, 0.62, 0.75), 0.78, 0.18, 0.16, 0, 0.72, 0.85));
  parts.push(bakePart(new THREE.BoxGeometry(0.68, 0.07, 0.08), 0.2, 0.22, 0.24, 0, 1.02, 0.92));
  // Rear passenger bench bed & colorful canopy
  parts.push(bakePart(new THREE.BoxGeometry(1.36, 0.34, 1.65), 0.16, 0.34, 0.62, 0, 0.52, -0.35));
  parts.push(bakePart(new THREE.BoxGeometry(1.38, 0.1, 1.72), 0.86, 0.2, 0.18, 0, 1.62, -0.38));
  for (const sx of [-0.62, 0.62]) {
    for (const sz of [-1.14, 0.4]) {
      parts.push(bakePart(new THREE.CylinderGeometry(0.03, 0.03, 0.96, 5), 0.78, 0.78, 0.78, sx, 1.12, sz));
    }
    parts.push(bakePart(new THREE.CylinderGeometry(0.25, 0.25, 0.14, 10), 0.12, 0.12, 0.12, sx, 0.25, -0.76, 0, 0, Math.PI / 2));
  }
  return mergeBakedParts(parts);
}

/**
 * Classic Karachi Sedan / Mehran / Yellow-Black Cab silhouette (white/silver vertex-tintable base).
 */
export function createKarachiSedanGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Lower body shell (4.15m long x 1.68m wide)
  parts.push(bakePart(new THREE.BoxGeometry(1.68, 0.52, 4.12), 0.92, 0.92, 0.92, 0, 0.54, 0));
  // Tapered front hood slope & rear deck lid
  parts.push(bakePart(new THREE.BoxGeometry(1.58, 0.14, 1.05), 0.9, 0.9, 0.9, 0, 0.84, 1.35, 0.08, 0, 0));
  parts.push(bakePart(new THREE.BoxGeometry(1.58, 0.14, 0.82), 0.9, 0.9, 0.9, 0, 0.84, -1.52, -0.06, 0, 0));
  // Greenhouse cabin
  parts.push(bakePart(new THREE.BoxGeometry(1.42, 0.5, 2.0), 0.88, 0.88, 0.88, 0, 1.08, -0.15));
  // Dark tinted windshield / side glass wrap
  parts.push(bakePart(new THREE.BoxGeometry(1.45, 0.38, 1.88), 0.14, 0.2, 0.26, 0, 1.06, -0.15));
  // Front grille & Bumpers
  parts.push(bakePart(new THREE.BoxGeometry(0.84, 0.16, 0.08), 0.15, 0.16, 0.18, 0, 0.58, 2.06));
  parts.push(bakePart(new THREE.BoxGeometry(1.7, 0.18, 0.14), 0.18, 0.19, 0.21, 0, 0.34, 2.06));
  parts.push(bakePart(new THREE.BoxGeometry(1.7, 0.18, 0.14), 0.18, 0.19, 0.21, 0, 0.34, -2.06));
  // 4 wheels with silver alloy centers
  for (const wx of [-0.78, 0.78]) {
    for (const wz of [-1.25, 1.28]) {
      parts.push(bakePart(new THREE.CylinderGeometry(0.31, 0.31, 0.2, 10), 0.12, 0.12, 0.12, wx, 0.31, wz, 0, 0, Math.PI / 2));
      parts.push(bakePart(new THREE.CylinderGeometry(0.16, 0.16, 0.22, 8), 0.74, 0.76, 0.78, wx, 0.31, wz, 0, 0, Math.PI / 2));
    }
  }
  // Headlights & taillights
  for (const lx of [-0.6, 0.6]) {
    parts.push(bakePart(new THREE.BoxGeometry(0.28, 0.14, 0.06), 0.98, 0.96, 0.82, lx, 0.62, 2.08));
    parts.push(bakePart(new THREE.BoxGeometry(0.28, 0.14, 0.06), 0.88, 0.16, 0.14, lx, 0.64, -2.08));
  }
  return mergeBakedParts(parts);
}

/**
 * Pakistani Suzuki Bolan Hi-Roof / W-11 Transit Minibus boxy van silhouette (tintable via instance color).
 */
export function createBolanVanGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Boxy van cabin (3.55m long x 1.54m wide x 1.85m tall)
  parts.push(bakePart(new THREE.BoxGeometry(1.54, 1.32, 3.55), 0.94, 0.94, 0.94, 0, 0.95, 0));
  // Recessed dark window band wrapping cabin
  parts.push(bakePart(new THREE.BoxGeometry(1.57, 0.48, 3.15), 0.15, 0.21, 0.27, 0, 1.24, 0.12));
  // Bumpers
  parts.push(bakePart(new THREE.BoxGeometry(1.56, 0.18, 0.12), 0.18, 0.19, 0.21, 0, 0.34, 1.78));
  parts.push(bakePart(new THREE.BoxGeometry(1.56, 0.18, 0.12), 0.18, 0.19, 0.21, 0, 0.34, -1.78));
  // Roof luggage rack
  parts.push(bakePart(new THREE.BoxGeometry(1.25, 0.12, 2.2), 0.28, 0.3, 0.32, 0, 1.67, -0.2));
  // Headlights & taillights
  for (const lx of [-0.54, 0.54]) {
    parts.push(bakePart(new THREE.BoxGeometry(0.24, 0.14, 0.06), 0.98, 0.96, 0.82, lx, 0.6, 1.78));
    parts.push(bakePart(new THREE.BoxGeometry(0.22, 0.16, 0.06), 0.88, 0.16, 0.14, lx, 0.6, -1.78));
  }
  // 4 wheels
  for (const wx of [-0.72, 0.72]) {
    for (const wz of [-1.05, 1.12]) {
      parts.push(bakePart(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10), 0.12, 0.12, 0.12, wx, 0.28, wz, 0, 0, Math.PI / 2));
      parts.push(bakePart(new THREE.CylinderGeometry(0.14, 0.14, 0.2, 8), 0.72, 0.74, 0.76, wx, 0.28, wz, 0, 0, Math.PI / 2));
    }
  }
  return mergeBakedParts(parts);
}

/**
 * Detailed parked Pakistani 70cc Motorcycle silhouette (Honda CD-70 / CG-125 on kickstand).
 */
export function createMotorcycleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Front & rear rubber tires + silver alloy spoke hubs
  for (const wz of [-0.58, 0.62]) {
    parts.push(bakePart(new THREE.CylinderGeometry(0.27, 0.27, 0.09, 10), 0.12, 0.12, 0.12, 0, 0.27, wz, 0, 0, Math.PI / 2));
    parts.push(bakePart(new THREE.CylinderGeometry(0.16, 0.16, 0.105, 8), 0.72, 0.75, 0.78, 0, 0.27, wz, 0, 0, Math.PI / 2));
  }
  // Chrome front & rear curved mudguards
  parts.push(bakePart(new THREE.BoxGeometry(0.13, 0.06, 0.34), 0.76, 0.78, 0.8, 0, 0.56, 0.6, -0.25, 0, 0));
  parts.push(bakePart(new THREE.BoxGeometry(0.14, 0.06, 0.36), 0.76, 0.78, 0.8, 0, 0.56, -0.56, 0.32, 0, 0));
  // Silver crank engine block + horizontal chrome exhaust muffler along right flank
  parts.push(bakePart(new THREE.BoxGeometry(0.24, 0.26, 0.34), 0.64, 0.66, 0.69, 0, 0.36, 0.02));
  parts.push(bakePart(new THREE.CylinderGeometry(0.045, 0.045, 0.82, 7), 0.78, 0.8, 0.82, 0.15, 0.26, -0.22, Math.PI / 2, 0, 0));
  // Front telescopic forks
  for (const fx of [-0.08, 0.08]) {
    parts.push(bakePart(new THREE.CylinderGeometry(0.025, 0.028, 0.68, 6), 0.72, 0.74, 0.77, fx, 0.62, 0.5, -0.34, 0, 0));
  }
  // Signature glossy red fuel tank + black/brown stitched dual seat + rear grab rack
  parts.push(bakePart(new THREE.BoxGeometry(0.25, 0.2, 0.44), 0.72, 0.12, 0.13, 0, 0.72, 0.18));
  parts.push(bakePart(new THREE.BoxGeometry(0.23, 0.13, 0.64), 0.15, 0.15, 0.16, 0, 0.67, -0.34));
  parts.push(bakePart(new THREE.BoxGeometry(0.2, 0.04, 0.2), 0.72, 0.74, 0.76, 0, 0.72, -0.74));
  // Handlebars, twin mirrors & chrome round headlight bucket
  parts.push(bakePart(new THREE.BoxGeometry(0.64, 0.045, 0.06), 0.44, 0.46, 0.49, 0, 0.94, 0.4));
  parts.push(bakePart(new THREE.BoxGeometry(0.16, 0.14, 0.14), 0.76, 0.74, 0.66, 0, 0.81, 0.56));
  const merged = mergeBakedParts(parts);
  merged.rotateZ(0.085); // Natural parked side-stand lean
  return merged;
}

/**
 * Soaring Karachi Kite (Cheel) silhouette for overhead sky ambiance.
 */
export function createSoaringBirdGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(bakePart(new THREE.BoxGeometry(0.16, 0.1, 0.68), 0.26, 0.2, 0.16, 0, 0, 0));
  parts.push(bakePart(new THREE.BoxGeometry(0.92, 0.04, 0.34), 0.29, 0.22, 0.18, -0.44, 0.08, 0.06, 0, 0.22, -0.16));
  parts.push(bakePart(new THREE.BoxGeometry(0.92, 0.04, 0.34), 0.29, 0.22, 0.18, 0.44, 0.08, 0.06, 0, -0.22, 0.16));
  return mergeBakedParts(parts);
}
