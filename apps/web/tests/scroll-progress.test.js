import test from 'node:test';
import assert from 'node:assert/strict';
import { createScrollProgress } from '../src/features/experience/scroll-progress.js';

function fakeSource({ y = 0, max = 1000 } = {}) {
  const listeners = new Set();
  return {
    y,
    max,
    read() {
      return { y: this.y, max: this.max };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    scrollTo(next) {
      this.y = next;
      listeners.forEach(listener => listener());
    },
    get listenerCount() {
      return listeners.size;
    },
  };
}

test('the target follows the scroll position as a fraction of the scrollable height', () => {
  const source = fakeSource();
  const progress = createScrollProgress({ source, reducedMotion: false });
  assert.equal(progress.target, 0);
  source.scrollTo(250);
  assert.equal(progress.target, 0.25);
  source.scrollTo(5000);
  assert.equal(progress.target, 1, 'clamped');
});

test('it starts where the page already is (a reload restores scrollY)', () => {
  const progress = createScrollProgress({ source: fakeSource({ y: 900 }), reducedMotion: false });
  assert.equal(progress.target, 0.9);
  assert.equal(progress.value, 0.9, 'no glide from the top on load');
});

test('the smoothed value glides to the target and then reports it is still', () => {
  const source = fakeSource();
  const progress = createScrollProgress({ source, reducedMotion: false });
  source.scrollTo(500);
  assert.equal(progress.update(1 / 60), true);
  assert.ok(progress.value > 0 && progress.value < 0.5);
  for (let i = 0; i < 120; i++) progress.update(1 / 60);
  assert.ok(Math.abs(progress.value - 0.5) < 1e-4);
  assert.equal(progress.update(1 / 60), false);
});

test('reduced motion snaps the value to the target', () => {
  const source = fakeSource();
  const progress = createScrollProgress({ source, reducedMotion: true });
  source.scrollTo(700);
  progress.update(1 / 60);
  assert.equal(progress.value, 0.7);
});

test('a page with nothing to scroll reads as the start', () => {
  const progress = createScrollProgress({ source: fakeSource({ max: 0 }), reducedMotion: false });
  assert.equal(progress.target, 0);
});

test('onChange fires on scroll and dispose removes the listener', () => {
  const source = fakeSource();
  let calls = 0;
  const progress = createScrollProgress({ source, reducedMotion: false, onChange: () => calls++ });
  source.scrollTo(10);
  assert.equal(calls, 1);
  progress.dispose();
  assert.equal(source.listenerCount, 0);
});
