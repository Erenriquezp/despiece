// Each mission's reward once it is assembled (missions design §5): the controls the done card shows
// and the motion they drive on the bench. Nothing starts without a press; stop() always returns
// the bench to rest, whatever the reward was doing.
import { SILENCE } from '../audio/sound.js';
import { button, element } from './dom.js';
import { createCompressionReward } from './compression-reward.js';
import { createDriveReward } from './drive-reward.js';
import { createWheelSpin } from './wheel-spin.js';

/**
 * @typedef {{
 *   name: string,
 *   controls: HTMLElement,
 *   readonly running: boolean,
 *   stop(): void,
 *   dispose(): void,
 *   debug?: object,
 * }} Reward
 */
/** @typedef {{ stage: object, bench: object, reducedMotion: boolean, sound?: Pick<ReturnType<typeof import('../audio/sound.js').createSound>, 'running'> }} RewardContext */

/** @param {RewardContext} context @returns {Reward} */
function spinReward({ stage, bench, sound = SILENCE }) {
  const spin = createWheelSpin(
    stage,
    ['neumatico', 'rin'].map(name => bench.nodeObject(name)).filter(Boolean),
    sound.running('wheel'),
  );
  const press = button('pill glass', 'Probar giro', () => label(spin.toggle()));
  press.dataset.focusKey = 'reward-spin';
  const label = running => {
    press.textContent = running ? 'Pausar giro' : 'Probar giro';
  };
  label(false);
  const controls = element('div', 'mission-reward');
  controls.append(press);
  const stop = () => {
    spin.stop();
    label(false);
  };
  return {
    name: 'spin',
    controls,
    get running() {
      return spin.running;
    },
    stop,
    dispose: stop,
  };
}

/** @type {Record<string, (context: RewardContext) => Reward>} */
const FACTORIES = { spin: spinReward, drive: createDriveReward, compression: createCompressionReward };

/** @param {string} name @param {RewardContext} context @returns {Reward | null} */
export function createReward(name, context) {
  return FACTORIES[name]?.(context) ?? null;
}
