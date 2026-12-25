import type { ProcessedBuilding } from '../../map/geospatialTypes';
import {
  cleanOpenRing,
  computeOrientedFrameFromFootprint,
} from '../heritage/polygonGeometry';
import {
  localFrameBoxToWorldOBB,
  localFramePointToWorldXZ,
  type ColliderEntry,
} from '../../physics/collisionWorld';

export const EMPRESS_MARKET_COLLIDER_GROUP = 'empress_market';

/**
 * Shared dynamic doorway collider IDs linked to interactive gates & portal doors
 * in Stages 3 and 4. Registered initially inactive (`open`) so every existing
 * archway walkway remains immediately passable until closed by the player.
 */
export const EMPRESS_DYNAMIC_COLLIDER_IDS = {
  porticoGateFront: 'col_empress_portico_gate_front',
  porticoGateCourtyard: 'col_empress_portico_gate_courtyard',
  portalNorthRear: 'col_empress_portal_north_rear',
  portalWestWing: 'col_empress_portal_west_wing',
  portalEastWing: 'col_empress_portal_east_wing',
} as const;

export interface EmpressMarketCollidersResult {
  colliders: ColliderEntry[];
  portalAnchors: {
    frontPorticoOutside: { x: number; z: number };
    frontPorticoCenter: { x: number; z: number };
    courtyardCenter: { x: number; z: number };
    northPortalOutside: { x: number; z: number };
    westPortalOutside: { x: number; z: number };
    eastPortalOutside: { x: number; z: number };
  };
}

/**
 * Derives exact millimeter-aligned static and dynamic 2D/OBB collision volumes
 * directly from Empress Market's real OSM footprint (`relation/9463320`) using
 * the identical oriented-frame & wing math as `EmpressMarketBuilder.ts`.
 */
export function buildEmpressMarketColliders(
  building: ProcessedBuilding,
): EmpressMarketCollidersResult {
  const colliders: ColliderEntry[] = [];
  const innerRings = building.innerRingsLocal ?? [];
  const frame = computeOrientedFrameFromFootprint(building.footprintLocal, { x: 0, z: 0 });
  const outerHalfW = frame.widthU * 0.5;
  const outerHalfD = frame.depthV * 0.5;

  const datumDeltaX = 0 - frame.centerX;
  const datumDeltaZ = 0 - frame.centerZ;
  const datumLocalZ = -(datumDeltaX * frame.vX + datumDeltaZ * frame.vZ);
  const frontSign = datumLocalZ >= 0 ? 1 : -1;

  let innerMinX = -outerHalfW * 0.48;
  let innerMaxX = outerHalfW * 0.48;
  let innerMinZ = -outerHalfD * 0.44;
  let innerMaxZ = outerHalfD * 0.44;
  if (innerRings.length > 0) {
    const cleanInner = cleanOpenRing(innerRings[0]);
    if (cleanInner.length >= 3) {
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      for (const p of cleanInner) {
        const dx = p.x - frame.centerX;
        const dz = p.z - frame.centerZ;
        const u = dx * frame.uX + dz * frame.uZ;
        const v = dx * frame.vX + dz * frame.vZ;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      innerMinX = Math.max(-outerHalfW + 8, minU);
      innerMaxX = Math.min(outerHalfW - 8, maxU);
      innerMinZ = Math.max(-outerHalfD + 8, -maxV);
      innerMaxZ = Math.min(outerHalfD - 8, -minV);
    }
  }

  const courtCenterX = (innerMinX + innerMaxX) * 0.5;
  const courtCenterZ = (innerMinZ + innerMaxZ) * 0.5;

  const toWorldPt = (lx: number, lz: number) =>
    localFramePointToWorldXZ(lx, lz, frame.centerX, frame.centerZ, frame.yawRadians);

  const pushLocalBox = (
    id: string,
    kind: ColliderEntry['kind'],
    lx: number,
    lz: number,
    halfW: number,
    halfD: number,
    localYawRadians: number = 0,
    active: boolean = true,
  ) => {
    colliders.push(
      localFrameBoxToWorldOBB({
        id,
        group: EMPRESS_MARKET_COLLIDER_GROUP,
        kind,
        lx,
        lz,
        halfW,
        halfD,
        localYawRadians,
        frameCenterX: frame.centerX,
        frameCenterZ: frame.centerZ,
        frameYawRadians: frame.yawRadians,
        active,
      }),
    );
  };

  // 1. Central Courtyard 3-tier marble fountain (bottom step radius 3.78m)
  const fPt = toWorldPt(courtCenterX, courtCenterZ);
  colliders.push({
    shape: 'circle',
    id: 'col_empress_courtyard_fountain',
    group: EMPRESS_MARKET_COLLIDER_GROUP,
    kind: 'fountain',
    cx: fPt.x,
    cz: fPt.z,
    radius: 3.65,
    active: true,
  });

  // 2. Courtyard mature Neem shade tree planter (radius 1.52m)
  const cTreeX = courtCenterX + Math.max(4, (innerMaxX - courtCenterX) * 0.56);
  const cTreeZ = courtCenterZ + frontSign * Math.max(3, (innerMaxZ - innerMinZ) * 0.28);
  const tPt = toWorldPt(cTreeX, cTreeZ);
  colliders.push({
    shape: 'circle',
    id: 'col_empress_courtyard_tree',
    group: EMPRESS_MARKET_COLLIDER_GROUP,
    kind: 'tree',
    cx: tPt.x,
    cz: tPt.z,
    radius: 1.5,
    active: true,
  });

  // 3. Four carved stone & teak heritage benches around fountain (radius 8.2m)
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const bx = courtCenterX + Math.cos(ang) * 8.2;
    const bz = courtCenterZ + Math.sin(ang) * 8.2;
    pushLocalBox(`col_empress_bench_${i}`, 'bench', bx, bz, 1.2, 0.34, -ang + Math.PI / 2, true);
  }

  // 4. Four Corner Pavilion Turrets (`pavW = 10.2m`)
  const cornerPositions: Array<[number, number, string]> = [
    [-outerHalfW + 4.35, outerHalfD - 4.35, 'nw'],
    [outerHalfW - 4.35, outerHalfD - 4.35, 'ne'],
    [outerHalfW - 4.35, -outerHalfD + 4.35, 'se'],
    [-outerHalfW + 4.35, -outerHalfD + 4.35, 'sw'],
  ];
  for (const [tx, tz, label] of cornerPositions) {
    pushLocalBox(`col_empress_turret_${label}`, 'pier', tx, tz, 5.05, 5.05, 0, true);
  }

  // 5. 43m Clock Tower Porte-Cochère flanking masonry walls + 2 dynamic gate volumes
  const towerZ = frontSign * (outerHalfD - 4.15);
  const stage1W = 9.3;
  const stage1D = 9.6;
  const towerWallThick = 1.35;
  for (const sx of [-1, 1]) {
    pushLocalBox(
      `col_empress_portico_side_${sx > 0 ? 'e' : 'w'}`,
      'pier',
      sx * (stage1W * 0.5 - towerWallThick * 0.5),
      towerZ,
      towerWallThick * 0.5,
      stage1D * 0.5,
      0,
      true,
    );
  }
  // Dynamic front & courtyard gate doorway volumes (initially inactive/open until player closes them)
  const gateOffset = stage1D * 0.5 - 0.65;
  pushLocalBox(
    EMPRESS_DYNAMIC_COLLIDER_IDS.porticoGateFront,
    'gate',
    0,
    towerZ + frontSign * gateOffset,
    2.55,
    0.26,
    0,
    false,
  );
  pushLocalBox(
    EMPRESS_DYNAMIC_COLLIDER_IDS.porticoGateCourtyard,
    'gate',
    0,
    towerZ - frontSign * gateOffset,
    2.55,
    0.26,
    0,
    false,
  );

  // 6. Five Market Wing Outer Walls (split around open central portals) + Marble Vendor Counters
  const wallThick = 0.508;
  const towerGapHalf = 4.65;
  const pavClearSetback = 8.45;

  const frontZMin = frontSign > 0 ? innerMaxZ : -outerHalfD;
  const frontZMax = frontSign > 0 ? outerHalfD : innerMinZ;
  const frontDepth = frontZMax - frontZMin;
  const frontCz = (frontZMin + frontZMax) * 0.5;
  const frontOutEndX = outerHalfW - pavClearSetback;
  const frontFlankLen = Math.max(10, frontOutEndX - towerGapHalf);
  const frontInnerWEndX = Math.min(frontOutEndX, Math.abs(innerMinX));
  const frontInnerEEndX = Math.min(frontOutEndX, Math.abs(innerMaxX));
  const frontInnerWLen = Math.max(6, frontInnerWEndX - towerGapHalf);
  const frontInnerELen = Math.max(6, frontInnerEEndX - towerGapHalf);

  const rearZMin = frontSign > 0 ? -outerHalfD : innerMaxZ;
  const rearZMax = frontSign > 0 ? innerMinZ : outerHalfD;
  const rearDepth = rearZMax - rearZMin;
  const rearCz = (rearZMin + rearZMax) * 0.5;
  const rearOuterLen = Math.max(20, (outerHalfW - pavClearSetback) * 2);
  const rearInnerLen = Math.max(12, innerMaxX - innerMinX);

  const sideOuterLen = Math.max(20, (outerHalfD - pavClearSetback) * 2);
  const sideInnerLen = Math.max(12, innerMaxZ - innerMinZ);
  const sideInnerCenterZ = (innerMinZ + innerMaxZ) * 0.5;

  const frontRotY = frontSign < 0 ? Math.PI : 0;
  const rearRotY = frontSign < 0 ? 0 : Math.PI;
  const frontWestX = -(towerGapHalf + frontFlankLen * 0.5);
  const frontEastX = towerGapHalf + frontFlankLen * 0.5;
  const frontInnerWestCenterX = -(towerGapHalf + frontInnerWLen * 0.5);
  const frontInnerEastCenterX = towerGapHalf + frontInnerELen * 0.5;
  const xSignFront = Math.cos(frontRotY);

  interface WingColliderSpec {
    name: string;
    cx: number;
    cz: number;
    outerLen: number;
    innerLen: number;
    innerShiftX: number;
    depth: number;
    rotY: number;
    portalColliderId?: string;
  }

  const wingSpecs: WingColliderSpec[] = [
    {
      name: 'shahrah_front_west',
      cx: frontWestX,
      cz: frontCz,
      outerLen: frontFlankLen,
      innerLen: frontInnerWLen,
      innerShiftX: (frontInnerWestCenterX - frontWestX) * xSignFront,
      depth: frontDepth,
      rotY: frontRotY,
    },
    {
      name: 'shahrah_front_east',
      cx: frontEastX,
      cz: frontCz,
      outerLen: frontFlankLen,
      innerLen: frontInnerELen,
      innerShiftX: (frontInnerEastCenterX - frontEastX) * xSignFront,
      depth: frontDepth,
      rotY: frontRotY,
    },
    {
      name: 'north_rear',
      cx: 0,
      cz: rearCz,
      outerLen: rearOuterLen,
      innerLen: rearInnerLen,
      innerShiftX: courtCenterX * Math.cos(rearRotY),
      depth: rearDepth,
      rotY: rearRotY,
      portalColliderId: EMPRESS_DYNAMIC_COLLIDER_IDS.portalNorthRear,
    },
    {
      name: 'west_wing',
      cx: (-outerHalfW + innerMinX) * 0.5,
      cz: 0,
      outerLen: sideOuterLen,
      innerLen: sideInnerLen,
      innerShiftX: sideInnerCenterZ,
      depth: innerMinX - -outerHalfW,
      rotY: -Math.PI / 2,
      portalColliderId: EMPRESS_DYNAMIC_COLLIDER_IDS.portalWestWing,
    },
    {
      name: 'east_wing',
      cx: (innerMaxX + outerHalfW) * 0.5,
      cz: 0,
      outerLen: sideOuterLen,
      innerLen: sideInnerLen,
      innerShiftX: -sideInnerCenterZ,
      depth: outerHalfW - innerMaxX,
      rotY: Math.PI / 2,
      portalColliderId: EMPRESS_DYNAMIC_COLLIDER_IDS.portalEastWing,
    },
  ];

  const wingLocalToOriented = (w: WingColliderSpec, wx: number, wz: number) =>
    localFramePointToWorldXZ(wx, wz, w.cx, w.cz, w.rotY);

  for (const w of wingSpecs) {
    const outerFaceZ = w.depth * 0.5 - wallThick * 0.5;
    if (w.portalColliderId) {
      // Split outer wing wall cleanly around open 4.4m central arched doorway (`|x| <= 2.2m`)
      const portalHalf = 2.2;
      const segLen = Math.max(2, (w.outerLen - portalHalf * 2) * 0.5);
      for (const side of [-1, 1]) {
        const localSegX = side * (portalHalf + segLen * 0.5);
        const pt = wingLocalToOriented(w, localSegX, outerFaceZ);
        pushLocalBox(
          `col_empress_wall_${w.name}_${side > 0 ? 'r' : 'l'}`,
          'wall',
          pt.x,
          pt.z,
          segLen * 0.5,
          wallThick * 0.6,
          w.rotY,
          true,
        );
      }
      // Dynamic central wing portal gate collider (initially inactive/open)
      const pPt = wingLocalToOriented(w, 0, outerFaceZ);
      pushLocalBox(
        w.portalColliderId,
        'gate',
        pPt.x,
        pPt.z,
        portalHalf,
        0.26,
        w.rotY,
        false,
      );
    } else {
      const pt = wingLocalToOriented(w, 0, outerFaceZ);
      pushLocalBox(
        `col_empress_wall_${w.name}`,
        'wall',
        pt.x,
        pt.z,
        w.outerLen * 0.5,
        wallThick * 0.6,
        w.rotY,
        true,
      );
    }

    // Interior veined marble vendor counters along outer aisle (exact match to EmpressMarketBuilder.ts)
    const hallSpanX = Math.max(8, w.innerLen - 1.2);
    const outerCounterZ = outerFaceZ - 1.65;
    const counterCount = Math.max(2, Math.floor((hallSpanX - 3.0) / 4.1));
    let counterIdx = 0;
    for (let k = 0; k < counterCount; k++) {
      const kx = w.innerShiftX - ((counterCount - 1) * 4.1) * 0.5 + k * 4.1;
      if (w.portalColliderId && Math.abs(kx) < 3.65) continue;
      if (w.portalColliderId && Math.abs(kx - w.innerShiftX) < 2.2) continue;
      const cPt = wingLocalToOriented(w, kx, outerCounterZ);
      pushLocalBox(
        `col_empress_counter_${w.name}_${counterIdx}`,
        'counter',
        cPt.x,
        cPt.z,
        1.25,
        0.61,
        w.rotY,
        true,
      );
      counterIdx += 1;
    }
  }

  return {
    colliders,
    portalAnchors: {
      frontPorticoOutside: toWorldPt(0, towerZ + frontSign * (stage1D * 0.5 + 3.0)),
      frontPorticoCenter: toWorldPt(0, towerZ),
      courtyardCenter: toWorldPt(courtCenterX, courtCenterZ),
      northPortalOutside: toWorldPt(0, rearCz - frontSign * (rearDepth * 0.5 + 3.0)),
      westPortalOutside: toWorldPt(-outerHalfW - 3.0, 0),
      eastPortalOutside: toWorldPt(outerHalfW + 3.0, 0),
    },
  };
}

export interface EmpressMarketFrame {
  centerX: number;
  centerZ: number;
  cosYaw: number;
  sinYaw: number;
  frontSign: number;
  stairDirZ: number;
  courtyardEdgeZ: number;
  towerRearZ: number;
  innerMinX: number;
  innerMaxX: number;
  innerMinZ: number;
  innerMaxZ: number;
  spiralX: number;
  spiralZ: number;
  wingBaseY: number;
  eaveHeight: number;
  vestRoofTopY: number;
}

export function resolveEmpressMarketFrame(
  building?: ProcessedBuilding,
): EmpressMarketFrame | null {
  if (!building || building.footprintLocal.length < 3) return null;
  const innerRings = building.innerRingsLocal ?? [];
  const frame = computeOrientedFrameFromFootprint(building.footprintLocal, { x: 0, z: 0 });
  const outerHalfW = frame.widthU * 0.5;
  const outerHalfD = frame.depthV * 0.5;

  const datumDeltaX = 0 - frame.centerX;
  const datumDeltaZ = 0 - frame.centerZ;
  const datumLocalZ = -(datumDeltaX * frame.vX + datumDeltaZ * frame.vZ);
  const frontSign = datumLocalZ >= 0 ? 1 : -1;

  let innerMinX = -outerHalfW * 0.48;
  let innerMaxX = outerHalfW * 0.48;
  let innerMinZ = -outerHalfD * 0.44;
  let innerMaxZ = outerHalfD * 0.44;
  if (innerRings.length > 0) {
    const cleanInner = cleanOpenRing(innerRings[0]);
    if (cleanInner.length >= 3) {
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      for (const p of cleanInner) {
        const dx = p.x - frame.centerX;
        const dz = p.z - frame.centerZ;
        const u = dx * frame.uX + dz * frame.uZ;
        const v = dx * frame.vX + dz * frame.vZ;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      innerMinX = Math.max(-outerHalfW + 8, minU);
      innerMaxX = Math.min(outerHalfW - 8, maxU);
      innerMinZ = Math.max(-outerHalfD + 8, -maxV);
      innerMaxZ = Math.min(outerHalfD - 8, -minV);
    }
  }

  const towerZ = frontSign * (outerHalfD - 4.15);
  const stage1D = 9.6;
  const towerRearZ = towerZ - frontSign * (stage1D * 0.5);
  const courtyardEdgeZ = frontSign > 0 ? innerMaxZ : innerMinZ;
  const stairDirZ = -frontSign;

  return {
    centerX: frame.centerX,
    centerZ: frame.centerZ,
    cosYaw: Math.cos(frame.yawRadians),
    sinYaw: Math.sin(frame.yawRadians),
    frontSign,
    stairDirZ,
    courtyardEdgeZ,
    towerRearZ,
    innerMinX,
    innerMaxX,
    innerMinZ,
    innerMaxZ,
    spiralX: -3.62,
    spiralZ: courtyardEdgeZ + stairDirZ * 1.12,
    wingBaseY: 0.36,
    eaveHeight: 8.45,
    vestRoofTopY: 8.37,
  };
}

function worldToEmpressLocal(
  worldX: number,
  worldZ: number,
  frame: EmpressMarketFrame,
): { lx: number; lz: number } {
  const dx = worldX - frame.centerX;
  const dz = worldZ - frame.centerZ;
  return {
    lx: dx * frame.cosYaw - dz * frame.sinYaw,
    lz: dx * frame.sinYaw + dz * frame.cosYaw,
  };
}

function empressLocalToWorld(
  lx: number,
  lz: number,
  frame: EmpressMarketFrame,
): { x: number; z: number } {
  return {
    x: frame.centerX + lx * frame.cosYaw + lz * frame.sinYaw,
    z: frame.centerZ - lx * frame.sinYaw + lz * frame.cosYaw,
  };
}

function findBestSpiralBranchY(
  dx: number,
  dz: number,
  currentY: number,
  frame: EmpressMarketFrame,
): number | null {
  const r = Math.hypot(dx, dz);
  if (r < 0.05 || r > 1.25) return null;

  const theta = Math.atan2(-dz, dx);
  const stepAngle = frame.stairDirZ * (Math.PI / 6);
  const topY = frame.wingBaseY + frame.eaveHeight;
  let bestY: number | null = null;
  let bestDist = Infinity;

  for (let k = -5; k <= 5; k++) {
    const s = 37 + (theta + Math.PI * 2 * k) / stepAngle;
    if (s < -1.1 || s > 38.1) continue;
    const clampedS = Math.max(-1.0, Math.min(37.2, s));
    const candY = Math.max(
      frame.wingBaseY,
      Math.min(topY, frame.wingBaseY + ((clampedS + 1) / 38) * frame.eaveHeight),
    );
    if (candY > currentY + 1.35 || candY < currentY - 1.45) continue;
    const dist = Math.abs(candY - currentY);
    if (dist < bestDist) {
      bestDist = dist;
      bestY = candY;
    }
  }
  return bestY;
}

/**
 * Pure elevation sampler for Empress Market's courtyard paving (`0.36m`),
 * 38-tread cast-iron Clock Tower spiral staircase (`0.36m -> 8.81m`),
 * upper iron landing bridge & steps (`8.81m -> 8.37m`),
 * and open Clock Tower Vestibule Roof Terrace (`8.37m`).
 */
export function sampleEmpressMarketElevation(
  worldX: number,
  worldZ: number,
  currentY: number,
  frame: EmpressMarketFrame,
): number {
  const { lx, lz } = worldToEmpressLocal(worldX, worldZ, frame);
  if (Math.abs(lx) > 42 || Math.abs(lz) > 36) return 0;

  let y = 0;
  const topY = frame.wingBaseY + frame.eaveHeight;

  // Courtyard paving, inner galleries, and porte-cochere vestibule base slab (`0.36m`)
  const inCourt =
    lx >= frame.innerMinX - 0.5 &&
    lx <= frame.innerMaxX + 0.5 &&
    lz >= frame.innerMinZ - 0.5 &&
    lz <= frame.innerMaxZ + 0.5;
  const vestZMin = Math.min(frame.towerRearZ + frame.frontSign * 9.8, frame.courtyardEdgeZ);
  const vestZMax = Math.max(frame.towerRearZ + frame.frontSign * 9.8, frame.courtyardEdgeZ);
  const inPortico = Math.abs(lx) <= 4.7 && lz >= vestZMin && lz <= vestZMax;
  if (inCourt || inPortico) {
    y = Math.max(y, frame.wingBaseY);
  }

  // Spiral staircase helical elevation (branch selected continuously via `currentY`)
  const spiralY = findBestSpiralBranchY(
    lx - frame.spiralX,
    lz - frame.spiralZ,
    currentY,
    frame,
  );
  if (spiralY !== null) {
    y = Math.max(y, spiralY);
  }

  // Elevated Upper Stair Landing + Courtyard-Edge Parapet + Vestibule Roof Terrace
  // Gated by `currentY >= topY - 0.85` (7.96m) so ground walkers (0.36m) and lower spiral
  // turns underneath (<= 7.03m) never snap up onto the landing bridge prematurely.
  if (currentY >= topY - 0.85) {
    const landingZMin = Math.min(
      frame.courtyardEdgeZ + frame.frontSign * 0.72,
      frame.spiralZ + frame.stairDirZ * 0.2,
    );
    const landingZMax = Math.max(
      frame.courtyardEdgeZ + frame.frontSign * 0.72,
      frame.spiralZ + frame.stairDirZ * 0.2,
    );
    if (lx >= -3.72 && lx <= -2.52 && lz >= landingZMin && lz <= landingZMax) {
      y = Math.max(y, topY);
    }

    // Raised eave balcony coping along courtyard edge (`8.81m`)
    const eaveBeltZ = frame.courtyardEdgeZ + frame.frontSign * 0.58;
    if (Math.abs(lx) <= 4.5 && Math.abs(lz - eaveBeltZ) <= 0.68) {
      y = Math.max(y, topY);
    }

    // Wide step transition between courtyard-edge belt (`8.81m`) and vestRoof (`8.37m`)
    const stepMidZ = frame.courtyardEdgeZ + frame.frontSign * 1.32;
    if (Math.abs(lx) <= 4.4 && Math.abs(lz - stepMidZ) <= 0.35) {
      const distFromBelt = Math.max(0, Math.min(1, (Math.abs(lz - eaveBeltZ) - 0.55) / 0.65));
      y = Math.max(y, topY - distFromBelt * (topY - frame.vestRoofTopY));
    }

    // Main Clock Tower Vestibule Roof Terrace (`8.37m`)
    const roofZMin = Math.min(frame.towerRearZ, frame.courtyardEdgeZ + frame.frontSign * 1.25);
    const roofZMax = Math.max(frame.towerRearZ, frame.courtyardEdgeZ + frame.frontSign * 1.25);
    if (Math.abs(lx) <= 4.4 && lz >= roofZMin && lz <= roofZMax) {
      y = Math.max(y, frame.vestRoofTopY);
    }
  }

  return y;
}

export function isOnEmpressSpiralStairClimb(
  worldX: number,
  worldZ: number,
  currentY: number,
  frame: EmpressMarketFrame,
): boolean {
  if (currentY <= frame.wingBaseY + 0.55 || currentY >= frame.wingBaseY + frame.eaveHeight - 0.45) {
    return false;
  }
  const { lx, lz } = worldToEmpressLocal(worldX, worldZ, frame);
  return Math.hypot(lx - frame.spiralX, lz - frame.spiralZ) <= 1.35;
}

/**
 * Resolves elevated movement constraints for Empress Market's Clock Tower Spiral Staircase
 * and Upper Vestibule Roof Terrace:
 * - On ground (`currentY <= 1.05`): keeps players outside back/unreachable side of the spiral column,
 *   while leaving the open front courtyard step entrance completely passable.
 * - Mid-spiral (`1.05 < currentY < 7.85`): keeps climber comfortably inside the `r ∈ [0.24, 0.80]`
 *   wrought-iron handrail annulus so climbing/descending all 3 turns is smooth and safe.
 * - Upper Terrace (`currentY >= 7.85`): clamps within the fenced `vestRoof` balcony, landing bridge,
 *   and top spiral entry so the player walks freely like on ground without falling off the roof edge.
 * Returns `null` when standard ground-level PhysicsModule collision should run instead.
 */
export function resolveEmpressMarketElevatedPosition(
  worldX: number,
  worldZ: number,
  currentY: number,
  frame: EmpressMarketFrame,
): { x: number; z: number } | null {
  const { lx, lz } = worldToEmpressLocal(worldX, worldZ, frame);
  const dx = lx - frame.spiralX;
  const dz = lz - frame.spiralZ;
  const r = Math.hypot(dx, dz);

  // Mid-spiral stair tube guidance (`1.05m .. 7.85m`)
  if (currentY > frame.wingBaseY + 0.69 && currentY < frame.wingBaseY + frame.eaveHeight - 0.96 && r <= 1.65) {
    const safeR = Math.max(0.24, Math.min(0.8, r));
    const ux = r > 1e-4 ? dx / r : 1;
    const uz = r > 1e-4 ? dz / r : 0;
    return empressLocalToWorld(frame.spiralX + ux * safeR, frame.spiralZ + uz * safeR, frame);
  }

  // Elevated Clock Tower Vestibule Roof Terrace + Landing Bridge + Spiral Entry (`>= 7.85m`)
  if (currentY >= frame.wingBaseY + frame.eaveHeight - 0.96) {
    const tZ1 = frame.towerRearZ - frame.frontSign * 0.35;
    const tZ2 = frame.courtyardEdgeZ + frame.frontSign * 0.14;
    const tZMin = Math.min(tZ1, tZ2);
    const tZMax = Math.max(tZ1, tZ2);

    const lZ1 = frame.courtyardEdgeZ + frame.frontSign * 0.65;
    const lZ2 = frame.spiralZ + frame.stairDirZ * 0.08;
    const lZMin = Math.min(lZ1, lZ2);
    const lZMax = Math.max(lZ1, lZ2);

    const inTerrace = lx >= -4.02 && lx <= 4.02 && lz >= tZMin && lz <= tZMax;
    const inLanding = lx >= -3.58 && lx <= -2.66 && lz >= lZMin && lz <= lZMax;
    const inSpiralDisk = r <= 0.8 && r >= 0.22;
    if (inTerrace || inLanding || inSpiralDisk) {
      return { x: worldX, z: worldZ };
    }

    // Project onto nearest point of union(Terrace, Landing, Spiral Disk)
    const cTerrace = {
      x: Math.max(-4.02, Math.min(4.02, lx)),
      z: Math.max(tZMin, Math.min(tZMax, lz)),
    };
    const cLanding = {
      x: Math.max(-3.58, Math.min(-2.66, lx)),
      z: Math.max(lZMin, Math.min(lZMax, lz)),
    };
    const clampedR = Math.max(0.22, Math.min(0.8, r));
    const ux = r > 1e-4 ? dx / r : 1;
    const uz = r > 1e-4 ? dz / r : 0;
    const cSpiral = {
      x: frame.spiralX + ux * clampedR,
      z: frame.spiralZ + uz * clampedR,
    };

    const candidates = [cTerrace, cLanding, cSpiral];
    let best = cTerrace;
    let bestD = Infinity;
    for (const cand of candidates) {
      const d = Math.hypot(cand.x - lx, cand.z - lz);
      if (d < bestD) {
        bestD = d;
        best = cand;
      }
    }
    return empressLocalToWorld(best.x, best.z, frame);
  }

  // Ground-level protection around spiral center pole & unreachable back half
  if (r < 0.94) {
    if (r < 0.26) {
      const ux = r > 1e-4 ? dx / r : 1;
      const uz = r > 1e-4 ? dz / r : 0;
      return empressLocalToWorld(frame.spiralX + ux * 0.26, frame.spiralZ + uz * 0.26, frame);
    }
    const reachableY = findBestSpiralBranchY(dx, dz, currentY, frame);
    if (reachableY === null) {
      const ux = dx / r;
      const uz = dz / r;
      return empressLocalToWorld(frame.spiralX + ux * 0.95, frame.spiralZ + uz * 0.95, frame);
    }
  }

  return null;
}

