// Anonymous counters: which steps go wrong. They only ever add up; there is nothing to look a visitor
// up by.
import { Hono } from 'hono';
import { MISSIONS } from '@despiece/assembly-core';
import { StepReport, type StepSummaryData } from '@despiece/contracts';
import type { AppEnv } from './env.js';
import { readBody } from './read-body.js';

/** Fewer attempts than this say more about one visitor than about the step. */
export const ENOUGH_ATTEMPTS = 20;

export const events = new Hono<AppEnv>();

events.get('/', async c => {
  const { results } = await c.env.DB.prepare(
    `SELECT mission, move, SUM(count) AS attempts, SUM(iif(outcome = 'placed', 0, count)) AS failed
     FROM step_counts WHERE outcome <> 'hint'
     GROUP BY mission, move HAVING SUM(count) >= ?1
     ORDER BY 1.0 * SUM(iif(outcome = 'placed', 0, count)) / SUM(count) DESC, attempts DESC`,
  )
    .bind(ENOUGH_ATTEMPTS)
    .all<StepSummaryData['steps'][number]>();
  // Reads every counter there is: once every few minutes per visitor is enough.
  c.header('Cache-Control', 'public, max-age=300');
  return c.json({ steps: results } satisfies StepSummaryData);
});

events.post('/', async c => {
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
