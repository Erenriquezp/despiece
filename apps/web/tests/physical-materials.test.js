import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three/webgpu';
import { createPhysicalMaterial, applySlots } from '../src/engine/render/physical-materials.js';
import { slotForSourceMaterial } from '../src/engine/render/material-slots.js';

test('factory copies slot values', () => {
  const material = createPhysicalMaterial('absRed', { vertexAO: false });
  assert.equal(material.isMeshPhysicalNodeMaterial, true);
  assert.equal(material.metalness, 0);
  assert.equal(material.color.getHexString(), 'b5121b');
  assert.equal(material.clearcoat, 0.35);
  assert.equal(material.clearcoatRoughness, 0.15);
  assert.equal(createPhysicalMaterial('rubber', { vertexAO: false }).sheen, 0.35);
});

test('roughness is procedural', () => {
  assert.ok(createPhysicalMaterial('absLightGrey', { vertexAO: false }).roughnessNode);
  assert.ok(createPhysicalMaterial('rubber', { vertexAO: false }).normalNode, 'rubber gets a grain normal');
  assert.equal(createPhysicalMaterial('absLightGrey', { vertexAO: false }).normalNode, null);
});

test('vertex AO only when requested', () => {
  assert.equal(createPhysicalMaterial('steel', { vertexAO: false }).aoNode, null);
  assert.ok(createPhysicalMaterial('steel', { vertexAO: true }).aoNode);
});

test('anisotropy only when the mesh has UVs for tangents', () => {
  assert.equal(createPhysicalMaterial('steel', { vertexAO: false }).anisotropy, 0);
  assert.equal(createPhysicalMaterial('steel', { vertexAO: false, hasUV: true }).anisotropy, 0.3);
});

test('unknown slot ids are rejected', () => {
  assert.throws(() => createPhysicalMaterial('gold', { vertexAO: false }), /Unknown material slot/);
});

test('applySlots skips AO on meshes without color attribute', () => {
  const withColor = new BoxGeometry();
  withColor.setAttribute(
    'color',
    new BufferAttribute(new Float32Array(withColor.attributes.position.count * 3).fill(0.8), 3),
  );
  const source = () => new MeshStandardMaterial({ name: 'Referencia | rojo' });
  const a = new Mesh(withColor, source());
  const b = new Mesh(new BoxGeometry(), source());
  const root = new Group().add(a, b);
  const created = applySlots(root, name => slotForSourceMaterial(name, () => {}));
  assert.notEqual(a.material, b.material);
  assert.ok(a.material.aoNode);
  assert.equal(b.material.aoNode, null);
  assert.equal(created.size, 2);
  const c = new Mesh(new BoxGeometry(), source());
  root.add(c);
  applySlots(root, name => slotForSourceMaterial(name, () => {}));
  assert.equal(c.material.color.getHexString(), 'b5121b');
});
