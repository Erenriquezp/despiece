# @despiece/asset-pipeline

Scripts that turn private authoring sources into the runtime assets in `apps/web/assets/runtime/`. The scripts are public; their inputs live in the private workspace next to the repository ([ADR 0002](../../docs/adr/0002-public-repo-private-workspace.md)).

| Variable | Default | Meaning |
| --- | --- | --- |
| `TALLER_SOURCE_ASSETS` | `<repo>/../source-assets` | Private authoring sources |
| `BLENDER_BIN` | `C:/Program Files/Blender Foundation/Blender 5.2/blender.exe` | Blender 5.2 executable |

## Commands (from the repository root)

```bash
npm run assets:lookdev   # moto_completa.blend → weighted normals, panel bevel, vertex AO bake → Meshopt GLB + manifest
npm run assets:hero      # reference glTF → slot-merged hero GLB, part catalog, budget report and manifest
npm run assets:poster    # experience shell → landscape and portrait loading posters and manifest
npm run assets:memoria   # experience shell → pictures of the Memoria, share image and manifest
```

Blender runs headless with `--factory-startup` and never saves the source file. It bakes and exports mesh objects visible in the active view layer that are enabled for rendering. A Blender failure aborts the pipeline and reports a nonzero exit code. Every output is registered in `apps/web/assets/runtime/manifest.json` with its size and SHA-256. The test suite checks that the manifest matches the runtime assets.

## Hero build

Set `TALLER_SOURCE_ASSETS` to the private source directory when it is outside the default location. The hero build reads `reference-gltf/moto_ensamblaje_v04_render.gltf` and uses `apps/web/assets/runtime/moto_completa.glb` as its palette. It samples the explode clip, groups meshes by world motion, registers the palette, and transfers material slots. Registration must reach at most 1 mm RMS and at least 70% inliers. Voting confidence and triangle counts by slot are recorded in `reports/hero.json`. Keep any review list with private mesh names in the private workspace.

The build targets 560,000 triangles across up to three allocation passes, which the modelled detail parts add to, with a limit of 700,000 triangles for the whole. It stages an intermediate GLB with one node per part and slot, then packs one mesh per slot with quantized positions and normals and unnormalized unsigned-short part indices. It validates the packed geometry, catalog and size before publishing `hero.glb`, `hero-parts.json`, the budget report and the manifest. The GLB limit is 9,000,000 bytes and the combined runtime limit is 10,000,000 bytes.

The first build records the source SHA-256 in `reports/hero.json`. To accept an intentional re-export, run `npm run hero --workspace @despiece/asset-pipeline -- --accept-new-source`. Part overrides in `hero/overrides.json` are keyed by the generated part id and can supply a curated `id`, `name`, `system` and `slot` (a material slot that replaces the palette transfer for every mesh of that part, for the low-confidence meshes listed in the private review) or `meshSlots` (one slot per mesh of the part). Add any curated systems to the same file.

Run `npm test --workspace @despiece/asset-pipeline` to check the pipeline and verify the shipped outputs with no private source access.

## Loading posters

Run `npm run assets:poster` after changing the shell's opening camera, hero or lighting. It builds the web app and opens `/?poster` on a local Vite preview. This mode hides the overlays and locks the intro orbit at its starting angle. The script captures the converged frame at 1600 × 900 and 900 × 1600 and registers both WebP files in the runtime manifest. Each file is capped at 120 kB.

Use `npx playwright install chromium` to install the capture browser, or set `PLAYWRIGHT_CHANNEL` to an installed browser channel such as `msedge`.

## Pictures of the Memoria

`npm run assets:memoria` captures the story and photo mode through the production build: seven WebP files of at most 90 kB, and `apps/web/public/compartir.jpg` (1200 × 630), the image shown when the web is shared. Run it on a machine with a GPU: a software renderer gets the Medium tier's look.

## Modelled detail parts

`blender/detail_parts.py` models the wheels, brakes, bodywork, lights, seats, controls and exhaust in code, with the helpers in `blender/kit_geometry.py`. It exports nodes named `<part id>|<slot>`, and `hero/detail-parts.json` says what each one does: `replaced` parts keep their id, name and path but take the new geometry, `extended` parts keep their own meshes too, and `parts` adds new ones that follow an existing part's path plus an `extra` offset. Geometry without data, or data without geometry, fails the build.

After changing the model run `assets:hero`, then `assets:benches` (the missions reuse the hero's wheels) `assets:poster` and `assets:memoria`.
