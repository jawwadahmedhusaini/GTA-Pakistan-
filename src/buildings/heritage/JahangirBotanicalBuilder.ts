import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import {
  distPointToPolylineXZ,
  distPointToRingXZ,
  insetPolygonRingXZ,
  pointInPolygonXZ,
  type JahangirParkCameraPreset,
  type JahangirParkSitePlan,
} from './JahangirParkSiteData';
import type { JahangirParkMaterials } from './JahangirParkMaterials';

export interface BotanicalPlacedPoint {
  name: string;
  x: number;
  z: number;
  kind: 'tree' | 'bench' | 'lamp';
}

export interface BotanicalLandscapePoint {
  name: string;
  x: number;
  z: number;
  kind: 'palm' | 'hedge' | 'ixora' | 'tuft' | 'mulch';
}

export interface BotanicalBuildContext {
  parkMats: JahangirParkMaterials;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  uniqueName: (base: string) => string;
  createShrubGeo: (elongated: boolean, seed: number) => THREE.BufferGeometry;
}

export interface BotanicalTreeResult {
  treePositions: Array<{ x: number; z: number; scale: number; rot: number; limewashed: boolean }>;
  palmPositions: Array<{ x: number; z: number; scale: number; rot: number }>;
  mulchPoints: Array<{ x: number; z: number; rScale: number }>;
  limewashTreeCount: number;
}

function deterministicHash(index: number, seed: number = 1337): number {
  const n = Math.sin(index * 127.1 + seed * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function ensureUv1(geo: THREE.BufferGeometry): void {
  if (!geo.getAttribute('uv1') && geo.getAttribute('uv')) {
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
  }
}

function mergeNormalized(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const normalized: THREE.BufferGeometry[] = [];
  for (const src of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    ensureUv1(g);
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'uv1') {
        g.deleteAttribute(key);
      }
    }
    normalized.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Generates an organic furrowed Karachi Neem tree skeleton with flared root buttresses,
 * sinuous tapered main trunk, 5 spreading primary scaffold boughs, secondary forks,
 * and tertiary branch tips. Grounded to local y = -0.14 (never below world -0.05 at max scale).
 */
function createShowcaseNeemTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const makeLimb = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    rBot: number,
    rTop: number,
    radSegs: number,
    uvScale = 0.65,
  ) => {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 0.05) return;
    const cyl = new THREE.CylinderGeometry(rTop, rBot, len, radSegs, 1, false);
    const uv = cyl.getAttribute('uv');
    if (uv) {
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * 1.4, uv.getY(i) * len * uvScale);
      }
      uv.needsUpdate = true;
    }
    ensureUv1(cyl);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize(),
    );
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    cyl.applyMatrix4(m);
    parts.push(cyl);
  };

  // Root-flared base & sinuous lower/upper trunk (local y = -0.14 .. +3.95 m)
  makeLimb(new THREE.Vector3(0, -0.14, 0), new THREE.Vector3(0.03, 0.96, -0.02), 0.44, 0.28, 10);
  makeLimb(new THREE.Vector3(0.03, 0.92, -0.02), new THREE.Vector3(-0.08, 2.52, 0.06), 0.28, 0.22, 9);
  makeLimb(new THREE.Vector3(-0.08, 2.45, 0.06), new THREE.Vector3(0.04, 3.88, -0.04), 0.22, 0.15, 8);

  // 4 gnarled buttress roots hugging the mulch pit
  for (let r = 0; r < 4; r++) {
    const ang = r * (Math.PI * 0.5) + 0.35 + (deterministicHash(r, 401) - 0.5) * 0.22;
    makeLimb(
      new THREE.Vector3(Math.cos(ang) * 0.54, -0.08, Math.sin(ang) * 0.54),
      new THREE.Vector3(Math.cos(ang) * 0.15, 0.78, Math.sin(ang) * 0.15),
      0.135,
      0.085,
      6,
    );
  }

  // 5 spreading primary scaffold boughs + secondary forks + tertiary twigs
  const limbs: Array<{ from: [number, number, number]; to: [number, number, number]; rb: number; rt: number }> = [
    { from: [-0.04, 2.95, 0.02], to: [1.75, 4.78, 0.82], rb: 0.145, rt: 0.062 },
    { from: [-0.02, 3.08, 0.01], to: [-1.62, 4.88, 1.05], rb: 0.14, rt: 0.06 },
    { from: [0.02, 3.18, -0.03], to: [-1.22, 5.05, -1.62], rb: 0.135, rt: 0.058 },
    { from: [0.03, 3.35, -0.04], to: [1.32, 5.18, -1.35], rb: 0.13, rt: 0.055 },
    { from: [0.02, 3.65, -0.02], to: [0.18, 5.65, 0.35], rb: 0.125, rt: 0.052 },
  ];
  limbs.forEach((l, li) => {
    const a = new THREE.Vector3(...l.from);
    const b = new THREE.Vector3(...l.to);
    makeLimb(a, b, l.rb, l.rt, 7);

    const mid = a.clone().lerp(b, 0.58);
    const fork1 = b.clone().add(new THREE.Vector3(-l.to[2] * 0.38, 0.92, l.to[0] * 0.38));
    makeLimb(mid, fork1, l.rt * 1.15, l.rt * 0.52, 6);

    const fork2 = b.clone().add(new THREE.Vector3(l.to[2] * 0.28 + 0.2, 0.72, -l.to[0] * 0.28));
    makeLimb(b.clone().lerp(a, 0.18), fork2, l.rt * 0.95, l.rt * 0.44, 5);

    const twig = fork1.clone().add(new THREE.Vector3((deterministicHash(li, 409) - 0.5) * 0.8, 0.56, (deterministicHash(li, 419) - 0.5) * 0.8));
    makeLimb(fork1.clone().lerp(mid, 0.25), twig, l.rt * 0.58, l.rt * 0.28, 5);
  });

  return mergeNormalized(parts)!;
}

/**
 * Generates a contoured municipal limewash trunk collar hugging the gnarled lower Neem stem.
 */
function createShowcaseLimewashCollarGeometry(): THREE.BufferGeometry {
  const cyl = new THREE.CylinderGeometry(0.288, 0.445, 1.18, 14, 4, false);
  const pos = cyl.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // -0.59 .. +0.59
    const z = pos.getZ(i);
    const t = (y + 0.59) / 1.18;
    // Match gentle trunk lean toward (0.03, 0.96, -0.02) + organic root flare ribs
    const ang = Math.atan2(z, x);
    const rootRib = 1.0 + Math.pow(Math.max(0, 1 - t * 1.8), 2) * 0.14 * Math.cos(ang * 4);
    pos.setXYZ(i, x * rootRib + t * 0.024, y, z * rootRib - t * 0.016);
  }
  pos.needsUpdate = true;
  cyl.translate(0, 0.51, 0); // Spans y = -0.08 .. +1.10 m
  cyl.computeVertexNormals();
  ensureUv1(cyl);
  return cyl;
}

/**
 * Generates an airy, light-filtering Neem canopy from 84 curved 3D compound-leaf
 * branch cards clustered across 14 asymmetric sub-crowns around the scaffold boughs.
 * Zero icosahedron blobs!
 */
function createShowcaseNeemBranchCanopyGeometry(): THREE.BufferGeometry {
  const subCrowns: Array<[number, number, number, number, number]> = [
    [0.0, 5.95, 0.0, 2.25, 1.45],
    [1.75, 5.05, 0.82, 1.72, 1.18],
    [-1.62, 5.15, 1.05, 1.68, 1.18],
    [-1.22, 5.32, -1.62, 1.76, 1.22],
    [1.32, 5.42, -1.35, 1.68, 1.16],
    [0.65, 6.45, 0.45, 1.45, 1.05],
    [-0.78, 6.38, -0.35, 1.42, 1.05],
    [2.32, 4.68, -0.35, 1.28, 0.92],
    [-2.22, 4.80, -0.18, 1.26, 0.92],
    [0.12, 4.92, 1.92, 1.35, 0.95],
    [-0.18, 5.02, -2.12, 1.35, 0.95],
    [0.22, 6.88, -0.38, 1.12, 0.85],
    [0.95, 4.65, 1.45, 1.24, 0.88],
    [-1.05, 4.68, 1.42, 1.22, 0.88],
  ];

  // Curved 2-segment arched fan template (4 triangles per card = 336 tris per tree total!)
  const makeCurvedCard = (w: number, h: number): THREE.BufferGeometry => {
    const geo = new THREE.PlaneGeometry(w, h, 2, 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const u = x / w;
      const v = y / h;
      const cup = -((u * u) * 0.22 + (v * v) * 0.18);
      pos.setZ(i, cup);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    ensureUv1(geo);
    return geo;
  };

  const parts: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posV = new THREE.Vector3();
  const sclV = new THREE.Vector3(1, 1, 1);

  subCrowns.forEach(([cx, cy, cz, rx, ry], ci) => {
    const cardsInZone = ci < 5 ? 8 : 5;
    for (let k = 0; k < cardsInZone; k++) {
      const seed = ci * 31 + k * 7;
      const phi = deterministicHash(seed, 421) * Math.PI * 2;
      const cosT = (deterministicHash(seed, 431) - 0.35) * 1.4;
      const rFrac = 0.25 + deterministicHash(seed, 433) * 0.72;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));

      const px = cx + Math.cos(phi) * sinT * rx * rFrac;
      const py = cy + cosT * ry * rFrac;
      const pz = cz + Math.sin(phi) * sinT * rx * rFrac;

      const cardW = 1.18 + deterministicHash(seed, 439) * 0.56;
      const cardH = 1.12 + deterministicHash(seed, 443) * 0.52;
      const card = makeCurvedCard(cardW, cardH);

      // Angle outward + tilted pitch/roll so foliage catches sunlight from above and sides
      const outYaw = Math.atan2(px, pz) + (deterministicHash(seed, 449) - 0.5) * 1.3;
      const pitch = -0.35 - deterministicHash(seed, 457) * 0.95;
      const roll = (deterministicHash(seed, 461) - 0.5) * 0.9;
      euler.set(pitch, outYaw, roll);
      q.setFromEuler(euler);
      posV.set(px, py, pz);
      mat4.compose(posV, q, sclV);
      card.applyMatrix4(mat4);
      parts.push(card);
    }
  });

  return mergeNormalized(parts)!;
}

/**
 * Generates an arched, ringed coastal Date Palm (*Phoenix dactylifera*) trunk
 * with diamond leaf-scar swells and uv1 AO support (local y = -0.14 .. 7.35 m).
 */
function createShowcasePalmTrunkGeometry(): THREE.BufferGeometry {
  const segs = 18;
  const radSegs = 11;
  const totalH = 7.45;
  const baseY = -0.14;
  const positions: number[] = [];
  const uvs: number[] = [];

  const centerAt = (t: number) => ({
    x: Math.sin(t * Math.PI * 0.72) * 0.72,
    y: baseY + t * (totalH - baseY),
    z: t * t * 0.30,
  });

  const radiusAt = (t: number) => {
    const flare = Math.pow(Math.max(0, 1 - t * 4.2), 2) * 0.14;
    const crownBulb = Math.exp(-Math.pow((t - 0.95) / 0.055, 2)) * 0.085;
    const ring = 1 + Math.sin(t * Math.PI * 2 * 18) * 0.055;
    return (0.29 - t * 0.12 + flare + crownBulb) * ring;
  };

  const ringPts: Array<Array<[number, number, number]>> = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const c = centerAt(t);
    const r = radiusAt(t);
    const row: Array<[number, number, number]> = [];
    for (let k = 0; k <= radSegs; k++) {
      const ang = (k / radSegs) * Math.PI * 2;
      row.push([c.x + Math.cos(ang) * r, c.y, c.z + Math.sin(ang) * r]);
    }
    ringPts.push(row);
  }

  for (let s = 0; s < segs; s++) {
    const v0 = (s / segs) * 2.6;
    const v1 = ((s + 1) / segs) * 2.6;
    for (let k = 0; k < radSegs; k++) {
      const u0 = k / radSegs;
      const u1 = (k + 1) / radSegs;
      const a = ringPts[s][k];
      const b = ringPts[s][k + 1];
      const c = ringPts[s + 1][k];
      const d = ringPts[s + 1][k + 1];
      positions.push(...a, ...c, ...b, ...b, ...c, ...d);
      uvs.push(u0, v0, u0, v1, u1, v0, u1, v0, u0, v1, u1, v1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs.slice(), 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Fibrous woven Date Palm crown petiole-boot collar sitting immediately under the living fronds.
 */
function createShowcasePalmCrownSkirtGeometry(): THREE.BufferGeometry {
  const apexX = Math.sin(Math.PI * 0.72) * 0.72;
  const apexY = 7.12;
  const apexZ = 0.30;
  const parts: THREE.BufferGeometry[] = [];

  const mainCollar = new THREE.CylinderGeometry(0.42, 0.24, 0.84, 12, 2);
  mainCollar.translate(apexX, apexY - 0.14, apexZ);
  ensureUv1(mainCollar);
  parts.push(mainCollar);

  // Stubby cut petiole boots radiating below crown
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + 0.2;
    const boot = new THREE.BoxGeometry(0.14, 0.42, 0.22);
    boot.rotateX(0.65);
    boot.rotateY(ang);
    boot.translate(
      apexX + Math.sin(ang) * 0.30,
      apexY - 0.26,
      apexZ + Math.cos(ang) * 0.30,
    );
    ensureUv1(boot);
    parts.push(boot);
  }
  return mergeNormalized(parts)!;
}

/**
 * Generates a rich 3-tier crown of 22 multi-segment arching pinnate fronds (including 4 upright center spears).
 */
function createShowcasePalmCrownGeometry(): THREE.BufferGeometry {
  const apex = new THREE.Vector3(Math.sin(Math.PI * 0.72) * 0.72, 7.22, 0.30);
  const parts: THREE.BufferGeometry[] = [];
  const tiers: Array<{ count: number; len: number; width: number; rise: number; droop: number; yawOff: number }> = [
    { count: 4, len: 2.35, width: 0.92, rise: 1.95, droop: 0.15, yawOff: 0.25 },
    { count: 8, len: 3.25, width: 1.18, rise: 1.38, droop: 0.55, yawOff: 0.05 },
    { count: 10, len: 3.85, width: 1.32, rise: 0.56, droop: 1.65, yawOff: 0.42 },
  ];

  tiers.forEach((tier, ti) => {
    for (let f = 0; f < tier.count; f++) {
      const yaw = (f / tier.count) * Math.PI * 2 + tier.yawOff + (deterministicHash(ti * 19 + f, 881) - 0.5) * 0.18;
      const segs = 6;
      const positions: number[] = [];
      const uvs: number[] = [];
      const cosA = Math.cos(yaw);
      const sinA = Math.sin(yaw);

      const ptAt = (t: number, lateral: number): [number, number, number] => {
        const dist = t * tier.len;
        const yArc = Math.sin(t * Math.PI * 0.72) * tier.rise - t * t * tier.droop;
        const vDrop = Math.abs(lateral) * 0.17;
        return [
          apex.x + cosA * dist - sinA * lateral,
          apex.y + yArc - vDrop,
          apex.z + sinA * dist + cosA * lateral,
        ];
      };

      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const hw = tier.width * 0.5;
        const l0 = ptAt(t0, -hw);
        const m0 = ptAt(t0, 0);
        const r0 = ptAt(t0, hw);
        const l1 = ptAt(t1, -hw);
        const m1 = ptAt(t1, 0);
        const r1 = ptAt(t1, hw);
        positions.push(
          ...l0, ...m0, ...l1, ...m0, ...m1, ...l1,
          ...m0, ...r0, ...m1, ...r0, ...r1, ...m1,
        );
        uvs.push(
          0, t0, 0.5, t0, 0, t1, 0.5, t0, 0.5, t1, 0, t1,
          0.5, t0, 1, t0, 0.5, t1, 1, t0, 1, t1, 0.5, t1,
        );
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs.slice(), 2));
      g.computeVertexNormals();
      parts.push(g);
    }
  });

  return mergeNormalized(parts)!;
}

/**
 * Generates an organic crown of crossed alpha-tested leaf-sprig / blossom cards
 * emerging around a shrub mound (breaks up smooth silhouette of hedges & Ixora beds).
 */
function createShrubSprigHaloGeometry(elongated: boolean, seed: number): THREE.BufferGeometry {
  const count = elongated ? 14 : 12;
  const rx = elongated ? 1.35 : 0.92;
  const rz = elongated ? 0.68 : 0.84;
  const parts: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posV = new THREE.Vector3();
  const sclV = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < count; i++) {
    const u = (i / count) * Math.PI * 2 + deterministicHash(i, seed) * 0.4;
    const radF = i < 4 ? 0.35 : 0.78;
    const px = Math.cos(u) * rx * radF;
    const pz = Math.sin(u) * rz * radF;
    const py = i < 4 ? 0.52 + deterministicHash(i, seed + 5) * 0.16 : 0.36 + deterministicHash(i, seed + 7) * 0.14;
    const card = new THREE.PlaneGeometry(0.68, 0.56);
    ensureUv1(card);
    euler.set(
      (deterministicHash(i, seed + 13) - 0.5) * 0.55 - 0.18,
      u + deterministicHash(i, seed + 17) * 0.8,
      (deterministicHash(i, seed + 19) - 0.5) * 0.35,
    );
    q.setFromEuler(euler);
    posV.set(px, py, pz);
    mat4.compose(posV, q, sclV);
    card.applyMatrix4(mat4);
    parts.push(card);
  }
  return mergeNormalized(parts)!;
}

/**
 * Generates an upright 12-sided brick tree-pit collar surrounding a tree mulch basin.
 */
function createTreePitKerbRingGeometry(innerR: number, outerR: number, bottomY: number, topY: number): THREE.BufferGeometry {
  const segs = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const uvScale = 0.85;
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number], uva: [number, number], uvb: [number, number], uvc: [number, number]) => {
    positions.push(...a, ...b, ...c);
    uvs.push(...uva, ...uvb, ...uvc);
  };
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const to0: [number, number, number] = [c0 * outerR, topY, s0 * outerR];
    const to1: [number, number, number] = [c1 * outerR, topY, s1 * outerR];
    const ti0: [number, number, number] = [c0 * innerR, topY, s0 * innerR];
    const ti1: [number, number, number] = [c1 * innerR, topY, s1 * innerR];
    const bo0: [number, number, number] = [c0 * outerR, bottomY, s0 * outerR];
    const bo1: [number, number, number] = [c1 * outerR, bottomY, s1 * outerR];
    const bi0: [number, number, number] = [c0 * innerR, bottomY, s0 * innerR];
    const bi1: [number, number, number] = [c1 * innerR, bottomY, s1 * innerR];

    pushTri(to0, ti0, to1, [c0, s0], [c0 * 0.8, s0 * 0.8], [c1, s1]);
    pushTri(to1, ti0, ti1, [c1, s1], [c0 * 0.8, s0 * 0.8], [c1 * 0.8, s1 * 0.8]);
    pushTri(bo0, to0, bo1, [i * uvScale, 0], [i * uvScale, (topY - bottomY) * uvScale], [(i + 1) * uvScale, 0]);
    pushTri(to0, to1, bo1, [i * uvScale, (topY - bottomY) * uvScale], [(i + 1) * uvScale, (topY - bottomY) * uvScale], [(i + 1) * uvScale, 0]);
    pushTri(bi0, bi1, ti0, [i * uvScale, 0], [(i + 1) * uvScale, 0], [i * uvScale, (topY - bottomY) * uvScale]);
    pushTri(ti0, bi1, ti1, [i * uvScale, (topY - bottomY) * uvScale], [(i + 1) * uvScale, 0], [(i + 1) * uvScale, (topY - bottomY) * uvScale]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs.slice(), 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Richer 4-plane intersecting grass tuft cluster with slight curved fanout.
 */
function createShowcaseGrassTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.PlaneGeometry(0.50, 0.28);
    p.translate(0, 0.11, 0);
    p.rotateX((i % 2 === 0 ? 1 : -1) * 0.14);
    p.rotateY((i / 4) * Math.PI + 0.18);
    ensureUv1(p);
    parts.push(p);
  }
  return mergeNormalized(parts)!;
}

/**
 * Phase A of Stage 5 Botanicals:
 * Builds showcase Neem trees (furrowed bark + sculpted root-flared limewash collars +
 * 84-card airy compound-leaf branch crowns + brick tree-pit collars + mulch basins)
 * and Coastal Date Palms (ringed diamond-scar trunks + fibrous crown skirts +
 * 22-frond multi-tier arching crowns).
 */
export function buildShowcaseTreesAndPalms(
  group: THREE.Group,
  sitePlan: JahangirParkSitePlan,
  isClearOfProtected: (pt: LocalPoint2D, mAviary: number, mAmphi: number, mNotch: number) => boolean,
  placedAssets: BotanicalPlacedPoint[],
  landscapeAssets: BotanicalLandscapePoint[],
  ctx: BotanicalBuildContext,
): BotanicalTreeResult {
  const { parkMats, castShadows, trackGeo, uniqueName } = ctx;
  const wallRing = sitePlan.wallRing;
  const frame = sitePlan.parkFrame;
  const halfU = frame.widthU * 0.46;
  const halfV = frame.depthV * 0.46;
  const cosY = Math.cos(frame.yawRadians);
  const sinY = Math.sin(frame.yawRadians);

  const treePositions: Array<{ x: number; z: number; scale: number; rot: number; limewashed: boolean }> = [];
  const palmPositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];

  for (let i = 0; i < 240; i++) {
    if (treePositions.length >= 42) break;
    const u = (deterministicHash(i, 71) - 0.5) * 2 * halfU;
    const v = (deterministicHash(i, 73) - 0.5) * 2 * halfV;
    const wx = frame.centerX + u * cosY + v * sinY;
    const wz = frame.centerZ - u * sinY + v * cosY;
    const pt = { x: wx, z: wz };

    if (!pointInPolygonXZ(pt, wallRing)) continue;
    if (distPointToRingXZ(pt, wallRing) < 5.0) continue;
    if (Math.hypot(wx - sitePlan.mackenzieCenter.x, wz - sitePlan.mackenzieCenter.z) < 16.5) continue;
    if (!isClearOfProtected(pt, 6.2, 5.8, 6.0)) continue;

    let blockedByPath = false;
    for (const p of sitePlan.paths) {
      if (distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 2.2) {
        blockedByPath = true;
        break;
      }
    }
    if (blockedByPath) continue;
    if (sitePlan.gates.some((g) => Math.hypot(wx - g.center.x, wz - g.center.z) < 9.5)) continue;
    if (treePositions.some((tp) => Math.hypot(wx - tp.x, wz - tp.z) < 10.6)) continue;

    treePositions.push({
      x: wx,
      z: wz,
      scale: 0.84 + deterministicHash(i, 79) * 0.44,
      rot: deterministicHash(i, 83) * Math.PI * 2,
      limewashed: deterministicHash(i, 131) < 0.78,
    });
    placedAssets.push({ name: `jehangir_tree_${treePositions.length - 1}`, x: wx, z: wz, kind: 'tree' });
  }

  for (let i = 0; i < 280; i++) {
    if (palmPositions.length >= 20) break;
    const u = (deterministicHash(i, 173) - 0.5) * 2 * halfU;
    const v = (deterministicHash(i, 179) - 0.5) * 2 * halfV;
    const wx = frame.centerX + u * cosY + v * sinY;
    const wz = frame.centerZ - u * sinY + v * cosY;
    const pt = { x: wx, z: wz };

    if (!pointInPolygonXZ(pt, wallRing)) continue;
    if (distPointToRingXZ(pt, wallRing) < 4.5) continue;
    if (Math.hypot(wx - sitePlan.mackenzieCenter.x, wz - sitePlan.mackenzieCenter.z) < 15.5) continue;
    if (!isClearOfProtected(pt, 5.4, 4.8, 5.4)) continue;

    let blockedByPath = false;
    for (const p of sitePlan.paths) {
      if (distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + 1.85) {
        blockedByPath = true;
        break;
      }
    }
    if (blockedByPath) continue;
    if (sitePlan.gates.some((g) => Math.hypot(wx - g.center.x, wz - g.center.z) < 7.8)) continue;
    if (treePositions.some((tp) => Math.hypot(wx - tp.x, wz - tp.z) < 6.0)) continue;
    if (palmPositions.some((pp) => Math.hypot(wx - pp.x, wz - pp.z) < 5.6)) continue;

    palmPositions.push({
      x: wx,
      z: wz,
      scale: 0.78 + deterministicHash(i, 191) * 0.48,
      rot: deterministicHash(i, 197) * Math.PI * 2,
    });
    landscapeAssets.push({ name: `jehangir_palm_${palmPositions.length - 1}`, x: wx, z: wz, kind: 'palm' });
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let limewashTreeCount = 0;

  if (treePositions.length > 0) {
    const trunkGeo = trackGeo(createShowcaseNeemTrunkGeometry());
    const canopyGeo = trackGeo(createShowcaseNeemBranchCanopyGeometry());
    const trunkInst = new THREE.InstancedMesh(trunkGeo, parkMats.neemBark, treePositions.length);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, parkMats.neemBranchCard, treePositions.length);
    trunkInst.name = 'jehangir_tree_trunks';
    canopyInst.name = 'jehangir_tree_canopies';
    trunkInst.castShadow = castShadows;
    trunkInst.receiveShadow = true;
    canopyInst.castShadow = castShadows;
    canopyInst.receiveShadow = true;

    const limewashMats: THREE.Matrix4[] = [];
    treePositions.forEach((tp, idx) => {
      const sx = tp.scale * (0.94 + deterministicHash(idx, 107) * 0.14);
      const sz = tp.scale * (0.94 + deterministicHash(idx, 109) * 0.14);
      dummy.position.set(tp.x, 0.2, tp.z);
      dummy.rotation.set(0, tp.rot, 0);
      dummy.scale.set(sx, tp.scale, sz);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      canopyInst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.26 + deterministicHash(idx, 97) * 0.04, 0.16, 0.80 + deterministicHash(idx, 101) * 0.20);
      canopyInst.setColorAt(idx, tint);

      if (tp.limewashed) limewashMats.push(dummy.matrix.clone());
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    canopyInst.computeBoundingSphere();
    group.add(trunkInst, canopyInst);

    if (limewashMats.length > 0) {
      limewashTreeCount = limewashMats.length;
      const lwGeo = trackGeo(createShowcaseLimewashCollarGeometry());
      const lwInst = new THREE.InstancedMesh(lwGeo, parkMats.limewashBark, limewashMats.length);
      lwInst.name = uniqueName('jehangir_tree_limewash_collars');
      lwInst.castShadow = castShadows;
      lwInst.receiveShadow = true;
      limewashMats.forEach((m, i) => lwInst.setMatrixAt(i, m));
      lwInst.instanceMatrix.needsUpdate = true;
      lwInst.computeBoundingSphere();
      group.add(lwInst);
    }
  }

  if (palmPositions.length > 0) {
    const pTrunkGeo = trackGeo(createShowcasePalmTrunkGeometry());
    const pSkirtGeo = trackGeo(createShowcasePalmCrownSkirtGeometry());
    const pCrownGeo = trackGeo(createShowcasePalmCrownGeometry());
    const pTrunkInst = new THREE.InstancedMesh(pTrunkGeo, parkMats.palmBark, palmPositions.length);
    const pSkirtInst = new THREE.InstancedMesh(pSkirtGeo, parkMats.palmCrownSkirt, palmPositions.length);
    const pCrownInst = new THREE.InstancedMesh(pCrownGeo, parkMats.palmFrond, palmPositions.length);
    pTrunkInst.name = uniqueName('jehangir_palm_trunks');
    pSkirtInst.name = uniqueName('jehangir_palm_crown_skirts');
    pCrownInst.name = uniqueName('jehangir_palm_crowns');
    pTrunkInst.castShadow = castShadows;
    pTrunkInst.receiveShadow = true;
    pSkirtInst.castShadow = castShadows;
    pSkirtInst.receiveShadow = true;
    pCrownInst.castShadow = castShadows;
    pCrownInst.receiveShadow = true;
    palmPositions.forEach((pp, idx) => {
      dummy.position.set(pp.x, 0.2, pp.z);
      dummy.rotation.set(0, pp.rot, 0);
      dummy.scale.set(pp.scale * 0.96, pp.scale, pp.scale * 0.96);
      dummy.updateMatrix();
      pTrunkInst.setMatrixAt(idx, dummy.matrix);
      pSkirtInst.setMatrixAt(idx, dummy.matrix);
      pCrownInst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.25 + deterministicHash(idx, 211) * 0.04, 0.14, 0.84 + deterministicHash(idx, 223) * 0.16);
      pCrownInst.setColorAt(idx, tint);
    });
    pTrunkInst.instanceMatrix.needsUpdate = true;
    pSkirtInst.instanceMatrix.needsUpdate = true;
    pCrownInst.instanceMatrix.needsUpdate = true;
    if (pCrownInst.instanceColor) pCrownInst.instanceColor.needsUpdate = true;
    pTrunkInst.computeBoundingSphere();
    pSkirtInst.computeBoundingSphere();
    pCrownInst.computeBoundingSphere();
    group.add(pTrunkInst, pSkirtInst, pCrownInst);
  }

  // Terracotta brick tree-pit collars + dark organic mulch rings grounding every tree & palm
  const mulchPoints: Array<{ x: number; z: number; rScale: number }> = [
    ...treePositions.map((tp) => ({ x: tp.x, z: tp.z, rScale: 1.05 * tp.scale })),
    ...palmPositions.map((pp) => ({ x: pp.x, z: pp.z, rScale: 0.72 * pp.scale })),
  ];
  if (mulchPoints.length > 0) {
    const mulchGeo = trackGeo(new THREE.CylinderGeometry(1.32, 1.44, 0.036, 14));
    ensureUv1(mulchGeo);
    const kerbGeo = trackGeo(createTreePitKerbRingGeometry(1.34, 1.50, -0.04, 0.045));
    const mulchInst = new THREE.InstancedMesh(mulchGeo, parkMats.treeMulchSoil, mulchPoints.length);
    const kerbInst = new THREE.InstancedMesh(kerbGeo, parkMats.paverBorder, mulchPoints.length);
    mulchInst.name = uniqueName('jehangir_tree_mulch_rings');
    kerbInst.name = uniqueName('jehangir_tree_pit_kerbs');
    mulchInst.receiveShadow = true;
    kerbInst.receiveShadow = true;
    mulchPoints.forEach((mp, idx) => {
      dummy.position.set(mp.x, 0.206, mp.z);
      dummy.rotation.set(0, deterministicHash(idx, 313) * Math.PI * 2, 0);
      dummy.scale.set(mp.rScale, 1, mp.rScale);
      dummy.updateMatrix();
      mulchInst.setMatrixAt(idx, dummy.matrix);
      kerbInst.setMatrixAt(idx, dummy.matrix);
      landscapeAssets.push({ name: `jehangir_mulch_${idx}`, x: mp.x, z: mp.z, kind: 'mulch' });
    });
    mulchInst.instanceMatrix.needsUpdate = true;
    kerbInst.instanceMatrix.needsUpdate = true;
    mulchInst.computeBoundingSphere();
    kerbInst.computeBoundingSphere();
    group.add(mulchInst, kerbInst);
  }

  return { treePositions, palmPositions, mulchPoints, limewashTreeCount };
}

/**
 * Phase B of Stage 5 Botanicals:
 * Builds clipped hedges + protruding leafy sprig cards, coral-red Ixora flower beds +
 * scarlet blossom umbel cards, and denser 4-plane Bermuda grass tufts around tree pits & kerbs.
 */
export function buildShowcaseShrubsAndTufts(
  group: THREE.Group,
  sitePlan: JahangirParkSitePlan,
  treeResult: BotanicalTreeResult,
  benchPoints: readonly LocalPoint2D[],
  lampPoints: readonly LocalPoint2D[],
  isClearOfProtected: (pt: LocalPoint2D, mAviary: number, mAmphi: number, mNotch: number) => boolean,
  landscapeAssets: BotanicalLandscapePoint[],
  ctx: BotanicalBuildContext,
): {
  hedgeCount: number;
  ixoraBedCount: number;
  grassTuftCount: number;
  cameraPresets: JahangirParkCameraPreset[];
} {
  const { parkMats, castShadows, trackGeo, uniqueName, createShrubGeo } = ctx;
  const { treePositions, palmPositions, mulchPoints } = treeResult;
  const wallRing = sitePlan.wallRing;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const hedgeTransforms: Array<{ x: number; z: number; yaw: number; sx: number; sy: number; sz: number }> = [];
  const ixoraTransforms: Array<{ x: number; z: number; yaw: number; sx: number; sy: number; sz: number }> = [];
  const tuftTransforms: Array<{ x: number; z: number; yaw: number; s: number }> = [];

  const isPlantClear = (pt: LocalPoint2D, pathMargin: number, propMargin: number): boolean => {
    if (!pointInPolygonXZ(pt, wallRing)) return false;
    if (distPointToRingXZ(pt, wallRing) < 0.65) return false;
    if (Math.hypot(pt.x - sitePlan.mackenzieCenter.x, pt.z - sitePlan.mackenzieCenter.z) < 13.4) return false;
    if (!isClearOfProtected(pt, 1.5, 1.2, 2.1)) return false;
    if (sitePlan.gates.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 5.8)) return false;
    for (const p of sitePlan.paths) {
      if (distPointToPolylineXZ(pt, p.points) < p.width * 0.5 + pathMargin) return false;
    }
    if (benchPoints.some((bp) => Math.hypot(pt.x - bp.x, pt.z - bp.z) < propMargin)) return false;
    if (lampPoints.some((lp) => Math.hypot(pt.x - lp.x, pt.z - lp.z) < propMargin * 0.85)) return false;
    if (treePositions.some((tp) => Math.hypot(pt.x - tp.x, pt.z - tp.z) < 1.9)) return false;
    if (palmPositions.some((pp) => Math.hypot(pt.x - pp.x, pt.z - pp.z) < 1.5)) return false;
    return true;
  };

  // Perimeter planting bed hedges & coral-red Ixora clusters along inner wall border
  const perimBedRing = insetPolygonRingXZ(wallRing, 0.88);
  for (let i = 0; i < perimBedRing.length; i++) {
    const a = perimBedRing[i];
    const b = perimBedRing[(i + 1) % perimBedRing.length];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 4.0) continue;
    const yaw = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI * 0.5;
    const step = 4.6;
    const count = Math.floor(segLen / step);
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;
      const hRoll = deterministicHash(i * 41 + k * 7, 503);
      if (hRoll > 0.72) continue;
      if (!isPlantClear({ x: px, z: pz }, 0.9, 1.6)) continue;

      if (hRoll < 0.42 && hedgeTransforms.length < 48) {
        hedgeTransforms.push({
          x: px,
          z: pz,
          yaw: yaw + (deterministicHash(i * 19 + k, 509) - 0.5) * 0.22,
          sx: 0.95 + deterministicHash(i * 23 + k, 521) * 0.45,
          sy: 0.85 + deterministicHash(i * 29 + k, 523) * 0.45,
          sz: 0.78 + deterministicHash(i * 31 + k, 541) * 0.28,
        });
        landscapeAssets.push({ name: `jehangir_hedge_${hedgeTransforms.length - 1}`, x: px, z: pz, kind: 'hedge' });
      } else if (ixoraTransforms.length < 34) {
        ixoraTransforms.push({
          x: px,
          z: pz,
          yaw: deterministicHash(i * 37 + k, 547) * Math.PI * 2,
          sx: 0.85 + deterministicHash(i * 43 + k, 557) * 0.4,
          sy: 0.82 + deterministicHash(i * 47 + k, 563) * 0.36,
          sz: 0.85 + deterministicHash(i * 53 + k, 569) * 0.38,
        });
        landscapeAssets.push({ name: `jehangir_ixora_${ixoraTransforms.length - 1}`, x: px, z: pz, kind: 'ixora' });
      }
    }
  }

  // Selective Ixora flower beds & low hedges softening interior walkway margins
  const bedHostPaths = sitePlan.paths.filter(
    (p) =>
      p.id === 'jp_path_central_ring' ||
      p.id === 'jp_path_amphi_promenade' ||
      p.id === 'jp_path_main_gate',
  );
  for (const p of bedHostPaths) {
    for (let i = 0; i < p.points.length - 1; i++) {
      const a = p.points[i];
      const b = p.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 6.0) continue;
      const nx = -(b.z - a.z) / segLen;
      const nz = (b.x - a.x) / segLen;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI * 0.5;
      const steps = Math.max(1, Math.floor(segLen / 11));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const side = (s + i) % 2 === 0 ? 1 : -1;
        const off = p.width * 0.5 + 1.35;
        const px = a.x + (b.x - a.x) * t + nx * side * off;
        const pz = a.z + (b.z - a.z) * t + nz * side * off;
        if (!isPlantClear({ x: px, z: pz }, 1.05, 1.85)) continue;
        if ((i + s) % 3 === 0 && hedgeTransforms.length < 64) {
          hedgeTransforms.push({
            x: px,
            z: pz,
            yaw,
            sx: 0.9 + deterministicHash(s * 17 + i, 601) * 0.35,
            sy: 0.72 + deterministicHash(s * 19 + i, 607) * 0.28,
            sz: 0.75,
          });
          landscapeAssets.push({ name: `jehangir_hedge_${hedgeTransforms.length - 1}`, x: px, z: pz, kind: 'hedge' });
        } else if (ixoraTransforms.length < 48) {
          ixoraTransforms.push({
            x: px,
            z: pz,
            yaw: deterministicHash(s * 23 + i, 613) * Math.PI * 2,
            sx: 0.92 + deterministicHash(s * 29 + i, 617) * 0.38,
            sy: 0.78 + deterministicHash(s * 31 + i, 619) * 0.28,
            sz: 0.88 + deterministicHash(s * 37 + i, 631) * 0.32,
          });
          landscapeAssets.push({ name: `jehangir_ixora_${ixoraTransforms.length - 1}`, x: px, z: pz, kind: 'ixora' });
        }
      }
    }
  }

  if (hedgeTransforms.length > 0) {
    const hedgeGeo = trackGeo(createShrubGeo(true, 709));
    ensureUv1(hedgeGeo);
    const sprigGeo = trackGeo(createShrubSprigHaloGeometry(true, 719));
    const hInst = new THREE.InstancedMesh(hedgeGeo, parkMats.hedgeFoliage, hedgeTransforms.length);
    const hsInst = new THREE.InstancedMesh(sprigGeo, parkMats.hedgeSprigCard, hedgeTransforms.length);
    hInst.name = uniqueName('jehangir_hedges');
    hsInst.name = uniqueName('jehangir_hedge_sprig_cards');
    hInst.castShadow = castShadows;
    hInst.receiveShadow = true;
    hsInst.castShadow = false;
    hsInst.receiveShadow = true;
    hedgeTransforms.forEach((ht, idx) => {
      dummy.position.set(ht.x, 0.19, ht.z);
      dummy.rotation.set(0, ht.yaw, 0);
      dummy.scale.set(ht.sx, ht.sy, ht.sz);
      dummy.updateMatrix();
      hInst.setMatrixAt(idx, dummy.matrix);
      hsInst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.25 + deterministicHash(idx, 641) * 0.04, 0.14, 0.84 + deterministicHash(idx, 643) * 0.18);
      hInst.setColorAt(idx, tint);
      hsInst.setColorAt(idx, tint);
    });
    hInst.instanceMatrix.needsUpdate = true;
    hsInst.instanceMatrix.needsUpdate = true;
    if (hInst.instanceColor) hInst.instanceColor.needsUpdate = true;
    if (hsInst.instanceColor) hsInst.instanceColor.needsUpdate = true;
    hInst.computeBoundingSphere();
    hsInst.computeBoundingSphere();
    group.add(hInst, hsInst);
  }

  if (ixoraTransforms.length > 0) {
    const ixoraGeo = trackGeo(createShrubGeo(false, 751));
    ensureUv1(ixoraGeo);
    const blossomGeo = trackGeo(createShrubSprigHaloGeometry(false, 761));
    const iInst = new THREE.InstancedMesh(ixoraGeo, parkMats.ixoraFlowerBed, ixoraTransforms.length);
    const ibInst = new THREE.InstancedMesh(blossomGeo, parkMats.ixoraBlossomCard, ixoraTransforms.length);
    iInst.name = uniqueName('jehangir_ixora_beds');
    ibInst.name = uniqueName('jehangir_ixora_blossom_cards');
    iInst.castShadow = false;
    iInst.receiveShadow = true;
    ibInst.castShadow = false;
    ibInst.receiveShadow = true;
    ixoraTransforms.forEach((it, idx) => {
      dummy.position.set(it.x, 0.19, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      iInst.setMatrixAt(idx, dummy.matrix);
      ibInst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.0 + deterministicHash(idx, 647) * 0.04, 0.06, 0.88 + deterministicHash(idx, 653) * 0.16);
      iInst.setColorAt(idx, tint);
      ibInst.setColorAt(idx, tint);
    });
    iInst.instanceMatrix.needsUpdate = true;
    ibInst.instanceMatrix.needsUpdate = true;
    if (iInst.instanceColor) iInst.instanceColor.needsUpdate = true;
    if (ibInst.instanceColor) ibInst.instanceColor.needsUpdate = true;
    iInst.computeBoundingSphere();
    ibInst.computeBoundingSphere();
    group.add(iInst, ibInst);
  }

  // Alpha-tested 4-plane grass tuft clusters around tree-pit kerbs and beds
  mulchPoints.forEach((mp, idx) => {
    const nTufts = 3 + (idx % 2);
    for (let k = 0; k < nTufts; k++) {
      if (tuftTransforms.length >= 210) break;
      const ang = deterministicHash(idx * 13 + k, 701) * Math.PI * 2;
      const r = 1.54 * mp.rScale + deterministicHash(idx * 17 + k, 709) * 0.48;
      const tx = mp.x + Math.cos(ang) * r;
      const tz = mp.z + Math.sin(ang) * r;
      if (!pointInPolygonXZ({ x: tx, z: tz }, wallRing)) continue;
      if (!isClearOfProtected({ x: tx, z: tz }, 0.8, 0.8, 1.0)) continue;
      if (sitePlan.paths.some((p) => distPointToPolylineXZ({ x: tx, z: tz }, p.points) < p.width * 0.5 + 0.42)) {
        continue;
      }
      tuftTransforms.push({
        x: tx,
        z: tz,
        yaw: deterministicHash(idx * 23 + k, 719) * Math.PI * 2,
        s: 0.78 + deterministicHash(idx * 29 + k, 727) * 0.55,
      });
      landscapeAssets.push({ name: `jehangir_tuft_${tuftTransforms.length - 1}`, x: tx, z: tz, kind: 'tuft' });
    }
  });

  if (tuftTransforms.length > 0) {
    const tuftGeo = trackGeo(createShowcaseGrassTuftGeometry());
    const tInst = new THREE.InstancedMesh(tuftGeo, parkMats.grassTuft, tuftTransforms.length);
    tInst.name = uniqueName('jehangir_grass_tufts');
    tInst.castShadow = false;
    tInst.receiveShadow = true;
    tuftTransforms.forEach((tt, idx) => {
      dummy.position.set(tt.x, 0.2, tt.z);
      dummy.rotation.set(0, tt.yaw, 0);
      dummy.scale.set(tt.s, tt.s, tt.s);
      dummy.updateMatrix();
      tInst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.24 + deterministicHash(idx, 733) * 0.05, 0.14, 0.8 + deterministicHash(idx, 739) * 0.22);
      tInst.setColorAt(idx, tint);
    });
    tInst.instanceMatrix.needsUpdate = true;
    if (tInst.instanceColor) tInst.instanceColor.needsUpdate = true;
    tInst.computeBoundingSphere();
    group.add(tInst);
  }

  // ---------------------------------------------------------------------------
  // 5 Close-Up Stage 5 Botanical Inspection Camera Presets
  // ---------------------------------------------------------------------------
  const heroTree = treePositions.find((t) => t.limewashed) ?? treePositions[0] ?? { x: sitePlan.parkFrame.centerX, z: sitePlan.parkFrame.centerZ, scale: 1 };
  const heroPalm = palmPositions[0] ?? { x: sitePlan.parkFrame.centerX - 18, z: sitePlan.parkFrame.centerZ, scale: 1 };
  const heroIxora = ixoraTransforms[0] ?? { x: sitePlan.parkFrame.centerX + 16, z: sitePlan.parkFrame.centerZ + 6 };

  const cameraPresets: JahangirParkCameraPreset[] = [
    {
      id: 'botanicals_neem_canopy',
      label: 'Botanicals — Neem Branch-Card Canopy',
      position: [heroTree.x + 11.5, 4.4, heroTree.z + 11.5],
      target: [heroTree.x, 5.1, heroTree.z],
      fov: 48,
      notes: 'Inspects airy multi-layered compound-leaf Neem branch cards & gnarled forked scaffold boughs against the sky.',
    },
    {
      id: 'botanicals_limewash_root_flare',
      label: 'Botanicals — Limewashed Root Flare & Pit',
      position: [heroTree.x + 4.4, 1.45, heroTree.z + 4.4],
      target: [heroTree.x, 0.72, heroTree.z],
      fov: 44,
      notes: 'Close-up on furrowed Neem bark, contoured whitewashed lower collar, terracotta brick tree-pit collar & grass tufts.',
    },
    {
      id: 'botanicals_date_palm_crown',
      label: 'Botanicals — Coastal Date Palm Crown',
      position: [heroPalm.x + 10.2, 7.6, heroPalm.z + 10.2],
      target: [heroPalm.x, 6.9, heroPalm.z],
      fov: 48,
      notes: 'Inspects diamond-scar curved Date Palm trunk, woven petiole skirt collar & 22 arching V-folded pinnate fronds.',
    },
    {
      id: 'botanicals_hedge_ixora_border',
      label: 'Botanicals — Clipped Hedge & Ixora Beds',
      position: [heroIxora.x + 4.6, 1.55, heroIxora.z + 4.6],
      target: [heroIxora.x, 0.45, heroIxora.z],
      fov: 44,
      notes: 'Eye-level check of clipped leafy hedge sprig cards & scarlet coral Ixora blossom corymb clusters.',
    },
    {
      id: 'botanicals_park_grove_overview',
      label: 'Botanicals — Full Park Canopy Grove',
      position: [sitePlan.parkFrame.centerX + 82, 52, sitePlan.parkFrame.centerZ + 78],
      target: [sitePlan.parkFrame.centerX, 2.2, sitePlan.parkFrame.centerZ],
      fov: 48,
      notes: 'Elevated grove perspective showcasing 42 Neem canopies, 20 coastal Date Palms, clipped hedges & Ixora beds.',
    },
  ];

  return {
    hedgeCount: hedgeTransforms.length,
    ixoraBedCount: ixoraTransforms.length,
    grassTuftCount: tuftTransforms.length,
    cameraPresets,
  };
}
