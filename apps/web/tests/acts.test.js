import test from 'node:test';
import assert from 'node:assert/strict';
import { createActSwitcher } from '../src/features/experience/acts.js';

function fakeActs() {
  const log = [];
  const listeners = new Set();
  const factory = name => (context, route) => {
    log.push(`mount ${name}${route.system ? ` ${route.system}` : ''}`);
    const listener = () => {};
    listeners.add(listener);
    return {
      ...(name === 'explore' && { select: route => log.push(`select ${route.system}`) }),
      dispose: () => {
        log.push(`dispose ${name}`);
        listeners.delete(listener);
      },
    };
  };
  return { log, listeners, factories: { intro: factory('intro'), explore: factory('explore') } };
}

test('switching acts disposes the previous one first and keeps exactly one mounted', async () => {
  const { log, listeners, factories } = fakeActs();
  const acts = createActSwitcher(factories);
  await acts.show({ act: 'intro' }, {});
  await acts.show({ act: 'explore', system: null }, {});
  await acts.show({ act: 'intro' }, {});
  assert.deepEqual(log, ['mount intro', 'dispose intro', 'mount explore', 'dispose explore', 'mount intro']);
  assert.equal(listeners.size, 1, 'no leaked listeners');
  assert.equal(acts.current(), 'intro');
});

test('a new system inside Explore selects instead of remounting', async () => {
  const { log, factories } = fakeActs();
  const acts = createActSwitcher(factories);
  await acts.show({ act: 'explore', system: null }, {});
  await acts.show({ act: 'explore', system: 'motor' }, {});
  await acts.show({ act: 'explore', system: null }, {});
  assert.deepEqual(log, ['mount explore', 'select motor', 'select null']);
});

test('showing the same intro again does nothing', async () => {
  const { log, factories } = fakeActs();
  const acts = createActSwitcher(factories);
  await acts.show({ act: 'intro' }, {});
  await acts.show({ act: 'intro' }, {});
  assert.deepEqual(log, ['mount intro']);
});

test('dispose tears down the current act', async () => {
  const { log, factories } = fakeActs();
  const acts = createActSwitcher(factories);
  await acts.show({ act: 'intro' }, {});
  acts.dispose();
  assert.deepEqual(log, ['mount intro', 'dispose intro']);
  assert.equal(acts.current(), null);
});

const turn = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
  let resolve;
  const promise = new Promise(done => (resolve = done));
  return { promise, resolve };
}

function fakeStage() {
  const state = {};
  const log = [];
  return {
    state,
    log,
    apply(label, changes) {
      const previous = { ...state };
      Object.assign(state, changes);
      log.push(label);
      return () => {
        for (const key of Object.keys(changes)) {
          if (Object.hasOwn(previous, key)) state[key] = previous[key];
          else delete state[key];
        }
        log.push(`restore ${label}`);
      };
    },
  };
}

function leavingAct({ stage }) {
  const dispose = stage.apply('mount explore', { camera: 'explore', controls: 'orbit', tints: 'systems' });
  return {
    dispose,
    select: route => stage.log.push(['select', route]),
    async leave(next, { signal }) {
      const restore = stage.apply(`leave for ${next.act}`, { camera: 'flight', controls: null, tints: 'dimmed' });
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
      restore();
    },
  };
}

test('leave finishes before the next act mounts', async () => {
  const stage = fakeStage();
  const leaving = deferred();
  const acts = createActSwitcher({
    intro: () => ({
      dispose: stage.apply('mount intro', { camera: 'story' }),
      async leave(next) {
        stage.log.push(`leave for ${next.act}`);
        await leaving.promise;
        stage.log.push('leave finished');
      },
    }),
    explore: () => ({ dispose: stage.apply('mount explore', { camera: 'explore' }) }),
  });

  await acts.show({ act: 'intro' }, { stage });
  const switching = acts.show({ act: 'explore' }, { stage });
  await turn();
  assert.equal(acts.current(), 'intro');
  assert.deepEqual(stage.log, ['mount intro', 'leave for explore']);
  leaving.resolve();
  await switching;
  assert.deepEqual(stage.log, [
    'mount intro',
    'leave for explore',
    'leave finished',
    'restore mount intro',
    'mount explore',
  ]);
  assert.deepEqual(stage.state, { camera: 'explore' });
});

test('a newer show aborts a pending leave and waits for the stage to be restored', async () => {
  const stage = fakeStage();
  const acts = createActSwitcher({
    explore: ({ stage }) => {
      const act = leavingAct({ stage });
      return {
        ...act,
        leave(next, options) {
          if (next.act === 'mission') return act.leave(next, options);
          assert.deepEqual(stage.state, { camera: 'explore', controls: 'orbit', tints: 'systems' });
          stage.log.push('leave for intro');
          return Promise.resolve();
        },
      };
    },
    mission: () => ({ dispose: stage.apply('mount mission', { content: 'bench' }) }),
    intro: () => ({ dispose: stage.apply('mount intro', { camera: 'story' }) }),
  });

  await acts.show({ act: 'explore' }, { stage });
  const first = acts.show({ act: 'mission', mission: 'rueda' }, { stage });
  await turn();
  assert.deepEqual(stage.state, { camera: 'flight', controls: null, tints: 'dimmed' });
  await Promise.all([first, acts.show({ act: 'intro' }, { stage })]);
  assert.deepEqual(stage.log, [
    'mount explore',
    'leave for mission',
    'restore leave for mission',
    'leave for intro',
    'restore mount explore',
    'mount intro',
  ]);
  assert.deepEqual(stage.state, { camera: 'story' });
});

test('a newer show cancels a pending mount and waits for its stage mutations to roll back', async () => {
  const stage = fakeStage();
  const loading = deferred();
  let mountSignal;
  const acts = createActSwitcher({
    explore: () => ({
      dispose: stage.apply('mount explore', { camera: 'explore', controls: 'orbit', pose: 'exploded' }),
    }),
    async mission(context, route, { signal } = {}) {
      mountSignal = signal;
      const dispose = stage.apply('mount mission', {
        camera: 'bench',
        controls: 'drag',
        tints: 'dimmed',
        pose: 'lifted',
        visible: false,
        content: 'bench',
      });
      await loading.promise;
      if (signal?.aborted) {
        dispose();
        return null;
      }
      return { dispose };
    },
  });

  await acts.show({ act: 'explore' }, { stage });
  const mounting = acts.show({ act: 'mission', mission: 'rueda' }, { stage });
  await turn();
  assert.equal(stage.state.content, 'bench');
  assert.equal(acts.current(), null);
  const returning = acts.show({ act: 'explore' }, { stage });
  assert.equal(mountSignal?.aborted, true);
  await turn();
  assert.equal(stage.log.at(-1), 'mount mission');
  loading.resolve();
  await Promise.all([mounting, returning]);
  assert.deepEqual(stage.log, [
    'mount explore',
    'restore mount explore',
    'mount mission',
    'restore mount mission',
    'mount explore',
  ]);
  assert.deepEqual(stage.state, { camera: 'explore', controls: 'orbit', pose: 'exploded' });
  assert.equal(acts.current(), 'explore');
});

test('going back to the leaving act aborts leave and selects on the same instance', async () => {
  const stage = fakeStage();
  const acts = createActSwitcher({
    explore: leavingAct,
    mission: () => ({ dispose: stage.apply('mount mission', { content: 'bench' }) }),
  });
  await acts.show({ act: 'explore', system: 'motor' }, { stage });
  const switching = acts.show({ act: 'mission', mission: 'rueda' }, { stage });
  await turn();
  assert.equal(stage.state.camera, 'flight');
  const back = { act: 'explore', system: 'chasis' };
  await Promise.all([switching, acts.show(back, { stage })]);
  assert.equal(acts.current(), 'explore');
  assert.deepEqual(stage.log, ['mount explore', 'leave for mission', 'restore leave for mission', ['select', back]]);
  assert.deepEqual(stage.state, { camera: 'explore', controls: 'orbit', tints: 'systems' });
});

test('changing the mission remounts and selecting the same mission passes the route', async () => {
  const stage = fakeStage();
  const acts = createActSwitcher({
    mission: (context, route) => ({
      dispose: stage.apply(`mount ${route.mission}`, { content: route.mission }),
      select: next => stage.log.push(['select', next]),
    }),
  });
  const wheel = { act: 'mission', mission: 'rueda' };
  await acts.show(wheel, { stage });
  await acts.show(wheel, { stage });
  await acts.show({ act: 'mission', mission: 'suspension' }, { stage });
  assert.deepEqual(stage.log, ['mount rueda', ['select', wheel], 'restore mount rueda', 'mount suspension']);
  assert.deepEqual(stage.state, { content: 'suspension' });
});

test('the 3D-ready remount replaces the DOM-only act and restores focus by key', async t => {
  const stage = fakeStage();
  const doc = {
    activeElement: { dataset: { focusKey: 'system:motor' } },
    querySelector: () => null,
    querySelectorAll: () => [replacement],
  };
  const replacement = {
    dataset: { focusKey: 'system:motor' },
    focus(options) {
      assert.deepEqual(options, { preventScroll: true });
      doc.activeElement = this;
    },
  };
  const original = doc.activeElement;
  globalThis.document = doc;
  t.after(() => delete globalThis.document);
  const acts = createActSwitcher({
    explore: context => {
      if (context.stage) return { dispose: stage.apply('mount 3D Explore', { controls: 'orbit' }) };
      return {
        dispose() {
          stage.log.push('dispose DOM-only Explore');
          doc.activeElement = null;
        },
        select() {},
      };
    },
  });
  const route = { act: 'explore', system: 'motor' };
  await acts.show(route, { stage: null });
  doc.activeElement = original;
  await acts.show(route, { stage });
  assert.deepEqual(stage.log, ['dispose DOM-only Explore', 'mount 3D Explore']);
  assert.equal(doc.activeElement, replacement);
  assert.equal(acts.current(), 'explore');
});

test('a completed switch prefers the incoming autofocus target over a saved focus key', async t => {
  const stage = fakeStage();
  const focus = t.mock.fn();
  const autofocus = t.mock.fn();
  const doc = {
    activeElement: null,
    querySelector: selector =>
      selector === '[data-autofocus]' && stage.state.content === 'bench' ? { focus: autofocus } : null,
    querySelectorAll: () => [{ dataset: { focusKey: 'action' }, focus }],
  };
  globalThis.document = doc;
  t.after(() => delete globalThis.document);
  const acts = createActSwitcher({
    intro: () => ({ dispose: stage.apply('mount intro', { content: 'story' }) }),
    mission: () => ({ dispose: stage.apply('mount mission', { content: 'bench' }) }),
  });
  await acts.show({ act: 'intro' }, { stage });
  doc.activeElement = { dataset: { focusKey: 'action' } };
  await acts.show({ act: 'mission', mission: 'rueda' }, { stage });
  assert.equal(autofocus.mock.callCount(), 1);
  assert.equal(focus.mock.callCount(), 0);
});

test('a page that has just loaded is not autofocused, even when the 3D remounts the act', async t => {
  const autofocus = t.mock.fn();
  globalThis.document = {
    activeElement: null,
    querySelector: () => ({ focus: autofocus }),
    querySelectorAll: () => [],
  };
  t.after(() => delete globalThis.document);
  const acts = createActSwitcher({ mission: () => ({ dispose() {} }) });
  const route = { act: 'mission', mission: 'rueda' };
  await acts.show(route, { stage: null });
  await acts.show(route, { stage: fakeStage() });
  assert.equal(autofocus.mock.callCount(), 0);
});

test('disposing during a pending leave restores the stage before tearing down the act', async () => {
  const stage = fakeStage();
  const acts = createActSwitcher({
    explore: leavingAct,
    mission: () => ({ dispose: stage.apply('mount mission', { content: 'bench' }) }),
  });
  await acts.show({ act: 'explore' }, { stage });
  const switching = acts.show({ act: 'mission', mission: 'rueda' }, { stage });
  await turn();
  assert.equal(stage.state.camera, 'flight');
  await Promise.all([switching, acts.dispose()]);
  assert.equal(acts.current(), null);
  assert.deepEqual(stage.state, {});
  assert.deepEqual(stage.log, [
    'mount explore',
    'leave for mission',
    'restore leave for mission',
    'restore mount explore',
  ]);
});
