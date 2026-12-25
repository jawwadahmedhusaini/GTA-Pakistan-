# SA-09 — St Andrew’s Scottish Kirk: Historically Grounded Interior Reconstruction Report

**Landmark:** St Andrew’s Scottish Kirk (`hero_saint_andrews_church`, OSM `way/782313857`, compound `way/909203137`)  
**Architect / Completion:** T. G. Newnham, 1868  
**Stage:** `SA-09` (interior reconstruction only; no SA-10 work, gameplay, NPCs, or audio added)  
**Coordinate Frame:** Existing deterministic `kirkFrame` (`worldOrigin = (-311.31, 0.00, 127.90)`, `yaw = +23.34°`, `+X` = ENE, `-X` = WSW, `+Z` = SSE rose/porch/tower front, `-Z` = NNW sanctuary/five-light window)

---

## 1. Files Created & Modified

| File | Status | Scope |
| --- | --- | --- |
| `src/buildings/heritage/StAndrewsInteriorBuilder.ts` | Created | Dedicated SA-09 interior builder (`saint_andrews_church_interior`) plus 6 deterministic interior preview camera presets |
| `src/buildings/heritage/StAndrewsMaterials.ts` | Modified | Appended 11 dedicated SA-09 interior PBR materials and 13 procedural `DataTexture`s (all registered for disposal); zero exterior materials altered (including `mutedGlazing`) |
| `src/buildings/heritage/StAndrewsKirkBuilder.ts` | Modified | Removed legacy flat eaves-level soffit (`saint_andrews_church_roof_ceiling_soffit`), added semicircular (`round: true`) arcade openings, mounted `buildStAndrewsInterior`, tracked interior geometries, exposed `interiorCameraPresets`, bumped stage `'SA-08'` → `'SA-09'` |
| `src/buildings/heritage/heritageBuilder.test.ts` | Modified | Updated expected stage assertion to `'SA-09'` and added comprehensive SA-09 interior geometry, clearance, material, lighting, camera preset, duplicate-name, and zero-degenerate-triangle checks |
| `QA/ST_ANDREWS/SA09_INTERIOR_RECONSTRUCTION_REPORT.md` | Created | This report |

No other landmark builders (St Patrick’s Cathedral, Christ the King Monument, Empress Market, parish buildings), roads, terrain, OSM datasets, or global city lighting were modified.

---

## 2. Permitted References Inspected

1. User-attached photograph — upward nave view (The Karachi Walla, Aug 2016): dark reddish-brown diagonal roof boarding, curved-brace hammerbeam trusses on stone wall corbels, five-light sanctuary window with geometric tracery, full-width dark timber reredos dado, WSW pipe organ, ENE octagonal pulpit, white-draped communion table with tall plain cross, high gable vent.
2. User-attached photograph — diagonal nave & east aisle view: semicircular round-headed moulded stone arcade arches, stout clustered stone piers with pale marble lower plinth cladding and plain bell capitals, dark multi-pane aisle windows, tall 2-light clerestory windows, dark timber pews, raised sanctuary, split communion rail, pipe organ, pulpit.
3. User-attached photograph — symmetrical nave axis view: burgundy central runner carpet over pale veined marble tile floor, flanking dark timber pews, stained-glass diamond-quarry five-light window, wainscot reredos with finials, communion rail, white-draped communion table and tall cross, WSW pipe organ, ENE octagonal pulpit, semicircular arcade arches, open curved hammerbeam trusses.
4. Prior project documentation: `QA/ST_ANDREWS/SA08_FINAL_EXTERIOR_INTEGRATION_REPORT.md` and live SA-01..SA-08 geometry.

**Source Exclusion Confirmation:** Zero material was used, cited, or derived from the NED University heritage survey.

---

## 3. Evidenced vs. Documented vs. Inferred vs. Omitted Elements

| Category | Features Implemented / Handled |
| --- | --- |
| **Directly Evidenced by Interior Photographs** | Open pitched dark reddish-brown timber roof boarding; 9 curved-brace hammerbeam trusses with projecting hammerbeams, dentil trim, collars, king-posts, queen struts, and 18 stone wall corbels; semicircular deeply moulded stone arcade arches; clustered piers with pale marble lower plinth cladding and moulded bell capitals; pale veined marble floor; burgundy central aisle runner carpet; dark timber pews with shaped bench ends; dark multi-pane aisle window glazing bars; 2-light clerestory interior reveals; diamond-quarry stained-glass 5-light sanctuary window; full-width dark timber reredos wainscot (12 bays, cornice, finials); split low timber communion rail with turned balusters; white-draped communion table with tall plain cross; WSW pipe organ (3 bays, 19 graded metallic pipes); ENE octagonal carved timber pulpit with brass book rest and 3 entry steps. |
| **Documented Architectural Controls** | Ten-bay nave/aisle plan, ~100 ft nave proportions aligned to existing OSM `way/782313857` envelope, 18 ft southern rose window, opposite five-light Gothic window, solid bell tower occupying east bay 0 (south-east side of sanctuary axis). |
| **Conservative Architectural Inferences (Unseen Areas)** | Interior south entrance door stone jambs, semicircular arch, inner timber door leaf, and central stile framing the WSW octagonal porch opening; subtle backlit smoky-blue interior wash on the south rose window; lean-to dark timber aisle ceilings and bay rafters tucked below exterior terracotta slopes; rear/side sanctuary platform edge returns and simple pew stretcher rails. |
| **Modern Retrofits Intentionally Omitted** | White ceiling fans suspended on long rods, wall-mounted PA loudspeakers, fluorescent tube lights, and modern hanging glass chandeliers visible in contemporary photographs are excluded from the historic 1868 reconstruction. |

---

## 4. Key Geometry, Material & Lighting Decisions

- **Legacy Blocking Ceiling Removed:** SA-03..SA-08 placed a flat eaves-level soffit (`saint_andrews_church_roof_ceiling_soffit` at `y = 11.10–11.24 m`) that sealed off the pitched timber roof and upper gable vents. Removing it exposes the full open pitched timber ceiling up to `16.73 m` ridge and the high gable vents (`12.15–14.50 m`).
- **Arcade Arches Aligned to Photos:** Updated `StAndrewsKirkBuilder.ts` arcade openings to semicircular arches (`round: true`, `springY = 4.45 m`) matching the interior photographs, lined on both nave and aisle faces with concentric moulded stone archivolt rings (`10` west bays, `9` unobstructed east bays; east bay 0 backed by solid bell tower `tower_masonry_lower_west`).
- **Tower-Occluded Clerestory Handling:** East bay 0 clerestory interior backing uses `materials.interiorShadow` (no emissive daylight glazing and no bars/tracery) because the solid tower lower shaft sits directly outside it.
- **North Five-Light Window Separation:** `saint_andrews_church_interior_north_stained_glass` sits at `z = -36.791 m`, strictly `+5.3 cm` inward of exterior `north_window_glazing_main` (`z = -36.878..-36.844 m`), avoiding z-fighting while preserving all SA-07 exterior tracery.
- **Sanctuary Layout Clearances:** Pipe organ sits at `x: [-8.215, -5.635]` (`0.24 m` clear of west nave wall, `0.29 m` clear of 5-light window); octagonal pulpit sits at `drum x: [-1.005, +0.755]` (`0.45 m` clear of east nave wall, `0.80 m` clear of 5-light window); pews span `x: [-7.967, +0.817]` (`0.368 m` clear of marble pier plinths) with a `1.88 m` clear central aisle.
- **Materials (`StAndrewsMaterials.ts`):** Added 11 dedicated interior PBR materials (`interiorFloorMarble`, `interiorCarpetBurgundy`, `interiorRoofTimber`, `interiorDarkTimber`, `interiorPierMarble`, `interiorAltarLinen`, `interiorOrganPipe`, `interiorBrassTrim`, `interiorClerestoryGlass`, `interiorSanctuaryGlass`, `interiorRoseDaylightGlass`) backed by 13 procedural `DataTexture`s. Exterior `mutedGlazing` remains recessed (`emissiveIntensity <= 0.05`).
- **Localized Daylight Fill:** 4 non-shadow-casting `PointLight`s strictly inside the nave (`saint_andrews_church_daylight_south_rose`: `intensity 12`, `distance 22`; `nave_mid_s`: `14`, `24`; `nave_mid_n`: `14`, `24`; `sanctuary`: `16`, `22`; all `decay = 2`, `castShadow = false`).

---

## 5. Defects Caught & Fixed During SA-09 Self-Audit

1. **Degenerate `LatheGeometry` Pole Triangles (`1,048` → `0`):** Bell capitals (`18 × 36 = 648`) and turned balusters (`20 × 20 = 400`) originally closed to radius `0.0`. Updated inner pole radii to `0.004 m`, eliminating 100% of degenerate triangles across the entire church (`0` interior, `0` exterior).
2. **End-Gable Arch Rib Crossing 3-Light Gable Vents:** Reusing the bay arch rib (`crownY = 13.68..13.975 m`) sliced horizontally across the upper quarter of the north and south 3-light gable vents (`y = 12.15–14.50 m`). Introduced a dedicated `endArchRibGeo` (`crownY = 14.68 m`, `ribDepth = 0.24 m`) whose minimum height over the full vent width (`x ∈ [-4.355, -2.795]`) is **`14.566 m`** (`+6.6 cm` clear above vent head, `+18 cm` clear at apex).
3. **Aisle Ceiling Z-Extent Tightened:** Clamped `westAisleCeiling` (`z: [-36.681, -0.620]`) and `eastAisleCeiling` (`z: [-36.681, -5.350]`) strictly inside the inner masonry end walls (previously west extended to `-36.983` / `-0.500`).
4. **Geometry Helper Fixes:** Corrected `createPointedArchFaceGeo` arch-symmetry evaluation (`|x|/hw`), flipped pew backrest tilt (`-0.14 → +0.14 rad`) to meet cap rails cleanly, and removed dead local variables from `createCurvedBraceRibGeo`.

---

## 6. Interior Dimensions & Preview Camera Presets

### Verified `kirkFrame` Interior Envelope
- Nave clear width: **`9.76 m`** (`x: [-8.455, +1.305]`, center `uCenter = -3.575`)
- Nave clear length: **`35.91 m`** (`z: [-36.631, -0.720]`)
- Side aisles: **`4.155 m`** clear width each (west `x: [-13.330, -9.175]`, east `x: [+2.025, +6.180]`, east starting at `z = -5.350` behind tower)
- Floor surface: `y = 0.366 m` (marble top), burgundy runner top `y = 0.374 m`, sanctuary step 1 `y = 0.518 m`, sanctuary platform `y = 0.688 m`
- Open ridge boarding peak: `y = 16.73 m` (eaves `y = 11.09 m`)
- WSW entrance door inner leaf: `x: [-12.400, -10.500], y: [0.368, 3.520], z = -0.480` (aligned with `porch_entrance_door` at `z: [-0.460, -0.380]`)

### 6 Exposed Preview Camera Views (`group.userData.interiorCameraPresets`)

| Preset ID | `kirkFrame` Position `(x, y, z)` | `kirkFrame` Target `(x, y, z)` | World Position `(x, y, z)` | World Target `(x, y, z)` | FOV |
| --- | --- | --- | --- | --- | --- |
| `entrance_looking_down_nave` | `(-6.17, 2.20, -2.60)` | `(-3.42, 3.55, -34.50)` | `(-318.01, 2.20, 127.96)` | `(-328.13, 3.55, 97.58)` | `58°` |
| `central_nave_arcade_aisles` | `(-3.47, 2.10, -12.50)` | `(-3.57, 4.15, -35.80)` | `(-319.46, 2.10, 117.80)` | `(-328.78, 4.15, 96.45)` | `62°` |
| `sanctuary_closeup` | `(-3.12, 2.25, -24.50)` | `(-3.72, 3.65, -36.50)` | `(-323.89, 2.25, 106.64)` | `(-329.19, 3.65, 95.86)` | `54°` |
| `looking_back_toward_entrance` | `(-3.32, 2.35, -30.50)` | `(-4.13, 5.15, -0.70)` | `(-326.45, 2.35, 101.21)` | `(-315.38, 5.15, 128.89)` | `60°` |
| `clerestory_and_roof_trusses` | `(-3.57, 2.65, -10.50)` | `(-3.37, 12.60, -26.50)` | `(-318.76, 2.65, 119.68)` | `(-324.91, 12.60, 104.90)` | `64°` |
| `detail_masonry_capital_timber_floor` | `(-1.57, 2.00, -16.80)` | `(2.02, 3.90, -20.50)` | `(-319.42, 2.00, 113.10)` | `(-317.58, 3.90, 108.27)` | `52°` |

---

## 7. Automated Verification & Performance Census

### Verification Commands (All Passing)
- `./node_modules/.bin/tsx --test src/buildings/heritage/heritageBuilder.test.ts src/buildings/urban/urbanFabric.test.ts src/map/geospatialProcessor.test.ts`: **15 / 15 tests passed (`0` failed)**
- `compile_applet` (`npm run build`): **Build succeeded**
- `lint_applet` (`tsc --noEmit`): **Passed with zero errors**
- Dev readiness (`GET http://127.0.0.1:3000/api/ready`): **`200`**

### Geometry & Performance Census (`hero_saint_andrews_church`)
- **Total church (exterior + interior):** `1,560` standard meshes, `16` instanced meshes, `219,882` vertices, `99,063` triangles (pre-end-arch refinement; `+1` shared geometry for `endArchRibGeo`).
- **Interior subset (`saint_andrews_church_interior`):** `667` standard meshes, `5` instanced meshes (all `32` pews = `5` draw calls), `89,891` vertices, `43,315` triangles, `4` non-shadow-casting `PointLight`s.
- **Integrity:** `0` degenerate triangles across entire church, `0` NaN/non-finite vertices or normals, `0` unnamed meshes, `0` duplicate mesh names.

---

## 8. Visual Review Status & Known Limitations

- **Visual Review Status (Honest Disclosure):** In-container headless Chromium (`playwright-cli`) was **not** run against the full 2 km × 2 km Saddar Three.js scene because software CPU WebGL (SwiftShader) stalls and times out on that full scene in this environment. Accordingly, **visual acceptance is NOT claimed here** solely on the basis of automated tests. All structural alignment, normals, bounds, clearances, and light parameters were verified mathematically in headless Node (`tsx`), and all 6 preview camera viewpoints above are provided for GPU visual inspection in the live app.
- **Known Limitations & Unresolved Historical Questions:**
  1. Exact 1868 pew spacing, historic pulpit stair geometry, and original organ pipe arrangement/finish before 20th-century maintenance are inferred conservatively from modern photographs.
  2. The 18 ft southern rose window’s interior glazing colouration could not be directly inspected from the three attached photographs (all oriented NNW toward the sanctuary); a restrained translucent smoky-blue interior wash is used.
  3. The high gable vents currently remain backed by their opaque exterior SA-07 backing plate; adding pierced louvred light leakage can be evaluated during visual review if desired.
  4. The interior fill `PointLight` intensities (`12–16`, `decay = 2`) are calibrated conservatively against Three.js physical units and should be checked visually in GPU daylight rendering.

---

## 9. Preservation Confirmation

- **Exterior architecture (SA-03..SA-08):** Preserved unchanged (aside from updating the arcade opening curve to semicircular to match interior photographic evidence and removing the hidden internal flat soffit).
- **Geographic position, orientation, and OSM footprint (`way/782313857` / `way/909203137`):** Preserved unchanged.
- **Other landmarks (St Patrick’s Cathedral, Christ the King Monument, Empress Market, parish buildings), roads, terrain, and surrounding buildings:** Untouched and verified via existing regression assertions.
