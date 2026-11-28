// The opening story (Act 1) as a pure function of scroll progress p ∈ [0, 1].
// Spec: docs/design/2026-11-27-experience-shell-design.md §4. Stateless on purpose: a reload or a
// fast fling lands on the right state without replaying anything.

/** @typedef {{ id: string, start: number, end: number }} Beat */

/** @type {readonly Beat[]} */
export const BEATS = Object.freeze(
  [
    { id: 'presentacion', start: 0, end: 0.08 },
    { id: 'desarma', start: 0.08, end: 0.35 },
    { id: 'sistemas', start: 0.35, end: 0.6 },
    { id: 'ingenieria', start: 0.6, end: 0.85 },
    { id: 'explorar', start: 0.85, end: 1 },
  ].map(beat => Object.freeze(beat)),
);

const CROSSFADE = 0.03;
const MAX_DIM = 0.45;
const [, DESARMA, SISTEMAS, INGENIERIA, EXPLORAR] = BEATS;
const TINT_FADE_OUT = INGENIERIA.start + 0.15 * (INGENIERIA.end - INGENIERIA.start);
const TINT_FADE_IN = EXPLORAR.start + 0.3 * (EXPLORAR.end - EXPLORAR.start);
const DIM_HOLD_END = INGENIERIA.end - 0.15 * (INGENIERIA.end - INGENIERIA.start);

/** @param {number} x */
const clamp01 = x => Math.min(Math.max(x, 0), 1);
/** @param {number} x @param {number} a @param {number} b */
const ramp = (x, a, b) => clamp01((x - a) / (b - a));
/** @param {number} x */
const easeInOutCubic = x => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

// Visible inside [start, end], cross-fading over CROSSFADE centred on each boundary. The very first
// and last boundaries do not fade (nothing comes before the top or after the end).
/** @param {number} p @param {number} start @param {number} end */
function band(p, start, end) {
  const fadeIn = start <= 0 ? 1 : ramp(p, start - CROSSFADE / 2, start + CROSSFADE / 2);
  const fadeOut = end >= 1 ? 1 : 1 - ramp(p, end - CROSSFADE / 2, end + CROSSFADE / 2);
  return Math.min(fadeIn, fadeOut);
}

/**
 * @param {number} progress  scroll progress; clamped to [0, 1]
 * @param {number} systemCount
 */
export function storyAt(progress, systemCount) {
  const p = clamp01(progress);
  const beat = Math.max(
    0,
    BEATS.findIndex(({ start, end }) => p >= start && (p < end || end === 1)),
  );
  const { start, end } = BEATS[beat];
  const beatOpacity = BEATS.map(b => band(p, b.start, b.end));

  /** @param {number} index */
  const systemTint = index => {
    if (p < SISTEMAS.start) return 0;
    if (p < SISTEMAS.end) {
      const span = SISTEMAS.end - SISTEMAS.start;
      return ramp(
        p,
        SISTEMAS.start + (span * index) / systemCount,
        SISTEMAS.start + (span * (index + 1)) / systemCount,
      );
    }
    if (p < EXPLORAR.start) return 1 - ramp(p, INGENIERIA.start, TINT_FADE_OUT);
    return ramp(p, EXPLORAR.start, TINT_FADE_IN);
  };

  const dim =
    p < INGENIERIA.start || p >= EXPLORAR.start
      ? 0
      : MAX_DIM * Math.min(ramp(p, INGENIERIA.start, TINT_FADE_OUT), 1 - ramp(p, DIM_HOLD_END, INGENIERIA.end));

  return {
    beat,
    local: (p - start) / (end - start),
    beatOpacity,
    explode: easeInOutCubic(ramp(p, DESARMA.start, DESARMA.end)),
    systemTint,
    dim,
    orbit: beat === 0 || beat === 3,
    rail: band(p, DESARMA.start, EXPLORAR.start),
    navbarForced: p >= EXPLORAR.start,
    headline: beatOpacity[0],
  };
}
