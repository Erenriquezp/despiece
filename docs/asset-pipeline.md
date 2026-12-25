# Asset pipeline

How a 143 MB authoring export becomes a few megabytes the browser can animate. Status: the mission assets were prepared manually in Blender 5.2; the whole bike is built by script since Phase 2 (`npm run assets:hero`, [ADR 0005](adr/0005-hero-asset-pipeline-batchedmesh.md)).

## Source chain

```
Rhino (.3dm parts)
   └─▶ Cinema 4D scene (assembly, materials, explode animation)
          └─▶ reference glTF  (1,901 nodes · 1,667 meshes · 3.85 M tris · 143 MB)
                 └─▶ Blender working scenes (per mission: extract, re-pivot, decimate, recolour)
                        └─▶ GLB + Meshopt  ──▶ apps/web/assets/runtime/ + manifest
```

## What was done for the current missions

| Asset | From → to (triangles) | Key steps |
| --- | --- | --- |
| Front wheel | 262 k → 80 k | Tyre and rim centred on the spacer axis, pivots adjusted, tyre and fork simplified, 7 independent nodes, ~809 KB |
| Transmission | 564 k → 113 k | Sprocket (objects 868–869), crown (861, 867), 32-mesh chain grouped as one selectable part; wheel, rim and swingarm kept as fixed references |
| Chain link | 1,091 | Object 879 extracted; instanced 32× along a closed curve fitted to the original link centres |
| Suspension | 78 k → 31 k | Springs (498, 522) and legs (499, 521) as 4 independent meshes |
| Whole bike | 3.85 M → 300 k | 7 merged groups, 8 materials, clear-coat red panels, metallic frame, matte tyre |

## Hero build (Phase 2)

`npm run assets:hero` turns the 143 MB reference export into `hero.glb` and `hero-parts.json` in about three minutes, two of them in the Blender AO bake. Details and options: [tools/asset-pipeline/README.md](../tools/asset-pipeline/README.md).

| Stage | What happens | Result on the reference |
| --- | --- | --- |
| Group | Sample the explode clip; meshes that share world motion inside a scene root form one part | 353 parts (318 move); paths within 0.1 mm, stored to the micrometre |
| Palette | The reference has no material names: register `moto_completa.glb` onto it (trimmed ICP, uniform scale) and vote per mesh on the nearest palette triangles | 0.18 mm RMS, 89 % inliers; 37 % of triangles voted with < 0.8 confidence, correctable per part in `hero/overrides.json` |
| Model | Blender, headless: `detail_parts.py` builds wheels, brakes, bodywork, lights, seats, controls and exhaust; `hero/detail-parts.json` maps them to replaced, extended and new parts | 46 new parts, 24 replaced; 399 in total, 126 k triangles |
| Simplify | Per-primitive meshoptimizer simplification, up to three allocation passes against a 560 k target | 3.85 M → 561 k triangles |
| Bake | Blender, headless: faces turned outward, weighted normals and Cycles vertex AO for all parts in the assembled pose | 132 s; 52 degenerate triangles dropped and accounted for |
| Merge and pack | One mesh per material slot with a `_PART` index per vertex; positions, normals and AO quantized, `_PART` kept as unsigned shorts; Meshopt | `hero.glb` 8.2 MB, `hero-parts.json` 377 kB |
| Validate | Schema and cross-record checks, `gltf-validator`, privacy scan, budgets, source SHA-256; outputs and manifest are published only if every check passes | Budgets: ≤ 10 MB together, ≤ 700 k triangles, ≤ 17 meshes |

Shipped files carry stable part ids, Spanish names and system ids only: no source node names, material indices or paths. The source UVs (present on 1,658 primitives) are stripped because every material is procedural.

## Phase 2 target (original brief)

- Headless, repeatable: `npm run assets:build` (wraps `blender --background --python …` and `gltf-transform`).
- The source workspace path comes from an environment variable (`TALLER_SOURCE_ASSETS`); the scripts are public, the sources are not.
- Output: `hero.glb`, `parts.json` (catalog), updated manifest and a budget report that CI checks.
- Validation: unique node ids, every catalog part resolves to ≥ 1 mesh, no orphan meshes without an explicit exclusion, glTF validator clean.
