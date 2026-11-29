import assert from 'node:assert/strict';
import test from 'node:test';
import { abortable, leaveBench } from '../src/features/missions/hand-over.js';

function fakeVeil(onPeak = () => {}) {
  const veil = {
    cleared: 0,
    async dip(_stage, _ms, atPeak) {
      atPeak();
      onPeak();
    },
    clear() {
      veil.cleared += 1;
    },
  };
  return veil;
}

test('leaveBench hides the bench and resolves true when the exit runs to the end', async () => {
  const calls = [];
  const left = await leaveBench({
    stage: null,
    reducedMotion: false,
    veil: fakeVeil(),
    hideBench: () => calls.push('hide'),
    showBench: () => calls.push('show'),
    signal: new AbortController().signal,
  });
  assert.equal(left, true);
  assert.deepEqual(calls, ['hide']);
});

test('leaveBench puts the bench back and resolves false when the exit is cancelled during the dip', async () => {
  const calls = [];
  const controller = new AbortController();
  const veil = fakeVeil(() => controller.abort());
  const left = await leaveBench({
    stage: null,
    reducedMotion: false,
    veil,
    hideBench: () => calls.push('hide'),
    showBench: () => calls.push('show'),
    signal: controller.signal,
  });
  assert.equal(left, false);
  assert.deepEqual(calls, ['hide', 'show']);
  assert.equal(veil.cleared, 1);
});

test('abortable resolves with the value when the signal stays quiet', async () => {
  assert.equal(await abortable(Promise.resolve(7), new AbortController().signal), 7);
});

test('abortable rejects with AbortError as soon as the signal aborts and hands the late value to onLate', async () => {
  const controller = new AbortController();
  let finish;
  const slow = new Promise(resolve => (finish = resolve));
  const late = [];
  const pending = abortable(slow, controller.signal, value => late.push(value));
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  finish('bench');
  await slow;
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(late, ['bench']);
});

test('abortable rejects at once when the signal is already aborted', async () => {
  const controller = new AbortController();
  controller.abort();
  const late = [];
  await assert.rejects(
    abortable(Promise.resolve('bench'), controller.signal, value => late.push(value)),
    { name: 'AbortError' },
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(late, ['bench']);
});
