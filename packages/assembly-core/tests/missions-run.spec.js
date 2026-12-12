import { expect, test } from 'vitest';
import { validateMission } from '../src/missions/mission.js';
import { availableMoves, createRun, missingRequirement, reduceRun, validRun } from '../src/missions/run.js';

function move(id, requires = [], options = {}) {
  return { id, label: id, parts: [id], requires, ...options };
}

function mission(...moves) {
  return { id: 'mission', title: 'Misión', moves };
}

const chain = mission(move('a'), move('b', ['a']), move('c', ['b']));
const suspension = mission(
  move('resorte_izquierdo', [], {
    offers: ['pata_izquierda', 'pata_derecha'],
    target: 'pata_izquierda',
  }),
);

function place(def, run, move, target) {
  return reduceRun(def, run, { type: 'place', move, target });
}

test('validateMission rejects duplicates, unknown prerequisites, cycles and a target outside offers', () => {
  expect(() => validateMission(mission(move('a'), move('a')))).toThrow(TypeError);
  expect(() => validateMission(mission(move('a', ['missing'])))).toThrow(TypeError);
  expect(() => validateMission(mission(move('a', ['b']), move('b', ['a'])))).toThrow(TypeError);
  expect(() => validateMission(mission(move('a', [], { offers: ['left'], target: 'right' })))).toThrow(TypeError);
});

test('validateMission accepts carries from transitive prerequisites and rejects unrelated parts', () => {
  const def = mission(move('c', ['b'], { parts: ['c', 'a'], carries: ['a'] }), move('a'), move('b', ['a']));
  expect(validateMission(def)).toBe(def);
  expect(() => validateMission(mission(move('a'), move('b', [], { parts: ['b', 'a'], carries: ['a'] })))).toThrow(
    TypeError,
  );
});

test('a chain only offers the next move', () => {
  const run = createRun(chain, 'guiado');
  expect(availableMoves(chain, run)).toEqual(['a']);
  expect(availableMoves(chain, place(chain, run, 'a').run)).toEqual(['b']);
});

test('independent moves can go in any order', () => {
  const def = mission(move('a'), move('b'));
  const run = createRun(def, 'guiado');
  expect(availableMoves(def, run)).toEqual(['a', 'b']);
  const result = place(def, run, 'b');
  expect(result.outcome).toEqual({ accepted: true, completed: false });
  expect(result.run.done).toEqual(['b']);
  expect(availableMoves(def, result.run)).toEqual(['a']);
});

test.each([
  ['reto', 1],
  ['guiado', 0],
])('a wrong move is rejected in %s with reason order and costs %i attempts', (mode, attempts) => {
  const result = place(chain, createRun(chain, mode), 'b');
  expect(result.outcome).toEqual({ accepted: false, reason: 'order' });
  expect(result.run.done).toEqual([]);
  expect(result.run.attempts).toBe(attempts);
});

test.each([
  ['reto', 1],
  ['guiado', 0],
])('a wrong target is rejected in %s with reason target and costs %i attempts', (mode, attempts) => {
  const run = createRun(suspension, mode);
  const result = place(suspension, run, 'resorte_izquierdo', 'pata_derecha');
  expect(result.outcome).toEqual({ accepted: false, reason: 'target' });
  expect(result.run.done).toEqual([]);
  expect(result.run.attempts).toBe(attempts);
});

test('a targeted move requires an explicit choice and accepts its correct target', () => {
  const run = createRun(suspension, 'reto');
  expect(place(suspension, run, 'resorte_izquierdo').outcome).toEqual({
    accepted: false,
    reason: 'target',
  });
  expect(place(suspension, run, 'resorte_izquierdo', 'pata_izquierda').outcome).toEqual({
    accepted: true,
    completed: true,
  });
});

test.each(['guiado', 'reto'])('accepted placements in %s cost one attempt and the last completes the run', mode => {
  const first = place(chain, createRun(chain, mode), 'a');
  expect(first.outcome).toEqual({ accepted: true, completed: false });
  expect(first.run.attempts).toBe(1);
  const second = place(chain, first.run, 'b');
  const last = place(chain, second.run, 'c');
  expect(last.outcome).toEqual({ accepted: true, completed: true });
  expect(last.run).toMatchObject({ attempts: 3, completed: true, done: ['a', 'b', 'c'] });
  expect(place(chain, last.run, 'c')).toEqual({
    run: last.run,
    outcome: { accepted: false, reason: 'complete' },
  });
});

test('placing an already done move is rejected with reason done and costs nothing', () => {
  const { run } = place(chain, createRun(chain, 'reto'), 'a');
  expect(place(chain, run, 'a')).toEqual({
    run,
    outcome: { accepted: false, reason: 'done' },
  });
  expect(run.attempts).toBe(1);
});

test('hints count only in reto', () => {
  const guided = createRun(chain, 'guiado');
  expect(reduceRun(chain, guided, { type: 'hint' })).toEqual({
    run: guided,
    outcome: { accepted: true, completed: false },
  });
  const challenge = reduceRun(chain, createRun(chain, 'reto'), { type: 'hint' });
  expect(challenge.outcome).toEqual({ accepted: true, completed: false });
  expect(challenge.run).toMatchObject({ attempts: 0, hints: 1 });
});

test('undo removes the last move and refunds nothing', () => {
  const def = mission(move('a'), move('b'), move('c'));
  const hinted = reduceRun(def, createRun(def, 'reto'), { type: 'hint' }).run;
  const first = place(def, hinted, 'b').run;
  const second = place(def, first, 'a').run;
  const result = reduceRun(def, second, { type: 'undo' });
  expect(result.outcome).toEqual({ accepted: true, completed: false });
  expect(result.run).toMatchObject({ done: ['b'], attempts: 2, hints: 1 });
  expect(availableMoves(def, result.run)).toEqual(['a', 'c']);
});

test('undo on a completed run reopens the run', () => {
  const def = mission(move('a'));
  const { run } = place(def, createRun(def, 'reto'), 'a');
  const result = reduceRun(def, run, { type: 'undo' });
  expect(result.outcome).toEqual({ accepted: true, completed: false });
  expect(result.run).toMatchObject({ done: [], completed: false, attempts: 1 });
});

test('undo on an empty run is a noop', () => {
  const run = createRun(chain, 'reto');
  expect(reduceRun(chain, run, { type: 'undo' })).toEqual({
    run,
    outcome: { accepted: false, reason: 'noop' },
  });
});

test('tick adds elapsed time until completion and never after', () => {
  const def = mission(move('a'));
  const run = createRun(def, 'reto');
  const first = reduceRun(def, run, { type: 'tick', ms: 42.5 });
  expect(first.outcome).toEqual({ accepted: true, completed: false });
  const timed = reduceRun(def, first.run, { type: 'tick', ms: 15 }).run;
  const { run: completed } = place(def, timed, 'a');
  expect(completed.elapsedMs).toBe(57.5);
  expect(reduceRun(def, completed, { type: 'tick', ms: 50 }).run).toEqual(completed);
});

test.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('a tick of %s ms is a noop', ms => {
  const run = createRun(chain, 'reto');
  expect(reduceRun(chain, run, { type: 'tick', ms })).toEqual({
    run,
    outcome: { accepted: false, reason: 'noop' },
  });
});

test('reset returns a fresh run in the same mode', () => {
  const run = {
    ...createRun(chain, 'reto'),
    done: ['a', 'b', 'c'],
    attempts: 4,
    hints: 1,
    elapsedMs: 99,
    completed: true,
  };
  expect(reduceRun(chain, run, { type: 'reset' })).toEqual({
    run: createRun(chain, 'reto'),
    outcome: { accepted: true, completed: false },
  });
});

test('reduceRun never mutates its input run', () => {
  const run = Object.freeze({
    ...createRun(chain, 'reto'),
    done: Object.freeze(['a']),
    attempts: 1,
  });
  expect(place(chain, run, 'b').run.done).toEqual(['a', 'b']);
  expect(reduceRun(chain, run, { type: 'undo' }).run.done).toEqual([]);
  expect(place(chain, run, 'c').run.attempts).toBe(2);
  expect(reduceRun(chain, run, { type: 'hint' }).run.hints).toBe(1);
  expect(reduceRun(chain, run, { type: 'tick', ms: 10 }).run.elapsedMs).toBe(10);
  expect(run).toMatchObject({ done: ['a'], attempts: 1, hints: 0, elapsedMs: 0 });
});

test('malformed actions are rejected without throwing', () => {
  const run = createRun(chain, 'reto');
  for (const action of [null, {}, { type: 'unknown' }, { type: 'place' }]) {
    expect(reduceRun(chain, run, action)).toEqual({
      run,
      outcome: { accepted: false, reason: 'noop' },
    });
  }
});

test('validRun accepts a fresh run and a run with valid placement order', () => {
  const run = createRun(chain, 'reto');
  expect(validRun(chain, run)).toBe(true);
  expect(validRun(chain, place(chain, run, 'a').run)).toBe(true);
  expect(validRun(chain, { ...run, done: ['a', 'b', 'c'], attempts: 3, completed: true })).toBe(true);
});

test('validRun rejects invalid done histories and negative counters', () => {
  const run = { ...createRun(chain, 'reto'), attempts: 3 };
  for (const done of [['missing'], ['a', 'a'], ['b'], ['b', 'a']]) {
    expect(validRun(chain, { ...run, done })).toBe(false);
  }
  for (const field of ['attempts', 'hints', 'elapsedMs']) {
    expect(validRun(chain, { ...run, [field]: -1 })).toBe(false);
  }
});

test('validRun rejects inconsistent metadata and non-finite elapsed time', () => {
  const run = createRun(chain, 'reto');
  for (const invalid of [
    null,
    { ...run, version: 1 },
    { ...run, mission: 'another' },
    { ...run, mode: 'challenge' },
    { ...run, completed: true },
    { ...run, elapsedMs: Number.POSITIVE_INFINITY },
  ]) {
    expect(validRun(chain, invalid)).toBe(false);
  }
});

test('missingRequirement names what can be placed now for the move that was refused', () => {
  const tree = mission(
    move('fork'),
    move('wheel', ['fork']),
    move('engine'),
    move('rear'),
    move('chain', ['engine', 'rear']),
    move('body', ['wheel', 'chain']),
  );
  const fresh = createRun(tree, 'guiado');
  expect(missingRequirement(tree, fresh, 'chain')).toBe('engine');
  expect(missingRequirement(tree, fresh, 'body')).toBe('fork');
  expect(missingRequirement(tree, fresh, 'engine')).toBeNull();
  expect(missingRequirement(tree, { ...fresh, done: ['engine'] }, 'chain')).toBe('rear');
  expect(missingRequirement(tree, { ...fresh, done: ['fork', 'wheel'] }, 'body')).toBe('engine');
  expect(missingRequirement(tree, fresh, 'unknown')).toBeNull();
});

test('in a chain the missing requirement is the next move', () => {
  const run = createRun(chain, 'guiado');
  expect(missingRequirement(chain, run, 'c')).toBe(availableMoves(chain, run)[0]);
  expect(missingRequirement(chain, { ...run, done: ['a'] }, 'c')).toBe('b');
});
