import assert from 'node:assert/strict';
import test from 'node:test';
import { createRunClock } from '../src/features/missions/run-clock.js';

function setup(options = {}) {
  let time = 0;
  let hidden = false;
  let nextTimerId = 0;
  const timers = new Map();
  const listeners = new Set();
  const ticks = [];

  const clock = createRunClock({
    now: () => time,
    isHidden: () => hidden,
    onTick: ms => ticks.push(ms),
    setTimer(fn, ms) {
      const id = nextTimerId++;
      timers.set(id, { fn, due: time + ms });
      return id;
    },
    clearTimer: id => timers.delete(id),
    subscribeVisibility(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ...options,
  });

  return {
    clock,
    ticks,
    listeners,
    timers,
    setHidden(value) {
      hidden = value;
      for (const listener of listeners) listener();
    },
    advance(ms) {
      const target = time + ms;
      while (timers.size) {
        const [id, timer] = [...timers].sort((a, b) => a[1].due - b[1].due)[0];
        if (timer.due > target) break;
        time = timer.due;
        timers.delete(id);
        timer.fn();
      }
      time = target;
    },
  };
}

test('the clock charges visible time in ticks and flushes on stop', () => {
  const { clock, ticks, advance } = setup({ interval: 400 });
  clock.start();
  advance(399);
  assert.deepEqual(ticks, []);
  advance(551);
  assert.deepEqual(ticks, [400, 400]);
  clock.stop();
  advance(1000);
  assert.deepEqual(ticks, [400, 400, 150]);
});

test('the clock does not charge hidden time', () => {
  const { clock, ticks, advance, setHidden } = setup();
  clock.start();
  advance(1000);
  assert.deepEqual(ticks, [1000]);
  advance(300);
  setHidden(true);
  advance(5000);
  assert.deepEqual(ticks, [1000]);
  setHidden(false);
  advance(700);
  assert.deepEqual(ticks, [1000, 1000]);
  advance(50);
  clock.stop();
  assert.deepEqual(ticks, [1000, 1000, 50]);
});

test('the clock flushes only visible time when stopped while hidden', () => {
  const { clock, ticks, advance, setHidden } = setup();
  setHidden(true);
  clock.start();
  advance(5000);
  assert.deepEqual(ticks, []);
  setHidden(false);
  advance(300);
  setHidden(true);
  advance(5000);
  clock.stop();
  assert.deepEqual(ticks, [300]);
});

test('the clock stops ticking after dispose and unsubscribes', () => {
  const { clock, ticks, advance, listeners, timers } = setup();
  clock.start();
  advance(1000);
  assert.equal(listeners.size, 1);
  advance(200);
  clock.dispose();
  assert.equal(listeners.size, 0);
  assert.equal(timers.size, 0);
  advance(1000);
  assert.deepEqual(ticks, [1000]);
});

test('start twice does not double-tick', () => {
  const { clock, ticks, advance } = setup();
  clock.start();
  advance(300);
  clock.start();
  advance(1700);
  assert.deepEqual(ticks, [1000, 1000]);
  clock.stop();
  assert.deepEqual(ticks, [1000, 1000]);
});

test('flush reports the time so far and the clock goes on from there', () => {
  const { clock, ticks, advance, setHidden } = setup({ interval: 1000 });
  clock.flush();
  clock.start();
  advance(300);
  clock.flush();
  clock.flush();
  assert.deepEqual(ticks, [300]);
  advance(1000);
  assert.deepEqual(ticks, [300, 1000]);
  advance(200);
  setHidden(true);
  advance(5000);
  clock.flush();
  assert.deepEqual(ticks, [300, 1000, 200], 'hidden time is not charged');
});
