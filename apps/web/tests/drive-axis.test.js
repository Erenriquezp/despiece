import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { driveGeometry } from '@taller-moto/assembly-core';
import { createModelLoader } from '../src/engine/model-loader.js';

const ROTORS = ['pinon', 'corona', 'rin_trasero', 'rueda_trasera'];
const TOLERANCE_DEG = 0.5;

/** Eigenvector of the smallest eigenvalue of a symmetric 3×3 matrix (Jacobi rotations). */
function thinnestDirection(covariance) {
  const a = covariance.map(row => [...row]);
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 50; sweep++)
    for (let p = 0; p < 2; p++)
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-20) continue;
        const angle = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        for (let k = 0; k < 3; k++) [a[k][p], a[k][q]] = [c * a[k][p] - s * a[k][q], s * a[k][p] + c * a[k][q]];
        for (let k = 0; k < 3; k++) [a[p][k], a[q][k]] = [c * a[p][k] - s * a[q][k], s * a[p][k] + c * a[q][k]];
        for (let k = 0; k < 3; k++) [v[k][p], v[k][q]] = [c * v[k][p] - s * v[k][q], s * v[k][p] + c * v[k][q]];
      }
  const smallest = [0, 1, 2].reduce((best, i) => (a[i][i] < a[best][best] ? i : best), 0);
  return [v[0][smallest], v[1][smallest], v[2][smallest]];
}

/** The rotor's symmetry axis in bench space: the direction its vertices spread least along. */
function symmetryAxis(mesh) {
  const positions = mesh.geometry.attributes.position;
  const points = [];
  for (let i = 0; i < positions.count; i++) {
    const point = [positions.getX(i), positions.getY(i), positions.getZ(i)];
    const e = mesh.matrixWorld.elements;
    points.push([0, 1, 2].map(k => e[k] * point[0] + e[4 + k] * point[1] + e[8 + k] * point[2] + e[12 + k]));
  }
  const mean = [0, 1, 2].map(k => points.reduce((sum, point) => sum + point[k], 0) / points.length);
  const covariance = [0, 1, 2].map(i =>
    [0, 1, 2].map(j => points.reduce((sum, point) => sum + (point[i] - mean[i]) * (point[j] - mean[j]), 0)),
  );
  return thinnestDirection(covariance);
}

test('every drive rotor turns about its own symmetry axis (no wobble)', async () => {
  const bytes = await readFile(new URL('../assets/runtime/bench-transmision.glb', import.meta.url));
  const gltf = await createModelLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  gltf.scene.updateMatrixWorld(true);
  const { x, y, z } = driveGeometry.axis;
  const length = Math.hypot(x, y, z);
  for (const name of ROTORS) {
    const node = gltf.scene.getObjectByName(name);
    assert.ok(node, name);
    assert.ok(node.quaternion.equals(node.quaternion.clone().identity()), `${name} carries no rotation`);
    let mesh = null;
    node.traverse(object => (mesh ??= object.isMesh ? object : null));
    const [ax, ay, az] = symmetryAxis(mesh);
    const cosine = Math.abs(ax * x + ay * y + az * z) / length;
    const degrees = (Math.acos(Math.min(1, cosine)) * 180) / Math.PI;
    assert.ok(degrees < TOLERANCE_DEG, `${name} axis is ${degrees.toFixed(2)}° off the drive axis`);
  }
  gltf.scene.traverse(object => object.isMesh && object.geometry.dispose());
});
