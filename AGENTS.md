# Agent and contributor rules

Rules for anyone — human or AI agent — changing this repository. Product context: [docs/vision.md](docs/vision.md). Architecture: [docs/architecture.md](docs/architecture.md).

## Boundaries (non-negotiable)

- This repository is **public-ready**. Never copy anything from the surrounding private workspace (`../source-assets`, `../private`, `../archive`) into it, except game-ready derivatives produced by the asset pipeline and registered in `apps/web/assets/runtime/manifest.json`.
- Never commit authoring files (`.blend`, `.c4d`, `.3dm`, `.fbx`, `.obj`), the kit manual, personal data (names, emails, institutional paths), secrets or `.env` files.
- The app may import its own files and workspace packages under `packages/` by package name. Never import repository files from other directories or any files outside the repository by path. Tests enforce these boundaries.

## Commands (run from the repository root)

```bash
npm ci              # install exactly the locked dependencies
npm run dev         # dev server at http://127.0.0.1:5173
npm test            # all workspace tests
npm run lint        # ESLint
npm run format      # Prettier (format:check in CI)
npm run typecheck   # strict checkJs over the game core
npm run build       # production build into apps/web/dist/
```

Windows PowerShell: use `npm.cmd`. If esbuild is blocked in a restricted environment, use `npm run dev:restricted`.

## Architecture rules

- Respect the layer rule `pages → features → engine/domain/assembly-core`. The web domain and assembly core use no Three.js or DOM. The core receives storage through `StoragePort`, and engine modules depend only on each other and Three.js. Enforced by `apps/web/tests/architecture.test.js`.
- New page entries must be registered in `apps/web/vite.config.js`.
- GLB node names are a contract with level definitions. Renaming a node = update the level, the tests and the manifest in the same change.
- Saved-progress formats are a contract with players. Changing one requires a migration and a test that loads the previous format.
- Significant or hard-to-reverse decisions get an ADR in `docs/adr/`.

## Code style

- ES modules, two-space indentation, single quotes, semicolons, named exports, camelCase. Files: lowercase kebab-case. Prettier enforces the formatting (`prettier.config.js`); Markdown and HTML are formatted by hand.
- **Code, identifiers, comments, commits and docs in English. Player-facing text in Spanish.**
- Keep modules small and single-purpose. Prefer pure functions in `packages/assembly-core/` and `domain/`.
- Dispose Three.js geometries, materials, textures and listeners you create.

## Definition of done

1. `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build` pass.
2. Affected pages checked in a browser on desktop and at 390 px, with no console errors (see [docs/testing.md](docs/testing.md)).
3. Persistence changes: reload recovery and backup export/import verified.
4. Docs updated when behaviour, contracts or decisions change.

## Commits

Conventional Commits, imperative mood: `feat(transmission): add reverse gear on bench`, `fix(wheel): restore camera after practice`, `docs(adr): accept 0005`. One logical change per commit.
