// Anonymous counters: which steps go wrong. They only ever add up; there is nothing to look a visitor
// up by.
import { Hono } from 'hono';
import { MISSIONS } from '@despiece/assembly-core';
import { StepReport } from '@despiece/contracts';
import type { AppEnv } from './env.js';
import { readBody } from './read-body.js';

export const events = new Hono<AppEnv>().post('/', async c => {
  const report = await readBody(c, StepReport);
  const known = report?.steps.every(({ mission, move }) => MISSIONS[mission].moves.some(({ id }) => id === move));
  if (!report || !known) return c.json({ error: 'invalid' }, 400);
  // One statement for the whole report: a Worker may only run so many per request.
  await c.env.DB.prepare(
    `INSERT INTO step_counts (day, mission, mode, move, outcome, count)
     SELECT ?1, value ->> 'mission', value ->> 'mode', value ->> 'move', value ->> 'outcome', value ->> 'count'
     FROM json_each(?2) WHERE true
     ON CONFLICT DO UPDATE SET count = count + excluded.count`,
  )
    .bind(new Date().toISOString().slice(0, 10), JSON.stringify(report.steps))
    .run();
  return c.body(null, 204);
});
