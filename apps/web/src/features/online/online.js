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

  return {
    /**
     * @param {string} mission @param {import('@despiece/assembly-core').RunLog} log
     * @returns {Promise<import('@despiece/contracts').RunResultData | null>}
     */
    submitRun: (mission, { id, entries }) => runs.submit({ id, mission, entries }),
    countStep: steps.count,
  };
}
