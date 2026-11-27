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
