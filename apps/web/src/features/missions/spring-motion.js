import { Matrix4, Vector3 } from 'three';

/**
 * The axis of a spring and where it ends, in its node's space.
 * @param {import('three').Object3D} spring a mesh, or a group with one mesh per finish (glTF primitives,
 *   which share the node's space)
 * @returns {{ axis: Vector3, end: number, length: number } | null} null when there is nothing to measure
 */
export function springFrame(spring) {
  const parts = [];
  spring.traverse(object => object.isMesh && parts.push(object.geometry.attributes.position));
  const count = parts.reduce((sum, part) => sum + part.count, 0);
  if (count === 0) return null;
  const forEachPoint = visit => {
    for (const part of parts) for (let i = 0; i < part.count; i++) visit(point.fromBufferAttribute(part, i));
  };
  const centroid = new Vector3(),
    point = new Vector3();
  forEachPoint(p => centroid.add(p));
  centroid.divideScalar(count);

  const axis = new Vector3(0, 1, 0);
  const direction = new Vector3();
  const covariance = new Float64Array(9);
  forEachPoint(p => {
    const { x, y, z } = p.sub(centroid);
    const coordinates = [x, y, z];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) covariance[row * 3 + col] += coordinates[row] * coordinates[col];
    }
  });
  for (let iteration = 0; iteration < 12; iteration++) {
    direction.set(
      covariance[0] * axis.x + covariance[1] * axis.y + covariance[2] * axis.z,
      covariance[3] * axis.x + covariance[4] * axis.y + covariance[5] * axis.z,
      covariance[6] * axis.x + covariance[7] * axis.y + covariance[8] * axis.z,
    );
    axis.copy(direction.normalize());
  }
  if (axis.y < 0) axis.negate();
  let start = Infinity,
    end = -Infinity;
  forEachPoint(p => {
    const projection = p.dot(axis);
    start = Math.min(start, projection);
    end = Math.max(end, projection);
  });
  return { axis, end, length: end - start };
}

export function compressionMatrix({ axis, end }, fraction, target = new Matrix4()) {
  const { x, y, z } = axis;
  const move = fraction * end;
  return target.set(
    1 - fraction * x * x,
    -fraction * x * y,
    -fraction * x * z,
    move * x,
    -fraction * y * x,
    1 - fraction * y * y,
    -fraction * y * z,
    move * y,
    -fraction * z * x,
    -fraction * z * y,
    1 - fraction * z * z,
    move * z,
    0,
    0,
    0,
    1,
  );
}
