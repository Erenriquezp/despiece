// Ensamblaje final (missions design §6): seven blocks of hero parts placed on the frame. Pure data and
// poses in hero-root metres (x rear, y up, z toward the camera).
//
// The blocks follow the bike's systems except where a part physically belongs to another block: a
// contact analysis of the meshes moved 65 parts, so no loose block leaves a piece floating on its own
// (plan 2026-12-11). The catalog's systems, used by Explore and the story, are untouched.

/** @typedef {import('./hero-catalog.js').HeroCatalog} HeroCatalog */
/** @typedef {[number, number, number]} Offset */
/** @typedef {'direccion' | 'rueda' | 'motor' | 'trasera' | 'transmision' | 'escape' | 'carroceria'} BlockId */
/** @typedef {'wide' | 'tall'} Layout */
/**
 * @typedef {object} Block
 * @property {string[]} systems
 * @property {string[]} add  parts of other systems that move with this block
 * @property {Offset} approach  where the last, straight leg of its path starts (measured clear direction)
 * @property {string[]} mounts  the parts it lands on, which mark the target
 */
/** @typedef {{ at: number, offset: Offset }} PathPoint */

/** Expand part numbers and [first, last] ranges into ids. @param {(number | [number, number])[]} numbers */
const ids = numbers =>
  numbers
    .flatMap(entry =>
      typeof entry === 'number' ? [entry] : Array.from({ length: entry[1] - entry[0] + 1 }, (_, i) => entry[0] + i),
    )
    .map(number => `p-${String(number).padStart(3, '0')}`);

/** @type {Readonly<Record<BlockId, Block>>} */
export const BLOCKS = Object.freeze({
  direccion: {
    systems: ['direccion', 'suspension-delantera'],
    // The front cowl only touches the steering, and these struts hold the fork.
    add: ids([[21, 32], [35, 38], [54, 56], 58, [64, 68], 74, 75, 115, 279, 314, 346]),
    approach: [-0.12, 0, 0],
    mounts: ids([278, 295, 338, 344]),
  },
  rueda: {
    systems: ['rueda-delantera'],
    add: [],
    approach: [-0.12, 0, 0],
    mounts: ids([291, 292]),
  },
  motor: {
    systems: ['motor'],
    // The exhaust headers and the silencer under the engine hang from the cylinders.
    add: ids([262, 263, 267, 283, 299, 300, [374, 378]]),
    approach: [0, 0, 0.12],
    mounts: ids([90, 273, 285, 286, 306, 308, 338, 344]),
  },
  trasera: {
    systems: ['rueda-trasera', 'suspension-trasera'],
    add: [],
    approach: [0.12, 0, 0],
    mounts: ids([90, 273, 276, 290, 302, 306, 309, 333, 343]),
  },
  transmision: {
    systems: ['transmision'],
    add: [],
    approach: [0, 0, 0.12],
    mounts: ids([179, 259, 260, 326, 333]),
  },
  escape: {
    systems: ['escape'],
    add: [],
    approach: [0.12, 0, 0],
    mounts: ids([276, 333]),
  },
  carroceria: {
    systems: ['carroceria'],
    // Pins and connectors that hold only the tank and the side panels.
    add: ids([137, 139, 140, 142, [149, 162], 164, 165, 310, 311]),
    approach: [0, 0.12, 0],
    mounts: ids([138, 141, 143, 144, 201, 288, 290, 333]),
  },
});

const BLOCK_IDS = /** @type {BlockId[]} */ (Object.keys(BLOCKS));

/** Parts of other systems that stay on the frame. */
const FRAME_ADD = ids([192, 289, 295, 297, 301, 302, 320, 349]);

/**
 * Where each block waits (owner's choice, layout B): on the workshop floor in an arc before the
 * frame, the bodywork hanging above it.
 * @type {Readonly<Record<Layout, Record<BlockId, Offset>>>}
 */
const LAYOUTS = Object.freeze({
  wide: {
    direccion: [-0.0573, -0.05, 0.1028],
    rueda: [0.0176, -0.0033, 0.2864],
    motor: [0.0949, -0.0346, 0.2344],
    trasera: [0.2122, -0.0037, -0.0468],
    transmision: [0.1692, -0.0341, 0.1125],
    escape: [-0.0127, -0.1347, -0.1862],
    carroceria: [-0.0222, 0.1701, -0.043],
  },
  tall: {
    direccion: [0.1585, -0.05, 0.2215],
    rueda: [0.3687, -0.0033, 0.4592],
    motor: [0.243, -0.0346, 0.2475],
    trasera: [0.2581, -0.0037, 0.2449],
    transmision: [0.3299, -0.0341, 0.3734],
    escape: [0.0057, -0.1347, -0.1124],
    carroceria: [-0.0222, 0.1701, -0.043],
  },
});

const PORTRAIT = 0.8;

/** @param {number} aspect width / height @returns {Layout} */
export const layoutFor = aspect => (aspect < PORTRAIT ? 'tall' : 'wide');

/**
 * Part indices per block; whatever no block claims is the fixed frame.
 * @param {HeroCatalog} catalog
 * @returns {Map<BlockId | 'chasis', number[]>}
 */
export function blockParts(catalog) {
  /** @type {Map<string, BlockId | 'chasis'>} */
  const moved = new Map(FRAME_ADD.map(id => [id, 'chasis']));
  /** @type {Map<string, BlockId>} */
  const bySystem = new Map();
  for (const block of BLOCK_IDS) {
    for (const id of BLOCKS[block].add) moved.set(id, block);
    for (const system of BLOCKS[block].systems) bySystem.set(system, block);
  }
  for (const id of moved.keys()) if (!catalog.byId.has(id)) throw new TypeError(`Unknown part in a block: ${id}`);
  /** @type {Map<BlockId | 'chasis', number[]>} */
  const blocks = new Map([['chasis', []], ...BLOCK_IDS.map(id => /** @type {[BlockId, number[]]} */ ([id, []]))]);
  for (const { id, index, system } of catalog.byIndex)
    blocks.get(moved.get(id) ?? bySystem.get(system) ?? 'chasis')?.push(index);
  return blocks;
}

/** @param {Offset} a @param {Offset} b */
const between = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

/**
 * A block's way in: from where it waits to its approach point, then straight home. `at` runs from 0
 * to 1 by length, so a drag advances evenly.
 * @param {BlockId} id @param {Layout} layout @returns {PathPoint[]}
 */
export function blockPath(id, layout) {
  const loose = LAYOUTS[layout][id];
  const { approach } = BLOCKS[id];
  const first = between(loose, approach);
  return [
    { at: 0, offset: [...loose] },
    { at: first / (first + between(approach, [0, 0, 0])), offset: [...approach] },
    { at: 1, offset: [0, 0, 0] },
  ];
}

/** @param {PathPoint[]} path @param {number} amount @returns {Offset} */
function alongPath(path, amount) {
  const next = path.findIndex(({ at }) => at >= amount);
  if (next <= 0) return [...(next === 0 ? path[0] : path[path.length - 1]).offset];
  const a = path[next - 1];
  const b = path[next];
  if (b.at === amount) return [...b.offset];
  const f = (amount - a.at) / (b.at - a.at);
  return [
    a.offset[0] + (b.offset[0] - a.offset[0]) * f,
    a.offset[1] + (b.offset[1] - a.offset[1]) * f,
    a.offset[2] + (b.offset[2] - a.offset[2]) * f,
  ];
}

/**
 * Offset of every block from its assembled position.
 * @param {Layout} layout
 * @param {string[]} done
 * @param {{ move: string, amount: number } | null} [active]
 * @returns {Record<BlockId, Offset>}
 */
export function blockPose(layout, done, active = null) {
  return /** @type {Record<BlockId, Offset>} */ (
    Object.fromEntries(
      BLOCK_IDS.map(id => {
        const amount = done.includes(id) ? 1 : active?.move === id ? active.amount : 0;
        return [id, alongPath(blockPath(id, layout), amount)];
      }),
    )
  );
}
