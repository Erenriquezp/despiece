import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MATERIAL_SLOTS, slotForSourceMaterial } from '../src/engine/render/material-slots.js';

// Strict: an unknown material name fails instead of falling back.
const slotForMaterialName = name =>
  slotForSourceMaterial(name, message => {
    throw new Error(message);
  });

const runtime = new URL('../assets/runtime/', import.meta.url);
const BENCHES = {
  'bench-rueda.glb': ['eje', 'horquilla', 'neumatico', 'rin', 'seguro', 'separador_derecho', 'separador_izquierdo'],
  'bench-transmision.glb': ['cadena', 'corona', 'pinon', 'rin_trasero', 'rueda_trasera', 'soporte'],
  'bench-suspension.glb': ['pata_derecha', 'pata_izquierda', 'resorte_derecho', 'resorte_izquierdo'],
};
// The bench pipeline and look-dev still read these sources: they must stay byte-identical.
const LEGACY = {
  'assets/runtime/transmision.glb': 'c8528c3498e309d5a6adfffd5ba776419ebee468d204190c8d55ac7f7cb1edb1',
  'assets/runtime/rueda_delantera.glb': 'ecec32593d50a7dc834635de0475db7675da73d7ab72ad400d707f06a96f8464',
  'assets/runtime/suspension.glb': '1795c8d3839215622c6c7fb48dd2fe1111c4efdcfa704829341c362b81591c4a',
};

async function gltfJson(file) {
  const bytes = await readFile(new URL(file, runtime));
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}

/** Slots used by each named node of a bench GLB. */
async function nodeSlots(file) {
  const gltf = await gltfJson(file);
  const slots = new Map();
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    const used = gltf.meshes[node.mesh].primitives.map(primitive =>
      slotForMaterialName(gltf.materials[primitive.material].name),
    );
    slots.set(node.name, used);
  }
  return { gltf, slots };
}

test('every bench node keeps its legacy name', async () => {
  for (const [file, names] of Object.entries(BENCHES)) {
    const { slots } = await nodeSlots(file);
    assert.deepEqual([...slots.keys()].sort(), names, file);
  }
});

test('every bench material maps to a slot', async () => {
  for (const file of Object.keys(BENCHES)) {
    const { slots } = await nodeSlots(file);
    for (const [node, used] of slots) for (const slot of used) assert.ok(MATERIAL_SLOTS[slot], `${file} ${node}`);
  }
});

test('every bench primitive has vertex AO', async () => {
  for (const file of Object.keys(BENCHES)) {
    const gltf = await gltfJson(file);
    for (const mesh of gltf.meshes)
      for (const primitive of mesh.primitives) assert.ok('COLOR_0' in primitive.attributes);
  }
});

test('the bench wears the finishes of the hero: aluminium crown, golden chain, new tyres and discs', async () => {
  const { slots } = await nodeSlots('bench-transmision.glb');
  assert.deepEqual(slots.get('corona'), ['aluminium']);
  assert.deepEqual(slots.get('cadena'), ['chain']);
  assert.ok(slots.get('rueda_trasera').includes('rubber'), slots.get('rueda_trasera'));
  assert.ok(slots.get('rin_trasero').includes('steel'), 'the brake disc turns with the rim');
});

test('soporte uses its fallback slot', async () => {
  const { slots } = await nodeSlots('bench-transmision.glb');
  assert.deepEqual(slots.get('soporte'), ['absDarkGrey']);
});

test('bench files carry no source names', async () => {
  for (const file of Object.keys(BENCHES)) {
    const text = JSON.stringify(await gltfJson(file));
    assert.doesNotMatch(text, /Objeto_|mallas_origen/, file);
  }
});

test('the legacy bench files are unchanged', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.json', runtime), 'utf8'));
  for (const [file, sha256] of Object.entries(LEGACY))
    assert.equal(manifest.resources.find(item => item.file === file)?.sha256, sha256, file);
});
