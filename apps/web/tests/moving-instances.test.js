import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Matrix4, MeshBasicNodeMaterial } from 'three/webgpu';
import { createMovingInstances } from '../src/engine/stage/moving-instances.js';

const at = x => new Matrix4().makeTranslation(x, 0, 0);
const column = (array, instance) => [...array.slice(instance * 16, instance * 16 + 16)];

test('after two frames with different poses the previous buffer holds the first pose and the current buffer the second', () => {
  const links = createMovingInstances(new BoxGeometry(), new MeshBasicNodeMaterial(), 2);
  links.setMatrixAt(0, at(1));
  links.setMatrixAt(1, at(2));
  links.show();
  links.beginFrame();
  links.setMatrixAt(0, at(5));
  links.setMatrixAt(1, at(6));
  assert.deepEqual(column(links.previous, 0), at(1).elements);
  assert.deepEqual(column(links.previous, 1), at(2).elements);
  assert.deepEqual(column(links.mesh.instanceMatrix.array, 0), at(5).elements);
  assert.deepEqual(column(links.mesh.instanceMatrix.array, 1), at(6).elements);
  links.dispose();
});

test('the first show seeds both buffers with the same pose', () => {
  const links = createMovingInstances(new BoxGeometry(), new MeshBasicNodeMaterial(), 1);
  assert.equal(links.mesh.visible, false);
  links.setMatrixAt(0, at(3));
  links.show();
  assert.equal(links.mesh.visible, true);
  assert.deepEqual(column(links.previous, 0), at(3).elements);
  assert.deepEqual(column(links.mesh.instanceMatrix.array, 0), at(3).elements);
  links.hide();
  assert.equal(links.mesh.visible, false);
  links.dispose();
});

test('sync makes the previous pose equal to the current one, so a paused chain has no motion', () => {
  const links = createMovingInstances(new BoxGeometry(), new MeshBasicNodeMaterial(), 1);
  links.setMatrixAt(0, at(1));
  links.show();
  links.beginFrame();
  links.setMatrixAt(0, at(4));
  links.sync();
  assert.deepEqual(column(links.previous, 0), at(4).elements);
  links.dispose();
});
