# JP-04C — Jahangir Park Bird Aviary: Evidence-Based Reconstruction Report

**Date:** 2026-12-21  
**Scope:** JP-04C only — Replace the incorrect provisional masonry building on OSM `way/737451254` with an evidence-based, isolated reconstruction of the **2017 Jahangir Park walk-in Bird Aviary**.  
**Historic Reading Room status:** Remains **unidentified** and unbuilt; not relocated or fabricated.

---

## 1. Files Created and Modified

### Created
- `src/buildings/heritage/JahangirAviaryMaterials.ts` — Isolated PBR material class (`aviary_mat_*`, 7 materials with procedural browser `CanvasTexture` + headless Node `DataTexture` fallback).
- `src/buildings/heritage/JahangirAviaryBuilder.ts` — Dedicated 3D steel-truss wire-mesh bird aviary builder (`jahangir_park_aviary_way_737451254`), evidence manifest, and 6 inspection camera presets.
- `src/buildings/heritage/jahangirAviary.test.ts` — 6 isolated unit tests covering footprint preservation, identity/metadata, structural frame/enclosure existence, geometry integrity, clearances/draw calls, and disposal.
- `QA/JAHANGIR_PARK/JP04C_BIRD_AVIARY_RECONSTRUCTION_REPORT.md` — This report.

### Modified
- `src/buildings/heritage/SaddarLandmarksBuilder.ts` — Replaced `buildJahangirUnnamedBuilding(...)` dispatch for `way/737451254` with `buildJahangirAviary(...)`, pushing `geometries` and `extraMaterials` cleanly for disposal; removed unused `jahangirParkMats` variable.
- `src/buildings/heritage/JahangirParkBuilder.ts` — Deleted obsolete `buildJahangirUnnamedBuilding(...)` function and removed unused `JAHANGIR_UNNAMED_BUILDING_GROUP_NAME` import. Park site geometry, layout, paths, walls, amphitheatre, Mackenzie Pavilion, trees, lamps, and benches are **untouched**.
- `src/buildings/heritage/heroLandmarkRegistry.ts` — Updated `way/737451254` label to `'Jahangir Park Bird Aviary (way/737451254 — Provisional)'` and category to `'park_aviary_provisional'`.
- `src/buildings/heritage/JahangirParkSiteData.ts` — Narrowly updated `JAHANGIR_PARK_EVIDENCE_MANIFEST` entry for `way/737451254` and reconciled the Mackenzie Pavilion clearance note strings from `12.65 m` to the live calculated `12.83 m`. **Zero** changes to park polygon, roads, paths, gates, or coordinates.
- `src/buildings/heritage/heritageBuilder.test.ts` — Updated hero landmark assertion to `'jahangir_park_aviary_way_737451254'` and replaced stale comment `// Jahangir Park Reading Pavilion`.
- `src/buildings/heritage/jahangirPark.test.ts` — Updated `JP-02 (4)` test to validate `buildJahangirAviary` and `JAHANGIR_AVIARY_GROUP_NAME`.

### Untouched (Protected)
Park boundary, roads, projection, terrain, paths, `MackenziePavilionBuilder.ts`, `MackenziePavilionMaterials.ts`, amphitheatre (`way/737451255`), Empress Market, St Patrick's Cathedral, Christ the King Monument, St Andrew's Kirk, `HeritageMaterials.ts`, `polygonGeometry.ts`, `SaddarPropsSolver.ts`, and `package.json`.

---

## 2. Previous Masonry Geometry Removed
- Removed `buildJahangirUnnamedBuilding(...)` from `JahangirParkBuilder.ts` (`jp_b737_plinth`, `jp_b737_body`, 4 cornices, 4 parapets, 32 pilasters, 28 sills, 28 `heritageGlass` windows, `jp_b737_roof_provisional` — **99 uninstanced meshes**).
- No duplicate meshes, hidden solids, plaster walls, glass windows, colonial trim, or stale `Reading Pavilion` / `buildJahangirUnnamedBuilding` references remain on `way/737451254`.

---

## 3. Final Footprint and Coordinate Preservation
Measured directly from processed OSM `way/737451254` (unaltered EPSG:32642 → local Empress Market origin):
- **Length × Width:** **`54.26 m × 23.04 m`**
- **Area:** **`1,249.42 m²`**
- **Bearing (long axis):** **`156.62°`** from North (`yawRadians = -1.1628` / `-66.62°`)
- **World Center:** **`(-224.36, 31.08)`**
- **Clearances preserved:** Strictly inside `wallRing`; `12.83 m` clearance to Mackenzie Pavilion max extent; `> 40 m` clearance to amphitheatre (`way/737451255`); `14.62 m` clearance to external notch building (`way/734623786`); zero overlaps with park paths, trees, lamps, or benches.

---

## 4. Dimensions Used & Inference Classification

| Parameter | Value | Status | Basis |
| --- | --- | --- | --- |
| Footprint & orientation | `54.26 m × 23.04 m`, `1,249.42 m²`, bearing `156.62°` | `OSM-LOCATED` | Surveyed raw/processed OSM `way/737451254`. |
| Eave height | `6.20 m` | `INFERRED` | Visual proportion estimate: ~`1.2×` height of the ~`5 m` triple-arch entrance gate in Photo 1. |
| Ridge height | `13.80 m` (`31.23 m` hipped ridge length, ~`33.4°` slope) | `INFERRED` | Visual proportion estimate: towers ~`2.6–2.8×` above the gate (Photo 1) and rises well above the curved pergola piers at ~`85 m` range (Photo 2). |
| Concrete perimeter curb | `0.46 m` tall × `0.42 m` thick (hollow ring) | `INFERRED` | Conservative sill seating column baseplates cleanly without inventing solid masonry walls. |
| Structural bay grid | `10` long bays × `4` short bays (`28` perimeter columns) | `INFERRED` | Photo-guided proportion matching visible bay density; exact structural drawing unavailable. |
| Steel member sections, purlins, mesh aperture | `0.068–0.34 m` | `INFERRED` | Legible PBR framing dimensions for gameplay & close-up inspection. |
| Door positions, vestibules, perches, plants, birds | **Omitted** | `UNKNOWN` | Not established by reference photographs; omitted rather than fabricated. |

Metadata set on `jahangir_park_aviary_way_737451254`:
- `identity: "Jahangir Park Bird Aviary"`
- `provisional: true`
- `verifiedIdentity: false`
- `architectureVerified: false`
- `dimensionsVerified: false`
- `evidenceLevel: ["PHOTOGRAPHICALLY-SUPPORTED", "OSM-LOCATED"]`

---

## 5. Photograph-to-Model Evidence Mapping
1. **`opera-snapshot_2018-08-06_013342_pbs-twimg-com_a728026f.png`** (entrance gate during restoration): Grounded the monumental hipped roof silhouette, bottle/teal-green painted horizontal tubular eaves beam (`aviary_eaves_ring_beams`), vertical steel columns (`aviary_perimeter_columns`), eaves frieze lattice bracing, and open see-through wire-mesh enclosure.
2. **`38488643_296858724398485_8066177280306577408_n_a5f96048.jpg`** (amphitheatre looking SSW): Grounded the dark steel pitched truss silhouette, dense overlapping triangular roof bracing (`aviary_truss_triangular_webs`, `aviary_roof_triangular_bracing`), hipped end framing, and transparent roof mesh allowing sky visibility behind the amphitheatre pergola.
3. **`opera-snapshot_2018-08-06_022635_www-google-com_226f2669.png`** (Google Maps aerial): Verified exact `54.26 × 23.04 m` footprint, `156.62°` bearing, centered hip ridge line, dark roof tone, and park clearances.
4. **`38482420_667226356943670_5328379321255985152_n-1_5e4a54e2.jpg`** (amphitheatre looking ESE toward Empress Market): Context-only check confirming amphitheatre compass orientation (`102°` to Empress Market Clock Tower); not used as aviary architectural reference.

---

## 6. Structural and Material Implementation
- **3D Steel Frame (11 `InstancedMesh` batches, `413` instances):**
  - `aviary_column_baseplates` (`28`), `aviary_perimeter_columns` (`28`), `aviary_eaves_ring_beams` (`8` — upper & lower green header chords), `aviary_wall_mid_girts` (`4`), `aviary_wall_diagonal_bracing` (`84`), `aviary_roof_ridge_and_hips` (`5`), `aviary_truss_bottom_chords` (`13`), `aviary_roof_rafters` (`20`), `aviary_truss_triangular_webs` (`135`), `aviary_roof_purlins` (`16`), `aviary_roof_triangular_bracing` (`72`).
- **Static Enclosure & Base (7 `Mesh` objects):**
  - `aviary_foundation_curb` (`32` tris, hollow extruded curb ring with meter-scaled UVs)
  - `aviary_interior_ground_pad` (`12` tris, neutral compacted earth)
  - `aviary_wire_mesh_wall_{south,north,east,west}` (`2` tris each, world-scaled diamond/square mesh UVs)
  - `aviary_wire_mesh_roof_shell` (`6` tris, exact 4-slope pitched hipped roof with zero degenerate triangles)
- **Isolated Materials (`JahangirAviaryMaterials`, 7 `aviary_mat_*` PBR materials):**
  - `aviary_mat_foundation_curb`, `aviary_mat_interior_ground`, `aviary_mat_eaves_steel_green`, `aviary_mat_truss_steel_dark`, `aviary_mat_galvanized_hardware`, `aviary_mat_wire_mesh_wall`, `aviary_mat_wire_mesh_roof`.
  - Both wire-mesh materials use `side: THREE.DoubleSide`, `alphaTest: 0.25`, `transparent: false`, `depthWrite: true` so the enclosure remains crisp and see-through at both gameplay and close-up range without transparency sorting flicker.
- **6 Camera Presets stored on `group.userData.aviaryCameraPresets`:**
  1. `aviary_full_elevation` — `[-277.15, 7.8, 53.9]` → `[-224.36, 6.2, 31.08]` (FOV `48`)
  2. `aviary_three_quarter` — `[-239.8, 14.5, 99.99]` → `[-224.36, 6.0, 31.08]` (FOV `48`)
  3. `aviary_roof_truss_profile` — `[-202.48, 12.2, 81.68]` → `[-224.36, 9.5, 31.08]` (FOV `45`)
  4. `aviary_steel_bracing_closeup` — `[-235.39, 5.2, 61.04]` → `[-224.97, 6.4, 54.91]` (FOV `46`)
  5. `aviary_wire_mesh_closeup` — `[-237.08, 3.6, 45.29]` → `[-232.55, 4.0, 41.15]` (FOV `44`)
  6. `aviary_gate_amphitheatre_context` — `[-164.51, 22.0, -5.69]` → `[-224.36, 6.5, 31.08]` (FOV `52`)

---

## 7. Draw-Call and Mesh Counts (Before / After)

| Metric | Old Masonry Placeholder (`way/737451254`) | JP-04C Bird Aviary (`way/737451254`) | Delta |
| --- | --- | --- | --- |
| **Draw calls** | `99` | **`18`** (`7` meshes + `11` `InstancedMesh`) | **`-81` (`-81.8%`)** |
| **Structural instances** | `0` | **`413`** | — |
| **Total triangles** | uninstanced boxes/extrusion | **`5,014`** | Efficient static geometry |
| **Park site (`way/313212947`) + Pavilion** | `276` (JP-03) | **`276`** (unchanged, `<= 280`) | `0` |
| **Combined Park + Pavilion + Aviary** | `375` (was `1,165` pre-instancing) | **`294`** | **`-81` (`-21.6%`)** |

---

## 8. Test, TypeScript, Lint, Build, and Readiness Results
- **Unit tests (`jahangirAviary.test.ts`, `mackenziePavilion.test.ts`, `jahangirPark.test.ts`, `heritageBuilder.test.ts`):** **26/26 passed, 0 failed** (including 0 degenerate triangles, 0 duplicate names, 0 non-finite vertices/matrices, exact footprint & clearances, clean disposal, and hero landmark non-regression).
- **TypeScript (`tsc --noEmit` / `lint_applet`):** **Passed** (0 errors).
- **Production build (`compile_applet`):** **Succeeded**.
- **Dev server readiness (after restart):** Verified via `/api/ready`, `/api/health`, and `/` (results recorded in final response).

---

## 9. Visual Verification Status
- **Hardware GPU visual acceptance:** **NOT performed / PENDING.**
- **Headless software WebGL (SwiftShader) screenshots:** **NOT attempted** against the full Saddar hero scene in this container because prior attempts exhausted container CPU/memory and triggered container freezes/unmounts with all hero landmarks loaded simultaneously.
- **Next inspection step:** Open the Development App URL in a hardware-GPU browser and visually inspect all 6 views listed in Section 6 (full elevation, three-quarter exterior, roof/truss profile, steel bracing close-up, wire-mesh close-up, and entrance/amphitheatre context).

---

## 10. Remaining Uncertainties and Limitations
- **Historic Reading Room:** Remains unidentified and unbuilt until its true coordinates inside `way/313212947` and attributable exterior photographs or a measured site plan are supplied.
- **Aviary dimensions:** Exact eave height, ridge height, bay count, steel member sections, foundation detail, and wire-mesh gauge remain `INFERRED` visual estimates from Photos 1–3.
- **Omitted unverified elements:** Entry doors/vestibules, interior perches, feeders, plantings, and bird species are intentionally omitted (`UNKNOWN`).
- **Scope boundary:** Stopping after **JP-04C** as requested; JP-04D / Reading Room / JP-05 were not started.
