// Evaluate piecewise-linear explode paths ([t, dx, dy, dz] keys, offsets in metres from the
// assembled pose). Runs every frame for every part, so nothing here allocates.

/** @typedef {import('./hero-catalog.js').HeroCatalog} HeroCatalog */
/** @typedef {import('./hero-catalog.js').PathKey} PathKey */

/**
 * Write the offset of `path` at explode time `t` (clamped to [0, 1]) into out[offset … offset + 2].
 * @param {PathKey[]} path
 * @param {number} t
 * @param {Float32Array} out
 * @param {number} [offset]
 */
export function offsetAt(path, t, out, offset = 0) {
  const last = path.length - 1;
  let key;
  if (!(t > path[0][0])) key = path[0];
  else if (t >= path[last][0]) key = path[last];
  if (key) {
    out[offset] = key[1];
    out[offset + 1] = key[2];
    out[offset + 2] = key[3];
    return;
  }
  // Binary search for the segment [low, low + 1] that contains t.
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (path[mid][0] <= t) low = mid;
    else high = mid;
  }
  const a = path[low];
  const b = path[high];
  const f = (t - a[0]) / (b[0] - a[0]);
  out[offset] = a[1] + (b[1] - a[1]) * f;
  out[offset + 1] = a[2] + (b[2] - a[2]) * f;
  out[offset + 2] = a[3] + (b[3] - a[3]) * f;
}

/**
 * Fill `out` with one [dx, dy, dz, 0] texel per part, in part-index order.
 * @param {HeroCatalog} catalog
 * @param {number} t
 * @param {Float32Array} out  length ≥ 4 × parts
 */
export function writeExplodeOffsets(catalog, t, out) {
  const parts = catalog.byIndex;
  for (let i = 0; i < parts.length; i++) {
    offsetAt(parts[i].path, t, out, i * 4);
    out[i * 4 + 3] = 0;
  }
}

/**
 * For each part (by index), the first explode time at which its offset exceeds `epsilon` metres;
 * Infinity for parts that never move that far. Paths are piecewise linear, so the crossing is exact.
 * @param {HeroCatalog} catalog
 * @param {number} [epsilon]
 */
export function departureTimes(catalog, epsilon = 0.001) {
  const out = new Float32Array(catalog.byIndex.length).fill(Infinity);
  catalog.byIndex.forEach((part, index) => {
    const path = part.path;
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1];
      const b = path[k];
      const lengthB = Math.hypot(b[1], b[2], b[3]);
      if (lengthB <= epsilon) continue;
      // |a + (b − a)·f| = epsilon, solved for f in [0, 1] (a is within epsilon here).
      const d = [b[1] - a[1], b[2] - a[2], b[3] - a[3]];
      const qa = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
      const qb = 2 * (a[1] * d[0] + a[2] * d[1] + a[3] * d[2]);
      const qc = a[1] ** 2 + a[2] ** 2 + a[3] ** 2 - epsilon ** 2;
      const f = (-qb + Math.sqrt(Math.max(qb * qb - 4 * qa * qc, 0))) / (2 * qa);
      out[index] = a[0] + (b[0] - a[0]) * Math.min(Math.max(f, 0), 1);
      return;
    }
  });
  return out;
}

/**
 * Number of parts already departed at explode time t.
 * @param {Float32Array} sortedDepartures  ascending (Infinity last)
 * @param {number} t
 */
export function separatedCount(sortedDepartures, t) {
  let low = 0;
  let high = sortedDepartures.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sortedDepartures[mid] <= t) low = mid + 1;
    else high = mid;
  }
  return low;
}
