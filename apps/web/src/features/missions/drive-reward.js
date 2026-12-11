// Transmission's reward, the drive bench (missions design §5): the pinion drives the chain, the
// crown and the rear wheel turn at the gear ratio, at 15–120 rpm, forward or reversed. While it
// runs the static chain hides and 32 instanced links travel along the loop (bench space).
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { positionGeometry } from 'three/tsl';
import { driveAngles, driveGeometry, outputRatio } from '@taller-moto/assembly-core';
import { createModelLoader } from '../../engine/model-loader.js';
import { createPhysicalMaterial } from '../../engine/render/physical-materials.js';
import { createMovingInstances } from '../../engine/stage/moving-instances.js';
import { createLinkLoop, loopFraction } from './chain.js';
import { button, element } from './dom.js';

const LINK_URL = new URL('../../../assets/runtime/eslabon.glb', import.meta.url).href;
const WHEEL_CENTRE = { x: 0.0181, y: -0.0004 }; // rear wheel axle on the bench
const AXIS = new Vector3(0, 0, 1);
const RPM = { min: 15, max: 120, step: 5, start: 45 };

/** @param {{ stage: object, bench: object }} context */
export function createDriveReward({ stage, bench }) {
  const rotors = [
    ['pinon', driveGeometry.pinion, 'pinion'],
    ['corona', driveGeometry.crown, 'crown'],
    ['rueda_trasera', WHEEL_CENTRE, 'crown'],
    ['rin_trasero', WHEEL_CENTRE, 'crown'],
  ]
    .map(([name, centre, gear]) => {
      const object = bench.nodeObject(name);
      return object && { object, gear, centre: new Vector3(centre.x, centre.y, 0), position: null, quaternion: null };
    })
    .filter(Boolean);
  const chain = bench.nodeObject('cadena');
  const { curve, count, length } = createLinkLoop();
  const turnBy = new Quaternion();
  const point = new Vector3();
  const tangent = new Vector3();
  const forward = new Vector3(1, 0, 0);
  const unit = new Vector3(1, 1, 1);
  const linkMatrix = new Matrix4();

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

  async function loadLinks() {
    const gltf = await createModelLoader().loadAsync(LINK_URL);
    let source = null;
    gltf.scene.traverse(object => (source ??= object.isMesh ? object : null));
    const material = createPhysicalMaterial(bench.slotOf('cadena') ?? 'chain', {
      vertexAO: false,
      surfacePosition: positionGeometry,
    });
    const instances = createMovingInstances(source.geometry, material, count);
    instances.mesh.castShadow = instances.mesh.receiveShadow = true;
    gltf.scene.traverse(object => object.isMesh && object !== source && object.geometry.dispose());
    return instances;
  }

  function draw() {
    const angles = driveAngles(turn);
    for (const rotor of rotors) {
      turnBy.setFromAxisAngle(AXIS, angles[rotor.gear]);
      rotor.object.quaternion.copy(rotor.quaternion).premultiply(turnBy);
      rotor.object.position.copy(rotor.position).sub(rotor.centre).applyQuaternion(turnBy).add(rotor.centre);
    }
    const travelled = turn * driveGeometry.pinion.radius;
    for (let index = 0; index < count; index++) {
      const fraction = loopFraction(travelled, index, count, length);
      curve.getPointAt(fraction, point);
      curve.getTangentAt(fraction, tangent);
      turnBy.setFromUnitVectors(forward, tangent);
      links.setMatrixAt(index, linkMatrix.compose(point, turnBy, unit));
    }
    stage.markShadowsDirty();
  }

  function begin() {
    for (const rotor of rotors) {
      rotor.position = rotor.object.position.clone();
      rotor.quaternion = rotor.object.quaternion.clone();
    }
    chain.parent.add(links.mesh);
    draw();
    links.show();
    chain.visible = false;
    active = true;
  }

  function play() {
    unsubscribe = stage.onFrame(dt => {
      links.beginFrame();
      turn += ((direction * speed.valueAsNumber) / 60) * 2 * Math.PI * Math.min(dt, 0.05);
      draw();
      return true;
    });
    run.textContent = 'Pausar prueba';
    run.setAttribute('aria-pressed', 'true');
  }

  function pause() {
    unsubscribe?.();
    unsubscribe = null;
    links?.sync(); // a still frame has no motion
    run.textContent = active ? 'Reanudar prueba' : 'Iniciar prueba';
    run.setAttribute('aria-pressed', 'false');
    stage.request?.();
  }

  async function toggle() {
    if (unsubscribe) return pause();
    if (!links) {
      const mine = ++generation;
      loading ??= loadLinks();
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
      for (const rotor of rotors) {
        rotor.object.position.copy(rotor.position);
        rotor.object.quaternion.copy(rotor.quaternion);
      }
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
