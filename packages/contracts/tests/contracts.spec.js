import { expect, test } from 'vitest';
import { MISSIONS } from '@despiece/assembly-core';
import { RunSubmission, ShareId, ShareView, StepReport } from '../src/index.js';

const id = '0b7e6f0e-3f0a-4c55-9a53-2f9c3b1d7a10';

test('a run accepts only known missions, moves and fields', () => {
  const entries = [{ at: 0, type: 'place', move: MISSIONS.rueda.moves[0].id }];
  const ok = value => RunSubmission.safeParse(value).success;
  expect(ok({ id, mission: 'rueda', entries })).toBe(true);
  expect(ok({ id, mission: 'constructor', entries })).toBe(false);
  expect(ok({ id: 'x', mission: 'rueda', entries })).toBe(false);
  expect(ok({ id, mission: 'rueda', entries: [] })).toBe(false);
  expect(ok({ id, mission: 'rueda', entries: [{ at: -1, type: 'hint' }] })).toBe(false);
  expect(ok({ id, mission: 'rueda', entries: [{ at: 0, type: 'place', move: 'nada' }] })).toBe(false);
  expect(ok({ id, mission: 'rueda', entries, name: 'someone' })).toBe(false);
});

test('a shared camera stays near the bike', () => {
  expect(ShareView.safeParse({ position: [0.3, 0.1, 0.2], target: [0, 0, 0] }).success).toBe(true);
  expect(ShareView.safeParse({ position: [0.3, 0.1, 99], target: [0, 0, 0] }).success).toBe(false);
  expect(ShareView.safeParse({ position: [0.3, 0.1], target: [0, 0, 0] }).success).toBe(false);
  expect(ShareView.safeParse({ position: [NaN, 0, 0], target: [0, 0, 0] }).success).toBe(false);
  expect(ShareId.safeParse('../../etc.').success).toBe(false);
});

test('a report of steps is bounded', () => {
  const step = { mission: 'rueda', mode: 'reto', move: MISSIONS.rueda.moves[0].id, outcome: 'order', count: 2 };
  expect(StepReport.safeParse({ steps: [step] }).success).toBe(true);
  expect(StepReport.safeParse({ steps: [{ ...step, count: 1e6 }] }).success).toBe(false);
  expect(StepReport.safeParse({ steps: Array(61).fill(step) }).success).toBe(false);
});
