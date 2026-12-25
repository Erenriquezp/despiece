import { readRecord } from '../records.js';
import { hasSpring, loadSuspension } from '../suspension-level.js';
import { preferredChallenge, restoreChallenge, restoreStep } from '../transmission-progress.js';
import { loadProgress } from '../wheel-progress.js';
import { MISSIONS, SUSPENSION, TRANSMISSION, V2_MISSIONS, WHEEL } from './definitions.js';
import { fromLegacyRecord } from './records.js';
import { createRun, validRun } from './run.js';

/** @import { StoragePort } from '../storage-port.js' */
/** @import { MissionDef } from './mission.js' */
/** @import { LastRun, MissionRecord } from './records.js' */
/** @import { Mode, Run } from './run.js' */

/** @param {string} id @param {string} field */
const missionKey = (id, field) => `taller-moto:mision:${id}:${field}:v2`;

/** @param {StoragePort} storage @param {string} id @returns {Mode} */
export function loadMode(storage, id) {
  if (V2_MISSIONS.has(id)) {
    try {
      const saved = storage.getItem(missionKey(id, 'modo'));
      if (saved === 'guiado' || saved === 'reto') return saved;
    } catch {
      return 'guiado';
    }
  }
  if (id === WHEEL.id && loadProgress(storage)?.challenge) return 'reto';
  if (id === TRANSMISSION.id && preferredChallenge(storage)) return 'reto';
  return 'guiado';
}

/** @param {StoragePort} storage @param {string} id @param {Mode} mode */
export function saveMode(storage, id, mode) {
  if (V2_MISSIONS.has(id)) write(storage, missionKey(id, 'modo'), mode);
}

/** @param {StoragePort} storage @param {string} key @param {string} value */
function write(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // The current session remains usable when storage is unavailable.
  }
}

/**
 * @param {StoragePort} storage
 * @param {MissionDef} def
 * @param {Mode} mode
 * @returns {Run | null}
 */
export function migrateLegacyRun(storage, def, mode) {
  const run = createRun(def, mode);
  switch (def.id) {
    case WHEEL.id: {
      const saved = loadProgress(storage);
      if (!saved || mode !== (saved.challenge ? 'reto' : 'guiado')) return null;
      run.done = def.moves.slice(0, saved.step).map(({ id }) => id);
      run.attempts = saved.attempts;
      run.hints = saved.assisted;
      break;
    }
    case TRANSMISSION.id: {
      const { step, attempts, assists } =
        mode === 'reto' ? restoreChallenge(storage) : { step: restoreStep(storage), attempts: 0, assists: 0 };
      if (step === 0 && attempts === 0 && assists === 0) return null;
      run.done = def.moves.slice(0, step).map(({ id }) => id);
      run.attempts = mode === 'guiado' ? step : attempts;
      run.hints = assists;
      break;
    }
    case SUSPENSION.id: {
      if (mode !== 'guiado') return null;
      const mounted = loadSuspension(storage);
      if (mounted === 0) return null;
      run.done = def.moves.filter((_, side) => hasSpring(mounted, side)).map(({ id }) => id);
      run.attempts = run.done.length;
      break;
    }
    default:
      return null;
  }
  run.completed = run.done.length === def.moves.length;
  return run;
}

/**
 * Omit absent runs from backups while keeping explicit resets and blocking stale legacy fallbacks.
 * @param {StoragePort} storage
 * @param {MissionDef} def
 * @param {Mode} mode
 * @returns {Run | null}
 */
export function readSavedRun(storage, def, mode) {
  if (V2_MISSIONS.has(def.id)) {
    let saved;
    try {
      saved = storage.getItem(missionKey(def.id, `run:${mode}`));
    } catch {
      return null;
    }
    if (saved !== null) {
      try {
        const run = /** @type {unknown} */ (JSON.parse(saved));
        if (validRun(def, run) && run.mode === mode) return run;
      } catch {
        // A corrupt v2 save starts fresh instead of resuming older legacy progress.
      }
      return createRun(def, mode);
    }
  }
  return migrateLegacyRun(storage, def, mode);
}

/** @param {StoragePort} storage @param {MissionDef} def @param {Mode} mode @returns {Run} */
export function loadRun(storage, def, mode) {
  return readSavedRun(storage, def, mode) ?? createRun(def, mode);
}

/** @param {StoragePort} storage @param {Run} run */
export function saveRun(storage, run) {
  if (V2_MISSIONS.has(run.mission) && validRun(MISSIONS[run.mission], run)) {
    write(storage, missionKey(run.mission, `run:${run.mode}`), JSON.stringify(run));
  }
}

/** @param {unknown} value @returns {value is MissionRecord} */
export function validMissionRecord(value) {
  if (!value || typeof value !== 'object') return false;
  const { version, hints, attempts, timeMs, scoring } = /** @type {Partial<MissionRecord>} */ (value);
  return (
    version === 2 &&
    typeof hints === 'number' &&
    Number.isSafeInteger(hints) &&
    hints >= 0 &&
    typeof attempts === 'number' &&
    Number.isSafeInteger(attempts) &&
    attempts >= 0 &&
    (timeMs === null || (typeof timeMs === 'number' && Number.isFinite(timeMs) && timeMs >= 0)) &&
    (scoring === 1 || scoring === 2)
  );
}

/** @param {StoragePort} storage @param {string} id @returns {MissionRecord | null} */
export function loadMissionRecord(storage, id) {
  if (!Object.hasOwn(MISSIONS, id)) return null;
  if (V2_MISSIONS.has(id)) {
    try {
      const record = /** @type {unknown} */ (JSON.parse(storage.getItem(missionKey(id, 'record')) ?? 'null'));
      if (validMissionRecord(record)) return record;
    } catch {
      // The legacy record is still available as a fallback.
    }
  }
  const record = readRecord(storage, id === WHEEL.id ? '' : `:${id}`);
  return record ? fromLegacyRecord(record) : null;
}

/** @param {StoragePort} storage @param {string} id @param {MissionRecord} record */
export function saveMissionRecord(storage, id, record) {
  if (V2_MISSIONS.has(id) && validMissionRecord(record)) {
    write(storage, missionKey(id, 'record'), JSON.stringify(record));
  }
}

/** @param {unknown} value @returns {value is LastRun} */
export function validLastRun(value) {
  if (!value || typeof value !== 'object') return false;
  const { version, hints, timeMs, at } = /** @type {Partial<LastRun>} */ (value);
  /** @param {unknown} number */
  const amount = number => typeof number === 'number' && Number.isFinite(number) && number >= 0;
  return version === 2 && Number.isSafeInteger(hints) && amount(hints) && amount(timeMs) && amount(at);
}

/** @param {StoragePort} storage @param {string} id @returns {LastRun | null} */
export function loadLastRun(storage, id) {
  if (!V2_MISSIONS.has(id)) return null;
  try {
    const last = /** @type {unknown} */ (JSON.parse(storage.getItem(missionKey(id, 'ultima')) ?? 'null'));
    return validLastRun(last) ? last : null;
  } catch {
    return null;
  }
}

/** @param {StoragePort} storage @param {string} id @param {LastRun} last */
export function saveLastRun(storage, id, last) {
  if (V2_MISSIONS.has(id) && validLastRun(last)) write(storage, missionKey(id, 'ultima'), JSON.stringify(last));
}
