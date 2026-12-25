import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  applyBackup,
  backupMaxBytes,
  createBackup,
  createMemoryStorage,
  createRun,
  FINAL_ASSEMBLY,
  loadLastRun,
  loadRun,
  markCompleted,
  mergeBackup,
  missionSummary,
  parseBackup,
  rememberLevel,
  rememberMode,
  saveLastRun,
  saveProgress,
  saveRun,
  SUSPENSION,
  TRANSMISSION,
  WHEEL,
  workshopState,
} from '@despiece/assembly-core';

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
const NO_FINAL_ASSEMBLY = { runs: {}, mode: 'guiado', record: null, completed: false };
const phase4aBackup = readFileSync(new URL('./fixtures/backup-v2-phase-4a.json', import.meta.url), 'utf8');

test('a v1 backup parses, keeps every legacy field and migrates the wheel into missions.rueda', () => {
  const storage = createMemoryStorage(savedValues);
  const { version, missions, ...legacy } = parseBackup(legacyBackup);
  expect(version).toBe(2);
  const original = JSON.parse(legacyBackup);
  delete original.version;
  expect(legacy).toEqual(original);
  expect(missions.rueda).toEqual({
    runs: {
      reto: { ...createRun(WHEEL, 'reto'), done: ['rin', 'eje'], attempts: 3, hints: 1 },
    },
    mode: 'reto',
    record: { version: 2, hints: 0, attempts: 7, timeMs: null, scoring: 1 },
  });
  expect(createBackup(storage)).toEqual(parseBackup(legacyBackup));

  const { levels, resume, finished } = workshopState(storage);
  expect(levels.map(({ step }) => step)).toEqual([2, 6, 1, 1]);
  expect(resume).toMatchObject({ id: 'transmision', step: 1, guidedStep: 3, challengeStep: 1 });
  expect(finished).toBe(4);
});

test('a v1 backup migrates transmission runs and the suspension bitmask into missions', () => {
  const parsed = parseBackup(legacyBackup);
  const { transmision, suspension } = parsed.missions;
  expect(transmision).toEqual({
    runs: {
      guiado: {
        ...createRun(TRANSMISSION, 'guiado'),
        done: ['pinon', 'corona', 'cadena'],
        attempts: 3,
        completed: true,
      },
      reto: { ...createRun(TRANSMISSION, 'reto'), done: ['pinon'], attempts: 2, hints: 1 },
    },
    mode: 'reto',
    record: { version: 2, hints: 0, attempts: 4, timeMs: null, scoring: 1 },
  });
  expect(suspension).toEqual({
    runs: { guiado: { ...createRun(SUSPENSION, 'guiado'), done: ['resorte_derecho'], attempts: 1 } },
    mode: 'guiado',
    record: null,
  });
  const storage = createMemoryStorage();
  expect(applyBackup(storage, parsed)).toBe(true);
  expect(createBackup(storage)).toEqual(parsed);
});

test('a 4a-era v2 backup without transmision or suspension entries falls back to their legacy fields', () => {
  const parsed = parseBackup(phase4aBackup);
  const legacy = parseBackup(legacyBackup);
  expect(parsed.missions).toEqual({ ...legacy.missions, rueda: JSON.parse(phase4aBackup).missions.rueda });
  const storage = createMemoryStorage();
  expect(applyBackup(storage, parsed)).toBe(true);
  expect(createBackup(storage)).toEqual(parsed);
  expect(storage.getItem('taller-moto:mision:transmision:run:reto:v2')).not.toBeNull();
  expect(storage.getItem('taller-moto:mision:suspension:run:guiado:v2')).not.toBeNull();
});

test('a 4b-era v2 backup without the final assembly keeps every byte and gains an empty entry', () => {
  const before = JSON.parse(backupV2);
  before.missions.ensamblaje = NO_FINAL_ASSEMBLY;
  const expected = JSON.stringify(before);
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

test('importing into storage with a longer transmission v2 run keeps the longer run', () => {
  const storage = createMemoryStorage();
  const run = {
    ...createRun(TRANSMISSION, 'reto'),
    done: ['pinon', 'corona', 'cadena'],
    attempts: 4,
    elapsedMs: 7500,
    completed: true,
  };
  saveRun(storage, run);
  expect(applyBackup(storage, parseBackup(legacyBackup))).toBe(true);
  expect(loadRun(storage, TRANSMISSION, 'reto')).toEqual(run);
});

test('importing the right spring into storage with only the left spring keeps both', () => {
  const storage = createMemoryStorage([['taller-moto:suspension:montaje:v1', '1']]);
  const imported = parseBackup(phase4aBackup);
  const merged = mergeBackup(createBackup(storage), imported);
  const run = {
    ...createRun(SUSPENSION, 'guiado'),
    done: ['resorte_izquierdo', 'resorte_derecho'],
    attempts: 2,
    completed: true,
  };
  expect(merged.suspension.mounted).toBe(3);
  expect(merged.missions.suspension?.runs.guiado).toEqual(run);
  expect(applyBackup(storage, imported)).toBe(true);
  expect(storage.getItem('taller-moto:mision:suspension:run:guiado:v2')).toBe(JSON.stringify(run));
  expect(loadRun(storage, SUSPENSION, 'guiado')).toEqual(run);
});

test('a saved suspension reset excludes its legacy spring from the merged run', () => {
  const storage = createMemoryStorage([['taller-moto:suspension:montaje:v1', '1']]);
  saveRun(storage, createRun(SUSPENSION, 'guiado'));
  const imported = parseBackup(phase4aBackup);
  const merged = mergeBackup(createBackup(storage), imported);
  expect(merged.suspension.mounted).toBe(3);
  expect(merged.missions.suspension?.runs.guiado).toEqual(imported.missions.suspension?.runs.guiado);
  expect(applyBackup(storage, imported)).toBe(true);
  expect(loadRun(storage, SUSPENSION, 'guiado').done).toEqual(['resorte_derecho']);
});

test('the left spring played on in the shell still joins an imported right spring, keeping its time', () => {
  const storage = createMemoryStorage([['taller-moto:suspension:montaje:v1', '1']]);
  // The migrated run after one clock tick in the new mission: same springs, more time.
  saveRun(storage, { ...loadRun(storage, SUSPENSION, 'guiado'), elapsedMs: 1000 });
  expect(applyBackup(storage, parseBackup(phase4aBackup))).toBe(true);
  expect(loadRun(storage, SUSPENSION, 'guiado')).toMatchObject({
    done: ['resorte_izquierdo', 'resorte_derecho'],
    elapsedMs: 1000,
    completed: true,
  });
});

test('joining the springs keeps the attempts and hints both runs spent', () => {
  const storage = createMemoryStorage([['taller-moto:suspension:montaje:v1', '1']]);
  // The left spring undone and placed again in the shell: same springs, two more attempts, a hint.
  const migrated = loadRun(storage, SUSPENSION, 'guiado');
  saveRun(storage, { ...migrated, attempts: migrated.attempts + 2, hints: 1 });
  const imported = parseBackup(phase4aBackup);
  const right = imported.missions.suspension.runs.guiado;
  expect(applyBackup(storage, imported)).toBe(true);
  expect(loadRun(storage, SUSPENSION, 'guiado')).toMatchObject({
    done: ['resorte_izquierdo', 'resorte_derecho'],
    attempts: migrated.attempts + 2 + (right?.attempts ?? 1),
    hints: 1 + (right?.hints ?? 0),
  });
});

test('a refused spring run write leaves the legacy mask alone, so a retry still joins both springs', () => {
  const storage = createMemoryStorage([['taller-moto:suspension:montaje:v1', '1']]);
  saveRun(storage, { ...loadRun(storage, SUSPENSION, 'guiado'), elapsedMs: 1000 });
  const imported = parseBackup(phase4aBackup);
  const failKey = 'taller-moto:mision:suspension:run:guiado:v2';
  const blocked = {
    ...storage,
    setItem(key, value) {
      if (key !== failKey) storage.setItem(key, value);
    },
  };
  expect(applyBackup(blocked, imported)).toBe(false);
  expect(storage.getItem('taller-moto:suspension:montaje:v1')).toBe('1');
  expect(applyBackup(storage, imported)).toBe(true);
  expect(loadRun(storage, SUSPENSION, 'guiado').done).toEqual(['resorte_izquierdo', 'resorte_derecho']);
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

test('the merged backup with all three missions in both modes stays within backupMaxBytes', () => {
  const legacy = parseBackup(legacyBackup);
  const current = parseBackup(backupV2);
  const merged = mergeBackup(current, legacy);
  expect(merged.missions).toEqual(current.missions);
  expect(Object.keys(merged.missions)).toEqual(['rueda', 'transmision', 'suspension', 'ensamblaje']);
  for (const id of ['rueda', 'transmision', 'suspension'])
    expect(Object.keys(merged.missions[id].runs)).toEqual(['guiado', 'reto']);
  expect(Buffer.byteLength(JSON.stringify(merged, null, 2))).toBeLessThanOrEqual(backupMaxBytes);
});

test('the v2 parser rejects invalid runs and records', () => {
  const invalidRun = JSON.parse(backupV2);
  invalidRun.missions.rueda.runs.reto.done = ['seguro'];
  expect(() => parseBackup(JSON.stringify(invalidRun))).toThrow();
  const invalidRecord = JSON.parse(backupV2);
  invalidRecord.missions.rueda.record.scoring = 3;
  expect(() => parseBackup(JSON.stringify(invalidRecord))).toThrow();
  const invalidSuspension = JSON.parse(backupV2);
  invalidSuspension.missions.suspension = null;
  expect(() => parseBackup(JSON.stringify(invalidSuspension))).toThrow();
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

test('a final assembly in progress round-trips through a backup', () => {
  const storage = createMemoryStorage();
  const run = { ...createRun(FINAL_ASSEMBLY, 'reto'), done: ['motor', 'escape'], attempts: 3, hints: 1 };
  saveRun(storage, run);
  const exported = parseBackup(JSON.stringify(createBackup(storage)));
  const other = createMemoryStorage();
  expect(applyBackup(other, exported)).toBe(true);
  expect(loadRun(other, FINAL_ASSEMBLY, 'reto')).toEqual(run);
});

test('the final assembly’s done mark survives a reset and a backup round trip', () => {
  const storage = createMemoryStorage();
  markCompleted(storage, ':ensamblaje');
  saveRun(storage, createRun(FINAL_ASSEMBLY, 'guiado')); // reset after finishing
  const done = summary => summary.find(({ id }) => id === 'ensamblaje').completed;
  expect(done(missionSummary(storage))).toBe(true);
  const other = createMemoryStorage();
  expect(applyBackup(other, parseBackup(JSON.stringify(createBackup(storage))))).toBe(true);
  expect(done(missionSummary(other))).toBe(true);
  // An older local store never clears an imported mark, nor the other way round.
  const merged = mergeBackup(createBackup(createMemoryStorage()), createBackup(storage));
  expect(merged.missions.ensamblaje.completed).toBe(true);
  expect(mergeBackup(createBackup(storage), createBackup(createMemoryStorage())).missions.ensamblaje.completed).toBe(
    true,
  );
});

test('the parser rejects a final assembly done mark that is not a boolean', () => {
  const invalid = JSON.parse(backupV2);
  invalid.missions.ensamblaje = { ...NO_FINAL_ASSEMBLY, completed: 'yes' };
  expect(() => parseBackup(JSON.stringify(invalid))).toThrow();
});

test('the last completed run travels in the backup and the most recent one wins, both ways', () => {
  const older = { version: 2, hints: 2, timeMs: 80_000, at: 1000 };
  const newer = { version: 2, hints: 0, timeMs: 95_000, at: 2000 };
  const store = last => {
    const storage = createMemoryStorage();
    if (last) saveLastRun(storage, 'rueda', last);
    return storage;
  };
  const backup = last => parseBackup(JSON.stringify(createBackup(store(last))));
  for (const [local, imported] of [
    [older, newer],
    [newer, older],
    [null, newer],
    [newer, null],
  ]) {
    const storage = store(local);
    expect(applyBackup(storage, backup(imported))).toBe(true);
    expect(loadLastRun(storage, 'rueda')).toEqual(newer);
    expect(applyBackup(storage, backup(imported))).toBe(true);
    expect(loadLastRun(storage, 'rueda')).toEqual(newer);
  }
});

test('the parser rejects an invalid last run and accepts backups written before it existed', () => {
  const invalid = JSON.parse(backupV2);
  expect(() => parseBackup(JSON.stringify(invalid))).not.toThrow();
  invalid.missions.rueda.last = { version: 2, hints: 0, timeMs: 'fast', at: 1 };
  expect(() => parseBackup(JSON.stringify(invalid))).toThrow();
});
