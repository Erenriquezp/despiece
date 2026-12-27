// How the showroom's engine sounds over time: the little electric motor turns it over, it catches,
// revs once and settles at idle, and it dies away with the wheels. Pure numbers; the voices are in
// features/audio/.

/** Seconds of turning over before the engine catches. */
export const CATCH = 0.6;
const REV = 1.3; // how far above idle the first rev goes
const REV_PEAK = 0.24; // seconds from the catch to its top
const DIES_AT = 0.4; // fraction of the running speed below which it fades

const clamp01 = (/** @type {number} */ value) => Math.min(1, Math.max(0, value));

/**
 * @param {number} fraction wheel speed over its running speed, 0…1
 * @param {number} since seconds since the start
 * @returns {{ rate: number, gain: number, cutoff: number }} revolutions over idle, loudness 0…1 and
 *   the exhaust filter in Hz
 */
export function engineAt(fraction, since) {
  const lit = since - CATCH;
  if (lit < 0) return { rate: 0.5, gain: 0, cutoff: 300 };
  const rev = REV * (lit / REV_PEAK) * Math.exp(1 - lit / REV_PEAK);
  const fade = clamp01(fraction / DIES_AT);
  return {
    rate: (0.5 + 0.5 * clamp01(fraction)) * (1 + rev),
    gain: clamp01(lit / 0.06) * fade * fade * (3 - 2 * fade),
    cutoff: 1300 + 1100 * rev,
  };
}
