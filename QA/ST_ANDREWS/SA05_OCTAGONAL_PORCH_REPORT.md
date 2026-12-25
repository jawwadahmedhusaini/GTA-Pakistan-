# SA-05 — St Andrew’s Scottish Kirk: Original Octagonal Entrance Porch Reconstruction Report

**PROJECT:** KARACHI — OPEN WORLD  
**WORKSTREAM:** St Andrew’s Scottish Kirk, Saddar, Karachi  
**LANDMARK:** OSM `way/782313857` (*Saint Andrew’s Church*; compound `way/909203137` untouched)  
**GATE:** SA-05 — Original Octagonal Entrance Porch (Focused Implementation)  
**PREVIOUS GATES:** SA-01 (Audit), SA-02 (Builder Extraction & Safe Dispatch), SA-03 (Main Body), SA-04 (18-ft Southern Rose Window)  
**STATUS:** Complete — SA-06 (Tower & Spire) has **NOT** been started.  
**EXCLUSION COMPLIANCE:** NED University heritage survey materials, PDFs, measurements, images, and derived notes were strictly excluded and not accessed or cited.

---

## 1. Files Changed

| File | Change Type | Scope |
|---|---|---|
| `src/buildings/heritage/StAndrewsPorchBuilder.ts` | **Created** | Dedicated procedural builder for the true 8-sided octagonal entrance porch anchored on the 6 real OSM exterior vertices (`v0..v5`) + 2 deterministic interior closure vertices (`v6, v7`). Builds foundation slab, real wall-thickness masonry facets (`0.58 m`), 4 open pointed entrance arches with engaged colonnettes/imposts/steps, 1 recessed blind-arch WNW flank facet, 3 solid church-attached closure facets, 4 battered stepped corner buttresses + 2 return pilasters, instanced carved foliate cornice frieze (`39` corbels), interior shadow ceiling soffit, closed 8-sided faceted standing-seam pyramidal roof with 8 hip ridge ribs & slender finial rod, and recessed church entrance portal with restrained seasoned timber double doors. |
| `src/buildings/heritage/StAndrewsMaterials.ts` | **Edited** | Added 2 dedicated SA-05 materials (`porchRoofMetal`, `porchTimberDoor`) and 5 headless-safe `DataTexture` maps (total owned bundle: `15` materials, `22` textures). Existing SA-03 and SA-04 materials untouched. |
| `src/buildings/heritage/StAndrewsKirkBuilder.ts` | **Edited** | Imported `buildStAndrewsOctagonalPorch` & `ST_ANDREWS_PORCH_DEFAULT_SPEC`; removed temporary SA-03 `reserved_porch_pad` slab; pierced the matching pointed-arch entrance opening in `aisle_end_west_south` (`u = -11.45 m`, keeping outer wall bounds unchanged); mounted `saint_andrews_church_octagonal_porch` inside `saint_andrews_church_frame` and tracked returned geometries. |
| `src/buildings/heritage/heritageBuilder.test.ts` | **Edited** | Added SA-05 test block verifying single active porch, removal of `reserved_porch_pad`, 8-sided plan, facet role breakdown (`4 / 1 / 3`), 8 roof hip ribs, foliate frieze, recessed entrance door, grounding, zero degenerate triangles, zero duplicate mesh names across the entire church, rose-window clearance, and future SE tower-bay separation. |
| `QA/ST_ANDREWS/SA05_OCTAGONAL_PORCH_REPORT.md` | **Created** | This report. |

**Preserved Untouched:** `SaddarLandmarksBuilder.ts`, `HeritageMaterials.ts`, `StAndrewsRoseWindowBuilder.ts`, `resolveStAndrewsAxisFrame()`, SA-03 nave/aisles/clerestory/arcades/buttresses/main roof/north 5-light window, SA-04 south rose window, St Patrick’s Cathedral (`hero_st_patricks_cathedral`, `1,322` meshes), Christ the King Monument, St Andrew’s compound (`hero_saint_andrews_compound`, `250` meshes), OSM footprint & coordinates, reserved SA-06 SE tower bay anchor, `package.json`, and dependencies.

---

## 2. Original Porch Footprint & Measurements (`way/782313857`)

Projected directly into the deterministic SA-02 `saint_andrews_church_frame` local `(u = +ENE, v = +SSE)` coordinates:

| Vertex | World `(x, z)` | Local `(u, v)` | Fit Radius `r` | Angle from `+U` | Role |
|---|---|---|---|---:|---|
| `v0` | `(-317.610, 130.590)` | `(-6.846, -0.024)` | `4.695 m` | `+15.9°` | South gable attachment (`0.246 m` west of rose rim `-6.600 m`) |
| `v1` | `(-318.800, 133.800)` | `(-9.210, +2.452)` | `4.335 m` | `+60.3°` | SE projecting corner (battered buttress) |
| `v2` | `(-322.150, 135.670)` | `(-13.027, +2.842)` | `4.475 m` | `+111.9°` | SSE projecting corner (battered buttress) |
| `v3` | `(-325.020, 134.930)` | `(-15.369, +1.026)` | `4.640 m` | `+149.8°` | SSW projecting corner (battered buttress) |
| `v4` | `(-326.820, 131.770)` | `(-15.770, -2.589)` | `4.591 m` | `-163.8°` | WSW projecting corner (battered buttress) |
| `v5` | `(-325.900, 128.730)` | `(-13.721, -5.016)` | `4.392 m` | `-122.5°` | WSW aisle wall attachment (return pilaster before `buttress_west_1`) |

---

## 3. How the Eight-Sided Octagonal Geometry Was Derived

- A least-squares circle fit across the **6 real OSM exterior vertices (`v0..v5`)** recovers:
  - **Center:** `(cu = -11.360, cv = -1.311)` in `kirkFrame` local meters (world `(-322.265, 0, 131.196)`).
  - **Mean radius:** **`4.523 m`** (max radial deviation only `±0.189 m` across hand-digitized satellite vertices).
  - **Angular spacing:** `44.4°`, `51.6°`, `37.9°`, `46.4°`, `41.3°` — confirming a genuine 8-sided octagonal plan (`~45°` per facet).
- The remaining `138.4°` interior arc between `v5` (`-122.5°`) and `v0` (`+15.9°`) is subdivided evenly into **2 deterministic interior closure vertices (`v6, v7`)** at the same fitted radius, preserving the **exact unequal OSM exterior facets** without altering the church's footprint, position, or rotation.
- Vertex ordering is automatically normalized starting from `v0` (highest `u` at south gable) proceeding CCW toward `v5`, ensuring polygon winding independence.

---

## 4. Facet Roles (Open, Recessed Blind, Solid Attached)

| Facet | Vertices | Length | Outward `(u, v)` | Role | Opening Width | Evidence Basis |
|---|---|---:|---|---|---:|---|
| `0` | `v0 → v1` | `3.423 m` | `(0.723, 0.691)` SE | **`open_arch`** | `2.140 m` | Contemporary photo `0qhkOk1k...jpeg` & archival stereo view |
| `1` | `v1 → v2` | `3.837 m` | `(0.102, 0.995)` SSE front | **`open_arch`** | `2.140 m` | Primary front arch in contemporary photo |
| `2` | `v2 → v3` | `2.964 m` | `(-0.613, 0.790)` SSW | **`open_arch`** | `1.784 m` | Archival stereo view shows light-through open side arches |
| `3` | `v3 → v4` | `3.637 m` | `(-0.994, 0.110)` WSW | **`open_arch`** | `2.140 m` | Archival stereo view shows open opposing portico |
| `4` | `v4 → v5` | `3.176 m` | `(-0.764, -0.645)` WNW | **`recessed_blind`** | — (`1.85 m` blind niche) | Inferred flank closure adjoining `aisle_wall_west` & `buttress_west_1` |
| `5` | `v5 → v6` | `3.496 m` | `(-0.198, -0.980)` NNW | **`solid_attached`** | — | Interior SW aisle corner closure |
| `6` | `v6 → v7` | `3.545 m` | `(0.598, -0.802)` NNE | **`solid_attached`** | — | Interior nave corner closure |
| `7` | `v7 → v0` | `3.616 m` | `(0.986, -0.168)` ENE | **`solid_attached`** | — | Interior south gable junction closure |

**Summary:** `4` open pointed entrance arches, `1` recessed blind-arch flank wall, `3` solid church-attached closure walls.

---

## 5. Entrance Opening Dimensions & Design

- **Pierced wall:** `saint_andrews_church_aisle_end_west_south` (`u = -13.95 .. -9.175`, `z = -0.62 .. 0.00 m`) pierced directly with `addPointedArchHole(...)` matching the exact portal geometry (preserving outer SA-03 wall bounds).
- **Portal position:** `u = -11.45 m, z = 0.00 m` (world `(-321.828, 0, 132.436)`), aligned directly behind the wide SSE front open arch (`facet 1`, centered at `u = -11.118 m`).
- **Clear opening:** **`1.96 m`** wide, springing at `y = 2.45 m`, apex at `y = 3.55 m`, sill at `floorY = 0.30 m` (stepped stone threshold bridges cleanly to church `interiorFloorY = 0.35 m`).
- **Surround & doors:** Moulded outer stone arch surround + projecting hood mould (`ashlarCarved`), deeply recessed (`0.46 m` behind outer wall plane) restrained dark seasoned teak/oak double doors (`porchTimberDoor`) with central meeting stile, 4 iron strap hinges, and 2 pull rings (`leadCameMetal`). No invented carved door iconography.

---

## 6. Wall Thickness, Plinth, Buttresses, Frieze & Stone Construction

- **Wall thickness:** **`0.58 m`** across every facet (`ExtrudeGeometry` with real pierced arch holes), bonded cleanly at corners `v0..v5` via inward masonry corner piers/plinth drums so zero diagonal light cracks appear.
- **Foundation & plinth:** Solid 8-sided stone slab (`y = 0.00 .. 0.30 m`) + `1.08 m`-high weathered pale warm-grey limestone lower pier plinths (`plinthStone`) matching SA-03 main church masonry — avoiding stark modern contrasting white marble cladding per prompt §7. Each open arch has 2 low outer stone approach steps (`y = 0.00 → 0.09 → 0.16 → 0.30 m`).
- **Arch orders & colonnettes:** Each open arch features a recessed outer carved order, projecting drip-mould hood, inner archivolt order, and flanking engaged round colonnettes (`r = 0.088–0.098 m`, stepped bases, bell impost capitals) supporting the arch springing (`y = 2.34 m`).
- **Battered stepped corner buttresses:** Custom 3D trapezoidal masonry stages at all 4 projecting corners (`v1..v4`), oriented radially along exact exterior angle bisectors: limestone base plinth (`y = 0..1.14 m`, `0.94 m` projection), lower battered shaft (`1.14..3.05 m`), weathered offset cap (`3.05..3.22 m`), upper battered shaft (`3.22..4.74 m`), and sloped top cap (`4.74..4.92 m`). Includes a slender return pilaster at `v5` and a flush low-projection stop pilaster at `v0` (clamped clear of the rose window rim).
- **Cornice & carved foliate frieze:** Projecting lower stone cornice (`y = 4.78..4.94 m`), recessed frieze backing (`4.94..5.26 m`), **39 instanced carved foliate/scroll corbel blocks** (`saint_andrews_church_porch_foliate_frieze`, 1 `InstancedMesh` spanning all 5 exterior facets), and overhanging upper eaves lip (`5.26..5.45 m`), matching the signature carved cornice visible in both contemporary photographs.
- **Interior ceiling soffit:** Closed dark shadow-timber octagonal ceiling deck (`y = 4.64..4.78 m`) preventing hollow sky gaps from upward entrance views.

---

## 7. Roof Form & Evidence

- **Form:** Closed solid **true 8-sided faceted pyramidal roof** (NOT a smooth generic cone and NOT a flat cap), matching the contemporary photo `0qhkOk1k...jpeg` which clearly displays flat sloped triangular facets joined by standing-seam ridges.
- **Dimensions:** Eaves at **`y = 5.45 m`** (`0.28 m` overhang outside masonry, eastern `v0` eave clamped to `u <= -6.70 m`), fascia lip thickness `0.16 m`, apex at **`y = 10.35 m`** (roughly level with the top of the `9.90 m` rose window opening per the photo), plus moulded collar cap & slender vertical finial rod with small orb reaching **`y = 11.15 m`**.
- **Standing-seam ribs:** **8 raised hip ridge ribs** (`saint_andrews_church_porch_roof_rib_0..7`) spanning each octagonal hip from eaves corner to apex (`metalFlashings`).
- **Closed solid geometry:** Verified outward normals on sloped outer facets, vertical fascia lips, and downward-facing underside soffit triangles (`0` degenerate triangles).

---

## 8. Material Treatment (`StAndrewsMaterials.ts`)

| Material | Usage | PBR Profile |
|---|---|---|
| `st_andrews_gizri_ashlar` | Porch wall facets, battered buttresses, frieze backing | Existing SA-03 warm golden-buff ashlar (untouched) |
| `st_andrews_carved_sandstone` | Arch orders, hoods, colonnettes, buttress caps, cornices, 39 frieze corbels | Existing SA-03 dressed buff sandstone (untouched) |
| `st_andrews_plinth_limestone` | Foundation, pier plinths, buttress feet, steps, threshold | Existing SA-03 weathered pale warm-grey limestone (untouched) |
| `st_andrews_porch_roof_metal` *(new SA-05)* | 8-sided standing-seam pyramidal roof | Headless-safe `128×128` `DataTexture` dusty matte brownish-bronze patina (`RGB(124,100,89)`), vertical panel seams & horizontal laps, roughness `0.58–0.84`, metalness `0.28`, normal `0.45` — zero glossy plastic look |
| `st_andrews_porch_timber_door` *(new SA-05)* | Recessed double entrance doors | Headless-safe `128×128` `DataTexture` dark seasoned teak/oak planks (`RGB(74,52,38)`), matte roughness `0.74–0.92`, metalness `0.02` |
| `st_andrews_metal_flashings` | 8 hip ridge ribs, apex collar, finial rod & orb | Existing SA-03 weathered dark zinc/lead |
| `st_andrews_lead_came_metal` | Entrance door stile, strap hinges, pull rings | Existing SA-04 dark pewter-iron |
| `st_andrews_interior_shadow` | Interior ceiling soffit deck | Existing SA-03 deep warm umber |

Zero unverified red sandstone, black granite, or stark white marble materials were introduced.

---

## 9. Integration with Main Church, Rose Window & Future Tower Anchor

- **Parent frame:** `saint_andrews_church_octagonal_porch` sits inside `saint_andrews_church_frame`, reusing the exact SA-02 deterministic axis frame.
- **Rose window clearance:** Elevated porch geometry (`walls`, `cornices`, `roof`, `rib_0`) stops at `u = -6.674 m` (roof body/cornices at `-6.700 m`), leaving **`0.074–0.100 m` clear separation** west of the SA-04 rose window outer surround (`u = -6.600 m`) — 100% unobstructed.
- **SA-03/SA-04 preservation:** All `aisle_end_west_south` outer bounds, `westAisleWall`, `westAisleRoof`, clerestory windows, gablets, buttresses, main roof, north 5-light window, and south rose window remain intact and unchanged.
- **Reserved SA-06 SE tower bay anchor preserved:** `anchors.towerBayCenter = (4.4125, 0, -2.675)`, `towerBaySize = (4.775, 5.35)` — unchanged and separated by `> 8.7 m` horizontally east of the porch. No tower, tower base, or spire geometry was started.
- **Temporary/legacy cleanup:** `reserved_porch_pad` removed (`undefined`); legacy `saint_andrews_church_entry_porch` remains absent (`undefined`).

---

## 10. Geometry Budget & Performance

| Metric | Octagonal Porch Only (`SA-05`) | Full St Andrew’s Kirk (`SA-03..SA-05`) |
|---|---|---|
| Meshes (incl. InstancedMesh) | `142` (`1` InstancedMesh w/ `39` frieze corbels) | `618` |
| Unique / tracked geometries | `81` | `166` |
| Vertices | `15,821` | `87,094` |
| Triangles | `6,300` | `36,218` |
| Non-finite coordinates | `0` | `0` |
| Degenerate triangles | `0` | — |
| Duplicate mesh names | `0` | `0` |
| Owned bundle materials / textures | `8` used by porch (`2` new) | `15` materials / `22` `DataTexture`s |

World bounding box of porch: `[-328.410, 0.000, 125.064]` to `[-316.238, 11.150, 137.102]` m.

---

## 11. Test, TypeScript, Build & Static Check Results

| Check | Command / Tool | Actual Result |
|---|---|---|
| Unit & integration test suite | `./node_modules/.bin/tsx --test src/buildings/heritage/heritageBuilder.test.ts src/buildings/urban/urbanFabric.test.ts src/map/geospatialProcessor.test.ts` | **PASS — 15/15 passed, 0 failed** (`32.49 s`) |
| TypeScript check | `lint_applet` (`tsc --noEmit`) | **PASS — 0 errors** |
| Production build | `compile_applet` (`vite build`) | **PASS — build succeeded** |
| Dev server module serve check | `curl http://localhost:3000/src/buildings/heritage/{StAndrewsPorchBuilder,StAndrewsKirkBuilder,StAndrewsMaterials}.ts` | **PASS — HTTP 200 on all 3 modules** |
| Headless geometry & landmark audit | `./node_modules/.bin/tsx` script on cached Saddar dataset | **PASS — `porchCount=1`, `roseCount=1`, `stPatMeshes=1322`, `stAndCompMeshes=250`, `porchDegen=0`, `kirkNonFinite=0`, `kirkDupes=[]`, `roseRimClearance=0.074 m`** |

*(Initial SA-05 test run caught a test-script bounding-box bug where `InstancedMesh` base geometry at `(0,0,0)` and a rotated world AABB inflated the porch/rose comparison; corrected the assertion to evaluate real transformed geometry bounds directly in `kirkFrame` space and re-verified 15/15 pass.)*

---

## 12. Uncertain or Inferred Details

- **Modern marble plinth vs historic stone plinth:** Contemporary photo `0qhkOk1k...jpeg` shows light grey/white marble cladding on the lower porch buttress/pier bases (documented in SA-01 as a later alteration). Per prompt §7, the model uses cohesive weathered pale warm-grey limestone (`plinthStone`) matching the main church base instead of introducing contrasting white marble.
- **Exact open-arch count on rear-west facets:** Contemporary photo clearly confirms open arches on the SE (`facet 0`) and SSE (`facet 1`) sides, and the archival stereo view shows light passing through opposing arches (`facets 2 & 3`). The WNW rear facet (`facet 4`, adjoining the aisle buttress) is modeled conservatively as a solid wall with a shallow recessed pointed blind arch (`INFERRED`).
- **Original entrance door leaf design:** Not clearly resolved in the exterior photographs; modeled as restrained dark seasoned timber double doors with simple iron strap hinges and pull rings (`INFERRED placeholder`, no elaborate invented carving).
- **Exact frieze carving profile & finial detail:** The rhythmic foliate cornice band is clearly visible in both close-up photos; individual carved scroll silhouettes are stylized efficiently as instanced trapezoidal corbel reliefs. The roof apex carries a slender finial rod and small orb matching the contemporary photo (archival cross tip vs modern weathered rod differs slightly over time).
- **Interior SW aisle wall junction:** Preserving SA-03 `aisle_wall_west` and `aisle_roof_west` keeps clear `1.21–2.65 m` hollow portico depth behind all open arches while intersecting `aisle_roof_west` (`y = 7.98 m` at nave wall) against the steeper octagonal porch roof (`apex = 10.35 m`); the exact interior valley finish should be visually inspected during the later integrated QA gate.
- **Live browser screenshots:** Not performed at this intermediate gate (per instructions).
