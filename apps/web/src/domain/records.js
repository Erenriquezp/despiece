const recordKey = 'taller-moto:rueda-delantera:record:v1';

export function readRecord(suffix = '') {
  try {
    const result = JSON.parse(localStorage.getItem(recordKey + suffix));
    if (validRecord(result)) return result;
  } catch {
    // The session can continue when browser storage is unavailable or invalid.
  }
  return null;
}

export function validRecord(result) {
  return Boolean(result && Number.isSafeInteger(result.attempts) && result.attempts > 0
    && Number.isSafeInteger(result.assists) && result.assists >= 0);
}

export function beatsRecord(result, record) {
  if (!record || result.assists !== record.assists) {
    return !record || result.assists < record.assists;
  }
  return result.attempts < record.attempts;
}

export function saveRecord(result, suffix = '') {
  try {
    localStorage.setItem(recordKey + suffix, JSON.stringify(result));
  } catch {
    // The caller still keeps the record in memory for this session.
  }
}
