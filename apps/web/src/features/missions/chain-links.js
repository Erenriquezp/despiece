// The running chain: 32 instanced links that travel along the measured loop (chain.js), in the frame
// of the transmission bench. Shared by the drive bench and the showroom.
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { positionGeometry } from 'three/tsl';
import { createModelLoader } from '../../engine/model-loader.js';
import { createPhysicalMaterial } from '../../engine/render/physical-materials.js';
import { createMovingInstances } from '../../engine/stage/moving-instances.js';
import { createLinkLoop, loopFraction } from './chain.js';

const LINK_URL = new URL('../../../assets/runtime/eslabon.glb', import.meta.url).href;
const FORWARD = new Vector3(1, 0, 0);
const UNIT = new Vector3(1, 1, 1);

/** @param {string} slot Material slot of the chain. */
export async function loadChainLinks(slot = 'chain') {
  const { curve, count, length } = createLinkLoop();
  const gltf = await createModelLoader().loadAsync(LINK_URL);
  let source = null;
  gltf.scene.traverse(object => (source ??= object.isMesh ? object : null));
  const material = createPhysicalMaterial(slot, { vertexAO: false, surfacePosition: positionGeometry });
  const instances = createMovingInstances(source.geometry, material, count);
  instances.mesh.castShadow = instances.mesh.receiveShadow = true;
  gltf.scene.traverse(object => object.isMesh && object !== source && object.geometry.dispose());

  const point = new Vector3();
  const tangent = new Vector3();
  const turn = new Quaternion();
  const matrix = new Matrix4();
  return {
    ...instances,
    /** @param {number} travelled metres along the loop */
    place(travelled) {
      for (let index = 0; index < count; index++) {
        const fraction = loopFraction(travelled, index, count, length);
        curve.getPointAt(fraction, point);
        curve.getTangentAt(fraction, tangent);
        turn.setFromUnitVectors(FORWARD, tangent);
        instances.setMatrixAt(index, matrix.compose(point, turn, UNIT));
      }
    },
  };
}
