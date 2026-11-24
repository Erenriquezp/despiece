import test from 'node:test';
import assert from 'node:assert/strict';
import { stages, removalStages, partOffset, snapThreshold } from '../src/domain/wheel-level.js';
import { checkPlacement, transmissionSteps } from '../src/domain/transmission-level.js';
import { installSpring, suspensionComplete, springCount } from '../src/domain/suspension-level.js';
import { validProgress, loadProgress, saveProgress } from '../src/domain/wheel-progress.js';
import { createBackup, parseBackup, mergeBackup, applyBackup } from '../src/domain/backup.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

const progress = (step = 0, amount = 0) => ({
  step, amount, attempts: step, assisted: 0, challenge: false, hints: true,
});

test('existing wheel sequence reaches the resting pose and reverses for removal', () => {
  assert.deepEqual(removalStages.map(stage => stage.id), stages.map(stage => stage.id).reverse());
  for (const id of ['neumatico', 'rin', 'eje', 'separador_izquierdo', 'separador_derecho', 'seguro']) {
    assert.ok(partOffset(id, stages.length).every(value => value === 0));
  }
  assert.ok(partOffset('rin', 0).some(value => value !== 0));
});

test('transmission advances only on the current component', () => {
  let step = 0;
  assert.equal(checkPlacement(step, 'cadena'), 0);
  for (const part of transmissionSteps) step = checkPlacement(step, part.id);
  assert.equal(step, transmissionSteps.length);
  assert.equal(checkPlacement(step, 'pinon'), step);
});

test('springs accept either order, reject the wrong anchor and do not count twice', () => {
  assert.equal(installSpring(0, 0, 1), 0);
  for (const order of [[0, 1], [1, 0]]) {
    let mounted = 0;
    for (const side of order) mounted = installSpring(mounted, side, side);
    assert.equal(mounted, suspensionComplete);
    assert.equal(springCount(installSpring(mounted, 0, 0)), 2);
  }
});

test('wheel saves reject invalid boundaries and corrupted storage', () => {
  assert.equal(validProgress(progress(stages.length)), true);
  for (const invalid of [progress(-1), progress(0, snapThreshold), progress(0, NaN), progress(stages.length, .1), { ...progress(2), attempts: 1 }]) {
    assert.equal(validProgress(invalid), false);
  }
  const previous = globalThis.localStorage;
  try {
    globalThis.localStorage = memoryStorage();
    saveProgress(progress(2, .3));
    assert.deepEqual(loadProgress(), progress(2, .3));
    globalThis.localStorage.getItem = () => '{broken';
    assert.equal(loadProgress(), null);
    globalThis.localStorage.getItem = () => { throw new Error('Storage blocked'); };
    assert.equal(loadProgress(), null);
  } finally {
    globalThis.localStorage = previous;
  }
});

test('backup round trip restores progress without losing better local results', () => {
  const previous = globalThis.localStorage;
  try {
    globalThis.localStorage = memoryStorage();
    const local = createBackup();
    local.montaje.progress = progress(3);
    local.montaje.record = { attempts: 7, assists: 0 };
    local.suspension.mounted = 1;
    const incoming = structuredClone(local);
    incoming.montaje.progress = progress(1);
    incoming.montaje.record = { attempts: 6, assists: 1 };
    incoming.suspension.mounted = 2;
    const merged = mergeBackup(local, incoming);
    assert.deepEqual(merged.montaje, local.montaje);
    assert.deepEqual(merged.suspension, { mounted: 3, completed: true });
    applyBackup(parseBackup(JSON.stringify(merged)));
    assert.deepEqual(createBackup(), merged);
  } finally {
    globalThis.localStorage = previous;
  }
});

test('backup parser rejects unsupported versions and invalid assembly state', () => {
  const previous = globalThis.localStorage;
  try {
    globalThis.localStorage = memoryStorage();
    const backup = createBackup();
    assert.throws(() => parseBackup('{'));
    assert.throws(() => parseBackup(JSON.stringify({ ...backup, version: 2 })));
    backup.transmision.guided = 99;
    assert.throws(() => parseBackup(JSON.stringify(backup)));
  } finally {
    globalThis.localStorage = previous;
  }
});
