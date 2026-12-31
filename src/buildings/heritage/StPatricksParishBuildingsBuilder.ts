import * as THREE from 'three';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type { LocalPoint2D, ProcessedBuilding } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
  createPointedArchArcadeWallGeometry,
} from './polygonGeometry';
import {
  mergeNormalizedParts,
  normalizeAndTransformPart,
  resolveCathedralWestAxisFrame,
} from './StPatricksCathedralBuilder';
import {
  buildStPatricksParishInteractiveProps,
  type ParishLampClusterPlacement,
  type ParishPlaqueSpec,
  type ParishShutterBayPlacement,
  type StPatricksParishDoorRig,
  type StPatricksParishInteractiveRig,
  type StPatricksParishLampRig,
} from './StPatricksParishPropsBuilder';
import {
  resolveStPatricksParishDoorSpec,
  type StPatricksParishDoorSpec,
} from './stPatricksParishDoors';
import {
  buildHollowParishShellAndInterior,
  type ParishInteriorBuildResult,
} from './StPatricksParishInteriorsBuilder';
import {
  createParishInteriorMaterials,
  type ParishInteriorMaterialLibrary,
} from './StPatricksParishTextures';

export interface ParishBuildingsBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  extraMaterials: THREE.Material[];
  interactiveRig: StPatricksParishInteractiveRig;
  handledOsmIds: string[];
  worldNightLightAnchors: NightLightAnchor[];
}

export const ST_PATRICKS_PARISH_BUILDING_IDS = new Set<string>([
  'way/531453841', // Saint Joseph's Convent School
  'way/531453836', // Saint Joseph's Convent School East Wing
  'way/531453834', // St. Patrick's Cathedral Pastoral Hall (NE inside compound)
  'way/531453833', // St. Patrick's Parish Rectory (NE inside compound)
  'way/531453843', // Parish Courtyard Pavilion West
  'way/724440498', // Parish Courtyard Pavilion Center
  'way/724440499', // Parish Courtyard Pavilion East
  'way/724440493', // Cathedral West Gatehouse / Parish Office
]);

interface PolygonEdge {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  midX: number;
  midZ: number;
  len: number;
  yaw: number;
  outX: number;
  outZ: number;
}

function polygonSignedAreaXZ(ring: LocalPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

function pointInPolygonXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > pt.z !== zj > pt.z &&
      pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToRingXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): number {
  let minSq = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.z - a.z) * vz) / lenSq)) : 0;
    const dx = pt.x - (a.x + vx * t);
    const dz = pt.z - (a.z + vz * t);
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

function extractEdges(ring: LocalPoint2D[], minLen: number = 2.0): PolygonEdge[] {
  const clean = cleanOpenRing(ring);
  if (clean.length < 3) return [];
  const sign = polygonSignedAreaXZ(clean) >= 0 ? 1 : -1;
  const edges: PolygonEdge[] = [];
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < minLen) continue;
    const tx = dx / len;
    const tz = dz / len;
    const outX = tz * sign;
    const outZ = -tx * sign;
    edges.push({
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
      len,
      yaw: Math.atan2(outX, outZ),
      outX,
      outZ,
    });
  }
  return edges;
}

function selectCourtyardFacingEdge(
  edges: PolygonEdge[],
  target: LocalPoint2D,
  minLen: number,
): PolygonEdge | null {
  let best: PolygonEdge | null = null;
  let bestScore = -Infinity;
  for (const edge of edges) {
    if (edge.len < minLen) continue;
    const vx = target.x - edge.midX;
    const vz = target.z - edge.midZ;
    const dist = Math.max(1, Math.hypot(vx, vz));
    const facingDot = (vx / dist) * edge.outX + (vz / dist) * edge.outZ;
    const score = facingDot + 0.12 * Math.min(edge.len, 32) / 32;
    if (score > bestScore) {
      bestScore = score;
      best = edge;
    }
  }
  return best;
}

function createPitchedRoofPrismGeometry(
  lengthX: number,
  depthZ: number,
  ridgeH: number,
  uvScale: number = 0.28,
): THREE.BufferGeometry {
  const hd = depthZ * 0.5;
  const hl = lengthX * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hd, 0);
  shape.lineTo(hd, 0);
  shape.lineTo(0, ridgeH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: lengthX, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-hl, 0, 0);

  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + pos.getZ(i)) * uvScale, pos.getY(i) * uvScale * 1.3);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Adds strictly-contained pitched crimson roofs across rectangular wings of an arbitrary/L/E-shaped
 * heritage school footprint by sampling candidate wing spans inside `clean`.
 */
function addContainedPitchedRoofs(
  clean: LocalPoint2D[],
  roofBaseY: number,
  ridgeH: number,
  crimsonParts: THREE.BufferGeometry[],
): void {
  const frame = computeOrientedFrameFromFootprint(clean);
  const cos = Math.cos(frame.yawRadians);
  const sin = Math.sin(frame.yawRadians);
  const toWorld = (u: number, v: number): LocalPoint2D => ({
    x: frame.centerX + u * cos + v * sin,
    z: frame.centerZ - u * sin + v * cos,
  });

  // Grid scan along oriented U/V axes to fit crisp gable roof bays completely inside the footprint
  const stepU = 2.4;
  const stepV = 2.4;
  const halfU = frame.widthU * 0.5;
  const halfV = frame.depthV * 0.5;

  const isCellInside = (u: number, v: number, margin: number = 1.05): boolean => {
    const pt = toWorld(u, v);
    return pointInPolygonXZ(pt, clean) && distToRingXZ(pt, clean) >= margin;
  };

  // Run scan along U for each V band if widthU >= depthV, else along V
  const primaryAlongU = frame.widthU >= frame.depthV;
  if (primaryAlongU) {
    // Cluster contiguous inside V intervals per column or fit wing boxes
    for (let v = -halfV + 2.2; v <= halfV - 2.2; v += stepV) {
      let runStartU: number | null = null;
      for (let u = -halfU + 1.2; u <= halfU - 1.2 + 0.01; u += stepU) {
        const ok = isCellInside(u, v, 0.95);
        if (ok && runStartU === null) {
          runStartU = u;
        } else if ((!ok || u + stepU > halfU - 1.2) && runStartU !== null) {
          const runEndU = ok ? u : u - stepU;
          const spanU = runEndU - runStartU + stepU * 0.72;
          if (spanU >= 4.2) {
            const midU = (runStartU + runEndU) * 0.5;
            const wp = toWorld(midU, v);
            const g = createPitchedRoofPrismGeometry(spanU, stepV * 1.26, ridgeH, 0.28);
            crimsonParts.push(normalizeAndTransformPart(g, wp.x, roofBaseY, wp.z, 0, frame.yawRadians, 0));
            g.dispose();
          }
          runStartU = null;
        }
      }
    }
  } else {
    for (let u = -halfU + 2.2; u <= halfU - 2.2; u += stepU) {
      let runStartV: number | null = null;
      for (let v = -halfV + 1.2; v <= halfV - 1.2 + 0.01; v += stepV) {
        const ok = isCellInside(u, v, 0.95);
        if (ok && runStartV === null) {
          runStartV = v;
        } else if ((!ok || v + stepV > halfV - 1.2) && runStartV !== null) {
          const runEndV = ok ? v : v - stepV;
          const spanV = runEndV - runStartV + stepV * 0.72;
          if (spanV >= 4.2) {
            const midV = (runStartV + runEndV) * 0.5;
            const wp = toWorld(u, midV);
            const g = createPitchedRoofPrismGeometry(spanV, stepU * 1.26, ridgeH, 0.28);
            crimsonParts.push(
              normalizeAndTransformPart(g, wp.x, roofBaseY, wp.z, 0, frame.yawRadians + Math.PI / 2, 0),
            );
            g.dispose();
          }
          runStartV = null;
        }
      }
    }
  }
}

/**
 * Adds a stepped Neo-Gothic sandstone gable pediment topped with a carved stone Latin cross
 * (seen on Saint Joseph's Convent School in 0E8D15wBmB_...webp).
 */
function addSteppedGothicCrossGable(
  sandstoneParts: THREE.BufferGeometry[],
  carvedParts: THREE.BufferGeometry[],
  boxProto: THREE.BufferGeometry,
  x: number,
  yBase: number,
  z: number,
  yaw: number,
  width: number,
  height: number,
): void {
  const pushG = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    lx: number,
    ly: number,
    lz: number,
  ) => {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    target.push(normalizeAndTransformPart(boxProto, wx, yBase + ly, wz, 0, yaw, 0, w, h, d));
  };

  const steps = 4;
  const stepH = height / (steps + 0.5);
  for (let s = 0; s < steps; s++) {
    const frac = 1 - s / steps;
    const sw = Math.max(1.2, width * frac);
    const sy = s * stepH + stepH * 0.5;
    pushG(sandstoneParts, sw, stepH, 0.42, 0, sy, -0.06);
    pushG(carvedParts, sw + 0.14, 0.12, 0.5, 0, (s + 1) * stepH, -0.06);
  }
  // Summit stone Latin Cross
  const crossBase = steps * stepH + 0.06;
  pushG(carvedParts, 0.22, 1.32, 0.22, 0, crossBase + 0.66, -0.06);
  pushG(carvedParts, 0.78, 0.18, 0.22, 0, crossBase + 0.92, -0.06);
}

/**
 * Reconstructs Saint Joseph's Convent School (`way/531453841`) & East Wing (`way/531453836`):
 * - Two-story warm golden-ochre Gizri sandstone ashlar wings over granite plinth
 * - Ground & Upper pointed-arch Gothic verandah arcades with carved pilasters & teak shutters
 * - Crenellated Neo-Gothic sandstone merlon parapet + stepped gables topped with stone crosses
 * - Steep crimson-red corrugated pitched roofs tucked cleanly behind the parapet
 */
function buildHeritageConventSchool(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  options: {
    id: string;
    bodyH: number;
    ridgeH: number;
    groupName: string;
    shutterIdPrefix: string;
    shutterLabelPrefix: string;
    maxShutters: number;
    courtyardTarget: LocalPoint2D;
    collectShutter: (bay: ParishShutterBayPlacement) => void;
    collectLampLanterns: (lanterns: Array<{ x: number; y: number; z: number; yaw: number }>, switchPos: { x: number; y: number; z: number; yaw: number }, center: { x: number; y: number; z: number }) => void;
    onInteractiveEdgeSelected?: (edge: PolygonEdge) => void;
    doorSpec: StPatricksParishDoorSpec | null;
    tex: ParishInteriorMaterialLibrary;
    extraMaterials: THREE.Material[];
    collectInterior: (res: ParishInteriorBuildResult) => void;
  },
  nightAnchors: NightLightAnchor[],
): THREE.Group {
  const group = new THREE.Group();
  group.name = options.groupName;
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  const plinthH = 0.48;
  const wallTopY = plinthH + options.bodyH;
  const midBeltY = plinthH + options.bodyH * 0.5;

  const sandstoneParts: THREE.BufferGeometry[] = [];
  const carvedParts: THREE.BufferGeometry[] = [];
  const crimsonParts: THREE.BufferGeometry[] = [];
  const shadowParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const louverParts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];
  const ironParts: THREE.BufferGeometry[] = [];
  const boxProto = new THREE.BoxGeometry(1, 1, 1);

  const pushBox = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    ry: number = 0,
    uvScale: number = 0.24,
  ) => {
    const g = createBoxGeometryWorldUV(w, h, d, uvScale);
    target.push(normalizeAndTransformPart(g, x, y, z, 0, ry, 0, 1, 1, 1));
    g.dispose();
  };

  // Perimeter stone apron + granite plinth + main Gizri sandstone shell
  const edges = extractEdges(clean, 2.2);
  for (const edge of edges) {
    pushBox(
      sandstoneParts,
      edge.len + 0.12,
      0.04,
      2.6,
      edge.midX + edge.outX * 1.2,
      0.02,
      edge.midZ + edge.outZ * 1.2,
      edge.yaw,
      0.22,
    );
  }
  if (options.doorSpec) {
    const builtShell = buildHollowParishShellAndInterior({
      clean,
      doorSpec: options.doorSpec,
      wallMat: materials.gizriSandstone,
      trimMat: materials.empressCarvedStone,
      materials,
      tex: options.tex,
      castShadows,
      trackGeo,
      extraMaterials: options.extraMaterials,
    });
    group.add(builtShell.group);
    options.collectInterior(builtShell);
  } else {
    const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, {
      innerRings: b.innerRingsLocal,
      baseY: 0,
      uvScale: 0.18,
    });
    if (plinthGeo) {
      group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, `${options.id}_plinth`, false));
    }
    const bodyGeo = createExtrudedFootprintGeometry(clean, options.bodyH, {
      innerRings: b.innerRingsLocal,
      baseY: plinthH,
      uvScale: 0.18,
    });
    if (bodyGeo) {
      group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, `${options.id}_sandstone_body`, castShadows));
    }
  }

  // Edge-articulated pilasters, stringcourses, 2-tier pointed-arch verandah arcades, crenellations & cross gables
  const interactiveEdge = selectCourtyardFacingEdge(edges, options.courtyardTarget, 5.5);
  if (interactiveEdge) {
    options.onInteractiveEdgeSelected?.(interactiveEdge);
  }
  let gableCount = 0;
  let lightAnchorCount = 0;
  let shutterAddedCount = 0;
  for (const edge of edges) {
    const cos = Math.cos(edge.yaw);
    const sin = Math.sin(edge.yaw);
    const toEdgeWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
      edge.midX + lx * cos + lz * sin,
      ly,
      edge.midZ - lx * sin + lz * cos,
    ];

    // Corner pilaster piers
    for (const endX of [-edge.len * 0.5 + 0.22, edge.len * 0.5 - 0.22]) {
      const [px, py, pz] = toEdgeWorld(endX, plinthH + options.bodyH * 0.5, 0.08);
      pushBox(carvedParts, 0.52, options.bodyH + 0.3, 0.36, px, py, pz, edge.yaw, 0.25);
    }

    // Mid-level sandstone stringcourse + top eaves cornice + parapet wall + Neo-Gothic crenellated merlons
    const [mx1, my1, mz1] = toEdgeWorld(0, midBeltY, 0.12);
    pushBox(carvedParts, edge.len + 0.14, 0.34, 0.32, mx1, my1, mz1, edge.yaw, 0.26);

    const [mx2, my2, mz2] = toEdgeWorld(0, wallTopY + 0.04, 0.14);
    pushBox(carvedParts, edge.len + 0.18, 0.42, 0.38, mx2, my2, mz2, edge.yaw, 0.26);

    const [pxWall, pyWall, pzWall] = toEdgeWorld(0, wallTopY + 0.52, -0.05);
    pushBox(sandstoneParts, edge.len, 0.62, 0.28, pxWall, pyWall, pzWall, edge.yaw, 0.24);

    // Merlon crenellations every ~1.75m along cornice
    if (edge.len >= 4.0) {
      const merlonCount = Math.max(2, Math.floor(edge.len / 1.75));
      for (let m = 0; m < merlonCount; m++) {
        const lx = -edge.len * 0.45 + (m / Math.max(1, merlonCount - 1)) * (edge.len * 0.9);
        const [kx, ky, kz] = toEdgeWorld(lx, wallTopY + 0.98, -0.05);
        pushBox(carvedParts, 0.68, 0.34, 0.32, kx, ky, kz, edge.yaw, 0.28);
      }
    }

    // Pointed-arch verandah colonnade or arched bays along edges >= 5.5m
    if (edge.len >= 5.5) {
      const bays = Math.max(2, Math.round((edge.len - 1.2) / 3.2));
      const arcadeW = Math.max(3.6, edge.len - 1.1);
      const groundH = options.bodyH * 0.49;
      const upperH = options.bodyH * 0.48;

      // Ground & Upper pointed-arch verandah arcades
      for (const [tierIdx, tierBaseY, tierH] of [
        [0, plinthH, groundH],
        [1, midBeltY + 0.12, upperH],
      ] as const) {
        const isDoorEdge =
          options.doorSpec !== null &&
          Math.hypot(edge.midX - options.doorSpec.centerX, edge.midZ - options.doorSpec.centerZ) < 0.25;
        const doorClearHalf = options.doorSpec ? options.doorSpec.doorWidth * 0.5 + 0.55 : 0;

        // Ground & Upper pointed-arch verandah arcades (leave center doorway open on entrance edge!)
        if (!(tierIdx === 0 && isDoorEdge)) {
          const arcadeGeo = createPointedArchArcadeWallGeometry(arcadeW, tierH, 0.34, bays, {
            archWidthRatio: 0.64,
            archSpringY: tierH * 0.56,
            archApexY: tierH * 0.86,
            uvScale: 0.24,
          });
          const [ax, ay, az] = toEdgeWorld(0, tierBaseY, 0.22);
          sandstoneParts.push(normalizeAndTransformPart(arcadeGeo, ax, ay, az, 0, edge.yaw, 0));
          arcadeGeo.dispose();

          // Deep verandah shadow backing (skip across doorway!)
          const [sx, sy, sz] = toEdgeWorld(0, tierBaseY + tierH * 0.48, 0.04);
          pushBox(shadowParts, arcadeW - 0.5, tierH * 0.86, 0.08, sx, sy, sz, edge.yaw, 0.3);
        }

        const bayW = arcadeW / bays;
        for (let bIdx = 0; bIdx < bays; bIdx++) {
          const bx = -arcadeW * 0.5 + (bIdx + 0.5) * bayW;
          if (tierIdx === 0 && isDoorEdge && Math.abs(bx) < doorClearHalf) {
            if (edge === interactiveEdge && shutterAddedCount < options.maxShutters) {
              // Keep shutter count intact by shifting onto clear side wall beside the doorway
              const idx = shutterAddedCount;
              shutterAddedCount += 1;
              const shiftX = (idx % 2 === 0 ? -1 : 1) * Math.min(edge.len * 0.38, doorClearHalf + 1.05);
              const [slx, sly, slz] = toEdgeWorld(shiftX, tierBaseY + tierH * 0.42, 0.09);
              options.collectShutter({
                id: `${options.shutterIdPrefix}_${idx}`,
                label: `${options.shutterLabelPrefix} Bay ${idx + 1}`,
                x: slx + edge.outX * 0.04,
                y: sly,
                z: slz + edge.outZ * 0.04,
                yaw: edge.yaw,
                width: Math.min(1.2, bayW * 0.42),
                height: tierH * 0.56,
                leafMat: materials.gothicTimberLouver,
                defaultOpen: idx % 2 === 1,
              });
            }
            continue;
          }
          const [lx, ly, lz] = toEdgeWorld(bx, tierBaseY + tierH * 0.42, 0.09);
          const bayShutterW = Math.min(1.35, bayW * 0.46);
          const bayShutterH = tierH * 0.56;
          if (
            tierIdx === 0 &&
            edge === interactiveEdge &&
            shutterAddedCount < options.maxShutters
          ) {
            const idx = shutterAddedCount;
            shutterAddedCount += 1;
            options.collectShutter({
              id: `${options.shutterIdPrefix}_${idx}`,
              label: `${options.shutterLabelPrefix} Bay ${idx + 1}`,
              x: lx + edge.outX * 0.04,
              y: ly,
              z: lz + edge.outZ * 0.04,
              yaw: edge.yaw,
              width: bayShutterW,
              height: bayShutterH,
              leafMat: materials.gothicTimberLouver,
              defaultOpen: idx % 2 === 1,
            });
          } else {
            pushBox(
              tierIdx === 0 ? louverParts : glassParts,
              bayShutterW,
              bayShutterH,
              0.08,
              lx,
              ly,
              lz,
              edge.yaw,
              0.4,
            );
          }
          if (tierIdx === 1) {
            // Wrought-iron upper verandah balcony guard railing
            const [rx, ry, rz] = toEdgeWorld(bx, tierBaseY + 0.86, 0.28);
            pushBox(ironParts, bayW * 0.62, 0.07, 0.07, rx, ry, rz, edge.yaw, 0.5);
          }
        }
      }

      // Courtyard-facing heritage wall sconces & architectural floodlight anchors
      if (edge === interactiveEdge) {
        const lanterns: Array<{ x: number; y: number; z: number; yaw: number }> = [];
        for (const side of [-1, 1]) {
          const [gx, gy, gz] = toEdgeWorld(side * Math.min(7.5, edge.len * 0.24), plinthH + 3.4, 0.46);
          lanterns.push({ x: gx, y: gy, z: gz, yaw: edge.yaw });
        }
        const [sx, sy, sz] = toEdgeWorld(-Math.min(5.2, edge.len * 0.18), plinthH + 0.95, 0.36);
        const [cx, cy, cz] = toEdgeWorld(0, plinthH + 3.6, 2.8);
        options.collectLampLanterns(
          lanterns,
          { x: sx, y: sy, z: sz, yaw: edge.yaw },
          { x: cx, y: cy, z: cz },
        );
      }
      if (edge.len >= 12.5 && lightAnchorCount < 4) {
        const facesCathedral = edge.midX * edge.outX + edge.midZ * edge.outZ < 0 || edge.outZ < -0.25;
        if (facesCathedral || edge.len >= 28) {
          lightAnchorCount += 1;
          nightAnchors.push({
            x: edge.midX + edge.outX * 6.5,
            y: 6.2,
            z: edge.midZ + edge.outZ * 6.5,
            colorHex: 0xffc778,
            maxIntensity: 42,
            distance: 44,
          });
          // Wall lantern fixtures flanking center bays on non-interactive secondary facades
          if (edge !== interactiveEdge) {
            for (const side of [-1, 1]) {
              const [gx, gy, gz] = toEdgeWorld(side * Math.min(8.5, edge.len * 0.25), plinthH + 3.4, 0.44);
              glowParts.push(
                normalizeAndTransformPart(new THREE.SphereGeometry(0.16, 8, 6), gx, gy, gz),
              );
              pushBox(ironParts, 0.09, 0.24, 0.24, gx - edge.outX * 0.1, gy - 0.14, gz - edge.outZ * 0.1, edge.yaw, 0.5);
            }
          }
        }
      }
    }

    // Stepped Neo-Gothic Sandstone Cross Gables on prominent North/West/South gable wings (seen in 0E8D15wBmB)
    if (edge.len >= 8.2 && edge.len <= 24.5 && gableCount < 3) {
      const facesWestOrNorth = edge.outZ < -0.2 || edge.outX < -0.2;
      if (facesWestOrNorth || edge.len <= 14.5) {
        gableCount += 1;
        const [gx, gy, gz] = toEdgeWorld(0, wallTopY + 0.72, -0.02);
        addSteppedGothicCrossGable(
          sandstoneParts,
          carvedParts,
          boxProto,
          gx,
          gy,
          gz,
          edge.yaw,
          Math.min(7.4, edge.len * 0.62),
          2.45,
        );
      }
    }
  }

  // Contained steep crimson-red corrugated pitched roofs tucked strictly inside polygon footprint
  addContainedPitchedRoofs(clean, wallTopY + 0.12, options.ridgeH, crimsonParts);

  const flush = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string, cast: boolean) => {
    const merged = mergeNormalizedParts(parts, trackGeo);
    if (merged) group.add(makeMesh(merged, mat, name, cast));
  };
  flush(sandstoneParts, materials.gizriSandstone, `${options.id}_merged_sandstone`, castShadows);
  flush(carvedParts, materials.empressCarvedStone, `${options.id}_merged_carved`, castShadows);
  flush(crimsonParts, materials.cathedralCrimsonRoof, `${options.id}_merged_crimson_roof`, castShadows);
  flush(shadowParts, materials.archInteriorShadow, `${options.id}_merged_arcade_shadow`, false);
  flush(glassParts, materials.heritageGlass, `${options.id}_merged_glass`, false);
  flush(louverParts, materials.gothicTimberLouver, `${options.id}_merged_louvers`, false);
  flush(glowParts, materials.marketLanternGlow, `${options.id}_merged_lanterns`, false);
  flush(ironParts, materials.wroughtIron, `${options.id}_merged_iron`, false);

  boxProto.dispose();
  return group;
}

/**
 * Reconstructs the 2-story St. Patrick's Cathedral Pastoral Hall (`way/531453834`, NE inside compound)
 * and Parish Rectory (`way/531453833`), directly matching the aerial photographs:
 * - Clean cream-plaster colonial walls over granite plinth
 * - Signature deep-green painted verandah colonnade & fascia trim (`way/531453834`)
 * - Angled rooftop photovoltaic solar panel racks on the Pastoral Hall roof (`images_1e2a059d.jpeg`)
 */
function buildPastoralHallAndRectory(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  options: {
    id: string;
    hasGreenVerandah: boolean;
    hasSolarRoof: boolean;
    bodyH: number;
    groupName: string;
    shutterIdPrefix: string;
    shutterLabelPrefix: string;
    maxShutters: number;
    courtyardTarget: LocalPoint2D;
    collectShutter: (bay: ParishShutterBayPlacement) => void;
    collectLampLanterns?: (lanterns: Array<{ x: number; y: number; z: number; yaw: number }>, switchPos: { x: number; y: number; z: number; yaw: number }, center: { x: number; y: number; z: number }) => void;
    onInteractiveEdgeSelected?: (edge: PolygonEdge) => void;
    doorSpec: StPatricksParishDoorSpec | null;
    tex: ParishInteriorMaterialLibrary;
    extraMaterials: THREE.Material[];
    collectInterior: (res: ParishInteriorBuildResult) => void;
  },
  nightAnchors: NightLightAnchor[],
): THREE.Group {
  const group = new THREE.Group();
  group.name = options.groupName;
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  const plinthH = 0.42;
  const wallTopY = plinthH + options.bodyH;
  const midY = plinthH + options.bodyH * 0.5;

  const plasterParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const greenParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const louverParts: THREE.BufferGeometry[] = [];
  const steelParts: THREE.BufferGeometry[] = [];
  const shadowParts: THREE.BufferGeometry[] = [];

  const pushBox = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    ry: number = 0,
    rx: number = 0,
    uvScale: number = 0.24,
  ) => {
    const g = createBoxGeometryWorldUV(w, h, d, uvScale);
    target.push(normalizeAndTransformPart(g, x, y, z, rx, ry, 0, 1, 1, 1));
    g.dispose();
  };

  if (options.doorSpec) {
    const builtShell = buildHollowParishShellAndInterior({
      clean,
      doorSpec: options.doorSpec,
      wallMat: materials.empressInteriorPlaster,
      trimMat: options.hasGreenVerandah ? materials.empressParkMastGreen : materials.gizriSandstone,
      materials,
      tex: options.tex,
      castShadows,
      trackGeo,
      extraMaterials: options.extraMaterials,
    });
    group.add(builtShell.group);
    options.collectInterior(builtShell);
  } else {
    const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, { baseY: 0, uvScale: 0.18 });
    if (plinthGeo) {
      group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, `${options.id}_plinth`, false));
    }
    const bodyGeo = createExtrudedFootprintGeometry(clean, options.bodyH, { baseY: plinthH, uvScale: 0.18 });
    if (bodyGeo) {
      group.add(makeMesh(trackGeo(bodyGeo), materials.empressInteriorPlaster, `${options.id}_body`, castShadows));
    }
  }

  const edges = extractEdges(clean, 2.0);
  const interactiveEdge = selectCourtyardFacingEdge(edges, options.courtyardTarget, 4.2);
  if (interactiveEdge) {
    options.onInteractiveEdgeSelected?.(interactiveEdge);
  }
  let shutterAddedCount = 0;
  for (const edge of edges) {
    const cos = Math.cos(edge.yaw);
    const sin = Math.sin(edge.yaw);
    const toEdge = (lx: number, ly: number, lz: number): [number, number, number] => [
      edge.midX + lx * cos + lz * sin,
      ly,
      edge.midZ - lx * sin + lz * cos,
    ];

    // Parapet & eaves cornice
    const [cx, cy, cz] = toEdge(0, wallTopY + 0.05, 0.12);
    pushBox(
      options.hasGreenVerandah ? greenParts : trimParts,
      edge.len + 0.16,
      0.34,
      0.32,
      cx,
      cy,
      cz,
      edge.yaw,
    );
    const [px, py, pz] = toEdge(0, wallTopY + 0.48, -0.04);
    pushBox(plasterParts, edge.len, 0.64, 0.28, px, py, pz, edge.yaw);

    // Mid-level balcony slab / belt course
    const [bx, by, bz] = toEdge(0, midY, 0.18);
    pushBox(
      options.hasGreenVerandah ? greenParts : trimParts,
      edge.len + 0.14,
      0.28,
      0.4,
      bx,
      by,
      bz,
      edge.yaw,
    );

    // Window & verandah bays
    if (edge.len >= 3.8) {
      const bays = Math.max(1, Math.round((edge.len - 1.0) / 3.1));
      const spanW = edge.len - 1.0;
      const bayW = spanW / bays;
      for (let bIdx = 0; bIdx < bays; bIdx++) {
        const lx = -spanW * 0.5 + (bIdx + 0.5) * bayW;
        const isDoorEdge =
          options.doorSpec !== null &&
          Math.hypot(edge.midX - options.doorSpec.centerX, edge.midZ - options.doorSpec.centerZ) < 0.25;
        const doorClearHalf = options.doorSpec ? options.doorSpec.doorWidth * 0.5 + 0.55 : 0;

        for (const [fIdx, wy] of [plinthH + 1.85, midY + 1.85].entries()) {
          if (fIdx === 0 && isDoorEdge && Math.abs(lx) < doorClearHalf) {
            if (edge === interactiveEdge && shutterAddedCount < options.maxShutters) {
              const idx = shutterAddedCount;
              shutterAddedCount += 1;
              const shiftX = (idx % 2 === 0 ? -1 : 1) * Math.min(edge.len * 0.36, doorClearHalf + 1.0);
              const [swx, swy, swz] = toEdge(shiftX, wy, 0.06);
              options.collectShutter({
                id: `${options.shutterIdPrefix}_${idx}`,
                label: `${options.shutterLabelPrefix} Bay ${idx + 1}`,
                x: swx + edge.outX * 0.06,
                y: swy,
                z: swz + edge.outZ * 0.06,
                yaw: edge.yaw,
                width: Math.min(1.2, bayW * 0.42),
                height: 1.95,
                leafMat: options.hasGreenVerandah
                  ? materials.empressParkMastGreen
                  : materials.gothicTimberLouver,
                defaultOpen: idx % 2 === 0,
              });
            }
            continue;
          }
          const [wx, wpy, wz] = toEdge(lx, wy, 0.06);
          pushBox(shadowParts, Math.min(1.5, bayW * 0.52), 2.15, 0.08, wx, wpy, wz, edge.yaw);
          const shW = Math.min(1.36, bayW * 0.46);
          if (fIdx === 0 && edge === interactiveEdge && shutterAddedCount < options.maxShutters) {
            const idx = shutterAddedCount;
            shutterAddedCount += 1;
            options.collectShutter({
              id: `${options.shutterIdPrefix}_${idx}`,
              label: `${options.shutterLabelPrefix} Bay ${idx + 1}`,
              x: wx + edge.outX * 0.06,
              y: wpy,
              z: wz + edge.outZ * 0.06,
              yaw: edge.yaw,
              width: shW,
              height: 1.95,
              leafMat: options.hasGreenVerandah
                ? materials.empressParkMastGreen
                : materials.gothicTimberLouver,
              defaultOpen: idx % 2 === 0,
            });
          } else {
            pushBox(
              fIdx === 0 && options.hasGreenVerandah ? louverParts : glassParts,
              shW,
              1.95,
              0.09,
              wx + edge.outX * 0.04,
              wpy,
              wz + edge.outZ * 0.04,
              edge.yaw,
            );
          }
        }
        // Verandah pilasters
        if (options.hasGreenVerandah && edge.len >= 9.0) {
          const [colX, colY, colZ] = toEdge(lx - bayW * 0.46, plinthH + options.bodyH * 0.5, 0.22);
          pushBox(greenParts, 0.34, options.bodyH, 0.34, colX, colY, colZ, edge.yaw);
        }
      }

      if (edge === interactiveEdge && options.collectLampLanterns) {
        const lanterns: Array<{ x: number; y: number; z: number; yaw: number }> = [];
        for (const side of [-1, 1]) {
          const [gx, gy, gz] = toEdge(side * Math.min(5.8, edge.len * 0.25), plinthH + 3.25, 0.46);
          lanterns.push({ x: gx, y: gy, z: gz, yaw: edge.yaw });
        }
        const [sx, sy, sz] = toEdge(-Math.min(4.2, edge.len * 0.16), plinthH + 0.95, 0.38);
        const [cx, cy, cz] = toEdge(0, plinthH + 3.4, 2.4);
        options.collectLampLanterns(
          lanterns,
          { x: sx, y: sy, z: sz, yaw: edge.yaw },
          { x: cx, y: cy, z: cz },
        );
      }
    }
  }

  // Rooftop Solar-Panel Arrays (verified strictly inside polygon footprint!)
  if (options.hasSolarRoof) {
    const frame = computeOrientedFrameFromFootprint(clean);
    const cos = Math.cos(frame.yawRadians);
    const sin = Math.sin(frame.yawRadians);
    const panelW = 2.4;
    const panelD = 1.65;
    for (let u = -frame.widthU * 0.42; u <= frame.widthU * 0.42; u += 3.1) {
      for (let v = -frame.depthV * 0.38; v <= frame.depthV * 0.38; v += 2.6) {
        const wx = frame.centerX + u * cos + v * sin;
        const wz = frame.centerZ - u * sin + v * cos;
        if (!pointInPolygonXZ({ x: wx, z: wz }, clean) || distToRingXZ({ x: wx, z: wz }, clean) < 1.85) {
          continue;
        }
        // Steel mounting legs + tilted photovoltaic glass collector
        pushBox(steelParts, panelW * 0.72, 0.46, 0.14, wx, wallTopY + 0.24, wz, frame.yawRadians);
        pushBox(steelParts, panelW + 0.1, 0.06, panelD + 0.1, wx, wallTopY + 0.48, wz, frame.yawRadians, 0.28);
        pushBox(glassParts, panelW, 0.07, panelD, wx, wallTopY + 0.51, wz, frame.yawRadians, 0.28, 0.45);
      }
    }

    // Soft warm night anchor on the West/Cathedral-facing side of Pastoral Hall
    nightAnchors.push({
      x: b.centroidLocal.x - 10.5,
      y: 5.4,
      z: b.centroidLocal.z + 6.5,
      colorHex: 0xffce8a,
      maxIntensity: 32,
      distance: 36,
    });
  }

  const flush = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string, cast: boolean) => {
    const merged = mergeNormalizedParts(parts, trackGeo);
    if (merged) group.add(makeMesh(merged, mat, name, cast));
  };
  flush(plasterParts, materials.empressInteriorPlaster, `${options.id}_merged_plaster`, false);
  flush(trimParts, materials.gizriSandstone, `${options.id}_merged_sandstone_trim`, false);
  flush(greenParts, materials.empressParkMastGreen, `${options.id}_merged_green_verandah`, castShadows);
  flush(glassParts, materials.heritageGlass, `${options.id}_merged_glass`, false);
  flush(louverParts, materials.gothicTimberLouver, `${options.id}_merged_louvers`, false);
  flush(steelParts, materials.empressTrussSteel, `${options.id}_merged_solar_steel`, false);
  flush(shadowParts, materials.archInteriorShadow, `${options.id}_merged_shadow`, false);

  return group;
}

/**
 * Reconstructs small courtyard-bordering parish/school sandstone pavilions & West gatehouse
 * (`way/531453843`, `way/724440498`, `way/724440499`, `way/724440493`).
 */
function buildSandstoneParishPavilion(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  options: {
    id: string;
    bodyH: number;
    groupName: string;
    shutterId?: string;
    shutterLabel?: string;
    courtyardTarget?: LocalPoint2D;
    collectShutter?: (bay: ParishShutterBayPlacement) => void;
    collectLampLanterns?: (lanterns: Array<{ x: number; y: number; z: number; yaw: number }>, switchPos: { x: number; y: number; z: number; yaw: number }, center: { x: number; y: number; z: number }) => void;
    onInteractiveEdgeSelected?: (edge: PolygonEdge) => void;
    doorSpec: StPatricksParishDoorSpec | null;
    tex: ParishInteriorMaterialLibrary;
    extraMaterials: THREE.Material[];
    collectInterior: (res: ParishInteriorBuildResult) => void;
  },
): THREE.Group {
  const group = new THREE.Group();
  group.name = options.groupName;
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  const plinthH = 0.36;
  const wallTopY = plinthH + options.bodyH;
  const sandstoneParts: THREE.BufferGeometry[] = [];
  const carvedParts: THREE.BufferGeometry[] = [];
  const crimsonParts: THREE.BufferGeometry[] = [];
  const louverParts: THREE.BufferGeometry[] = [];
  const shadowParts: THREE.BufferGeometry[] = [];

  const pushBox = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    ry: number = 0,
    uvScale: number = 0.24,
  ) => {
    const g = createBoxGeometryWorldUV(w, h, d, uvScale);
    target.push(normalizeAndTransformPart(g, x, y, z, 0, ry, 0, 1, 1, 1));
    g.dispose();
  };

  if (options.doorSpec) {
    const builtShell = buildHollowParishShellAndInterior({
      clean,
      doorSpec: options.doorSpec,
      wallMat: materials.gizriSandstone,
      trimMat: materials.empressCarvedStone,
      materials,
      tex: options.tex,
      castShadows,
      trackGeo,
      extraMaterials: options.extraMaterials,
    });
    group.add(builtShell.group);
    options.collectInterior(builtShell);
  } else {
    const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, { baseY: 0, uvScale: 0.18 });
    if (plinthGeo) {
      group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, `${options.id}_plinth`, false));
    }
    const bodyGeo = createExtrudedFootprintGeometry(clean, options.bodyH, { baseY: plinthH, uvScale: 0.2 });
    if (bodyGeo) {
      group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, `${options.id}_sandstone_body`, castShadows));
    }
  }

  const edges = extractEdges(clean, 2.0);
  const interactiveEdge =
    options.courtyardTarget ? selectCourtyardFacingEdge(edges, options.courtyardTarget, 4.2) : null;
  if (interactiveEdge) {
    options.onInteractiveEdgeSelected?.(interactiveEdge);
  }
  let shutterAdded = false;
  for (const edge of edges) {
    const cos = Math.cos(edge.yaw);
    const sin = Math.sin(edge.yaw);
    const toEdge = (lx: number, ly: number, lz: number): [number, number, number] => [
      edge.midX + lx * cos + lz * sin,
      ly,
      edge.midZ - lx * sin + lz * cos,
    ];
    for (const endX of [-edge.len * 0.5 + 0.18, edge.len * 0.5 - 0.18]) {
      const [px, py, pz] = toEdge(endX, plinthH + options.bodyH * 0.5, 0.06);
      pushBox(carvedParts, 0.38, options.bodyH + 0.18, 0.26, px, py, pz, edge.yaw);
    }
    const [cx, cy, cz] = toEdge(0, wallTopY + 0.04, 0.1);
    pushBox(carvedParts, edge.len + 0.12, 0.3, 0.3, cx, cy, cz, edge.yaw);
    const [pxWall, pyWall, pzWall] = toEdge(0, wallTopY + 0.36, -0.04);
    pushBox(sandstoneParts, edge.len, 0.42, 0.24, pxWall, pyWall, pzWall, edge.yaw);

    if (edge.len >= 4.2) {
      const bays = Math.max(1, Math.round((edge.len - 0.8) / 3.0));
      const arcadeW = edge.len - 0.8;
      const isDoorEdge =
        options.doorSpec !== null &&
        Math.hypot(edge.midX - options.doorSpec.centerX, edge.midZ - options.doorSpec.centerZ) < 0.25;
      const doorClearHalf = options.doorSpec ? options.doorSpec.doorWidth * 0.5 + 0.48 : 0;

      if (!isDoorEdge) {
        const arcadeGeo = createPointedArchArcadeWallGeometry(arcadeW, Math.min(3.8, options.bodyH * 0.88), 0.24, bays, {
          archWidthRatio: 0.58,
          archSpringY: 1.9,
          archApexY: Math.min(3.2, options.bodyH * 0.72),
          uvScale: 0.24,
        });
        const [ax, ay, az] = toEdge(0, plinthH, 0.14);
        carvedParts.push(normalizeAndTransformPart(arcadeGeo, ax, ay, az, 0, edge.yaw, 0));
        arcadeGeo.dispose();

        const [sx, sy, sz] = toEdge(0, plinthH + 1.65, 0.03);
        pushBox(shadowParts, arcadeW - 0.4, 2.75, 0.08, sx, sy, sz, edge.yaw);
      }
      const bayW = arcadeW / bays;
      for (let k = 0; k < bays; k++) {
        const bx = -arcadeW * 0.5 + (k + 0.5) * bayW;
        if (isDoorEdge && Math.abs(bx) < doorClearHalf) {
          if (
            edge === interactiveEdge &&
            !shutterAdded &&
            options.collectShutter &&
            options.shutterId &&
            options.shutterLabel
          ) {
            shutterAdded = true;
            const shiftX = Math.min(edge.len * 0.36, doorClearHalf + 0.82);
            const [slx, sly, slz] = toEdge(shiftX, plinthH + 1.55, 0.06);
            options.collectShutter({
              id: options.shutterId,
              label: options.shutterLabel,
              x: slx + edge.outX * 0.05,
              y: sly,
              z: slz + edge.outZ * 0.05,
              yaw: edge.yaw,
              width: Math.min(1.05, bayW * 0.4),
              height: 2.1,
              leafMat: materials.gothicTimberLouver,
              defaultOpen: false,
            });
          }
          continue;
        }
        const [lx, ly, lz] = toEdge(bx, plinthH + 1.55, 0.06);
        const shW = Math.min(1.15, bayW * 0.44);
        if (
          edge === interactiveEdge &&
          !shutterAdded &&
          k === 0 &&
          options.collectShutter &&
          options.shutterId &&
          options.shutterLabel
        ) {
          shutterAdded = true;
          options.collectShutter({
            id: options.shutterId,
            label: options.shutterLabel,
            x: lx + edge.outX * 0.05,
            y: ly,
            z: lz + edge.outZ * 0.05,
            yaw: edge.yaw,
            width: shW,
            height: 2.1,
            leafMat: materials.gothicTimberLouver,
            defaultOpen: false,
          });
        } else {
          pushBox(louverParts, shW, 2.1, 0.08, lx, ly, lz, edge.yaw, 0.4);
        }
      }

      if (edge === interactiveEdge && options.collectLampLanterns) {
        const [gx, gy, gz] = toEdge(0, plinthH + 3.0, 0.42);
        const [swx, swy, swz] = toEdge(Math.min(1.8, edge.len * 0.28), plinthH + 0.95, 0.34);
        const [cx, cy, cz] = toEdge(0, plinthH + 3.1, 2.2);
        options.collectLampLanterns(
          [{ x: gx, y: gy, z: gz, yaw: edge.yaw }],
          { x: swx, y: swy, z: swz, yaw: edge.yaw },
          { x: cx, y: cy, z: cz },
        );
      }
    }
  }

  addContainedPitchedRoofs(clean, wallTopY + 0.06, 1.35, crimsonParts);

  const flush = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string, cast: boolean) => {
    const merged = mergeNormalizedParts(parts, trackGeo);
    if (merged) group.add(makeMesh(merged, mat, name, cast));
  };
  flush(sandstoneParts, materials.gizriSandstone, `${options.id}_merged_sandstone`, false);
  flush(carvedParts, materials.empressCarvedStone, `${options.id}_merged_carved`, false);
  flush(crimsonParts, materials.cathedralCrimsonRoof, `${options.id}_merged_crimson_roof`, castShadows);
  flush(louverParts, materials.gothicTimberLouver, `${options.id}_merged_louvers`, false);
  flush(shadowParts, materials.archInteriorShadow, `${options.id}_merged_shadow`, false);

  return group;
}

/**
 * Builds all permanent St. Patrick's precinct parish & school buildings on their verified OSM footprints:
 * - Saint Joseph's Convent School (`way/531453841` & East Wing `way/531453836`)
 * - St. Patrick's Cathedral Pastoral Hall (`way/531453834`) & Parish Rectory (`way/531453833`)
 * - Courtyard Sandstone Parish Pavilions & West Gatehouse (`way/531453843`, `724440498`, `724440499`, `724440493`)
 * Excludes any temporary event tents.
 */
export function buildStPatricksParishBuildings(
  buildingsById: Map<string, ProcessedBuilding>,
  materials: HeritageMaterials,
  castShadows: boolean,
): ParishBuildingsBuildResult {
  const group = new THREE.Group();
  group.name = 'hero_st_patricks_parish_buildings';
  const geometries: THREE.BufferGeometry[] = [];
  const handledOsmIds: string[] = [];
  const worldNightLightAnchors: NightLightAnchor[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    cast: boolean = castShadows,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  const cathedral = buildingsById.get('way/681523986');
  const monument = buildingsById.get('way/681523988');
  const courtyardTarget: LocalPoint2D = monument?.centroidLocal ?? cathedral?.centroidLocal ?? { x: 487.38, z: 67.23 };

  const shutterBays: ParishShutterBayPlacement[] = [];
  const lampClusters: ParishLampClusterPlacement[] = [];
  const plaqueSpecs: ParishPlaqueSpec[] = [];
  const parishDoors: StPatricksParishDoorRig[] = [];
  const parishRoomDoors: StPatricksParishDoorRig[] = [];
  const parishInteriorSwitches: StPatricksParishLampRig[] = [];
  const parishCeilingFans: StPatricksParishInteractiveRig['ceilingFans'] = [];
  const parishFanSwitches: StPatricksParishInteractiveRig['fanSwitches'] = [];
  const parishTaps: StPatricksParishInteractiveRig['taps'] = [];
  const parishSeats: StPatricksParishInteractiveRig['seats'] = [];
  const parishInfoBoards: StPatricksParishInteractiveRig['infoBoards'] = [];
  let parishChoirPiano: StPatricksParishInteractiveRig['choirPiano'] = null;
  const tex = createParishInteriorMaterials();
  const extraMaterials: THREE.Material[] = [...tex.allMaterials];
  const collectInterior = (res: ParishInteriorBuildResult) => {
    parishDoors.push(res.doorRig);
    parishInteriorSwitches.push(res.interiorSwitchRig);
    parishRoomDoors.push(...res.roomDoors);
    parishCeilingFans.push(...res.ceilingFans);
    parishFanSwitches.push(res.fanSwitchRig);
    parishTaps.push(...res.taps);
    parishSeats.push(...res.seats);
    parishInfoBoards.push(...res.infoBoards);
    if (res.choirPiano) parishChoirPiano = res.choirPiano;
  };

  const conventLampLanterns: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  let conventSwitchPos: { x: number; y: number; z: number; yaw: number } | null = null;
  let conventLightCenter: { x: number; y: number; z: number } | null = null;

  const pastoralLampLanterns: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  let pastoralSwitchPos: { x: number; y: number; z: number; yaw: number } | null = null;
  let pastoralLightCenter: { x: number; y: number; z: number } | null = null;

  const gatehouseLampLanterns: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  let gatehouseSwitchPos: { x: number; y: number; z: number; yaw: number } | null = null;
  let gatehouseLightCenter: { x: number; y: number; z: number } | null = null;

  const allParishBuildings: ProcessedBuilding[] = [];
  for (const id of ST_PATRICKS_PARISH_BUILDING_IDS) {
    const pb = buildingsById.get(id);
    if (pb) allParishBuildings.push(pb);
  }
  const doorFor = (pb: ProcessedBuilding) =>
    resolveStPatricksParishDoorSpec(pb, courtyardTarget, allParishBuildings);

  const stJosephMain = buildingsById.get('way/531453841');
  if (stJosephMain) {
    group.add(
      buildHeritageConventSchool(
        stJosephMain,
        materials,
        castShadows,
        trackGeo,
        makeMesh,
        {
          id: 'saint_josephs_convent_school',
          groupName: 'hero_saint_josephs_convent_school',
          bodyH: 10.6,
          ridgeH: 3.1,
          shutterIdPrefix: 'stpat_parish_shutter_convent',
          shutterLabelPrefix: 'St. Joseph’s Convent Verandah',
          maxShutters: 4,
          courtyardTarget,
          collectShutter: (bay) => shutterBays.push(bay),
          collectLampLanterns: (lanterns, sw, center) => {
            conventLampLanterns.push(...lanterns);
            conventSwitchPos = sw;
            conventLightCenter = center;
          },
          doorSpec: doorFor(stJosephMain),
          tex,
          extraMaterials,
          collectInterior,
          onInteractiveEdgeSelected: (edge) => {
            plaqueSpecs.push({
              id: 'stpat_plaque_st_josephs_1862',
              eraBadge: 'Founded 1862 · Daughters of the Cross',
              title: 'Saint Joseph’s Convent School',
              subtitle: 'Neo-Gothic Gizri Sandstone Educational Wings',
              body: [
                'Established in 1862 by the Daughters of the Cross, Saint Joseph’s Convent School borders the St. Patrick’s Cathedral precinct in warm golden-ochre Gizri sandstone with two-tier pointed-arch verandahs and crenellated parapets.',
                'Hinged louvered verandah shutters and wrought-iron wall lanterns along its shaded courtyard arcades preserve the 19th-century Saddar educational campus character.',
              ],
              facts: [
                { label: 'Founded', value: '1862 CE' },
                { label: 'Architecture', value: 'Neo-Gothic Sandstone' },
                { label: 'Features', value: '2-Tier Pointed Verandahs' },
                { label: 'Precinct', value: 'St. Patrick’s Compound' },
              ],
              x: edge.midX + edge.outX * 1.45,
              z: edge.midZ + edge.outZ * 1.45,
              rotY: edge.yaw,
            });
          },
        },
        worldNightLightAnchors,
      ),
    );
    handledOsmIds.push(stJosephMain.osmId);
  }

  const stJosephEast = buildingsById.get('way/531453836');
  if (stJosephEast) {
    group.add(
      buildHeritageConventSchool(
        stJosephEast,
        materials,
        castShadows,
        trackGeo,
        makeMesh,
        {
          id: 'saint_josephs_east_wing',
          groupName: 'hero_saint_josephs_east_wing',
          bodyH: 8.4,
          ridgeH: 2.5,
          shutterIdPrefix: 'stpat_parish_shutter_convent_east',
          shutterLabelPrefix: 'St. Joseph’s East Wing',
          maxShutters: 2,
          courtyardTarget,
          collectShutter: (bay) => shutterBays.push(bay),
          collectLampLanterns: (lanterns) => {
            conventLampLanterns.push(...lanterns);
          },
          doorSpec: doorFor(stJosephEast),
          tex,
          extraMaterials,
          collectInterior,
        },
        worldNightLightAnchors,
      ),
    );
    handledOsmIds.push(stJosephEast.osmId);
  }

  if (conventSwitchPos && conventLightCenter) {
    lampClusters.push({
      id: 'stpat_parish_lamps_convent',
      label: 'Convent School Verandah Lamps',
      switchPos: conventSwitchPos,
      lanterns: conventLampLanterns,
      lightCenter: conventLightCenter,
      defaultOn: true,
    });
  }

  const pastoralHall = buildingsById.get('way/531453834');
  if (pastoralHall) {
    group.add(
      buildPastoralHallAndRectory(
        pastoralHall,
        materials,
        castShadows,
        trackGeo,
        makeMesh,
        {
          id: 'cathedral_pastoral_hall',
          groupName: 'hero_cathedral_pastoral_hall',
          hasGreenVerandah: true,
          hasSolarRoof: true,
          bodyH: 7.6,
          shutterIdPrefix: 'stpat_parish_shutter_pastoral',
          shutterLabelPrefix: 'Pastoral Hall Verandah',
          maxShutters: 3,
          courtyardTarget,
          collectShutter: (bay) => shutterBays.push(bay),
          collectLampLanterns: (lanterns, sw, center) => {
            pastoralLampLanterns.push(...lanterns);
            pastoralSwitchPos = sw;
            pastoralLightCenter = center;
          },
          doorSpec: doorFor(pastoralHall),
          tex,
          extraMaterials,
          collectInterior,
          onInteractiveEdgeSelected: (edge) => {
            plaqueSpecs.push({
              id: 'stpat_plaque_pastoral_hall',
              eraBadge: 'Parish Centre · North-East Courtyard',
              title: 'Pastoral Hall & Parish Rectory',
              subtitle: 'Colonial Verandah Hall & Clergy House',
              body: [
                'Anchoring the north-east lawn of St. Patrick’s compound, the two-story Pastoral Hall pairs lime-washed plaster walls with deep-green colonial verandah pilasters and angled rooftop photovoltaic arrays.',
                'Alongside the adjoining Parish Rectory, it hosts parish gatherings, choir rehearsals, and charitable ministries serving Karachi’s oldest Catholic parish.',
              ],
              facts: [
                { label: 'Location', value: 'NE Compound Lawn' },
                { label: 'Style', value: 'Colonial Green Verandah' },
                { label: 'Complex', value: 'Pastoral Hall & Rectory' },
                { label: 'Roof', value: 'Modern Solar Collector Array' },
              ],
              x: edge.midX + edge.outX * 1.45,
              z: edge.midZ + edge.outZ * 1.45,
              rotY: edge.yaw,
            });
          },
        },
        worldNightLightAnchors,
      ),
    );
    handledOsmIds.push(pastoralHall.osmId);
  }

  const parishRectory = buildingsById.get('way/531453833');
  if (parishRectory) {
    group.add(
      buildPastoralHallAndRectory(
        parishRectory,
        materials,
        castShadows,
        trackGeo,
        makeMesh,
        {
          id: 'parish_rectory',
          groupName: 'hero_parish_rectory',
          hasGreenVerandah: false,
          hasSolarRoof: false,
          bodyH: 7.4,
          shutterIdPrefix: 'stpat_parish_shutter_rectory',
          shutterLabelPrefix: 'Parish Rectory Verandah',
          maxShutters: 2,
          courtyardTarget,
          collectShutter: (bay) => shutterBays.push(bay),
          collectLampLanterns: (lanterns) => {
            pastoralLampLanterns.push(...lanterns);
          },
          doorSpec: doorFor(parishRectory),
          tex,
          extraMaterials,
          collectInterior,
        },
        worldNightLightAnchors,
      ),
    );
    handledOsmIds.push(parishRectory.osmId);
  }

  if (pastoralSwitchPos && pastoralLightCenter) {
    lampClusters.push({
      id: 'stpat_parish_lamps_pastoral',
      label: 'Pastoral Hall & Rectory Lamps',
      switchPos: pastoralSwitchPos,
      lanterns: pastoralLampLanterns,
      lightCenter: pastoralLightCenter,
      defaultOn: true,
    });
  }

  for (const [osmId, id, bodyH, shutterId, shutterLabel] of [
    ['way/531453843', 'parish_pavilion_west', 6.4, 'stpat_parish_shutter_pavilion_w_0', 'West Parish Pavilion'],
    ['way/724440498', 'parish_pavilion_center', 4.2, undefined, undefined],
    ['way/724440499', 'parish_pavilion_east', 4.2, undefined, undefined],
    ['way/724440493', 'cathedral_west_gatehouse', 6.4, 'stpat_parish_shutter_gatehouse_0', 'Cathedral West Gatehouse'],
  ] as const) {
    const b = buildingsById.get(osmId);
    if (!b) continue;
    const isGatehouse = osmId === 'way/724440493';
    group.add(
      buildSandstoneParishPavilion(b, materials, castShadows, trackGeo, makeMesh, {
        id,
        groupName: `hero_${id}`,
        bodyH,
        shutterId,
        shutterLabel,
        courtyardTarget: shutterId ? courtyardTarget : undefined,
        collectShutter: shutterId ? (bay) => shutterBays.push(bay) : undefined,
        collectLampLanterns: shutterId
          ? (lanterns, sw, center) => {
              gatehouseLampLanterns.push(...lanterns);
              if (isGatehouse || !gatehouseSwitchPos) {
                gatehouseSwitchPos = sw;
                gatehouseLightCenter = center;
              }
            }
          : undefined,
        doorSpec: doorFor(b),
        tex,
        extraMaterials,
        collectInterior,
        onInteractiveEdgeSelected: isGatehouse
          ? (edge) => {
              plaqueSpecs.push({
                id: 'stpat_plaque_west_gatehouse',
                eraBadge: 'Precinct Lodge · West Entrance',
                title: 'West Gatehouse & Parish Office',
                subtitle: 'Sandstone Entrance Lodge & Courtyard Pavilions',
                body: [
                  'Flanking the western approach off Shahrah-e-Iraq beside the Monument to Christ the King, this dressed sandstone gatehouse and its neighbouring parish pavilions welcome visitors entering the cathedral grounds.',
                  'Pointed sandstone arches, timber louvers, and pitched crimson roofs tie the entrance lodge harmoniously to St. Patrick’s Gothic Revival nave.',
                ],
                facts: [
                  { label: 'Location', value: 'West Compound Gate' },
                  { label: 'Masonry', value: 'Dressed Gizri Sandstone' },
                  { label: 'Roofing', value: 'Pitched Crimson Tiles' },
                  { label: 'Role', value: 'Parish Lodge & Office' },
                ],
                x: edge.midX + edge.outX * 1.45,
                z: edge.midZ + edge.outZ * 1.45,
                rotY: edge.yaw,
              });
            }
          : undefined,
      }),
    );
    handledOsmIds.push(b.osmId);
  }

  if (gatehouseSwitchPos && gatehouseLightCenter) {
    lampClusters.push({
      id: 'stpat_parish_lamps_gatehouse',
      label: 'Gatehouse & Pavilion Lamps',
      switchPos: gatehouseSwitchPos,
      lanterns: gatehouseLampLanterns,
      lightCenter: gatehouseLightCenter,
      defaultOn: true,
    });
  }

  // Final Cathedral Heritage Notice Plaque beside the North Tower West Facade (`way/681523986`)
  if (cathedral && cathedral.footprintLocal.length >= 3) {
    const cleanCat = cleanOpenRing(cathedral.footprintLocal);
    const frame = resolveCathedralWestAxisFrame(cleanCat, courtyardTarget);
    if (frame) {
      const cosCat = Math.cos(frame.yaw);
      const sinCat = Math.sin(frame.yaw);
      const lx = -1.25;
      const lz = -4.81;
      const px = frame.westMidX + lx * cosCat + lz * sinCat;
      const pz = frame.westMidZ - lx * sinCat + lz * cosCat;
      plaqueSpecs.push({
        id: 'stpat_plaque_cathedral_1881',
        eraBadge: 'Consecrated 24 April 1881',
        title: 'St. Patrick’s Cathedral, Saddar',
        subtitle: 'Neo-Gothic Mother Church of the Archdiocese of Karachi',
        body: [
          'Designed by Fr. Karl Wagner SJ and laid out by Br. George Kluver SJ on the site of Karachi’s 1845 St. Patrick’s Church, this cruciform Gizri sandstone Gothic Revival cathedral rises 41 meters to its twin crimson spires.',
          'Inside await vaulted blue nave ceilings, a 19th-century pipe organ loft, hand-carved teak pews, the Narthex marble stoup, and twin cast-bronze tower bells overlooking Saddar.',
        ],
        facts: [
          { label: 'Consecrated', value: '24 April 1881' },
          { label: 'Architect', value: 'Fr. Karl Wagner SJ' },
          { label: 'Spire Height', value: '~41 m Twin Crimson Spires' },
          { label: 'Seating Capacity', value: '1,500+ Worshippers' },
        ],
        x: px,
        z: pz,
        rotY: frame.yaw - Math.PI * 0.5,
      });
    }
  }

  const interactiveProps = buildStPatricksParishInteractiveProps({
    heritageMats: materials,
    shutterBays,
    lampClusters,
    plaqueSpecs,
  });
  group.add(interactiveProps.group);
  geometries.push(...interactiveProps.geometries);
  extraMaterials.push(...interactiveProps.materials);

  interactiveProps.rig.doors = parishDoors;
  interactiveProps.rig.roomDoors = parishRoomDoors;
  interactiveProps.rig.interiorSwitches = parishInteriorSwitches;
  interactiveProps.rig.ceilingFans = parishCeilingFans;
  interactiveProps.rig.fanSwitches = parishFanSwitches;
  interactiveProps.rig.taps = parishTaps;
  interactiveProps.rig.seats = parishSeats;
  interactiveProps.rig.infoBoards = parishInfoBoards;
  interactiveProps.rig.choirPiano = parishChoirPiano;
  interactiveProps.rig.textures = tex.allTextures;
  const baseUpdate = interactiveProps.rig.update;
  interactiveProps.rig.update = (nightFactor: number, elapsedSeconds: number = 0, dt: number = 0.016) => {
    baseUpdate(nightFactor, elapsedSeconds, dt);
    for (const sw of parishInteriorSwitches) {
      sw.update(nightFactor);
    }
    const step = Math.min(0.1, Math.max(0, dt));
    for (const fan of parishCeilingFans) {
      if (fan.isOn()) {
        fan.pivot.rotation.y += fan.speedRadPerSec * step;
      }
    }
    for (const tap of parishTaps) {
      if (tap.isOn()) {
        tap.waterStream.scale.x = 0.88 + Math.sin(elapsedSeconds * 18) * 0.14;
        tap.waterStream.scale.z = 0.88 + Math.cos(elapsedSeconds * 21) * 0.14;
      }
    }
    parishChoirPiano?.update(nightFactor, elapsedSeconds);
  };

  return {
    group,
    geometries,
    extraMaterials,
    interactiveRig: interactiveProps.rig,
    handledOsmIds,
    worldNightLightAnchors,
  };
}
