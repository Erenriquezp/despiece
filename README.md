# Taller Moto

**An interactive 3D motorcycle workshop in the browser.** A construction-kit bike that takes itself apart in front of you, lets you explore it system by system, and challenges you to rebuild its key assemblies, built with Three.js from an original CAD assembly.

> **Status:** working prototype under active development toward the full experience described in the [vision](docs/vision.md). Player-facing text is in Spanish.

<!-- TODO(phase 6): hero GIF + live demo link -->

## What you can do today

- **Watch the bike take itself apart** on the landing page: scroll through a five-beat story in which 353 parts follow their original explode paths, then **explore it by systems** (`/explorar`).
- **Assemble and disassemble the front wheel** with guided drag paths or keyboard/buttons, in *Guided* or *Challenge* mode.
- **Build the transmission** (sprocket, crown, chain) and run it on a **test bench**: 15–120 rpm, reversible, 32 instanced chain links following the real link path.
- **Diagnose faults**: find the missing part from its symptom, then verify on the bench.
- **Fit the suspension** and compress the springs on a **compression bench**.
- Take a six-question **evaluation** with 3D picking.
- **Progress persists** locally, with records and a validated, mergeable JSON **backup** (export/import across browsers).

## Engineering highlights

- **Layered architecture** (`pages → features → engine / domain`) with the dependency rule **enforced by tests**.
- **Pure domain logic**: level rules, progress, records and backup merging are unit-tested without a browser.
- **Asset integrity**: every runtime binary is listed with size and SHA-256 in a manifest; tests decode each GLB with the production Meshopt loader.
- **Render on demand**: no GPU work while the camera is idle.
- **Controller tests in an isolated VM** with DOM/renderer doubles to reproduce state bugs without a browser.
- **Decisions recorded** as [ADRs](docs/adr/README.md); CI on every push.

## Quick start

Requires Node.js 20.19+ or 22.12+ and a WebGL2 browser.

```bash
npm ci
npm run dev        # http://127.0.0.1:5173
npm test           # automated workspace tests
npm run build      # static site in apps/web/dist/
```

On Windows PowerShell use `npm.cmd` if script execution is restricted.

## Repository layout

```
apps/web/            Vite + Three.js application
  src/pages/         one controller per page
  src/features/      drive bench, diagnosis, quiz, evaluation viewer
  src/engine/        loading, camera, render-on-demand
  src/domain/        bike viewer data
  assets/runtime/    GLB models + images + integrity manifest
  tests/             automated suites
packages/assembly-core/  game rules, progress, records and backups
docs/                vision, architecture, ADRs, roadmap, pipeline, testing
```

## Roadmap

Foundation ✅ → TypeScript & test baseline → hero asset pipeline (whole bike as ~350 animated, pickable parts in eight draw calls) → single-renderer experience shell → missions & showroom → backend (Hono + Cloudflare Workers + D1) → case study & launch. Details in the [roadmap](docs/roadmap.md).

## License

Code: [MIT](LICENSE) © 2026 Erenriquezp. 3D models, renders and images: © 2026 Erenriquezp, all rights reserved ([details](docs/assets.md#rights)).
