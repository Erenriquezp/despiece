# 0008 — Path-based routes with an SPA fallback

- **Status:** Accepted
- **Date:** 2026-11-27

## Context

The experience shell ([ADR 0004](0004-layered-app-and-single-renderer-shell.md), [design](../design/2026-11-27-experience-shell-design.md)) moves between acts without reloading: `/` (the opening story), `/explorar` and `/explorar/:sistema`. A recruiter may share or reload any of those URLs, so they must resolve on a static host. The front-wheel mission used to live at `/` (`index.html`, with `?nivel=` for its levels) and the old whole-bike viewer at `/moto.html`.

## Decision

- **History API paths**, not hash URLs: `/explorar/motor` reads as a real place, works with the browser's Back button, and is what the case study and share links will show.
- The static host serves the shell for those paths: `apps/web/public/_redirects` on Cloudflare Pages (`/explorar /index.html 200`, `/explorar/* /index.html 200`), and the same rewrite in `vite dev` and `vite preview` through a small plugin (`vite-spa-fallback.js`), so the Playwright suite exercises the production behaviour.
- Vite's `base` becomes `/`: relative asset URLs break under nested paths.
- Routes are parsed by a pure module (`domain/router.js`) so they are unit-tested without a browser.
- **Legacy URLs keep working:** the front-wheel mission moves to `rueda.html` and `/?nivel=…` redirects there; `moto.html` becomes a static redirect to `/explorar` (Act 2 replaces the old viewer, whose code is removed). The other mission pages keep their URLs until they move into the shell (Phase 4).
- Counts shown in static HTML (`{{piezas}}`, `{{sistemas}}`) are filled from the hero catalog at build and dev time (`vite-catalog-facts.js`), so the headline is right before any JavaScript runs.

## Consequences

- Hosting under a sub-path (for example a GitHub Pages project site) would need `base` and the redirect rules changed; the planned host is a custom domain on Cloudflare Pages.
- Any new shell route must be added to the router, `_redirects` and the Vite plugin together; the router and plugin tests make a missing piece visible.

## Amendment — one Worker instead of Pages (2026-12-27)

The web is served by the same Worker as the API ([ADR 0006](0006-backend-hono-cloudflare.md)). Its assets answer any path without a file with `index.html` (`not_found_handling`), so `_redirects` keeps only the retired pages. The old `… /index.html 200` rules must not come back: Workers strip `index.html` from the address, and `/taller` would land on the story. The Playwright suite now runs against that Worker, which is how this showed up.
