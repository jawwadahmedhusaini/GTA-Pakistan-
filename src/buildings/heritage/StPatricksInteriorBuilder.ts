import * as THREE from 'three';
import type { LocalPoint2D } from '../../map/geospatialTypes';
import type { HeritageMaterials } from './HeritageMaterials';
import {
  createBoxGeometryWorldUV,
  createExtrudedFootprintGeometry,
} from './polygonGeometry';
import {
  type GothicOpeningSpec,
  createGothicRoseTraceryGeometry,
  createPiercedGothicWallGeometry,
  createPointedArchMoldGeometry,
  createPointedPanelGeometry,
  createStainedGlassLancetGeometry,
  createStainedGlassRoseGeometry,
  mergeNormalizedParts,
  normalizeAndTransformPart,
} from './StPatricksCathedralBuilder';

import {
  buildStPatricksInteriorProps,
  type StPatricksInteriorInteractiveRig,
} from './StPatricksInteriorPropsBuilder';

export interface StPatricksInteriorBuildOptions {
  group: THREE.Group;
  localRoot: THREE.Group;
  clean: LocalPoint2D[];
  materials: HeritageMaterials;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  castShadows: boolean;
  toWorld?: (lx: number, ly: number, lz: number) => { x: number; y: number; z: number };
}

export interface StPatricksInteriorBuildResult {
  interiorRig: StPatricksInteriorInteractiveRig;
  extraMaterials: THREE.Material[];
}

/**
 * Quadripartite Gothic pointed ribbed vault bay centered at `(cx, cz)`.
 * - `yArchAlongZ`: crown height of the ±X transverse ribs spanning across Z (at `x = cx ± hx, z = cz`)
 * - `yArchAlongX`: crown height of the ±Z wall/formeret ribs spanning along X (at `x = cx, z = cz ± hz`)
 * Structural transverse, diagonal, formeret, and ridge ribs use carved stone (`carvedParts`),
 * while central boss rosettes use restrained brass trim (`brassParts`).
 */
function buildQuadripartiteVaultBay(
  cx: number,
  cz: number,
  spanX: number,
  spanZ: number,
  ySpring: number,
  yArchAlongZ: number,
  yArchAlongX: number,
  yCrown: number,
  darkBlueParts: THREE.BufferGeometry[],
  lightBlueParts: THREE.BufferGeometry[],
  carvedParts: THREE.BufferGeometry[],
  brassParts: THREE.BufferGeometry[],
  boxProto: THREE.BufferGeometry,
  normalizePart: typeof normalizeAndTransformPart,
  includeEastTransverseRib: boolean = false,
): void {
  const hx = spanX * 0.5;
  const hz = spanZ * 0.5;
  const segsU = 4;
  const segsV = 4;

  // Evaluate 4 quadrant pointed groin webs meeting at (cx, yCrown, cz)
  const evalQuadrant = (
    qx: number,
    qz: number,
    u: number,
    v: number,
  ): [number, number, number] => {
    // u = 0..0.5 runs along ±X boundary toward edgeMidZ (cx ± hx, cz)
    // u = 0.5..1 runs along ±Z boundary toward edgeMidX (cx, cz ± hz)
    const edgeA = [cx + qx * hx, cz + qz * hz];
    const edgeMidZ: [number, number] = [cx + qx * hx, cz];
    const edgeMidX: [number, number] = [cx, cz + qz * hz];
    const along = u <= 0.5 ? u * 2 : (u - 0.5) * 2;
    const pEdge: [number, number] =
      u <= 0.5
        ? [edgeA[0] + (edgeMidZ[0] - edgeA[0]) * along, edgeA[1] + (edgeMidZ[1] - edgeA[1]) * along]
        : [edgeA[0] + (edgeMidX[0] - edgeA[0]) * along, edgeA[1] + (edgeMidX[1] - edgeA[1]) * along];
    const wallY =
      u <= 0.5
        ? ySpring + (yArchAlongZ - ySpring) * Math.sin((along * Math.PI) / 2)
        : ySpring + (yArchAlongX - ySpring) * Math.sin((along * Math.PI) / 2);

    const x = pEdge[0] + (cx - pEdge[0]) * v;
    const z = pEdge[1] + (cz - pEdge[1]) * v;
    const archLift = Math.sin((v * Math.PI) / 2);
    const y = wallY + (yCrown - wallY) * archLift + Math.sin(v * Math.PI) * 0.12;
    return [x, y, z];
  };

  const dVerts: number[] = [];
  const dUvs: number[] = [];
  const lVerts: number[] = [];
  const lUvs: number[] = [];

  const pushTri = (
    verts: number[],
    uvs: number[],
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
  ) => {
    verts.push(...p0, ...p1, ...p2);
    uvs.push(
      p0[0] * 0.25 + p0[2] * 0.25,
      p0[1] * 0.25,
      p1[0] * 0.25 + p1[2] * 0.25,
      p1[1] * 0.25,
      p2[0] * 0.25 + p2[2] * 0.25,
      p2[1] * 0.25,
    );
  };

  const pushRibSegment = (
    p0: [number, number, number],
    p1: [number, number, number],
    w: number,
    h: number,
    drop: number,
  ) => {
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const dz = p1[2] - p0[2];
    const segLen = Math.max(1e-4, Math.hypot(dx, dy, dz));
    const ry = Math.atan2(dx, dz);
    const rx = -Math.asin(Math.max(-1, Math.min(1, dy / segLen)));
    carvedParts.push(
      normalizePart(
        boxProto,
        (p0[0] + p1[0]) * 0.5,
        (p0[1] + p1[1]) * 0.5 - drop,
        (p0[2] + p1[2]) * 0.5,
        rx,
        ry,
        0,
        w,
        h,
        segLen + 0.05,
      ),
    );
  };

  for (const [qx, qz] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    // Two triangular halves per quadrant: (corner->midZ->center) and (corner->midX->center)
    for (const half of [0, 1]) {
      for (let iv = 0; iv < segsV; iv++) {
        const v0 = iv / segsV;
        const v1 = (iv + 1) / segsV;
        const isLight = iv >= 2;
        const tv = isLight ? lVerts : dVerts;
        const tu = isLight ? lUvs : dUvs;
        for (let iu = 0; iu < segsU; iu++) {
          const uBase = half * 0.5;
          const u0 = uBase + (iu / segsU) * 0.5;
          const u1 = uBase + ((iu + 1) / segsU) * 0.5;
          const q00 = evalQuadrant(qx, qz, u0, v0);
          const q10 = evalQuadrant(qx, qz, u1, v0);
          const q01 = evalQuadrant(qx, qz, u0, v1);
          const q11 = evalQuadrant(qx, qz, u1, v1);
          pushTri(tv, tu, q00, q01, q11);
          pushTri(tv, tu, q00, q11, q10);
        }
      }
    }

    // Diagonal carved-stone groin rib from corner `(qx, qz)` up to central boss `(cx, cz)`
    for (let s = 0; s < 4; s++) {
      pushRibSegment(evalQuadrant(qx, qz, 0, s / 4), evalQuadrant(qx, qz, 0, (s + 1) / 4), 0.14, 0.16, 0.04);
    }
    // Longitudinal wall formeret rib framing outer wall arch (`cz + qz * hz`)
    for (let s = 0; s < 3; s++) {
      const u0 = 0.5 + (s / 3) * 0.5;
      const u1 = 0.5 + ((s + 1) / 3) * 0.5;
      pushRibSegment(evalQuadrant(qx, qz, u0, 0), evalQuadrant(qx, qz, u1, 0), 0.11, 0.13, 0.03);
    }
  }

  // Longitudinal & transverse crown ridge ribs connecting bay bosses cleanly
  for (const s of [0, 1]) {
    const t0 = s * 0.5;
    const t1 = (s + 1) * 0.5;
    for (const qx of [-1, 1]) {
      pushRibSegment(evalQuadrant(qx, -1, 0.5, t0), evalQuadrant(qx, -1, 0.5, t1), 0.12, 0.14, 0.04);
    }
    for (const qz of [-1, 1]) {
      pushRibSegment(evalQuadrant(-1, qz, 1.0, t0), evalQuadrant(-1, qz, 1.0, t1), 0.11, 0.13, 0.04);
    }
  }

  if (dVerts.length > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(dVerts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(dUvs, 2));
    g.computeVertexNormals();
    darkBlueParts.push(g);
  }
  if (lVerts.length > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lVerts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(lUvs, 2));
    g.computeVertexNormals();
    lightBlueParts.push(g);
  }

  // Transverse stone rib at West bay boundary (`cx - hx`) & optional East closing boundary (`cx + hx`)
  const xEnds = includeEastTransverseRib ? [cx - hx, cx + hx] : [cx - hx];
  for (const xPos of xEnds) {
    for (let s = 0; s < 4; s++) {
      const t0 = s / 4;
      const t1 = (s + 1) / 4;
      for (const side of [-1, 1]) {
        const z0 = cz + side * hz * (1 - t0);
        const z1 = cz + side * hz * (1 - t1);
        const y0 = ySpring + (yArchAlongZ - ySpring) * Math.sin((t0 * Math.PI) / 2);
        const y1 = ySpring + (yArchAlongZ - ySpring) * Math.sin((t1 * Math.PI) / 2);
        pushRibSegment([xPos, y0, z0], [xPos, y1, z1], 0.22, 0.22, 0.05);
      }
    }
  }

  // Restrained central boss medallion at vault crown
  const boss = new THREE.CylinderGeometry(0.24, 0.18, 0.14, 8);
  brassParts.push(normalizePart(boss, cx, yCrown - 0.07, cz));
  boss.dispose();
}

/**
 * SP-08: Complete walkable architectural interior of St. Patrick's Cathedral (`way/681523986`):
 * - Continuous warm veined stone floor (`floorTopY = 0.38`) & unbroken central/transverse mosaic runners
 * - Raised marble Sanctuary platform, 3 steps, crimson carpet & carved Communion Rail
 * - 5-bay pointed Nave arcades (`y = 0.38..9.00`) with full composite stone piers, plinths, capitals & wall colonnettes
 * - 4 compound Crossing piers & monumental pointed Crossing/Chancel triumphal arches (`y = 0.38..15.85`)
 * - Corrected quadripartite ribbed Gothic vaults (`y <= 16.55m`, strictly clear of exterior roofs & side-aisle lean-tos)
 * - Finished Side Aisles (10 twin pointed openings, opposing wall pilasters, transverse aisle arches & West end returns)
 * - Transept end gables, pierced side return lancets, 12-petal rose windows, side devotional shrines & full plaster linings
 * - Raised West Organ Loft clearing the central portal arch, folded teak doors, Holy Water font & votive candle stand
 * - 15 rows of non-intersecting dark teak pews flanking the unobstructed central aisle
 * - East Chancel/Apse interior lancet mullions, Sanctuary Reredos, High Altar, Cathedra & Ambo.
 */
export function buildStPatricksCathedralInterior({
  group,
  localRoot,
  clean,
  materials,
  trackGeo,
  toWorld = (lx, ly, lz) => ({ x: lx, y: ly, z: lz }),
}: StPatricksInteriorBuildOptions): StPatricksInteriorBuildResult {
  const makeMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    cast: boolean = false,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  const interiorGrp = new THREE.Group();
  interiorGrp.name = 'st_patricks_cathedral_interior';
  localRoot.add(interiorGrp);

  const floorTopY = 0.38;
  const sanctY = 0.86;
  const gableEaveY = 14.45;
  const halfNaveZ = 3.45;
  const halfAisleZ = 7.63;
  const towerW = 2.72;
  const aisleStartX = towerW;
  const crossingStartX = 31.1;
  const crossingEndX = 41.9;
  const crossingCenterX = (crossingStartX + crossingEndX) * 0.5; // 36.5
  const crossingSpanX = crossingEndX - crossingStartX; // 10.8
  const aisleLen = crossingStartX - aisleStartX; // 28.38
  const aisleBayCount = 5;
  const aisleBayW = aisleLen / aisleBayCount;
  const northEndZ = -12.02;
  const southEndZ = 13.15;

  const sandstoneParts: THREE.BufferGeometry[] = [];
  const carvedParts: THREE.BufferGeometry[] = [];
  const creamParts: THREE.BufferGeometry[] = [];
  const darkBlueParts: THREE.BufferGeometry[] = [];
  const lightBlueParts: THREE.BufferGeometry[] = [];
  const brassParts: THREE.BufferGeometry[] = [];
  const teakParts: THREE.BufferGeometry[] = [];
  const marbleParts: THREE.BufferGeometry[] = [];
  const stainedGlassParts: THREE.BufferGeometry[] = [];
  const chandelierGlowParts: THREE.BufferGeometry[] = [];
  const sanctuaryGlowParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];
  const boxProto = new THREE.BoxGeometry(1, 1, 1);

  const pushBox = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx: number = 0,
    ry: number = 0,
    rz: number = 0,
    uvScale: number = 0.24,
  ) => {
    const g = createBoxGeometryWorldUV(w, h, d, uvScale);
    target.push(normalizeAndTransformPart(g, x, y, z, rx, ry, rz, 1, 1, 1));
    g.dispose();
  };

  const pushCyl = (
    target: THREE.BufferGeometry[],
    rTop: number,
    rBot: number,
    h: number,
    segs: number,
    x: number,
    y: number,
    z: number,
    rx: number = 0,
    ry: number = 0,
    rz: number = 0,
  ) => {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
    target.push(normalizeAndTransformPart(g, x, y, z, rx, ry, rz, 1, 1, 1));
    g.dispose();
  };

  // =========================================================================
  // 1. CONTINUOUS STONE FLOOR, CENTRAL & TRANSEPT AISLE RUNNERS, SANCTUARY
  // =========================================================================
  // Warm veined stone/terrazzo interior slab (`empressVeinedMarble`) distinct from exterior Carrara monument
  const interiorFloorGeo = createExtrudedFootprintGeometry(clean, 0.1, {
    baseY: 0.28,
    uvScale: 0.24,
  });
  if (interiorFloorGeo) {
    group.add(
      makeMesh(
        trackGeo(interiorFloorGeo),
        materials.empressVeinedMarble,
        'st_patricks_interior_marble_floor',
        false,
      ),
    );
  }
  // Narthex interior threshold apron & walkable side-portal stone plates (flush at floorTopY = 0.38)
  pushBox(sandstoneParts, 0.32, 0.04, 6.72, 1.02, floorTopY - 0.015, 0, 0, 0, 0, 0.26);
  // Sacristy / Ambulatory continuous marble floor guarantee flush at floorTopY = 0.38
  pushBox(marbleParts, 6.8, 0.08, 13.0, 44.9, floorTopY - 0.04, 0.2, 0, 0, 0, 0.24);

  // Unbroken central longitudinal aisle runner from Narthex (x = 0.95) straight to Sanctuary steps (x = 39.20)
  const makeRunnerGeo = (lenX: number, widZ: number, repY: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(lenX, widZ);
    g.rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv');
    if (uv) {
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        uv.setXY(i, v, u * repY);
      }
      uv.needsUpdate = true;
    }
    return g;
  };
  const naveRunner = makeMesh(
    trackGeo(makeRunnerGeo(38.25, 1.92, 16)),
    materials.cathedralAisleRunner,
    'st_patricks_interior_nave_runner',
    false,
  );
  naveRunner.position.set(20.075, floorTopY + 0.005, 0);
  interiorGrp.add(naveRunner);

  // Transverse Crossing runner intersecting the central aisle runner seamlessly
  const transeptRunner = makeMesh(
    trackGeo(
      (() => {
        const g = new THREE.PlaneGeometry(2.15, 23.25);
        g.rotateX(-Math.PI / 2);
        const uv = g.getAttribute('uv');
        if (uv) {
          for (let i = 0; i < uv.count; i++) {
            uv.setXY(i, uv.getX(i), uv.getY(i) * 10);
          }
          uv.needsUpdate = true;
        }
        return g;
      })(),
    ),
    materials.cathedralAisleRunner,
    'st_patricks_interior_transept_runner',
    false,
  );
  transeptRunner.position.set(crossingCenterX, floorTopY + 0.004, 0.56);
  interiorGrp.add(transeptRunner);

  // 3 Marble Sanctuary steps (`x = 39.2 .. 40.4`) + Raised Sanctuary Platform (`x = 40.4 .. 45.5`)
  for (let s = 0; s < 3; s++) {
    const stepH = (s + 1) * 0.16;
    const stepX = 39.2 + s * 0.4 + 0.2;
    pushBox(marbleParts, 0.42, stepH, 7.6, stepX, floorTopY + stepH * 0.5, 0, 0, 0, 0, 0.28);
  }
  pushBox(marbleParts, 5.1, sanctY - floorTopY, 7.8, 42.95, (sanctY + floorTopY) * 0.5, 0, 0, 0, 0, 0.24);

  // Restrained Stone & Dark-Teak Sanctuary Communion Rail flanking central 2.4m entry gap (`z = ±1.20 .. ±3.45`)
  for (const side of [-1, 1]) {
    const railZ = side * 2.34;
    pushBox(carvedParts, 0.24, 0.14, 2.28, 39.06, floorTopY + 0.07, railZ, 0, 0, 0, 0.26);
    pushBox(teakParts, 0.18, 0.08, 2.3, 39.06, floorTopY + 0.78, railZ, 0, 0, 0, 0.3);
    for (let k = 0; k < 5; k++) {
      const bz = side * (1.32 + k * 0.51);
      pushCyl(carvedParts, 0.045, 0.055, 0.62, 8, 39.06, floorTopY + 0.43, bz);
    }
    pushBox(carvedParts, 0.22, 0.82, 0.22, 39.06, floorTopY + 0.41, side * 1.24, 0, 0, 0, 0.28);
  }

  // Crimson Sanctuary Carpet
  const carpetMesh = makeMesh(
    trackGeo(createBoxGeometryWorldUV(4.35, 0.025, 5.75, 0.3)),
    materials.empressPavilionCrimson,
    'st_patricks_sanctuary_carpet',
    false,
  );
  carpetMesh.position.set(42.85, sanctY + 0.012, 0);
  interiorGrp.add(carpetMesh);

  // =========================================================================
  // 2. NAVE ARCADES, PIERS, CROSSING ARCHES, SIDE AISLES, ORGAN LOFT & TRANSEPTS
  // =========================================================================
  // Nave Arcade stops cleanly at y = 9.00m (`9.00 - floorTopY = 8.62m`) so exterior clerestory windows (y >= 10.05m) are 100% open.
  // Bay 0 carries a taller pointed Gallery Arch (`apexY = 7.45 - floorTopY`) so the Side-Aisle Grand Staircase bridges cleanly onto the Organ Loft.
  const naveArchW = Math.min(aisleBayW * 0.72, aisleBayW - 0.85);
  const naveArcadeOpenings: GothicOpeningSpec[] = [];
  for (let i = 0; i < aisleBayCount; i++) {
    const isGalleryBay = i === 0;
    naveArcadeOpenings.push({
      kind: 'pointed',
      cx: -aisleLen * 0.5 + (i + 0.5) * aisleBayW,
      y0: 0.0,
      w: naveArchW,
      springY: (isGalleryBay ? 5.35 : 4.15) - floorTopY,
      apexY: (isGalleryBay ? 7.45 : 5.85) - floorTopY,
    });
  }
  const naveArcadeGeo = createPiercedGothicWallGeometry(
    aisleLen,
    9.0 - floorTopY,
    null,
    0.56,
    naveArcadeOpenings,
    0.24,
  );

  // Pierced inner cream-plaster clerestory lining (y = 9.00 .. 14.22, synced exactly to exterior clerestory lancets at y = 10.05..13.85)
  const clereSkinOpenings: GothicOpeningSpec[] = [];
  for (let i = 0; i < aisleBayCount; i++) {
    clereSkinOpenings.push({
      kind: 'pointed',
      cx: -aisleLen * 0.5 + (i + 0.5) * aisleBayW,
      y0: 1.05,
      w: 1.32,
      springY: 3.65,
      apexY: 4.85,
    });
  }
  const clereSkinGeo = createPiercedGothicWallGeometry(aisleLen, 5.22, null, 0.08, clereSkinOpenings, 0.24);

  // Inner cream-plaster Side Aisle lining (bays 1..3 + interactive bay 0/4 doorways open to floor; sibling bays 0/4 upper transom)
  const sideAisleSkinOpenings: GothicOpeningSpec[] = [];
  for (let i = 0; i < aisleBayCount; i++) {
    const cxBay = -aisleLen * 0.5 + (i + 0.5) * aisleBayW;
    for (const subOff of [-0.86, 0.86]) {
      const cx = cxBay + subOff;
      const isInteractiveSideDoor =
        (i === 0 && subOff > 0) || (i === aisleBayCount - 1 && subOff < 0);
      if ((i >= 1 && i <= 3) || isInteractiveSideDoor) {
        sideAisleSkinOpenings.push({
          kind: 'pointed',
          cx,
          y0: 0.0,
          w: 1.12,
          springY: 3.03,
          apexY: 4.9,
        });
      } else {
        sideAisleSkinOpenings.push({
          kind: 'pointed',
          cx,
          y0: 3.03,
          w: 1.12,
          springY: 3.65,
          apexY: 4.9,
        });
      }
    }
  }
  const sideAisleSkinGeo = createPiercedGothicWallGeometry(
    aisleLen,
    6.05,
    null,
    0.08,
    sideAisleSkinOpenings,
    0.24,
  );

  for (const side of [-1, 1]) {
    const arcadeZ = side * halfNaveZ;
    const rotY = side < 0 ? Math.PI : 0;
    const archW = Math.min(aisleBayW * 0.72, aisleBayW - 0.85);
    const sideSkinZ = side * (halfAisleZ - 0.72);
    const clereSkinZ = side * (halfNaveZ - 0.34);

    // 5-bay Nave Arcade wall + Clerestory cream lining + Side Aisle cream lining
    creamParts.push(
      normalizeAndTransformPart(naveArcadeGeo, aisleStartX + aisleLen * 0.5, floorTopY, arcadeZ, 0, rotY, 0),
    );
    creamParts.push(
      normalizeAndTransformPart(clereSkinGeo, aisleStartX + aisleLen * 0.5, 9.0, clereSkinZ, 0, rotY, 0),
    );
    creamParts.push(
      normalizeAndTransformPart(sideAisleSkinGeo, aisleStartX + aisleLen * 0.5, floorTopY, sideSkinZ, 0, rotY, 0),
    );

    // Interior dressed sandstone wainscot dado along closed half of Side Aisle bays 0 & 4 (leaving interactive doors clear!)
    const bay0W0 = aisleStartX;
    const bay0DoorW = aisleStartX + 0.5 * aisleBayW + 0.86 - 0.58; // 5.838
    const bay0DoorE = aisleStartX + 0.5 * aisleBayW + 0.86 + 0.58; // 6.998
    const bay0End = aisleStartX + aisleBayW;
    pushBox(sandstoneParts, bay0DoorW - bay0W0, 0.96, 0.06, (bay0W0 + bay0DoorW) * 0.5, floorTopY + 0.48, sideSkinZ - side * 0.05, 0, 0, 0, 0.24);
    pushBox(sandstoneParts, bay0End - bay0DoorE, 0.96, 0.06, (bay0DoorE + bay0End) * 0.5, floorTopY + 0.48, sideSkinZ - side * 0.05, 0, 0, 0, 0.24);

    const bay4Start = aisleStartX + (aisleBayCount - 1) * aisleBayW;
    const bay4DoorW = aisleStartX + (aisleBayCount - 0.5) * aisleBayW - 0.86 - 0.58; // 26.822
    const bay4DoorE = aisleStartX + (aisleBayCount - 0.5) * aisleBayW - 0.86 + 0.58; // 27.982
    const bay4End = crossingStartX;
    pushBox(sandstoneParts, bay4DoorW - bay4Start, 0.96, 0.06, (bay4Start + bay4DoorW) * 0.5, floorTopY + 0.48, sideSkinZ - side * 0.05, 0, 0, 0, 0.24);
    pushBox(sandstoneParts, bay4End - bay4DoorE, 0.96, 0.06, (bay4DoorE + bay4End) * 0.5, floorTopY + 0.48, sideSkinZ - side * 0.05, 0, 0, 0, 0.24);

    pushBox(carvedParts, aisleLen, 0.14, 0.12, aisleStartX + aisleLen * 0.5, 3.38, sideSkinZ - side * 0.06, 0, 0, 0, 0.26);

    // Carved sandstone horizontal Nave string-courses (Bays 1..4 at y = 6.45, leaving Bay-0 Gallery Arch unobstructed)
    const bay1To4Len = aisleLen - aisleBayW;
    pushBox(carvedParts, bay1To4Len, 0.18, 0.22, aisleStartX + aisleBayW + bay1To4Len * 0.5, 6.45, arcadeZ - side * 0.28, 0, 0, 0, 0.26);
    pushBox(carvedParts, aisleLen, 0.18, 0.24, aisleStartX + aisleLen * 0.5, 9.96, arcadeZ - side * 0.28, 0, 0, 0, 0.26);

    for (let i = 0; i < aisleBayCount; i++) {
      const bx = aisleStartX + (i + 0.5) * aisleBayW;
      // Carved stone archivolt framing each pointed Nave arcade bay (Bay 0 taller Gallery Arch)
      const isGalleryBay = i === 0;
      const archMold = createPointedArchMoldGeometry(
        archW - 0.14,
        archW + 0.14,
        (isGalleryBay ? 5.35 : 4.15) - floorTopY,
        (isGalleryBay ? 7.45 : 5.85) - floorTopY,
        0.18,
      );
      carvedParts.push(normalizeAndTransformPart(archMold, bx, floorTopY, arcadeZ - side * 0.24, 0, rotY, 0));
      archMold.dispose();

      // Interior glowing Clerestory stained-glass lancet + interior stone mullion & transom
      const clGlass = createStainedGlassLancetGeometry(1.3, 3.76, 0.68, 0.04, 'westLancet');
      stainedGlassParts.push(normalizeAndTransformPart(clGlass, bx, 10.05, clereSkinZ + side * 0.06, 0, rotY, 0));
      clGlass.dispose();
      pushBox(carvedParts, 0.075, 2.55, 0.1, bx, 11.35, clereSkinZ - side * 0.02, 0, 0, 0, 0.3);
      pushBox(carvedParts, 1.28, 0.075, 0.1, bx, 11.75, clereSkinZ - side * 0.02, 0, 0, 0, 0.3);

      // Side Aisle twin stained-glass lancet transoms + interior mullions + closed sibling doors (interactive side doors stay open!)
      for (const subOff of [-0.86, 0.86]) {
        const ax = bx + subOff;
        const saGlass = createStainedGlassLancetGeometry(1.1, 1.84, 0.08, 0.04, 'aisleQuarry');
        stainedGlassParts.push(normalizeAndTransformPart(saGlass, ax, 3.42, sideSkinZ + side * 0.06, 0, rotY, 0));
        saGlass.dispose();
        pushBox(carvedParts, 0.075, 1.55, 0.09, ax, 4.12, sideSkinZ - side * 0.02, 0, 0, 0, 0.3);
        const isInteractiveSideDoor =
          (i === 0 && subOff > 0) || (i === aisleBayCount - 1 && subOff < 0);
        if ((i < 1 || i > 3) && !isInteractiveSideDoor) {
          pushBox(teakParts, 1.08, 2.98, 0.08, ax, floorTopY + 1.49, sideSkinZ + side * 0.06, 0, 0, 0, 0.32);
        }
      }
      if (i >= 1 && i <= 3) {
        // Folded open teak doors tucked cleanly against outer bay jambs
        pushBox(teakParts, 0.09, 2.85, 0.82, bx - 1.48, 1.82, sideSkinZ - side * 0.42, 0, 0, 0, 0.32);
        pushBox(teakParts, 0.09, 2.85, 0.82, bx + 1.48, 1.82, sideSkinZ - side * 0.42, 0, 0, 0, 0.32);
      }
    }

    // 6 Composite Masonry Nave Piers (nave + aisle faces), plinth bases, carved capitals & vault colonnettes
    for (let i = 0; i <= aisleBayCount; i++) {
      const px = aisleStartX + i * aisleBayW;
      // Stepped stone pier plinth base + shaft wrapping both Nave & Side Aisle sides
      pushBox(carvedParts, 0.86, 0.44, 0.96, px, floorTopY + 0.22, arcadeZ, 0, 0, 0, 0.26);
      pushBox(sandstoneParts, 0.72, 3.68, 0.82, px, floorTopY + 2.28, arcadeZ, 0, 0, 0, 0.24);
      // Moulded stone arcade impost capital (`y = 4.15`)
      pushBox(carvedParts, 0.86, 0.2, 0.94, px, 4.15, arcadeZ, 0, 0, 0, 0.28);
      // Attached stone vault colonnette shaft + corbel + upper capital at vault springing (`y = 10.25`)
      pushCyl(carvedParts, 0.085, 0.085, 6.0, 8, px, 7.22, arcadeZ - side * 0.34);
      pushBox(carvedParts, 0.26, 0.24, 0.24, px, 4.3, arcadeZ - side * 0.32, 0, 0, 0, 0.28);
      pushBox(carvedParts, 0.3, 0.22, 0.26, px, 10.18, arcadeZ - side * 0.32, 0, 0, 0, 0.28);

      // Opposing Side Aisle outer wall pilasters + bases + capitals + Transverse Stone Aisle Arches
      pushBox(carvedParts, 0.48, 0.44, 0.36, px, floorTopY + 0.22, sideSkinZ - side * 0.14, 0, 0, 0, 0.26);
      pushBox(sandstoneParts, 0.38, 4.2, 0.28, px, floorTopY + 2.54, sideSkinZ - side * 0.12, 0, 0, 0, 0.24);
      pushBox(carvedParts, 0.46, 0.18, 0.34, px, 4.76, sideSkinZ - side * 0.13, 0, 0, 0, 0.28);

      // Transverse pointed stone arch spanning across the Side Aisle from Nave pier to Aisle wall pilaster
      const aisleSpanZ = Math.abs(sideSkinZ - arcadeZ) - 0.12;
      const aisleArchCenterZ = (arcadeZ + sideSkinZ) * 0.5;
      const trArchGeo = createPointedArchMoldGeometry(aisleSpanZ - 0.42, aisleSpanZ, 4.76 - floorTopY, 6.18 - floorTopY, 0.24);
      carvedParts.push(normalizeAndTransformPart(trArchGeo, px, floorTopY, aisleArchCenterZ, 0, Math.PI / 2, 0));
      trArchGeo.dispose();

      if (i >= 1 && i <= 4) {
        // Carved teak Station of the Cross frame + gilt icon plate on Nave pier face
        const stX = px;
        const stZ = arcadeZ - side * 0.44;
        pushBox(teakParts, 0.46, 0.62, 0.06, stX, 2.75, stZ, 0, 0, 0, 0.35);
        pushBox(brassParts, 0.34, 0.48, 0.07, stX, 2.75, stZ - side * 0.01, 0, 0, 0, 0.4);
      }
    }

    // West Side-Aisle End Completion (`x = 1.24 .. 2.74`): East tower lining behind `x = 2.72` arch + outer alcove walls & sloped ceiling
    pushBox(creamParts, 0.08, 5.75, 2.52, 2.71, floorTopY + 2.88, side * 4.95, 0, 0, 0, 0.24);
    pushBox(sandstoneParts, 0.1, 0.96, 2.52, 2.73, floorTopY + 0.48, side * 4.95, 0, 0, 0, 0.24);
    const wingW = halfAisleZ - (halfNaveZ + towerW); // 1.46 m
    const wingMidZ = side * (halfNaveZ + towerW + wingW * 0.5);
    pushBox(creamParts, 1.48, 5.75, 0.08, 1.98, floorTopY + 2.88, side * (halfNaveZ + towerW + 0.04), 0, 0, 0, 0.24);
    const wingSkinGeo = createPiercedGothicWallGeometry(
      0.78,
      5.95,
      null,
      0.08,
      [{ kind: 'pointed', cx: 0, y0: 0.02, w: 0.62, springY: 2.35 - floorTopY, apexY: 3.72 - floorTopY }],
      0.24,
    );
    creamParts.push(normalizeAndTransformPart(wingSkinGeo, 1.28, floorTopY, side * 6.54, 0, -Math.PI / 2, 0));
    wingSkinGeo.dispose();
    const wingDoorGeo = createPointedPanelGeometry(0.82, 3.44, 0.57, 0.06, 0.35);
    teakParts.push(normalizeAndTransformPart(wingDoorGeo, 1.18, floorTopY, wingMidZ, 0, -Math.PI / 2, 0));
    wingDoorGeo.dispose();
    pushBox(creamParts, 1.44, 6.05, 0.08, 2.0, floorTopY + 3.025, sideSkinZ, 0, 0, 0, 0.24);
    pushBox(creamParts, 1.48, 0.08, 0.86, 1.98, 6.62, side * 6.54, side * 0.571, 0, 0, 0.24);

    // East Side-Aisle-to-Transept Archway (`x = 31.10`) + Upper Crossing-Gap Interior Cream Wall (`x = 31.79`)
    const sideTransArchWall = createPiercedGothicWallGeometry(
      3.3,
      5.85,
      null,
      0.28,
      [{ kind: 'pointed', cx: 0, y0: 0.0, w: 2.65, springY: 3.9, apexY: 5.35 }],
      0.24,
    );
    creamParts.push(normalizeAndTransformPart(sideTransArchWall, crossingStartX, floorTopY, side * 5.32, 0, Math.PI / 2, 0));
    sideTransArchWall.dispose();
    const sideTransMold = createPointedArchMoldGeometry(2.62, 2.94, 3.9, 5.35, 0.32);
    carvedParts.push(normalizeAndTransformPart(sideTransMold, crossingStartX, floorTopY, side * 5.32, 0, Math.PI / 2, 0));
    sideTransMold.dispose();
    pushBox(creamParts, 0.06, 7.85, 4.18, crossingStartX + 0.69, 10.12, side * 5.54, 0, 0, 0, 0.24);
  }
  naveArcadeGeo.dispose();
  clereSkinGeo.dispose();
  sideAisleSkinGeo.dispose();

  // =========================================================================
  // 2b. 4 COMPOUND CROSSING PIERS & MONUMENTAL POINTED CROSSING ARCHES
  // =========================================================================
  for (const cxPier of [crossingStartX, crossingEndX]) {
    for (const side of [-1, 1]) {
      const czPier = side * halfNaveZ;
      pushBox(carvedParts, 1.18, 0.48, 1.18, cxPier, floorTopY + 0.24, czPier, 0, 0, 0, 0.26);
      pushBox(sandstoneParts, 0.96, 9.6, 0.96, cxPier, floorTopY + 5.26, czPier, 0, 0, 0, 0.24);
      pushBox(carvedParts, 1.12, 0.26, 1.12, cxPier, 10.22, czPier, 0, 0, 0, 0.28);
      for (const [ox, oz] of [
        [-0.44, 0],
        [0.44, 0],
        [0, -0.44],
        [0, 0.44],
      ]) {
        pushCyl(carvedParts, 0.11, 0.11, 9.65, 8, cxPier + ox, floorTopY + 5.2, czPier + oz);
      }
    }
  }
  // West (Nave-to-Crossing) & East (Crossing-to-Chancel) Pointed Crossing Arch Spandrels (`y = floorTopY .. 15.85`)
  const ewCrossArchWall = createPiercedGothicWallGeometry(
    halfNaveZ * 2,
    15.85 - floorTopY,
    null,
    0.58,
    [{ kind: 'pointed', cx: 0, y0: 0.0, w: 5.95, springY: 10.25 - floorTopY, apexY: 14.95 - floorTopY }],
    0.24,
  );
  const ewCrossArchMold = createPointedArchMoldGeometry(5.92, 6.48, 10.25 - floorTopY, 14.95 - floorTopY, 0.66);
  for (const xArch of [crossingStartX, crossingEndX]) {
    creamParts.push(normalizeAndTransformPart(ewCrossArchWall, xArch, floorTopY, 0, 0, Math.PI / 2, 0));
    carvedParts.push(normalizeAndTransformPart(ewCrossArchMold, xArch, floorTopY, 0, 0, Math.PI / 2, 0));
  }
  ewCrossArchWall.dispose();
  ewCrossArchMold.dispose();

  // North & South Crossing-to-Transept Pointed Arch Spandrels (`z = ±3.45`)
  const nsCrossArchWall = createPiercedGothicWallGeometry(
    crossingSpanX - 0.6,
    15.85 - floorTopY,
    null,
    0.54,
    [{ kind: 'pointed', cx: 0, y0: 0.0, w: 9.25, springY: 10.25 - floorTopY, apexY: 14.95 - floorTopY }],
    0.24,
  );
  const nsCrossArchMold = createPointedArchMoldGeometry(9.22, 9.78, 10.25 - floorTopY, 14.95 - floorTopY, 0.62);
  for (const side of [-1, 1]) {
    creamParts.push(normalizeAndTransformPart(nsCrossArchWall, crossingCenterX, floorTopY, side * halfNaveZ, 0, 0, 0));
    carvedParts.push(normalizeAndTransformPart(nsCrossArchMold, crossingCenterX, floorTopY, side * halfNaveZ, 0, 0, 0));
  }
  nsCrossArchWall.dispose();
  nsCrossArchMold.dispose();

  // =========================================================================
  // 2c. WEST NARTHEX WALL, FOLDED DOORS, RAISED ORGAN LOFT & PIPE ORGAN
  // =========================================================================
  const westSkinOpenings: GothicOpeningSpec[] = [
    { kind: 'pointed', cx: 0, y0: 0.0, w: 2.34, springY: 2.65 - floorTopY, apexY: 4.92 - floorTopY },
    { kind: 'pointed', cx: -2.25, y0: 0.0, w: 1.28, springY: 2.35 - floorTopY, apexY: 4.02 - floorTopY },
    { kind: 'pointed', cx: 2.25, y0: 0.0, w: 1.28, springY: 2.35 - floorTopY, apexY: 4.02 - floorTopY },
    { kind: 'pointed', cx: 0, y0: 7.75 - floorTopY, w: 1.42, springY: 12.15 - floorTopY, apexY: 13.95 - floorTopY },
    { kind: 'pointed', cx: -1.72, y0: 7.75 - floorTopY, w: 1.0, springY: 11.15 - floorTopY, apexY: 12.6 - floorTopY },
    { kind: 'pointed', cx: 1.72, y0: 7.75 - floorTopY, w: 1.0, springY: 11.15 - floorTopY, apexY: 12.6 - floorTopY },
  ];
  const westSkinGeo = createPiercedGothicWallGeometry(
    halfNaveZ * 2,
    gableEaveY - floorTopY,
    16.5 - floorTopY,
    0.08,
    westSkinOpenings,
    0.24,
  );
  creamParts.push(normalizeAndTransformPart(westSkinGeo, 0.9, floorTopY, 0, 0, -Math.PI / 2, 0));
  westSkinGeo.dispose();

  // Narthex dressed ashlar dado piers (`floorTopY .. 1.45`) & interior stone mullions/transoms on West tripartite lancets
  for (const dz of [-3.18, -1.4, 1.4, 3.18]) {
    pushBox(sandstoneParts, 0.08, 1.08, 0.36, 0.96, floorTopY + 0.54, dz, 0, 0, 0, 0.24);
  }
  pushBox(carvedParts, 0.22, 0.16, 6.68, 0.96, 7.68, 0, 0, 0, 0, 0.26);
  for (const [wz, ww, wh, wy, wSpr, tiers] of [
    [0, 1.4, 6.1, 7.8, 0.71, 4],
    [-1.72, 0.98, 4.75, 7.8, 0.7, 3],
    [1.72, 0.98, 4.75, 7.8, 0.7, 3],
  ] as const) {
    const wg = createStainedGlassLancetGeometry(ww, wh, 0.72, 0.05, 'westLancet');
    stainedGlassParts.push(normalizeAndTransformPart(wg, 0.84, wy, wz, 0, -Math.PI / 2, 0));
    wg.dispose();
    const mulH = wh * wSpr + 0.12;
    pushBox(carvedParts, 0.1, mulH, 0.075, 0.9, wy + mulH * 0.5, wz, 0, 0, 0, 0.3);
    for (let t = 1; t < tiers; t++) {
      pushBox(carvedParts, 0.1, 0.075, ww + 0.02, 0.9, wy + (t / tiers) * (wh * wSpr), wz, 0, 0, 0, 0.3);
    }
  }
  // (All 3 West Portal openings use interactive hinged doors built in Stage 5 — no static interior backing slabs!)
  // Framed icon/plaque above Narthex Marble Holy Water Stoup (interactive stoup & votive stand built in InteriorProps)
  pushBox(teakParts, 0.06, 0.72, 0.58, 0.98, floorTopY + 1.85, -1.42, 0, 0, 0, 0.32);

  // Raised West Organ Loft Balcony (`y = 5.02 .. 5.26`, open N/S gallery entries `|z| = 2.30 .. 3.40`)
  pushBox(sandstoneParts, 3.0, 0.24, halfNaveZ * 2 - 0.16, 2.42, 5.14, 0, 0, 0, 0, 0.24);
  pushBox(teakParts, 0.2, 0.88, 4.6, 3.84, 5.7, 0, 0, 0, 0, 0.28);
  pushBox(carvedParts, 0.26, 0.14, 4.68, 3.84, 6.18, 0, 0, 0, 0, 0.28);
  for (const lz of [-2.3, 2.3]) {
    pushBox(teakParts, 0.22, 1.04, 0.22, 3.84, 5.78, lz, 0, 0, 0, 0.3);
  }
  for (const lz of [-1.42, 1.42]) {
    pushBox(carvedParts, 0.44, 0.26, 0.44, 3.7, floorTopY + 0.13, lz, 0, 0, 0, 0.26);
    pushCyl(sandstoneParts, 0.17, 0.2, 4.38, 10, 3.7, floorTopY + 2.45, lz);
    pushBox(carvedParts, 0.44, 0.18, 0.44, 3.7, 4.93, lz, 0, 0, 0, 0.28);
  }

  // Open North & South Side-Aisle Walkable Grand Staircases (`x = 12.60 -> 5.60`, `y = 0.38 -> 4.30 -> 5.26`)
  // Rising to upper corner landings (`x = 3.92..5.60`) and bridging through Bay-0 Gallery Arch onto the Organ Loft!
  for (const side of [-1, 1]) {
    const stairZ = side * 4.78;
    const stairInnerZ = side * 4.18;
    const stairOuterZ = side * 5.38;
    const riseTotal = 4.3 - floorTopY; // 3.92m
    const runTotal = 12.6 - 5.6; // 7.0m
    const stepCount = 16;
    const slopeAngle = Math.atan2(riseTotal, runTotal);
    const stringerLen = Math.hypot(runTotal, riseTotal);

    // 16 carved teak treads
    for (let s = 0; s < stepCount; s++) {
      const f = (s + 0.5) / stepCount;
      const sx = 12.6 - f * runTotal;
      const sy = floorTopY + ((s + 1) / stepCount) * riseTotal;
      pushBox(teakParts, 0.46, 0.07, 1.16, sx, sy - 0.035, stairZ, 0, 0, 0, 0.32);
    }
    // Dual teak & carved stringers + sloped brass handrails + wrought-iron balusters
    for (const rz of [stairInnerZ, stairOuterZ]) {
      pushBox(teakParts, stringerLen + 0.2, 0.22, 0.1, 9.1, (floorTopY + 4.3) * 0.5 - 0.1, rz, 0, 0, -slopeAngle, 0.3);
      pushBox(brassParts, stringerLen + 0.2, 0.055, 0.06, 9.1, (floorTopY + 4.3) * 0.5 + 0.88, rz, 0, 0, -slopeAngle, 0.35);
      for (let b = 0; b <= 8; b++) {
        const bf = b / 8;
        const bx = 12.6 - bf * runTotal;
        const by = floorTopY + bf * riseTotal;
        pushCyl(metalParts, 0.022, 0.022, 0.96, 6, bx, by + 0.46, rz);
      }
      // Foot & landing newel posts with gilded finials
      pushBox(teakParts, 0.16, 1.08, 0.16, 12.64, floorTopY + 0.54, rz, 0, 0, 0, 0.32);
      pushBox(brassParts, 0.12, 0.12, 0.12, 12.64, floorTopY + 1.12, rz, 0, 0, 0, 0.35);
    }
    // Slender wrought-iron support stanchions at Bay-1 stair mid-landing (`x = 7.4`) leaving clear passage under stairs
    for (const rz of [stairInnerZ, stairOuterZ]) {
      pushCyl(metalParts, 0.055, 0.065, 2.95, 8, 7.4, floorTopY + 1.47, rz);
    }

    // Upper Corner Landing Slab (`x = 3.92 .. 5.60`, `y = 4.30 m`) + L-turn steps into Organ Loft Bridge (`y = 4.30 -> 5.26 m`)
    pushBox(sandstoneParts, 1.68, 0.18, 1.32, 4.76, 4.21, stairZ, 0, 0, 0, 0.26);
    pushBox(teakParts, 1.68, 0.05, 1.32, 4.76, 4.31, stairZ, 0, 0, 0, 0.32);
    // Landing guard rails on outer (-Z/+Z) and West (`x = 3.96`) edges
    pushBox(teakParts, 1.64, 0.9, 0.08, 4.76, 4.78, stairOuterZ, 0, 0, 0, 0.32);
    pushBox(brassParts, 1.68, 0.06, 0.09, 4.76, 5.24, stairOuterZ, 0, 0, 0, 0.35);
    pushBox(teakParts, 0.08, 0.9, 1.28, 3.96, 4.78, stairZ, 0, 0, 0, 0.32);
    pushBox(brassParts, 0.09, 0.06, 1.32, 3.96, 5.24, stairZ, 0, 0, 0, 0.35);

    // 4 broad L-Turn Steps (`x = 4.74`, width `1.54m`, rising `4.30 -> 5.26m` from `|z| = 4.13` to `3.30`)
    for (let tStep = 0; tStep < 4; tStep++) {
      const f = (tStep + 1) / 4;
      const stepY = 4.3 + f * (5.26 - 4.3);
      const stepZ = side * (4.13 - (tStep + 0.5) * ((4.13 - 3.3) / 4));
      pushBox(teakParts, 1.54, 0.08, 0.24, 4.74, stepY - 0.04, stepZ, 0, 0, 0, 0.32);
    }

    // Cantilevered Organ Loft Gallery Bridge (`x = 3.88 .. 5.52`, `|z| = 2.66 .. 3.38`, `y = 5.26m`)
    pushBox(sandstoneParts, 1.64, 0.18, 0.78, 4.7, 5.17, side * 3.02, 0, 0, 0, 0.26);
    pushBox(teakParts, 0.08, 0.9, 0.78, 5.48, 5.72, side * 3.02, 0, 0, 0, 0.32);
    pushBox(brassParts, 0.09, 0.06, 0.82, 5.48, 6.18, side * 3.02, 0, 0, 0, 0.35);
    pushBox(teakParts, 1.62, 0.9, 0.08, 4.7, 5.72, side * 2.66, 0, 0, 0, 0.32);
    pushBox(brassParts, 1.64, 0.06, 0.09, 4.7, 6.18, side * 2.66, 0, 0, 0, 0.35);
  }
  // Interactive Pipe Organ Case, Brass Pipe Ranks & Two-Manual Console built in Stage 8 InteriorProps

  // =========================================================================
  // 2d. NORTH & SOUTH TRANSEPT INTERIORS, PIERCED RETURN WALLS & SIDE SHRINES
  // =========================================================================
  const transeptSkinOpenings: GothicOpeningSpec[] = [
    { kind: 'pointed', cx: -3.15, y0: 0.75, w: 0.82, springY: 2.35, apexY: 3.1 },
    { kind: 'pointed', cx: -1.05, y0: 0.75, w: 0.82, springY: 2.35, apexY: 3.1 },
    { kind: 'pointed', cx: 1.05, y0: 0.75, w: 0.82, springY: 2.35, apexY: 3.1 },
    { kind: 'pointed', cx: 3.15, y0: 0.75, w: 0.82, springY: 2.35, apexY: 3.1 },
    { kind: 'circle', cx: 0, y0: 5.45, w: 2.1, radius: 1.05 },
    { kind: 'pointed', cx: 0, y0: 7.9, w: 1.48, springY: 12.1, apexY: 13.8 },
    { kind: 'pointed', cx: -1.78, y0: 7.9, w: 1.05, springY: 11.1, apexY: 12.5 },
    { kind: 'pointed', cx: 1.78, y0: 7.9, w: 1.05, springY: 11.1, apexY: 12.5 },
  ];
  const trSkinGeo = createPiercedGothicWallGeometry(
    crossingSpanX - 0.65,
    gableEaveY - floorTopY,
    16.4 - floorTopY,
    0.08,
    transeptSkinOpenings,
    0.24,
  );
  for (const [endZ, side] of [
    [northEndZ, -1],
    [southEndZ, 1],
  ] as const) {
    const innerZ = endZ - side * 0.82;
    const tRotY = side < 0 ? Math.PI : 0;
    creamParts.push(normalizeAndTransformPart(trSkinGeo, crossingCenterX, floorTopY, innerZ, 0, tRotY, 0));
    pushBox(sandstoneParts, crossingSpanX - 0.7, 0.74, 0.08, crossingCenterX, floorTopY + 0.37, innerZ - side * 0.05, 0, 0, 0, 0.24);
    pushBox(carvedParts, 7.6, 0.14, 0.18, crossingCenterX, 1.08, innerZ - side * 0.06, 0, 0, 0, 0.26);
    pushBox(carvedParts, 5.4, 0.16, 0.2, crossingCenterX, 8.22, innerZ - side * 0.06, 0, 0, 0, 0.26);

    const roseG = createStainedGlassRoseGeometry(1.02, 0.06, 'rose12');
    stainedGlassParts.push(
      normalizeAndTransformPart(roseG, crossingCenterX, 5.45 + floorTopY, innerZ + side * 0.06, 0, side < 0 ? 0 : Math.PI, 0),
    );
    roseG.dispose();
    const interiorRoseTraceryGeo = createGothicRoseTraceryGeometry(1.04, 0.14, 12, 0.34);
    carvedParts.push(
      normalizeAndTransformPart(
        interiorRoseTraceryGeo,
        crossingCenterX,
        5.45 + floorTopY,
        innerZ - side * 0.02,
        0,
        side < 0 ? 0 : Math.PI,
        0,
      ),
    );
    interiorRoseTraceryGeo.dispose();
    for (const ax of [-3.15, -1.05, 1.05, 3.15]) {
      const ag = createStainedGlassLancetGeometry(0.8, 2.3, 0.68, 0.06, 'transeptLancet');
      stainedGlassParts.push(normalizeAndTransformPart(ag, crossingCenterX + ax, 1.15, innerZ + side * 0.04, 0, tRotY, 0));
      ag.dispose();
    }
    for (const [lx, lw, lh, lSpr, tiers] of [
      [0, 1.44, 5.85, 0.71, 4],
      [-1.78, 1.0, 4.55, 0.7, 3],
      [1.78, 1.0, 4.55, 0.7, 3],
    ] as const) {
      const lg = createStainedGlassLancetGeometry(lw, lh, 0.72, 0.06, 'transeptLancet');
      stainedGlassParts.push(normalizeAndTransformPart(lg, crossingCenterX + lx, 8.3, innerZ + side * 0.04, 0, tRotY, 0));
      lg.dispose();
      const mulH = lh * lSpr + 0.1;
      pushBox(carvedParts, 0.075, mulH, 0.1, crossingCenterX + lx, 8.3 + mulH * 0.5, innerZ - side * 0.02, 0, 0, 0, 0.3);
      for (let t = 1; t < tiers; t++) {
        pushBox(carvedParts, lw, 0.075, 0.1, crossingCenterX + lx, 8.3 + (t / tiers) * (lh * lSpr), innerZ - side * 0.02, 0, 0, 0, 0.3);
      }
    }

    // Pierced interior cream lining, stained glass & stone mullions along Transept side return walls (synced to exterior wingReturnWallGeo)
    const wStartZ = side * halfAisleZ;
    const wEndZ = endZ - side * 0.78;
    const wLen = Math.abs(wEndZ - wStartZ);
    const wMidZ = (wStartZ + wEndZ) * 0.5;
    const extWingMidZ = side * (halfAisleZ + (Math.abs(endZ) - halfAisleZ) * 0.5);
    const wWinOff = extWingMidZ - wMidZ;
    for (const [wx, wRotY, wWinCx, wOutX] of [
      [crossingStartX + 0.68, -Math.PI / 2, wWinOff, -0.06],
      [crossingEndX - 0.68, Math.PI / 2, -wWinOff, 0.06],
    ] as const) {
      const trSideGeo = createPiercedGothicWallGeometry(
        wLen,
        14.02,
        null,
        0.1,
        [{ kind: 'pointed', cx: wWinCx, y0: 8.85 - floorTopY, w: 1.24, springY: 11.95 - floorTopY, apexY: 13.6 - floorTopY }],
        0.24,
      );
      creamParts.push(normalizeAndTransformPart(trSideGeo, wx, floorTopY, wMidZ, 0, wRotY, 0));
      trSideGeo.dispose();
      const sGlass = createStainedGlassLancetGeometry(1.22, 4.72, 0.65, 0.05, 'transeptLancet');
      stainedGlassParts.push(normalizeAndTransformPart(sGlass, wx + wOutX, 8.85, extWingMidZ, 0, wRotY, 0));
      sGlass.dispose();
      pushBox(carvedParts, 0.1, 3.05, 0.075, wx - wOutX * 0.5, 10.4, extWingMidZ, 0, 0, 0, 0.3);
      pushBox(carvedParts, 0.18, 0.14, 1.44, wx - wOutX * 0.5, 8.8, extWingMidZ, 0, 0, 0, 0.26);
    }

    // Seal East Transept interior wall cleanly against exterior eastCrossGap (`x = 41.21`) + framed side devotional altar
    pushBox(creamParts, 0.06, 13.65, 3.85, crossingEndX - 0.69, 7.22, side * 5.72, 0, 0, 0, 0.24);
    pushBox(sandstoneParts, 0.08, 1.05, 3.85, crossingEndX - 0.71, floorTopY + 0.52, side * 5.72, 0, 0, 0, 0.24);
    // Restrained Transept side altar & pointed stone niche frame (`z = ±5.68`)
    const sideAltarX = crossingEndX - 1.15;
    const sideAltarZ = side * 5.68;
    pushBox(teakParts, 0.74, 0.96, 1.85, sideAltarX, floorTopY + 0.48, sideAltarZ, 0, 0, 0, 0.3);
    pushBox(marbleParts, 0.84, 0.1, 1.98, sideAltarX, floorTopY + 1.01, sideAltarZ, 0, 0, 0, 0.28);
    const sideAltarArch = createPointedArchMoldGeometry(1.42, 1.68, 2.25, 3.05, 0.16);
    carvedParts.push(normalizeAndTransformPart(sideAltarArch, crossingEndX - 0.78, floorTopY + 1.06, sideAltarZ, 0, -Math.PI / 2, 0));
    sideAltarArch.dispose();
  }
  trSkinGeo.dispose();

  // =========================================================================
  // 3. QUADRIPARTITE RIBBED GOTHIC VAULTED CEILING (SEALED BELOW EXTERIOR ROOFS)
  // =========================================================================
  // West Narthex Vault Bay (`x = 0.90 .. 2.72`)
  buildQuadripartiteVaultBay(
    1.81,
    0,
    1.82,
    halfNaveZ * 2 - 0.2,
    10.25,
    15.45,
    14.15,
    16.25,
    darkBlueParts,
    lightBlueParts,
    carvedParts,
    brassParts,
    boxProto,
    normalizeAndTransformPart,
  );
  // 5 Central Nave Quadripartite Vault Bays (`x = 2.72 .. 31.10`)
  for (let i = 0; i < aisleBayCount; i++) {
    const bx = aisleStartX + (i + 0.5) * aisleBayW;
    buildQuadripartiteVaultBay(
      bx,
      0,
      aisleBayW,
      halfNaveZ * 2 - 0.2,
      10.25,
      15.45,
      14.15,
      16.25,
      darkBlueParts,
      lightBlueParts,
      carvedParts,
      brassParts,
      boxProto,
      normalizeAndTransformPart,
    );
  }
  // Central Crossing Vault Bay (`x = 31.10 .. 41.90`, `z = -3.35 .. +3.35`)
  buildQuadripartiteVaultBay(
    crossingCenterX,
    0,
    crossingSpanX - 0.3,
    halfNaveZ * 2 - 0.2,
    10.25,
    15.45,
    15.45,
    16.55,
    darkBlueParts,
    lightBlueParts,
    carvedParts,
    brassParts,
    boxProto,
    normalizeAndTransformPart,
    true,
  );
  // North & South Transept Vault Bays sealed flush to N/S end gables (`-11.20` N, `+12.33` S)
  buildQuadripartiteVaultBay(
    crossingCenterX,
    -7.325,
    crossingSpanX - 1.36,
    7.75,
    10.25,
    14.05,
    15.45,
    16.25,
    darkBlueParts,
    lightBlueParts,
    carvedParts,
    brassParts,
    boxProto,
    normalizeAndTransformPart,
    true,
  );
  buildQuadripartiteVaultBay(
    crossingCenterX,
    7.89,
    crossingSpanX - 1.36,
    8.88,
    10.25,
    14.05,
    15.45,
    16.25,
    darkBlueParts,
    lightBlueParts,
    carvedParts,
    brassParts,
    boxProto,
    normalizeAndTransformPart,
    true,
  );
  // Straight Choir Vault Bay (`x = 41.90 .. 44.10`)
  buildQuadripartiteVaultBay(
    43.0,
    0,
    2.2,
    halfNaveZ * 2 - 0.2,
    10.25,
    15.45,
    14.15,
    16.15,
    darkBlueParts,
    lightBlueParts,
    carvedParts,
    brassParts,
    boxProto,
    normalizeAndTransformPart,
  );

  // Polygonal East Apse Rib-Fan Vault (`x = 44.08 .. 46.72`) matching 3-faceted Sanctuary apse cleanly
  const apseApexX = 44.12;
  const apseApexY = 16.15;
  const apseFacets: Array<[number, number, number, number]> = [
    [44.08, -3.62, 46.72, -1.78],
    [46.72, -1.78, 46.72, 1.78],
    [46.72, 1.78, 44.08, 3.62],
  ];
  for (const [ax, az, bx, bz] of apseFacets) {
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const ySpring = 10.25;
    const yWallPeak = 13.75;
    const segs = 4;
    const vRings = 4;
    const dV: number[] = [];
    const dU: number[] = [];
    const lV: number[] = [];
    const lU: number[] = [];
    const evalFacet = (u: number, v: number): [number, number, number] => {
      const t = u <= 0.5 ? u * 2 : (1 - u) * 2;
      const sx = u <= 0.5 ? ax : bx;
      const sz = u <= 0.5 ? az : bz;
      const arc = Math.sin((t * Math.PI) / 2);
      const ex = sx + (mx - sx) * t;
      const ez = sz + (mz - sz) * t;
      const ey = ySpring + (yWallPeak - ySpring) * arc;
      const lift = Math.sin((v * Math.PI) * 0.5);
      return [
        ex + (apseApexX - ex) * v,
        ey + (apseApexY - ey) * lift + Math.sin(v * Math.PI) * 0.14,
        ez * (1 - v),
      ];
    };
    const pushTri = (verts: number[], uvs: number[], p0: [number, number, number], p1: [number, number, number], p2: [number, number, number]) => {
      verts.push(...p0, ...p1, ...p2);
      uvs.push(p0[0] * 0.25 + p0[2] * 0.25, p0[1] * 0.25, p1[0] * 0.25 + p1[2] * 0.25, p1[1] * 0.25, p2[0] * 0.25 + p2[2] * 0.25, p2[1] * 0.25);
    };
    for (let iv = 0; iv < vRings; iv++) {
      const v0 = iv / vRings;
      const v1 = (iv + 1) / vRings;
      const isLight = iv >= 2;
      const tv = isLight ? lV : dV;
      const tu = isLight ? lU : dU;
      for (let iu = 0; iu < segs; iu++) {
        const u0 = iu / segs;
        const u1 = (iu + 1) / segs;
        const q00 = evalFacet(u0, v0);
        const q10 = evalFacet(u1, v0);
        const q01 = evalFacet(u0, v1);
        const q11 = evalFacet(u1, v1);
        pushTri(tv, tu, q00, q01, q11);
        pushTri(tv, tu, q00, q11, q10);
      }
    }
    if (dV.length > 0) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(dV, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(dU, 2));
      g.computeVertexNormals();
      darkBlueParts.push(g);
    }
    if (lV.length > 0) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(lV, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(lU, 2));
      g.computeVertexNormals();
      lightBlueParts.push(g);
    }
    for (let s = 0; s < 4; s++) {
      const p0 = evalFacet(0, s / 4);
      const p1 = evalFacet(0, (s + 1) / 4);
      const rdx = p1[0] - p0[0];
      const rdy = p1[1] - p0[1];
      const rdz = p1[2] - p0[2];
      const rLen = Math.max(1e-4, Math.hypot(rdx, rdy, rdz));
      const ry = Math.atan2(rdx, rdz);
      const rx = -Math.asin(Math.max(-1, Math.min(1, rdy / rLen)));
      carvedParts.push(
        normalizeAndTransformPart(
          boxProto,
          (p0[0] + p1[0]) * 0.5,
          (p0[1] + p1[1]) * 0.5 - 0.04,
          (p0[2] + p1[2]) * 0.5,
          rx,
          ry,
          0,
          0.14,
          0.16,
          rLen + 0.06,
        ),
      );
    }
  }

  // North & South Side Aisle Vaults (5 bays `x = 2.72 .. 31.10`, strictly tucked below exterior lean-to roofs y <= 6.84m)
  for (const side of [-1, 1]) {
    for (let i = 0; i < aisleBayCount; i++) {
      const bx = aisleStartX + (i + 0.5) * aisleBayW;
      buildQuadripartiteVaultBay(
        bx,
        side * 5.3,
        aisleBayW,
        3.1,
        4.8,
        6.25,
        5.95,
        6.85,
        darkBlueParts,
        lightBlueParts,
        carvedParts,
        brassParts,
        boxProto,
        normalizeAndTransformPart,
        i === aisleBayCount - 1,
      );
    }
  }

  // =========================================================================
  // 4. EAST CHOIR / SANCTUARY, 3-ARCH REREDOS, HIGH ALTAR & BISHOP'S CATHEDRA
  // =========================================================================
  // Upper Choir inner cream-plaster polygonal lining + glowing stained glass lancets + mullions (y = 6.0 .. 14.2)
  const choirInnerPoly: LocalPoint2D[] = [
    { x: crossingEndX - 0.1, z: -3.64 },
    { x: 44.08, z: -3.64 },
    { x: 46.72, z: -1.78 },
    { x: 46.72, z: 1.78 },
    { x: 44.08, z: 3.64 },
    { x: crossingEndX - 0.1, z: 3.64 },
  ];
  for (let i = 0; i < choirInnerPoly.length - 1; i++) {
    const a = choirInnerPoly[i];
    const bPt = choirInnerPoly[i + 1];
    const dx = bPt.x - a.x;
    const dz = bPt.z - a.z;
    const segLen = Math.hypot(dx, dz);
    const nx = dz / segLen;
    const nz = -dx / segLen;
    const mx = (a.x + bPt.x) * 0.5;
    const mz = (a.z + bPt.z) * 0.5;
    const segRotY = Math.atan2(nx, nz);
    const wallPanel = createPiercedGothicWallGeometry(
      segLen + 0.12,
      8.2,
      null,
      0.08,
      [{ kind: 'pointed', cx: 0, y0: 2.2, w: 1.24, springY: 5.45, apexY: 7.1 }],
      0.24,
    );
    creamParts.push(normalizeAndTransformPart(wallPanel, mx, 6.0, mz, 0, segRotY, 0));
    wallPanel.dispose();
    const cGlass = createStainedGlassLancetGeometry(1.24, 4.9, 0.66, 0.03, 'apseLancet');
    stainedGlassParts.push(normalizeAndTransformPart(cGlass, mx + nx * 0.06, 8.2, mz + nz * 0.06, 0, segRotY, 0));
    cGlass.dispose();
    // Carved stone vertical mullion, horizontal transom & sill inside each Chancel/Apse lancet
    pushBox(carvedParts, 0.075, 3.35, 0.1, mx + nx * 0.01, 9.88, mz + nz * 0.01, 0, segRotY, 0, 0.3);
    pushBox(carvedParts, 1.24, 0.075, 0.1, mx + nx * 0.01, 10.2, mz + nz * 0.01, 0, segRotY, 0, 0.3);
    pushBox(carvedParts, 1.48, 0.14, 0.2, mx - nx * 0.04, 8.14, mz - nz * 0.04, 0, segRotY, 0, 0.26);
    pushCyl(carvedParts, 0.08, 0.08, 10.2, 8, bPt.x - nx * 0.05, 5.8, bPt.z - nz * 0.05);
  }

  // Lower Sanctuary 3-Arch Reredos Backdrop Wall (`x = 45.25, y = 0.86 .. 6.25, z = -3.85 .. +3.85`)
  const reredosX = 45.25;
  pushBox(sandstoneParts, 0.45, 1.48, 7.6, reredosX + 0.1, sanctY + 0.74, 0, 0, 0, 0, 0.24);
  pushBox(creamParts, 0.42, 4.15, 7.6, reredosX + 0.14, sanctY + 3.45, 0, 0, 0, 0, 0.24);
  pushBox(carvedParts, 0.56, 0.2, 7.75, reredosX + 0.08, 6.22, 0, 0, 0, 0, 0.26);
  // North Sanctuary return wall solid; South return wall pierced around the 1.62m arched Sacristy passage (`x = 42.34 .. 43.96`)
  pushBox(sandstoneParts, 3.6, 1.48, 0.36, 43.6, sanctY + 0.74, -3.82, 0, 0, 0, 0.24);
  pushBox(creamParts, 3.6, 4.15, 0.32, 43.6, sanctY + 3.45, -3.82, 0, 0, 0, 0.24);
  pushBox(carvedParts, 3.65, 0.18, 0.4, 43.6, 6.22, -3.82, 0, 0, 0, 0.26);

  const southReredosWall = createPiercedGothicWallGeometry(
    3.6,
    5.4,
    null,
    0.34,
    [{ kind: 'pointed', cx: 43.15 - 43.6, y0: 0.0, w: 1.62, springY: 2.15 - (floorTopY - 0.02), apexY: 2.95 - (floorTopY - 0.02) }],
    0.24,
  );
  creamParts.push(normalizeAndTransformPart(southReredosWall, 43.6, floorTopY, 3.82, 0, 0, 0));
  southReredosWall.dispose();
  pushBox(carvedParts, 3.65, 0.18, 0.4, 43.6, 6.22, 3.82, 0, 0, 0, 0.26);

  // 3 Marble Transition Steps linking Sacristy corridor (`floorTopY = 0.38`) up to Sanctuary (`sanctY = 0.86`) at `x = 43.15`
  for (let s = 0; s < 3; s++) {
    const stepH = (s + 1) * 0.16;
    const stepZ = 4.65 - s * 0.3;
    pushBox(marbleParts, 1.58, stepH, 0.34, 43.15, floorTopY + stepH * 0.5, stepZ, 0, 0, 0, 0.28);
  }

  // East Sacristy / Ambulatory Interior Finish (cream lining on N/S/W Sanctuary walls + vestment table + sconce)
  pushBox(creamParts, 6.6, 5.2, 0.08, 44.8, floorTopY + 2.6, -6.45, 0, 0, 0, 0.24);
  pushBox(creamParts, 7.2, 5.2, 0.08, 45.2, floorTopY + 2.6, 7.05, 0, 0, 0, 0.24);
  pushBox(teakParts, 0.72, 0.88, 1.85, 47.05, floorTopY + 0.44, 0.65, 0, 0, 0, 0.32);
  pushBox(marbleParts, 0.8, 0.07, 1.94, 47.05, floorTopY + 0.91, 0.65, 0, 0, 0, 0.28);
  pushBox(brassParts, 0.2, 0.06, 0.06, 48.55, floorTopY + 2.15, 4.15, 0, 0, 0, 0.35);
  const sacristyGlobe = new THREE.SphereGeometry(0.11, 8, 6);
  sanctuaryGlowParts.push(normalizeAndTransformPart(sacristyGlobe, 48.46, floorTopY + 2.26, 4.15));
  sacristyGlobe.dispose();
  const sacristyLight = new THREE.PointLight(0xffd9a0, 7.5, 16, 1.7);
  sacristyLight.position.set(46.8, 3.6, 4.4);
  sacristyLight.castShadow = false;
  sacristyLight.name = 'st_patricks_interior_sacristy_light';
  interiorGrp.add(sacristyLight);

  // 3 Tall Pointed Reredos Artwork Panels (Left: Coat of Arms, Center: Calvary Sky, Right: Emerald Shamrock)
  const makeReredosAtlasPanel = (w: number, h: number, u0: number, u1: number): THREE.BufferGeometry => {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.getAttribute('uv');
    if (uv) {
      for (let i = 0; i < uv.count; i++) {
        uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
      }
      uv.needsUpdate = true;
    }
    return geo;
  };
  for (const [name, zPos, pW, pH, u0, u1, moldApex] of [
    ['left_coat_of_arms', -2.42, 1.85, 3.45, 0.0, 0.333, 3.65],
    ['center_calvary_scene', 0, 2.25, 3.85, 0.334, 0.666, 4.1],
    ['right_shamrock', 2.42, 1.85, 3.45, 0.667, 1.0, 3.65],
  ] as const) {
    const pGeo = trackGeo(makeReredosAtlasPanel(pW, pH, u0, u1));
    const pMesh = makeMesh(pGeo, materials.cathedralHighAltarArt, `st_patricks_reredos_${name}`, false);
    pMesh.rotation.y = -Math.PI / 2;
    pMesh.position.set(reredosX - 0.14, sanctY + 1.52 + pH * 0.5, zPos);
    interiorGrp.add(pMesh);

    const archFrame = createPointedArchMoldGeometry(pW, pW + 0.28, pH * 0.62, moldApex, 0.16);
    carvedParts.push(normalizeAndTransformPart(archFrame, reredosX - 0.18, sanctY + 1.48, zPos, 0, -Math.PI / 2, 0));
    archFrame.dispose();
  }

  // Raised Calvary Crucifix & Virgin Mary / St. John statues centered in front of Calvary mural
  const calvX = reredosX - 0.38;
  const calvY = sanctY + 1.5;
  pushBox(teakParts, 0.14, 2.45, 0.22, calvX, calvY + 1.65, 0, 0, 0, 0, 0.32);
  pushBox(teakParts, 0.14, 0.22, 1.38, calvX, calvY + 2.28, 0, 0, 0, 0, 0.32);
  pushBox(marbleParts, 0.09, 0.92, 0.16, calvX - 0.06, calvY + 1.85, 0, 0, 0, 0, 0.3);
  pushBox(marbleParts, 0.08, 0.12, 0.98, calvX - 0.06, calvY + 2.22, 0, 0, 0, 0, 0.3);
  const haloRing = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10);
  haloRing.rotateZ(Math.PI / 2);
  marbleParts.push(normalizeAndTransformPart(haloRing, calvX - 0.07, calvY + 2.42, 0));
  haloRing.dispose();

  const maryRobe = makeMesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.22, 1.15, 8)), materials.cathedralVaultBlue, 'st_patricks_calvary_mary', false);
  maryRobe.position.set(calvX - 0.12, calvY + 0.72, -0.58);
  const johnRobe = makeMesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.22, 1.15, 8)), materials.cathedralCrimsonRoof, 'st_patricks_calvary_john', false);
  johnRobe.position.set(calvX - 0.12, calvY + 0.72, 0.58);
  interiorGrp.add(maryRobe, johnRobe);
  pushCyl(marbleParts, 0.11, 0.12, 0.26, 8, calvX - 0.12, calvY + 1.4, -0.58);
  pushCyl(marbleParts, 0.11, 0.12, 0.26, 8, calvX - 0.12, calvY + 1.4, 0.58);

  // High Altar Table (`x = 43.35`, marble mensa + teak body + carved stone frontal arches + brass candlesticks & tabernacle)
  const altarX = 43.35;
  pushBox(marbleParts, 1.12, 0.12, 3.25, altarX, sanctY + 0.96, 0, 0, 0, 0, 0.28);
  pushBox(teakParts, 0.94, 0.88, 3.05, altarX, sanctY + 0.44, 0, 0, 0, 0, 0.28);
  const altarFrontal = makeMesh(trackGeo(createBoxGeometryWorldUV(0.06, 0.86, 2.85, 0.3)), materials.empressParkMastGreen, 'st_patricks_high_altar_frontal', false);
  altarFrontal.position.set(altarX - 0.48, sanctY + 0.48, 0);
  interiorGrp.add(altarFrontal);
  for (const az of [-0.92, 0, 0.92]) {
    const aM = createPointedArchMoldGeometry(0.72, 0.84, 0.48, 0.74, 0.08);
    carvedParts.push(normalizeAndTransformPart(aM, altarX - 0.5, sanctY + 0.04, az, 0, -Math.PI / 2, 0));
    aM.dispose();
  }
  pushBox(brassParts, 0.46, 0.52, 0.52, reredosX - 0.38, sanctY + 1.24, 0, 0, 0, 0, 0.35);

  // Bishop's Cathedra (`x = 42.1, z = -2.65`), Teak Ambo/Lectern (`x = 40.75, z = -2.25`), Sacred Heart Shrine
  pushBox(teakParts, 0.68, 0.5, 0.76, 42.1, sanctY + 0.25, -2.65, 0, 0, 0, 0.32);
  pushBox(teakParts, 0.12, 1.65, 0.76, 42.38, sanctY + 1.2, -2.65, 0, 0, 0, 0.32);
  pushBox(carvedParts, 0.14, 0.42, 0.62, 42.34, sanctY + 2.15, -2.65, 0, 0, 0, 0.35);

  pushBox(teakParts, 0.76, 1.25, 0.88, 40.75, sanctY + 0.62, -2.25, 0, 0, 0, 0.3);
  pushBox(marbleParts, 0.56, 0.08, 0.68, 40.75, sanctY + 1.28, -2.25, 0, 0, 0.22, 0.3);

  // Sacred Heart Statue beside North Crossing pier (`x = 32.02, z = -3.02` — clear of 31.1±0.59 pier plinth)
  pushBox(sandstoneParts, 0.58, 1.22, 0.58, 32.02, floorTopY + 0.61, -3.02, 0, 0, 0, 0.26);
  const shRobe = makeMesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.2, 1.12, 8)), materials.cathedralCrimsonRoof, 'st_patricks_sacred_heart_statue', false);
  shRobe.position.set(32.02, floorTopY + 1.78, -3.02);
  interiorGrp.add(shRobe);
  pushCyl(marbleParts, 0.1, 0.11, 0.24, 8, 32.02, floorTopY + 2.44, -3.02);

  // =========================================================================
  // 5. NON-INTERSECTING DARK TEAK PEWS, CHANDELIERS, CEILING FANS & LIGHTING
  // =========================================================================
  // 15 closely spaced pew rows (`x = 6.2 .. 23.0`), clearing Narthex, Crossing, piers (`±3.01`), and central aisle (`±0.96`)
  for (let row = 0; row < 15; row++) {
    const px = 6.2 + row * 1.2;
    for (const side of [-1, 1]) {
      const pz = side * 2.0; // spans ±1.06 .. ±2.94 (1.88m width) cleanly inside Nave arcade!
      pushBox(teakParts, 0.48, 0.07, 1.88, px, floorTopY + 0.45, pz, 0, 0, 0, 0.32);
      pushBox(teakParts, 0.07, 0.58, 1.88, px - 0.23, floorTopY + 0.72, pz, 0, 0, -0.06, 0.32);
      pushBox(teakParts, 0.52, 0.96, 0.07, px, floorTopY + 0.48, pz - 0.91, 0, 0, 0, 0.32);
      pushBox(teakParts, 0.52, 0.96, 0.07, px, floorTopY + 0.48, pz + 0.91, 0, 0, 0, 0.32);
      pushBox(teakParts, 0.36, 0.42, 0.06, px, floorTopY + 0.21, pz, 0, 0, 0, 0.32);
      pushBox(teakParts, 0.12, 0.07, 1.74, px + 0.3, floorTopY + 0.1, pz, 0, 0, 0, 0.32);
    }
  }

  // 6 Circular-Ring Brass Chandeliers down the Central Nave & Crossing
  for (const cx of [6.8, 12.2, 17.6, 23.0, 28.4, 36.5]) {
    const chY = 10.6;
    pushCyl(brassParts, 0.03, 0.03, 5.2, 6, cx, chY + 2.6, 0);
    const ring = new THREE.TorusGeometry(0.88, 0.045, 6, 16);
    ring.rotateX(Math.PI / 2);
    brassParts.push(normalizeAndTransformPart(ring, cx, chY, 0));
    ring.dispose();
    for (let g = 0; g < 6; g++) {
      const ang = (g / 6) * Math.PI * 2;
      const gx = cx + Math.cos(ang) * 0.88;
      const gz = Math.sin(ang) * 0.88;
      const globe = new THREE.SphereGeometry(0.11, 8, 6);
      chandelierGlowParts.push(normalizeAndTransformPart(globe, gx, chY + 0.12, gz));
      globe.dispose();
    }
  }

  // Brass Sanctuary Wall Sconces flanking the Calvary Reredos (`x = 44.72, z = ±2.95`)
  for (const side of [-1, 1]) {
    const sz = side * 2.95;
    pushBox(brassParts, 0.24, 0.06, 0.06, 44.95, sanctY + 2.35, sz, 0, 0, 0, 0.35);
    const globe = new THREE.SphereGeometry(0.12, 8, 6);
    sanctuaryGlowParts.push(normalizeAndTransformPart(globe, 44.82, sanctY + 2.48, sz));
    globe.dispose();
  }

  // 8 Heritage Ceiling Fans along Nave Arcade bays
  for (const fx of [8.2, 13.8, 19.4, 25.0]) {
    for (const side of [-1, 1]) {
      const fz = side * 2.45;
      pushCyl(metalParts, 0.03, 0.03, 1.45, 6, fx, 10.1, fz);
      pushCyl(metalParts, 0.14, 0.14, 0.12, 8, fx, 9.35, fz);
      for (let b = 0; b < 3; b++) {
        pushBox(metalParts, 0.92, 0.025, 0.11, fx, 9.35, fz, 0, (b * Math.PI) / 3 + 0.4, 0, 0.4);
      }
    }
  }

  // Dedicated emissive materials so Nave chandeliers & Sanctuary lamps toggle independently
  const naveChandelierMat = new THREE.MeshStandardMaterial({
    color: '#ffe8b5',
    emissive: new THREE.Color('#ffba52'),
    emissiveIntensity: 1.9,
    roughness: 0.24,
    metalness: 0.05,
  });
  const sanctuaryLampMat = new THREE.MeshStandardMaterial({
    color: '#ffe8b5',
    emissive: new THREE.Color('#ffc166'),
    emissiveIntensity: 1.95,
    roughness: 0.24,
    metalness: 0.05,
  });

  // Flush merged interior geometry batches
  const flushInt = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string, cast: boolean = false) => {
    const merged = mergeNormalizedParts(parts, trackGeo);
    if (merged) interiorGrp.add(makeMesh(merged, mat, name, cast));
  };
  flushInt(sandstoneParts, materials.cathedralGoldenSandstone, 'st_patricks_interior_sandstone', false);
  flushInt(carvedParts, materials.cathedralCarvedSandstone, 'st_patricks_interior_carved_stone', false);
  flushInt(creamParts, materials.cathedralVaultCream, 'st_patricks_interior_cream_walls', false);
  flushInt(darkBlueParts, materials.cathedralVaultBlue, 'st_patricks_interior_blue_vaults', false);
  flushInt(lightBlueParts, materials.cathedralVaultLightBlue, 'st_patricks_interior_sky_vaults', false);
  flushInt(brassParts, materials.cathedralGildedTrim, 'st_patricks_interior_gilded_trim', false);
  flushInt(teakParts, materials.cathedralDarkTeak, 'st_patricks_interior_teak_pews', false);
  flushInt(marbleParts, materials.cathedralMarblePodium, 'st_patricks_interior_marble_trim', false);
  flushInt(stainedGlassParts, materials.cathedralInteriorGlass, 'st_patricks_interior_stained_glass', false);
  flushInt(chandelierGlowParts, naveChandelierMat, 'st_patricks_interior_chandelier_globes', false);
  flushInt(sanctuaryGlowParts, sanctuaryLampMat, 'st_patricks_interior_sanctuary_sconces', false);
  flushInt(metalParts, materials.wroughtIron, 'st_patricks_interior_metal_fans', false);

  // Two unshadowed warm interior PointLights contained safely inside Nave & Sanctuary bounds (no outdoor glow bleed)
  const naveLight = new THREE.PointLight(0xffd9a0, 14.5, 32, 1.8);
  naveLight.position.set(17.0, 8.8, 0);
  naveLight.castShadow = false;
  naveLight.name = 'st_patricks_interior_nave_light';

  const sanctLight = new THREE.PointLight(0xffe0b2, 16.5, 28, 1.8);
  sanctLight.position.set(41.8, 7.6, 0);
  sanctLight.castShadow = false;
  sanctLight.name = 'st_patricks_interior_sanctuary_light';

  interiorGrp.add(naveLight, sanctLight);

  const interiorProps = buildStPatricksInteriorProps({
    heritageMats: materials,
    floorTopY,
    sanctY,
    altarX,
    crossingEndX,
    naveLight,
    sanctLight,
    naveChandelierMat,
    sanctuaryLampMat,
    toWorld,
  });
  interiorGrp.add(interiorProps.group);
  for (const g of interiorProps.geometries) {
    trackGeo(g);
  }

  boxProto.dispose();

  return {
    interiorRig: interiorProps.rig,
    extraMaterials: [naveChandelierMat, sanctuaryLampMat, ...interiorProps.materials],
  };
}
