# Roadmap

From working prototype to portfolio flagship. Each phase ends with something demonstrable and a green `main`. Estimates are deliberately absent until Phase 2's spike measures the hardest unknown (hero asset size and phone frame rate).

| Phase | Outcome | Key deliverables | Done when |
| --- | --- | --- | --- |
| **0 — Foundation** ✅ | Professional repo around the existing prototype | Public/private workspace split, monorepo, layered `src/`, CI, docs, ADRs | Tests + build green in CI; no private file reachable from the repo |
| **1a — Look-dev spike** ✅ direction approved; perf pass and look refinement open | The approved look proven in the browser | WebGPU page rendering the current bike with the new material slots, procedural micro-surface, studio lightformers, GTAO, Neutral tone mapping on the dimmed cyclorama ([design](design/visual-and-render-design.md#7-validation-look-dev-spike-first)) | Owner approves side-by-side; ≥ 60 fps desktop, ≥ 30 fps Medium tier on a mid-range phone; tuned constants recorded |
| **1 — Engineering baseline** | Code a senior reviewer trusts | TypeScript (strict, incremental), ESLint + Prettier, Vitest, Playwright smoke per page, `packages/assembly-core` with storage port, save-format migrations, bundle split (Three.js in its own chunk) | Domain 100 % typed and unit-tested; e2e smoke green; lint gate in CI |
| **2 — Hero asset pipeline** | The whole bike as movable, pickable parts | `tools/asset-pipeline/` (Blender + glTF-Transform), part catalog with systems, `hero.glb`, budget report in CI, spike on a mid-range phone | Budgets met (≤ 10 MB, ≤ 600 k tris, ≤ 60 draw calls); ADR 0005 accepted |
| **3 — Experience shell** | Acts 1–2 live: opening + explore | Single-renderer SPA shell, router, scroll-driven explode, system tinting and focus, loading choreography, quality tiers, old URLs redirected | First motion ≤ 2 s desktop; hero interactive ≤ 5 s on 4G phone; 60/30 fps |
| **4 — Missions & showroom** | Acts 3–4 complete | Existing missions migrated into acts with a shared mission framework, new *Ensamblaje final* mission, showroom with turntable and "Arrancar", photo mode, audio + haptics, reduced-motion path | Every mission completable by mouse, touch and keyboard; a11y audit passed |
| **5 — Backend** | Full-stack proof | `apps/api` (Hono, Workers, D1): global records, share links, anonymous step analytics; shared Zod contracts; contract tests | API deployed; web degrades gracefully when offline; ADR 0006 accepted |
| **6 — Case study & launch** | Act 5 and a polished public launch | "Cómo se hizo" page with live metrics, README media (GIF, screenshots), OG images, custom domain, Lighthouse ≥ 90 | Public URL shared in the portfolio |

## Next session — start here

State on 2026-11-23: Phase 0 done; Phase 1a (look-dev spike) merged into `main` and approved as a direction, with two open follow-ups. Run `npm ci && npm run dev`, open `http://127.0.0.1:5173/lookdev.html` (`?tier=high|medium|low`, `?backend=webgl`).

**1. Render performance pass (blocking for Phase 3).** Owner measured High p50 33.8 / p75 50.1 ms and Medium 49.8 ms on the desktop reference — targets are p75 ≤ 16.7 ms (desktop High) and ≤ 33 ms (phone Medium). Medium not being faster than High points away from GTAO/TRAA and towards per-frame fixed costs. Measure first (per-pass GPU timing via `renderer.info` / WebGPU timestamp queries, one variable at a time), then likely candidates, in order:
   - Shadow map re-rendered every frame for a static scene (doubles the 304 k triangles): render shadows only when the light, tier or model changes (`shadowMap.autoUpdate = false` + `needsUpdate`).
   - Physical material cost on ~300 k triangles: clearcoat/sheen only where the slot needs them; check that materials are shared per slot (8 + variants, not per mesh).
   - Render size: viewport 2048 × 1070 at DPR 1.25 → 2560 × 1338 px on High; validate the DPR cap and consider a lower render scale for GTAO.
   - `PCFSoftShadowMap` and 2048² maps on High; PMREM/env sampling.
   - Then the phone measurement (Medium) the spike still owes.

**2. Look refinement.** Owner feedback: black parts do not separate from each other; small details need work. Start with: lift `absBlack` towards the source "grafito" (≈ `#333A42`) or add a cool rim/strip light so silhouettes of dark parts catch an edge; give black plastic a slightly lower roughness so the softbox reads on it; check tyre sheen; re-check the vertex-AO strength on dark slots (AO on near-black albedo crushes to black). Compare against `docs/design/lookdev/after.png`.

**3. Deferred minors from the spike review:** sample frame times only in "Después" mode; add margin to the downgrade thresholds (33/20 ms sit exactly on 30/50 Hz displays — e.g. 36/22 ms); make the Blender bake skip hidden meshes and fail loudly (`--python-exit-code 1`); react to DPR changes without a resize.

**4. Then Phase 1** (backlog below) and Phase 2 (full hero pipeline, ADR 0005).

## Phase 1 backlog

1. Add `tsconfig.json` (strict, `allowJs`, `checkJs`), fix reported issues in `domain/`.
2. ESLint (flat config) + Prettier; one formatting commit; lint in CI.
3. Introduce Vitest; port `stability.test.js` and backup tests; keep `node:test` suites until ported.
4. Playwright: open each page, wait for the model, assert no console errors; run in CI with the built preview.
5. Extract `packages/assembly-core`: levels, progress, records, backup, with a `StoragePort` (localStorage adapter in web, in-memory in tests).
6. `manualChunks` for `three` so the 639 kB shared chunk is cached independently of app code.

## Known issues carried from the prototype

- Three.js is bundled into one 639 kB shared chunk (build warning).
- Backup import writes several keys without atomicity.
- The current front-wheel mission treats both fork legs as a fixed base; the kit manual adds the second leg after the wheel (step 71).
- Transmission rotation centres are hard-coded numbers.
- Benches are kinematic demonstrations, not mechanical simulations.
