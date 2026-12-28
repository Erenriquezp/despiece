# Testing

## Automated (`npm test`)

From the repository root, `npm test` runs both runners and fails if either runner fails. It requires no browser installation.

- Node's built-in runner discovers the existing `*.test.js` suites in the web and asset-pipeline workspaces. To run only the web suites, use `npm run test:node --workspace @despiece/web`.
- Vitest runs the assembly rules and persistence suites under `packages/assembly-core/tests/`. To run them directly, use `npm test --workspace @despiece/assembly-core`. Persistence cases inject fresh in-memory `StoragePort` adapters.
- The API's suite (`npm test --workspace @despiece/api`) runs inside workerd with a real local D1, so the SQL, the limits and the headers are the real ones.
- Run `npm run lint` (ESLint) and `npm run format:check` (Prettier) from the root; CI runs both before the tests.
- Run `npm run typecheck` from the root to check assembly core, the browser storage adapter and the remaining web domain code in strict mode.

The core compatibility suite seeds literal v1 storage keys and values for all save families and compares the exported JSON against a v1 fixture. It also checks import into a fresh store, the original wheel field order after import, and the defaults for older v1 backups.

Selected web suites:

| Suite | What it guarantees |
| --- | --- |
| `runtime-assets.test.js` | Every GLB decodes through the production loader (Meshopt included); files match the manifest; sources never reference files outside the app |
| `dev-server.test.js` | Restricted dev server serves the entries and their module graphs, including assembly core. CSS loads in `<head>` and the repository root file probe returns 403 |
| `naming.test.js` | Visitors only see the current names, and the backup format keeps the old one ([ADR 0009](adr/0009-product-name-and-view-names.md)) |
| `architecture.test.js` | Layer dependency rules ([architecture](architecture.md#layers-and-dependency-rule)) |

These suites exercise domain logic, asset loading and application contracts outside a browser.

## Browser tests

| Command | What runs | When |
| --- | --- | --- |
| `npm run test:e2e:smoke` | One journey per act, tagged `@smoke` | CI, and while working |
| `npm run test:e2e` | Every journey, over an hour on a software renderer | Before merging a phase |

From the repository root, install Chromium and run them.

```bash
npx playwright install chromium
npm run test:e2e:smoke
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

Playwright builds the app and starts the Worker that is deployed, with a local database, on `127.0.0.1:4173`. `online.spec.js` covers what depends on the API: runs counted by the server, runs that wait while it is down, anonymous counters, the comparison and shared links. `experience.spec.js` walks the shell: the story to its end, reload at the bottom, Explore without a document reload, deep links (`/explorar/motor`, unknown systems), card history with Back/Forward, the no-3D path (`?nogl` and a failed model load) and reduced motion; `routing.spec.js` checks the legacy redirects. `showroom.spec.js` covers starting and stopping the bike, leaving while it runs, photo download, the summary and the orbit hand-over. `memoria.spec.js` covers the Memoria: its picture per section, its table with data, without data and without the API, that it loads no 3D, and the image shown when a link is shared. `sound.spec.js` checks that nothing sounds before the switch, that the choice is remembered and that a running sound stops with its machine. `accessibility.spec.js` runs axe (WCAG 2.2 A and AA plus best practices) on every view. `production.spec.js` opens every entry in `apps/web/vite.config.js` at desktop and 390 px widths. It fails on console errors or uncaught page errors. Linux CI installs Chromium with system dependencies in a separate job per screen size and uploads `playwright-report/` on failure.

## Manual matrix

Use a separate browser profile so personal saves are untouched. Run `npm run dev` and record browser, device, date, result and console errors. Check every page on desktop and at 390 px width; repeat on a real touch device before claiming mobile support.

| Route | Expected result |
| --- | --- |
| `/` | The story plays forwards and backwards; the bike stays visible to the end; «La 400 eres tú.» and both links |
| `/explorar` | Pick three systems; the camera flies to each; the card opens, closes and goes Back |
| `/taller` | One card per mission with its state; backup export → import |
| `/taller/rueda` | Six steps by button, by drag and by keyboard; undo; reload mid-way; spin test |
| `/taller/transmision` | Three steps; wrong part rejected; drive bench starts, reverses and stops |
| `/taller/suspension` | Springs in both orders; wrong leg rejected; compression bench |
| `/taller/ensamblaje` | Seven blocks; a block tried too early says what is missing; rotate the phone half way |
| `/showroom` | Modo foto → «Copiar enlace»; open it in another browser and on a phone; «Ver la moto» |
| `/?nogl` | The story and every link work without 3D |

Software-rendered browsers run a lower quality tier: check the opening on a real GPU with WebGPU as well.

Cross-cutting checks: keyboard only (Tab, visible focus); sound on: placing, refusing, finishing, both benches and «Arrancar», then hide the tab; no horizontal scroll at narrow widths; simulated GLB failure shows a message and recovers on reload; backup export → import (cancel, invalid file, better results kept); no WebGL context loss.
