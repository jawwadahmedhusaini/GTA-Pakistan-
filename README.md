# KARACHI — OPEN WORLD

Interactive 3D architectural and urban reconstruction of Saddar Town, Karachi, built with React, TypeScript, Vite, Three.js, and an Express geospatial data server. Real OpenStreetMap footprints are projected to UTM Zone 42N (`EPSG:32642`) around the Empress Market datum, paired with bespoke heritage interiors, dynamic Karachi solar atmosphere, and synthesized landmark audio.

## Architecture Overview

- **Coordinate System & Geospatial Pipeline**: Express serves cached/Overpass OSM payloads (`data/karachi-cache/`) projected to metric UTM 42N coordinates with automated quality auditing (`src/map/`, `server/`).
- **Modular 3D Engine (`src/engine/`)**:
  - `GameEngine.ts` coordinates the Three.js WebGL renderer, chunk streaming, explorer movement, HUD telemetry, and lifecycle.
  - `landmarkWiring.ts` registers Saddar heritage colliders, staircases, interiors, seating viewpoints, fountains, bells, and interactive rigs.
  - `viewpointDirector.ts` manages bespoke bench, gallery, organ loft, spire, and belfry camera modes.
  - `engineInput.ts` handles desktop/touch pointer input, survey feature picking, wheel zoom, keyboard shortcuts, and resize/context observers.
- **Atmosphere & Post-Processing (`src/environment/`)**: Real-time solar altitude/azimuth math for Karachi (`karachiSolarMath.ts`), volumetric sky dome, 3-cascade CSM shadows, and configurable GTAO/Bloom/SMAA/AgX post-processing (`PostProcessingPipeline.ts`) driven by Low / Medium / High presets in `src/config/gameSettings.ts`.
- **Heritage & Urban Architecture (`src/buildings/`)**: Full-detail interactive heritage monuments, interiors, stalls, organs, bells, and urban infill facades.

## Folder Structure

```text
├── server.ts                  # Express + Vite dev/prod server entrypoint (port 3000)
├── server/                    # Overpass cache, OSM->UTM 42N processor, audit endpoints
├── data/karachi-cache/        # Cached Saddar geospatial datasets
├── public/assets/aistudio/    # Referenced architectural reference assets
└── src/
    ├── audio/                 # Procedural WebAudio (CathedralBellsAudio, PipeOrganAudio)
    ├── buildings/
    │   ├── heritage/          # Saddar heritage landmarks, interiors, sculptures & tests
    │   └── urban/             # Procedural urban street fabric & architectural props
    ├── config/                # World datum, map config, and Low/Medium/High quality presets
    ├── engine/                # GameEngine coordinator, landmark wiring, viewpoints, input
    ├── environment/           # Karachi solar clock, atmosphere sky, fog, post-processing
    ├── interaction/           # Proximity raycast/focus system & Empress stall ledger store
    ├── map/                   # Geospatial types, survey overlay renderer, API client
    ├── physics/               # Spatial collider registry & Phase 6 vehicle physics stubs
    ├── player/                # Explorer controller, third-person/overhead cameras, touch math
    ├── ui/                    # HUD, FPS counter, Settings, Atmosphere strip, modals
    ├── vehicles/              # Phase 6 vehicle & traffic stubs
    └── world/                 # Chunk streaming world manager & terrain elevation grid
```

## NPM Scripts

| Script | Description |
| :--- | :--- |
| `npm run dev` | Start Express + Vite development server on port 3000 |
| `npm run build` | Build production frontend bundle (`vite build`) |
| `npm start` | Start production server (`node server.ts`) |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm run test:server` | Run server geospatial/API unit tests |
| `npm run data:package` | Package cached Saddar geospatial data |

## Current Phase Status

- **Active — Saddar District Map & Heritage Landmarks**: Overpass/UTM 42N Saddar road/building streaming, survey inspector, Karachi solar sky, Empress Market courtyard/stalls, St. Patrick's Cathedral (interior, nave seats, pipe organ, spire bells), St. Andrew's Kirk, Jahangir Park & sculptures, KDA, State Life, Gadhially, Noor Bhoy, Rainbow Centre, and Mackenzie Pavilion are active.
- **Planned — Phase 6 (Vehicles & Traffic)**: `src/vehicles/VehiclesModule.ts` and `src/physics/` vehicle integration stubs are reserved for Phase 6 drivable vehicles and Saddar road traffic simulation.
