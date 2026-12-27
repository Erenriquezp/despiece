// Runtime catalog shipped next to hero.glb. Contract:
// tools/asset-pipeline/hero/hero-parts.schema.json.

/**
 * @typedef {[number, number, number, number]} PathKey  [t, dx, dy, dz]
 * @typedef {{ id: string, index: number, name: string, system: string, bounds: number[], path: PathKey[] }} HeroPart
 * @typedef {{ id: string, name: string }} HeroSystem
 * @typedef {{
 *   clipSeconds: number,
 *   slots: string[],
 *   systems: Map<string, HeroSystem>,
 *   parts: HeroPart[],
 *   byId: Map<string, HeroPart>,
 *   byIndex: HeroPart[],
 * }} HeroCatalog
 */

const SLOTS = new Set([
  'absRed',
  'absLightGrey',
  'absDarkGrey',
  'absBlue',
  'absBlack',
  'rubber',
  'steel',
  'chain',
  'absWhite',
  'gold',
  'aluminium',
  'bronze',
  'leather',
  'glass',
  'lampWhite',
  'lampAmber',
  'lampRed',
]);

/** @param {string} message @returns {never} */
const fail = message => {
  throw new TypeError(`Invalid hero catalog: ${message}`);
};

/** @param {unknown} value */
const isNumber = value => typeof value === 'number' && Number.isFinite(value);

/** @param {any} path @param {string} id @returns {PathKey[]} */
function checkPath(path, id) {
  if (!Array.isArray(path) || path.length < 2) fail(`part "${id}" needs at least two path keys`);
  path.forEach((key, i) => {
    if (!Array.isArray(key) || key.length !== 4 || !key.every(isNumber))
      fail(`part "${id}" key ${i} is not [t, dx, dy, dz]`);
    if (i > 0 && key[0] <= path[i - 1][0]) fail(`part "${id}" path times must be strictly increasing`);
  });
  if (path[0].some(/** @param {number} v */ v => v !== 0)) fail(`part "${id}" first key must be [0, 0, 0, 0]`);
  if (path[path.length - 1][0] !== 1) fail(`part "${id}" path must end at t = 1`);
  return path;
}

/**
 * Validate shape and cross-record rules, and index the parts.
 * @param {any} json
 * @returns {HeroCatalog}
 */
export function parseHeroCatalog(json) {
  if (json?.version !== 1) fail(`unsupported version ${json?.version}`);
  if (!isNumber(json.clip?.seconds) || json.clip.seconds <= 0) fail('clip.seconds must be positive');
  if (!Array.isArray(json.slots) || json.slots.length === 0) fail('slots must be a non-empty list');
  json.slots.forEach(
    /** @param {string} slot @param {number} i */ (slot, i) => {
      if (!SLOTS.has(slot)) fail(`unknown material slot "${slot}"`);
      if (json.slots.indexOf(slot) !== i) fail(`duplicate slot "${slot}"`);
    },
  );

  /** @type {Map<string, HeroSystem>} */
  const systems = new Map();
  if (!Array.isArray(json.systems) || json.systems.length === 0) fail('systems must be a non-empty list');
  for (const system of json.systems) {
    if (typeof system?.id !== 'string' || typeof system.name !== 'string') fail('systems need an id and a name');
    if (systems.has(system.id)) fail(`duplicate system id "${system.id}"`);
    systems.set(system.id, { id: system.id, name: system.name });
  }

  if (!Array.isArray(json.parts) || json.parts.length === 0) fail('parts must be a non-empty list');
  /** @type {Map<string, HeroPart>} */
  const byId = new Map();
  /** @type {HeroPart[]} */
  const byIndex = new Array(json.parts.length);
  /** @type {HeroPart[]} */
  const parts = json.parts.map(
    /** @param {any} part */ part => {
      const { id, index, name, system, bounds } = part ?? {};
      if (typeof id !== 'string' || id === '') fail('every part needs an id');
      if (byId.has(id)) fail(`duplicate part id "${id}"`);
      if (!Number.isInteger(index) || index < 0 || index >= json.parts.length || byIndex[index])
        fail(`part "${id}" index ${index} breaks the contiguous 0…${json.parts.length - 1} range`);
      if (typeof name !== 'string' || name === '') fail(`part "${id}" needs a name`);
      if (!systems.has(system)) fail(`part "${id}" uses undeclared system "${system}"`);
      if (!Array.isArray(bounds) || bounds.length !== 6 || !bounds.every(isNumber))
        fail(`part "${id}" bounds must be six numbers`);
      const parsed = { id, index, name, system, bounds, path: checkPath(part.path, id) };
      byId.set(id, parsed);
      byIndex[index] = parsed;
      return parsed;
    },
  );

  return { clipSeconds: json.clip.seconds, slots: [...json.slots], systems, parts, byId, byIndex };
}
