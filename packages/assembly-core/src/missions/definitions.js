import { springs } from '../suspension-level.js';
import { transmissionSteps } from '../transmission-level.js';
import { stages, wheelParts } from '../wheel-level.js';

/** @import { MissionDef, MoveDef } from './mission.js' */

/** @param {{id: string, title: string}[]} steps @returns {MoveDef[]} */
function chain(steps) {
  return steps.map(({ id, title }, index) => ({
    id,
    label: title,
    parts: [id],
    requires: index === 0 ? [] : [steps[index - 1].id],
  }));
}

/** @type {MissionDef} */
export const WHEEL = {
  id: 'rueda',
  title: 'Rueda delantera',
  moves: chain(stages).map(move =>
    move.id === 'rueda' ? { ...move, parts: [...wheelParts], carries: wheelParts.slice(1) } : move,
  ),
};

/** @type {MissionDef} */
export const TRANSMISSION = {
  id: 'transmision',
  title: 'Transmisión',
  moves: chain(transmissionSteps),
};

/** @type {MissionDef} */
export const SUSPENSION = {
  id: 'suspension',
  title: 'Suspensión',
  moves: springs.map(({ id, label, support }) => ({
    id,
    label,
    parts: [id],
    requires: [],
    offers: springs.map(spring => spring.support),
    target: support,
  })),
};

/** @param {string} id @param {string} label @param {string[]} requires @returns {MoveDef} */
const block = (id, label, requires = []) => ({ id, label, parts: [id], requires });

/**
 * Seven blocks on the frame, each after the blocks that hold it. Independent branches go in any order.
 * @type {MissionDef}
 */
export const FINAL_ASSEMBLY = {
  id: 'ensamblaje',
  title: 'Ensamblaje final',
  moves: [
    block('direccion', 'Dirección y frontal'),
    block('rueda', 'Rueda delantera', ['direccion']),
    block('motor', 'Motor'),
    block('trasera', 'Rueda y suspensión trasera'),
    block('transmision', 'Transmisión', ['motor', 'trasera']),
    block('escape', 'Escape', ['motor']),
    block('carroceria', 'Carrocería', ['rueda', 'transmision', 'escape']),
  ],
};

/** @type {Record<string, MissionDef>} */
export const MISSIONS = {
  [WHEEL.id]: WHEEL,
  [TRANSMISSION.id]: TRANSMISSION,
  [SUSPENSION.id]: SUSPENSION,
  [FINAL_ASSEMBLY.id]: FINAL_ASSEMBLY,
};

/** @type {ReadonlySet<string>} */
export const V2_MISSIONS = new Set([WHEEL.id, TRANSMISSION.id, SUSPENSION.id, FINAL_ASSEMBLY.id]);
