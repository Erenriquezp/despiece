/** @typedef {import('./storage-port.js').StoragePort} StoragePort */
const recordKey = 'taller-moto:rueda-delantera:record:v1';

/** @typedef {{attempts: number, assists: number}} RunRecord */

/** @param {StoragePort} storage */
export function readRecord(storage, suffix = '') {
  try {
    const result = /** @type {unknown} */ (JSON.parse(storage.getItem(recordKey + suffix) ?? 'null'));
    if (validRecord(result)) return result;
  } catch {
    // The session can continue when browser storage is unavailable or invalid.
  }
  return null;
}

/**
 * @param {unknown} value
 * @returns {value is RunRecord}
 */
export function validRecord(value) {
  const result = /** @type {Partial<RunRecord> | null | undefined} */ (value);
  return Boolean(
    result &&
    Number.isSafeInteger(result.attempts) &&
    result.attempts !== undefined &&
    result.attempts > 0 &&
    Number.isSafeInteger(result.assists) &&
    result.assists !== undefined &&
    result.assists >= 0,
  );
}

/**
 * @param {RunRecord} result
 * @param {RunRecord | null} record
 */
export function beatsRecord(result, record) {
  if (!record || result.assists !== record.assists) {
    return !record || result.assists < record.assists;
  }
  return result.attempts < record.attempts;
}

/**
 * @param {StoragePort} storage
 * @param {RunRecord | null} result
 */
export function saveRecord(storage, result, suffix = '') {
  try {
    storage.setItem(recordKey + suffix, JSON.stringify(result));
  } catch {
    // The caller still keeps the record in memory for this session.
  }
}
