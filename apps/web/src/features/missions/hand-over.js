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
    dispose: () => veil.remove(),
  };
}

/**
 * @param {{ stage: object, hero: object, explodeFrom: number, reducedMotion: boolean, veil: object,
 *   showBench: () => void, hideBench: () => void, signal: AbortSignal }} options
 */
export async function enterBench({ stage, hero, explodeFrom, reducedMotion, veil, showBench, signal }) {
  const assemble = reducedMotion ? 0 : ASSEMBLE_MS * Math.min(1, explodeFrom * 1.5);
  await animate(stage, assemble, t => hero.setExplode(explodeFrom * (1 - t)), signal);
  stage.markShadowsDirty();
  if (signal.aborted) return;
  await veil.dip(stage, reducedMotion ? 0 : DIP_MS, showBench, signal);
}

export async function leaveBench({ stage, reducedMotion, veil, hideBench, signal }) {
  await veil.dip(stage, reducedMotion ? 0 : DIP_MS, hideBench, signal);
}
