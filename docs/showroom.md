# Showroom — «Vitrina»

Act 4 of the [experience](vision.md), at `/showroom` ([design](design/2026-11-28-missions-showroom-design.md) §7). Nothing is locked: it works with no missions done. Finishing *Armado final* leads here.

## What it does

- **Turntable** (`engine/stage/turntable.js`): a disc with two fluted rollers sunk under each wheel and a pad under the stand, built in code. The camera orbits (one turn in 44 s) while the lights and the static shadows stay valid. «Pausar giro» or any drag, pinch or wheel stops it; «Girar» resumes it. The studio's floor and shadow map gather around the platform (`studio.focus`) and go back on leaving.
- **Arrancar** (`features/showroom/hero-drive.js`): tyres, rims, discs, crown and pinion turn about the model's tilted axle through the hero's per-part rotation; the static chain (`p-172`–`p-174`) hides and 32 links run; the rollers turn against the tyres at the same surface speed. 90 rpm at the pinion, 63 rpm at the wheels, with a ramp up and down. The bench is cut from the hero without scaling, so its chain only needs a shift (`BENCH_TO_HERO`).
- **Sound** ([design](design/2026-12-27-sound-haptics-accessibility-design.md)): «Sonido» sits next to «Arrancar», off until pressed. The little motor turns the engine over, it catches, revs once and idles over the chain's ticking; «Parar» lets it die away with the wheels.
- **Photo mode** (`views.js`, `photo.js`): hides the interface, offers three framings and free orbit, and saves a PNG of a freshly drawn frame (`stage.capture`). «Compartir» appears where the browser can share files. The High tier adds depth of field. Escape leaves. «Copiar enlace» makes a short link to the view ([backend](backend.md)).
- **Shared views** (`/v/<id>`): the bike alone, as it was seen, and «Ver la moto», which brings the interface back without loading anything again. A link that no longer works opens the showroom and says so.
- **Summary** (`summary.js`): each mission with the time and hints of its last completed run; «—» when the time is unknown (finished on the old pages).

## Contracts

- `taller-moto:mision:<id>:ultima:v2` holds `{ version: 2, hints, timeMs, at }`. The backup carries it as `missions[id].last` (optional: older backups stay valid) and the most recent `at` wins on import. Without it the summary falls back to the saved run, then to the record.
- The act puts the stage back on leaving: rotations, pivots, hidden parts, floor, shadows, focus and camera. `hero-drive.test.js` covers leaving while it runs, while the chain loads and after a failed load.
- Reduced motion: nothing starts on its own, flights are cuts and the bike starts and stops without ramps. Without 3D: the poster, the summary and a way back.
- `window.__showroom` is a read-only view for tests.

## Cost

Desktop reference (Intel UHD, 1920 × 1080, Balanced, frame interval p50): story 37 ms, turntable 43 ms, running 46 ms. Depth of field added about 25 ms there, so only High has it. Phones are not measured yet.
