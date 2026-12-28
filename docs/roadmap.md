# Roadmap

From working prototype to portfolio flagship. Each phase ends with something demonstrable and a green `main`. How each one went, with its measurements, is in the [engineering log](engineering-log.md).

| Phase | Outcome | Key deliverables | Done when |
| --- | --- | --- | --- |
| **0 — Foundation** ✅ | Professional repo around the existing prototype | Public/private workspace split, monorepo, layered `src/`, CI, docs, ADRs | Tests + build green in CI; no private file reachable from the repo |
| **1a — Look-dev spike** ✅ approved; tiers and dark-part look decided (phone measurement owed) | The approved look proven in the browser | WebGPU page rendering the current bike with the new material slots, procedural micro-surface, studio lightformers, GTAO, Neutral tone mapping on the dimmed cyclorama ([design](design/visual-and-render-design.md#7-validation-look-dev-spike-first)) | Owner approves side-by-side; ≥ 60 fps desktop, ≥ 30 fps Medium tier on a mid-range phone; tuned constants recorded |
| **1 — Engineering baseline** ✅ | Code a senior reviewer trusts | TypeScript (strict, incremental), ESLint + Prettier, Vitest, Playwright smoke per page, `packages/assembly-core` with storage port, save-format migrations, bundle split (Three.js in its own chunk) | Domain 100 % typed and unit-tested; e2e smoke green; lint gate in CI |
| **2 — Hero asset pipeline** ✅ phone measurement pending | The whole bike as movable, pickable parts | `tools/asset-pipeline/` (Blender + glTF-Transform), part catalog with systems, `hero.glb`, budget report in CI, spike on a mid-range phone | Budgets met (≤ 10 MB, ≤ 600 k tris, ≤ 60 draw calls); ADR 0005 accepted |
| **3 — Experience shell** ✅ merged 2026-11-28 (owner approved the look); phone measurement pending | Acts 1–2 live: opening + explore | Single-renderer SPA shell, router, scroll-driven explode, system tinting and focus, loading choreography, quality tiers, old URLs redirected | First motion ≤ 2 s desktop; hero interactive ≤ 5 s on 4G phone; 60/30 fps |
| **4 — Missions & showroom** ✅ merged 2026-12-27; vibration on a phone and a real screen reader still to be checked | Acts 3–4 complete | Existing missions migrated into acts with a shared mission framework, new final assembly mission («Armado final»), showroom with turntable and "Arrancar", photo mode, audio + haptics, reduced-motion path | Every mission completable by mouse, touch and keyboard; a11y audit passed |
| **5 — Backend** ✅ deployed 2026-12-27 | Full-stack proof | `apps/api` (Hono, Workers, D1): global records, share links, anonymous step analytics; shared Zod contracts; contract tests | API deployed; web degrades gracefully when offline; ADR 0006 accepted |
| **6 — Case study & launch** ✅ public 2026-12-27; Lighthouse ≥ 90 not reached on the opening | Act 5 and a polished public launch | "Memoria técnica" page with live metrics, README media (GIF, screenshots), OG images, custom domain, Lighthouse ≥ 90 | Public URL shared in the portfolio |

## Where it stands

Phases 0 to 6 are merged and the site is public at <https://despiece.erenriquezp.workers.dev>.

| Lighthouse, public site (2026-12-27) | Performance | Accessibility, best practices, SEO |
| --- | --- | --- |
| Opening, desktop | 78–80 | 100 |
| Opening, simulated phone | 68–69 | 100 |
| Memoria, simulated phone | 100 | 100 |

The opening stays below the target of 90 because it prepares the 3D as soon as the page loads.

**Still owed**

- Frame times on a mid-range phone (Medium p75 ≤ 33 ms while scrubbing, hero interactive ≤ 5 s on 4G). They decide whether [ADR 0005](adr/0005-hero-asset-pipeline-batchedmesh.md) moves to Accepted.
- Vibration on a phone, and a pass with a real screen reader.
- A custom domain (optional).

## Known limits

- Deferred from the Phase 4a review: a run open in one tab overwrites a backup imported or a run saved in another (the Phase 4b review found the same for transmission and suspension: the stale tab's next clock tick rewrites the run); `/taller/` then «Taller» pushes a duplicate history entry; route lookups should use `Object.hasOwn` (`/taller/constructor`). (The `location.assign` bounce is gone with Phase 4b, and the hub now counts a completed v2 run when storage refused the completion mark.)
- Showroom: the transmission's shafts are tilted about 9.7° from the bench's Z (owner saw the rear wheel wobble, fixed 2026-12-11). Any hero wheel or gear spin must turn about each part's measured symmetry axis, not a frame axis.
- Deferred from the Phase 4b review: a Reto hint bought on a step is not remembered across a reload (v2 runs store the hint count, not whether the current step's guide is showing), so the player pays again to see it; this holds for all three missions, and a legacy transmission save migrated mid-hint behaves the same way.
- Deferred from the Phase 4c review: a resize that keeps the layout leaves a drag in progress on its old screen path (benches included); rotating during an exit that is then cancelled keeps the old framing until the next move; culling bounds stay enlarged after the final assembly (slightly less culling).
- TRAA rewrites the camera's aspect through `setViewOffset`, and with 0 × 0 targets on its first frame: the pipeline restores it after each frame (fixed 2026-12-11; the opening went black on WebGPU desktops). Software-rendered browser tests never use TRAA, so check changes to the stage on a real GPU too.
- Seen once and not reproduced (2026-12-27): the whole canvas black in photo mode, «Transmisión», in an automated capture of the development server. About 40 attempts did not repeat it, with the change from High to Balanced forced at many different frames and on the public site. A lost GPU now shows a notice, but nothing proves that was the cause. If it comes back, note the browser, the GPU and the console.
- WebGL2 does not report draw counts in three r181, so beat 4 keeps the HTML figures on that backend.
- Hover picking runs only when the pointer rests (about 40 ms per pick through the whole bike); a GPU id buffer would make it instant.
- Palette: per-mesh corrections where the transfer disagrees with the old bike (rear fairing graphite instead of red, fewer blue connectors); mirrored left/right meshes that disagree are the cheapest systematic fix.

## Known issues carried from the prototype

- Three.js is its own 640 kB chunk (cached independently; warning limit set to 650 kB).
- Backup import writes several keys without atomicity.
- The current front-wheel mission treats both fork legs as a fixed base; the kit manual adds the second leg after the wheel (step 71).
- Transmission rotation centres are hard-coded numbers.
- Benches are kinematic demonstrations, not mechanical simulations.
