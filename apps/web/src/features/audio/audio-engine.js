// The Web Audio graph behind sound.js: one context, one output with a limiter, and the voices.
import { createSamples } from './samples.js';
import { playCue } from './cues.js';
import { createRunningVoice } from './running-voice.js';

const LEVEL = 0.8;
const FADE = 0.03; // seconds, time constant

/** Everything the voices play goes through here. @param {BaseAudioContext} context */
export function createOutput(context) {
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 8;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  const master = context.createGain();
  master.gain.value = LEVEL;
  limiter.connect(master).connect(context.destination);
  return { input: limiter, master, samples: createSamples(context) };
}

export function createAudioEngine() {
  const context = new AudioContext({ latencyHint: 'interactive' });
  const { input, master, samples } = createOutput(context);
  let wanted = true;
  let timer = 0;
  return {
    get state() {
      return context.state;
    },
    /** Fade out and rest the context, or wake it up. */
    setAudible(value) {
      if (value && context.state !== 'running') context.resume().catch(() => {});
      if (value === wanted) return;
      wanted = value;
      clearTimeout(timer);
      master.gain.setTargetAtTime(value ? LEVEL : 0, context.currentTime, FADE);
      if (!value) timer = setTimeout(() => context.suspend().catch(() => {}), FADE * 6000);
    },
    /** @param {import('./sound.js').Cue} name @param {number} weight */
    cue: (name, weight) => playCue(context, input, samples, name, weight),
    /** @param {import('./sound.js').Profile} profile */
    running: profile => createRunningVoice(context, input, samples, profile),
  };
}
