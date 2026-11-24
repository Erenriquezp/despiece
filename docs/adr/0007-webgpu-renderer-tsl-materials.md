# 0007 — WebGPU renderer with WebGL2 fallback, TSL materials, procedural surfaces

- **Status:** Accepted
- **Date:** 2026-11-23
- **Design:** [Visual, 3D and render design](../design/visual-and-render-design.md)

## Context

The approved look is a *premium scale model* on a dimmed light studio backdrop. The current assets use 8 flat, physically incorrect materials and render through `WebGLRenderer` without post-processing. The source meshes have no UVs, and ~1,000 parts must move independently (explode, missions), which rules out baked lightmaps.

## Decision

- Render with Three.js `WebGPURenderer` (automatic WebGL2 backend fallback).
- Write materials and effects in **TSL**: `MeshPhysicalNodeMaterial` slots, triplanar procedural micro-surface (no textures), node post-processing (GTAO, TRAA/SMAA/FXAA, DOF, Neutral tone mapping).
- Bake ambient occlusion to vertex colours in Blender; no UVs.
- Procedural studio environment (lightformers → PMREM) instead of an HDR download.
- Three quality tiers chosen at startup and adjusted from measured frame time.
- Pin `three` to an exact version; upgrades require a visual regression pass on both backends.

## Consequences

- One shader language for materials and post-processing; zero texture downloads for the hero.
- WebGL2 fallback must be tested explicitly (Playwright visual suite runs on both backends).
- The prototype's `WebGLRenderer` pages keep working until they migrate into the experience shell (ADR 0004).
- A look-dev spike validates the material values before the full asset pipeline is built.
