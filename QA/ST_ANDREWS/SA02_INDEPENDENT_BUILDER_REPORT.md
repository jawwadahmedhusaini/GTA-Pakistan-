# SA-02 — St Andrew’s Scottish Kirk: Independent Builder Extraction & Safe Dispatch Separation

**Stage:** SA-02 (Builder Separation, Dispatch Isolation, Coordinate Frame Preparation & Regression Safety)  
**Mode:** IMPLEMENTATION — architectural reconstruction NOT yet authorised  
**Target Building OSM ID:** `way/782313857` (*Saint Andrew’s Church*, `religion=christian`)  
**Target Compound OSM ID:** `way/909203137` (*Saint Andrew’s Church Compound*, `landuse=grass`)  
**Overall SA-02 Verdict:** **PASS**  
**SA-03 Started:** **NO**

> **Strict NED Exclusion:** No NED University heritage survey documents, drawings, or measurements were accessed, cited, or used in SA-02.

---

## 1. New Builder File & Public Interface

- **Created:** `src/buildings/heritage/StAndrewsKirkBuilder.ts` (615 lines, 24,727 bytes)
- **Exported constants:**
  - `ST_ANDREWS_OSM_BUILDING_ID = 'way/782313857'`
  - `ST_ANDREWS_OSM_COMPOUND_ID = 'way/909203137'`
  - `ST_ANDREWS_DEFAULT_SPEC: Readonly<StAndrewsKirkSpec> = { id: 'saint_andrews_church', naveH: 12.4, spireTotalH: 41.0 }`
- **Exported types:**
  - `StAndrewsKirkSpec` (`id`, `naveH`, `spireTotalH`)
  - `StAndrewsPolygonEdge` (`index`, `start`, `end`, `midX`, `midZ`, `len`, `yaw`, `outX`, `outZ`)
  - `StAndrewsAxisFrame` (`origin`, `centroid`, `southDir`, `eastSideDir`, `yawRadians`, `southGableEdge`, `northGableEdge`, `eastLongWall`, `westLongWall`, `southPorchEdges`, `southPorchCenter`, `northProjectionEdges`, `northProjectionCenter`, `towerCornerAnchor`, `longitudinalSpanMeters`, `gableWidthMeters`)
  - `StAndrewsKirkBuildResult` (`group: THREE.Group`, `geometries: THREE.BufferGeometry[]`, `axisFrame: StAndrewsAxisFrame | null`)
- **Exported functions:**
  - `resolveStAndrewsAxisFrame(ring: LocalPoint2D[]): StAndrewsAxisFrame | null`
  - `buildStAndrewsKirk(b, materials, castShadows, specOverrides?): StAndrewsKirkBuildResult`
- **Status:** **PASS**

---

## 2. Exact Files Modified

| File | Action | Scope |
|---|---|---|
| `src/buildings/heritage/StAndrewsKirkBuilder.ts` | Created | Dedicated builder + deterministic `resolveStAndrewsAxisFrame()` + owned geometry tracking |
| `src/buildings/heritage/SaddarLandmarksBuilder.ts` | Modified | Imported `buildStAndrewsKirk`; removed dead `MonumentFacadePlane`, `resolveMonumentFacingFacadePlane()`, and `buildNeoGothicChurch()`; switched `way/782313857` dispatch to `buildStAndrewsKirk()` |
| `src/buildings/heritage/heritageBuilder.test.ts` | Modified | Replaced unsupported `saint_andrews_gable_bellcote` assertion with `hero_saint_andrews_church` and added SA-02 dispatch/axis-frame/determinism/resource-ownership checks |
| `QA/ST_ANDREWS/SA02_INDEPENDENT_BUILDER_REPORT.md` | Created | This completion report |

**Preserved untouched:** `StPatricksCathedralBuilder.ts`, `ChristTheKingMonumentBuilder.ts`, `StPatricksCompoundBuilder.ts`, `StPatricksParishBuildingsBuilder.ts`, `EmpressMarketBuilder.ts`, `HeritageMaterials.ts`, `polygonGeometry.ts`, `mapCacheService.ts`, `data/karachi-cache/processed-karachi-saddar-v1.json`, `package.json`, dependencies, and rendering/exposure config.  
**Status:** **PASS**

---

## 3. Old vs New Dispatch

- **Old dispatch:** `SaddarLandmarksBuilder.ts` invoked shared `buildNeoGothicChurch()` for `way/782313857`, which also carried dead coupling to `MonumentFacadePlane` and `resolveMonumentFacingFacadePlane()`.
- **New dispatch (`SaddarLandmarksBuilder.ts:1915–1920`):**
  ```ts
  const stAndrews = buildingsById.get('way/782313857');
  if (stAndrews) {
    const builtKirk = buildStAndrewsKirk(stAndrews, materials, castShadows);
    geometries.push(...builtKirk.geometries);
    addHero(stAndrews.osmId, builtKirk.group);
  }
  ```
- **Dead reference scan:**
  - Command: `grep -rnIE 'buildNeoGothicChurch|resolveMonumentFacingFacadePlane|MonumentFacadePlane' src server`
  - Result: **`NO_LEFTOVER_REFS`** (0 matches across `src/` and `server/`).
- **Group metadata set by `buildStAndrewsKirk`:** `group.name = 'hero_saint_andrews_church'`, `group.userData = { osmId: 'way/782313857', builder: 'buildStAndrewsKirk', axisFrame }`.
- **Status:** **PASS**

---

## 4. Single-Active-Builder Confirmation

Verified against the loaded Saddar processed dataset (`buildSaddarHeroLandmarks(ds, materials, false)`):
- `hero_saint_andrews_church` occurrences in scene graph: **1**
- `userData.builder`: **`'buildStAndrewsKirk'`**
- `userData.osmId`: **`'way/782313857'`**
- `handledBuildingOsmIds.has('way/782313857')`: **`true`**
- Baseline geometry parity vs SA-01 audit:
  - Mesh count: **217** (SA-01 baseline: 217 — exact match)
  - Tracked owned `BufferGeometry` count: **72**
  - World bounding box min: `[-346.05, 0, 86.64]` m
  - World bounding box max: `[-301, 43.6, 139.89]` m (SA-01 max Y: `43.60 m` — exact match)
  - World bounding size: `[45.04, 43.6, 53.26]` m
- Legacy architectural elements intentionally retained intact for SA-03..SA-08 (annotated in code):
  - `saint_andrews_gable_bellcote` and `saint_andrews_gable_cross_v/h` (`StAndrewsKirkBuilder.ts:523–531`, scheduled for removal in SA-06)
  - Inset pitched roof + NW square tower/spire (`StAndrewsKirkBuilder.ts:534–615`, scheduled for rebuild in SA-04/SA-08)
- **Status:** **PASS**

---

## 5. St Patrick’s Cathedral & Other Landmarks Isolation

- `hero_st_patricks_cathedral` occurrences in scene graph: **1**
- `StPatricksCathedralBuilder.ts`, `ChristTheKingMonumentBuilder.ts`, `StPatricksCompoundBuilder.ts`, `StPatricksParishBuildingsBuilder.ts`: **zero edits**
- `buildStAndrewsKirk()` contains zero St Patrick’s conditionals or cross-landmark imports.
- All SP-01..SP-12 assertions in `heritageBuilder.test.ts` (towers, west facade alignment dot > 0.98, crossing flèche, transepts, apse, statue, Christ the King Monument, compound ground material, Empress Market masonry) executed and **passed**.
- **Status:** **PASS**

---

## 6. Deterministic Coordinate Frame (`resolveStAndrewsAxisFrame`)

Verified directly on `way/782313857` `footprintLocal` (15 unique vertices, winding-order independence tested by reversing the ring):

| Field | Measured Value |
|---|---|
| `origin` (SSE gable midpoint, edge 14→0) | `(-311.315, 127.900)` |
| `centroid` | `(-328.917, 113.271)` |
| `southDir` (NNW→SSE longitudinal unit axis) | `(0.3961, 0.9182)` (`+Z` SSE) |
| `eastSideDir` (ENE flank unit axis) | `(0.9182, -0.3961)` |
| `yawRadians` | `0.4073 rad` (`~23.3°` local `+Z`→SSE) |
| `southGableEdge` (index `14`) | `len = 13.69 m`, mid `(-311.315, 127.900)`, outward `(0.3929, 0.9196)` |
| `northGableEdge` (index `12`) | `len = 17.30 m`, mid `(-327.770, 94.320)`, outward `(-0.3999, -0.9166)` |
| `eastLongWall` (index `13`) | `len = 37.41 m`, mid `(-312.430, 108.035)`, outward `(0.9182, -0.3961)` |
| `westLongWall` (index `5`) | `len = 28.72 m`, mid `(-331.885, 115.675)`, outward `(-0.9090, 0.4167)` |
| `southPorchEdges` (indices `0..4`) | **5 facets**: `3.42, 3.84, 2.96, 3.64, 3.18 m` |
| `southPorchCenter` | `(-322.909, 133.166)` |
| `northProjectionEdges` (indices `6..11`) | **6 facets**: `2.74, 3.35, 2.90, 2.32, 2.20, 2.65 m` |
| `northProjectionCenter` | `(-339.301, 97.885)` |
| `towerCornerAnchor` (SSE gable / ENE flank corner) | `(-305.020, 125.210)` |
| `longitudinalSpanMeters` | `37.35 m` |
| `gableWidthMeters` | `13.69 m` |
| Winding-order reversal delta (`origin`) | **`0`** |
| Winding-order reversal delta (`southDir`) | **`0`** |

- Does **not** select the longest edge as the front facade.
- Does **not** hardcode world coordinates for tower placement.
- **Status:** **PASS**

---

## 7. Compound Preservation (`way/909203137`)

- Still built by `buildChurchPrecinctCompound()` in `SaddarLandmarksBuilder.ts` (unchanged).
- `handledLandUseOsmIds.has('way/909203137')`: **`true`**
- Scene object `hero_saint_andrews_compound`: **250 meshes**, bounding size `[137.22, 5.99, 143.02]` m (identical to SA-01 baseline).
- **Status:** **PASS**

---

## 8. Shared Material & Helper Dependencies

- **Read-only shared materials referenced (9, zero mutations):**
  `agedBrass`, `cathedralStainedGlass`, `courtyardFlagstone`, `darkGranitePlinth`, `gizriSandstone`, `gothicTimberLouver`, `heritageRoofTile`, `redSandstoneTrim`, `urbanStoneApron`.
- **Shared geometry helpers imported from `./polygonGeometry`:**
  `cleanOpenRing`, `computeOrientedFrameFromFootprint`, `createBoxGeometryWorldUV`, `createExtrudedFootprintGeometry`, `createPointedArchArcadeWallGeometry`.
- **Self-contained local helpers inside `StAndrewsKirkBuilder.ts`** (to avoid circular imports or altering `SaddarLandmarksBuilder.ts`): `polygonSignedAreaXZ`, `extractEdges`, `averagePoint`, `createPedimentTriangleGeometry`, `addPerimeterUrbanApron`.
- **Resource ownership:** Every created `BufferGeometry` is pushed into `result.geometries` (72 total) and forwarded to `SaddarLandmarksBuilder.ts` for disposal.
- **Status:** **PASS**

---

## 9. Test Changes & Rationale

File: `src/buildings/heritage/heritageBuilder.test.ts`
- Replaced the unsupported legacy assertion `builtLandmarks.group.getObjectByName('saint_andrews_gable_bellcote')` (line 888) with `builtLandmarks.group.getObjectByName('hero_saint_andrews_church')`, because the gable bellcote is historically unsupported and scheduled for removal in SA-06.
- Added SA-02 verification block (lines 893–943):
  1. Confirms exactly **1** active `hero_saint_andrews_church` instance.
  2. Confirms `userData.builder === 'buildStAndrewsKirk'` and `userData.osmId === 'way/782313857'`.
  3. Confirms `handledBuildingOsmIds.has('way/782313857')` and `handledLandUseOsmIds.has('way/909203137')`.
  4. Validates finite `axisFrame`, `southDir.z > 0.85` (SSE), `southGableEdge.len` in `[12.0, 16.0)` m (short gable, not long wall), `southPorchEdges.length >= 4` with non-null `southPorchCenter`, and `towerCornerAnchor` displaced `> 4.0 m` from gable midpoint.
  5. Calls `buildStAndrewsKirk()` twice directly and asserts `deepEqual(directA.axisFrame, directB.axisFrame)`, `geometries.length > 0`, and disposes all owned geometries.
- All unrelated landmark assertions remain unchanged.
- **Status:** **PASS**

---

## 10. Test Execution Results

Command:
```bash
./node_modules/.bin/tsx --test src/buildings/heritage/heritageBuilder.test.ts src/buildings/urban/urbanFabric.test.ts src/map/geospatialProcessor.test.ts
```

- **Exit code:** `0`
- **Counts:** **15 tests, 15 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo** (`duration_ms: 32547.59`)
  - `heritageBuilder.test.ts`: **5/5 PASS** (including `Empress Market and Saddar hero landmarks build cleanly from cached OSM dataset`)
  - `urbanFabric.test.ts`: **3/3 PASS** (including SP-11 worship reconciliation)
  - `geospatialProcessor.test.ts`: **7/7 PASS** (including SP-11 worship classification precedence)
- **Status:** **PASS**

---

## 11. TypeScript & Production Build Results

- **Typecheck (`lint_applet` → `tsc --noEmit`):** **PASS** — completed with 0 errors.
- **Production build (`compile_applet` → `vite build`):** **PASS** — *"Build succeeded - the applet is compiled"*.
- **Browser visual QA:** Not requested/not performed in SA-02 (extraction-only stage with identical baseline geometry). **UNVERIFIED (by scope)** — visual evidence belongs to reconstruction stages (SA-03+).

---

## 12. Unresolved Issues & Notes

1. **Pre-existing disk cache label (non-blocking, SP-11):** `data/karachi-cache/processed-karachi-saddar-v1.json` still stores `"category": "mosque"` on disk for `way/782313857`; `MapCacheService.getProcessedDataset()` normalizes it in memory to `"church"` (verified: `stAndrewsDiskCategory: "mosque"`, `stAndrewsLoadedCategory: "church"`).
2. **Minor JSDoc comment note:** `StAndrewsKirkBuilder.ts:51` JSDoc mentions `westSideDir`, which is not an interface field on `StAndrewsAxisFrame` (only `eastSideDir` is exported; consumers derive west as `-eastSideDir`). Non-functional; can be cleaned up in SA-03.
3. **NW polygonal projection role (`edges 6..11`):** Geometric facets are captured in `northProjectionEdges`, but its exact historical architectural function (chancel/apse/vestry) remains **UNVERIFIED** pending further historical cross-check in SA-03+.
4. **Legacy geometry intentionally still rendered:** All SA-01 architectural defects (misplaced NW tower, wrong porch form, unsupported gable bellcote, generic rose window, inset pitched roof, etc.) remain present by design in SA-02.

---

## 13. Deferred to SA-03 and Later Stages

Not started or modified in SA-02:
- **SA-03:** Massing, orientation, and footprint alignment reconstruction on `resolveStAndrewsAxisFrame()` (replacing legacy `computeOrientedFrameFromFootprint` placement inside `buildStAndrewsKirk`).
- **SA-04:** Bell tower & spire relocation to the SSE gable / ENE flank (`towerCornerAnchor`) and profile reconstruction.
- **SA-05:** Octagonal/polygonal south entrance porch reconstruction using `southPorchEdges` / `southPorchCenter`.
- **SA-06:** SSE gable wall, rose window tracery, upper triple-lancet window, and removal of unsupported `saint_andrews_gable_bellcote` & Celtic cross.
- **SA-07:** Side elevations, buttresses, lancet fenestration, and NNW end / polygonal projection (`northProjectionEdges`).
- **SA-08:** Steep full-span pitched roof geometry, ridge/verge details, and drainage trim.
- **SA-09:** Masonry materials, weathering, and trim refinement (preserving shared material immutability or introducing dedicated materials).
- **SA-10:** Compound landscaping, boundary wall, gates, paving, and trees (`way/909203137`).
- **SA-11:** Final integrated visual QA, regression review, and evidence package.
