import assert from 'node:assert/strict';
import test from 'node:test';
import { CylinderGeometry, Matrix4, Vector3 } from 'three';
import { compressionMatrix, springFrame } from '../src/features/suspension/spring-motion.js';

const near = (a, b, epsilon = 1e-6) => Math.abs(a - b) < epsilon;

test('the spring frame of a straight coil runs along its long axis', () => {
  const frame = springFrame(new CylinderGeometry(1, 1, 10, 12, 4).rotateZ(Math.PI / 2));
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
