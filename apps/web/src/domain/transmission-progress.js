import { transmissionSteps as steps } from './transmission-level.js';

const progressKey = 'taller-moto:transmision:step:v1';
const challengeKey = 'taller-moto:transmision:reto:v1';
const modeKey = 'taller-moto:transmision:modo:v1';

export function restoreStep() {
  try {
    const value = Number(localStorage.getItem(progressKey));
    if (validTransmissionStep(value)) return value;
  } catch {
    // Storage is optional.
  }
  return 0;
}

export function storeStep(step) {
  try {
    localStorage.setItem(progressKey, String(step));
  } catch {
    // The level stays playable without storage.
  }
}

export function restoreChallenge() {
  try {
    const state = JSON.parse(localStorage.getItem(challengeKey));
    if (validTransmissionChallenge(state)) return state;
  } catch {
    // Start a fresh challenge if the saved data cannot be read.
  }
  return { step: 0, attempts: 0, assists: 0, hint: false };
}

export function validTransmissionStep(step) {
  return Number.isInteger(step) && step >= 0 && step <= steps.length;
}

export function validTransmissionChallenge(state) {
  return Boolean(state && validTransmissionStep(state.step)
    && Number.isSafeInteger(state.attempts) && state.attempts >= state.step
    && Number.isSafeInteger(state.assists) && state.assists >= 0
    && typeof state.hint === 'boolean');
}

export function preferredChallenge() {
  try {
    return localStorage.getItem(modeKey) === 'challenge';
  } catch {
    return false;
  }
}

export function storeChallenge(state) {
  try {
    localStorage.setItem(challengeKey, JSON.stringify(state));
  } catch {
    // The current session remains usable.
  }
}

export function rememberMode(mode) {
  try {
    localStorage.setItem(modeKey, mode);
  } catch {
    // Keep the selected mode in memory.
  }
}
