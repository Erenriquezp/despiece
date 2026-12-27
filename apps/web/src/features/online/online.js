// Everything the experience asks of the API. The schemas load with the first request, not with the page.
import { createApiClient } from './api-client.js';
import { createRunSync } from './run-sync.js';
import { asksNotToBeTracked, createStepCounter } from './step-counter.js';

/** @param {{ storage: import('@despiece/assembly-core').StoragePort }} options */
export function createOnline({ storage }) {
  const call = createApiClient();
  const contracts = () => import('@despiece/contracts');

  const runs = createRunSync({
    storage,
    send: async submission => call('/runs', (await contracts()).RunResult, submission),
  });
  const steps = createStepCounter({
    allowed: !asksNotToBeTracked(),
    // A beacon outlives the page and nobody waits for its answer.
    send: report =>
      navigator.sendBeacon?.('/api/events', new Blob([JSON.stringify(report)], { type: 'application/json' })),
  });
  if (runs.waiting) runs.flush();

  /** Answers of this visit, so opening a finished mission again does not ask again. */
  const results = new Map();
  /** Views opened on this visit: the act asks once without the 3D and once with it. */
  const views = new Map();
  /** Remember what `ask` promises under `key`, unless it comes to nothing. */
  function once(memory, key, ask) {
    if (!memory.has(key)) {
      const answer = ask().then(
        value => value ?? (memory.delete(key), null),
        () => (memory.delete(key), null),
      );
      memory.set(key, answer);
    }
    return memory.get(key);
  }

  return {
    /**
     * @param {string} mission @param {import('@despiece/assembly-core').RunLog} log
     * @returns {Promise<import('@despiece/contracts').RunResultData | null>}
     */
    submitRun: (mission, { id, entries }) => once(results, id, () => runs.submit({ id, mission, entries })),
    /**
     * @param {import('@despiece/contracts').ShareViewData} view
     * @returns {Promise<string>} the id of its link; rejects when there is none
     */
    createShare: async view => (await call('/shares', (await contracts()).ShareCreated, view)).id,
    /** @param {string} id @returns {Promise<import('@despiece/contracts').ShareViewData | null>} */
    openShare: id => once(views, id, async () => call(`/shares/${id}`, (await contracts()).ShareView)),
    countStep: steps.count,
  };
}
