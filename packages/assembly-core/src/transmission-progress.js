import { transmissionSteps as steps } from './transmission-level.js';

/** @typedef {import('./storage-port.js').StoragePort} StoragePort */
const progressKey = 'taller-moto:transmision:step:v1';
const challengeKey = 'taller-moto:transmision:reto:v1';
const modeKey = 'taller-moto:transmision:modo:v1';

/** @typedef {{step: number, attempts: number, assists: number, hint: boolean}} TransmissionChallenge */
/** @typedef {'guided' | 'challenge'} TransmissionMode */

/** @param {StoragePort} storage */
export function restoreStep(storage) {
  try {
    const value = Number(storage.getItem(progressKey));
    if (validTransmissionStep(value)) return value;
  } catch {
    // Storage is optional.
  }
  return 0;
}

/**
 * @param {StoragePort} storage
 * @param {number} step
 */
export function storeStep(storage, step) {
  try {
    storage.setItem(progressKey, String(step));
  } catch {
    // The level stays playable without storage.
  }
}

/** @param {StoragePort} storage */
export function restoreChallenge(storage) {
  try {
    const state = /** @type {unknown} */ (JSON.parse(storage.getItem(challengeKey) ?? 'null'));
    if (validTransmissionChallenge(state)) return state;
  } catch {
    // Start a fresh challenge if the saved data cannot be read.
  }
  return { step: 0, attempts: 0, assists: 0, hint: false };
}

/**
 * @param {unknown} step
 * @returns {step is number}
 */
export function validTransmissionStep(step) {
  return typeof step === 'number' && Number.isInteger(step) && step >= 0 && step <= steps.length;
}

/**
 * @param {unknown} value
 * @returns {value is TransmissionChallenge}
 */
export function validTransmissionChallenge(value) {
  const state = /** @type {Partial<TransmissionChallenge> | null | undefined} */ (value);
  return Boolean(
    state &&
    validTransmissionStep(state.step) &&
    Number.isSafeInteger(state.attempts) &&
    state.attempts !== undefined &&
    state.attempts >= state.step &&
    Number.isSafeInteger(state.assists) &&
    state.assists !== undefined &&
    state.assists >= 0 &&
    typeof state.hint === 'boolean',
  );
}

/** @param {StoragePort} storage */
export function preferredChallenge(storage) {
  try {
    return storage.getItem(modeKey) === 'challenge';
  } catch {
    return false;
  }
}

/**
 * @param {StoragePort} storage
 * @param {TransmissionChallenge} state
 */
export function storeChallenge(storage, state) {
  try {
    storage.setItem(challengeKey, JSON.stringify(state));
  } catch {
    // The current session remains usable.
  }
}

/**
 * @param {StoragePort} storage
 * @param {TransmissionMode} mode
 */
export function rememberMode(storage, mode) {
  try {
    storage.setItem(modeKey, mode);
  } catch {
    // Keep the selected mode in memory.
  }
}
