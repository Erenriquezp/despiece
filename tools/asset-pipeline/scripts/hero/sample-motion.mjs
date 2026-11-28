import { MathUtils } from '@gltf-transform/core';

export function sampleTrack(sampler, seconds) {
  const times = sampler.getInput().getArray();
  const output = sampler.getOutput();
  const interpolation = sampler.getInterpolation();
  const cubic = interpolation === 'CUBICSPLINE';
  const valueAt = index => output.getElement(cubic ? 3 * index + 1 : index, []);
  if (seconds <= times[0]) return valueAt(0);
  if (seconds >= times.at(-1)) return valueAt(times.length - 1);

  let low = 0;
  let high = times.length - 1;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (times[mid] <= seconds) low = mid;
    else high = mid;
  }
  const a = valueAt(low);
  if (interpolation === 'STEP' || seconds === times[low]) return a;
  const b = valueAt(high);
  const duration = times[high] - times[low];
  const t = (seconds - times[low]) / duration;
  if (cubic) {
    const outgoing = output.getElement(3 * low + 2, []);
    const incoming = output.getElement(3 * high, []);
    const t2 = t * t;
    const t3 = t2 * t;
    const result = a.map(
      (value, axis) =>
        (2 * t3 - 3 * t2 + 1) * value +
        (t3 - 2 * t2 + t) * duration * outgoing[axis] +
        (-2 * t3 + 3 * t2) * b[axis] +
        (t3 - t2) * duration * incoming[axis],
    );
    return result.length === 4 ? normalizeQuaternion(result) : result;
  }
  // VEC4 animation outputs are rotations. glTF requires shortest-arc interpolation.
  if (a.length === 4) {
    const dot = a.reduce((sum, value, axis) => sum + value * b[axis], 0);
    const angle = Math.acos(Math.min(1, Math.abs(dot)));
    if (angle > 1e-6) {
      const left = Math.sin((1 - t) * angle) / Math.sin(angle);
      const right = (Math.sign(dot || 1) * Math.sin(t * angle)) / Math.sin(angle);
      return a.map((value, axis) => left * value + right * b[axis]);
    }
    const sign = Math.sign(dot || 1);
    return normalizeQuaternion(a.map((value, axis) => value + t * (sign * b[axis] - value)));
  }
  return a.map((value, axis) => value + t * (b[axis] - value));
}

function normalizeQuaternion(quaternion) {
  const length = Math.hypot(...quaternion);
  return quaternion.map(value => value / length);
}

export function motionTracks(document) {
  const tracks = new Map();
  for (const channel of document.getRoot().listAnimations()[0]?.listChannels() ?? []) {
    const node = channel.getTargetNode();
    const target = channel.getTargetPath();
    if (target === 'weights') continue;
    if (!tracks.has(node)) tracks.set(node, {});
    tracks.get(node)[target] = channel.getSampler();
  }
  return tracks;
}

function multiply(a, b) {
  const out = new Float64Array(16);
  for (let i = 0; i < 16; i++) {
    const row = i % 4;
    const col = i - row;
    out[i] = a[row] * b[col] + a[row + 4] * b[col + 1] + a[row + 8] * b[col + 2] + a[row + 12] * b[col + 3];
  }
  return out;
}

export function worldMatrixAt(node, seconds, tracks, cache = new Map()) {
  if (cache.has(node)) return cache.get(node);
  const channels = tracks.get(node);
  const { translation, rotation, scale } = channels ?? {};
  const quaternion = rotation ? sampleTrack(rotation, seconds) : node.getRotation();
  const length = Math.hypot(...quaternion);
  const local = MathUtils.compose(
    translation ? sampleTrack(translation, seconds) : node.getTranslation(),
    quaternion.map(value => value / length),
    scale ? sampleTrack(scale, seconds) : node.getScale(),
    new Float64Array(16),
  );
  const parent = node.getParentNode();
  const world = parent ? multiply(worldMatrixAt(parent, seconds, tracks, cache), local) : local;
  cache.set(node, world);
  return world;
}

export function worldMatrices(document, seconds) {
  const tracks = motionTracks(document);
  const matrices = new Map();
  for (const node of document.getRoot().listNodes()) worldMatrixAt(node, seconds, tracks, matrices);
  return matrices;
}
