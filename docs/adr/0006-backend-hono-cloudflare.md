# 0006 — Optional backend: Hono on Cloudflare Workers + D1

- **Status:** Proposed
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
