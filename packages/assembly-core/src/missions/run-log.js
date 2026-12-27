// The moves of a Reto run, in order, so anyone can play it again and reach the same result. The
// server trusts this list instead of the totals a browser claims.
import { V2_MISSIONS } from './definitions.js';
import { createRun, reduceRun } from './run.js';

/** @import { StoragePort } from '../storage-port.js' */
/** @import { MissionDef } from './mission.js' */
/** @import { Action, Run } from './run.js' */
/** `at` is the run's clock in whole milliseconds.
 * @typedef {{ at: number, type: 'place' | 'hint' | 'undo', move?: string, target?: string }} LogEntry */
/** `id` names the run, so sending it twice counts once.
 * @typedef {{ version: 1, id: string, entries: LogEntry[] }} RunLog */

/** Longer runs are still played and recorded on the device, but not sent. */
export const LOG_LIMIT = 400;
/** The interface ignores input for 300 ms after each try; a little less forgives rounding. */
export const MIN_PLACE_GAP_MS = 250;

/** @param {string} id @returns {RunLog} */
export function createRunLog(id) {
  return { version: 1, id, entries: [] };
}

/**
 * @param {RunLog} log @param {Run} run the run after the action @param {Action} action
 * @returns {RunLog}
 */
export function appendToLog(log, run, action) {
  if (action.type !== 'place' && action.type !== 'hint' && action.type !== 'undo') return log;
  /** @type {LogEntry} */
  const entry = { at: Math.round(run.elapsedMs), type: action.type };
  if (action.type === 'place') {
    entry.move = action.move;
    if (action.target !== undefined) entry.target = action.target;
  }
  return { ...log, entries: [...log.entries, entry] };
}

/**
 * Play a list of moves again. Null when it could not have happened: time running backwards, a move
 * that changes nothing, or parts placed faster than the interface allows.
 * @param {MissionDef} def @param {readonly LogEntry[]} entries
 * @returns {Run | null}
 */
export function replayRun(def, entries) {
  let run = createRun(def, 'reto');
  let lastPlace = -Infinity;
  if (entries.length > LOG_LIMIT) return null;
  for (const { at, type, move = '', target } of entries) {
    if (!Number.isSafeInteger(at) || at < run.elapsedMs) return null;
    // The clock stops when a run is finished, so only an undo can follow, at the same instant.
    if (at > run.elapsedMs) {
      const ticked = reduceRun(def, run, { type: 'tick', ms: at - run.elapsedMs });
      if (!ticked.outcome.accepted) return null;
      run = ticked.run;
    }
    if (type === 'place') {
      if (at - lastPlace < MIN_PLACE_GAP_MS) return null;
      lastPlace = at;
    }
    const next = reduceRun(def, run, type === 'place' ? { type, move, target } : { type }).run;
    if (next === run) return null;
    run = next;
  }
  return run;
}

/** @param {string} mission */
const logKey = mission => `taller-moto:mision:${mission}:jugadas:v1`;

/** @param {StoragePort} storage @param {string} mission @param {RunLog} log */
export function saveRunLog(storage, mission, log) {
  if (!V2_MISSIONS.has(mission)) return;
  try {
    storage.setItem(logKey(mission), JSON.stringify(log));
  } catch {
    // The session goes on; the run just cannot be resumed as a complete list.
  }
}

/**
 * The saved list, only if it tells the whole story of `run`: a run from before this list existed, from
 * a backup or from another tab does not match, and is never sent.
 * @param {StoragePort} storage @param {MissionDef} def @param {Run} run
 * @returns {RunLog | null}
 */
export function loadRunLog(storage, def, run) {
  try {
    const log = JSON.parse(storage.getItem(logKey(def.id)) ?? 'null');
    if (log?.version !== 1 || typeof log.id !== 'string' || !Array.isArray(log.entries)) return null;
    const played = replayRun(def, log.entries);
    const same =
      played !== null &&
      played.attempts === run.attempts &&
      played.hints === run.hints &&
      played.done.join() === run.done.join() &&
      played.elapsedMs <= run.elapsedMs + 1;
    return same ? log : null;
  } catch {
    return null;
  }
}
