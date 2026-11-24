# Runtime assets

## What is in the repository

`apps/web/assets/runtime/` holds every binary the app loads: five GLB models and four images. `manifest.json` lists each one with byte size, SHA-256 and provenance. `npm test` fails if a file is added, removed or changed without updating the manifest, and decodes every GLB with the production loader (GLTFLoader + MeshoptDecoder).

| File | Purpose | Notes |
| --- | --- | --- |
| `moto_completa.glb` | Whole-bike viewer | 7 merged groups, ~300 k tris, Meshopt. Replaced by `hero.glb` in Phase 2 |
| `rueda_delantera.glb` | Front-wheel mission | 7 named nodes |
| `transmision.glb` | Transmission mission | 6 named nodes |
| `eslabon.glb` | Instanced chain link for the drive bench | 1 node, 32 instances at runtime |
| `suspension.glb` | Suspension mission | 4 named nodes |
| `*.png`, `moto_estudio.webp` | Workshop cards and fallback image | Rendered in Blender |

## What is not

Authoring files (Rhino, Cinema 4D, Blender), the reference glTF and the kit manual stay in the private workspace ([ADR 0002](adr/0002-public-repo-private-workspace.md)). They are inputs to the [asset pipeline](asset-pipeline.md), never runtime dependencies.

## Changing an asset

1. Produce the new derivative from its source; never edit the original.
2. Keep interactive node names stable — they are the contract with level definitions ([architecture](architecture.md#contracts-that-must-not-break)).
3. Update `manifest.json` (bytes, SHA-256, provenance).
4. Run `npm test`, `npm run build`, and check every affected view in a browser.

## Rights

Code is intended to be released under the MIT license. The reuse terms of the 3D derivatives must be settled before the public launch. The code license does **not** automatically cover the models or images. Anything in a deployed build is publicly downloadable.
