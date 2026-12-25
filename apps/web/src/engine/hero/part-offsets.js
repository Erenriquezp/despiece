// Per-part translation, visibility and rotation as RGBA32F data textures (each for the current and the
// previous frame), plus the pivot of each part: its bounds centre unless a caller moves it onto the
// part's axis. ADR 0005: slot-merged meshes moved by part textures.
import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three/webgpu';
import {
  Fn,
  attribute,
  cross,
  int,
  ivec2,
  normalLocal,
  positionGeometry,
  positionPrevious,
  textureLoad,
  uint,
} from 'three/tsl';

const MAX_WIDTH = 1024;

function createPartTexture(width, height, name) {
  const texture = new DataTexture(new Float32Array(width * height * 4), width, height, RGBAFormat, FloatType);
  texture.name = name;
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** `v` turned by the unit quaternion `q` (nodes). */
const rotated = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

export function createPartOffsets(count, boundsForPart) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`Invalid part count: ${count}`);
  const width = Math.min(count, MAX_WIDTH);
  const height = Math.ceil(count / width);
  const current = createPartTexture(width, height, 'hero-part-offsets');
  const previous = createPartTexture(width, height, 'hero-part-offsets-previous');
  const rotation = createPartTexture(width, height, 'hero-part-rotations');
  const rotationPrevious = createPartTexture(width, height, 'hero-part-rotations-previous');
  const pivots = createPartTexture(width, height, 'hero-part-pivots');
  const nextRotations = new Float32Array(count * 4);
  for (const { data } of [rotation.image, rotationPrevious.image, { data: nextRotations }])
    for (let w = 3; w < data.length; w += 4) data[w] = 1;
  const centrePivot = part => {
    const bounds = boundsForPart(part);
    for (let axis = 0; axis < 3; axis++) {
      pivots.image.data[part * 4 + axis] = (bounds[axis] + bounds[axis + 3]) * 0.5;
    }
  };
  for (let part = 0; part < count; part++) centrePivot(part);

  // `_part` arrives as a Uint32Array attribute (see hero-model.js), an unsigned vertex input on both backends.
  // Integer texel coordinates: textureLoad needs no sampler, so float textures work on WebGPU and WebGL2.
  const partId = attribute('_part', 'uint');
  const texel = ivec2(int(partId.mod(uint(width))), int(partId.div(uint(width))));
  // Vertex stage: turn and offset this frame's position and normal, and give the velocity pass last frame's position the
  // way three's SkinningNode does, so TRAA reprojects moving parts instead of smearing them.
  const positionFn = Fn(() => {
    const pivot = textureLoad(pivots, texel).xyz.toVar('heroPartCenter');
    const positionFor = (offsets, q) => {
      const offset = textureLoad(offsets, texel);
      const turned = rotated(q, positionGeometry.sub(pivot)).add(pivot);
      return offset.w.greaterThan(0.5).select(pivot, turned).add(offset.xyz);
    };
    const before = textureLoad(rotationPrevious, texel).toVar('heroPartRotationPrevious');
    positionPrevious.assign(positionFor(previous, before));
    const q = textureLoad(rotation, texel).toVar('heroPartRotation');
    normalLocal.assign(rotated(q, normalLocal));
    return positionFor(current, q);
  })();

  // Rotations rarely change: upload them for the two frames that carry a change into `previous`.
  let pendingRotations = 0;
  /** @param {number} part @param {{ x: number, y: number, z: number, w: number }} q unit quaternion */
  function setRotation(part, { x, y, z, w }) {
    nextRotations.set([x, y, z, w], part * 4);
    pendingRotations = 2;
  }

  /** Point a part turns about (and collapses onto when hidden). @param {number[]} point hero-root metres */
  function setPivot(part, point) {
    pivots.image.data.set(point, part * 4);
    pivots.needsUpdate = true;
  }

  /** Every part back to its modelled orientation and its own centre. */
  function resetRotations() {
    for (let part = 0; part < count; part++) {
      setRotation(part, { x: 0, y: 0, z: 0, w: 1 });
      centrePivot(part);
    }
    pivots.needsUpdate = true;
  }

  // Call once per rendered frame: what was drawn last frame becomes `previous`.
  function commit(offsets) {
    previous.image.data.set(current.image.data);
    current.image.data.set(offsets.subarray(0, count * 4));
    previous.needsUpdate = true;
    current.needsUpdate = true;
    if (pendingRotations === 0) return;
    pendingRotations -= 1;
    rotationPrevious.image.data.set(rotation.image.data);
    rotation.image.data.set(nextRotations);
    rotationPrevious.needsUpdate = true;
    rotation.needsUpdate = true;
  }

  function dispose() {
    for (const texture of [current, previous, rotation, rotationPrevious, pivots]) texture.dispose();
  }

  return {
    count,
    current,
    previous,
    rotation,
    rotationPrevious,
    pivots,
    nextRotations,
    positionFn,
    setRotation,
    setPivot,
    resetRotations,
    commit,
    dispose,
  };
}
