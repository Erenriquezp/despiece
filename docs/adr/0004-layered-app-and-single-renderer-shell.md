# 0004 — Layered app now; single-renderer SPA shell for the experience

- **Status:** Accepted
- **Date:** 2026-11-23

## Context

The prototype has six HTML pages, each creating its own `WebGLRenderer` and loading its own GLB. All modules lived flat in one folder. The target experience (see [vision](../vision.md)) needs continuity: the camera flies from the exploded bike into a system and into a mission without a white flash or a reload, and assets already downloaded are reused.

## Decision

1. **Now (Phase 0):** organize `apps/web/src/` into `pages/`, `features/`, `engine/`, `domain/`, `styles/` with a one-way dependency rule, enforced by `tests/architecture.test.js`.
2. **Phase 3:** introduce an experience shell: one persistent renderer and scene graph, a small router mapping URLs to *acts* (`/`, `/explorar`, `/taller/:mision`, `/showroom`, `/como-se-hizo`), and act controllers that mount/unmount features. Existing pages are migrated one by one into acts; until migrated, they keep working as separate entries.
3. Each feature exposes `mount(context)` / `dispose()` so geometries, materials, listeners and observers are released when leaving an act.

## Consequences

- Asset reuse and camera transitions become possible; GPU memory must be managed explicitly (dispose discipline, tested).
- Deep links still work, and reloads restore the act from the URL plus saved progress.
- Old URLs (`transmision.html`, `taller.html`, …) redirect to their act after migration so shared links don't break.
