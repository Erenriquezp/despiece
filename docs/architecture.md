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
│       │   ├── domain/       # Pure rules and persistence: levels, progress, records, backups
│       │   └── styles/       # Global stylesheet and design tokens
│       └── tests/            # node:test suites (rules, persistence, assets, dev server, architecture)
├── docs/                     # Vision, architecture, ADRs, roadmap, pipeline, testing, levels
└── .github/                  # CI workflow and PR template
```

Planned additions (see [roadmap](roadmap.md)):

```
├── apps/api/                 # Phase 5 — Hono on Cloudflare Workers + D1
├── packages/assembly-core/   # Phase 1 — domain extracted as a typed, framework-free package
├── packages/content/         # Phase 2 — part catalog, systems, missions as validated JSON
└── tools/asset-pipeline/     # Phase 2 — Blender (bpy) + glTF-Transform scripts, reproducible exports
```

Authoring sources (Rhino, Cinema 4D, Blender files, the reference glTF, the kit manual) are **not** in this repository. They live in a private workspace next to it and are only read by the asset pipeline. The app never imports anything outside `apps/web/` — a test enforces this.

## Layers and dependency rule

```
pages ──▶ features ──▶ engine ──▶ three
  │          │
  └──────────┴──────▶ domain   (no three, no DOM, no upper layers)
```

| Layer | Owns | May import | Must not |
| --- | --- | --- | --- |
| `pages/` | Page lifecycle, DOM wiring, composing features | everything below | be imported by anyone |
| `features/` | A capability with its own UI + scene logic (drive bench, diagnosis, quiz…) | `engine`, `domain`, `three` | import `pages` |
| `engine/` | Rendering infrastructure reusable by any feature | `three` | import `features`, `domain`, `pages` |
| `domain/` | Rules, state transitions, validation, persistence format | other `domain` modules | import `three`, touch `document`/`window` |

`tests/architecture.test.js` enforces these rules on every run. Persistence currently calls `localStorage` directly from `domain/`; Phase 1 moves it behind a storage port so the core becomes fully environment-free.

## Runtime flow today

1. An HTML entry loads `src/styles/main.css` in `<head>` (no flash of unstyled content) and one controller from `src/pages/`.
2. The controller creates a `WebGLRenderer`, loads its GLB through `engine/model-loader.js` (GLTFLoader + Meshopt), finds interactive nodes **by name** and binds them to domain rules.
3. Rendering is **on demand** (`engine/render-on-demand.js`): no continuous loop while the camera is idle.
4. Every confirmed step is saved to `localStorage`; `domain/backup.js` exports/imports a versioned JSON (≤ 64 KiB, validated, merged keeping the better result).

## Contracts that must not break

- **Node names** in GLBs are the interface between art and code (`neumatico`, `rin`, `eje`, `pinon`, `corona`, `cadena`, `resorte_izquierdo`…). Renaming one is a breaking change: update the level definition and the tests together.
- **Saved progress** keys and formats in `domain/*-progress.js`, `records.js`, `suspension-level.js`, `evaluation-data.js` and `backup.js`. Any change needs a migration and a test that loads the previous format.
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
- **Hero model** rendered with `BatchedMesh`: ~1,000 animated nodes, a handful of draw calls, each piece still individually animatable and pickable (ADR 0005).
- **Quality tiers** chosen at startup (DPR, shadows, post-processing) from a short GPU probe; budgets in [vision](vision.md#success-criteria).
- **Offline-first**: the experience never depends on the API; records sync opportunistically.
