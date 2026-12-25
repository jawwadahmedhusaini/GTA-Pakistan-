# SA-06 ACCEPTANCE AUDIT — ST ANDREW’S SCOTTISH KIRK BELL TOWER & SPIRE

**Project:** KARACHI — OPEN WORLD  
**Landmark:** St Andrew’s Scottish Kirk (T. G. Newnham, 1868), Saddar, Karachi  
**OSM Building:** `way/782313857` (Compound `way/909203137` untouched)  
**Audited Codebase Modules:** `src/buildings/heritage/StAndrewsTowerBuilder.ts`, `src/buildings/heritage/StAndrewsKirkBuilder.ts`, `src/buildings/heritage/StAndrewsMaterials.ts`  
**Prior Report Inspected:** `QA/ST_ANDREWS/SA06_TOWER_AND_SPIRE_REPORT.md`  
**Audit Date:** 2026-12-20  

---

## 1. Permitted Sources Consulted
- Permitted contemporary exterior photographs (SSE front oblique `st-andrew-church-01` / attached photo `0qhkOk1k...jpeg` and NNW rear-east oblique `0XqDNX9IB_...jpeg`)
- Permitted historical/archival references:
  - Heritage Foundation / EFT Sindh (`heritage.eftsindh.com/districts/karachi/st-andrew-church.php` and `st-andrew-church-01.jpg`, `st-andrew-church-09.jpg`)
  - Arif Hasan archive (`KarachiChurchesTemplesAndShrines.pdf`)
  - *The Karachi Walla* (`thekarachiwalla.com/2016/08/21/city-landmarks-st-andrews/`)
  - *Good Old Karachi* (`goodoldkarachi.com/2020/12/01/st-andrews-church-of-scotland/`)
  - 1868 archival photograph (`historickarachi.weebly.com/.../386433084_orig.png`)
- **Excluded Sources:** All NED University heritage survey documents and any material derived from them were strictly excluded.

---

## 2. B1 — Tower Location, Orientation & Height Audit

### Location & Clearances (Verified in `kirkFrame` Local Space)
- **Tower anchor:** `anchors.towerBayCenter = (4.4125, 0.000, -2.675)` in `saint_andrews_church_frame` (+X = ENE, -X = WSW, +Z = SSE front, -Z = NNW rear).
- **Bounding box in `kirkFrame`:** `min = (1.532, 0.000, -6.410)`, `max = (7.860, 41.150, 1.060)`.
- **Clearance from SA-04 SSE Rose Window:** Tower western face sits at `u = +1.532 m`, well east of the 18-ft rose window outer rim (`max.x = -0.550 m`), providing **`2.082 m` of horizontal masonry clearance** and zero intersection.
- **Clearance from SA-05 Octagonal Entrance Porch:** Porch extends across `u in [-16.779, -6.585]`, giving **`8.117 m` clear separation** on the opposite side of the SSE gable.
- **Nave integration & grounding:** Base plinth is grounded directly at `y = 0.000 m`, overlaps cleanly with the ENE nave bay (`towerBayDepth = 5.35 m`), and closes the reserved tower arcade bay with solid lower-west masonry without encroaching into the central nave interior or blocking the entrance.
- **Verdict:** **CONFIRMED — Location, orientation, structural continuity, and footprint preservation pass.**

### Overall Height Measurement Convention (`41.15 m` vs `38.65 m`)
- Historical descriptions record St Andrew’s tower and steeple rising to **approximately 135 ft (41.15 m)**.
- Inspected geometry & `towerRoot.userData`:
  - Ground plinth datum: `y = 0.000 m`
  - Stone octagonal spire apex (`saint_andrews_church_tower_spire_body` max Y): **`38.650 m`** (`126.8 ft`)
  - Stone necking & orb capstone (`cap_neck`, `cap_orb`): `38.650 .. 39.090 m`
  - Slender terminal metal cross finial tip (`tower_spire_cross_mast` max Y): **`41.150 m`** (`135.0 ft`)
- **Cross-check against archival vs contemporary photos:**
  - The 1868 historic view shows the tapered octagonal stone spire capped by its carved stone orb/collar near `~38.9–39.0 m`.
  - Contemporary photographs clearly show a tall, slender terminal metal cross rising above the stone orb capstone, aligning cleanly with the overall `135 ft / 41.15 m` height measurement convention measured **from ground datum (`y = 0.00 m`) to top of cross finial (`y = 41.15 m`)**.
  - Explicitly documented on `towerRoot.userData.heightMeasurementConvention`.
- **Verdict:** **CONFIRMED — Consistent, honest, and explicitly documented.**

---

## 3. B2 — Feature-by-Feature Photo-Grounded Evidence Classification

| # | SA-06 Reported Feature | Inspection / Mesh | Classification | Photo & Reference Evidence | Audit Action Taken |
|---:|---|---|---|---|---|
| 1 | Stepped battered corner buttresses | `tower_buttresses` (`se`, `ne`, `nw`, `sw`) | **CONFIRMED** | Bold stepped diagonal corner buttresses clearly rise along the lower tower shaft in both attached contemporary photographs. | Preserved intact. |
| 2 | Inner SW semi-octagonal stair turret + conical cap + slit light | `tower_stair_turret` (`y = 0 .. 15.25 m`) | **CONFIRMED** | Directly visible tucked on the inner SSE-WSW flank adjacent to the south gable in the attached SSE front photo, complete with steep conical stone cap and vertical slit window. | Preserved intact. |
| 3 | Lower stage pierced pointed lancet windows (SSE & ENE) | `tower_masonry_lower_south`, `tower_masonry_lower_east` | **CONFIRMED** | Tall pointed-arch lancet openings with stone drip moulds and mullions clearly appear on both lower exposed faces in the SSE and NNW-east oblique photographs. | Preserved intact. |
| 4 | ENE ground-level arched doorway | `tower_masonry_lower_east` arched entrance | **CONFIRMED** | Arched stone portal on the ENE lower flank aligns with the side-elevation photographic evidence and historical descriptions of secondary tower stair access. | Preserved intact. |
| 5 | Four circular louvered oculi (no clock faces) | `tower_oculus_face_{south,east,north,west}` | **CONFIRMED** | Both attached photographs clearly show deeply moulded circular louvered/dark oculi on the stage below the belfry — **never** white clock faces or dials (`hasClockFaces: false`). | Preserved intact. |
| 6 | Four projecting corner gargoyles at oculus cornice | `tower_gargoyle_{se,ne,nw,sw}` | **CONFIRMED (Dimension Tuned)** | Four projecting waterspout corbels are unmistakably visible at the 4 corners of the oculus cornice just beneath the belfry gables in both contemporary photos. Inspection found the spout tip (`0.76 m`) projected slightly long relative to the `4.56 m` oculus stage. | **Corrected in SA-07:** Trimmed spout forward reach in `createGargoyleSpoutGeo()` from `0.76 m` to `0.56 m` (`GARGOYLE_SE` bbox outer `max.x = 7.293 m`, zero degen tris) for crisp, true 19th-century proportion. |
| 7 | Paired gabled belfry louvers (central mullion + 2 stone transoms) | `tower_belfry_face_{south,east,north,west}` | **CONFIRMED** | Both attached photos show four steeply gabled belfry faces, each housing twin pointed louvered openings split by a vertical stone mullion and two horizontal stone transoms. | Preserved intact. |
| 8 | Recessed cast-bronze church bell inside belfry | `tower_belfry_bell` (`tower_bell_body`, `tower_bell_headstock`) | **PROBABLE / UNRESOLVED** | Historical accounts confirm the tower housed a functioning kirk bell, making an internal bell architecturally *probable*; however, exterior photographs do not visually resolve the bell behind the dense recessed dark timber louvers. | Retained single modest recessed bell behind dark louvers; reclassified and documented honestly on `towerRoot.userData.bellAuditStatus = 'probable_text_supported_exterior_occluded'` instead of claiming direct exterior visual proof. |
| 9 | Corner broach transitions (`square -> octagonal spire`) | `tower_broach_{se,ne,nw,sw}` | **CONFIRMED** | Sloped corner broach masonry wedges clearly bridge the square belfry plan into the cardinal-faced octagonal spire in both contemporary photographs. | Preserved intact. |
| 10 | Four cardinal pierced spire lucarnes | `tower_lucarne_{south,east,north,west}` | **CONFIRMED** | Four gabled pierced stone lucarnes projecting out of the cardinal spire facets match both contemporary photos. | Preserved intact. |
| 11 | Stone orb capstone at spire apex | `tower_spire_cap_neck`, `tower_spire_cap_orb` (`38.65 .. 39.09 m`) | **CONFIRMED** | Clearly visible atop the octagonal stone spire needle in the 1868 archival view and below the finial collar in contemporary views. | Preserved intact. |
| 12 | Slender terminal metal cross finial | `tower_spire_cross_mast`, `tower_spire_cross_arm` (`to 41.15 m`) | **CONFIRMED (Contemporary) / VARIATION NOTED** | Clearly verified rising cleanly from the spire tip in contemporary photographs (especially crisp in the NNW rear-east sky silhouette `0XqDNX9IB_...jpeg`), while the 1868 archival photo emphasizes the stone orb apex prior to or without the prominent slender cross. Kept to match the current landmark silhouette (`41.15 m`). | Preserved intact. |

---

## 4. Check for Unsupported Architectural Clichés
Verified **absent** across the inspected tower (`StAndrewsTowerBuilder.ts`):
- Corner spirelet pinnacles: `hasCornerPinnacles: false` (verified absent)
- Clock faces / luminous dials: `hasClockFaces: false` (verified absent)
- Flying buttresses, red sandstone trim, or dark granite plinths: verified absent

---

## 5. Summary of SA-06 Audit Result
- **Overall Acceptance Verdict:** **ACCEPTED WITH ONE MINOR GEOMETRIC REFINEMENT & HONEST EVIDENCE RECLASSIFICATION.**
- Total tower geometry after audit refinement: `180` meshes (`17,357` vertices, `10,108` triangles, `0` degenerate triangles, all finite positions & normals), deterministic output, clean clearances against SA-04 rose window (`2.082 m`) and SA-05 octagonal porch (`8.117 m`).
