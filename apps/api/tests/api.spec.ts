import { createScheduledController } from 'cloudflare:test';
import { MISSIONS, type LogEntry } from '@despiece/assembly-core';
import { RunResult, ShareCreated, ShareView, StepSummary } from '@despiece/contracts';
import { describe, expect, test } from 'vitest';
import worker from '../src/index.js';
import { ENOUGH_RUNS } from '../src/runs.js';
import { UNUSED_FOR } from '../src/shares.js';
import { call, rows } from './helpers.js';
import { testEnv } from './setup.js';

/** A clean run of the wheel, one move every `pace` ms. */
const entriesAt = (pace: number, hints = 0): LogEntry[] => [
  ...Array.from({ length: hints }, () => ({ at: 0, type: 'hint' as const })),
  ...MISSIONS.rueda.moves.map(({ id }, i) => ({ at: (i + 1) * pace, type: 'place' as const, move: id })),
];
const submit = (entries: LogEntry[], id: string = crypto.randomUUID()) =>
  call('POST', '/runs', { id, mission: 'rueda', entries });

describe('runs', () => {
  test('the server counts the run itself and says nothing about too few runs', async () => {
    const response = await submit(entriesAt(1000, 2));
    expect(response.status).toBe(201);
    const result = RunResult.parse(await response.json());
    expect(result).toEqual({ hints: 2, attempts: 6, timeMs: 6000, betterThan: null });
    expect(await rows('SELECT mission, hints, attempts, time_ms FROM runs')).toEqual([
      { mission: 'rueda', hints: 2, attempts: 6, time_ms: 6000 },
    ]);
  });

  test('with enough runs it compares by hints, then attempts, then time', async () => {
    // 10 slower runs, 5 faster ones and 5 fast ones that needed a hint.
    for (let i = 0; i < 10; i++) await submit(entriesAt(3000));
    for (let i = 0; i < 5; i++) await submit(entriesAt(500));
    for (let i = 0; i < ENOUGH_RUNS - 15; i++) await submit(entriesAt(400, 1));
    const { betterThan } = RunResult.parse(await (await submit(entriesAt(1000))).json());
    expect(betterThan).toBe(75);
  });

  test('the same run sent twice counts once', async () => {
    const id = crypto.randomUUID();
    expect((await submit(entriesAt(1000), id)).status).toBe(201);
    expect((await submit(entriesAt(1000), id)).status).toBe(201);
    expect(await rows('SELECT id FROM runs')).toHaveLength(1);
  });

  test('runs that are unfinished, impossible or malformed are refused and not stored', async () => {
    expect((await submit(entriesAt(1000).slice(0, 3))).status).toBe(422);
    expect((await submit(entriesAt(10))).status).toBe(422);
    expect((await submit(entriesAt(1000).reverse())).status).toBe(422);
    expect((await call('POST', '/runs', '{broken')).status).toBe(400);
    const claimed = { id: crypto.randomUUID(), mission: 'rueda', entries: entriesAt(1000), attempts: 0 };
    expect((await call('POST', '/runs', claimed)).status).toBe(400);
    expect(await rows('SELECT id FROM runs')).toHaveLength(0);
  });
});

describe('shares', () => {
  const view = { position: [0.31, 0.12, -0.2], target: [0, 0.05, 0], aspect: 1.6 };

  test('a view comes back from its link, and the same view is the same link', async () => {
    const created = await call('POST', '/shares', view);
    expect(created.status).toBe(201);
    const { id } = ShareCreated.parse(await created.json());
    const again = ShareCreated.parse(
      await (await call('POST', '/shares', { ...view, target: [0, 0.050001, 0] })).json(),
    );
    expect(again.id).toBe(id);
    const opened = await call('GET', `/shares/${id}`);
    expect(ShareView.parse(await opened.json())).toEqual(view);
    expect(opened.headers.get('Cache-Control')).toBe('no-store');
  });

  test('unknown, malformed and expired links are not found', async () => {
    const { id } = ShareCreated.parse(await (await call('POST', '/shares', view)).json());
    expect((await call('GET', '/shares/aaaaaaaaaa')).status).toBe(404);
    expect((await call('GET', "/shares/'%20OR%201=1")).status).toBe(404);
    await testEnv.DB.prepare('UPDATE shares SET used_at = ?1')
      .bind(Date.now() - UNUSED_FOR - 1)
      .run();
    expect((await call('GET', `/shares/${id}`)).status).toBe(404);
    await worker.scheduled(createScheduledController({ scheduledTime: new Date() }), testEnv);
    expect(await rows('SELECT id FROM shares')).toHaveLength(0);
  });

  test('opening a link keeps it alive', async () => {
    const { id } = ShareCreated.parse(await (await call('POST', '/shares', view)).json());
    await testEnv.DB.prepare('UPDATE shares SET used_at = ?1')
      .bind(Date.now() - UNUSED_FOR + 60_000)
      .run();
    await call('GET', `/shares/${id}`);
    const [{ used_at }] = await rows<{ used_at: number }>('SELECT used_at FROM shares');
    expect(Date.now() - used_at).toBeLessThan(60_000);
  });
});

describe('events', () => {
  const move = MISSIONS.rueda.moves[0].id;
  const step = { mission: 'rueda', mode: 'reto', move, outcome: 'order', count: 2 };

  test('counts add up per day and step', async () => {
    expect((await call('POST', '/events', { steps: [step, { ...step, outcome: 'placed', count: 1 }] })).status).toBe(
      204,
    );
    await call('POST', '/events', { steps: [step] });
    expect(await rows('SELECT mission, move, outcome, count FROM step_counts ORDER BY outcome')).toEqual([
      { mission: 'rueda', move, outcome: 'order', count: 4 },
      { mission: 'rueda', move, outcome: 'placed', count: 1 },
    ]);
  });

  test('the summary counts wrong attempts per step, worst first, and leaves out steps tried too little', async () => {
    const [first, second, third] = MISSIONS.rueda.moves.map(({ id }) => id);
    const report = (id: string, outcome: string, count: number, mode = 'reto') => ({
      ...step,
      move: id,
      outcome,
      count,
      mode,
    });
    const empty = await call('GET', '/events');
    expect(StepSummary.parse(await empty.json())).toEqual({ steps: [] });
    await call('POST', '/events', {
      steps: [
        report(first, 'placed', 18),
        report(first, 'order', 2),
        report(second, 'placed', 10),
        report(second, 'order', 4),
        report(second, 'target', 5, 'guiado'),
        report(second, 'placed', 1, 'guiado'),
        report(second, 'hint', 50),
        report(third, 'order', 19),
      ],
    });
    const answer = await call('GET', '/events');
    expect(answer.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(StepSummary.parse(await answer.json())).toEqual({
      steps: [
        { mission: 'rueda', move: second, attempts: 20, failed: 9 },
        { mission: 'rueda', move: first, attempts: 20, failed: 2 },
      ],
    });
  });

  test('a step of another mission is refused', async () => {
    const foreign = { ...step, mission: 'transmision' };
    expect((await call('POST', '/events', { steps: [foreign] })).status).toBe(400);
  });
});

describe('around every route', () => {
  test('only JSON, small and not too often', async () => {
    const plain = { 'Content-Type': 'text/plain' };
    expect((await call('POST', '/shares', '{}', plain)).status).toBe(415);
    expect((await call('POST', '/shares', JSON.stringify('x'.repeat(60_000)))).status).toBe(413);
    const from = { 'CF-Connecting-IP': '192.0.2.7' };
    const codes = [];
    for (let i = 0; i < 61; i++) codes.push((await call('POST', '/shares', {}, from)).status);
    expect(codes.slice(0, 60).every(code => code === 400)).toBe(true);
    expect(codes[60]).toBe(429);
    expect((await call('GET', '/health', undefined, from)).status).toBe(200);
  });

  test('unknown routes answer in JSON and a broken database is a 503 without details', async () => {
    const missing = await call('GET', '/nada');
    expect([missing.status, await missing.json()]).toEqual([404, { error: 'not-found' }]);
    await testEnv.DB.prepare('ALTER TABLE shares RENAME TO away').run();
    const broken = await call('GET', '/shares/aaaaaaaaaa');
    await testEnv.DB.prepare('ALTER TABLE away RENAME TO shares').run();
    expect([broken.status, await broken.json()]).toEqual([503, { error: 'unavailable' }]);
  });
});
