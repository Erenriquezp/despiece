import { expect, test } from 'vitest';
import { MISSIONS, SUSPENSION, WHEEL } from '../src/missions/definitions.js';
import { createRun, reduceRun } from '../src/missions/run.js';
import { LOG_LIMIT, appendToLog, createRunLog, loadRunLog, replayRun, saveRunLog } from '../src/missions/run-log.js';
import { createMemoryStorage } from '../src/storage-port.js';

/** Play actions the way the app does, a second apart, keeping the list. */
function play(def, actions) {
  let run = createRun(def, 'reto');
  let log = createRunLog('run-1');
  for (const action of actions) {
    run = reduceRun(def, run, { type: 'tick', ms: 1000.4 }).run;
    const next = reduceRun(def, run, action).run;
    if (next !== run) log = appendToLog(log, next, action);
    run = next;
  }
  return { run, log };
}
const place = (move, target) => ({ type: 'place', move, ...(target ? { target } : {}) });
const inOrder = def => def.moves.map(({ id, target }) => place(id, target));

test('every mission played again from its list ends the same', () => {
  for (const def of Object.values(MISSIONS)) {
    const { run, log } = play(def, inOrder(def));
    const again = replayRun(def, log.entries);
    expect(again).toMatchObject({ completed: true, done: run.done, attempts: run.attempts, hints: 0 });
    expect(Math.abs(again.elapsedMs - run.elapsedMs)).toBeLessThanOrEqual(1);
  }
});

test('mistakes, hints and undone moves are counted again', () => {
  const [first, second, ...rest] = inOrder(WHEEL);
  const { run, log } = play(WHEEL, [second, { type: 'hint' }, first, { type: 'undo' }, first, second, ...rest]);
  expect(replayRun(WHEEL, log.entries)).toMatchObject({ completed: true, attempts: run.attempts, hints: 1 });
  const [left, right] = SUSPENSION.moves;
  const wrong = play(SUSPENSION, [place(left.id, right.target), place(left.id, left.target)]);
  expect(replayRun(SUSPENSION, wrong.log.entries)).toMatchObject({ completed: false, attempts: 2 });
});

test('a list that could not have happened is refused', () => {
  const [first, second] = inOrder(WHEEL);
  const at = (ms, action) => ({ at: ms, ...action });
  expect(replayRun(WHEEL, [at(5000, first), at(4000, second)])).toBeNull(); // back in time
  expect(replayRun(WHEEL, [at(1000, first), at(1010, second)])).toBeNull(); // faster than the interface
  expect(replayRun(WHEEL, [at(1000, first), at(2000, first)])).toBeNull(); // already placed
  expect(replayRun(WHEEL, [at(1000, { type: 'undo' })])).toBeNull(); // nothing to undo
  expect(replayRun(WHEEL, [at(0.5, first)])).toBeNull();
  const hints = Array.from({ length: LOG_LIMIT + 1 }, (_, i) => at(i, { type: 'hint' }));
  expect(replayRun(WHEEL, hints)).toBeNull();
});

test('a finished run undone and finished again is still one valid list', () => {
  const moves = inOrder(WHEEL);
  const last = moves.at(-1);
  const { log } = play(WHEEL, [...moves, { type: 'undo' }, last]);
  expect(replayRun(WHEEL, log.entries)).toMatchObject({ completed: true, attempts: moves.length + 1 });
});

test('the saved list is resumed only with the run it belongs to', () => {
  const storage = createMemoryStorage();
  const { run, log } = play(WHEEL, inOrder(WHEEL).slice(0, 3));
  expect(loadRunLog(storage, WHEEL, run)).toBeNull();
  saveRunLog(storage, 'rueda', log);
  expect(loadRunLog(storage, WHEEL, run)).toEqual(log);
  expect(loadRunLog(storage, WHEEL, { ...run, attempts: run.attempts + 1 })).toBeNull();
  expect(loadRunLog(storage, WHEEL, createRun(WHEEL, 'reto'))).toBeNull();
  storage.setItem('taller-moto:mision:rueda:jugadas:v1', '{broken');
  expect(loadRunLog(storage, WHEEL, run)).toBeNull();
});
