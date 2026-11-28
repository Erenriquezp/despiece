// One scroll-progress value for the whole story: the page scrolls natively (momentum, keyboard,
// accessibility intact) and the 3D follows a spring-smoothed copy so it never jitters.
import { springStep } from '../../engine/spring.js';

const HALF_LIFE = 0.12; // seconds
const SETTLED = 1e-4;

export function windowScrollSource() {
  return {
    read: () => ({ y: window.scrollY, max: document.documentElement.scrollHeight - window.innerHeight }),
    subscribe(listener) {
      window.addEventListener('scroll', listener, { passive: true });
      window.addEventListener('resize', listener, { passive: true });
      return () => {
        window.removeEventListener('scroll', listener);
        window.removeEventListener('resize', listener);
      };
    },
  };
}

/**
 * @param {{ source?: ReturnType<typeof windowScrollSource>, reducedMotion?: boolean, onChange?: () => void }} [options]
 */
export function createScrollProgress({
  source = windowScrollSource(),
  reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches,
  onChange = () => {},
} = {}) {
  const read = () => {
    const { y, max } = source.read();
    return max > 0 ? Math.min(Math.max(y / max, 0), 1) : 0;
  };
  // Start where the page already is: a reload restores scrollY and must not glide from the top.
  const state = { value: read(), velocity: 0 };
  const progress = {
    target: state.value,
    value: state.value,
    /** @returns {boolean} true while the smoothed value is still moving */
    update(dt) {
      if (reducedMotion) state.value = progress.target;
      else springStep(state, progress.target, dt, HALF_LIFE);
      progress.value = state.value;
      return Math.abs(state.value - progress.target) > SETTLED || Math.abs(state.velocity) > SETTLED;
    },
    dispose: () => unsubscribe(),
  };
  const unsubscribe = source.subscribe(() => {
    progress.target = read();
    onChange();
  });
  return progress;
}
