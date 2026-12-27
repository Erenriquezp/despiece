// Detail parts: pieces modelled by blender/detail_parts.py that join the reference parts. A replaced
// part keeps its id, name and explode path but takes the modelled geometry; an extended part keeps its
// own meshes too; a new part follows the path of an existing one plus an offset of its own.
import { documentMeshes } from './register-palette.mjs';
import { SLOT_IDS } from './transfer-slots.mjs';

const micro = value => Number(value.toFixed(6)) || 0;

/** Geometry per part id: [{ slot, primitive, matrix }]. */
function readDetails(document) {
  const byPart = new Map();
  for (const { mesh, matrix, node } of documentMeshes(document)) {
    const [id, slot, ...rest] = node.getName().split('|');
    if (rest.length || !id || !SLOT_IDS.includes(slot))
      throw new Error(`Invalid detail node "${node.getName()}": expected <part id>|<slot>.`);
    if (!byPart.has(id)) byPart.set(id, []);
    for (const primitive of mesh.listPrimitives()) byPart.get(id).push({ slot, primitive, matrix });
  }
  return byPart;
}

/** The followed path with `extra` added in proportion to time, so both leave and arrive together. */
export function followPath(path, extra) {
  return path.map(([t, ...offset]) => [t, ...offset.map((value, axis) => micro(value + extra[axis] * t))]);
}

export function applyDetails(parts, document, spec) {
  const geometry = readDetails(document);
  const byId = new Map(parts.map(part => [part.id, part]));
  const take = id => {
    const details = geometry.get(id);
    if (!details) throw new Error(`Detail part "${id}" has no modelled geometry.`);
    geometry.delete(id);
    return details;
  };
  const existing = id => {
    if (!byId.has(id)) throw new Error(`Detail data names an unknown part "${id}".`);
  };
  spec.replaced.forEach(existing);
  spec.extended.forEach(existing);
  const replaced = new Set(spec.replaced);
  const extended = new Set(spec.extended);
  const kit = parts.map(part => {
    if (replaced.has(part.id)) return { ...part, meshNodes: [], details: take(part.id) };
    return extended.has(part.id) ? { ...part, details: take(part.id) } : part;
  });
  const added = spec.parts.map(({ id, name, system, follow, extra }, i) => {
    if (byId.has(id)) throw new Error(`Detail part "${id}" already exists.`);
    existing(follow);
    return {
      ordinal: parts.length + i + 1,
      id,
      name,
      system,
      path: followPath(byId.get(follow).path, extra),
      meshNodes: [],
      details: take(id),
    };
  });
  if (geometry.size) throw new Error(`Modelled geometry without a part: ${[...geometry.keys()].join(', ')}.`);
  return [...kit, ...added];
}
