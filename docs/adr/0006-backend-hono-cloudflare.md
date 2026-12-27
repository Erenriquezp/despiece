# 0006 — Optional backend: Hono on Cloudflare Workers + D1

- **Status:** Accepted (2026-12-27), as amended below
- **Date:** 2026-11-23

## Context

The experience runs fully in the browser. As a full-stack portfolio piece it should also show API design, data modelling, validation, security and operations — but only where a backend adds real value to players:

- **Global records** for Challenge mode ("you were faster than 72 % of players").
- **Share links** for photo mode (a short URL that reopens the showroom with the same camera and finish).
- **Anonymous gameplay analytics**: which step causes most failed attempts, shown as a live chart in the case study.

## Decision

- `apps/api`: **Hono** (TypeScript) on **Cloudflare Workers**, **D1** (SQLite) for storage, deployed with the static site on Cloudflare Pages.
- Request/response schemas defined once with **Zod** in a shared package and used by both web and API.
- No accounts. Abuse controls: per-IP rate limiting, server-side plausibility checks on submitted runs, payload size limits, strict CORS.
- **Offline-first**: the web app never blocks on the API; failures degrade silently to local-only records.
- Contract tests run in CI against a local Workers runtime (Miniflare).

## Consequences

- Free-tier hosting with global edge latency; one platform for static assets and API.
- Lock-in to Workers APIs is limited because Hono also runs on Node and Bun.
- Privacy: no personal data is collected; telemetry is aggregated per step and documented in the case study.
- Status moves to Accepted at the start of Phase 5.

## Amendment — as built (2026-12-27)

- **One Worker serves the web and `/api`**, instead of Pages plus an API. Cloudflare recommends Workers for new projects, and one origin needs no CORS: the API never grants it, and only takes JSON, so other sites cannot write to it from a visitor's browser.
- **Runs are replayed, not believed.** The browser sends the moves of a finished Reto run (`run-log.js`); the server plays them again with `@despiece/assembly-core`, the same rules as the game, and counts hints and attempts itself. It refuses time running backwards and placements faster than the interface allows. The clock is still the browser's: someone patient can send an invented but possible run.
- **Contracts** live in `packages/contracts` as `zod/mini` schemas in JavaScript with JSDoc, so the web's `node:test` suites can import them without a build. The API itself is TypeScript.
- **Privacy.** A run carries a random id made for that run. The address is compared for rate limiting and not stored. Step counters have no id, order or time, and are not sent for browsers that ask not to be tracked.
- **Shares** keep the camera and the shape of the screen, and expire 180 days after they were last opened; a daily job deletes them.
- **The web's files** carry a content policy without inline scripts beyond the two it names by hash (`apps/web/public/_headers`).
- Routes, limits and deployment are in [backend.md](../backend.md).
- **Free tier.** D1 answers with errors past its daily limits. The API then says 503 and the web keeps its local records.
