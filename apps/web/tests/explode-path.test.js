import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { departureTimes, offsetAt, separatedCount, writeExplodeOffsets } from '../src/domain/explode-path.js';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';

const PATH = [
  [0, 0, 0, 0],
  [0.25, 0, 0.04, 0],
  [1, 0.02, 0.04, 0],
];
const at = t => {
  const out = new Float32Array(3);
  offsetAt(PATH, t, out);
  return [...out];
};
const close = (actual, expected) =>
  expected.forEach((value, i) => assert.ok(Math.abs(actual[i] - value) < 1e-7, `${actual} ≉ ${expected}`));

test('offsetAt returns the key value exactly at each key', () => {
  close(at(0), [0, 0, 0]);
  close(at(0.25), [0, 0.04, 0]);
  close(at(1), [0.02, 0.04, 0]);
});

test('offsetAt interpolates linearly between keys', () => {
  close(at(0.125), [0, 0.02, 0]);
  close(at(0.625), [0.01, 0.04, 0]);
});

test('offsetAt clamps outside [0, 1]', () => {
  close(at(-0.5), [0, 0, 0]);
  close(at(1.7), [0.02, 0.04, 0]);
});

test('offsetAt gives the same value scrubbing forward and backward', () => {
  const times = Array.from({ length: 41 }, (_, i) => i / 40);
  const forward = times.map(at);
  const backward = [...times].reverse().map(at).reverse();
  assert.deepEqual(forward, backward);
});

test('offsetAt writes at the requested offset and leaves the rest of the buffer alone', () => {
  const out = new Float32Array(8).fill(9);
  offsetAt(PATH, 1, out, 4);
  assert.deepEqual([...out], [9, 9, 9, 9, 0.019999999552965164, 0.03999999910593033, 0, 9]);
});

test('writeExplodeOffsets fills four floats per part in part-index order', async () => {
  const json = JSON.parse(await readFile(new URL('./fixtures/hero-parts.sample.json', import.meta.url), 'utf8'));
  const catalog = parseHeroCatalog(json);
  const out = new Float32Array(4 * catalog.parts.length).fill(7);
  writeExplodeOffsets(catalog, 1, out);
  close([...out], [0, 0, 0, 0, 0.02, 0.04, 0, 0, 0, 0.05, 0, 0]);
});

// No-allocation is a code-review property (heap sampling in node:test is too noisy to assert);
// this pins the observable half of it: the caller's buffer is filled in place and nothing is returned.
test('writeExplodeOffsets fills the caller buffer in place and returns nothing', async () => {
  const json = JSON.parse(await readFile(new URL('./fixtures/hero-parts.sample.json', import.meta.url), 'utf8'));
  const catalog = parseHeroCatalog(json);
  const out = new Float32Array(4 * catalog.parts.length);
  const buffer = out.buffer;
  assert.equal(writeExplodeOffsets(catalog, 0.5, out), undefined);
  assert.equal(out.buffer, buffer);
  assert.ok(out[9] > 0);
});

test('departure times mark when each part first moves more than 1 mm', async () => {
  const json = JSON.parse(await readFile(new URL('./fixtures/hero-parts.sample.json', import.meta.url), 'utf8'));
  const departures = departureTimes(parseHeroCatalog(json));
  assert.equal(departures[0], Infinity, 'static part never departs');
  assert.ok(Math.abs(departures[1] - 0.00625) < 1e-6, `${departures[1]}`);
  assert.ok(Math.abs(departures[2] - 0.02) < 1e-6, `${departures[2]}`);
});

test('separatedCount counts parts already on their way at t', () => {
  const sorted = Float32Array.from([0.00625, 0.02, Infinity]);
  assert.equal(separatedCount(sorted, 0), 0);
  assert.equal(separatedCount(sorted, 0.01), 1);
  assert.equal(separatedCount(sorted, 0.5), 2);
  assert.equal(separatedCount(sorted, 1), 2);
});
