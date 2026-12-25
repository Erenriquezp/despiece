// How open the exploded bike is, on a spring: acts set where it goes and hear where it is.
import { springStep } from '../../engine/spring.js';

const HALF_LIFE = 0.16;

/**
 * @param {object} stage
 * @param {{ from: number, reducedMotion: boolean, apply: (value: number) => void }} options
 *   from: 0 (assembled) to 1 (fully open); apply: pose the bike, called right away and on every step
 */
export function createSeparation(stage, { from, reducedMotion, apply }) {
  const state = { value: from, velocity: 0 };
  let goal = from;
  const show = () => {
    apply(state.value);
    stage.studio?.invalidateShadows();
  };
  show();
  const unsubscribe = stage.onFrame(dt => {
    if (state.value === goal) return false;
    springStep(state, goal, dt, reducedMotion ? 0 : HALF_LIFE);
    if (Math.abs(state.value - goal) < 1e-4 && Math.abs(state.velocity) < 1e-3) {
      state.value = goal;
      state.velocity = 0;
    }
    show();
    return true;
  });
  return {
    /** @param {number} value */
    to(value) {
      goal = value;
      stage.request();
    },
    dispose: unsubscribe,
  };
}
