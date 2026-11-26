import { Matrix4, Vector3 } from 'three';

export function springFrame(geometry) {
  const positions = geometry.attributes.position;
  const centroid = new Vector3(),
    point = new Vector3();
  for (let i = 0; i < positions.count; i++) centroid.add(point.fromBufferAttribute(positions, i));
  centroid.divideScalar(positions.count);

  const axis = new Vector3(0, 1, 0);
  const direction = new Vector3();
  const covariance = new Float64Array(9);
  for (let i = 0; i < positions.count; i++) {
    const { x, y, z } = point.fromBufferAttribute(positions, i).sub(centroid);
    const coordinates = [x, y, z];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) covariance[row * 3 + col] += coordinates[row] * coordinates[col];
    }
  }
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
  for (let i = 0; i < positions.count; i++) {
    const projection = point.fromBufferAttribute(positions, i).dot(axis);
    start = Math.min(start, projection);
    end = Math.max(end, projection);
  }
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
