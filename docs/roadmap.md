# Roadmap

From working prototype to portfolio flagship. Each phase ends with something demonstrable and a green `main`. Estimates are deliberately absent until Phase 2's spike measures the hardest unknown (hero asset size and phone frame rate).

| Phase | Outcome | Key deliverables | Done when |
| --- | --- | --- | --- |
| **0 — Foundation** ✅ | Professional repo around the existing prototype | Public/private workspace split, monorepo, layered `src/`, CI, docs, ADRs | Tests + build green in CI; no private file reachable from the repo |
| **1a — Look-dev spike** ✅ direction approved; perf decisions and look refinement open | The approved look proven in the browser | WebGPU page rendering the current bike with the new material slots, procedural micro-surface, studio lightformers, GTAO, Neutral tone mapping on the dimmed cyclorama ([design](design/visual-and-render-design.md#7-validation-look-dev-spike-first)) | Owner approves side-by-side; ≥ 60 fps desktop, ≥ 30 fps Medium tier on a mid-range phone; tuned constants recorded |
| **1 — Engineering baseline** ✅ (CI e2e run pending) | Code a senior reviewer trusts | TypeScript (strict, incremental), ESLint + Prettier, Vitest, Playwright smoke per page, `packages/assembly-core` with storage port, save-format migrations, bundle split (Three.js in its own chunk) | Domain 100 % typed and unit-tested; e2e smoke green; lint gate in CI |
| **2 — Hero asset pipeline** | The whole bike as movable, pickable parts | `tools/asset-pipeline/` (Blender + glTF-Transform), part catalog with systems, `hero.glb`, budget report in CI, spike on a mid-range phone | Budgets met (≤ 10 MB, ≤ 600 k tris, ≤ 60 draw calls); ADR 0005 accepted |
| **3 — Experience shell** | Acts 1–2 live: opening + explore | Single-renderer SPA shell, router, scroll-driven explode, system tinting and focus, loading choreography, quality tiers, old URLs redirected | First motion ≤ 2 s desktop; hero interactive ≤ 5 s on 4G phone; 60/30 fps |
| **4 — Missions & showroom** | Acts 3–4 complete | Existing missions migrated into acts with a shared mission framework, new *Ensamblaje final* mission, showroom with turntable and "Arrancar", photo mode, audio + haptics, reduced-motion path | Every mission completable by mouse, touch and keyboard; a11y audit passed |
| **5 — Backend** | Full-stack proof | `apps/api` (Hono, Workers, D1): global records, share links, anonymous step analytics; shared Zod contracts; contract tests | API deployed; web degrades gracefully when offline; ADR 0006 accepted |
| **6 — Case study & launch** | Act 5 and a polished public launch | "Cómo se hizo" page with live metrics, README media (GIF, screenshots), OG images, custom domain, Lighthouse ≥ 90 | Public URL shared in the portfolio |

## Next session — start here

State on 2026-11-25: Phase 1 items 1, 3, 4, 5 and 6 done (TypeScript `checkJs` on the core, Vitest, Playwright smoke, `packages/assembly-core` with `StoragePort`, Three.js chunk); render performance pass measured and partly applied. Run `npm ci && npm run dev`; profile with `http://127.0.0.1:5173/lookdev.html?profile` (subset: `?profile=<ids>`; first post chain: `&ao=off|half|full&aa=traa|smaa|fxaa`).

**1. Render performance — tier decision applied (2026-11-25).** Owner chose from side-by-side renders: High now uses GTAO at half resolution (indistinguishable from full; desktop reference 48 → 43 ms) and the automatic downgrade from High goes to a new **Balanced** tier — the High chain at CSS-pixel resolution (~28.5 ms there) — before Medium. Balanced only changes the pixel ratio, so the switch keeps the post chain (no rebuild). Verified on the desktop reference: High → Balanced downgrade, no validation errors.

Measurements behind the decision (GPU throughput per frame at 2560 × 1267, each chain first in its page load): GTAO full + TRAA 46.5–48; GTAO half + TRAA 43; no GTAO + TRAA 36; GTAO full + SMAA 36–38.5; DPR 1 + GTAO half + TRAA 29; DPR 1 + GTAO half + SMAA 23. SMAA was rejected for High (stair-stepping and sparkle on thin parts and tyre tread). Not worth it: GTAO with normals rebuilt from depth (~120 ms GTAO pass); RG16F velocity (widens the three bug below). Procedural micro-surface ~2–4 ms; clearcoat/sheen ~1 ms; static shadows saved 3–6 ms.

Still open: the desktop target (p75 ≤ 16.7 ms) is out of reach on this integrated-class GPU at 2.5K; keep 60 fps as the goal for discrete GPUs and ~30 fps (Balanced) here. Owed: the owner's own numbers from `lookdev.html` in their browser, and the phone measurement (Medium).

**2. Look refinement — done (2026-11-25).** Owner chose variant C: graphite `absBlack` `#2E3339` (roughness 0.34), tyre sheen 0.35 and a cool shadowless rim light (`createRimLight`). Still open: re-check vertex-AO strength on dark slots once the hero asset lands.

**3. Phase 1 — done (2026-11-25).** ESLint (flat config) + Prettier added, codebase formatted in one commit (listed in `.git-blame-ignore-revs`), lint and format gates in CI. Still to confirm: the first green run of the Chromium Playwright CI job (needs a push).

**4. Then Phase 2** (full hero pipeline, ADR 0005).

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
