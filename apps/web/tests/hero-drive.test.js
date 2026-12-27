import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { outputRatio } from '@despiece/assembly-core';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';
import { createModelLoader } from '../src/engine/model-loader.js';
import {
  BENCH_TO_HERO,
  CHAIN,
  ROTORS,
  SPIN_AXIS,
  centreOf,
  createHeroDrive,
} from '../src/features/showroom/hero-drive.js';

const runtime = new URL('../assets/runtime/', import.meta.url);
const catalog = parseHeroCatalog(JSON.parse(await readFile(new URL('hero-parts.json', runtime), 'utf8')));
const indexOf = id => catalog.byId.get(id).index;

function fixture({ loadLinks, reducedMotion } = {}) {
  const callbacks = new Set();
  const stage = {
    callbacks,
    content: 0,
    onFrame(callback) {
      callbacks.add(callback);
      return () => callbacks.delete(callback);
    },
    addContent() {
      stage.content += 1;
      return () => (stage.content -= 1);
    },
    markShadowsDirty() {},
    request() {},
    run(seconds) {
      for (let t = 0; t < seconds; t += 1 / 60) for (const callback of [...callbacks]) callback(1 / 60);
    },
  };
  const hero = {
    hidden: new Set(),
    rotations: new Map(),
    setHidden(indices, value) {
      for (const index of indices) hero.hidden[value ? 'add' : 'delete'](index);
    },
    setPivot() {},
    setRotation: (index, q) => hero.rotations.set(index, new Quaternion().copy(q)),
    resetRotations: () => hero.rotations.clear(),
  };
  const links = {
    mesh: new Object3D(),
    disposed: 0,
    beginFrame() {},
    place() {},
    sync() {},
    show() {},
    dispose: () => (links.disposed += 1),
  };
  const states = [];
  const wheel = { angle: 0 };
  const speeds = [];
  const drive = createHeroDrive({
    stage,
    hero,
    catalog,
    turntable: { setWheelAngle: angle => (wheel.angle = angle) },
    loadLinks: loadLinks ?? (async () => links),
    reducedMotion,
    onChange: state => states.push(state),
    onSpeed: speed => speeds.push(speed),
  });
  return { drive, stage, hero, links, states, wheel, speeds };
}

test('Arrancar spins both wheels, the crown and the pinion at the gear ratio and swaps the chain', async () => {
  const { drive, stage, hero, wheel, links } = fixture();
  assert.equal(stage.callbacks.size, 0, 'nothing moves on its own');
  assert.equal(await drive.start(), true);
  assert.deepEqual([...hero.hidden].sort(), CHAIN.map(indexOf).sort());
  assert.deepEqual(links.mesh.position.toArray(), [...BENCH_TO_HERO]);
  stage.run(0.2);
  const { turn } = drive.debug;
  const angleOf = id => 2 * Math.acos(hero.rotations.get(indexOf(id)).w);
  assert.ok(Math.abs(angleOf('p-298') - turn) < 1e-6);
  for (const id of ['p-182', 'p-185', 'p-303']) assert.ok(Math.abs(angleOf(id) - turn * outputRatio) < 1e-6, id);
  assert.ok(Math.abs(wheel.angle - turn * outputRatio) < 1e-12, 'the rollers follow the tyres');
  assert.ok(hero.rotations.get(indexOf('p-185')).z > 0, 'rolling forward: the bike faces −x');
});

test('Parar winds down to a complete stop and releases the loop', async () => {
  const { drive, stage, states } = fixture();
  await drive.start();
  stage.run(3);
  drive.stop();
  assert.equal(drive.state, 'stopping');
  stage.run(0.3);
  assert.equal(drive.state, 'stopping', 'it slows down first');
  stage.run(4);
  assert.equal(drive.state, 'stopped');
  assert.equal(stage.callbacks.size, 0);
  await drive.start();
  assert.equal(drive.state, 'running');
  assert.deepEqual(states, ['loading', 'running', 'stopping', 'stopped', 'running']);
});

test('with reduced motion there are no ramps: full speed at once, still at once', async () => {
  const { drive, stage } = fixture({ reducedMotion: true });
  await drive.start();
  stage.run(1 / 60);
  const { speed } = drive.debug;
  stage.run(1);
  assert.equal(drive.debug.speed, speed);
  drive.stop();
  stage.run(1 / 60);
  assert.equal(drive.state, 'stopped');
});

test('leaving while it runs puts the bike back: rotations, static chain, stage', async () => {
  const { drive, stage, hero, links } = fixture();
  await drive.start();
  stage.run(1);
  drive.dispose();
  assert.equal(hero.hidden.size, 0);
  assert.equal(hero.rotations.size, 0);
  assert.equal(stage.callbacks.size, 0);
  assert.equal(stage.content, 0);
  assert.equal(links.disposed, 1);
  drive.dispose();
  assert.equal(links.disposed, 1);
});

test('presses while the chain loads start it once; leaving meanwhile starts nothing and frees it', async () => {
  let loads = 0;
  let deliver;
  const loadLinks = () => {
    loads += 1;
    return new Promise(resolve => (deliver = resolve));
  };
  const one = fixture({ loadLinks });
  const starts = [one.drive.start(), one.drive.start()];
  one.drive.stop();
  starts.push(one.drive.start());
  deliver(one.links);
  await Promise.all(starts);
  assert.equal(loads, 1);
  assert.equal(one.stage.callbacks.size, 1);
  assert.equal(one.stage.content, 1);

  const two = fixture({ loadLinks });
  const pending = two.drive.start();
  two.drive.dispose();
  deliver(two.links);
  await pending;
  assert.equal(two.stage.callbacks.size, 0);
  assert.equal(two.hero.hidden.size, 0);
  assert.equal(two.links.disposed, 1);
});

test('a chain that fails to load leaves the bike whole and can be tried again', async t => {
  t.mock.method(console, 'warn', () => {});
  let fail = true;
  const { drive, hero } = fixture({
    loadLinks: async () => {
      if (fail) throw new Error('offline');
      return { mesh: new Object3D(), beginFrame() {}, place() {}, sync() {}, show() {}, dispose() {} };
    },
  });
  assert.equal(await drive.start(), false);
  assert.equal(drive.state, 'stopped');
  assert.equal(hero.hidden.size, 0);
  fail = false;
  assert.equal(await drive.start(), true);
  assert.equal(drive.state, 'running');
});

test('every rotor turns in its own place on the real bike (no wobble)', async () => {
  const bytes = await readFile(new URL('hero.glb', runtime));
  const gltf = await createModelLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  gltf.scene.updateMatrixWorld(true);
  const pivots = new Map();
  for (const { parts } of ROTORS) {
    const pivot = new Vector3(...centreOf(catalog.byId.get(parts[0])));
    for (const id of parts) pivots.set(indexOf(id), pivot);
  }
  const extents = new Map(
    [...pivots.keys()].map(index => [
      index,
      { reach: 0, low: Infinity, high: -Infinity, sum: new Vector3(), count: 0 },
    ]),
  );
  const point = new Vector3();
  gltf.scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { position, _part: part } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const extent = extents.get(part.getX(i));
      if (!extent) continue;
      point
        .fromBufferAttribute(position, i)
        .applyMatrix4(mesh.matrixWorld)
        .sub(pivots.get(part.getX(i)));
      const along = point.dot(SPIN_AXIS);
      point.addScaledVector(SPIN_AXIS, -along);
      extent.reach = Math.max(extent.reach, point.length());
      const right = point.x;
      extent.low = Math.min(extent.low, right);
      extent.high = Math.max(extent.high, right);
    }
  });
  // A part centred on the axis reaches as far to either side as it does from the axis.
  for (const [index, { reach, low, high }] of extents) {
    const { id } = catalog.byIndex[index];
    assert.ok(reach > 0.004, `${id} has geometry`);
    assert.ok(Math.abs(high + low) < 0.0006, `${id} is off its axis by ${((high + low) * 500).toFixed(2)} mm`);
    assert.ok(reach - high < 0.0008, `${id} reaches ${((reach - high) * 1000).toFixed(2)} mm further elsewhere`);
  }
});

test('whoever listens to the speed hears it rise, fall and end at zero, also when leaving half way', async () => {
  const { drive, stage, speeds } = fixture();
  await drive.start();
  stage.run(3);
  assert.ok(speeds.at(-1) > speeds[0] && speeds[0] > 0);
  drive.stop();
  stage.run(6);
  assert.equal(speeds.at(-1), 0);
  const leaving = fixture();
  await leaving.drive.start();
  leaving.stage.run(0.5);
  leaving.drive.dispose();
  assert.equal(leaving.speeds.at(-1), 0);
});
