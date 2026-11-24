# 0005 — Reproducible hero asset pipeline rendered with BatchedMesh

- **Status:** Proposed
- **Date:** 2026-11-23

## Context

The opening act needs the whole bike with individually movable pieces and the original explode animation. The reference glTF has 1,901 nodes, 1,667 meshes, 3.85 M triangles, 1,120 duplicated materials and weighs 143 MB. The current runtime `moto_completa.glb` (3.7 MB) merged everything into 7 meshes, so no single piece can move or be picked.

Rendering ~1,000 separate meshes naively means ~1,000 draw calls — fine on a desktop GPU, too slow on mid-range phones.

## Decision

**Pipeline** (scripts in `tools/asset-pipeline/`, inputs from the private workspace):

1. Blender (`bpy`, headless): import the reference glTF; build a part catalog (stable id, display name, system, source node names); consolidate the 1,120 materials into a small palette; decimate per part against a triangle budget while preserving silhouettes; detect identical geometry for instancing; bake the explode animation as per-part start/end transforms plus a timing curve.
2. glTF-Transform (Node): prune, dedupe, quantize, Meshopt-compress, validate; emit `hero.glb` and a `parts.json` catalog.
3. A manifest entry (size, SHA-256, provenance, budget report) is regenerated and committed with the asset.

**Runtime:** load the hero into a `THREE.BatchedMesh` per material. Each part is one batch instance with its own matrix (animation, picking via instance id, per-instance color for system tinting).

**Budgets (CI-checked):** ≤ 10 MB transferred, ≤ 600 k triangles, ≤ 60 draw calls.

## Consequences

- Asset builds become reproducible and reviewable: a reviewer can read exactly how 143 MB became ~10 MB.
- Per-part animation is computed on the CPU each frame (~1,000 matrix updates) — cheap, but the explode timeline must avoid allocations.
- The part catalog becomes the single source of truth for names, systems and piece counts shown in the UI.
- Status moves to Accepted after a spike proves load time and frame rate on a mid-range phone.
