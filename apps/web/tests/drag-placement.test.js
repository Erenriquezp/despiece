import assert from 'node:assert/strict';
import test from 'node:test';
import { nearestPath, projectOnPath, releaseOutcome, SNAP_THRESHOLD } from '../src/features/missions/drag-placement.js';

test('projection is 0 at the start, 1 at the end, 0.5 in the middle and clamped outside', () => {
  const start = [2, 3];
  const end = [6, 7];
  assert.equal(projectOnPath(start, start, end), 0);
  assert.equal(projectOnPath(end, start, end), 1);
  assert.equal(projectOnPath([4, 5], start, end), 0.5);
  assert.equal(projectOnPath([1, 2], start, end), 0);
  assert.equal(projectOnPath([7, 8], start, end), 1);
});

test('a zero-length path projects to 0', () => {
  assert.equal(projectOnPath([4, 5], [2, 3], [2, 3]), 0);
});

test('a pointer off the line projects onto it', () => {
  assert.equal(projectOnPath([3, 0], [0, 0], [6, 6]), 0.25);
});

test('0.88 and above snaps, below returns', () => {
  assert.equal(SNAP_THRESHOLD, 0.88);
  assert.equal(releaseOutcome(0.879), 'return');
  assert.equal(releaseOutcome(0.88), 'snap');
  assert.equal(releaseOutcome(1), 'snap');
});

test('nearestPath picks the path closest to the pointer and breaks ties to the first', () => {
  const left = { start: [100, 100], end: [0, 0] };
  const right = { start: [100, 100], end: [200, 0] };
  assert.equal(nearestPath([left, right], [20, 10]), 0);
  assert.equal(nearestPath([left, right], [180, 15]), 1);
  assert.equal(nearestPath([left, right], [100, 40]), 0, 'equidistant: the first path');
  assert.equal(nearestPath([right], [0, 0]), 0);
});
