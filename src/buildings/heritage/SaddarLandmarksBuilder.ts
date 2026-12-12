import * as THREE from 'three';
import type {
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedLandUse,
  ProcessedMapDataset,
} from '../../map/geospatialTypes';
import {
  HERO_LANDMARK_BUILDING_IDS,
  HERO_LANDMARK_LANDUSE_IDS,
} from './heroLandmarkRegistry';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
  createForkedNeemTrunkGeometry,
  createOrganicNeemCanopyGeometry,
  createPointedArchArcadeWallGeometry,
} from './polygonGeometry';

export interface SaddarLandmarksBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  landmarkIds: string[];
  handledBuildingOsmIds: Set<string>;
  handledLandUseOsmIds: Set<string>;
}

const HERO_LANDMARK_OSM_IDS = new Set<string>([
  ...HERO_LANDMARK_BUILDING_IDS,
  ...HERO_LANDMARK_LANDUSE_IDS,
]);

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

interface PolygonEdgeInfo {
  midX: number;
  midZ: number;
  len: number;
  yaw: number;
  outX: number;
  outZ: number;
}

function extractPolygonEdges(ring: LocalPoint2D[], minLen: number = 3.6): PolygonEdgeInfo[] {
  const clean = cleanOpenRing(ring);
  if (clean.length < 3) return [];
  const area = polygonSignedAreaXZ(clean);
  const sign = area >= 0 ? 1 : -1;
  const edges: PolygonEdgeInfo[] = [];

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
    const yaw = Math.atan2(outX, outZ);
    edges.push({
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
      len,
      yaw,
      outX,
      outZ,
    });
  }
  return edges;
}

function pointToRingMinDistanceXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): number {
  let minSq = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const wx = pt.x - a.x;
    const wz = pt.z - a.z;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
    const dx = pt.x - (a.x + vx * t);
    const dz = pt.z - (a.z + vz * t);
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

function isBoxInsideFootprint(
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  yaw: number,
  outerRing: LocalPoint2D[],
  innerRings: LocalPoint2D[][] = [],
  edgeMargin: number = 0.85,
): boolean {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const samples: Array<[number, number]> = [
    [0, 0],
    [-halfW, -halfD],
    [halfW, -halfD],
    [halfW, halfD],
    [-halfW, halfD],
    [0, -halfD],
    [0, halfD],
    [-halfW, 0],
    [halfW, 0],
  ];
  for (const [lx, lz] of samples) {
    const wx = cx + lx * cos + lz * sin;
    const wz = cz - lx * sin + lz * cos;
    const p = { x: wx, z: wz };
    if (!pointInPolygonXZ(p, outerRing)) return false;
    if (pointToRingMinDistanceXZ(p, outerRing) < edgeMargin) return false;
    for (const hole of innerRings) {
      if (hole.length >= 3 && pointInPolygonXZ(p, hole)) return false;
    }
  }
  return true;
}

/**
 * Resolves a verified interior rooftop anchor inside possibly concave or L-shaped footprints
 * so rooftop penthouses/mumties NEVER float over concave cutouts!
 */
function findSafeRooftopBoxPlacement(
  b: ProcessedBuilding,
  frame: { centerX: number; centerZ: number; yawRadians: number; widthU: number; depthV: number },
  outerRing: LocalPoint2D[],
  targetW: number,
  targetD: number,
): { x: number; z: number; w: number; d: number; yaw: number } | null {
  const innerRings = b.innerRingsLocal ?? [];
  const edges = extractPolygonEdges(outerRing, 4.0).sort((a, c) => c.len - a.len);
  const candidates: Array<{ x: number; z: number; yaw: number }> = [
    { x: b.centroidLocal.x, z: b.centroidLocal.z, yaw: frame.yawRadians },
    { x: frame.centerX, z: frame.centerZ, yaw: frame.yawRadians },
  ];

  // Sample inward along longest edges for L/U-shaped wings
  for (const edge of edges.slice(0, 6)) {
    for (const inset of [targetD * 0.5 + 2.0, targetD * 0.5 + 3.6, targetD * 0.5 + 5.5]) {
      candidates.push({
        x: edge.midX - edge.outX * inset,
        z: edge.midZ - edge.outZ * inset,
        yaw: edge.yaw,
      });
    }
  }

  // Average of adjacent vertex pairs pulled slightly toward centroid
  for (let i = 0; i < outerRing.length; i++) {
    const p = outerRing[i];
    const q = outerRing[(i + 2) % outerRing.length];
    candidates.push({
      x: (p.x + q.x) * 0.5,
      z: (p.z + q.z) * 0.5,
      yaw: frame.yawRadians,
    });
  }

  for (const scale of [1.0, 0.72]) {
    const w = targetW * scale;
    const d = targetD * scale;
    if (w < 2.4 || d < 2.2) continue;
    for (const cand of candidates) {
      if (isBoxInsideFootprint(cand.x, cand.z, w * 0.5, d * 0.5, cand.yaw, outerRing, innerRings, 0.75)) {
        return { x: cand.x, z: cand.z, w, d, yaw: cand.yaw };
      }
    }
  }
  return null;
}

/**
 * Adds a low grounded stone perimeter apron (`y = 0.025m`, safely beneath road asphalt `0.044+`)
 * around hero parcels so buildings/parks sit on urban stone pavement instead of bare dirt.
 */
function addPerimeterUrbanApron(
  parent: THREE.Group,
  ring: LocalPoint2D[],
  widthMeters: number,
  apronMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  prefix: string,
): void {
  const clean = cleanOpenRing(ring);
  if (clean.length < 3) return;
  const edges = extractPolygonEdges(clean, 1.5);
  edges.forEach((edge, i) => {
    const slabGeo = trackGeo(createBoxGeometryWorldUV(edge.len + 0.15, 0.032, widthMeters, 0.22));
    const slab = makeMesh(slabGeo, apronMat, `${prefix}_apron_${i}`, false);
    slab.position.set(
      edge.midX + edge.outX * (widthMeters * 0.5 - 0.08),
      0.016,
      edge.midZ + edge.outZ * (widthMeters * 0.5 - 0.08),
    );
    slab.rotation.y = edge.yaw;
    parent.add(slab);
  });

  const cornerGeo = trackGeo(new THREE.CylinderGeometry(widthMeters * 0.96, widthMeters * 0.96, 0.03, 10));
  clean.forEach((pt, i) => {
    const disc = makeMesh(cornerGeo, apronMat, `${prefix}_apron_corner_${i}`, false);
    disc.position.set(pt.x, 0.015, pt.z);
    parent.add(disc);
  });
}

function deterministicHash(idx: number, seed: number): number {
  let h = (idx * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function createPedimentTriangleGeometry(
  width: number,
  height: number,
  depth: number,
  uvScale: number = 0.22,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth * 0.5);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * uvScale, pos.getY(i) * uvScale);
    }
    uv.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an articulated Neo-Classical / Indo-Saracenic entrance portico projected cleanly from
 * a polygon edge (columns resting on stepped plinth, entablature beam, and stone triangular pediment).
 */
function addClassicalEntrancePortico(
  parent: THREE.Group,
  edge: PolygonEdgeInfo,
  options: {
    baseY: number;
    columnH: number;
    porticoW: number;
    porticoDepth: number;
    pedimentH: number;
    colCount: number;
    stoneMat: THREE.Material;
    trimMat: THREE.Material;
    plinthMat: THREE.Material;
    shadowMat: THREE.Material;
  },
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  prefix: string,
  castShadows: boolean,
): void {
  const port = new THREE.Group();
  port.name = `${prefix}_portico`;
  port.position.set(edge.midX, options.baseY, edge.midZ);
  port.rotation.y = edge.yaw;
  parent.add(port);

  const w = Math.min(edge.len * 0.7, options.porticoW);
  const d = options.porticoDepth;

  // Stepped entry stylobate base (stays crisp and flush against front sidewalk setback)
  const step1Geo = trackGeo(createBoxGeometryWorldUV(w + 0.9, 0.32, d + 0.45, 0.22));
  const step1 = makeMesh(step1Geo, options.plinthMat, `${prefix}_portico_step1`, false);
  step1.position.set(0, -0.34, d * 0.5);
  port.add(step1);

  const step2Geo = trackGeo(createBoxGeometryWorldUV(w + 0.4, 0.26, d + 0.18, 0.22));
  const step2 = makeMesh(step2Geo, options.plinthMat, `${prefix}_portico_step2`, false);
  step2.position.set(0, -0.08, d * 0.45);
  port.add(step2);

  // Dark recessed doorway opening inside portico back wall
  const doorGeo = trackGeo(new THREE.BoxGeometry(Math.min(3.8, w * 0.36), Math.min(4.2, options.columnH * 0.72), 0.16));
  const door = makeMesh(doorGeo, options.shadowMat, `${prefix}_portico_door`, false);
  door.position.set(0, Math.min(4.2, options.columnH * 0.72) * 0.5, 0.08);
  port.add(door);

  // Columns with plinth block & flared capitals
  const count = Math.max(2, options.colCount);
  const colShaftH = Math.max(2.4, options.columnH - 0.85);
  const colShaftGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.3, colShaftH, 10));
  const colBaseGeo = trackGeo(createBoxGeometryWorldUV(0.74, 0.42, 0.74, 0.26));
  const colCapGeo = trackGeo(createBoxGeometryWorldUV(0.8, 0.44, 0.8, 0.26));

  for (let i = 0; i < count; i++) {
    const cx = count === 1 ? 0 : -w * 0.44 + (i / (count - 1)) * (w * 0.88);
    const cz = d - 0.36;
    const cBase = makeMesh(colBaseGeo, options.plinthMat, `${prefix}_pcol_base_${i}`, false);
    cBase.position.set(cx, 0.21, cz);
    const cShaft = makeMesh(colShaftGeo, options.stoneMat, `${prefix}_pcol_shaft_${i}`, castShadows);
    cShaft.position.set(cx, 0.42 + colShaftH * 0.5, cz);
    const cCap = makeMesh(colCapGeo, options.trimMat, `${prefix}_pcol_cap_${i}`, false);
    cCap.position.set(cx, 0.42 + colShaftH + 0.22, cz);
    port.add(cBase, cShaft, cCap);
  }

  // Entablature beam + triangular carved pediment
  const beamGeo = trackGeo(createBoxGeometryWorldUV(w + 0.5, 0.92, d + 0.24, 0.22));
  const beam = makeMesh(beamGeo, options.trimMat, `${prefix}_portico_entablature`, castShadows);
  beam.position.set(0, options.columnH + 0.46, d * 0.5 + 0.06);
  port.add(beam);

  const pedGeo = trackGeo(createPedimentTriangleGeometry(w + 0.36, options.pedimentH, d + 0.16, 0.22));
  const ped = makeMesh(pedGeo, options.stoneMat, `${prefix}_portico_pediment`, castShadows);
  ped.position.set(0, options.columnH + 0.92, d * 0.5);
  port.add(ped);

  const pedTrimGeo = trackGeo(createBoxGeometryWorldUV(w + 0.55, 0.2, d + 0.28, 0.24));
  const pedTrim = makeMesh(pedTrimGeo, options.trimMat, `${prefix}_portico_ped_cornice`, false);
  pedTrim.position.set(0, options.columnH + 0.96, d * 0.5 + 0.06);
  port.add(pedTrim);
}

/**
 * Attaches perimeter stone pilasters (with bases & capitals), stringcourses, chajjas,
 * recessed glazed windows with mullions, projecting stone sills, teak shutters, and parapet
 * directly along every edge of an arbitrary OSM polygon footprint.
 */
function addEdgeArticulatedMasonryDetails(
  parent: THREE.Group,
  footprint: LocalPoint2D[],
  options: {
    baseY: number;
    bodyHeight: number;
    floors: number;
    wallMat: THREE.Material;
    trimMat: THREE.Material;
    plinthMat: THREE.Material;
    glassMat: THREE.Material;
    interiorMat: THREE.Material;
    louverMat: THREE.Material;
    parapetHeight?: number;
    hasGroundArcade?: boolean;
    hasChajjas?: boolean;
    addShutters?: boolean;
  },
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  prefix: string,
): void {
  const edges = extractPolygonEdges(footprint, 4.2);
  const parapetH = options.parapetHeight ?? 0.95;
  const floorH = options.bodyHeight / Math.max(1, options.floors);

  edges.forEach((edge, edgeIdx) => {
    const edgeGroup = new THREE.Group();
    edgeGroup.name = `${prefix}_edge_${edgeIdx}`;
    edgeGroup.position.set(edge.midX, options.baseY, edge.midZ);
    edgeGroup.rotation.y = edge.yaw;
    parent.add(edgeGroup);

    const spanW = Math.max(1.5, edge.len - 0.65);

    // 1. Rooftop stone cornice & merlon/panel parapet wall
    const corniceGeo = trackGeo(createBoxGeometryWorldUV(Math.max(1.2, edge.len - 0.04), 0.38, 0.4, 0.24));
    const cornice = makeMesh(corniceGeo, options.trimMat, `${prefix}_cornice_${edgeIdx}`, false);
    cornice.position.set(0, options.bodyHeight - 0.12, 0.08);
    edgeGroup.add(cornice);

    const parapetGeo = trackGeo(createBoxGeometryWorldUV(edge.len, parapetH, 0.34, 0.22));
    const parapet = makeMesh(parapetGeo, options.wallMat, `${prefix}_parapet_${edgeIdx}`, false);
    parapet.position.set(0, options.bodyHeight + parapetH * 0.5, -0.08);
    edgeGroup.add(parapet);

    const copingGeo = trackGeo(createBoxGeometryWorldUV(edge.len, 0.16, 0.4, 0.24));
    const coping = makeMesh(copingGeo, options.trimMat, `${prefix}_coping_${edgeIdx}`, false);
    coping.position.set(0, options.bodyHeight + parapetH + 0.06, -0.08);
    edgeGroup.add(coping);

    // 2. Vertical sandstone pilasters subdividing facade into historic Karachi bays (with granite bases & carved capitals)
    const bayCount = Math.max(2, Math.round(edge.len / 4.6));
    const pilasterGeo = trackGeo(createBoxGeometryWorldUV(0.44, options.bodyHeight + 0.08, 0.28, 0.24));
    const pilBaseGeo = trackGeo(createBoxGeometryWorldUV(0.58, 0.46, 0.36, 0.24));
    const pilCapGeo = trackGeo(createBoxGeometryWorldUV(0.58, 0.3, 0.36, 0.24));
    for (let b = 0; b <= bayCount; b++) {
      const px = -spanW * 0.5 + (b / bayCount) * spanW;
      const pilaster = makeMesh(pilasterGeo, options.trimMat, `${prefix}_pilaster_${edgeIdx}_${b}`, false);
      pilaster.position.set(px, options.bodyHeight * 0.5, 0.09);
      const pBase = makeMesh(pilBaseGeo, options.plinthMat, `${prefix}_pil_base_${edgeIdx}_${b}`, false);
      pBase.position.set(px, 0.23, 0.11);
      const pCap = makeMesh(pilCapGeo, options.trimMat, `${prefix}_pil_cap_${edgeIdx}_${b}`, false);
      pCap.position.set(px, options.bodyHeight - 0.3, 0.11);
      edgeGroup.add(pilaster, pBase, pCap);
    }

    // 3. Floor-by-floor horizontal stringcourses, chajjas, carved stone sills, mullions & teak shutters
    for (let f = 0; f < options.floors; f++) {
      const yBottom = f * floorH;
      const yMid = yBottom + floorH * 0.52;

      if (f > 0) {
        const beltGeo = trackGeo(createBoxGeometryWorldUV(Math.max(1.2, edge.len - 0.06), 0.26, 0.3, 0.24));
        const belt = makeMesh(beltGeo, options.trimMat, `${prefix}_belt_${edgeIdx}_${f}`, false);
        belt.position.set(0, yBottom, 0.08);
        edgeGroup.add(belt);
      }

      if (options.hasChajjas && f >= 1) {
        const chajjaGeo = trackGeo(createBoxGeometryWorldUV(Math.max(1.2, spanW - 0.12), 0.12, 0.5, 0.24));
        const chajja = makeMesh(chajjaGeo, options.trimMat, `${prefix}_chajja_${edgeIdx}_${f}`, false);
        chajja.position.set(0, yBottom + floorH * 0.84, 0.24);
        chajja.rotation.x = 0.2;
        edgeGroup.add(chajja);
      }

      const bayW = spanW / bayCount;
      const winW = Math.max(1.15, bayW * 0.56);
      const isGroundArcade = f === 0 && Boolean(options.hasGroundArcade);
      const winH = isGroundArcade ? floorH * 0.72 : floorH * 0.52;
      const winCenterY = isGroundArcade ? floorH * 0.38 : yMid;
      const winMat = isGroundArcade ? options.interiorMat : options.glassMat;

      const winGeo = trackGeo(createBoxGeometryWorldUV(winW, winH, 0.1, isGroundArcade ? 0.3 : 0.48));
      const frameGeo = trackGeo(createBoxGeometryWorldUV(winW + 0.24, winH + 0.2, 0.08, 0.26));
      const sillGeo = trackGeo(createBoxGeometryWorldUV(winW + 0.38, 0.16, 0.28, 0.26));
      const mullionGeo = trackGeo(createBoxGeometryWorldUV(0.11, winH + 0.04, 0.12, 0.35));
      const shutterGeo = trackGeo(createBoxGeometryWorldUV(Math.min(0.42, winW * 0.24), winH * 0.94, 0.08, 0.55));

      for (let b = 0; b < bayCount; b++) {
        const bx = -spanW * 0.5 + (b + 0.5) * bayW;
        const wFrame = makeMesh(frameGeo, options.trimMat, `${prefix}_wframe_${edgeIdx}_${f}_${b}`, false);
        wFrame.position.set(bx, winCenterY, 0.04);

        const wPane = makeMesh(winGeo, winMat, `${prefix}_wpane_${edgeIdx}_${f}_${b}`, false);
        wPane.position.set(bx, winCenterY, 0.075);

        const mullion = makeMesh(
          mullionGeo,
          isGroundArcade ? options.louverMat : options.trimMat,
          `${prefix}_wmull_${edgeIdx}_${f}_${b}`,
          false,
        );
        mullion.position.set(bx, winCenterY, 0.12);
        edgeGroup.add(wFrame, wPane, mullion);

        if (isGroundArcade) {
          // Ground-floor teak shop shutters inside shadowed arcade reveal
          const doorLouverGeo = trackGeo(createBoxGeometryWorldUV(winW * 0.76, winH * 0.82, 0.08, 0.45));
          const doorLouver = makeMesh(
            doorLouverGeo,
            options.louverMat,
            `${prefix}_glouver_${edgeIdx}_${b}`,
            false,
          );
          doorLouver.position.set(bx, winH * 0.43, 0.095);
          edgeGroup.add(doorLouver);
        } else {
          // Carved projecting window sill below upper glass panes
          const sill = makeMesh(sillGeo, options.trimMat, `${prefix}_wsill_${edgeIdx}_${f}_${b}`, false);
          sill.position.set(bx, winCenterY - winH * 0.5 - 0.06, 0.14);
          edgeGroup.add(sill);

          if (options.addShutters && (b + f + edgeIdx) % 2 === 0) {
            const shutterOffset = winW * 0.5 + 0.22;
            const shL = makeMesh(shutterGeo, options.louverMat, `${prefix}_shL_${edgeIdx}_${f}_${b}`, false);
            shL.position.set(bx - shutterOffset, winCenterY, 0.11);
            const shR = makeMesh(shutterGeo, options.louverMat, `${prefix}_shR_${edgeIdx}_${f}_${b}`, false);
            shR.position.set(bx + shutterOffset, winCenterY, 0.11);
            edgeGroup.add(shL, shR);
          }
        }
      }
    }
  });
}

function buildJehangirPark(
  lu: ProcessedLandUse,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hero_jehangir_park';

  const clean = cleanOpenRing(lu.pointsLocal);
  if (clean.length < 3) return group;

  // Perimeter urban stone sidewalk collar outside Jahangir Park boundary wall
  addPerimeterUrbanApron(group, clean, 3.4, materials.urbanStoneApron, trackGeo, makeMesh, 'jehangir_park');

  // 1. Lush park turf terrace matching exact 16-vertex OSM parcel
  const turfGeo = createExtrudedFootprintGeometry(clean, 0.22, {
    baseY: 0.0,
    uvScale: 0.08,
  });
  if (turfGeo) {
    group.add(makeMesh(trackGeo(turfGeo), materials.parkLawnTurf, 'jehangir_park_turf', false));
  }

  // 2. Carved Gizri stone perimeter dwarf wall + wrought-iron picket railings & cardinal entrance gate piers
  const edges = extractPolygonEdges(clean, 2.5);
  const ironBarGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.92, 0.055));
  const pierGeo = trackGeo(createBoxGeometryWorldUV(0.54, 1.85, 0.54, 0.24));
  const pierCapGeo = trackGeo(new THREE.ConeGeometry(0.42, 0.52, 4));
  pierCapGeo.rotateY(Math.PI / 4);
  const lampPostGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.1, 3.6, 8));
  const lampGlobeGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 8));

  edges.forEach((edge, i) => {
    const wallGeo = trackGeo(createBoxGeometryWorldUV(edge.len, 0.68, 0.38, 0.22));
    const wall = makeMesh(wallGeo, materials.gizriSandstone, `jehangir_wall_${i}`, false);
    wall.position.set(edge.midX - edge.outX * 0.25, 0.34, edge.midZ - edge.outZ * 0.25);
    wall.rotation.y = edge.yaw;
    group.add(wall);

    const copingGeo = trackGeo(createBoxGeometryWorldUV(edge.len + 0.1, 0.14, 0.48, 0.26));
    const coping = makeMesh(copingGeo, materials.redSandstoneTrim, `jehangir_coping_${i}`, false);
    coping.position.set(edge.midX - edge.outX * 0.25, 0.75, edge.midZ - edge.outZ * 0.25);
    coping.rotation.y = edge.yaw;
    group.add(coping);

    // Wrought-iron top rail & evenly spaced fence piers + pickets
    const fenceGroup = new THREE.Group();
    fenceGroup.position.set(edge.midX - edge.outX * 0.25, 0.82, edge.midZ - edge.outZ * 0.25);
    fenceGroup.rotation.y = edge.yaw;
    group.add(fenceGroup);

    const railTopGeo = trackGeo(new THREE.BoxGeometry(edge.len, 0.06, 0.08));
    const railTop = makeMesh(railTopGeo, materials.wroughtIron, `jehangir_rail_top_${i}`, false);
    railTop.position.set(0, 0.88, 0);
    const railMid = makeMesh(railTopGeo, materials.wroughtIron, `jehangir_rail_mid_${i}`, false);
    railMid.position.set(0, 0.26, 0);
    fenceGroup.add(railTop, railMid);

    const pierStep = Math.max(1, Math.floor(edge.len / 8.5));
    for (let p = 0; p <= pierStep; p++) {
      const px = -edge.len * 0.48 + (p / pierStep) * (edge.len * 0.96);
      const pier = makeMesh(pierGeo, materials.redSandstoneTrim, `jehangir_fence_pier_${i}_${p}`, false);
      pier.position.set(px, 0.12, 0);
      const pcap = makeMesh(pierCapGeo, materials.gizriSandstone, `jehangir_fence_cap_${i}_${p}`, false);
      pcap.position.set(px, 1.3, 0);
      fenceGroup.add(pier, pcap);
    }

    const picketCount = Math.min(44, Math.max(4, Math.floor(edge.len / 0.85)));
    for (let k = 0; k < picketCount; k++) {
      const kx = -edge.len * 0.47 + (k / Math.max(1, picketCount - 1)) * (edge.len * 0.94);
      const picket = makeMesh(ironBarGeo, materials.wroughtIron, `jehangir_picket_${i}_${k}`, false);
      picket.position.set(kx, 0.46, 0);
      fenceGroup.add(picket);
    }
  });

  // 3. Radiating Flagstone Promenades converging on Mackenzie Pavilion
  const frame = computeOrientedFrameFromFootprint(clean);
  const pathGroup = new THREE.Group();
  pathGroup.position.set(frame.centerX, 0.24, frame.centerZ);
  pathGroup.rotation.y = frame.yawRadians;
  group.add(pathGroup);

  const pathLenU = frame.widthU * 0.78;
  const pathLenV = frame.depthV * 0.72;
  const ewPathGeo = trackGeo(createBoxGeometryWorldUV(pathLenU, 0.05, 4.4, 0.22));
  pathGroup.add(makeMesh(ewPathGeo, materials.parkStonePath, 'jehangir_path_ew', false));

  const nsPathGeo = trackGeo(createBoxGeometryWorldUV(4.4, 0.05, pathLenV, 0.22));
  pathGroup.add(makeMesh(nsPathGeo, materials.parkStonePath, 'jehangir_path_ns', false));

  const ringPathGeo = trackGeo(new THREE.CylinderGeometry(16.8, 17.0, 0.06, 24));
  pathGroup.add(makeMesh(ringPathGeo, materials.parkStonePath, 'jehangir_central_plaza', false));

  // Octagonal segmented red sandstone curb stones + trimmed rectangular floral hedge beds (replacing pink torus/mushroom pods)
  const curbArcSegCount = 16;
  const segArcLen = (2 * Math.PI * 16.95) / curbArcSegCount;
  const curbBlockGeo = trackGeo(createBoxGeometryWorldUV(segArcLen * 0.94, 0.22, 0.38, 0.26));
  for (let s = 0; s < curbArcSegCount; s++) {
    const ang = (s / curbArcSegCount) * Math.PI * 2;
    const curb = makeMesh(curbBlockGeo, materials.redSandstoneTrim, `jehangir_plaza_curb_${s}`, false);
    curb.position.set(Math.cos(ang) * 16.95, 0.11, Math.sin(ang) * 16.95);
    curb.rotation.y = -ang + Math.PI / 2;
    pathGroup.add(curb);
  }

  // Heritage garden lamp posts bordering the central plaza
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const lx = Math.cos(ang) * 15.8;
    const lz = Math.sin(ang) * 15.8;
    const post = makeMesh(lampPostGeo, materials.wroughtIron, `jehangir_lamp_post_${i}`, false);
    post.position.set(lx, 1.8, lz);
    const globe = makeMesh(lampGlobeGeo, materials.marketLanternGlow, `jehangir_lamp_globe_${i}`, false);
    globe.position.set(lx, 3.72, lz);
    pathGroup.add(post, globe);
  }

  // Manicured sandstone-curbed hedge parterres flanking quadrants
  const hedgeCurbGeo = trackGeo(createBoxGeometryWorldUV(4.4, 0.24, 2.2, 0.24));
  const hedgeMassGeo = trackGeo(createBoxGeometryWorldUV(3.8, 0.72, 1.65, 0.35));
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const sx = Math.cos(ang) * 19.6;
    const sz = Math.sin(ang) * 19.6;
    const bed = makeMesh(hedgeCurbGeo, materials.redSandstoneTrim, `jehangir_hedge_bed_${i}`, false);
    bed.position.set(sx, 0.12, sz);
    bed.rotation.y = -ang + Math.PI / 2;
    const hedge = makeMesh(hedgeMassGeo, materials.floralHedgeFoliage, `jehangir_hedge_${i}`, false);
    hedge.position.set(sx, 0.56, sz);
    hedge.rotation.y = -ang + Math.PI / 2;
    pathGroup.add(bed, hedge);
  }

  // Restored Victorian Twin Axial Sandstone Fountains along East-West Promenade
  const fBaseGeo = trackGeo(new THREE.CylinderGeometry(3.4, 3.8, 0.42, 12));
  const fRimGeo = trackGeo(new THREE.CylinderGeometry(2.75, 2.6, 0.48, 12));
  const fWaterGeo = trackGeo(new THREE.CylinderGeometry(2.48, 2.48, 0.08, 16));
  const fColGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.45, 1.45, 10));
  const fBowlGeo = trackGeo(new THREE.CylinderGeometry(1.15, 0.42, 0.34, 12));
  const fSpireGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.18, 0.85, 8));
  for (const [fIdx, fx] of [[-26.5], [26.5]].map((v, idx) => [idx, v[0]] as const)) {
    const fGroup = new THREE.Group();
    fGroup.name = `jehangir_restored_fountain_${fIdx}`;
    fGroup.position.set(fx, 0.04, 0);
    const fb = makeMesh(fBaseGeo, materials.gizriSandstone, `jp_fountain_base_${fIdx}`, false);
    fb.position.y = 0.21;
    const fr = makeMesh(fRimGeo, materials.redSandstoneTrim, `jp_fountain_rim_${fIdx}`, false);
    fr.position.y = 0.64;
    const fw = makeMesh(fWaterGeo, materials.fountainWater, `jp_fountain_water_${fIdx}`, false);
    fw.position.y = 0.88;
    const fc = makeMesh(fColGeo, materials.gizriSandstone, `jp_fountain_col_${fIdx}`, false);
    fc.position.y = 1.48;
    const fbowl = makeMesh(fBowlGeo, materials.redSandstoneTrim, `jp_fountain_bowl_${fIdx}`, false);
    fbowl.position.y = 2.28;
    const fspire = makeMesh(fSpireGeo, materials.agedBrass, `jp_fountain_spire_${fIdx}`, false);
    fspire.position.y = 2.82;
    fGroup.add(fb, fr, fw, fc, fbowl, fspire);
    pathGroup.add(fGroup);
  }

  // Carved stone & teak park benches around the central plaza perimeter
  const benchSeatGeo = trackGeo(createBoxGeometryWorldUV(2.2, 0.1, 0.62, 0.4));
  const benchBackGeo = trackGeo(createBoxGeometryWorldUV(2.2, 0.42, 0.09, 0.4));
  const benchLegGeo = trackGeo(createBoxGeometryWorldUV(0.18, 0.44, 0.56, 0.35));
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bench = new THREE.Group();
    bench.name = `jehangir_bench_${i}`;
    bench.position.set(Math.cos(ang) * 14.4, 0.02, Math.sin(ang) * 14.4);
    bench.rotation.y = -ang + Math.PI / 2;

    const legL = makeMesh(benchLegGeo, materials.gizriSandstone, `bench_legL_${i}`, false);
    legL.position.set(-0.82, 0.22, 0);
    const legR = makeMesh(benchLegGeo, materials.gizriSandstone, `bench_legR_${i}`, false);
    legR.position.set(0.82, 0.22, 0);
    const seat = makeMesh(benchSeatGeo, materials.gothicTimberLouver, `bench_seat_${i}`, false);
    seat.position.set(0, 0.48, 0);
    const back = makeMesh(benchBackGeo, materials.gothicTimberLouver, `bench_back_${i}`, false);
    back.position.set(0, 0.72, -0.25);
    back.rotation.x = -0.15;
    bench.add(legL, legR, seat, back);
    pathGroup.add(bench);
  }

  // 4. Historic 19th-century Mackenzie Pavilion at center of Jahangir Park
  const pavilion = new THREE.Group();
  pavilion.name = 'mackenzie_pavilion';
  pavilion.position.set(0, 0.02, 0);
  pathGroup.add(pavilion);

  const plinthGeo = trackGeo(new THREE.CylinderGeometry(8.2, 8.8, 0.65, 8));
  const plinth = makeMesh(plinthGeo, materials.darkGranitePlinth, 'mackenzie_plinth', false);
  plinth.position.y = 0.32;
  pavilion.add(plinth);

  const deckGeo = trackGeo(new THREE.CylinderGeometry(7.2, 7.6, 0.35, 8));
  const deck = makeMesh(deckGeo, materials.courtyardFlagstone, 'mackenzie_deck', false);
  deck.position.y = 0.82;
  pavilion.add(deck);

  const colGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 4.4, 10));
  const colBaseGeo = trackGeo(createBoxGeometryWorldUV(0.92, 0.34, 0.92, 0.3));
  const colCapGeo = trackGeo(createBoxGeometryWorldUV(0.98, 0.36, 0.98, 0.3));
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const cx = Math.cos(ang) * 6.0;
    const cz = Math.sin(ang) * 6.0;
    const colBase = makeMesh(colBaseGeo, materials.darkGranitePlinth, `mackenzie_colbase_${i}`, false);
    colBase.position.set(cx, 1.15, cz);
    const col = makeMesh(colGeo, materials.gizriSandstone, `mackenzie_col_${i}`, castShadows);
    col.position.set(cx, 3.52, cz);
    const colCap = makeMesh(colCapGeo, materials.redSandstoneTrim, `mackenzie_colcap_${i}`, false);
    colCap.position.set(cx, 5.74, cz);
    pavilion.add(colBase, col, colCap);
  }

  // Stone balustrade rails on the 4 diagonal bays (leaving cardinal steps open)
  const railGeo = trackGeo(createBoxGeometryWorldUV(3.8, 0.82, 0.24, 0.28));
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const rail = makeMesh(railGeo, materials.redSandstoneTrim, `mackenzie_rail_${i}`, false);
    rail.position.set(Math.cos(ang) * 6.2, 1.4, Math.sin(ang) * 6.2);
    rail.rotation.y = -ang + Math.PI / 2;
    pavilion.add(rail);
  }

  const corniceGeo = trackGeo(new THREE.CylinderGeometry(6.9, 6.6, 0.55, 8));
  const cornice = makeMesh(corniceGeo, materials.redSandstoneTrim, 'mackenzie_cornice', castShadows);
  cornice.position.y = 6.15;
  pavilion.add(cornice);

  const roofGeo = trackGeo(new THREE.ConeGeometry(7.6, 3.6, 8));
  const roof = makeMesh(roofGeo, materials.heritageRoofTile, 'mackenzie_roof', castShadows);
  roof.position.y = 8.2;
  pavilion.add(roof);

  const finialGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.14, 1.4, 8));
  const finial = makeMesh(finialGeo, materials.agedBrass, 'mackenzie_finial', false);
  finial.position.y = 10.6;
  pavilion.add(finial);

  // 5. Instanced Multi-Crown Karachi Neem Shade Trees inside parcel polygon & clear of plaza
  const treePositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  const halfU = frame.widthU * 0.45;
  const halfV = frame.depthV * 0.44;
  const cosY = Math.cos(frame.yawRadians);
  const sinY = Math.sin(frame.yawRadians);

  for (let i = 0; i < 64; i++) {
    const u = (deterministicHash(i, 71) - 0.5) * 2 * halfU;
    const v = (deterministicHash(i, 73) - 0.5) * 2 * halfV;
    if (Math.hypot(u, v) < 19.5) continue;
    if (Math.abs(u) < 4.5 || Math.abs(v) < 4.5) continue;
    const wx = frame.centerX + u * cosY + v * sinY;
    const wz = frame.centerZ - u * sinY + v * cosY;
    if (pointInPolygonXZ({ x: wx, z: wz }, clean)) {
      treePositions.push({
        x: wx,
        z: wz,
        scale: 0.85 + deterministicHash(i, 79) * 0.48,
        rot: deterministicHash(i, 83) * Math.PI * 2,
      });
    }
  }

  if (treePositions.length > 0) {
    const trunkGeo = trackGeo(createForkedNeemTrunkGeometry());
    const canopyGeo = trackGeo(createOrganicNeemCanopyGeometry());

    const trunkInst = new THREE.InstancedMesh(trunkGeo, materials.neemTreeBark, treePositions.length);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, materials.neemLeafCanopy, treePositions.length);
    trunkInst.name = 'jehangir_tree_trunks';
    canopyInst.name = 'jehangir_tree_canopies';
    trunkInst.castShadow = castShadows;
    canopyInst.castShadow = castShadows;
    canopyInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    treePositions.forEach((tp, idx) => {
      dummy.position.set(tp.x, 0.2, tp.z);
      dummy.rotation.set(0, tp.rot, 0);
      dummy.scale.set(
        tp.scale * (0.94 + deterministicHash(idx, 107) * 0.16),
        tp.scale,
        tp.scale * (0.94 + deterministicHash(idx, 109) * 0.16),
      );
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      canopyInst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.26 + deterministicHash(idx, 97) * 0.04, 0.16, 0.72 + deterministicHash(idx, 101) * 0.2);
      canopyInst.setColorAt(idx, tint);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    group.add(trunkInst, canopyInst);
  }

  return group;
}

function buildRainbowCentre(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hero_rainbow_centre';
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  addPerimeterUrbanApron(group, clean, 2.8, materials.urbanStoneApron, trackGeo, makeMesh, 'rainbow');

  const totalLevels = b.levels ?? 10;
  const podiumH = 7.4;
  const towerH = Math.max(18, (totalLevels - 2) * 3.3);
  const totalH = podiumH + towerH;

  // Ground dark granite plinth
  const plinthGeo = createExtrudedFootprintGeometry(clean, 0.65, { baseY: 0.0, uvScale: 0.16 });
  if (plinthGeo) group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, 'rainbow_plinth', false));

  // Main tower core along real footprint
  const bodyGeo = createExtrudedFootprintGeometry(clean, totalH, { baseY: 0.65, uvScale: 0.14 });
  if (bodyGeo) group.add(makeMesh(trackGeo(bodyGeo), materials.modernConcreteFacade, 'rainbow_core', castShadows));

  // Signature 1980s Karachi Modernist Deep Brise-Soleil Concrete Louver Slabs, Structural Fins & Electronics Podium
  const edges = extractPolygonEdges(clean, 4.0);
  edges.forEach((edge, edgeIdx) => {
    const edgeGroup = new THREE.Group();
    edgeGroup.position.set(edge.midX, 0.65, edge.midZ);
    edgeGroup.rotation.y = edge.yaw;
    group.add(edgeGroup);

    const spanW = Math.max(2, edge.len - 0.8);
    // Articulated ground-level electronics arcade: alternating shop glass bays, teak shutters & recessed shadow alcoves
    const arcadeBackGeo = trackGeo(createBoxGeometryWorldUV(spanW, podiumH - 1.0, 0.14, 0.35));
    const arcadeBack = makeMesh(arcadeBackGeo, materials.archInteriorShadow, `rainbow_podium_arcade_${edgeIdx}`, false);
    arcadeBack.position.set(0, (podiumH - 1.0) * 0.5, 0.04);
    edgeGroup.add(arcadeBack);

    const shopBayCount = Math.max(2, Math.round(edge.len / 4.2));
    const shopBayW = spanW / shopBayCount;
    const shopPaneGeo = trackGeo(createBoxGeometryWorldUV(shopBayW * 0.68, podiumH - 1.9, 0.12, 0.42));
    const shopPierGeo = trackGeo(createBoxGeometryWorldUV(0.48, podiumH, 0.62, 0.22));
    const shopFasciaGeo = trackGeo(createBoxGeometryWorldUV(shopBayW * 0.86, 0.72, 0.22, 0.35));
    const shopAwningGeo = trackGeo(createBoxGeometryWorldUV(shopBayW * 0.84, 0.14, 1.35, 0.35));
    for (let sb = 0; sb < shopBayCount; sb++) {
      const sx = -spanW * 0.5 + (sb + 0.5) * shopBayW;
      const paneMat = (sb + edgeIdx) % 3 === 0 ? materials.gothicTimberLouver : materials.heritageGlass;
      const shopPane = makeMesh(shopPaneGeo, paneMat, `rainbow_shop_bay_${edgeIdx}_${sb}`, false);
      shopPane.position.set(sx, (podiumH - 1.5) * 0.5, 0.16);
      edgeGroup.add(shopPane);

      // Vibrant Bohri Bazaar podium fascias & slanted canvas awnings
      const fasciaMat = sb % 2 === 0 ? materials.redSandstoneTrim : materials.agedBrass;
      const fascia = makeMesh(shopFasciaGeo, fasciaMat, `rainbow_podium_fascia_${edgeIdx}_${sb}`, false);
      fascia.position.set(sx, podiumH - 0.85, 0.32);
      edgeGroup.add(fascia);

      if ((sb + edgeIdx) % 2 === 0) {
        const awning = makeMesh(shopAwningGeo, materials.heritageRoofTile, `rainbow_podium_awning_${edgeIdx}_${sb}`, false);
        awning.position.set(sx, 3.6, 0.84);
        awning.rotation.x = 0.24;
        edgeGroup.add(awning);
      }
    }
    for (let sb = 0; sb <= shopBayCount; sb++) {
      const px = -spanW * 0.5 + (sb / shopBayCount) * spanW;
      const sPier = makeMesh(shopPierGeo, materials.darkGranitePlinth, `rainbow_shop_pier_${edgeIdx}_${sb}`, false);
      sPier.position.set(px, podiumH * 0.5, 0.28);
      edgeGroup.add(sPier);
    }

    const podiumCapGeo = trackGeo(createBoxGeometryWorldUV(edge.len + 0.9, 0.78, 1.25, 0.18));
    const podiumCap = makeMesh(podiumCapGeo, materials.modernConcreteFacade, `rainbow_podium_cap_${edgeIdx}`, false);
    podiumCap.position.set(0, podiumH, 0.48);
    edgeGroup.add(podiumCap);

    // Upper story deep cantilevered horizontal concrete sun-breakers + staggered recessed balconies + AC condensers
    const upperFloors = Math.max(4, totalLevels - 2);
    const stepH = towerH / upperFloors;
    const glassBandGeo = trackGeo(createBoxGeometryWorldUV(spanW, stepH * 0.54, 0.12, 0.38));
    const revealBandGeo = trackGeo(new THREE.BoxGeometry(spanW + 0.1, 0.38, 0.56));
    const finSlabGeo = trackGeo(createBoxGeometryWorldUV(edge.len + 0.65, 0.42, 1.08, 0.18));
    const balconyTrayGeo = trackGeo(createBoxGeometryWorldUV(Math.min(5.2, spanW * 0.24), 0.24, 1.25, 0.2));
    const balconyRailGeo = trackGeo(new THREE.BoxGeometry(Math.min(5.1, spanW * 0.24), 0.78, 0.07));
    const acCondenserGeo = trackGeo(createBoxGeometryWorldUV(0.86, 0.58, 0.44, 0.4));

    const bayGroups = Math.max(2, Math.round(edge.len / 6.2));
    const bayUnitW = spanW / bayGroups;

    for (let f = 0; f < upperFloors; f++) {
      const yBase = podiumH + f * stepH;
      const glass = makeMesh(glassBandGeo, materials.heritageGlass, `rainbow_glass_${edgeIdx}_${f}`, false);
      glass.position.set(0, yBase + stepH * 0.46, 0.08);
      const reveal = makeMesh(revealBandGeo, materials.archInteriorShadow, `rainbow_reveal_${edgeIdx}_${f}`, false);
      reveal.position.set(0, yBase + stepH - 0.36, 0.28);
      const slab = makeMesh(finSlabGeo, materials.modernConcreteFacade, `rainbow_slab_${edgeIdx}_${f}`, false);
      slab.position.set(0, yBase + stepH - 0.14, 0.44);
      edgeGroup.add(glass, reveal, slab);

      // Staggered Saddar balconies with iron railings and split-AC condensers
      for (let m = 0; m < bayGroups; m++) {
        const bx = -spanW * 0.5 + (m + 0.5) * bayUnitW;
        if ((f + m + edgeIdx) % 2 === 0 && bayUnitW >= 4.2) {
          const bTray = makeMesh(balconyTrayGeo, materials.modernConcreteFacade, `rainbow_balcony_${edgeIdx}_${f}_${m}`, false);
          bTray.position.set(bx, yBase + 0.14, 0.86);
          const bRail = makeMesh(balconyRailGeo, materials.wroughtIron, `rainbow_brail_${edgeIdx}_${f}_${m}`, false);
          bRail.position.set(bx, yBase + 0.62, 1.44);
          edgeGroup.add(bTray, bRail);
        }
        if ((f * 3 + m + edgeIdx) % 2 === 1) {
          const acBox = makeMesh(acCondenserGeo, materials.courtyardFlagstone, `rainbow_ac_${edgeIdx}_${f}_${m}`, false);
          acBox.position.set(bx + bayUnitW * 0.26, yBase + 0.54, 0.62);
          edgeGroup.add(acBox);
        }
      }
    }

    // Perimeter rooftop parapet coping
    const rParapetGeo = trackGeo(createBoxGeometryWorldUV(edge.len + 0.4, 1.05, 0.38, 0.18));
    const rParapet = makeMesh(rParapetGeo, materials.modernConcreteFacade, `rainbow_rparapet_${edgeIdx}`, false);
    rParapet.position.set(0, totalH + 0.52, 0.06);
    edgeGroup.add(rParapet);

    // Deep vertical structural concrete fins & corner piers along tower facade
    const finCount = bayGroups;
    const vFinGeo = trackGeo(createBoxGeometryWorldUV(0.54, totalH + 0.55, 0.88, 0.18));
    for (let m = 0; m <= finCount; m++) {
      const mx = -spanW * 0.5 + (m / finCount) * spanW;
      const vFin = makeMesh(vFinGeo, materials.modernConcreteFacade, `rainbow_vfin_${edgeIdx}_${m}`, false);
      vFin.position.set(mx, (totalH + 0.55) * 0.5, 0.36);
      edgeGroup.add(vFin);
    }
  });

  // Rooftop mechanical bulkhead, twin Karachi water tanks, and telecom mast verified inside polygon
  const rooftopY = 0.65 + totalH;
  const frame = computeOrientedFrameFromFootprint(clean);
  const safeRoof = findSafeRooftopBoxPlacement(b, frame, clean, Math.min(16, frame.widthU * 0.36), Math.min(11, frame.depthV * 0.38));
  if (safeRoof) {
    const roofGroup = new THREE.Group();
    roofGroup.position.set(safeRoof.x, rooftopY, safeRoof.z);
    roofGroup.rotation.y = safeRoof.yaw;
    group.add(roofGroup);

    const penthouseGeo = trackGeo(createBoxGeometryWorldUV(safeRoof.w, 4.4, safeRoof.d, 0.18));
    const penthouse = makeMesh(penthouseGeo, materials.modernConcreteFacade, 'rainbow_rooftop_penthouse', castShadows);
    penthouse.position.set(0, 2.2, 0);
    roofGroup.add(penthouse);

    const penthouseCapGeo = trackGeo(createBoxGeometryWorldUV(safeRoof.w + 0.5, 0.36, safeRoof.d + 0.5, 0.2));
    const penthouseCap = makeMesh(penthouseCapGeo, materials.darkGranitePlinth, 'rainbow_rooftop_cap', false);
    penthouseCap.position.set(0, 4.5, 0);
    roofGroup.add(penthouseCap);

    const tankGeo = trackGeo(new THREE.CylinderGeometry(1.55, 1.55, 2.5, 12));
    const tankStandGeo = trackGeo(createBoxGeometryWorldUV(2.5, 1.1, 2.5, 0.22));
    for (const dx of [-safeRoof.w * 0.25, safeRoof.w * 0.25]) {
      const stand = makeMesh(tankStandGeo, materials.darkGranitePlinth, `rainbow_tank_stand_${dx}`, false);
      stand.position.set(dx, 5.1, 0);
      const tank = makeMesh(tankGeo, materials.modernConcreteFacade, `rainbow_tank_${dx}`, false);
      tank.position.set(dx, 6.85, 0);
      roofGroup.add(stand, tank);
    }

    const mastGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.24, 7.2, 8));
    const mast = makeMesh(mastGeo, materials.wroughtIron, 'rainbow_rooftop_telecom_mast', false);
    mast.position.set(0, 8.2, 0);
    const beaconGeo = trackGeo(new THREE.SphereGeometry(0.24, 8, 6));
    const beacon = makeMesh(beaconGeo, materials.marketLanternGlow, 'rainbow_rooftop_beacon', false);
    beacon.position.set(0, 11.9, 0);
    roofGroup.add(mast, beacon);
  }

  return group;
}

function buildParsiFireTemple(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hero_parsi_fire_temple';
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  addPerimeterUrbanApron(group, clean, 3.2, materials.urbanStoneApron, trackGeo, makeMesh, 'agiary');

  const plinthGeo = createExtrudedFootprintGeometry(clean, 0.65, { baseY: 0.0, uvScale: 0.18 });
  if (plinthGeo) group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, 'agiary_plinth', false));

  const bodyH = 9.8;
  const bodyGeo = createExtrudedFootprintGeometry(clean, bodyH, { baseY: 0.65, uvScale: 0.2 });
  if (bodyGeo) group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, 'agiary_sanctuary', castShadows));

  addEdgeArticulatedMasonryDetails(
    group,
    clean,
    {
      baseY: 0.65,
      bodyHeight: bodyH,
      floors: 2,
      wallMat: materials.gizriSandstone,
      trimMat: materials.redSandstoneTrim,
      plinthMat: materials.darkGranitePlinth,
      glassMat: materials.heritageGlass,
      interiorMat: materials.archInteriorShadow,
      louverMat: materials.gothicTimberLouver,
      parapetHeight: 1.05,
      hasGroundArcade: true,
      hasChajjas: true,
      addShutters: true,
    },
    trackGeo,
    makeMesh,
    'agiary',
  );

  // Classical pedimented entrance portico facing longest primary facade (strictly non-mosque Agiary tradition)
  const edges = extractPolygonEdges(clean, 6.0);
  if (edges.length > 0) {
    const frontEdge = edges.reduce((best, cur) => (cur.len > best.len ? cur : best), edges[0]);
    addClassicalEntrancePortico(
      group,
      frontEdge,
      {
        baseY: 0.65,
        columnH: 6.2,
        porticoW: 9.5,
        porticoDepth: 2.0,
        pedimentH: 2.4,
        colCount: 4,
        stoneMat: materials.gizriSandstone,
        trimMat: materials.redSandstoneTrim,
        plinthMat: materials.darkGranitePlinth,
        shadowMat: materials.archInteriorShadow,
      },
      trackGeo,
      makeMesh,
      'agiary',
      castShadows,
    );
  }

  // Classical pitched roof & sacred Atash flame-urn finial (zero mosque dome)
  const frame = computeOrientedFrameFromFootprint(clean, { x: 0, z: 0 });
  const roofW = Math.max(8, frame.widthU * 0.72);
  const roofD = Math.max(8, frame.depthV * 0.72);
  const roofGeo = trackGeo(new THREE.ConeGeometry(Math.min(roofW, roofD) * 0.62, 3.2, 4));
  roofGeo.rotateY(Math.PI / 4);
  const roof = makeMesh(roofGeo, materials.heritageRoofTile, 'agiary_pitched_roof', castShadows);
  roof.position.set(frame.centerX, 0.65 + bodyH + 1.6, frame.centerZ);
  group.add(roof);

  const urnBaseGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.85, 1.3, 12));
  const urnBase = makeMesh(urnBaseGeo, materials.agedBrass, 'agiary_atash_urn', false);
  urnBase.position.set(frame.centerX, 0.65 + bodyH + 3.55, frame.centerZ);
  group.add(urnBase);

  return group;
}

function buildNeoGothicChurch(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  spec: { id: string; naveH: number; spireTotalH: number },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `hero_${spec.id}`;
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  const isCathedral = spec.id === 'st_patricks_cathedral';

  // Churchyard paved stone apron
  addPerimeterUrbanApron(
    group,
    clean,
    isCathedral ? 5.6 : 4.4,
    materials.urbanStoneApron,
    trackGeo,
    makeMesh,
    spec.id,
  );

  const plinthGeo = createExtrudedFootprintGeometry(clean, 0.65, { baseY: 0, uvScale: 0.16 });
  if (plinthGeo) group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, `${spec.id}_plinth`, false));

  const naveGeo = createExtrudedFootprintGeometry(clean, spec.naveH, { baseY: 0.65, uvScale: 0.18 });
  if (naveGeo) group.add(makeMesh(trackGeo(naveGeo), materials.gizriSandstone, `${spec.id}_nave`, castShadows));

  // Authentic Neo-Gothic nave articulation: stepped wall buttresses, stained-glass lancets, stone tracery
  const edges = extractPolygonEdges(clean, 4.2);
  edges.forEach((edge, edgeIdx) => {
    const edgeGroup = new THREE.Group();
    edgeGroup.name = `${spec.id}_gothic_edge_${edgeIdx}`;
    edgeGroup.position.set(edge.midX, 0.65, edge.midZ);
    edgeGroup.rotation.y = edge.yaw;
    group.add(edgeGroup);

    const spanW = Math.max(1.8, edge.len - 0.6);
    const bayCount = Math.max(2, Math.round(edge.len / (isCathedral ? 4.4 : 3.9)));
    const bayW = spanW / bayCount;

    // Upper cornice & stepped parapet (crenellated for St. Andrew's Scottish Kirk)
    const corniceGeo = trackGeo(createBoxGeometryWorldUV(Math.max(1.2, edge.len - 0.04), 0.36, 0.42, 0.24));
    const cornice = makeMesh(corniceGeo, materials.redSandstoneTrim, `${spec.id}_cornice_${edgeIdx}`, false);
    cornice.position.set(0, spec.naveH - 0.12, 0.08);
    edgeGroup.add(cornice);

    const parapetGeo = trackGeo(createBoxGeometryWorldUV(edge.len, isCathedral ? 0.95 : 0.72, 0.34, 0.22));
    const parapet = makeMesh(parapetGeo, materials.gizriSandstone, `${spec.id}_parapet_${edgeIdx}`, false);
    parapet.position.set(0, spec.naveH + (isCathedral ? 0.48 : 0.36), -0.06);
    edgeGroup.add(parapet);

    // Stepped Gothic exterior stone buttresses framing every lancet bay
    const buttLowGeo = trackGeo(createBoxGeometryWorldUV(0.68, spec.naveH * 0.45, 0.72, 0.24));
    const buttHighGeo = trackGeo(createBoxGeometryWorldUV(0.52, spec.naveH * 0.55, 0.46, 0.24));
    const buttPinGeo = trackGeo(new THREE.ConeGeometry(0.32, isCathedral ? 1.45 : 0.95, 4));
    buttPinGeo.rotateY(Math.PI / 4);
    for (let i = 0; i <= bayCount; i++) {
      const bx = -spanW * 0.5 + (i / bayCount) * spanW;
      const bLow = makeMesh(buttLowGeo, isCathedral ? materials.redSandstoneTrim : materials.darkGranitePlinth, `${spec.id}_buttL_${edgeIdx}_${i}`, false);
      bLow.position.set(bx, spec.naveH * 0.225, 0.24);
      const bHigh = makeMesh(buttHighGeo, materials.gizriSandstone, `${spec.id}_buttH_${edgeIdx}_${i}`, false);
      bHigh.position.set(bx, spec.naveH * 0.725, 0.14);
      const bPin = makeMesh(buttPinGeo, isCathedral ? materials.redSandstoneTrim : materials.gizriSandstone, `${spec.id}_buttP_${edgeIdx}_${i}`, false);
      bPin.position.set(bx, spec.naveH + (isCathedral ? 1.55 : 1.15), 0.08);
      edgeGroup.add(bLow, bHigh, bPin);
    }

    // Tall pointed lancet arch frame wall over glowing jewel-toned stained glass
    const lancetFrameGeo = trackGeo(
      createPointedArchArcadeWallGeometry(spanW, spec.naveH - 0.65, 0.26, bayCount, {
        archWidthRatio: isCathedral ? 0.54 : 0.46,
        archSpringY: spec.naveH * 0.48,
        archApexY: spec.naveH * 0.84,
        uvScale: 0.24,
      }),
    );
    const lancetFrame = makeMesh(lancetFrameGeo, materials.gizriSandstone, `${spec.id}_lancet_wall_${edgeIdx}`, false);
    lancetFrame.position.set(0, 0.25, 0.13);
    edgeGroup.add(lancetFrame);

    const stainedBackGeo = trackGeo(createBoxGeometryWorldUV(bayW * (isCathedral ? 0.52 : 0.44), spec.naveH * 0.62, 0.08, 0.45));
    const mullionsGeo = trackGeo(createBoxGeometryWorldUV(0.11, spec.naveH * 0.62, 0.12, 0.3));
    const hoodGeo = trackGeo(createBoxGeometryWorldUV(bayW * 0.58, 0.24, 0.22, 0.26));
    for (let i = 0; i < bayCount; i++) {
      const lx = -spanW * 0.5 + (i + 0.5) * bayW;
      const stained = makeMesh(stainedBackGeo, materials.cathedralStainedGlass, `${spec.id}_lancet_glass_${edgeIdx}_${i}`, false);
      stained.position.set(lx, spec.naveH * 0.52, 0.04);
      const tracery = makeMesh(mullionsGeo, isCathedral ? materials.redSandstoneTrim : materials.gizriSandstone, `${spec.id}_lancet_tracery_${edgeIdx}_${i}`, false);
      tracery.position.set(lx, spec.naveH * 0.52, 0.09);
      edgeGroup.add(stained, tracery);

      if (isCathedral) {
        const subMullL = makeMesh(mullionsGeo, materials.gizriSandstone, `${spec.id}_lancet_subL_${edgeIdx}_${i}`, false);
        subMullL.position.set(lx - bayW * 0.13, spec.naveH * 0.5, 0.09);
        const subMullR = makeMesh(mullionsGeo, materials.gizriSandstone, `${spec.id}_lancet_subR_${edgeIdx}_${i}`, false);
        subMullR.position.set(lx + bayW * 0.13, spec.naveH * 0.5, 0.09);
        const hood = makeMesh(hoodGeo, materials.redSandstoneTrim, `${spec.id}_lancet_hood_${edgeIdx}_${i}`, false);
        hood.position.set(lx, spec.naveH * 0.85, 0.18);
        edgeGroup.add(subMullL, subMullR, hood);
      }
    }
  });

  // Carved Rose Window WITH True Radial Stone Tracery Spokes + Projecting Gabled Entrance Porch
  const frame = computeOrientedFrameFromFootprint(clean);
  const pitchedW = Math.max(8, frame.widthU * 0.78);
  const pitchedD = Math.max(8, frame.depthV * 0.78);

  if (edges.length > 0) {
    const frontEdge = edges.reduce((best, cur) => (cur.len > best.len ? cur : best), edges[0]);
    const roseRadius = isCathedral ? 2.55 : 1.95;
    const roseY = spec.naveH * 0.74;
    const roseRingGeo = trackGeo(new THREE.TorusGeometry(roseRadius, 0.24, 8, 24));
    const roseInnerRingGeo = trackGeo(new THREE.TorusGeometry(roseRadius * 0.45, 0.11, 6, 18));
    const roseSpokeGeo = trackGeo(new THREE.BoxGeometry(0.11, roseRadius * 1.92, 0.18));
    const roseDiscGeo = trackGeo(new THREE.CylinderGeometry(roseRadius - 0.08, roseRadius - 0.08, 0.14, 20));
    roseDiscGeo.rotateX(Math.PI / 2);

    const portalGroup = new THREE.Group();
    portalGroup.name = `${spec.id}_gothic_rose_portal`;
    portalGroup.position.set(frontEdge.midX, 0.65, frontEdge.midZ);
    portalGroup.rotation.y = frontEdge.yaw;
    group.add(portalGroup);

    const roseMat = isCathedral ? materials.redSandstoneTrim : materials.gizriSandstone;
    const roseRing = makeMesh(roseRingGeo, roseMat, `${spec.id}_rose_ring`, false);
    roseRing.position.set(0, roseY, 0.34);
    const roseInner = makeMesh(roseInnerRingGeo, roseMat, `${spec.id}_rose_inner_ring`, false);
    roseInner.position.set(0, roseY, 0.34);
    const roseGlass = makeMesh(roseDiscGeo, materials.cathedralStainedGlass, `${spec.id}_rose_glass`, false);
    roseGlass.position.set(0, roseY, 0.24);
    portalGroup.add(roseRing, roseInner, roseGlass);

    for (let sp = 0; sp < 4; sp++) {
      const spoke = makeMesh(roseSpokeGeo, roseMat, `${spec.id}_rose_spoke_${sp}`, false);
      spoke.position.set(0, roseY, 0.34);
      spoke.rotation.z = (sp * Math.PI) / 4;
      portalGroup.add(spoke);
    }

    // Projecting Steeply-Gabled Gothic Entrance Porch + Recessed Teak Double Doors
    const porchW = isCathedral ? 6.8 : 5.2;
    const porchH = isCathedral ? 6.2 : 5.2;
    const porchD = isCathedral ? 2.4 : 1.85;
    const porchWallGeo = trackGeo(
      createPointedArchArcadeWallGeometry(porchW, porchH, porchD, 1, {
        archWidthRatio: 0.54,
        archSpringY: 2.35,
        archApexY: porchH - 1.15,
        uvScale: 0.24,
      }),
    );
    const entryPorch = makeMesh(porchWallGeo, materials.gizriSandstone, `${spec.id}_entry_porch`, castShadows);
    entryPorch.position.set(0, 0, porchD * 0.5);
    portalGroup.add(entryPorch);

    const porchGableGeo = trackGeo(createPedimentTriangleGeometry(porchW + 0.4, isCathedral ? 3.4 : 2.6, porchD + 0.16, 0.24));
    const porchGable = makeMesh(porchGableGeo, roseMat, `${spec.id}_entry_porch_gable`, false);
    porchGable.position.set(0, porchH, porchD * 0.5);
    portalGroup.add(porchGable);

    const doorLouverGeo = trackGeo(createBoxGeometryWorldUV(3.0, 4.2, 0.18, 0.45));
    const doorLouver = makeMesh(doorLouverGeo, materials.gothicTimberLouver, `${spec.id}_cathedral_doors`, false);
    doorLouver.position.set(0, 2.1, 0.18);
    portalGroup.add(doorLouver);

    // Flagstone entrance walkway connecting porch out to churchyard gate
    const walkLen = isCathedral ? 5.6 : 4.4;
    const walkGeo = trackGeo(createBoxGeometryWorldUV(4.4, 0.08, walkLen, 0.26));
    const walkMesh = makeMesh(walkGeo, materials.courtyardFlagstone, `${spec.id}_entry_walk`, false);
    walkMesh.position.set(0, -0.58, walkLen * 0.5);
    portalGroup.add(walkMesh);

    if (isCathedral) {
      // St. Patrick's Cathedral iconic twin octagonal flanking spires & crosses
      const flankTurretGeo = trackGeo(new THREE.CylinderGeometry(1.22, 1.42, spec.naveH + 7.2, 8));
      const flankSpireGeo = trackGeo(new THREE.ConeGeometry(1.36, 5.8, 8));
      const flankCrossGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.25, 0.14));
      const flankSpan = Math.min(8.2, frontEdge.len * 0.36);
      for (const tx of [-flankSpan, flankSpan]) {
        const fTurret = makeMesh(flankTurretGeo, materials.gizriSandstone, `st_patricks_cathedral_turret_${tx > 0 ? 'R' : 'L'}`, castShadows);
        fTurret.position.set(tx, (spec.naveH + 7.2) * 0.5, 0.28);
        const fSpire = makeMesh(flankSpireGeo, materials.redSandstoneTrim, `st_patricks_cathedral_turret_spire_${tx > 0 ? 'R' : 'L'}`, castShadows);
        fSpire.position.set(tx, spec.naveH + 10.1, 0.28);
        const fCross = makeMesh(flankCrossGeo, materials.agedBrass, `st_patricks_cathedral_turret_cross_${tx > 0 ? 'R' : 'L'}`, false);
        fCross.position.set(tx, spec.naveH + 13.4, 0.28);
        portalGroup.add(fTurret, fSpire, fCross);
      }
    } else {
      // St. Andrew's Scottish Kirk distinct gable bellcote & Celtic stone cross finial
      const bellcoteGeo = trackGeo(createBoxGeometryWorldUV(2.2, 3.2, 0.55, 0.24));
      const bellcote = makeMesh(bellcoteGeo, materials.gizriSandstone, 'saint_andrews_gable_bellcote', false);
      bellcote.position.set(0, spec.naveH + 2.4, 0.25);
      const cCrossV = makeMesh(trackGeo(new THREE.BoxGeometry(0.18, 1.35, 0.18)), materials.gizriSandstone, 'saint_andrews_gable_cross_v', false);
      cCrossV.position.set(0, spec.naveH + 4.45, 0.25);
      const cCrossH = makeMesh(trackGeo(new THREE.BoxGeometry(0.72, 0.16, 0.18)), materials.gizriSandstone, 'saint_andrews_gable_cross_h', false);
      cCrossH.position.set(0, spec.naveH + 4.65, 0.25);
      portalGroup.add(bellcote, cCrossV, cCrossH);
    }
  }

  const roofGroup = new THREE.Group();
  roofGroup.position.set(frame.centerX, 0.65 + spec.naveH, frame.centerZ);
  roofGroup.rotation.y = frame.yawRadians;
  group.add(roofGroup);

  const rShape = new THREE.Shape();
  rShape.moveTo(-pitchedD * 0.5, 0);
  rShape.lineTo(pitchedD * 0.5, 0);
  rShape.lineTo(0, isCathedral ? 5.8 : 4.8);
  rShape.closePath();
  const ridgeGeo = trackGeo(new THREE.ExtrudeGeometry(rShape, { depth: pitchedW, bevelEnabled: false }));
  ridgeGeo.rotateY(Math.PI / 2);
  ridgeGeo.translate(-pitchedW * 0.5, 0, 0);
  roofGroup.add(makeMesh(ridgeGeo, materials.heritageRoofTile, `${spec.id}_nave_roof`, castShadows));

  // Cruciform cross-transept wing on St. Patrick's Cathedral vs simple Scottish Kirk chancel apse wing
  if (isCathedral) {
    const tW = Math.max(8, pitchedD * 1.16);
    const tD = Math.max(6, pitchedW * 0.28);
    const tShape = new THREE.Shape();
    tShape.moveTo(-tD * 0.5, 0);
    tShape.lineTo(tD * 0.5, 0);
    tShape.lineTo(0, 5.3);
    tShape.closePath();
    const transeptGeo = trackGeo(new THREE.ExtrudeGeometry(tShape, { depth: tW, bevelEnabled: false }));
    transeptGeo.translate(0, 0, -tW * 0.5);
    const transept = makeMesh(transeptGeo, materials.heritageRoofTile, 'st_patricks_cathedral_transept_roof', castShadows);
    transept.position.set(-pitchedW * 0.14, 0, 0);
    roofGroup.add(transept);
  }

  // Distinct Bell Tower & Spire:
  // St. Patrick's: 50m crossing tower + 4 corner spirelets + rose-stone octagonal spire
  // St. Andrew's: 41m west square limestone kirk tower + slender Gizri broach octagonal stone spire
  const towerOffset = isCathedral ? frame.widthU * 0.22 : -frame.widthU * 0.3;
  const towerBaseH = spec.naveH + (isCathedral ? 13.5 : 10.5);
  const towerTopLocalY = towerBaseH - spec.naveH;
  const towerW = isCathedral ? 7.6 : 6.2;
  const towerGeo = trackGeo(createBoxGeometryWorldUV(towerW, towerBaseH, towerW, 0.18));
  const towerMesh = makeMesh(towerGeo, materials.gizriSandstone, `${spec.id}_bell_tower`, castShadows);
  towerMesh.position.set(towerOffset, towerBaseH * 0.5 - spec.naveH, 0);
  roofGroup.add(towerMesh);

  const trimMat = isCathedral ? materials.redSandstoneTrim : materials.darkGranitePlinth;
  const spireMat = isCathedral ? materials.redSandstoneTrim : materials.gizriSandstone;

  const tCorniceGeo = trackGeo(createBoxGeometryWorldUV(towerW + 0.65, 0.54, towerW + 0.65, 0.22));
  const tCornice = makeMesh(tCorniceGeo, trimMat, `${spec.id}_tower_cornice`, false);
  tCornice.position.set(towerOffset, towerTopLocalY - 0.15, 0);
  roofGroup.add(tCornice);

  const buttressGeo = trackGeo(createBoxGeometryWorldUV(0.72, towerBaseH, 0.72, 0.22));
  const pinnacleBaseGeo = trackGeo(createBoxGeometryWorldUV(0.74, 2.2, 0.74, 0.24));
  const pinnacleConeGeo = trackGeo(new THREE.ConeGeometry(0.46, isCathedral ? 2.8 : 2.1, 4));
  pinnacleConeGeo.rotateY(Math.PI / 4);
  const bOff = towerW * 0.47;
  for (const sx of [-bOff, bOff]) {
    for (const sz of [-bOff, bOff]) {
      const but = makeMesh(buttressGeo, trimMat, `${spec.id}_tbutt_${sx}_${sz}`, false);
      but.position.set(towerOffset + sx, towerBaseH * 0.5 - spec.naveH, sz);
      const pinBase = makeMesh(pinnacleBaseGeo, materials.gizriSandstone, `${spec.id}_pinb_${sx}_${sz}`, false);
      pinBase.position.set(towerOffset + sx, towerTopLocalY + 1.1, sz);
      const pinCone = makeMesh(pinnacleConeGeo, spireMat, `${spec.id}_pinc_${sx}_${sz}`, false);
      pinCone.position.set(towerOffset + sx, towerTopLocalY + 3.4, sz);
      roofGroup.add(but, pinBase, pinCone);
    }
  }

  // Paired Gothic belfry louver openings on all 4 upper tower faces
  const belfryY = towerTopLocalY - 3.2;
  const louverNSGeo = trackGeo(createBoxGeometryWorldUV(2.4, 3.8, 0.16, 0.45));
  const louverEWGeo = trackGeo(createBoxGeometryWorldUV(0.16, 3.8, 2.4, 0.45));
  const faceDist = towerW * 0.5 + 0.04;
  for (const sz of [-faceDist, faceDist]) {
    const lNS = makeMesh(louverNSGeo, materials.gothicTimberLouver, `${spec.id}_belfry_z_${sz}`, false);
    lNS.position.set(towerOffset, belfryY, sz);
    roofGroup.add(lNS);
  }
  for (const sx of [-faceDist, faceDist]) {
    const lEW = makeMesh(louverEWGeo, materials.gothicTimberLouver, `${spec.id}_belfry_x_${sx}`, false);
    lEW.position.set(towerOffset + sx, belfryY, 0);
    roofGroup.add(lEW);
  }

  const spireH = Math.max(10, spec.spireTotalH - towerBaseH);
  const spireGeo = trackGeo(new THREE.ConeGeometry(towerW * (isCathedral ? 0.45 : 0.41), spireH, 8));
  const spireMesh = makeMesh(spireGeo, spireMat, `${spec.id}_spire`, castShadows);
  spireMesh.position.set(towerOffset, towerTopLocalY + spireH * 0.5, 0);
  roofGroup.add(spireMesh);

  const crossVGeo = trackGeo(new THREE.BoxGeometry(0.18, 2.0, 0.18));
  const crossV = makeMesh(crossVGeo, materials.agedBrass, `${spec.id}_cross_v`, false);
  crossV.position.set(towerOffset, towerTopLocalY + spireH + 0.95, 0);
  const crossHGeo = trackGeo(new THREE.BoxGeometry(1.05, 0.16, 0.16));
  const crossH = makeMesh(crossHGeo, materials.agedBrass, `${spec.id}_cross_h`, false);
  crossH.position.set(towerOffset, towerTopLocalY + spireH + 1.28, 0);
  roofGroup.add(crossV, crossH);

  return group;
}

/**
 * 1931 Monument to Christ the King (way/681523988) in St. Patrick's Cathedral courtyard:
 * 16.5m (54-ft) carved white Makrana marble stepped shrine, Gothic baldachin, and cross-crowned spire.
 */
function buildChristTheKingMonument(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hero_christ_the_king_monument';
  const cx = b.centroidLocal.x;
  const cz = b.centroidLocal.z;

  const baseGroup = new THREE.Group();
  baseGroup.position.set(cx, 0, cz);
  group.add(baseGroup);

  // Grounded granite & marble stepped octagonal terrace matching OSM monument footprint
  const step1Geo = trackGeo(new THREE.CylinderGeometry(8.8, 9.4, 0.45, 8));
  const step1 = makeMesh(step1Geo, materials.darkGranitePlinth, 'ctk_step_1', false);
  step1.position.y = 0.225;
  const step2Geo = trackGeo(new THREE.CylinderGeometry(6.6, 7.1, 0.48, 8));
  const step2 = makeMesh(step2Geo, materials.courtyardFlagstone, 'ctk_step_2', false);
  step2.position.y = 0.69;
  const step3Geo = trackGeo(new THREE.CylinderGeometry(4.6, 5.0, 0.54, 8));
  const step3 = makeMesh(step3Geo, materials.whiteMarbleMonument, 'ctk_step_3', false);
  step3.position.y = 1.2;
  baseGroup.add(step1, step2, step3);

  // Main carved white Makrana marble shrine pedestal with Latin inscription tablets
  const pedGeo = trackGeo(createBoxGeometryWorldUV(4.4, 5.2, 4.4, 0.22));
  const ped = makeMesh(pedGeo, materials.whiteMarbleMonument, 'ctk_marble_pedestal', castShadows);
  ped.position.y = 4.07;
  const pedCapGeo = trackGeo(createBoxGeometryWorldUV(5.0, 0.65, 5.0, 0.24));
  const pedCap = makeMesh(pedCapGeo, materials.whiteMarbleMonument, 'ctk_pedestal_cornice', false);
  pedCap.position.y = 6.95;
  baseGroup.add(ped, pedCap);

  // Corner pilasters & brass inscription plaques on 4 sides
  const pilGeo = trackGeo(createBoxGeometryWorldUV(0.65, 5.2, 0.65, 0.24));
  const plaqueGeo = trackGeo(createBoxGeometryWorldUV(2.3, 1.85, 0.14, 0.35));
  for (const sx of [-1.95, 1.95]) {
    for (const sz of [-1.95, 1.95]) {
      const pil = makeMesh(pilGeo, materials.courtyardFlagstone, `ctk_pil_${sx}_${sz}`, false);
      pil.position.set(sx, 4.07, sz);
      baseGroup.add(pil);
    }
  }
  for (let s = 0; s < 4; s++) {
    const g = new THREE.Group();
    g.rotation.y = (s * Math.PI) / 2;
    const plaque = makeMesh(plaqueGeo, materials.agedBrass, `ctk_plaque_${s}`, false);
    plaque.position.set(0, 4.15, 2.24);
    g.add(plaque);
    baseGroup.add(g);
  }

  // Open Gothic 4-Column Marble Baldachin Canopy (7.25m .. 11.4m)
  const canopyColGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.26, 3.8, 10));
  for (const sx of [-1.45, 1.45]) {
    for (const sz of [-1.45, 1.45]) {
      const c = makeMesh(canopyColGeo, materials.whiteMarbleMonument, `ctk_canopy_col_${sx}_${sz}`, castShadows);
      c.position.set(sx, 9.15, sz);
      baseGroup.add(c);
    }
  }

  // Inner gilded Christ the King statue pedestal inside baldachin
  const statuePedGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.85, 1.4, 8));
  const statueBodyGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 1.8, 8));
  const statueHeadGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 8));
  baseGroup.add(
    (() => { const m = makeMesh(statuePedGeo, materials.whiteMarbleMonument, 'ctk_statue_base', false); m.position.y = 7.95; return m; })(),
    (() => { const m = makeMesh(statueBodyGeo, materials.whiteMarbleMonument, 'ctk_statue_body', false); m.position.y = 9.55; return m; })(),
    (() => { const m = makeMesh(statueHeadGeo, materials.whiteMarbleMonument, 'ctk_statue_head', false); m.position.y = 10.65; return m; })(),
  );

  // Carved marble canopy crown & 54-ft (~16.5m) pointed Gothic spire + gilded cross
  const canopyCrownGeo = trackGeo(createBoxGeometryWorldUV(3.8, 0.72, 3.8, 0.24));
  const canopyCrown = makeMesh(canopyCrownGeo, materials.whiteMarbleMonument, 'ctk_canopy_crown', false);
  canopyCrown.position.y = 11.35;
  const spireGeo = trackGeo(new THREE.ConeGeometry(1.75, 4.1, 8));
  const spire = makeMesh(spireGeo, materials.whiteMarbleMonument, 'ctk_marble_spire', castShadows);
  spire.position.y = 13.75;
  const crossV = makeMesh(trackGeo(new THREE.BoxGeometry(0.16, 1.35, 0.16)), materials.agedBrass, 'ctk_cross_v', false);
  crossV.position.y = 16.35;
  const crossH = makeMesh(trackGeo(new THREE.BoxGeometry(0.82, 0.14, 0.14)), materials.agedBrass, 'ctk_cross_h', false);
  crossH.position.y = 16.58;
  baseGroup.add(canopyCrown, spire, crossV, crossH);

  return group;
}

/**
 * Landscaped church grounds compound (for St. Patrick's Cathedral way/681523987 & St. Andrew's way/909203137):
 * stone precinct wall, iron picket fence, paved walkways, manicured turf lawns, and perimeter shade trees.
 */
function buildChurchPrecinctCompound(
  lu: ProcessedLandUse,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  options: { id: string; paveAll: boolean },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `hero_${options.id}_compound`;
  const clean = cleanOpenRing(lu.pointsLocal);
  if (clean.length < 3) return group;

  const baseGeo = createExtrudedFootprintGeometry(clean, 0.12, { baseY: 0.0, uvScale: 0.12 });
  if (baseGeo) {
    group.add(
      makeMesh(
        trackGeo(baseGeo),
        options.paveAll ? materials.courtyardFlagstone : materials.parkLawnTurf,
        `${options.id}_compound_ground`,
        false,
      ),
    );
  }

  // Sandstone dwarf wall & wrought-iron pickets framing the church compound
  const edges = extractPolygonEdges(clean, 4.0);
  const pierGeo = trackGeo(createBoxGeometryWorldUV(0.56, 1.75, 0.56, 0.24));
  const picketGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.88, 0.055));
  edges.forEach((edge, i) => {
    const wallGeo = trackGeo(createBoxGeometryWorldUV(edge.len, 0.62, 0.36, 0.22));
    const wall = makeMesh(wallGeo, materials.gizriSandstone, `${options.id}_cwall_${i}`, false);
    wall.position.set(edge.midX - edge.outX * 0.2, 0.31, edge.midZ - edge.outZ * 0.2);
    wall.rotation.y = edge.yaw;
    group.add(wall);

    const fenceGrp = new THREE.Group();
    fenceGrp.position.set(edge.midX - edge.outX * 0.2, 0.62, edge.midZ - edge.outZ * 0.2);
    fenceGrp.rotation.y = edge.yaw;
    group.add(fenceGrp);

    const railGeo = trackGeo(new THREE.BoxGeometry(edge.len, 0.06, 0.08));
    const topR = makeMesh(railGeo, materials.wroughtIron, `${options.id}_crail_${i}`, false);
    topR.position.y = 0.85;
    fenceGrp.add(topR);

    const piers = Math.max(1, Math.floor(edge.len / 9.5));
    for (let p = 0; p <= piers; p++) {
      const px = -edge.len * 0.48 + (p / piers) * (edge.len * 0.96);
      const pier = makeMesh(pierGeo, materials.redSandstoneTrim, `${options.id}_cpier_${i}_${p}`, false);
      pier.position.set(px, 0.25, 0);
      fenceGrp.add(pier);
    }

    const pickets = Math.min(36, Math.max(4, Math.floor(edge.len / 1.0)));
    for (let k = 0; k < pickets; k++) {
      const kx = -edge.len * 0.47 + (k / Math.max(1, pickets - 1)) * (edge.len * 0.94);
      const bar = makeMesh(picketGeo, materials.wroughtIron, `${options.id}_cbar_${i}_${k}`, false);
      bar.position.set(kx, 0.44, 0);
      fenceGrp.add(bar);
    }
  });

  // For St. Patrick's paved forecourt plaza, add sandstone-curbed manicured lawn parterres flanking the Monument axis,
  // ceremonial processional curbing, and heritage compound lamps; for St. Andrew's kirk lawn, add a flagstone church path & parterres.
  const frame = computeOrientedFrameFromFootprint(clean);
  const lampPostGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.1, 3.6, 8));
  const lampGlobeGeo = trackGeo(new THREE.SphereGeometry(0.22, 10, 8));

  if (options.paveAll) {
    // Processional stone runner linking the Monument (487, 67) toward St. Patrick's Cathedral entrance (542, 43)
    const dx = 542 - 487;
    const dz = 43 - 67;
    const dist = Math.hypot(dx, dz);
    const axisYaw = Math.atan2(dx, dz);
    const runnerGeo = trackGeo(createBoxGeometryWorldUV(5.4, 0.1, dist * 0.52, 0.22));
    const runner = makeMesh(runnerGeo, materials.urbanStoneApron, `${options.id}_processional_walk`, false);
    runner.position.set(487 + dx * 0.34, 0.14, 67 + dz * 0.34);
    runner.rotation.y = axisYaw;
    group.add(runner);

    // 4 sandstone-curbed manicured turf parterres + garden lamps flanking Monument & forecourt
    const parterreW = 6.8;
    const parterreD = 4.6;
    const curbGeo = trackGeo(createBoxGeometryWorldUV(parterreW + 0.48, 0.24, parterreD + 0.48, 0.26));
    const turfGeo = trackGeo(createBoxGeometryWorldUV(parterreW, 0.28, parterreD, 0.14));
    const cosA = Math.cos(axisYaw);
    const sinA = Math.sin(axisYaw);
    for (const [fwd, side] of [
      [-14.5, -13.5],
      [-14.5, 13.5],
      [14.5, -13.5],
      [14.5, 13.5],
    ]) {
      const wx = 487 + sinA * fwd + cosA * side;
      const wz = 67 + cosA * fwd - sinA * side;
      if (
        pointInPolygonXZ({ x: wx, z: wz }, clean) &&
        Math.hypot(wx - 542, wz - 43) > 21
      ) {
        const curb = makeMesh(curbGeo, materials.redSandstoneTrim, `${options.id}_parterre_curb_${fwd}_${side}`, false);
        curb.position.set(wx, 0.12, wz);
        curb.rotation.y = axisYaw;
        const turf = makeMesh(turfGeo, materials.parkLawnTurf, `${options.id}_lawn_parterre_${fwd}_${side}`, false);
        turf.position.set(wx, 0.14, wz);
        turf.rotation.y = axisYaw;
        group.add(curb, turf);

        const lx = 487 + sinA * fwd + cosA * (side > 0 ? 8.8 : -8.8);
        const lz = 67 + cosA * fwd - sinA * (side > 0 ? 8.8 : -8.8);
        if (pointInPolygonXZ({ x: lx, z: lz }, clean)) {
          const post = makeMesh(lampPostGeo, materials.wroughtIron, `${options.id}_lamp_post_${fwd}_${side}`, false);
          post.position.set(lx, 1.85, lz);
          const globe = makeMesh(lampGlobeGeo, materials.marketLanternGlow, `${options.id}_lamp_globe_${fwd}_${side}`, false);
          globe.position.set(lx, 3.74, lz);
          group.add(post, globe);
        }
      }
    }
  } else {
    // St. Andrew's Kirk manicured flagstone approach path, trimmed floral hedges, and lamp posts
    const pathLen = Math.min(34, frame.depthV * 0.72);
    const approachGeo = trackGeo(createBoxGeometryWorldUV(4.2, 0.12, pathLen, 0.24));
    const approach = makeMesh(approachGeo, materials.parkStonePath, `${options.id}_kirk_walk`, false);
    approach.position.set(-328, 0.12, 132);
    approach.rotation.y = frame.yawRadians;
    group.add(approach);

    const hedgeCurbGeo = trackGeo(createBoxGeometryWorldUV(3.6, 0.22, 1.8, 0.24));
    const hedgeGeo = trackGeo(createBoxGeometryWorldUV(3.1, 0.62, 1.35, 0.35));
    for (const [sx, sz] of [
      [-6.5, 139],
      [6.5, 139],
      [-6.5, 127],
      [6.5, 127],
    ]) {
      const px = -328 + sx;
      if (pointInPolygonXZ({ x: px, z: sz }, clean)) {
        const curb = makeMesh(hedgeCurbGeo, materials.redSandstoneTrim, `${options.id}_kirk_hcurb_${sx}_${sz}`, false);
        curb.position.set(px, 0.14, sz);
        const hedge = makeMesh(hedgeGeo, materials.floralHedgeFoliage, `${options.id}_kirk_hedge_${sx}_${sz}`, false);
        hedge.position.set(px, 0.52, sz);
        const post = makeMesh(lampPostGeo, materials.wroughtIron, `${options.id}_kirk_lamp_${sx}_${sz}`, false);
        post.position.set(px + (sx < 0 ? 2.6 : -2.6), 1.85, sz);
        const globe = makeMesh(lampGlobeGeo, materials.marketLanternGlow, `${options.id}_kirk_globe_${sx}_${sz}`, false);
        globe.position.set(px + (sx < 0 ? 2.6 : -2.6), 3.74, sz);
        group.add(curb, hedge, post, globe);
      }
    }
  }

  // Perimeter shade trees inside compound away from center structures
  const trunkGeo = trackGeo(createForkedNeemTrunkGeometry());
  const canopyGeo = trackGeo(createOrganicNeemCanopyGeometry());
  edges.forEach((edge, i) => {
    if (edge.len < 12) return;
    const treeCount = Math.min(4, Math.floor(edge.len / 18));
    for (let t = 0; t < treeCount; t++) {
      const frac = -0.35 + (t / Math.max(1, treeCount - 1)) * 0.7;
      const alongX = Math.cos(-edge.yaw) * (frac * edge.len);
      const alongZ = Math.sin(-edge.yaw) * (frac * edge.len);
      const px = edge.midX + alongX - edge.outX * 3.6;
      const pz = edge.midZ + alongZ - edge.outZ * 3.6;
      if (!pointInPolygonXZ({ x: px, z: pz }, clean)) continue;
      // Avoid clipping Monument to Christ the King (487, 67) or Cathedrals
      if (Math.hypot(px - 487, pz - 67) < 12 || Math.hypot(px - 542, pz - 43) < 22 || Math.hypot(px - -328, pz - 114) < 20) {
        continue;
      }
      const tr = makeMesh(trunkGeo, materials.neemTreeBark, `${options.id}_tree_tr_${i}_${t}`, castShadows);
      tr.position.set(px, 0.12, pz);
      tr.rotation.y = (i + t) * 1.1;
      tr.scale.setScalar(0.88);
      const cn = makeMesh(canopyGeo, materials.neemLeafCanopy, `${options.id}_tree_cn_${i}_${t}`, castShadows);
      cn.position.set(px, 0.12, pz);
      cn.rotation.y = (i + t) * 1.1;
      cn.scale.setScalar(0.88);
      group.add(tr, cn);
    }
  });

  return group;
}

/**
 * Colonial sandstone Heritage Reading Room / Garden Pavilion inside Jahangir Park (way/737451254).
 */
function buildJahangirReadingPavilion(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hero_jahangir_reading_pavilion';
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  addPerimeterUrbanApron(group, clean, 2.2, materials.parkStonePath, trackGeo, makeMesh, 'jp_pavilion');

  const plinthGeo = createExtrudedFootprintGeometry(clean, 0.55, { baseY: 0.0, uvScale: 0.18 });
  if (plinthGeo) group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, 'jp_pavilion_plinth', false));

  const bodyH = 6.2;
  const bodyGeo = createExtrudedFootprintGeometry(clean, bodyH, { baseY: 0.55, uvScale: 0.2 });
  if (bodyGeo) group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, 'jp_pavilion_body', castShadows));

  addEdgeArticulatedMasonryDetails(
    group,
    clean,
    {
      baseY: 0.55,
      bodyHeight: bodyH,
      floors: 1,
      wallMat: materials.gizriSandstone,
      trimMat: materials.redSandstoneTrim,
      plinthMat: materials.darkGranitePlinth,
      glassMat: materials.heritageGlass,
      interiorMat: materials.warmArcadeInterior,
      louverMat: materials.gothicTimberLouver,
      parapetHeight: 0.85,
      hasGroundArcade: true,
      hasChajjas: true,
      addShutters: true,
    },
    trackGeo,
    makeMesh,
    'jp_pavilion',
  );

  const frame = computeOrientedFrameFromFootprint(clean);
  const rShape = new THREE.Shape();
  const roofD = Math.max(6, frame.depthV * 0.84);
  const roofW = Math.max(8, frame.widthU * 0.88);
  rShape.moveTo(-roofD * 0.5, 0);
  rShape.lineTo(roofD * 0.5, 0);
  rShape.lineTo(0, 2.8);
  rShape.closePath();
  const roofGeo = trackGeo(new THREE.ExtrudeGeometry(rShape, { depth: roofW, bevelEnabled: false }));
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.translate(-roofW * 0.5, 0, 0);
  const roofMesh = makeMesh(roofGeo, materials.heritageRoofTile, 'jp_pavilion_pitched_roof', castShadows);
  roofMesh.position.set(frame.centerX, 0.55 + bodyH, frame.centerZ);
  roofMesh.rotation.y = frame.yawRadians;
  group.add(roofMesh);

  return group;
}

function buildCivicSandstoneMonument(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  spec: { id: string; bodyH: number; floors: number; hasDome: boolean; domeH?: number },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `hero_${spec.id}`;
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  addPerimeterUrbanApron(group, clean, 3.4, materials.urbanStoneApron, trackGeo, makeMesh, spec.id);

  const plinthH = 0.95;
  const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, {
    innerRings: b.innerRingsLocal,
    baseY: 0.0,
    uvScale: 0.16,
  });
  if (plinthGeo) {
    group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, `${spec.id}_plinth`, false));
  }

  const bodyGeo = createExtrudedFootprintGeometry(clean, spec.bodyH, {
    innerRings: b.innerRingsLocal,
    baseY: plinthH,
    uvScale: 0.15,
  });
  if (bodyGeo) {
    group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, `${spec.id}_masonry_body`, castShadows));
  }

  addEdgeArticulatedMasonryDetails(
    group,
    clean,
    {
      baseY: plinthH,
      bodyHeight: spec.bodyH,
      floors: spec.floors,
      wallMat: materials.gizriSandstone,
      trimMat: materials.redSandstoneTrim,
      plinthMat: materials.darkGranitePlinth,
      glassMat: materials.heritageGlass,
      interiorMat: materials.archInteriorShadow,
      louverMat: materials.gothicTimberLouver,
      parapetHeight: 1.15,
      hasGroundArcade: true,
      hasChajjas: true,
      addShutters: true,
    },
    trackGeo,
    makeMesh,
    spec.id,
  );

  // Monumental Neo-Classical Porticoes along primary long exterior facades
  const edges = extractPolygonEdges(clean, 8.0);
  if (edges.length > 0) {
    const sortedEdges = [...edges].sort((a, b) => b.len - a.len);
    const primaryEdges = sortedEdges.slice(0, sortedEdges.length >= 2 && sortedEdges[1].len >= 34 ? 2 : 1);
    primaryEdges.forEach((frontEdge, idx) => {
      addClassicalEntrancePortico(
        group,
        frontEdge,
        {
          baseY: plinthH,
          columnH: Math.min(11.5, spec.bodyH * 0.62),
          porticoW: 15.5,
          porticoDepth: 2.3,
          pedimentH: 3.2,
          colCount: 6,
          stoneMat: materials.gizriSandstone,
          trimMat: materials.redSandstoneTrim,
          plinthMat: materials.darkGranitePlinth,
          shadowMat: materials.archInteriorShadow,
        },
        trackGeo,
        makeMesh,
        idx === 0 ? spec.id : `${spec.id}_secondary_${idx}`,
        castShadows,
      );
    });
  }

  // Grand Heritage Drum & Dome inside centroid for Sindh High Court & Sindh Assembly
  if (spec.hasDome) {
    const roofY = plinthH + spec.bodyH;
    const drumR = 9.2;
    const drumH = 5.6;
    const drumGeo = trackGeo(new THREE.CylinderGeometry(drumR, drumR + 0.7, drumH, 16));
    const drum = makeMesh(drumGeo, materials.gizriSandstone, `${spec.id}_dome_drum`, castShadows);
    drum.position.set(b.centroidLocal.x, roofY + drumH * 0.5, b.centroidLocal.z);
    group.add(drum);

    // Clerestory recessed arches & stone ribs encircling the drum
    const drumWinGeo = trackGeo(new THREE.BoxGeometry(1.4, 2.7, 0.28));
    const drumRibGeo = trackGeo(createBoxGeometryWorldUV(0.45, drumH * 0.88, 0.42, 0.24));
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const win = makeMesh(drumWinGeo, materials.archInteriorShadow, `${spec.id}_drum_win_${i}`, false);
      win.position.set(
        b.centroidLocal.x + Math.cos(ang) * (drumR + 0.12),
        roofY + drumH * 0.52,
        b.centroidLocal.z + Math.sin(ang) * (drumR + 0.12),
      );
      win.rotation.y = -ang + Math.PI / 2;
      group.add(win);

      const ribAng = ang + Math.PI / 8;
      const rib = makeMesh(drumRibGeo, materials.redSandstoneTrim, `${spec.id}_drum_rib_${i}`, false);
      rib.position.set(
        b.centroidLocal.x + Math.cos(ribAng) * (drumR + 0.25),
        roofY + drumH * 0.5,
        b.centroidLocal.z + Math.sin(ribAng) * (drumR + 0.25),
      );
      rib.rotation.y = -ribAng + Math.PI / 2;
      group.add(rib);
    }

    const drumCollarGeo = trackGeo(new THREE.CylinderGeometry(drumR + 0.9, drumR + 0.5, 0.78, 16));
    const drumCollar = makeMesh(drumCollarGeo, materials.redSandstoneTrim, `${spec.id}_dome_collar`, false);
    drumCollar.position.set(b.centroidLocal.x, roofY + drumH + 0.25, b.centroidLocal.z);
    group.add(drumCollar);

    const domeH = spec.domeH ?? 9.5;
    const domeGeo = trackGeo(new THREE.SphereGeometry(drumR * 0.96, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const dome = makeMesh(domeGeo, materials.redSandstoneTrim, `${spec.id}_dome`, castShadows);
    dome.scale.set(1, domeH / drumR, 1);
    dome.position.set(b.centroidLocal.x, roofY + drumH + 0.4, b.centroidLocal.z);
    group.add(dome);

    const lanternGeo = trackGeo(new THREE.CylinderGeometry(1.15, 1.35, 1.6, 8));
    const lantern = makeMesh(lanternGeo, materials.gizriSandstone, `${spec.id}_dome_lantern`, false);
    lantern.position.set(b.centroidLocal.x, roofY + drumH + domeH + 0.55, b.centroidLocal.z);
    group.add(lantern);

    const finialGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.22, 2.2, 8));
    const finial = makeMesh(finialGeo, materials.agedBrass, `${spec.id}_dome_finial`, false);
    finial.position.set(b.centroidLocal.x, roofY + drumH + domeH + 2.1, b.centroidLocal.z);
    group.add(finial);
  }

  return group;
}

function buildHeritageCornerBlock(
  b: ProcessedBuilding,
  materials: HeritageMaterials,
  castShadows: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  makeMesh: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, cast?: boolean) => THREE.Mesh,
  spec: { id: string; floors: number; bodyH: number },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `hero_${spec.id}`;
  const clean = cleanOpenRing(b.footprintLocal);
  if (clean.length < 3) return group;

  addPerimeterUrbanApron(group, clean, 2.4, materials.urbanStoneApron, trackGeo, makeMesh, spec.id);

  const plinthH = 0.45;
  const plinthGeo = createExtrudedFootprintGeometry(clean, plinthH, {
    innerRings: b.innerRingsLocal,
    baseY: 0,
    uvScale: 0.18,
  });
  if (plinthGeo) group.add(makeMesh(trackGeo(plinthGeo), materials.darkGranitePlinth, `${spec.id}_plinth`, false));

  const bodyGeo = createExtrudedFootprintGeometry(clean, spec.bodyH, {
    innerRings: b.innerRingsLocal,
    baseY: plinthH,
    uvScale: 0.16,
  });
  if (bodyGeo) group.add(makeMesh(trackGeo(bodyGeo), materials.gizriSandstone, `${spec.id}_body`, castShadows));

  addEdgeArticulatedMasonryDetails(
    group,
    clean,
    {
      baseY: plinthH,
      bodyHeight: spec.bodyH,
      floors: spec.floors,
      wallMat: materials.gizriSandstone,
      trimMat: materials.redSandstoneTrim,
      plinthMat: materials.darkGranitePlinth,
      glassMat: materials.heritageGlass,
      interiorMat: materials.archInteriorShadow,
      louverMat: materials.gothicTimberLouver,
      parapetHeight: 1.0,
      hasGroundArcade: true,
      hasChajjas: true,
      addShutters: true,
    },
    trackGeo,
    makeMesh,
    spec.id,
  );

  // Corner arcade colonnade screen with shadowed depth backing & sandstone spandrels
  const edges = extractPolygonEdges(clean, 8.0);
  if (edges.length > 0) {
    const mainEdge = edges.reduce((best, cur) => (cur.len > best.len ? cur : best), edges[0]);
    const screenW = Math.max(4, mainEdge.len - 2.4);
    const bays = Math.max(3, Math.round(mainEdge.len / 5.5));
    const arcadeGeo = trackGeo(
      createPointedArchArcadeWallGeometry(screenW, 4.2, 0.36, bays, {
        archWidthRatio: 0.6,
        archSpringY: 2.15,
        archApexY: 3.45,
      }),
    );
    const arcade = makeMesh(arcadeGeo, materials.redSandstoneTrim, `${spec.id}_colonnade_screen`, false);
    arcade.position.set(
      mainEdge.midX + mainEdge.outX * 0.24,
      plinthH,
      mainEdge.midZ + mainEdge.outZ * 0.24,
    );
    arcade.rotation.y = mainEdge.yaw;
    group.add(arcade);

    const backingGeo = trackGeo(new THREE.BoxGeometry(screenW - 0.5, 3.85, 0.12));
    const backing = makeMesh(backingGeo, materials.archInteriorShadow, `${spec.id}_colonnade_shadow`, false);
    backing.position.set(
      mainEdge.midX + mainEdge.outX * 0.06,
      plinthH + 1.92,
      mainEdge.midZ + mainEdge.outZ * 0.06,
    );
    backing.rotation.y = mainEdge.yaw;
    group.add(backing);
  }

  // Rooftop heritage mumty stairwell strictly verified inside actual polygon (never cantilevered over concave notches!)
  const frame = computeOrientedFrameFromFootprint(clean);
  if (frame.widthU > 10 && frame.depthV > 8) {
    const safeMumty = findSafeRooftopBoxPlacement(
      b,
      frame,
      clean,
      Math.min(5.0, frame.widthU * 0.2),
      Math.min(4.2, frame.depthV * 0.22),
    );
    if (safeMumty) {
      const roofY = plinthH + spec.bodyH;
      const mumtyGeo = trackGeo(createBoxGeometryWorldUV(safeMumty.w, 2.5, safeMumty.d, 0.22));
      const mumty = makeMesh(mumtyGeo, materials.gizriSandstone, `${spec.id}_rooftop_mumty`, false);
      mumty.position.set(safeMumty.x, roofY + 1.25, safeMumty.z);
      mumty.rotation.y = safeMumty.yaw;
      group.add(mumty);

      const mumtyCapGeo = trackGeo(createBoxGeometryWorldUV(safeMumty.w + 0.4, 0.28, safeMumty.d + 0.4, 0.24));
      const mumtyCap = makeMesh(mumtyCapGeo, materials.redSandstoneTrim, `${spec.id}_rooftop_mumty_cap`, false);
      mumtyCap.position.set(safeMumty.x, roofY + 2.6, safeMumty.z);
      mumtyCap.rotation.y = safeMumty.yaw;
      group.add(mumtyCap);
    }
  }

  return group;
}

/**
 * Builds the bespoke Saddar & M.A. Jinnah Road heritage/civic landmark anchors
 * outside Empress Market on their exact verified OSM polygons.
 */
export function buildSaddarHeroLandmarks(
  dataset: ProcessedMapDataset,
  materials: HeritageMaterials,
  castShadows: boolean,
): SaddarLandmarksBuildResult {
  const root = new THREE.Group();
  root.name = 'saddar_hero_heritage_landmarks';
  const geometries: THREE.BufferGeometry[] = [];
  const landmarkIds: string[] = [];
  const handledBuildingOsmIds = new Set<string>();
  const handledLandUseOsmIds = new Set<string>();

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

  // 1. Land Use Hero Anchors: Jahangir Park (way/313212947), St. Patrick's Compound (way/681523987), St. Andrew's Compound (way/909203137)
  const jehangirPark = dataset.landUse.find(
    (lu) => lu.osmId === 'way/313212947' || /jehangir|jahangir/i.test(lu.name ?? ''),
  );
  if (jehangirPark) {
    root.add(buildJehangirPark(jehangirPark, materials, castShadows, trackGeo, makeMesh));
    handledLandUseOsmIds.add(jehangirPark.osmId);
    landmarkIds.push(jehangirPark.osmId);
  }

  const stPatricksCompound = dataset.landUse.find((lu) => lu.osmId === 'way/681523987');
  if (stPatricksCompound) {
    root.add(
      buildChurchPrecinctCompound(stPatricksCompound, materials, castShadows, trackGeo, makeMesh, {
        id: 'st_patricks',
        paveAll: true,
      }),
    );
    handledLandUseOsmIds.add(stPatricksCompound.osmId);
    landmarkIds.push(stPatricksCompound.osmId);
  }

  const stAndrewsCompound = dataset.landUse.find((lu) => lu.osmId === 'way/909203137');
  if (stAndrewsCompound) {
    root.add(
      buildChurchPrecinctCompound(stAndrewsCompound, materials, castShadows, trackGeo, makeMesh, {
        id: 'saint_andrews',
        paveAll: false,
      }),
    );
    handledLandUseOsmIds.add(stAndrewsCompound.osmId);
    landmarkIds.push(stAndrewsCompound.osmId);
  }

  // 2. Hero Architectural Buildings matched explicitly by OSM ID
  const buildingsById = new Map<string, ProcessedBuilding>();
  for (const b of dataset.buildings) {
    if (HERO_LANDMARK_OSM_IDS.has(b.osmId)) {
      buildingsById.set(b.osmId, b);
    }
  }

  const addHero = (osmId: string, built: THREE.Group) => {
    root.add(built);
    handledBuildingOsmIds.add(osmId);
    landmarkIds.push(osmId);
  };

  const jpPavilion = buildingsById.get('way/737451254');
  if (jpPavilion) {
    addHero(
      jpPavilion.osmId,
      buildJahangirReadingPavilion(jpPavilion, materials, castShadows, trackGeo, makeMesh),
    );
  }

  const rainbow = buildingsById.get('way/354298947');
  if (rainbow) addHero(rainbow.osmId, buildRainbowCentre(rainbow, materials, castShadows, trackGeo, makeMesh));

  const gadhially = buildingsById.get('way/724176557');
  if (gadhially) {
    addHero(
      gadhially.osmId,
      buildHeritageCornerBlock(gadhially, materials, castShadows, trackGeo, makeMesh, {
        id: 'gadhially_building',
        floors: 4,
        bodyH: 14.4,
      }),
    );
  }

  const empressView = buildingsById.get('relation/12343444');
  if (empressView) {
    addHero(
      empressView.osmId,
      buildHeritageCornerBlock(empressView, materials, castShadows, trackGeo, makeMesh, {
        id: 'empress_view',
        floors: 5,
        bodyH: 16.5,
      }),
    );
  }

  const noorBhoy = buildingsById.get('way/757521078');
  if (noorBhoy) {
    addHero(
      noorBhoy.osmId,
      buildHeritageCornerBlock(noorBhoy, materials, castShadows, trackGeo, makeMesh, {
        id: 'noor_bhoy_sons',
        floors: noorBhoy.levels ?? 4,
        bodyH: (noorBhoy.levels ?? 4) * 3.8,
      }),
    );
  }

  const kda = buildingsById.get('relation/10452456');
  if (kda) {
    addHero(
      kda.osmId,
      buildHeritageCornerBlock(kda, materials, castShadows, trackGeo, makeMesh, {
        id: 'kda_building',
        floors: 4,
        bodyH: 15.2,
      }),
    );
  }

  const stateLife = buildingsById.get('way/526498276');
  if (stateLife) {
    addHero(
      stateLife.osmId,
      buildHeritageCornerBlock(stateLife, materials, castShadows, trackGeo, makeMesh, {
        id: 'state_life_building',
        floors: 3,
        bodyH: 12.6,
      }),
    );
  }

  const fireTemple = buildingsById.get('way/693168855');
  if (fireTemple) {
    addHero(fireTemple.osmId, buildParsiFireTemple(fireTemple, materials, castShadows, trackGeo, makeMesh));
  }

  const stPatricks = buildingsById.get('way/681523986');
  if (stPatricks) {
    addHero(
      stPatricks.osmId,
      buildNeoGothicChurch(stPatricks, materials, castShadows, trackGeo, makeMesh, {
        id: 'st_patricks_cathedral',
        naveH: 14.5,
        spireTotalH: 50.0,
      }),
    );
  }

  const christTheKing = buildingsById.get('way/681523988');
  if (christTheKing) {
    addHero(
      christTheKing.osmId,
      buildChristTheKingMonument(christTheKing, materials, castShadows, trackGeo, makeMesh),
    );
  }

  const stAndrews = buildingsById.get('way/782313857');
  if (stAndrews) {
    addHero(
      stAndrews.osmId,
      buildNeoGothicChurch(stAndrews, materials, castShadows, trackGeo, makeMesh, {
        id: 'saint_andrews_church',
        naveH: 12.4,
        spireTotalH: 41.0,
      }),
    );
  }

  const highCourt = buildingsById.get('way/58734564');
  if (highCourt) {
    addHero(
      highCourt.osmId,
      buildCivicSandstoneMonument(highCourt, materials, castShadows, trackGeo, makeMesh, {
        id: 'sindh_high_court',
        bodyH: 18.4,
        floors: highCourt.levels ?? 4,
        hasDome: true,
        domeH: 9.2,
      }),
    );
  }

  const sindhAssembly = buildingsById.get('way/105972903');
  if (sindhAssembly) {
    addHero(
      sindhAssembly.osmId,
      buildCivicSandstoneMonument(sindhAssembly, materials, castShadows, trackGeo, makeMesh, {
        id: 'sindh_assembly',
        bodyH: 15.6,
        floors: sindhAssembly.levels ?? 3,
        hasDome: true,
        domeH: 8.4,
      }),
    );
  }

  return {
    group: root,
    geometries,
    landmarkIds,
    handledBuildingOsmIds,
    handledLandUseOsmIds,
  };
}
