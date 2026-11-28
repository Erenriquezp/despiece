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
      select: system => log.push(`select ${system}`),
      dispose: () => {
        log.push(`dispose ${name}`);
        listeners.delete(listener);
      },
    };
  };
  return { log, listeners, factories: { intro: factory('intro'), explore: factory('explore') } };
}

test('switching acts disposes the previous one first and keeps exactly one mounted', () => {
  const { log, listeners, factories } = fakeActs();
  const acts = createActSwitcher(factories);
  acts.show({ act: 'intro' }, {});
  acts.show({ act: 'explore', system: null }, {});
  acts.show({ act: 'intro' }, {});
  assert.deepEqual(log, ['mount intro', 'dispose intro', 'mount explore', 'dispose explore', 'mount intro']);
  assert.equal(listeners.size, 1, 'no leaked listeners');
  assert.equal(acts.current(), 'intro');
});

test('a new system inside Explore selects instead of remounting', () => {
  const { log, factories } = fakeActs();
  const acts = createActSwitcher(factories);
  acts.show({ act: 'explore', system: null }, {});
  acts.show({ act: 'explore', system: 'motor' }, {});
  acts.show({ act: 'explore', system: null }, {});
  assert.deepEqual(log, ['mount explore', 'select motor', 'select null']);
});

test('showing the same intro again does nothing', () => {
  const { log, factories } = fakeActs();
  const acts = createActSwitcher(factories);
  acts.show({ act: 'intro' }, {});
  acts.show({ act: 'intro' }, {});
  assert.deepEqual(log, ['mount intro']);
});

test('dispose tears down the current act', () => {
  const { log, factories } = fakeActs();
  const acts = createActSwitcher(factories);
  acts.show({ act: 'intro' }, {});
  acts.dispose();
  assert.deepEqual(log, ['mount intro', 'dispose intro']);
  assert.equal(acts.current(), null);
});
