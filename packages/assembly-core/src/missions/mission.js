/** @typedef {{ id: string, label: string, parts: string[], requires: string[], offers?: string[], target?: string, carries?: string[] }} MoveDef */
/** @typedef {{ id: string, title: string, moves: MoveDef[] }} MissionDef */

/** @param {MissionDef} def */
export function validateMission(def) {
  const moves = new Map(def.moves.map(move => [move.id, move]));
  if (moves.size !== def.moves.length) {
    throw new TypeError('Mission move IDs must be unique');
  }

  /** @type {Set<string>} */
  const visiting = new Set();
  /** @type {Map<string, Set<string>>} */
  const placedParts = new Map();

  /** @param {string} id @returns {Set<string>} */
  function partsThrough(id) {
    const knownParts = placedParts.get(id);
    if (knownParts) return knownParts;
    if (visiting.has(id)) throw new TypeError(`Cyclic prerequisite at mission move ${id}`);

    const move = moves.get(id);
    if (!move) throw new TypeError(`Unknown mission prerequisite ${id}`);
    if (move.target !== undefined && !move.offers?.includes(move.target)) {
      throw new TypeError(`Target ${move.target} is not offered by mission move ${id}`);
    }

    visiting.add(id);
    const parts = new Set(move.requires.flatMap(requirement => [...partsThrough(requirement)]));
    for (const part of move.carries ?? []) {
      if (!parts.has(part)) {
        throw new TypeError(`Carried part ${part} is not placed by a prerequisite of ${id}`);
      }
    }
    for (const part of move.parts) parts.add(part);
    placedParts.set(id, parts);
    visiting.delete(id);
    return parts;
  }

  for (const id of moves.keys()) partsThrough(id);
  return def;
}
