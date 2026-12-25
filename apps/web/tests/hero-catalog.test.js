import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';

const fixture = async () =>
  JSON.parse(await readFile(new URL('./fixtures/hero-parts.sample.json', import.meta.url), 'utf8'));

test('the sample catalog parses and indexes parts by id and by part index', async () => {
  const catalog = parseHeroCatalog(await fixture());
  assert.equal(catalog.parts.length, 3);
  assert.deepEqual(catalog.slots, ['absRed', 'steel']);
  assert.equal(catalog.byId.get('p-002').index, 1);
  assert.equal(catalog.byIndex[2].id, 'p-003');
  assert.equal(catalog.systems.get('rueda-delantera').name, 'Rueda delantera');
  assert.equal(catalog.clipSeconds, 10.1333);
});

const rejects = async (mutate, pattern) => {
  const json = await fixture();
  mutate(json);
  assert.throws(() => parseHeroCatalog(json), { name: 'TypeError', message: pattern });
};

test('rejects an unsupported version', () => rejects(json => (json.version = 2), /version/));
test('rejects duplicate part ids', () => rejects(json => (json.parts[1].id = 'p-001'), /duplicate part id "p-001"/));
test('rejects a gap in part indices', () => rejects(json => (json.parts[2].index = 5), /index/));
test('rejects a part in an undeclared system', () =>
  rejects(json => (json.parts[0].system = 'motor'), /undeclared system "motor"/));
test('rejects an unknown material slot', () => rejects(json => json.slots.push('velvet'), /slot "velvet"/));
test('rejects bounds that are not six numbers', () => rejects(json => (json.parts[0].bounds = [0, 0, 0]), /bounds/));
test('rejects a path whose first key is not the assembled pose', () =>
  rejects(json => (json.parts[1].path[0] = [0, 0.01, 0, 0]), /first key/));
test('rejects a path whose times do not increase', () => rejects(json => (json.parts[1].path[1][0] = 0), /increasing/));
test('rejects a path that does not end at t = 1', () =>
  rejects(json => (json.parts[1].path[2][0] = 0.9), /end at t = 1/));
test('rejects a path key with the wrong arity', () =>
  rejects(json => (json.parts[1].path[1] = [0.25, 0, 0.04]), /key/));
test('rejects a slot listed twice', () => rejects(json => json.slots.push('steel'), /duplicate slot "steel"/));
test('rejects systems that are not a list', () =>
  rejects(json => (json.systems = 3), /systems must be a non-empty list/));
