import test from 'node:test';
import assert from 'node:assert/strict';
import { BEATS, storyAt } from '../src/domain/story.js';

const SYSTEMS = 10;
const close = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);
const tints = state => Array.from({ length: SYSTEMS }, (_, i) => state.systemTint(i));

test('the five beats tile the scroll exactly as the design fixes them', () => {
  assert.deepEqual(
    BEATS.map(({ id, start, end }) => [id, start, end]),
    [
      ['presentacion', 0, 0.08],
      ['desarma', 0.08, 0.35],
      ['sistemas', 0.35, 0.6],
      ['ingenieria', 0.6, 0.85],
      ['explorar', 0.85, 1],
    ],
  );
});

test('at the top: presentation, headline shown, bike assembled, no rail', () => {
  const s = storyAt(0, SYSTEMS);
  assert.equal(s.beat, 0);
  assert.equal(s.headline, 1);
  assert.equal(s.explode, 0);
  assert.equal(s.rail, 0);
  assert.equal(s.orbit, true);
  assert.equal(s.navbarForced, false);
});

test('the explode advances through "se desarma" and is complete from 0.35', () => {
  const s = storyAt(0.2, SYSTEMS);
  assert.equal(s.beat, 1);
  assert.ok(s.explode > 0 && s.explode < 1);
  assert.equal(s.rail, 1);
  assert.equal(storyAt(0.35, SYSTEMS).explode, 1);
  assert.equal(storyAt(0.9, SYSTEMS).explode, 1);
});

test('systems are tinted one after another during "sistemas"', () => {
  const values = tints(storyAt(0.475, SYSTEMS));
  assert.deepEqual(values.slice(0, 5), [1, 1, 1, 1, 1]);
  assert.deepEqual(values.slice(5), [0, 0, 0, 0, 0]);
  assert.ok(tints(storyAt(0.3, SYSTEMS)).every(v => v === 0));
});

test('"ingeniería" returns the real colours and dims the bike while the numbers are read', () => {
  const s = storyAt(0.72, SYSTEMS);
  assert.equal(s.beat, 3);
  close(s.dim, 0.45);
  assert.ok(tints(s).every(v => v === 0));
  assert.equal(s.orbit, true);
  assert.equal(storyAt(0.5, SYSTEMS).dim, 0);
});

test('at the end: explore, every system tinted, navbar forced, rail gone', () => {
  const s = storyAt(1, SYSTEMS);
  assert.equal(s.beat, 4);
  assert.ok(tints(s).every(v => v === 1));
  assert.equal(s.navbarForced, true);
  assert.equal(s.rail, 0);
});

test('each beat is fully visible at its midpoint and at most two beats overlap', () => {
  for (const [index, { start, end }] of BEATS.entries()) {
    assert.equal(storyAt((start + end) / 2, SYSTEMS).beatOpacity[index], 1, BEATS[index].id);
  }
  for (let p = 0; p <= 1; p += 0.005) {
    const opacities = storyAt(p, SYSTEMS).beatOpacity;
    assert.ok(opacities.reduce((a, b) => a + b, 0) <= 2 + 1e-9, `p = ${p}`);
    assert.ok(opacities.filter(o => o > 0).length <= 2, `p = ${p}`);
  }
});

test('the story is a pure function of progress: jumps and reverse order change nothing', () => {
  const fresh = p => JSON.stringify({ ...storyAt(p, SYSTEMS), tints: tints(storyAt(p, SYSTEMS)) });
  const sequence = [0.9, 0.1, 0.9, 0.47, 0.02];
  const replayed = sequence.map(fresh);
  assert.deepEqual(replayed, sequence.map(fresh));
  assert.equal(replayed[0], replayed[2]);
});

test('progress outside [0, 1] clamps to the ends', () => {
  assert.deepEqual(storyAt(-0.3, SYSTEMS).beatOpacity, storyAt(0, SYSTEMS).beatOpacity);
  assert.deepEqual(storyAt(1.4, SYSTEMS).beatOpacity, storyAt(1, SYSTEMS).beatOpacity);
});
