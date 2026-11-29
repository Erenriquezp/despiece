// Spanish number formatting and small presentation rules for the story overlays.

const decimal = digits =>
  new Intl.NumberFormat('es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 7_619_711 → '7,6 MB' (decimal megabytes, as file sizes are usually quoted). */
export function formatMegabytes(bytes) {
  return `${decimal(1).format(bytes / 1e6)} MB`;
}

/** 591_551 → '592 k'; 3_846_449 → '3,85 M'; small numbers as they are. */
export function formatThousands(value) {
  if (value >= 1e6) return `${decimal(2).format(value / 1e6)} M`;
  if (value >= 1e3) return `${Math.round(value / 1e3)} k`;
  return String(Math.round(value));
}

export function formatCount(value) {
  return String(Math.round(value));
}

/**
 * Opacity of system i's label in the "sistemas" beat: full while its colour is being revealed,
 * fading out as the next system is revealed; the last label leaves as its own reveal completes.
 * @param {number[]} tints  reveal amount per system, in reveal order
 * @param {number} i
 */
export function labelOpacity(tints, i) {
  const own = tints[i];
  if (own <= 0) return 0;
  const next = i + 1 < tints.length ? tints[i + 1] : own >= 1 ? 1 : 0;
  return Math.min(1, own * 4) * (1 - next);
}

/** 72_400 ms → '1:12'; null (no time recorded) → '—'. */
export function formatDuration(ms) {
  if (ms === null || ms === undefined) return '—';
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
