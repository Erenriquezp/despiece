import { expect, test } from 'vitest';
import {
  createRun,
  missionPose,
  MISSIONS,
  partNames,
  partOffset,
  reduceRun,
  SUSPENSION,
  stages,
  TRANSMISSION,
  transmissionSteps,
  V2_MISSIONS,
  validateMission,
  WHEEL,
  springs,
} from '@taller-moto/assembly-core';

test('every definition validates', () => {
  expect(MISSIONS).toEqual({ rueda: WHEEL, transmision: TRANSMISSION, suspension: SUSPENSION });
  expect([...V2_MISSIONS]).toEqual(['rueda', 'transmision', 'suspension']);
  for (const def of Object.values(MISSIONS)) expect(validateMission(def)).toBe(def);

  const carried = ['rin', 'eje', 'separador_izquierdo', 'separador_derecho'];
  expect(WHEEL.moves).toEqual(
    stages.map(({ id, title }, index) => ({
      id,
      label: title,
      requires: index ? [stages[index - 1].id] : [],
      parts: id === 'rueda' ? ['neumatico', ...carried] : [id],
      ...(id === 'rueda' ? { carries: carried } : {}),
    })),
  );
  expect(TRANSMISSION.moves.map(({ id, requires }) => [id, requires])).toEqual([
    ['pinon', []],
    ['corona', ['pinon']],
    ['cadena', ['corona']],
  ]);
  expect(SUSPENSION.moves).toEqual(
    springs.map(({ id, label, support }) => ({
      id,
      label,
      parts: [id],
      requires: [],
      offers: ['pata_izquierda', 'pata_derecha'],
      target: support,
    })),
  );
});

test('the wheel pose matches partOffset × 0.1 for every step and fraction', () => {
  const parts = Object.keys(partNames);
  for (let step = 0; step <= stages.length; step += 1) {
    const done = stages.slice(0, step).map(({ id }) => id);
    for (const amount of [0, 0.25, 0.5, 0.88, 1]) {
      const active = stages[step] && amount > 0 ? { move: stages[step].id, amount } : null;
      const expected = Object.fromEntries(
        parts.map(id => [id, partOffset(id, step + (active?.amount ?? 0)).map(value => value * 0.1)]),
      );
      expect(missionPose(WHEEL, done, active)).toEqual(expected);
    }
  }
});

test('step 5 moves the four carried parts with the tyre', () => {
  const done = stages.slice(0, 4).map(({ id }) => id);
  const before = missionPose(WHEEL, done, null);
  const halfway = missionPose(WHEEL, done, { move: 'rueda', amount: 0.5 });
  expect(halfway.neumatico[0]).toBeGreaterThan(before.neumatico[0]);
  for (const part of WHEEL.moves[4].carries) {
    halfway[part].forEach((value, axis) => {
      expect(value - before[part][axis]).toBeCloseTo(halfway.neumatico[axis] - before.neumatico[axis]);
    });
  }
});

test('undoing step 5 returns the pose of step 4 complete', () => {
  const fourth = WHEEL.moves
    .slice(0, 4)
    .reduce((run, { id }) => reduceRun(WHEEL, run, { type: 'place', move: id }).run, createRun(WHEEL, 'guiado'));
  const fifth = reduceRun(WHEEL, fourth, { type: 'place', move: 'rueda' }).run;
  const undone = reduceRun(WHEEL, fifth, { type: 'undo' }).run;
  expect(missionPose(WHEEL, undone.done, null)).toEqual(missionPose(WHEEL, fourth.done, null));
  expect(missionPose(WHEEL, undone.done, null)).not.toEqual(missionPose(WHEEL, fifth.done, null));
});

test('a pending transmission part sits at its offset × 0.1, the active one interpolates, a done one is at zero', () => {
  const pose = missionPose(TRANSMISSION, ['pinon'], { move: 'corona', amount: 0.25 });
  expect(pose.pinon).toEqual([0, 0, 0]);
  expect(pose.corona).toEqual(transmissionSteps[1].offset.map(value => value * 0.1 * 0.75));
  expect(pose.cadena).toEqual(transmissionSteps[2].offset.map(value => value * 0.1));
});

test('the suspension pose keeps the legs fixed and moves each spring independently', () => {
  const pose = missionPose(SUSPENSION, ['resorte_derecho'], { move: 'resorte_izquierdo', amount: 0.5 });
  expect(pose).toEqual({
    pata_izquierda: [0, 0, 0],
    pata_derecha: [0, 0, 0],
    resorte_izquierdo: springs[0].offset.map(value => value * 0.1 * 0.5),
    resorte_derecho: [0, 0, 0],
  });
});
