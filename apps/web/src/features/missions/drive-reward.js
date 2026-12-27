// Transmission's reward, the drive bench (missions design §5): the pinion drives the chain, the
// crown and the rear wheel turn at the gear ratio, at 15–120 rpm, forward or reversed. While it
// runs the static chain hides and 32 instanced links travel along the loop (bench space).
import { driveAngles, driveGeometry, outputRatio } from '@despiece/assembly-core';
import { SILENCE } from '../audio/sound.js';
import { linksPerSecond } from './chain.js';
import { loadChainLinks } from './chain-links.js';
import { turnRotor } from './drive-motion.js';
import { button, element } from './dom.js';

const RPM = { min: 15, max: 120, step: 5, start: 45 };

/** @param {import('./rewards.js').RewardContext} context */
export function createDriveReward({ stage, bench, sound = SILENCE }) {
  const voice = sound.running('bench');
  const rotors = [
    ['pinon', 'pinion'],
    ['corona', 'crown'],
    ['rueda_trasera', 'crown'],
    ['rin_trasero', 'crown'],
  ]
    .map(([name, gear]) => {
      const object = bench.nodeObject(name);
      return object && { object, gear, quaternion: null };
    })
    .filter(Boolean);
  const chain = bench.nodeObject('cadena');

  let links = null;
  let loading = null;
  let generation = 0;
  let disposed = false;
  let unsubscribe = null;
  let active = false;
  let turn = 0;
  let direction = 1;

  // Controls.
  const controls = element('div', 'mission-reward drive');
  const label = element('label', '', 'Velocidad del piñón');
  const speed = element('input');
  speed.type = 'range';
  speed.min = String(RPM.min);
  speed.max = String(RPM.max);
  speed.step = String(RPM.step);
  speed.value = String(RPM.start);
  speed.id = 'drive-speed';
  label.htmlFor = speed.id;
  const readout = element('p', 'mission-readout');
  const inputRpm = element('output', '');
  const outputRpm = element('output', '');
  readout.append('Piñón ', inputRpm, ' · Rueda ', outputRpm);
  const run = button('pill ink', 'Iniciar prueba', () => toggle());
  run.dataset.focusKey = 'reward-drive';
  const reverse = button('pill glass', 'Invertir sentido', () => {
    direction *= -1;
    reverse.setAttribute('aria-pressed', String(direction < 0));
  });
  reverse.setAttribute('aria-pressed', 'false');
  const actions = element('div', 'card-actions');
  actions.append(run, reverse);
  controls.append(label, speed, readout, actions);
  const readouts = () => {
    inputRpm.value = `${speed.valueAsNumber} rpm`;
    outputRpm.value = `${Math.round(speed.valueAsNumber * outputRatio)} rpm`;
  };
  speed.addEventListener('input', readouts);
  readouts();

  function draw() {
    const angles = driveAngles(turn);
    for (const rotor of rotors) {
      turnRotor(rotor.object, rotor.quaternion, angles[rotor.gear]);
    }
    links.place(turn * driveGeometry.pinion.radius);
    stage.markShadowsDirty();
  }

  function begin() {
    for (const rotor of rotors) rotor.quaternion = rotor.object.quaternion.clone();
    chain.parent.add(links.mesh);
    draw();
    links.show();
    chain.visible = false;
    active = true;
  }

  function play() {
    unsubscribe = stage.onFrame(dt => {
      links.beginFrame();
      const turning = (speed.valueAsNumber / 60) * 2 * Math.PI; // rad/s
      turn += direction * turning * Math.min(dt, 0.05);
      voice.update({ fraction: speed.valueAsNumber / RPM.max, links: linksPerSecond(turning) });
      draw();
      return true;
    });
    run.textContent = 'Pausar prueba';
  }

  function pause() {
    voice.stop();
    unsubscribe?.();
    unsubscribe = null;
    links?.sync(); // a still frame has no motion
    run.textContent = active ? 'Reanudar prueba' : 'Iniciar prueba';
    stage.request?.();
  }

  async function toggle() {
    if (unsubscribe) return pause();
    if (!links) {
      const mine = ++generation;
      loading ??= loadChainLinks(bench.slotOf('cadena') ?? 'chain');
      run.disabled = true;
      let loaded;
      try {
        loaded = await loading;
      } catch (error) {
        console.warn('Drive bench links failed to load:', error);
        loading = null;
        run.disabled = false;
        return;
      }
      run.disabled = false;
      if (disposed) {
        loaded.dispose();
        return;
      }
      links = loaded;
      // stop() ran while the links were on their way: keep them for later, but never start now.
      if (mine !== generation) return;
    }
    if (!active) begin();
    play();
  }

  function stop() {
    generation += 1;
    pause();
    if (active) {
      for (const rotor of rotors) rotor.object.quaternion.copy(rotor.quaternion);
      links.hide();
      links.mesh.removeFromParent();
      chain.visible = true;
      stage.markShadowsDirty();
    }
    active = false;
    turn = 0;
    run.textContent = 'Iniciar prueba';
    run.disabled = false;
  }

  return {
    name: 'drive',
    controls,
    get running() {
      return unsubscribe !== null;
    },
    get debug() {
      return { links: Boolean(links?.mesh.visible), loaded: Boolean(links), chainVisible: chain.visible, turn };
    },
    stop,
    dispose() {
      stop();
      disposed = true; // a download still on its way is disposed when it lands (toggle)
      speed.removeEventListener('input', readouts);
      links?.dispose();
      links = null;
    },
  };
}
