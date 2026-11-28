# Testing

## Automated (`npm test`)

From the repository root, `npm test` runs both runners and fails if either runner fails. It requires no browser installation.

- Node's built-in runner discovers the existing `*.test.js` suites in the web and asset-pipeline workspaces. To run only the web suites, use `npm run test:node --workspace @taller-moto/web`.
- Vitest runs the assembly rules and persistence suites under `packages/assembly-core/tests/`. To run them directly, use `npm test --workspace @taller-moto/assembly-core`. Persistence cases inject fresh in-memory `StoragePort` adapters.
- Run `npm run lint` (ESLint) and `npm run format:check` (Prettier) from the root; CI runs both before the tests.
- Run `npm run typecheck` from the root to check assembly core, the browser storage adapter and the remaining web domain code in strict mode.

The core compatibility suite seeds literal v1 storage keys and values for all save families and compares the exported JSON against a v1 fixture. It also checks import into a fresh store, the original wheel field order after import, and the defaults for older v1 backups.

Selected web suites:

| Suite | What it guarantees |
| --- | --- |
| `runtime-assets.test.js` | Every GLB decodes through the production loader (Meshopt included); files match the manifest; sources never reference files outside the app |
| `dev-server.test.js` | Restricted dev server serves the entries and their module graphs, including assembly core. CSS loads in `<head>` and the repository root file probe returns 403 |
| `transmission-session.test.js` | Runs the real transmission controller in an isolated VM with DOM/renderer doubles: switching mode closes diagnosis and preserves both saves |
| `architecture.test.js` | Layer dependency rules ([architecture](architecture.md#layers-and-dependency-rule)) |

These suites exercise domain logic, asset loading and application contracts outside a browser.

## Browser smoke tests (`npm run test:e2e`)

From the repository root, install Chromium and run the smoke suite.

```bash
npx playwright install chromium
npm run test:e2e
```

Use an installed Microsoft Edge when browser downloads are unavailable.

```bash
PLAYWRIGHT_CHANNEL=msedge npm run test:e2e
```

In Windows PowerShell, use the `.cmd` launcher.

```powershell
$env:PLAYWRIGHT_CHANNEL = 'msedge'
npm.cmd run test:e2e
```

Playwright builds the app and starts Vite preview on `127.0.0.1:4173`. `experience.spec.js` walks the shell: the story to its end, reload at the bottom, Explore without a document reload, deep links (`/explorar/motor`, unknown systems), card history with Back/Forward, the no-3D path (`?nogl` and a failed model load) and reduced motion; `routing.spec.js` checks the legacy redirects. The smoke suite opens every entry in `apps/web/vite.config.js` at desktop and 390 px widths. It waits for the 3D controls and canvas to be ready on viewer pages, checks that the workshop images load, and fails on console errors or uncaught page errors. Linux CI installs Chromium with system dependencies in a separate job and uploads `playwright-report/` on failure.

## Manual matrix

Use a separate browser profile so personal saves are untouched. Run `npm run dev` and record browser, device, date, result and console errors. Check every page on desktop and at 390 px width; repeat on a real touch device before claiming mobile support.

| Page | Path and expected result |
| --- | --- |
| `taller.html` | Images load; links work; progress and "resume" reflect each mission |
| `index.html` | Complete 6 steps by button and by drag; undo; reload mid-way; catalog, isolate, spin test, identification practice |
| `index.html?nivel=desmontaje` | Complete 6 reverse steps; save independent from assembly |
| `transmision.html` | Wrong part rejected; 3 steps; reload recovery; Guided/Challenge saves kept separate; drive bench and diagnosis |
| `suspension.html` | Wrong leg rejected; springs in both orders; reload recovery; compression, cycle, release |
| `evaluacion.html` | Six questions; feedback; models; best score kept after reload |
| `moto.html` | Model visible; select three systems; focus, toggle hotspots, overview/side views |

Cross-cutting checks: keyboard only (Tab, visible focus, arrows / + / − / Home inside the viewer, Tab out of the viewer); no horizontal scroll at narrow widths; simulated GLB failure shows a message and recovers on reload; backup export → import (cancel, invalid file, better results kept); no WebGL context loss.
