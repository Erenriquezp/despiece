import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MATERIAL_SLOTS, slotForSourceMaterial } from '../src/engine/render/material-slots.js';

const glbJson = async name => {
  const bytes = await readFile(new URL(`../assets/runtime/${name}`, import.meta.url));
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
};

test('every plastic slot is dielectric', () => {
  for (const [id, slot] of Object.entries(MATERIAL_SLOTS)) {
    if (id.startsWith('abs') || id === 'rubber') assert.equal(slot.metalness, 0, id);
  }
});

test('rubber has no clearcoat', () => {
  assert.ok(!MATERIAL_SLOTS.rubber.clearcoat);
  assert.equal(MATERIAL_SLOTS.rubber.sheen, 0.35);
});

test('slots match the spec table', () => {
  assert.deepEqual(Object.keys(MATERIAL_SLOTS).sort(), [
    'absBlack',
    'absBlue',
    'absDarkGrey',
    'absLightGrey',
    'absRed',
    'chain',
    'rubber',
    'steel',
  ]);
  const red = MATERIAL_SLOTS.absRed;
  assert.deepEqual(
    [red.color, red.metalness, red.roughness, red.clearcoat, red.clearcoatRoughness, red.roughnessJitter],
    ['#B5121B', 0, 0.28, 0.35, 0.15, 0.04],
  );
  const steel = MATERIAL_SLOTS.steel;
  assert.deepEqual(
    [steel.color, steel.metalness, steel.roughness, steel.anisotropy, steel.roughnessJitter],
    ['#8C939B', 1, 0.32, 0.3, 0.03],
  );
  assert.equal(MATERIAL_SLOTS.rubber.roughnessJitter, 0.06);
  for (const slot of Object.values(MATERIAL_SLOTS)) assert.ok(slot.noiseScale > 0);
});

test('all materials in moto_completa.glb map to a slot without warnings', async () => {
  const { materials } = await glbJson('moto_completa.glb');
  const warnings = [];
  const slots = materials.map(material => slotForSourceMaterial(material.name, message => warnings.push(message)));
  assert.deepEqual(warnings, []);
  assert.equal(new Set(slots).size, 8, 'each of the 8 source materials gets its own slot');
  assert.equal(
    slotForSourceMaterial('Referencia | goma negra', () => {}),
    'rubber',
  );
});

test('unknown names fall back and warn once', () => {
  const warnings = [];
  const warn = message => warnings.push(message);
  assert.equal(slotForSourceMaterial('Nuevo | lila', warn), 'absLightGrey');
  assert.equal(slotForSourceMaterial('Nuevo | lila', warn), 'absLightGrey');
  assert.equal(warnings.length, 1);
});

test('dark grey slot keeps the source mid-grey readable', () => {
  // Source "gris medio" is linear ~0.18 (#777C85); the slot stays close so the frame does not read as black.
  assert.equal(MATERIAL_SLOTS.absDarkGrey.color, '#6E747C');
});

// Owner review 2026-11-27 on the hero (variant D): dark parts were too dark, with little separation.
test('dark slots are lifted and attenuate the baked vertex AO', () => {
  assert.equal(MATERIAL_SLOTS.absBlack.color, '#565E67');
  assert.equal(MATERIAL_SLOTS.chain.color, '#51575E');
  assert.equal(MATERIAL_SLOTS.rubber.color, '#222428');
  for (const id of ['absBlack', 'chain', 'rubber']) assert.equal(MATERIAL_SLOTS[id].aoStrength, 0.25, id);
  for (const id of ['absRed', 'absLightGrey', 'absDarkGrey', 'absBlue', 'steel'])
    assert.equal(MATERIAL_SLOTS[id].aoStrength ?? 1, 1, id);
});
