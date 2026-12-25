// The premium-scale-model studio (backdrop, environment, floor shadow catcher, contact shadow, key
// and rim lights) around a bounding box. The model is added by the caller. Shared by the experience
// shell and the look-dev page. Visual and render design §4–5.
import { Scene, Vector3 } from 'three/webgpu';
import {
  STUDIO_ENVIRONMENT_INTENSITY,
  createBackdropNode,
  createContactShadow,
  createFloor,
  createKeyLight,
  createRimLight,
  invalidateShadows,
} from '../render/studio.js';

/**
 * @param {{ bounds: import('three').Box3, environment: import('three').Texture | null, shadowMapSize: number }} options
 *   environment comes from createStudioEnvironment(renderer) (needs the GPU); it is disposed with the studio.
 */
export function createStudioScene({ bounds, environment, shadowMapSize }) {
  const scene = new Scene();
  scene.backgroundNode = createBackdropNode();
  scene.environment = environment;
  scene.environmentIntensity = STUDIO_ENVIRONMENT_INTENSITY;

  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const contact = createContactShadow(size.x * 1.15, size.z * 1.9);
  contact.position.set(center.x, bounds.min.y + 0.0004, center.z);
  const floorRadius = size.x;
  // What the lights and the floor serve: the whole stage, or a smaller subject (`focus`).
  let area = { center, radius: floorRadius };
  const floor = createFloor(floorRadius);
  floor.position.y = bounds.min.y;
  const rim = createRimLight(center);
  scene.add(contact, floor, rim, rim.target);

  const studio = {
    scene,
    floor,
    contact,
    rim,
    key: null,
    setShadows(mapSize) {
      if (studio.key) {
        scene.remove(studio.key, studio.key.target);
        studio.key.dispose();
      }
      studio.key = createKeyLight(mapSize, area.radius * 1.1);
      studio.key.target.position.copy(area.center);
      studio.key.position.add(area.center);
      scene.add(studio.key, studio.key.target);
      floor.visible = mapSize > 0;
    },
    /**
     * Gather the floor and the shadow map around a subject smaller than the stage: its shadows get
     * the map's whole resolution. Returns the function that puts the stage back.
     * @param {{ center: Vector3, radius: number, floorY: number, contact: number }} subject
     *   radius is the floor that can receive its shadow; contact, the width of the soft shadow under it.
     */
    focus({ center: around, radius, floorY, contact: width }) {
      const before = { area, floor: floor.position.clone(), contact: contact.position.clone() };
      const relight = () => studio.setShadows(studio.key.castShadow ? studio.key.shadow.mapSize.x : 0);
      area = { center: around.clone(), radius };
      floor.position.set(around.x, floorY, around.z);
      floor.scale.setScalar(radius / floorRadius);
      contact.position.set(around.x, floorY + 0.0004, around.z);
      contact.scale.set(width / contact.geometry.parameters.width, width / contact.geometry.parameters.height, 1);
      relight();
      return () => {
        ({ area } = before);
        floor.position.copy(before.floor);
        contact.position.copy(before.contact);
        floor.scale.setScalar(1);
        contact.scale.setScalar(1);
        relight();
      };
    },
    invalidateShadows() {
      invalidateShadows(studio.key);
    },
    dispose() {
      studio.key?.dispose();
      for (const mesh of [floor, contact]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      environment?.dispose();
      scene.clear();
    },
  };
  studio.setShadows(shadowMapSize);
  return studio;
}
