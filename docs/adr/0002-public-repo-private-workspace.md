# 0002 — Public repository separated from a private authoring workspace

- **Status:** Accepted
- **Date:** 2026-11-23

## Context

The project folder mixes things with very different visibility and size:

- the web application (public, small);
- authoring sources: Rhino parts, a 220 MB Cinema 4D scene, Blender working files, a 143 MB reference glTF (~480 MB in total);
- a third-party kit manual (not ours to redistribute);
- planning notes, verification logs and browser profiles.

Some authoring files embed absolute paths with personal and institutional information. `.gitignore` alone is a weak boundary: one `git add -A` or one Vite import of a sibling folder would publish them.

## Decision

The workspace is split physically:

```
motorcycle-project/          (private workspace — never a Git repository)
├── taller-moto/             ← the only Git repository (public-ready)
├── source-assets/           authoring sources, reference glTF, manuals
├── private/                 planning, evidence, personal notes
└── archive/                 superseded exports, old builds, backups
```

The repository contains only the application, its game-ready derivatives (`apps/web/assets/runtime/`, ~7 MB), tooling and documentation. Derivatives are listed in a manifest with size and SHA-256.

## Consequences

- A clone is self-contained: `npm ci && npm run build` needs nothing outside the repo (enforced by tests).
- The asset pipeline (Phase 2) reads from `../source-assets` via a configurable path and writes derivatives into the repo; its scripts are public, its inputs are not.
- No Git LFS for now: derivatives are small. Revisit if runtime assets exceed ~50 MB.
- Authoring file extensions are additionally blocked in `.gitignore` as a second safety net.
