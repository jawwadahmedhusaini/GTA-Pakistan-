# SA-06 — St Andrew’s Scottish Kirk: Tower and Spire Reconstruction Report

**Project:** KARACHI — OPEN WORLD  
**Landmark:** St Andrew’s Scottish Kirk, Saddar, Karachi (`way/782313857`; compound `way/909203137` untouched)  
**Architect / Completion:** T. G. Newnham, 1868  
**Gate:** SA-06 (Tower and Spire — Full 3D Reconstruction)  
**Status:** Complete & Verified (tests, TypeScript check, production build, headless geometry audit, HTTP module checks)

---

## 1. Files Created and Modified

### Created
- `src/buildings/heritage/StAndrewsTowerBuilder.ts` — dedicated procedural full-3D builder for the bell tower, semi-octagonal stair turret, battered stepped corner buttresses, circular oculus stage, projecting corner gargoyles, gabled belfry chamber, recessed bronze church bell, corner broach wedges, regular octagonal stone spire, 4 projecting pierced stone lucarnes, capstone orb, and terminal metal cross finial.
- `QA/ST_ANDREWS/SA06_TOWER_AND_SPIRE_REPORT.md` — this completion report.

### Modified
- `src/buildings/heritage/StAndrewsMaterials.ts` — added two dedicated SA-06 materials without modifying any existing SA-03/SA-04/SA-05 material:
  - `towerBellBronze` (`st_andrews_tower_bell_bronze`, color `#5c4c39`, roughness `0.44`, metalness `0.78`)
  - `towerLouverTimber` (`st_andrews_tower_louver_timber`, color `#3f2f22`, roughness `0.86`, metalness `0.03`)
  - Total St Andrew’s dedicated bundle: `17` materials, `22` zero-DOM `DataTexture`s.
- `src/buildings/heritage/StAndrewsKirkBuilder.ts`:
  - Imported and mounted `buildStAndrewsTower()` inside `saint_andrews_church_frame` at `anchors.towerBayCenter`.
  - Removed the three temporary SA-03 tower placeholder meshes:
    - `saint_andrews_church_reserved_tower_pad`
    - `saint_andrews_church_reserved_tower_arcade_closure`
    - `saint_andrews_church_reserved_tower_junction_wall`
  - Pushed `builtTower.geometries` into the church’s owned disposal list.
  - Updated `group.userData.stage` to `'SA-06'` and recorded `towerHeightMeters: 41.15` and `stoneSpireApexMeters: 38.65` in `group.userData.dimensions`.
- `src/buildings/heritage/heritageBuilder.test.ts` — updated the `stage` check from `'SA-03'` to `'SA-06'` and added comprehensive SA-06 verification assertions covering instance count, anchor position, orientation, vertical continuity, heights, grounding, finite vertices/normals, zero degenerate triangles, zero duplicate mesh names, and clearances from SA-04 and SA-05.

### Untouched (Preserved)
- `src/buildings/heritage/StAndrewsRoseWindowBuilder.ts` (SA-04)
- `src/buildings/heritage/StAndrewsPorchBuilder.ts` (SA-05)
- `src/buildings/heritage/HeritageMaterials.ts`, `src/buildings/heritage/SaddarLandmarksBuilder.ts`
- St Patrick’s Cathedral, Monument to Christ the King, Empress Market, St Andrew’s compound (`way/909203137`)
- OSM footprint/coordinates, `resolveStAndrewsAxisFrame()`, `anchors`, `package.json`, dependencies

---

## 2. Tower Location, Orientation & Clearances

- **Coordinate Frame:** Mounted as a direct child of `saint_andrews_church_frame` (`origin = (-311.315, 127.900)`, `yaw = 23.34°`, local `+Z = SSE`, local `+X = ENE`).
- **Tower Anchor (`anchors.towerBayCenter`):** `u = +4.4125 m`, `y = 0.000 m`, `z = -2.675 m` (aligned flush to east aisle width `4.775 m` and bay 0 depth `5.35 m`).
- **World Position:** `(-308.323, 0.000, 123.696)`.
- **World Bounding Box:** `min = (-312.213, 0.000, 119.368)`, `max = (-304.138, 41.150, 127.994)`.
- **Frame-Space Bounding Box:** `u = 1.391 .. 7.860 m`, `y = 0.000 .. 41.150 m`, `z = -6.410 .. 1.060 m`.
- **Measured Clearances (in `saint_andrews_church_frame`):**
  - Tower (`min.x = 1.391 m`, outermost SW cornice gargoyle tip at `y ≈ 19.9 m`) to SA-04 rose window outer rim (`max.x = -0.550 m`): **`1.941 m` clear** (gargoyle also sits ~9.7 m above the rose outer rim).
  - SW semi-octagonal stair turret (`u = 2.000 .. 3.810 m`) to SA-04 rose window outer rim: **`2.550 m` clear**.
  - Tower (`min.x = 1.391 m`) to SA-05 octagonal porch (`max.x = -6.674 m`): **`8.065 m` clear**.
  - Tower sits at the SSE front-east corner (`towerSouthDot > 28 m` south of NNW rear gable), flush against the east nave arcade closure via its solid `lower_west` masonry wall and meeting the east aisle flank cleanly along `z = -5.35 m`.

---

## 3. Overall & Component Elevations

**Measurement Convention:** All heights are measured vertically above the local ground datum (`y = 0.000 m`) up to the tip of the slender terminal metal cross finial.

| Vertical Stage / Component | `minY` (m) | `maxY` (m) | Height (m) | Width × Depth (m) / Notes |
| --- | ---: | ---: | ---: | --- |
| Limestone plinth | `0.000` | `1.080` | `1.080` | Tapered `5.115×5.690 → 4.995×5.570` |
| Water-table stone offset | `1.060` | `1.220` | `0.160` | Projecting dressed limestone belt |
| Lower masonry shaft (`south/east/north/west`) | `1.080` | `11.400` | `10.320` | `4.775 × 5.350`, wall thickness `0.72 m` |
| Lower stringcourse ledge | `11.290` | `11.510` | `0.220` | Carved horizontal moulding |
| Semi-octagonal stair turret shaft | `1.080` | `12.150` | `11.070` | `8`-sided shaft on SW–SSE corner w/ slit light |
| Semi-octagonal stair turret conical cap | `12.240` | `14.590` | `2.350` | Coursed 8-sided stone cap above `0.22 m` collar |
| Middle battered transition frustum | `11.400` | `15.200` | `3.800` | `4.775×5.350 → 4.560×4.560` w/ arrow-slit lights |
| Oculus stage sill belt | `15.080` | `15.320` | `0.240` | Projecting moulded belt |
| Square circular-oculus stage | `15.200` | `20.050` | `4.850` | `4.560 × 4.560`, 4 pierced circular oculi (`r = 0.78 m`, center `17.60 m`) |
| Belfry cornice & 4 corner gargoyles | `19.910` | `20.190` | `0.280` | Projecting cornice + 4 carved waterspouts |
| Belfry chamber walls & paired lancets | `20.190` | `27.350` | `7.160` | `4.240 × 4.240`, 4 steep projecting stone gables |
| Belfry gable roof prisms | `25.970` | `27.470` | `1.500` | Pitched carved stone coping pediments |
| Recessed cast-bronze church bell | `22.630` | `23.750` | `1.120` | Mouth `r = 0.58 m`, suspended inside belfry |
| Corner broach wedges (×4) | `20.190` | `27.400` | `7.210` | Smooth square-to-octagon stone transitions |
| Regular octagonal stone spire body | `26.100` | **`38.650`** | `12.550` | `rBase = 2.08 m → rTop = 0.145 m` |
| Spire lucarne gablets & finials (×4) | `29.750` | `33.740` | `3.990` | Pierced cardinal-face gablets |
| Stone collar neck & orb capstone | `38.570` | `39.080` | `0.510` | Carved apex necking + stone orb |
| Slender metal cross finial (mast + arm) | `38.850` | **`41.150`** | `2.300` | Cross arm at `y = 40.387 .. 40.441 m` (**`135.0 ft`** total) |

Main church roof ridge remains `17.07 m`; the circular oculus center (`17.60 m`) aligns cleanly just above the ridge line, matching the rear oblique contemporary photograph.

---

## 4. Structural Geometry & Spire Construction

- **Real Pierced Masonry Openings (No Painted Quads):**
  - Lower SSE front wall: tall pointed louvered lancet (`w = 1.32 m`, `y = 5.35 .. 9.65 m`) with central stone mullion, projecting hood mould, sill, and recessed tilted timber louvers over dark chamber backing.
  - Lower ENE side wall: pointed ground doorway (`w = 1.48 m`, `y = 1.08 .. 4.18 m`) with recessed seasoned timber door plus upper pointed louvered lancet (`w = 1.32 m`, `y = 5.45 .. 9.65 m`).
  - Lower NNW and WSW walls: solid masonry tying cleanly into the east aisle flank and SA-03 nave east arcade bay 0.
  - Middle battered transition: 3 narrow vertical arrow-slit lights (SSE, ENE, NNW) recessed behind carved frames.
  - Oculus stage: 4 real circular openings (`absarc` holes extruded through `0.68 m` walls) surrounded by `LatheGeometry` stone mouldings (`32` radial segments) and dark recessed timber louvers.
  - Belfry stage: 4 thick gable walls each pierced by paired pointed lancet openings separated by a `0.26 m` central stone mullion and `2` horizontal stone transoms (3-tier rhythm) with recessed angled louver slats (`InstancedMesh`, `24` slats per face).
- **Stepped Corner Buttresses & Stair Turret:**
  - Five multi-tier battered corner buttresses (`se_south`, `se_east`, `ne_east`, `ne_north`, `nw_north`) with dressed plinths, sloped weathering caps, and recessed upper shafts.
  - Projecting SW–SSE semi-octagonal stair turret with plinth, ashlar shaft, narrow slit light, moulded collar, and coursed conical stone cap.
- **Octagonal Stone Spire:**
  - Closed regular 8-sided tapered stone spire (`createOctagonalSpireGeo`) rotated by `π/8` so flat facets align with the 4 cardinal directions (SSE, ENE, NNW, WSW) and corners align with the 4 diagonal stone broach wedges.
  - Meter-scaled world UV mapping preserves horizontal coursing on every sloped face.
  - 4 cardinal-face stone lucarne gablets are mathematically seated against the spire apothem at `y = 29.75 m` with zero floating gap, pierced pointed vents, pitched stone roofs, cheek walls, and conical finials.
  - Apex terminates in a carved stone necking collar, stone orb, and slender weathered metal cross finial reaching exactly `41.15 m`.

---

## 5. Belfry & Bell Treatment

- The belfry chamber is hollow behind its paired louvered lancets, with dark recessed tympanum shadow backings above the arch springings.
- One proportionate cast-bronze church bell (`LatheGeometry` profile with non-zero pole radius `0.008 m` to eliminate degenerate pole triangles, mouth radius `0.58 m`, height `1.12 m`) is suspended on a dark timber headstock beam (`y = 23.81 m`) with a recessed iron clapper (`y = 22.59 m`).
- No oversized exposed bell mechanism or open decorative frame was fabricated.

---

## 6. Materials & Visual Grounding

- Reuses the dedicated SA-03..SA-05 Gizri sandstone ashlar (`ashlarStone`), finely dressed carved stone (`ashlarCarved`), pale weathered limestone plinth (`plinthStone`), dark shadow backing (`interiorShadow`), dark zinc/lead flashings (`metalFlashings`), dark seasoned timber door (`porchTimberDoor`), and pewter metal (`leadCameMetal`).
- Adds only `towerBellBronze` and `towerLouverTimber` inside `StAndrewsMaterials.ts`.
- Zero unverified red sandstone, dark granite, neon/emissive surfaces, or shared `HeritageMaterials` mutations.

---

## 7. Sources Actually Used & Excluded Material

### Used References
1. **Attached contemporary SSE front elevation photograph** (`0qhkOk1k...jpeg` & upward close-up) — confirms semi-octagonal SW stair turret with conical stone cap and slit light, stepped battered buttresses, lower lancet, circular stone-ringed louvered oculi (no clock faces), 4 corner gargoyles, paired belfry lancets with transoms, octagonal spire with 4 lucarnes, and no corner pinnacles.
2. **Attached contemporary NNW oblique photograph** (`0XqDNX9IB_...jpeg`) — confirms rear oculus alignment relative to the `17.07 m` main roof ridge, belfry paired louvers with 2 transoms, 4 corner gargoyles, octagonal spire proportions, 4 lucarnes, and slender terminal metal cross finial.
3. **Attached 19th-century archival photograph** (stereo view showing SSE front + ENE side) — confirms ground ENE arched doorway, matching upper lancet, semi-octagonal stair turret, circular oculi, gabled belfry, corner broach transitions, octagonal spire, 4 lucarnes, and apex ball/capstone.
4. **Published project SA-01..SA-05 baseline facts** (Endowment Fund Trust, Arif Hasan, Dawn, The Karachi Walla, British Library archive record cited in SA-01/SA-02) — documents T. G. Newnham (1868) and the ~135 ft (`41.15 m`) overall tower-and-steeple height.

### Explicitly Excluded
- **NED University heritage survey materials:** NOT accessed or used anywhere in SA-06.

---

## 8. Omitted Unsupported Features

- **Clock faces / dials:** Excluded — both archival and contemporary photographs confirm open dark circular louvered oculi on all 4 cardinal faces.
- **Corner pinnacles / spirelets at belfry corners:** Excluded — photographs confirm steep cardinal belfry gables transitioning via plain stone broaches directly into the octagonal spire.
- **Red sandstone bands / dark granite plinth / ornate Gothic crockets:** Excluded — unverified for St Andrew’s.
- **Oversized exposed bell mechanism / duplicate tower / clock machinery:** Excluded.

---

## 9. Evidence Classification

- **Documented historical facts:**
  - Architect T. G. Newnham, completion 1868, Saddar, Karachi (`way/782313857`).
  - Overall tower and spire height approximately **135 ft (`41.15 m`)**.
  - Presence of a church bell housed inside the belfry.
  - Adjacent placement beside the south gable and opposite flank from the octagonal entrance porch.
- **Visually interpreted details (from archival + contemporary photos):**
  - Warm golden-buff Gizri sandstone masonry with pale limestone plinth.
  - SW–SSE semi-octagonal stair turret with conical stone cap and narrow slit light.
  - Stepped battered corner buttresses on the SE/NE/NW corners.
  - Ground ENE arched doorway and lower SSE/ENE pointed lancet windows.
  - Four circular stone-ringed louvered oculi (no clock faces) and 4 projecting corner gargoyles/waterspouts.
  - Four projecting steep belfry gables housing paired 3-tier louvered lancets (central mullion + 2 transoms).
  - Regular octagonal stone spire with corner broach wedges, 4 cardinal lucarne gablets, small orb capstone, and slender metal cross finial.
- **Engineering reconstructions (not directly measured from field drawings):**
  - Exact internal wall thicknesses (`0.62 .. 0.72 m`), hidden floor/soffit slabs, and louver slat pitch angles (`0.45 .. 0.58 rad`).
  - Internal bronze bell dimensions (`r = 0.58 m`, `h = 1.12 m`), timber headstock beam (`2.85 m`), and iron clapper placement behind the belfry louvers.
  - Exact cross-section of the rear/west belfry interior and internal stair geometry (not visible from exterior photographs).

---

## 10. Verification & Audit Results

### Headless Geometry & Integration Audit (`data/karachi-cache`)
- **Tower (`saint_andrews_church_tower`):** `174` `Mesh` + `6` `InstancedMesh` = **`180` mesh nodes**, `94` unique geometries, `19,901` vertices, `10,108` triangles, **`0` degenerate triangles**, **`0` duplicate names**.
- **Full church (`hero_saint_andrews_church`):** `786` `Mesh` + `9` `InstancedMesh` = **`795` mesh nodes**, `257` unique geometries, `106,923` vertices, `46,290` triangles, **`0` degenerate triangles**, **`0` duplicate names**.
- **Overall height verified:** `41.150 m` (`135.0 ft`); stone spire apex `38.650 m`; grounded at `min.y = 0.000 m`.
- **Neighboring landmark preservation:**
  - `hero_st_patricks_cathedral`: `58` mesh nodes (`maxY = 40.900 m`) — untouched.
  - `hero_christ_the_king_monument`: `346` mesh nodes (`maxY = 18.132 m`) — untouched.
  - `hero_saint_andrews_compound`: `250` mesh nodes — untouched.

### Issues Caught & Fixed During Verification
1. `heritageBuilder.test.ts` caught a duplicate variable name (`towerWorldPos` colliding with Empress Market clock tower) — renamed to `saTowerWorldPos`.
2. `heritageBuilder.test.ts` vertical continuity assertion highlighted that `belfry_wall_south` sits directly on `belfry_cornice` (`19.91 .. 20.19 m`) rather than `oculus_wall_south` (`maxY = 20.05 m`) — updated continuity array to include all intermediate stringcourses and cornices.
3. `heritageBuilder.test.ts` zero-degenerate-triangle check caught zero-area pole triangles in `createChurchBellGeo` (`LatheGeometry` poles at `r = 0.0`) — replaced pole radii with `0.008 m`, eliminating every degenerate triangle across the tower and entire church.
4. Removed unused `pushRectHoleCW` helper from `StAndrewsTowerBuilder.ts`.

### Automated Checks
- `src/buildings/heritage/heritageBuilder.test.ts`: **5/5 PASS** (`4.61s`)
- `src/buildings/urban/urbanFabric.test.ts`: **3/3 PASS**
- `src/map/geospatialProcessor.test.ts`: **7/7 PASS**
- Total unit tests: **15/15 PASS**
- `tsc --noEmit` (`lint_applet`): **0 errors**
- `vite build` (`compile_applet`): **PASS**
- Local dev server module checks (`http://localhost:3000`):
  - `/src/buildings/heritage/StAndrewsTowerBuilder.ts` → **HTTP 200**
  - `/src/buildings/heritage/StAndrewsKirkBuilder.ts` → **HTTP 200**
  - `/src/buildings/heritage/StAndrewsMaterials.ts` → **HTTP 200**

---

## 11. Known Uncertainties & Deferrals

- No interior spiral staircase treads or belfry ringing chamber floor framing are modeled (deferred to interior stages if requested).
- The lower ENE doorway leaf and upper lancet mullions match the historic silhouette visually, though precise moulding profiles and bell weight/casting inscriptions cannot be verified from exterior photographs.
- **Stop Point:** SA-06 is complete. The opposite NNW 5-light window, gable vents, compound landscaping, and interior reconstruction remain untouched for subsequent gates.
