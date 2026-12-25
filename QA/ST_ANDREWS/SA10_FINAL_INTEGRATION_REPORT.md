# SA-10 — St Andrew’s Scottish Kirk: Final Architectural Integration Report

**Landmark:** St Andrew’s Scottish Kirk (`hero_saint_andrews_church`, OSM `way/782313857`, compound `way/909203137`)  
**Architect / Completion:** T. G. Newnham, 1868  
**Stage:** `SA-10` (final exterior–interior integration; zero redesigns, zero invented features)  
**Coordinate Frame:** Preserved deterministic `kirkFrame` (`origin = (-311.315, 0.000, 127.900)`, `yaw = +23.3374°`, `+X` = ENE, `-X` = WSW, `+Z` = SSE rose/porch/tower front, `-Z` = NNW sanctuary/five-light window)  
**Source Exclusion Confirmation:** Zero material used, cited, or derived from the NED University heritage survey.

---

## 1. Files Modified & Created

| File | Change Summary |
| --- | --- |
| `src/buildings/heritage/StAndrewsInteriorBuilder.ts` | Eliminated coplanar z-fighting and 1 cm south overhang on `interior_vestibule_floor` (butted flush at `z = -0.640` to `-0.020`); extended `interior_marble_floor` by `+4 cm` total width so it seats `2 cm` cleanly inside both outer aisle walls (closing 2 cm hairline plinth strip); added `buildStAndrewsIntegrationCameraPresets` exposing all 8 required SA-10 reproducible camera presets |
| `src/buildings/heritage/StAndrewsMaterials.ts` | Switched interior-only `interiorSanctuaryGlass` and `interiorRoseDaylightGlass` from `THREE.DoubleSide` to `THREE.FrontSide` to eliminate unnecessary backside overdraw |
| `src/buildings/heritage/StAndrewsKirkBuilder.ts` | Exposed `sa10CameraPresets` on build result and `group.userData`, preserved `interiorCameraPresets`, and updated `group.userData.stage` to `'SA-10'` |
| `src/buildings/heritage/heritageBuilder.test.ts` | Updated stage assertion to `'SA-10'` and added focused SA-10 assertions for floor seam/z-fighting closure, `FrontSide` glazing backing, all 9 hammerbeam truss bearings, and all 8 camera presets |
| `QA/ST_ANDREWS/SA10_FINAL_INTEGRATION_REPORT.md` | This report |

---

## 2. Complete Interior–Exterior Interface Audit

| Interface | Verified `kirkFrame` Relationship | Result |
| --- | --- | --- |
| Clerestory wall ↔ interior daylight glazing | Exterior glass `x: [-8.785, -8.725]` (W), interior `cl_glass` `x = -8.695` (`+3 cm` clear inward separation); east bay 0 uses `interiorShadow` behind solid tower | **Clean** |
| Aisle outer walls ↔ interior aisle glazing | Exterior glass `x: [-13.640, -13.580]` (W), interior `aisle_glass` `x = -13.550` (`+3 cm` clear inward separation) | **Clean** |
| South rose window ↔ interior daylight wash | `rose_outer_ring` `z: [-0.740, +0.085]`, `rose_glazing_main` `z = -0.480`, `rose_glazing_border_*` `z = -0.488`, `interior_rose_daylight` `z = -0.550` (`+6.2 cm` inward, radius `2.585 m < 2.745 m` opening, zero light leak) | **Clean** |
| Opposite NNW 5-light window ↔ stained glass | Exterior 5 lancets `z: [-36.889, -36.853]` & tracery head `[-36.878, -36.844]`; interior `north_stained_glass` `z = -36.791` (`+5.3 cm` inward, full height `[4.690, 10.330]`) | **Clean** |
| Main roof slopes ↔ interior roof boarding | Exterior slopes span to `17.07 m` ridge; interior pitched boarding spans `11.06..16.76 m` cleanly beneath exterior slabs with zero flat soffit obstruction | **Clean** |
| Nave ↔ side-aisle lean-to roof junctions | East aisle roof `[1.965, 4.765, -37.311]..[6.760, 7.980, -5.390]`, interior ceiling `[1.982, 4.657, -36.681]..[6.303, 7.753, -5.350]`; west ceiling `[-13.453, 4.657, -36.681]..[-9.132, 7.753, -0.620]` | **Clean** |
| Bell tower ↔ nave / east aisle bay 0 | `tower_masonry_lower_west` `[2.025, 0.350, -5.350]..[2.745, 11.400, 0.000]` completely seals east bay 0 arcade & clerestory; `lower_north` `z: [-5.350, -4.630]` butts flush to east aisle wall & roof | **Clean** |
| Octagonal porch ↔ entrance door ↔ vestibule | `aisle_end_west_south` grounded to `y = 0.000`; `porch_entrance_door` `z: [-0.460, -0.380]`, `inner_leaf` `z = -0.480`, jambs `z: [-0.790, -0.570]` | **Clean** |
| Marble floor ↔ vestibule floor | Previously **coplanar overlap** over `z ∈ [-0.790, -0.640]` at `y = 0.3660 m` + **`+1 cm` overhang** past `z = 0.000`. **Fixed:** vestibule now spans `z ∈ [-0.640, -0.020]` flush against `mainFloor.max.z` | **Fixed** |
| Marble floor ↔ outer aisle walls | Previously `2 cm` short of aisle inner faces (`-13.310` vs `-13.330`). **Fixed:** widened to `[-13.350, +6.200]` (`2 cm` embedded inside masonry) | **Fixed** |
| Sanctuary platform ↔ north end wall | `sanctuary_platform` `x: [-8.495, +1.345]` embeds `4 cm` into both inner nave walls; `reredos_back` `z: [-36.596, -36.506]` seated cleanly on `sanctTopY = 0.688 m` | **Clean** |
| NW projection wing ↔ west bay 9 | `nw_projection_wall` `[-16.664, 1.050, -41.105]..[-10.415, 5.250, -33.731]` closes west aisle bay 9 cleanly; faceted roof clear of nave north gable | **Clean** |

---

## 3. Structural Coherence (9 Hammerbeam Trusses)

Verified programmatically across **all 9 interior bay lines (`truss_1..truss_9`)**:
- **Corbel bearing:** Each wall post bottom (`y = 8.700 m`) bears solidly inside its carved stone wall corbel (`y = 7.980..8.900 m`).
- **Wall anchorage:** Each projecting hammerbeam (`x = [-8.485, -6.865]` W / `[-0.285, +1.335]` E) embeds `3 cm` into the inner clerestory wall (`x = -8.455` / `+1.305`).
- **Principal rafters & collar:** Sloped principal rafters span cleanly from wall plates (`10.858 m`) to the ridge (`16.682 m`), tied by horizontal collars (`13.690..13.950 m`) and sweeping curved arch ribs (`10.685..13.975 m`).
- **Ridge connection:** Each king post (`13.790..16.600 m`) ties directly into `interior_ridge_beam` (`min.y = 16.40 m`).
- **End-gable vent clearance:** `interior_end_truss_north` and `interior_end_truss_south` clear both 3-light gable vents (`top = 14.500 m`) with minimum arch height **`14.566 m`** over the full vent width.

---

## 4. Material, Lighting & Performance Audit

- **Sandstone & material coherence:** `ashlarStone` (`rgb 181,156,121`, `512×512`), `ashlarCarved` (`rgb 191,168,132`, `512×512`), `roseCarvedStone` (`rgb 194,171,134`), and `plinthStone` (`rgb 170,161,146`) share consistent warm Gizri sandstone hues and matte roughness (`0.82–0.91`, `metalness 0.02`). Marble floors & pier cladding use satin honed roughness (`0.32–0.62`, `metalness 0.04`) — not plastic. Timber roof boarding and carved teak share longitudinal grain direction and rich reddish-brown mahogany tones. Exterior `mutedGlazing` stays recessed (`emissiveIntensity = 0.03`).
- **Lighting:** 4 localized, non-shadow-casting `PointLight` daylight fills strictly inside the nave (`distance 22–24 m`, `decay = 2`, `intensity 12–16`). No global city lighting or other landmark lighting was altered.
- **Performance & Geometry Census (`hero_saint_andrews_church`):**
  - Exterior: `893` standard meshes, `11` instanced meshes, `55,748` triangles
  - Interior: `667` standard meshes, `5` instanced meshes (all 32 pews = 5 draw calls), `43,315` triangles
  - Total: `219,882` vertices, `99,063` triangles, `177` shadow-casting meshes (none inside pews/furniture/fill lights), `28` dedicated named `StAndrewsMaterials` (+ `urbanStoneApron` seam), `0` degenerate triangles, `0` duplicate mesh names, `0` NaN/non-finite vertices or normals.
  - Double-sided meshes reduced from `25` → **`23`** after switching `interiorSanctuaryGlass` and `interiorRoseDaylightGlass` to `THREE.FrontSide`.

---

## 5. Reproducible 8-View SA-10 Review Camera Presets (`group.userData.sa10CameraPresets`)

| # | Preset ID | Domain | `kirkFrame` Position `(x, y, z)` | `kirkFrame` Target `(x, y, z)` | World Position `(x, y, z)` | World Target `(x, y, z)` | FOV |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `exterior_three_quarter` | exterior | `(28.00, 16.00, 26.00)` | `(-1.00, 13.00, -17.00)` | `(-275.31, 16.00, 140.68)` | `(-318.97, 13.00, 112.69)` | `46°` |
| 2 | `exterior_side_elevation` | exterior | `(38.00, 10.00, -21.00)` | `(-3.58, 11.00, -21.00)` | `(-284.74, 10.00, 93.56)` | `(-322.92, 11.00, 110.03)` | `44°` |
| 3 | `exterior_south_gable_tower` | exterior | `(-1.00, 14.00, 34.00)` | `(-1.00, 15.00, -2.50)` | `(-298.76, 14.00, 159.51)` | `(-313.22, 15.00, 126.00)` | `48°` |
| 4 | `exterior_opposite_gable` | exterior | `(-3.58, 11.00, -59.95)` | `(-3.58, 9.00, -37.35)` | `(-338.37, 11.00, 74.22)` | `(-329.39, 9.00, 95.02)` | `46°` |
| 5 | `interior_entrance_to_nave` | interior | `(-6.17, 2.20, -2.60)` | `(-3.42, 3.55, -34.50)` | `(-318.01, 2.20, 127.96)` | `(-328.12, 3.55, 97.58)` | `58°` |
| 6 | `interior_sanctuary_view` | interior | `(-3.12, 2.25, -24.50)` | `(-3.72, 3.65, -36.50)` | `(-323.89, 2.25, 106.64)` | `(-329.19, 3.65, 95.86)` | `54°` |
| 7 | `interior_roof_and_arcade` | interior | `(-3.58, 2.65, -10.50)` | `(-3.38, 12.60, -26.50)` | `(-318.76, 2.65, 119.68)` | `(-324.91, 12.60, 104.90)` | `64°` |
| 8 | `transition_porch_to_nave_closeup` | transition | `(-11.45, 2.15, 2.20)` | `(-10.80, 2.40, -6.50)` | `(-320.96, 2.15, 134.46)` | `(-323.81, 2.40, 126.21)` | `56°` |

*(The 6 SA-09 interior presets remain preserved on `group.userData.interiorCameraPresets`.)*

---

## 6. Automated Testing, Build & Visual Review Disclosure

- `./node_modules/.bin/tsx --test src/buildings/heritage/heritageBuilder.test.ts src/buildings/urban/urbanFabric.test.ts src/map/geospatialProcessor.test.ts`: **15 / 15 passed**
- `compile_applet` (`npm run build`): **Build succeeded**
- `lint_applet` (`tsc --noEmit`): **Passed with zero errors**
- Development readiness (`GET http://127.0.0.1:3000/api/ready`): **`200`**
- **Visual Review Disclosure:** In-container headless Chromium (`playwright-cli`) was not executed against the full 2 km × 2 km Saddar scene because CPU software WebGL (SwiftShader) stalls in this container. All geometry seams, floor/wall contacts, truss bearings, material configurations, and camera presets were verified mathematically, and the 8 reproducible presets above are exported for GPU inspection.

---

## 7. Preservation Confirmation

- Geographic footprint (`way/782313857`, compound `way/909203137`), origin `(-311.315, 127.900)`, and yaw `+23.3374°`: **unchanged**.
- Tower height (`41.15 m`, stone spire apex `38.65 m`), southern 18-ft rose window (`5.49 m`), octagonal entrance porch, opposite 5-light window (`3.80 × 5.80 m`), and SA-08 exterior architecture: **preserved intact**.
- SA-09 interior architecture: **preserved intact** apart from the documented vestibule/main marble floor seam fixes and `FrontSide` backing optimization.
- St Patrick’s Cathedral, Christ the King Monument, Empress Market, parish buildings, roads, terrain, and global lighting: **untouched and verified passing regression tests**.
