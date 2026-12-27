import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryStorage } from '@despiece/assembly-core';
import { ApiError, createApiClient } from '../src/features/online/api-client.js';
import { PENDING_KEY, createRunSync } from '../src/features/online/run-sync.js';
import { asksNotToBeTracked, createStepCounter } from '../src/features/online/step-counter.js';

const anything = { safeParse: data => ({ success: data?.ok === true, data }) };
const answering = (status, body) => async () =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const failure = async promise => {
  const error = await promise.then(
    () => null,
    reason => reason,
  );
  assert.ok(error instanceof ApiError);
  return error.retry;
};

test('the client tells what is worth trying again', async () => {
  const call = request => createApiClient({ request, timeout: 20 })('/x', anything);
  assert.deepEqual(await call(answering(200, { ok: true })), { ok: true });
  assert.equal(await failure(call(answering(503, {}))), true);
  assert.equal(await failure(call(answering(429, {}))), true);
  assert.equal(await failure(call(answering(422, {}))), false);
  assert.equal(await failure(call(answering(200, '<!doctype html>'))), true, 'a host without the API');
  assert.equal(await failure(call(answering(200, { ok: false }))), true);
  const offline = async () => {
    throw new TypeError('Failed to fetch');
  };
  assert.equal(await failure(call(offline)), true);
  const silent = (_url, { signal }) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  // AbortSignal.timeout does not keep Node alive on its own.
  const alive = setTimeout(() => {}, 1000);
  assert.equal(await failure(call(silent)), true, 'too slow');
  clearTimeout(alive);
});

test('a run that cannot be sent waits, also across visits, and goes out in order', async () => {
  const storage = createMemoryStorage();
  const sent = [];
  let up = false;
  const send = async ({ id }) => {
    if (!up) throw new ApiError('down', true);
    sent.push(id);
    return { id };
  };
  const first = createRunSync({ storage, send });
  assert.equal(await first.submit({ id: 'a' }), null);
  assert.equal(await first.submit({ id: 'b' }), null);
  assert.equal(JSON.parse(storage.getItem(PENDING_KEY)).length, 2);

  up = true;
  const second = createRunSync({ storage, send });
  assert.equal(second.waiting, 2);
  const [, answer] = await Promise.all([second.flush(), second.submit({ id: 'c' })]);
  assert.deepEqual(answer, { id: 'c' });
  assert.deepEqual(sent, ['a', 'b', 'c']);
  assert.equal(second.waiting, 0);
});

test('a refused run is dropped and does not block the next one', async () => {
  const send = async ({ id }) => {
    if (id === 'bad') throw new ApiError('HTTP 422', false);
    return { id };
  };
  const runs = createRunSync({ storage: createMemoryStorage([[PENDING_KEY, '[{"id":"bad"}]']]), send });
  assert.deepEqual(await runs.submit({ id: 'good' }), { id: 'good' });
  assert.equal(runs.waiting, 0);
  assert.equal(createRunSync({ storage: createMemoryStorage([[PENDING_KEY, '{oops']]), send }).waiting, 0);
});

test('steps are added up and leave together when the page is hidden', () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const reports = [];
  const steps = createStepCounter({ allowed: true, page, send: report => reports.push(report) });
  steps.count('rueda', 'reto', 'rin', 'order');
  steps.count('rueda', 'reto', 'rin', 'order');
  steps.count('rueda', 'reto', 'rin', 'placed');
  assert.equal(reports.length, 0);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  page.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(
    reports.map(({ steps: rows }) => rows.map(({ outcome, count }) => [outcome, count])),
    [
      [
        ['order', 2],
        ['placed', 1],
      ],
    ],
  );
});

test('a browser that asks not to be tracked is not counted', () => {
  assert.equal(asksNotToBeTracked({ globalPrivacyControl: true }), true);
  assert.equal(asksNotToBeTracked({ doNotTrack: '1' }), true);
  assert.equal(asksNotToBeTracked({ doNotTrack: null }), false);
  const steps = createStepCounter({
    allowed: false,
    page: new EventTarget(),
    send: () => assert.fail('nothing may be sent'),
  });
  steps.count('rueda', 'reto', 'rin', 'order');
  steps.flush();
});
