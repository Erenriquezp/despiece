# Testing

## Automated (`npm test`)

Node's built-in runner, no extra dependencies. 13 tests in `apps/web/tests/`:

| Suite | What it guarantees |
| --- | --- |
| `stability.test.js` | Wheel sequence reaches its resting pose and reverses for removal; transmission accepts only the current part; springs install in either order; saves reject corrupt data; backups round-trip and keep the better result |
| `runtime-assets.test.js` | Every GLB decodes through the production loader (Meshopt included); files match the manifest; sources never reference files outside the app |
| `dev-server.test.js` | Restricted dev server serves all six entries and their full module graph; CSS loads in `<head>`; files outside the app root return 403 |
| `transmission-session.test.js` | Runs the real transmission controller in an isolated VM with DOM/renderer doubles: switching mode closes diagnosis and preserves both saves |
| `architecture.test.js` | Layer dependency rules ([architecture](architecture.md#layers-and-dependency-rule)) |

These do not cover WebGL rendering, real input, accessibility or performance. Phase 1 adds Vitest (unit) and Playwright (browser smoke, console-error gate).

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
