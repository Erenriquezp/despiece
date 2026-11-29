// Suspension's reward, the compression bench (missions design §5): shorten one spring or both by up
// to 25 %, by hand with the slider or with a cycle that plays only after a press. The compression is
// a matrix on the spring node (its rest matrix carries the quantization scale), so three's
// per-object previous matrix keeps TRAA's motion vectors exact.
import { Matrix4 } from 'three/webgpu';
import { compressionMatrix, springFrame } from '../suspension/spring-motion.js';
import { button, element } from './dom.js';

const MAX = 25; // %
const PERIOD = 2; // s per cycle
const SIDES = [
  ['izquierdo', 'Izquierdo', ['resorte_izquierdo']],
  ['derecho', 'Derecho', ['resorte_derecho']],
  ['ambos', 'Ambos', ['resorte_izquierdo', 'resorte_derecho']],
];

/** @param {{ stage: object, bench: object }} context */
export function createCompressionReward({ stage, bench }) {
  const springs = ['resorte_izquierdo', 'resorte_derecho']
    .map(name => {
      const object = bench.nodeObject(name);
      return object?.isMesh ? { name, object, frame: springFrame(object.geometry), rest: null } : null;
    })
    .filter(Boolean);
  const matrix = new Matrix4();
  let side = 'ambos';
  let value = 0;
  let unsubscribe = null;
  let phase = 0;

  const controls = element('div', 'mission-reward compression');
  const sideLabel = element('p', 'mission-reward-label', 'Resortes en prueba');
  const sides = element('div', 'seg');
  sides.setAttribute('role', 'group');
  sides.setAttribute('aria-label', 'Resortes en prueba');
  const sideButtons = new Map(
    SIDES.map(([id, text]) => {
      const choice = button('', text, () => {
        side = id;
        renderSides();
        apply(value);
      });
      return [id, choice];
    }),
  );
  sides.append(...sideButtons.values());
  const label = element('label', '', 'Acortamiento ');
  const output = element('output', '');
  label.append(output);
  const amount = element('input');
  amount.type = 'range';
  amount.min = '0';
  amount.max = String(MAX);
  amount.value = '0';
  amount.id = 'compression-amount';
  label.htmlFor = amount.id;
  const cycle = button('pill ink', 'Reproducir ciclo', () => (unsubscribe ? pause() : play()));
  cycle.dataset.focusKey = 'reward-compression';
  const release = button('pill glass', 'Liberar resortes', () => {
    pause();
    apply(0);
  });
  const actions = element('div', 'card-actions');
  actions.append(cycle, release);
  controls.append(sideLabel, sides, label, amount, actions);

  const onInput = () => apply(amount.valueAsNumber);
  amount.addEventListener('input', onInput);

  function renderSides() {
    for (const [id, choice] of sideButtons) choice.setAttribute('aria-pressed', String(id === side));
  }

  function apply(next) {
    value = Math.max(0, Math.min(MAX, Math.round(next)));
    amount.value = String(value);
    output.value = `${value} %`;
    const tested = SIDES.find(([id]) => id === side)[2];
    for (const spring of springs) {
      const fraction = tested.includes(spring.name) ? value / 100 : 0;
      if (fraction === 0 && !spring.rest) continue;
      if (!spring.rest) {
        spring.object.updateMatrix();
        spring.rest = spring.object.matrix.clone();
        spring.object.matrixAutoUpdate = false;
      }
      spring.object.matrix.copy(spring.rest).multiply(compressionMatrix(spring.frame, fraction, matrix));
      spring.object.matrixWorldNeedsUpdate = true;
    }
    stage.markShadowsDirty();
    stage.request?.();
  }

  function play() {
    phase = 0;
    unsubscribe = stage.onFrame(dt => {
      phase += Math.min(dt, 0.05) / PERIOD;
      apply((MAX * (1 - Math.cos(2 * Math.PI * phase))) / 2);
      return true;
    });
    cycle.textContent = 'Pausar ciclo';
    cycle.setAttribute('aria-pressed', 'true');
  }

  function pause() {
    unsubscribe?.();
    unsubscribe = null;
    cycle.textContent = 'Reproducir ciclo';
    cycle.setAttribute('aria-pressed', 'false');
  }

  function stop() {
    pause();
    apply(0);
    for (const spring of springs) {
      if (!spring.rest) continue;
      spring.object.matrixAutoUpdate = true;
      spring.object.matrix.copy(spring.rest);
      spring.object.matrix.decompose(spring.object.position, spring.object.quaternion, spring.object.scale);
      spring.object.matrixWorldNeedsUpdate = true;
      spring.rest = null;
    }
    side = 'ambos';
    renderSides();
  }

  renderSides();
  apply(0);

  return {
    name: 'compression',
    controls,
    get running() {
      return unsubscribe !== null;
    },
    get debug() {
      return { amount: value, side, held: springs.filter(spring => spring.rest !== null).map(spring => spring.name) };
    },
    stop,
    dispose() {
      stop();
      amount.removeEventListener('input', onInput);
    },
  };
}
