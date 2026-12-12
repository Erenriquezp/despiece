import { snapThreshold } from '@taller-moto/assembly-core';

export { snapThreshold as SNAP_THRESHOLD };

/**
 * @param {[number, number]} pointer
 * @param {[number, number]} start
 * @param {[number, number]} end
 */
export function projectOnPath([x, y], [startX, startY], [endX, endY]) {
  const dx = endX - startX;
  const dy = endY - startY;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return 0;

  const amount = ((x - startX) * dx + (y - startY) * dy) / lengthSquared;
  return Math.max(0, Math.min(1, amount));
}

/** @param {number} amount */
export function releaseOutcome(amount) {
  return amount >= snapThreshold ? 'snap' : 'return';
}

/**
 * Index of the path whose projected point lies closest to the pointer (a move with several
 * targets follows the one the pointer heads to). Ties go to the first path.
 * @param {{ start: [number, number], end: [number, number] }[]} paths
 * @param {[number, number]} point
 */
export function nearestPath(paths, point) {
  let best = 0;
  let bestDistance = Infinity;
  paths.forEach(({ start, end }, index) => {
    const amount = projectOnPath(point, start, end);
    const x = start[0] + (end[0] - start[0]) * amount;
    const y = start[1] + (end[1] - start[1]) * amount;
    const distance = Math.hypot(point[0] - x, point[1] - y);
    if (distance < bestDistance - 1e-9) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/**
 * How far along a path of several legs the pointer is: `at` of the point of the path closest to it.
 * @param {[number, number]} point
 * @param {{ at: number, point: [number, number] }[]} points
 */
export function projectOnPolyline(point, points) {
  let best = points[0].at;
  let bestDistance = Infinity;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1];
    const to = points[i];
    const amount = projectOnPath(point, from.point, to.point);
    const x = from.point[0] + (to.point[0] - from.point[0]) * amount;
    const y = from.point[1] + (to.point[1] - from.point[1]) * amount;
    const distance = Math.hypot(point[0] - x, point[1] - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = from.at + (to.at - from.at) * amount;
    }
  }
  return best;
}
