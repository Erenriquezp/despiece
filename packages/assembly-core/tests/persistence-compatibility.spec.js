import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  applyBackup,
  createBackup,
  createMemoryStorage,
  parseBackup,
  rememberLevel,
  rememberMode,
  saveProgress,
  workshopState,
} from '@taller-moto/assembly-core';

const recentKey = 'taller-moto:ultimo-nivel:v1';
const savedValues = [
  [
    'taller-moto:rueda-delantera:progress:v1',
    '{"step":2,"amount":0.3,"hints":false,"challenge":true,"attempts":3,"assisted":1}',
  ],
  [
    'taller-moto:rueda-delantera:progress:v1:desmontaje',
    '{"step":6,"amount":0,"hints":true,"challenge":false,"attempts":6,"assisted":0}',
  ],
  ['taller-moto:rueda-delantera:record:v1', '{"attempts":7,"assists":0}'],
  ['taller-moto:rueda-delantera:record:v1:desmontaje', '{"attempts":8,"assists":1}'],
  ['taller-moto:rueda-delantera:record:v1:transmision', '{"attempts":4,"assists":0}'],
  ['taller-moto:rueda-delantera:completed:v1', '1'],
  ['taller-moto:rueda-delantera:completed:v1:desmontaje', '1'],
  ['taller-moto:rueda-delantera:completed:v1:transmision', '1'],
  ['taller-moto:rueda-delantera:completed:v1:suspension', '1'],
  ['taller-moto:transmision:step:v1', '3'],
  ['taller-moto:transmision:reto:v1', '{"step":1,"attempts":2,"assists":1,"hint":true}'],
  ['taller-moto:transmision:modo:v1', 'challenge'],
  ['taller-moto:suspension:montaje:v1', '2'],
  ['taller-moto:evaluacion:mejor:v1', '5'],
  [recentKey, 'transmision'],
];
const legacyBackup = readFileSync(new URL('./fixtures/backup-v1.json', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n')
  .trimEnd();

test('reads all legacy keys and exports the same v1 JSON bytes', () => {
  const storage = createMemoryStorage(savedValues);
  expect(JSON.stringify(createBackup(storage), null, 2)).toBe(legacyBackup);
  const { levels, resume, finished } = workshopState(storage);
  expect(levels.map(({ step }) => step)).toEqual([2, 6, 1, 1]);
  expect(resume).toMatchObject({ id: 'transmision', step: 1, guidedStep: 3, challengeStep: 1 });
  expect(finished).toBe(4);
});

test('imports and re-exports v1 with the original wheel field normalization', () => {
  const storage = createMemoryStorage();
  applyBackup(storage, parseBackup(legacyBackup));
  for (const [key, value] of savedValues) {
    const expected = key === recentKey ? null : value.replace(/("hints":\w+),("challenge":\w+)/, '$2,$1');
    expect(storage.getItem(key), key).toBe(expected);
  }
  const exported = JSON.stringify(createBackup(storage), null, 2);
  expect(exported).toBe(legacyBackup.replace(/("hints": \w+),(\n +)("challenge": \w+)/g, '$3,$2$1'));
  const restored = createMemoryStorage();
  applyBackup(restored, parseBackup(exported));
  expect(JSON.stringify(createBackup(restored), null, 2)).toBe(exported);
});

test('writes wheel progress, guided mode and the recent level in their original format', () => {
  const storage = createMemoryStorage();
  for (const [key, value] of savedValues.slice(0, 2)) {
    saveProgress(storage, JSON.parse(value), key.endsWith(':desmontaje') ? ':desmontaje' : '');
    expect(storage.getItem(key)).toBe(value);
  }
  rememberMode(storage, 'guided');
  rememberLevel(storage, 'transmision');
  expect(storage.getItem('taller-moto:transmision:modo:v1')).toBe('guided');
  expect(storage.getItem(recentKey)).toBe('transmision');
});

test('older v1 backups default missing suspension and evaluation results', () => {
  const backup = JSON.parse(legacyBackup);
  delete backup.suspension;
  delete backup.evaluation;
  const storage = createMemoryStorage();
  applyBackup(storage, parseBackup(JSON.stringify(backup)));
  expect(createBackup(storage)).toMatchObject({ suspension: { mounted: 0, completed: false }, evaluation: 0 });
});
