import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRoute, parseRoute } from '../src/domain/router.js';

test('the root and /index.html open the intro', () => {
  assert.deepEqual(parseRoute('/'), { act: 'intro' });
  assert.deepEqual(parseRoute('/index.html'), { act: 'intro' });
});

test('old front-wheel links (/?nivel=…) redirect to the wheel mission in the shell', () => {
  assert.deepEqual(parseRoute('/', '?nivel=desmontaje'), { redirect: '/taller/rueda' });
  assert.deepEqual(parseRoute('/index.html', '?nivel=montaje'), { redirect: '/taller/rueda' });
});

test('explore with and without a system, trailing slash tolerated', () => {
  assert.deepEqual(parseRoute('/explorar'), { act: 'explore', system: null });
  assert.deepEqual(parseRoute('/explorar/'), { act: 'explore', system: null });
  assert.deepEqual(parseRoute('/explorar/motor'), { act: 'explore', system: 'motor' });
  assert.deepEqual(parseRoute('/explorar/motor/'), { act: 'explore', system: 'motor' });
});

test('an unknown system id passes through: the Explore act validates it against the catalog', () => {
  assert.deepEqual(parseRoute('/explorar/foo'), { act: 'explore', system: 'foo' });
});

test('parses and formats the workshop with an optional trailing slash', () => {
  const route = { act: 'workshop' };
  assert.deepEqual(parseRoute('/taller'), route);
  assert.deepEqual(parseRoute('/taller/'), route);
  assert.equal(formatRoute(route), '/taller');
});

test('parses and formats the wheel mission with an optional trailing slash', () => {
  const route = { act: 'mission', mission: 'rueda' };
  assert.deepEqual(parseRoute('/taller/rueda'), route);
  assert.deepEqual(parseRoute('/taller/rueda/'), route);
  assert.equal(formatRoute(route), '/taller/rueda');
});

test('an unknown mission slug passes through to the mission act', () => {
  const route = { act: 'mission', mission: 'unknown-42' };
  assert.deepEqual(parseRoute('/taller/unknown-42'), route);
  assert.equal(formatRoute(route), '/taller/unknown-42');
});

test('anything else opens the intro', () => {
  assert.deepEqual(parseRoute('/nada'), { act: 'intro' });
  assert.deepEqual(parseRoute('/explorar/motor/extra'), { act: 'intro' });
  assert.deepEqual(parseRoute('/taller/Rueda'), { act: 'intro' });
  assert.deepEqual(parseRoute('/taller/rueda_extra'), { act: 'intro' });
  assert.deepEqual(parseRoute('/taller/rueda/extra'), { act: 'intro' });
});

test('formatRoute round-trips every act', () => {
  for (const route of [
    { act: 'intro' },
    { act: 'explore', system: null },
    { act: 'explore', system: 'motor' },
    { act: 'workshop' },
    { act: 'mission', mission: 'rueda' },
    { act: 'showroom' },
    { act: 'showroom', share: '1YfzLvAm9T' },
  ]) {
    assert.deepEqual(parseRoute(formatRoute(route)), route);
  }
  assert.equal(formatRoute({ act: 'explore', system: 'rueda-delantera' }), '/explorar/rueda-delantera');
});

test('a broken share link leads to the showroom', () => {
  for (const path of ['/v/', '/v/1Yfz', '/v/1YfzLvAm9T%20', '/v/<script>'])
    assert.deepEqual(parseRoute(path), { redirect: '/showroom' }, path);
  assert.deepEqual(parseRoute('/v/1YfzLvAm9T/x'), { act: 'intro' });
});

test('the retired wheel and workshop pages redirect into the shell', () => {
  assert.deepEqual(parseRoute('/rueda.html', '?nivel=montaje'), { redirect: '/taller/rueda' });
  assert.deepEqual(parseRoute('/rueda.html'), { redirect: '/taller/rueda' });
  assert.deepEqual(parseRoute('/taller.html'), { redirect: '/taller' });
});

test('the retired transmission, suspension and evaluation pages redirect into the shell', () => {
  for (const [path, redirect] of [
    ['/transmision.html', '/taller/transmision'],
    ['/suspension.html', '/taller/suspension'],
    ['/evaluacion.html', '/taller'],
  ]) {
    assert.deepEqual(parseRoute(path), { redirect }, path);
    assert.deepEqual(parseRoute(path, '?x=1'), { redirect }, `${path}?x=1`);
  }
});
