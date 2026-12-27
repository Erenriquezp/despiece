# 0005 — Reproducible hero asset pipeline rendered as slot-merged meshes

- **Status:** Proposed
- **Date:** 2026-11-23, revised 2026-11-27, amended 2026-11-28
- **Revision note:** the first version rendered the hero with one `THREE.BatchedMesh` per material. A read-only inventory of the reference export and a check of three r181 showed that this would cost hundreds of draws per pass on WebGPU and smear moving parts under TRAA, so the runtime decision below replaces it. The filename keeps the original slug so existing links still work.

## Context

The opening act needs the whole bike with individually movable pieces and the original explode animation. The reference glTF has 1,901 nodes, 1,667 meshes, 3.85 M triangles and weighs 143 MB. The current runtime `moto_completa.glb` (3.7 MB) merged everything into 7 meshes, so no single piece can move or be picked.

The inventory (kept in the private workspace) found:

| Fact | Number |
| --- | --- |
| Parts, grouping meshes that share world motion inside each scene root | 353 (318 move, 35 static) |
| Explode animation | translation only; 680 varying tracks, staggered over 0–10.13 s, 2–7 keys, LINEAR and CUBICSPLINE |
| Materials | 1,120 records, all unnamed identical white PBR; 547 primitives without material |
| Exactly duplicated geometry | < 0.3 % of triangles |
| UVs | present on 1,658 primitives, unused by the procedural materials |

Three r181's WebGPU backend encodes one `drawIndexed` per `BatchedMesh` instance (no multi-draw), so 353 parts would mean ≥ 353 draws per pass, and its velocity node reads only the object matrix, so per-instance motion produces no motion vectors.

## Decision

**Pipeline** (scripts in `tools/asset-pipeline/`, inputs from the private workspace, `npm run assets:hero`):

1. Sample the explode clip and group source meshes into parts by shared world motion inside each scene root; store one piecewise-linear translation path per part.
2. Recover the material palette by registering `moto_completa.glb` (8 named materials) onto the reference and voting per mesh; uncertain meshes are listed for review and can be overridden.
3. Simplify per primitive against the triangle budget (meshoptimizer), weld per part, strip UVs.
4. Blender (`bpy`, headless): weighted normals and vertex AO baked per part in the assembled pose.
5. Merge into **one mesh per material slot**; every vertex carries its part index in `_PART` (`UNSIGNED_SHORT`, never quantized). Quantize positions, normals and AO, reorder, Meshopt-compress, validate. Emit `hero.glb`, `hero-parts.json` (stable ids, Spanish names, systems, bounds, paths) and a budget report; register both outputs in the manifest.

**Runtime:** each slot mesh uses its slot's physical material with a vertex function that adds the part's current offset, read from a per-part data texture, and writes the previous frame's offset into `positionPrevious`, so TRAA receives exact motion vectors. Shadows and GTAO use the displaced positions. Picking is CPU-side: part bounds shifted by the offset first, then that part's triangles. A part spanning several slots shares one part index across slot meshes.

**Budgets (CI-checked from the committed outputs):** `hero.glb` + `hero-parts.json` ≤ 10,000,000 bytes; ≤ 600,000 triangles; ≤ 8 meshes; ≤ 60 draw calls per frame counting every pass.

## Acceptance

The status moves to Accepted when the spike shows: budgets pass; desktop High-tier frame cost ≤ 1.25 × the current `moto_completa_ao.glb` on the integrated reference GPU; `setExplode` + per-frame update ≤ 0.5 ms; load to first frame ≤ 1.5 s on desktop; Medium p75 ≤ 33 ms on a mid-range phone while scrubbing; and the owner approves the look. The relative desktop gate applies to integrated GPUs and supplements the design's 60 fps target for discrete GPUs (roadmap record, 2026-11-25).

## Consequences

- Asset builds become reproducible and reviewable: a reviewer can read exactly how 143 MB became under 10 MB.
- Eight draws per pass regardless of part count; the explode costs one small texture upload per frame and no per-part matrices.
- Materials need a vertex function (engine code we own) instead of a stock three feature; the WebGL2 fallback must be tested explicitly.
- The part catalog becomes the single source of truth for names, systems and piece counts shown in the UI.
- Per-part rotation is not supported by the explode itself. See the amendment below.

## Amendment — per-part rotation and visibility (2026-11-28)

Phase 4's showroom spins the wheels, crown and pinion and runs the chain on the hero ([missions design](../design/2026-11-28-missions-showroom-design.md) §7). A throwaway spike tested the texture route and it is **adopted**:

- Each part gets a rotation quaternion in a second pair of RGBA32F textures (current and previous) and a pivot in a static texture. The vertex function computes `R(q)(p − pivot) + pivot + offset` for the current and the previous position and rotates the normal, so TRAA keeps exact motion vectors.
- The `w` of the offset texel is a hidden flag: 1 collapses the part onto its pivot in colour, depth and shadow passes, and the CPU picker skips it.
- The chain runs as 32 instances of the link mesh. three r181's instancing does not write `positionPrevious`, so the link material reads each instance's previous matrix from an interleaved instanced buffer (four `vec4` columns; a single `mat4` vertex attribute is not a valid WebGPU format).
- Phase 4b: the transmission mission's drive bench runs its 32 links the same way, through `engine/stage/moving-instances.js` (the previous matrices are snapshotted before each frame's pose and synced when the bench pauses).
- Measured on the desktop reference (High, 2560 × 1337, WebGPU, first chain of each page load): GPU median 34.64 → 35.16 ms per frame (+1.5 %, gate ≤ +10 %), one extra draw call per pass, +35 k triangles for the links. WebGPU and the WebGL2 fallback render with no errors; spokes and links stay sharp under TRAA while spinning.

**Shipped with the showroom (2026-12-25).** Three findings on a real GPU:

- Exact motion vectors are not enough under TRAA. A part that turns fast below fixed lights always brings the wrong history, and the neighbourhood clamp keeps its darkest value: tyres went black and the chain muddy. The velocity target now also carries how far a surface moved within its own object, and above 0.2–1 mm per frame the picture shows the current frame instead of the history.
- three r181 caches compiled programs by camera, not by the outputs of the pass, so switching to a chain with other outputs (High → Medium, Medium → Low) left the scene undrawn on WebGPU. Each chain now draws through its own copy of the stage camera (`post-pipeline.js`).
- The relief materials lit `normalGeometry`, so highlights turned with the part (and with each chain link). They now start from `normalLocal`, which the vertex function has already turned.

## Amendment — modelled detail parts (2026-12-25)

The owner asked for a hyperreal scale model. The reference export has no brakes, seats, lights or finished bodywork, and several of its thin panels are inside out. The pipeline gains a modelling step and the budgets grow:

- `blender/detail_parts.py` models the new geometry in code, so nothing private is needed to review it. `hero/detail-parts.json` says which reference parts it **replaces** (same id, name and path), which it **extends**, and which 46 parts are **new** (p-354…p-399); a new part follows the path of an existing one plus its own offset.
- `hero/overrides.json` accepts `meshSlots`, one finish per mesh, for parts such as a fork leg and its spring.
- The AO bake turns faces that look into their own shell (about 52,700 triangles) and bakes all parts as one joined mesh.
- Slots grow from 8 to 17: white, gold, aluminium, bronze, leather, glass and three lamps.
- **Budgets:** ≤ 700,000 triangles and ≤ 17 meshes. Unchanged: ≤ 10,000,000 bytes together and ≤ 60 draw calls per frame.
- Measured on the desktop reference (High, 1920 × 1080, WebGPU, two alternating runs): GPU median 22.9 → 25.0 ms per frame (+9 %, gate ≤ +25 %), 24 draw calls.
