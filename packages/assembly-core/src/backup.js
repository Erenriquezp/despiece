import { isCompleted, loadProgress, markCompleted, saveProgress, validProgress } from './wheel-progress.js';
import { beatsRecord, readRecord, saveRecord, validRecord } from './records.js';
import { createMemoryStorage } from './storage-port.js';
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
import { FINAL_ASSEMBLY, MISSIONS, SUSPENSION, V2_MISSIONS, WHEEL } from './missions/definitions.js';
import {
  loadLastRun,
  loadMissionRecord,
  loadMode,
  readSavedRun,
  saveLastRun,
  saveMissionRecord,
  saveMode,
  saveRun,
  validLastRun,
  validMissionRecord,
} from './missions/persistence.js';
import { beatsMissionRecord } from './missions/records.js';
import { validRun } from './missions/run.js';

/** @typedef {import('./storage-port.js').StoragePort} StoragePort */
/** @import { LastRun, MissionRecord } from './missions/records.js' */
/** @import { Mode, Run } from './missions/run.js' */
/** @typedef {import('./wheel-progress.js').WheelProgress} WheelProgress */
/** @typedef {import('./records.js').RunRecord} RunRecord */
/** @typedef {import('./transmission-progress.js').TransmissionChallenge} TransmissionChallenge */
/** @typedef {import('./transmission-progress.js').TransmissionMode} TransmissionMode */
/** @typedef {{record: RunRecord | null, completed: boolean}} MissionResult */
/** @typedef {MissionResult & {progress: WheelProgress | null}} WheelEntry */
/** @typedef {MissionResult & {guided: number, challenge: TransmissionChallenge, mode: TransmissionMode}} TransmissionEntry */
/** @typedef {Partial<Record<Mode, Run>>} MissionRuns */
/** `completed` only for missions without a legacy entry to keep it; `last` once a run ended in the shell.
 * @typedef {{runs: MissionRuns, mode: Mode, record: MissionRecord | null, last?: LastRun, completed?: boolean}} MissionEntry */
/**
 * @typedef {{
 *   format: 'taller-moto',
 *   montaje: WheelEntry,
 *   desmontaje: WheelEntry,
 *   transmision: TransmissionEntry,
 *   suspension: {mounted: number, completed: boolean},
 *   evaluation: number,
 * }} LegacyFields
 */
/** @typedef {LegacyFields & {version: 1}} LegacyBackup */
/** @typedef {LegacyFields & {version: 2, missions: Record<string, MissionEntry>}} Backup */

const wheelLevels = /** @type {const} */ ([
  ['montaje', ''],
  ['desmontaje', ':desmontaje'],
]);
const transmission = ':transmision';
/** Missions born in the v2 store: their done mark travels in their own backup entry. */
const ownCompletion = new Set([FINAL_ASSEMBLY.id]);
const modes = /** @type {const} */ (['guiado', 'reto']);
export const backupMaxBytes = 64 * 1024;

/** @param {StoragePort} storage */
export function createBackup(storage) {
  const state = /** @type {Backup} */ ({ format: 'taller-moto', version: 2 });
  for (const [id, suffix] of wheelLevels) {
    const progress = loadProgress(storage, suffix);
    state[id] = {
      progress: progress && wheelProgress(progress),
      ...entryResult({ record: readRecord(storage, suffix), completed: isCompleted(storage, suffix) }),
    };
  }
  state.transmision = {
    guided: restoreStep(storage),
    challenge: transmissionChallenge(restoreChallenge(storage)),
    mode: preferredChallenge(storage) ? 'challenge' : 'guided',
    ...entryResult({ record: readRecord(storage, transmission), completed: isCompleted(storage, transmission) }),
  };
  state.suspension = { mounted: loadSuspension(storage), completed: isCompleted(storage, ':suspension') };
  state.evaluation = evaluationBest(storage);
  state.missions = missionEntries(storage);
  return state;
}

/** @param {StoragePort} storage @returns {Record<string, MissionEntry>} */
function missionEntries(storage) {
  return Object.fromEntries(
    [...V2_MISSIONS].map(id => {
      const def = MISSIONS[id];
      /** @type {MissionRuns} */
      const runs = {};
      for (const mode of modes) {
        const run = readSavedRun(storage, def, mode);
        if (run) runs[mode] = missionRun(run);
      }
      const record = loadMissionRecord(storage, id);
      return [
        id,
        {
          runs,
          mode: loadMode(storage, id),
          record: record && missionRecord(record),
          ...lastRun(loadLastRun(storage, id)),
          ...completion(id, isCompleted(storage, `:${id}`)),
        },
      ];
    }),
  );
}

/** @param {string} id @param {boolean} completed */
const completion = (id, completed) => (ownCompletion.has(id) ? { completed } : {});

/** @param {LastRun | null | undefined} last @returns {{ last?: LastRun }} */
const lastRun = last =>
  last ? { last: { version: last.version, hints: last.hints, timeMs: last.timeMs, at: last.at } } : {};

/** @param {LegacyFields} fields */
function legacyMissions({ montaje, transmision, suspension }) {
  const storage = createMemoryStorage();
  saveProgress(storage, montaje.progress);
  saveRecord(storage, montaje.record);
  storeStep(storage, transmision.guided);
  storeChallenge(storage, transmision.challenge);
  rememberMode(storage, transmision.mode);
  saveRecord(storage, transmision.record, transmission);
  saveSuspension(storage, suspension.mounted);
  return missionEntries(storage);
}

/** @param {string} text */
export function parseBackup(text) {
  let data;
  try {
    data = /** @type {Partial<Record<keyof Backup, unknown>> | null} */ (JSON.parse(text));
  } catch {
    throw new Error('El archivo no contiene un respaldo JSON válido.');
  }
  if (data?.format !== 'taller-moto' || (data.version !== 1 && data.version !== 2)) {
    throw new Error('El archivo no es un respaldo compatible de Despiece.');
  }
  const result = /** @type {Backup} */ ({ format: data.format, version: 2 });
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
  result.transmision = {
    guided: entry.guided,
    challenge: transmissionChallenge(entry.challenge),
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
  const fallbacks = legacyMissions(result);
  result.missions = data.version === 1 ? fallbacks : parseMissionEntries(data.missions, fallbacks);
  return result;
}

/**
 * @param {unknown} value
 * @param {Record<string, MissionEntry>} fallbacks
 * @returns {Record<string, MissionEntry>}
 */
function parseMissionEntries(value, fallbacks) {
  const entries = /** @type {Record<string, Partial<MissionEntry>> | null | undefined} */ (value);
  return Object.fromEntries(
    [...V2_MISSIONS].map(id => {
      const entry = entries?.[id];
      if (entry === undefined && id !== WHEEL.id) return [id, fallbacks[id]];
      if (
        !entry ||
        (entry.mode !== 'guiado' && entry.mode !== 'reto') ||
        (entry.record !== null && !validMissionRecord(entry.record)) ||
        (entry.last !== undefined && !validLastRun(entry.last)) ||
        (entry.completed !== undefined && typeof entry.completed !== 'boolean') ||
        !entry.runs ||
        typeof entry.runs !== 'object' ||
        Array.isArray(entry.runs)
      ) {
        throw new Error('El respaldo contiene datos de misión inválidos.');
      }
      /** @type {MissionRuns} */
      const runs = {};
      for (const mode of modes) {
        const run = entry.runs[mode];
        if (run === undefined) continue;
        if (!validRun(MISSIONS[id], run) || run.mode !== mode) {
          throw new Error('El respaldo contiene una partida de misión inválida.');
        }
        runs[mode] = missionRun(run);
      }
      return [
        id,
        {
          runs,
          mode: entry.mode,
          record: entry.record && missionRecord(entry.record),
          ...lastRun(entry.last),
          ...completion(id, entry.completed ?? false),
        },
      ];
    }),
  );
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

/** @param {TransmissionChallenge} challenge */
function transmissionChallenge({ step, attempts, assists, hint }) {
  return { step, attempts, assists, hint };
}

/** @param {Run} run @returns {Run} */
function missionRun({ version, mission, mode, done, attempts, hints, elapsedMs, completed }) {
  return { version, mission, mode, done, attempts, hints, elapsedMs, completed };
}

/** @param {MissionRecord} record @returns {MissionRecord} */
function missionRecord({ version, hints, attempts, timeMs, scoring }) {
  return { version, hints, attempts, timeMs, scoring };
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
 * @param {Backup | LegacyBackup} imported
 */
export function mergeBackup(local, imported) {
  const merged = /** @type {Backup} */ ({ format: local.format, version: 2 });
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
  const incomingMissions = imported.version === 1 ? legacyMissions(imported) : imported.missions;
  const legacyFallbacks = legacyMissions(merged);
  merged.missions = Object.fromEntries(
    [...V2_MISSIONS].map(id => {
      const entry = mergeMission(local.missions[id], incomingMissions[id], legacyFallbacks[id]);
      const completed =
        Boolean(local.missions[id].completed || incomingMissions[id].completed) ||
        Object.values(entry.runs).some(run => run.completed);
      return [id, { ...entry, ...completion(id, completed) }];
    }),
  );
  // Complementary legacy bitmasks can contribute both springs when both guided runs still hold
  // exactly their mask's springs (time spent in the shell since the migration does not matter).
  const union = legacyFallbacks[SUSPENSION.id].runs.guiado;
  if (
    union &&
    mounted > Math.max(local.suspension.mounted, imported.suspension.mounted) &&
    matchesLegacySuspension(local, local.missions) &&
    matchesLegacySuspension(imported, incomingMissions)
  ) {
    // Each run placed its own spring: their attempts and hints add up; time is the longer one.
    const runs = [local.missions, incomingMissions].map(missions => missions[SUSPENSION.id].runs.guiado);
    /** @param {'attempts' | 'hints'} key */
    const spent = key =>
      Math.max(
        union[key],
        runs.reduce((total, run) => total + (run?.[key] ?? 0), 0),
      );
    merged.missions[SUSPENSION.id].runs.guiado = {
      ...union,
      attempts: spent('attempts'),
      hints: spent('hints'),
      elapsedMs: Math.max(union.elapsedMs, ...runs.map(run => run?.elapsedMs ?? 0)),
    };
  }
  if (Object.values(merged.missions[WHEEL.id].runs).some(run => run.completed)) merged.montaje.completed = true;
  return merged;
}

/** @param {LegacyFields} fields @param {Record<string, MissionEntry>} missions */
function matchesLegacySuspension(fields, missions) {
  /** @param {Run | undefined} run */
  const springs = run => (run ? [...run.done].sort().join() : '');
  return springs(missions[SUSPENSION.id].runs.guiado) === springs(legacyMissions(fields)[SUSPENSION.id].runs.guiado);
}

/** @param {MissionEntry} local @param {MissionEntry} imported @param {MissionEntry} fallback @returns {MissionEntry} */
function mergeMission(local, imported, fallback) {
  /** @type {MissionRuns} */
  const runs = {};
  for (const mode of modes) {
    const current = local.runs[mode];
    const incoming = imported.runs[mode];
    const run = incoming && (!current || incoming.done.length > current.done.length) ? incoming : current;
    const available = run ?? fallback.runs[mode];
    if (available) runs[mode] = available;
  }
  const keepMode = local.mode === 'reto' || Object.keys(local.runs).length > 0;
  const record = imported.record && beatsMissionRecord(imported.record, local.record) ? imported.record : local.record;
  const last = imported.last && imported.last.at > (local.last?.at ?? -1) ? imported.last : local.last;
  return {
    runs,
    mode: keepMode ? local.mode : imported.mode,
    record: record ?? fallback.record,
    ...lastRun(last),
  };
}

/**
 * @param {StoragePort} storage
 * @param {Backup | LegacyBackup} imported
 */
export function applyBackup(storage, imported) {
  const current = createBackup(storage);
  const merged = mergeBackup(current, imported);
  for (const id of V2_MISSIONS) {
    const { runs, mode, record, last, completed } = merged.missions[id];
    saveMode(storage, id, mode);
    if (loadMode(storage, id) !== mode) return false;
    for (const run of Object.values(runs)) {
      saveRun(storage, run);
      // Stop before the legacy fields: a retry merges from the same legacy state again.
      if (JSON.stringify(readSavedRun(storage, MISSIONS[id], run.mode)) !== JSON.stringify(run)) return false;
    }
    if (record) saveMissionRecord(storage, id, record);
    if (last) saveLastRun(storage, id, last);
    if (completed) markCompleted(storage, `:${id}`);
  }
  // Keep the v1 snapshot exportable, including fields the v2 runs do not use.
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
  return JSON.stringify(createBackup(storage)) === JSON.stringify(parseBackup(JSON.stringify(merged)));
}
