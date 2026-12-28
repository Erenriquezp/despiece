# Architecture

This document describes the system **as it is today** and **where it is going**. Decisions and their trade-offs live in [ADRs](adr/README.md); this page is the map.

## Repository layout

```
despiece/
├── apps/
│   └── web/                  # The experience (Vite + Three.js)
│       ├── index.html        # The experience shell (lookdev.html is a dev-only tool)
│       ├── assets/runtime/   # Game-ready GLB/images + manifest.json (sizes, SHA-256, provenance)
│       ├── src/
│       │   ├── pages/        # The shell controller and the look-dev tool
│       │   ├── features/     # Acts of the shell: story, explore, workshop hub, missions, showroom, sound
│       │   ├── engine/       # Three.js infrastructure: renderer, post chain, studio stage, hero, loading
│       │   ├── domain/       # Web-specific bike viewer data
│       │   ├── storage.js   # Browser StoragePort adapter
│       │   └── styles/       # Global stylesheet and design tokens
│       └── tests/            # node:test suites for app integration, assets, dev server and architecture
├── apps/api/                 # Hono on Cloudflare Workers + D1, tested inside workerd
├── packages/
│   ├── assembly-core/       # Strictly checked game rules, persistence formats and Vitest suites
│   └── contracts/           # Zod schemas of what the web and the API say to each other
├── tools/asset-pipeline/     # Scripts that turn the CAD export into runtime models
├── docs/                     # Vision, architecture, ADRs, roadmap, pipeline, testing
└── .github/                  # CI workflow and PR template
```

Planned additions (see [roadmap](roadmap.md)):

```
└── packages/content/         # Part catalog, systems and missions as validated JSON
```

Authoring sources (Rhino, Cinema 4D, Blender files, the reference glTF, the kit manual) live in a private workspace next to the repository and only the asset pipeline reads them. The app imports its own files by path and workspace packages by name. Both Vite dev configs allow filesystem serving under `apps/web/` and `packages/`. Tests enforce the path boundary.

## Layers and dependency rule

```
pages ──▶ features ──▶ engine ──▶ three
  │          │
  └──────────┴──────▶ web domain and @despiece/assembly-core
```

| Layer | Owns | May import | Must not |
| --- | --- | --- | --- |
| `pages/` | Page lifecycle, DOM wiring, composing features | everything below and the browser storage adapter | be imported by anyone |
| `features/` | A capability with its own UI + scene logic (story, explore, missions, drive bench…) | `engine`, web domain, assembly core, `three` | import `pages` |
| `engine/` | Rendering infrastructure reusable by any feature | other engine modules and `three` | depend on application layers or assembly core |
| `apps/web/src/domain/` | Bike viewer camera targets and navigation | other web domain modules | import `three` or use DOM globals |
| `packages/assembly-core/` | Levels, rules, state transitions, validation and persistence formats | modules within the package | depend on browser globals, Three.js or app code |

`apps/web/tests/architecture.test.js` enforces the layer rules. The Phase 1 extraction is complete. The web app imports `@despiece/assembly-core` by name, and the root typecheck checks its JavaScript in strict mode.

Persistence functions take a `StoragePort` as their first argument. The port exposes `getItem(key)` returning a string or `null`, and `setItem(key, value)` accepting strings. `apps/web/src/storage.js` selects the browser adapter and resolves `localStorage` on access, so the core can recover when storage is blocked. Tests and future server consumers can create isolated stores with `createMemoryStorage()`.

## The experience shell (`/`, `/explorar`)

`index.html` is the shell ([design](design/2026-11-27-experience-shell-design.md), [ADR 0004](adr/0004-layered-app-and-single-renderer-shell.md), [ADR 0008](adr/0008-path-routing-with-spa-fallback.md)). The poster, the headline and the five beats are real HTML, so something moves before any JavaScript runs and the story reads without 3D.

1. `pages/experience.js` parses the route (`domain/router.js`), mounts the act for it with the DOM story only, then boots the 3D: `engine/stage/stage.js` (one renderer, studio, post chain, quality tiers, spring camera rig, render on demand) and `engine/hero/hero-model.js` (the 399-part hero). When the 3D is ready the current act remounts with it; if it fails, the poster stays.
2. One smoothed scroll value (`features/experience/scroll-progress.js`) drives the opening act (`act-intro.js`) through the pure `domain/story.js`: beat opacities, explode amount, per-system tints, dimming, orbit, rail and navbar. Framing comes from `domain/framing.js`.
3. `act-explore.js` names the systems around the bike (`callout-lines.js`, columns from `domain/callouts.js`), opens and closes it (`separation.js`), flies the camera to a system's cluster within the screen the interface leaves free (`domain/free-area.js`) and hands the camera to orbit controls between flights (`orbit-view.js`). `acts.js` keeps exactly one act mounted.
4. `navbar.js` and `progress-panel.js` live outside the acts. `saved-progress.js` tells them when a mission finishes or a copy is loaded.
5. The hero uploads its part offsets and tints right before every render (`stage.onBeforeRender`), so TRAA gets current motion vectors.
6. The 3D starts in short tasks, so the story answers meanwhile. `loadInWorkers` decompresses `hero.glb` away from the page's thread while the renderer starts, `prepareHeroGeometries` bakes one mesh per task, and `setModel(…, { gradually: true })` draws each mesh once, alone and at a tenth of the size, and the acts only get the stage when its promise resolves: that first draw is what builds its shaders, and until then the camera is not aimed. The poster covers all of it.
7. If the browser takes the GPU away (`stage.onLost`, also while loading), the poster returns with a notice and a reload button. Runs are saved after every placement, so a reload goes on where the visitor was.

## The Memoria (`/memoria`)

`memoria.html` is a page of its own, outside the shell: static text and pictures, no Three.js. `pages/memoria.js` only marks the section in the middle of the screen, whose picture shows beside the text on a wide screen, and fills the table of the steps that go wrong most (`domain/failure-rates.js`, from `GET /api/events`). Without the API, or with too few runs, the table says so and the rest reads as always. The Worker serves the file at `/memoria`; `vite-spa-fallback.js` does the same in development.

## Missions in the shell (`/taller`, `/taller/:mision`)

- `packages/assembly-core/src/missions/` is the mission framework: definitions with per-move prerequisites, a pure run reducer, bench-space poses, records v2, persistence v2 with legacy migration and backup v2. Every mission uses the v2 store (`V2_MISSIONS`).
- `features/missions/act-mission.js` mounts one mission from its definition and `presentations.js`. It owns the run, the input and the camera; what is on screen is a **`MissionSubject`** (typedef in `bench-subject.js`): `bench-subject.js` moves the parts of a bench (`bench.js`, registered in hero space by `domain/registration.js` from `domain/bench-crosswalk.js`) and `hero-subject.js` moves blocks of the hero from `domain/final-assembly.js`. The act also runs the hand-over (`hand-over.js`), the mission's bar and panel (`mission-head.js`, `hud.js`), drag placement (`drag-placement.js`), the visible-time clock (`run-clock.js`) and the reward (`wheel-spin.js`).
- Act switches are cancellable hand-overs (`features/experience/acts.js`): factories get an abort signal, an act may `leave()` before the next mounts, and `dispose()` restores every stage change (hero pose, visibility, tints, camera, added content).
- The stage takes act-owned content (`stage.addContent`) without rebuilding the studio; the hero hides parts through a flag in its offset texture (`hero.setHidden`), honoured by every pass and by picking.
- Bench models come from `npm run assets:benches` (hero palette per face, baked AO); the source bench files stay as the pipeline's inputs.
- Each mission's reward (`features/missions/rewards.js`) is a small object with its controls, `running`, `stop()` and `dispose()`; the act stops it on undo, reset, mode switch and leave. Rewards move only bench objects. Instances that move every frame use `engine/stage/moving-instances.js`, which keeps each instance's previous matrix for TRAA's motion vectors.
- `features/audio/` is the sound ([design](design/2026-12-27-sound-haptics-accessibility-design.md)): acts receive `context.sound` and ask for a cue (`cue('snap')`) or a running sound (`running('bench')` → `update()` every frame, `stop()`). It decides whether anything is audible, so callers never check. `window.__sound()` is a read-only view for tests.
- `features/showroom/` is Act 4 ([showroom.md](showroom.md)): the act owns the platform, the camera and photo mode; `hero-drive.js` turns hero parts through `hero.setRotation` (quaternion and pivot per part, uploaded only while something turns).

## Contracts that must not break

- **Node names** in GLBs are the interface between art and code (`neumatico`, `rin`, `eje`, `pinon`, `corona`, `cadena`, `resorte_izquierdo`…). Renaming one is a breaking change: update the level definition and the tests together.
- **Saved progress** keys, value encodings and backup JSON in `packages/assembly-core/src/`. Any format change needs a migration and a test that loads the previous format.
- **Asset manifest**: every file in `assets/runtime/` is listed with its byte size and SHA-256; tests fail on drift.

## With the backend

Details in [backend.md](backend.md).

```
                ┌──────────────────────── apps/web (SPA shell) ────────────────────────┐
 URL / scroll ─▶│ router (acts) ─▶ act controllers ─▶ features ─▶ engine (one renderer)│
                │        │                    │                                       │
                │        └──── state store ◀──┴── @despiece/assembly-core          │
                └───────────────┬──────────────────────────────────────────────────────┘
                                │ fetch (optional, degrades gracefully)
                        ┌───────▼────────┐
                        │  apps/api      │  Hono · Cloudflare Workers · D1
                        │  records, share│
                        │  links, events │
                        └────────────────┘
```

- **One persistent renderer** across acts so the camera can fly from the opening to a mission without a page reload (ADR 0004).
- **Hero model** rendered as one mesh per material slot: ~350 parts moved by a per-part offset texture, eight draw calls per pass, each piece still individually animatable and pickable (ADR 0005).
- **Quality tiers** chosen at startup (DPR, shadows, post-processing) from a short GPU probe; budgets in [vision](vision.md#success-criteria).
- **Offline-first**: the experience never depends on the API; records sync opportunistically.
