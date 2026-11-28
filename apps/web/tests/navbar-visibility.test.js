import test from 'node:test';
import assert from 'node:assert/strict';
import { initialNavbar, nextNavbar } from '../src/domain/navbar-visibility.js';

const scroll = (state, y, progress = 0.3) => nextNavbar(state, { type: 'scroll', y, progress });

test('starts hidden', () => {
  assert.deepEqual(initialNavbar(), { visible: false, lastY: 0, focused: false, atEnd: false });
});

test('scrolling up more than 8 px shows it; scrolling down more than 8 px hides it', () => {
  let state = scroll(initialNavbar(), 400);
  assert.equal(state.visible, false, 'scrolling down keeps it hidden');
  state = scroll(state, 380);
  assert.equal(state.visible, true, 'up by 20 px');
  state = scroll(state, 400);
  assert.equal(state.visible, false, 'down by 20 px');
});

test('small movements keep the current state', () => {
  let state = scroll(scroll(initialNavbar(), 400), 380);
  state = scroll(state, 386);
  assert.equal(state.visible, true, 'down by 6 px is noise');
  assert.equal(state.lastY, 380, 'the reference only moves on a decided change');
});

test('the end of the story keeps it visible even while scrolling down', () => {
  const state = scroll(scroll(initialNavbar(), 900, 0.86), 950, 0.9);
  assert.equal(state.visible, true);
});

test('keyboard focus shows it at the top, and blur hides it again', () => {
  const focused = nextNavbar(initialNavbar(), { type: 'focus' });
  assert.equal(focused.visible, true);
  assert.equal(scroll(focused, 300).visible, true, 'stays while focused');
  const blurred = nextNavbar(focused, { type: 'blur' });
  assert.equal(blurred.visible, false);
});

test('blur at the end of the story leaves it visible', () => {
  const end = scroll(initialNavbar(), 980, 0.95);
  const state = nextNavbar(nextNavbar(end, { type: 'focus' }), { type: 'blur' });
  assert.equal(state.visible, true);
});

test('returns a new state and leaves the previous one untouched', () => {
  const before = initialNavbar();
  const after = scroll(before, 0);
  assert.notEqual(after, before);
  assert.deepEqual(before, initialNavbar());
});
