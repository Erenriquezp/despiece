// Cameras of the showroom: the turntable view and the three framings of photo mode.
import { fitBoxes } from '../../domain/framing.js';

/** From the front and the chain side, a little above. */
export const HOME_DIRECTION = Object.freeze([-0.55, 0.3, 1]);

export const PHOTO_VIEWS = Object.freeze([
  { id: 'tres-cuartos', label: 'Tres cuartos', subject: 'bike', direction: [-0.8, 0.26, 0.9] },
  { id: 'perfil', label: 'Perfil', subject: 'bike', direction: [0, 0.07, 1] },
  { id: 'transmision', label: 'Transmisión', subject: 'drive', direction: [0.42, 0.22, 1] },
]);

const DRIVE_PARTS = ['p-298', 'p-303', 'p-172', 'p-186'];

const union = parts => {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { bounds } of parts)
    for (let axis = 0; axis < 3; axis++) {
      box[axis] = Math.min(box[axis], bounds[axis]);
      box[axis + 3] = Math.max(box[axis + 3], bounds[axis + 3]);
    }
  return box;
};

/**
 * @param {object} catalog
 * @param {{ center: { x: number, y: number, z: number }, radius: number }} platform
 */
export function createViews(catalog, { center, radius }) {
  const bike = union(catalog.parts);
  const boxes = { bike, drive: union(DRIVE_PARTS.map(id => catalog.byId.get(id))) };
  const lens = camera => ({ fovDeg: camera.fov, aspect: camera.aspect });
  return {
    /** The whole platform, turning about its own axis: the target never leaves it. */
    home(camera, direction = HOME_DIRECTION) {
      const portrait = camera.aspect < 1;
      const reach = radius * (portrait ? 0.74 : 1); // on a phone the disc may run past the edges
      const box = [center.x - reach, center.y - 0.03, center.z - reach, center.x + reach, bike[4], center.z + reach];
      const free = portrait
        ? { left: -1, right: 1, bottom: -0.7, top: 0.7 }
        : { left: -0.96, right: 0.96, bottom: -0.78, top: 0.78 };
      const { distance } = fitBoxes([box], { ...lens(camera), direction, free });
      const target = [center.x, (center.y + bike[4]) / 2 - 0.03, center.z];
      const length = Math.hypot(...direction);
      return { target, position: target.map((v, axis) => v + (direction[axis] / length) * distance), distance };
    },
    /** @param {string} id one of PHOTO_VIEWS */
    photo(camera, id) {
      // Leaves room below for the bar, which is not in the picture.
      const { subject, direction } = PHOTO_VIEWS.find(view => view.id === id);
      const free = { left: -0.88, right: 0.88, bottom: -0.74, top: 0.86 };
      return fitBoxes([boxes[subject]], { ...lens(camera), direction, free });
    },
    /**
     * A shared camera, further back on a narrower screen so that everything in the picture still is.
     * @param {{ position: number[], target: number[], aspect: number }} view
     */
    shared(camera, { position, target, aspect }) {
      const back = Math.max(1, aspect / camera.aspect);
      const offset = position.map((v, axis) => (v - target[axis]) * back);
      return { target, position: target.map((v, axis) => v + offset[axis]), distance: Math.hypot(...offset) };
    },
    /** What photo mode focuses on, and how fast the rest softens. @param {string} id */
    focus(id) {
      const { subject } = PHOTO_VIEWS.find(view => view.id === id);
      const box = boxes[subject];
      const point = [0, 1, 2].map(axis => (box[axis] + box[axis + 3]) / 2);
      return subject === 'drive'
        ? { point: [point[0], point[1], box[5]], range: 0.16, bokeh: 2.2 }
        : { point, range: 0.45, bokeh: 1.4 };
    },
  };
}
