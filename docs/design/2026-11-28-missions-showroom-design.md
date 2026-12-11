# Missions and showroom — Acts 3 and 4 (Phase 4) design

- **Status:** Approved by the owner (2026-11-28)
- **Date:** 2026-11-28
- **Scope:** roadmap Phase 4: the three existing missions moved into the experience shell on a shared mission framework, the new *Ensamblaje final* mission, the showroom with *Arrancar* and photo mode, audio, haptics and the reduced-motion path. Builds on the [experience shell design](2026-11-27-experience-shell-design.md), [ADR 0004](../adr/0004-layered-app-and-single-renderer-shell.md), [ADR 0005](../adr/0005-hero-asset-pipeline-batchedmesh.md), [ADR 0008](../adr/0008-path-routing-with-spa-fallback.md), the [vision](../vision.md) and the [current missions](../missions.md).

## 1. Intent

Acts 1 and 2 show the bike and the engineering numbers. Acts 3 and 4 give the visitor something to *do* and an ending: put key assemblies back together with their own hands, then see the finished bike run. For the recruiter this is the "it is a real product, not a demo reel" moment; for the senior reviewer it is the proof that the architecture scales: one renderer, one mission framework driving four different missions, a pure tested core, saves that survive a format change.

A full visit stays inside 5–8 minutes: each mission 1–2 minutes, the showroom open-ended.

## 2. Decisions taken with the owner (2026-11-28)

| Topic | Decision |
| --- | --- |
| Where missions happen | **Option C, mixed.** The three existing missions run on their **bench models** (more detail than the hero; separate springs) inside the shell's single stage, entered through a hand-over that makes the bench assembly appear to lift out of the bike. *Ensamblaje final* and the showroom run **on the hero itself**. Claude's recommendation, accepted. Rejected: A (missions on the hero: the hero has no separate springs, no per-part rotation and different part boundaries, and doing it means re-cutting the hero) and B (bench with a plain cut: loses the continuity that makes the shell feel like one product). |
| Mission length | Trim the old pages' extras so each mission takes 1–2 minutes: the wheel's identification quiz, part catalog and explode slider, the transmission's diagnosis cases and the evaluation page go. The benches (wheel spin, drive bench, compression bench) stay as each mission's reward. Claude's proposal, part of the accepted recommendation. |
| Hand-over feel (from the live spike) | The hero's parts gather **in place** (no lift toward the camera) before the swap; the dip through the backdrop lasts **150 ms** (the owner chose the gathering point; the dip length stays at the design default). |
| Mission HUD (from mock-ups) | **Option B, bottom bar**: title and step at the top left, mode switch and Pista / Deshacer / Reiniciar at the top right, the part chips and «Colocar pieza» in a glass bar at the bottom centre, like the Explore dock; on phones a bottom sheet with the step, the chips, «Colocar pieza», Pista and Deshacer. |
| Workshop hub (from mock-ups) | **Option A, cards**: four mission cards (name, piece count, steps, record, done mark, Empezar / Repetir) and a wide showroom card below; what is not built yet shows «Próximamente»; backup export and import at the bottom. |

## 3. Goals, non-goals, anti-goals

**Goals.** Every mission completable with mouse, touch and keyboard only, at 390 px and on desktop; one shared mission framework with Guiado and Reto modes, attempts, hints, elapsed time, undo and records for all four; existing players' saves keep working; the showroom runs the wheels and the chain on the hero; photo download; audio and haptics that never block or startle; an accessibility audit passed; frame budget unchanged (Medium p75 ≤ 33 ms on the phone, measured by the owner at the end).

**Non-goals.** Global records and share links (Phase 5, backend); the "Cómo se hizo" page (Phase 6, the link stays out until it exists); the wheel's *Desmontar* (removal) run, the quiz, diagnosis and evaluation (trimmed, §2); realistic physics; new 3D source modelling.

**Anti-goals.** A mission that needs instructions before the first move; a drag that fights orbit on touch; a hand-over that shows a pop, a double bike or a blank frame; a sound that plays before the visitor touched anything; a lost save; a locked showroom that a recruiter in a hurry cannot reach.

## 4. The journey and routes

| Route | Act | What it shows |
| --- | --- | --- |
| `/taller` | Workshop hub | Four mission cards (name, piece count, done mark, best record) and the showroom card. Replaces `taller.html`. Keeps backup export/import. |
| `/taller/rueda`, `/taller/transmision`, `/taller/suspension` | Bench mission | The bench assembly in the shared stage (§5) |
| `/taller/ensamblaje` | Hero mission | The frame on the stage, seven sub-assemblies to place (§6) |
| `/showroom` | Showroom | The assembled hero, *Arrancar*, photo mode, run summary (§7) |

- Beat 5's «Entrar al taller» goes to `/taller`. Explore cards link to their mission: front wheel → rueda, transmission → transmisión, front suspension → suspensión, frame (chasis) → ensamblaje.
- Finishing a mission offers «Siguiente misión» and «Volver al taller»; finishing *Ensamblaje final* flows into the showroom.
- **Nothing is locked.** The showroom works with no missions done (the summary then says so and invites to play).
- **Without 3D** (WebGPU and WebGL2 both unavailable) the hub still lists the missions and the saves; a mission or showroom route shows a static card with the bench's studio render and a way back. Missions are not playable without 3D.
- **Legacy URLs** redirect into the shell: `rueda.html` (and `?nivel=`), `transmision.html`, `suspension.html`, `taller.html` → their routes; `evaluacion.html` → `/taller`. The router, both host rewrites (ADR 0008) and the redirect tests are extended. The old page controllers and their feature code that only served trimmed extras are deleted once the redirects land.

## 5. Bench missions in the shell

**Hand-over (the C in option C).** The bench and hero parts are not the same geometry (the builder review measured the bench tyre at 17.7 mm wide against 33.6 mm for the hero's `p-182`), so a pixel-exact swap is impossible and the hand-over hides the swap instead:

1. The camera flies to the mission's system on the hero (as Explore does); the rest of the bike dims toward the backdrop with the existing tinter.
2. **The hero's own parts** for that system lift out of the bike along a short path and gather where the bench will stand. This is the motion that reads as "it comes out of the bike", and it needs only per-part translation, which the hero already supports.
3. While they are still moving and the camera closes in, a quick dip through the backdrop colour (≈ 150 ms) swaps them for the bench model, registered in hero space at the same place (best-fit rotation, scale and translation from pairs of matching bounds, bench node ↔ hero part id, e.g. `neumatico` ↔ `p-182`, `pinon` ↔ `p-298`). The bench's loose parts then move out to their mission start positions.
4. Leaving reverses it. Reduced motion: a plain cross-fade cut.

The registration is a pure domain function with unit tests (pairs of boxes → transform, with a residual that fails when a crosswalk entry is wrong). Spike (b) in §11 settles the dip length and the gathering point by eye; the owner reviews it.

**Stage.** The hero stays loaded; the bench is an act-owned group added to the same studio (no studio or post-chain rebuild, which also avoids the documented texture leak on repeated rebuilds). The engine gains a way to add and remove act content and to invalidate shadows; whether the shadow frustum tightens to the mission bounds is the builder's call, judged on screenshots.

**Look.** Bench GLBs today carry one material per node and no baked AO. A new pipeline step (`npm run assets:benches`) transfers the hero palette onto each bench node **per face** (nearest hero triangle of the matched part, the registration-and-vote idea the hero pipeline already uses), because some hero counterparts span two slots (`p-303` crown: dark grey and steel; `p-185` rear tyre: rubber and black). A node then holds one primitive per slot under its unchanged name (node names are a contract). The step bakes vertex AO in Blender like the hero and re-registers the outputs in the manifest.

**One interaction model for every mission.** Select a part (tap/click it, or its button in the HUD), then either drag it along its guided path (snaps from 88 % of the path; early release returns it) or press «Colocar pieza» (keyboard and buttons). Wrong part or wrong target: a short explanation and, in Reto, one attempt counted. When a part has more than one possible target (suspension: either leg), the target is an explicit choice on every input path (tap or drag onto a leg, or the HUD's «Colocar en pata izquierda / derecha»), so a keyboard player makes the same decision as a mouse player. Placing with the button or the keyboard is **never** an assist and never costs record points; only hints do. Guiado shows the target ghost and highlights the next part; Reto hides them until a hint is asked. This keeps the wheel's drag, adds it to transmission and suspension (which only had select-and-place), and gives suspension a Reto mode.

| Mission | Moves and their order | Reward on completion |
| --- | --- | --- |
| Rueda delantera | the six steps of today (step 5 moves tyre, rim, axle and spacers together) | Spin test |
| Transmisión | piñón → corona → cadena | Drive bench (15–120 rpm, pause, reverse) |
| Suspensión | {left spring on left leg, right spring on right leg} | Compression bench (one or both, cycle) |

**HUD.** A glass panel in the shell's style: mission name, step «2 / 6», mode switch, the part buttons, «Colocar pieza», «Pista», «Deshacer», «Reiniciar»; on phones a bottom sheet. The look is reviewed by the owner from mock-ups before it is built.

## 6. Ensamblaje final (on the hero)

> **Amended 2026-12-11 (owner's approval):** grouping by whole systems left pieces floating in the air, so 65 parts move with the block they physically touch. The table has the new counts. The owner also chose the layout: blocks in an arc on the floor, the bodywork hanging above.

The frame (83 parts) sits assembled in the centre. Seven sub-assemblies wait around it, each moving as one rigid group with its internal assembled pose (one shared offset for all its parts, the hero's existing offset texture):

| Group | Main systems | Parts |
| --- | --- | --- |
| Dirección y suspensión delantera | steering + front suspension | 98 |
| Rueda delantera | front wheel | 8 |
| Motor | engine | 75 |
| Transmisión | transmission | 10 |
| Rueda y suspensión trasera | rear wheel + rear suspension | 20 |
| Escape | exhaust | 8 |
| Carrocería | bodywork | 51 |

- Same interaction model as §5. The order follows physical **prerequisites per group** (the front wheel needs the fork; bodywork last); groups whose prerequisites are met can go in any order, so one blocked branch never stops another. The builder authors the order, the loose layout and the insertion paths as data, and checks them at 390 px portrait and desktop.
- Guiado: the target region pulses (tint, no transparency: the merged slot meshes cannot depth-sort per part) and the insertion path is drawn as a dotted line. Reto: hidden until a hint.
- Completion: the camera pulls back and the bike rolls onto the showroom turntable.

## 7. Showroom (`/showroom`)

- **Turntable:** the assembled hero on a visible platform. The camera orbits slowly (cheap: lights and static shadows stay valid) unless the spike shows a rotating platform looks clearly better; orbit pauses on interaction and with reduced motion.
- **Arrancar:** wheels spin, the crown and pinion turn at the model's gear ratio and the chain runs. This needs two engine capabilities the hero lacks today (ADR 0005 names them):
  - **per-part rotation** about a pivot (tyres, rims, hubs, crown, pinion): preferred route is a rotation row next to the offset row in the part texture, with the previous rotation for TRAA and rotated normals; per-part **visibility**, to hide the static chain parts (`p-172`–`p-174`) while 32 instanced links (`eslabon.glb`, the drive bench's curve fitted in hero space) run.
  - Fallback if the spike fails on WebGL2 or the budget: extract just the spinning parts as separate meshes and hide their hero copies.
  - Either way ADR 0005 gets an amendment.
- **Chain under TRAA:** the 32 instanced links need their previous instance transforms for motion vectors (three's stock instancing writes only the current one); the spike checks this whichever route wins for the wheels.
- **Photo mode:** hides all UI, free orbit, three framed presets, «Descargar foto» (PNG of a freshly rendered stage frame, frame callbacks and pre-render updates included, copied in the same task as the render) and the Web Share API with the file on phones. Share links wait for Phase 5.
- **Summary:** missions done and, for each, the time and hints of its **last completed run** (simple, and never double-counted after a backup import); a legacy completion without a time shows «—».

## 8. Mission framework (assembly-core)

Pure, DOM- and Three.js-free, unit-tested:

- **Mission definition:** id, moves (a move places one part or a group of parts; id → bench node names or hero part ids, start, target, path), **prerequisites per move** (a small dependency graph: a strict order is a chain; suspension's two springs have none), optional target anchors per move (suspension's legs). A move may carry already-placed parts along (the wheel's step 5 moves tyre, rim, axle and spacers onto the fork).
- **Run state and reducer:** mode, completed moves, attempts, hints, active elapsed time (paused when the tab is hidden), undo stack of moves. Actions: select, place (accepted or rejected with a reason), hint, undo, reset, mode change. The existing level rules (`wheel-level`, `transmission-level`, suspension, `drive`) become definitions plus small rule functions.
- **Modes:** Guiado and Reto keep **separate resumable runs** (as transmission does today); switching mode resumes the other run. Only Reto runs set records.
- **Undo:** unlimited within a run; it undoes whole moves, never refunds attempts or hints and never clears a durable completion mark.
- **Records:** fewer hints, then fewer attempts, then shorter time; time is a new optional field. Legacy records keep their scoring version: the wheel's old `assists` (which also counted button placement, undo and the reference preview) compares as hints, and a legacy record without a time loses a tie.
- **Persistence:** one versioned run format per mission. The current keys and formats (`rueda-delantera:*`, `transmision:*`, `suspension:montaje:v1`, the completion and record keys) are read once and migrated, with tests that load every previous format: confirmed steps and both transmission runs survive; the wheel's fractional in-step `amount` resets to the start of that step. Backup export/import keeps accepting v1 backups (removal-run and evaluation entries are preserved but not shown). *Ensamblaje final* and the showroom summary get new keys and a backup entry.

## 9. Audio, haptics, motion

- **Audio:** synthesised with the Web Audio API (no third-party sound files): snap click, soft reject, bench hum, the showroom's start-up. **Off by default** with a «Sonido» toggle in the navbar, remembered; nothing plays before a user gesture. *(Claude's call: a recruiter may open the link in an office.)*
- **Haptics:** `navigator.vibrate` short pulse on snap and reject where supported; silently absent elsewhere (iOS).
- **Reduced motion:** cuts instead of flights, immediate snaps, benches and the turntable never start on their own (explicit play), counters show final values.

## 10. Architecture

Layer rule unchanged (`pages → features → engine/domain/assembly-core`).

| Module | Layer | Responsibility |
| --- | --- | --- |
| `packages/assembly-core/src/missions/` | core | Definitions, run reducer, records, migrations (§8) |
| `domain/registration.js` | domain | Bench ↔ hero registration from paired bounds |
| `domain/router.js` (extended) | domain | `/taller`, `/taller/:mision`, `/showroom`, legacy redirects |
| `features/experience/acts.js` (extended) | feature | **Transitions between acts.** Today the switcher disposes the outgoing act before mounting the next; the hand-over needs both alive for a moment. The outgoing act can hand over asynchronously, the incoming one can wait for its bench, any navigation mid-transition (Back, another link) cancels cleanly, the act identity includes the mission id, and focus moves to the incoming act (generalising the Phase 3 `data-focus-key` restore) |
| `features/missions/` | feature | `act-workshop.js` (hub), `act-mission.js` (one act for every mission, driven by a definition), HUD, input (drag vs orbit vs keyboard ownership), hand-over, benches (spin, drive, compression moved from today's features) |
| `features/showroom/` | feature | `act-showroom.js`, photo mode, summary |
| `features/audio/` | feature | Synth voices and the toggle |
| `engine/hero/` (extended) | engine | Pose sources beyond `setExplode(t)`: authored per-group offsets (final assembly, the hand-over's lift-out); per-part rotation and visibility rows (§7). Transforms and visibility must agree across colour, depth, shadows, culling bounds and CPU picking |
| `engine/stage/` (extended) | engine | Act-owned content in the existing studio; shadow invalidation |
| `tools/asset-pipeline/` (extended) | tools | `assets:benches` (§5) |

## 11. Order of work

Each step ends green and mergeable.

1. **Spikes (throwaway):** (a) per-part rotation + chain swap on the hero, WebGPU and WebGL2, TRAA, frame cost; (b) the wheel hand-over with a registered bench. Screenshots of (b) go to the owner with the HUD mock-ups.
2. **Framework + wheel vertical slice** in the shell: routes, hub, hand-over, HUD, input, persistence migration, legacy redirect.
3. **Transmission and suspension** on the framework; old pages redirected and deleted.
4. **Ensamblaje final.**
5. **Showroom:** turntable, Arrancar, photo, summary.
6. **Audio, haptics, reduced-motion pass, accessibility audit** (axe through Playwright plus a manual keyboard and screen-reader pass), docs (`missions.md`, architecture, ADR 0005 amendment).

## 12. Testing and done

- Unit: the mission reducer and every definition (including wrong orders and undo), records with time, every persistence migration and backup compatibility, registration, router.
- E2E (desktop and 390 px): each mission completed three times — pointer drag, touch, keyboard only; reload mid-mission restores the run; Back/Forward across hub, mission and showroom; legacy redirects; reduced motion; showroom photo download; no console errors.
- Accessibility: zero serious or critical axe findings on every route; focus never lost across act switches (the Phase 3 `data-focus-key` rule applies to the new acts).
- Performance: draw calls and frame cost on the desktop reference for the showroom running and a mission with the bench on stage; phone numbers with the owner at the end. If a scene misses the budget, what gives way, in order: the existing automatic tier downgrade; shadows re-rendered only when a move ends instead of on every frame of motion; GTAO off in that act on Medium. Interactivity and the hand-over never give way.
- Visual: the owner reviews the HUD mock-ups, the hand-over, the final-assembly layout and the showroom before merge.

## 13. Calls made after the builder review

Codex read the draft as the builder (read-only) and checked it against the code. Claude settled these without changing what the owner approved; the owner can overrule any of them:

1. The hand-over hides the swap under a short dip, after the hero's own parts lift out (§5); the exact feel is judged in spike (b).
2. Palette transfer onto the benches per face, not per node (§5).
3. Keyboard and button placement never cost record points; parts with several targets make the target an explicit choice on every input (§5).
4. Moves with prerequisites instead of step barriers (§6, §8).
5. Guiado and Reto keep separate resumable runs; only Reto sets records; legacy records keep their scoring version (§8).
6. The wheel's fractional in-step progress resets to the start of its step on migration (§8).
7. The showroom summary uses each mission's last completed run (§7).
8. Without 3D, missions show a static card and are not playable (§4).
9. The order in which quality gives way when over budget (§12).

## 14. Left to the builder

Exact paths, loose layouts and step order of *Ensamblaje final* within the physical-dependency rule; the full bench ↔ hero crosswalk; shadow frustum per mission; the synth sounds; HUD details within the reviewed mock-ups; the three photo presets; whether old feature modules are moved or rewritten.
