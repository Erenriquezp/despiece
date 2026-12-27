/** @import { Run } from './run.js' */
/** @typedef {{ version: 2, hints: number, attempts: number, timeMs: number | null, scoring: 1 | 2 }} MissionRecord */

/** The last completed run of a mission, for the showroom summary. `at` is when it ended (epoch ms).
 * @typedef {{ version: 2, hints: number, timeMs: number, at: number }} LastRun */

/** @param {Run} run @param {number} at @returns {LastRun} */
export function lastRunOf(run, at) {
  return { version: 2, hints: run.hints, timeMs: run.elapsedMs, at };
}

/** @param {Run} run @returns {MissionRecord} */
export function recordOf(run) {
  return {
    version: 2,
    hints: run.hints,
    attempts: run.attempts,
    timeMs: run.elapsedMs,
    scoring: 2,
  };
}

/** @param {MissionRecord} result @param {MissionRecord | null} record */
export function beatsMissionRecord(result, record) {
  if (!record) return true;
  if (result.hints !== record.hints) return result.hints < record.hints;
  if (result.attempts !== record.attempts) return result.attempts < record.attempts;
  return result.timeMs !== null && (record.timeMs === null || result.timeMs < record.timeMs);
}

/** @param {{ attempts: number, assists: number }} record @returns {MissionRecord} */
export function fromLegacyRecord({ attempts, assists }) {
  return { version: 2, hints: assists, attempts, timeMs: null, scoring: 1 };
}
