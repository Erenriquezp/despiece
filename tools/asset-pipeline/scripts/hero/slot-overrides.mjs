import { SLOT_IDS } from './transfer-slots.mjs';

// Curated material slots from hero/overrides.json ({ parts: { 'p-001': { slot: 'absRed' } } }) win over
// the spatial palette transfer for every mesh of that part. Keys are the generated part ids.
export function applySlotOverrides(parts, slotsByMesh, overrides, generatedId) {
  const byId = new Map(parts.map(part => [generatedId(part.ordinal), part]));
  const slots = new Map(slotsByMesh);
  for (const [id, override] of Object.entries(overrides.parts ?? {})) {
    if (override.slot === undefined) continue;
    const part = byId.get(id);
    if (!part) throw new Error(`Slot override for unknown part "${id}".`);
    if (!SLOT_IDS.includes(override.slot))
      throw new Error(`Slot override for ${id} uses unknown slot "${override.slot}".`);
    for (const node of part.meshNodes)
      slots.set(node.getMesh(), { slot: override.slot, confidence: 1, via: 'override' });
  }
  return slots;
}
