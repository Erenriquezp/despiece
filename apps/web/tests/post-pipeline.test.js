import test from 'node:test';
import assert from 'node:assert/strict';
import { postChainFor } from '../src/engine/render/post-pipeline.js';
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
      camera.setViewOffset(0, 0, 0.03, 0.02, 0, 0);
      camera.clearViewOffset();
    },
    dispose() {},
  };
  const pipeline = createPostPipeline({}, new Scene(), camera, tierSettings('high'), { createPost: () => fakePost });
  pipeline.render();
  assert.equal(camera.aspect, 1.6);
  assert.deepEqual(camera.projectionMatrix.toArray(), before);
});
