# SA-01 — St Andrew’s Scottish Kirk: Existing Project, Geographic and Architectural Audit

**Mode:** STRICTLY AUDIT ONLY — zero source code, test, configuration, dependency, or asset modifications were made.  
**Target Landmark:** St Andrew’s Scottish Kirk (`way/782313857`) & Compound (`way/909203137`), Saddar, Karachi  
**Project:** KARACHI — OPEN WORLD  
**NED Exclusion:** Strictly observed. Zero NED University heritage survey files, PDFs, extracted data, images, or measurements were accessed, cited, or used.

---

## 1. Executive Summary

St Andrew’s Scottish Kirk is currently built by the **shared generic function** `buildNeoGothicChurch()` in `src/buildings/heritage/SaddarLandmarksBuilder.ts`, originally written to cover both St Patrick’s Cathedral and St Andrew’s Kirk. Although St Patrick’s Cathedral was later extracted into its own dedicated module (`StPatricksCathedralBuilder.ts`), St Andrew’s remains trapped inside `buildNeoGothicChurch()` with multiple severe architectural, geometric, orientation, material, and compound defects.

**Headline Audit Verdict: `FAIL` (major structural/orientation defects require a dedicated St Andrew’s builder in SA-02+).**

### Most Critical Findings
1. **Wrong front façade orientation (`FAIL`):** `buildNeoGothicChurch()` picks the **longest polygon edge** (`edge 13→14`, `37.41 m`, ENE side wall) as `frontAnchor`, placing the rose window, entrance porch, doors, and gable bellcote on the **long eastern side wall** instead of the **short SSE/south gable end** (`edge 14→0` + porch projection `edges 0→5`).
2. **Octagonal porch extruded as a blank 13.05 m solid silo (`FAIL`):** `extractPolygonEdges(clean, 4.2)` discards all edges shorter than `4.2 m`. All **5 exterior facets of the south octagonal entrance porch** (`2.96–3.84 m`) and all **6 facets of the opposite NW polygonal projection** (`2.20–3.35 m`) are silently skipped, rendering as unarticulated full-height flat sandstone drums.
3. **Tower misplaced, mis-proportioned, and missing signature details (`FAIL`):** The tower (`6.2 m × 6.2 m`) is centered inside the nave body near the NW/rear end (`(-328.62, 100.17)`), NOT adjacent to the south rose-window gable. Its spire apex reaches **`41.65 m` (`136.6 ft`)** (`43.60 m` with cross), close to the documented `135 ft` (`41.15 m`), **but** it lacks circular belfry oculi, corner gargoyles, paired arched belfry stone gables, battered stepped buttresses with weathered caps, and the four octagonal spire lucarnes documented in the attached contemporary photographs.
4. **Rose window wrong scale, wrong location, and wrong geometry (`FAIL`):** Currently a `3.90 m` (`12.8 ft`) diameter torus + inner ring + **4 straight bars** + flat disc on the wrong ENE wall. Historical sources and attached photographs document an **`18 ft` (`5.49 m`) carved 16-spoke floral/cusped petal rose window** on the south gable end.
5. **Hallucinated gable bellcote and unverified trim materials (`FAIL`):** A solid sandstone `saint_andrews_gable_bellcote` (`2.2 × 3.2 × 0.55 m`) with Celtic cross sits on top of the wrong wall parapet — **no historical evidence supports it** (and `heritageBuilder.test.ts:888` currently asserts this inaccurate mesh exists!). The model also applies `materials.redSandstoneTrim` cornices and `materials.darkGranitePlinth` lower buttress blocks with no historical support.
6. **Missing signature features (`FAIL`):** No **octagonal porch** (conical metal roof, foliate frieze, marble plinths, pointed arches), no **3-light louvered trefoil gable vent** above the rose window, no **5-light geometrically traced window** at the opposite (NNW) end, no **nave-aisle-clerestory architecture** (10 clerestory windows per side), no **pitched exposed gables**, and **zero interior**.
7. **Hardcoded compound approach & uniform turf (`PARTIALLY VERIFIED` / `FAIL`):** `buildChurchPrecinctCompound()` hardcodes approach walkway position `(-328, 0.12, 132)` and tree exclusion radius around `(-328, 114)` instead of deriving from the actual church entrance, uses `redSandstoneTrim` on 52 fence piers, and covers the entire `137.2 m × 143.0 m` compound uniformly in `parkLawnTurf`.

---

## 2. Actual Source Architecture and Dispatch Path

### Verified Runtime Path
1. **Registry (`src/buildings/heritage/heroLandmarkRegistry.ts`):**
   - Line 31: `{ osmId: 'way/782313857', label: "Saint Andrew's Church", category: 'religious_heritage' }` → included in `HERO_LANDMARK_BUILDING_IDS`.
   - Line 45: `{ osmId: 'way/909203137', label: "Saint Andrew's Church Compound" }` → included in `HERO_LANDMARK_LANDUSE_IDS`.
2. **Hero Dispatch (`src/buildings/heritage/SaddarLandmarksBuilder.ts`):**
   - Lines 2523–2532: `stAndrewsCompound = dataset.landUse.find((lu) => lu.osmId === 'way/909203137')` → calls `buildChurchPrecinctCompound(..., { id: 'saint_andrews' })`.
   - Lines 2641–2651: `stAndrews = buildingsById.get('way/782313857')` → calls `buildNeoGothicChurch(stAndrews, materials, castShadows, trackGeo, makeMesh, { id: 'saint_andrews_church', naveH: 12.4, spireTotalH: 41.0 })`.
3. **Urban-Fabric Exclusion & Worship Classification:**
   - `way/782313857` is excluded from generic urban fabric extrusion via `HERO_LANDMARK_BUILDING_IDS` (and explicitly tested in `urbanFabric.test.ts:102`).
   - **SP-11 Data Note:** Raw cache `data/karachi-cache/processed-karachi-saddar-v1.json` still stores `"category": "mosque"` on disk for `way/782313857`, but `server/mapCacheService.ts` normalizes it to `"church"` on load from the raw OSM tag `religion=christian` (`geospatialProcessor.test.ts:376–378`).
4. **Shared Builder Consequences (`buildNeoGothicChurch`, lines 1452–2004):**
   - `isCathedral` (`spec.id === 'st_patricks_cathedral'`) is **dead/legacy code** inside `buildNeoGothicChurch()` because St Patrick’s now dispatches exclusively to `buildStPatricksCathedral()` in `StPatricksCathedralBuilder.ts`.
   - **Common geometry applied blindly to St Andrew’s:**
     - `addPerimeterUrbanApron(..., 4.4, materials.urbanStoneApron)`
     - Flat `0.65 m` `darkGranitePlinth` extrusion across full footprint
     - Flat `12.40 m` `gizriSandstone` extrusion across full footprint (including octagonal porch & rear projection!)
     - `extractPolygonEdges(clean, 4.2)` — silently skips all edges `< 4.2 m`
     - `redSandstoneTrim` upper cornice + flat horizontal `0.72 m` sandstone parapet on every long edge
     - Lower buttresses textured in `darkGranitePlinth` (`!isCathedral` branch, line 1529)
     - Repeated pointed lancet window walls filled with flat `cathedralStainedGlass` strips (emissive mosaic)
     - `frontAnchor` = longest polygon edge (`edges.reduce(...)`, line 1582)
     - 4-spoke torus rose window (`radius = 1.95 m`) + rectangular gabled porch + teak doors + `courtyardFlagstone` walk
   - **St Andrew’s-specific `else` branches:**
     - `saint_andrews_gable_bellcote` + Celtic cross (lines 1753–1763) — historically unsupported
     - `frame.widthU * 0.78 × frame.depthV * 0.78` pitched `heritageRoofTile` roof (`+4.8 m` ridge = `17.85 m` world) tucked inside parapet (lines 1927–1935)
     - `6.2 m × 6.2 m` square tower at `towerOffset = -frame.widthU * 0.3` with `darkGranitePlinth` corner buttresses/cornice, 4 rectangular `gothicTimberLouver` slabs, 4 corner pinnacles, `ConeGeometry(towerW * 0.41, spireH, 8)` octagonal spire, and brass cross (lines 1937–2000).
5. **Other Project References Checked:**
   - Searched `src/`, `server/`, and `data/karachi-cache/meta-*` for `782313857`, `909203137`, `st.?andrew`, `saint.?andrew`, `scottish`, `scotch.?kirk`. No separate St Andrew’s module, material set, or duplicate builder exists.

---

## 3. OSM and Geographic Findings

Source: `data/karachi-cache/raw-karachi-saddar-v1.json` and `data/karachi-cache/processed-karachi-saddar-v1.json` (verified read-only).

### A. Building — `way/782313857` (*Saint Andrew’s Church*)
- **Geometry type:** Closed OSM `way`, 16 nodes (15 unique vertices).
- **OSM tags:** `amenity=place_of_worship`, `building=yes`, `name=Saint Andrew's Church`, `religion=christian`.
- **Height / Levels:** `heightMeters: null`, `levels: null`, `heightKnown: false`.
- **Footprint area:** `830.06 m²` (`geometryValid: true`, `clippedToBounds: false`).
- **WGS84 Bounding Box:** Lat `24.8609534° N` – `24.8613581° N`, Lon `67.0263107° E` – `67.0266804° E`.
- **WGS84 Mean Centroid:** `24.8611547° N, 67.0264423° E`.
- **Local Project-Space Bounding Box (Empress Market origin):**
  - `X`: `-342.01 m` to `-305.02 m` (`36.99 m` E–W span)
  - `Z`: `90.86 m` to `135.67 m` (`44.81 m` N–S span)
  - **Local Centroid:** `(-328.21, 114.35)`
- **Disk cache category discrepancy:** Stored on disk as `"mosque"`; normalized in memory to `"church"` by `server/mapCacheService.ts` on load (SP-11).

#### Complete Vertex & Edge Inventory (`way/782313857`, 15 Unique Edges)
| Edge | Length | Midpoint (Local X, Z) | Segment Bearing | Dir from Centroid | Architectural Interpretation | Articulated by Current Builder? |
|---|---:|---|---|---|---|---|
| `0 → 1` | `3.42 m` | `(-318.21, 132.19)` | `200.3° (SSW)` | `150.7° (SSE)` | South octagonal porch facet | **NO** (`< 4.2 m`, skipped) |
| `1 → 2` | `3.84 m` | `(-320.48, 134.74)` | `240.8° (WSW)` | `159.2° (SSE)` | South octagonal porch facet | **NO** (`< 4.2 m`, skipped) |
| `2 → 3` | `2.96 m` | `(-323.58, 135.30)` | `284.5° (WNW)` | `167.6° (SSE)` | South octagonal porch facet | **NO** (`< 4.2 m`, skipped) |
| `3 → 4` | `3.64 m` | `(-325.92, 133.35)` | `330.3° (NNW)` | `173.1° (S)` | South octagonal porch facet | **NO** (`< 4.2 m`, skipped) |
| `4 → 5` | `3.18 m` | `(-326.36, 130.25)` | `16.8° (NNE)` | `173.4° (S)` | South octagonal porch facet | **NO** (`< 4.2 m`, skipped) |
| `5 → 6` | `28.72 m` | `(-331.88, 115.67)` | `335.4° (NNW)` | `250.2° (WSW)` | **Long WSW side wall** (aisle wall) | YES (`gothic_edge_0`) |
| `6 → 7` | `2.74 m` | `(-339.18, 102.21)` | `287.4° (WNW)` | `317.9° (NW)` | NW polygonal projection facet* | **NO** (`< 4.2 m`, skipped) |
| `7 → 8` | `3.35 m` | `(-341.25, 100.31)` | `332.8° (NNW)` | `317.1° (NW)` | NW polygonal projection facet* | **NO** (`< 4.2 m`, skipped) |
| `8 → 9` | `2.90 m` | `(-341.47, 97.47)` | `21.9° (NNE)` | `321.8° (NW)` | NW polygonal projection facet* | **NO** (`< 4.2 m`, skipped) |
| `9 → 10` | `2.32 m` | `(-339.91, 95.58)` | `61.7° (ENE)` | `328.1° (NNW)` | NW polygonal projection facet* | **NO** (`< 4.2 m`, skipped) |
| `10 → 11` | `2.20 m` | `(-337.80, 95.18)` | `97.8° (E)` | `333.4° (NNW)` | NW polygonal projection facet* | **NO** (`< 4.2 m`, skipped) |
| `11 → 12` | `2.65 m` | `(-336.20, 96.56)` | `157.6° (SSE)` | `335.8° (NNW)` | NW polygonal projection facet* | **NO** (`< 4.2 m`, skipped) |
| `12 → 13` | `17.30 m` | `(-327.77, 94.32)` | `66.4° (ENE)` | `1.3° (N)` | **NNW opposite short end** (5-light window end) | YES (`gothic_edge_1`) |
| `13 → 14` | `37.41 m` | `(-312.43, 108.03)` | `156.7° (SSE)` | `68.2° (ENE)` | **Long ENE side wall** *(mistaken as `frontAnchor`!)* | YES (`gothic_edge_2`) |
| `14 → 0` | `13.69 m` | `(-311.31, 127.90)` | `246.9° (WSW)` | `128.7° (SE)` | **SSE front short end** (rose window & tower end) | YES (`gothic_edge_3`) |

*\*Architectural role of the NW polygonal projection (`edges 6→12`, ~`5.5–6.0 m` span at the WSW-NNW corner) is **PARTIALLY VERIFIED** — likely a secondary octagonal vestry/stair/side-porch projection on the opposite flank of the nave; confirm with historical ground plan or aerial imagery before modelling.*

- **True Longitudinal Axis:** **SSE ↔ NNW** (`~156.7° / 336.7°`).
- **True Front (South) Orientation:** SSE-facing (`~157°`), comprising the **octagonal entrance porch (`edges 0→5`)** on the **WSW/left side** and the **rose-window gable + tower (`edge 14→0`)** on the **ENE/right side** — matching the user-attached contemporary photograph (`0qhkOk1k...jpeg`) directly!
- **Historical vs OSM Length Reconciliation:** Historical account states ~`100 ft` (`30.48 m`) length. The OSM polygon spans `37.41 m` along the ENE wall (`edge 13→14`) including tower base/vestry depth and end walls, and `28.72 m` along the clear WSW side wall (`edge 5→6`) between the two polygonal projections — consistent with an interior/main nave of ~`100 ft` (`30.48 m`). Do **not** shrink or rotate the OSM footprint.

### B. Compound — `way/909203137` (*Saint Andrew’s Church*)
- **Geometry type:** Closed OSM `way`, 5 nodes (4 unique edges).
- **OSM tags:** `landuse=grass`, `name=Saint Andrew's Church`.
- **WGS84 Bounding Box:** Lat `24.8605419° N` – `24.861838° N`, Lon `67.025811° E` – `67.02718° E`.
- **Local Project-Space Bounding Box:** `X: [-392.23, -255.01]` (`137.22 m`), `Z: [37.82, 180.84]` (`143.02 m`), Centroid `(-340.33, 107.19)`.
- **Compound Perimeter Edges:** `109.92 m` (SSE), `98.18 m` (ENE), `133.87 m` (NNW), `90.73 m` (WSW).
- **Spatial Relationship:** The church sits comfortably inside the compound with generous perimeter setbacks (`~45–50 m` south, `~50 m` west, `~50–55 m` north/east). Zero footprint overlap or clipping defects detected.

---

## 4. Current Model Inspection

### A. Quantitative World-Space Measurement (Measured via Three.js `Box3`)
Computed by instantiating `buildSaddarHeroLandmarks()` on `processed-karachi-saddar-v1.json` (with SP-11 category normalization):

| Component / Mesh | World Min Y | World Max Y | Height / Size | World Position `(x, y, z)` |
|---|---:|---:|---:|---|
| `hero_saint_andrews_church` (overall) | `0.00 m` | **`43.60 m`** | `45.04 × 43.60 × 53.26 m` | — |
| `saint_andrews_church_plinth` | `0.00 m` | `0.65 m` | `0.65 m` (`36.99 × 44.81 m`) | `(0, 0, 0)` |
| `saint_andrews_church_nave` | `0.65 m` | `13.05 m` | `12.40 m` | `(0, 0, 0)` |
| `saint_andrews_church_nave_roof` | `13.05 m` | `17.85 m` | `4.80 m` (`30.42 × 38.74 m`) | `(-323.40, 13.05, 112.28)` |
| `saint_andrews_church_bell_tower` | `0.65 m` | `23.55 m` | `22.90 m` (`8.15 × 8.15 m` AABB) | `(-328.62, 12.10, 100.17)` |
| `saint_andrews_church_tower_cornice` | `23.13 m` | `23.67 m` | `0.54 m` (`9.00 × 9.00 m` AABB) | `(-328.62, 23.40, 100.17)` |
| `saint_andrews_church_spire` | `23.55 m` | **`41.65 m`** | `18.10 m` | `(-328.62, 32.60, 100.17)` |
| `saint_andrews_church_cross_v` | `41.60 m` | `43.60 m` | `2.00 m` | `(-328.62, 42.60, 100.17)` |
| `saint_andrews_church_rose_ring` | `7.66 m` | `12.00 m` | `4.34 m` OD (**`3.90 m` ID**) | `(-312.12, 9.83, 107.90)` |
| `saint_andrews_church_entry_porch` | `0.65 m` | `5.85 m` | `5.20 m` | `(-311.58, 0.65, 107.67)` |
| `saint_andrews_church_entry_porch_gable` | `5.85 m` | `8.45 m` | `2.60 m` | `(-311.58, 5.85, 107.67)` |
| `saint_andrews_gable_bellcote` | `13.85 m` | `17.05 m` | `3.20 m` | `(-312.20, 15.45, 107.94)` |
| `saint_andrews_gable_cross_v` | `16.82 m` | `18.18 m` | `1.35 m` | `(-312.20, 17.50, 107.94)` |
| `hero_saint_andrews_compound` | `-0.01 m` | `5.98 m` | `137.22 × 143.02 m` | `250` meshes |
| `saint_andrews_kirk_walk` | `~0.06 m` | `~0.18 m` | hardcoded pos | `(-328.00, 0.12, 132.00)` |

- **Total meshes in `hero_saint_andrews_church`:** `217`
- **Material counts:** `gizriSandstone: 113`, `darkGranitePlinth: 35`, `urbanStoneApron: 30`, `cathedralStainedGlass: 26`, `gothicTimberLouver: 5`, `redSandstoneTrim: 4`, `agedBrass: 2`, `courtyardFlagstone: 1`, `heritageRoofTile: 1`.
- **Compound material counts:** `wroughtIron: 152`, `redSandstoneTrim: 52`, `neemTreeBark: 16`, `neemLeafCanopy: 16`, `gizriSandstone: 4`, `floralHedgeFoliage: 4`, `marketLanternGlow: 4`, `parkLawnTurf: 1`, `parkStonePath: 1`.

### B. Visual Inspection of Existing Historical Project Captures
*(Note: treated as archival project captures, not fresh live captures from SA-01; live multi-angle browser inspection was NOT performed during SA-01 to preserve container stability and strict audit-only scope — live browser state is therefore marked `UNVERIFIED` pending SA-02+ visual verification.)*

- **`exports/phase-4-1l-screenshots/06-st-andrews-kirk.png` (most recent project capture):**
  - Confirms the **SSE south octagonal porch (`edges 0→5`)** renders as a **giant blank 13.05 m flat stone silo** with zero roof, arches, buttresses, or frieze.
  - Confirms the **SSE gable face (`edge 14→0`)** renders with **4 generic pointed stained-glass lancets**, chunky **black/dark-granite lower buttress blocks**, a **flat horizontal red-sandstone cornice & parapet**, **NO rose window**, **NO 3-light gable vent**, and a **dark roof peeking weakly behind the parapet**.
  - Confirms the thin stone spire rises awkwardly near the **far rear** side with no visible sculpted upper belfry adjacent to the south gable.
- **`.aistudio/artifacts/brain/95cded25-1c8d-4dfb-8e67-69030d65d55f/.tempmediaStorage/s2-03-standrews-kirk.png` & `s2-06-standrews-wide.png` (earlier Stage 2 captures):**
  - Confirms compound perimeter dwarf sandstone wall, wrought-iron pickets, **`redSandstoneTrim` piers**, uniform flat `parkLawnTurf` across the entire lot, and **disconnected floating approach walkway/hedge beds** on the grass away from any actual porch door.
- **`.aistudio/artifacts/brain/ebb44ce7-ef9e-4016-9a8f-e28b195e7a3d/.tempmediaStorage/vqg-fix-6b-standrews-full.png` & `vqg-fix2-standrews.png` (earlier VQG captures):**
  - Show the earlier variant before `redSandstoneTrim` lower buttresses were swapped to `darkGranitePlinth` and before compound fencing was added; confirms the wrong ENE porch placement and unarticulated polygonal silos persisted across iterations.

### C. User-Attached Contemporary Reference Photographs (High-Resolution Visual Evidence)
- **`public/assets/aistudio/PZteWr_...jpeg` (Close-up of south gable, rose window, porch cornice, tower belfry):**
  - Clearly displays **16 radiating tapered stone spokes** flaring into **16 pointed cusped petal/trefoil lobes** around a plain circular central boss, framed inside a deeply moulded circular stone surround.
  - Clearly displays the **small 3-light pointed louvered gable vent/window** above the rose window, with 2 slender mullions and a **pierced trefoil/quatrefoil hood with carved foliate corbels**.
  - Clearly displays the **carved foliate frieze band** along the octagonal porch cornice and **deep moulded pointed arch with engaged colonnettes/capitals**.
  - Clearly displays **paired slender louvered belfry lancets with transoms** and projecting **corner gargoyles/waterspouts**.
- **`public/assets/aistudio/0qhkOk1k...jpeg` (Full contemporary south/front elevation):**
  - Clearly shows layout from **left (WSW) → right (ENE)**: **(1) Octagonal entrance porch** with conical reddish-brown standing-seam/sheet roof + finial, battered stepped corner buttresses, white marble-clad plinths & steps, open pointed arches → **(2) Main SSE gable** in monolithic golden-buff Gizri sandstone housing the **16-spoke rose window** + **3-light louvered gable lancet** + apex stone base/lightning rod (contemporary shade awning visible below rose window) → **(3) Square-to-octagonal stone bell tower & spire** directly adjacent on the right, with battered stepped buttresses capped by weathered conical stone offsets, lower lancets & narrow arrow-slit lights, **circular recessed oculus rings** (open/dark louvered, no clock faces) below **4 corner gargoyles**, **paired tall pointed louvered belfry openings inside projecting pointed stone gables**, transitioning into a **solid octagonal stone spire** with **4 projecting lucarne gablets** and slender finial rod.

---

## 5. Historical Reference Synthesis (References A–E + User Photos)

| Ref | Source | Date / Type | Accessibility | Key Facts Extracted (No Inventions) |
|---|---|---|---|---|
| **A** | Endowment Fund Trust (`heritage.eftsindh.com/districts/karachi/st-andrew-church.php`) | Contemporary preservation record & photos | Web summary verified; individual JPGs (`-09`, `-06`, `-04`) not directly fetched | Confirms 1867–1868 build, T.G. Newnham, `135 ft` (`41.15 m`) tower/spire, `18 ft` (`5.49 m`) rose window, Saddar location. |
| **B** | Arif Hasan (*Karachi Churches, Temples and Shrines* PDF) | Historical/documentary account | Web index excerpts verified | **Length:** `100 ft` (`30.48 m`); **Roof ridge:** `56 ft` (`17.07 m`); **Tower & steeple:** `135 ft` (`41.15 m`); **Cost:** Rs. `56,300`; **Rose window:** `18 ft` (`5.49 m`) at south end; **Opposite end:** 5-light geometrically traced window; **Porch:** octagonal, south side; **Nave/aisles:** arcades with **10 clerestory windows per side**; **1988 alteration:** wooden roof replaced with RCC replicating the earlier wooden form. |
| **C** | Dawn (`dawn.com/news/1193736`) | Contemporary photo feature (2015) | Direct article photos unretrieved (`PARTIALLY VERIFIED`) | 1988 roof replacement note independently corroborated via Arif Hasan summary; direct Dawn photo captions remain unverified in this run. |
| **D** | The Karachi Walla (`thekarachiwalla.com/2016/08/21/city-landmarks-st-andrews/`) | Contemporary photo blog (2016) | Web summary verified (`PARTIALLY VERIFIED`) | Notes Gothic arches reminiscent of Scottish kirks, stained/colored glass at both ends casting colored spectrum across the floor, and non-functional wooden **organ** to the left of the rostrum/pulpit. Full photo details of timber/RCC ceiling, pews, floor pattern remain needed for SA-09. |
| **E** | British Library (`searcharchives.bl.uk/catalog/040-003099415`, *Scotch Kirk, [Karachi]*, T.G. Correa) | Archival photograph catalogue | **`UNVERIFIED`** — record/image not retrievable via public index | No image or archival metadata accessed; zero details invented. |
| **User** | Attached contemporary photos (`PZteWr_...jpeg`, `0qhkOk1k...jpeg`) | Contemporary photos | **`VERIFIED`** (directly inspected) | High-res proof of 16-spoke petal rose window, 3-light trefoil louvered gable vent, octagonal porch geometry/conical roof/foliate frieze/buttresses/marble base, tower belfry circular oculi, gargoyles, paired lancet belfry gables, solid octagonal stone spire with 4 lucarnes, and monolithic golden-buff sandstone palette. |

**Original vs Later Alterations Distinguished:**
- **1988 Roof Replacement (Ref B):** Original wooden roof replaced by RCC structured to replicate the original wooden interior form. Exterior appearance in contemporary photos matches a steeply pitched dark-brown/greyish-brown covering over the octagonal porch and gable roof; verify exact contemporary main-roof sheet/tile colour before SA-08.
- **Modern Ground-Level Additions (User Photo `0qhkOk1k...jpeg`):** White marble cladding on porch base piers, temporary fabric awning under the rose window, modern security/compound red-and-white curb paint — keep temporary awnings out of the permanent historic architecture unless intentionally flagged.

---

## 6. Feature-by-Feature Historical Comparison Table

| Feature | Current Implementation | Historical Evidence | Status | Recommended Action |
|---|---|---|---|---|
| **Dispatch & Builder Isolation** | Shared `buildNeoGothicChurch()` in `SaddarLandmarksBuilder.ts:1452–2004` | Distinct 1868 Scottish Kirk architecture (unrelated to St Patrick’s) | **`FAIL`** | Extract dedicated `StAndrewsKirkBuilder.ts` in SA-02; preserve `buildNeoGothicChurch` untouched or unused without touching St Patrick’s. |
| **Front Façade Orientation** | `frontAnchor` picks longest edge (`13→14`, `37.41 m` ENE side wall) | South/SSE gable end (`edge 14→0` + `edges 0→5`) holds rose window, porch & tower (Ref B, User Photo) | **`FAIL`** | Derive local frame from SSE gable (`14→0`) and porch (`0→5`), longitudinal axis SSE↔NNW. |
| **Overall Length & Ridge Height** | OSM box `37.41 m` long × `13.05 m` wall + `4.8 m` roof = `17.85 m` ridge (inset inside parapet) | `100 ft` (`30.48 m`) nave length, `56 ft` (`17.07 m`) roof ridge (Ref B) | **`PARTIALLY VERIFIED`** | Keep exact OSM footprint; expose full pitched Gothic gables flush with walls (`~17.1 m` ridge). |
| **Tower & Spire Position** | Centered at `(-328.62, 100.17)` near NW/rear inside nave | Immediately adjacent to SSE south gable on ENE/right side (Ref B, User Photo) | **`FAIL`** | Anchor square-to-octagonal tower at the SSE/ENE corner beside the rose-window gable. |
| **Tower & Spire Height** | Spire apex **`41.65 m` (`136.6 ft`)**, cross top `43.60 m` | `135 ft` (`41.15 m`) total tower & steeple (Ref A, B) | **`PARTIALLY VERIFIED`** | Calibrate exact stone spire tip to `~41.15 m` (`+ finial`) from ground datum `y = 0`. |
| **Tower Architecture & Details** | Plain `6.2 m` box, dark-granite corner shafts/cornice, 4 flat louver boxes, 4 pinnacles, plain cone spire | Battered stepped buttresses w/ weathered caps, lower lancets, circular oculi, 4 gargoyles, paired louvered belfry lancets in projecting gables, solid stone octagonal spire w/ **4 lucarnes** (User Photos) | **`FAIL`** | Rebuild full multi-stage tower, oculi, gargoyles, arched belfry gables, stone spire & 4 lucarnes (SA-04). |
| **Octagonal Entrance Porch** | Blank `13.05 m` silo (all 5 facets `< 4.2 m` skipped); fake square porch placed on ENE wall | 8-sided porch at SW/SSE corner, conical roof + finial, foliate cornice frieze, battered stepped buttresses, pointed arches, engaged colonnettes, white marble plinth (Ref B, User Photos) | **`FAIL`** | Model real octagonal porch directly over `edges 0→5` with arches, frieze, buttresses & conical roof (SA-05). |
| **South Rose Window** | `3.90 m` (`12.8 ft`) ID torus + inner ring + **4 straight bars** + flat disc on wrong ENE wall | **`18 ft` (`5.49 m`)** deeply moulded circular window, **16 radiating tapered spokes**, 16 pointed cusped petal/trefoil lobes, plain central boss (Ref A, B, User Photos) | **`FAIL`** | Build true `~5.49 m` 16-spoke carved stone tracery rose window on SSE gable (SA-06). |
| **Upper Gable Vent** | Missing (replaced by hallucinated `saint_andrews_gable_bellcote`!) | Small **3-light pointed louvered gable vent** with trefoil/quatrefoil hood & foliate corbels above rose window (User Photos) | **`FAIL`** | Remove gable bellcote; build 3-light louvered trefoil vent on SSE gable (SA-06). |
| **Opposite-End 5-Light Window** | Missing — replaced by 4 generic lancet strips & flat parapet | **5-light geometrically traced window** at opposite (NNW) end (Ref B) | **`FAIL`** | Build pierced 5-light geometric tracery window on NNW gable (`edge 12→13`) (SA-06). |
| **Nave, Aisles & Clerestory** | Solid extruded shell with flat `cathedralStainedGlass` strips | Nave separated from aisles by Gothic arcades with **10 clerestory windows per side** (Ref B, D) | **`FAIL`** | Build stepped lower aisles + raised nave clerestory with 10 lancets/side & interior arcades (SA-07, SA-09). |
| **NW Polygonal Projection** | Blank `13.05 m` silo (`edges 6→12`, all `< 4.2 m`) | Not specifically detailed in accessible text excerpts | **`UNVERIFIED`** | Verify role (vestry/stair/side porch) via imagery/site plan before SA-07; articulate lower masonry cleanly. |
| **Buttresses & Exterior Masonry** | Box buttresses w/ `darkGranitePlinth` lower halves + `redSandstoneTrim` cornice & flat parapet | Monolithic warm golden-buff Gizri sandstone ashlar, stepped weathered buttresses, zero red sandstone bands (User Photos) | **`FAIL`** | Remove `redSandstoneTrim` & dark granite buttress blocks; use cohesive Gizri sandstone with weathered slopes (SA-07). |
| **Roof Structure** | Inset `heritageRoofTile` prism (`17.85 m`) floating behind flat parapet | Steeply pitched gable roof (`~56 ft / 17.07 m` ridge); original timber roof replaced in **1988** with RCC replicating original timber form (Ref B) | **`FAIL`** | Build flush full-length pitched gable roof meeting both SSE & NNW gables cleanly (SA-08). |
| **Interior** | None (solid extruded box) | Gothic arcades, timber-form RCC ceiling (1988), stained glass ends, pews, pulpit/rostrum, non-functional wooden organ left of rostrum (Ref B, D) | **`FAIL`** | Build walkable interior shell, arcades, pews, chancel/rostrum, organ, stained glass (SA-09). |
| **Materials** | Shared `gizriSandstone`, `redSandstoneTrim`, `darkGranitePlinth`, flat emissive `cathedralStainedGlass` | Warm weathered buff/golden Gizri sandstone, carved stone mouldings, recessed non-glowing daylight glazing, metal/dark porch roof, marble porch plinth (User Photos) | **`FAIL`** | Use dedicated material tuning without altering St Patrick’s or Empress Market shared materials (SA-10). |
| **Compound & Grounds** | Uniform `parkLawnTurf`, hardcoded walk `(-328, 132)`, `redSandstoneTrim` fence piers (`52`) | Landscaped compound with mature trees, palms, perimeter wall/fencing, approach paths aligned to real octagonal porch | **`PARTIALLY VERIFIED`** | Align walks/gates dynamically to real SSE octagonal porch; remove `redSandstoneTrim` on fence piers & hardcoded coords (SA-10). |

---

## 7. Current Tests and Technical Verification

Exact command executed (read-only, zero dependency or source changes):
```bash
./node_modules/.bin/tsx --test src/buildings/heritage/heritageBuilder.test.ts src/buildings/urban/urbanFabric.test.ts src/map/geospatialProcessor.test.ts
```
- **Exit code:** `0`
- **Results:** `15` tests, `15` pass, `0` fail, `0` skipped (`duration_ms: 32878.29 ms`).

### What Existing Tests Prove vs Do NOT Prove
| Test File & Line | Assertion | Proves | Does NOT Prove |
|---|---|---|---|
| `heritageBuilder.test.ts:850` | `handledLandUseOsmIds.has('way/909203137')` | Compound polygon dispatched | Correct paths, gates, fence materials, or landscaping |
| `heritageBuilder.test.ts:888` | `getObjectByName('saint_andrews_gable_bellcote')` | **Asserts existence of a hallucinated, historically inaccurate bellcote!** | Historical accuracy (must be replaced in SA-02/SA-06!) |
| `heritageBuilder.test.ts:1069` | `handledBuildingOsmIds.has('way/782313857')` | Church building dispatched | Orientation, height, tower, porch, rose window, interior |
| `urbanFabric.test.ts:102` | `way/782313857` in local `excludedHeroIds` | Urban fabric skips hero church ID | Architectural fidelity |
| `geospatialProcessor.test.ts:376–378` | `stAndrews.category === 'church'` | SP-11 runtime normalization from `religion=christian` | Disk cache already updated (disk JSON still holds `'mosque'`) |

---

## 8. Confirmed Defects Summary

1. **`DEF-SA-01` (`CRITICAL`):** `frontAnchor` picks longest `37.41 m` ENE side wall instead of SSE gable (`14→0`).
2. **`DEF-SA-02` (`CRITICAL`):** `extractPolygonEdges(clean, 4.2)` omits all 11 faceted edges of the south octagonal porch (`0→5`) and NW projection (`6→12`), creating blank 13 m silos.
3. **`DEF-SA-03` (`CRITICAL`):** Tower placed near NW rear end instead of adjacent to SSE south gable; lacks oculi, gargoyles, paired belfry gables, weathered stepped buttresses, and octagonal spire lucarnes.
4. **`DEF-SA-04` (`CRITICAL`):** Rose window is `3.90 m` (`12.8 ft`), 4-spoke flat disc on the wrong ENE wall instead of `5.49 m` (`18 ft`) 16-spoke carved petal tracery on SSE gable.
5. **`DEF-SA-05` (`HIGH`):** Missing 3-light trefoil louvered gable vent above rose window; replaced by hallucinated `saint_andrews_gable_bellcote`.
6. **`DEF-SA-06` (`HIGH`):** Missing opposite-end (NNW) 5-light geometrically traced window.
7. **`DEF-SA-07` (`HIGH`):** Solid extruded shell — zero stepped nave/aisle/clerestory articulation (`10` clerestory windows/side missing) and zero interior.
8. **`DEF-SA-08` (`MEDIUM`):** Flat parapet chops off roofline and hides inset `heritageRoofTile` roof; no flush exposed Gothic gables.
9. **`DEF-SA-09` (`MEDIUM`):** Unverified `redSandstoneTrim` cornices/compound piers and `darkGranitePlinth` lower buttresses applied blindly to St Andrew’s.
10. **`DEF-SA-10` (`MEDIUM`):** Hardcoded compound coordinates (`-328, 132`, `-328, 114`) decouple walkways/hedge beds from the real octagonal porch entrance.
11. **`DEF-SA-11` (`LOW`):** `heritageBuilder.test.ts:888` locks in the hallucinated `saint_andrews_gable_bellcote` mesh name.
12. **`DEF-SA-12` (`LOW`):** `data/karachi-cache/processed-karachi-saddar-v1.json` stores stale `"category": "mosque"` on disk (mitigated in memory by SP-11 loader normalization).

---

## 9. Unverified Assumptions & Missing References

- **NW polygonal projection (`edges 6→12`):** Exact historical function (vestry, side stair turret, secondary porch, or chancel apse) is **`UNVERIFIED`** from accessible sources.
- **Side elevation bay count vs OSM length:** Verify exterior aisle buttress & arcade rhythm against `10` clerestory windows/side (Ref B) and Ref A `-09.jpg` full side elevation photograph.
- **Opposite-end 5-light window exact tracery:** Confirm exact geometric tracery sub-circles/mullions from direct photo inspection (`thekarachiwalla.com` / Ref A `-04.jpg` / Ref C).
- **Interior details:** Exact pew row count, pulpit/rostrum geometry, organ case design, floor tile/stone pattern, and 1988 RCC timber-form roof truss spacing remain **`PARTIALLY VERIFIED`** — require direct interior photos before SA-09.
- **Tower belfry bell count / mounting:** **`UNVERIFIED`** — do not invent bells or painted clock dials unless evidenced (attached photo shows open/dark circular oculus rings, NOT clock dials!).
- **British Library archival photo (`040-003099415`):** **`UNVERIFIED`** — inaccessible via web index.

---

## 10. Recommended Independent Builder Architecture

Follow the exact proven pattern established by `StPatricksCathedralBuilder.ts`:
- Create **`src/buildings/heritage/StAndrewsKirkBuilder.ts`** exporting:
  - `buildStAndrewsKirk(b, materials, castShadows): { group, geometries }`
  - `buildStAndrewsCompound(lu, kirk, materials, castShadows): { group, geometries }`
  - Pure geometric helper `resolveStAndrewsAxisFrame(cleanRing)` anchoring `+Z` (or `+X`) strictly on the **SSE gable (`edge 14→0`)** and identifying the **SW/SSE octagonal porch ring (`edges 0→5`)** and **NW polygonal projection (`edges 6→12`)**.
- Create **`src/buildings/heritage/StAndrewsInteriorBuilder.ts`** for SA-09 (kept separate to protect readability and testability).
- Keep **`HeritageMaterials.ts`** additive only (add dedicated `stAndrews*` material clones/textures if needed; **never modify** existing `gizriSandstone`, `cathedral*`, `redSandstoneTrim`, or global exposure/lighting).
- In **`SaddarLandmarksBuilder.ts`**, swap only the `way/782313857` and `way/909203137` dispatch lines to call `buildStAndrewsKirk` and `buildStAndrewsCompound`. Leave every other landmark untouched.

---

## 11. Staged SA-02 Onward Roadmap

| Stage | Scope | Likely Files | Key Refs Needed | Dependencies | Tests to Add | Preservation Guardrail |
|---|---|---|---|---|---|---|
| **SA-02** | Independent `StAndrewsKirkBuilder.ts`, safe dispatch swap, SSE↔NNW frame solver, baseline geometry | `StAndrewsKirkBuilder.ts`, `SaddarLandmarksBuilder.ts`, `heritageBuilder.test.ts` | OSM footprint | SA-01 | Axis dot-product test; zero `saint_andrews_gable_bellcote`; dispose count | Zero changes to St Patrick’s, CTK, Empress, OSM |
| **SA-03** | Main building massing: stepped lower aisles + raised nave clerestory shell + exposed SSE & NNW gables | `StAndrewsKirkBuilder.ts` | Ref B, User Photo 2 | SA-02 | Ridge height `~17.1 m`; no flat parapet blocking gables | Keep exact OSM footprint bounds |
| **SA-04** | Multi-stage square-to-octagonal stone tower & spire (`~41.15 m` stone tip), battered buttresses, circular oculi, 4 gargoyles, paired belfry gables, 4 lucarnes | `StAndrewsKirkBuilder.ts` | User Photos 1 & 2, Ref A/B | SA-03 | Tower adjacent to SSE gable; height `40.5–42.0 m` (+ finial) | No invented clock dials or crimson metal |
| **SA-05** | Octagonal entrance porch (`edges 0→5`): 8-sided plan, pointed arches w/ colonnettes, foliate cornice frieze, battered buttresses, conical metal roof + finial, marble plinth | `StAndrewsKirkBuilder.ts` | User Photos 1 & 2, Ref B | SA-03 | Porch centered over `edges 0→5`; roof apex clearly below nave eave | Never extrude porch to `12.4 m` |
| **SA-06** | Carved **16-spoke `18 ft` (`5.49 m`) rose window**, upper **3-light trefoil louvered gable vent**, opposite NNW **5-light geometric window** | `StAndrewsKirkBuilder.ts` | User Photo 1, Ref A `-06`, Ref B, Ref D | SA-03 | Rose OD/ID near `5.49 m`, 16 spokes, 5 lights at NNW end | Pierced real reveals, no flat disc overlays |
| **SA-07** | Nave/aisle buttresses (monolithic Gizri sandstone), **10 clerestory lancets per side**, NW projection articulation (`edges 6→12`) | `StAndrewsKirkBuilder.ts` | Ref A `-09`, Ref B, User Photos | SA-03 | 10 clerestory openings/side; zero `redSandstoneTrim` / dark granite buttress blocks | Zero flying buttresses (unevidenced) |
| **SA-08** | Flush pitched gable roof + eaves detailing aligned with 1988 RCC timber-form evidence | `StAndrewsKirkBuilder.ts` | Ref B, Ref C, aerial imagery | SA-03, SA-07 | Zero floating/inset gap behind gables | Preserve interior clearance |
| **SA-09** | Walkable interior: nave/aisle arcades, timber-form ceiling, stained-glass ends, stone floor, pews, rostrum/pulpit, wooden organ | `StAndrewsInteriorBuilder.ts` | Ref A `-04`, Ref B, Ref D | SA-06, SA-07, SA-08 | Walkable clear central aisle; finite normals; interior clearance | Do not invent ribbed stone vaults |
| **SA-10** | Additive St Andrew’s material calibration + dynamic `buildStAndrewsCompound` (porch-aligned paths, perimeter wall/gates, realistic trees/grounds) | `HeritageMaterials.ts` (additive), `StAndrewsKirkBuilder.ts` | User Photos, compound imagery | SA-05..09 | Approach walk terminates at real porch; zero `redSandstoneTrim` piers | Do not alter shared landmark materials |
| **SA-11** | Final integrated verification, live multi-angle + interior captures, regression check & archive | `QA/ST_ANDREWS/` | All above | SA-10 | Full test suite + `tsc --noEmit` + `vite build` + visual check | Stop after SA-11 |

---

## 12. Preservation & Regression Risks

- **Shared material mutation:** Modifying `gizriSandstone`, `redSandstoneTrim`, `darkGranitePlinth`, `heritageRoofTile`, or `cathedralStainedGlass` directly would alter Empress Market, St Patrick’s Cathedral, and urban heritage blocks. **Mitigation:** Create additive `stAndrews*` materials only.
- **Test regression in `heritageBuilder.test.ts:888`:** Removing `saint_andrews_gable_bellcote` in SA-02/SA-06 will break line 888 until that assertion is intentionally updated to assert the historically accurate tower/gable vent instead.
- **Stale processed cache category:** `processed-karachi-saddar-v1.json` still lists `"category": "mosque"` on disk; keep `server/mapCacheService.ts` SP-11 normalization intact.
- **Browser screenshot stability:** Heavy software-WebGL (`SwiftShader`) `run-code` loops have caused container stalls; use short single-shot captures or `captureFramePngDataUrl()` during SA-11.
- **Scope creep risk:** Do not touch St Patrick’s Cathedral, Christ the King Monument, Empress Market, Jahangir Park, OSM raw files, 200 m chunking, or global exposure/tone mapping during SA-02–SA-11.

---

*Audit completed strictly read-only. Zero implementation files were modified. Do not start SA-02 until explicitly authorized.*
