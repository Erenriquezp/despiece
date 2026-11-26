# Roadmap

From working prototype to portfolio flagship. Each phase ends with something demonstrable and a green `main`. Estimates are deliberately absent until Phase 2's spike measures the hardest unknown (hero asset size and phone frame rate).

| Phase | Outcome | Key deliverables | Done when |
| --- | --- | --- | --- |
| **0 — Foundation** ✅ | Professional repo around the existing prototype | Public/private workspace split, monorepo, layered `src/`, CI, docs, ADRs | Tests + build green in CI; no private file reachable from the repo |
| **1a — Look-dev spike** ✅ direction approved; perf decisions and look refinement open | The approved look proven in the browser | WebGPU page rendering the current bike with the new material slots, procedural micro-surface, studio lightformers, GTAO, Neutral tone mapping on the dimmed cyclorama ([design](design/visual-and-render-design.md#7-validation-look-dev-spike-first)) | Owner approves side-by-side; ≥ 60 fps desktop, ≥ 30 fps Medium tier on a mid-range phone; tuned constants recorded |
| **1 — Engineering baseline** | Code a senior reviewer trusts | TypeScript (strict, incremental), ESLint + Prettier, Vitest, Playwright smoke per page, `packages/assembly-core` with storage port, save-format migrations, bundle split (Three.js in its own chunk) | Domain 100 % typed and unit-tested; e2e smoke green; lint gate in CI |
| **2 — Hero asset pipeline** | The whole bike as movable, pickable parts | `tools/asset-pipeline/` (Blender + glTF-Transform), part catalog with systems, `hero.glb`, budget report in CI, spike on a mid-range phone | Budgets met (≤ 10 MB, ≤ 600 k tris, ≤ 60 draw calls); ADR 0005 accepted |
| **3 — Experience shell** | Acts 1–2 live: opening + explore | Single-renderer SPA shell, router, scroll-driven explode, system tinting and focus, loading choreography, quality tiers, old URLs redirected | First motion ≤ 2 s desktop; hero interactive ≤ 5 s on 4G phone; 60/30 fps |
| **4 — Missions & showroom** | Acts 3–4 complete | Existing missions migrated into acts with a shared mission framework, new *Ensamblaje final* mission, showroom with turntable and "Arrancar", photo mode, audio + haptics, reduced-motion path | Every mission completable by mouse, touch and keyboard; a11y audit passed |
| **5 — Backend** | Full-stack proof | `apps/api` (Hono, Workers, D1): global records, share links, anonymous step analytics; shared Zod contracts; contract tests | API deployed; web degrades gracefully when offline; ADR 0006 accepted |
| **6 — Case study & launch** | Act 5 and a polished public launch | "Cómo se hizo" page with live metrics, README media (GIF, screenshots), OG images, custom domain, Lighthouse ≥ 90 | Public URL shared in the portfolio |

## Next session — start here

State on 2026-11-25: Phase 1 items 1, 3, 4, 5 and 6 done (TypeScript `checkJs` on the core, Vitest, Playwright smoke, `packages/assembly-core` with `StoragePort`, Three.js chunk); render performance pass measured and partly applied. Run `npm ci && npm run dev`; profile with `http://127.0.0.1:5173/lookdev.html?profile` (subset: `?profile=<ids>`; first post chain: `&ao=off|half|full&aa=traa|smaa|fxaa`).

**1. Render performance — decisions pending (owner).** Desktop reference, High at 2560 × 1267 px (DPR 1.25), GPU throughput per frame (frames back to back until the queue drains; each chain measured as the first chain of a page load):

| Variant | ms / frame |
| --- | --- |
| High as shipped (GTAO full + TRAA) | ~46.5 |
| GTAO half resolution + TRAA | ~43 |
| No GTAO + TRAA | ~36 |
| GTAO full + SMAA | ~36 |
| No GTAO + SMAA | ~30 |
| High at DPR 1 (2048 × 1014) | ~32 |
| GTAO full + SMAA at DPR 1 | ~27.5 |

Applied: static key-light shadow map (−3 to −6 ms vs re-rendering it every frame), threshold margins (22/36 ms). Not worth it: GTAO with normals rebuilt from depth (the GTAO pass jumps to ~120 ms); RG16F velocity (scene pass ~21 → ~15.5 ms by timestamps, but no throughput gain and it widens the three bug below). The procedural micro-surface costs ~2–4 ms; clearcoat/sheen ~1 ms.

No variant reaches 16.7 ms on this GPU at this resolution: the cost is fill rate (physical materials on 3.2 Mpx) plus TRAA (~10 ms) and GTAO (~10 ms). Side-by-side renders with the final look (2026-11-25, same camera, canvas pixels at display size; sheets kept in the private workspace), ms/frame: A as shipped 48.1 · B DPR 1 33.6 · C SMAA 38.5 · D GTAO half 43.0 · E DPR 1 + GTAO half 29.0 · F DPR 1 + GTAO half + SMAA 23.3. D is indistinguishable from A; B and E are slightly softer; SMAA (C, F) shows stair-stepping and sparkle on thin parts and tyre tread. Owner to pick; `lookdev.html?tier=high&dpr=1&ao=half` reproduces E. Then the phone measurement (Medium) the spike still owes, and the owner's own numbers from `?profile` (this environment cannot time rAF).

**2. Look refinement — done (2026-11-25).** Owner chose variant C: graphite `absBlack` `#2E3339` (roughness 0.34), tyre sheen 0.35 and a cool shadowless rim light (`createRimLight`). Still open: re-check vertex-AO strength on dark slots once the hero asset lands.

**3. Phase 1 remainder:** ESLint (flat config) + Prettier, one formatting commit, lint gate in CI — run it when no other branch is open, it touches every file. First green Chromium run of the Playwright CI job still to confirm.

**4. Then Phase 2** (full hero pipeline, ADR 0005).

## Render engine notes (three r181)

- Render contexts are cached by MRT count and the first target's format only. Two post chains with the same count but different formats share incompatible pipelines: WebGPU validation error, black frame. The tier chains differ in count (High 3, Medium 2, Low none) and switch cleanly; keep it that way. The look-dev profiler reports such frames as errors.
- Each post-chain rebuild leaks four textures that the nodes' `dispose()` does not free (GTAO noise, a 1 × 1 depth, an unnamed texture and a full-resolution depth, about 13 MB at 2.5K). Harmless for one automatic downgrade; reuse chains if tiers start switching often.
- three advances its frame only in its animation loop; renders issued outside it share a frame id and skip once-per-frame passes. Benchmarks must call `advanceFrame` (see `engine/render/gpu-profiler.js`).

## Phase 1 backlog

1. ✅ `tsconfig.json` (strict, `allowJs`, `checkJs`) over the core package and remaining `domain/`.
2. ESLint (flat config) + Prettier; one formatting commit; lint in CI.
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
