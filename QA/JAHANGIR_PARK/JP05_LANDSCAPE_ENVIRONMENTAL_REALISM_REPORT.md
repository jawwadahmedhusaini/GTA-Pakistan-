# JP-05 — Jahangir Park: Landscape and Environmental Realism Report

## 1. Initial Audit & Defects Found
Audited `JahangirParkBuilder.ts`, `JahangirParkMaterials.ts`, `JahangirParkSiteData.ts`, `polygonGeometry.ts`, `JahangirAviaryBuilder.ts`, `MackenziePavilionBuilder.ts`, and all uploaded reference media (`videoplayback_f0cb3315.mp4`, aerial still `aerial-view-over-jahangir-park-footage-154981538_iconl_73e34d6a.webp`, gate/walkway/planting/amphitheatre photographs).

Key defects confirmed in the pre-JP-05 code:
1. **Path Occlusion & Z-Fighting Defect (Critical):** `borderGeo` spanned `p.width + 0.52` at `topY = 0.244` with `polygonOffsetFactor: -2`, while `paverGeo` spanned `p.width` at `topY = 0.236` (`polygonOffsetFactor: -1`). The terracotta border slab completely covered and hid every center block-paver walkway. `jehangir_central_plaza` (`0.1995..0.2445`) sat only `0.5 mm` above `borderGeo` and coplanar with turf (`0.20`).
2. **Repeated Flat Ground/Masonry Textures:** Turf, pavers, and ochre masonry had no world-space macro tonal/dust/roughness variation, causing visible tiling across the `24,617.7 m²` park.
3. **Simplistic Vegetation & Missing Reference Species:** All 42 Neem trees shared a basic trunk/lobe canopy with zero soil/mulch rings, no Karachi municipal limewashed lower trunks, no coastal Date/Fan palms, no clipped hedges, no coral-red Ixora flower beds, and no edge-softening grass tufts.
4. **Weak Prop Grounding:** Victorian 3-globe lamp posts and stone/timber benches sat directly inside grass at `y = 0.20` with no precast concrete footings or stone pads.
5. **Unbatched Perimeter & Gate Meshes:** Main triple-arch gate dentils/rustication/pilasters and perimeter dwarf wall/coping/rail segments created ~110 redundant draw calls.

## 2. Files Created & Modified
- **Modified:** `src/buildings/heritage/JahangirParkMaterials.ts`
- **Modified:** `src/buildings/heritage/JahangirParkBuilder.ts`
- **Created:** `src/buildings/heritage/jahangirParkLandscape.test.ts`
- **Created:** `QA/JAHANGIR_PARK/JP05_LANDSCAPE_ENVIRONMENTAL_REALISM_REPORT.md`
- **Unmodified (preserved):** `JahangirParkSiteData.ts`, `MackenziePavilionBuilder.ts`, `JahangirAviaryBuilder.ts`, `HeritageMaterials.ts`, `polygonGeometry.ts`, and all other hero landmarks.

## 3. Grass & Ground Surface Improvements
- Upgraded procedural Karachi Bermuda turf PBR maps (`createParkTurfMaps`) to 4-octave muted subtropical green-olive variation with dry wear patches, lush clump variation, blade relief (`normalStrength: 2.6`), and matte roughness (`0.86–0.98`).
- Attached world-space anti-tiling weathering shaders (`applyKarachiWeatheringShader`) to `lawnTurf` (`turf`, `dustStrength: 0.14`) and `amphiGrassStep` (`turf`, `dustStrength: 0.11`), plus `ochrePlaster` and `ochreTrim`.
- Added perimeter planting bed soil maps (`soilBorder`) with pebbles and dry leaf litter, bordered along the lawn edge by a low precast concrete edging band (`jehangir_perimeter_soil_edging`, `y = 0.192..0.236`).
- Added darker instanced organic tree mulch rings (`treeMulchSoil`) under all 42 Neem trees and 20 palms (`62` rings total).

## 4. Vegetation Improvements
- **Upgraded Neem Trees (`42`, `jehangir_tree_trunks` / `jehangir_tree_canopies`):** Local `createRichNeemTrunkGeometry()` adds flared root buttresses, sinuous tapered main stem, 4 asymmetric primary limbs, and 4 secondary forks. `createLayeredNeemCanopyGeometry()` replaces smooth blobs with 12 displaced overlapping sub-crowns. Preserves `sharedMaterials.neemTreeBark` and `sharedMaterials.neemLeafCanopy` for full test compatibility.
- **Limewashed Lower Trunk Collars (`34`, `jehangir_tree_limewash_collars`):** Photographically supported Karachi municipal park whitewashed lower trunk sleeves (`limewashBark`) applied deterministically to ~78% of Neem trees.
- **Coastal Karachi Date/Fan Palms (`20`, `jehangir_palm_trunks` / `jehangir_palm_crowns`):** Curved ringed trunks (`palmBark`) crowned with 14 arching V-folded pinnate fronds (`palmFrond`, alpha-tested `alphaTest: 0.35`, `depthWrite: true`, `DoubleSide`, subtle wind sway shader).
- **Varied Clipped Hedges (`47`, `jehangir_hedges`) & Ixora Flowering Beds (`36`, `jehangir_ixora_beds`):** Organic multi-lobe mounded shrubs (`createOrganicShrubGeometry`), never flat boxes, tinted deterministically and placed strictly inside perimeter soil borders and quiet interior lawn margins with zero path or building collisions.
- **Grass Tuft Clusters (`155`, `jehangir_grass_tufts`):** Crossed 3-plane alpha-tested tuft clusters (`grassTuft`, `alphaTest: 0.35`, `depthWrite: true`, `DoubleSide`) softening tree mulch ring edges without blocking paved surfaces.

Evidence classification:
- **PHOTO-SUPPORTED:** Neem canopy trees, limewashed lower trunks, Date/Fan palms, clipped dark-olive hedges, coral-red Ixora flower beds, muted Bermuda turf with dry wear spots, buff herringbone interlocking pavers, precast concrete kerbs.
- **ENVIRONMENTAL RECONSTRUCTION CHOICES:** Exact individual deterministic positions, scales, rotations, and grass tuft placements within verified clearance rules.

## 5. Path & Surface Improvements
- Fixed the JP-02 solid border occlusion bug: removed `paverBorder`'s `polygonOffsetFactor: -2` and eliminated the full-width border slab over every path.
- Upgraded `blockPaver` to light warm-buff herringbone interlocking concrete pavers (`[196, 184, 162]`) with custom world-space tonal/dust/roughness shader (`applyStonePaverWorldVariation`).
- Set all 14 internal path paver ribbons cleanly to `y = 0.190..0.240` (`+4.0 cm` above turf top `0.200`), completely unobstructed.
- Built left/right **flanking precast concrete kerb ribbons only** (`createPathFlankingKerbsGeometry`, merged into 1 `jehangir_paths_concrete_kerbs` mesh at `y = 0.190..0.262`, standing `+2.2 cm` proud of pavers).
- Aligned `jehangir_central_plaza` to `y = 0.190..0.240` (exact flush match to Mackenzie Pavilion `groundY: 0.24`) and framed it with `jehangir_central_plaza_kerb` (`y = 0.190..0.262`).

## 6. Environmental Integration & Draw-Call Optimization
- Grounded all **24 Victorian 3-globe lamp posts** on instanced octagonal precast concrete plinths (`jehangir_lamp_footings`, `y = 0.190..0.244`, lamp base seated flush at `0.244`).
- Grounded all **18 park benches** on instanced precast concrete stone pads (`jehangir_bench_pads`, `y = 0.190..0.240`, bench legs seated flush at `0.240`).
- Batched main triple-arch gate pilasters, bases, rustication bands, cornice dentils, and forecourt borders into `InstancedMesh` / merged geometries.
- Merged perimeter dwarf walls, copings, top rails, and mid rails into 4 single meshes (`jehangir_perimeter_dwarf_walls`, `jehangir_perimeter_copings`, `jehangir_perimeter_rails_top`, `jehangir_perimeter_rails_mid`).
- Preserved individual `jehangir_park_apron_*` meshes to maintain per-edge road carriageway clearance verification.
- Exposed **8 finite JP-05 inspection camera presets** (`group.userData.jp05CameraPresets`): `jp05_elevated_overview`, `jp05_entrance_walkthrough`, `jp05_player_height_lawns`, `jp05_trees_vegetation_closeup`, `jp05_path_paving_closeup`, `jp05_amphitheatre_landscape`, `jp05_aviary_landscape`, `jp05_mackenzie_landscape`.

## 7. Geographic Preservation Evidence
- Park polygon `way/313212947`: exact `15` unique open vertices, `24,617.73 m²` (preserved unaltered).
- Amphitheatre `way/737451255`: exact `24` raw OSM vertices, `1,315.82 m²` (preserved unaltered).
- Bird Aviary `way/737451254`: preserved intact via `buildJahangirAviary` (`18` draw calls).
- Adjacent notch building `way/734623786`: `0 m²` strict interior overlap.
- Mackenzie Pavilion provisional center: `mackenzieIntersectsProtected: false`.
- Legacy unsupported fountains: `2` suppressed (data hooks preserved).
- All `placedAssets` (`42` trees, `18` benches, `24` lamps) and `landscapeAssets` (`20` palms, `47` hedges, `36` Ixora beds, `155` grass tufts, `62` mulch rings) stay inside `wallRing` with zero intersections with protected footprints.

## 8. Performance Metrics (Measured Before vs After)
| Metric | Pre-JP-05 Baseline | Post-JP-05 Result | Delta |
| :--- | ---: | ---: | ---: |
| Park + Mackenzie Draw Calls | `276` | **`159`** | **`-117` (`-42.4%`)** |
| Park Instanced Meshes | `62` | **`76`** | `+14` |
| Park Triangle Count | `101,210` | **`156,875`** | `+55,665` (`+55.0%`) |
| Bird Aviary (`way/737451254`) Draw Calls | `18` | **`18`** | `0` |
| Combined Park + Aviary Draw Calls | `294` | **`177`** | **`-117` (`-39.8%`)** |

## 9. Tests, Typecheck, Lint & Build Results
- Unit tests (`npx --yes tsx --test src/buildings/heritage/jahangirParkLandscape.test.ts src/buildings/heritage/jahangirPark.test.ts src/buildings/heritage/jahangirAviary.test.ts src/buildings/heritage/mackenziePavilion.test.ts`): **25/25 PASSED** (`0` failed, `0` skipped, `0` degenerate triangles, `0` duplicate names, `0` NaNs, deterministic across sequential builds).
- Fixed TypeScript property-name mismatch in `jp05CameraPresets` (`position`/`target` instead of `worldPosition`/`worldTarget`).
- `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) executed after the fix (see final verification outcome).

## 10. Visual Review Status
- **Automated geometry, texture, material, shader-hook, clearance, determinism, and draw-call verification:** **PASSED**.
- **Interactive hardware-GPU WebGL visual inspection:** **PENDING / NOT performed inside this container** (headless SwiftShader full-scene Saddar capture previously froze CPU/RAM and unmounted the workspace filesystem; therefore no visual pass is falsely claimed).
- Use the 8 exposed `jp05CameraPresets` in a hardware-GPU browser session for final eye-level visual sign-off.

## 11. Remaining Defects & Limitations
- Exact species identity, canopy age, and historical placement of individual shrubs/palms are environmental reconstructions grounded in contemporary park reference photos/video rather than a measured botanical survey.
- Hardware-GPU visual verification of the world-space weathering shaders, alpha-tested palm fronds/grass tufts, and lighting balance remains pending.
- The historic Jahangir Park Reading Room remains unidentified and intentionally unconstructed (strict JP-05 scope boundary).
