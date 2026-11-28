# Architecture

This document describes the system **as it is today** and **where it is going**. Decisions and their trade-offs live in [ADRs](adr/README.md); this page is the map.

## Repository layout

```
taller-moto/
├── apps/
│   └── web/                  # The experience (Vite + Three.js)
│       ├── *.html            # Page entries (multi-page today, single shell in Phase 3)
│       ├── assets/runtime/   # Game-ready GLB/images + manifest.json (sizes, SHA-256, provenance)
│       ├── src/
│       │   ├── pages/        # One controller per HTML entry: wires DOM, scene and domain
│       │   ├── features/     # Self-contained feature modules (benches, diagnosis, quiz, evaluation viewer)
│       │   ├── engine/       # Three.js infrastructure: loading, camera, render-on-demand, palette
│       │   ├── domain/       # Web-specific bike viewer data
│       │   ├── storage.js   # Browser StoragePort adapter
│       │   └── styles/       # Global stylesheet and design tokens
│       └── tests/            # node:test suites for app integration, assets, dev server and architecture
├── packages/
│   └── assembly-core/       # Strictly checked game rules, persistence formats and Vitest suites
├── docs/                     # Vision, architecture, ADRs, roadmap, pipeline, testing, levels
└── .github/                  # CI workflow and PR template
```

Planned additions (see [roadmap](roadmap.md)):

```
├── apps/api/                 # Phase 5 — Hono on Cloudflare Workers + D1
├── packages/content/         # Phase 2 — part catalog, systems, missions as validated JSON
└── tools/asset-pipeline/     # Phase 2 — Blender (bpy) + glTF-Transform scripts, reproducible exports
```

Authoring sources (Rhino, Cinema 4D, Blender files, the reference glTF, the kit manual) live in a private workspace next to the repository and only the asset pipeline reads them. The app imports its own files by path and workspace packages by name. Both Vite dev configs allow filesystem serving under `apps/web/` and `packages/`. Tests enforce the path boundary.

## Layers and dependency rule

```
pages ──▶ features ──▶ engine ──▶ three
  │          │
  └──────────┴──────▶ web domain and @taller-moto/assembly-core
```

| Layer | Owns | May import | Must not |
| --- | --- | --- | --- |
| `pages/` | Page lifecycle, DOM wiring, composing features | everything below and the browser storage adapter | be imported by anyone |
| `features/` | A capability with its own UI + scene logic (drive bench, diagnosis, quiz…) | `engine`, web domain, assembly core, `three` | import `pages` |
| `engine/` | Rendering infrastructure reusable by any feature | other engine modules and `three` | depend on application layers or assembly core |
| `apps/web/src/domain/` | Bike viewer camera targets and navigation | other web domain modules | import `three` or use DOM globals |
| `packages/assembly-core/` | Levels, rules, state transitions, validation and persistence formats | modules within the package | depend on browser globals, Three.js or app code |

`apps/web/tests/architecture.test.js` enforces the layer rules. The Phase 1 extraction is complete. The web app imports `@taller-moto/assembly-core` by name, and the root typecheck checks its JavaScript in strict mode.

Persistence functions take a `StoragePort` as their first argument. The port exposes `getItem(key)` returning a string or `null`, and `setItem(key, value)` accepting strings. `apps/web/src/storage.js` selects the browser adapter and resolves `localStorage` on access, so the core can recover when storage is blocked. Tests and future server consumers can create isolated stores with `createMemoryStorage()`.

## Runtime flow today

1. An HTML entry loads `src/styles/main.css` in `<head>` (no flash of unstyled content) and one controller from `src/pages/`.
2. The controller creates a `WebGLRenderer`, loads its GLB through `engine/model-loader.js` (GLTFLoader + Meshopt), finds interactive nodes **by name** and binds them to domain rules.
3. Rendering is **on demand** (`engine/render-on-demand.js`): no continuous loop while the camera is idle.
4. Every confirmed step is saved through the browser adapter. Assembly core exports and imports a versioned JSON backup (≤ 64 KiB, validated, merged keeping the better result).

## Contracts that must not break

- **Node names** in GLBs are the interface between art and code (`neumatico`, `rin`, `eje`, `pinon`, `corona`, `cadena`, `resorte_izquierdo`…). Renaming one is a breaking change: update the level definition and the tests together.
- **Saved progress** keys, value encodings and backup JSON in `packages/assembly-core/src/`. Any format change needs a migration and a test that loads the previous format.
- **Asset manifest**: every file in `assets/runtime/` is listed with its byte size and SHA-256; tests fail on drift.

## Target architecture (end of Phase 3)

```
                ┌──────────────────────── apps/web (SPA shell) ────────────────────────┐
 URL / scroll ─▶│ router (acts) ─▶ act controllers ─▶ features ─▶ engine (one renderer)│
                │        │                    │                                       │
                │        └──── state store ◀──┴── @taller-moto/assembly-core          │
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
