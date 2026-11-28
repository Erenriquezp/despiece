import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { createCameraRig } from '../src/engine/stage/camera-rig.js';

const VIEW = { position: [1, 0.5, 1], target: [0, 0.1, 0] };
const step = (rig, frames, dt = 1 / 60) => {
  let moving = true;
  for (let i = 0; i < frames; i++) moving = rig.update(dt);
  return moving;
};

test('an immediate view lands exactly and reports no motion', () => {
  const camera = new PerspectiveCamera();
  const rig = createCameraRig(camera);
  rig.setView(VIEW, { immediate: true });
  assert.equal(rig.update(1 / 60), false);
  assert.deepEqual(camera.position.toArray(), VIEW.position);
  const forward = new Vector3();
  camera.getWorldDirection(forward);
  const toTarget = new Vector3(...VIEW.target).sub(camera.position).normalize();
  assert.ok(forward.distanceTo(toTarget) < 1e-6, 'looks at the target');
});

test('a soft view moves monotonically towards the goal and then settles', () => {
  const camera = new PerspectiveCamera();
  const rig = createCameraRig(camera, { halfLife: 0.12 });
  rig.setView({ position: [0, 0, 2], target: [0, 0, 0] }, { immediate: true });
  rig.setView(VIEW);
  let previous = camera.position.distanceTo(new Vector3(...VIEW.position));
  for (let i = 0; i < 10; i++) {
    rig.update(1 / 60);
    const distance = camera.position.distanceTo(new Vector3(...VIEW.position));
    assert.ok(distance < previous, `frame ${i}`);
    previous = distance;
  }
  assert.equal(step(rig, 240), false, 'settled');
  assert.ok(camera.position.distanceTo(new Vector3(...VIEW.position)) < 1e-4);
});

test('orbit turns the goal about the target’s vertical axis', () => {
  const camera = new PerspectiveCamera();
  const rig = createCameraRig(camera);
  rig.setView({ position: [1, 0.3, 0], target: [0, 0.3, 0] }, { immediate: true });
  rig.orbit(1);
  for (let i = 0; i < 30; i++) rig.update(1 / 60);
  rig.orbit(0);
  step(rig, 300);
  const angle = Math.atan2(-camera.position.z, camera.position.x);
  assert.ok(Math.abs(angle - 0.5) < 1e-3, `turned ${angle} rad`);
  assert.ok(Math.abs(camera.position.y - 0.3) < 1e-9, 'height kept');
  assert.ok(Math.abs(Math.hypot(camera.position.x, camera.position.z) - 1) < 1e-6, 'radius kept');
});

test('orbiting keeps reporting motion so frames keep coming', () => {
  const rig = createCameraRig(new PerspectiveCamera());
  rig.setView(VIEW, { immediate: true });
  rig.orbit(0.2);
  assert.equal(rig.update(1 / 60), true);
});

test('release hands the camera over (e.g. to orbit controls) and stops writing to it', () => {
  const camera = new PerspectiveCamera();
  const rig = createCameraRig(camera);
  rig.setView(VIEW, { immediate: true });
  rig.release();
  camera.position.set(5, 5, 5);
  assert.equal(rig.update(1 / 60), false);
  assert.deepEqual(camera.position.toArray(), [5, 5, 5]);
});

test('a flight can start from wherever the camera was left, without a jump', () => {
  const camera = new PerspectiveCamera();
  const rig = createCameraRig(camera);
  rig.setView(VIEW, { immediate: true });
  rig.release();
  camera.position.set(2, 1, 2);
  rig.setView({ position: [0, 0.2, 1.5], target: [0, 0.1, 0] }, { from: { position: [2, 1, 2], target: [0, 0, 0] } });
  rig.update(1 / 60);
  assert.ok(camera.position.distanceTo(new Vector3(2, 1, 2)) < 0.2, 'starts next to where it was');
  step(rig, 300);
  assert.ok(camera.position.distanceTo(new Vector3(0, 0.2, 1.5)) < 1e-4, 'and arrives');
});

test('current() reports where the camera is looking mid-flight, for a smooth hand-over', () => {
  const camera = new PerspectiveCamera();
  const rig = createCameraRig(camera);
  rig.setView({ position: [0, 0, 2], target: [0, 0, 0] }, { immediate: true });
  rig.setView({ position: [1, 0, 1], target: [0.4, 0, 0] });
  rig.update(1 / 60);
  const { position, target } = rig.current();
  assert.deepEqual(position, camera.position.toArray());
  assert.ok(target[0] > 0 && target[0] < 0.4, `mid-flight target ${target[0]}`);
});
