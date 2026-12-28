# Visual, 3D and render design

- **Status:** Approved (2026-11-23)
- **Date:** 2026-11-23
- **Scope:** the look of the interface, the look of the 3D model, and the render architecture that delivers both. Feeds roadmap phases 2–4.

## 1. Intent

Despiece (then *Taller Moto*) is a portfolio flagship that must read as the work of a full-stack engineer equally strong in creative and engineering work ([vision](../vision.md)). The first impression is visual: a reviewer decides in 15–30 s. The interface and the 3D model must therefore look *designed* — modern, elegant, calm — and the way they are produced must itself be a showcase of engineering (procedural materials, a reproducible asset pipeline, a modern GPU pipeline with graceful fallback).

## 2. Decisions taken with the owner

| Topic | Decision | Owner's reasoning |
| --- | --- | --- |
| 3D realism | **Premium scale model**: keep the construction-kit identity, render it like product photography of a high-end kit | Honest to the geometry; reinforces the assembly story |
| Rejected | Real-motorcycle reinterpretation (needs remodelling, kit holes look uncanny); pure "industrial design" flat look (less realistic) | — |
| Interface, entrance and exploration | **Gallery**: light seamless studio, generous space, minimal chrome | Elegant, least "video-game" |
| Interface, workshop missions | **Assembly-manual language** inside the gallery world: big step numbers, blue parts box with counts, numbered callouts, motion arrows | Original, tied to the kit manual |
| Brightness | Background must **not glare**: no pure white, dimmed cyclorama | Comfort for the viewer |
| Stage colour | **No dark stage**: dark backgrounds swallow the tyres and dark parts | Readability of the model |
| Surfaces | **Glassy** (frosted glass) UI surfaces | Modern, layered feel |
| Polish | Start from this direction; refine as the build progresses | — |

## 3. Interface system

### 3.1 Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--cyc-light` | `#E2E5E8` | Brightest point of the studio backdrop (L\* ≈ 90; never `#FFF`) |
| `--cyc-mid` | `#D3D7DC` | Backdrop mid-tone |
| `--cyc-edge` | `#BCC2C9` | Backdrop vignette edge |
| `--ink` | `#1D2126` | Text, primary buttons, callout lines |
| `--ink-soft` | `#4B525A` | Secondary text |
| `--signal` | `#C41E2A` | Fairing red. **Only** "what to do now": current part, current step, focus dot |
| `--motion` | `#2F7FC1` | Motion arrows (manual language) |
| `--parts-glass` | `rgba(190,220,240,.55)` → `rgba(160,200,230,.28)` | Parts box (manual's blue panel) |

Backdrop: `radial-gradient(110% 85% at 50% 36%, --cyc-light, --cyc-mid 45%, --cyc-edge)`. In 3D scenes the same values drive the clear colour and a gradient backdrop shader so HTML and WebGL match exactly.

**Type:** Schibsted Grotesk (UI and headlines, tight tracking on display sizes); Barlow Semi Condensed (step numbers, piece counts — the "manual" voice). Self-hosted WOFF2, subset to Latin + Spanish, `font-display: swap`. No other families.

**Glass recipe** (one recipe, reused everywhere):
`background: linear-gradient(135deg, rgba(255,255,255,.46), rgba(255,255,255,.22)); backdrop-filter: blur(18px) saturate(150%);` plus a 1 px inner highlight and a soft drop shadow. Soft coloured light "ambients" behind glass are radial gradients, **never** CSS `filter: blur()` (costly; froze capture tooling during mock-ups).

**Shape and motion:** pills for navigation and the act dock; 14–18 px radius for panels; 8 px for buttons. One orchestrated moment per act (entrance reveal, explode scrub, snap confirmation); responsive motion only otherwise. 180–240 ms ease-out for UI, spring for snaps.

### 3.2 Components

Top bar (glass pill), act dock (glass pill, primary item in ink), part chip (glass card: name + system + one-line function, with a leader line and signal dot to the part), step panel (glass: breadcrumb, `3 / 6` in Barlow, imperative title, one-sentence instruction, parts box, *Pista* / *Colocar pieza*), parts box (blue glass grid, current part outlined in signal red), callout (glass pill with numbered ink disc; current one in red), step bar (segmented glass pill), toast (glass, auto-dismiss, `role="status"`).

### 3.3 Act by act

| Act | Look |
| --- | --- |
| 1 Entrance | Gallery hero: bike centred on the cyclorama with soft floor shadow, headline bottom-left, dock bottom-right, part chip on hover |
| 2 Explore | Same stage; non-selected systems fade to 25 % and desaturate; system card in glass |
| 3 Missions | Manual language: step panel left, stage right, callouts and motion arrows over the 3D view, step bar bottom |
| 4 Showroom | Stage widens, UI collapses to the dock; subtle depth of field; photo mode hides all chrome |
| 5 Case study | Long-form page on the same backdrop; figures and live metrics in glass cards |

### 3.4 Accessibility floor

Text on glass keeps ≥ 4.5:1 against the worst-case backdrop (verified with the glass at its most transparent). `prefers-reduced-transparency` → solid `rgba(236,238,240,.96)` surfaces. `prefers-reduced-motion` → explode scrub becomes a cross-fade between states; no camera fly-throughs. Colour never carries meaning alone (current step = red **and** numbered **and** announced).

## 4. 3D look: premium scale model

### 4.1 Problems in the current assets

8 flat materials, no textures; plastics with metalness 0.17–0.58 (physically wrong); clear-coat on everything including rubber; perfectly sharp edges, so light cannot describe form. Geometry itself (holes, pins, tread) is good and is kept.

### 4.2 Material library

All materials are `MeshPhysicalNodeMaterial` (TSL). Parts are mapped from the reference glTF's 1,120 duplicated materials to these slots by colour clustering in the pipeline.

Values live in `engine/render/material-slots.js`; this table records the intent (owner's request, 2026-12-24: a hyperreal scale model with a wider palette).

| Family | Slots | Finish |
| --- | --- | --- |
| Painted panels | red `#B40811`, white `#E9ECEF`, blue `#1238B4` | Gloss: clearcoat 0.8, roughness 0.34, almost no grain |
| Kit plastic | light grey `#9AA0A7`, dark grey `#42474E`, black `#1E2125` | Satin with moulding grain; the darker the slot, the lighter its baked AO |
| Metal | steel, aluminium, gold, bronze, chain | Metalness 1, brushed relief, baked AO at 50 % because metal only shows its surroundings |
| Soft | rubber `#202124`, leather `#1B1B1E` | Fine grain and a little sheen; leather has creased cells |
| Clear and lamps | glass, white, amber and red lamps | Glass goes from 12 % opacity head on to 70 % at the edge; lamps are emissive and fade with Explore's tints |

Relief comes from three tileable maps built in code (`surface-textures.js`) and projected along three axes, because the hero has no UVs. Plastics are double-sided: many reference shells are open. The studio has an overhead bank, split windows on both sides, front and rear strips and a floor bounce; the dark gaps between them are what separates one black part from the next.

**Micro-surface without UVs.** The runtime meshes carry no UVs (the reference export has UVs on most primitives, but the hero pipeline strips them), and unwrapping ~350 parts for textures is out of scope. Surface detail is procedural in TSL: 3D noise sampled in each part's local space (no UVs, moves with the part) modulates roughness (moulded plastic sheen variation, ±0.04) and, for rubber, a fine grain normal perturbation. Zero texture downloads; resolution-independent.

**Ambient occlusion baked to vertex colours.** In Blender (Cycles, `bake_type='AO'`, target *Color Attributes*), per part in assembled pose, stored as a single-channel vertex attribute and multiplied into indirect light. No UVs required. Runtime GTAO adds dynamic contact darkening when parts move.

**Edges.** Weighted-normal modifier on all parts; a 1-segment bevel only on large flat parts (fairings, tank, side panels) within the triangle budget, so highlights catch the edges as on a real moulded piece.

### 4.3 Lighting and staging

- Environment: procedural studio built at runtime — emissive "lightformers" (large top softbox, two strip lights, a faint warm kicker) rendered once into a PMREM cube. No HDR download; the light layout is code and lives with the scene.
- One shadow-casting key light aligned with the top softbox, plus a cool shadowless rim light from behind-left (`#cfe0ff`, 1.6) so dark parts separate; soft floor contact shadow; the floor is the cyclorama colour so the bike sits *in* the gallery rather than on a void.
- Tone mapping: Neutral (Khronos PBR Neutral) to keep the brand red accurate; exposure tuned so the backdrop never exceeds `--cyc-light`.
- Offline: Cycles stills from the same Blender scenes for OG images, README and the case study — the "best possible" frame of the same look.

## 5. Render architecture

### 5.1 Approaches considered

| Approach | For | Against |
| --- | --- | --- |
| WebGL2 `WebGLRenderer` + third-party post-processing | Most mature, widest support | Older pipeline; weaker engineering signal; two material systems to maintain when WebGPU becomes default |
| **WebGPU `WebGPURenderer` with automatic WebGL2 fallback, TSL materials, node post-processing** | Modern GPU pipeline; one shader language (TSL) for materials and effects; GTAO, TRAA, DOF built into Three r181; strong portfolio signal | Newer API surface; must pin the Three version; WebGL2 fallback must be tested explicitly |
| Fully baked lighting (lightmaps) | Cheapest runtime, very realistic stills | Requires UVs; breaks when parts move — incompatible with the explode and missions |

**Choice:** WebGPU-first with automatic WebGL2 fallback (owner delegated the technical "how"). Pin `three` to an exact version; upgrade deliberately with a visual regression check.

### 5.2 Pipeline

```
scene (one mesh per material slot moved by a part offset texture, TSL physical materials, vertex AO)
  └─▶ pass(scene, camera) ── MRT: colour, normal, depth, velocity
        ├─▶ GTAO (half-res on Medium)
        ├─▶ composite AO × indirect
        ├─▶ DOF (photo mode, High only)
        ├─▶ TRAA (High) | SMAA (Medium) | FXAA (Low)
        └─▶ Neutral tone map → output
```

Render on demand stays: the loop runs only while the camera moves, an animation plays, or TRAA is converging (≤ 16 frames after the last change).

### 5.3 Quality tiers

| Tier | DPR cap | AO | AA | Shadows | DOF |
| --- | --- | --- | --- | --- | --- |
| High | 2 | GTAO half | TRAA | 2048 soft | photo mode |
| Balanced | 1 | GTAO half | TRAA | 2048 soft | off |
| Medium | 1.5 | GTAO half | SMAA | 1024 | off |
| Low | 1 | vertex AO only | FXAA | contact only | off |

Start tier from the backend (WebGPU vs WebGL2) and device hints; then sample frame time over the first 90 frames and step down once (High → Balanced → Medium → Low) if p75 > 22 ms (High) or > 36 ms (Balanced, Medium) — margins above the 20 ms and 33.3 ms vsync intervals of 50 Hz and 30 Hz displays. Store the chosen tier for the session; expose an override in settings. Balanced is never a starting tier: it is the High chain at CSS-pixel resolution, so the downgrade from High only changes the pixel ratio (no chain rebuild). Owner decision 2026-11-25 from side-by-side renders: GTAO half is indistinguishable from full on High (desktop reference 48 → 43 ms; Balanced ~29 ms).

### 5.4 Interaction with the experience shell

One renderer for the whole SPA ([ADR 0004](../adr/0004-layered-app-and-single-renderer-shell.md)); the post-processing chain is configured per act (DOF only in the showroom's photo mode; callout projection only in missions). Picking resolves a part index on the CPU (part bounds, then that part's triangles; [ADR 0005](../adr/0005-hero-asset-pipeline-batchedmesh.md)); hover never triggers a full post-processing re-render on Low.

## 6. Asset pipeline additions (to ADR 0005)

1. Material clustering → 8 source slots, plus the finishes of the modelled parts (§4.2), with a report of which source materials map where.
2. Weighted normals + selective bevel within budget.
3. Vertex AO bake per part in assembled pose.
4. Export with `COLOR_0` (AO) and no UVs; Meshopt; budget check now includes vertex-attribute size.
5. Mission assets (wheel, transmission, suspension) re-exported through the same pipeline so the whole product shares one look.

## 7. Validation: look-dev spike first

Before building the full pipeline, a throwaway spike renders the existing `moto_completa.glb` in a WebGPU page with the new material slots (assigned by current group), procedural micro-surface, studio lightformers, GTAO and Neutral tone mapping, on the dimmed cyclorama. Success: side-by-side with today's render, the owner judges it "premium scale model"; ≥ 60 fps on the desktop reference and ≥ 30 fps with the Medium tier on a mid-range phone. The spike's numbers become the material defaults.

### Results (2026-11-23)

![Before: current viewer](lookdev/before.png)
![After: premium scale model, High tier, WebGPU](lookdev/after.png)

- Implemented as a dev-only page (`npm run dev` → `/lookdev.html`, with `?backend=webgl` and `?tier=high|medium|low`); excluded from production builds.
- Renders on both backends (WebGPU, WebGL2 fallback) with no console errors; tier switching at runtime verified (High ↔ Medium ↔ Low).
- Vertex AO bake: 7 objects, 304,075 triangles (+1.5 % from the panel bevel), 4.26 MB with Meshopt, 75 s headless.
- GTAO reach is scale-aware: 6 % of the model size (≈ 2.5 cm), instead of the 0.25-unit default that darkened half the bike.
- Issues found and fixed during tuning: transparent shadow catchers wrote depth (dark ring through GTAO); disposing the previous post chain before the new one rendered left meshes undrawn on tier change; steel anisotropy requested tangents from missing UVs.
- **Owner review (2026-11-23):** look approved as a clear improvement and the branch merged. Follow-ups: black parts do not read well against each other (tyres, rims, swingarm merge into one dark mass), and small details need refinement.
- **Owner review (2026-11-27), dark parts on the 353-part hero (variant D of four):** still too dark, with little separation between small black pieces. Dark slots lifted (graphite `#565E67`, chain `#51575E`, rubber `#222428`), baked vertex AO kept at 25 % on them (`aoStrength`), rim light 1.6 → 2.88. Evidence in the private workspace.
- **Owner review (2026-11-25), dark parts:** chose variant C of three renders — ABS black lifted to graphite `#2E3339` with roughness 0.34, tyre sheen 0.2 → 0.35, and the cool rim light. Evidence kept in the private workspace.
- **Owner measurements, desktop reference (owner's browser, WebGPU):** High p50 33.8 ms / p75 50.1 ms; Medium 49.8 ms (single figure reported). **Targets not met** (High p75 ≤ 16.7 ms). Mid-range phone: not measured yet. The Medium figure being no better than High suggests the cost is not in the AO/AA tier differences — see the performance pass in the [engineering log](../engineering-log.md#record--render-performance-pass-2026-11-25).
- The automation browser used during development throttles requestAnimationFrame to ~1.3 fps, so all frame-time numbers must come from the owner's browser.

## 8. Non-goals

UV-textured wear and dirt; a dark stage; photoreal real-motorcycle reinterpretation; physically simulated springs or chain; custom fonts beyond the two families.

## 9. Risks

| Risk | Mitigation |
| --- | --- |
| WebGPU/TSL API changes between Three releases | Exact version pin; screenshot-based visual regression in CI (Playwright) before upgrades |
| WebGL2 fallback looks different | Run the Playwright visual suite under both backends |
| `backdrop-filter` cost on low-end devices | ≤ 4 glass surfaces on screen; Low tier and reduced-transparency use solid surfaces |
| Vertex AO bake time for ~1,000 parts | Bake is cached per part hash; only changed parts re-bake |
| Glass text contrast | Contrast test in CI against the worst-case backdrop sample |

## 10. Calls already made (builder may revisit with evidence)

- A part that uses several material slots appears in several slot meshes with one shared part index; picking and animation address the part, never a mesh (revised 2026-11-27 with ADR 0005).
- Fonts are SIL OFL (Schibsted Grotesk, Barlow Semi Condensed); license files ship next to the WOFF2 files.
- The spike lives on a `spike/lookdev` branch as a separate Vite entry and is not merged; only the tuned constants move to `main`.
- `three` is pinned to an exact version (currently `0.181.2`) when the spike starts.
- Glass contrast check: Playwright screenshots the worst-case region behind each glass component and asserts WCAG contrast of its text colour against the sampled pixels.

## 11. Left to the builder

Exact lightformer layout and intensities; noise frequencies; bevel width; GTAO radius; component spacing scale. All are tuned in the spike and recorded as constants with a comment pointing to this document.
