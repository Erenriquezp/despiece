import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PerspectiveCamera } from 'three';
import { BLOCKS, blockParts, blockPose } from '../src/domain/final-assembly.js';
import { parseHeroCatalog } from '../src/domain/hero-catalog.js';
import { createHeroSubject } from '../src/features/missions/hero-subject.js';

const catalog = parseHeroCatalog(
  JSON.parse(await readFile(new URL('../assets/runtime/hero-parts.json', import.meta.url), 'utf8')),
);
const blocks = blockParts(catalog);
const indexOf = id => catalog.byId.get(id).index;

function setup({ aspect = 1.6, reducedMotion = false, explode = 0 } = {}) {
  const callbacks = new Set();
  const texels = new Float32Array(catalog.byIndex.length * 4);
  const tints = new Float32Array(catalog.byIndex.length).fill(0.5); // left over from another act
  const stage = {
    camera: new PerspectiveCamera(38, aspect, 0.01, 20),
    renderer: { domElement: { clientHeight: 800 } },
    content: 0,
    shadows: 0,
    callbacks,
    onFrame(callback) {
      callbacks.add(callback);
      return () => callbacks.delete(callback);
    },
    /** Runs one frame; true while something asks for another. */
    frame: dt => [...callbacks].map(callback => callback(dt)).some(Boolean),
    request() {},
    markShadowsDirty: () => (stage.shadows += 1),
    addContent() {
      stage.content += 1;
      return () => (stage.content -= 1);
    },
  };
  const hero = {
    picked: null,
    reach: null,
    exploded: [],
    setPose: write => write(texels),
    setExplode: t => hero.exploded.push(t),
    expandBounds: box => (hero.reach = box),
    pickPart: () => hero.picked,
    tints: { set: (index, _r, _g, _b, amount) => (tints[index] = amount) },
  };
  const subject = createHeroSubject({ stage, hero, catalog, reducedMotion, heroExplode: () => explode });
  const offsetOf = index => [...texels.subarray(index * 4, index * 4 + 3)];
  const mountTints = block => BLOCKS[block].mounts.map(id => tints[indexOf(id)]);
  return { stage, hero, subject, tints, offsetOf, mountTints };
}

const close = (actual, expected, tolerance = 1e-6) =>
  actual.forEach((value, i) =>
    assert.ok(Math.abs(value - expected[i]) <= tolerance, `[${i}] ${value} ≉ ${expected[i]}`),
  );

test('every part of a block gets the same offset and the frame stays put', () => {
  const { subject, offsetOf } = setup();
  subject.setPose(subject.pose([]));
  const pose = blockPose('wide', [], null);
  for (const [id, parts] of blocks)
    for (const index of parts) close(offsetOf(index), id === 'chasis' ? [0, 0, 0] : pose[id]);
});

test('picking names the block, the frame, or nothing', () => {
  const { subject, hero } = setup();
  assert.equal(subject.nodeAt({}), null);
  hero.picked = 'p-285';
  assert.equal(subject.nodeAt({}), 'chasis');
  hero.picked = 'p-172';
  assert.equal(subject.nodeAt({}), 'transmision');
  hero.picked = 'p-267'; // an exhaust part by system, held by the engine
  assert.equal(subject.nodeAt({}), 'motor');
  assert.equal(subject.solid, true);
});

test('tints left by another act are cleared', () => {
  const { tints } = setup();
  assert.ok(tints.every(amount => amount === 0));
});

test('the pulse stops asking for frames after three cycles and holds', () => {
  const { subject, stage, mountTints } = setup();
  subject.showTarget('motor', []);
  let most = 0;
  let frames = 0;
  while (stage.frame(0.05)) {
    most = Math.max(most, ...mountTints('motor'));
    assert.ok(++frames < 100, 'the pulse ends');
  }
  assert.ok(Math.abs(frames * 0.05 - 2.7) < 0.11, `${frames * 0.05} s`);
  assert.ok(most > 0.58);
  assert.ok(mountTints('motor').every(amount => Math.abs(amount - 0.45) < 1e-6));
});

test('asking for the same target again does not restart the pulse', () => {
  const { subject, stage } = setup();
  subject.showTarget('motor', []);
  while (stage.frame(0.1));
  subject.showTarget('motor', []);
  assert.equal(stage.frame(0.1), false);
});

test('with reduced motion the target tint is steady and asks for no frames', () => {
  const { subject, stage, mountTints } = setup({ reducedMotion: true });
  subject.showTarget('rueda', ['direccion']);
  assert.ok(mountTints('rueda').every(amount => Math.abs(amount - 0.45) < 1e-6));
  assert.equal(stage.frame(0.05), false);
});

test('changing target clears the previous mounts and no target clears everything', () => {
  const { subject, stage, tints, mountTints } = setup({ reducedMotion: true });
  subject.showTarget('rueda', ['direccion']);
  subject.showTarget('escape', ['motor']);
  assert.ok(mountTints('rueda').every(amount => amount === 0));
  assert.ok(mountTints('escape').every(amount => amount > 0));
  assert.ok(subject.targetCentre());
  subject.showTarget(null, []);
  assert.ok(tints.every(amount => amount === 0));
  assert.equal(subject.targetCentre(), null);
  assert.equal(stage.frame(0.05), false);
});

test('a path runs from the loose block through its approach to its seat', () => {
  const { subject } = setup();
  const path = subject.path('motor', []);
  const seat = subject.centreOf('motor');
  assert.equal(path.length, 3);
  close(path[2].point.toArray(), seat.toArray());
  close(path[1].point.clone().sub(seat).toArray(), BLOCKS.motor.approach);
  close(path[0].point.clone().sub(seat).toArray(), blockPose('wide', [], null).motor);
});

test('resize reports a change only when the layout flips', () => {
  const { subject } = setup();
  assert.equal(subject.resize(1.2), false);
  assert.equal(subject.resize(0.46), true);
  assert.deepEqual(subject.pose([]), blockPose('tall', [], null));
  assert.equal(subject.resize(0.5), false);
});

test('culling covers both layouts', () => {
  const { hero } = setup();
  for (const layout of ['wide', 'tall'])
    for (const [id, offset] of Object.entries(blockPose(layout, [], null)))
      for (const index of blocks.get(id)) {
        const { bounds } = catalog.byIndex[index];
        for (const corner of [0, 3]) {
          const [x, y, z] = [0, 1, 2].map(axis => bounds[corner + axis] + offset[axis]);
          assert.ok(x >= hero.reach.min.x - 1e-6 && x <= hero.reach.max.x + 1e-6);
          assert.ok(y >= hero.reach.min.y - 1e-6 && y <= hero.reach.max.y + 1e-6);
          assert.ok(z >= hero.reach.min.z - 1e-6 && z <= hero.reach.max.z + 1e-6);
        }
      }
});

test('while playing the camera stands further back than on the assembled bike', () => {
  const { subject, stage } = setup();
  const play = subject.view(stage.camera, 'play');
  const finished = subject.view(stage.camera, 'finished');
  assert.ok(play.size > finished.size);
  assert.ok(play.distance > 0 && finished.distance > 0);
});

test('entering gathers an exploded bike, at once with reduced motion', async () => {
  const { subject, hero } = setup({ explode: 0.6, reducedMotion: true });
  await subject.enter({ signal: new AbortController().signal });
  assert.deepEqual(hero.exploded, [0]);
});

test('a cancelled exit reports that the mission stays', async () => {
  const { subject } = setup();
  const controller = new AbortController();
  assert.equal(await subject.leave({ signal: controller.signal }), true);
  controller.abort();
  assert.equal(await subject.leave({ signal: controller.signal }), false);
});

test('dispose removes the dots and the frame callback', () => {
  const { subject, stage } = setup();
  subject.showTarget('motor', []);
  assert.equal(stage.content, 1);
  subject.dispose();
  assert.equal(stage.content, 0);
  assert.equal(stage.callbacks.size, 0);
});

test('a taller parts bar lifts the blocks clear of it', () => {
  const { subject, stage } = setup({ aspect: 360 / 740 });
  const lowest = covered => {
    const view = subject.view(stage.camera, 'play', covered);
    stage.camera.position.fromArray(view.position);
    stage.camera.lookAt(...view.target);
    stage.camera.updateMatrixWorld();
    const pose = subject.pose([]);
    const ys = Object.keys(pose).map(id => subject.centreOf(id, pose[id]).project(stage.camera).y);
    return (Math.min(...ys) + 1) * 400; // CSS px from the bottom of the 800 px canvas
  };
  for (const covered of [236, 300]) assert.ok(lowest(covered) > covered, `${covered}: ${lowest(covered)}`);
  subject.dispose();
});

test('the finished bike is shown larger than while it was built, on any screen', () => {
  for (const aspect of [1280 / 800, 768 / 1024, 390 / 844]) {
    const { subject, stage } = setup({ aspect });
    const wheelbase = moment => {
      const view = subject.view(stage.camera, moment, 200);
      stage.camera.position.fromArray(view.position);
      stage.camera.lookAt(...view.target);
      stage.camera.updateMatrixWorld();
      const [a, b] = ['rueda', 'trasera'].map(id => subject.centreOf(id).project(stage.camera));
      return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
    };
    const ratio = wheelbase('finished') / wheelbase('play');
    assert.ok(ratio > 1.2, `${aspect}: ${ratio}`);
    subject.dispose();
  }
});
