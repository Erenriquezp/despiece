import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createModelLoader } from '../src/engine/model-loader.js';
import { turnRotor } from '../src/features/missions/drive-motion.js';

const ROTORS = ['pinon', 'corona', 'rin_trasero', 'rueda_trasera'];
const TOLERANCE_DEG = 0.5;
const TURN = Math.PI / 2; // a quarter turn: turning about the bench's Z would tilt each axis by ~14°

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

test('a turned drive rotor keeps its symmetry axis and its place (no wobble)', async () => {
  const bytes = await readFile(new URL('../assets/runtime/bench-transmision.glb', import.meta.url));
  const gltf = await createModelLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  gltf.scene.updateMatrixWorld(true);
  for (const name of ROTORS) {
    const node = gltf.scene.getObjectByName(name);
    assert.ok(node, name);
    // A node has one mesh per finish; the largest one is the ring, the others may be lettering.
    let mesh = null;
    const size = object => object.geometry.attributes.position.count;
    node.traverse(object => {
      if (object.isMesh && (!mesh || size(object) > size(mesh))) mesh = object;
    });
    const before = symmetryAxis(mesh);
    const position = node.position.clone();
    turnRotor(node, node.quaternion.clone(), TURN);
    gltf.scene.updateMatrixWorld(true);
    const after = symmetryAxis(mesh);
    const cosine = Math.abs(before[0] * after[0] + before[1] * after[1] + before[2] * after[2]);
    const degrees = (Math.acos(Math.min(1, cosine)) * 180) / Math.PI;
    assert.ok(degrees < TOLERANCE_DEG, `${name} axis moved ${degrees.toFixed(2)}° when turned`);
    assert.ok(node.position.equals(position), `${name} stays in place`);
  }
  gltf.scene.traverse(object => object.isMesh && object.geometry.dispose());
});
