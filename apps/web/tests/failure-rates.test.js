import assert from 'node:assert/strict';
import test from 'node:test';
import { MISSIONS } from '@despiece/assembly-core';
import { failureRates } from '../src/domain/failure-rates.js';

const [first, second] = MISSIONS.rueda.moves;

test('steps get their names, a percentage and a bar relative to the worst', () => {
  assert.deepEqual(
    failureRates([
      { mission: 'rueda', move: first.id, attempts: 30, failed: 10 },
      { mission: 'rueda', move: second.id, attempts: 60, failed: 10 },
    ]),
    [
      { label: first.label, mission: 'Rueda delantera', percent: 33, share: 1, attempts: 30 },
      { label: second.label, mission: 'Rueda delantera', percent: 17, share: 0.5, attempts: 60 },
    ],
  );
});

test('nothing to show, unknown steps and steps nobody fails are all fine', () => {
  assert.deepEqual(failureRates([]), []);
  assert.deepEqual(failureRates([{ mission: 'rueda', move: 'retirado', attempts: 30, failed: 3 }]), []);
  assert.equal(failureRates([{ mission: 'rueda', move: first.id, attempts: 30, failed: 0 }])[0].share, 0);
});

test('only the worst steps are listed', () => {
  const steps = Object.values(MISSIONS).flatMap(({ id, moves }) =>
    moves.map(move => ({ mission: id, move: move.id, attempts: 100, failed: 50 })),
  );
  assert.equal(failureRates(steps).length, 6);
});
