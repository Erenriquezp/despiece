# @despiece/web

The Despiece browser experience: a single-page shell on Three.js, built with Vite. Run commands from the repository root (`npm run dev`, `npm test`, `npm run build`) or from here with the same script names.

| Entry | Controller | What it is |
| --- | --- | --- |
| `index.html` | `src/pages/experience.js` | The whole experience: Portada (`/`), Explorar (`/explorar/:sistema`), Armar (`/taller`) and its missions (`/taller/:mision`) |
| `lookdev.html` | `src/pages/lookdev.js` | Look-dev tool for materials, lighting and quality tiers. Dev server only; it is not built |

The old pages redirect into the shell (`public/_redirects`). `vite.restricted.config.js` serves native modules without esbuild pre-bundling, for locked-down Windows environments (`npm run dev:restricted`).

See [docs/architecture.md](../../docs/architecture.md) for layers and contracts and [docs/assets.md](../../docs/assets.md) for the asset manifest.
