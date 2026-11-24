# Asset pipeline

How a 143 MB authoring export becomes a few megabytes the browser can animate. Status: **the current runtime assets were prepared manually in Blender 5.2**; Phase 2 turns the process into scripts under `tools/asset-pipeline/` ([ADR 0005](adr/0005-hero-asset-pipeline-batchedmesh.md)).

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

## Phase 2 target

- Headless, repeatable: `npm run assets:build` (wraps `blender --background --python …` and `gltf-transform`).
- The source workspace path comes from an environment variable (`TALLER_SOURCE_ASSETS`); the scripts are public, the sources are not.
- Output: `hero.glb`, `parts.json` (catalog), updated manifest and a budget report that CI checks.
- Validation: unique node ids, every catalog part resolves to ≥ 1 mesh, no orphan meshes without an explicit exclusion, glTF validator clean.
