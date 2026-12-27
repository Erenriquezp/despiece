import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryStorage } from '@despiece/assembly-core';
import { SOUND_KEY, createSound } from '../src/features/audio/sound.js';

/** The controller with fakes for everything the browser provides. */
function fixture({ saved, touched = true, broken = false, ...options } = {}) {
  const storage = createMemoryStorage(saved ? [[SOUND_KEY, saved]] : []);
  const log = [];
  const engines = [];
  const page = new EventTarget();
  page.hidden = false;
  const createEngine = () => {
    if (broken) throw new Error('no audio here');
    const engine = {
      audible: true,
      setAudible: value => (engine.audible = value),
      cue: name => log.push(name),
      running(profile) {
        log.push(`start ${profile}`);
        return { update: () => {}, release: () => log.push(`release ${profile}`) };
      },
    };
    engines.push(engine);
    return engine;
  };
  const pulses = [];
  const sound = createSound({
    storage,
    createEngine,
    vibrate: pattern => pulses.push(pattern),
    hasGesture: () => touched,
    page,
    ...options,
  });
  return { sound, storage, log, engines, pulses, page };
}

test('sound is off until the visitor asks for it, and nothing is created before', () => {
  const { sound, engines, log } = fixture();
  assert.equal(sound.enabled, false);
  sound.cue('snap');
  sound.running('showroom').update({ fraction: 1, links: 10 });
  assert.equal(engines.length, 0);
  assert.deepEqual(log, []);
});

test('turning it on confirms with a click and is remembered', () => {
  const { sound, storage, log } = fixture();
  const seen = [];
  sound.subscribe(value => seen.push(value));
  sound.setEnabled(true);
  assert.deepEqual(log, ['snap']);
  assert.deepEqual(seen, [true]);
  assert.equal(storage.getItem(SOUND_KEY), 'on');
  assert.equal(fixture({ saved: 'on' }).sound.enabled, true);
  sound.setEnabled(false);
  assert.equal(storage.getItem(SOUND_KEY), 'off');
});

test('a remembered choice still waits for the first gesture of the visit', () => {
  const { sound, engines } = fixture({ saved: 'on', touched: false });
  sound.cue('snap');
  sound.running('bench').update({ fraction: 1, links: 1 });
  assert.equal(engines.length, 0);
});

test('a running sound follows the switch while the machine keeps turning', () => {
  const { sound, log, engines } = fixture();
  const voice = sound.running('showroom');
  voice.update({ fraction: 1, links: 1 });
  sound.setEnabled(true);
  voice.update({ fraction: 1, links: 1 });
  voice.update({ fraction: 1, links: 1 });
  sound.setEnabled(false);
  assert.equal(engines[0].audible, false);
  voice.stop();
  voice.stop();
  assert.deepEqual(log, ['snap', 'start showroom', 'release showroom']);
});

test('a hidden page is silent and comes back as it was', () => {
  const { sound, engines, page } = fixture();
  sound.setEnabled(true);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(engines[0].audible, false);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(engines[0].audible, true);
});

test('pulses do not depend on the sound, and reduced motion drops them', () => {
  const { sound, pulses } = fixture();
  sound.cue('snap');
  sound.cue('reject');
  sound.cue('lift');
  assert.equal(pulses.length, 2, 'taking a part does not vibrate');
  const calm = fixture({ reducedMotion: true });
  calm.sound.cue('snap');
  assert.equal(calm.pulses.length, 0);
});

test('a browser without audio or storage keeps working in silence', t => {
  t.mock.method(console, 'warn', () => {});
  const { sound } = fixture({ broken: true });
  sound.setEnabled(true);
  sound.cue('snap');
  sound.running('bench').update({ fraction: 1, links: 1 });
  const blocked = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  const session = fixture({ storage: blocked }).sound;
  assert.equal(session.enabled, false);
  session.setEnabled(true);
  assert.equal(session.enabled, true);
});
