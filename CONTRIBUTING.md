# Contributing

## Workflow

1. Branch from `main`: `feat/<topic>`, `fix/<topic>`, `chore/<topic>`, `docs/<topic>`.
2. Keep the change focused; follow [AGENTS.md](AGENTS.md) (boundaries, layers, style).
3. Run `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build`; check affected pages in a browser. `npm run format` fixes formatting.
4. Open a pull request using the template; CI must be green.
5. A small change is squash-merged with a Conventional Commit title; a whole phase keeps its commits under a merge commit.

## Conventions

| Topic | Rule |
| --- | --- |
| Language | Code, comments, commits, docs: English. UI text: Spanish |
| Modules | ES modules, named exports, kebab-case file names |
| Layers | `pages → features → engine/domain` (tested) |
| Decisions | ADR in `docs/adr/` for anything significant or hard to reverse |
| Assets | Only manifest-registered derivatives in `apps/web/assets/runtime/` |
| Save formats | Versioned; migrations tested against the previous format |

## Versioning

The app follows SemVer from `1.0.0` (public launch). Until then, `0.x` minor bumps mark completed roadmap phases.
