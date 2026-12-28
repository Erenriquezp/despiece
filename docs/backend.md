# Backend

One Cloudflare Worker serves the built web and `/api`, with a D1 database ([ADR 0006](adr/0006-backend-hono-cloudflare.md)). The experience never waits for it: without the API everything works, only without comparisons and links.

## Run it

```bash
npm run build && npm run preview --workspace @despiece/api   # the Worker as deployed, http://127.0.0.1:8787
npm run dev:api   # the same Worker, next to `npm run dev`: Vite passes /api on to it
npm test --workspace @despiece/api   # inside workerd, with a real local D1
```

## API

Bodies are JSON and match `packages/contracts`. Errors are `{ "error": "<code>" }`.

| Request | What it does | Answers |
| --- | --- | --- |
| `POST /api/runs` | Takes the moves of a finished Reto, plays them again and stores what it counted | 201 with `hints`, `attempts`, `timeMs` and `betterThan` (null under 20 other runs) · 400 invalid · 422 implausible |
| `POST /api/shares` | Stores a camera; equal views get the same id | 201 `{ id }` · 400 |
| `GET /api/shares/:id` | The camera, and the link lives on | 200 · 404 unknown or unused for 180 days |
| `POST /api/events` | Adds up what happened on each step today | 204 · 400 |
| `GET /api/events` | How often each step goes wrong, worst first: attempts and failed ones, both modes together | 200 `{ steps }`, without the steps tried under 20 times; kept 5 minutes by the browser |
| `GET /api/health` | Is it there? Does not touch the database | 200 |

Every write can also answer 413 (over 48 kB), 415 (not JSON) and 429 (over 60 a minute from one address), and any route 503 when the database fails.

## On the web

- `features/online/` holds everything: `api-client.js` (six seconds at most, answers checked against the contract), `run-sync.js` (runs that could not be sent wait in `taller-moto:envios:v1`, ten at most) and `step-counter.js` (one beacon when the page is hidden).
- The moves of the current Reto are saved in `taller-moto:mision:<id>:jugadas:v1`. A run without them (older, or from a backup) is only recorded in the browser.
- Runs are ranked by hints, then attempts, then time.
- `/v/<id>` opens the showroom on a shared camera, without the interface. The link also stores the shape of the screen, and a narrower one sees the view from further back, so nothing is cut off.

## Privacy

No accounts, cookies or visitor ids. The address is compared for the rate limit and never stored. Counters say how often something happened on a step on a day, nothing else, and browsers that ask not to be tracked (`globalPrivacyControl`, `doNotTrack`) send none.

## Known limits

- The browser measures the time, so an invented but possible run is accepted.
- Someone set on it can fill the free daily quota from many addresses. The API then answers 503 until the next day and the web goes on without it.
- Comparing a run reads every run of its mission: fine for thousands, to be revisited at tens of thousands.
- A shared view does not carry the depth of field of photo mode.

## Deployment

Public since 2026-12-27 at <https://despiece.erenriquezp.workers.dev>. Deploy by hand, from a `main` that CI has passed. A first deployment takes every step; later ones repeat 3 to 5.

1. `npx wrangler login`
2. Only for another account: `npx wrangler d1 create despiece`, put the id it prints in `apps/api/wrangler.jsonc`, and register a `workers.dev` subdomain in the dashboard.
3. `npm run build`
4. In `apps/api`: `npx wrangler d1 migrations apply despiece --remote`, then `npx wrangler deploy`.
5. Check `/`, `/taller`, `/api/health`, a finished Reto and a shared link, and delete that run and link from the database afterwards.

Migrations run before the code that needs them. `npx wrangler rollback` brings back the previous version of the Worker and the web, not the data.
