// Sends finished Reto runs. What cannot be sent now waits in this browser for the next visit or the next
// finished run; each run has its own id, so sending one twice counts once.
export const PENDING_KEY = 'taller-moto:envios:v1';
const MOST = 10;

/**
 * @param {{ storage: import('@despiece/assembly-core').StoragePort,
 *   send: (submission: object) => Promise<object> }} options send rejects with an ApiError
 */
export function createRunSync({ storage, send }) {
  let pending = [];
  try {
    const saved = JSON.parse(storage.getItem(PENDING_KEY) ?? '[]');
    if (Array.isArray(saved)) pending = saved.slice(-MOST);
  } catch {
    // Nothing to resume.
  }
  let working = Promise.resolve();
  const answers = new Map(); // by run id, until whoever sent it reads it

  function save() {
    try {
      storage.setItem(PENDING_KEY, JSON.stringify(pending));
    } catch {
      // Then they wait only for this visit.
    }
  }

  /** Send everything that waits, oldest first; one round at a time. */
  function flush() {
    working = working.then(async () => {
      for (const submission of [...pending]) {
        try {
          answers.set(submission.id, await send(submission));
        } catch (error) {
          if (error?.retry !== false) break; // no luck now: keep this one and the rest
        }
        pending = pending.filter(item => item !== submission);
        save();
      }
    });
    return working;
  }

  return {
    flush,
    get waiting() {
      return pending.length;
    },
    /** @param {{ id: string }} submission @returns {Promise<object | null>} its answer, or null for now */
    async submit(submission) {
      pending = [...pending.filter(({ id }) => id !== submission.id), submission].slice(-MOST);
      save();
      await flush(); // an earlier round may already have taken it along
      const answer = answers.get(submission.id) ?? null;
      answers.delete(submission.id);
      return answer;
    },
  };
}
