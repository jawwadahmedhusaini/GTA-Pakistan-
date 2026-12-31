import type {
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedLandUse,
  ProcessedRoad,
} from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';
import {
  distToSegmentXZ,
  extractPrecinctEdges,
  pointInPolygonXZ,
  polygonSignedAreaXZ,
  resolveCathedralWestAxisFrame,
  resolveCathedralWestPortalPoint,
} from './StPatricksCathedralBuilder';
import { ST_PATRICKS_PARISH_BUILDING_IDS } from './StPatricksParishBuildingsBuilder';
import { resolveStPatricksParishDoorSpec } from './stPatricksParishDoors';
import {
  localFrameBoxToWorldOBB,
  localFramePointToWorldXZ,
  type ColliderEntry,
} from '../../physics/collisionWorld';

export const ST_PATRICKS_COLLIDER_GROUP = 'st_patricks_complex';

/**
 * Shared dynamic doorway & gate collider IDs linked to interactive wrought-iron
 * gates (Stage 2) and cathedral teak portal doors (Stage 5). Registered initially
 * inactive (`open`) so every existing gateway and aisle remains immediately walkable.
 */
export const ST_PATRICKS_DYNAMIC_COLLIDER_IDS = {
  gateSwMain: 'col_stpat_gate_sw_main',
  gateNorth: 'col_stpat_gate_north',
  gateSe: 'col_stpat_gate_se',
  gateNwGarden: 'col_stpat_gate_nw_garden',
  portalWestMain: 'col_stpat_portal_west_main',
  portalWestNorth: 'col_stpat_portal_west_north',
  portalWestSouth: 'col_stpat_portal_west_south',
  portalSideNw: 'col_stpat_portal_side_nw',
  portalSideNe: 'col_stpat_portal_side_ne',
  portalSideSw: 'col_stpat_portal_side_sw',
  portalSideSe: 'col_stpat_portal_side_se',
  portalEastSacristy: 'col_stpat_portal_east_sacristy',
} as const;

export interface StPatricksGateSpec {
  id: string;
  tag: string;
  pierL: LocalPoint2D;
  pierR: LocalPoint2D;
  inwardX: number;
  inwardZ: number;
  center: LocalPoint2D;
  span: number;
  yawRadians: number;
}

export interface StPatricksCollidersResult {
  colliders: ColliderEntry[];
  gates: StPatricksGateSpec[];
  anchors: {
    swGateOutside: LocalPoint2D;
    swGateCenter: LocalPoint2D;
    monumentFront: LocalPoint2D;
    westPortalOutside: LocalPoint2D;
    naveCenter: LocalPoint2D;
    sanctuaryFront: LocalPoint2D;
    nwGardenGate: LocalPoint2D;
    grottoFront: LocalPoint2D;
    northGateOutside: LocalPoint2D;
    seGateOutside: LocalPoint2D;
  };
}

function distToBuildingFootprintXZ(pt: LocalPoint2D, ring: LocalPoint2D[]): number {
  let minD = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const d = distToSegmentXZ(pt, a, b);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Derives millimeter-aligned static and dynamic 2D/OBB collision volumes for the
 * full St. Patrick's Cathedral complex directly from the processed Saddar OSM dataset:
 * - Compound dwarf walls, iron fencing, SW / North / SE perimeter gates
 * - NW Garden fence, south gate, Lourdes Grotto & Calvary Cross
 * - Christ the King Monument central obelisk & quadrant corner piers (all 4 stairs clear)
 * - St. Patrick's Cathedral outer walls, twin West towers, transepts, apse, arcade piers,
 *   15 teak pew rows (central nave aisle clear), High Altar & West portal dynamic doors
 * - Surrounding 8 parish / convent / pavilion buildings
 */
export function buildStPatricksColliders(params: {
  compound?: ProcessedLandUse;
  cathedral?: ProcessedBuilding;
  monument?: ProcessedBuilding;
  parishBuildings?: ProcessedBuilding[];
  roads?: ProcessedRoad[];
}): StPatricksCollidersResult {
  const { compound, cathedral, monument, roads } = params;
  const parishBuildings = (params.parishBuildings ?? []).filter((b) =>
    ST_PATRICKS_PARISH_BUILDING_IDS.has(b.osmId),
  );
  const parishRings = parishBuildings
    .map((b) => ({ id: b.osmId, ring: cleanOpenRing(b.footprintLocal) }))
    .filter((entry) => entry.ring.length >= 3);

  const colliders: ColliderEntry[] = [];
  const gates: StPatricksGateSpec[] = [];

  const monumentCenter = monument?.centroidLocal ?? { x: 487.38, z: 67.23 };
  const cathedralCenter = cathedral?.centroidLocal ?? { x: 541.89, z: 43.35 };
  const catClean = cathedral && cathedral.footprintLocal.length >= 3 ? cleanOpenRing(cathedral.footprintLocal) : [];
  const westPortal = resolveCathedralWestPortalPoint(cathedral);
  const resolvedFrame = catClean.length >= 3 ? resolveCathedralWestAxisFrame(catClean, monumentCenter) : null;

  const fallbackDx = cathedralCenter.x - monumentCenter.x;
  const fallbackDz = cathedralCenter.z - monumentCenter.z;
  const fallbackLen = Math.max(1e-4, Math.hypot(fallbackDx, fallbackDz));
  const ux = resolvedFrame?.ux ?? fallbackDx / fallbackLen;
  const uz = resolvedFrame?.uz ?? fallbackDz / fallbackLen;
  const sx = -uz;
  const sz = ux;
  const catYaw = resolvedFrame?.yaw ?? Math.atan2(-uz, ux);
  const westMidX = resolvedFrame?.westMidX ?? westPortal.x;
  const westMidZ = resolvedFrame?.westMidZ ?? westPortal.z;

  const fromCat = (u: number, v: number): LocalPoint2D => ({
    x: westMidX + u * ux + v * sx,
    z: westMidZ + u * uz + v * sz,
  });

  const pushWorldWallSpan = (
    id: string,
    kind: ColliderEntry['kind'],
    ax: number,
    az: number,
    bx: number,
    bz: number,
    halfThick: number,
    active: boolean = true,
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.35) return;
    const dx = bx - ax;
    const dz = bz - az;
    colliders.push({
      shape: 'obb',
      id,
      group: ST_PATRICKS_COLLIDER_GROUP,
      kind,
      cx: (ax + bx) * 0.5,
      cz: (az + bz) * 0.5,
      halfW: len * 0.5,
      halfD: halfThick,
      yawRadians: Math.atan2(-dz, dx),
      active,
    });
  };

  const pushCatLocalBox = (
    id: string,
    kind: ColliderEntry['kind'],
    lx: number,
    lz: number,
    halfW: number,
    halfD: number,
    active: boolean = true,
  ) => {
    colliders.push(
      localFrameBoxToWorldOBB({
        id,
        group: ST_PATRICKS_COLLIDER_GROUP,
        kind,
        lx,
        lz,
        halfW,
        halfD,
        frameCenterX: westMidX,
        frameCenterZ: westMidZ,
        frameYawRadians: catYaw,
        active,
      }),
    );
  };

  const registerGateOpening = (
    id: string,
    tag: string,
    pierLX: number,
    pierLZ: number,
    pierRX: number,
    pierRZ: number,
    inwardX: number,
    inwardZ: number,
  ) => {
    const span = Math.hypot(pierRX - pierLX, pierRZ - pierLZ);
    const dx = pierRX - pierLX;
    const dz = pierRZ - pierLZ;
    const yawRadians = Math.atan2(-dz, dx);
    const cx = (pierLX + pierRX) * 0.5;
    const cz = (pierLZ + pierRZ) * 0.5;
    gates.push({
      id,
      tag,
      pierL: { x: pierLX, z: pierLZ },
      pierR: { x: pierRX, z: pierRZ },
      inwardX,
      inwardZ,
      center: { x: cx, z: cz },
      span,
      yawRadians,
    });
    // Piers are always solid; gate leaf span starts inactive (`open`) matching rendered open leaves
    colliders.push({
      shape: 'circle',
      id: `${id}_pier_L`,
      group: ST_PATRICKS_COLLIDER_GROUP,
      kind: 'pier',
      cx: pierLX,
      cz: pierLZ,
      radius: 0.48,
      active: true,
    });
    colliders.push({
      shape: 'circle',
      id: `${id}_pier_R`,
      group: ST_PATRICKS_COLLIDER_GROUP,
      kind: 'pier',
      cx: pierRX,
      cz: pierRZ,
      radius: 0.48,
      active: true,
    });
    colliders.push({
      shape: 'obb',
      id,
      group: ST_PATRICKS_COLLIDER_GROUP,
      kind: 'gate',
      cx,
      cz,
      halfW: Math.max(0.8, (span - 0.96) * 0.5),
      halfD: 0.22,
      yawRadians,
      active: false,
    });
  };

  // Authoritative Monument frame
  const ctkToCatX = westPortal.x - monumentCenter.x;
  const ctkToCatZ = westPortal.z - monumentCenter.z;
  const ctkToCatLen = Math.max(1e-4, Math.hypot(ctkToCatX, ctkToCatZ));
  const ctkFrontX = -ctkToCatX / ctkToCatLen;
  const ctkFrontZ = -ctkToCatZ / ctkToCatLen;
  const ctkYaw = Math.atan2(ctkFrontX, ctkFrontZ);
  const ctkToWorld = (lx: number, lz: number): LocalPoint2D => ({
    x: monumentCenter.x + lx * Math.cos(ctkYaw) + lz * Math.sin(ctkYaw),
    z: monumentCenter.z - lx * Math.sin(ctkYaw) + lz * Math.cos(ctkYaw),
  });
  const ctkFrontFoot = ctkToWorld(0, 13.73);

  let swGateCenter: LocalPoint2D = { x: 438.85, z: 85.03 };
  let swGateOutside: LocalPoint2D = { x: 435.0, z: 87.0 };
  let northGateOutside: LocalPoint2D = { x: 530.0, z: -45.0 };
  let seGateOutside: LocalPoint2D = { x: 579.0, z: 73.0 };
  let nwGardenGate: LocalPoint2D = fromCat(10.0, -23.4);
  let grottoFront: LocalPoint2D = fromCat(16.5, -31.0);

  // 1. Compound Perimeter Walls & 3 Wrought-Iron Gate Openings (exact mirror of buildStPatricksCompound)
  if (compound && compound.pointsLocal.length >= 3) {
    const clean = cleanOpenRing(compound.pointsLocal);
    if (clean.length >= 3) {
      const resolveNearestCompoundVertex = (target: LocalPoint2D): { idx: number; pt: LocalPoint2D } => {
        let bestIdx = 0;
        let bestD = Infinity;
        for (let i = 0; i < clean.length; i++) {
          const d = Math.hypot(clean[i].x - target.x, clean[i].z - target.z);
          if (d < bestD) {
            bestD = d;
            bestIdx = i;
          }
        }
        return { idx: bestIdx, pt: clean[bestIdx] };
      };

      const path681523990 = roads?.find((r) => r.osmId === 'way/681523990');
      const swGateTarget =
        path681523990 && path681523990.pointsLocal.length >= 2
          ? path681523990.pointsLocal.reduce((best, p) =>
              Math.hypot(p.x - 438.85, p.z - 85.03) < Math.hypot(best.x - 438.85, best.z - 85.03) ? p : best,
            )
          : { x: 438.85, z: 85.03 };
      const swCorner = resolveNearestCompoundVertex(swGateTarget);
      const swGatePt = swCorner.pt;
      const swVecX = ctkFrontFoot.x - swGatePt.x;
      const swVecZ = ctkFrontFoot.z - swGatePt.z;
      const swDist = Math.max(4, Math.hypot(swVecX, swVecZ));
      const swUx = swVecX / swDist;
      const swUz = swVecZ / swDist;
      swGateCenter = { x: swGatePt.x + swUx * 1.6, z: swGatePt.z + swUz * 1.6 };
      swGateOutside = { x: swGatePt.x - swUx * 3.8, z: swGatePt.z - swUz * 3.8 };

      const mubarakEdgeIdx = (() => {
        let bestI = 2;
        let bestScore = Infinity;
        for (let i = 0; i < clean.length; i++) {
          const a = clean[i];
          const b = clean[(i + 1) % clean.length];
          const mid = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
          if (Math.hypot(b.x - a.x, b.z - a.z) < 16) continue;
          const d = Math.hypot(mid.x - 530, mid.z + 41.5);
          if (d < bestScore) {
            bestScore = d;
            bestI = i;
          }
        }
        return bestI;
      })();
      const northEdgeA = clean[mubarakEdgeIdx];
      const northEdgeB = clean[(mubarakEdgeIdx + 1) % clean.length];
      const northGatePt: LocalPoint2D = {
        x: northEdgeA.x + (northEdgeB.x - northEdgeA.x) * 0.48,
        z: northEdgeA.z + (northEdgeB.z - northEdgeA.z) * 0.48,
      };
      const ngOutX = -(northEdgeB.z - northEdgeA.z) / Math.max(1e-4, Math.hypot(northEdgeB.x - northEdgeA.x, northEdgeB.z - northEdgeA.z));
      const ngOutZ = (northEdgeB.x - northEdgeA.x) / Math.max(1e-4, Math.hypot(northEdgeB.x - northEdgeA.x, northEdgeB.z - northEdgeA.z));
      const ngOutsideSign = polygonSignedAreaXZ(clean) >= 0 ? -1 : 1;
      northGateOutside = {
        x: northGatePt.x + ngOutX * ngOutsideSign * 4.0,
        z: northGatePt.z + ngOutZ * ngOutsideSign * 4.0,
      };

      const seEdgeIdx = (() => {
        let bestI = 11;
        let bestScore = Infinity;
        for (let i = 0; i < clean.length; i++) {
          const a = clean[i];
          const b = clean[(i + 1) % clean.length];
          const mid = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
          if (Math.hypot(b.x - a.x, b.z - a.z) < 12) continue;
          const d = Math.hypot(mid.x - 575.8, mid.z - 71.2);
          if (d < bestScore) {
            bestScore = d;
            bestI = i;
          }
        }
        return bestI;
      })();
      const seEdgeA = clean[seEdgeIdx];
      const seEdgeB = clean[(seEdgeIdx + 1) % clean.length];
      const seGatePt: LocalPoint2D = {
        x: (seEdgeA.x + seEdgeB.x) * 0.5,
        z: (seEdgeA.z + seEdgeB.z) * 0.5,
      };
      const seInnerTarget = fromCat(43.0, 21.5);
      const seInX = seInnerTarget.x - seGatePt.x;
      const seInZ = seInnerTarget.z - seGatePt.z;
      const seInLen = Math.max(2, Math.hypot(seInX, seInZ));
      seGateOutside = {
        x: seGatePt.x - (seInX / seInLen) * 3.8,
        z: seGatePt.z - (seInZ / seInLen) * 3.8,
      };

      const compoundEdges = extractPrecinctEdges(clean, 3.0);
      const isEdgeSharedWithBuilding = (edge: { ax: number; az: number; bx: number; bz: number; len: number }): boolean => {
        if (parishRings.length === 0) return false;
        const tx = (edge.bx - edge.ax) / edge.len;
        const tz = (edge.bz - edge.az) / edge.len;
        let closeSamples = 0;
        for (const f of [0.22, 0.5, 0.78]) {
          const samplePt = { x: edge.ax + tx * (edge.len * f), z: edge.az + tz * (edge.len * f) };
          if (parishRings.some((pr) => distToBuildingFootprintXZ(samplePt, pr.ring) < 1.05)) {
            closeSamples += 1;
          }
        }
        return closeSamples >= 2;
      };

      const swPrevEdgeIdx = (swCorner.idx - 1 + clean.length) % clean.length;
      const swNextEdgeIdx = swCorner.idx;
      const swTrimDist = 4.35;
      const swPiers: { L: LocalPoint2D | null; R: LocalPoint2D | null } = { L: null, R: null };

      compoundEdges.forEach((edge, i) => {
        if (isEdgeSharedWithBuilding(edge)) return;

        const touchesSwAtEnd =
          Math.hypot(edge.bx - swGatePt.x, edge.bz - swGatePt.z) < 0.8 ||
          (i === swPrevEdgeIdx && Math.hypot(edge.bx - swGatePt.x, edge.bz - swGatePt.z) < 2.0);
        const touchesSwAtStart =
          Math.hypot(edge.ax - swGatePt.x, edge.az - swGatePt.z) < 0.8 ||
          (i === swNextEdgeIdx && Math.hypot(edge.ax - swGatePt.x, edge.az - swGatePt.z) < 2.0);

        if (touchesSwAtEnd && edge.len > swTrimDist + 1.5) {
          const tx = (edge.bx - edge.ax) / edge.len;
          const tz = (edge.bz - edge.az) / edge.len;
          const endX = edge.bx - tx * swTrimDist;
          const endZ = edge.bz - tz * swTrimDist;
          pushWorldWallSpan(`col_stpat_cwall_${i}_swA`, 'wall', edge.ax - edge.outX * 0.2, edge.az - edge.outZ * 0.2, endX - edge.outX * 0.2, endZ - edge.outZ * 0.2, 0.22);
          swPiers.L = { x: endX - edge.outX * 0.2, z: endZ - edge.outZ * 0.2 };
          return;
        }
        if (touchesSwAtStart && edge.len > swTrimDist + 1.5) {
          const tx = (edge.bx - edge.ax) / edge.len;
          const tz = (edge.bz - edge.az) / edge.len;
          const startX = edge.ax + tx * swTrimDist;
          const startZ = edge.az + tz * swTrimDist;
          pushWorldWallSpan(`col_stpat_cwall_${i}_swB`, 'wall', startX - edge.outX * 0.2, startZ - edge.outZ * 0.2, edge.bx - edge.outX * 0.2, edge.bz - edge.outZ * 0.2, 0.22);
          swPiers.R = { x: startX - edge.outX * 0.2, z: startZ - edge.outZ * 0.2 };
          return;
        }

        const edgeA = { x: edge.ax, z: edge.az };
        const edgeB = { x: edge.bx, z: edge.bz };
        let matchedGate: { id: string; pt: LocalPoint2D; halfGap: number; tag: string } | null = null;
        if (distToSegmentXZ(northGatePt, edgeA, edgeB) < 0.8) {
          matchedGate = {
            id: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateNorth,
            pt: northGatePt,
            halfGap: 2.8,
            tag: 'north',
          };
        } else if (distToSegmentXZ(seGatePt, edgeA, edgeB) < 0.8) {
          matchedGate = {
            id: ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateSe,
            pt: seGatePt,
            halfGap: 2.3,
            tag: 'se',
          };
        }

        if (!matchedGate || edge.len < 9.0) {
          pushWorldWallSpan(`col_stpat_cwall_${i}`, 'wall', edge.ax - edge.outX * 0.2, edge.az - edge.outZ * 0.2, edge.bx - edge.outX * 0.2, edge.bz - edge.outZ * 0.2, 0.22);
          return;
        }

        const tx = (edge.bx - edge.ax) / edge.len;
        const tz = (edge.bz - edge.az) / edge.len;
        const proj = Math.max(
          matchedGate.halfGap + 1.5,
          Math.min(edge.len - (matchedGate.halfGap + 1.5), (matchedGate.pt.x - edge.ax) * tx + (matchedGate.pt.z - edge.az) * tz),
        );
        const gStart = proj - matchedGate.halfGap;
        const gEnd = proj + matchedGate.halfGap;
        pushWorldWallSpan(`col_stpat_cwall_${i}a`, 'wall', edge.ax - edge.outX * 0.2, edge.az - edge.outZ * 0.2, edge.ax + tx * gStart - edge.outX * 0.2, edge.az + tz * gStart - edge.outZ * 0.2, 0.22);
        pushWorldWallSpan(`col_stpat_cwall_${i}b`, 'wall', edge.ax + tx * gEnd - edge.outX * 0.2, edge.az + tz * gEnd - edge.outZ * 0.2, edge.bx - edge.outX * 0.2, edge.bz - edge.outZ * 0.2, 0.22);

        registerGateOpening(
          matchedGate.id,
          matchedGate.tag,
          edge.ax + tx * gStart - edge.outX * 0.2,
          edge.az + tz * gStart - edge.outZ * 0.2,
          edge.ax + tx * gEnd - edge.outX * 0.2,
          edge.az + tz * gEnd - edge.outZ * 0.2,
          -edge.outX,
          -edge.outZ,
        );
      });

      if (swPiers.L && swPiers.R) {
        registerGateOpening(
          ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateSwMain,
          'sw_main',
          swPiers.L.x,
          swPiers.L.z,
          swPiers.R.x,
          swPiers.R.z,
          swUx,
          swUz,
        );
        swGateCenter = {
          x: (swPiers.L.x + swPiers.R.x) * 0.5,
          z: (swPiers.L.z + swPiers.R.z) * 0.5,
        };
      }

      // 2. NW Garden Perimeter Railing, South Gate, Lourdes Grotto & Calvary Cross
      const gardenCenterU = 12.0;
      const gardenCenterV = -32.2;
      const gardenCenter = fromCat(gardenCenterU, gardenCenterV);
      if (pointInPolygonXZ(gardenCenter, clean)) {
        const lawnW = 27.0;
        const lawnD = 17.6;
        const gGateCenterX = -2.0;
        const gGateHalfW = 1.6;
        const gSouthZ = lawnD * 0.5 + 0.16;
        const gNorthZ = -lawnD * 0.5 - 0.16;
        const gWestX = -lawnW * 0.5 - 0.16;
        const gEastX = lawnW * 0.5 + 0.16;

        const gWorld = (lx: number, lz: number) =>
          localFramePointToWorldXZ(lx, lz, gardenCenter.x, gardenCenter.z, catYaw);

        const nwN0 = gWorld(gWestX, gNorthZ);
        const nwN1 = gWorld(gEastX, gNorthZ);
        const nwW1 = gWorld(gWestX, gSouthZ);
        const nwE1 = gWorld(gEastX, gSouthZ);
        const nwGL = gWorld(gGateCenterX - gGateHalfW, gSouthZ);
        const nwGR = gWorld(gGateCenterX + gGateHalfW, gSouthZ);

        pushWorldWallSpan('col_stpat_nw_fence_N', 'wall', nwN0.x, nwN0.z, nwN1.x, nwN1.z, 0.16);
        pushWorldWallSpan('col_stpat_nw_fence_W', 'wall', nwN0.x, nwN0.z, nwW1.x, nwW1.z, 0.16);
        pushWorldWallSpan('col_stpat_nw_fence_E', 'wall', nwN1.x, nwN1.z, nwE1.x, nwE1.z, 0.16);
        pushWorldWallSpan('col_stpat_nw_fence_SL', 'wall', nwW1.x, nwW1.z, nwGL.x, nwGL.z, 0.16);
        pushWorldWallSpan('col_stpat_nw_fence_SR', 'wall', nwGR.x, nwGR.z, nwE1.x, nwE1.z, 0.16);

        // NW Garden south gate (starts open/inactive)
        const nwInWorld = gWorld(gGateCenterX, gSouthZ - 1.0);
        const nwMidWorld = gWorld(gGateCenterX, gSouthZ);
        const inDx = nwInWorld.x - nwMidWorld.x;
        const inDz = nwInWorld.z - nwMidWorld.z;
        const inLen = Math.max(1e-4, Math.hypot(inDx, inDz));
        registerGateOpening(
          ST_PATRICKS_DYNAMIC_COLLIDER_IDS.gateNwGarden,
          'nw_garden',
          nwGL.x,
          nwGL.z,
          nwGR.x,
          nwGR.z,
          inDx / inLen,
          inDz / inLen,
        );
        nwGardenGate = nwMidWorld;

        // Lourdes Grotto solid stone shrine plinth (5.8m x 3.8m)
        const grottoW = gWorld(4.5, -2.5);
        colliders.push({
          shape: 'obb',
          id: 'col_stpat_lourdes_grotto',
          group: ST_PATRICKS_COLLIDER_GROUP,
          kind: 'prop',
          cx: grottoW.x,
          cz: grottoW.z,
          halfW: 2.9,
          halfD: 1.9,
          yawRadians: catYaw,
          active: true,
        });
        grottoFront = gWorld(4.5, 0.6);

        // Calvary Cross square stone pad (3.4m x 3.4m)
        const calvaryW = gWorld(-7.5, 0.5);
        colliders.push({
          shape: 'obb',
          id: 'col_stpat_calvary_cross',
          group: ST_PATRICKS_COLLIDER_GROUP,
          kind: 'prop',
          cx: calvaryW.x,
          cz: calvaryW.z,
          halfW: 1.7,
          halfD: 1.7,
          yawRadians: catYaw,
          active: true,
        });
      }
    }
  }

  // 3. Christ the King Monument (central obelisk core + 4 diagonal corner piers; all 4 cardinal staircases stay walkable!)
  colliders.push({
    shape: 'circle',
    id: 'col_stpat_ctk_obelisk_core',
    group: ST_PATRICKS_COLLIDER_GROUP,
    kind: 'pier',
    cx: monumentCenter.x,
    cz: monumentCenter.z,
    radius: 3.15,
    active: true,
  });
  for (let i = 0; i < 4; i++) {
    const qAng = Math.PI * 0.25 + i * (Math.PI * 0.5);
    const pierPt = ctkToWorld(Math.sin(qAng) * 10.6, Math.cos(qAng) * 10.6);
    colliders.push({
      shape: 'circle',
      id: `col_stpat_ctk_corner_pier_${i}`,
      group: ST_PATRICKS_COLLIDER_GROUP,
      kind: 'column',
      cx: pierPt.x,
      cz: pierPt.z,
      radius: 1.15,
      active: true,
    });
  }

  // 4. St. Patrick's Cathedral Exterior Shell, Towers, Nave Arcade Piers, Pews, High Altar & West Portals
  const towerW = 2.72;
  const halfNaveZ = 3.45;
  const halfAisleZ = 7.63;
  const crossingStartX = 31.1;
  const crossingEndX = 41.9;
  const aisleStartX = towerW;
  const aisleLen = crossingStartX - aisleStartX;
  const aisleBayCount = 5;
  const aisleBayW = aisleLen / aisleBayCount;

  // Twin West Tower solid masonry bases (leaving central & side portals open!)
  for (const side of [-1, 1]) {
    pushCatLocalBox(`col_stpat_tower_${side < 0 ? 'N' : 'S'}`, 'pier', towerW * 0.5, side * (halfNaveZ + towerW * 0.5), towerW * 0.5, towerW * 0.5);
  }
  // West wing returns outside towers
  for (const side of [-1, 1]) {
    pushCatLocalBox(`col_stpat_west_wing_${side < 0 ? 'N' : 'S'}`, 'wall', 0.36, side * (halfNaveZ + towerW + (halfAisleZ - (halfNaveZ + towerW)) * 0.5), 0.36, (halfAisleZ - (halfNaveZ + towerW)) * 0.5);
  }
  // West Portal dynamic doors (initially open/inactive so players walk right inside the nave!)
  pushCatLocalBox(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestMain, 'door', 0.35, 0, 0.28, 1.32, false);
  pushCatLocalBox(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestNorth, 'door', 0.35, -2.35, 0.24, 0.68, false);
  pushCatLocalBox(ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalWestSouth, 'door', 0.35, 2.35, 0.24, 0.68, false);

  // Outer North & South side aisle walls (x = towerW .. crossingStartX),
  // split cleanly around the 4 interactive side-aisle doorways (`ax = 6.418` and `27.402`)
  const sideDoorXWest = aisleStartX + 0.5 * aisleBayW + 0.86; // 6.418
  const sideDoorXEast = aisleStartX + (aisleBayCount - 0.5) * aisleBayW - 0.86; // 27.402
  const sideDoorHalfGap = 0.66;
  const sideDoorHalfLeaf = 0.64;
  for (const side of [-1, 1]) {
    const label = side < 0 ? 'N' : 'S';
    const wallZ = side * (halfAisleZ - 0.34);
    const spans: Array<[string, number, number]> = [
      [`col_stpat_aisle_wall_${label}_0`, aisleStartX, sideDoorXWest - sideDoorHalfGap],
      [`col_stpat_aisle_wall_${label}_1`, sideDoorXWest + sideDoorHalfGap, sideDoorXEast - sideDoorHalfGap],
      [`col_stpat_aisle_wall_${label}_2`, sideDoorXEast + sideDoorHalfGap, crossingStartX],
    ];
    for (const [spanId, x0, x1] of spans) {
      pushCatLocalBox(spanId, 'wall', (x0 + x1) * 0.5, wallZ, (x1 - x0) * 0.5, 0.34);
    }
    pushCatLocalBox(
      side < 0 ? ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalSideNw : ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalSideSw,
      'door',
      sideDoorXWest,
      wallZ,
      sideDoorHalfLeaf,
      0.22,
      false,
    );
    pushCatLocalBox(
      side < 0 ? ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalSideNe : ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalSideSe,
      'door',
      sideDoorXEast,
      wallZ,
      sideDoorHalfLeaf,
      0.22,
      false,
    );
  }

  // Side-guard rails along lower half of the N/S Side-Aisle Grand Staircases (`x = 7.8 .. 12.45`, `z = ±4.06` & `±5.50`)
  // Keeps players framed cleanly inside the 1.32m wide stair flight without walking sideways into low headroom
  for (const side of [-1, 1]) {
    const label = side < 0 ? 'N' : 'S';
    pushCatLocalBox(`col_stpat_stair_rail_inner_${label}`, 'bench', 10.125, side * 4.06, 2.325, 0.08);
    pushCatLocalBox(`col_stpat_stair_rail_outer_${label}`, 'bench', 10.125, side * 5.5, 2.325, 0.08);
  }

  // Transept end walls (North & South projections) & east crossing return wings
  const transeptEndZ = 10.6;
  for (const side of [-1, 1]) {
    const label = side < 0 ? 'N' : 'S';
    pushCatLocalBox(`col_stpat_transept_end_${label}`, 'wall', (crossingStartX + crossingEndX) * 0.5, side * transeptEndZ, (crossingEndX - crossingStartX) * 0.5, 0.38);
    pushCatLocalBox(`col_stpat_transept_west_${label}`, 'wall', crossingStartX, side * ((halfAisleZ + transeptEndZ) * 0.5), 0.35, (transeptEndZ - halfAisleZ) * 0.5);
    pushCatLocalBox(`col_stpat_transept_east_${label}`, 'wall', crossingEndX, side * ((halfAisleZ + transeptEndZ) * 0.5), 0.35, (transeptEndZ - halfAisleZ) * 0.5);
    pushCatLocalBox(`col_stpat_crossing_east_wing_${label}`, 'wall', crossingEndX - 0.32, side * ((3.95 + halfAisleZ) * 0.5), 0.35, (halfAisleZ - 3.95) * 0.5);
  }

  // Inner Sanctuary enclosing walls (East behind Reredos & North solid; South wall split for 1.62m arched passage at `x = 43.15`!)
  pushCatLocalBox('col_stpat_sanct_wall_E', 'wall', 45.55, 0, 0.32, 3.95);
  pushCatLocalBox('col_stpat_sanct_wall_N', 'wall', 43.45, -3.95, 2.1, 0.28);
  pushCatLocalBox('col_stpat_sanct_wall_SW', 'wall', 41.84, 3.95, 0.5, 0.28);
  pushCatLocalBox('col_stpat_sanct_wall_SE', 'wall', 44.76, 3.95, 0.8, 0.28);

  // Outer Sacristy / Ambulatory perimeter walls (matching `ambPoly` in StPatricksCathedralBuilder)
  const ambP0 = { x: crossingEndX - 0.55, z: -6.75 };
  const ambP1 = { x: 48.35, z: -6.58 };
  const ambP2 = { x: 49.08, z: 7.12 };
  const ambP3 = { x: crossingEndX - 0.55, z: 7.35 };
  const catPtToWorld = (lx: number, lz: number): LocalPoint2D => fromCat(lx, lz);
  const ambN0 = catPtToWorld(ambP0.x, ambP0.z + 0.24);
  const ambN1 = catPtToWorld(ambP1.x - 0.24, ambP1.z + 0.24);
  const ambS0 = catPtToWorld(ambP3.x, ambP3.z - 0.24);
  const ambS1 = catPtToWorld(ambP2.x - 0.24, ambP2.z - 0.24);
  pushWorldWallSpan('col_stpat_sacristy_wall_N', 'wall', ambN0.x, ambN0.z, ambN1.x, ambN1.z, 0.24);
  pushWorldWallSpan('col_stpat_sacristy_wall_S', 'wall', ambS0.x, ambS0.z, ambS1.x, ambS1.z, 0.24);

  // East Sacristy wall (`P1 -> P2`) split cleanly around East Back Door (`cx = +4.65`, opening `halfGap = 0.66m`)
  const eastDx = ambP2.x - ambP1.x;
  const eastDz = ambP2.z - ambP1.z;
  const eastLen = Math.hypot(eastDx, eastDz);
  const eastTx = eastDx / eastLen;
  const eastTz = eastDz / eastLen;
  const eastNx = eastDz / eastLen;
  const eastNz = -eastDx / eastLen;
  const eastMidLx = (ambP1.x + ambP2.x) * 0.5 - eastNx * 0.24;
  const eastMidLz = (ambP1.z + ambP2.z) * 0.5 - eastNz * 0.24;
  const backDoorProj = 4.65;
  const backDoorHalfGap = 0.66;
  const eastStartLx = ambP1.x - eastNx * 0.24;
  const eastStartLz = ambP1.z - eastNz * 0.24;
  const eastEndLx = ambP2.x - eastNx * 0.24;
  const eastEndLz = ambP2.z - eastNz * 0.24;
  const backDoorCenterLx = eastMidLx + eastTx * backDoorProj;
  const backDoorCenterLz = eastMidLz + eastTz * backDoorProj;
  const backDoorA = catPtToWorld(backDoorCenterLx - eastTx * backDoorHalfGap, backDoorCenterLz - eastTz * backDoorHalfGap);
  const backDoorB = catPtToWorld(backDoorCenterLx + eastTx * backDoorHalfGap, backDoorCenterLz + eastTz * backDoorHalfGap);
  const eastWallStartW = catPtToWorld(eastStartLx, eastStartLz);
  const eastWallEndW = catPtToWorld(eastEndLx, eastEndLz);
  pushWorldWallSpan('col_stpat_sacristy_wall_EN', 'wall', eastWallStartW.x, eastWallStartW.z, backDoorA.x, backDoorA.z, 0.24);
  pushWorldWallSpan('col_stpat_sacristy_wall_ES', 'wall', backDoorB.x, backDoorB.z, eastWallEndW.x, eastWallEndW.z, 0.24);
  pushWorldWallSpan(
    ST_PATRICKS_DYNAMIC_COLLIDER_IDS.portalEastSacristy,
    'door',
    backDoorA.x,
    backDoorA.z,
    backDoorB.x,
    backDoorB.z,
    0.22,
    false,
  );

  // 5-bay Nave Arcade piers along z = ±3.45 (leaving openings between bays to walk into side aisles)
  for (const side of [-1, 1]) {
    for (let i = 0; i <= aisleBayCount; i++) {
      const px = aisleStartX + i * aisleBayW;
      pushCatLocalBox(`col_stpat_nave_pier_${side < 0 ? 'N' : 'S'}_${i}`, 'pier', px, side * halfNaveZ, 0.38, 0.38);
    }
  }

  // 15 pairs of Dark Teak Nave Pews (leaving central aisle z ∈ [-1.06 .. +1.06] unobstructed!)
  for (let row = 0; row < 15; row++) {
    const px = 6.2 + row * 1.2;
    for (const side of [-1, 1]) {
      pushCatLocalBox(`col_stpat_pew_${side < 0 ? 'N' : 'S'}_${row}`, 'bench', px, side * 2.0, 0.25, 0.94);
    }
  }

  // High Altar table in Sanctuary (`x = 43.35`, `z = 0`)
  pushCatLocalBox('col_stpat_high_altar', 'prop', 43.35, 0, 0.58, 1.64);

  // 5. Surrounding 8 Parish, Convent & Pavilion Building Footprints (edge wall OBBs split around real doorways!)
  const parishCourtyardTarget: LocalPoint2D = monument?.centroidLocal ?? cathedral?.centroidLocal ?? { x: 487.38, z: 67.23 };
  for (const b of parishBuildings) {
    const ring = cleanOpenRing(b.footprintLocal);
    if (ring.length < 3) continue;
    const safeId = b.osmId.replace(/[^a-zA-Z0-9_]/g, '_');
    const doorSpec = resolveStPatricksParishDoorSpec(b, parishCourtyardTarget, parishBuildings);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const c = ring[(i + 1) % ring.length];
      if (doorSpec && i === doorSpec.edgeIndex) {
        pushWorldWallSpan(
          `col_stpat_parish_${safeId}_${i}_l`,
          'wall',
          a.x,
          a.z,
          doorSpec.pierLX,
          doorSpec.pierLZ,
          0.26,
        );
        pushWorldWallSpan(
          `col_stpat_parish_${safeId}_${i}_r`,
          'wall',
          doorSpec.pierRX,
          doorSpec.pierRZ,
          c.x,
          c.z,
          0.26,
        );
        // Dynamic entrance door collider (starts open = false so players see & walk straight inside!)
        pushWorldWallSpan(
          doorSpec.colliderId,
          'gate',
          doorSpec.pierLX,
          doorSpec.pierLZ,
          doorSpec.pierRX,
          doorSpec.pierRZ,
          0.2,
          false,
        );
      } else {
        pushWorldWallSpan(`col_stpat_parish_${safeId}_${i}`, 'wall', a.x, a.z, c.x, c.z, 0.28);
      }
    }
  }

  return {
    colliders,
    gates,
    anchors: {
      swGateOutside,
      swGateCenter,
      monumentFront: ctkToWorld(0, 17.5),
      westPortalOutside: fromCat(-3.2, 0),
      naveCenter: fromCat(15.0, 0),
      sanctuaryFront: fromCat(39.8, 0),
      nwGardenGate,
      grottoFront,
      northGateOutside,
      seGateOutside,
    },
  };
}

export interface ChristTheKingFrame {
  centerX: number;
  centerZ: number;
  yaw: number;
  cosYaw: number;
  sinYaw: number;
}

/**
 * Computes the exact oriented coordinate frame of the Christ the King Monument
 * matching `buildChristTheKingMonument` (+Z_local faces away from Cathedral West Portal).
 */
export function resolveChristTheKingFrame(
  monument?: ProcessedBuilding,
  cathedral?: ProcessedBuilding,
): ChristTheKingFrame {
  const monumentCenter = monument?.centroidLocal ?? { x: 487.38, z: 67.23 };
  const westPortal = resolveCathedralWestPortalPoint(cathedral);
  const toCatX = westPortal.x - monumentCenter.x;
  const toCatZ = westPortal.z - monumentCenter.z;
  const toCatLen = Math.max(1e-4, Math.hypot(toCatX, toCatZ));
  const frontX = -toCatX / toCatLen;
  const frontZ = -toCatZ / toCatLen;
  const yaw = Math.atan2(frontX, frontZ);
  return {
    centerX: monumentCenter.x,
    centerZ: monumentCenter.z,
    yaw,
    cosYaw: Math.cos(yaw),
    sinYaw: Math.sin(yaw),
  };
}

/**
 * Pure elevation sampler for the 4 cardinal marble stairways, middle terrace drum (1.90 m),
 * and upper sanctuary chord podium (3.88 m) of the 1931 Christ the King Monument.
 * Returns 0 outside the monument terraces and stair flights.
 */
export function sampleChristTheKingElevation(
  worldX: number,
  worldZ: number,
  frame: ChristTheKingFrame,
): number {
  const dx = worldX - frame.centerX;
  const dz = worldZ - frame.centerZ;
  // Inverse rotation of (lx * cos + lz * sin, -lx * sin + lz * cos)
  const lx = dx * frame.cosYaw - dz * frame.sinYaw;
  const lz = dx * frame.sinYaw + dz * frame.cosYaw;

  // Quick bounding reject around the outer stair aprons (max radius ~15.2 m)
  if (Math.abs(lx) > 15.2 || Math.abs(lz) > 15.2) return 0;

  let y = 0;

  // Upper Sanctuary Chord Terrace (y = 3.88m, center z = -1.2, R = 7.75, front chord z <= 2.75)
  if (lz <= 2.78 && Math.hypot(lx, lz + 1.2) <= 7.82) {
    return 3.88;
  }

  // Upper Grand Frontal Staircase (z: 2.75 .. 8.74, |x| <= 3.78, y: 3.88 -> 1.90m)
  if (lz >= 2.75 && lz <= 8.78 && Math.abs(lx) <= 3.92) {
    const t = Math.max(0, Math.min(1, (lz - 2.75) / (8.74 - 2.75)));
    y = Math.max(y, 3.88 - t * (3.88 - 1.9));
  }

  // Middle Terrace Landing Bridge (z: 8.60 .. 9.56, |x| <= 4.08, y = 1.90m)
  if (lz >= 8.6 && lz <= 9.56 && Math.abs(lx) <= 4.08) {
    y = Math.max(y, 1.9);
  }

  // Middle Terrace Circular Drum (R <= 10.45m, y = 1.90m)
  if (Math.hypot(lx, lz) <= 10.45) {
    y = Math.max(y, 1.9);
  }

  // Lower Flared Frontal Flight (z: 9.52 .. 13.45, flared half-width, y: 1.90 -> 0.12m)
  if (lz >= 9.52 && lz <= 13.65) {
    const t = Math.max(0, Math.min(1, (lz - 9.52) / (13.45 - 9.52)));
    const halfW = 4.02 + 1.13 * Math.pow(t, 1.45);
    if (Math.abs(lx) <= halfW) {
      y = Math.max(y, 1.9 - t * (1.9 - 0.12));
    }
  }

  // Rear (-Z) Cardinal Stairway (z: -14.35 .. -9.45, |x| <= 3.82, y: 0.12 -> 1.90m)
  if (lz <= -9.45 && lz >= -14.55 && Math.abs(lx) <= 3.92) {
    const t = Math.max(0, Math.min(1, (-lz - 9.45) / (14.35 - 9.45)));
    y = Math.max(y, 1.9 - t * (1.9 - 0.12));
  }

  // Left (-X) Cardinal Stairway (rotY = -PI/2, offsetAlongX = -1.35 => centered at z = -1.35)
  if (lx <= -9.45 && lx >= -14.55 && Math.abs(lz + 1.35) <= 3.92) {
    const t = Math.max(0, Math.min(1, (-lx - 9.45) / (14.35 - 9.45)));
    y = Math.max(y, 1.9 - t * (1.9 - 0.12));
  }

  // Right (+X) Cardinal Stairway (rotY = +PI/2, offsetAlongX = +0.60 => centered at z = -0.60)
  if (lx >= 9.45 && lx <= 14.55 && Math.abs(lz + 0.6) <= 3.92) {
    const t = Math.max(0, Math.min(1, (lx - 9.45) / (14.35 - 9.45)));
    y = Math.max(y, 1.9 - t * (1.9 - 0.12));
  }

  return y;
}

export interface StPatricksCathedralFrame {
  westMidX: number;
  westMidZ: number;
  ux: number;
  uz: number;
  sx: number;
  sz: number;
}

/**
 * Computes the exact oriented coordinate frame of St. Patrick's Cathedral
 * (`lx` along Nave from West Portals toward East Apse, `lz` North-to-South).
 */
export function resolveStPatricksCathedralFrame(
  cathedral?: ProcessedBuilding,
  monument?: ProcessedBuilding,
): StPatricksCathedralFrame | null {
  if (!cathedral || cathedral.footprintLocal.length < 3) return null;
  const monumentCenter = monument?.centroidLocal ?? { x: 487.38, z: 67.23 };
  const clean = cleanOpenRing(cathedral.footprintLocal);
  if (clean.length < 3) return null;
  const resolved = resolveCathedralWestAxisFrame(clean, monumentCenter);
  if (!resolved) return null;
  return {
    westMidX: resolved.westMidX,
    westMidZ: resolved.westMidZ,
    ux: resolved.ux,
    uz: resolved.uz,
    sx: -resolved.uz,
    sz: resolved.ux,
  };
}

/**
 * Pure elevation sampler for St. Patrick's Cathedral (`way/681523986`):
 * - Exterior West, Side-Aisle & East Back stone entry steps (`0 -> 0.38 m`)
 * - Cathedral marble Nave/Aisle/Transept/Sacristy floor (`0.38 m`)
 * - Sanctuary steps & raised Sanctuary platform (`0.38 -> 0.86 m`)
 * - Walkable North & South Side-Aisle Grand Staircases (`0.38 -> 4.30 -> 5.26 m`)
 *   and raised West Organ Loft Balcony (`5.26 m`, with `currentY` hysteresis so ground walkers stay on 0.38m)
 */
export function sampleStPatricksCathedralElevation(
  worldX: number,
  worldZ: number,
  currentY: number,
  frame: StPatricksCathedralFrame,
): number {
  const dx = worldX - frame.westMidX;
  const dz = worldZ - frame.westMidZ;
  const lx = dx * frame.ux + dz * frame.uz;
  const lz = dx * frame.sx + dz * frame.sz;

  if (lx < -3.0 || lx > 51.0 || Math.abs(lz) > 14.5) return 0;

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  let y = 0;

  // 1. Exterior West steps (`x = -2.38 .. -1.02`, `|z| <= 3.40`) & West threshold landing
  if (lx >= -2.42 && lx < -1.02 && Math.abs(lz) <= 3.42) {
    y = Math.max(y, clamp01((lx - -2.38) / (-1.02 - -2.38)) * 0.38);
  }
  if (lx >= -1.02 && lx < 0.9 && Math.abs(lz) <= 3.45) {
    y = Math.max(y, 0.38);
  }

  // 2. Exterior Side-Aisle steps (`x = 6.418` and `27.402`, `|z| ∈ [7.15 .. 8.35]`)
  const absZ = Math.abs(lz);
  for (const doorX of [6.418, 27.402]) {
    if (Math.abs(lx - doorX) <= 0.72 && absZ >= 7.15 && absZ <= 8.35) {
      y = Math.max(y, clamp01((8.32 - absZ) / (8.32 - 7.35)) * 0.38);
    }
  }

  // 3. Exterior East Back Sacristy steps (`ox = 48.962, oz = 4.913`, outward along `(0.9986, -0.0532)`)
  {
    const ex = lx - 48.962;
    const ez = lz - 4.913;
    const outDist = ex * 0.99858 + ez * -0.05321;
    const alongDist = -ex * -0.05321 + ez * 0.99858;
    if (Math.abs(alongDist) <= 0.85 && outDist >= -0.35 && outDist <= 1.28) {
      y = Math.max(y, clamp01((1.22 - outDist) / (1.22 - 0.12)) * 0.38);
    }
  }

  // 4. Main Interior Ground Floor (`floorTopY = 0.38 m`)
  const inNaveOrAisle = lx >= 0.45 && lx <= 42.0 && absZ <= 7.58;
  const inTransepts = lx >= 31.0 && lx <= 42.0 && lz >= -12.1 && lz <= 13.2;
  const inEastChoirAndSacristy = lx >= 41.3 && lx <= 49.05 && lz >= -6.7 && lz <= 7.3;
  if (inNaveOrAisle || inTransepts || inEastChoirAndSacristy) {
    y = Math.max(y, 0.38);
  }

  // 5. Sanctuary Platform (`sanctY = 0.86`) & West + South Sacristy Steps (`0.38 -> 0.86`)
  if (lx >= 40.4 && lx <= 45.6 && absZ <= 3.92) {
    y = Math.max(y, 0.86);
  } else if (lx >= 39.15 && lx < 40.4 && absZ <= 3.85) {
    y = Math.max(y, 0.38 + clamp01((lx - 39.15) / (40.4 - 39.15)) * (0.86 - 0.38));
  }
  if (lx >= 42.28 && lx <= 44.02 && lz >= 3.88 && lz <= 4.82) {
    y = Math.max(y, 0.38 + clamp01((4.82 - lz) / (4.82 - 3.92)) * (0.86 - 0.38));
  }

  // 6. North & South Side-Aisle Open Grand Staircases (`lx: 12.60 -> 5.60`, `|lz| ∈ [4.13 .. 5.43]`)
  //    + Upper Landing (`lx: 3.88 .. 5.62`) + Gallery L-Turn Steps (`|lz|: 4.13 -> 3.28`)
  //    + Organ Loft Bridge & Balcony (`5.26 m`), gated smoothly by `currentY` so ground walkers pass underneath!
  const reachCeiling = currentY + 1.25;
  if (lx >= 5.55 && lx <= 12.75 && absZ >= 4.1 && absZ <= 5.46) {
    const t = clamp01((12.6 - lx) / (12.6 - 5.6));
    const stairY = 0.38 + t * (4.3 - 0.38);
    if (stairY <= reachCeiling) {
      y = Math.max(y, stairY);
    }
  }
  if (lx >= 3.85 && lx <= 5.62 && absZ >= 4.12 && absZ <= 5.48) {
    if (4.3 <= reachCeiling) {
      y = Math.max(y, 4.3);
    }
  }
  if (lx >= 3.85 && lx <= 5.55 && absZ >= 3.26 && absZ <= 4.14) {
    const t = clamp01((4.13 - absZ) / (4.13 - 3.28));
    const turnY = 4.3 + t * (5.26 - 4.3);
    if (turnY <= reachCeiling) {
      y = Math.max(y, turnY);
    }
  }
  if (lx >= 3.85 && lx <= 5.55 && absZ >= 2.25 && absZ <= 3.35) {
    if (5.26 <= reachCeiling) {
      y = Math.max(y, 5.26);
    }
  }
  if (lx >= 0.88 && lx <= 3.94 && absZ <= 3.45) {
    if (currentY >= 3.85) {
      y = Math.max(y, 5.26);
    }
  }

  return y;
}

