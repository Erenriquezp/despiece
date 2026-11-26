# @taller-moto/asset-pipeline

Scripts that turn private authoring sources into the runtime assets in `apps/web/assets/runtime/`. The scripts are public; their inputs live in the private workspace next to the repository ([ADR 0002](../../docs/adr/0002-public-repo-private-workspace.md)).

| Variable | Default | Meaning |
| --- | --- | --- |
| `TALLER_SOURCE_ASSETS` | `<repo>/../source-assets` | Private authoring sources |
| `BLENDER_BIN` | `C:/Program Files/Blender Foundation/Blender 5.2/blender.exe` | Blender 5.2 executable |

## Commands (from the repository root)

```bash
npm run assets:lookdev   # moto_completa.blend → weighted normals, panel bevel, vertex AO bake → Meshopt GLB + manifest
```

Blender runs headless with `--factory-startup` and never saves the source file. It bakes and exports mesh objects visible in the active view layer that are enabled for rendering. A Blender failure aborts the pipeline and reports a nonzero exit code. Every output is registered in `apps/web/assets/runtime/manifest.json` with its size and SHA-256. The test suite checks that the manifest matches the runtime assets.
