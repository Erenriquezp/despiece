import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCount,
  formatDuration,
  formatMegabytes,
  formatThousands,
  labelOpacity,
} from '../src/features/experience/format.js';

test('megabytes use a decimal comma and one decimal', () => {
  assert.equal(formatMegabytes(7_619_711), '7,6 MB');
  assert.equal(formatMegabytes(143_288_181), '143,3 MB');
});

test('thousands are shown as k, millions as M with a comma', () => {
  assert.equal(formatThousands(591_551), '592 k');
  assert.equal(formatThousands(3_846_449), '3,85 M');
  assert.equal(formatThousands(980), '980');
});

test('counts are whole numbers', () => {
  assert.equal(formatCount(14.6), '15');
  assert.equal(formatCount(0), '0');
});

test('each system label shows while it is revealed and hands over to the next', () => {
  const tints = [1, 0.5, 0, 0];
  assert.equal(labelOpacity(tints, 0), 0.5, 'fading out as the next one is half revealed');
  assert.equal(labelOpacity(tints, 1), 1, 'the one being revealed is fully shown');
  assert.equal(labelOpacity(tints, 2), 0, 'not started yet');
  assert.equal(labelOpacity([1, 1, 1, 1], 3), 0, 'the last one leaves when every system is revealed');
  assert.equal(labelOpacity([1, 1, 1, 0.5], 3), 1);
});

test('formatDuration shows minutes and seconds, and a dash without a time', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(72_400), '1:12');
  assert.equal(formatDuration(3_600_000), '60:00');
  assert.equal(formatDuration(null), '—');
});
