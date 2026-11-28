import { expect, test } from 'vitest';
import { beatsMissionRecord, fromLegacyRecord, recordOf } from '../src/missions/records.js';

const record = { version: 2, hints: 2, attempts: 5, timeMs: 100, scoring: 2 };

test('fewer hints wins', () => {
  const result = { ...record, hints: 1, attempts: 8, timeMs: 150 };
  expect(beatsMissionRecord(result, record)).toBe(true);
  expect(beatsMissionRecord(record, result)).toBe(false);
});

test('equal hints favor fewer attempts', () => {
  const result = { ...record, attempts: 4, timeMs: 150 };
  expect(beatsMissionRecord(result, record)).toBe(true);
  expect(beatsMissionRecord(record, result)).toBe(false);
});

test('equal hints and attempts favor shorter time', () => {
  const result = { ...record, timeMs: 80 };
  expect(beatsMissionRecord(result, record)).toBe(true);
  expect(beatsMissionRecord(record, result)).toBe(false);
  expect(beatsMissionRecord({ ...record }, record)).toBe(false);
});

test('a legacy record without time loses a tie', () => {
  const legacy = fromLegacyRecord({ attempts: 5, assists: 2 });
  expect(beatsMissionRecord(record, legacy)).toBe(true);
  expect(beatsMissionRecord(legacy, record)).toBe(false);
  expect(beatsMissionRecord({ ...legacy }, legacy)).toBe(false);
  expect(beatsMissionRecord({ ...record, attempts: 6 }, legacy)).toBe(false);
});

test('fromLegacyRecord maps assists to hints with scoring 1', () => {
  expect(fromLegacyRecord({ attempts: 8, assists: 3 })).toEqual({
    version: 2,
    hints: 3,
    attempts: 8,
    timeMs: null,
    scoring: 1,
  });
});

test('any result wins when no record exists', () => {
  expect(beatsMissionRecord(record, null)).toBe(true);
});

test('recordOf captures elapsed time and counters with scoring 2', () => {
  const run = {
    version: 2,
    mission: 'mission',
    mode: 'reto',
    done: ['a'],
    attempts: 5,
    hints: 2,
    elapsedMs: 100,
    completed: true,
  };
  expect(recordOf(run)).toEqual(record);
});
