# Architecture Decision Records

Short documents that capture one significant decision, its context and its consequences. Format: [Michael Nygard's template](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions). ADRs are immutable once **Accepted**; to change a decision, write a new ADR that supersedes it.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-public-repo-private-workspace.md) | Public repository separated from a private authoring workspace | Accepted |
| [0003](0003-stack-threejs-vite-typescript.md) | Keep Three.js + Vite; migrate incrementally to TypeScript | Accepted |
| [0004](0004-layered-app-and-single-renderer-shell.md) | Layered app now; single-renderer SPA shell for the experience | Accepted |
| [0005](0005-hero-asset-pipeline-batchedmesh.md) | Reproducible hero asset pipeline rendered as slot-merged meshes | Proposed |
| [0006](0006-backend-hono-cloudflare.md) | Optional backend: Hono on Cloudflare Workers + D1 | Proposed |
| [0007](0007-webgpu-renderer-tsl-materials.md) | WebGPU renderer with WebGL2 fallback, TSL materials, procedural surfaces | Accepted |
| [0008](0008-path-routing-with-spa-fallback.md) | Path-based routes with an SPA fallback | Accepted |
| [0009](0009-product-name-and-view-names.md) | The product is called Despiece, and the names of its views | Accepted |

**Statuses:** Proposed → Accepted → (Deprecated | Superseded by NNNN).
