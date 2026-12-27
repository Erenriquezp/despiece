import assert from 'node:assert/strict';
import test from 'node:test';
import { applySlotOverrides } from '../scripts/hero/slot-overrides.mjs';

const mesh = name => ({ name });
const part = (ordinal, meshes) => ({ ordinal, meshNodes: meshes.map(m => ({ getMesh: () => m })) });
const idOf = ordinal => `p-${String(ordinal).padStart(3, '0')}`;

test('a part-level slot override recolours every mesh of that part and nothing else', () => {
  const [a, b, c] = [mesh('a'), mesh('b'), mesh('c')];
  const transferred = new Map([
    [a, { slot: 'absBlack', confidence: 0.4 }],
    [b, { slot: 'absRed', confidence: 0.9 }],
    [c, { slot: 'absBlack', confidence: 1 }],
  ]);
  const slots = applySlotOverrides(
    [part(1, [a, b]), part(2, [c])],
    transferred,
    { parts: { 'p-001': { slot: 'absRed' } } },
    idOf,
  );
  assert.deepEqual(slots.get(a), { slot: 'absRed', confidence: 1, via: 'override' });
  assert.deepEqual(slots.get(b), { slot: 'absRed', confidence: 1, via: 'override' });
  assert.equal(slots.get(c), transferred.get(c));
  assert.equal(transferred.get(a).slot, 'absBlack', 'the transfer result is not mutated');
});

test('an unknown slot or part id in the overrides fails the build', () => {
  const a = mesh('a');
  const transferred = new Map([[a, { slot: 'absBlack', confidence: 1 }]]);
  assert.throws(
    () => applySlotOverrides([part(1, [a])], transferred, { parts: { 'p-001': { slot: 'velvet' } } }, idOf),
    /unknown slot "velvet"/,
  );
  assert.throws(
    () => applySlotOverrides([part(1, [a])], transferred, { parts: { 'p-404': { slot: 'absRed' } } }, idOf),
    /unknown part "p-404"/,
  );
});

test('meshSlots gives each mesh of a part its own slot', () => {
  const [spring, leg] = [mesh('spring'), mesh('leg')];
  const transferred = new Map([spring, leg].map(m => [m, { slot: 'chain', confidence: 1 }]));
  const apply = meshSlots =>
    applySlotOverrides([part(1, [spring, leg])], transferred, { parts: { 'p-001': { meshSlots } } }, idOf);
  const slots = apply(['absBlack', 'gold']);
  assert.deepEqual([slots.get(spring).slot, slots.get(leg).slot], ['absBlack', 'gold']);
  assert.throws(() => apply(['gold']), /lists 1 meshes, the part has 2/);
});
