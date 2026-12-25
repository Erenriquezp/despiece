import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MATERIAL_SLOTS, slotForSourceMaterial } from '../src/engine/render/material-slots.js';
import { SURFACES } from '../src/engine/render/surface-textures.js';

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
    'absWhite',
    'aluminium',
    'bronze',
    'chain',
    'glass',
    'gold',
    'lampAmber',
    'lampRed',
    'lampWhite',
    'leather',
    'rubber',
    'steel',
  ]);
  const red = MATERIAL_SLOTS.absRed;
  assert.deepEqual(
    [red.color, red.metalness, red.roughness, red.clearcoat, red.clearcoatRoughness],
    ['#B40811', 0, 0.34, 0.8, 0.08],
  );
  for (const id of ['steel', 'aluminium', 'gold', 'bronze', 'chain']) assert.equal(MATERIAL_SLOTS[id].metalness, 1, id);
  for (const [id, slot] of Object.entries(MATERIAL_SLOTS)) {
    if (slot.surface) assert.ok(SURFACES.includes(slot.surface) && slot.tile > 0 && slot.relief > 0, id);
    assert.ok(slot.roughness - slot.roughnessJitter > 0, id);
  }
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

// Owner review 2026-11-27: dark parts ran together. The blacks are deep again on the scale model, so
// what keeps them apart is a lighter baked occlusion and a clear step up to the dark grey.
test('dark slots attenuate the baked vertex AO and stay apart from the dark grey', () => {
  for (const id of ['absBlack', 'absDarkGrey', 'rubber', 'chain', 'steel', 'aluminium'])
    assert.ok(MATERIAL_SLOTS[id].aoStrength < 1, id);
  for (const id of ['absRed', 'absWhite', 'absBlue']) assert.equal(MATERIAL_SLOTS[id].aoStrength ?? 1, 1, id);
  const luminance = hex => {
    const linear = [1, 3, 5].map(at => (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  assert.ok(luminance(MATERIAL_SLOTS.absDarkGrey.color) > 3 * luminance(MATERIAL_SLOTS.absBlack.color));
});

test('the finishes of the modelled parts have a bench material name', () => {
  for (const [name, slot] of [
    ['blanco', 'absWhite'],
    ['oro', 'gold'],
    ['aluminio', 'aluminium'],
    ['bronce', 'bronze'],
    ['cuero', 'leather'],
  ])
    assert.equal(
      slotForSourceMaterial(`Referencia | ${name}`, () => {}),
      slot,
    );
});
