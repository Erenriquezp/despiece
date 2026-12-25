# Product vision

**Despiece** (*399 piezas. La 400 eres tú.*) is an interactive 3D experience in the browser: a construction-kit motorcycle with hundreds of pieces that takes itself apart in front of you, lets you explore it system by system, and challenges you to put key assemblies back together.

The names of the product and its views are in [ADR 0009](adr/0009-product-name-and-view-names.md).

It is a **portfolio flagship**. Every decision is judged by one question: *does this make a reviewer conclude that the author is a full-stack engineer who is equally strong on the creative side and on advanced engineering?*

## Audience and context

| Who | Situation | What they need |
| --- | --- | --- |
| Recruiter / hiring manager | Opens a link from a CV or LinkedIn, often on a phone, decides in 15–30 s | An immediate "wow", zero instructions, fast load |
| Senior engineer reviewing the candidate | Reads the repo and the case study, 5–15 min | Clean architecture, tests, CI, measurable performance, sound decisions |
| Curious visitor | Plays for a few minutes | A short, finishable journey with a satisfying ending |

A complete visit lasts **5–8 minutes**. Someone in a hurry sees the best part in the **first 20 seconds**.

## The experience, act by act

### Act 1 — Opening: "the bike takes itself apart" (0–20 s)

Full-screen dark studio. The assembled bike turns slowly under studio lighting. One line of copy: *"Una moto de N piezas. Desármala."* (N comes from the validated part catalog — never from mesh or node counts). Scrolling (or pressing **Desarmar**) scrubs the original explode animation (1,086 animated nodes) forwards and backwards: every piece flies out along its authored path. Hovering a piece shows its name and system.

### Act 2 — Explorar: "the bike by systems"

When the explosion settles, pieces regroup and are tinted by system: front wheel, steering, engine, transmission, frame, bodywork, suspension. Selecting a system flies the camera to it, dims the rest, and opens a card: name, piece count, what it does, **Armar esta parte**.

### Act 3 — Armar: four short missions (1–2 min each)

1. **Rueda delantera** — assemble the wheel (based on step 70 of the kit manual).
2. **Transmisión** — sprocket, crown, chain; then the test bench with the chain running.
3. **Suspensión** — springs and the compression bench.
4. **Armado final** (final assembly) — place the 6–7 major sub-assemblies on the frame. Closes the story without 500 steps.

Shared feel: magnetic snap with sound and haptics, optional hints, no walls of text. Guided and Challenge modes, records, undo.

### Act 4 — Vitrina (showroom)

The finished bike on a turntable. **Arrancar** spins the wheels and runs the chain. Photo mode (download / share link), a summary of time and hints used, and **Memoria técnica**.

### Act 5 — Memoria técnica (case study)

The page senior reviewers read: the pipeline Rhino → Cinema 4D → Blender → glTF → browser; before/after numbers (143 MB → ~10 MB, 3.85 M → ~0.5 M triangles); architecture; performance budgets and how they are enforced; what was hard and what was learned.

## Goals

- **Creative:** a cinematic first impression that survives a phone and a slow network.
- **Engineering:** visible depth — reproducible asset pipeline, pure tested domain core, typed code, CI quality gates, a real backend, measured performance.
- **Product:** a finishable journey with a beginning, middle and end.

## Non-goals

- Assembling all ~500 physical pieces one by one.
- User accounts, multiplayer, realistic physics simulation, e-commerce.
- A certified mechanical repair procedure. Benches are kinematic demonstrations.

## Anti-goals (failure even if it "works")

- A loading spinner for more than ~3 s before anything moves on screen.
- A reviewer on a phone sees a broken layout, a blank canvas or a crash.
- Instructions needed before the first interaction.
- A repo that looks like a tutorial: no tests, no CI, no decisions recorded.

## Success criteria

| Area | Target |
| --- | --- |
| First impression | Something moves on screen in ≤ 2 s on desktop broadband; hero interactive in ≤ 5 s on a mid-range phone over 4G |
| Hero asset | ≤ 10 MB transferred, ≤ 600 k triangles, ≤ 60 draw calls |
| Frame rate | 60 fps desktop reference, ≥ 30 fps mobile reference |
| Quality | Lighthouse ≥ 90 for performance, accessibility and best practices on the landing page |
| Completion | Every mission completable with mouse, touch and keyboard only |
| Engineering | CI green on `main`; domain core unit-tested; e2e smoke for every act |

## Language policy

- **Player-facing text:** Spanish (the product's identity). English UI is a later, optional i18n step.
- **Code, identifiers, commits, repository docs:** English (international reviewers).

## Rights

Code under MIT; 3D models and renders © Erenriquezp, all rights reserved (see [assets](assets.md#rights)).
