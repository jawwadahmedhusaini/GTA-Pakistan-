import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { JahangirParkCameraPreset, ParkGateSpec } from './JahangirParkSiteData';
import type { JahangirParkMaterials } from './JahangirParkMaterials';
import { createBoxGeometryWorldUV } from './polygonGeometry';

export interface GateBuildContext {
  parkMats: JahangirParkMaterials;
  castShadows: boolean;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  uniqueName: (base: string) => string;
  createShrubGeo: (elongated: boolean, seed: number) => THREE.BufferGeometry;
}

function deterministicHash(idx: number, seed: number): number {
  let h = (idx * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function applyBoxWorldUVs(geo: THREE.BufferGeometry, uvScale: number = 0.3): void {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  if (!pos) return;
  if (!norm) geo.computeVertexNormals();
  const n = geo.getAttribute('normal');
  const uvArr = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = n ? Math.abs(n.getX(i)) : 0;
    const ny = n ? Math.abs(n.getY(i)) : 0;
    const nz = n ? Math.abs(n.getZ(i)) : 1;
    if (ny >= nx && ny >= nz) {
      uvArr[i * 2] = x * uvScale;
      uvArr[i * 2 + 1] = z * uvScale;
    } else if (nx >= nz) {
      uvArr[i * 2] = z * uvScale;
      uvArr[i * 2 + 1] = y * uvScale;
    } else {
      uvArr[i * 2] = x * uvScale;
      uvArr[i * 2 + 1] = y * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute('uv1', new THREE.BufferAttribute(uvArr.slice(), 2));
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
    const uvAttr = g.getAttribute('uv');
    if (!g.getAttribute('uv1') && uvAttr) {
      g.setAttribute('uv1', uvAttr.clone());
    }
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

function makeBeveledBox(
  w: number,
  h: number,
  d: number,
  bevel: number = 0.022,
  uvScale: number = 0.36,
): THREE.BufferGeometry {
  const b = Math.min(bevel, w * 0.2, h * 0.2, d * 0.2);
  const hw = w * 0.5 - b;
  const hh = h * 0.5 - b;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, d - b * 2),
    bevelEnabled: b > 0.004,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.translate(0, 0, -(Math.max(0.01, d - b * 2) * 0.5));
  applyBoxWorldUVs(geo, uvScale);
  return geo;
}

/**
 * Builds the beveled triple-arch masonry gate wall grounded to y = -0.18 m
 * matching restoration photos (taller central attic bay, lower flanking pedestrian arch bays).
 */
function createShowcaseTripleArchWall(
  totalW: number,
  centralH: number,
  sideH: number,
  wallDepth: number,
  centralSpan: number,
  sideSpan: number,
  pierW: number,
  cSpring: number,
  cCrown: number,
  sSpring: number,
  baseY: number,
): THREE.BufferGeometry {
  const halfW = totalW * 0.5;
  const cHalf = centralSpan * 0.5;
  const centralRight = cHalf + pierW;
  const centralLeft = -centralRight;

  const shape = new THREE.Shape();
  shape.moveTo(-halfW, baseY);
  shape.lineTo(halfW, baseY);
  shape.lineTo(halfW, sideH);
  shape.lineTo(centralRight, sideH);
  shape.lineTo(centralRight, centralH);
  shape.lineTo(centralLeft, centralH);
  shape.lineTo(centralLeft, sideH);
  shape.lineTo(-halfW, sideH);
  shape.closePath();

  // Central wide segmental arch opening
  const cHole = new THREE.Path();
  cHole.moveTo(-cHalf, baseY);
  cHole.lineTo(cHalf, baseY);
  cHole.lineTo(cHalf, cSpring);
  const cSegs = 28;
  for (let i = 1; i < cSegs; i++) {
    const t = i / cSegs;
    const x = cHalf - t * centralSpan;
    const y = cSpring + Math.sin(t * Math.PI) * (cCrown - cSpring);
    cHole.lineTo(x, y);
  }
  cHole.lineTo(-cHalf, cSpring);
  cHole.closePath();
  shape.holes.push(cHole);

  // Flanking narrower semicircular pedestrian arches
  for (const dir of [-1, 1] as const) {
    const sCenter = dir * (cHalf + pierW + sideSpan * 0.5);
    const sR = sideSpan * 0.5;
    const h = new THREE.Path();
    h.moveTo(sCenter - sR, baseY);
    h.lineTo(sCenter + sR, baseY);
    h.lineTo(sCenter + sR, sSpring);
    const segs = 22;
    for (let i = 1; i < segs; i++) {
      const ang = (i / segs) * Math.PI;
      h.lineTo(sCenter + Math.cos(ang) * sR, sSpring + Math.sin(ang) * sR);
    }
    h.lineTo(sCenter - sR, sSpring);
    h.closePath();
    shape.holes.push(h);
  }

  const bevel = 0.036;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: wallDepth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -(wallDepth - bevel * 2) * 0.5);
  applyBoxWorldUVs(geo, 0.28);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a proud 3D molded archivolt band framing either a segmental or semicircular arch.
 */
function createArchivoltBand(
  cx: number,
  springY: number,
  span: number,
  rise: number,
  bandWidth: number,
  thickness: number,
  segments: number = 28,
): THREE.BufferGeometry {
  const halfIn = span * 0.5;
  const halfOut = halfIn + bandWidth;
  const riseOut = rise + bandWidth * 0.92;
  const shape = new THREE.Shape();

  // Outer curve (left -> right)
  shape.moveTo(cx - halfOut, springY);
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const x = cx - halfOut + t * halfOut * 2;
    const y = springY + Math.sin(t * Math.PI) * riseOut;
    shape.lineTo(x, y);
  }
  // Inner curve (right -> left)
  shape.lineTo(cx + halfIn, springY);
  for (let i = segments - 1; i >= 0; i--) {
    const t = i / segments;
    const x = cx - halfIn + t * span;
    const y = springY + Math.sin(t * Math.PI) * rise;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  applyBoxWorldUVs(geo, 0.42);
  return geo;
}

/**
 * Builds a classical beveled keystone block crowning an arch apex.
 */
function createKeystoneGeo(topW: number, botW: number, h: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-botW * 0.5, -h * 0.5);
  shape.lineTo(botW * 0.5, -h * 0.5);
  shape.lineTo(topW * 0.5, h * 0.5);
  shape.lineTo(-topW * 0.5, h * 0.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 0.03,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -(depth - 0.03) * 0.5);
  applyBoxWorldUVs(geo, 0.5);
  return geo;
}

/**
 * Builds crisp 3D extruded classical uppercase Roman lettering for "JAHANGIR PARK"
 * using vector stroke bars + serifs so sunlight casts authentic micro-shadows across the frieze.
 */
const GLYPH_STROKES: Record<string, Array<[number, number, number, number]>> = {
  // Each stroke: [xCenter, yCenter, width, height] in normalized [0..0.72] x [0..1.0] box
  J: [
    [0.52, 0.54, 0.14, 0.90],
    [0.34, 0.07, 0.48, 0.14],
    [0.14, 0.20, 0.14, 0.26],
    [0.52, 0.94, 0.28, 0.08],
  ],
  A: [
    [0.18, 0.48, 0.13, 0.94],
    [0.54, 0.48, 0.13, 0.94],
    [0.36, 0.90, 0.44, 0.14],
    [0.36, 0.36, 0.40, 0.12],
    [0.16, 0.05, 0.24, 0.08],
    [0.56, 0.05, 0.24, 0.08],
  ],
  H: [
    [0.12, 0.50, 0.14, 0.96],
    [0.60, 0.50, 0.14, 0.96],
    [0.36, 0.50, 0.46, 0.13],
    [0.12, 0.94, 0.24, 0.08],
    [0.60, 0.94, 0.24, 0.08],
    [0.12, 0.06, 0.24, 0.08],
    [0.60, 0.06, 0.24, 0.08],
  ],
  N: [
    [0.12, 0.50, 0.13, 0.96],
    [0.60, 0.50, 0.13, 0.96],
    [0.12, 0.94, 0.22, 0.08],
    [0.60, 0.06, 0.22, 0.08],
    [0.12, 0.06, 0.22, 0.08],
    [0.60, 0.94, 0.22, 0.08],
  ],
  G: [
    [0.12, 0.50, 0.14, 0.86],
    [0.38, 0.92, 0.54, 0.14],
    [0.38, 0.08, 0.54, 0.14],
    [0.58, 0.28, 0.14, 0.42],
    [0.46, 0.46, 0.30, 0.12],
    [0.58, 0.84, 0.14, 0.18],
  ],
  I: [
    [0.36, 0.50, 0.14, 0.96],
    [0.36, 0.94, 0.38, 0.09],
    [0.36, 0.06, 0.38, 0.09],
  ],
  R: [
    [0.12, 0.50, 0.14, 0.96],
    [0.36, 0.92, 0.48, 0.13],
    [0.36, 0.50, 0.48, 0.12],
    [0.56, 0.71, 0.14, 0.42],
    [0.12, 0.94, 0.24, 0.08],
    [0.12, 0.06, 0.24, 0.08],
  ],
  P: [
    [0.12, 0.50, 0.14, 0.96],
    [0.36, 0.92, 0.48, 0.13],
    [0.36, 0.50, 0.48, 0.12],
    [0.56, 0.71, 0.14, 0.42],
    [0.12, 0.94, 0.24, 0.08],
    [0.12, 0.06, 0.24, 0.08],
  ],
  K: [
    [0.12, 0.50, 0.14, 0.96],
    [0.12, 0.94, 0.24, 0.08],
    [0.12, 0.06, 0.24, 0.08],
  ],
};

function create3DTextGeometry(text: string, letterH: number, depth: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stepX = letterH * 0.86;
  const totalW = (text.length - 1) * stepX + letterH * 0.72;
  const startX = -totalW * 0.5;

  const pushStroke = (cx: number, cy: number, w: number, h: number, angleZ: number = 0) => {
    const g = createBoxGeometryWorldUV(w, h, depth, 1.0);
    if (Math.abs(angleZ) > 1e-4) g.rotateZ(angleZ);
    g.translate(cx, cy, depth * 0.5);
    parts.push(g);
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ') continue;
    const ox = startX + i * stepX;
    const oy = -letterH * 0.5;
    const strokes = GLYPH_STROKES[ch];
    if (strokes) {
      for (const [sx, sy, sw, sh] of strokes) {
        pushStroke(ox + sx * letterH, oy + sy * letterH, sw * letterH, sh * letterH);
      }
    }
    // Crisp angled diagonals for N, R, and K
    if (ch === 'N') {
      pushStroke(ox + 0.36 * letterH, oy + 0.5 * letterH, 0.13 * letterH, 1.02 * letterH, 0.46);
    } else if (ch === 'R') {
      pushStroke(ox + 0.48 * letterH, oy + 0.27 * letterH, 0.13 * letterH, 0.54 * letterH, 0.44);
      pushStroke(ox + 0.58 * letterH, oy + 0.05 * letterH, 0.22 * letterH, 0.08 * letterH);
    } else if (ch === 'K') {
      pushStroke(ox + 0.39 * letterH, oy + 0.72 * letterH, 0.13 * letterH, 0.58 * letterH, -0.72);
      pushStroke(ox + 0.41 * letterH, oy + 0.28 * letterH, 0.13 * letterH, 0.62 * letterH, 0.66);
      pushStroke(ox + 0.58 * letterH, oy + 0.05 * letterH, 0.20 * letterH, 0.08 * letterH);
      pushStroke(ox + 0.58 * letterH, oy + 0.94 * letterH, 0.20 * letterH, 0.08 * letterH);
    }
  }

  // Flanking raised hyphen ornaments matching restoration gate photo
  pushStroke(startX - letterH * 0.62, 0, letterH * 0.42, letterH * 0.14);
  pushStroke(startX + totalW + letterH * 0.62, 0, letterH * 0.42, letterH * 0.14);

  return mergeNormalized(parts)!;
}

/**
 * Builds an articulated ornamental wrought-iron gate leaf with spear-tip finials,
 * circular scrollwork rings, lower X-bracing, riveted bosses, kick-plate & brushed-steel hardware.
 */
function buildOrnamentalGateLeaf(
  parent: THREE.Group,
  width: number,
  height: number,
  centerX: number,
  centerZ: number,
  hingeSide: -1 | 1,
  ctx: GateBuildContext,
  prefix: string,
): void {
  const leaf = new THREE.Group();
  leaf.name = ctx.uniqueName(prefix);
  leaf.position.set(centerX, 0.18, centerZ);
  parent.add(leaf);

  const ironParts: THREE.BufferGeometry[] = [];
  const steelParts: THREE.BufferGeometry[] = [];
  const railYs = [0.16, 0.92, height - 0.56, height - 0.14];
  for (const ry of railYs) {
    const r = createBoxGeometryWorldUV(width, 0.068, 0.068, 1.2);
    r.translate(0, ry, 0);
    ironParts.push(r);
  }
  // Vertical heavy edge stiles
  for (const sx of [-1, 1] as const) {
    const stile = createBoxGeometryWorldUV(0.072, height - 0.06, 0.072, 1.2);
    stile.translate(sx * (width * 0.5 - 0.036), height * 0.5, 0);
    ironParts.push(stile);
  }
  // Low solid kick plate skirt
  const kick = createBoxGeometryWorldUV(width - 0.08, 0.18, 0.028, 1.2);
  kick.translate(0, 0.24, 0);
  ironParts.push(kick);

  // Pickets + spear-tip finials
  const picketCount = Math.max(5, Math.floor(width / 0.21));
  for (let i = 0; i <= picketCount; i++) {
    const px = -width * 0.5 + 0.06 + (i / picketCount) * (width - 0.12);
    const p = createBoxGeometryWorldUV(0.034, height - 0.08, 0.034, 1.5);
    p.translate(px, height * 0.5, 0);
    ironParts.push(p);

    // Classic diamond/fleur-de-lis spear tip finial
    const spear = new THREE.OctahedronGeometry(0.056, 0);
    spear.scale(0.68, 1.95, 0.42);
    spear.translate(px, height + 0.06, 0);
    ironParts.push(spear);

    // Small collar ring under spear tip
    const collar = new THREE.CylinderGeometry(0.036, 0.036, 0.028, 8);
    collar.translate(px, height - 0.03, 0);
    ironParts.push(collar);
  }

  // Decorative scrollwork ring frieze tucked between top rails
  const ringCount = Math.max(3, Math.floor(width / 0.34));
  const ringGap = (width - 0.16) / ringCount;
  const ringY = height - 0.35;
  for (let r = 0; r < ringCount; r++) {
    const rx = -width * 0.5 + 0.08 + (r + 0.5) * ringGap;
    const torus = new THREE.TorusGeometry(Math.min(0.14, ringGap * 0.42), 0.018, 7, 16);
    torus.translate(rx, ringY, 0);
    ironParts.push(torus);
  }

  // Lower X-bracing panels with riveted center rosette bosses
  const panelCount = Math.max(2, Math.floor(width / 0.54));
  const panelW = (width - 0.12) / panelCount;
  const panelH = 0.72;
  const diagLen = Math.hypot(panelW - 0.04, panelH - 0.04);
  const diagAng = Math.atan2(panelH - 0.04, panelW - 0.04);
  for (let p = 0; p < panelCount; p++) {
    const cx = -width * 0.5 + 0.06 + (p + 0.5) * panelW;
    const d1 = createBoxGeometryWorldUV(diagLen, 0.032, 0.036, 1.2);
    d1.rotateZ(diagAng);
    d1.translate(cx, 0.54, 0);
    ironParts.push(d1);
    const d2 = createBoxGeometryWorldUV(diagLen, 0.032, 0.036, 1.2);
    d2.rotateZ(-diagAng);
    d2.translate(cx, 0.54, 0);
    ironParts.push(d2);
    const boss = new THREE.CylinderGeometry(0.055, 0.055, 0.052, 10);
    boss.rotateX(Math.PI * 0.5);
    boss.translate(cx, 0.54, 0);
    ironParts.push(boss);
  }

  // Brushed-steel cylindrical hinge barrels on outer pier edge
  const hingeX = hingeSide * (width * 0.5 + 0.01);
  for (const hy of [0.55, height - 0.65]) {
    const barrel = new THREE.CylinderGeometry(0.044, 0.044, 0.18, 10);
    barrel.translate(hingeX, hy, 0);
    steelParts.push(barrel);
  }

  // Pull handle & center lock hasp plate on meeting edge
  const meetX = -hingeSide * (width * 0.5 - 0.12);
  const lockPlate = createBoxGeometryWorldUV(0.14, 0.24, 0.088, 1.0);
  lockPlate.translate(meetX, 1.08, 0);
  steelParts.push(lockPlate);
  const handle = new THREE.TorusGeometry(0.075, 0.015, 6, 12, Math.PI);
  handle.rotateZ(-Math.PI * 0.5 * hingeSide);
  handle.translate(meetX - hingeSide * 0.02, 1.08, 0.068);
  steelParts.push(handle);

  const mergedIron = mergeNormalized(ironParts);
  if (mergedIron) {
    const mesh = new THREE.Mesh(ctx.trackGeo(mergedIron), ctx.parkMats.ironGreen);
    mesh.name = ctx.uniqueName(`${prefix}_ornamental_iron`);
    mesh.castShadow = ctx.castShadows;
    mesh.receiveShadow = true;
    leaf.add(mesh);
  }
  const mergedSteel = mergeNormalized(steelParts);
  if (mergedSteel) {
    const sMesh = new THREE.Mesh(ctx.trackGeo(mergedSteel), ctx.parkMats.brushedSteel);
    sMesh.name = ctx.uniqueName(`${prefix}_hardware`);
    sMesh.castShadow = false;
    sMesh.receiveShadow = true;
    leaf.add(sMesh);
  }
}

/**
 * Builds radial wrought-iron arch fanlight transom grilles tucked cleanly inside
 * each arched opening above the moving gate leaves.
 */
function createArchTransomGrille(
  cx: number,
  springY: number,
  span: number,
  rise: number,
  spokeCount: number,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const half = span * 0.5 - 0.03;

  // Lower horizontal chord bar
  const chord = createBoxGeometryWorldUV(span - 0.04, 0.056, 0.056, 1.0);
  chord.translate(cx, springY + 0.028, 0);
  parts.push(chord);

  // Inner concentric curved arch strap
  const arcPts: THREE.Vector3[] = [];
  const arcSegs = 20;
  for (let i = 0; i <= arcSegs; i++) {
    const t = i / arcSegs;
    const x = cx - half * 0.62 + t * half * 1.24;
    const y = springY + Math.sin(t * Math.PI) * (rise * 0.62);
    arcPts.push(new THREE.Vector3(x, y, 0));
  }
  const curve = new THREE.CatmullRomCurve3(arcPts);
  parts.push(new THREE.TubeGeometry(curve, 18, 0.022, 6, false));

  // Outer perimeter rim strap following arch soffit
  const outPts: THREE.Vector3[] = [];
  for (let i = 0; i <= arcSegs; i++) {
    const t = i / arcSegs;
    const x = cx - half + t * half * 2;
    const y = springY + Math.sin(t * Math.PI) * (rise - 0.02);
    outPts.push(new THREE.Vector3(x, y, 0));
  }
  const outCurve = new THREE.CatmullRomCurve3(outPts);
  parts.push(new THREE.TubeGeometry(outCurve, 20, 0.026, 6, false));

  // Radial wrought-iron fanlight spokes from center of chord to outer arch curve
  for (let s = 1; s < spokeCount; s++) {
    const t = s / spokeCount;
    const tx = cx - half + t * half * 2;
    const ty = springY + Math.sin(t * Math.PI) * (rise - 0.03);
    const dx = tx - cx;
    const dy = ty - springY;
    const len = Math.hypot(dx, dy);
    if (len < 0.08) continue;
    const spoke = createBoxGeometryWorldUV(0.028, len, 0.032, 1.0);
    spoke.rotateZ(-Math.atan2(dx, dy));
    spoke.translate(cx + dx * 0.5, springY + dy * 0.5, 0);
    parts.push(spoke);
  }

  return mergeNormalized(parts)!;
}

/**
 * Builds the Stage 1 showcase Main Triple-Arch Gate & Entrance Plaza inspired directly
 * by restoration-era photographs (`unnamed_60664400.jpg`, `opera-snapshot_2018-08-06_013342`).
 */
export function buildShowcaseMainTripleArchGate(
  parent: THREE.Group,
  gate: ParkGateSpec,
  ctx: GateBuildContext,
): JahangirParkCameraPreset[] {
  const { parkMats, castShadows, trackGeo, uniqueName, createShrubGeo } = ctx;

  const gGroup = new THREE.Group();
  gGroup.name = uniqueName(gate.id);
  gGroup.position.set(gate.center.x, 0.0, gate.center.z);
  gGroup.rotation.y = gate.yaw;
  gGroup.userData = {
    provisional: true,
    stage: 'JP-STAGE1-GATE',
    evidenceLevel: gate.evidenceLevel,
    nearestRoadName: gate.nearestRoadName,
    notes: 'Showcase Stage 1 triple-arch gate: 1024px PBR + AO, beveled masonry & archivolts, 3D serif lettering, ornamental wrought iron, teak walk-through scanner booth, grounded 5-step plaza & wing planters.',
  };
  parent.add(gGroup);

  // Dimensions calibrated to existing park wall opening & restoration photos
  const baseY = -0.04; // Grounded cleanly below street/sidewalk datum (zero floating edges, minY >= -0.05 m)
  const wallBaseY = -0.01; // Beveled wall extends downward by 0.0306 m to -0.0406 m
  const plazaTopY = 0.18;
  const centralSpan = 5.4;
  const sideSpan = 1.72;
  const pierW = 0.94;
  const totalW = centralSpan + sideSpan * 2 + pierW * 4; // 12.60 m
  const centralH = 6.38;
  const sideH = 4.98;
  const wallDepth = 0.96;
  const cSpring = 3.68;
  const cCrown = 4.38;
  const sSpring = 2.72;

  // ---------------------------------------------------------------------------
  // 1. Beveled Triple-Arch Masonry Body + Recessed Intrados Reveal
  // ---------------------------------------------------------------------------
  const archWallGeo = trackGeo(
    createShowcaseTripleArchWall(
      totalW,
      centralH,
      sideH,
      wallDepth,
      centralSpan,
      sideSpan,
      pierW,
      cSpring,
      cCrown,
      sSpring,
      wallBaseY,
    ),
  );
  const archWall = new THREE.Mesh(archWallGeo, parkMats.ochrePlaster);
  archWall.name = uniqueName(`${gate.id}_triple_arch_wall`);
  archWall.castShadow = castShadows;
  archWall.receiveShadow = true;
  gGroup.add(archWall);

  // ---------------------------------------------------------------------------
  // 2. Molded Archivolts, Keystones & Impost Capitals (Street + Park Faces)
  // ---------------------------------------------------------------------------
  const trimParts: THREE.BufferGeometry[] = [];
  const cArchTrim = createArchivoltBand(0, cSpring, centralSpan, cCrown - cSpring, 0.24, 0.14, 28);
  const cArchTrimF = cArchTrim.clone();
  cArchTrimF.translate(0, 0, wallDepth * 0.5 + 0.045);
  trimParts.push(cArchTrimF);
  cArchTrim.translate(0, 0, -(wallDepth * 0.5 + 0.045));
  trimParts.push(cArchTrim);

  // Central projecting beveled keystone (front & back)
  for (const dirZ of [-1, 1] as const) {
    const ks = createKeystoneGeo(0.46, 0.3, 0.52, 0.22);
    ks.translate(0, cCrown + 0.13, dirZ * (wallDepth * 0.5 + 0.085));
    trimParts.push(ks);
  }

  // Side semicircular archivolts + keystones + impost capitals (front & back)
  for (const dirX of [-1, 1] as const) {
    const sCX = dirX * (centralSpan * 0.5 + pierW + sideSpan * 0.5);
    const sArch = createArchivoltBand(sCX, sSpring, sideSpan, sideSpan * 0.5, 0.2, 0.13, 22);
    const sArchF = sArch.clone();
    sArchF.translate(0, 0, wallDepth * 0.5 + 0.042);
    trimParts.push(sArchF);
    sArch.translate(0, 0, -(wallDepth * 0.5 + 0.042));
    trimParts.push(sArch);

    for (const dirZ of [-1, 1] as const) {
      const sks = createKeystoneGeo(0.32, 0.22, 0.38, 0.19);
      sks.translate(sCX, sSpring + sideSpan * 0.5 + 0.11, dirZ * (wallDepth * 0.5 + 0.075));
      trimParts.push(sks);
    }

    // Impost capitals at side-arch springing lines
    for (const sEdge of [-1, 1] as const) {
      const imp = makeBeveledBox(0.24, 0.16, wallDepth + 0.24, 0.018, 0.42);
      imp.translate(sCX + sEdge * (sideSpan * 0.5 + 0.06), sSpring - 0.04, 0);
      trimParts.push(imp);
    }
  }
  // Central impost capitals at springing lines
  for (const dirX of [-1, 1] as const) {
    const imp = makeBeveledBox(0.34, 0.18, wallDepth + 0.28, 0.02, 0.42);
    imp.translate(dirX * (centralSpan * 0.5 + 0.08), cSpring - 0.04, 0);
    trimParts.push(imp);
  }

  // ---------------------------------------------------------------------------
  // 3. Articulated Rusticated Fluted Pilasters, Molded Plinths & Capitals
  // ---------------------------------------------------------------------------
  const pilOffsets = [
    -(centralSpan * 0.5 + pierW * 1.5 + sideSpan),
    -(centralSpan * 0.5 + pierW * 0.5),
    centralSpan * 0.5 + pierW * 0.5,
    centralSpan * 0.5 + pierW * 1.5 + sideSpan,
  ];
  const quoinMats: THREE.Matrix4[] = [];
  const tmp = new THREE.Object3D();

  pilOffsets.forEach((px, idx) => {
    const isInner = idx === 1 || idx === 2;
    const h = isInner ? centralH : sideH;
    const pw = isInner ? 0.84 : 0.78;

    // Grounded stepped plinth base (reaches baseY = -0.18 m)
    const plinthH = 0.72;
    const plinth = makeBeveledBox(pw + 0.26, plinthH, wallDepth + 0.34, 0.024, 0.36);
    plinth.translate(px, baseY + plinthH * 0.5, 0);
    trimParts.push(plinth);

    const baseCollar = makeBeveledBox(pw + 0.18, 0.14, wallDepth + 0.26, 0.02, 0.42);
    baseCollar.translate(px, baseY + plinthH + 0.07, 0);
    trimParts.push(baseCollar);

    // Recessed dressed pilaster shaft core
    const shaftH = h - 1.15;
    const shaft = makeBeveledBox(pw - 0.04, shaftH, wallDepth + 0.16, 0.018, 0.34);
    shaft.translate(px, baseY + plinthH + 0.14 + shaftH * 0.5, 0);
    trimParts.push(shaft);

    // Classical capital: astragal necking + echinus + abacus slab
    const neck = makeBeveledBox(pw + 0.14, 0.11, wallDepth + 0.26, 0.015, 0.44);
    neck.translate(px, h - 0.68, 0);
    trimParts.push(neck);
    const abacus = makeBeveledBox(pw + 0.28, 0.2, wallDepth + 0.38, 0.022, 0.42);
    abacus.translate(px, h - 0.52, 0);
    trimParts.push(abacus);

    // Alternating rusticated ashlar quoin bands (front & back relief matching photo)
    const quoinCount = isInner ? 9 : 6;
    const startY = 0.88;
    const endY = h - 0.92;
    for (let q = 0; q < quoinCount; q++) {
      const qy = startY + (q / (quoinCount - 1)) * (endY - startY);
      const wide = q % 2 === 0;
      tmp.position.set(px, qy, 0);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.set(wide ? 1.0 : 0.9, 1.0, wide ? 1.0 : 0.94);
      tmp.updateMatrix();
      quoinMats.push(tmp.matrix.clone());
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Multi-Step Classical Entablature, Framed Frieze & Coping
  // ---------------------------------------------------------------------------
  const cBayW = centralSpan + pierW * 2 + 0.48;
  // Architrave band below lettering frieze
  const cArchitrave = makeBeveledBox(cBayW + 0.1, 0.2, wallDepth + 0.26, 0.018, 0.36);
  cArchitrave.translate(0, 4.62, 0);
  trimParts.push(cArchitrave);
  // Subtle upper frieze moulding band
  const cFriezeBand = makeBeveledBox(cBayW + 0.16, 0.18, wallDepth + 0.3, 0.018, 0.36);
  cFriezeBand.translate(0, 5.66, 0);
  trimParts.push(cFriezeBand);
  // 3-step deep projecting classical cornice overhang
  const corniceSteps: Array<[number, number, number, number]> = [
    [cBayW + 0.28, 0.18, wallDepth + 0.38, centralH - 0.08],
    [cBayW + 0.54, 0.2, wallDepth + 0.58, centralH + 0.1],
    [cBayW + 0.72, 0.14, wallDepth + 0.72, centralH + 0.27],
  ];
  for (const [cw, ch, cd, cy] of corniceSteps) {
    const cStep = makeBeveledBox(cw, ch, cd, 0.022, 0.34);
    cStep.translate(0, cy, 0);
    trimParts.push(cStep);
  }
  // Central attic top coping cap
  const cTopCap = makeBeveledBox(cBayW + 0.22, 0.12, wallDepth + 0.24, 0.018, 0.34);
  cTopCap.translate(0, centralH + 0.39, 0);
  trimParts.push(cTopCap);

  // Side bay multi-step cornices
  for (const dirX of [-1, 1] as const) {
    const sW = sideSpan + pierW + 0.42;
    const sCX = dirX * (centralSpan * 0.5 + pierW + sideSpan * 0.5 + pierW * 0.46);
    const sLower = makeBeveledBox(sW + 0.14, 0.16, wallDepth + 0.28, 0.016, 0.36);
    sLower.translate(sCX, sideH - 0.42, 0);
    trimParts.push(sLower);
    const sCorn = makeBeveledBox(sW + 0.42, 0.22, wallDepth + 0.48, 0.022, 0.34);
    sCorn.translate(sCX, sideH + 0.08, 0);
    trimParts.push(sCorn);
    const sCap = makeBeveledBox(sW + 0.22, 0.12, wallDepth + 0.26, 0.016, 0.34);
    sCap.translate(sCX, sideH + 0.24, 0);
    trimParts.push(sCap);
  }

  const mergedTrim = mergeNormalized(trimParts);
  if (mergedTrim) {
    const tMesh = new THREE.Mesh(trackGeo(mergedTrim), parkMats.ochreTrim);
    tMesh.name = uniqueName(`${gate.id}_dressed_masonry_trim`);
    tMesh.castShadow = castShadows;
    tMesh.receiveShadow = true;
    gGroup.add(tMesh);
  }

  // Instanced rusticated quoin blocks
  if (quoinMats.length > 0) {
    const qGeo = trackGeo(makeBeveledBox(0.92, 0.25, wallDepth + 0.24, 0.022, 0.42));
    const qInst = new THREE.InstancedMesh(qGeo, parkMats.ochreTrim, quoinMats.length);
    qInst.name = uniqueName(`${gate.id}_pil_rustication`);
    qInst.castShadow = castShadows;
    qInst.receiveShadow = true;
    quoinMats.forEach((m, i) => qInst.setMatrixAt(i, m));
    qInst.instanceMatrix.needsUpdate = true;
    qInst.computeBoundingSphere();
    gGroup.add(qInst);
  }

  // Instanced 3D dentil/modillion blocks (both street & park faces across central & side bays!)
  const dentilMats: THREE.Matrix4[] = [];
  const cDentilCount = 15;
  for (const dirZ of [-1, 1] as const) {
    for (let d = 0; d < cDentilCount; d++) {
      const dx = -cBayW * 0.45 + (d / (cDentilCount - 1)) * (cBayW * 0.9);
      tmp.position.set(dx, centralH - 0.28, dirZ * (wallDepth * 0.5 + 0.14));
      tmp.rotation.set(0, 0, 0);
      tmp.scale.set(1, 1, 1);
      tmp.updateMatrix();
      dentilMats.push(tmp.matrix.clone());
    }
    for (const dirX of [-1, 1] as const) {
      const sW = sideSpan + pierW + 0.28;
      const sCX = dirX * (centralSpan * 0.5 + pierW + sideSpan * 0.5 + pierW * 0.46);
      for (let d = 0; d < 6; d++) {
        const dx = sCX - sW * 0.4 + (d / 5) * (sW * 0.8);
        tmp.position.set(dx, sideH - 0.18, dirZ * (wallDepth * 0.5 + 0.12));
        tmp.rotation.set(0, 0, 0);
        tmp.scale.set(0.92, 0.9, 0.95);
        tmp.updateMatrix();
        dentilMats.push(tmp.matrix.clone());
      }
    }
  }
  const dentilGeo = trackGeo(makeBeveledBox(0.24, 0.28, 0.18, 0.014, 0.6));
  const dentilInst = new THREE.InstancedMesh(dentilGeo, parkMats.ochreTrim, dentilMats.length);
  dentilInst.name = uniqueName(`${gate.id}_cornice_dentils`);
  dentilInst.castShadow = castShadows;
  dentilInst.receiveShadow = true;
  dentilMats.forEach((m, i) => dentilInst.setMatrixAt(i, m));
  dentilInst.instanceMatrix.needsUpdate = true;
  dentilInst.computeBoundingSphere();
  gGroup.add(dentilInst);

  // ---------------------------------------------------------------------------
  // 5. Raised 3D Extruded Serif Lettering: "JAHANGIR PARK" (Street + Park Sides)
  // ---------------------------------------------------------------------------
  const textGeo = trackGeo(create3DTextGeometry('JAHANGIR PARK', 0.48, 0.072));
  const signOuter = new THREE.Mesh(textGeo, parkMats.signageLetterGreen);
  signOuter.name = uniqueName(`${gate.id}_sign_3d_outer`);
  signOuter.position.set(0, 5.14, wallDepth * 0.5 + 0.01);
  signOuter.castShadow = castShadows;
  signOuter.receiveShadow = true;

  const signInner = new THREE.Mesh(textGeo, parkMats.signageLetterGreen);
  signInner.name = uniqueName(`${gate.id}_sign_3d_inner`);
  signInner.position.set(0, 5.14, -(wallDepth * 0.5 + 0.01));
  signInner.rotation.y = Math.PI;
  signInner.castShadow = castShadows;
  signInner.receiveShadow = true;
  gGroup.add(signOuter, signInner);

  // ---------------------------------------------------------------------------
  // 6. Ornamental Wrought-Iron Double Gates, Pedestrian Gates & Arch Fanlights
  // ---------------------------------------------------------------------------
  buildOrnamentalGateLeaf(gGroup, centralSpan * 0.49, 3.24, -centralSpan * 0.245, 0, -1, ctx, `${gate.id}_leaf_l`);
  buildOrnamentalGateLeaf(gGroup, centralSpan * 0.49, 3.24, centralSpan * 0.245, 0, 1, ctx, `${gate.id}_leaf_r`);
  for (const dirX of [-1, 1] as const) {
    const sCX = dirX * (centralSpan * 0.5 + pierW + sideSpan * 0.5);
    buildOrnamentalGateLeaf(gGroup, sideSpan * 0.94, 2.52, sCX, 0, dirX, ctx, `${gate.id}_ped_gate`);
  }

  // Radial arched transom fanlight grilles inside all 3 arch openings
  const transomParts: THREE.BufferGeometry[] = [
    createArchTransomGrille(0, cSpring, centralSpan, cCrown - cSpring, 12),
    createArchTransomGrille(-(centralSpan * 0.5 + pierW + sideSpan * 0.5), sSpring, sideSpan, sideSpan * 0.5, 8),
    createArchTransomGrille(centralSpan * 0.5 + pierW + sideSpan * 0.5, sSpring, sideSpan, sideSpan * 0.5, 8),
  ];
  const mergedTransoms = mergeNormalized(transomParts);
  if (mergedTransoms) {
    const trMesh = new THREE.Mesh(trackGeo(mergedTransoms), parkMats.ironGreen);
    trMesh.name = uniqueName(`${gate.id}_arch_fanlight_grilles`);
    trMesh.castShadow = castShadows;
    trMesh.receiveShadow = true;
    gGroup.add(trMesh);
  }

  // ---------------------------------------------------------------------------
  // 7. Grounded Wide Herringbone Entrance Plaza, 5-Step Flight & Wing Planters
  // ---------------------------------------------------------------------------
  const foreW = totalW + 3.4;
  const foreD = 3.2;
  const foreH = plazaTopY - baseY; // solid foundation down to y = -0.18 m
  const foreGeo = trackGeo(createBoxGeometryWorldUV(foreW, foreH, foreD, 0.42));
  const foreMesh = new THREE.Mesh(foreGeo, parkMats.blockPaver);
  foreMesh.name = uniqueName(`${gate.id}_forecourt`);
  foreMesh.position.set(0, baseY + foreH * 0.5, foreD * 0.5 - 0.55);
  foreMesh.receiveShadow = true;
  gGroup.add(foreMesh);

  // Terracotta border paver strip framing raised forecourt
  const borderParts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1] as const) {
    const sideB = createBoxGeometryWorldUV(0.36, 0.04, foreD + 0.06, 0.5);
    sideB.translate(sx * (foreW * 0.5 - 0.12), plazaTopY + 0.008, foreD * 0.5 - 0.55);
    borderParts.push(sideB);
  }
  const frontB = createBoxGeometryWorldUV(foreW, 0.04, 0.36, 0.5);
  frontB.translate(0, plazaTopY + 0.008, foreD - 0.55 - 0.14);
  borderParts.push(frontB);
  const mergedBorders = mergeNormalized(borderParts);
  if (mergedBorders) {
    const bMesh = new THREE.Mesh(trackGeo(mergedBorders), parkMats.paverBorder);
    bMesh.name = uniqueName(`${gate.id}_fore_borders`);
    bMesh.receiveShadow = true;
    gGroup.add(bMesh);
  }

  // Solid 5-step wide concrete stair flight stepping cleanly from forecourt down to sidewalk (ZERO hollow backs!)
  const stairParts: THREE.BufferGeometry[] = [];
  const stairW = centralSpan + pierW * 2 + 1.8;
  const stairStartZ = foreD - 0.55;
  const stepCount = 5;
  const stepRise = 0.044;
  const stepRun = 0.34;
  for (let s = 0; s < stepCount; s++) {
    const topY = plazaTopY - s * stepRise;
    const h = Math.max(0.18, topY - baseY);
    const zBack = stairStartZ + s * stepRun;
    const riser = createBoxGeometryWorldUV(stairW, h, stepRun, 0.38);
    riser.translate(0, baseY + h * 0.5, zBack + stepRun * 0.5);
    stairParts.push(riser);

    // Projecting bullnose precast concrete tread lip catching crisp shadow line
    const tread = makeBeveledBox(stairW + 0.08, 0.042, stepRun + 0.045, 0.014, 0.42);
    tread.translate(0, topY - 0.018, zBack + stepRun * 0.5 + 0.02);
    stairParts.push(tread);
  }
  const mergedSteps = mergeNormalized(stairParts);
  if (mergedSteps) {
    const stMesh = new THREE.Mesh(trackGeo(mergedSteps), parkMats.concreteStep);
    stMesh.name = uniqueName(`${gate.id}_entrance_stair_flight`);
    stMesh.castShadow = castShadows;
    stMesh.receiveShadow = true;
    gGroup.add(stMesh);
  }

  // Flanking ochre masonry wing planter walls beside the stairs (matching opera-snapshot photo!)
  const wingOchreParts: THREE.BufferGeometry[] = [];
  const wingSoilParts: THREE.BufferGeometry[] = [];
  const wingShrubParts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1] as const) {
    const wx = sx * (stairW * 0.5 + 1.48);
    const wz = stairStartZ + 0.85;
    const wpW = 2.95;
    const wpD = 1.72;
    const wpH = 0.92 - baseY;
    const box = makeBeveledBox(wpW, wpH, wpD, 0.022, 0.34);
    box.translate(wx, baseY + wpH * 0.5, wz);
    wingOchreParts.push(box);

    const coping = makeBeveledBox(wpW + 0.2, 0.12, wpD + 0.2, 0.018, 0.4);
    coping.translate(wx, 0.94, wz);
    wingOchreParts.push(coping);

    const soil = createBoxGeometryWorldUV(wpW - 0.42, 0.1, wpD - 0.42, 0.5);
    soil.translate(wx, 0.92, wz);
    wingSoilParts.push(soil);

    const shrub = createShrubGeo(true, sx > 0 ? 1151 : 1153);
    shrub.scale(0.86, 0.85, 0.65);
    shrub.translate(wx, 0.88, wz);
    wingShrubParts.push(shrub);
  }

  // Twin inner L-shaped ochre courtyard seating/planter bays inside the gate (aerial footage)
  for (const side of [-1, 1] as const) {
    const rx = side * 4.55;
    const rz = -3.45;
    const wallH = 0.72 - baseY;
    const outerBar = makeBeveledBox(0.5, wallH, 3.8, 0.022, 0.34);
    outerBar.translate(rx + side * 1.48, baseY + wallH * 0.5, rz);
    wingOchreParts.push(outerBar);
    const outerCap = makeBeveledBox(0.64, 0.1, 3.94, 0.016, 0.42);
    outerCap.translate(rx + side * 1.48, 0.76, rz);
    wingOchreParts.push(outerCap);

    const backBar = makeBeveledBox(3.4, wallH, 0.5, 0.022, 0.34);
    backBar.translate(rx, baseY + wallH * 0.5, rz - 1.62);
    wingOchreParts.push(backBar);
    const backCap = makeBeveledBox(3.54, 0.1, 0.64, 0.016, 0.42);
    backCap.translate(rx, 0.76, rz - 1.62);
    wingOchreParts.push(backCap);

    // Cantilevered dressed bench lip facing central gate axis
    const benchBaseH = 0.40 - baseY;
    const benchBase = createBoxGeometryWorldUV(0.5, benchBaseH, 2.95, 0.38);
    benchBase.translate(rx - side * 0.18, baseY + benchBaseH * 0.5, rz + 0.12);
    wingOchreParts.push(benchBase);
    const benchTop = makeBeveledBox(0.64, 0.09, 3.1, 0.016, 0.44);
    benchTop.translate(rx - side * 0.18, 0.43, rz + 0.12);
    wingOchreParts.push(benchTop);

    const soil = createBoxGeometryWorldUV(1.2, 0.1, 2.9, 0.5);
    soil.translate(rx + side * 0.74, 0.45, rz - 0.05);
    wingSoilParts.push(soil);

    const bush = createShrubGeo(true, side > 0 ? 907 : 911);
    bush.rotateY(Math.PI * 0.5);
    bush.scale(1.02, 0.96, 0.72);
    bush.translate(rx + side * 0.78, 0.42, rz - 0.1);
    wingShrubParts.push(bush);
  }

  const mergedWings = mergeNormalized(wingOchreParts);
  if (mergedWings) {
    const wMesh = new THREE.Mesh(trackGeo(mergedWings), parkMats.ochreTrim);
    wMesh.name = uniqueName(`${gate.id}_inner_seating_bays`);
    wMesh.castShadow = castShadows;
    wMesh.receiveShadow = true;
    gGroup.add(wMesh);
  }
  const mergedSoil = mergeNormalized(wingSoilParts);
  if (mergedSoil) {
    const sMesh = new THREE.Mesh(trackGeo(mergedSoil), parkMats.soilBorder);
    sMesh.name = uniqueName(`${gate.id}_planter_soil_beds`);
    sMesh.receiveShadow = true;
    gGroup.add(sMesh);
  }
  const mergedShrubs = mergeNormalized(wingShrubParts);
  if (mergedShrubs) {
    const shMesh = new THREE.Mesh(trackGeo(mergedShrubs), parkMats.hedgeFoliage);
    shMesh.name = uniqueName(`${gate.id}_inner_planter_shrubs`);
    shMesh.castShadow = castShadows;
    shMesh.receiveShadow = true;
    gGroup.add(shMesh);
  }

  // ---------------------------------------------------------------------------
  // 8. Hero Dark-Teak Walk-Through Security Scanner Booth (Left Side Arch)
  // ---------------------------------------------------------------------------
  const bx = -(centralSpan * 0.5 + pierW + sideSpan * 0.5);
  const bz = wallDepth * 0.5 + 1.18;
  const bW = 1.62;
  const bD = 1.24;
  const bH = 2.52;
  const boothTimberParts: THREE.BufferGeometry[] = [];
  const boothSteelParts: THREE.BufferGeometry[] = [];

  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const px = bx + sx * (bW * 0.5 - 0.065);
      const pz = bz + sz * (bD * 0.5 - 0.065);
      const foot = makeBeveledBox(0.18, 0.08, 0.18, 0.012, 1.0);
      foot.translate(px, plazaTopY + 0.04, pz);
      boothSteelParts.push(foot);

      const post = makeBeveledBox(0.12, bH, 0.12, 0.014, 0.85);
      post.translate(px, plazaTopY + 0.08 + bH * 0.5, pz);
      boothTimberParts.push(post);
    }
  }

  // Lower X-braced side panels with molded dado rails & center bosses
  for (const sx of [-1, 1] as const) {
    const px = bx + sx * (bW * 0.5 - 0.065);
    for (const ry of [plazaTopY + 0.18, plazaTopY + 0.96, plazaTopY + 2.15]) {
      const rail = makeBeveledBox(0.095, 0.085, bD - 0.08, 0.01, 0.9);
      rail.translate(px, ry, bz);
      boothTimberParts.push(rail);
    }
    const diagLen = Math.hypot(bD - 0.22, 0.72);
    const d1 = createBoxGeometryWorldUV(0.056, 0.062, diagLen, 0.9);
    d1.rotateX(0.62);
    d1.translate(px, plazaTopY + 0.57, bz);
    boothTimberParts.push(d1);
    const d2 = createBoxGeometryWorldUV(0.056, 0.062, diagLen, 0.9);
    d2.rotateX(-0.62);
    d2.translate(px, plazaTopY + 0.57, bz);
    boothTimberParts.push(d2);
    const rosette = new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12);
    rosette.rotateZ(Math.PI * 0.5);
    rosette.translate(px, plazaTopY + 0.57, bz);
    boothTimberParts.push(rosette);

    // Upper slatted timber valance fretwork under eaves
    for (let s = -2; s <= 2; s++) {
      const slat = createBoxGeometryWorldUV(0.045, 0.34, 0.06, 1.0);
      slat.translate(px, plazaTopY + 2.34, bz + s * 0.2);
      boothTimberParts.push(slat);
    }
  }
  // Front & back upper lintel trim & vertical valance slats flanking entry portal
  for (const sz of [-1, 1] as const) {
    const pz = bz + sz * (bD * 0.5 - 0.065);
    const lintel = makeBeveledBox(bW - 0.04, 0.14, 0.11, 0.012, 0.9);
    lintel.translate(bx, plazaTopY + bH - 0.02, pz);
    boothTimberParts.push(lintel);
    for (let s = -3; s <= 3; s++) {
      const slat = createBoxGeometryWorldUV(0.055, 0.26, 0.045, 1.0);
      slat.translate(bx + s * 0.19, plazaTopY + bH - 0.2, pz);
      boothTimberParts.push(slat);
    }
  }

  // Stepped overhanging pyramidal-hipped teak canopy roof
  const eave = makeBeveledBox(bW + 0.38, 0.14, bD + 0.38, 0.018, 0.8);
  eave.translate(bx, plazaTopY + bH + 0.12, bz);
  boothTimberParts.push(eave);
  const hipRoof = new THREE.ConeGeometry(Math.hypot(bW + 0.34, bD + 0.34) * 0.52, 0.44, 4);
  hipRoof.rotateY(Math.PI * 0.25);
  hipRoof.scale(1.0, 1.0, bD / bW);
  hipRoof.translate(bx, plazaTopY + bH + 0.4, bz);
  applyBoxWorldUVs(hipRoof, 0.85);
  boothTimberParts.push(hipRoof);
  const finial = new THREE.SphereGeometry(0.065, 10, 8);
  finial.translate(bx, plazaTopY + bH + 0.64, bz);
  boothTimberParts.push(finial);

  // Nested brushed-steel walk-through metal detector portal inside wooden booth
  for (const sx of [-1, 1] as const) {
    const panel = makeBeveledBox(0.11, 2.04, 0.58, 0.016, 0.9);
    panel.translate(bx + sx * 0.44, plazaTopY + 1.04, bz);
    boothSteelParts.push(panel);
  }
  const scannerTop = makeBeveledBox(1.02, 0.24, 0.62, 0.018, 0.9);
  scannerTop.translate(bx, plazaTopY + 2.16, bz);
  boothSteelParts.push(scannerTop);
  const matThreshold = createBoxGeometryWorldUV(0.92, 0.03, 0.72, 1.0);
  matThreshold.translate(bx, plazaTopY + 0.018, bz);
  boothSteelParts.push(matThreshold);

  const mergedBooth = mergeNormalized(boothTimberParts);
  if (mergedBooth) {
    const bt = new THREE.Mesh(trackGeo(mergedBooth), parkMats.boothTimber);
    bt.name = uniqueName(`${gate.id}_security_scanner_booth`);
    bt.castShadow = castShadows;
    bt.receiveShadow = true;
    gGroup.add(bt);
  }
  const mergedPortal = mergeNormalized(boothSteelParts);
  if (mergedPortal) {
    const bp = new THREE.Mesh(trackGeo(mergedPortal), parkMats.brushedSteel);
    bp.name = uniqueName(`${gate.id}_scanner_detector_portal`);
    bp.castShadow = castShadows;
    bp.receiveShadow = true;
    gGroup.add(bp);
  }

  // Digital walk-through readout fascia panels on front & back of scanner header
  const panelGeo = trackGeo(new THREE.PlaneGeometry(0.84, 0.16));
  const panelF = new THREE.Mesh(panelGeo, parkMats.scannerHeaderPanel);
  panelF.name = uniqueName(`${gate.id}_scanner_panel_front`);
  panelF.position.set(bx, plazaTopY + 2.16, bz + 0.318);
  const panelB = new THREE.Mesh(panelGeo, parkMats.scannerHeaderPanel);
  panelB.name = uniqueName(`${gate.id}_scanner_panel_back`);
  panelB.position.set(bx, plazaTopY + 2.16, bz - 0.318);
  panelB.rotation.y = Math.PI;
  gGroup.add(panelF, panelB);

  // ---------------------------------------------------------------------------
  // 9. Entrance Details: KMC Notice Board, CCTV Camera & Wall-Bracket Lanterns
  // ---------------------------------------------------------------------------
  const innerLeftPierX = -(centralSpan * 0.5 + pierW * 0.5);
  const boardFrame = trackGeo(makeBeveledBox(0.76, 0.62, 0.06, 0.01, 1.0));
  const boardFrameMesh = new THREE.Mesh(boardFrame, parkMats.ironGreen);
  boardFrameMesh.name = uniqueName(`${gate.id}_notice_board_frame`);
  boardFrameMesh.position.set(innerLeftPierX, 2.08, wallDepth * 0.5 + 0.15);
  const boardFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.68, 0.52)),
    parkMats.gateNoticeBoard,
  );
  boardFace.name = uniqueName(`${gate.id}_notice_board_face`);
  boardFace.position.set(innerLeftPierX, 2.08, wallDepth * 0.5 + 0.184);
  gGroup.add(boardFrameMesh, boardFace);

  // CCTV bullet camera mounted on outer-right pier corner (matching photo)
  const cctvX = centralSpan * 0.5 + pierW * 1.5 + sideSpan + 0.34;
  const cctvParts: THREE.BufferGeometry[] = [];
  const arm = createBoxGeometryWorldUV(0.28, 0.055, 0.055, 1.0);
  arm.translate(cctvX + 0.14, 3.65, wallDepth * 0.5 + 0.12);
  cctvParts.push(arm);
  const camBody = new THREE.CylinderGeometry(0.06, 0.068, 0.28, 12);
  camBody.rotateX(Math.PI * 0.5 + 0.32);
  camBody.translate(cctvX + 0.26, 3.58, wallDepth * 0.5 + 0.24);
  cctvParts.push(camBody);
  const mergedCctv = mergeNormalized(cctvParts);
  if (mergedCctv) {
    const cMesh = new THREE.Mesh(trackGeo(mergedCctv), parkMats.brushedSteel);
    cMesh.name = uniqueName(`${gate.id}_cctv_camera`);
    gGroup.add(cMesh);
  }

  // Pair of Heritage Victorian Wall-Bracket Entrance Lanterns flanking central arch
  const lanternIronParts: THREE.BufferGeometry[] = [];
  const lanternGlowParts: THREE.BufferGeometry[] = [];
  for (const dirX of [-1, 1] as const) {
    const lx = dirX * (centralSpan * 0.5 + pierW * 0.5);
    for (const dirZ of [-1, 1] as const) {
      const lz = dirZ * (wallDepth * 0.5 + 0.42);
      const plate = makeBeveledBox(0.16, 0.38, 0.05, 0.01, 1.0);
      plate.translate(lx, 3.45, dirZ * (wallDepth * 0.5 + 0.12));
      lanternIronParts.push(plate);
      const bar = createBoxGeometryWorldUV(0.05, 0.05, 0.32, 1.0);
      bar.translate(lx, 3.56, dirZ * (wallDepth * 0.5 + 0.28));
      lanternIronParts.push(bar);
      const cap = new THREE.ConeGeometry(0.19, 0.18, 6);
      cap.translate(lx, 3.46, lz);
      lanternIronParts.push(cap);
      const base = new THREE.CylinderGeometry(0.09, 0.05, 0.1, 6);
      base.translate(lx, 3.16, lz);
      lanternIronParts.push(base);
      const globe = new THREE.CylinderGeometry(0.12, 0.09, 0.24, 6);
      globe.translate(lx, 3.31, lz);
      lanternGlowParts.push(globe);
    }
  }
  const mergedLanternIron = mergeNormalized(lanternIronParts);
  if (mergedLanternIron) {
    const li = new THREE.Mesh(trackGeo(mergedLanternIron), parkMats.ironGreen);
    li.name = uniqueName(`${gate.id}_wall_lantern_brackets`);
    li.castShadow = castShadows;
    gGroup.add(li);
  }
  const mergedLanternGlow = mergeNormalized(lanternGlowParts);
  if (mergedLanternGlow) {
    const lg = new THREE.Mesh(trackGeo(mergedLanternGlow), parkMats.lampGlow);
    lg.name = uniqueName(`${gate.id}_wall_lantern_globes`);
    gGroup.add(lg);
  }

  // ---------------------------------------------------------------------------
  // 10. Dedicated Stage 1 Close-Up Inspection Camera Presets
  // ---------------------------------------------------------------------------
  const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => {
    const cosY = Math.cos(gate.yaw);
    const sinY = Math.sin(gate.yaw);
    return [
      gate.center.x + lx * cosY + lz * sinY,
      ly,
      gate.center.z - lx * sinY + lz * cosY,
    ];
  };

  return [
    {
      id: 'gate_hero_front',
      label: 'Gate — Hero Street View',
      position: toWorld(0.0, 2.75, 16.2),
      target: toWorld(0.0, 2.85, 0.0),
      fov: 46,
      notes: 'Full triple-arch facade, 5-step entrance flight, wing planters, 3D lettering & security scanner booth.',
    },
    {
      id: 'gate_oblique_approach',
      label: 'Gate — 3/4 Oblique Approach',
      position: toWorld(10.8, 3.35, 12.6),
      target: toWorld(-0.4, 2.75, 0.0),
      fov: 46,
      notes: 'Shows projecting classical cornice overhang, pilaster rustication depth, beveled archivolts & ground contact.',
    },
    {
      id: 'gate_arch_detail',
      label: 'Gate — 3D Signage & Ironwork',
      position: toWorld(0.2, 4.15, 7.6),
      target: toWorld(0.0, 4.6, 0.45),
      fov: 42,
      notes: 'Close-up on raised 3D serif JAHANGIR PARK letters, dentils, keystone, arch fanlight & spear finials.',
    },
    {
      id: 'gate_booth_detail',
      label: 'Gate — Teak Security Booth',
      position: toWorld(-5.6, 1.95, 6.8),
      target: toWorld(-4.5, 1.45, 1.45),
      fov: 44,
      notes: 'Close-up on dark-teak X-braced booth, brushed-steel walk-through scanner portal & KMC notice board.',
    },
    {
      id: 'gate_inner_courtyard',
      label: 'Gate — Inner Courtyard View',
      position: toWorld(3.8, 2.65, -13.5),
      target: toWorld(0.0, 2.75, -0.5),
      fov: 48,
      notes: 'Reverse view inside park across twin ochre L-shaped seating/planter bays & wall-bracket lanterns.',
    },
  ];
}
