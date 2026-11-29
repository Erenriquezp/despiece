/** @typedef {[number, number, number, number, number, number]} Bounds */
/** @typedef {[number, number, number]} Vector */
/** @typedef {[number, number, number, number, number, number, number, number, number]} Rotation */
/** @typedef {{ centre: number[], extent: number[] }} BoxMeasurements */

const axes = [0, 1, 2];
/** @type {[number[], number][]} */
const axisPermutations = [
  [[0, 1, 2], 1],
  [[0, 2, 1], -1],
  [[1, 0, 2], -1],
  [[1, 2, 0], 1],
  [[2, 0, 1], 1],
  [[2, 1, 0], -1],
];
const signs = [1, -1];
// Centre residuals are measured in metres. Treat sub-picometre differences as roundoff.
const residualTolerance = 1e-12;

/** @type {{ sourceAxes: number[], directions: number[] }[]} */
const rotations = [];
for (const [sourceAxes, parity] of axisPermutations) {
  for (const x of signs) {
    for (const y of signs) {
      // Match the sign product to the permutation parity so the determinant is +1.
      rotations.push({ sourceAxes, directions: [x, y, parity * x * y] });
    }
  }
}

/** @param {Bounds} box @returns {BoxMeasurements} */
function measure(box) {
  return {
    centre: axes.map(axis => (box[axis + 3] + box[axis]) / 2),
    extent: axes.map(axis => box[axis + 3] - box[axis]),
  };
}

/** @param {number[]} ratios */
function median(ratios) {
  if (ratios.length === 0) throw new RangeError('Bench registration needs a nonzero bench extent');
  ratios.sort((a, b) => a - b);
  const middle = Math.floor(ratios.length / 2);
  return ratios.length % 2 ? ratios[middle] : (ratios[middle - 1] + ratios[middle]) / 2;
}

/**
 * @param {{ bench: BoxMeasurements, hero: BoxMeasurements }[]} pairs
 * @param {{ sourceAxes: number[], directions: number[] }} rotation
 */
function fitRotation(pairs, { sourceAxes, directions }) {
  const aligned = pairs.map(({ bench, hero }) => ({
    hero,
    centre: sourceAxes.map((source, axis) => directions[axis] * bench.centre[source]),
    extent: sourceAxes.map(source => bench.extent[source]),
  }));
  const scale = median(
    aligned.flatMap(({ hero, extent }) => extent.flatMap((size, axis) => (size > 0 ? [hero.extent[axis] / size] : []))),
  );

  /** @type {Vector} */
  const translation = [0, 0, 0];
  const offsets = [];
  let extentError = 0;
  for (const { hero, centre, extent } of aligned) {
    const offset = axes.map(axis => hero.centre[axis] - scale * centre[axis]);
    offsets.push(offset);
    for (const axis of axes) {
      translation[axis] += offset[axis];
      extentError += (hero.extent[axis] - scale * extent[axis]) ** 2;
    }
  }
  for (const axis of axes) translation[axis] /= pairs.length;

  let centreError = 0;
  for (const offset of offsets) {
    for (const axis of axes) centreError += (offset[axis] - translation[axis]) ** 2;
  }
  return { translation, scale, residual: Math.sqrt(centreError / pairs.length), extentError };
}

/**
 * Fit bench-space boxes to hero-space boxes in assembled pose.
 * Bounds are [minX, minY, minZ, maxX, maxY, maxZ]. Use a union box for a group of hero parts.
 * The returned rotation is row-major and the centre residual is in metres.
 * @param {{ bench: Bounds, hero: Bounds }[]} pairs
 * @returns {{ rotation: Rotation, scale: number, translation: Vector, residual: number }}
 */
export function registerBench(pairs) {
  const measured = pairs.map(({ bench, hero }) => ({ bench: measure(bench), hero: measure(hero) }));
  let bestRotation = rotations[0];
  let best = fitRotation(measured, bestRotation);
  for (const rotation of rotations.slice(1)) {
    const candidate = fitRotation(measured, rotation);
    const difference = candidate.residual - best.residual;
    if (
      difference < -residualTolerance ||
      (Math.abs(difference) <= residualTolerance && candidate.extentError < best.extentError)
    ) {
      bestRotation = rotation;
      best = candidate;
    }
  }

  /** @type {Rotation} */
  const rotation = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const { sourceAxes, directions } = bestRotation;
  for (const axis of axes) rotation[axis * 3 + sourceAxes[axis]] = directions[axis];
  const { scale, translation, residual } = best;
  return { rotation, scale, translation, residual };
}
