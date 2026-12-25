# JP-06A — Jahangir Park: Google Maps Architectural Replication Pass 1

**Status:** Code implemented, unit-tested (25/25), compiled, type-checked, and dev server verified healthy.  
**Hardware-GPU visual verification:** Pending (headless SwiftShader Playwright full-scene capture is intentionally skipped in this container to prevent sandbox freeze/unmount).

---

## 1. Scope & Evidence Grounding

JP-06A is the first staged architectural replication pass aligning **Jahangir Park (`way/313212947`)** in **KARACHI — OPEN WORLD** with its post-2017 renovated Google Maps photography and aerial footage while strictly preserving the accepted JP-02/JP-03/JP-04C/JP-05 geographic foundation.

### Primary Reference Photographs Used (Existing Project Assets)
- `aerial-view-over-jahangir-park-footage-154981538_iconl_73e34d6a.webp` (crescent-and-star aviary roof, high-mast floodlights, amphitheatre bowl, main gate seating bays, vendor zone)
- `unnamed__5__d8280f9a.jpg` & `images__9__fbd3e4fb.jpeg` (asymmetric golden-ochre amphitheatre wave-shell backdrop, raised semicircular deck, twin side stairs, night stadium floodlights)
- `unnamed_60664400.jpg` & `opera-snapshot_2018-08-06_013342_pbs-twimg-com_a728026f.png` (main triple-arch Depot Lines gate, dark-timber walk-through security scanner booth, twin interior ochre seating/planter bays)
- `unnamed__4__93a8f6f6.jpg` (red-and-white striped fabric awning vendor kiosk stalls along the entrance approach margin)
- `unnamed__1__3cafa9e7.jpg` (crescent-and-star roof emblem facing east/west, amphitheatre & high-mast floodlights in context)

---

## 2. Features Added in JP-06A

1. **Bird Aviary Roof Crescent-and-Star Emblem (`way/737451254`)**
   - Procedural white painted crescent-and-star texture with subtle wire-mesh perforation alpha (`createCrescentStarTexture`, headless `DataTexture` fallback).
   - Mounted proud on both pitched hipped roof slopes: `aviary_roof_crescent_star_east` and `aviary_roof_crescent_star_west`.
2. **Amphitheatre Sculpted Wave-Shell Stage (`way/737451255`)**
   - Replaced the provisional cylindrical stage pad with a composite architectural group:
     - `amphi_stage_raised_deck` — extruded semicircular golden-ochre stage deck with buff block-paver top (`amphi_stage_floor_cap`).
     - `amphi_stage_side_stairs` — twin 4-step flank access stairs.
     - `amphi_stage_wave_backdrop_wall` — beveled asymmetric sweeping golden-ochre wave-arch wall facing the seating bowl.
3. **Main Triple-Arch Gate Courtyard & Security Booth (`gate_east_depot_lines`)**
   - `gate_east_depot_lines_security_scanner_booth` — dark-timber walk-through scanner booth with X-braced side panels and overhanging stepped hood outside the left side arch.
   - `gate_east_depot_lines_inner_seating_bays` & clipped planter shrubs — twin raised ochre L-shaped seating/planter bays framing the inner gate plaza.
4. **5 High-Mast Stadium Floodlight Towers**
   - Clearance-checked instanced assemblies: `jehangir_high_mast_plinths`, `jehangir_high_mast_shafts`, `jehangir_high_mast_ladders`, `jehangir_high_mast_crown_rings`, `jehangir_high_mast_fixtures`, `jehangir_high_mast_lenses`.
   - Dynamic cool-white emissive scaling in `setNightFactor()` plus night light anchor registration.
5. **3 Red-and-White Striped Vendor Kiosk Stalls**
   - Clearance-checked instanced assemblies along the interior gate approach margin: `jehangir_kiosk_pads`, `jehangir_kiosk_bases`, `jehangir_kiosk_frames`, `jehangir_kiosk_striped_awnings` (procedural `createStripedCanopyTexture` with headless fallback).

---

## 3. Geographic & Heritage Preservation

Preserved without modification:
- OSM park boundary `way/313212947` (15 vertices, `24,617.73 m²`).
- OSM amphitheatre `way/737451255` (24 raw vertices, `1,315.82 m²`).
- OSM Bird Aviary footprint `way/737451254` (~`54.26 m × 23.04 m`).
- Adjacent notched building `way/734623786` (`0 m²` strict interior overlap).
- `MackenziePavilionBuilder.ts`, `polygonGeometry.ts`, `HeritageMaterials.ts`.
- Unidentified historic Reading Room remains unconstructed.

---

## 4. Measured Metrics (JP-02 → JP-05 → JP-06A)

| Metric | JP-02 Baseline | JP-05 | JP-06A | Δ vs JP-02 |
| --- | ---: | ---: | ---: | ---: |
| Park + Mackenzie draw calls | 276 | 159 | **175** | **-101 (-36.6%)** |
| Bird Aviary draw calls | 18 | 18 | **20** | +2 |
| Combined draw calls | 294 | 177 | **195** | **-99 (-33.7%)** |
| Park instanced meshes | 62 | 76 | **86** | +24 |
| Park triangles | 101,210 | 156,875 | **161,291** | +60,081 |
| Bird Aviary triangles | — | — | **5,018** | — |
| High-mast floodlight towers | 0 | 0 | **5** | +5 |
| Striped vendor kiosk stalls | 0 | 0 | **3** | +3 |
| Aviary extra materials | 7 | 7 | **8** | +1 |

---

## 5. Verification Results

- **Unit tests:** `25 / 25` passed (`jahangirAviary.test.ts`, `jahangirPark.test.ts`, `jahangirParkLandscape.test.ts`, `mackenziePavilion.test.ts`) — zero degenerate triangles, zero duplicate names, zero NaN vertices/transforms, zero protected-footprint overlaps, all bounds inside `[-1000..1000]`.
- **Production build (`compile_applet` / `vite build`):** Succeeded.
- **Type check (`lint_applet` / `tsc --noEmit`):** Succeeded (0 errors).
- **Dev server:** Restarted cleanly; `/`, `/api/ready`, and `/api/health` returned HTTP `200`.
- **Visual inspection:** Pending review on a hardware-GPU browser (daylight & dusk angles for wave-shell stage profile, crescent-and-star roof decals, gate booth proportions, high-mast ring fixtures, and striped awning orientation).

---

## 6. Staged Roadmap (Remaining Passes)

- **JP-06B — Dinosaur Garden Sculptures:** Multi-part sculpted T-Rex, Stegosaurus, Sauropod/Brontosaurus, and Triceratops on stone plinths surrounded by Ixora flower beds and clipped borders on the entrance-flanking SW lawn (`aerial-view`, `unnamed__2`, `unnamed__4`).
- **JP-06C — Entrance Parterres, Utility Structures & Furniture:** Geometric clipped-hedge entrance lawn islands, concrete seating terraces, amphitheatre-corner utility/guard room with twin rooftop water tanks (`unnamed__1`), north lawn ochre kiosk/pump structure (`aerial-view`), bins, and interpretive boards.
- **JP-06D — Lighting & Final Visual Polish:** Night floodlight illumination balance (`images__9`), hero surface tuning, and hardware-GPU visual verification sign-off.
