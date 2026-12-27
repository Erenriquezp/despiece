// Anonymous counters of what happens on each mission step: no id, no order, no times. Nothing is
// counted for visitors whose browser asks not to be tracked.

/** @param {Navigator} [browser] */
export function asksNotToBeTracked(browser = navigator) {
  return browser.globalPrivacyControl === true || browser.doNotTrack === '1';
}

const MOST_ROWS = 60;
const MOST_TIMES = 100;

/**
 * @param {{ send: (report: { steps: object[] }) => void, allowed: boolean, page?: Document }} options
 */
export function createStepCounter({ send, allowed, page = document }) {
  let counts = new Map();

  function flush() {
    if (!counts.size) return;
    const steps = [...counts.values()];
    counts = new Map();
    send({ steps });
  }

  // The last moment a page is sure to get, also on phones.
  if (allowed) page.addEventListener('visibilitychange', () => page.hidden && flush());

  return {
    flush,
    /** @param {string} mission @param {string} mode @param {string} move @param {string} outcome */
    count(mission, mode, move, outcome) {
      if (!allowed) return;
      const key = [mission, mode, move, outcome].join();
      const row = counts.get(key) ?? { mission, mode, move, outcome, count: 0 };
      if (!counts.has(key) && counts.size === MOST_ROWS) flush();
      row.count = Math.min(MOST_TIMES, row.count + 1);
      counts.set(key, row);
    },
  };
}
