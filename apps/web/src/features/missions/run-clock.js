/**
 * @param {{
 *   now: () => number,
 *   isHidden: () => boolean,
 *   onTick: (ms: number) => void,
 *   interval?: number,
 *   setTimer?: (fn: () => void, ms: number) => number,
 *   clearTimer?: (id: number) => void,
 *   subscribeVisibility?: (listener: () => void) => () => void,
 * }} options
 */
export function createRunClock({
  now,
  isHidden,
  onTick,
  interval = 1000,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  subscribeVisibility = listener => {
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  },
}) {
  let running = false;
  let disposed = false;
  /** @type {number | null} */
  let visibleSince = null;
  /** @type {number | null} */
  let timer = null;
  let pending = 0;

  function cancelTick() {
    if (timer === null) return;
    clearTimer(timer);
    timer = null;
  }

  function collectVisibleTime() {
    if (visibleSince === null) return;
    const time = now();
    pending += time - visibleSince;
    visibleSince = time;
  }

  function scheduleTick() {
    timer = setTimer(tick, Math.max(0, interval - pending));
  }

  function tick() {
    timer = null;
    collectVisibleTime();
    if (pending < interval) {
      scheduleTick();
      return;
    }
    const elapsed = pending;
    pending = 0;
    scheduleTick();
    if (elapsed > 0) onTick(elapsed);
  }

  function updateVisibility() {
    if (!running) return;
    if (isHidden()) {
      collectVisibleTime();
      visibleSince = null;
      cancelTick();
    } else if (visibleSince === null) {
      visibleSince = now();
      scheduleTick();
    }
  }

  const unsubscribe = subscribeVisibility(updateVisibility);

  return {
    start() {
      if (running || disposed) return;
      running = true;
      updateVisibility();
    },
    /** Report the time so far now, so what happens next is timed exactly. */
    flush() {
      if (!running) return;
      cancelTick();
      collectVisibleTime();
      const elapsed = pending;
      pending = 0;
      if (visibleSince !== null) scheduleTick();
      if (elapsed > 0) onTick(elapsed);
    },
    stop() {
      if (!running) return;
      collectVisibleTime();
      running = false;
      visibleSince = null;
      cancelTick();
      const elapsed = pending;
      pending = 0;
      if (elapsed > 0) onTick(elapsed);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      running = false;
      visibleSince = null;
      pending = 0;
      cancelTick();
      unsubscribe();
    },
  };
}
