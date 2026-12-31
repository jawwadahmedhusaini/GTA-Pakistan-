import type {
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedLandUse,
} from '../../map/geospatialTypes';
import { cleanOpenRing } from './polygonGeometry';
import {
  localFrameBoxToWorldOBB,
  type ColliderEntry,
} from '../../physics/collisionWorld';

export const ST_ANDREWS_COLLIDER_GROUP = 'st_andrews_complex';

/**
 * Shared dynamic doorway & gate collider IDs linked to St. Andrew's compound gates
 * and the main octagonal porch double teak entrance doors. Registered initially open
 * (`active: false`) so every approach walkway and aisle remains immediately walkable.
 */
export const ST_ANDREWS_DYNAMIC_COLLIDER_IDS = {
  gateSouth: 'col_standrews_gate_south',
  gateEast: 'col_standrews_gate_east',
  gateWest: 'col_standrews_gate_west',
  portalMain: 'col_standrews_portal_main',
  towerDoor: 'col_standrews_tower_door',
} as const;

/**
 * Shared exact geometry & physics constants for St. Andrew's East Bell Tower spiral staircase
 * and upper Belfry Chamber deck (`y = 20.05 m`), ensuring visual treads and player physics match 1:1.
 */
export const ST_ANDREWS_TOWER_STAIR_SPEC = {
  centerU: 4.4125,
  centerV: -2.675,
  baseWidthU: 4.775,
  baseDepthZ: 5.35,
  wallT: 0.72,
  doorOffsetV: -0.15, // local cx=0.15 on lower_east wall rotated +pi/2 maps to Z=-0.15
  doorWidth: 1.48,
  baseFloorY: 1.08,
  belfryDeckY: 20.05,
  turns: 8,
  stepsPerTurn: 16,
  innerRadius: 0.16,
  outerRadius: 1.24,
  startAngleRad: 0.0, // East (+U), directly facing the arched East tower doorway
  stepStartUOffset: 2.3875, // outer face of East tower wall (centerU + 2.3875 = uEastOuter = 6.80)
  outerStepRun: 1.85, // 5 sandstone steps extending East from uEastOuter (6.80 -> 8.65)
  belfryWalkHalfSpan: 1.26, // safe clear floor half-width inside 3.0m x 3.0m stone belfry chamber
} as const;

export interface StAndrewsGateSpec {
  id: string;
  tag: 'south' | 'east' | 'west';
  label: string;
  colliderId: string;
  edgeIndex: number;
  pierL: LocalPoint2D;
  pierR: LocalPoint2D;
  inwardX: number;
  inwardZ: number;
  center: LocalPoint2D;
  span: number;
  yawRadians: number;
}

export interface StAndrewsKirkFrame {
  originX: number;
  originZ: number;
  yawRadians: number;
  cosYaw: number;
  sinYaw: number;
  spanZ: number;
  uWestOuter: number;
  uEastOuter: number;
  uCenter: number;
  uNaveWest: number;
  uNaveEast: number;
  naveT: number;
  aisleT: number;
  towerBayDepth: number;
  entranceCenterU: number;
  entranceWidth: number;
  porchCenterU: number;
  porchCenterV: number;
  porchRadius: number;
  interiorFloorY: number;
  sanctStartZ: number;
  sanctStep1Depth: number;
  sanctStep1TopY: number;
  sanctTopY: number;
  porchFloorY: number;
}

export interface StAndrewsCollidersResult {
  colliders: ColliderEntry[];
  gates: StAndrewsGateSpec[];
  frame: StAndrewsKirkFrame;
  anchors: {
    southGateOutside: LocalPoint2D;
    southGateCenter: LocalPoint2D;
    eastGateOutside: LocalPoint2D;
    eastGateCenter: LocalPoint2D;
    westGateOutside: LocalPoint2D;
    westGateCenter: LocalPoint2D;
    porchCenter: LocalPoint2D;
    porchFrontOutside: LocalPoint2D;
    portalThreshold: LocalPoint2D;
    naveCenter: LocalPoint2D;
    sanctuaryFront: LocalPoint2D;
    towerDoorFront: LocalPoint2D;
  };
}

interface PrecinctEdge {
  index: number;
  a: LocalPoint2D;
  b: LocalPoint2D;
  len: number;
  midX: number;
  midZ: number;
  dirX: number;
  dirZ: number;
  outX: number;
  outZ: number;
  yaw: number;
}

function signedAreaXZ(ring: LocalPoint2D[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a * 0.5;
}

export function extractStAndrewsPrecinctEdges(ring: LocalPoint2D[], minLen: number = 4.0): PrecinctEdge[] {
  const clean = cleanOpenRing(ring);
  if (clean.length < 3) return [];
  const sign = signedAreaXZ(clean) >= 0 ? 1 : -1;
  const edges: PrecinctEdge[] = [];
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < minLen || !Number.isFinite(len)) continue;
    const dirX = dx / len;
    const dirZ = dz / len;
    const outX = dirZ * sign;
    const outZ = -dirX * sign;
    edges.push({
      index: i,
      a,
      b,
      len,
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
      dirX,
      dirZ,
      outX,
      outZ,
      yaw: Math.atan2(outX, outZ),
    });
  }
  return edges;
}

/**
 * Resolves the exact local frame (`origin`, `yaw`, `spanZ`, floor heights) matching
 * `buildStAndrewsKirk` without importing Three.js geometries.
 */
export function resolveStAndrewsKirkFrame(kirk?: ProcessedBuilding): StAndrewsKirkFrame | null {
  if (!kirk) return null;
  const clean = cleanOpenRing(kirk.footprintLocal);
  if (clean.length < 3) return null;

  let area = 0;
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    area += a.x * b.z - b.x * a.z;
  }
  const sign = area >= 0 ? 1 : -1;

  const edges: Array<{
    start: LocalPoint2D;
    end: LocalPoint2D;
    midX: number;
    midZ: number;
    len: number;
    outX: number;
    outZ: number;
  }> = [];
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.25) continue;
    const tx = dx / len;
    const tz = dz / len;
    edges.push({
      start: a,
      end: b,
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
      len,
      outX: tz * sign,
      outZ: -tx * sign,
    });
  }
  if (edges.length < 3) return null;

  const sortedByLen = [...edges].sort((a, b) => b.len - a.len);
  const longest = sortedByLen[0];
  let oppositeLong = sortedByLen.find(
    (cand, idx) =>
      idx > 0 &&
      longest.outX * cand.outX + longest.outZ * cand.outZ < -0.85 &&
      cand.len > longest.len * 0.5,
  );
  if (!oppositeLong) return null;

  let eastLongWall = longest;
  let westLongWall = oppositeLong;
  if (westLongWall.outX > eastLongWall.outX) {
    eastLongWall = oppositeLong;
    westLongWall = longest;
  }

  // Matches resolveStAndrewsAxisFrame: southDir points perpendicular to eastLongWall toward SSE
  const eDirX = -eastLongWall.outZ;
  const eDirZ = eastLongWall.outX;
  const southDir = eDirZ >= 0 ? { x: eDirX, z: eDirZ } : { x: -eDirX, z: -eDirZ };
  const centroid = {
    x: clean.reduce((s, p) => s + p.x, 0) / clean.length,
    z: clean.reduce((s, p) => s + p.z, 0) / clean.length,
  };

  let southGable = edges[0];
  let northGable = edges[0];
  let bestSouth = -Infinity;
  let bestNorth = -Infinity;
  for (const e of edges) {
    const dotS = e.outX * southDir.x + e.outZ * southDir.z;
    const proj = (e.midX - centroid.x) * southDir.x + (e.midZ - centroid.z) * southDir.z;
    if (e.len >= 9.0 && dotS > 0.85 && proj > bestSouth) {
      bestSouth = proj;
      southGable = e;
    }
    if (e.len >= 9.0 && dotS < -0.85 && -proj > bestNorth) {
      bestNorth = -proj;
      northGable = e;
    }
  }

  const spanZ = Math.abs(
    (southGable.midX - northGable.midX) * southDir.x +
      (southGable.midZ - northGable.midZ) * southDir.z,
  );
  const yawRadians = Math.atan2(southDir.x, southDir.z);

  const uWestOuter = -13.95;
  const uEastOuter = 6.8;
  const uCenter = (uWestOuter + uEastOuter) * 0.5;
  const naveHalfW = 11.2 * 0.5;
  const uNaveWest = uCenter - naveHalfW;
  const uNaveEast = uCenter + naveHalfW;

  return {
    originX: southGable.midX,
    originZ: southGable.midZ,
    yawRadians,
    cosYaw: Math.cos(yawRadians),
    sinYaw: Math.sin(yawRadians),
    spanZ,
    uWestOuter,
    uEastOuter,
    uCenter,
    uNaveWest,
    uNaveEast,
    naveT: 0.72,
    aisleT: 0.62,
    towerBayDepth: 5.35,
    entranceCenterU: -11.45,
    entranceWidth: 1.96,
    porchCenterU: -11.36,
    porchCenterV: -1.31,
    porchRadius: 4.55,
    interiorFloorY: 0.358,
    sanctStartZ: -31.8,
    sanctStep1Depth: 0.58,
    sanctStep1TopY: 0.518,
    sanctTopY: 0.688,
    porchFloorY: 0.30,
  };
}

export function stAndrewsLocalToWorld(
  u: number,
  v: number,
  frame: StAndrewsKirkFrame,
): LocalPoint2D {
  return {
    x: frame.originX + u * frame.cosYaw + v * frame.sinYaw,
    z: frame.originZ - u * frame.sinYaw + v * frame.cosYaw,
  };
}

export function stAndrewsWorldToLocal(
  worldX: number,
  worldZ: number,
  frame: StAndrewsKirkFrame,
): { u: number; v: number } {
  const dx = worldX - frame.originX;
  const dz = worldZ - frame.originZ;
  return {
    u: dx * frame.cosYaw - dz * frame.sinYaw,
    v: dx * frame.sinYaw + dz * frame.cosYaw,
  };
}

function findBestTowerSpiralBranchY(
  du: number,
  dv: number,
  currentY: number,
): number | null {
  const s = ST_ANDREWS_TOWER_STAIR_SPEC;
  const r = Math.hypot(du, dv);
  if (r < s.innerRadius * 0.85 || r > s.outerRadius + 0.18) return null;

  // Angle measured CCW from East (+U) in (du, -dv) so ascending turns cleanly from the East doorway
  const rawAng = Math.atan2(-dv, du);
  const relAng = ((rawAng - s.startAngleRad) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  const rise = s.belfryDeckY - s.baseFloorY;
  const pitch = rise / s.turns;

  let bestY: number | null = null;
  let bestDist = Infinity;

  for (let k = -1; k <= s.turns; k++) {
    const theta = k * Math.PI * 2 + relAng;
    const t = theta / (s.turns * Math.PI * 2);
    if (t < -0.02 || t > 1.03) continue;
    const candY = Math.max(s.baseFloorY, Math.min(s.belfryDeckY, s.baseFloorY + t * rise));
    const dy = Math.abs(candY - currentY);
    if (dy <= pitch * 0.65 && dy < bestDist) {
      bestDist = dy;
      bestY = candY;
    }
  }
  return bestY;
}

/**
 * Pure ground & interior elevation sampler for St. Andrew's Scottish Kirk:
 * - Exterior octagonal porch steps -> paved porch floor (`0.30m`)
 * - Entrance stone threshold (`0.35m`)
 * - Main nave & side aisles veined marble floor (`0.358m`)
 * - Sanctuary step 1 (`0.518m`) and raised sanctuary deck (`0.688m`)
 * - East Bell Tower exterior stone steps (`0 -> 1.08m`), vestibule floor (`1.08m`),
 *   8-turn helical spiral staircase (`1.08 -> 20.05m`), and walkable belfry chamber deck (`20.05m`)
 */
export function sampleStAndrewsElevation(
  worldX: number,
  worldZ: number,
  frame: StAndrewsKirkFrame,
  currentY: number = 0,
): number {
  const { u, v } = stAndrewsWorldToLocal(worldX, worldZ, frame);
  if (u < frame.uWestOuter - 6.5 || u > frame.uEastOuter + 4.0) return 0;
  if (v < -frame.spanZ - 4.0 || v > 5.5) return 0;

  let y = 0;

  // Octagonal entrance porch paving & approach steps
  const porchDist = Math.hypot(u - frame.porchCenterU, v - frame.porchCenterV);
  if (porchDist <= frame.porchRadius + 0.1) {
    y = Math.max(y, frame.porchFloorY);
  } else if (porchDist <= frame.porchRadius + 0.85 && v > -3.5) {
    const t = Math.max(0, Math.min(1, (porchDist - (frame.porchRadius + 0.1)) / 0.75));
    y = Math.max(y, frame.porchFloorY * (1 - t));
  }

  // Entrance doorway threshold bridging porch (0.30m) and nave marble (0.358m)
  if (
    Math.abs(u - frame.entranceCenterU) <= frame.entranceWidth * 0.6 &&
    v >= -0.85 &&
    v <= 0.25
  ) {
    y = Math.max(y, frame.interiorFloorY);
  }

  // East Bell Tower exterior sandstone entry steps (`u = 6.80 .. 8.65`, rising `0 -> 1.08m`)
  const st = ST_ANDREWS_TOWER_STAIR_SPEC;
  const doorV = st.centerV + st.doorOffsetV;
  if (
    Math.abs(v - doorV) <= st.doorWidth * 0.65 &&
    u >= frame.uEastOuter - 0.82 &&
    u <= frame.uEastOuter + st.outerStepRun + 0.15
  ) {
    const t = Math.max(0, Math.min(1, (frame.uEastOuter + st.outerStepRun - u) / st.outerStepRun));
    y = Math.max(y, st.baseFloorY * t);
  }

  // Inside the hollow East Bell Tower shaft: vestibule floor, 8-turn spiral staircase, & belfry deck
  const du = u - st.centerU;
  const dv = v - st.centerV;
  const inTowerInner =
    Math.abs(du) <= st.baseWidthU * 0.5 - st.wallT * 0.45 &&
    Math.abs(dv) <= st.baseDepthZ * 0.5 - st.wallT * 0.45;
  if (inTowerInner) {
    // Vestibule stone floor (`1.08m`) when standing on the ground floor level
    if (currentY < 2.2) {
      y = Math.max(y, st.baseFloorY);
    }
    // Continuous helical spiral staircase branch matching `currentY`
    const spiralY = findBestTowerSpiralBranchY(du, dv, currentY);
    if (spiralY !== null) {
      y = Math.max(y, spiralY);
    }
    // Walkable timber Belfry Chamber floor deck (`20.05m`) once climber reaches the top landing
    if (currentY >= st.belfryDeckY - 0.95) {
      y = Math.max(y, st.belfryDeckY);
    }
  }

  // Main interior floor envelope (nave + west aisle + east aisle bays 1..9)
  const inMainNaveAndAisles =
    u >= frame.uWestOuter + frame.aisleT - 0.15 &&
    u <= frame.uEastOuter - frame.aisleT + 0.15 &&
    v >= -frame.spanZ + frame.naveT - 0.15 &&
    v <= -frame.aisleT + 0.15;

  // Exclude the solid bell-tower lower bay on SE corner (handled separately above)
  const inTowerBay = u >= frame.uNaveEast - 0.1 && v >= -frame.towerBayDepth;

  if (inMainNaveAndAisles && !inTowerBay) {
    y = Math.max(y, frame.interiorFloorY);

    // Raised sanctuary steps & deck at NNW end spanning clear nave width
    const inNaveWidth = u >= frame.uNaveWest + frame.naveT - 0.15 && u <= frame.uNaveEast - frame.naveT + 0.15;
    if (inNaveWidth) {
      if (v <= frame.sanctStartZ && v > frame.sanctStartZ - frame.sanctStep1Depth) {
        y = Math.max(y, frame.sanctStep1TopY);
      } else if (v <= frame.sanctStartZ - frame.sanctStep1Depth) {
        y = Math.max(y, frame.sanctTopY);
      }
    }
  }

  return y;
}

export function isOnStAndrewsTowerStairClimb(
  worldX: number,
  worldZ: number,
  currentY: number,
  frame: StAndrewsKirkFrame,
): boolean {
  const st = ST_ANDREWS_TOWER_STAIR_SPEC;
  if (currentY <= st.baseFloorY + 0.35 || currentY >= st.belfryDeckY - 0.55) {
    return false;
  }
  const { u, v } = stAndrewsWorldToLocal(worldX, worldZ, frame);
  return Math.hypot(u - st.centerU, v - st.centerV) <= st.outerRadius + 0.35;
}

/**
 * Resolves elevated walking constraints inside St. Andrew's East Bell Tower:
 * - Mid-spiral (`1.45 < currentY < 19.15`): guides climber cleanly inside the stair handrail annulus
 *   `r ∈ [0.28, 1.18]` so ascending/descending all 8 turns on foot is smooth and safe.
 * - Belfry Chamber (`currentY >= 19.15`): full FREE third-person walking inside the stone belfry
 *   chamber walls (`±1.26 m` around center) so the player can walk to all 4 arched views and ring the bell!
 * Returns `null` when normal ground-level PhysicsModule collision should run instead.
 */
export function resolveStAndrewsTowerElevatedPosition(
  worldX: number,
  worldZ: number,
  currentY: number,
  frame: StAndrewsKirkFrame,
): { x: number; z: number } | null {
  const st = ST_ANDREWS_TOWER_STAIR_SPEC;
  const { u, v } = stAndrewsWorldToLocal(worldX, worldZ, frame);
  const du = u - st.centerU;
  const dv = v - st.centerV;
  const r = Math.hypot(du, dv);

  // Mid-spiral stair guidance tube (`1.45m .. 19.15m`)
  if (currentY > st.baseFloorY + 0.38 && currentY < st.belfryDeckY - 0.9 && r <= 2.25) {
    const safeR = Math.max(0.28, Math.min(1.18, r));
    const ux = r > 1e-4 ? du / r : 1;
    const uv = r > 1e-4 ? dv / r : 0;
    return stAndrewsLocalToWorld(st.centerU + ux * safeR, st.centerV + uv * safeR, frame);
  }

  // Free-walking Belfry Chamber deck (`>= 19.15m`)
  if (currentY >= st.belfryDeckY - 0.9) {
    const maxW = st.belfryWalkHalfSpan;
    const cu = Math.max(-maxW, Math.min(maxW, du));
    const cv = Math.max(-maxW, Math.min(maxW, dv));
    if (Math.abs(cu - du) < 1e-4 && Math.abs(cv - dv) < 1e-4) {
      return { x: worldX, z: worldZ };
    }
    return stAndrewsLocalToWorld(st.centerU + cu, st.centerV + cv, frame);
  }

  return null;
}

/**
 * Resolves the 3 real street-facing compound gate openings for St. Andrew's Kirk (`way/909203137`):
 * - South Main Gate (facing Abdullah Haroon Road / Victoria Road) aligned toward the octagonal porch
 * - East Side Gate (facing Zaibunnisa Street / Elphinstone Street) aligned toward the bell tower & porch
 * - West Pedestrian Gate (quiet west lawn edge)
 */
export function resolveStAndrewsCompoundGates(
  compoundRing: LocalPoint2D[],
  frame: StAndrewsKirkFrame,
): StAndrewsGateSpec[] {
  const edges = extractStAndrewsPrecinctEdges(compoundRing, 12.0);
  if (edges.length < 3) return [];

  const porchWorld = stAndrewsLocalToWorld(frame.porchCenterU, frame.porchCenterV + 2.5, frame);
  const towerWorld = stAndrewsLocalToWorld(frame.uNaveEast + 2.4, -2.675, frame);

  const pickEdge = (targetX: number, targetZ: number, used: Set<number>): PrecinctEdge | undefined => {
    let best: PrecinctEdge | undefined;
    let bestDist = Infinity;
    for (const e of edges) {
      if (used.has(e.index)) continue;
      const dx = e.b.x - e.a.x;
      const dz = e.b.z - e.a.z;
      const t = Math.max(0.1, Math.min(0.9, ((targetX - e.a.x) * dx + (targetZ - e.a.z) * dz) / (e.len * e.len)));
      const px = e.a.x + t * dx;
      const pz = e.a.z + t * dz;
      const d = Math.hypot(px - targetX, pz - targetZ);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  };

  const makeGate = (
    edge: PrecinctEdge,
    tag: 'south' | 'east' | 'west',
    label: string,
    colliderId: string,
    target: LocalPoint2D,
    span: number,
  ): StAndrewsGateSpec => {
    const dx = edge.b.x - edge.a.x;
    const dz = edge.b.z - edge.a.z;
    const rawT = ((target.x - edge.a.x) * dx + (target.z - edge.a.z) * dz) / (edge.len * edge.len);
    const margin = (span * 0.5 + 3.0) / edge.len;
    const t = Math.max(margin, Math.min(1 - margin, rawT));
    const cx = edge.a.x + t * dx;
    const cz = edge.a.z + t * dz;
    const half = span * 0.5;
    return {
      id: `standrews_gate_${tag}`,
      tag,
      label,
      colliderId,
      edgeIndex: edge.index,
      pierL: { x: cx - edge.dirX * half, z: cz - edge.dirZ * half },
      pierR: { x: cx + edge.dirX * half, z: cz + edge.dirZ * half },
      inwardX: -edge.outX,
      inwardZ: -edge.outZ,
      center: { x: cx, z: cz },
      span,
      yawRadians: edge.yaw,
    };
  };

  const used = new Set<number>();
  const gates: StAndrewsGateSpec[] = [];

  // South Main Gate (closest to Abdullah Haroon Road edge / south of porch)
  const southTarget = { x: porchWorld.x + 8.0, z: porchWorld.z + 42.0 };
  const southEdge = pickEdge(southTarget.x, southTarget.z, used);
  if (southEdge) {
    used.add(southEdge.index);
    gates.push(
      makeGate(
        southEdge,
        'south',
        'Abdullah Haroon Road Main Gate',
        ST_ANDREWS_DYNAMIC_COLLIDER_IDS.gateSouth,
        porchWorld,
        6.2,
      ),
    );
  }

  // East Side Gate (Zaibunnisa Street side closest to Bell Tower & nave)
  const eastTarget = { x: towerWorld.x + 38.0, z: towerWorld.z - 8.0 };
  const eastEdge = pickEdge(eastTarget.x, eastTarget.z, used);
  if (eastEdge) {
    used.add(eastEdge.index);
    gates.push(
      makeGate(
        eastEdge,
        'east',
        'Zaibunnisa Street Gate',
        ST_ANDREWS_DYNAMIC_COLLIDER_IDS.gateEast,
        towerWorld,
        5.2,
      ),
    );
  }

  // West Pedestrian Gate
  const westTarget = { x: porchWorld.x - 45.0, z: porchWorld.z + 4.0 };
  const westEdge = pickEdge(westTarget.x, westTarget.z, used);
  if (westEdge) {
    used.add(westEdge.index);
    gates.push(
      makeGate(
        westEdge,
        'west',
        'West Courtyard Gate',
        ST_ANDREWS_DYNAMIC_COLLIDER_IDS.gateWest,
        { x: porchWorld.x - 10, z: porchWorld.z - 12 },
        3.6,
      ),
    );
  }

  return gates;
}

/**
 * Builds millimeter-aligned static and dynamic collision volumes for St. Andrew's Scottish Kirk
 * (`way/782313857`) and its walled precinct compound (`way/909203137`).
 */
export function buildStAndrewsColliders(params: {
  compound?: ProcessedLandUse;
  kirk?: ProcessedBuilding;
}): StAndrewsCollidersResult | null {
  const frame = resolveStAndrewsKirkFrame(params.kirk);
  if (!frame) return null;

  const colliders: ColliderEntry[] = [];
  const cleanComp = params.compound ? cleanOpenRing(params.compound.pointsLocal) : [];
  const gates = cleanComp.length >= 3 ? resolveStAndrewsCompoundGates(cleanComp, frame) : [];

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
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.35) return;
    colliders.push({
      shape: 'obb',
      id,
      group: ST_ANDREWS_COLLIDER_GROUP,
      kind,
      cx: (ax + bx) * 0.5,
      cz: (az + bz) * 0.5,
      halfW: len * 0.5,
      halfD: halfThick,
      yawRadians: Math.atan2(-dz, dx),
      active,
    });
  };

  const pushKirkBox = (
    id: string,
    kind: ColliderEntry['kind'],
    uMin: number,
    uMax: number,
    vMin: number,
    vMax: number,
    active: boolean = true,
  ) => {
    const halfW = Math.max(0.08, (uMax - uMin) * 0.5);
    const halfD = Math.max(0.08, (vMax - vMin) * 0.5);
    colliders.push(
      localFrameBoxToWorldOBB({
        id,
        group: ST_ANDREWS_COLLIDER_GROUP,
        kind,
        lx: (uMin + uMax) * 0.5,
        lz: (vMin + vMax) * 0.5,
        halfW,
        halfD,
        frameCenterX: frame.originX,
        frameCenterZ: frame.originZ,
        frameYawRadians: frame.yawRadians,
        active,
      }),
    );
  };

  // 1. Compound perimeter dwarf walls & iron fences, cleanly split around each gate opening
  if (cleanComp.length >= 3) {
    const edges = extractStAndrewsPrecinctEdges(cleanComp, 4.0);
    const gatesByEdge = new Map<number, StAndrewsGateSpec[]>();
    for (const g of gates) {
      const list = gatesByEdge.get(g.edgeIndex) ?? [];
      list.push(g);
      gatesByEdge.set(g.edgeIndex, list);
    }

    for (const edge of edges) {
      const edgeGates = gatesByEdge.get(edge.index) ?? [];
      if (edgeGates.length === 0) {
        pushWorldWallSpan(
          `col_standrews_cwall_${edge.index}`,
          'wall',
          edge.a.x - edge.outX * 0.2,
          edge.a.z - edge.outZ * 0.2,
          edge.b.x - edge.outX * 0.2,
          edge.b.z - edge.outZ * 0.2,
          0.32,
          true,
        );
        continue;
      }

      const gate = edgeGates[0];
      pushWorldWallSpan(
        `col_standrews_cwall_${edge.index}_a`,
        'wall',
        edge.a.x - edge.outX * 0.2,
        edge.a.z - edge.outZ * 0.2,
        gate.pierL.x - edge.outX * 0.2,
        gate.pierL.z - edge.outZ * 0.2,
        0.32,
        true,
      );
      pushWorldWallSpan(
        `col_standrews_cwall_${edge.index}_b`,
        'wall',
        gate.pierR.x - edge.outX * 0.2,
        gate.pierR.z - edge.outZ * 0.2,
        edge.b.x - edge.outX * 0.2,
        edge.b.z - edge.outZ * 0.2,
        0.32,
        true,
      );
      // Dynamic gate collider (open by default so compound is immediately walkable)
      pushWorldWallSpan(
        gate.colliderId,
        'gate',
        gate.pierL.x - edge.outX * 0.2,
        gate.pierL.z - edge.outZ * 0.2,
        gate.pierR.x - edge.outX * 0.2,
        gate.pierR.z - edge.outZ * 0.2,
        0.24,
        false,
      );
    }
  }

  // 2. Kirk outer walls (leaving octagonal porch entrance doorway open!)
  const { uWestOuter, uEastOuter, uNaveWest, uNaveEast, naveT, aisleT, spanZ, towerBayDepth } = frame;
  const doorHalfW = frame.entranceWidth * 0.5;
  // South nave gable wall (beneath 18-ft rose window)
  pushKirkBox('col_standrews_wall_south_gable', 'wall', uNaveWest - 0.08, uNaveEast + 0.08, -naveT, 0.06);
  // North nave gable wall (beneath 5-light window)
  pushKirkBox('col_standrews_wall_north_gable', 'wall', uNaveWest - 0.08, uNaveEast + 0.08, -spanZ - 0.06, -spanZ + naveT);
  // North end walls of east & west aisles
  pushKirkBox('col_standrews_wall_north_east_aisle', 'wall', uNaveEast, uEastOuter + 0.08, -spanZ - 0.06, -spanZ + aisleT);
  pushKirkBox('col_standrews_wall_north_west_aisle', 'wall', uWestOuter - 0.08, uNaveWest, -spanZ - 0.06, -spanZ + aisleT);
  // East outer aisle wall (bays 1..9) + HOLLOW East Bell Tower walls split cleanly around the East doorway!
  pushKirkBox('col_standrews_wall_east_aisle', 'wall', uEastOuter - aisleT, uEastOuter + 0.14, -spanZ, -towerBayDepth);
  const ts = ST_ANDREWS_TOWER_STAIR_SPEC;
  const tWallT = ts.wallT;
  const tDoorV = ts.centerV + ts.doorOffsetV;
  const tDoorHalf = ts.doorWidth * 0.5;
  // South, North, and West solid tower perimeter walls
  pushKirkBox('col_standrews_tower_wall_s', 'wall', uNaveEast - 0.06, uEastOuter + 0.08, -tWallT, 0.08);
  pushKirkBox('col_standrews_tower_wall_n', 'wall', uNaveEast - 0.06, uEastOuter + 0.08, -towerBayDepth - 0.08, -towerBayDepth + tWallT);
  pushKirkBox('col_standrews_tower_wall_w', 'wall', uNaveEast - 0.06, uNaveEast + tWallT, -towerBayDepth, 0.04);
  // East tower wall split around the arched doorway (`v = tDoorV ± tDoorHalf`)
  pushKirkBox('col_standrews_tower_wall_e_n', 'wall', uEastOuter - tWallT, uEastOuter + 0.12, -towerBayDepth, tDoorV - tDoorHalf);
  pushKirkBox('col_standrews_tower_wall_e_s', 'wall', uEastOuter - tWallT, uEastOuter + 0.12, tDoorV + tDoorHalf, 0.08);
  // Dynamic arched East tower door collider (starts open = false so player immediately walks in!)
  pushKirkBox(
    ST_ANDREWS_DYNAMIC_COLLIDER_IDS.towerDoor,
    'gate',
    uEastOuter - tWallT * 0.65,
    uEastOuter - tWallT * 0.35,
    tDoorV - tDoorHalf,
    tDoorV + tDoorHalf,
    false,
  );
  // West outer aisle wall (bays 0..8) + NW polygonal wing projection
  pushKirkBox('col_standrews_wall_west_aisle', 'wall', uWestOuter - 0.14, uWestOuter + aisleT, -spanZ + 3.55, 0.04);
  pushKirkBox('col_standrews_nw_wing', 'wall', uWestOuter - 2.6, uWestOuter + aisleT, -spanZ - 2.2, -spanZ + 3.55);

  // South WSW aisle end wall SPLIT cleanly around the main porch doorway!
  pushKirkBox(
    'col_standrews_wall_south_west_l',
    'wall',
    uWestOuter - 0.08,
    frame.entranceCenterU - doorHalfW,
    -aisleT,
    0.04,
  );
  pushKirkBox(
    'col_standrews_wall_south_west_r',
    'wall',
    frame.entranceCenterU + doorHalfW,
    uNaveWest + 0.08,
    -aisleT,
    0.04,
  );
  // Dynamic main double door collider (initially open = false so players see & walk straight inside!)
  pushKirkBox(
    ST_ANDREWS_DYNAMIC_COLLIDER_IDS.portalMain,
    'gate',
    frame.entranceCenterU - doorHalfW,
    frame.entranceCenterU + doorHalfW,
    -aisleT,
    -aisleT + 0.24,
    false,
  );

  // 3. Interior arcade piers (bay lines 1..9, keeping all arch bays wide open)
  const mainFlankLen = spanZ - towerBayDepth;
  const mainBayLen = mainFlankLen / 9;
  for (let i = 1; i <= 9; i++) {
    const bz = -towerBayDepth - (i - 1) * mainBayLen;
    pushKirkBox(
      `col_standrews_pier_east_${i}`,
      'pier',
      uNaveEast - naveT - 0.12,
      uNaveEast + 0.12,
      bz - 0.48,
      bz + 0.48,
    );
    pushKirkBox(
      `col_standrews_pier_west_${i}`,
      'pier',
      uNaveWest - 0.12,
      uNaveWest + naveT + 0.12,
      bz - 0.48,
      bz + 0.48,
    );
  }

  // 4. Interior sanctuary furniture (organ, pulpit, communion rails leaving 1.76m center gap, communion table)
  const uCenter = frame.uCenter;
  pushKirkBox('col_standrews_organ', 'prop', uCenter - 4.72, uCenter - 1.98, -spanZ + 0.82, -spanZ + 2.28);
  pushKirkBox('col_standrews_pulpit', 'prop', uCenter + 2.52, uCenter + 4.38, -34.18, -32.32);
  pushKirkBox('col_standrews_altar', 'prop', uCenter - 1.24, uCenter + 1.24, -35.28, -34.22);
  const railZ = frame.sanctStartZ - frame.sanctStep1Depth * 0.5 - 0.16;
  pushKirkBox('col_standrews_rail_w', 'prop', uNaveWest + naveT + 0.28, uCenter - 0.88, railZ - 0.14, railZ + 0.14);
  pushKirkBox('col_standrews_rail_e', 'prop', uCenter + 0.88, uNaveEast - naveT - 0.28, railZ - 0.14, railZ + 0.14);

  // 5. Interior dark timber pew banks (two contiguous blocks flanking the 1.88m central aisle so walking stays smooth!)
  const pewRows = 16;
  const pewW = 3.42;
  const pewStartZ = -7.85;
  const pewPitchZ = 1.28;
  const pewOffsetX = 0.94 + pewW * 0.5;
  const pewFirstZ = pewStartZ + 0.28;
  const pewLastZ = pewStartZ - (pewRows - 1) * pewPitchZ - 0.28;
  pushKirkBox(
    'col_standrews_pews_west',
    'prop',
    uCenter - pewOffsetX - pewW * 0.5,
    uCenter - pewOffsetX + pewW * 0.5,
    pewLastZ,
    pewFirstZ,
  );
  pushKirkBox(
    'col_standrews_pews_east',
    'prop',
    uCenter + pewOffsetX - pewW * 0.5,
    uCenter + pewOffsetX + pewW * 0.5,
    pewLastZ,
    pewFirstZ,
  );

  // Key navigation & teleport anchors
  const southGate = gates.find((g) => g.tag === 'south');
  const eastGate = gates.find((g) => g.tag === 'east');
  const westGate = gates.find((g) => g.tag === 'west');

  const southGateCenter = southGate?.center ?? stAndrewsLocalToWorld(uCenter, 40, frame);
  const southGateOutside = southGate
    ? { x: southGate.center.x - southGate.inwardX * 5.2, z: southGate.center.z - southGate.inwardZ * 5.2 }
    : stAndrewsLocalToWorld(uCenter, 45, frame);
  const eastGateCenter = eastGate?.center ?? stAndrewsLocalToWorld(25, -10, frame);
  const eastGateOutside = eastGate
    ? { x: eastGate.center.x - eastGate.inwardX * 5.0, z: eastGate.center.z - eastGate.inwardZ * 5.0 }
    : stAndrewsLocalToWorld(30, -10, frame);
  const westGateCenter = westGate?.center ?? stAndrewsLocalToWorld(-35, 0, frame);
  const westGateOutside = westGate
    ? { x: westGate.center.x - westGate.inwardX * 4.5, z: westGate.center.z - westGate.inwardZ * 4.5 }
    : stAndrewsLocalToWorld(-40, 0, frame);

  return {
    colliders,
    gates,
    frame,
    anchors: {
      southGateOutside,
      southGateCenter,
      eastGateOutside,
      eastGateCenter,
      westGateOutside,
      westGateCenter,
      porchCenter: stAndrewsLocalToWorld(frame.porchCenterU, frame.porchCenterV, frame),
      porchFrontOutside: stAndrewsLocalToWorld(frame.porchCenterU + 0.5, 7.6, frame),
      portalThreshold: stAndrewsLocalToWorld(frame.entranceCenterU, -0.35, frame),
      naveCenter: stAndrewsLocalToWorld(uCenter, -18.5, frame),
      sanctuaryFront: stAndrewsLocalToWorld(uCenter, -29.2, frame),
      towerDoorFront: stAndrewsLocalToWorld(uEastOuter + 2.4, -2.675, frame),
    },
  };
}
