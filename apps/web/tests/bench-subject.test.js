import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Object3D, Vector3 } from 'three';
import { MISSIONS, missionPose } from '@taller-moto/assembly-core';
import { createBenchSubject } from '../src/features/missions/bench-subject.js';

const RESTS = { pata_izquierda: [0.1, 0, 0.02], pata_derecha: [0.1, 0, -0.04] };

/** A bench whose nodes are points: the parts of loadBench's result the subject relies on. */
function fakeBench(names) {
  const nodes = new Map(names.map(name => [name, new Object3D()]));
  const root = new Group();
  root.add(...nodes.values());
  const rest = name => new Vector3(...(RESTS[name] ?? [0, 0, 0]));
  const bench = {
    root,
    meshes: [],
    names,
    disposed: 0,
    poses: [],
    nodeOf: () => null,
    setPose: pose => bench.poses.push(pose),
    centreOf: (name, offset = [0, 0, 0]) => rest(name).add(new Vector3(...offset)),
    nodeObject: name => nodes.get(name) ?? null,
    restOf: rest,
    dispose: () => (bench.disposed += 1),
  };
  return bench;
}

const partsOf = def => [...new Set(def.moves.flatMap(move => [...move.parts, ...(move.offers ?? [])]))];
const catalog = { byId: { get: () => ({ index: 0 }) }, parts: [] };
const veil = { dip: async (_stage, _ms, atPeak) => atPeak(), clear() {}, dispose() {} };

function setup(id, { load, signal = new AbortController().signal } = {}) {
  const def = MISSIONS[id];
  const bench = fakeBench(partsOf(def));
  const stage = { removed: 0, request() {}, markShadowsDirty() {}, addContent: () => () => (stage.removed += 1) };
  const hidden = [];
  const hero = { tints: { set() {} }, setHidden: (_indices, flag) => hidden.push(flag), setExplode() {} };
  const creating = createBenchSubject(
    { stage, hero, catalog, reducedMotion: true },
    { def, presentation: { asset: 'bench.glb', lit: [] }, signal, veil, load: load ?? (async () => bench) },
  );
  return { def, bench, stage, hidden, creating };
}

test('poses are the mission poses of assembly-core for every bench mission', async () => {
  for (const id of ['rueda', 'transmision', 'suspension']) {
    const { def, creating } = setup(id);
    const subject = await creating;
    const first = def.moves[0].id;
    assert.deepEqual(subject.pose([]), missionPose(def, [], null));
    assert.deepEqual(subject.pose([first]), missionPose(def, [first], null));
    const active = { move: first, amount: 0.4 };
    assert.deepEqual(subject.pose([], active), missionPose(def, [], active));
  }
});

test('a move toward another offered target shifts by the distance between the targets', async () => {
  const { def, creating } = setup('suspension');
  const subject = await creating;
  const own = missionPose(def, [], { move: 'resorte_izquierdo', amount: 0.5 }).resorte_izquierdo;
  const moved = subject.pose([], { move: 'resorte_izquierdo', amount: 0.5, offer: 'pata_derecha' }).resorte_izquierdo;
  moved.forEach((value, axis) => assert.ok(Math.abs(value - own[axis] - [0, 0, -0.03][axis]) < 1e-12, `axis ${axis}`));
  assert.deepEqual(
    subject.pose([], { move: 'resorte_izquierdo', amount: 0.5, offer: 'pata_izquierda' }).resorte_izquierdo,
    own,
  );
});

test('a path runs straight from the loose part to where it lands', async () => {
  const { def, bench, creating } = setup('transmision');
  const subject = await creating;
  const [start, end, ...rest] = subject.path('pinon', []);
  assert.equal(rest.length, 0);
  assert.deepEqual([start.at, end.at], [0, 1]);
  assert.deepEqual(start.point, bench.centreOf('pinon', missionPose(def, [], null).pinon));
  assert.deepEqual(end.point, bench.centreOf('pinon', [0, 0, 0]));
});

test('entering swaps the hero parts for the bench and leaving swaps them back', async () => {
  const { bench, stage, hidden, creating } = setup('transmision');
  const subject = await creating;
  const { signal } = new AbortController();
  await subject.enter({ signal });
  assert.deepEqual(hidden, [true]);
  assert.equal(await subject.leave({ signal }), true);
  assert.deepEqual(hidden, [true, false]);
  assert.equal(stage.removed, 1);
  subject.dispose();
  assert.equal(bench.disposed, 1);
});

test('a bench that arrives after the mission was left is released', async () => {
  const controller = new AbortController();
  let arrive;
  const { bench, creating } = setup('transmision', {
    signal: controller.signal,
    load: () => new Promise(resolve => (arrive = () => resolve(bench))),
  });
  controller.abort();
  await assert.rejects(creating, { name: 'AbortError' });
  arrive();
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(bench.disposed, 1);
});
