// The front wheel's reward: tyre and rim spin about their axle (bench Z) on the stage loop.
import { Quaternion, Vector3 } from 'three/webgpu';

const AXIS = new Vector3(0, 0, 1);
const SPEED = Math.PI; // rad/s

/** @param {object} stage @param {import('three').Object3D[]} parts */
export function createWheelSpin(stage, parts) {
  const rest = parts.map(part => part.quaternion.clone());
  const turn = new Quaternion();
  let angle = 0;
  let unsubscribe = null;
  const stop = () => {
    unsubscribe?.();
    unsubscribe = null;
    angle = 0;
    parts.forEach((part, i) => part.quaternion.copy(rest[i]));
    stage.markShadowsDirty();
    stage.request?.();
  };
  return {
    get running() {
      return unsubscribe !== null;
    },
    /** Start, or pause where it is. Returns whether it now runs. */
    toggle() {
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
        return false;
      }
      unsubscribe = stage.onFrame(dt => {
        angle += SPEED * dt;
        turn.setFromAxisAngle(AXIS, angle);
        parts.forEach((part, i) => part.quaternion.copy(rest[i]).multiply(turn));
        stage.markShadowsDirty();
        return true;
      });
      return true;
    },
    stop,
    dispose: stop,
  };
}
