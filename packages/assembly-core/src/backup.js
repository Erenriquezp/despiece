import { isCompleted, loadProgress, markCompleted, saveProgress, validProgress } from './wheel-progress.js';
import { beatsRecord, readRecord, saveRecord, validRecord } from './records.js';
import { stages } from './wheel-level.js';
import { loadSuspension, saveSuspension, suspensionComplete, validSuspension } from './suspension-level.js';
import { evaluationBest, saveEvaluationBest, validEvaluationScore } from './evaluation-data.js';
import {
  preferredChallenge,
  rememberMode,
  restoreChallenge,
  restoreStep,
  storeChallenge,
  storeStep,
  validTransmissionChallenge,
  validTransmissionStep,
} from './transmission-progress.js';

/** @typedef {import('./storage-port.js').StoragePort} StoragePort */
/** @typedef {import('./wheel-progress.js').WheelProgress} WheelProgress */
/** @typedef {import('./records.js').RunRecord} RunRecord */
/** @typedef {import('./transmission-progress.js').TransmissionChallenge} TransmissionChallenge */
/** @typedef {import('./transmission-progress.js').TransmissionMode} TransmissionMode */
/** @typedef {{record: RunRecord | null, completed: boolean}} MissionResult */
/** @typedef {MissionResult & {progress: WheelProgress | null}} WheelEntry */
/** @typedef {MissionResult & {guided: number, challenge: TransmissionChallenge, mode: TransmissionMode}} TransmissionEntry */
/**
 * @typedef {{
 *   format: 'taller-moto',
 *   version: 1,
 *   montaje: WheelEntry,
 *   desmontaje: WheelEntry,
 *   transmision: TransmissionEntry,
 *   suspension: {mounted: number, completed: boolean},
 *   evaluation: number,
 * }} Backup
 */

const wheelLevels = /** @type {const} */ ([
  ['montaje', ''],
  ['desmontaje', ':desmontaje'],
]);
const transmission = ':transmision';
export const backupMaxBytes = 64 * 1024;

/** @param {StoragePort} storage */
export function createBackup(storage) {
  const state = /** @type {Backup} */ ({ format: 'taller-moto', version: 1 });
  for (const [id, suffix] of wheelLevels) {
    state[id] = {
      progress: loadProgress(storage, suffix),
      record: readRecord(storage, suffix),
      completed: isCompleted(storage, suffix),
    };
  }
  state.transmision = {
    guided: restoreStep(storage),
    challenge: restoreChallenge(storage),
    mode: preferredChallenge(storage) ? 'challenge' : 'guided',
    record: readRecord(storage, transmission),
    completed: isCompleted(storage, transmission),
  };
  state.suspension = { mounted: loadSuspension(storage), completed: isCompleted(storage, ':suspension') };
  state.evaluation = evaluationBest(storage);
  return state;
}

/** @param {string} text */
export function parseBackup(text) {
  let data;
  try {
    data = /** @type {Partial<Record<keyof Backup, unknown>> | null} */ (JSON.parse(text));
  } catch {
    throw new Error('El archivo no contiene un respaldo JSON válido.');
  }
  if (data?.format !== 'taller-moto' || data.version !== 1) {
    throw new Error('El archivo no es un respaldo compatible de Taller Moto.');
  }
  const result = /** @type {Backup} */ ({ format: data.format, version: data.version });
  for (const [id] of wheelLevels) {
    const entry = /** @type {{progress?: unknown} | null | undefined} */ (data[id]);
    if (!validEntry(entry) || (entry.progress !== null && !validProgress(entry.progress))) {
      throw new Error('El respaldo contiene una partida de rueda inválida.');
    }
    result[id] = { progress: entry.progress && wheelProgress(entry.progress), ...entryResult(entry) };
  }
  const entry = /** @type {{guided?: unknown, challenge?: unknown, mode?: unknown} | null | undefined} */ (
    data.transmision
  );
  if (
    !validEntry(entry) ||
    !validTransmissionStep(entry.guided) ||
    !validTransmissionChallenge(entry.challenge) ||
    (entry.mode !== 'guided' && entry.mode !== 'challenge')
  ) {
    throw new Error('El respaldo contiene una partida de transmisión inválida.');
  }
  const { step, attempts, assists, hint } = entry.challenge;
  result.transmision = {
    guided: entry.guided,
    challenge: { step, attempts, assists, hint },
    mode: entry.mode,
    ...entryResult(entry),
  };
  const suspension =
    data.suspension === undefined
      ? { mounted: 0, completed: false }
      : /** @type {{mounted?: unknown, completed?: unknown} | null} */ (data.suspension);
  if (!suspension || !validSuspension(suspension.mounted) || typeof suspension.completed !== 'boolean') {
    throw new Error('El respaldo contiene una partida de suspensión inválida.');
  }
  result.suspension = { mounted: suspension.mounted, completed: suspension.completed };
  const evaluation = data.evaluation === undefined ? 0 : data.evaluation;
  if (!validEvaluationScore(evaluation)) throw new Error('El respaldo contiene una puntuación inválida.');
  result.evaluation = evaluation;
  return result;
}

/**
 * @param {unknown} value
 * @returns {value is MissionResult}
 */
function validEntry(value) {
  const entry = /** @type {{record?: unknown, completed?: unknown} | null | undefined} */ (value);
  return Boolean(entry && typeof entry.completed === 'boolean' && (entry.record === null || validRecord(entry.record)));
}

/** @param {MissionResult} entry */
function entryResult({ record, completed }) {
  return { record: record ? { attempts: record.attempts, assists: record.assists } : null, completed };
}

/** @param {WheelProgress} progress */
function wheelProgress({ step, amount, challenge, hints, attempts, assisted }) {
  return { step, amount, challenge, hints, attempts, assisted };
}

/**
 * @param {MissionResult} local
 * @param {MissionResult} imported
 */
function mergeResults(local, imported) {
  const better = imported.record && beatsRecord(imported.record, local.record);
  return {
    record: better ? imported.record : local.record,
    completed: local.completed || imported.completed,
  };
}

/**
 * @param {Backup} local
 * @param {Backup} imported
 */
export function mergeBackup(local, imported) {
  const merged = /** @type {Backup} */ ({ format: local.format, version: local.version });
  for (const [id] of wheelLevels) {
    const current = local[id];
    const incoming = imported[id];
    /** @param {WheelProgress | null} progress */
    const travelled = progress => (progress ? progress.step + progress.amount : -1);
    const progress = travelled(incoming.progress) > travelled(current.progress) ? incoming.progress : current.progress;
    merged[id] = { progress, ...mergeResults(current, incoming) };
    if (progress?.step === stages.length) merged[id].completed = true;
  }
  const current = local.transmision;
  const incoming = imported.transmision;
  const hasLocalRun = current.guided > 0 || current.challenge.attempts > 0 || current.challenge.assists > 0;
  merged.transmision = {
    guided: Math.max(current.guided, incoming.guided),
    challenge:
      incoming.challenge.step > current.challenge.step || !hasLocalRun ? incoming.challenge : current.challenge,
    mode: hasLocalRun ? current.mode : incoming.mode,
    ...mergeResults(current, incoming),
  };
  const mounted = local.suspension.mounted | imported.suspension.mounted;
  merged.suspension = {
    mounted,
    completed: local.suspension.completed || imported.suspension.completed || mounted === suspensionComplete,
  };
  merged.evaluation = Math.max(local.evaluation, imported.evaluation);
  return merged;
}

/**
 * @param {StoragePort} storage
 * @param {Backup} imported
 */
export function applyBackup(storage, imported) {
  const current = createBackup(storage);
  const merged = mergeBackup(current, imported);
  for (const [id, suffix] of wheelLevels) {
    const entry = merged[id];
    if (entry.progress !== current[id].progress) saveProgress(storage, entry.progress, suffix);
    if (entry.record !== current[id].record) saveRecord(storage, entry.record, suffix);
    if (entry.completed && !current[id].completed) markCompleted(storage, suffix);
  }
  const entry = merged.transmision;
  const before = current.transmision;
  if (entry.guided !== before.guided) storeStep(storage, entry.guided);
  if (entry.challenge !== before.challenge) storeChallenge(storage, entry.challenge);
  if (entry.mode !== before.mode) rememberMode(storage, entry.mode);
  if (entry.record !== before.record) saveRecord(storage, entry.record, transmission);
  if (entry.completed && !before.completed) markCompleted(storage, transmission);
  if (merged.suspension.mounted !== current.suspension.mounted) saveSuspension(storage, merged.suspension.mounted);
  if (merged.suspension.completed && !current.suspension.completed) markCompleted(storage, ':suspension');
  if (merged.evaluation > current.evaluation) saveEvaluationBest(storage, merged.evaluation);
  /** @param {Backup} state */
  const normalize = state => JSON.stringify(parseBackup(JSON.stringify(state)));
  if (normalize(createBackup(storage)) !== normalize(merged)) {
    throw new Error('El navegador no guardó todos los cambios. Puedes volver a intentar la importación.');
  }
}
