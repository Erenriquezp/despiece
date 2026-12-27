import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three/webgpu';
import { createPhysicalMaterial, applySlots } from '../src/engine/render/physical-materials.js';
import { slotForSourceMaterial } from '../src/engine/render/material-slots.js';
import { positionGeometry } from 'three/tsl';

test('factory copies slot values', () => {
  const material = createPhysicalMaterial('absRed', { vertexAO: false });
  assert.equal(material.isMeshPhysicalNodeMaterial, true);
  assert.equal(material.metalness, 0);
  assert.equal(material.color.getHexString(), 'b40811');
  assert.equal(material.clearcoat, 0.8);
  assert.equal(material.clearcoatRoughness, 0.08);
  assert.equal(createPhysicalMaterial('rubber', { vertexAO: false }).sheen, 0.35);
});

// Compared with === inside ok(): printing a node graph in a failed equal() takes most of a minute.
test('slots with a surface get roughness and relief from its map, the others stay smooth', () => {
  for (const slot of ['absLightGrey', 'rubber', 'leather', 'gold']) {
    const material = createPhysicalMaterial(slot, { vertexAO: false });
    assert.ok(material.roughnessNode && material.normalNode, slot);
  }
  const lamp = createPhysicalMaterial('lampWhite', { vertexAO: false });
  assert.ok(lamp.roughnessNode === null && lamp.normalNode === null);
});

test('lamps glow and glass is see-through', () => {
  const lamp = createPhysicalMaterial('lampRed', { vertexAO: false });
  assert.ok(lamp.emissive.getHex() > 0 && lamp.emissiveIntensity > 0);
  const glass = createPhysicalMaterial('glass', { vertexAO: false });
  assert.deepEqual([glass.transparent, glass.depthWrite, Boolean(glass.opacityNode)], [true, false, true]);
  assert.equal(createPhysicalMaterial('absRed', { vertexAO: false }).transparent, false);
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
  assert.throws(() => createPhysicalMaterial('velvet', { vertexAO: false }), /Unknown material slot/);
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
  assert.equal(c.material.color.getHexString(), 'b40811');
});

// Collect every node reachable from `root` through three's node graph.
const reachable = root => {
  const seen = new Set();
  const visit = node => {
    if (!node || seen.has(node)) return;
    seen.add(node);
    for (const child of node.getChildren?.() ?? []) visit(child);
  };
  visit(root);
  return seen;
};

test('micro-surface noise samples the requested surface position', () => {
  const surfacePosition = positionGeometry.mul(1);
  const material = createPhysicalMaterial('rubber', { vertexAO: false, surfacePosition });
  assert.ok(reachable(material.roughnessNode).has(surfacePosition), 'roughness');
  assert.ok(reachable(material.normalNode).has(surfacePosition), 'rubber grain');
  assert.ok(!reachable(createPhysicalMaterial('rubber', { vertexAO: false }).roughnessNode).has(surfacePosition));
});

test('vertex AO is blended towards 1 by the slot AO strength', () => {
  const values = node => [...reachable(node)].map(n => n.value);
  assert.ok(values(createPhysicalMaterial('absBlack', { vertexAO: true }).aoNode).includes(0.5));
  assert.ok(!values(createPhysicalMaterial('absRed', { vertexAO: true }).aoNode).includes(0.5));
});
