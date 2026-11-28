function segmentDistanceSquared(x, y, z, edge, lengthSquared) {
  const [ex, ey, ez] = edge;
  const t = lengthSquared ? Math.max(0, Math.min(1, (x * ex + y * ey + z * ez) / lengthSquared)) : 0;
  return (x - t * ex) ** 2 + (y - t * ey) ** 2 + (z - t * ez) ** 2;
}

function triangleDistance(a, b, c) {
  const ab = b.map((value, axis) => value - a[axis]);
  const ac = c.map((value, axis) => value - a[axis]);
  const bc = c.map((value, axis) => value - b[axis]);
  const dot = (left, right) => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
  const ab2 = dot(ab, ab);
  const ac2 = dot(ac, ac);
  const bc2 = dot(bc, bc);
  const cross = dot(ab, ac);
  const determinant = ab2 * ac2 - cross ** 2;
  const [ax, ay, az] = a;
  const [bx, by, bz] = b;
  return ([px, py, pz]) => {
    const x = px - ax;
    const y = py - ay;
    const z = pz - az;
    if (determinant > 0) {
      const u = x * ab[0] + y * ab[1] + z * ab[2];
      const v = x * ac[0] + y * ac[1] + z * ac[2];
      const s = (ac2 * u - cross * v) / determinant;
      const t = (ab2 * v - cross * u) / determinant;
      if (s >= 0 && t >= 0 && s + t <= 1) {
        return (x - s * ab[0] - t * ac[0]) ** 2 + (y - s * ab[1] - t * ac[1]) ** 2 + (z - s * ab[2] - t * ac[2]) ** 2;
      }
    }
    return Math.min(
      segmentDistanceSquared(x, y, z, ab, ab2),
      segmentDistanceSquared(x, y, z, ac, ac2),
      segmentDistanceSquared(px - bx, py - by, pz - bz, bc, bc2),
    );
  };
}

export function triangleGrid(triangles) {
  if (!triangles.length) throw new Error('The palette contains no triangles.');
  const origin = [Infinity, Infinity, Infinity];
  const end = [-Infinity, -Infinity, -Infinity];
  for (const { points } of triangles) {
    for (const point of points) {
      for (let axis = 0; axis < 3; axis++) {
        origin[axis] = Math.min(origin[axis], point[axis]);
        end[axis] = Math.max(end[axis], point[axis]);
      }
    }
  }
  const size = Math.max(...end.map((value, axis) => value - origin[axis])) / 128 || 1;
  const bin = (value, axis) => Math.floor((value - origin[axis]) / size);
  const limits = end.map(bin);
  const key = (x, y, z) => (x * (limits[1] + 1) + y) * (limits[2] + 1) + z;
  const cells = new Map();
  const distances = triangles.map(({ points }, index) => {
    const lo = origin.map((_, axis) => bin(Math.min(...points.map(point => point[axis])), axis));
    const hi = origin.map((_, axis) => bin(Math.max(...points.map(point => point[axis])), axis));
    for (let x = lo[0]; x <= hi[0]; x++) {
      for (let y = lo[1]; y <= hi[1]; y++) {
        for (let z = lo[2]; z <= hi[2]; z++) {
          const cell = key(x, y, z);
          if (!cells.has(cell)) cells.set(cell, []);
          cells.get(cell).push(index);
        }
      }
    }
    return triangleDistance(...points);
  });
  const inspected = new Float64Array(triangles.length);
  let queryId = 0;

  return point => {
    queryId++;
    let nearest = Infinity;
    let best = Infinity;
    const center = point.map((value, axis) => Math.max(0, Math.min(limits[axis], bin(value, axis))));
    for (let radius = 0; radius <= Math.max(...limits); radius++) {
      const lo = center.map((value, axis) => Math.max(0, Math.min(limits[axis], value - radius)));
      const hi = center.map((value, axis) => Math.max(0, Math.min(limits[axis], value + radius)));
      for (let x = lo[0]; x <= hi[0]; x++) {
        for (let y = lo[1]; y <= hi[1]; y++) {
          const face = Math.abs(x - center[0]) === radius || Math.abs(y - center[1]) === radius;
          for (let z = lo[2]; z <= hi[2]; z++) {
            if (!face && Math.abs(z - center[2]) !== radius) continue;
            const candidates = cells.get(key(x, y, z));
            if (!candidates) continue;
            for (const candidate of candidates) {
              if (inspected[candidate] === queryId) continue;
              inspected[candidate] = queryId;
              const distance = distances[candidate](point);
              if (distance < best || (distance === best && candidate < nearest)) {
                best = distance;
                nearest = candidate;
              }
            }
          }
        }
      }
      // Every unvisited cell is beyond at least one face of the searched box.
      let outside = Infinity;
      for (let axis = 0; axis < 3; axis++) {
        let otherAxes = 0;
        for (let i = 0; i < 3; i++) {
          if (i !== axis) otherAxes += Math.max(0, origin[i] - point[i], point[i] - end[i]) ** 2;
        }
        if (lo[axis] > 0)
          outside = Math.min(outside, Math.max(0, point[axis] - origin[axis] - lo[axis] * size) ** 2 + otherAxes);
        if (hi[axis] < limits[axis])
          outside = Math.min(outside, Math.max(0, origin[axis] + (hi[axis] + 1) * size - point[axis]) ** 2 + otherAxes);
      }
      if (best < outside) return triangles[nearest].slot;
    }
    return triangles[nearest].slot;
  };
}
