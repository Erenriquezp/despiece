import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRoute } from '../src/domain/router.js';
import { viewTitle } from '../src/domain/view-title.js';

const names = { missions: { rueda: 'Rueda delantera' }, systems: { motor: 'Motor' } };
const titleOf = path => viewTitle(parseRoute(path), names);

test('every view has its own title and unknown ones fall back to their section', () => {
  assert.equal(titleOf('/'), null);
  assert.equal(titleOf('/explorar'), 'Explorar · Despiece');
  assert.equal(titleOf('/explorar/motor'), 'Motor · Explorar · Despiece');
  assert.equal(titleOf('/explorar/nada'), 'Explorar · Despiece');
  assert.equal(titleOf('/explorar/constructor'), 'Explorar · Despiece');
  assert.equal(titleOf('/taller'), 'Armar · Despiece');
  assert.equal(titleOf('/taller/rueda'), 'Rueda delantera · Armar · Despiece');
  assert.equal(titleOf('/taller/nada'), 'Armar · Despiece');
  assert.equal(titleOf('/showroom'), 'Vitrina · Despiece');
  assert.equal(titleOf('/v/1YfzLvAm9T'), 'Vitrina · Despiece');
});
