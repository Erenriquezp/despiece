// One-off sounds of the build. A kit part goes home in two clicks: the clip bends, then it seats.

/** Bright, dry noise: plastic against plastic. */
function click(context, output, samples, { at, frequency, level, decay }) {
  const source = context.createBufferSource();
  source.buffer = samples.noise;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 1.4;
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, at);
  gain.gain.exponentialRampToValueAtTime(1e-4, at + decay);
  source.connect(filter).connect(gain).connect(output);
  source.start(at, Math.random() * 0.8);
  source.stop(at + decay + 0.01);
}

/** The body of the part answering: a tone that falls and dies. */
function knock(context, output, { at, from, to, level, decay, type = 'sine' }) {
  const tone = context.createOscillator();
  tone.type = type;
  tone.frequency.setValueAtTime(from, at);
  tone.frequency.exponentialRampToValueAtTime(to, at + decay);
  const gain = context.createGain();
  gain.gain.setValueAtTime(1e-4, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.003);
  gain.gain.exponentialRampToValueAtTime(1e-4, at + decay);
  tone.connect(gain).connect(output);
  tone.start(at);
  tone.stop(at + decay + 0.01);
}

const CUES = {
  lift({ click, now, vary }) {
    click({ at: now, frequency: 3200 * vary, level: 1.6, decay: 0.024 });
  },
  snap({ click, knock, now, vary, weight }) {
    const seat = now + 0.032 + 0.02 * weight;
    click({ at: now, frequency: (3800 - 1200 * weight) * vary, level: 0.4, decay: 0.016 });
    click({ at: seat, frequency: (2400 - 1000 * weight) * vary, level: 0.9, decay: 0.03 + 0.03 * weight });
    knock({
      at: seat,
      from: (460 - 290 * weight) * vary,
      to: (260 - 170 * weight) * vary,
      level: 0.32 + 0.28 * weight,
      decay: 0.07 + 0.11 * weight,
    });
  },
  reject({ click, knock, now, vary }) {
    for (const [delay, level] of [
      [0, 0.3],
      [0.095, 0.22],
    ]) {
      const at = now + delay;
      click({ at, frequency: 620 * vary, level: level * 0.8, decay: 0.03 });
      knock({ at, from: 190 * vary, to: 120 * vary, level, decay: 0.08, type: 'triangle' });
    }
  },
  done(tools) {
    CUES.snap(tools);
    // The last turns of a ratchet, then the tool rings.
    const { click, knock, now } = tools;
    for (let i = 0; i < 5; i++)
      click({
        at: now + 0.24 + i * (0.05 + i * 0.006),
        frequency: 2900 + i * 130,
        level: 0.3 + i * 0.05,
        decay: 0.014,
      });
    for (const [frequency, level, decay] of [
      [1046, 0.12, 0.9],
      [1568, 0.08, 0.7],
      [2794, 0.03, 0.4],
    ])
      knock({ at: now + 0.6, from: frequency, to: frequency * 0.998, level, decay });
  },
};

/**
 * @param {BaseAudioContext} context
 * @param {AudioNode} output
 * @param {ReturnType<typeof import('./samples.js').createSamples>} samples
 * @param {import('./sound.js').Cue} name
 * @param {number} weight
 */
export function playCue(context, output, samples, name, weight) {
  CUES[name]({
    now: context.currentTime + 0.005,
    vary: 0.96 + Math.random() * 0.08, // no two parts sound exactly alike
    weight,
    click: options => click(context, output, samples, options),
    knock: options => knock(context, output, options),
  });
}
