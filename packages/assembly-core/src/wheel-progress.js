import { snapThreshold, stages } from './wheel-level.js';

/** @typedef {import('./storage-port.js').StoragePort} StoragePort */
const key = 'taller-moto:rueda-delantera:progress:v1';
const completionKey = 'taller-moto:rueda-delantera:completed:v1';

/** @typedef {{step: number, amount: number, challenge: boolean, hints: boolean, attempts: number, assisted: number}} WheelProgress */

/** @param {StoragePort} storage */
export function isCompleted(storage, suffix = '') {
  try {
    if (storage.getItem(completionKey + suffix) === '1') return true;
  } catch {
    return false;
  }
  return loadProgress(storage, suffix)?.step === stages.length;
}

/** @param {StoragePort} storage */
export function markCompleted(storage, suffix = '') {
  try {
    storage.setItem(completionKey + suffix, '1');
  } catch {
    // Completion can still be shown in the current session.
  }
}

/** @param {StoragePort} storage */
export function loadProgress(storage, suffix = '') {
  try {
    const saved = /** @type {unknown} */ (JSON.parse(storage.getItem(key + suffix) ?? 'null'));
    if (validProgress(saved)) return saved;
  } catch {
    // An invalid save or unavailable storage leaves the game at its defaults.
  }
  return null;
}

/**
 * @param {unknown} value
 * @returns {value is WheelProgress}
 */
export function validProgress(value) {
  const saved = /** @type {Partial<WheelProgress> | null | undefined} */ (value);
  return Boolean(
    saved &&
    Number.isInteger(saved.step) &&
    saved.step !== undefined &&
    saved.step >= 0 &&
    saved.step <= stages.length &&
    Number.isFinite(saved.amount) &&
    saved.amount !== undefined &&
    saved.amount >= 0 &&
    saved.amount < snapThreshold &&
    (saved.step < stages.length || saved.amount === 0) &&
    typeof saved.challenge === 'boolean' &&
    typeof saved.hints === 'boolean' &&
    Number.isSafeInteger(saved.attempts) &&
    saved.attempts !== undefined &&
    saved.attempts >= saved.step &&
    Number.isSafeInteger(saved.assisted) &&
    saved.assisted !== undefined &&
    saved.assisted >= 0,
  );
}

/**
 * @param {StoragePort} storage
 * @param {WheelProgress | null} progress
 */
export function saveProgress(storage, progress, suffix = '') {
  try {
    storage.setItem(key + suffix, JSON.stringify(progress));
  } catch {
    // The game stays playable when storage is unavailable.
  }
}
