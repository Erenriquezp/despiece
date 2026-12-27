// Short links to a camera in the showroom.
import { Hono } from 'hono';
import { ShareId, ShareView, type ShareViewData } from '@despiece/contracts';
import type { AppEnv } from './env.js';
import { readBody } from './read-body.js';

const DAY = 24 * 60 * 60 * 1000;
/** A link lives this long after it was last opened. */
export const UNUSED_FOR = 180 * DAY;

/** A tenth of a millimetre is closer than anyone can tell, and makes equal views equal. */
const rounded = ({ position, target, aspect }: ShareViewData) =>
  JSON.stringify({ position: position.map(round), target: target.map(round), aspect: Math.round(aspect * 100) / 100 });
const round = (value: number) => Math.round(value * 1e4) / 1e4 + 0; // + 0: no negative zero

/** Ten characters of the view's hash: 60 bits, safe in a URL. */
async function idOf(view: string) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(view)));
  return btoa(String.fromCharCode(...hash.slice(0, 9)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .slice(0, 10);
}

export const shares = new Hono<AppEnv>()
  .post('/', async c => {
    const data = await readBody(c, ShareView);
    if (!data) return c.json({ error: 'invalid' }, 400);
    const view = rounded(data);
    const id = await idOf(view);
    await c.env.DB.prepare(
      `INSERT INTO shares (id, view, used_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (id) DO UPDATE SET used_at = excluded.used_at`,
    )
      .bind(id, view, Date.now())
      .run();
    return c.json({ id }, 201);
  })
  .get('/:id', async c => {
    const id = c.req.param('id');
    if (!ShareId.safeParse(id).success) return c.json({ error: 'not-found' }, 404);
    const now = Date.now();
    const row = await c.env.DB.prepare('SELECT view, used_at FROM shares WHERE id = ?1 AND used_at > ?2')
      .bind(id, now - UNUSED_FOR)
      .first<{ view: string; used_at: number }>();
    if (!row) return c.json({ error: 'not-found' }, 404);
    // Once a day is enough to know a link is alive.
    if (row.used_at < now - DAY)
      await c.env.DB.prepare('UPDATE shares SET used_at = ?2 WHERE id = ?1').bind(id, now).run();
    return c.json(JSON.parse(row.view) as ShareViewData);
  });

export async function deleteUnusedShares(db: D1Database, now: number) {
  await db
    .prepare('DELETE FROM shares WHERE used_at <= ?1')
    .bind(now - UNUSED_FOR)
    .run();
}
