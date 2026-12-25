// Tileable surface maps built in code: no download, and sampled along three axes because the hero has
// no UVs. RG = tangent-space normal, B = fine height, A = broad smudges for roughness.
// docs/design/visual-and-render-design.md §4.2.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three/webgpu';

export const SURFACE_SIZE = 256;

/** Small deterministic generator, so every load builds the same surface. @param {number} seed */
function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) >>> 0;
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value noise that repeats every `cells` cells across the tile. */
function tileNoise(size, cells, seed) {
  const random = randomFrom(seed);
  const lattice = Float32Array.from({ length: cells * cells }, random);
  const out = new Float32Array(size * size);
  const ease = t => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const y0 = Math.floor(fy);
    const ty = ease(fy - y0);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const x0 = Math.floor(fx);
      const tx = ease(fx - x0);
      const at = (i, j) => lattice[(j % cells) * cells + (i % cells)];
      const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
      const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
      out[y * size + x] = top * (1 - ty) + bottom * ty;
    }
  }
  return out;
}

/** Distance to the border between the two nearest cells: the creases of grained leather. */
function tileCells(size, cells, seed) {
  const random = randomFrom(seed);
  const points = Array.from({ length: cells * cells }, () => [random(), random()]);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      let first = 9;
      let second = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(fx) + i;
          const cy = Math.floor(fy) + j;
          const [px, py] = points[((cy + cells) % cells) * cells + ((cx + cells) % cells)];
          const d = Math.hypot(cx + px - fx, cy + py - fy);
          if (d < first) [first, second] = [d, first];
          else if (d < second) second = d;
        }
      }
      out[y * size + x] = Math.min(1, (second - first) * 2.4);
    }
  }
  return out;
}

const HEIGHTS = {
  // Spark-eroded moulding texture: fine and even.
  moulded(size) {
    const a = tileNoise(size, 96, 11);
    const b = tileNoise(size, 40, 12);
    return a.map((value, i) => value * 0.65 + b[i] * 0.35);
  },
  // Cast and brushed metal: long scratches along one axis over a fine grain.
  brushed(size) {
    const random = randomFrom(21);
    const rows = Float32Array.from({ length: size }, random);
    const grain = tileNoise(size, 128, 22);
    const long = tileNoise(size, 6, 23);
    return grain.map((value, i) => {
      const y = Math.floor(i / size);
      return rows[y] * (0.35 + 0.4 * long[i]) + value * 0.25;
    });
  },
  leather(size) {
    const cells = tileCells(size, 22, 31);
    const grain = tileNoise(size, 110, 32);
    return cells.map((value, i) => Math.sqrt(value) * 0.85 + grain[i] * 0.15);
  },
};

export const SURFACES = Object.freeze(Object.keys(HEIGHTS));

/** RGBA bytes of a surface map. Pure, so tests can check that it tiles. */
export function surfacePixels(kind, size = SURFACE_SIZE) {
  const build = HEIGHTS[kind];
  if (!build) throw new RangeError(`Unknown surface: ${kind}`);
  const height = build(size);
  const smudge = tileNoise(size, 5, 41);
  const smear = tileNoise(size, 13, 42);
  const pixels = new Uint8Array(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  const byte = value => Math.round(Math.min(1, Math.max(0, value)) * 255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      pixels[i * 4] = byte(0.5 + (at(x - 1, y) - at(x + 1, y)) * 0.5);
      pixels[i * 4 + 1] = byte(0.5 + (at(x, y - 1) - at(x, y + 1)) * 0.5);
      pixels[i * 4 + 2] = byte(height[i]);
      pixels[i * 4 + 3] = byte(smudge[i] * 0.65 + smear[i] * 0.35);
    }
  }
  return pixels;
}

export function createSurfaceTexture(kind) {
  const texture = new DataTexture(surfacePixels(kind), SURFACE_SIZE, SURFACE_SIZE, RGBAFormat);
  texture.name = `surface-${kind}`;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// Every material of the same kind samples one texture; the last one to go frees it.
const shared = new Map();

export function acquireSurface(kind) {
  let entry = shared.get(kind);
  if (!entry) shared.set(kind, (entry = { texture: createSurfaceTexture(kind), users: 0 }));
  entry.users++;
  let released = false;
  return {
    texture: entry.texture,
    release() {
      if (released) return;
      released = true;
      if (--entry.users === 0) {
        entry.texture.dispose();
        shared.delete(kind);
      }
    },
  };
}
