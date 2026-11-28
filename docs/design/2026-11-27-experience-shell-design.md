# Experience shell — Acts 1 and 2 (Phase 3) design

- **Status:** Draft for owner approval
- **Date:** 2026-11-27
- **Scope:** roadmap Phase 3: the single-renderer shell, the scroll-driven opening (Act 1) and a first Explore act (Act 2). Builds on [ADR 0004](../adr/0004-layered-app-and-single-renderer-shell.md), [ADR 0005](../adr/0005-hero-asset-pipeline-batchedmesh.md), the [visual and render design](visual-and-render-design.md) and the [vision](../vision.md).

## 1. Intent

A recruiter opens the link, often on a phone, and decides in 15–30 seconds. The opening must deliver the "wow" (the bike taking itself apart under their thumb) and, in the same 20 seconds, the engineering story (353 parts, 10 systems, 143 MB → 7.6 MB). A senior reviewer who stays must find a shell that is clean to read: one renderer, small act controllers, pure tested logic for everything that is not drawing.

## 2. Decisions taken with the owner (2026-11-27)

| Topic | Decision |
| --- | --- |
| Scroll model | **Native scroll story** (option B): the page is several screens tall, the 3D stage stays fixed, and scroll progress drives the explode, the camera and the text. No scroll hijacking. |
| Build approach | **Own vanilla JS** (the existing stack): a tiny router and one scroll-progress source that drives 3D and text. No UI framework, no GSAP, no CSS scroll timelines (Firefox support). Claude's recommendation, accepted. |
| Composition | **Cinematic, centred** (mock-up C) mixed with the best of the others: one idea per screen, centred over the bike; a progress rail (from C), real data beats (from B), glass cards and pills (from A). |
| Navbar | **Starts hidden**; appears when the user scrolls up, reaches the end, or presses Tab; hides again when scrolling down. |
| Information | **Only when needed**: each text enters with the animation that explains it and leaves when the next beat starts. |
| Story | The five beats in §4, approved from the storyboard (private workspace, `.superpowers/brainstorm/…/portada-guion-v2.html`). |
| Scope | Act 1, a basic Act 2 (tint by system, select a system → camera flies to it, card), router and redirects. Missions stay separate pages until Phase 4. |

## 3. Goals, non-goals, anti-goals

**Goals.** Something moves on screen in ≤ 2 s on desktop broadband; the hero is interactive in ≤ 5 s on a mid-range phone over 4G; 60 fps desktop reference, ≥ 30 fps phone (Medium tier); the whole story readable with mouse, touch, keyboard and a screen reader; deep links (`/explorar/motor`) work after a reload.

**Non-goals.** Migrating the missions into the shell (Phase 4); showroom, photo mode, audio (Phase 4); the case-study page (Phase 6, the "Cómo se hizo" link stays out until it exists); backend (Phase 5); per-mesh palette polish.

**Anti-goals** (failure even if it works). A spinner or blank canvas for more than ~3 s; scroll that fights the user (momentum lost, back button broken); a wall of text on any screen; fast camera spins that cause motion sickness; a broken layout at 390 px; a shell that needs instructions.

## 4. The story (Act 1, route `/`)

Scroll progress `p ∈ [0, 1]` over a page about five viewports tall. Beats overlap by a few percent so one text fades out while the next fades in.

| Beat | `p` | Stage | Text and the animation that explains it | Appears / disappears |
| --- | --- | --- | --- | --- |
| 1 · Presentación | 0–0.08 | Assembled bike, very slow orbit | «Una moto de 353 piezas.» word by word, then «Desármala.» in signal red; a pulsing scroll cue (mouse on desktop, swipe on touch) | No navbar, no rail. Headline fades on first scroll |
| 2 · Se desarma | 0.08–0.35 | Explode `t` 0 → 1 (eased), camera pulls back to keep it framed | Counter «128 / 353 piezas separadas» that rises exactly as parts leave (each part's departure time comes from its path), subline «cada una sigue su trayectoria original» | Rail appears |
| 3 · Sistemas | 0.35–0.60 | Fully exploded; systems tint one by one | «10 sistemas»; a short label per system (name · piece count) with a thin leader line to its cluster, alive ~1 s each, leaving only the colour | All ten colours visible at the end |
| 4 · Ingeniería | 0.60–0.85 | Real colours return, slow orbit, bike dimmed while numbers are read | «143 MB → 7,6 MB» with a bar that shrinks, «3,85 M → 592 k triángulos», «15 llamadas de dibujo por fotograma» counted up. Triangles and draw calls are **live values** read from the renderer | Bike dims only during the numbers |
| 5 · Explorar | 0.85–1 | Exploded and tinted (the Act 2 look) | «Explorar por sistemas» (primary, ink pill) and «Entrar al taller» (glass pill) | Navbar slides in and stays; rail leaves |

On narrow screens (≤ 600 px) the beat text sits in the lower third over a soft backdrop-coloured scrim, the bike in the upper two thirds, and the rail shrinks to small dots on the right edge (builder's call, following the storyboard's mobile frame). Scrolling back plays everything in reverse. Cross-cutting rules: the part chip (name · system) shows on hover or tap **only while the scroll is still**; a discreet «Saltar intro» link jumps to beat 5; the rail's five dots are buttons that smooth-scroll to their beat.

## 5. Explore (Act 2, routes `/explorar` and `/explorar/:sistema`)

Same stage and camera rig, no reload. The bike stays exploded and tinted. A glass dock lists the ten systems (colour dot + Spanish name). Selecting one (dock, click on a part, or deep link):

- the camera flies (≈ 900 ms, eased, no roll) to frame that system's exploded cluster;
- other systems mix towards the backdrop colour and lose saturation (no real transparency: the merged slot meshes cannot be depth-sorted per part, and the look is the same);
- a glass card shows the name, the piece count from the catalog, one sentence on what it does, and «Entrar al taller» for systems with a mission (front wheel → `rueda.html`, transmission → `transmision.html`, front suspension → `suspension.html`).

Escape, the card's close button or browser Back return to the overview. Orbit controls are enabled in Act 2 only (Act 1 is cinematic: no camera control fighting the page scroll on touch).

## 6. Architecture

Layer rule unchanged (`pages → features → engine/domain`), enforced by `architecture.test.js`.

| Module | Layer | Responsibility |
| --- | --- | --- |
| `index.html` + `pages/experience.js` | page | The shell entry: poster and beat text in HTML, boots the stage, the router and the acts |
| `features/experience/act-intro.js`, `act-explore.js` | feature | Act controllers with `mount(context)` / `dispose()`; DOM overlays (beats, rail, labels, dock, card) |
| `features/experience/navbar.js`, `progress-rail.js` | feature | The hidden navbar and the rail |
| `engine/stage/` | engine | One persistent renderer, scene, studio, post pipeline, tier controller and camera rig; render on demand. Extracted from the look-dev page, which then reuses it |
| `engine/hero/` (existing) | engine | Gains a per-part **tint texture** (colour + amount, same `textureLoad` pattern as the offsets) for system colours, dimming and desaturation |
| `domain/story.js` | domain | Pure: beats table → for any `p`, the explode `t`, camera targets, active beat, per-beat local progress, label schedule, counter values |
| `domain/framing.js` | domain | Pure: assembled/exploded bounds per `t` from the catalog → camera distance and target that fit a given aspect and FOV |
| `domain/router.js` | domain | Pure: parse and format routes (`/`, `/explorar`, `/explorar/:sistema`), legacy redirects |
| `domain/navbar-visibility.js` | domain | Pure reducer: (state, scroll delta, `p`, focus) → visible |

**Scroll pipeline.** One passive `scroll` listener reads `scrollY` into a target `p`; a critically damped spring (≈ 120 ms) smooths it inside the render loop, so trackpad and touch momentum stay native and the 3D never jitters. Frames render only while `p`, a camera flight, an orbit or TRAA convergence is moving.

**Beat text is real DOM**, one section per beat with a heading, so screen readers, search engines and no-JS visitors get the whole story; the shell only animates its opacity and transform (compositor-only properties).

**Routing.** History API paths. Static hosting needs a fallback: a Cloudflare Pages `_redirects` file (`/explorar/* /index.html 200`) plus the same rewrite as a small Vite plugin for `dev` and `preview` (Playwright runs on preview). Vite's `base` moves from `./` to `/` because nested paths break relative asset URLs. This deserves an ADR (0008).

**Legacy URLs.** The front-wheel mission moves from `index.html` to `rueda.html`; `/?nivel=…` redirects to `rueda.html?nivel=…`; `moto.html` (the old viewer) redirects to `/explorar`. Internal links (`taller.html` and the missions' nav) are updated. The old viewer's code (`pages/bike.js`, `domain/bike-systems.js`) is removed once `moto.html` redirects; Act 2 replaces it (builder's call). Other mission pages keep working as they are until Phase 4.

## 7. Loading choreography

1. HTML with inline critical CSS paints the backdrop, a **poster image** and the headline immediately; the headline's word-by-word CSS animation is the first motion (≤ 2 s even before any JavaScript).
2. The poster is a render of the shell's own first frame, produced by a script (Playwright on the preview build) in landscape and portrait, registered in the manifest, served with `<picture>` and preloaded.
3. Three.js, the hero and the catalog load in parallel; the stage cross-fades over the poster on its first converged frame. If WebGPU and WebGL2 both fail, the poster stays and the text story still works.
4. The tier controller from the look-dev work picks the starting tier and downgrades once if needed.

## 8. Motion and accessibility

`prefers-reduced-motion`: no orbit and no camera flights (cuts), the explode snaps between beat states with a short cross-fade, counters show final values. `prefers-reduced-transparency`: solid surfaces. Text on glass ≥ 4.5:1. All controls are real buttons and links; the rail dots have labels; focus is visible; the navbar reveals on focus. Colour never carries meaning alone (the system dock pairs colour with names).

## 9. Testing and done

- Unit (Node): `story`, `framing`, `router`, `navbar-visibility`, the departure-time counter, the tint texture (as the offsets are tested today).
- E2E (Playwright, desktop and 390 px): `/` shows the headline with no console errors; scrolling to the end shows the navbar and both calls to action; `/explorar/motor` deep link opens the motor card after a reload; legacy redirects; reduced-motion emulation; existing mission smoke tests keep passing.
- Performance: `performance.mark` for first motion and hero-interactive, checked on desktop; frame time on the desktop reference; phone measurement with the owner at the end of the project (owner's call).
- Visual: the owner reviews the beats and Act 2 from side-by-side screenshots before merge.

## 10. Left to the builder

Exact easing curves and beat boundaries within ±3 %; the system colour palette (derived from the design tokens, shown to the owner as a screenshot before merge); the one-sentence copy per system (Spanish, reviewed with the owner); the poster script details; how the label schedule spaces ten systems inside beat 3.
