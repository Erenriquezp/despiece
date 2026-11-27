# Roadmap

From working prototype to portfolio flagship. Each phase ends with something demonstrable and a green `main`. Estimates are deliberately absent until Phase 2's spike measures the hardest unknown (hero asset size and phone frame rate).

| Phase | Outcome | Key deliverables | Done when |
| --- | --- | --- | --- |
| **0 — Foundation** ✅ | Professional repo around the existing prototype | Public/private workspace split, monorepo, layered `src/`, CI, docs, ADRs | Tests + build green in CI; no private file reachable from the repo |
| **1a — Look-dev spike** ✅ approved; tiers and dark-part look decided (phone measurement owed) | The approved look proven in the browser | WebGPU page rendering the current bike with the new material slots, procedural micro-surface, studio lightformers, GTAO, Neutral tone mapping on the dimmed cyclorama ([design](design/visual-and-render-design.md#7-validation-look-dev-spike-first)) | Owner approves side-by-side; ≥ 60 fps desktop, ≥ 30 fps Medium tier on a mid-range phone; tuned constants recorded |
| **1 — Engineering baseline** ✅ (CI e2e run pending) | Code a senior reviewer trusts | TypeScript (strict, incremental), ESLint + Prettier, Vitest, Playwright smoke per page, `packages/assembly-core` with storage port, save-format migrations, bundle split (Three.js in its own chunk) | Domain 100 % typed and unit-tested; e2e smoke green; lint gate in CI |
| **2 — Hero asset pipeline** | The whole bike as movable, pickable parts | `tools/asset-pipeline/` (Blender + glTF-Transform), part catalog with systems, `hero.glb`, budget report in CI, spike on a mid-range phone | Budgets met (≤ 10 MB, ≤ 600 k tris, ≤ 60 draw calls); ADR 0005 accepted |
| **3 — Experience shell** | Acts 1–2 live: opening + explore | Single-renderer SPA shell, router, scroll-driven explode, system tinting and focus, loading choreography, quality tiers, old URLs redirected | First motion ≤ 2 s desktop; hero interactive ≤ 5 s on 4G phone; 60/30 fps |
| **4 — Missions & showroom** | Acts 3–4 complete | Existing missions migrated into acts with a shared mission framework, new *Ensamblaje final* mission, showroom with turntable and "Arrancar", photo mode, audio + haptics, reduced-motion path | Every mission completable by mouse, touch and keyboard; a11y audit passed |
| **5 — Backend** | Full-stack proof | `apps/api` (Hono, Workers, D1): global records, share links, anonymous step analytics; shared Zod contracts; contract tests | API deployed; web degrades gracefully when offline; ADR 0006 accepted |
| **6 — Case study & launch** | Act 5 and a polished public launch | "Cómo se hizo" page with live metrics, README media (GIF, screenshots), OG images, custom domain, Lighthouse ≥ 90 | Public URL shared in the portfolio |

## Next session — start here

**State on 2026-11-25 (end of session).** `main` is green locally: Phases 0, 1a and 1 are done. Lint, format, typecheck, 74 unit tests, build and 12 Playwright smoke cases pass. The repository has **no Git remote yet**, so CI has never run (including the Chromium Playwright job).

**Start the session**

```bash
npm ci
npm run lint && npm run format:check && npm run typecheck && npm test && npm run build
npm run dev   # http://127.0.0.1:5173/lookdev.html (?tier=high|balanced|medium|low, ?profile)
```

**Waiting on the owner**

- Frame times from `lookdev.html` in the owner's own browser (which tier the auto controller settles on, p50/p75) and the first phone measurement (Medium). The automation browser cannot time rAF.
- Publishing: create the GitHub remote and push, so CI runs. Every commit so far carries the institutional e-mail from the global Git config; changing it (and rewriting history) is the owner's call, before the first push.

**Next: Phase 2 — hero asset pipeline (ADR 0005, status Proposed).** Plan it first and get the owner's review before touching sources. Sources are read-only and private (`../source-assets`, see the workspace `AGENTS.md`). Inventories and anything that echoes source names or paths go to `../private/`, never into the repo.

1. Write `docs/plans/<date>-hero-pipeline.md`: spike scope, budgets (≤ 10 MB, ≤ 600 k triangles, ≤ 60 draw calls), acceptance on a mid-range phone, rollback.
2. Inventory `../source-assets/reference-gltf/moto_ensamblaje_v04_render.gltf` headless (Blender 5.2 `--background --factory-startup`, or glTF-Transform): nodes, meshes, materials, animation channels, duplicate geometry. Write the report to `../private/`.
3. Design the part catalog (`parts.json`): stable ids, display names in Spanish, systems, source-node mapping, explode start/end transforms. The kit manual is reference only, never redistributed.
4. Spike: the hero as one mesh per material slot (the 8 slots of `material-slots.js`) moved by a per-part offset texture, picking by part index (revised from `BatchedMesh`, see ADR 0005). Measure with `lookdev.html?profile` on desktop and on the phone, then decide whether ADR 0005 moves to Accepted.
5. Pipeline scripts in `tools/asset-pipeline/` (`npm run assets:build`), manifest and budget report, CI budget check.

**Working with Codex.** Parallel tasks work well when each brief names the paths it must not touch. Codex's Windows sandbox cannot write to `.git`, so it works in a scratch clone and Claude reviews, verifies and commits. A read-only Codex review of Claude's branches has caught real bugs.

## Record — render performance pass (2026-11-25)

The owner chose from side-by-side renders, kept in the private workspace:

- **High** uses GTAO at half resolution plus TRAA. It is indistinguishable from full resolution, and frame cost on the desktop reference drops from 48 to 43 ms.
- **Balanced** is the first automatic downgrade from High: the same chain at CSS-pixel resolution, ~28.5 ms. Medium comes after it.
- Switching from High to Balanced keeps the post chain and changes only the pixel ratio.
- Dark parts use look **variant C**: graphite `absBlack` `#2E3339` with roughness 0.34, tyre sheen 0.35 and a cool shadowless rim light (`createRimLight`). Still open: re-check vertex-AO strength on dark slots once the hero asset lands.

GPU throughput per frame at 2560 × 1267, each chain measured as the first chain of its page load:

| Chain | ms per frame |
| --- | --- |
| GTAO full + TRAA | 46.5–48 |
| GTAO half + TRAA | 43 |
| No GTAO + TRAA | 36 |
| GTAO full + SMAA | 36–38.5 |
| DPR 1 + GTAO half + TRAA | 29 |
| DPR 1 + GTAO half + SMAA | 23 |

- SMAA was rejected for High: stair-stepping and sparkle on thin parts and on the tyre tread.
- Not worth adopting: GTAO with normals rebuilt from depth (the GTAO pass took ~120 ms), and RG16F velocity, which widens the three bug noted below.
- Measured cost of individual features: procedural micro-surface ~2–4 ms, clearcoat and sheen ~1 ms. Static shadows saved 3–6 ms.
- The desktop target (p75 ≤ 16.7 ms) is out of reach on this integrated-class GPU at 2.5K. Keep 60 fps as the goal for discrete GPUs and ~30 fps (Balanced) on hardware like this.

## Render engine notes (three r181)

- Render contexts are cached by MRT count and the first target's format only. Two post chains with the same count but different formats share incompatible pipelines: WebGPU validation error, black frame. The tier chains differ in count (High 3, Medium 2, Low none) and switch cleanly; keep it that way. The look-dev profiler reports such frames as errors.
- Each post-chain rebuild leaks four textures that the nodes' `dispose()` does not free (GTAO noise, a 1 × 1 depth, an unnamed texture and a full-resolution depth, about 13 MB at 2.5K). Harmless for one automatic downgrade; reuse chains if tiers start switching often.
- three advances its frame only in its animation loop; renders issued outside it share a frame id and skip once-per-frame passes. Benchmarks must call `advanceFrame` (see `engine/render/gpu-profiler.js`).

## Phase 1 backlog

1. ✅ `tsconfig.json` (strict, `allowJs`, `checkJs`) over the core package and remaining `domain/`.
2. ✅ ESLint (flat config) + Prettier; one formatting commit; lint and format gates in CI.
3. ✅ Vitest; stability and backup tests ported; `node:test` suites kept for the rest.
4. ✅ Playwright smoke against the built preview (6 pages × desktop and 390 px); CI job added.
5. ✅ `packages/assembly-core` with `StoragePort` (localStorage adapter in web, in-memory in tests); literal fixtures pin the save format.
6. ✅ `manualChunks` for `three`.

## Known issues carried from the prototype

- Three.js is its own 640 kB chunk (cached independently; warning limit set to 650 kB).
- Backup import writes several keys without atomicity.
- The current front-wheel mission treats both fork legs as a fixed base; the kit manual adds the second leg after the wheel (step 71).
- Transmission rotation centres are hard-coded numbers.
- Benches are kinematic demonstrations, not mechanical simulations.
