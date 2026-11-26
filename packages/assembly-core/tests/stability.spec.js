import { expect, test } from 'vitest';
import {
  stages,
  removalStages,
  partOffset,
  snapThreshold,
  checkPlacement,
  transmissionSteps,
  installSpring,
  suspensionComplete,
  springCount,
  validProgress,
  loadProgress,
  saveProgress,
  createBackup,
  parseBackup,
  mergeBackup,
  applyBackup,
  createMemoryStorage,
} from '@taller-moto/assembly-core';

const progress = (step = 0, amount = 0) => ({
  step,
  amount,
  attempts: step,
  assisted: 0,
  challenge: false,
  hints: true,
});

test('existing wheel sequence reaches the resting pose and reverses for removal', () => {
  expect(removalStages.map(stage => stage.id)).toEqual(stages.map(stage => stage.id).reverse());
  for (const id of ['neumatico', 'rin', 'eje', 'separador_izquierdo', 'separador_derecho', 'seguro']) {
    expect(partOffset(id, stages.length).every(value => value === 0)).toBe(true);
  }
  expect(partOffset('rin', 0).some(value => value !== 0)).toBe(true);
});

test('transmission advances only on the current component', () => {
  let step = 0;
  expect(checkPlacement(step, 'cadena')).toBe(0);
  for (const part of transmissionSteps) step = checkPlacement(step, part.id);
  expect(step).toBe(transmissionSteps.length);
  expect(checkPlacement(step, 'pinon')).toBe(step);
});

test('springs accept either order, reject the wrong anchor and do not count twice', () => {
  expect(installSpring(0, 0, 1)).toBe(0);
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    let mounted = 0;
    for (const side of order) mounted = installSpring(mounted, side, side);
    expect(mounted).toBe(suspensionComplete);
    expect(springCount(installSpring(mounted, 0, 0))).toBe(2);
  }
});

test('wheel saves reject invalid boundaries and corrupted storage', () => {
  const storage = createMemoryStorage();
  expect(validProgress(progress(stages.length))).toBe(true);
  for (const invalid of [
    progress(-1),
    progress(0, snapThreshold),
    progress(0, NaN),
    progress(stages.length, 0.1),
    { ...progress(2), attempts: 1 },
  ]) {
    expect(validProgress(invalid)).toBe(false);
  }
  saveProgress(storage, progress(2, 0.3));
  expect(loadProgress(storage)).toStrictEqual(progress(2, 0.3));
  storage.setItem('taller-moto:rueda-delantera:progress:v1', '{broken');
  expect(loadProgress(storage)).toBeNull();
  const blocked = {
    ...storage,
    getItem() {
      throw new Error('Storage blocked');
    },
  };
  expect(loadProgress(blocked)).toBeNull();
});

test('backup round trip restores progress without losing better local results', () => {
  const storage = createMemoryStorage();
  const local = createBackup(storage);
  local.montaje.progress = progress(3);
  local.montaje.record = { attempts: 7, assists: 0 };
  local.suspension.mounted = 1;
  const incoming = structuredClone(local);
  incoming.montaje.progress = progress(1);
  incoming.montaje.record = { attempts: 6, assists: 1 };
  incoming.suspension.mounted = 2;
  const merged = mergeBackup(local, incoming);
  expect(merged.montaje).toStrictEqual(local.montaje);
  expect(merged.suspension).toStrictEqual({ mounted: 3, completed: true });
  applyBackup(storage, parseBackup(JSON.stringify(merged)));
  expect(createBackup(storage)).toStrictEqual(merged);
});

test('backup parser rejects unsupported versions and invalid assembly state', () => {
  const storage = createMemoryStorage();
  const backup = createBackup(storage);
  expect(() => parseBackup('{')).toThrow();
  expect(() => parseBackup(JSON.stringify({ ...backup, version: 2 }))).toThrow();
  backup.transmision.guided = 99;
  expect(() => parseBackup(JSON.stringify(backup))).toThrow();
});
