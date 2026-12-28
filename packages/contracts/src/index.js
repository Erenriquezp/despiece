// What the web and the API say to each other. Both sides check it with these schemas, so neither can
// drift on its own. `zod/mini` keeps the browser's share small.
import * as z from 'zod/mini';
import { LOG_LIMIT, MISSIONS } from '@despiece/assembly-core';

const missionIds = Object.keys(MISSIONS);
const moveIds = [...new Set(Object.values(MISSIONS).flatMap(({ moves }) => moves.map(({ id }) => id)))];
const targets = [...new Set(Object.values(MISSIONS).flatMap(({ moves }) => moves.flatMap(move => move.offers ?? [])))];

const DAY = 24 * 60 * 60 * 1000;
const count = z.int().check(z.gte(0));
export const Mission = z.enum(missionIds);
const Move = z.enum(moveIds);

/** POST /api/runs — a finished Reto run, as the moves that were made. */
export const RunSubmission = z.strictObject({
  id: z.uuid(),
  mission: Mission,
  entries: z
    .array(
      z.strictObject({
        at: count.check(z.lte(DAY)),
        type: z.enum(['place', 'hint', 'undo']),
        move: z.optional(Move),
        target: z.optional(z.enum(targets)),
      }),
    )
    .check(z.minLength(1), z.maxLength(LOG_LIMIT)),
});

/** The answer: what the server counted, and how it compares once there are enough runs. */
export const RunResult = z.object({
  hints: count,
  attempts: count,
  timeMs: count,
  /** Share of the other runs this one beats, 0…100, or null while there are too few to compare. */
  betterThan: z.nullable(z.int().check(z.gte(0), z.lte(100))),
});

const coordinate = z.number().check(z.gte(-5), z.lte(5)); // metres; the bike is about 0.2 m long
const Point = z.tuple([coordinate, coordinate, coordinate]);
/** Closer than this there is no direction to look in. */
const NEAREST = 0.01;
/** A camera in the showroom, and the shape (width / height) of the screen it filled. */
export const ShareView = z
  .strictObject({ position: Point, target: Point, aspect: z.number().check(z.gte(0.2), z.lte(5)) })
  .check(z.refine(({ position, target }) => Math.hypot(...position.map((v, i) => v - target[i])) > NEAREST));
/** POST /api/shares answers with the id of its link. */
export const ShareId = z.string().check(z.regex(/^[\w-]{10}$/));
export const ShareCreated = z.object({ id: ShareId });

/** What can happen on a step, for the anonymous counters. */
export const StepOutcome = z.enum(['placed', 'order', 'target', 'hint']);
/** POST /api/events — how many times each thing happened since the last report. No visitor id. */
export const StepReport = z.strictObject({
  steps: z
    .array(
      z.strictObject({
        mission: Mission,
        mode: z.enum(['guiado', 'reto']),
        move: Move,
        outcome: StepOutcome,
        count: count.check(z.gte(1), z.lte(100)),
      }),
    )
    .check(z.minLength(1), z.maxLength(60)),
});

/** GET /api/events — how often each step goes wrong, over every run. Steps tried too little are left out. */
export const StepSummary = z.object({
  steps: z.array(z.object({ mission: Mission, move: Move, attempts: count, failed: count })),
});

/** @typedef {z.infer<typeof RunSubmission>} RunSubmissionData */
/** @typedef {z.infer<typeof RunResult>} RunResultData */
/** @typedef {z.infer<typeof ShareView>} ShareViewData */
/** @typedef {z.infer<typeof StepReport>} StepReportData */
/** @typedef {z.infer<typeof StepSummary>} StepSummaryData */
