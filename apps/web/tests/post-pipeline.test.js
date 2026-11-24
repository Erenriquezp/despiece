import test from 'node:test';
import assert from 'node:assert/strict';
import { postChainFor } from '../src/engine/render/post-pipeline.js';
import { tierSettings } from '../src/engine/render/quality-tiers.js';

test('chain per tier matches the spec', () => {
  assert.deepEqual(postChainFor(tierSettings('high')), ['scene-mrt', 'gtao-full', 'traa', 'output']);
  assert.deepEqual(postChainFor(tierSettings('medium')), ['scene-mrt', 'gtao-half', 'smaa', 'output']);
  assert.deepEqual(postChainFor(tierSettings('low')), ['scene', 'fxaa', 'output']);
});

test('dof never in the spike chain', () => {
  for (const tier of ['high', 'medium', 'low']) {
    assert.ok(!postChainFor(tierSettings(tier)).some(step => step.includes('dof')), tier);
  }
});

test('retired post nodes are disposed only after the next render', async () => {
  const { Scene, PerspectiveCamera } = await import('three/webgpu');
  const { createPostPipeline } = await import('../src/engine/render/post-pipeline.js');
  let renders = 0;
  const fakePost = { render: () => { renders++; }, dispose: () => {}, needsUpdate: false };
  const pipeline = createPostPipeline({}, new Scene(), new PerspectiveCamera(), tierSettings('high'), { createPost: () => fakePost });
  assert.equal(pipeline.retiredCount, 0);
  pipeline.setSettings(tierSettings('low'));
  assert.ok(pipeline.retiredCount > 0, 'old chain is kept alive until the new one has rendered');
  pipeline.render();
  assert.equal(renders, 1);
  assert.equal(pipeline.retiredCount, 0, 'old chain released after the first render of the new one');
});
