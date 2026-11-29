import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  applyBackup,
  backupMaxBytes,
  createBackup,
  createMemoryStorage,
  createRun,
  loadRun,
  mergeBackup,
  parseBackup,
  rememberLevel,
  rememberMode,
  saveProgress,
  saveRun,
  storeStep,
  TRANSMISSION,
  WHEEL,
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
const backupV2 = readFileSync(new URL('./fixtures/backup-v2.json', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n')
  .trimEnd();

test('a v1 backup parses, keeps every legacy field and migrates the wheel into missions.rueda', () => {
  const storage = createMemoryStorage(savedValues);
  const { version, missions, ...legacy } = parseBackup(legacyBackup);
  expect(version).toBe(2);
  const original = JSON.parse(legacyBackup);
  delete original.version;
  expect(legacy).toEqual(original);
  expect(missions).toEqual({
    rueda: {
      runs: {
        reto: { ...createRun(WHEEL, 'reto'), done: ['rin', 'eje'], attempts: 3, hints: 1 },
      },
      mode: 'reto',
      record: { version: 2, hints: 0, attempts: 7, timeMs: null, scoring: 1 },
    },
  });
  expect(createBackup(storage)).toEqual(parseBackup(legacyBackup));

  const { levels, resume, finished } = workshopState(storage);
  expect(levels.map(({ step }) => step)).toEqual([2, 6, 1, 1]);
  expect(resume).toMatchObject({ id: 'transmision', step: 1, guidedStep: 3, challengeStep: 1 });
  expect(finished).toBe(4);
});

test('a v2 backup round-trips byte for byte', () => {
  const expected = JSON.stringify(JSON.parse(backupV2));
  const parsed = parseBackup(backupV2);
  expect(JSON.stringify(parsed)).toBe(expected);
  const storage = createMemoryStorage();
  expect(applyBackup(storage, parsed)).toBe(true);
  expect(JSON.stringify(createBackup(storage))).toBe(expected);
});

test('importing a v1 backup into storage with a longer wheel v2 run keeps the longer run', () => {
  const storage = createMemoryStorage();
  const run = { ...createRun(WHEEL, 'reto'), done: ['rin', 'eje', 'separador_izquierdo'], attempts: 4 };
  saveRun(storage, run);
  expect(applyBackup(storage, parseBackup(legacyBackup))).toBe(true);
  expect(loadRun(storage, WHEEL, 'reto')).toEqual(run);
});

test('importing a v2 backup then saving on the legacy transmission page keeps the legacy save authoritative', () => {
  const storage = createMemoryStorage();
  expect(applyBackup(storage, parseBackup(backupV2))).toBe(true);
  expect(loadRun(storage, TRANSMISSION, 'guiado').done).toEqual(['pinon', 'corona', 'cadena']);
  storeStep(storage, 1);
  expect(loadRun(storage, TRANSMISSION, 'guiado').done).toEqual(['pinon']);
  expect(createBackup(storage).transmision.guided).toBe(1);
  expect(storage.getItem('taller-moto:mision:transmision:run:guiado:v2')).toBeNull();
});

test('applyBackup reports a failed write', () => {
  const storage = createMemoryStorage();
  const imported = parseBackup(backupV2);
  const failKey = 'taller-moto:mision:rueda:run:reto:v2';
  const blocked = {
    ...storage,
    setItem(key, value) {
      if (key !== failKey) storage.setItem(key, value);
    },
  };
  expect(applyBackup(blocked, imported)).toBe(false);
  expect(applyBackup(storage, imported)).toBe(true);
  expect(createBackup(storage).missions).toEqual(imported.missions);
});

test('the merged backup keeps both wheel modes and the better record within backupMaxBytes', () => {
  const legacy = parseBackup(legacyBackup);
  const current = parseBackup(backupV2);
  const merged = mergeBackup(current, legacy);
  expect(merged.missions.rueda).toEqual(current.missions.rueda);
  expect(Buffer.byteLength(JSON.stringify(merged, null, 2))).toBeLessThanOrEqual(backupMaxBytes);
});

test('the v2 parser rejects invalid runs and records', () => {
  const invalidRun = JSON.parse(backupV2);
  invalidRun.missions.rueda.runs.reto.done = ['seguro'];
  expect(() => parseBackup(JSON.stringify(invalidRun))).toThrow();
  const invalidRecord = JSON.parse(backupV2);
  invalidRecord.missions.rueda.record.scoring = 3;
  expect(() => parseBackup(JSON.stringify(invalidRecord))).toThrow();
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
