# Runtime assets

## What is in the repository

`apps/web/assets/runtime/` holds every file the app loads: the GLB models, the images and the hero part catalog (`hero-parts.json`). `manifest.json` lists each one with byte size, SHA-256 and provenance. `npm test` fails if a file is added, removed or changed without updating the manifest, and decodes every GLB with the production loader (GLTFLoader + MeshoptDecoder).

| File | Purpose | Notes |
| --- | --- | --- |
| `hero.glb` | The whole bike as 399 movable, pickable parts (look-dev `?model=hero`; the experience shell from Phase 3) | 17 slot meshes, 687 k tris, vertex AO, `_PART` index per vertex, Meshopt, 8.2 MB. Built by `npm run assets:hero` ([ADR 0005](adr/0005-hero-asset-pipeline-batchedmesh.md)) |
| `hero-parts.json` | Hero part catalog: ids, Spanish names, systems, bounds, explode paths | Contract in `tools/asset-pipeline/hero/hero-parts.schema.json`; no source names |
| `moto_completa.glb` | Whole-bike viewer and palette source for the hero build | 7 merged groups, ~300 k tris, Meshopt. Replaced by `hero.glb` in the viewer in Phase 3 |
| `rueda_delantera.glb` | Front-wheel mission | 7 named nodes |
| `transmision.glb` | Transmission mission | 6 named nodes |
| `eslabon.glb` | Instanced chain link for the drive bench | 1 node, 32 instances at runtime |
| `suspension.glb` | Suspension mission | 4 named nodes |
| `memoria-*.webp` | Pictures of the Memoria page | Rendered from the app by `npm run assets:memoria`, which also writes `apps/web/public/compartir.jpg`, the image shown when the web is shared (at a fixed address, so outside this folder and its manifest). Run it again when the look of the bike changes |
| `*.png` | Each bench mission's static card, shown without 3D | Rendered in Blender; text metadata stripped, because it holds the source file's path |

`apps/web/assets/fonts/` holds the interface's two typefaces, latin subset: Schibsted Grotesk (variable) for text and Barlow Semi Condensed 600 for figures. Both are third-party work under the SIL Open Font License 1.1; the licences ship with the build from `apps/web/public/licenses/`.

`docs/media/` holds the README's GIF and screenshots, captured from the app and under the same terms as the renders.

## What is not

Authoring files (Rhino, Cinema 4D, Blender), the reference glTF and the kit manual stay in the private workspace ([ADR 0002](adr/0002-public-repo-private-workspace.md)). They are inputs to the [asset pipeline](asset-pipeline.md), never runtime dependencies.

## Changing an asset

1. Produce the new derivative from its source; never edit the original.
2. Keep interactive node names stable — they are the contract with level definitions ([architecture](architecture.md#contracts-that-must-not-break)).
3. Strip the image's text metadata (renderers write local paths into it), then update `manifest.json` (bytes, SHA-256, provenance).
4. Run `npm test`, `npm run build`, and check every affected view in a browser.

## Rights

- **Code:** MIT, © 2026 Erenriquezp ([LICENSE](../LICENSE)); what it leaves out is in [NOTICE](../NOTICE.md).
- **3D models, renders and images** (`apps/web/assets/runtime/`, `apps/web/public/compartir.jpg`, `docs/media/`): © 2026 Erenriquezp, all rights reserved. They may be viewed in the running app but not reused or redistributed without permission. The MIT license does not cover them.
- The kit manual used as reference is third-party material and is not part of this repository.

Anything in a deployed build is publicly downloadable; the notice above sets the terms, not access control.
