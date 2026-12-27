import test from 'node:test';
import assert from 'node:assert/strict';
import { calloutColumns } from '../src/domain/callouts.js';
import { freeArea } from '../src/domain/free-area.js';

test('names go to the side their system is on, from top to bottom', () => {
  const columns = calloutColumns([
    { id: 'tail', x: 90, y: 40 },
    { id: 'wheel', x: 10, y: 80 },
    { id: 'fork', x: 20, y: 30 },
    { id: 'engine', x: 50, y: 50 },
    { id: 'rear', x: 80, y: 90 },
  ]);
  assert.deepEqual(columns, { left: ['fork', 'engine', 'wheel'], right: ['tail', 'rear'] });
});

test('the free area leaves out what covers each edge', () => {
  const free = freeArea({ width: 1000, height: 500 }, { left: 250, bottom: 125 });
  assert.deepEqual(free, { left: -0.5, right: 1, bottom: -0.5, top: 1 });
});

test('scaling keeps the centre of the free area', () => {
  const free = freeArea({ width: 1000, height: 500 }, { left: 250, bottom: 125 }, 0.5);
  assert.deepEqual(free, { left: -0.125, right: 0.625, bottom: -0.125, top: 0.625 });
});

test('a crowded screen still leaves a usable area', () => {
  const { top, bottom } = freeArea({ width: 400, height: 400 }, { top: 200, bottom: 220 });
  assert.ok(top - bottom >= 0.3 - 1e-9);
});
