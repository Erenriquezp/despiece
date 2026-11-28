import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRoute, parseRoute } from '../src/domain/router.js';

test('the root and /index.html open the intro', () => {
  assert.deepEqual(parseRoute('/'), { act: 'intro' });
  assert.deepEqual(parseRoute('/index.html'), { act: 'intro' });
});

test('old front-wheel links (/?nivel=…) redirect to the mission page', () => {
  assert.deepEqual(parseRoute('/', '?nivel=desmontaje'), { redirect: '/rueda.html?nivel=desmontaje' });
  assert.deepEqual(parseRoute('/index.html', '?nivel=montaje'), { redirect: '/rueda.html?nivel=montaje' });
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

test('anything else opens the intro', () => {
  assert.deepEqual(parseRoute('/nada'), { act: 'intro' });
  assert.deepEqual(parseRoute('/explorar/motor/extra'), { act: 'intro' });
});

test('formatRoute round-trips every act', () => {
  for (const route of [{ act: 'intro' }, { act: 'explore', system: null }, { act: 'explore', system: 'motor' }]) {
    assert.deepEqual(parseRoute(formatRoute(route)), route);
  }
  assert.equal(formatRoute({ act: 'explore', system: 'rueda-delantera' }), '/explorar/rueda-delantera');
});
