// Camera framing for the hero at any explode amount and screen aspect. Pure: bounds are
// [minX, minY, minZ, maxX, maxY, maxZ] in hero-root metres. Spec: experience-shell design §4–5.
import { offsetAt } from './explode-path.js';

/** @typedef {import('./hero-catalog.js').HeroCatalog} HeroCatalog */
/** @typedef {import('./hero-catalog.js').HeroPart} HeroPart */
/** @typedef {ArrayLike<number> & { [index: number]: number }} Box6 */

/** @param {Box6} out */
const empty = out => {
  out[0] = out[1] = out[2] = Infinity;
  out[3] = out[4] = out[5] = -Infinity;
};

/**
 * Union of the given parts' bounds, each shifted by its offset at explode time t.
 * @param {HeroPart[]} parts @param {number} t @param {Box6} out
 */
function unionAt(parts, t, out) {
  empty(out);
  const offset = new Float32Array(3);
  for (const { bounds, path } of parts) {
    offsetAt(path, t, offset);
    for (let axis = 0; axis < 3; axis++) {
      out[axis] = Math.min(out[axis], bounds[axis] + offset[axis]);
      out[axis + 3] = Math.max(out[axis + 3], bounds[axis + 3] + offset[axis]);
    }
  }
}

/**
 * Whole-hero bounds sampled at `samples` explode times from 0 to 1 (computed once at load).
 * @param {HeroCatalog} catalog @param {number} [samples]
 */
export function boundsTable(catalog, samples = 33) {
  const table = new Float32Array(samples * 6);
  for (let i = 0; i < samples; i++) unionAt(catalog.byIndex, i / (samples - 1), table.subarray(i * 6, i * 6 + 6));
  return table;
}

/**
 * Bounds at explode time t, interpolated between table samples. Allocation-free.
 * @param {Float32Array} table @param {number} t @param {Box6} out
 */
export function boundsAt(table, t, out) {
  const samples = table.length / 6;
  const x = Math.min(Math.max(t, 0), 1) * (samples - 1);
  const i = Math.min(Math.floor(x), samples - 2);
  const f = x - i;
  for (let k = 0; k < 6; k++) out[k] = table[i * 6 + k] * (1 - f) + table[(i + 1) * 6 + k] * f;
}

/**
 * Bounds of one system's parts at explode time t (empty box for an unknown system).
 * @param {HeroCatalog} catalog @param {string} systemId @param {number} t @param {Box6} out
 */
export function clusterBounds(catalog, systemId, t, out) {
  unionAt(
    catalog.parts.filter(part => part.system === systemId),
    t,
    out,
  );
}

/**
 * Camera target and position that fit the bounds' sphere in the narrower field of view.
 * @param {Box6} bounds
 * @param {{ fovDeg: number, aspect: number, direction: number[], margin?: number }} view
 */
export function fitView(bounds, { fovDeg, aspect, direction, margin = 1.12 }) {
  const target = [0, 1, 2].map(axis => (bounds[axis] + bounds[axis + 3]) / 2);
  const radius = Math.hypot(bounds[3] - bounds[0], bounds[4] - bounds[1], bounds[5] - bounds[2]) / 2;
  const vertical = (fovDeg * Math.PI) / 360;
  const horizontal = Math.atan(Math.tan(vertical) * aspect);
  const distance = (radius * margin) / Math.sin(Math.min(vertical, horizontal));
  const length = Math.hypot(direction[0], direction[1], direction[2]);
  const position = target.map((v, axis) => v + (direction[axis] / length) * distance);
  return { target, position, distance };
}
