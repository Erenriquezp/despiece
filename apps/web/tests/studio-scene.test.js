import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Group, Mesh, PMREMGenerator, PostProcessing, Texture, Vector3, WebGPURenderer } from 'three/webgpu';
import { createStage } from '../src/engine/stage/stage.js';
import { createStudioScene } from '../src/engine/stage/studio-scene.js';

const BOUNDS = new Box3(new Vector3(-0.1, 0, -0.05), new Vector3(0.2, 0.2, 0.1));

async function stageFixture(t) {
  const frames = [];
  const canvas = { width: 640, height: 480, style: {}, setAttribute() {}, remove() {} };
  const browser = {
    document: { createElementNS: () => canvas },
    devicePixelRatio: 1,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: callback => frames.push(callback),
  };
  for (const [name, value] of Object.entries(browser)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    });
  }
  t.mock.method(WebGPURenderer.prototype, 'init', async () => {});
  t.mock.method(WebGPURenderer.prototype, 'dispose', () => {});
  t.mock.method(PMREMGenerator.prototype, 'fromScene', () => ({ texture: new Texture() }));

  const container = { clientWidth: 640, clientHeight: 480, append() {} };
  const stage = await createStage({ container, canvasLabel: 'Stage', tier: 'high' });
  t.after(() => stage.dispose());
  const shadowFrames = [];
  // Stand in for the renderer consuming the shadow map's dirty flag on each render.
  t.mock.method(PostProcessing.prototype, 'render', () => {
    const { shadow } = stage.studio.key;
    shadowFrames.push(shadow.autoUpdate || shadow.needsUpdate);
    shadow.needsUpdate = false;
  });
  stage.setModel(new Group(), BOUNDS, { modelSize: 0.35 });
  let now = 0;
  function flushFrames() {
    for (let i = 0; frames.length && i < 100; i++) frames.shift()((now += 16));
    assert.equal(frames.length, 0, 'the stage returns to idle');
    return shadowFrames.splice(0);
  }
  flushFrames();
  return { stage, flushFrames, frames };
}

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

test('addContent keeps the studio and pipeline, invalidates shadows and leaves resources to the owner', async t => {
  const { stage, flushFrames } = await stageFixture(t);
  const { studio, pipeline } = stage;
  const content = new Group();
  const mesh = new Mesh();
  content.add(mesh);
  const disposeGeometry = t.mock.method(mesh.geometry, 'dispose');
  const disposeMaterial = t.mock.method(mesh.material, 'dispose');

  const remove = stage.addContent(content);
  assert.equal(stage.studio, studio);
  assert.equal(stage.pipeline, pipeline);
  assert.equal(content.parent, studio.scene);
  assert.equal(mesh.castShadow, true);
  assert.equal(mesh.receiveShadow, true);
  assert.equal(flushFrames()[0], true);

  remove();
  assert.equal(content.parent, null);
  assert.equal(mesh.parent, content);
  assert.equal(flushFrames()[0], true);
  assert.equal(disposeGeometry.mock.callCount(), 0);
  assert.equal(disposeMaterial.mock.callCount(), 0);
  remove();
  assert.deepEqual(flushFrames(), []);
});

test('markShadowsDirty invalidates only the next frame, including when called from a frame callback', async t => {
  const { stage, flushFrames } = await stageFixture(t);
  stage.markShadowsDirty();
  const [next, ...convergence] = flushFrames();
  assert.equal(next, true);
  assert.ok(convergence.length > 0);
  assert.ok(convergence.every(dirty => !dirty));

  let movingFrames = 0;
  const unsubscribe = stage.onFrame(() => {
    if (movingFrames++ >= 3) return false;
    stage.markShadowsDirty();
    return movingFrames < 3;
  });
  const rendered = flushFrames();
  unsubscribe();
  assert.deepEqual(rendered.slice(0, 4), [true, true, true, false]);
  assert.ok(rendered.slice(3).every(dirty => !dirty));
});

test('a gradual model draws each mesh alone, in its own frame, before any act', async t => {
  const { stage, flushFrames, frames } = await stageFixture(t);
  const model = new Group();
  const meshes = [new Mesh(), new Mesh(), new Mesh()];
  model.add(...meshes);
  const drawn = [];
  stage.onBeforeRender(() => drawn.push(meshes.map(mesh => mesh.visible)));
  let acted = 0;
  stage.onFrame(() => {
    acted += 1;
    return false;
  });
  let usable = false;
  stage.setModel(model, BOUNDS, { modelSize: 0.35, gradually: true }).then(() => (usable = true));
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    assert.equal(usable, false, 'acts wait for the last mesh');
    frames.shift()(i * 16);
  }
  await Promise.resolve();
  assert.equal(usable, true);
  assert.deepEqual(drawn, [
    [false, false, false],
    [true, false, false],
    [false, true, false],
    [false, false, true],
  ]);
  assert.equal(acted, 0, 'no act runs while the model is being prepared');
  assert.ok(meshes.every(mesh => mesh.visible && mesh.frustumCulled));
  flushFrames();
  assert.ok(acted > 0);
});

test('losing the GPU is told once, also to whoever asks later, and never after closing the stage', async t => {
  t.mock.method(console, 'error', () => {});
  const { stage } = await stageFixture(t);
  let told = 0;
  stage.onLost(() => (told += 1));
  stage.renderer.onDeviceLost({ api: 'WebGPU', message: 'gone' });
  assert.equal(told, 1);
  stage.onLost(() => (told += 1));
  assert.equal(told, 2);
  stage.dispose();
  stage.renderer.onDeviceLost({ api: 'WebGPU', message: 'destroyed' });
  assert.equal(told, 2);
});
