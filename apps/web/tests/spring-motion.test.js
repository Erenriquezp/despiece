import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { CylinderGeometry, Group, Matrix4, Mesh, Vector3 } from 'three';
import { createModelLoader } from '../src/engine/model-loader.js';
import { compressionMatrix, springFrame } from '../src/features/missions/spring-motion.js';

const near = (a, b, epsilon = 1e-6) => Math.abs(a - b) < epsilon;

test('the spring frame of a straight coil runs along its long axis', () => {
  const frame = springFrame(new Mesh(new CylinderGeometry(1, 1, 10, 12, 4).rotateZ(Math.PI / 2)));
  assert.ok(near(Math.abs(frame.axis.x), 1, 1e-3), `axis ${frame.axis.toArray()}`);
  assert.ok(near(frame.length, 10, 0.1), `length ${frame.length}`);
});

test('compression 0 is the identity', () => {
  const frame = { axis: new Vector3(0, 1, 0), end: 5 };
  assert.ok(compressionMatrix(frame, 0).equals(new Matrix4()));
});

test('compression keeps the spring’s top end fixed and shortens it', () => {
  const frame = { axis: new Vector3(0, 1, 0), end: 5 };
  const matrix = compressionMatrix(frame, 0.2);
  const top = new Vector3(0.5, 5, 0).applyMatrix4(matrix);
  assert.ok(near(top.y, 5) && near(top.x, 0.5), `top ${top.toArray()}`);
  const bottom = new Vector3(0, -5, 0).applyMatrix4(matrix);
  assert.ok(near(bottom.y, -3), `bottom ${bottom.toArray()}`);
});

test('both springs of the real bench can be compressed, whatever finishes they are made of', async () => {
  const bytes = await readFile(new URL('../assets/runtime/bench-suspension.glb', import.meta.url));
  const gltf = await createModelLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  for (const name of ['resorte_izquierdo', 'resorte_derecho']) {
    const spring = gltf.scene.getObjectByName(name);
    const frame = springFrame(spring);
    assert.ok(frame, name);
    const span = matrix => {
      let [start, end] = [Infinity, -Infinity];
      spring.traverse(({ isMesh, geometry }) => {
        if (!isMesh) return;
        const { position } = geometry.attributes;
        for (let i = 0; i < position.count; i++) {
          const along = new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix).dot(frame.axis);
          start = Math.min(start, along);
          end = Math.max(end, along);
        }
      });
      return end - start;
    };
    assert.ok(near(span(compressionMatrix(frame, 0.25)) / span(new Matrix4()), 0.75, 1e-3), name);
  }
  assert.equal(springFrame(new Group()), null);
});
