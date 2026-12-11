// Instances that move every frame and still give TRAA exact motion vectors (ADR 0005 amendment).
// three r181's instancing writes only the current instance matrix, so the material reads each
// instance's previous matrix from an interleaved instanced buffer (four vec4 columns: a mat4 vertex
// attribute is not a valid WebGPU format) and writes it into positionPrevious.
import { DynamicDrawUsage, InstancedInterleavedBuffer, InstancedMesh } from 'three/webgpu';
import {
  Fn,
  instancedDynamicBufferAttribute,
  mat4,
  positionGeometry,
  positionLocal,
  positionPrevious,
  vec4,
} from 'three/tsl';

/**
 * Call `beginFrame()` once per rendered frame before writing that frame's matrices, `show()` after
 * writing the first pose and `sync()` when the instances stop, so a still frame has no motion.
 * @param {import('three').BufferGeometry} geometry
 * @param {import('three/webgpu').NodeMaterial} material
 * @param {number} count
 */
export function createMovingInstances(geometry, material, count) {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  const previousMatrices = new InstancedInterleavedBuffer(new Float32Array(count * 16), 16, 1);
  previousMatrices.setUsage(DynamicDrawUsage);
  const column = offset => instancedDynamicBufferAttribute(previousMatrices, 'vec4', 16, offset);
  const previousMatrix = mat4(column(0), column(4), column(8), column(12));
  material.positionNode = Fn(() => {
    positionPrevious.assign(previousMatrix.mul(vec4(positionGeometry, 1)).xyz);
    return positionLocal;
  })();

  const sync = () => {
    previousMatrices.array.set(mesh.instanceMatrix.array);
    previousMatrices.needsUpdate = true;
  };
  return {
    mesh,
    /** The previous matrices, for tests. */
    get previous() {
      return previousMatrices.array;
    },
    beginFrame: sync,
    /** @param {number} index @param {import('three').Matrix4} matrix */
    setMatrixAt(index, matrix) {
      mesh.setMatrixAt(index, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    },
    sync,
    show() {
      sync();
      mesh.visible = true;
    },
    hide() {
      mesh.visible = false;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
