// «Arrancar» (missions and showroom design §7): the wheels, the crown and the pinion turn on the hero
// through its per-part rotation, 32 links replace the static chain and the turntable's rollers run
// against the tyres. Speeds up and winds down; dispose() puts the bike back as it was.
import { Quaternion, Vector3 } from 'three/webgpu';
import { driveAngles, driveGeometry } from '@despiece/assembly-core';

export const SPIN_AXIS = new Vector3(driveGeometry.axis.x, driveGeometry.axis.y, driveGeometry.axis.z).normalize();
// The transmission bench is cut from the hero without scaling or turning: this shift puts it back.
export const BENCH_TO_HERO = Object.freeze([0.156, 0.029, 0.065]);
/** Parts that turn together, about the centre of the first one. */
export const ROTORS = Object.freeze([
  { gear: 'crown', parts: ['p-182', 'p-183', 'p-354', 'p-355'] }, // front wheel: the rollers drive it at the same speed
  { gear: 'crown', parts: ['p-185', 'p-186', 'p-360'] },
  { gear: 'crown', parts: ['p-303'] },
  { gear: 'pinion', parts: ['p-298'] },
]);
export const CHAIN = Object.freeze(['p-172', 'p-173', 'p-174']);

// Slow enough that the links do not seem to run backwards at 30 frames per second.
export const PINION_SPEED = (90 / 60) * 2 * Math.PI; // rad/s
const EASE = 0.55; // seconds to close about two thirds of the way to the target speed
const REST = 0.12; // rad/s

export const centreOf = ({ bounds }) => [0, 1, 2].map(axis => (bounds[axis] + bounds[axis + 3]) / 2);

/**
 * @param {{ stage: object, hero: object, catalog: object, turntable: { setWheelAngle(angle: number): void },
 *   loadLinks: () => Promise<object>, reducedMotion?: boolean, onChange?: (state: 'stopped' | 'loading' | 'running' | 'stopping') => void,
 *   onSpeed?: (speed: number) => void }} options onSpeed: the pinion's rad/s on every frame that turns, then 0
 */
export function createHeroDrive({
  stage,
  hero,
  catalog,
  turntable,
  loadLinks,
  reducedMotion = false,
  onChange = () => {},
  onSpeed = () => {},
}) {
  const rotors = ROTORS.map(({ gear, parts }) => {
    const pivot = centreOf(catalog.byId.get(parts[0]));
    const indices = parts.map(id => catalog.byId.get(id).index);
    return { gear, pivot, indices };
  });
  const chain = CHAIN.map(id => catalog.byId.get(id).index);
  const turnBy = new Quaternion();
  let state = 'stopped';
  let wanted = false;
  let speed = 0;
  let turn = 0;
  let links = null;
  let loading = null;
  let removeLinks = null;
  let unsubscribe = null;
  let disposed = false;

  function setState(next) {
    if (state === next) return;
    state = next;
    onChange(state);
  }

  function draw() {
    const angles = driveAngles(-turn); // the bike faces −x: rolling forward is a positive turn
    for (const { gear, indices } of rotors) {
      turnBy.setFromAxisAngle(SPIN_AXIS, angles[gear]);
      for (const index of indices) hero.setRotation(index, turnBy);
    }
    turntable.setWheelAngle(angles.crown);
    links.place(-turn * driveGeometry.pinion.radius);
    stage.markShadowsDirty();
  }

  function begin() {
    if (!removeLinks) {
      for (const { pivot, indices } of rotors) for (const index of indices) hero.setPivot(index, pivot);
      links.mesh.position.fromArray(BENCH_TO_HERO);
      removeLinks = stage.addContent(links.mesh);
      draw();
      links.show();
      hero.setHidden(chain, true);
    }
    unsubscribe ??= stage.onFrame(frame);
    setState('running');
  }

  function frame(dt) {
    links.beginFrame();
    speed += ((wanted ? PINION_SPEED : 0) - speed) * (reducedMotion ? 1 : 1 - Math.exp(-dt / EASE)); // no ramps then
    if (!wanted && speed < REST) {
      speed = 0;
      halt();
      return false;
    }
    turn += speed * dt;
    draw();
    onSpeed(speed);
    return true;
  }

  function halt() {
    unsubscribe?.();
    unsubscribe = null;
    onSpeed(0);
    links?.sync(); // a still frame has no motion
    stage.request();
    setState('stopped');
  }

  return {
    get state() {
      return state;
    },
    get debug() {
      return { state, turn, speed, links: Boolean(links?.mesh.visible) };
    },
    /** Resolves false when the chain could not be loaded: the bike stays as it was. */
    async start() {
      if (disposed || wanted) return true;
      wanted = true;
      if (!links) {
        setState('loading');
        loading ??= loadLinks();
        try {
          const loaded = await loading;
          if (disposed) {
            if (!links) loaded.dispose();
            links = null;
            return true;
          }
          links = loaded;
        } catch (error) {
          console.warn('Showroom chain failed to load:', error);
          loading = null;
          wanted = false;
          if (!disposed) setState('stopped');
          return false;
        }
        if (!wanted) return true; // stopped while the links were on their way
      }
      begin();
      return true;
    },
    stop() {
      if (!wanted) return;
      wanted = false;
      setState(unsubscribe ? 'stopping' : 'stopped');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      onSpeed(0);
      wanted = false;
      unsubscribe?.();
      unsubscribe = null;
      if (removeLinks) {
        removeLinks();
        hero.setHidden(chain, false);
        hero.resetRotations();
        stage.markShadowsDirty();
      }
      links?.dispose();
    },
  };
}
