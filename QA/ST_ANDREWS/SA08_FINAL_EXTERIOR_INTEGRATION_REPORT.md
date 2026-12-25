# SA-08 — St Andrew’s Scottish Kirk: Final Exterior Masonry, Materials, Façade Refinement and Architectural Integration Report

**Landmark:** Saint Andrew’s Church / St Andrew’s Scottish Kirk, Saddar, Karachi  
**OSM Identity:** `way/782313857` (compound `way/909203137` untouched)  
**Architectural Attribution:** T. G. Newnham, completed 1868  
**Stage:** `SA-08` (final exterior integration stage prior to interior reconstruction)  
**Active Builder:** `src/buildings/heritage/StAndrewsKirkBuilder.ts` (`group.userData.stage = 'SA-08'`)  
**Status:** Code, geometry, material, unit-test, TypeScript, production build, and `/api/ready` checks **PASS**; live headless browser visual screenshot capture **not completed** (documented honestly in Section 13).

---

## 1. Executive Summary

SA-08 completes the final exterior masonry, PBR material calibration, façade refinement, and structural junction integration for St Andrew’s Scottish Kirk using the existing dedicated builder pipeline. No previously completed major assemblies (SA-03 main body, SA-04 southern rose window, SA-05 octagonal entrance porch, SA-06 bell tower & spire including its acceptance-audit trims, or SA-07 opposite five-light window and gable vents) were redesigned or replaced.

Five concrete exterior defects identified during pre-implementation code and geometry inspection were resolved:
1. Upgraded primary golden-buff Gizri sandstone ashlar and carved stone PBR textures from uniform `256×256` running-bond grids to **`512×512` varied-length coursing** with subtle course-height rhythm, upper-joint ledge shading, and `256×256` plinth limestone with basal weathering—preserving the signature warm golden-buff tone `RGB(181, 156, 121)`.
2. Lowered `mutedGlazing` `emissiveIntensity` from **`0.25 → 0.03`** (and deepened tint to `0x203039`) so all 37 side-aisle and clerestory window panes read as recessed architectural glass rather than self-lit surfaces in daylight.
3. Closed the **`1.28 m` NNW rear west-aisle gap** between the NW polygonal projection (`u = -10.458`) and the north gable (`u = -9.175`) with `saint_andrews_church_aisle_end_west_north`.
4. Replaced the oversized circular `ConeGeometry` on `saint_andrews_church_nw_projection_roof` (which previously pierced `~2.16 m` inside the nave/north gable) with an **exact polygonal faceted hipped roof** fitted to `nwRing` (`+0.24 m` overhang), verified outward/upward slope normals, closed downward soffit, edge-length UVs, and stone apex cap (`saint_andrews_church_nw_projection_roof_cap`).
5. Refined side-façade fidelity to match permitted historical and contemporary photographs: added **`19` `plinthStone` foot collars** around all raking buttresses (`10` ENE + `9` WSW), replaced plain parapet tick boxes with **instanced Gothic X-lattice/diamond stone parapet friezes** over recessed shadow troughs on both aisles, and replaced cylindrical clerestory gablet finials with **square saddle-stone apex blocks and chamfer caps** (`19` gablets).

---

## 2. Scope Compliance & Hard Exclusions

- **SA-08 only:** SA-09 and interior reconstruction have **NOT** been started.
- **No competing builders:** `way/782313857` continues to dispatch solely through `buildStAndrewsKirk` (`src/buildings/heritage/SaddarLandmarksBuilder.ts:1915-1917`).
- **Unmodified modules & assets:**
  - `src/buildings/heritage/StAndrewsRoseWindowBuilder.ts` (SA-04) — untouched.
  - `src/buildings/heritage/StAndrewsPorchBuilder.ts` (SA-05) — untouched.
  - `src/buildings/heritage/StAndrewsTowerBuilder.ts` (SA-06 + SA-06 Acceptance Audit) — untouched.
  - `src/buildings/heritage/StAndrewsNorthWindowBuilder.ts` (SA-07) — untouched.
  - `src/buildings/heritage/HeritageMaterials.ts`, `SaddarLandmarksBuilder.ts`, St Patrick’s Cathedral, Monument to Christ the King, Empress Market, compound `way/909203137`, OSM cache data, `resolveStAndrewsAxisFrame()`, and `package.json` — untouched.
- **ABSOLUTE SOURCE EXCLUSION:** Zero content, measurements, images, citations, or interpretations were taken from or derived from the NED University heritage survey.

---

## 3. Mandatory Pre-Implementation Inspection

Before modifying code, all prior stage reports and implementation modules were inspected:
- Reports read: `SA01_EXISTING_SITE_AND_MODEL_AUDIT.md`, `SA02_INDEPENDENT_BUILDER_REPORT.md`, `SA03_MAIN_BODY_RECONSTRUCTION_REPORT.md`, `SA04_SOUTH_ROSE_WINDOW_REPORT.md`, `SA05_OCTAGONAL_PORCH_REPORT.md`, `SA06_TOWER_AND_SPIRE_REPORT.md`, `SA06_ACCEPTANCE_AUDIT.md`, `SA07_OPPOSITE_WINDOW_AND_FACADE_REPORT.md`.
- Code inspected: `StAndrewsKirkBuilder.ts`, `StAndrewsMaterials.ts`, `StAndrewsTowerBuilder.ts`, `StAndrewsPorchBuilder.ts`, `heritageBuilder.test.ts`, and dispatch entries across `SaddarLandmarksBuilder.ts` and `heroLandmarkRegistry.ts`.
- Verified active OSM footprint `way/782313857` from `data/karachi-cache/processed-karachi-saddar-v1.json`.
- Confirmed zero remaining temporary placeholder geometry (`saint_andrews_gable_bellcote`, `saint_andrews_church_reserved_porch_pad`, `saint_andrews_church_reserved_tower_pad`, `saint_andrews_church_rose_opening_glazing`, `saint_andrews_church_north_window_glazing` all remain absent).

---

## 4. Permitted Historical & Photographic Controls

Permitted sources governing exterior calibration (no NED University survey material used):
- Historical 1868 oblique exterior photograph (attached in SA-08 brief, matching Sindhishaan archive view).
- Contemporary ENE side-elevation photograph (attached in SA-08 brief).
- Contemporary exterior / rose-window references cited across SA-04 through SA-07: EFT Sindh heritage gallery (`st-andrew-church-06.jpg`, `st-andrew-church-09.jpg`), Arif Hasan survey PDF (*Karachi: Churches, Temples and Shrines*), The Karachiwalla landmark essay, and Historic Karachi photographic comparisons.

Documented architectural controls preserved without alteration:
- Nave length: ~100 ft (modeled main flank ~32.00 m; total longitudinal span ~37.35 m).
- Roof ridge height: ~56 ft (`17.07 m`).
- Clerestory windows: 10 pierced pointed-arch openings per side (20 total).
- Nave-to-aisle pointed-arch arcades on both flanks.
- Southern rose window: ~18 ft diameter (`5.49 m`, 16 radial spokes).
- Opposite NNW window: 5-light Gothic geometric window + dual 3-light trefoil gable vents.
- South-adjacent octagonal entrance porch (`8` sides: `4` open arches, `1` recessed blind arch, `3` attached).
- Bell tower and octagonal stone spire adjacent to entrance: `41.15 m` overall (~135 ft), stone spire apex `38.65 m`, `0.56 m` gargoyle spouts, no unsupported clock faces or corner pinnacles.

---

## 5. Active Geometry Census (SA-08 Final Exterior)

Measured directly on the built `hero_saint_andrews_church` group from `data/karachi-cache/processed-karachi-saddar-v1.json`:

| Assembly | Meshes | InstancedMeshes | Vertices | Triangles (incl. instances) |
| --- | ---: | ---: | ---: | ---: |
| **Entire Church (`hero_saint_andrews_church`)** | **894** | **11** | **119,575** | **55,600** |
| Southern Rose Window (`SA-04`) | 39 | 0 | 22,652 | 11,544 |
| Octagonal Entrance Porch (`SA-05`) | 141 | 1 | 13,541 | 6,300 |
| Bell Tower & Spire (`SA-06` + audit) | 174 | 6 | 17,357 | 10,108 |
| NNW 5-Light Window (`SA-07`) | 41 | 0 | 13,733 | 5,600 |
| South 3-Light Gable Vent (`SA-07`) | 15 | 0 | 2,420 | 876 |
| North 3-Light Gable Vent (`SA-07`) | 15 | 0 | 2,420 | 876 |
| Main Pitched Roof (`SA-03`) | 6 | 0 | 184 | 100 |
| NW Polygonal Wing (`SA-03` + `SA-08` roof) | 5 | 0 | 310 | 118 |
| Raking Buttresses + Plinths (`SA-03` + `SA-08`) | 76 | 0 | 3,534 | 1,406 |

- **Degenerate triangles:** `0` across all `894` meshes + `11` instanced meshes.
- **Duplicate mesh names:** `0`.
- **Non-finite vertex positions / normals:** `0`.
- **World-space bounding height:** `41.15 m` (matches ~135 ft documented overall height).

---

## 6. Masonry & Material Refinement (`StAndrewsMaterials.ts`)

| Material | Prior State (SA-07) | SA-08 Final State | Rationale |
| --- | --- | --- | --- |
| `st_andrews_gizri_ashlar` | `256×256`, 10×5 uniform running bond, `normalStrength: 2.35`, `roughness: 0.87` | **`512×512`**, 14×6 **variable block lengths** (`0.72–1.34×`), ±6% course height variation, upper-joint ledge shading, `normalStrength: 2.45`, `roughness: 0.89`, `RGB(181, 156, 121)` preserved | Removes uniform brick-grid tiling on close views while preserving observed warm golden-buff tone. |
| `st_andrews_carved_sandstone` | `256×256`, 6×4 uniform | **`512×512`**, 8×4 **variable block lengths**, `normalStrength: 1.90`, `roughness: 0.85` | Finer dressed relief on buttress caps, tracery, parapets, and coping stones. |
| `st_andrews_plinth_limestone` | `128×128`, 5×4 uniform | **`256×256`**, 5×4 **variable block lengths**, `basalDarkening: 12`, `roughness: 0.91` | Subtle moisture/dust grounding wash where plinth meets compound ground. |
| `st_andrews_muted_glazing` | `color: 0x2d3f48`, `roughness: 0.18`, `clearcoat: 0.65`, **`emissiveIntensity: 0.25`** | **`color: 0x203039`**, `roughness: 0.22`, `clearcoat: 0.55`, **`emissiveIntensity: 0.03`** | Prevents side/clerestory glazing from reading self-lit in daylight. |
| `st_andrews_terracotta_roof` | `256×256` Mangalore ribbed tiles | Preserved unchanged | Calibrated to dusty weathered terracotta in contemporary ENE photo. |

---

## 7. Façade, Parapet, Finial & Junction Refinements (`StAndrewsKirkBuilder.ts`)

1. **Clerestory Gablet Finials (`19` total: `9` ENE + `10` WSW):**
   - Replaced 6-sided cylindrical stubs with carved square saddle-stone apex blocks (`0.46×0.38×0.42 m`) topped by chamfered caps (`0.54×0.10×0.50 m`), matching the blocky stone silhouettes visible in both the 1868 and contemporary ENE photographs.
2. **Aisle Parapet Gothic X-Lattice Frieze (both flanks):**
   - Replaced plain vertical tick boxes with instanced intersecting diagonal bars (`±0.72 rad`, `36×2 = 72` bars per side) framed by `37` vertical stone posts per side (`saint_andrews_church_aisle_frieze_{east,west}` and `_posts_{east,west}`) set against recessed `interiorShadow` frieze backing troughs (`saint_andrews_church_aisle_parapet_{east,west}`).
3. **Continuous Buttress Plinth Grounding (`19` collars):**
   - Added `1.16 × 1.05 × 0.92 m` `plinthStone` foot collars (`saint_andrews_church_buttress_plinth_{east,west}_*`) at `y = 0.00..1.05 m` across all 10 ENE and 9 WSW raking buttresses, eliminating abrupt sandstone-to-ground breaks between bay plinth spans.
4. **NNW West-Aisle Rear Gap Closure:**
   - Added `saint_andrews_church_aisle_end_west_north` (`aisleW + 0.08 m` wide, `z = zNorth .. zNorth + aisleT`) closing the `1.28 m` exposed gap between the NW polygonal projection (`u = -10.458`) and north gable wall (`u = -9.175`).
5. **Exact Faceted Hipped Roof on NW Polygonal Wing:**
   - Replaced the oversized `ConeGeometry(maxR + 0.22)` (which protruded `~2.16 m` into the nave north gable) with an exact polygonal hipped roof constructed directly from `nwRing` (`+0.24 m` overhang), closed downward underside soffit, per-facet edge-length UVs, and stone apex cap (`saint_andrews_church_nw_projection_roof_cap`).
   - **Normal winding audit caught & fixed:** Verified initial triangle winding was inverted (`ny < 0` on upper slopes); corrected `eaveRing` orientation (`roofSigned < 0 ? reverse : roofEavePts`) so every upper slope triangle has **`ny > 0`** and every soffit triangle has **`ny < 0`**.
   - Resulting `Box3` in `kirkFrame`: `min [-18.478, 5.330, -42.654]`, `max [-9.055, 7.050, -32.563]` (tucks cleanly ~`0.12 m` into the west face of `north_gable_wall` at `x = -9.175` with zero deep nave intrusion).

---

## 8. Preservation Verification of Prior Stages

- **SA-03 Main Body:** Nave arcades, 20 pierced clerestory windows, 19 transverse gablets, pitched terracotta roof (`17.07 m` ridge), and gutters intact.
- **SA-04 Southern Rose Window:** `5.49 m` diameter, `16` radial spokes, proud carved tracery, recessed leaded glazing, and zero overlap with porch/tower.
- **SA-05 Octagonal Entrance Porch:** `8` true sides, `4` open pointed arches, `1` blind arch, recessed door, foliate cornice frieze, pyramidal roof grounded cleanly.
- **SA-06 Tower & Spire (+ Audit):** Grounded at `y = 0.00 m`, `41.15 m` total height (`38.65 m` stone spire apex), `0.56 m` gargoyle spouts, `bellAuditStatus: 'probable_text_supported_exterior_occluded'`, `hasClockFaces: false`, `hasCornerPinnacles: false`.
- **SA-07 Opposite 5-Light Window & Gable Vents:** `5` lancet lights, `4` mullions, outward tracery relief depth `≥ 0.20 m`, dual `3`-light louvered trefoil gable vents intact.

---

## 9. Evidence vs. Engineering Interpretation

| Feature | Classification | Basis |
| --- | --- | --- |
| Golden-buff ashlar tone (`RGB(181,156,121)`) & varied block coursing | **Photo-supported** | Contemporary ENE elevation and rose-window photographs show warm buff coursed masonry with varied stone block lengths. |
| Gothic X-lattice aisle parapet frieze | **Photo-supported** | Clearly visible along aisle parapet eaves in both 1868 oblique and contemporary ENE photographs. |
| Square saddle-stone clerestory gablet finials | **Photo-supported** | Blocky apex silhouettes visible on clerestory dormers in historical and modern side elevations. |
| Continuous limestone plinth foot collars on buttresses | **Engineering integration** | Extends the established `y = 0..1.05 m` plinth datum consistently under raking buttresses to prevent visual breaks. |
| Exact faceted hipped roof on NW wing & `aisle_end_west_north` closure | **Engineering correction** | Derived directly from OSM `way/782313857` `NORTH_PROJ_EDGES`; eliminates unphysical cone intrusion and `1.28 m` rear gap. |
| Procedural ashlar PBR grain, mortar bevel depth, basal darkening (`12`) | **Engineering interpretation** | Procedural approximations calibrated for realistic shading without claiming geological quarry provenance. |
| Recessed `mutedGlazing` (`emissiveIntensity: 0.03`) | **Engineering interpretation** | Physically restrained daylight glazing pending interior lighting/stained-glass work (future stage). |

---

## 10. Structural Continuity & Grounding Check

- Grounding: Tower (`min.y = -0.03 m`), porch foundation (`|min.y| < 0.02 m`), buttress plinth collars (`min.y = 0.00 m`), and aisle walls (`min.y = 0.00 m`) sit cleanly on `y = 0` datum.
- Vertical continuity: Tower stacked stage checks pass with zero vertical air gaps.
- Clearances: Porch stays well west of rose window outer rim; tower stays well east of rose window and porch; NW wing roof stays clear of nave interior (`max.x = -9.055` vs gable wall `min.x = -9.175`).

---

## 11. Material & Shader Hygiene

- Zero unverified `redSandstoneTrim` or `darkGranitePlinth` assignments on St Andrew’s meshes.
- Dedicated `StAndrewsMaterialBundle` owned and cleanly disposed by `dispose()`.
- Texture sizes calibrated for balanced memory/sharpness: `512×512` (ashlar, carved stone), `256×256` (plinth, terracotta roof), `128×128` (porch metal, timber door, rose stone, rose glass).
- All `BufferGeometry` normals and positions finite; `degen = 0`.

---

## 12. Automated Verification Summary

- **Unit & Integration Tests:**
  - Command: `./node_modules/.bin/tsx --test src/buildings/heritage/heritageBuilder.test.ts src/buildings/urban/urbanFabric.test.ts src/map/geospatialProcessor.test.ts`
  - Result: **`15 / 15` PASS** (including new SA-08 assertions for `stage === 'SA-08'`, `aisle_end_west_north`, `nw_projection_roof` bounds & per-triangle upward slope / downward soffit normals, `19` buttress plinth collars, `19` gablet finial caps, instanced X-lattice parapet frieze & posts, `512×512` ashlar texture width, and `mutedGlazing.emissiveIntensity <= 0.05`).
- **Production Build:** `compile_applet` → **PASS** (`Build succeeded - the applet is compiled`).
- **TypeScript Lint:** `lint_applet` (`tsc --noEmit`) → **PASS** (0 errors).
- **Live Server Health:** `curl http://localhost:3000/api/ready` → **HTTP `200`**.

---

## 13. Visual Browser Inspection Status (Honest Disclosure)

- **Headless Chromium render capture status:** **NOT COMPLETED** (no SA-08 live viewport screenshots were captured).
- **Observed failure mode:** Two bounded attempts via `playwright-cli` against `http://localhost:3000/?autostart=1&spawn=-290,152,0.52,18,0.16&tod=afternoon&postfx=0` loaded the page successfully (initial console showed only the expected 3 Vite disabled-HMR WebSocket errors, `0` application JS errors, progress reached `84% — Warming shaders and Empress Market origin`). However, once the full 2 km × 2 km Saddar Three.js scene compiled shaders under CPU SwiftShader software WebGL (no GPU), the continuous rendering loop saturated container CPU and caused `RPC::DEADLINE_EXCEEDED` container timeouts before `page.screenshot()` returned.
- **No fabricated visual claims:** This report does **not** claim live visual inspection of any uncaptured exterior view. Visual sign-off from rendered GPU pixels remains a recommended user/manual check in the live preview panel across: (a) SSE/ENE three-quarter hero angle, (b) close-up of the south rose window & octagonal porch junction, (c) NNW opposite 5-light window & NW polygonal wing roof junction, and (d) ENE flank X-lattice frieze and buttress plinths.

---

## 14. Known Limitations & Open Verification Items

1. Live GPU screenshot review of the SA-08 exterior remains pending (see Section 13).
2. NW polygonal wing interior role (`saint_andrews_church_nw_projection`) remains tagged `roleStatus: 'UNVERIFIED'`, pending interior/archival clarification.
3. Side-aisle and clerestory window glazing remains uniform muted architectural glass without leaded tracery/stained-glass artwork (deferred past SA-08).
4. Historic courtyard boundary elements/trees outside `way/782313857` are governed by compound builder scope and were not altered.

---

## 15. Modified Files in SA-08

- `src/buildings/heritage/StAndrewsMaterials.ts`
- `src/buildings/heritage/StAndrewsKirkBuilder.ts`
- `src/buildings/heritage/heritageBuilder.test.ts`
- `QA/ST_ANDREWS/SA08_FINAL_EXTERIOR_INTEGRATION_REPORT.md` (this report)

---

## 16. Rollback & Determinism Notes

- All SA-08 geometry and procedural textures use deterministic seeded hashing (`hash2D` with fixed seeds `1868`, `1869`, `1871`, `1988`) and deterministic `resolveStAndrewsAxisFrame()` coordinates.
- Determinism assertions (`directA.axisFrame === directB.axisFrame`, `directA.anchors === directB.anchors`) pass.
- Resource ownership and disposal (`directA.dispose()`) pass cleanly.

---

## 17. Readiness Handoff (SA-09 / Interior NOT Started)

St Andrew’s Scottish Kirk exterior (`SA-08`) is structurally complete, zero-defect under headless geometry/winding/unit-test/build audits, and ready for manual GPU visual review in the preview viewport. **SA-09 / interior reconstruction has not been started.**
