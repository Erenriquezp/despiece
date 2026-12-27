import assert from 'node:assert/strict';
import test from 'node:test';
import { driveGeometry } from '@despiece/assembly-core';
import { CATCH, engineAt } from '../src/domain/engine-sound.js';
import { createLinkLoop, linksPerSecond } from '../src/features/missions/chain.js';

test('the engine is silent until it catches, revs once and settles at idle', () => {
  assert.equal(engineAt(0.4, CATCH - 0.01).gain, 0);
  const revs = Array.from({ length: 40 }, (_, i) => engineAt(1, CATCH + i * 0.1).rate);
  const peak = Math.max(...revs);
  assert.ok(peak > 1.8, `it revs when it catches (${peak})`);
  assert.ok(revs.indexOf(peak) * 0.1 < 0.6, 'the rev comes right away');
  assert.ok(Math.abs(revs.at(-1) - 1) < 0.01, 'then it idles');
  assert.equal(engineAt(1, 10).gain, 1);
});

test('the engine dies away with the wheels and never gets louder on the way down', () => {
  let last = Infinity;
  for (let fraction = 1; fraction >= 0; fraction -= 0.05) {
    const { gain, rate } = engineAt(fraction, 10);
    assert.ok(gain <= last && gain >= 0);
    assert.ok(rate > 0);
    last = gain;
  }
  assert.ok(engineAt(0, 10).gain < 1e-6);
});

test('the chain ticks once per link that passes the pinion, in either direction', () => {
  const { length, count } = createLinkLoop();
  const speed = (2 * Math.PI * 90) / 60;
  const expected = (speed * driveGeometry.pinion.radius) / (length / count);
  assert.ok(Math.abs(linksPerSecond(speed) - expected) < 1e-9);
  assert.equal(linksPerSecond(-speed), linksPerSecond(speed));
  assert.equal(linksPerSecond(0), 0);
});
