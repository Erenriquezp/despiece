// Camera that glides to its goal view on critically damped springs (one per component) and can
// orbit the goal around the target's vertical axis. The story, Explore flights and resizes all just
// set a goal; nothing snaps unless asked to.
import { Vector3 } from 'three/webgpu';
import { springStep } from '../spring.js';

const SETTLED = 1e-4; // metres

export function createCameraRig(camera, { halfLife = 0.12 } = {}) {
  const goal = { position: new Vector3(), target: new Vector3() };
  const springs = Array.from({ length: 6 }, () => ({ value: 0, velocity: 0 }));
  const lookAt = new Vector3();
  let currentHalfLife = halfLife;
  let orbitSpeed = 0;
  let released = false;

  const goalValue = index => (index < 3 ? goal.position.getComponent(index) : goal.target.getComponent(index - 3));

  function apply() {
    camera.position.set(springs[0].value, springs[1].value, springs[2].value);
    lookAt.set(springs[3].value, springs[4].value, springs[5].value);
    camera.lookAt(lookAt);
  }

  return {
    /** @param {{ position: number[], target: number[] }} view */
    setView(view, { immediate = false, halfLife: viewHalfLife = halfLife, from } = {}) {
      released = false;
      // Resume from where something else (orbit controls) left the camera, so the flight does not jump.
      if (from)
        [...from.position, ...from.target].forEach((value, index) => {
          springs[index].value = value;
          springs[index].velocity = 0;
        });
      goal.position.fromArray(view.position);
      goal.target.fromArray(view.target);
      currentHalfLife = viewHalfLife;
      if (immediate)
        springs.forEach((spring, index) => {
          spring.value = goalValue(index);
          spring.velocity = 0;
        });
      apply();
    },
    /** Radians per second about the target's vertical axis; 0 stops. */
    orbit(radiansPerSecond) {
      orbitSpeed = radiansPerSecond;
    },
    /** Where the camera is and looks right now (mid-flight included), as arrays. */
    current() {
      return {
        position: springs.slice(0, 3).map(spring => spring.value),
        target: springs.slice(3).map(spring => spring.value),
      };
    },
    /** Stop writing to the camera until the next setView (another controller owns it). */
    release() {
      released = true;
    },
    /** @returns {boolean} true while the camera is still moving */
    update(dt) {
      if (released) return false;
      if (orbitSpeed) {
        // Rotate the goal and the springs' current state alike about the vertical axis through the
        // goal target: the orbit composes with any flight still in progress instead of snapping it.
        const angle = orbitSpeed * dt;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const turn = (x, z, cx, cz) => [cx + (x - cx) * cos + (z - cz) * sin, cz - (x - cx) * sin + (z - cz) * cos];
        [goal.position.x, goal.position.z] = turn(goal.position.x, goal.position.z, goal.target.x, goal.target.z);
        [springs[0].value, springs[2].value] = turn(springs[0].value, springs[2].value, goal.target.x, goal.target.z);
        [springs[0].velocity, springs[2].velocity] = turn(springs[0].velocity, springs[2].velocity, 0, 0);
      }
      let moving = orbitSpeed !== 0;
      springs.forEach((spring, index) => {
        springStep(spring, goalValue(index), dt, currentHalfLife);
        if (Math.abs(spring.value - goalValue(index)) > SETTLED || Math.abs(spring.velocity) > SETTLED) moving = true;
      });
      apply();
      return moving;
    },
  };
}
