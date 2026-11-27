// Per-part explode offsets as two RGBA32F data textures (this frame and the previous one) and the
// vertex function that applies them. ADR 0005: slot-merged meshes moved by a part offset texture.
import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three/webgpu';
import { Fn, attribute, int, ivec2, positionGeometry, positionPrevious, textureLoad, uint } from 'three/tsl';

const MAX_WIDTH = 1024;

function createOffsetTexture(width, height, name) {
  const texture = new DataTexture(new Float32Array(width * height * 4), width, height, RGBAFormat, FloatType);
  texture.name = name;
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export function createPartOffsets(count) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`Invalid part count: ${count}`);
  const width = Math.min(count, MAX_WIDTH);
  const height = Math.ceil(count / width);
  const current = createOffsetTexture(width, height, 'hero-part-offsets');
  const previous = createOffsetTexture(width, height, 'hero-part-offsets-previous');

  // `_part` arrives as a Uint32Array attribute (see hero-model.js), an unsigned vertex input on both backends.
  // Integer texel coordinates: textureLoad needs no sampler, so float textures work on WebGPU and WebGL2.
  const partId = attribute('_part', 'uint');
  const texel = ivec2(int(partId.mod(uint(width))), int(partId.div(uint(width))));
  // Vertex stage: offset this frame's position, and give the velocity pass last frame's position the
  // way three's SkinningNode does, so TRAA reprojects moving parts instead of smearing them.
  const positionFn = Fn(() => {
    positionPrevious.assign(positionGeometry.add(textureLoad(previous, texel).xyz));
    return positionGeometry.add(textureLoad(current, texel).xyz);
  })();

  // Call once per rendered frame: what was drawn last frame becomes `previous`.
  function commit(offsets) {
    previous.image.data.set(current.image.data);
    current.image.data.set(offsets.subarray(0, count * 4));
    previous.needsUpdate = true;
    current.needsUpdate = true;
  }

  function dispose() {
    current.dispose();
    previous.dispose();
  }

  return { count, current, previous, positionFn, commit, dispose };
}
