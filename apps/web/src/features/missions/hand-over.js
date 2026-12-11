// The hand-over between the hero and a mission bench (missions design §5, owner's choice): the
// bike assembles, the rest dims, and a short dip through the backdrop swaps the hero's parts for the
// bench in place. Leaving plays it backwards. Reduced motion: a cut.
export const DIP_MS = 150;
const ASSEMBLE_MS = 700;

const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Run `step(eased progress)` on the stage loop for `ms`; resolves early (at 1) when aborted. */
export function animate(stage, ms, step, signal) {
  if (!ms || !stage) {
    step(1);
    return Promise.resolve();
  }
  return new Promise(resolve => {
    const start = performance.now();
    const unsubscribe = stage.onFrame(() => {
      const t = signal?.aborted ? 1 : Math.min((performance.now() - start) / ms, 1);
      step(ease(t));
      if (t < 1) return true;
      queueMicrotask(unsubscribe);
      resolve();
      return false;
    });
  });
}

/** Full-screen veil in the backdrop colour; `dip(ms, atPeak)` fades in, calls atPeak, fades out. */
export function createVeil() {
  const veil = document.createElement('div');
  veil.className = 'mission-veil';
  veil.setAttribute('aria-hidden', 'true');
  document.body.append(veil);
  return {
    async dip(stage, ms, atPeak, signal) {
      if (!ms) {
        atPeak();
        return;
      }
      await animate(stage, ms / 2, t => (veil.style.opacity = String(t)), signal);
      atPeak();
      await animate(stage, ms / 2, t => (veil.style.opacity = String(1 - t)), signal);
    },
    clear: () => (veil.style.opacity = '0'),
    dispose: () => veil.remove(),
  };
}

/** Gather the exploded hero into the whole bike (a cut with reduced motion). */
export async function assembleHero({ stage, hero, explodeFrom, reducedMotion, signal }) {
  const ms = reducedMotion ? 0 : ASSEMBLE_MS * Math.min(1, explodeFrom * 1.5);
  await animate(stage, ms, t => hero.setExplode(explodeFrom * (1 - t)), signal);
  stage.markShadowsDirty();
}

/**
 * @param {{ stage: object, hero: object, explodeFrom: number, reducedMotion: boolean, veil: object,
 *   showBench: () => void, hideBench: () => void, signal: AbortSignal }} options
 */
export async function enterBench({ stage, hero, explodeFrom, reducedMotion, veil, showBench, signal }) {
  await assembleHero({ stage, hero, explodeFrom, reducedMotion, signal });
  if (signal.aborted) return;
  await veil.dip(stage, reducedMotion ? 0 : DIP_MS, showBench, signal);
}

/**
 * Plays the exit dip. Resolves true once the bench is gone; when the exit is cancelled during the dip
 * it puts the bench back, clears the veil and resolves false (the act stays).
 * @returns {Promise<boolean>}
 */
export async function leaveBench({ stage, reducedMotion, veil, hideBench, showBench, signal }) {
  await veil.dip(stage, reducedMotion ? 0 : DIP_MS, hideBench, signal);
  if (!signal.aborted) return true;
  showBench();
  veil.clear();
  return false;
}

/**
 * Races `promise` against `signal`: rejects with an AbortError as soon as the signal aborts, and
 * hands a value that arrives afterwards to `onLate` so its owner can release it.
 * @template T
 * @param {Promise<T>} promise
 * @param {AbortSignal} signal
 * @param {(value: T) => void} [onLate]
 * @returns {Promise<T>}
 */
export function abortable(promise, signal, onLate = () => {}) {
  const abortError = () => new DOMException('The operation was aborted.', 'AbortError');
  if (signal.aborted) {
    promise.then(onLate, () => {});
    return Promise.reject(abortError());
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      settled = true;
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      value => {
        signal.removeEventListener('abort', onAbort);
        if (settled) onLate(value);
        else resolve(value);
      },
      error => {
        signal.removeEventListener('abort', onAbort);
        if (!settled) reject(error);
      },
    );
  });
}
