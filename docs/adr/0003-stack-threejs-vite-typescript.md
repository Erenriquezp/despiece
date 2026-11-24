# 0003 — Keep Three.js + Vite; migrate incrementally to TypeScript

- **Status:** Accepted
- **Date:** 2026-11-23

## Context

The prototype is ~3,600 lines of plain JavaScript ES modules on Three.js r181 and Vite 7. It works and has 13 automated tests. Options considered:

| Option | For | Against |
| --- | --- | --- |
| Keep plain JS | Zero migration cost | Weak signal for "advanced engineering"; refactors of save formats and the assembly graph are risky without types |
| Rewrite in React + React Three Fiber | Popular, component model | Rewrite risk, extra runtime, the 3D scene does not benefit from React reconciliation; hides Three.js skill behind a wrapper |
| Other engine (Babylon.js, PlayCanvas) | Batteries included | Throws away working code and assets for no demonstrated gain |
| **Three.js + Vite, TypeScript migrated incrementally** | Keeps working code, shows low-level 3D skill, types guard the domain | Migration effort spread over Phase 1 |

## Decision

- Keep **Three.js** and **Vite**.
- Adopt **TypeScript in strict mode**, migrating incrementally: `allowJs` + `checkJs` first, then convert `domain/` (highest value), then `engine/`, `features/`, `pages/`.
- Add **ESLint + Prettier**, **Vitest** for unit tests and **Playwright** for end-to-end smoke tests in Phase 1.
- No UI framework for now. DOM UI stays as small, explicit modules. Revisit only if the experience shell (ADR 0004) shows real UI-state complexity.

## Consequences

- Every phase keeps the app runnable; there is no "big bang" rewrite.
- The domain becomes a typed package (`packages/assembly-core`) that both the web app and the API can share.
- The existing `node:test` suites are ported to Vitest when TypeScript lands, keeping their scenarios.
