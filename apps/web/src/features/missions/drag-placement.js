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
