// What turns while it turns: the model's little electric motor, the chain ticking link by link, the
// tyre rolling and, in the showroom, an engine that comes to life on top of them.
import { engineAt } from '../../domain/engine-sound.js';

/** Level of each layer. */
const PROFILES = Object.freeze({
  wheel: { motor: 0, tick: 0, roll: 0.2, engine: 0 },
  bench: { motor: 0.1, tick: 0.3, roll: 0.03, engine: 0 },
  showroom: { motor: 0.12, tick: 0.2, roll: 0.05, engine: 0.34 },
});
const GLIDE = 0.05; // seconds: values arrive once per frame
const AHEAD = 0.2; // seconds of ticks booked on the audio clock, so slow frames do not break the rhythm
const DUCK = 0.7; // how much of the motor the engine covers

/**
 * @param {BaseAudioContext} context
 * @param {AudioNode} output
 * @param {ReturnType<typeof import('./samples.js').createSamples>} samples
 * @param {import('./sound.js').Profile} profile
 */
export function createRunningVoice(context, output, samples, profile) {
  const levels = PROFILES[profile];
  const started = context.currentTime;
  const bus = context.createGain();
  bus.connect(output);
  const sources = [];
  const gainInto = (destination, value = 0) => {
    const gain = context.createGain();
    gain.gain.value = value;
    gain.connect(destination);
    return gain;
  };
  const filterInto = (destination, type, frequency, Q = 0.7) => {
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = Q;
    filter.connect(destination);
    return filter;
  };
  const loop = (buffer, destination) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(destination);
    source.start();
    sources.push(source);
    return source;
  };
  const tone = (type, destination) => {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = 40;
    oscillator.connect(destination);
    oscillator.start();
    sources.push(oscillator);
    return oscillator;
  };

  const layers = {};
  if (levels.motor) {
    const gain = gainInto(bus);
    const body = filterInto(gain, 'lowpass', 900);
    layers.motor = { gain, hum: tone('sawtooth', body), whine: tone('sine', gainInto(gain, 0.3)) };
  }
  if (levels.roll) {
    const gain = gainInto(bus);
    const filter = filterInto(gain, 'bandpass', 300);
    loop(samples.noise, filter);
    layers.roll = { gain, filter };
  }
  if (levels.engine) {
    const gain = gainInto(bus);
    // Exhaust: warm distortion gives small speakers something to play, and a resonance its body.
    const pipe = filterInto(gain, 'peaking', 210, 1.1);
    pipe.gain.value = 5;
    const drive = context.createWaveShaper();
    drive.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 2.6));
    drive.connect(pipe);
    const filter = filterInto(drive, 'lowpass', 600);
    layers.engine = { gain, filter, source: loop(samples.engine, filter) };
  }

  let nextTick = started;
  function bookTicks(rate) {
    if (!levels.tick || rate <= 0) return;
    const now = context.currentTime;
    if (nextTick < now) nextTick = now;
    while (nextTick < now + AHEAD) {
      const source = context.createBufferSource();
      source.buffer = samples.tick;
      source.playbackRate.value = 0.92 + Math.random() * 0.16;
      source.connect(gainInto(bus, levels.tick * (0.7 + Math.random() * 0.3)));
      source.start(nextTick);
      nextTick += 1 / rate;
    }
  }

  const glide = (param, value) => param.setTargetAtTime(value, context.currentTime, GLIDE);

  return {
    /** @param {import('./sound.js').Motion} motion */
    update({ fraction, links }) {
      const speed = Math.max(0, fraction);
      let cover = 0;
      if (layers.engine) {
        const { rate, gain, cutoff } = engineAt(speed, context.currentTime - started);
        glide(layers.engine.source.playbackRate, rate);
        glide(layers.engine.filter.frequency, cutoff);
        glide(layers.engine.gain.gain, gain * levels.engine);
        cover = gain * DUCK;
      }
      if (layers.motor) {
        glide(layers.motor.hum.frequency, 45 + 75 * speed);
        glide(layers.motor.whine.frequency, 260 + 420 * speed);
        glide(layers.motor.gain.gain, levels.motor * Math.min(1, speed * 2) * (1 - cover));
      }
      if (layers.roll) {
        glide(layers.roll.filter.frequency, 260 + 420 * speed);
        glide(layers.roll.gain.gain, levels.roll * Math.min(1, speed));
      }
      bookTicks(links);
    },
    release() {
      const now = context.currentTime;
      bus.gain.setTargetAtTime(0, now, 0.04);
      for (const source of sources) source.stop(now + 0.4);
      if (sources[0]) sources[0].onended = () => bus.disconnect();
    },
  };
}
