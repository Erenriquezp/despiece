import { Box3, MathUtils, Sphere, Spherical, Vector3 } from 'three';

const views = {
  perspective: [1.24, 1.19, 3.62],
  front: [-3.78, .42, .95],
  side: [.78, .42, 3.82],
};
export const overviewMinDistance = 1.45;

export function setCameraView(camera, orbit, view = 'perspective') {
  orbit.minDistance = overviewMinDistance;
  const framing = Math.max(1, 1.50 / camera.aspect);
  orbit.target.set(-.35, .26, 0);
  camera.position.copy(orbit.target).addScaledVector(new Vector3(...views[view]), framing);
  orbit.update();
}

export function framePart(camera, orbit, mesh) {
  mesh.updateWorldMatrix(true, false);
  const bounds = new Box3().setFromObject(mesh);
  if (bounds.isEmpty()) return;
  const { center, radius } = bounds.getBoundingSphere(new Sphere());
  const vertical = MathUtils.degToRad(camera.fov) / 2;
  const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
  const distance = 1.35 * radius / Math.sin(Math.min(vertical, horizontal));
  const direction = new Vector3().subVectors(camera.position, orbit.target).normalize();
  orbit.minDistance = Math.min(overviewMinDistance, Math.max(camera.near * 3, radius * 1.3));
  orbit.target.copy(center);
  camera.position.copy(center).addScaledVector(direction, MathUtils.clamp(distance, orbit.minDistance, orbit.maxDistance));
  orbit.update();
}

const commands = new Map([
  ['ArrowLeft', { turn: -.12 }],
  ['ArrowRight', { turn: .12 }],
  ['ArrowUp', { tilt: -.10 }],
  ['ArrowDown', { tilt: .10 }],
  ['+', { zoom: .9 }],
  ['=', { zoom: .9 }],
  ['-', { zoom: 1 / .9 }],
]);

export function moveCamera(camera, orbit, key) {
  const command = commands.get(key);
  if (!command) return false;

  const offset = new Vector3().subVectors(camera.position, orbit.target);
  const view = new Spherical().setFromVector3(offset);
  view.theta += command.turn ?? 0;
  view.phi = MathUtils.clamp(view.phi + (command.tilt ?? 0), .01, orbit.maxPolarAngle);
  view.radius = MathUtils.clamp(view.radius * (command.zoom ?? 1), orbit.minDistance, orbit.maxDistance);
  camera.position.copy(orbit.target).add(offset.setFromSpherical(view));
  orbit.update();
  return true;
}
