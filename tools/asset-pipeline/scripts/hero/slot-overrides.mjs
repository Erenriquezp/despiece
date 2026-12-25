import { SLOT_IDS } from './transfer-slots.mjs';

// Curated material slots from hero/overrides.json ({ parts: { 'p-001': { slot: 'absRed' } } }) win over
// the spatial palette transfer for every mesh of that part; `meshSlots` lists one slot per mesh for parts
// made of several finishes (a leg and its spring). Keys are the generated part ids.
export function applySlotOverrides(parts, slotsByMesh, overrides, generatedId) {
  const byId = new Map(parts.map(part => [generatedId(part.ordinal), part]));
  const slots = new Map(slotsByMesh);
  for (const [id, override] of Object.entries(overrides.parts ?? {})) {
    if (override.slot === undefined && override.meshSlots === undefined) continue;
    const part = byId.get(id);
    if (!part) throw new Error(`Slot override for unknown part "${id}".`);
    const chosen = override.meshSlots ?? part.meshNodes.map(() => override.slot);
    if (chosen.length !== part.meshNodes.length)
      throw new Error(`Slot override for ${id} lists ${chosen.length} meshes, the part has ${part.meshNodes.length}.`);
    for (const [i, node] of part.meshNodes.entries()) {
      if (!SLOT_IDS.includes(chosen[i])) throw new Error(`Slot override for ${id} uses unknown slot "${chosen[i]}".`);
      slots.set(node.getMesh(), { slot: chosen[i], confidence: 1, via: 'override' });
    }
  }
  return slots;
}
