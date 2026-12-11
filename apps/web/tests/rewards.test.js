import assert from 'node:assert/strict';
import test from 'node:test';
import { Object3D } from 'three';
import { createWheelSpin } from '../src/features/missions/wheel-spin.js';

/** A stage that records frame subscriptions and runs them on demand. */
function fakeStage() {
  const callbacks = new Set();
  return {
    callbacks,
    onFrame(callback) {
      callbacks.add(callback);
      return () => callbacks.delete(callback);
    },
    frame(dt) {
      for (const callback of [...callbacks]) callback(dt);
    },
    markShadowsDirty() {},
    request() {},
  };
}

test('the spin reward starts only on press, stop restores the rest quaternions and unsubscribes', () => {
  const stage = fakeStage();
  const part = new Object3D();
  part.quaternion.set(0, 0, 0.3826834, 0.9238795);
  const rest = part.quaternion.clone();
  const spin = createWheelSpin(stage, [part]);
  assert.equal(spin.running, false);
  assert.equal(stage.callbacks.size, 0, 'nothing runs before a press');

  assert.equal(spin.toggle(), true);
  stage.frame(0.5);
  assert.equal(spin.running, true);
  assert.ok(!part.quaternion.equals(rest), 'the part turns');

  spin.stop();
  assert.equal(spin.running, false);
  assert.equal(stage.callbacks.size, 0);
  assert.ok(part.quaternion.equals(rest));
});

test('stop and dispose are idempotent', () => {
  const stage = fakeStage();
  const part = new Object3D();
  const spin = createWheelSpin(stage, [part]);
  spin.stop();
  spin.toggle();
  spin.stop();
  spin.stop();
  spin.dispose();
  spin.dispose();
  assert.equal(spin.running, false);
  assert.equal(stage.callbacks.size, 0);
  assert.ok(part.quaternion.equals(new Object3D().quaternion));
});
