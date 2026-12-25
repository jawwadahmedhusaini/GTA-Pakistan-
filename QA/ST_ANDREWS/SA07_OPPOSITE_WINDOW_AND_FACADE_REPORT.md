# SA-07 — OPPOSITE FIVE-LIGHT WINDOW, REMAINING FAÇADE ARCHITECTURE & SA-06 AUDIT REPORT

**Project:** KARACHI — OPEN WORLD  
**Landmark:** St Andrew’s Scottish Kirk (T. G. Newnham, 1868), Saddar, Karachi  
**OSM Building:** `way/782313857` (Compound `way/909203137` untouched)  
**Stage:** `SA-07` (`northWindowLights: 5`, `hasSouthGableVent: true`, `hasNorthGableVent: true`)  
**Modules Created / Modified:**  
- `src/buildings/heritage/StAndrewsNorthWindowBuilder.ts` *(new modular SA-07 builder)*  
- `src/buildings/heritage/StAndrewsKirkBuilder.ts` *(NNW window & dual gable vent integration, `stage = 'SA-07'`)*  
- `src/buildings/heritage/StAndrewsTowerBuilder.ts` *(SA-06 audit gargoyle spout proportion refinement & bell metadata)*  
- `src/buildings/heritage/heritageBuilder.test.ts` *(SA-07 regression & full-church geometry cleanliness suite)*  

---

## 1. Mandatory Pre-Implementation Inspection Findings
Before editing any code, SA-01 through SA-06 reports and live builders were inspected:
- **Coordinate Frame (`saint_andrews_church_frame`):** Derived deterministically by `resolveStAndrewsAxisFrame()` at `origin = (-311.315, 0, 127.900)`, `yaw = 0.4073 rad` (`23.34°`).
  - `+Z` = **SSE principal front** (`zSouth = 0.000 m`), housing the SA-04 18-ft (5.49 m) carved stone rose window, SA-05 octagonal entrance porch, and SA-06 41.15 m tower and spire.
  - `-Z` = **NNW opposite rear gable** (`zNorth = -37.351 m`), outward normal **`(0, 0, -1)`** in `kirkFrame`.
  - `+X` = ENE flank; `-X` = WSW flank; central nave centered at `uCenter = -3.575 m` (`naveHalfW = 5.60 m`, `naveWallT = 0.72 m`).
- **Existing NNW Opposite Window Slot (`SA03_DIMS`):**
  - Pierced pointed-arch opening in `northGableMesh` spanning `width = 3.80 m` (`x in [-1.90, +1.90]` local around `uCenter`), `sillY = 4.65 m`, `springY = 8.35 m`, `apexY = 10.45 m`, through `0.72 m` wall depth (`zNorth` to `zNorth + 0.72 m`).
  - Temporary placeholders (`north_window_sill`, `north_window_hood`, `north_window_glazing`) were identified for removal and full replacement.
- **Unmodified Completed Gates:** SA-03 main nave/aisles/clerestory/buttresses/roof, SA-04 18-ft southern rose window, SA-05 octagonal entrance porch, NW low wing (`nw_projection`), compound `way/909203137`, and all neighboring Saddar landmarks remain completely preserved.

---

## 2. Opposite-End (NNW) Five-Light Gothic Window Reconstruction
Reconstructed in `src/buildings/heritage/StAndrewsNorthWindowBuilder.ts` (`buildStAndrewsNorthWindow`) grounded directly in the attached NNW rear-east oblique photograph (`0XqDNX9IB_...jpeg`):

1. **Outward Normal & Wall Reveal Geometry (`z = -0.20 .. +0.74 m` local):**
   - Outward face oriented strictly along **`-Z` (NNW)**.
   - Two stepped chamfered stone surround orders (`north_window_outer_surround`, `north_window_inner_reveal`) spanning the full `0.72 m` gable wall depth (`z = -0.02 .. +0.74 m`), flanked by engaged vertical jamb nook shafts with carved capitals and bases.
   - Multi-stepped projecting weathered stone sill (`north_window_sill`, width `4.42 m`, projecting outward to `-37.591 m` on `-Z` and inward to `-36.581 m`).
   - Projecting pointed stone drip-mould hood (`north_window_hood`, `-Z` projection) terminating in carved square label stops at arch springing height (`y = 8.35 m`).
2. **Four Vertical Carved Stone Mullions & Five Lancet Lights:**
   - Clear stone reveal width `3.48 m` (`[-1.74, +1.74]`) divided cleanly into **5 equal lancet bays (`0.696 m` pitch)** by **4 chamfered vertical stone mullions** (`±0.348 m` primary mullions rising into upper tracery, `±1.044 m` secondary mullions).
3. **Genuine 3D Geometric Gothic Bar Tracery (`traceryDepth = 0.24 m`, beveled extrusion):**
   - Built as a single watertight carved stone tracery plate (`y = 7.90 .. 10.35 m`, `z = +0.155 .. +0.415 m` behind outer face) with **9 real pierced polygonal/circular `THREE.Path` holes**:
     - **5 pointed-arch lancet heads** above the five vertical bays (central bay `2` rising higher to `8.84 m` directly beneath the central oculus).
     - **1 large central pierced circular stone oculus** (`center = (0, 9.48)`, `r = 0.42 m`) ringed with a chamfered stone collar (`north_window_oculus_ring`) and **4 inner carved quatrefoil cusps**.
     - **2 paired secondary sub-arch circular oculi** (`(±1.044, 8.78)`, `r = 0.22 m`) with moulded rings (`north_window_sub_oculus_{west,east}`).
     - **2 upper pierced spandrel eyelets** (`(±0.70, 9.36)`, `r = 0.135 m`).
4. **Saddle Bars & Recessed Muted Daylight Glazing (`glazingZ = +0.48 m`):**
   - Five horizontal dark pewter/iron saddle bars (`z = +0.44 m`) immediately behind the stone tracery and mullions.
   - Five individual vertical lancet glazing panes (`north_window_glazing_light_0..4`) plus arched upper tracery glass (`north_window_glazing_main`) strictly recessed inward (`+0.48 m`, deeper than stone tracery back face `+0.41 m`), using muted leaded daylight quarry glass (`roseMainGlass`, warm amber center lancet highlight `roseBorderAmber`). Zero figurative stained glass or glowing planes.
5. **Headless Metrics (`saint_andrews_church_north_window`):**
   - Meshes: `41` | Vertices: `13,733` | Triangles: `5,600` | Degenerate triangles: **`0`**
   - Bounds in `kirkFrame`: `[-5.785, 4.490, -37.591] .. [-1.365, 10.724, -36.581]`

---

## 3. Remaining Photo-Verified Exterior Façade Refinements
In both the SSE front photograph (`0qhkOk1k...jpeg`) and the NNW rear photograph (`0XqDNX9IB_...jpeg`), a vertical **3-light louvered trefoil gable vent** sits centered inside the upper gable triangle high above the main end window and cleanly below the ridge cap:
- Implemented `buildStAndrewsGableVent()` in `StAndrewsNorthWindowBuilder.ts` and pierced real `addPointedArchHole` openings (`width = 1.36 m`, `sillY = 12.15 m`, `springY = 13.72 m`, `apexY = 14.46 m`) into BOTH `gableShapeSouth` (matching the reserved SA-03 anchor `anchors.gableVentCenter.y = 12.15 m`) and `gableShapeNorth`.
- Each gable vent features full-depth carved surround, projecting sloped sill, pointed hood mould, 2 slender stone mullions dividing 3 vertical bays, upper trefoil cusp lobes, 7 recessed tilted dark timber louvers (`towerLouverTimber`), and dark interior shadow backing (`interiorShadow`).
- **Clearances & Metrics:**
  - `saint_andrews_church_south_gable_vent`: `15` meshes, `2,420` verts, `876` tris, `0` degen; `Y in [12.010, 14.630]` (`1.835 m` above rose outer ring, `2.440 m` below `17.07 m` ridge).
  - `saint_andrews_church_north_gable_vent`: `15` meshes, `2,420` verts, `876` tris, `0` degen; `Y in [12.010, 14.630]` (`1.286 m` above 5-light hood apex, `2.440 m` below `17.07 m` ridge).
- **Non-invented restraint:** No extra dormers, finials, buttress ornaments, or masonry patterns unsupported by photographs were added.

---

## 4. Verification Summary (All Checks Run After Final Code Edits)
- **Full Heritage, Urban Fabric & Geospatial Test Suite (`./node_modules/.bin/tsx --test`):** **15 / 15 PASS** (including full-church duplicate-name, finite vertex/normal, zero degenerate triangle sweep, opposite NNW-vs-SSE dot check, 5-light / 4-mullion / tracery depth check, dual gable vent checks, and neighboring landmark preservation checks).
- **Headless Full-Church Build Audit (`way/782313857`):**
  - `stage`: `SA-07`
  - Total meshes: `863` | Vertices: `118,836` | Triangles: `53,602` | Degenerate triangles: **`0`**
  - Overall `kirkFrame` bounds: `[-22.026, 0.000, -46.574] .. [12.208, 41.150, 8.312]`
  - `roseWindow`: `39` meshes, `11,544` tris (`[-6.600 .. -0.550]`, intact)
  - `octagonalPorch`: `142` meshes, `6,300` tris (`[-16.779 .. -6.585]`, intact)
  - `tower`: `180` meshes, `10,108` tris (`[1.532 .. 7.860]`, `41.150 m` apex, refined gargoyle reach `0.56 m`)
- **Production Build & TypeScript Lint:**
  - `compile_applet` (`npm run build` / `vite build`): **PASS**
  - `lint_applet` (`tsc --noEmit`): **PASS**
- **Local Dev Server Verification:** `/api/ready` (`HTTP 200`) and `/src/buildings/heritage/StAndrewsNorthWindowBuilder.ts` (`HTTP 200`).
