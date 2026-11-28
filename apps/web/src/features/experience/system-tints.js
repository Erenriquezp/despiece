// Tint whole systems of the hero (system colour, or the backdrop colour to dim them), writing the
// per-part tint texture only when a system's tint actually changes.
import { Color } from 'three/webgpu';
import { stagePalette } from '../../engine/render/stage-palette.js';

/**
 * @param {{ tints: { set: Function } }} hero
 * @param {{ parts: { index: number, system: string }[] }} catalog
 * @param {readonly string[]} order
 * @param {Record<string, { color: string }>} content
 */
export function createSystemTinter(hero, catalog, order, content) {
  const parts = new Map(
    order.map(id => [id, catalog.parts.filter(part => part.system === id).map(part => part.index)]),
  );
  const colours = new Map(order.map(id => [id, new Color(content[id].color)]));
  const backdrop = new Color(stagePalette.cycMid);
  const last = new Map();
  return {
    parts,
    /**
     * @param {string} id
     * @param {'system' | 'backdrop'} mode
     * @param {number} amount 0…1
     * @returns {boolean} true when the texture changed
     */
    set(id, mode, amount) {
      const key = `${mode}${amount.toFixed(3)}`;
      if (last.get(id) === key) return false;
      last.set(id, key);
      const colour = mode === 'system' ? colours.get(id) : backdrop;
      for (const index of parts.get(id) ?? []) hero.tints.set(index, colour.r, colour.g, colour.b, amount);
      return true;
    },
  };
}
