import { MathUtils } from '@gltf-transform/core';
import { sceneRoots, transformPoint } from './geometry.mjs';
import { worldMatrices } from './sample-motion.mjs';

export function vertexCloud(meshes, cellMetres) {
  const cells = new Set();
  const coordinates = [];
  const point = [0, 0, 0];
  for (const { mesh, matrix } of meshes) {
    for (const primitive of mesh.listPrimitives()) {
      const positions = primitive.getAttribute('POSITION');
      for (let index = 0; index < positions.getCount(); index++) {
        transformPoint(matrix, positions.getElement(index, point));
        const key = point.map(value => Math.floor(value / cellMetres)).join(',');
        if (cells.has(key)) continue;
        cells.add(key);
        coordinates.push(...point);
      }
    }
  }
  return Float32Array.from(coordinates);
}

export function documentMeshes(document) {
  const meshes = [];
  const matrices = worldMatrices(document, 0);
  for (const root of sceneRoots(document)) {
    root.traverse(node => {
      if (node.getMesh()) meshes.push({ node, mesh: node.getMesh(), matrix: matrices.get(node) });
    });
  }
  return meshes;
}

function nearestIndex(points) {
  const indices = Int32Array.from({ length: points.length / 3 }, (_, i) => i * 3);
  function partition(start, end, mid, axis) {
    // Quickselect puts the median on the splitting plane without sorting the subtree.
    while (start < end) {
      const pivot = points[indices[(start + end) >> 1] + axis];
      let low = start;
      let high = end;
      while (low <= high) {
        while (points[indices[low] + axis] < pivot) low++;
        while (points[indices[high] + axis] > pivot) high--;
        if (low <= high) {
          const previous = indices[low];
          indices[low++] = indices[high];
          indices[high--] = previous;
        }
      }
      if (mid <= high) end = high;
      else if (mid >= low) start = low;
      else return;
    }
  }
  function split(start, end, axis) {
    if (start >= end) return;
    const mid = (start + end) >> 1;
    partition(start, end, mid, axis);
    split(start, mid - 1, (axis + 1) % 3);
    split(mid + 1, end, (axis + 1) % 3);
  }
  split(0, indices.length - 1, 0);
  return (point, match) => {
    let best = Infinity;
    let nearest = -1;
    function visit(start, end, axis) {
      if (start > end) return;
      const mid = (start + end) >> 1;
      const offset = indices[mid];
      const dx = point[0] - points[offset];
      const dy = point[1] - points[offset + 1];
      const dz = point[2] - points[offset + 2];
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < best) {
        best = distance;
        nearest = offset;
      }
      const delta = point[axis] - points[offset + axis];
      const nextAxis = (axis + 1) % 3;
      if (delta < 0) {
        visit(start, mid - 1, nextAxis);
        if (delta * delta < best) visit(mid + 1, end, nextAxis);
      } else {
        visit(mid + 1, end, nextAxis);
        if (delta * delta < best) visit(start, mid - 1, nextAxis);
      }
    }
    visit(0, indices.length - 1, 0);
    match.source = nearest;
    match.distance = best;
  };
}

function centers(points) {
  const axes = Array.from({ length: 3 }, (_, axis) =>
    Float32Array.from({ length: points.length / 3 }, (_, i) => points[i * 3 + axis]).sort(),
  );
  return [
    axes.map(values => values.reduce((sum, value) => sum + value, 0) / values.length),
    axes.map(values => (values[Math.floor(values.length * 0.12)] + values[Math.floor(values.length * 0.88)]) / 2),
    axes.map(values => (values[0] + values.at(-1)) / 2),
  ];
}

function dominantEigenvector(matrix) {
  const vectors = Array.from({ length: 4 }, (_, row) => Array.from({ length: 4 }, (_, col) => Number(row === col)));
  for (let step = 0; step < 40; step++) {
    let p = 0;
    let q = 1;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        if (Math.abs(matrix[i][j]) > Math.abs(matrix[p][q])) [p, q] = [i, j];
      }
    }
    if (Math.abs(matrix[p][q]) < 1e-15) break;
    const angle = Math.atan2(2 * matrix[p][q], matrix[q][q] - matrix[p][p]) / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < 4; i++) {
      [matrix[i][p], matrix[i][q]] = [c * matrix[i][p] - s * matrix[i][q], s * matrix[i][p] + c * matrix[i][q]];
      [vectors[i][p], vectors[i][q]] = [c * vectors[i][p] - s * vectors[i][q], s * vectors[i][p] + c * vectors[i][q]];
    }
    for (let j = 0; j < 4; j++) {
      [matrix[p][j], matrix[q][j]] = [c * matrix[p][j] - s * matrix[q][j], s * matrix[p][j] + c * matrix[q][j]];
    }
  }
  const best = matrix.reduce((index, row, i) => (row[i] > matrix[index][index] ? i : index), 0);
  return vectors.map(row => row[best]);
}

function fitSimilarity(source, palette, matches, count) {
  const from = [0, 0, 0];
  const to = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const match = matches[i];
    for (let axis = 0; axis < 3; axis++) {
      from[axis] += palette[match.palette + axis] / count;
      to[axis] += source[match.source + axis] / count;
    }
  }
  const covariance = Array.from({ length: 3 }, () => [0, 0, 0]);
  let variance = 0;
  for (let i = 0; i < count; i++) {
    const match = matches[i];
    for (let row = 0; row < 3; row++) {
      const x = palette[match.palette + row] - from[row];
      variance += x * x;
      for (let col = 0; col < 3; col++) covariance[row][col] += x * (source[match.source + col] - to[col]);
    }
  }
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = covariance;
  // Horn's quaternion fit gives the proper rotation of the centered correspondences.
  const [w, x, y, z] = dominantEigenvector([
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, xz + zx],
    [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
    [xy - yx, xz + zx, yz + zy, -xx - yy + zz],
  ]);
  const matrix = MathUtils.compose([0, 0, 0], [x, y, z, w], [1, 1, 1], new Float64Array(16));
  let cross = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) cross += matrix[row + col * 4] * covariance[col][row];
  }
  const scale = variance && cross > 0 ? cross / variance : 1;
  for (let i = 0; i < 12; i++) matrix[i] *= scale;
  const mapped = transformPoint(matrix, from);
  for (let axis = 0; axis < 3; axis++) matrix[12 + axis] = to[axis] - mapped[axis];
  return matrix;
}

export function registerPalette(sourcePoints, palettePoints) {
  if ([sourcePoints, palettePoints].some(points => points.length < 9 || points.length % 3)) {
    throw new Error('Palette registration requires at least three XYZ points per cloud.');
  }
  const nearest = nearestIndex(sourcePoints);
  const point = [0, 0, 0];
  const paletteCount = palettePoints.length / 3;
  const makeMatches = count =>
    Array.from({ length: count }, (_, i) => ({ palette: 3 * Math.floor((i * paletteCount) / count) }));
  function measure(matrix, matches) {
    for (const match of matches) {
      const offset = match.palette;
      point[0] = palettePoints[offset];
      point[1] = palettePoints[offset + 1];
      point[2] = palettePoints[offset + 2];
      nearest(transformPoint(matrix, point), match);
    }
    matches.sort((a, b) => a.distance - b.distance);
    const count = Math.ceil(matches.length * 0.8);
    let squared = 0;
    for (let i = 0; i < count; i++) squared += matches[i].distance;
    return { count, rmsMetres: Math.sqrt(squared / count) };
  }
  const sourceCenters = centers(sourcePoints);
  const paletteCenters = centers(palettePoints);
  const probes = makeMatches(Math.min(paletteCount, 4_000));
  const seeds = sourceCenters.map((center, i) => {
    const translation = center.map((value, axis) => value - paletteCenters[i][axis]);
    const matrix = MathUtils.compose(translation, [0, 0, 0, 1], [1, 1, 1], new Float64Array(16));
    return { matrix, rms: measure(matrix, probes).rmsMetres };
  });
  let { matrix } = seeds.sort((a, b) => a.rms - b.rms)[0];
  const matches = makeMatches(Math.min(paletteCount, 24_000));
  let previousRms = Infinity;
  for (let iteration = 0; iteration < 100; iteration++) {
    const { rmsMetres, count } = measure(matrix, matches);
    if (Math.abs(previousRms - rmsMetres) < 1e-8) break;
    previousRms = rmsMetres;
    matrix = fitSimilarity(sourcePoints, palettePoints, matches, count);
  }
  const all = makeMatches(paletteCount);
  const { rmsMetres } = measure(matrix, all);
  const inlierRatio = all.filter(match => match.distance <= 0.001 ** 2).length / all.length;
  return { matrix, rmsMetres, inlierRatio };
}
