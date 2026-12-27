// Per-part colour tints (system colours, Explore dimming) in one RGBA32F texture: rgb = target colour,
// a = how much of it replaces the slot colour. Same texel layout as part-offsets.js.
import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three/webgpu';
import { attribute, int, ivec2, mix, textureLoad, uint } from 'three/tsl';

const MAX_WIDTH = 1024;

export function createPartTints(count) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`Invalid part count: ${count}`);
  const width = Math.min(count, MAX_WIDTH);
  const height = Math.ceil(count / width);
  const texture = new DataTexture(new Float32Array(width * height * 4), width, height, RGBAFormat, FloatType);
  texture.name = 'hero-part-tints';
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  // Read once per vertex (a part's tint is constant) and hand the fragment stage a vec4 varying, so
  // the integer part id never needs flat interpolation.
  const partId = attribute('_part', 'uint');
  const tint = textureLoad(texture, ivec2(int(partId.mod(uint(width))), int(partId.div(uint(width))))).toVarying(
    'vHeroTint',
  );

  let dirty = false;
  return {
    texture,
    colorNode: baseColor => mix(baseColor, tint.rgb, tint.a),
    // A dimmed or tinted lamp stops glowing in the same proportion.
    glowNode: glow => glow.mul(tint.a.oneMinus()),
    set(index, r, g, b, amount) {
      texture.image.data.set([r, g, b, amount], index * 4);
      dirty = true;
    },
    commit() {
      if (!dirty) return;
      texture.needsUpdate = true;
      dirty = false;
    },
    dispose() {
      texture.dispose();
    },
  };
}
