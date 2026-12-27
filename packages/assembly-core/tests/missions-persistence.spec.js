import { expect, test } from 'vitest';
import {
  createMemoryStorage,
  createRun,
  lastRunOf,
  loadLastRun,
  loadMissionRecord,
  loadMode,
  loadRun,
  markCompleted,
  migrateLegacyRun,
  missionSummary,
  reduceRun,
  saveLastRun,
  saveMissionRecord,
  saveMode,
  saveRun,
  showroomSummary,
  SUSPENSION,
  TRANSMISSION,
  WHEEL,
} from '@despiece/assembly-core';

const wheelKey = 'taller-moto:rueda-delantera:progress:v1';
const wheelRetoKey = 'taller-moto:mision:rueda:run:reto:v2';
const legacyWheel = { step: 3, amount: 0.45, hints: false, challenge: true, attempts: 6, assisted: 2 };
const legacyTransmission = [
  ['taller-moto:transmision:step:v1', '2'],
  ['taller-moto:transmision:reto:v1', '{"step":1,"attempts":3,"assists":1,"hint":false}'],
];
const legacySuspension = ['taller-moto:suspension:montaje:v1', '2'];
const transmissionModeKey = 'taller-moto:transmision:modo:v1';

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

test('transmission and suspension write v2 runs and a saved v2 run wins over legacy keys', () => {
  const storage = createMemoryStorage([...legacyTransmission, legacySuspension]);
  for (const def of [TRANSMISSION, SUSPENSION]) {
    const key = `taller-moto:mision:${def.id}:run:guiado:v2`;
    const reset = createRun(def, 'guiado');
    expect(loadRun(storage, def, 'guiado').done.length).toBeGreaterThan(0);
    saveRun(storage, reset);
    expect.soft(storage.getItem(key)).toBe(JSON.stringify(reset));
    expect.soft(loadRun(storage, def, 'guiado')).toEqual(reset);
  }
});

test('the transmission mode falls back to the legacy mode flag until a v2 mode is saved', () => {
  const storage = createMemoryStorage([[transmissionModeKey, 'challenge']]);
  expect(loadMode(storage, 'transmision')).toBe('reto');
  saveMode(storage, 'transmision', 'guiado');
  expect(storage.getItem('taller-moto:mision:transmision:modo:v2')).toBe('guiado');
  expect(loadMode(storage, 'transmision')).toBe('guiado');
  expect(storage.getItem(transmissionModeKey)).toBe('challenge');
});

test('a suspension v2 run in reto survives a reload', () => {
  const storage = createMemoryStorage([legacySuspension]);
  const reto = {
    ...createRun(SUSPENSION, 'reto'),
    done: ['resorte_izquierdo'],
    attempts: 2,
    hints: 1,
    elapsedMs: 1600,
  };
  saveRun(storage, reto);
  expect(loadRun({ ...storage }, SUSPENSION, 'reto')).toEqual(reto);
  expect(loadMode(storage, 'suspension')).toBe('guiado');
  saveMode(storage, 'suspension', 'reto');
  expect(loadMode({ ...storage }, 'suspension')).toBe('reto');
  expect(loadRun(storage, SUSPENSION, 'guiado').done).toEqual(['resorte_derecho']);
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

test('migration never writes or deletes legacy keys', () => {
  const values = new Map([
    [wheelKey, JSON.stringify(legacyWheel)],
    ...legacyTransmission,
    legacySuspension,
    [transmissionModeKey, 'challenge'],
  ]);
  const before = [...values];
  const writes = [];
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      writes.push(key);
      values.set(key, value);
    },
    removeItem(key) {
      writes.push(key);
      values.delete(key);
    },
  };
  for (const def of [WHEEL, TRANSMISSION, SUSPENSION]) {
    for (const mode of ['guiado', 'reto']) {
      expect(loadRun(storage, def, mode)).toEqual(migrateLegacyRun(storage, def, mode) ?? createRun(def, mode));
    }
    loadMode(storage, def.id);
  }
  expect([...values]).toEqual(before);
  expect(writes.filter(key => key.includes(':v1'))).toEqual([]);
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

test('a legacy transmission record loads as scoring 1 and a better v2 Reto record replaces it', () => {
  const key = 'taller-moto:rueda-delantera:record:v1:transmision';
  const legacy = '{"attempts":6,"assists":1}';
  const storage = createMemoryStorage([[key, legacy]]);
  expect(loadMissionRecord(storage, 'transmision')).toEqual({
    version: 2,
    hints: 1,
    attempts: 6,
    timeMs: null,
    scoring: 1,
  });
  const better = { version: 2, hints: 0, attempts: 5, timeMs: 12000, scoring: 2 };
  saveMissionRecord(storage, 'transmision', better);
  expect(loadMissionRecord(storage, 'transmision')).toEqual(better);
  expect(storage.getItem(key)).toBe(legacy);
});

test('the mission summary infers legacy completion and retains explicit completion marks', () => {
  const storage = createMemoryStorage([
    ['taller-moto:rueda-delantera:record:v1', '{"attempts":7,"assists":1}'],
    ['taller-moto:transmision:reto:v1', '{"step":3,"attempts":3,"assists":0,"hint":false}'],
    ['taller-moto:suspension:montaje:v1', '3'],
  ]);
  expect(missionSummary(storage)).toEqual([
    { id: 'rueda', completed: true, record: { version: 2, hints: 1, attempts: 7, timeMs: null, scoring: 1 }, step: 0 },
    { id: 'transmision', completed: true, record: null, step: 0 },
    { id: 'suspension', completed: true, record: null, step: 0 },
    { id: 'ensamblaje', completed: false, record: null, step: 0 },
  ]);
  markCompleted(storage);
  saveRun(storage, createRun(WHEEL, 'guiado'));
  expect(missionSummary(storage)[0].completed).toBe(true);
});

test('the mission summary tells how far an unfinished run has got, in the preferred mode', () => {
  const storage = createMemoryStorage();
  saveRun(storage, { ...createRun(WHEEL, 'guiado'), done: WHEEL.moves.slice(0, 2).map(move => move.id) });
  expect(missionSummary(storage)[0]).toMatchObject({ completed: false, step: 2 });
  saveMode(storage, 'rueda', 'reto');
  expect(missionSummary(storage)[0].step).toBe(0);
});

test('the mission summary counts a completed v2 run when the completion mark was never written', () => {
  const storage = createMemoryStorage();
  for (const definition of [WHEEL, TRANSMISSION, SUSPENSION]) {
    const run = createRun(definition, 'guiado');
    saveRun(storage, { ...run, done: definition.moves.map(move => move.id), completed: true });
  }
  expect(missionSummary(storage).map(({ completed }) => completed)).toEqual([true, true, true, false]);
});

const finished = (def, mode = 'guiado') => ({
  ...createRun(def, mode),
  done: def.moves.map(move => move.id),
  completed: true,
});

test('the showroom summary shows the last completed run, not the record', () => {
  const storage = createMemoryStorage();
  saveMissionRecord(storage, 'rueda', { version: 2, hints: 0, attempts: 5, timeMs: 30_000, scoring: 2 });
  saveLastRun(storage, 'rueda', lastRunOf({ ...finished(WHEEL, 'reto'), hints: 3, elapsedMs: 90_000 }, 1000));
  expect(showroomSummary(storage)[0]).toEqual({
    id: 'rueda',
    title: WHEEL.title,
    completed: true,
    hints: 3,
    timeMs: 90_000,
  });
  expect(showroomSummary(storage)[1]).toMatchObject({ completed: false, hints: null, timeMs: null });
});

test('completions older than the last-run key fall back to the saved run, and old pages have no time', () => {
  const storage = createMemoryStorage([['taller-moto:suspension:montaje:v1', '3']]);
  saveRun(storage, { ...finished(TRANSMISSION), hints: 1, elapsedMs: 42_000 });
  const [, transmission, suspension] = showroomSummary(storage);
  expect(transmission).toMatchObject({ completed: true, hints: 1, timeMs: 42_000 });
  expect(suspension).toMatchObject({ completed: true, timeMs: null });
});

test('a corrupt or refused last run reads as none', () => {
  const key = 'taller-moto:mision:rueda:ultima:v2';
  for (const saved of ['{', '{"version":2,"hints":-1,"timeMs":1,"at":1}', '{"version":1}', 'null'])
    expect(loadLastRun(createMemoryStorage([[key, saved]]), 'rueda')).toBe(null);
  const storage = createMemoryStorage();
  saveLastRun(storage, 'rueda', { version: 2, hints: 0.5, timeMs: 1, at: 1 });
  expect(loadLastRun(storage, 'rueda')).toBe(null);
});
