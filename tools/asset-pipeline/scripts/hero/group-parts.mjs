import { createHash } from 'node:crypto';
import { sceneRoots, transformPoint } from './geometry.mjs';
import { motionTracks, worldMatrices, worldMatrixAt } from './sample-motion.mjs';

// Contract: explode paths stay within 0.1 mm of the source motion.
const PATH_TOLERANCE = 1e-4;

function chordError(a, b, key) {
  const t = (key[0] - a[0]) / (b[0] - a[0]);
  return Math.hypot(...key.slice(1).map((value, axis) => value - a[axis + 1] - t * (b[axis + 1] - a[axis + 1])));
}

export function simplifyPath(path, toleranceMetres = 1e-4) {
  if (path.length < 3) return path.slice();
  const kept = [path[0]];
  function keepSegment(start, end) {
    let maxError = toleranceMetres;
    let split = -1;
    for (let i = start + 1; i < end; i++) {
      const error = chordError(path[start], path[end], path[i]);
      if (error > maxError) {
        maxError = error;
        split = i;
      }
    }
    if (split === -1) kept.push(path[end]);
    else {
      keepSegment(start, split);
      keepSegment(split, end);
    }
  }
  keepSegment(0, path.length - 1);
  return kept;
}

// Micrometres and millionths of the clip are far below what the eye or the contract (0.1 mm) can
// tell apart, and keep hero-parts.json small. Keys whose rounded times collide keep the later one.
const micro = value => Number(value.toFixed(6)) || 0;

export function roundPath(path) {
  const rounded = [];
  for (const key of path) {
    const next = key.map(micro);
    if (rounded.length && rounded.at(-1)[0] === next[0]) rounded[rounded.length - 1] = next;
    else rounded.push(next);
  }
  rounded[0] = [0, 0, 0, 0];
  return rounded;
}

function boundsOf(nodes, matrices) {
  const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const point = [0, 0, 0];
  for (const node of nodes) {
    const matrix = matrices.get(node);
    for (const primitive of node.getMesh().listPrimitives()) {
      const positions = primitive.getAttribute('POSITION');
      for (let i = 0; i < positions.getCount(); i++) {
        transformPoint(matrix, positions.getElement(i, point));
        for (let axis = 0; axis < 3; axis++) {
          bounds[axis] = Math.min(bounds[axis], point[axis]);
          bounds[axis + 3] = Math.max(bounds[axis + 3], point[axis]);
        }
      }
    }
  }
  return bounds;
}

function keyTimes(samplers, duration) {
  const times = new Set([0, duration]);
  for (const sampler of samplers) {
    for (const time of sampler.getInput().getArray()) {
      if (time > 0 && time < duration) times.add(time);
    }
  }
  return [...times].sort((a, b) => a - b);
}

function partPath(node, start, tracks, duration) {
  const samplers = [];
  for (let ancestor = node; ancestor; ancestor = ancestor.getParentNode()) {
    const translation = tracks.get(ancestor)?.translation;
    if (translation) samplers.push(translation);
  }
  const times = keyTimes(samplers, duration);
  const keyAt = seconds => {
    const world = worldMatrixAt(node, seconds, tracks);
    return [seconds / duration, world[12] - start[12], world[13] - start[13], world[14] - start[14]];
  };
  const path = [[0, 0, 0, 0]];
  function addSegment(a, b, from, to) {
    const first = keyAt(from + (to - from) / 3);
    const second = keyAt(from + (2 * (to - from)) / 3);
    const d1 = first.slice(1).map((value, axis) => value - (2 * a[axis + 1] + b[axis + 1]) / 3);
    const d2 = second.slice(1).map((value, axis) => value - (a[axis + 1] + 2 * b[axis + 1]) / 3);
    // The two interior Bézier control points bound cubic deviation from the chord.
    const error = Math.max(
      Math.hypot(...d1.map((value, axis) => 3 * value - 1.5 * d2[axis])),
      Math.hypot(...d2.map((value, axis) => 3 * value - 1.5 * d1[axis])),
    );
    if (error <= PATH_TOLERANCE) path.push(b);
    else {
      const mid = (from + to) / 2;
      const key = keyAt(mid);
      addSegment(a, key, from, mid);
      addSegment(key, b, mid, to);
    }
  }
  const steps = new Set(
    samplers
      .filter(sampler => sampler.getInterpolation() === 'STEP')
      .flatMap(sampler => Array.from(sampler.getInput().getArray()).slice(1)),
  );
  for (let i = 1; i < times.length; i++) {
    const from = times[i - 1];
    const to = times[i];
    const before = steps.has(to) ? to - Math.min((to - from) / 2, duration * 1e-9) : to;
    addSegment(path.at(-1), keyAt(before), from, before);
    if (before < to) path.push(keyAt(to));
  }
  return roundPath(simplifyPath(path, PATH_TOLERANCE));
}

export function groupParts(document, { clipSeconds = 10.1333 } = {}) {
  if (!Number.isFinite(clipSeconds) || clipSeconds <= 0) throw new Error('Hero clip duration must be positive.');
  const nodes = document.getRoot().listNodes();
  const order = new Map(nodes.map((node, index) => [node, index]));
  const meshNodes = nodes.filter(node => node.getMesh());
  const start = worldMatrices(document, 0);
  const tracks = motionTracks(document);
  const keys = keyTimes([...tracks.values()].flatMap(Object.values), clipSeconds);
  const times = keys.slice(1).flatMap((to, i) => {
    const from = keys[i];
    return [from + (to - from) / 3, from + (2 * (to - from)) / 3, to];
  });
  const hashes = new Map(meshNodes.map(node => [node, createHash('sha256')]));
  const offset = Buffer.alloc(24);
  for (const time of times) {
    const cache = new Map();
    for (const node of meshNodes) {
      const world = worldMatrixAt(node, time, tracks, cache);
      const original = start.get(node);
      if (world.subarray(0, 12).some((value, axis) => Math.abs(value - original[axis]) > 1e-6)) {
        throw new Error('The hero clip requires translation-only world motion.');
      }
      for (let axis = 0; axis < 3; axis++) {
        offset.writeDoubleLE(Math.round((world[12 + axis] - original[12 + axis]) * 1e6) || 0, axis * 8);
      }
      hashes.get(node).update(offset);
    }
  }
  const signatures = new Map([...hashes].map(([node, hash]) => [node, hash.digest('hex')]));
  const parts = [];
  for (const root of sceneRoots(document)) {
    const descendants = [];
    root.traverse(node => {
      if (node.getMesh()) descendants.push(node);
    });
    descendants.sort((a, b) => order.get(a) - order.get(b));
    const groups = new Map();
    for (const node of descendants) {
      const signature = signatures.get(node);
      if (!groups.has(signature)) groups.set(signature, []);
      groups.get(signature).push(node);
    }
    for (const grouped of groups.values()) {
      const assembledWorld = new Map(grouped.map(node => [node, start.get(node)]));
      parts.push({
        ordinal: parts.length + 1,
        root: root.getName(),
        meshNodes: grouped,
        assembledWorld,
        path: partPath(grouped[0], start.get(grouped[0]), tracks, clipSeconds),
        boundsAssembled: boundsOf(grouped, assembledWorld).map(micro),
      });
    }
  }
  return parts;
}
