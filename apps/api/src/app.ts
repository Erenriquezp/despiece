import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import type { AppEnv } from './env.js';
import { events } from './events.js';
import { runs } from './runs.js';
import { shares } from './shares.js';

/** The longest valid run is about 30 kB. */
const MAX_BODY = 48 * 1024;

export function createApp() {
  const app = new Hono<AppEnv>().basePath('/api');
  app.use(secureHeaders());
  app.use(async (c, next) => {
    await next();
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
  });
  // Writes: JSON only (another site cannot send it without a CORS permission we never give), small,
  // and not too many from one address.
  app.on('POST', '*', async (c, next) => {
    if (!/^application\/json\b/i.test(c.req.header('Content-Type') ?? '')) return c.json({ error: 'not-json' }, 415);
    const { success } = await c.env.WRITES.limit({ key: c.req.header('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return c.json({ error: 'rate-limited' }, 429);
    return next();
  });
  app.on('POST', '*', bodyLimit({ maxSize: MAX_BODY, onError: c => c.json({ error: 'too-large' }, 413) }));

  app.get('/health', c => c.json({ ok: true }));
  app.route('/runs', runs);
  app.route('/shares', shares);
  app.route('/events', events);

  app.notFound(c => c.json({ error: 'not-found' }, 404));
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: 'unavailable' }, 503);
  });
  return app;
}
