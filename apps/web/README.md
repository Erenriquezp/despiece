# @taller-moto/web

The Taller Moto browser experience: Vite multi-page app on Three.js. Run commands from the repository root (`npm run dev`, `npm test`, `npm run build`) or from here with the same script names.

| Entry | Controller | What it is |
| --- | --- | --- |
| `taller.html` | `src/pages/workshop.js` | Workshop hub: progress, records, backups |
| `index.html` | `src/pages/wheel.js` | Front wheel assembly / removal (`?nivel=desmontaje`) |
| `transmision.html` | `src/pages/transmission.js` | Transmission, drive bench, diagnosis |
| `suspension.html` | `src/pages/suspension.js` | Suspension and compression bench |
| `moto.html` | `src/pages/bike.js` | Whole-bike viewer |
| `evaluacion.html` | `src/pages/evaluation.js` | Six-question evaluation |

`vite.restricted.config.js` serves native modules without esbuild pre-bundling, for locked-down Windows environments (`npm run dev:restricted`).

See [docs/architecture.md](../../docs/architecture.md) for layers and contracts and [docs/assets.md](../../docs/assets.md) for the asset manifest.
