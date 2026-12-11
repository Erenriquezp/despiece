/** @import { MissionDef } from './mission.js' */
/** @typedef {'guiado' | 'reto'} Mode */
/** @typedef {{ version: 2, mission: string, mode: Mode, done: string[], attempts: number, hints: number, elapsedMs: number, completed: boolean }} Run */
/** @typedef {{ type: 'place', move: string, target?: string }} PlaceAction */
/** @typedef {PlaceAction | { type: 'hint' } | { type: 'undo' } | { type: 'tick', ms: number } | { type: 'reset' }} Action */
/** @typedef {'order' | 'target' | 'done' | 'complete' | 'noop'} RejectionReason */
/** @typedef {{ accepted: true, completed: boolean } | { accepted: false, reason: RejectionReason }} Outcome */
/** @typedef {{ run: Run, outcome: Outcome }} Reduction */

/**
 * @param {MissionDef} def
 * @param {Mode} mode
 * @returns {Run}
 */
export function createRun(def, mode) {
  return {
    version: 2,
    mission: def.id,
    mode,
    done: [],
    attempts: 0,
    hints: 0,
    elapsedMs: 0,
    completed: def.moves.length === 0,
  };
}

/**
 * @param {MissionDef} def
 * @param {unknown} value
 * @returns {value is Run}
 */
export function validRun(def, value) {
  if (!value || typeof value !== 'object') return false;
  const run = /** @type {Partial<Run>} */ (value);
  if (
    run.version !== 2 ||
    run.mission !== def.id ||
    (run.mode !== 'guiado' && run.mode !== 'reto') ||
    !Array.isArray(run.done) ||
    run.completed !== (run.done.length === def.moves.length) ||
    typeof run.attempts !== 'number' ||
    !Number.isSafeInteger(run.attempts) ||
    run.attempts < 0 ||
    typeof run.hints !== 'number' ||
    !Number.isSafeInteger(run.hints) ||
    run.hints < 0 ||
    typeof run.elapsedMs !== 'number' ||
    !Number.isFinite(run.elapsedMs) ||
    run.elapsedMs < 0
  ) {
    return false;
  }

  const moves = new Map(def.moves.map(move => [move.id, move]));
  /** @type {Set<string>} */
  const placed = new Set();
  for (const id of run.done) {
    const move = moves.get(id);
    if (!move || placed.has(id) || !move.requires.every(requirement => placed.has(requirement))) {
      return false;
    }
    placed.add(id);
  }
  return true;
}

/** @param {MissionDef} def @param {Run} run */
export function availableMoves(def, run) {
  const done = new Set(run.done);
  return def.moves.filter(move => !done.has(move.id) && move.requires.every(id => done.has(id))).map(move => move.id);
}

/**
 * What to place first when `moveId` is refused: one of its unmet prerequisites, followed back to a
 * move that can go in now. Null when nothing is missing.
 * @param {MissionDef} def @param {Run} run @param {string} moveId
 * @returns {string | null}
 */
export function missingRequirement(def, run, moveId) {
  const requires = def.moves.find(({ id }) => id === moveId)?.requires ?? [];
  const missing = requires.find(id => !run.done.includes(id));
  return missing === undefined ? null : (missingRequirement(def, run, missing) ?? missing);
}

/** @param {Run} run @returns {Reduction} */
function accept(run) {
  return { run, outcome: { accepted: true, completed: run.completed } };
}

/** @param {Run} run @param {RejectionReason} reason @returns {Reduction} */
function reject(run, reason) {
  return { run, outcome: { accepted: false, reason } };
}

/** @param {MissionDef} def @param {Run} run @param {PlaceAction} action */
function place(def, run, action) {
  if (run.completed) return reject(run, 'complete');
  if (typeof action.move !== 'string') return reject(run, 'noop');
  if (run.done.includes(action.move)) return reject(run, 'done');

  const move = def.moves.find(({ id }) => id === action.move);
  const attempted = { ...run, attempts: run.attempts + 1 };
  const rejected = run.mode === 'reto' ? attempted : run;
  if (!move || !move.requires.every(id => run.done.includes(id))) {
    return reject(rejected, 'order');
  }
  if (move.target !== undefined && action.target !== move.target) {
    return reject(rejected, 'target');
  }

  const done = [...run.done, move.id];
  return accept({ ...attempted, done, completed: done.length === def.moves.length });
}

/** @param {MissionDef} def @param {Run} run @param {Action} action @returns {Reduction} */
export function reduceRun(def, run, action) {
  switch (action?.type) {
    case 'place':
      return place(def, run, action);
    case 'hint':
      return accept(run.mode === 'reto' ? { ...run, hints: run.hints + 1 } : run);
    case 'undo':
      if (run.done.length === 0) return reject(run, 'noop');
      return accept({ ...run, done: run.done.slice(0, -1), completed: false });
    case 'tick': {
      if (!Number.isFinite(action.ms) || action.ms < 0) return reject(run, 'noop');
      if (run.completed) return reject(run, 'complete');
      const elapsedMs = run.elapsedMs + action.ms;
      if (!Number.isFinite(elapsedMs)) return reject(run, 'noop');
      return accept({ ...run, elapsedMs });
    }
    case 'reset':
      return accept(createRun(def, run.mode));
    default:
      return reject(run, 'noop');
  }
}
