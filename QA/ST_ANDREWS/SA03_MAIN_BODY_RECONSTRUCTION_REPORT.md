# SA-03 — St Andrew’s Scottish Kirk: Main Church Body Reconstruction

**Workstream:** St Andrew’s Scottish Kirk, Saddar, Karachi (1867–1868, T. G. Newnham)  
**Target Building OSM ID:** `way/782313857` (*Saint Andrew’s Church*)  
**Target Compound OSM ID:** `way/909203137` (*Saint Andrew’s Church Compound*, preserved unchanged)  
**Dedicated Builder:** `src/buildings/heritage/StAndrewsKirkBuilder.ts`  
**Previous Gates:** SA-01 (audit) & SA-02 (independent builder extraction & dispatch separation)  
**Current Gate:** SA-03  
**Overall SA-03 Verdict:** **PASS** (code, geometry invariants, tests, TypeScript check, production build)  
**SA-04 Started:** **NO**

> **Strict Reference Exclusions:** Zero NED University heritage survey materials were accessed, cited, or used. The 1988 wooden-roof replacement noted in the Dawn article's preceding St Brookes section is **not** attributed to St Andrew’s in this report or model.

---

## 1. Files Created & Modified

| File | Action | Purpose |
|---|---|---|
| `src/buildings/heritage/StAndrewsMaterials.ts` | Created | Dedicated, headless-safe (`DataTexture`) PBR materials for St Andrew’s (`ashlarStone`, `ashlarCarved`, `plinthStone`, `terracottaRoof`, `mutedGlazing`, `interiorShadow`, `metalFlashings`) with zero mutations to shared `HeritageMaterials` |
| `src/buildings/heritage/StAndrewsKirkBuilder.ts` | Modified | Replaced extracted SA-01 baseline geometry with true 3D SA-03 nave, stepped side aisles, interior pointed-arch arcades, 10-bay clerestory with transverse gablets & triangular dormer roofs, solid sloped raking buttresses, dual-slope terracotta roof, pierced SSE rose-window & NNW 5-light window openings, low articulated NW polygonal wing, and explicit reserved SA-04..SA-06 anchors |
| `src/buildings/heritage/heritageBuilder.test.ts` | Modified | Extended SA-02 test block with SA-03 structural hierarchy, opening orientation, 10-per-side clerestory count, buttress count, roof slope/ridge height, footprint containment, finite vertex/normal, legacy removal, material isolation, and anchor determinism checks |
| `QA/ST_ANDREWS/SA03_MAIN_BODY_RECONSTRUCTION_REPORT.md` | Created | This completion report |

**Untouched:** `SaddarLandmarksBuilder.ts`, `HeritageMaterials.ts`, `polygonGeometry.ts`, `StPatricksCathedralBuilder.ts`, `ChristTheKingMonumentBuilder.ts`, `StPatricksCompoundBuilder.ts`, `StPatricksParishBuildingsBuilder.ts`, `EmpressMarketBuilder.ts`, `way/909203137` compound builder, `data/karachi-cache/*`, `package.json`, dependencies, and rendering/exposure config.

---

## 2. Existing Geometry Removed, Replaced, Disabled, or Retained

| Legacy Element (SA-01 / SA-02) | SA-03 Action | Reason |
|---|---|---|
| Flat full-footprint `12.4 m` extruded sandstone block (`_nave`) | **Replaced** | Replaced with distinct stepped nave, lower aisles, raised clerestory, arcades, and gables |
| Wrong-wall rose window portal on ENE long wall (`_gothic_rose_portal`) | **Removed** | Historically wrong wall (`DEF-SA-01` / `DEF-SA-04`); replaced by real circular opening on SSE gable |
| Hallucinated `saint_andrews_gable_bellcote` & Celtic cross | **Removed** | Historically unsupported (`DEF-SA-05`) |
| Misplaced NW square bell tower & spire (`_bell_tower`, `_spire`, `_tbutt_*`, `_belfry_*`) | **Removed / Isolated** | Historically wrong location (`DEF-SA-03`); clean SE tower-bay plinth & junction closure reserved for SA-04 |
| Blank `13.05 m` south octagonal porch silo (`edges 0..4`) | **Removed / Isolated** | Wrong height & unarticulated (`DEF-SA-02`); ground-plan plinth pad reserved for SA-05 |
| Blank `13.05 m` NW polygonal silo (`edges 6..11`) | **Replaced** | Articulated low single-story aisle-height wing (`5.25 m` wall, `7.05 m` conical terracotta cap); exact historical role remains `UNVERIFIED` |
| Unverified `redSandstoneTrim` cornices & `darkGranitePlinth` lower buttresses | **Removed** | Replaced by cohesive golden-buff Gizri sandstone & pale warm-grey limestone plinth (`DEF-SA-09`) |
| Inset `heritageRoofTile` roof hidden behind flat horizontal parapet | **Replaced** | Replaced by flush full-length dual-slope terracotta gable roof meeting both exposed gables cleanly (`DEF-SA-08`) |
| Perimeter ground stone apron (`urbanStoneApron`, 30 meshes) | **Retained** | Preserves exact ground seam around OSM footprint without altering shared materials |

Verified removed via automated tests: `saint_andrews_gable_bellcote`, `saint_andrews_church_bell_tower`, `saint_andrews_church_spire`, `saint_andrews_church_entry_porch` are all absent from `hero_saint_andrews_church`.

---

## 3. Main Nave & Side Aisle Dimensioning (Reconciled with OSM `way/782313857`)

All geometry is built inside `saint_andrews_church_frame`, positioned at `axisFrame.origin` (`(-311.315, 0, 127.900)`) and rotated by `axisFrame.yawRadians` (`0.4073 rad`), where:
- **`+X` = ENE (`eastSideDir`)**, **`-X` = WSW**
- **`+Z` = SSE (`southDir`, front rose-window gable)**, **`-Z` = NNW (opposite 5-light window gable)**
- **`+Y` = World Up (`0.00 m` ground datum)**

Projecting all 15 OSM vertices into `kirkFrame` local `(u, v)` coordinates yielded:
- Outer ENE wall (`edge 13→14`): `u = +6.85 m`, `v = -37.39 .. +0.02 m`
- Outer WSW wall (`edge 5→6`): `u = -14.04 m`, `v = -33.73 .. -5.02 m`
- Total cross-section span: **`20.89 m`** (`68.5 ft`); modeled outer envelope `u = -13.95 .. +6.80 m` (**`20.75 m`**)
- Symmetric centerline: **`uCenter = -3.575 m`**
- **Central Nave outer width:** **`11.20 m`** (`u = -9.175 .. +2.025 m`), `0.72 m` wall thickness (**`9.76 m`** clear interior span). Notably, `u = -9.175 m` aligns within `3.5 cm` of OSM vertex `v01` (`u = -9.21 m`).
- **Side Aisles (WSW & ENE):** **`4.775 m`** wide each (symmetric), `0.62 m` outer wall thickness (**`4.155 m`** clear interior span).
- **Longitudinal Bay Rhythm (10 bays total):**
  - **Bay 0 (south, tower/porch bay):** `v = -5.35 .. 0.00 m` (`5.35 m`)
  - **Bays 1..9 (main flank):** `9 × 3.556 m` = **`32.00 m` (`105.0 ft`)** (`v = -37.35 .. -5.35 m`) — reconciles the historical *"nave over 100 ft long"* figure directly with the **9 visible bays behind the tower** observed in both the archival SE stereo photo and contemporary ENE photo!

---

## 4. Vertical Datum Interpretation

| Vertical Datum | Height (`y`) | Basis & Verification Status |
|---|---:|---|
| Ground datum | `0.00 m` | Shared Saddar open-world ground plane (`VERIFIED`) |
| Interior raised masonry floor | `0.35 m` | Raised podium slab (`INFERRED`) |
| Lower stone plinth top | `1.05 m` | Proportioned from contemporary south & ENE photos (`VERIFIED` proportion, exact cm `INFERRED`) |
| Side aisle eaves / cornice | `4.95 m` | Below raking buttress outer cap (`INFERRED` from photo proportions) |
| Side aisle parapet top | `5.58 m` | Low frieze parapet along outer aisle walls (`INFERRED` from photo proportions) |
| Arcade pier impost / arch apex | `4.45 m / 6.85 m` | Structural nave–aisle separation (`INFERRED`) |
| Aisle lean-to roof top at nave wall | `7.98 m` | Clears aisle windows & sits below clerestory sills (`INFERRED`) |
| Clerestory sill / spring / apex | `8.48 m / 10.02 m / 10.82 m` | Raised nave window band above aisle roof (`VERIFIED` presence, exact m `INFERRED`) |
| **Main nave / clerestory wall eaves** | **`11.15 m`** | Reconciles legacy `naveH = 12.4 m`: legacy value approximates gablet peak height rather than eaves! |
| **Clerestory transverse gablet apex** | **`12.62 m`** (`13.05 m` finial) | Matches the signature saw-tooth gablets observed in both side-elevation photos (`VERIFIED` form, exact m `INFERRED`) |
| **Main roof ridge height** | **`17.07 m` (`56.0 ft`)** | Historical 56-ft ridge figure; produces a **`46.6°` roof pitch**, matching both the SSE gable triangle and ENE side-elevation photos (`PARTIALLY VERIFIED`) |
| Gable stone coping / apex finial | `17.41 m / 18.14 m` | Matches stone apex block visible on south gable (`INFERRED` exact height) |

---

## 5. Coordinate-Frame & Footprint Verification

- Reuses SA-02 `resolveStAndrewsAxisFrame()` **without modification**.
- South gable opening (`rose_opening_outer_trim`) world position: **`(-314.61, 7.15, 129.30)`**
- Opposite north gable opening (`north_window_glazing`) world position: **`(-329.22, [4.65..10.45], 95.42)`**
- Signed displacement along `axisFrame.southDir`: **`> 32.0 m`** (strictly SSE front vs NNW rear).
- `saint_andrews_church_frame` world bounding box: `[-338.87, 0.00, 90.04]` to `[-304.99, 18.14, 133.63]` — fits tightly inside `way/782313857` (plus `~1.0–1.2 m` projecting masonry buttress piers).
- Overall `hero_saint_andrews_church` bounding box (including perimeter ground apron & NW wing): `[-346.05, 0.00, 86.64]` to `[-301.00, 18.14, 139.89]`.

---

## 6. Clerestory Window Arrangement & Internal Arcades

- **Clerestory walls:** Built as true `0.72 m`-thick `THREE.Shape` extrusions (`createPiercedLongitudinalWallGeometry`) with **10 actual pierced pointed-arch window holes per side (20 total)**.
- **Each clerestory window group** (`saint_andrews_church_clerestory_window_{east,west}_{0..9}`) includes:
  - Real `0.72 m` stone reveal depth
  - Projecting stone sill & vertical central stone mullion
  - Projecting pointed drip-mould hood arch
  - Recessed `mutedGlazing` plane (`0.42 m` behind outer wall face — zero flat surface decals)
- **Signature transverse clerestory gablets** (observed in contemporary ENE & archival SE stereo photos):
  - **9 gablets on ENE** (`bays 1..9`, directly behind reserved SE tower bay)
  - **10 gablets on WSW** (`bays 0..9`, unobstructed flank)
  - Each gablet has a thick stone triangle wall, **true triangular prism terracotta dormer roof** (`createGabletDormerRoofGeometry`) tying cleanly into the main roof slope, pitched stone copings, and apex finial block.
- **Internal structural arcades:** Thick (`0.72 m`) pierced 10-bay pointed-arch spandrel walls on both nave flanks supported on **18 masonry piers** (9 interior divisions × 2 sides) with stepped plinth bases, cylindrical shafts, and impost caps (`zero` invented carved capitals).
- **Lower side aisle windows:** **9** pierced recessed pointed-arch windows on ENE (`bays 1..9`) and **8** on WSW (`bays 1..8`, avoiding NW wing overlap at bay 9), each with unique indexed mesh names, stone sill, hood mould, central mullion, and recessed `mutedGlazing`.

---

## 7. Buttress Construction

- Built using custom extruded solid side-profile geometry (`createRakingButtressGeometry`, `0.78 m` thick) matching the **observed solid sloped raking masonry buttress piers** in both side-elevation photographs — **not** open airy flying-buttress arches and **zero** ornamental pinnacles.
- Each buttress integrates:
  1. Stepped lower battered vertical aisle pier (plinth offset at `1.05 m`, weathered setback cap at `3.24 m`).
  2. Solid sloped raking masonry spur rising diagonally across the lean-to aisle roof from outer pier (`y = 5.55 m`) straight into the clerestory wall (`y = 10.65 m`) directly between every transverse gablet.
  3. Sloped dressed-sandstone coping cap following the exact angle of the raking wall.
- Counts: **10 buttresses on ENE** (`bay lines 1..10`) and **9 buttresses on WSW** (`bay lines 1..9`).
- Aisle parapet frieze: **2 `InstancedMesh` runs (74 instances total)** evoking the rhythmic carved eaves frieze band visible in the side-elevation photos.

---

## 8. Roof Construction & End Gables

- **Main roof (`saint_andrews_church_roof`):** Two **separate thick (`0.26 m`) sloped slab surfaces** (`_roof_slope_east`, `_roof_slope_west`) rising at `~46.6°` to the **`17.07 m` (`56 ft`)** ridge with terracotta tile UVs aligned strictly down-slope (horizontal overlap lines, ribs running vertically down the roof pitch).
- Includes continuous **half-round terracotta ridge cap**, weathered dark-zinc **eaves gutters** (`metalFlashings`), dark interior **ceiling soffit deck** closing eaves undersides, and **weathered zinc wall flashings** where both sloped aisle lean-to roofs (`0.22 m` thick) tuck into the clerestory walls.
- **SSE & NNW Gables:** Full-height `0.72 m`-thick stone gable walls extruded cleanly flush with the pitched roof, framed by protruding sloped **stone verge copings** and carved **apex finial blocks**.

---

## 9. Material Assignments & Techniques (`StAndrewsMaterials.ts`)

All 7 dedicated materials use zero-DOM **`DataTexture`** synthesis (`SRGBColorSpace` on albedo, `NoColorSpace` on normal/roughness maps, `anisotropy: 8`, `generateMipmaps: true`, tri-planar box UVs in world meters so ashlar courses stay strictly horizontal):

| Material | Mesh Count | PBR Profile | Visual Basis |
|---|---:|---|---|
| `st_andrews_gizri_ashlar` | 50 | Golden-buff ashlar `RGB(181,156,121)`, 10 courses, mortar `RGB(143,126,98)`, roughness `0.80–0.97`, metalness `0.02`, normal `0.82` | Contemporary SSE & ENE photos |
| `st_andrews_carved_sandstone` | 265 | Dressed buff sandstone `RGB(191,168,132)`, tighter joints, roughness `0.76–0.95`, metalness `0.02`, normal `0.68` | Copings, sills, mullions, hoods, piers, gablets |
| `st_andrews_plinth_limestone` | 26 | Weathered pale warm-grey limestone `RGB(170,161,146)`, roughness `0.84–0.97`, metalness `0.02`, normal `0.72` | Lower plinth visible in contemporary photos |
| `st_andrews_terracotta_roof` | 25 | Dusty weathered Mangalore-style terracotta `RGB(138,93,76)`, ribbed normal `0.95`, matte clay roughness `0.79–0.96`, metalness `0.03` | Contemporary ENE side-elevation photo |
| `st_andrews_muted_glazing` | 39 | Non-emissive dark slate-blue architectural glass (`0x2d3f48`, roughness `0.18`, metalness `0.15`, clearcoat `0.65`) | Temporary recessed glazing placeholder (SA-06+) |
| `st_andrews_interior_shadow` | 2 | Deep warm umber (`0x3b3024`, roughness `0.94`, metalness `0.01`) | Soffits & reserved tower bay interior closure |
| `st_andrews_metal_flashings` | 4 | Weathered dark zinc/lead (`0x4b423a`, roughness `0.56`, metalness `0.62`) | Eaves gutters & aisle roof flashings |
| `urbanStoneApron` (read-only shared) | 30 | Unchanged shared HeritageMaterials | Ground perimeter stone apron |

Zero `redSandstoneTrim` and zero `darkGranitePlinth` meshes appear anywhere on St Andrew’s.

---

## 10. Geometry & Rendering Performance

Measured via headless Three.js scene-graph inspection on `buildStAndrewsKirk()`:
- **Total meshes:** `441` (including `2` `InstancedMesh` frieze bands totaling `74` instances)
- **Unique mesh names:** **100%** (`duplicateMeshNames: 0`)
- **Tracked reusable `BufferGeometry` count:** `80` (shared across repeated piers, buttresses, gablets, mullions, hoods, sills, glass panels)
- **Owned dedicated materials:** `7` (**12** `DataTexture` maps, ~2.5 MB total GPU texture footprint)
- **Total vertices:** `49,805`
- **Total triangles:** `20,506`
- **Non-finite vertex positions / normals:** **`0`**
- **Disposal:** `result.dispose()` (also stored on `group.userData.disposeResources`) disposes all owned geometries, materials, and textures cleanly.

---

## 11. Test Commands, TypeScript & Build Results

### Unit & Integration Tests
Command:
```bash
./node_modules/.bin/tsx --test src/buildings/heritage/heritageBuilder.test.ts src/buildings/urban/urbanFabric.test.ts src/map/geospatialProcessor.test.ts
```
- **Exit code:** `0`
- **Result:** **15 tests, 15 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo** (`duration_ms: 32718.97`)
  - `heritageBuilder.test.ts`: **5/5 PASS** (including all new SA-03 checks + St Patrick’s, Christ the King, compound & Empress Market regressions)
  - `urbanFabric.test.ts`: **3/3 PASS**
  - `geospatialProcessor.test.ts`: **7/7 PASS**

### TypeScript & Production Build
- **`lint_applet` (`tsc --noEmit`):** **PASS** (0 errors)
- **`compile_applet` (`vite build`):** **PASS** (*"Build succeeded - the applet is compiled"*)

---

## 12. Known Limitations & Unresolved Historical Uncertainties

1. **NW polygonal projection (`edges 6..12`, `saint_andrews_church_nw_projection`):** Articulated cleanly as a low aisle-height stone wing with a conical terracotta roof (`5.25 m` wall / `7.05 m` peak), avoiding the legacy `13 m` blank silo — however its exact historical function (vestry, stair turret, secondary porch) and exact roof form remain **`UNVERIFIED`**.
2. **Temporary window placeholders:** The pierced `18 ft` (`5.49 m`) south rose window, `3.80 × 5.80 m` north 5-light opening, 20 clerestory windows, and 17 aisle windows use recessed muted glazing placeholders without final carved tracery or stained glass (deferred to SA-06+).
3. **Tower & porch intentionally unbuilt in SA-03:** The reserved SE tower bay (`bay 0`, ENE) and SW octagonal porch zone (`edges 0..4`, WSW) currently show clean temporary masonry closures and plinth pads only — full reconstruction belongs to SA-04 and SA-05.
4. **Live browser visual inspection:** Not performed at this intermediate gate (per instructions). Final multi-angle and interior visual verification belongs to later gates.
5. **Pre-existing disk cache note (SP-11):** `data/karachi-cache/processed-karachi-saddar-v1.json` retains `"category": "mosque"` on disk for `way/782313857`; `MapCacheService` normalizes it to `"church"` in memory on load.
6. **Exact vertical calibration:** Wall eaves (`11.15 m`), aisle eaves (`4.95 m`), and gablet peak (`12.62 m`) are calibrated to match the historical `56 ft` (`17.07 m`) ridge figure and photographic proportions — not direct laser-surveyed heights.

---

## 13. Reserved Interfaces & Deterministic Anchors for SA-04..SA-06

Exported on `result.anchors` AND `group.userData.anchors` (coordinates in `saint_andrews_church_frame` local meters):

| Anchor | Local `(x, y, z)` | Size / Diameter | Next Stage |
|---|---|---|---|
| `towerBayCenter` | `(4.4125, 0, -2.675)` | `4.775 × 5.35 m` | **SA-04:** Bell tower & octagonal stone spire (remove `reserved_tower_arcade_closure` & `reserved_tower_junction_wall` when attaching!) |
| `porchCenter` | `(-12.732, 0, 0.242)` | OSM `edges 0..4` (`axisFrame.southPorchEdges`) | **SA-05:** Octagonal entrance porch, arches, foliate frieze, conical roof & marble plinth |
| `roseWindowCenter` | `(-3.575, 7.15, 0)` | Diameter **`5.49 m` (`18 ft`)** | **SA-06:** 16-spoke carved floral petal tracery rose window (replaces `rose_opening_glazing`) |
| `gableVentCenter` | `(-3.575, 12.15, 0)` | ~`1.4 × 2.4 m` reserved zone | **SA-06:** 3-light trefoil louvered gable vent above rose window |
| `northWindowCenter` | `(-3.575, 7.55, -37.351)` | **`3.80 × 5.80 m`** pointed arch | **SA-06:** 5-light geometrically traced stained-glass window (replaces `north_window_glazing`) |
| `nwProjectionCenter` | `(-13.806, 0, -38.646)` | OSM `edges 6..12` | Later historical verification / refinement |

**SA-03 complete. SA-04 has NOT been started — awaiting next instruction.**
