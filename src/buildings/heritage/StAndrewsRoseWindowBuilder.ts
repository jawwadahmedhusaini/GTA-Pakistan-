import * as THREE from 'three';
import type { StAndrewsMaterialBundle } from './StAndrewsMaterials';

/**
 * Dimensional specification for the 18-foot (5.49 m) southern rose window of
 * St. Andrew's Scottish Kirk (1867–1868, T. G. Newnham), calibrated directly to
 * the SA-03 pierced SSE gable opening and attached high-resolution close-up photographs.
 */
export interface StAndrewsRoseWindowSpec {
  /** Preserved SA-03 structural opening diameter (18 ft ≈ 5.49 m). */
  openingDiameter: number;
  /** Gable wall thickness (meters); outer SSE face sits at local z = 0, inner face at z = -wallThickness. */
  wallThickness: number;
  /** Verified spoke & outer petal bay count from contemporary close-up photographs. */
  spokeCount: number;
  /** Outer stone boss hub radius where radial spokes socket cleanly. */
  bossOuterRadius: number;
  /** Tracery depth along Z inside the 0.72 m stone gable wall reveal. */
  traceryDepth: number;
  /** Glazing plane Z offset behind outer wall face (strictly recessed behind stone tracery). */
  glazingZ: number;
}

export const ST_ANDREWS_ROSE_WINDOW_DEFAULT_SPEC: Readonly<StAndrewsRoseWindowSpec> = {
  openingDiameter: 5.49,
  wallThickness: 0.72,
  spokeCount: 16,
  bossOuterRadius: 0.48,
  traceryDepth: 0.30,
  glazingZ: -0.48,
};

export interface StAndrewsRoseWindowBuildResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
}

function applyPlanarStoneUV(geo: THREE.BufferGeometry, uvScale: number = 0.45): THREE.BufferGeometry {
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  if (!pos || !norm) return geo;

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const az = Math.abs(norm.getZ(i));
    if (az >= 0.45) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else {
      const ang = Math.atan2(y, x);
      const r = Math.hypot(x, y);
      uvs[i * 2] = (ang * r) * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function shapeSignedAreaXY(pts: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function addClockwiseHole(shape: THREE.Shape, pts: { x: number; y: number }[]): void {
  if (pts.length < 3) return;
  const ordered = shapeSignedAreaXY(pts) > 0 ? [...pts].reverse() : pts;
  const path = new THREE.Path();
  path.moveTo(ordered[0].x, ordered[0].y);
  for (let i = 1; i < ordered.length; i++) {
    path.lineTo(ordered[i].x, ordered[i].y);
  }
  path.closePath();
  shape.holes.push(path);
}

/**
 * Generates a finely profiled, multi-stepped circular stone surround filling the full
 * 0.72 m gable wall reveal (stepped roll & chamfer mouldings visible from exterior SSE & interior NNW).
 */
function createOuterMouldedRingGeometry(openingRadius: number, wallThickness: number): THREE.BufferGeometry {
  // LatheGeometry revolves (radius = x, axis = y). Rotating +PI/2 around X maps lathe +Y to local +Z (SSE outward).
  const rWall = openingRadius + 0.28; // embeds cleanly into gable masonry with zero gap
  const rInner = openingRadius - 0.09; // 2.655 m clear moulded aperture
  const zBack = -wallThickness - 0.02; // slightly proud on interior for crisp reveal edge
  const zFront = 0.085; // slightly proud on exterior SSE face

  const profile: THREE.Vector2[] = [
    new THREE.Vector2(rWall, zBack),
    new THREE.Vector2(rWall, zFront - 0.04),
    // Exterior projecting hood-mould roll
    new THREE.Vector2(openingRadius + 0.20, zFront),
    new THREE.Vector2(openingRadius + 0.12, zFront),
    new THREE.Vector2(openingRadius + 0.07, zFront - 0.05),
    // Recessed chamfered middle order
    new THREE.Vector2(openingRadius + 0.02, -0.04),
    new THREE.Vector2(openingRadius - 0.02, -0.07),
    new THREE.Vector2(rInner + 0.02, -0.14),
    // Inner fillet & tracery seating shoulder
    new THREE.Vector2(rInner, -0.18),
    new THREE.Vector2(rInner, -0.44),
    new THREE.Vector2(rInner + 0.03, -0.48),
    // Interior chamfered splay
    new THREE.Vector2(openingRadius + 0.03, -0.62),
    new THREE.Vector2(openingRadius + 0.12, zBack),
    new THREE.Vector2(rWall, zBack),
  ];

  const geo = new THREE.LatheGeometry(profile, 64);
  geo.rotateX(Math.PI / 2);
  return applyPlanarStoneUV(geo, 0.42);
}

/**
 * Generates the double-sided convex domed central stone boss with stepped concave neck collar
 * matching the turned central roundel observed in contemporary close-up photographs.
 */
function createCentralBossGeometry(bossOuterRadius: number, traceryCenterZ: number): THREE.BufferGeometry {
  const halfDrum = 0.17;
  const profile: THREE.Vector2[] = [];

  // Back (interior NNW) convex dome cap
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    const angle = t * Math.PI * 0.5;
    const r = Math.max(0.004, Math.sin(angle) * 0.25);
    const z = traceryCenterZ - halfDrum - 0.015 - Math.cos(angle) * 0.085;
    profile.push(new THREE.Vector2(r, z));
  }
  // Stepped collar & cylindrical spoke-socket hub drum
  profile.push(new THREE.Vector2(0.28, traceryCenterZ - halfDrum - 0.01));
  profile.push(new THREE.Vector2(0.35, traceryCenterZ - halfDrum + 0.03));
  profile.push(new THREE.Vector2(bossOuterRadius, traceryCenterZ - halfDrum + 0.04));
  profile.push(new THREE.Vector2(bossOuterRadius, traceryCenterZ + halfDrum - 0.04));
  profile.push(new THREE.Vector2(0.35, traceryCenterZ + halfDrum - 0.03));
  profile.push(new THREE.Vector2(0.28, traceryCenterZ + halfDrum + 0.01));
  // Front (exterior SSE) convex dome cap
  for (let i = 7; i >= 0; i--) {
    const t = i / 7;
    const angle = t * Math.PI * 0.5;
    const r = Math.max(0.004, Math.sin(angle) * 0.25);
    const z = traceryCenterZ + halfDrum + 0.015 + Math.cos(angle) * 0.095;
    profile.push(new THREE.Vector2(r, z));
  }

  const geo = new THREE.LatheGeometry(profile, 36);
  geo.rotateX(Math.PI / 2);
  return applyPlanarStoneUV(geo, 0.72);
}

/**
 * Generates one tapered stone radial spoke aligned along local +Y (from hub socket to outer tracery ring)
 * with chamfered octagonal/arrised cross-section matching the raking light catch in the close-up photo.
 */
function createTaperedSpokeGeometry(
  innerR: number,
  outerR: number,
  innerW: number,
  outerW: number,
  depthZ: number,
): THREE.BufferGeometry {
  // Build as custom indexed lofted prism with 8-point chamfered cross-section at both ends
  const ringProfile = (halfW: number, halfD: number): [number, number][] => {
    const cx = halfW * 0.34;
    const cz = halfD * 0.32;
    return [
      [-halfW + cx, halfD],
      [halfW - cx, halfD],
      [halfW, halfD - cz],
      [halfW, -halfD + cz],
      [halfW - cx, -halfD],
      [-halfW + cx, -halfD],
      [-halfW, -halfD + cz],
      [-halfW, halfD - cz],
    ];
  };

  const innerProf = ringProfile(innerW * 0.5, depthZ * 0.5);
  const outerProf = ringProfile(outerW * 0.5, depthZ * 0.5);
  const n = innerProf.length;

  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < n; i++) {
    positions.push(innerProf[i][0], innerR, innerProf[i][1]);
  }
  for (let i = 0; i < n; i++) {
    positions.push(outerProf[i][0], outerR, outerProf[i][1]);
  }
  // Side faces
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const a = i;
    const b = next;
    const c = n + next;
    const d = n + i;
    indices.push(a, d, c, a, c, b);
  }
  // End caps
  for (let i = 1; i < n - 1; i++) {
    indices.push(0, i + 1, i);
    indices.push(n, n + i, n + i + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return applyPlanarStoneUV(geo, 0.72);
}

/**
 * Generates the signature 16-fold carved outer stone tracery ring (r ≈ 1.78 .. 2.71 m)
 * directly inspired by the contemporary high-resolution close-up photographs:
 * - 16 inner pointed cusped lancet arches framing the tops of the 16 main wedge lights
 * - 16 pointed lotus/petal openings centered along the 16 spoke axes
 * - 16 delicate outer spandrel eye openings between adjacent petals near the outer stone rim
 * Every opening is a genuine pierced CW hole extruded with beveled carved chamfers.
 */
function createOuterTraceryRingGeometry(
  openingRadius: number,
  spokeCount: number,
  depthZ: number,
): THREE.BufferGeometry {
  const outerR = openingRadius - 0.03; // seats solidly inside outer moulded surround bore
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);

  const delta = (Math.PI * 2) / spokeCount;
  // Inner circular aperture cut slightly sculpted into 16 pointed petal-lancet arches
  const innerAperturePts: { x: number; y: number }[] = [];
  const innerBaseR = openingRadius * 0.675; // ~1.85 m at spoke shoulders
  const innerPeakR = openingRadius * 0.785; // ~2.15 m at bay mid-points
  const subSegs = 8;

  for (let i = 0; i < spokeCount; i++) {
    const a0 = i * delta;
    // Spoke shoulder (sharp cusp pinch)
    innerAperturePts.push({
      x: Math.cos(a0) * innerBaseR,
      y: Math.sin(a0) * innerBaseR,
    });
    // Pointed arch sweeping inward-to-peak across bay midline
    for (let s = 1; s < subSegs; s++) {
      const t = s / subSegs;
      const u = t < 0.5 ? t * 2 : (1 - t) * 2;
      const r = innerBaseR + (innerPeakR - innerBaseR) * Math.sin(u * Math.PI * 0.5) ** 0.72;
      const a = a0 + t * delta;
      innerAperturePts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
  }
  addClockwiseHole(shape, innerAperturePts);

  // 16 carved pointed lotus-petal holes centered directly on each spoke axis (r ≈ 1.98 .. 2.61 m)
  const petalInnerR = openingRadius * 0.735;
  const petalOuterR = openingRadius * 0.945;
  const petalHalfAng = delta * 0.34;
  for (let i = 0; i < spokeCount; i++) {
    const aMid = i * delta;
    const pts: { x: number; y: number }[] = [];
    // Inner pointed base -> flared right shoulder -> outer pointed apex -> flared left shoulder
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const r = petalInnerR + (petalOuterR - petalInnerR) * t;
      const spread = Math.sin(t * Math.PI) ** 0.85 * petalHalfAng;
      pts.push({ x: Math.cos(aMid + spread) * r, y: Math.sin(aMid + spread) * r });
    }
    for (let s = steps - 1; s >= 1; s--) {
      const t = s / steps;
      const r = petalInnerR + (petalOuterR - petalInnerR) * t;
      const spread = Math.sin(t * Math.PI) ** 0.85 * petalHalfAng;
      pts.push({ x: Math.cos(aMid - spread) * r, y: Math.sin(aMid - spread) * r });
    }
    addClockwiseHole(shape, pts);
  }

  // 16 delicate outer spandrel eye holes centered on bay midlines between petal tips
  const eyeInnerR = openingRadius * 0.835;
  const eyeOuterR = openingRadius * 0.955;
  const eyeHalfAng = delta * 0.24;
  for (let i = 0; i < spokeCount; i++) {
    const aBay = (i + 0.5) * delta;
    const pts: { x: number; y: number }[] = [
      { x: Math.cos(aBay) * eyeInnerR, y: Math.sin(aBay) * eyeInnerR },
      { x: Math.cos(aBay + eyeHalfAng) * (eyeOuterR - 0.06), y: Math.sin(aBay + eyeHalfAng) * (eyeOuterR - 0.06) },
      { x: Math.cos(aBay + eyeHalfAng * 0.48) * eyeOuterR, y: Math.sin(aBay + eyeHalfAng * 0.48) * eyeOuterR },
      { x: Math.cos(aBay - eyeHalfAng * 0.48) * eyeOuterR, y: Math.sin(aBay - eyeHalfAng * 0.48) * eyeOuterR },
      { x: Math.cos(aBay - eyeHalfAng) * (eyeOuterR - 0.06), y: Math.sin(aBay - eyeHalfAng) * (eyeOuterR - 0.06) },
    ];
    addClockwiseHole(shape, pts);
  }

  const bevelT = 0.022;
  const coreDepth = Math.max(0.08, depthZ - bevelT * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevelT,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 32,
  });
  geo.translate(0, 0, -coreDepth * 0.5);
  return applyPlanarStoneUV(geo, 0.55);
}

/**
 * Generates an extruded curved cusp-ridge mould framing each petal inner curve
 * for deeper sculptural relief matching the crisp shadow lines in close-up photographs.
 */
function createInnerCuspedPetalsBridgeGeometry(
  openingRadius: number,
  spokeCount: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const rOuter = openingRadius * 0.725;
  const rInner = openingRadius * 0.655;
  shape.absarc(0, 0, rOuter, 0, Math.PI * 2, false);

  const delta = (Math.PI * 2) / spokeCount;
  const holePts: { x: number; y: number }[] = [];
  for (let i = 0; i < spokeCount; i++) {
    const a0 = i * delta;
    holePts.push({ x: Math.cos(a0) * rInner, y: Math.sin(a0) * rInner });
    for (let s = 1; s < 4; s++) {
      const t = s / 4;
      const u = t < 0.5 ? t * 2 : (1 - t) * 2;
      const r = rInner + (rOuter - rInner - 0.055) * u;
      holePts.push({ x: Math.cos(a0 + t * delta) * r, y: Math.sin(a0 + t * delta) * r });
    }
  }
  addClockwiseHole(shape, holePts);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 1,
    curveSegments: 24,
  });
  geo.translate(0, 0, -0.11);
  return applyPlanarStoneUV(geo, 0.6);
}

/**
 * Builds the dedicated SA-04 18-foot (5.49 m) carved stone southern rose window of
 * St. Andrew's Scottish Kirk, seated directly inside the pierced SA-03 SSE gable opening.
 *
 * Orientation convention (local to `roseWindowGroup`):
 * - Origin `(0, 0, 0)` sits at the exact center of the circular opening on the outer SSE gable face.
 * - `+Z` points outward SSE; `-Z` points inward NNW into the nave.
 * - The gable wall spans `z = -wallThickness (-0.72) .. 0.00`.
 */
export function buildStAndrewsRoseWindow(
  materials: StAndrewsMaterialBundle,
  castShadows: boolean,
  idPrefix: string = 'saint_andrews_church',
  specOverrides: Partial<StAndrewsRoseWindowSpec> = {},
): StAndrewsRoseWindowBuildResult {
  const spec: StAndrewsRoseWindowSpec = {
    ...ST_ANDREWS_ROSE_WINDOW_DEFAULT_SPEC,
    ...specOverrides,
  };

  const openingRadius = spec.openingDiameter * 0.5; // 2.745 m
  const traceryCenterZ = -0.28; // stone tracery spans z ≈ -0.43 .. -0.13 (recessed inside 0.72 m wall)
  const group = new THREE.Group();
  group.name = `${idPrefix}_rose_window`;

  const geometries: THREE.BufferGeometry[] = [];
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

  // 1. Multi-stepped outer moulded stone surround filling the full 0.72 m wall thickness
  const outerRingGeo = trackGeo(createOuterMouldedRingGeometry(openingRadius, spec.wallThickness));
  const outerRing = makeMesh(outerRingGeo, materials.roseCarvedStone, `${idPrefix}_rose_outer_ring`, castShadows);
  group.add(outerRing);

  // 2. Signature 16-fold carved lotus-petal outer stone tracery ring (beveled real pierced holes)
  const traceryRingGeo = trackGeo(createOuterTraceryRingGeometry(openingRadius, spec.spokeCount, spec.traceryDepth));
  const traceryRing = makeMesh(traceryRingGeo, materials.roseCarvedStone, `${idPrefix}_rose_tracery_ring`, castShadows);
  traceryRing.position.z = traceryCenterZ;
  group.add(traceryRing);

  // Secondary sculpted inner cusp-collar band tying spoke tips into the petal arches
  const innerCuspGeo = trackGeo(createInnerCuspedPetalsBridgeGeometry(openingRadius, spec.spokeCount));
  const innerCusp = makeMesh(innerCuspGeo, materials.roseCarvedStone, `${idPrefix}_rose_inner_cusp_ring`, false);
  innerCusp.position.z = traceryCenterZ;
  group.add(innerCusp);

  // 3. Double-sided turned convex domed central stone boss + stepped hub collar
  const bossGeo = trackGeo(createCentralBossGeometry(spec.bossOuterRadius, traceryCenterZ));
  const centralBoss = makeMesh(bossGeo, materials.roseCarvedStone, `${idPrefix}_rose_central_boss`, castShadows);
  group.add(centralBoss);

  // 4. 16 tapered chamfered-section radial stone spokes (aligned cardinally at 0°, 22.5°, 45°, ...)
  const spokeGroup = new THREE.Group();
  spokeGroup.name = `${idPrefix}_rose_spokes`;
  group.add(spokeGroup);

  const spokeGeo = trackGeo(
    createTaperedSpokeGeometry(
      spec.bossOuterRadius - 0.08, // sockets solidly into central boss drum
      openingRadius * 0.725, // sockets solidly into carved outer tracery ring
      0.095,
      0.175,
      spec.traceryDepth - 0.02,
    ),
  );
  const delta = (Math.PI * 2) / spec.spokeCount;
  for (let i = 0; i < spec.spokeCount; i++) {
    const spoke = makeMesh(spokeGeo, materials.roseCarvedStone, `${idPrefix}_rose_spoke_${i}`, castShadows);
    spoke.position.z = traceryCenterZ;
    // Rotate so spoke 0 points straight up (+Y, 12 o'clock), matching close-up photo
    spoke.rotation.z = i * delta;
    spokeGroup.add(spoke);
  }

  // 5. Recessed leaded glazing (strictly behind exterior stone face — stone stands clearly proud!)
  const glazingGroup = new THREE.Group();
  glazingGroup.name = `${idPrefix}_rose_glazing`;
  group.add(glazingGroup);

  // Main inner smoky slate-blue translucent leaded glass disc (covering the 16 long wedge lights)
  const mainGlassR = openingRadius * 0.765;
  const mainGlassGeo = trackGeo(new THREE.CircleGeometry(mainGlassR, 48));
  const mainGlass = makeMesh(mainGlassGeo, materials.roseMainGlass, `${idPrefix}_rose_glazing_main`, false);
  mainGlass.position.z = spec.glazingZ;
  glazingGroup.add(mainGlass);

  // Outer perimeter petal jewel glass ring (offset slightly back by 0.008 m to prevent Z-fighting)
  const borderMats = [
    materials.roseBorderCobalt,
    materials.roseBorderEmerald,
    materials.roseBorderCobalt,
    materials.roseBorderAmber,
  ];
  const borderGeo = trackGeo(new THREE.RingGeometry(mainGlassR - 0.02, openingRadius - 0.05, 4, 1, -delta * 0.5, delta));
  for (let i = 0; i < spec.spokeCount; i++) {
    const mat = borderMats[i % borderMats.length];
    const seg = makeMesh(borderGeo, mat, `${idPrefix}_rose_glazing_border_${i}`, false);
    seg.position.z = spec.glazingZ - 0.008;
    seg.rotation.z = i * delta;
    glazingGroup.add(seg);
  }

  // Delicate concentric pewter-lead glazing saddle/tie rings flush on outer glazing face (non-coplanar)
  const tieRingGeo1 = trackGeo(new THREE.TorusGeometry(openingRadius * 0.36, 0.014, 6, 48));
  const tieRingGeo2 = trackGeo(new THREE.TorusGeometry(openingRadius * 0.55, 0.014, 6, 48));
  const tie1 = makeMesh(tieRingGeo1, materials.leadCameMetal, `${idPrefix}_rose_lead_ring_inner`, false);
  tie1.position.z = spec.glazingZ + 0.014;
  const tie2 = makeMesh(tieRingGeo2, materials.leadCameMetal, `${idPrefix}_rose_lead_ring_outer`, false);
  tie2.position.z = spec.glazingZ + 0.014;
  glazingGroup.add(tie1, tie2);

  // Explicit SA-04 metadata for audit, tests, and downstream interior integration
  group.userData = {
    stage: 'SA-04',
    diameterMeters: spec.openingDiameter,
    openingRadiusMeters: openingRadius,
    spokeCount: spec.spokeCount,
    petalCount: spec.spokeCount,
    bossOuterRadiusMeters: spec.bossOuterRadius,
    traceryCenterZ,
    traceryDepthMeters: spec.traceryDepth,
    glazingRecessFromOuterWallMeters: Math.abs(spec.glazingZ),
    hasTemporaryPlaceholder: false,
    symmetryBasis: 'verified_16_spoke_from_contemporary_photos',
    borderTintBasis: 'restrained_photo_grounded_hints_exact_colors_partially_verified',
  };

  return { group, geometries };
}
