import test from 'node:test';
import assert from 'node:assert/strict';
import { springStep } from '../src/domain/spring.js';

const run = (state, target, halfLife, seconds, dt = 1 / 60) => {
  const values = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    springStep(state, target, dt, halfLife);
    values.push(state.value);
  }
  return values;
};

test('converges to within 1 % of the target after six half-lives', () => {
  const state = { value: 0, velocity: 0 };
  run(state, 1, 0.12, 0.72);
  assert.ok(Math.abs(state.value - 1) < 0.01, `${state.value}`);
});

test('approaches monotonically and never overshoots from rest', () => {
  const values = run({ value: 0, velocity: 0 }, 1, 0.12, 2);
  for (let i = 1; i < values.length; i++) assert.ok(values[i] >= values[i - 1] - 1e-12, `step ${i}`);
  assert.ok(Math.max(...values) <= 1 + 1e-9);
});

test('stays stable with long frames (0.1 s)', () => {
  const values = run({ value: 5, velocity: 0 }, -2, 0.05, 3, 0.1);
  assert.ok(values.every(Number.isFinite));
  assert.ok(Math.abs(values.at(-1) + 2) < 1e-3);
});

test('a zero half-life snaps to the target', () => {
  const state = { value: 3, velocity: 4 };
  springStep(state, 7, 1 / 60, 0);
  assert.deepEqual(state, { value: 7, velocity: 0 });
});
