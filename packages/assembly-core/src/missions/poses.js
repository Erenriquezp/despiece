import { springs } from '../suspension-level.js';
import { transmissionSteps } from '../transmission-level.js';
import { partNames, partOffset } from '../wheel-level.js';
import { SUSPENSION, TRANSMISSION, WHEEL } from './definitions.js';

/** @import { MissionDef } from './mission.js' */
/** @typedef {[number, number, number]} Offset */

// The legacy viewer scales the bench by ten.
const viewerToBench = 0.1;

/**
 * @param {number[]} offset
 * @param {number} remaining
 * @returns {Offset}
 */
function benchOffset([x, y, z], remaining = 1) {
  if (remaining === 0) return [0, 0, 0];
  return [x * viewerToBench * remaining, y * viewerToBench * remaining, z * viewerToBench * remaining];
}

/**
 * @param {MissionDef} def
 * @param {string[]} done
 * @param {{move: string, amount: number} | null} active
 * @returns {Record<string, Offset>}
 */
export function missionPose(def, done, active) {
  if (def.id === WHEEL.id) {
    const progress = done.length + (active?.amount ?? 0);
    return Object.fromEntries(Object.keys(partNames).map(id => [id, benchOffset(partOffset(id, progress))]));
  }

  /** @type {Record<string, Offset>} */
  const pose = {};
  const parts = def.id === TRANSMISSION.id ? transmissionSteps : def.id === SUSPENSION.id ? springs : [];
  const fixed =
    def.id === TRANSMISSION.id
      ? ['rin_trasero', 'rueda_trasera', 'soporte']
      : def.id === SUSPENSION.id
        ? springs.map(spring => spring.support)
        : [];
  for (const id of fixed) pose[id] = [0, 0, 0];
  for (const { id, offset } of parts) {
    const remaining = done.includes(id) ? 0 : active?.move === id ? 1 - active.amount : 1;
    pose[id] = benchOffset(offset, remaining);
  }
  return pose;
}
