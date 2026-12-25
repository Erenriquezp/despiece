import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOWNGRADE_THRESHOLD_MS,
  tierSettings,
  initialTier,
  effectivePixelRatio,
  percentile,
  createTierController,
} from '../src/engine/render/quality-tiers.js';

test('tierSettings returns the spec table', () => {
  assert.deepEqual(
    { ...tierSettings('high') },
    { dprCap: 2, ao: 'half', aa: 'traa', shadowMapSize: 2048, dof: 'showroom' },
  );
  assert.deepEqual(
    { ...tierSettings('balanced') },
    { dprCap: 1, ao: 'half', aa: 'traa', shadowMapSize: 2048, dof: 'off' },
  );
  assert.deepEqual(
    { ...tierSettings('medium') },
    { dprCap: 1.5, ao: 'half', aa: 'smaa', shadowMapSize: 1024, dof: 'off' },
  );
  assert.deepEqual({ ...tierSettings('low') }, { dprCap: 1, ao: 'off', aa: 'fxaa', shadowMapSize: 0, dof: 'off' });
  assert.ok(Object.isFrozen(tierSettings('high')));
});

test('initialTier picks by backend and pointer', () => {
  assert.equal(initialTier({ backend: 'webgpu', coarsePointer: false }), 'high');
  assert.equal(initialTier({ backend: 'webgpu', coarsePointer: true }), 'medium');
  assert.equal(initialTier({ backend: 'webgl2', coarsePointer: false, hardwareConcurrency: 8 }), 'medium');
  assert.equal(initialTier({ backend: 'webgl2', coarsePointer: true, hardwareConcurrency: 2 }), 'low');
});

test('effectivePixelRatio caps DPR', () => {
  assert.equal(effectivePixelRatio(3, 'high'), 2);
  assert.equal(effectivePixelRatio(3, 'medium'), 1.5);
  assert.equal(effectivePixelRatio(undefined, 'low'), 1);
  assert.equal(effectivePixelRatio(1.25, 'high'), 1.25);
});

test('percentile uses nearest rank', () => {
  const values = Array.from({ length: 100 }, (_, i) => i + 1).reverse();
  assert.equal(percentile(values, 75), 75);
  assert.equal(percentile([7], 50), 7);
});

test('controller downgrades high to balanced on slow p75', () => {
  const controller = createTierController('high');
  let tier;
  for (let i = 0; i < 90; i++) tier = controller.sample(25);
  assert.equal(tier, 'balanced');
  assert.equal(controller.tier, 'balanced');
});

test('balanced keeps the High chain, without photo depth of field, and lowers the pixel ratio', () => {
  const { dprCap, dof, ...high } = tierSettings('high');
  const { dprCap: balancedCap, dof: balancedDof, ...balanced } = tierSettings('balanced');
  assert.deepEqual(balanced, high);
  assert.deepEqual([dof, balancedDof], ['showroom', 'off']);
  assert.ok(balancedCap < dprCap);
  assert.equal(effectivePixelRatio(1.25, 'balanced'), 1);
});

test('controller downgrades balanced to medium when even balanced is slow', () => {
  const controller = createTierController('balanced');
  for (let i = 0; i < 90; i++) controller.sample(40);
  assert.equal(controller.tier, 'medium');
});

test('controller keeps tier on fast frames', () => {
  const controller = createTierController('high');
  for (let i = 0; i < 90; i++) controller.sample(10);
  assert.equal(controller.tier, 'high');
});

test('controller downgrades at most once', () => {
  const controller = createTierController('high');
  for (let i = 0; i < 180; i++) controller.sample(50);
  assert.equal(controller.tier, 'balanced');
});

test('controller reports its downgrade once through onChange', () => {
  const changes = [];
  const controller = createTierController('high', { onChange: tier => changes.push(tier) });
  for (let i = 0; i < 180; i++) controller.sample(50);
  assert.deepEqual(changes, ['balanced']);
});

test('a stopped controller never changes the tier (manual choice wins)', () => {
  const changes = [];
  const controller = createTierController('high', { onChange: tier => changes.push(tier) });
  controller.stop();
  for (let i = 0; i < 180; i++) controller.sample(50);
  assert.equal(controller.tier, 'high');
  assert.deepEqual(changes, []);
});

test('vsync-quantised frame times on 50 Hz and 30 Hz displays do not trigger a downgrade', () => {
  const high = createTierController('high');
  for (let i = 0; i < 90; i++) high.sample(20);
  assert.equal(high.tier, 'high');
  const medium = createTierController('medium');
  for (let i = 0; i < 90; i++) medium.sample(1000 / 30);
  assert.equal(medium.tier, 'medium');
  assert.ok(DOWNGRADE_THRESHOLD_MS.high > 20 && DOWNGRADE_THRESHOLD_MS.medium > 1000 / 30);
});
