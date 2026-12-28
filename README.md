# Despiece

**399 piezas. La 400 eres tú.**

An interactive 3D motorcycle in the browser. It takes itself apart in front of you, lets you explore it system by system, and then asks you to put it back together. Built with Three.js on WebGPU (WebGL2 fallback) from an original CAD assembly.

[![CI](https://github.com/Erenriquezp/despiece/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Erenriquezp/despiece/actions/workflows/ci.yml) [![Code license: MIT](https://img.shields.io/badge/code-MIT-1d2126)](LICENSE)

**[Open Despiece](https://despiece.erenriquezp.workers.dev)** or read **[how it is made](https://despiece.erenriquezp.workers.dev/memoria)**. The site is in Spanish; the code and its docs are in English.

![The motorcycle comes apart into its 399 pieces and back together](docs/media/despiece.gif)

| Explorar | Armar |
| --- | --- |
| ![The exploded bike with its ten systems named around it](docs/media/explorar.webp) | ![Building the transmission on the grey bike](docs/media/armar.webp) |
| **Vitrina** | **Memoria** |
| ![The finished bike on its turntable](docs/media/vitrina.webp) | ![A page on how the project is made, with the exploded bike beside the text](docs/media/memoria.webp) |

## What you can do

- **Portada** (`/`): scroll through a five-beat story in which 399 parts follow their original explode paths.
- **Explorar** (`/explorar`): the exploded bike with its ten systems named around it; open and close it with a slider, isolate a system and find its main pieces.
- **Armar** (`/taller`): the bike in grey, where each part you finish recovers its colour. Four missions, played by dragging, with buttons or with the keyboard alone, in *Guiado* or *Reto*.
  - **Rueda delantera**: build the front wheel in six steps, then spin it.
  - **Transmisión**: fit sprocket, crown and chain, then run the drive bench at 15–120 rpm, in both directions.
  - **Suspensión**: fit each spring on its leg, then compress them.
  - **Armado final**: place seven blocks on the frame and finish the whole bike.
- **Vitrina** (`/showroom`): the finished bike on a turntable. *Arrancar* runs the wheels on their rollers, the gears and the chain at the model's ratio; photo mode frames the bike and saves a PNG; the panel sums up what you have built.
- **Memoria** (`/memoria`): how it is made, what went wrong, and which steps players fail most.
- **Progress stays in your browser**: runs resume after a reload, *Reto* keeps records, and a validated JSON backup moves everything to another browser.

## How it works

```mermaid
flowchart LR
  cad["CAD export<br/>143 MB, 3.85 M triangles"] --> pipeline["Asset pipeline<br/>Blender, glTF-Transform"]
  pipeline --> glb["hero.glb + part catalog<br/>8.6 MB, 687 k triangles"]
  glb --> web["Web app<br/>Three.js, Vite"]
  core["assembly-core<br/>rules, progress, backups"] --> web
  core --> api["API<br/>Hono on Cloudflare Workers"]
  contracts["contracts<br/>Zod schemas"] --> web
  contracts --> api
  web <-->|"records, short links, counters"| api
  api --> db[("D1")]
```

| Part | Built with |
| --- | --- |
| 3D | Three.js r181, WebGPU with a WebGL2 fallback, TSL shaders |
| Interface | HTML, CSS and JavaScript without a framework, built with Vite |
| Server | Hono, Cloudflare Workers, D1, Zod |
| Models | Blender, glTF-Transform, meshoptimizer |
| Quality | Strict type checking, ESLint, Prettier, Vitest, `node:test`, Playwright, axe |

## Engineering highlights

- **A reproducible asset pipeline**: a 143 MB, 3.85 M triangle export becomes 8.6 MB and 687 k triangles, with a budget gate and no manual steps ([pipeline](docs/asset-pipeline.md)).
- **399 movable, pickable parts in seventeen meshes**: offsets and tints live in textures read by TSL shaders, so moving every part costs no extra draw calls ([ADR 0005](docs/adr/0005-hero-asset-pipeline-batchedmesh.md)).
- **One renderer for the whole experience**: acts mount and unmount on a single stage, without reloading the page ([ADR 0004](docs/adr/0004-layered-app-and-single-renderer-shell.md)).
- **Layered architecture** (`pages → features → engine / domain`) with the dependency rule **enforced by tests**.
- **A pure, strictly typed game core**: rules, progress, records, migrations and backups are tested without a browser.
- **Quality tiers and render on demand**: the picture adapts to the device and the GPU rests when nothing moves.
- **Works without 3D**: the story is real HTML and stays readable if WebGL is missing or the model fails to load.
- **Decisions recorded** as [ADRs](docs/adr/README.md).

## Quick start

Requires Node.js 20.19+ or 22.12+ and a browser with WebGPU or WebGL2.

```bash
npm ci
npm run dev        # http://127.0.0.1:5173
npm test           # automated workspace tests
npm run build      # static site in apps/web/dist/
```

Browser tests, and what CI runs, are in [Testing](docs/testing.md).

On Windows PowerShell use `npm.cmd` if script execution is restricted.

## Repository layout

```
apps/web/                Vite + Three.js application
  src/pages/             the shell controller and the look-dev tool
  src/features/          the acts: story, explore, mission hub, missions and their rewards
  src/engine/            renderer, post-processing, stage, hero model, loading
  src/domain/            story, framing, routes and catalog rules, without Three.js or DOM
  assets/runtime/        GLB models + images + integrity manifest
  tests/                 unit suites and Playwright journeys
apps/api/                Hono API on Cloudflare Workers + D1: records, short links, anonymous counters
packages/assembly-core/  game rules, progress, records and backups
packages/contracts/      Zod schemas shared by the web and the API
tools/asset-pipeline/    scripts that turn the CAD export into runtime models
docs/                    vision, architecture, ADRs, roadmap, pipeline, testing
```

## Status and documentation

Phases 0 to 6 are finished and the site is public. What is still owed, such as measurements on real phones, is in the [roadmap](docs/roadmap.md).

- [Architecture](docs/architecture.md) and [decision records](docs/adr/README.md)
- [Asset pipeline](docs/asset-pipeline.md) and [backend](docs/backend.md)
- [Engineering log](docs/engineering-log.md): milestones, reviews and measurements
- [All the documentation](docs/README.md) and [how to contribute](CONTRIBUTING.md)

## License

Code: [MIT](LICENSE) © 2026 Erenriquezp. 3D models, renders and images: © 2026 Erenriquezp, all rights reserved ([notice](NOTICE.md)).
