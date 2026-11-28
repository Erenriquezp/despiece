import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Texture, Vector3 } from 'three/webgpu';
import { createStudioScene } from '../src/engine/stage/studio-scene.js';

const BOUNDS = new Box3(new Vector3(-0.1, 0, -0.05), new Vector3(0.2, 0.2, 0.1));

test('builds the studio around the bounds: backdrop, floor, contact shadow, key and rim lights', () => {
  const studio = createStudioScene({ bounds: BOUNDS, environment: new Texture(), shadowMapSize: 1024 });
  assert.ok(studio.scene.backgroundNode, 'procedural backdrop');
  assert.ok(studio.scene.environment, 'studio environment');
  for (const object of [studio.floor, studio.contact, studio.rim, studio.key])
    assert.ok(studio.scene.children.includes(object));
  assert.equal(studio.floor.position.y, 0, 'floor at the bottom of the bounds');
  assert.equal(studio.key.castShadow, true);
  assert.deepEqual(studio.rim.target.position.toArray(), [0.05, 0.1, 0.025]);
});

test('setShadows swaps the key light and hides the floor when shadows are off', () => {
  const studio = createStudioScene({ bounds: BOUNDS, environment: null, shadowMapSize: 1024 });
  const first = studio.key;
  studio.setShadows(0);
  assert.notEqual(studio.key, first);
  assert.ok(!studio.scene.children.includes(first));
  assert.equal(studio.key.castShadow, false);
  assert.equal(studio.floor.visible, false);
  studio.setShadows(2048);
  assert.equal(studio.floor.visible, true);
  assert.equal(studio.key.shadow.mapSize.x, 2048);
});

test('invalidateShadows asks for one more shadow render', () => {
  const studio = createStudioScene({ bounds: BOUNDS, environment: null, shadowMapSize: 1024 });
  studio.key.shadow.needsUpdate = false;
  studio.invalidateShadows();
  assert.equal(studio.key.shadow.needsUpdate, true);
});

test('dispose releases what the studio created, the environment included', () => {
  const environment = new Texture();
  const studio = createStudioScene({ bounds: BOUNDS, environment, shadowMapSize: 1024 });
  const released = [];
  const track = (object, label) => object.addEventListener('dispose', () => released.push(label));
  track(environment, 'environment');
  track(studio.floor.geometry, 'floor geometry');
  track(studio.floor.material, 'floor material');
  track(studio.contact.geometry, 'contact geometry');
  track(studio.contact.material, 'contact material');
  studio.dispose();
  assert.deepEqual(released.sort(), [
    'contact geometry',
    'contact material',
    'environment',
    'floor geometry',
    'floor material',
  ]);
  assert.equal(studio.scene.children.length, 0);
});
