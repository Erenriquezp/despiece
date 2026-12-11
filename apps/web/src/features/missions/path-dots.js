// The dotted line that shows a block's way in: small unlit spheres spaced evenly along a path.
import { InstancedMesh, Matrix4, MeshBasicNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu';
import { stagePalette } from '../../engine/render/stage-palette.js';

const COUNT = 24;
const RADIUS = 0.0015; // metres

/** @param {object} stage */
export function createPathDots(stage) {
  const geometry = new SphereGeometry(RADIUS, 10, 8);
  const material = new MeshBasicNodeMaterial({ color: stagePalette.motion });
  const mesh = new InstancedMesh(geometry, material, COUNT);
  mesh.name = 'path-dots';
  mesh.frustumCulled = false;
  const matrix = new Matrix4();
  const dot = new Vector3();
  let remove = null;

  function hide() {
    remove?.();
    remove = null;
  }

  return {
    /** @param {Vector3[]} points corners of the path, in hero-root metres */
    show(points) {
      const lengths = points.slice(1).map((point, i) => point.distanceTo(points[i]));
      const total = lengths.reduce((sum, length) => sum + length, 0);
      let leg = 0;
      let before = 0;
      for (let i = 0; i < COUNT; i++) {
        const along = (total * i) / (COUNT - 1);
        while (leg < lengths.length - 1 && along > before + lengths[leg]) before += lengths[leg++];
        dot.lerpVectors(points[leg], points[leg + 1], lengths[leg] ? (along - before) / lengths[leg] : 0);
        mesh.setMatrixAt(i, matrix.makeTranslation(dot));
      }
      mesh.instanceMatrix.needsUpdate = true;
      remove ??= stage.addContent(mesh);
      mesh.castShadow = mesh.receiveShadow = false; // the stage turns both on for act content
      stage.request();
    },
    hide,
    dispose() {
      hide();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
