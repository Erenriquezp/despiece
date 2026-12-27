// Global records. The browser sends the moves, and the same rules that run the game count them again:
// the totals a client might claim are never read.
import { Hono } from 'hono';
import { MISSIONS, recordOf, replayRun } from '@despiece/assembly-core';
import { RunSubmission, type RunResultData } from '@despiece/contracts';
import type { AppEnv } from './env.js';
import { readBody } from './read-body.js';

/** Fewer runs than this say nothing about how good one is. */
export const ENOUGH_RUNS = 20;

export const runs = new Hono<AppEnv>().post('/', async c => {
  const submission = await readBody(c, RunSubmission);
  if (!submission) return c.json({ error: 'invalid' }, 400);
  const run = replayRun(MISSIONS[submission.mission], submission.entries);
  if (!run?.completed) return c.json({ error: 'implausible' }, 422);

  const { hints, attempts } = recordOf(run);
  const timeMs = run.elapsedMs;
  const { id, mission } = submission;
  const [, others] = await c.env.DB.batch<{ total: number; worse: number }>([
    c.env.DB.prepare(
      `INSERT INTO runs (id, mission, hints, attempts, time_ms, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (id) DO NOTHING`,
    ).bind(id, mission, hints, attempts, timeMs, Date.now()),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM((hints, attempts, time_ms) > (?3, ?4, ?5)), 0) AS worse
       FROM runs WHERE mission = ?2 AND id <> ?1`,
    ).bind(id, mission, hints, attempts, timeMs),
  ]);
  const { total, worse } = others.results[0];
  const result: RunResultData = {
    hints,
    attempts,
    timeMs,
    betterThan: total < ENOUGH_RUNS ? null : Math.floor((100 * worse) / total),
  };
  return c.json(result, 201);
});
