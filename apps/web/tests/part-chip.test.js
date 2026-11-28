import assert from 'node:assert/strict';
import test from 'node:test';
import { chipEnabled } from '../src/features/experience/part-chip.js';

test('the hero part chip is offered in Explore, and in the story only while the scroll rests', () => {
  assert.equal(chipEnabled({ act: 'explore', storyAtRest: false }), true);
  assert.equal(chipEnabled({ act: 'intro', storyAtRest: true }), true);
  assert.equal(chipEnabled({ act: 'intro', storyAtRest: false }), false);
});

test('the hero part chip stays off over a mission bench and the workshop hub', () => {
  assert.equal(chipEnabled({ act: 'mission', storyAtRest: true }), false);
  assert.equal(chipEnabled({ act: 'workshop', storyAtRest: true }), false);
  assert.equal(chipEnabled({ act: null, storyAtRest: true }), false);
});
