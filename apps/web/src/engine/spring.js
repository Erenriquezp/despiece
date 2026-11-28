// Critically damped spring parameterised by half-life (the time to close about half the gap).
// Exact closed-form step, so it stays stable for long frames and never overshoots from rest.

/**
 * Advance `state` towards `target` by `dt` seconds. Mutates `state`.
 * @param {{ value: number, velocity: number }} state
 * @param {number} target
 * @param {number} dt
 * @param {number} halfLife  seconds; 0 snaps
 */
export function springStep(state, target, dt, halfLife) {
  if (!(halfLife > 0)) {
    state.value = target;
    state.velocity = 0;
    return;
  }
  const y = (2 * Math.LN2) / halfLife;
  const j0 = state.value - target;
  const j1 = state.velocity + j0 * y;
  const decay = Math.exp(-y * dt);
  state.value = decay * (j0 + j1 * dt) + target;
  state.velocity = decay * (state.velocity - j1 * y * dt);
}
