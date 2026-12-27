// Short waveforms computed once, so there is no sound file to download or to license.

/** Mulberry32: the same sounds on every visit. */
function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Idle: 8 four-stroke cycles a second (960 rpm). */
export const IDLE_CYCLES = 8;
const LOOP_CYCLES = 16;
const FIRINGS = [0, 270 / 720]; // a 90° V-twin fires unevenly: that is its rhythm

/** @param {BaseAudioContext} context */
export function createSamples(context) {
  const { sampleRate } = context;
  const random = createRandom(400);
  const noiseAt = () => random() * 2 - 1;
  /** @param {number} seconds @param {(data: Float32Array) => void} fill */
  const buffer = (seconds, fill) => {
    const result = context.createBuffer(1, Math.round(seconds * sampleRate), sampleRate);
    fill(result.getChannelData(0));
    return result;
  };

  const noise = buffer(1, data => {
    for (let i = 0; i < data.length; i++) data[i] = noiseAt();
  });

  // A chain link meeting the sprocket: a tiny plastic tick.
  const tick = buffer(0.03, data => {
    for (let i = 0; i < data.length; i++) {
      const t = i / sampleRate;
      const ring = Math.sin(2 * Math.PI * 2350 * t) * 0.6 + Math.sin(2 * Math.PI * 3720 * t) * 0.3;
      data[i] = (ring + noiseAt() * 0.5) * Math.exp(-t * 260) * Math.min(1, t * 8000);
    }
  });

  // The engine at idle. Each firing is a falling thump with a rough edge; its strength wanders a
  // little, and the tail of the last one wraps around so the loop has no seam.
  const engine = buffer(LOOP_CYCLES / IDLE_CYCLES, data => {
    const cycle = sampleRate / IDLE_CYCLES;
    const tail = Math.round(0.16 * sampleRate);
    for (let n = 0; n < LOOP_CYCLES; n++) {
      for (const [cylinder, at] of FIRINGS.entries()) {
        const start = Math.round((n + at) * cycle);
        const strength = (cylinder ? 0.82 : 1) * (0.88 + random() * 0.24);
        let rough = 0;
        for (let i = 0; i < tail; i++) {
          const t = i / sampleRate;
          rough += (noiseAt() - rough) * 0.3;
          const fall = 58 * t + (70 / 38) * (1 - Math.exp(-38 * t)); // 128 Hz falling to 58 Hz
          const thump = Math.sin(2 * Math.PI * fall) * Math.exp(-t * 24);
          const crack = rough * 2.4 * Math.exp(-t * 34);
          data[(start + i) % data.length] += strength * 0.6 * (thump + crack) * Math.min(1, t * 900);
        }
      }
    }
  });

  return { noise, tick, engine };
}
