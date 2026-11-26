import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeRenderTarget, measureThroughput, passKeyOf, passesOfLastFrame, profileFrames, summarizeFrames,
} from '../src/engine/render/gpu-profiler.js';

test('passKeyOf separates passes that share a render context', () => {
  assert.equal(passKeyOf('r:3:33:f12'), '3:33');
  assert.equal(passKeyOf('r:5:33:f12'), '5:33');
  assert.equal(passKeyOf('c:1:9:f12'), null);
});

test('passesOfLastFrame keeps the newest frame in submission order', () => {
  const timestamps = new Map([
    ['r:1:3:f7', 1.5],
    ['r:2:4:f7', 2],
    ['r:2:5:f8', 4],
    ['r:1:3:f8', 1.25],
    ['r:3:5:f8', 0.5],
    ['c:1:9:f8', 10],
  ]);
  assert.deepEqual(passesOfLastFrame(timestamps), [
    { pass: '1:3', ms: 1.25 }, { pass: '2:5', ms: 4 }, { pass: '3:5', ms: 0.5 },
  ]);
});

test('summarizeFrames excludes the canvas pass from the offscreen total', () => {
  const labels = new Map([['1:1', 'shadow 2048×2048'], ['2:2', 'scene 800×600 mrt3'], ['3:3', 'canvas']]);
  const frame = (a, b, c) => ({ passes: [{ pass: '1:1', ms: a }, { pass: '2:2', ms: b }, { pass: '3:3', ms: c }] });
  const summary = summarizeFrames([frame(2, 8, 100), frame(4, 10, 3), frame(3, 9, 50), frame(5, 15, 1)], labels);
  assert.equal(summary.frames, 4);
  assert.equal(summary.medianMs, 13);
  assert.equal(summary.p75Ms, 14);
  assert.equal(summary.canvasMedianMs, 26.5);
  assert.deepEqual(summary.passes.map(pass => [pass.pass, pass.label, pass.medianMs]), [
    ['1:1', 'shadow 2048×2048', 3.5], ['2:2', 'scene 800×600 mrt3', 9.5], ['3:3', 'canvas', 26.5],
  ]);
});

test('summarizeFrames rejects an empty sample', () => {
  assert.throws(() => summarizeFrames([]), RangeError);
});

test('describeRenderTarget names the canvas and offscreen targets', () => {
  assert.equal(describeRenderTarget(null), 'canvas');
  assert.equal(describeRenderTarget({ width: 4, height: 2, texture: { name: 'output' }, textures: [{}, {}] }), 'output 4×2 mrt2');
});

test('profileFrames refuses renderers without timestamp tracking', async () => {
  const renderer = { backend: { isWebGPUBackend: true, trackTimestamp: false, timestampQueryPool: { render: {} } } };
  await assert.rejects(profileFrames(renderer, () => {}), /trackTimestamp/);
});

test('profileFrames samples one frame at a time, labels passes and restores the backend', async () => {
  const pool = { timestamps: new Map() };
  const data = new Map();
  let frame = 0;
  class Backend {
    beginRender() {}
    get(context) {
      if (!data.has(context)) data.set(context, {});
      return data.get(context);
    }
  }
  const device = { queue: { onSubmittedWorkDone: async () => {} } };
  const backend = Object.assign(new Backend(), { isWebGPUBackend: true, trackTimestamp: true, device, timestampQueryPool: { render: pool } });
  const renderer = {
    backend,
    async resolveTimestampsAsync() {
      pool.timestamps.set(`r:1:1:f${frame}`, 2);
      pool.timestamps.set(`r:2:2:f${frame}`, 3);
      return 5;
    },
  };
  const shadow = { id: 1, renderTarget: { width: 8, height: 8, texture: { name: 'shadow' } } };
  const screen = { id: 2, renderTarget: null };
  const renderFrame = () => {
    frame++;
    for (const [call, context] of [[1, shadow], [2, screen]]) {
      backend.get(context).timestampUID = `r:${call}:${context.id}:f${frame}`;
      backend.beginRender(context);
    }
  };
  const summary = await profileFrames(renderer, renderFrame, { warmup: 2, frames: 3 });
  assert.equal(frame, 5 + 3 * 20, 'warmup + samples + three throughput batches of 20');
  assert.equal(typeof summary.throughputMs, 'number');
  assert.equal(summary.frames, 3);
  assert.equal(summary.medianMs, 2);
  assert.equal(summary.canvasMedianMs, 3);
  assert.deepEqual(summary.passes.map(pass => [pass.label, pass.count]), [['shadow 8×8', 3], ['canvas', 3]]);
  assert.equal(Object.hasOwn(backend, 'beginRender'), false);
});

test('measureThroughput reports the median per-frame time of back-to-back batches', async () => {
  let clock = 0;
  const durations = [40, 20, 30];
  let batch = -1;
  const renderer = {
    backend: { device: { queue: { onSubmittedWorkDone: async () => {} } } },
    async resolveTimestampsAsync() {},
  };
  const renderFrame = index => {
    if (index === 0) batch++;
    clock += durations[batch] / 10;
  };
  const ms = await measureThroughput(renderer, renderFrame, { frames: 10, batches: 3, now: () => clock });
  assert.equal(ms, 3);
});
