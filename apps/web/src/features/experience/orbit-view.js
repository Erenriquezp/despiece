// A camera that flies to framings and hands itself to the visitor's drag, pinch or wheel in between
// (Explore and Armar). The rig owns the camera while it flies; the orbit controls, the rest of the time.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const FLIGHT_HALF_LIFE = 0.25;
const ARRIVED = 1e-3; // metres

/**
 * @param {Awaited<ReturnType<typeof import('../../engine/stage/stage.js').createStage>>} stage
 * @param {{ reducedMotion: boolean, minDistance: number, maxDistance: number, onTake?: () => void,
 *   onRelease?: () => void }} options  onTake: the visitor grabs the camera; onRelease: lets it go
 */
export function createOrbitView(stage, { reducedMotion, minDistance, maxDistance, onTake, onRelease }) {
  const { camera, rig } = stage;
  const controls = new OrbitControls(camera, stage.renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = minDistance;
  controls.maxDistance = maxDistance;
  controls.target.fromArray(rig.current().target);
  let goal = null;
  let taken = false;

  const onStart = () => {
    // Start from where the camera really looks, even mid-flight.
    if (goal) controls.target.fromArray(rig.current().target);
    goal = null;
    taken = true;
    rig.release();
    onTake?.();
  };
  const onChange = () => stage.request();
  const onEnd = () => onRelease?.();
  controls.addEventListener('start', onStart);
  controls.addEventListener('change', onChange);
  controls.addEventListener('end', onEnd);

  const unsubscribe = stage.onFrame(() => {
    if (!goal) return controls.update();
    const [x, y, z] = goal.position;
    if (camera.position.distanceToSquared({ x, y, z }) < ARRIVED ** 2) {
      controls.target.fromArray(goal.target);
      goal = null;
      rig.release();
    }
    return true;
  });

  return {
    /** Whether the visitor has moved the camera since the last flight. */
    get taken() {
      return taken;
    },
    /** @param {{ position: number[], target: number[], distance: number }} view */
    fly(view) {
      // Never let the controls clamp a fitted view on arrival (portrait phones fit from further away).
      controls.maxDistance = Math.max(controls.maxDistance, view.distance * 1.5);
      controls.minDistance = Math.min(controls.minDistance, view.distance * 0.5);
      // Mid-flight the rig keeps its speed; otherwise it starts from where the controls left the camera.
      const from = goal ? undefined : { position: camera.position.toArray(), target: controls.target.toArray() };
      goal = view;
      taken = false;
      rig.setView(view, { from, halfLife: reducedMotion ? 0 : FLIGHT_HALF_LIFE });
      stage.request();
    },
    dispose() {
      unsubscribe();
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('change', onChange);
      controls.removeEventListener('end', onEnd);
      // three r181's OrbitControls keeps a document keyup listener while Control is held and
      // dispose() does not remove it; a synthetic keyup lets it remove itself.
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control' }));
      controls.dispose();
      // Hand the camera back to the rig exactly where the visitor left it.
      const target = goal ? rig.current().target : controls.target.toArray();
      rig.setView({ position: camera.position.toArray(), target }, { immediate: true });
    },
  };
}
