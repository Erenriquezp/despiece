import assert from 'node:assert/strict';
import test from 'node:test';
import { MISSIONS } from '@despiece/assembly-core';
import { BLOCKS } from '../src/domain/final-assembly.js';
import { SYSTEM_ORDER } from '../src/domain/systems-content.js';
import { MISSION_PRESENTATIONS } from '../src/features/missions/presentations.js';

test('every mission has a presentation whose chips and details cover its moves', () => {
  for (const [id, def] of Object.entries(MISSIONS)) {
    const presentation = MISSION_PRESENTATIONS[id];
    assert.ok(presentation, `no presentation for ${id}`);
    for (const move of def.moves) {
      assert.ok(presentation.chips[move.id], `${id}: no chip for ${move.id}`);
      assert.ok(presentation.details[move.id], `${id}: no detail for ${move.id}`);
    }
    assert.ok(presentation.doneTitle.startsWith('¡'), `${id}: done title`);
    assert.ok([null, 'spin', 'drive', 'compression'].includes(presentation.reward), `${id}: reward`);
  }
});

test('every lit system exists in SYSTEM_ORDER and includes the mission system', () => {
  for (const [id, presentation] of Object.entries(MISSION_PRESENTATIONS)) {
    if (presentation.subject === 'hero') continue; // the whole bike is lit
    assert.ok(presentation.lit.includes(presentation.system), `${id}: its own system is lit`);
    for (const system of presentation.lit) assert.ok(SYSTEM_ORDER.includes(system), `${id}: ${system}`);
  }
});

test('next links are shell routes', () => {
  for (const [id, presentation] of Object.entries(MISSION_PRESENTATIONS)) {
    assert.match(presentation.next, /^\/(taller(\/[a-z]+)?|showroom)$/, `${id}: ${presentation.next}`);
  }
  assert.equal(MISSION_PRESENTATIONS.rueda.next, '/taller/transmision');
  assert.equal(MISSION_PRESENTATIONS.transmision.next, '/taller/suspension');
  assert.equal(MISSION_PRESENTATIONS.suspension.next, '/taller/ensamblaje');
  assert.equal(MISSION_PRESENTATIONS.ensamblaje.next, '/showroom');
});

test('every offered target has a label', () => {
  for (const [id, def] of Object.entries(MISSIONS)) {
    for (const move of def.moves) {
      for (const offer of move.offers ?? []) {
        assert.match(MISSION_PRESENTATIONS[id].targets?.[offer] ?? '', /^Colocar en /, `${id}: ${offer}`);
      }
    }
  }
});

test('bench missions name a bench and hero missions do not', () => {
  for (const [id, presentation] of Object.entries(MISSION_PRESENTATIONS)) {
    assert.ok(['bench', 'hero'].includes(presentation.subject), `${id}: ${presentation.subject}`);
    assert.equal(Boolean(presentation.asset), presentation.subject === 'bench', `${id}: asset`);
    assert.ok(presentation.poster, `${id}: poster`);
  }
  assert.equal(MISSION_PRESENTATIONS.ensamblaje.subject, 'hero');
});

test('the final assembly’s moves are the blocks of the bike', () => {
  assert.deepEqual(MISSIONS.ensamblaje.moves.map(({ id }) => id).sort(), Object.keys(BLOCKS).sort());
  assert.ok(MISSIONS.ensamblaje.moves.every(({ id, parts }) => parts.length === 1 && parts[0] === id));
});
