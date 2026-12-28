# Engineering log

What was built in each milestone, what the reviews found and what was measured. "The owner" is the author, who chose the look from side-by-side options. Before 2026-12-27 documents call the product *Taller Moto* ([ADR 0009](adr/0009-product-name-and-view-names.md)). What is still open is in the [roadmap](roadmap.md).

## Milestones

1. ✅ **Owner look review of Phase 3** (approved as is, 2026-11-28). Copy lives in `apps/web/index.html` and `apps/web/src/domain/systems-content.js`, per-beat framing in `act-intro.js` (`BEAT_SHIFT`), beat timing in `domain/story.js`.
2. ✅ **Posters** (2026-11-28): `npm run assets:poster` renders the shell's first frame in landscape and portrait (≈ 33 kB WebP each) through the production build; `index.html` serves them with `<picture>` and `object-fit: contain`, which scales like the live framing. Re-run it whenever the look, the framing or the hero changes.
3. ✅ **Merged `feat/experience-shell` into `main`** (2026-11-28). The full run surfaced one intermittent e2e failure: the shell remounts the act when the 3D arrives, which dropped keyboard focus in the Explore dock; fixed by restoring focus through `data-focus-key`, with a deterministic test.
4. ✅ **Phase 4a** (2026-11-28): framework and the front wheel in the shell, workshop hub. Owner choices: hand-over gathers the parts in place with a 150 ms dip, HUD option B (bottom bar), hub option A (cards).
5. ✅ **Phase 4b** (2026-12-11): transmission and suspension played in the shell with explicit leg choice, the drive bench (instanced chain links, TRAA checked on a real GPU) and the compression bench; v2 store and backups for both; legacy pages retired with 301s. Two independent reviews addressed. The owner approved the look after one fix: the drive rotors turned about the bench's Z while the shafts are tilted 9.7°, so the rear wheel wobbled. E2E: the exit-with-motion case runs in a browser of its own (`missions-leaving.spec.js`), because headless Chromium with software GL stalls its frames and held up the next test.
6. ✅ **Phase 4c** (2026-12-11): the final assembly (now «Armado final»): seven blocks of the hero placed on the frame at `/taller/ensamblaje` (owner's layout B, blocks grouped by contact). Frame cost on the desktop reference with every block out and live shadows: 47.5 ms (explode at 50 % in the same session: 43 ms). An independent review was addressed, 162 e2e cases pass, and the owner approved the look.
7. ✅ **Hyperreal scale model** (2026-12-25, look approved by the owner, merged 2026-12-27): 46 new parts and 24 remodelled ones, 17 finishes, new studio lighting ([ADR 0005](adr/0005-hero-asset-pipeline-batchedmesh.md), last amendment).
8. ✅ **Showroom, «Vitrina»** (2026-12-25, approved by the owner, merged 2026-12-27): turntable with rollers (owner's choice), Arrancar, photo mode and summary ([showroom.md](showroom.md)).
9. ✅ **UI refresh** (2026-12-25, approved by the owner, merged 2026-12-27): clearer names, new navbar with «Tu progreso», Explorar with callouts, missions with one bar and one panel, Armar with the bike that completes itself, self-hosted fonts ([design](design/2026-12-25-ui-refresh-design.md)).
10. ✅ **Sound, haptics and accessibility** (approved by the owner and merged 2026-12-27): synthesised sound in the owner's direction C, off by default; axe on every view ([design](design/2026-12-27-sound-haptics-accessibility-design.md)). Vibration on a phone and a pass with a real screen reader are still to be checked. The pass also found the compression bench dead since item 7 (its springs had become two meshes each); fixed, with a test on the real model. On a real GPU the browser suite passes, except one intermittent case in Explore at 390 px (Forward to a system's card), seen once and not again in 19 runs.
11. ✅ **Backend** (merged and deployed 2026-12-27): records counted by replaying the moves, short links to a view, anonymous step counters. The owner chose one line for the comparison, one button to copy the link, and the bike alone when a link opens.
12. **At the end of the project (owner's call):** frame times in the owner's browser and on a mid-range phone (Medium p75 ≤ 33 ms while scrubbing, hero interactive ≤ 5 s on 4G), which also decides whether ADR 0005 moves to Accepted. The automation browser throttles rAF, so these numbers must come from the owner.

## Record — hero rotation spike (2026-11-28)

Phase 4a, throwaway branch `spike/hero-rotation`. On `lookdev.html?model=hero&spin` the front and rear wheels, the crown and the pinion turn through a per-part rotation texture, the static chain is hidden through the offset texel's `w`, and 32 instanced links run along the drive bench's link curve registered in hero space (similarity from the pinion and crown centres, scale 1.0003).

| Check | Result |
| --- | --- |
| WebGPU and WebGL2 | Render with no console errors |
| TRAA while spinning | Spokes, gears and links stay sharp (links need previous instance matrices) |
| GPU median per frame, High, 2560 × 1337 | 34.64 ms static hero → 35.16 ms with the rotation shader and links (+1.5 %; gate ≤ +10 %) |
| Draw calls / triangles | +1 per pass / +35 k |

Decision: the texture route is adopted for the showroom ([ADR 0005 amendment](adr/0005-hero-asset-pipeline-batchedmesh.md#amendment--per-part-rotation-and-visibility-2026-11-28)); separate meshes are not needed.

## Record — experience shell (2026-11-28)

- Owner decisions: native-scroll story (no scroll hijacking), own vanilla JS (no framework or animation library), cinematic centred composition mixing the best of three mock-ups, navbar hidden until needed, information only when needed, the five-beat storyboard.
- Measured on the production build in the automation browser: first motion 154 ms (target ≤ 2 s). Hero-interactive cannot be measured there (throttled rAF).
- An independent review found no blockers and six important issues (camera hand-over, teardown leaks, history stacking, 3D-dependent boot, reduced-motion counters, keyboard focus); all fixed with tests.

## Record — hero spike (2026-11-27)

Measured in the automation browser on the desktop reference (integrated GPU, 2560 × 1337, High tier, WebGPU), each value as the first chain of a page load:

| Gate (ADR 0005) | Result | Limit |
| --- | --- | --- |
| `hero.glb` + `hero-parts.json` | 7.62 MB | ≤ 10 MB |
| Triangles | 591,551 | ≤ 600,000 |
| Draw calls per frame, all passes | 15 on High, 12 on Low | ≤ 60 |
| GPU frame cost vs `moto_completa_ao` (44.4 ms) | 45.7 ms assembled (× 1.03), 51.8 ms at 50 % explode (× 1.17) | ≤ × 1.25 |
| CPU per frame for the explode (`setExplode` + `update`) | 0.034 ms | ≤ 0.5 ms |
| Hero build at load (decode 58 ms, catalog 14 ms, meshes ~120 ms) | ~0.25 s; first-frame time in the dev server is dominated by shader compilation and not comparable to the gate | ≤ 1.5 s to first frame (production build) |
| Phone, Medium p75 while scrubbing | not measured | ≤ 33 ms |

- Moving parts stay sharp under TRAA: the vertex function writes `positionPrevious`, and a test pins the generated WGSL and GLSL.
- The WebGL2 fallback renders the hero and the explode with no errors.
- Picking is built on the first click (~0.2 s), then ~40 ms per click with the ray through the whole bike. Hover picking in Phase 3 will need a coarser first pass or a GPU id buffer.
- The pipeline found and works around three facts of the reference export: unnamed materials (palette recovered by registration), translation-only explode (one path per part), and cubic easing tracks (resampled within 0.1 mm).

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
