import { expect, test } from 'vitest';
import {
  createMemoryStorage,
  createRun,
  loadMissionRecord,
  loadMode,
  loadRun,
  markCompleted,
  migrateLegacyRun,
  missionSummary,
  reduceRun,
  saveMissionRecord,
  saveMode,
  saveRun,
  SUSPENSION,
  TRANSMISSION,
  WHEEL,
} from '@taller-moto/assembly-core';

const wheelKey = 'taller-moto:rueda-delantera:progress:v1';
const wheelRetoKey = 'taller-moto:mision:rueda:run:reto:v2';
const legacyWheel = { step: 3, amount: 0.45, hints: false, challenge: true, attempts: 6, assisted: 2 };
const legacyTransmission = [
  ['taller-moto:transmision:step:v1', '2'],
  ['taller-moto:transmision:reto:v1', '{"step":1,"attempts":3,"assists":1,"hint":false}'],
];
const legacySuspension = ['taller-moto:suspension:montaje:v1', '2'];

test('a wheel v1 save in step 3 of reto resumes with confirmed moves and counters only', () => {
  const storage = createMemoryStorage([[wheelKey, JSON.stringify(legacyWheel)]]);
  expect(loadRun(storage, WHEEL, 'reto')).toEqual({
    version: 2,
    mission: 'rueda',
    mode: 'reto',
    done: ['rin', 'eje', 'separador_izquierdo'],
    attempts: 6,
    hints: 2,
    elapsedMs: 0,
    completed: false,
  });
  expect(loadRun(storage, WHEEL, 'guiado')).toEqual(createRun(WHEEL, 'guiado'));
});

test('the wheel mode survives a reload and falls back to the legacy challenge flag', () => {
  const storage = createMemoryStorage([[wheelKey, JSON.stringify(legacyWheel)]]);
  expect(loadMode(storage, 'rueda')).toBe('reto');
  saveMode(storage, 'rueda', 'guiado');
  expect(storage.getItem('taller-moto:mision:rueda:modo:v2')).toBe('guiado');
  expect(loadMode({ ...storage }, 'rueda')).toBe('guiado');
  expect(loadMode(createMemoryStorage(), 'rueda')).toBe('guiado');
});

test('guiado and reto runs are independent across reloads', () => {
  const storage = createMemoryStorage();
  const guided = reduceRun(WHEEL, createRun(WHEEL, 'guiado'), { type: 'place', move: 'rin' }).run;
  const reto = { ...createRun(WHEEL, 'reto'), attempts: 2, hints: 1, elapsedMs: 1250 };
  saveRun(storage, guided);
  expect(loadRun(storage, WHEEL, 'reto')).toEqual(createRun(WHEEL, 'reto'));
  saveRun(storage, reto);
  expect(loadRun({ ...storage }, WHEEL, 'guiado')).toEqual(guided);
  expect(loadRun({ ...storage }, WHEEL, 'reto')).toEqual(reto);
});

test('once saved, the wheel v2 run wins over its legacy keys', () => {
  const storage = createMemoryStorage([[wheelKey, JSON.stringify(legacyWheel)]]);
  const reset = createRun(WHEEL, 'reto');
  saveRun(storage, reset);
  expect(loadRun(storage, WHEEL, 'reto')).toEqual(reset);
  expect(storage.getItem(wheelKey)).toBe(JSON.stringify(legacyWheel));
});

test('transmission and suspension always read legacy runs and never write v2 runs', () => {
  const storage = createMemoryStorage([...legacyTransmission, legacySuspension]);
  for (const def of [TRANSMISSION, SUSPENSION]) {
    const key = `taller-moto:mision:${def.id}:run:guiado:v2`;
    const reset = createRun(def, 'guiado');
    saveRun(storage, reset);
    expect(storage.getItem(key)).toBeNull();
    storage.setItem(key, JSON.stringify(reset));
    expect(loadRun(storage, def, 'guiado').done).not.toHaveLength(0);
  }
  storage.setItem('taller-moto:transmision:modo:v1', 'challenge');
  expect(loadMode(storage, 'transmision')).toBe('reto');
  expect(loadMode(storage, 'suspension')).toBe('guiado');
});

test('both transmission runs migrate', () => {
  const storage = createMemoryStorage(legacyTransmission);
  expect(migrateLegacyRun(storage, TRANSMISSION, 'guiado')).toEqual({
    ...createRun(TRANSMISSION, 'guiado'),
    done: ['pinon', 'corona'],
    attempts: 2,
  });
  expect(migrateLegacyRun(storage, TRANSMISSION, 'reto')).toEqual({
    ...createRun(TRANSMISSION, 'reto'),
    done: ['pinon'],
    attempts: 3,
    hints: 1,
  });
});

test('a suspension bitmask 0b10 becomes a guiado run with resorte_derecho done', () => {
  const storage = createMemoryStorage([legacySuspension]);
  expect(migrateLegacyRun(storage, SUSPENSION, 'guiado')).toEqual({
    ...createRun(SUSPENSION, 'guiado'),
    done: ['resorte_derecho'],
    attempts: 1,
  });
  expect(migrateLegacyRun(storage, SUSPENSION, 'reto')).toBeNull();
});

test('migration never writes legacy keys', () => {
  const values = new Map([[wheelKey, JSON.stringify(legacyWheel)], ...legacyTransmission, legacySuspension]);
  const before = [...values];
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  for (const def of [WHEEL, TRANSMISSION, SUSPENSION]) {
    for (const mode of ['guiado', 'reto']) migrateLegacyRun(storage, def, mode);
  }
  expect([...values]).toEqual(before);
});

test('storage that throws, or holds corrupt JSON, yields a fresh run', () => {
  const fail = () => {
    throw new Error('Storage unavailable');
  };
  const blocked = { getItem: fail, setItem: fail };
  const legacy = createMemoryStorage([[wheelKey, '{broken']]);
  const corruptV2 = createMemoryStorage([
    [wheelRetoKey, '{broken'],
    [wheelKey, JSON.stringify(legacyWheel)],
  ]);
  const wrongMode = createMemoryStorage([[wheelRetoKey, JSON.stringify(createRun(WHEEL, 'guiado'))]]);
  for (const storage of [blocked, legacy, corruptV2, wrongMode]) {
    expect(loadRun(storage, WHEEL, 'reto')).toEqual(createRun(WHEEL, 'reto'));
  }
  expect(() => saveRun(blocked, createRun(WHEEL, 'reto'))).not.toThrow();
});

test('a legacy record loads as scoring 1 and a better v2 record replaces it', () => {
  const key = 'taller-moto:rueda-delantera:record:v1';
  const legacy = '{"attempts":7,"assists":1}';
  const storage = createMemoryStorage([[key, legacy]]);
  expect(loadMissionRecord(storage, 'rueda')).toEqual({
    version: 2,
    hints: 1,
    attempts: 7,
    timeMs: null,
    scoring: 1,
  });
  const better = { version: 2, hints: 0, attempts: 6, timeMs: 14000, scoring: 2 };
  saveMissionRecord(storage, 'rueda', better);
  expect(loadMissionRecord(storage, 'rueda')).toEqual(better);
  expect(storage.getItem(key)).toBe(legacy);
});

test('the mission summary infers legacy completion and retains explicit completion marks', () => {
  const storage = createMemoryStorage([
    ['taller-moto:rueda-delantera:record:v1', '{"attempts":7,"assists":1}'],
    ['taller-moto:transmision:reto:v1', '{"step":3,"attempts":3,"assists":0,"hint":false}'],
    ['taller-moto:suspension:montaje:v1', '3'],
  ]);
  expect(missionSummary(storage)).toEqual([
    { id: 'rueda', completed: true, record: { version: 2, hints: 1, attempts: 7, timeMs: null, scoring: 1 } },
    { id: 'transmision', completed: true, record: null },
    { id: 'suspension', completed: true, record: null },
  ]);
  markCompleted(storage);
  saveRun(storage, createRun(WHEEL, 'guiado'));
  expect(missionSummary(storage)[0].completed).toBe(true);
});
