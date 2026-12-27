import test from 'node:test';
import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import assert from 'node:assert/strict';
import { createPostPipeline, postChainFor } from '../src/engine/render/post-pipeline.js';
import { tierSettings } from '../src/engine/render/quality-tiers.js';

test('chain per tier matches the spec', () => {
  assert.deepEqual(postChainFor(tierSettings('high')), ['scene-mrt', 'gtao-half', 'traa', 'output']);
  assert.deepEqual(postChainFor(tierSettings('balanced')), postChainFor(tierSettings('high')));
  assert.deepEqual(postChainFor(tierSettings('medium')), ['scene-mrt', 'gtao-half', 'smaa', 'output']);
  assert.deepEqual(postChainFor(tierSettings('low')), ['scene', 'fxaa', 'output']);
});

test('dof never in the spike chain', () => {
  for (const tier of ['high', 'balanced', 'medium', 'low']) {
    assert.ok(!postChainFor(tierSettings(tier)).some(step => step.includes('dof')), tier);
  }
});

test('retired post nodes are disposed only after the next render', async () => {
  const { Scene, PerspectiveCamera } = await import('three/webgpu');
  const { createPostPipeline } = await import('../src/engine/render/post-pipeline.js');
  let renders = 0;
  const fakePost = {
    render: () => {
      renders++;
    },
    dispose: () => {},
    needsUpdate: false,
  };
  const pipeline = createPostPipeline({}, new Scene(), new PerspectiveCamera(), tierSettings('high'), {
    createPost: () => fakePost,
  });
  assert.equal(pipeline.retiredCount, 0);
  pipeline.setSettings(tierSettings('low'));
  assert.ok(pipeline.retiredCount > 0, 'old chain is kept alive until the new one has rendered');
  pipeline.render();
  assert.equal(renders, 1);
  assert.equal(pipeline.retiredCount, 0, 'old chain released after the first render of the new one');
});

test('switching to a tier with the same chain keeps the built chain', async () => {
  const { Scene, PerspectiveCamera } = await import('three/webgpu');
  const { createPostPipeline } = await import('../src/engine/render/post-pipeline.js');
  const fakePost = { render() {}, dispose() {}, needsUpdate: false };
  const pipeline = createPostPipeline({}, new Scene(), new PerspectiveCamera(), tierSettings('high'), {
    createPost: () => fakePost,
  });
  const aoPass = pipeline.aoPass;
  pipeline.setSettings(tierSettings('balanced'));
  assert.equal(pipeline.retiredCount, 0);
  assert.equal(pipeline.aoPass, aoPass);
});

test('GTAO reach scales with the model size', async () => {
  const { aoParametersFor, createPostPipeline } = await import('../src/engine/render/post-pipeline.js');
  const { Scene, PerspectiveCamera } = await import('three/webgpu');
  const params = aoParametersFor(0.34);
  assert.ok(Math.abs(params.radius - 0.0204) < 1e-9, `radius ${params.radius}`);
  assert.ok(Math.abs(params.thickness - 0.0204) < 1e-9, `thickness ${params.thickness}`);
  const fakePost = { render() {}, dispose() {}, needsUpdate: false };
  const pipeline = createPostPipeline({}, new Scene(), new PerspectiveCamera(), tierSettings('high'), {
    createPost: () => fakePost,
    modelSize: 0.34,
  });
  assert.ok(Math.abs(pipeline.aoPass.radius.value - 0.0204) < 1e-9);
  pipeline.setSettings(tierSettings('low'));
  assert.equal(pipeline.aoPass, null);
});

test('a frame leaves the camera aspect as the stage set it', async () => {
  const { Scene, PerspectiveCamera } = await import('three/webgpu');
  const { createPostPipeline } = await import('../src/engine/render/post-pipeline.js');
  const camera = new PerspectiveCamera(38, 1.6, 0.01, 20);
  const before = camera.projectionMatrix.toArray();
  // What TRAANode does on its first frame in three r181: its targets still measure 0 × 0.
  const fakePost = {
    render() {
      pipeline.camera.setViewOffset(0, 0, 0.03, 0.02, 0, 0);
      pipeline.camera.clearViewOffset();
    },
    dispose() {},
  };
  const pipeline = createPostPipeline({}, new Scene(), camera, tierSettings('high'), { createPost: () => fakePost });
  pipeline.render();
  assert.equal(camera.aspect, 1.6);
  assert.deepEqual(camera.projectionMatrix.toArray(), before);
});

test('every scene chain draws through its own camera, a copy of the stage camera', () => {
  const camera = new PerspectiveCamera(38, 1.6, 0.01, 20);
  const post = { render() {}, dispose() {} };
  const pipeline = createPostPipeline({}, new Scene(), camera, tierSettings('high'), { createPost: () => post });
  const first = pipeline.camera;
  assert.notEqual(first, camera);
  // three caches programs by camera id: a chain with other outputs must never share one.
  pipeline.setSettings(tierSettings('low'));
  assert.notEqual(pipeline.camera, first);
  camera.position.set(1, 2, 3);
  camera.aspect = 0.5;
  camera.updateProjectionMatrix();
  pipeline.render();
  assert.deepEqual(pipeline.camera.position.toArray(), [1, 2, 3]);
  // Picking and labels project through the stage's camera: it must be up to date after a frame.
  assert.deepEqual(camera.matrixWorld.elements.slice(12, 15), [1, 2, 3]);
  assert.deepEqual(camera.matrixWorldInverse.elements.slice(12, 15), [-1, -2, -3]);
  assert.deepEqual(pipeline.camera.projectionMatrix.toArray(), camera.projectionMatrix.toArray());
  pipeline.dispose();
});

test('focusing adds depth of field only on the tiers that have it and keeps the scene pass', () => {
  const camera = new PerspectiveCamera(38, 1.6, 0.01, 20);
  const post = { render() {}, dispose() {} };
  const pipeline = createPostPipeline({}, new Scene(), camera, tierSettings('high'), { createPost: () => post });
  const sceneCamera = pipeline.camera;
  const plain = post.outputNode;
  pipeline.setFocus({ point: new Vector3(0, 0, -2), range: 0.2, bokeh: 1 });
  assert.ok(post.outputNode !== plain, 'the output is rebuilt');
  assert.equal(pipeline.camera, sceneCamera, 'the scene is not compiled again');
  pipeline.setFocus(null);
  pipeline.setSettings(tierSettings('balanced'));
  const balanced = post.outputNode;
  pipeline.setFocus({ point: new Vector3(), range: 0.2, bokeh: 1 });
  assert.ok(post.outputNode === balanced, 'balanced has no depth of field');
  pipeline.dispose();
});
