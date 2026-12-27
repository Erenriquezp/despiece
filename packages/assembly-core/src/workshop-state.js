import { stages } from './wheel-level.js';
import { isCompleted, loadProgress } from './wheel-progress.js';
import { readRecord } from './records.js';
import { MISSIONS, WHEEL } from './missions/definitions.js';
import { loadLastRun, loadMissionRecord, loadMode, readSavedRun } from './missions/persistence.js';
import { transmissionSteps } from './transmission-level.js';
import { preferredChallenge, restoreChallenge, restoreStep } from './transmission-progress.js';
import { loadSuspension, springCount, springs } from './suspension-level.js';

/** @typedef {import('./storage-port.js').StoragePort} StoragePort */
const modes = /** @type {const} */ (['guiado', 'reto']);
const recentKey = 'taller-moto:ultimo-nivel:v1';
const levels = [
  { id: 'montaje', suffix: '', href: './rueda.html', name: 'Montar', total: stages.length },
  {
    id: 'desmontaje',
    suffix: ':desmontaje',
    href: './rueda.html?nivel=desmontaje',
    name: 'Desmontar',
    total: stages.length,
  },
  {
    id: 'transmision',
    suffix: ':transmision',
    href: './transmision.html',
    name: 'Transmisión',
    total: transmissionSteps.length,
  },
  { id: 'suspension', suffix: ':suspension', href: './suspension.html', name: 'Suspensión', total: springs.length },
];

/**
 * @param {StoragePort} storage
 * @param {string} id
 */
export function rememberLevel(storage, id) {
  if (!levels.some(level => level.id === id)) return;
  try {
    storage.setItem(recentKey, id);
  } catch {
    // The workshop can still link to every level.
  }
}

/** @param {StoragePort} storage */
export function workshopState(storage) {
  let recent;
  try {
    recent = storage.getItem(recentKey);
  } catch {
    recent = null;
  }
  const entries = levels.map(level => {
    const { suffix, total, id } = level;
    if (id === 'suspension') {
      const step = springCount(loadSuspension(storage));
      return { ...level, step, record: null, completed: step === total || isCompleted(storage, suffix) };
    }
    const record = readRecord(storage, suffix);
    const transmission = id === 'transmision';
    const saved = transmission ? null : loadProgress(storage, suffix);
    const challenge = transmission ? preferredChallenge(storage) : Boolean(saved?.challenge);
    const guidedStep = transmission ? restoreStep(storage) : null;
    const challengeStep = transmission ? restoreChallenge(storage).step : null;
    const step = transmission ? (challenge ? challengeStep : guidedStep) : (saved?.step ?? 0);
    const completed =
      isCompleted(storage, suffix) ||
      Boolean(record) ||
      step === total ||
      guidedStep === total ||
      challengeStep === total;
    return { ...level, record, challenge, step, completed, guidedStep, challengeStep };
  });
  const resume =
    entries.find(level => level.id === recent) ??
    entries.find(level => level.step !== null && level.step > 0 && level.step < level.total) ??
    entries.find(level => !level.completed) ??
    entries[0];
  return { levels: entries, resume, finished: entries.filter(level => level.completed).length };
}

/**
 * How far the run the visitor would resume has got: placed moves in their preferred mode.
 * @param {StoragePort} storage @param {string} id
 */
function savedStep(storage, id) {
  return readSavedRun(storage, MISSIONS[id], loadMode(storage, id))?.done.length ?? 0;
}

/**
 * Every mission with its completion, best record and, while unfinished, the moves already placed.
 * @param {StoragePort} storage
 */
export function missionSummary(storage) {
  const { levels: entries } = workshopState(storage);
  return Object.keys(MISSIONS).map(id => {
    const legacyId = id === WHEEL.id ? 'montaje' : id;
    const record = loadMissionRecord(storage, id);
    // A completed run counts even when storage refused the record or the completion mark.
    const completed =
      Boolean(record) ||
      isCompleted(storage, id === WHEEL.id ? '' : `:${id}`) ||
      entries.some(entry => entry.id === legacyId && entry.completed) ||
      modes.some(mode => readSavedRun(storage, MISSIONS[id], mode)?.completed);
    return { id, completed, record, step: completed ? 0 : savedStep(storage, id) };
  });
}

/**
 * The showroom's summary: every mission with the hints and time of its last completed run. Runs
 * finished before that was stored fall back to the saved run, then to the record; an unknown time
 * (a completion from the old pages) is null.
 * @param {StoragePort} storage
 */
export function showroomSummary(storage) {
  return missionSummary(storage).map(({ id, completed, record }) => {
    const { title } = MISSIONS[id];
    if (!completed) return { id, title, completed, hints: null, timeMs: null };
    const finished = modes.map(mode => readSavedRun(storage, MISSIONS[id], mode)).find(run => run?.completed);
    const run = finished && { hints: finished.hints, timeMs: finished.elapsedMs };
    const last = loadLastRun(storage, id) ?? run ?? record;
    return { id, title, completed, hints: last?.hints ?? null, timeMs: last?.timeMs || null };
  });
}
