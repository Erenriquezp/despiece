// The part of the screen the interface leaves open, in the units framing.js expects (−1…1 from the
// left and the bottom).

/** @typedef {{ left: number, right: number, bottom: number, top: number }} Free */

const SMALLEST = 0.3; // of the screen: a crowded interface must not shrink the bike to nothing

/**
 * @param {{ width: number, height: number }} screen  CSS pixels
 * @param {{ left?: number, right?: number, top?: number, bottom?: number }} covered  CSS pixels per edge
 * @param {number} [scale]  1 fills the area; less leaves room around, about its centre
 * @returns {Free}
 */
export function freeArea({ width, height }, { left = 0, right = 0, top = 0, bottom = 0 }, scale = 1) {
  /** @param {number} lo @param {number} hi */
  const span = (lo, hi) => {
    const middle = (lo + hi) / 2;
    const half = (Math.max(hi - lo, SMALLEST) / 2) * scale;
    return [middle - half, middle + half];
  };
  const [l, r] = span(-1 + (2 * left) / width, 1 - (2 * right) / width);
  const [b, t] = span(-1 + (2 * bottom) / height, 1 - (2 * top) / height);
  return { left: l, right: r, bottom: b, top: t };
}
