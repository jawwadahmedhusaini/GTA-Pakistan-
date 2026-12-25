# SA-04 — St Andrew’s Scottish Kirk: Southern 18-Foot Rose Window Reconstruction Report

**PROJECT:** KARACHI — OPEN WORLD  
**WORKSTREAM:** St Andrew’s Scottish Kirk, Saddar, Karachi  
**LANDMARK:** OSM `way/782313857` (*Saint Andrew’s Church*; compound `way/909203137` untouched)  
**GATE:** SA-04 — Southern 18-Foot Rose Window (Focused Implementation)  
**PREVIOUS GATES:** SA-01 (Audit), SA-02 (Independent Builder Extraction & Safe Dispatch), SA-03 (Main Church Body Reconstruction)  
**STATUS:** Complete — SA-05 has **NOT** been started.  
**EXCLUSION COMPLIANCE:** NED University heritage survey materials, PDFs, measurements, images, and derived notes were strictly excluded and not accessed or cited.

---

## 1. Files Changed

| File | Change Type | Scope |
|---|---|---|
| `src/buildings/heritage/StAndrewsRoseWindowBuilder.ts` | **Created** | Dedicated procedural builder for the 18-ft (`5.49 m`) carved stone surround, 16-fold pierced lotus-petal tracery ring, inner cusp collar, double-sided turned domed central boss, 16 tapered chamfered radial spokes, recessed leaded daylight glazing, muted perimeter jewel glass ring, and pewter-lead saddle rings. |
| `src/buildings/heritage/StAndrewsMaterials.ts` | **Edited** | Added 6 SA-04 materials (`roseCarvedStone`, `roseMainGlass`, `roseBorderCobalt`, `roseBorderEmerald`, `roseBorderAmber`, `leadCameMetal`) and 5 headless-safe `DataTexture` maps (total owned bundle: `13` materials, `17` textures). Existing SA-03 materials untouched. |
| `src/buildings/heritage/StAndrewsKirkBuilder.ts` | **Edited** | Imported `buildStAndrewsRoseWindow` and replaced only the 3 SA-03 temporary placeholder meshes (`rose_opening_outer_trim`, `rose_opening_inner_trim`, `rose_opening_glazing`) inside `gableGroupSouth` at `(uCenter, SA03_DIMS.roseWindowCenterY, zSouth)`. Tracked returned geometries in `geometries` for clean disposal. No SA-03 walls, roof, clerestory, aisles, buttresses, or north 5-light openings were altered. |
| `src/buildings/heritage/heritageBuilder.test.ts` | **Edited** | Replaced the SA-03 placeholder check with SA-04 assertions covering single active `saint_andrews_church_rose_window`, metadata, removal of all 3 SA-03 placeholders, 16 spokes, 16 border glazing segments, boss/outer-ring/tracery bounds, glazing recess depth, SSE orientation, and elevation. |
| `QA/ST_ANDREWS/SA04_SOUTH_ROSE_WINDOW_REPORT.md` | **Created** | This report. |

**Unchanged / Preserved:** St Patrick’s Cathedral (`hero_st_patricks_cathedral`, `1,322` meshes), Christ the King Monument (`hero_christ_the_king_monument`), St Andrew’s compound (`hero_saint_andrews_compound`, `250` meshes), shared `HeritageMaterials.ts`, OSM dataset/footprint, `resolveStAndrewsAxisFrame()`, SA-03 church body masonry/roof/clerestory/buttresses/aisles, north 5-light window, octagonal porch (not yet built), tower/spire (not yet built), interior furnishings, `package.json`, and dependencies.

---

## 2. Exact Rose-Window Dimensions & Local Frame

Local coordinate convention inside `saint_andrews_church_rose_window`:
- Origin `(0, 0, 0)` lies at the exact center of the pierced circular opening on the outer **SSE** gable masonry face (`y = 7.15 m`, `uCenter = -3.575 m`, `zSouth = 0` in the gable frame).
- `+Z` points outward **SSE**; `-Z` points inward **NNW** toward the nave.
- The SA-03 stone gable wall spans `z = -0.72 .. 0.00 m` (`wallThickness = 0.72 m`).

| Parameter / Component | Exact Value | Notes |
|---|---|---|
| Structural opening diameter | **`5.49 m`** (`18 ft`) | Matches preserved SA-03 pierced gable hole (`openingRadius = 2.745 m`). |
| Outer moulded surround (`_rose_outer_ring`) | `Ø 6.05 m` (`r = 3.025 m` outer embed), `r_inner = 2.655 m` clear bore | `z = -0.740 .. +0.085 m` (depth `0.825 m`, spans full `0.72 m` gable wall reveal, `+0.085 m` proud exterior hood-mould roll, `-0.02 m` crisp interior reveal lip). |
| Outer tracery ring (`_rose_tracery_ring`) | `Ø 5.458 m` (`±2.729 m`), `z = -0.430 .. -0.130 m` | Core + bevel total depth **`0.30 m`**, centered at `traceryCenterZ = -0.28 m` (front face recessed `0.13 m` inside outer wall plane, standing **`0.35 m` proud** of the recessed glazing). |
| Secondary inner cusp collar (`_rose_inner_cusp_ring`) | `Ø 3.996 m` (`±1.998 m`), `z = -0.402 .. -0.158 m` | Total depth `0.244 m`, beveled bridge tying spoke outer tips cleanly into the 16 lancet petal arches. |
| Central stone boss (`_rose_central_boss`) | `Ø 0.96 m` (`bossOuterRadius = 0.48 m`), `z = -0.550 .. 0.000 m` | Total depth `0.55 m` (double-sided convex dome facing exterior SSE and interior NNW; exterior dome nose reaches flush with the `z = 0.00 m` gable face, `0.13 m` proud of the tracery ring). |
| 16 tapered radial spokes (`_rose_spoke_0..15`) | Length `1.590 m` (`r = 0.40 .. 1.990 m`), width `0.095 m → 0.175 m`, depth `0.28 m` (`z = -0.42 .. -0.14 m`) | Socketed `0.08 m` into the boss hub drum (`r = 0.48 m`) and `0.137 m` into the tracery inner ring (`innerBaseR = 1.853 m`). |
| Main leaded glazing (`_rose_glazing_main`) | `Ø 4.200 m` (`r = 2.100 m`), `z = -0.480 m` | Strictly recessed `0.48 m` behind the outer SSE gable face and `0.05 m` behind the back face of the stone tracery ring (`-0.430 m`). |
| Perimeter jewel glass (`_rose_glazing_border_0..15`) | `r = 2.040 .. 2.695 m`, `z = -0.488 m` | 16 radial `RingGeometry` sectors offset `0.008 m` behind the main glazing disc to prevent Z-fighting; radial overlap (`2.04..2.10 m`) is hidden strictly behind the solid tracery web. |
| Pewter-lead saddle rings (`_rose_lead_ring_inner/outer`) | `r = 0.988 m` & `1.510 m`, tube `0.014 m`, `z = -0.466 m` | Thin non-coplanar dark metal tie/saddle rings sitting flush in front of the main glazing disc. |

---

## 3. Historical Interpretation of Tracery & Source Basis

Reference sources directly inspected during SA-04:
1. Contemporary close-up photographs attached to the task showing the SSE gable, rose window, 3-light vent above, porch cornice, and belfry tower in crisp upward sunlight.
2. Established St Andrew’s heritage description (18-ft southern rose window in Gizri sandstone, T. G. Newnham, 1867–1868; Endowment Fund Trust / Arif Hasan / archival context already documented in SA-01–SA-03).

**Design interpretation (no flat texture or invented iconography):**
- Every opening in the outer tracery ring is a **genuine pierced clockwise hole** extruded in 3D with chamfered bevels (`ExtrudeGeometry`), not a painted surface or texture decal.
- The rose composition reads cleanly as three layered concentric stone orders:
  1. Multi-stepped circular outer stone surround filling the full `0.72 m` gable wall reveal.
  2. Beveled 16-fold outer carved ring pierced with 16 pointed lotus/petal openings centered along the spoke axes, 16 outer spandrel eye openings centered on the bay midlines, and a sculpted 16-cusp inner lancet-arch aperture framing the main wedge panes.
  3. Turned smooth convex domed central stone boss with stepped concave neck collar connected by 16 tapered chamfered radial stone spokes.
- Glazing deliberately avoids invented figurative or religious pictorial stained-glass artwork.

---

## 4. Radial Member Count & Arrangement

- **Verified spoke count:** **16** tapered radial stone spokes (`saint_andrews_church_rose_spoke_0..15`).
- **Angular spacing:** Exact `Δθ = 22.5°` (`0°, 22.5°, 45°, 67.5°, 90°, 112.5°, 135°, 157.5°, 180°, 202.5°, 225°, 247.5°, 270°, 292.5°, 315°, 337.5°`).
- **Orientation:** Spoke `0` points straight up (`+Y`, 12 o’clock), placing cardinal spokes at **12:00, 3:00, 6:00, and 9:00** matching the contemporary close-up photographs.
- **Cross-section & reuse:** All 16 spokes share **one** custom indexed 8-point chamfered/arrised lofted `BufferGeometry` (`28` triangles per spoke; `0` degenerate triangles), catching raking sunlight along side bevels.

---

## 5. Outer Ring, Tracery Ring & Central Boss Construction

- **Outer surround (`_rose_outer_ring`):** `LatheGeometry` (`64` radial segments, `1,664` tris, `0` degenerate) rotated `+π/2` around `X` so lathe `+Y` maps to local `+Z` (SSE outward). Includes exterior projecting hood-mould roll, recessed chamfered middle order, tracery seating shoulder, and interior chamfered splay filling `z = -0.740 .. +0.085 m`.
- **Pierced outer tracery ring (`_rose_tracery_ring`):** `ExtrudeGeometry` (`bevelEnabled: true`, `bevelThickness: 0.022`, `bevelSize: 0.014`, `bevelSegments: 2`, `curveSegments: 32`, `5,696` tris, `0` degenerate) with:
  - 1 sculpted 16-lobe inner pointed-lancet aperture hole (`r = 1.853 m` cusp shoulders → `2.155 m` arch peaks).
  - 16 pointed lotus/petal holes centered on the spoke axes (`r = 2.018 .. 2.594 m`, half-angle `0.34·Δθ`).
  - 16 outer spandrel eye holes centered on bay midlines (`r = 2.292 .. 2.621 m`, half-angle `0.24·Δθ`).
- **Mathematical hole-to-hole clearance audit (verified numerically):**
  - Spoke-axis web between inner aperture cusp and petal base: **`0.1647 m`**
  - Bay-midline web between inner arch peak and spandrel eye base: **`0.1372 m`**
  - Minimum curved-bar gap between inner aperture contour and petal flank: **`0.0489 m`**
  - Minimum arc clearance between adjacent petal and spandrel eye: **`0.0954 m`** (`2.27°` at `r = 2.408 m`)
  - Zero self-intersections and zero degenerate triangles across all tracery meshes.
- **Inner cusp collar (`_rose_inner_cusp_ring`):** Secondary extruded beveled ring (`896` tris, `0` degenerate) adding crisp layered shadow depth where spoke tips meet the lancet cusp shoulders.
- **Central boss (`_rose_central_boss`):** Double-sided turned domed `LatheGeometry` (`36` segments, `1,512` tris, `0` degenerate) with stepped concave neck collars and cylindrical spoke-socket hub drum (`r = 0.48 m`).

---

## 6. Glazing & Leadwork Implementation

- **Main wedge glazing (`st_andrews_rose_main_glass`):** `MeshPhysicalMaterial` using a procedural `128×128` `DataTexture` (subtle smoky slate-blue glass wave/ripple variation and faint lead-line grid), `roughnessMap` (`0.10–0.24` on glass, `0.62` on lead lines), `metalness: 0.08`, `clearcoat: 0.85`, `clearcoatRoughness: 0.14`, `reflectivity: 0.78`, `transparent: true`, `opacity: 0.78`, `side: THREE.DoubleSide`, and restrained subtle emissive (`0x101c24`, intensity `0.16`) for crisp daylight readability from both exterior SSE and interior NNW without glowing unnaturally.
- **Perimeter jewel glass (`st_andrews_rose_border_cobalt`, `_emerald`, `_amber`):** Three restrained, muted translucent `MeshPhysicalMaterial` tints (`0x264b78`, `0x245a4f`, `0x7c5c2e`, `opacity: 0.74`, `clearcoat: 0.8`, `DoubleSide`, subtle emissive intensity `0.14`) cycled across the 16 perimeter segments (`cobalt, emerald, cobalt, amber`). Placed behind the carved lotus-petal and spandrel-eye holes so color hints peek realistically through perimeter stonework while the 16 long wedge panes remain smoky slate-blue daylight glass.
- **Pewter-lead saddle rings (`st_andrews_lead_came_metal`):** `MeshStandardMaterial` (`0x34383b`, `roughness: 0.58`, `metalness: 0.68`) on 2 concentric thin torus rings (`0.014 m` tube radius) at `z = -0.466 m`.

---

## 7. Stone Material Treatment

- **`st_andrews_rose_carved_stone`:** Dedicated headless-safe `DataTexture` PBR material (`128×128` albedo, normal, roughness maps):
  - Finely dressed warm golden-buff Gizri sandstone (`baseRgb: [194, 171, 134]`, tight mortar `jointWidth: 0.012`, `mortarRgb: [164, 146, 115]`).
  - Subtle weathering streaks (`12`) and block variation (`8`) calibrated slightly brighter and finer than the primary coursed ashlar wall (`[181, 156, 121]`) so the carved rose window reads authentically as dressed masonry carved from the same quarry.
  - `normalScale: (0.58, 0.58)`, base roughness `0.82`, `metalness: 0.02`.
- Planar/cylindrical UVs applied via `applyPlanarStoneUV()` (`|normal.z| >= 0.45` maps XY planar; radial/bevel side faces map `(atan2(y,x)·r, z)`), preventing smeared stretching across deep masonry reveals and lathe profiles.

---

## 8. Position, Orientation & Integration Verification

Measured directly from the assembled scene graph (`buildStAndrewsKirk` & `buildSaddarHeroLandmarks`) against the cached Saddar OSM dataset (`way/782313857`):

- **Rose window world position:** **`(-314.598, 7.150, 129.316)`** m.
- **Rose window outward world normal (`+Z` local):** **`(0.3961, 0.0000, 0.9182)`**.
- **SA-02 deterministic SSE axis (`frame.southDir`):** **`(0.396144, 0.918188)`** → dot product **`1.000000`** (exact outward SSE alignment).
- **Elevation:** Center at `y = 7.15 m` (matches SA-03 pierced opening center).
- **Removed SA-03 placeholders:** `rose_opening_outer_trim`, `rose_opening_inner_trim`, `rose_opening_glazing` → **`[]` (0 remaining)**.
- **Hero integration:** Single `hero_saint_andrews_church` group containing exactly **`1`** `saint_andrews_church_rose_window`; `hero_st_patricks_cathedral` (`1,322` meshes) and `hero_saint_andrews_compound` (`250` meshes) untouched.

---

## 9. Geometry Budget & Performance Considerations

| Metric | Rose Window Only (`SA-04`) | Full St Andrew’s Kirk (`SA-03 + SA-04`) |
|---|---|---|
| Meshes | `39` | `477` (`+36` net vs SA-03’s `441`, replacing 3 placeholders) |
| Unique / tracked geometries | `9` shared geometries | `86` tracked geometries |
| Vertices | `22,652` | `71,081` |
| Triangles | `11,544` | `29,858` |
| Non-finite coordinates | `0` | `0` |
| Duplicate mesh names | `0` | `0` |
| Degenerate triangles (custom rose meshes) | `0` | — |
| Owned materials / textures (bundle) | `6` materials used by rose | `13` materials / `17` `DataTexture`s |

Shared geometry instancing/reuse: the 16 radial spokes share **1** `BufferGeometry`, and the 16 perimeter jewel glass sectors share **1** `BufferGeometry`, keeping GPU memory overhead compact while maintaining sharp beveled silhouettes up close. Shadow casting is enabled on primary structural stone elements (outer ring, tracery ring, boss, 16 spokes) and disabled on glazing, lead rings, and the recessed secondary inner cusp collar to reduce shadow-pass cost.

---

## 10. Tests & Actual Verification Results

| Check | Command / Tool | Actual Result |
|---|---|---|
| Unit & integration test suite | `./node_modules/.bin/tsx --test src/buildings/heritage/heritageBuilder.test.ts src/buildings/urban/urbanFabric.test.ts src/map/geospatialProcessor.test.ts` | **PASS — 15/15 passed, 0 failed** (`34.27 s`) |
| TypeScript type check | `tsc --noEmit` (`lint_applet`) | **PASS — 0 errors** |
| Production build | `vite build` (`compile_applet`) | **PASS — build succeeded** |
| Dev server module serve check | `curl http://localhost:3000/src/buildings/heritage/{StAndrewsRoseWindowBuilder,StAndrewsKirkBuilder,StAndrewsMaterials}.ts` | **PASS — HTTP 200 on all 3 modules** |
| Headless geometry, clearance & landmark audit | `./node_modules/.bin/tsx` evaluation script on `data/karachi-cache` processed Saddar dataset | **PASS — 0 non-finite coords, 0 duplicate names, 0 degenerate triangles, 0 SA-03 placeholders remaining, `dot(roseNormal, southDir) = 1.000000`, `roseCount = 1`** |

---

## 11. Verified Facts vs. Reconstructed / Inferred Details

**Directly verified from project geometry and contemporary close-up photographs:**
- `5.49 m` (`18 ft`) structural circular opening centered in the south (SSE) gable wall below the 3-light vent.
- **16** tapered radial stone spokes arranged at exact `22.5°` intervals with cardinal 12:00 / 3:00 / 6:00 / 9:00 alignment.
- Smooth turned convex domed central stone boss with stepped concave neck collar (not a floral rosette carving or flat decal).
- Multi-stepped circular outer moulded surround in warm golden-buff Gizri sandstone proud of the ashlar gable face.
- Layered outer carved tracery combining pointed lotus/petal openings with intermediate spandrel eye pockets and cusped inner lancet heads.
- Smoky translucent slate-blue/grey leaded daylight glazing across the 16 main wedge panes with subtle muted blue/green/amber tint peeks in isolated outer perimeter pockets and no figurative/religious pictorial artwork.

**Reconstructed / inferred (exact archival shop-drawing dimensions unavailable without excluded sources):**
- Exact inner cusp spline curvature exponents (`**0.72` / `**0.85`), bevel dimensions (`0.022 × 0.014 m`), and outer surround step offsets along the `0.72 m` wall depth.
- Exact double-sided interior symmetry of the domed central boss nose (`z = -0.55 .. 0.00 m`) and interior chamfered splay (inferred to finish cleanly from the nave interior).
- Exact outer perimeter jewel-glass color sequence (modeled as a restrained repeating `cobalt / emerald / cobalt / amber` cycle; photographs confirm isolated muted blue and green peeks at perimeter pockets while weathered dust and sky reflection prevent verifying every single pane's original tint).
- Exact placement and section diameter of the two concentric pewter-lead glazing saddle rings (`r = 0.988 m`, `1.510 m`, `0.014 m` tube).
- Exact weathering streaking pattern and fine mortar joint width (`0.012`) on `st_andrews_rose_carved_stone`.
