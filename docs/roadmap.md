# Roadmap

From working prototype to portfolio flagship. Each phase ends with something demonstrable and a green `main`. Estimates are deliberately absent until Phase 2's spike measures the hardest unknown (hero asset size and phone frame rate).

| Phase | Outcome | Key deliverables | Done when |
| --- | --- | --- | --- |
| **0 — Foundation** ✅ | Professional repo around the existing prototype | Public/private workspace split, monorepo, layered `src/`, CI, docs, ADRs | Tests + build green in CI; no private file reachable from the repo |
| **1a — Look-dev spike** 🟡 built, awaiting owner measurements and approval | The approved look proven in the browser | WebGPU page rendering the current bike with the new material slots, procedural micro-surface, studio lightformers, GTAO, Neutral tone mapping on the dimmed cyclorama ([design](design/visual-and-render-design.md#7-validation-look-dev-spike-first)) | Owner approves side-by-side; ≥ 60 fps desktop, ≥ 30 fps Medium tier on a mid-range phone; tuned constants recorded |
| **1 — Engineering baseline** | Code a senior reviewer trusts | TypeScript (strict, incremental), ESLint + Prettier, Vitest, Playwright smoke per page, `packages/assembly-core` with storage port, save-format migrations, bundle split (Three.js in its own chunk) | Domain 100 % typed and unit-tested; e2e smoke green; lint gate in CI |
| **2 — Hero asset pipeline** | The whole bike as movable, pickable parts | `tools/asset-pipeline/` (Blender + glTF-Transform), part catalog with systems, `hero.glb`, budget report in CI, spike on a mid-range phone | Budgets met (≤ 10 MB, ≤ 600 k tris, ≤ 60 draw calls); ADR 0005 accepted |
| **3 — Experience shell** | Acts 1–2 live: opening + explore | Single-renderer SPA shell, router, scroll-driven explode, system tinting and focus, loading choreography, quality tiers, old URLs redirected | First motion ≤ 2 s desktop; hero interactive ≤ 5 s on 4G phone; 60/30 fps |
| **4 — Missions & showroom** | Acts 3–4 complete | Existing missions migrated into acts with a shared mission framework, new *Ensamblaje final* mission, showroom with turntable and "Arrancar", photo mode, audio + haptics, reduced-motion path | Every mission completable by mouse, touch and keyboard; a11y audit passed |
| **5 — Backend** | Full-stack proof | `apps/api` (Hono, Workers, D1): global records, share links, anonymous step analytics; shared Zod contracts; contract tests | API deployed; web degrades gracefully when offline; ADR 0006 accepted |
| **6 — Case study & launch** | Act 5 and a polished public launch | "Cómo se hizo" page with live metrics, README media (GIF, screenshots), OG images, custom domain, Lighthouse ≥ 90 | Public URL shared in the portfolio |

## Phase 1 backlog (next)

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
