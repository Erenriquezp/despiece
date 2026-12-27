import assert from 'node:assert/strict';
import test from 'node:test';
import { rankText } from '../src/domain/rank-text.js';

test('a run is compared in one line, and only when there is something to say', () => {
  assert.equal(rankText({ betterThan: 72 }), 'Mejor que el 72\u00a0% de las partidas.');
  assert.equal(rankText({ betterThan: 100 }), 'La mejor partida hasta ahora.');
  for (const nothing of [null, { betterThan: null }, { betterThan: 0 }]) assert.equal(rankText(nothing), '');
});
