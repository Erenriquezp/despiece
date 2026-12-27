// The visitor's sound: off until they turn it on, remembered, silent while the page is hidden, and
// never before the first gesture. Acts ask for a cue or for a running sound and need not know whether
// anything is audible. Short vibrations go with the cues and do not depend on the switch.
import { createAudioEngine } from './audio-engine.js';

export const SOUND_KEY = 'taller-moto:sonido:v1';

/** Milliseconds on, off, on… Taking a part is only heard. */
const PULSES = Object.freeze({
  snap: 14,
  reject: [16, 50, 16],
  done: [14, 60, 14, 60, 34],
});

/**
 * @typedef {'lift' | 'snap' | 'reject' | 'done'} Cue
 * @typedef {'wheel' | 'bench' | 'showroom'} Profile
 * @typedef {{ fraction: number, links: number }} Motion  speed over the nominal one, and chain links per second
 * @typedef {{ update(motion: Motion): void, stop(): void }} RunningSound
 */

/**
 * @param {{ storage: import('@despiece/assembly-core').StoragePort, reducedMotion?: boolean,
 *   createEngine?: () => ReturnType<typeof createAudioEngine>, vibrate?: (pattern: number | number[]) => void,
 *   hasGesture?: () => boolean, page?: Document }} options
 */
export function createSound({
  storage,
  reducedMotion = false,
  createEngine = createAudioEngine,
  vibrate = pattern => navigator.vibrate?.(pattern),
  hasGesture = () => navigator.userActivation?.hasBeenActive ?? true,
  page = document,
}) {
  let enabled = false;
  try {
    enabled = storage.getItem(SOUND_KEY) === 'on';
  } catch {
    // Blocked storage: the choice lasts for this visit.
  }
  let engine = null;
  let failed = false;
  const listeners = new Set();
  const counts = { lift: 0, snap: 0, reject: 0, done: 0 };
  let voices = 0;

  /** The audio engine when something may be heard now, or null. */
  function audible() {
    if (!enabled || failed || page.hidden || !hasGesture()) return null;
    if (!engine) {
      try {
        engine = createEngine();
      } catch (error) {
        console.warn('Sound unavailable:', error);
        failed = true;
        return null;
      }
    }
    engine.setAudible(true);
    return engine;
  }

  page.addEventListener('visibilitychange', () => {
    if (page.hidden) engine?.setAudible(false);
    else if (engine) audible();
  });

  const sound = {
    get enabled() {
      return enabled;
    },
    setEnabled(value) {
      if (value === enabled) return;
      enabled = value;
      try {
        storage.setItem(SOUND_KEY, value ? 'on' : 'off');
      } catch {
        // As above.
      }
      if (value)
        sound.cue('snap'); // what they asked for, right away
      else engine?.setAudible(false);
      for (const listener of listeners) listener(value);
    },
    /** @param {(enabled: boolean) => void} listener @returns {() => void} unsubscribe */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** @param {Cue} name @param {{ weight?: number }} [options] weight 0…1, from a clip to a whole block */
    cue(name, { weight = 0 } = {}) {
      if (PULSES[name] && !reducedMotion && hasGesture()) vibrate(PULSES[name]);
      const output = audible();
      if (!output) return;
      output.cue(name, weight);
      counts[name] += 1;
    },
    /** A sound that lasts while something turns: update() on every frame, stop() when it rests. */
    running(/** @type {Profile} */ profile) {
      let voice = null;
      const stop = () => {
        if (!voice) return;
        voice.release();
        voice = null;
        voices -= 1;
      };
      return {
        update(/** @type {Motion} */ motion) {
          const output = audible();
          if (!output) return stop();
          if (!voice) {
            voice = output.running(profile);
            voices += 1;
          }
          voice.update(motion);
        },
        stop,
      };
    },
    /** Read-only view for tests and the console. */
    get debug() {
      return { enabled, voices, counts: { ...counts }, context: engine?.state ?? null };
    },
  };
  return sound;
}

/** For whatever is mounted without sound. */
export const SILENCE = Object.freeze({ cue() {}, running: () => ({ update() {}, stop() {} }) });
